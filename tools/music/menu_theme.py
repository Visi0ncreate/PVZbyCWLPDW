"""Motyw menu „Nocny pościg” – utwór własny gry, w całości liczony tym skryptem.
Bez sampli, bez cudzych nagrań i melodii: każdy dźwięk to suma sinusów albo szum z generatora.

  pip install numpy scipy        (oraz ffmpeg w PATH)
  python tools/music/menu_theme.py client/audio/nocny-poscig.mp3

100 BPM, d-moll, 64 takty (153,6 s). Wszystko jest miksowane „w kółko” (pogłos i echo z końca
wchodzą na początek), więc pętla nie ma szwu. Do pliku dochodzi EDGE s zapasu z obu stron –
client/js/music.js zapętla dokładnie LOOP s, niezależnie od ciszy dodawanej przez koder MP3.
"""
import subprocess, sys
from functools import lru_cache
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt

SR, BPM, BARS, EDGE = 44100, 100, 64, 0.25
BEAT = 60 / BPM
LOOP = BARS * 4 * BEAT
N = round(LOOP * SR)
rng = np.random.default_rng(1997)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

# ---------- akordy (po takcie): zwrotka / refren / zwolnienie
C = {'Dm': (38, [62, 65, 69]), 'Bb': (34, [62, 65, 70]), 'F': (41, [60, 65, 69]), 'C': (36, [60, 64, 67]),
     'Gm': (31, [62, 67, 70]), 'A': (33, [61, 64, 69]), 'Asus': (33, [62, 64, 69])}
MAIN = ['Dm', 'Dm', 'Bb', 'Bb', 'F', 'C', 'Gm', 'A']
HOOK = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'Gm', 'A']
CALM = ['Bb', 'C', 'Dm', 'F', 'Gm', 'Bb', 'Asus', 'A']
SONG = MAIN + MAIN + HOOK + HOOK + CALM + HOOK + HOOK + MAIN
#      0 wstęp 8 rytm 16 refren 24 refren 32 oddech 40 refren 48 finał 56 wyciszenie

stems = {k: np.zeros((2, N), np.float64) for k in ('pad', 'bass', 'arp', 'lead', 'bell', 'kick', 'snare', 'hat', 'fx')}

def put(stem, beat, sig, gain=1.0, pan=0.0):
    """Dokłada dźwięk (mono albo stereo) od danej ćwierćnuty; końcówka zawija się na początek."""
    if sig.ndim == 1:
        a = (pan + 1) * np.pi / 4
        sig = np.stack([sig * np.cos(a), sig * np.sin(a)]) * 1.4142
    idx = (round(beat * BEAT * SR) + np.arange(sig.shape[1])) % N
    stems[stem][:, idx] += sig * gain

def adsr(n, a, d, s, r):
    """n próbek trzymania + r s wybrzmienia."""
    rel = int(r * SR); t = np.arange(n + rel) / SR
    e = np.minimum(1, t / a) * (s + (1 - s) * np.exp(-np.maximum(0, t - a) / d))
    e[n:] *= np.linspace(1, 0, rel) ** 2
    return e

def saw(freq, n, cut0, cut1=None, tau=0.2, res=0.0, odd=False, vib=0.0, det=0.0, phase=0.0):
    """Piła/prostokąt jako suma harmonicznych; filtr = głośność harmonicznych zmienna w czasie."""
    t = np.arange(n) / SR; f = freq * 2 ** (det / 1200)
    ph = 2 * np.pi * f * t + 2 * phase
    if vib: ph += vib * f / 5.2 * (1 - np.cos(2 * np.pi * 5.2 * t)) * np.clip((t - 0.25) / 0.4, 0, 1)
    cut = np.full(n, float(cut0)) if cut1 is None else cut1 + (cut0 - cut1) * np.exp(-t / tau)
    out = np.zeros(n)
    top = min(15000, max(cut.max() * 5, f * 3))
    x1, q, step = (f / cut) ** 2, (1.41 - res) ** 2, 2 if odd else 1
    # sin(kφ) z rekurencji zamiast liczenia sinusa dla każdej harmonicznej
    c2, now, prev = 2 * np.cos(step * ph), np.sin(ph), np.sin((1 - step) * ph)
    for k in range(1, int(top / f) + 1, step):
        x = x1 * k * k
        out += now / (k * np.sqrt((1 - x) ** 2 + x * q))
        now, prev = c2 * now - prev, now
    return out * 0.6

