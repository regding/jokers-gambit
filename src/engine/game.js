import {
  createStandardDeck,
  hasSuit,
  isFace,
} from '../data/cards.js';
import { BOSSES, BOSS_IDS, BLINDS, getBlindTarget } from '../data/blinds.js';
import {
  JOKERS,
  createJokerInstance,
  randomJokerDef,
} from '../data/jokers.js';
import {
  CONSUMABLES,
  PLANET_IDS,
  TAROT_IDS,
} from '../data/consumables.js';
import { evaluateHand, HAND_TYPES } from './poker.js';
import { scoreHand } from './scoring.js';
import { mulberry32, seedToNumber, shuffle } from './rng.js';

export const START_MONEY = 4;
export const BASE_HAND_SIZE = 8;
export const START_HANDS = 4;
export const START_DISCARDS = 3;
export const MAX_JOKERS = 5;
export const MAX_CONSUMABLES = 2;
export const MAX_SELECTED = 5;

export const COOP_HANDS = 6;
export const COOP_DISCARDS = 2;
export const COOP_TARGET_SCALE = 1.6;
export const COOP_SYNC_MAX = 3;

export class Game {
  constructor({ seed = Date.now(), deck = null, coop = false, playerNames = [] } = {}) {
    this.seedInput = seed;
    this.seed = seedToNumber(seed);
    this._rng = mulberry32(this.seed);
    this.rng = () => this._rng();
    this._uid = 0;

    this.phase = 'menu';
    this.money = START_MONEY;
    this.ante = 1;
    this.blindIndex = 0;

    this.coop = Boolean(coop);
    this.players = this.coop
      ? [0, 1].map((index) => ({
          index,
          name: String(playerNames[index] ?? `玩家 ${index + 1}`).slice(0, 16) || `玩家 ${index + 1}`,
          hand: [],
          discardsLeft: 0,
          score: 0,
          hands: 0,
          bestHand: 0,
        }))
      : null;
    this.turn = 0;
    this.sync = 0;
    this.lastPlayer = null;
    this.lastHandType = null;
    this.strikeArmed = false;

    this.masterDeck = (deck ?? createStandardDeck()).map((card) => ({
      ...card,
      debuffed: false,
      faceDown: false,
    }));
    this.jokers = [];
    this.consumables = [];
    this.handLevels = Object.fromEntries(Object.keys(HAND_TYPES).map((id) => [id, 1]));
    this.handPlayCounts = Object.fromEntries(Object.keys(HAND_TYPES).map((id) => [id, 0]));
    this.planetsUsed = 0;

    this.bossPool = shuffle([...BOSS_IDS], this.rng);
    this.anteBossId = null;
    this.pickBoss();

    this.round = null;
    this.shop = null;
    this.lastResult = null;
    this.lastPayout = null;

    this.stats = {
      handsPlayed: 0,
      discards: 0,
      roundsWon: 0,
      bossesBeaten: 0,
      jokersBought: 0,
      moneyEarned: 0,
      bestHand: 0,
    };
  }

  /* ------------------------------ co-op helpers ------------------------------ */

  get currentHand() {
    if (this.coop) return this.players?.[this.turn]?.hand ?? [];
    return this.round?.hand ?? [];
  }

  set currentHand(cards) {
    if (this.coop) {
      if (this.players?.[this.turn]) this.players[this.turn].hand = cards;
      return;
    }
    if (this.round) this.round.hand = cards;
  }

  get activePlayer() {
    return this.coop ? this.players?.[this.turn] ?? null : null;
  }

  get currentDiscards() {
    if (this.coop) return this.players?.[this.turn]?.discardsLeft ?? 0;
    return this.round?.discardsLeft ?? 0;
  }

  canTeamStrike() {
    return this.coop && this.sync >= COOP_SYNC_MAX;
  }

  armTeamStrike() {
    if (!this.canTeamStrike()) return { ok: false, reason: '默契值还没攒满' };
    this.strikeArmed = !this.strikeArmed;
    return { ok: true, armed: this.strikeArmed };
  }

  applyTeamStrike(result) {
    if (!result) return result;
    const previousFinal = result.events.find((event) => event.kind === 'final');
    const finalIndex = previousFinal ? result.events.indexOf(previousFinal) : -1;
    const strikeEvent = {
      kind: 'openingClown',
      stat: 'xmult',
      delta: 2,
      chips: result.chips,
      mult: result.mult * 2,
      source: { type: 'team', name: '默契合击' },
      text: '默契合击 ×2 倍数',
    };
    result.mult *= 2;
    result.score = Math.max(0, Math.round(result.chips * result.mult));
    if (finalIndex >= 0) {
      result.events.splice(finalIndex, 0, strikeEvent);
      result.events[finalIndex + 1] = {
        ...previousFinal,
        chips: result.chips,
        mult: result.mult,
        score: result.score,
        text: `${result.chips} × ${result.mult} = ${result.score.toLocaleString('zh-CN')}`,
      };
    } else {
      result.events.push(strikeEvent);
    }
    result.teamStrike = true;
    this.sync = 0;
    this.strikeArmed = false;
    return result;
  }

