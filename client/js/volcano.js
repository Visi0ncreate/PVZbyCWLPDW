// v15: klient misji „Artur do wulkanu”: właściciel wywrotki, Artur (model od Patryka, 2× większy od gracza),
// znaczniki (szopa, parking przy kraterze), okno zlecenia, podpowiedzi [E]/[Y], paka wywrotki i lot Artura do lawy.
import * as THREE from 'three';
import { heightAt } from '/shared/map.js';
import { dist } from '/shared/geom.js';
import { fmtWait } from '/shared/config.js';
import { VEHICLE_BY_ID } from '/shared/vehicles.js';
import { textSprite } from './world.js';
import { buildCharacter, setCharacterWeapon, blobShadow, buildArtur, setTipperPose } from './models.js';
import * as sfx from './audio.js';

const $ = (id) => document.getElementById(id);
const OWNER_R = 3.2, ARTUR_R = 3.6, REAR_R = 3.6, REAR_OFF = 4.6; // jak w server/systems/volcano.js
const H = 3.6; // Artur: 2× wzrost gracza
const BACK = 0.28, DRAG = 0.25; // v41: m od osi modelu do pleców (gdy leży, dotyka ziemi) i wysokość stóp, gdy jest ciągnięty
const fmtM = (v) => '$' + Math.round(v).toLocaleString('pl-PL');