def noise(n, lo=None, hi=None):
    x = rng.standard_normal(n)
    if lo: x = sosfilt(butter(2, lo, 'high', fs=SR, output='sos'), x)
    if hi: x = sosfilt(butter(2, hi, 'low', fs=SR, output='sos'), x)
    return x

# ---------- instrumenty
@lru_cache(None)
def pad_chord(name, cut):
    n = int(4 * BEAT * SR); env = adsr(n, 0.5, 9, 0.9, 1.4); L = len(env); out = np.zeros((2, L))
    r = np.random.default_rng(len(name) * 7 + ord(name[0]))
    for m in C[name][1] + [C[name][0] + 24]:
        for ch in (0, 1):
            for d in (-11, -4, 5, 12):
                out[ch] += saw(hz(m), L, cut, det=d + r.uniform(-2, 2), phase=r.uniform(0, 6.28))
    return out * env * 0.05

@lru_cache(None)
def bass_note(m, dur, bright):
    n = int(dur * BEAT * SR); env = adsr(n, 0.004, 0.35, 0.6, 0.05); L = len(env)
    s = saw(hz(m), L, bright, 170, 0.12, 0.7) + 0.6 * saw(hz(m), L, bright * .7, 150, 0.1, 0.4, det=8)
    return np.tanh((s + 0.7 * np.sin(2 * np.pi * hz(m) * np.arange(L) / SR)) * env * 1.3) * 0.5

@lru_cache(None)
def arp_note(m, cut):
    n = int(0.2 * BEAT * SR); env = adsr(n, 0.003, 0.09, 0.25, 0.12); L = len(env)
    return (saw(hz(m), L, cut, cut * .3, 0.07, 0.6) + saw(hz(m), L, cut, cut * .3, 0.07, 0.6, odd=True, det=7)) * env * 0.3

@lru_cache(None)
def lead_note(m, dur, slide):
    n = int(dur * BEAT * SR * 0.96); env = adsr(n, 0.018, 0.5, 0.75, 0.22); L = len(env); out = np.zeros((2, L))
    for ch, d in ((0, -8), (1, 8)):
        out[ch] = saw(hz(m), L, 3800, 1900, 0.3, 0.35, vib=0.011, det=d) + 0.7 * saw(hz(m), L, 3000, 1700, 0.3, 0.2, vib=0.011)
        out[ch] += 0.35 * saw(hz(m - 12), L, 1500, odd=True, det=-d)
    return out * env * 0.32

@lru_cache(None)
def bell(m, dur):
    n = int(dur * BEAT * SR + 1.6 * SR); t = np.arange(n) / SR; f = hz(m)
    mod = np.sin(2 * np.pi * f * 3.5 * t) * 1.6 * np.exp(-t / 0.25)
    s = np.sin(2 * np.pi * f * t + mod) * np.exp(-t / 0.9) + 0.3 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.5)
    return s * np.minimum(1, t / 0.003) * np.minimum(1, (t[-1] - t) / 0.2) * 0.4

def kick():
    t = np.arange(int(0.42 * SR)) / SR
    ph = 2 * np.pi * (46 * t + 120 * 0.032 * (1 - np.exp(-t / 0.032)))
    return np.tanh((np.sin(ph) * np.exp(-t / 0.15) + 0.25 * noise(len(t), 2500) * np.exp(-t / 0.004)) * 1.6) * np.minimum(1, (t[-1] - t) / 0.05)

