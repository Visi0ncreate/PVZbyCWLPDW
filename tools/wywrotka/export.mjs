// node tools/wywrotka/export.mjs  ->  client/models/wywrotka.glb (model wywrotki od Patryka + animacje)
// three z node_modules projektu. Paka, siłownik, klapa i ładunek to osobne węzły – gra steruje nimi sama.
import { mkdirSync, writeFileSync } from 'node:fs';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildTruck, makeClips, solveRig, RIG } from './truck.mjs';

// GLTFExporter uses the browser FileReader for binary output
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buf) => { this.result = buf; this.onloadend?.(); });
  }
};

const OUT = new URL('../../client/models/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const truck = buildTruck();
const clips = makeClips();
// animacje nie są potrzebne w grze (paka liczona w kodzie z solveRig), więc plik jest dużo mniejszy
const glb = await new GLTFExporter().parseAsync(truck, { binary: true, trs: true, animations: process.argv.includes('--clips') ? clips : [] });
writeFileSync(new URL('wywrotka.glb', OUT), Buffer.from(glb));

let tris = 0;
truck.traverse((o) => { if (o.isMesh) tris += o.geometry.attributes.position.count / 3; });
const full = solveRig(RIG.maxTilt);
console.log(`models/wywrotka.glb  ${(glb.byteLength / 1024).toFixed(1)} KB  ${tris} tris`);
console.log(`  nodes: ${truck.children.map((c) => c.name).join(', ')}`);
console.log(`  clips: ${clips.map((c) => `${c.name} (${c.duration}s)`).join(', ')}`);
console.log(`  hoist length: ${solveRig(0).length.toFixed(2)} m -> ${full.length.toFixed(2)} m`);
