import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreHand } from '../src/engine/scoring.js';
import { createJokerInstance, JOKERS, JOKER_IDS } from '../src/data/jokers.js';

let uid = 0;
let jid = 0;
function card(rank, suit = 'spades', enhancement = null) {
  uid += 1;
  return { id: `c-${uid}`, rank, suit, enhancement, debuffed: false, faceDown: false };
}
function joker(id) {
  jid += 1;
  return createJokerInstance(id, `j-${jid}`);
}
function game(overrides = {}) {
  return {
    discardsLeft: 3,
    deckCount: 0,
    handsLeft: 4,
    isFinalHand: false,
    handPlayCounts: {},
    planetsUsed: 0,
    bossId: null,
    roundPlayedTypes: [],
    ...overrides,
  };
}
function score(played, { held = [], jokers = [], game: gameState = game(), handLevels = {}, rng = () => 0.99 } = {}) {
  return scoreHand({
    playedCards: played,
    heldCards: held,
    jokers,
    game: gameState,
    handLevels,
    rng,
  });
}

test('scores a basic pair with card chips and hand multipliers', () => {
  const result = score([card(7), card(7, 'hearts')]);
  assert.equal(result.handType, 'pair');
  assert.equal(result.chips, 24); // 10 base + 7 + 7
  assert.equal(result.mult, 2);
  assert.equal(result.score, 48);
  assert.equal(result.events[0].kind, 'base');
  assert.equal(result.events.at(-1).kind, 'final');
  assert.equal(result.events.at(-1).score, 48);
});

test('face cards score 10 chips and aces 11', () => {
  const result = score([card(13), card(13, 'hearts'), card(14), card(14, 'hearts')]);
  assert.equal(result.handType, 'twoPair');
  assert.equal(result.chips, 20 + 10 + 10 + 11 + 11);
  assert.equal(result.score, (62) * 2);
});

test('card enhancements add chips, mult and xmult', () => {
  const bonus = score([card(7, 'spades', 'bonus'), card(7, 'hearts')]);
  assert.equal(bonus.chips, 10 + 37 + 7);

  const mult = score([card(7, 'spades', 'mult'), card(7, 'hearts')]);
  assert.equal(mult.mult, 6);
  assert.equal(mult.score, 24 * 6);

  const glass = score([card(7, 'spades', 'glass'), card(7, 'hearts')], { rng: () => 0.99 });
  assert.equal(glass.mult, 4);
  assert.equal(glass.score, 24 * 4);
});

test('glass can shatter and calls destroyCard', () => {
  const destroyed = [];
  const result = score([card(7, 'spades', 'glass'), card(7, 'hearts')], {
    rng: () => 0,
    game: game({ destroyCard: (id) => destroyed.push(id) }),
  });
  assert.deepEqual(destroyed, [result.playedCards[0].id]);
  assert.ok(result.events.some((event) => event.kind === 'destroy'));
});

test('lucky cards can grant mult and money', () => {
  const result = score([card(7, 'spades', 'lucky'), card(7, 'hearts')], { rng: () => 0 });
  assert.equal(result.mult, 22);
  assert.equal(result.moneyEarned, 20);
  assert.equal(result.score, 24 * 22);
});

test('held steel cards multiply mult', () => {
  const steel = card(2, 'clubs', 'steel');
  const result = score([card(7), card(7, 'hearts')], { held: [steel] });
  assert.equal(result.mult, 3);
  assert.equal(result.score, 72);
  assert.ok(result.events.some((event) => event.kind === 'held' && event.stat === 'xmult'));
});

test('flat mult joker applies', () => {
  const result = score([card(7), card(7, 'hearts')], { jokers: [joker('openingClown')] });
  assert.equal(result.mult, 6);
  assert.equal(result.score, 144);
});

