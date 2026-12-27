// v14: okno Ustawień (menu główne i w grze): gra (język, widok), dźwięk, sterowanie, obraz, lista klawiszy.
import { settings, setSetting, resetSettings, onSettings } from './settings.js';
import { GROUPS, ACTIONS, bindsOf, assign, resetBinds, keyName, capture, capturing, cancelCapture } from './keys.js';
import { tr } from './tr.js';
import { LANGS, lang, setLang } from './i18n.js';
import { applyVolumes, initAudio } from './audio.js';
import { voice } from './voice.js';
import { getQuality, getQualityMode, setQualityMode, QUALITY_PL, gfxFlags, setGfxFlag, PRESETS } from './perf.js';

const $ = (id) => document.getElementById(id);
let tab = 'game', shown = '';
let onQuality = null; // ustawiane przez grę, żeby zmiana jakości działała od razu

export function setQualityHook(f) { onQuality = f; }

const SLIDERS = {
  audio: [
    ['master', 'Głośność ogólna', 0, 100, 1, (v) => v + '%'],
    ['music', 'Muzyka', 0, 100, 1, (v) => (v == 0 ? 'wył.' : v + '%')],
    ['sfx', 'Efekty dźwiękowe', 0, 100, 1, (v) => (v == 0 ? 'wył.' : v + '%')],
    ['ambient', 'Otoczenie (wiatr)', 0, 100, 1, (v) => (v == 0 ? 'wył.' : v + '%')],
  ],
  controls: [
    ['sens', 'Czułość myszy', 0.3, 2.5, 0.05, (v) => '×' + Number(v).toFixed(2)],
  ],
  voice: [
    ['voiceVol', 'Głośność rozmów', 0, 100, 1, (v) => (v == 0 ? 'wył.' : v + '%')],
  ],
  video: [
    ['fov', 'Pole widzenia', 60, 90, 1, (v) => v + '°'],
  ],
};

function slider([key, label, min, max, step, fmt]) {
  const v = settings()[key];
  return `<div class="set-row"><span class="set-label">${label}</span>
    <input type="range" class="set-range" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${v}" style="--p:${((v - min) / (max - min)) * 100}%">
    <output class="set-val" data-for="${key}">${fmt(v)}</output></div>`;
}

// Zakładka „Głos”: włącznik, sposób mówienia, mikrofon z podglądem poziomu, głośność innych
const escAttr = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const seg = (label, key, opts, cur) => `<div class="set-row"><span class="set-label">${label}</span><div class="set-seg">${opts.map(([v, t]) =>
  `<button class="${cur === v ? 'active' : ''}" data-voice="${key}" data-val="${v}">${t}</button>`).join('')}</div></div>`;