  advanceCoopTurn(typeId, actor) {
    const previousPlayer = this.lastPlayer;
    if (previousPlayer !== null && previousPlayer !== actor) {
      let gain = 1;
      if (this.lastHandType && this.lastHandType !== typeId) gain += 1;
      this.sync = Math.min(COOP_SYNC_MAX, this.sync + gain);
    }
    this.lastPlayer = actor;
    this.lastHandType = typeId;
    this.turn = this.turn === 0 ? 1 : 0;
  }

  /* ------------------------------ lifecycle ------------------------------ */

  start() {
    if (this.phase !== 'menu') return { ok: false, reason: '游戏已经开始' };
    this.phase = 'select';
    return { ok: true };
  }

  pickBoss() {
    if (!this.bossPool.length) this.bossPool = shuffle([...BOSS_IDS], this.rng);
    this.anteBossId = this.bossPool.pop();
  }

  getBlindInfo() {
    const blind = BLINDS[this.blindIndex] ?? BLINDS[0];
    const boss = this.blindIndex === 2 ? BOSSES[this.anteBossId] : null;
    const base = getBlindTarget(this.ante, this.blindIndex);
    const coopScale = this.coop ? COOP_TARGET_SCALE : 1;
    const target = Math.round(base * (boss?.targetMultiplier ?? 1) * coopScale);
    return {
      ante: this.ante,
      blindIndex: this.blindIndex,
      kind: blind.id,
      name: boss ? `头目 · ${boss.name}` : blind.name,
      blindName: blind.name,
      target,
      reward: blind.reward,
      boss: boss ?? null,
      icon: boss?.icon ?? blind.icon,
      desc: boss?.desc ?? '',
    };
  }

  beginBlind() {
    if (this.phase !== 'select') return { ok: false, reason: '现在不能开始盲注' };
    const info = this.getBlindInfo();
    const boss = info.boss;
    const baseDiscards = boss?.discards ?? (this.coop ? COOP_DISCARDS : START_DISCARDS);
    const baseHands = boss?.hands
      ? this.coop
        ? Math.max(2, boss.hands + 1)
        : boss.hands
      : this.coop
        ? COOP_HANDS
        : START_HANDS;

    this.round = {
      target: info.target,
      blindKind: info.kind,
      blindName: info.name,
      bossId: boss?.id ?? null,
      reward: info.reward,
      handsLeft: baseHands,
      discardsLeft: this.coop ? 0 : baseDiscards,
      handSize: this.getHandSize(),
      hand: [],
      drawPile: shuffle(
        this.masterDeck.map((card) => ({ ...card, debuffed: false, faceDown: false })),
        this.rng,
      ),
      discardPile: [],
      destroyed: new Set(),
      roundScore: 0,
      playedTypes: [],
      mouthType: null,
      won: false,
    };

    if (this.coop) {
      this.players = this.players.map((player) => ({
        ...player,
        hand: [],
        discardsLeft: Math.max(0, baseDiscards),
      }));
      this.turn = 0;
      this.sync = 0;
      this.lastPlayer = null;
      this.lastHandType = null;
      this.strikeArmed = false;
    }

    for (const joker of this.jokers) {
      JOKERS[joker.defId]?.onRoundStart?.({ game: this, joker });
    }

    this.phase = 'playing';
    this.lastResult = null;
    this.lastPayout = null;

    if (this.coop) {
      const active = this.turn;
      for (let index = 0; index < 2; index += 1) {
        this.turn = index;
        this.drawToHandSize();
      }
      this.turn = active;
    } else {
      this.drawToHandSize();
    }

    return { ok: true, blind: info };
  }

  nextBlind() {
    if (this.phase !== 'shop') return { ok: false, reason: '现在不能进入下一关' };
    if (this.blindIndex < 2) {
      this.blindIndex += 1;
    } else {
      this.ante += 1;
      this.blindIndex = 0;
      this.pickBoss();
    }
    this.phase = 'select';
    this.round = null;
    this.shop = null;
    this.lastResult = null;
    this.lastPayout = null;
    return { ok: true, blind: this.getBlindInfo() };
  }

  continueEndless() {
    if (this.phase !== 'victory') return { ok: false, reason: '还未取得胜利' };
    this.ante += 1;
    this.blindIndex = 0;
    this.pickBoss();
    this.phase = 'select';
    this.round = null;
    this.shop = null;
    this.lastPayout = null;
    return { ok: true, blind: this.getBlindInfo() };
  }

