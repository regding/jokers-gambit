import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/engine/game.js';
import { mulberry32 } from '../src/engine/rng.js';

function freshGame(seed = 'SAVE-TEST') {
  const game = new Game({ seed });
  game.start();
  return game;
}

test('mulberry32 exposes a serializable cursor', () => {
  const first = mulberry32(12345);
  first();
  first();
  first();
  const state = first.getState();
  const expected = [first(), first(), first()];

  const restored = mulberry32(1);
  restored.setState(state);
  assert.deepEqual([restored(), restored(), restored()], expected);
});

test('a full run snapshot round-trips without losing state', () => {
  const game = freshGame();
  game.addJoker('iceCreamStand');
  game.addConsumable('mercury');
  game.beginBlind();
  game.useConsumable(0);
  const first = game.round.hand[0];
  const play = game.playHand([first.id]);
  assert.ok(play.ok);
  game.discard([game.round.hand[0].id]);

  const before = game.snapshot();
  const encoded = JSON.stringify(before);
  assert.ok(!encoded.includes('Set'));
  const restored = Game.fromSnapshot(JSON.parse(encoded));

  assert.equal(restored.phase, game.phase);
  assert.equal(restored.money, game.money);
  assert.equal(restored.ante, game.ante);
  assert.equal(restored.blindIndex, game.blindIndex);
  assert.equal(restored.round.target, game.round.target);
  assert.equal(restored.round.handsLeft, game.round.handsLeft);
  assert.equal(restored.round.discardsLeft, game.round.discardsLeft);
  assert.equal(restored.round.roundScore, game.round.roundScore);
  assert.deepEqual(restored.round.hand.map((card) => card.id), game.round.hand.map((card) => card.id));
  assert.deepEqual(
    restored.round.drawPile.map((card) => card.id),
    game.round.drawPile.map((card) => card.id),
  );
  assert.deepEqual(
    restored.round.discardPile.map((card) => card.id),
    game.round.discardPile.map((card) => card.id),
  );
  assert.deepEqual(restored.jokers.map((joker) => joker.defId), game.jokers.map((joker) => joker.defId));
  assert.deepEqual(restored.jokers[0].state, game.jokers[0].state);
  assert.deepEqual(
    restored.consumables.map((item) => item.defId),
    game.consumables.map((item) => item.defId),
  );
  assert.deepEqual(restored.handLevels, game.handLevels);
  assert.equal(restored.planetsUsed, game.planetsUsed);
  assert.deepEqual(restored.stats, game.stats);
  assert.equal(restored.round.destroyed.size, game.round.destroyed.size);

  assert.deepEqual(
    Array.from({ length: 5 }, () => restored.rng()),
    Array.from({ length: 5 }, () => game.rng()),
  );

  assert.ok(restored.playHand([restored.round.hand[0].id]).ok);
});

test('shop state and pending purchases survive a restore', () => {
  const game = freshGame('SAVE-SHOP');
  game.beginBlind();
  game.round.target = 1;
  assert.ok(game.playHand([game.round.hand[0].id]).won);
  assert.equal(game.phase, 'shop');
  const beforeItems = game.shop.items.map((item) => ({
    kind: item.kind,
    defId: item.defId,
    cost: item.cost,
    sold: item.sold,
  }));

  const restored = Game.fromSnapshot(JSON.parse(JSON.stringify(game.snapshot())));
  assert.equal(restored.phase, 'shop');
  assert.deepEqual(
    restored.shop.items.map((item) => ({
      kind: item.kind,
      defId: item.defId,
      cost: item.cost,
      sold: item.sold,
    })),
    beforeItems,
  );
  assert.equal(restored.getRerollCost(), game.getRerollCost());
  assert.ok(restored.nextBlind().ok);
  assert.equal(restored.phase, 'select');
  assert.equal(restored.round, null);
});

test('invalid save data is rejected', () => {
  assert.throws(() => Game.fromSnapshot(null), /无效/);
  assert.throws(
    () => Game.fromSnapshot({ phase: 'menu', masterDeck: [{ id: 'x', rank: 2, suit: 'spades' }] }),
    /阶段/,
  );
  assert.throws(
    () => Game.fromSnapshot({ phase: 'playing', masterDeck: [], round: { hand: [] } }),
    /牌组/,
  );
  assert.throws(
    () => Game.fromSnapshot({ phase: 'shop', masterDeck: [{ id: 'x', rank: 2, suit: 'spades' }] }),
    /商店/,
  );
});
