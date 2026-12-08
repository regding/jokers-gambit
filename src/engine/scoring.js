import { JOKERS } from '../data/jokers.js';
import { cardChipValue, cardName, isFace } from '../data/cards.js';
import { evaluateHand, getHandStats } from './poker.js';

const fmt = (value) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/**
 * Pure scoring pipeline.
 *
 * Order: hand base -> played cards (with retriggers) -> held card effects ->
 * jokers left-to-right -> after-scoring callbacks -> final chips x mult.
 */
export function scoreHand({
  playedCards = [],
  heldCards = [],
  handLevels = {},
  jokers = [],
  game = {},
  rng = Math.random,
} = {}) {
  const defs = jokers.map((instance) => JOKERS[instance.defId] ?? null);
  const fourFingers = defs.some((def) => def?.id === 'fourFingerTrick');
  const shortcut = defs.some((def) => def?.id === 'sidePath');
  const handType = evaluateHand(playedCards, { fourFingers, shortcut });
  const level = Math.max(1, Math.floor(handLevels[handType.id] ?? 1));
  const stats = getHandStats(handType.id, level);

  const events = [];
  const after = [];
  let chips = stats.chips;
  let mult = stats.mult;
  let moneyEarned = 0;
  let currentSource = { type: 'openingClown', name: '小丑' };

  const scoredCards = playedCards.filter((card) => !card.debuffed);

  if (game.bossId === 'ember') {
    chips = Math.max(1, Math.floor(chips / 2));
    mult = Math.max(1, Math.floor(mult / 2));
  }

  const ctx = {
    game,
    playedCards,
    heldCards,
    scoredCards,
    jokers,
    handType,
    handId: handType.id,
    handLevel: level,
    joker: null,
    rng,
    get chips() {
      return chips;
    },
    get mult() {
      return mult;
    },
    addChips(amount, options = {}) {
      if (!(amount > 0)) return;
      chips += amount;
      const source = options.source ?? currentSource;
      events.push({
        kind: source.type === 'held' ? 'held' : source.type === 'card' ? 'card' : 'openingClown',
        stat: 'chips',
        delta: amount,
        chips,
        mult,
        source,
        text: options.text ?? `+${fmt(amount)} 筹码`,
      });
    },
    addMult(amount, options = {}) {
      if (!(amount > 0)) return;
      mult += amount;
      const source = options.source ?? currentSource;
      events.push({
        kind: source.type === 'held' ? 'held' : source.type === 'card' ? 'card' : 'openingClown',
        stat: 'mult',
        delta: amount,
        chips,
        mult,
        source,
        text: options.text ?? `+${fmt(amount)} 倍数`,
      });
    },
    xMult(factor, options = {}) {
      if (!(factor > 0) || factor === 1) return;
      mult *= factor;
      const source = options.source ?? currentSource;
      events.push({
        kind: source.type === 'held' ? 'held' : source.type === 'card' ? 'card' : 'openingClown',
        stat: 'xmult',
        delta: factor,
        chips,
        mult,
        source,
        text: options.text ?? `×${fmt(factor)} 倍数`,
      });
    },
    addMoney(amount, options = {}) {
      if (!(amount > 0)) return;
      moneyEarned += amount;
      const source = options.source ?? currentSource;
      events.push({
        kind: source.type === 'held' ? 'held' : source.type === 'card' ? 'card' : 'openingClown',
        stat: 'money',
        delta: amount,
        chips,
        mult,
        source,
        text: options.text ?? `+$${fmt(amount)}`,
      });
    },
    countScored(predicate) {
      return scoredCards.filter(predicate).length;
    },
    after(callback) {
      after.push(callback);
    },
    notify(text) {
      events.push({ kind: 'notice', stat: null, chips, mult, source: currentSource, text });
    },
    _pushEvent(event) {
      events.push(event);
    },
    _setSource(source) {
      currentSource = source;
    },
  };

  events.push({
    kind: 'base',
    stat: null,
    chips,
    mult,
    source: { type: 'base', name: handType.name },
    text: `${handType.name} · Lv.${level}${game.bossId === 'ember' ? '（燧火减半）' : ''}`,
  });

  /* ---------------------------- played cards ---------------------------- */
  const retriggerSources = jokers
    .map((instance, index) => ({ instance, def: defs[index] }))
    .filter((entry) => entry.def?.retrigger);

  for (const card of playedCards) {
    const source = { type: 'card', card, name: cardName(card) };
    if (card.debuffed) {
      ctx._pushEvent({
        kind: 'card',
        stat: null,
        delta: 0,
        chips,
        mult,
        source,
        text: '禁用',
      });
      continue;
    }

    let extraTriggers = 0;
    for (const entry of retriggerSources) {
      try {
        if (entry.def.retrigger(card, ctx)) extraTriggers += 1;
      } catch {
        /* A broken joker must never break scoring. */
      }
    }
    const triggers = 1 + extraTriggers;

    for (let trigger = 0; trigger < triggers; trigger += 1) {
      const bonus = card.enhancement === 'bonus' ? 30 : 0;
      const value = cardChipValue(card) + bonus;
      ctx.addChips(value, {
        source,
        text: trigger > 0 ? `重触发 +${fmt(value)} 筹码` : `+${fmt(value)} 筹码`,
      });

      if (card.enhancement === 'mult') ctx.addMult(4, { source, text: '倍数牌 +4 倍数' });
      if (card.enhancement === 'glass') ctx.xMult(2, { source, text: '玻璃 ×2 倍数' });
      if (card.enhancement === 'lucky') {
        if (rng() < 0.2) ctx.addMult(20, { source, text: '幸运 +20 倍数' });
        if (rng() < 1 / 15) ctx.addMoney(20, { source, text: '幸运 +$20' });
      }
    }

    if (card.enhancement === 'glass' && rng() < 0.25) {
      ctx._pushEvent({
        kind: 'destroy',
        stat: null,
        chips,
        mult,
        source,
        text: `${cardName(card)} 碎裂了！`,
      });
      game.destroyCard?.(card.id);
    }
  }

  /* ----------------------------- held cards ----------------------------- */
  for (const card of heldCards) {
    if (card.debuffed) continue;
    if (card.enhancement === 'steel') {
      ctx.xMult(1.5, {
        source: { type: 'held', card, name: cardName(card) },
        text: `钢铁：${cardName(card)}`,
      });
    }
  }

  /* ------------------------------- jokers ------------------------------- */
  const runJoker = (def, stateInstance, slotInstance, displayName) => {
    if (!def?.onScore) return;
    ctx.joker = stateInstance;
    ctx._setSource({ type: 'openingClown', joker: slotInstance, name: displayName });
    try {
      def.onScore(ctx);
    } catch (error) {
      /* Keep scoring alive even if a joker effect is malformed. */
      ctx.notify(`${displayName} 的效果出错了`);
      console.error(error);
    }
    ctx._setSource({ type: 'openingClown', name: '小丑' });
    ctx.joker = null;
  };

  for (let i = 0; i < jokers.length; i += 1) {
    const instance = jokers[i];
    const def = defs[i];
    if (!def) continue;

    if (def.id === 'scribe') {
      const right = jokers[i + 1];
      const rightDef = right ? JOKERS[right.defId] : null;
      if (rightDef && rightDef.id !== 'scribe' && rightDef.id !== 'spark') {
        runJoker(rightDef, right, instance, `抄写员：${rightDef.name}`);
      }
      continue;
    }

    if (def.id === 'spark') {
      const left = jokers[0];
      const leftDef = left ? JOKERS[left.defId] : null;
      if (i > 0 && leftDef && leftDef.id !== 'scribe' && leftDef.id !== 'spark') {
        runJoker(leftDef, left, instance, `灵感火花：${leftDef.name}`);
      }
      continue;
    }

    runJoker(def, instance, instance, def.name);
  }

  for (const callback of after) {
    try {
      callback();
    } catch (error) {
      console.error(error);
    }
  }

  const score = Math.max(0, Math.round(chips * mult));
  events.push({
    kind: 'final',
    stat: 'score',
    chips,
    mult,
    score,
    source: { type: 'base', name: handType.name },
    text: `${fmt(chips)} × ${fmt(mult)} = ${score.toLocaleString('zh-CN')}`,
  });

  return {
    handType: handType.id,
    handName: handType.name,
    level,
    baseChips: stats.chips,
    baseMult: stats.baseMult,
    chips,
    mult,
    score,
    events,
    moneyEarned,
    playedCards,
    heldCards,
  };
}

export { isFace };