  /* -------------------------------- rounds ------------------------------- */

  getHandSize() {
    let size = BASE_HAND_SIZE;
    for (const joker of this.jokers) {
      size += JOKERS[joker.defId]?.handSizeModifier ?? 0;
    }
    return Math.max(1, size);
  }

  hasJoker(defId) {
    return this.jokers.some((joker) => joker.defId === defId);
  }

  evaluateCurrentHand(cards) {
    return evaluateHand(cards, {
      fourFingers: this.hasJoker('fourFingerTrick'),
      shortcut: this.hasJoker('sidePath'),
    });
  }

  applyBossCardState(card) {
    const boss = this.round?.bossId ? BOSSES[this.round.bossId] : null;
    if (!boss) return card;
    if (boss.debuffSuit && hasSuit(card, boss.debuffSuit)) card.debuffed = true;
    if (boss.debuffFace && isFace(card)) card.debuffed = true;
    if (boss.faceDown) card.faceDown = true;
    return card;
  }

  drawCards(count) {
    if (!this.round) return [];
    const drawn = [];
    for (let i = 0; i < count; i += 1) {
      if (!this.round.drawPile.length) {
        if (!this.round.discardPile.length) break;
        this.round.drawPile = shuffle(this.round.discardPile.splice(0), this.rng);
      }
      const card = this.round.drawPile.pop();
      if (!card) break;
      card.debuffed = false;
      card.faceDown = false;
      this.applyBossCardState(card);
      this.currentHand.push(card);
      drawn.push(card);
    }
    return drawn;
  }

  drawToHandSize() {
    if (!this.round) return [];
    return this.drawCards(Math.max(0, this.round.handSize - this.currentHand.length));
  }

  getSelectedCards(ids) {
    if (!this.round) return [];
    const selected = new Set(ids);
    return this.currentHand.filter((card) => selected.has(card.id));
  }

  validatePlay(ids) {
    if (this.phase !== 'playing' || !this.round) {
      return { ok: false, reason: '当前不在回合中' };
    }
    if (this.round.handsLeft <= 0) return { ok: false, reason: '没有剩余出牌次数' };
    if (!Array.isArray(ids)) return { ok: false, reason: '出牌参数无效' };

    const unique = new Set(ids);
    if (unique.size !== ids.length) return { ok: false, reason: '不能重复选择同一张牌' };
    if (ids.length < 1) return { ok: false, reason: '至少选择 1 张牌' };
    if (ids.length > MAX_SELECTED) return { ok: false, reason: `最多选择 ${MAX_SELECTED} 张牌` };

    const cards = this.getSelectedCards(unique);
    if (cards.length !== ids.length) return { ok: false, reason: '选中的牌不在手中' };

    const boss = this.round.bossId ? BOSSES[this.round.bossId] : null;
    if (boss?.requiresCards && ids.length !== boss.requiresCards) {
      return { ok: false, reason: `灵媒：必须打出恰好 ${boss.requiresCards} 张牌` };
    }

    const type = this.evaluateCurrentHand(cards);
    let blocked = false;
    let blockReason = null;
    if (boss?.id === 'watcher' && this.round.playedTypes.includes(type.id)) {
      blocked = true;
      blockReason = '窥视之眼：重复牌型，本手得分 0';
    }
    if (boss?.id === 'sophist' && this.round.mouthType && this.round.mouthType !== type.id) {
      blocked = true;
      blockReason = `诡辩之口：本回合只能打出「${HAND_TYPES[this.round.mouthType].name}」，本手得分 0`;
    }

    return { ok: true, cards, type, boss, blocked, blockReason };
  }

  makeBlockedResult(played, held, type, reason) {
    const level = this.handLevels[type.id] ?? 1;
    const baseEvent = {
      kind: 'base',
      stat: null,
      chips: 0,
      mult: 0,
      source: { type: 'base', name: type.name },
      text: `${type.name} · 无效出牌`,
    };
    const notice = {
      kind: 'notice',
      stat: null,
      chips: 0,
      mult: 0,
      source: { type: 'base', name: '头目' },
      text: reason,
    };
    const final = {
      kind: 'final',
      stat: 'score',
      chips: 0,
      mult: 0,
      score: 0,
      source: { type: 'base', name: type.name },
      text: '0 × 0 = 0',
    };
    return {
      handType: type.id,
      handName: type.name,
      level,
      baseChips: 0,
      baseMult: 0,
      chips: 0,
      mult: 0,
      score: 0,
      events: [baseEvent, notice, final],
      moneyEarned: 0,
      playedCards: played,
      heldCards: held,
      blocked: true,
      blockReason: reason,
    };
  }