def snare(soft=False):
    t = np.arange(int(0.42 * SR)) / SR
    body = np.sin(2 * np.pi * (185 * t + 1.6 * (1 - np.exp(-t / 0.02)))) * np.exp(-t / 0.07)
    nz = noise(len(t), 900, 9500) * (np.exp(-t / 0.05) + 0.42 * (t < 0.24) * np.exp(-t / 0.3))  # „bramkowany” ogon z lat 80.
    nz *= np.where(t > 0.24, np.exp(-(t - 0.24) / 0.012), 1)
    return np.tanh(body * 0.8 + nz * (0.3 if soft else 0.5)) * 0.8

def hat(opened=False):
    t = np.arange(int((0.28 if opened else 0.07) * SR)) / SR
    return noise(len(t), 7500, 14000) * np.exp(-t / (0.09 if opened else 0.018)) * 0.4

def tom(m):
    t = np.arange(int(0.4 * SR)) / SR; f = hz(m)
    return np.sin(2 * np.pi * (f * t + f * 0.03 * (1 - np.exp(-t / 0.03)))) * np.exp(-t / 0.13) + noise(len(t), 800, 5000) * np.exp(-t / 0.02) * 0.12

def crash():
    t = np.arange(int(2.6 * SR)) / SR
    return np.stack([noise(len(t), 3500, 13000) * np.exp(-t / 0.7) for _ in 'LR']) * 0.3

def riser(beats):
    n = int(beats * BEAT * SR); u = np.linspace(0, 1, n); out = []
    for _ in 'LR':
        x = rng.standard_normal(n); a = sosfilt(butter(2, [400, 1600], 'band', fs=SR, output='sos'), x)
        b = sosfilt(butter(2, [2500, 9000], 'band', fs=SR, output='sos'), x)
        out.append((a * (1 - u) + b * u) * u ** 2.2)
    return np.stack(out) * 0.35

def siren(beats):
    """Daleka syrena: ton falujący d–a, stłumiony, prawie samo tło."""
    n = int(beats * BEAT * SR); t = np.arange(n) / SR
    f = hz(74) * 2 ** (7 / 12 * (0.5 - 0.5 * np.cos(2 * np.pi * t / (4 * BEAT))))
    ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) + 0.25 * np.sin(2 * ph)) * np.sin(np.pi * np.linspace(0, 1, n)) ** 2 * 0.3

# ---------- melodie: (ćwierćnuta od początku 8 taktów, długość, wysokość)
LEAD_A = [(0, 1.5, 74), (1.5, .5, 76), (2, 2, 77), (4, 1.5, 74), (5.5, .5, 72), (6, 1, 70), (7, 1, 74),
          (8, 3, 72), (11, .5, 69), (11.5, .5, 72), (12, 2, 67), (14, 1, 76), (15, 1, 74),
          (16, 1.5, 81), (17.5, .5, 79), (18, 1, 77), (19, 1, 76), (20, 1.5, 77), (21.5, .5, 74), (22, 2, 70),
          (24, 1, 74), (25, 1, 79), (26, 1, 77), (27, .5, 76), (27.5, .5, 74), (28, 2, 73), (30, 1, 76), (31, 1, 69)]
LEAD_B = LEAD_A[:11] + [(14, 1, 72), (15, 1, 76),
          (16, 1.5, 81), (17.5, .5, 82), (18, 1, 81), (19, 1, 77), (20, 1.5, 82), (21.5, .5, 81), (22, 1, 77), (23, 1, 74),
          (24, 1, 79), (25, 1, 82), (26, 1, 81), (27, 1, 79), (28, 3, 81), (31, 1, 76)]
BELL_C = [(0, 1.5, 77), (1.5, 1.5, 74), (3, 1, 82), (4, 1.5, 79), (5.5, 2.5, 76), (8, 1.5, 81), (9.5, 1.5, 77), (11, 1, 74),
          (12, 1.5, 72), (13.5, 2.5, 81), (16, 1.5, 82), (17.5, 1.5, 79), (19, 1, 74), (20, 1.5, 77), (21.5, 2.5, 70),
          (24, 2, 76), (26, 2, 74), (28, 4, 73)]

