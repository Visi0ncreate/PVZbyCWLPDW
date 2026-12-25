// Stały układ wyspy – przepisany ręcznie z wizualizacji 2D (mapa-wyspy.png, 1363 × 910 px).
// Wszystkie współrzędne poniżej są w PIKSELACH obrazka; px() przelicza je na metry świata.
// Mapa jest jedna i niezmienna: nie ma tu losowania ani ziarna.
//
// Skala: 1 px = 2.05 m (wyspa ma ok. 2.7 × 1.7 km). Na obrazku podziałka sugeruje ~14 km,
// ale taka wyspa byłaby pusta dla 2–16 graczy, więc proporcje i układ zostały zachowane,
// a całość pomniejszona.
// Układ osi: X = wschód, -Z = północ (góra obrazka = północ).

export const PX_SCALE = 2.05;
export const PX_CENTER = [682, 455];
export const px = (x, y) => [Math.round((x - PX_CENTER[0]) * PX_SCALE * 10) / 10, Math.round((y - PX_CENTER[1]) * PX_SCALE * 10) / 10];

// ---------------------------------------------------------------- linia brzegowa
export const COAST = [
  [60, 120], [140, 58], [240, 30], [420, 22], [560, 8], [720, 38], [790, 58], [870, 42], [1000, 32], [1150, 48],
  [1222, 72], [1232, 112], [1212, 160], [1200, 205], [1172, 232], [1232, 282], [1298, 332], [1318, 400], [1300, 480],
  [1318, 560], [1300, 640], [1262, 700], [1252, 782], [1182, 830], [1062, 812], [960, 802], [850, 812], [700, 800],
  [560, 830], [452, 842], [382, 782], [300, 702], [200, 662], [80, 622], [30, 530], [28, 430], [48, 330], [38, 230],
];
// wysepki: latarnia morska i mała skała obok
export const ISLETS = [
  [[1240, 148], [1282, 140], [1312, 165], [1310, 205], [1280, 222], [1246, 212], [1232, 182]],
  [[1196, 232], [1222, 226], [1236, 244], [1222, 262], [1198, 258]],
];

// ---------------------------------------------------------------- rzeki (szerokość w metrach)
export const RIVERS = [
  { name: 'Rzeka Srebrna', w: 24, pts: [[775, 30], [782, 120], [772, 200], [766, 270], [782, 318], [815, 358], [845, 405], [872, 452], [912, 485], [960, 522], [1000, 560], [1035, 602], [1062, 662], [1052, 722], [1030, 760], [1012, 800], [1004, 850]] },
  { name: 'Dopływ Klonowy', w: 16, pts: [[782, 318], [740, 326], [690, 330], [620, 324], [600, 319]] }, // v65: wypływa z jeziora między Szerzynami a Jasłem (dawniej koryto wcinało się w zbocze pod Szerzynami i zostawała skarpa)
];

// v65: jeziora: c = środek [px], r = półosie (m), rot = obrót (rad)
export const LAKES = [
  { name: 'Jezioro pod Cichymi Wzgórzami', c: [600, 318], r: [52, 34], rot: 0.08 }, // początek Dopływu Klonowego
  { name: 'Jezioro za Cichym Sklepem', c: [619, 722], r: [44, 31], rot: -0.35 },
];

