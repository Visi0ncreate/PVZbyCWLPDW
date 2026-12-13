# PVZ – plan architektury

## Technologia
- **Serwer**: Node.js (ESM) + `ws`. Jeden proces serwuje pliki statyczne (HTTP) i WebSocket na tym samym porcie.
- **Klient**: HTML + CSS + Three.js (moduły ES, bez bundlera; `three` serwowany z `node_modules`).
- **Wspólny kod** (`shared/`): konfiguracja, dane pojazdów i broni, generator mapy (deterministyczny, z ziarna), fizyka ruchu, geometria. Ten sam plik działa w Node i w przeglądarce, więc mapa i fizyka są identyczne po obu stronach.

## Model sieciowy (serwer autorytatywny)
| Co | Kto liczy |
|---|---|
| Pieniądze, zakupy, garaż, amunicja | serwer |
| Napady (start, 20 s, przerwanie, nagroda, cooldown) | serwer |
| Trafienia i obrażenia (raycast hitscan po stronie serwera) | serwer |
| Powalenie, aresztowanie, kaucja, areszt | serwer |
| Fotoradary, reflektor helikoptera, pościg | serwer |
| Zegar rundy i koniec gry | serwer |
| Ruch postaci/pojazdu | klient przewiduje lokalnie, serwer **waliduje** (limit prędkości wg statystyk pojazdu, granice mapy, blokada ruchu w areszcie/powaleniu) i koryguje |

Ruch jest „client-side prediction + server validation”, a nie pełna symulacja fizyki na serwerze. To świadomy kompromis: daje płynne sterowanie bez interpolacji wejść i wystarcza przeciw teleportom i speedhackom. Wszystko, co dotyczy ekonomii i wyniku, liczy wyłącznie serwer.

Tick serwera: 20 Hz. Snapshot stanu do klientów: 20 Hz. Klient interpoluje cudze pozycje.

## Struktura plików
```
server/index.js        HTTP (statyczne pliki) + WebSocket, routing wiadomości
server/lobby.js        lobby, kody, przypisywanie drużyn, host, reconnect
server/game.js         pętla gry; składa systemy poniżej
server/systems/*.js    economy, heists, combat, vehicles, cameras, arrests
shared/config.js       wszystkie parametry (liczba miasteczek, próg łupu, czasy…)
shared/vehicles.js     26 pojazdów (statystyki, cena, miejsca)
shared/weapons.js      10 broni (statystyki, cena)
shared/map.js          generator mapy: miasteczka, drogi, bazy, fotoradary, kolizje
shared/physics.js      ruch pieszy, auto/motocykl, helikopter
client/index.html      ekrany: menu, lobby, gra, podsumowanie
client/js/*.js         render (Three.js), modele low-poly, ikony, HUD, sklepy, minimapa, sieć, audio
tests/*.test.js        testy node:test (mapa, ekonomia, napady, walka, kaucja, koniec gry, lobby przez WebSocket)
```