# ---------- aranż
def arrange():
    for bar, name in enumerate(SONG):
        b, sec, root = bar * 4, bar // 8, C[name][0]
        inner = bar % 8
        # pad – jaśniejszy w refrenach
        put('pad', b, pad_chord(name, (700, 800, 1300, 1300, 1000, 1400, 1500, 800)[sec]))
        # bas
        r = root if root >= 33 else root + 12
        if sec in (0, 4) or (sec == 7 and inner >= 4):
            put('bass', b, bass_note(r, 3.5, 420), 0.75)
        else:
            for i in range(8):
                up = 12 if i in (3, 6) else 0
                put('bass', b + i / 2, bass_note(r + up, 0.42, 900 if sec in (1, 7) else 1300), 1.0 if i % 2 == 0 else 0.82)
        # arpeggio szesnastkami; filtr powoli się otwiera i zamyka
        ch = C[name][1]; line = [ch[0], ch[1], ch[2], ch[0] + 12, ch[2], ch[1], ch[2], ch[0] + 12]
        base = {0: 700 + 190 * inner, 1: 2200, 2: 2600, 3: 2800, 4: 1200, 5: 3000, 6: 3400, 7: 2200 - 200 * inner}[sec]
        for i in range(16):
            if sec == 4 and i % 2: continue
            acc = 1.0 if i % 4 == 0 else 0.7
            put('arp', b + i / 4, arp_note(line[i % 8] + (12 if sec == 6 and i % 8 == 7 else 0), round(base / 100) * 100), acc * (0.75 if sec in (0, 4, 7) else 1), pan=0.45 * (-1) ** i)
        # perkusja
        full = sec in (2, 3, 5, 6); light = sec == 1 or (sec == 7 and inner < 4)
        last = inner == 7
        if full or light:
            for q in (0, 1, 2, 3): put('kick', b + q, KICK, 1.0 if full else 0.85)
            if full and bar % 2: put('kick', b + 3.5, KICK, 0.6)
            if full or inner >= 4 or sec == 7:
                for q in (1, 3): put('snare', b + q, SNARE if full else SNARE_S, 1.0 if full else 0.7)
            for i in range(16):
                if light and i % 2: continue
                op = i % 4 == 2
                put('hat', b + i / 4, HAT_O if op and full else HAT, (0.9 if op else 0.5 if i % 2 == 0 else 0.32) * rng.uniform(.9, 1.1), pan=0.2)
        if last and sec in (1, 2, 3, 5):
            for i, m in enumerate((50, 50, 46, 43)): put('snare', b + 3 + i / 4, tom(m), 0.8, pan=0.5 - i / 3)
        if sec == 4 and inner >= 6:  # werbel narasta przed powrotem refrenu
            for i in range(8 if inner == 6 else 16):
                q = i / (2 if inner == 6 else 4); put('snare', b + q, SNARE_S, 0.12 + 0.5 * ((inner - 6) * 4 + q) / 8)
    for s in (2, 3, 5, 6): put('fx', s * 32, crash(), 0.9)
    put('fx', 32, crash(), 0.4); put('fx', 7 * 32, crash(), 0.5)
    put('fx', 16 * 4 - 8, riser(8)); put('fx', 40 * 4 - 8, riser(8), 1.2); put('fx', 8 * 4 - 4, riser(4), 0.6)
    put('fx', 4, siren(16), 0.35, pan=-0.6); put('fx', 34 * 4, siren(16), 0.3, pan=0.6)
    for sec, mel in ((3, LEAD_A), (2, LEAD_A), (5, LEAD_A), (6, LEAD_B)):
        for q, d, m in mel:
            if sec == 2 and q >= 28: d = min(d, 32 - q)
            put('lead', sec * 32 + q, lead_note(m, d, 0), 0.8 if sec == 2 else 1.0)
            if sec == 6: put('bell', sec * 32 + q, bell(m + 12, d), 0.3, pan=0.3)
    for q, d, m in BELL_C: put('bell', 4 * 32 + q, bell(m, d), 0.9, pan=-0.2)
    for q, d, m in [(0, 4, 69), (6, 2, 74), (8, 4, 70), (14, 2, 77), (16, 4, 72), (20, 4, 67), (24, 4, 70), (28, 4, 73)]:
        for s in (0, 7): put('bell', s * 32 + q, bell(m, d), 0.5, pan=0.25)

