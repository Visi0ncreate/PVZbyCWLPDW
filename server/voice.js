// Czat głosowy – serwer tylko poznaje ze sobą przeglądarki (przekazuje opisy połączeń WebRTC) i mówi, kto na jakim
// kanale nadaje. Sam dźwięk idzie bezpośrednio między graczami i nigdy nie przechodzi przez serwer gry.
import { teamHears } from '../shared/voice.js';

const SDP_MAX = 14000, CAND_MAX = 600;
const okId = (s) => typeof s === 'string' && /^[\w-]{8,40}$/.test(s);

// Serwery pomocnicze WebRTC. STUN (darmowy) podpowiada przeglądarce jej adres. TURN pośredniczy, gdy bezpośrednie połączenie
// się nie uda (np. internet mobilny) – włącza się go zmiennymi środowiska TURN_URL, TURN_USER i TURN_PASS.
export function iceServers(env = process.env) {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  if (env.TURN_URL) list.push({ urls: env.TURN_URL.split(',').map((s) => s.trim()).filter(Boolean), username: env.TURN_USER || '', credential: env.TURN_PASS || '' });
  return list;
}

// Publiczne lobby: grają obcy, a połączenie bezpośrednie zdradza adres IP. Głos działa tam tylko przez TURN, a bez niego wcale.
export const allowed = (lobby, env = process.env) => !lobby.pub || !!env.TURN_URL;
export function setup(lobby, env = process.env) {
  if (!lobby.pub) return { ice: iceServers(env) };
  return { ice: env.TURN_URL ? iceServers(env).slice(1) : [], relay: 1 };
}
// Druga linia obrony po stronie serwera: z opisu połączenia znikają adresy inne niż adres pośrednika.
const viaRelay = (c) => / typ relay\b/.test(c);
const hideAddr = (c) => c.replace(/ raddr \S+ rport \d+/g, ' raddr 0.0.0.0 rport 0');
const relayOnly = (sdp) => sdp.split(/\r?\n/).filter((l) => !l.startsWith('a=candidate:') || viaRelay(l)).map(hideAddr).join('\r\n');

// Włączenie / wyłączenie czatu głosowego. sid = numer uruchomienia strony: po odświeżeniu jest nowy i inni łączą się od zera.
// Zwraca true, gdy coś się zmieniło (trzeba rozesłać lobby).
export function join(me, sid) {
  const v = okId(sid) ? sid : null;
  if ((me.voice ?? null) === v) return false;
  me.voice = v;
  return true;
}

// Przekazuje jednemu graczowi opis połączenia (d), adres (c) albo prośbę o ponowienie (again)
export function relay(lobby, me, m) {
  const to = lobby.players.get(m.to);
  if (!me.voice || !to || to === me || !to.voice || to.voice !== m.sid || !Number.isInteger(m.n)) return;
  const out = { t: 'rtc', from: me.id, sid: me.voice, n: m.n };
  if (m.again) out.again = 1;
  else if (m.d) {
    if ((m.d.type !== 'offer' && m.d.type !== 'answer') || typeof m.d.sdp !== 'string' || m.d.sdp.length > SDP_MAX) return;
    out.d = { type: m.d.type, sdp: lobby.pub ? relayOnly(m.d.sdp) : m.d.sdp };
  } else if (m.c) {
    const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = m.c;
    if (typeof candidate !== 'string' || candidate.length > CAND_MAX || (lobby.pub && !viaRelay(candidate))) return;
    const s = (v) => (typeof v === 'string' && v.length <= 64 ? v : null);
    out.c = { candidate: lobby.pub ? hideAddr(candidate) : candidate, sdpMid: s(sdpMid), sdpMLineIndex: Number.isInteger(sdpMLineIndex) ? sdpMLineIndex : null };
    if (s(usernameFragment)) out.c.usernameFragment = usernameFragment;
  } else return;
  to.conn?.send(out);
}

// Kto na jakim kanale nadaje. Przeciwnicy nie dowiadują się o rozmowie drużyny.
export function talk(lobby, me, m) {
  if (!me.voice) return;
  const ch = m.ch === 'team' || m.ch === 'near' ? m.ch : null;
  for (const p of lobby.players.values()) {
    if (p === me || !p.voice) continue;
    const hears = ch && (ch === 'near' || teamHears(me, p, lobby.settings.mode));
    p.conn?.send({ t: 'vt', from: me.id, ch: hears ? ch : null, sp: hears && m.sp ? 1 : 0 });
  }
}
