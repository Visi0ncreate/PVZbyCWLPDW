// Aplikacja: przełączanie ekranów (menu → lobby → gra → podsumowanie) i obsługa lobby.
import { Net } from './net.js';
import { getQualityMode, setQualityMode } from './perf.js';
import { GameClient } from './game.js';
import { esc, money } from './hud.js';
import { loadAssets } from './assets.js';
import { initAudio } from './audio.js';
import { startMusic, setMusicMood } from './music.js';
import { Chat } from './chat.js';
import { initSettingsUI, openSettings } from './settingsUI.js';

// ---------------- ekran wczytywania (v14): pierścień z procentami, etap i porady
let assetsFrac = 0;
const ARC = 2 * Math.PI * 52;
function setLoad(frac, stage) {
  const p = Math.max(0, Math.min(1, frac));
  const arc = document.getElementById('ldArc');
  if (arc) arc.style.strokeDashoffset = String(ARC * (1 - p));
  const pct = document.getElementById('ldPct'); if (pct) pct.textContent = Math.round(p * 100) + '%';
  if (stage) { const st = document.getElementById('ldStage'); st.textContent = stage; st.classList.toggle('done', stage.endsWith('!')); }
}
const TIPS = [
  'Złodzieje: gotówka przy sobie nie jest bezpieczna – zanieś ją do sejfu w bazie.',
  'Policja: kajdanki zabierają złodziejowi 60% gotówki, a on trafia do aresztu.',
  'Broń kupisz w sklepie w Skołyszynie, a pojazdy w salonie w Jaśle.',
  'Klawisz U zamyka i otwiera twoje auto – zamkniętego nikt nie ukradnie.',
  'Spacja w aucie to hamulec ręczny – idealny do driftu na zakrętach.',
  'Prawy przycisk myszy przybliża celownik i zmniejsza rozrzut.',
  'Ślusarz w porcie ma robotę: bus, łódź, samolot i lądowanie na wieżowcu w Jaśle (35% celu + paralotnia).',
  'Koledzy mogą odbić cię z aresztu przy drzwiach w budynku Policji.',
  'M otwiera dużą mapę, Tab ekwipunek, Esc – menu gry i ustawienia.',
  'Policja: w pokoju monitoringu na piętrze komendy [E] włącza kamery miejskie na żywo.',
  'Fotoradarów nie ma na mapie – uprzedza o nich niebieski znak „Kontrola prędkości” z obu stron drogi.',
  'Złodzieje: za szybka jazda obok fotoradaru zdradza policji twoją pozycję.',
];
let tipTimer = null;
function showLoading(on) {
  const el = document.getElementById('loading');
  el.classList.toggle('hidden', !on);
  clearInterval(tipTimer);
  if (!on) return;
  let i = Math.floor(Math.random() * TIPS.length);
  const tip = () => { const t = document.getElementById('ldTip'); t.classList.remove('in'); void t.offsetWidth; t.textContent = TIPS[i++ % TIPS.length]; t.classList.add('in'); };
  tip(); tipTimer = setInterval(tip, 4200);
}

// Modele 3D wczytujemy od razu w tle (menu/lobby), żeby start gry był natychmiastowy.
const assetsReady = loadAssets((f) => { assetsFrac = f; setLoad(f * 0.7); });

// ---------------- ustawienia i muzyka (start po pierwszym kliknięciu – wymóg przeglądarek)
initSettingsUI();
const kickAudio = () => { initAudio(); startMusic(); };
window.addEventListener('pointerdown', kickAudio);
window.addEventListener('keydown', kickAudio);
setMusicMood(0);

const $ = (id) => document.getElementById(id);
const net = new Net();
let pending = null; // wiadomości gry czekające na koniec wczytywania (patrz niżej)
let loadNo = 0;     // numer wczytywania – nowsze (albo koniec rundy) unieważnia poprzednie
const app = { pid: null, code: null, lobby: null, game: null };
const chat = app.chat = new Chat(net);
window.__pvz = app; // pomocne przy debugowaniu w konsoli

function show(screen) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === screen);
  document.body.classList.toggle('in-game', screen === 'game'); // tło menu (ujęcie mapy) tylko poza grą
  if (screen !== 'game') setMusicMood(0);
}
function toast(text, ms = 3500) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  $('toasts').appendChild(el); setTimeout(() => el.remove(), ms);
}

