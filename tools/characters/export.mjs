// node export.mjs  ->  client/models/police.glb, client/models/thief.glb (skinned, with animations)
// (uruchom w katalogu tools/characters; three z node_modules projektu)
import { mkdirSync, writeFileSync } from 'node:fs';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildPolice, buildThief } from './characters.mjs';
import { makeClips } from './animations.mjs';

// GLTFExporter uses the browser FileReader for binary output
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buf) => { this.result = buf; this.onloadend?.(); });
  }
};

const OUT = new URL('../../client/models/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const exporter = new GLTFExporter();

for (const [file, build, opts] of [['police', buildPolice, { salute: true }], ['thief', buildThief, {}]]) {
  const char = build();
  const clips = makeClips(char, opts);
  const glb = await exporter.parseAsync(char.group, { binary: true, trs: true, animations: clips });
  writeFileSync(new URL(`${file}.glb`, OUT), Buffer.from(glb));
  let tris = 0;
  char.group.traverse((o) => { if (o.isMesh) tris += o.geometry.attributes.position.count / 3; });
  console.log(`models/${file}.glb  ${(glb.byteLength / 1024).toFixed(1)} KB  ${tris} tris  ${Object.keys(char.bones).length} bones`);
  console.log(`  clips: ${clips.map((c) => `${c.name} (${c.duration}s)`).join(', ')}`);
}
