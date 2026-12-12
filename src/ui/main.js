import {
  COOP_TARGET_SCALE,
  Game,
  MAX_CONSUMABLES,
  MAX_JOKERS,
  MAX_SELECTED,
} from '../engine/game.js';
import { HAND_IDS, HAND_TYPES, getHandStats } from '../engine/poker.js';
import {
  ENHANCEMENTS,
  SUITS,
  SUIT_INFO,
  cardChipValue,
  cardName,
  isStone,
  rankLabel,
  sortByRank,
  sortBySuit,
} from '../data/cards.js';
import { JOKERS } from '../data/jokers.js';
import { CONSUMABLES } from '../data/consumables.js';
import { BLINDS, BOSSES, getBlindTarget } from '../data/blinds.js';
import {
  CARD_FACE_PACKS,
  CARD_FACE_PACK_IDS,
  CIRCUS_FACES,
  DEFAULT_FACE_PACK_ID,
  RANK_FACE_ORDER,
  createCustomFaces,
  getCardFace,
  getFacePack,
  normalizeCustomFaces,
} from '../data/cardFaces.js';
import { RUN_KEY, createRunPayload, decodeRunPayload } from '../engine/save.js';
import { LanClient } from '../net/client.js';
import { Sound } from './audio.js';

const screenEl = document.getElementById('screen');
const scoreLayer = document.getElementById('score-layer');
const toastLayer = document.getElementById('toast-layer');
const modalLayer = document.getElementById('modal-layer');
const appEl = document.getElementById('app');

const queryParams = new URLSearchParams(window.location.search);
const SILENT_MODE = queryParams.has('silent') || queryParams.has('mute');
const sound = new Sound();
if (SILENT_MODE) sound.setForceMuted(true);
const REDUCED_MOTION = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const BEST_KEY = 'jokers-gambit-best';
const SORT_KEY = 'jokers-gambit-sort';
const FACE_KEY = 'jokers-gambit-faces';
const LAN_SESSION_KEY = 'jokers-gambit-lan-session';
const NAME_KEY = 'jokers-gambit-names';
const APP_VERSION = '1.1.0';

function loadNames() {
  try {
    const parsed = JSON.parse(localStorage.getItem(NAME_KEY) || 'null');
    return {
      one: String(parsed?.one ?? '玩家 1').slice(0, 16) || '玩家 1',
      two: String(parsed?.two ?? '玩家 2').slice(0, 16) || '玩家 2',
    };
  } catch {
    return { one: '玩家 1', two: '玩家 2' };
  }
}

function saveNames(one, two) {
  try {
    localStorage.setItem(NAME_KEY, JSON.stringify({ one, two }));
  } catch {
    /* ignore */
  }
}

function loadLanSession() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(LAN_SESSION_KEY) || 'null');
    if (!parsed?.code || !parsed?.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveLanSession(session) {
  try {
    if (session) sessionStorage.setItem(LAN_SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(LAN_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function loadSortPref() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SORT_KEY) || 'null');
    return { mode: parsed?.mode === 'suit' ? 'suit' : 'rank' };
  } catch {
    return { mode: 'rank' };
  }
}

function loadFaceSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(FACE_KEY) || 'null');
    return {
      packId: CARD_FACE_PACK_IDS.includes(parsed?.packId)
        ? parsed.packId
        : DEFAULT_FACE_PACK_ID,
      customFaces: normalizeCustomFaces(parsed?.customFaces),
    };
  } catch {
    return {
      packId: DEFAULT_FACE_PACK_ID,
      customFaces: normalizeCustomFaces(),
    };
  }
}

function readSavedRun() {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    return decodeRunPayload(raw).payload;
  } catch (error) {
    console.warn('无法读取存档，已清除：', error);
    try {
      localStorage.removeItem(RUN_KEY);
    } catch {
      /* ignore */
    }
    return null;
  }
}

const sortPref = loadSortPref();
const faceSettings = loadFaceSettings();
const initialSavedRun = readSavedRun();
const initialNames = loadNames();
const initialLanSession = loadLanSession();
const initialRoomCode = (queryParams.get('room') || '').toUpperCase();

const RARITY_LABELS = {
  common: '普通',
  uncommon: '罕见',
  rare: '稀有',
};

const randomSeed = () =>
  Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X');

const initialSeed = queryParams.get('seed') || randomSeed();

const ui = {
  game: new Game({ seed: initialSeed }),
  seed: initialSeed,
  screen: 'menu',
  mode: 'solo',
  menuMode: initialRoomCode ? 'lan' : 'solo',
  names: initialNames,
  selected: new Set(),
  targeting: null,
  sortMode: sortPref.mode,
  facePackId: faceSettings.packId,
  customFaces: faceSettings.customFaces,
  savedRun: initialSavedRun,
  animating: false,
  modal: null,
  modalData: null,
  payout: null,
  recorded: false,
  best: loadBest(),
  room: null,
  roomCode: initialRoomCode,
  lanSession: initialLanSession,
  lanStatus: 'offline',
  lanStrikeArmed: false,
  net: null,
  menuBusy: false,
  lanError: '',
  pendingStart: null,
};

let lastMoney = null;

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function fmt(value) {
  const number = Number(value) || 0;
  return number.toLocaleString('zh-CN', { maximumFractionDigits: 1 });
}

function multFmt(value) {
  const number = Number(value) || 0;
  return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadBest() {
  try {
    const parsed = JSON.parse(localStorage.getItem(BEST_KEY) || 'null');
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveBest(record) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(record));
  } catch {
    /* ignore */
  }
}

function saveSortPref() {
  try {
    localStorage.setItem(SORT_KEY, JSON.stringify({ mode: ui.sortMode }));
  } catch {
    /* ignore */
  }
}

function saveFaceSettings() {
  try {
    localStorage.setItem(
      FACE_KEY,
      JSON.stringify({ packId: ui.facePackId, customFaces: ui.customFaces }),
    );
  } catch {
    /* ignore */
  }
}

function activeFacePack() {
  return getFacePack(ui.facePackId, ui.customFaces);
}

function faceForCard(card) {
  return getCardFace(activeFacePack(), card);
}

function saveRun() {
  if (ui.mode === 'lan' || ui.screen === 'menu') return;
  try {
    const payload = createRunPayload(ui.game, ui.seed);
    if (!payload) {
      clearRun();
      return;
    }
    localStorage.setItem(RUN_KEY, JSON.stringify(payload));
    ui.savedRun = payload;
  } catch (error) {
    console.warn('自动存档失败：', error);
  }
}

function clearRun() {
  try {
    localStorage.removeItem(RUN_KEY);
  } catch {
    /* ignore */
  }
  ui.savedRun = null;
}

function syncRunSave() {
  if (ui.mode === 'lan') return;
  if (ui.screen === 'gameover' || ui.screen === 'victory') {
    clearRun();
    return;
  }
  if (ui.screen === 'select' || ui.screen === 'table' || ui.screen === 'shop') {
    saveRun();
  }
}

function recordBest() {
  if (ui.mode !== 'solo') return;
  if (ui.recorded) return;
  ui.recorded = true;
  const game = ui.game;
  const record = {
    ante: game.ante,
    rounds: game.stats.roundsWon,
    money: game.money,
    seed: ui.seed,
    at: Date.now(),
  };
  const current = ui.best;
  if (
    !current ||
    record.ante > current.ante ||
    (record.ante === current.ante && record.rounds > current.rounds) ||
    (record.ante === current.ante && record.rounds === current.rounds && record.money > current.money)
  ) {
    ui.best = record;
    saveBest(record);
  }
}

/* ------------------------------------------------------------------ */
/*                              components                              */
/* ------------------------------------------------------------------ */

function playingCardHTML(card, index, total) {
  const selected = ui.selected.has(card.id);
  const suit = SUIT_INFO[card.suit] ?? SUIT_INFO.spades;
  const red = suit.color === 'red';
  const offset = index - (total - 1) / 2;
  const rot = offset * 3.1;
  const lift = Math.pow(Math.abs(offset), 1.6) * 1.9;
  const style = `--rot:${rot.toFixed(2)}deg;--rest-y:${lift.toFixed(1)}px;--deal-delay:${index * 38}ms`;
  const enhancement = card.enhancement ? ENHANCEMENTS[card.enhancement] : null;
  const stone = isStone(card);
  const face = stone ? null : faceForCard(card);
  const faceLabel = face ? `${face.name} · ` : '';
  const aria = card.faceDown
    ? '背面朝上的牌'
    : `${faceLabel}${cardName(card)}${enhancement ? `，${enhancement.name}强化` : ''}${card.debuffed ? '，已禁用' : ''}`;

  if (card.faceDown) {
    return `
      <button type="button"
        class="playing-card face-down ${selected ? 'selected' : ''}"
        data-action="card" data-id="${esc(card.id)}"
        style="${style}" aria-pressed="${selected}" aria-label="${aria}">
        <span class="card-back-frame"><span class="card-back-mark">🃏</span><span class="card-back-q">?</span></span>
      </button>`;
  }

  const cornerRank = stone ? '石' : rankLabel(card.rank);
  const center = stone
    ? '<span class="stone-face">🪨</span>'
    : face
      ? `<span class="card-face-emoji">${esc(face.emoji)}</span><span class="card-face-name">${esc(face.name)}</span>`
      : suit.symbol;

  return `
    <button type="button"
      class="playing-card ${red ? 'red' : 'black'} ${selected ? 'selected' : ''} ${card.debuffed ? 'debuffed' : ''} ${stone ? 'stone' : ''} ${face ? 'face-character' : ''} ${card.enhancement ? `enh-${card.enhancement}` : ''}"
      data-action="card" data-id="${esc(card.id)}"
      style="${style}" aria-pressed="${selected}" aria-label="${aria}" title="${esc(aria)}">
      <span class="card-corner tl"><b>${cornerRank}</b><i>${stone ? '' : suit.symbol}</i></span>
      <span class="card-center ${face ? 'has-face' : ''}">${center}</span>
      <span class="card-corner br"><b>${cornerRank}</b><i>${stone ? '' : suit.symbol}</i></span>
      ${enhancement ? `<span class="enh-badge" title="${esc(enhancement.name)}：${esc(enhancement.desc)}">${esc(enhancement.name)}</span>` : ''}
      ${card.debuffed ? '<span class="debuff-flag">禁用</span>' : ''}
    </button>`;
}

function jokerCardHTML(joker, { compact = false, movable = false } = {}) {
  const def = JOKERS[joker.defId];
  if (!def) return '';
  return `
    <div class="joker-card rarity-${def.rarity} ${compact ? 'compact' : ''}"
      data-joker-uid="${esc(joker.uid)}"
      title="${esc(def.name)}：${esc(def.desc)}（${RARITY_LABELS[def.rarity] ?? ''}）">
      <span class="joker-icon">${def.icon}</span>
      <span class="joker-name">${esc(def.name)}</span>
      ${compact ? '' : `<span class="joker-rarity">${RARITY_LABELS[def.rarity] ?? ''}</span>`}
      ${
        movable
          ? `<span class="joker-move">
              <button type="button" data-action="move-joker" data-uid="${esc(joker.uid)}" data-dir="-1" title="向左移动" aria-label="向左移动">‹</button>
              <button type="button" data-action="move-joker" data-uid="${esc(joker.uid)}" data-dir="1" title="向右移动" aria-label="向右移动">›</button>
            </span>`
          : ''
      }
    </div>`;
}

function jokerSlotsHTML() {
  const slots = [];
  for (let i = 0; i < MAX_JOKERS; i += 1) {
    const joker = ui.game.jokers[i];
    slots.push(joker ? jokerCardHTML(joker, { movable: true }) : '<div class="joker-card empty"><span>+</span></div>');
  }
  return slots.join('');
}

function consumableCardHTML(item, index) {
  const def = CONSUMABLES[item.defId];
  if (!def) return '';
  const active = ui.targeting?.index === index;
  return `
    <button type="button" class="consumable-card kind-${def.kind} ${active ? 'active' : ''}"
      data-action="use-consumable" data-index="${index}"
      title="${esc(def.name)}：${esc(def.desc)}">
      <span class="consumable-icon">${def.icon}</span>
      <span class="consumable-name">${esc(def.name)}</span>
      <span class="consumable-kind">${def.kind === 'planet' ? '星球' : '塔罗'}</span>
    </button>`;
}

function consumableSlotsHTML() {
  const slots = [];
  for (let i = 0; i < MAX_CONSUMABLES; i += 1) {
    const item = ui.game.consumables[i];
    slots.push(
      item
        ? consumableCardHTML(item, i)
        : '<div class="consumable-card empty"><span>+</span><small>空槽</small></div>',
    );
  }
  return slots.join('');
}

function targetBarHTML() {
  if (!ui.targeting) return '';
  const def = CONSUMABLES[ui.targeting.defId];
  if (!def) return '';
  const { min, max } = def.target;
  const count = ui.selected.size;
  const valid = count >= min && count <= max;
  return `
    <div class="target-bar">
      <span class="target-icon">${def.icon}</span>
      <div class="target-copy">
        <b>${esc(def.name)}</b>
        <small>选择 ${min}–${max} 张牌 · 已选 ${count} 张</small>
      </div>
      <button type="button" class="small-btn primary" data-action="confirm-target" ${valid ? '' : 'disabled'}>使用</button>
      <button type="button" class="small-btn" data-action="cancel-target">取消</button>
    </div>`;
}

function handToolbarHTML() {
  return `
    <div class="hand-toolbar" role="toolbar" aria-label="手牌工具">
      <span class="toolbar-label">排序</span>
      <button type="button" class="tool-chip ${ui.sortMode === 'rank' ? 'active' : ''}"
        data-action="sort-rank" aria-pressed="${ui.sortMode === 'rank'}"
        title="按点数排序，发牌后自动保持 (S 切换)">点数</button>
      <button type="button" class="tool-chip ${ui.sortMode === 'suit' ? 'active' : ''}"
        data-action="sort-suit" aria-pressed="${ui.sortMode === 'suit'}"
        title="按花色排序，发牌后自动保持 (S 切换)">花色</button>
      <span class="toolbar-divider" aria-hidden="true"></span>
      <button type="button" class="tool-btn" data-action="recommend-hand"
        title="选中基础得分最高的牌型 (H)" ${ui.targeting ? 'disabled' : ''}>推荐<kbd>H</kbd></button>
      <button type="button" class="tool-btn" data-action="clear-selection"
        title="取消所有选牌 (C)" ${ui.selected.size ? '' : 'disabled'}>清空<kbd>C</kbd></button>
    </div>`;
}