// ---------------- menu
$('nameInput').value = localStorage.getItem('pvz_name') || '';
$('gfxSelect').value = getQualityMode();
$('gfxSelect').onchange = () => setQualityMode($('gfxSelect').value);
$('menuSettings').onclick = () => openSettings('audio');
$('menuKeys').onclick = () => openSettings('keys');
const name = () => { const n = $('nameInput').value.trim(); localStorage.setItem('pvz_name', n); return n; };
$('createBtn').onclick = () => net.send({ t: 'create', name: name() });
$('joinBtn').onclick = () => {
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length < 4) { $('menuError').textContent = 'Wpisz kod lobby.'; return; }
  net.send({ t: 'join', code, name: name() });
};
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });
const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) $('codeInput').value = urlCode.toUpperCase();

// ---------------- lobby
$('copyCode').onclick = () => {
  const link = `${location.origin}/?code=${app.code}`;
  navigator.clipboard?.writeText(link).then(() => toast('Skopiowano link z kodem: ' + link), () => toast('Kod: ' + app.code));
};
const leave = () => { net.send({ t: 'leave' }); net.forget(); toMenu(); };
$('leaveBtn').onclick = leave;
// v34: wyjście z trwającej rundy (menu gry [Esc]) – drugie kliknięcie potwierdza
let leaveArmed = null;
const disarmLeave = () => { clearTimeout(leaveArmed); leaveArmed = null; $('pmLeave').textContent = '🚪 Wyjdź z gry'; };
$('pmLeave').onclick = () => {
  if (leaveArmed) { disarmLeave(); leave(); return; }
  $('pmLeave').textContent = 'Na pewno? Kliknij jeszcze raz';
  leaveArmed = setTimeout(disarmLeave, 4000);
};
// Ctrl+W w helikopterze (opadanie + do przodu) albo przypadkowe F5 zamykały grę bez pytania
window.addEventListener('beforeunload', (e) => { if (app.game) { e.preventDefault(); e.returnValue = ''; } });

// Koniec gry po stronie przeglądarki: sprząta świat 3D i przerywa trwające wczytywanie.
function endGame() {
  loadNo++; pending = null; disarmLeave();
  showLoading(false); chat.close();
  if (app.game) { const g = app.game; app.game = null; g.dispose(); }
}
function toMenu(text) { endGame(); chat.clear(); app.code = null; app.lobby = null; show('menu'); if (text) toast(text, 6000); }
$('startBtn').onclick = () => net.send({ t: 'start' });
const sendSettings = () => net.send({ t: 'settings', settings: { lootThreshold: +$('setLoot').value, roundMinutes: +$('setMin').value, allowMoneyTransfer: $('setTransfer').checked } });
for (const id of ['setLoot', 'setMin', 'setTransfer']) $(id).addEventListener('change', sendSettings);

