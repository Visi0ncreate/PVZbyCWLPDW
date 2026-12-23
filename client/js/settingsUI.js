// v14: okno Ustawień (menu główne i w grze): dźwięk, sterowanie, obraz, lista klawiszy.
import { settings, setSetting, resetSettings, onSettings } from './settings.js';
import { applyVolumes, initAudio } from './audio.js';
import { getQuality, getQualityMode, setQualityMode, QUALITY_PL, gfxFlags, setGfxFlag, PRESETS } from './perf.js';

const $ = (id) => document.getElementById(id);
let tab = 'audio';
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

function render() {
  const s = settings(); document.body.dataset.set = tab;
  for (const b of document.querySelectorAll('#setTabs button')) b.classList.toggle('active', b.dataset.tab === tab);
  let html = '';
  if (tab === 'audio') {
    html = SLIDERS.audio.map(slider).join('') +
      `<div class="set-row"><span class="set-label">Szybko</span><div class="set-btns">
        <button class="btn small ghost" data-quick="mute-music">Wycisz muzykę</button>
        <button class="btn small ghost" data-quick="mute-all">${s.master == 0 ? 'Włącz dźwięk' : 'Wycisz wszystko'}</button></div></div>`;
  } else if (tab === 'controls') {
    html = SLIDERS.controls.map(slider).join('') +
      `<label class="set-row set-check"><span class="set-label">Odwróć oś Y myszy</span><input type="checkbox" data-key="invertY" ${s.invertY ? 'checked' : ''}><span class="switch"></span></label>`;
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
    html = `<div class="keys-list">${$('controlsTpl').innerHTML}</div>`;
  }
  $('setBody').innerHTML = html;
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
  for (const b of $('setBody').querySelectorAll('[data-q]')) b.onclick = () => { setQualityMode(b.dataset.q); onQuality?.(b.dataset.q); render(); };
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
  document.exitPointerLock?.();
  $('settingsModal').classList.remove('hidden'); document.body.classList.add('settings-open');
  render();
}
export function closeSettings() { $('settingsModal').classList.add('hidden'); document.body.classList.remove('settings-open'); }
export const settingsOpen = () => !$('settingsModal').classList.contains('hidden');

export function initSettingsUI() {
  for (const b of document.querySelectorAll('#setTabs button')) b.onclick = () => { tab = b.dataset.tab; render(); };
  $('setClose').onclick = $('setDone').onclick = closeSettings;
  $('setReset').onclick = () => { resetSettings(); render(); };
  $('settingsModal').addEventListener('mousedown', (e) => { if (e.target.id === 'settingsModal') closeSettings(); });
  document.addEventListener('keydown', (e) => { if (e.code === 'Escape' && settingsOpen()) { e.stopPropagation(); closeSettings(); document.dispatchEvent(new Event('settings-esc')); } }, true);
  applyVolumes(settings());
  onSettings((s) => applyVolumes(s));
}
