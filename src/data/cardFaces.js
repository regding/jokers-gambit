export const RANK_FACE_ORDER = [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

const face = (emoji, name) => ({ emoji, name });

/**
 * Original circus-themed card faces created for this project. Roles are
 * generic archetypes and use only emoji/text; no third-party characters or
 * artwork are referenced.
 */
export const CIRCUS_FACES = {
  2: face('🤡', '小丑'),
  3: face('🪄', '魔术师'),
  4: face('🤹', '杂技演员'),
  5: face('🦁', '驯兽师'),
  6: face('💪', '大力士'),
  7: face('🔮', '占卜师'),
  8: face('🎪', '走钢丝'),
  9: face('🔥', '吞火者'),
  10: face('🎭', '面具人'),
  11: face('🎠', '空中飞人'),
  12: face('🎡', '独轮车'),
  13: face('🎩', '团长'),
  14: face('🐘', '小象'),
};

export const PIXEL_FACES = {
  2: face('🟢', '绿史莱姆'),
  3: face('🦇', '蝙蝠'),
  4: face('💀', '骷髅兵'),
  5: face('🧰', '宝箱怪'),
  6: face('🧙', '林地法师'),
  7: face('👻', '幽灵'),
  8: face('🤖', '机器人'),
  9: face('🦄', '独角兽'),
  10: face('🐲', '幼龙'),
  11: face('🧜', '潮汐歌者'),
  12: face('👑', '迷宫君主'),
  13: face('🦊', '狐影'),
  14: face('🧝', '像素勇者'),
};

function cloneFaces(faces) {
  return Object.fromEntries(
    Object.entries(faces).map(([rank, value]) => [
      Number(rank),
      { emoji: value.emoji, name: value.name },
    ]),
  );
}

export const DEFAULT_CUSTOM_FACES = cloneFaces(CIRCUS_FACES);

export const CARD_FACE_PACKS = [
  {
    id: 'classic',
    name: '经典扑克',
    description: '标准黑桃、红桃、方块、梅花牌面。',
    kind: 'suit',
  },
  {
    id: 'circus',
    name: '马戏团',
    description: '本项目原创的马戏团成员 emoji 牌面。',
    kind: 'character',
    faces: CIRCUS_FACES,
  },
  {
    id: 'pixel',
    name: '像素伙伴',
    description: '原创像素小怪物，适合冒险牌桌。',
    kind: 'character',
    faces: PIXEL_FACES,
  },
  {
    id: 'custom',
    name: '我的牌面',
    description: '自己定义每个点数的图标与名称。',
    kind: 'custom',
    faces: DEFAULT_CUSTOM_FACES,
  },
];

export const CARD_FACE_PACK_IDS = CARD_FACE_PACKS.map((pack) => pack.id);
export const DEFAULT_FACE_PACK_ID = 'classic';

function truncateCodePoints(value, max) {
  return [...String(value ?? '')].slice(0, max).join('');
}

/**
 * Keeps custom faces safe and complete. Missing or blank entries fall back to
 * the original circus template so a card never renders empty.
 */
export function normalizeCustomFaces(input) {
  const source = input && typeof input === 'object' ? input : {};
  const result = {};
  for (const rank of RANK_FACE_ORDER) {
    const fallback = DEFAULT_CUSTOM_FACES[rank];
    const raw = source[rank] && typeof source[rank] === 'object' ? source[rank] : {};
    const emoji = truncateCodePoints(raw.emoji, 6).trim() || fallback.emoji;
    const name = truncateCodePoints(raw.name, 8).trim() || fallback.name;
    result[rank] = { emoji, name };
  }
  return result;
}

export function createCustomFaces(template = CIRCUS_FACES) {
  return normalizeCustomFaces(template);
}

export function getFacePack(id, customFaces = DEFAULT_CUSTOM_FACES) {
  const pack = CARD_FACE_PACKS.find((item) => item.id === id) ?? CARD_FACE_PACKS[0];
  if (pack.id === 'custom') {
    return { ...pack, faces: normalizeCustomFaces(customFaces) };
  }
  return pack;
}

export function getCardFace(pack, card) {
  if (!pack || pack.kind === 'suit' || !card) return null;
  return pack.faces?.[card.rank] ?? null;
}
