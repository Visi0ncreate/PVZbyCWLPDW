// v71: własne klawisze – przypisywanie, zamiana przy konflikcie i podmiana klawiszy w tekstach.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GROUPS, ACTIONS, RESERVED, assign, bindsOf, actionsOf, isHeld, keyText, resetBinds } from '../client/js/keys.js';
import { settings, setSetting, resetSettings } from '../client/js/settings.js';
import { tr, setTrLang } from '../client/js/tr.js';
import EN from '../client/js/en.js';
import { gameTexts } from './jezyki.helper.js';

const clean = (name, f) => test(`klawisze: ${name}`, () => { resetBinds(); try { f(); } finally { resetBinds(); setTrLang('pl'); } });

clean('domyślne przypisania nie kłócą się ze sobą w żadnym miejscu', () => {
  for (const c of 'fca') {
    const seen = new Map();
    for (const a of ACTIONS.values()) if (a.ctx.includes(c)) for (const k of a.def.filter(Boolean)) {
      if (k === 'KeyE' && c === 'a') continue; // E w helikopterze: w bok, a po wylądowaniu wysiadanie
      assert.equal(seen.get(k), undefined, `${k} w „${c}”: ${seen.get(k)} i ${a.id}`); seen.set(k, a.id); assert.doesNotMatch(k, RESERVED);
    }
  }
  assert.equal(ACTIONS.size, GROUPS.flatMap((g) => g[1]).length, 'powtórzone id');
});
clean('nowy klawisz działa, stary przestaje, a drugi klawisz czynności zostaje', () => {
  assert.deepEqual(assign('jump', 0, 'KeyJ'), []);
  assert.ok(actionsOf('KeyJ').includes('jump')); assert.ok(!actionsOf('Space').includes('jump')); assert.ok(actionsOf('Space').includes('brake'), 'hamulec w aucie bez zmian');
  assign('sprint', 0, 'Mouse3'); assert.ok(isHeld(new Set(['Mouse3']), 'sprint')); assert.ok(isHeld(new Set(['ShiftRight']), 'sprint')); assert.ok(!isHeld(new Set(['ShiftLeft']), 'sprint'));
  assert.deepEqual(Object.keys(settings().binds).sort(), ['jump', 'sprint'], 'zapisują się tylko zmiany');
});
clean('zajęty klawisz: czynności zamieniają się klawiszami, a gdy nie można – jedna zostaje bez', () => {
  assert.deepEqual(assign('map', 0, 'KeyP'), [{ id: 'score', code: 'KeyM' }]); assert.deepEqual(bindsOf('score'), ['KeyM', null]);
  // hamulec (auto) zabiera W gazowi; Spacja nie może przejść na gaz, bo pieszo jest skokiem
  assert.deepEqual(assign('brake', 0, 'KeyW'), [{ id: 'fwd', code: null }]); assert.deepEqual(bindsOf('fwd'), [null, null]);
  assert.deepEqual(assign('interact', 0, 'KeyQ').map((m) => m.id), ['roll', 'nitro'], 'E i ruch w bok helikoptera mogą mieć wspólny klawisz');
});
clean('po dowolnych zmianach żaden klawisz nie robi dwóch rzeczy w tym samym miejscu', () => {
  const ids = [...ACTIONS.keys()], codes = [...ids.flatMap((i) => ACTIONS.get(i).def), 'KeyJ', 'KeyK', 'Mouse3'].filter(Boolean); let r = 7; const rnd = (n) => (r = (r * 48271) % 2147483647) % n;
  for (let i = 0; i < 1500; i++) assign(ids[rnd(ids.length)], rnd(2), codes[rnd(codes.length)]);
  for (const c of codes) for (const a of actionsOf(c)) for (const b of actionsOf(c)) {
    if (a === b || [a, b].includes('interact') && /strafe/.test(a + b)) continue;
    assert.ok(![...ACTIONS.get(a).ctx].some((x) => ACTIONS.get(b).ctx.includes(x)), `${c}: ${a} i ${b}`);
  }
});
clean('teksty pokazują klawisze gracza', () => {
  assert.equal(keyText('[E] Napad · [M]'), '[E] Napad · [M]'); assert.equal(keyText('‹up*› ↑ · [‹brake›] ręczny · pasek ‹slots›'), 'Spacja/Shift ↑ · [Spacja] ręczny · pasek 1–5');
  assign('interact', 0, 'KeyJ'); assign('fire', 0, 'Mouse4'); assign('slot2', 0, 'KeyZ');
  assert.equal(keyText('[E] Napad · uderzaj [LPM] · [drużyna] · [M]'), '[J] Napad · uderzaj [Mysz 5] · [drużyna] · [M]'); assert.equal(keyText('E', true), 'J'); assert.equal(keyText('E'), 'E'); assert.equal(keyText('‹slots›'), '1, Z, 3, 4, 5');
  setTrLang('en'); assert.equal(keyText(tr('[E] Wejdź do kryjówki')), '[J] Enter the hideout'); assert.equal(keyText('[LMB]'), '[Mouse 5]');
  assign('jump', 0, 'KeyK'); assert.equal(keyText(tr('[Spacja]')), '[K]'); assign('jump', 0, null); assert.equal(keyText('[Space]'), '[—]');
});
clean('każdy znacznik ‹…› w tekstach gry i tłumaczeniach to prawdziwa czynność', () => {
  const ids = (s) => [...s.matchAll(/‹(\w+)\*?›/g)].map((m) => m[1]), ok = (s) => ids(s).every((i) => i === 'slots' || ACTIONS.has(i));
  for (const t of gameTexts()) assert.ok(ok(t.text), t.where + t.text);
  for (const [k, v] of Object.entries(EN)) assert.deepEqual(ids(v).sort(), ids(k).sort(), k);
});
clean('uszkodzony zapis nie psuje gry, a reset innych ustawień nie rusza klawiszy', () => {
  setSetting('binds', { jump: 'x', crouch: [5, 'Escape'], nieznane: ['KeyA'] }); assert.deepEqual(bindsOf('jump'), ['Space', null]); assert.deepEqual(bindsOf('crouch'), [null, null]);
  assign('map', 0, 'KeyN'); resetSettings(); assert.deepEqual(bindsOf('map'), ['KeyN', null]); resetBinds(); assert.deepEqual(bindsOf('map'), ['KeyM', null]);
});
clean('gra nie sprawdza klawiszy na sztywno poza keys.js', () => {
  for (const f of ['game', 'voice', 'cctv', 'bigMap']) assert.doesNotMatch(fs.readFileSync(new URL(`../client/js/${f}.js`, import.meta.url), 'utf8'), /'(Key[A-Z]|Digit\d|ShiftLeft|F8|F3)'/, f);
});
