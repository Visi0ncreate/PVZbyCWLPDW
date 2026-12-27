// Menu NPC i sklepów (v13):
//  • 'guns'    – sklep z bronią w Skołyszynie (kupno broni na rundę, apteczki, wytrych, magazynki),
//  • 'vehicle' – salon pojazdów w Jaśle (tylko modele własnej drużyny; pojazd trafia do garażu),
//  • 'npc'     – kwatermistrz / magazynier w bazie: wydaje kupioną broń (też po śmierci), magazynki, sprzęt policji,
//  • 'city'    – v36: garaż miejski: wyjmij dowolne swoje auto / motocykl, bez tuningu,
//  • 'garage'  – garaż w bazie (wyjmij + v25: tuning silnika / pancerza / lakieru), 'safe' – sejf drużyny. Kaucja i przelewy [N].
import { magPrice, WEAPON_BY_ID, weaponsForTeam } from '/shared/weapons.js';
import { ITEM_BY_ID, POLICE_FREE_GEAR, GUN_SHOP_STOCK } from '/shared/items.js';
import { vehiclesForTeam, VEHICLE_BY_ID, LIMITED_VEHICLES, freeVehicleFor } from '/shared/vehicles.js';
import { vehicleIcon, itemIcon, Preview } from './icons.js';
import { tunedDef, normTune, isTuned, tunePrice, tunable, canNitro, NITRO, ENGINE_LEVELS, ARMOR_LEVELS, PAINTS, MAX_LEVEL } from '/shared/tuning.js';
import { CONFIG } from '/shared/config.js';
import { TOWN_LOC } from '/shared/island.js';
import { money, esc } from './hud.js';

const $ = (id) => document.getElementById(id);
const KIND_PL = { moto: 'Motocykle', car: 'Auta', heli: 'Helikopter' };

export class Shop {
  constructor(game) {
    this.g = game;
    this.mode = null; this.sel = null; this.tab = 'car';
    this.preview = null;
    this.ac = new AbortController(); // nasłuchy na stałych elementach DOM – zdejmowane w dispose() (koniec rundy)
    const signal = this.ac.signal;
    $('shop').addEventListener('click', (e) => { if (e.target.dataset.close !== undefined || e.target.id === 'shop') this.close(); }, { signal });
    $('bailModal').addEventListener('click', (e) => { if (e.target.dataset.close !== undefined || e.target.id === 'bailModal') this.closeBail(); }, { signal });
  }
  dispose() { this.ac.abort(); this.preview?.stop(); this.mode = null; }
  get open() { return this.mode !== null || !$('bailModal').classList.contains('hidden') || !$('missionModal').classList.contains('hidden'); }

  show(mode) {
    this.mode = mode;
    if (!this.preview) this.preview = Preview.for($('shopPreview')); // jeden renderer na całą sesję (nie co rundę)
    $('shop').classList.remove('hidden');
    const team = this.g.team;
    $('shop').classList.toggle('safe-mode', mode === 'safe');
    $('shop').classList.toggle('garage-mode', mode === 'garage' || mode === 'city'); // v25: niższy podgląd – miejsce na tuning (v36: i na opis tuningu)
    const CS = this.g.map.cityShops || {};
    $('shopTitle').textContent = mode === 'npc' ? (team === 'police' ? 'Kwatermistrz – wydawanie broni i sprzętu' : 'Magazynier – wydawanie broni')
      : mode === 'guns' ? `Sklep z bronią – ${CS.weapons?.town || ''}` : mode === 'vehicle' ? `Salon samochodowy – ${CS.vehicles?.town || ''}` : mode === 'safe' ? 'Sejf drużyny' : mode === 'city' ? 'Garaż miejski – twoje auta' : 'Garaż';
    if (mode === 'npc' || mode === 'guns') { const list = this.npcList(); this.sel = list.includes(this.sel) ? this.sel : list[0]; }
    else if (mode === 'safe') { this.sel = null; }
    else {
      if (mode === 'city') { // zakładka, w której gracz coś ma (helikopter tylko w bazie)
        const own = (this.g.snap?.me?.garage || []).map((id) => VEHICLE_BY_ID[id]).filter((v) => v && v.kind !== 'heli');
        if (!own.some((v) => v.kind === this.tab)) this.tab = own[0]?.kind || 'car';
      }
      const first = vehiclesForTeam(team).find((v) => v.kind === this.tab); this.sel = VEHICLE_BY_ID[this.sel]?.team === team && mode !== 'weapon' ? this.sel : first.id;
    }
    this.render();
  }
  close() { this.mode = null; $('shop').classList.add('hidden'); this.preview?.stop(); this.g.requestLock(); }

