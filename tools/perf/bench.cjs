// Pomiar wydajności klienta (FPS, czas klatki, draw calle) w stałych miejscach mapy.
// Użycie: node tools/perf/bench.cjs [jakość=high] [plik.json]
// Wymaga Playwrighta z Chromium (npm i -g playwright). Uruchamia własny serwer na wolnym porcie,
// bot-złodziej zakłada lobby, przeglądarka dołącza jako policjant; kamera ustawiana w punktach pomiarowych.
const path = require('path');
const { chromium } = require('playwright');
const WebSocket = require(path.join(__dirname, '../../node_modules/ws'));

const QUALITY = process.argv[2] || 'high';
const OUT = process.argv[3];
const SPOTS = [ // nazwa, funkcja wyznaczająca pozycję gracza i kierunek kamery z mapy
  ['Komenda (start policji)', 'm => ({ x: m.bases.police.x, z: m.bases.police.z, yaw: m.bases.police.facing, pitch: 0.15 })'],
  ['Jastrzębie Miasto – centrum', 'm => { const t = m.towns.find(t => t.name.startsWith("Jastrzębie")) || m.towns[0]; return { x: t.x, z: t.z, yaw: 0.7, pitch: 0.12 }; }'],
  ['Strefa Przemysłowa – centrum', 'm => { const t = m.towns.find(t => t.name.startsWith("Strefa")) || m.towns[1]; return { x: t.x, z: t.z, yaw: 2.2, pitch: 0.12 }; }'],
  ['Spokojna Farma (farma)', 'm => ({ x: m.farms[0].x - 30, z: m.farms[0].z + 30, yaw: 2.4, pitch: 0.1 })'],
  ['Widok na wulkan', 'm => ({ x: m.volcano.x + 260, z: m.volcano.z + 260, yaw: -2.36, pitch: -0.05 })'],
];

(async () => {
  const { createServer } = await import(path.join(__dirname, '../../server/index.js'));
  const srv = await createServer({ port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${srv.port}`;
  // bot: host lobby, złodziej
  const bot = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
  let code, botId, lobby;
  bot.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') { code = m.code; botId = m.pid; } if (m.t === 'lobby') lobby = m; });
  await new Promise((r) => bot.on('open', r));
  bot.send(JSON.stringify({ t: 'create', name: 'Bot' }));
  while (!code) await new Promise((r) => setTimeout(r, 50));

  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
  await page.addInitScript((q) => { localStorage.setItem('pvz_gfx', q); localStorage.setItem('pvz_gfx_auto', '0'); localStorage.setItem('pvz_name', 'Bench'); }, QUALITY);
  await page.goto(`${base}/?code=${code}`);
  await page.click('#joinBtn');
  while (!lobby || lobby.players.length < 2) await new Promise((r) => setTimeout(r, 50));
  const me = lobby.players.find((p) => p.id !== botId);
  bot.send(JSON.stringify({ t: 'assign', pid: me.id, team: 'police' }));
  bot.send(JSON.stringify({ t: 'assign', pid: botId, team: 'thieves' }));
  await new Promise((r) => setTimeout(r, 300));
  bot.send(JSON.stringify({ t: 'start' }));
  await page.waitForFunction(() => window.__pvz?.game?.snap, null, { timeout: 120000 });
  await page.waitForTimeout(1500);

  const results = [];
  for (const [name, fn] of SPOTS) {
    const r = await page.evaluate(async ([fnSrc]) => {
      const g = window.__pvz.game, m = g.map, pose = eval(fnSrc)(m);
      const { heightAt } = await import('/shared/map.js');
      g.onTeleport = () => {}; // serwer nie cofa gracza
      const send = g.net.send.bind(g.net); g.net.send = (o) => { if (o.t !== 'st') send(o); };
      g.me.x = pose.x; g.me.z = pose.z; g.me.y = heightAt(m, pose.x, pose.z);
      g.camYaw = pose.yaw; g.camPitch = pose.pitch; g.lastMouseMove = 1e12;
      const sf = g.step.bind(g);
      g.step = (dt, now) => { g.me.x = pose.x; g.me.z = pose.z; g.me.y = heightAt(m, pose.x, pose.z); g.camYaw = pose.yaw; g.camPitch = pose.pitch; sf(dt, now); };
      await new Promise((res) => setTimeout(res, 2500)); // rozgrzewka (kompilacja shaderów, NPC)
      const info = g.renderer.info; info.autoReset = false;
      // czas pracy procesora na klatkę: logika gry (step) i przygotowanie renderu (render)
      let cpuStep = 0, cpuRender = 0; const st2 = g.step, rf = g.fx.render.bind(g.fx);
      g.step = (dt, now) => { const a = performance.now(); st2(dt, now); cpuStep += performance.now() - a; };
      g.fx.render = () => { const a = performance.now(); rf(); cpuRender += performance.now() - a; };
      const n0 = performance.now(); let frames = 0, calls = 0, tris = 0, worst = 0, last = n0;
      await new Promise((res) => {
        const tick = () => {
          const t = performance.now(); worst = Math.max(worst, t - last); last = t;
          frames++; calls += info.render.calls; tris += info.render.triangles; info.reset();
          if (t - n0 < 5000) requestAnimationFrame(tick); else res();
        };
        info.reset(); requestAnimationFrame(tick);
      });
      const el = performance.now() - n0;
      g.step = sf; g.fx.render = rf;
      return { fps: +(frames / el * 1000).toFixed(1), frameMs: +(el / frames).toFixed(1), worstMs: +worst.toFixed(0), logicMs: +(cpuStep / frames).toFixed(2), renderMs: +(cpuRender / frames).toFixed(1), calls: Math.round(calls / frames), tris: Math.round(tris / frames), geoms: info.memory.geometries, textures: info.memory.textures };
    }, [fn]);
    console.log(name.padEnd(26), JSON.stringify(r));
    if (process.env.SHOTS) { // zrzut ekranu w punkcie pomiarowym (porównanie wyglądu przed/po)
      await page.screenshot({ path: require('path').join(process.env.SHOTS, `${results.length}.png`) });
    }
    results.push({ name, ...r });
  }
  if (OUT) require('fs').writeFileSync(OUT, JSON.stringify({ quality: QUALITY, results }, null, 1));
  await browser.close(); bot.close(); await srv.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
