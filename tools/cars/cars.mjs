// node tools/cars/cars.mjs [nazwa…] → client/models/car_*.glb (wszystkie auta; v58: ostre krawędzie blach, bez znaczków; v60: lampy, grille i wloty mają głębokość)
// Całe auto to jedna powłoka (body.mjs). Szyby, słupki, światła, grille i plastiki są WYCIĘTE z tej powłoki,
// a nie nałożone na nią, więc nic nie wystaje i nic nie prześwituje.
import { THREE, lerp, splitBy, cutDoors, cockpit, livery } from './lib.mjs';
import { Car, V3, F, R, SD, FS, RS } from './body.mjs';
import { CABINS } from '../../shared/vehicles.js';
const CIV_CABINS = { // auta tylko dla NPC
  kombi: { y1: 1.5, seat: [0.36, 0.48, -0.06], back: -1.0 }, mikro: { y1: 1.55, seat: [0.33, 0.55, 0.02] }, kontener: { y1: 2.16, seat: [0.45, 1.0, 1.45] },
};
const HP = Math.PI / 2, range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
// pomniejszenie obrysu do środka; w połówkach (sym) punkty na osi zostają na osi
const inset = (P, k) => { const n = P.length, c = P.reduce((s, p) => s.map((v, i) => v + p[i] / n), [0, 0, 0]); return P.map((p) => { const d = Math.hypot(...p.map((v, i) => v - c[i])) || 1; return p.map((v, i) => (Math.abs(p[0]) < 1e-6 && i === 0 ? 0 : v - (v - c[i]) / d * k)); }); };

