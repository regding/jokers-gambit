export const BLINDS = [
  { id: 'small', name: '小盲注', reward: 3, icon: '🔵' },
  { id: 'big', name: '大盲注', reward: 4, icon: '🟠' },
  { id: 'boss', name: '头目关', reward: 5, icon: '🔴' },
];

/** Original target-score curve for the first eight antes. */
export const ANTE_TARGETS = [
  [260, 390, 520],
  [700, 1050, 1400],
  [1750, 2625, 3500],
  [4000, 6000, 8000],
  [8800, 13200, 17600],
  [17500, 26250, 35000],
  [33000, 49500, 66000],
  [60000, 90000, 120000],
];

export function getBlindTarget(ante, blindIndex) {
  const row = ANTE_TARGETS[ante - 1];
  if (row) return row[blindIndex];
  const base = 120000 * Math.pow(1.55, ante - 8);
  return Math.round(base * [1, 1.5, 2][blindIndex]);
}

export const BOSS_LIST = [
  {
    id: 'curtainWall',
    name: '幕墙',
    icon: '🧱',
    desc: '目标分数翻倍',
    targetMultiplier: 2,
  },
  {
    id: 'pinPoint',
    name: '针尖',
    icon: '🪡',
    desc: '本回合只能出 1 次牌',
    hands: 1,
  },
  {
    id: 'deepWater',
    name: '深水',
    icon: '💧',
    desc: '本回合没有弃牌次数',
    discards: 0,
  },
  {
    id: 'ironHook',
    name: '铁钩',
    icon: '🪝',
    desc: '每打出一手牌后随机弃掉 2 张手牌',
  },
  {
    id: 'medium',
    name: '灵媒',
    icon: '🔮',
    desc: '每手必须打出恰好 5 张牌',
    requiresCards: 5,
  },
  {
    id: 'watcher',
    name: '窥视之眼',
    icon: '👁️',
    desc: '本回合不能重复打出同一牌型',
  },
  {
    id: 'sophist',
    name: '诡辩之口',
    icon: '👄',
    desc: '本回合只能打出第一次使用的牌型',
  },
  {
    id: 'ironGrip',
    name: '铁腕',
    icon: '💪',
    desc: '打出的牌型等级 -1',
  },
  {
    id: 'clubSeal',
    name: '梅花封印',
    icon: '♣️',
    desc: '所有梅花牌被禁用',
    debuffSuit: 'clubs',
  },
  {
    id: 'diamondSeal',
    name: '方块封印',
    icon: '🪟',
    desc: '所有方块牌被禁用',
    debuffSuit: 'diamonds',
  },
  {
    id: 'heartSeal',
    name: '红桃封印',
    icon: '🗣️',
    desc: '所有红桃牌被禁用',
    debuffSuit: 'hearts',
  },
  {
    id: 'spadeSeal',
    name: '黑桃封印',
    icon: '🌿',
    desc: '所有黑桃牌被禁用',
    debuffSuit: 'spades',
  },
  {
    id: 'maskFish',
    name: '面具鱼',
    icon: '🐟',
    desc: '抽到的牌背面朝上',
    faceDown: true,
  },
  {
    id: 'twoFace',
    name: '双面小丑',
    icon: '🃏',
    desc: '除非打出恰好 2 张牌，否则所有牌被禁用',
  },
  {
    id: 'ember',
    name: '燧火',
    icon: '🔥',
    desc: '牌型的基础筹码和倍数减半',
  },
  {
    id: 'brand',
    name: '烙印',
    icon: '🔖',
    desc: '所有 J/Q/K 被禁用',
    debuffFace: true,
  },
];

export const BOSSES = Object.fromEntries(BOSS_LIST.map((boss) => [boss.id, boss]));
export const BOSS_IDS = BOSS_LIST.map((boss) => boss.id);
