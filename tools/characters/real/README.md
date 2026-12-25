# Realistyczne postacie (v41)

Generator wyglądu policjanta, złodzieja, Artura i przechodniów. Wynik: `client/models/police.glb`, `thief.glb`, `artur.glb`, `civ.glb`.

## Skąd są dane
Ciało bazowe, kształty, skóra, włosy i część ubrań pochodzą z projektu **MakeHuman** na licencji **CC0 1.0** (domena publiczna:
Data Collection AB, Joel Palmius, Jonas Hauquier; włosy i ubrania społeczności MakeHuman, też CC0). Bierzemy je z paczki npm
`ara3d-data` 1.4.0 – używane są tylko pliki z danymi, bez uruchamiania kodu z paczki. Danych nie ma w repozytorium.
Kamizelka, czapka, pas, kabura, radio, odznaka, kominiarka i napisy powstają w `kit.py` / `build.py`.
**Szkielet i animacje** policjanta i złodzieja są nadal od Patryka (`tools/characters/animations.mjs`).

## Jak zbudować
Potrzebne: Python 3 z `numpy scipy pillow trimesh embreex` oraz `meshoptimizer` z npm (tylko do budowania, gra ich nie używa).

```bash
mkdir -p /tmp/mh && cd /tmp/mh && npm pack ara3d-data@1.4.0 && tar xzf ara3d-data-1.4.0.tgz && npm install meshoptimizer
cd <repo> && git show dce8e94:client/models/police.glb > /tmp/mh/police-anim.glb   # źródło szkieletu i animacji
git show dce8e94:client/models/thief.glb > /tmp/mh/thief-anim.glb
cd tools/characters/real
export MH_DATA=/tmp/mh/package/assets MESHOPT=/tmp/mh/node_modules/meshoptimizer/index.js
python3 build.py police /tmp/mh/w_police && node simplify.mjs /tmp/mh/w_police && python3 pack.py /tmp/mh/w_police ../../../client/models/police.glb /tmp/mh/police-anim.glb
python3 build.py thief  /tmp/mh/w_thief  && node simplify.mjs /tmp/mh/w_thief  && python3 pack.py /tmp/mh/w_thief  ../../../client/models/thief.glb  /tmp/mh/thief-anim.glb
# v48: ekipy z trybu „Złodzieje kontra złodzieje” (szkielet i animacje jak u złodzieja)
python3 crews.py skory /tmp/mh/w_skory && node simplify.mjs /tmp/mh/w_skory && python3 pack.py /tmp/mh/w_skory ../../../client/models/thief_skory.glb /tmp/mh/thief-anim.glb
python3 crews.py dresy /tmp/mh/w_dresy && node simplify.mjs /tmp/mh/w_dresy && python3 pack.py /tmp/mh/w_dresy ../../../client/models/thief_dresy.glb /tmp/mh/thief-anim.glb
python3 build.py artur  /tmp/mh/w_artur  && node simplify.mjs /tmp/mh/w_artur  && python3 pack.py /tmp/mh/w_artur  ../../../client/models/artur.glb   # Artur nie ma szkieletu
# v66: przechodnie i postacie z misji (szkielet i animacje zostają w human.glb)
python3 civ.py /tmp/mh/w_civ && node civ_simplify.mjs /tmp/mh/w_civ && python3 civ_pack.py /tmp/mh/w_civ ../../../client/models/civ.glb
```

- `mh.py` – czyta dane MakeHuman, `kit.py` – narzędzia (dopasowanie ubrań, wyposażenie, cieniowanie), `build.py` – postacie i tekstury (atlas 2048×2048),
  `simplify.mjs` – dwa poziomy szczegółów, `pack.py` + `glb.py` – plik GLB.
- `grip.py` (v70) – zaciśnięte dłonie (pięść na trzonku, chwyt pistoletowy, chwyt od spodu) jako morph targety w GLB i węzły `Grip_*`; gra zamienia je na osobne siatki przy wczytaniu.
- Ręce w pozach z bronią, przeładowaniu, kajdankach, salucie i siedzeniu są dopasowywane tak, żeby dłonie były tam, gdzie wcześniej.
- Podgląd: `npm start` i strona `/dev/postacie.html`.
- **Uwaga:** `tools/characters/export.mjs` zapisuje do tych samych plików stary wygląd (sam szkielet i animacje są wtedy dobre – można go użyć zamiast plików `*-anim.glb`).
- **Przechodnie (`civ.py`)**: 4 sylwetki × ubrania × fryzury × dodatki jako osobne części z jednym wspólnym atlasem. Postać składa z nich i barwi `client/js/people.js`
  (skóra, włosy, bluza, spodnie, buty – kolor wierzchołków), więc jedna osoba to nadal jedno rysowanie.
