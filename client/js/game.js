// Klient rundy: render Three.js, sterowanie, przewidywanie ruchu, interpolacja innych graczy,
// strzelanie (wysyłane na serwer), efekty, HUD. Serwer ma ostatnie słowo we wszystkim.
import * as THREE from 'three';
import { PostFX, QUALITY, QUALITY_PL, setQuality } from './postfx.js';
import { generateMap, resolveCircle, inBase, heightAt, collidersInBox, baseAt } from '/shared/map.js';
import { stepFoot, stepVehicle } from '/shared/physics.js';
import { VEHICLE_BY_ID, vehicleRadius } from '/shared/vehicles.js';
import { WEAPON_BY_ID } from '/shared/weapons.js';
import { ITEM_BY_ID, HOTBAR } from '/shared/items.js';
import { rayAabb, raySphere, dist, wrapAngle } from '/shared/geom.js';
import { buildWorld, textSprite } from './world.js';
import { buildCharacter, setCharacterWeapon, animateCharacter, buildVehicle, buildWeapon, animateVehicle, blobShadow, HUMAN_SIT_PELVIS } from './models.js';
import { Npcs } from './npc.js';
import { Hud } from './hud.js';
import { Shop } from './shop.js';
import { Inventory } from './inventory.js';
import * as sfx from './audio.js';

const SEND_HZ = 20;
const $ = (id) => document.getElementById(id);

