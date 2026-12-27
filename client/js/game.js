// Klient rundy: render Three.js, sterowanie, przewidywanie ruchu, interpolacja innych graczy,
// strzelanie (wysyłane na serwer), efekty, HUD. Serwer ma ostatnie słowo we wszystkim.
import { actionsOf, isHeld, mouseKey } from './keys.js';
import { tr } from './tr.js';
import * as THREE from 'three';
import { PostFX } from './postfx.js';
import { VIEW } from './lod.js';
import { QUALITY, QUALITY_PL, getQuality, getQualityMode, setQualityMode, setAutoLevel, presetFor, gfxFlags, PerfMeter, groundLast, cullShadowCasters } from './perf.js';
import { ServerClock, Track, INTERP_DELAY } from './interp.js';
import { settings } from './settings.js';
import { openSettings, settingsOpen, setQualityHook } from './settingsUI.js';
import { FirstPerson, PITCH, seesFirst } from './firstPerson.js';
import { setMusicMood } from './music.js';
import { generateMap, resolveCircle, inBase, heightAt, groundAt, terrainAt, collidersInBox, baseAt, isOnRoad, basesOf, deckAt, baseDoorNear } from '/shared/map.js';
import { waveHeight, hullOnWave } from '/shared/waves.js';
import { SEA_TIME } from './water.js';
import { MoodLights } from './moodLight.js';
import { GloomLife } from './gloomLife.js';
import { stepFoot, stepVehicle, knock, PLANE_CRASH, HARD_LANDING, GLIDERS, isSwimming } from '/shared/physics.js';
import { roadLift } from '/shared/surface.js';
import { VEHICLE_BY_ID, vehicleRadius, vehicleSize, isAir, MISSION_BOAT, MISSION_PLANE, canWindowShoot, windowSeat, windowPos, windowAimOk, showsSeats, seatPos, seatHit, PANE, underCar } from '/shared/vehicles.js';
import { Nitro, setFlames } from './nitro.js';
import { tunedDef, unpackTune, tuneKey } from '/shared/tuning.js';
import { WEAPON_BY_ID } from '/shared/weapons.js';
import { ITEM_BY_ID, HOTBAR } from '/shared/items.js';
import { rayCollider, toBox, raySphere, rayCapsuleY, dist, wrapAngle, sameFloor } from '/shared/geom.js';
import { CONFIG, CREWS, fmtWait } from '/shared/config.js';
import { setTrafficTime } from './roadside.js';
import { slowK, brakeK } from '/shared/slowmo.js';
import { Breakables } from './breakables.js';
import { roadsideTouching } from '/shared/roadside.js';
import { smashOf } from '/shared/smash.js';
import { bodyOf, hitBodies, keepOut, NPC_CAR_GAP, slideStep } from '/shared/collide.js';
import { buildWorld, textSprite, SWAY_TIME } from './world.js';
import { nickSprite } from './signs.js';
import { SKY_TIME, HORIZON, makeEnvironment } from './sky.js';
import { Rain, RAIN } from './rain.js';
import { DAY, nightAt, setDaytime } from './daytime.js';
import { rainAt } from '/shared/weather.js';
import { GARAGE_R } from '/shared/bases.js';
import { cellarRay, inCellar } from '/shared/rotex.js';
import { attachAt, holdsLadder } from '/shared/ladders.js';
import { setMaterialDetail } from './materials.js';
import { buildCharacter, setCharacterWeapon, animateCharacter, buildVehicle, buildWeapon, animateVehicle, blobShadow, HUMAN_SIT_PELVIS, setGlass, setDoor, vehicleDetail, personDetail } from './models.js';
import { seatCharacter, startBoarding, boardingPose, startAlighting, alightingPose, mountPose, OUT, resetScale, seatLow } from './boarding.js';
import { DoorRun } from './doorRun.js';
import { armLimits, shoulderRoom, snapToTexels, stepCut } from './cameraArm.js';
import { BAIL_MIN, bailDamage, bailFade } from '/shared/bail.js';
import { buildParaglider, buildHangGlider, GLIDER_PIVOT } from './gliders.js';
import { Npcs, stolenDef, taxiSign } from './npc.js';
import { atFront, JACK_HITS, JACK_SPEED, JACK_WEAPONS } from '/shared/carjack.js';
import { Effects } from './fx.js';
import { civMass, PED, rayPed } from '/shared/npcsim.js';
import { Hud } from './hud.js';
import { Shop } from './shop.js';
import { Inventory } from './inventory.js';
import * as sfx from './audio.js';
import { VolcanoClient } from './volcano.js';
import { CctvClient } from './cctv.js';
import { FLASH_OFF } from './speedcam.js';
import { LysyClient } from './lysy.js';
import { JewelerClient } from './jeweler.js';
import { Interiors, FLOOR_Y } from './interiors.js';
import { crouchHead } from '/shared/hitzones.js';
import { stepStamina, STAMINA, ROLL_SEC } from '/shared/stamina.js';
import { DrawnGround, easeLift } from './drawnGround.js';
import { SalonCars } from './salon.js';
import { ParkedCars } from './parking.js';
import { Wrecks } from './wreck.js';
import { RotexClient } from './rotex.js';
import { KombajnClient } from './kombajn.js';
import { Laptop } from './laptop.js'; // v74
import { Tablet } from './tablet.js'; // v92
import { inRect } from '/shared/dispatch.js';

const SEND_HZ = 20;
const $ = (id) => document.getElementById(id);
// wektory pomocnicze (bez tworzenia nowych obiektów w każdej klatce)
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _a = new THREE.Vector3(), _s = { x: 0, y: 0, z: 0, yaw: 0 };
const _s3 = new THREE.Vector3(), _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(); // v27: wychylenie przez okno
const TRACERS = 24;
const DELTA_TOP = ['gi', 'cd', 'h', 'bo', 'vm', 'jw', 'rb', 'kb', 'bk'], DELTA_ME = ['garage', 'tune', 'own', 'inv', 'eb', 'ms', 'vm', 'bail', 'disc', 'mb', 'sq', 'dp']; // jak w server/game.js
// Animacja postaci i pojazdów rzadziej z daleka: [odległość, odstęp między aktualizacjami w s]
const ANIM_LOD = [[30, 0], [70, 1 / 30], [120, 1 / 15], [Infinity, 1 / 8]];
const animStep = (d) => { for (const [r, s] of ANIM_LOD) if (d < r) return s; return 1 / 8; };

