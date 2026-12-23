// Pojazdy. Jednostki: maxSpeed w km/h, accel w m/s², handling 0..1 (zwrotność),
// hp = wytrzymałość, seats = liczba miejsc, mass = masa względna (taranowanie).
// Zasada balansu: droższe = szybsze LUB wytrzymalsze, ale zwykle kosztem prowadzenia,
// miejsc albo zdolności terenowych. Najtańsze auto każdej drużyny jest darmowe.
//
// kind: 'moto' | 'car' | 'heli'; body: kształt modelu low-poly w kliencie.

const V = (o) => Object.freeze({ offroad: 0.55, mass: 1, ...o });

// v28 (Patryk): Lancer (dawny Shadow Supercar złodziei) jest teraz w obu drużynach, a obok niego Fiesta –
// identyczne statystyki, inny model. Cena obniżona o 5 000 $ (65 000 → 60 000).
const LANCER_STATS = { kind: 'car', price: 60000, maxSpeed: 215, accel: 11.5, handling: 0.68, hp: 180, seats: 2, mass: 1.1 };
const LANCER_DESC = 'Mitsubishi Lancer X. Jedno z najszybszych aut na wyspie. Bardzo drogie.';
const FIESTA_DESC = 'Ford Fiesta. Osiągi identyczne jak Lancer – różni się tylko wyglądem.';