export class VolcanoClient {
  constructor(g) {
    this.g = g; const VM = this.VM = g.map.volcanoMission; if (!VM) return;
    const scene = g.scene, map = g.map;
    // właściciel wywrotki przed garażem
    const o = buildCharacter('civ', { seed: 5150, spec: { sex: 'm', outfit: 'shirt', hair: 'cap', beard: '', glasses: 0, pack: 0 }, look: { Shirt: 0x3b5a7a, Accent: 0xb9693a, Pants: 0x3a3f47 } });
    setCharacterWeapon(o, null); o.add(blobShadow(1, 1));
    o.position.set(VM.owner.x, heightAt(map, VM.owner.x, VM.owner.z), VM.owner.z); o.rotation.y = VM.owner.yaw;
    const t1 = textSprite('Właściciel wywrotki', { size: 34, color: '#fde68a', scale: 0.3 }); t1.position.y = 2.60; o.add(t1);
    if (g.team === 'thieves') { const t2 = textSprite('[E] rozmowa', { size: 26, color: '#fde68a', scale: 0.22 }); t2.position.y = 2.05; o.add(t2); }
    scene.add(o); g.baseNpcs.push({ obj: o, b: { team: 'civ', npc: VM.owner } });
    // Artur: root (pozycja i obrót) → pose (stoi / leży / niesiony) → model
    this.root = new THREE.Group(); this.pose = new THREE.Group(); this.root.add(this.pose);
    this.model = buildArtur(H); this.pose.add(this.model);
    this.shadow = blobShadow(2.2, 1.4); this.root.add(this.shadow);
    this.tag = textSprite('Artur', { size: 34, color: '#e9d5ff', scale: 0.36 }); this.tag.position.y = H + 0.5; this.root.add(this.tag);
    scene.add(this.root);
    this.attached = null; // węzeł paki, do którego jest przyczepiony
    // znaczniki: parking przy kraterze (fioletowy krąg + słup) i słup nad szopą
    const park = VM.park, R = Math.max(park.hw, park.hd);
    const pg = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.8, R, 48), new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.25; pg.add(ring);
    // strzałka „tyłem do krateru”: od środka parkingu w stronę krateru
    const c = VM.crater, ang = Math.atan2(c.x - park.x, c.z - park.z);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(2.2, 5, 3).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.8 }));
    arrow.position.set(Math.sin(ang) * (R - 3), 0.4, Math.cos(ang) * (R - 3)); arrow.rotation.y = ang; arrow.scale.y = 0.15; pg.add(arrow);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 140, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    col.position.y = 70; pg.add(col);
    const tag = textSprite('TYŁEM DO KRATERU · [Y]', { size: 40, color: '#f3e8ff', bg: 'rgba(76,29,149,0.85)', scale: 0.9 }); tag.position.y = 7; pg.add(tag);
    pg.position.set(park.x, park.y, park.z); pg.visible = false; scene.add(pg); this.parkMark = pg; this.parkRing = ring;
    const sb = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 90, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    sb.visible = false; scene.add(sb); this.beacon = sb;
    this.falls = []; // animacje lotu do lawy
  }

  get vc() { return this.g.snap?.vm; }
  get vm() { return this.g.snap?.me?.vm; }
  truck() { const vc = this.vc; return vc && vc.tid != null ? this.g.vehicles.get(vc.tid) : null; }
  rear(v) { return { x: v.x - Math.sin(v.yaw) * REAR_OFF, z: v.z - Math.cos(v.yaw) * REAR_OFF }; }

  // ---------------------------------------------------------------- co klatkę
  update(dt, now) {
    if (!this.VM) return;
    const g = this.g, vc = this.vc;
    // paki wywrotek: płynnie do wartości z serwera
    for (const v of g.vehicles.values()) {
      if (!v.def.tipper) continue;
      const want = v.tp || 0; v.tpVis = v.tpVis ?? want;
      const step = dt / (g.setup.tipSec || 3);
      v.tpVis = Math.abs(want - v.tpVis) <= step ? want : v.tpVis + Math.sign(want - v.tpVis) * step;
      setTipperPose(v.obj, v.tpVis);
    }
    this.placeArtur(vc, now);
    // znaczniki
    const vm = this.vm, ph = vm?.ph;
    this.parkMark.visible = ph === 2 && g.team === 'thieves';
    if (this.parkMark.visible) this.parkRing.material.opacity = 0.55 + 0.35 * Math.sin(now * 4);
    const myV = g.myVehicle, tr = this.truck();
    let bx = null;
    if (ph === 1 && g.team === 'thieves') bx = tr && (!myV || myV.id !== tr.id) && vc.at === 'shed' && dist(g.me.x, g.me.z, tr.x, tr.z) > 25 ? null : this.VM.shed;
    if (ph && vc && (vc.at === 'ground' || (vc.at === 'carried' && vc.pid !== g.myId) || (vc.at === 'bed' && (!myV || !tr || myV.id !== tr.id)))) bx = vc;
    this.beacon.visible = !!bx;
    if (bx) { this.beacon.position.set(bx.x, (bx.y ?? heightAt(g.map, bx.x, bx.z)) + 46, bx.z); this.beacon.material.color.setHex(g.team === 'police' ? 0xef4444 : 0xc084fc); }
    // lot Artura do krateru
    for (const f of this.falls) this.stepFall(f, dt);
    this.falls = this.falls.filter((f) => !f.done);
  }

  placeArtur(vc, now) {
    const g = this.g, r = this.root, p = this.pose;
    const at = vc ? vc.at : 'shed';
    const detach = () => { if (this.attached) { this.attached.remove(r); this.g.scene.add(r); this.attached = null; r.scale.setScalar(1); } };
    r.visible = at !== 'lava' && !this.falls.length;
    this.tag.visible = at !== 'bed';
    this.shadow.visible = at === 'shed' || at === 'ground';
    if (!vc || at === 'shed') {
      detach();
      const s = vc || this.VM.artur;
      { const y = s.y ?? heightAt(g.map, s.x, s.z); r.position.set(s.x, y + g.floorLift(s.x, y, s.z), s.z); } r.rotation.set(0, s.yaw || 0, 0);
      p.rotation.set(0, 0, 0); p.position.set(0, 0, 0);
      this.model.rotation.z = Math.sin(now * 1.3) * 0.015; // lekko się kołysze
      this.tag.position.set(0, H + 0.5, 0);
      return;
    }
    if (at === 'ground') { // leży na plecach
      detach();
      { const y = heightAt(g.map, vc.x, vc.z); r.position.set(vc.x, y + g.floorLift(vc.x, y, vc.z), vc.z); } r.rotation.set(0, vc.yaw, 0);
      p.rotation.set(-Math.PI / 2, 0, 0); p.position.set(0, BACK, 1.8);
      this.tag.position.set(0, 1.9, 0);
      return;
    }
    if (at === 'carried') { // ciągnięty za niosącym (twarzą do ziemi, głowa przy rękach) – nie zasłania widoku
      detach();
      const q = g.players.get(vc.pid), src = vc.pid === g.myId ? g.me : q;
      r.visible = r.visible && !!src && !(q && q.v);
      if (!src) return;
      r.position.set(src.x, src.y + g.floorLift(src.x, src.y, src.z), src.z); r.rotation.set(0, src.yaw ?? vc.yaw, 0);
      const a = Math.PI / 2 - 0.28; p.rotation.set(a, 0, 0); p.position.set(0, DRAG, -0.55 - H * Math.sin(a));
      this.model.rotation.z = Math.sin(now * 9) * 0.03 * Math.min(1, Math.abs(src.speed || q?.s || 0)); // podskakuje na nierównościach
      this.tag.position.set(0, 2.2, -2.2);
      return;
    }
    if (at === 'bed') { // na pace wywrotki (przechyla się razem z nią)
      const tr = this.truck(), bed = tr?.obj.userData.tipper?.Bed;
      if (!bed) { detach(); r.position.set(vc.x, vc.y, vc.z); r.rotation.set(0, vc.yaw, 0); p.rotation.set(-Math.PI / 2, 0, 0); p.position.set(0, BACK, 1.8); return; }
      if (this.attached !== bed) { detach(); bed.add(r); this.attached = bed; }
      r.position.set(0, 0, 0); r.rotation.set(0, 0, 0);
      p.rotation.set(-Math.PI / 2, 0, 0); p.position.set(0, 0.24 + BACK, 4.25); // nogi przy przedniej ścianie, głowa przy klapie
    }
  }

  // efekt z serwera: Artur zsuwa się z paki i leci łukiem do lawy
  onFx(m) {
    if (m.k === 'tip') { const d = dist(this.g.me.x, this.g.me.z, m.x, m.z); sfx.playDoor?.(); void d; return true; }
    if (m.k !== 'artur') return false;
    const obj = buildArtur(H), wrap = new THREE.Group(); wrap.add(obj); obj.position.y = -H / 2;
    wrap.position.set(m.x0, m.y0, m.z0); wrap.rotation.set(-Math.PI / 2, m.yaw || 0, 0, 'YXZ'); this.g.scene.add(wrap); // zsuwa się na plecach, głową naprzód
    const d = Math.hypot(m.x1 - m.x0, m.z1 - m.z0), T = Math.max(1.6, Math.min(3.2, d / 9));
    const rim = this.VM.crater.rimY;
    this.falls.push({ m, wrap, t: 0, T, peak: Math.max(m.y0, rim) + 4, spin: new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.5, 2.6) });
    return true;
  }
  stepFall(f, dt) {
    const { m, wrap } = f; f.t += dt;
    const u = Math.min(1, f.t / f.T);
    const x = m.x0 + (m.x1 - m.x0) * u, z = m.z0 + (m.z1 - m.z0) * u;
    // parabola przez „szczyt” nad krawędzią krateru
    const a = m.y0, b = m.y1, pk = f.peak;
    const y = (1 - u) * (1 - u) * a + 2 * u * (1 - u) * (2 * pk - (a + b) / 2) + u * u * b;
    wrap.position.set(x, y, z);
    wrap.rotation.x += f.spin.z * dt; wrap.rotation.y += f.spin.y * dt; wrap.rotation.z += f.spin.x * dt;
    if (u >= 1 && !f.done) {
      f.done = true; this.g.scene.remove(wrap);
      const E = this.g.effects, d = dist(this.g.me.x, this.g.me.z, x, z);
      for (let k = 0; k < 40; k++) E.fire(x + (Math.random() - 0.5) * 6, b + 0.5 + Math.random() * 3, z + (Math.random() - 0.5) * 6, 3);
      E.sparks(x, b + 1, z, 60, 18);
      for (let k = 0; k < 14; k++) E.smoke(x, b + 4, z, { dark: 0.15, size: 8, life: 5, rise: 6, spread: 6, a: 0.6 });
      sfx.playExplosion(Math.max(0, 1 - d / 500) * 0.7);
      this.g.shake = Math.max(this.g.shake || 0, Math.max(0, 1 - d / 120) * 0.8);
    }
  }

  // ---------------------------------------------------------------- [E] / [Y]
  // pieszo – zwraca kontekst akcji albo null
  context() {
    const g = this.g, vc = this.vc, VM = this.VM; if (!VM || !vc) return null;
    const me = g.me, d = (q) => dist(me.x, me.z, q.x, q.z);
    const thief = g.team === 'thieves';
    if (d(VM.owner) < OWNER_R) {
      if (!thief) return { text: 'Właściciel wywrotki: „Panie władzo, ja tu tylko żwir wożę”.' };
      return { text: '[E] Właściciel wywrotki – zlecenie: Artur do wulkanu', action: () => this.open() };
    }
    const tr = this.truck();
    const atRear = tr && d(this.rear(tr)) < REAR_R && Math.abs(tr.s || 0) < 1.5;
    if (vc.at === 'carried' && vc.pid === g.myId) {
      if (atRear) return (tr.tp || 0) > 0.08 ? { text: 'Opuść najpierw pakę [Y] (kierowca)' } : { text: '[E] Połóż Artura na pace', action: () => g.net.send({ t: 'volcano', a: 'load' }) };
      return null;
    }
    if (vc.at === 'bed' && atRear && vc.st === 1) return thief ? { text: '[E] Zdejmij Artura z paki', action: () => g.net.send({ t: 'volcano', a: 'take' }) } : { text: '[E] Uwolnij Artura z paki', action: () => g.net.send({ t: 'volcano', a: 'take' }) };
    if ((vc.at === 'shed' || vc.at === 'ground') && d(vc) < ARTUR_R) {
      if (!thief) return vc.at === 'ground' && vc.st === 1 ? { text: '[E] Pomóż Arturowi – odprowadź go do domu', action: () => g.net.send({ t: 'volcano', a: 'take' }) } : { text: 'Artur: „Dzień dobry panie władzo!”' };
      if (vc.st !== 1) return { text: vc.st === 2 ? 'Tu już nikogo nie ma…' : 'Artur: „Czego? Najpierw pogadaj z właścicielem wywrotki w Zielonych Polach”.' };
      return { text: '[E] Zagadaj do Artura – weź go do ekwipunku', action: () => g.net.send({ t: 'volcano', a: 'take' }) };
    }
    return null;
  }
  // w pojeździe – dopisek do podpowiedzi
  vehicleHint(v) { return v && v.def.tipper && v.drv === this.g.myId ? ` · [Y] ${(v.tp || 0) > 0.5 ? 'opuść' : 'podnieś'} pakę` : ''; }
  onKeyY() {
    const v = this.g.myVehicle;
    if (v && v.def.tipper && v.drv === this.g.myId) { this.g.net.send({ t: 'tip' }); return true; }
    return false;
  }

  // ---------------------------------------------------------------- okno zlecenia
  open() {
    const g = this.g; document.exitPointerLock?.(); g.mouseDown = false; g.modalKind = 'volcano';
    this.render();
    $('missionModal').classList.remove('hidden');
  }
  render() {
    const g = this.g, vc = this.vc || {}, vm = this.vm || {}, S = g.setup, VM = this.VM;
    $('missionModal').querySelector('h2').textContent = 'Artur do wulkanu';
    let status, can = false;
    if (vc.st === 2) status = `Artur w wulkanie, zniżka działa do końca rundy. Następne zlecenie za ${fmtWait(vm.cd)}.`;
    else if (vc.st === 1) status = vm.by === g.myId ? 'Wywrotka jest twoja – stoi w garażu za właścicielem.' : 'Ktoś z twojej drużyny już prowadzi to zlecenie.';
    else if (vm.cd > 0) status = `Właściciel szuka kluczyków – wróć za ${fmtWait(vm.cd)}.`;
    else { status = 'Wywrotka czeka. Bierzesz?'; can = true; }
    const km = ((VM.a.length + VM.b.length) / 1000).toFixed(1);
    $('missionBody').innerHTML = `<p class="mission-quote">„Artur ze Spokojnej Farmy znowu mi zalazł za skórę. Weź moją wywrotkę, zgarnij go spod szopy, połóż na pace i zawieź w Gorące Szczyty, nad sam krater. Stań tyłem do wulkanu i podnieś pakę – resztę załatwi grawitacja.”</p>
      <ul class="mission-list"><li>Wywrotka: maks. 85 km/h, ciężka · <b>[Y]</b> podnosi i opuszcza pakę (tylko na postoju)</li>
      <li>Trasa: Zielone Pola → szopa na Spokojnej Farmie → droga w Gorące Szczyty (ok. ${km} km, fioletowa linia na mapie [M])</li>
      <li>Artur jest 2× większy od ciebie – [E] przy nim bierze go do ekwipunku, [E] przy tylnej klapie kładzie na pakę</li>
      <li>Gdy tylko zabierzesz Artura, sąsiad dzwoni na policję – zobaczą trasę do wulkanu</li>
      <li>Nagroda: <b>${fmtM(S.volcanoReward ?? 25000)}</b> dla szefa misji i <b>−${Math.round((S.volcanoDiscount ?? 0.2) * 100)}%</b> na wszystkie zakupy drużyny do końca rundy</li></ul>
      <p class="mission-status ${can ? 'ok' : ''}">${status}</p>`;
    const btn = $('missionAccept'); btn.disabled = !can;
    btn.onclick = () => { g.net.send({ t: 'volcano', a: 'accept' }); g.closeMission(); };
  }
}
