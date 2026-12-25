// Redukcja trójkątów części przechodniów: poziom bliski i daleki na TYCH SAMYCH wierzchołkach. node civ_simplify.mjs <folder roboczy>
import fs from 'node:fs';
const { MeshoptSimplifier: S } = await import(process.env.MESHOPT || 'meshoptimizer'); await S.ready;
const dir = process.argv[2], m = JSON.parse(fs.readFileSync(dir + '/mesh.json')), b = fs.readFileSync(dir + '/mesh.bin'), nb = m.bones.length, out = [];
for (const p of m.parts) {
  let o = p.off; const f = (n) => { const a = new Float32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * 4)); o += n * 4; return a; };
  const pos = f(p.nv * 3), nor = f(p.nv * 3), uv = f(p.nv * 2); f(p.nv * (2 + nb)); const idx = new Uint32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + p.nt * 12));
  const at = new Float32Array(p.nv * 5); for (let i = 0; i < p.nv; i++) at.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2] * 8, uv[i * 2 + 1] * 8], i * 5);
  const run = (src, tris, w, err, fl) => (src.length / 3 <= tris ? src : S.simplifyWithAttributes(src, pos, 3, at, 5, w, null, tris * 3, err, fl)[0]);
  const near = run(idx, p.tris[0], [0.3, 0.3, 0.3, 0.4, 0.4], 0.3, []), far = run(near, p.tris[1], [0.15, 0.15, 0.15, 0.2, 0.2], 1, ['Permissive', 'Prune']);
  out.push([[...near], [...far]]); console.log(p.name.padEnd(20), p.nt, near.length / 3, far.length / 3);
}
fs.writeFileSync(dir + '/lod.json', JSON.stringify(out));