function voiceHtml(s) {
  const on = `<label class="set-row set-check"><span class="set-label">Czat głosowy</span><input type="checkbox" id="voiceOn" ${s.voiceOn ? 'checked' : ''}><span class="switch"></span></label>`;
  if (!s.voiceOn) return on + '<p class="muted set-note">Wyłączony: nikogo nie słyszysz, nikt nie słyszy ciebie, a mikrofon jest nieużywany.</p>';
  const mics = voice.mics, ready = voice.micState === 'on';
  const list = [['', 'Domyślny mikrofon'], ...mics.map((d, i) => [d.deviceId, d.label || `Mikrofon ${i + 1}`])];
  if (s.voiceMic && !mics.some((d) => d.deviceId === s.voiceMic)) list.push([s.voiceMic, 'Wybrany wcześniej (odłączony)']);
  return on +
    seg('Mówienie', 'voiceMode', [['ptt', 'Po wciśnięciu klawisza'], ['open', 'Stale włączone']], s.voiceMode) +
    (s.voiceMode === 'open' ? seg('Kto cię słyszy', 'voiceCh', [['team', 'Drużyna'], ['near', 'W pobliżu']], s.voiceCh) : '') +
    `<div class="set-row"><span class="set-label">Mikrofon</span><div class="set-btns">${ready
      ? `<select id="voiceMic" class="set-select" aria-label="Mikrofon">${list.map(([v, t]) => `<option value="${escAttr(v)}" ${v === s.voiceMic ? 'selected' : ''}>${escAttr(t)}</option>`).join('')}</select>`
      : '<button class="btn small" id="voiceAllow">Zezwól na mikrofon</button>'}</div></div>` +
    (ready ? '<div class="set-row"><span class="set-label">Powiedz coś</span><div class="set-meter"><i id="voiceMeter"></i></div></div>' : '') +
    SLIDERS.voice.map(slider).join('') +
    `<p class="muted set-note">${s.voiceMode === 'open' ? 'Mikrofon nadaje cały czas na wybranym kanale. Klawisz przełącza kanał, dopóki go trzymasz: ' : 'Przytrzymaj i mów: '}<kbd>‹voiceTeam›</kbd> drużyna, z każdej odległości · <kbd>‹voiceNear›</kbd> wszyscy w pobliżu, także przeciwnicy.</p>` +
    '<p class="muted set-note" id="voiceStatus"></p><div id="voicePeople"></div>';
}
const inBody = (id) => $('setBody').querySelector('#' + id);
function voiceStatus() { const el = inBody('voiceStatus'); if (el) el.textContent = voice.statusText(); people(); }
// Gracze z włączonym głosem: każdego można wyciszyć tylko u siebie
let peopleKey = '';
function people() {
  const el = inBody('voicePeople'); if (!el) return;
  const list = voice.others(), key = JSON.stringify(list.map((p) => [p.id, p.name, voice.silenced.has(p.id)]));
  if (key === peopleKey && el.childElementCount === list.length) return; peopleKey = key;
  el.innerHTML = list.map((p) => { const off = voice.silenced.has(p.id); return `<div class="set-row"><span class="set-label" translate="no">${escAttr(p.name)}</span><div class="set-btns"><button class="btn small ${off ? '' : 'ghost'}" data-hush="${p.id}">${off ? 'Włącz głos gracza' : 'Wycisz gracza'}</button></div></div>`; }).join('');
  for (const b of el.querySelectorAll('[data-hush]')) b.onclick = () => { voice.silence(b.dataset.hush, !voice.silenced.has(b.dataset.hush)); people(); };
}
let meterTimer = null;
function bindVoice() {
  const mic = inBody('voiceMic'), allow = inBody('voiceAllow');
  inBody('voiceOn').onchange = (e) => { setSetting('voiceOn', e.target.checked); render(); };
  for (const b of $('setBody').querySelectorAll('[data-voice]')) b.onclick = () => { setSetting(b.dataset.voice, b.dataset.val); render(); };
  if (mic) mic.onchange = () => setSetting('voiceMic', mic.value);
  if (allow) allow.onclick = () => voice.testMic(true);
  voiceStatus();
}
function meter() {
  const el = tab === 'voice' && settingsOpen() ? inBody('voiceMeter') : null;
  if (el) el.style.width = Math.round(Math.min(1, voice.level * 5) * 100) + '%';
}

// Zakładka „Klawisze”: przy każdej czynności dwa pola – kliknięcie czeka na nowy klawisz albo przycisk myszy
const HELP = 'Kliknij pole i naciśnij nowy klawisz albo przycisk myszy. Esc – anuluj, Delete – usuń klawisz.';
let keyNote = '', keyWarn = false;
function keysHtml() {
  const btn = (id, i) => { const c = bindsOf(id)[i], lost = !bindsOf(id).some(Boolean); return `<button class="key-btn${c ? '' : ' none'}${lost ? ' lost' : ''}" data-act="${id}" data-i="${i}" translate="no">${escAttr(keyName(c))}</button>`; };
  return `<p class="muted set-note key-help${keyWarn ? ' warn' : ''}" id="keyNote" aria-live="polite">${keyNote || HELP}</p>` +
    GROUPS.map(([name, list]) => `<h4>${name}</h4>` + list.map(([id, label]) => `<div class="key-row"><span>${label}</span>${btn(id, 0)}${btn(id, 1)}</div>`).join('')).join('') +
    `<div class="keys-list">${$('controlsTpl').innerHTML}</div>` +
    '<p class="muted set-note">Uwaga na Ctrl: Ctrl+W zamyka kartę przeglądarki i gra nie może tego zablokować.</p>';
}
function bindKeys() {
  for (const b of $('setBody').querySelectorAll('.key-btn')) b.onclick = () => {
    const id = b.dataset.act, i = +b.dataset.i, note = $('setBody').querySelector('#keyNote');
    b.classList.add('wait'); b.textContent = tr('Naciśnij klawisz…'); note.textContent = HELP; note.classList.remove('warn');
    capture(b, (code) => {
      if (code === undefined) { b.classList.remove('wait'); b.textContent = keyName(bindsOf(id)[i]); note.classList.remove('warn'); note.textContent = HELP; return; } // bez przerysowania, żeby zadziałało kliknięcie obok
      keyNote = ''; keyWarn = false;
      for (const m of assign(id, i, code)) {
        keyWarn ||= !m.code; keyNote += `<span>${m.code ? 'Zamiana klawiszy:' : 'Klawisz przejęty, przypisz nowy:'}</span> <b>${ACTIONS.get(m.id).name}</b>${m.code ? ` <kbd translate="no">${escAttr(keyName(m.code))}</kbd>` : ''} `;
      }
      if (settingsOpen() && tab === 'keys') render();
    }, () => { note.textContent = 'Tego klawisza nie można przypisać. Wybierz inny.'; note.classList.add('warn'); });
  };
}