// ---------------------------------------------------------------- strefy terenu
// v65: góry za Rotexem – niższe od Tatr; [x, y, wysokość m, promień m]
export const HILLS = [[500, 738, 82, 112], [542, 780, 104, 108], [462, 700, 46, 88], [628, 785, 72, 88], [688, 732, 84, 100], [566, 700, 50, 70]];
export const MOUNTAINS = {
  name: 'Gorące Szczyty',
  area: [[40, 120], [140, 40], [430, 28], [445, 118], [385, 190], [255, 232], [125, 300], [42, 250]],
  // [x, y, wysokość m, promień px]
  peaks: [[165, 95, 235, 62], [245, 48, 255, 55], [325, 52, 215, 50], [110, 185, 175, 55], [385, 78, 165, 45], [205, 150, 195, 55], [80, 255, 115, 45], [300, 130, 150, 50]],
};
// v15: wulkan na szczycie Tatr (najbardziej wysunięty na północny zachód szczyt). c = środek krateru [px],
// rim = wysokość krawędzi krateru (m), lava = poziom jeziora lawy, r = promień krateru (m), R = promień stożka (m),
// slope = nachylenie zboczy stożka (spadek m na m).
export const VOLCANO = { name: 'Wulkan', c: [176, 108], rim: 166, lava: 140, r: 32, R: 215, slope: 0.6 };
export const SWAMP = { name: 'Mokradła', c: [330, 508], r: [165, 84] };
export const FOREST = { name: 'Cicha Knieja', area: [[792, 52], [1050, 52], [1062, 175], [940, 182], [805, 182]] };
export const PALMS = { area: [[1150, 470], [1290, 470], [1300, 640], [1240, 690], [1180, 640]] }; // palmy na południowym wschodzie

// ---------------------------------------------------------------- miasta (dzielnice w px)
// v18: Jasło i Skołyszyn zamieniły się zabudową (wieżowce ↔ cegła), Szerzyny ↔ Skołyszyn – nazwy
// type: downtown = zwarta zabudowa, residential = domy z ogrodami, industrial = hale
export const TOWNS = [
  { name: 'Słoneczna Dolina', size: 'city', style: 'brick', palette: [0x9c4a3c, 0x8a4030, 0xb0624f, 0x7d5a4e, 0xa8705a], ground: 0x8a8274, hMin: 10, hMax: 28, trees: 0.12,
    character: 'Duże miasto z cegły na północy wyspy',
    districts: [{ type: 'downtown', r: [520, 52, 652, 180] }, { type: 'residential', r: [470, 78, 520, 180] }, { type: 'industrial', r: [652, 78, 702, 180] }] },
  { name: 'Jastrzębie Miasto', size: 'city', style: 'office', palette: [0x8d99ae, 0x6c7a90, 0xadb5bd, 0x5b6575, 0x9fb3c8], ground: 0x8e8e8e, hMin: 18, hMax: 46, trees: 0.06,
    character: 'Wielkie miasto z wieżowcami w samym środku wyspy',
    districts: [{ type: 'downtown', r: [606, 372, 760, 500] }, { type: 'residential', r: [580, 352, 606, 545] }, { type: 'residential', r: [606, 500, 760, 545] }, { type: 'downtown', r: [606, 352, 760, 372] }] },
  { name: 'Strefa Przemysłowa', size: 'city', style: 'plaster', palette: [0xd8d2c4, 0xc9b79c, 0xe3d5b8, 0xb8c4cc], ground: 0x8f8c84, hMin: 8, hMax: 20, trees: 0.12,
    character: 'Trzecia strefa miejska: dzielnica przy komendzie policji',
    districts: [{ type: 'downtown', r: [1062, 462, 1162, 540] }, { type: 'industrial', r: [1162, 462, 1236, 540] }, { type: 'residential', r: [1062, 540, 1236, 592] }] },
  { name: 'Ciche Wzgórza', size: 'town', style: 'wood', palette: [0x6f4e37, 0x8b5e3c, 0x5c4033, 0xa0785a, 0xb5651d], ground: 0x6d7f52, hMin: 5, hMax: 9, trees: 0.45, hill: true,
    character: 'Drewniane miasteczko na wzgórzu pod górami',
    districts: [{ type: 'residential', r: [286, 248, 440, 352] }, { type: 'downtown', r: [440, 270, 492, 352] }] },
  { name: 'Zielone Pola', size: 'town', style: 'plaster', palette: [0xf2e3c6, 0x4f86c6, 0xe07a5f, 0xf2cc8f, 0x81b29a], ground: 0x9fbf7f, hMin: 5, hMax: 10, trees: 0.3,
    character: 'Kolorowe miasteczko nad rzeką',
    districts: [{ type: 'residential', r: [790, 598, 940, 690] }, { type: 'downtown', r: [940, 610, 990, 690] }] },
];

