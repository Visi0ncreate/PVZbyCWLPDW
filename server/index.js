// Punkt wejścia: serwer HTTP (pliki klienta) + WebSocket (/ws) na jednym porcie.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { LobbyManager } from './lobby.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOUNTS = [
  ['/shared/', path.join(ROOT, 'shared')],
  ['/three/', path.join(ROOT, 'node_modules', 'three', 'build')],
  ['/three-addons/', path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm')],
  ['/', path.join(ROOT, 'client')],
];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };

export function createServer({ port = Number(process.env.PORT) || 3000, host = process.env.HOST || '0.0.0.0', configOverrides = {} } = {}) {
  const server = http.createServer(async (req, res) => {
    try {
      let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (url === '/') url = '/index.html';
      const mount = MOUNTS.find(([prefix]) => url.startsWith(prefix));
      const file = path.normalize(path.join(mount[1], url.slice(mount[0].length)));
      if (!file.startsWith(mount[1])) { res.writeHead(403); return res.end(); }
      const st = await stat(file);
      if (!st.isFile()) throw new Error('not file');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404');
    }
  });

  const manager = new LobbyManager({ configOverrides });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  wss.on('connection', (ws) => {
    const conn = {
      ctx: null,
      send: (obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); },
      close: () => ws.close(),
    };
    let budget = 200, last = Date.now();
    ws.on('message', (data) => {
      // prosty limit: ~200 wiadomości/s na połączenie
      const now = Date.now(); budget = Math.min(200, budget + ((now - last) / 1000) * 200); last = now;
      if (--budget < 0) return;
      let msg; try { msg = JSON.parse(data); } catch { return; }
      try { manager.handle(conn, msg); } catch (e) { console.error('Błąd obsługi wiadomości', msg?.t, e); }
    });
    ws.on('close', () => manager.disconnect(conn));
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const addr = server.address();
      resolve({ server, wss, manager, port: addr.port, close: () => new Promise((r) => { for (const l of manager.lobbies.values()) manager.destroy(l); for (const c of wss.clients) c.terminate(); wss.close(); server.close(() => r()); server.closeAllConnections?.(); }) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port } = await createServer();
  console.log(`PVZ – Policja vs Złodzieje działa na http://localhost:${port}`);
  console.log('Inni gracze w tej samej sieci: http://<IP-tego-komputera>:' + port);
}
