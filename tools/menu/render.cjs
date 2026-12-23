// Renderuje tło menu i portrety do lobby z modeli i mapy gry: node tools/menu/render.cjs [filtr nazwy]
// Sceny (ustawienie postaci, aut, kamery) są w client/dev/menu-tlo.html. Wymaga Playwrighta z Chromium.
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const OUT = path.join(__dirname, '../../client/img/menu'), ONLY = process.argv[2] || '';
const JOBS = [
  ...['poscig', 'lobby'].flatMap((s) => ['blue', 'red'].map((c) => [`${s}-${c}`, `shot('${s}', '${c}', 1920, 1080, 2)`, 1920, 1080, 0.84])),
  ...[['police', "'police', 0x2f7bff, {}"], ['thieves', "'thieves', 0xff2d45, { yaw: -0.35, gun: 'crowbar' }"], ['skory', "'skory', 0xf0a236, { yaw: -0.3 }"], ['dresy', "'dresy', 0xb57bff, { yaw: -0.3 }"], ['kaptury', "'thieves', 0x4fc26b, { yaw: -0.3 }"]]
    .map(([n, a]) => [`p-${n}`, `portrait(${a})`, 420, 520, 0.88]),
].filter((j) => j[0].includes(ONLY));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { createServer } = await import(path.join(__dirname, '../../server/index.js'));
  const srv = await createServer({ port: 0, host: '127.0.0.1' });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(300000);
  p.on('pageerror', (e) => console.error(e.message));
  await p.goto(`http://127.0.0.1:${srv.port}/dev/menu-tlo.html`); await p.waitForFunction(() => window.ready);
  for (const [name, code, w, h, q] of JOBS) {
    const url = await p.evaluate(([code, w, h, q]) => {
      (0, eval)(code); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
      x.drawImage(document.querySelector('canvas'), 0, 0, w, h); return c.toDataURL('image/webp', q);
    }, [code, w, h, q]);
    const buf = Buffer.from(url.split(',')[1], 'base64'); fs.writeFileSync(path.join(OUT, name + '.webp'), buf); console.log(name, (buf.length / 1024).toFixed(0) + ' KB');
  }
  await b.close(); process.exit(0);
})();