test('joker order matters for additive vs multiplicative effects', () => {
  const additiveFirst = score([card(7), card(7, 'hearts')], {
    jokers: [joker('openingClown'), joker('finalAcrobat')],
    game: game({ isFinalHand: true }),
  });
  const multiplicativeFirst = score([card(7), card(7, 'hearts')], {
    jokers: [joker('finalAcrobat'), joker('openingClown')],
    game: game({ isFinalHand: true }),
  });
  assert.equal(additiveFirst.mult, 18);
  assert.equal(additiveFirst.score, 432);
  assert.equal(multiplicativeFirst.mult, 10);
  assert.equal(multiplicativeFirst.score, 240);
});

test('suit jokers count scored cards of that suit and wilds', () => {
  const result = score([card(7, 'diamonds'), card(7, 'hearts')], { jokers: [joker('diamondWaiter')] });
  assert.equal(result.mult, 5);
  assert.equal(result.score, 120);

  const wild = score([card(7, 'spades', 'wild'), card(7, 'hearts')], { jokers: [joker('heartDancer')] });
  assert.equal(wild.mult, 8); // both the wild and the heart count as hearts
});

test('retrigger jokers score cards multiple times', () => {
  const result = score(
    [card(3), card(3, 'hearts'), card(3, 'diamonds')],
    { jokers: [joker('numberHacker')] },
  );
  assert.equal(result.handType, 'threeOfAKind');
  assert.equal(result.chips, 30 + 3 * 3 * 2);
  assert.equal(result.score, 48 * 3);
});

test('held-king joker multiplies for each king held in hand', () => {
  const result = score([card(7), card(7, 'hearts')], {
    held: [card(13, 'clubs'), card(13, 'diamonds')],
    jokers: [joker('kingAdvisor')],
  });
  assert.equal(result.mult, 4.5);
  assert.equal(result.score, Math.round(24 * 4.5));
});

test('copy joker copies the joker on its right', () => {
  const result = score([card(7), card(7, 'hearts')], {
    jokers: [joker('scribe'), joker('openingClown'), joker('openingClown')],
  });
  assert.equal(result.mult, 2 + 4 + 4 + 4);
  assert.equal(result.score, 24 * 14);
});

test('leftmost-copy joker copies the first joker', () => {
  const result = score([card(7), card(7, 'hearts')], {
    jokers: [joker('openingClown'), joker('spark')],
  });
  assert.equal(result.mult, 10);
});

test('first-scored-card joker triggers only on a face card', () => {
  const first = score([card(13), card(2, 'hearts')], { jokers: [joker('firstCloseup')] });
  assert.equal(first.mult, 2); // high card base 1, doubled
  const second = score([card(2), card(13, 'hearts')], { jokers: [joker('firstCloseup')] });
  assert.equal(second.mult, 1);
});

test('repeat-play joker scales with previous plays', () => {
  const result = score([card(7), card(7, 'hearts')], {
    jokers: [joker('repeatStar')],
    game: game({ handPlayCounts: { pair: 3 } }),
  });
  assert.equal(result.mult, 5);
});

test('hand levels increase base stats', () => {
  const result = score([card(7), card(7, 'hearts')], { handLevels: { pair: 3 } });
  assert.equal(result.level, 3);
  assert.equal(result.chips, 40 + 14);
  assert.equal(result.mult, 4);
  assert.equal(result.score, 54 * 4);
});

test('debuffed cards do not score chips or trigger jokers', () => {
  const debuffed = card(7, 'diamonds');
  debuffed.debuffed = true;
  const result = score([debuffed, card(7, 'hearts')], { jokers: [joker('diamondWaiter')] });
  assert.equal(result.chips, 17);
  assert.equal(result.mult, 2);
  assert.ok(result.events.some((event) => event.text === '禁用'));
});

test('ember rule halves the base hand values only', () => {
  const result = score([card(7), card(7, 'hearts')], { game: game({ bossId: 'ember' }) });
  assert.equal(result.chips, 5 + 14);
  assert.equal(result.mult, 1);
  assert.equal(result.score, 19);
});

