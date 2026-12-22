// v42: drabiny i pomosty billboardów – sprawdzanie ruchu gracza (ruch liczy klient: shared/physics.js, stepFoot).
//   p.climb = { l } – trzyma się drabiny map.ladders[l], p.perch = numer billboardu, na którego pomoście stoi
import { heightAt } from '../../shared/map.js';
import { platY, clampPerch, boardLocal } from '../../shared/lysy.js';
import { CLIMB_SPEED } from '../../shared/ladders.js';
import { dist } from '../../shared/geom.js';

const RUN = 9; // m/s – z takim zapasem można dobiec do drabiny między wiadomościami

// Klient podaje m.ld – numer drabiny, m.pc – numer billboardu. Zwraca true, gdy pozycję ustalono tutaj.
export function onMove(g, p, m) {
  const boards = g.map.lysy.boards, L = g.map.ladders[m.ld], pc = boards[m.pc];
  const on = p.climb ? g.map.ladders[p.climb.l] : null, dt = Math.max(0.05, g.now - p.lastMoveAt), reach = CLIMB_SPEED * 1.5 * dt;
  const back = () => { g.teleport(p, p.x, p.y, p.z, p.yaw); return true; };
  const stand = (pos, y) => {
    const prev = { x: p.x, z: p.z };
    p.x = pos.x; p.z = pos.z; p.y = y; p.yaw = m.yaw; p.lastMoveAt = g.now; p.jh = 0; p.crouch = !!m.cr && !p.climb;
    p.speed = Number.isFinite(m.speed) ? Math.min(Math.abs(m.speed), RUN) : 0;
    p.glide = false; p.fall = false; p.fallTop = null;
    g.enforceBases(p, prev);
    return true;
  };
  if (L) {
    const y = Math.max(L.y0, Math.min(L.y1, m.y));
    if (p.pallet != null || p.haul != null || p.glide || p.fall || on && on !== L) return back();
    if (!on && dist(p.x, p.z, L.x, L.z) > RUN * dt + 2.5) return back();
    if (Math.abs(y - p.y) > reach + (on ? 0.6 : 1.4)) return back(); // 1,4 m: można doskoczyć do szczebli
    p.perch = null; p.climb = { l: L.id };
    return stand(L, y);
  }
  if (pc) {
    if (on ? on.board !== pc || on.y1 - p.y > reach + 0.6 : p.perch !== pc.i) return back();
    const c = clampPerch(pc, m.x, m.z), l = boardLocal(pc, m.x, m.z);
    if (dist(c.x, c.z, m.x, m.z) > 2.5 || Math.abs(l.v) > 4) return back();
    p.climb = null; p.perch = pc.i;
    return stand(c, platY(pc));
  }
  if (p.perch != null) return back(); // z pomostu schodzi się tylko po drabinie
  if (!on) return false;
  // puścił drabinę: zeskok (m.fl), zejście na dole albo na górze (na podest / dach) – dalej zwykły ruch
  const top = !on.board && on.y1 - p.y <= reach + 0.6 && dist(m.x, m.z, on.top.x, on.top.z) < dist(m.x, m.z, on.foot.x, on.foot.z);
  if (!m.fl && !top && p.y - on.y0 > reach + 0.6) return back();
  p.climb = null;
  if (!m.fl) p.y = top ? on.y1 : on.y0;
  return false;
}

// Powalony, skuty, przeniesiony albo rozłączony nie wisi dalej na drabinie ani na pomoście.
export function update(g) {
  for (const p of g.players.values()) {
    if (p.perch == null && !p.climb) continue;
    const L = g.map.ladders[p.climb ? p.climb.l : p.perch], away = dist(p.x, p.z, L.x, L.z) > 8.5;
    if (!away && p.connected && p.state === 'alive' && !p.vehicleId) continue;
    p.climb = null; p.perch = null;
    if (away || p.vehicleId || p.state !== 'alive' && p.state !== 'downed') continue;
    const f = L.foot; p.x = f.x; p.z = f.z; p.y = heightAt(g.map, f.x, f.z);
    if (p.connected) g.teleport(p, f.x, null, f.z, p.yaw);
  }
}
