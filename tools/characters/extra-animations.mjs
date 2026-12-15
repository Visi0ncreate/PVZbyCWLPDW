// Dodatkowe animacje (dorobione do gry PVZ), w tym samym stylu co animations.mjs:
// Sit (jazda motocyklem), Downed (powalony, leży na plecach), Reload (przeładowanie),
// Melee (cios pałką / łomem), Cuffed (ręce skute za plecami – areszt).
// Konwencja jak w animations.mjs: model patrzy w +Z, strona L = +X, rotacja x<0 = kończyna do przodu,
// kolano x>0 = zgięcie do tyłu.
const SEAT_HIPS_Y = 0.72; // kość Hips nad siodłem: pośladki ~0.62 m nad podstawą modelu (HUMAN_SIT_PELVIS w grze)

export function extraClips({ clip, idle, ankle, J, keys, TAU }) {
  const hipsY = J.Hips.pos[1];
  const out = [];

  // --- Sit: siedzi okrakiem na motocyklu, ręce na kierownicy
  out.push(clip('Sit', 2, (t, u) => {
    const dy = SEAT_HIPS_Y - hipsY;
    const hipLeg = J.UpperLeg_L.pos[1] + dy;
    const br = 0.006 * Math.sin(TAU * u);
    return {
      hips: [0, dy + br, 0],
      spine: [0.16, 0, 0],
      chest: [0.06 + br, 0, 0],
      head: [-0.2, 0, 0],
      legs: {
        L: { foot: [ankle.L.x + 0.08, hipLeg - 0.55, 0.28], pitch: 0.1, pole: [0.25, 0.4, 1] },
        R: { foot: [ankle.R.x - 0.08, hipLeg - 0.55, 0.28], pitch: 0.1, pole: [-0.25, 0.4, 1] },
      },
      arms: {
        L: { ik: [0.27, 1.0 + dy, 0.5], pole: [0.6, -0.5, -0.1] },
        R: { ik: [-0.27, 1.0 + dy, 0.5], pole: [-0.6, -0.5, -0.1] },
      },
    };
  }));

  // --- Downed: leży na plecach, jedno kolano zgięte, oddycha ciężko
  out.push(clip('Downed', 2.4, (t, u) => {
    const b = Math.sin(TAU * u);
    return {
      hips: [0, 0.18 - hipsY, 0.25],
      hipsRot: [-Math.PI / 2 + 0.06, 0, 0.05],
      spine: [-0.05, 0, 0],
      chest: [-0.06 + 0.035 * b, 0, 0],
      neck: [0.12, 0, 0],
      head: [0.08 - 0.02 * b, 0.35, 0],
      legs: {
        L: { fk: [-0.75, 0, 0.08], knee: 1.35, pitch: 0.2 },
        R: { fk: [-0.08, 0, -0.12], knee: 0.12, pitch: -0.3 },
      },
      arms: {
        L: { fk: [0.12, 0, 0.55], elbow: -0.2 },
        R: { fk: [0.08 - 0.03 * b, 0, -0.7], elbow: -0.3 },
      },
    };
  }));

  // --- Reload: broń w prawej, lewa dłoń schodzi po magazynek do pasa i wraca
  out.push(clip('Reload', 1.6, (t, u) => {
    const base = idle(true)(0, 0.25);
    const k = (arr) => keys(u, arr);
    const wL = [k([[0, 0], [0.22, 0.06], [0.48, 0.06], [0.72, 0.02], [0.88, 0]]),
      k([[0, 0], [0.22, -0.32], [0.48, -0.3], [0.72, -0.1], [0.88, 0]]),
      k([[0, 0], [0.22, -0.28], [0.48, -0.26], [0.72, -0.16], [0.88, 0]])];
    const wR = [0, k([[0, 0], [0.15, 0.05], [0.8, 0.05], [1, 0]]), k([[0, 0], [0.15, -0.08], [0.8, -0.08], [1, 0]])];
    return { ...base, wL, wR, wLfree: u > 0.08 && u < 0.84 };
  }));

  // --- Melee: zamach prawą ręką z góry i cios w dół/na skos
  out.push(clip('Melee', 0.5, (t, u) => {
    const base = idle(false)(0, 0.25);
    const R = {
      fk: [keys(u, [[0, -0.2], [0.3, -2.75], [0.62, -0.45], [1, -0.25]]), 0, keys(u, [[0, -0.07], [0.3, -0.45], [0.62, 0.3], [1, -0.07]])],
      elbow: keys(u, [[0, -0.25], [0.3, -1.7], [0.6, -0.15], [1, -0.3]]),
    };
    const L = { fk: [keys(u, [[0, -0.05], [0.3, -0.5], [0.62, 0.15], [1, -0.05]]), 0, 0.12], elbow: -0.5 };
    return { ...base, chest: [0, keys(u, [[0, 0], [0.3, -0.35], [0.62, 0.3], [1, 0]]), 0], arms: { L, R } };
  }));

  // --- Cuffed: ręce skute za plecami (areszt), lekkie kołysanie
  out.push(clip('Cuffed', 2.4, (t, u) => {
    const base = idle(false)(t, u);
    const sw = 0.01 * Math.sin(TAU * u);
    return {
      ...base,
      chest: [0.06, 0, 0],
      head: [0.18, 0, 0], // spuszczona głowa
      arms: {
        L: { ik: [0.06, 0.98 + sw, -0.2], pole: [0.5, -0.1, -0.5] },
        R: { ik: [-0.06, 0.98 + sw, -0.2], pole: [-0.5, -0.1, -0.5] },
      },
    };
  }));

  return out;
}
