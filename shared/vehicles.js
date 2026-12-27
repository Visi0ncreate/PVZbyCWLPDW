// Pojazdy. Jednostki: maxSpeed w km/h, accel w m/s², handling 0..1 (zwrotność),
// hp = wytrzymałość, seats = liczba miejsc, mass = masa względna (taranowanie).
// Zasada balansu: droższe = szybsze LUB wytrzymalsze, ale zwykle kosztem prowadzenia,
// miejsc albo zdolności terenowych. Najtańsze auto każdej drużyny jest darmowe.
//
// kind: 'moto' | 'car' | 'heli'; body: kształt modelu low-poly w kliencie.

const V = (o) => Object.freeze({ offroad: 0.55, mass: 1, ...o });

// v59 (Patryk): Heist Van i osobny Lancer zniknęły z gry. Model Lancera (body lancer) mają Getaway Sedan i Patrol Sedan,
// Fiesta (body fiesta, nazwa Iskra) jest autem ze średniej półki, Muscle Bandit wszedł na miejsce Lancera, a najdroższy jest Wicher.
// Te trzy auta są w obu drużynach z identycznymi osiągami.
const ISKRA_STATS = { kind: 'car', name: 'Iskra', price: 28000, maxSpeed: 172, accel: 9.0, handling: 0.84, hp: 165, seats: 4, mass: 1.0, body: 'fiesta', desc: 'Mały, szybki hatchback. Najlepiej skręca ze wszystkich aut, ale jest delikatny.' };
const WICHER_STATS = { kind: 'car', name: 'Wicher', price: 80000, maxSpeed: 225, accel: 12.0, handling: 0.74, hp: 240, seats: 2, mass: 1.25, body: 'wicher', desc: 'Sportowe coupe. Najszybsze i najdroższe auto na wyspie, ale tylko dla 2 osób.' };
// v58: terenówka według zdjęcia Patryka (bez marki) – szybsza po ziemi niż na ulicy: 165 km/h w terenie, 130 na drodze
const TARAN_STATS = { kind: 'car', name: 'Taran 4x4', price: 42000, maxSpeed: 165, accel: 8.0, handling: 0.6, hp: 350, seats: 4, mass: 1.9, onroad: 130 / 165, offroad: 1, body: 'taran', desc: 'Terenówka na wielkich kołach: 165 km/h po ziemi, 130 na ulicy. Wytrzymała, zabiera 4 osoby.' };

