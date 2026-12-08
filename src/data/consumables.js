import { SUIT_INFO } from './cards.js';
import { HAND_TYPES } from '../engine/poker.js';
import { JOKERS } from './jokers.js';

const planet = (id, name, icon, handType) => ({
  id,
  kind: 'planet',
  name,
  icon,
  cost: 3,
  handType,
  desc: `升级「${HAND_TYPES[handType].name}」1 级`,
});

export const PLANETS = {
  pluto: planet('pluto', '冥王星', '🌑', 'highCard'),
  mercury: planet('mercury', '水星', '☿️', 'pair'),
  uranus: planet('uranus', '天王星', '🔭', 'twoPair'),
  venus: planet('venus', '金星', '♀️', 'threeOfAKind'),
  saturn: planet('saturn', '土星', '🪐', 'straight'),
  jupiter: planet('jupiter', '木星', '♃', 'flush'),
  earth: planet('earth', '地球', '🌍', 'fullHouse'),
  mars: planet('mars', '火星', '♂️', 'fourOfAKind'),
  neptune: planet('neptune', '海王星', '🔱', 'straightFlush'),
};

function suitTarot(id, name, icon, suit) {
  return {
    id,
    kind: 'tarot',
    name,
    icon,
    cost: 3,
    target: { min: 1, max: 3 },
    desc: `将最多 3 张选中的牌变为${SUIT_INFO[suit].name}`,
    apply(game, cards) {
      for (const card of cards) game.modifyCard(card.id, { suit });
      return { ok: true, message: `${cards.length} 张牌变为${SUIT_INFO[suit].name}` };
    },
  };
}

function enhanceTarot(id, name, icon, enhancement, target = 1) {
  const desc = {
    bonus: '选中的牌获得「奖励」强化（+30 筹码）',
    mult: '选中的牌获得「倍数」强化（+4 倍数）',
    glass: '选中的牌获得「玻璃」强化（×2 倍数，可能碎裂）',
    steel: '选中的牌获得「钢铁」强化（在手 ×1.5 倍数）',
    gold: '选中的牌获得「黄金」强化（回合结束在手 +$3）',
    wild: '选中的牌获得「万能」强化（视为任意花色）',
    stone: '选中的牌获得「石头」强化（+50 筹码，无点数花色）',
    lucky: '选中的牌获得「幸运」强化',
  }[enhancement];
  return {
    id,
    kind: 'tarot',
    name,
    icon,
    cost: 3,
    target: { min: 1, max: target },
    desc,
    apply(game, cards) {
      for (const card of cards) game.modifyCard(card.id, { enhancement });
      return { ok: true, message: `${cards.length} 张牌获得强化` };
    },
  };
}

export const TAROTS = {
  hermit: {
    id: 'hermit',
    kind: 'tarot',
    name: '隐士',
    icon: '🕯️',
    cost: 3,
    desc: '金钱翻倍，最多获得 $20',
    apply(game) {
      const gain = Math.min(game.money, 20);
      game.money += gain;
      return { ok: true, message: `隐士：获得 $${gain}` };
    },
  },
  star: suitTarot('star', '星星', '⭐', 'diamonds'),
  moon: suitTarot('moon', '月亮', '🌙', 'clubs'),
  sun: suitTarot('sun', '太阳', '☀️', 'hearts'),
  world: suitTarot('world', '世界', '🌐', 'spades'),
  strength: {
    id: 'strength',
    kind: 'tarot',
    name: '力量',
    icon: '💪',
    cost: 3,
    target: { min: 1, max: 2 },
    desc: '最多 2 张选中的牌点数 +1（A 变为 2）',
    apply(game, cards) {
      for (const card of cards) {
        const rank = card.rank === 14 ? 2 : card.rank + 1;
        game.modifyCard(card.id, { rank });
      }
      return { ok: true, message: `${cards.length} 张牌点数提升` };
    },
  },
  lovers: enhanceTarot('lovers', '恋人', '💕', 'wild'),
  chariot: enhanceTarot('chariot', '战车', '🛞', 'steel'),
  justice: enhanceTarot('justice', '正义', '⚖️', 'glass'),
  devil: enhanceTarot('devil', '恶魔', '😈', 'gold'),
  tower: enhanceTarot('tower', '高塔', '🏰', 'stone'),
  empress: enhanceTarot('empress', '女皇', '👸', 'mult', 2),
  hierophant: enhanceTarot('hierophant', '教皇', '⛪', 'bonus', 2),
  hangedMan: {
    id: 'hangedMan',
    kind: 'tarot',
    name: '倒吊人',
    icon: '🙃',
    cost: 3,
    target: { min: 1, max: 2 },
    desc: '摧毁最多 2 张选中的牌',
    apply(game, cards) {
      for (const card of cards) game.removeCard(card.id);
      return { ok: true, message: `摧毁了 ${cards.length} 张牌` };
    },
  },
  judgement: {
    id: 'judgement',
    kind: 'tarot',
    name: '审判',
    icon: '📯',
    cost: 3,
    desc: '生成一张随机小丑',
    apply(game) {
      const joker = game.addRandomJoker();
      if (!joker) return { ok: false, reason: '小丑槽位已满' };
      return { ok: true, message: `审判：获得「${JOKERS[joker.defId].name}」` };
    },
  },
};

export const CONSUMABLES = { ...PLANETS, ...TAROTS };
export const PLANET_IDS = Object.keys(PLANETS);
export const TAROT_IDS = Object.keys(TAROTS);
export const CONSUMABLE_IDS = Object.keys(CONSUMABLES);