  npcList() {
    const team = this.g.team;
    if (this.mode === 'guns') return GUN_SHOP_STOCK[team] || [];
    const ws = weaponsForTeam(team).map((w) => w.id);
    return [...ws, ...(team === 'police' ? Object.keys(POLICE_FREE_GEAR) : []), 'vest']; // v67: pancerz w bazie obu drużyn
  }
  owns(me, id) { return (me.own || []).includes(id); }
  // v15: zniżka drużyny złodziei po misji z wulkanem (serwer liczy tak samo – economy.priceFor)
  pr(base) { const d = this.g.snap?.me?.disc || 0; return d ? Math.round(base * (1 - d)) : base; }
  count(me, id) { return (me.inv || []).reduce((n, e) => n + (e && e[0] === id ? e[1] : 0), 0); }

  render() {
    if (!this.mode) return;
    const g = this.g, me = g.snap?.me; if (!me) return;
    $('shopMoney').textContent = 'Gotówka: ' + money(me.money) + (g.team === 'thieves' ? ` · sejf ${g.crew != null ? 'ekipy' : 'drużyny'}: ${money(g.snap.loot)}` : '') + (me.disc ? ` · zniżka −${Math.round(me.disc * 100)}% ` : '');
    const tabs = $('shopTabs');
    if (this.mode === 'safe') { tabs.innerHTML = ''; this.renderSafe(me); return; }
    if (this.mode === 'npc' || this.mode === 'guns') {
      tabs.innerHTML = '';
      const police = g.team === 'police', shop = this.mode === 'guns';
      $('shopList').innerHTML = this.npcList().map((id) => {
        const it = ITEM_BY_ID[id], n = this.count(me, id), free = police && POLICE_FREE_GEAR[id], weapon = it.kind === 'weapon', own = weapon && this.owns(me, id);
        const vest = it.kind === 'armor', ar = vest ? Math.ceil(me.ar || 0) : 0;
        const pr = vest ? money(this.pr(it.price)) : shop ? (own ? 'kupiona' : money(this.pr(it.price))) : free ? 'przydział' : weapon ? (own ? (n ? 'przy sobie' : 'do odbioru') : 'nie kupiona') : '';
        const tag = ar ? `✓ ${ar}/${it.maxArmor}` : n ? `✓ masz${n > 1 ? ' ×' + n : ''}` : own ? (shop ? '✓ w bazie' : 'odbierz') : '';
        return `<div class="card ${id === this.sel ? 'sel' : ''} ${n || own || ar ? 'owned' : ''} ${!shop && weapon && !own ? 'locked' : ''}" data-id="${id}">
        <img src="${itemIcon(id)}" alt=""><div class="nm">${esc(it.name)}</div>
        <div class="pr">${pr}</div>${tag ? `<div class="own">${tag}</div>` : ''}</div>`;
      }).join('');
      this.renderItem(ITEM_BY_ID[this.sel], me);
    } else {
      const team = g.team;
      const city = this.mode === 'city', pick = city || this.mode === 'garage'; // pick = wyjmowanie z garażu
      tabs.innerHTML = (city ? ['moto', 'car'] : ['moto', 'car', 'heli']).map((k) => `<button class="btn small ${k === this.tab ? 'active' : 'ghost'}" data-tab="${k}">${KIND_PL[k]}</button>`).join('');
      tabs.querySelectorAll('button').forEach((b) => b.onclick = () => { this.tab = b.dataset.tab; this.sel = vehiclesForTeam(team).find((v) => v.kind === this.tab).id; this.render(); });
      let list = vehiclesForTeam(team).filter((v) => v.kind === this.tab);
      if (pick) list = [...list, ...LIMITED_VEHICLES.filter((v) => v.team === team && v.kind === this.tab)].filter((v) => me.garage.includes(v.id)); // v17: + traktor od Łysego
      if (!list.find((v) => v.id === this.sel)) this.sel = list[0]?.id;
      $('shopList').innerHTML = list.length ? list.map((v) => `<div class="card ${v.id === this.sel ? 'sel' : ''} ${me.garage.includes(v.id) ? 'owned' : ''}" data-id="${v.id}">
        <img src="${vehicleIcon(v)}" alt=""><div class="nm">${esc(v.name)}</div>
        <div class="pr">${v.limited ? 'limitowany' : v.price ? money(this.pr(v.price)) : 'darmowy'}</div>${me.garage.includes(v.id) ? '<div class="own">✓ w garażu</div>' : ''}</div>`).join('')
        : `<p class="muted">Nie masz jeszcze pojazdów tego typu. Kup je w salonie samochodowym w ${esc(TOWN_LOC[g.map.cityShops?.vehicles?.town] || 'mieście')}.</p>`;
      if (this.sel) this.renderVehicle(VEHICLE_BY_ID[this.sel], me); else $('shopInfo').innerHTML = '';
    }
    $('shopList').querySelectorAll('.card').forEach((c) => c.onclick = () => { this.sel = c.dataset.id; this.render(); });
  }

