import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const PORT = 4300 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return;
    } catch {
      /* not listening yet */
    }
    await delay(100);
  }
  throw new Error('server did not start');
}

async function post(path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const payload = await response.json();
  return { status: response.status, payload };
}

test('the zero-dependency server serves the game and LAN rooms', { timeout: 25000 }, async (t) => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: new URL('..', import.meta.url),
    env: {
      ...process.env,
      PORT: String(PORT),
      HOST: '127.0.0.1',
      PUBLIC_URL: 'http://192.168.1.23:4173',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    child.kill();
    if (child.exitCode === null) {
      await Promise.race([once(child, 'exit'), delay(3000)]);
    }
  });

  await waitForServer();

  const page = await fetch(`${BASE}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /小丑赌局/);
  const network = await fetch(`${BASE}/api/network`).then((response) => response.json());
  assert.equal(network.ok, true);
  assert.deepEqual(network.urls, ['http://192.168.1.23:4173']);
  const script = await fetch(`${BASE}/src/net/client.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);

  const hidden = await fetch(`${BASE}/.git/config`);
  assert.equal(hidden.status, 403);

  const malformed = await fetch(`${BASE}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: 'null',
  });
  assert.equal(malformed.status, 400);

  const created = await post('/api/rooms', { name: '房主', seed: 'LAN001' });
  assert.equal(created.status, 201);
  assert.ok(created.payload.ok);
  const { code, token } = created.payload;

  const joined = await post(`/api/rooms/${code}/join`, { name: '队友' });
  assert.equal(joined.status, 200);
  assert.equal(joined.payload.playerIndex, 1);
  assert.equal(joined.payload.state.names[1], '队友');

  const full = await post(`/api/rooms/${code}/join`, { name: '第三人' });
  assert.equal(full.status, 409);

  const began = await post(`/api/rooms/${code}/action?token=${encodeURIComponent(token)}`, {
    type: 'begin-blind',
  });
  assert.equal(began.status, 200);
  assert.ok(began.payload.ok);
  assert.equal(began.payload.event.state.snapshot.phase, 'playing');

  const stateResponse = await fetch(
    `${BASE}/api/rooms/${code}/state?token=${encodeURIComponent(token)}`,
  );
  const state = await stateResponse.json();
  assert.equal(state.state.snapshot.phase, 'playing');
  assert.equal(state.state.snapshot.players[0].hand.length, 8);

  const controller = new AbortController();
  const events = await fetch(
    `${BASE}/api/rooms/${code}/events?token=${encodeURIComponent(token)}`,
    { signal: controller.signal },
  );
  assert.equal(events.status, 200);
  const reader = events.body.getReader();
  const first = await reader.read();
  const text = new TextDecoder().decode(first.value);
  assert.match(text, /"type":"state"/);
  controller.abort();
  await reader.cancel().catch(() => {});
});