function estimateHand(cards) {
  const game = ui.game;
  const type = game.evaluateCurrentHand(cards);
  const level = game.handLevels[type.id] ?? 1;
  const stats = getHandStats(type.id, level);
  let chips = stats.chips;
  let mult = stats.mult;
  for (const card of cards) {
    if (card.debuffed) continue;
    chips += cardChipValue(card) + (card.enhancement === 'bonus' ? 30 : 0);
    if (card.enhancement === 'mult') mult += 4;
    if (card.enhancement === 'glass') mult *= 2;
  }
  return { type, level, chips, mult, score: chips * mult };
}

function previewForSelection() {
  const game = ui.game;
  if (ui.targeting) {
    const def = CONSUMABLES[ui.targeting.defId];
    return {
      label: `准备使用「${def.name}」`,
      meta: '选择目标牌后确认',
      chips: '—',
      mult: '—',
    };
  }
  if (!game.round) {
    return { label: '选择 1–5 张牌', meta: '', chips: '0', mult: '0' };
  }
  const selected = game.currentHand.filter((card) => ui.selected.has(card.id));
  if (!selected.length) {
    if (game.lastResult) {
      return {
        label: `上一手：${game.lastResult.handName}`,
        meta: `得分 ${fmt(game.lastResult.score)}`,
        chips: fmt(game.lastResult.chips),
        mult: multFmt(game.lastResult.mult),
      };
    }
    return { label: '选择 1–5 张牌', meta: '', chips: '0', mult: '0' };
  }
  if (selected.some((card) => card.faceDown)) {
    return { label: '未知牌型', meta: '背面朝上的牌不会透露信息', chips: '?', mult: '?' };
  }

  const { type, level, chips, mult } = estimateHand(selected);
  const round = game.round;
  let meta = '基础预览（不含小丑）';
  if (round.bossId === 'medium' && selected.length !== 5) {
    meta = '灵媒：必须打出恰好 5 张牌';
  } else if (round.bossId === 'watcher' && round.playedTypes.includes(type.id)) {
    meta = '窥视之眼：重复牌型，本手得分 0';
  } else if (
    round.bossId === 'sophist' &&
    round.mouthType &&
    round.mouthType !== type.id
  ) {
    meta = `诡辩之口：只能打出「${HAND_TYPES[round.mouthType].name}」，本手得分 0`;
  }

  return {
    label: `${type.name} Lv.${level}`,
    meta,
    chips: fmt(chips),
    mult: multFmt(mult),
  };
}

/* ------------------------------------------------------------------ */
/*                                screens                               */
/* ------------------------------------------------------------------ */

function renderMenu() {
  const deco = [
    { rank: 'A', suit: '♠', red: false, rot: -20, delay: 0 },
    { rank: 'K', suit: '♥', red: true, rot: -10, delay: 80 },
    { rank: 'Q', suit: '♦', red: true, rot: 0, delay: 160 },
    { rank: 'J', suit: '♣', red: false, rot: 10, delay: 240 },
    { rank: '10', suit: '♠', red: false, rot: 20, delay: 320 },
  ];
  const saved = ui.savedRun;
  const meta = saved?.meta;
  const savedCoop = Boolean(saved?.snapshot?.coop);
  const mode = ui.menuMode;
  const best = ui.best
    ? `最高纪录：底注 ${ui.best.ante} · ${ui.best.rounds} 个盲注`
    : saved
      ? '上次进度已保存，随时可以继续。'
      : '第一次发牌？祝你抽到好牌。';
  const busy = ui.menuBusy ? 'disabled' : '';

  return `
    <section class="menu-screen">
      <div class="menu-deco" aria-hidden="true">
        ${deco
          .map(
            (card) => `
          <div class="deco-card ${card.red ? 'red' : 'black'}" style="--rot:${card.rot}deg;--delay:${card.delay}ms">
            <span>${card.rank}</span><i>${card.suit}</i>
          </div>`,
          )
          .join('')}
      </div>

      <div class="logo-stack">
        <div class="logo-card" aria-hidden="true">
          <span class="logo-corner">A</span>
          <span class="logo-joker">🤡</span>
          <span class="logo-suit">♠</span>
        </div>
        <p class="logo-kicker">ROGUELIKE POKER · 1–2 PLAYERS</p>
        <h1 class="game-logo">小丑赌局</h1>
        <p class="logo-en">JOKER'S GAMBIT</p>
        <p class="tagline">一副扑克，一桌小丑，<br />两个人把倍数滚上天的豪赌。</p>
      </div>

      <div class="menu-actions">
        ${
          saved
            ? `
        <button type="button" class="big-btn primary continue-btn" data-action="continue-run">
          <span>继续游戏${savedCoop ? ' · 双人合作' : ''}</span>
          <small>底注 ${meta?.ante ?? '?'} · ${esc(meta?.blind ?? '进行中')} · $${meta?.money ?? 0}</small>
        </button>`
            : ''
        }

        <div class="menu-modes" role="tablist" aria-label="游戏模式">
          <button type="button" class="mode-tab ${mode === 'solo' ? 'active' : ''}"
            data-action="menu-mode" data-mode="solo" role="tab" aria-selected="${mode === 'solo'}">单人</button>
          <button type="button" class="mode-tab ${mode === 'coop' ? 'active' : ''}"
            data-action="menu-mode" data-mode="coop" role="tab" aria-selected="${mode === 'coop'}">本地双人</button>
          <button type="button" class="mode-tab ${mode === 'lan' ? 'active' : ''}"
            data-action="menu-mode" data-mode="lan" role="tab" aria-selected="${mode === 'lan'}">局域网联机</button>
        </div>

        <div class="menu-panel">
          ${
            mode === 'solo'
              ? `
            <label class="seed-field">
              <span>牌局种子</span>
              <input id="solo-seed" type="text" value="${esc(ui.seed)}" maxlength="24" spellcheck="false" autocomplete="off" />
            </label>
            <button type="button" class="big-btn primary" data-action="start-solo" ${busy}>开始单人挑战</button>
            <p class="menu-hint">经典单人 Roguelike：4 次出牌、3 次弃牌，独自把一套小丑滚成天文数字。</p>`
              : mode === 'coop'
                ? `
            <div class="name-row">
              <label class="seed-field"><span>玩家 1</span><input id="coop-name-1" type="text" maxlength="16" value="${esc(ui.names.one)}" /></label>
              <label class="seed-field"><span>玩家 2</span><input id="coop-name-2" type="text" maxlength="16" value="${esc(ui.names.two)}" /></label>
            </div>
            <label class="seed-field">
              <span>牌局种子</span>
              <input id="coop-seed" type="text" value="${esc(ui.seed)}" maxlength="24" spellcheck="false" autocomplete="off" />
            </label>
            <button type="button" class="big-btn primary" data-action="start-coop" ${busy}>同一块屏幕 · 开始</button>
            <p class="menu-hint">两人各自 8 张手牌，轮流出手，共享金钱、小丑和商店。目标 ×1.6，出牌 6 次；交替打出不同牌型可攒「默契」，释放 ×2 合击。</p>`
                : `
            <label class="seed-field">
              <span>你的名字</span>
              <input id="lan-name" type="text" maxlength="16" value="${esc(ui.names.one)}" />
            </label>
            <label class="seed-field">
              <span>牌局种子（房主可改）</span>
              <input id="lan-seed" type="text" value="${esc(ui.seed)}" maxlength="24" spellcheck="false" autocomplete="off" />
            </label>
            <button type="button" class="big-btn primary" data-action="create-room" ${busy}>创建房间</button>
            <div class="menu-or"><span>或加入朋友的房间</span></div>
            <div class="join-row">
              <input id="lan-code" class="room-code-input" type="text" maxlength="8" placeholder="房间码"
                value="${esc(ui.roomCode)}" spellcheck="false" autocomplete="off" />
              <button type="button" class="big-btn ghost" data-action="join-room" ${busy}>加入</button>
            </div>
            ${ui.lanError ? `<p class="lan-error">${esc(ui.lanError)}</p>` : ''}
            ${
              ui.lanSession
                ? `<button type="button" class="small-btn resume-room" data-action="resume-room">恢复上次房间 ${esc(ui.lanSession.code)}</button>`
                : ''
            }
            <p class="menu-hint">同一 Wi-Fi 下即可联机。房主点「创建房间」后，把房间码或链接发给朋友；两人的手牌、商店和分数实时同步。</p>`
          }
        </div>

        <button type="button" class="text-btn menu-help-link" data-action="help">玩法说明 · 双人规则</button>
      </div>

      <p class="menu-best">${esc(best)}</p>
      <p class="menu-foot">v${APP_VERSION} · FAN-MADE · 非官方同人作品 · 仅供娱乐</p>
    </section>`;
}

function anteRailHTML() {
  const current = ui.game.ante;
  const dots = [];
  for (let ante = 1; ante <= 8; ante += 1) {
    const state = ante < current ? 'done' : ante === current ? 'current' : '';
    dots.push(`<span class="ante-dot ${state}">${ante}</span>`);
  }
  if (current > 8) dots.push(`<span class="ante-dot current endless">∞</span>`);
  return `<div class="ante-rail">${dots.join('')}</div>`;
}

function ownedStripHTML() {
  const game = ui.game;
  const jokers = game.jokers.length
    ? game.jokers.map((joker) => jokerCardHTML(joker, { compact: true })).join('')
    : '<span class="empty-note">还没有小丑，去商店碰碰运气。</span>';
  const consumables = game.consumables.length
    ? game.consumables
        .map((item) => {
          const def = CONSUMABLES[item.defId];
          return `<span class="owned-chip" title="${esc(def.desc)}">${def.icon} ${esc(def.name)}</span>`;
        })
        .join('')
    : '<span class="empty-note">没有消耗品。</span>';
  return `
    <div class="owned-strip">
      <div class="owned-block">
        <span class="eyebrow">你的小丑</span>
        <div class="owned-jokers">${jokers}</div>
      </div>
      <div class="owned-block">
        <span class="eyebrow">消耗品</span>
        <div class="owned-consumables">${consumables}</div>
      </div>
    </div>`;
}

function lanShareAddress() {
  const host = window.location.hostname;
  const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
  return isLocal && ui.net?.lanUrls?.length ? ui.net.lanUrls[0] : '';
}

function lanBannerHTML() {
  if (ui.mode !== 'lan' || !ui.room) return '';
  const online = ui.room.online ?? [false, false];
  const names = ui.room.names ?? ['玩家 1', '玩家 2'];
  const share = lanShareAddress();
  const secondStatus = online[1] ? '在线' : ui.room.joined ? '离线' : '等待加入';
  return `
    <div class="lan-banner">
      <span class="lan-live ${ui.lanStatus === 'online' ? 'on' : ''}">● ${ui.lanStatus === 'online' ? '联机中' : '连接中'}</span>
      <b>房间 ${esc(ui.room.code)}</b>
      <span class="lan-presence">${esc(names[0])} ${online[0] ? '在线' : '离线'} · ${esc(names[1])} ${secondStatus}</span>
      ${share ? `<span class="lan-share">朋友请开 ${esc(share)}</span>` : ''}
      <button type="button" class="text-btn" data-action="copy-invite">复制邀请链接</button>
      <button type="button" class="text-btn" data-action="leave-lan">离开房间</button>
    </div>`;
}

function playerCardHTML(player, index, active) {
  const badge = index === 0 ? '🃏' : '🎭';
  return `
    <div class="coop-player ${active ? 'active' : ''}">
      <span class="coop-avatar">${badge}</span>
      <div class="coop-player-copy">
        <b>${esc(player.name)}</b>
        <small>贡献 ${fmt(player.score)} 分 · 出手 ${player.hands}</small>
      </div>
      ${active ? '<em class="coop-turn">行动中</em>' : ''}
    </div>`;
}

function coopRosterHTML() {
  if (!ui.game.coop) return '';
  const players = ui.game.players;
  const online = ui.room?.online ?? [true, true];
  return `
    <div class="coop-roster">
      ${players.map((player, index) => `${playerCardHTML(player, index, index === ui.game.turn)}
        ${ui.mode === 'lan' ? `<span class="coop-connection ${online[index] ? 'on' : ''}">${online[index] ? '在线' : '离线'}</span>` : ''}`).join('')}
      <div class="coop-rule">
        <span>共享金钱与小丑</span>
        <span>6 次出牌</span>
        <span>每人 2 次弃牌</span>
        <span>默契合击 ×2</span>
      </div>
    </div>`;
}