function renderLobby(l) {
  app.lobby = l;
  const isHost = l.hostId === app.pid;
  $('lobbyCode').textContent = l.code;
  $('lobbyInfo').innerHTML = `${isHost ? '<b>Jesteś hostem.</b> Przypisz graczy do drużyn i kliknij Start.' : 'Czekaj, aż host przypisze drużyny i rozpocznie grę.'}<br>Graczy: ${l.players.length}${l.test ? `<br><b class="test-mode">🧪 Tryb testowy ${l.test === 2 ? '(1 000 000 $ na start)' : ''} – możesz grać sam w dowolnej drużynie.</b>` : ''}`;
  for (const col of document.querySelectorAll('.team-col')) {
    const team = col.dataset.team || null;
    const ul = col.querySelector('ul');
    ul.innerHTML = l.players.filter((p) => (p.team || null) === team).map((p) => `
      <li class="${p.id === app.pid ? 'me' : ''} ${p.connected ? '' : 'off'}">
        <span class="nm">${esc(p.name)}</span>
        ${p.id === l.hostId ? '<span class="tag">host</span>' : ''}
        ${!p.connected ? '<span class="tag">rozłączony</span>' : ''}
        ${isHost && l.state === 'lobby' ? `
          ${team !== 'police' ? `<button class="btn small" data-as="police" data-pid="${p.id}" title="Do policji">🚓</button>` : ''}
          ${team !== null ? `<button class="btn small ghost" data-as="" data-pid="${p.id}" title="Wypisz">↺</button>` : ''}
          ${team !== 'thieves' ? `<button class="btn small red" data-as="thieves" data-pid="${p.id}" title="Do złodziei">💰</button>` : ''}
          ${p.id !== app.pid ? `<button class="btn small ghost" data-kick="${p.id}" title="Wyrzuć">✕</button>` : ''}` : ''}
      </li>`).join('');
  }
  document.querySelectorAll('[data-as]').forEach((b) => b.onclick = () => net.send({ t: 'assign', pid: b.dataset.pid, team: b.dataset.as || null }));
  document.querySelectorAll('[data-kick]').forEach((b) => b.onclick = () => net.send({ t: 'kick', pid: b.dataset.kick }));
  const s = l.settings;
  for (const [id, val] of [['setLoot', s.lootThreshold], ['setMin', s.roundMinutes]]) if (document.activeElement !== $(id)) $(id).value = val;
  $('setTransfer').checked = s.allowMoneyTransfer;
  for (const el of $('settings').querySelectorAll('input,select')) el.disabled = !isHost;
  $('lobbyErrors').innerHTML = l.errors.map((e) => `<li>${esc(e)}</li>`).join('');
  $('startBtn').disabled = !isHost || l.errors.length > 0;
  $('startBtn').textContent = isHost ? 'Start' : 'Czekam na hosta…';
  // podsumowanie: przycisk tylko dla hosta
  $('backLobbyBtn').classList.toggle('hidden', !isHost);
  $('waitHost').textContent = isHost ? '' : 'Host może wrócić do lobby.';
  // v34: także po powrocie z zerwanego łącza, gdy runda już się skończyła (wcześniej zostawał zamrożony świat)
  if (l.state === 'lobby') { if (app.game || pending) endGame(); show('lobby'); }
}

// ---------------- podsumowanie
const REASONS = {
  all_jailed: 'Wszyscy złodzieje jednocześnie trafili do aresztu.',
  time: 'Upłynął czas rundy.',
  forfeit: 'Drużyna przeciwna opuściła grę (walkower).',
};
// Polska odmiana liczebników: 1 zlecenie, 2–4 zlecenia, 0 / 5+ zleceń (12–14 też „zleceń”)
function plural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10, t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
}
function renderSummary(r) {
  const thievesWin = r.winner === 'thieves';
  $('winner').innerHTML = thievesWin ? '<span class="thf">WYGRYWAJĄ ZŁODZIEJE</span>' : '<span class="pol">WYGRYWA POLICJA</span>';
  const bank = r.teamBank ?? r.totalLoot;
  $('reason').textContent = REASONS[r.reason] + (r.reason === 'time' ? ` Sejf złodziei ${money(bank)} ${bank >= r.threshold ? '≥' : '<'} próg ${money(r.threshold)}.` : '');
  const mm = Math.floor(r.durationSec / 60), ss = String(r.durationSec % 60).padStart(2, '0');
  $('sumStats').innerHTML = `<div><b>${money(bank)}</b>w sejfie złodziei (ukradziono ${money(r.totalLoot)}, przejęła policja ${money(r.lostLoot || 0)})</div><div><b>${r.heists}</b>udane napady (${r.heistsFailed} przerwanych)${r.missions ? ` · ${r.missions} ${plural(r.missions, 'zlecenie', 'zlecenia', 'zleceń')}` : ''}</div><div><b>${r.arrests}</b>zatrzymania (${r.bails} kaucji, ${r.breakouts || 0} odbić, ${r.eliminations || 0} eliminacji)</div><div><b>${mm}:${ss}</b>czas rundy · ${r.cameraFlashes} fotoradarów</div>`;
  renderRanking(r);
  show('summary');
}