// top – sylwetka (oś auta), belt – dolna linia okien i krawędź maski, w – pół szerokości, glass – [góra szyby, dół] przodu,
// back – to samo z tyłu albo okna w płaskiej tylnej ścianie (xy), trzecia liczba 1 w top / belt / cols = ostre załamanie, panes – szyby boczne [tył, przód] na dole i górze,
// doors – linie drzwi od przodu; hl / tl – światła: punkty ['f', x, y] z przodu (tyłu) i ['s', z, y] z boku.
const CARS = {
  hatch: { zf: 2.02, zr: -1.98, w: 0.88, sill: 0.21, wx: 0.765, wr: 0.33, zA: 1.22, zB: -1.2, rims: 'five',
    top: [[-1.98, 0.95], [-1.95, 1.04, 1], [-1.74, 1.41, 1], [-1.6, 1.455], [-1.1, 1.505], [-0.6, 1.525], [-0.15, 1.51], [0.14, 1.47, 1], [1.07, 1.0, 1], [1.45, 0.96], [1.75, 0.895], [1.88, 0.86, 1], [2.02, 0.74]],
    belt: [[-1.98, 0.92], [-1.6, 1.03], [-1, 1.0], [0, 0.96], [0.9, 0.9], [1.4, 0.83], [1.75, 0.745], [2.02, 0.65]],
    glass: [0.18, 1.02], back: { z: [-1.925, -1.77], f: 0.75 }, panes: [[-0.3, 0.78, -0.33, 0.6], [-1.12, -0.38, -1.05, -0.4], [-1.56, -1.2, -1.42, -1.13]], doors: [0.76, -0.34],
    grille: [[0, 0.66], [0.42, 0.655], [0.5, 0.615], [0, 0.605]], bars: 1, intake: [[0, 0.4], [0.5, 0.4], [0.56, 0.27], [0, 0.26]], fog: [0.68, 0.34],
    hl: [['f', 0.53, 0.68], ['f', 0.66, 0.725], ['s', 1.58, 0.8], ['s', 1.42, 0.815], ['s', 1.47, 0.72], ['s', 1.66, 0.61], ['f', 0.62, 0.59], ['f', 0.52, 0.6]],
    tl: [['f', 0.5, 0.9], ['f', 0.6, 0.955], ['s', -1.6, 0.97], ['s', -1.5, 0.93], ['s', -1.56, 0.82], ['s', -1.72, 0.74], ['f', 0.6, 0.735], ['f', 0.5, 0.75]], plateF: 0.5, plateR: 0.6, hatchback: true, spoiler: 'roof', exhaust: [0.52] },
  sedan: { zf: 2.42, zr: -2.42, w: 0.92, sill: 0.21, wx: 0.8, wr: 0.34, zA: 1.45, zB: -1.45, rims: 'multi',
    top: [[-2.42, 0.98], [-2.38, 1.09, 1], [-2.1, 1.13], [-1.76, 1.135, 1], [-1.04, 1.42, 1], [-0.6, 1.475], [-0.1, 1.475], [0.2, 1.43, 1], [1.12, 1.02, 1], [1.6, 0.98], [2.1, 0.905], [2.29, 0.865, 1], [2.42, 0.75]],
    belt: [[-2.42, 0.93], [-2, 1.02], [-1.3, 0.995], [-0.3, 0.955], [0.8, 0.91], [1.4, 0.87], [2.0, 0.78], [2.42, 0.66]],
    glass: [0.24, 1.05], back: { z: [-1.7, -1.1], f: 0.72 }, panes: [[-0.3, 0.84, -0.34, 0.66], [-1.16, -0.38, -1.1, -0.41], [-1.42, -1.23, -1.24, -1.17]], doors: [0.84, -0.34, -1.2],
    grille: [[0, 0.675], [0.34, 0.67], [0.4, 0.64], [0.35, 0.5], [0, 0.49]], bars: 4, intake: [[0, 0.36], [0.46, 0.36], [0.52, 0.255], [0, 0.245]], fog: [0.72, 0.36],
    hl: [['f', 0.48, 0.69], ['f', 0.64, 0.745], ['s', 1.92, 0.825], ['s', 1.76, 0.83], ['s', 1.82, 0.74], ['s', 2.0, 0.635], ['f', 0.64, 0.61], ['f', 0.47, 0.6]],
    tl: [['f', 0.42, 0.9], ['f', 0.6, 0.95], ['s', -2.05, 0.97], ['s', -1.86, 0.95], ['s', -1.93, 0.85], ['s', -2.1, 0.79], ['f', 0.6, 0.775], ['f', 0.44, 0.79]], plateF: 0.425, plateR: 0.83, chromeLine: true, exhaust: [0.6, -0.6] },
  coupe: { zf: 2.32, zr: -2.32, w: 0.94, sill: 0.18, wx: 0.81, wr: 0.35, zA: 1.38, zB: -1.38, rims: 'five', tumble: 0.26,
    top: [[-2.32, 0.92], [-2.27, 1.03, 1], [-1.78, 1.065, 1], [-0.92, 1.29, 1], [-0.35, 1.345], [-0.1, 1.33], [0.1, 1.29, 1], [0.97, 0.94, 1], [1.5, 0.9], [2.0, 0.815], [2.21, 0.765, 1], [2.32, 0.66]],
    belt: [[-2.32, 0.87], [-1.9, 0.965], [-1.2, 0.935], [-0.4, 0.89], [0.7, 0.85], [1.35, 0.825], [1.9, 0.72], [2.32, 0.58]],
    glass: [0.14, 0.91], back: { z: [-1.72, -0.98], f: 0.75 }, panes: [[-0.58, 0.68, -0.6, 0.46], [-1.25, -0.66, -1.02, -0.68]], doors: [0.72, -0.64],
    grille: [[0, 0.53], [0.34, 0.525], [0.46, 0.44], [0.42, 0.33], [0, 0.31]], bars: 2, intake: null, vent: [[0.6, 0.34], [0.78, 0.345], [0.75, 0.26], [0.63, 0.24]],
    hl: [['f', 0.54, 0.61], ['f', 0.66, 0.67], ['s', 1.78, 0.765], ['s', 1.62, 0.775], ['s', 1.7, 0.69], ['s', 1.88, 0.6], ['f', 0.68, 0.55], ['f', 0.55, 0.55]],
    tl: [['f', 0.3, 0.86], ['f', 0.58, 0.875], ['s', -1.98, 0.88], ['s', -1.8, 0.87], ['s', -1.9, 0.79], ['s', -2.05, 0.745], ['f', 0.58, 0.75], ['f', 0.32, 0.765]], plateF: 0.24, plateR: 0.62, spoiler: 'lip', exhaust: [0.6, 0.46, -0.6, -0.46] },
  suv: { zf: 2.44, zr: -2.44, w: 0.99, sill: 0.34, wx: 0.86, wr: 0.42, zA: 1.5, zB: -1.5, rims: 'multi', tw: 0.27, tumble: 0.17, n: [6, 9], bowF: 0.17, bowR: 0.12,
    top: [[-2.44, 1.12], [-2.42, 1.22, 1], [-2.2, 1.76, 1], [-2.05, 1.82], [-1.6, 1.865], [-0.8, 1.895], [0, 1.885], [0.42, 1.83, 1], [1.34, 1.25, 1], [1.8, 1.21], [2.25, 1.12], [2.36, 1.08, 1], [2.44, 0.95]],
    belt: [[-2.44, 1.08], [-2.0, 1.17], [-1, 1.14], [0.4, 1.11], [1.1, 1.08], [1.7, 1.04], [2.2, 0.96], [2.44, 0.87]],
    glass: [0.46, 1.29], back: { z: [-2.4, -2.23], f: 0.75 }, panes: [[-0.09, 1.02, -0.1, 0.92], [-1.16, -0.17, -1.14, -0.18], [-2.02, -1.24, -1.9, -1.22]], doors: [1.0, -0.13, -1.2],
    grille: [[0, 0.9], [0.4, 0.89], [0.46, 0.85], [0.42, 0.62], [0, 0.6]], bars: 4, intake: [[0, 0.51], [0.52, 0.51], [0.58, 0.4], [0, 0.39]], fog: [0.76, 0.5],
    hl: [['f', 0.52, 0.89], ['f', 0.68, 0.93], ['s', 2.02, 1.0], ['s', 1.9, 1.0], ['s', 1.95, 0.9], ['s', 2.1, 0.8], ['f', 0.68, 0.77], ['f', 0.51, 0.77]],
    tl: [['f', 0.6, 1.06], ['f', 0.68, 1.12], ['s', -2.12, 1.14], ['s', -1.96, 1.12], ['s', -2.05, 1.0], ['s', -2.18, 0.84], ['f', 0.7, 0.8], ['f', 0.62, 0.84]], plateF: 0.56, plateR: 0.86, hatchback: true, spoiler: 'roof', clad: 0.1, rails: [0.2, -1.9], exhaust: [0.62, -0.62] },
  van: { zf: 2.7, zr: -2.7, w: 1.0, sill: 0.28, wx: 0.87, wr: 0.38, zA: 1.76, zB: -1.74, rims: 'steel', tw: 0.23, tumble: 0.1, n: [6, 10], bowF: 0.12, bowR: 0.05,  flat: true,
    top: [[-2.7, 2.05], [-2.68, 2.2, 1], [-1, 2.27], [0.3, 2.28], [1.02, 2.23, 1], [2.1, 1.33, 1], [2.5, 1.19], [2.6, 1.13, 1], [2.7, 0.98]],
    belt: [[-2.7, 1.2], [0.8, 1.2], [1.6, 1.17], [2.2, 1.07], [2.7, 0.92]],
    glass: [1.07, 2.05], back: { xy: [[0.08, 1.98], [0.7, 1.96], [0.76, 1.3], [0.08, 1.28]], both: true }, panes: [[0.38, 1.29, 0.38, 1.29], [1.36, 1.74, 1.36, 1.42]], doors: [1.32, 0.3], slide: -1.2,
    grille: [[0, 0.86], [0.42, 0.85], [0.48, 0.8], [0.42, 0.62], [0, 0.6]], bars: 3, intake: [[0, 0.48], [0.56, 0.48], [0.62, 0.34], [0, 0.33]], fog: [0.8, 0.44],
    hl: [['f', 0.54, 0.86], ['f', 0.7, 0.94], ['s', 2.24, 1.05], ['s', 2.1, 1.06], ['s', 2.16, 0.92], ['s', 2.32, 0.76], ['f', 0.72, 0.7], ['f', 0.56, 0.68]],
    tl: [['f', 0.84, 1.16], ['f', 0.9, 1.17], ['s', -2.6, 1.17], ['s', -2.55, 1.15], ['s', -2.55, 0.8], ['s', -2.6, 0.78], ['f', 0.9, 0.78], ['f', 0.84, 0.79]], plateF: 0.54, plateR: 0.62, clad: 0.05, rub: [0.62, 0.7] },
  super: { zf: 2.34, zr: -2.34, w: 1.0, sill: 0.14, wx: 0.87, wr: 0.36, zA: 1.4, zB: -1.38, rims: 'five', tw: 0.25, tumble: 0.27, bowF: 0.24, n: [5, 6], 
    top: [[-2.34, 0.88], [-2.3, 0.975, 1], [-1.68, 1.025, 1], [-0.84, 1.18, 1], [-0.25, 1.235], [-0.05, 1.23], [0.16, 1.185, 1], [1.13, 0.895, 1], [1.6, 0.83], [2.05, 0.68], [2.18, 0.62, 1], [2.34, 0.505]],
    belt: [[-2.34, 0.85], [-1.8, 0.93], [-1.2, 0.9], [-0.4, 0.81], [0.6, 0.79], [1.35, 0.835], [1.9, 0.71], [2.34, 0.49]],
    glass: [0.2, 1.07], back: { z: [-1.62, -0.86], f: 0.85 }, panes: [[-0.56, 0.82, -0.55, 0.6], [-1.02, -0.64, -0.86, -0.62]], doors: [0.8, -0.6],
    grille: [[0, 0.36], [0.4, 0.37], [0.46, 0.33], [0.4, 0.23], [0, 0.21]], bars: 1, intake: null, vent: [[0.55, 0.285], [0.8, 0.29], [0.76, 0.205], [0.58, 0.195]],
    hl: [['f', 0.56, 0.5], ['f', 0.7, 0.545], ['s', 1.96, 0.625], ['s', 1.82, 0.665], ['s', 1.88, 0.6], ['s', 2.0, 0.54], ['f', 0.72, 0.475], ['f', 0.57, 0.455]],
    tl: [['f', 0, 0.8], ['f', 0.6, 0.815], ['s', -2.0, 0.83], ['s', -1.88, 0.82], ['s', -1.96, 0.755], ['s', -2.05, 0.735], ['f', 0.6, 0.735], ['f', 0, 0.735]], bar: true, plateF: 0, plateR: 0.6, side: [[-0.7, 0.72], [-0.98, 0.78], [-0.94, 0.5], [-0.78, 0.42]], spoiler: 'wing', louvre: true, exhaust: [0.12, -0.12] },
  muscle: { zf: 2.55, zr: -2.6, w: 0.98, sill: 0.22, wx: 0.85, wr: 0.38, zA: 1.6, zB: -1.55, rims: 'five', tw: 0.26, tumble: 0.24, n: [6, 7], bowF: 0.1, bowR: 0.1,   flat: true,
    top: [[-2.6, 0.94], [-2.56, 1.06, 1], [-1.82, 1.085, 1], [-1.0, 1.375, 1], [-0.5, 1.435], [-0.15, 1.425], [0.1, 1.375, 1], [0.85, 1.03, 1], [1.5, 1.01], [2.4, 0.95], [2.5, 0.925, 1], [2.55, 0.85]],
    belt: [[-2.6, 0.91], [-2.1, 1.02], [-1.3, 0.99], [-0.4, 0.94], [0.8, 0.925], [1.8, 0.9], [2.35, 0.85], [2.55, 0.8]],
    glass: [0.14, 0.8], back: { z: [-1.76, -1.06], f: 0.75 }, panes: [[-0.56, 0.6, -0.6, 0.42], [-1.1, -0.64, -0.98, -0.68]], doors: [0.66, -0.62],
    grille: [[0, 0.77], [0.8, 0.765], [0.84, 0.73], [0.8, 0.585], [0, 0.575]], bars: 3, intake: [[0, 0.4], [0.6, 0.4], [0.66, 0.29], [0, 0.28]], round: [0.46, 0.66, 0.672, 0.072],
    tl: [['f', 0.18, 0.83], ['f', 0.72, 0.83], ['s', -2.42, 0.84], ['s', -2.36, 0.83], ['s', -2.36, 0.72], ['s', -2.42, 0.71], ['f', 0.72, 0.71], ['f', 0.18, 0.71]], ribs: 5, plateF: 0.48, plateR: 0.52, bumper: true, spoiler: 'lip', scoop: true, stripes: true, exhaust: [0.6, 0.48, -0.6, -0.48] },
  armored: { zf: 2.56, zr: -2.6, w: 1.06, sill: 0.42, wx: 0.93, wr: 0.46, zA: 1.62, zB: -1.6, rims: 'truck', tw: 0.32, tumble: 0.12, n: [9, 12], bowF: 0.06, bowR: 0.04,   flat: true, crease: 0,
    top: [[-2.6, 2.0], [-2.56, 2.13, 1], [-2.3, 2.17], [0, 2.19], [0.66, 2.18, 1], [1.28, 1.42, 1], [2.46, 1.32, 1], [2.56, 1.21]],
    belt: [[-2.6, 1.33], [0.9, 1.33], [1.3, 1.31], [2.3, 1.24], [2.56, 1.14]],
    glass: [0.71, 1.22], back: { xy: [[0.08, 1.86], [0.6, 1.86], [0.62, 1.48], [0.08, 1.48]], both: true }, panes: [[-0.04, 0.98, -0.04, 0.8], [-1.16, -0.16, -1.16, -0.16], [-2.2, -1.28, -2.2, -1.28]], doors: [0.98, -0.1, -1.22],
    grille: [[0, 1.03], [0.44, 1.03], [0.44, 0.74], [0, 0.74]], bars: 0, slats: 5, intake: null, round: [0.68, 0, 0.9, 0.105],
    tl: [['f', 0.8, 1.16], ['f', 0.92, 1.16], ['s', -2.58, 1.16], ['s', -2.56, 1.15], ['s', -2.56, 0.86], ['s', -2.58, 0.85], ['f', 0.92, 0.85], ['f', 0.8, 0.85]], plateF: 0, plateR: 0.62, clad: 0.09, plain: true, bull: true, rack: true, spare: true },
  kombi: { zf: 2.4, zr: -2.4, w: 0.91, sill: 0.22, wx: 0.79, wr: 0.34, zA: 1.44, zB: -1.42, rims: 'multi',
    top: [[-2.4, 0.97], [-2.37, 1.07, 1], [-2.14, 1.42, 1], [-1.95, 1.475], [-1.4, 1.515], [-0.6, 1.54], [-0.1, 1.525], [0.2, 1.48, 1], [1.12, 1.03, 1], [1.6, 0.985], [2.05, 0.91], [2.27, 0.865, 1], [2.4, 0.75]],
    belt: [[-2.4, 0.93], [-2, 1.02], [-1.3, 1.0], [-0.3, 0.96], [0.8, 0.915], [1.4, 0.875], [2.0, 0.785], [2.4, 0.67]],
    glass: [0.24, 1.07], back: { z: [-2.345, -2.17], f: 0.75 }, panes: [[-0.29, 0.86, -0.33, 0.68], [-1.16, -0.37, -1.12, -0.4], [-1.98, -1.24, -1.84, -1.2]], doors: [0.84, -0.33, -1.2],
    grille: [[0, 0.68], [0.36, 0.675], [0.42, 0.64], [0.36, 0.53], [0, 0.52]], bars: 3, intake: [[0, 0.38], [0.48, 0.38], [0.54, 0.265], [0, 0.255]], fog: [0.72, 0.36],
    hl: [['f', 0.5, 0.69], ['f', 0.64, 0.745], ['s', 1.9, 0.83], ['s', 1.74, 0.84], ['s', 1.8, 0.75], ['s', 1.98, 0.645], ['f', 0.64, 0.62], ['f', 0.49, 0.61]],
    tl: [['f', 0.52, 0.94], ['f', 0.62, 0.99], ['s', -2.02, 1.01], ['s', -1.9, 0.97], ['s', -1.96, 0.87], ['s', -2.12, 0.79], ['f', 0.62, 0.775], ['f', 0.52, 0.79]], plateF: 0.45, plateR: 0.64, hatchback: true, spoiler: 'roof', rails: [0, -1.85], chromeLine: true, exhaust: [0.56] },
  mikro: { zf: 1.76, zr: -1.74, w: 0.8, sill: 0.21, wx: 0.69, wr: 0.29, zA: 1.12, zB: -1.12, rims: 'steel', tw: 0.19, bowF: 0.15, bowR: 0.13,   gbF: 0.05, gbR: 0.05,
    top: [[-1.74, 0.96], [-1.72, 1.08, 1], [-1.52, 1.46, 1], [-1.35, 1.52], [-0.8, 1.575], [-0.1, 1.58], [0.3, 1.53, 1], [1.14, 1.04, 1], [1.4, 0.96], [1.6, 0.87, 1], [1.76, 0.73]],
    belt: [[-1.74, 0.92], [-1.3, 1.01], [0, 0.96], [0.8, 0.915], [1.25, 0.86], [1.55, 0.77], [1.76, 0.67]],
    glass: [0.36, 1.09], back: { z: [-1.695, -1.55], f: 0.75 }, panes: [[-0.38, 0.88, -0.4, 0.72], [-1.3, -0.46, -1.18, -0.47]], doors: [0.76, -0.42],
    grille: [[0, 0.64], [0.3, 0.635], [0.34, 0.6], [0, 0.595]], bars: 0, intake: [[0, 0.42], [0.42, 0.42], [0.36, 0.27], [0, 0.26]], fog: [0.6, 0.36],
    hl: [['f', 0.46, 0.7], ['f', 0.56, 0.76], ['s', 1.42, 0.82], ['s', 1.32, 0.81], ['s', 1.36, 0.7], ['s', 1.47, 0.6], ['f', 0.57, 0.575], ['f', 0.46, 0.6]],
    tl: [['f', 0.5, 0.93], ['f', 0.58, 0.98], ['s', -1.42, 0.99], ['s', -1.34, 0.95], ['s', -1.39, 0.8], ['s', -1.5, 0.7], ['f', 0.58, 0.69], ['f', 0.5, 0.71]], plateF: 0.52, plateR: 0.58, hatchback: true, exhaust: [0.45] },
  pickup: { zf: 2.7, zr: -2.7, w: 0.98, sill: 0.36, wx: 0.85, wr: 0.42, zA: 1.72, zB: -1.66, rims: 'truck', tw: 0.27, tumble: 0.17, n: [6, 9], bowF: 0.13, bowR: 0.05,  flat: true,
    top: [[-2.7, 1.14], [-0.98, 1.15, 1], [-0.84, 1.74, 1], [-0.7, 1.82], [-0.3, 1.87], [0.1, 1.875], [0.46, 1.82, 1], [1.34, 1.24, 1], [1.9, 1.19], [2.45, 1.09], [2.58, 1.04, 1], [2.7, 0.92]],
    belt: [[-2.7, 1.1], [1.0, 1.1], [1.9, 1.05], [2.45, 0.97], [2.7, 0.88]], zs: [-0.93, -0.88],
    glass: [0.5, 1.28], back: { z: [-0.955, -0.86], f: 0.7 }, panes: [[0.02, 1.04, 0.02, 0.92], [-0.64, -0.05, -0.6, -0.05]], doors: [1.02, -0.02, -0.72],
    grille: [[0, 0.92], [0.44, 0.91], [0.5, 0.86], [0.46, 0.63], [0, 0.61]], bars: 2, intake: [[0, 0.52], [0.54, 0.52], [0.6, 0.42], [0, 0.41]], fog: [0.78, 0.52],
    hl: [['f', 0.56, 0.9], ['f', 0.7, 0.95], ['s', 2.28, 1.0], ['s', 2.18, 1.0], ['s', 2.22, 0.88], ['s', 2.34, 0.76], ['f', 0.72, 0.73], ['f', 0.55, 0.74]],
    tl: [['f', 0.8, 1.04], ['f', 0.88, 1.05], ['s', -2.6, 1.05], ['s', -2.5, 1.04], ['s', -2.5, 0.74], ['s', -2.6, 0.73], ['f', 0.88, 0.73], ['f', 0.8, 0.74]], plateF: 0.56, plateR: 0.56, clad: 0.09, bed: true, bumper: true },
  kontener: { zf: 3.3, zr: 0.82, w: 1.02, sill: 0.34, wx: 0.88, wr: 0.39, zA: 2.4, zB: -2.0, rims: 'steel', tw: 0.23, tumble: 0.11, n: [6, 10], bowF: 0.1, bowR: 0.02,  flat: true, chassis: true, gm: 1.4, rows: 16,
    top: [[0.82, 2.08], [0.84, 2.18, 1], [1.5, 2.21], [1.98, 2.17, 1], [2.8, 1.3, 1], [3.12, 1.14], [3.21, 1.09, 1], [3.3, 0.97]],
    belt: [[0.82, 1.2], [2.0, 1.2], [2.75, 1.1], [3.1, 1.0], [3.3, 0.9]],
    glass: [2.02, 2.74], back: null, panes: [[1.06, 1.97, 1.06, 1.97], [2.04, 2.45, 2.04, 2.18]], doors: [2.0, 0.96],
    grille: [[0, 0.88], [0.44, 0.87], [0.5, 0.82], [0.44, 0.64], [0, 0.62]], bars: 3, intake: [[0, 0.52], [0.56, 0.52], [0.62, 0.4], [0, 0.39]], fog: [0.8, 0.46],
    hl: [['f', 0.56, 0.87], ['f', 0.72, 0.94], ['s', 2.86, 1.03], ['s', 2.76, 1.03], ['s', 2.8, 0.9], ['s', 2.94, 0.78], ['f', 0.74, 0.72], ['f', 0.57, 0.7]], plateF: 0.58, clad: 0.05, box: true },
  // Szerszeń i Iskra: proporcje, światła i grille według zdjęć Patryka, bez znaczków i nazw marek
  lancer: { zf: 2.31, zr: -2.33, w: 0.885, sill: 0.2, wx: 0.77, wr: 0.332, zA: 1.33, zB: -1.3, rims: 'star',
    top: [[-2.33, 1.0], [-2.29, 1.135, 1], [-2.05, 1.17], [-1.7, 1.17, 1], [-1.04, 1.425, 1], [-0.5, 1.49], [-0.1, 1.485], [0.14, 1.44, 1], [1.05, 1.045, 1], [1.5, 1.0], [2.0, 0.93], [2.18, 0.89, 1], [2.31, 0.77]],
    belt: [[-2.33, 0.93], [-1.9, 1.02], [-1.3, 0.995], [-0.4, 0.965], [0.6, 0.915], [1.1, 0.9], [1.6, 0.85], [2.05, 0.775], [2.31, 0.7]],
    glass: [0.18, 0.99], back: { z: [-1.64, -1.1], f: 0.75 }, panes: [[-0.27, 0.78, -0.29, 0.6], [-1.23, -0.35, -1.08, -0.38]], doors: [0.84, -0.31, -1.2],
    grille: [[0, 0.685], [0.36, 0.675], [0.43, 0.65], [0.5, 0.545], [0, 0.535]], bars: 2, intake: [[0, 0.4], [0.5, 0.4], [0.56, 0.24], [0, 0.23]], vent: [[0.62, 0.4], [0.78, 0.44], [0.76, 0.34], [0.64, 0.32]],
    hl: [['f', 0.55, 0.69], ['f', 0.68, 0.755], ['s', 1.76, 0.825], ['s', 1.62, 0.805], ['s', 1.72, 0.71], ['s', 1.9, 0.655], ['f', 0.68, 0.625], ['f', 0.56, 0.625]],
    tl: [['f', 0.42, 0.93], ['f', 0.62, 0.985], ['s', -1.98, 1.01], ['s', -1.74, 0.99], ['s', -1.74, 0.88], ['s', -1.95, 0.83], ['f', 0.62, 0.82], ['f', 0.44, 0.86]], plateF: 0.465, plateR: 0.79, dark: true, exhaust: [-0.5] },
  fiesta: { zf: 2.02, zr: -1.98, w: 0.86, sill: 0.19, wx: 0.745, wr: 0.31, zA: 1.17, zB: -1.32, rims: 'ten',
    top: [[-1.98, 0.95], [-1.95, 1.04, 1], [-1.74, 1.36, 1], [-1.55, 1.415], [-1.1, 1.462], [-0.6, 1.48], [-0.2, 1.465], [0.06, 1.425, 1], [1.03, 1.03, 1], [1.4, 0.975], [1.74, 0.885], [1.88, 0.845, 1], [2.02, 0.72]],
    belt: [[-1.98, 0.92], [-1.7, 1.05], [-1.2, 1.045], [-0.4, 0.99], [0.4, 0.94], [0.9, 0.9], [1.3, 0.855], [1.7, 0.76], [2.02, 0.64]],
    glass: [0.1, 0.98], back: { z: [-1.925, -1.77], f: 0.75 }, panes: [[-0.22, 0.72, -0.24, 0.52], [-1.02, -0.3, -0.98, -0.32], [-1.45, -1.1, -1.3, -1.06]], doors: [0.8, -0.26, -1.06],
    grille: [[0, 0.63], [0.34, 0.62], [0.43, 0.59], [0.51, 0.485], [0.42, 0.395], [0, 0.385]], bars: 5, chromeGrille: true, intake: [[0, 0.33], [0.44, 0.33], [0.38, 0.235], [0, 0.23]], fog: [0.67, 0.37],
    hl: [['f', 0.5, 0.65], ['f', 0.64, 0.715], ['s', 1.36, 0.835], ['s', 1.2, 0.845], ['s', 1.4, 0.75], ['s', 1.58, 0.665], ['f', 0.64, 0.6], ['f', 0.52, 0.595]],
    tl: [['f', 0.58, 1.0], ['f', 0.64, 1.01], ['s', -1.62, 1.0], ['s', -1.52, 0.97], ['s', -1.54, 0.84], ['s', -1.7, 0.77], ['f', 0.6, 0.74], ['f', 0.52, 0.76]], plateF: 0.32, plateR: 0.7, hatchback: true, spoiler: 'roof', chromeLine: true, exhaust: [0.5] },
  // sportowe coupe ze zdjęć Patryka (bez znaczków): dwie wysokie nerki, wąskie światła, czarny dach, wlot za przednim kołem, cztery wydechy
  wicher: { zf: 2.4, zr: -2.39, w: 0.945, sill: 0.17, wx: 0.825, wr: 0.352, zA: 1.49, zB: -1.37, rims: 'split', tw: 0.25, tumble: 0.25, flare: 0.032, bowF: 0.2,
    top: [[-2.39, 0.95], [-2.34, 1.065, 1], [-1.84, 1.1, 1], [-0.98, 1.325, 1], [-0.5, 1.385], [-0.12, 1.385], [0.16, 1.335, 1], [1.08, 0.985, 1], [1.6, 0.95], [2.12, 0.88], [2.28, 0.84, 1], [2.4, 0.72]],
    belt: [[-2.39, 0.89], [-1.9, 0.995], [-1.2, 0.965], [-0.4, 0.925], [0.7, 0.885], [1.4, 0.86], [2.0, 0.78], [2.4, 0.64]],
    glass: [0.2, 1.02], back: { z: [-1.77, -1.04], f: 0.75 }, panes: [[-0.6, 0.76, -0.62, 0.52], [-1.35, -0.7, -1.07, -0.72]], doors: [0.8, -0.66],
    grille: null, kidney: true, bars: 0, intake: null, vent: [[0.42, 0.45], [0.74, 0.49], [0.8, 0.27], [0.44, 0.255]], ventMesh: true,
    hl: [['f', 0.42, 0.665], ['f', 0.62, 0.745], ['s', 1.94, 0.81], ['s', 1.76, 0.825], ['s', 1.86, 0.75], ['s', 2.04, 0.675], ['f', 0.64, 0.63], ['f', 0.45, 0.62]],
    tl: [['f', 0.36, 0.875], ['f', 0.6, 0.915], ['s', -2.08, 0.935], ['s', -1.86, 0.93], ['s', -1.94, 0.84], ['s', -2.1, 0.77], ['f', 0.6, 0.785], ['f', 0.38, 0.825]], plateF: 0, plateR: 0.66, dark: true, darkRoof: true, spoiler: 'lip', lipMat: 'Dark',
    side: [[1.04, 0.79], [0.93, 0.79], [0.9, 0.62], [1.0, 0.46], [1.0, 0.62]], exhaust: [0.5, 0.36, -0.5, -0.36] },
  // starszy, pięciodrzwiowy hatchback ze zdjęć Patryka (bez znaczków): długa pochyła tylna szyba, wysokie lampy, czarne listwy na drzwiach
  astra: { zf: 2.05, zr: -2.06, w: 0.86, sill: 0.2, wx: 0.745, wr: 0.312, zA: 1.29, zB: -1.32, rims: 'steel', tw: 0.2, bowF: 0.17,
    top: [[-2.06, 0.93], [-2.02, 1.055, 1], [-1.86, 1.085, 1], [-1.2, 1.36, 1], [-0.7, 1.425], [-0.2, 1.43], [0.1, 1.39, 1], [1.0, 0.985, 1], [1.45, 0.93], [1.78, 0.855], [1.92, 0.81, 1], [2.05, 0.69]],
    belt: [[-2.06, 0.88], [-1.6, 0.985], [-1, 0.96], [0, 0.925], [0.8, 0.885], [1.4, 0.825], [1.75, 0.74], [2.05, 0.62]],
    glass: [0.14, 0.95], back: { z: [-1.82, -1.25], f: 0.75 }, panes: [[-0.26, 0.72, -0.29, 0.54], [-1.08, -0.34, -1.02, -0.37], [-1.42, -1.16, -1.2, -1.1]], doors: [0.76, -0.3, -1.12],
    grille: [[0, 0.665], [0.36, 0.66], [0.41, 0.635], [0.36, 0.575], [0, 0.57]], bars: 3, intake: [[0, 0.355], [0.54, 0.355], [0.58, 0.265], [0, 0.255]],
    hl: [['f', 0.49, 0.665], ['f', 0.62, 0.715], ['s', 1.6, 0.785], ['s', 1.46, 0.785], ['s', 1.52, 0.67], ['s', 1.68, 0.585], ['f', 0.62, 0.565], ['f', 0.47, 0.57]],
    tl: [['f', 0.56, 0.985], ['f', 0.62, 1.0], ['s', -1.76, 0.985], ['s', -1.64, 0.96], ['s', -1.64, 0.74], ['s', -1.78, 0.7], ['f', 0.62, 0.69], ['f', 0.54, 0.7]], plateF: 0.46, plateR: 0.8, hatchback: true, rub: [0.5, 0.555], sunroof: true, antenna: true, exhaust: [0.5] },
  // terenówka ze zdjęcia Patryka: skrzynkowe nadwozie, osobne plastikowe błotniki, płaska szyba, koło zapasowe z tyłu
  taran: { zf: 2.2, zr: -2.2, w: 0.8, sill: 0.56, wx: 0.8, wr: 0.47, zA: 1.48, zB: -1.5, rims: 'offroad', tw: 0.31, tumble: 0.1, n: [9, 14], bowF: 0.03, bowR: 0.03, bp: 4, flat: true, shelf: 0.012, flare: 0, dome: 0.03,
    cols: [[0, 0.97], [0.04, 1, 1], [0.35, 1], [0.7, 1], [0.8, 1, 1], [0.84, 0.985, 1], [1, 0.985, 1]], nf: [[0, 0.02], [0.04, 0], [1, 0], [1.2, 0.03]], nr: [[0, 0.02], [0.04, 0], [2, 0.03]],
    top: [[-2.2, 1.86], [-2.17, 1.935, 1], [-1, 1.955], [0.2, 1.95], [0.48, 1.925, 1], [0.92, 1.33, 1], [2.12, 1.235, 1], [2.2, 1.18]], belt: [[-2.2, 1.27], [0.86, 1.26], [1.05, 1.22], [2.2, 1.13]],
    glass: [0.52, 0.89], back: { xy: [[0.6, 1.83], [-0.6, 1.83], [-0.6, 1.36], [0.6, 1.36]] }, panes: [[-0.08, 0.64, -0.08, 0.5], [-1.0, -0.2, -1.0, -0.2], [-2.02, -1.14, -2.0, -1.14]], round: [0.585, 0, 0.95, 0.105], doors: [0.72, -0.14, -1.07], plateF: 0, plateR: 0, terrain: true },
};