export const VEHICLES = [
  // ===== POLICJA – motocykle =====
  V({ id: 'p_scout',   team: 'police', kind: 'moto', name: 'Patrol Scout 125',   price: 4000,  maxSpeed: 95,  accel: 7.5, handling: 1.00, hp: 60,  seats: 1, mass: 0.3, body: 'moto_small', desc: 'Tani motor patrolowy. Bardzo zwrotny, ale wolny.' }),
  V({ id: 'p_rider',   team: 'police', kind: 'moto', name: 'Patrol Rider 250',   price: 9000,  maxSpeed: 125, accel: 8.0, handling: 0.88, hp: 75,  seats: 2, mass: 0.35, body: 'moto_road', desc: 'Standardowy motor drogowy, zabiera pasażera.' }),
  V({ id: 'p_inter',   team: 'police', kind: 'moto', name: 'Interceptor 400',    price: 18000,  maxSpeed: 155, accel: 10.5,handling: 0.80, hp: 80,  seats: 1, mass: 0.35, body: 'moto_sport', desc: 'Szybki motor pościgowy, świetne przyspieszenie.' }),
  V({ id: 'p_hawk',    team: 'police', kind: 'moto', name: 'Highway Hawk 650',   price: 26000, maxSpeed: 180, accel: 9.0, handling: 0.60, hp: 95,  seats: 2, mass: 0.45, body: 'moto_tour', desc: 'Na długie proste. Wysoka prędkość, słabo skręca w mieście.' }),
  V({ id: 'p_enduro',  team: 'police', kind: 'moto', name: 'Enduro Guard',       price: 20000,  maxSpeed: 120, accel: 8.5, handling: 0.85, hp: 85,  seats: 1, mass: 0.35, offroad: 0.97, body: 'moto_dirt', desc: 'Terenowy: poza drogą prawie nie traci prędkości.' }),
  V({ id: 'p_thunder', team: 'police', kind: 'moto', name: 'Thunder Cop 1000',   price: 42000, maxSpeed: 205, accel: 12.0,handling: 0.62, hp: 90,  seats: 1, mass: 0.45, body: 'moto_sport', desc: 'Najszybszy motor policji. Drogi i nerwowy.' }),
  // ===== POLICJA – auta =====
  V({ id: 'p_compact', team: 'police', kind: 'car',  name: 'Patrol Compact',     price: 0,     maxSpeed: 115, accel: 5.5, handling: 0.78, hp: 160, seats: 2, mass: 1.0, body: 'hatch', desc: 'Darmowy miejski radiowóz na start.' }),
  V({ id: 'p_sedan',   team: 'police', kind: 'car',  name: 'Patrol Sedan',       price: 15000,  maxSpeed: 140, accel: 6.5, handling: 0.72, hp: 210, seats: 4, mass: 1.2, body: 'sedan', desc: 'Standardowy radiowóz, 4 miejsca.' }),
  V({ id: 'p_coupe',   team: 'police', kind: 'car',  name: 'Pursuit Coupe',      price: 34000, maxSpeed: 175, accel: 9.0, handling: 0.72, hp: 170, seats: 2, mass: 1.1, body: 'coupe', desc: 'Sportowy radiowóz do szybkich pościgów.' }),
  V({ id: 'p_suv',     team: 'police', kind: 'car',  name: 'SUV Enforcer',       price: 30000, maxSpeed: 135, accel: 6.0, handling: 0.55, hp: 360, seats: 4, mass: 2.0, offroad: 0.85, body: 'suv', desc: 'Wytrzymały, ciężki. Idealny do blokad i taranowania.' }),
  V({ id: 'p_van',     team: 'police', kind: 'car',  name: 'Van Tactical',       price: 24000, maxSpeed: 115, accel: 4.5, handling: 0.45, hp: 320, seats: 8, mass: 2.2, body: 'van', desc: 'Duży, 8 miejsc. Przerzut całego oddziału.' }),
  V({ id: 'p_gt',      team: 'police', kind: 'car',  name: 'Interceptor GT',     price: 60000, maxSpeed: 200, accel: 10.5,handling: 0.66, hp: 220, seats: 2, mass: 1.2, body: 'super', desc: 'Najszybszy radiowóz. Bardzo drogi.' }),
  // v28: Lancer i Fiesta – w obu drużynach, te same osiągi (różni je tylko wygląd)
  V({ id: 'p_lancer',  ...LANCER_STATS, team: 'police', name: 'Lancer', body: 'lancer', desc: LANCER_DESC }),
  V({ id: 'p_fiesta',  ...LANCER_STATS, team: 'police', name: 'Fiesta', body: 'fiesta', desc: FIESTA_DESC }),
  // ===== POLICJA – helikopter =====
  V({ id: 'p_heli',    team: 'police', kind: 'heli', name: 'Sky Sentinel',       price: 85000, maxSpeed: 165, accel: 6.0, handling: 0.60, hp: 220, seats: 2, mass: 1.5, offroad: 1, body: 'heli', spotlight: true, desc: 'Lekki helikopter obserwacyjny z reflektorem: podświetla złodziei na mapie całej policji. Brak uzbrojenia z miejsca.' }),

  // ===== ZŁODZIEJE – motocykle =====
  V({ id: 't_rat',     team: 'thieves', kind: 'moto', name: 'Street Rat 125',    price: 3500,  maxSpeed: 95,  accel: 7.5, handling: 1.00, hp: 55,  seats: 1, mass: 0.3, body: 'moto_small', desc: 'Tani i zwrotny.' }),
  V({ id: 't_alley',   team: 'thieves', kind: 'moto', name: 'Alley Runner 250',  price: 9000,  maxSpeed: 120, accel: 8.5, handling: 0.98, hp: 65,  seats: 1, mass: 0.3, body: 'moto_road', desc: 'Najlepszy w wąskich uliczkach: ostre skręty przy prędkości.' }),
  V({ id: 't_viper',   team: 'thieves', kind: 'moto', name: 'Night Viper 400',   price: 19000,  maxSpeed: 155, accel: 10.5,handling: 0.80, hp: 75,  seats: 2, mass: 0.35, body: 'moto_sport', desc: 'Szybki motor uliczny z miejscem dla wspólnika.' }),
  V({ id: 't_ghost',   team: 'thieves', kind: 'moto', name: 'Dirt Ghost',        price: 20000,  maxSpeed: 118, accel: 9.0, handling: 0.88, hp: 80,  seats: 1, mass: 0.35, offroad: 0.98, body: 'moto_dirt', desc: 'Terenowy: ucieczka przez pola, gdzie radiowozy grzęzną.' }),
  V({ id: 't_chopper', team: 'thieves', kind: 'moto', name: 'Outlaw Chopper',    price: 23000,  maxSpeed: 130, accel: 6.5, handling: 0.55, hp: 140, seats: 2, mass: 0.6, body: 'moto_chopper', desc: 'Wytrzymały, wolniejszy. Kufry: pasażer i duża odporność na ostrzał.' }),
  V({ id: 't_phantom', team: 'thieves', kind: 'moto', name: 'Phantom 1000',      price: 45000, maxSpeed: 210, accel: 12.0,handling: 0.62, hp: 85,  seats: 1, mass: 0.45, body: 'moto_sport', desc: 'Najszybszy motor złodziei. Najdroższy.' }),
  // ===== ZŁODZIEJE – auta =====
  V({ id: 't_rusty',   team: 'thieves', kind: 'car',  name: 'Rusty Hatch',       price: 0,     maxSpeed: 110, accel: 5.0, handling: 0.75, hp: 150, seats: 2, mass: 1.0, body: 'hatch', desc: 'Darmowy grat na start.' }),
  V({ id: 't_getaway', team: 'thieves', kind: 'car',  name: 'Getaway Sedan',     price: 15000,  maxSpeed: 145, accel: 7.0, handling: 0.72, hp: 190, seats: 4, mass: 1.2, body: 'sedan', desc: 'Standardowe auto ucieczkowe na 4 osoby.' }),
  V({ id: 't_muscle',  team: 'thieves', kind: 'car',  name: 'Muscle Bandit',     price: 32000, maxSpeed: 185, accel: 10.0,handling: 0.48, hp: 200, seats: 2, mass: 1.4, body: 'muscle', desc: 'Mocne i szybkie na prostej, słabo skręca.' }),
  V({ id: 't_heist',   team: 'thieves', kind: 'car',  name: 'Heist Van',         price: 25000, maxSpeed: 112, accel: 4.5, handling: 0.45, hp: 300, seats: 8, mass: 2.2, body: 'van', desc: 'Duża pojemność, wolny. Dla całej ekipy.' }),
  V({ id: 't_armored', team: 'thieves', kind: 'car',  name: 'Armored Crook',     price: 40000, maxSpeed: 125, accel: 5.5, handling: 0.52, hp: 450, seats: 4, mass: 2.4, offroad: 0.75, body: 'armored', desc: 'Opancerzone i bardzo wytrzymałe, ale wolniejsze.' }),
  V({ id: 't_shadow',  ...LANCER_STATS, team: 'thieves', name: 'Lancer', body: 'lancer', desc: LANCER_DESC }),
  V({ id: 't_fiesta',  ...LANCER_STATS, team: 'thieves', name: 'Fiesta', body: 'fiesta', desc: FIESTA_DESC }),
  // ===== ZŁODZIEJE – helikopter =====
  V({ id: 't_heli',    team: 'thieves', kind: 'heli', name: 'Black Raven',       price: 90000, maxSpeed: 185, accel: 7.0, handling: 0.65, hp: 200, seats: 4, mass: 1.5, offroad: 1, body: 'heli', desc: 'Szybka ucieczka i przerzut 4-osobowej ekipy między miasteczkami.' }),
];

