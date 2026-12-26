// v74: laptop złodzieja [X] – misje, napady, ekipa i zaproszenia, statystyki i wygląd pulpitu.
// O tym, kto ma jakie zlecenie, decyduje serwer (server/systems/squads.js). Tu tylko obraz: me.sq = { s: moja ekipa, iv: zaproszenia,
// jb: zlecenia zajęte przez kolegów }, me.so = sekundy na powrót do koła szefa.
import { MISSIONS, isMission, jobName, jobSpot, targetOf, lootMul, circleR } from '/shared/squads.js';
import { fmtWait } from '/shared/config.js';
import { TOTAL } from '/shared/kombajn.js';
import { esc, money } from './hud.js';
import { waypoint } from './mapIcons.js';
import * as sfx from './audio.js';

const $ = (id) => document.getElementById(id);
const KEY = 'pvz_laptop', DEF = { theme: 'auto', wall: 'miasto', accent: 'bursztyn' };
const ACCENTS = { bursztyn: '#ffb02e', malina: '#ff5277', mieta: '#2fd6a3', niebo: '#4aa8ff', fiolet: '#b07cff' };
const WALLS = [['miasto', 'Miasto'], ['wulkan', 'Wulkan'], ['morze', 'Morze']];
const THEMES = [['dzien', 'Dzień'], ['noc', 'Noc'], ['auto', 'Jak na zegarze']];
const APPS = [['misje', 'Misje', 'M4 5h16v14H4zM4 9h16M9 13h6'], ['napady', 'Napady', 'M3 9 12 4l9 5M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18'], ['staty', 'Portfel', 'M4 7h15v12H4zM4 7l11-3v3M15 13h4'], ['wyglad', 'Wygląd', 'M12 4v2M12 18v2M4 12h2M18 12h2M6.5 6.500l1.4 1.400M16.1 16.100l1.4 1.400M17.5 6.500l-1.4 1.400M7.9 16.100l-1.4 1.400M12 8.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z']];
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const SUN = svg(APPS[3][2]), MOON = svg('M19.5 14.500A8 8 0 0 1 9.5 4.500a8 8 0 1 0 10 10z'), CROWN = svg('M4 18h16M4 15 3 7l5 4 4-6 4 6 5-4-1 8z'), PIN = svg('M12 21c4-5 6-8 6-11a6 6 0 1 0-12 0c0 3 2 6 6 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'), OFF = svg('M6 6l12 12M18 6 6 18');
const LEVELS = ['Nikt cię nie szuka', 'Ktoś cię kojarzy', 'Policja zbiera meldunki', 'Radiowozy cię szukają', 'Obława na całej wyspie', 'Wiedzą dokładnie, gdzie jesteś'];

