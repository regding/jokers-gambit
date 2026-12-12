import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomStore } from '../src/server/rooms.js';

function makeRoom() {
  const store = new RoomStore({ now: () => 1000 });
  const host = store.create({ name: '房主', seed: 'ROOM01' });
  assert.ok(host.ok);
  const guest = store.join({ code: host.code, name: '队友' });
  assert.ok(guest.ok);
  store.setOnline(host.code, 1, true);
  return { store, host, guest };
}

test('a room holds a shared co-op game and rejects a third player', () => {
  const { store, host } = makeRoom();
  assert.match(host.code, /^[A-Z0-9]{6}$/);
  assert.equal(host.state.names[0], '房主');
  assert.equal(store.state(host.code, host.token).state.joined, true);
  assert.equal(store.find(host.code).guestToken !== null, true);
  const third = store.join({ code: host.code, name: '第三人' });
  assert.equal(third.ok, false);
  assert.match(third.reason, /满/);
});

test('an offline guest seat can be reclaimed after a closed tab', () => {
  let now = 1000;
  const store = new RoomStore({ now: () => now });
  const host = store.create({ name: '房主' });
  const guest = store.join({ code: host.code, name: '旧队友' });
  assert.ok(guest.ok);
  store.setOnline(host.code, 1, true);
  store.setOnline(host.code, 1, false);
  assert.equal(store.join({ code: host.code, name: '太早' }).ok, false);
  now += 121000;
  const replacement = store.join({ code: host.code, name: '新队友' });
  assert.ok(replacement.ok);
  assert.equal(replacement.state.names[1], '新队友');
  assert.equal(store.state(host.code, replacement.token).ok, true);
  assert.equal(store.state(host.code, guest.token).ok, false);
});

test('room state requires a valid player token', () => {
  const { store, host } = makeRoom();
  assert.equal(store.state(host.code, 'bad-token').ok, false);
  const state = store.state(host.code, host.token);
  assert.ok(state.ok);
  assert.equal(state.playerIndex, 0);
  assert.equal(state.state.snapshot.coop, true);
});

test('the server enforces turn order and broadcasts action results', () => {
  const { store, host, guest } = makeRoom();
  const begin = store.action(host.code, host.token, { type: 'begin-blind' });
  assert.ok(begin.ok);
  assert.equal(begin.event.state.snapshot.phase, 'playing');

  const snapshot = begin.event.state.snapshot;
  const hostCard = snapshot.players[0].hand[0].id;
  const guestCard = snapshot.players[1].hand[0].id;

  const wrong = store.action(host.code, guest.token, { type: 'play', ids: [guestCard] });
  assert.equal(wrong.ok, false);
  assert.match(wrong.reason, /还没轮到你/);

  const first = store.action(host.code, host.token, { type: 'play', ids: [hostCard] });
  assert.ok(first.ok);
  assert.equal(first.event.result.handType !== undefined, true);
  assert.equal(first.event.outcome.actor, 0);

  const second = store.action(host.code, guest.token, { type: 'play', ids: [guestCard] });
  assert.ok(second.ok);
  assert.equal(second.event.outcome.actor, 1);
  assert.ok(second.event.state.version > first.event.state.version);
});

test('shops can be used by either player and restart creates a fresh run', () => {
  const { store, host, guest } = makeRoom();
  const room = store.find(host.code);
  room.game.phase = 'shop';
  room.game.shop = room.game.generateShop();
  room.game.money = 99;

  const bought = store.action(host.code, guest.token, { type: 'buy', index: 0 });
  assert.ok(bought.ok);
  assert.equal(store.find(host.code).game.shop.items[0].sold, true);

  const guestNext = store.action(host.code, guest.token, { type: 'next-blind' });
  assert.equal(guestNext.ok, false);
  assert.match(guestNext.reason, /房主/);

  const guestRestart = store.action(host.code, guest.token, { type: 'restart' });
  assert.equal(guestRestart.ok, false);
  assert.match(guestRestart.reason, /房主/);

  const before = room.seed;
  const restarted = store.action(host.code, host.token, { type: 'restart' });
  assert.ok(restarted.ok);
  assert.equal(restarted.event.state.snapshot.phase, 'select');
  const after = store.find(host.code);
  assert.equal(after.game.players[1].name, '队友');
  assert.notEqual(after.seed, before);
});

test('starting a blind waits for the second player', () => {
  const store = new RoomStore({ now: () => 1000 });
  const host = store.create({ name: '房主', seed: 'SOLO01' });
  const waiting = store.action(host.code, host.token, { type: 'begin-blind' });
  assert.equal(waiting.ok, false);
  assert.match(waiting.reason, /队友/);
});

test('expired rooms are swept and listeners are released', () => {
  let now = 1000;
  const expired = [];
  const store = new RoomStore({
    now: () => now,
    ttlMs: 1000,
    onExpire: (room) => expired.push(room.code),
  });
  const host = store.create({ name: '房主' });
  now = 3000;
  assert.equal(store.state(host.code, host.token).ok, false);
  assert.deepEqual(expired, [host.code]);
});