// v70: mocniejsze auta (od 32 000 $) mają ok. 15–20% więcej wytrzymałości; tańsze, motocykle i helikoptery bez zmian.
export const VEHICLES = [
  // ===== POLICJA – motocykle =====
  V({ id: 'p_scout',   team: 'police', kind: 'moto', name: 'Patrol Scout 125',   price: 3000,  maxSpeed: 125,  accel: 7.5, handling: 1.00, hp: 60,  seats: 1, mass: 0.3, body: 'moto_small', desc: 'Tani motor patrolowy. Bardzo zwrotny, trochę szybszy od darmowego radiowozu.' }),
  V({ id: 'p_rider',   team: 'police', kind: 'moto', name: 'Patrol Rider 250',   price: 9000,  maxSpeed: 125, accel: 8.0, handling: 0.88, hp: 75,  seats: 2, mass: 0.35, body: 'moto_road', desc: 'Standardowy motor drogowy, zabiera pasażera.' }),
  V({ id: 'p_inter',   team: 'police', kind: 'moto', name: 'Interceptor 400',    price: 18000,  maxSpeed: 155, accel: 10.5,handling: 0.80, hp: 80,  seats: 1, mass: 0.35, body: 'moto_sport', desc: 'Szybki motor pościgowy, świetne przyspieszenie.' }),
  V({ id: 'p_hawk',    team: 'police', kind: 'moto', name: 'Highway Hawk 650',   price: 26000, maxSpeed: 180, accel: 9.0, handling: 0.60, hp: 95,  seats: 2, mass: 0.45, body: 'moto_tour', desc: 'Na długie proste. Wysoka prędkość, słabo skręca w mieście.' }),
  V({ id: 'p_enduro',  team: 'police', kind: 'moto', name: 'Enduro Guard',       price: 20000,  maxSpeed: 120, accel: 8.5, handling: 0.85, hp: 85,  seats: 1, mass: 0.35, offroad: 0.97, body: 'moto_dirt', desc: 'Terenowy: poza drogą prawie nie traci prędkości.' }),
  V({ id: 'p_thunder', team: 'police', kind: 'moto', name: 'Thunder Cop 1000',   price: 42000, maxSpeed: 205, accel: 12.0,handling: 0.62, hp: 90,  seats: 1, mass: 0.45, body: 'moto_sport', desc: 'Najszybszy motor policji. Drogi i nerwowy.' }),
  // ===== POLICJA – auta (od najtańszego) =====
  V({ id: 'p_compact', team: 'police', kind: 'car',  name: 'Patrol Compact',     price: 0,     maxSpeed: 120, accel: 5.8, handling: 0.78, hp: 160, seats: 2, mass: 1.0, body: 'hatch', desc: 'Darmowy miejski radiowóz na start.' }),
  V({ id: 'p_sedan',   team: 'police', kind: 'car',  name: 'Patrol Sedan',       price: 14000, maxSpeed: 150, accel: 7.2, handling: 0.73, hp: 210, seats: 4, mass: 1.2, body: 'lancer', desc: 'Standardowy radiowóz, 4 miejsca.' }),
  V({ id: 'p_van',     team: 'police', kind: 'car',  name: 'Van Tactical',       price: 20000, maxSpeed: 125, accel: 5.0, handling: 0.48, hp: 340, seats: 8, mass: 2.2, body: 'van', desc: 'Duży, 8 miejsc. Przerzut całego oddziału.' }),
  V({ id: 'p_fiesta',  ...ISKRA_STATS, team: 'police' }),
  V({ id: 'p_suv',     team: 'police', kind: 'car',  name: 'SUV Enforcer',       price: 32000, maxSpeed: 145, accel: 6.5, handling: 0.56, hp: 440, seats: 4, mass: 2.0, offroad: 0.85, body: 'suv', desc: 'Wytrzymały, ciężki. Idealny do blokad i taranowania.' }),
  V({ id: 'p_coupe',   team: 'police', kind: 'car',  name: 'Pursuit Coupe',      price: 38000, maxSpeed: 188, accel: 9.8, handling: 0.74, hp: 210, seats: 2, mass: 1.1, body: 'coupe', desc: 'Sportowy radiowóz do szybkich pościgów.' }),
  V({ id: 'p_taran',   ...TARAN_STATS, team: 'police' }),
  V({ id: 'p_gt',      team: 'police', kind: 'car',  name: 'Interceptor GT',     price: 58000, maxSpeed: 208, accel: 11.0,handling: 0.68, hp: 260, seats: 2, mass: 1.2, body: 'super', desc: 'Bardzo szybki radiowóz na długie pościgi.' }),
  V({ id: 'p_wicher',  ...WICHER_STATS, team: 'police' }),
  // ===== POLICJA – helikopter =====
  V({ id: 'p_heli',    team: 'police', kind: 'heli', name: 'Sky Sentinel',       price: 85000, maxSpeed: 165, accel: 6.0, handling: 0.60, hp: 220, seats: 2, mass: 1.5, offroad: 1, body: 'heli', spotlight: true, desc: 'Lekki helikopter obserwacyjny z reflektorem: podświetla złodziei na mapie całej policji. Brak uzbrojenia z miejsca.' }),

  // ===== ZŁODZIEJE – motocykle =====
  V({ id: 't_rat',     team: 'thieves', kind: 'moto', name: 'Street Rat 125',    price: 3000,  maxSpeed: 125,  accel: 7.5, handling: 1.00, hp: 55,  seats: 1, mass: 0.3, body: 'moto_small', desc: 'Tani i zwrotny.' }),
  V({ id: 't_alley',   team: 'thieves', kind: 'moto', name: 'Alley Runner 250',  price: 9000,  maxSpeed: 120, accel: 8.5, handling: 0.98, hp: 65,  seats: 1, mass: 0.3, body: 'moto_road', desc: 'Najlepszy w wąskich uliczkach: ostre skręty przy prędkości.' }),
  V({ id: 't_viper',   team: 'thieves', kind: 'moto', name: 'Night Viper 400',   price: 19000,  maxSpeed: 155, accel: 10.5,handling: 0.80, hp: 75,  seats: 2, mass: 0.35, body: 'moto_sport', desc: 'Szybki motor uliczny z miejscem dla wspólnika.' }),
  V({ id: 't_ghost',   team: 'thieves', kind: 'moto', name: 'Dirt Ghost',        price: 20000,  maxSpeed: 118, accel: 9.0, handling: 0.88, hp: 80,  seats: 1, mass: 0.35, offroad: 0.98, body: 'moto_dirt', desc: 'Terenowy: ucieczka przez pola, gdzie radiowozy grzęzną.' }),
  V({ id: 't_chopper', team: 'thieves', kind: 'moto', name: 'Outlaw Chopper',    price: 13000,  maxSpeed: 130, accel: 6.5, handling: 0.55, hp: 140, seats: 2, mass: 0.6, body: 'moto_chopper', desc: 'Wytrzymały, wolniejszy. Kufry: pasażer i duża odporność na ostrzał.' }),
  V({ id: 't_phantom', team: 'thieves', kind: 'moto', name: 'Phantom 1000',      price: 45000, maxSpeed: 210, accel: 12.0,handling: 0.62, hp: 85,  seats: 1, mass: 0.45, body: 'moto_sport', desc: 'Najszybszy motor złodziei. Najdroższy.' }),
  // ===== ZŁODZIEJE – auta (od najtańszego) =====
  V({ id: 't_rusty',   team: 'thieves', kind: 'car',  name: 'Rusty Hatch',       price: 0,     maxSpeed: 115, accel: 5.4, handling: 0.76, hp: 150, seats: 4, mass: 1.0, body: 'astra', desc: 'Darmowy grat na start, 4 miejsca.' }),
  V({ id: 't_getaway', team: 'thieves', kind: 'car',  name: 'Getaway Sedan',     price: 14000, maxSpeed: 152, accel: 7.4, handling: 0.74, hp: 190, seats: 4, mass: 1.2, body: 'lancer', desc: 'Standardowe auto ucieczkowe na 4 osoby.' }),
  V({ id: 't_fiesta',  ...ISKRA_STATS, team: 'thieves' }),
  V({ id: 't_armored', team: 'thieves', kind: 'car',  name: 'Armored Crook',     price: 36000, maxSpeed: 132, accel: 5.8, handling: 0.53, hp: 520, seats: 4, mass: 2.4, offroad: 0.75, body: 'armored', desc: 'Opancerzone i bardzo wytrzymałe, ale wolniejsze.' }),
  V({ id: 't_taran',   ...TARAN_STATS, team: 'thieves' }),
  V({ id: 't_muscle',  team: 'thieves', kind: 'car',  name: 'Muscle Bandit',     price: 55000, maxSpeed: 206, accel: 11.2,handling: 0.60, hp: 270, seats: 2, mass: 1.4, body: 'muscle', desc: 'Mocne i bardzo szybkie na prostej, gorzej skręca.' }),
  V({ id: 't_wicher',  ...WICHER_STATS, team: 'thieves' }),
  // ===== ZŁODZIEJE – helikopter =====
  V({ id: 't_heli',    team: 'thieves', kind: 'heli', name: 'Black Raven',       price: 90000, maxSpeed: 185, accel: 7.0, handling: 0.65, hp: 200, seats: 4, mass: 1.5, offroad: 1, body: 'heli', desc: 'Szybka ucieczka i przerzut 4-osobowej ekipy między miasteczkami.' }),
];

