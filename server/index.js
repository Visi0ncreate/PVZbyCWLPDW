// Punkt wejścia: serwer HTTP (pliki klienta) + WebSocket (/ws) na jednym porcie.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { LobbyManager } from './lobby.js';
import { LIMITS, ConnLimiter, clientIp, logError, safely } from './guard.js'; // v88

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOUNTS = [
  ['/shared/', path.join(ROOT, 'shared')],
  ['/three/', path.join(ROOT, 'node_modules', 'three', 'build')],
  ['/three-addons/', path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm')],
  ['/', path.join(ROOT, 'client')],
];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };

// v34: szybsze wczytywanie – przeglądarka pyta o plik z jego „odciskiem” (ETag) i gdy się nie zmienił, dostaje samo 304;
// tekst i modele idą spakowane (gzip). Wynik pakowania trzymamy w pamięci, więc liczy się go raz.
const gzip = promisify(zlib.gzip);
const PACK = new Set(['.html', '.js', '.css', '.svg', '.json', '.glb']);
const fileCache = new Map(); // ścieżka -> { mtimeMs, size, etag, gz }
async function loadFile(file, st) {
  let c = fileCache.get(file);
  if (!c || c.mtimeMs !== st.mtimeMs || c.size !== st.size) {
    const body = await readFile(file);
    c = { mtimeMs: st.mtimeMs, size: st.size, etag: '"' + createHash('sha1').update(body).digest('base64url') + '"', gz: null };
    if (PACK.has(path.extname(file)) && body.length > 1024) { const z = await gzip(body, { level: 6 }); if (z.length < body.length * 0.9) c.gz = z; }
    fileCache.set(file, c);
  }
  return c;
}
const PING_MS = 20_000; // co tyle sprawdzamy, czy połączenie gracza jeszcze żyje

export function createServer({ port = Number(process.env.PORT) || 3000, host = process.env.HOST || '0.0.0.0', configOverrides = {} } = {}) {
  const server = http.createServer({ headersTimeout: 15000, requestTimeout: 30000 }, async (req, res) => {
    try {
      // v88: strona gry nie da się osadzić w cudzej, a przeglądarka nie zgaduje typów plików
      res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'");
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
      let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (url === '/') url = '/index.html';
      const mount = MOUNTS.find(([prefix]) => url.startsWith(prefix));
      const file = path.normalize(path.join(mount[1], url.slice(mount[0].length)));
      if (!file.startsWith(mount[1] + path.sep)) { res.writeHead(403); return res.end(); }
      const st = await stat(file);
      if (!st.isFile()) throw new Error('not file');
      const c = await loadFile(file, st);
      const head = { 'Cache-Control': 'no-cache', ETag: c.etag, Vary: 'Accept-Encoding' };
      // serwery pośredniczące mogą dopisać do odcisku W/ – porównujemy bez niego
      if (String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim().replace(/^W\//, '') === c.etag)) { res.writeHead(304, head); return res.end(); }
      const zip = c.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      const body = zip ? c.gz : req.method === 'HEAD' ? null : await readFile(file);
      if (zip) head['Content-Encoding'] = 'gzip';
      res.writeHead(200, { ...head, 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Content-Length': body ? body.length : c.size });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      if (res.headersSent) return res.destroy();
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404');
    }
  });

  const manager = new LobbyManager({ configOverrides });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  // v34: martwe połączenia (uśpiony laptop, zerwane Wi-Fi) nie zamykają się same – pytamy je co 20 s
  const pinger = setInterval(() => { for (const ws of wss.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, PING_MS);
  pinger.unref?.();
  const perIp = new Map(); // adres -> liczba połączeń
  wss.on('connection', (ws, req) => {
    const ip = clientIp(req), n = perIp.get(ip) || 0;
    if (wss.clients.size > LIMITS.conns || (ip && n >= LIMITS.connsPerIp)) { ws.on('error', () => {}); ws.send(JSON.stringify({ t: 'error', text: 'Serwer jest pełny. Spróbuj za chwilę.' })); return ws.close(1013, 'full'); }
    if (ip) perIp.set(ip, n + 1);
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    // v34: za duża / uszkodzona ramka – bez tej obsługi błąd jednego gracza wyłączał cały serwer
    ws.on('error', () => ws.terminate());
    const conn = {
      ctx: null, ip,
      send: (obj) => {
        if (ws.readyState !== 1) return;
        if (ws.bufferedAmount > LIMITS.dropBytes) return ws.terminate(); // odbiorca nie czyta – inaczej zjadłby pamięć serwera
        ws.send(JSON.stringify(obj));
      },
      sendBin: (buf) => { if (ws.readyState === 1 && ws.bufferedAmount < LIMITS.voiceBytes) ws.send(buf); },
      ready: () => ws.bufferedAmount < LIMITS.skipBytes,
      close: () => ws.close(),
    };
    const limit = new ConnLimiter();
    ws.on('message', (data, bin) => {
      // ~200 wiadomości/s na połączenie, a cięższe rodzaje osobno (server/guard.js)
      if (!limit.allow()) { if (limit.flooding) ws.terminate(); return; }
      if (bin) { if (limit.allowType('_audio')) manager.audio(conn, data); return; }
      let msg; try { msg = JSON.parse(data); } catch { return; }
      if (!limit.allowType(msg?.t)) return;
      try { manager.handle(conn, msg); } catch (e) { logError('Błąd obsługi wiadomości', String(msg?.t).slice(0, 20), e); }
    });
    ws.on('close', safely('close', () => {
      if (ip) { const k = perIp.get(ip) - 1; if (k > 0) perIp.set(ip, k); else perIp.delete(ip); }
      manager.disconnect(conn);
    }));
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const addr = server.address();
      resolve({ server, wss, manager, port: addr.port, close: () => new Promise((r) => { clearInterval(pinger); for (const l of manager.lobbies.values()) manager.destroy(l); for (const c of wss.clients) c.terminate(); wss.close(); server.close(() => r()); server.closeAllConnections?.(); }) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port } = await createServer();
  console.log(`Crowbarons działa na http://localhost:${port}`);
  console.log('Inni gracze w tej samej sieci: http://<IP-tego-komputera>:' + port);
}
