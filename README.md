# PVZ – Policja vs Złodzieje

Multiplayerowa gra low-poly w przeglądarce: **Three.js + Node.js + WebSocket + HTML**.
Dwie drużyny: złodzieje okradają lombardy i sklepy w miasteczkach, policja ich ściga, zatrzymuje i zamyka w areszcie. Runda trwa do 30 minut.

**Wersja 2:** postacie i pojazdy z Blendera (szkielet + animacje), teren z górami i wzgórzami (jedno miasto stoi na górce), większe miasta z dzielnicami i zwartą zabudową, farmy, lasy, drzewa z liści, tekstury budynków i dróg, NPC (przechodnie i ruch uliczny), lepsza fizyka jazdy (poślizg, zawieszenie, nachylenie terenu), nowy HUD, taser i kajdanki w wyposażeniu policji, przestawiona ekonomia.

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

41 testów (`node:test`): generator mapy dla 5–8 miasteczek i kilku ziaren, dane pojazdów i broni, napady (20 s, alarm po 5 s, cooldown, przerwanie), walka (powalenie, zatrzymanie strzałem i kajdankami, taser paraliżuje i pozwala skuć), kaucja, koniec gry (wszyscy w areszcie, limit czasu z progiem łupu, walkower), fotoradary, walidacja ruchu (anty-teleport), sklepy, pensja policji, przelewy, reflektor helikoptera, oraz test integracyjny lobby przez prawdziwy WebSocket (kody, przypisywanie, walidacja startu, reconnect, powrót do lobby).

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
| 1–6 | wybór broni (policja: 1 Glock, 2 taser) |
| R | przeładowanie |
| E | akcja: napad, kajdanki (każdy policjant ma je od startu), sklep z bronią, sklep z pojazdami, garaż |
| F | wsiądź / wysiądź |
| H | syrena (policja) |
| B | kaucja i przelewy (złodzieje) |
| M | duża mapa |
| Tab | tabela graczy |
| Esc | zamknij sklep / uwolnij kursor |

