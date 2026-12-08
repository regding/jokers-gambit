import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, MAX_JOKERS } from '../src/engine/game.js';

function winRound(seed = 'shop-seed') {
  const game = new Game({ seed });
  game.start();
  game.beginBlind();
  game.round.target = 1;
  game.playHand([game.round.hand[0].id]);
  return game;
}

test('shop offers four items: two jokers, one planet and one tarot', () => {
  const game = winRound();
  assert.equal(game.phase, 'shop');
  assert.equal(game.shop.items.length, 4);
  assert.equal(game.shop.items.filter((item) => item.kind === 'openingClown').length, 2);
  assert.equal(game.shop.items.filter((item) => item.subkind === 'planet').length, 1);
  assert.equal(game.shop.items.filter((item) => item.subkind === 'tarot').length, 1);
  assert.ok(game.shop.items.every((item) => item.cost > 0 && !item.sold));
});

test('buying a joker deducts money, fills a slot and marks the item sold', () => {
  const game = winRound();
  game.money = 100;
  const index = game.shop.items.findIndex((item) => item.kind === 'openingClown');
  const item = game.shop.items[index];
  const before = game.money;
  const result = game.buyShopItem(index);

  assert.ok(result.ok);
  assert.equal(game.money, before - item.cost);
  assert.equal(game.jokers.length, 1);
  assert.ok(item.sold);
  assert.equal(game.buyShopItem(index).ok, false);
});

test('buying a consumable respects the two-slot limit', () => {
  const game = winRound();
  game.money = 100;
  const index = game.shop.items.findIndex((item) => item.kind === 'consumable');
  assert.ok(game.buyShopItem(index).ok);
  assert.equal(game.consumables.length, 1);

  game.addConsumable('mercury');
  const another = game.shop.items.findIndex((item) => item.kind === 'consumable' && !item.sold);
  assert.ok(another >= 0);
  const blocked = game.buyShopItem(another);
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /槽位/);
});

test('buying respects the five-joker limit', () => {
  const game = winRound();
  game.money = 100;
  for (let i = 0; i < MAX_JOKERS; i += 1) game.addJoker('openingClown');
  const index = game.shop.items.findIndex((item) => item.kind === 'openingClown');
  const blocked = game.buyShopItem(index);
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /槽位/);
  assert.equal(game.jokers.length, MAX_JOKERS);
});

test('buying without enough money is refused', () => {
  const game = winRound();
  game.money = 0;
  const index = game.shop.items.findIndex((item) => item.kind === 'openingClown');
  const blocked = game.buyShopItem(index);
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /金钱/);
  assert.equal(game.shop.items[index].sold, false);
});

test('reroll costs two dollars and then increases', () => {
  const game = winRound();
  game.money = 100;
  const beforeUids = game.shop.items.map((item) => item.uid);
  assert.equal(game.getRerollCost(), 2);
  const result = game.rerollShop();
  assert.ok(result.ok);
  assert.equal(game.money, 98);
  assert.equal(game.shop.rerolls, 1);
  assert.equal(game.getRerollCost(), 3);
  assert.notDeepEqual(game.shop.items.map((item) => item.uid), beforeUids);
  assert.equal(game.shop.items.length, 4);
});

test('reroll without enough money is refused', () => {
  const game = winRound();
  game.money = 1;
  const result = game.rerollShop();
  assert.equal(result.ok, false);
  assert.equal(game.money, 1);
  assert.equal(game.shop.rerolls, 0);
});

test('jokers and consumables can be sold in the shop', () => {
  const game = winRound();
  game.money = 10;
  const joker = game.addJoker('boxOffice');
  const soldJoker = game.sellJoker(joker.uid);
  assert.ok(soldJoker.ok);
  assert.equal(soldJoker.refund, 3);
  assert.equal(game.money, 13);
  assert.equal(game.jokers.length, 0);

  const consumable = game.addConsumable('mercury');
  const soldConsumable = game.sellConsumable(consumable.uid);
  assert.ok(soldConsumable.ok);
  assert.equal(soldConsumable.refund, 1);
  assert.equal(game.money, 14);
  assert.equal(game.consumables.length, 0);
});

test('selling is only allowed in the shop', () => {
  const game = new Game({ seed: 'sell-lock' });
  game.start();
  const joker = game.addJoker('openingClown');
  const result = game.sellJoker(joker.uid);
  assert.equal(result.ok, false);
});

test('jokers can be reordered for scoring position', () => {
  const game = new Game({ seed: 'reorder' });
  game.start();
  const first = game.addJoker('openingClown');
  const second = game.addJoker('scribe');

  assert.equal(game.moveJoker(second.uid, -1).ok, true);
  assert.deepEqual(game.jokers.map((joker) => joker.uid), [second.uid, first.uid]);
  assert.equal(game.moveJoker(second.uid, -1).ok, false);
  assert.equal(game.moveJoker(first.uid, 1).ok, false);
  assert.equal(game.moveJoker(first.uid, -1).ok, true);
  assert.deepEqual(game.jokers.map((joker) => joker.uid), [first.uid, second.uid]);
});

test('nextBlind moves the shop to the big blind', () => {
  const game = winRound();
  const next = game.nextBlind();
  assert.ok(next.ok);
  assert.equal(game.phase, 'select');
  assert.equal(game.blindIndex, 1);
  assert.equal(game.getBlindInfo().kind, 'big');
  assert.equal(game.getBlindInfo().target, 390);
  assert.equal(game.shop, null);
  assert.equal(game.round, null);
});
