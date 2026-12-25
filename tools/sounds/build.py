# Dźwięki gry: z surowych nagrań (ElevenLabs Sound Effects v3) robi pliki client/sfx/*.mp3 i spis client/js/soundBank.js.
# Użycie: python3 tools/sounds/build.py <katalog z surowymi plikami <id>.mp3>   (potrzebne: ffmpeg, numpy, scipy)
# Opisy, z których powstały nagrania, są w prompts.json: z nich da się wygenerować wszystko od nowa.
import json, subprocess, sys, pathlib
import numpy as np
from scipy.signal import butter, sosfiltfilt

ROOT = pathlib.Path(__file__).resolve().parents[2]
RAW = pathlib.Path(sys.argv[1]); OUT = ROOT / 'client' / 'sfx'; SR = 44100
PAD = 0.15  # s: zapas tej samej pętli z obu stron, bo koder MP3 dokłada ciszę na brzegach
CLIPS = json.loads((pathlib.Path(__file__).parent / 'prompts.json').read_text())['clips']

def load(gid):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(RAW / f'{gid}.mp3'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(float)
def save(name, x):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '112k', '-map_metadata', '-1', str(OUT / f'{name}.mp3')], input=x.astype(np.float32).tobytes(), check=True)
def filt(x, kind, hz, order=2): return sosfiltfilt(butter(order, hz, kind, fs=SR, output='sos'), x)
def rms(x): return np.sqrt((x ** 2).mean()) + 1e-9
def fade(x, a=0.002, b=0.05):
    x = x.copy(); n, m = int(a * SR), min(len(x) // 2, int(b * SR)); x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 2; return x

def bright(x, want):
    """Podbija pasmo powyżej 200 Hz: sam bas silnika nie słychać z głośników laptopa."""
    lo, hi = filt(x, 'lowpass', 200), filt(x, 'highpass', 200); return lo + hi * min(5, max(1, want * rms(lo) / rms(hi)))
def level(x):
    """Wyrównuje powolne wahania głośności, żeby pętla nie „pompowała”."""
    env = np.sqrt(np.maximum(1e-9, filt(np.tile(x ** 2, 3), 'lowpass', 2, 1)[len(x):2 * len(x)])); return x * np.clip(rms(x) / env, 0.4, 2.5)
def seam(x, F=0.08, lo=0.7):
    """Długość pętli, przy której koniec najlepiej pasuje do początku; brzegi przenikają się w fazie."""
    f = int(F * SR); head = x[:f]; first = int(lo * len(x)); tail = x[first:]
    c = np.correlate(tail, head, 'valid'); e = np.sqrt(np.convolve(tail ** 2, np.ones(f), 'valid')) * np.linalg.norm(head) + 1e-9
    k = int(np.argmax(c / e)); L = first + k; w = np.linspace(0, 1, f); q = float(np.clip((c / e)[k], 0, 1))
    y = x[:L].copy(); y[:f] = (x[L:L + f] * (1 - w) + head * w) / np.sqrt(w ** 2 + (1 - w) ** 2 + 2 * q * w * (1 - w))  # stała głośność także dla szumu
    return y, q

bank = {}
OUT.mkdir(exist_ok=True)
ENGINES = {f.name for k in ('eng', 'v8', 'sport', 'moto', 'twin', 'single') for f in OUT.glob(f'{k}_*.mp3')}  # silniki robi engines.py
for old in OUT.glob('*.mp3'):
    if old.name not in ENGINES: old.unlink()
for name, c in CLIPS.items():
    files = []
    for n, gid in enumerate(c['ids']):
        x = load(gid); x = filt(x - x.mean(), 'highpass', c.get('hp', 28))
        if c.get('loop'):
            x = np.concatenate([x[int(a * SR):int(b * SR)] for a, b in c['cut']]) if 'cut' in c else x[int(.02 * SR):-int(.02 * SR)]
            y, q = seam(x, c.get('xf', 0.08), c.get('lo', 0.7))
            if c.get('level', True): y = level(y)
            if 'bright' in c: y = bright(np.tile(y, 3), c['bright'])[len(y):2 * len(y)]
            y = np.tanh(y / rms(y) * 0.16 * 1.3) / 1.3
            y *= 0.16 / rms(y); y *= min(1, 0.97 / abs(y).max())
            p = int(PAD * SR); t = np.tile(y, 3); save(name, t[len(y) - p:2 * len(y) + p])
            bank[name] = {'loop': round(len(y) / SR, 5)}
            print(f'{name:14s} pętla {len(y)/SR:.2f}s zgodność szwu {q:.2f}'); continue
        if 'steps' in c:  # nagranie chodu: tnie na pojedyncze kroki
            e = np.convolve(filt(x, 'highpass', 150) ** 2, np.ones(441) / 441, 'same'); order, peaks = np.argsort(e)[::-1], []
            for i in order:
                if 0.05 * SR < i < len(x) - 0.3 * SR and all(abs(i - j) > 0.33 * SR for j in peaks): peaks.append(i)
                if len(peaks) >= c['steps']: break
            for i in sorted(peaks):
                s = fade(x[int(i - 0.045 * SR):int(i + 0.22 * SR)], 0.01, 0.1); files.append(s * min(0.09 / rms(s), 0.95 / abs(s).max()))
            continue
        a = abs(x); on = max(0, int(np.argmax(a > a.max() * c.get('on', 0.12))) - int(0.003 * SR)); x = x[on:on + int(c.get('len', 9) * SR)]
        x = np.tanh(x / abs(x).max() * c.get('drive', 1.6)); x = fade(x / abs(x).max() * 0.95, 0.001, c.get('fade', 0.15)); files.append(x)
    if files:
        names = [f'{name}{i + 1}' if len(files) > 1 else name for i in range(len(files))]
        for f, x in zip(names, files): save(f, x)
        bank[name] = {'files': names} if len(names) > 1 else {}
        print(f'{name:14s} {len(files)} szt. ' + ' '.join(f'{len(x)/SR:.2f}s/{20*np.log10(rms(x)):.0f}dB' for x in files))
js = '// Plik tworzy tools/sounds/build.py: nie zmieniaj ręcznie.\n// loop – długość pętli w sekundach, files – warianty losowane przy odtwarzaniu.\n'
js += f'export const LOOP_START = {PAD};\nexport const BANK = {{\n' + ''.join(f"  {k}: {json.dumps(v)},\n" for k, v in bank.items()) + '};\n'
(ROOT / 'client/js/soundBank.js').write_text(js)
print('razem', sum(f.stat().st_size for f in OUT.glob('*.mp3')) // 1024, 'KB')
