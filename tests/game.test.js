import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, BASE_HAND_SIZE, START_HANDS, START_DISCARDS } from '../src/engine/game.js';
import { createStandardDeck } from '../src/data/cards.js';

let injected = 0;
function makeCard(rank, suit = 'spades', enhancement = null) {
  injected += 1;
  return {
    id: `injected-${injected}`,
    rank,
    suit,
    enhancement,
    debuffed: false,
    faceDown: false,
  };
}

function newRun(options = {}) {
  const game = new Game({ seed: 'test-seed', ...options });
  game.start();
  return game;
}

function ids(cards) {
  return cards.map((card) => card.id);
}

test('starts at the menu and opens the first blind', () => {
  const game = new Game({ seed: 'abc' });
  assert.equal(game.phase, 'menu');
  assert.equal(game.money, 4);
  assert.equal(game.ante, 1);
  assert.equal(game.masterDeck.length, 52);

  game.start();
  assert.equal(game.phase, 'select');
  const info = game.getBlindInfo();
  assert.equal(info.kind, 'small');
  assert.equal(info.target, 260);
  assert.equal(info.reward, 3);

  assert.ok(game.beginBlind().ok);
  assert.equal(game.phase, 'playing');
  assert.equal(game.round.hand.length, BASE_HAND_SIZE);
  assert.equal(game.round.handsLeft, START_HANDS);
  assert.equal(game.round.discardsLeft, START_DISCARDS);
  assert.equal(game.round.drawPile.length, 44);
});

test('the same seed produces the same opening hand', () => {
  const a = newRun({ seed: 'repeatable' });
  const b = newRun({ seed: 'repeatable' });
  a.beginBlind();
  b.beginBlind();
  assert.deepEqual(ids(a.round.hand), ids(b.round.hand));
});

test('rejects empty, oversized, duplicate and foreign card selections without consuming resources', () => {
  const game = newRun();
  game.beginBlind();
  const before = {
    hands: game.round.handsLeft,
    hand: game.round.hand.length,
    score: game.round.roundScore,
  };

  assert.equal(game.playHand([]).ok, false);
  assert.equal(game.playHand(ids(game.round.hand).slice(0, 6)).ok, false);
  assert.equal(game.playHand([game.round.hand[0].id, game.round.hand[0].id]).ok, false);
  assert.equal(game.playHand(['not-in-hand']).ok, false);

  assert.equal(game.round.handsLeft, before.hands);
  assert.equal(game.round.hand.length, before.hand);
  assert.equal(game.round.roundScore, before.score);
});

test('playing a hand scores it, spends a hand and draws back up', () => {
  const game = newRun();
  game.beginBlind();
  const selected = game.round.hand.slice(0, 2);
  const result = game.playHand(ids(selected));

  assert.ok(result.ok);
  assert.ok(result.result.score > 0);
  assert.equal(game.round.handsLeft, START_HANDS - 1);
  assert.equal(game.round.roundScore, result.result.score);
  assert.equal(game.round.hand.length, BASE_HAND_SIZE);
  assert.equal(game.round.discardPile.length, 2);
});

test('discarding spends a discard and refills the hand', () => {
  const game = newRun();
  game.beginBlind();
  const selected = game.round.hand.slice(0, 3);
  const result = game.discard(ids(selected));

  assert.ok(result.ok);
  assert.equal(game.round.discardsLeft, START_DISCARDS - 1);
  assert.equal(game.round.hand.length, BASE_HAND_SIZE);
  assert.equal(game.round.discardPile.length, 3);
  assert.equal(game.discard(ids(game.round.hand.slice(0, 1))).ok, true);
  assert.equal(game.round.discardsLeft, START_DISCARDS - 2);
});

test('draws reshuffle the discard pile when the deck runs out', () => {
  const game = newRun();
  game.beginBlind();
  game.round.discardPile.push(...game.round.hand);
  game.round.hand = [];
  game.round.drawPile = [];
  game.drawToHandSize();
  assert.equal(game.round.hand.length, BASE_HAND_SIZE);
  assert.equal(game.round.discardPile.length, 0);
  assert.equal(game.round.drawPile.length, 0);
});