// v11: bus z misji „Przewóz tajnego towaru” – nie ma go w sklepie ani w garażu, pojawia się tylko
// w hangarze portu po przyjęciu zlecenia. Duża furgonetka: VMAX 90 km/h, ociężała, wytrzymała.
export const MISSION_VAN = V({ id: 'm_van', team: 'thieves', kind: 'car', name: 'Furgon przemytnika', price: null, mission: true,
  maxSpeed: 90, accel: 3.4, handling: 0.4, hp: 380, seats: 2, mass: 2.6, offroad: 0.5, body: 'van', paint: 0x5b6b4e, desc: 'Bus z tajnym towarem z portu rybackiego.' });

// v29: dostawczak z misji „Dostawa z Rotexu” – stoi za sklepem przy rampie, otwiera się po rozmowie z T. Fnęgiem.
export const MISSION_ROTEX_VAN = V({ id: 'm_rotex', team: 'thieves', kind: 'car', name: 'Dostawczak z Rotexu', price: null, mission: true,
  maxSpeed: 100, accel: 3.8, handling: 0.45, hp: 400, seats: 2, mass: 2.6, offroad: 0.5, body: 'van', paint: 0xf8fafc, desc: 'Dostawczak z rampy Rotexu – 10 palet do Simona w Gamracie.' });