// v11: bus z misji „Przewóz tajnego towaru” – nie ma go w sklepie ani w garażu, pojawia się tylko
// w hangarze portu po przyjęciu zlecenia. Duża furgonetka: VMAX 90 km/h, ociężała, wytrzymała.
export const MISSION_VAN = V({ id: 'm_van', team: 'thieves', kind: 'car', name: 'Furgon przemytnika', price: null, mission: true,
  maxSpeed: 90, accel: 3.4, handling: 0.4, hp: 380, seats: 2, mass: 2.6, offroad: 0.5, body: 'van', paint: 0x5b6b4e, desc: 'Bus z tajnym towarem z portu rybackiego.' });

// v29: dostawczak z misji „Dostawa z Rotexu” – stoi za sklepem przy rampie, otwiera się po rozmowie z T. Fnęgiem.
export const MISSION_ROTEX_VAN = V({ id: 'm_rotex', team: 'thieves', kind: 'car', name: 'Dostawczak z Cichego Sklepu', price: null, mission: true,
  maxSpeed: 100, accel: 3.8, handling: 0.45, hp: 400, seats: 2, mass: 2.6, offroad: 0.5, body: 'van', paint: 0xf8fafc, desc: 'Dostawczak z rampy Cichego Sklepu – 10 palet do Kierownika Sprzedaży w Strefie Przemysłowej.' });

