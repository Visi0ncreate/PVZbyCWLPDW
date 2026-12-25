# Silniki aut i motocykli liczone modelem fizycznym: wybuchy w cylindrach, rury wydechowe, tłumik. Bez nagrań i bez szumu w tle.
# Użycie: python3 tools/sounds/engines.py   (potrzebne: ffmpeg, numpy). Pisze client/sfx/<silnik>_<n>.mp3 i client/js/engineBank.js.
# Pętla ma całkowitą liczbę obrotów wału, a filtry liczone są przez FFT na okręgu, więc koniec łączy się z początkiem idealnie.
import json, pathlib, subprocess
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]; OUT = ROOT / 'client' / 'sfx'; SR = 44100; PAD = 0.15
C = 430.0  # m/s: prędkość dźwięku w gorących spalinach

# fire – kąt zapłonu (°) i numer rury; rpm – obroty kolejnych nagrań; uneven – różnice między cylindrami (mruczenie, bulgot);
# pipe – długość wydechu (m), run – kolektorów, cut – tłumik (Hz), air – szum spalin w samym wybuchu, sharp – ostrość wybuchu.
ENG = {
    'eng':    dict(fire=[(0, 0), (180, 0), (360, 0), (540, 0)], rpm=[850, 1500, 2500, 3700, 5200], uneven=0.3, pipe=[2.9], run=.45, cut=520, air=.05, sharp=.9),
    'v8':     dict(fire=[(0, 0), (90, 1), (180, 0), (270, 0), (360, 1), (450, 0), (540, 1), (630, 1)], rpm=[650, 1200, 2000, 3200, 4800], uneven=0.38, pipe=[2.5, 2.75], run=.6, cut=620, air=.06, sharp=1.1),
    'sport':  dict(fire=[(i * 120, i % 2) for i in range(6)], rpm=[900, 1700, 2900, 4500, 6500], uneven=0.24, pipe=[1.9, 2.05], run=.4, cut=900, air=.05, sharp=1.2),
    'moto':   dict(fire=[(0, 0), (180, 0), (360, 0), (540, 0)], rpm=[1200, 2200, 3700, 5800, 8500], uneven=0.28, pipe=[1.2], run=.35, cut=950, air=.05, sharp=1.1),
    'twin':   dict(fire=[(0, 0), (315, 1)], rpm=[800, 1300, 2000, 3000, 4500], uneven=0.18, pipe=[1.3, 1.55], run=.5, cut=650, air=.06, sharp=1.2),
    'single': dict(fire=[(0, 0)], rpm=[1400, 2200, 3400, 5000, 7000], uneven=.0, pipe=[.95], run=.3, cut=900, air=.06, sharp=1.1),
}

def pipe(w, L, refl, damp):
    """Rura otwarta na końcu: fala odbija się z odwróconym znakiem, wysokie tony szybciej gasną."""
    R = refl / (1 + 1j * w / (2 * np.pi * damp)); d = np.exp(-1j * w * L / C); return d * (1 - R * .5) / (1 + R * d * d)
def lp(w, hz, n=1): return 1 / (1 + 1j * w / (2 * np.pi * hz)) ** n
def hp(w, hz): s = 1j * w / (2 * np.pi * hz); return s / (1 + s)
def peak(w, hz, q, g): s = 1j * w / (2 * np.pi * hz); return 1 + g * (s / q) / (1 + s / q + s * s)