// ---------------------------------------------------------------- bazy
// rot = kierunek bramy: 0 = brama na południe, 90 = na wschód, -90 = na zachód, 180 = na północ
export const BASES = {
  police: { name: 'Policja', c: [1140, 385], rot: -90 },
  thieves: [
    { name: 'Baza #1', c: [1130, 150], rot: 0 },
    { name: 'Baza #2', c: [110, 476], rot: 90 },
    { name: 'Baza #3', c: [1150, 710], rot: -90 },
  ],
};

// ---------------------------------------------------------------- punkty specjalne
export const POIS = {
  fuel: { name: 'Stacja Paliw', c: [648, 270], face: [0, 1] },
  store: { name: 'Cichy Sklep', c: [528, 640], face: [0, -1] },
  farm: { name: 'Spokojna Farma', c: [905, 262] },
  lighthouse: { name: 'Latarnia morska', c: [1276, 180] },
  swampHut: { c: [262, 548] },
  port: { name: 'Port rybacki', c: [337, 718] }, // v11: opuszczony port na południowo-zachodnim wybrzeżu, przy Rotex
};

// ---------------------------------------------------------------- drogi
// Każda droga to łamana; wierzchołki o tych samych współrzędnych łączą się w skrzyżowania.
// v42: wjazd do Szerzyn od strony Tatr: prosto z obwodnicy, na wprost ulicy (dawniej ukośnie po rogu miasta – zostawał pusty plac asfaltu)
export const SZERZYNY_TATRY = [[237.51, 277.44], [276.15, 277.44]];
// v46: zachodni wjazd do Święcan na wprost ulicy (dawniej ukośnie przez narożny kwartał – zostawał pusty plac asfaltu)
export const SWIECANY_ZACHOD = [[738, 604], [760, 632.56], [783.46, 632.56]];
// v72: zjazd z ronda do Słonecznej Doliny: prosto w ulicę miasta (dawniej urywał się kilka metrów przed skrajną ulicą, między dwiema przecznicami)
export const SLONECZNA_RONDO = [[580.54, 194], [580.54, 175.98]];
export const ROADS = [
  // północna i zachodnia obwodnica: baza #1 → Skołyszyn → góry → baza #2
  [[1130, 192], [1055, 196], [900, 196], [780, 200], [700, 196], [580.54, 194], [460, 194], [400, 203], [330, 214], [245, 262], [237.51, 277.44], [212, 330], [205, 396], [195, 470], [160, 560], [175, 602]],
  // południowa obwodnica: Rotex → Święcany → baza #3
  [[175, 602], [300, 616], [450, 612], [528, 606], [546, 604], [690, 598], [738, 604], [748, 706], [880, 708], [1030, 738], [1080, 716], [1115, 710]],
  // wschodnia droga: baza #1 → komenda → Gamrat → Święcany
  [[1055, 196], [1060, 300], [1030, 350], [1010, 410], [1000, 500], [965, 532], [930, 562], [940, 606]],
  // dojazd do komendy
  [[1010, 410], [1060, 392], [1105, 385]],
  // Jasło ↔ komenda (most na rzece)
  [[760, 412], [850, 412], [1010, 410]],
  // Jasło ↔ Rotex / południe
  [[690, 556.46], [690, 598]], // v66: kończy się na skrajnej ulicy (wcześniej wchodziła w kwartał, który przez to był pustym placem asfaltu)
  // droga pod Szerzynami: zachód → Jasło
  [[205, 396], [330, 388], [380, 387], [440, 386], [546, 386], [580, 420]],
  [[546, 386], [550, 560], [546, 604]],
  // Szerzyny ↔ obwodnica
  [[380, 352], [380, 387]],
  SZERZYNY_TATRY,
  // Orlen i farma (most na rzece)
  [[700, 196], [682, 252], [648, 270]],
  [[682, 252], [740, 266], [800, 270], [880, 282], [1000, 280], [1060, 300]],
  // Orlen ↔ Jasło (most na Dopływie Klonowym)
  [[682, 252], [686, 300], [690, 352]],
  // Słoneczna Dolina ↔ obwodnica (wjazd od południa, z ronda)
  SLONECZNA_RONDO,
  // Gamrat
  [[1000, 500], [1062, 500]],
  // Święcany ↔ obwodnica
  SWIECANY_ZACHOD,
  // latarnia morska (most nad morzem)
  [[1130, 192], [1190, 190], [1268, 184]],
  // dojazd do bazy #2
  [[146, 476], [195, 470]],
  // Rotex
  [[528, 606], [528, 631]], // v54: aż na plac przed sklepem (wcześniej kończyła się 11 m przed nim)
  // v11: zjazd z południowej obwodnicy do portu rybackiego (plaża na zachód od Rotex)
  [[300, 616], [318, 680], [337, 711]],
];