// v44: pick-up Kombajna (misja „Skok na domek”) – stoi z przyczepką na rynku w Szerzynach, otwiera się po przyjęciu zlecenia.
export const MISSION_PICKUP = V({ id: 'm_pickup', team: 'thieves', kind: 'car', name: 'Pick-up Kombajna', price: null, mission: true,
  maxSpeed: 105, accel: 4.2, handling: 0.5, hp: 420, seats: 2, mass: 2.4, offroad: 0.75, body: 'pickup', paint: 0x7f1d1d, desc: 'Pick-up z przyczepką – na łupy z domku.' });

// v15: wywrotka z misji „Artur do wulkanu” (model od Patryka, tools/wywrotka). Stoi zamknięta w garażu
// w Święcanach – otwiera się po rozmowie z właścicielem. [Y] podnosi / opuszcza pakę.
export const MISSION_TRUCK = V({ id: 'm_truck', team: 'thieves', kind: 'car', name: 'Wywrotka', price: null, mission: true, tipper: true, paint: 0xf2b705,
  maxSpeed: 85, accel: 3.0, handling: 0.4, hp: 450, seats: 2, mass: 3.2, offroad: 0.65, body: 'wywrotka', desc: 'Wywrotka z garażu w Święcanach. [Y] – wywrot paki.' });

// v17: nagroda z misji „Na kopaninach” – limitowany traktor Ursus C-330 (Łysy obiecywał „furę marzeń”…).
// Nie ma go w salonie: dostaje go do garażu złodziej, który odbierze nagrodę u Łysego. v24: 140 km/h, w terenie 130.
export const LIMITED_TRACTOR = V({ id: 'l_ursus', team: 'thieves', kind: 'car', name: 'Ursus C-330 (limitowany)', price: null, limited: true, paint: 0xc62828,
  maxSpeed: 140, accel: 7.5, handling: 0.66, hp: 260, seats: 1, mass: 1.9, offroad: 130 / 140, body: 'ursus', open: true, desc: 'Prezent od Łysego. Legenda polskich pól, podrasowana do 140 km/h (w terenie 130). Terenowy, ciężki, nie do zdobycia w salonie.' });
// v27: policyjna wersja traktora – dostaje ją policjant, który powstrzymał złodziei w misji Łysego
// (zerwał plakat albo powalił / skuł złodzieja, który ją robił) i potem zgłosił się do Łysego w willi.
export const LIMITED_TRACTOR_POLICE = V({ id: 'l_ursus_p', team: 'police', kind: 'car', name: 'Ursus C-330 (policyjny)', price: null, limited: true, paint: 0x1d4ed8,
  maxSpeed: 140, accel: 7.5, handling: 0.66, hp: 260, seats: 1, mass: 1.9, offroad: 130 / 140, body: 'ursus', open: true, desc: 'Łysy oddał go policji „w ramach współpracy”. Ten sam Ursus C-330 – 140 km/h (w terenie 130), terenowy i ciężki.' });
export const LIMITED_VEHICLES = [LIMITED_TRACTOR, LIMITED_TRACTOR_POLICE];