  renderItem(it, me) {
    const police = this.g.team === 'police', shop = this.mode === 'guns';
    const free = !shop && police && POLICE_FREE_GEAR[it.id];
    const n = this.count(me, it.id);
    const w = WEAPON_BY_ID[it.id];
    if (w) return this.renderWeapon(w, me);
    this.preview.show('weapon', { id: it.id, model: it.model });
    if (it.kind === 'armor') { // v67
      const ar = Math.ceil(me.ar || 0), full = (me.ar || 0) >= it.maxArmor, pr = this.pr(it.price);
      $('shopInfo').innerHTML = `<h3>${esc(it.name)}</h3><p class="muted">${esc(it.desc)}</p><p>Masz: <b>${ar}</b> / ${it.maxArmor}</p>
        <div class="row"><button class="btn green" id="buyBtn" ${full || me.money < pr ? 'disabled' : ''}>${full ? 'Pancerz pełny' : `${ar ? 'Dokup' : 'Kup'} za ${money(pr)}`}</button></div>`;
      $('buyBtn').onclick = () => this.g.net.send({ t: 'buyItem', id: it.id });
      return;
    }
    const max = free ? POLICE_FREE_GEAR[it.id] : it.stack;
    $('shopInfo').innerHTML = `<h3>${esc(it.name)}</h3><p class="muted">${esc(it.desc)}</p>
      <p>Masz: <b>${n}</b>${it.stack > 1 ? ` (do ${it.stack} w jednym miejscu)` : ''}</p>
      <div class="row">
        ${free ? `<button class="btn green" id="claimBtn" ${n >= max ? 'disabled' : ''}>${n >= max ? 'Już odebrano' : 'Odbierz za darmo'}</button>` : ''}
        ${shop ? `<button class="btn green" id="buyBtn" ${me.money < this.pr(it.price) ? 'disabled' : ''}>Kup za ${money(this.pr(it.price))}</button>` : ''}
      </div>`;
    $('claimBtn') && ($('claimBtn').onclick = () => this.g.net.send({ t: 'claimGear', id: it.id }));
    $('buyBtn') && ($('buyBtn').onclick = () => this.g.net.send({ t: 'buyItem', id: it.id }));
  }