  playHand(ids, { strike = false } = {}) {
    const validation = this.validatePlay(ids);
    if (!validation.ok) return validation;

    const { cards: played, type, boss, blocked, blockReason } = validation;
    const actor = this.coop ? this.turn : 0;
    const selected = new Set(played.map((card) => card.id));
    const held = this.currentHand.filter((card) => !selected.has(card.id));
    this.handPlayCounts[type.id] += 1;

    let result;
    if (blocked) {
      result = this.makeBlockedResult(played, held, type, blockReason);
    } else {
      const scoringCards =
        boss?.id === 'twoFace' && played.length !== 2
          ? played.map((card) => ({ ...card, debuffed: true }))
          : played;

      result = scoreHand({
        playedCards: scoringCards,
        heldCards: held,
        handLevels: this.handLevels,
        jokers: this.jokers,
        game: {
          bossId: boss?.id ?? null,
          discardsLeft: this.currentDiscards,
          deckCount: this.round.drawPile.length,
          handsLeft: this.round.handsLeft,
          isFinalHand: this.round.handsLeft === 1,
          handPlayCounts: this.handPlayCounts,
          planetsUsed: this.planetsUsed,
          roundPlayedTypes: this.round.playedTypes,
          modifyCard: (id, patch) => this.modifyCard(id, patch),
          destroyCard: (id) => this.destroyCard(id),
          levelUpHand: (id) => this.levelUpHand(id),
        },
        rng: this.rng,
      });
    }

    if (this.coop && strike && !blocked && this.canTeamStrike()) {
      this.applyTeamStrike(result);
    }

    this.lastResult = result;
    this.money += result.moneyEarned;
    this.stats.moneyEarned += result.moneyEarned;

    this.currentHand = this.currentHand.filter((card) => !selected.has(card.id));
    for (const card of played) {
      if (!this.round.destroyed.has(card.id)) this.round.discardPile.push(card);
    }

    this.round.roundScore += result.score;
    this.round.handsLeft -= 1;
    this.round.playedTypes.push(type.id);
    if (this.round.mouthType == null) this.round.mouthType = type.id;
    this.stats.handsPlayed += 1;
    this.stats.bestHand = Math.max(this.stats.bestHand, result.score);

    if (this.coop && this.players?.[actor]) {
      const player = this.players[actor];
      player.score += result.score;
      player.hands += 1;
      player.bestHand = Math.max(player.bestHand, result.score);
    }

    if (boss?.id === 'ironGrip') this.levelDownHand(type.id);

    const won = this.round.roundScore >= this.round.target;
    if (won) {
      const payout = this.finishRound(true);
      return { ok: true, result, won: true, ended: true, payout, actor };
    }

    if (this.round.handsLeft <= 0) {
      this.finishRound(false);
      return { ok: true, result, won: false, ended: true, payout: null, actor };
    }

    if (this.coop) {
      if (boss?.id === 'ironHook') this.hookDiscard(2);
      this.advanceCoopTurn(type.id, actor);
      this.drawToHandSize();
    } else {
      this.drawToHandSize();
      if (boss?.id === 'ironHook') this.hookDiscard(2);
    }

    return { ok: true, result, won: false, ended: false, actor };
  }

  discard(ids) {
    if (this.phase !== 'playing' || !this.round) {
      return { ok: false, reason: '当前不在回合中' };
    }
    if (this.currentDiscards <= 0) return { ok: false, reason: '没有剩余弃牌次数' };
    if (!Array.isArray(ids)) return { ok: false, reason: '弃牌参数无效' };

    const unique = new Set(ids);
    if (unique.size !== ids.length) return { ok: false, reason: '不能重复选择同一张牌' };
    if (ids.length < 1) return { ok: false, reason: '至少选择 1 张牌' };
    if (ids.length > MAX_SELECTED) return { ok: false, reason: `最多选择 ${MAX_SELECTED} 张牌` };

    const cards = this.getSelectedCards(unique);
    if (cards.length !== ids.length) return { ok: false, reason: '选中的牌不在手中' };

    this.currentHand = this.currentHand.filter((card) => !unique.has(card.id));
    this.round.discardPile.push(...cards);
    if (this.coop) {
      this.players[this.turn].discardsLeft = Math.max(0, this.players[this.turn].discardsLeft - 1);
    } else {
      this.round.discardsLeft -= 1;
    }
    this.stats.discards += 1;

    for (const joker of this.jokers) {
      JOKERS[joker.defId]?.onDiscard?.({ game: this, joker });
    }

    this.drawToHandSize();
    return { ok: true, discarded: cards };
  }

