// Wszystkie parametry gry w jednym miejscu. Serwer może nadpisać część z nich
// zmiennymi środowiskowymi (patrz server/index.js) lub ustawieniami lobby.
export const CONFIG = {
  // --- Mapa ---
  townCount: 6,            // 5..8
  mapSeed: 1337,           // ziarno generatora (ta sama mapa u wszystkich)
  mapHalfSize: 1100,       // mapa ma 2200 x 2200 m
  maxSpeedCameras: 5,

  // --- Runda ---
  roundDurationSec: 30 * 60,
  lootThreshold: 100000,   // łup drużyny złodziei potrzebny do wygranej po czasie
  tickRate: 20,

  // --- Ekonomia ---
  startMoney: { police: 0, thieves: 0 },
  policeSalary: 2500,           // stały dodatek dla każdego policjanta...
  policeSalaryIntervalSec: 120, // ...co tyle sekund
  arrestBaseReward: 500,        // nagroda za zatrzymanie + część gotówki złodzieja
  arrestCashShare: 0.5,         // policjant dostaje 50% gotówki, którą złodziej miał przy sobie
  allowMoneyTransfer: false,    // przekazywanie pieniędzy w drużynie (domyślnie wyłączone)

  // --- Napady ---
  heistDurationSec: 20,
  heistAlertAfterSec: 5,
  heistCooldownSec: 180,
  heistRadius: 7,
  lootPawn: [6000, 9000],
  lootShop: [1500, 2500],

  // --- Walka / zdrowie ---
  playerHp: 100,
  thiefDownedSec: 25,     // tyle czasu powalony złodziej czeka na skucie; potem wraca do bazy
  policeDownedSec: 10,    // powalony policjant odradza się w bazie po tym czasie
  cuffHpThreshold: 40,    // kajdanki działają na powalonego LUB osłabionego (HP <= 40) złodzieja
  cuffRange: 3,
  taserStunSec: 3.5,      // tyle sekund trafiony taserem nie może się ruszać ani strzelać

  // --- Kaucja ---
  bailShare: 0.5,         // 50% kwoty ukradzionej w tej rundzie
  bailMin: 1000,          // minimalna kaucja (żeby złodziej bez łupu nie wychodził za darmo)
  jailAutoReleaseSec: 0,  // 0 = brak automatycznego zwolnienia (zgodnie ze specyfikacją)

  // --- Fotoradary ---
  cameraSpeedLimitKmh: 80,
  cameraRadius: 18,
  cameraCooldownSec: 15,

  // --- Pościg / helikopter ---
  chaseRadius: 70,
  spotlightRadius: 28,
  spotlightMinAltitude: 8,

  // --- Pojazdy ---
  vehicleRespawnCooldownSec: 20,
  maxRamDamage: 60,

  // --- Lobby ---
  codeLength: 5,
  maxPlayers: 16,
  reconnectGraceSec: 60,
};

export const TEAMS = { POLICE: 'police', THIEVES: 'thieves' };

export function teamLabel(team) {
  return team === TEAMS.POLICE ? 'POLICJA' : team === TEAMS.THIEVES ? 'ZŁODZIEJE' : 'BRAK';
}
