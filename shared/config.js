// Wszystkie parametry gry w jednym miejscu. Serwer może nadpisać część z nich
// zmiennymi środowiskowymi (patrz server/index.js) lub ustawieniami lobby.
export const CONFIG = {
  // --- Mapa ---
  // Mapa jest stała (shared/island.js) – nie ma tu ziarna ani liczby miast.

  // --- Runda ---
  roundDurationSec: 30 * 60,
  maxRoundMinutes: 120,     // v57: najdłuższa gra, jaką host może ustawić w lobby (domyślnie roundDurationSec)
  lootThreshold: 100000,   // od tej kwoty liczą się nagrody za misje i kaucja (v69: progu wygranej w lobby już nie ma)
  endSlowSec: 5,           // v66: przez tyle ostatnich sekund gra powoli zwalnia, a auta hamują (0 = bez zwalniania)
  policeStartSec: 45,      // v92: tyle sekund od początku gry (każdej połowy) policja nie może wyjechać z komendy (0 = bez blokady)
  halfBreakSec: 12,        // v47: przerwa między połowami w trybie „Zamiana stron”
  tickRate: 20,
  snapshotRate: 15,        // snapshotów na sekundę wysyłanych graczom (klient interpoluje między nimi)

  // --- Ekonomia ---
  startMoney: { police: 0, thieves: 0 },
  policeSalary: 2500,           // stały dodatek dla każdego policjanta...
  policeSalaryIntervalSec: 120, // ...co tyle sekund
  // Gotówka złodzieja "przy sobie" przepada przy zatrzymaniu lub eliminacji; policjant dostaje część:
  arrestCashShare: 0.6,         // skucie i cela: 60% niezabezpieczonej gotówki złodzieja
  killCashShare: 0.3,           // eliminacja (dobicie powalonego / wykrwawienie): 30%
  arrestBaseReward: 0,          // dodatkowa stała nagroda za zatrzymanie (domyślnie brak)
  // v20b: złodziej złapany PODCZAS NAPADU (trwa napad na sklep albo niesie łup od jubilera, jeszcze niewpłacony):
  // policjant dostaje taki % tego, co złodziej dostałby za udany napad (zamiast zwykłego % z tej części gotówki)
  heistArrestShare: 1.0,        // skucie: 100%
  heistKillShare: 0.5,          // zastrzelenie (dobicie / wykrwawienie): 50%
  heistCatchWindowSec: 120,     // napad przerwany powaleniem/taserem liczy się jeszcze przez tyle sekund
  // v20b: hitbox postaci (kapsuła) – promień w metrach; większy = łatwiej trafić
  hitBoxR: 0.95,
  hitBoxCrouchR: 0.8,
  safeRadius: 6,                // jak blisko sejfu w kryjówce trzeba stać, żeby wpłacić / wypłacić
  npcRadius: 5,                 // jak blisko NPC (kwatermistrz, paser) trzeba stać
  allowMoneyTransfer: false,    // przekazywanie pieniędzy w drużynie (domyślnie wyłączone)

  // --- Napady ---
  heistDurationSec: 20,
  heistAlertAfterSec: 5,
  heistCooldownSec: 180,
  lootPawn: [6000, 9000],
  lootShop: [1500, 2500],
  lootFuel: [3500, 5000],       // Orlen
  lootStore: [4500, 6500],      // Rotex (v29: już nie cel napadu – zostaje dla starych ustawień)
  lockpickFactor: 0.7,          // wytrych: napad trwa 70% czasu

  // --- Ekipy z laptopa złodziei (v74) ---
  squadMax: 5,
  squadLoot: [1, 1, 1.15, 1.25, 1.4, 1.5], // łup z napadu × tyle przy 1, 2, 3, 4 i 5 osobach
  squadRadius: 120,             // koło wokół szefa podczas napadu (m)
  squadMissionRadius: 250,      // …i podczas misji (v77)
  squadReturnSec: 15,           // tyle sekund na powrót do koła
  squadGatherSec: 60,           // …a tyle na pierwszy dojazd, gdy zlecenie rusza albo ktoś dołącza z daleka
  squadInviteSec: 60,           // tak długo ważne jest zaproszenie
  squadPlanSec: 600,            // zaplanowane, ale niezaczęte zlecenie wraca po tym czasie do puli

  // --- Walka / zdrowie ---
  playerHp: 100,
  hitZones: { head: 3, torso: 1, limb: 0.5 }, // v67 (głowa ×3 od v78): mnożnik obrażeń broni palnej zależnie od miejsca trafienia (limb = ręce i nogi)
  viewLagMax: 0.5,        // v67: o tyle sekund najwyżej serwer cofa pieszego do miejsca, w którym widział go strzelający
  thiefDownedSec: 25,     // tyle czasu powalony złodziej czeka na skucie; potem wraca do bazy
  policeDownedSec: 10,    // powalony policjant odradza się w bazie po tym czasie
  cuffHpThreshold: 40,    // kajdanki działają na powalonego LUB osłabionego (HP <= 40) złodzieja
  cuffRange: 3,
  glassDamage: 0.5,       // v50: pocisk, który dopiero zbija szybę auta, zabiera siedzącemu tylko tyle obrażeń; przez zbitą – pełne
  taserStunSec: 3.5,      // tyle sekund trafiony taserem nie może się ruszać ani strzelać

  // --- Kaucja ---
  bailOfThreshold: 0.3,   // v9: kaucja = 30% progu łupu potrzebnego do wygranej (0 = stary sposób niżej)
  bailShare: 0.5,         // (stary sposób) 50% kwoty ukradzionej w tej rundzie
  bailMin: 1000,          // minimalna kaucja (żeby złodziej bez łupu nie wychodził za darmo)
  // --- Więzienie ---
  jailUnlimited: true,    // v9: skuty siedzi bez limitu – wychodzi tylko po odbiciu albo kaucji (false = odsiadka niżej)
  jailBaseSec: 120,       // odsiadka: 2 min...
  jailPerThousandSec: 10, // ...+10 s za każde $1000 przejętej gotówki
  jailMaxSec: 300,        // max 5 min
  breakoutSec: 12,        // tyle trzeba stać przy drzwiach aresztu, żeby odbić kolegów
  breakoutRadius: 4,

  // --- Misja: robota dla Ślusarza (v11 przewóz busem + v19 łódź, samolot, lądowanie na wieżowcu) ---
  missionRewardShare: 0.30,     // v19: nagroda za lądowanie na dachu wieżowca = 30% celu (v80: było 35%) złodziei (lootThreshold) + paralotnia
                                //   v24: jako GOTÓWKA załogi samolotu (dzielona po równo), nie do sejfu – nie liczy się do celu
  missionStopReward: 15000,     // v24: policjant, który udaremnił misję złodziei (Ślusarz / Artur), dostaje tyle gotówki
  missionStopWindowSec: 120,    // v24: …jeśli w tym czasie przed porażką misji uderzył jej pojazd albo powalił złodzieja z misji
  windowOutSec: 2.5,            // v27: tyle sekund po strzale pasażer zostaje wychylony przez okno (widać go i można go trafić)
  planeAutoParkMargin: 12,      // v30: samolot nad Wieżą Zachodnią (dach + tyle m wokół) sam parkuje na dachu
  planeCrashShare: 0,           // v19: odszkodowanie za rozbicie samolotu (część celu; 0 = brak – rozbicie kończy misję bez nagrody)
  missionSeaAbandonSec: 240,    // v19: łódź / samolot bez kierowcy i bez złodzieja w pobliżu (250 m) dłużej niż tyle = zlecenie przepada
  // v67: każda misja (Ślusarz, Artur, Łysy, Rotex, Kombajn) wraca po tylu sekundach
  missionCooldownSec: 900,      // po sukcesie: 15 min
  missionFailSec: 420,          // po porażce: 7 min
  missionAlertShare: 0.3,       // po tej części trasy policja dostaje zgłoszenie i widzi trasę
  missionRouteTolerance: 35,    // bus musi jechać w tej odległości (m) od trasy, żeby postęp rósł
  missionMinRouteShare: 0.9,    // tyle trasy trzeba przejechać, żeby oddać bus
  missionAbandonSec: 180,       // bus bez kierowcy dłużej niż tyle = zlecenie przepada
  // v15: misja „Artur do wulkanu” (Święcany → Bieździadka → wulkan w Tatrach)
  volcanoRewardShare: 0.25,     // v24: 25% celu złodziei do sejfu (było $25 000)
  volcanoDiscount: 0.2,         // −20% na wszystkie zakupy złodziei do końca rundy
  volcanoAbandonSec: 240,       // wywrotka bez kierowcy (a Artur nie w drodze) dłużej niż tyle = porażka
  volcanoGroundSec: 150,        // Artur leżący na ziemi tyle sekund wraca do szopy
  tipSec: 3,                    // pełne podniesienie paki
  // v17: misja „Na kopaninach” (willa Łysego → plakaty w 5 miastach → powrót do Łysego)
  lysyRewardShare: 0.2,         // v24: 20% celu złodziei do sejfu (było $25 000)
  lysyHangSec: 10,              // wieszanie jednego plakatu
  lysyTearSec: 4,               // policjant zrywa plakat
  // v29: misja „Dostawa z Rotexu” (T. Fnęg → 10 palet z piwnicy → przez Święcany do Simona kicked w Gamracie)
  rotexRewardShare: 0.2,        // 20% celu złodziei do sejfu przy aucie bez rys (× % wytrzymałości dostawczaka)
  rotexSilentBonus: 0.5,        // +50%, gdy ochroniarz nikogo nie zauważył (bez alarmu)
  rotexAbandonSec: 150,         // dostawczak bez kierowcy i bez złodzieja w pobliżu dłużej niż tyle = porażka
  // v37: po zatrzymaniu u Simona wokół dostawczaka pojawia się kółko: złodzieje rozpakowują palety (i wygrywają), policja może je przejąć
  rotexUnpackSec: 4,            // [E] przy tylnych drzwiach: tyle trwa rozpakowanie jednej palety (kilku złodziei może naraz)
  rotexCircleR: 8,              // promień kółka (m)
  rotexCaptureSec: 15,          // policjant pieszo w kółku tyle sekund bez przerwy = złodzieje przegrywają
  rotexCaptureReward: 15000,    // dla policji za przejęcie (po równo dla policjantów w kółku)
  rotexDetectSec: 0.9,          // tyle trzeba stać w świetle latarki (z bliska krócej), żeby ochroniarz podniósł alarm
  // v44: misja „Skok na domek” (Kombajn w Szerzynach → losowy domek → lombard); wartości rzeczy i hałas: shared/kombajn.js
  kombajnLockSec: 25,           // obudzony domownik: tyle sekund drzwi domku są zablokowane
  kombajnAbandonSec: 240,       // tyle sekund bez złodzieja przy domku i pick-upie = zlecenie przepada
  kombajnReturnSec: 90,         // tyle sekund po sprzedaży można jeszcze jeździć pick-upem
  // v20: napad na jubilera w Wieży Wschodniej (Jasło): 24 gabloty na 1. i 2. piętrze, lasery na 3. i 4., lotnia na dachu
  jewelerCrateValue: 1000,      // tyle warta jest zawartość jednej gabloty w lombardzie
  jewelerCrateHits: 3,          // uderzeń łomem na gablotę
  jewelerLaserDamage: 10,       // trafienie laserem: −HP i powrót na początek piętra
  jewelerLaserGrace: 0.1,       // v22: lasery sprawdzane w chwili sprzed tylu sekund (opóźnienie sieci)
  jewelerRestockSec: 600,       // po tylu sekundach od pierwszej rozbitej gabloty jubiler ma znów pełny towar
  fallDeathHeight: 10,          // v20: upadek z większej wysokości (m) zabija (skok z wieżowca bez lotni)
  randomThiefBase: true,        // v11: złodzieje startują w losowej kryjówce

  // --- Fotoradary ---
  cameraSpeedLimitKmh: 80,
  cameraRadius: 18,
  cameraCooldownSec: 15,

  // --- Pościg / helikopter ---
  chaseRadius: 70,

  // --- Obława (v69, od v77 tylko tryb 2) --- każdy złodziej ma swój pasek 0–5; poziom = zaczęty odcinek paska (0 = czysty, 4,2 = poziom 5)
  heatFillPerSec: 0.4,      // przestępstwo nie wskakuje na pasek od razu – tyle poziomu na sekundę dolewa się do paska
  heatDecaySec: 40,         // poza pościgiem jeden poziom schodzi w tyle sekund (z 5 do 0: 200 s)
  heatCalmSec: 8,           // tyle sekund po ostatnim przestępstwie pasek jeszcze stoi
  heat: {                   // ile poziomów dodaje…
    shop: [0.6, 0.4],       // mały napad: [alarm, udana ucieczka z łupem]
    big: [0.9, 0.6],        // lombard i stacja paliw
    jewelerAlarm: 1, jewelerCase: 0.2, // jubiler: pierwsza gablota i każda rozbita
    missionAlert: 1,        // policja dostaje zgłoszenie o misji (dla tych, którzy ją robią)
    missionDone: 1,         // misja udana
    poster: 0.4,            // jeden powieszony plakat
    copHurt: 0.5,           // zranienie policjanta (za 100 HP, proporcjonalnie)
    copKill: 1.5,           // powalenie policjanta
    rivalKill: 0.75,        // powalenie złodzieja z innej ekipy
    pedHit: 0.3,            // potrącenie przechodnia, powalenie go łomem (v70)
    carTheft: 0.4,          // kradzież auta NPC (carjack.js)
    pedKill: 0.6,           // v70: zastrzelenie przechodnia
    breakout: 1,            // odbicie kolegi z aresztu (dostaje też uwolniony)
  },
  // Policja NPC: units – ile patroli ściga jednego złodzieja, giveUp – po ilu s bez kontaktu odpuszcza, sight / far – mnożnik wzroku
  // i zasięgu pościgu, spread – rozrzut strzałów, pause – przerwy między strzałami, search – co ile s centrala śle patrol tam, gdzie jest
  heatPolice: [null,
    { units: 1, giveUp: 8, sight: 0.7, far: 0.6, spread: 1.5, pause: 1.7 },
    { units: 2, giveUp: 12, sight: 0.85, far: 0.8, spread: 1.2, pause: 1.3 },
    { units: 3, giveUp: 15, sight: 1, far: 1, spread: 1, pause: 1 },
    { units: 4, giveUp: 20, sight: 1.15, far: 1.3, spread: 0.9, pause: 0.85, search: 25 },
    { units: 6, giveUp: 30, sight: 1.3, far: 1.6, spread: 0.8, pause: 0.7, search: 8 }],
  spotlightRadius: 28,
  spotlightMinAltitude: 8,

  // --- Pogoda (v36) ---
  rainEverySec: 600,      // co tyle sekund rundy zaczyna padać deszcz (0 = nigdy)
  rainDurationSec: 120,   // tyle trwa; śliskość dróg: WET w shared/weather.js

  // --- Pojazdy ---
  vehicleRespawnCooldownSec: 20,
  bulletVehicleDamage: 0.3, // v9: pojazd dostaje 30% obrażeń broni (było 80%) – auta dużo odporniejsze na strzały
  baseEntryChaseRadius: 120, // v9: policja wjeżdża do kryjówki, gdy ściga złodzieja w tej kryjówce lub w tym promieniu od niej
  baseEntryGraceSec: 6,      // v9: tyle sekund można zostać w obcej bazie po końcu pościgu, potem wyrzuca za bramę
  maxRamDamage: 60,
  crashMinImpact: 4,      // od tej prędkości uderzenia (m/s, ok. 15 km/h) auto zaczyna się niszczyć
  crashDamage: 0.19,      // obrażenia = crashDamage × (uderzenie − 3,5)² / masa^0,3 (motocykl ×0,6)
  explosionRadius: 7,     // wybuch pojazdu rani pieszych i uszkadza auta w tym promieniu
  explosionDamage: 45,

  roadsideRepairSec: 120, // v42: po tylu sekundach przewrócony znak / sygnalizator wraca na miejsce

  // --- NPC (wspólni dla wszystkich graczy) ---
  npcPedestrians: 70,
  npcCars: 60,            // auta NPC na całej wyspie (ulice miast + szosy)

  // --- Lobby ---
  codeLength: 5,
  maxPlayers: 16,
  reconnectGraceSec: 60,
  // v48: tryb „Złodzieje kontra złodzieje”
  crewDownedSec: 10,        // powalony wraca do swojej bazy po tylu sekundach (nikt go nie skuwa)
  crewMissionReopenSec: 30, // Artur i Rotex wracają dla pozostałych ekip po tylu sekundach (ekipa, która zrobiła misję, czeka missionCooldownSec)
  // v82: wojna gangów (plakaty Łysego w trybie z ekipami, server/systems/turf.js)
  turfPay: 500,             // tyle dostaje każdy z ekipy za jeden plakat (w mniejszej ekipie proporcjonalnie więcej)…
  turfPaySec: 120,          // …co tyle sekund od powieszenia
  turfShieldSec: 60,        // świeżego plakatu nie da się zakleić przez tyle sekund
  turfBonus: 20000,         // za 5 miast naraz: do podziału na ekipę, raz na rundę (i traktor dla każdego)
  npcPoliceUnits: { 2: 4, 3: 6 }, // radiowozy NPC (po 2 policjantów) zależnie od liczby ekip
  npcPoliceRespawnSec: 45,  // nowy patrol wyjeżdża z komendy tyle sekund po stracie poprzedniego
  npcPoliceSight: 110,      // z tylu metrów patrol zauważa ściganego złodzieja
  npcPoliceChaseMax: 380,   // dalej patrol gubi trop
  npcPoliceSpread: 0.05,    // rozrzut strzałów (rad), większy, gdy cel ucieka
  forfeitGraceSec: 30,  // s – tyle czeka runda na powrót rozłączonej drużyny (np. odświeżenie strony), zanim jest walkower
};

