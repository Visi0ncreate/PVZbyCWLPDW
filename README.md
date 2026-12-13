# PVZ – Policja vs Złodzieje

Multiplayerowa gra low-poly w przeglądarce: **Three.js + Node.js + WebSocket + HTML**.
Dwie drużyny: złodzieje okradają lombardy i sklepy w miasteczkach, policja ich ściga, zatrzymuje i zamyka w areszcie. Runda trwa do 30 minut.

---

## 1. Uruchomienie

Wymagania: **Node.js 18 lub nowszy** (testowane na Node 22). Nic więcej – bez bundlera, bez bazy danych.

```bash
cd pvz
npm install        # pobiera tylko: ws (WebSocket) i three (silnik 3D)
npm start          # serwer: http://localhost:3000
```

* Otwórz `http://localhost:3000` w przeglądarce (Chrome, Edge, Firefox).
* **Gra w sieci lokalnej:** pozostali gracze wpisują `http://<IP-twojego-komputera>:3000` (np. `http://192.168.1.20:3000`). Jeśli nie łączy, odblokuj port 3000 w zaporze systemu.
* **Gra przez internet:** postaw serwer na dowolnym VPS / hostingu z Node.js (np. Render, Railway, Fly.io) albo wystaw lokalny port tunelem (`ngrok http 3000`, `cloudflared tunnel`). Klient sam użyje `wss://`, gdy strona działa po HTTPS.
* Inny port: `PORT=8080 npm start` (Windows PowerShell: `$env:PORT=8080; npm start`).

### Testy

```bash
npm test
```

40 testów (`node:test`): generator mapy dla 5–8 miasteczek i kilku ziaren, dane pojazdów i broni, napady (20 s, alarm po 5 s, cooldown, przerwanie), walka (powalenie, zatrzymanie strzałem i kajdankami), kaucja, koniec gry (wszyscy w areszcie, limit czasu z progiem łupu, walkower), fotoradary, walidacja ruchu (anty-teleport), sklepy, pensja policji, przelewy, reflektor helikoptera, oraz test integracyjny lobby przez prawdziwy WebSocket (kody, przypisywanie, walidacja startu, reconnect, powrót do lobby).

---

## 2. Jak grać

1. Host wpisuje pseudonim → **Utwórz lobby** → dostaje 5-znakowy kod (przycisk „Kopiuj kod” kopiuje link `/?code=XXXXX`).
2. Pozostali wpisują kod → **Dołącz**.
3. Host przypisuje każdego do 🚓 POLICJI lub 💰 ZŁODZIEI (może zmieniać przed startem), ustawia liczbę miasteczek (5–8), próg łupu, czas rundy, ziarno mapy, przelewy. **Start** jest aktywny, gdy w każdej drużynie jest ≥1 gracz i nikt nie jest nieprzypisany.
4. Po rundzie: ekran podsumowania, host klika **Powrót do lobby** (drużyny zostają).

| Klawisz | Akcja |
|---|---|
| WASD | ruch / jazda |
| Mysz | rozglądanie; LPM – strzał / cios (kliknij w grę, by przechwycić kursor) |
| Shift | sprint (pieszo) · wznoszenie (helikopter) |
| Spacja | hamulec ręczny · wznoszenie (helikopter) |
| Ctrl / C | opadanie (helikopter) |
| Q / E | boczny ruch (tylko pilot helikoptera) |
| 1–5 | wybór broni |
| R | przeładowanie |
| E | akcja: napad, kajdanki, sklep z bronią, sklep z pojazdami, garaż |
| F | wsiądź / wysiądź |
| H | syrena (policja) |
| B | kaucja i przelewy (złodzieje) |
| M | duża mapa |
| Tab | tabela graczy |
| Esc | zamknij sklep / uwolnij kursor |