  hookDiscard(count) {
    if (!this.round) return [];
    const discarded = [];
    for (let i = 0; i < count; i += 1) {
      const hand = this.currentHand;
      if (!hand.length) break;
      const index = Math.floor(this.rng() * hand.length);
      const [card] = hand.splice(index, 1);
      this.round.discardPile.push(card);
      discarded.push(card);
    }
    return discarded;
  }

  finishRound(won) {
    if (!this.round) return null;
    this.round.won = won;
    if (!won) {
      this.phase = 'gameover';
      this.lastPayout = null;
      return null;
    }

    const beforeMoney = this.money;
    const base = this.round.reward;
    const hands = this.round.handsLeft;
    const interest = Math.min(5, Math.floor(beforeMoney / 5));
    const heldAtEnd = this.coop
      ? this.players.flatMap((player) => player.hand)
      : this.round.hand;
    const goldCards = heldAtEnd.filter(
      (card) => !card.debuffed && card.enhancement === 'gold',
    ).length;
    const gold = goldCards * 3;

    const jokerLines = [];
    let jokerMoney = 0;
    const addMoney = (amount, label) => {
      const value = Math.max(0, Math.round(amount));
      if (!value) return;
      jokerMoney += value;
      jokerLines.push({ label, amount: value });
    };
    for (const joker of this.jokers) {
      JOKERS[joker.defId]?.onRoundEnd?.({ game: this, joker, addMoney });
    }

    const total = base + hands + interest + gold + jokerMoney;
    this.money += total;
    this.stats.moneyEarned += total;
    this.stats.roundsWon += 1;
    if (this.round.bossId) this.stats.bossesBeaten += 1;

    this.lastPayout = {
      base,
      hands,
      interest,
      gold,
      goldCards,
      jokerLines,
      jokerMoney,
      total,
      beforeMoney,
    };

    if (this.ante === 8 && this.blindIndex === 2) {
      this.phase = 'victory';
    } else {
      this.phase = 'shop';
      this.generateShop();
    }
    return this.lastPayout;
  }

  /* ------------------------------- shop --------------------------------- */

  generateShop() {
    const slots = shuffle(['openingClown', 'openingClown', 'planet', 'tarot'], this.rng);
    this.shop = {
      slots,
      items: slots.map((slot) => this.makeShopItem(slot)),
      rerolls: 0,
      baseReroll: 2,
    };
    return this.shop;
  }

  getRerollCost() {
    return (this.shop?.baseReroll ?? 2) + (this.shop?.rerolls ?? 0);
  }

  makeShopItem(type) {
    const uid = this.nextUid('shop');
    if (type === 'openingClown') {
      const def = randomJokerDef(this.rng);
      return { uid, kind: 'openingClown', subkind: 'openingClown', defId: def.id, cost: def.cost, sold: false };
    }
    const pool = type === 'planet' ? PLANET_IDS : TAROT_IDS;
    const defId = pool[Math.floor(this.rng() * pool.length)];
    const def = CONSUMABLES[defId];
    return {
      uid,
      kind: 'consumable',
      subkind: def.kind,
      defId,
      cost: def.cost,
      sold: false,
    };
  }

  rerollShop() {
    if (this.phase !== 'shop' || !this.shop) return { ok: false, reason: '商店未开启' };
    const cost = this.getRerollCost();
    if (this.money < cost) return { ok: false, reason: '金钱不足，无法重掷' };
    this.money -= cost;
    this.shop.rerolls += 1;
    this.shop.items = this.shop.slots.map((slot) => this.makeShopItem(slot));
    return { ok: true, cost };
  }

  buyShopItem(index) {
    if (this.phase !== 'shop' || !this.shop) return { ok: false, reason: '商店未开启' };
    const item = this.shop.items[index];
    if (!item) return { ok: false, reason: '商品不存在' };
    if (item.sold) return { ok: false, reason: '该商品已售出' };
    if (this.money < item.cost) return { ok: false, reason: '金钱不足' };

    if (item.kind === 'openingClown') {
      if (this.jokers.length >= MAX_JOKERS) {
        return { ok: false, reason: `小丑槽位已满（${MAX_JOKERS}）` };
      }
      const joker = this.addJoker(item.defId);
      if (!joker) return { ok: false, reason: '无法获得该小丑' };
      this.stats.jokersBought += 1;
    } else {
      if (this.consumables.length >= MAX_CONSUMABLES) {
        return { ok: false, reason: `消耗品槽位已满（${MAX_CONSUMABLES}）` };
      }
      const consumable = this.addConsumable(item.defId);
      if (!consumable) return { ok: false, reason: '无法获得该消耗品' };
    }

    this.money -= item.cost;
    item.sold = true;
    return { ok: true, item };
  }

