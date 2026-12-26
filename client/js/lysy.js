// v17: klient misji „Na kopaninach”: willa Łysego w gąszczu Kopanin (podwórko, garaże, auta sportowe, basen,
// fontanna, banery emerytowanego bossa), błotnista droga z tabliczkami i plakatami na drzewach, Łysy (NPC),
// billboardy z drabiną i pomostem w 5 miastach (plakat pojawia się po zawieszeniu), okno zlecenia,
// podpowiedzi [E], panel misji i pasek wieszania.
import { trWorld } from './tr.js';
import * as THREE from 'three';
import { heightAt } from '/shared/map.js';
import { dist } from '/shared/geom.js';
import { fmtWait, CREWS } from '/shared/config.js';
import * as SH from '/shared/lysy.js';
import { TOWN_LOC } from '/shared/island.js';
import { textSprite } from './world.js';
import { buildCharacter, setCharacterWeapon, blobShadow, buildVehicle, box, cyl, mat, bake } from './models.js';
import * as sfx from './audio.js';
import { pin, MISSION_PIN } from './mapIcons.js';

// v82: plakat każdej ekipy (kolejność jak CREWS); w zamianie stron złodzieje wieszają plakaty Kapturów
const POSTERS = CREWS.map((c) => `/img/plakaty/${c.id}.jpg`);

const $ = (id) => document.getElementById(id);
const NPC_R = 3.2; // jak w server/systems/lysy.js
const fmtM = (v) => '$' + Math.round(v).toLocaleString('pl-PL');


// ---------------------------------------------------------------- tekstury
function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
export function baldHead(x, cx, cy, r) { // rysunkowy Łysy na plakatach i tabliczkach
  x.fillStyle = '#f1c7a5'; x.beginPath(); x.ellipse(cx, cy, r * 0.82, r, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.ellipse(cx - r * 0.25, cy - r * 0.62, r * 0.28, r * 0.12, -0.3, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#1f2937'; x.beginPath(); x.arc(cx - r * 0.3, cy - r * 0.05, r * 0.08, 0, 7); x.arc(cx + r * 0.3, cy - r * 0.05, r * 0.08, 0, 7); x.fill();
  x.strokeStyle = '#7c2d12'; x.lineWidth = r * 0.06; x.beginPath(); x.arc(cx, cy + r * 0.25, r * 0.3, 0.2, Math.PI - 0.2); x.stroke();
  x.fillStyle = '#c2410c'; x.beginPath(); x.moveTo(cx - r * 0.2, cy + r * 0.62); x.lineTo(cx + r * 0.2, cy + r * 0.62); x.lineTo(cx, cy + r * 1.18); x.closePath(); x.fill(); // ruda kozia bródka
  x.fillStyle = '#f1c7a5'; x.beginPath(); x.ellipse(cx - r * 0.84, cy + r * 0.05, r * 0.1, r * 0.2, 0, 0, 7); x.ellipse(cx + r * 0.84, cy + r * 0.05, r * 0.1, r * 0.2, 0, 0, 7); x.fill();
}
// v82: plakaty emerytowanego bossa – złoto na granacie, Łysy w ciemnych okularach i ze złotym łańcuchem
const put = (x, text, cx, y, w, size, font = 'bold') => { // napis po angielsku, zmniejszony do szerokości w
  const t = trWorld(text), set = (px) => { x.font = `${font} ${px}px system-ui, sans-serif`; }; set(size);
  const m = x.measureText(t).width; if (m > w) set(Math.floor(size * w / m)); x.fillText(t, cx, y);
};
export function bossHead(x, cx, cy, r) {
  baldHead(x, cx, cy, r);
  x.fillStyle = '#0b0f17'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * r * 0.32, cy - r * 0.04, r * 0.26, r * 0.18, 0, 0, 7); x.fill(); }
  x.fillRect(cx - r * 0.8, cy - r * 0.12, r * 1.6, r * 0.07);
  x.fillStyle = 'rgba(255,255,255,.35)'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * r * 0.32 - r * 0.08, cy - r * 0.1, r * 0.09, r * 0.04, -0.4, 0, 7); x.fill(); }
}
export function drawBossPoster(x, w, h) { // 512 × 724
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#16213a'); g.addColorStop(1, '#080c16'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.save(); x.beginPath(); x.rect(26, 150, w - 52, 366); x.clip(); x.translate(w / 2, 330); // promienie za głową
  for (let k = 0; k < 24; k += 2) { x.fillStyle = 'rgba(212,160,23,.22)'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 420, k * Math.PI / 12, (k + 1) * Math.PI / 12); x.closePath(); x.fill(); }
  x.fillStyle = '#33415c'; x.beginPath(); x.ellipse(0, 235, 215, 105, 0, 0, 7); x.fill(); // marynarka
  x.fillStyle = '#f8fafc'; x.beginPath(); x.moveTo(-60, 130); x.lineTo(60, 130); x.lineTo(0, 230); x.closePath(); x.fill();
  x.fillStyle = '#d8ad8a'; x.fillRect(-50, 90, 100, 52);
  x.strokeStyle = '#facc15'; x.lineWidth = 11; x.setLineDash([13, 5]); x.beginPath(); x.arc(0, 92, 84, 0.35, Math.PI - 0.35); x.stroke(); x.setLineDash([]);
  x.restore(); bossHead(x, w / 2, 300, 118);
  x.strokeStyle = '#d4a017'; x.lineWidth = 8; x.strokeRect(18, 18, w - 36, h - 36);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#facc15'; put(x, 'ŁYSY', w / 2, 138, w - 90, 124, '900');
  x.fillStyle = '#facc15'; x.fillRect(26, 516, w - 52, 84); x.fillStyle = '#0b1220'; put(x, 'EMERYTOWANY BOSS', w / 2, 579, w - 90, 60, '900');
  x.fillStyle = '#e5e7eb'; put(x, 'Kiedyś to miasto było moje', w / 2, 660, w - 90, 38);
}
let _boss; const bossTex = () => (_boss ||= canvasTex(512, 724, drawBossPoster));
const heirTex = () => canvasTex(512, 724, (x, w, h) => { // kartka „szukam następcy”
  x.fillStyle = '#efe3c4'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(120,80,30,${0.03 + (i % 4) * 0.015})`; x.beginPath(); x.arc((i * 137) % w, (i * 211) % h, 20 + (i * 29) % 60, 0, 7); x.fill(); }
  x.strokeStyle = '#3f2a14'; x.lineWidth = 8; x.strokeRect(22, 22, w - 44, h - 44);
  x.textAlign = 'center'; x.fillStyle = '#3f2a14'; put(x, 'SZUKAM', w / 2, 132, w - 90, 104, '900'); put(x, 'NASTĘPCY', w / 2, 226, w - 90, 104, '900');
  bossHead(x, w / 2, 372, 104);
  x.fillStyle = '#7f1d1d'; put(x, 'Oklej pięć miast', w / 2, 568, w - 90, 46);
  x.fillStyle = '#3f2a14'; put(x, 'Nagroda: miasto i traktor', w / 2, 622, w - 90, 40);
  put(x, 'Pytaj w willi w Cichej Kniei', w / 2, 672, w - 90, 32);
});
const blankTex = () => canvasTex(512, 683, (x, w, h) => {
  x.fillStyle = '#e7e5e4'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${120 + (i * 37) % 90},${110 + (i * 53) % 80},${100 + (i * 29) % 70},.18)`; x.fillRect((i * 97) % w, (i * 151) % h, 60 + (i * 31) % 120, 30 + (i * 17) % 80); } // stare, zdarte resztki
  x.strokeStyle = '#a8a29e'; x.setLineDash([18, 12]); x.lineWidth = 6; x.strokeRect(40, 40, w - 80, h - 80);
  x.fillStyle = '#78716c'; x.font = 'bold 52px system-ui, sans-serif'; x.textAlign = 'center';
  x.fillText('MIEJSCE', w / 2, h / 2 - 30); x.fillText('NA PLAKAT', w / 2, h / 2 + 34);
  x.font = '30px system-ui, sans-serif'; x.fillText('wynajem', w / 2, h / 2 + 90);
});
const bannerTex = (text, w = 2048, h = 300) => canvasTex(w, h, (x) => {
  x.fillStyle = '#101a30'; x.fillRect(0, 0, w, h);
  x.strokeStyle = '#d4a017'; x.lineWidth = 14; x.strokeRect(22, 22, w - 44, h - 44);
  x.fillStyle = '#facc15'; x.textAlign = 'center'; x.textBaseline = 'middle';
  put(x, text, w / 2 + h * 0.4, h / 2 + 6, w - h * 1.7, Math.round(h * 0.56), '900');
  bossHead(x, h * 0.62, h * 0.47, h * 0.3);
});
const signTex = (text) => canvasTex(512, 256, (x, w, h) => {
  x.fillStyle = '#d9b77e'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(120,72,30,.18)'; x.fillRect(0, i * 29 + 6, w, 3); }
  x.strokeStyle = '#7c4a1e'; x.lineWidth = 12; x.strokeRect(6, 6, w - 12, h - 12);
  x.fillStyle = '#991b1b'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const words = trWorld(text).split(' '), lines = []; let cur = '';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; x.font = 'bold 54px system-ui, sans-serif'; if (x.measureText(t).width > w - 60 && cur) { lines.push(cur); cur = wd; } else cur = t; }
  lines.push(cur);
  const fs = lines.length > 2 ? 46 : 58; x.font = `bold ${fs}px system-ui, sans-serif`;
  lines.forEach((l, i) => x.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * fs * 1.05));
});
const mudTex = () => canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#5b4330'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 400; i++) { const r = 2 + (i * 7) % 9; x.fillStyle = i % 3 ? 'rgba(40,28,18,.25)' : 'rgba(120,92,62,.25)'; x.beginPath(); x.arc((i * 73) % w, (i * 131) % h, r, 0, 7); x.fill(); }
  // koleiny
  for (const cx of [0.27, 0.73]) { x.fillStyle = 'rgba(30,20,12,.45)'; x.fillRect(cx * w - 14, 0, 28, h); for (let k = 0; k < 16; k++) { x.fillStyle = 'rgba(20,14,8,.35)'; x.fillRect(cx * w - 12, k * 16 + 3, 24, 5); } }
}, true);
const paverTex = () => canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#9d917c'; x.fillRect(0, 0, w, h);
  for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) {
    const off = r % 2 ? 32 : 0; x.fillStyle = (r * 5 + c * 3 + 8) % 4 ? '#c8bca6' : '#b3a68e';
    x.fillRect(c * 64 + off + 2, r * 32 + 2, 60, 28);
  }
}, true);