  renderWeapon(w, me) {
    this.preview.show('weapon', w);
    const owned = me.w[w.id]; // przy sobie (w ekwipunku)
    const bought = this.owns(me, w.id), shop = this.mode === 'guns';
    const CS = this.g.map.cityShops || {}, home = this.g.team === 'police' ? 'u kwatermistrza w komendzie' : 'u magazyniera w kryjówce';
    const main = shop
      ? (bought ? `<button class="btn ghost" disabled>✓ Kupiona – odbierz ją ${home}</button>` : `<button class="btn green" id="buyBtn" ${me.money < this.pr(w.price) ? 'disabled' : ''}>Kup za ${money(this.pr(w.price))}</button>`)
      : (owned ? `<button class="btn ghost" disabled>Masz ją przy sobie</button>` : bought ? `<button class="btn green" id="issueBtn">Odbierz broń</button>` : `<button class="btn ghost" disabled>Kup ją w sklepie z bronią (${esc(CS.weapons?.town || '')})</button>`);
    const rpm = Math.round(60 / w.fireInterval);
    const stat = (label, val, max, txt) => `<div class="stat"><span>${label}</span><div class="bar"><div style="width:${Math.min(100, (val / max) * 100)}%"></div></div><span>${txt}</span></div>`;
    const mp = this.pr(magPrice(w)), mp5 = this.pr(magPrice(w) * 5);
    $('shopInfo').innerHTML = `<h3>${esc(w.name)}</h3><p class="muted">${esc(w.desc)}</p>
      ${stat('Obrażenia', w.damage * w.pellets, 90, w.pellets > 1 ? `${w.pellets}×${w.damage}` : w.damage)}
      ${w.melee ? '' : `<p class="muted">Głowa ×${CONFIG.hitZones.head}, tułów ×${CONFIG.hitZones.torso}, ręce i nogi ×${String(CONFIG.hitZones.limb).replace('.', ',')}.</p>`}
      ${stat('Szybkostrzelność', rpm, 860, `${rpm}/min`)}
      ${stat('Zasięg', w.range, 250, `${w.range} m`)}
      ${stat('Magazynek', w.mag, 32, w.melee ? '—' : w.mag)}
      ${stat('Przeładowanie', w.reload, 4, w.melee ? '—' : `${w.reload} s`)}
      <div class="row">
        ${main}
        ${owned && mp ? `<button class="btn" id="ammoBtn" ${me.money < mp ? 'disabled' : ''}>Magazynek +${w.mag} (${money(mp)})</button><button class="btn" id="ammo5Btn" ${me.money < mp5 ? 'disabled' : ''}>5 magazynków (${money(mp5)})</button><span class="muted">Zapas: ${owned[1]} naboi · bez limitu</span>` : ''}
        ${owned && w.infiniteReserve ? '<span class="muted">Amunicja zapasowa: ∞</span>' : ''}
      </div>
      <p class="muted">${shop ? `Kupiona broń jest twoja do końca rundy. Odbierasz ją ${home} – także po śmierci albo gdy ją zgubisz.` : bought ? 'Broń kupiona w tej rundzie – możesz ją odebrać ponownie, jeśli ją stracisz (wtedy z pełnym magazynkiem).' : ''}</p>`;
    $('buyBtn') && ($('buyBtn').onclick = () => this.g.net.send({ t: 'buyItem', id: w.id }));
    $('issueBtn') && ($('issueBtn').onclick = () => this.g.net.send({ t: 'issue', id: w.id }));
    $('ammoBtn') && ($('ammoBtn').onclick = () => this.g.net.send({ t: 'buyAmmo', id: w.id, n: 1 }));
    $('ammo5Btn') && ($('ammo5Btn').onclick = () => this.g.net.send({ t: 'buyAmmo', id: w.id, n: 5 }));
  }