  sellJoker(uid) {
    if (this.phase !== 'shop') return { ok: false, reason: '只能在商店中出售' };
    const index = this.jokers.findIndex((joker) => joker.uid === uid);
    if (index < 0) return { ok: false, reason: '没有这个小丑' };
    const [joker] = this.jokers.splice(index, 1);
    const refund = Math.max(1, Math.floor((JOKERS[joker.defId]?.cost ?? 2) / 2));
    this.money += refund;
    return { ok: true, refund, joker };
  }

  moveJoker(uid, delta) {
    const index = this.jokers.findIndex((joker) => joker.uid === uid);
    if (index < 0) return { ok: false, reason: '没有这个小丑' };
    const target = index + Math.sign(Number(delta) || 0);
    if (target < 0 || target >= this.jokers.length) {
      return { ok: false, reason: '已经到边缘了' };
    }
    [this.jokers[index], this.jokers[target]] = [this.jokers[target], this.jokers[index]];
    return { ok: true, index: target };
  }

  sellConsumable(uid) {
    if (this.phase !== 'shop') return { ok: false, reason: '只能在商店中出售' };
    const index = this.consumables.findIndex((item) => item.uid === uid);
    if (index < 0) return { ok: false, reason: '没有这个消耗品' };
    const [item] = this.consumables.splice(index, 1);
    const refund = 1;
    this.money += refund;
    return { ok: true, refund, item };
  }

  /* ----------------------------- collection ----------------------------- */

  nextUid(prefix = 'u') {
    this._uid += 1;
    return `${prefix}${this._uid}`;
  }

  createJoker(defId) {
    return createJokerInstance(defId, this.nextUid('openingClown'));
  }

  addJoker(defId) {
    if (!JOKERS[defId]) return null;
    if (this.jokers.length >= MAX_JOKERS) return null;
    const joker = this.createJoker(defId);
    this.jokers.push(joker);
    return joker;
  }

  addRandomJoker() {
    if (this.jokers.length >= MAX_JOKERS) return null;
    const def = randomJokerDef(this.rng);
    return this.addJoker(def.id);
  }

  addConsumable(defId) {
    if (!CONSUMABLES[defId]) return null;
    if (this.consumables.length >= MAX_CONSUMABLES) return null;
    const consumable = { uid: this.nextUid('consumable'), defId };
    this.consumables.push(consumable);
    return consumable;
  }

  useConsumable(index, targetIds = []) {
    if (this.phase !== 'playing' || !this.round) {
      return { ok: false, reason: '消耗品只能在盲注回合内使用' };
    }
    const item = this.consumables[index];
    if (!item) return { ok: false, reason: '消耗品不存在' };
    const def = CONSUMABLES[item.defId];
    if (!def) return { ok: false, reason: '未知消耗品' };

    if (def.kind === 'planet') {
      this.levelUpHand(def.handType);
      this.planetsUsed += 1;
      this.consumables.splice(index, 1);
      const level = this.handLevels[def.handType];
      return {
        ok: true,
        kind: 'planet',
        name: def.name,
        handType: def.handType,
        message: `${def.name}：「${HAND_TYPES[def.handType].name}」升至 Lv.${level}`,
      };
    }

    let cards = [];
    if (def.target) {
      if (!Array.isArray(targetIds)) return { ok: false, reason: '需要选择目标牌' };
      const unique = new Set(targetIds);
      if (unique.size !== targetIds.length) return { ok: false, reason: '不能重复选择同一张牌' };
      if (targetIds.length < def.target.min || targetIds.length > def.target.max) {
        return {
          ok: false,
          reason: `${def.name} 需要选择 ${def.target.min}–${def.target.max} 张牌`,
        };
      }
      cards = this.getSelectedCards(unique);
      if (cards.length !== targetIds.length) return { ok: false, reason: '目标牌不在手中' };
    }

    const result = def.apply ? def.apply(this, cards, this.rng) : { ok: false, reason: '无效的塔罗牌' };
    if (!result?.ok) return result;

    this.consumables.splice(index, 1);
    if (def.id === 'hangedMan') this.drawToHandSize();

    return {
      ok: true,
      kind: 'tarot',
      name: def.name,
      message: result.message ?? `${def.name} 生效`,
    };
  }

  /* ------------------------------ card edits ----------------------------- */

  modifyCard(id, patch) {
    const apply = (card) => {
      if (card.id === id) Object.assign(card, patch);
    };
    this.masterDeck.forEach(apply);
    if (this.round) {
      if (this.coop) {
        for (const player of this.players) player.hand.forEach(apply);
      } else {
        this.round.hand.forEach(apply);
      }
      this.round.drawPile.forEach(apply);
      this.round.discardPile.forEach(apply);
    }
  }

