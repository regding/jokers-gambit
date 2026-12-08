import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateHand,
  getHandStats,
  flushSuit,
  isStraight,
  HAND_IDS,
} from '../src/engine/poker.js';
import {
  createStandardDeck,
  cardChipValue,
  hasSuit,
  rankLabel,
  isFace,
  sortByRank,
  sortBySuit,
} from '../src/data/cards.js';

let uid = 0;
function card(rank, suit = 'spades', enhancement = null) {
  uid += 1;
  return { id: `test-${uid}`, rank, suit, enhancement, debuffed: false, faceDown: false };
}

test('standard deck has 52 unique cards', () => {
  const deck = createStandardDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((c) => c.id)).size, 52);
  assert.equal(deck.filter((c) => c.suit === 'hearts').length, 13);
});

test('rank labels and base chip values', () => {
  assert.equal(rankLabel(14), 'A');
  assert.equal(rankLabel(11), 'J');
  assert.equal(rankLabel(10), '10');
  assert.equal(cardChipValue(card(14)), 11);
  assert.equal(cardChipValue(card(13)), 10);
  assert.equal(cardChipValue(card(7)), 7);
  assert.equal(cardChipValue(card(7, 'spades', 'stone')), 50);
  assert.ok(isFace(card(12)));
  assert.ok(!isFace(card(12, 'spades', 'stone')));
});

test('detects all standard poker hands', () => {
  assert.equal(evaluateHand([card(2), card(5), card(9)]).id, 'highCard');
  assert.equal(evaluateHand([card(7), card(7, 'hearts'), card(2)]).id, 'pair');
  assert.equal(evaluateHand([card(7), card(7, 'hearts'), card(2), card(2, 'hearts')]).id, 'twoPair');
  assert.equal(evaluateHand([card(7), card(7, 'hearts'), card(7, 'diamonds'), card(2)]).id, 'threeOfAKind');
  assert.equal(
    evaluateHand([card(5, 'spades'), card(6, 'hearts'), card(7, 'diamonds'), card(8, 'clubs'), card(9, 'spades')]).id,
    'straight',
  );
  assert.equal(
    evaluateHand([card(2, 'hearts'), card(5, 'hearts'), card(9, 'hearts'), card(11, 'hearts'), card(13, 'hearts')]).id,
    'flush',
  );
  assert.equal(
    evaluateHand([card(7), card(7, 'hearts'), card(7, 'diamonds'), card(2), card(2, 'hearts')]).id,
    'fullHouse',
  );
  assert.equal(
    evaluateHand([card(7), card(7, 'hearts'), card(7, 'diamonds'), card(7, 'clubs'), card(2)]).id,
    'fourOfAKind',
  );
  assert.equal(
    evaluateHand([card(5, 'hearts'), card(6, 'hearts'), card(7, 'hearts'), card(8, 'hearts'), card(9, 'hearts')]).id,
    'straightFlush',
  );
});

test('detects exotic hands with duplicate ranks', () => {
  assert.equal(
    evaluateHand([card(7, 'spades'), card(7, 'hearts'), card(7, 'diamonds'), card(7, 'clubs'), card(7, 'spades')]).id,
    'fiveOfAKind',
  );
  assert.equal(
    evaluateHand([card(7, 'hearts'), card(7, 'hearts'), card(7, 'hearts'), card(2, 'hearts'), card(2, 'hearts')]).id,
    'flushHouse',
  );
  assert.equal(
    evaluateHand([card(7, 'hearts'), card(7, 'hearts'), card(7, 'hearts'), card(7, 'hearts'), card(7, 'hearts')]).id,
    'flushFive',
  );
});

test('ace can play low or high in straights', () => {
  assert.equal(
    evaluateHand([card(14), card(2, 'hearts'), card(3, 'diamonds'), card(4, 'clubs'), card(5, 'spades')]).id,
    'straight',
  );
  assert.equal(
    evaluateHand([card(10), card(11, 'hearts'), card(12, 'diamonds'), card(13, 'clubs'), card(14, 'spades')]).id,
    'straight',
  );
  assert.equal(
    evaluateHand([card(14), card(2, 'hearts'), card(3, 'diamonds'), card(4, 'clubs'), card(6, 'spades')]).id,
    'highCard',
  );
});