// ---------------------------------------------------------------- klient
const QUOTE = '„Kiedyś to miasto było moje. Teraz jestem na emeryturze i szukam następcy. Oklej swoimi plakatami pięć miast, a dostaniesz moje błogosławieństwo, pieniądze i ukochany traktor. Słowo Łysego!”';

export class LysyClient {
  constructor(g) {
    this.g = g; const LY = this.LY = g.map.lysy; if (!LY) return;
    const loader = new THREE.TextureLoader();
    this.crewTex = POSTERS.map((src) => { const t = loader.load(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
    this.blankTex = blankTex();
    this.buildVilla();
    this.buildMud();
    this.buildBoards();
    this.buildNpc();
    this.fxList = [];
  }

  // ---------------------------------------------------------------- willa
  buildVilla() {
    const g = this.g, LY = this.LY, V = LY.villa, root = new THREE.Group();
    root.position.set(V.x, V.y, V.z);
    const st = new THREE.Group(); // statyczne bryły (pieczone w jedną siatkę)
    const WHITE = 0xf5f1ea, TRIM = 0x374151, WOOD = 0x8b5a2b, GLASS = 0x8ecae6, STONE = 0xb8b2a6, ROOF = 0x2f3640, GOLD = 0xd4a017, GREEN = 0x4d7c0f;
    const B = (w, h, d, c, x, y, z) => st.add(box(w, h, d, c, x, y, z));
    // --- willa: parter 26×14, piętro cofnięte, balkon, portyk z kolumnami
    B(26, 4.2, 14, WHITE, 0, 2.1, -18);
    B(26.6, 0.35, 14.6, TRIM, 0, 4.3, -18);                       // gzyms między piętrami
    B(23, 3.8, 11, WHITE, -1, 6.35, -19.5);                       // piętro
    B(24.2, 0.45, 12.4, ROOF, -1, 8.45, -19.5);                   // dach płaski z okapem
    B(3, 1.6, 2, STONE, 8, 9.2, -22);                             // komin
    B(12, 0.12, 2.6, TRIM, -1, 4.45, -12.7);                      // balkon (płyta na gzymsie)
    for (let k = -5.5; k <= 3.5; k += 0.6) B(0.06, 1.0, 0.06, GOLD, k, 5.05, -11.5);   // balustrada balkonu
    B(12, 0.08, 0.1, GOLD, -1, 5.55, -11.5);
    // okna: parter (duże przeszklenia), piętro, boki
    const win = (w, h, x, y, z, side = false) => { B(side ? 0.1 : w + 0.3, h + 0.3, side ? w + 0.3 : 0.1, TRIM, x, y, z); st.add(box(side ? 0.12 : w, h, side ? w : 0.12, GLASS, x + (side ? Math.sign(x) * 0.02 : 0), y, z + (side ? 0 : 0.02))); };
    for (const x of [-10.5, -6.8, 6.8, 10.5]) win(2.6, 2.8, x, 2.1, -10.96);
    for (const x of [-10, 8]) win(2.4, 2.2, x, 6.3, -13.96);
    for (const z of [-21, -15]) { win(2.4, 2.4, 13.02, 2.1, z, true); win(2.4, 2.4, -13.02, 2.1, z, true); }
    for (const x of [-9, -3, 3, 9]) win(2.2, 2.4, x, 2.1, -25.02);
    // drzwi wejściowe (dwuskrzydłowe), portyk z 4 kolumnami, schody
    B(3, 3.2, 0.15, WOOD, 0, 1.6 + 0.3, -10.93); B(0.06, 3.2, 0.2, GOLD, 0, 1.9, -10.85);
    B(10, 0.4, 4, WHITE, 0, 4.1, -9.2); B(10.4, 0.15, 4.4, TRIM, 0, 4.35, -9.2);
    for (const x of [-4.4, -1.8, 1.8, 4.4]) { st.add(cyl(0.28, 0.32, 3.9, WHITE, x, 2.0, -7.6, 10)); B(0.8, 0.2, 0.8, STONE, x, 0.4, -7.6); }
    for (let k = 0; k < 3; k++) B(9 - k * 0.6, 0.15, 1.2, STONE, 0, 0.08 + k * 0.15, -6.6 - k * 0.9 + 1.2);
    B(10, 0.3, 4.6, STONE, 0, 0.15, -8.9);
    // --- garaże: 3 bramy na wschód (do podjazdu), lampki nad bramami
    const G = V.garage, gx = G.x - V.x, gz = G.z - V.z;
    B(G.w, G.h, G.d, WHITE, gx, G.h / 2, gz); B(G.w + 0.8, 0.35, G.d + 0.8, ROOF, gx, G.h + 0.15, gz);
    for (const dz of [-7, 0, 7]) {
      B(0.12, 2.9, 3.4, 0x4b5563, gx + G.w / 2 + 0.02, 1.45, gz + dz);
      for (let k = 0; k < 5; k++) B(0.14, 0.05, 3.3, 0x6b7280, gx + G.w / 2 + 0.03, 0.4 + k * 0.55, gz + dz);
      B(0.4, 0.15, 0.3, 0xfef3c7, gx + G.w / 2 + 0.2, 3.3, gz + dz);
    }
    // --- mur z kamienia z daszkiem, brama z bramką-łukiem i banerem
    for (const w of LY.walls) {
      const lx = w.x - V.x, lz = w.z - V.z;
      B(w.w, w.h, w.d, STONE, lx, w.h / 2, lz); B(w.w + 0.2, 0.18, w.d + 0.2, 0x8a8478, lx, w.h + 0.09, lz);
    }
    const gzF = V.wz;
    for (const sx of [-1, 1]) { B(1.2, 4.6, 1.2, STONE, sx * (V.gateW / 2 + 0.3), 2.3, gzF); { const ball = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), mat(GOLD)); ball.position.set(sx * (V.gateW / 2 + 0.3), 4.9, gzF); st.add(ball); } }
    B(V.gateW + 1.8, 0.5, 0.5, TRIM, 0, 4.85, gzF);
    // otwarte skrzydła bramy (kute pręty)
    for (const sx of [-1, 1]) {
      const leaf = new THREE.Group(); leaf.position.set(sx * V.gateW / 2, 0, gzF); leaf.rotation.y = sx * -1.35;
      for (let k = 0; k <= 10; k++) leaf.add(box(0.06, 2.2, 0.06, 0x111111, -sx * k * 0.55, 1.2, 0));
      leaf.add(box(5.7, 0.08, 0.08, 0x111111, -sx * 2.75, 2.25, 0)); leaf.add(box(5.7, 0.08, 0.08, 0x111111, -sx * 2.75, 0.3, 0));
      st.add(leaf);
    }
    // --- cyprysy wzdłuż podjazdu, lampy, żywopłot przed murem
    for (const sx of [-1, 1]) for (let z = -2; z <= 30; z += 8) { st.add(cyl(0.12, 0.15, 0.8, WOOD, sx * 8.5, 0.4, z)); const c = new THREE.Mesh(new THREE.ConeGeometry(0.9, 4.4, 7), mat(0x2f5d33)); c.position.set(sx * 8.5, 2.9, z); st.add(c); }
    for (const sx of [-1, 1]) for (const z of [2, 18]) { st.add(cyl(0.07, 0.09, 3.2, 0x1f2937, sx * 6.5, 1.6, z, 6)); st.add(box(0.4, 0.4, 0.4, 0xfef3c7, sx * 6.5, 3.35, z)); }
    for (const sx of [-1, 1]) B(V.wx - V.gateW / 2 - 2, 1.2, 1.2, 0x3f6b2a, sx * (V.wx + V.gateW / 2) / 2, 0.6, V.wz - 1.5);
    // --- fontanna
    { const F = V.fountain, fx = F.x - V.x, fz = F.z - V.z;
      st.add(cyl(2.3, 2.4, 0.7, STONE, fx, 0.35, fz, 12)); st.add(cyl(0.35, 0.45, 1.8, STONE, fx, 1.1, fz, 8)); st.add(cyl(1.0, 0.5, 0.3, STONE, fx, 2.0, fz, 10)); }
    // --- basen za willą i leżaki
    { const P = V.pool, px = P.x - V.x, pz = P.z - V.z;
      B(P.w + 1.4, 0.25, P.d + 1.4, 0xe7e2d6, px, 0.12, pz);
      for (const sx of [-1, 1]) { B(0.8, 0.25, 2, 0xffffff, px + sx * 3, 0.35, pz + P.d / 2 + 2.2); B(0.8, 0.6, 0.15, 0xffffff, px + sx * 3, 0.55, pz + P.d / 2 + 1.2); } }
    // --- trawnik, podjazd i plac przed garażami (bruk)
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(V.wx * 2 - 0.6, V.wz * 2 - 0.6), new THREE.MeshLambertMaterial({ color: 0x5f9a3f }));
    lawn.rotation.x = -Math.PI / 2; lawn.position.y = 0.03; lawn.receiveShadow = true; root.add(lawn);
    const pav = paverTex();
    const paved = (x0, x1, z0, z1) => { const t = pav.clone(); t.needsUpdate = true; t.repeat.set((x1 - x0) / 4, (z1 - z0) / 4); const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshLambertMaterial({ map: t })); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.06, (z0 + z1) / 2); m.receiveShadow = true; root.add(m); };
    paved(-6.5, 6.5, -11, V.wz + 2); paved(-22, -6.5, -9, 16); paved(6.5, 15, -9, 24); paved(-13, 13, -11, -6);
    { const P = V.pool, w = new THREE.Mesh(new THREE.PlaneGeometry(P.w, P.d), new THREE.MeshLambertMaterial({ color: 0x38bdf8, emissive: 0x0c4a6e })); w.rotation.x = -Math.PI / 2; w.position.set(P.x - V.x, 0.27, P.z - V.z); root.add(w);
      const F = V.fountain, fw = new THREE.Mesh(new THREE.CircleGeometry(2.0, 14), w.material); fw.rotation.x = -Math.PI / 2; fw.position.set(F.x - V.x, 0.72, F.z - V.z); root.add(fw); }
    const baked = bake(st); baked.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); root.add(baked);
    // --- wielki baner na willi i mniejszy nad bramą
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(15, 2.2), new THREE.MeshLambertMaterial({ map: bannerTex('BOSS NA EMERYTURZE') }));
    ban.position.set(-1, 6.55, -13.9); root.add(ban);
    for (const sx of [-1, 1]) root.add(box(0.08, 0.08, 0.6, 0x111111, -1 + sx * 7.3, 7.6, -14.2)); // linki
    const ban2 = new THREE.Mesh(new THREE.PlaneGeometry(V.gateW + 1, 1.35), new THREE.MeshLambertMaterial({ map: bannerTex('SZUKAM NASTĘPCY', 1536, 200), side: THREE.DoubleSide }));
    ban2.position.set(0, 5.75, gzF + 0.3); root.add(ban2);
    // plakat bossa na ścianie garażu (od strony podjazdu)
    { const G2 = V.garage; const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4), new THREE.MeshLambertMaterial({ map: bossTex() })); pl.position.set(G2.x - V.x + G2.w / 2 + 0.03, 2.1, G2.z - V.z - G2.d / 2 + 1.4); pl.rotation.y = Math.PI / 2; root.add(pl); }
    g.scene.add(root); this.villa = root;
    // --- auta sportowe przed garażami (stoją, nie da się nimi jeździć)
    LY.cars.forEach((c, i) => {
      const o = buildVehicle({ id: 'lysy_car' + i, team: 'deco', kind: 'car', body: c.body, paint: c.paint });
      o.position.set(c.x, c.y, c.z); o.rotation.y = c.yaw; g.scene.add(o);
    });
  }

  // ---------------------------------------------------------------- błotnista droga, tabliczki, plakaty na drzewach
  buildMud() {
    const g = this.g, LY = this.LY, map = g.map, pts = LY.mud;
    // próbki co 2 m wzdłuż drogi (od krawędzi asfaltu obwodnicy)
    const S = [];
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az);
      for (let s = 0; s < L; s += 2) S.push({ x: ax + (bx - ax) * s / L, z: az + (bz - az) * s / L, d: acc + s });
      acc += L;
    }
    S.push({ x: pts[pts.length - 1][0], z: pts[pts.length - 1][1], d: acc });
    const start = S.findIndex((q) => q.d > 5);
    const pos = [], uv = [], idx = [];
    for (let k = start; k < S.length; k++) {
      const a = S[Math.max(start, k - 1)], b = S[Math.min(S.length - 1, k + 1)], q = S[k];
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const w = 3.1 + Math.sin(q.d * 0.37) * 0.35 + 3.2 * Math.exp(-(q.d - S[start].d) / 2.6); // v65: wyjazd na szosę rozszerza się łukiem
      for (const s of [-1, 1]) {
        const x = q.x - dz * w * s, z = q.z + dx * w * s;
        pos.push(x, heightAt(map, x, z) + 0.07, z); uv.push(s < 0 ? 0 : 1, q.d / 6.5);
      }
      if (k > start) { const n = (k - start) * 2; idx.push(n - 2, n - 1, n, n - 1, n + 1, n); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const mud = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: mudTex(), polygonOffset: true, polygonOffsetFactor: -2 }));
    mud.receiveShadow = true; g.scene.add(mud);
    // kałuże
    const pm = new THREE.MeshLambertMaterial({ color: 0x3b3a36, emissive: 0x101418, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -4 });
    for (let k = start + 6; k < S.length - 4; k += 9) {
      const q = S[k], pud = new THREE.Mesh(new THREE.CircleGeometry(1, 10), pm);
      pud.rotation.x = -Math.PI / 2; pud.scale.set(1.2 + (k % 3) * 0.5, 0.7 + (k % 2) * 0.4, 1);
      pud.position.set(q.x + ((k * 7) % 3 - 1) * 0.8, heightAt(map, q.x, q.z) + 0.1, q.z); g.scene.add(pud);
    }
    // tabliczki Łysego na palikach
    for (const s of LY.signs) {
      const o = new THREE.Group(); o.position.set(s.x, s.y, s.z); o.rotation.y = s.rot;
      o.add(box(0.12, 1.6, 0.12, 0x6b4423, 0, 0.8, 0));
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), new THREE.MeshLambertMaterial({ map: signTex(s.text), side: THREE.DoubleSide }));
      pl.position.set(0, 1.55, 0.08); o.add(pl);
      g.scene.add(o);
    }
    // plakaty przybite do drzew (strona plakatu do drogi)
    const pmats = { boss: new THREE.MeshLambertMaterial({ map: bossTex() }), heir: new THREE.MeshLambertMaterial({ map: heirTex() }) };
    const pgeo = new THREE.PlaneGeometry(0.62, 0.875);
    for (const t of LY.treePosters) {
      const pl = new THREE.Mesh(pgeo, pmats[t.kind]);
      const off = 0.26 * t.s + 0.05;
      pl.position.set(t.x + Math.sin(t.rot) * off, t.y + 1.75, t.z + Math.cos(t.rot) * off); pl.rotation.y = t.rot;
      g.scene.add(pl);
    }
  }

  // ---------------------------------------------------------------- billboardy
  buildBoards() {
    const g = this.g, LY = this.LY;
    this.boards = [];
    const pav = paverTex();
    for (const b of LY.boards) {
      const root = new THREE.Group(); root.position.set(b.x, b.y, b.z); root.rotation.y = Math.atan2(b.fx, b.fz);
      const st = new THREE.Group(), B = (w, h, d, c, x, y, z) => st.add(box(w, h, d, c, x, y, z));
      const STEEL = 0x6b7280, DARK = 0x1f2937, CONC = 0x9ca3af, YEL = 0xfacc15;
      const H = SH.BOARD_H, W = SH.BOARD_W, Y0 = SH.BOARD_BOTTOM, P = SH.PLINTH;
      B(P.u * 2, P.h, P.v1 - P.v0, CONC, 0, P.h / 2, (P.v0 + P.v1) / 2);              // cokół
      for (const sx of [-1, 1]) B(0.4, Y0 + H + 0.2, 0.4, STEEL, sx * 2.3, (Y0 + H + 0.2) / 2, -0.45); // nogi
      B(W + 0.5, H + 0.5, 0.25, DARK, 0, Y0 + H / 2, -0.2);                            // tył tablicy
      B(W + 0.6, 0.18, 0.3, 0xe5e7eb, 0, Y0 - 0.1, 0); B(W + 0.6, 0.18, 0.3, 0xe5e7eb, 0, Y0 + H + 0.1, 0); // rama
      B(0.18, H + 0.4, 0.3, 0xe5e7eb, -W / 2 - 0.2, Y0 + H / 2, 0); B(0.18, H + 0.4, 0.3, 0xe5e7eb, W / 2 + 0.2, Y0 + H / 2, 0);
      // pomost z kratownicy, wsporniki, barierka (przerwa przy drabinie)
      const pv = (SH.PLAT_V0 + SH.PLAT_V1) / 2 - 0.2, pd = SH.PLAT_V1 - SH.PLAT_V0 + 0.6;
      B(SH.PLAT_U * 2, 0.12, pd, 0x4b5563, 0, SH.PLAT_H - 0.06, pv);
      for (const sx of [-2.3, 2.3]) { const s = box(0.12, 0.12, 1.9, STEEL, sx, SH.PLAT_H - 0.6, 0.45); s.rotation.x = -0.55; st.add(s); }
      const RV = SH.PLAT_V1 + 0.05;
      for (let u = -SH.PLAT_U; u <= SH.PLAT_U + 0.01; u += 0.9) if (Math.abs(u - SH.LADDER_U) > 0.5) B(0.06, 1.05, 0.06, YEL, u, SH.PLAT_H + 0.52, RV);
      B(SH.LADDER_U - 0.45 + SH.PLAT_U, 0.06, 0.06, YEL, (-SH.PLAT_U + SH.LADDER_U - 0.45) / 2, SH.PLAT_H + 1.05, RV);
      for (const sx of [-1, 1]) B(0.06, 0.06, pd, YEL, sx * SH.PLAT_U, SH.PLAT_H + 1.05, pv);
      // drabina (od ziemi do pomostu, poręcze wystają ponad pomost)
      const LV = SH.LADDER_RAIL_V, LH = SH.PLAT_H + 1.1;
      for (const sx of [-1, 1]) B(0.07, LH, 0.07, 0xd1d5db, SH.LADDER_U + sx * 0.26, LH / 2, LV);
      for (let y = 0.3; y < SH.PLAT_H + 0.1; y += 0.3) B(0.5, 0.045, 0.045, 0xd1d5db, SH.LADDER_U, y, LV);
      // reflektory nad plakatem
      for (const sx of [-1, 1]) { B(0.08, 0.08, 1.2, DARK, sx * 1.8, Y0 + H + 0.4, 0.4); B(0.5, 0.25, 0.35, DARK, sx * 1.8, Y0 + H + 0.35, 1.0); }
      // plac: ławki i klomby
      const pz = b.plaza, cx = (pz.x0 + pz.x1) / 2 - b.x, cz = (pz.z0 + pz.z1) / 2 - b.z;
      const loc = (x, z) => ({ u: x * b.tx + z * b.tz, v: x * b.fx + z * b.fz });
      const c0 = loc(cx, cz);
      for (const s of [-1, 1]) { B(2.4, 0.12, 0.6, 0x8b5a2b, c0.u + s * 6.5, 0.5, c0.v + 7); B(2.4, 0.5, 0.12, 0x8b5a2b, c0.u + s * 6.5, 0.8, c0.v + 7.3); B(0.12, 0.45, 0.5, DARK, c0.u + s * 6.5 - 1, 0.22, c0.v + 7); B(0.12, 0.45, 0.5, DARK, c0.u + s * 6.5 + 1, 0.22, c0.v + 7); }
      for (const s of [-1, 1]) { st.add(cyl(1.4, 1.5, 0.5, 0x78716c, c0.u + s * 9, 0.25, c0.v - 2, 10)); st.add(cyl(1.25, 1.25, 0.12, 0xdb2777, c0.u + s * 9, 0.55, c0.v - 2, 10)); }
      const baked = bake(st); baked.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); root.add(baked);
      // posadzka placu (bruk)
      { const t = pav.clone(); t.needsUpdate = true; const w = pz.x1 - pz.x0 + 3, d = pz.z1 - pz.z0 + 3; t.repeat.set(w / 4, d / 4);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -1 })); m.rotation.x = -Math.PI / 2; m.position.set((pz.x0 + pz.x1) / 2, b.y + 0.04, (pz.z0 + pz.z1) / 2); m.receiveShadow = true; g.scene.add(m); }
      // plakat (3 : 4) – pusty albo plakat ekipy
      const poster = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshLambertMaterial({ map: this.blankTex }));
      poster.position.set(0, Y0 + H / 2, 0.02); root.add(poster);
      const glue = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); // błysk przy zawieszeniu
      glue.position.set(0, Y0 + H / 2, 0.04); root.add(glue);
      const tag = textSprite(`Billboard · ${b.town}`, { size: 34, color: '#fde68a', scale: 0.5, world: true }); tag.position.set(0, Y0 + H + 1.6, 0); root.add(tag);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 120, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      beam.position.set(0, Y0 + H + 2 + 60, 0); beam.visible = false; root.add(beam);
      g.scene.add(root);
      this.boards.push({ b, root, poster, glue, beam, tag, on: -1, flash: 0 });
    }
  }

  // ---------------------------------------------------------------- Łysy
  buildNpc() {
    const g = this.g, n = this.LY.npc;
    const o = buildCharacter('civ', { seed: 1717, bald: true, look: { Skin: 0xe8b796, Hair: 0xe8b796, Shirt: 0x111827, Pants: 0x1f2937, Shoes: 0xf5f5f4, Accent: 0xe4e1d8 }, spec: { sex: 'm', outfit: 'jacket', glasses: 0, pack: 0 } });
    setCharacterWeapon(o, null); o.add(blobShadow(1, 1));
    o.scale.setScalar(0.935); // pół głowy niższy od zwykłej postaci
    o.position.set(n.x, n.y ?? heightAt(g.map, n.x, n.z), n.z); o.rotation.y = n.yaw;
    const t1 = textSprite('Łysy', { size: 34, color: '#e5b1b0', scale: 0.32 }); t1.position.y = 2.65; o.add(t1);
    if (g.team === 'thieves') { const t2 = textSprite('[E] rozmowa', { size: 26, color: '#f1e7bd', scale: 0.23 }); t2.position.y = 2.1; o.add(t2); }
    g.scene.add(o); g.baseNpcs.push({ obj: o, b: { team: 'civ', npc: n } });
    this.npc = o;
  }

  get lc() { return this.g.snap?.ly; }        // wspólny stan: st, b (np. „01000”), hg (trwające wieszanie / zrywanie)
  posted(i) { const s = this.lc?.b; return !!s && s[i] === '1'; }
  get war() { return !!this.lc?.w; }          // v82: tryb z ekipami – k: co wie moja ekipa, t: co wisi (null = daleko), −1 = pusto
  shown(i) { const lc = this.lc; return this.war ? lc.t[i] ?? lc.k[i] : this.posted(i) ? 0 : -1; } // czyj plakat narysować
  mineAt(i) { return this.lc.k[i] === this.g.crew; }

  // ---------------------------------------------------------------- co klatkę
  update(dt, now) {
    if (!this.LY) return;
    const g = this.g, lc = this.lc || {}, thief = g.team === 'thieves';
    for (const B of this.boards) {
      const on = this.shown(B.b.i), fresh = this.war && !B.near; // fresh: gracz dopiero podjechał, plakat mógł wisieć już dawno
      B.near = this.war && lc.t[B.b.i] != null;
      if (on !== B.on) {
        B.on = on; B.poster.material.map = this.crewTex[on] || this.blankTex; B.poster.material.needsUpdate = true;
        if (B.init && !fresh) { B.flash = 1; const d = dist(g.me.x, g.me.z, B.b.x, B.b.z); if (d < 120) { sfx.playCash(); g.effects.sparks(B.b.x + B.b.fx, B.b.y + SH.BOARD_BOTTOM + 3, B.b.z + B.b.fz, 30, 6); } }
      }
      B.init = true;
      if (B.flash > 0) { B.flash = Math.max(0, B.flash - dt * 1.5); B.glue.material.opacity = B.flash * 0.8; }
      const hg = (lc.hg || []).find((h) => h.b === B.b.i);
      // promień: złodzieje – billboardy do oklejenia; policja – trwające wieszanie
      B.beam.visible = this.war ? lc.st === 1 && !this.mineAt(B.b.i) : thief ? lc.st === 1 && on < 0 : !!hg && !hg.tr;
      if (B.beam.visible) { B.beam.material.color.setHex(thief ? 0x22c55e : 0xef4444); B.beam.material.opacity = 0.22 + 0.12 * Math.sin(now * 4); }
    }
    if (this.war) this.look(now);
  }

  // v82: cudzy plakat, którego ekipa nie ma na mapie, jest w kadrze – powiedz serwerowi (on sprawdza ściany)
  look(now) {
    if (now < (this.lookAt || 0)) return; this.lookAt = now + 0.4;
    const g = this.g, lc = this.lc, cam = g.camera;
    for (const { b } of this.boards) {
      const o = lc.t[b.i]; if (o == null || o < 0 || o === g.crew || o === lc.k[b.i] || dist(g.me.x, g.me.z, b.x, b.z) > SH.SEE_R) continue;
      const v = new THREE.Vector3(b.x, b.y + SH.BOARD_BOTTOM + SH.BOARD_H / 2, b.z).project(cam);
      if (v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95) g.net.send({ t: 'lysy', a: 'seen', b: b.i });
    }
  }

  // Wysokość postaci na pomoście/drabinie – bez animacji skoku
  elevated(x, z, y) {
    for (const B of this.boards) { const b = B.b; if (Math.abs(x - b.x) < 6 && Math.abs(z - b.z) < 6 && y > b.y + 0.2 && y <= b.y + SH.PLAT_H + 0.3) return true; }
    return false;
  }

  onFx(m) {
    if (m.k === 'poster') return true;
    if (m.k !== 'lysyGift') return false;
    const g = this.g, d = dist(g.me.x, g.me.z, m.x, m.z), y = heightAt(g.map, m.x, m.z);
    if (d < 150) { sfx.playCash(); for (let k = 0; k < 4; k++) setTimeout(() => g.effects.sparks(m.x, y + 2.5, m.z, 40, 7), k * 250); }
    return true;
  }

  // ---------------------------------------------------------------- [E]
  context() {
    const g = this.g, LY = this.LY; if (!LY) return null;
    const lc = this.lc || {}, me = g.me, thief = g.team === 'thieves';
    if (me.ladder) return { text: 'Drabina: do przodu – w górę, do tyłu – w dół, ‹jump› – zeskocz' };
    if (me.perch) {
      const b = me.perch;
      const hg = (lc.hg || []).find((h) => h.b === b.i);
      if (hg) return { text: hg.pid === g.myId ? (hg.tr ? 'Zrywasz plakat… nie schodź z pomostu!' : 'Wieszasz plakat… nie schodź z pomostu!') : 'Ktoś pracuje przy plakacie' };
      if (this.war) return this.warBoard(b, lc);
      const on = this.posted(b.i);
      if (thief) {
        if (on) return { text: `Wasz plakat wisi (${b.town}) · zejście: wejdź na drabinę tyłem do tablicy` };
        if (lc.st !== 1) return { text: lc.st === 0 ? 'Najpierw weź plakaty od Łysego (willa w lesie Cicha Knieja)' : 'Plakat? Misja Łysego jest już zakończona' };
        return { text: `[E] Powieś plakat (${g.setup.lysyHangSec ?? 10} s)`, action: () => g.net.send({ t: 'lysy', a: 'hang' }) };
      }
      if (on && lc.st !== 3) return { text: `[E] Zerwij plakat (${g.setup.lysyTearSec ?? 4} s)`, action: () => g.net.send({ t: 'lysy', a: 'hang' }) };
      return { text: on ? 'Za późno – złodzieje odebrali już nagrodę' : 'Pusta tablica · zejście: wejdź na drabinę tyłem do tablicy' };
    }
    const n = LY.npc;
    if (dist(me.x, me.z, n.x, n.z) < NPC_R) {
      if (!thief) return g.snap?.me?.lt ? { text: '[E] Łysy – odbierz traktor za powstrzymanie jego ludzi', action: () => g.net.send({ t: 'lysy', a: 'accept' }) } // v27
        : { text: 'Łysy: „Panie władzo, ja już na emeryturze, tylko róże hoduję”.' };
      if (this.war && lc.pz === 1) return { text: '[E] Łysy – odbierz pieniądze i traktor za 5 miast', action: () => g.net.send({ t: 'lysy', a: 'accept' }) };
      if (this.war && lc.st) return { text: lc.pz === 2 ? 'Łysy: „Błogosławieństwo już macie. Teraz pilnujcie miast!”' : `Łysy: „Macie ${this.warCount()} z 5 miast. Wróćcie, gdy będą wasze wszystkie naraz.”` };
      if (lc.st === 2) return { text: '[E] Łysy – odbierz pieniądze i ukochany traktor', action: () => g.net.send({ t: 'lysy', a: 'accept' }) };
      if (lc.st === 3) return { text: `Łysy: „Jak tam traktorek? Następna robota za ${fmtWait(lc.cd || 0)}”.` };
      return { text: '[E] Łysy – zlecenie „W Cichej Kniei”', action: () => this.open() };
    }
    return null;
  }

  // ---------------------------------------------------------------- okno zlecenia
  open() {
    const g = this.g; document.exitPointerLock?.(); g.mouseDown = false; g.modalKind = 'lysy';
    this.render();
    $('missionModal').classList.remove('hidden');
  }
  render() {
    const g = this.g, lc = this.lc || {}, S = g.setup;
    $('missionModal').querySelector('h2').textContent = 'W Cichej Kniei';
    if (this.war) return this.renderWar(S);
    let status, can = false;
    if (lc.st === 3) status = `Plakaty wiszą, nagroda wydana. Następne zlecenie za ${fmtWait(lc.cd || 0)}.`;
    else if (lc.st === 2) status = 'Wszystko wisi! Zamknij okno i odbierz nagrodę [E].';
    else if (lc.st === 1) status = 'Ktoś z twojej drużyny już rozwiesza plakaty.';
    else if (lc.cd > 0) status = `Łysy czeka na nowe plakaty z drukarni – wróć za ${fmtWait(lc.cd)}.`;
    else { status = 'Łysy czeka na odpowiedź. Bierzesz?'; can = true; }
    $('missionBody').innerHTML = `<p class="mission-quote">${QUOTE}</p>
      <ul class="mission-list"><li>Billboardy: <b>Jastrzębie Miasto, Zielone Pola, Strefa Przemysłowa, Ciche Wzgórza, Słoneczna Dolina</b> – na placu w każdym mieście (zielone promienie, mapa [M])</li>
      <li>Idź prosto na drabinę – sam się po niej wspinasz, <b>[E]</b> przy tablicy – wieszanie plakatu (${S.lysyHangSec ?? 10} s, nie schodź z pomostu)</li>
      <li>Policja dostaje cynk, gdy wjedziesz do miasta z billboardem, i przy każdym wieszaniu – może wejść na pomost i zerwać plakat</li>
      <li>Nagroda: <b>${fmtM(S.lysyReward ?? 25000)}</b> i <b>traktor Łysego</b> dla szefa misji</li></ul>
      <p class="mission-status ${can ? 'ok' : ''}">${status}</p>`;
    const btn = $('missionAccept'); btn.disabled = !can;
    btn.onclick = () => { g.net.send({ t: 'lysy', a: 'accept' }); g.closeMission(); };
  }

  // ---------------------------------------------------------------- HUD
  // panel misji: { title, pct, html } albo null
  panel() {
    if (this.war) return this.warPanel();
    const g = this.g, lc = this.lc; if (!this.LY || !lc || (lc.st !== 1 && lc.st !== 2)) return null;
    const n = [...(lc.b || '')].filter((c) => c === '1').length, pol = g.team === 'police';
    const list = this.LY.boards.map((b) => `${this.posted(b.i) ? '<b class="ok">✓</b>' : '–'} ${b.town}`).join(' · ');
    if (pol) return { title: '{alarm} PLAKATY KAPTURÓW', pct: n / 5, html: `Ludzie Łysego oklejają billboardy (${n}/5 wisi). Cynki pokażą, gdzie są – wejdź na pomost i zerwij plakat [E].<br>${list}` };
    if (lc.st === 2) return { title: 'W CICHEJ KNIEI', pct: 1, html: 'Wszystkie plakaty wiszą! <b>Wracaj do Łysego</b> do willi w lesie Cicha Knieja po nagrodę.' };
    return { title: 'W CICHEJ KNIEI', pct: n / 5, html: `Plakaty: ${n}/5 · ${list}<br>Policja dostaje cynk po twoim wjeździe do miasta i przy wieszaniu.` };
  }
  // ---------------------------------------------------------------- v82: wojna gangów
  warCount() { return this.lc.k.filter((o) => o === this.g.crew).length; }
  warBoard(b, lc) {
    const g = this.g, o = lc.t[b.i] ?? -1, wait = lc.sh[b.i];
    if (o === g.crew) return { text: `Wasz plakat wisi (${b.town}) · zejście: wejdź na drabinę tyłem do tablicy` };
    if (!lc.st) return { text: 'Najpierw weź plakaty od Łysego (willa w lesie Cicha Knieja)' };
    if (wait > 0) return { text: `Klej jeszcze nie wysechł. Ten plakat zakleisz za ${wait} s` };
    const sec = g.setup.lysyHangSec ?? 10, action = () => g.net.send({ t: 'lysy', a: 'hang' });
    return { text: o < 0 ? `[E] Powieś plakat (${sec} s)` : `[E] Zaklej plakat ekipy ${CREWS[o].name} (${sec} s)`, action };
  }
  renderWar(S) {
    const lc = this.lc;
    $('missionBody').innerHTML = `<p class="mission-quote">${QUOTE}</p>
      <ul class="mission-list"><li>Billboardy: <b>Jastrzębie Miasto, Zielone Pola, Strefa Przemysłowa, Ciche Wzgórza, Słoneczna Dolina</b> – na placu w każdym mieście (zielone promienie, mapa [M])</li>
      <li>Za każdy wasz plakat każdy z ekipy dostaje <b>${fmtM(lc.rate || S.turfPay)}</b> co ${S.turfPaySec / 60} min. Mniejsza ekipa dostaje na osobę więcej.</li>
      <li>Plakat rywali zaklejasz swoim. Świeżego nie da się ruszyć przez ${S.turfShieldSec} s.</li>
      <li>Plakatów rywali nie ma na mapie, dopóki ktoś z was ich nie zobaczy</li>
      <li>Wszystkie 5 miast naraz: <b>${fmtM(S.turfBonus)}</b> do podziału i <b>traktor Łysego</b> dla każdego (raz na rundę)</li></ul>
      <p class="mission-status ${lc.st ? '' : 'ok'}">${lc.st ? 'Twoja ekipa ma już plakaty.' : 'Łysy czeka na odpowiedź. Bierzesz?'}</p>`;
    const btn = $('missionAccept'); btn.disabled = !!lc.st;
    btn.onclick = () => { this.g.net.send({ t: 'lysy', a: 'accept' }); this.g.closeMission(); };
  }
  warPanel() {
    const g = this.g, lc = this.lc; if (!lc.st) return null;
    const n = this.warCount(), S = g.setup;
    const list = this.LY.boards.map((b) => { const o = lc.k[b.i]; return `<b style="color:${CREWS[o]?.color || '#9ca2aa'}">${o === g.crew ? '✓' : o < 0 ? '–' : '✗'}</b> ${b.town}${o >= 0 && o !== g.crew ? ` · <span style="color:${CREWS[o].color}">${CREWS[o].name}</span>` : ''}`; }).join('<br>');
    const pay = n ? `Każdy z was: ${fmtM(lc.rate * n)} co ${S.turfPaySec / 60} min · następna wypłata za ${fmtWait(lc.nx ?? 0)}` : 'Powieś plakat, żeby zarabiać na mieście.';
    return { title: 'STREFY WPŁYWÓW', pct: n / 5, html: `${list}<br>${lc.pz === 1 ? '<b>5 miast zdobyte! Jedźcie do Łysego</b> po pieniądze i traktor.' : pay}` };
  }
  // tablice na mapie: kolor ekipy, której plakat widziała moja ekipa; jasna = nic nie wiadomo
  warMap(ctx, at, k, lc, full) {
    for (const b of this.LY.boards) at(b.x, b.z, () => {
      const o = lc.k[b.i], r = (o < 0 ? 4 : 6.5) * (full ? 1.25 : 1) * k; ctx.globalAlpha = o < 0 && !lc.st ? 0.55 : 1;
      ctx.fillStyle = CREWS[o]?.color || '#e5e8eb'; ctx.strokeStyle = '#000000'; ctx.lineWidth = 1.2 * k;
      ctx.fillRect(-r, -r, r * 2, r * 2); ctx.strokeRect(-r, -r, r * 2, r * 2);
      if (o >= 0) { const w = r * 0.62; ctx.fillStyle = '#0f1218'; ctx.beginPath(); ctx.moveTo(-w, w * 0.7); ctx.lineTo(-w, -w * 0.5); ctx.lineTo(-w * 0.45, 0); ctx.lineTo(0, -w * 0.85); ctx.lineTo(w * 0.45, 0); ctx.lineTo(w, -w * 0.5); ctx.lineTo(w, w * 0.7); ctx.closePath(); ctx.fill(); } // korona z plakatów
      ctx.globalAlpha = 1;
    });
  }

  // pasek wieszania / zrywania (moje): { title, pr, text } albo null
  bar() {
    const g = this.g, h = (this.lc?.hg || []).find((q) => q.pid === g.myId); if (!h) return null;
    const b = this.LY.boards[h.b], dur = h.tr ? (g.setup.lysyTearSec ?? 4) : (g.setup.lysyHangSec ?? 10);
    return { title: h.tr ? 'ZRYWANIE PLAKATU' : 'WIESZANIE PLAKATU', pr: h.pr, text: `${b.town} – ${Math.floor(h.pr * dur)} / ${dur} s · nie schodź z pomostu!` };
  }
  // mapa: ikony billboardów i willi
  drawMap(ctx, P, inView, upright, k, full, PIN = 15 * k) {
    const g = this.g, LY = this.LY, lc = this.lc || {}; if (!LY) return;
    const at = (x, z, fn) => { const [ex, ey] = P(x, z); if (inView(ex, ey)) upright(ex, ey, fn); };
    // błotnista droga
    ctx.strokeStyle = '#605347'; ctx.lineWidth = 3 * k; ctx.lineCap = 'round'; ctx.beginPath();
    LY.mud.forEach(([x, z], i) => { const q = P(x, z); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.stroke();
    // v21: billboardy = małe kwadraty (zielony – plakat wisi), Łysy = ikona misji
    if (this.war) this.warMap(ctx, at, k, lc, full);
    const active = lc.st === 1 || lc.st === 2;
    if (!this.war) for (const b of LY.boards) at(b.x, b.z, () => {
      const r = 3.2 * k; ctx.globalAlpha = active ? 1 : 0.55; ctx.fillStyle = this.posted(b.i) ? '#7bb686' : '#d5ab7c'; ctx.strokeStyle = '#000000'; ctx.lineWidth = 1.2 * k;
      ctx.fillRect(-r, -r, r * 2, r * 2); ctx.strokeRect(-r, -r, r * 2, r * 2); ctx.globalAlpha = 1;
    });
    if (g.team === 'thieves') at(LY.npc.x, LY.npc.z, () => pin(ctx, 'misja', PIN * MISSION_PIN, { alpha: (this.war ? !lc.st || lc.pz === 1 : (lc.st === 0 && !lc.cd) || lc.st === 2) ? 1 : 0.6 }));
    else if (g.snap?.me?.lt) at(LY.npc.x, LY.npc.z, () => pin(ctx, 'misja', PIN * MISSION_PIN)); // v27: policjant może odebrać traktor
  }
}