test('deck-count joker counts cards left in the deck', () => {
  const result = score([card(7), card(7, 'hearts')], {
    jokers: [joker('deepSeaChips')],
    game: game({ deckCount: 20 }),
  });
  assert.equal(result.chips, 24 + 40);
});

test('level-up joker can level up the played hand', () => {
  let levelled = null;
  const result = score([card(7), card(7, 'hearts')], {
    jokers: [joker('spaceVisitor')],
    game: game({ levelUpHand: (id) => { levelled = id; } }),
    rng: () => 0,
  });
  assert.equal(levelled, 'pair');
  assert.ok(result.events.some((event) => event.kind === 'notice'));
});

test('gold-touch joker turns scored face cards gold', () => {
  const changes = [];
  score([card(13), card(13, 'hearts')], {
    jokers: [joker('gildedGlove')],
    game: game({ modifyCard: (id, patch) => changes.push([id, patch]) }),
  });
  assert.equal(changes.length, 2);
  assert.deepEqual(changes[0][1], { enhancement: 'gold' });
});

test('joker catalogue is large and fully described', () => {
  assert.ok(JOKER_IDS.length >= 30, `expected 30+ jokers, got ${JOKER_IDS.length}`);
  for (const id of JOKER_IDS) {
    const def = JOKERS[id];
    assert.equal(def.id, id);
    assert.ok(def.name && def.icon && def.desc && def.rarity);
    assert.ok(def.cost >= 1);
  }
});

test('additional rare xmult jokers reward hand composition', () => {
  const pair = score([card(7), card(7, 'hearts')], { jokers: [joker('duet')] });
  assert.equal(pair.mult, 4);

  const trio = score([card(7), card(7, 'hearts'), card(7, 'diamonds')], {
    jokers: [joker('trioBand')],
  });
  assert.equal(trio.mult, 9);

  const family = score(
    [card(7), card(7, 'hearts'), card(7, 'diamonds'), card(7, 'clubs')],
    { jokers: [joker('familyTroupe')] },
  );
  assert.equal(family.mult, 28);

  const straight = score(
    [card(5), card(6, 'hearts'), card(7, 'diamonds'), card(8, 'clubs'), card(9, 'spades')],
    { jokers: [joker('orderDirector')] },
  );
  assert.equal(straight.mult, 12);

  const flush = score(
    [card(2, 'hearts'), card(5, 'hearts'), card(9, 'hearts'), card(11, 'hearts'), card(13, 'hearts')],
    { jokers: [joker('tribeDrummer')] },
  );
  assert.equal(flush.mult, 8);
});

test('heart-gem joker rolls x1.5 per scored heart', () => {
  const result = score([card(7, 'hearts'), card(7, 'hearts')], {
    jokers: [joker('crimsonGem')],
    rng: () => 0,
  });
  assert.equal(result.mult, 4.5);
});

test('repeat-round joker rewards repeating a hand type', () => {
  const result = score([card(7), card(7, 'hearts')], {
    jokers: [joker('tableVeteran')],
    game: game({ roundPlayedTypes: ['pair'] }),
  });
  assert.equal(result.mult, 6);
  const firstTime = score([card(7), card(7, 'hearts')], {
    jokers: [joker('tableVeteran')],
    game: game({ roundPlayedTypes: [] }),
  });
  assert.equal(firstTime.mult, 2);
});

test('every joker can run through the scoring pipeline without throwing', () => {
  for (const id of JOKER_IDS) {
    const result = scoreHand({
      playedCards: [card(7, 'hearts'), card(7, 'diamonds')],
      heldCards: [card(13, 'clubs')],
      jokers: [joker(id)],
      game: game({
        deckCount: 12,
        handPlayCounts: { pair: 1 },
        planetsUsed: 1,
        levelUpHand: () => {},
        modifyCard: () => {},
        destroyCard: () => {},
      }),
      rng: () => 0.5,
    });
    assert.equal(result.handType, 'pair', id);
    assert.ok(Number.isFinite(result.score) && result.score >= 0, id);
    assert.ok(result.events.at(-1).kind === 'final', id);
  }
});
