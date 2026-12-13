// Menu sklepów: broń (kup / amunicja), pojazdy (podgląd, kup), garaż (wyjmij). Kaucja i przelewy.
import { weaponsForTeam, ammoRefillPrice, maxReserve, WEAPON_BY_ID } from '/shared/weapons.js';
import { vehiclesForTeam, VEHICLE_BY_ID } from '/shared/vehicles.js';
import { vehicleIcon, weaponIcon, Preview } from './icons.js';
import { money, esc } from './hud.js';

const $ = (id) => document.getElementById(id);
const KIND_PL = { moto: 'Motocykle', car: 'Auta', heli: 'Helikopter' };

export class Shop {
  constructor(game) {
    this.g = game;
    this.mode = null; this.sel = null; this.tab = 'car';
    this.preview = null;
    $('shop').addEventListener('click', (e) => { if (e.target.dataset.close !== undefined || e.target.id === 'shop') this.close(); });
    $('bailModal').addEventListener('click', (e) => { if (e.target.dataset.close !== undefined || e.target.id === 'bailModal') this.closeBail(); });
  }
  get open() { return this.mode !== null || !$('bailModal').classList.contains('hidden'); }

  show(mode) {
    this.mode = mode;
    if (!this.preview) this.preview = new Preview($('shopPreview'));
    $('shop').classList.remove('hidden');
    const team = this.g.team;
    $('shopTitle').textContent = mode === 'weapon' ? '🔫 Sklep z bronią' : mode === 'vehicle' ? '🚗 Sklep z pojazdami' : '🔧 Garaż';
    if (mode === 'weapon') { this.sel = this.sel && WEAPON_BY_ID[this.sel]?.team === team ? this.sel : weaponsForTeam(team)[0].id; }
    else { const first = vehiclesForTeam(team).find((v) => v.kind === this.tab); this.sel = VEHICLE_BY_ID[this.sel]?.team === team && mode !== 'weapon' ? this.sel : first.id; }
    this.render();
  }
  close() { this.mode = null; $('shop').classList.add('hidden'); this.preview?.stop(); this.g.requestLock(); }

  render() {
    if (!this.mode) return;
    const g = this.g, me = g.snap?.me; if (!me) return;
    $('shopMoney').textContent = money(me.money + me.bank);
    const tabs = $('shopTabs');
    if (this.mode === 'weapon') {
      tabs.innerHTML = '';
      const list = weaponsForTeam(g.team);
      $('shopList').innerHTML = list.map((w) => `<div class="card ${w.id === this.sel ? 'sel' : ''} ${me.w[w.id] ? 'owned' : ''}" data-id="${w.id}">
        <img src="${weaponIcon(w)}" alt=""><div class="nm">${w.slot}. ${esc(w.name)}</div>
        <div class="pr">${w.price ? money(w.price) : 'darmowa'}</div>${me.w[w.id] ? '<div class="own">✔ posiadasz</div>' : ''}</div>`).join('');
      this.renderWeapon(WEAPON_BY_ID[this.sel], me);
    } else {
      const team = g.team;
      tabs.innerHTML = ['moto', 'car', 'heli'].map((k) => `<button class="btn small ${k === this.tab ? 'active' : 'ghost'}" data-tab="${k}">${KIND_PL[k]}</button>`).join('');
      tabs.querySelectorAll('button').forEach((b) => b.onclick = () => { this.tab = b.dataset.tab; this.sel = vehiclesForTeam(team).find((v) => v.kind === this.tab).id; this.render(); });
      let list = vehiclesForTeam(team).filter((v) => v.kind === this.tab);
      if (this.mode === 'garage') list = list.filter((v) => me.garage.includes(v.id));
      if (!list.find((v) => v.id === this.sel)) this.sel = list[0]?.id;
      $('shopList').innerHTML = list.length ? list.map((v) => `<div class="card ${v.id === this.sel ? 'sel' : ''} ${me.garage.includes(v.id) ? 'owned' : ''}" data-id="${v.id}">
        <img src="${vehicleIcon(v)}" alt=""><div class="nm">${esc(v.name)}</div>
        <div class="pr">${v.price ? money(v.price) : 'darmowy'}</div>${me.garage.includes(v.id) ? '<div class="own">✔ w garażu</div>' : ''}</div>`).join('')
        : '<p class="muted">Brak pojazdów tego typu w garażu. Kup je w sklepie z pojazdami obok.</p>';
      if (this.sel) this.renderVehicle(VEHICLE_BY_ID[this.sel], me); else $('shopInfo').innerHTML = '';
    }
    $('shopList').querySelectorAll('.card').forEach((c) => c.onclick = () => { this.sel = c.dataset.id; this.render(); });
  }