function coopStripHTML() {
  const game = ui.game;
  if (!game.coop || !game.players) return '';
  const armed = ui.mode === 'lan' ? ui.lanStrikeArmed : game.strikeArmed;
  const active = game.turn;
  const pips = Array.from({ length: 3 }, (_, index) =>
    `<i class="${index < game.sync ? 'filled' : ''}"></i>`,
  ).join('');
  const isMyTurn = ui.mode !== 'lan' || ui.net?.playerIndex === active;
  const canStrike = game.canTeamStrike() && game.phase === 'playing' && !ui.animating && isMyTurn;
  return `
    <div class="coop-strip panel">
      <div class="coop-strip-players">
        ${game.players
          .map(
            (player, index) => `
          <div class="coop-mini ${index === active ? 'active' : ''}">
            <span>${index === 0 ? '🃏' : '🎭'}</span>
            <div><b>${esc(player.name)}</b><small>${fmt(player.score)} 分</small></div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="sync-box">
        <span class="sync-label">默契</span>
        <span class="sync-pips">${pips}</span>
        <button type="button" class="strike-btn ${armed ? 'armed' : ''}"
          data-action="arm-strike" ${canStrike ? '' : 'disabled'} ${isMyTurn ? '' : 'title="轮到你时才能合击"'}>
          ${armed ? '合击已就绪' : '默契合击 ×2'}
        </button>
      </div>
      <div class="coop-turn-label ${isMyTurn ? 'mine' : ''}">
        ${isMyTurn ? (ui.mode === 'lan' ? '轮到你出手' : `轮到 ${esc(game.players[active].name)}`) : `等待 ${esc(game.players[active].name)}`}
      </div>
    </div>`;
}

function partnerHandHTML() {
  const game = ui.game;
  if (!game.coop || !game.round || !game.players) return '';
  const partner = game.players[game.turn === 0 ? 1 : 0];
  if (!partner) return '';
  const isMe = ui.mode === 'lan' && ui.net?.playerIndex === partner.index;
  return `
    <div class="panel partner-panel">
      <div class="zone-head"><span>${isMe ? '你的手牌 · 等待中' : `${esc(partner.name)} 的手牌`}</span><span>${partner.hand.length} 张 · 弃牌 ${partner.discardsLeft}</span></div>
      <div class="partner-mini-hand">
        ${partner.hand.length ? sortByRank(partner.hand).map((card) => miniCardHTML(card)).join('') : '<span class="empty-note">手牌已空</span>'}
      </div>
      <p class="panel-hint">${isMe ? '轮到你时，这副手牌会移到中央供你出牌。' : '搭档的牌对你可见，但不能替他出牌。'}</p>
    </div>`;
}

function coopEndStatsHTML() {
  const game = ui.game;
  if (!game.coop || !game.players) return '';
  const sorted = [...game.players].sort((a, b) => b.score - a.score);
  const mvp = sorted[0]?.score === sorted[1]?.score ? '平手' : sorted[0]?.name;
  return `
    <div class="coop-end">
      ${game.players
        .map(
          (player, index) => `
        <div class="coop-end-row ${index === 0 ? 'one' : 'two'}">
          <span>${index === 0 ? '🃏' : '🎭'} ${esc(player.name)}</span>
          <b>${fmt(player.score)} 分</b>
          <small>出手 ${player.hands} · 最佳 ${fmt(player.bestHand)}</small>
        </div>`,
        )
        .join('')}
      <p class="coop-mvp">本局 MVP：<b>${esc(mvp)}</b></p>
    </div>`;
}

function renderSelect() {
  const game = ui.game;
  const info = game.getBlindInfo();
  const boss = info.boss;
  const otherIndex = ui.mode === 'lan' && ui.net?.playerIndex === 1 ? 0 : 1;
  const waitingForGuest =
    ui.mode === 'lan' &&
    Boolean(ui.room) &&
    (!ui.room.joined || !ui.room.online?.[otherIndex]);
  return `
    <section class="select-screen">
      ${lanBannerHTML()}
      ${anteRailHTML()}
      <div class="select-heading">
        <p class="eyebrow">底注 ${game.ante} · ${info.blindName}${game.coop ? ' · 双人合作' : ''}</p>
        <h1>${esc(info.name)}</h1>
        <p class="select-desc">${boss ? esc(boss.desc) : game.coop ? '共享目标分数。两人轮流出手，交替打出不同牌型来积攒默契值。' : '达到目标分数即可通过本关。打出牌型、赚取金钱、准备下一家商店。'}</p>
      </div>

      ${game.coop ? coopRosterHTML() : ''}

      <div class="blind-showcase ${boss ? 'is-boss' : ''}">
        <div class="blind-emblem">${info.icon}</div>
        <div class="blind-showcase-info">
          <span class="eyebrow">目标分数</span>
          <strong>${fmt(info.target)}</strong>
          <span class="blind-reward">通关奖励 $${info.reward}</span>
        </div>
        <div class="blind-showcase-aside">
          <div><span>手牌</span><b>${game.getHandSize()} 张${game.coop ? '/人' : ''}</b></div>
          <div><span>出牌</span><b>${game.coop ? (boss?.hands ? Math.max(2, boss.hands + 1) : 6) : boss?.hands ?? 4} 次</b></div>
          <div><span>弃牌</span><b>${game.coop ? boss?.discards ?? 2 : boss?.discards ?? 3} 次${game.coop ? '/人' : ''}</b></div>
        </div>
      </div>

      ${game.jokers.length || game.consumables.length ? ownedStripHTML() : ''}

      <div class="select-grid">
        <div class="panel summary-panel">
          <div class="summary-line"><span>金钱</span><b>$${game.money}</b></div>
          <div class="summary-line"><span>牌组</span><b>${game.masterDeck.length} 张</b></div>
          <div class="summary-line"><span>小丑槽位</span><b>${game.jokers.length} / ${MAX_JOKERS}</b></div>
          <div class="summary-line"><span>种子</span><b class="mono">${esc(ui.seed)}</b></div>
        </div>
        <div class="panel level-panel">
          <span class="eyebrow">牌型等级</span>
          <div class="level-mini-grid">
            ${HAND_IDS.slice(0, 6)
              .map((id) => {
                const level = game.handLevels[id] ?? 1;
                return `<span class="level-mini ${level > 1 ? 'boosted' : ''}">${HAND_TYPES[id].name}<b>Lv.${level}</b></span>`;
              })
              .join('')}
          </div>
        </div>
      </div>

      <div class="select-actions">
        <button type="button" class="big-btn primary" data-action="begin-blind" ${waitingForGuest ? 'disabled' : ''}>
          ${waitingForGuest ? (ui.room?.joined ? (ui.net?.playerIndex === 0 ? '等待队友重新连接…' : '等待房主连接…') : '等待队友加入…') : '开始盲注'}
        </button>
        <button type="button" class="big-btn ghost" data-action="open-deck">查看牌组与牌型</button>
      </div>
    </section>`;
}

function renderTable() {
  const game = ui.game;
  const round = game.round;
  if (!round) return renderSelect();
  if (game.currentHand.length > 1) {
    game.currentHand =
      ui.sortMode === 'rank' ? sortByRank(game.currentHand) : sortBySuit(game.currentHand);
  }
  const boss = round.bossId ? BOSSES[round.bossId] : null;
  const blindIndex = round.blindKind === 'small' ? 0 : round.blindKind === 'big' ? 1 : 2;
  const blindIcon = boss?.icon ?? BLINDS[blindIndex].icon;
  const progress = Math.min(100, (round.roundScore / Math.max(1, round.target)) * 100);
  const preview = previewForSelection();
  const counts = game.getDeckCounts();
  const deckWidth = Math.min(100, (counts.draw / Math.max(1, counts.draw + counts.hand + counts.discard)) * 100);
  const hand = game.currentHand;
  const discardsLeft = game.currentDiscards;
  const myTurn = ui.mode !== 'lan' || ui.net?.playerIndex === game.turn;

  return `
    <section class="table-screen ${game.coop ? 'coop-table' : ''}">
      <aside class="blind-panel panel">
        <div class="blind-top">
          <div class="blind-emblem ${boss ? 'boss' : ''}">${blindIcon}</div>
          <div>
            <div class="eyebrow">${round.blindKind === 'boss' ? '头目关' : '当前盲注'}</div>
            <div class="blind-name">${boss ? esc(boss.name) : esc(round.blindName)}</div>
          </div>
        </div>
        <div class="target-line"><span>目标</span><strong>${fmt(round.target)}</strong></div>
        <div class="progress"><div style="width:${progress}%"></div></div>
        <div class="target-caption"><span>${fmt(round.roundScore)} 分</span><span>${Math.floor(progress)}%</span></div>
        ${boss ? `<div class="boss-note"><span class="eyebrow">头目效果</span><p>${esc(boss.desc)}</p></div>` : ''}
        <div class="counter-pair">
          <div class="counter"><span>出牌</span><b>${round.handsLeft}</b></div>
          <div class="counter"><span>${game.coop ? '我的弃牌' : '弃牌'}</span><b>${discardsLeft}</b></div>
        </div>
        <div class="blind-foot">
          <span>奖励 $${round.reward}</span>
          <button type="button" class="text-btn" data-action="open-deck">查看牌组 · ${game.masterDeck.length}</button>
        </div>
      </aside>

      <section class="center-column">
        ${lanBannerHTML()}
        <div class="joker-zone">
          <div class="zone-head"><span>小丑</span><span>${game.jokers.length} / ${MAX_JOKERS}</span></div>
          <div class="joker-row">${jokerSlotsHTML()}</div>
        </div>

        ${game.coop ? coopStripHTML() : ''}

        <div class="score-panel panel">
          <div class="score-panel-top">
            <div class="round-total">
              <span class="eyebrow">本回合得分</span>
              <div class="round-score"><span id="round-score-display">${fmt(round.roundScore)}</span><small>/ ${fmt(round.target)}</small></div>
            </div>
            <div class="score-preview">
              <div class="hand-type" id="hand-type-label">${esc(preview.label)}</div>
              <div class="hand-meta" id="hand-meta">${esc(preview.meta)}</div>
            </div>
          </div>
          <div class="progress"><div id="round-progress-fill" style="width:${progress}%"></div></div>
          <div class="equation-row">
            <div class="stat-badge chips"><span id="chips-value">${preview.chips}</span><small>筹码</small></div>
            <span class="times">×</span>
            <div class="stat-badge mult"><span id="mult-value">${preview.mult}</span><small>倍数</small></div>
            <div class="selection-count" id="selection-count">${ui.selected.size} / ${MAX_SELECTED} 已选</div>
          </div>
        </div>

        <div class="hand-zone">
          <div class="table-watermark" aria-hidden="true">
            <span>♠</span><b>JOKER'S GAMBIT</b><span>♥</span>
          </div>
          ${handToolbarHTML()}
          <div class="hand-fan" id="hand-fan">
            ${hand.length ? hand.map((card, index) => playingCardHTML(card, index, hand.length)).join('') : '<div class="empty-hand">手牌已空…</div>'}
          </div>
          <div id="target-bar-host">${targetBarHTML()}</div>
        </div>
      </section>

      <aside class="side-panel">
        ${game.coop ? partnerHandHTML() : ''}
        <div class="panel consumable-panel">
          <div class="zone-head"><span>消耗品</span><span>${game.consumables.length} / ${MAX_CONSUMABLES}</span></div>
          <div class="consumable-row">${consumableSlotsHTML()}</div>
          <p class="panel-hint">星球牌升级牌型，塔罗牌改造手牌。点击使用。</p>
        </div>

        <div class="panel deck-panel">
          <div class="zone-head"><span>牌堆</span><span>${counts.draw} 张可抽</span></div>
          <div class="deck-meter"><div style="width:${deckWidth}%"></div></div>
          <div class="deck-counts"><span>抽牌堆 ${counts.draw}</span><span>弃牌堆 ${counts.discard}</span></div>
        </div>

        <div class="panel run-panel">
          <div class="run-line"><span>底注</span><b>${game.ante} / 8</b></div>
          <div class="run-line"><span>手牌上限</span><b>${round.handSize} 张</b></div>
          <div class="run-line"><span>小丑槽</span><b>${game.jokers.length} / ${MAX_JOKERS}</b></div>
        </div>
      </aside>

      <div class="action-bar">
        <button type="button" class="action-btn discard" data-action="discard" ${myTurn ? '' : 'disabled'}>
          <span class="action-main">弃牌 <b>${discardsLeft}</b></span>
          <small>${myTurn ? 'Backspace' : '等待队友'}</small>
        </button>
        <button type="button" class="action-btn play" data-action="play" ${myTurn ? '' : 'disabled'}>
          <span class="action-main">出牌 <b>${round.handsLeft}</b></span>
          <small>${myTurn ? 'Enter' : '等待队友'}</small>
        </button>
      </div>
    </section>`;
}

function shopItemHTML(item, index) {
  const def = item.kind === 'openingClown' ? JOKERS[item.defId] : CONSUMABLES[item.defId];
  if (!def) return '';
  const isJoker = item.kind === 'openingClown';
  const kindLabel = isJoker ? RARITY_LABELS[def.rarity] ?? '小丑' : def.kind === 'planet' ? '星球牌' : '塔罗牌';
  const affordable = ui.game.money >= item.cost;
  return `
    <button type="button"
      class="shop-item ${isJoker ? `rarity-${def.rarity}` : `kind-${def.kind}`} ${item.sold ? 'sold' : ''} ${affordable ? '' : 'poor'}"
      data-action="buy" data-index="${index}" ${item.sold ? 'disabled' : ''}
      title="${esc(def.desc)}">
      <span class="shop-item-kind">${kindLabel}</span>
      <span class="shop-item-icon">${def.icon}</span>
      <span class="shop-item-name">${esc(def.name)}</span>
      <span class="shop-item-desc">${esc(def.desc)}</span>
      <span class="shop-item-price">$${item.cost}</span>
      ${item.sold ? '<span class="sold-stamp">已售出</span>' : ''}
    </button>`;
}

function nextBlindPreview() {
  const game = ui.game;
  let ante = game.ante;
  let index = game.blindIndex + 1;
  if (index > 2) {
    ante += 1;
    index = 0;
  }
  const boss = index === 2 ? BOSSES[game.anteBossId] : null;
  const target = Math.round(
    getBlindTarget(ante, index) *
      (boss?.targetMultiplier ?? 1) *
      (game.coop ? COOP_TARGET_SCALE : 1),
  );
  return {
    ante,
    index,
    name: boss ? `头目 · ${boss.name}` : BLINDS[index].name,
    target,
  };
}

function ownedJokerShopHTML(joker) {
  const def = JOKERS[joker.defId];
  const refund = Math.max(1, Math.floor(def.cost / 2));
  return `
    <div class="owned-item">
      <span class="owned-item-icon rarity-${def.rarity}" title="${esc(def.desc)}">${def.icon}</span>
      <span class="owned-item-info"><b>${esc(def.name)}</b><small>${esc(def.desc)}</small></span>
      <span class="owned-actions">
        <button type="button" class="move-btn" data-action="move-joker" data-uid="${esc(joker.uid)}" data-dir="-1" title="上移" aria-label="上移">↑</button>
        <button type="button" class="move-btn" data-action="move-joker" data-uid="${esc(joker.uid)}" data-dir="1" title="下移" aria-label="下移">↓</button>
        <button type="button" class="sell-btn" data-action="sell-joker" data-uid="${esc(joker.uid)}">卖出 $${refund}</button>
      </span>
    </div>`;
}

function ownedConsumableShopHTML(item) {
  const def = CONSUMABLES[item.defId];
  return `
    <div class="owned-item">
      <span class="owned-item-icon kind-${def.kind}" title="${esc(def.desc)}">${def.icon}</span>
      <span class="owned-item-info"><b>${esc(def.name)}</b><small>${esc(def.desc)}</small></span>
      <button type="button" class="sell-btn" data-action="sell-consumable" data-uid="${esc(item.uid)}">卖出 $1</button>
    </div>`;
}

function renderShop() {
  const game = ui.game;
  const next = nextBlindPreview();
  const jokers = game.jokers.length
    ? game.jokers.map(ownedJokerShopHTML).join('')
    : '<p class="empty-note">小丑槽还是空的。</p>';
  const consumables = game.consumables.length
    ? game.consumables.map(ownedConsumableShopHTML).join('')
    : '<p class="empty-note">没有携带消耗品。</p>';

  return `
    <section class="shop-screen">
      ${lanBannerHTML()}
      <div class="shop-heading">
        <div>
          <p class="eyebrow">底注 ${game.ante} · 休整</p>
          <h1>商店</h1>
          <p>把钱变成倍数。下一关：<b>${esc(next.name)}</b>，目标 <b>${fmt(next.target)}</b>。</p>
        </div>
        <div class="shop-money"><span>持有</span><b>$${game.money}</b></div>
      </div>

      <div class="shop-layout">
        <div class="shop-main">
          <div class="shop-grid">
            ${game.shop?.items.map((item, index) => shopItemHTML(item, index)).join('') ?? ''}
          </div>
          <div class="shop-controls">
            <button type="button" class="big-btn ghost" data-action="reroll-shop">重掷 · $${game.getRerollCost()}</button>
            <button type="button" class="big-btn primary" data-action="next-blind" ${isLanHost() ? '' : 'disabled'}>
              ${isLanHost() ? `前往 ${esc(next.name)} →` : '等待房主前往下一关'}
            </button>
          </div>
        </div>

        <aside class="collection panel">
          <div class="collection-head">
            <h2>你的收藏</h2>
            <button type="button" class="text-btn" data-action="open-deck">牌组</button>
          </div>
          <p class="collection-hint">小丑从左到右计分。用 ↑↓ 调整顺序。</p>
          <div class="collection-block">
            <div class="zone-head"><span>小丑</span><span>${game.jokers.length} / ${MAX_JOKERS}</span></div>
            <div class="owned-list">${jokers}</div>
          </div>
          <div class="collection-block">
            <div class="zone-head"><span>消耗品</span><span>${game.consumables.length} / ${MAX_CONSUMABLES}</span></div>
            <div class="owned-list">${consumables}</div>
          </div>
          <div class="collection-foot">
            <div class="run-line"><span>金钱</span><b>$${game.money}</b></div>
            <div class="run-line"><span>牌组</span><b>${game.masterDeck.length} 张</b></div>
          </div>
        </aside>
      </div>
    </section>`;
}

function endStatsHTML() {
  const game = ui.game;
  return `
    <div class="end-stats">
      <div><span>到达底注</span><b>${game.ante}</b></div>
      <div><span>击败盲注</span><b>${game.stats.roundsWon}</b></div>
      <div><span>打出牌数</span><b>${game.stats.handsPlayed}</b></div>
      <div><span>最佳单次</span><b>${fmt(game.stats.bestHand ?? 0)}</b></div>
    </div>`;
}

function payoutLinesHTML(payout) {
  if (!payout) return '';
  const lines = [
    ['盲注奖励', payout.base],
    [`剩余出牌 ${payout.hands} × $1`, payout.hands],
    ['利息', payout.interest],
  ];
  if (payout.gold > 0) lines.push([`黄金牌 × ${payout.goldCards}`, payout.gold]);
  for (const line of payout.jokerLines ?? []) lines.push([line.label, line.amount]);
  return `
    <div class="payout-lines">
      ${lines
        .filter(([, amount]) => amount > 0)
        .map(
          ([label, amount]) => `
        <div class="payout-line"><span>${esc(label)}</span><b>+$${amount}</b></div>`,
        )
        .join('')}
      <div class="payout-line total"><span>合计</span><b>+$${payout.total}</b></div>
    </div>`;
}

function renderGameOver() {
  recordBest();
  const game = ui.game;
  const info = game.getBlindInfo();
  return `
    <section class="end-screen gameover">
      <div class="end-glow" aria-hidden="true"></div>
      <div class="end-icon">💀</div>
      <p class="eyebrow">RUN OVER</p>
      <h1>赌局结束</h1>
      <p class="end-sub">${game.coop ? '你们的队伍' : '你'}在 <b>底注 ${game.ante}</b> 的 <b>${esc(info.name)}</b> 倒下了。<br />目标 ${fmt(info.target)}，${game.coop ? '合计' : '你'}打出了 ${fmt(game.round?.roundScore ?? 0)}。</p>
      ${endStatsHTML()}
      ${coopEndStatsHTML()}
      <div class="end-actions">
        <button type="button" class="big-btn primary" data-action="restart-run" ${isLanHost() ? '' : 'disabled'}>
          ${isLanHost() ? '再来一局' : '等待房主重开'}
        </button>
        <button type="button" class="big-btn ghost" data-action="to-menu">返回标题</button>
      </div>
      <p class="menu-best">${ui.best ? `最高纪录：底注 ${ui.best.ante} · ${ui.best.rounds} 个盲注` : ''}</p>
    </section>`;
}

function renderVictory() {
  recordBest();
  const game = ui.game;
  return `
    <section class="end-screen victory">
      <div class="confetti" aria-hidden="true">
        ${Array.from({ length: 24 })
          .map((_, index) => {
            const left = (index * 37) % 100;
            const delay = (index * 173) % 2600;
            const hue = (index * 47) % 360;
            return `<span style="--left:${left}%;--delay:${delay}ms;--hue:${hue}"></span>`;
          })
          .join('')}
      </div>
      <div class="end-icon trophy">🏆</div>
      <p class="eyebrow">ANTE 8 CLEARED</p>
      <h1>${game.coop ? '你们赢了' : '你赢了'}</h1>
      <p class="end-sub">${game.coop ? '你们联手' : '你'}击败了底注 8 的最终头目，<br />整张赌桌都属于${game.coop ? '你们' : '你'}。</p>
      ${game.lastPayout ? `<div class="victory-payout"><span>最终结算</span><b>+$${game.lastPayout.total}</b></div>` : ''}
      ${endStatsHTML()}
      ${coopEndStatsHTML()}
      <div class="end-actions">
        <button type="button" class="big-btn primary" data-action="endless" ${isLanHost() ? '' : 'disabled'}>
          ${isLanHost() ? '继续无尽模式' : '等待房主继续'}
        </button>
        <button type="button" class="big-btn ghost" data-action="restart-run" ${isLanHost() ? '' : 'disabled'}>
          ${isLanHost() ? '再来一局' : '等待房主重开'}
        </button>
        <button type="button" class="text-btn" data-action="to-menu">返回标题</button>
      </div>
    </section>`;
}

/* ------------------------------------------------------------------ */
/*                                modals                                */
/* ------------------------------------------------------------------ */

function handLevelsRowsHTML() {
  const game = ui.game;
  return HAND_IDS.map((id) => {
    const stats = getHandStats(id, game.handLevels[id] ?? 1);
    return `
      <div class="level-row ${stats.level > 1 ? 'boosted' : ''}">
        <span class="level-name">${stats.name}</span>
        <span class="level-lv">Lv.${stats.level}</span>
        <span class="level-stat chips">${fmt(stats.chips)}</span>
        <span class="level-x">×</span>
        <span class="level-stat mult">${fmt(stats.mult)}</span>
      </div>`;
  }).join('');
}

function miniCardHTML(card) {
  if (card.faceDown) {
    return '<span class="mini-card back" title="背面朝上的牌"><b>?</b><i>🂠</i></span>';
  }
  const suit = SUIT_INFO[card.suit];
  const enhancement = card.enhancement ? ENHANCEMENTS[card.enhancement] : null;
  const face = isStone(card) ? null : faceForCard(card);
  return `
    <span class="mini-card ${suit.color} ${face ? 'has-face' : ''} ${enhancement ? `enh-${card.enhancement}` : ''}"
      title="${face ? `${esc(face.name)} · ` : ''}${esc(cardName(card))}${enhancement ? ` · ${enhancement.name}` : ''}">
      <b>${isStone(card) ? '石' : rankLabel(card.rank)}</b>
      <i>${face ? esc(face.emoji) : suit.symbol}</i>
      ${enhancement ? `<em>${enhancement.name[0]}</em>` : ''}
    </span>`;
}

function renderHelpModal() {
  return `
    <div class="modal-head">
      <div><p class="eyebrow">HOW TO PLAY</p><h2>玩法说明</h2></div>
      <button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">✕</button>
    </div>
    <div class="modal-body help-body">
      <section>
        <h3>目标</h3>
        <p>在 8 个底注中击败「小盲注 → 大盲注 → 头目关」。每个盲注都有一个目标分数，用有限的手牌打出足够分数即可过关。击败底注 8 的头目即获胜，也可以继续无尽模式。</p>
      </section>
      <section class="help-coop">
        <h3>双人合作 · 本地 / 局域网</h3>
        <p>两人共享金钱、小丑、消耗品和商店，但<b>各有 8 张手牌</b>，轮流打出。每轮共有 <b>6 次出牌</b>，每人 <b>2 次弃牌</b>，目标分数为单人的 <b>1.6 倍</b>。</p>
        <p>一位玩家打出一手后，轮到另一位。若两人连续打出的<b>牌型不同</b>，会获得更多「默契」；默契攒满 3 点后，当前玩家可以释放<b>默契合击</b>，让这一手最终倍数 <b>×2</b>。合击是共享资源，留给葫芦、同花顺这样的爆发手更划算。</p>
        <p><b>本地双人：</b>同一块屏幕、同一套键鼠，轮流出手；搭档的手牌在右侧可见。<b>局域网联机：</b>房主在菜单里创建房间，朋友在同一 Wi-Fi 下输入房间码或打开邀请链接加入；服务器是权威状态，两边实时同步，掉线后可从菜单恢复房间。</p>
      </section>
      <section>
        <h3>回合</h3>
        <p>每回合抽 <b>8 张牌</b>，拥有 <b>4 次出牌</b> 与 <b>3 次弃牌</b>。每次出牌选择 1–5 张，分数 = <b>筹码 × 倍数</b>。弃牌会换掉选中的牌并补抽。</p>
      </section>
      <section>
        <h3>牌型与升级</h3>
        <p>越难凑出的牌型基础筹码和倍数越高。星球牌可以永久升级对应牌型，本局有效。头目「铁腕」会降低你打出的牌型等级。</p>
        <div class="mini-level-table">${handLevelsRowsHTML()}</div>
      </section>
      <section>
        <h3>手牌工具</h3>
        <p>手牌右上角的工具栏可以随时<b>按点数</b>或<b>按花色</b>排序。<b>每次发牌、补抽后都会自动按当前选择排序</b>，不会乱序；排序会保留已选中的牌。「推荐」会选中基础得分最高的牌型（不含小丑），「清空」取消所有选牌。</p>
      </section>
      <section>
        <h3>牌面定制</h3>
        <p>点击顶栏的 <b>🎴</b>（或按 <kbd>F</kbd>）切换经典扑克、马戏团、像素伙伴牌面，或在「自定义」里为 A–K 分别设置 emoji 与名称。牌面只改变外观，不影响点数、花色与计分，并会保存在本地。</p>
      </section>
      <section>
        <h3>小丑顺序</h3>
        <p>小丑从左到右依次触发，<b>顺序会改变结果</b>：先加倍数再乘倍数，通常比先乘再加更强。抄写员复制右侧小丑的计分效果，灵感火花复制最左侧小丑。每回合结束时的金钱效果也会触发。</p>
      </section>
      <section>
        <h3>强化牌</h3>
        <div class="enh-grid">
          ${Object.entries(ENHANCEMENTS)
            .map(([, def]) => `<span><b>${def.name}</b>${def.desc}</span>`)
            .join('')}
        </div>
      </section>
      <section>
        <h3>快捷键</h3>
        <div class="keys">
          <span><kbd>1</kbd>–<kbd>8</kbd> 选牌</span>
          <span><kbd>Enter</kbd> 出牌</span>
          <span><kbd>Backspace</kbd> 弃牌</span>
          <span><kbd>S</kbd> 切换点数 / 花色排序</span>
          <span><kbd>H</kbd> 推荐最佳牌型</span>
          <span><kbd>C</kbd> 清空选牌</span>
          <span><kbd>F</kbd> 牌面定制</span>
          <span><kbd>Esc</kbd> 取消 / 关闭</span>
        </div>
      </section>
    </div>`;
}

function renderDeckModal() {
  const game = ui.game;
  const counts = game.getDeckCounts();
  const groups = SUITS.map((suit) => {
    const cards = game.masterDeck.filter((card) => card.suit === suit).sort((a, b) => a.rank - b.rank);
    return `
      <div class="deck-suit-row">
        <span class="deck-suit-label ${SUIT_INFO[suit].color}">${SUIT_INFO[suit].symbol} ${SUIT_INFO[suit].name}</span>
        <div class="mini-cards">${cards.map(miniCardHTML).join('')}</div>
      </div>`;
  }).join('');

  return `
    <div class="modal-head">
      <div><p class="eyebrow">DECK &amp; HANDS</p><h2>牌组与牌型</h2></div>
      <button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">✕</button>
    </div>
    <div class="modal-body deck-body">
      <div class="deck-column">
        <div class="modal-subhead">
          <span>牌组 · ${game.masterDeck.length} 张</span>
          <span class="mono">抽牌 ${counts.draw} / 弃牌 ${counts.discard}</span>
        </div>
        <div class="deck-groups">${groups}</div>
      </div>
      <div class="levels-column">
        <div class="modal-subhead"><span>牌型等级</span><span>基础 筹码 × 倍数</span></div>
        <div class="levels-table">${handLevelsRowsHTML()}</div>
      </div>
    </div>`;
}

function facePreviewHTML(pack) {
  const sample = getCardFace(pack, { rank: 14 });
  if (!sample) {
    return `<span class="face-preview-card classic"><b>A</b><i>♥</i></span>`;
  }
  return `
    <span class="face-preview-card">
      <b>A</b>
      <span class="fp-emoji">${esc(sample.emoji)}</span>
      <small>${esc(sample.name)}</small>
    </span>`;
}

function faceEditorRowsHTML() {
  return RANK_FACE_ORDER.map((rank) => {
    const face = ui.customFaces[rank] ?? { emoji: '', name: '' };
    return `
      <label class="face-editor-row">
        <span class="face-rank-label">${rankLabel(rank)}</span>
        <input class="face-emoji-input" type="text" name="face-emoji-${rank}"
          value="${esc(face.emoji)}" maxlength="12" spellcheck="false" autocomplete="off"
          aria-label="${rankLabel(rank)} 的图标" />
        <input class="face-name-input" type="text" name="face-name-${rank}"
          value="${esc(face.name)}" maxlength="12" spellcheck="false" autocomplete="off"
          aria-label="${rankLabel(rank)} 的名称" />
      </label>`;
  }).join('');
}

function renderFacesModal() {
  const packs = CARD_FACE_PACKS.map((pack) =>
    pack.id === 'custom' ? getFacePack('custom', ui.customFaces) : pack,
  );
  return `
    <div class="modal-head">
      <div><p class="eyebrow">CARD FACES</p><h2>牌面定制</h2></div>
      <button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">✕</button>
    </div>
    <div class="modal-body faces-body">
      <p class="faces-intro">牌面只改变外观，不影响点数、花色与计分。所有预设角色均为本项目原创的 emoji 表现，不使用第三方游戏角色或官方图片素材。</p>
      <div class="face-pack-grid">
        ${packs
          .map(
            (pack) => `
          <button type="button" class="face-pack ${ui.facePackId === pack.id ? 'active' : ''}"
            data-action="select-face-pack" data-pack="${pack.id}">
            <span class="face-pack-sample">${facePreviewHTML(pack)}</span>
            <span class="face-pack-info">
              <b>${esc(pack.name)}</b>
              <small>${esc(pack.description)}</small>
            </span>
            ${ui.facePackId === pack.id ? '<span class="face-pack-check">✓ 使用中</span>' : ''}
          </button>`,
          )
          .join('')}
      </div>

      <div class="face-editor">
        <div class="face-editor-head">
          <div>
            <h3>自定义每个点数</h3>
            <p>图标支持 emoji 或短文字，名称最多 8 个字。保存后会立即应用为“我的牌面”。</p>
          </div>
          <div class="face-editor-actions">
            <button type="button" class="small-btn" data-action="reset-custom-faces">套用马戏团模板</button>
            <button type="button" class="small-btn primary" data-action="save-custom-faces">保存并应用</button>
          </div>
        </div>
        <div class="face-editor-grid">${faceEditorRowsHTML()}</div>
      </div>
    </div>`;
}

function renderPayoutModal(payout) {
  const game = ui.game;
  return `
    <div class="payout-card">
      <p class="eyebrow">ROUND CLEARED</p>
      <h2>目标达成！</h2>
      <p class="payout-sub">盲注结束，清点你的收益。</p>
      ${payoutLinesHTML(payout)}
      <div class="payout-balance"><span>余额</span><b>$${game.money}</b></div>
      <button type="button" class="big-btn primary" data-action="payout-continue">进入商店</button>
    </div>`;
}

function renderConfirmModal() {
  const lan = ui.mode === 'lan';
  return `
    <div class="payout-card confirm-card">
      <p class="eyebrow">${lan ? 'LEAVE ROOM' : 'SAVE &amp; LEAVE'}</p>
      <h2>${lan ? '离开联机房间？' : '返回标题？'}</h2>
      <p class="payout-sub">${
        lan
          ? '联机进度保存在房间服务器上。离开后房间码仍有效，但你需要重新加入才能继续。'
          : '当前进度会自动保存，可随时从标题界面继续。'
      }</p>
      <div class="end-actions">
        <button type="button" class="big-btn ghost" data-action="close-modal">继续游戏</button>
        <button type="button" class="big-btn primary" data-action="confirm-title">${
          lan ? '离开房间' : '保存并返回'
        }</button>
      </div>
    </div>`;
}

function renderConfirmNewRunModal() {
  return `
    <div class="payout-card confirm-card">
      <p class="eyebrow">NEW RUN</p>
      <h2>开始新游戏？</h2>
      <p class="payout-sub">当前存档会被覆盖。先继续已有进度，还是重新开始？</p>
      <label class="seed-field confirm-seed">
        <span>新牌局种子（留空则随机）</span>
        <input id="new-run-seed" type="text" maxlength="24" spellcheck="false" autocomplete="off" placeholder="例如 SHOWCASE" />
      </label>
      <div class="end-actions">
        <button type="button" class="big-btn ghost" data-action="close-modal">继续存档</button>
        <button type="button" class="big-btn primary" data-action="confirm-new-run">覆盖并开始</button>
      </div>
    </div>`;
}

function renderModal() {
  const modal = ui.modal;
  if (!modal) {
    modalLayer.classList.remove('open');
    modalLayer.innerHTML = '';
    return;
  }
  let content = '';
  let extraClass = '';
  if (modal.type === 'help') content = renderHelpModal();
  else if (modal.type === 'deck') content = renderDeckModal();
  else if (modal.type === 'faces') content = renderFacesModal();
  else if (modal.type === 'payout') {
    content = renderPayoutModal(ui.modalData?.payout);
    extraClass = 'modal-payout';
  } else if (modal.type === 'confirm-title') {
    content = renderConfirmModal();
    extraClass = 'modal-confirm';
  } else if (modal.type === 'confirm-new-run') {
    content = renderConfirmNewRunModal();
    extraClass = 'modal-confirm';
  }

  modalLayer.innerHTML = `
    <div class="modal-backdrop" data-action="close-modal"></div>
    <div class="modal ${extraClass}" role="dialog" aria-modal="true">${content}</div>`;
  modalLayer.classList.add('open');
  requestAnimationFrame(() => {
    modalLayer.querySelector('.modal button')?.focus({ preventScroll: true });
  });
}

function openModal(type, data = null) {
  if (ui.animating) return;
  ui.modal = { type };
  ui.modalData = data;
  renderModal();
}

function closeModal() {
  if (!ui.modal) return;
  ui.pendingStart = null;
  if (ui.modal.type === 'payout') {
    ui.modal = null;
    ui.modalData = null;
    ui.payout = null;
    ui.screen = screenForPhase(ui.game.phase) === 'menu' ? 'table' : screenForPhase(ui.game.phase);
    sound.shop();
    updateTopbar();
    render();
    return;
  }
  ui.modal = null;
  ui.modalData = null;
  renderModal();
}

/* ------------------------------------------------------------------ */
/*                                 render                               */
/* ------------------------------------------------------------------ */

function updateTopbar(animateMoney = false) {
  const game = ui.game;
  const anteEl = document.getElementById('ante-display');
  const blindEl = document.getElementById('blind-display');
  const moneyEl = document.getElementById('money-display');
  const modeEl = document.getElementById('mode-badge');
  if (!anteEl || !blindEl || !moneyEl) return;

  if (modeEl) {
    if (ui.mode === 'lan' && ui.room) {
      modeEl.hidden = false;
      modeEl.textContent = `联机 ${ui.room.code}`;
      modeEl.classList.toggle('offline', ui.lanStatus !== 'online');
    } else if (ui.mode === 'coop') {
      modeEl.hidden = false;
      modeEl.textContent = '本地双人';
      modeEl.classList.remove('offline');
    } else {
      modeEl.hidden = true;
      modeEl.textContent = '';
    }
  }

  if (ui.screen === 'menu') {
    anteEl.textContent = '—';
    blindEl.textContent = ui.savedRun ? '存档可继续' : '等待发牌';
    moneyEl.textContent = '—';
    lastMoney = game.money;
    return;
  }

  const info = game.getBlindInfo();
  anteEl.textContent = `${game.ante} / 8`;
  blindEl.textContent =
    ui.screen === 'shop'
      ? '商店'
      : info.boss
        ? `${info.blindName} · ${info.boss.name}`
        : info.blindName;
  moneyEl.textContent = `$${game.money}`;
  if (animateMoney && lastMoney !== null && lastMoney !== game.money) {
    moneyEl.classList.remove('bump');
    void moneyEl.offsetWidth;
    moneyEl.classList.add('bump');
    setTimeout(() => moneyEl.classList.remove('bump'), 420);
  }
  lastMoney = game.money;
}

function render() {
  updateTopbar();
  if (ui.screen === 'menu') screenEl.innerHTML = renderMenu();
  else if (ui.screen === 'select') screenEl.innerHTML = renderSelect();
  else if (ui.screen === 'table') screenEl.innerHTML = renderTable();
  else if (ui.screen === 'shop') screenEl.innerHTML = renderShop();
  else if (ui.screen === 'gameover') screenEl.innerHTML = renderGameOver();
  else if (ui.screen === 'victory') screenEl.innerHTML = renderVictory();
  renderModal();
  if (ui.screen === 'table') refreshHUD();
  syncRunSave();
}

function refreshHUD() {
  if (ui.screen !== 'table' || !ui.game.round) return;
  const preview = previewForSelection();
  const typeLabel = document.getElementById('hand-type-label');
  const metaLabel = document.getElementById('hand-meta');
  const chipsValue = document.getElementById('chips-value');
  const multValue = document.getElementById('mult-value');
  const selectionCount = document.getElementById('selection-count');
  if (typeLabel) typeLabel.textContent = preview.label;
  if (metaLabel) metaLabel.textContent = preview.meta;
  if (chipsValue) chipsValue.textContent = preview.chips;
  if (multValue) multValue.textContent = preview.mult;
  const limit = ui.targeting ? CONSUMABLES[ui.targeting.defId]?.target.max ?? MAX_SELECTED : MAX_SELECTED;
  if (selectionCount) selectionCount.textContent = `${ui.selected.size} / ${limit} 已选`;

  const game = ui.game;
  const playBtn = screenEl.querySelector('[data-action="play"]');
  const discardBtn = screenEl.querySelector('[data-action="discard"]');
  const myTurn = ui.mode !== 'lan' || ui.net?.playerIndex === game.turn;
  const canAct = game.phase === 'playing' && !ui.animating && !ui.targeting && myTurn;
  if (playBtn) {
    playBtn.disabled = !canAct || ui.selected.size === 0 || game.round.handsLeft <= 0;
  }
  if (discardBtn) {
    discardBtn.disabled = !canAct || ui.selected.size === 0 || game.currentDiscards <= 0;
  }
  const clearBtn = screenEl.querySelector('[data-action="clear-selection"]');
  if (clearBtn) clearBtn.disabled = ui.selected.size === 0;
  const recommendBtn = screenEl.querySelector('[data-action="recommend-hand"]');
  if (recommendBtn) recommendBtn.disabled = Boolean(ui.targeting) || !myTurn;
}

function refreshSelection() {
  for (const el of screenEl.querySelectorAll('.playing-card[data-id]')) {
    const selected = ui.selected.has(el.dataset.id);
    el.classList.toggle('selected', selected);
    el.setAttribute('aria-pressed', String(selected));
  }
  const host = document.getElementById('target-bar-host');
  if (host) host.innerHTML = targetBarHTML();
  for (const el of screenEl.querySelectorAll('.consumable-card[data-index]')) {
    el.classList.toggle('active', ui.targeting?.index === Number(el.dataset.index));
  }
  refreshHUD();
}

/* ------------------------------------------------------------------ */
/*                                toasts                                */
/* ------------------------------------------------------------------ */

function toast(message, type = 'info') {
  if (!message) return;
  while (toastLayer.children.length >= 4) toastLayer.firstElementChild?.remove();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  toastLayer.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 260);
  }, 2500);
}

function shakeButton(action) {
  const button = screenEl.querySelector(`[data-action="${action}"]`);
  if (!button) return;
  button.classList.remove('denied');
  void button.offsetWidth;
  button.classList.add('denied');
  setTimeout(() => button.classList.remove('denied'), 380);
}

/* ------------------------------------------------------------------ */
/*                              scoring fx                              */
/* ------------------------------------------------------------------ */

function flashSource(source) {
  if (!source) return;
  let el = null;
  if (source.card) el = screenEl.querySelector(`[data-id="${source.card.id}"]`);
  else if (source.joker) el = screenEl.querySelector(`[data-joker-uid="${source.joker.uid}"]`);
  if (!el) return;
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 280);
}

function addFeedLine(feed, event, index) {
  const line = document.createElement('div');
  const sourceName = event.source?.card
    ? cardName(event.source.card)
    : event.source?.name ?? '';
  line.className = `feed-line ${event.stat ? `stat-${event.stat}` : ''}`;
  line.innerHTML = `${sourceName ? `<span class="feed-source">${esc(sourceName)}</span>` : ''}<span class="feed-text">${esc(event.text)}</span>`;
  feed.appendChild(line);
  requestAnimationFrame(() => line.classList.add('show'));
  while (feed.children.length > 4) feed.firstElementChild?.remove();
  if (index % 2 === 0) sound.tick(index);
}

function popValue(el, value) {
  if (!el) return;
  el.textContent = value;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}

async function animateScoring(result) {
  const base = result.events.find((event) => event.kind === 'base') ?? result.events[0];
  const stage = document.createElement('div');
  stage.className = 'score-stage';
  stage.innerHTML = `
    <div class="score-stage-head">
      <span>${esc(result.handName)}</span>
      <small>Lv.${result.level}</small>
    </div>
    <div class="score-stage-equation">
      <div class="stage-stat chips"><span data-stage-chips>${fmt(base.chips)}</span><small>筹码</small></div>
      <div class="stage-times">×</div>
      <div class="stage-stat mult"><span data-stage-mult>${multFmt(base.mult)}</span><small>倍数</small></div>
    </div>
    <div class="score-feed" data-feed></div>
    <div class="score-stage-total"><span data-total>0</span><small>分</small></div>`;
  scoreLayer.appendChild(stage);

  const chipsEl = stage.querySelector('[data-stage-chips]');
  const multEl = stage.querySelector('[data-stage-mult]');
  const feed = stage.querySelector('[data-feed]');
  const totalEl = stage.querySelector('[data-total]');
  const events = result.events.filter((event) => event.kind !== 'final');
  const perEvent = REDUCED_MOTION
    ? 18
    : Math.max(38, Math.min(120, Math.round(1900 / Math.max(1, events.length))));

  await sleep(REDUCED_MOTION ? 40 : 180);

  for (let index = 1; index < events.length; index += 1) {
    const event = events[index];
    if (event.chips != null) popValue(chipsEl, fmt(event.chips));
    if (event.mult != null) popValue(multEl, multFmt(event.mult));
    addFeedLine(feed, event, index);
    if (event.stat === 'xmult') {
      stage.classList.remove('x-flash');
      void stage.offsetWidth;
      stage.classList.add('x-flash');
      sound.mult();
    } else if (event.stat === 'money') {
      sound.money();
      document.getElementById('money-display')?.classList.add('flash');
    } else if (event.kind === 'destroy') {
      sound.error();
    }
    flashSource(event.source);
    await sleep(perEvent);
  }

  totalEl.textContent = fmt(result.score);
  stage.classList.add('final');
  sound.chord([440, 660, 880, 1100], 0.3, 0.035);
  await sleep(REDUCED_MOTION ? 160 : 620);

  stage.classList.add('leaving');
  await sleep(REDUCED_MOTION ? 0 : 240);
  stage.remove();
}

/* ------------------------------------------------------------------ */
/*                               actions                               */
/* ------------------------------------------------------------------ */

function startNewRun(seed, { skipMenu = false, coop = false, names = null } = {}) {
  clearRun();
  ui.mode = coop ? 'coop' : 'solo';
  ui.room = null;
  ui.lanStrikeArmed = false;
  ui.game = new Game({
    seed,
    coop,
    playerNames: names ? [names.one, names.two] : [],
  });
  ui.seed = seed;
  ui.selected.clear();
  ui.targeting = null;
  ui.animating = false;
  ui.modal = null;
  ui.modalData = null;
  ui.payout = null;
  ui.recorded = false;
  scoreLayer.innerHTML = '';
  modalLayer.classList.remove('open');
  modalLayer.innerHTML = '';
  if (skipMenu) {
    ui.game.start();
    ui.screen = 'select';
  } else {
    ui.screen = 'menu';
  }
  sound.ensure();
  updateTopbar();
  render();
}

function handleStart(seedOverride = null) {
  const input = document.getElementById('solo-seed') || document.getElementById('seed-input');
  const seed = seedOverride
    ? seedOverride
    : input
      ? (input.value || '').trim() || ui.seed || randomSeed()
      : randomSeed();
  closeLanClient();
  clearRun();
  ui.mode = 'solo';
  ui.room = null;
  ui.game = new Game({ seed });
  ui.seed = seed;
  ui.selected.clear();
  ui.targeting = null;
  ui.animating = false;
  ui.recorded = false;
  ui.payout = null;
  ui.modal = null;
  ui.modalData = null;
  scoreLayer.innerHTML = '';
  modalLayer.classList.remove('open');
  modalLayer.innerHTML = '';
  ui.game.start();
  ui.screen = 'select';
  sound.ensure();
  sound.click();
  updateTopbar();
  render();
}

function requestStart() {
  ui.pendingStart = null;
  if (ui.savedRun) {
    openModal('confirm-new-run');
    return;
  }
  handleStart();
}

function continueRun() {
  if (!ui.savedRun) {
    toast('没有可继续的存档', 'warn');
    return;
  }
  try {
    const decoded = decodeRunPayload(ui.savedRun);
    const game = decoded.game;
    closeLanClient();
    ui.mode = game.coop ? 'coop' : 'solo';
    ui.room = null;
    ui.lanStrikeArmed = false;
    if (game.coop && game.players) {
      ui.names = { one: game.players[0].name, two: game.players[1].name };
      saveNames(ui.names.one, ui.names.two);
    }
    ui.game = game;
    ui.savedRun = decoded.payload;
    ui.seed = decoded.payload.meta?.seed ?? game.seedInput;
    ui.screen = game.phase === 'shop' ? 'shop' : game.phase === 'select' ? 'select' : 'table';
    ui.selected.clear();
    ui.targeting = null;
    ui.animating = false;
    ui.modal = null;
    ui.modalData = null;
    ui.payout = null;
    ui.recorded = false;
    scoreLayer.innerHTML = '';
    modalLayer.classList.remove('open');
    modalLayer.innerHTML = '';
    lastMoney = null;
    sound.ensure();
    if (game.phase === 'shop') sound.shop();
    else sound.click();
    updateTopbar();
    render();
    toast(`已继续：底注 ${game.ante} · ${decoded.payload.meta?.blind ?? '进行中'}`, 'good');
  } catch (error) {
    console.error(error);
    clearRun();
    ui.modal = null;
    ui.modalData = null;
    render();
    toast('存档损坏，已清除', 'warn');
  }
}

function screenForPhase(phase) {
  if (phase === 'shop') return 'shop';
  if (phase === 'select') return 'select';
  if (phase === 'gameover') return 'gameover';
  if (phase === 'victory') return 'victory';
  if (phase === 'playing') return 'table';
  return 'menu';
}

function startCoopFromMenu() {
  const one = (document.getElementById('coop-name-1')?.value || '').trim() || '玩家 1';
  const two = (document.getElementById('coop-name-2')?.value || '').trim() || '玩家 2';
  const seed =
    (document.getElementById('coop-seed')?.value || '').trim() || ui.seed || randomSeed();
  ui.names = { one: one.slice(0, 16), two: two.slice(0, 16) };
  saveNames(ui.names.one, ui.names.two);
  ui.lanError = '';
  if (ui.savedRun) {
    ui.pendingStart = { mode: 'coop', seed, names: { ...ui.names } };
    openModal('confirm-new-run');
    return;
  }
  startNewRun(seed, { skipMenu: true, coop: true, names: ui.names });
  sound.click();
  toast('双人合作：轮流出手，攒满默契后释放 ×2 合击', 'good');
}

function closeLanClient() {
  if (ui.net) ui.net.close();
  ui.net = null;
  ui.lanStatus = 'offline';
  ui.lanPending = false;
}

function wireLanClient(net) {
  net.onState = (state) => {
    ui.lanStatus = 'online';
    applyLanState(state, { renderNow: !ui.animating });
  };
  net.onAction = (event) => {
    ui.lanActionChain = (ui.lanActionChain ?? Promise.resolve())
      .then(() => handleLanAction(event))
      .catch((error) => {
        console.error(error);
        ui.lanPending = false;
        ui.animating = false;
      });
  };
  net.onStatus = (status) => {
    ui.lanStatus = status;
    updateTopbar();
    if (!ui.animating && ui.screen !== 'menu') render();
  };
}

function rememberLanSession(net, name) {
  ui.lanSession = {
    code: net.code,
    token: net.token,
    playerIndex: net.playerIndex,
    name,
  };
  saveLanSession(ui.lanSession);
}

function updateRoomUrl(code) {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    window.history.replaceState(null, '', url);
  } catch {
    /* ignore */
  }
}

async function createLanRoom() {
  if (ui.menuBusy) return;
  const name = (document.getElementById('lan-name')?.value || '').trim() || '玩家 1';
  const seed =
    (document.getElementById('lan-seed')?.value || '').trim() || ui.seed || randomSeed();
  ui.menuBusy = true;
  ui.lanError = '';
  render();
  try {
    const net = new LanClient();
    const result = await net.create(name.slice(0, 16), seed);
    if (!result.ok) {
      ui.lanError = result.reason;
      return;
    }
    closeLanClient();
    ui.net = net;
    ui.mode = 'lan';
    ui.room = null;
    ui.roomCode = net.code;
    ui.lanStatus = 'connecting';
    ui.names.one = name.slice(0, 16);
    saveNames(ui.names.one, ui.names.two);
    rememberLanSession(net, name);
    updateRoomUrl(net.code);
    wireLanClient(net);
    applyLanState(result.state, { renderNow: true, screen: 'select' });
    net.connect();
    sound.ensure();
    sound.click();
    toast(`房间已创建：${net.code} · 把房间码或邀请链接发给朋友`, 'good');
  } catch (error) {
    console.error(error);
    ui.lanError = '连接服务器失败，请确认 npm start 仍在运行';
  } finally {
    ui.menuBusy = false;
    if (ui.screen === 'menu') render();
  }
}

async function joinLanRoom() {
  if (ui.menuBusy) return;
  const name = (document.getElementById('lan-name')?.value || '').trim() || '玩家 2';
  const code = (document.getElementById('lan-code')?.value || '').trim().toUpperCase();
  ui.menuBusy = true;
  ui.lanError = '';
  render();
  try {
    const net = new LanClient();
    const result = await net.join(code, name.slice(0, 16));
    if (!result.ok) {
      ui.lanError = result.reason;
      return;
    }
    closeLanClient();
    ui.net = net;
    ui.mode = 'lan';
    ui.room = null;
    ui.roomCode = net.code;
    ui.lanStatus = 'connecting';
    ui.names.two = name.slice(0, 16);
    saveNames(ui.names.one, ui.names.two);
    rememberLanSession(net, name);
    updateRoomUrl(net.code);
    wireLanClient(net);
    applyLanState(result.state, {
      renderNow: true,
      screen: screenForPhase(result.state.snapshot.phase),
    });
    net.connect();
    sound.ensure();
    sound.click();
    toast(`已加入房间 ${net.code}`, 'good');
  } catch (error) {
    console.error(error);
    ui.lanError = '连接服务器失败，请确认房主已启动 npm start';
  } finally {
    ui.menuBusy = false;
    if (ui.screen === 'menu') render();
  }
}

async function resumeLanRoom() {
  if (ui.menuBusy || !ui.lanSession) return;
  ui.menuBusy = true;
  ui.lanError = '';
  render();
  try {
    const net = new LanClient();
    const result = await net.resume(ui.lanSession.code, ui.lanSession.token);
    if (!result.ok) {
      ui.lanSession = null;
      saveLanSession(null);
      ui.lanError = result.reason;
      return;
    }
    closeLanClient();
    ui.net = net;
    ui.mode = 'lan';
    ui.room = null;
    ui.roomCode = net.code;
    ui.lanStatus = 'connecting';
    wireLanClient(net);
    applyLanState(result.state, {
      renderNow: true,
      screen: screenForPhase(result.state.snapshot.phase),
    });
    net.connect();
    toast(`已回到房间 ${net.code}`, 'good');
  } catch (error) {
    console.error(error);
    ui.lanError = '无法恢复房间，服务器可能已重启';
  } finally {
    ui.menuBusy = false;
    if (ui.screen === 'menu') render();
  }
}

function leaveLanRoom() {
  closeLanClient();
  ui.room = null;
  ui.mode = 'solo';
  ui.lanStrikeArmed = false;
  ui.lanPending = false;
  ui.lanActionChain = Promise.resolve();
  ui.screen = 'menu';
  ui.menuMode = 'lan';
  ui.selected.clear();
  ui.targeting = null;
  ui.animating = false;
  ui.modal = null;
  ui.modalData = null;
  ui.payout = null;
  ui.pendingStart = null;
  ui.game = new Game({ seed: randomSeed() });
  scoreLayer.innerHTML = '';
  modalLayer.classList.remove('open');
  modalLayer.innerHTML = '';
  updateRoomUrl('');
  updateTopbar();
  render();
  toast('已离开房间；房间码仍保留，可从联机页恢复', 'info');
}

function shareBaseUrl() {
  return lanShareAddress() || `${window.location.origin}${window.location.pathname}`;
}

async function copyInviteLink() {
  if (!ui.room?.code) return;
  const url = new URL(shareBaseUrl());
  url.searchParams.set('room', ui.room.code);
  const link = url.toString();
  try {
    await navigator.clipboard.writeText(link);
    toast('邀请链接已复制，发给朋友即可', 'good');
  } catch {
    window.prompt('复制这个邀请链接：', link);
  }
}

function toggleTeamStrike() {
  const game = ui.game;
  if (!game.coop) return;
  if (!lanMyTurn()) {
    toast(`轮到你时才能释放合击`, 'warn');
    return;
  }
  if (ui.mode === 'lan') {
    if (!game.canTeamStrike()) {
      toast('默契值还没攒满（需要 3 点）', 'warn');
      sound.error();
      return;
    }
    ui.lanStrikeArmed = !ui.lanStrikeArmed;
    sound.select();
    render();
    return;
  }
  const result = game.armTeamStrike();
  if (!result.ok) {
    toast(result.reason, 'warn');
    sound.error();
    return;
  }
  sound.select();
  render();
  toast(result.armed ? '合击就绪：下一手得分 ×2' : '已取消合击', result.armed ? 'good' : 'info');
}

function applyLanState(state, { renderNow = true, screen = null } = {}) {
  if (!state?.snapshot) return;
  if (ui.room && Number(state.version) < Number(ui.room.version)) return;
  const sameVersion = ui.room && Number(state.version) === Number(ui.room.version);
  ui.room = {
    code: state.code,
    version: state.version,
    names: state.names,
    online: state.online,
    joined: Boolean(state.joined),
    seed: state.seed,
  };
  if (ui.net) ui.net.state = state;
  ui.roomCode = state.code;

  if (sameVersion && ui.game?.coop && ui.game.snapshot && !screen) {
    updateTopbar();
    if (renderNow && !ui.animating) render();
    return;
  }

  const previousTurn = ui.game?.turn;
  const previousSelected = ui.selected;
  const game = Game.fromSnapshot(state.snapshot);
  ui.game = game;
  ui.seed = state.seed ?? game.seedInput;
  ui.lanPending = false;
  ui.screen = screen ?? screenForPhase(game.phase);
  if (ui.modal?.type === 'payout' && game.phase !== 'shop') {
    ui.modal = null;
    ui.modalData = null;
    ui.payout = null;
  }

  const handIds = new Set(game.round ? game.currentHand.map((card) => card.id) : []);
  ui.selected = new Set([...previousSelected].filter((id) => handIds.has(id)));
  if (game.phase !== 'playing' || previousTurn !== game.turn) {
    ui.targeting = null;
    if (game.phase !== 'playing') ui.selected.clear();
  }
  if (!game.canTeamStrike()) ui.lanStrikeArmed = false;

  updateTopbar();
  if (renderNow && !ui.animating) render();
}

async function handleLanAction(event) {
  if (!event?.state) return;
  if (ui.mode !== 'lan' || !ui.net) return;
  if (event.state.code !== ui.net.code) return;
  ui.lanPending = false;
  const mine = ui.net?.playerIndex === event.actor;

  if (event.action === 'play' && event.result) {
    ui.lanStrikeArmed = false;
    const ids = (event.result.playedCards ?? []).map((card) => card.id);
    sound.play();
    for (const id of ids) {
      screenEl.querySelector(`[data-id="${id}"]`)?.classList.add('is-scoring');
    }
    ui.animating = true;
    refreshHUD();
    try {
      await animateScoring(event.result);
    } catch (error) {
      console.error(error);
      scoreLayer.innerHTML = '';
    }
    ui.animating = false;
    ui.selected.clear();
    ui.targeting = null;
    if (ui.mode !== 'lan' || !ui.net) return;
    applyLanState(event.state, { renderNow: false });
    const game = ui.game;
    if (event.outcome?.payout) game.lastPayout = event.outcome.payout;
    updateTopbar(true);

    if (event.outcome?.payout && game.phase === 'shop') {
      ui.screen = 'table';
      render();
      openModal('payout', { payout: event.outcome.payout });
      ui.payout = event.outcome.payout;
      sound.shop();
      return;
    }
    if (game.phase === 'gameover') {
      ui.screen = 'gameover';
      render();
      sound.lose();
      return;
    }
    if (game.phase === 'victory') {
      ui.screen = 'victory';
      render();
      sound.win();
      return;
    }
    ui.screen = screenForPhase(game.phase);
    render();
    for (const item of event.result.events) {
      if (item.kind === 'destroy') toast(item.text, 'warn');
      if (item.kind === 'notice' && item.text.includes('得分 0')) toast(item.text, 'warn');
    }
    if (event.message) toast(event.message, mine ? 'good' : 'info');
    return;
  }

  if (ui.mode !== 'lan' || !ui.net) return;
  applyLanState(event.state, { renderNow: true });
  if (event.action === 'begin-blind') sound.shuffle();
  if (event.action === 'discard') sound.shuffle();
  if (event.action === 'use-consumable') sound.buy();
  if (event.action === 'buy' || event.action === 'reroll') sound.buy();
  if (event.action === 'sell-joker' || event.action === 'sell-consumable') sound.money();
  if (event.action === 'next-blind' || event.action === 'endless') sound.click();
  if (event.message && event.action !== 'move-joker') {
    toast(event.message, mine ? 'good' : 'info');
  }
  if (event.action === 'restart') {
    ui.selected.clear();
    ui.targeting = null;
    ui.screen = 'select';
    ui.lanStrikeArmed = false;
    render();
  }
}

function returnToTitle() {
  saveRun();
  ui.screen = 'menu';
  ui.selected.clear();
  ui.targeting = null;
  ui.modal = null;
  ui.modalData = null;
  scoreLayer.innerHTML = '';
  modalLayer.classList.remove('open');
  modalLayer.innerHTML = '';
  screenEl.scrollTop = 0;
  updateTopbar();
  render();
  sound.click();
}

function handleCard(cardId) {
  if (ui.animating || ui.modal) return;
  if (ui.screen !== 'table' || !ui.game.round) return;
  if (ui.mode === 'lan' && !lanMyTurn()) {
    toast(`等待「${ui.game.players[ui.game.turn].name}」出牌`, 'warn');
    return;
  }
  const game = ui.game;
  const card = game.currentHand.find((item) => item.id === cardId);
  if (!card) return;
  const limit = ui.targeting ? CONSUMABLES[ui.targeting.defId]?.target.max ?? MAX_SELECTED : MAX_SELECTED;

  if (ui.selected.has(cardId)) {
    ui.selected.delete(cardId);
    sound.deselect();
  } else if (ui.selected.size >= limit) {
    toast(`最多选择 ${limit} 张牌`);
    sound.error();
    return;
  } else {
    ui.selected.add(cardId);
    sound.select();
  }
  refreshSelection();
}

function lanMyTurn() {
  return ui.mode !== 'lan' || Boolean(ui.net && ui.net.playerIndex === ui.game.turn);
}

function isLanHost() {
  return ui.mode !== 'lan' || ui.net?.playerIndex === 0;
}

async function lanSend(action) {
  if (ui.mode !== 'lan' || !ui.net) return false;
  if (ui.lanPending) return false;
  ui.lanPending = true;
  try {
    const response = await ui.net.send(action);
    if (!response.ok) {
      ui.lanPending = false;
      toast(response.reason ?? '操作没有成功', 'warn');
      sound.error();
      return false;
    }
    return true;
  } catch (error) {
    ui.lanPending = false;
    console.error(error);
    toast('网络连接中断，正在尝试重连', 'warn');
    return false;
  }
}

async function handlePlay() {
  if (ui.animating || ui.lanPending) return;
  if (ui.targeting) {
    toast('请先使用或取消当前塔罗牌');
    return;
  }
  const game = ui.game;
  if (ui.screen !== 'table' || game.phase !== 'playing' || !game.round) return;
  if (!lanMyTurn()) {
    toast(`还没轮到你，现在是「${game.players[game.turn].name}」的行动`, 'warn');
    return;
  }
  const ids = game.currentHand.filter((card) => ui.selected.has(card.id)).map((card) => card.id);
  if (!ids.length) {
    toast('至少选择 1 张牌');
    shakeButton('play');
    sound.error();
    return;
  }

  if (ui.mode === 'lan') {
    await lanSend({ type: 'play', ids, strike: ui.lanStrikeArmed });
    return;
  }

  const outcome = game.playHand(ids, {
    strike: game.coop && (ui.mode === 'lan' ? ui.lanStrikeArmed : game.strikeArmed),
  });
  if (!outcome.ok) {
    toast(outcome.reason, 'warn');
    shakeButton('play');
    sound.error();
    return;
  }

  // Save immediately after the engine resolves the hand, so refreshing during
  // the scoring animation cannot replay or lose the played hand.
  saveRun();
  sound.play();
  for (const id of ids) {
    screenEl.querySelector(`[data-id="${id}"]`)?.classList.add('is-scoring');
  }
  ui.animating = true;
  refreshHUD();
  try {
    await animateScoring(outcome.result);
  } catch (error) {
    console.error(error);
    scoreLayer.innerHTML = '';
  }
  ui.animating = false;
  ui.selected.clear();
  ui.targeting = null;
  updateTopbar(true);

  if (outcome.payout && game.phase === 'shop') {
    ui.screen = 'table';
    render();
    openModal('payout', { payout: outcome.payout });
    ui.payout = outcome.payout;
    sound.shop();
    return;
  }
  if (game.phase === 'gameover') {
    ui.screen = 'gameover';
    updateTopbar();
    render();
    sound.lose();
    return;
  }
  if (game.phase === 'victory') {
    ui.screen = 'victory';
    updateTopbar();
    render();
    sound.win();
    return;
  }

  ui.screen = 'table';
  render();
  for (const event of outcome.result.events) {
    if (event.kind === 'destroy') toast(event.text, 'warn');
    if (event.kind === 'notice' && event.text.includes('得分 0')) toast(event.text, 'warn');
  }
  if (ui.mode === 'coop') {
    toast(`轮到 ${game.players[game.turn].name} 出手`, 'info');
  }
}

async function handleDiscard() {
  if (ui.animating || ui.lanPending || ui.targeting) return;
  const game = ui.game;
  if (ui.screen !== 'table' || game.phase !== 'playing' || !game.round) return;
  if (!lanMyTurn()) {
    toast(`还没轮到你，现在是「${game.players[game.turn].name}」的行动`, 'warn');
    return;
  }
  const ids = game.currentHand.filter((card) => ui.selected.has(card.id)).map((card) => card.id);
  if (!ids.length) {
    toast('至少选择 1 张牌');
    shakeButton('discard');
    sound.error();
    return;
  }

  if (ui.mode === 'lan') {
    await lanSend({ type: 'discard', ids });
    return;
  }

  const outcome = game.discard(ids);
  if (!outcome.ok) {
    toast(outcome.reason, 'warn');
    shakeButton('discard');
    sound.error();
    return;
  }
  saveRun();
  sound.shuffle();
  ui.animating = true;
  for (const id of ids) {
    screenEl.querySelector(`[data-id="${id}"]`)?.classList.add('is-discarding');
  }
  refreshHUD();
  await sleep(REDUCED_MOTION ? 40 : 260);
  ui.animating = false;
  ui.selected.clear();
  updateTopbar();
  render();
}

async function handleConsumable(index) {
  if (ui.animating || ui.lanPending || ui.modal) return;
  const game = ui.game;
  if (ui.screen !== 'table' || game.phase !== 'playing') {
    toast('消耗品只能在盲注回合内使用');
    return;
  }
  if (!lanMyTurn()) {
    toast(`还没轮到你，现在是「${game.players[game.turn].name}」的行动`, 'warn');
    return;
  }
  const item = game.consumables[index];
  if (!item) return;
  const def = CONSUMABLES[item.defId];
  if (!def) return;

  if (ui.targeting && (!def.target || ui.targeting.index !== index)) {
    toast('请先完成或取消当前塔罗牌');
    return;
  }

  if (def.target) {
    if (ui.targeting?.index === index) {
      ui.targeting = null;
      ui.selected.clear();
      sound.deselect();
    } else {
      ui.targeting = { index, defId: item.defId };
      ui.selected.clear();
      sound.select();
      toast(`选择 ${def.target.min}–${def.target.max} 张牌来使用「${def.name}」`);
    }
    refreshSelection();
    return;
  }

  if (ui.mode === 'lan') {
    await lanSend({ type: 'use-consumable', index, targetIds: [] });
    return;
  }

  const result = game.useConsumable(index, []);
  if (!result.ok) {
    toast(result.reason, 'warn');
    sound.error();
    return;
  }
  toast(result.message, 'good');
  sound.buy();
  updateTopbar();
  render();
}

async function confirmTarget() {
  if (!ui.targeting) return;
  const game = ui.game;
  const ids = [...ui.selected];
  if (ui.mode === 'lan') {
    const ok = await lanSend({
      type: 'use-consumable',
      index: ui.targeting.index,
      targetIds: ids,
    });
    if (ok) {
      ui.targeting = null;
      ui.selected.clear();
      render();
    }
    return;
  }
  const result = game.useConsumable(ui.targeting.index, ids);
  if (!result.ok) {
    toast(result.reason, 'warn');
    sound.error();
    return;
  }
  ui.targeting = null;
  ui.selected.clear();
  toast(result.message, 'good');
  sound.buy();
  updateTopbar();
  render();
}

function cancelTarget() {
  if (!ui.targeting) return;
  ui.targeting = null;
  ui.selected.clear();
  sound.deselect();
  refreshSelection();
}

function sortHand() {
  if (ui.animating || ui.screen !== 'table' || !ui.game.round) return;
  ui.sortMode = ui.sortMode === 'rank' ? 'suit' : 'rank';
  if (ui.mode !== 'lan') {
    ui.game.currentHand =
      ui.sortMode === 'rank'
        ? sortByRank(ui.game.currentHand)
        : sortBySuit(ui.game.currentHand);
  }
  saveSortPref();
  sound.shuffle();
  render();
  toast(`手牌已按${ui.sortMode === 'rank' ? '点数' : '花色'}排序，发牌后会自动保持`);
}

function setSortMode(mode) {
  if (ui.animating || ui.screen !== 'table' || !ui.game.round) return;
  ui.sortMode = mode === 'suit' ? 'suit' : 'rank';
  if (ui.mode !== 'lan') {
    ui.game.currentHand =
      ui.sortMode === 'rank'
        ? sortByRank(ui.game.currentHand)
        : sortBySuit(ui.game.currentHand);
  }
  saveSortPref();
  sound.shuffle();
  render();
  toast(`手牌已按${ui.sortMode === 'rank' ? '点数' : '花色'}排序，发牌后会自动保持`);
}

function clearSelection() {
  if (!ui.selected.size) return;
  ui.selected.clear();
  sound.deselect();
  refreshSelection();
}

function selectFacePack(packId) {
  if (!CARD_FACE_PACK_IDS.includes(packId)) return;
  ui.facePackId = packId;
  saveFaceSettings();
  sound.select();
  render();
  const pack = getFacePack(packId, ui.customFaces);
  toast(`牌面已切换为「${pack.name}」`, 'good');
}

function readCustomFaceInputs() {
  const faces = {};
  for (const rank of RANK_FACE_ORDER) {
    const emoji = document.querySelector(`[name="face-emoji-${rank}"]`)?.value ?? '';
    const name = document.querySelector(`[name="face-name-${rank}"]`)?.value ?? '';
    faces[rank] = { emoji, name };
  }
  return faces;
}

function saveCustomFaces() {
  ui.customFaces = normalizeCustomFaces(readCustomFaceInputs());
  ui.facePackId = 'custom';
  saveFaceSettings();
  sound.buy();
  render();
  toast('自定义牌面已保存并应用', 'good');
}

function resetCustomFaces() {
  ui.customFaces = createCustomFaces(CIRCUS_FACES);
  saveFaceSettings();
  sound.shuffle();
  render();
  toast('已套用「马戏团」模板到自定义牌面', 'good');
}

function popcount(value) {
  let count = 0;
  let n = value;
  while (n) {
    n &= n - 1;
    count += 1;
  }
  return count;
}

function findRecommendedHand() {
  const game = ui.game;
  if (!game.round) return null;
  const hand = game.currentHand;
  if (!hand.length) return null;
  const boss = game.round.bossId;
  let best = null;

  for (let mask = 1; mask < 1 << hand.length; mask += 1) {
    const count = popcount(mask);
    if (count > MAX_SELECTED) continue;
    if (boss === 'medium' && count !== 5) continue;
    const cards = hand.filter((_, index) => mask & (1 << index));
    const type = game.evaluateCurrentHand(cards);
    if (boss === 'watcher' && game.round.playedTypes.includes(type.id)) continue;
    if (boss === 'sophist' && game.round.mouthType && game.round.mouthType !== type.id) continue;
    const estimate = estimateHand(cards);
    if (!best || estimate.score > best.score) best = { ...estimate, cards };
  }
  return best;
}

function recommendHand() {
  if (ui.animating) return;
  if (ui.targeting) {
    toast('请先使用或取消当前塔罗牌');
    return;
  }
  const best = findRecommendedHand();
  if (!best) {
    toast('当前没有可推荐的牌型', 'warn');
    sound.error();
    return;
  }
  ui.selected = new Set(best.cards.map((card) => card.id));
  refreshSelection();
  sound.select();
  toast(`推荐：${best.type.name} · 基础 ${fmt(best.chips)} × ${multFmt(best.mult)}`, 'good');
}

function handleBuy(index) {
  if (ui.animating || ui.lanPending) return;
  if (ui.mode === 'lan') {
    lanSend({ type: 'buy', index });
    return;
  }
  const result = ui.game.buyShopItem(index);
  if (!result.ok) {
    toast(result.reason, 'warn');
    sound.error();
    return;
  }
  const def =
    result.item.kind === 'openingClown'
      ? JOKERS[result.item.defId]
      : CONSUMABLES[result.item.defId];
  toast(`已购买「${def.name}」`, 'good');
  sound.buy();
  updateTopbar(true);
  render();
}

function handleReroll() {
  if (ui.lanPending) return;
  if (ui.mode === 'lan') {
    lanSend({ type: 'reroll' });
    return;
  }
  const game = ui.game;
  const result = game.rerollShop();
  if (!result.ok) {
    toast(result.reason, 'warn');
    sound.error();
    return;
  }
  sound.shuffle();
  toast(`重掷花费 $${result.cost}`, 'info');
  updateTopbar(true);
  render();
}

function handleSellJoker(uid) {
  if (ui.lanPending) return;
  if (ui.mode === 'lan') {
    lanSend({ type: 'sell-joker', uid });
    return;
  }
  const result = ui.game.sellJoker(uid);
  if (!result.ok) {
    toast(result.reason, 'warn');
    sound.error();
    return;
  }
  const def = JOKERS[result.joker.defId];
  toast(`卖出「${def.name}」，获得 $${result.refund}`, 'good');
  sound.money();
  updateTopbar(true);
  render();
}

function handleMoveJoker(uid, dir) {
  if (ui.animating || ui.lanPending) return;
  if (ui.mode === 'lan') {
    lanSend({ type: 'move-joker', uid, delta: Number(dir) });
    return;
  }
  const result = ui.game.moveJoker(uid, Number(dir));
  if (!result.ok) {
    toast(result.reason);
    sound.error();
    return;
  }
  sound.click();
  render();
}

function handleSellConsumable(uid) {
  if (ui.lanPending) return;
  if (ui.mode === 'lan') {
    lanSend({ type: 'sell-consumable', uid });
    return;
  }
  const result = ui.game.sellConsumable(uid);
  if (!result.ok) {
    toast(result.reason, 'warn');
    sound.error();
    return;
  }
  const def = CONSUMABLES[result.item.defId];
  toast(`卖出「${def.name}」，获得 $${result.refund}`, 'good');
  sound.money();
  updateTopbar(true);
  render();
}

function handleNextBlind() {
  if (ui.lanPending) return;
  if (ui.mode === 'lan') {
    if (!isLanHost()) {
      toast('只有房主可以前往下一关', 'warn');
      return;
    }
    lanSend({ type: 'next-blind' });
    return;
  }
  const result = ui.game.nextBlind();
  if (!result.ok) {
    toast(result.reason, 'warn');
    sound.error();
    return;
  }
  ui.screen = 'select';
  ui.selected.clear();
  ui.targeting = null;
  sound.click();
  updateTopbar();
  render();
}

/* ------------------------------------------------------------------ */
/*                                events                               */
/* ------------------------------------------------------------------ */

function handleAction(action, element) {
  switch (action) {
    case 'start':
    case 'start-solo':
      requestStart();
      break;
    case 'start-coop':
      startCoopFromMenu();
      break;
    case 'menu-mode':
      ui.menuMode = ['solo', 'coop', 'lan'].includes(element.dataset.mode)
        ? element.dataset.mode
        : 'solo';
      ui.lanError = '';
      render();
      break;
    case 'create-room':
      createLanRoom();
      break;
    case 'join-room':
      joinLanRoom();
      break;
    case 'resume-room':
      resumeLanRoom();
      break;
    case 'copy-invite':
      copyInviteLink();
      break;
    case 'leave-lan':
      leaveLanRoom();
      break;
    case 'arm-strike':
      toggleTeamStrike();
      break;
    case 'continue-run':
      continueRun();
      break;
    case 'begin-blind': {
      if (ui.lanPending) return;
      if (ui.mode === 'lan') {
        lanSend({ type: 'begin-blind' });
        return;
      }
      const result = ui.game.beginBlind();
      if (!result.ok) {
        toast(result.reason, 'warn');
        return;
      }
      ui.screen = 'table';
      ui.selected.clear();
      ui.targeting = null;
      sound.shuffle();
      updateTopbar();
      render();
      if (ui.game.coop) {
        toast(`${ui.game.players[0].name} 先手 · 交替打出不同牌型可攒默契`, 'info');
      }
      break;
    }
    case 'card':
      handleCard(element.dataset.id);
      break;
    case 'play':
      handlePlay();
      break;
    case 'discard':
      handleDiscard();
      break;
    case 'sort-hand':
      sortHand();
      break;
    case 'sort-rank':
      setSortMode('rank');
      break;
    case 'sort-suit':
      setSortMode('suit');
      break;
    case 'recommend-hand':
      recommendHand();
      break;
    case 'clear-selection':
      clearSelection();
      break;
    case 'select-face-pack':
      selectFacePack(element.dataset.pack);
      break;
    case 'save-custom-faces':
      saveCustomFaces();
      break;
    case 'reset-custom-faces':
      resetCustomFaces();
      break;
    case 'open-faces':
      openModal('faces');
      break;
    case 'use-consumable':
      handleConsumable(Number(element.dataset.index));
      break;
    case 'confirm-target':
      confirmTarget();
      break;
    case 'cancel-target':
      cancelTarget();
      break;
    case 'buy':
      handleBuy(Number(element.dataset.index));
      break;
    case 'reroll-shop':
      handleReroll();
      break;
    case 'sell-joker':
      handleSellJoker(element.dataset.uid);
      break;
    case 'move-joker':
      handleMoveJoker(element.dataset.uid, element.dataset.dir);
      break;
    case 'sell-consumable':
      handleSellConsumable(element.dataset.uid);
      break;
    case 'next-blind':
      handleNextBlind();
      break;
    case 'payout-continue':
      closeModal();
      break;
    case 'endless': {
      if (ui.mode === 'lan') {
        if (!isLanHost()) {
          toast('只有房主可以继续无尽模式', 'warn');
          return;
        }
        lanSend({ type: 'endless' });
        return;
      }
      const result = ui.game.continueEndless();
      if (!result.ok) {
        toast(result.reason, 'warn');
        return;
      }
      ui.screen = 'select';
      ui.selected.clear();
      ui.targeting = null;
      sound.click();
      updateTopbar();
      render();
      break;
    }
    case 'restart-run':
      if (ui.mode === 'lan') {
        if (!isLanHost()) {
          toast('只有房主可以重开一局', 'warn');
          return;
        }
        lanSend({ type: 'restart', seed: randomSeed() });
        return;
      }
      startNewRun(randomSeed(), { skipMenu: true, coop: ui.mode === 'coop', names: ui.names });
      toast('新的一局，祝你好运。', 'good');
      break;
    case 'to-menu':
      if (ui.mode === 'lan') {
        leaveLanRoom();
        return;
      }
      startNewRun(randomSeed());
      break;
    case 'to-title':
      if (ui.screen === 'menu') return;
      openModal('confirm-title');
      break;
    case 'confirm-title':
      if (ui.mode === 'lan') leaveLanRoom();
      else returnToTitle();
      break;
    case 'confirm-new-run': {
      const requestedSeed = (document.getElementById('new-run-seed')?.value || '').trim();
      const pending = ui.pendingStart;
      clearRun();
      ui.modal = null;
      ui.modalData = null;
      ui.pendingStart = null;
      if (pending?.mode === 'coop') {
        startNewRun(requestedSeed || pending.seed || randomSeed(), {
          skipMenu: true,
          coop: true,
          names: pending.names,
        });
        sound.click();
        toast('双人合作：轮流出手，攒满默契后释放 ×2 合击', 'good');
      } else {
        handleStart(requestedSeed || randomSeed());
      }
      break;
    }
    case 'open-deck':
      openModal('deck');
      break;
    case 'help':
      openModal('help');
      break;
    case 'close-modal':
      closeModal();
      break;
    default:
      break;
  }
}

document.addEventListener('click', (event) => {
  const actionEl = event.target.closest('[data-action]');
  if (!actionEl) return;
  event.preventDefault();
  handleAction(actionEl.dataset.action, actionEl);
});

document.getElementById('help-btn')?.addEventListener('click', () => openModal('help'));
document.getElementById('deck-btn')?.addEventListener('click', () => openModal('deck'));
document.getElementById('faces-btn')?.addEventListener('click', () => openModal('faces'));
document.getElementById('sound-toggle')?.addEventListener('click', () => {
  sound.setEnabled(!sound.enabled);
  updateSoundButton();
});
document.addEventListener(
  'pointerdown',
  () => {
    sound.ensure();
  },
  { once: true },
);

function updateSoundButton() {
  const button = document.getElementById('sound-toggle');
  if (!button) return;
  if (sound.forceMuted) {
    button.textContent = '🔇';
    button.classList.add('muted');
    button.disabled = true;
    button.title = '测试模式：静音';
    button.setAttribute('aria-label', '测试模式：静音');
    return;
  }
  button.disabled = false;
  button.textContent = sound.enabled ? '🔊' : '🔇';
  button.classList.toggle('muted', !sound.enabled);
  button.title = sound.enabled ? '关闭音效' : '开启音效';
  button.setAttribute('aria-label', button.title);
}

document.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
    if (event.key === 'Enter') {
      if (event.target.id === 'solo-seed' || event.target.id === 'seed-input') {
        event.preventDefault();
        handleStart();
      } else if (event.target.id === 'coop-seed') {
        event.preventDefault();
        startCoopFromMenu();
      } else if (event.target.id === 'lan-seed') {
        event.preventDefault();
        createLanRoom();
      } else if (event.target.id === 'lan-code') {
        event.preventDefault();
        joinLanRoom();
      } else if (event.target.id === 'new-run-seed') {
        event.preventDefault();
        document.querySelector('[data-action="confirm-new-run"]')?.click();
      }
    }
    return;
  }

  if (event.key === 'Escape') {
    if (ui.modal) {
      closeModal();
      return;
    }
    if (ui.targeting) {
      cancelTarget();
      return;
    }
  }
  if (ui.modal) {
    if (event.key === 'Tab') {
      const modal = modalLayer.querySelector('.modal');
      if (modal) {
        const focusables = [
          ...modal.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((element) => element.offsetParent !== null);
        if (focusables.length) {
          const first = focusables[0];
          const last = focusables.at(-1);
          if (!modal.contains(document.activeElement)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          }
        }
      }
    }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
    event.preventDefault();
    openModal('help');
    return;
  }

  if (ui.screen !== 'table' || !ui.game.round) return;

  if (/^[1-8]$/.test(event.key)) {
    const index = Number(event.key) - 1;
    const card = ui.game.currentHand[index];
    if (card) {
      event.preventDefault();
      handleCard(card.id);
    }
    return;
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    handlePlay();
    return;
  }
  if (event.key === 'Backspace') {
    event.preventDefault();
    handleDiscard();
    return;
  }
  if (event.key.toLowerCase() === 's') {
    event.preventDefault();
    sortHand();
    return;
  }
  if (event.key.toLowerCase() === 'h') {
    event.preventDefault();
    recommendHand();
    return;
  }
  if (event.key.toLowerCase() === 'c') {
    event.preventDefault();
    clearSelection();
    return;
  }
  if (event.key.toLowerCase() === 'f') {
    event.preventDefault();
    openModal('faces');
  }
});

/* ------------------------------------------------------------------ */
/*                                 init                                */
/* ------------------------------------------------------------------ */

window.__jokersGambit = {
  get game() {
    return ui.game;
  },
  get ui() {
    return ui;
  },
  get silentMode() {
    return SILENT_MODE;
  },
  get soundEnabled() {
    return sound.enabled;
  },
  startNewRun,
  render,
  handlePlay,
  handleDiscard,
  saveRun,
  clearRun,
  continueRun,
};

window.addEventListener('beforeunload', () => {
  if (ui.mode === 'lan' || ui.screen === 'menu') return;
  if (['select', 'playing', 'shop'].includes(ui.game.phase)) saveRun();
});

updateSoundButton();
updateTopbar();
render();
