// Połączenie WebSocket z automatycznym wznawianiem sesji (token w sessionStorage).
export class Net {
  constructor() {
    this.handlers = new Map();
    this.ws = null;
    this.queue = [];
    this.retry = 0;
  }
  on(type, fn) { this.handlers.set(type, fn); }
  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws.onopen = () => {
      this.retry = 0;
      const token = sessionStorage.getItem('pvz_token');
      if (token) this.ws.send(JSON.stringify({ t: 'resume', token }));
      for (const m of this.queue) this.ws.send(m);
      this.queue = [];
      this.emit({ t: '_open' });
    };
    this.ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this.emit(m); };
    this.ws.onclose = () => {
      this.emit({ t: '_close' });
      const delay = Math.min(5000, 500 * 2 ** this.retry++);
      setTimeout(() => this.connect(), delay);
    };
  }
  emit(m) {
    if (m.t === 'welcome') sessionStorage.setItem('pvz_token', m.token);
    if (m.t === 'resumeFailed' || m.t === 'kicked') sessionStorage.removeItem('pvz_token');
    const h = this.handlers.get(m.t); if (h) h(m);
    const any = this.handlers.get('*'); if (any) any(m);
  }
  send(obj) {
    const s = JSON.stringify(obj);
    if (this.ws && this.ws.readyState === 1) this.ws.send(s);
    else if (obj.t !== 'st') this.queue.push(s);
  }
  forget() { sessionStorage.removeItem('pvz_token'); }
}
