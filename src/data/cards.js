export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];

export const SUIT_INFO = {
  spades: { symbol: '♠', name: '黑桃', color: 'black' },
  hearts: { symbol: '♥', name: '红桃', color: 'red' },
  diamonds: { symbol: '♦', name: '方块', color: 'red' },
  clubs: { symbol: '♣', name: '梅花', color: 'black' },
};

export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const FACE_LABELS = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

export const ENHANCEMENTS = {
  bonus: { name: '奖励', desc: '+30 筹码' },
  mult: { name: '倍数', desc: '+4 倍数' },
  glass: { name: '玻璃', desc: '×2 倍数，1/4 概率碎裂' },
  steel: { name: '钢铁', desc: '留在手中时 ×1.5 倍数' },
  gold: { name: '黄金', desc: '回合结束留在手中获得 $3' },
  wild: { name: '万能', desc: '视为任意花色' },
  stone: { name: '石头', desc: '+50 筹码，无点数与花色' },
  lucky: { name: '幸运', desc: '1/5 概率 +20 倍数，1/15 概率 +$20' },
};

export function rankLabel(rank) {
  return FACE_LABELS[rank] ?? String(rank);
}

export function cardName(card) {
  if (card.enhancement === 'stone') return '石头牌';
  return `${SUIT_INFO[card.suit]?.name ?? ''}${rankLabel(card.rank)}`;
}

export function isFace(card) {
  return card.enhancement !== 'stone' && card.rank >= 11 && card.rank <= 13;
}

export function isWild(card) {
  return card.enhancement === 'wild';
}

export function isStone(card) {
  return card.enhancement === 'stone';
}

/** A card has a suit for flush/scoring purposes (stone cards have none). */
export function hasSuit(card, suit) {
  if (isStone(card)) return false;
  return card.suit === suit || isWild(card);
}

export function cardChipValue(card) {
  if (isStone(card)) return 50;
  if (card.rank === 14) return 11;
  return Math.min(card.rank, 10);
}

export function createStandardDeck() {
  const cards = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      cards.push({
        id: `${suit}-${rank}`,
        rank,
        suit,
        enhancement: null,
        debuffed: false,
        faceDown: false,
      });
    }
  }
  return cards;
}

export function cloneCard(card) {
  return { ...card };
}

export function sortByRank(cards) {
  return [...cards].sort((a, b) => {
    const suitOrder = SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);
    return a.rank - b.rank || suitOrder;
  });
}

export function sortBySuit(cards) {
  return [...cards].sort((a, b) => {
    const suitOrder = SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);
    return suitOrder || a.rank - b.rank;
  });
}