// v25: ranking po rundzie – MVP, MVP drużyn, wyróżnienia i tabela z miejscami.
const TEAM_PL = { police: 'Policja', thieves: 'Złodzieje' };
const MEDAL = ['🥇', '🥈', '🥉'];
function renderRanking(r) {
  const players = r.players || [];
  players.forEach((p, i) => { if (p.place == null) p.place = i + 1; }); // starszy serwer – bez miejsc
  const mvp = r.best && r.best.score > 0 ? r.best : null;
  const me = players.find((p) => p.id === app.pid);
  const tm = (t) => `<span class="${t === 'police' ? 'pol' : 'thf'}">${TEAM_PL[t]}</span>`;
  // MVP rundy + najlepsi w drużynach
  const teamMvp = ['thieves', 'police'].map((t) => players.find((p) => p.id === r.mvp?.[t])).filter((p) => p && p.id !== mvp?.id);
  $('bestPlayer').innerHTML = mvp ? `<div class="mvp-main"><span class="mvp-badge">MVP</span><div><div class="mvp-name">${esc(mvp.name)}${mvp.id === app.pid ? ' <small>(ty)</small>' : ''}</div>
      <div class="muted">${tm(mvp.team)} · ${mvp.score} pkt · ${mvpLine(mvp)}</div></div></div>` +
    (teamMvp.length ? `<div class="mvp-teams">${teamMvp.map((p) => `<div class="mvp-team ${p.team}">⭐ MVP ${p.team === 'police' ? 'policji' : 'złodziei'}: <b>${esc(p.name)}</b> · ${p.score} pkt</div>`).join('')}</div>` : '')
    : '<div class="muted">Nikt nie zdobył punktów w tej rundzie.</div>';
  // moje miejsce
  const mine = me ? `<div class="my-place">Twoje miejsce: <b>${(me.score > 0 && MEDAL[me.place - 1]) || ''} ${me.place}.</b> z ${players.length} · <b>${me.score}</b> pkt${me.place === 1 && me.score > 0 ? ' – brawo!' : ''}</div>` : '';
  // wyróżnienia
  const aw = (r.awards || []).map((a) => `<div class="award ${a.pid === app.pid ? 'me' : ''}"><div class="aw-ic">${a.icon}</div><div><div class="aw-t">${esc(a.title)}</div>
      <div class="aw-n ${a.team === 'police' ? 'pol' : 'thf'}">${esc(a.name)}</div><div class="muted">${a.unit === 'money' ? money(a.value) : a.value} · ${esc(a.desc)}</div></div></div>`).join('');
  $('sumAwards').innerHTML = mine + (aw ? `<h3>Wyróżnienia</h3><div class="awards">${aw}</div>` : '');
  // tabela
  const act = (p) => p.team === 'thieves'
    ? `${p.heists} ${plural(p.heists, 'napad', 'napady', 'napadów')}${p.missions ? ` · ${p.missions} ${plural(p.missions, 'zlecenie', 'zlecenia', 'zleceń')}` : ''}${p.breakouts ? ` · ${p.breakouts} odb.` : ''}`
    : `${p.arrests} ${plural(p.arrests, 'zatrzymanie', 'zatrzymania', 'zatrzymań')}${p.elims ? ` · ${p.elims} elim.` : ''}${p.stops ? ` · ${p.stops} udaremn.` : ''}`;
  $('sumTable').innerHTML = '<tr><th>#</th><th>Gracz</th><th>Drużyna</th><th>Kasa</th><th>Akcje</th><th>Powalenia</th><th>Padł</th><th>Punkty</th></tr>' +
    players.map((p) => `<tr class="${p.id === app.pid ? 'me' : ''} ${p.place <= 3 && p.score > 0 ? 'top' : ''}"><td class="plc">${p.score > 0 && MEDAL[p.place - 1] ? MEDAL[p.place - 1] : p.place}</td>
      <td>${esc(p.name)}${p.id === mvp?.id ? ' <span class="mvp-tag">MVP</span>' : ''}${p.connected ? '' : ' <span class="muted">(rozł.)</span>'}</td><td>${tm(p.team)}</td>
      <td title="${p.team === 'thieves' ? 'ukradzione / wpłacone do sejfu' : 'przejęte od złodziei'}">${p.team === 'thieves' ? `${money(p.stolen)}<span class="muted"> / ${money(p.deposited || 0)}</span>` : money(p.seized || 0)}</td>
      <td>${act(p)}</td><td>${p.downs}</td><td>${(p.timesDowned || 0) + (p.jailed ? ` <span class="muted">· ${p.jailed}× areszt</span>` : '')}</td><td><b>${p.score}</b></td></tr>`).join('');
}
function mvpLine(p) {
  return p.team === 'thieves'
    ? `ukradł ${money(p.stolen)}, ${p.heists} ${plural(p.heists, 'napad', 'napady', 'napadów')}${p.missions ? `, ${p.missions} ${plural(p.missions, 'zlecenie', 'zlecenia', 'zleceń')}` : ''}`
    : `${p.arrests} ${plural(p.arrests, 'zatrzymanie', 'zatrzymania', 'zatrzymań')}, przejął ${money(p.seized || 0)}`;
}
$('backLobbyBtn').onclick = () => net.send({ t: 'backToLobby' });

