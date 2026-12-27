# Crowbarons

Multiplayerowa gra w przeglądarce: **Three.js + Node.js + WebSocket + HTML**.
Dwie drużyny: złodzieje okradają lombardy i sklepy w miasteczkach, policja ich ściga, zatrzymuje i zamyka w areszcie. Runda trwa domyślnie 30 minut, a host może ustawić w lobby od 1 do 120.

**Wersja 2:** postacie i pojazdy z Blendera (szkielet + animacje), teren z górami i wzgórzami (jedno miasto stoi na górce), większe miasta z dzielnicami i zwartą zabudową, farmy, lasy, drzewa z liści, tekstury budynków i dróg, NPC (przechodnie i ruch uliczny), lepsza fizyka jazdy (poślizg, zawieszenie, nachylenie terenu), nowy HUD, taser i kajdanki w wyposażeniu policji, przestawiona ekonomia.

**Wersja 3:** jedna **stała mapa wyspy** odwzorowana z dostarczonego rysunku (bez losowania i bez ziarna – każdy gracz ma tę samą mapę), czytelna minimapa, NPC w bazach (kwatermistrz policji i paser w kominiarce w każdej z 3 kryjówek), **wspólny sejf złodziei**, nagrody 30% / 60%, **więzienie z odsiadką**, odbijanie kolegów, kaucja z gotówki lub z sejfu, **ekwipunek [TAB]** z paskiem 1–5, wyrzucanie i podnoszenie przedmiotów.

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

Testy `node:test` (v3: 33): stała mapa (determinizm, wszystkie lokacje z rysunku, spójna sieć dróg, cele napadów poza ścianami i wodą, 3 kryjówki z sejfem i NPC), dane pojazdów i broni, napady (20 s, alarm po 5 s, cooldown, przerwanie, Orlen i Rotex, wytrych), walka (powalenie, eliminacja 30%, wykrwawienie 30% bez podwójnej nagrody, zatrzymanie 60%, kajdanki wymagane, taser), więzienie (odsiadka, wyjście do kryjówki, odbijanie 12 s), kaucja (gotówka i sejf), sejf drużyny (wpłata/wypłata w różnych kryjówkach, brak podwójnych wpłat), NPC (darmowy przydział tylko raz, zakupy u pasera), ekwipunek (pasek, przesuwanie, układ, wyrzucanie, wyścig dwóch graczy o przedmiot, znikanie po 5 min), apteczka, koniec gry (wszyscy w areszcie, limit czasu z progiem łupu, walkower), fotoradary, walidacja ruchu (anty-teleport), sklepy, pensja policji, przelewy, reflektor helikoptera, oraz test integracyjny lobby przez prawdziwy WebSocket (kody, przypisywanie, walidacja startu, reconnect, powrót do lobby).

---

## 2. Jak grać

1. Host wpisuje pseudonim → **Utwórz lobby** → **Publiczne** (widać je na liście gier) albo **Prywatne** → dostaje 5-znakowy kod (przycisk „Kopiuj kod” kopiuje link `/?code=XXXXX`).
2. Pozostali klikają **Dołącz do gry** i wybierają publiczne lobby z listy albo wpisują kod → **Dołącz**.
3. Host przypisuje każdego do 🚓 POLICJI lub 💰 ZŁODZIEI (może zmieniać przed startem), ustawia tryb gry, czas rundy i przelewy. Mapa jest zawsze ta sama. **Start** jest aktywny, gdy w każdej drużynie jest ≥1 gracz i nikt nie jest nieprzypisany.
4. Po rundzie: ekran podsumowania, host klika **Powrót do lobby** (drużyny zostają).

Klawisze domyślne – każdy gracz może je zmienić w **Ustawienia → Klawisze** (także na przyciski myszy).

| Klawisz | Akcja |
|---|---|
| WASD | ruch / jazda |
| Mysz | rozglądanie; LPM – strzał / cios; PPM – celowanie z przybliżeniem (kliknij w grę, by przechwycić kursor) |
| Shift | sprint i szybkie pływanie (zużywają staminę) · wznoszenie (helikopter) |
| Spacja | skok (pieszo; z kucania – wstawanie) · hamulec ręczny – poślizg / drift (auto, motor) · wznoszenie (helikopter) |
| C | kucanie (pieszo, przełącznik) · opadanie (helikopter, też Ctrl) |
| Q | przewrót w stronę, w którą idziesz (pieszo; zużywa staminę) |
| Q / E | boczny ruch (tylko pilot helikoptera) |
| 1–5 | pasek szybkiego dostępu (pusty slot = schowana broń) |
| Tab | ekwipunek: 20 miejsc, przeciąganie/zamiana, wyrzucanie na ziemię |
| F8 | jakość grafiki: wysoka / średnia / niska |
| R | przeładowanie |
| E | wsiądź / wysiądź z pojazdu · **wejdź do bazy / wyjdź z bazy** (przy drzwiach) · akcja: napad, kajdanki, rozmowa z NPC (kwatermistrz / magazynier, rusznikarz, sprzedawca aut), sejf drużyny, podnieś przedmiot, odbij kolegów z aresztu, garaż |
| F | wsiądź / wysiądź (stary klawisz, nadal działa) |
| H | syrena (policja) |
| G | klakson |
| X | laptop złodzieja: misje, napady, ekipa i zaproszenia · tablet policji: zgłoszenia, poszukiwani, wezwanie wsparcia |
| V / Z | czat głosowy: drużyna / wszyscy w pobliżu (przytrzymaj) |
| B | taniec (pieszo, przełącznik) |
| N | kaucja (gotówką lub z sejfu) i przelewy (złodzieje) |
| M | duża mapa (kółko przybliża, przeciąganie lub strzałki przesuwają, klik wyznacza trasę, prawy klik ją usuwa) |
| + / − | zasięg minimapy |
| P | tabela graczy (przytrzymaj) |
| Esc | zamknij otwarte okno i wróć do gry; w grze – menu gry |

### Zasady w skrócie
* **Mapa:** wyspa z rysunku – Skołyszyn, Jasło i Gamrat (trzy duże miasta), Szerzyny (na wzgórzu) i Święcany, komenda policji, 3 kryjówki złodziei, Orlen, Rotex, Bieździadka, Krosno, Kopaniny, góry Tatry, latarnia morska na wysepce, dwie rzeki z mostami i sieć dróg. Głęboka woda zatrzymuje pieszych i pojazdy.
* **Napad:** złodziej z łomem w ręku staje w żółtym kole przed lombardem / sklepem / Orlen / Rotex i wciska E. Musi wytrwać **20 s** w strefie (z **wytrychem** w ekwipunku 14 s). Wyjście ze strefy, schowanie łomu, wejście do pojazdu, powalenie albo zatrzymanie = koniec bez nagrody. Po **5 s** policja dostaje alarm. Cooldown obiektu **3 min**. Lombard $6 000–9 000, sklep $1 500–2 500, Orlen $3 500–5 000, Rotex $4 500–6 500.
* **Gotówka przy sobie vs sejf drużyny:** łup trafia do prywatnej gotówki złodzieja i jest **niezabezpieczony**. W każdej z 3 kryjówek stoi **sejf** [E] – wpłata przenosi pieniądze na **jedno wspólne konto drużyny**, gdzie są bezpieczne. Z sejfu można też wypłacić gotówkę (np. na zakupy w sklepach). O wygranej po czasie decydują zarobione pieniądze: sejf + zakupy (v50).
* **Eliminacja (30%):** złodziej powalony i **dobity bronią palną** przez policję albo taki, który się wykrwawi (25 s), traci całą gotówkę przy sobie; policjant, który go powalił/dobił, dostaje **30%**. Złodziej odradza się w najbliższej kryjówce.
* **Zatrzymanie (60%):** policjant z **kajdankami** w ekwipunku skuwa [E] złodzieja powalonego, sparaliżowanego taserem albo osłabionego (HP ≤ 40). Złodziej traci gotówkę przy sobie, policjant dostaje **60%**. Gotówka jest rozliczana dokładnie raz na „życie” złodzieja, więc nie da się dostać podwójnej nagrody.
* **Więzienie (v9):** zatrzymany trafia do celi w komendzie i siedzi **bez limitu czasu**. Wychodzi tylko przez **kaucję** (**30% progu łupu**, przy domyślnym progu $30 000) płaconą gotówką albo z sejfu – przez niego samego lub kolegę [B], albo przez **odbicie**: kolega stoi **12 s** przy drzwiach aresztu [E] (policja dostaje alarm); jeśli wytrwa, wszyscy więźniowie wychodzą przed drzwi i są w pościgu. (Stary tryb z odsiadką 2–5 min i kaucją 50% łupu można włączyć w `shared/config.js`: `jailUnlimited: false`, `bailOfThreshold: 0`.)
* **Wstęp do baz przeciwnika (v9):** policja może wejść do kryjówki złodziei tylko w **pościgu** (ścigany złodziej jest w tej kryjówce albo w promieniu 120 m). Złodziej może wejść do komendy tylko, gdy sam jest w pościgu albo ktoś z jego drużyny siedzi w areszcie. Granica zamkniętej bazy działa jak ściana; kto zostanie w środku po końcu pościgu, po 6 s ląduje za bramą.
* **NPC w bazach (v13):** **Kwatermistrz** w komendzie wydaje broń kupioną w sklepie z bronią (oraz Glock, taser, kajdanki, apteczkę z przydziału). **Magazynier** w kominiarce w każdej kryjówce wydaje broń złodziei. Broń i pojazdy kupuje się w miastach – zob. „Nowości v13”.
* **Ekwipunek [TAB]:** 20 miejsc, pierwszy rząd to pasek 1–5. Przeciąganie przenosi i zamienia przedmioty, układ jest zapamiętywany w przeglądarce (osobno dla każdej drużyny) i odtwarzany w kolejnej rundzie. Przedmiot upuszczony na pole „Wyrzuć” leży na ziemi (niebieski znacznik na mapie, 5 min), podnosi się go [E]; gdy kilku graczy sięga naraz, dostaje go pierwszy, reszta widzi komunikat. Pieniędzy nie da się wyrzucić.
* **Taser (policja, darmowy):** zasięg 12 m, 1 strzał i 2,5 s ładowania. Trafiony złodziej jest **sparaliżowany przez 3,5 s**. Taser nie zabija.
* **Fotoradary (5):** złodziej-kierowca szybciej niż 80 km/h przy radarze → policja od razu dostaje komunikat: okolica radaru, pojazd, prędkość, kierunek (np. „północny wschód → Portowo”). Każdy radar ma 15 s cooldownu, pojazdy policji są ignorowane.
* **Koniec gry:** policja wygrywa od razu, gdy **wszyscy** (połączeni) złodzieje są jednocześnie w areszcie. Gdy skończy się czas (domyślnie 30 min), wygrywają złodzieje, jeśli **sejf drużyny + zakupy** (v50) ≥ próg (domyślnie $100 000), w przeciwnym razie policja. Gdy cała drużyna opuści grę – walkower.
* **Ekonomia policji:** start $0, pensja $2 500 co 2 min dla każdego policjanta, 60% gotówki skutego złodzieja, 30% gotówki wyeliminowanego.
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
  economy.js              sklepy u NPC, darmowy przydział, amunicja, pensja, sejf drużyny, przelewy
  inventory.js            ekwipunek 20 miejsc, pasek 1–5, układ, wyrzucanie/podnoszenie
  heists.js               napady i alarmy
  cameras.js              fotoradary
  cctv.js                 monitoring miejski: kto patrzy na którą kamerę i co mu dosłać
  arrests.js              kajdanki, rozliczenie 30%/60%, więzienie, odsiadka, odbijanie, kaucja, reflektor
shared/                   wspólne dla serwera i przeglądarki
  config.js               WSZYSTKIE parametry (czasy, nagrody, progi, liczba miasteczek…)
  vehicles.js, weapons.js dane i statystyki 26 pojazdów i 10 broni
  island.js               STAŁY układ wyspy przepisany z rysunku (współrzędne w pikselach obrazka)
  map.js                  budowa mapy z island.js (teren, drogi, mosty, miasta, bazy) + kolizje
  items.js                przedmioty ekwipunku, startowy sprzęt, asortyment NPC
  physics.js              ruch pieszy, auta/motocykle, helikopter
