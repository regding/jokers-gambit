import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/engine/game.js';
import {
  RUN_VERSION,
  createRunPayload,
  decodeRunPayload,
  runMeta,
} from '../src/engine/save.js';

test('builds and decodes a resumable run payload', () => {
  const game = new Game({ seed: 'PAYLOAD' });
  game.start();
  game.beginBlind();
  game.playHand([game.round.hand[0].id]);

  const payload = createRunPayload(game, 'PAYLOAD');
  assert.equal(payload.version, RUN_VERSION);
  assert.equal(payload.meta.phase, 'playing');
  assert.equal(payload.meta.ante, 1);
  assert.equal(payload.meta.seed, 'PAYLOAD');

  const decoded = decodeRunPayload(JSON.stringify(payload));
  assert.equal(decoded.game.phase, 'playing');
  assert.deepEqual(
    decoded.game.round.hand.map((card) => card.id),
    game.round.hand.map((card) => card.id),
  );
  assert.equal(decoded.payload.meta.blind, payload.meta.blind);
});

test('legacy version 1 payloads still load', () => {
  const game = new Game({ seed: 'LEGACY' });
  game.start();
  game.beginBlind();
  const payload = createRunPayload(game, 'LEGACY');
  payload.version = 1;
  const decoded = decodeRunPayload(JSON.stringify(payload));
  assert.equal(decoded.game.phase, 'playing');
  assert.equal(decoded.payload.version, 1);
});

test('shop and blind-select payloads keep useful menu labels', () => {
  const game = new Game({ seed: 'META' });
  game.start();
  assert.equal(runMeta(game, 'META').blind, '小盲注');
  game.beginBlind();
  game.round.target = 1;
  game.playHand([game.round.hand[0].id]);
  assert.equal(game.phase, 'shop');
  assert.equal(runMeta(game, 'META').blind, '商店');
  assert.equal(createRunPayload(game, 'META').meta.blind, '商店');
});

test('finished runs cannot be saved', () => {
  const game = new Game({ seed: 'DONE' });
  game.start();
  game.phase = 'gameover';
  assert.equal(createRunPayload(game), null);
});

test('invalid payload versions and bodies are rejected', () => {
  assert.equal(decodeRunPayload(''), null);
  assert.throws(() => decodeRunPayload('{"version":999,"snapshot":{}}'), /版本/);
  assert.throws(() => decodeRunPayload('{"version":1,"snapshot":null}'), /版本/);
  assert.throws(
    () => decodeRunPayload('{"version":1,"snapshot":{"phase":"playing"}}'),
    /牌组|阶段|回合/,
  );
});