export class Laptop {
  constructor(game) {
    this.g = game; this.on = game.team === 'thieves';
    this.el = $('laptop'); this.body = $('lpMain'); this.side = $('lpSide'); this.chip = $('squadChip');
    this.app = 'misje'; this.sig = ''; this.acc = 0; this.seen = new Set(); this.booted = false;
    this.pref = { ...DEF }; try { Object.assign(this.pref, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* uszkodzony zapis */ }
    this.ac = new AbortController(); const o = { signal: this.ac.signal };
    this.el.addEventListener('mousedown', (e) => e.preventDefault(), o); // przyciski nie przejmują klawiatury
    this.el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) this.act(b.dataset.a, b.dataset.v); else if (e.target === this.el) this.toggle(false); }, o);
    $('lpDock').innerHTML = APPS.map(([id, name, d]) => `<button data-a="app" data-v="${id}">${svg(d)}<span>${name}</span></button>`).join('');
    this.skin();
  }
  get open() { return !this.el.classList.contains('hidden'); }
  get me() { return this.g.snap?.me; }
  get sq() { return this.me?.sq || {}; }
  get squad() { return this.sq.s || null; }
  dispose() { this.ac.abort(); clearTimeout(this.bootT); this.el.classList.add('hidden'); this.chip.classList.add('hidden'); }

  toggle(on = !this.open) {
    if (!this.on || on === this.open) return;
    const g = this.g;
    if (on && (g.shop.open || g.inv.open || !$('missionModal').classList.contains('hidden') || !$('bailModal').classList.contains('hidden'))) return;
    if (on) {
      g.closeOverlay(); g.releaseKeys(); g.mouseDown = g.aimHeld = false; document.exitPointerLock?.();
      this.el.classList.toggle('boot', !this.booted); if (!this.booted) { this.booted = true; this.bootT = setTimeout(() => this.el.classList.remove('boot'), 1300); }
      if (this.squad && !isMission(this.squad.j)) this.app = 'napady'; else if (this.squad) this.app = 'misje';
      this.skin(); this.sig = ''; this.el.classList.remove('hidden'); this.render(); sfx.playClick();
    } else { this.el.classList.add('hidden'); g.freeLook = true; g.requestLock(); }
  }

  // ---------------- wygląd: dzień / noc, tapeta, kolor
  get night() { const t = this.pref.theme, h = new Date().getHours(); return t === 'noc' || (t !== 'dzien' && (h < 7 || h >= 19)); }
  skin() {
    const p = this.pref; if (!ACCENTS[p.accent]) p.accent = DEF.accent; if (!WALLS.some(([w]) => w === p.wall)) p.wall = DEF.wall; if (!THEMES.some(([t]) => t === p.theme)) p.theme = DEF.theme;
    this.el.dataset.theme = this.night ? 'noc' : 'dzien'; this.el.dataset.wall = p.wall; this.el.style.setProperty('--ac', ACCENTS[p.accent]);
    $('lpTheme').innerHTML = this.night ? SUN : MOON;
  }
  setPref(k, v) { this.pref[k] = v; try { localStorage.setItem(KEY, JSON.stringify(this.pref)); } catch { /* tryb prywatny */ } this.skin(); this.sig = ''; this.render(); }

  act(a, v) {
    const send = (m) => this.g.net.send({ t: 'sq', ...m }); sfx.playClick();
    if (a === 'close') this.toggle(false);
    else if (a === 'app') { this.app = v; this.sig = ''; this.body.scrollTop = 0; this.render(); }
    else if (a === 'theme') this.setPref('theme', v || (this.night ? 'dzien' : 'noc'));
    else if (a === 'wall' || a === 'accent') this.setPref(a, v);
    else if (a === 'map') this.showOnMap(v);
    else if (a === 'plan') send({ a, job: v });
    else if (a === 'accept' || a === 'decline') send({ a, id: +v });
    else send({ a, to: v });
  }
  showOnMap(job) {
    const p = jobSpot(this.g.map, job), B = this.g.hud.bigMap; if (!p) return;
    this.el.classList.add('hidden'); B.toggle(true); B.pivot = null; B.target().centre(p.x, p.z, 2.2);
  }

  // ---------------- stan zleceń
  wait(job) { // ile sekund zlecenie jeszcze odpoczywa
    const s = this.g.snap, me = s.me; if (!isMission(job)) return s.cd?.[job.slice(1)] || 0;
    if ((me.mb?.[job] ?? 0) < 0) return -me.mb[job];
    return ({ mission: me.ms, volcano: me.vm, lysy: s.ly, rotex: me.rx, kombajn: me.kb }[job]?.cd) || 0;
  }
  holders(job) { return this.sq.jb?.[job] || null; } // kto z drużyny je zajął: [szef, …]
  state(job) { return this.squad?.j === job ? 'mine' : this.holders(job) ? 'taken' : isMission(job) && this.g.rival(job) ? 'rival' : this.wait(job) > 0 ? 'wait' : 'free'; }
  name(id) { return this.g.names.get(id) || '?'; }
  // Podpowiedź zamiast akcji, gdy zlecenie należy do kolegów (game.js: interactionContext)
  block(job, ctx) {
    const h = ctx?.action && this.on ? this.holders(job) : null; if (!h) return ctx;
    return { text: `{klodka-zamknieta} To zlecenie ma inna ekipa (szef: ${this.name(h[0])}). Poproś o zaproszenie – laptop [X]` };
  }
  far(p) { const m = this.g.me; return p ? Math.hypot(p.x - m.x, p.z - m.z) : 0; }
  reward(job) {
    const S = this.g.setup, $k = (a, b) => `${money(a)} – ${money(b)}`; if (job === 'jeweler') return `do ${money(this.g.map.jeweler.crates.length * S.jewelerCrateValue)}`;
    if (!isMission(job)) return $k(...S.heistLoot[targetOf(this.g.map, job).type]);
    return job === 'kombajn' ? `do ${money(TOTAL)}` : money({ mission: S.missionReward, volcano: S.volcanoReward, lysy: S.lysyReward, rotex: S.rotexReward }[job]);
  }

  // ---------------- liczby zmieniające się na żywo (bez przebudowy okna)
  live(k) {
    const [t, v] = k.split('|'), g = this.g, s = g.snap, el = g.setup.roundDurationSec - s.tl, S = this.squad;
    const m = (d) => (d >= 1000 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(d / 10) * 10} m`);
    if (t === 'd') return m(this.far(jobSpot(g.map, v)));
    if (t === 'cd') return fmtWait(this.wait(v));
    if (t === 'iv') { const q = this.sq.iv?.find((x) => x.id === +v); return `${Math.max(0, Math.ceil((q?.u ?? 0) - el))} s`; }
    if (t === 'in') { const q = S?.i.find((x) => x[0] === v); return `${Math.max(0, Math.ceil((q?.[1] ?? 0) - el))} s`; }
    if (t === 'clock') return `${String(Math.floor(s.tl / 60)).padStart(2, '0')}:${String(Math.floor(s.tl % 60)).padStart(2, '0')}`;
    if (t === 'cash') return money(s.me.money);
    if (t === 'safe') return money(s.loot);
    if (t === 'p') { const q = g.players.get(v), b = g.players.get(S?.b); return !q ? 'rozłączony' : q.st === 'jailed' ? 'w areszcie' : q.st === 'downed' ? 'powalony' : v === S?.b || !b ? `${q.hp} HP` : `${q.hp} HP · ${m(Math.hypot(q.x - b.x, q.z - b.z))}`; }
    return '';
  }
  tickLive() {
    for (const e of this.el.querySelectorAll('[data-live]')) { const v = this.live(e.dataset.live); if (e._v !== v) { e._v = v; e.textContent = v; } }
    for (const e of this.el.querySelectorAll('[data-hp]')) e.style.width = `${Math.max(0, Math.min(100, this.g.players.get(e.dataset.hp)?.hp ?? 0))}%`;
  }

  // ---------------- rysowanie okna
  render() {
    if (!this.open || !this.me) return;
    const g = this.g, S = this.squad, mates = this.mates();
    const jobs = [...MISSIONS.map((q) => q.id), 'jeweler', ...g.map.targets.map((t) => 't' + t.id)];
    const sig = JSON.stringify([this.app, this.sq, jobs.map((j) => this.state(j)[0]).join(''), mates.map((p) => [p.id, p.st, !!p.gone]), this.pref, this.night, Math.floor(this.me.ht || 0)]);
    if (sig !== this.sig) {
      this.sig = sig;
      for (const b of $('lpDock').children) b.classList.toggle('on', b.dataset.v === this.app);
      $('lpInv').innerHTML = (this.sq.iv || []).map((q) => `<div class="lp-inv"><i></i><div><b translate="no">${esc(this.name(q.b))}</b> <span>zaprasza cię do ekipy</span><strong>${esc(jobName(g.map, q.j))}</strong></div><em data-live="iv|${q.id}"></em><button class="lp-b" data-a="accept" data-v="${q.id}">Dołącz</button><button class="lp-b quiet" data-a="decline" data-v="${q.id}">Odrzuć</button></div>`).join('');
      this.body.innerHTML = this.app === 'misje' ? this.missions() : this.app === 'napady' ? this.heists() : this.app === 'staty' ? this.wallet() : this.look();
      this.side.innerHTML = this.squadPanel(S, mates);
    }
    this.tickLive();
  }
  mates() { return this.g.setup.players.filter((p) => p.team === 'thieves' && (this.g.crew == null || p.crew === this.g.crew)).map((p) => { const q = this.g.players.get(p.id); return { id: p.id, st: q?.st, gone: !q }; }); }
  // przycisk albo powód, dla którego go nie ma
  button(job) {
    const st = this.state(job), S = this.squad;
    if (st === 'mine') return `<span class="lp-tag mine">${S.on ? 'W toku' : 'Wasz cel'}</span>`;
    if (st === 'taken') return `<span class="lp-tag"><span>Zajęte:</span> <b translate="no">${this.holders(job).map((id) => esc(this.name(id))).join(', ')}</b></span>`;
    if (st === 'rival') return '<span class="lp-tag">Robi to konkurencja</span>';
    if (st === 'wait') return `<span class="lp-tag"><span>Gotowe za</span> <b data-live="cd|${job}"></b></span>`;
    if (isMission(job)) return `<span class="lp-tag"><span>Daje:</span> <b>${MISSIONS.find((q) => q.id === job).who}</b></span>`; // v74: misję bierze się u NPC
    if (S && (S.b !== this.g.myId || S.on)) return '';
    return `<button class="lp-b${S ? ' quiet' : ''}" data-a="plan" data-v="${job}">${S ? 'Zmień cel' : 'Wybierz'}</button>`;
  }
  missions() {
    return `<header><h2>Misje</h2><p>Misję bierze się u zleceniodawcy. Od razu pojawia się tutaj i można zaprosić kolegów. Całą nagrodę dostaje szef misji.</p></header><div class="lp-cards">` + [...MISSIONS].sort((a, b) => (this.squad?.j === b.id) - (this.squad?.j === a.id)).map((q) => `<article class="${this.state(q.id)}"><div class="lp-top"><h3>${q.name}</h3><span class="lp-pay">${this.reward(q.id)}</span></div><p>${q.desc}</p><footer><button class="lp-loc" data-a="map" data-v="${q.id}" title="Pokaż na mapie">${PIN}<span>${q.where}</span><em data-live="d|${q.id}"></em></button>${this.button(q.id)}</footer></article>`).join('') + '</div>';
  }
  heists() {
    const g = this.g, S = this.squad, T = g.setup.squadLoot, n = S && !isMission(S.j) ? S.m.length : 1;
    const row = (job, name, kind, img) => `<li class="${this.state(job)}"><img src="img/map/${img}.png" alt=""><div><b>${name}</b><small><span>${kind}</span></small></div><span class="lp-pay">${this.reward(job)}</span><button class="lp-loc" data-a="map" data-v="${job}" title="Pokaż na mapie">${PIN}<em data-live="d|${job}"></em></button><div class="lp-do">${this.button(job)}</div></li>`;
    const KIND = { shop: 'Sklep', pawn: 'Lombard', fuel: 'Stacja Paliw' }, list = [...g.map.targets].sort((a, b) => this.far(a) - this.far(b));
    return `<header><h2>Napady</h2><p>Im więcej osób w kole szefa, tym większy łup. Dzielicie go po równo.</p></header><ol class="lp-mul">${T.slice(1).map((m, i) => `<li class="${i + 1 === n ? 'on' : i + 1 < n ? 'got' : ''}"><span class="lp-ppl">${'<i></i>'.repeat(i + 1)}</span><b>×${m.toFixed(2).replace('.', ',')}</b></li>`).join('')}</ol><ul class="lp-list">`
      + (g.map.jeweler ? row('jeweler', 'Jubiler', 'Wieża Wschodnia', 'jubiler') : '') + list.map((t) => row('t' + t.id, esc(t.name), KIND[t.type] || 'Sklep', t.type === 'shop' ? 'maly-napad' : 'sredni-napad')).join('') + '</ul>';
  }
  wallet() {
    const lv = Math.max(0, Math.min(5, Math.floor(this.me.ht || 0)));
    return `<header><h2>Portfel</h2><p>Pieniądze przy sobie można stracić. Bezpieczne są dopiero w sejfie.</p></header><div class="lp-money"><div><span>Przy sobie</span><b data-live="cash"></b></div><div><span>W sejfie</span><b data-live="safe"></b></div></div>
      ${this.me.ht == null ? '' : `<section class="lp-heat"><h3>Obława</h3><div class="lp-bars">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}</div><p>${LEVELS[lv]}</p></section>`}
      <section class="lp-rules"><h3>Zasady ekipy</h3><ul><li>Koło wokół szefa ma ${this.g.setup.squadMissionRadius} m w misji i ${this.g.setup.squadRadius} m przy napadzie. Widać je na minimapie i na mapie.</li><li>Kto z niego wyjdzie, ma ${this.g.setup.squadReturnSec} s na powrót.</li><li>Po skończonym zleceniu ekipa się rozchodzi.</li><li>Nagrodę za misję dostaje szef. Łup z napadu dzieli się po równo.</li></ul></section>`;
  }
  look() {
    const p = this.pref, pick = (a, v, cur, inner) => `<button data-a="${a}" data-v="${v}" class="${v === cur ? 'on' : ''}"${a === 'accent' ? ` style="--c:${ACCENTS[v]}" aria-label="Kolor"` : ''}>${inner}</button>`;
    return `<header><h2>Wygląd</h2><p>Ustawienia zapisują się na tym komputerze.</p></header>
      <section class="lp-look"><h3>Pora dnia</h3><div class="lp-seg">${THEMES.map(([v, n]) => pick('theme', v, p.theme, `<span>${n}</span>`)).join('')}</div>
      <h3>Tapeta</h3><div class="lp-walls">${WALLS.map(([v, n]) => pick('wall', v, p.wall, `<svg data-w="${v}" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${$('lpScene').innerHTML}</svg><span>${n}</span>`)).join('')}</div>
      <h3>Kolor</h3><div class="lp-acc">${Object.keys(ACCENTS).map((v) => pick('accent', v, p.accent, '')).join('')}</div></section>`;
  }
  squadPanel(S, mates) {
    const g = this.g, boss = S?.b === g.myId, full = !!S && S.m.length + S.i.length >= g.setup.squadMax, lockd = !!S && S.on && !isMission(S.j) && S.j !== 'jeweler';
    const nm = (id) => `<b translate="no">${esc(this.name(id))}</b>${id === g.myId ? '<small>(ty)</small>' : ''}`;
    let h = `<h2 data-en="Squad">Ekipa</h2>`;
    if (!S) h += '<p class="lp-none">Nie masz jeszcze ekipy. Weź misję u zleceniodawcy albo wybierz napad, a potem zaproś kolegów.</p>';
    else {
      const mul = lootMul(g.setup.squadLoot, S.m.length);
      h += `<div class="lp-goal"><span>${S.on ? 'W toku' : 'Cel'}</span><strong>${esc(jobName(g.map, S.j))}</strong><button class="lp-loc" data-a="map" data-v="${S.j}" title="Pokaż na mapie">${PIN}<em data-live="d|${S.j}"></em></button>${isMission(S.j) ? '<span class="lp-x">Nagroda dla szefa</span>' : `<span class="lp-x">Łup ×${mul.toFixed(2).replace('.', ',')}</span>`}</div><ul class="lp-crew">`
        + S.m.map((id) => `<li class="${S.o.includes(id) ? 'out' : ''}">${id === S.b ? `<i class="lp-crown" title="Szef">${CROWN}</i>` : '<i></i>'}<div>${nm(id)}<small data-live="p|${id}"></small><span class="lp-hp"><u data-hp="${id}"></u></span></div>${boss && id !== S.b ? `<button class="lp-i" data-a="boss" data-v="${id}" title="Zrób szefem" aria-label="Zrób szefem">${CROWN}</button><button class="lp-i" data-a="kick" data-v="${id}" title="Usuń z ekipy" aria-label="Usuń z ekipy">${OFF}</button>` : ''}</li>`).join('')
        + S.i.map(([id]) => `<li class="wait"><i></i><div>${nm(id)}<small><span>czeka na odpowiedź</span> <span data-live="in|${id}"></span></small></div>${boss ? `<button class="lp-i" data-a="kick" data-v="${id}" title="Cofnij zaproszenie" aria-label="Cofnij zaproszenie">${OFF}</button>` : ''}</li>`).join('') + '</ul>';
    }
    const inJob = new Map(Object.entries(this.sq.jb || {}).flatMap(([j, ids]) => ids.map((id) => [id, [j, ids.length]])));
    const rest = mates.filter((p) => p.id !== g.myId && !S?.m.includes(p.id) && !S?.i.some((q) => q[0] === p.id));
    if (rest.length) h += `<h3>${S ? 'Zaproś' : 'Drużyna'}</h3><ul class="lp-crew">` + rest.map((p) => {
      const j = inJob.get(p.id), why = p.gone ? 'rozłączony' : p.st === 'jailed' ? 'w areszcie' : null;
      return `<li>${'<i></i>'}<div>${nm(p.id)}<small>${why || (j ? esc(jobName(g.map, j[0])) : 'bez zlecenia')}</small></div>${boss && !why && !full && !lockd && !(j && j[1] > 1) ? `<button class="lp-b small" data-a="invite" data-v="${p.id}">Zaproś</button>` : ''}</li>`;
    }).join('') + '</ul>';
    else if (S && mates.length < 2) h += '<p class="lp-none">Nie ma kogo zaprosić, jesteś jedynym złodziejem.</p>';
    if (S) h += `<button class="lp-b quiet wide" data-a="leave">${S.m.length > 1 ? 'Opuść ekipę' : 'Zrezygnuj ze zlecenia'}</button>`;
    return h;
  }

  // ---------------- co klatkę: okno, pasek na ekranie gry
  update(dt) {
    if (!this.on || !this.me) return;
    this.acc += dt; if (this.acc < 0.2) return; this.acc = 0;
    if (this.open) { if (this.pref.theme === 'auto' && this.el.dataset.theme !== (this.night ? 'noc' : 'dzien')) this.skin(); this.render(); }
    for (const q of this.sq.iv || []) if (!this.seen.has(q.id + '|' + q.u)) { this.seen.add(q.id + '|' + q.u); sfx.playLock(true); }
    const hud = this.g.hud, out = this.me.so, iv = this.sq.iv?.[0], S = this.squad, ring = S?.c;
    hud.cls('squadChip', 'hidden', out == null && (this.open || (!iv && !ring))); hud.cls('squadChip', 'out', out != null);
    if (out != null) { // v77: koła nie widać na ziemi, więc powiadomienie (także nad otwartym laptopem) mówi, jak daleko do brzegu
      const c = this.circle(), far = c ? Math.max(1, Math.ceil(Math.hypot(c.x - this.g.me.x, c.z - this.g.me.z) - c.r)) : 0;
      hud.html('squadChip', `<b>${out}</b><span>Jesteś poza obszarem ekipy!</span>${far ? `<small>Do białego koła: ${far} m</small>` : ''}<small>Inaczej wypadasz z ekipy</small>`);
    }
    else if (iv) hud.html('squadChip', `<span><b translate="no">${esc(this.name(iv.b))}</b> zaprasza cię do ekipy</span><small><span>${esc(jobName(this.g.map, iv.j))}</span> · [X] laptop</small>`);
    else if (ring) hud.html('squadChip', `<small><span>Ekipa:</span> ${S.m.length} · <span>${S.b === this.g.myId ? 'jesteś szefem' : `szef: ${esc(this.name(S.b))}`}</span></small>`);
  }

  // gdzie jest środek koła (szef) albo null, gdy koła nie ma
  circle() { const S = this.squad; if (!S?.c) return null; const p = S.b === this.g.myId ? this.g.me : this.g.players.get(S.b); return p ? { x: p.x, z: p.z, r: circleR(this.g.setup, S.j) } : null; }

  drawMap(ctx, P, inView, upright, k, full, now, s, R) {
    const c = this.circle();
    if (c) { // same brzegi: biała kreska na ciemnej, żeby było ją widać na śniegu i na drodze
      const [x, y] = P(c.x, c.z), out = this.me.so != null; ctx.save(); ctx.beginPath(); ctx.arc(x, y, c.r * s, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(8,12,20,.6)'; ctx.lineWidth = 5.5 * k; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = (out ? 3 + Math.sin(now * 9) : 2.6) * k; ctx.stroke(); ctx.restore();
      if (out && !full && !inView(x, y)) this.arrow(ctx, x, y, R, k);
    }
    const S = this.squad; if (!S || S.on) return; // zaplanowane zlecenie: biały punkt trasy
    const q = jobSpot(this.g.map, S.j); if (!q) return;
    const [x, y] = P(q.x, q.z); if (inView(x, y)) upright(x, y, () => waypoint(ctx, k * 1.3, '#fff', now)); else if (!full) this.arrow(ctx, x, y, R, k);
  }
  arrow(ctx, x, y, R, k) {
    const a = Math.atan2(y, x), rr = R - 14 * k; ctx.save(); ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr); ctx.rotate(a); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k;
    ctx.beginPath(); ctx.moveTo(10 * k, 0); ctx.lineTo(-6 * k, -8 * k); ctx.lineTo(-6 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
}