// v19: misja Ślusarza. Łódź motorowa przy pomoście latarni (kłódka: 3 uderzenia łomem) i mały samolot
// na pasie startowym na morzu (10 uderzeń łomem). Pływa się tylko po głębokiej wodzie, a samolot wznosi się
// dopiero od prędkości startowej (stall, km/h) – wolniej spada. Każde uderzenie samolotu w budynek = wybuch.
export const MISSION_BOAT = V({ id: 'm_boat', team: 'thieves', kind: 'boat', name: 'Łódź motorowa', price: null, mission: true, lockHits: 3, paint: 0xf8fafc,
  maxSpeed: 80, accel: 5.5, handling: 0.75, hp: 260, seats: 4, mass: 1.6, offroad: 1, body: 'speedboat', desc: 'Łódź motorowa spod latarni morskiej.' });
export const MISSION_PLANE = V({ id: 'm_plane', team: 'thieves', kind: 'plane', name: 'Samolot Ślusarza', price: null, mission: true, lockHits: 10, paint: 0xf1f5f9,
  maxSpeed: 230, accel: 7.5, handling: 0.7, hp: 220, seats: 2, mass: 1.4, offroad: 1, stall: 70, body: 'plane', desc: 'Mały samolot z pasa startowego na morzu.' });

export const VEHICLE_BY_ID = Object.fromEntries([...VEHICLES, MISSION_VAN, MISSION_ROTEX_VAN, MISSION_PICKUP, MISSION_TRUCK, MISSION_BOAT, MISSION_PLANE, ...LIMITED_VEHICLES].map((v) => [v.id, v]));

export function vehiclesForTeam(team) {
  return VEHICLES.filter((v) => v.team === team);
}

export function freeVehicleFor(team) {
  return VEHICLES.find((v) => v.team === team && v.price === 0);
}

// Promień kolizji / trafienia pojazdu (m) wg typu.
// v27: strzelanie pasażera przez okno. Działa w zamkniętych pojazdach (auto, helikopter, łódź) – na motocyklu
// i w traktorze bez kabiny pasażer i tak siedzi na wierzchu. Kierowca (miejsce 0) nie strzela.
// Miejsca: 0 = kierowca (lewa strona), 1 = prawy przód, 2 = lewy tył, 3 = prawy tył, 4… dalej do tyłu.
export const canWindowShoot = (def, seat) => !!def && seat > 0 && !def.open && (def.kind === 'car' || def.kind === 'heli' || def.kind === 'boat');
// Okno miejsca w układzie pojazdu: side (+1 = prawa burta), r = odległość okna od osi, f = do przodu, y = wysokość ramion nad v.y.
export function windowSeat(def, seat) {
  const big = def.body === 'van' || def.body === 'armored' || def.body === 'wywrotka';
  const side = seat % 2 === 1 ? 1 : -1, row = Math.floor(seat / 2);
  if (def.kind === 'heli') return { side, r: 1.15, f: 0.4 - row * 1.0, y: 1.55 };
  if (def.kind === 'boat') return { side, r: 1.0, f: 0.2 - row * 1.1, y: 1.45 };
  return { side, r: big ? 1.12 : 0.92, f: 0.12 - row * (big ? 1.15 : 0.85), y: big ? 1.75 : 1.25 };
}
// Pozycja ramion pasażera wychylonego przez okno (świat). Prawa strona pojazdu = (−cos yaw, sin yaw).
export function windowPos(v, def, seat, out = 0.25) {
  const w = windowSeat(def, seat), sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), k = w.side * (w.r + out);
  return { x: v.x + sy * w.f - cy * k, y: v.y + w.y, z: v.z + cy * w.f + sy * k, side: w.side };
}
// Czy kierunek strzału (dx, dz) wychodzi przez okno tej burty (nie przez dach / środek auta): kąt od kierunku
// „na zewnątrz” najwyżej WINDOW_ARC.
export const WINDOW_ARC = 1.45; // ~83°
export function windowAimOk(v, side, dx, dz, arc = WINDOW_ARC) {
  const ox = -Math.cos(v.yaw) * side, oz = Math.sin(v.yaw) * side, l = Math.hypot(dx, dz);
  if (l < 1e-6) return false;
  return (ox * dx + oz * dz) / l >= Math.cos(arc);
}