  renderVehicle(v0, me) {
    const owned = me.garage.includes(v0.id);
    const tn = normTune(me.tune?.[v0.id]), canTune = owned && this.mode === 'garage' && tunable(v0);
    const v = owned ? tunedDef(v0, tn) : v0; // v25: w garażu – parametry i lakier po tuningu
    this.preview.show('vehicle', v);
    const stat = (label, val, max, txt) => `<div class="stat"><span>${label}</span><div class="bar"><div style="width:${Math.min(100, (val / max) * 100)}%"></div></div><span>${txt}</span></div>`;
    const city = this.mode === 'city', pick = city || this.mode === 'garage';
    const wait = city && v0.id === freeVehicleFor(this.g.team).id ? 0 : me.vr; // darmowe auto w mieście – bez czekania
    const canSpawn = owned && !this.g.driving && !wait;
    const plus = (a, b) => (a !== b ? ` <b class="tn-up">+${Math.round((a / b - 1) * 100)}%</b>` : '');
    $('shopInfo').innerHTML = `<h3>${esc(v.name)}</h3><p class="muted">${esc(v.desc)}</p>
      ${stat('Prędkość max', v.maxSpeed, 260, `${v.maxSpeed} km/h${plus(v.maxSpeed, v0.maxSpeed)}`)}
      ${v.onroad ? stat('Na ulicy', v.maxSpeed * v.onroad, 260, `${Math.round(v.maxSpeed * v.onroad)} km/h`) : ''}
      ${stat('Przyspieszenie', v.accel, 16, v.accel.toFixed(1) + plus(v.accel, v0.accel))}
      ${stat('Prowadzenie', v.handling, 1, Math.round(v.handling * 100) + '%')}
      ${stat('Wytrzymałość', v.hp, 800, v.hp + plus(v.hp, v0.hp))}
      ${stat('Miejsca', v.seats, 8, v.seats)}
      ${stat('Teren', v.offroad, 1, Math.round(v.offroad * 100) + '%')}
      <div class="row">
        ${owned ? '' : `<button class="btn green" id="buyBtn" ${pick ? 'disabled' : ''}>Kup za ${money(this.pr(v.price))}</button>`}
        ${owned && pick ? `<button class="btn" id="spawnBtn" ${canSpawn ? '' : 'disabled'}>Wyjmij z garażu${wait ? ` (${wait} s)` : ''}</button>` : ''}
        ${owned && this.mode === 'vehicle' ? `<button class="btn ghost" disabled>✓ Masz go w garażu ${this.g.team === 'police' ? 'komendy' : 'bazy'}</button>` : ''}
      </div>
      ${owned && me.av && pick ? '<p class="muted">Wyjęcie nowego pojazdu odstawia poprzedni do garażu.</p>' : ''}
      ${city && owned ? `<p class="muted">${isTuned(tn) ? `Twój tuning: silnik ${tn.e}/${MAX_LEVEL}, pancerz ${tn.a}/${MAX_LEVEL}, lakier: ${esc(PAINTS[tn.c].name)}${tn.n ? ' + nitro' : ''}.` : 'Bez tuningu.'} Tuningować można tylko w garażu ${this.g.team === 'police' ? 'komendy' : 'kryjówki'}.</p>` : ''}
      ${canTune ? this.tuningHtml(tn, me, v0) : ''}
      ${this.mode === 'vehicle' ? `<p class="muted">Model ${this.g.team === 'police' ? 'policyjny – tylko dla policji' : 'złodziejski – tylko dla złodziei'}. Kupiony pojazd wyjmiesz z garażu w ${this.g.team === 'police' ? 'komendzie' : 'kryjówce'} albo z garażu miejskiego i jest twój do końca rundy.</p>` : ''}`;
    $('buyBtn') && ($('buyBtn').onclick = () => this.g.net.send({ t: 'buyVehicle', id: v.id }));
    $('spawnBtn') && ($('spawnBtn').onclick = () => { this.g.net.send({ t: city ? 'cityCar' : 'spawnVehicle', id: v.id }); this.close(); });
    $('shopInfo').querySelectorAll('[data-tune]').forEach((b) => b.onclick = () => this.g.net.send({ t: 'tune', id: v0.id, part: b.dataset.tune, v: +(b.dataset.v || 0) }));
  }

