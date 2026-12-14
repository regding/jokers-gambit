import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RoomStore } from './src/server/rooms.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '0.0.0.0';
const rooms = new RoomStore({
  onExpire: (room) => {
    for (const listener of room.listeners?.values() ?? []) {
      try {
        listener.end();
      } catch {
        /* already closed */
      }
    }
  },
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const clean = normalize(decoded).replace(/^([/\\])+/, '');
  if (clean.split(/[\\/]+/).some((segment) => segment.startsWith('.'))) return null;
  const target = resolve(join(ROOT, clean));
  if (target !== ROOT && !target.startsWith(ROOT + sep)) return null;
  return target;
}

const createHits = new Map();

function allowRoomCreate(req) {
  const now = Date.now();
  const ip = req.socket.remoteAddress ?? 'unknown';
  const recent = (createHits.get(ip) ?? []).filter((at) => now - at < 60000);
  if (recent.length >= 20) return false;
  recent.push(now);
  createHits.set(ip, recent);
  if (createHits.size > 5000) createHits.clear();
  return true;
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const protocol = req.socket.encrypted ? 'https' : 'http';
  return origin === `${protocol}://${req.headers.host}`;
}

function isJsonRequest(req) {
  return String(req.headers['content-type'] ?? '')
    .toLowerCase()
    .includes('application/json');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

async function readJson(req, limit = 32 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('请求内容过大');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('请求内容不是有效 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('请求内容必须是 JSON 对象');
  }
  return parsed;
}

function sendEvent(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function broadcast(room, payload) {
  if (!room.listeners) return;
  for (const res of room.listeners.values()) {
    try {
      sendEvent(res, payload);
    } catch {
      /* A disconnected client is cleaned up by its close handler. */
    }
  }
}

function registerListener(room, token, res) {
  if (!room.listeners) room.listeners = new Map();
  room.listeners.set(token, res);
}

function unregisterListener(room, token, res) {
  if (!room.listeners) return;
  if (room.listeners.get(token) === res) room.listeners.delete(token);
}

function onlineFor(room) {
  if (!room.listeners) return [false, false];
  const online = [false, false];
  if (room.listeners.has(room.hostToken)) online[0] = true;
  if (room.guestToken && room.listeners.has(room.guestToken)) online[1] = true;
  return online;
}

function refreshPresence(code) {
  const room = rooms.find(code);
  if (!room) return;
  const online = onlineFor(room);
  if (room.online[0] === online[0] && room.online[1] === online[1]) return;
  if (!online[1] && room.online[1]) room.guestOfflineSince = Date.now();
  if (online[1]) room.guestOfflineSince = null;
  room.online = online;
  broadcast(room, { type: 'state', state: rooms.publicState(room) });
}

function parseRoomPath(pathname) {
  const match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)(?:\/([a-z-]+))?$/);
  if (!match) return null;
  return { code: match[1].toUpperCase(), action: match[2] ?? '' };
}

function lanUrls() {
  const explicit = String(process.env.PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
  if (explicit) return [explicit];
  const found = [];
  const interfaces = networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if ((entry.family === 'IPv4' || entry.family === 4) && !entry.internal) {
        if (entry.address.startsWith('169.254.')) continue;
        const rank = entry.address.startsWith('192.168.')
          ? 0
          : entry.address.startsWith('10.')
            ? 1
            : 2;
        found.push({ rank, url: `http://${entry.address}:${PORT}` });
      }
    }
  }
  found.sort((a, b) => a.rank - b.rank);
  return [...new Set(found.map((item) => item.url))];
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathname = url.pathname;

    if (pathname === '/api/health') {
      sendJson(res, 200, { ok: true, rooms: rooms.rooms.size });
      return;
    }

    if (pathname === '/api/network' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, urls: lanUrls() });
      return;
    }

    if (pathname === '/api/rooms' && req.method === 'POST') {
      if (!sameOrigin(req) || !isJsonRequest(req)) {
        sendJson(res, 403, { ok: false, reason: '请求来源无效' });
        return;
      }
      if (!allowRoomCreate(req)) {
        sendJson(res, 429, { ok: false, reason: '创建房间过于频繁，请稍后再试' });
        return;
      }
      const body = await readJson(req);
      const created = rooms.create({ name: body.name, seed: body.seed });
      if (!created.ok) {
        sendJson(res, 400, created);
        return;
      }
      sendJson(res, 201, {
        ok: true,
        code: created.code,
        token: created.token,
        playerIndex: created.playerIndex,
        state: created.state,
      });
      return;
    }

    const parsed = parseRoomPath(pathname);
    if (parsed) {
      const { code, action } = parsed;
      const token = url.searchParams.get('token') ?? '';

      if (action === 'join' && req.method === 'POST') {
        if (!sameOrigin(req) || !isJsonRequest(req)) {
          sendJson(res, 403, { ok: false, reason: '请求来源无效' });
          return;
        }
        const body = await readJson(req);
        const joined = rooms.join({ code, name: body.name });
        if (!joined.ok) {
          sendJson(res, 409, joined);
          return;
        }
        const room = rooms.find(joined.code);
        if (room) broadcast(room, { type: 'state', state: rooms.publicState(room) });
        sendJson(res, 200, joined);
        return;
      }

      if (action === 'state' && req.method === 'GET') {
        const state = rooms.state(code, token);
        sendJson(res, state.ok ? 200 : 403, state);
        return;
      }

      if (action === 'events' && req.method === 'GET') {
        const auth = rooms.authenticate(code, token);
        if (!auth.ok) {
          sendJson(res, 403, auth);
          return;
        }
        const { room, playerIndex } = auth;
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
          'X-Content-Type-Options': 'nosniff',
        });
        res.write('retry: 1500\n\n');
        registerListener(room, token, res);
        rooms.touch(code);
        sendEvent(res, { type: 'state', state: rooms.publicState(room) });
        refreshPresence(code);

        const heartbeat = setInterval(() => {
          try {
            rooms.touch(code);
            res.write(': ping\n\n');
          } catch {
            /* ignore */
          }
        }, 25000);
        heartbeat.unref?.();

        req.on('close', () => {
          clearInterval(heartbeat);
          unregisterListener(room, token, res);
          refreshPresence(code);
        });
        return;
      }

      if (action === 'action' && req.method === 'POST') {
        if (!sameOrigin(req) || !isJsonRequest(req)) {
          sendJson(res, 403, { ok: false, reason: '请求来源无效' });
          return;
        }
        const body = await readJson(req);
        const outcome = rooms.action(code, token, body);
        if (!outcome.ok) {
          sendJson(res, 400, outcome);
          return;
        }
        const room = rooms.find(code);
        if (room) broadcast(room, outcome.event);
        sendJson(res, 200, {
          ok: true,
          version: outcome.version,
          actionId: outcome.actionId,
          event: outcome.event,
        });
        return;
      }

      sendJson(res, 404, { ok: false, reason: '接口不存在' });
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { ok: false, reason: '接口不存在' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }
    let target = safePath(req.url ?? '/');
    if (!target) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    let info = await stat(target).catch(() => null);
    if (info?.isDirectory()) {
      target = join(target, 'index.html');
      info = await stat(target).catch(() => null);
    }
    if (!info?.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const body = await readFile(target);
    res.writeHead(200, {
      'Content-Type': MIME[extname(target).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  } catch (error) {
    const badRequest = /^请求内容/.test(String(error?.message ?? ''));
    if (!badRequest) console.error(error);
    if (!res.headersSent) {
      sendJson(res, badRequest ? 400 : 500, {
        ok: false,
        reason: badRequest ? error.message : '服务器内部错误',
      });
    } else {
      res.end();
    }
  }
});

const heartbeat = setInterval(() => {
  rooms.sweep();
}, 10 * 60 * 1000);
heartbeat.unref?.();

server.listen(PORT, HOST, () => {
  console.log(`\n  🃏 小丑赌局已发牌： http://localhost:${PORT}\n`);
  const urls = lanUrls();
  if (urls.length) {
    console.log('  局域网联机地址（同一 Wi-Fi 下的另一台设备打开）：');
    for (const url of urls) console.log(`    ${url}`);
    console.log('');
  }
  console.log('  按 Ctrl+C 结束。\n');
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\n  端口 ${PORT} 已被占用。`);
    console.error('  关闭占用该端口的程序，或使用 PORT=其他端口 npm start。\n');
    process.exit(1);
  }
  throw error;
});
