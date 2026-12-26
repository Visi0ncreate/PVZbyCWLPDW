// Wyciąga z kodu gry wszystkie teksty, które może zobaczyć gracz (literały i szablony), pocięte tak jak w client/js/tr.js.
import fs from 'node:fs';
import { parse } from 'acorn';

const ROOT = new URL('../', import.meta.url), PH = '\u0001';
const DIRS = ['client/js', 'shared', 'server', 'server/systems'];
const lit = (n) => { // napis, szablon albo sklejanie „+” → tekst z PH w miejscu wartości; null = coś innego
  if (n.type === 'Literal') return typeof n.value === 'string' ? n.value : typeof n.value === 'number' ? String(n.value) : null;
  if (n.type === 'TemplateLiteral') return n.quasis.map((q) => q.value.cooked).join(PH);
  if (n.type !== 'BinaryExpression' || n.operator !== '+') return null;
  const a = lit(n.left), b = lit(n.right); return a == null && b == null ? null : (a ?? PH) + (b ?? PH);
};
const kids = (n) => Object.entries(n).filter(([k]) => k !== 'loc').flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((v) => v?.type);
function walk(n, cb) {
  if (/^(Import|ExportNamed|ExportAll)/.test(n.type) && n.source) return;
  if (n.type === 'ThrowStatement' || (n.type === 'CallExpression' && (n.callee.object?.name === 'console' || n.callee.name === 'logError'))) return; // błędy dla programisty
  const s = lit(n); if (s == null || typeof n.value === 'number') { for (const k of kids(n)) walk(k, cb); return; }
  cb(s, n.loc.start.line); inner(n, cb);
}
const inner = (n, cb) => { if (n.type === 'TemplateLiteral') n.expressions.forEach((e) => walk(e, cb)); else if (n.type === 'BinaryExpression') for (const s of [n.left, n.right]) (lit(s) == null ? walk : inner)(s, cb); };
const pieces = (s) => [...[...s.matchAll(/(?:title|placeholder|aria-label)="([^"]*)"/g)].map((m) => m[1]), ...s.split(/<\/?[a-zA-Z!][^<>]*>|\[[^\] ]{1,12}\]|\{[a-z-]+\}| · |\n/)]
  .map((x) => x.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()).filter((x) => /\p{L}/u.test(x));

export function gameTexts() {
  const out = new Map(), add = (s, where) => { if (!/gl_|vec[234]|#include|uniform /.test(s)) for (const p of pieces(s)) if (!out.has(p)) out.set(p, where); };
  for (const d of DIRS) for (const f of fs.readdirSync(new URL(d, ROOT))) {
    if (!f.endsWith('.js') || f === 'en.js') continue;
    walk(parse(fs.readFileSync(new URL(`${d}/${f}`, ROOT), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', locations: true }), (s, line) => add(s, `${d}/${f}:${line}`));
  }
  add(fs.readFileSync(new URL('client/index.html', ROOT), 'utf8').replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, ''), 'client/index.html');
  return [...out].map(([text, where]) => ({ text, where, fill: (v) => { let i = 0; return text.replace(/\u0001/g, () => v[i++ % v.length]); } }));
}
