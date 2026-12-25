// v46: skały – wspólny materiał gór, wulkanu, głazów i urwisk. Tekstura skały (jasność + relief + szczeliny) powstaje w kodzie,
// jest rzutowana z trzech stron (bez rozciągania na zboczach) i łączona z warstwami, śniegiem, bazaltem i żarem lawy.
import * as THREE from 'three';
import { noiseTexture } from './textures.js';

export const TERRAIN_Q = { value: 1 }; // 1 – relief i drobny detal (Średnia/Wysoka), 0 – sam kolor (Niska)

let rockTex = null;
// 512², kafelkowana: R – jasność, G/B – relief (nachylenie w u i v), A – szczeliny (1 = głęboka)
function rockTexture() {
  if (rockTex) return rockTex;
  const N = 512, h = new Float32Array(N * N), crack = new Float32Array(N * N);
  const hash = (i, j, s) => { let t = Math.imul(i + 1, 374761393) ^ Math.imul(j + 1, 668265263) ^ Math.imul(s + 1, 1274126177); t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), H = (q, r) => hash(((q % p) + p) % p, ((r % p) + p) % p, s); return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v; };
  // spękane bloki: każda komórka to pochylona płaszczyzna, a granice komórek to szczeliny
  const cells = (x, y, p, s) => {
    const i = Math.floor(x), j = Math.floor(y); let d1 = 9, d2 = 9, best = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const q = ((i + a) % p + p) % p, r = ((j + b) % p + p) % p, dx = i + a + hash(q, r, s) - x, dy = j + b + hash(q, r, s + 1) - y, d = Math.hypot(dx, dy);
      if (d < d1) { d2 = d1; d1 = d; best = hash(q, r, s + 2) * 0.55 + dx * (hash(q, r, s + 3) - 0.5) * 0.9 + dy * (hash(q, r, s + 4) - 0.5) * 0.9; } else if (d < d2) d2 = d;
    }
    return [best, d2 - d1];
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, wx = (noise(u * 6, v * 6, 6, 1) - 0.5) * 0.12 + (noise(u * 24, v * 24, 24, 3) - 0.5) * 0.035, wy = (noise(u * 6, v * 6, 6, 2) - 0.5) * 0.12 + (noise(u * 24, v * 24, 24, 4) - 0.5) * 0.035;
    const [a, ea] = cells((u + wx) * 5, (v + wy) * 9, 45, 10), [b, eb] = cells((u + wy) * 13, (v + wx) * 19, 247, 20);
    // grzbiety i żleby: szum „grzbietowy” z zaburzoną dziedziną, w pionie gęstszy (poziome półki)
    let f = 0, amp = 0.5; for (let o = 0, p = 4; o < 6; o++, p *= 2, amp *= 0.52) { const q = 1 - Math.abs(noise((u + wx * 1.4) * p, (v + wy * 1.4) * p * 2, p * 2, 30 + o) * 2 - 1); f += (o < 4 ? q * q : q) * amp; }
    const c = Math.max(1 - ea / 0.07, 0) * 0.8 + Math.max(1 - eb / 0.10, 0) * 0.35;
    h[y * N + x] = a * 0.30 + b * 0.16 + f * 0.62 - 0.02; crack[y * N + x] = Math.min(1, c);
  }
  const out = new Uint8Array(N * N * 4), at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)], k8 = (q) => Math.max(0, Math.min(255, q * 255));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, gx = (at(x - 1, y) - at(x + 1, y)) * 7, gy = (at(x, y - 1) - at(x, y + 1)) * 7, l = Math.hypot(gx, gy, 1);
    out[i * 4] = k8(0.18 + h[i] * 0.72); out[i * 4 + 1] = k8(gx / l * 0.5 + 0.5); out[i * 4 + 2] = k8(gy / l * 0.5 + 0.5); out[i * 4 + 3] = k8(crack[i]);
  }
  const t = rockTex = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// rzut z trzech stron: x = jasność, y = szczeliny; relief dodaje się do dN (układ świata)
const GLSL = `
  uniform sampler2D uNoise, uRock; uniform float uTq; uniform vec4 uVol; uniform float uLava;
  varying vec3 vTp; varying vec3 vTn; vec3 tNor; vec3 tGlow;
  vec2 rockTri(vec3 p, vec3 dx, vec3 dy, vec3 w, float s, inout vec3 dN) {
    vec2 r = vec2(0.0); vec4 q;
    if (w.x > 0.04) { q = textureGrad(uRock, p.zy / s, dx.zy / s, dy.zy / s); r += q.xw * w.x; q.yz = q.yz * 2.0 - 1.0; dN += vec3(0.0, q.z, q.y) * w.x; }
    if (w.z > 0.04) { q = textureGrad(uRock, p.xy / s + 0.37, dx.xy / s, dy.xy / s); r += q.xw * w.z; q.yz = q.yz * 2.0 - 1.0; dN += vec3(q.y, q.z, 0.0) * w.z; }
    if (w.y > 0.04) { q = textureGrad(uRock, p.xz / s + 0.71, dx.xz / s, dy.xz / s); r += q.xw * w.y; q.yz = q.yz * 2.0 - 1.0; dN += vec3(q.y, 0.0, q.z) * w.y; }
    return r;
  }
  vec3 triW(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; w = max(w - 0.04, 0.0); return w / (w.x + w.y + w.z); }`;

