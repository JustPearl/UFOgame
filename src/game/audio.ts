/* Procedural WebAudio — no assets. Cozy night ambience + creepy stingers. */

export class AudioMan {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private cricketTimer: number | null = null;
  private geigerTimer: number | null = null;
  muted = false;
  private started = false;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(this.ctx.destination);

      // shared noise buffer
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
    }
  }

  footstep(sprint = false) {
    if (!this.ctx || !this.master || !this.noiseBuf || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = (sprint ? 1.3 : 0.95) * (0.88 + Math.random() * 0.24);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = sprint ? 320 : 230;
    const g = ctx.createGain();
    g.gain.setValueAtTime(sprint ? 0.09 : 0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.2, 0.09);
    src.stop(t + 0.12);
  }

  /* ---------------- ambience ---------------- */

  startAmbient() {
    if (!this.ctx || !this.master || this.started) return;
    this.started = true;
    const ctx = this.ctx;

    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0;
    this.ambientGain.gain.setTargetAtTime(0.16, ctx.currentTime, 2.5);
    this.ambientGain.connect(this.master);

    // deep drone — two detuned triangles
    const mk = (freq: number, type: OscillatorType, g: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(this.ambientGain as GainNode);
      o.start();
      return o;
    };
    mk(55, "triangle", 0.5);
    mk(55.8, "triangle", 0.4);
    mk(110.6, "sine", 0.12);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.05;
    lfo.connect(lfoG).connect(this.ambientGain.gain);
    lfo.start();

    // wind — looping noise through wandering bandpass
    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 320;
      bp.Q.value = 0.6;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0.05;
      src.connect(bp).connect(this.windGain).connect(this.master);
      src.start();
      const wLfo = ctx.createOscillator();
      wLfo.frequency.value = 0.11;
      const wLfoG = ctx.createGain();
      wLfoG.gain.value = 140;
      wLfo.connect(wLfoG).connect(bp.frequency);
      wLfo.start();
    }

    // crickets
    const chirp = () => {
      if (!this.ctx || !this.master) return;
      const t = this.ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const o = this.ctx.createOscillator();
        o.type = "square";
        o.frequency.value = 4300 + Math.random() * 500;
        const g = this.ctx.createGain();
        const st = t + i * 0.07;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(0.014, st + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.055);
        o.connect(g).connect(this.master);
        o.start(st);
        o.stop(st + 0.08);
      }
    };
    const loop = () => {
      chirp();
      this.cricketTimer = window.setTimeout(loop, 500 + Math.random() * 1600);
    };
    this.cricketTimer = window.setTimeout(loop, 900);
  }

  stopAmbient() {
    if (this.cricketTimer) clearTimeout(this.cricketTimer);
    this.cricketTimer = null;
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    }
    this.started = false;
  }

  /* ---------------- one-shots ---------------- */

  private blip(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, when = 0) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noiseBurst(dur: number, gain: number, hp: number, when = 0) {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = hp;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  ui() { this.blip(760, 0.06, "square", 0.06); }
  uiBack() { this.blip(420, 0.07, "square", 0.05); }

  shutter() {
    this.noiseBurst(0.05, 0.22, 1400);
    this.blip(900, 0.05, "square", 0.14, 260);
    this.blip(1900, 0.1, "sine", 0.08, 2900, 0.03); // capacitor whine
    this.blip(300, 0.28, "sawtooth", 0.05, 950, 0.18); // eject motor
  }

  geiger() { this.noiseBurst(0.018, 0.05, 2400); }

  setGeigerRate(rate: number) {
    // rate 0..1 → ticks per second 0..14
    if (this.geigerTimer) { clearInterval(this.geigerTimer); this.geigerTimer = null; }
    if (rate <= 0.02) return;
    const ms = Math.max(60, 1000 / (rate * 14));
    this.geigerTimer = window.setInterval(() => {
      if (Math.random() < 0.85) this.geiger();
    }, ms);
  }

  stopGeiger() { this.setGeigerRate(0); }

  spawnSting(kind: string) {
    switch (kind) {
      case "saucer":
        this.blip(220, 0.9, "sine", 0.08, 233);
        this.blip(330, 0.9, "sine", 0.05, 349, 0.05);
        break;
      case "orbs":
        this.blip(1180, 0.12, "sine", 0.06, 1560);
        this.blip(1180, 0.12, "sine", 0.05, 1560, 0.14);
        break;
      case "mothman":
        this.blip(110, 1.6, "sawtooth", 0.09, 104);
        this.blip(155.6, 1.6, "sawtooth", 0.07, 148, 0.04); // tritone
        this.noiseBurst(1.2, 0.05, 300);
        break;
      case "ghost":
        this.blip(660, 1.1, "sine", 0.05, 622);
        this.noiseBurst(0.9, 0.03, 600);
        break;
      case "cropcircle":
        this.blip(90, 1.4, "triangle", 0.1, 60);
        this.blip(135, 1.4, "triangle", 0.06, 90, 0.1);
        break;
      default:
        this.blip(180, 0.8, "sine", 0.08, 200);
    }
  }

  mothStep() {
    this.noiseBurst(0.25, 0.09, 180);
    this.blip(70, 0.3, "sine", 0.12, 55);
  }

  beam() {
    this.blip(140, 1.8, "sawtooth", 0.05, 420);
    this.blip(70, 1.8, "triangle", 0.07, 210, 0.1);
  }

  success(big: boolean) {
    this.blip(523, 0.16, "sine", 0.1);
    this.blip(784, 0.2, "sine", 0.1, undefined, 0.1);
    if (big) {
      this.blip(1046, 0.3, "sine", 0.09, undefined, 0.22);
      this.blip(1568, 0.4, "sine", 0.06, undefined, 0.34);
    }
  }

  blankThud() {
    this.blip(110, 0.3, "sine", 0.14, 55);
    this.noiseBurst(0.2, 0.06, 200);
  }

  cowMoo() {
    this.blip(196, 0.5, "sawtooth", 0.05, 160);
    this.blip(98, 0.5, "triangle", 0.06, 82, 0.05);
  }

  nightChime() {
    [392, 494, 587, 784].forEach((f, i) => this.blip(f, 0.5, "sine", 0.07, undefined, i * 0.16));
  }

  gameOverSting() {
    [330, 311, 233, 155].forEach((f, i) => this.blip(f, 0.7, "triangle", 0.1, f * 0.97, i * 0.24));
  }

  destroy() {
    this.stopGeiger();
    if (this.cricketTimer) clearTimeout(this.cricketTimer);
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null;
  }
}
