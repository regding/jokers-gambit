import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, MAX_CONSUMABLES } from '../src/engine/game.js';

let injected = 0;
function makeCard(rank, suit = 'spades', enhancement = null) {
  injected += 1;
  return {
    id: `tarot-${injected}`,
    rank,
    suit,
    enhancement,
    debuffed: false,
    faceDown: false,
  };
}

function playing(seed = 'tarot-seed') {
  const game = new Game({ seed });
  game.start();
  game.beginBlind();
  return game;
}

test('planet cards level up their poker hand and are consumed', () => {
  const game = playing();
  game.addConsumable('mercury');
  assert.equal(game.handLevels.pair, 1);
  const result = game.useConsumable(0);
  assert.ok(result.ok);
  assert.equal(game.handLevels.pair, 2);
  assert.equal(game.planetsUsed, 1);
  assert.equal(game.consumables.length, 0);
  assert.match(result.message, /对子/);
});

test('consumables have a two-slot limit', () => {
  const game = playing();
  assert.ok(game.addConsumable('mercury'));
  assert.ok(game.addConsumable('mars'));
  assert.equal(game.addConsumable('venus'), null);
  assert.equal(game.consumables.length, MAX_CONSUMABLES);
});

test('consumables cannot be used outside a blind', () => {
  const game = new Game({ seed: 'out-of-round' });
  game.start();
  game.addConsumable('mercury');
  const result = game.useConsumable(0);
  assert.equal(result.ok, false);
  assert.equal(game.consumables.length, 1);
});

test('suit tarots convert selected cards in hand and in the master deck', () => {
  const game = playing();
  game.addConsumable('star');
  const targets = game.round.hand.slice(0, 2);
  const targetIds = targets.map((card) => card.id);
  const result = game.useConsumable(0, targetIds);
  assert.ok(result.ok);
  for (const card of targets) assert.equal(card.suit, 'diamonds');
  for (const id of targetIds) {
    assert.equal(game.masterDeck.find((card) => card.id === id).suit, 'diamonds');
  }
  assert.equal(game.consumables.length, 0);
});

test('tarot target counts are validated without consuming the card', () => {
  const game = playing();
  game.addConsumable('star');
  assert.equal(game.useConsumable(0, []).ok, false);
  assert.equal(game.useConsumable(0, game.round.hand.slice(0, 4).map((card) => card.id)).ok, false);
  assert.equal(game.useConsumable(0, [game.round.hand[0].id, game.round.hand[0].id]).ok, false);
  assert.equal(game.consumables.length, 1);
});

test('strength raises ranks and wraps ace to two', () => {
  const game = playing();
  const ace = makeCard(14);
  const five = makeCard(5, 'hearts');
  game.round.hand = [ace, five];
  game.addConsumable('strength');
  const result = game.useConsumable(0, [ace.id, five.id]);
  assert.ok(result.ok);
  assert.equal(ace.rank, 2);
  assert.equal(five.rank, 6);
});

test('enhancement tarots apply wild, steel, glass, gold and stone', () => {
  const game = playing();
  const cards = [
    makeCard(2),
    makeCard(3),
    makeCard(4),
    makeCard(5),
    makeCard(6),
  ];
  game.round.hand = [...cards];
  for (const [tarot, enhancement] of [
    ['lovers', 'wild'],
    ['chariot', 'steel'],
    ['justice', 'glass'],
    ['devil', 'gold'],
    ['tower', 'stone'],
  ]) {
    game.addConsumable(tarot);
    const result = game.useConsumable(game.consumables.length - 1, [cards[0].id]);
    assert.ok(result.ok, `${tarot} should apply`);
    assert.equal(cards[0].enhancement, enhancement);
  }
});

test('hanged man destroys cards and refills the hand', () => {
  const game = playing();
  const before = game.round.hand.length;
  const targets = game.round.hand.slice(0, 2);
  const targetIds = targets.map((card) => card.id);
  game.addConsumable('hangedMan');
  const result = game.useConsumable(0, targetIds);
  assert.ok(result.ok);
  assert.equal(game.masterDeck.length, 50);
  assert.equal(game.round.hand.length, before);
  assert.ok(targetIds.every((id) => !game.masterDeck.some((card) => card.id === id)));
});

test('hermit doubles money up to a $20 gain', () => {
  const game = playing();
  game.money = 10;
  game.addConsumable('hermit');
  assert.ok(game.useConsumable(0).ok);
  assert.equal(game.money, 20);

  game.money = 100;
  game.addConsumable('hermit');
  assert.ok(game.useConsumable(0).ok);
  assert.equal(game.money, 120);
});

test('judgement creates a joker when there is room', () => {
  const game = playing();
  game.addConsumable('judgement');
  const result = game.useConsumable(0);
  assert.ok(result.ok);
  assert.equal(game.jokers.length, 1);
  assert.equal(game.consumables.length, 0);
});

test('judgement is not consumed when the joker slots are full', () => {
  const game = playing();
  for (let i = 0; i < 5; i += 1) game.addJoker('openingClown');
  game.addConsumable('judgement');
  const result = game.useConsumable(0);
  assert.equal(result.ok, false);
  assert.equal(game.jokers.length, 5);
  assert.equal(game.consumables.length, 1);
});
