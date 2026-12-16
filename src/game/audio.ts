class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private silent = true;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.5);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setSilent(silent: boolean): void {
    this.silent = silent;
  }

  private ready(): AudioContext | null {
    if (this.muted || this.silent || !this.ctx || !this.masterGain) return null;
    if (this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.08 * white) / 1.08;
      data[i] = white * 0.55 + last * 1.4;
    }
    return buffer;
  }

  public playWhoosh(intensity: 'light' | 'heavy' | 'dash'): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;
    const dur = intensity === 'heavy' ? 0.24 : intensity === 'dash' ? 0.19 : 0.14;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = intensity === 'dash' ? 1.1 : 1.9;
    const startFreq = intensity === 'heavy' ? 520 : intensity === 'dash' ? 680 : 920;
    const endFreq = intensity === 'heavy' ? 180 : intensity === 'dash' ? 210 : 320;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    const gain = ctx.createGain();
    const peak = intensity === 'heavy' ? 0.26 : intensity === 'dash' ? 0.18 : 0.16;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + dur * 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.4, dur + 0.02);
  }

  public playHit(heavy: boolean, ko = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;

    // Deep physical body thud
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const base = ko ? 115 : heavy ? 148 : 195;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(ko ? 32 : heavy ? 42 : 58, now + (ko ? 0.42 : heavy ? 0.2 : 0.11));

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(ko ? 0.7 : heavy ? 0.52 : 0.34, now);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + (ko ? 0.46 : heavy ? 0.22 : 0.12));

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (ko ? 0.48 : heavy ? 0.24 : 0.13));

    // Crisp transient slap
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(ko ? 1400 : heavy ? 2200 : 2800, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + (heavy ? 0.13 : 0.075));

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(ko ? 0.48 : heavy ? 0.38 : 0.26, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + (ko ? 0.18 : heavy ? 0.13 : 0.08));

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.22);
  }

  public playBlock(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.09);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 620;
    f.Q.value = 2.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

    src.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.08);
  }

  public playParry(): void {
    const ctx = this.ready();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Restrained resonant singing-steel harmonic chime
    const freqs = [880, 1318.5, 2140];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.992, now + 0.42);

      const g = ctx.createGain();
      const amp = idx === 0 ? 0.18 : idx === 1 ? 0.12 : 0.06;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36 + idx * 0.08);

      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.55);
    });
  }

  public playGuardBreak(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.28);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playStep(heavy = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = heavy ? 520 : 380;

    const g = ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.14 : 0.045, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.085 : 0.045));

    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.1);
  }

  public playGong(deep = false): void {
    const ctx = this.ready();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const root = deep ? 92 : 138;
    const partials = [
      { ratio: 1, amp: 0.26, dur: deep ? 1.55 : 0.95 },
      { ratio: 1.503, amp: 0.11, dur: deep ? 1.15 : 0.65 },
      { ratio: 2.38, amp: 0.055, dur: deep ? 0.7 : 0.42 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(root * p.ratio, now);
      osc.frequency.exponentialRampToValueAtTime(root * p.ratio * 0.985, now + p.dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.amp, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + p.dur + 0.05);
    }
  }
}

export const sound = new SoundEngine();