// ---------------- sieć
net.on('_open', () => $('conn').classList.add('hidden'));
net.on('_close', () => $('conn').classList.remove('hidden'));
net.on('welcome', (m) => { app.pid = m.pid; app.code = m.code; $('menuError').textContent = ''; if (!m.resumed) show('lobby'); });
net.on('resumeFailed', () => toMenu(app.code ? 'Tej gry już nie ma na serwerze. Utwórz nowe lobby albo dołącz do innego.' : ''));
net.on('kicked', () => toMenu('Host usunął cię z lobby.'));
net.on('error', (m) => { $('menuError').textContent = m.text; toast(m.text); });
net.on('info', (m) => toast(m.text));
net.on('chat', (m) => chat.add(m));
net.on('lobby', renderLobby);
// v24: wiadomości gry, które przyjdą w trakcie wczytywania (zanim powstanie GameClient), czekają w kolejce.
// Wcześniej przepadały – a serwer wysyła niezmienione części snapshotu tylko raz, więc klient startował
// bez nich (np. bez listy napadów), HUD rzucał błąd w każdej klatce i zamiast świata był szary ekran.
const gameMsg = (type, fn) => net.on(type, (m) => { if (pending) pending.push([fn, m]); else if (app.game) fn(app.game, m); });
net.on('gameStart', async (m) => {
  // v34: ta sama runda po zerwaniu łącza – świat zostaje, serwer dośle pełny stan
  if (app.game && m.setup.gid && app.game.setup.gid === m.setup.gid) { app.game.onReconnect(m.setup); return; }
  endGame();
  const no = loadNo;
  pending = [];
  show('game');
  showLoading(true);
  setLoad(assetsFrac * 0.7, 'Wczytywanie modeli');
  await assetsReady;
  if (no !== loadNo) return;
  setLoad(0.75, 'Budowanie wyspy');
  await new Promise((r) => setTimeout(r, 60)); // pozwól przeglądarce narysować ekran ładowania
  if (no !== loadNo) return;
  try { app.game = new GameClient(net, m.setup, m.you); app.game.chat = chat; }
  catch (e) {
    console.error(e); leave();
    toast('Nie udało się uruchomić grafiki 3D. Włącz w przeglądarce akcelerację sprzętową (WebGL) albo użyj innej przeglądarki.', 12000);
    return;
  }
  { const q = pending || []; pending = null; for (const [fn, msg] of q) if (app.game) try { fn(app.game, msg); } catch (e) { console.error(e); } }
  setLoad(1, 'Gotowe!');
  setMusicMood(1);
  await new Promise((r) => setTimeout(r, 250));
  if (no === loadNo) showLoading(false);
});
gameMsg('s', (g, m) => g.onSnapshot(m));
gameMsg('tp', (g, m) => g.onTeleport(m));
gameMsg('seat', (g, m) => g.onSeat(m));
gameMsg('shot', (g, m) => g.onShot(m));
gameMsg('hit', (g, m) => g.onHit(m));
gameMsg('fx', (g, m) => g.onFx(m));
net.on('ev', (m) => { if (pending) pending.push([(g, mm) => g.onEvent(mm.ev), m]); else if (app.game) app.game.onEvent(m.ev); else if (m.ev.kind === 'error') toast(m.ev.text); });
net.on('end', (m) => {
  endGame();
  renderSummary(m.result);
});
net.connect();