function patch(mat, map, body, key) {
  const V = map.volcano;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNoise: { value: noiseTexture() }, uRock: { value: rockTexture() }, uTq: TERRAIN_Q, uVol: { value: V ? new THREE.Vector4(V.x, V.z, V.r, V.rimY) : new THREE.Vector4(1e6, 1e6, 1, 0) }, uLava: { value: V ? V.lavaY : -999 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTp; varying vec3 vTn;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vTp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vTn = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
      #else
        vTp = (modelMatrix * vec4(position, 1.0)).xyz; vTn = mat3(modelMatrix) * normal;
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + body)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(tNor, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tGlow;');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

export function terrainMaterial(map) {
  return patch(new THREE.MeshLambertMaterial({ vertexColors: true }), map, `
      vec3 tn = normalize(vTn), dX = dFdx(vTp), dY = dFdy(vTp); tNor = tn; tGlow = vec3(0.0);
      float td = distance(vTp, cameraPosition), nearK = 1.0 / (1.0 + td * td * 0.0006);
      float big = texture2D(uNoise, vTp.xz / 260.0).r, mid = texture2D(uNoise, vTp.xz / 41.0).b, fine = texture2D(uNoise, vTp.xz / 7.3).r, blade = texture2D(uNoise, vTp.xz * vec2(1.05, 0.62)).g;
      float green = smoothstep(0.02, 0.09, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.93);
      vec3 vtx = diffuseColor.rgb;
      diffuseColor.rgb *= 0.62 + 0.30 * big + 0.26 * mid + 0.22 * fine;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.20, 1.02, 0.80), green * 0.8 * smoothstep(0.40, 0.95, mid * 0.6 + big * 0.4)); // suchsze łaty
      { // v75: łąka – ciemniejsze kępy koniczyny i jaśniejsze, wyschnięte źdźbła w małej skali, żeby trawa nie była jednolitą plamą
        float clo = texture2D(uNoise, vTp.xz / 17.0 + 0.31).b, dryG = texture2D(uNoise, vTp.xz / 3.7).r;
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.74, 0.84, 0.72), vec3(1.14, 1.10, 1.02), smoothstep(0.30, 0.70, clo)), green / (1.0 + td * td * 0.00008));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.26, 0.13), green * 0.30 * smoothstep(0.62, 0.86, dryG) * nearK);
      }
      diffuseColor.rgb *= 1.0 + (blade - 0.5) * (0.35 + 0.55 * green) * nearK;
      // gdzie skała: strome zbocza (z postrzępioną granicą trawy) i wierzchołki
      vec2 vd = vTp.xz - uVol.xy; float dv = length(vd);
      float volc = 1.0 - smoothstep(uVol.z + 70.0, uVol.z + 185.0, dv + (big - 0.5) * 90.0 + (mid - 0.5) * 40.0);
      float high = smoothstep(120.0, 165.0, vTp.y + (mid - 0.5) * 60.0);
      float rockM = max(max(smoothstep(0.84, 0.70, tn.y + (mid - 0.5) * 0.16 + (fine - 0.5) * 0.10), high) * smoothstep(3.0, 9.0, vTp.y), volc);
      if (rockM > 0.01) {
        vec3 w = triW(tn), dN = vec3(0.0), dM = vec3(0.0), dF = vec3(0.0);
        vec2 macro = rockTri(vTp, dX, dY, w, 118.0, dM), med = rockTri(vTp, dX, dY, w, 27.0, dN), det = vec2(0.5, 0.0);
        if (uTq > 0.5 && td < 260.0) det = mix(vec2(0.5, 0.0), rockTri(vTp, dX, dY, w, 6.3, dF), smoothstep(260.0, 90.0, td));
        float hgt = macro.x * 0.42 + med.x * 0.38 + det.x * 0.20, crk = max(med.y, det.y * 0.7);
        // granit: ciepłe i chłodne warstwy, rdzawe zacieki, porosty
        float layer = texture2D(uNoise, vec2((vTp.y + big * 34.0 + macro.x * 14.0) / 58.0, big * 0.6)).r;
        vec3 rock = mix(vec3(0.150, 0.148, 0.155), vec3(0.355, 0.330, 0.300), smoothstep(0.28, 0.72, layer));
        rock = mix(rock, vec3(0.30, 0.215, 0.145), 0.45 * smoothstep(0.62, 0.85, mid * 0.6 + med.x * 0.45));
        rock *= 0.02 + 2.05 * hgt;
        rock = mix(rock, vec3(0.115, 0.150, 0.060), 0.55 * smoothstep(0.60, 0.80, tn.y + (fine - 0.5) * 0.35) * (1.0 - smoothstep(130.0, 190.0, vTp.y)) * (1.0 - volc));
        rock *= 1.0 - 0.16 * crk;
        // śnieg: na półkach i w żlebach, z postrzępioną dolną granicą
        float line = 168.0 + (big - 0.5) * 60.0 + (hgt - 0.5) * 95.0;
        float snow = smoothstep(-7.0, 9.0, vTp.y - line) * smoothstep(0.40, 0.56, tn.y + (0.5 - hgt) * 0.45) * (1.0 - volc);
        rock = mix(rock, vec3(0.80, 0.86, 0.95) * (0.90 + 0.14 * fine), snow);
        if (volc > 0.001) { // wulkan: zastygłe jęzory lawy, popiół, siarka przy krawędzi, żar w szczelinach krateru
          vec2 rd = vd / max(dv, 1.0);
          float flow = texture2D(uNoise, rd * 1.35 + dv * 0.0011 + (mid - 0.5) * 0.05).a, flow2 = texture2D(uNoise, rd * 3.1 - dv * 0.0016).r;
          float tongue = smoothstep(0.52, 0.80, flow * 0.72 + flow2 * 0.30 + (hgt - 0.5) * 0.35);
          vec3 bas = mix(vec3(0.118, 0.104, 0.099), vec3(0.036, 0.034, 0.038), tongue);
          bas = mix(bas, vec3(0.175, 0.070, 0.036), 0.65 * smoothstep(0.55, 0.85, mid * 0.6 + det.x * 0.45) * (1.0 - tongue)); // utleniona, rdzawa żużel
          bas *= 0.15 + 1.9 * hgt; bas *= 1.0 - 0.15 * crk;
          float rimK = 1.0 - smoothstep(4.0, 26.0, abs(dv - uVol.z - 3.0));
          bas = mix(bas, vec3(0.40, 0.33, 0.075), 0.55 * rimK * smoothstep(0.60, 0.82, fine * 0.55 + mid * 0.55)); // siarka
          float inC = 1.0 - smoothstep(uVol.z - 3.0, uVol.z + 1.0, dv);
          if (inC > 0.0) {
            float str = texture2D(uNoise, vec2((vTp.y + med.x * 3.0) / 13.0, 0.31)).g;
            bas = mix(bas, mix(vec3(0.060, 0.045, 0.042), vec3(0.235, 0.085, 0.045), str) * (0.45 + 1.2 * hgt), inC * 0.8);
            float heat = (1.0 - smoothstep(uLava + 1.0, uLava + 20.0, vTp.y)) * inC;
            tGlow = vec3(2.3, 0.42, 0.05) * heat * heat * (0.10 + 1.9 * smoothstep(0.25, 0.8, crk));
          }
          rock = mix(rock, bas, volc);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, rock, rockM);
        float soft = 1.0 - 0.75 * snow;
        if (uTq > 0.5) tNor = normalize(tn + (dM * 0.75 + dN * 0.85 + dF * 0.55) * rockM * soft);
      }
      tNor = normalize(tNor);`, 'terrain46');
}

// Głazy i urwiska – ta sama skała co zbocza (ciemnieje przy wulkanie)
export function boulderMaterial(map) {
  return patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), map, `
      vec3 tn = normalize(vTn), dX = dFdx(vTp), dY = dFdy(vTp), dN = vec3(0.0); tGlow = vec3(0.0);
      vec2 a = rockTri(vTp, dX, dY, triW(tn), 9.0, dN); float mid = texture2D(uNoise, vTp.xz / 41.0).b, fine = texture2D(uNoise, vTp.xz / 3.1).r;
      vec3 rock = mix(vec3(0.17, 0.168, 0.172), vec3(0.34, 0.315, 0.285), mid) * (0.42 + 1.25 * a.x);
      rock = mix(rock, vec3(0.115, 0.150, 0.060), 0.6 * smoothstep(0.62, 0.90, tn.y + (fine - 0.5) * 0.5) * (1.0 - smoothstep(130.0, 190.0, vTp.y)));
      float volc = 1.0 - smoothstep(uVol.z + 60.0, uVol.z + 170.0, distance(vTp.xz, uVol.xy));
      rock = mix(rock, mix(vec3(0.060, 0.053, 0.052), vec3(0.115, 0.074, 0.058), smoothstep(0.45, 0.75, fine)) * (0.40 + 1.5 * a.x), volc);
      rock = mix(rock, vec3(0.80, 0.86, 0.95), smoothstep(172.0, 196.0, vTp.y + (mid - 0.5) * 40.0) * smoothstep(0.45, 0.65, tn.y) * (1.0 - volc));
      diffuseColor.rgb = rock * (1.0 - 0.15 * a.y);
      tNor = normalize(tn + dN * 0.9 * uTq);`, 'boulder46');
}