// klawisze, które przeglądarka bierze dla siebie (szukanie, menu, przewijanie) – przypisane do gry nie robią tam nic
const BROWSER_KEYS = /^(F\d+|Slash|Quote|Backspace|Alt\w+|Arrow\w+|Page\w+|Home|End)$/;
export class GameClient {
  constructor(net, setup, myId) {
    this.net = net; this.setup = setup; this.myId = myId;
    this.me0 = setup.players.find((p) => p.id === myId);
    this.team = this.me0.team;
    this.names = new Map(setup.players.map((p) => [p.id, p.name]));
    this.crew = this.me0.crew ?? null; this.crewOf = new Map(setup.players.map((p) => [p.id, p.crew ?? null])); // v48: tryb z ekipami
    this.map = generateMap();
    this.players = new Map(); this.vehicles = new Map();
    this.me = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
    this.local = null;         // stan pojazdu, którym kieruję
    this.seq = 0;
    this.snap = null;
    // kamera startowa: patrzymy w stronę bramy własnej bazy (poprawiane po pierwszym snapshocie dla kryjówki złodzieja)
    this.ownBase = this.crew != null ? this.map.thiefBases[CREWS[this.crew].base] : null; // v48: jedyna baza mojej ekipy
    this.camYaw = (this.ownBase || this.map.bases[this.team]).facing; this.camPitch = 0.25; this.camInit = false; this.fp = new FirstPerson();
    this.groundObjs = new Map();
    this.keys = new Set(); this.mouseDown = false;
    this.lastSend = 0; this.lastShotT = -9; this.reloadingUntil = 0; this.localMag = null;
    this.heistByTarget = new Map(); this.cooldowns = {};
    this.tracers = []; this.beacons = []; this.hintText = '';
    this.lastMouseMove = 0; this.lastCrash = 0; this.ramTimes = new Map();
    this.shopSig = '';
    this.alive = true;
    this.clock = new ServerClock();
    this.lag = 0; this.endAt = null; // v66: o ile ms zegar świata gry jest za prawdziwym (zwolnione tempo) i kiedy koniec gry
    this.initRender();
    this.hud = new Hud(this);
    this.shop = new Shop(this);
    this.inv = new Inventory(this);
    this.inv.sendSavedLayout();
    this.laptop = this.team === 'police' ? new Tablet(this) : new Laptop(this); // v74; v92: policja ma pod tym samym klawiszem tablet
    this.bindInput();
    this.lastFrame = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // v66: czas świata gry (s). Biegnie jak zwykły zegar, a pod koniec gry coraz wolniej – razem z nim wszystkie animacje.
  gameSec() { return (performance.now() - this.lag) / 1000; }
  // sekundy do końca gry albo null, gdy koniec jeszcze daleko
  endLeft(nowMs = performance.now()) { return this.endAt == null ? null : Math.max(0, (this.endAt - nowMs) / 1000); }

  get myVehicle() { const p = this.players.get(this.myId); return p && p.v ? this.vehicles.get(p.v) : null; }
  // v48: swój = ta sama drużyna, a w trybie z ekipami ta sama ekipa
  same(p) { return !!p && p.team === this.team && (this.crew == null || p.crew === this.crew); }
  isOwnBase(b) { return this.ownBase ? b === this.ownBase : b.team === this.team; }
  foreignBases() { return this.ownBase ? this.map.allBases.filter((b) => b !== this.ownBase) : basesOf(this.map, this.team === 'police' ? 'thieves' : 'police'); }
  // Swój pojazd: liczy się kierowca (skradzione auta), a bez niego właściciel; auto z misji należy do ekipy, która ją robi.
  ownVehicle(v) {
    const d = v.drv || v.own; if (!d) return v.def.team === this.team;
    return this.crew == null ? (this.players.get(v.drv)?.team || v.def.team) === this.team : this.crewOf.get(d) === this.crew;
  }
  // v48: czy zlecenie robi teraz inna ekipa
  rival(key) { return (this.snap?.me?.mb?.[key] ?? -1) >= 0; }
  jobCtx(key, ctx) {
    if (ctx?.free) return ctx; // nie należy do zlecenia (sprzedaż rzeczy z ekwipunku)
    const c = ctx?.action ? this.snap?.me?.mb?.[key] : null; if (c == null) return this.laptop.block(key, ctx);
    return { text: c < 0 ? `Twoja ekipa niedawno zrobiła to zlecenie – następne za ${fmtWait(-c)}` : `To zlecenie robi teraz ekipa ${CREWS[c].name} – poczekaj albo im przeszkodź` };
  }
  get driving() { const v = this.myVehicle; return !!(v && v.drv === this.myId && this.local); }

  // ---------------------------------------------------------------- render
  initRender() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio <= 1, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // maks. 1,5 (dokładnie wg presetu w PostFX.apply)
    r.info.autoReset = false; // licznik draw calli liczy całą klatkę (cienie + efekty + scena)
    r.setSize(window.innerWidth, window.innerHeight);
    // neutralne mapowanie tonów – płaskie kolory low-poly zostają nasycone (ACES je szarzył)
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setOpaqueSort(groundLast);
    $('view').innerHTML = ''; $('view').appendChild(r.domElement);
    const scene = this.scene = new THREE.Scene();
    setDaytime(0.5); // mapa odbić powstaje raz, z nieba o zmierzchu; o porze dnia decyduje potem jej siła
    scene.background = new THREE.Color(HORIZON);
    scene.fog = new THREE.Fog(HORIZON, 420, 1500);
    // v83: zmierzch – zimne światło nieba i blade, rozproszone światło z góry z miękkimi cieniami. Ciepło dają latarnie i okna (moodLight.js).
    scene.add(this.hemi = new THREE.HemisphereLight(0x9fb3c4, 0x5a5348, DAY.hemi));
    this.envRT = makeEnvironment(r); scene.environment = this.envRT.texture; scene.environmentIntensity = DAY.env; // odbicia nieba na szybach, lakierze i metalu
    const sun = this.sun = new THREE.DirectionalLight(0xc3cbd6, DAY.sunK);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 1200 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
    sun.shadow.intensity = 0.7; sun.shadow.radius = 2.5; // pod chmurami cień jest słaby i rozmyty
    scene.add(sun, sun.target);
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 2600);
    cullShadowCasters(sun, this.camera);
    const w = buildWorld(this.map, this.team);
    scene.add(w.root); this.world = w;
    this.npcs = new Npcs(scene, this.map); this.npcs.vehicles = this.vehicles;
    this.npcs.onDoor = (v) => { const d = dist(v.x, v.z, this.me.x, this.me.z); if (d < 40) sfx.playDoor(1 - d / 40, v); };
    this.breakables = new Breakables(scene, w.root, this.map); this.breakables.onFall = (q) => this.signFx(q); this._signs = [];
    const fence0 = smashOf(this.map).fence0; this.jets = []; // v66: hydranty, z których tryska woda
    this.map.panelDown = (k) => this.breakables.isDown(fence0 + k);
    this.map.onSmash = (q, dir, v) => this.smashed(q, dir, v); // woła fizyka mojego auta (shared/smash.js)
    this.map.signDown = (n) => this.breakables.isDown(n); // v50: przez leżący znak się przechodzi
    this.effects = new Effects(scene, this.map);
    this.mood = new MoodLights(scene, this.map, r, w.root.userData.shopFronts); this.breakables.onLamp = (i, on) => this.mood.lamp(i, on); this.moodCars = []; // v83
    this.life = new GloomLife(scene, this.map, this.mood.lamps); // kruki i niesione wiatrem liście
    this.rain = new Rain(scene); this.rainNow = { k: 0, left: 0 }; RAIN.value = 0;
    this.npcs.onPedDown = (p) => { const d = dist(p.x, p.z, this.me.x, this.me.z); if (d < 80) { sfx.playThud(1 - d / 80); this.effects.dust(p.x, p.y, p.z, { n: 4, size: 1, col: 0xb8b0a0 }); } };
    this.shake = 0; this.npcHitT = new Map();
    this.buildBaseNpcs();
    this.interiors = new Interiors(this); // v35: wnętrza sklepów i baz, widoczne z bliska
    this.nitro = new Nitro();
    this.volcano = new VolcanoClient(this);
    this.lysy = new LysyClient(this);
    this.jeweler = new JewelerClient(this); // v20: napad na jubilera w Wieży Wschodniej
    this.kombajn = new KombajnClient(this); // v44: skok na domek (Kombajn, rynek w Szerzynach)
    this.doorRun = new DoorRun(this); // v68: bieg do drzwi auta
    this.rotex = new RotexClient(this); // v29: dostawa z Rotexu (piwnica, palety, ochroniarz)
    this.cctv = new CctvClient(this); // v45: monitoring miejski w komendzie
    this.ground = this.npcs.ground = new DrawnGround(this.map, scene); // v62: stopy na narysowanej nawierzchni
    for (const { obj: { position: q } } of this.baseNpcs) if (Math.abs(q.y - heightAt(this.map, q.x, q.z)) < 0.03) q.y += this.floorLift(q.x, q.y, q.z);
    this.camFlash = new Map();
    this.tracerMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 });
    // pula smug pocisków (jedna geometria na smugę, pozycje nadpisywane)
    this.tracerPool = Array.from({ length: TRACERS }, () => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage));
      const l = new THREE.Line(g, this.tracerMat); l.visible = false; l.frustumCulled = false; scene.add(l); return { line: l, until: 0 };
    });
    this.tracerK = 0;
    this.beaconGeo = new THREE.CylinderGeometry(2.5, 2.5, 160, 8, 1, true);
    this.fx = new PostFX(r, scene, this.camera, sun);
    this.perf = new PerfMeter(r);
    this.applyQuality(getQuality());
    this.onResize = () => { this.fx.resize(); this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix(); this.effects.resize(window.innerHeight * this.renderer.getPixelRatio(), this.camera.fov); this.mood.resize(window.innerHeight * this.renderer.getPixelRatio(), this.camera.fov); };
    window.addEventListener('resize', this.onResize);
  }

  // Preset grafiki: rozdzielczość, cienie, efekty obrazu, zasięg widzenia (mgła), gęstość cząsteczek, zasięg NPC.
  applyQuality(q) {
    const P = presetFor(q), F = gfxFlags();
    this.quality = q;
    this.fx.apply(q); Object.assign(VIEW, { car: P.carLod, ped: P.pedLod });
    this.fogBase = [P.fogNear, P.fogFar]; this.applyWeather();
    this.world.culler.setPreset(P);
    setMaterialDetail(this.scene, P.detail);
    this.npcs.setRange(P.pedDist, P.carDist);
    this.effects.density = F.particles ? P.particles : 0;
    this.effects.resize(window.innerHeight * this.renderer.getPixelRatio(), this.camera.fov); this.mood.resize(window.innerHeight * this.renderer.getPixelRatio(), this.camera.fov);
  }
  // v36: deszcz wg czasu rundy – szare niebo, mgła bliżej, słabsze słońce (krople i plusk: updateRain)
  // v85: i pora dnia (daytime.js), też z czasu rundy; w połowie meczu ze zmianą stron dzień zaczyna się od nowa, tak samo dla obu drużyn
  daySec() { return this.snap ? this.setup.roundDurationSec - this.snap.tl : 0; }
  applyWeather() {
    const k = RAIN.value = this.rainNow.k, D = setDaytime(nightAt(this.daySec()), k), [near, far] = this.fogBase;
    this.scene.fog.near = near * (1 - 0.65 * k); this.scene.fog.far = far * (1 - 0.3 * k);
    this.scene.fog.color.lerpColors(D.fog, D.fogRain, k); this.scene.background.copy(this.scene.fog.color);
    this.sun.intensity = D.sunK * (1 - 0.6 * k); this.scene.environmentIntensity = D.env * (1 - 0.35 * k);
    this.sun.color.copy(D.sun); this.hemi.color.copy(D.hemiSky); this.hemi.groundColor.copy(D.hemiGround);
  }
  // v83: reflektory, tylne światła i koguty aut graczy i NPC; kruki i liście
  updateMood(dt, now) {
    const L = this.moodCars, c = this.camera.position; L.length = 0;
    for (const v of this.vehicles.values()) if ((v.def.kind === 'car' || v.def.kind === 'moto') && !v.fl) L.push({ obj: v.obj, def: v.def, on: !!v.drv, siren: !!v.sir, mine: v === this.myVehicle, braking: false });
    for (const n of this.npcs.cars.values()) if (n.obj.visible) L.push({ obj: n.obj, def: n.def, on: true, siren: false, mine: false, braking: Math.abs(n.speed) < 1 });
    this.mood.update(c, now, L); this.mood.daylight();
    this.life.update(dt, now, c, this.me, this.effects.density, !!this.roomAt(c.x, c.y, c.z));
  }
  updateRain(dt) {
    const S = this.setup, me = this.cctv.eye;
    this.rainNow = rainAt(S.roundDurationSec - this.snap.tl, S.rainEverySec, S.rainDurationSec);
    const k = this.rainNow.k, c = this.camera.position;
    this.applyWeather();
    const roof = !!this.roomAt(me.x, me.y, me.z) || !!this.roomAt(c.x, c.y, c.z) || me.y < heightAt(this.map, me.x, me.z) - 2; // pod dachem / w piwnicy
    const V = this.myVehicle, sp = V ? V.s || 0 : 0;
    this.rain.update(k, dt, c, V ? Math.sin(V.yaw) * sp : 0, V ? Math.cos(V.yaw) * sp : 0, this.effects.density, roof);
    sfx.setRain(k, roof || this.cctv.on, this.rainNow.left);
    if (k > 0 && !roof) { // rozpryski kropel na ziemi wokół gracza
      this.splashT = Math.min(6, (this.splashT || 0) + dt * 110 * k);
      for (; this.splashT >= 1; this.splashT--) {
        const a = Math.random() * 6.283, r = 1.5 + Math.random() * 14, x = me.x + Math.sin(a) * r, z = me.z + Math.cos(a) * r;
        this.effects.splash(x, Math.max(0, heightAt(this.map, x, z)), z);
      }
    }
  }
  // Ustawienia → Obraz: zmiana poziomu albo przełącznika (efekty, cząsteczki, FPS)
  onGfxChange(q) {
    if (q === 'fps') { this.perf.toggle(gfxFlags().fps); return; }
    this.applyQuality(q && q !== 'auto' ? q : getQuality());
  }

  // NPC w bazach: kwatermistrz w komendzie, magazynier w kominiarce w każdej z 3 kryjówek (wydają kupioną broń).
  // v13: sprzedawcy w miastach – rusznikarz (Skołyszyn) i sprzedawca aut (Jasło) + auta wystawowe.
  buildBaseNpcs() {
    this.baseNpcs = [];
    for (const b of this.map.allBases) {
      const police = b.team === 'police';
      const obj = buildCharacter((this.crew != null && CREWS.find((c, i) => c.base === b.index && i < this.setup.crews && !police)?.model) || b.team, { seed: 4242 + b.index * 17, balaclava: !police });
      setCharacterWeapon(obj, police ? 'cuffs' : null);
      obj.add(blobShadow(1, 1));
      obj.position.set(b.npc.x, b.y + FLOOR_Y, b.npc.z);
      obj.rotation.y = b.npc.yaw;
      const own = this.isOwnBase(b);
      const tag = textSprite(police ? 'Kwatermistrz' : 'Magazynier', { size: 34, color: police ? '#cfd9e7' : '#efd0d0', scale: 0.36 });
      tag.position.y = 2.60; obj.add(tag);
      if (own) { const t2 = textSprite('[E] rozmowa', { size: 26, color: '#f1e7bd', scale: 0.26 }); t2.position.y = 2.05; obj.add(t2); }
      this.scene.add(obj);
      this.baseNpcs.push({ obj, b });
    }
    for (const s of Object.values(this.map.cityShops || {})) {
      const gun = s.key === 'weapons';
      const obj = buildCharacter('civ', gun ? { seed: 31337, spec: { sex: 'm', outfit: 'shirt', hair: 'cap', beard: 'full', glasses: 0, pack: 0 }, look: { Shirt: 0x6b2f2a, Accent: 0x3c4a35, Pants: 0x3a3f47 } } : { seed: 777, spec: { sex: 'm', outfit: 'suit', hair: 'side', beard: '', glasses: 0 }, look: { Shirt: 0x2b3650, Accent: 0xb23a34 } });
      setCharacterWeapon(obj, null);
      obj.add(blobShadow(1, 1));
      obj.position.set(s.npc.x, s.y + FLOOR_Y, s.npc.z); obj.rotation.y = s.npc.yaw;
      const tag = textSprite(gun ? 'Rusznikarz' : 'Sprzedawca aut', { size: 34, color: '#f1e7bd', scale: 0.3 }); tag.position.y = 2.60; obj.add(tag);
      const t2 = textSprite('[E] sklep', { size: 26, color: '#f1e7bd', scale: 0.22 }); t2.position.y = 2.05; obj.add(t2);
      this.scene.add(obj);
      this.baseNpcs.push({ obj, b: { team: 'civ', npc: s.npc } });
    }
    this.salonCars = new SalonCars(this); // v50
    this.parkedCars = new ParkedCars(this); // v66
    this.wrecks = new Wrecks(this); // v64
    // v11/v19: Ślusarz w porcie – zleceniodawca misji „Robota dla Ślusarza”
    const M = this.map.mission;
    if (M) {
      const obj = buildCharacter('civ', { seed: 90210, spec: { sex: 'm', outfit: 'jacket', hair: 'beanie', beard: 'full', glasses: 0, pack: 0 }, look: { Shirt: 0xc99a2e, Accent: 0x2b3f5c, Pants: 0x2a3950, Hair: 0x8f8d88 } });
      setCharacterWeapon(obj, null);
      obj.add(blobShadow(1, 1));
      obj.position.set(M.npc.x, heightAt(this.map, M.npc.x, M.npc.z), M.npc.z); obj.rotation.y = M.npc.yaw;
      const tag = textSprite('Rybak', { size: 34, color: '#f1e7bd', scale: 0.26 }); tag.position.y = 2.55; obj.add(tag);
      if (this.team === 'thieves') { const t2 = textSprite('[E] zlecenie', { size: 26, color: '#f1e7bd', scale: 0.2 }); t2.position.y = 2.02; obj.add(t2); }
      this.scene.add(obj);
      this.baseNpcs.push({ obj, b: { team: 'civ', npc: M.npc } });
      this.buildMissionMarkers();
    }
  }

  // Znaczniki misji w świecie: punkt oddania busa przy latarni (krąg + słup światła) i słup nad busem.
  buildMissionMarkers() {
    const M = this.map.mission, d = M.drop;
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(d.r - 0.5, d.r, 40), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.25; g.add(ring);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(d.r - 0.5, 40), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.18, depthWrite: false }));
    fill.rotation.x = -Math.PI / 2; fill.position.y = 0.22; g.add(fill);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 120, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    col.position.y = 60; g.add(col);
    const tag = textSprite('{paczka} ODDAJ BUS TUTAJ', { size: 40, color: '#d3eedc', bg: 'rgba(47,72,63,0.85)', scale: 0.9 }); tag.position.y = 6; g.add(tag);
    g.position.set(d.x, heightAt(this.map, d.x, d.z), d.z); g.visible = false;
    this.scene.add(g); this.missionDrop = g;
    const vb = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 90, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    vb.visible = false; this.scene.add(vb); this.missionVanBeacon = vb;
    // v19: lądowiska na dachach wieżowców (zielony słup + napis), stojące łódź i samolot, gdy nie ma misji
    this.towerMarks = (M.towers || []).filter((t) => t.i === (M.target ?? 0)).map((t) => {
      const tg = new THREE.Group();
      const c2 = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 160, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      c2.position.y = 80; tg.add(c2);
      const lb = textSprite(`PRZELEĆ NAD DACHEM · ${t.name} ${t.h} m`, { size: 40, color: '#d3eedc', bg: 'rgba(47,72,63,0.85)', scale: 1.6 }); lb.position.y = 14; tg.add(lb);
      tg.position.set(t.x, t.y, t.z); tg.visible = false; this.scene.add(tg); return tg;
    });
    const deco = (def, pos, y) => { const o = buildVehicle(def); o.position.set(pos.x, y, pos.z); o.rotation.y = pos.yaw; if (o.userData.padlock) o.userData.padlock.visible = true; this.scene.add(o); return o; };
    this.idleBoat = M.boat ? deco(MISSION_BOAT, M.boat, 0) : null;
    this.idlePlane = M.plane ? deco(MISSION_PLANE, M.plane, M.plane.y) : null;
  }

  updateMissionMarkers(now) {
    const ms = this.snap?.me?.ms; if (!this.missionDrop) return;
    const active = !!(ms && ms.st);
    const myV = this.myVehicle;
    const inVan = !!(myV && ms && myV.id === ms.vid);
    this.missionDrop.visible = active && this.team === 'thieves';
    if (this.missionDrop.visible) this.missionDrop.children[0].material.opacity = 0.55 + 0.35 * Math.sin(now * 4);
    const van = active && ms.vid ? this.vehicles.get(ms.vid) : null;
    this.missionVanBeacon.visible = !!van && !inVan && (this.team === 'thieves' || ms.al);
    if (this.missionVanBeacon.visible) { this.missionVanBeacon.position.set(van.x, van.y + 46, van.z); this.missionVanBeacon.material.color.setHex(this.team === 'police' ? 0xef4444 : 0xf59e0b); }
    // v19: etapy na morzu i w powietrzu
    const sg = active ? ms.sg || 1 : 0;
    if (sg !== 1) this.missionDrop.visible = false;
    const myVid = myV && myV.id;
    const boat = sg >= 2 && ms.bid ? this.vehicles.get(ms.bid) : null, plane = sg >= 2 && ms.pid ? this.vehicles.get(ms.pid) : null;
    const tgt = sg === 2 ? (boat && boat.lk ? boat : plane) : sg === 3 ? plane : null;
    if (tgt && myVid !== tgt.id && (this.team === 'thieves' || ms.al)) {
      this.missionVanBeacon.visible = true; this.missionVanBeacon.position.set(tgt.x, tgt.y + 46, tgt.z);
      this.missionVanBeacon.material.color.setHex(this.team === 'police' ? 0xef4444 : 0xf59e0b);
    }
    for (const m of this.towerMarks || []) { m.visible = sg === 3 && this.team === 'thieves'; if (m.visible) m.children[0].material.opacity = 0.22 + 0.12 * Math.sin(now * 3); }
    if (this.idleBoat) this.idleBoat.visible = sg < 2;
    if (this.idlePlane) this.idlePlane.visible = sg < 2;
  }

  // Okno zlecenia u rybaka.
  openMission() {
    document.exitPointerLock?.(); this.mouseDown = false; this.modalKind = 'van';
    this.renderMission();
    $('missionModal').classList.remove('hidden');
  }
  closeMission() { $('missionModal').classList.add('hidden'); this.requestLock(); }
  renderMission() {
    $('missionModal').querySelector('h2').textContent = 'Robota dla Rybaka';
    const ms = this.snap?.me?.ms || {}, S = this.setup, M = this.map.mission;
    const fmtM = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
    const km = (M.length / 1000).toFixed(1);
    const reward = S.missionReward ?? Math.round((S.lootThreshold || 100000) * (S.missionRewardShare ?? 0.3));
    let status, can = false;
    if (ms.st) status = ms.by === this.myId ? 'To zlecenie już prowadzisz.' : 'Ktoś z twojej drużyny właśnie robi tę robotę – pomóż mu!';
    else if (ms.cd > 0) status = `Następna robota będzie gotowa za ${fmtWait(ms.cd)}.`;
    else { status = 'Bierzesz?'; can = true; }
    $('missionBody').innerHTML = `<p class="mission-quote">„Znam tu każdą falę, ale do roboty potrzebuję ludzi z jajami. Zawieź mój bus do latarni morskiej. Tam przy pomoście stoi łódka – kłódkę zbijesz łomem. Popłyniesz nią na pas startowy na morzu i ukradniesz samolot. Posadź go na dachu najwyższego wieżowca w Jastrzębim Mieście – Wieży Zachodniej. Tylko nie zahacz o żaden budynek, bo zostanie z ciebie mokra plama.”</p>
      <ul class="mission-list"><li>Bus z hangaru: trasa ok. ${km} km do latarni (mapa [M]); po ${Math.round((S.missionAlertShare ?? 0.3) * 100)}% trasy policja dostaje zgłoszenie · oddaj bus na znaczniku [E]</li>
      <li>Łódź przy pomoście latarni: <b>3 uderzenia łomem</b> w kłódkę, potem płyń na pas startowy na morzu (na północ od wyspy) i zacumuj w kręgu – [E] stawia cię od razu na pasie</li>
      <li>Samolot: <b>10 uderzeń łomem</b> w zamek (policja dostaje zgłoszenie) · ‹fwd›/‹back› gaz/hamulec, ‹left›/‹right› skręt, ‹up› ↑, ‹down*› ↓ · start od ${MISSION_PLANE.stall} km/h</li>
      <li>Przeleć nad dachem <b>wyższego</b> wieżowca w Jastrzębim Mieście, a samolot sam na nim zaparkuje – <b>Wieży Zachodniej</b> (zielony słup, na mapie). Niższa wieża się nie liczy.</li>
      <li>Uderzenie w budynek, w wodę albo zbyt twarde przyziemienie = wybuch: giniesz i odradzasz się w losowej kryjówce, robota przepada${(S.planeCrashShare || 0) > 0 ? ` (odszkodowanie ${fmtM((S.lootThreshold || 100000) * S.planeCrashShare)})` : ''}</li>
      <li>Nagroda: <b>${fmtM(reward)}</b> gotówki dla szefa misji + <b>paralotnia</b> – zejdź z krawędzi dachu i leć · przerwa między zleceniami ${S.missionCooldownSec ?? 200} s</li></ul>
      <p class="mission-status ${can ? 'ok' : ''}">${status}</p>`;
    const btn = $('missionAccept'); btn.disabled = !can;
    btn.onclick = () => { this.net.send({ t: 'mission', a: 'start' }); this.closeMission(); };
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
      const tag = textSprite(`${def.name}${gi.q > 1 ? ' ×' + gi.q : ''}`, { size: 28, color: '#e7eef2', scale: 0.26 }); tag.position.y = 1.25; g.add(tag);
      g.position.set(gi.x, gi.y, gi.z);
      g.userData = { spinner: m, ring, gi };
      this.scene.add(g); this.groundObjs.set(gi.id, g);
    }
    for (const [id, g] of this.groundObjs) if (!seen.has(id)) { this.scene.remove(g); disposeObj(g); this.groundObjs.delete(id); }
  }

  nearestGroundItem(range = 2.8) {
    let best = null, bd = range;
    for (const g of this.groundObjs.values()) { const gi = g.userData.gi; const d = dist(gi.x, gi.z, this.me.x, this.me.z); if (d < bd && sameFloor(gi, this.me)) { bd = d; best = gi; } }
    return best;
  }

  // ---------------------------------------------------------------- sieć
  onSnapshot(s) {
    // części wysyłane tylko po zmianie: brak klucza = bez zmian (bierzemy z poprzedniego snapshotu)
    const prev = this.snap;
    // v24: bez poprzedniego snapshotu brakujące części nie mają skąd się wziąć – prosimy serwer o pełny stan
    if (!prev && (DELTA_TOP.some((k) => !(k in s)) || DELTA_ME.some((k) => !(k in s.me)))) {
      if (!this.resyncAsked || performance.now() - this.resyncAsked > 1000) { this.resyncAsked = performance.now(); this.net.send({ t: 'resync' }); }
      return;
    }
    if (prev) {
      for (const k of DELTA_TOP) if (!(k in s)) s[k] = prev[k];
      for (const k of DELTA_ME) if (!(k in s.me)) s.me[k] = prev.me[k];
    }
    const nowMs = performance.now();
    if (s.ts != null) this.clock.sample(s.ts, nowMs);
    { const end = s.fin == null ? null : nowMs + s.fin * 1000; this.endAt = end == null || this.endAt == null ? end : Math.min(this.endAt, end); } // v66: najszybszy pakiet = najlepsza estymata
    const ts = s.ts != null ? s.ts / 1000 : nowMs / 1000;
    this.snap = s; this.kombajn?.syncHome();
    const seen = new Set();
    for (const sp of s.p) {
      seen.add(sp.id);
      let p = this.players.get(sp.id);
      if (!p) {
        p = { id: sp.id, team: sp.tm === 1 ? 'police' : 'thieves', crew: this.crewOf.get(sp.id) ?? null, npc: !!sp.np, obj: buildCharacter(sp.tm === 1 ? 'police' : CREWS[this.crewOf.get(sp.id)]?.model || 'thieves', { seed: [...sp.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) }), x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, recoil: 0, melee: 0 };
        const tag = nickSprite(sp.np ? tr('Policja') : this.names.get(sp.id) || '?');
        tag.position.y = 1.95; p.obj.add(tag); p.tag = tag;
        p.shadow = blobShadow(1, 1); p.obj.add(p.shadow);
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.6, 20), new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.8 }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15; ring.visible = false; p.obj.add(ring); p.spotRing = ring;
        p.track = new Track(); p.animAcc = 0;
        this.scene.add(p.obj); this.players.set(sp.id, p);
      }
      if (sp.st !== 'downed') p.downAt = null; else if (p.downAt == null) { p.downAt = p.st === 'alive' ? this.gameSec() : -9; p.thud = p.st === 'alive'; } // v70: od kiedy pada
      if (sp.st === 'alive' && sp.hp < p.hp - 0.5) p.hurtAt = this.gameSec();
      if (sp.fd != null) { p.fd = sp.fd; p.fs = sp.fs; } else if (sp.st !== 'downed') p.fd = null;
      Object.assign(p, { tx: sp.x, ty: sp.y, tz: sp.z, tyaw: sp.yaw, s: sp.s, v: sp.v, hp: sp.hp, st: sp.st, w: sp.w, rl: sp.rl, sp: sp.sp, ch: sp.ch, wo: sp.wo, stn: sp.stn, cr: sp.cr, ro: sp.ro, gl: sp.gl, fl: sp.fl, bl: sp.bl, dn: sp.dn });
      p.track.push(ts, sp.x, sp.y, sp.z, sp.yaw);
    }
    for (const [id, p] of this.players) if (!seen.has(id)) { this.scene.remove(p.obj); p.tag.material.map.dispose(); p.tag.material.dispose(); this.players.delete(id); }

    const vseen = new Set();
    for (const sv of s.v) {
      vseen.add(sv.id);
      let v = this.vehicles.get(sv.id);
      const tk = sv.tn ? sv.tn.join('') : ''; // v25: tuning (silnik / pancerz / lakier)
      if (v && v.tk !== tk) { // zmiana tuningu (np. nowy lakier) – przebuduj model, ruch zostaje
        const def = tunedDef(VEHICLE_BY_ID[sv.d], unpackTune(sv.tn));
        const obj = buildVehicle(def); obj.position.copy(v.obj.position); obj.rotation.copy(v.obj.rotation);
        this.scene.remove(v.obj); disposeMaterials(v.obj); this.scene.add(obj);
        Object.assign(v, { def, obj, tk });
      }
      if (!v) {
        let def = tunedDef(VEHICLE_BY_ID[sv.d], unpackTune(sv.tn)); if (sv.ci != null) { def = stolenDef(def, sv.ci); this.npcs.hideCar(sv.ci); } // ukradzione auto NPC
        v = { id: sv.id, d: sv.d, def, tk, obj: buildVehicle(def), x: sv.x, y: sv.y, z: sv.z, yaw: sv.yaw, track: new Track(), animAcc: 0 };
        if (def.taxi) v.obj.userData.body?.add(taxiSign());
        this.scene.add(v.obj); this.vehicles.set(sv.id, v);
      }
      Object.assign(v, { tx: sv.x, ty: sv.y, tz: sv.z, tyaw: sv.yaw, s: sv.s, ln: sv.ln, pt: sv.pt, rl: sv.rl, twl: sv.wl || 0, hp: sv.hp, drv: sv.drv, occ: sv.occ, sir: sv.sir, own: sv.own, lk: sv.lk, tp: sv.tp, kh: sv.kh, fl: sv.fl, gb: sv.gb || 0, nt: sv.nt });
      v.track.push(ts, sv.x, sv.y, sv.z, sv.yaw);
    }
    for (const [id, v] of this.vehicles) if (!vseen.has(id)) { this.scene.remove(v.obj); disposeMaterials(v.obj); this.vehicles.delete(id); }

    this.npcs.apply(s.n, this.gameSec());
    this.breakables.apply(s.rb, this.gameSec());
    { const T = this.setup.roundDurationSec - s.tl, now = this.gameSec(); if (this.roundT0 == null || slowK(this.endLeft(), this.setup.endSlowSec) === 1 && Math.abs(now - this.roundT0 - T) > 0.25) this.roundT0 = now - T; } // czas rundy między snapshotami (światła)
    this.heistByTarget = new Map(s.h.map((h) => [h.tg, h]));
    this.syncGroundItems(s.gi);
    if (!this.camInit && this.team === 'thieves' && s.me.home != null) { this.camInit = true; this.camYaw = this.map.thiefBases[s.me.home].facing; }
    this.cooldowns = s.cd;
    const me = s.me;
    if (this.pendingSel && performance.now() - this.pendingSel.at < 400) me.cur = this.pendingSel.cur; // nie migaj przed potwierdzeniem
    if (this.localMag === null || this.gameSec() - this.lastShotT > 0.25) this.localMag = me.w[me.cur]?.[0] ?? 0;
    if (me.rl <= 0 && this.reloadingUntil > this.gameSec() + 0.3) this.reloadingUntil = 0;
    const myP = this.players.get(this.myId);
    if (myP && myP.st !== 'alive') { this.me.x = myP.tx; this.me.y = myP.ty; this.me.z = myP.tz; }
    if (myP && myP.st === 'jailed' && this.local) this.local = null;
    if (myP && !myP.v && this.local) this.local = null;
    // sklep: odśwież tylko gdy zmieniły się pieniądze/ekwipunek
    const sig = [me.money, Math.ceil(me.ar || 0), me.disc, JSON.stringify(me.tune || {}), s.loot, s.ern, me.garage.join(), Object.entries(me.w).map(([k, a]) => k + a[1]).join(), JSON.stringify(me.inv), me.vr, me.av, (me.bail || []).map((b) => b.id + b.amount + ':' + b.left).join()].join('|');
    if (sig !== this.shopSig) { this.shopSig = sig; this.shop.render(); this.shop.renderBail(); }
    if (!$('missionModal').classList.contains('hidden')) {
      const ms = this.modalKind === 'volcano' ? { st: s.vm?.st, cd: me.vm?.cd } : this.modalKind === 'lysy' ? { st: s.ly?.st, cd: s.ly?.cd } : this.modalKind === 'kombajn' ? { st: s.kb?.st, cd: me.kb?.cd } : this.modalKind === 'rotex' ? { st: s.rx?.st, cd: me.rx?.cd } : (me.ms || {}); const ms2 = `${this.modalKind}|${ms.st}|${ms.cd}`;
      if (ms2 !== this.msSig) { this.msSig = ms2; if (this.modalKind === 'volcano') this.volcano.render(); else if (this.modalKind === 'lysy') this.lysy.render(); else if (this.modalKind === 'kombajn') this.kombajn.render(); else if (this.modalKind === 'rotex') this.rotex.render(); else this.renderMission(); }
    }
    this.inv.render();
  }

  onTeleport(m) {
    this.seq = m.seq; this.armCut = null; if (this.door) this.door.moved = true;
    Object.assign(this.me, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, speed: 0, glide: false, fall: false, fallTop: null, vx: 0, vz: 0, jh: 0, vy: 0, gv: null, ladder: null, perch: null }, attachAt(this.map, m.x, m.y, m.z));
    if (this.local) Object.assign(this.local, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, speed: 0, vx: 0, vz: 0, vy: 0, yawRate: 0, side: 0, af: 0, as: 0, air: false, vg: 0, splash: false, hy: null, hv: 0, waveY: null, hop: false });
  }

  // v34: łącze wróciło w trakcie tej samej rundy
  onReconnect(setup) {
    this.setup = setup; this.names = new Map(setup.players.map((p) => [p.id, p.name]));
    this.local = null; this.lastSt = ''; this.releaseKeys();
    this.hud.feed({ kind: 'info', text: 'Połączenie wróciło – grasz dalej.' });
  }
  releaseKeys() { this.keys.clear(); this.mouseDown = false; this.aimHeld = false; this.hud?.scoreboard(false); }

  onSeat(m) {
    sfx.playDoor();
    if (m.vid && m.driver) {
      const v = this.vehicles.get(m.vid);
      const src = v || this.me;
      this.local = { x: src.tx ?? this.me.x, y: src.ty ?? this.me.y, z: src.tz ?? this.me.z, yaw: src.tyaw ?? this.me.yaw, speed: m.air ? m.speed || 0 : 0, side: 0, defId: v ? v.d : null, vid: m.vid }; // air: przejęte stery w locie (v34)
      this.camYaw = this.local.yaw;
    } else {
      const L = this.local, v = L && this.vehicles.get(L.vid); if (v) v.leftAt = { x: v.x, z: v.z, yaw: v.yaw }; // v68: auto płynnie przechodzi na pozycję z serwera
      this.local = null;
      const mp = this.players.get(this.myId); if (mp && !m.vid) mp.v = null; // od razu, bez czekania na snapshot – inaczej wracałby na chwilę do środka auta
      if (v && !m.vid && v.drv === this.myId) v.drv = null;
      if (!m.vid) { const now = this.gameSec(); this.lockUntil = now + (m.bail ? 0 : OUT); this.bail = m.bail ? { ...m.bail, t0: now, yaw: Math.atan2(m.bail.vx, m.bail.vz) } : null; if (m.bail) { this.me.vy = 1.6; this.me.jh = 0.25; this.shake = Math.min(0.8, 0.2 + m.bail.dmg / 80); sfx.playHurt(); } }
    }
    this.doorRun.cancel(); this.crouched = false;
  }

  onShot(m) {
    const p = this.players.get(m.by);
    const w = WEAPON_BY_ID[m.w];
    if (p && m.by !== this.myId) { if (w.melee) p.melee = 1; else p.recoil = 1; } // v64: własny cios i odrzut ruszają od razu w tryShoot; echo z serwera zaczynało je drugi raz
    const mz = m.by !== this.myId && !w.melee ? this.muzzleOf(p) : null, from = mz ? [mz.x, mz.y, mz.z] : m.o;
    if (m.by !== this.myId && !w.melee) for (const e of m.e) this.addTracer(from, e);
    const d = dist(this.me.x, this.me.z, m.o[0], m.o[2]);
    if (m.by !== this.myId) sfx.playShot(m.w, Math.max(0, 1 - d / 250), { x: m.o[0], z: m.o[2] });
    if (!w.melee && d < 250) {
      if (m.by !== this.myId) this.effects.muzzle(...from);
      for (const e of m.e) if (this.solidAt(e[0], e[1], e[2])) this.effects.impact(e[0], e[1], e[2]); // kurz / iskry w miejscu trafienia
    }
  }

  solidAt(x, y, z) {
    if (y - heightAt(this.map, x, z) < 0.8) return true;
    // collidersInBox zwraca Set (nie tablicę) – .some() rzucało wyjątek przy każdym strzale w powietrze / w ścianę
    for (const c of collidersInBox(this.map, x - 0.6, z - 0.6, x + 0.6, z + 0.6)) {
      if (c.o) { const [u, v] = toBox(c.o, x, z); if (Math.abs(u) > c.o.hw + 0.6 || Math.abs(v) > c.o.hd + 0.6) continue; }
      if (y >= c.y0 - 0.5 && y <= c.y0 + c.h + 0.5) return true;
    }
    return false;
  }

  // Wstęp do baz przeciwnika (v9): serwer podaje w snapshocie, do których wolno wejść (pościg / kolega w areszcie).
  // Granica zamkniętej bazy działa jak ściana; serwer i tak to sprawdza.
  // v92: ile sekund policja musi jeszcze zostać w komendzie
  holdLeft() { return this.team === 'police' && this.snap ? Math.max(0, (this.setup.policeStartSec || 0) - (this.setup.roundDurationSec - this.snap.tl)) : 0; }
  blockedExit(px, pz, x, z, now) {
    const left = this.holdLeft(), b = this.map.bases.police; if (!left || !inRect(b, px, pz) || inRect(b, x, z)) return false;
    if (!(this.baseToastAt > now - 3)) {
      this.baseToastAt = now;
      const el = document.createElement('div'); el.className = 'toast'; el.textContent = `Policja może wyjechać z komendy dopiero za ${Math.ceil(left)} s.`;
      $('toasts')?.appendChild(el); setTimeout(() => el.remove(), 2500);
    }
    return true;
  }
  blockedBase(px, pz, x, z, now) {
    if (this.blockedExit(px, pz, x, z, now)) return true;
    const list = this.foreignBases(), eb = this.snap?.me?.eb || [];
    const idx = (ax, az) => list.findIndex((b) => Math.abs(ax - b.x) < b.halfW && Math.abs(az - b.z) < b.halfD);
    const i = idx(x, z);
    if (i < 0 || eb[i] || idx(px, pz) === i) return false;
    if (!(this.baseToastAt > now - 3)) {
      this.baseToastAt = now;
      const el = document.createElement('div'); el.className = 'toast';
      el.textContent = this.ownBase ? 'To nie jest baza twojej ekipy' : this.team === 'police' ? 'Do bazy złodziei tylko w pościgu' : 'Do komendy tylko w pościgu albo gdy kolega siedzi w areszcie';
      $('toasts')?.appendChild(el); setTimeout(() => el.remove(), 2500);
    }
    return true;
  }

  // Efekty wysyłane przez serwer wszystkim: wybuch pojazdu, klakson.
  onFx(m) {
    if (m.k === 'door') { const d = dist(m.x, m.z, this.me.x, this.me.z); if (d < 30) sfx.playThud(0.35 * (1 - d / 30)); return; }
    if (this.volcano.onFx(m)) return;
    if (this.lysy.onFx(m)) return;
    if (this.jeweler.onFx(m)) return;
    if (this.rotex.onFx(m) || this.kombajn.onFx(m)) return;
    const d = dist(this.me.x, this.me.z, m.x, m.z);
    if (m.k === 'pane') { // v50: kula wybiła szybę auta
      if (d < 120) { this.effects.glass(m.x, m.y, m.z, 34, 0.7, 0.7, heightAt(this.map, m.x, m.z, m.y)); sfx.playGlass(Math.max(0.05, 1 - d / 120), true, m); }
      const v = this.vehicles.get(m.vid); if (v) v.gb = (v.gb || 0) | (1 << m.pane);
      return;
    }
    if (m.k === 'boom') {
      const y = m.y ?? heightAt(this.map, m.x, m.z);
      this.effects.explosion(m.x, y, m.z, 1);
      const def = m.vd === 'civ' ? { id: 'civwreck', team: 'civ', kind: 'car', body: 'sedan', paint: 0x333333 } : VEHICLE_BY_ID[m.vd];
      if (def && d < 600) this.effects.addWreck(buildVehicle(def), m.x, y, m.z, m.yaw || 0, def.kind === 'car' ? vehicleSize(def) : null);
      sfx.playExplosion(Math.max(0, 1 - d / 400), m);
      this.shake = Math.max(this.shake, Math.max(0, 1 - d / 60) * 1.2);
    } else if (m.k === 'clang') { // v19: łom w kłódkę / zamek samolotu
      if (d < 80) { this.effects.sparks(m.x, m.y, m.z, 10, 4); sfx.playClang(Math.max(0, 1 - d / 80), m); }
    } else if (m.k === 'horn') sfx.playHorn(Math.max(0, 1 - d / 150), m);
    else if (m.k === 'lock') { // v12: pilot w kluczykach – piknięcie i kłódka nad autem
      sfx.playLock(m.on, Math.max(0, 1 - d / 60));
      const v = this.vehicles.get(m.vid);
      if (v && d < 120) {
        const s = textSprite(m.on ? '{klodka-zamknieta}' : '{klodka-otwarta}', { size: 64, scale: 0.9, bg: m.on ? 'rgba(106,53,48,0.85)' : 'rgba(79,118,87,0.85)' });
        s.position.set(v.x, v.y + 3.2, v.z); this.scene.add(s);
        this.beacons.push({ m: s, until: this.gameSec() + 1.6 });
      }
    }
  }

  onHit(m) { // v67: głowa – większy, czerwony znacznik i wyższy dźwięk; ręka albo noga – bledszy
    const h = $('hitmarker'), head = m?.z === 'head';
    if (!h.classList.contains('on')) h.classList.remove('head', 'limb'); // śruciny z jednego strzału: liczy się najlepsza
    if (head) { h.classList.remove('limb'); h.classList.add('head'); } else if (m?.z === 'limb' && !h.classList.contains('on')) h.classList.add('limb'); else if (m?.z !== 'limb') h.classList.remove('limb');
    h.classList.add('on'); sfx.playHit(head); if (WEAPON_BY_ID[this.snap?.me?.cur]?.melee) sfx.playPunch(); clearTimeout(this._hm); this._hm = setTimeout(() => h.classList.remove('on'), head ? 220 : 120);
  }

  onEvent(ev) {
    if (ev.end) this.endAlert(ev.end); // v66
    this.hud.feed(ev);
    this.hud.addMarker(ev);
    this.cctv.onEvent(ev);
    if (ev.x != null && ['heistAlert', 'camera', 'spot', 'downed', 'missionAlert'].includes(ev.kind) && !ev.src?.startsWith('help:')) this.addBeacon(ev);
    if (ev.kind === 'heistAlert' || ev.kind === 'missionAlert') sfx.playAlert();
    else if (ev.kind === 'missionDone') sfx.playCash();
    else if (ev.kind === 'camera') { sfx.playFlash(); this.camFlash.set(ev.cam, this.gameSec() + 1.5); }
    else if (ev.kind === 'loot' || ev.kind === 'salary' || ev.kind === 'buy' || ev.kind === 'arrest' && this.team === 'police') sfx.playCash();
    else if (ev.kind === 'warn' || ev.kind === 'downed') sfx.playAlert();
  }

  // v66: akcja złodziei się skończyła – znika jej zgłoszenie: wpis, znacznik na mapie i słup światła
  endAlert(src) {
    this.hud.endAlert(src);
    for (const b of this.beacons) if (b.src === src) b.until = 0;
  }

  // ---------------------------------------------------------------- wejście
  surfaceY = (x, z) => heightAt(this.map, x, z) + roadLift(this.map, x, z); // v46: rysowana nawierzchnia pod kołem
  bindInput() {
    const canvas = this.renderer.domElement;
    this.requestLock = () => { if (!this.shop.open && !this.inv?.open && !this.laptop?.open && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {}); };
    // v46: Esc zamyka otwarte menu i wraca do gry. Przeglądarka po samym Esc nie oddaje kursora od razu, więc do pierwszego
    // klawisza albo kliknięcia gra działa bez przechwyconej myszy (freeLook), zamiast pokazywać menu gry.
    // v61: runda też zaczyna się w tym trybie – kursora nie da się przechwycić bez klawisza albo kliknięcia, więc menu gry
    // wyskakiwało zaraz po wczytaniu.
    this.freeLook = true;
    $('missionClose').onclick = $('missionCancel').onclick = () => this.closeMission();
    // v14: menu gry (Esc) – powrót, ustawienia, klawisze
    $('pmResume').onclick = () => { sfx.initAudio(); this.freeLook = true; this.requestLock(); };
    $('pmSettings').onclick = () => openSettings('game');
    $('pmKeys').onclick = () => openSettings('keys');
    setQualityHook((q) => this.onGfxChange(q));
    $('missionModal').onclick = (e) => { if (e.target.id === 'missionModal') this.closeMission(); };
    this.h = {
      click: () => { sfx.initAudio(); this.requestLock(); },
      mousemove: (e) => {
        if (document.pointerLockElement !== canvas && !(this.freeLook && !this.menuOpen())) return;
        const st = settings();
        const sens = (this.camera.fov / (st.fov || 70)) * (st.sens || 1); // przy przybliżeniu mysz jest proporcjonalnie wolniejsza
        this.camYaw -= e.movementX * 0.0025 * sens;
        const [lo, hi] = this.fpOn ? PITCH.first : PITCH.third; this.camPitch = Math.max(lo, Math.min(hi, this.camPitch + e.movementY * 0.0022 * sens * (st.invertY ? -1 : 1)));
        this.lastMouseMove = this.gameSec();
      },
      // v71: przyciski myszy działają jak klawisze; boczne także przy wolnym kursorze (np. zamknięcie mapy), bez „wstecz” w przeglądarce
      mousedown: (e) => { if (document.pointerLockElement !== canvas && e.button < 3) return; if (e.button) e.preventDefault(); this.onKey(mouseKey(e), true); },
      mouseup: (e) => { if (e.button > 2) e.preventDefault(); this.onKey(mouseKey(e), false); },
      contextmenu: (e) => { if (document.pointerLockElement === canvas || e.target === canvas) e.preventDefault(); },
      keydown: (e) => this.onKey(e, true),
      keyup: (e) => this.onKey(e, false),
      blur: () => this.releaseKeys(),
      lock: () => {
        const had = this.locked; this.locked = document.pointerLockElement === canvas;
        if (this.locked) { // przeglądarka bywa spóźniona: gdy w międzyczasie otwarto okno albo mapę, kursor od razu wraca
          const map = this.hud.bigMap.open; this.freeLook = false; this.mapUnlock = map;
          if (map || this.laptop.open || this.shop.open || this.inv.open) document.exitPointerLock?.();
          return;
        }
        if (this.mapUnlock || !had) { this.mapUnlock = false; return; } // (!had: drugie zdarzenie o tym samym oddaniu nie zamyka mapy) v51: duża mapa sama oddała kursor (przeciąganie i kółko)
        this.unlockAt = performance.now();
        if (this.closeOverlay()) this.freeLook = true; // mapa, kamery i czat działają z przechwyconą myszą – Esc zamyka najpierw je
      },
      setEsc: () => { this.freeLook = true; },
    };
    canvas.addEventListener('click', this.h.click);
    document.addEventListener('mousemove', this.h.mousemove);
    document.addEventListener('mousedown', this.h.mousedown);
    document.addEventListener('mouseup', this.h.mouseup);
    document.addEventListener('contextmenu', this.h.contextmenu);
    document.addEventListener('keydown', this.h.keydown);
    document.addEventListener('keyup', this.h.keyup);
    window.addEventListener('blur', this.h.blur);
    document.addEventListener('pointerlockchange', this.h.lock);
    document.addEventListener('settings-esc', this.h.setEsc);
  }

  // Okna, przy których kursor jest potrzebny albo które zasłaniają grę.
  menuOpen() { return this.shop.open || this.inv.open || this.laptop.open || this.cctv.on || !$('bigmap').classList.contains('hidden'); }
  closeOverlay() {
    if (this.chat?.open) { this.chat.close(); return true; }
    if (this.cctv.on) { this.cctv.close(); return true; }
    if (this.hud.bigMap.open) { this.hud.bigMap.toggle(false); return true; }
    return false;
  }
  onEscape() {
    if (document.pointerLockElement === this.renderer.domElement || performance.now() - (this.unlockAt || -1e9) < 250) return; // ten sam Esc właśnie oddał kursor
    this.freeLook = this.closeMenus() || !this.freeLook; // menu → gra → menu gry → gra
    if (!this.freeLook) this.releaseKeys();
  }
  closeMenus() {
    if (!$('missionModal').classList.contains('hidden')) this.closeMission();
    else if (this.inv.open) this.inv.toggle(false);
    else if (this.laptop.open) this.laptop.toggle(false);
    else if (this.shop.mode) this.shop.close();
    else if (!$('bailModal').classList.contains('hidden')) this.shop.closeBail();
    else return this.closeOverlay();
    return true;
  }

  onKey(e, down) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const k = e.code, acts = actionsOf(k), is = (...ids) => ids.some((a) => acts.includes(a)); // v71: klawisze wybiera gracz (keys.js)
    // skróty przeglądarki z Ctrl i Alt (zapis strony, zakładka…) przeszkadzały przy opadaniu [Ctrl] w helikopterze
    if (acts.length && (((e.ctrlKey || e.altKey) && (this.myVehicle || this.modKeyOnFoot())) || (BROWSER_KEYS.test(k) && !settingsOpen()))) e.preventDefault();
    if (down && is('fwd', 'back', 'left', 'right', 'jump', 'sprint') && this.freeLook && !this.menuOpen()) this.requestLock();
    if (down && k !== 'Escape' && this.cctv.on && this.cctv.onKey(k, e)) return; // v45: przełączanie kamer
    if (k === 'Tab') e.preventDefault();
    if (is('laptop') && this.laptop.on && !settingsOpen() && !this.chat?.open) { if (down && !e.repeat) this.laptop.toggle(); return; } // v74
    if (this.laptop.open && is('inventory')) return;
    if (is('inventory')) { if (down && !e.repeat) this.inv.toggle(); return; }
    if (is('fire')) this.mouseDown = down && document.pointerLockElement === this.renderer.domElement;
    if (is('aim')) this.aimHeld = down && document.pointerLockElement === this.renderer.domElement;
    if (is('score')) { this.hud.scoreboard(down); }
    if (down) this.keys.add(k); else { this.keys.delete(k); return; }
    if (e.repeat) return;
    if (is('fps')) { e.preventDefault(); this.perf.toggle(); return; } // licznik FPS / czasu klatki / draw calli
    if (is('quality')) { // przełącz jakość grafiki: niska → średnia → wysoka
      e.preventDefault();
      const q = QUALITY[(QUALITY.indexOf(this.quality) + 1) % QUALITY.length];
      setQualityMode(q); this.applyQuality(q);
      const el = document.createElement('div'); el.className = 'toast'; el.textContent = `Jakość grafiki: ${QUALITY_PL[q]} (‹quality› – zmień)`;
      $('toasts')?.appendChild(el); setTimeout(() => el.remove(), 2500);
      return;
    }
    if (k === 'Escape') { this.onEscape(); return; }
    if (this.shop.open || this.laptop.open) return;
    const slot = acts.find((a) => a.startsWith('slot'));
    if (slot) { this.selectSlot(slot.slice(4) - 1); return; }
    if (this.inv.open) return;
    // v34: czat – Enter do wszystkich, T do drużyny
    if (is('chatAll', 'chatTeam') && !e.ctrlKey && $('missionModal').classList.contains('hidden') && $('bailModal').classList.contains('hidden') && !settingsOpen()) { e.preventDefault(); this.releaseKeys(); this.chat?.show(is('chatTeam')); return; }
    if (is('map')) this.hud.bigMap.toggle();
    if (is('bail') && this.team === 'thieves') { document.exitPointerLock?.(); this.shop.showBail(); }
    if (is('reload')) this.reload();
    // pieszo: Spacja = skok (z kucania najpierw wstaje), C = kucanie (przełącznik)
    if (k === 'Space' && !this.myVehicle) e.preventDefault();
    if (is('jump') && !this.myVehicle) { if (this.crouched) this.crouched = false; else this.jumpQueued = true; }
    if (is('crouch') && !this.myVehicle) this.crouched = !this.crouched;
    if (is('roll') && !e.repeat && !this.myVehicle) this.rollQueued = true; // v68: przewrót
    if (is('vehicle')) this.toggleVehicle();
    if (is('siren') && this.myVehicle) this.net.send({ t: 'siren' });
    if (is('horn') && this.myVehicle) this.net.send({ t: 'horn' });
    if (is('nitro')) this.fireNitro();
    if (is('tip')) this.volcano.onKeyY(); // v15: wywrotka – podnieś / opuść pakę
    if (is('lock')) this.net.send({ t: 'lock' }); // v12: kluczyki – zamknij / otwórz auto
    if (is('interact', 'vehicle', 'reload')) this.dancing = false;
    if (is('dance') && !this.myVehicle) { if (this.dancing) this.dancing = false; else if (this.canDance()) { this.dancing = true; this.crouched = false; this.danceFrom = this.gameSec(); } }
    if (is('fwd', 'back', 'left', 'right', 'crouch', 'roll', 'jump')) this.doorRun.cancel(); // v68: własny ruch przerywa bieg do drzwi
    // E: akcja; w pojeździe – wysiadanie (w helikopterze w powietrzu E to ruch w bok)
    if (is('interact') && !(this.driving && this.local && isAir(VEHICLE_BY_ID[this.local.defId]) && this.local.y - heightAt(this.map, this.local.x, this.local.z) > 1.5)) this.interact();
  }

  fireNitro() {
    const v = this.driving && this.myVehicle;
    if (!v?.def.tune?.n || v.fl || this.snap?.me.st !== 'alive' || !this.nitro.fire(v.id, this.gameSec(), this.snap.me.nr)) return;
    this.net.send({ t: 'nitro' }); sfx.playNitro(1); this.shake = Math.max(this.shake, 0.25);
  }
  // ogień z wydechu: mój od razu, u innych z serwera
  nitroFx(v, now) {
    const mine = this.driving && v.id === this.local.vid, on = mine ? this.nitro.active(v.id, now) : !!v.nt;
    if (on && !v.nitroOn && !mine) sfx.playNitro(Math.max(0, 1 - dist(v.x, v.z, this.me.x, this.me.z) / 120), v);
    v.nitroOn = on; setFlames(v.obj, v.def, on);
  }

  // czy gracz przypisał Ctrl albo Alt do czegoś poza lataniem
  modKeyOnFoot() { return ['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight'].some((c) => actionsOf(c).some((a) => a !== 'up' && a !== 'down' && !a.startsWith('strafe'))); }

  // Klawisze 1–5: miejsce na pasku (pusty slot = schowanie broni).
  selectSlot(slot) {
    const me = this.snap?.me; if (!me) return; this.dancing = false;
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
    const now = this.gameSec();
    if (this.reloadingUntil > now) return;
    this.net.send({ t: 'reload' });
    this.reloadingUntil = now + w.reload;
    sfx.playReload();
  }

  toggleVehicle() {
    const myP = this.players.get(this.myId);
    if (!myP || myP.st !== 'alive') return;
    if (myP.v) { this.net.send({ t: 'exit' }); return; }
    if (this.doorRun.on) return this.doorRun.cancel();
    const v = this.nearestVehicle();
    if (v) this.board(v);
  }

  // v68: najpierw dobiega do drzwi (doorRun.js), potem wsiada
  board(v) { const now = this.gameSec(); if (now < (this.lockUntil || 0) || this.bail) return; if (!this.doorRun.start(v, now)) this.net.send({ t: 'enter', id: v.id }); }

  nearestVehicle() {
    let best = null, bd = Infinity;
    for (const v of this.vehicles.values()) {
      // v12: auta własnej drużyny oraz auta innych graczy (także drugiej drużyny); bez busa misji
      if (v.def.team !== this.team && !v.def.free && v.def.mission) continue; // v72: także puste radiowozy policji NPC
      const d = dist(this.me.x, this.me.z, v.x, v.z);
      if (d < vehicleRadius(v.def) + 3.5 && d < bd && Math.abs(this.me.y - v.y) < 4.5 && !underCar(this.me, v) && (v.def.kind === 'boat' || this.alt(v) < 3)) { bd = d; best = v; }
    }
    return best;
  }

  interactionContext() {
    const myP = this.players.get(this.myId); const me = this.snap?.me;
    if (!myP || !me) return null;
    if (me.st === 'jailed') return this.team === 'thieves' ? { text: me.jl < 0 ? '[N] Kaucja · czekaj na odbicie przez kolegów' : `[N] Kaucja · odsiadka jeszcze ${me.jl} s` } : null;
    if (me.st !== 'alive' || this.bail) return null;
    if (this.doorRun.on) return { text: '[E] Przerwij wsiadanie', action: () => this.doorRun.cancel() };
    if (myP.v) {
      const v = this.vehicles.get(myP.v);
      // v11: bus z misji na znaczniku przy latarni – oddanie towaru
      const ms = me.ms;
      if (v && ms && ms.st && v.id === ms.vid && v.drv === this.myId) {
        const dp = this.map.mission.drop, L = this.local || v;
        if (dist(L.x, L.z, dp.x, dp.z) < dp.r + 1) {
          if (Math.abs(this.local ? this.local.speed : v.s || 0) > 1.5) return { text: 'Zatrzymaj bus na znaczniku…' };
          if ((ms.pr || 0) < 0.9) return { text: 'Najpierw przejedź wyznaczoną trasą (zobacz mapę [M])' };
          return { text: '[E] Oddaj bus – dostarcz tajny towar', action: () => this.net.send({ t: 'mission', a: 'deliver' }) };
        }
      }
      if (v?.fl) return { text: 'Silnik zalany – [E] wysiądź i płyń do brzegu', action: () => this.net.send({ t: 'exit' }) };
      const heli = v && v.def.kind === 'heli', plane = v && v.def.kind === 'plane', boat = v && v.def.kind === 'boat';
      const car = v && v.drv === this.myId && !heli && !plane && !boat;
      if (plane && v.drv === this.myId) {
        const L = this.local || v, alt = L.y - heightAt(this.map, L.x, L.z);
        return { text: alt > 1 ? '‹fwd›/‹back› gaz · ‹left›/‹right› skręt · ‹up*› ↑ · ‹down*› ↓ · przeleć nad Wieżą Zachodnią (zielony słup) – samolot sam zaparkuje' : `[E] Wysiądź · ‹fwd› gaz, ‹up› – start od ${v.def.stall} km/h · ‹back› hamulec`, action: alt > 1 ? null : () => this.net.send({ t: 'exit' }) };
      }
      const dock = this.map.mission?.dock, bl = this.local || v;
      if (boat && dock && dist(bl.x, bl.z, dock.x, dock.z) <= dock.r) return { text: '[E] Zacumuj i wyjdź na pas startowy', action: () => this.net.send({ t: 'exit' }) };
      if (boat && v.drv === this.myId) return { text: '[E] Wysiądź (przy brzegu / pomoście / pasie) · ‹fwd›/‹back› gaz, ‹left›/‹right› ster', action: () => this.net.send({ t: 'exit' }) };
      const sp = Math.abs(this.local ? this.local.speed : v.s || 0), jump = (v.def.kind === 'car' || v.def.kind === 'moto') && sp >= BAIL_MIN; // v68
      return { text: `[E] ${jump ? `Wyskocz (−${bailDamage(sp)} HP)` : 'Wysiądź'}${car ? ' · [‹brake›] ręczny' : ''}${car && this.team === 'police' && !v.def.civ ? ' · [H] Syrena' : ''}${heli && v.drv === this.myId ? ' (po wylądowaniu) · ‹up*› ↑ · ‹down*› ↓ · ‹strafeL›/‹strafeR› bok' : ''}${this.volcano.vehicleHint(v)}`, action: () => this.net.send({ t: 'exit' }) };
    }
    const d = (z) => dist(this.me.x, this.me.z, z.x, z.z);
    // przedmiot na ziemi ma pierwszeństwo (inaczej nie dałoby się podnieść rzeczy wyrzuconej przy NPC)
    if (this.me.glide) { // v43: lot – sterowanie, prędkość i wysokość
      const h = Math.max(0, Math.round(this.me.y - Math.max(0, heightAt(this.map, this.me.x, this.me.z))));
      return { text: `${Math.round((this.me.gv || 0) * 3.6)} km/h · ${h} m nad ziemią · myszka albo ‹left›/‹right› zakręt · ‹fwd› nurkuj · ‹back› wyrównaj` };
    }
    if (this.rotex.carrying()) return this.rotex.context(); // v29: z wózkiem – odstaw / załaduj / winda
    const kctx = this.jobCtx('kombajn', this.kombajn.context()); if (kctx) return kctx; // v44: domek, pick-up z łupem, Kombajn
    const gi = this.nearestGroundItem();
    if (gi) return { text: `[E] Podnieś: ${ITEM_BY_ID[gi.it].name}${gi.q > 1 ? ' ×' + gi.q : ''}`, action: () => this.net.send({ t: 'pickup', id: gi.id }) };
    // v29: Rotex – T. Fnęg, schody i winda do piwnicy, palety (z wózkiem paletowym – zawsze najpierw)
    const rctx = this.rotex.context(); if (rctx && this.rotex.carrying()) return rctx;
    // v20: jubiler – schody, winda, gabloty
    const jctx = this.jeweler.context() || this.jeweler.pawnContext(); if (jctx) return jctx;
    if (rctx) return rctx;
    // v17: Łysy, drabina i pomost billboardu
    const lctx = this.jobCtx('lysy', this.lysy.context()); if (lctx) return lctx;
    // v45: pokój monitoringu w komendzie
    const cctx = this.cctv.context(); if (cctx) return cctx;
    // v15: właściciel wywrotki, Artur, tylna klapa wywrotki
    const vctx = this.jobCtx('volcano', this.volcano.context()); if (vctx) return vctx;
    // v11/v19: Ślusarz w porcie – zlecenie
    const mn = this.map.mission?.npc;
    if (mn && d(mn) < this.setup.npcRadius + 0.5) {
      if (this.team !== 'thieves') return { text: 'Rybak: „Łowię ryby, panie władzo. Nic więcej.”' };
      return this.jobCtx('mission', { text: '[E] Rybak – zlecenie: Robota dla Rybaka', action: () => this.openMission() });
    }
    // v13: sklepy w miastach (wspólne dla obu drużyn)
    const CS = this.map.cityShops || {};
    if (CS.weapons && d(CS.weapons.npc) < this.setup.npcRadius) return { text: '[E] Rusznikarz – sklep z bronią', action: () => this.openShop('guns') };
    if (CS.vehicles && d(CS.vehicles.npc) < this.setup.npcRadius) return { text: '[E] Sprzedawca – salon samochodowy', action: () => this.openShop('vehicle') };
    // v24/v36: garaż miejski – auta gracza (obie drużyny); stojąc tuż przy aucie, E dalej znaczy „wsiądź”
    const cg = (this.map.cityGarages || []).find((c) => d(c.zone) < 7);
    if (cg) {
      const nv = this.nearestVehicle();
      const atCar = nv && dist(this.me.x, this.me.z, nv.x, nv.z) < vehicleRadius(nv.def) + 2.2;
      if (!atCar) return { text: '[E] Garaż miejski – wyjmij swoje auto', action: () => this.openShop('city') };
    }
    const b = baseAt(this.map, this.team, this.me.x, this.me.z, 5);
    if (b && this.isOwnBase(b) && sameFloor(this.me, b)) { // v40: na piętrze bazy nie działa to, co jest piętro niżej
      if (d(b.npc) < this.setup.npcRadius) return { text: this.team === 'police' ? '[E] Kwatermistrz – wydawanie broni i sprzętu' : '[E] Magazynier – wydawanie broni', action: () => this.openShop('npc') };
      if (b.safe && d(b.safe.zone) < this.setup.safeRadius) return { text: `[E] Sejf ${this.crew != null ? 'ekipy' : 'drużyny'} (${'$' + Math.round(this.snap.loot).toLocaleString('pl-PL')}) – wpłać / wypłać`, action: () => this.openShop('safe') };
      // stojąc tuż przy własnym pojeździe, E = wsiadanie (garaż jest obok, więc ma niższy priorytet)
      const nv = this.nearestVehicle();
      const atCar = nv && dist(this.me.x, this.me.z, nv.x, nv.z) < vehicleRadius(nv.def) + 2.2;
      if (!atCar && d(b.garage.zone) < GARAGE_R) return { text: '[E] Garaż – wyjmij pojazd', action: () => this.openShop('garage') };
    }
    if (this.team === 'thieves') {
      const door = this.map.bases.police.jailDoor;
      if (d(door) < this.setup.breakoutRadius && sameFloor(this.me, this.map.bases.police)) {
        const jailed = (me.bail || []).length;
        if (this.snap.bo) return { text: this.snap.bo.by === this.myId ? 'Wyważasz drzwi… zostań przy nich!' : 'Ktoś już wyważa drzwi aresztu' };
        return jailed ? { text: `[E] Odbij kolegów z aresztu (${jailed}) – ${this.setup.breakoutSec} s przy drzwiach`, action: () => this.net.send({ t: 'interact' }) } : { text: 'Drzwi aresztu – nikt z drużyny nie siedzi' };
      }
      let tg = null, bd = Infinity;
      for (const t of this.map.targets) { const dd = dist(this.me.x, this.me.z, t.x, t.z); if (dd < bd) { bd = dd; tg = t; } }
      if (tg && bd <= tg.r) {
        const h = this.heistByTarget.get(tg.id);
        if (h && h.by === this.myId) return { text: `Napad trwa… zostań w strefie` };
        if (h) return { text: 'Tu już trwa napad' };
        if (this.cooldowns[tg.id]) return { text: `${tg.name}: pusto, wróć za ${this.cooldowns[tg.id]} s` };
        if (me.cur !== 'crowbar') { const sl = (me.inv || []).findIndex((e) => e && e[0] === 'crowbar'); return { text: sl >= 0 && sl < HOTBAR ? `Weź łom [${sl + 1}], potem [E] Napad: ${tg.name}` : `Potrzebujesz łomu na pasku [TAB] – odbierz go u magazyniera w kryjówce` }; }
        return this.laptop.block('t' + tg.id, { text: `[E] Napad: ${tg.name}`, action: () => this.net.send({ t: 'interact' }) });
      }
    } else {
      for (const p of this.players.values()) {
        if (p.team !== 'thieves' || p.v || p.st === 'jailed') continue;
        if (dist(p.x, p.z, this.me.x, this.me.z) > this.setup.cuffRange || !sameFloor(p, this.me)) continue;
        const weak = p.st === 'downed' || p.hp <= this.setup.cuffHpThreshold || p.stn;
        if (!weak) continue;
        const hasCuffs = (me.inv || []).some((e) => e && e[0] === 'cuffs');
        if (!hasCuffs) return { text: `Brak kajdanek – odbierz je u kwatermistrza w komendzie` };
        return { text: `[E] Skuj kajdankami: ${this.names.get(p.id)}`, action: () => this.net.send({ t: 'interact' }) };
      }
    }
    // v35: drzwi baz pod [E]
    const dr = baseDoorNear(this.map, this.me.x, this.me.z, this.me.y);
    if (dr) {
      const B = dr.b, own = this.isOwnBase(B), nm = B.team === 'police' ? 'komendy' : 'kryjówki';
      if (dr.inside) return { text: `[E] Wyjdź z ${nm}`, action: () => this.useDoor(true) };
      if (own || (me.eb || [])[this.foreignBases().indexOf(B)]) return { text: `[E] Wejdź do ${nm}`, action: () => this.useDoor(false) };
      if (this.ownBase) return { text: '{klodka-zamknieta} To nie jest baza twojej ekipy' };
      return { text: '{klodka-zamknieta} Drzwi zamknięte – wejście tylko w pościgu' + (this.team === 'thieves' ? ' albo po kolegę z aresztu' : '') };
    }
    const jack = this.jackHint(me); if (jack) return jack;
    const v = this.nearestVehicle();
    if (v) {
      const mine = v.own === this.myId, enemy = !v.def.free && v.def.team !== this.team || (this.crew != null && !!v.own && this.crewOf.get(v.own) !== this.crew);
      if (v.fl) return { text: `${v.def.name} – zalany silnik` };
      if (v.lk && v.def.lockHits) { // v19: łódź / samolot Ślusarza – kłódka do rozbicia łomem
        const nm = v.def.kind === 'plane' ? 'Samolot – zamek' : 'Łódź – kłódka', k = `${v.kh || 0}/${v.def.lockHits}`;
        if (this.team !== 'thieves') return { text: `{klodka-zamknieta} ${nm} (${k})` };
        if (me.cur !== 'crowbar') { const sl = (me.inv || []).findIndex((e) => e && e[0] === 'crowbar'); return { text: `{klodka-zamknieta} ${nm} ${k} · weź łom${sl >= 0 && sl < HOTBAR ? ` [${sl + 1}]` : ''} i uderzaj [LPM]` }; }
        return { text: `{klodka-zamknieta} ${nm} ${k} · uderzaj łomem [LPM]` };
      }
      if (v.lk && v.def.civ) return { text: 'Kierowca wysiada…' };
      if (v.lk) return { text: v.def.tipper ? 'Wywrotka – zamknięta. Pogadaj z właścicielem przed garażem.' : `${v.def.name} – zamknięty${mine ? ' · [U] otwórz kluczykami' : ''}` };
      const foe = (v.occ || []).some((id) => { const q = id && this.players.get(id); return id && !this.same(q) && !(q?.npc && q.st === 'downed'); });
      if (foe) return { text: `${v.def.name} – w środku jest przeciwnik` };
      return { text: `[E] ${enemy ? 'Ukradnij' : 'Wsiądź'}: ${v.def.name}${v.drv && this.players.get(v.drv)?.st !== 'downed' ? ' (pasażer)' : ''}${!mine && v.own ? ` · auto gracza ${this.names.get(v.own) || ''}` : ''}${mine ? ' · [U] zamknij' : ''}`, action: () => this.board(v) };
    }
    // v42: drabina – bez [E], wystarczy w nią wejść
    const ld = this.map.ladders.find((L) => d(L.foot) < 1.8 && Math.abs(this.me.y - L.y0) < 1.5);
    if (ld) return { text: `Drabina ${ld.name} – idź prosto na nią` };
    // v55: łódź Ślusarza stoi zamknięta, dopóki nie zacznie się jego robota
    if (this.idleBoat?.visible && d(this.idleBoat.position) < 6.5 && Math.abs(this.me.y) < 4) return { text: '{klodka-zamknieta} Łódź Rybaka – otworzysz ją dopiero w jego robocie. Wolne łódki: port i rzeka' };
    // v20: dach wieżowca – bez lotni / paralotni skok to śmierć
    return this.jeweler.roofHint();
  }

  // Kradzież auta NPC: podpowiedź dla kogoś, kto stoi przed maską stojącego auta (shared/carjack.js)
  jackHint(me) {
    for (const c of this.npcs.liveCars(this.gameSec())) {
      if (c.def.type.bus || Math.abs(c.speed) > JACK_SPEED || Math.abs(this.me.y - c.y) > 2 || atFront(c, c.def.type, this.me.x, this.me.z) < 0) continue;
      const n = c.flags >> 2, id = this.team === 'police' ? 'baton' : 'crowbar';
      if (!n && this.nearestVehicle()) return null; // obok stoi pojazd, do którego można wsiąść – ważniejsze jest [E]
      if (JACK_WEAPONS.includes(me.cur)) return { text: `${me.cur === 'baton' ? 'Uderzaj pałką w maskę [LPM]' : 'Uderzaj łomem w maskę [LPM]'} · ${n}/${JACK_HITS}` };
      const sl = (me.inv || []).findIndex((e) => e && e[0] === id); if (sl < 0 || sl >= HOTBAR) return null;
      return { text: `${id === 'baton' ? 'Kradzież auta: weź pałkę' : 'Kradzież auta: weź łom'} [${sl + 1}]` };
    }
    return null;
  }

  // Przejście przez drzwi bazy: krótkie ściemnienie, serwer stawia gracza po drugiej stronie.
  // out – w którą stronę: serwer nie cofnie gracza, który już przeszedł.
  useDoor(out) { this.passDoor(() => this.net.send({ t: 'door', out: out ? 1 : 0 })); }
  passDoor(send) {
    if (this.door) return;
    this.door = { age: 0, seen: 0, moved: false }; send(); $('doorFade')?.classList.add('on');
  }
  // Czas liczą narysowane klatki, nie zegar. Pierwsze wyjście z bazy potrafi przyciąć grę na sekundę (karta wczytuje świat) i drugie [E],
  // wciśnięte w tym czasie, od razu cofało gracza do środka. Teraz ekran jest ciemny, aż widać drugą stronę, i dopiero wtedy [E] działa znowu.
  stepDoor(dt) {
    const D = this.door; if (!D) return;
    D.age += dt; if (D.moved) D.seen += dt;
    if (D.seen >= 0.1 || D.age > 1.5) $('doorFade')?.classList.remove('on');
    if (D.seen >= 0.5 || (!D.moved && D.age > 1.5)) this.door = null;
  }

  interact() {
    const c = this.interactionContext();
    if (c && c.action) c.action();
  }

  openShop(mode) { document.exitPointerLock?.(); this.mouseDown = false; this.shop.show(mode); }

  // ---------------------------------------------------------------- strzelanie
  tryShoot(now) {
    const me = this.snap?.me; const myP = this.players.get(this.myId);
    if (!me || !myP || me.st !== 'alive' || this.shop.open || this.inv.open || this.laptop.open || me.stun > 0 || (!myP.v && this.me.dodge) || (!myP.v && this.me.swim && !(me.cur === 'crowbar' && this.nearestVehicle()?.lk)) || this.rotex.carrying() || this.kombajn.hauling() != null) return; // v29: z wózkiem paletowym bez strzelania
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
    const dir = this.camera.getWorldDirection(_d);
    const skip = camPos.distanceTo(_o.set(this.me.x, this.me.y + 1.5, this.me.z));
    const aim = this.aimPoint(camPos, dir, skip, w.melee ? 4 : w.range + 40);
    const o = _o.set(this.me.x, this.me.y + (this.me.crouch && !myP.v ? 0.95 : 1.4), this.me.z);
    // v27: pasażer zamkniętego pojazdu strzela przez okno swojej burty (z ramion wychylonych na zewnątrz)
    const win = this.windowSeat();
    if (win) { const wp = windowPos(win.v, win.v.def, win.seat, 0.45); o.set(wp.x, wp.y + 0.15, wp.z); }
    // v54: pocisk wylatuje z lufy. Tylko gdy cel jest tuż przed postacią (bliżej niż koniec lufy), liczy się tor od tułowia; z okna auta – jak dotąd.
    const mz = w.melee ? null : this.muzzleOf(myP);
    if (mz && !win && !myP.v && o.distanceTo(aim) > o.distanceTo(mz) + 1.2) o.copy(mz);
    const d = _p.copy(aim).sub(o).normalize();
    if (w.melee) { d.set(Math.sin(this.camYaw), -0.1, Math.cos(this.camYaw)).normalize(); }
    if (win && !windowAimOk(win.v, win.side, d.x, d.z)) { this.lastShotT = now - w.fireInterval + 0.1; if (!w.melee) this.localMag++; if (now - (this.winWarn || 0) > 4) { this.winWarn = now; this.hud.feed({ kind: 'error', text: 'Z tego okna tam nie wycelujesz – obróć kamerę w stronę swojej strony auta.' }); } return; }
    if (win) this.winUntil = now + (CONFIG.windowOutSec ?? 2.5);
    this.net.send({ t: 'shoot', ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z, ads: this.zoom > 0.6 ? 1 : 0, vt: this.viewT ?? undefined }); // vt (v67): z jakiej chwili są postacie na ekranie
    if (!w.melee) { // odrzut: kamera lekko podskakuje (mniej przy celowaniu)
      const kick = Math.min(0.05, 0.006 + w.damage * 0.0004) * (this.zoom > 0.6 ? 0.5 : 1);
      this.camPitch = Math.max((this.fpOn ? PITCH.first : PITCH.third)[0], this.camPitch - kick); this.camYaw += (Math.random() - 0.5) * kick * 0.4;
    }
    if (myP) { if (w.melee) myP.melee = 1; else myP.recoil = 1; }
    sfx.playShot(w.id, 1);
    const s = mz || o;
    if (!w.melee) this.effects.muzzle(s.x, s.y, s.z);
    if (!w.melee) this.addTracer([s.x, s.y, s.z], [o.x + d.x * Math.min(w.range, o.distanceTo(aim)), o.y + d.y * Math.min(w.range, o.distanceTo(aim)), o.z + d.z * Math.min(w.range, o.distanceTo(aim))]);
    if (!w.melee && this.localMag <= 0) setTimeout(() => this.reload(), 150);
  }

  // v54: koniec lufy broni trzymanej przez gracza (punkt błysku z modelu) albo null, gdy postaci lub broni nie widać
  muzzleOf(p) {
    const f = p?.obj?.visible && p.obj.userData.weapon?.userData.flash;
    return f ? f.getWorldPosition(new THREE.Vector3()) : null;
  }

  // v27: moje miejsce pasażera przy oknie (zamknięty pojazd, nie kierowca) albo null
  windowSeat() {
    const myP = this.players.get(this.myId), v = this.myVehicle;
    if (!myP || !v || v.drv === this.myId) return null;
    const seat = (v.occ || []).indexOf(this.myId);
    if (!canWindowShoot(v.def, seat)) return null;
    return { v, seat, side: windowSeat(v.def, seat).side };
  }
  // czy pasażer (gracz p) jest wychylony przez okno – ja: celuję (PPM) albo niedawno strzelałem; inni: flaga z serwera
  leaningOut(p, now) {
    if (p.id !== this.myId) return !!p.wo;
    return !!this.windowSeat() && (this.aiming || now < (this.winUntil || 0));
  }

  // v50: wysokość fali w punkcie (0 na lądzie i przed startem rundy) – ta sama, którą liczy serwer
  seaTime() { return this.roundT0 == null ? null : this.gameSec() - this.roundT0; }
  seaY(x, z) { const t = this.seaTime(); return t == null ? 0 : waveHeight(this.map, x, z, t); }

  // Punkt celowania: pierwsze trafienie promienia z kamery (budynki, wrogowie, pojazdy).
  aimPoint(o, d, start, range) {
    let best = start + range, deep = 0, drop = 0; const seen = new Set(); // auta, w których celujemy w człowieka za szybą
    let aimed = -1; const ex = o.x + d.x * best, ez = o.z + d.z * best;
    for (const c of collidersInBox(this.map, Math.min(o.x, ex), Math.min(o.z, ez), Math.max(o.x, ex), Math.max(o.z, ez))) {
      if (c.fence) continue; // v45: jak na serwerze
      const t = rayCollider(o.x, o.y, o.z, d.x, d.y, d.z, c);
      if (t > start && t < best) best = t;
    }
    for (const p of this.players.values()) {
      if (this.same(p) || p.st === 'jailed') continue;
      const pv = p.v && this.vehicles.get(p.v);
      if (pv && pv.def.kind !== 'moto' && !pv.def.open) { // w aucie chroni karoseria (jak na serwerze) – chyba że wychyla się przez okno (v27)
        const seat = (pv.occ || []).indexOf(p.id);
        if (!p.wo || !canWindowShoot(pv.def, seat)) { // v50: człowiek widoczny przez szybę (albo na pokładzie łodzi)
          const h = seatHit(pv.def, pv.def.kind === 'boat' ? { x: pv.x, z: pv.z, yaw: pv.yaw, y: pv.y + (pv.lift || 0) } : { x: pv.x, y: pv.y + (pv.lift || 0), z: pv.z, yaw: pv.yaw }, seat, o.x, o.y, o.z, d.x, d.y, d.z);
          if (h && h.t > start && h.t < best) { best = h.t; seen.add(pv.id); deep = aimed = h.t; drop = pv.def.kind === 'boat' ? 0 : pv.lift || 0; }
          continue;
        }
        const wp = windowPos(pv, pv.def, seat, 0.2);
        const t = rayCapsuleY(o.x, o.y, o.z, d.x, d.y, d.z, wp.x, wp.y - 0.35, wp.y + 0.45, wp.z, CONFIG.hitBoxR * 0.75);
        if (t > start && t < best) best = t;
        continue;
      }
      // ta sama pionowa kapsuła co na serwerze (v20b) – wcześniej kula 0,9 m: celownik „przelatywał” przez nogi i głowę
      const cr = p.cr && !p.v, lift = (pv ? pv.lift : p.footLift) || 0, y0 = p.y + lift + (p.v ? 0.4 : isSwimming(this.map, p) ? this.seaY(p.x, p.z) : 0);
      let t = rayCapsuleY(o.x, o.y, o.z, d.x, d.y, d.z, p.x, y0 + (cr ? 0.45 : 0.5), y0 + (cr ? 0.6 : 1.25), p.z, cr ? CONFIG.hitBoxCrouchR : CONFIG.hitBoxR);
      if (cr && t < 0) t = crouchHead({ x: p.x, y: y0, z: p.z, yaw: p.yaw }, o.x, o.y, o.z, d.x, d.y, d.z);
      // v67: celujemy w samo ciało, a nie w brzeg hitboxa – pocisk z lufy trafia tam, gdzie celownik
      if (t > start && t < best) { best = aimed = t; deep = Math.max(t, ((p.x - o.x) * d.x + (p.z - o.z) * d.z) / (d.x * d.x + d.z * d.z || 1)); drop = lift; }
    }
    for (const p of this.npcs.livePeds(this.gameSec())) { // v70: przechodnie też są celem
      const lift = p.footLift || 0, down = p.st === PED.DOWN, t = rayPed(p.x, p.y + lift, p.z, down, p.yaw + p.fall.dir, o.x, o.y, o.z, d.x, d.y, d.z);
      if (t > start && t < best) { best = aimed = t; deep = down ? t : Math.max(t, ((p.x - o.x) * d.x + (p.z - o.z) * d.z) / (d.x * d.x + d.z * d.z || 1)); drop = lift; }
    }
    for (const v of this.vehicles.values()) {
      // jak na serwerze: liczy się drużyna kierowcy (skradzione auta), a bez niego – właściciela
      if (this.ownVehicle(v) || seen.has(v.id)) continue;
      const t = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, v.x, v.y + (v.def.kind === 'heli' ? 2 : 0.9), v.z, vehicleRadius(v.def) * (v.def.kind === 'moto' ? 0.6 : 0.85));
      if (t > start && t < best) best = t;
    }
    for (let t = start; t < best; t += 2) { // teren
      if (o.y + d.y * t < groundAt(this.map, o.x + d.x * t, o.z + d.z * t, this.me.y)) { best = Math.max(start, t - 1); break; }
    }
    if (best !== aimed) return _a.copy(o).addScaledVector(d, best);
    _a.copy(o).addScaledVector(d, deep); _a.y -= drop; return _a; // drop: na chodniku i asfalcie postać i auto są rysowane kilka cm wyżej, niż stoją na serwerze (v62)
  }

  // Pionowa kolumna światła nad miejscem zdarzenia (widoczna z daleka).
  addBeacon(ev) {
    const color = ev.kind === 'camera' ? 0xfacc15 : ev.kind === 'spot' ? 0xfde68a : 0xef4444;
    const m = new THREE.Mesh(this.beaconGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.position.set(ev.x, heightAt(this.map, ev.x, ev.z) + 80, ev.z);
    this.scene.add(m);
    this.beacons.push({ m, src: ev.src, until: this.gameSec() + Math.min(ev.ttl || 12, 30) });
  }

  addTracer(a, b) {
    const t = this.tracerPool[this.tracerK++ % TRACERS], pa = t.line.geometry.attributes.position;
    pa.setXYZ(0, a[0], a[1], a[2]); pa.setXYZ(1, b[0], b[1], b[2]); pa.needsUpdate = true;
    t.line.visible = true; t.until = this.gameSec() + 0.07;
  }

  // ---------------------------------------------------------------- pętla
  loop() {
    if (!this.alive) return;
    requestAnimationFrame(this.loop);
    const nowMs = performance.now();
    const frame = nowMs - this.lastFrame, real = Math.min(0.05, frame / 1000); this.lastFrame = nowMs;
    const k = slowK(this.endLeft(nowMs), this.setup.endSlowSec), dt = real * k; // v66: pod koniec gry świat zwalnia
    this.lag += frame * (1 - k); this.frameSec = frame / 1000; // bez limitu 0,05 s – przy małej liczbie klatek auto też ma zdążyć wyhamować
    const now = (nowMs - this.lag) / 1000;
    VIEW.k = Math.tan(70 * Math.PI / 360) / Math.tan(this.camera.fov * Math.PI / 360); // luneta
    this.stepDoor(real);
    if (this.snap) this.step(dt, now, real);
    for (const m of this.world.animated) if (m.userData.sh) m.userData.sh.uniforms.time.value = now;
    SWAY_TIME.value = now; SKY_TIME.value = now; if (this.roundT0 != null) setTrafficTime(now - this.roundT0);
    const t1 = performance.now();
    this.renderer.info.reset();
    this.autoQuality(nowMs / 1000); // przed rysowaniem: zmiana rozdzielczości czyści płótno, więc po rysowaniu dawała czarną klatkę
    this.cctv.renderWall(now); // v45: monitory w pokoju monitoringu
    this.fx.render();
    const t2 = performance.now();
    this.perf.frame(t1 - nowMs, t2 - t1);
  }

  // v52: gdy poziom jakości jest już dobrany, a nadal brakuje FPS, tryb automatyczny zmniejsza samą rozdzielczość obrazu 3D
  // (najwyżej do 70%). Jeżeli to nie pomaga (hamuje procesor, nie karta), wraca do pełnej i więcej nie próbuje.
  autoScale(now) {
    const S = this.scaler ||= { t: now, from: 0, off: false, up: 20 }; if (S.off || document.hidden || (this.autoChecks ?? 0) < 3) { S.t = now; return; }
    if (now - S.t < 4) return;
    const fps = this.perf.avgFps(3), k = this.fx.scale, set = (v) => { this.fx.setScale(+v.toFixed(2)); this.effects.resize(window.innerHeight * this.renderer.getPixelRatio(), this.camera.fov); this.mood.resize(window.innerHeight * this.renderer.getPixelRatio(), this.camera.fov); S.t = now; };
    if (S.from) { const gain = fps / S.from; S.from = 0; if (gain < 1.04) { set(1); S.off = true; return; } }
    if (fps > 0 && fps < 45 && k > 0.7) { S.from = fps; S.up = Math.min(120, S.up * 2); set(Math.max(0.7, k - 0.1)); }
    else if (fps > 57 && k < 1 && now - S.t > S.up) set(Math.min(1, k + 0.1));
  }
  // Tryb automatyczny: po starcie mierzymy FPS i w razie potrzeby obniżamy (albo podnosimy) jakość.
  autoQuality(now) {
    if (getQualityMode() !== 'auto') { this.fx.setScale(1); return; }
    if (!this.snap) return;
    this.autoScale(now);
    if (!this.autoT) { this.autoT = now; this.autoChecks = 0; return; }
    if (now - this.autoT < 8 || this.autoChecks >= 3 || document.hidden) return;
    const fps = this.perf.avgFps(5);
    this.autoT = now; this.autoChecks++;
    const i = QUALITY.indexOf(this.quality);
    let q = this.quality;
    if (fps > 0 && fps < 32 && i > 0) q = QUALITY[i - 1];
    else if (fps > 58 && i < QUALITY.length - 1 && this.autoChecks === 1) q = QUALITY[i + 1];
    if (q === this.quality) { this.autoChecks = 3; return; }
    setAutoLevel(q); this.applyQuality(q);
    const el = document.createElement('div'); el.className = 'toast';
    el.textContent = `Grafika automatycznie: ${QUALITY_PL[q]} (${Math.round(fps)} FPS). Zmienisz w Ustawieniach lub klawiszem ‹quality›.`;
    $('toasts')?.appendChild(el); setTimeout(() => el.remove(), 4500);
  }

  // v66: w ostatnich sekundach auta, motocykle i łodzie same hamują – równo do zera w chwili końca gry
  endBrake(inp, def) {
    const left = this.endLeft(); if (left == null || left >= this.setup.endSlowSec || isAir(def)) return;
    const L = this.local, f = brakeK(left, this.frameSec); inp.throttle = 0;
    L.speed = (L.speed || 0) * f; if (L.vx != null) { L.vx *= f; L.vz *= f; }
  }

  input() {
    const on = (id) => (isHeld(this.keys, id) ? 1 : 0);
    const f = on('fwd') - on('back'), r = on('right') - on('left');
    const ads = this.aiming && !this.driving ? 0.55 : 1; // celując idziemy wolniej i bez sprintu
    return {
      f: f * ads, r: r * ads, yaw: this.camYaw, sprint: ads === 1 && !!on('sprint'),
      throttle: f, steer: r, brake: !!on('brake'),
      jump: this.jumpQueued, roll: this.rollQueued, crouch: this.crouched && !this.myVehicle,
      up: on('up') - on('down'),
      strafe: on('strafeR') - on('strafeL'),
    };
  }

  // v68: w wodzie ciało płynie tam, dokąd się rusza (także do tyłu i w bok); w miejscu wraca przodem za kamerą
  swimYaw(dt, myP) {
    const M = this.me, go = M.speed > 0.7 && M.moveYaw != null && !(myP.melee > 0), d = wrapAngle((go ? M.moveYaw : this.camYaw) - M.yaw);
    return wrapAngle(M.yaw + d * (1 - Math.exp(-(go ? 5 : 3) * dt)));
  }
  // W tańcu postać stoi przodem tam, gdzie zaczęła, a kamerą można ją obejrzeć z każdej strony; potem szybko odwraca się za kamerą.
  danceYaw(dt) {
    if (this.dancing) { this.danceTurn = true; return this.me.yaw; }
    if (!this.danceTurn) return this.camYaw;
    const d = wrapAngle(this.camYaw - this.me.yaw); if (Math.abs(d) < 0.06 || this.mouseDown || this.aiming) { this.danceTurn = false; return this.camYaw; }
    return wrapAngle(this.me.yaw + d * (1 - Math.exp(-18 * dt)));
  }
  // v68: przewrót – swój z fizyki, cudzy liczony od chwili, w której przyszedł (p.ro = kierunek w świecie)
  rollOf(p, isMe, now) {
    if (isMe) { const R = this.me.dodge; return R ? { u: R.t / ROLL_SEC, turn: wrapAngle(R.dir - this.me.yaw) } : null; }
    if (p.ro == null) { p.rollAt = null; return null; }
    p.rollAt ??= now; return { u: Math.min(1, (now - p.rollAt) / ROLL_SEC), turn: wrapAngle(p.ro - p.yaw) };
  }

  // Taniec: tylko stojąc na ziemi z wolnymi rękami. Przerywa go ruch, broń, trafienie i każda inna czynność.
  canDance() {
    const M = this.me, S = this.snap?.me;
    return S?.st === 'alive' && !(S.stun > 0) && !this.myVehicle && !this.boarding && !this.bail && !this.doorRun.on && this.gameSec() >= (this.lockUntil || 0)
      && !M.swim && !M.glide && !M.fall && !M.ladder && !M.perch && !M.dodge && !(M.jh > 0.05) && !this.rotex.carrying() && this.kombajn.hauling() == null;
  }
  stepDance(inp, myP) {
    if (this.dancing && (!this.canDance() || inp.f || inp.r || inp.jump || inp.roll || inp.crouch || this.mouseDown || this.aiming || (myP?.hurtAt ?? -9) > this.danceFrom)) this.dancing = false;
  }
  // Chwila tańca liczona od zegara serwera, więc tańczący obok siebie ruszają się równo; na końcu rundy zwalnia jak reszta gry.
  danceTime(now) {
    if (this.danceOff == null) { const s = this.clock.now(performance.now()); if (s == null) return now; this.danceOff = s - now; }
    return now + this.danceOff;
  }

  // v70: powalony pada w stronę ciosu; broń zostaje w dłoni, dopóki nie uderzy o ziemię
  fallOf(p, now) {
    if (p.st !== 'downed') return null;
    const t = now - (p.downAt ?? -9), F = p.fall ||= { seed: [...p.id].reduce((a, c) => a + c.charCodeAt(0), 0) }; F.t = t; F.dir = p.fd == null ? Math.PI : wrapAngle(p.fd - p.yaw); F.shot = !!p.fs;
    if (p.thud && t > 0.66) { p.thud = false; const d = Math.hypot(p.x - this.me.x, p.z - this.me.z); if (!p.v && d < 40) { sfx.playThud(0.7 * (1 - d / 40)); this.effects.dust(p.x, p.y, p.z, { n: 3, size: 0.8, col: 0xb8b0a0 }); } }
    return F;
  }

  step(dt, now, real = dt) { // real – prawdziwy czas klatki (kamera, HUD, wysyłka), dt i now – czas świata gry
    const myP = this.players.get(this.myId);
    const meS = this.snap.me;
    const stunned = meS.stun > 0;
    const inp = this.shop.open || this.inv.open || this.laptop.open || this.cctv.on || stunned ? { f: 0, r: 0, yaw: this.camYaw, throttle: 0, steer: 0, up: 0, strafe: 0 } : this.input();
    inp.wet = this.rainNow.k; // v36: mokra droga
    const sea = inp.sea = this.seaTime(); if (sea != null) SEA_TIME.value = sea; // v50: fale
    if (this.boarding) Object.assign(inp, { throttle: 0, steer: 0, f: 0, r: 0 }); // v50: najpierw trzeba wsiąść
    if (now < (this.lockUntil || 0)) Object.assign(inp, { f: 0, r: 0, jump: false, roll: false, crouch: false }); // v68: wysiada
    let myVeh = this.myVehicle, face = null; if (myVeh || meS.st !== 'alive') { this.bail = null; this.doorRun.cancel(); }
    this.jumpQueued = this.rollQueued = false;
    if (myVeh || this.bail || meS.st !== 'alive') { this.me.dodge = null; inp.roll = false; }
    this.stepDance(inp, myP);
    if (meS.st === 'downed') this.me.sta = STAMINA.max;
    if (this.crouched && (inp.sprint || myVeh || meS.st !== 'alive' && meS.st !== 'jailed')) this.crouched = false;

    // --- ruch lokalny ---
    if (myP && meS.st === 'alive') {
      if (myVeh) this.me.ladder = this.me.perch = null;
      if (this.driving) {
        const def = myVeh.def || VEHICLE_BY_ID[myVeh.d]; // v25: z tuningiem silnika
        this.local.defId = myVeh.d;
        const px = this.local.x, pz = this.local.z, wasWet = this.local.splash;
        inp.dead = !!myVeh.fl; // v46: zalany silnik
        this.kombajn.towInput(inp); // v50: przyczepka
        inp.nitro = this.nitro.active(myVeh.id, now);
        this.endBrake(inp, def);
        const impact = stepVehicle(this.local, def, inp, dt, this.map);
        if (def.tipper && (myVeh.tp || 0) > 0.05 && Math.abs(this.local.speed) > 2.5) { // podniesiona paka: tylko powolutku
          const f = 2.5 / Math.abs(this.local.speed); this.local.speed *= f; if (this.local.vx != null) { this.local.vx *= f; this.local.vz *= f; }
        }
        if (this.blockedBase(px, pz, this.local.x, this.local.z, now)) { this.local.x = px; this.local.z = pz; this.local.vx = 0; this.local.vz = 0; this.local.speed = 0; }
        this.vehicleCollisions(def, now);
        this.kombajn.tow(dt, now, def, inp);
        if (def.kind === 'plane' && impact >= PLANE_CRASH) { // v19: rozbity samolot – wybuch liczy serwer
          if (!this.planeCrashSent || now - this.planeCrashSent > 1) { this.planeCrashSent = now; this.net.send({ t: 'crash', impact: PLANE_CRASH }); this.shake = 1; }
          this.local.speed = 0; this.local.vy = 0;
        } else if (impact > 2.5) this.onCrash(impact, now, this.local.x, this.local.z);
        if (this.local.splash && !wasWet) this.splashFx(this.local, Math.abs(this.local.speed));
        if (this.local.slam > 1.6) { // v50: łódź opadła z fali
          const k = Math.min(1, this.local.slam / 6), s = Math.sin(this.local.yaw), c = Math.cos(this.local.yaw); sfx.playSplash(0.25 + k * 0.6); this.shake = Math.max(this.shake, 0.08 + k * 0.25);
          for (let i = 0; i < 8 + k * 14; i++) { const q = i % 2 ? 1 : -1; this.effects.spray(this.local.x + s * 1.8 + c * q, this.local.y + 0.3, this.local.z + c * 1.8 - s * q, c * q * (2 + Math.random() * 4) + s * 3, -s * q * (2 + Math.random() * 4) + c * 3); }
        }
        if (this.local.land > 2) this.onLanding(this.local.land, now); // v38: lądowanie po skoku
        this.local.land = 0;
        if (this.local.whLand > 0.8) sfx.playThud(Math.min(0.7, this.local.whLand * 0.2)); // v50: przednie koło opada na drogę
        this.local.whLand = 0;
        Object.assign(this.me, { x: this.local.x, y: this.local.y, z: this.local.z, yaw: this.local.yaw, speed: this.local.speed });
        // kamera wraca za pojazd, gdy nie ruszamy myszą
        if (now - this.lastMouseMove > 1.2 && Math.abs(this.local.speed) > 2) this.camYaw += wrapAngle(this.local.yaw - this.camYaw) * Math.min(1, dt * 2.5);
      } else if (myVeh) {
        Object.assign(this.me, { x: myVeh.x, y: myVeh.y, z: myVeh.z, yaw: this.camYaw }); // v27: pasażer patrzy (i celuje) za kamerą
            } else {
        const px = this.me.x, pz = this.me.z;
        this.me.canGlide = this.canGlide();
        this.me.pallet = this.rotex.carrying(); // v29: wózek paletowy – wolniej, bez skoku i kucania
        if (this.me.pallet) this.crouched = false;
        this.me.haul = this.kombajn.hauling() != null; // v44: duża rzecz w rękach – wolniej, bez skoku i biegu
        const wasSwim = this.me.swim, wasGlide = !!this.me.glide, wasFall = !!this.me.fall;
        if (!wasGlide) this.me.hang = !this.hasParaglider(); // v43: lotnia i paralotnia latają inaczej
        const gy0 = this.me.gYaw;
        face = this.bail ? this.stepBail(inp, now) : this.doorRun.step(inp, now); // v68
        stepStamina(this.me, inp, dt); // po doorRun: bieg do drzwi też zużywa staminę
        const sub = this.bail ? Math.max(1, Math.ceil(Math.hypot(inp.push.vx, inp.push.vz) * dt / 0.35)) : 1; for (let i = 0; i < sub; i++) stepFoot(this.me, inp, dt / sub, this.map);
        if (this.me.rolled) { this.me.rolled = false; sfx.playStep(isOnRoad(this.map, this.me.x, this.me.z), 1.3); } // v68
        // A/D w locie: kamera skręca razem ze skrzydłem (inaczej po puszczeniu klawisza kurs wracałby na stary)
        if (this.me.glide && wasGlide && inp.r) this.camYaw += wrapAngle(this.me.gYaw - gy0) + wrapAngle(this.me.gYaw - this.camYaw) * Math.min(1, dt * 2);
        if (this.me.swim && !wasSwim) this.splashFx(this.me, 2);
        if (this.me.glide && !wasGlide) sfx.playStep(true, 0.5);
        if (this.me.fall && !wasFall) { sfx.playHurt(); this.shake = Math.max(this.shake, 0.3); } // v20: skok z dachu bez lotni
        if (wasFall && !this.me.fall && (this.me.fellH || 0) > 10) { this.shake = 1; sfx.playThud(1); }
        if (!this.me.perch && !this.me.ladder) {
          this.pushOutOfVehicles({ x: px, z: pz });
          this.kombajn.pushOut(this.me);
          if (this.blockedBase(px, pz, this.me.x, this.me.z, now)) { this.me.x = px; this.me.z = pz; this.me.vx = 0; this.me.vz = 0; }
        }
        // v42: na drabinie przodem do szczebli; v43: w locie kierunek wyznacza skrzydło
        this.me.yaw = this.me.ladder ? this.me.moveYaw : this.me.glide && this.me.gYaw != null ? this.me.gYaw : face ?? (this.me.swim ? this.swimYaw(dt, myP) : this.danceYaw(dt));
        if (this.me.jumped) { this.me.jumped = false; sfx.playStep(true, 0.7); }
        if (this.me.landed) { sfx.playStep(true, 1.6); sfx.playThud(0.25); this.shake = Math.max(this.shake, 0.06); }
      }
    } else if (myP && meS.st === 'jailed') {
      this.me.perch = this.me.ladder = null; inp.roll = false; stepStamina(this.me, inp, dt);
      stepFoot(this.me, inp, dt, this.map);
      const j = this.map.bases.police.jail;
      this.me.x = Math.max(j.x - j.w / 2 + 1, Math.min(j.x + j.w / 2 - 1, this.me.x));
      this.me.z = Math.max(j.z - j.d / 2 + 1, Math.min(j.z + j.d / 2 - 1, this.me.z));
    }
    if (myVeh) stepStamina(this.me, {}, dt, true); // w pojeździe się odpoczywa

    // --- wysyłka stanu ---
    const sendT = performance.now() / 1000;
    if (sendT - this.lastSend >= 1 / SEND_HZ) {
      const L = this.driving ? this.local : this.me;
      const m = { t: 'st', seq: this.seq, x: +L.x.toFixed(2), y: +((L.y || 0) - (this.driving && myVeh?.def?.kind === 'boat' ? L.wY || 0 : 0)).toFixed(2), z: +L.z.toFixed(2), yaw: +L.yaw.toFixed(3), speed: +(L.speed || 0).toFixed(2), lean: +(L.lean || 0).toFixed(2), pitch: +(L.pitch || 0).toFixed(2), roll: +(L.roll || 0).toFixed(2),
        jh: this.driving ? 0 : +(this.me.jh || 0).toFixed(2), cr: !this.driving && (this.me.crouch || this.me.dodge) ? 1 : 0, ro: !this.driving && this.me.dodge ? +this.me.dodge.dir.toFixed(2) : undefined, gl: !this.driving && this.me.glide ? 1 : 0, fl: !this.driving && this.me.fall ? 1 : 0,
        wl: this.driving && this.local.wh > 0.02 ? +this.local.wh.toFixed(2) : undefined, tw: this.kombajn.reportYaw(), // v50: jedno koło / kąt przyczepki
        dn: this.dancing ? 1 : undefined,
        ld: this.me.ladder?.id, pc: this.me.perch?.i }; // v42: drabina, której się trzymam / billboard, na którego pomoście stoję
      // stojąc w miejscu nie wysyłamy tego samego co 50 ms – wystarczy raz na pół sekundy
      const sig = `${m.seq}|${m.x}|${m.y}|${m.z}|${m.yaw}|${m.speed}|${m.jh}|${m.cr}|${m.lean}|${m.pitch}|${m.roll}|${m.ld}|${m.pc}|${m.wl}|${m.tw}|${m.ro}|${m.dn}`;
      if (sig !== this.lastSt || sendT - this.lastSend >= 0.5) { this.lastSend = sendT; this.lastSt = sig; this.net.send(m); }
    }

    if (this.mouseDown && !this.cctv.on) this.tryShoot(now);
    // v27: pasażer celuje przez okno (PPM) – serwer ma wiedzieć, że jest wychylony (widać go i można go trafić)
    if (this.aiming && this.windowSeat() && now - (this.winSent || 0) > 0.3) { this.winSent = now; this.net.send({ t: 'win', on: 1, yaw: +this.camYaw.toFixed(2) }); }

    // --- interpolacja innych ---
    // interpolacja: rysujemy stan sprzed INTERP_DELAY (między dwoma snapshotami serwera)
    const srvNow = this.clock.now(performance.now()), rt = srvNow == null ? null : srvNow - INTERP_DELAY; this.viewT = rt;
    const a = 1 - Math.exp(-dt * 14);
    const cam = this.camera.position;
    for (const v of this.vehicles.values()) {
      const mine = this.driving && v.id === this.local.vid;
      if (mine) { Object.assign(v, { x: this.local.x, y: this.local.y, z: this.local.z, yaw: this.local.yaw, ln: this.local.lean || 0, pt: this.local.pitch || 0, rl: this.local.roll || 0, s: this.local.speed, wl: this.local.wh || 0 }); }
      else if (rt != null && v.track.sample(rt, _s)) { v.x = _s.x; v.y = _s.y; v.z = _s.z; v.yaw = _s.yaw; }
      else { v.x += (v.tx - v.x) * a; v.y += (v.ty - v.y) * a; v.z += (v.tz - v.z) * a; v.yaw += wrapAngle(v.tyaw - v.yaw) * a; }
      if (!mine && v.leftAt) { const L = v.leftAt; v.leftAt = null; if (Math.hypot(L.x - v.x, L.z - v.z) < 12) v.fade = { x: L.x - v.x, z: L.z - v.z, yaw: wrapAngle(L.yaw - v.yaw), k: 1 }; }
      if (!mine && (v.pred || v.fade)) this.slidePushed(v, dt, now);
      if (!mine) v.wl = (v.wl || 0) + ((v.twl || 0) - (v.wl || 0)) * a;
      // v46: asfalt jest narysowany kilkanaście cm nad terenem z fizyki – auto stoi na nim, a nie w nim
      const near = Math.hypot(v.x - cam.x, v.z - cam.z) < 90, air = this.alt(v) > 0.3;
      const wet = v.def.kind === 'boat' || v.fl, W = v.def.kind === 'boat' && sea != null ? hullOnWave(this.map, v.x, v.z, v.yaw, sea) : null; // v50: łodzie i zalane auta na fali
      const lift = wet ? (W ? W.y : this.seaY(v.x, v.z)) : air || v.def.kind === 'plane' ? 0 : near || v.lift == null ? roadLift(this.map, v.x, v.z) : v.lift;
      v.lift = wet && mine && W ? 0 : v.lift == null || wet ? lift : v.lift + (lift - v.lift) * Math.min(1, dt * 12); // mój y łodzi ma już falę w sobie
      v.obj.position.set(v.x, v.y + v.lift, v.z); v.obj.rotation.y = v.yaw;
      // koła, syreny, wirniki: z bliska co klatkę, z daleka rzadziej
      if (W) { const k = mine ? this.local : { wPitch: W.pitch, wRoll: W.roll }; v.wP = k.wPitch || 0; v.wR = k.wRoll || 0; }
      const gm = v.gb | (v.leanMask || 0); setGlass(v.obj, gm); v.leanMask = 0; // v52: czarne szyby – do środka zagląda się tylko przez wybitą szybę, opuszczone okno albo otwarte drzwi
      v.seeIn = !!gm || !!v.doorSw || !!v.boardN; v.boardN = 0; vehicleDetail(v.obj, Math.hypot(v.x - cam.x, v.z - cam.z), v.seeIn);
      this.nitroFx(v, now);
      if (v.doorSw) { const t = (now - v.doorSw.t0) / 0.75; setDoor(v.obj, v.doorSw.k, t >= 1 ? 0 : Math.sin(Math.PI * Math.sqrt(Math.max(0, t)))); if (t >= 1) v.doorSw = null; }
      v.animAcc += dt;
      if (mine || W && near || v.animAcc >= animStep(Math.hypot(v.x - cam.x, v.z - cam.z))) {
        animateVehicle(v.obj, v.def, v.animAcc, now, { ground: near && !air && !v.fl ? this.surfaceY : null, speed: v.s, siren: v.sir, alt: this.alt(v), lean: v.ln, pitch: (v.pt || 0) + (v.wP || 0), roll: (v.rl || 0) + (v.wR || 0), driven: !!v.drv, locked: !!v.lk, wheelie: v.wl, steer: mine ? (this.local.st ?? inp.steer ?? 0) * 0.45 : 0, sus: mine ? this.local.sus || 0 : v.def.kind === 'car' || v.def.kind === 'moto' ? 0 : undefined });
        v.animAcc = 0;
      }
    }
    this.boarding = null; this.fpOn = this.firstNow(myP);
    for (const p of this.players.values()) {
      const isMe = p.id === this.myId;
      if (isMe && (meS.st === 'alive' || meS.st === 'jailed')) { p.x = this.me.x; p.y = this.me.y; p.z = this.me.z; p.yaw = this.me.yaw; }
      else if (rt != null && p.track.sample(rt, _s)) { p.x = _s.x; p.y = _s.y; p.z = _s.z; p.yaw = _s.yaw; }
      else { p.x += (p.tx - p.x) * a; p.y += (p.ty - p.y) * a; p.z += (p.tz - p.z) * a; p.yaw += wrapAngle(p.tyaw - p.yaw) * a; }
      const veh = p.v ? this.vehicles.get(p.v) : null;
      const vdef = veh?.def;
      const seatI = veh ? (veh.occ || []).indexOf(p.id) : -1;
      const lean = !!veh && canWindowShoot(vdef, seatI) && this.leaningOut(p, now); // v27: wychylony przez okno
      // v50: ludzi widać w środku; wsiadanie i wysiadanie z animacją
      const rides = !!veh && (vdef.kind === 'moto' || vdef.open), inside = !!veh && !lean && !rides && showsSeats(vdef) && !!seatPos(vdef, seatI);
      if (p.pv !== p.v && (!veh || seatI >= 0)) {
        const old = p.pv && this.vehicles.get(p.pv), out = !veh && old && p.st === 'alive', bail = out && (isMe ? this.bail : p.bl), to = isMe ? this.me : { x: p.tx, z: p.tz };
        if (out && !bail && Math.hypot(old.x - cam.x, old.z - cam.z) < 130) p.alight = startAlighting(p, old, p.pSeat || 0, now, to);
        if (out && !p.alight && old.obj.userData.doors?.[(p.pSeat || 0) % 2]) old.doorSw = { k: (p.pSeat || 0) % 2, t0: now };
        if (bail) { // v68: z fotela od razu w koziołki – pozycja przechodzi płynnie
          p.tumble = { t0: now, dur: isMe ? bail.dur : bail }; const o = p.obj.position, d = { x: o.x - to.x, y: 0, z: o.z - to.z, k: 1 }; if (Math.hypot(d.x, d.z) < 6) p.stepOff = d;
        }
        p.board = (inside || rides) && p.pv === null ? startBoarding(p, veh, seatI, now) : null; if (isMe) this.camFrom = p.board ? { x: this.camMe?.x ?? p.obj.position.x, y: this.camMe?.y ?? p.obj.position.y, z: this.camMe?.z ?? p.obj.position.z, t0: now, len: p.board.end } : out && Math.hypot(old.x - this.me.x, old.z - this.me.z) < 8 ? { x: old.x, y: old.y, z: old.z, t0: now, len: OUT, car: true } : null;
        p.pv = p.v || null; p.pSeat = seatI;
      }
      if (p.board && !inside && !(rides && p.board.ride)) { if (veh && p.board.k != null) setDoor(veh.obj, p.board.k, 0); p.board = null; }
      if (p.alight && (veh || p.st !== 'alive' || !this.vehicles.has(p.alight.v.id))) p.alight = null;
      if (p.tumble && (veh || p.st !== 'alive' || now - p.tumble.t0 > p.tumble.dur || isMe && !this.bail)) p.tumble = null;
      if (lean && vdef.kind === 'car') veh.leanMask = (veh.leanMask || 0) | (1 << (seatI === 1 ? PANE.FR : seatI % 2 ? PANE.RR : PANE.RL)); // wychylony = szyba opuszczona
      const hidden = veh && !rides && !lean && (!inside || Math.hypot(veh.x - cam.x, veh.z - cam.z) > 130);
      let bp = null, mp = null; if (!inside) resetScale(p.obj);
      if (p.board) veh.boardN = 1;
      if (p.alight && !p.alight.ride) p.alight.v.boardN = 1;
      p.obj.visible = !hidden; const inDark = inside && !p.board && vdef.kind !== 'boat' && !veh.seeIn; if (p.obj.userData.model) p.obj.userData.model.visible = !inDark; // nazwa kolegi nad autem zostaje
      if (lean) {
        // stoi w aucie wychylony przez okno: biodra na parapecie, tułów przechylony na zewnątrz burty i obrócony
        // w stronę celu, nogi zostają w środku (schowane w karoserii). Obrót = yaw auta · przechył · obrót do celu.
        const ws = windowSeat(vdef, seatI), wp = windowPos(veh, vdef, seatI, -0.15);
        const aimYaw = isMe ? this.camYaw : p.yaw;
        const rel = wrapAngle(aimYaw - veh.yaw), out = -ws.side * Math.PI / 2; // kierunek „na zewnątrz” względem przodu auta
        const relC = out + Math.max(-1.45, Math.min(1.45, wrapAngle(rel - out)));
        const roll = ws.side * 0.5, HIP = 0.95, k = HIP * Math.sin(roll);
        p.obj.position.set(wp.x + Math.cos(veh.yaw) * k, veh.y + ws.y - 0.35 - HIP * Math.cos(roll), wp.z - Math.sin(veh.yaw) * k);
        p.obj.quaternion.setFromAxisAngle(_Y, veh.yaw).multiply(_qa.setFromAxisAngle(_Z, roll)).multiply(_qb.setFromAxisAngle(_Y, relC));
      } else if (inside) {
        if (p.board) { bp = boardingPose(p, veh, p.board, now, (open) => { const d = Math.hypot(veh.x - cam.x, veh.z - cam.z); if (d < 40) sfx.playDoor((open ? 0.35 : 1) * (1 - d / 40), veh); }); if (!bp) p.board = null; else if (isMe) this.boarding = p.board; }
        if (!bp) seatCharacter(p.obj, veh, seatI);
      } else if (rides) { // motocykl / traktor bez kabiny: kierowca widoczny
        const seat = (veh.occ || []).indexOf(p.id);
        const sz = veh.obj.userData.seatZ ?? -0.3; // punkt siodła z modelu (z tyłu za bakiem)
        const back = seat > 0 ? sz - 0.32 : sz + 0.02;
        const glb = p.obj.userData.glb;
        // v38: kierowca pochyla się razem z maszyną (podjazdy, skoki), siedzi dokładnie na siodle
        p.obj.quaternion.setFromAxisAngle(_Y, veh.yaw).multiply(_qa.setFromAxisAngle(_X, (veh.pt || 0) - (veh.wl || 0))).multiply(_qb.setFromAxisAngle(_Z, veh.ln || veh.rl || 0));
        const bp = veh.obj.userData.body?.position, bz = bp?.z || 0; // v50: na jednym kole nadwozie jest przesunięte
        p.obj.position.set(0, (veh.obj.userData.seatY || 0.6) - (glb ? HUMAN_SIT_PELVIS : 0.55), back).applyQuaternion(p.obj.quaternion);
        p.obj.position.x += veh.x + Math.sin(veh.yaw) * bz; p.obj.position.y += veh.y + (veh.lift || 0) + (bp?.y || 0); p.obj.position.z += veh.z + Math.cos(veh.yaw) * bz;
        if (p.board) { mp = mountPose(p, veh, p.board, now); if (!mp) p.board = null; else if (isMe) this.boarding = p.board; }
      } else {
        const sw = isSwimming(this.map, p);
        p.obj.position.set(p.x, p.y + easeLift(p, sw || p.onLadder ? 0 : this.floorLift(p.x, p.y, p.z), dt) + (sw ? this.seaY(p.x, p.z) : 0), p.z); p.obj.rotation.set(0, p.yaw, 0);
        this.ladderStep(p, isMe, dt);
        if (p.alight) { const y = p.obj.position.y; bp = alightingPose(p, p.alight, now, y, () => { if (Math.hypot(p.x - cam.x, p.z - cam.z) < 40) sfx.playThud(0.15); }); if (!bp) p.alight = null; }
      }
      if (mp) bp = mp;
      // v19: paralotnia, v20: lotnia (delta) – zależnie od tego, czym gracz leci
      const gl = !veh && (isMe ? !!this.me.glide : !!p.gl), hang = gl && (isMe ? !!this.me.hang : p.gl === 2);
      if (gl) this.tiltGlider(p, isMe, hang, dt); else p.gB = p.gP = p.gR = 0;
      const wid = isMe ? meS.cur : p.w, dance = !veh && !gl && p.st === 'alive' && (isMe ? this.dancing : p.dn) && !(p.recoil > 0 || p.melee > 0) ? { t: this.danceTime(now) } : null;
      // v55: drabina – obie ręce na szczeblach; gdy strzela, bije albo celuje, bierze broń do rąk jak dotąd
      if (p.recoil > 0 || p.melee > 0 || isMe && this.aiming) p.armsT = now;
      const L = !veh && !gl && p.st === 'alive' && p.onLadder && now - (p.armsT ?? -9) > 0.9 ? p.onLadder : null;
      const climb = bp?.edge ? { edge: bp.edge } : L ? { h: p.y - L.y0, top: L.y1 - L.y0, d: L.d, r0: L.r0, rs: L.rs, rail: L.rail } : null;
      const w = WEAPON_BY_ID[wid];
      const fall = this.fallOf(p, now), hurt = p.hurtAt ? Math.max(0, 1 - (now - p.hurtAt) / 0.35) : 0;
      setCharacterWeapon(p.obj, fall?.t > 0.66 || dance || gl || inside || climb || p.alight || p.tumble || bp || (!veh && isSwimming(this.map, p) && !(p.melee > 0 && wid === 'crowbar')) || this.rotex.carrierIds().has(p.id) || this.kombajn.carrierIds().has(p.id) ? null : w ? w.model : ITEM_BY_ID[wid]?.model || null); // v29: z wózkiem – ręce na dyszlu
      p.recoil = Math.max(0, (p.recoil || 0) - dt * 8);
      p.melee = Math.max(0, (p.melee || 0) - dt * 3);
      const reloadLeft = isMe ? this.reloadingUntil - now : (p.rl ? 1 : -1);
      const reloadPhase = isMe ? (reloadLeft > 0 && w ? 1 - reloadLeft / w.reload : -1) : (p.rl ? (now * 0.6) % 1 : -1);
      const spd = isMe ? Math.hypot(this.me.speed || 0) : p.s || 0;
      // kierunek ruchu względem kierunku patrzenia (dla skrętu nóg przy ruchu w bok / do tyłu)
      let turn = 0;
      if (isMe) turn = spd > 0.5 && this.me.moveYaw != null ? wrapAngle(this.me.moveYaw - this.me.yaw) : 0;
      else {
        const mx = p.x - (p.lx ?? p.x), mz = p.z - (p.lz ?? p.z);
        if (Math.hypot(mx, mz) > dt * 0.5) p.mv = Math.atan2(mx, mz); else p.mv = null; // stoi albo jest na drabinie – nogi prosto
        turn = p.mv != null ? wrapAngle(p.mv - p.yaw) : 0;
      }
      p.lx = p.x; p.lz = p.z;
      const stn = isMe ? meS.stun > 0 : !!p.stn;
      const air = !veh && (isMe ? (this.me.jh || 0) > 0.05 || !!this.me.glide || !!this.me.fall : !!p.gl || !!p.fl || (p.ty - heightAt(this.map, p.tx, p.tz, p.ty)) > 0.12 && !this.map.ladders.some((L) => Math.abs(p.tx - L.x) < 0.6 && Math.abs(p.tz - L.z) < 0.6) && !this.lysy.elevated(p.tx, p.tz, p.ty));
      const swim = !veh && !gl && isSwimming(this.map, p); // v46
      const crouch = !veh && (isMe ? !!this.me.crouch : !!p.cr);
      p.animAcc += dt;
      if (!inDark && isMe || (p.obj.visible && !inDark && p.animAcc >= animStep(Math.hypot(p.x - cam.x, p.z - cam.z)))) {
        animateCharacter(p.obj, p.animAcc, { climb, dance: bp ? null : dance, speed: bp?.swim || bp?.run || (veh || bp ? 0 : spd), recoil: p.recoil, reload: reloadPhase, melee: p.melee, downed: !!fall, fall, hurt, seated: (!!veh && !lean || !!bp) && (!bp || !!bp.sit), noAim: stn || inside || !!bp || !!p.tumble, tumble: p.tumble ? (now - p.tumble.t0) / p.tumble.dur : 0, tumbleDur: p.tumble?.dur,
          car: p.alight && !p.alight.ride && bp?.sit ? 'ride' : inside && (!bp || bp.sit) ? (seatI ? 'ride' : 'drive') : null, steer: isMe && !seatI && inside ? (this.local?.st ?? inp.steer ?? 0) : 0, recline: 0.12, low: inside ? seatLow(vdef, seatI) : p.alight && !p.alight.ride ? seatLow(p.alight.v.def, p.alight.seat) : 0,
          driver: !!veh && veh.drv === p.id, crouch: crouch || !!bp?.crouch, roll: !veh && !bp && p.st === 'alive' ? this.rollOf(p, isMe, now) : null, air: air && !swim || !!bp?.air, turn: veh ? 0 : turn, fly: p.tumble ? 'tumble' : gl ? (hang ? 'hang' : 'para') : swim && p.st === 'alive' || bp?.swim ? 'swim' : null, jailed: p.st === 'jailed', pitch: isMe && (this.aiming || this.fpOn) && !lean ? this.camPitch : 0, eyes: isMe && this.fpOn, aim: isMe && this.aiming || lean, carry: !veh && (this.rotex.carrierIds().has(p.id) || this.kombajn.carrierIds().has(p.id)) });
        p.animAcc = 0;
      }
      if (stn && !veh) { p.obj.rotation.z = Math.sin(now * 40) * 0.05; p.obj.rotation.x = 0.25; }
      if (gl && !hang && !p.glider) { p.glider = buildParaglider(); p.obj.add(p.glider); }
      if (gl && hang && !p.hangGlider) { p.hangGlider = buildHangGlider(); p.obj.add(p.hangGlider); }
      if (p.glider) p.glider.visible = gl && !hang;
      if (p.hangGlider) p.hangGlider.visible = gl && hang;
      if (swim && spd > 1 && Math.random() < dt * 5) this.effects.splash(p.x + (Math.random() - 0.5), 0.02 + this.seaY(p.x, p.z), p.z + (Math.random() - 0.5));
      if (p.shadow) p.shadow.visible = !veh && !gl && !swim && !p.onLadder;
      p.spotRing.visible = !inside && this.team === 'police' && !!p.sp && p.team === 'thieves';
      p.tag.visible = !isMe && (this.same(p) || !inside && dist(p.x, p.z, this.me.x, this.me.z) < 45);
    }

    // --- świat: pierścienie napadów i fotoradary ---
    for (const [id, ring] of this.world.rings) {
      const h = this.heistByTarget.get(id);
      ring.material.color.setHex(h ? 0xef4444 : this.cooldowns[id] ? 0x6b7280 : 0xfacc15);
      ring.material.opacity = h ? 0.5 + 0.4 * Math.sin(now * 8) : 0.6;
    }
    for (const [id, light] of this.world.camLights) light.material.color.setHex((this.camFlash.get(id) || 0) > now && Math.floor(now * 12) % 2 ? 0xffffff : FLASH_OFF);

    // --- smugi pocisków ---
    for (const t of this.tracerPool) if (t.line.visible && t.until <= now) t.line.visible = false;

    for (let i = this.beacons.length - 1; i >= 0; i--) {
      const b = this.beacons[i];
      if (b.until > now) { b.m.material.opacity = 0.2 + 0.2 * Math.abs(Math.sin(now * 3)); continue; }
      this.scene.remove(b.m); b.m.material.map?.dispose(); b.m.material.dispose(); if (b.m.geometry !== this.beaconGeo) b.m.geometry.dispose();
      this.beacons.splice(i, 1);
    }

    // --- kamera ---
    this.cctv.update();
    if (this.cctv.on) this.cctv.pose(this.camera); else this.updateCamera(real);
    const eye = this.cctv.eye; // moja postać albo kamera miejska
    // trafienie mnie: czerwony błysk na krawędziach ekranu i drgnięcie kamery; przy niskim HP pulsowanie
    { const hp = this.snap.me.hp + (this.snap.me.ar || 0); // v67: razem z pancerzem
      if (this.lastHp != null && hp < this.lastHp - 0.5) { this.hurt = Math.min(1, (this.hurt || 0) + 0.35 + (this.lastHp - hp) / 60); this.shake = Math.max(this.shake, 0.25); sfx.playHurt(); }
      this.lastHp = hp; this.hurt = Math.max(0, (this.hurt || 0) - dt * 1.4);
      const low = this.snap.me.st === 'alive' && hp < 30 ? (0.35 + 0.25 * Math.sin(now * 5)) * (1 - hp / 30) : 0;
      const el = $('hurt'); if (el) el.style.opacity = Math.min(1, Math.max(this.hurt, low)).toFixed(3); }
    this.world.sky.position.copy(this.camera.position);
    this.breakables.update(dt, this.camera.position, this.world.culler.p.detailDist);
    this.world.culler.update(this.camera.position); // ukrywanie kawałków mapy poza zasięgiem widzenia
    // v35: wnętrza mają sufit; tylko w wieżowcu jubilera (własne piętra) chowamy bryłę wieży
    const room = this.roomAt(eye.x, eye.y, eye.z);
    for (const e of this.world.enterables) if (e.floorY == null) e.upper.visible = room !== e;
    this.interiors.update(this.camera.position.x, eye.y, this.camera.position.z);
    this.salonCars.update(this.camera.position, dt); this.parkedCars.update(this.camera.position); this.wrecks.update(this.camera.position);
    this.hemi.intensity += (DAY.hemi * (room && room.floorY != null ? DAY.indoor : 1 - 0.1 * RAIN.value) - this.hemi.intensity) * Math.min(1, dt * 5);
    { // słońce (i obszar cieni) podąża za kamerą; pozycja zaokrąglona, żeby cienie nie migotały
      const cp = this.camera.position, d = this.world.sunDir;
      this.camera.getWorldDirection(this._fwd || (this._fwd = new THREE.Vector3()));
      const ahead = this.sun.shadow.camera.right * 0.5; // środek obszaru cieni przed kamerą
      const T = snapToTexels(this.sun.target.position.set(cp.x + this._fwd.x * ahead, cp.y - 10, cp.z + this._fwd.z * ahead), d, this.sun.shadow.camera.right * 2 / this.sun.shadow.mapSize.x);
      this.sun.position.set(T.x + d.x * 500, T.y + d.y * 500, T.z + d.z * 500);
    }
    for (const o of this.world.spinners) {
      if (o.userData.spin) o.rotation.y += o.userData.spin * dt; if (o.userData.spinZ) o.rotation.z += o.userData.spinZ * dt;
      if (o.userData.bob) { const b = o.userData.bob; if (Math.hypot(o.position.x - cam.x, o.position.z - cam.z) > 500) continue; const W = sea == null ? null : hullOnWave(this.map, o.position.x, o.position.z, o.rotation.y, sea, 1.8, 0.9); o.position.y = b.y + (W?.y || 0) + Math.sin(now * 1.3 + b.ph) * 0.05; o.rotation.z = (W?.roll || 0) + Math.sin(now * 0.9 + b.ph) * 0.02; o.rotation.x = W?.pitch || 0; }
    }
    for (const t of this.world.waters) { t.offset.x = (now * 0.004) % 1; t.offset.y = (now * 0.0025) % 1; }
    for (const g of this.groundObjs.values()) { g.userData.spinner.rotation.y += dt * 1.5; g.userData.ring.material.opacity = 0.5 + 0.3 * Math.sin(now * 4); }
    for (const n of this.baseNpcs) {
      const d0 = dist(n.obj.position.x, n.obj.position.z, this.me.x, this.me.z);
      // kwatermistrz salutuje, gdy podchodzimy (raz na podejście)
      if (n.b.team === 'police' && d0 < 6 && !n.near) n.salT = 2.3;
      n.near = d0 < 8 && (n.near || d0 < 6); n.salT = Math.max(0, (n.salT || 0) - dt);
      // z daleka animacja rzadziej, bardzo daleko (poza zasięgiem przechodniów) wcale
      const dc = Math.hypot(n.obj.position.x - cam.x, n.obj.position.z - cam.z);
      n.obj.visible = dc < this.npcs.pedVis;
      n.acc = (n.acc || 0) + dt;
      if (n.obj.visible) personDetail(n.obj, dc);
      if (n.obj.visible && n.acc >= animStep(dc)) { animateCharacter(n.obj, n.acc, { speed: 0, recoil: 0, reload: -1, melee: 0, salute: n.salT > 0 }); n.acc = 0; }
      const want = d0 < 14 ? Math.atan2(this.me.x - n.obj.position.x, this.me.z - n.obj.position.z) : n.b.npc.yaw; n.obj.rotation.y += wrapAngle(want - n.obj.rotation.y) * Math.min(1, dt * 4); }

    this.updateMissionMarkers(now);
    this.volcano.update(dt, now);
    this.lysy.update(dt, now);
    this.jeweler.update(dt, now);
    this.kombajn.update(dt, now);
    this.rotex.update(dt, now);
    // --- NPC (liczeni na serwerze, tu tylko rysowani) i efekty ---
    this.npcs.update(dt, this.camera.position, now, this.me);
    this.updateRain(dt);
    this.updateMood(dt, now);
    this.updateEffects(dt, now);

    // --- dźwięk ---
    let sirenVol = 0;
    let sirenAt = null; sfx.setListener(this.me.x, this.me.z, this.camYaw);
    for (const v of this.vehicles.values()) if (v.sir) { const k = 1 - dist(v.x, v.z, this.me.x, this.me.z) / 180; if (k > sirenVol) { sirenVol = k; sirenAt = v === this.myVehicle ? null : v; } }
    sfx.setSiren(Math.max(0, sirenVol), !!this.snap.me.ch || !!(this.myVehicle?.sir && Math.abs(this.myVehicle.s || this.local?.speed || 0) > 22), sirenAt); // w pościgu i przy szybkiej jeździe na sygnale: szybka modulacja
    // kroki i szum wiatru (wiatr głośniejszy wysoko i poza miastem)
    if (!this.myVehicle && this.snap.me.st === 'alive' && (this.me.speed || 0) > 1 && !((this.me.jh || 0) > 0) && !this.me.glide) {
      this.stepT = (this.stepT || 0) + dt * (0.9 + this.me.speed * 0.28);
      if (this.stepT > 1) { this.stepT = 0; sfx.playStep(isOnRoad(this.map, this.me.x, this.me.z) || inBase(this.map, this.team, this.me.x, this.me.z), this.me.crouch ? 0.35 : 1); }
    }
    sfx.setAmbient(0.5 + Math.min(0.5, Math.max(0, this.me.y - 20) / 120) + (this.me.glide && !this.myVehicle ? (this.me.gv || 0) / 12 : 0)); // v43: szum powietrza w skrzydle
    const kind = this.driving ? VEHICLE_BY_ID[this.local.defId]?.kind : 'car';
    const revs = kind === 'boat' && this.local.spin ? 34 : 0; // v68: łódź boksuje na brzegu – śruba wyje
    const spd = revs || this.local?.speed || 0, gas = revs || isHeld(this.keys, 'fwd') || (isHeld(this.keys, 'back') && spd < 1) ? 1 : 0;
    sfx.setEngine(this.driving && !this.myVehicle?.fl ? this.myVehicle.def : null, this.local?.air && gas ? spd * 1.12 : spd, gas);
    // najbliższy pojazd prowadzony przez innego gracza (także ten, w którym siedzę jako pasażer)
    let near = null, nd = 70;
    for (const v of this.vehicles.values()) if (v.drv && v.drv !== this.myId && !v.fl) { const d = v === this.myVehicle ? 0 : dist(v.x, v.z, this.me.x, this.me.z); if (d < nd) { nd = d; near = v; } }
    sfx.setOtherEngine(near?.def || null, near?.s || 0, near ? (1 - nd / 70) ** 1.5 : 0, near === this.myVehicle ? null : near);
    sfx.setSkid(this.driving && kind !== 'heli' ? Math.min(1, Math.max(0, ((this.local.drift || 0) - 2.5) / 6) + (this.local.slip || 0) * Math.min(1, Math.abs(this.local.speed) / 10) * 0.6) : 0);

    // --- HUD ---
    const ctx = this.interactionContext();
    this.hintText = ctx ? ctx.text : '';
    const locked = document.pointerLockElement === this.renderer.domElement;
    $('clickToPlay').classList.toggle('hidden', locked || this.freeLook || this.menuOpen() || settingsOpen());
    document.body.classList.toggle('no-cursor', this.freeLook && !locked && !this.menuOpen() && !settingsOpen()); // v64: mysz jeszcze nieprzechwycona, ale gra już trwa
    // muzyka: akcja w pościgu, przy napadzie i przy odbijaniu z aresztu
    const mmS = this.snap.me;
    setMusicMood(mmS.ch || (this.snap.h || []).some((hh) => hh.by === this.myId) ? 2 : 1);
    this.reloadingUntil = this.reloadingUntil > now ? this.reloadingUntil : 0;
    this.hud.update(real); this.laptop.update(real);
    if (this.snap.me.w[this.snap.me.cur]) this.snap.me.w[this.snap.me.cur][0] = this.localMag;
    void inBase;
  }

  // Zderzenia mojego pojazdu: sprężyste odbicie (wymiana pędu wg mas) z pojazdami graczy i autami NPC,
  // potrącanie przechodniów (bez zwalniania). Uszkodzenia własne zgłaszam serwerowi (crash).
  vehicleCollisions(def, now) {
    const L = this.local, r = vehicleRadius(def) * 0.8, m = def.mass, size = vehicleSize(def);
    if (isAir(def) && L.y - heightAt(this.map, L.x, L.z) > 3) return;
    if (L.vx == null) { L.vx = Math.sin(L.yaw) * (L.speed || 0); L.vz = Math.cos(L.yaw) * (L.speed || 0); }
    const overIt = (y) => !isAir(def) && def.kind !== 'boat' && Math.abs(L.y - y) > 1.7; // v38: w skoku przelatujemy nad autem
    const bump = (ox, oz, ovx, ovz, rr, om) => {
      const d = dist(L.x, L.z, ox, oz);
      if (d >= rr || d < 1e-3) return null;
      return bounce((L.x - ox) / d, (L.z - oz) / d, rr - d, ovx, ovz, om);
    };
    const bounce = (nx, nz, depth, ovx, ovz, om) => {
      L.x += nx * depth; L.z += nz * depth;
      const vrel = (L.vx - ovx) * nx + (L.vz - ovz) * nz;
      if (vrel >= 0) return { imp: 0, nx, nz };
      const j = -1.3 * vrel * om / (m + om);
      L.vx += j * nx; L.vz += j * nz;
      L.speed = L.vx * Math.sin(L.yaw) + L.vz * Math.cos(L.yaw);
      // uderzenie z boku obraca auto
      L.yawRate = (L.yawRate || 0) + (nx * Math.cos(L.yaw) - nz * Math.sin(L.yaw)) * Math.min(3, j * 0.12);
      return { imp: -vrel, nx, nz, self: -vrel * 2 * om / (m + om) };
    };
    const ground = (k) => k === 'car' || k === 'moto';
    // v66: auto w auto – obrysy, masa i miejsce uderzenia (shared/collide.js): cios w róg obraca oba, zaparkowane się zsuwa
    const crash = (o, imp0 = 0) => {
      const me = bodyOf({ x: L.x, z: L.z, yaw: L.yaw, vx: L.vx, vz: L.vz, w: L.yawRate }, def, size), h = hitBodies(me, o); if (!h) return null;
      L.x = me.x; L.z = me.z; L.vx = me.vx; L.vz = me.vz; L.yawRate = me.w; L.speed = L.vx * Math.sin(L.yaw) + L.vz * Math.cos(L.yaw);
      knock(L, h.dv); h.self = h.dv * 1.54; return h.imp > imp0 ? h : null;
    };
    for (const v of this.vehicles.values()) {
      if (v.id === L.vid || this.alt(v) > 3 || overIt(v.y)) continue;
      if (ground(def.kind) && ground(v.def.kind)) {
        const loose = !v.drv && !v.fl && !v.def.id.startsWith('m_'), P = v.pred, o = bodyOf(P || { x: v.x, z: v.z, yaw: v.yaw, vx: Math.sin(v.yaw) * (v.s || 0), vz: Math.cos(v.yaw) * (v.s || 0) }, v.def);
        if (!v.drv && !loose) { o.m = 1e6; o.I = 1e6; } // pojazdy misji nie dają się zepchnąć
        const h = crash(o); if (!h) continue;
        v.touchAt = now;
        if (h.imp > 4 && (this.ramTimes.get('v' + v.id) || 0) < now - 1) { this.ramTimes.set('v' + v.id, now); this.net.send({ t: 'ram', kind: 'v', id: v.id, impact: h.imp }); }
        if (loose) { v.pred = { x: o.x, z: o.z, yaw: o.yaw, vx: o.vx, vz: o.vz, w: o.w, t0: P?.t0 ?? now }; v.pushDirty = true; }
        else if (v.drv && h.imp > 1 && (v.bumpAt || 0) < now - 0.2) { v.bumpAt = now; this.net.send({ t: 'push', id: v.id, dvx: +h.other.vx.toFixed(2), dvz: +h.other.vz.toFixed(2), w: +h.other.w.toFixed(2) }); }
        this.onCrash(h.self, now, h.px, h.pz);
        continue;
      }
      const res = bump(v.x, v.z, Math.sin(v.yaw) * (v.s || 0), Math.cos(v.yaw) * (v.s || 0), r + vehicleRadius(v.def) * 0.8, v.def.mass);
      if (!res || res.imp <= 0) continue;
      if (res.imp > 4 && (this.ramTimes.get('v' + v.id) || 0) < now - 1) { this.ramTimes.set('v' + v.id, now); this.net.send({ t: 'ram', kind: 'v', id: v.id, impact: res.imp }); }
      this.onCrash(res.self, now, L.x - res.nx * r, L.z - res.nz * r);
    }
    if (!isAir(def) && def.kind !== 'boat') for (const c of this.npcs.liveCars(now)) {
      if (overIt(c.y)) continue;
      const T = c.def.type, m2 = civMass(T);
      const res = crash(bodyOf({ x: c.x, z: c.z, yaw: c.yaw, vx: Math.sin(c.yaw) * c.speed + (c.kx || 0), vz: Math.cos(c.yaw) * c.speed + (c.kz || 0) }, null, { hw: T.wid / 2, hl: T.len / 2 }, m2), 0.6);
      if (!res) continue;
      if ((this.npcHitT.get('c' + c.i) || 0) < now - 0.25) {
        this.npcHitT.set('c' + c.i, now); const dv = Math.hypot(res.other.vx, res.other.vz) || 1e-6;
        this.net.send({ t: 'npcHit', k: 'c', i: c.i, imp: +res.imp.toFixed(2), dx: +(res.other.vx / dv).toFixed(3), dz: +(res.other.vz / dv).toFixed(3), dv: +dv.toFixed(2), w: +res.other.w.toFixed(2) });
        this.npcs.shoveLocal(c, res.other, now); // od razu, zanim serwer odpowie
      }
      this.onCrash(res.self, now, res.px, res.pz);
    }
    if (!isAir(def) && def.kind !== 'boat') this.knockSigns(L, size, now);
    // przechodnie: przewracają się, auto jedzie dalej
    if (!isAir(def) && def.kind !== 'boat' && Math.abs(L.speed) > 2.5) for (const p of this.npcs.livePeds(now)) {
      if (p.st === PED.DOWN || p.localDown > now || dist(L.x, L.z, p.x, p.z) > r + 0.5 || overIt(p.y)) continue;
      if ((this.npcHitT.get('p' + p.i) || 0) > now - 1) continue;
      this.npcHitT.set('p' + p.i, now);
      this.npcs.knockLocal(p, now, Math.sin(L.yaw) * L.speed, Math.cos(L.yaw) * L.speed);
      sfx.playThud(1); this.effects.dust(p.x, p.y, p.z, { n: 3, size: 1, col: 0xb8b0a0 });
      this.net.send({ t: 'npcHit', k: 'p', i: p.i });
    }
    for (const p of this.players.values()) {
      if (this.same(p) || p.v || p.st !== 'alive') continue;
      if (dist(L.x, L.z, p.x, p.z) > r + 0.6 || !sameFloor(L, p) || overIt(p.y)) continue;
      const impact = Math.abs(L.speed);
      if (impact > 4 && (this.ramTimes.get('p' + p.id) || 0) < now - 1) { this.ramTimes.set('p' + p.id, now); this.net.send({ t: 'ram', kind: 'p', id: p.id, impact }); }
    }
  }

  // v66: moje auto coś rozbiło (płot, latarnię, kosz…): widać od razu, serwer rozgłasza innym
  smashed(q, dir, v) {
    const now = performance.now() / 1000; if (this.breakables.isDown(q.i)) return;
    this.breakables.knock(q.i, dir, now, Math.round(v)); this.net.send({ t: 'sign', i: q.i, dir: +dir.toFixed(2), v: Math.round(v) });
    this.signFx(q, v); this.shake = Math.max(this.shake, Math.min(0.4, v * q.w * 0.06 + v / 120));
  }
  // v66: ktoś uderzył w moje auto – jego gra policzyła zderzenie, moja przyjmuje pchnięcie (chyba że sama je przed chwilą policzyła)
  onBump(m) {
    const L = this.local, o = this.vehicles.get(m.by), now = performance.now() / 1000; if (!this.driving || L.vid !== m.vid || (o?.touchAt || 0) > now - 0.35) return;
    if (L.vx == null) { L.vx = Math.sin(L.yaw) * (L.speed || 0); L.vz = Math.cos(L.yaw) * (L.speed || 0); }
    if (o) o.touchAt = now; const dv = Math.hypot(m.dvx, m.dvz);
    L.vx += m.dvx; L.vz += m.dvz; L.yawRate = Math.max(-5, Math.min(5, (L.yawRate || 0) + m.w)); L.speed = L.vx * Math.sin(L.yaw) + L.vz * Math.cos(L.yaw);
    knock(L, dv); this.onCrash(dv * 1.54, now, o ? (L.x + o.x) / 2 : L.x, o ? (L.z + o.z) / 2 : L.z);
  }
  // v68: po wyskoku z auta ciało leci z jego prędkością, koziołkuje i wytraca pęd; sterowanie wraca, gdy wstanie
  stepBail(inp, now) {
    const B = this.bail, t = (now - B.t0) / B.dur;
    if (this.me.swim || t >= 1) { this.bail = null; return null; }
    const k = bailFade(t); Object.assign(inp, { f: 0, r: 0, jump: false, crouch: false, push: { vx: B.vx * k, vz: B.vz * k } });
    if (k > 0.1 && Math.random() < 0.35) this.effects.dust(this.me.x, this.me.y, this.me.z, { n: 1, size: 0.8, spread: 0.6, col: isOnRoad(this.map, this.me.x, this.me.z) ? 0xa8a29e : 0x9c8a6a });
    return B.yaw;
  }
  // v66: auto, które zepchnąłem, rusza od razu (ten sam wzór co na serwerze), a potem płynnie przechodzi na pozycję z serwera
  slidePushed(v, dt, now) {
    const P = v.pred, x = v.x, z = v.z, yaw = v.yaw; // tu: pozycja z serwera
    if (P) {
      const on = !v.drv && slideStep(this.map, P, v.def, dt);
      if (v.pushDirty && now - (v.pushAt || 0) > 0.09) { v.pushAt = now; v.pushDirty = false; this.net.send({ t: 'push', id: v.id, x: +P.x.toFixed(2), z: +P.z.toFixed(2), yaw: +P.yaw.toFixed(3), vx: +P.vx.toFixed(2), vz: +P.vz.toFixed(2), w: +P.w.toFixed(2) }); }
      if (on || now - Math.max(P.t0, v.touchAt || 0) < 0.4 && !v.drv) { v.x = P.x; v.z = P.z; v.yaw = P.yaw; return; }
      v.pred = null; v.fade = { x: P.x - x, z: P.z - z, yaw: wrapAngle(P.yaw - yaw), k: 1 };
      if (Math.hypot(v.fade.x, v.fade.z) > 12) v.fade = null;
    }
    const f = v.fade; if (!f) return;
    f.k = Math.max(0, f.k - dt * 2.5); v.x += f.x * f.k; v.z += f.z * f.k; v.yaw += f.yaw * f.k; if (!f.k) v.fade = null;
  }
  signFx(q, v = 12) {
    if (q.water) this.jets.push({ x: q.x, y: q.y, z: q.z, until: performance.now() / 1000 + 14 });
    const vol = Math.max(0, 1 - dist(q.x, q.z, this.me.x, this.me.z) / 90); if (!vol) return;
    sfx.playCrash(Math.min(0.5, 0.12 + v / 60), vol); this.effects.sparks(q.x, q.y + 0.4, q.z, 8, 4);
  }

  // Uderzenie mojego pojazdu (budynek, auto): dźwięk, iskry, wstrząs kamery, zgłoszenie uszkodzeń.
  // v38: auto wylądowało po skoku. Miękko = stuknięcie i kurz, mocno (> HARD_LANDING m/s w dół) = uszkodzenia.
  onLanding(v, now) {
    const L = this.local;
    if (L.splash) return;
    sfx.playThud(Math.min(1, v / 9));
    this.shake = Math.max(this.shake, Math.min(0.45, (v - 2) * 0.035));
    if (v > 3.5) this.effects.dust(L.x, L.y - 0.1, L.z, { n: Math.min(10, Math.round(v)), size: 1.7, spread: 2.6, col: isOnRoad(this.map, L.x, L.z) ? 0xa8a29e : 0x9c8a6a });
    if (v > HARD_LANDING) this.onCrash(4 + (v - HARD_LANDING), now, L.x, L.z);
  }
  splashFx(q, v) { // v46: wpadnięcie do wody
    sfx.playSplash(Math.min(1, 0.35 + v / 15));
    const y = 0.1 + this.seaY(q.x, q.z); for (let i = 0; i < 6 + v; i++) this.effects.spray(q.x, y, q.z, (Math.random() - 0.5) * (4 + v), (Math.random() - 0.5) * (4 + v));
  }
  onCrash(impact, now, x, z) {
    if (!(impact > 2.5) || now - this.lastCrash < 0.25) return;
    this.lastCrash = now;
    const y = (this.local?.air || this.myVehicle?.def?.kind === 'boat' ? this.local.y : heightAt(this.map, x, z)) + 0.8;
    sfx.playCrash(impact / 25, 1);
    this.effects.sparks(x, y, z, Math.min(40, 4 + impact * 1.5), 4 + impact * 0.4);
    if (impact > 8) this.effects.dust(x, y - 0.6, z, { n: 4, size: 1.6, col: 0x9ca3af });
    this.shake = Math.max(this.shake, Math.min(0.8, impact / 30));
    if (impact >= 4) this.net.send({ t: 'crash', impact: +impact.toFixed(2) });
  }

  // Dym i ogień z uszkodzonych pojazdów, pył spod kół poza drogą, dym spod opon i ślady w poślizgu.
  updateEffects(dt, now) {
    const E = this.effects, R = Math.random;
    for (const v of this.vehicles.values()) {
      if (!v.obj.visible) continue;
      const d = dist(v.x, v.z, this.me.x, this.me.z); if (d > 250) continue;
      const frac = v.hp / v.def.hp, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const hx = v.x + fx * (v.def.kind === 'moto' ? 0.3 : 1.4), hz = v.z + fz * (v.def.kind === 'moto' ? 0.3 : 1.4), hy = v.y + (v.def.kind === 'heli' ? 2.2 : 1.1);
      if (frac < 0.6 && R() < dt * (frac < 0.3 ? 22 : 9)) E.smoke(hx, hy, hz, { dark: frac < 0.3 ? 0.08 : 0.45, size: frac < 0.3 ? 2 : 1.4, life: 2, rise: 2, spread: 0.6, a: 0.45 });
      if (frac < 0.25 && R() < dt * 26) E.fire(hx, hy - 0.2, hz, 0.9);
      if (v.def.kind === 'heli') { const a = this.alt(v); if (a < 14 && v.drv && R() < dt * 30) { const k = R() * Math.PI * 2, rr = 4 + R() * 5; E.dust(v.x + Math.cos(k) * rr, heightAt(this.map, v.x, v.z), v.z + Math.sin(k) * rr, { size: 2, a: 0.3 * (1 - a / 14) }); } continue; }
      const sp = Math.abs(v.s || 0);
      if (v.def.kind === 'boat') { // v50: ślad na wodzie zamiast kurzu
        const mine = this.driving && v.id === this.local.vid, hop = mine ? this.local.hop : v.y > 0.25, wy = v.y + (v.lift || 0), dry = terrainAt(this.map, v.x, v.z) > -0.35; // v68
        if (!mine && v.wasHop && !hop && sp > 5 && !dry) for (let i = 0; i < 10; i++) { const k = i % 2 ? 1 : -1; E.spray(v.x + fx * 1.8 + fz * k, wy + 0.3, v.z + fz * 1.8 - fx * k, fz * k * (2 + R() * 4) + fx * 3, -fx * k * (2 + R() * 4) + fz * 3); }
        v.wasHop = hop;
        if (mine && this.local.spin && R() < dt * 45) { // boksuje: śruba wyrzuca za rufę wodę i piach
          const bx = v.x - fx * 3.2, bz = v.z - fz * 3.2; if (terrainAt(this.map, bx, bz) < 0.1) E.spray(bx, 0.2, bz, -fx * 9 + (R() - 0.5) * 6, -fz * 9 + (R() - 0.5) * 6); E.dust(bx, Math.max(0.1, terrainAt(this.map, bx, bz) + 0.2), bz, { size: 1.3, a: 0.4, col: 0xb8a27a });
        }
        if (dry && !hop && sp > 3 && R() < dt * 40) E.dust(v.x, wy, v.z, { size: 1.8, a: 0.4, col: 0xb8a27a });
        if (sp > 3 && !hop && !dry) for (const k of [1, -1]) if (R() < dt * (10 + sp)) E.spray(v.x - fx * 2.4 + fz * k * 0.8, v.y + (v.lift || 0) + 0.15, v.z - fz * 2.4 - fx * k * 0.8, fz * k * (1 + R() * 2) - fx * sp * 0.15, -fx * k * (1 + R() * 2) - fz * sp * 0.15);
      } else if (sp > 7 && R() < dt * 18 && !isOnRoad(this.map, v.x, v.z)) E.dust(v.x - fx * 2, v.y, v.z - fz * 2, { size: 1.5 + sp * 0.04, a: 0.35 });
    }
    for (const f of this.world.fires) if (dist(f.x, f.z, this.me.x, this.me.z) < 160) { // ognisko na biwaku
      if (R() < dt * 26) E.fire(f.x, f.y + 0.3, f.z, 0.9);
      if (R() < dt * 5) E.smoke(f.x, f.y + 1.4, f.z, { dark: 0.55, size: 1.2, life: 3, rise: 1.6, spread: 0.4, a: 0.3 });
    }
    const lv = this.world.lava; // wulkan: pulsująca lawa + słup dymu z krateru
    if (lv) {
      const dV = dist(lv.x, lv.z, this.me.x, this.me.z), t = now; // now jest już w sekundach – lawa stała w miejscu
      if (dV < 1400) {
        lv.tex.offset.set((t * 0.011) % 1, (t * 0.007) % 1);
        const pul = 0.5 + 0.5 * Math.sin(t * 1.3) * Math.sin(t * 0.47 + 1);
        lv.glow.material.opacity = 0.07 + pul * 0.08;
        lv.light.intensity = 260 + pul * 180 + R() * 60;
        if (R() < dt * (dV < 600 ? 14 : 7)) {
          const k = R() * Math.PI * 2, rr = R() * lv.r * 0.55;
          const gr = 0.3 + R() * 0.18; // własna cząstka: mały opór, żeby słup wyszedł wysoko ponad krawędź krateru
          const c0 = this._lc0 || (this._lc0 = [0, 0, 0]), c1 = this._lc1 || (this._lc1 = [0, 0, 0]); c0.fill(gr); c1.fill(gr + 0.2);
          E.part(E.soft, E.o(lv.x + Math.cos(k) * rr, lv.y + 8 + R() * 8, lv.z + Math.sin(k) * rr, 1.2 + R() * 1.5, 7 + R() * 3, (R() - 0.5) * 1.5,
            12 + R() * 5, 0.08, 0, 10 + R() * 6, 34 + R() * 16, 0.5, 0.1, 0.45, c0, c1));
        }
        if (dV < 260 && R() < dt * 10) {
          const k = R() * Math.PI * 2, rr = R() * lv.r * 0.6;
          E.fire(lv.x + Math.cos(k) * rr, lv.y + 0.4, lv.z + Math.sin(k) * rr, 2.2);
        }
      }
    }
    for (const c of this.npcs.cars.values()) if (c.obj.visible && (c.flags & 2) && R() < dt * 8) E.smoke(c.x + Math.sin(c.yaw) * 1.4, c.y + 1.1, c.z + Math.cos(c.yaw) * 1.4, { dark: 0.4, size: 1.3, life: 2, a: 0.4 });
    for (const j of this.jets) if (dist(j.x, j.z, this.me.x, this.me.z) < 120) for (let n = Math.min(4, Math.ceil(dt * 90)); n > 0; n--) E.jet(j.x, j.y, j.z);
    if (this.jets.length && this.jets[0].until < now) this.jets.shift();
    // mój pojazd: poślizg = dym spod tylnych kół + czarne ślady
    const L = this.local, def = L && VEHICLE_BY_ID[L.defId];
    let skidding = false;
    if (this.driving && def && !isAir(def) && def.kind !== 'boat' && !(L.air && this.alt({ def, x: L.x, y: L.y, z: L.z }) > 0.3)) {
      const sliding = (L.drift || 0) > 3 || ((L.slip || 0) > 0.3 && Math.abs(L.speed) > 5);
      skidding = sliding && !isOnRoad(this.map, L.x, L.z) ? false : sliding;
      const fx = Math.sin(L.yaw), fz = Math.cos(L.yaw), rx = -fz, rz = fx;
      const back = def.kind === 'moto' ? 0.8 : 1.3, half = def.kind === 'moto' ? 0 : 0.8;
      const wheels = def.kind === 'moto' ? [[0, 'm']] : [[-half, 'l'], [half, 'r']];
      for (const [o, key] of wheels) {
        const wx = L.x - fx * back + rx * o, wz = L.z - fz * back + rz * o;
        E.skidAt(key, wx, wz, skidding);
        const wetRoad = this.rainNow.k > 0.4 && isOnRoad(this.map, L.x, L.z);
        if (wetRoad) { if (Math.abs(L.speed) > 7 && R() < dt * (sliding ? 45 : 20)) E.spray(wx, L.y, wz, fx * L.speed, fz * L.speed); } // v36: woda spod kół zamiast dymu
        else if (sliding && R() < dt * 30) (skidding ? E.tireSmoke(wx, L.y, wz) : E.dust(wx, L.y, wz, { size: 1.6 }));
      }
    } else { E.skidAt('l', 0, 0, false); E.skidAt('r', 0, 0, false); E.skidAt('m', 0, 0, false); }
    E.update(dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  // v42: znaki i sygnalizatory przewracają się, auto tylko trochę zwalnia – bez uszkodzeń (naprawia je serwer po 2 minutach). v50: przyczepka też je kosi
  knockSigns(L, size, now) {
    for (const q of roadsideTouching(this.map, L, size, this._signs)) {
      if (this.breakables.isDown(q.i) || L.y - q.y > 2.5) continue;
      const v = Math.hypot(L.vx, L.vz), dir = v > 0.5 ? Math.atan2(L.vx, L.vz) : Math.atan2(q.x - L.x, q.z - L.z), k = q.kind === 'post' ? 0.97 : 0.9;
      L.vx *= k; L.vz *= k; L.speed *= k;
      this.breakables.knock(q.i, dir, now); this.net.send({ t: 'sign', i: q.i, dir: +dir.toFixed(2) });
      this.signFx(q, v); this.shake = Math.max(this.shake, Math.min(0.25, v / 90));
    }
  }
  // from – miejsce postaci sprzed tego kroku
  pushOutOfVehicles(from) {
    const cars = this._solid ||= []; cars.length = 0;
    const add = (o, hw, hl, r) => { if (Math.abs(this.me.x - o.x) < 9 && Math.abs(this.me.z - o.z) < 9) cars.push({ x: o.x, z: o.z, yaw: o.yaw, hw, hl, r }); };
    for (const v of this.vehicles.values()) {
      if (this.alt(v) > 2 || this.me.y - v.y > 4.5 || underCar(this.me, v)) continue; // v68: auto na parkingu nad piwnicą albo na moście nie rozpycha tych, co są pod spodem
      if (v.def.kind === 'car' || v.def.kind === 'moto') { const q = vehicleSize(v.def); add(v, q.hw, q.hl, 0.4); continue; } // v66: prawdziwy obrys, a nie koło
      const rr = vehicleRadius(v.def) * 0.75 + 0.4;
      const d = dist(this.me.x, this.me.z, v.x, v.z);
      if (d < rr && d > 1e-3) { this.me.x = v.x + ((this.me.x - v.x) / d) * rr; this.me.z = v.z + ((this.me.z - v.z) / d) * rr; }
    }
    // v70: auta NPC też są twarde; v72: a po wybuchu także ich wraki. Na moście nad autem albo w piwnicy pod nim nie przeszkadzają.
    for (const c of this.npcs.liveCars(this.gameSec())) if (Math.abs(this.me.y - c.y) <= 4) add(c, c.def.type.wid / 2, c.def.type.len / 2, NPC_CAR_GAP);
    for (const w of this.effects.wrecks) if (w.hw && Math.abs(this.me.y - w.y) <= 4 && !underCar(this.me, w)) add(w, w.hw, w.hl, NPC_CAR_GAP);
    keepOut(this.map, this.me, from, cars);
  }

  // v55: wejście na drabinę i zejście z niej (ok. metra w bok w jednej klatce) – postać i kamera przechodzą płynnie, a nie skokiem
  ladderStep(p, isMe, dt) {
    const L = p.st !== 'alive' ? null : isMe ? this.me.ladder : holdsLadder(this.map, p.x, p.y, p.z), o = p.obj.position;
    if (isMe && L !== (p.onLadder || null) && p.stepAt) { const g = p.stepAt, off = _a.set(g.x - p.x, g.y - p.y, g.z - p.z); if (off.length() < 2.5) p.stepOff = { x: off.x, y: off.y, z: off.z, k: 1 }; }
    p.onLadder = L || null; const s = p.stepOff;
    if (s) { s.k = Math.max(0, s.k - dt / 0.35); const e = s.k * s.k * (3 - 2 * s.k); s.dx = s.x * e; s.dy = s.y * e; s.dz = s.z * e; o.x += s.dx; o.y += s.dy; o.z += s.dz; if (!s.k) p.stepOff = null; }
    p.stepAt = { x: o.x, y: p.y + (s?.dy || 0), z: o.z };
  }

  // v43: przechył i pochylenie lotni / paralotni z pilotem. Moje – z fizyki, innych graczy – z tego, jak skręcają i opadają.
  tiltGlider(p, isMe, hang, dt) {
    if (isMe) { p.gB = this.me.gBank || 0; p.gP = this.me.gPitch || 0; }
    else if (dt > 0) {
      const P = hang ? GLIDERS.hang : GLIDERS.para, k = Math.min(1, dt * 4);
      p.gR = (p.gR || 0) + (wrapAngle(p.yaw - (p.gy ?? p.yaw)) / dt - (p.gR || 0)) * k; p.gy = p.yaw;
      p.gB = Math.max(-P.bank, Math.min(P.bank, -p.gR / P.turn * P.bank));
      const vy = (p.y - (p.gh ?? p.y)) / dt; p.gh = p.y;
      p.gP = (p.gP || 0) + (Math.max(-0.45, Math.min(0.6, -vy / Math.max(6, p.s || 0) - 0.12)) - (p.gP || 0)) * k;
    }
    p.obj.quaternion.setFromAxisAngle(_Y, p.yaw).multiply(_qa.setFromAxisAngle(_X, p.gP)).multiply(_qb.setFromAxisAngle(_Z, p.gB));
    const o = _s3.set(0, -GLIDER_PIVOT, 0).applyQuaternion(p.obj.quaternion); // obrót wokół punktu pod skrzydłem, nie wokół stóp
    p.obj.position.x += o.x; p.obj.position.y += o.y + GLIDER_PIVOT; p.obj.position.z += o.z;
  }

  // Celowanie (PPM): broń dystansowa, nie za kierownicą. Snajperka = luneta.
  get aiming() {
    if (!this.aimHeld || !this.snap) return false;
    const me = this.snap.me, w = WEAPON_BY_ID[me.cur];
    return me.st === 'alive' && !!w && !w.melee && !this.driving && !this.shop.open && !this.inv.open && !this.laptop.open;
  }

  // Ustawienie „Widok”: czy w tej chwili patrzymy oczami postaci (tylko pieszo, w pojazdach zawsze trzecia osoba)
  firstNow(p) { return !!p && !this.cctv.on && seesFirst(settings().view, { st: this.snap.me.st, vehicle: this.myVehicle || p.v, board: p.board, alight: p.alight, tumble: p.tumble, bail: this.bail, glide: this.me.glide, dance: this.dancing }); }

  updateCamera(dt = 0.016) {
    const v = this.myVehicle;
    let distC = 5.2, h = 1.65, shoulder = 0.7;
    this.zoom = (this.zoom || 0) + ((this.aiming ? 1 : 0) - (this.zoom || 0)) * Math.min(1, dt * 12);
    const wcur = WEAPON_BY_ID[this.snap.me.cur], scope = !!wcur && wcur.id === 'sniper'; // !! – toggle(x, undefined) przełączał lunetę co klatkę
    // pole widzenia: przybliżenie przy celowaniu, lekko szersze przy dużej prędkości (wrażenie pędu)
    const spd = this.driving ? Math.abs(this.local.speed || 0) : 0;
    const fov = (settings().fov || 70) + Math.min(14, spd * 0.28) + 7 * (this.nitroCam = (this.nitroCam || 0) + ((v?.nitroOn ? 1 : 0) - (this.nitroCam || 0)) * Math.min(1, dt * 5)) - this.zoom * (scope ? 55 : 24);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); this.effects.resize(window.innerHeight * this.renderer.getPixelRatio(), fov); this.mood.resize(window.innerHeight * this.renderer.getPixelRatio(), fov); }
    $('scope')?.classList.toggle('on', scope && this.zoom > 0.85);
    document.body.classList.toggle('ads', this.zoom > 0.5);
    if (v) { const k = v.def.kind; distC = k === 'heli' ? 20 : k === 'plane' ? 22 : k === 'boat' ? 12 : k === 'moto' ? 6.5 : v.def.body === 'wywrotka' ? 13 : v.def.body === 'van' || v.def.body === 'armored' ? 11 : v.def.body === 'pickup' ? 13 : 9; h = k === 'heli' || k === 'plane' ? 3 : v.def.body === 'wywrotka' ? 2.8 : 2; shoulder = 0; }
    // v43: w locie na lotni kamera odsuwa się, żeby było widać skrzydło i ziemię przed sobą
    this.glCam = (this.glCam || 0) + ((!v && this.me.glide ? 1 : 0) - (this.glCam || 0)) * Math.min(1, dt * 2.5);
    if (!v && this.glCam > 0.01) { const k = this.glCam, H = this.me.hang; distC += ((H ? 11.5 : 14) - distC) * k; h += ((H ? 4.8 : 4.4) - h) * k; shoulder *= 1 - k; }
    const meS = this.snap.me;
    if (!v && this.kombajn.home && this.kombajn.inside()) { distC = Math.min(distC, 2.1); shoulder = Math.min(shoulder, 0.45); } // v44: ciasne pokoje domku
    if (meS.st === 'downed') { distC = 9; shoulder = 0; }
    this.crCam = (this.crCam || 0) + ((!v && (this.me.crouch || this.me.dodge) ? 1 : 0) - (this.crCam || 0)) * Math.min(1, dt * 10);
    h -= 0.5 * this.crCam;
    if (!v) { distC += (2.3 - distC) * this.zoom; shoulder += (0.85 - shoulder) * this.zoom; h -= 0.08 * this.zoom; }
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const f = _f.set(Math.sin(this.camYaw) * cp, -sp, Math.cos(this.camYaw) * cp);
    const right = _r.set(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    // v38: w aucie kamera nadąża za wysokością z małym opóźnieniem – widać, jak auto wyskakuje i siada
    if (this.driving && !isAir(v.def)) {
      const y0 = this.camY ?? this.me.y;
      this.camY = Math.max(this.me.y - 0.9, Math.min(this.me.y + 0.9, y0 + (this.me.y - y0) * (1 - Math.exp(-9 * dt))));
    } else this.camY = null;
    const swimming = !v && isSwimming(this.map, this.me), swell = swimming ? this.seaY(this.me.x, this.me.z) : v && !this.driving && v.def.kind === 'boat' ? v.lift || 0 : 0; // v50: kamera na fali
    const target = _t.set(this.me.x, (this.camY ?? this.me.y) + h + swell, this.me.z);
    if (!v && shoulder > 0.01) shoulder = shoulderRoom(this.cameraBoxes(target, { x: target.x + right.x * shoulder, z: target.z + right.z * shoulder }), [target.x, target.y, target.z], [right.x, 0, right.z], shoulder);
    target.addScaledVector(right, shoulder);
    { const s = !v && this.players.get(this.myId)?.stepOff; if (s) { target.x += s.dx; target.y += s.dy; target.z += s.dz; } } // v55
    { // v50: przy wsiadaniu kamera płynnie przechodzi z postaci na pojazd
      const F = this.camFrom, k = F ? (this.gameSec() - F.t0) / F.len : 1;
      if (k < 1) { const e = k * k * (3 - 2 * k); const d = F.car ? 9 : 5.2; target.lerp(_s3.set(F.x, F.y + (F.car ? 2 : 1.65), F.z).addScaledVector(right, F.car ? 0 : 0.7), 1 - e); distC = d + (distC - d) * e; } // v68: przy wysiadaniu w drugą stronę
      else this.camFrom = null;
      if (!v) this.camMe = { x: this.me.x, y: this.me.y, z: this.me.z };
    }
    // v27: pasażer celuje przez okno – kamera przesuwa się nad jego ramię (przy oknie), bliżej
    const ws = v && this.aiming ? this.windowSeat() : null;
    this.winCam = (this.winCam || 0) + ((ws ? 1 : 0) - (this.winCam || 0)) * Math.min(1, dt * 8);
    if (this.winCam > 0.01) {
      const w = ws || this.lastWinSeat; if (ws) this.lastWinSeat = ws;
      if (w) { const wp = windowPos(w.v, w.v.def, w.seat, 1.0); target.lerp(_s3.set(wp.x, wp.y + 0.6, wp.z).addScaledVector(right, 0.4), this.winCam); distC += (3.8 - distC) * this.winCam; }
    }
    // kamera nie wchodzi w ściany: skracamy ramię do pierwszej przeszkody (ściany budynków)
    const cellar = !v && this.map.rotex && inCellar(this.map.rotex, this.me.x, this.me.z, this.me.y) ? this.map.rotex : null;
    if (cellar) { // v68: w piwnicy Rotexu kamera zostaje między ścianami – najpierw ramię w bok (za plecami), potem do tyłu
      const x = this.me.x, z = this.me.z, k = cellarRay(cellar, x, target.y, z, right.x, 0, right.z, shoulder);
      target.x = x + right.x * k; target.z = z + right.z * k; distC = cellarRay(cellar, target.x, target.y, target.z, -f.x, -f.y, -f.z, distC);
    } else if (!v || !isAir(v.def)) distC = this.cameraArm(target, f, distC, dt);
    const pos = _p.copy(target).addScaledVector(f, -distC);
    const gy = groundAt(this.map, pos.x, pos.z, this.me.y) + 0.5; // v20: w wieżowcu jubilera – podłoga piętra
    if (pos.y < gy) pos.y = gy;
    if (pos.y < 1.6 && this.me.y < 3 && heightAt(this.map, pos.x, pos.z) < 0.3) pos.y = Math.max(pos.y, 0.45 + this.seaY(pos.x, pos.z)); // v46: kamera nie zanurza się pod taflę
    if (this.shake > 0.01) { const k = this.shake * 0.35; pos.x += (Math.random() - 0.5) * k; pos.y += (Math.random() - 0.5) * k; pos.z += (Math.random() - 0.5) * k; }
    const myP = this.players.get(this.myId), fk = this.fp.step(this.fpOn, dt); // widok z pierwszej osoby: płynne przejście kamery do oczu i z powrotem
    if (fk > 0 && myP) {
      const eye = this.fp.eye(_s3, myP.obj, this.camYaw, this.camPitch, settings().bob, dt, (a, b) => this.cameraBoxes(a, b));
      if (swimming) eye.y = Math.max(eye.y, this.me.y + swell + 0.4);
      if (this.shake > 0.01) { const k = this.shake * 0.12; eye.x += (Math.random() - 0.5) * k; eye.y += (Math.random() - 0.5) * k; eye.z += (Math.random() - 0.5) * k; }
      pos.lerp(eye, fk);
    }
    if (!this.fpOn && this.camPitch < PITCH.third[0]) this.camPitch += (PITCH.third[0] - this.camPitch) * Math.min(1, dt * 12); // w trzeciej osobie kamera nie wchodzi pod ziemię
    else if (!this.fpOn && this.camPitch > PITCH.third[1]) this.camPitch = PITCH.third[1];
    this.fp.hideHead(pos);
    if (myP?.obj.userData.model && fk > 0.5 && scope && this.zoom > 0.5) myP.obj.userData.model.visible = false; // luneta: broń nie zasłania obrazu
    this.camera.position.copy(pos);
    this.camera.lookAt(pos.add(f));
  }

  // Na ekranie ładowania: jedno spojrzenie dookoła sprzed drzwi własnej bazy. Karta wczytuje wtedy tekstury i siatki świata,
  // które inaczej wczytałaby dopiero przy pierwszym wyjściu (gra stawała wtedy na chwilę).
  warmUp() {
    const s = this.snap, b = this.ownBase || (this.team === 'thieves' ? this.map.thiefBases[s?.me.home ?? 0] : this.map.bases.police), D = b?.door; if (!D) return;
    const c = this.camera, p0 = c.position.clone(), q0 = c.quaternion.clone(), fov = c.fov, k = this.fx.scale;
    this.fx.setScale(0.3); c.position.set(D.out.x, D.y + 1.8, D.out.z); c.fov = 95; c.updateProjectionMatrix();
    this.world.sky.position.copy(c.position); this.world.culler.dirty = true; this.world.culler.update(c.position);
    for (let i = 0; i < 4; i++) { const a = D.out.yaw + i * Math.PI / 2; c.lookAt(c.position.x + Math.sin(a), c.position.y, c.position.z + Math.cos(a)); this.fx.render(); }
    c.position.copy(p0); c.quaternion.copy(q0); c.fov = fov; c.updateProjectionMatrix(); this.fx.setScale(k); this.world.culler.dirty = true;
  }

  // Pudełka kolizji (i niskie stropy wnętrza) na drodze kamery między punktami a i b.
  cameraBoxes(a, b) {
    const room = this.roomAt(this.me.x, this.me.y, this.me.z), m = 1;
    return [...collidersInBox(this.map, Math.min(a.x, b.x) - m, Math.min(a.z, b.z) - m, Math.max(a.x, b.x) + m, Math.max(a.z, b.z) + m), ...(room && room.floorY != null ? room.camBoxes : [])];
  }
  cameraArm(t, f, len, dt) {
    const L = armLimits(this.cameraBoxes(t, { x: t.x - f.x * len, z: t.z - f.z * len }), [t.x, t.y, t.z], [-f.x, -f.y, -f.z], len);
    this.armCut = stepCut(this.armCut, len, L, dt); return len - this.armCut;
  }

  // v35: budynek z wnętrzem, w którym jest punkt (nie na dachu i nie w piwnicy) albo null
  roomAt(x, y, z) { const kb = this.kombajn; if (kb?.room && kb.inside({ x, z }) && Math.abs(y - kb.home.y) < 3) return kb.room; for (const e of this.world.enterables) if (x > e.minX && x < e.maxX && z > e.minZ && z < e.maxZ && y < e.topY - 1 && y > e.b.y0 - 1.5) return e; return null; }
  // podłogi wnętrz są 20 cm nad terenem, a chodniki, asfalt i place 2–25 cm – postacie rysujemy na nich, a nie w nich
  floorLift(x, y, z) { const e = this.roomAt(x, y, z); return e && e.floorY != null ? Math.max(0, e.floorY - e.b.y0) : this.ground.lift(x, y, z); }

  alt(v) { return v.def?.kind === 'boat' || v.fl ? 0 : v.y - heightAt(this.map, v.x, v.z); }
  hasParaglider() { return (this.snap?.me?.inv || []).some((e) => e && e[0] === 'paraglider'); }
  canGlide() { return (this.snap?.me?.inv || []).some((e) => e && (e[0] === 'paraglider' || e[0] === 'hangglider')); }

  dispose() {
    setQualityHook(null);
    this.alive = false; this.cctv.dispose(); $('doorFade')?.classList.remove('on');
    this.npcs?.dispose(); this.effects?.dispose(); this.rain?.dispose(); this.mood?.dispose();
    sfx.setSiren(0); sfx.setEngine(null); sfx.setOtherEngine(null); sfx.setSkid(0); sfx.setAmbient(0); sfx.setRain(0);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('click', this.h.click);
    document.removeEventListener('mousemove', this.h.mousemove);
    document.removeEventListener('mousedown', this.h.mousedown);
    document.removeEventListener('mouseup', this.h.mouseup);
    document.removeEventListener('contextmenu', this.h.contextmenu);
    document.removeEventListener('keydown', this.h.keydown);
    document.removeEventListener('keyup', this.h.keyup);
    window.removeEventListener('blur', this.h.blur);
    document.removeEventListener('pointerlockchange', this.h.lock); document.removeEventListener('settings-esc', this.h.setEsc);
    window.removeEventListener('resize', this.onResize);
    document.exitPointerLock?.(); document.body.classList.remove('no-cursor');
    this.shop.dispose(); this.inv.dispose(); this.laptop.dispose(); this.hud.bigMap.dispose();
    $('shop').classList.add('hidden'); $('invPanel').classList.add('hidden'); $('bailModal').classList.add('hidden'); $('missionModal').classList.add('hidden'); $('bigmap').classList.add('hidden'); $('scoreboard').classList.add('hidden');
    this.fx.dispose();
    // zwolnienie pamięci GPU: geometrie, materiały i tekstury całej sceny
    disposeObj(this.scene);
    this.renderer.dispose();
    canvas.remove();
  }
}

// Zwalnia geometrie, materiały i tekstury obiektu (współdzielone zasoby modeli GLB zostają – patrz keep).
function disposeObj(root) {
  const geos = new Set(), mats = new Set();
  root.traverse((o) => {
    if (o.geometry && !o.geometry.userData?.shared) geos.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) mats.add(m);
  });
  for (const g of geos) g.dispose();
  for (const m of mats) disposeMaterial(m);
}
function disposeMaterial(m) {
  for (const k of ['map', 'alphaMap', 'emissiveMap', 'normalMap']) if (m[k] && m[k].isCanvasTexture) m[k].dispose();
  m.dispose();
}
// pojazd usunięty ze sceny: geometria jest wspólna z modelem GLB, zwalniamy tylko własne materiały i napisy
function disposeMaterials(root) { root.traverse((o) => { if (o.isSprite) disposeMaterial(o.material); }); }
