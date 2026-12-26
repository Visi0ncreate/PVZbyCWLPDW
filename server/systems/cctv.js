// v45: monitoring miejski. Policjant w pokoju monitoringu dostaje w snapshocie także to, co dzieje się przy kamerach:
//  – ogląda jedną kamerę (p.cctv): pojazdy graczy i NPC przy niej, w każdym snapshocie,
//  – stoi w pokoju (ściana z monitorami): NPC przy kolejnych kamerach po kolei, żeby nie wysyłać pięciu miast naraz.
import { TEAMS } from '../../shared/config.js';
import { cctvOf, inCctvRoom, CCTV_RANGE, CCTV_WALL_NPC } from '../../shared/cctv.js';

export function canUse(g, p) { return p.team === TEAMS.POLICE && p.connected && p.state === 'alive' && !p.vehicleId && inCctvRoom(g.map, p); }

export function watch(g, p, i) {
  p.cctv = Number.isInteger(i) && cctvOf(g.map).cams[i] && canUse(g, p) ? i : null;
}

// Dokłada do snapshotu gracza (s) pojazdy i NPC spod kamer. common.v – wszystkie pojazdy.
export function feed(g, p, common, s) {
  if (!canUse(g, p)) { p.cctv = null; return; }
  const { cams } = cctvOf(g.map), one = p.cctv != null;
  const cam = one ? cams[p.cctv] : cams[p._camN = ((p._camN ?? -1) + 1) % cams.length];
  const near = (v) => (one ? [cam] : cams).some((c) => (v.x - c.x) ** 2 + (v.z - c.z) ** 2 < CCTV_RANGE ** 2);
  const have = new Set(s.v.map((v) => v.id));
  s.v = s.v.concat(common.v.filter((v) => !have.has(v.id) && near(v)));
  const seen = new Set(s.p.map((q) => q.id));
  s.p = s.p.concat(common.p.filter((q) => !seen.has(q.id) && near(q))); // v88
  const n = g.npcs.snapshot(cam.x, cam.z, true, one ? CCTV_RANGE : CCTV_WALL_NPC);
  s.n = { p: s.n.p.concat(n.p), c: s.n.c.concat(n.c) };
}

// Miejsca oglądane teraz na dużym obrazie – auta NPC nie znikają i nie pojawiają się w kadrze.
export function viewers(g) { const out = []; for (const p of g.players.values()) if (p.cctv != null) out.push(cctvOf(g.map).cams[p.cctv]); return out; }
