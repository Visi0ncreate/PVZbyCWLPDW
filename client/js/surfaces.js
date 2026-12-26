// v81: faktury drobnych dodatków mapy. Bryły w jednym kolorze (skrzynki, ławki, kosze, bramy, boje, dystrybutory…) dostają
// powierzchnię: drewno, malowany metal, beton albo plastik. Cztery kafelkowe faktury siedzą w kanałach R, G, B, A jednej tekstury,
// a każdy wierzchołek mówi, której użyć (surf) i gdzie na niej leży (duv, w kaflach). Dzięki temu scalone siatki dalej mają jeden materiał.
// Napisy, drzwiczki i etykiety rekwizytów ulic: streetDecals.js.
import * as THREE from 'three';

export const SURF = { none: 0, wood: 1, metal: 2, concrete: 3, plastic: 4 };
const SIZE = 1024, TILE = [1, 1.5, 1.5, 1.5, 1.1]; // metrów na kafel

// ------------------------------------------------------------------ tekstura
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, R = (a, b) => a + (b - a) * rnd();
const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
function layer(s, base, draw) {
  seed = s; const c = document.createElement('canvas'); c.width = c.height = SIZE; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = grey(base); x.fillRect(0, 0, SIZE, SIZE);
  // rysunek wychodzący za brzeg wraca z drugiej strony, więc kafle stykają się bez szwu
  const wrap = (px, py, r, fn) => { for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) { if (px + ox + r < 0 || px + ox - r > SIZE || py + oy + r < 0 || py + oy - r > SIZE) continue; x.save(); x.translate(px + ox, py + oy); fn(); x.restore(); } };
  const blob = (r0, r1, n, v0, v1, a) => { for (let i = 0; i < n; i++) { const r = R(r0, r1), v = R(v0, v1); wrap(rnd() * SIZE, rnd() * SIZE, r, () => { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, grey(v, a)); g.addColorStop(1, grey(v, 0)); x.fillStyle = g; x.fillRect(-r, -r, r * 2, r * 2); }); } };
  const dots = (n, lo, hi, a, s) => { for (let i = 0; i < n; i++) { x.fillStyle = grey(R(lo, hi), a); x.fillRect(rnd() * SIZE, rnd() * SIZE, R(1, s), R(1, s)); } };
  const stroke = (n, l0, l1, slope, lo, hi, a, w) => { for (let i = 0; i < n; i++) { const l = R(l0, l1), d = R(-slope, slope) * l, v = R(lo, hi), lw = R(0.6, w); wrap(rnd() * SIZE, rnd() * SIZE, l, () => { x.strokeStyle = grey(v, a); x.lineWidth = lw; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l / 2, d * R(0, 1), l, d); x.stroke(); }); } };
  draw({ x, wrap, blob, dots, stroke }); return x.getImageData(0, 0, SIZE, SIZE).data;
}
let TEX = null;
export function surfaceTexture() {
  if (TEX) return TEX;
  const T = Math.PI * 2 / SIZE, L = [
    layer(11, 132, ({ x, wrap, dots, stroke }) => { // drewno: słoje wzdłuż U, sęki, pęknięcia
      for (let y = 0; y < SIZE; y += 2) { const v = R(78, 178), f = 1 + Math.floor(R(0, 3)), a = R(1, 7), p = R(0, 6); for (const o of [-SIZE, 0, SIZE]) { x.strokeStyle = grey(v, R(0.3, 0.75)); x.lineWidth = R(1, 4); x.beginPath(); for (let q = 0; q <= SIZE; q += 32) x[q ? 'lineTo' : 'moveTo'](q, y + o + Math.sin(q * T * f + p) * a); x.stroke(); } }
      for (let i = 0; i < 9; i++) { const r = R(7, 14), px = rnd() * SIZE, py = rnd() * SIZE; wrap(px, py, 80, () => { for (let k = 6; k > 0; k--) { x.strokeStyle = grey(60 + k * 11, 0.55); x.lineWidth = 3; x.beginPath(); x.ellipse(0, 0, r + k * 9, r * 0.5 + k * 3, 0, 0, 7); x.stroke(); } x.fillStyle = grey(38, 0.9); x.beginPath(); x.ellipse(0, 0, r, r * 0.6, 0, 0, 7); x.fill(); }); }
      stroke(150, 40, 260, 0.01, 20, 60, 0.5, 2.6); dots(9000, 60, 200, 0.14, 4);
    }),
    layer(23, 134, ({ blob, dots, stroke }) => { // malowana blacha: przybrudzenia, rysy, odpryski (bardzo ciemne = rdza)
      blob(60, 230, 46, 70, 185, 0.26); dots(26000, 90, 178, 0.16, 3); stroke(150, 20, 190, 0.9, 185, 250, 0.34, 1.5); stroke(90, 20, 120, 0.9, 70, 100, 0.3, 1.6);
      for (let i = 0; i < 26; i++) { const s = R(3, 11); blob(s, s * 1.6, 1, 4, 14, 1); } dots(260, 0, 24, 0.9, 5);
    }),
    layer(37, 134, ({ x, wrap, blob, dots, stroke }) => { // beton i kamień: ziarno, pory, plamy, rysy
      blob(50, 210, 60, 70, 190, 0.3); dots(70000, 40, 225, 0.2, 4); dots(5200, 205, 250, 0.4, 5);
      for (let i = 0; i < 900; i++) { const r = R(1, 4.5); wrap(rnd() * SIZE, rnd() * SIZE, 6, () => { x.fillStyle = grey(28, 0.6); x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); x.fillStyle = grey(215, 0.35); x.beginPath(); x.arc(0.8, 1.4, r * 0.8, 0.2, 2.6); x.fill(); }); }
      for (let i = 0; i < 5; i++) { const px = rnd() * SIZE, py = rnd() * SIZE, a = R(0, 6), pts = [[0, 0]]; for (let k = 0; k < 14; k++) { const b = a + R(-0.9, 0.9), [u, v] = pts[k]; pts.push([u + Math.cos(b) * 22, v + Math.sin(b) * 22]); } wrap(px, py, 330, () => { x.strokeStyle = grey(36, 0.7); x.lineWidth = 2; x.beginPath(); pts.forEach((q, k) => x[k ? 'lineTo' : 'moveTo'](...q)); x.stroke(); }); }
      void stroke;
    }),
    layer(53, 132, ({ blob, dots, stroke }) => { // plastik i guma: drobne moletowanie, otarcia, kurz
      dots(60000, 92, 172, 0.3, 4); blob(80, 240, 30, 92, 172, 0.24); stroke(240, 10, 110, 0.8, 175, 225, 0.24, 2); stroke(60, 10, 60, 0.8, 60, 90, 0.25, 2);
    }),
  ];
  // wyrównanie średniej do 0,5: z daleka (mipmapy) kolor rekwizytu zostaje taki, jak był
  const n = SIZE * SIZE, d = new Uint8Array(n * 4); L.forEach((q, k) => { let s = 0; for (let i = 0; i < n; i++) s += q[i * 4]; const m = 127.5 - s / n; for (let i = 0; i < n; i++) d[i * 4 + k] = Math.max(0, Math.min(255, q[i * 4] + m)); });
  TEX = new THREE.DataTexture(d, SIZE, SIZE, THREE.RGBAFormat); TEX.wrapS = TEX.wrapT = THREE.RepeatWrapping; TEX.magFilter = THREE.LinearFilter; TEX.minFilter = THREE.LinearMipmapLinearFilter; TEX.generateMipmaps = true; TEX.anisotropy = 8; TEX.userData.shared = true; TEX.needsUpdate = true;
  return TEX;
}