// ------------------------------------------------------------------ głazy (kolizje bez zmian) i urwiska na stromych zboczach
function boulderGeo(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, H = (k) => { const v = Math.sin(seed * 91.7 + k * 47.3) * 43758.5453; return v - Math.floor(v); };
  // ścięcia losowymi płaszczyznami dają kanciastą, naturalną bryłę
  const cuts = Array.from({ length: 9 }, (_, k) => { const y = H(k) * 2 - 1, a = H(k + 20) * 6.283, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r, 0.42 + H(k + 40) * 0.34]; });
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); for (const [nx, ny, nz, d] of cuts) { const q = x * nx + y * ny + z * nz - d; if (q > 0) { x -= nx * q; y -= ny * q; z -= nz * q; } } p.setXYZ(i, x * 1.35, y * 1.35, z * 1.35); }
  g.computeVertexNormals(); g.computeBoundingSphere(); return g; // geometria bez indeksu = płaskie ścianki
}
export function buildBoulders(root, map, hAt) {
  const mat = boulderMaterial(map), lists = [[], [], [], []], o = new THREE.Object3D();
  const put = (x, y, z, sx, sy, sz, rx, ry, rz) => { o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz); o.updateMatrix(); const k = Math.abs(Math.floor(x * 7.3 + z * 3.1)) % 4; lists[k].push(o.matrix.clone()); };
  for (const p of map.props) {
    if (p.type === 'rock') put(p.x, p.y + p.s * 0.2, p.z, p.s * 1.2, p.s * 0.8, p.s * 1.05, 0.2, p.rot, 0.15);
    else if (p.type === 'rimRock' && !p.dump) { put(p.x, p.y + p.s * 0.45, p.z, p.s * 1.5, p.s * 1.3, p.s * 1.35, 0.25, p.rot, 0.15); put(p.x + Math.cos(p.rot) * 1.5, p.y + 0.1, p.z + Math.sin(p.rot) * 1.5, 0.7, 0.55, 0.65, 0, p.rot * 2, 0); }
  }
  // urwiska: duże, w większości zakopane bloki łamią gładki zarys szczytów (bez kolizji, z dala od dróg)
  const segs = map.roadLines.flatMap((r) => r.segs), V = map.volcano, H = (i, j, k) => { const v = Math.sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
  const nearRoad = (x, z, m) => segs.some((r) => { const vx = r.bx - r.ax, vz = r.bz - r.az, t = Math.max(0, Math.min(1, ((x - r.ax) * vx + (z - r.az) * vz) / (vx * vx + vz * vz))); return Math.hypot(x - r.ax - vx * t, z - r.az - vz * t) < m; });
  const xs = map.mountains.area.map((q) => q[0]), zs = map.mountains.area.map((q) => q[1]), ST = 21;
  for (let gx = Math.min(...xs); gx < Math.max(...xs); gx += ST) for (let gz = Math.min(...zs); gz < Math.max(...zs); gz += ST) {
    const i = Math.round(gx), j = Math.round(gz), x = gx + H(i, j, 1) * ST, z = gz + H(i, j, 2) * ST, y = hAt(x, z);
    if (y < 45 || H(i, j, 3) > 0.42 || (V && Math.hypot(x - V.x, z - V.z) < V.r + 62)) continue;
    const dx = (hAt(x + 3, z) - hAt(x - 3, z)) / 6, dz = (hAt(x, z + 3) - hAt(x, z - 3)) / 6, sl = Math.hypot(dx, dz);
    if (sl < 0.95 || nearRoad(x, z, 24)) continue;
    const s = 2.6 + H(i, j, 4) * 4.2, ry = Math.atan2(-dx, -dz) + (H(i, j, 5) - 0.5) * 0.9;
    put(x, y - s * 0.62, z, s * (0.8 + H(i, j, 6) * 0.9), s * (1.0 + H(i, j, 7) * 0.9), s * 0.8, -0.45 * Math.min(1.4, sl), ry, (H(i, j, 8) - 0.5) * 0.6);
  }
  lists.forEach((l, k) => { if (!l.length) return; const m = new THREE.InstancedMesh(boulderGeo(k + 1), mat, l.length); l.forEach((q, n) => m.setMatrixAt(n, q)); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); root.add(m); });
}
