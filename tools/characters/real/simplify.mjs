// Redukcja trójkątów (meshoptimizer): LOD0 wg `keep` każdej części, LOD1 na dystans. node simplify.mjs <folder roboczy>
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { MeshoptSimplifier: S } = await import(process.env.MESHOPT || 'meshoptimizer');
await S.ready;
const dir = process.argv[2], far = +(process.argv[3] || 0.2), m = JSON.parse(fs.readFileSync(dir + '/mesh.json')), b = fs.readFileSync(dir + '/mesh.bin'), nb = m.bones.length;
const out = [];
for (const p of m.parts) {
  let o = p.off; const f = (n) => { const a = new Float32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * 4)); o += n * 4; return a; };
  const pos = f(p.nv * 3), nor = f(p.nv * 3), uv = f(p.nv * 2); f(p.nv); f(p.nv * nb); const idx = new Uint32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + p.nt * 12));
  const at = new Float32Array(p.nv * 5); for (let i = 0; i < p.nv; i++) at.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2] * 8, uv[i * 2 + 1] * 8], i * 5);
  const run = (k) => (k >= 1 ? idx : S.simplifyWithAttributes(idx, pos, 3, at, 5, [0.35, 0.35, 0.35, 0.5, 0.5], null, Math.floor(idx.length * k / 3) * 3, 0.3, [])[0]);
  const l0 = run(p.keep), l1 = p.nt < 60 ? idx : run(Math.min(1, p.far ?? far));
  out.push({ name: p.name, lod: [[...l0], [...l1]] });
}
fs.writeFileSync(dir + '/lod.json', JSON.stringify(out)); console.log('LOD0', out.reduce((s, p) => s + p.lod[0].length / 3, 0), 'LOD1', out.reduce((s, p) => s + p.lod[1].length / 3, 0));