// ------------------------------------------------------------------ dobór i ułożenie
const _c = new THREE.Color(), _h = {};
// Materiał odgadnięty z koloru, gdy model go nie podał: brązy to drewno, ciepłe szarości beton, czerń guma i plastik, zieleń roślin bez faktury, reszta malowany metal.
export function surfOf(color) {
  const c = color.isColor ? color : _c.set(color), { h, s, l } = c.getHSL(_h, THREE.SRGBColorSpace), deg = h * 360;
  if (l < 0.14) return SURF.plastic;
  if (deg > 62 && deg < 118 && s > 0.15 && l < 0.62) return SURF.none;
  if (deg >= 12 && deg <= 36 && s > 0.18 && s < 0.72 && l < 0.7) return l < 0.21 ? SURF.concrete : SURF.wood;
  if (s < 0.2 && l > 0.3 && l < 0.86 && c.r > c.b * 1.02) return SURF.concrete;
  return SURF.metal;
}
let turn = 0;
// Zwraca geometrię bez indeksu z atrybutami duv i surf. sc – skala, w jakiej bryła stanie w świecie. Słoje i rysy biegną wzdłuż najdłuższego boku.
export function dress(geo, surf, sc = null) {
  const q = geo.parameters, cyl = /^(Cylinder|Cone)Geometry$/.test(geo.type) && q && geo.attributes.uv, g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = p.count, uv = g.attributes.uv, k = 1 / TILE[surf], duv = new Float32Array(n * 2);
  const S = sc ? [sc.x, sc.y, sc.z] : [1, 1, 1], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], at = (i, a) => p.array[i * 3 + a] * S[a];
  const id = turn++, ou = (id * 0.6180339) % 1, ov = (id * 0.7548776) % 1; // każda deska z innego miejsca
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { const v = at(i, a); if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
  const len = [0, 1, 2].map((a) => hi[a] - lo[a]), rad = cyl ? Math.max(q.radiusTop ?? 0, q.radiusBottom ?? q.radius) * S[0] : 0;
  const A = [0, 0, 0], B = [0, 0, 0];
  for (let i = 0; i < n; i += 3) {
    for (let a = 0; a < 3; a++) { A[a] = at(i + 1, a) - at(i, a); B[a] = at(i + 2, a) - at(i, a); }
    const nx = Math.abs(A[1] * B[2] - A[2] * B[1]), ny = Math.abs(A[2] * B[0] - A[0] * B[2]), nz = Math.abs(A[0] * B[1] - A[1] * B[0]), ax = nx > ny && nx > nz ? 0 : ny > nz ? 1 : 2;
    const e = (ax + 1) % 3, f = (ax + 2) % 3, along = len[e] >= len[f] ? e : f, across = along === e ? f : e, round = cyl && Math.abs(uv.array[i * 2 + 1] - uv.array[i * 2 + 3]) + Math.abs(uv.array[i * 2 + 1] - uv.array[i * 2 + 5]) > 0.99 && ny < nx + nz;
    for (let j = i; j < i + 3; j++) { const u = round ? uv.array[j * 2 + 1] * q.height * S[1] : at(j, along), v = round ? uv.array[j * 2] * 6.2832 * rad : at(j, across); duv[j * 2] = u * k + ou; duv[j * 2 + 1] = v * k + ov; }
  }
  g.setAttribute('duv', new THREE.BufferAttribute(duv, 2)); g.setAttribute('surf', new THREE.BufferAttribute(new Uint8Array(n).fill(surf), 1)); return g;
}