class Sheet extends Car { // powłoka, z której wycina się części z innych materiałów
  constructor(name, D) {
    super(name, D); this.skin = new Map([['Paint', this.m.parts.get('Body|Paint')]]); this.m.parts.delete('Body|Paint');
  }
  // wycina z blachy obrys (punkty 3D widziane w kierunku dir) i robi z niego część z materiału mat
  cut(mat, pts, dir, { sym = false, from = ['Paint', 'Dark', 'Chrome'], ok = () => true } = {}) {
    for (const k of sym ? [1] : [1, -1]) {
      const d = V3(dir).normalize(); d.x *= k; const B = this.basis(d.toArray()), half = pts.map(([x, y, z]) => [x * k, y, z]), full = sym ? [...pts, ...pts.filter((p) => p[0] > 1e-6).reverse().map(([x, y, z]) => [-x, y, z])] : half, pr = (v) => [v.dot(B.a), v.dot(B.b)], poly = full.map((p) => pr(V3(p)));
      const got = []; for (const src of from) { if (src === mat || !this.skin.has(src)) continue; const rest = []; for (const g0 of this.skin.get(src)) { const g = g0.index ? g0.toNonIndexed() : g0, q = splitBy(g, poly, pr, (p, n) => n.dot(d) < -0.04 && (sym || p.x * k > 0) && ok(p)); if (q.outside) rest.push(q.outside); if (q.inside) got.push(q.inside); } this.skin.set(src, rest); }
      if (!this.skin.has(mat)) this.skin.set(mat, []); this.skin.get(mat).push(...got);
    }
  }
  // v60: relief. Wycięta część (materiały mats w obrysie pts) dostaje grubość: h > 0 – wystaje z blachy, h < 0 – jest wgłębiona.
  // Boki to ścianki wzdłuż brzegu części, b – ścięcie krawędzi. Punkty na jednym brzegu przesuwają się tak samo, więc nic nie pęka.
  lift(mats, pts, dir, h, { b = 0, wall = mats[0], sym = false, ok = () => true, hole = null, uni = false } = {}) { // uni – przesunięcie w jednym kierunku (lampy na narożnikach); // hole – obrys dziury w środku (ramka)
    for (const k of sym ? [1] : [1, -1]) {
      const d = V3(dir).normalize(); d.x *= k; const B = this.basis(d.toArray()), pr = (v) => [v.dot(B.a), v.dot(B.b)], flat = (l) => (sym ? [...l, ...l.filter((p) => p[0] > 1e-6).reverse().map(([x, y, z]) => [-x, y, z])] : l.map(([x, y, z]) => [x * k, y, z])).map((p) => pr(V3(p))), Q = flat(pts), I = hole && flat(hole);
      const lo = [0, 1].map((i) => Math.min(...Q.map((q) => q[i]))), hi2 = [0, 1].map((i) => Math.max(...Q.map((q) => q[i]))), c = lo.map((v, i) => (v + hi2[i]) / 2), H = lo.map((v, i) => (hi2[i] - v) / 2);
      const key = (v) => [v.x, v.y, v.z].map((t) => Math.round(t * 2000)).join(), in2 = (x, y) => { let r = false; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) if (Q[i][1] > y !== Q[j][1] > y && x < (Q[j][0] - Q[i][0]) * (y - Q[i][1]) / (Q[j][1] - Q[i][1]) + Q[i][0]) r = !r; return r; };
      const edge = (L, x, y) => L.reduce((m, p, i) => { const q = L[(i + 1) % L.length], dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.min(m, Math.hypot(p[0] + dx * t - x, p[1] + dy * t - y)); }, 9);
      const P = new Map(), tris = []; // P: punkt → normalna uśredniona po całej części
      for (const mat of mats) for (const g0 of this.skin.get(mat) || []) { const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal, keep = [];
        for (let i = 0; i < p.count; i += 3) { const v = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(p, i + j)), m = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(n, i + j)), w = v[0].clone().add(v[1]).add(v[2]).divideScalar(3), q = pr(w), N = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
          if (!(sym || w.x * k > 0) || N.dot(d) >= 0 || !ok(w) || !in2(...q)) { keep.push([v, m]); continue; } tris.push([mat, v, m]); v.forEach((t, j) => { const e = key(t); if (!P.has(e)) P.set(e, new THREE.Vector3()); P.get(e).add(m[j]); }); }
        const l = this.skin.get(mat), at = l.indexOf(g0); if (keep.length * 3 < p.count) l[at] = keep.length ? this.soup(keep) : null; }
      for (const mat of mats) if (this.skin.has(mat)) this.skin.set(mat, this.skin.get(mat).filter(Boolean));
      if (!tris.length) continue; const move = (v) => { const n = uni ? B.d.clone().negate() : P.get(key(v)).clone().normalize(), q = pr(v), o = v.clone().addScaledVector(n, h); if (b) [B.a, B.b].forEach((ax, i) => o.addScaledVector(ax, -(q[i] - c[i]) / Math.max(H[i], b * 1.5) * b)); return o; };
      const E = new Map(); for (const [, v] of tris) for (let i = 0; i < 3; i++) { const a = key(v[i]), e = key(v[(i + 1) % 3]); if (a === e) continue; const id = a < e ? a + '|' + e : e + '|' + a; if (E.has(id)) E.set(id, null); else E.set(id, [v[i], v[(i + 1) % 3]]); }
      const by = new Map(); for (const [mat, v, m] of tris) { if (!by.has(mat)) by.set(mat, []); by.get(mat).push([v.map(move), m]); } for (const [mat, l] of by) this.skin.get(mat).push(this.soup(l));
      const W = []; for (const e of E.values()) { if (!e) continue; const m = pr(e[0].clone().add(e[1]).multiplyScalar(0.5)); if (edge(Q, ...m) > 0.004 && !(I && edge(I, ...m) < 0.004)) continue; const [a, f] = e, a1 = move(a), f1 = move(f); for (const t of [[a, a1, f1], [a, f1, f]]) { const G = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])); if (G.length() < 1e-10) continue; G.normalize(); W.push([[t[0], t[2], t[1]], [0, 1, 2].map(() => G.clone().negate())]); } }
      if (W.length) { if (!this.skin.has(wall)) this.skin.set(wall, []); this.skin.get(wall).push(this.soup(W)); }
    }
  }
  soup(l) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap(([v]) => v.flatMap((p) => p.toArray())), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(l.flatMap(([, n]) => n.flatMap((p) => p.toArray())), 3)); return g; }
  // reflektor: chromowany pierścień i wypukłe szkło ustawione prostopadle do blachy
  lamp(p, r, dir, off = 0, { mat = 'HeadLight', rim = 'Chrome', h = 0.018, seg = 12 } = {}) {
    const B = this.basis(dir), v = V3(p), t = this.hit(new THREE.Vector3().addScaledVector(B.a, v.dot(B.a)).addScaledVector(B.b, v.dot(B.b)).addScaledVector(B.d, -8), B.d); if (!t) return;
    const n = t[1].clone().lerp(B.d.clone().negate(), 0.5).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), o = t[0].addScaledVector(n, off);
    for (const s of [1, -1]) for (const [k, pr] of [[rim, [[r, -0.03], [r, h], [r * 0.8, h * 1.15], [r * 0.76, h * 0.3]]], [mat, [[r * 0.77, h * 0.3], [r * 0.55, h * 0.85], [0, h * 1.15]]]]) {
      const g = new THREE.LatheGeometry(pr.map((e) => new THREE.Vector2(...e)), seg).applyQuaternion(q).translate(...o.toArray()).toNonIndexed(); if (s < 0) { const e = g.attributes.position; for (let i = 0; i < e.count; i += 3) { const T = [0, 2, 1].map((j) => [-e.getX(i + j), e.getY(i + j), e.getZ(i + j)]); T.forEach((c, j) => e.setXYZ(i + j, ...c)); } } this.m.add(k, new THREE.BufferGeometry().setAttribute('position', g.attributes.position), 40); }
  }
  // listwa z grubością: pasek na wysokości off + h i ścianki po obu stronach
  bar(mat, pts, dir, w, h, { off = -0.004, sym = false, mirror = true, step = 0.16 } = {}) {
    if (sym) { pts = [...pts.filter((p) => p[0] > 1e-6).reverse().map(([x, y, z]) => [-x, y, z]), ...pts]; mirror = false; }
    const B = this.basis(dir), Q = []; for (let i = 0; i < pts.length - 1; i++) { const a = V3(pts[i]), e = V3(pts[i + 1]), n = Math.max(1, Math.ceil(a.distanceTo(e) / step - 0.01)); for (let j = 0; j < n; j++) Q.push(a.clone().lerp(e, j / n)); } Q.push(V3(pts.at(-1)));
    const P = Q.map((v) => new THREE.Vector2(v.dot(B.a), v.dot(B.b))), rows = []; P.forEach((p, i) => { const t = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize(), n = new THREE.Vector2(-t.y, t.x), c = this.drop(p, B, 0); if (!c) return; c.addScaledVector(B.d, -off); const e = B.a.clone().multiplyScalar(n.x).addScaledVector(B.b, n.y), l = c.clone().addScaledVector(e, w / 2), r = c.clone().addScaledVector(e, -w / 2); const u = (q, k) => q.clone().addScaledVector(B.d, -h).lerp(k, 0.12).toArray(); rows.push([l.toArray(), u(l, r.clone().addScaledVector(B.d, -h)), u(r, l.clone().addScaledVector(B.d, -h)), r.toArray()]); });
    if (rows.length < 2) return; for (const e of [0, -1]) { const r = rows.at(e), c = [0, 1, 2].map((j) => (r[0][j] + r[3][j]) / 2); if (e) rows.push([c, c, c, c].map((q, j) => (j === 1 || j === 2 ? r[j].map((x, y) => lerp(x, r[j === 1 ? 0 : 3][y], 0.98)) : r[j]))); else rows.unshift(r.map((q, j) => (j === 1 ? r[0] : j === 2 ? r[3] : q))); }
    const mid = rows.map((r) => [0, 1, 2].map((j) => (r[0][j] + r[3][j]) / 2)), out = (c) => { let m = mid[0], q = 9; for (const e of mid) { const l = Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]); if (l < q) { q = l; m = e; } } return [0, 1, 2].map((j) => c[j] - m[j] - B.d.getComponent(j) * 0.004); };
    this.m.grid(mat, rows, { mirror, out, crease: 25 });
  }
  on(p, dir, off = 0) { for (let i = 0; i < 90; i++) { const B = this.basis(dir), v = V3([p[0] || 0.0007, p[1] + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.008, p[2]]), h = this.hit(new THREE.Vector3().addScaledVector(B.a, v.dot(B.a)).addScaledVector(B.b, v.dot(B.b)).addScaledVector(B.d, -8), B.d); if (h) return h[0].addScaledVector(h[1], off).toArray(); } throw new Error('poza blachą: ' + p); }
  pt([k, a, b], back) { return k === 'f' ? this.on([a, b, back ? -9 : 9], back ? R : F) : this.on([9, b, a], SD); }
  done() { const lip = this.m.parts.get('Body|Lip'); if (lip) { this.skin.get('Paint').push(...lip); this.m.parts.delete('Body|Lip'); } for (const [mat, l] of this.skin) if (l.length) { const k = 'Body|' + mat; this.m.parts.set(k, [...(this.m.parts.get(k) || []), ...l]); } }
}