### Zasady w skrócie
* **Napad:** złodziej z łomem w ręku staje w żółtym kole przed lombardem/sklepem i wciska E. Musi wytrwać **dokładnie 20 s** w strefie (pasek postępu). Wyjście ze strefy, schowanie łomu, wejście do pojazdu, powalenie albo zatrzymanie = koniec bez nagrody. Po **5 s** policja dostaje alarm (komunikat, znacznik na minimapie, słup światła nad miejscem). Udany obiekt ma **3 min** cooldownu. Lombard: $8 000–12 000, sklep: $3 000–5 000.
* **Łup przy sobie vs kryjówka:** zdobyta gotówka jest „przy sobie”. Po powrocie do bazy złodziei trafia do kryjówki i jest bezpieczna. Gotówkę przy sobie policja przejmuje przy zatrzymaniu, więc nagroda policjanta zależy od tego, ile złodziej niósł.
* **Zatrzymanie:** złodziej z 0 HP jest **powalony** przez 25 s. Policjant zatrzymuje go, trafiając go ponownie (dowolną bronią) albo kajdankami [E] (kajdanki działają też na osłabionego złodzieja z HP ≤ 40). Po 25 s bez skucia złodziej wraca do kryjówki.
* **Areszt i kaucja:** zatrzymany siedzi w celi w siedzibie policji. Kaucja = 50% kwoty ukradzionej w tej rundzie (minimum $1 000), płaci on sam (z kryjówki) albo kolega [B]. Po wpłacie wraca do bazy złodziei.
* **Fotoradary (5):** złodziej-kierowca szybciej niż 80 km/h przy radarze → policja od razu dostaje komunikat: numer radaru, pojazd, prędkość, kierunek (np. „północny wschód → Portowo”). Każdy radar ma 15 s cooldownu, pojazdy policji są ignorowane.
* **Koniec gry:** policja wygrywa od razu, gdy **wszyscy** (połączeni) złodzieje są jednocześnie w areszcie. Po 30 min wygrywają złodzieje, jeśli łączny łup ≥ próg (domyślnie $100 000), w przeciwnym razie policja. Gdy cała drużyna opuści grę – walkower.
* **Ekonomia policji:** start $0, pensja $2 000 co 2 min dla każdego policjanta, nagroda za zatrzymanie $500 + 50% gotówki złodzieja.
* **Pojazdy:** każda drużyna ma darmowe najtańsze auto w garażu. Kupione pojazdy trafiają do garażu i wyjmuje się je w strefie „GARAŻ” (helikopter pojawia się na lądowisku). Jeden aktywny pojazd na gracza; zniszczony pojazd można wyjąć ponownie po 20 s.
* **Helikopter policji (Sky Sentinel):** reflektor podświetla złodziei pod nim (żółty krąg i znacznik na minimapie całej policji). Brak uzbrojenia.

---

## 3. Architektura

Szczegóły: [`docs/ARCHITEKTURA.md`](docs/ARCHITEKTURA.md).

```
server/index.js           HTTP (pliki) + WebSocket /ws, limit wiadomości
server/lobby.js           lobby, kody, host, drużyny, start, reconnect (token), powrót do lobby
server/game.js            pętla rundy 20 Hz, snapshoty, walidacja ruchu, koniec gry, podsumowanie
server/systems/
  vehicles.js             garaż, wsiadanie, uszkodzenia, taranowanie
  combat.js               hitscan na serwerze, obrażenia, przeładowanie, powalenie
  economy.js              sklepy, amunicja, pensja, kryjówka, przelewy
  heists.js               napady i alarmy
  cameras.js              fotoradary
  arrests.js              kajdanki, areszt, kaucja, reflektor helikoptera
shared/                   wspólne dla serwera i przeglądarki
  config.js               WSZYSTKIE parametry (czasy, nagrody, progi, liczba miasteczek…)
  vehicles.js, weapons.js dane i statystyki 26 pojazdów i 10 broni
  map.js                  deterministyczny generator mapy + kolizje
  physics.js              ruch pieszy, auta/motocykle, helikopter
client/                   index.html, style.css, js/ (render, modele, ikony, HUD, sklepy, sieć, dźwięk)
tests/                    testy node:test
```

**Serwer jest autorytatywny** dla pieniędzy, zakupów, napadów, trafień i obrażeń, zatrzymań, kaucji, fotoradarów i końca gry. Klient wysyła tylko intencje („strzelam w tym kierunku”, „kup X”, „zacznij napad”), a serwer sprawdza warunki (odległość od sklepu, środki, łom w ręku, szybkostrzelność, amunicja, zasięg, przeszkody).