test('four fingers allows 4-card flushes and straights', () => {
  const fourFlush = [card(2, 'hearts'), card(5, 'hearts'), card(9, 'hearts'), card(11, 'hearts'), card(3, 'spades')];
  assert.equal(evaluateHand(fourFlush).id, 'highCard');
  assert.equal(evaluateHand(fourFlush, { fourFingers: true }).id, 'flush');

  const fourStraight = [card(5), card(6, 'hearts'), card(7, 'diamonds'), card(8, 'clubs'), card(13)];
  assert.equal(evaluateHand(fourStraight).id, 'highCard');
  assert.equal(evaluateHand(fourStraight, { fourFingers: true }).id, 'straight');
});

test('shortcut allows single-rank gaps in straights', () => {
  const gapped = [card(2), card(4, 'hearts'), card(6, 'diamonds'), card(8, 'clubs'), card(10, 'spades')];
  assert.equal(evaluateHand(gapped).id, 'highCard');
  assert.equal(evaluateHand(gapped, { shortcut: true }).id, 'straight');
});

test('wild cards count as any suit for flushes', () => {
  const cards = [
    card(2, 'hearts'),
    card(5, 'hearts'),
    card(9, 'hearts'),
    card(11, 'hearts'),
    card(3, 'spades', 'wild'),
  ];
  assert.equal(flushSuit(cards), 'hearts');
  assert.equal(evaluateHand(cards).id, 'flush');
  assert.ok(hasSuit(cards[4], 'clubs'));
});

test('stone cards do not participate in hand composition', () => {
  const cards = [
    card(7, 'hearts', 'stone'),
    card(7, 'diamonds', 'stone'),
    card(2, 'clubs'),
    card(5, 'spades'),
    card(9, 'hearts'),
  ];
  assert.equal(evaluateHand(cards).id, 'highCard');
  assert.ok(!hasSuit(cards[1], 'diamonds'));
});

test('debuffed cards still count for hand composition', () => {
  const cards = [
    card(2, 'hearts'),
    card(5, 'hearts'),
    card(9, 'hearts'),
    card(11, 'hearts'),
    card(13, 'hearts'),
  ];
  for (const c of cards) c.debuffed = true;
  assert.equal(evaluateHand(cards).id, 'flush');
});

test('hand stats grow with level', () => {
  const level1 = getHandStats('pair', 1);
  assert.deepEqual(
    { chips: level1.chips, mult: level1.mult, level: level1.level },
    { chips: 10, mult: 2, level: 1 },
  );
  const level3 = getHandStats('pair', 3);
  assert.deepEqual(
    { chips: level3.chips, mult: level3.mult, level: level3.level },
    { chips: 40, mult: 4, level: 3 },
  );
  const high = getHandStats('highCard', 2);
  assert.deepEqual({ chips: high.chips, mult: high.mult }, { chips: 15, mult: 2 });
});

test('hand ids are ordered strongest first', () => {
  assert.equal(HAND_IDS[0], 'flushFive');
  assert.equal(HAND_IDS.at(-1), 'highCard');
  assert.ok(isStraight([card(5), card(6), card(7), card(8), card(9)], 5, false));
});

test('sorts hands by rank or by suit without mutating the input', () => {
  const cards = [
    card(10, 'clubs'),
    card(2, 'hearts'),
    card(14, 'spades'),
    card(2, 'diamonds'),
    card(7, 'hearts'),
  ];

  const byRank = sortByRank(cards);
  assert.deepEqual(byRank.map((c) => c.rank), [2, 2, 7, 10, 14]);
  assert.deepEqual(byRank.map((c) => c.suit), ['hearts', 'diamonds', 'hearts', 'clubs', 'spades']);

  const bySuit = sortBySuit(cards);
  assert.deepEqual(bySuit.map((c) => c.suit), ['spades', 'hearts', 'hearts', 'diamonds', 'clubs']);
  assert.deepEqual(bySuit.map((c) => c.rank), [14, 2, 7, 2, 10]);

  assert.equal(cards[0].rank, 10);
  assert.equal(cards[0].suit, 'clubs');
});