// v44: pick-up Kombajna (misja „Skok na domek”) – stoi z przyczepką na rynku w Szerzynach, otwiera się po przyjęciu zlecenia.
export const MISSION_PICKUP = V({ id: 'm_pickup', team: 'thieves', kind: 'car', name: 'Pick-up Włamywacza', price: null, mission: true,
  maxSpeed: 105, accel: 4.2, handling: 0.5, hp: 420, seats: 2, mass: 2.4, offroad: 0.75, body: 'pickup', paint: 0x7f1d1d, desc: 'Pick-up z przyczepką – na łupy z domku.' });

// v15: wywrotka z misji „Artur do wulkanu” (model od Patryka, tools/wywrotka). Stoi zamknięta w garażu
// w Święcanach – otwiera się po rozmowie z właścicielem. [Y] podnosi / opuszcza pakę.
export const MISSION_TRUCK = V({ id: 'm_truck', team: 'thieves', kind: 'car', name: 'Wywrotka', price: null, mission: true, tipper: true, paint: 0xf2b705,
  maxSpeed: 85, accel: 3.0, handling: 0.4, hp: 450, seats: 2, mass: 3.2, offroad: 0.65, body: 'wywrotka', desc: 'Wywrotka z garażu w Zielonych Polach. [Y] – wywrot paki.' });

// v17: nagroda z misji „Na kopaninach” – limitowany Traktor Łysego (Łysy obiecywał „furę marzeń”…).
// Nie ma go w salonie: dostaje go do garażu złodziej, który odbierze nagrodę u Łysego. v57: 120 km/h na drodze, 145 w terenie (onroad = część maxSpeed na asfalcie).
export const LIMITED_TRACTOR = V({ id: 'l_ursus', team: 'thieves', kind: 'car', name: 'Traktor Łysego', price: null, limited: true, paint: 0xc62828,
  maxSpeed: 145, accel: 7.5, handling: 0.66, hp: 260, seats: 1, mass: 1.9, onroad: 120 / 145, offroad: 1, body: 'ursus', open: true, desc: 'Prezent od Łysego. Legenda polskich pól, podrasowana: 145 km/h po ziemi, 120 na drodze. Terenowy, ciężki, nie do zdobycia w salonie.' });
// v27: policyjna wersja traktora – dostaje ją policjant, który powstrzymał złodziei w misji Łysego
// (zerwał plakat albo powalił / skuł złodzieja, który ją robił) i potem zgłosił się do Łysego w willi.
export const LIMITED_TRACTOR_POLICE = V({ id: 'l_ursus_p', team: 'police', kind: 'car', name: 'Traktor Łysego (policyjny)', price: null, limited: true, paint: 0x1d4ed8,
  maxSpeed: 145, accel: 7.5, handling: 0.66, hp: 260, seats: 1, mass: 1.9, onroad: 120 / 145, offroad: 1, body: 'ursus', open: true, desc: 'Łysy oddał go policji „w ramach współpracy”. Ten sam traktor – 145 km/h po ziemi, 120 na drodze, terenowy i ciężki.' });