---

## 4. Co odbiega od specyfikacji (napisane wprost)

| Temat | Stan | Dlaczego / alternatywa |
|---|---|---|
| Ruch postaci i pojazdów | Klient przewiduje ruch, **serwer go waliduje** (limit prędkości wg statystyk pojazdu, granice mapy, blokada ruchu w areszcie i po powaleniu) i odrzuca podejrzane skoki. | Pełna symulacja fizyki na serwerze z rekonsyliacją wejść to duży osobny moduł. Obecne rozwiązanie zatrzymuje teleporty i speedhacki, ale nie wykryje np. jazdy „przez” budynek. Wszystko, co dotyczy pieniędzy i wyniku, liczy serwer. Fizykę można przenieść na serwer później, bo `shared/physics.js` już działa w Node. |
| Modele 3D | Proceduralne modele low-poly (z brył) dla wszystkich 26 pojazdów, 10 broni, postaci, budynków. Ikony sklepu renderowane z tych samych modeli. | Brak zewnętrznych plików .glb – lekkie i spójne stylistycznie. Własne modele można podmienić w `client/js/models.js` (np. `GLTFLoader` z Three.js). |
| Animacje | Strzał (odrzut ręki/broni, błysk wylotowy, smuga pocisku), przeładowanie (opuszczenie i obrót broni, ruch drugiej ręki), zamach bronią białą, chód, powalenie, koguty, wirniki. | Animacje proceduralne, bez szkieletów. |
| Dźwięk | Syntezowany w WebAudio (strzały, syrena, silnik, alarmy). | Brak plików audio, zero pobierania. |
| „Outlaw Chopper – dużo miejsca na łup” | Odwzorowane jako 2 miejsca i bardzo wysoka wytrzymałość jak na motor. | Gra nie ma limitu pojemności łupu, więc „pojemność” przełożyłem na przeżywalność. |
| Kaucja bez łupu | Minimalna kaucja $1 000 (`bailMin`). | Inaczej złodziej, który nic nie ukradł, wychodziłby za $0 od razu. Ustaw `bailMin: 0`, aby wyłączyć. |
| Uzbrojenie helikoptera | Sky Sentinel nie ma broni. Pasażerowie (nie piloci) mogą strzelać z własnej broni z każdego pojazdu. | Kierowca/pilot nie strzela. |
| Wydajność | Instancjonowane budynki i drzewa, scalone drogi, brak cieni, mgła, materiały Lambert, pixel ratio ≤ 1,5. | Na programowym renderowaniu (bez GPU) ~20 FPS, na zwykłej zintegrowanej grafice znacznie więcej. |

---

## 5. Balans (punkt wyjścia do strojenia w `shared/`)

* **Pojazdy:** najdroższe nie są najlepsze we wszystkim. Przykłady: Interceptor GT (najszybszy radiowóz) ma tylko 2 miejsca i 220 HP, a SUV Enforcer (wolniejszy) ma 360 HP i masę 2.0 do taranowania. Muscle Bandit jest bardzo szybki, ale ma najsłabsze prowadzenie. Enduro Guard i Dirt Ghost prawie nie zwalniają poza drogą (auta tracą ~45% prędkości). Highway Hawk jest szybki na prostych, ale słabo skręca w mieście.
* **Bronie:** Glock (darmowy) potrzebuje 6 trafień do powalenia. Strzelba/obrzyn powalają 1–2 strzałami z bliska. Snajperka: 2 trafienia, 250 m, ale 1,6 s między strzałami. Łom zadaje 8 obrażeń (13 ciosów), żeby nie zastępował broni.
* **Ekonomia:** 6 miasteczek ≈ 6 lombardów + ~12 sklepów. Jeden „obieg” wszystkich obiektów to ok. $100 000, ale cooldown 3 min, dystanse i alarmy sprawiają, że próg $100 000 w 30 min wymaga zgranej ekipy. Policja: $2 000 co 2 min (≈ $30 000 przez rundę) + nagrody za zatrzymania.

Wszystkie liczby są w `shared/config.js`, `shared/vehicles.js`, `shared/weapons.js`.
