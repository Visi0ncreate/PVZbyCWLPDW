// Muzyka menu: plik istnieje, a długość pętli w grze zgadza się ze skryptem, który liczy utwór.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('menu gra utwór z pliku, który jest w grze', () => {
  const track = read('client/js/music.js').match(/MENU_TRACK = '([^']+)'/)[1];
  assert.ok(statSync(new URL('client/' + track, root)).size > 1e6);
  assert.deepEqual(readdirSync(new URL('client/audio/', root)), [track.replace('audio/', '')], 'bez nieużywanych nagrań');
});

test('pętla ma tyle sekund, ile utwór w skrypcie', () => {
  const py = read('tools/music/menu_theme.py'), js = read('client/js/music.js');
  const [, bpm, bars] = py.match(/SR, BPM, BARS, EDGE = \d+, (\d+), (\d+)/).map(Number);
  assert.equal(Number(js.match(/MENU_LOOP_SEC = ([\d.]+)/)[1]), +(bars * 4 * 60 / bpm).toFixed(3));
});