const UT = 0.8; // górna krawędź szyb bocznych (część wysokości od linii okien do dachu)
function build(name, d) {
  const hf = d.top.at(-1)[1], hr = d.top[0][1], w = d.w, s = d.sill, sharp = d.flat, CB = CABINS[name] || CIV_CABINS[name], L = d.zf - d.zr;
  const D = { Ra: d.wr + 0.05, tire: d.tw > 0.3 ? 0.42 : d.tw > 0.22 ? 0.34 : 0.28, tumble: 0.22, n: [5, 7.5], bowF: 0.19, bowR: 0.15, bp: 3.6, rows: 24, NU: 12, caps: 6, gbF: 0.07, gbR: sharp ? 0.03 : 0.05, zs: [], ...d,
    plan: d.chassis || d.terrain ? [[d.zr, w * 0.99], [d.zA, w], [d.zf, w * (d.terrain ? 0.93 : 0.96)]] : [[d.zr, w * 0.955], [lerp(d.zr, d.zf, 0.1), w * 0.985], [d.zB, w], [d.zB + L * 0.2, w * 0.992], [d.zA, w], [lerp(d.zr, d.zf, 0.91), w * 0.98], [d.zf, w * 0.945]],
    // przekrój boku: [część wysokości progu–okna, szerokość, ostre załamanie]; na 0.74 biegnie przetłoczenie drzwi
    cols: d.cols || (name === 'armored' ? [[0, 0.97], [0.06, 1, 1], [0.45, 1, 1], [0.52, 0.985, 1], [0.8, 0.985], [1, 0.97, 1]] : [[0, 0.93], [0.1, 0.978, 1], [0.14, 0.962, 1], [0.3, 0.974], [0.45, 0.98, 1], [0.52, 0.98, 1], [0.66, 0.972], [0.74, 1.006, 1], [0.86, 0.99], [1, 0.955, 1]]),
    nf: d.nf || (name === 'armored' ? [[0, 0.03], [0.06, 0], [1, 0.02], [1.2, 0.05]] : [[0, 0.1], [0.1, 0.02], [0.14, 0], [0.45, 0], [0.52, 0.03], [0.74, 0.035], [1, 0.055], [1.3, 0.09]]),
    nr: d.nr || (d.chassis || name === 'armored' ? [[0, 0.02], [1, 0.02]] : [[0, 0.09], [0.1, 0.02], [0.14, 0], [0.45, 0], [0.52, 0.032], [0.74, 0.03], [1, 0.045], [1.3, 0.06]]) };
  D.cowl = D.top.find((p) => p[2] && p[0] >= d.glass[1])[0];
  D.zs.push(...[...d.glass, ...(d.back?.z || [])].flatMap((z) => [z, z - 0.05, z + 0.05]));
  const c = new Sheet(name, D), m = c.m, P = (z, f) => c.surf(z, f), side = (z, u) => c.surfU(z, u), z2 = (p) => c.on([9, p[1], p[0]], SD);
  // przednia szyba: czarna uszczelka, w niej szkło
  const pane3 = (z0, z1, f, dir, k = 0) => { const lo = range(HP, f + k * 0.5, 4).map((a) => P(z1, a)), up = range(z1, z0, 5).slice(1, -1).map((z) => P(z, f + k * 0.5)), hi = range(f + k * 0.5, HP, 4).map((a) => P(z0, a)); return [...lo, ...up, ...hi].map((p, i, l) => [i === 0 || i === l.length - 1 ? 0 : p[0], p[1], p[2]]); };
  const slope = (z0, z1) => { const a = P(z0, HP), b = P(z1, HP), n = [0, b[2] - a[2], -(b[1] - a[1])]; return n[1] < 0 ? n : [0, -n[1], -n[2]]; }, [g0, g1] = d.glass, WD = slope(g0, g1);
  c.cut('Dark', pane3(g0, g1, 0.86, WD), WD, { sym: true, ok: (p) => p.z > g0 - 0.3 }); c.cut('Glass', pane3(g0 + 0.04, g1 - 0.045, 0.86, WD, 0.09), WD, { sym: true, ok: (p) => p.z > g0 - 0.3 });
  if (d.back?.z) { const [a, b] = d.back.z, dr = slope(b, a); c.cut('Dark', pane3(b, a, d.back.f, dr), dr, { sym: true, ok: (p) => p.z < b + 0.3 }); const e = (b - a) * 0.07 + 0.012; c.cut('Glass', pane3(b - e, a + e, d.back.f, dr, 0.09), dr, { sym: true, ok: (p) => p.z < b + 0.3 }); }
  if (d.back?.xy) { const q = d.back.xy.map(([x, y]) => c.on([x, y, -9], R)), mx = q.reduce((t, p) => t + p[0] / q.length, 0), my = q.reduce((t, p) => t + p[1] / q.length, 0); c.cut('Dark', q, R); c.cut('Glass', q.map(([x, y, z]) => [x + Math.sign(mx - x) * 0.025, y + Math.sign(my - y) * 0.025, z]), R); }
  // szyby boczne: czarna ramka na całej długości, w niej tafle rozdzielone słupkami
  const h = (z) => c.top(z) - c.belt(z), lo = (z, k = 0) => { const p = side(z, 0.02); return [p[0], c.belt(z) + 0.028 - k, p[2]]; }, hi = (z, k = 0) => side(z, UT + k), quad = ([b0, b1, t0, t1], k = 0) => [...range(b1 + k, b0 - k, 5).map((z) => lo(z, k)), ...range(t0 - k, t1 + k, 6).map((z) => hi(z, k * 1.4))];
  const A = d.panes[0], Z = d.panes.at(-1), all = [Math.min(A[0], Z[0]), Math.max(A[1], Z[1]), Math.min(A[2], Z[2]), Math.max(A[3], Z[3])]; c.cut('Dark', quad(all, 0.022), SD); for (const p of d.panes) c.cut('Glass', quad(p), SD);
  if (d.chromeLine) c.line('Chrome', range(all[1] + 0.02, all[0] - 0.02, 8).map((z) => { const p = lo(z, 0.026); return [2, p[1], p[2]]; }), SD, 0.014, 0.009);
  // przód
  const front = (l) => l.map(([x, y]) => { const p = c.on([x, y, 9], F); if (!x) p[0] = 0; return p; }), rear = (l) => l.map(([x, y]) => { const p = c.on([x, y, -9], R); if (!x) p[0] = 0; return p; });
  if (d.grille) { const q = front(d.grille), ys = d.grille.map((p) => p[1]), y1 = Math.max(...ys), y0 = Math.min(...ys), X = Math.max(...d.grille.map((p) => p[0])), g = inset(q, 0.02); c.cut('Chrome', q, F, { sym: true }); c.cut('Dark', g, F, { sym: true }); c.lift(['Dark'], g, F, -0.035, { sym: true }); c.lift(['Chrome'], q, F, 0.02, { sym: true, hole: g }); // wystająca ramka, za nią głęboki wlot
    const wAt = (y) => { let x = X; const l = d.grille; for (let i = 0; i < l.length - 1; i++) { const [a, b] = [l[i], l[i + 1]]; if (a[0] > 0 && b[0] > 0 && (a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) x = Math.min(x, lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1]))); } return x - 0.016; };
    for (let i = 1; i <= d.bars; i++) { const y = lerp(y0, y1, i / (d.bars + 1)); c.bar(d.clad || d.chromeGrille ? 'Chrome' : 'Steel', [[0, y, 9], [wAt(y), y, 9]], F, Math.min(0.016, (y1 - y0) / (d.bars + 1) * 0.55), 0.04, { sym: true, off: -0.03 }); } for (let i = 0; i < (d.slats || 0); i++) { const x = i * 0.085; c.bar('Paint', [[x, y0 + 0.012, 9], [x, y1 - 0.012, 9]], F, 0.035, 0.045, { mirror: i > 0, off: -0.03 }); } }
  if (d.intake) { const q = front(d.intake); c.cut('Dark', q, F, { sym: true }); c.lift(['Dark'], q, F, -0.04, { sym: true, ok: (p) => p.z > d.zA + 0.2 }); const ys = d.intake.map((p) => p[1]), a = Math.min(...ys), b = Math.max(...ys); for (const t of [0.33, 0.66]) c.bar('Grille', [[0, lerp(a, b, t), 9], [d.intake[1][0] * 0.96, lerp(a, b, t), 9]], F, 0.014, 0.03, { sym: true, off: -0.035 }); }
  if (d.vent) { const q = front(d.vent); c.cut('Dark', q, F); c.lift(['Dark'], q, F, -0.035); if (d.ventMesh) for (const t of [0.25, 0.5, 0.75]) { const [a, b, e, g] = d.vent; c.bar('Grille', [[lerp(a[0], g[0], t) + 0.006, lerp(a[1], g[1], t), 9], [lerp(b[0], e[0], t) - 0.006, lerp(b[1], e[1], t), 9]], F, 0.012, 0.028, { off: -0.03 }); } }
  if (d.kidney) { // dwie wysokie nerki w ramkach, poziome listwy; pod nimi czarna warga zderzaka
    const K = (k) => [[0.022, 0.765], [0.05, 0.8], [0.265, 0.795], [0.325, 0.745], [0.31, 0.42], [0.235, 0.3], [0.07, 0.29], [0.025, 0.34]].map(([x, y]) => c.on([0.17 + (x - 0.17) * k, 0.55 + (y - 0.55) * (1 - (1 - k) * 0.5), 9], F));
    c.cut('Steel', K(1), F, { from: ['Paint'] }); c.cut('Dark', K(0.86), F, { from: ['Steel'] }); c.lift(['Dark'], K(0.86), F, -0.04); c.lift(['Steel'], K(1), F, 0.028, { hole: K(0.86) }); for (let i = 1; i < 8; i++) { const y = lerp(0.35, 0.77, i / 8); c.bar('Steel', [[0.045, y, 9], [y < 0.42 ? 0.26 : 0.295, y, 9]], F, 0.018, 0.045, { off: -0.03, step: 0.3 }); }
    c.cut('Dark', front([[0, 0.24], [0.6, 0.24], [0.84, 0.29], [0.86, 0.14], [0, 0.14]]), F, { sym: true, from: ['Paint'] });
    c.cut('Dark', [[0.855, 0.6, 9], [0.875, 0.6, 9], [0.875, 0.34, 9], [0.84, 0.34, 9]].map((p) => c.on(p, F)), F, { from: ['Paint'] }); }
  if (d.darkRoof) c.cut('Dark', [[0, 3, g0 - 0.03], [w * 0.56, 3, g0 - 0.07], [w * 0.57, 3, -0.45], [w * 0.52, 3, d.back.z[1] + 0.03], [0, 3, d.back.z[1] + 0.03]], [0, -1, 0], { sym: true, from: ['Paint'] });
  if (d.sunroof) { c.cut('Dark', [[0, 3, 0.02], [0.4, 3, -0.01], [0.42, 3, -0.42], [0, 3, -0.43]], [0, -1, 0], { sym: true, from: ['Paint'] }); }
  if (d.antenna) { const y = c.top(-1.05); m.tube('Dark', [[0, y - 0.02, -1.02], [0, y + 0.03, -1.05], [0, y + 0.42, -1.3]], 0.007, { n: 3, seg: 4 }); }
  if (d.fog) { const [x, y] = d.fog, q = c.on([x, y, 9], F); c.cut('Dark', [[x - 0.09, y + 0.045], [x + 0.06, y + 0.06], [x + 0.05, y - 0.055], [x - 0.07, y - 0.05]].map(([a, b]) => c.on([a, b, 9], F)), F); c.lift(['Dark'], [[x - 0.09, y + 0.045], [x + 0.06, y + 0.06], [x + 0.05, y - 0.055], [x - 0.07, y - 0.05]].map(([a, b]) => c.on([a, b, 9], F)), F, -0.02); c.lamp(q, 0.036, F, -0.012, { h: 0.024 }); }
  if (d.hl) { const q = d.hl.map((p) => c.pt(p)); c.cut('Dark', q, FS); const g = inset(q, 0.013); c.cut('Lens', g, FS, { from: ['Dark'], ok: (p) => p.z > d.zA + 0.1 }); const HL = Math.min(0.028, Math.abs(q[1][1] - q[6][1]) * 0.22); c.lift(['Lens'], g, FS, HL, { b: HL * 0.3, uni: true, ok: (p) => p.z > d.zA + 0.1 });
    const mid = (i, j, t = 0.5) => q[i].map((v, k) => lerp(v, q[j][k], t)), a = mid(0, 7), b = mid(1, 6), e = mid(2, 5), ht = Math.hypot(...mid(1, 1).map((v, k) => v - q[6][k])), r = Math.min(0.055, ht * 0.29);
    for (const [p, k] of [[mid(1, 6, 0.48).map((v, i) => lerp(v, a[i], 0.12)), 1], [b.map((v, i) => lerp(v, e[i], 0.5)), 0.85]]) c.lamp(p, r * k, FS, HL);
    const u = inset(q, 0.03); c.line('HeadLight', [u[7], u[6], u[5].map((v, k) => lerp(v, u[6][k], 0.25))], FS, 0.014, HL * 1.15 + 0.005); c.line('Amber', [u[4], u[3]].map((p, i) => p.map((v, k) => lerp(v, u[i ? 2 : 5][k], 0.2))), FS, 0.016, HL * 1.15 + 0.005); }
  if (d.round) { const [x1, x2, y, r] = d.round; for (const x of [x1, x2]) if (x) { c.lamp([x, y, 9], r, F, 0, { mat: 'Lens', h: 0.034, seg: 18 }); c.lamp([x, y, 9], r * 0.5, F, 0.03, { rim: 'Lens', h: 0.014, seg: 10 }); } if (d.bull) c.bar('Amber', [[0.85, 0.9, 9], [0.93, 0.9, 9]], F, 0.08, 0.03); }
  // tył
  if (d.tl) { const q = d.tl.map((p) => c.pt(p, true)), sm = d.bar; if (sm) { q[0][0] = q[7][0] = 0; } c.cut('Dark', q, sm ? R : RS, { sym: !!sm }); const g = inset(q, 0.012); c.cut('TailLight', g, sm ? R : RS, { sym: !!sm, from: ['Dark'], ok: (p) => p.z < d.zB - 0.1 }); const up = () => c.lift(['TailLight', 'Lens', 'Amber'], g, sm ? R : RS, sm ? 0.02 : 0.028, { b: 0.008, uni: true, sym: !!sm, ok: (p) => p.z < d.zB - 0.1 });
    if (d.ribs) { up(); for (let i = 1; i < d.ribs; i++) { const x = lerp(d.tl[0][1], d.tl[1][1] + 0.1, i / d.ribs); c.bar('Dark', [[x, 0.715, -9], [x, 0.825, -9]], R, 0.018, 0.032); } }
    else if (!sm && !d.plain) { const u = inset(q, 0.03), v = (i, j, t) => u[i].map((e, k) => lerp(e, u[j][k], t)); c.cut('Lens', [v(0, 7, 0.55), v(1, 6, 0.55), v(1, 6, 0.75), v(0, 7, 0.75)], RS, { from: ['TailLight'] }); c.cut('Amber', [v(1, 6, 0.55), v(2, 5, 0.5), v(2, 5, 0.72), v(1, 6, 0.75)], RS, { from: ['TailLight'] }); up(); } else up(); }
  if (!d.chassis) { const y0 = s - 0.02, y1 = s + (d.clad ? 0.16 : 0.12), X = w * 0.62; c.cut('Dark', rear([[0, y1], [X, y1], [X + 0.07, y0 + 0.03], [0, y0 + 0.03]]), R, { sym: true }); c.bar('TailLight', [[w * 0.66, y1 + 0.07, -9], [w * 0.8, y1 + 0.075, -9]], R, 0.026, 0.014); }
  // plastikowe osłony progów i nadkoli (SUV-y i dostawczaki), listwa boczna
  if (d.clad) for (const q of d.chassis ? [d.zA] : [d.zA, d.zB]) { const r = D.Ra + d.clad; c.cut('Dark', range(0, Math.PI, 18).map((a) => [w, d.wr + Math.sin(a) * r, q + Math.cos(a) * r]).concat([[w, s - 0.05, q - r], [w, s - 0.05, q + r]]), SD, { from: ['Paint'] }); }
  const y9 = s + (d.clad ? 0.13 : 0.055); c.cut('Dark', [[w, y9, d.zA - D.Ra + 0.02], [w, y9, (d.chassis ? d.zr : d.zB + D.Ra) - 0.02], [w, s - 0.05, (d.chassis ? d.zr : d.zB + D.Ra) - 0.02], [w, s - 0.05, d.zA - D.Ra + 0.02]], SD, { from: ['Paint'] });
  if (d.rub) { const q = [[w, d.rub[1], d.zA - D.Ra - 0.06], [w, d.rub[1], d.zB + D.Ra + 0.06], [w, d.rub[0], d.zB + D.Ra + 0.06], [w, d.rub[0], d.zA - D.Ra - 0.06]]; c.cut('Dark', q, SD, { from: ['Paint'] }); c.lift(['Dark'], q, SD, 0.014, { b: 0.005 }); }
  if (d.side) { const q = d.side.map(([z, y]) => [w, y, z]); c.cut('Dark', q, SD); c.lift(['Dark'], q, SD, -0.03); }
  if (d.stripes) for (const x of [0.1]) for (const [a, b] of [[d.zf - 0.06, g1 + 0.02], [g0 - 0.02, (d.back.z[1]) + 0.02], [d.back.z[0] - 0.02, d.zr + 0.12]]) c.cut('Dark', [[x, 2, a], [x + 0.24, 2, a], [x + 0.24, 2, b], [x, 2, b]], [0, -1, 0], { from: ['Paint'] });
  if (d.bed) { c.cut('Dark', [[0, 2, -0.99], [w * 0.8, 2, -0.99], [w * 0.8, 2, d.zr + 0.14], [0, 2, d.zr + 0.14]], [0, -1, 0], { sym: true, from: ['Paint'], ok: (p) => p.z < -0.9 }); for (const z of [-1.4, -1.85, -2.3]) c.line('Grille', [[0, 2, z], [w * 0.76, 2, z]], [0, -1, 0], 0.03, 0.008, { sym: true }); }
  // szczeliny: drzwi, maska, klapa
  const line = (l, o) => c.line('Dark', l.map(([z, y]) => [2, y, z]), SD, 0.008, 0.003, o), yb = s + (d.clad ? 0.15 : 0.085), dz = d.doors, wh = (z) => c.belt(z) + 0.01;
  line([[dz[0], wh(dz[0])], [dz[0] + 0.01, lerp(wh(dz[0]), yb, 0.5)], [dz[0] - 0.02, yb]]); line([[dz[0] - 0.02, yb], [dz.at(-1) + (dz.length > 2 ? 0.16 : 0), yb]]);
  const arc = d.zB + D.Ra; dz.slice(1).forEach((z, i) => { const last = i === dz.length - 2 && dz.length > 2; line(last && z < arc + 0.1 ? [[z, wh(z)], [z + 0.02, 0.78], [Math.max(z + 0.12, arc + 0.03), 0.55], [z + 0.24, yb]] : [[z, wh(z)], [z, yb]]); });
  if (d.slide) { line([[d.slide, c.belt(d.slide) + 0.8], [d.slide, yb]]); line([[dz[1], 1.98], [d.slide, 1.98]]); line([[dz[1], 1.98], [dz[1], 1.2]]); c.line('Dark', [[2, 1.12, d.slide], [2, 1.12, d.zr + 0.25]], SD, 0.03, 0.004); }
  for (let i = 1; i < dz.length; i++) { const z = dz[i] + 0.16, y = Math.min(c.belt(z) - 0.1, 1.05), p = c.on([9, y, z], SD); c.cut('Dark', [[0.09, -0.028], [-0.09, -0.028], [-0.09, 0.026], [0.09, 0.026]].map(([a, b]) => [p[0], y + b, z + a]), SD); m.box(d.clad ? 'Dark' : i && d.chromeLine ? 'Chrome' : 'Paint', 0.026, 0.026, 0.2, p[0] + 0.01, y + 0.004, z, { mirror: true, r: 0.009 }); }
  { const hx = w * 0.72, hz = d.zf - (sharp ? 0.1 : 0.22); c.line('Dark', [[hx * 0.96, 2, hz - 0.12], [hx, 2, lerp(hz, g1, 0.5)], [w * 0.74, 2, g1 + 0.04]], [0, -1, 0], 0.008, 0.003); if (!sharp) c.line('Dark', [[0, 2, hz + 0.03], [hx * 0.6, 2, hz], [hx * 0.96, 2, hz - 0.12]], [0, -1, 0], 0.008, 0.003, { sym: true }); }
  if (d.hatchback) c.line('Dark', [[w * 0.6, hr - 0.08, -9], [w * 0.56, s + 0.33, -9], [0, s + 0.31, -9]], R, 0.008, 0.003, { sym: true });
  else if (d.back?.xy) { c.line('Dark', [[0, hr - 0.12, -9], [0, s + 0.16, -9]], R, 0.012, 0.003, { mirror: false }); m.box('Dark', 0.03, 0.16, 0.04, 0.07, 1.05, d.zr - 0.01, { r: 0.008 }); }
  else if (d.back?.z && !d.bed) { const y = lerp(s, hr, 0.62); c.line('Dark', [[w * 0.55, hr - 0.02, -9], [w * 0.53, y - 0.12, -9], [0, y - 0.13, -9]], R, 0.008, 0.003, { sym: true }); }
  // tablice (zmyślone), wycieraczki, lusterka, wydech
  const no = 'PVZ ' + { hatch: '10', sedan: '17', coupe: '70', suv: '11', van: '71', super: '1', muscle: '77', armored: '0', kombi: '107', mikro: '7', pickup: '170', kontener: '711', lancer: '10X', fiesta: '71F', wicher: '1X', astra: '107', taran: '17X' }[name];
  { const far = (y, dir, k) => Math.max(...[-0.065, 0, 0.065].map((e) => k * c.on([0, Math.max(s + 0.02, y + e), 9 * k], dir)[2])) * k; // tablica przed najbardziej wystającym miejscem zderzaka
    if (d.plateF) c.plate(no, d.plateF, far(d.plateF, F, 1) + 0.012, 1); if (d.plateR && !d.chassis) c.plate(no, d.plateR, far(d.plateR, R, -1) - 0.012, -1); }
  for (const k of [1, -1]) { const n = V3(WD).normalize().multiplyScalar(-0.02), at = (z, f) => { const p = P(z, f); return [p[0] * k + (k < 0 ? -0.04 : 0), p[1] + n.y, p[2] + n.z]; }; m.tube('Dark', [at(g1 - 0.015, k > 0 ? 1.5 : 1.42), at(lerp(g1, g0, 0.1), k > 0 ? 1.28 : 1.2), at(lerp(g1, g0, 0.17), k > 0 ? 1.08 : 1.02)], 0.008, { seg: 4, n: 3 }); }
  const mz = A[1] - 0.05, mp = side(mz, 0.12), big = d.terrain || (d.clad && !d.chromeLine); if (big) { m.box(d.terrain ? 'Dark' : 'Paint', 0.17, 0.2, 0.11, mp[0] + 0.15, mp[1] + 0.09, mz, { mirror: true, r: 0.035 }); m.box('Chrome', 0.13, 0.16, 0.012, mp[0] + 0.15, mp[1] + 0.09, mz - 0.056, { mirror: true }); m.box('Dark', 0.1, 0.04, 0.06, mp[0] + 0.04, mp[1] + 0.02, mz, { mirror: true, r: 0.01 }); } else c.mirror(d.dark ? 'Dark' : 'Paint', mz, mp[1] + 0.05, mp[0]);
  for (const x of d.exhaust || []) { m.cyl('Chrome', 0.042, 0.042, 0.13, x, s + 0.05, d.zr + 0.07 + D.bowR * (Math.abs(x) / w) ** 2.7, { rx: HP, seg: 12, open: true }); m.cyl('Dark', 0.036, 0.036, 0.02, x, s + 0.05, d.zr + 0.06 + D.bowR * (Math.abs(x) / w) ** 2.7, { rx: HP, seg: 12 }); }
  // dodatki
  if (d.spoiler === 'roof') { const zq = d.back.z[1] + 0.012, rows = range(-1, 1, 12).map((u) => { const k = Math.abs(u), f = lerp(HP, d.back.f + 0.12, k), g = u < 0 ? -1 : 1, on = (z, dy) => { const p = P(z, f); return [p[0] * g, p[1] + dy, p[2]]; }, a = on(zq + 0.1, 0.002), b = on(zq, 0.01), t = 0.15 * (1 - 0.55 * k ** 3); return [a, b, [b[0], b[1] - 0.012, b[2] - t], [b[0], b[1] - 0.034, b[2] - t + 0.012], on(zq - 0.02, -0.008)]; });
    rows.slice(0, -1).forEach((r, i) => { const q = rows[i + 1]; m.grid('Paint', [r.slice(0, 4), q.slice(0, 4)], { out: (p) => [0, 1, -1], crease: 60 }); m.grid('Paint', [r.slice(3), q.slice(3)], { out: [0, -1, 0] }); }); for (const r of [rows[0], rows[12]]) m.grid('Paint', [[r[1], r[2], r[3]], [r[4], r[4], r[3]]], { out: [Math.sign(r[0][0]), 0, 0] }); m.box('TailLight', 0.26, 0.012, 0.012, 0, rows[6][2][1] - 0.011, rows[6][2][2] - 0.001); }
  if (d.spoiler === 'lip') { const X = range(-1, 1, 12).map((u) => u * w * 0.8), rows = X.map((x) => { const k = Math.abs(x) / (w * 0.8), e = d.zr + 0.09 + D.bowR * (Math.abs(x) / w) ** 2.7, a = c.on([x, 3, e + 0.2], [0, -1, 0]), b = c.on([x, 3, e + 0.03], [0, -1, 0]); return [a, [x, b[1] + 0.05 * (1 - k ** 6) + 0.004, e + 0.01], [x, b[1] + 0.035 * (1 - k ** 6), e - 0.01], b]; }); m.grid(d.lipMat || 'Paint', rows, { out: (q) => [0, 1, q[2] < d.zr + 0.1 ? -1 : 0], crease: 40 }); }
  if (d.spoiler === 'wing') { const y = c.top(d.zr + 0.3) + 0.24, z = d.zr + 0.24; const prof = [[-0.16, 0.012], [-0.05, 0.03], [0.1, 0.02], [0.16, 0], [0.05, -0.006], [-0.1, -0.004], [-0.16, 0.012]]; m.grid('Dark', range(-w * 0.86, w * 0.86, 8).map((x) => prof.map(([a, b]) => [x, y + b - 0.03 * (x / w) ** 2, z + a])), { out: (q) => [0, q[1] - y - 0.008 + 0.03 * (q[0] / w) ** 2, 0], crease: 50 }); m.box('Dark', 0.022, 0.24, 0.12, 0.46, y - 0.12, z + 0.02, { mirror: true, rx: -0.15 }); m.box('Dark', 0.016, 0.12, 0.34, w * 0.86, y - 0.01, z, { mirror: true, r: 0.004 }); }
  if (d.louvre) for (let i = 1; i < 6; i++) { const z = lerp(d.back.z[0], d.back.z[1], i / 6.4); c.line('Dark', [[0, 3, z], [0.4 + i * 0.015, 3, z]], [0, -1, 0], 0.045, 0.016, { sym: true }); }
  if (d.scoop) { const y = c.top(1.55); m.hull('Paint', [[1.95, y - 0.03, 0.2, 0.02, 3], [1.85, y, 0.24, 0.07, 4], [1.5, y, 0.25, 0.075, 4], [1.2, y - 0.02, 0.2, 0.05, 3], [1.08, y - 0.03, 0.12, 0.02, 3]], { a0: 0, a1: 180, seg: 14, caps: false }); m.box('Dark', 0.36, 0.045, 0.02, 0, y + 0.035, 1.878, { r: 0.006 }); }
  if (d.rails) { const [a, b] = d.rails, f = 0.82, at = (z, o) => { const p = P(z, f); return [p[0] - 0.02, p[1] + o, z]; }; m.tube(d.clad ? 'Dark' : 'Chrome', [at(a + 0.12, -0.005), at(a, 0.045), at(lerp(a, b, 0.33), 0.055), at(lerp(a, b, 0.66), 0.055), at(b, 0.045), at(b - 0.1, -0.005)], 0.016, { mirror: true, n: 14 }); for (const t of [0.05, 0.5, 0.95]) { const p = at(lerp(a, b, t), 0.02); m.box('Dark', 0.03, 0.06, 0.09, ...p, { mirror: true, r: 0.008 }); } }
  if (d.bumper) for (const e of d.bed ? [-1] : [1, -1]) { const z = e > 0 ? d.zf : d.zr, bow = e > 0 ? D.bowF : D.bowR, y = e > 0 ? 0.485 : d.bed ? s + 0.08 : 0.44, H = d.bed ? 0.08 : 0.055, X = range(-0.96, 0.96, 12), prof = [[-0.02, H], [0.045, H * 0.8], [0.065, 0], [0.045, -H * 0.8], [-0.02, -H]]; if (e > 0 || d.bed || d.bumper) m.grid('Chrome', X.map((u) => prof.map(([o, dy]) => [u * w, y + dy - (e > 0 ? 0.0 : 0), z + e * (o - bow * Math.abs(u) ** 2.6)])), { out: [0, 0, e], crease: 50 }); }
  if (d.bull) { m.tube('Dark', [[0.5, 0.56, d.zf + 0.02], [0.5, 1.05, d.zf + 0.13], [0.42, 1.15, d.zf + 0.13], [0, 1.15, d.zf + 0.13]], 0.032, { mirror: true, n: 10 }); m.tube('Dark', [[0.5, 0.88, d.zf + 0.1], [0, 0.88, d.zf + 0.1]], 0.024, { mirror: true, n: 2 }); m.box('Dark', 2.0, 0.2, 0.2, 0, 0.56, d.zf + 0.03, { r: 0.045 }); m.box('Dark', 2.0, 0.2, 0.16, 0, 0.54, d.zr - 0.02, { r: 0.045 }); m.cyl('Steel', 0.05, 0.05, 0.24, 0, 0.57, d.zf + 0.14, { rz: HP, seg: 12 });
    for (const [a, b] of [[0.9, 0], [-0.2, -1.12]]) for (const z of [a - 0.05, b + 0.05]) for (const y of [0.72, 0.95, 1.2]) { const p = c.on([9, y, z], SD); m.cyl('Steel', 0.014, 0.014, 0.014, p[0] + 0.004, y, z, { rz: HP, seg: 6, mirror: true }); } }
  if (d.rack) { const y = c.top(-1) + 0.07; m.tube('Dark', [[0.62, y, 0.1], [0.62, y, -2.2]], 0.018, { mirror: true, n: 2 }); for (const z of [0.1, -0.36, -0.82, -1.28, -1.74, -2.2]) m.tube('Dark', [[0.62, y, z], [0, y, z]], 0.014, { mirror: true, n: 1, seg: 5 }); for (const z of [-0.1, -1.05, -2]) m.box('Dark', 0.04, 0.09, 0.05, 0.6, y - 0.045, z, { mirror: true }); }
  if (d.spare) { m.cyl('Tire', 0.38, 0.38, 0.2, 0.0, 1.0, d.zr - 0.1, { rx: HP, seg: 20 }); m.cyl('DarkRim', 0.23, 0.23, 0.02, 0, 1.0, d.zr - 0.205, { rx: HP, seg: 16 }); }
  if (d.bed) m.tube('Dark', [[w * 0.72, 1.13, -1.06], [w * 0.7, 1.66, -1.02], [w * 0.58, 1.78, -1.0], [0, 1.79, -1.0]], 0.03, { mirror: true, n: 10 });
  if (d.box) { // zabudowa: rama, błotniki, kontener z zaokrąglonymi krawędziami i owiewka na dachu kabiny
    m.box('Dark', 0.12, 0.16, 4.3, 0.42, 0.72, -1.1, { mirror: true }); m.box('Plate', 2.24, 2.06, 3.98, 0, 1.98, -1.33, { r: 0.05 }); m.box('Paint', 2.262, 0.3, 3.86, 0, 1.3, -1.33, { r: 0.01 }); m.box('Dark', 2.14, 0.12, 3.96, 0, 0.9, -1.33, { r: 0.02 }); for (const x of [0, 0.62]) m.box('Steel', 0.03, 1.84, 0.03, x, 1.98, -3.335, { mirror: x > 0 });
    m.box('Dark', 2.0, 0.12, 0.1, 0, 0.5, -3.25, { r: 0.02 }); m.box('TailLight', 0.26, 0.1, 0.03, 0.8, 0.72, -3.32, { mirror: true, r: 0.01 }); m.box('Dark', 1.7, 0.16, 0.06, 0, 0.72, -3.28); c.plate(no, 0.72, -3.33, -1); m.grid('Dark', [0.7, 1.02].map((x) => range(0.1, Math.PI - 0.1, 12).map((a) => [x, 0.4 + Math.sin(a) * 0.47, d.zB + Math.cos(a) * 0.5])), { out: (p) => [0, p[1] - 0.4, p[2] - d.zB], mirror: true }); m.box('Dark', 0.04, 0.3, 1.9, 0.98, 0.6, -0.15, { mirror: true, r: 0.01 });
    m.hull('Paint', [[1.95, 2.17, 0.5, 0.03, 4], [1.7, 2.19, 0.7, 0.2, 4], [1.3, 2.19, 0.82, 0.5, 5], [0.95, 2.19, 0.86, 0.72, 6], [0.86, 2.19, 0.86, 0.74, 6]], { a0: 0, a1: 180, seg: 16 }); }
  if (d.terrain) { const W1 = 0.98, fl = [[-0.6, 0.66], [-0.52, 0.94], [-0.4, 1.06], [0.38, 1.06], [0.52, 0.99], [0.6, 0.74]];
    for (const zc of [d.zA, d.zB]) { const e = zc > 0 ? 1 : -1, pts = fl.map(([z, y]) => [zc + z * e, y]), row = (x, dy = 0, k = 1) => pts.map(([z, y]) => [x, (y - 0.47) * k + 0.47 + dy, zc + (z - zc) * k]);
      c.cut('Dark', [...pts.map(([z, y]) => [2, y, z]), [2, 0.5, zc + 0.6 * e], [2, 0.5, zc - 0.6 * e]], SD, { from: ['Paint'] });
      const up = (p) => [0, p[1] - 0.47, p[2] - zc]; m.grid('Dark', [row(0.7), row(W1 - 0.05), row(W1, -0.02)], { out: up, mirror: true, crease: 20 }); m.grid('Dark', [row(W1, -0.02), row(W1, -0.02, 0.9)], { out: [1, 0, 0], mirror: true, crease: 20 }); m.grid('Dark', [row(W1, -0.02, 0.9), row(0.7, 0, 0.9)], { out: (p) => up(p).map((v) => -v), mirror: true, crease: 20 }); m.grid('Dark', [[row(0.7)[0], row(W1)[0]], [row(0.7, 0, 0.9)[0], row(W1, 0, 0.9)[0]]], { out: [0, -1, 0], mirror: true }); m.grid('Dark', [[row(0.7).at(-1), row(W1).at(-1)], [row(0.7, 0, 0.9).at(-1), row(W1, 0, 0.9).at(-1)]], { out: [0, -1, 0], mirror: true }); }
    for (const [mat, x] of [['Lens', 0.83], ['Amber', 0.94]]) m.box(mat, mat === 'Lens' ? 0.13 : 0.07, 0.05, 0.02, x, 0.915, d.zA + 0.575, { mirror: true, rx: -0.3 });
    // atrapa z sześcioma szczelinami, zderzak z wyciągarką, haki, progi
    for (const x of [0.07, 0.205, 0.34]) { const slot = (k) => [[-0.042, 0.85], [-0.042, 1.06], [-0.025, 1.08], [0.025, 1.08], [0.042, 1.06], [0.042, 0.85], [0.025, 0.83], [-0.025, 0.83]].map(([a, y]) => c.on([x + a * k, 0.955 + (y - 0.955) * (k > 1 ? 1.07 : 1), 9], F)); c.cut('Steel', slot(1.25), F, { from: ['Paint'] }); c.cut('Dark', slot(0.95), F, { from: ['Steel'] }); c.lift(['Dark'], slot(0.95), F, -0.04); c.lift(['Steel'], slot(1.25), F, 0.014, { hole: slot(0.95) }); }
    m.box('Dark', 1.36, 0.2, 0.2, 0, 0.63, d.zf + 0.15, { r: 0.03 }); m.box('Dark', 0.3, 0.17, 0.2, 0.8, 0.645, d.zf + 0.1, { mirror: true, ry: 0.35, r: 0.03 }); m.box('Dark', 0.8, 0.1, 0.3, 0, 0.6, d.zf); m.box('Steel', 0.05, 0.05, 0.12, 0.42, 0.75, d.zf + 0.17, { mirror: true, r: 0.012 }); m.cyl('Chrome', 0.055, 0.055, 0.02, 0.56, 0.64, d.zf + 0.25, { rx: HP, seg: 12, mirror: true }); m.cyl('HeadLight', 0.043, 0.043, 0.026, 0.56, 0.64, d.zf + 0.25, { rx: HP, seg: 12, mirror: true }); c.plate(no, 0.63, d.zf + 0.262, 1);
    m.box('Dark', 1.66, 0.17, 0.16, 0, 0.62, d.zr - 0.1, { r: 0.03 }); c.plate(no, 0.62, d.zr - 0.192, -1); m.box('Dark', 0.17, 0.3, 0.06, 0.7, 1.05, d.zr - 0.02, { mirror: true, r: 0.015 }); m.box('TailLight', 0.13, 0.16, 0.02, 0.7, 1.1, d.zr - 0.05, { mirror: true }); m.box('Amber', 0.13, 0.05, 0.02, 0.7, 0.985, d.zr - 0.05, { mirror: true }); m.box('Lens', 0.13, 0.03, 0.02, 0.7, 0.935, d.zr - 0.05, { mirror: true });
    m.cyl('Tire', 0.4, 0.4, 0.26, 0, 1.1, d.zr - 0.15, { rx: HP, seg: 20 }); m.cyl('Tire', 0.4, 0.34, 0.03, 0, 1.1, d.zr - 0.295, { rx: HP, seg: 20 }); m.cyl('DarkRim', 0.24, 0.24, 0.02, 0, 1.1, d.zr - 0.305, { rx: HP, seg: 16 }); m.cyl('Steel', 0.06, 0.06, 0.02, 0, 1.1, d.zr - 0.32, { rx: HP, seg: 8 });
    m.box('Dark', 0.14, 0.07, 1.72, 0.85, 0.51, -0.01, { mirror: true, r: 0.02 }); m.box('Dark', 0.1, 0.12, 4.1, 0.4, 0.5, 0, { mirror: true }); for (const z of [d.zA, d.zB]) { m.cyl('Dark', 0.05, 0.05, 1.4, 0, 0.45, z, { rz: HP, seg: 8 }); m.sphere('Dark', 0.13, 0.12, 0.45, z, { seg: 8 }); }
    // zawiasy drzwi, zaczepy i wloty maski, rynienka dachu
    for (const z of [dz[0], dz[1]]) for (const y of [0.74, 1.12]) { const p = c.on([9, y, z - 0.03], SD); m.box('Paint', 0.035, 0.05, 0.1, p[0] + 0.012, y, z - 0.035, { mirror: true, r: 0.01 }); m.cyl('Dark', 0.014, 0.014, 0.06, p[0] + 0.03, y, z + 0.012, { mirror: true, seg: 6 }); }
    { const p = c.on([9, 1.13, 1.96], SD); m.box('Dark', 0.03, 0.11, 0.05, p[0] + 0.01, 1.13, 1.96, { mirror: true, r: 0.01 }); } { const y = c.top(1.5) + 0.03; m.box('Dark', 0.22, 0.02, 0.09, 0.27, y + 0.002, 1.62, { mirror: true, rx: 0.08, r: 0.008 }); m.box('Paint', 0.5, 0.07, 0.42, 0, y + 0.012, 1.28, { r: 0.03, rx: 0.08 }); m.box('Dark', 0.4, 0.035, 0.02, 0, y + 0.012, 1.492, { rx: 0.08 }); }
    for (const z of [-0.12, -1.1]) c.line('Dark', [[0, 3, z], [0.62, 3, z]], [0, -1, 0], 0.012, 0.003, { sym: true }); { const g = range(0.44, d.zr + 0.06, 6).map((z) => { const q = side(z, 0.93); return [q[0] + 0.004, q[1], z]; }); m.tube('Dark', g, 0.012, { mirror: true, seg: 5, n: 8 }); } }
  // policja: belka i pas – ukrywane u złodziei i cywili
  const lz = d.chassis ? 1.4 : lerp(d.panes[0][2], d.glass[0], 0.4) - (d.flat && d.clad ? 0.1 : 0.05); c.police(lz, 0, 0, 0, 0);
  c.done();
  // drzwi na zawiasach, wnętrze, pas z napisem
  const z1 = dz[0], z0 = dz[1], bl = c.belt(z0), zt = Math.min(A[3] + 0.03, z1 - 0.02), top = range(zt, z0, 6).map((z) => { const p = hi(z, 0.07); return [p[2], p[1]]; }), low = s + (d.clad ? 0.15 : 0.085);
  cutDoors(m, [[z1 - 0.02, low], [z1, lerp(low, c.belt(z1), 0.5)], [z1, c.belt(z1) + 0.02], ...top.filter((p) => p[0] < z1 - 0.01), [z0, low]], { belt: Math.min(bl, c.belt(z1)) - 0.03, xLow: w * 0.72, xHigh: Math.min(0.5, w * 0.5), hinge: w * 0.95, frame: { x: w * 0.79 + 0.015, belt: (z) => c.belt(z), at: (z, y) => { const q = c.hit(V3([8, y, z]), V3(SD)); return q && q[0].x; } } });
  const hz1 = d.glass[1] - 0.24, hz0 = CB.back != null ? CB.back - 0.42 : CB.seat[2] - 0.5; cockpit(m, CB, { w: w * 0.79, floor: s + 0.2, belt: c.belt(CB.seat[2]) - 0.005, zb: hz0, zf: hz1 });
  const a = d.zA - D.Ra - 0.08 - (d.clad ? 0.08 : 0), b = (d.chassis ? 1.0 : d.zB + D.Ra + 0.08 + (d.clad ? 0.08 : 0)), ly = d.terrain ? 0.82 : s + 0.67 * (c.belt(0) - s) - 0.205; livery(m, (z, j) => c.on([9, ly + j * 0.2, z], SD, 0.011), a, b, 7);
  m.slim = true; if (process.env.STAT) console.log([...m.parts].map(([k, l]) => k + ' ' + l.reduce((s, g) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0)).join(', '));
  if (c.miss) console.log(name, 'punkty poza blachą:', c.miss); return m;
}
const only = process.argv.slice(2);
for (const [n, d] of Object.entries(CARS)) if (!only.length || only.includes(n)) await build(n, d).save('car_' + n);