export const LIMITED_VEHICLES = [LIMITED_TRACTOR, LIMITED_TRACTOR_POLICE];

// v19: misja Ślusarza. Łódź motorowa przy pomoście latarni (kłódka: 3 uderzenia łomem) i mały samolot
// na pasie startowym na morzu (10 uderzeń łomem). Pływa się tylko po głębokiej wodzie, a samolot wznosi się
// dopiero od prędkości startowej (stall, km/h) – wolniej spada. Każde uderzenie samolotu w budynek = wybuch.
export const MISSION_BOAT = V({ id: 'm_boat', team: 'thieves', kind: 'boat', name: 'Łódź motorowa', price: null, mission: true, lockHits: 3, paint: 0xf8fafc,
  maxSpeed: 110, accel: 9, handling: 0.75, hp: 260, seats: 4, mass: 1.6, offroad: 1, body: 'speedboat', desc: 'Łódź motorowa spod latarni morskiej.' });
// v55: zwykłe łodzie dla każdego (obie drużyny, bez kluczyków) – miejsca: map.freeBoats, serwer: systems/boats.js
export const FREE_BOAT = V({ id: 'w_boat', team: 'free', kind: 'boat', name: 'Łódka', price: null, free: true, paint: 0x2563eb,
  maxSpeed: 110, accel: 8.5, handling: 0.75, hp: 220, seats: 4, mass: 1.5, offroad: 1, body: 'speedboat', desc: 'Łódka z rzeki albo z portu. Kto pierwszy, ten płynie.' });
export const MISSION_PLANE = V({ id: 'm_plane', team: 'thieves', kind: 'plane', name: 'Samolot Rybaka', price: null, mission: true, lockHits: 10, paint: 0xf1f5f9,
  maxSpeed: 230, accel: 7.5, handling: 0.7, hp: 220, seats: 2, mass: 1.4, offroad: 1, stall: 70, body: 'plane', desc: 'Mały samolot z pasa startowego na morzu.' });

// Auta cywilne ukradzione kierowcom NPC (shared/carjack.js): id = 'n_' + typ z shared/traffic.js (bez autobusów), najwyżej 45 km/h także z górki (limiter).
const civ = (id, name, body, seats, hp, mass, handling = 0.7) => V({ id: 'n_' + id, team: 'civ', kind: 'car', name, price: null, free: true, civ: true, limiter: true, maxSpeed: 45, accel: 4.5, offroad: 0.8, handling, hp, seats, mass, body, desc: '' });
export const CIV_VEHICLES = [
  civ('hatch', 'Hatchback', 'hatch', 2, 140, 1.0, 0.76), civ('sedan', 'Sedan', 'sedan', 4, 160, 1.2), civ('kombi', 'Kombi', 'kombi', 4, 160, 1.2), civ('mikro', 'Miejskie autko', 'mikro', 2, 110, 0.85, 0.8),
  civ('suv', 'SUV', 'suv', 4, 220, 1.6, 0.6), civ('pickup', 'Pick-up', 'pickup', 2, 220, 1.7, 0.6), civ('coupe', 'Coupe', 'coupe', 2, 150, 1.1, 0.74), civ('van', 'Dostawczak', 'van', 2, 240, 2.0, 0.5),
  civ('taxi', 'Taksówka', 'sedan', 4, 160, 1.2), civ('kontener', 'Ciężarówka', 'kontener', 2, 280, 2.4, 0.45), civ('muscle', 'Muscle car', 'muscle', 2, 180, 1.4, 0.62),
];

export const VEHICLE_BY_ID = Object.fromEntries([...VEHICLES, ...CIV_VEHICLES, MISSION_VAN, MISSION_ROTEX_VAN, MISSION_PICKUP, MISSION_TRUCK, MISSION_BOAT, FREE_BOAT, MISSION_PLANE, ...LIMITED_VEHICLES].map((v) => [v.id, v]));

