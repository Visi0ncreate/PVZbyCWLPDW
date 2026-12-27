// Aplikacja: przełączanie ekranów (menu → lobby → gra → podsumowanie) i obsługa lobby.
import './i18n.js'; // pierwszy: wybór języka
import { iconHtml } from './uiIcons.js';
import { Net } from './net.js';
import { GameClient } from './game.js';
import { esc, money } from './hud.js';
import { loadAssets } from './assets.js';
import { initAudio } from './audio.js';
import { startMusic, setMusicMood } from './music.js';
import { Chat } from './chat.js';
import { voice } from './voice.js';
import { MODES, CREWS } from '../shared/config.js';
import { initSettingsUI, openSettings, closeSettings, settingsOpen } from './settingsUI.js';
import { startMenuFx } from './menuFx.js';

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
  'Broń kupisz w sklepie w Słonecznej Dolinie, a pojazdy w salonie w Jastrzębim Mieście.',
  'Klawisz ‹lock› zamyka i otwiera twoje auto – zamkniętego nikt nie ukradnie.',
  '‹brake› w aucie to hamulec ręczny – idealny do driftu na zakrętach.',
  'Motocykl: ‹sprint› + ‹fwd› stawia go na tylnym kole. Puszczaj ‹sprint› na chwilę, żeby złapać równowagę.',
  'Pick-up z przyczepką: przy cofaniu przyczepka skręca w drugą stronę. Złożyła się? Podjedź kawałek do przodu.',
  '‹aim› przybliża celownik i zmniejsza rozrzut.',
  'Rybak w porcie ma robotę: bus, łódź, samolot i lądowanie na wieżowcu w Jastrzębim Mieście (30 000 $ + paralotnia).',
  'Koledzy mogą odbić cię z aresztu przy drzwiach w budynku Policji.',
  '‹map› otwiera dużą mapę, ‹inventory› ekwipunek, Esc – menu gry i ustawienia.',
  'Policja: w pokoju monitoringu na piętrze komendy [E] włącza kamery miejskie na żywo.',
  'Fotoradarów nie ma na mapie – uprzedza o nich niebieski znak „Kontrola prędkości” z obu stron drogi.',
  'Złodzieje: za szybka jazda obok fotoradaru zdradza policji twoją pozycję.',
];
// v48: podpowiedzi do trybu z ekipami
const CREW_TIPS = [
  'Liczy się sejf i zakupy w sklepach. Gotówka przy sobie na koniec rundy przepada.',
  'Każda ekipa ma jedną bazę. Do cudzej nie wejdziesz.',
  'Powal rywala i dobij go, a dostaniesz część gotówki, którą miał przy sobie.',
  'Zlecenie należy do ekipy, która wzięła je pierwsza. Reszta może jej tylko przeszkodzić.',
  'Policją steruje komputer. Dostaje te same zgłoszenia o napadach i strzela, ale da się ją zgubić i zastrzelić.',
  'Napady, misje i zabójstwa podnoszą twoją obławę. Im wyższa, tym więcej patroli cię ściga i tym później odpuszczają.',
  'Przy obławie 0 policja cię nie zaczepia. Pasek spada, gdy zgubisz pościg.',
  ...TIPS.filter((t) => !/Policj|aresztu/.test(t) && !t.startsWith('Złodzieje')),
];
let tipTimer = null;
function showLoading(on) {
  const el = document.getElementById('loading');
  el.classList.toggle('hidden', !on);
  clearInterval(tipTimer);
  if (!on) return;
  const tips = app.lobby?.settings.mode === 'crews' ? CREW_TIPS : TIPS;
  let i = Math.floor(Math.random() * tips.length);
  const tip = () => { const t = document.getElementById('ldTip'); t.classList.remove('in'); void t.offsetWidth; t.textContent = tips[i++ % tips.length]; t.classList.add('in'); };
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
voice.init(net, app, toast);
window.__pvz = app; // pomocne przy debugowaniu w konsoli

function show(screen) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === screen);
  document.body.classList.toggle('in-game', screen === 'game'); // tło menu (ujęcie mapy) tylko poza grą
  document.body.dataset.screen = screen; // v49: pasek boczny i scena w tle
  if (screen !== 'menu') openBox(null);
  if (screen !== 'game') setMusicMood(0);
}
function toast(text, ms = 3500) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  $('toasts').appendChild(el); setTimeout(() => el.remove(), ms);
}

