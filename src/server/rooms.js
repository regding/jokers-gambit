import { randomBytes } from 'node:crypto';
import { Game } from '../engine/game.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;
const GUEST_RECLAIM_GRACE_MS = 60 * 1000;
const MAX_ROOMS = 200;

function randomCode(length = 6) {
  const bytes = randomBytes(length);
  let code = '';
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

function randomToken() {
  return randomBytes(24).toString('base64url');
}

function cleanName(value, fallback) {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return name || fallback;
}

function randomSeed() {
  return Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X');
}

function asStringArray(value, max = 5) {
  if (!Array.isArray(value)) return null;
  return value.slice(0, max).map((item) => String(item));
}

/**
 * In-memory, server-authoritative co-op rooms. The game rules live in the
 * shared engine, so the LAN mode is the same game as local co-op.
 */
export class RoomStore {
  constructor({
    ttlMs = DEFAULT_TTL_MS,
    now = () => Date.now(),
    maxRooms = MAX_ROOMS,
    onExpire = null,
    guestGraceMs = GUEST_RECLAIM_GRACE_MS,
  } = {}) {
    this.rooms = new Map();
    this.ttlMs = ttlMs;
    this.now = now;
    this.maxRooms = maxRooms;
    this.onExpire = onExpire;
    this.guestGraceMs = guestGraceMs;
  }

  sweep() {
    const cutoff = this.now() - this.ttlMs;
    for (const [code, room] of this.rooms) {
      if (room.updatedAt < cutoff) {
        this.rooms.delete(code);
        this.onExpire?.(room);
      }
    }
  }

  touch(code) {
    const room = this.find(code);
    if (room) room.updatedAt = this.now();
    return room;
  }

  create({ name, seed } = {}) {
    this.sweep();
    if (this.rooms.size >= this.maxRooms) {
      return { ok: false, reason: '房间数量已达上限，请稍后再试' };
    }
    let code = randomCode();
    while (this.rooms.has(code)) code = randomCode();
    const hostToken = randomToken();
    const hostName = cleanName(name, '玩家 1');
    const roomSeed = String(seed ?? '').trim().slice(0, 24) || randomSeed();
    const game = new Game({
      seed: roomSeed,
      coop: true,
      playerNames: [hostName, '等待队友'],
    });
    game.start();
    const room = {
      code,
      hostToken,
      guestToken: null,
      names: [hostName, ''],
      game,
      seed: roomSeed,
      version: 0,
      actionSeq: 0,
      createdAt: this.now(),
      updatedAt: this.now(),
      online: [false, false],
      guestOfflineSince: null,
    };
    this.rooms.set(code, room);
    return {
      ok: true,
      code,
      token: hostToken,
      playerIndex: 0,
      state: this.publicState(room),
    };
  }

  join({ code, name } = {}) {
    this.sweep();
    const room = this.rooms.get(String(code ?? '').trim().toUpperCase());
    if (!room) return { ok: false, reason: '房间不存在或已过期' };
    // A connected guest keeps the seat. An offline guest can be replaced after
    // a short grace period so a closed tab does not permanently trap the host.
    if (room.guestToken) {
      if (room.online[1]) return { ok: false, reason: '房间已满' };
      const offlineSince = room.guestOfflineSince ?? this.now();
      if (this.now() - offlineSince < this.guestGraceMs) {
        return { ok: false, reason: '房间已满（队友暂时离线）' };
      }
    }
    const guestName = cleanName(name, '玩家 2');
    const guestToken = randomToken();
    room.guestToken = guestToken;
    room.names[1] = guestName;
    room.game.players[1].name = guestName;
    room.online[1] = false;
    room.guestOfflineSince = this.now();
    room.version += 1;
    room.updatedAt = this.now();
    return {
      ok: true,
      code: room.code,
      token: guestToken,
      playerIndex: 1,
      state: this.publicState(room),
    };
  }

  find(code) {
    return this.rooms.get(String(code ?? '').trim().toUpperCase()) ?? null;
  }

  authenticate(code, token) {
    const room = this.find(code);
    if (!room) return { ok: false, reason: '房间不存在或已过期' };
    let playerIndex = -1;
    if (token && token === room.hostToken) playerIndex = 0;
    else if (token && token === room.guestToken) playerIndex = 1;
    if (playerIndex < 0) return { ok: false, reason: '房间凭证无效' };
    return { ok: true, room, playerIndex };
  }

  setOnline(code, playerIndex, online) {
    const room = this.find(code);
    if (!room || (playerIndex !== 0 && playerIndex !== 1)) return null;
    const next = Boolean(online);
    if (playerIndex === 1) {
      if (next) room.guestOfflineSince = null;
      else if (room.online[1] && room.guestOfflineSince == null) {
        room.guestOfflineSince = this.now();
      }
    }
    room.online[playerIndex] = next;
    room.updatedAt = this.now();
    return this.publicState(room);
  }

  state(code, token) {
    this.sweep();
    const auth = this.authenticate(code, token);
    if (!auth.ok) return auth;
    return { ok: true, state: this.publicState(auth.room), playerIndex: auth.playerIndex };
  }

  publicState(room) {
    return {
      code: room.code,
      version: room.version,
      names: [room.names[0], room.names[1] || '等待队友'],
      online: [room.online[0], room.online[1]],
      joined: Boolean(room.guestToken),
      seed: room.seed,
      createdAt: room.createdAt,
      snapshot: room.game.snapshot(),
    };
  }

  action(code, token, action = {}) {
    this.sweep();
    const auth = this.authenticate(code, token);
    if (!auth.ok) return auth;
    const { room, playerIndex } = auth;
    const game = room.game;
    const type = String(action.type ?? '');
    const result = this.applyAction(room, playerIndex, type, action);
    if (!result.ok) return result;

    room.version += 1;
    room.actionSeq += 1;
    room.updatedAt = this.now();
    return {
      ok: true,
      version: room.version,
      actionId: room.actionSeq,
      event: {
        type: 'action',
        id: room.actionSeq,
        actor: playerIndex,
        actorName: room.names[playerIndex],
        action: type,
        state: this.publicState(room),
        result: result.result ?? null,
        outcome: result.outcome ?? null,
        message: result.message ?? null,
      },
    };
  }

  applyAction(room, playerIndex, type, action) {
    const game = room.game;
    const phase = game.phase;
    const needsGuest = ['begin-blind', 'endless'].includes(type);
    if (needsGuest && !room.guestToken) {
      return { ok: false, reason: '等待队友加入后才能开始' };
    }
    if (
      ['play', 'discard', 'use-consumable'].includes(type) &&
      phase === 'playing' &&
      game.coop &&
      game.turn !== playerIndex
    ) {
      return { ok: false, reason: `还没轮到你，现在是「${game.players[game.turn].name}」的行动` };
    }
    if (
      ['next-blind', 'endless', 'restart'].includes(type) &&
      playerIndex !== 0
    ) {
      return { ok: false, reason: '只有房主可以推进关卡或重开' };
    }

    switch (type) {
      case 'begin-blind': {
        if (game.phase !== 'select') return { ok: false, reason: '现在不能开始盲注' };
        const outcome = game.beginBlind();
        if (!outcome.ok) return outcome;
        return { ok: true, message: `开始 ${outcome.blind.name}` };
      }
      case 'play': {
        const ids = asStringArray(action.ids, 5);
        if (!ids) return { ok: false, reason: '出牌参数无效' };
        const outcome = game.playHand(ids, { strike: Boolean(action.strike) });
        if (!outcome.ok) return outcome;
        return {
          ok: true,
          result: outcome.result,
          outcome: {
            won: Boolean(outcome.won),
            ended: Boolean(outcome.ended),
            payout: outcome.payout ?? null,
            actor: outcome.actor ?? 0,
          },
          message: outcome.result?.teamStrike ? '默契合击！' : null,
        };
      }
      case 'discard': {
        const ids = asStringArray(action.ids, 5);
        if (!ids) return { ok: false, reason: '弃牌参数无效' };
        const outcome = game.discard(ids);
        if (!outcome.ok) return outcome;
        return { ok: true, message: `弃掉 ${ids.length} 张牌` };
      }
      case 'use-consumable': {
        const index = Number(action.index);
        if (!Number.isInteger(index) || index < 0) {
          return { ok: false, reason: '消耗品参数无效' };
        }
        const targetIds = Array.isArray(action.targetIds)
          ? action.targetIds.slice(0, 5).map((id) => String(id))
          : [];
        const outcome = game.useConsumable(index, targetIds);
        if (!outcome.ok) return outcome;
        return { ok: true, message: outcome.message };
      }
      case 'buy': {
        const outcome = game.buyShopItem(Number(action.index));
        if (!outcome.ok) return outcome;
        return { ok: true, message: '购买成功' };
      }
      case 'reroll': {
        const outcome = game.rerollShop();
        if (!outcome.ok) return outcome;
        return { ok: true, message: `重掷花费 $${outcome.cost}` };
      }
      case 'sell-joker': {
        const outcome = game.sellJoker(String(action.uid ?? ''));
        if (!outcome.ok) return outcome;
        return { ok: true, message: `卖出小丑，获得 $${outcome.refund}` };
      }
      case 'move-joker': {
        const outcome = game.moveJoker(String(action.uid ?? ''), Number(action.delta));
        if (!outcome.ok) return outcome;
        return { ok: true };
      }
      case 'sell-consumable': {
        const outcome = game.sellConsumable(String(action.uid ?? ''));
        if (!outcome.ok) return outcome;
        return { ok: true, message: `卖出消耗品，获得 $${outcome.refund}` };
      }
      case 'next-blind': {
        const outcome = game.nextBlind();
        if (!outcome.ok) return outcome;
        return { ok: true, message: `前往 ${outcome.blind.name}` };
      }
      case 'endless': {
        const outcome = game.continueEndless();
        if (!outcome.ok) return outcome;
        return { ok: true, message: '进入无尽模式' };
      }
      case 'restart': {
        const seed = String(action.seed ?? '').trim().slice(0, 24) || randomSeed();
        room.seed = seed;
        room.game = new Game({
          seed,
          coop: true,
          playerNames: [room.names[0], room.names[1] || '等待队友'],
        });
        room.game.start();
        return { ok: true, message: '新的一局开始了' };
      }
      case 'ping':
        return { ok: true };
      default:
        return { ok: false, reason: '未知操作' };
    }
  }
}
