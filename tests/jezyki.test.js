// Język angielski: każdy tekst z kodu ma tłumaczenie, liczby i nicki zostają całe, wybór języka przy pierwszym uruchomieniu.
import test from 'node:test';
import assert from 'node:assert/strict';
import EN from '../client/js/en.js';
import { tr, raw, setTrLang } from '../client/js/tr.js';
import { pickLang } from '../client/js/i18n.js';
import { gameTexts } from './jezyki.helper.js';

const PL = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;
// zostają bez zmian: linie autobusowe, nazwiska policjantów, próbki liter do wczytania czcionki, komunikaty dla programisty
const KEEP = /^(MKS Jasło|Zając|Kozioł|Aą|AąŁż|Łł|Ł|brak części .*|PVZ – Policja vs Złodzieje działa na .*)$/;
const store = (o) => ({ getItem: (k) => o[k] ?? null });
const en = (f) => { setTrLang('en'); try { return f(); } finally { setTrLang('pl'); } };

test('języki: każdy polski tekst z kodu ma angielskie tłumaczenie', () => {
  const missing = en(() => gameTexts().filter((t) => PL.test(t.text) && !KEEP.test(t.fill(['7'])) && PL.test(tr(t.fill(['7'])))).map((t) => `${t.where}: ${t.text.replace(/\u0001/g, '{…}')}`));
  assert.deepEqual(missing, [], 'dopisz te teksty do client/js/en.js');
});
test('języki: tłumaczenie ma te same wstawki co oryginał i żadnych polskich liter', () => {
  const ids = (s) => [...s.matchAll(/\{!?(\d)\}/g)].map((m) => m[1]).sort().join();
  for (const [k, v] of Object.entries(EN)) { assert.equal(ids(v), ids(k), k); if (!KEEP.test(v)) assert.doesNotMatch(v, PL, k); }
});
test('języki: tekst z wstawkami trafia we własny wzorzec', () => en(() => {
  const put = (s) => s.replace(/\{!?(\d)\}/g, (_, n) => `X${n}`), bad = [];
  for (const [k, v] of Object.entries(EN)) if (/\{\d\}/.test(k) && !/\}\{/.test(k) && tr(put(k)) !== put(v)) bad.push([k, tr(put(k))]);
  assert.deepEqual(bad, []);
}));
test('języki: komunikaty serwera, kwoty, klawisze i nicki', () => en(() => {
  assert.equal(tr('Kupiono: Karabin szturmowy (−12 500 $). Odbierz ją u kwatermistrza w komendzie – jest twoja do końca rundy.'), "Bought: Assault rifle (−$12,500). Collect it from the quartermaster at headquarters – it's yours until the end of the round.");
  assert.equal(tr('Baza wpłacił $5000. W sejfie: $12\u00a0500.'), 'Baza deposited $5,000. In the safe: $12,500.');
  assert.equal(tr('Rybak zatrzymał: Policja. Przejęto $300, nagroda.').startsWith('Rybak arrested Policja.'), true, 'nick jak słowo z gry');
  assert.equal(tr('[E] Wejdź do kryjówki'), '[E] Enter the hideout');
  assert.equal(tr('JASTRZĘBIE MIASTO'), 'HAWK CITY');
  assert.equal(tr('Lombard (Jastrzębie Miasto)'), 'Pawnshop (Hawk City)');
  assert.equal(tr(raw('Policja')), 'Policja');
  assert.equal(tr('120'), '120');
}));
test('języki: po polsku nic się nie zmienia', () => { setTrLang('pl'); assert.equal(tr('Sejf drużyny: 5 000 $'), 'Sejf drużyny: 5 000 $'); assert.equal(tr(raw('Ola')), 'Ola'); });
test('języki: pierwsze uruchomienie po angielsku, dotychczasowi gracze zostają przy polskim, wybór jest pamiętany', () => {
  assert.equal(pickLang(store({})), 'en');
  assert.equal(pickLang(store({ pvz_name: 'Ola' })), 'pl');
  assert.equal(pickLang(store({ pvz_name: 'Ola', pvz_lang: 'en' })), 'en');
  assert.equal(pickLang(store({ pvz_lang: 'pl' })), 'pl');
});
