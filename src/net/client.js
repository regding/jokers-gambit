/**
 * Small zero-dependency LAN client. State is pushed over Server-Sent Events;
 * player actions are plain POST requests. The server is authoritative, so both
 * browsers always see the same table.
 */
export class LanClient {
  constructor() {
    this.code = null;
    this.token = null;
    this.playerIndex = -1;
    this.state = null;
    this.onState = null;
    this.onAction = null;
    this.onStatus = null;
    this.source = null;
    this.closed = false;
    this.lastActionId = 0;
    this.lanUrls = [];
  }

  async loadNetwork() {
    try {
      const response = await fetch('/api/network');
      const payload = await response.json();
      if (payload?.ok && Array.isArray(payload.urls)) this.lanUrls = payload.urls;
    } catch {
      /* Invite links still fall back to the current origin. */
    }
  }

  async _post(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload?.ok) {
      return { ok: false, reason: payload?.reason ?? `服务器返回 ${response.status}` };
    }
    return payload;
  }

  _attach(payload) {
    this.code = payload.code;
    this.token = payload.token;
    this.playerIndex = payload.playerIndex;
    this.state = payload.state;
    this.lastActionId = 0;
    return payload;
  }

  async create(name, seed) {
    const payload = await this._post('/api/rooms', { name, seed });
    if (!payload.ok) return payload;
    await this.loadNetwork();
    return { ok: true, ...this._attach(payload) };
  }

  async join(code, name) {
    const normalized = String(code ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(normalized)) {
      return { ok: false, reason: '请输入 6 位房间码' };
    }
    const payload = await this._post(`/api/rooms/${normalized}/join`, { name });
    if (!payload.ok) return payload;
    await this.loadNetwork();
    return { ok: true, ...this._attach(payload) };
  }

  async resume(code, token) {
    const normalized = String(code ?? '').trim().toUpperCase();
    const response = await fetch(
      `/api/rooms/${normalized}/state?token=${encodeURIComponent(token ?? '')}`,
    );
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload?.ok) {
      return { ok: false, reason: payload?.reason ?? '无法恢复房间' };
    }
    await this.loadNetwork();
    this.code = normalized;
    this.token = token;
    this.playerIndex = payload.playerIndex;
    this.state = payload.state;
    return { ok: true, ...payload };
  }

  connect() {
    if (!this.code || !this.token || typeof EventSource === 'undefined') return;
    this.closeSource();
    this.closed = false;
    const source = new EventSource(
      `/api/rooms/${this.code}/events?token=${encodeURIComponent(this.token)}`,
    );
    this.source = source;
    source.onopen = () => this.onStatus?.('online');
    source.onerror = () => {
      if (!this.closed) this.onStatus?.('reconnecting');
    };
    source.onmessage = (message) => {
      let event = null;
      try {
        event = JSON.parse(message.data);
      } catch {
        return;
      }
      if (event.type === 'state') {
        this.state = event.state;
        this.onState?.(event.state);
      } else if (event.type === 'action') {
        this.deliverAction(event);
      }
    };
  }

  deliverAction(event) {
    if (!event?.state || event.id <= this.lastActionId) return false;
    this.lastActionId = event.id;
    this.state = event.state;
    this.onAction?.(event);
    return true;
  }

  async send(action) {
    if (!this.code || !this.token) return { ok: false, reason: '尚未连接房间' };
    const response = await this._post(
      `/api/rooms/${this.code}/action?token=${encodeURIComponent(this.token)}`,
      action,
    );
    // SSE normally arrives first; this fallback makes the initiator recover even
    // if the event stream is still opening or reconnecting.
    if (response.ok && response.event) this.deliverAction(response.event);
    return response;
  }

  closeSource() {
    if (this.source) {
      this.source.close();
      this.source = null;
    }
  }

  close() {
    this.closed = true;
    this.closeSource();
  }
}
