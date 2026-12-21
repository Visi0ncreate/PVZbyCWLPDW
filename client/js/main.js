// Aplikacja: przełączanie ekranów (menu → lobby → gra → podsumowanie) i obsługa lobby.
import { Net } from './net.js';
import { getQualityMode, setQualityMode } from './perf.js';
import { GameClient } from './game.js';
import { esc, money } from './hud.js';
import { loadAssets } from './assets.js';
import { initAudio } from './audio.js';
import { startMusic, setMusicMood } from './music.js';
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
const app = { pid: null, code: null, lobby: null, game: null };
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
$('leaveBtn').onclick = () => { net.send({ t: 'leave' }); net.forget(); app.code = null; show('menu'); };
$('startBtn').onclick = () => net.send({ t: 'start' });
const sendSettings = () => net.send({ t: 'settings', settings: { lootThreshold: +$('setLoot').value, roundMinutes: +$('setMin').value, allowMoneyTransfer: $('setTransfer').checked } });
for (const id of ['setLoot', 'setMin', 'setTransfer']) $(id).addEventListener('change', sendSettings);

function renderLobby(l) {
  app.lobby = l;
  const isHost = l.hostId === app.pid;
  $('lobbyCode').textContent = l.code;
  $('lobbyInfo').innerHTML = `${isHost ? '<b>Jesteś hostem.</b> Przypisz graczy do drużyn i kliknij Start.' : 'Czekaj, aż host przypisze drużyny i rozpocznie grę.'}<br>Graczy: ${l.players.length}`;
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
  if (l.state === 'lobby' && !app.game) show('lobby');
  if (l.state === 'lobby' && document.getElementById('summary').classList.contains('active')) show('lobby');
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
  $('sumStats').innerHTML = `<div><b>${money(bank)}</b>w sejfie złodziei (ukradziono ${money(r.totalLoot)}, przejęła policja ${money(r.lostLoot || 0)})</div><div><b>${r.heists}</b>udane napady (${r.heistsFailed} przerwanych)${r.missions ? ` · ${r.missions} ${plural(r.missions, 'zlecenie', 'zlecenia', 'zleceń')} Ślusarza` : ''}</div><div><b>${r.arrests}</b>zatrzymania (${r.bails} kaucji, ${r.breakouts || 0} odbić, ${r.eliminations || 0} eliminacji)</div><div><b>${mm}:${ss}</b>czas rundy · ${r.cameraFlashes} fotoradarów</div>`;
  $('bestPlayer').innerHTML = r.best && r.best.score > 0 ? `🏆 Najlepszy gracz: <b>${esc(r.best.name)}</b> (${r.best.team === 'police' ? 'policja' : 'złodzieje'}) – ${r.best.score} pkt` : '';
  $('sumTable').innerHTML = '<tr><th>Gracz</th><th>Drużyna</th><th>Łup</th><th>Do sejfu</th><th>Napady</th><th>Zatrzymania</th><th>Powalenia</th><th>Punkty</th></tr>' +
    r.players.map((p) => `<tr><td>${esc(p.name)}${p.connected ? '' : ' <span class="muted">(rozł.)</span>'}</td><td class="${p.team === 'police' ? 'pol' : 'thf'}">${p.team === 'police' ? 'Policja' : 'Złodzieje'}</td><td>${p.team === 'thieves' ? money(p.stolen) : '–'}</td><td>${p.team === 'thieves' ? money(p.deposited || 0) : '–'}</td><td>${p.team === 'thieves' ? p.heists : '–'}</td><td>${p.team === 'police' ? p.arrests : '–'}</td><td>${p.downs}</td><td><b>${p.score}</b></td></tr>`).join('');
  show('summary');
}
$('backLobbyBtn').onclick = () => net.send({ t: 'backToLobby' });

// ---------------- sieć
net.on('_open', () => $('conn').classList.add('hidden'));
net.on('_close', () => $('conn').classList.remove('hidden'));
net.on('welcome', (m) => { app.pid = m.pid; app.code = m.code; $('menuError').textContent = ''; if (!m.resumed) show('lobby'); });
net.on('resumeFailed', () => show('menu'));
net.on('kicked', () => { toast('Host usunął cię z lobby.'); show('menu'); });
net.on('error', (m) => { $('menuError').textContent = m.text; toast(m.text); });
net.on('info', (m) => toast(m.text));
net.on('chat', (m) => toast(`${m.from}: ${m.text}`));
net.on('lobby', renderLobby);
// v24: wiadomości gry, które przyjdą w trakcie wczytywania (zanim powstanie GameClient), czekają w kolejce.
// Wcześniej przepadały – a serwer wysyła niezmienione części snapshotu tylko raz, więc klient startował
// bez nich (np. bez listy napadów), HUD rzucał błąd w każdej klatce i zamiast świata był szary ekran.
let pending = null;
const gameMsg = (type, fn) => net.on(type, (m) => { if (pending) pending.push([fn, m]); else if (app.game) fn(app.game, m); });
net.on('gameStart', async (m) => {
  if (app.game) { app.game.dispose(); app.game = null; }
  pending = [];
  show('game');
  showLoading(true);
  setLoad(assetsFrac * 0.7, 'Wczytywanie modeli');
  await assetsReady;
  setLoad(0.75, 'Budowanie wyspy');
  await new Promise((r) => setTimeout(r, 60)); // pozwól przeglądarce narysować ekran ładowania
  try { app.game = new GameClient(net, m.setup, m.you); }
  finally { const q = pending || []; pending = null; for (const [fn, msg] of q) if (app.game) try { fn(app.game, msg); } catch (e) { console.error(e); } }
  setLoad(1, 'Gotowe!');
  setMusicMood(1);
  await new Promise((r) => setTimeout(r, 250));
  showLoading(false);
});
gameMsg('s', (g, m) => g.onSnapshot(m));
gameMsg('tp', (g, m) => g.onTeleport(m));
gameMsg('seat', (g, m) => g.onSeat(m));
gameMsg('shot', (g, m) => g.onShot(m));
gameMsg('hit', (g, m) => g.onHit(m));
gameMsg('fx', (g, m) => g.onFx(m));
net.on('ev', (m) => { if (pending) pending.push([(g, mm) => g.onEvent(mm.ev), m]); else if (app.game) app.game.onEvent(m.ev); else if (m.ev.kind === 'error') toast(m.ev.text); });
net.on('end', (m) => {
  pending = null;
  if (app.game) { app.game.dispose(); app.game = null; }
  renderSummary(m.result);
});
net.connect();
