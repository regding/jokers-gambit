import { BOSSES } from '../data/blinds.js';
import { Game } from './game.js';

export const RUN_KEY = 'jokers-gambit-run';
export const RUN_VERSION = 2;
export const LEGACY_RUN_VERSIONS = [1];
export const RESUMABLE_PHASES = ['select', 'playing', 'shop'];

export function runMeta(game, seed = game.seedInput) {
  let blind = '准备开局';
  if (game.phase === 'shop') {
    blind = '商店';
  } else if (game.phase === 'playing' && game.round) {
    const boss = game.round.bossId ? BOSSES[game.round.bossId] : null;
    blind = boss ? `头目 · ${boss.name}` : game.round.blindName;
  } else if (game.phase === 'select') {
    blind = game.getBlindInfo().name;
  }
  return {
    ante: game.ante,
    blind,
    money: game.money,
    seed,
    phase: game.phase,
    savedAt: Date.now(),
  };
}

export function createRunPayload(game, seed) {
  if (!RESUMABLE_PHASES.includes(game.phase)) return null;
  return {
    version: RUN_VERSION,
    meta: runMeta(game, seed),
    snapshot: game.snapshot(),
  };
}

/**
 * Parses and validates a saved payload, then rebuilds the Game instance.
 * Returns `{ payload, game }`, or null when there is no save text.
 */
export function decodeRunPayload(text) {
  if (!text) return null;
  const parsed = typeof text === 'string' ? JSON.parse(text) : text;
  const supported = parsed?.version === RUN_VERSION || LEGACY_RUN_VERSIONS.includes(parsed?.version);
  if (!parsed || !supported || !parsed.snapshot) {
    throw new Error('存档版本无效');
  }
  const game = Game.fromSnapshot(parsed.snapshot);
  const meta =
    parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : runMeta(game, game.seedInput);
  return { payload: { ...parsed, meta }, game };
}
