// Głos w publicznych lobby: dźwięk (Opus) idzie przez serwer gry tym samym połączeniem co reszta gry, a nie bezpośrednio
// między graczami, więc obcy nie poznają swoich adresów IP. Kto co słyszy, rozstrzyga serwer (server/voice.js).
const RATE = 48000, FRAME = 2880;  // 60 ms w paczce – mało paczek, a opóźnienie jeszcze niesłyszalne
const BITRATE = 20000;
const PRE = 3;                     // tyle paczek sprzed odezwania się wysyłamy przy stale włączonym mikrofonie (początek słowa)
const LAG = 0.12, LAG_MAX = 0.5;   // s: zapas na nierówne łącze i granica, od której nadrabiamy opóźnienie
const OPUS = { codec: 'opus', sampleRate: RATE, numberOfChannels: 1 };

export const canSpeak = () => typeof AudioEncoder === 'function' && typeof AudioWorkletNode === 'function';
export const canHear = () => typeof AudioDecoder === 'function';

// Kiedy zagrać paczkę: zaraz po poprzedniej, po ciszy z zapasem, a gdy zaległości urosły – wcale (null)
export function schedule(next, now) {
  if (next < now + 0.01) return now + LAG;
  return next > now + LAG_MAX ? null : next;
}

// Składa próbki o dowolnej częstotliwości w paczki po FRAME próbek 48 kHz
export class Framer {
  constructor(rate, out) { this.step = rate / RATE; this.out = out; this.pos = 0; this.last = 0; this.buf = new Float32Array(FRAME); this.n = 0; }
  push(x) {
    // pos = miejsce następnej próbki liczone od początku x; -1…0 to odcinek od ostatniej próbki poprzedniej porcji
    for (; this.pos <= x.length - 1; this.pos += this.step) {
      const i = Math.floor(this.pos), a = i < 0 ? this.last : x[i], b = x[i + 1] ?? a;
      this.buf[this.n++] = a + (b - a) * (this.pos - i);
      if (this.n === FRAME) { this.out(this.buf); this.buf = new Float32Array(FRAME); this.n = 0; }
    }
    this.pos -= x.length; this.last = x[x.length - 1];
  }
}

// Mikrofon → serwer
export class Uplink {
  constructor(send) { this.send = send; this.live = false; this.keep = false; this.pre = []; this.ts = 0; }
  // src = źródło z mikrofonu w kontekście ctx; null = mikrofon wyłączony
  async tap(ctx, src) {
    if (src === this.src) return;
    this.src = src; this.node?.disconnect(); this.node = null; this.pre = [];
    if (!src || !canSpeak()) return;
    try {
      await (ctx.voiceTap ||= ctx.audioWorklet.addModule('/js/voiceWorklet.js'));
      if (this.src !== src) return;
      const node = this.node = new AudioWorkletNode(ctx, 'voice-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      const framer = new Framer(ctx.sampleRate, (f) => this.frame(f));
      node.port.onmessage = (e) => { if (this.node === node) framer.push(e.data); };
      src.connect(node); node.connect(ctx.destination); // wyjście jest ciszą, ale bez podłączenia przeglądarka nie liczy węzła
    } catch (e) { console.warn('Czat głosowy: błąd połączenia', e); }
  }
  frame(f) {
    if (!this.live) { if (this.keep) { this.pre.push(f); if (this.pre.length > PRE) this.pre.shift(); } else this.pre = []; return; }
    for (const q of this.pre.splice(0)) this.encode(q);
    this.encode(f);
  }
  async open() {
    const cfg = { ...OPUS, bitrate: BITRATE }, best = { ...cfg, opus: { frameDuration: 60000, application: 'voip' } };
    const ok = await AudioEncoder.isConfigSupported(best).then((r) => r.supported, () => false);
    const enc = new AudioEncoder({
      output: (c) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); this.send(b); },
      error: () => { this.enc = null; },
    });
    enc.configure(ok ? best : cfg); return enc;
  }
  encode(f) {
    this.enc ||= this.open().catch(() => (this.enc = null));
    const ts = this.ts; this.ts += (FRAME / RATE) * 1e6;
    this.enc.then((enc) => {
      if (enc?.state !== 'configured') return;
      const d = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: FRAME, numberOfChannels: 1, timestamp: ts, data: f });
      enc.encode(d); d.close();
    });
  }
}

// Serwer → głośniki, osobno dla każdego mówiącego
export class Downlink {
  constructor() { this.next = 0; this.ts = 0; this.gain = 0; this.badAt = -1e9; }
  setGain(v) { if (v === this.gain) return; this.gain = v; this.out?.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  push(ctx, data) {
    if (!ctx || ctx.state !== 'running' || !canHear() || !this.gain) return;
    if (this.ctx !== ctx) { this.ctx = ctx; this.out = ctx.createGain(); this.out.gain.value = this.gain; this.out.connect(ctx.destination); this.next = 0; }
    if (this.dec?.state !== 'configured') {
      if (performance.now() - this.badAt < 1000) return; // ktoś wysyła śmieci
      this.dec = new AudioDecoder({ output: (d) => this.play(d), error: () => { this.badAt = performance.now(); } });
      this.dec.configure(OPUS);
    }
    this.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: this.ts, data })); this.ts += 60000;
  }
  play(d) {
    const n = d.numberOfFrames, at = schedule(this.next, this.ctx.currentTime);
    if (at == null || !n) return d.close();
    const buf = this.ctx.createBuffer(1, n, d.sampleRate);
    d.copyTo(buf.getChannelData(0), { planeIndex: 0, format: 'f32-planar' }); d.close();
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.out); s.start(at); this.next = at + buf.duration;
  }
  close() { if (this.dec && this.dec.state !== 'closed') this.dec.close(); this.out?.disconnect(); this.dec = this.out = this.ctx = null; }
}