  removeCard(id) {
    this.masterDeck = this.masterDeck.filter((card) => card.id !== id);
    if (this.round) {
      if (this.coop) {
        for (const player of this.players) {
          player.hand = player.hand.filter((card) => card.id !== id);
        }
      } else {
        this.round.hand = this.round.hand.filter((card) => card.id !== id);
      }
      this.round.drawPile = this.round.drawPile.filter((card) => card.id !== id);
      this.round.discardPile = this.round.discardPile.filter((card) => card.id !== id);
      this.round.destroyed?.add(id);
    }
    return true;
  }

  destroyCard(id) {
    return this.removeCard(id);
  }

  levelUpHand(handId) {
    if (!HAND_TYPES[handId]) return null;
    this.handLevels[handId] = Math.min(99, (this.handLevels[handId] ?? 1) + 1);
    return this.handLevels[handId];
  }

  levelDownHand(handId) {
    if (!HAND_TYPES[handId]) return null;
    this.handLevels[handId] = Math.max(1, (this.handLevels[handId] ?? 1) - 1);
    return this.handLevels[handId];
  }

  getDeckCounts() {
    const hand = this.coop
      ? this.players.reduce((total, player) => total + player.hand.length, 0)
      : this.round?.hand.length ?? 0;
    return {
      deck: this.masterDeck.length,
      draw: this.round?.drawPile.length ?? 0,
      discard: this.round?.discardPile.length ?? 0,
      hand,
    };
  }

  /* ------------------------------ save data ----------------------------- */

  snapshot() {
    return {
      seedInput: this.seedInput,
      seed: this.seed,
      rngState: this._rng.getState(),
      phase: this.phase,
      money: this.money,
      ante: this.ante,
      blindIndex: this.blindIndex,
      masterDeck: this.masterDeck.map(cloneCardData),
      jokers: this.jokers.map((joker) => ({
        uid: joker.uid,
        defId: joker.defId,
        state: { ...joker.state },
      })),
      consumables: this.consumables.map((item) => ({ uid: item.uid, defId: item.defId })),
      handLevels: { ...this.handLevels },
      handPlayCounts: { ...this.handPlayCounts },
      planetsUsed: this.planetsUsed,
      bossPool: [...this.bossPool],
      anteBossId: this.anteBossId,
      coop: this.coop,
      players: this.coop ? this.players.map(clonePlayerData) : null,
      turn: this.turn,
      sync: this.sync,
      lastPlayer: this.lastPlayer,
      lastHandType: this.lastHandType,
      strikeArmed: this.strikeArmed,
      round: this.round ? cloneRoundData(this.round) : null,
      shop: this.shop ? cloneShopData(this.shop) : null,
      stats: { ...this.stats },
      uid: this._uid,
    };
  }