// v47: tryby gry do wyboru w lobby. ready: false = miejsce na przyszły tryb – widać go, ale nie da się go wybrać.
export const MODES = [
  { id: 'halves', no: 1, name: 'Zamiana stron', ready: true, desc: 'Dwie połowy, w przerwie drużyny zamieniają się rolami. Wygrywa ta, która jako złodzieje zarobiła więcej (sejf + zakupy).' },
  { id: 'crews', no: 2, name: 'Złodzieje kontra złodzieje', ready: true, desc: 'Dwie albo trzy ekipy złodziei, każda z własną bazą i sejfem. Policją steruje komputer. Wygrywa ekipa, która zbierze najwięcej.' },
];
export const DEFAULT_MODE = 'halves'; // v69: tryb klasyczny (jedna runda z progiem łupu) usunięty

// v48: ekipy z trybu „Złodzieje kontra złodzieje”. base – numer kryjówki w map.thiefBases, model – postać (client/js/assets.js).
// W grze na 2 ekipy działają dwie pierwsze (baza po lewej i po prawej u góry), trzecia baza jest zamknięta.
export const CREWS = [
  { id: 'kaptury', name: 'Kaptury', color: '#4fc26b', pale: '#85b48c', base: 1, model: 'thieves', where: 'baza po lewej' },
  { id: 'skory', name: 'Skóry', color: '#f0a236', pale: '#d3ad83', base: 0, model: 'skory', where: 'baza po prawej u góry' },
  { id: 'dresy', name: 'Dresy', color: '#b57bff', pale: '#ad89e1', base: 2, model: 'dresy', where: 'baza po prawej na dole' },
];

export const TEAMS = { POLICE: 'police', THIEVES: 'thieves' };

export function teamLabel(team) {
  return team === TEAMS.POLICE ? 'POLICJA' : team === TEAMS.THIEVES ? 'ZŁODZIEJE' : 'BRAK';
}

// v67: czas oczekiwania po ludzku: „45 s”, „7 min”, „14 min 33 s”
export function fmtWait(sec) {
  const s = Math.max(0, Math.ceil(sec)), m = Math.floor(s / 60);
  return !m ? `${s} s` : s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}