  // v25: tuning w garażu bazy – silnik i pancerz (3 poziomy, kupowane po kolei) oraz lakier.
  tuningHtml(tn, me, v0) {
    const pips = (lv) => `<span class="tn-pips">${[1, 2, 3].map((i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}</span>`;
    const part = (key, label, lv, levels, effect) => {
      const base = tunePrice(tn, key), pr = base == null ? null : this.pr(base);
      return `<div class="tn-row"><span class="tn-lbl">${label}</span>${pips(lv)}<span class="tn-eff">${lv ? effect(levels[lv - 1]) : 'seryjny'}</span>
        ${lv >= MAX_LEVEL ? '<button class="btn small ghost" disabled>MAX</button>'
          : `<button class="btn small green" data-tune="${key}" ${me.money < pr ? 'disabled' : ''}>Poz. ${lv + 1} · ${money(pr)}</button>`}</div>`;
    };
    const paintPr = this.pr(tunePrice({ ...tn, c: 0 }, 'c', 1) ?? 0);
    const sw = PAINTS.map((p, i) => `<button class="tn-sw ${i === tn.c ? 'sel' : ''} ${i ? '' : 'factory'}" data-tune="c" data-v="${i}" title="${esc(p.name)}${i ? ' · ' + money(paintPr) : ' · za darmo'}"
      style="${p.hex != null ? `background:#${p.hex.toString(16).padStart(6, '0')}` : ''}" ${i === tn.c || (i && me.money < paintPr) ? 'disabled' : ''}>${i ? '' : 'F'}</button>`).join('');
    return `<div class="tuning"><h4>Tuning</h4>
      ${part('e', 'Silnik', tn.e, ENGINE_LEVELS, (l) => `+${Math.round((l.speed - 1) * 100)}% prędkości, +${Math.round((l.accel - 1) * 100)}% przysp.`)}
      ${part('a', 'Pancerz', tn.a, ARMOR_LEVELS, (l) => `+${Math.round((l.hp - 1) * 100)}% HP, −${Math.round((1 - l.bullet) * 100)}% od kul`)}
      ${canNitro(v0) ? `<div class="tn-row"><span class="tn-lbl">Nitro</span><span class="tn-pips"><i class="${tn.n ? 'on' : ''}"></i></span><span class="tn-eff">+${Math.round((NITRO.boost - 1) * 100)}% na ${NITRO.sec} s, klawisz ‹nitro›, przerwa ${NITRO.cooldown} s</span>
        ${tn.n ? '<button class="btn small ghost" disabled>Kupione</button>' : `<button class="btn small green" data-tune="n" ${me.money < this.pr(NITRO.price) ? 'disabled' : ''}>Kup · ${money(this.pr(NITRO.price))}</button>`}</div>` : ''}
      <div class="tn-row"><span class="tn-lbl">Lakier</span><span class="tn-eff">${esc(PAINTS[tn.c].name)}</span></div>
      <div class="tn-paints">${sw}</div>
      <p class="muted">Tuning zostaje w tym modelu do końca rundy – także po wybuchu auta. Pojazd wyjęty z garażu zmienia się od razu. Płacisz gotówką przy sobie (lakier ${money(paintPr)}, powrót do fabrycznego za darmo).</p></div>`;
  }

  // --- sejf drużyny złodziei ---
  renderSafe(me) {
    const g = this.g;
    this.preview?.stop();
    const bank = g.snap.loot;
    $('shopList').innerHTML = `<div class="safe-box">
      <div class="safe-big">${money(bank)}</div><div class="muted">${g.crew != null ? 'w sejfie ekipy · wygrywa ekipa, która zarobi najwięcej' : 'w sejfie drużyny (wspólny dla 3 kryjówek)'}${g.crew != null ? '' : g.setup.half?.n === 2 ? ` · do pobicia: ${money(g.setup.half.target)}` : ' · liczą się zarobione pieniądze na koniec połowy'}</div>
      <div class="muted">Zarobione razem: <b>${money(g.snap.ern)}</b>${g.snap.ern > bank ? ` = sejf + zakupy za ${money(g.snap.ern - bank)}` : ''}</div>
      <div class="safe-cash">Przy sobie: <b>${money(me.money)}</b> <span class="warn">– przepada przy zatrzymaniu lub eliminacji</span></div>
      <div class="row"><button class="btn green" id="depAll" ${me.money > 0 ? '' : 'disabled'}>Wpłać wszystko</button>
        <input id="safeAmt" type="number" min="1" step="500" value="1000"><button class="btn" id="depAmt">Wpłać</button><button class="btn ghost" id="wdAmt">Wypłać</button></div>
      <p class="muted">Za zakupy w sklepach płacisz gotówką przy sobie – wypłać ją z sejfu, jeśli potrzebujesz. Cena zakupów w salonie i sklepie z bronią dalej liczy się do zarobionych pieniędzy.</p></div>`;
    const list = me.bail || [];
    $('shopInfo').innerHTML = `<h3>Koledzy w areszcie</h3>` + (list.length ? list.map((b) => `<div class="bail-row"><span><span translate="no">${esc(g.names.get(b.id) || b.name)}</span> · ${b.left < 0 ? 'bez limitu czasu' : `zostało ${b.left} s`}</span>
      <button class="btn small" data-bail="${b.id}" data-src="bank" ${bank < b.amount ? 'disabled' : ''}>Kaucja z sejfu ${money(b.amount)}</button></div>`).join('')
      : '<p class="muted">Nikt nie siedzi. Odbić kolegę możesz też siłą: stań przy drzwiach aresztu w komendzie i naciśnij [E].</p>');
    $('shopInfo').querySelectorAll('[data-bail]').forEach((b) => b.onclick = () => g.net.send({ t: 'bail', target: b.dataset.bail, source: b.dataset.src }));
    const amt = () => Math.max(1, Math.floor(+$('safeAmt').value || 0));
    $('depAll').onclick = () => g.net.send({ t: 'deposit', amount: 'all' });
    $('depAmt').onclick = () => g.net.send({ t: 'deposit', amount: amt() });
    $('wdAmt').onclick = () => g.net.send({ t: 'withdraw', amount: amt() });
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
    const bank = g.snap.loot;
    $('bailList').innerHTML = (g.crew != null ? `<p class="muted">Gotówka przy sobie: ${money(me.money)} · sejf ekipy: ${money(bank)}.</p>` : `<p class="muted">Gotówka przy sobie: ${money(me.money)} · sejf drużyny: ${money(bank)}. ${g.setup.half && g.setup.bailOfThreshold > 0 ? 'Kaucja ma stałą kwotę.' : g.setup.bailOfThreshold > 0 ? `Kaucja = ${Math.round(g.setup.bailOfThreshold * 100)}% progu łupu (${money(g.setup.lootThreshold)}).` : `Kaucja = ${Math.round(g.setup.bailShare * 100)}% łupu ukradzionego w tej rundzie (min. ${money(g.setup.bailMin)}).`} Kaucję można wpłacić z dowolnego miejsca.</p>`) +
      (list.length ? list.map((b) => `<div class="bail-row"><span><span translate="no">${esc(g.names.get(b.id) || b.name)}</span>${b.id === g.myId ? ' (ty)' : ''} · ${b.left < 0 ? 'bez limitu' : b.left + ' s'}</span>
        <span><button class="btn small" data-bail="${b.id}" data-src="cash" ${me.money < b.amount ? 'disabled' : ''}>Gotówką ${money(b.amount)}</button>
        <button class="btn small" data-bail="${b.id}" data-src="bank" ${bank < b.amount ? 'disabled' : ''}>Z sejfu ${money(b.amount)}</button></span></div>`).join('')
        : `<p>${g.crew != null ? 'W tym trybie nie ma aresztu ani kaucji.' : 'Nikt z drużyny nie siedzi w areszcie.'}</p>`);
    $('bailList').querySelectorAll('[data-bail]').forEach((b) => b.onclick = () => g.net.send({ t: 'bail', target: b.dataset.bail, source: b.dataset.src }));
    if (g.setup.allowMoneyTransfer) {
      const mates = g.setup.players.filter((p) => g.same(p) && p.id !== g.myId);
      $('transferBox').innerHTML = `<h3>Przelew w drużynie</h3><div class="row"><select id="trTo">${mates.map((p) => `<option value="${p.id}" translate="no">${esc(p.name)}</option>`).join('')}</select><input id="trAmt" type="number" min="1" value="1000"><button class="btn" id="trBtn">Wyślij</button></div>`;
      $('trBtn').onclick = () => g.net.send({ t: 'transfer', to: $('trTo').value, amount: +$('trAmt').value });
    } else $('transferBox').innerHTML = '<p class="muted">Przelewy w drużynie są wyłączone w tej rundzie.</p>';
  }
}