export class GameClient {
  constructor(net, setup, myId) {
    this.net = net; this.setup = setup; this.myId = myId;
    this.me0 = setup.players.find((p) => p.id === myId);
    this.team = this.me0.team;
    this.names = new Map(setup.players.map((p) => [p.id, p.name]));
    this.map = generateMap();
    this.map.heistRadius = setup.heistRadius;
    this.players = new Map(); this.vehicles = new Map();
    this.me = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
    this.local = null;         // stan pojazdu, którym kieruję
    this.seq = 0;
    this.snap = null;
    // kamera startowa: patrzymy w stronę bramy własnej bazy (poprawiane po pierwszym snapshocie dla kryjówki złodzieja)
    this.camYaw = this.map.bases[this.team].facing; this.camPitch = 0.25; this.camInit = false;
    this.groundObjs = new Map();
    this.keys = new Set(); this.mouseDown = false;
    this.lastSend = 0; this.lastShotT = -9; this.reloadingUntil = 0; this.localMag = null;
    this.heistByTarget = new Map(); this.cooldowns = {};
    this.tracers = []; this.beacons = []; this.hintText = '';
    this.lastMouseMove = 0; this.lastCrash = 0; this.ramTimes = new Map();
    this.shopSig = '';
    this.alive = true;
    this.initRender();
    this.hud = new Hud(this);
    this.shop = new Shop(this);
    this.inv = new Inventory(this);
    this.inv.sendSavedLayout();
    this.bindInput();
    this.lastFrame = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  get myVehicle() { const p = this.players.get(this.myId); return p && p.v ? this.vehicles.get(p.v) : null; }
  get driving() { const v = this.myVehicle; return !!(v && v.drv === this.myId && this.local); }

  // ---------------------------------------------------------------- render
  initRender() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio <= 1, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.setSize(window.innerWidth, window.innerHeight);
    // neutralne mapowanie tonów – płaskie kolory low-poly zostają nasycone (ACES je szarzył)
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    $('view').innerHTML = ''; $('view').appendChild(r.domElement);
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd6ecf7);
    scene.fog = new THREE.Fog(0xd6ecf7, 420, 1500);
    // Proste oświetlenie: światło nieba (niebieskie z góry, zielonkawe od ziemi) + słońce z cieniami.
    scene.add(new THREE.HemisphereLight(0xd8ecff, 0x7d8c5c, 1.5));
    const sun = this.sun = new THREE.DirectionalLight(0xfff3dc, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 1200 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
    sun.shadow.intensity = 0.7; // cień nie jest czarny – w miastach ulice zostają czytelne
    scene.add(sun, sun.target);
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 2600);
    const w = buildWorld(this.map, this.team);
    scene.add(w.root); this.world = w;
    this.npcs = new Npcs(scene, this.map);
    this.buildBaseNpcs();
    this.camFlash = new Map();
    this.tracerMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 });
    this.fx = new PostFX(r, scene, this.camera, sun);
    this.onResize = () => { this.fx.resize(); this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix(); };
    window.addEventListener('resize', this.onResize);
  }

  // NPC w bazach: kwatermistrz w komendzie, paser w kominiarce w każdej z 3 kryjówek.
  buildBaseNpcs() {
    this.baseNpcs = [];
    for (const b of this.map.allBases) {
      const police = b.team === 'police';
      const obj = buildCharacter(b.team, { seed: 4242 + b.index * 17, balaclava: !police });
      setCharacterWeapon(obj, police ? 'cuffs' : null);
      obj.add(blobShadow(1, 1));
      obj.position.set(b.npc.x, heightAt(this.map, b.npc.x, b.npc.z), b.npc.z);
      obj.rotation.y = b.npc.yaw;
      const own = b.team === this.team;
      const tag = textSprite(police ? '🛡 Kwatermistrz' : '🎭 Paser', { size: 34, color: police ? '#bfdbfe' : '#fecaca', scale: 0.36 });
      tag.position.y = 2.3; obj.add(tag);
      if (own) { const t2 = textSprite('[E] rozmowa', { size: 26, color: '#fde68a', scale: 0.26 }); t2.position.y = 2.05; obj.add(t2); }
      this.scene.add(obj);
      this.baseNpcs.push({ obj, b });
    }
  }

  // Przedmioty leżące na ziemi: obracający się model + świecący pierścień + podpis.
  syncGroundItems(list) {
    const seen = new Set();
    for (const gi of list || []) {
      seen.add(gi.id);
      if (this.groundObjs.has(gi.id)) continue;
      const def = ITEM_BY_ID[gi.it]; if (!def) continue;
      const g = new THREE.Group();
      const m = buildWeapon(def.model); m.scale.setScalar(1.8); m.position.y = 0.55; g.add(m);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.8, 24), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
      const tag = textSprite(`${def.name}${gi.q > 1 ? ' ×' + gi.q : ''}`, { size: 28, color: '#e0f2fe', scale: 0.26 }); tag.position.y = 1.25; g.add(tag);
      g.position.set(gi.x, gi.y, gi.z);
      g.userData = { spinner: m, ring, gi };
      this.scene.add(g); this.groundObjs.set(gi.id, g);
    }
    for (const [id, g] of this.groundObjs) if (!seen.has(id)) { this.scene.remove(g); this.groundObjs.delete(id); }
  }

  nearestGroundItem(range = 2.8) {
    let best = null, bd = range;
    for (const g of this.groundObjs.values()) { const gi = g.userData.gi; const d = dist(gi.x, gi.z, this.me.x, this.me.z); if (d < bd) { bd = d; best = gi; } }
    return best;
  }

  // ---------------------------------------------------------------- sieć
  onSnapshot(s) {
    this.snap = s;
    const seen = new Set();
    for (const sp of s.p) {
      seen.add(sp.id);
      let p = this.players.get(sp.id);
      if (!p) {
        p = { id: sp.id, team: sp.tm === 1 ? 'police' : 'thieves', obj: buildCharacter(sp.tm === 1 ? 'police' : 'thieves', { seed: [...sp.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) }), x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, recoil: 0, melee: 0 };
        const tag = textSprite(this.names.get(sp.id) || '?', { size: 34, color: p.team === 'police' ? '#bfdbfe' : '#fecaca', scale: 0.55 });
        tag.position.y = 2.3; p.obj.add(tag); p.tag = tag;
        p.shadow = blobShadow(1, 1); p.obj.add(p.shadow);
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.6, 20), new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.8 }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15; ring.visible = false; p.obj.add(ring); p.spotRing = ring;
        this.scene.add(p.obj); this.players.set(sp.id, p);
      }
      Object.assign(p, { tx: sp.x, ty: sp.y, tz: sp.z, tyaw: sp.yaw, s: sp.s, v: sp.v, hp: sp.hp, st: sp.st, w: sp.w, rl: sp.rl, sp: sp.sp, ch: sp.ch, stn: sp.stn });
    }
    for (const [id, p] of this.players) if (!seen.has(id)) { this.scene.remove(p.obj); this.players.delete(id); }

    const vseen = new Set();
    for (const sv of s.v) {
      vseen.add(sv.id);
      let v = this.vehicles.get(sv.id);
      if (!v) {
        const def = VEHICLE_BY_ID[sv.d];
        v = { id: sv.id, d: sv.d, def, obj: buildVehicle(def), x: sv.x, y: sv.y, z: sv.z, yaw: sv.yaw };
        this.scene.add(v.obj); this.vehicles.set(sv.id, v);
      }
      Object.assign(v, { tx: sv.x, ty: sv.y, tz: sv.z, tyaw: sv.yaw, s: sv.s, ln: sv.ln, pt: sv.pt, rl: sv.rl, hp: sv.hp, drv: sv.drv, occ: sv.occ, sir: sv.sir, own: sv.own });
    }
    for (const [id, v] of this.vehicles) if (!vseen.has(id)) { this.scene.remove(v.obj); this.vehicles.delete(id); }

    this.heistByTarget = new Map(s.h.map((h) => [h.tg, h]));
    this.syncGroundItems(s.gi);
    if (!this.camInit && this.team === 'thieves' && s.me.home != null) { this.camInit = true; this.camYaw = this.map.thiefBases[s.me.home].facing; }
    this.cooldowns = s.cd;
    const me = s.me;
    if (this.pendingSel && performance.now() - this.pendingSel.at < 400) me.cur = this.pendingSel.cur; // nie migaj przed potwierdzeniem
    if (this.localMag === null || performance.now() / 1000 - this.lastShotT > 0.25) this.localMag = me.w[me.cur]?.[0] ?? 0;
    if (me.rl <= 0 && this.reloadingUntil > performance.now() / 1000 + 0.3) this.reloadingUntil = 0;
    const myP = this.players.get(this.myId);
    if (myP && myP.st !== 'alive') { this.me.x = myP.tx; this.me.z = myP.tz; }
    if (myP && myP.st === 'jailed' && this.local) this.local = null;
    if (myP && !myP.v && this.local) this.local = null;
    // sklep: odśwież tylko gdy zmieniły się pieniądze/ekwipunek
    const sig = [me.money, s.loot, me.garage.join(), Object.entries(me.w).map(([k, a]) => k + a[1]).join(), JSON.stringify(me.inv), me.vr, me.av, (me.bail || []).map((b) => b.id + b.amount + ':' + b.left).join()].join('|');
    if (sig !== this.shopSig) { this.shopSig = sig; this.shop.render(); this.shop.renderBail(); }
    this.inv.render();
  }

  onTeleport(m) {
    this.seq = m.seq;
    Object.assign(this.me, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, speed: 0 });
    if (this.local) Object.assign(this.local, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, speed: 0 });
  }

  onSeat(m) {
    if (m.vid && m.driver) {
      const v = this.vehicles.get(m.vid);
      const src = v || this.me;
      this.local = { x: src.tx ?? this.me.x, y: src.ty ?? this.me.y, z: src.tz ?? this.me.z, yaw: src.tyaw ?? this.me.yaw, speed: 0, side: 0, defId: v ? v.d : null, vid: m.vid };
      this.camYaw = this.local.yaw;
    } else this.local = null;
  }

  onShot(m) {
    const p = this.players.get(m.by);
    const w = WEAPON_BY_ID[m.w];
    if (p) { if (w.melee) p.melee = 1; else p.recoil = 1; }
    if (m.by !== this.myId && !w.melee) for (const e of m.e) this.addTracer(m.o, e);
    const d = dist(this.me.x, this.me.z, m.o[0], m.o[2]);
    if (m.by !== this.myId) sfx.playShot(m.w, Math.max(0, 1 - d / 250));
    if (!w.melee) this.npcs?.panic(m.o[0], m.o[2]);
  }

  onHit() { const h = $('hitmarker'); h.classList.add('on'); sfx.playHit(); clearTimeout(this._hm); this._hm = setTimeout(() => h.classList.remove('on'), 120); }

  onEvent(ev) {
    this.hud.feed(ev);
    this.hud.addMarker(ev);
    if (ev.x != null && ['heistAlert', 'camera', 'spot', 'downed'].includes(ev.kind)) this.addBeacon(ev);
    if (ev.kind === 'heistAlert') sfx.playAlert();
    else if (ev.kind === 'camera') { sfx.playFlash(); this.camFlash.set(ev.cam, performance.now() / 1000 + 1.5); }
    else if (ev.kind === 'loot' || ev.kind === 'salary' || ev.kind === 'buy' || ev.kind === 'arrest' && this.team === 'police') sfx.playCash();
    else if (ev.kind === 'warn' || ev.kind === 'downed') sfx.playAlert();
  }

  // ---------------------------------------------------------------- wejście
  bindInput() {
    const canvas = this.renderer.domElement;
    this.requestLock = () => { if (!this.shop.open && !this.inv?.open && document.pointerLockElement !== canvas) canvas.requestPointerLock?.(); };
    this.h = {
      click: () => { sfx.initAudio(); this.requestLock(); },
      mousemove: (e) => {
        if (document.pointerLockElement !== canvas) return;
        this.camYaw -= e.movementX * 0.0025;
        this.camPitch = Math.max(-0.6, Math.min(1.2, this.camPitch + e.movementY * 0.0022));
        this.lastMouseMove = performance.now() / 1000;
      },
      mousedown: (e) => { if (e.button === 0 && document.pointerLockElement === canvas) this.mouseDown = true; },
      mouseup: (e) => { if (e.button === 0) this.mouseDown = false; },
      keydown: (e) => this.onKey(e, true),
      keyup: (e) => this.onKey(e, false),
      blur: () => { this.keys.clear(); this.mouseDown = false; },
    };
    canvas.addEventListener('click', this.h.click);
    document.addEventListener('mousemove', this.h.mousemove);
    document.addEventListener('mousedown', this.h.mousedown);
    document.addEventListener('mouseup', this.h.mouseup);
    document.addEventListener('keydown', this.h.keydown);
    document.addEventListener('keyup', this.h.keyup);
    window.addEventListener('blur', this.h.blur);
  }

  onKey(e, down) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const k = e.code;
    if (k === 'Tab') { e.preventDefault(); if (down && !e.repeat) this.inv.toggle(); return; }
    if (k === 'KeyP') { this.hud.scoreboard(down); }
    if (down) this.keys.add(k); else { this.keys.delete(k); return; }
    if (e.repeat) return;
    if (k === 'F8') { // przełącz jakość grafiki: niska → średnia → wysoka
      e.preventDefault();
      const q = QUALITY[(QUALITY.indexOf(this.fx.q) + 1) % QUALITY.length];
      setQuality(q); this.fx.apply(q);
      const el = document.createElement('div'); el.className = 'toast'; el.textContent = `Jakość grafiki: ${QUALITY_PL[q]} (F8 – zmień)`;
      $('toasts')?.appendChild(el); setTimeout(() => el.remove(), 2500);
      return;
    }
    if (k === 'Escape') { if (this.inv.open) this.inv.toggle(false); else if (this.shop.mode) this.shop.close(); else if (!$('bailModal').classList.contains('hidden')) this.shop.closeBail(); return; }
    if (this.shop.open) return;
    const slot = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 }[k];
    if (slot != null) { this.selectSlot(slot); return; }
    if (this.inv.open) return;
    if (k === 'KeyM') $('bigmap').classList.toggle('hidden');
    if (k === 'KeyB' && this.team === 'thieves') { document.exitPointerLock?.(); this.shop.showBail(); }
    if (k === 'KeyR') this.reload();
    if (k === 'KeyF') this.toggleVehicle();
    if (k === 'KeyH') this.net.send({ t: 'siren' });
    if (k === 'KeyE' && !(this.driving && this.local && VEHICLE_BY_ID[this.local.defId]?.kind === 'heli')) this.interact();
  }

  // Klawisze 1–5: miejsce na pasku (pusty slot = schowanie broni).
  selectSlot(slot) {
    const me = this.snap?.me; if (!me) return;
    const e = (me.inv || [])[slot];
    const cur = e ? e[0] : null;
    this.net.send({ t: 'select', slot });
    me.cur = cur; this.pendingSel = { cur, at: performance.now() };
    this.localMag = cur && me.w[cur] ? me.w[cur][0] : 0; this.reloadingUntil = 0;
    this.hud.slotsSig = '';
  }

  reload() {
    const me = this.snap?.me; if (!me) return;
    const w = WEAPON_BY_ID[me.cur]; const a = me.w[me.cur];
    if (!w || w.melee || !a || a[0] >= w.mag || (a[1] === 0)) return;
    const now = performance.now() / 1000;
    if (this.reloadingUntil > now) return;
    this.net.send({ t: 'reload' });
    this.reloadingUntil = now + w.reload;
    sfx.playReload();
  }

  toggleVehicle() {
    const myP = this.players.get(this.myId);
    if (!myP || myP.st !== 'alive') return;
    if (myP.v) { this.net.send({ t: 'exit' }); return; }
    const v = this.nearestVehicle();
    if (v) this.net.send({ t: 'enter', id: v.id });
  }

  nearestVehicle() {
    let best = null, bd = Infinity;
    for (const v of this.vehicles.values()) {
      if (v.def.team !== this.team) continue;
      const d = dist(this.me.x, this.me.z, v.x, v.z);
      if (d < vehicleRadius(v.def) + 3.5 && d < bd && this.alt(v) < 3) { bd = d; best = v; }
    }
    return best;
  }

  interactionContext() {
    const myP = this.players.get(this.myId); const me = this.snap?.me;
    if (!myP || !me) return null;
    if (me.st === 'jailed') return this.team === 'thieves' ? { text: `[B] Kaucja · odsiadka jeszcze ${me.jl} s` } : null;
    if (me.st !== 'alive') return null;
    if (myP.v) {
      const v = this.vehicles.get(myP.v);
      const heli = v && v.def.kind === 'heli';
      return { text: `[F] Wysiądź${v && v.drv === this.myId && this.team === 'police' && !heli ? ' · [H] Syrena' : ''}${heli && v.drv === this.myId ? ' · Spacja/Shift ↑ · Ctrl/C ↓ · Q/E bok' : ''}` };
    }
    const d = (z) => dist(this.me.x, this.me.z, z.x, z.z);
    // przedmiot na ziemi ma pierwszeństwo (inaczej nie dałoby się podnieść rzeczy wyrzuconej przy NPC)
    const gi = this.nearestGroundItem();
    if (gi) return { text: `[E] Podnieś: ${ITEM_BY_ID[gi.it].name}${gi.q > 1 ? ' ×' + gi.q : ''}`, action: () => this.net.send({ t: 'pickup', id: gi.id }) };
    const b = baseAt(this.map, this.team, this.me.x, this.me.z, 5);
    if (b) {
      if (d(b.npc) < this.setup.npcRadius) return { text: this.team === 'police' ? '[E] Kwatermistrz – odbierz sprzęt / zbrojownia' : '[E] Paser – czarny rynek', action: () => this.openShop('npc') };
      if (b.safe && d(b.safe.zone) < this.setup.safeRadius) return { text: `[E] Sejf drużyny (${'$' + Math.round(this.snap.loot).toLocaleString('pl-PL')}) – wpłać / wypłać`, action: () => this.openShop('safe') };
      if (d(b.vehicleShop.zone) < 8.5) return { text: '[E] Sklep z pojazdami', action: () => this.openShop('vehicle') };
      if (d(b.garage.zone) < 13) return { text: '[E] Garaż – wyjmij pojazd', action: () => this.openShop('garage') };
    }
    if (this.team === 'thieves') {
      const door = this.map.bases.police.jailDoor;
      if (d(door) < this.setup.breakoutRadius) {
        const jailed = (me.bail || []).length;
        if (this.snap.bo) return { text: this.snap.bo.by === this.myId ? 'Wyważasz drzwi… zostań przy nich!' : 'Ktoś już wyważa drzwi aresztu' };
        return jailed ? { text: `[E] Odbij kolegów z aresztu (${jailed}) – ${this.setup.breakoutSec} s przy drzwiach`, action: () => this.net.send({ t: 'interact' }) } : { text: 'Drzwi aresztu – nikt z drużyny nie siedzi' };
      }
      let tg = null, bd = Infinity;
      for (const t of this.map.targets) { const dd = dist(this.me.x, this.me.z, t.x, t.z); if (dd < bd) { bd = dd; tg = t; } }
      if (tg && bd <= this.setup.heistRadius) {
        const h = this.heistByTarget.get(tg.id);
        if (h && h.by === this.myId) return { text: `Napad trwa… zostań w strefie` };
        if (h) return { text: 'Tu już trwa napad' };
        if (this.cooldowns[tg.id]) return { text: `${tg.name}: pusto, wróć za ${this.cooldowns[tg.id]} s` };
        if (me.cur !== 'crowbar') { const sl = (me.inv || []).findIndex((e) => e && e[0] === 'crowbar'); return { text: sl >= 0 && sl < HOTBAR ? `Weź łom [${sl + 1}], potem [E] Napad: ${tg.name}` : `Potrzebujesz łomu na pasku [TAB] – kup go u pasera` }; }
        return { text: `[E] Napad: ${tg.name}`, action: () => this.net.send({ t: 'interact' }) };
      }
    } else {
      for (const p of this.players.values()) {
        if (p.team !== 'thieves' || p.v || p.st === 'jailed') continue;
        if (dist(p.x, p.z, this.me.x, this.me.z) > this.setup.cuffRange) continue;
        const weak = p.st === 'downed' || p.hp <= this.setup.cuffHpThreshold || p.stn;
        if (!weak) continue;
        const hasCuffs = (me.inv || []).some((e) => e && e[0] === 'cuffs');
        if (!hasCuffs) return { text: `Brak kajdanek – odbierz je u kwatermistrza w komendzie` };
        return { text: `[E] Skuj kajdankami: ${this.names.get(p.id)}`, action: () => this.net.send({ t: 'interact' }) };
      }
    }
    const v = this.nearestVehicle();
    if (v) return { text: `[F] Wsiądź: ${v.def.name}${v.drv ? ' (pasażer)' : ''}` };
    return null;
  }

  interact() {
    const c = this.interactionContext();
    if (c && c.action) c.action();
  }

  openShop(mode) { document.exitPointerLock?.(); this.mouseDown = false; this.shop.show(mode); }

  // ---------------------------------------------------------------- strzelanie
  tryShoot(now) {
    const me = this.snap?.me; const myP = this.players.get(this.myId);
    if (!me || !myP || me.st !== 'alive' || this.shop.open || this.inv.open || me.stun > 0) return;
    if (me.cur === 'medkit') {
      if (now - this.lastShotT < 1 || myP.v) return;
      this.lastShotT = now;
      this.net.send({ t: 'shoot', ox: this.me.x, oy: this.me.y + 1.4, oz: this.me.z, dx: 0, dy: 0, dz: 1 });
      return;
    }
    const w = WEAPON_BY_ID[me.cur];
    if (!w) return;
    if (myP.v && (this.driving || w.melee)) return;
    if (now - this.lastShotT < w.fireInterval) return;
    if (this.reloadingUntil > now) return;
    if (!w.melee && this.localMag <= 0) { this.reload(); return; }
    this.lastShotT = now;
    if (!w.melee) this.localMag--;
    const camPos = this.camera.position;
    const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
    const skip = camPos.distanceTo(new THREE.Vector3(this.me.x, this.me.y + 1.5, this.me.z));
    const aim = this.aimPoint(camPos, dir, skip, w.melee ? 4 : w.range + 40);
    const o = new THREE.Vector3(this.me.x, this.me.y + 1.4, this.me.z);
    const d = aim.clone().sub(o).normalize();
    if (w.melee) { d.set(Math.sin(this.camYaw), -0.1, Math.cos(this.camYaw)).normalize(); }
    this.net.send({ t: 'shoot', ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z });
    if (myP) { if (w.melee) myP.melee = 1; else myP.recoil = 1; }
    sfx.playShot(w.id, 1);
    if (!w.melee) this.addTracer([o.x, o.y, o.z], [o.x + d.x * Math.min(w.range, o.distanceTo(aim)), o.y + d.y * Math.min(w.range, o.distanceTo(aim)), o.z + d.z * Math.min(w.range, o.distanceTo(aim))]);
    if (!w.melee && this.localMag <= 0) setTimeout(() => this.reload(), 150);
  }

  // Punkt celowania: pierwsze trafienie promienia z kamery (budynki, wrogowie, pojazdy).
  aimPoint(o, d, start, range) {
    let best = start + range;
    const ex = o.x + d.x * best, ez = o.z + d.z * best;
    for (const c of collidersInBox(this.map, Math.min(o.x, ex), Math.min(o.z, ez), Math.max(o.x, ex), Math.max(o.z, ez))) {
      const t = rayAabb(o.x, o.y, o.z, d.x, d.y, d.z, c.minX, c.y0, c.minZ, c.maxX, c.y0 + c.h, c.maxZ);
      if (t > start && t < best) best = t;
    }
    for (const p of this.players.values()) {
      if (p.team === this.team || p.st === 'jailed') continue;
      const t = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, p.x, p.y + 1, p.z, 0.9);
      if (t > start && t < best) best = t;
    }
    for (const v of this.vehicles.values()) {
      if (v.def.team === this.team) continue;
      const t = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, v.x, v.y + 1, v.z, vehicleRadius(v.def) * 0.85);
      if (t > start && t < best) best = t;
    }
    for (let t = start; t < best; t += 2) { // teren
      if (o.y + d.y * t < heightAt(this.map, o.x + d.x * t, o.z + d.z * t)) { best = Math.max(start, t - 1); break; }
    }
    return o.clone().addScaledVector(d, best);
  }

  // Pionowa kolumna światła nad miejscem zdarzenia (widoczna z daleka).
  addBeacon(ev) {
    const color = ev.kind === 'camera' ? 0xfacc15 : ev.kind === 'spot' ? 0xfde68a : 0xef4444;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 160, 8, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.position.set(ev.x, heightAt(this.map, ev.x, ev.z) + 80, ev.z);
    this.scene.add(m);
    this.beacons.push({ m, until: performance.now() / 1000 + Math.min(ev.ttl || 12, 30) });
  }

  addTracer(a, b) {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
    const line = new THREE.Line(g, this.tracerMat);
    this.scene.add(line);
    this.tracers.push({ line, until: performance.now() / 1000 + 0.07 });
  }

  // ---------------------------------------------------------------- pętla
  loop() {
    if (!this.alive) return;
    requestAnimationFrame(this.loop);
    const nowMs = performance.now();
    const dt = Math.min(0.05, (nowMs - this.lastFrame) / 1000); this.lastFrame = nowMs;
    const now = nowMs / 1000;
    if (this.snap) this.step(dt, now);
    for (const m of this.world.animated) if (m.userData.sh) m.userData.sh.uniforms.time.value = now;
    this.fx.render();
  }

  input() {
    const k = this.keys;
    const f = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const r = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    return {
      f, r, yaw: this.camYaw, sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
      throttle: f, steer: r, brake: k.has('Space'),
      up: (k.has('Space') || k.has('ShiftLeft') ? 1 : 0) - (k.has('ControlLeft') || k.has('KeyC') ? 1 : 0),
      strafe: (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0),
    };
  }

  step(dt, now) {
    const myP = this.players.get(this.myId);
    const meS = this.snap.me;
    const stunned = meS.stun > 0;
    const inp = this.shop.open || this.inv.open || stunned ? { f: 0, r: 0, yaw: this.camYaw, throttle: 0, steer: 0, up: 0, strafe: 0 } : this.input();
    let myVeh = this.myVehicle;

    // --- ruch lokalny ---
    if (myP && meS.st === 'alive') {
      if (this.driving) {
        const def = VEHICLE_BY_ID[myVeh.d];
        this.local.defId = myVeh.d;
        const impact = stepVehicle(this.local, def, inp, dt, this.map);
        this.vehicleCollisions(def, now);
        if (impact > 9 && now - this.lastCrash > 0.5) { this.lastCrash = now; this.net.send({ t: 'crash', impact }); }
        Object.assign(this.me, { x: this.local.x, y: this.local.y, z: this.local.z, yaw: this.local.yaw, speed: this.local.speed });
        // kamera wraca za pojazd, gdy nie ruszamy myszą
        if (now - this.lastMouseMove > 1.2 && Math.abs(this.local.speed) > 2) this.camYaw += wrapAngle(this.local.yaw - this.camYaw) * Math.min(1, dt * 2.5);
      } else if (myVeh) {
        Object.assign(this.me, { x: myVeh.x, y: myVeh.y, z: myVeh.z });
      } else {
        stepFoot(this.me, inp, dt, this.map);
        this.pushOutOfVehicles();
        this.me.yaw = this.camYaw;
      }
    } else if (myP && meS.st === 'jailed') {
      stepFoot(this.me, inp, dt, this.map);
      const j = this.map.bases.police.jail;
      this.me.x = Math.max(j.x - j.w / 2 + 1, Math.min(j.x + j.w / 2 - 1, this.me.x));
      this.me.z = Math.max(j.z - j.d / 2 + 1, Math.min(j.z + j.d / 2 - 1, this.me.z));
    }
    if (myVeh && !this.local && meS.st === 'alive') { /* pasażer */ }

    // --- wysyłka stanu ---
    if (now - this.lastSend >= 1 / SEND_HZ) {
      this.lastSend = now;
      const L = this.driving ? this.local : this.me;
      this.net.send({ t: 'st', seq: this.seq, x: +L.x.toFixed(2), y: +(L.y || 0).toFixed(2), z: +L.z.toFixed(2), yaw: +L.yaw.toFixed(3), speed: +(L.speed || 0).toFixed(2), lean: +(L.lean || 0).toFixed(2), pitch: +(L.pitch || 0).toFixed(2), roll: +(L.roll || 0).toFixed(2) });
    }

    if (this.mouseDown) this.tryShoot(now);

    // --- interpolacja innych ---
    const a = 1 - Math.exp(-dt * 14);
    for (const v of this.vehicles.values()) {
      const mine = this.driving && v.id === this.local.vid;
      if (mine) { Object.assign(v, { x: this.local.x, y: this.local.y, z: this.local.z, yaw: this.local.yaw, ln: this.local.lean || 0, pt: this.local.pitch || 0, rl: this.local.roll || 0, s: this.local.speed }); }
      else { v.x += (v.tx - v.x) * a; v.y += (v.ty - v.y) * a; v.z += (v.tz - v.z) * a; v.yaw += wrapAngle(v.tyaw - v.yaw) * a; }
      v.obj.position.set(v.x, v.y, v.z); v.obj.rotation.y = v.yaw;
      animateVehicle(v.obj, v.def, dt, now, { speed: v.s, siren: v.sir, alt: this.alt(v), lean: v.ln, pitch: v.pt, roll: v.rl, driven: !!v.drv, steer: mine ? (inp.steer || 0) * 0.45 : 0 });
    }
    for (const p of this.players.values()) {
      const isMe = p.id === this.myId;
      if (isMe && (meS.st === 'alive' || meS.st === 'jailed')) { p.x = this.me.x; p.y = this.me.y; p.z = this.me.z; p.yaw = this.me.yaw; }
      else { p.x += (p.tx - p.x) * a; p.y += (p.ty - p.y) * a; p.z += (p.tz - p.z) * a; p.yaw += wrapAngle(p.tyaw - p.yaw) * a; }
      const veh = p.v ? this.vehicles.get(p.v) : null;
      const vdef = veh?.def;
      const hidden = veh && vdef.kind !== 'moto';
      p.obj.visible = !hidden;
      if (veh && vdef.kind === 'moto') {
        const seat = (veh.occ || []).indexOf(p.id);
        const back = seat > 0 ? -0.5 : -0.05;
        const glb = p.obj.userData.glb;
        p.obj.position.set(veh.x + Math.sin(veh.yaw) * back, veh.y + (veh.obj.userData.seatY || 0.6) - (glb ? HUMAN_SIT_PELVIS : 0.55), veh.z + Math.cos(veh.yaw) * back);
        p.obj.rotation.set(0, veh.yaw, veh.ln || 0);
      } else {
        p.obj.position.set(p.x, p.y, p.z); p.obj.rotation.set(0, p.yaw, 0);
      }
      const wid = isMe ? meS.cur : p.w;
      const w = WEAPON_BY_ID[wid];
      setCharacterWeapon(p.obj, w ? w.model : ITEM_BY_ID[wid]?.model || null);
      p.recoil = Math.max(0, (p.recoil || 0) - dt * 8);
      p.melee = Math.max(0, (p.melee || 0) - dt * 3);
      const reloadLeft = isMe ? this.reloadingUntil - now : (p.rl ? 1 : -1);
      const reloadPhase = isMe ? (reloadLeft > 0 && w ? 1 - reloadLeft / w.reload : -1) : (p.rl ? (now * 0.6) % 1 : -1);
      const spd = isMe ? Math.hypot(this.me.speed || 0) : p.s || 0;
      const stn = isMe ? meS.stun > 0 : !!p.stn;
      animateCharacter(p.obj, dt, { speed: veh ? 0 : spd, recoil: p.recoil, reload: reloadPhase, melee: p.melee, downed: p.st === 'downed', seated: !!veh, noAim: stn });
      if (stn && !veh) { p.obj.rotation.z = Math.sin(now * 40) * 0.05; p.obj.rotation.x = 0.25; }
      if (p.shadow) p.shadow.visible = !veh;
      p.spotRing.visible = this.team === 'police' && !!p.sp && p.team === 'thieves';
      p.tag.visible = !isMe && (p.team === this.team || dist(p.x, p.z, this.me.x, this.me.z) < 45);
    }

    // --- świat: pierścienie napadów i fotoradary ---
    for (const [id, ring] of this.world.rings) {
      const h = this.heistByTarget.get(id);
      ring.material.color.setHex(h ? 0xef4444 : this.cooldowns[id] ? 0x6b7280 : 0xfacc15);
      ring.material.opacity = h ? 0.5 + 0.4 * Math.sin(now * 8) : 0.6;
    }
    for (const [id, light] of this.world.camLights) light.material.color.setHex((this.camFlash.get(id) || 0) > now && Math.floor(now * 12) % 2 ? 0xffffff : 0x550000);

    // --- smugi pocisków ---
    this.tracers = this.tracers.filter((t) => { if (t.until > now) return true; this.scene.remove(t.line); t.line.geometry.dispose(); return false; });

    this.beacons = this.beacons.filter((b) => { if (b.until > now) { b.m.material.opacity = 0.2 + 0.2 * Math.abs(Math.sin(now * 3)); return true; } this.scene.remove(b.m); b.m.geometry.dispose(); return false; });

    // --- kamera ---
    this.updateCamera(dt);
    this.world.sky.position.copy(this.camera.position);
    // we wnętrzu chowamy piętra i dach tego budynku – kamera z tyłu widzi pomieszczenie
    for (const e of this.world.enterables) {
      const inside = this.me.x > e.minX && this.me.x < e.maxX && this.me.z > e.minZ && this.me.z < e.maxZ;
      e.upper.visible = !inside;
    }
    { // słońce (i obszar cieni) podąża za kamerą; pozycja zaokrąglona, żeby cienie nie migotały
      const cp = this.camera.position, d = this.world.sunDir;
      this.camera.getWorldDirection(this._fwd || (this._fwd = new THREE.Vector3()));
      const fx = Math.round(cp.x + this._fwd.x * 45), fz = Math.round(cp.z + this._fwd.z * 45), fy = Math.round(cp.y - 10);
      this.sun.target.position.set(fx, fy, fz);
      this.sun.position.set(fx + d.x * 500, fy + d.y * 500, fz + d.z * 500);
    }
    for (const o of this.world.spinners) { if (o.userData.spin) o.rotation.y += o.userData.spin * dt; if (o.userData.spinZ) o.rotation.z += o.userData.spinZ * dt; }
    for (const t of this.world.waters) { t.offset.x = (now * 0.004) % 1; t.offset.y = (now * 0.0025) % 1; }
    for (const g of this.groundObjs.values()) { g.userData.spinner.rotation.y += dt * 1.5; g.userData.ring.material.opacity = 0.5 + 0.3 * Math.sin(now * 4); }
    for (const n of this.baseNpcs) { animateCharacter(n.obj, dt, { speed: 0, recoil: 0, reload: -1, melee: 0 }); const dd = dist(n.obj.position.x, n.obj.position.z, this.me.x, this.me.z); const want = dd < 14 ? Math.atan2(this.me.x - n.obj.position.x, this.me.z - n.obj.position.z) : n.b.npc.yaw; n.obj.rotation.y += wrapAngle(want - n.obj.rotation.y) * Math.min(1, dt * 4); }

    // --- NPC (kosmetyczne, lokalne) ---
    const obstacles = [];
    for (const p of this.players.values()) if (p.st !== 'jailed') obstacles.push({ x: p.x, z: p.z, r: 0.5 });
    for (const v of this.vehicles.values()) obstacles.push({ x: v.x, z: v.z, r: vehicleRadius(v.def) });
    let myCar = null;
    if (this.driving && VEHICLE_BY_ID[this.local.defId]?.kind !== 'heli') myCar = { x: this.local.x, z: this.local.z, r: vehicleRadius(VEHICLE_BY_ID[this.local.defId]), speed: this.local.speed };
    this.npcs.update(dt, this.camera.position, obstacles, myCar);
    if (myCar && myCar.hit && Math.abs(this.local.speed) > 2) { this.local.speed *= 0.35; if (this.local.vx != null) { this.local.vx *= 0.35; this.local.vz *= 0.35; } }

    // --- dźwięk ---
    let sirenVol = 0;
    for (const v of this.vehicles.values()) if (v.sir) sirenVol = Math.max(sirenVol, 1 - dist(v.x, v.z, this.me.x, this.me.z) / 180);
    sfx.setSiren(Math.max(0, sirenVol));
    sfx.setEngine(this.driving ? this.local.speed : 0, !!this.driving);

    // --- HUD ---
    const ctx = this.interactionContext();
    this.hintText = ctx ? ctx.text : '';
    const locked = document.pointerLockElement === this.renderer.domElement;
    $('clickToPlay').classList.toggle('hidden', locked || this.shop.open || this.inv.open);
    this.reloadingUntil = this.reloadingUntil > now ? this.reloadingUntil : 0;
    this.hud.update(dt);
    if (this.snap.me.w[this.snap.me.cur]) this.snap.me.w[this.snap.me.cur][0] = this.localMag;
    void inBase;
  }

  vehicleCollisions(def, now) {
    const L = this.local, r = vehicleRadius(def) * 0.8;
    if (def.kind === 'heli' && L.y - heightAt(this.map, L.x, L.z) > 3) return;
    for (const v of this.vehicles.values()) {
      if (v.id === L.vid || this.alt(v) > 3) continue;
      const rr = r + vehicleRadius(v.def) * 0.8;
      const d = dist(L.x, L.z, v.x, v.z);
      if (d >= rr || d < 1e-3) continue;
      const nx = (L.x - v.x) / d, nz = (L.z - v.z) / d;
      L.x = v.x + nx * rr; L.z = v.z + nz * rr;
      const impact = Math.abs(L.speed);
      if (impact > 4 && (this.ramTimes.get('v' + v.id) || 0) < now - 1) { this.ramTimes.set('v' + v.id, now); this.net.send({ t: 'ram', kind: 'v', id: v.id, impact }); }
      L.speed *= 0.4;
    }
    for (const p of this.players.values()) {
      if (p.team === this.team || p.v || p.st !== 'alive') continue;
      if (dist(L.x, L.z, p.x, p.z) > r + 0.6) continue;
      const impact = Math.abs(L.speed);
      if (impact > 4 && (this.ramTimes.get('p' + p.id) || 0) < now - 1) { this.ramTimes.set('p' + p.id, now); this.net.send({ t: 'ram', kind: 'p', id: p.id, impact }); L.speed *= 0.7; }
    }
  }

  pushOutOfVehicles() {
    for (const v of this.vehicles.values()) {
      if (this.alt(v) > 2) continue;
      const rr = vehicleRadius(v.def) * 0.75 + 0.4;
      const d = dist(this.me.x, this.me.z, v.x, v.z);
      if (d < rr && d > 1e-3) { this.me.x = v.x + ((this.me.x - v.x) / d) * rr; this.me.z = v.z + ((this.me.z - v.z) / d) * rr; }
    }
    const res = resolveCircle(this.map, this.me.x, this.me.z, 0.5, this.me.y + 0.5);
    this.me.x = res.x; this.me.z = res.z;
  }

  updateCamera() {
    const v = this.myVehicle;
    let distC = 5.2, h = 1.65, shoulder = 0.7;
    if (v) { const k = v.def.kind; distC = k === 'heli' ? 20 : k === 'moto' ? 6.5 : v.def.body === 'van' || v.def.body === 'armored' ? 11 : 9; h = k === 'heli' ? 3 : 2; shoulder = 0; }
    const meS = this.snap.me;
    if (meS.st === 'downed') { distC = 9; shoulder = 0; }
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const f = new THREE.Vector3(Math.sin(this.camYaw) * cp, -sp, Math.cos(this.camYaw) * cp);
    const right = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    const target = new THREE.Vector3(this.me.x, this.me.y + h, this.me.z).addScaledVector(right, shoulder);
    // kamera nie wchodzi w ściany: skracamy ramię do pierwszej przeszkody (ściany budynków)
    if (!v || v.def.kind !== 'heli') distC = this.cameraArm(target, f, distC);
    const pos = target.clone().addScaledVector(f, -distC);
    const gy = heightAt(this.map, pos.x, pos.z) + 0.5;
    if (pos.y < gy) pos.y = gy;
    this.camera.position.copy(pos);
    this.camera.lookAt(pos.clone().add(f));
  }

  cameraArm(t, f, len) {
    const ex = t.x - f.x * len, ez = t.z - f.z * len, ey = t.y - f.y * len;
    let best = len;
    for (const c of collidersInBox(this.map, Math.min(t.x, ex) - 0.5, Math.min(t.z, ez) - 0.5, Math.max(t.x, ex) + 0.5, Math.max(t.z, ez) + 0.5)) {
      if (c.tree || c.furn) continue;
      // przecięcie odcinka (t -> t - f*len) z prostopadłościanem kolizji (lekko powiększonym)
      const m = 0.25, mn = [c.minX - m, c.y0, c.minZ - m], mx = [c.maxX + m, c.y0 + c.h, c.maxZ + m];
      const o = [t.x, t.y, t.z], d = [-f.x, -f.y, -f.z];
      let t0 = 0, t1 = len, ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        if (Math.abs(d[k]) < 1e-6) { if (o[k] < mn[k] || o[k] > mx[k]) ok = false; continue; }
        let a = (mn[k] - o[k]) / d[k], b = (mx[k] - o[k]) / d[k]; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) ok = false;
      }
      if (ok && t0 > 0.05 && t0 < best) best = t0;
    }
    return Math.max(0.8, best - 0.15);
  }

  alt(v) { return v.y - heightAt(this.map, v.x, v.z); }

  dispose() {
    this.alive = false;
    this.npcs?.dispose();
    sfx.setSiren(0); sfx.setEngine(0, false);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('click', this.h.click);
    document.removeEventListener('mousemove', this.h.mousemove);
    document.removeEventListener('mousedown', this.h.mousedown);
    document.removeEventListener('mouseup', this.h.mouseup);
    document.removeEventListener('keydown', this.h.keydown);
    document.removeEventListener('keyup', this.h.keyup);
    window.removeEventListener('blur', this.h.blur);
    window.removeEventListener('resize', this.onResize);
    document.exitPointerLock?.();
    this.shop.preview?.stop();
    $('shop').classList.add('hidden'); $('invPanel').classList.add('hidden'); $('bailModal').classList.add('hidden'); $('bigmap').classList.add('hidden'); $('scoreboard').classList.add('hidden');
    this.fx.dispose(); this.renderer.dispose();
    canvas.remove();
  }
}