// ---------------- menu
$('nameInput').value = localStorage.getItem('pvz_name') || '';
const icon = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
// okna przy pasku: 'create' (publiczne czy prywatne), 'join' (lista i kod) albo null
let listTimer = null;
function openBox(box) {
  for (const b of ['create', 'join']) {
    $(`${b}Box`).classList.toggle('hidden', b !== box); document.body.classList.toggle(`${b}-open`, b === box);
    $(b === 'join' ? 'joinOpen' : 'createBtn').setAttribute('aria-expanded', b === box);
  }
  clearInterval(listTimer); listTimer = null;
  if (box) closeSettings();
  if (box === 'join') { $('codeInput').focus(); askList(); listTimer = setInterval(askList, 3000); } else $('menuError').textContent = '';
}
const askList = () => net.send({ t: 'list' });
const toggleBox = (box) => openBox($(`${box}Box`).classList.contains('hidden') ? box : null);
// Publiczne gry. Lista odświeża się co 3 s, więc przebudowujemy ją tylko po zmianie (nie gubi kliknięcia ani fokusu).
let listKey = '';
function renderList(list) {
  const key = JSON.stringify(list); if (key === listKey) return; listKey = key;
  const focus = document.activeElement?.dataset?.join;
  $('pubList').innerHTML = list.map((l) => `<div class="pub-row${l.open ? '' : ' shut'}"><div class="pub-main"><b translate="no">${esc(l.host)}</b><span>${MODES.find((m) => m.id === l.mode)?.name || ''}</span></div>
    <span class="pub-min">${l.min} min</span><span class="pub-n">${l.n}/${l.max}</span>
    ${l.open ? `<button class="btn" data-join="${esc(l.code)}">Dołącz</button>` : `<span class="pub-state">${l.on ? 'Gra trwa' : 'Pełne'}</span>`}</div>`).join('')
    || '<div class="pub-empty"><span>Nikt teraz nie czeka na graczy. Utwórz publiczne lobby, a inni zobaczą je tutaj.</span><button class="btn" data-newpub>Utwórz publiczne</button></div>';
  for (const b of $('pubList').querySelectorAll('[data-join]')) { b.onclick = () => net.send({ t: 'join', code: b.dataset.join, name: name() }); if (b.dataset.join === focus) b.focus(); }
  const n = $('pubList').querySelector('[data-newpub]'); if (n) n.onclick = () => create(true);
}
// drugie kliknięcie tej samej pozycji zamyka okno
const toggleSettings = (tab) => { if (settingsOpen() && (tab === 'keys') === (document.body.dataset.set === 'keys')) closeSettings(); else { openBox(null); openSettings(tab); } };
$('joinOpen').onclick = () => toggleBox('join');
$('createBtn').onclick = () => toggleBox('create');
for (const id of ['joinClose', 'createClose']) $(id).onclick = () => openBox(null);
for (const id of ['menuSettings', 'lobbySettings']) $(id).onclick = () => toggleSettings('audio');
for (const id of ['menuKeys', 'lobbyKeys']) $(id).onclick = () => toggleSettings('keys');
document.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !settingsOpen()) openBox(null); });
$('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
// ze schowka: sam kod albo cały link od hosta
$('pasteCode').onclick = async () => {
  try {
    const t = (await navigator.clipboard.readText()).trim(), code = (/[?&]code=([a-z0-9]+)/i.exec(t)?.[1] || t).toUpperCase();
    if (!/^[A-Z0-9]{4,6}$/.test(code)) { $('menuError').textContent = 'W schowku nie ma kodu lobby.'; return; }
    $('codeInput').value = code; $('menuError').textContent = '';
  } catch { $('menuError').textContent = 'Przeglądarka nie dała dostępu do schowka. Wklej kod skrótem Ctrl+V.'; }
  $('codeInput').focus();
};
startMenuFx();
const name = () => { const n = $('nameInput').value.trim(); localStorage.setItem('pvz_name', n); return n; };
const create = (pub) => { openBox(null); net.send({ t: 'create', name: name(), pub }); };
$('createPub').onclick = () => create(true);
$('createPriv').onclick = () => create(false);
$('joinBtn').onclick = () => {
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length < 4) { $('menuError').textContent = 'Wpisz kod lobby.'; return; }
  net.send({ t: 'join', code, name: name() });
};
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });
const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) { $('codeInput').value = urlCode.toUpperCase(); openBox('join'); }

