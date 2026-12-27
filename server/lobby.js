// Lobby: kody, host, przypisywanie drużyn, start, powrót do lobby, reconnect.
import { randomBytes, randomUUID } from 'node:crypto';
import { CONFIG, TEAMS, MODES, DEFAULT_MODE, CREWS } from '../shared/config.js';
import { Game } from './game.js';
import { otherTeam, halfSummary, matchResult } from './match.js';
import * as voice from './voice.js';
import { LIMITS, Tries, cleanMsg, cleanText, logError, safely } from './guard.js'; // v88

const CHAT_BURST = 4, CHAT_PER_SEC = 0.7; // v34: ochrona czatu przed zalewaniem

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bez 0/O/1/I
const NAME_MAX = 16;
const LIST_MAX = 60; // tyle publicznych gier naraz widać w menu
// Sekretne kody testowe: wpisane jako „kod gry” tworzą prywatne lobby, w którym można zagrać samemu
// (wystarczy 1 gracz w dowolnej drużynie). TEST2 dodatkowo daje 1 mln $ gotówki na start i najdroższe auto w garażu.
export const TEST_CODES = { TEST1: { level: 1, startMoney: 0 }, TEST2: { level: 2, startMoney: 1_000_000, topCar: true } };

export function makeCode(len = CONFIG.codeLength) {
  const bytes = randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return s;
}