// ------------------------------------------------------------------ materiał
// ground: przy ziemi (y = 0 modelu) rekwizyt jest przybrudzony. Reszta opcji jak w MeshLambertMaterial.
export function surfaceMaterial({ ground = false, ...opts } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSurf = { value: surfaceTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 duv; attribute float surf; varying vec2 vDuv; varying float vSurf, vGy;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDuv = duv; vSurf = surf; vGy = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSurf; varying vec2 vDuv; varying float vSurf, vGy; float sfH = 0.5, sfB = 0.0, sfG = 0.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec4 sf = texture2D(uSurf, vDuv); int sk = int(vSurf + 0.5); vec3 k = vec3(1.0);
        if (sk == 1) { sfH = sf.r; sfB = 0.005; sfG = 0.03; k = mix(vec3(0.52, 0.47, 0.42), vec3(1.42, 1.46, 1.50), sf.r); }
        else if (sk == 2) { sfH = sf.g; sfB = 0.0022; sfG = 0.30; k = vec3(0.56 + 0.88 * sf.g); }
        else if (sk == 3) { sfH = sf.b; sfB = 0.006; k = vec3(0.56 + 0.88 * sf.b); }
        else if (sk == 4) { sfH = sf.a; sfB = 0.002; sfG = 0.16; k = vec3(0.64 + 0.72 * sf.a); }
        diffuseColor.rgb *= k;
        if (sk == 2) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.065, 0.03), 0.8 * (1.0 - smoothstep(0.10, 0.24, sf.g))); // odprysk z rdzą
        ${ground ? 'if (sk != 0) diffuseColor.rgb *= mix(vec3(0.60, 0.57, 0.53), vec3(1.0), smoothstep(-0.02, 0.30, vGy + (sf.b - 0.5) * 0.35)); // błoto i kurz przy chodniku' : ''}
      }`)
      // wypukłość z tej samej faktury; z daleka zanika razem z mipmapą
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (sfB > 0.0) {
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float sd = dot(sx, r1) * faceDirection;
        vec3 sg = sign(sd) * (dFdx(sfH) * r1 + dFdy(sfH) * r2) * sfB * (1.0 - smoothstep(10.0, 24.0, length(vViewPosition)));
        normal = normalize(max(abs(sd), 1e-9) * normal - sg);
      }`)
      // farba i plastik odbijają pod kątem trochę światła nieba
      .replace('#include <opaque_fragment>', `outgoingLight += sfG * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 4.0) * reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.03)) * 0.8;
        if (distance(vColor.rgb, vec3(1.0, 0.8880, 0.6239)) < 0.03) outgoingLight = vec3(2.6, 1.55, 0.70); // v83: klosze (LIT w street.js) świecą
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'surf' + (ground ? 1 : 0); m.userData.surf = true; return m;
}