function render() {
  const s = settings(); document.body.dataset.set = tab;
  for (const b of document.querySelectorAll('#setTabs button')) b.classList.toggle('active', b.dataset.tab === tab);
  let html = '';
  if (tab === 'game') {
    html = `<div class="set-row"><span class="set-label">Język gry</span><div class="set-seg" translate="no">${LANGS.map(([k, n]) => `<button class="${lang() === k ? 'active' : ''}" data-lang="${k}" lang="${k}">${n}</button>`).join('')}</div></div>` +
      '<p class="muted set-note">Zmiana działa od razu. Napisy na budynkach i znakach zmienią się od następnej gry. Każdy gracz w lobby może mieć inny język.</p>' +
      `<div class="set-row"><span class="set-label">Widok</span><div class="set-seg">${[['third', 'Trzecia osoba'], ['first', 'Pierwsza osoba']].map(([k, n]) => `<button class="${s.view === k ? 'active' : ''}" data-view="${k}">${n}</button>`).join('')}</div></div>` +
      (s.view === 'first' ? `<label class="set-row set-check"><span class="set-label">Kołysanie kamery przy chodzeniu</span><input type="checkbox" data-key="bob" ${s.bob ? 'checked' : ''}><span class="switch"></span></label>` : '') +
      '<p class="muted set-note">Pierwsza osoba działa pieszo. Pojazdami zawsze jeździsz w trzeciej osobie.</p>';
  } else if (tab === 'audio') {
    html = SLIDERS.audio.map(slider).join('') +
      `<div class="set-row"><span class="set-label">Szybko</span><div class="set-btns">
        <button class="btn small ghost" data-quick="mute-music">Wycisz muzykę</button>
        <button class="btn small ghost" data-quick="mute-all">${s.master == 0 ? 'Włącz dźwięk' : 'Wycisz wszystko'}</button></div></div>` +
      '<p class="muted set-note">Efekty dźwiękowe: elevenlabs.io</p>';
  } else if (tab === 'controls') {
    html = SLIDERS.controls.map(slider).join('') +
      `<label class="set-row set-check"><span class="set-label">Odwróć oś Y myszy</span><input type="checkbox" data-key="invertY" ${s.invertY ? 'checked' : ''}><span class="switch"></span></label>`;
  } else if (tab === 'voice') {
    html = voiceHtml(s);
  } else if (tab === 'video') {
    const q = getQualityMode(), F = gfxFlags(), P = PRESETS[getQuality()];
    const chk = (key, label, on) => `<label class="set-row set-check"><span class="set-label">${label}</span><input type="checkbox" data-gfx="${key}" ${on ? 'checked' : ''}><span class="switch"></span></label>`;
    html = `<div class="set-row"><span class="set-label">Jakość grafiki</span><div class="set-seg">${['auto', 'low', 'medium', 'high'].map((k) =>
      `<button class="${q === k ? 'active' : ''}" data-q="${k}">${QUALITY_PL[k]}</button>`).join('')}</div></div>` +
      `<p class="muted set-note">${q === 'auto' ? `Automatyczna: teraz <b>${QUALITY_PL[getQuality()]}</b> – dobierana po starcie gry na podstawie FPS. ` : ''}` +
      `Cienie: ${P.shadows ? `tak (${P.shadowSize}px, ±${P.shadowRange} m)` : 'nie'} · zasięg widzenia ${P.viewDist} m · rozdzielczość ×${P.pixelRatio}</p>` +
      chk('postfx', 'Efekty obrazu (cieniowanie otoczenia, kolory, winieta)', F.postfx) +
      chk('particles', 'Cząsteczki (dym, kurz, ogień)', F.particles) +
      chk('fps', 'Licznik FPS, czasu klatki i draw calli [F3]', F.fps) +
      SLIDERS.video.map(slider).join('') +
      '<p class="muted set-note">Jakość grafiki zmienisz też w grze klawiszem <kbd>F8</kbd>. Niska = bez cieni i efektów, krótszy zasięg widzenia (dla słabszych komputerów).</p>';
  } else {
    html = keysHtml();
  }
  const top = $('setBody').scrollTop; $('setBody').innerHTML = html; $('setBody').scrollTop = tab === shown ? top : 0; shown = tab;
  for (const r of $('setBody').querySelectorAll('.set-range')) {
    r.oninput = () => {
      const def = Object.values(SLIDERS).flat().find((d) => d[0] === r.dataset.key);
      const v = Number(r.value);
      r.style.setProperty('--p', ((v - def[2]) / (def[3] - def[2])) * 100 + '%');
      $('setBody').querySelector(`[data-for="${def[0]}"]`).textContent = def[5](v);
      setSetting(def[0], v);
    };
  }
  for (const c of $('setBody').querySelectorAll('input[type=checkbox][data-key]')) c.onchange = () => setSetting(c.dataset.key, c.checked);
  if (tab === 'voice') bindVoice();
  if (tab === 'keys') bindKeys();
  for (const b of $('setBody').querySelectorAll('[data-q]')) b.onclick = () => { setQualityMode(b.dataset.q); onQuality?.(b.dataset.q); render(); };
  for (const b of $('setBody').querySelectorAll('[data-view]')) b.onclick = () => { setSetting('view', b.dataset.view); render(); };
  for (const b of $('setBody').querySelectorAll('[data-lang]')) b.onclick = () => { setLang(b.dataset.lang); render(); };
  for (const c of $('setBody').querySelectorAll('[data-gfx]')) c.onchange = () => { setGfxFlag(c.dataset.gfx, c.checked); onQuality?.(c.dataset.gfx === 'fps' ? 'fps' : getQualityMode()); };
  for (const b of $('setBody').querySelectorAll('[data-quick]')) b.onclick = () => {
    if (b.dataset.quick === 'mute-music') setSetting('music', 0);
    else setSetting('master', settings().master == 0 ? 80 : 0);
    render();
  };
}