// ---------------- lobby
$('copyCode').onclick = () => {
  const link = `${location.origin}/?code=${app.code}`;
  navigator.clipboard?.writeText(link).then(() => toast('Skopiowano link z kodem: ' + link), () => toast('Kod: ' + app.code));
};
const leave = () => { closeSettings(); net.send({ t: 'leave' }); net.forget(); toMenu(); };
$('leaveBtn').onclick = leave;
// v34: wyjście z trwającej rundy (menu gry [Esc]) – drugie kliknięcie potwierdza
let leaveArmed = null;
const disarmLeave = () => { clearTimeout(leaveArmed); leaveArmed = null; $('pmLeave').lastElementChild.textContent = 'Wyjdź z gry'; };
$('pmLeave').onclick = () => {
  if (leaveArmed) { disarmLeave(); leave(); return; }
  $('pmLeave').lastElementChild.textContent = 'Na pewno? Kliknij jeszcze raz';
  leaveArmed = setTimeout(disarmLeave, 4000);
};
// Ctrl+W w helikopterze (opadanie + do przodu) albo przypadkowe F5 zamykały grę bez pytania
window.addEventListener('beforeunload', (e) => { if (app.game) { e.preventDefault(); e.returnValue = ''; } });

let halfTimer = null; // v47: odliczanie przerwy między połowami
// Koniec gry po stronie przeglądarki: sprząta świat 3D i przerywa trwające wczytywanie.
function endGame() {
  clearInterval(halfTimer);
  loadNo++; pending = null; disarmLeave();
  showLoading(false); chat.close();
  if (app.game) { const g = app.game; app.game = null; g.dispose(); }
}
function toMenu(text) { endGame(); chat.clear(); app.code = null; app.lobby = null; voice.onLobby(); show('menu'); if (text) toast(text, 6000); }
$('startBtn').onclick = () => net.send({ t: 'start' });
const sendSettings = () => net.send({ t: 'settings', settings: { roundMinutes: +$('setMin').value, allowMoneyTransfer: $('setTransfer').checked } });
for (const id of ['setMin', 'setTransfer']) $(id).addEventListener('change', sendSettings);
// v49: strzałki przy czasie; seria kliknięć idzie na serwer raz, a jego odpowiedź nie cofa wartości w trakcie
let stepTimer = null;
const STEPS = { setMin: (v, d) => (v + d < 5 || (v <= 5 && d < 0) ? v + d : snap(v, d, 5)) };
const snap = (v, d, s) => (d > 0 ? Math.floor(v / s) + 1 : Math.ceil(v / s) - 1) * s;
for (const b of document.querySelectorAll('[data-step]')) b.onclick = () => {
  const el = $(b.dataset.for), v = STEPS[el.id](+el.value || 0, +b.dataset.step);
  el.value = Math.min(+el.max || 1e7, Math.max(+el.min, v));
  clearTimeout(stepTimer); stepTimer = setTimeout(() => { stepTimer = null; sendSettings(); }, 250);
};

