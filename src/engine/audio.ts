class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureCtx(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public unlock(): void {
    this.ensureCtx();
  }

  public noise(dur: number, freq: number, vol: number, q = 1): void {
    const a = this.ensureCtx();
    if (!a) return;
    const len = Math.max(1, Math.floor(a.sampleRate * dur));
    const buf = a.createBuffer(1, len, a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * (i / len));
    }
    const src = a.createBufferSource();
    const filter = a.createBiquadFilter();
    const gain = a.createGain();
    src.buffer = buf;
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(a.destination);
    src.start();
  }

  public castWhoosh(): void {
    const a = this.ensureCtx();
    if (!a) return;
    const now = a.currentTime;
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.28);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.28);
    osc.connect(g);
    g.connect(a.destination);
    osc.start(now);
    osc.stop(now + 0.29);
    this.noise(0.24, 1400, 0.12, 1.4);
  }

  public splash(power = 1): void {
    this.noise(0.32 * Math.min(1.4, power), 1250, Math.min(0.28, 0.18 * power), 0.9);
    const a = this.ensureCtx();
    if (!a) return;
    const now = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(220, now);
    o.frequency.exponentialRampToValueAtTime(75, now + 0.14);
    g.gain.setValueAtTime(0.07 * Math.min(1.3, power), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    o.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 0.17);
  }

  public nibbleTap(): void {
    const a = this.ensureCtx();
    if (!a) return;
    const now = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(520, now);
    o.frequency.exponentialRampToValueAtTime(280, now + 0.07);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    o.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 0.09);
  }

  public biteBell(): void {
    const a = this.ensureCtx();
    if (!a) return;
    [0, 0.11].forEach((offset, i) => {
      const now = a.currentTime + offset;
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(i === 0 ? 2350 : 2580, now);
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
      o.connect(g);
      g.connect(a.destination);
      o.start(now);
      o.stop(now + 0.19);
    });
  }

  public dragClick(pitchMul = 1): void {
    const a = this.ensureCtx();
    if (!a) return;
    const now = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(1600 * pitchMul, now);
    o.frequency.exponentialRampToValueAtTime(750 * pitchMul, now + 0.022);
    g.gain.setValueAtTime(0.03, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.024);
    o.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 0.026);
  }

  public birdChirp(): void {
    const a = this.ensureCtx();
    if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    const now = a.currentTime;
    const f0 = 2200 + Math.random() * 1400;
    o.frequency.setValueAtTime(f0, now);
    o.frequency.exponentialRampToValueAtTime(f0 * 1.45, now + 0.09);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.9, now + 0.18);
    g.gain.setValueAtTime(0.02, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);
    o.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 0.2);
  }

  public owlHoot(): void {
    const a = this.ensureCtx();
    if (!a) return;
    [0, 0.45, 0.75].forEach((off, idx) => {
      const o = a.createOscillator();
      const g = a.createGain();
      const now = a.currentTime + off;
      const base = idx === 2 ? 360 : 410;
      o.type = 'sine';
      o.frequency.setValueAtTime(base, now);
      o.frequency.exponentialRampToValueAtTime(base * 0.86, now + 0.28);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.036, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
      o.connect(g);
      g.connect(a.destination);
      o.start(now);
      o.stop(now + 0.34);
    });
  }

  public wolfHowl(): void {
    const a = this.ensureCtx();
    if (!a) return;
    const o = a.createOscillator();
    const fl = a.createBiquadFilter();
    const g = a.createGain();
    const now = a.currentTime;
    o.type = 'triangle';
    fl.type = 'lowpass';
    fl.frequency.value = 720;
    o.frequency.setValueAtTime(210, now);
    o.frequency.exponentialRampToValueAtTime(340, now + 0.6);
    o.frequency.linearRampToValueAtTime(325, now + 1.55);
    o.frequency.exponentialRampToValueAtTime(195, now + 2.5);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.038, now + 0.45);
    g.gain.setValueAtTime(0.032, now + 1.45);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 2.6);
    o.connect(fl);
    fl.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 2.65);
  }

  public frogCroak(): void {
    const a = this.ensureCtx();
    if (!a) return;
    [0, 0.16].forEach((off) => {
      const o = a.createOscillator();
      const g = a.createGain();
      const now = a.currentTime + off;
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(115, now);
      o.frequency.exponentialRampToValueAtTime(175, now + 0.09);
      g.gain.setValueAtTime(0.015, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
      o.connect(g);
      g.connect(a.destination);
      o.start(now);
      o.stop(now + 0.12);
    });
  }

  public gullCall(): void {
    const a = this.ensureCtx();
    if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    const now = a.currentTime;
    o.type = 'triangle';
    o.frequency.setValueAtTime(1450, now);
    o.frequency.exponentialRampToValueAtTime(980, now + 0.22);
    g.gain.setValueAtTime(0.025, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    o.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 0.26);
  }

  public mosquitoBuzz(): void {
    const a = this.ensureCtx();
    if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    const now = a.currentTime;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(380, now);
    o.frequency.linearRampToValueAtTime(460, now + 0.22);
    o.frequency.linearRampToValueAtTime(350, now + 0.45);
    g.gain.setValueAtTime(0.012, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.48);
    o.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 0.5);
  }

  public ping(): void {
    const a = this.ensureCtx();
    if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    const now = a.currentTime;
    o.frequency.setValueAtTime(880, now);
    o.frequency.setValueAtTime(1320, now + 0.1);
    g.gain.setValueAtTime(0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    o.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 0.31);
  }

  public cashChime(): void {
    const a = this.ensureCtx();
    if (!a) return;
    [1046, 1318, 1568].forEach((freq, i) => {
      const o = a.createOscillator();
      const g = a.createGain();
      const now = a.currentTime + i * 0.055;
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.045, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.2);
      o.connect(g);
      g.connect(a.destination);
      o.start(now);
      o.stop(now + 0.22);
    });
  }

  public sneeze(): void {
    const a = this.ensureCtx();
    if (!a) return;
    // Quick inhale before sharp burst
    this.noise(0.11, 2100, 0.06, 1.8);
    window.setTimeout(() => {
      this.noise(0.24, 1650, 0.26, 0.7);
      const o = a.createOscillator();
      const g = a.createGain();
      const now = a.currentTime;
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(340, now);
      o.frequency.exponentialRampToValueAtTime(110, now + 0.2);
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      o.connect(g);
      g.connect(a.destination);
      o.start(now);
      o.stop(now + 0.24);
    }, 115);
  }

  public woodCreak(): void {
    const a = this.ensureCtx();
    if (!a) return;
    const now = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(140, now);
    o.frequency.linearRampToValueAtTime(92, now + 0.16);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    o.connect(g);
    g.connect(a.destination);
    o.start(now);
    o.stop(now + 0.19);
  }
}

export const soundEngine = new SoundEngine();