export function vehiclesForTeam(team) {
  return VEHICLES.filter((v) => v.team === team);
}

export function freeVehicleFor(team) {
  return VEHICLES.find((v) => v.team === team && v.price === 0);
}

// v64: najdroższe auto drużyny (bez motocykli i helikoptera)
export function topCarFor(team) {
  return VEHICLES.filter((v) => v.team === team && v.kind === 'car').reduce((a, b) => (b.price > a.price ? b : a));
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
  if (def.body === 'taran') return { side, r: 0.95, f: 0.05 - row * 0.95, y: 1.6 };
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

// v50: kabiny z przezroczystymi szybami. Układ pojazdu: l = w lewo (+X modelu, strona kierowcy), y = nad v.y, f = do przodu.
// w – pół szerokości na wysokości szyb, y0/y1 – dolna krawędź szyb i dach, zf/zr – środek szyby przedniej i tylnej,
// split – słupek między przednią a tylną szybą boczną, seat – [l, y, f] bioder kierowcy, back – f tylnych siedzeń,
// roof – spód dachu nad głową na przednich i tylnych siedzeniach (zmierzony na modelach),
// solid – za kabiną ściana bez okien (dostawczak, pick-up, wywrotka).
export const CABINS = {
  hatch: { w: 0.73, y0: 0.92, y1: 1.5, zf: 0.62, zr: -1.65, split: -0.32, seat: [0.35, 0.5, -0.08], roof: [1.5] },
  sedan: { w: 0.74, y0: 0.92, y1: 1.46, zf: 0.68, zr: -1.35, split: -0.32, seat: [0.36, 0.48, -0.08], back: -0.98, roof: [1.46, 1.36] },
  coupe: { w: 0.74, y0: 0.86, y1: 1.3, zf: 0.48, zr: -1.28, split: -0.62, seat: [0.37, 0.4, -0.16], roof: [1.33] },
  suv: { w: 0.84, y0: 1.12, y1: 1.84, zf: 0.88, zr: -2.2, split: -0.12, seat: [0.4, 0.8, 0.08], back: -0.92, roof: [1.87, 1.88] },
  van: { w: 0.9, y0: 1.2, y1: 2.2, zf: 1.62, zr: -2.6, split: 0.28, seat: [0.45, 1.02, 0.66], solid: true, roof: [2.25] },
  super: { w: 0.74, y0: 0.78, y1: 1.15, zf: 0.6, zr: -1.18, split: -0.6, seat: [0.38, 0.33, -0.1], roof: [1.22] },
  muscle: { w: 0.78, y0: 0.93, y1: 1.4, zf: 0.45, zr: -1.2, split: -0.6, seat: [0.38, 0.45, -0.2], roof: [1.42] },
  armored: { w: 0.94, y0: 1.32, y1: 2.12, zf: 1.06, zr: -2.5, split: -0.1, seat: [0.45, 1.02, 0.34], back: -0.7, roof: [2.18, 2.18] },
  pickup: { w: 0.82, y0: 1.1, y1: 1.83, zf: 0.95, zr: -0.76, split: -0.6, seat: [0.4, 0.8, 0.1], solid: true, roof: [1.86] },
  lancer: { w: 0.77, y0: 0.95, y1: 1.49, zf: 0.6, zr: -1.4, split: -0.28, seat: [0.36, 0.48, -0.06], back: -0.95, roof: [1.47, 1.37] },
  fiesta: { w: 0.74, y0: 0.96, y1: 1.48, zf: 0.56, zr: -1.8, split: -0.21, seat: [0.35, 0.48, -0.02], back: -0.88, roof: [1.43, 1.46] },
  wicher: { w: 0.77, y0: 0.9, y1: 1.35, zf: 0.6, zr: -1.4, split: -0.64, seat: [0.37, 0.42, -0.12], roof: [1.33] },
  astra: { w: 0.73, y0: 0.93, y1: 1.42, zf: 0.54, zr: -1.5, split: -0.28, seat: [0.35, 0.46, -0.04], back: -0.9, roof: [1.42, 1.34] },
  taran: { w: 0.78, y0: 1.27, y1: 1.88, zf: 0.85, zr: -2.15, split: -0.14, seat: [0.36, 0.95, -0.02], back: -0.95, roof: [1.95, 1.95] },
  kombi: { w: 0.75, y0: 0.94, y1: 1.5, zf: 0.7, zr: -2.05, split: -0.31, seat: [0.36, 0.48, -0.06], back: -1.0, roof: [1.48, 1.5] },
  mikro: { w: 0.68, y0: 0.95, y1: 1.55, zf: 0.75, zr: -1.45, split: -0.42, seat: [0.33, 0.55, 0.02], roof: [1.54] },
  kontener: { w: 0.93, y0: 1.18, y1: 2.16, zf: 2.45, zr: 0.85, split: 1.0, seat: [0.45, 1.0, 1.45], solid: true, roof: [2.18] },
  wywrotka: { w: 1.2, y0: 2.1, y1: 2.95, zf: 3.45, zr: 1.75, split: 1.95, seat: [0.55, 1.72, 2.4], solid: true, roof: [2.88] },
};
export const cabinOf = (def) => (def && def.kind === 'car' && !def.open && CABINS[def.body]) || null;
// Czy siedzących widać (i można ich trafić) – w autach przez szyby, w łodzi wprost. Helikopter i samolot mają ciemne szyby.
export const showsSeats = (def) => !!def && (def.kind === 'boat' || !!cabinOf(def));
export const GUNWALE = { l: 1.12, y: 0.95 }; // v55: burta łodzi (pół szerokości i wysokość krawędzi) – tego łapie się pływak
const BOAT_SEATS = [[0.52, 0.93, -0.58], [-0.52, 0.93, -0.58], [0.5, 0.9, -2.3], [-0.5, 0.9, -2.3]];
// Miejsce siedzące: { l, y, f, top } – biodra i sufit nad nimi; null, gdy pasażer jedzie w zamkniętej części (paka dostawczaka).
export function seatPos(def, seat) {
  if (!showsSeats(def) || seat < 0) return null;
  if (def.kind === 'boat') { const s = BOAT_SEATS[seat]; return s ? { l: s[0], y: s[1], f: s[2], top: 9 } : null; }
  const C = cabinOf(def), row = Math.floor(seat / 2), side = seat % 2 ? -1 : 1;
  if (row && (C.back == null || row > 1)) return null;
  return { l: side * C.seat[0], y: C.seat[1], f: row ? C.back : C.seat[2], top: C.roof[row] };
}
// Siedzący człowiek (także w kapturze albo czapce) sięga tyle nad biodra; w niskim aucie jest mniejszy, żeby głowa mieściła się pod dachem.
export const SIT_H = 1.05;
export const sitScale = (S) => Math.min(1, (S.top - 0.05 - S.y) / SIT_H);
// Szyby: numer bitu w v.gb (zbite). Bok: przednia / tylna, lewa / prawa.
export const PANE = { FRONT: 0, REAR: 1, FL: 2, FR: 3, RL: 4, RR: 5 };
// Środek szyby w świecie (gdzie sypie się szkło).
export function panePos(def, v, pane) {
  const C = cabinOf(def); if (!C) return { x: v.x, y: v.y + 1, z: v.z };
  const y = (C.y0 + C.y1) / 2, l = pane < 2 ? 0 : (pane % 2 ? -1 : 1) * C.w, f = pane === PANE.FRONT ? C.zf - 0.2 : pane === PANE.REAR ? C.zr : pane < 4 ? (C.split + C.zf) / 2 - 0.2 : (C.split + C.zr) / 2, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
  return { x: v.x + c * l + s * f, y: v.y + y, z: v.z - s * l + c * f };
}
const toLocal = (v, ox, oy, oz, dx, dy, dz) => {
  const s = Math.sin(v.yaw), c = Math.cos(v.yaw), rx = ox - v.x, rz = oz - v.z;
  return { l: c * rx - s * rz, y: oy - v.y, f: s * rx + c * rz, dl: c * dx - s * dz, dy, df: s * dx + c * dz };
};
// Przez którą szybę promień wpada do kabiny: { t, pane } albo null (dach, blacha, słupek ściany).
export function paneHit(def, v, ox, oy, oz, dx, dy, dz) {
  const C = cabinOf(def); if (!C) return null;
  const q = toLocal(v, ox, oy, oz, dx, dy, dz); let t0 = -Infinity, t1 = Infinity, ax = -1;
  for (const [i, o, d, a, b] of [[0, q.l, q.dl, -C.w, C.w], [1, q.y, q.dy, C.y0, C.y1], [2, q.f, q.df, C.zr, C.zf]]) {
    if (Math.abs(d) < 1e-9) { if (o < a || o > b) return null; continue; }
    const p = (a - o) / d, r = (b - o) / d, lo = Math.min(p, r), hi = Math.max(p, r);
    if (lo > t0) { t0 = lo; ax = i; } if (hi < t1) t1 = hi;
  }
  if (t0 < 0 || t0 > t1 || ax === 1) return null;
  const f = q.f + q.df * t0;
  if (ax === 2) { const front = q.df < 0; return !front && C.solid ? null : { t: t0, pane: front ? PANE.FRONT : PANE.REAR }; }
  const left = q.dl < 0, fore = f > C.split;
  return !fore && C.solid ? null : { t: t0, pane: fore ? (left ? PANE.FL : PANE.FR) : left ? PANE.RL : PANE.RR };
}
// Trafienie siedzącego: { t, pane } (pane = null w łodzi). Liczy się to, co widać nad burtą: tułów i głowa.
export function seatHit(def, v, seat, ox, oy, oz, dx, dy, dz) {
  const S = seatPos(def, seat); if (!S) return null;
  const C = cabinOf(def), q = toLocal(v, ox, oy, oz, dx, dy, dz), a = q.dl * q.dl + q.df * q.df; if (a < 1e-9) return null;
  const pane = C ? paneHit(def, v, ox, oy, oz, dx, dy, dz) : null; if (C && !pane) return null;
  const R = 0.34, el = q.l - S.l, ef = q.f - (S.f - 0.06), b = el * q.dl + ef * q.df, D = b * b - a * (el * el + ef * ef - R * R); if (D < 0) return null;
  const t = (-b - Math.sqrt(D)) / a, y = q.y + q.dy * t; if (t < 0 || y < S.y - 0.1 || y > Math.min(S.top, S.y + 0.98)) return null;
  // v67: strefa – głowa wystaje nad ramiona, a z boku tułowia są ręce
  const near = -b / a, side = Math.sqrt(Math.max(0, el * el + ef * ef - b * b / a)), up = (q.y + q.dy * near - S.y) / sitScale(S);
  return { t, pane: pane ? pane.pane : null, zone: up > 0.72 ? (side < 0.2 ? 'head' : 'limb') : side < 0.24 ? 'torso' : 'limb' };
}

// v42: rzeczywiste wymiary nadwozi bez lusterek (połowa szerokości i długości, m; zmierzone na modelach) – zderzenia z autami NPC i znakami.
const BODY_SIZE = { hatch: [0.92, 2.0], sedan: [0.94, 2.42], coupe: [0.95, 2.32], muscle: [0.98, 2.58], suv: [1.0, 2.44], van: [1.03, 2.7], pickup: [1.0, 2.7], armored: [1.1, 2.65], super: [0.98, 2.34], lancer: [0.94, 2.32], fiesta: [0.92, 2.0], wicher: [0.98, 2.4], astra: [0.9, 2.06], taran: [0.98, 2.4], wywrotka: [1.4, 3.7], kombi: [0.94, 2.4], mikro: [0.86, 1.75], kontener: [1.07, 3.3] };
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

// v68: pieszy piętro niżej niż pojazd (piwnica pod parkingiem, droga pod mostem) – auto go nie rozpycha i nie da się do niego wsiąść
export const underCar = (p, v) => v.y - p.y > 3;
