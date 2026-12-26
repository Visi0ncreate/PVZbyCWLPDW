// v74: ekipy z laptopa złodziei – co można zaplanować i gdzie to jest. Zlecenie to krótki napis: klucz misji
// (jak g.mission, g.volcano…), 'jeweler' albo 't12' = napad na map.targets[12].
export const MISSIONS = [
  { id: 'mission', name: 'Robota dla Rybaka', who: 'Rybak', where: 'port rybacki', desc: 'Bus do latarni, potem łódź i samolot na dach wieżowca.', at: (m) => m.mission?.npc },
  { id: 'volcano', name: 'Artur do wulkanu', who: 'Właściciel wywrotki', where: 'Zielone Pola', desc: 'Zabierz Artura z farmy i wrzuć go do krateru.', at: (m) => m.volcanoMission?.owner },
  { id: 'lysy', name: 'W Cichej Kniei', who: 'Łysy', where: 'Cicha Knieja', desc: 'Pięć plakatów na billboardach w pięciu miastach.', at: (m) => m.lysy?.npc },
  { id: 'rotex', name: 'Dostawa z Cichego Sklepu', who: 'Właściciel sklepu', where: 'Cichy Sklep', desc: 'Dziesięć palet z piwnicy pod nosem ochroniarza.', at: (m) => m.rotex?.fneg },
  { id: 'kombajn', name: 'Skok na domek', who: 'Włamywacz', where: 'Ciche Wzgórza', desc: 'Po cichu wynieś rzeczy z domu i sprzedaj je w lombardzie.', at: (m) => m.kombajn?.npc },
];
const BY_ID = Object.fromEntries(MISSIONS.map((q) => [q.id, q]));
export const isMission = (job) => !!BY_ID[job];
export const targetOf = (map, job) => (/^t\d+$/.test(job) ? map.targets[+job.slice(1)] : undefined);
export const jobOk = (map, job) => typeof job === 'string' && (Object.hasOwn(BY_ID, job) ? !!BY_ID[job].at(map) : job === 'jeweler' ? !!map.jeweler : !!targetOf(map, job));
export const jobName = (map, job) => (BY_ID[job]?.name || (job === 'jeweler' ? 'Jubiler' : targetOf(map, job)?.name) || '?');
export const jobSpot = (map, job) => (BY_ID[job] ? BY_ID[job].at(map) : job === 'jeweler' ? map.jeweler : targetOf(map, job)) || null;
// Promień koła wokół szefa: w misji większy niż przy napadzie (v77). cfg – CONFIG albo setup u klienta.
export const circleR = (cfg, job) => (isMission(job) ? cfg.squadMissionRadius : cfg.squadRadius);
// Ile razy większy jest łup z napadu, gdy robi go n osób.
export const lootMul = (table, n) => table[Math.max(1, Math.min(table.length - 1, n))] || 1;
