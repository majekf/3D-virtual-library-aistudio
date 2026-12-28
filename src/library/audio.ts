/**
 * Optional 100% offline procedural Web Audio soundscape (fireplace crackle + gentle rain on glass).
 * Zero external audio files, zero licensing dependencies.
 */
export class LibraryAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private crackleTimer = 0;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    if (next === this.enabled) return;
    this.enabled = next;
    if (next) {
      this.start();
    } else {
      this.stop();
    }
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.025 * white) / 1.025;
        data[i] = last * 3.0;
      } else {
        data[i] = white * 0.4;
      }
    }
    return buffer;
  }

  private start(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();

      const master = this.ctx.createGain();
      master.gain.value = 0;
      master.connect(this.ctx.destination);
      this.masterGain = master;

      // Low warm hearth rumble (filtered brown noise)
      const rumble = this.ctx.createBufferSource();
      rumble.buffer = this.createNoiseBuffer(this.ctx, 4, true);
      rumble.loop = true;
      const rumbleFilter = this.ctx.createBiquadFilter();
      rumbleFilter.type = 'lowpass';
      rumbleFilter.frequency.value = 210;
      const rumbleGain = this.ctx.createGain();
      rumbleGain.gain.value = 0.24;
      rumble.connect(rumbleFilter).connect(rumbleGain).connect(master);
      rumble.start();

      // Soft muffled autumn rain against window glass
      const rain = this.ctx.createBufferSource();
      rain.buffer = this.createNoiseBuffer(this.ctx, 4, false);
      rain.loop = true;
      const rainBand = this.ctx.createBiquadFilter();
      rainBand.type = 'bandpass';
      rainBand.frequency.value = 1150;
      rainBand.Q.value = 0.55;
      const rainGain = this.ctx.createGain();
      rainGain.gain.value = 0.065;
      rain.connect(rainBand).connect(rainGain).connect(master);
      rain.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.linearRampToValueAtTime(0.45, now + 0.9);
    }

    // Randomized gentle wood crackle pops
    window.clearInterval(this.crackleTimer);
    this.crackleTimer = window.setInterval(() => {
      if (!this.enabled || !this.ctx || !this.masterGain || Math.random() > 0.42) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'highpass';
      bp.frequency.value = 900 + Math.random() * 1400;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140 + Math.random() * 320, now);
      gain.gain.setValueAtTime(0.06 * Math.random(), now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.025 + Math.random() * 0.03);
      osc.connect(bp).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.06);
    }, 180);
  }

  private stop(): void {
    window.clearInterval(this.crackleTimer);
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.linearRampToValueAtTime(0, now + 0.5);
    }
  }

  private ensureSfxContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) this.start();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /** Soft dry linen/wood rustle as a book slides out of the shelf row. */
  public playBookSlide(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 0.16, true);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.14);
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.17);
  }

  /** Quiet muted walnut thump when a book settles back onto its shelf. */
  public playBookPlace(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.09);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Delicate crisp paper flutter when flipping a page inside an open book. */
  public playPageFlip(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 0.22, false);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(2800, now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.21);
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.23);
  }

  public dispose(): void {
    this.enabled = false;
    window.clearInterval(this.crackleTimer);
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