def render(e, rpm, seed):
    rng = np.random.default_rng(seed); cyc = 120 / rpm; n = max(6, round((2.4 if rpm < 2000 else 1.6) / cyc)); N = round(n * cyc * SR); T = N / n; load = (rpm - e['rpm'][0]) / (e['rpm'][-1] - e['rpm'][0])
    w = 2 * np.pi * np.fft.rfftfreq(N, 1 / SR); t = np.arange(N); banks = [np.zeros(N) for _ in e['pipe']]; intake, tick = np.zeros(N), np.zeros(N)
    cyl = np.random.default_rng(7).uniform(-1, 1, len(e['fire'])); wob = .10 - .06 * load  # wolne obroty są mniej równe
    a = (0.0003 + 6 / 360 * 60 / rpm) / e['sharp'] * SR; hump = 150 / 360 * 60 / rpm * SR
    for c in range(n):
        for k, (deg, b) in enumerate(e['fire']):
            at = (c + deg / 720 + rng.normal(0, .0012)) * T; g = (1 + e['uneven'] * cyl[k]) * (1 + rng.normal(0, wob)); m = int(min(N, hump * 1.6 + a * 8)); i0 = int(np.ceil(at)); x = i0 - at + np.arange(m); ii = (i0 + np.arange(m)) % N
            p = (x / a) * np.exp(1 - x / a) + .32 * np.exp(-((x - hump * .75) / (hump * .33)) ** 2)  # wylot spalin, potem tłok wypycha resztę
            p *= 1 + e['air'] * 3 * np.convolve(rng.normal(0, 1, m + 8), np.ones(9) / 3, 'valid')[:m]  # turbulencja tylko w czasie wybuchu
            banks[b][ii] += g * p
            j = (i0 + np.arange(m) + int(T * .31)) % N; intake[j] += g * np.sin(np.pi * np.clip(x / (hump * 1.5), 0, 1)) * (1 + .5 * rng.normal(0, 1, m) * load)  # cylinder zasysa powietrze
            for q in (.12, .43): tick[int(at + (q + rng.normal(0, .002)) * T) % N] += rng.uniform(.4, 1)  # zawory
    y = np.zeros(len(w), complex)
    for i, (x, L) in enumerate(zip(banks, e['pipe'])):
        X = np.fft.rfft(x - x.mean()); y += X * pipe(w, e['run'] * (1 + .13 * i), .45, 1500) * pipe(w, L, .72 - .2 * load, 700)
    cut = e['cut'] * (1 + 1.3 * load); y *= lp(w, cut) * lp(w, 3.5 * cut) * hp(w, 45) * (.38 + hp(w, 420)) * peak(w, 105, 1.2, .7) * peak(w, 230, 1.1, .7) * peak(w, 560, 1, .4)  # tłumik, wylot rury (wzmacnia wyższe tony) i rezonans nadwozia
    y = np.fft.irfft(y, N); y /= np.sqrt((y ** 2).mean()); y = np.tanh(y * .45 + .12); y /= y.std()  # lekki przester dodaje chropowatości
    I = np.fft.rfft(intake - intake.mean()) * hp(w, 90) * lp(w, 1400, 2) * peak(w, 330, .8, 2) * pipe(w, .55, .5, 1200); I = np.fft.irfft(I, N); I *= (.10 + .22 * load) / I.std()
    K = np.fft.rfft(tick) * hp(w, 1500) * lp(w, 5000, 2) * peak(w, 2600, .25, 3) * peak(w, 3900, .2, 2); K = np.fft.irfft(K, N); K *= .05 / K.std()  # cichy klekot zaworów
    Y, M = np.fft.rfft(y) * hp(w, 40) * lp(w, 9000, 2), np.fft.rfft(I + K); out = []
    for side in (-1, 1):  # stereo: wydech i dolot z różnych stron, każde ucho słyszy inne odbicia od nadwozia i ziemi
        rs = np.random.default_rng(40 + side); room = 1 + sum(.22 * rs.choice([-1, 1]) * np.exp(-1j * w * rs.uniform(.0015, .019)) * lp(w, 2500) for _ in range(5))
        out.append(np.fft.irfft(Y * room * (1 + .12 * side) + M * room.conj() * np.exp(-2j * w * .02) * (1 - .35 * side), N))
    y = np.stack(out, 1); y *= y.std() / y.std(0) * np.array([.97, 1.03]); ear = np.stack([np.fft.irfft(np.fft.rfft(c) * hp(w, 150), N) for c in y.T], 1)
    y *= .13 / np.sqrt(.35 * (y ** 2).mean() + 1.04 * (ear ** 2).mean()); return y * min(1, .95 / abs(y).max()), len(e['fire']) / cyc

if __name__ == '__main__':
    bank = {}
    for s, (name, e) in enumerate(ENG.items()):
        for old in OUT.glob(f'{name}_*.mp3'): old.unlink()
        bank[name] = []
        for i, rpm in enumerate(e['rpm']):
            y, hz = render(e, rpm, 100 * s + i); p = int(PAD * SR); z = np.tile(y, (3, 1))[len(y) - p:2 * len(y) + p]; f = f'{name}_{i + 1}'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k', '-map_metadata', '-1', str(OUT / f'{f}.mp3')], input=z.astype('f4').tobytes(), check=True)
            bank[name].append(dict(file=f, loop=round(len(y) / SR, 5), rpm=rpm))
    js = '// Plik tworzy tools/sounds/engines.py: nie zmieniaj ręcznie.\n// Każdy silnik to pętle nagrane przy kolejnych obrotach (rpm); loop – długość pętli w sekundach.\nexport const ENGINES = {\n'
    js += ''.join(f'  {k}: {json.dumps(v)},\n' for k, v in bank.items()) + '};\n'; (ROOT / 'client/js/engineBank.js').write_text(js); print(sum(f.stat().st_size for k in ENG for f in OUT.glob(f'{k}_*.mp3')) // 1024, 'KB')