// v42: rzeczywiste wymiary nadwozi bez lusterek (połowa szerokości i długości, m; zmierzone na modelach) – zderzenia z autami NPC i znakami.
const BODY_SIZE = { hatch: [0.92, 2.0], sedan: [0.94, 2.42], coupe: [0.95, 2.32], muscle: [0.98, 2.58], suv: [1.0, 2.44], van: [1.03, 2.7], pickup: [1.0, 2.7], armored: [1.1, 2.65], super: [0.98, 2.34], lancer: [0.94, 2.32], fiesta: [0.92, 2.0], wywrotka: [1.4, 3.7] };
export function vehicleSize(def) { const [hw, hl] = BODY_SIZE[def.body] || (def.kind === 'moto' ? [0.4, 1.1] : [1.0, 2.2]); return { hw, hl }; }

export function vehicleRadius(def) {
  if (def.kind === 'moto') return 1.1;
  if (def.kind === 'heli') return 3.2;
  if (def.kind === 'plane') return 4.2;
  if (def.kind === 'boat') return 2.8;
  if (def.body === 'van' || def.body === 'armored' || def.body === 'pickup') return 2.6;
  if (def.body === 'wywrotka') return 2.8;
  return 2.2;
}

// v43: obrys kadłuba (i skrzydeł) w układzie pojazdu: [prawo od, do, przód od, do] – do ciosów łomem w zamek.
// Wcześniej sprawdzana była kula wokół środka: kto stał tuż przy samolocie, był w jej środku i cios „przelatywał”.
const HULL = { plane: { body: [-0.7, 0.7, -6, 4], wing: [-5.5, 5.5, -0.2, 1.7] }, boat: { body: [-1.25, 1.25, -3.6, 4.6] } };
// Czy cios zadany z (x, z) w kierunku (dx, dz) sięga obrysu pojazdu v?
export function meleeHitsHull(v, def, x, z, dx, dz, range) {
  const H = HULL[def.kind], l = Math.hypot(dx, dz);
  if (!H || l < 1e-6) return false;
  const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), rx = x - v.x, rz = z - v.z;
  const s = -cy * rx + sy * rz, f = sy * rx + cy * rz, ds = (-cy * dx + sy * dz) / l, df = (sy * dx + cy * dz) / l;
  // odległość do najbliższego punktu prostokąta i to, na ile cios jest w jego stronę (1 = prosto, 0 = bokiem)
  const near = ([s0, s1, f0, f1], ps = s, pf = f) => {
    const a = Math.max(s0, Math.min(s1, ps)) - ps, b = Math.max(f0, Math.min(f1, pf)) - pf, d = Math.hypot(a, b);
    return { d, dot: d < 1e-3 ? 1 : (a * ds + b * df) / d };
  };
  const body = near(H.body);
  const underWing = !!H.wing && near(H.wing).d < 1e-3;
  if (underWing && body.dot > 0) return true;                       // pod skrzydłem: wystarczy stać przodem do kadłuba
  for (const b of underWing || !H.wing ? [H.body] : [H.body, H.wing]) {
    const n = near(b);
    if (n.d <= range + 0.6 && n.dot >= 0.5) return true;
    for (let t = 0.3; t <= range + 1.2; t += 0.3) if (near(b, s + ds * t, f + df * t).d <= 0.5 && n.dot > 0) return true; // skośnie
  }
  return false;
}

export const KMH = 1 / 3.6; // km/h -> m/s
// v19: pojazdy latające (bez kół i bez potrąceń z powietrza)
export const isAir = (def) => !!def && (def.kind === 'heli' || def.kind === 'plane');
