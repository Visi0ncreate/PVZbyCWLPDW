// Połączenie WebSocket z automatycznym wznawianiem sesji (token w sessionStorage).
const KEEP = new Set(['create', 'join', 'leave', 'invLayout', 'backToLobby']);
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
    clearTimeout(this.timer);
    const ws = this.ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      this.retry = 0;
      const token = sessionStorage.getItem('pvz_token');
      if (token) ws.send(JSON.stringify({ t: 'resume', token }));
      for (const m of this.queue) ws.send(m);
      this.queue = [];
      this.emit({ t: '_open' });
    };
    ws.onmessage = (e) => { if (ws !== this.ws) return; if (typeof e.data !== 'string') return this.emit({ t: '_audio', data: e.data }); let m; try { m = JSON.parse(e.data); } catch { return; } this.emit(m); };
    ws.onclose = () => {
      if (ws !== this.ws) return; // zamknęło się stare połączenie, nowe już działa
      this.emit({ t: '_close' });
      const delay = Math.min(5000, 500 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.connect(), delay);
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
    // bez połączenia czekają tylko wiadomości z menu; akcje z gry sprzed kilku sekund nie mają już sensu (v34)
    else if (KEEP.has(obj.t)) this.queue.push(s);
  }
  sendAudio(buf) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 32768) this.ws.send(buf); }
  forget() { sessionStorage.removeItem('pvz_token'); }
}