# ---------- efekty i miks (wszystko cyklicznie – bez szwu na pętli)
def circ(x, ir):
    F = np.fft.rfft; pad = np.zeros(N); pad[:len(ir)] = ir
    return np.fft.irfft(F(x) * F(pad), N)

def reverb(x, sec, lo=250, hi=6500):
    t = np.arange(int(sec * 1.6 * SR)) / SR; out = []
    for ch in (0, 1):
        ir = noise(len(t), lo, hi) * np.exp(-6.9 * t / sec) * np.minimum(1, t / 0.02)
        out.append(circ(x[ch], ir / np.sqrt((ir ** 2).sum())))
    return np.stack(out)

def echo(x, beats=0.75, fb=0.42, n=6):
    out = np.zeros_like(x); src = x[::-1]
    for i in range(1, n + 1):
        out += np.roll(src if i % 2 else x, round(i * beats * BEAT * SR), axis=1) * fb ** i
    return filt(out, 300, 5000)

def filt(x, lo=None, hi=None):
    f = np.fft.rfftfreq(N, 1 / SR); g = np.ones(len(f))
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** 4)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** 4)
    return np.fft.irfft(np.fft.rfft(x) * g, N)

def duck(depth):
    """Pad i bas przysiadają pod stopą (pompowanie typowe dla synthwave)."""
    t = np.arange(int(0.32 * SR)) / SR; dip = depth * np.exp(-((t / 0.13) ** 2)) * np.minimum(1, t / 0.004)
    g = np.ones(N)
    for bar in range(BARS):
        s = bar // 8
        if s in (0, 4) or (s == 7 and bar % 8 >= 4): continue
        for q in range(4):
            i = (round((bar * 4 + q) * BEAT * SR) + np.arange(len(dip))) % N; g[i] = np.minimum(g[i], 1 - dip)
    return g

KICK, SNARE, SNARE_S, HAT, HAT_O = kick(), snare(), snare(True), hat(), hat(True)

def main(out):
    arrange(); S = stems
    S['pad'] = filt(S['pad'], 180) * duck(0.55); S['bass'] = filt(S['bass'], 32) * duck(0.6)
    S['arp'] = filt(S['arp'], 220); S['lead'] = filt(S['lead'], 220, 8000)
    G = dict(pad=0.70, bass=0.36, arp=0.40, lead=0.52, bell=0.42, kick=0.46, snare=0.62, hat=0.36, fx=0.30)
    for k in S: S[k] = S[k] * G[k]
    send = 0.45 * S['pad'] + 0.5 * S['lead'] + 0.8 * S['bell'] + 0.35 * S['arp'] + 0.35 * S['snare'] + 1.0 * S['fx']
    wet = reverb(send, 2.6)
    ech = echo(S['arp'] * 0.8 + S['lead'] * 0.55 + S['bell'] * 0.8)
    mix = sum(S.values()) + 0.55 * wet + ech
    mix = filt(mix, 28)
    mix *= 0.9 / np.percentile(np.abs(mix), 99.9)
    mix = np.tanh(mix * 1.15); mix *= 0.89 / np.abs(mix).max()
    if '--stats' in sys.argv:
        for k in S: print(k, 'dB', [round(20 * np.log10(np.sqrt((S[k][:, i * N // 8:(i + 1) * N // 8] ** 2).mean()) + 1e-9)) for i in range(8)])
    e = round(EDGE * SR); mix = np.concatenate([mix[:, -e:], mix, mix[:, :e]], axis=1)
    pcm = (mix.T * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1',
                    '-metadata', 'title=Nocny pościg', '-metadata', 'comment=Utwor wlasny gry PVZ, tools/music/menu_theme.py',
                    '-c:a', 'libmp3lame', '-b:a', '192k', out], input=pcm, check=True)
    print('OK', out, 'pętla', LOOP, 's')

if __name__ == '__main__':
    main(next(a for a in sys.argv[1:] if not a.startswith('--')))
