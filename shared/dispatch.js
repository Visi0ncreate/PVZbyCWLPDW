// v92: blokada wyjazdu policji na początku gry i zgłoszenia z tabletu policji [X] – to, co wspólne dla serwera i klienta.

// Ile sekund od początku gry policja nie może opuścić terenu komendy. W bardzo krótkich połowach najwyżej połowa ich czasu.
export const holdSec = (cfg) => (cfg.crews ? 0 : Math.max(0, Math.min(cfg.policeStartSec || 0, (cfg.roundDurationSec || 0) / 2)));
export const inRect = (b, x, z) => Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD;

// Rodzaje zgłoszeń. p – pilność (1 = najpilniejsze), ttl – po tylu sekundach od ostatniej wiadomości zgłoszenie wygasa
// (bez ttl kończy je dopiero wiadomość, że akcja się skończyła).
export const CALLS = {
  heist: { name: 'Napad', p: 1, img: 'map/sredni-napad' },
  jeweler: { name: 'Napad na jubilera', p: 1, img: 'map/jubiler' },
  breakout: { name: 'Odbijanie więźniów', p: 1, img: 'icons/klodka-otwarta' },
  help: { name: 'Wezwanie o wsparcie', p: 1, img: 'map/policja', ttl: 90 },
  downed: { name: 'Powalony złodziej', p: 1, img: 'icons/klodka-zamknieta' },
  mission: { name: 'Przemyt i kradzież samolotu', p: 2, img: 'map/misja' },
  volcano: { name: 'Porwanie Artura', p: 2, img: 'map/misja' },
  rotex: { name: 'Kradzież z Cichego Sklepu', p: 2, img: 'map/misja' },
  kombajn: { name: 'Włamanie do domu', p: 2, img: 'map/misja' },
  lysy: { name: 'Nielegalne plakaty', p: 3, img: 'map/misja', ttl: 90 },
  camera: { name: 'Fotoradar', p: 3, img: 'icons/alarm', ttl: 45 },
};
export const ARRIVE_R = 80; // m – tak blisko zgłoszenia policjant jest „na miejscu”

// Zgłoszenie z powiadomienia dla policji: { key, k } albo null, gdy to tylko informacja.
export function callOf(ev) {
  if (ev.x == null) return null;
  if (ev.kind === 'camera') return { key: 'cam' + ev.cam, k: 'camera' };
  if (ev.kind === 'downed') return ev.pid ? { key: 'd' + ev.pid, k: 'downed' } : null;
  if ((ev.kind !== 'heistAlert' && ev.kind !== 'missionAlert') || !ev.src) return null;
  if (/^h\d+$/.test(ev.src)) return { key: ev.src, k: 'heist' };
  return Object.hasOwn(CALLS, ev.src) ? { key: ev.src, k: ev.src } : null;
}

// Nazwa miejsca: miasto, w którym leży punkt, a poza miastami najbliższe miasto albo znane miejsce.
export function placeOf(map, x, z) {
  const t = map.towns.find((q) => x > q.minX && x < q.maxX && z > q.minZ && z < q.maxZ); if (t) return t.name;
  if (inRect(map.bases.police, x, z)) return 'Komenda policji';
  let best = null;
  for (const q of [...map.towns, ...Object.values(map.pois).filter((o) => o.name)]) { const d = Math.hypot(q.x - x, q.z - z); if (!best || d < best.d) best = { d, name: q.name }; }
  return best.name;
}
