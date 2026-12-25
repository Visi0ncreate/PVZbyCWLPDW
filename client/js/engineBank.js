// Plik tworzy tools/sounds/engines.py: nie zmieniaj ręcznie.
// Każdy silnik to pętle nagrane przy kolejnych obrotach (rpm); loop – długość pętli w sekundach.
export const ENGINES = {
  eng: [{"file": "eng_1", "loop": 2.4, "rpm": 850}, {"file": "eng_2", "loop": 2.4, "rpm": 1500}, {"file": "eng_3", "loop": 1.58399, "rpm": 2500}, {"file": "eng_4", "loop": 1.58918, "rpm": 3700}, {"file": "eng_5", "loop": 1.59231, "rpm": 5200}],
  v8: [{"file": "v8_1", "loop": 2.4, "rpm": 650}, {"file": "v8_2", "loop": 2.4, "rpm": 1200}, {"file": "v8_3", "loop": 1.62, "rpm": 2000}, {"file": "v8_4", "loop": 1.61249, "rpm": 3200}, {"file": "v8_5", "loop": 1.6, "rpm": 4800}],
  sport: [{"file": "sport_1", "loop": 2.4, "rpm": 900}, {"file": "sport_2", "loop": 2.4, "rpm": 1700}, {"file": "sport_3", "loop": 1.61379, "rpm": 2900}, {"file": "sport_4", "loop": 1.6, "rpm": 4500}, {"file": "sport_5", "loop": 1.60615, "rpm": 6500}],
  moto: [{"file": "moto_1", "loop": 2.4, "rpm": 1200}, {"file": "moto_2", "loop": 1.58181, "rpm": 2200}, {"file": "moto_3", "loop": 1.58918, "rpm": 3700}, {"file": "moto_4", "loop": 1.59311, "rpm": 5800}, {"file": "moto_5", "loop": 1.59528, "rpm": 8500}],
  twin: [{"file": "twin_1", "loop": 2.4, "rpm": 800}, {"file": "twin_2", "loop": 2.4, "rpm": 1300}, {"file": "twin_3", "loop": 1.62, "rpm": 2000}, {"file": "twin_4", "loop": 1.6, "rpm": 3000}, {"file": "twin_5", "loop": 1.6, "rpm": 4500}],
  single: [{"file": "single_1", "loop": 2.4, "rpm": 1400}, {"file": "single_2", "loop": 1.58181, "rpm": 2200}, {"file": "single_3", "loop": 1.58823, "rpm": 3400}, {"file": "single_4", "loop": 1.608, "rpm": 5000}, {"file": "single_5", "loop": 1.59429, "rpm": 7000}],
};