test('reaching the target cashes out with reward, unused hands and interest', () => {
  const game = newRun();
  game.beginBlind();
  game.money = 23;
  game.round.target = 1;
  const result = game.playHand([game.round.hand[0].id]);

  assert.ok(result.ok);
  assert.ok(result.won);
  assert.equal(game.phase, 'shop');
  assert.equal(game.round.handsLeft, 3);
  assert.equal(game.lastPayout.base, 3);
  assert.equal(game.lastPayout.hands, 3);
  assert.equal(game.lastPayout.interest, 4);
  assert.equal(game.lastPayout.total, 10);
  assert.equal(game.money, 33);
  assert.equal(game.shop.items.length, 4);
});

test('interest is capped at five dollars', () => {
  const game = newRun();
  game.beginBlind();
  game.money = 100;
  game.round.target = 1;
  game.playHand([game.round.hand[0].id]);
  assert.equal(game.lastPayout.interest, 5);
});

test('running out of hands below the target ends the run', () => {
  const game = newRun();
  game.beginBlind();
  game.round.target = 999999;
  game.round.handsLeft = 1;
  const result = game.playHand([game.round.hand[0].id]);

  assert.ok(result.ok);
  assert.equal(result.won, false);
  assert.equal(game.phase, 'gameover');
  assert.equal(game.lastPayout, null);
});

test('gold cards held at round end pay $3 each', () => {
  const game = newRun();
  game.beginBlind();
  const gold = makeCard(7, 'hearts', 'gold');
  const play = makeCard(2, 'clubs');
  game.round.hand = [play, gold];
  game.round.target = 1;
  game.playHand([play.id]);
  assert.equal(game.lastPayout.goldCards, 1);
  assert.equal(game.lastPayout.gold, 3);
});

test('end-of-round jokers add money', () => {
  const game = newRun();
  game.addJoker('boxOffice');
  game.addJoker('fireworks');
  game.beginBlind();
  game.round.target = 1;
  game.playHand([game.round.hand[0].id]);
  assert.ok(game.lastPayout.jokerLines.some((line) => line.label === '黄金小丑' && line.amount === 4));
  assert.ok(game.lastPayout.jokerLines.some((line) => line.label === '火箭' && line.amount === 1));
  const rocket = game.jokers.find((joker) => joker.defId === 'fireworks');
  assert.equal(rocket.state.value, 2);
});

test('understudy reduces the hand size', () => {
  const game = newRun();
  game.addJoker('understudy');
  game.beginBlind();
  assert.equal(game.getHandSize(), BASE_HAND_SIZE - 2);
  assert.equal(game.round.hand.length, BASE_HAND_SIZE - 2);
});

test('headliner rules: pin point limits hands and deep water removes discards', () => {
  const needle = newRun();
  needle.blindIndex = 2;
  needle.anteBossId = 'pinPoint';
  needle.beginBlind();
  assert.equal(needle.round.handsLeft, 1);
  assert.equal(needle.round.target, 520);

  const water = newRun();
  water.blindIndex = 2;
  water.anteBossId = 'deepWater';
  water.beginBlind();
  assert.equal(water.round.discardsLeft, 0);
  assert.equal(water.discard([water.round.hand[0].id]).ok, false);
});

test('headliner rules: curtain wall doubles the target', () => {
  const game = newRun();
  game.blindIndex = 2;
  game.anteBossId = 'curtainWall';
  game.beginBlind();
  assert.equal(game.round.target, 1040);
});

test('headliner rules: medium requires exactly five cards', () => {
  const game = newRun();
  game.blindIndex = 2;
  game.anteBossId = 'medium';
  game.beginBlind();
  const result = game.playHand(ids(game.round.hand.slice(0, 2)));
  assert.equal(result.ok, false);
  assert.match(result.reason, /5 张/);
  assert.equal(game.round.handsLeft, START_HANDS);
});

