// Ekwipunek [TAB]: siatka 20 miejsc (pierwszy rząd = pasek 1–5), przeciąganie i zamiana,
// wyrzucanie na ziemię, zapamiętany układ (localStorage, osobno dla każdej drużyny).
// Klient tylko PROSI serwer o zmianę – stan ekwipunku zawsze przychodzi z serwera (snapshot me.inv).
import { ITEM_BY_ID, INV_SIZE, HOTBAR } from '/shared/items.js';
import { WEAPON_BY_ID } from '/shared/weapons.js';
import { jewelPrice } from '/shared/jeweler.js';
import { HOUSE_ITEM_VALUE } from '/shared/houseLoot.js';
import { itemIcon } from './icons.js';
import { esc } from './hud.js';
export { itemIcon };

const $ = (id) => document.getElementById(id);
const KIND_PL = { weapon: 'Broń', tool: 'Narzędzie', consumable: 'Jednorazowe', jewel: 'Łup od jubilera', loot: 'Łup z domku' };

export class Inventory {
  constructor(game) {
    this.g = game;
    this.open = false;
    this.sig = '';
    this.sel = null;
    this.key = `pvz.layout.${game.team}`;
    this.el = $('invPanel');
    this.grid = $('invGrid');
    // Elementy DOM żyją dłużej niż runda: nasłuchy zdejmujemy w dispose(), inaczej w 2. rundzie
    // przeciągnięcie wysyłało ruch dwa razy (zamiana wracała na miejsce), a wyrzucenie – dwa przedmioty.
    this.ac = new AbortController();
    const signal = this.ac.signal;
    this.el.addEventListener('click', (e) => { if (e.target.dataset.close !== undefined || e.target.id === 'invPanel') this.toggle(false); }, { signal });
    // przeciąganie
    this.grid.addEventListener('dragstart', (e) => {
      const s = e.target.closest('.islot'); if (!s || !s.dataset.id) return e.preventDefault();
      e.dataTransfer.setData('text/plain', s.dataset.slot); e.dataTransfer.effectAllowed = 'move';
      this.dragFrom = +s.dataset.slot; s.classList.add('dragging');
    }, { signal });
    this.grid.addEventListener('dragend', () => { this.dragFrom = null; this.grid.querySelectorAll('.dragging,.over').forEach((x) => x.classList.remove('dragging', 'over')); $('invDrop').classList.remove('over'); }, { signal });
    this.grid.addEventListener('dragover', (e) => { const s = e.target.closest('.islot'); if (s) { e.preventDefault(); this.grid.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); s.classList.add('over'); } }, { signal });
    this.grid.addEventListener('drop', (e) => {
      const s = e.target.closest('.islot'); if (!s) return;
      e.preventDefault();
      const from = +e.dataTransfer.getData('text/plain'), to = +s.dataset.slot;
      if (Number.isInteger(from) && from !== to) this.move(from, to);
    }, { signal });
    this.grid.addEventListener('click', (e) => { const s = e.target.closest('.islot'); if (s) { this.sel = +s.dataset.slot; this.render(true); } }, { signal });
    const drop = $('invDrop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); }, { signal });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'), { signal });
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); const from = +e.dataTransfer.getData('text/plain'); if (Number.isInteger(from)) this.drop(from); }, { signal });
  }

  get inv() { return this.g.snap?.me.inv || []; }
  dispose() { this.ac.abort(); this.open = false; }

  // Po starcie rundy: wyślij zapamiętany układ, serwer ułoży posiadane rzeczy.
  sendSavedLayout() {
    try {
      const layout = JSON.parse(localStorage.getItem(this.key) || 'null');
      if (layout && typeof layout === 'object') this.g.net.send({ t: 'invLayout', layout });
    } catch { /* uszkodzony zapis – pomijamy */ }
  }

  saveLayout(inv) {
    const layout = {};
    inv.forEach((e, i) => { if (e) layout[e[0]] = i; });
    try {
      const old = JSON.parse(localStorage.getItem(this.key) || '{}');
      localStorage.setItem(this.key, JSON.stringify({ ...old, ...layout }));
    } catch { /* tryb prywatny itp. */ }
  }

  move(from, to) {
    const inv = this.inv.slice();
    const a = inv[from], b = inv[to];
    if (!a) return;
    this.g.net.send({ t: 'invMove', from, to });
    // przewidywanie lokalne, żeby przeciąganie było natychmiastowe (serwer i tak przyśle prawdę)
    if (b && b[0] === a[0] && (ITEM_BY_ID[a[0]]?.stack || 1) > 1) { /* łączenie – poczekaj na serwer */ }
    else { inv[from] = b; inv[to] = a; this.g.snap.me.inv = inv; }
    this.saveLayout(inv);
    this.sel = to;
    this.render(true);
  }

  drop(slot) {
    const e = this.inv[slot]; if (!e) return;
    if (!ITEM_BY_ID[e[0]]?.droppable) return;
    this.g.net.send({ t: 'drop', slot });
  }

  toggle(force) {
    const open = force ?? !this.open;
    if (open === this.open) return;
    if (open && this.g.shop.open) return;
    this.open = open;
    this.el.classList.toggle('hidden', !open);
    if (open) { document.exitPointerLock?.(); this.g.mouseDown = false; this.render(true); }
    else this.g.requestLock();
  }

  render(force) {
    if (!this.open) return;
    const me = this.g.snap?.me; if (!me) return;
    const inv = me.inv || [];
    const sig = JSON.stringify(inv) + '|' + me.cur + '|' + this.sel + '|' + JSON.stringify(me.w);
    if (!force && sig === this.sig) return;
    this.sig = sig;
    let html = '';
    for (let i = 0; i < INV_SIZE; i++) {
      const e = inv[i];
      const def = e ? ITEM_BY_ID[e[0]] : null;
      const cls = ['islot', i < HOTBAR ? 'hot' : '', e ? 'full' : '', e && e[0] === me.cur && i < HOTBAR ? 'cur' : '', i === this.sel ? 'sel' : ''].join(' ');
      html += `<div class="${cls}" data-slot="${i}" ${e ? `data-id="${e[0]}" draggable="true"` : ''}>
        ${i < HOTBAR ? `<span class="key">${i + 1}</span>` : ''}
        ${def ? `<img src="${itemIcon(def.id)}" alt="" draggable="false"><span class="nm">${esc(def.name)}</span>${e[1] > 1 ? `<span class="qty">×${e[1]}</span>` : ''}` : ''}
      </div>`;
      if (i === HOTBAR - 1) html += '<div class="inv-sep">Plecak</div>';
    }
    this.grid.innerHTML = html;
    // szczegóły zaznaczonego
    const e = this.sel != null ? inv[this.sel] : null;
    const def = e ? ITEM_BY_ID[e[0]] : null;
    if (def) {
      const w = WEAPON_BY_ID[def.id], a = me.w?.[def.id];
      $('invInfo').innerHTML = `<h3>${esc(def.name)}</h3><div class="muted">${KIND_PL[def.kind] || ''}${e[1] > 1 ? ` · ${e[1]} szt.` : ''}</div>
        <p>${esc(def.desc || '')}</p>
        ${def.kind === 'jewel' || def.kind === 'loot' ? `<p>W lombardzie: <b>$${(e[1] * (def.kind === 'loot' ? HOUSE_ITEM_VALUE : jewelPrice(def.id, this.g.setup.jewelerCrateValue))).toLocaleString('pl-PL')}</b></p>` : ''}
        ${w && !w.melee && a ? `<p>Amunicja: <b>${a[0]}</b> / ${a[1] < 0 ? '∞' : a[1]}</p>` : ''}
        <div class="row">
          ${this.sel >= HOTBAR ? `<button class="btn small" id="invToBar">Na pasek</button>` : ''}
          ${def.droppable ? `<button class="btn small ghost" id="invDropBtn">Wyrzuć na ziemię</button>` : ''}
        </div>`;
      $('invDropBtn') && ($('invDropBtn').onclick = () => this.drop(this.sel));
      $('invToBar') && ($('invToBar').onclick = () => {
        let to = inv.findIndex((x, i) => !x && i < HOTBAR); if (to < 0) to = 0;
        this.move(this.sel, to);
      });
    } else {
      $('invInfo').innerHTML = `<p class="muted">Przeciągnij przedmiot, żeby go przenieść lub zamienić miejscami. Pierwszy rząd to pasek szybkiego dostępu – klawisze <kbd>‹slots›</kbd>. Upuść przedmiot na pole „Wyrzuć”, żeby położyć go na ziemi. Układ zostanie zapamiętany na następną rundę.</p>
        <p class="muted">Pieniądze nie są przedmiotem – nie można ich wyrzucić.${this.g.team === 'thieves' ? ' Zabezpieczysz je w sejfie w kryjówce.' : ''}</p>`;
    }
    $('invMoney').textContent = `Gotówka: $${Math.round(me.money).toLocaleString('pl-PL')}`;
  }
}