  static fromSnapshot(data) {
    if (!data || typeof data !== 'object') throw new Error('存档数据无效');
    if (!Array.isArray(data.masterDeck) || data.masterDeck.length === 0) {
      throw new Error('存档缺少牌组');
    }
    if (!['select', 'playing', 'shop', 'gameover', 'victory'].includes(data.phase)) {
      throw new Error('存档阶段无效');
    }
    if (
      ['playing', 'gameover', 'victory'].includes(data.phase) &&
      (!data.round || !Array.isArray(data.round.hand))
    ) {
      throw new Error('进行中的回合数据缺失');
    }
    if (data.phase === 'shop' && (!data.shop || !Array.isArray(data.shop.items))) {
      throw new Error('商店数据缺失');
    }
    const coop = Boolean(data.coop);
    if (coop && (!Array.isArray(data.players) || data.players.length !== 2)) {
      throw new Error('双人存档缺少玩家数据');
    }
    if (coop && data.phase === 'playing' && data.players.some((player) => !Array.isArray(player?.hand))) {
      throw new Error('双人存档手牌数据缺失');
    }

    const seedInput = data.seedInput ?? 'resume';
    const seed = Number.isFinite(Number(data.seed)) ? Number(data.seed) >>> 0 : seedToNumber(seedInput);
    const game = new Game({
      seed: seedInput,
      deck: data.masterDeck,
      coop,
      playerNames: coop ? data.players.map((player) => player.name) : [],
    });
    game.seed = seed;
    game._rng = mulberry32(seed);
    if (Number.isFinite(Number(data.rngState))) game._rng.setState(data.rngState);
    game.rng = () => game._rng();

    game.phase = data.phase;
    game.money = Math.max(0, Math.round(Number(data.money) || 0));
    game.ante = Math.max(1, Math.round(Number(data.ante) || 1));
    game.blindIndex = Math.min(2, Math.max(0, Math.round(Number(data.blindIndex) || 0)));
    game.masterDeck = data.masterDeck.map(cloneCardData);
    game.jokers = (Array.isArray(data.jokers) ? data.jokers : [])
      .filter((joker) => joker && JOKERS[joker.defId])
      .map((joker) => ({
        uid: String(joker.uid),
        defId: String(joker.defId),
        state: { ...(joker.state ?? {}) },
      }));
    game.consumables = (Array.isArray(data.consumables) ? data.consumables : [])
      .filter((item) => item && CONSUMABLES[item.defId])
      .map((item) => ({ uid: String(item.uid), defId: String(item.defId) }));
    game.handLevels = {
      ...game.handLevels,
      ...Object.fromEntries(
        Object.entries(data.handLevels ?? {}).map(([id, level]) => [
          id,
          Math.max(1, Math.round(Number(level) || 1)),
        ]),
      ),
    };
    game.handPlayCounts = {
      ...game.handPlayCounts,
      ...Object.fromEntries(
        Object.entries(data.handPlayCounts ?? {}).map(([id, count]) => [
          id,
          Math.max(0, Math.round(Number(count) || 0)),
        ]),
      ),
    };
    game.planetsUsed = Math.max(0, Math.round(Number(data.planetsUsed) || 0));
    game.bossPool = Array.isArray(data.bossPool) ? [...data.bossPool] : [];
    game.anteBossId = BOSSES[data.anteBossId] ? data.anteBossId : game.anteBossId;
    game._uid = Math.max(0, Math.round(Number(data.uid) || 0));
    game.stats = { ...game.stats, ...(data.stats ?? {}) };
    if (coop) {
      game.players = data.players.map((player, index) => ({
        index,
        name: String(player.name ?? `玩家 ${index + 1}`).slice(0, 16),
        hand: (player.hand ?? []).map(cloneCardData),
        discardsLeft: Math.max(0, Math.round(Number(player.discardsLeft) || 0)),
        score: Math.max(0, Number(player.score) || 0),
        hands: Math.max(0, Math.round(Number(player.hands) || 0)),
        bestHand: Math.max(0, Number(player.bestHand) || 0),
      }));
      game.turn = data.turn === 1 ? 1 : 0;
      game.sync = Math.min(COOP_SYNC_MAX, Math.max(0, Math.round(Number(data.sync) || 0)));
      game.lastPlayer = data.lastPlayer === 0 || data.lastPlayer === 1 ? data.lastPlayer : null;
      game.lastHandType = data.lastHandType ?? null;
      game.strikeArmed = Boolean(data.strikeArmed);
    }
    game.round = data.round ? cloneRoundData(data.round) : null;
    if (game.round) game.round.destroyed = new Set(data.round.destroyed ?? []);
    game.shop = data.shop ? cloneShopData(data.shop) : null;
    game.lastResult = null;
    game.lastPayout = null;
    return game;
  }
}

function cloneCardData(card) {
  return {
    id: String(card.id),
    rank: Number(card.rank),
    suit: String(card.suit),
    enhancement: card.enhancement ?? null,
    debuffed: Boolean(card.debuffed),
    faceDown: Boolean(card.faceDown),
  };
}

function clonePlayerData(player) {
  return {
    index: player.index,
    name: player.name,
    hand: player.hand.map(cloneCardData),
    discardsLeft: player.discardsLeft,
    score: player.score,
    hands: player.hands,
    bestHand: player.bestHand,
  };
}

function cloneRoundData(round) {
  return {
    target: Math.max(1, Number(round.target) || 1),
    blindKind: round.blindKind,
    blindName: round.blindName,
    bossId: round.bossId ?? null,
    reward: Number(round.reward) || 0,
    handsLeft: Math.max(0, Number(round.handsLeft) || 0),
    discardsLeft: Math.max(0, Number(round.discardsLeft) || 0),
    handSize: Math.max(1, Number(round.handSize) || 1),
    hand: (round.hand ?? []).map(cloneCardData),
    drawPile: (round.drawPile ?? []).map(cloneCardData),
    discardPile: (round.discardPile ?? []).map(cloneCardData),
    destroyed: Array.isArray(round.destroyed) ? [...round.destroyed] : [],
    roundScore: Number(round.roundScore) || 0,
    playedTypes: Array.isArray(round.playedTypes) ? [...round.playedTypes] : [],
    mouthType: round.mouthType ?? null,
    won: Boolean(round.won),
  };
}

function cloneShopData(shop) {
  return {
    slots: Array.isArray(shop.slots) ? [...shop.slots] : [],
    items: (shop.items ?? []).map((item) => ({ ...item })),
    rerolls: Number(shop.rerolls) || 0,
    baseReroll: Number(shop.baseReroll) || 2,
  };
}