### Zasady w skrócie
* **Napad:** złodziej z łomem w ręku staje w żółtym kole przed lombardem/sklepem i wciska E. Musi wytrwać **dokładnie 20 s** w strefie (pasek postępu). Wyjście ze strefy, schowanie łomu, wejście do pojazdu, powalenie albo zatrzymanie = koniec bez nagrody. Po **5 s** policja dostaje alarm (komunikat, znacznik na minimapie, słup światła nad miejscem). Udany obiekt ma **3 min** cooldownu. Lombard: $6 000–9 000, sklep: $1 500–2 500.
* **Łup przy sobie vs kryjówka:** zdobyta gotówka jest „przy sobie”. Po powrocie do bazy złodziei trafia do kryjówki i jest bezpieczna. Gotówkę przy sobie policja przejmuje przy zatrzymaniu, więc nagroda policjanta zależy od tego, ile złodziej niósł.
* **Taser (policja, darmowy, klawisz 2):** zasięg 12 m, 1 strzał i 2,5 s ładowania. Trafiony złodziej jest **sparaliżowany przez 3,5 s**: nie chodzi, nie strzela, przerywa napad. Taser nie zabija (5 obrażeń).
* **Zatrzymanie:** złodziej z 0 HP jest **powalony** przez 25 s. Policjant zatrzymuje go, trafiając go ponownie (dowolną bronią) albo **kajdankami [E]**, które każdy policjant ma od startu. Kajdanki działają na złodzieja powalonego, sparaliżowanego taserem albo osłabionego (HP ≤ 40). Po 25 s bez skucia powalony złodziej wraca do kryjówki.
* **Areszt i kaucja:** zatrzymany siedzi w celi w siedzibie policji. Kaucja = 50% kwoty ukradzionej w tej rundzie (minimum $1 000), płaci on sam (z kryjówki) albo kolega [B]. Po wpłacie wraca do bazy złodziei.
* **Fotoradary (5):** złodziej-kierowca szybciej niż 80 km/h przy radarze → policja od razu dostaje komunikat: numer radaru, pojazd, prędkość, kierunek (np. „północny wschód → Portowo”). Każdy radar ma 15 s cooldownu, pojazdy policji są ignorowane.
* **Koniec gry:** policja wygrywa od razu, gdy **wszyscy** (połączeni) złodzieje są jednocześnie w areszcie. Po 30 min wygrywają złodzieje, jeśli łączny łup ≥ próg (domyślnie $100 000), w przeciwnym razie policja. Gdy cała drużyna opuści grę – walkower.
* **Ekonomia policji:** start $0, pensja $2 500 co 2 min dla każdego policjanta, nagroda za zatrzymanie $500 + 50% gotówki złodzieja.
* **NPC:** przechodnie na chodnikach i cywilne auta na szosach są tylko ozdobą po stronie przeglądarki: serwer o nich nie wie, nie dają pieniędzy ani kar. Przechodnie uciekają po strzałach i przewracają się potrąceni, auta hamują przed graczami.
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
  js/world.js             teren (siatka 4 m), drogi, chodniki, budynki z teksturami, drzewa, pola, płoty, bazy
  js/textures.js          tekstury rysowane w przeglądarce (fasady, dachy, asfalt, liście, kora, uprawy)
  js/assets.js            wczytywanie modeli .glb i przygotowanie animacji
  js/models.js            postacie (szkielet + animacje), pojazdy z .glb, bronie; zapasowe modele z brył
  js/npc.js               przechodnie i ruch uliczny (kosmetyczne, tylko w przeglądarce)
  models/*.glb            modele wygenerowane w Blenderze
tools/blender/            skrypty Blendera: human.py (postać + 8 animacji), vehicles.py (8 aut, 6 motocykli, helikopter)
tests/                    testy node:test
```

**Serwer jest autorytatywny** dla pieniędzy, zakupów, napadów, trafień i obrażeń, zatrzymań, kaucji, fotoradarów i końca gry. Klient wysyła tylko intencje („strzelam w tym kierunku”, „kup X”, „zacznij napad”), a serwer sprawdza warunki (odległość od sklepu, środki, łom w ręku, szybkostrzelność, amunicja, zasięg, przeszkody).

---

## 4. Co odbiega od specyfikacji (napisane wprost)

| Temat | Stan | Dlaczego / alternatywa |
|---|---|---|
| Ruch postaci i pojazdów | Klient przewiduje ruch, **serwer go waliduje** (limit prędkości wg statystyk pojazdu, granice mapy, blokada ruchu w areszcie i po powaleniu) i odrzuca podejrzane skoki. | Pełna symulacja fizyki na serwerze z rekonsyliacją wejść to duży osobny moduł. Obecne rozwiązanie zatrzymuje teleporty i speedhacki, ale nie wykryje np. jazdy „przez” budynek. Wszystko, co dotyczy pieniędzy i wyniku, liczy serwer. Fizykę można przenieść na serwer później, bo `shared/physics.js` już działa w Node. |
| Blender | Wtyczka Blendera nie była dostępna jako narzędzie w mojej sesji, więc użyłem Blendera 5.3 jako modułu Pythona (`bpy`, bez okna). Modele powstają ze skryptów w `tools/blender/` i są zapisane jako `client/models/*.glb`. | Możesz je wygenerować ponownie: `blender -b -P tools/blender/human.py` oraz `blender -b -P tools/blender/vehicles.py` (albo `python` z pakietem `bpy`). Modele można też otworzyć i poprawić w Blenderze, a potem wyeksportować jako .glb pod tą samą nazwą. |
| Modele 3D | Postać ludzka ze szkieletem (≈1 500 trójkątów), 8 nadwozi aut, 6 motocykli i helikopter z .glb. 26 pojazdów gry korzysta z tych nadwozi (kolor lakieru, pasy i koguty zależą od drużyny). Bronie są nadal z brył. | Jeśli pliki .glb się nie wczytają, gra użyje starych modeli z brył (gra dalej działa). |
| Animacje | Szkieletowe z Blendera: bezczynność, chód, bieg, celowanie, przeładowanie, cios, siedzenie (motocykl), machanie (NPC). Nogi i ręce są animowane osobno, więc postać celuje w biegu. | Powalenie to obrócenie modelu (bez osobnej animacji upadku). |
| NPC | Przechodnie i ruch uliczny działają tylko w przeglądarce każdego gracza (każdy widzi trochę inny tłum). | Synchronizacja NPC przez serwer wymagałaby dużo ruchu sieciowego, a nie wpływa na wynik gry. |
| Dźwięk | Syntezowany w WebAudio (strzały, syrena, silnik, alarmy). | Brak plików audio, zero pobierania. |
| „Outlaw Chopper – dużo miejsca na łup” | Odwzorowane jako 2 miejsca i bardzo wysoka wytrzymałość jak na motor. | Gra nie ma limitu pojemności łupu, więc „pojemność” przełożyłem na przeżywalność. |
| Kaucja bez łupu | Minimalna kaucja $1 000 (`bailMin`). | Inaczej złodziej, który nic nie ukradł, wychodziłby za $0 od razu. Ustaw `bailMin: 0`, aby wyłączyć. |
| Uzbrojenie helikoptera | Sky Sentinel nie ma broni. Pasażerowie (nie piloci) mogą strzelać z własnej broni z każdego pojazdu. | Kierowca/pilot nie strzela. |
| Wydajność | Geometria scalona per materiał (budynki, drogi, części aut), drzewa jako instancje, teren w kawałkach z odrzucaniem poza kamerą, NPC animowani tylko blisko kamery, plamy cienia zamiast prawdziwych cieni. Około 100–260 wywołań rysowania. | Teren ma ok. 600 tys. trójkątów (siatka 4 m), więc v2 potrzebuje zwykłej karty graficznej, choćby zintegrowanej. Na komputerze bez GPU gra będzie klatkować. |

---

## 5. Balans (punkt wyjścia do strojenia w `shared/`)

* **Pojazdy:** najdroższe nie są najlepsze we wszystkim. Przykłady: Interceptor GT (najszybszy radiowóz) ma tylko 2 miejsca i 220 HP, a SUV Enforcer (wolniejszy) ma 360 HP i masę 2.0 do taranowania. Muscle Bandit jest bardzo szybki, ale ma najsłabsze prowadzenie. Enduro Guard i Dirt Ghost prawie nie zwalniają poza drogą (auta tracą ~45% prędkości). Highway Hawk jest szybki na prostych, ale słabo skręca w mieście.
* **Ceny v2:** pojazdy są droższe (motocykle $3 500–45 000, auta $15 000–65 000, helikoptery $85 000–90 000; najtańsze auto drużyny dalej darmowe), sklepy dają mniej ($1 500–2 500), lombardy $6 000–9 000. Glock i taser są darmowe, pałka $600, strzelba $7 500, karabinek $16 000, snajperka $28 000; u złodziei rewolwer $1 200, obrzyn $6 500, PM $9 000, karabin $22 000.
* **Bronie:** Glock (darmowy) potrzebuje 6 trafień do powalenia. Strzelba/obrzyn powalają 1–2 strzałami z bliska. Snajperka: 2 trafienia, 250 m, ale 1,6 s między strzałami. Łom zadaje 8 obrażeń (13 ciosów), żeby nie zastępował broni.
* **Ekonomia:** 6 miasteczek ≈ 6 lombardów + ~12 sklepów. Jeden „obieg” wszystkich obiektów to ok. $100 000, ale cooldown 3 min, dystanse i alarmy sprawiają, że próg $100 000 w 30 min wymaga zgranej ekipy. Policja: $2 000 co 2 min (≈ $30 000 przez rundę) + nagrody za zatrzymania.

Wszystkie liczby są w `shared/config.js`, `shared/vehicles.js`, `shared/weapons.js`.

---

## 6. Aktualizacja gry na GitHub i Render (krok po kroku)

Render sam buduje grę od nowa po każdej zmianie w repozytorium na GitHubie. Wystarczy wgrać nowe pliki.

**Sposób A – przez stronę GitHuba (bez instalowania czegokolwiek):**
1. Rozpakuj `pvz.zip` na komputerze.
2. Wejdź na stronę swojego repozytorium na GitHubie i kliknij **Add file → Upload files**.
3. Otwórz rozpakowany folder `pvz` i **przeciągnij całą jego zawartość** (foldery `client`, `server`, `shared`, `tests`, `tools`, `docs` oraz pliki `package.json`, `package-lock.json`, `README.md`, `.gitignore`) na stronę GitHuba. Nie wgrywaj folderu `node_modules`.
4. Na dole wpisz opis, np. „PVZ v2”, zostaw **Commit directly to the main branch** i kliknij **Commit changes**.
5. Wejdź na render.com → swój serwis. Po 1–3 minutach pojawi się nowy „Deploy” ze statusem **Live**. Odśwież grę w przeglądarce (Ctrl+F5).

**Sposób B – przez git (jeśli masz go zainstalowanego):**
```bash
git pull
# skopiuj nowe pliki do folderu repozytorium, potem:
git add -A
git commit -m "PVZ v2"
git push
```

Darmowy plan Render usypia serwer po ~15 min bez ruchu; pierwsze wejście potem trwa ok. 30–60 s.