export function openSettings(which) {
  initAudio();
  if (which) tab = which;
  keyNote = ''; keyWarn = false;
  document.exitPointerLock?.();
  clearInterval(meterTimer); meterTimer = setInterval(meter, 60);
  $('settingsModal').classList.remove('hidden'); document.body.classList.add('settings-open');
  render();
}
export function closeSettings() { cancelCapture(); clearInterval(meterTimer); voice.testMic(false); $('settingsModal').classList.add('hidden'); document.body.classList.remove('settings-open'); }
export const settingsOpen = () => !$('settingsModal').classList.contains('hidden');

export function initSettingsUI() {
  for (const b of document.querySelectorAll('#setTabs button')) b.onclick = () => { tab = b.dataset.tab; render(); };
  $('setClose').onclick = $('setDone').onclick = closeSettings;
  $('setReset').onclick = () => { if (tab === 'keys') { keyNote = ''; keyWarn = false; resetBinds(); } else resetSettings(); render(); }; // klawisze wracają osobno, tylko w swojej zakładce
  $('settingsModal').addEventListener('mousedown', (e) => { if (e.target.id === 'settingsModal') closeSettings(); });
  document.addEventListener('keydown', (e) => { if (e.code === 'Escape' && settingsOpen() && !capturing()) { e.stopPropagation(); closeSettings(); document.dispatchEvent(new Event('settings-esc')); } }, true);
  voice.onChange = (full) => { if (tab !== 'voice' || !settingsOpen()) return; if (full) render(); else voiceStatus(); };
  applyVolumes(settings());
  onSettings((s) => applyVolumes(s));
}