  renderWeapon(w, me) {
    this.preview.show('weapon', w);
    const owned = me.w[w.id];
    const rpm = Math.round(60 / w.fireInterval);
    const stat = (label, val, max, txt) => `<div class="stat"><span>${label}</span><div class="bar"><div style="width:${Math.min(100, (val / max) * 100)}%"></div></div><span>${txt}</span></div>`;
    const refill = ammoRefillPrice(w);
    $('shopInfo').innerHTML = `<h3>${esc(w.name)}</h3><p class="muted">${esc(w.desc)}</p>
      ${stat('Obrażenia', w.damage * w.pellets, 90, w.pellets > 1 ? `${w.pellets}×${w.damage}` : w.damage)}
      ${stat('Szybkostrzelność', rpm, 860, `${rpm}/min`)}
      ${stat('Zasięg', w.range, 250, `${w.range} m`)}
      ${stat('Magazynek', w.mag, 32, w.melee ? '—' : w.mag)}
      ${stat('Przeładowanie', w.reload, 4, w.melee ? '—' : `${w.reload} s`)}
      <div class="row">
        ${owned ? `<button class="btn ghost" disabled>Posiadasz</button>` : `<button class="btn green" id="buyBtn">Kup za ${money(w.price)}</button>`}
        ${owned && refill ? `<button class="btn" id="ammoBtn">Amunicja do pełna (${money(refill)}) · ${owned[1]}/${maxReserve(w)}</button>` : ''}
        ${owned && w.infiniteReserve ? '<span class="muted">Amunicja zapasowa: ∞</span>' : ''}
      </div>`;
    $('buyBtn') && ($('buyBtn').onclick = () => this.g.net.send({ t: 'buyWeapon', id: w.id }));
    $('ammoBtn') && ($('ammoBtn').onclick = () => this.g.net.send({ t: 'buyAmmo', id: w.id }));
  }

  renderVehicle(v, me) {
    this.preview.show('vehicle', v);
    const owned = me.garage.includes(v.id);
    const stat = (label, val, max, txt) => `<div class="stat"><span>${label}</span><div class="bar"><div style="width:${Math.min(100, (val / max) * 100)}%"></div></div><span>${txt}</span></div>`;
    const canSpawn = owned && !this.g.driving && me.vr === 0;
    $('shopInfo').innerHTML = `<h3>${esc(v.name)}</h3><p class="muted">${esc(v.desc)}</p>
      ${stat('Prędkość max', v.maxSpeed, 220, `${v.maxSpeed} km/h`)}
      ${stat('Przyspieszenie', v.accel, 12, v.accel.toFixed(1))}
      ${stat('Prowadzenie', v.handling, 1, Math.round(v.handling * 100) + '%')}
      ${stat('Wytrzymałość', v.hp, 450, v.hp)}
      ${stat('Miejsca', v.seats, 8, v.seats)}
      ${stat('Teren', v.offroad, 1, Math.round(v.offroad * 100) + '%')}
      <div class="row">
        ${owned ? '' : `<button class="btn green" id="buyBtn" ${this.mode === 'garage' ? 'disabled' : ''}>Kup za ${money(v.price)}</button>`}
        ${owned ? `<button class="btn" id="spawnBtn" ${canSpawn ? '' : 'disabled'}>Wyjmij z garażu${me.vr ? ` (${me.vr} s)` : ''}</button>` : ''}
      </div>
      ${owned && me.av ? '<p class="muted">Wyjęcie nowego pojazdu odstawia poprzedni do garażu.</p>' : ''}`;
    $('buyBtn') && ($('buyBtn').onclick = () => this.g.net.send({ t: 'buyVehicle', id: v.id }));
    $('spawnBtn') && ($('spawnBtn').onclick = () => { this.g.net.send({ t: 'spawnVehicle', id: v.id }); this.close(); });
  }

  // --- kaucja / przelewy ---
  showBail() {
    $('bailModal').classList.remove('hidden');
    this.renderBail();
  }
  closeBail() { $('bailModal').classList.add('hidden'); this.g.requestLock(); }
  renderBail() {
    if ($('bailModal').classList.contains('hidden')) return;
    const g = this.g, me = g.snap?.me; if (!me) return;
    const list = me.bail || [];
    $('bailList').innerHTML = `<p class="muted">Twoje środki: ${money(me.money + me.bank)}. Kaucja = ${Math.round(g.setup.bailShare * 100)}% łupu ukradzionego w tej rundzie (min. ${money(g.setup.bailMin)}).</p>` +
      (list.length ? list.map((b) => `<div class="bail-row"><span>⛓ ${esc(g.names.get(b.id) || b.name)}${b.id === g.myId ? ' (ty)' : ''}</span><button class="btn" data-bail="${b.id}" ${me.money + me.bank < b.amount ? 'disabled' : ''}>Wpłać ${money(b.amount)}</button></div>`).join('')
        : '<p>Nikt z drużyny nie siedzi w areszcie.</p>');
    $('bailList').querySelectorAll('[data-bail]').forEach((b) => b.onclick = () => g.net.send({ t: 'bail', target: b.dataset.bail }));
    if (g.setup.allowMoneyTransfer) {
      const mates = g.setup.players.filter((p) => p.team === g.team && p.id !== g.myId);
      $('transferBox').innerHTML = `<h3>Przelew w drużynie</h3><div class="row"><select id="trTo">${mates.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><input id="trAmt" type="number" min="1" value="1000"><button class="btn" id="trBtn">Wyślij</button></div>`;
      $('trBtn').onclick = () => g.net.send({ t: 'transfer', to: $('trTo').value, amount: +$('trAmt').value });
    } else $('transferBox').innerHTML = '<p class="muted">Przelewy w drużynie są wyłączone w tej rundzie.</p>';
  }
}