export function cleanName(n) {
  const s = cleanText(n).replace(/[<>&"'`]/g, '').trim().slice(0, NAME_MAX);
  return s || `Gracz${Math.floor(Math.random() * 900 + 100)}`;
}

export class LobbyManager {
  constructor({ tickRate = CONFIG.tickRate, configOverrides = {}, autoTick = true } = {}) {
    this.lobbies = new Map();      // code -> lobby
    this.sessions = new Map();     // token -> { lobbyCode, playerId }
    this.tickRate = tickRate;
    this.configOverrides = configOverrides;
    this.autoTick = autoTick;
    this.tries = new Tries(); // v88: nieudane kody z jednego adresu
  }

  // conn: { send(obj), close() } – abstrakcja nad WebSocketem
  handle(conn, msg) {
    if (!cleanMsg(msg)) return;
    if (msg.t === 'create') return this.create(conn, msg.name, null, msg.pub === true);
    if (msg.t === 'list') return conn.send({ t: 'list', lobbies: this.publicList() });
    if (msg.t === 'join' && TEST_CODES[String(msg.code || '').toUpperCase().trim()]) return this.create(conn, msg.name, String(msg.code).toUpperCase().trim());
    if (msg.t === 'join') return this.join(conn, msg.code, msg.name);
    if (msg.t === 'resume') return this.resume(conn, msg.token);
    const ctx = conn.ctx;
    if (!ctx) return conn.send({ t: 'error', text: 'Najpierw utwórz lub dołącz do lobby.' });
    const lobby = this.lobbies.get(ctx.code);
    if (!lobby) return;
    const me = lobby.players.get(ctx.pid);
    if (!me) return;
    switch (msg.t) {
      case 'assign': return this.assign(lobby, me, msg.pid, msg.team, msg.crew);
      case 'settings': return this.settings(lobby, me, msg.settings);
      case 'start': return this.start(lobby, me);
      case 'backToLobby': return this.backToLobby(lobby, me);
      case 'kick': return this.kick(lobby, me, msg.pid);
      case 'leave': return this.leave(conn);
      case 'chat': return this.chat(lobby, me, msg.text, !!msg.team);
      case 'voice': return void (voice.join(me, msg.sid) && this.broadcastLobby(lobby));
      case 'rtc': return voice.relay(lobby, me, msg);
      case 'vt': return voice.talk(lobby, me, msg);
      default:
        if (lobby.state === 'game' && lobby.game) lobby.game.handle(me.id, msg);
    }
  }

  // Ramka binarna = paczka głosu (publiczne lobby)
  audio(conn, data) {
    const lobby = conn.ctx && this.lobbies.get(conn.ctx.code), me = lobby?.players.get(conn.ctx.pid);
    if (me) voice.audio(lobby, me, data);
  }

  create(conn, name, testCode = null, pub = false) {
    if (conn.ctx) this.leave(conn);
    // v88: jeden komputer nie zapełni serwera pustymi grami
    if (this.lobbies.size >= LIMITS.lobbies) return void conn.send({ t: 'error', text: 'Serwer jest pełny. Spróbuj za chwilę.' });
    if (conn.ip && [...this.lobbies.values()].filter((l) => l.ip === conn.ip).length >= LIMITS.lobbiesPerIp) return void conn.send({ t: 'error', text: 'Z tego łącza otwarto już za dużo gier.' });
    let code; do code = makeCode(); while (this.lobbies.has(code) || TEST_CODES[code]);
    const lobby = {
      code, ip: conn.ip || null, pub: pub && !testCode, banned: new Set(), hostId: null, test: testCode ? TEST_CODES[testCode].level : 0, testMoney: testCode ? TEST_CODES[testCode].startMoney : 0, testCar: !!TEST_CODES[testCode]?.topCar, state: 'lobby', players: new Map(), game: null, loop: null, lastResult: null,
      match: null, settings: { mode: DEFAULT_MODE, crews: 2, roundMinutes: CONFIG.roundDurationSec / 60, allowMoneyTransfer: CONFIG.allowMoneyTransfer },
    };
    this.lobbies.set(code, lobby);
    const p = this.addPlayer(lobby, conn, name);
    lobby.hostId = p.id;
    this.broadcastLobby(lobby);
    return lobby;
  }

  // Publiczne gry do listy w menu: najpierw te, do których da się wejść, a wśród nich najpełniejsze.
  publicList() {
    const out = [];
    for (const l of this.lobbies.values()) {
      const n = [...l.players.values()].filter((p) => p.connected).length;
      if (!l.pub || !n) continue;
      const s = l.settings;
      out.push({ code: l.code, host: l.players.get(l.hostId)?.name || '', n: l.players.size, max: CONFIG.maxPlayers, mode: s.mode, crews: s.crews, min: s.roundMinutes, open: l.state === 'lobby' && l.players.size < CONFIG.maxPlayers, on: l.state !== 'lobby' });
    }
    return out.sort((a, b) => b.open - a.open || b.n - a.n).slice(0, LIST_MAX);
  }

  join(conn, code, name) {
    code = String(code || '').toUpperCase().trim();
    if (this.tries.blocked(conn.ip)) return conn.send({ t: 'error', text: 'Za dużo błędnych kodów. Odczekaj chwilę.' });
    const lobby = this.lobbies.get(code);
    if (!lobby) this.tries.fail(conn.ip);
    code = code.slice(0, 12);
    if (!lobby) return conn.send({ t: 'error', text: `Nie ma lobby o kodzie ${code}.` });
    if (lobby.state !== 'lobby') return conn.send({ t: 'error', text: 'Gra w tym lobby już trwa. Poczekaj na koniec rundy.' });
    if (lobby.players.size >= CONFIG.maxPlayers) return conn.send({ t: 'error', text: 'Lobby jest pełne.' });
    if (lobby.banned.has(conn) || (conn.ip && lobby.banned.has(conn.ip))) return conn.send({ t: 'error', text: 'Host usunął cię z lobby.' });
    if (conn.ctx?.code === code && lobby.players.has(conn.ctx.pid)) return lobby; // v34: już tu jest – wyjście zamknęłoby puste lobby
    if (conn.ctx) this.leave(conn);
    this.addPlayer(lobby, conn, name);
    this.broadcastLobby(lobby);
    return lobby;
  }

  addPlayer(lobby, conn, name) {
    let n = cleanName(name);
    const names = new Set([...lobby.players.values()].map((p) => p.name));
    for (let i = 2; names.has(n); i++) n = `${cleanName(name).slice(0, NAME_MAX - 2)}${i}`;
    const p = { id: randomUUID().slice(0, 8), name: n, team: null, crew: null, conn, token: randomUUID(), connected: true, dropTimer: null };
    lobby.players.set(p.id, p);
    this.autoAssign(lobby);
    this.sessions.set(p.token, { code: lobby.code, pid: p.id });
    conn.ctx = { code: lobby.code, pid: p.id };
    conn.send({ t: 'welcome', pid: p.id, token: p.token, code: lobby.code, ...voice.setup(lobby) });
    return p;
  }

  resume(conn, token) {
    const s = this.sessions.get(token);
    const lobby = s && this.lobbies.get(s.code);
    const p = lobby && lobby.players.get(s.pid);
    if (!p) return conn.send({ t: 'resumeFailed' });
    if (p.conn && p.conn !== conn) { p.conn.ctx = null; try { p.conn.close(); } catch { /* */ } }
    clearTimeout(p.dropTimer);
    p.conn = conn; p.connected = true;
    conn.ctx = { code: lobby.code, pid: p.id };
    conn.send({ t: 'welcome', pid: p.id, token: p.token, code: lobby.code, resumed: true, ...voice.setup(lobby) });
    if (lobby.state === 'game' && lobby.game) {
      conn.send({ t: 'gameStart', setup: lobby.game.publicSetup(), you: p.id });
      lobby.game.setDisconnected(p.id, false);
    } else if (lobby.state === 'half') conn.send(this.halfMessage(lobby, p));
    else if (lobby.state === 'summary') conn.send({ t: 'end', result: lobby.lastResult });
    this.broadcastLobby(lobby);
  }

  // Wywoływane przy zamknięciu połączenia.
  disconnect(conn) {
    const ctx = conn.ctx;
    if (!ctx) return;
    const lobby = this.lobbies.get(ctx.code);
    const p = lobby && lobby.players.get(ctx.pid);
    if (!p || p.conn !== conn) return;
    p.connected = false; p.conn = null;
    if ((lobby.state === 'game' && lobby.game) || lobby.state === 'half') { // v47: w przerwie między połowami tak samo
      if (lobby.state === 'game') lobby.game.setDisconnected(p.id, true);
      // Gracz ma chwilę na powrót (odświeżenie strony / zerwane łącze).
      p.dropTimer = setTimeout(safely('dropTimer', () => this.removePlayer(lobby, p.id)), CONFIG.reconnectGraceSec * 1000);
    } else {
      p.dropTimer = setTimeout(safely('dropTimer', () => this.removePlayer(lobby, p.id)), 8000);
    }
    this.broadcastLobby(lobby);
  }

  leave(conn) {
    const ctx = conn.ctx;
    if (!ctx) return;
    conn.ctx = null;
    const lobby = this.lobbies.get(ctx.code);
    if (lobby) this.removePlayer(lobby, ctx.pid);
  }

  removePlayer(lobby, pid) {
    const p = lobby.players.get(pid);
    if (!p) return;
    clearTimeout(p.dropTimer);
    lobby.players.delete(pid);
    this.sessions.delete(p.token);
    if (p.conn) { p.conn.ctx = null; }
    if (lobby.game && lobby.state === 'game') lobby.game.removePlayer(pid);
    if (lobby.players.size === 0) return this.destroy(lobby);
    if (lobby.hostId === pid) {
      const next = [...lobby.players.values()].find((q) => q.connected) || [...lobby.players.values()][0];
      lobby.hostId = next.id;
      this.sendLobbyEvent(lobby, `${next.name} jest teraz hostem.`);
    }
    if (lobby.state === 'half' && this.forfeitInBreak(lobby)) return;
    this.broadcastLobby(lobby);
  }

  destroy(lobby) {
    clearInterval(lobby.loop); clearTimeout(lobby.breakTimer);
    for (const p of lobby.players.values()) { clearTimeout(p.dropTimer); this.sessions.delete(p.token); }
    this.lobbies.delete(lobby.code);
  }

  // v48: przydział do ekipy jest osobny od drużyny, więc zmiana trybu niczego nie kasuje
  assign(lobby, me, pid, team, crew) {
    // w publicznym lobby każdy sam wybiera stronę; wypisać (co blokuje start) może tylko host
    const own = lobby.pub && pid === me.id && (lobby.settings.mode === 'crews' ? crew != null : !!team);
    if ((me.id !== lobby.hostId && !own) || lobby.state !== 'lobby') return;
    const p = lobby.players.get(pid);
    if (!p) return;
    if (lobby.settings.mode === 'crews') p.crew = Number.isInteger(crew) && crew >= 0 && crew < lobby.settings.crews ? crew : null;
    else p.team = team === TEAMS.POLICE || team === TEAMS.THIEVES ? team : null;
    this.broadcastLobby(lobby);
  }

  // Publiczne lobby: obcy ludzie nie czekają, aż host ich przypisze – trafiają tam, gdzie jest najmniej osób.
  autoAssign(lobby) {
    if (!lobby.pub) return;
    const crews = lobby.settings.mode === 'crews', key = crews ? 'crew' : 'team';
    const sides = crews ? CREWS.slice(0, lobby.settings.crews).map((_, i) => i) : [TEAMS.THIEVES, TEAMS.POLICE];
    const ps = [...lobby.players.values()], count = (s) => ps.filter((p) => p[key] === s).length;
    for (const p of ps) if (p[key] == null) p[key] = sides.reduce((a, s) => (count(s) < count(a) ? s : a));
  }

  settings(lobby, me, s) {
    if (me.id !== lobby.hostId || lobby.state !== 'lobby' || !s) return;
    const st = lobby.settings;
    if (MODES.some((m) => m.id === s.mode && m.ready)) st.mode = s.mode; // v47
    if (s.crews === 2 || s.crews === 3) { st.crews = s.crews; for (const p of lobby.players.values()) if (p.crew >= s.crews) p.crew = null; } // v48
    if (s.mode || s.crews) this.autoAssign(lobby);
    if (s.roundMinutes != null) st.roundMinutes = Math.min(CONFIG.maxRoundMinutes, Math.max(1, Math.round(+s.roundMinutes) || CONFIG.roundDurationSec / 60));
    if (s.allowMoneyTransfer != null) st.allowMoneyTransfer = !!s.allowMoneyTransfer;
    this.broadcastLobby(lobby);
  }

  validate(lobby) {
    const ps = [...lobby.players.values()].filter((p) => p.connected);
    const errors = [];
    if (lobby.settings.mode === 'crews') { // v48
      const list = CREWS.slice(0, lobby.settings.crews);
      if (lobby.test) { if (!ps.some((p) => p.crew != null)) errors.push('Wybierz ekipę.'); }
      else for (const [i, c] of list.entries()) if (!ps.some((p) => p.crew === i)) errors.push(`Ekipa ${c.name} nie ma jeszcze nikogo.`);
      const un = ps.filter((p) => p.crew == null);
      if (un.length) errors.push(`Nieprzypisani gracze: ${un.map((p) => p.name).join(', ')}.`);
      return errors;
    }
    if (lobby.test) {
      // tryb testowy: wystarczy jeden gracz w dowolnej drużynie
      if (!ps.some((p) => p.team)) errors.push('Wybierz drużynę (policja albo złodzieje).');
    } else {
      if (!ps.some((p) => p.team === TEAMS.POLICE)) errors.push('Potrzebny co najmniej 1 policjant.');
      if (!ps.some((p) => p.team === TEAMS.THIEVES)) errors.push('Potrzebny co najmniej 1 złodziej.');
    }
    const un = ps.filter((p) => !p.team);
    if (un.length) errors.push(`Nieprzypisani gracze: ${un.map((p) => p.name).join(', ')}.`);
    return errors;
  }

  start(lobby, me) {
    if (me.id !== lobby.hostId || lobby.state !== 'lobby') return;
    const errors = this.validate(lobby);
    if (errors.length) return me.conn?.send({ t: 'error', text: errors.join(' ') });
    // gracze rozłączeni w lobby nie wchodzą do gry
    for (const p of [...lobby.players.values()]) if (!p.connected) this.removePlayer(lobby, p.id);
    const s = lobby.settings;
    lobby.match = null;
    // v48: bez progu wygranej – od stałej kwoty liczą się tylko nagrody za misje
    if (s.mode === 'crews') return this.launch(lobby, { lootThreshold: CONFIG.lootThreshold, roundDurationSec: s.roundMinutes * 60, crews: s.crews });
    // v47: strony meczu – A zaczyna jako złodzieje, B jako policja
    lobby.match = { sides: new Map([...lobby.players.values()].map((p) => [p.id, p.team === TEAMS.THIEVES ? 'A' : 'B'])), halves: [], results: [] };
    this.startHalf(lobby);
  }

  // v47: jedna połowa trybu „Zamiana stron”. Każda to osobna gra – mapa, misje, kasa i ekwipunek startują od zera.
  startHalf(lobby) {
    const M = lobby.match, n = M.results.length + 1;
    this.launch(lobby, {
      lootThreshold: CONFIG.lootThreshold, // bez progu wygranej – od tej kwoty liczą się tylko nagrody za misje i kaucja
      roundDurationSec: (lobby.settings.roundMinutes * 60) / 2,
      half: { n, target: n === 2 ? M.halves[0].bank : null },
    });
  }

  launch(lobby, round) {
    const s = lobby.settings;
    const config = { ...this.configOverrides, ...round, allowMoneyTransfer: s.allowMoneyTransfer };
    if (lobby.test) {
      config.testMode = true; // bez walkowera, gdy brak drugiej drużyny
      config.startTopCar = lobby.testCar;
      if (lobby.testMoney) config.startMoney = { [TEAMS.POLICE]: lobby.testMoney, [TEAMS.THIEVES]: lobby.testMoney };
    }
    lobby.game = new Game({
      players: [...lobby.players.values()].map((p) => (round.crews ? { id: p.id, name: p.name, team: TEAMS.THIEVES, crew: p.crew } : { id: p.id, name: p.name, team: p.team })),
      config,
      send: (pid, m) => { const p = lobby.players.get(pid); if (p && p.conn) p.conn.send(m); },
      onEnd: (result) => this.onGameEnd(lobby, result),
      ready: (pid) => lobby.players.get(pid)?.conn?.ready?.() !== false,
    });
    lobby.state = 'game';
    // v47: kto zerwał łącze w przerwie, wchodzi do drugiej połowy jako rozłączony (ma czas na powrót)
    for (const p of lobby.players.values()) if (!p.connected) lobby.game.setDisconnected(p.id, true);
    for (const p of lobby.players.values()) p.conn?.send({ t: 'gameStart', setup: lobby.game.publicSetup(), you: p.id });
    if (this.autoTick) {
      const ms = 1000 / this.tickRate, every = 1 / (CONFIG.snapshotRate || this.tickRate);
      let acc = 0;
      lobby.loop = setInterval(() => {
        const g = lobby.game;
        if (!g) return;
        // v34: błąd w jednej rundzie nie może wyłączyć serwera ani pozostałych lobby
        try {
          g.tick();
          // snapshoty rzadziej niż ticki logiki (domyślnie 15/s, klient interpoluje ruch)
          acc += 1 / this.tickRate;
          if (!g.ended && acc >= every - 1e-6) { acc = Math.min(acc - every, every); g.broadcastSnapshots(); }
        } catch (e) {
          if (!(lobby.errorAt > Date.now() - 5000)) { lobby.errorAt = Date.now(); console.error(`Błąd w pętli gry (lobby ${lobby.code})`, e); }
        }
      }, ms);
    }
    this.broadcastLobby(lobby);
  }

  onGameEnd(lobby, result) {
    clearInterval(lobby.loop); lobby.loop = null;
    const M = lobby.match;
    if (M) {
      M.results.push(result); M.halves.push(halfSummary(result, M.sides));
      if (M.results.length < 2 && result.reason !== 'forfeit') return this.startBreak(lobby);
      return this.finishMatch(lobby, result.reason === 'forfeit' ? M.halves.at(-1)[result.winner === TEAMS.THIEVES ? 'thieves' : 'police'] : null);
    }
    lobby.state = 'summary';
    lobby.lastResult = result;
    this.broadcastLobby(lobby);
  }

  // v47: przerwa – zamiana ról i odliczanie do drugiej połowy
  startBreak(lobby) {
    const sec = this.configOverrides.halfBreakSec ?? CONFIG.halfBreakSec;
    lobby.state = 'half';
    lobby.game = null;
    for (const p of lobby.players.values()) p.team = p.team && otherTeam(p.team);
    lobby.breakEndsAt = Date.now() + sec * 1000;
    for (const p of lobby.players.values()) p.conn?.send(this.halfMessage(lobby, p));
    this.broadcastLobby(lobby);
    if (this.forfeitInBreak(lobby)) return;
    lobby.breakTimer = setTimeout(safely('breakTimer', () => { if (lobby.state === 'half') this.startHalf(lobby); }), sec * 1000);
  }

  halfMessage(lobby, p) {
    return { t: 'half', half: lobby.match.halves[0], side: lobby.match.sides.get(p.id), team: p.team, sec: Math.max(0, (lobby.breakEndsAt - Date.now()) / 1000) };
  }

  // Cała drużyna wyszła w przerwie – druga połowa nie ma sensu.
  forfeitInBreak(lobby) {
    if (lobby.test) return false;
    const left = new Set([...lobby.players.keys()].map((id) => lobby.match.sides.get(id)));
    if (left.size > 1) return false;
    this.finishMatch(lobby, [...left][0]);
    return true;
  }

  // forfeitSide: strona, która wygrywa walkowerem (null = decydują sejfy)
  finishMatch(lobby, forfeitSide = null) {
    clearTimeout(lobby.breakTimer);
    const M = lobby.match, result = matchResult(M, forfeitSide);
    // do lobby wracają drużyny z początku meczu
    for (const p of lobby.players.values()) p.team = M.sides.get(p.id) === 'A' ? TEAMS.THIEVES : TEAMS.POLICE;
    lobby.state = 'summary'; lobby.game = null; lobby.match = null;
    lobby.lastResult = result;
    for (const p of lobby.players.values()) p.conn?.send({ t: 'end', result });
    this.broadcastLobby(lobby);
  }

  backToLobby(lobby, me) {
    if (me.id !== lobby.hostId || lobby.state !== 'summary') return;
    lobby.state = 'lobby'; lobby.game = null;
    for (const p of [...lobby.players.values()]) if (!p.connected) this.removePlayer(lobby, p.id);
    if (!this.lobbies.has(lobby.code)) return;
    this.broadcastLobby(lobby);
  }

  kick(lobby, me, pid) {
    if (me.id !== lobby.hostId || pid === me.id || lobby.state !== 'lobby') return;
    const p = lobby.players.get(pid);
    if (!p) return;
    // do publicznego lobby wróciłby jednym kliknięciem; adresu hosta nie blokujemy (domownicy za tym samym łączem)
    if (lobby.pub && p.conn) { lobby.banned.add(p.conn); if (p.conn.ip && p.conn.ip !== me.conn?.ip) lobby.banned.add(p.conn.ip); }
    p.conn?.send({ t: 'kicked' });
    this.removePlayer(lobby, pid);
  }

  // team = true: tylko do swojej drużyny (w trakcie rundy)
  chat(lobby, me, text, team = false) {
    const t = cleanText(text || '').replace(/[<>]/g, '').trim().slice(0, 140);
    if (!t) return;
    const now = Date.now();
    me.chatBudget = Math.min(CHAT_BURST, (me.chatBudget ?? CHAT_BURST) + ((now - (me.chatAt || now)) / 1000) * CHAT_PER_SEC); me.chatAt = now;
    if (me.chatBudget < 1) return me.conn?.send({ t: 'info', text: 'Piszesz za szybko – poczekaj chwilę.' });
    me.chatBudget--;
    const crews = lobby.settings.mode === 'crews', side = (p) => (crews ? p.crew : p.team); // v48: w trybie z ekipami – do swojej ekipy
    const only = team && lobby.state === 'game' ? side(me) : null;
    for (const p of lobby.players.values()) if (only == null || side(p) === only) p.conn?.send({ t: 'chat', from: me.name, team: crews ? 'thieves' : me.team, crew: crews ? me.crew ?? undefined : undefined, text: t, only: only ? 1 : 0 });
  }

  sendLobbyEvent(lobby, text) {
    for (const p of lobby.players.values()) p.conn?.send({ t: 'info', text });
  }

  broadcastLobby(lobby) {
    const base = {
      t: 'lobby', code: lobby.code, pub: lobby.pub, test: lobby.test, hostId: lobby.hostId, state: lobby.state, settings: lobby.settings,
      players: [...lobby.players.values()].map((p) => ({ id: p.id, name: p.name, team: p.team, crew: p.crew, connected: p.connected, vc: p.voice || undefined })),
      errors: this.validate(lobby),
    };
    for (const p of lobby.players.values()) p.conn?.send(base);
  }
}