client/                   index.html, style.css, js/ (render, modele, ikony, HUD, sklepy, sieć, dźwięk)
  js/world.js             teren (siatka 4 m), drogi, chodniki, budynki z teksturami, drzewa, pola, płoty, bazy
  js/textures.js          tekstury rysowane w przeglądarce (fasady, dachy, asfalt, liście, kora, uprawy)
  js/assets.js            wczytywanie modeli .glb i przygotowanie animacji
  js/models.js            postacie (szkielet + animacje), pojazdy z .glb, bronie; zapasowe modele z brył
  js/npc.js               przechodnie i ruch uliczny (kosmetyczne, tylko w przeglądarce)
  js/inventory.js         okno ekwipunku [TAB], przeciąganie, zapamiętany układ
  models/*.glb            modele wygenerowane w Blenderze
tools/blender/            skrypty Blendera: human.py (postać + 8 animacji), vehicles.py (8 aut, 6 motocykli, helikopter)
tests/                    testy node:test
```

**Serwer jest autorytatywny** dla pieniędzy, zakupów, napadów, trafień i obrażeń, zatrzymań, kaucji, fotoradarów i końca gry. Klient wysyła tylko intencje („strzelam w tym kierunku”, „kup X”, „zacznij napad”), a serwer sprawdza warunki (odległość od sklepu, środki, łom w ręku, szybkostrzelność, amunicja, zasięg, przeszkody).

---

### Języki (polski i angielski)

Kod, serwer i dane są po polsku, a tekst zamienia się na angielski dopiero u gracza, więc w jednym lobby każdy może mieć inny język. Przy pierwszym uruchomieniu gra jest po angielsku, język zmienia się w Ustawieniach → Język.

- `client/js/en.js` – słownik `'polski tekst': 'English text'`; `{0}`, `{1}` to zmienne części, `{!0}` to część nietłumaczona (nick).
- `client/js/tr.js` – tłumaczenie tekstu i zapis liczb, `client/js/i18n.js` – wybór języka i podmiana tekstów na stronie i na szyldach.
- Nowy polski tekst w grze wymaga wpisu w `en.js`. Brakujące wpisy wypisuje `tests/jezyki.test.js`.
- `translate="no"` w HTML i `raw()` na płótnie chronią teksty graczy, `data-en="…"` podaje tłumaczenie tylko dla jednego miejsca.

### Grafika (v31 – nowa oprawa)
- **Wygląd świata:** `sky.js` (niebo, słońce, chmury, odbicia), `materials.js` + `textures.js` (cegła, tynk, dachówka, asfalt – wszystko
  rysowane w kodzie, bez plików z obrazkami), `buildings.js` (fasady, witryny, balkony, dachy), `street.js` (pasy, latarnie, ławki, przystanki,
  znaki), `nature.js` (drzewa z liśćmi, trawa). Rekwizyty uliczne nie mają kolizji, więc jazda i zasady gry się nie zmieniły.
- **Pojazdy:** `node tools/cars/cars.mjs` (auta) i `node tools/cars/others.mjs` (motocykle, helikopter, łódź, samolot) zapisują modele do
  `client/models/`. Wspólna karoseria i części: `tools/cars/body.mjs` i `lib.mjs` (v56). Autobusy: `node tools/cars/buses.mjs`.
  Getaway Sedan i Patrol Sedan (w kodzie `lancer`), Iskra (`fiesta`), Rusty Hatch (`astra`), Wicher (`wicher`) i Taran mają proporcje ze zdjęć Patryka, ale bez znaczków i nazw marek. Tablice rejestracyjne są zmyślone.
- **Broń:** `weapons.js`. **Cywile i NPC:** `people.js` (płeć, 6 strojów, fryzury, zarost, okulary, plecaki – losowane z numeru NPC),
  na dotychczasowym szkielecie i animacjach. **Policjant, złodziej i Artur** – od v41 nowe, realistyczne modele,
  zob. „Nowości v41”. Bez zmian została wywrotka.
- Oświetlenie: światło nieba (półsfera) + słońce widoczne na niebie (ok. 45°) z prawdziwymi cieniami
  w promieniu ~90 m wokół kamery (`game.js → initRender`). Na słabym komputerze cienie można wyłączyć,
  ustawiając tam `sun.castShadow = false`.

### Bloki, góry, wulkan i punkt widokowy (v46)

- **Bloki**: wyższe otynkowane domy i część wysokich ceglanych to bloki z wielkiej płyty z kolorowymi elewacjami, balustradami i klatkami schodowymi z luksferów. Za szybami widać pokoje w perspektywie, w części pali się światło. Ściany mają zacieki i plamy inne na każdym budynku.
- **Góry i wulkan** (`client/js/terrainMat.js`): skała z reliefem rzutowana z trzech stron, warstwy, śnieg na półkach, urwiska; na wulkanie jęzory zastygłej lawy, siarka przy krawędzi i żar w szczelinach krateru. Na Niskiej jakości bez reliefu.
- **Parking i punkt widokowy** (`shared/viewpoint.js`, `client/js/viewpoint.js`): 8 miejsc, taras z barierką, lunety, ławki, wiata i budka z oscypkami; dla wywrotki oznaczone stanowisko zrzutu z progiem. Zasady misji z Arturem bez zmian.

### Bazy, wnętrza i shadery (v5)
- **Bazy są mniejsze** i składają się z budynków, do których się wchodzi. Komenda policji to biurowiec
  z kwatermistrzem przy ladzie, biurkami, szafkami i **aresztem jako pokojem z kratami** w środku
  (zamiast dawnego wielkiego kojca). Kryjówki złodziei to ceglane budynki z paserem, sejfem drużyny,
  kanapą i skrzyniami. Obok stoją mały salon pojazdów, garaż, lądowisko i mur z bramą.
- **Każdy punkt napadu ma wnętrze**: drzwi, ladę, regały lub gabloty (lombard). Napad robi się w środku.
- Wnętrza mają sufity (v35), a kamera zatrzymuje się na nich tak jak na ścianach. Kamera nie
  przechodzi przez ściany (przybliża się do postaci).
- **Większa różnorodność budynków**: różne układy okien, gzymsy i pasy w kolorach akcentu, cofnięte
  najwyższe piętra, klimatyzatory, zbiorniki i anteny na dachach, dachy kopertowe, kominy, balkony, daszki nad drzwiami.
- **Lepsze shadery** (`client/js/postfx.js`): cieniowanie kontaktowe AO (miękkie cienie w kątach),
  korekcja barw z winietą i animowana, fasetkowa woda z efektem Fresnela.
- **Jakość grafiki**: w menu (Wysoka / Średnia / Niska) albo klawiszem **F8** w grze. Niska wyłącza
  cienie i efekty, dla słabszych komputerów.
- Ograniczenia: kule nadal liczą ściany budynków jako przeszkodę, ale wnętrza mają jedno piętro
  (wyższe piętra są tylko z zewnątrz).

### Fizyka aut, wspólni NPC i mapa (v6)
- **NPC są takie same u każdego gracza.** Przechodniów i cywilne auta liczy teraz serwer
  (`shared/npcsim.js`) i wysyła je w snapshotach (tylko te w pobliżu gracza). Przeglądarka tylko je rysuje.
- **Zderzenia z NPC:** auto nie zwalnia już przy mijaniu NPC. Potrącony przechodzień przewraca się i odlatuje,
  a auto jedzie dalej. Auta NPC i graczy odbijają się od siebie zgodnie z masą (cięższe pcha lżejsze),
  uderzenie z boku obraca auto. Rozbite auto NPC staje, dymi, a mocno rozbite wybucha.
- **Hamulec ręczny (Spacja):** blokuje tył, auto wpada w poślizg. Z gazem i kontrą poślizg można utrzymać (drift).
  Spod kół leci dym i zostają czarne ślady opon.
- **Uszkodzenia:** każde uderzenie w budynek lub auto niszczy pojazd zależnie od prędkości (kwadratowo, cięższe
  auta mniej). Przy 60% wytrzymałości z maski leci dym, przy 25% ogień. Przy 0 auto **wybucha**: kierowca
  i pasażerowie przeżywają z **1 HP**, piesi obok dostają obrażenia, zostaje płonący wrak.
- **E = wsiadanie i wysiadanie** (F nadal działa). **G = klakson.**
- **Drogi:** każda droga to jedna ciągła wstęga z zaokrąglonymi zakrętami, a skrzyżowania mają osobną łatę
  asfaltu, więc nie ma już szczelin ani migotania tekstur na łączeniach.
- **Nowy most:** droga z Orlen do Jasło przez Dopływ Klonowy.
- **Farma:** pola z roślinami (pszenica, kukurydza, rzepak, młode zboże), skoszone ściernisko z belami siana,
  kombajn, ciągnik z przyczepą i sterta kostek. **Na mapie:** latarnie przy drogach koło miast, linia energetyczna,
  billboardy, skały w górach i na wybrzeżu, łódki przy latarni morskiej, biwak w lesie z ogniskiem.
- **Motocykl:** kierowca siedzi na siodle (za bakiem), pasażer za nim.
- **Efekty:** wybuchy (błysk, kula ognia, dym, odłamki, fala, wstrząs kamery), iskry przy zderzeniach,
  dym i ogień z uszkodzonych aut, kurz spod kół poza drogą i pod helikopterem, kurz i iskry w miejscu trafienia
  pocisku, błysk z lufy. **Dźwięki:** wybuch, zderzenie, pisk opon, potrącenie, drzwi, klakson, silnik z biegami.

### Poprawki v7
- **Skołyszyn:** koniec Dopływu Klonowego wcinał się w miasto (12-metrowy rów, w który dało się „wejść w ziemię”).
  Rzeka kończy się teraz przed miastem, a wokół miast i baz teren tworzy łagodną skarpę zamiast pionowej ściany.
  Wysokość pod nogami liczona jest dokładnie tak, jak rysowana jest siatka terenu, więc na stromych zboczach postać się nie zapada.
- **Celowanie (PPM):** prawy przycisk myszy przybliża widok zza ramienia, zmniejsza rozrzut o 60% (strzelby 25%)
  i spowalnia ruch. Karabin snajperski ma lunetę. Mysz przy przybliżeniu jest proporcjonalnie wolniejsza.
- **Odczucia:** odrzut kamery przy strzale, czerwony błysk krawędzi ekranu i drgnięcie po trafieniu,
  pulsowanie przy niskim HP, szersze pole widzenia przy dużej prędkości, kroki, szum wiatru,
  kołyszące się na wietrze drzewa i zboże.

### Nowe postacie, skakanie i kucanie (v8)
- **Modele:** szkielet i animacje policjanta i złodzieja są od Patryka (`client/models/police.glb`, `thief.glb`); wygląd od v41 pochodzi z `tools/characters/real`.
  Źródło jest w `tools/characters/`: `characters.mjs` (modele), `animations.mjs` (animacje z modelami),
  `extra-animations.mjs` (animacje dorobione do gry) i `export.mjs`. Ponowny eksport: `cd tools/characters && node export.mjs`.
  Cywile (NPC) dalej używają starego modelu człowieka.
- **Animacje z pliku:** postój, chód, bieg, skok, kucanie, chód w kucki, ich wersje z bronią w rękach, salut policjanta
  (kwatermistrz salutuje, gdy podchodzisz).
- **Dorobione:** siedzenie na motocyklu (ręce na kierownicy), leżenie po powaleniu, przeładowanie, cios pałką/łomem,
  ręce skute za plecami w areszcie. Tułów pochyla się za celownikiem (celowanie w górę/dół).
- **Skok (Spacja):** ok. 1,1 m, 0,8 s w powietrzu; pozwala przeskoczyć niskie przeszkody. W powietrzu słabe sterowanie.
- **Kucanie (C):** wolniejszy, cichszy chód, kamera niżej, rozrzut ×0.8, mniejsza i niższa sylwetka dla strzałów przeciwnika.
  Sprint, wejście do pojazdu albo Spacja kończą kucanie. Serwer ogranicza wysokość skoku (anty-cheat).

### Poprawki v9
- **Postać się nie obraca w biegu:** tułów nie skręca się już w rytm kroków ani przy broni. Przy ruchu w bok nogi skręcają w stronę ruchu, a przy cofaniu kroki grają wstecz, tułów zawsze patrzy za celownikiem.
- **Auta odporniejsze na strzały:** pocisk zadaje pojazdowi 30% obrażeń broni (było 80%), `bulletVehicleDamage` w `shared/config.js`.
- **Menu główne:** w tle ujęcie miasta Gamrat z gry (`client/img/menu-bg.jpg`, powoli się przybliża), po bokach policjant i złodziej; to samo tło w lobby i na podsumowaniu.
- Areszt bez limitu, kaucja 30% progu i wstęp do baz – zob. „Zasady w skrócie”.

### Poprawki v10
- **Luneta snajperki:** nie pojawia się już przy kajdankach ani przy gołych rękach (bez broni nakładka lunety przełączała się co klatkę).
- **Nieruchomy tułów:** biodra, kręgosłup i klatka piersiowa nie kołyszą się ani nie skręcają w żadnej animacji. Ruszają się tylko nogi, ręce i głowa. Przy ruchu w bok skręcają same nogi. Tułów pochyla się za kamerą tylko podczas celowania (PPM).
- **Skrzyżowania:** każde skrzyżowanie ma własną łatę asfaltu z łukami między drogami (jak prawdziwe skrzyżowanie). Drogi są ucinane dokładnie na jej krawędzi, a wjazdy do baz łączą się z szosą jako skrzyżowania typu T. Nie ma już okrągłych plam, wcięć ani dziur na zboczach (`roadNetwork` w `client/js/world.js`).
- **Mosty:** jeden ciągły pomost na całe przejście, prowadzony po tej samej zaokrąglonej linii co asfalt. Ma bariery po obu stronach i filary w wodzie. Na zakręcie mostu nie ma szczeliny, a samochód nie spada z krawędzi. Usunięte zostały dwa „mosty” na płytkich zagłębieniach terenu.

### Nowości v11 – port rybacki i przemyt
- **Port rybacki** na plaży na zachód od Rotex, ze zjazdem z południowej obwodnicy. Jest tam niskie nabrzeże, drewniana kładka z poprzecznym pomostem (można po niej chodzić), kuter przy kładce, domek rybaka z czerwonym dachem i stary hangar z powybijanymi i krzywymi deskami. Są też skrzynie, beczki, sieć na stojaku i latarnie na słupach.
- **Misja „Przewóz tajnego towaru”** (od v19 to pierwszy etap misji „Robota dla Ślusarza”, patrz niżej; `server/systems/mission.js`):
  1. Złodziej rozmawia ze Ślusarzem (dawniej rybak) [E] i przyjmuje zlecenie w okienku.
  2. W hangarze pojawia się *Furgon przemytnika* (duża furgonetka, VMAX 90 km/h, wolno przyspiesza). Nie ma go w sklepie ani w garażu.
  3. Na minimapie i mapie [M] pojawia się trasa po istniejących drogach: na zachód obok Bazy #2, północną obwodnicą do latarni morskiej. Postęp rośnie tylko wtedy, gdy bus jedzie wzdłuż trasy (do 35 m od niej), więc skróty nie działają.
  4. Po 30% trasy policja dostaje jedno zgłoszenie i od tej chwili widzi trasę oraz bus.
  5. Bus trzeba zatrzymać na zielonym znaczniku przy latarni i oddać [E]. Bus znika, a dalej jest łódź i samolot (v19); nagrodę opisuje v74.
  6. Następne zlecenie można wziąć po 200 s, także po porażce. Porażka to zniszczony bus albo bus porzucony bez kierowcy na 3 min.
  - Parametry są w `shared/config.js` (`mission*`), trasa w `shared/island.js` (`MISSION_ROUTE`), układ portu w `shared/map.js` (`PORT`).
- **Losowa kryjówka startowa:** każdy złodziej zaczyna (i wraca po powaleniu) w losowej z 3 kryjówek. `randomThiefBase: false` przywraca stary podział po kolei.

### Nowości v12 – kluczyki i magazynki
- **Kluczyki** trafiają do ekwipunku przy zakupie auta i przy wyjęciu go z garażu. Nie da się ich wyrzucić.
- **[U]** zamyka i otwiera twój pojazd: ze środka albo z odległości do 40 m. Słychać wtedy piknięcie i nad autem pojawia się kłódka.
  - Do zamkniętego auta nikt nie wsiądzie, nawet właściciel, dopóki go nie otworzy. Z zamkniętego auta można wysiąść.
- **Cudze auta:** do otwartego auta innego gracza można wsiąść, także drugiej drużyny, czyli np. ukraść radiowóz.
  - Auto prowadzone przez złodzieja jest dla policji pojazdem złodziei: można do niego strzelać, a fotoradary je łapią.
  - Nie da się wsiąść do auta, w którym siedzi przeciwnik.
  - Do aut NPC i do busa z misji wsiąść się nie da (bus jest tylko dla złodziei).
- **Magazynki zamiast „amunicji do pełna”:** u NPC w bazie kupujesz 1 albo 5 magazynków naraz, bez limitu zapasu. Magazynek kosztuje 3% ceny broni (min. $50). Dokupione naboje nie przepadają.

### Nowości v13 – sklepy w miastach
- **Sklep z bronią w Szerzynach** (budynek w południowej części miasta, szyld „SKLEP Z BRONIĄ”, 🔫 na minimapie). Za ladą stoi rusznikarz [E]. Każda drużyna widzi tylko swoją broń. Są tu też apteczki, wytrych (złodzieje) i magazynki.
- **Salon pojazdów w Jaśle** (centrum miasta, szyld „SALON POJAZDÓW”, 🚗 na minimapie), z autem wystawowym na podeście. Sprzedawca [E] pokazuje tylko modele twojej drużyny: policja kupuje radiowozy i motocykle policyjne, złodzieje swoje auta. Cudzego modelu nie da się kupić.
- **Bazy:** w komendzie i w kryjówkach nie ma już sklepów. Zostały **garaż** i **NPC wydający broń** (kwatermistrz w komendzie, magazynier w kryjówce).
- **Broń zapisana na rundę:** kupiona broń nie trafia od razu do ręki. Odbierasz ją u NPC w swojej bazie, w dowolnej kryjówce. Jeśli ją zgubisz, wyrzucisz albo zginiesz, możesz ją odebrać ponownie (drugi raz z pełnym magazynkiem, zapas dokupujesz w magazynkach). Broń startowa (Glock, taser, łom) działa tak samo.
- **Pojazdy** kupione w salonie czekają w garażu bazy do końca rundy, jak wcześniej.
- Kod: `cityShops` w `shared/map.js` (wybór budynku najbliżej punktu z mapy), `GUN_SHOP_STOCK` w `shared/items.js`, `issueWeapon` w `server/systems/economy.js`.

### Nowości v14 – nowe nazwy, HUD, ekran wczytywania, ustawienia
- **Nowe nazwy miejsc:** Jasło (dawniej Oakridge City), Szerzyny (Sunrise City), Gamrat (Eastgate), Skołyszyn (Maplewood), Święcany (Riverview), Bieździadka (farma), Kopaniny (las), Tatry (góry), Park Jasło (bagna), Orlen (stacja paliw), Rotex (sklep wielobranżowy), Baza #1–#3 (kryjówki złodziei), Policja (komenda).
- **Nowy HUD:** font Rajdhani (`client/fonts/`), panele ze ściętymi rogami w kolorze drużyny, segmentowy pasek zdrowia (bije serce przy < 30 HP), naboje w magazynku jako kreski, podświetlony aktywny slot 1–5, ikony w powiadomieniach, LED-owy prędkościomierz.
- **Nowe przyciski** w całej grze (menu, lobby, sklepy, podsumowanie).
- **Ekran wczytywania:** rozmyte ujęcie wyspy, migające światła policyjne, pierścień z procentami, etap i zmieniające się porady.
- **Menu gry [Esc]:** Wróć do gry / Ustawienia / Sterowanie (gra toczy się dalej).
- **Ustawienia** (menu główne i Esc w grze, zapisywane w przeglądarce): głośność ogólna, muzyka, efekty, otoczenie (wiatr), szybkie wyciszenie; czułość myszy, odwrócona oś Y; jakość grafiki, pole widzenia; lista klawiszy.
- **Muzyka w tle** generowana na żywo (`client/js/music.js`, bez plików): spokojna w menu, w grze rytm, a w pościgu i podczas napadu mocniejsza perkusja.

### Nowości v15 – droga w Tatry, wulkan i misja „Artur do wulkanu”
- **Droga w Tatry** odchodzi od północnej obwodnicy i serpentynami wjeżdża na szczyt (ok. 1 km). Nachylenie najwyżej ok. 14,5%, bez mostów i schodków: teren wzdłuż drogi jest wyrównywany do jej profilu (`mountainCorridor` w `shared/map.js`, trasa `MOUNTAIN_ROAD` w `shared/island.js`).
- **Wulkan** na szczycie: krater z lawą (pulsuje i świeci), krąg skał na krawędzi, słup dymu widoczny z daleka, popiół i bazalt na zboczach. Na końcu drogi jest płaski parking przy kraterze.
- **Misja „Artur do wulkanu”** (`server/systems/volcano.js`, tylko złodzieje):
  1. W Święcanach przed garażem stoi **Właściciel wywrotki**. Rozmowa [E] i „Przyjmij zlecenie” otwiera wywrotkę w garażu (wcześniej jest zamknięta).
  2. Fioletowa linia GPS prowadzi do szopy w Bieździadce. Stoi tam **Artur** (model od Patryka, 2× większy od gracza). [E] bierze go do ekwipunku (nie da się go wyrzucić). W tej chwili **policja dostaje zgłoszenie** i widzi trasę do wulkanu.
  3. [E] przy tylnej klapie wywrotki kładzie Artura na pace. Potem jazda drogą w Tatry na parking przy kraterze.
  4. Wywrotka **tyłem do krateru** + **[Y]** (podnosi pakę, tylko na postoju) – Artur zsuwa się i wpada do lawy. Nagroda: **$25 000 dla szefa misji** (od v74) i **−20% na wszystkie zakupy złodziei** (broń, magazynki, pojazdy) do końca rundy.
  - Wywrot w złym miejscu albo przodem do krateru zrzuca Artura na ziemię za wywrotką. Gdy niosący zostanie powalony, skuty albo się rozłączy, Artur też spada na ziemię.
  - Policjant [E] przy leżącym Arturze (albo przy tylnej klapie stojącej wywrotki) odprowadza go do domu = misja nieudana. Porażka to też zniszczona albo porzucona (4 min) wywrotka. Po porażce właściciel da nową wywrotkę po 150 s.
  - Parametry: `volcano*` i `tipSec` w `shared/config.js`. Model wywrotki: `tools/wywrotka/truck.mjs` (eksport: `node tools/wywrotka/export.mjs` → `client/models/wywrotka.glb`). Model Artura: `client/models/artur.glb`.

### Nowości v16 – wydajność i Artur
- **Licznik wydajności [F3]** (`client/js/perf.js`, `PerfMeter`): FPS, czas klatki (średni i najgorszy), czas logiki i renderu, wywołania rysowania (draw calls), trójkąty, liczba geometrii i tekstur. Można go też włączyć w Ustawienia → Grafika.
- **Presety grafiki** Niska / Średnia / Wysoka + **Automatyczna** (domyślna): po starcie gra mierzy FPS przez kilka sekund i sama obniża jakość, gdy jest poniżej ~32 FPS (albo podnosi, gdy jest wyraźnie powyżej 58). Preset ustawia cienie (zasięg, rozdzielczość), zasięg widzenia i mgłę, odległość LOD drzew i pól, zasięg NPC, ilość cząsteczek i rozdzielczość (pixelRatio maks. 1,5). Osobne przełączniki: postprocessing (AO + korekcja kolorów), cząsteczki, licznik FPS. Wysoka wygląda tak samo jak przed v16.
- **Mapa**: duże scalone siatki i InstancedMesh (drzewa, pola) dzielone na kawałki mapy; miasta i bazy zostają w jednym kawałku. Kawałki poza zasięgiem są ukrywane, poza kamerą odcina je frustum culling (także przy renderze cieni). Drzewa: z bliska pełne korony (korona + pień w jednym wywołaniu), z daleka uproszczona siatka – granica liczona w shaderze dla każdego drzewa. Obiekty statyczne nie przeliczają macierzy co klatkę.
- **Efekty**: cząsteczki z puli (bez tworzenia obiektów w każdej klatce), smugi pocisków z puli, mniej cząsteczek na niższych presetach.
- **NPC i auta**: animacje dalekich postaci i aut aktualizowane rzadziej (co 2–8 klatek), bardzo dalekie ukryte i nieanimowane.
- **HUD**: DOM zmieniany tylko przy zmianie wartości, minimapa 20×/s, duża mapa 20×/s (w ruchu co klatkę).
- **Sieć**: snapshoty 15×/s (`snapshotRate` w `shared/config.js`), pola, które się nie zmieniły, nie są wysyłane ponownie (delta per gracz), auta dalej niż 700 m pomijane (poza własnymi i misyjnymi), dalekie auta NPC co drugi pakiet. Klient interpoluje ruch innych graczy i aut z buforem ~110 ms wg czasu serwera (`client/js/interp.js`).
- **Pomiar**: `node tools/perf/bench.cjs high|medium|low [wynik.json]` (Playwright, 5 stałych miejsc na mapie; `SHOTS=katalog` zapisuje zrzuty). W kontenerze bez GPU (SwiftShader) liczy się porównanie wywołań rysowania i trójkątów, a nie sam FPS.
- **Artur**: nowe imię postaci z misji wulkanu wszędzie, model `client/models/artur.glb` bez napisu na koszulce. Szopa w Bieździadce nie ma już podpisu – na mapie widać tam tylko „Bieździadka”.

**Pomiar przed → po** (te same 5 miejsc, 1280×720, Chromium z programowym GPU SwiftShader, więc FPS jest dużo niższy niż na prawdziwej karcie – liczy się różnica):

| Miejsce | Wysoka: FPS | Wysoka: draw calle | Wysoka: trójkąty | Średnia: FPS | Średnia: draw calle | Niska: FPS | Niska: draw calle |
|---|---|---|---|---|---|---|---|
| Komenda (start policji) | 1,5 → 1,5 | 1088 → 942 | 3,15 mln → 2,15 mln | 3,7 → 4,8 | 598 → 384 | 4 → 7,8 | 555 → 257 |
| Jasło – centrum | 1,6 → 1,7 | 650 → 631 | 2,15 mln → 1,47 mln | 4,4 → 4,9 | 351 → 294 | 5,4 → 7,1 | 268 → 172 |
| Gamrat – centrum | 1,6 → 1,8 | 225 → 205 | 1,84 mln → 0,82 mln | 4,3 → 5 | 115 → 101 | 5,5 → 7,5 | 76 → 65 |
| Bieździadka | 1,8 → 1,9 | 323 → 269 | 2,29 mln → 1,08 mln | 5,3 → 6,7 | 167 → 148 | 6,8 → 9,4 | 135 → 112 |
| Widok na wulkan | 1,8 → 2 | 199 → 148 | 1,78 mln → 0,68 mln | 6,2 → 7,6 | 102 → 77 | 8,1 → 10,8 | 68 → 54 |

### Nowości v18 – zamiana zabudowy i nazw miast

- **Jasło ↔ północne miasto:** zamieniły się blokami. Jasło (środek wyspy) ma teraz szklane wieżowce i biurowce (wysokość 18–46 m), a miasto na północy – ceglane kamienice (10–28 m). Układ ulic, sklepy i cele napadów zostały na swoich miejscach.
- **Szerzyny ↔ Skołyszyn:** zamiana nazw. Duże ceglane miasto na północy (ze sklepem z bronią) to teraz **Skołyszyn**, a drewniane miasteczko na wzgórzu to **Szerzyny**. Billboardy Łysego, podpowiedzi i mapa używają nowych nazw.

### Nowości v19 – Robota dla Ślusarza (łódź, samolot, wieżowce)

- **Ślusarz** zamiast rybaka w porcie. Misja nazywa się teraz „Robota dla Ślusarza” i ma 3 etapy (`server/systems/mission.js`):
  1. **Bus** – jak dotąd, trasą do latarni. Oddanie busa nie daje już pieniędzy, tylko otwiera etap 2.
  2. **Łódź** – przy pomoście pod latarnią stoi motorówka z kłódką. 3 uderzenia **łomem** ją otwierają. Płyniesz na północ i na zachód do **pasa startowego na morzu** (na brzegu osiada i boksuje; wysiąść można na pomoście, pasie albo przy brzegu).
  3. **Samolot** – na wschodnim końcu pasa stoi samolot z kłódką: 10 uderzeń łomem. Po otwarciu policja dostaje zgłoszenie. Lecisz na zachód, potem na południe nad Skołyszynem i parkiem, potem na wschód do Jasła.
- **Dwa najwyższe wieżowce w Jaśle** (zachodni skraj miasta): Wieża Zachodnia 128 m i Wieża Wschodnia 112 m, z lądowiskiem na dachu („🛬 LĄDUJ TUTAJ”).
- **Nagroda:** wyląduj i zatrzymaj się na dachu jednej z wież. Szef misji dostaje **35% celu złodziei** (`missionRewardShare`), a pilot i pasażer dostają **paralotnię**.
- **Rozbicie:** uderzenie w budynek, teren albo za twarde lądowanie (lub na wodzie) = samolot wybucha, złodziej ginie i odradza się w losowej kryjówce, misja kończy się bez nagrody. Odszkodowanie można włączyć w `shared/config.js`: `planeCrashShare` (domyślnie 0, np. 0.34 = 34% celu).
- **Paralotnia:** z paralotnią w ekwipunku zejście z krawędzi dachu = lot ślizgowy w dół. (Od v20 nie ma już schodów z dachu – patrz niżej.)
- **v19b – tylko wyższa wieża:** nagroda jest wyłącznie za lądowanie na **Wieży Zachodniej (128 m)**. Jest zaznaczona na minimapie i mapie [M] zielonym kółkiem z 🛬 (`map.mission.target`). Na niższej wieży gra podpowiada, żeby lecieć na wyższą. Lądowanie liczy się też wtedy, gdy pilot wysiądzie, zanim samolot całkiem stanie.
- **v30 – łatwiejszy finał:** wystarczy przelecieć nad Wieżą Zachodnią, a samolot sam parkuje na dachu (`planeAutoParkMargin` w `shared/config.js`). Przy pasie startowym jest miejsce do cumowania (zielony krąg ⚓): [E] cumuje łódź i stawia cię od razu na pasie obok samolotu.
- **Sterowanie samolotem:** W/S gaz, A/D skręt, Spacja/Shift w górę, Ctrl/C w dół. Poniżej ok. 70 km/h samolot przepada (ostrzeżenie na liczniku).

### Nowości v20 – Napad na jubilera w Wieży Wschodniej

- **Jubiler „Diament”** w **Wieży Wschodniej (112 m)** w Jaśle (`shared/jeweler.js`, `server/systems/jeweler.js`, `client/js/jeweler.js`). Wejście od ulicy (drzwi od południa), w środku parter + 4 piętra. Między piętrami chodzi się schodami w rogach [E].
- **1. i 2. piętro – salon:** po 12 gablot (diamenty, złoto, zegarki, pierścionki, perły, naszyjniki), razem 24. Rozbija się je **łomem, 3 uderzeniami**, a łup zbiera [E] i sprzedaje w lombardzie (zob. „Nowości v42”).
- **Alarm:** po rozbiciu pierwszej gabloty policja dostaje zgłoszenie z miejscem napadu, a jubiler świeci na czerwono na mapie.
- **3. i 4. piętro – tor przeszkód z laserami:** niskie (przeskocz Spacją), wysokie (kucnij C), migające (przeczekaj), ruchome i obrotowe (przejdź za nimi). Dotknięcie lasera = −15 HP i powrót na początek piętra. Od v66 dotyczy to także policji.
- **Dach:** z 4. piętra winda wjeżdża na dach. Złodziej dostaje tam **jednorazową lotnię** (przedmiot „Lotnia”, 1 na złodzieja do odnowienia towaru). Zejście z krawędzi dachu = lot; po wylądowaniu lotnia znika. Skrzynki i lotnie odnawiają się po 10 minutach (`jewelerRestockSec`).
- **Upadek z wieżowca = śmierć:** bez lotni albo paralotni zejście z krawędzi dachu wieży kończy się spadaniem i śmiercią (od wysokości `fallDeathHeight` = 10 m). Schody z dachu zostały usunięte – z wież uciekasz tylko w powietrzu (lub windą jubilera w dół).
- **Wyspa:** wejście do morza (głęboka woda poza rzekami) = śmierć. Złodziej traci wtedy gotówkę przy sobie i odradza się w kryjówce.
- **v20b – poprawki:** stan skrzynek i panel napadu już nie migają (klient gubił stan jubilera między snapshotami). Przełączane kurtyny laserowe świecą na połowie pasa i co 2 s zmieniają stronę, ruchome są węższe, a obrotowe wolniejsze, więc zawsze jest przejście. Lasery mają tolerancję na lag (`jewelerLaserGrace`). Hitbox postaci to większa kapsuła (`hitBoxR`, `hitBoxCrouchR`). Złodziej złapany **podczas napadu** (trwa napad na sklep, został przed chwilą powalony w trakcie napadu albo niesie niewpłacony łup od jubilera): za skucie policjant dostaje **100%** wartości napadu, za zastrzelenie **50%** (`heistArrestShare`, `heistKillShare`). Od reszty gotówki dalej 60% / 30%.
- **v22 – całkiem nowy tor laserowy (3. i 4. piętro):** niskie wiązki (przeskocz Spacją), wysokie (kucnij C), **ruchome wiązki przy ziemi**, które jeżdżą wzdłuż korytarza (przeskocz, gdy dojadą; czerwony pas na podłodze pokazuje ich trasę), ruchome wysokie wiązki (kucnij i przepuść; pomarańczowy pas), **ruchome ściany laserów** na pół korytarza i **skanery** (pionowe wiązki jeżdżące w poprzek), przez które trzeba przebiec w dobrym momencie. Trafienie = −10 HP i powrót na początek **tego korytarza** (checkpoint), a nie całego piętra. Test sprawdza, że każdą przeszkodę da się przejść i że między przeszkodami jest bezpieczne miejsce.
- **v23 – nowe auto i nieruchome lasery:** najdroższe auto złodziei (Shadow Supercar, 215 km/h) ma teraz model Lancera X od Patryka (`tools/lancer/lancer.js`, eksport: `node tools/lancer/export.mjs` → `client/models/car_lancer.glb`, karoseria `lancer`, czerwony lakier). Radiowóz Interceptor GT zostaje przy starym modelu. U jubilera **nie ma już ruchomych laserów**: zostały niskie wiązki (przeskocz), wysokie (kucnij) i nieruchome ściany laserów na pół korytarza (obejdź wolną stroną, ustawione slalomem).
- Ustawienia w `shared/config.js`: `jewelerCrateValue`, `jewelerCrateHits`, `jewelerLaserDamage`, `jewelerRestockSec`, `fallDeathHeight`.

### Nowości v25 – tuning w bazach i ranking rundy
- **Tuning** w garażu każdej bazy (komenda policji i 3 kryjówki złodziei): w menu garażu [E] wybierz pojazd z garażu i kup
  - **Silnik** – 3 poziomy: +5 / +10 / +15% prędkości max (v63) i +12 / +25 / +40% przyspieszenia ($3 000 / $6 000 / $11 000),
  - **Pancerz** – 3 poziomy: +20 / +45 / +75% wytrzymałości i −15 / −30 / −45% obrażeń od kul ($2 500 / $5 000 / $9 000),
  - **Lakier** – 13 kolorów po $500, powrót do fabrycznego za darmo.
  Tuning należy do gracza i modelu, zostaje do końca rundy (też po wybuchu auta) i działa od razu na wyjętym pojeździe. Płaci się gotówką przy sobie; złodzieje mają zniżkę po wulkanie. Ceny i mnożniki: `shared/tuning.js`.
- **Ranking na koniec rundy**: MVP rundy, MVP każdej drużyny, „Twoje miejsce”, wyróżnienia (Król łupu, Skarbnik, Mistrz skoku, Fachowiec, Wyzwoliciel, Szeryf, Łowca nagród, Psuj zabawy, Snajper, Mechanik) i tabela z miejscami 🥇🥈🥉. Punkty liczą teraz też zlecenia złodziei (+40) oraz eliminacje (+50) i udaremnione misje (+60) policji.

### Nowości v27 – traktor dla policji, strzelanie przez okno, czytelniejsza mapa
- **Policyjny Traktor Łysego** – policjant, który powstrzyma ludzi Łysego w misji z plakatami (zerwie plakat albo powali / skuje złodzieja, który ją robi), jedzie do willi w Kopaninach i odbiera u Łysego [E] traktor (raz na rundę). Traktor trafia do garażu: wyjeżdża się nim z garażu komendy i można go tuningować jak każde auto. Willa pokazuje się wtedy policjantowi na mapie.
- **Strzelanie przez okno** – pasażer zamkniętego pojazdu (auto, helikopter, łódź) strzela przez okno swojej strony (miejsca: 2 = prawy przód, 3 = lewy tył, 4 = prawy tył…). PPM = celowanie z kamerą nad ramieniem. Wychylony pasażer jest widoczny dla innych i można go trafić (`windowOutSec` w `shared/config.js`). Kierowca nadal nie strzela.
- **Mapa** – większe pinezki na minimapie, trochę większe ikony małych i średnich napadów na dużej mapie.
- **Specjalne miejsca w miastach** (napady, sklepy, garaże miejskie, billboardy Łysego, wieżowce) są teraz rozstawione co najmniej ~90 m od siebie, więc nie stoją jedno na drugim i ich ikony się nie nakładają.

### Nowości v28 – Fiesta, Lancer w obu drużynach, Krosno

- **Fiesta** (model Patryka, `tools/fiesta/fiesta.js` → `node tools/fiesta/export.mjs` → `client/models/car_fiesta.glb`) w salonie obu drużyn. Statystyki identyczne jak Lancer – różni się tylko wyglądem.
- **Lancer** (dawny „Shadow Supercar” złodziei) jest teraz też w policji. Lancer i Fiesta kosztują **60 000 $** (było 65 000 $). Policyjne wersje są białe i dostają koguta na dachu.
- Bagna „Park Jasło” nazywają się teraz **Krosno**.
- Ikona misji na mapie i minimapie ma tę samą wielkość co ikona jubilera (`MISSION_PIN` / `JEWELER_PIN` w `client/js/mapIcons.js`).

### Nowości v34 – naprawy i wygoda (bez zmian w zasadach, cenach i nagrodach)

- **Stabilność**: uszkodzona wiadomość jednego gracza nie wyłącza już serwera, a błąd w jednej rundzie nie zatrzymuje innych lobby. Martwe połączenia są wykrywane co ok. 20 s.
- **Zerwane łącze**: po powrocie do tej samej rundy (`gid`) klient nie buduje świata od nowa. Runda nie kończy się „wszyscy w więzieniu”, gdy wolnemu złodziejowi właśnie zerwało łącze (`forfeitGraceSec`).
- **Czat** (`client/js/chat.js`): w lobby pod składem drużyn, w grze **Enter** = do wszystkich, **T** = do drużyny.
- **Wyjdź z gry** w menu pauzy (z potwierdzeniem).
- **Piętra**: kajdanki, podnoszenie rzeczy, wsiadanie i wybuchy biorą pod uwagę wysokość (`sameFloor` w `shared/geom.js`), więc nie działają przez strop.
- **Pojazdy**: pojazdy z garażu nie stają jeden w drugim; gdy pilot wypadnie z gry, stery przejmuje pasażer, a pusta maszyna opada zamiast wisieć.
- **Walka i misje**: jeden strzał ze strzelby nie powala i nie dobija naraz; sparaliżowany taserem nie używa sklepów ani przedmiotów; Artur i paleta z Rotexu zostają tam, gdzie padł niosący.
- **Wczytywanie**: pliki są spakowane (gzip), a przy kolejnym wejściu przeglądarka pobiera tylko to, co się zmieniło (ETag).
- **Niski ekran**: okna lobby i zleceń się przewijają, przycisk „Przyjmij zlecenie” jest zawsze widoczny.

### Nowości v35 – wnętrza, bazy pod [E] i nowe napisy

- **Wnętrza sklepów**: każda branża wygląda inaczej (lombard, jubiler, zegarmistrz, kantor, elektronika, apteka, kiosk, butik, sklep myśliwski, monopolowy, księgarnia, delikatesy, Orlen, Rotex, sklep z bronią, salon). Są sufity, lampy, towar na półkach, neon, sprzedawca za ladą i prawdziwe witryny, przez które widać ulicę.
- **Bazy**: komenda ma salę odpraw, zbrojownię, biura, monitoring i urządzoną celę; każda z trzech kryjówek złodziei ma inne ściany, podłogę i neon oraz bar, stół z planem, bilard i stół z gotówką.
- **Drzwi baz pod [E]**: `server/systems/doors.js`, wiadomość `door`. Drzwi są zamknięte; [E] przenosi na drugą stronę. Przeciwnik wejdzie tylko wtedy, gdy wolno mu wejść na teren bazy, wyjść można zawsze.
- **Jubiler w wieży** i **piwnica Rotexu**: nowy wystrój (`client/js/interiorsHeist.js`), układ ścian, skrzynek i laserów bez zmian.
- **Salon**: Fiesta stoi obok Lancera (każda drużyna widzi swoje wersje).
- **Napisy**: szyldy nad wejściami (`client/js/signs.js`); dawne znaki nad miastami, bazami, napadami i sklepami usunięto w v91 i v92.
- **Jak to działa**: `interiors.js` (motywy) → `interiorProps.js` (meble) → `interiorKit.js` (światło lamp wypiekane w kolory, bez dodatkowych świateł) → `interiorTextures.js` (tekstury rysowane w kodzie). Wnętrze powstaje, gdy podejdziesz na ok. 55 m, i jest rysowane tylko z bliska.

### Nowości v36 – własne auta w garażach miejskich i deszcz

- **Garaż miejski** (po jednym w każdym mieście): [E] otwiera listę twoich pojazdów i wyjmujesz dowolne kupione auto lub motocykl. Darmowe auto drużyny jest tam zawsze, bez czekania. Kupione po wybuchu wraca po 20 s, jak w bazie. Helikopter wyjmiesz tylko w bazie.
- **Bez tuningu na miejscu**: w mieście nie da się tuningować (pilnuje tego serwer), ale auto stuningowane w bazie wyjeżdża ze swoim silnikiem, pancerzem i lakierem.
- **Deszcz**: co 10 minut rundy pada przez 2 minuty (10:00–12:00 i 20:00–22:00 od startu). Pod zegarem widać, ile jeszcze popada. Ustawienia: `rainEverySec`, `rainDurationSec` w `shared/config.js` (0 = bez deszczu).
- **Mokra droga** (auta i motocykle obu drużyn): dłuższe hamowanie (z 72 km/h ok. 22 m zamiast 13 m), słabsze przyspieszenie, a w szybkich zakrętach auto wynosi na zewnątrz. Siła efektu: `WET` w `shared/weather.js`. Auta NPC jeżdżą bez zmian.
- **Wygląd**: krople, rozpryski, szare niebo, bliższa mgła, mokry asfalt z kałużami, woda spod kół i szum deszczu; pod dachem nie pada (`client/js/rain.js`).

### Nowości v68 – garaże miejskie i piwnica Rotexu

- **Garaże miejskie są większe i ładniejsze** (`client/js/cityGarage.js`): 7,2 m wysokości zamiast 6, dłuższe i głębsze tam, gdzie w kwartale jest wolne miejsce (`growGarage` w `shared/map.js`). Brama segmentowa z okienkami i pasami ostrzegawczymi, ceglany cokół, blacha, biuro z witryną, opony na ścianie, okna z boku, rynny, świetliki na dachu. Brama, krąg [E] i miejsce wydawania auta zostały tam, gdzie były.
- **Piwnica Rotexu bez niewidzialnych przeszkód:** auta stojące na parkingu nad piwnicą rozpychały postać na dole. Teraz auto nie dotyka nikogo, kto jest ponad 3 m niżej, i nie da się do niego stamtąd wsiąść (`underCar`).
- **Ściany piwnicy nie znikają:** przy ścianie i w rogu kamera wylatywała na parking. Teraz zostaje w środku i nie wchodzi w regały (`cellarRay` w `shared/rotex.js`).
- Testy: `tests/v68-garaze-piwnica.test.js`.

### Nowości v37 – poprawiona „Dostawa z Rotexu”

- **Piwnica 2× większa** (32,4 × 18 m) z nowymi regałami i skrzynkami. Ochroniarz obchodzi całą.
- **10 palet zamiast 5**, w każdym zleceniu w innych, losowych miejscach i pod różnymi kątami (`palletSpots` w `shared/rotex.js`).
- **Kółko w Gamracie**: gdy dostawczak zatrzyma się przed Simonem, pojawia się wokół niego kółko (promień 8 m) i złodzieje rozpakowują towar.
- **Rozpakowywanie palet**: [E] przy tylnych drzwiach, 4 s na paletę, kilku złodziei może robić to naraz. Po 10 paletach złodzieje wygrywają. Gdy policjant jest w kółku, rozpakowywanie stoi. Gdy auto odjedzie, trzeba zacząć od nowa.
- **Przejęcie przez policję**: policjant pieszo w kółku przez 15 s bez przerwy = złodzieje przegrywają, policja dostaje $15 000 (po równo dla stojących w kółku).
- **Przegrana** także wtedy, gdy cała ekipa trafi do aresztu albo dostawczak zostanie zniszczony.
- Ustawienia: `rotexUnpackSec`, `rotexCircleR`, `rotexCaptureSec`, `rotexCaptureReward` w `shared/config.js`.

### Nowości v38 – jazda, skoki i tańszy tuning

- **Prowadzenie**: skręt narasta płynnie i szybko wraca, przy dużej prędkości auto jest stabilniejsze (limit przyspieszenia bocznego), a w zakręcie lekko się uślizguje. Otarcie o ścianę tylko trochę zwalnia i prostuje auto, dopiero mocne uderzenie zatrzymuje. Zjazd na pobocze hamuje stopniowo.
- **Skoki**: auta i motocykle odrywają się od ziemi na wzniesieniach, gdy jadą dość szybko. Im szybciej, tym dalej (Lancer przy 215 km/h leci na drodze ok. 3 m nad ziemią przez ponad sekundę). W locie nie działa gaz, hamulec ani skręt kół, auto zachowuje pęd i obrót, przód opada za torem lotu, a W / S lekko unosi / opuszcza maskę.
- **Lądowanie**: zawieszenie się ugina, kamera nadąża z opóźnieniem. Lądowanie bokiem kończy się poślizgiem. Uderzenie w ziemię szybciej niż 9 m/s (`HARD_LANDING`) uszkadza pojazd. W skoku można przelecieć nad niskimi przeszkodami, innym autem i rzeką.
- **Woda**: auto, które wpadnie w locie do rzeki albo morza, traci 20% wytrzymałości i wraca na ostatnie suche miejsce.
- **Tuning o połowę tańszy**: silnik $3 000 / $6 000 / $11 000, pancerz $2 500 / $5 000 / $9 000, lakier $500 (`shared/tuning.js`).
- Stałe skoków: `CAR_GRAVITY`, `AIR_HOLD`, `AIR_MIN_SPEED` w `shared/physics.js`. Serwer pilnuje wysokości i czasu lotu (`groundVehicleY` w `server/systems/vehicles.js`).

### Nowości v39 – żywe ulice i auta NPC

- **Światła na skrzyżowaniach**: ok. 135 skrzyżowań (centra miast, wjazdy do miast, skrzyżowania szos) ma działającą sygnalizację: zielone 9 s, żółte 2,5 s, na zmianę dla obu osi. Wszyscy widzą to samo, bo faza wynika z czasu rundy. Czasy: `SIGNAL` w `shared/traffic.js`.
- **Auta NPC przestrzegają przepisów**: stają na czerwonym, na pozostałych skrzyżowaniach ustępują drodze z pierwszeństwem, zwalniają w zakrętach i nie wjeżdżają na skrzyżowanie, za którym jest korek. Graczy światła nie obowiązują i nie ma za nie kar.
- **Auta NPC jeżdżą też po miastach**, nie tylko szosami. Jest ich 60 zamiast 20 (`npcCars` w `shared/config.js`).
- **13 rodzajów aut NPC**: hatchback, sedan, kombi, małe miejskie, SUV, pickup, coupe, van, taksówka, dostawczak z kontenerem, dwa autobusy (v45) i muscle car (lista: `CIV_TYPES`). Wcześniej przez błąd w losowaniu każde auto NPC było sedanem. Nadwozia: `node tools/cars/cars.mjs kombi mikro pickup kontener`, autobusy: `node tools/cars/buses.mjs`.
- **Przystanki**: wiaty z ławką, plakatem, znakiem i koszem. Autobusy NPC zatrzymują się na nich na 5 s.
- **Znaki**: ustąp pierwszeństwa, STOP, droga z pierwszeństwem, przejście, ograniczenia, zakaz zatrzymywania, parking, zakręty, uwaga światła, dzikie zwierzęta, teren zabudowany, tablice miejscowości i drogowskazy z odległościami.
- **Wyposażenie ulic**: więcej koszy, pojemniki na śmieci i do segregacji, paczkomaty, stojaki z rowerami, słupy ogłoszeniowe, gabloty reklamowe, billboardy przy szosach i na dachach.
- Rekwizyty nie mają kolizji, tak jak dotychczasowe latarnie.
- **Jak to działa**: `shared/traffic.js` (graf dróg, światła, pierwszeństwo, przystanki, tory jazdy) → `shared/npcsim.js` (jazda, na serwerze) i `client/js/roadside.js` (światła, znaki, reklamy).

### Nowości v40 – bazy jako jeden budynek z piętrem

- **Komenda i 3 kryjówki** to teraz po jednym zwartym budynku: garaż jest w środku, a nie osobno. Każdy ma parter, piętro, schody i taras nad garażem.
- **Komenda, parter**: recepcja, zbrojownia (Kwatermistrz), garaż, areszt, dyżurka, pokój przesłuchań. **Piętro**: gabinet komendanta, monitoring, wydział śledczy, sala odpraw.
- **Kryjówka, parter**: hol, magazyn broni (Magazynier), warsztat, skarbiec z sejfem, bar. **Piętro**: salon z bilardem, pokój planów, sypialnia. Każda z trzech kryjówek ma inne ściany, kolory, neon i dach (wieża ciśnień, warzywniak, basen).
- **Z zewnątrz**: portyk, okna, neony, markizy, graffiti, schody pożarowe, brama wjazdowa, ogrodzenie, wartownia, flagi, pomnik, lądowisko, kontenery, wieżyczka, zieleń.
- **Zasady bez zmian**: drzwi pod [E], garaż, wydawanie broni, sejf, areszt i odbijanie działają jak wcześniej. Z piętra nie da się sięgnąć przez podłogę do sejfu, magazyniera ani drzwi aresztu, a strop zatrzymuje kule.
- Plan pokoi, mebli i okien: `shared/bases.js`. Wygląd z zewnątrz: `client/js/basesExterior.js`, wnętrza: `client/js/baseRooms.js`. Testy: `tests/v40.test.js`.

### Nowości v41 – realistyczne postacie

- **Policjant**: ludzkie proporcje i twarz, jasnoniebieska koszula, kamizelka z napisem POLICJA, odznaką, radiem i ładownicami, granatowa czapka w szachownicę, pas z kaburą, czarne buty.
- **Złodziej**: czarna bluza z kapturem na głowie, kominiarka z odsłoniętymi oczami, rękawiczki, oliwkowe bojówki, buty sportowe.
- **Artur**: ten sam gruby chłopak, 2× wyższy od gracza, w tym samym stylu: prawdziwa twarz i włosy, błękitna koszulka, granatowe spodnie, zegarek.
- **Bez zmian**: szkielet i animacje Patryka, wzrost, trafienia i zasady. Odcień skóry dalej zależy od gracza.
- **Wydajność**: jedna siatka na postać, a powyżej 15 m (Artur 30 m) rysuje się prostsza wersja (ok. 5–7 tys. trójkątów zamiast 16–18 tys.).
- Generator, źródło danych (MakeHuman, licencja CC0) i instrukcja: `tools/characters/real/README.md`. Podgląd: `/dev/postacie.html`.

### Nowości v42 – drabiny, strzelanie, garaż w bazie, deszcz, ochroniarz

- **Drabiny**: wystarczy w drabinę wejść – idąc na nią gracz się wspina, idąc od niej schodzi, spacja = zeskok. Bez [E] (animacja: v55). Działa na 14 drabinach: 5 billboardów i po 3 w każdej kryjówce złodziei (schody pożarowe: ziemia → podest → dach, oraz wieżyczka). Po dachu, podeście i wieżyczce można chodzić. Nowa drabina = wpis w `shared/ladders.js`; serwer sprawdza ruch w `server/systems/ladders.js`.
- **Kręcenie się postaci przy strzelaniu**: pochylenie tułowia przy celowaniu (PPM) sumowało się co klatkę, więc tułów robił pełne obroty; tak samo nogi po ruchu w bok. Naprawione w `client/js/rig.js`.
- **Garaż w bazie**: [E] działa 6 m od kręgu (`GARAGE_R` w `shared/bases.js`), wcześniej 13 m, więc nie nachodzi na drzwi bazy.
- **Dźwięk deszczu**: wyciszenie jest zaplanowane w zegarze audio, więc deszcz milknie o czasie także wtedy, gdy karta z grą jest w tle.
- **Ochroniarz w Rotexie**: 1,8 m/s zamiast 1,45.
- Testy: `tests/ladders.test.js`, `tests/v17.test.js`.

### Nowości v42 – gabloty u jubilera

- **Gabloty zamiast skrzynek** (24 sztuki, 1. i 2. piętro): szyba pęka po 1. i 2. uderzeniu łomem, po 3. rozsypuje się z dźwiękiem tłuczonego szkła. Potem **[E]** zbiera biżuterię.
- **Biżuteria w ekwipunku:** każdy rodzaj układa się w jeden stos w plecaku. Zawartość gabloty jest warta $1000 (`jewelerCrateValue`), liczbę sztuk ustala `CRATE_KINDS` w `shared/jeweler.js`.
- **Lombard:** stojąc w dowolnym lombardzie, [E] sprzedaje całą biżuterię za gotówkę. Bez biżuterii [E] dalej zaczyna napad.
- **Policja:** przy skuciu albo eliminacji biżuteria przepada i liczy się do nagrody jak gotówka (podczas napadu 100% / 50%). Podniesiona z ziemi przez policjanta jest zabezpieczana.
- **Rotex:** T. Fnęg stoi 2 m dalej od windy towarowej, więc [E] przy jej drzwiach zawsze uruchamia windę.
- Testy: `tests/v42.test.js`.

### Nowości v46 – ronda, Święcany, billboardy
- **Trzy ronda zamiast świateł:** przed komendą (wielkie kajdanki), na południowym wjeździe do Jasła (fontanna) i przy wjeździe do Skołyszyna (worek z łupem). Auta NPC jadą wokół wyspy i ustępują tym, które już są na rondzie. Na trawę wyspy można wjechać, pomnik ma kolizję.
- **Święcany:** zachodni wjazd biegnie prosto w ulicę, a na dawnym pustym placu asfaltu stoją domy.
- **Jasło:** zniknął niebiesko-czerwony pasek na środkowym skrzyżowaniu. Były to plakaty przydrożnych billboardów, które trafiały pod ziemię w środku mapy; teraz są na swoich billboardach.
- Układ: `ROUNDABOUTS` w `shared/island.js`, wygląd: `client/js/roundabouts.js`, testy: `tests/v46-ronda.test.js`.

### Nowości v46 – pływanie, Esc i koła aut

- **Pływanie** w morzu i rzekach: wystarczy wejść do wody (Shift – szybciej). W wodzie nie ma skoku, kucania ani strzelania; morze już nie zabija. Z wózkiem paletowym i łupem z domku do wody się nie wejdzie.
- **Auto lub motocykl w głębokiej wodzie** ma zalany silnik: nie wybucha i nie traci wytrzymałości, ale już nie pojedzie (`drown` w `server/systems/vehicles.js`). Nowy egzemplarz bierze się z garażu.
- **Esc** zamyka otwarte okno i wraca do gry, dopiero następny otwiera menu gry (`onEscape` w `client/js/game.js`).
- **Koła** stoją na narysowanym asfalcie, a nie w nim (`shared/surface.js`). Testy: `tests/v46.test.js`.

### Nowości v68 – ruch postaci, zdrowie i stamina

- **Pływanie:** zwykłe tempo to żabka, z Shiftem kraul (obrót barków, wysoki łokieć, oddech co drugi ruch), w miejscu utrzymywanie się na wodzie. Ciało płynie tam, dokąd się rusza, także w bok i do tyłu (`solveSwim` w `client/js/gait.js`, `swimYaw` w `client/js/game.js`).
- **Kucanie:** w miejscu klęk na jednym kolanie z rękami na udach, w ruchu niski, pochylony chód. Strefy trafień są przesunięte do nowej pozy (`shared/hitzones.js`).
- **Przewrót [Q]:** 0,75 s w stronę ruchu (z miejsca do przodu, przy S w tył), z niską sylwetką. W trakcie nie da się strzelać, bić ani skakać. Nie działa w wodzie, w powietrzu, na drabinie ani z ładunkiem. W domku przy misji Kombajn hałasuje jak skok.
- **Stamina** (`shared/stamina.js`): zużywa ją sprint (pełny pasek to ok. 12 s), szybkie pływanie i przewrót. Po wyczerpaniu biegnie się zwykłym tempem, aż wróci jedna czwarta paska.
- **Paski w lewym dolnym rogu** (układ z obrazka Patryka): czerwone zdrowie z jasnym śladem tego, co właśnie ubyło, niebieski pancerz i żółta stamina, każdy z liczbą. Poniżej 30 zdrowia pasek i serce pulsują. Testy: `tests/v68-ruch.test.js`, podgląd animacji: `/dev/ruch.html?a=roll`.

### Nowości – publiczne lobby

- **Utwórz lobby** pyta, czy gra ma być publiczna, czy prywatna. **Dołącz do gry** pokazuje listę publicznych lobby (host, tryb, czas, liczba graczy), odświeżaną co 3 s, a pod nią pole na kod.
- **W publicznym lobby** gracz trafia od razu do mniejszej drużyny albo ekipy i sam może ją zmienić. Host nadal może przenosić, wyrzucać i startuje grę. Wyrzucony nie wróci do tego samego lobby.
- Do trwającej rundy nie da się dołączyć; takie gry są na liście z opisem „Gra trwa”.
- **Głos** w publicznych lobby: patrz „Czat głosowy”.
- Kod: `publicList` i `autoAssign` w `server/lobby.js`, `renderList` w `client/js/main.js`. Testy: `tests/publiczne-lobby.test.js`.

### Nowości v92 – tablet policji i wyjazd po 45 s

- **Start policji:** przez pierwsze 45 s gry policja nie wyjedzie z komendy (`policeStartSec` w `shared/config.js`, 0 = bez blokady), w trybie „Zamiana stron” w każdej połowie od nowa. W komendzie można w tym czasie brać broń i auta. Pilnuje tego serwer, na ekranie widać odliczanie. Gdy połowa jest krótsza niż 90 s, blokada trwa połowę jej czasu. W trybie z ekipami policja sterowana przez komputer działa bez zmian.
- **Tablet [X]:** *Zgłoszenia* (napady, jubiler, misje, fotoradary, powalony złodziej, odbijanie więźniów) z przyciskiem „Jadę”, *Poszukiwani* (stan złodziei i ostatnie miejsce, w którym widziała ich policja), *Służba* (gotówka, wypłata, zatrzymania, regulamin), do tego mapa, lista patroli i „Wezwij wsparcie” (znika po 90 s, ponownie po 30 s).
- Zgłoszenia powstają z powiadomień, które policja i tak dostaje. Nowe jest tylko zapamiętane ostatnie miejsce złodzieja: z 60 m albo z reflektora helikoptera.
- Kod: `server/systems/dispatch.js`, `shared/dispatch.js`, `client/js/tablet.js`, `client/tablet.css`. Testy: `tests/tablet-policji.test.js` (pozostałe testy mają blokadę wyłączoną w `tests/helpers.js`).

### Nowości v92 – kradzież aut NPC

- **Jak ukraść:** stań przed maską stojącego auta NPC i uderz 3 razy łomem albo pałką (przerwa między uderzeniami najwyżej 10 s). Kierowca wysiada przez 1,5 s, potem do auta może wsiąść każdy z obu drużyn. Gołe ręce, broń palna i ciosy z boku lub z tyłu się nie liczą, autobusów nie da się ukraść.
- **Ukradzione auto** jedzie najwyżej 45 km/h, także z górki, i zachowuje lakier. Porzucone znika po 90 s, gdy nikogo nie ma w promieniu 80 m; pustych jest najwyżej 14 naraz.
- **Kierowca** schodzi na pobocze i znika po minucie.
- W trybie z ekipami kradzież podnosi obławę (`heat.carTheft`).
- Kod: `shared/carjack.js`, `server/systems/carjack.js`. Testy: `tests/kradziez-aut-npc.test.js`.

### Nowości v92 – trasa na mapie

- **Kliknięcie na mapie pod [M]** stawia biały punkt i rysuje do niego najkrótszą trasę po drogach, z długością przy punkcie. Trasa jest też na minimapie (poza jej zasięgiem: strzałka przy krawędzi) i na mapie w tablecie policji. Widzi ją tylko ten gracz.
- Odcinki poza drogą są kropkowane, a w helikopterze, samolocie i łodzi trasa to linia prosta. Liczy się na nowo w czasie jazdy i znika około 22 m od celu.
- Kliknięcie pinezki wybiera jej miejsce. Prawy klik albo kliknięcie punktu usuwa trasę, przeciąganie i podwójny klik go nie stawiają.
- Mapa otwarta zaraz po zamknięciu tabletu, laptopa albo innego okna zawsze dostaje kursor. Wcześniej na wolniejszym komputerze gra łapała mysz już po otwarciu mapy i klikanie nie działało (`lock` w `client/js/game.js`).
- Kod: `client/js/route.js` (graf dróg), `client/js/mapRoute.js` (rysowanie). Testy: `tests/trasa-na-mapie.test.js`, `tests/mapa-kursor.test.js`.

### Nowości v92 – nicki i latające napisy

- **Nick nad graczem** to mały biały napis z cienkim obrysem, bez czarnego tła, tej samej wielkości z każdej odległości (`nickSprite` w `client/js/signs.js`). Swoich widać zawsze, przeciwników do 45 m.
- **Latające nazwy miejsc** zniknęły z całej wyspy. Zostają nazwy na mapie, szyldy na ścianach, podpisy NPC, znaczniki misji oraz „Sejf” i „Areszt” w budynkach.
- Testy: `tests/nicki-i-napisy.test.js`.

### Nowości v92 – taniec

- **[B]** pieszo włącza i wyłącza taniec, w obu drużynach i wszystkich ekipach. Widzą go inni, a tańczący obok siebie ruszają się równo. W tańcu można obracać kamerę dookoła postaci.
- Przerywa go ruch, skok, kucnięcie, strzał, celowanie, trafienie i każda inna akcja. Na czas tańca broń znika z rąk.
- **Kaucja przeszła z B na N.** Oba klawisze można zmienić w Ustawieniach; własne przypisania gracza zostają.
- Kod: `solveDance` w `client/js/gait.js`, pole `dn` w stanie gracza. Podgląd: `/dev/ruch.html?a=dance`. Testy: `tests/taniec.test.js`.

### Nowości v91 – auta NPC tylko po asfalcie, zaokrąglone drogi w bazach

- **Auta na trawie:** szosy do Strefy Przemysłowej (z zachodu) i do Zielonych Pól (z północy) kończyły się 9–12 m obok skrzyżowania, do którego jadą auta NPC, więc auta zjeżdżały z jezdni nawet na 100 m. Szosy kończą się teraz w osi skrzyżowania (`shared/island.js`).
- **Skręty:** auta nie ścinają już chodników na narożnikach ulic, a na ślepych końcach dróg zawracają na asfalcie (`turnOf` w `shared/traffic.js`).
- **Bazy i komenda:** droga od bramy, dojazd do garażu i parking to jeden asfalt z zaokrąglonymi narożnikami i krawężnikiem. Kształt: `yardRoad` w `shared/bases.js`, rysowanie: `yardPatch` w `client/js/roadEnds.js`. Miejsca postojowe są odsunięte od drogi.
- Testy: `tests/v91-auta-na-ulicach.test.js`. Przesunięta szosa albo ulica, która rozjedzie się z torem aut NPC, wywraca pierwszy z nich.

### Nowości v91 – Crowbarons

- **Nowa nazwa gry: Crowbarons** – w tytule strony, na billboardzie, lotniach i lotnisku. Adres gry, repozytorium i klucze zapisu ustawień (`pvz_*`) zostają stare, żeby nikt nie stracił ustawień.
- **Nowe logo** (`client/img/logo.webp`) w menu i w lobby, sam napis (`client/img/logo-napis.webp`) na ekranie wczytywania oraz ikona karty przeglądarki (`client/img/favicon.png`).
- **Nazwy miast** nie unoszą się już nad miastami. Zostają na mapie pod M, na minimapie i na znakach drogowych.
- Testy: `tests/v91-crowbarons.test.js`.

### Nowości v91 – biel bez prześwietlenia

- Poświata obejmowała nie tylko lampy, ale też zwykłe białe powierzchnie: ściany komendy, pasy na jezdni przed radiowozem, linie parkingów. Kilka świateł naraz robiło z nich białą plamę.
- Teraz światło na matowych powierzchniach narasta coraz wolniej i zatrzymuje się poniżej progu poświaty (`matte` i `BLOOM_AT` w `client/js/atmosphere.js`). To samo dotyczy świateł wypieczonych we wnętrzach (`interiorKit.js`). Świecą dalej lampy, koguty, neony, okna i odblaski.
- Białe litery na tabliczkach nie mają już mgiełki (`UNLIT_WHITE` w `signs.js`).
- Testy: `tests/v91-biel.test.js`.

### Nowości v90 – każde miasto ma własny układ

- **Pięć różnych planów** w `shared/townPlan.js`: Słoneczna Dolina jest okrągła, z parkiem w środku i ulicami jak promienie, Jastrzębie Miasto ma siatkę przeciętą ukośną aleją i trójkątny skwer, Strefa Przemysłowa skośną trasę i wielkie działki pod hale, Ciche Wzgórza kręte ulice, a Zielone Pola wydłużony obrys z zielonym placem.
- **Jak zmienić miasto:** ulice to łamane w metrach. Skrzyżowania, kwartały (wielokąty) i obrys liczą się same (`planStreets`). Kwartały 52 × 52 m z salonem, parkingiem, wieżowcami, targiem i garażem wywrotki muszą zostać w tych samych miejscach.
- **Domy przy skośnych ulicach** stoją obrócone (`b.ry`), a ich kolizja ma dokładny obrys `c.o` (kule, auta, kamera, kontrola ruchu na serwerze). Napady, sklepy, garaże i domki Kombajna są tylko w domach ustawionych prosto.
- **Płoty** działek też mogą stać pod kątem, a w środku kwartałów w centrum są podwórza z trawą i drzewami (`s.yard`).
- **Skrzyżowanie tuż za rondem** nie ma świateł, tylko pierwszeństwo, więc auta NPC krócej stoją przy wjeździe do Słonecznej Doliny.
- **Billboard Łysego** w Słonecznej Dolinie stoi teraz w parku pośrodku miasta.
- **Przy okazji:** mebel przy cienkiej ścianie nie wypycha już postaci na jej drugą stronę, a śmigłowiec siadający na niskim dachu nie przeskakuje przez sąsiedni dom (`shared/walls.js`).
- Testy: `tests/v90-uklad-miast.test.js`.

### Nowości v89 – optymalizacja bez zmiany wyglądu

- **Ziemia na końcu** (`groundLast` w `client/js/perf.js`): teren i drogi rysowane są po domach, autach i drzewach, więc światła i mgła nie liczą się dla ziemi, którą coś zasłania. Niebo idzie na koniec i liczy się tylko tam, gdzie je widać.
- **Drzewa** (`TreeField`): karta dostaje tylko pełne korony z kadru i osobno te, których cień w niego wpada, a nie całe kawałki lasu.
- **Cienie** (`cullShadowCasters`): do mapy cieni trafia tylko to, czego cień może znaleźć się na ekranie.
- **Trawa** (`grassTiles` w `client/js/nature.js`): łąka wokół kamery podzielona na 16 pól; pola za plecami, w mieście, na drodze i wodzie odpadają.
- **Drobiazgi w oddali:** nieświecący przedmiot dalej niż 450 swoich promieni nie jest rysowany (`TINY`); luneta odsuwa tę granicę.
- **Start gry:** szukanie miejsca na maszty kamer miejskich (`shared/cctv.js`) przegląda tylko okolicę drzwi. Wynik jest ten sam, a trwa ok. 0,04 s zamiast 2,4 s, na serwerze i w przeglądarce.
- Testy: `tests/v89-optymalizacja.test.js`.

### Nowości v88 – ochrona przed oszustami i atakami

- **Ruch** (`server/systems/moveGuard.js`): serwer liczy metry z czasu, a nie z liczby wiadomości, więc przyspieszony klient nie biega ani nie jeździ szybciej. Krok przez mur jest cofany, „spadanie” nie utrzymuje w powietrzu, a potrącenie liczy się z prędkości, z jaką auto naprawdę jechało.
- **Słabe łącze:** zapas metrów zbiera się w czasie przerwy, więc zaległe pozycje, które przychodzą naraz, przechodzą. Pilnuje tego `tests/v88-uczciwi.test.js`: prawdziwa fizyka klienta (pieszy i 7 pojazdów) i łącze z przerwami do 5 s.
- **Rywale dalej niż 700 m** nie są wysyłani do przeglądarki, więc nie da się ich podejrzeć na mapie. Wyjątki: swoi, złodziej w reflektorze śmigłowca i okolica oglądanej kamery. Lista graczy bierze ich stan z pola `far`.
- **Serwer** (`server/guard.js`): limity wiadomości na połączenie, połączeń i lobby na adres, nieudanych kodów lobby. Liczby spoza zakresu są odrzucane, a gracz, którego łącze nie nadąża, dostaje rzadsze stany gry zamiast zapychać pamięć. Błąd w zegarze jednego lobby nie wyłącza pozostałych gier.
- Limity można zmienić zmiennymi `MAX_CONNECTIONS` (1000), `MAX_CONNECTIONS_PER_IP` (48), `MAX_LOBBIES` (200) i `MAX_LOBBIES_PER_IP` (10).
- **Czego to nie łapie:** celowania wspomaganego programem i podglądania przez ściany rywali bliżej niż 700 m.
- Testy: `tests/v88-ochrona.test.js`.

### Nowości v86 – blade kolory interfejsu w grze

- **Tylko w trakcie gry** kolory są wyblakłe: panel pieniędzy, zegar, paski, broń, komunikaty, prędkościomierz, laptop, okna sklepów i menu pod Esc. Zdrowie dalej jest czerwone, stamina żółta, obława fioletowa (najmniej wyblakła).
- **Bez zmian** zostają menu, lobby, podsumowanie, mapa pod M, minimapa i ikony.
- **Gdzie co jest:** HUD w `client/style.css`, laptop w `client/laptop.css`, okna i przyciski w `client/gra.css` (reguły `body.in-game`, ładowane po `menu.css`; ramka `ramka-gra.svg`). Ekipy mają dwa kolory w `CREWS`: `color` (lobby, mapa) i `pale` (HUD). Test: `tests/v86-kolory.test.js`.

### Nowości v87 – mniej podobieństw do znanych marek
- **Wicher:** zamiast dwóch wysokich „nerek” ma niski grill między lampami i osobny wlot w zderzaku. **Iskra:** zamiast dużego sześciokątnego grilla ma wąski, a pod nim większy wlot. Reszta nadwozi, osiągi i ceny bez zmian (`tools/cars/cars.mjs`).
- **Ursus C-330** nazywa się teraz **Traktor Łysego** (po angielsku i na masce: Baldy's Tractor). Id w kodzie zostały (`l_ursus`).
- **Dresy** mają dwa paski zamiast trzech: na rękawach, nogawkach i butach, w portrecie w lobby i na plakacie The Tracksuits. Z podeszwy butów zniknął znak producenta.
- **Nowy Traktor Łysego:** prawdziwy model 3D zamiast brył: obła maska z chromowaną atrapą, odkryty silnik, błotniki wokół dużych kół, skórzany fotel na sprężynie i korona bossa na masce. Kierowca trzyma ręce na kierownicy, wersja policyjna ma pas i koguty na błotnikach. Statystyki i hitbox bez zmian. Model: `node tools/cars/tractor.mjs` → `client/models/car_traktor.glb`.

### Nowości v85 – dzień i noc

- **10 minut dnia, 10 minut nocy** i od nowa (`client/js/daytime.js`: `DAY_SEC`, `NIGHT_SEC`). Świt i zmierzch trwają po 80 s. Runda zaczyna się o świcie, a w trybie ze zmianą stron każda połowa od nowa, tak samo dla obu drużyn.
- **Tylko wygląd:** klient liczy porę dnia z czasu rundy, więc wszyscy widzą to samo, a serwer nic o niej nie wie.
- **Dzień:** jasny, ale dalej ponury, blada tarcza słońca za chmurami, latarnie zgaszone. **Zmierzch:** klimat z v83. **Noc:** księżyc i gwiazdy między chmurami, latarnie, coraz więcej zapalonych okien. Kolory i jasność trzech pór: tabele `KEYS` i `NUMS`.
- Testy: `tests/v85-dzien-noc.test.js`.

### Nowości v84 – willa Łysego

- **Dwór emerytowanego bossa** (`client/js/lysyVilla.js`): ceglane ściany z kamiennymi narożnikami, wieżyczka, łupkowy dach z lukarnami, portyk z kolumnami i balkonem, okna z opaskami. Część okien świeci (`DUSK_WINDOWS`), w jednym widać cień gospodarza na zasłonie. Garaże, mur, brama, fontanna z popiersiem i basen są w tym samym stylu.
- **Latarnie** na podwórku świecą jak miejskie (lista `lysy.villa.lamps` w `shared/map.js`, czyta ją `client/js/moodLight.js`).
- **Kostka bez trawy:** `lysy.villa.bare` to miejsca, które pomija maska trawy w `client/js/nature.js`.
- Wieżyczka, kolumny, cyprysy i latarnie są bryłami, przez które się nie przechodzi. Podgląd bez serwera gry: `/dev/swiat.html`. Testy: `tests/v84-willa.test.js`.

### Nowości v83 – ponury klimat

- **Listopadowy zmierzch:** ciężkie chmury, rdzawa łuna nisko nad horyzontem, zimna mgła przy ziemi, wyblakłe kolory. Barwy zostają tam, gdzie coś świeci albo ostrzega. Kolory nieba i mgły: `client/js/sky.js`, `client/js/atmosphere.js`; korekcja, winieta i ziarno: `client/js/postfx.js`.
- **Światła ludzi** (`client/js/moodLight.js`): latarnie, reflektory, tylne światła i koguty naprawdę oświetlają otoczenie. Latarnie są zapisane w jednej teksturze dla całej wyspy, ruchome światła (do 5 naraz) to wspólne uniformy, więc nie ma setek lamp three.js. Przewrócona latarnia gaśnie. W części okien i witryn świeci się zza zasłon (bez pokoi w środku).
- **Światła aut:** świecą same klosze lamp (`lampMaterial` w `client/js/assets.js`), a snopy wychodzą osobno z lewego i prawego reflektora; miejsce lamp czytane jest z modelu. Poświaty w powietrzu widać tylko z daleka (od 55 m).
- **Mokre ulice:** kałuże odbijają latarnie także bez deszczu (`DAMP` w `client/js/rain.js`). To tylko wygląd, przyczepność bez zmian.
- **Kruki i liście** (`client/js/gloomLife.js`): stada krążą nad miastami, pojedyncze siedzą na latarniach i zrywają się, gdy ktoś podejdzie; wiatr niesie zeschłe liście.
- Tło menu zostaje ze swoją nocą (`clearAir()` w `client/dev/menu-tlo.html`). Testy: `tests/v83-klimat.test.js`.

### Nowości v82 – wojna gangów u Łysego

- **Fabuła:** Łysy to emerytowany boss, który szuka następcy. Kto oklei 5 miast, dostaje błogosławieństwo, pieniądze i jego traktor.
- **Zamiana stron:** mechanika bez zmian (`server/systems/lysy.js`), na billboardach wisi plakat The Hoodies.
- **Złodzieje kontra złodzieje** (`server/systems/turf.js`): każda ekipa bierze plakaty u Łysego i wiesza je do końca rundy, wszystkie ekipy naraz.
  - Za każdy wiszący plakat każdy z ekipy dostaje 500 $ w gotówce co 2 minuty, licząc od powieszenia (`turfPay`, `turfPaySec`). W mniejszej ekipie stawka na osobę rośnie tyle razy, ile razy liczniejsza jest największa.
  - Cudzy plakat zakleja się w 10 s, ale świeżego nie da się ruszyć przez 60 s (`turfShieldSec`). Właściciel dostaje ostrzeżenie, bez informacji kto to robi.
  - Plakatów rywali nie ma na mapie, dopóki ktoś z ekipy ich nie zobaczy (do 120 m, od przodu, bez ściany po drodze). Mapa pokazuje to, co ekipa widziała ostatnio. Serwer nie wysyła prawdy o tablicach dalej niż 450 m od gracza.
  - Kto ma 5 miast naraz, raz na rundę odbiera u Łysego 20 000 $ do podziału (`turfBonus`) i traktor do garażu w bazie dla każdego. Prawo do nagrody zostaje po stracie plakatu.
- **Koniec kampanii wyborczej:** banery willi, tabliczki, plakaty na drzewach i reklamy przy drogach pokazują emerytowanego bossa, który szuka następcy (`drawBossPoster` w `client/js/lysy.js`). `plakat-lysy.jpg` nie jest już używany.
- **Billboardy** mają proporcje plakatów (3 : 4, 6,3 × 8,4 m), obrazki: `client/img/plakaty/`.
- **Naprawione:** policjant NPC wracający do radiowozu wywoływał wyjątek, który zatrzymywał pętlę gry w trybie z ekipami. Testy: `tests/v82-wojna-gangow.test.js`.

### Nowości v81 – faktury dodatków na mapie

- **Koniec jednokolorowych brył:** szafki elektryczne, przystanki, paczkomaty, hydranty, kosze, pojemniki na surowce, ławki, donice, słupy ogłoszeniowe, chorągwie, ogłoszenia i rekwizyty przy szosach mają drzwiczki, zamki, etykiety, plakaty i nowe kształty (`client/js/street.js`, nadruki: `client/js/streetDecals.js`). Wiata ma przezroczyste szyby.
- **Drewno, blacha, beton, plastik:** pozostałe proste bryły świata (stacja paliw, otoczenie latarni, farma, bramy, ronda, lotnisko…) dostają fakturę dobraną z koloru, z lekką wypukłością (`client/js/surfaces.js`). Własną można podać w `userData.surf` bryły.
- Wymiary i hitboxy bez zmian. Na ulicach miast ok. 1–4% więcej trójkątów i 2 wywołania rysowania więcej. Testy: `tests/v81-dodatki.test.js`.

### Nowości v79 – ładniejsze tło menu i lobby

- **Obrazy od nowa** (`client/dev/menu-tlo.html`, render: `tools/menu/render.cjs`, 2560 × 1440): ta sama scena pościgu, ale w oknach palą się światła (zasłony, rolety), witryny i szyldy świecą, a mokra jezdnia odbija ulicę: w kałużach prawie jak lustro, poza nimi miękkimi smugami.
- **Światło:** otoczenie odbijane w lakierze i szybach jest zdjęte z tej samej ulicy, każda postać ma światło z przodu i czerwono-niebieski kontur, dochodzi cień w zakamarkach (GTAO), snopy latarni i reflektorów, lekko nieostra dal i korekcja kolorów.
- **Więcej się dzieje:** dwóch złodziei, policjanci w różnych pozach (jeden celuje oburącz), policyjny motocykl, kolejne radiowozy, przechodnie, pachołki, dym spod kół, para ze studzienki, krople i kręgi na wodzie. Przedmioty są w zaciśniętych dłoniach, tym samym chwytem co w grze.
- **Cienie i faktury:** długie cienie w stronę kamery od świateł zza radiowozów, osobne cienie od syren i reflektorów; splot tkanin na ubraniach i ziarno asfaltu liczone w shaderze (tylko na tych obrazach, gra bez zmian).
- **Szyldy sklepów w grze:** dłuższe angielskie napisy (np. „HOME ELECTRONICS”) mieszczą się na tablicy.

### Nowości v78 – drugi pancerz i mocniejsze trafienia w głowę

- **Drugi pancerz:** każdy zakup u kwatermistrza lub magazyniera (2000 $) dodaje 50, najwyżej do 100 (`armor` i `maxArmor` w `shared/items.js`). Razem ze zdrowiem to 200 HP. Zużyty pancerz dokupuje się tak samo; ponad 100 nic nie przechodzi.
- **Liczba przy pasku zdrowia** to zdrowie razem z pancerzem. Odcinek paska pancerza to teraz 10 punktów, a ostrzeżenie (pulsowanie) włącza się, gdy razem zostaje poniżej 30.
- **Trafienie w głowę ×3** (było ×2). Tułów ×1 oraz ręce i nogi ×0,5 bez zmian (`hitZones` w `shared/config.js`).

### Nowości v77 – obława tylko w trybie 2, większe koło ekipy

- **Obława** działa tylko w trybie 2 (ekipy złodziei). W trybie 1 (Zamiana stron) nie ma paska ani kół obławy, a policja widzi złodzieja na mapie jak przed v69: z odległości do 60 m i gdy oświetli go reflektor helikoptera. Zgłoszenia o napadach, misjach i fotoradary działają jak dotąd.
- **Białe koło ekipy** ma w misji 250 m (`squadMissionRadius`), przy napadzie nadal 120 m (`squadRadius`). Widać je tylko na minimapie i na mapie, na ziemi już nie.
- **Wyjście z obszaru:** wpis pod minimapą, widoczny przez cały czas na powrót (15 s). Taki sam dostaje ktoś, kto dołącza z daleka i ma 60 s na dojazd.

### Nowości v77 – równe paski zdrowia, pancerza i staminy

- Układ w lewym dolnym rogu ze szkicu Patryka: wąski pasek pancerza nad zdrowiem (bez pancerza pusty), pod nimi stamina, liczby po prawej przy zdrowiu i staminie.
- Pochylony jest cały panel (`--sk` w `.hpBox`, `client/style.css`), więc krawędzie są równoległe, a paski zaczynają i kończą się na jednej linii. Każdy ma 10 odcinków po 25 px; odcinek pancerza to 10 punktów (do v78: 5).

### Nowości v80 – misja z samolotem i okradanie domu

- **Wieża Zachodnia** jest zaznaczona na minimapie i mapie [M] tylko w trakcie misji z samolotem (dawniej zawsze).
- **Nagroda za misję z samolotem** to 30 000 $ zamiast 35 000 $ (`missionRewardShare: 0.30`).
- **Okradanie domu:** żeby coś zabrać albo przeszukać szafkę, trzeba przytrzymać [E] (czasy bez zmian). Puszczenie klawisza wysyła `stop` i przerywa, a następna próba zaczyna się od zera. Rzeczy leżące na dworze podnosi się od razu, jak dotąd. Testy: `tests/v80-misje.test.js`.

### Nowości v76 – wypukłe okna i drzwi, okrągłe lampy

- **Bez pokoi za szybami** (`client/js/materials.js`, `textures.js`): zwykłe budynki nie udają już wnętrz ani półek z towarem. Szyby są gładkie i odbijają niebo. Wnętrza, do których się wchodzi (sklepy, jubiler, bazy, salon, domki z misji), zostały.
- **Wypukłe okna i drzwi** (`client/js/relief.js`): opaski, ramy, szprosy, nadproża, parapety, okiennice, witryny i drzwi z tłoczonymi płycinami (5 kolorów) wystają ze ściany. Układ okien jest jeden dla rysunku fasady i dla brył (`windowsOf`). Kolizje bez zmian.
- **Okrągłe lampy**: gięta rura i okrągła głowica z kloszem przy ulicach i szosach (`lampParts` w `street.js`) i na placach baz (`basesExterior.js`).
- Koszt: pełne bryły rysują się do 34 m, same przednie ścianki do 100 m, dalej tylko rysunek. FPS na prawdziwej karcie graficznej nie był mierzony. Testy: `tests/v76-okna-lampy.test.js`.

### Nowości v75 – ładniejsza grafika

- **Powietrze** (`client/js/atmosphere.js`): słońce stoi trochę niżej i świeci cieplej. Mgła ma jeden wzór dla wszystkich materiałów i dla nieba na horyzoncie, więc góry i miasta w oddali wtapiają się w niebo. W stronę słońca jest złota.
- **Niebo:** kłębiaste chmury z jasną krawędzią od słońca i cienkie pierzaste wyżej (`sky.js`).
- **Smugi słońca** (tylko Wysoka), lekkie wyostrzenie i spokojniejsze kolory (Średnia i Wysoka) – `postfx.js`.
- **Drzewa:** liście na gałązkach zamiast gładkich kul, kora dębu, brzozy i sosny, konary i rozszerzone pnie. Liście pod słońce prześwitują.
- **Łąka:** trawa i teren mają ten sam rysunek kolorów, między kępkami rosną polne kwiaty (`buildGrass` w `nature.js`; na Niskiej nie ma trawy ani kwiatów).
- **Drogi:** pobocze z kamykami i nierównym brzegiem, kałuże w deszczu ciemne z góry i lśniące z ukosa (`worldNoise` w `materials.js`).
- **Drobiazgi:** kwiaty w skrzynkach na balkonach zamiast kostek, światło latarni morskiej gaśnie z odległością.
- Koszt na Wysokiej: o 5–12% więcej trójkątów, prawie tyle samo wywołań rysowania. FPS na prawdziwej karcie graficznej nie był mierzony. Testy: `tests/v75-grafika.test.js`.

### Nowości v74 – laptop złodziei i ekipy
- **Laptop `[X]`** (tylko złodzieje, każdy ma swój; `client/js/laptop.js`, `client/laptop.css`): Misje, Napady, Portfel, Wygląd i panel ekipy. Tryb dzień / noc / jak na zegarze, trzy tapety i pięć kolorów zapisują się w przeglądarce.
- **Ekipa:** misję bierze się tylko u zleceniodawcy (NPC). Od razu pojawia się w laptopie, a kto ją wziął, zostaje szefem i może zaprosić kolegów także w trakcie (do 5 osób, zaproszenie ważne 60 s). Napad szef wybiera w laptopie. Reszta drużyny nie zacznie tego zlecenia ani nie wsiądzie do jego pojazdów. W trybie 2 zlecenie blokuje się tylko dla własnej ekipy, konkurencja ściga się jak dawniej.
- **Napady:** 2 / 3 / 4 / 5 osób = łup ×1,15 / ×1,25 / ×1,40 / ×1,50, dzielony po równo. Liczą się osoby w kole w chwili zakończenia napadu, a ekipę zbiera się przed nim. U jubilera premię wypłaca lombard. Misje nie mają mnożnika.
- **Nagroda za misję:** całość dostaje szef misji, w gotówce, którą trzeba donieść do sejfu (`payBoss` w `server/systems/squads.js`). To także pieniądze i traktor od Łysego (szef odbiera je sam) oraz cały łup z domku. Paralotnie u Rybaka dostaje załoga, a zniżka za Artura działa dla całej drużyny. Gdy szefem zostaje ktoś inny, nagroda należy do niego.
- **Białe koło:** (rozmiar i widoczność zmienia v77) 120 m wokół szefa, gdy w trwającym zleceniu są co najmniej 2 osoby; widać sam brzeg na minimapie i na mapie. Kto wyjdzie, ma 15 s na powrót (60 s na pierwszy dojazd), potem wypada z ekipy. Gdy szef zginie, trafi do aresztu albo się rozłączy, dowodzi następna osoba. Koło nie działa w locie samolotem u Rybaka (2 miejsca).
- **Koniec:** po skończonym zleceniu ekipa się rozpada. Przerwany napad można powtórzyć tą samą ekipą. Liczby: `squad*` w `shared/config.js`, zasady: `server/systems/squads.js`, testy: `tests/v74-laptop-ekipy.test.js`.

### Nowości v73 – realistyczne dźwięki

- **Silniki aut i motocykli** liczy model fizyczny (`tools/sounds/engines.py`): wybuchy w cylindrach, rury wydechowe i tłumik, więc silnik mruczy i nie szumi. Jest sześć: zwykły, V8 (mocne i ciężkie auta), sportowy (najszybsze), motocykl sportowy, dwucylindrowy (chopper, turystyczny, traktor) i jednocylindrowy (małe i terenowe motocykle). Każdy ma pętle z pięciu zakresów obrotów, biegi i reakcję na gaz (`client/js/engineSound.js`). Łódź, helikopter i samolot to nagrania. Słychać też najbliższe auto innego gracza.
- **Syrena** zawodzi powoli, a w pościgu i przy szybkiej jeździe na sygnale przechodzi w szybką modulację. **Strzały** różnią się zależnie od broni, z daleka zostaje głuchy huk. **Kroki** brzmią inaczej na asfalcie i na trawie. Do tego wybuchy z bliska i z daleka, zderzenia, szyby, drzwi, klakson, pisk opon, plusk, przeładowanie, deszcz i wiatr.
- **Jakość:** wszystkie pliki są w stereo (192 kb/s, silniki 160 kb/s), bez przesterowania. Strzały, wybuchy, syreny, klaksony i cudze auta słychać z tej strony, z której dochodzą (`setListener`, `panOf` w `client/js/audio.js`), a głośne dźwięki mają echo w plenerze.
- Pliki: `client/sfx/`, spis `client/js/soundBank.js` (tworzy go `tools/sounds/build.py`), opisy użyte do generowania: `tools/sounds/prompts.json`.
- **Licencja:** dźwięki poza silnikami aut i motocykli powstały na darmowym planie ElevenLabs, więc są tylko do użytku niekomercyjnego i wymagają podpisu „elevenlabs.io” (jest w Ustawienia → Dźwięk). Przed sprzedażą gry trzeba je wygenerować ponownie na płatnym planie.
- Testy: `tests/v73-dzwieki.test.js`.

### Nowości v72 – twarde auta NPC i kradzież radiowozów

- **Pieszy staje przed autem NPC** (`keepOut` w `shared/collide.js`): odstęp od blachy to 0,6 m, więc noga w wykroku i ręka z bronią nie wchodzą w karoserię. Postać traci prędkość „w głąb” auta, zamiast biec w miejscu. Auto trzeba obejść.
- **Wrak auta po wybuchu** też jest twardy dla pieszych, dopóki nie zniknie.
- **Puste radiowozy policji NPC** (tryb z ekipami) można ukraść, gdy policjanci wysiądą albo zginą (`stolen` w `server/systems/npcPolice.js`). Patrol zostaje pieszo, a po zejściu ze służby zastępuje go nowy. Porzucone auto znika po chwili.
- Auta graczy: policja wsiada do aut złodziei i odwrotnie, chyba że właściciel zamknął je kluczykami. Pojazdy misji są tylko dla złodziei.
- Testy: `tests/v72-auta-kolizje.test.js`.

### Nowości v72 – kółka napadów, rondo, drzewa na chodnikach

- **Kółko napadu mieści się w budynku** we wszystkich 17 miejscach. Każdy cel ma własny promień (`r` w `map.targets`, 3,5–5,7 m zależnie od lokalu) zamiast wspólnych 7 m, więc napad robi się w środku, a nie z ulicy. Ta sama strefa służy do sprzedaży biżuterii w lombardzie.
- **Zjazd z ronda do Słonecznej Doliny** dochodzi prosto do ulicy miasta (`SLONECZNA_RONDO` w `shared/island.js`). Rondo jest przesunięte o 19 m na zachód, na wprost ulicy.
- **Drzewa na bruku** rosną tylko w kamiennych skrzyniach, najwyżej jedno na kwartał (`pavedTrees` w `shared/map.js`, model `treeBox`). Trawniki zostają bez zmian.
- Testy: `tests/v72-kolka-rondo-drzewa.test.js`.

### Nowa muzyka w menu

- W menu i lobby gra nowy utwór „Nocny pościg” (synthwave, 100 BPM, 2:34, bez słyszalnego szwu na pętli) zamiast „Rulona”: `client/audio/nocny-poscig.mp3`. W trakcie rundy muzyka jest dalej generowana na żywo.
- Utwór powstaje w całości ze skryptu `tools/music/menu_theme.py` (bez sampli i cudzych nagrań). Zmiana tempa lub długości w skrypcie wymaga poprawienia `MENU_LOOP_SEC` w `client/js/music.js`. Testy: `tests/muzyka-menu.test.js`.

### Nowości v71 – własne klawisze
- **Ustawienia → Klawisze:** każda czynność ma dwa pola. Kliknięcie pola czeka na klawisz albo przycisk myszy (lewy: kliknij to samo pole drugi raz), Esc anuluje, Delete usuwa. „Przywróć domyślne” w tej zakładce cofa tylko klawisze.
- Ten sam klawisz może robić co innego pieszo, w aucie i w powietrzu. Gdy jest zajęty w tym samym miejscu, czynności zamieniają się klawiszami, a jeśli się nie da – pole starej czynności zostaje puste (czerwona ramka).
- Kod: `client/js/keys.js` (lista czynności, zapis w `pvz_settings.binds`). Gra pyta o czynność (`is('jump')`, `isHeld(keys, 'fwd')`), nie o klawisz. W tekstach `[E]`, `[M]`… podmieniają się same, a `‹brake›` / `‹up*›` wstawia klawisz (wszystkie klawisze) czynności.
- Na stałe: Esc, ruch myszy, strzałki na dużej mapie, cyfry i strzałki przy kamerach miejskich. Napisy wymalowane na obiektach w świecie zmieniają się od następnej gry. Testy: `tests/v71-klawisze.test.js`.

### Nowości v72 – mapa, drzwi bazy, spokojny obraz

- **Niebieska mapa:** w drugiej i następnych rundach bez odświeżenia strony mapa pod M nie dostawała rozmiaru okna, więc rysowała samo morze. Teraz `BigMap.size` pilnuje kadru, a nie tylko płótna.
- **Wyjście z bazy:** pierwsze wyjście potrafiło przyciąć grę na chwilę, a drugie [E] wciśnięte w tym czasie cofało do środka. Klient wysyła teraz stronę (`out`), serwer nie cofa, a świat przed drzwiami wczytuje się na ekranie ładowania (`warmUp`).
- **Miganie:** ramię kamery (`client/js/cameraArm.js`) wraca płynnie i nie skacze za słupkami, środek mapy cieni przesuwa się o całe piksele, zmiana rozdzielczości nie daje czarnej klatki, a zepsuty albo bardzo jasny piksel nie rozlewa się przez poświatę. Panele HUD nie rozmywają tła.
- Testy: `tests/v72-kamera-mapa.test.js`, `tests/v53-animacje.test.js`.

### Nowości v70 – broń w dłoni i powalanie

- **Broń w dłoni:** łom, pałka, kajdanki i wszystkie bronie leżą w zaciśniętej pięści, a nie przechodzą przez otwartą dłoń. Zaciśnięte dłonie i miejsca chwytu (`Grip_R`, `Grip_Gun`, `Grip_L`) są w plikach postaci (`tools/characters/real/grip.py`), a punkty na broni w `WEAPON_GRIPS` i `TOOL_GRIPS` (`client/js/weapons.js`).
- **Lekka broń** (Glock, rewolwer, taser): od v72 obie ręce wyciągnięte do przodu, lewa dłoń obejmuje prawą (`cup` w `WEAPON_GRIPS`). Cięższa oburącz przy ciele. Przeładowanie liczy `gait.js`, więc ręka naprawdę sięga do magazynka.
- **Powalanie:** upadek liczy `solveFall` w `gait.js`. Ciało pada w stronę, w którą pchnął je cios, inaczej po kuli, a inaczej po łomie. Trafiony gracz na chwilę się kuli.
- **Przechodnie:** łom i pałka przewracają na 9 s, taser na krótko; potem przechodzień wstaje i ucieka. Kula powala na dobre: ciało leży ok. 20 s, a nowy przechodzień pojawia się z dala od graczy. Ściana zasłania.
- **Obława:** powalenie przechodnia 0,3 (jak potrącenie), zastrzelenie 0,6 (`pedHit`, `pedKill` w `shared/config.js`). Policjantom nic nie grozi.
- **Policjant z tyłu:** mundur wchodzi pod pasek, więc nic nie prześwituje, a kamizelka ma u góry wycięcie przy szyi zamiast prostokątów.
- Podgląd upadków: `/dev/ruch.html?a=fall`. Testy: `tests/v70-bron-powalanie.test.js`, `tests/v53-animacje.test.js`.

### Nowości v45 – fotoradary i monitoring miejski

- **Fotoradary**: żółta obudowa na maszcie jak na polskich drogach (`client/js/speedcam.js`). Nie ma już pinezki na mapie ani napisu nad fotoradarem. Około 110 m przed każdym fotoradarem, z obu stron, stoi znak „Kontrola prędkości” z ograniczeniem do 80 km/h (`CAMERA_SIGN_DIST` w `shared/roadside.js`). Znaki przewracają się jak pozostałe.
- **Monitoring miejski**: na piętrze komendy, w pokoju monitoringu, monitory pokazują na żywo 5 kamer: Jasło (jubiler „Diament”) oraz lombardy w Skołyszynie, Gamracie, Szerzynach i Święcanach. Klawisz [E] otwiera pełny ekran: [A]/[D] albo [1–5] zmienia kamerę, [W]/[S] ujęcie (ulica lub wnętrze), [E] zamyka. Widać prawdziwych graczy, auta i przechodniów.
- **Alarm**: podczas napadu kamera dostaje czerwoną ramkę „NAPAD”, a [E] od razu otwiera właśnie ją.
- Kamery ogląda tylko żywy policjant w tym pokoju. Dopiero wtedy serwer dosyła mu graczy, pojazdy i NPC z okolicy kamery (`server/systems/cctv.js`). Położenie kamer: `shared/cctv.js`, obraz: `client/js/cctv.js`. Testy: `tests/v45.test.js`.

### Nowości v42 – drogi i zderzenia

* **Szerzyny od strony Tatr:** wjazd odchodzi prosto od obwodnicy i trafia na wprost w ulicę miasta (wcześniej wchodził ukośnie po rogu i zostawiał pusty plac asfaltu ze znakami na środku). W rogu stoją teraz domy, a podjazd jest gładki.
* **Koła** skręcają w tę samą stronę co auto.
* **Znaki, sygnalizatory i tablice** przewracają się po uderzeniu autem lub motocyklem. Pojazd nie dostaje uszkodzeń, tylko lekko zwalnia. Element wraca po 2 minutach (`roadsideRepairSec` w `shared/config.js`), a jeśli stoi na nim auto – gdy odjedzie. Latarnie, wiaty i billboardy dalej nie mają kolizji.
* **Auta NPC** zderzają się obrysem nadwozia zamiast dużego koła – można przejechać obok na styk. Wymiary: `wid` / `len` w `shared/traffic.js` i `vehicleSize` w `shared/vehicles.js`.
* Rozmieszczenie znaków jest teraz wspólne dla serwera i klienta: `shared/roadside.js`; przewracanie: `client/js/breakables.js`, `server/systems/roadside.js`. Testy: `tests/roadside.test.js`.

### Nowości v45 – autobusy PGZK Jasiel i MKS Jasło

- **Autobusy NPC** wyglądają jak na zdjęciach: biały autokar **PGZK Jasiel** (dawny niebieski) i czerwono-żółty autobus miejski **MKS Jasło** (dawny czerwony). Zielonego już nie ma. Obu przewoźników jest po równo. Bryły: `node tools/cars/buses.mjs`, napisy, paski i tablice: `client/js/buses.js`. Numery rejestracyjne są zmyślone.
- **Jubiler**: tabliczka „Salon jubilera…” z holu przebijała ścianę i było ją widać z ulicy jako ucięty napis. Usunięta; pozostałe napisy w holu widać tylko w środku.

### Nowości v43 – latanie i lotnisko na morzu

- **Uderzenia w samolot zawsze się liczą**: serwer sprawdzał kulę wokół środka samolotu, a gracz stojący tuż przy nim był w jej środku, więc cios „przelatywał”. Teraz liczy się obrys kadłuba i skrzydeł (`meleeHitsHull` w `shared/vehicles.js`). Tak samo kłódka łodzi. Cios spóźniony przez sieć też nie przepada.
- **Lotnia i paralotnia**: nurkowanie [W] rozpędza, wyrównanie [S] zamienia prędkość w wysokość, zakręt [A/D] lub myszką odbywa się przechyłem, przy ziemi opadanie samo zwalnia. Lotnia: ok. 49 km/h, w nurkowaniu do 83 km/h. Paralotnia: ok. 34 km/h, do 50 km/h. Stałe: `GLIDERS` w `shared/physics.js`.
- **Wygląd lotni**: nowe skrzydła z żaglem, szwami, listwami, linkami i nadrukiem (`client/js/gliders.js`); pilot leży pod lotnią i trzyma drążek, a pod paralotnią siedzi w uprzęży. Kamera w locie jest dalej. Podgląd: `/dev/latanie.html`.
- **Helikopter**: pochyla się i dopiero nabiera prędkości, po puszczeniu gazu szybuje, kładzie się w zakręt, płynnie rusza w górę i w dół, miękko siada, a wysokość nie skacze razem z terenem. Prędkości maksymalne bez zmian.
- **Samolot**: przechyla się w stronę zakrętu (wcześniej odwrotnie). Reszta bez zmian.
- **Lotnisko na morzu**: pas 09/27 z oznakowaniem i światłami, płyta postojowa z drogą kołowania, wieża kontroli z radarem, terminal, hangar, zbiorniki paliwa, lądowisko śmigłowca, rękaw i światła podejścia (`client/js/seaAirport.js`, układ: `AIRPORT` w `shared/map.js`). Budynki mają kolizje.

### Nowości v45 – ogrodzenia, mosty, latarnie

- **Ogrodzenia**: płoty przy domach i na farmie mają kolizje dla ludzi i aut. Na działkę wchodzi się furtką na wprost drzwi, płot można też przeskoczyć [Spacja]. Kule przelatują. Pięć rodzajów: sztachety, deski, panele, kute, żerdzie na farmie. Sklepy, lombardy i garaże stoją bez płotu. Lista odcinków: `shared/fences.js`, wygląd: `client/js/fences.js`.
- **Mosty**: po obu stronach jezdni jest chodnik z płyt i krawężnik, a pomost w fizyce jest tak szeroki jak widoczny (`BRIDGE_W` w `shared/map.js`). Barierki zatrzymują pieszych i auta.
- **Bieździadka**: pola są automatycznie przycinane do co najmniej 4 m od jezdni (`clearOfRoads`).
- **Latarnie uliczne**: ogłoszenia, kosze kwiatów, chorągwie, donice, a przy szosach ławki, krzewy, kapliczki, rowery, roboty drogowe. Bez kolizji (`client/js/street.js`).
- **Latarnia morska**: ścieżka, ławki z lunetą, kotwica, łódź, sieci, beczki, boje, maszt z flagą (`shared/lightyard.js`, te rzeczy mają kolizje).
- **Billboardy**: co trzecia tablica przy szosie albo na dachu pokazuje plakat Łysego. Pięć tablic z misji działa jak dotąd.
- Testy: `tests/fences-bridges.test.js`.

### Nowości v44 – Kombajn i skok na domek

- **Kombajn**: wysoki, chudy, czarnowłosy, w czarnych dresach i białej bluzie. Stoi na rynku w Szerzynach między straganami i daje złodziejom zlecenie [E]. Obok czeka jego pick-up z przyczepką.
- **Domek**: losowy z ok. 270 domków we wszystkich miastach, oznaczony na mapie [M]. Da się wejść do środka [E]: salon, kuchnia, sypialnia i gabinet, a w łóżku śpi domownik. Układ, przedmioty i stałe: `shared/kombajn.js`, zasady na serwerze: `server/systems/kombajn.js`, wygląd: `client/js/kombajnHome.js`.
- **Łup**: 20 rzeczy po $1000, razem dokładnie $20 000. 10 dużych (telewizor, lodówka…) nosi się pojedynczo w rękach, 6 drobnych mieści się w kieszeniach, a gotówka (też po $1000) leży w 4 z 10 schowków do przeszukania. Duże rzeczy ładuje się na pakę i przyczepkę.
- **Poziom hałasu**: chodzenie bez kucania, zahaczenie niesioną rzeczą, cios i strzał budzą domownika, bliżej łóżka szybciej. Od v54 domownik śpi czujniej: każdy hałas w domu liczy się 1,5 raza mocniej (`SENS`). Cisza i kucanie obniżają pasek.
- **Pobudka**: policja od razu dostaje zgłoszenie, drzwi są zablokowane na 25 s (`kombajnLockSec`), a z domu nic więcej się nie weźmie. Bez pobudki policja dostaje cynk po 15 z 20 rzeczy, a dom zostaje otwarty.
- **Lombard**: pick-up musi stać do 40 m od dowolnego lombardu. Sprzedaż [E] kończy zlecenie, a wszystkie pieniądze dostaje szef misji (od v74). Policjant może zabezpieczyć pick-up z łupem [E], gdy w pobliżu nie ma złodziei.

### Nowości v47 – tryby gry

Host wybiera tryb w lobby przed startem (lista: `MODES` w `shared/config.js`):

- **Tryb 1 – Zamiana stron**: czas rundy z lobby dzieli się na dwie równe połowy. Po pierwszej jest 12 s przerwy (`halfBreakSec`) i drużyny zamieniają się rolami. Druga połowa startuje od zera: mapa, misje, pieniądze i ekwipunek. Wygrywa drużyna, która na koniec swojej połowy jako złodzieje miała więcej w sejfie (wypłaty i kaucje z sejfu obniżają wynik), a przy równych kwotach jest remis. Gdy policja zamknie wszystkich, połowa kończy się wcześniej. Progu łupu nie ma; nagrody za misje i kaucja liczą się od domyślnych $100 000. Wynik meczu: `server/match.js`.
- **Tryb 2 – Złodzieje kontra złodzieje**: patrz v48 niżej.
- Tryb 3 (Klasyczny, z progiem łupu) usunięty w v69. Domyślny jest tryb 1, także w lobby testowych TEST1 i TEST2.

### Nowości v69 – obława

Każdy złodziej ma własny pasek obławy 0–5 (fioletowy, pod minimapą). Pasek ładuje się i maleje płynnie. Poziom to zaczęty odcinek paska. Wszystkie liczby: `heat…` w `shared/config.js`, logika: `server/systems/heat.js`.

- **Co podnosi:** mały napad 1 (alarm 0,6 + ucieczka z łupem 0,4), lombard i stacja 1,5, jubiler 1 za alarm i 0,2 za gablotę, misja 1 przy zgłoszeniu i 1 za sukces, plakat Łysego 0,4, powalenie policjanta 1,5 (plus do 0,5 za rany), rywala z innej ekipy 0,75, potrącenie przechodnia 0,3, odbicie z aresztu 1.
- **Kiedy maleje:** poza pościgiem, 8 s po ostatnim przestępstwie, jeden poziom na 40 s. W trakcie zgłoszonego napadu i w zgłoszonym pojeździe z misji stoi. Areszt i eliminacja zerują pasek.
- **Tryb 1:** od v77 bez obławy.
- **Tryb 2:** policja NPC nie rusza złodzieja z poziomem 0. Wyżej ściga go najwyżej 1 / 2 / 3 / 4 / 6 patroli, które coraz później odpuszczają (8–30 s bez kontaktu) i celniej strzelają. Na poziomach 4 i 5 centrala sama wysyła patrole tam, gdzie jest złodziej.
- Pod minimapą nie ma już nazwy miejsca i wysokości n.p.m. (miejsca są podpisane na samej mapie).
- Testy: `tests/v69-oblawa.test.js`.

### Nowości v57 – dłuższa gra, autobusy, traktor

- **Czas gry** w lobby można ustawić od 1 do 120 minut (`maxRoundMinutes` w `shared/config.js`), wcześniej do 30. Domyślnie nadal 30. W trybie „Zamiana stron” to czas obu połów razem.
- **Autobusy NPC się nie psują:** po zderzeniu stają na 3,5 s i jadą dalej, bez dymu, zwalniania i wybuchu. Inne auta NPC działają jak dotąd.
- **Traktor od Łysego** (także policyjny): 145 km/h po ziemi (było 160), 120 na drodze bez zmian.
- Testy: `tests/v57.test.js`, `tests/v17.test.js`.

### Nowości v55 – animacja drabiny, wsiadanie do łodzi z wody

- **Drabiny:** postać wspina się i schodzi ręka za nogą, a dłonie i stopy trafiają w prawdziwe szczeble (`solveClimb` w `client/js/gait.js`). Poza wynika z samej wysokości, więc działa w górę, w dół, w bezruchu i u innych graczy. Opis szczebli (`d, r0, rs, rail`) jest w `shared/ladders.js` – nowa drabina musi go mieć. Wejście i zejście jest płynne (`ladderStep` w `client/js/game.js`). Przy celowaniu i strzale postać bierze broń do rąk.
- **Z wody do łodzi:** pływak naciska [E] przy łodzi, podpływa do burty, wciąga się na nią i siada (`waterPose` w `client/js/boarding.js`).
- **Łódki dla każdego:** dwie na rzece i jedna przy pomoście w porcie (`map.freeBoats`, `server/systems/boats.js`), wcześniej na rzece były to tylko dekoracje. 60 km/h, 4 miejsca, bez kluczyków, dla obu drużyn. Zniszczona wraca po minucie, porzucona – po 2 minutach bez ludzi w pobliżu.
- **Łódź Ślusarza:** kłódkę da się rozbić łomem także z wody (ludzi w wodzie łom nie bije).
- Łodzie przepływają pod wysokimi mostami.
- Testy: `tests/v55.test.js`. Podgląd póz: `/dev/postacie.html?a=climb&lh=1.2`.

### Nowości v54 – napisy nad wodą, Rotex, przyczepność, ikony, strzał z lufy

- **Napisy a morze:** tafla wody jest rysowana przed innymi przezroczystymi rzeczami (`renderOrder = -1` w `client/js/world.js`), więc nie zamalowuje już napisów, szyb ani kręgów na tle morza.
- **Rotex:** droga dochodzi do placu przed sklepem (wcześniej kończyła się 11 m przed nim).
- **Przyczepność:** opony trzymają mocniej w zakrętach, a auto odrywa się od ziemi tylko wtedy, gdy skok miałby co najmniej 1,5 m (`AIR_MIN_H` w `shared/physics.js`). Próg na początku mostu nie wybija auta w górę. Przejazd Lancerem 216 km/h po wszystkich drogach w obie strony: 118 → 7 oderwań. Skoki z dużych wzniesień zostały.
- **Ikony zamiast emotek:** pliki w `client/img/icons` (rysunki Patryka: PNG, dorysowane w tym samym stylu: SVG), lista w `client/js/uiIcons.js`. W tekstach pisze się `{alarm}`, `{paczka}` itd.
- **Strzał z lufy:** pocisk, smuga i błysk zaczynają się na końcu lufy, także u innych graczy. Gdy lufa wchodzi w ścianę, serwer liczy tor od tułowia, więc nie da się strzelać przez mur.
- Testy: `tests/v54.test.js`.

### Nowości v53 – naturalne animacje postaci

- **Ruch liczony na bieżąco** zamiast sztywnych klipów: chód, trucht, sprint, kucanie, skok i lądowanie, stanie z oddechem i przenoszeniem ciężaru. Kroki pasują do prędkości, stopy nie ślizgają się, a ręce i biodra pracują razem z nogami. Dotyczy policji, wszystkich ekip złodziei i przechodniów.
- **Broń:** w ruchu opuszczona, przy strzale i celowaniu (PPM) od razu wraca na linię wzroku. Dłonie prowadzi kierunek lufy, nie tułów. Pistolet trzymany oburącz na wyciągniętych rękach.
- **Bez kręcenia się:** cała poza powstaje od zera w każdej klatce, więc nic się nie sumuje. Klatka i głowa patrzą przed siebie, skręcają tylko biodra i nogi; przy obrocie w miejscu stopy dostawiają się krokami.
- Wsiadanie, upadek i wstawanie przechodzą płynnie.
- Kod: `client/js/gait.js` (chód), `client/js/rig.js`. Podgląd na żywo: `/dev/ruch.html?a=run&gun=rifle`. Testy: `tests/v53-animacje.test.js`.

### Nowości v52 – optymalizacja

- **Obraz rysowany raz na klatkę.** Na jakości „Wysoka” scena i cienie powstawały dwa razy, teraz raz (`client/js/postfx.js`). Cieniowanie zakamarków liczy się w połowie rozdzielczości.
- **Uproszczone modele z daleka:** auta, ludzie i wyposażenie ulic mają drugą, lżejszą wersję (`client/js/lod.js`, odległości `carLod`, `pedLod`, `propLod` w `client/js/perf.js`). Każde auto z daleka to ok. 2400 trójkątów w 2 częściach (autobus ok. 3800). Nowe rzeczy na ulicach potrzebują takiej wersji w `client/js/street.js`.
- **Czarne szyby** w autach wróciły. Ludzi i wnętrze widać dopiero przez wybitą szybę lub otwarte drzwi. Wsiadanie, wybijanie szyb i zasady trafiania są takie jak w v51.
- **Mniej drobiazgów w miastach:** ogłoszenia i kosze kwiatów na latarniach, kosze, słupki i część kontenerów. Ile zostaje, ustawia `KEEP` w `shared/street.js` (wspólne dla serwera i klienta, więc hitboxy się zgadzają). Ławki, donice, przystanki, latarnie i światła zostają.
- **Wnętrza budynków** powstają podczas ładowania, a nie w trakcie gry. Ładowanie jest trochę dłuższe, a gra od startu zajmuje ok. 165 MB pamięci więcej, za to nie przycina przy podchodzeniu do budynków.
- **Jakość „Auto”** może też obniżyć rozdzielczość obrazu 3D (najniżej do 70%), gdy gra spada poniżej 45 FPS.
- Pomiar (`tools/perf/bench.cjs`), trójkąty na klatkę w centrum Jasła: Wysoka 4,06 → 1,59 mln, Średnia 2,03 → 1,32 mln, Niska 1,18 → 0,76 mln. Testy: `tests/v52-optymalizacja.test.js`.

### Nowości v51 – fale, wsiadanie i wybijane szyby

- **Fale** na morzu i mniejsze na rzekach. Fala kołysze łódką, hamuje ją lub popycha, a przy dużej prędkości łódź podskakuje i uderza o wodę. Na fali unoszą się też pływacy, zalane auta i zacumowane łodzie. Wszyscy gracze widzą te same fale (`shared/waves.js`, czas rundy), taflę rysuje `client/js/water.js`.
- **Ludzie w środku:** auta i wywrotka mają wnętrze i otwierane przednie drzwi. Ludzi widać za sterami łodzi, a w autach przez wybitą szybę lub otwarte drzwi (od v52 szyby są znów czarne). Śmigłowiec, samolot i autobusy zostają z ciemnymi szybami.
- **Wsiadanie:** postać podchodzi do drzwi, otwiera je i siada, a na łódź wskakuje. Trwa to około sekundy i dopiero potem da się ruszyć (`client/js/boarding.js`).
- **Szyby:** przeciwnika w aucie można trafić przez szybę. Pierwsza kula ją wybija i zadaje połowę obrażeń (`glassDamage`), kolejne przez wybite okno zadają pełne. Blacha nadal chroni, taser i broń biała przez szybę nie działają. Ludzi na łodzi da się trafić wprost.
- Miejsca i szyby: `CABINS` w `shared/vehicles.js`. Modele: `tools/cars`, `tools/wywrotka`. Podgląd: `/dev/auta.html`. Testy: `tests/v50-szyby.test.js`.

### Nowości v50 – salon samochodowy i wskakiwanie na rzeczy

- **Nowy salon samochodowy w Jaśle** zastąpił stary i stoi na większej działce w centrum: przeszklona hala z dwoma obrotowymi podestami, lada, biuro i serwis z podnośnikiem, a przed budynkiem plac z autami, tablicami cen, flagami i pylonem. Ceny na tablicach pochodzą z `shared/vehicles.js`.
- **Wskakiwanie [Spacja]:** auta na placu i podeście, skrzynie, bele, niskie meble, ławki, kosze, kontenery, donice, szafki, niskie skały. Najwyżej ok. 1,6 m nad miejscem odbicia. Ze środka rzeczy można skakać dalej, a zejście z krawędzi to zwykły upadek.
- **Hitboxy dla pieszych:** latarnie, znaki, sygnalizatory, wiaty, słupy ogłoszeniowe, paczkomaty, stojaki, słupki, billboardy, fotoradary, płot portu, słupy energetyczne. Leżący znak nie blokuje. Auta przez drobne rekwizyty nadal przejeżdżają, żeby ruch uliczny się nie klinował.
- **Dla wszystkich (auta i kule też):** kominy, wiatrak oraz filary, dystrybutory i pylon Orlenu.
- Kod: `shared/salon.js`, `client/js/salon.js`, `client/js/salonRoom.js`, `shared/street.js` (ustawienie rekwizytów i bryły), `standAt` w `shared/map.js`. Testy: `tests/salon-skakanie.test.js`.

### Nowości v50 – zakupy liczą się do zarobionych pieniędzy

- We wszystkich trybach wynik złodziei to **zarobione = sejf + zakupy** w salonie i sklepie z bronią (pojazdy, broń, przedmioty, magazynki). Od niego zależy wynik połowy i wygrana ekipy.
- Kupujący traci gotówkę i nie może jej wydać ponownie. Do wyniku wchodzi kwota naprawdę zapłacona, po zniżce. Zakupy policji, tuning, przelewy i kaucje się nie liczą.
- Kod: `pay` w `server/systems/economy.js`, `teamEarned` w `server/game.js`. Testy: `tests/v50-zakupy.test.js`.

### Nowości v49 – nowy wygląd menu i lobby

- **Tło menu to scena z gry:** nocny pościg na ulicy w Skołyszynie z modelami policjantów, złodzieja, radiowozów i śmigłowca. Syreny błyskają, pada deszcz, scena lekko rusza się za myszą. Osobna scena jest za oknem lobby.
- **Pasek boczny** z pseudonimem i pozycjami: Utwórz lobby, Dołącz do gry, Ustawienia, Sterowanie. W lobby pokazuje kod.
- **Lobby:** te same tryby i zasady, nowe karty trybów, strzałki przy czasie i progu łupu, portrety drużyn i ekip z modeli gry.
- **Ustawienia, menu gry, sklepy, ekwipunek, przerwa i podsumowanie** mają tę samą neonową ramkę. Jakość grafiki jest teraz tylko w Ustawienia → Obraz.
- Style: `client/menu.css`. Obrazy powstają ze sceny `client/dev/menu-tlo.html` poleceniem `node tools/menu/render.cjs`.

### Nowości v48 – złodzieje kontra złodzieje

- **Ekipy** (`CREWS` w `shared/config.js`): host wybiera 2 albo 3. *Kaptury* mają bazę po lewej (Baza #2), *Skóry* po prawej u góry (Baza #1), *Dresy* po prawej na dole (Baza #3, tylko przy 3 ekipach; przy 2 jest zamknięta). Każda ekipa ma własny model postaci, kolor na mapie i osobny sejf. Do cudzej bazy ani do komendy nie da się wejść.
- **Wygrana**: po czasie wygrywa ekipa z największą kwotą w sejfie, równe sejfy to remis. Gdy zostanie jedna ekipa, wygrywa walkowerem.
- **Rywale**: można do nich strzelać. Dobicie powalonego daje 30% gotówki, którą miał przy sobie. Powalony wraca do swojej bazy po 10 s (`crewDownedSec`); aresztu i kaucji nie ma.
- **Misje i napady** są wspólne. Zlecenie należy do ekipy, która je wzięła, reszta czeka albo przeszkadza. Artura, Łysego i Rotex ekipa, która je zrobiła, może powtórzyć po 15 min, a pozostałe ekipy już po 30 s (`server/systems/crews.js`).
- **Policja NPC** (`server/systems/npcPolice.js`): 4 radiowozy przy 2 ekipach i 6 przy 3, po dwóch policjantów. Dostaje te same zgłoszenia co gracze-policjanci: alarmy napadów, misje i fotoradary. Jedzie ulicami na sygnale, ściga, wysiada i strzela. Policjantów i radiowozy można zniszczyć; nowy patrol wyjeżdża z komendy po 45 s (`npcPoliceRespawnSec`). Trop gubi po 15 s bez kontaktu albo gdy złodziej wjedzie do swojej bazy.
- Modele: `client/models/thief_skory.glb` i `thief_dresy.glb` z `tools/characters/real/crews.py`. Testy: `tests/v48.test.js`.

### Nowości v67 – strefy trafień i pancerz

- **Obrażenia zależą od miejsca trafienia:** głowa ×3 (do v78 ×2), tułów ×1, ręce i nogi ×0,5 (`hitZones` w `shared/config.js`). Dotyczy wszystkich strzałów, także policji NPC i ludzi za szybą auta. Strzelba i obrzyn liczą każdą śrucinę osobno. Pałka i łom zadają zawsze tyle co w tułów, bo cios sam szuka celu.
- Duży hitbox zostaje: pocisk, który przeszedł tuż obok ciała, liczy się jak trafienie w rękę lub nogę. Położenie głowy i tułowia w każdej pozie jest w `shared/hitzones.js`, a test porównuje je z modelami.
- **Trafiasz w to, co widzisz:** klient wysyła chwilę, z której rysuje postacie (`vt`), a serwer cofa pieszych do tego miejsca, najwyżej o `viewLagMax` 0,5 s. Pojazdy liczą się jak dotąd.
- Znacznik trafienia: głowa – większy i czerwony z wyższym dźwiękiem, ręka lub noga – mniejszy i blady.
- **Pancerz (+50 HP)** za 2000 $ u kwatermistrza i magazyniera, dla obu drużyn. Zakłada się od razu, nie zajmuje miejsca w ekwipunku, a obrażenia zabierają najpierw jego. Od v78 można mieć dwa (100 HP). Przepada po powaleniu, śmierci, wybuchu auta i w areszcie. Na ekranie to niebieski pasek pod zdrowiem.
- Testy: `tests/v67-strefy-pancerz.test.js`.

### Nowości v68 – łódki

- **Obie łodzie płyną 110 km/h** (wcześniej 60 i 80) i szybciej się rozpędzają. Płynąc pod falę, traci się około 10 km/h.
- **Skoki na falach:** kadłub ma wyporność i masę, więc z grzbietu fali wylatuje, leci dziobem za torem lotu i siada z pluskiem. Pod falę skacze najwyżej (do ok. 2 m, `BOAT_HOP`), na rzece ledwo podskakuje. W powietrzu gaz i ster nie działają. W zakręcie łódź lekko się ślizga. Skoki widzą też inni gracze.
- **Brzeg zamiast niewidzialnej ściany:** łódź wjeżdża na płyciznę i ląd, po kilkunastu metrach staje i boksuje, a gaz już jej nie ruszy. **[S]** powoli ściąga ją z powrotem do wody. Pomosty, pas na morzu, budynki i urwiska (powyżej ok. 50°) dalej zatrzymują od razu.
- Kod: `stepBoat` w `shared/physics.js`. Testy: `tests/v68-lodki.test.js`.

### Nowości v67 – odnawianie misji

- **Każda misja wraca 15 min po sukcesie i 7 min po porażce** (`missionCooldownSec`, `missionFailSec` w `shared/config.js`): Ślusarz, Artur, Łysy, Rotex i Kombajn. Artur, Łysy i Rotex nie są już „raz na rundę”.
- Po przerwie wszystko wraca na miejsce: Artur do szopy, nowa wywrotka i dostawczak, puste billboardy. Zniżka za Artura się nie sumuje.
- Okna misji i podpowiedzi pokazują czas w minutach i sekundach. Testy: `tests/v67-misje-czas.test.js`.

### Nowości v68 – wsiadanie, wysiadanie i wyskok z auta

* **Bieg do drzwi:** [E] przy aucie, motocyklu albo helikopterze nie przenosi już postaci. Biegnie ona dookoła auta do swoich drzwi i dopiero tam zaczyna się wsiadanie (`client/js/doorRun.js`). To zwykły ruch gracza: inni go widzą i mogą go trafić. Własny ruch (WASD, Spacja, C) albo drugie [E] przerywa bieg. Gdy drzwi są zastawione, postać wsiada drugimi i przesuwa się przez fotele.
* **Wysiadanie:** drzwi się otwierają, postać wysuwa się z fotela, staje obok auta i drzwi się zamykają. Kierowca wysiada z lewej, pasażer z prawej, a gdy jest tam ściana albo inne auto – drugą stroną, z tyłu lub z przodu. Motocykl i traktor też mają zsiadanie i wsiadanie.
* **Wyskok z jadącego auta** (od 18 km/h, także pasażer): postać koziołkuje i wytraca pęd, podpowiedź pokazuje, ile zdrowia to kosztuje. Obrażenia: 50 km/h ≈ 9, 100 ≈ 30, 150 ≈ 62, 200 ≈ 105 HP (najpierw schodzi pancerz). Wzory: `shared/bail.js`.
* **Auto toczy się dalej** i staje: z 50 km/h po ok. 14 m, ze 100 km/h po ok. 45 m (`server/systems/coast.js`). Po drodze zderza się ze ścianami i autami, potrąca przechodniów i przeciwników, a w głębokiej wodzie zalewa silnik.
* Testy: `tests/v68-wyskok.test.js`.

### Nowości v66 – przechodnie

- **Realistyczniejsi przechodnie i postacie z misji**: prawdziwe sylwetki, twarze, włosy, ubrania i buty zamiast prostych brył. Są 4 sylwetki, różne stroje, fryzury, wiek, wzrost i dodatki,
  więc ludzie na ulicy się nie powtarzają.
- **Spojrzenie na gracza**: część przechodniów odwraca głowę, gdy przechodzisz obok (do 7 m).
- **Bez dodatkowego obciążenia**: jedna osoba to nadal jedno rysowanie i podobna liczba trójkątów co wcześniej, z daleka działa uproszczona wersja (ok. 5 razy mniej trójkątów).
- Model `client/models/civ.glb` buduje `tools/characters/real/civ.py` (dane MakeHuman, CC0), postać składa `client/js/people.js`. Podgląd: `/dev/postacie.html`. Testy: `tests/v66-przechodnie.test.js`.

### Nowości v72 – angielskie napisy i nowe ikony

- **Napisy na modelach i w świecie gry są zawsze po angielsku**, także przy polskim języku gry: szyldy, znaki, plakaty, bazy, kamizelki. Menu, mapa, podpowiedzi i podpisy postaci zależą od języka gracza (`trWorld` w `client/js/tr.js`).
- **Komenda**: „Industrial Street Police Department” na bramie i nad wejściem.
- **Nowe ikony** jubilera, policji, salonu i sklepu z bronią (obrazki Patryka).
- **Autobusy** bez nazw przewoźników; na wyświetlaczu jest numer linii i miasto.
- **Jubiler**: dłuższy szyld, napis zawsze mieści się w ramce, a tablica nad wejściem nie chowa się w ścianie wieży.
- Napis na kamizelce zmienia `tools/characters/real/label.py`, bez budowania całej postaci.

### Nowości v70 – auta NPC ruszają ze świateł

- **Koniec zatorów na zawsze** (`shared/npcsim.js`): dwa skrzyżowania oddalone o kilkanaście metrów (`isLink` w `shared/traffic.js`) działają jak jedno. Auto wjeżdża dopiero, gdy może przejechać oba, więc dwa auta nie stają już naprzeciw siebie w środku. Na takim odcinku nie ma sygnalizatora ani znaków, są tylko na wjazdach.
- **Kolejka i ronda**: o wjeździe decyduje pierwsze auto w kolejce, a na rondzie jedzie to, które jest dalej z przodu (`goesFirst`). Auto zatrzymane przed skrzyżowaniem przez pieszego albo gracza po 6 s oddaje wjazd innym.
- **Auta NPC są twarde dla pieszych**: postać nie wejdzie do środka (`pushFromCar` w `shared/collide.js`).
- **Mocniejsze auta** (od 32 000 $) mają ok. 15–20% więcej wytrzymałości, tabela w „Nowości v59” jest aktualna.
- Testy: `tests/v70-auta-npc.test.js`.

### Nowości v69 – auta stają za sobą

- **Światła, skrzyżowania i przystanki**: gdy przed linią stoi już auto (gracza, rozbite albo radiowóz), auto NPC staje za nim i czeka. Wcześniej zjeżdżało na przeciwny pas i stawało obok. Gdy ma wolną drogę, nadal je omija (`leadBefore` w `shared/overtake.js`). Drugi autobus na przystanku staje za pierwszym.
- **Radiowozy NPC** (tryb z ekipami): przy końcu pościgu hamują przed autem z przodu, także na zjeździe i na lewym pasie, a w zatorze nie przenikają przez auta po 3 s. Gdy cel jest blisko, policjanci wysiadają i biegną (`ahead`, `mind` w `server/systems/npcPolice.js`).
- Testy: `tests/v69-stawanie.test.js`.

### Nowości v64 – auta, salon i roślinki

- **Auta NPC omijają przeszkody** (`shared/overtake.js`, `shared/npcsim.js`): stojące auto objeżdżają drugim pasem, gdy nic nie jedzie z naprzeciwka. Przed pieszymi nadal hamują, a kolejki na światłach nie wyprzedzają. Po stłuczce ruszają po 0,6–2 s.
- **Przód autobusu** nie miga z daleka: w modelu z daleka lakier jest cofnięty o 11 cm (`inset` w `client/js/assets.js`), bo wcześniej przebijał przez szybę.
- **Krzewy, żywopłoty i donice** mają liście takie jak drzewa (`client/js/shrubs.js`) i jest ich mniej. Kwiaty mają łodygi.
- **Salon samochodowy**: bez własnych latarni, flag, słupków, kosza i części mebli. Światło dają latarnie miejskie.
- **Wrak w bazie złodziei** (`client/js/wreck.js`) to prawdziwy model auta: rdza, jedno koło, pustaki, otwarte drzwi, wybite szyby.
- **Farma** (`client/js/farm.js`): nowy kombajn i nowy traktor z przyczepą.
- Testy: `tests/v64-omijanie.test.js`, `tests/v64-wyglad.test.js`.

### Nowości v51 – ładniejsza mapa pod M i minimapa

- **Nowy wygląd** obu map: rzeźba terenu z cieniem, plaże i płycizny, warstwice, drzewa, pola, drogi z pasami, mosty, ronda, bloki i dachy budynków. Rysunek powstaje z danych świata (`shared/map.js`), więc zmianę miejsca budynku od razu widać na mapie.
- **Duża mapa [M]**: kółko myszy przybliża w miejscu kursora, przeciąganie albo strzałki przesuwają, dwuklik i przyciski +/− też przybliżają. Są przyciski „Pokaż mnie” i „Cała wyspa”, legenda i podziałka. Z bliska widać nazwy sklepów. Podczas oglądania mapy kursor jest wolny, a WSAD dalej działa.
- **Minimapa**: ostrzejszy obraz, klawisze + i − zmieniają zasięg (320, 520 albo 850 m, zapamiętywany).
- Kod: `client/js/mapBase.js` (kafelki terenu), `mapView.js` (kadr), `bigMap.js` (okno), `Hud.drawMap` (ikony, trasy, gracze). Testy: `tests/mapa.test.js`.

### Nowości v50 – przyczepka Kombajna i jazda na jednym kole

- **Przyczepka ma własną fizykę** (`shared/trailer.js`): wisi na haku, w zakręcie ścina, na ręcznym i na mokrym zarzuca tyłem. Przy cofaniu skręca w drugą stronę niż auto i bez kontry się składa – wtedy trzeba podjechać do przodu. Cofanie z nią jest wolniejsze (do ok. 13 km/h).
- Zderza się ze ścianami, słupami i autami, kosi znaki, a inni nie przejadą przez nią na wylot. Ruch liczy klient kierowcy, serwer pilnuje kąta, reszta graczy dostaje go w snapshocie.
- **Łup na pace** pochyla się i podskakuje razem z autem (wcześniej zawsze leżał poziomo i na podjazdach wisiał w powietrzu). Rzeczy są ułożone na nowo tak, że się nie przenikają; koła przyczepki stoją na asfalcie, a nie w nim.
- **Jedno koło (motocykle):** Shift + W powyżej ok. 11 km/h. Shift trzeba puszczać na chwilę, żeby złapać równowagę; przytrzymany za długo kończy się wywrotką (utrata pędu i kilka punktów wytrzymałości). Hamulec szybko opuszcza przód, a w górze motocykl słabiej skręca. Ustawienia: `wheelie()` w `shared/physics.js`.

### Nowości v56 – nowe auta, szyby w drzwiach, graffiti

- **Karoserie** 12 aut są zrobione od nowa. Każda to jedna gładka bryła, w której szyby, światła, grill i plastiki są wycięte równo z blachą, więc dach i nadkola nie wystają. Lancer i Fiesta zachowały kształt ze zdjęć i dostały nowe koła oraz drzwi.
- **Materiały:** lakier z drobinkami i odbiciami nieba, kurz przy progach, chrom, plastik, guma i tapicerka. Rysuje je kod (`carPaint` w `client/js/assets.js`), bez plików z obrazkami. Rusty Hatch w fabrycznym kolorze ma rdzę, a po przemalowaniu lśni jak inne auta.
- **Otwarte drzwi** mają ciemną szybę widoczną z obu stron, ramkę, grubość i tapicerkę.
- **Graffiti:** napis był rysowany drugi raz po wczytaniu czcionki i za każdym razem przesuwał się na obrazku. Teraz jest cały i pojedynczy.
- **Wydajność:** 12 aut ma ok. 10–14 tys. trójkątów (wcześniej 10–12 tys.), Lancer i Fiesta ok. 12–13 tys. zamiast 20–23 tys. Lekkie wersje aut z daleka powstają same z nowych modeli.
- Po zmianie nadwozia trzeba od nowa zmierzyć wysokość dachu (`CABINS.roof` w `shared/vehicles.js`). Podgląd aut: `/dev/auta.html`. Testy: `tests/v56.test.js`.

### Nowości v66 – parking w Jaśle i poprawki ulic
* **Parking przy południowym wjeździe do Jasła** w miejscu pustego placu asfaltu: 34 miejsca, wjazd od szosy i wyjazd na północ, wysepka z drzewami, latarnie, parkomat, znaki „P” i 10 zaparkowanych aut z kolizjami (układ: `shared/parking.js`, wygląd: `client/js/parking.js`).
* **Asfalt z tyłu Jasła:** misa jeziora pod Szerzynami obniżała grunt pod miastem nawet o 1,2 m, więc postać i auta wchodziły w ulicę. To samo naprawione na północnym brzegu Skołyszyna (tam do 3,5 m). Jeziora i plaże nie ruszają już gruntu pod miastami, bazami i placami.
* Przed bramą garażu z wywrotką w Święcanach nie ma już znaku.

### Nowości v65 – drogi, góry i jeziora
- **Mosty bez progu**: grunt przed każdym mostem sięga wysokości jezdni (przyczółki w `buildHeight`), więc na drodze na latarnię nie ma już uskoku ani pęknięcia.
- **Zakończenia dróg** (`client/js/roadEnds.js`): szosa wchodząca do miasta albo na plac (Orlen, Rotex, parking przy kraterze) rozszerza się łukami, ślepa droga kończy się półkolem, a asfalt miast i placów ma zaokrąglone narożniki.
- **Jeziora** (`LAKES` w `shared/island.js`): jedno na początku Dopływu Klonowego (zamiast skarpy pod Szerzynami jest zwykły stok), drugie w górach za Rotexem. Można w nich pływać, auto w wodzie ma zalany silnik.
- **Góry za Rotexem** (`HILLS`): szczyty do ok. 110 m, niższe niż Tatry.
- Na błotnistej drodze na Kopaninach nie rośnie trawa.
- Podgląd wyspy bez uruchamiania rundy: `/dev/swiat.html`. Testy: `tests/drogi-jeziora.test.js`.

### Nowości v66 – zderzenia i rozbijanie rzeczy

* **Obrys zamiast koła** (`shared/collide.js`): auto zderza się prostokątem o prawdziwych wymiarach, więc staje na zderzaku, a nie metr przed ścianą. Impuls działa w punkcie styku: cios w róg obraca auto, cios w środek tylko je pcha. Po mocnym zderzeniu opony na chwilę tracą przyczepność (`s.kick`).
* **Auto w auto:** liczy się masa i miejsce uderzenia. Zaparkowane auto się zsuwa (`slideStep`, ten sam wzór na serwerze i u kierowcy), uderzony gracz dostaje pchnięcie (wiadomości `push` → `bump`), auta NPC odlatują zgodnie z masą i popychają następne, autobus prawie nie drgnie. Pojazdów misji nie da się zepchnąć.
* **Rozbijanie** (`shared/smash.js`, progi i masy: `SMASH` w `shared/street.js`, płoty: `FENCE`): przęsła płotów, latarnie, ławki, kosze, donice, hydranty (tryska woda), skrzynki, rowery, słupki. Za wolno = rzecz zatrzymuje auto. Wszystko wraca po 2 minutach (`roadsideRepairSec`). Wiaty, słupy ogłoszeniowe, gabloty, billboardy i słupy energetyczne są twarde.
* Testy: `tests/v66-zderzenia.test.js`.

### Nowości v64 – kursor, suwaki, cios i wsiadanie

- **Kursor znika od razu po starcie rundy**, zanim przeglądarka pozwoli przechwycić mysz. Wraca przy oknach (sklep, mapa, menu, ustawienia).
- **TEST2:** najdroższe auto drużyny (teraz Wicher) czeka od startu w garażu za darmo.
- **Suwaki i przełączniki:** biały uchwyt jest ukośny, tak jak tło.
- **Jeden cios zamiast dwóch:** własny cios nie zaczyna się drugi raz po odpowiedzi serwera, a ręka po ciosie spokojnie wraca do wymachu przy chodzeniu.
- **Wsiadanie bez obiegania auta:** postać od razu otwiera drzwi swojego fotela i wsiada.
- Testy: `tests/v64.test.js`.

### Nowości v66 – zwolnienie na koniec, lasery i zgłoszenia

- **Ostatnie 5 sekund gry** (`endSlowSec` w `shared/config.js`): świat powoli zwalnia razem z animacjami, a auta, motocykle i łodzie hamują do zera. Dotyczy końca czasu (także każdej połowy) i zamknięcia wszystkich złodziei w areszcie. Walkower kończy grę od razu. Wzór jest w `shared/slowmo.js`; klient ma zegar świata `gameSec()`, serwer zwalnia NPC. Liczniki napadów i misji idą normalnie.
- **Lasery u jubilera** działają na policjanta tak samo jak na złodzieja: −10 HP i powrót na początek korytarza.
- **Zgłoszenia policji znikają**, gdy akcja się skończy: wpis na liście, znacznik na mapie i czerwony słup (`src` w alarmie, `end` w wiadomości końcowej), także po próbie odbicia z aresztu. Panel „Napad na jubilera” wisiał do 10 minut, aż do uzupełnienia gablot; teraz gaśnie, gdy w wieży nie ma już złodziei. Następna rozbita gablota to nowy alarm.
- Testy: `tests/v66-koniec-jubiler.test.js`.

### Czat głosowy
- **Dwa kanały, klawisz trzeba przytrzymać:** `V` = drużyna (albo ekipa), słychać z każdej odległości; `Z` (do v73 `X`) = wszyscy w pobliżu, także przeciwnicy. Do 5 m pełna głośność, potem coraz ciszej, od 50 m cisza (`shared/voice.js`). W lobby, w przerwie i na wynikach „w pobliżu” słyszą wszyscy.
- **Ustawienia → Głos:** włącznik, mówienie po wciśnięciu klawisza albo stale włączone (z wyborem kanału), wybór mikrofonu z podglądem poziomu, głośność rozmów.
- Kto mówi, widać nad panelem broni (w lobby w lewym dolnym rogu).
- **Jak to działa w prywatnym lobby:** dźwięk idzie bezpośrednio między przeglądarkami (WebRTC, `client/js/voice.js`), serwer tylko pomaga się połączyć (`server/voice.js`). O odbiorcach decyduje nadawca, więc przeciwnik nie dostaje rozmów drużyny. Gracze połączeni bezpośrednio mogą technicznie poznać swoje adresy IP.
- Mikrofon wymaga strony z `https://` albo `localhost`.
- **Gdy ktoś nie może się połączyć** (np. internet mobilny), potrzebny jest serwer pośredniczący TURN. Wystarczy ustawić na serwerze zmienne `TURN_URL` (kilka adresów po przecinku), `TURN_USER` i `TURN_PASS`. Te dane trafiają do przeglądarek graczy.
- **Publiczne lobby:** dźwięk (Opus, paczki po 60 ms) idzie przez serwer gry tym samym WebSocketem, a serwer nie przekazuje tam opisów połączeń WebRTC, więc obcy nie poznają swoich adresów IP. O odbiorcach decyduje serwer (`audio` w `server/voice.js`; w przeglądarce `client/js/voiceRelay.js` i `client/js/voiceWorklet.js`). Klawisze i kanały są te same. Potrzebny jest Chrome lub Edge 94+, Firefox 130+ albo Safari 26+; w starszej przeglądarce przy próbie mówienia jest komunikat. `TURN_URL` dotyczy tylko prywatnych lobby.
- **Wyciszanie:** Ustawienia → Głos → „Wycisz gracza” przy nicku. Działa tylko u siebie, w obu rodzajach lobby.
- Testy: `tests/voice.test.js`, `tests/glos-publiczne-lobby.test.js`.

### Nowości – rekwizyty z fakturą, pomost przy latarni, Spokojna Farma

- **Proste bryły zastąpione dokładniejszymi modelami:** bele i kostki słomy, skrzynie, beczki, hałda żwiru, namiot i ognisko, silos, wiatrak, latarnia morska, kominy, słupy i billboardy, a w porcie hangar, kuter, sieć i lampy. Kod: `client/js/props.js`.
- **Bez dodatkowego obciążenia:** wszystko korzysta z jednego materiału i jednego obrazka faktur rysowanego w kodzie (`client/js/propKit.js`), więc scala się w kilka siatek.
- **Pomosty** (przy latarni i w porcie): barierka i pale nie stoją już w poprzek przejścia, nie ma dziur między deskami, a przez barierkę, pale i pachołki nie da się przejść. Wygląd i kolizje biorą położenie z jednego miejsca (`shared/pier.js`).
- **Kładka na Mokradłach** była zakopana w ziemi. Leży teraz na wierzchu i ma stopień od strony chaty.
- **Leśna Osada to teraz Spokojna Farma** (po angielsku Quiet Farm).
- Testy: `tests/rekwizyty.test.js`.

### Nowości v62 – stopy na ziemi, a nie w ziemi

- **Postacie nie toną już w chodnikach, asfalcie i placach.** Fizyka liczy wysokość gruntu, a nawierzchnie są rysowane 2–25 cm wyżej. Gra odczytuje teraz tę wysokość z narysowanych siatek i stawia na niej graczy, policję NPC, przechodniów, postacie od misji i Artura. Krawężnik pokonują płynnie.
- To tylko obraz: ruch, trafienia i serwer działają bez zmian.
- Kod: `client/js/drawnGround.js`, `floorLift()` w `client/js/game.js`, test `tests/v62.test.js`.

### Nowości v61 – bez menu na starcie rundy

- **Menu gry nie wyskakuje po wczytaniu rundy.** Od razu widać świat i można się rozglądać myszą; pierwszy klawisz ruchu albo kliknięcie przechwytuje kursor. Esc otwiera menu tak jak dotąd.
- Kod: `freeLook` w `bindInput()` (`client/js/game.js`), test `tests/v61.test.js`.

### Nowości v63 – ceny broni, słabszy tuning, walka z bliska

- **Tuning silnika:** +5 / +10 / +15% prędkości (było +7 / +14 / +22%). Ceny i przyspieszenie bez zmian.
- **Motocykle:** Patrol Scout i Street Rat 125 km/h za $3 000, Outlaw Chopper $13 000.
- **Broń:** pistolet maszynowy $13 000, karabin złodziei $18 000, snajperka $18 000, strzelba policji $4 500, karabinek policji 15 obrażeń (7 trafień, jak karabin złodziei).
- **Pałka** jest darmowa i policjant ma ją od startu na pasku [4].
- **Walka z bliska:** pałka zadaje 25 obrażeń (4 ciosy), łom 20 (5 ciosów). Cios trafia najbliższego przeciwnika przed graczem (ok. 3,2 m, 55° w każdą stronę), także na stoku i kucającego; ściany i auta zasłaniają (`meleeHit` w `server/systems/combat.js`). Testy: `tests/ceny-walka.test.js`.

### Nowości v60 – wypukłe lampy i grille w autach

- **Prawdziwa głębokość zamiast płaskich plam:** reflektory i tylne lampy wystają z blachy, mają w środku wypukłe żarówki w chromowanych pierścieniach. Grill to wystająca ramka, wgłębienie i osobne listwy. Wloty powietrza i halogeny są wpuszczone w zderzak, a listwy boczne i odblaski mają grubość.
- **Wszystkie 17 nadwozi**, także auta w ruchu ulicznym. Z daleka nadal rysuje się lekka wersja (ok. 2400 trójkątów), z bliska auto ma teraz ok. 14–20 tys. trójkątów.
- **Naprawiona dziura w szybie** przy środkowym słupku w kilku autach (ginął tam trójkąt przy upraszczaniu siatki).
- Kod: `lift`, `lamp` i `bar` w `tools/cars/cars.mjs`, `paneEdges` w `tools/cars/lib.mjs`, test `tests/v60.test.js`.

### Nowości v59 – porządek w autach, Wicher, nowe ceny

- **Usunięte:** Heist Van i osobny Lancer (Szerszeń) w obu drużynach (`t_heist`, `t_shadow`, `p_lancer`).
- **Zamiana modeli:** Getaway Sedan i Patrol Sedan mają model Lancera, Iskra (Fiesta) jest autem ze średniej półki, a Muscle Bandit wszedł na miejsce Lancera. Rusty Hatch ma nowy model starego hatchbacka (`astra`).
- **Wicher** (`p_wicher`, `t_wicher`): fioletowe coupe ze zdjęć Patryka, bez znaczków, najszybsze i najdroższe auto. Stoi na podeście w salonie.
- **Ceny i osiągi** wszystkich aut ustawione od nowa. Zasada: droższe auto zawsze jest w czymś lepsze od każdego tańszego (pilnuje tego `tests/v59.test.js`).

| Auto | Cena | km/h | Przysp. | Skręt | HP | Miejsca |
|---|---|---|---|---|---|---|
| Patrol Compact (P) | darmowy | 120 | 5.8 | 0.78 | 160 | 2 |
| Patrol Sedan (P) | 14000 | 150 | 7.2 | 0.73 | 210 | 4 |
| Van Tactical (P) | 20000 | 125 | 5 | 0.48 | 340 | 8 |
| Iskra (P) | 28000 | 172 | 9 | 0.84 | 165 | 4 |
| SUV Enforcer (P) | 32000 | 145 | 6.5 | 0.56 | 440 | 4 |
| Pursuit Coupe (P) | 38000 | 188 | 9.8 | 0.74 | 210 | 2 |
| Taran 4x4 (P) | 42000 | 165 | 8 | 0.6 | 350 | 4 |
| Interceptor GT (P) | 58000 | 208 | 11 | 0.68 | 260 | 2 |
| Wicher (P) | 80000 | 225 | 12 | 0.74 | 240 | 2 |
| Rusty Hatch (Z) | darmowy | 115 | 5.4 | 0.76 | 150 | 4 |
| Getaway Sedan (Z) | 14000 | 152 | 7.4 | 0.74 | 190 | 4 |
| Iskra (Z) | 28000 | 172 | 9 | 0.84 | 165 | 4 |
| Armored Crook (Z) | 36000 | 132 | 5.8 | 0.53 | 520 | 4 |
| Taran 4x4 (Z) | 42000 | 165 | 8 | 0.6 | 350 | 4 |
| Muscle Bandit (Z) | 55000 | 206 | 11.2 | 0.6 | 270 | 2 |
| Wicher (Z) | 80000 | 225 | 12 | 0.74 | 240 | 2 |

### Nowości v58 – auta z krawędziami, bez marek, terenówka Taran

- **Krawędzie:** 14 aut dostało ostre załamania blachy: przetłoczenie na drzwiach, próg, półkę pod szybami, garb maski, stopień zderzaka, wyraźny początek szyby i dachu. Przód jest wyższy i bardziej pionowy. Linie ustawia trzecia liczba `1` w `top`, `belt` i `cols` (`tools/cars/cars.mjs`).
- **Bez znaczków:** z aut zniknęły logo. Lancer nazywa się teraz **Szerszeń**, a Fiesta **Iskra** (także na szyldach i reklamach). Identyfikatory w kodzie (`t_shadow`, `p_lancer`, `t_fiesta`…) są bez zmian. Starego `photo.mjs` już nie ma, wszystkie auta robi `cars.mjs`.
- **Taran 4x4** (`p_taran`, `t_taran`): kanciasta terenówka w obu drużynach za 45 000 $, 4 miejsca, wytrzymałość 300. **165 km/h po ziemi, 130 km/h na ulicy** (`onroad`). Stoi też na placu salonu.
- W salonie i garażu pojazdy wolniejsze na ulicy mają osobny pasek „Na ulicy”. Tło menu jest wyrenderowane z nowymi autami. Testy: `tests/v58.test.js`.

## 4. Co odbiega od specyfikacji (napisane wprost)

| Temat | Stan | Dlaczego / alternatywa |
|---|---|---|
| Mapa z rysunku | Układ (wybrzeże, rzeki, góry, bagno, las, miasta, bazy, drogi) jest przepisany ręcznie z obrazka w `shared/island.js`. Skala: 1 piksel obrazka = 2,05 m, wyspa ma ok. 2,9 × 2,1 km. | Podziałka na rysunku sugeruje większą wyspę; przy pełnej skali przejazdy trwałyby kilka minut, a teren byłby ciężki dla przeglądarki. Rozmieszczenie i proporcje są zachowane. Drobne detale (położenie pojedynczych drzew, budynków w kwartałach) wynikają ze stałej funkcji skrótu – bez ziarna, identycznie u wszystkich. |
| Trzecia duża strefa miejska | Na rysunku nie miała nazwy – nazwałem ją **Gamrat** (obok komendy). | Nazwę można zmienić w `shared/island.js`. |
| Ruch postaci i pojazdów | Klient przewiduje ruch, **serwer go waliduje** (limit prędkości wg statystyk pojazdu, granice mapy, blokada ruchu w areszcie i po powaleniu) i odrzuca podejrzane skoki. | Pełna symulacja fizyki na serwerze z rekonsyliacją wejść to duży osobny moduł. Obecne rozwiązanie zatrzymuje teleporty, speedhacki i przechodzenie przez mury (v88). Wszystko, co dotyczy pieniędzy i wyniku, liczy serwer. Fizykę można przenieść na serwer później, bo `shared/physics.js` już działa w Node. |
| Blender | Wtyczka Blendera nie była dostępna jako narzędzie w mojej sesji, więc użyłem Blendera 5.3 jako modułu Pythona (`bpy`, bez okna). Modele powstają ze skryptów w `tools/blender/` i są zapisane jako `client/models/*.glb`. | Możesz je wygenerować ponownie: `blender -b -P tools/blender/human.py` oraz `blender -b -P tools/blender/vehicles.py` (albo `python` z pakietem `bpy`). Modele można też otworzyć i poprawić w Blenderze, a potem wyeksportować jako .glb pod tą samą nazwą. |
| Modele 3D | Postać ludzka ze szkieletem (≈1 500 trójkątów), 8 nadwozi aut, 6 motocykli i helikopter z .glb. 26 pojazdów gry korzysta z tych nadwozi (kolor lakieru, pasy i koguty zależą od drużyny). Bronie są nadal z brył. | Jeśli pliki .glb się nie wczytają, gra użyje starych modeli z brył (gra dalej działa). |
| Animacje | Szkieletowe z Blendera: bezczynność, chód, bieg, celowanie, przeładowanie, cios, siedzenie (motocykl), machanie (NPC). Nogi i ręce są animowane osobno, więc postać celuje w biegu. | Powalenie to obrócenie modelu (bez osobnej animacji upadku). |
| NPC | Od v6 przechodniów i ruch uliczny liczy serwer – wszyscy widzą to samo. Serwer wysyła tylko NPC w promieniu ok. 200 m (piesi) i 500 m (auta) od gracza. | Kierowca zgłasza potrącenie / zderzenie, serwer sprawdza odległość i prędkość. Potrącenie przechodnia nie daje kar ani punktów. |
| Dźwięk | Od v73 pliki w `client/sfx`: silniki z własnego modelu, reszta z ElevenLabs (syreny, strzały, kroki, wybuchy). Sygnały interfejsu dalej liczy WebAudio. | Ok. 3,5 MB, pobierane po pierwszym kliknięciu. |
| „Outlaw Chopper – dużo miejsca na łup” | Odwzorowane jako 2 miejsca i bardzo wysoka wytrzymałość jak na motor. | Gra nie ma limitu pojemności łupu, więc „pojemność” przełożyłem na przeżywalność. |
| Kaucja bez łupu | Minimalna kaucja $1 000 (`bailMin`). | Inaczej złodziej, który nic nie ukradł, wychodziłby za $0 od razu. Ustaw `bailMin: 0`, aby wyłączyć. |
| Uzbrojenie helikoptera | Sky Sentinel nie ma broni. Pasażerowie (nie piloci) mogą strzelać z własnej broni z każdego pojazdu. | Kierowca/pilot nie strzela. |
| Wydajność | Geometria scalona per materiał (budynki, drogi, części aut), drzewa jako instancje, teren w kawałkach z odrzucaniem poza kamerą, NPC animowani tylko blisko kamery, plamy cienia zamiast prawdziwych cieni. Około 100–260 wywołań rysowania. | Teren ma ok. 600 tys. trójkątów (siatka 4 m), więc v2 potrzebuje zwykłej karty graficznej, choćby zintegrowanej. Na komputerze bez GPU gra będzie klatkować. |

---

## 5. Balans (punkt wyjścia do strojenia w `shared/`)

* **Pojazdy:** najdroższe nie są najlepsze we wszystkim. Przykłady: Interceptor GT ma tylko 2 miejsca i 260 HP, a SUV Enforcer (wolniejszy) ma 440 HP i masę 2.0 do taranowania. Wicher jest najszybszy, ale zabiera tylko 2 osoby. Enduro Guard i Dirt Ghost prawie nie zwalniają poza drogą (auta tracą ~45% prędkości). Highway Hawk jest szybki na prostych, ale słabo skręca w mieście.
* **Ceny v2:** pojazdy są droższe (motocykle $3 000–45 000, auta $14 000–80 000, helikoptery $85 000–90 000; najtańsze auto drużyny dalej darmowe), sklepy dają mniej ($1 500–2 500), lombardy $6 000–9 000. Glock i taser są darmowe, pałka też, strzelba $4 500, karabinek $16 000, snajperka $18 000; u złodziei rewolwer $1 200, obrzyn $6 500, PM $13 000, karabin $18 000.
* **Bronie:** Glock (darmowy) potrzebuje 6 trafień do powalenia. Strzelba/obrzyn powalają 1–2 strzałami z bliska. Snajperka: 2 trafienia, 250 m, ale 1,6 s między strzałami. Łom zadaje 20 obrażeń (5 ciosów), a pałka 25 (4 ciosy), więc z bliska da się walczyć, ale broń palna jest dużo szybsza.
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