// v47: tryb gry – karty, wybiera host
const MODE_ICON = { halves: 'swap', crews: 'mask' };
$('modes').innerHTML = MODES.map((m) => `<button type="button" class="mode-card" role="radio" data-mode="${m.id}"><span class="mode-no">Tryb ${m.no}</span>${icon(MODE_ICON[m.id])}<b>${m.name}</b><span class="mode-desc">${m.desc}</span></button>`).join('');
for (const b of $('modes').children) b.onclick = () => net.send({ t: 'settings', settings: { mode: b.dataset.mode } });
for (const b of $('crewPick').querySelectorAll('button')) b.onclick = () => net.send({ t: 'settings', settings: { crews: +b.dataset.crews } });
const minSec = (sec) => (sec % 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec / 60}`);
function renderModes(s, isHost) {
  for (const b of $('modes').children) {
    const m = MODES.find((q) => q.id === b.dataset.mode), on = m.id === s.mode;
    b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.disabled = !m.ready || !isHost;
    b.classList.toggle('empty', !m.ready);
  }
  const halves = s.mode === 'halves', crews = s.mode === 'crews';
  $('crewPick').classList.toggle('hidden', !crews); // v48
  for (const b of $('crewPick').querySelectorAll('button')) { const on = +b.dataset.crews === s.crews; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.disabled = !isHost; }
  $('halfInfo').classList.toggle('hidden', !halves);
  $('halfInfo').textContent = `2 połowy po ${minSec(s.roundMinutes * 30)} min`;
}

function renderLobby(l) {
  app.lobby = l;
  const isHost = l.hostId === app.pid, crews = l.settings.mode === 'crews'; // v48: ekipy zamiast drużyn
  const cols = crews ? [...CREWS.slice(0, l.settings.crews).map((c, i) => ({ key: i, name: c.name, icon: c.name[0], art: c.model === 'thieves' ? 'kaptury' : c.model, title: `Do ekipy ${c.name}`, color: c.color, where: c.where })), { key: null, name: 'Nieprzypisani' }]
    : [{ key: 'police', name: 'Policja', icon: icon('shield'), art: 'police', title: 'Do policji', cls: 'pol' }, { key: null, name: 'Nieprzypisani' }, { key: 'thieves', name: 'Złodzieje', icon: icon('mask'), art: 'thieves', title: 'Do złodziei', cls: 'thf', btn: 'red' }];
  $('lobbyCode').textContent = l.code; $('lobbyPub').classList.toggle('hidden', !l.pub);
  $('lobbyInfo').innerHTML = `${isHost ? `<b>Jesteś hostem.</b> ${l.pub ? 'Lobby widać na liście gier. Gdy zbiorą się gracze, kliknij Rozpocznij grę.' : `Przypisz graczy do ${crews ? 'ekip' : 'drużyn'} i kliknij Rozpocznij grę.`}` : l.pub ? (crews ? 'Wybierz ekipę i czekaj, aż host rozpocznie grę.' : 'Wybierz drużynę i czekaj, aż host rozpocznie grę.') : `Czekaj, aż host przypisze ${crews ? 'ekipy' : 'drużyny'} i rozpocznie grę.`} <span class="count">Graczy: ${l.players.length}</span>${l.test ? `<br><b class="test-mode">Tryb testowy ${l.test === 2 ? '(1 000 000 $ na start)' : ''} – możesz grać sam w dowolnej ${crews ? 'ekipie' : 'drużynie'}.</b>` : ''}`;
  const sideOf = (p) => (crews ? p.crew ?? null : p.team || null);
  $('teams').style.setProperty('--n', cols.length); $('teams').classList.toggle('n4', cols.length === 4);
  $('teams').innerHTML = cols.map((c) => `<div class="team-col" data-team="${crews ? '' : c.key || ''}"${c.color ? ` style="--crew:${c.color}" data-crew="${c.key}"` : ''}><div class="col-head"><h3 class="${c.cls || ''}">${c.name}</h3>${c.where ? `<div class="muted col-where">${c.where}</div>` : ''}${c.art ? `<img src="img/menu/p-${c.art}.webp" alt="">` : ''}</div><ul>${l.players.filter((p) => sideOf(p) === c.key).map((p) => `
      <li class="${p.id === app.pid ? 'me' : ''} ${p.connected ? '' : 'off'}">
        <span class="nm" translate="no">${esc(p.name)}</span>
        ${p.id === l.hostId ? `<span class="host" title="Host">${icon('crown')}</span>` : ''}
        ${!p.connected ? '<span class="tag">rozłączony</span>' : ''}
        ${(isHost || (l.pub && p.id === app.pid)) && l.state === 'lobby' ? `<span class="acts">
          ${cols.filter((o) => o.key !== c.key && (isHost || o.key !== null)).map((o) => (o.key === null ? `<button class="btn small ghost" data-as="" data-pid="${p.id}" title="Wypisz" aria-label="Wypisz">${icon('undo')}</button>`
            : `<button class="btn small ${o.btn || ''}" data-as="${o.key}" data-pid="${p.id}" title="${o.title}" aria-label="${o.title}"${o.color ? ` style="--crew:${o.color}"` : ''}>${o.icon}</button>`)).join('')}
          ${isHost && p.id !== app.pid ? `<button class="btn small ghost" data-kick="${p.id}" title="Wyrzuć z lobby" aria-label="Wyrzuć z lobby">${icon('x')}</button>` : ''}</span>` : ''}
      </li>`).join('') || '<li class="empty">Nikogo tu nie ma</li>'}</ul></div>`).join('');
  document.querySelectorAll('[data-as]').forEach((b) => b.onclick = () => net.send({ t: 'assign', pid: b.dataset.pid, ...(crews ? { crew: b.dataset.as === '' ? null : +b.dataset.as } : { team: b.dataset.as || null }) }));
  document.querySelectorAll('[data-kick]').forEach((b) => b.onclick = () => net.send({ t: 'kick', pid: b.dataset.kick }));
  const s = l.settings;
  if (document.activeElement !== $('setMin') && !stepTimer) $('setMin').value = s.roundMinutes;
  renderModes(s, isHost);
  $('setTransfer').checked = s.allowMoneyTransfer;
  for (const el of $('settings').querySelectorAll('input,[data-step]')) el.disabled = !isHost;
  $('lobbyErrors').innerHTML = l.errors.map((e) => `<li>${esc(e)}</li>`).join('');
  $('startBtn').disabled = !isHost || l.errors.length > 0;
  $('startBtn').innerHTML = isHost ? `${icon('play')}Rozpocznij grę` : 'Czekam na hosta…';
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
// v47: strony meczu w trybie z połowami. A zaczynała jako złodzieje, B jako policja.
const sideNames = (r, s) => r.players.filter((p) => p.side === s).map((p) => esc(p.name)).join(', ') || '–';
function renderMatchHead(r) {
  const mine = r.players.find((p) => p.id === app.pid)?.side;
  $('winner').innerHTML = r.winner ? `WYGRYWA DRUŻYNA ${r.winner}${mine ? `<small class="match-me">${mine === r.winner ? 'Twoja drużyna wygrała!' : 'Twoja drużyna przegrała.'}</small>` : ''}` : 'REMIS';
  $('reason').textContent = r.reason === 'forfeit' ? REASONS.forfeit : r.winner ? 'Wygrywa drużyna, która jako złodzieje zarobiła więcej.' : 'Obie drużyny zarobiły tyle samo.';
  const side = (s) => {
    const h = r.halves.findIndex((q) => q.thieves === s), H = r.halves[h];
    const how = !H ? 'nie zagrała jako złodzieje' : `${h + 1}. połowa${H.reason === 'all_jailed' ? ' · policja zamknęła wszystkich' : ''} · ${minSec(H.durationSec)} min`;
    return `<div class="match-side ${r.winner === s ? 'win' : ''}"><div class="ms-t">Drużyna ${s}${mine === s ? ' (twoja)' : ''}</div><div class="ms-b">${r.bank[s] == null ? '–' : money(r.bank[s])}</div><div class="muted">${how}${H?.spent ? ` · w tym zakupy ${money(H.spent)}` : ''}</div><div class="ms-p" translate="no">${sideNames(r, s)}</div></div>`;
  };
  $('sumMatch').innerHTML = side('A') + side('B');
}
// v48: ekipy – wygrywa ekipa, która zarobiła najwięcej (sejf + zakupy)
function renderCrewsHead(r) {
  const mine = r.players.find((p) => p.id === app.pid)?.crew, w = r.winner;
  $('winner').innerHTML = w != null ? `<span style="color:${CREWS[w].color}">WYGRYWA EKIPA ${CREWS[w].name.toUpperCase()}</span>${mine != null ? `<small class="match-me">${mine === w ? 'Twoja ekipa wygrała!' : 'Twoja ekipa przegrała.'}</small>` : ''}` : 'REMIS';
  $('reason').textContent = r.reason === 'forfeit' ? 'Pozostałe ekipy opuściły grę (walkower).' : w != null ? 'Upłynął czas rundy. Ta ekipa zarobiła najwięcej.' : 'Najlepsze ekipy zarobiły tyle samo.';
  $('sumMatch').innerHTML = r.earnedBy.map((b, i) => `<div class="match-side ${w === i ? 'win' : ''}" style="--crew:${CREWS[i].color}"><div class="ms-t" style="color:${CREWS[i].color}">${CREWS[i].name}${mine === i ? ' (twoja)' : ''}</div><div class="ms-b">${money(b)}</div><div class="muted">zarobione${r.spentBy[i] ? ` · w tym zakupy ${money(r.spentBy[i])}` : ''}</div><div class="ms-p" translate="no">${r.players.filter((p) => p.crew === i).map((p) => esc(p.name)).join(', ') || '–'}</div></div>`).join('');
}
function renderSummary(r) {
  const match = r.mode === 'halves', crews = r.mode === 'crews';
  $('sumMatch').classList.toggle('hidden', !match && !crews); $('sumMatch').classList.toggle('n3', crews && r.crews === 3);
  if (crews) renderCrewsHead(r); else renderMatchHead(r);
  const mm = Math.floor(r.durationSec / 60), ss = String(r.durationSec % 60).padStart(2, '0');
  $('sumStats').innerHTML = `<div><b>${money(r.totalLoot)}</b>${crews ? `ukradziono łącznie (przepadło ${money(r.lostLoot || 0)})` : `ukradziono łącznie (przejęła policja ${money(r.lostLoot || 0)})`}</div><div><b>${r.heists}</b>udane napady (${r.heistsFailed} przerwanych)${r.missions ? ` · ${r.missions} ${plural(r.missions, 'zlecenie', 'zlecenia', 'zleceń')}` : ''}</div>${crews ? `<div><b>${r.players.reduce((a, p) => a + p.downs, 0)}</b>powaleń policjantów i rywali</div>` : `<div><b>${r.arrests}</b>zatrzymania (${r.bails} kaucji, ${r.breakouts || 0} odbić, ${r.eliminations || 0} eliminacji)</div>`}<div><b>${mm}:${ss}</b>czas ${match ? 'obu połów' : 'rundy'} · ${r.cameraFlashes} fotoradarów</div>`;
  renderRanking(r);
  show('summary');
}

// v25: ranking po rundzie – MVP, MVP drużyn, wyróżnienia i tabela z miejscami.
const TEAM_PL = { police: 'Policja', thieves: 'Złodzieje' };
const medal = (n) => `<span class="medal m${n}">${n}</span>`; // v54: złoty, srebrny i brązowy krążek zamiast emotek
function renderRanking(r) {
  const players = r.players || [];
  players.forEach((p, i) => { if (p.place == null) p.place = i + 1; }); // starszy serwer – bez miejsc
  const mvp = r.best && r.best.score > 0 ? r.best : null;
  const me = players.find((p) => p.id === app.pid);
  const match = r.mode === 'halves'; // v47: każdy grał w obu rolach – zamiast roli jest strona A/B
  const crews = r.mode === 'crews'; // v48
  const tm = (t) => crews ? `<span style="color:${CREWS[t].color}">${CREWS[t].name}</span>` : match ? `Drużyna ${t}` : `<span class="${t === 'police' ? 'pol' : 'thf'}">${TEAM_PL[t]}</span>`;
  // MVP rundy + najlepsi w drużynach
  const tk = crews ? 'crew' : match ? 'side' : 'team';
  const teamMvp = (crews ? r.mvp.map((_, i) => i) : match ? ['A', 'B'] : ['thieves', 'police']).map((t) => players.find((p) => p.id === r.mvp?.[t])).filter((p) => p && p.id !== mvp?.id);
  $('bestPlayer').innerHTML = mvp ? `<div class="mvp-main"><span class="mvp-badge">MVP</span><div><div class="mvp-name"><span translate="no">${esc(mvp.name)}</span>${mvp.id === app.pid ? ' <small>(ty)</small>' : ''}</div>
      <div class="muted">${tm(mvp[tk])} · ${mvp.score} pkt · ${mvpLine(mvp)}</div></div></div>` +
    (teamMvp.length ? `<div class="mvp-teams">${teamMvp.map((p) => `<div class="mvp-team ${p.team || ''}">MVP ${crews ? `ekipy ${CREWS[p.crew].name}` : match ? `drużyny ${p.side}` : p.team === 'police' ? 'policji' : 'złodziei'}: <b translate="no">${esc(p.name)}</b> · ${p.score} pkt</div>`).join('')}</div>` : '')
    : '<div class="muted">Nikt nie zdobył punktów w tej rundzie.</div>';
  // moje miejsce
  const mine = me ? `<div class="my-place">Twoje miejsce: <b>${me.score > 0 && me.place <= 3 ? medal(me.place) : `${me.place}.`}</b> z ${players.length} · <b>${me.score}</b> pkt${me.place === 1 && me.score > 0 ? ' – brawo!' : ''}</div>` : '';
  // wyróżnienia
  const aw = (r.awards || []).map((a) => `<div class="award ${a.pid === app.pid ? 'me' : ''}"><div class="aw-ic">${iconHtml(a.icon)}</div><div><div class="aw-t">${esc(a.title)}</div>
      <div class="aw-n ${a.team === 'police' ? 'pol' : a.team ? 'thf' : ''}" translate="no">${esc(a.name)}</div><div class="muted">${a.unit === 'money' ? money(a.value) : a.value} · ${esc(a.desc)}</div></div></div>`).join('');
  $('sumAwards').innerHTML = mine + (aw ? `<h3>Wyróżnienia</h3><div class="awards">${aw}</div>` : '');
  // tabela
  const actThf = (p) => `${p.heists} ${plural(p.heists, 'napad', 'napady', 'napadów')}${p.missions ? ` · ${p.missions} ${plural(p.missions, 'zlecenie', 'zlecenia', 'zleceń')}` : ''}${p.breakouts ? ` · ${p.breakouts} odb.` : ''}`;
  const actPol = (p) => `${p.arrests} ${plural(p.arrests, 'zatrzymanie', 'zatrzymania', 'zatrzymań')}${p.elims ? ` · ${p.elims} elim.` : ''}${p.stops ? ` · ${p.stops} udaremn.` : ''}`;
  const act = (p) => match ? `${actThf(p)}<br>${actPol(p)}` : p.team === 'thieves' ? actThf(p) : actPol(p);
  const cash = (p) => { const t = `${money(p.stolen)}<span class="muted"> / ${money(p.deposited || 0)}</span>`, c = money(p.seized || 0); return match ? `${t}<br><span class="muted">przejęte</span> ${c}` : p.team === 'thieves' ? t : c; };
  $('sumTable').innerHTML = '<tr><th>#</th><th>Gracz</th><th>' + (crews ? 'Ekipa' : 'Drużyna') + '</th><th>Kasa</th><th>Akcje</th><th>Powalenia</th><th>Padł</th><th>Punkty</th></tr>' +
    players.map((p) => `<tr class="${p.id === app.pid ? 'me' : ''} ${p.place <= 3 && p.score > 0 ? 'top' : ''}"><td class="plc">${p.score > 0 && p.place <= 3 ? medal(p.place) : p.place}</td>
      <td><span translate="no">${esc(p.name)}</span>${p.id === mvp?.id ? ' <span class="mvp-tag">MVP</span>' : ''}${p.connected ? '' : ' <span class="muted">(rozł.)</span>'}</td><td>${tm(p[tk])}</td>
      <td title="${match ? 'ukradzione / wpłacone do sejfu, niżej przejęte od złodziei' : p.team === 'thieves' ? 'ukradzione / wpłacone do sejfu' : 'przejęte od złodziei'}">${cash(p)}</td>
      <td>${act(p)}</td><td>${p.downs}</td><td>${(p.timesDowned || 0) + (p.jailed ? ` <span class="muted">· ${p.jailed}× areszt</span>` : '')}</td><td><b>${p.score}</b></td></tr>`).join('');
}
function mvpLine(p) {
  if (p.side) return `ukradł ${money(p.stolen)}, ${p.arrests} ${plural(p.arrests, 'zatrzymanie', 'zatrzymania', 'zatrzymań')}`; // v47: grał w obu rolach
  return p.team === 'thieves'
    ? `ukradł ${money(p.stolen)}, ${p.heists} ${plural(p.heists, 'napad', 'napady', 'napadów')}${p.missions ? `, ${p.missions} ${plural(p.missions, 'zlecenie', 'zlecenia', 'zleceń')}` : ''}`
    : `${p.arrests} ${plural(p.arrests, 'zatrzymanie', 'zatrzymania', 'zatrzymań')}, przejął ${money(p.seized || 0)}`;
}
$('backLobbyBtn').onclick = () => net.send({ t: 'backToLobby' });

// ---------------- sieć
net.on('_open', () => { $('conn').classList.add('hidden'); if (listTimer) askList(); });
net.on('list', (m) => renderList(m.lobbies));
net.on('_close', () => $('conn').classList.remove('hidden'));
net.on('welcome', (m) => { app.pid = m.pid; app.code = m.code; voice.onWelcome(m); $('menuError').textContent = ''; if (!m.resumed) show('lobby'); });
net.on('resumeFailed', () => toMenu(app.code ? 'Tej gry już nie ma na serwerze. Utwórz nowe lobby albo dołącz do innego.' : ''));
net.on('kicked', () => toMenu('Host usunął cię z lobby.'));
net.on('error', (m) => { $('menuError').textContent = m.text; if ($('joinBox').classList.contains('hidden')) toast(m.text); });
net.on('info', (m) => toast(m.text));
net.on('chat', (m) => chat.add(m));
net.on('lobby', (m) => { renderLobby(m); voice.onLobby(); });
net.on('_audio', (m) => voice.onAudio(m.data));
net.on('rtc', (m) => voice.onRtc(m));
net.on('vt', (m) => voice.onTalk(m));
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
  { const g = app.game; let t = performance.now(); // v52: wnętrza i shadery przygotowane przed wejściem do gry
    try { await g.interiors.prebuild(async (k) => { if (performance.now() - t < 80) return; setLoad(0.85 + 0.12 * k, 'Urządzanie wnętrz'); await new Promise((r) => setTimeout(r)); t = performance.now(); }); if (no === loadNo && g.alive) g.fx.compile(); } catch (e) { console.warn(e); }
    if (no !== loadNo) return; }
  { const q = pending || []; pending = null; for (const [fn, msg] of q) if (app.game) try { fn(app.game, msg); } catch (e) { console.error(e); } }
  try { if (app.game?.alive) app.game.warmUp(); } catch (e) { console.warn(e); }
  setLoad(1, 'Gotowe!');
  setMusicMood(1);
  await new Promise((r) => setTimeout(r, 250));
  if (no === loadNo) { showLoading(false); app.game?.requestLock(); } // v64: przeglądarka czasem zgadza się od razu (świeże kliknięcie „Start”, druga połowa); jeśli nie, kursor i tak jest ukryty
});
gameMsg('s', (g, m) => g.onSnapshot(m));
gameMsg('tp', (g, m) => g.onTeleport(m));
gameMsg('seat', (g, m) => g.onSeat(m));
gameMsg('bump', (g, m) => g.onBump(m));
gameMsg('shot', (g, m) => g.onShot(m));
gameMsg('hit', (g, m) => g.onHit(m));
gameMsg('fx', (g, m) => g.onFx(m));
net.on('ev', (m) => { if (pending) pending.push([(g, mm) => g.onEvent(mm.ev), m]); else if (app.game) app.game.onEvent(m.ev); else if (m.ev.kind === 'error') toast(m.ev.text); });
net.on('end', (m) => {
  endGame();
  renderSummary(m.result);
});
// v47: przerwa między połowami – świat pierwszej połowy znika, za chwilę przyjdzie nowy gameStart
net.on('half', (m) => {
  endGame();
  const h = m.half, mine = h.thieves === m.side;
  $('halfScore').innerHTML = `<div class="hs-b">${money(h.bank)}</div><div>${mine ? 'tyle zarobiła twoja drużyna' : 'tyle zarobili rywale'}${h.reason === 'all_jailed' ? ' (policja zamknęła wszystkich złodziei)' : ''}</div>`;
  $('halfRole').innerHTML = m.team === 'thieves' ? `Teraz gracie jako <b class="thf">ZŁODZIEJE</b>. Zaróbcie więcej niż ${money(h.bank)}.` : `Teraz gracie jako <b class="pol">POLICJA</b>. Nie pozwólcie rywalom zarobić więcej niż ${money(h.bank)}.`;
  const end = performance.now() + m.sec * 1000, tick = () => { $('halfLeft').textContent = Math.max(0, Math.ceil((end - performance.now()) / 1000)); };
  tick(); halfTimer = setInterval(tick, 250);
  show('half');
});
net.connect();