// v15: droga w góry na wulkan (od północnej obwodnicy przez przełęcz, potem serpentyną wokół stożka
// na parking przy kraterze). Nachylenie do ok. 14%, teren wzdłuż drogi jest dopasowany do jej profilu
// (map.js: buildHeight → mountainCorridor), więc nie ma uskoków ani mostów nad zboczem.
export const MOUNTAIN_ROAD = [
  [400, 203], [384, 188], [370, 170], [361, 148], [356, 126], [350, 110], [338, 101], [320, 99], [302, 94], [286, 93], [270, 99], [254, 109],
  // zewnętrzna pętla wokół stożka (zgodnie ze wskazówkami zegara: wschód → południe → zachód)
  [246, 131], [233, 149], [214, 162], [192, 168], [170, 167], [150, 158], [136, 143], [129, 127],
  // nawrót na zachodnim zboczu i wewnętrzna pętla z powrotem na południowy wschód, pod krawędź krateru
  [130, 116], [137, 109], [146, 108], [152, 116], [157, 126], [167, 134], [181, 136], [192, 129], [191.5, 124],
];
// parking przy kraterze (koniec drogi): tu wywrotka cofa tyłem do krateru
export const VOLCANO_PARK = { c: [191.5, 124], hw: 11, hd: 11 }; // hw/hd w metrach

// v15: misja „Artur do wulkanu”: garaż z wywrotką w Święcanach (punkt 1), szopa w Bieździadce (punkt 2),
// parking przy kraterze (punkt 3). Trasy GPS biegną po istniejących drogach (wierzchołki jak w ROADS).
export const TRUCK_GARAGE = { c: [897, 622] };
export const ARTUR_SHED = { c: [982, 271] };
export const VOLCANO_ROUTE_A = [[1060, 300], [1030, 350], [1010, 410], [1000, 500], [965, 532], [930, 562], [940, 606]]; // odwrócona: od Święcan w górę
export const VOLCANO_ROUTE_B = [[1000, 280], [1060, 300], [1055, 196], [900, 196], [780, 200], [700, 196], [580.54, 194], [460, 194], [400, 203]];

// v11: trasa misji „Przewóz tajnego towaru”: port → na zachód, obok Bazy #2 → północna
// obwodnica → latarnia morska. Wierzchołki pokrywają się z drogami powyżej (jazda po istniejących drogach).
export const MISSION_ROUTE = [
  [337, 711], [318, 680], [300, 616], [175, 602], [160, 560], [195, 470], [205, 396], [212, 330], [245, 262], [330, 214],
  [460, 194], [580.54, 194], [700, 196], [780, 200], [900, 196], [1055, 196], [1130, 192], [1190, 190], [1268, 184],
];

