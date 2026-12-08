import { isFace, isStone, isWild, SUIT_INFO } from '../data/cards.js';

/**
 * Poker hands in priority order. Level growth values are per level.
 */
export const HAND_TYPES = {
  flushFive: {
    id: 'flushFive',
    name: '同花五条',
    order: 12,
    baseChips: 160,
    baseMult: 16,
    levelChips: 40,
    levelMult: 3,
  },
  flushHouse: {
    id: 'flushHouse',
    name: '同花葫芦',
    order: 11,
    baseChips: 140,
    baseMult: 14,
    levelChips: 40,
    levelMult: 4,
  },
  fiveOfAKind: {
    id: 'fiveOfAKind',
    name: '五条',
    order: 10,
    baseChips: 120,
    baseMult: 12,
    levelChips: 35,
    levelMult: 3,
  },
  straightFlush: {
    id: 'straightFlush',
    name: '同花顺',
    order: 9,
    baseChips: 100,
    baseMult: 8,
    levelChips: 40,
    levelMult: 4,
  },
  fourOfAKind: {
    id: 'fourOfAKind',
    name: '四条',
    order: 8,
    baseChips: 60,
    baseMult: 7,
    levelChips: 30,
    levelMult: 3,
  },
  fullHouse: {
    id: 'fullHouse',
    name: '葫芦',
    order: 7,
    baseChips: 40,
    baseMult: 4,
    levelChips: 25,
    levelMult: 2,
  },
  flush: {
    id: 'flush',
    name: '同花',
    order: 6,
    baseChips: 35,
    baseMult: 4,
    levelChips: 15,
    levelMult: 2,
  },
  straight: {
    id: 'straight',
    name: '顺子',
    order: 5,
    baseChips: 30,
    baseMult: 4,
    levelChips: 30,
    levelMult: 3,
  },
  threeOfAKind: {
    id: 'threeOfAKind',
    name: '三条',
    order: 4,
    baseChips: 30,
    baseMult: 3,
    levelChips: 20,
    levelMult: 2,
  },
  twoPair: {
    id: 'twoPair',
    name: '两对',
    order: 3,
    baseChips: 20,
    baseMult: 2,
    levelChips: 20,
    levelMult: 1,
  },
  pair: {
    id: 'pair',
    name: '对子',
    order: 2,
    baseChips: 10,
    baseMult: 2,
    levelChips: 15,
    levelMult: 1,
  },
  highCard: {
    id: 'highCard',
    name: '高牌',
    order: 1,
    baseChips: 5,
    baseMult: 1,
    levelChips: 10,
    levelMult: 1,
  },
};

export const HAND_IDS = Object.keys(HAND_TYPES).sort(
  (a, b) => HAND_TYPES[b].order - HAND_TYPES[a].order,
);

export const HAND_NAMES = Object.fromEntries(
  Object.values(HAND_TYPES).map((type) => [type.id, type.name]),
);

export function getHandStats(id, level = 1) {
  const type = HAND_TYPES[id] ?? HAND_TYPES.highCard;
  const lv = Math.max(1, Math.floor(level));
  return {
    id: type.id,
    name: type.name,
    level: lv,
    baseChips: type.baseChips,
    baseMult: type.baseMult,
    chips: type.baseChips + (lv - 1) * type.levelChips,
    mult: type.baseMult + (lv - 1) * type.levelMult,
  };
}

/** Returns the suit that forms a flush, or null. Wild cards count as any suit. */
export function flushSuit(cards, need = 5) {
  if (cards.length < need) return null;
  const wilds = cards.filter(isWild).length;
  if (wilds >= need) return 'wild';

  const counts = {};
  for (const card of cards) {
    if (isWild(card) || isStone(card)) continue;
    counts[card.suit] = (counts[card.suit] ?? 0) + 1;
  }
  for (const suit of Object.keys(SUIT_INFO)) {
    if ((counts[suit] ?? 0) + wilds >= need) return suit;
  }
  return null;
}

/**
 * Detects a straight among the ranks. `shortcut` allows single-rank gaps;
 * `need` is 5 normally, 4 with Four Fingers. Ace may be low or high.
 */
export function isStraight(cards, need = 5, shortcut = false) {
  if (cards.length < need) return false;
  const unique = [...new Set(cards.map((card) => card.rank))];
  if (unique.length < need) return false;

  const candidates = [unique];
  if (unique.includes(14)) candidates.push(unique.map((rank) => (rank === 14 ? 1 : rank)));

  for (const ranks of candidates) {
    const sorted = [...new Set(ranks)].sort((a, b) => a - b);
    let run = 1;
    for (let i = 1; i < sorted.length; i += 1) {
      const gap = sorted[i] - sorted[i - 1];
      if (gap <= (shortcut ? 2 : 1)) run += 1;
      else run = 1;
      if (run >= need) return true;
    }
  }
  return false;
}

/**
 * Evaluates the best poker hand in `cards`. Stone cards are excluded from
 * rank/suit composition but still score their own chips elsewhere.
 */
export function evaluateHand(cards, { fourFingers = false, shortcut = false } = {}) {
  const usable = cards.filter((card) => !isStone(card));
  const need = fourFingers ? 4 : 5;

  const rankCounts = new Map();
  for (const card of usable) rankCounts.set(card.rank, (rankCounts.get(card.rank) ?? 0) + 1);
  const counts = [...rankCounts.values()].sort((a, b) => b - a);

  const flush = flushSuit(usable, need) !== null;
  const straight = isStraight(usable, need, shortcut);
  const five = (counts[0] ?? 0) >= 5;
  const four = (counts[0] ?? 0) >= 4;
  const fullHouse = (counts[0] ?? 0) >= 3 && (counts[1] ?? 0) >= 2;
  const three = (counts[0] ?? 0) >= 3;
  const twoPair = (counts[0] ?? 0) >= 2 && (counts[1] ?? 0) >= 2;
  const pair = (counts[0] ?? 0) >= 2;

  let id = 'highCard';
  if (flush && five) id = 'flushFive';
  else if (flush && fullHouse) id = 'flushHouse';
  else if (five) id = 'fiveOfAKind';
  else if (flush && straight) id = 'straightFlush';
  else if (four) id = 'fourOfAKind';
  else if (fullHouse) id = 'fullHouse';
  else if (flush) id = 'flush';
  else if (straight) id = 'straight';
  else if (three) id = 'threeOfAKind';
  else if (twoPair) id = 'twoPair';
  else if (pair) id = 'pair';

  const type = HAND_TYPES[id];
  return { id: type.id, name: type.name, order: type.order };
}

export { isFace };