test('headliner rules: watcher zeroes repeated hand types', () => {
  const game = newRun();
  game.blindIndex = 2;
  game.anteBossId = 'watcher';
  game.beginBlind();
  game.round.target = 999999;

  const firstPair = [makeCard(7), makeCard(7, 'hearts')];
  game.round.hand = [...firstPair];
  assert.equal(game.playHand(ids(firstPair)).ok, true);

  const secondPair = [makeCard(8), makeCard(8, 'hearts')];
  game.round.hand = [...game.round.hand, ...secondPair];
  const blocked = game.playHand(ids(secondPair));
  assert.equal(blocked.ok, true);
  assert.equal(blocked.result.score, 0);
  assert.equal(game.round.handsLeft, START_HANDS - 2);
  assert.ok(blocked.result.events.some((event) => /窥视之眼/.test(event.text)));
});

test('headliner rules: sophist zeroes other hand types', () => {
  const game = newRun();
  game.blindIndex = 2;
  game.anteBossId = 'sophist';
  game.beginBlind();
  game.round.target = 999999;

  const pair = [makeCard(7), makeCard(7, 'hearts')];
  game.round.hand = [...pair];
  assert.equal(game.playHand(ids(pair)).ok, true);

  const highCard = [makeCard(2), makeCard(5)];
  game.round.hand = [...game.round.hand, ...highCard];
  const blocked = game.playHand(ids(highCard));
  assert.equal(blocked.ok, true);
  assert.equal(blocked.result.score, 0);
  assert.equal(game.round.handsLeft, START_HANDS - 2);
  assert.ok(blocked.result.events.some((event) => /诡辩之口/.test(event.text)));
});

test('headliner rules: iron grip lowers the played hand level', () => {
  const game = newRun();
  game.blindIndex = 2;
  game.anteBossId = 'ironGrip';
  game.handLevels.pair = 3;
  game.beginBlind();
  game.round.target = 999999;

  const pair = [makeCard(7), makeCard(7, 'hearts')];
  game.round.hand = [...pair];
  const result = game.playHand(ids(pair));
  assert.equal(result.result.level, 3);
  assert.equal(game.handLevels.pair, 2);
});

test('headliner rules: suit seals debuff matching cards', () => {
  const clubsOnly = createStandardDeck().filter((card) => card.suit === 'clubs');
  const game = newRun({ deck: clubsOnly });
  game.blindIndex = 2;
  game.anteBossId = 'clubSeal';
  game.beginBlind();
  assert.ok(game.round.hand.length > 0);
  assert.ok(game.round.hand.every((card) => card.debuffed));
});

test('headliner rules: mask fish draws cards face down', () => {
  const game = newRun();
  game.blindIndex = 2;
  game.anteBossId = 'maskFish';
  game.beginBlind();
  assert.ok(game.round.hand.every((card) => card.faceDown));
});

test('headliner rules: two-face debuffs hands that are not exactly two cards', () => {
  const game = newRun();
  game.blindIndex = 2;
  game.anteBossId = 'twoFace';
  game.beginBlind();
  game.round.target = 999999;
  const one = makeCard(14);
  game.round.hand = [one];
  const result = game.playHand([one.id]);
  assert.ok(result.ok);
  assert.ok(result.result.events.some((event) => event.text === '禁用'));
});

test('victory after the ante 8 headliner, then endless mode continues', () => {
  const game = newRun();
  game.ante = 8;
  game.blindIndex = 2;
  game.anteBossId = 'pinPoint';
  game.beginBlind();
  game.round.target = 1;
  const result = game.playHand([game.round.hand[0].id]);
  assert.ok(result.won);
  assert.equal(game.phase, 'victory');

  const endless = game.continueEndless();
  assert.ok(endless.ok);
  assert.equal(game.phase, 'select');
  assert.equal(game.ante, 9);
  assert.equal(game.getBlindInfo().target, 186000);
});

test('nextBlind advances through blinds, antes and picks a new headliner', () => {
  const game = newRun();
  game.blindIndex = 2;
  game.beginBlind();
  game.round.target = 1;
  game.playHand([game.round.hand[0].id]);
  assert.equal(game.phase, 'shop');
  const oldBoss = game.anteBossId;
  const next = game.nextBlind();
  assert.ok(next.ok);
  assert.equal(game.ante, 2);
  assert.equal(game.blindIndex, 0);
  assert.notEqual(game.anteBossId, oldBoss);
  assert.equal(game.phase, 'select');
});