// v29: misja „Dostawa z Rotexu” (zamiast napadu na Rotex). Trasa GPS dostawczaka: zjazd spod Rotexu na południową
// obwodnicę, przez Święcany (Patryk: „trasa z Rotexa do Gamratu ma biec przez Święcany”) ulicami miasteczka,
// wschodnią drogą na północ do Gamratu i ulicą na wschód, do dzielnicy hal – tam czeka Simon kicked.
// Wierzchołki niecałkowite = skrzyżowania ulic w miastach (siatka co 52 m).
export const ROTEX_ROUTE = [
  [528, 631], [528, 606], [546, 604], [690, 598], [738, 604], [760, 632.56], [783.46, 632.56],
  [808.83, 632.56], [935.66, 632.56], [935.66, 607.22], [940, 606], // Święcany
  [930, 562], [965, 532], [1000, 500], [1062, 500], [1064.44, 505.73], [1202, 505.73], // Gamrat
];
export const SIMON = { c: [1202, 502.07], drop: [1202, 505.73] }; // Simon na chodniku, dostawczak na ulicy przed nim
// v46: ronda zamiast świateł na trzech skrzyżowaniach szos. c = wierzchołek dróg [px], y = wysokość (m), deco = ozdoba wyspy.
// R – zewnętrzna krawędź jezdni, r – promień wyspy, lane – promień toru jazdy aut NPC, core – promień pomnika (kolizja).
export const ROUND = { R: 17, r: 8.5, lane: 12.7, core: 3.4, lift: 0.26 };
export const ROUNDABOUTS = [
  { c: [1010, 410], y: 5, deco: 'cuffs' },     // przed komendą: wielkie kajdanki
  { c: [690, 598], y: 5.1, deco: 'fountain' }, // południowy wjazd do Jasła: fontanna
  { c: [580.54, 194], y: 7.5, deco: 'loot' },     // wjazd do Skołyszyna: worek z łupem i sztabki złota
];
export const ROTEX_VIA = 'Zielone Pola';

// v17: misja „Na kopaninach”. Willa Łysego stoi w środku lasu Kopaniny (zarośniętego tak, że z obwodnicy
// jej nie widać), dojazd błotnistą, krętą drogą od północnej obwodnicy. Podwórko jest skierowane na południe.
export const LYSY_VILLA = { c: [950, 104] };
export const LYSY_MUD_ROAD = [[938, 195], [936, 186], [929, 175], [928, 163], [937, 152], [946, 143], [948, 134]]; // + brama podwórka (map.js)
// Billboardy na plakaty – po jednym w każdym z 5 miast. block = środek kwartału [px], który zamiast domów
// dostaje mały plac z billboardem (kwartały wybrane tak, żeby nie było w nich celów napadów ani sklepów).
// face = strona, w którą patrzy plakat (domyślnie na południe).
export const LYSY_BOARDS = [
  { town: 'Jastrzębie Miasto', block: [669, 442] },
  { town: 'Zielone Pola', block: [847, 645], face: [0, -1] },
  { town: 'Strefa Przemysłowa', block: [1075, 493], face: [-1, 0] },
  { town: 'Ciche Wzgórza', block: [466, 315] },
  { town: 'Słoneczna Dolina', block: [593, 163] },
];

// v19: misja Ślusarza. Dwa największe i najwyższe wieżowce na zachodnim skraju śródmieścia Jasła
// (dwa sąsiednie kwartały – w nich zamiast zwykłej zabudowy stoi po jednej wieży). block = środek kwartału [px],
// h = wysokość (m), size = bok podstawy (m). Na dachach można wylądować samolotem.
export const JASLO_TOWERS = [
  { name: 'Wieża Zachodnia', block: [619, 493], h: 128, size: 34, color: 0x5b6b82 },
  // v20: w niższej wieży jest jubiler (hol + 4 piętra: skrzynki i lasery), na dachu – lotnie do ucieczki
  { name: 'Wieża Wschodnia', block: [644, 493], h: 112, size: 34, color: 0x7d8ca3, jeweler: true },
];

// Miejscownik nazw miast do zdań „w …” (serwer i klient).
export const TOWN_LOC = {
  'Jastrzębie Miasto': 'Jastrzębim Mieście', 'Zielone Pola': 'Zielonych Polach', 'Strefa Przemysłowa': 'Strefie Przemysłowej',
  'Ciche Wzgórza': 'Cichych Wzgórzach', 'Słoneczna Dolina': 'Słonecznej Dolinie',
};
