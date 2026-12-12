import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, COOP_DISCARDS, COOP_HANDS, COOP_SYNC_MAX } from '../src/engine/game.js';

function coopRun(seed = 'COOP-TEST') {
  const game = new Game({ seed, coop: true, playerNames: ['阿左', '阿右'] });
  game.start();
  return game;
}

function ids(cards) {
  return cards.map((card) => card.id);
}

test('co-op starts with two private hands and a scaled shared target', () => {
  const game = coopRun();
  assert.equal(game.coop, true);
  assert.deepEqual(
    game.players.map((player) => player.name),
    ['阿左', '阿右'],
  );
  assert.equal(game.getBlindInfo().target, Math.round(260 * 1.6));
  assert.ok(game.beginBlind().ok);

  assert.equal(game.players[0].hand.length, 8);
  assert.equal(game.players[1].hand.length, 8);
  assert.equal(game.round.drawPile.length, 52 - 16);
  assert.equal(game.round.handsLeft, COOP_HANDS);
  assert.equal(game.players[0].discardsLeft, COOP_DISCARDS);
  assert.equal(game.players[1].discardsLeft, COOP_DISCARDS);
  assert.equal(game.turn, 0);
  assert.equal(game.currentHand, game.players[0].hand);
});

test('players alternate hands and only the active hand can be played', () => {
  const game = coopRun('COOP-TURN');
  game.beginBlind();
  game.round.target = 999999;

  const firstId = game.players[0].hand[0].id;
  const first = game.playHand([firstId]);
  assert.ok(first.ok);
  assert.ok(first.result.score > 0);
  assert.equal(first.actor, 0);
  assert.equal(game.turn, 1);
  assert.equal(game.players[0].hands, 1);
  assert.ok(game.players[0].score > 0);
  assert.equal(game.players[0].hand.length, 7);
  assert.equal(game.players[1].hand.length, 8);

  const wrong = game.playHand([game.players[0].hand[0].id]);
  assert.equal(wrong.ok, false);
  assert.match(wrong.reason, /不在手中/);

  const second = game.playHand([game.players[1].hand[0].id]);
  assert.ok(second.ok);
  assert.equal(second.actor, 1);
  assert.equal(game.turn, 0);
  assert.ok(game.sync > 0, 'alternating players should build sync');
});

test('discards belong to the active player and are refilled', () => {
  const game = coopRun('COOP-DISCARD');
  game.beginBlind();
  game.round.target = 999999;

  assert.ok(game.discard(ids(game.players[0].hand.slice(0, 3))).ok);
  assert.equal(game.players[0].discardsLeft, COOP_DISCARDS - 1);
  assert.equal(game.players[0].hand.length, 8);
  assert.equal(game.players[1].discardsLeft, COOP_DISCARDS);
  assert.equal(game.discard(ids(game.players[0].hand.slice(0, 1))).ok, true);
  assert.equal(game.players[0].discardsLeft, COOP_DISCARDS - 2);
  assert.equal(game.discard(ids(game.players[0].hand.slice(0, 1))).ok, false);
});

test('team strike spends full sync and doubles the hand multiplier', () => {
  const game = coopRun('COOP-STRIKE');
  game.beginBlind();
  game.round.target = 999999;
  game.sync = COOP_SYNC_MAX;
  assert.equal(game.armTeamStrike().ok, true);
  assert.equal(game.strikeArmed, true);

  const result = game.playHand([game.players[0].hand[0].id], { strike: true });
  assert.ok(result.ok);
  assert.equal(result.result.teamStrike, true);
  assert.ok(result.result.events.some((event) => /默契合击/.test(event.text)));
  assert.equal(game.sync, 0);
  assert.equal(game.strikeArmed, false);
  assert.equal(game.canTeamStrike(), false);
});

test('gold cards in both hands pay out at round end', () => {
  const game = coopRun('COOP-GOLD');
  game.beginBlind();
  game.round.target = 1;
  game.players[1].hand = [
    {
      id: 'gold-test',
      rank: 7,
      suit: 'hearts',
      enhancement: 'gold',
      debuffed: false,
      faceDown: false,
    },
  ];
  const result = game.playHand([game.players[0].hand[0].id]);
  assert.ok(result.won);
  assert.equal(game.lastPayout.goldCards, 1);
  assert.equal(game.lastPayout.gold, 3);
});

test('boss hand and discard limits are co-op aware', () => {
  const needle = coopRun('COOP-BOSS');
  needle.blindIndex = 2;
  needle.anteBossId = 'pinPoint';
  needle.beginBlind();
  assert.equal(needle.round.handsLeft, 2);

  const water = coopRun('COOP-WATER');
  water.blindIndex = 2;
  water.anteBossId = 'deepWater';
  water.beginBlind();
  assert.equal(water.players[0].discardsLeft, 0);
  assert.equal(water.discard([water.players[0].hand[0].id]).ok, false);
});

test('player contribution totals survive into the next blind', () => {
  const game = coopRun('COOP-TOTAL');
  game.beginBlind();
  game.round.target = 1;
  const result = game.playHand([game.players[0].hand[0].id]);
  assert.ok(result.won);
  const score = game.players[0].score;
  const hands = game.players[0].hands;
  assert.ok(score > 0);
  assert.ok(game.nextBlind().ok);
  assert.ok(game.beginBlind().ok);
  assert.equal(game.players[0].score, score);
  assert.equal(game.players[0].hands, hands);
});

test('iron hook discards from the player who just acted', () => {
  const game = coopRun('COOP-HOOK');
  game.blindIndex = 2;
  game.anteBossId = 'ironHook';
  game.beginBlind();
  game.round.target = 999999;
  const result = game.playHand([game.players[0].hand[0].id]);
  assert.ok(result.ok);
  assert.equal(game.turn, 1);
  assert.equal(game.players[0].hand.length, 5);
  assert.equal(game.players[1].hand.length, 8);
  assert.equal(game.round.discardPile.length, 3);
});

test('a co-op run snapshot round-trips both hands and the turn', () => {
  const game = coopRun('COOP-SAVE');
  game.beginBlind();
  game.round.target = 999999;
  game.playHand([game.players[0].hand[0].id]);
  game.playHand([game.players[1].hand[0].id]);
  game.discard([game.players[0].hand[0].id]);

  const encoded = JSON.stringify(game.snapshot());
  assert.ok(!encoded.includes('Set'));
  const restored = Game.fromSnapshot(JSON.parse(encoded));

  assert.equal(restored.coop, true);
  assert.equal(restored.turn, game.turn);
  assert.equal(restored.sync, game.sync);
  assert.deepEqual(
    restored.players.map((player) => player.hand.map((card) => card.id)),
    game.players.map((player) => player.hand.map((card) => card.id)),
  );
  assert.deepEqual(
    restored.players.map((player) => player.discardsLeft),
    game.players.map((player) => player.discardsLeft),
  );
  assert.deepEqual(
    restored.players.map((player) => player.score),
    game.players.map((player) => player.score),
  );
  assert.ok(restored.playHand([restored.currentHand[0].id]).ok);
});
