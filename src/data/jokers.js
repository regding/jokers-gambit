import { hasSuit, isFace, isStone, SUIT_INFO } from '../data/cards.js';
import { HAND_TYPES } from '../engine/poker.js';

const face = (card) => isFace(card);
const rankIn = (ranks) => (card) => !isStone(card) && ranks.includes(card.rank);

function suitJoker(id, name, icon, suit, cost = 5) {
  return {
    id,
    name,
    icon,
    rarity: 'common',
    cost,
    desc: `每张计分的${SUIT_INFO[suit].name}牌 +3 倍数`,
    onScore(ctx) {
      const count = ctx.countScored((card) => hasSuit(card, suit));
      if (count > 0) ctx.addMult(count * 3, { text: `${count} 张${SUIT_INFO[suit].name}` });
    },
  };
}

function rankJoker(id, name, icon, ranks, effect, desc, rarity = 'common', cost = 4) {
  return {
    id,
    name,
    icon,
    rarity,
    cost,
    desc,
    onScore(ctx) {
      const count = ctx.countScored(rankIn(ranks));
      if (count > 0) effect(ctx, count);
    },
  };
}

export const JOKERS = {
  openingClown: {
    id: 'openingClown',
    name: '开场小丑',
    icon: '🃏',
    rarity: 'common',
    cost: 2,
    desc: '+4 倍数',
    onScore(ctx) {
      ctx.addMult(4);
    },
  },
  diamondWaiter: suitJoker('diamondWaiter', '钻石侍者', '💎', 'diamonds'),
  heartDancer: suitJoker('heartDancer', '红心舞者', '❤️', 'hearts'),
  spadeDuelist: suitJoker('spadeDuelist', '黑桃剑客', '♠️', 'spades'),
  clubDiner: suitJoker('clubDiner', '梅花食客', '♣️', 'clubs'),
  halfShow: {
    id: 'halfShow',
    name: '半场魔术',
    icon: '🌗',
    rarity: 'common',
    cost: 5,
    desc: '打出的牌不超过 3 张时 +20 倍数',
    onScore(ctx) {
      if (ctx.playedCards.length <= 3) ctx.addMult(20);
    },
  },
  groupPortrait: {
    id: 'groupPortrait',
    name: '群像画',
    icon: '🗿',
    rarity: 'common',
    cost: 4,
    desc: '每拥有 1 个小丑 +3 倍数',
    onScore(ctx) {
      ctx.addMult(ctx.jokers.length * 3);
    },
  },
  silentHand: {
    id: 'silentHand',
    name: '零弃密语',
    icon: '🔮',
    rarity: 'common',
    cost: 5,
    desc: '弃牌次数为 0 时 +15 倍数',
    onScore(ctx) {
      if ((ctx.game.discardsLeft ?? 0) === 0) ctx.addMult(15);
    },
  },
  deepSeaChips: {
    id: 'deepSeaChips',
    name: '深海筹码',
    icon: '🔵',
    rarity: 'common',
    cost: 5,
    desc: '每张剩余牌堆中的牌 +2 筹码',
    onScore(ctx) {
      const count = ctx.game.deckCount ?? 0;
      if (count > 0) ctx.addChips(count * 2, { text: `牌堆剩余 ${count} 张` });
    },
  },
  understudy: {
    id: 'understudy',
    name: '替身演员',
    icon: '🎬',
    rarity: 'rare',
    cost: 7,
    handSizeModifier: -2,
    desc: '+250 筹码，手牌上限 -2',
    onScore(ctx) {
      ctx.addChips(250);
    },
  },
  madManager: {
    id: 'madManager',
    name: '疯狂经理',
    icon: '😡',
    rarity: 'uncommon',
    cost: 4,
    desc: '+10 倍数',
    onScore(ctx) {
      ctx.addMult(10);
    },
  },
  greeter: {
    id: 'greeter',
    name: '笑脸迎宾',
    icon: '😀',
    rarity: 'uncommon',
    cost: 4,
    desc: '每张计分的 J/Q/K +5 倍数',
    onScore(ctx) {
      const count = ctx.countScored(face);
      if (count > 0) ctx.addMult(count * 5);
    },
  },
  boxOffice: {
    id: 'boxOffice',
    name: '黄金票房',
    icon: '🪙',
    rarity: 'common',
    cost: 6,
    desc: '回合结束时获得 $4',
    onRoundEnd({ addMoney }) {
      addMoney(4, '黄金小丑');
    },
  },
  numberHacker: {
    id: 'numberHacker',
    name: '数字黑客',
    icon: '💻',
    rarity: 'uncommon',
    cost: 6,
    desc: '计分的 2/3/4/5 额外触发一次',
    retrigger(card) {
      return card.rank >= 2 && card.rank <= 5;
    },
  },
  doubleStage: {
    id: 'doubleStage',
    name: '双倍舞台',
    icon: '🧦',
    rarity: 'uncommon',
    cost: 6,
    desc: '计分的 J/Q/K 额外触发一次',
    retrigger(card) {
      return isFace(card);
    },
  },
  kingAdvisor: {
    id: 'kingAdvisor',
    name: '国王顾问',
    icon: '👑',
    rarity: 'rare',
    cost: 8,
    desc: '手中每张 K ×1.5 倍数',
    onScore(ctx) {
      for (const card of ctx.heldCards) {
        if (!card.debuffed && !isStone(card) && card.rank === 13) {
          ctx.xMult(1.5, {
            source: { type: 'held', card },
            text: '男爵：手中 K',
          });
        }
      }
    },
  },
  moonWish: {
    id: 'moonWish',
    name: '月亮许愿',
    icon: '🌙',
    rarity: 'common',
    cost: 5,
    desc: '手中每张 Q +13 倍数',
    onScore(ctx) {
      const count = ctx.heldCards.filter((card) => !card.debuffed && !isStone(card) && card.rank === 12).length;
      if (count > 0) ctx.addMult(count * 13, { text: `手中 ${count} 张 Q` });
    },
  },
  finalAcrobat: {
    id: 'finalAcrobat',
    name: '终场杂技',
    icon: '🤸',
    rarity: 'rare',
    cost: 6,
    desc: '本回合最后一手牌 ×3 倍数',
    onScore(ctx) {
      if (ctx.game.isFinalHand) ctx.xMult(3);
    },
  },
  scribe: {
    id: 'scribe',
    name: '抄写员',
    icon: '📘',
    rarity: 'rare',
    cost: 10,
    desc: '复制右侧小丑的计分效果',
  },
  spark: {
    id: 'spark',
    name: '灵感火花',
    icon: '🧠',
    rarity: 'rare',
    cost: 10,
    desc: '复制最左侧小丑的计分效果',
  },
  repeatStar: {
    id: 'repeatStar',
    name: '连演明星',
    icon: '💥',
    rarity: 'common',
    cost: 5,
    desc: '本局每打出过一次此牌型 +1 倍数',
    onScore(ctx) {
      const count = ctx.game.handPlayCounts?.[ctx.handId] ?? 0;
      if (count > 0) ctx.addMult(count, { text: `本局第 ${count} 次` });
    },
  },
  evergreen: {
    id: 'evergreen',
    name: '常青演员',
    icon: '🟩',
    rarity: 'common',
    cost: 4,
    desc: '每打出一手 +1 倍数，每次弃牌 -1（每回合重置）',
    initState: () => ({ value: 0 }),
    onRoundStart({ joker }) {
      joker.state.value = 0;
    },
    onScore(ctx) {
      const joker = ctx.joker;
      if (joker.state.value > 0) ctx.addMult(joker.state.value);
      ctx.after(() => {
        joker.state.value += 1;
      });
    },
    onDiscard({ joker }) {
      joker.state.value = Math.max(0, joker.state.value - 1);
    },
  },
  tourBus: {
    id: 'tourBus',
    name: '巡演巴士',
    icon: '🚌',
    rarity: 'uncommon',
    cost: 6,
    desc: '连续打出不含 J/Q/K 的牌时 +1 倍数，含 J/Q/K 时重置',
    initState: () => ({ value: 0 }),
    onScore(ctx) {
      const joker = ctx.joker;
      if (joker.state.value > 0) ctx.addMult(joker.state.value);
      ctx.after(() => {
        if (ctx.playedCards.some((card) => !card.debuffed && face(card))) joker.state.value = 0;
        else joker.state.value += 1;
      });
    },
  },
  iceCreamStand: {
    id: 'iceCreamStand',
    name: '冰淇淋摊',
    icon: '🍦',
    rarity: 'common',
    cost: 5,
    desc: '+100 筹码，每打出一手 -5（最低 0）',
    initState: () => ({ chips: 100 }),
    onScore(ctx) {
      const joker = ctx.joker;
      if (joker.state.chips > 0) ctx.addChips(joker.state.chips);
      ctx.after(() => {
        joker.state.chips = Math.max(0, joker.state.chips - 5);
      });
    },
  },
  firstCloseup: {
    id: 'firstCloseup',
    name: '首张特写',
    icon: '📸',
    rarity: 'common',
    cost: 5,
    desc: '第一张计分牌是 J/Q/K 时 ×2 倍数',
    onScore(ctx) {
      if (ctx.scoredCards[0] && face(ctx.scoredCards[0])) ctx.xMult(2);
    },
  },
  squareStage: {
    id: 'squareStage',
    name: '四方舞台',
    icon: '🔲',
    rarity: 'common',
    cost: 4,
    desc: '每打出一手恰好 4 张牌，获得 +4 筹码',
    initState: () => ({ chips: 0 }),
    onScore(ctx) {
      const joker = ctx.joker;
      if (joker.state.chips > 0) ctx.addChips(joker.state.chips);
      ctx.after(() => {
        if (ctx.playedCards.length === 4) joker.state.chips += 4;
      });
    },
  },
  stageRunner: {
    id: 'stageRunner',
    name: '跑场演员',
    icon: '🏃',
    rarity: 'common',
    cost: 6,
    desc: '打出顺子时获得 +15 筹码',
    initState: () => ({ chips: 0 }),
    onScore(ctx) {
      const joker = ctx.joker;
      if (joker.state.chips > 0) ctx.addChips(joker.state.chips);
      ctx.after(() => {
        if (ctx.handId === 'straight' || ctx.handId === 'straightFlush') joker.state.chips += 15;
      });
    },
  },
  constellationLights: {
    id: 'constellationLights',
    name: '星座灯饰',
    icon: '✨',
    rarity: 'uncommon',
    cost: 6,
    desc: '每使用一张星球牌 ×0.1 倍数',
    onScore(ctx) {
      const planets = ctx.game.planetsUsed ?? 0;
      if (planets > 0) ctx.xMult(1 + planets * 0.1, { text: `已用 ${planets} 张星球牌` });
    },
  },
  fireworks: {
    id: 'fireworks',
    name: '烟花火箭',
    icon: '🚀',
    rarity: 'uncommon',
    cost: 6,
    desc: '回合结束获得金钱，每回合 +$1',
    initState: () => ({ value: 1 }),
    onRoundEnd({ joker, addMoney }) {
      addMoney(joker.state.value, '火箭');
      joker.state.value += 1;
    },
  },
  cardPitch: {
    id: 'cardPitch',
    name: '名片推销',
    icon: '💼',
    rarity: 'common',
    cost: 4,
    desc: '计分的 J/Q/K 有 1/2 概率 +$2',
    onScore(ctx) {
      const count = ctx.countScored(face);
      for (let i = 0; i < count; i += 1) {
        if (ctx.rng() < 0.5) ctx.addMoney(2, { text: '名片' });
      }
    },
  },
  gildedGlove: {
    id: 'gildedGlove',
    name: '镀金手套',
    icon: '🏆',
    rarity: 'uncommon',
    cost: 8,
    desc: '计分的 J/Q/K 变为黄金牌',
    onScore(ctx) {
      ctx.after(() => {
        for (const card of ctx.playedCards) {
          if (!card.debuffed && face(card)) ctx.game.modifyCard?.(card.id, { enhancement: 'gold' });
        }
      });
    },
  },
  gildedTicket: {
    id: 'gildedTicket',
    name: '镀金门票',
    icon: '🎫',
    rarity: 'common',
    cost: 5,
    desc: '每张计分的黄金牌 +$4',
    onScore(ctx) {
      const count = ctx.countScored((card) => card.enhancement === 'gold');
      if (count > 0) ctx.addMoney(count * 4, { text: `${count} 张黄金牌` });
    },
  },
  spaceVisitor: {
    id: 'spaceVisitor',
    name: '太空访客',
    icon: '🛸',
    rarity: 'uncommon',
    cost: 6,
    desc: '1/4 概率升级打出的牌型',
    onScore(ctx) {
      if (ctx.rng() < 0.25) {
        ctx.game.levelUpHand?.(ctx.handId);
        ctx.notify(`太空小丑：${HAND_TYPES[ctx.handId].name}升级！`);
      }
    },
  },
  spiralLamp: rankJoker(
    'spiralLamp',
    '螺旋灯',
    '🌀',
    [14, 2, 3, 5],
    (ctx, count) => ctx.addMult(count * 8),
    '计分的 A/2/3/5 每张 +8 倍数',
    'uncommon',
    8,
  ),
  frightMask: {
    id: 'frightMask',
    name: '惊吓面具',
    icon: '😱',
    rarity: 'common',
    cost: 4,
    desc: '计分的 J/Q/K 每张 +30 筹码',
    onScore(ctx) {
      const count = ctx.countScored(face);
      if (count > 0) ctx.addChips(count * 30);
    },
  },
  evenMister: rankJoker(
    'evenMister',
    '偶数先生',
    '➗',
    [2, 4, 6, 8, 10],
    (ctx, count) => ctx.addMult(count * 4),
    '计分的 2/4/6/8/10 每张 +4 倍数',
  ),
  oddMister: rankJoker(
    'oddMister',
    '奇数先生',
    '➕',
    [14, 3, 5, 7, 9],
    (ctx, count) => ctx.addChips(count * 31),
    '计分的 A/3/5/7/9 每张 +31 筹码',
  ),
  theaterScholar: rankJoker(
    'theaterScholar',
    '剧场学者',
    '🎓',
    [14],
    (ctx, count) => {
      ctx.addChips(count * 20);
      ctx.addMult(count * 4);
    },
    '计分的 A 每张 +20 筹码、+4 倍数',
  ),
  backstageRadio: rankJoker(
    'backstageRadio',
    '后台对讲',
    '📻',
    [10, 4],
    (ctx, count) => {
      ctx.addChips(count * 10);
      ctx.addMult(count * 4);
    },
    '计分的 10 或 4 每张 +10 筹码、+4 倍数',
  ),
  laughingGuest: {
    id: 'laughingGuest',
    name: '欢笑常客',
    icon: '🤡',
    rarity: 'common',
    cost: 4,
    desc: '牌型包含对子时 +8 倍数',
    onScore(ctx) {
      const counts = new Map();
      for (const card of ctx.scoredCards) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
      if ([...counts.values()].some((n) => n >= 2)) ctx.addMult(8);
    },
  },
  quirkyGuest: {
    id: 'quirkyGuest',
    name: '古怪常客',
    icon: '🎪',
    rarity: 'common',
    cost: 5,
    desc: '牌型包含三条时 +12 倍数',
    onScore(ctx) {
      const counts = new Map();
      for (const card of ctx.scoredCards) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
      if ([...counts.values()].some((n) => n >= 3)) ctx.addMult(12);
    },
  },
  comicGuest: {
    id: 'comicGuest',
    name: '滑稽常客',
    icon: '🎩',
    rarity: 'common',
    cost: 5,
    desc: '牌型包含同花时 +10 倍数',
    onScore(ctx) {
      if (['flush', 'straightFlush', 'flushHouse', 'flushFive'].includes(ctx.handId)) ctx.addMult(10);
    },
  },
  cunningGuest: {
    id: 'cunningGuest',
    name: '狡黠常客',
    icon: '🦊',
    rarity: 'common',
    cost: 4,
    desc: '牌型包含对子时 +50 筹码',
    onScore(ctx) {
      const counts = new Map();
      for (const card of ctx.scoredCards) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
      if ([...counts.values()].some((n) => n >= 2)) ctx.addChips(50);
    },
  },
  cleverGuest: {
    id: 'cleverGuest',
    name: '机灵常客',
    icon: '🐺',
    rarity: 'common',
    cost: 5,
    desc: '牌型包含三条时 +100 筹码',
    onScore(ctx) {
      const counts = new Map();
      for (const card of ctx.scoredCards) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
      if ([...counts.values()].some((n) => n >= 3)) ctx.addChips(100);
    },
  },
  fourFingerTrick: {
    id: 'fourFingerTrick',
    name: '四指魔术',
    icon: '🖐️',
    rarity: 'uncommon',
    cost: 7,
    desc: '同花和顺子只需 4 张牌',
  },
  sidePath: {
    id: 'sidePath',
    name: '近道',
    icon: '✂️',
    rarity: 'uncommon',
    cost: 7,
    desc: '顺子可以间隔 1 个点数',
  },
  duet: {
    id: 'duet',
    name: '双人舞',
    icon: '👥',
    rarity: 'rare',
    cost: 8,
    desc: '牌型包含对子时 ×2 倍数',
    onScore(ctx) {
      const counts = new Map();
      for (const card of ctx.scoredCards) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
      if ([...counts.values()].some((n) => n >= 2)) ctx.xMult(2);
    },
  },
  trioBand: {
    id: 'trioBand',
    name: '三人乐队',
    icon: '🎭',
    rarity: 'rare',
    cost: 9,
    desc: '牌型包含三条时 ×3 倍数',
    onScore(ctx) {
      const counts = new Map();
      for (const card of ctx.scoredCards) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
      if ([...counts.values()].some((n) => n >= 3)) ctx.xMult(3);
    },
  },
  familyTroupe: {
    id: 'familyTroupe',
    name: '家族班底',
    icon: '🫂',
    rarity: 'rare',
    cost: 10,
    desc: '牌型包含四条时 ×4 倍数',
    onScore(ctx) {
      const counts = new Map();
      for (const card of ctx.scoredCards) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
      if ([...counts.values()].some((n) => n >= 4)) ctx.xMult(4);
    },
  },
  orderDirector: {
    id: 'orderDirector',
    name: '秩序导演',
    icon: '🧭',
    rarity: 'rare',
    cost: 8,
    desc: '打出顺子时 ×3 倍数',
    onScore(ctx) {
      if (ctx.handId === 'straight' || ctx.handId === 'straightFlush') ctx.xMult(3);
    },
  },
  tribeDrummer: {
    id: 'tribeDrummer',
    name: '部落鼓手',
    icon: '🛖',
    rarity: 'rare',
    cost: 8,
    desc: '打出同花时 ×2 倍数',
    onScore(ctx) {
      if (['flush', 'straightFlush', 'flushHouse', 'flushFive'].includes(ctx.handId)) ctx.xMult(2);
    },
  },
  crimsonGem: {
    id: 'crimsonGem',
    name: '猩红宝石',
    icon: '🩸',
    rarity: 'uncommon',
    cost: 7,
    desc: '每张计分的红桃牌有 1/2 概率 ×1.5 倍数',
    onScore(ctx) {
      const hearts = ctx.countScored((card) => hasSuit(card, 'hearts'));
      for (let i = 0; i < hearts; i += 1) {
        if (ctx.rng() < 0.5) ctx.xMult(1.5, { text: '血石' });
      }
    },
  },
  tableVeteran: {
    id: 'tableVeteran',
    name: '牌桌老手',
    icon: '🎲',
    rarity: 'rare',
    cost: 8,
    desc: '本回合重复打出同一牌型时 ×3 倍数',
    onScore(ctx) {
      if (ctx.game.roundPlayedTypes?.includes(ctx.handId)) ctx.xMult(3);
    },
  },
};

export const JOKER_IDS = Object.keys(JOKERS);

export function createJokerInstance(defId, uid) {
  const def = JOKERS[defId];
  if (!def) throw new Error(`Unknown joker: ${defId}`);
  return { uid, defId, state: def.initState ? def.initState() : {} };
}

export const RARITY_WEIGHTS = { common: 62, uncommon: 28, rare: 10 };

export function randomJokerDef(rng, pool = JOKER_IDS) {
  const weighted = pool.map((id) => ({ id, weight: RARITY_WEIGHTS[JOKERS[id].rarity] ?? 1 }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return JOKERS[item.id];
  }
  return JOKERS[weighted.at(-1).id];
}
