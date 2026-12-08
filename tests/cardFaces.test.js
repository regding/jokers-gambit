import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_FACE_PACKS,
  CARD_FACE_PACK_IDS,
  CIRCUS_FACES,
  DEFAULT_CUSTOM_FACES,
  PIXEL_FACES,
  RANK_FACE_ORDER,
  createCustomFaces,
  getCardFace,
  getFacePack,
  normalizeCustomFaces,
} from '../src/data/cardFaces.js';

test('card face packs have complete, distinct identities', () => {
  assert.deepEqual(CARD_FACE_PACK_IDS, ['classic', 'circus', 'pixel', 'custom']);
  for (const pack of CARD_FACE_PACKS) {
    assert.ok(pack.id && pack.name && pack.description, pack.id);
  }
  for (const faces of [CIRCUS_FACES, PIXEL_FACES, DEFAULT_CUSTOM_FACES]) {
    assert.deepEqual(Object.keys(faces).map(Number).sort((a, b) => a - b), [...RANK_FACE_ORDER].sort((a, b) => a - b));
    for (const rank of RANK_FACE_ORDER) {
      assert.ok(faces[rank].emoji, `rank ${rank} needs an emoji`);
      assert.ok(faces[rank].name, `rank ${rank} needs a name`);
    }
  }
});

test('classic pack uses suits while character packs resolve rank faces', () => {
  const classic = getFacePack('classic');
  const circus = getFacePack('circus');
  assert.equal(classic.kind, 'suit');
  assert.equal(getCardFace(classic, { rank: 14 }), null);
  assert.deepEqual(getCardFace(circus, { rank: 2 }), { emoji: '🤡', name: '小丑' });
  assert.equal(getCardFace(circus, { rank: 14 }).name, '小象');
});

test('custom faces are normalized, trimmed and fall back safely', () => {
  const partial = {
    2: { emoji: '🐉', name: '  自定义龙  ' },
    14: { emoji: '   ', name: '' },
    3: { emoji: '🎮'.repeat(8), name: '长'.repeat(20) },
  };
  const normalized = normalizeCustomFaces(partial);
  assert.deepEqual(normalized[2], { emoji: '🐉', name: '自定义龙' });
  assert.deepEqual(normalized[14], DEFAULT_CUSTOM_FACES[14]);
  assert.equal([...normalized[3].emoji].length, 6);
  assert.equal([...normalized[3].name].length, 8);

  const custom = getFacePack('custom', normalized);
  assert.equal(custom.kind, 'custom');
  assert.deepEqual(getCardFace(custom, { rank: 2 }), { emoji: '🐉', name: '自定义龙' });
});

test('a fresh custom template starts from the circus roster', () => {
  const custom = createCustomFaces();
  assert.deepEqual(custom[2], CIRCUS_FACES[2]);
  assert.notEqual(custom[2], CIRCUS_FACES[2]);
});
