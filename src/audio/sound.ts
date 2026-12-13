import type { SimEvent } from '../sim/index.ts';

/** The slice of the Web Audio API this file uses, so tests can stand in for the browser. */
export interface AudioLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  createGain(): any;
  createOscillator(): any;
  createBiquadFilter(): any;
  createBuffer(channels: number, length: number, rate: number): any;
  createBufferSource(): any;
  createDynamicsCompressor(): any;
  createMediaElementSource?(element: unknown): any;
}

const MAX_VOICES = 28;
/**
 * Master gain for every effect. Measured on 2026-12-13 in a fight at 5:00: 0.7 gave -30 LUFS, far under ordinary web audio;
 * 2.2 behind the effects limiter gives about -17.5 LUFS, about 2 LU over the ducked music and a mix near -16 LUFS (see docs/music.md).
 */
const SFX_LEVEL = 2.2;

/**
 * Procedural sound effects: every cue is a few oscillators or a burst of noise shaped with an envelope, and none is
 * loaded from a file (the background music is in music.ts). Browsers only allow audio after a gesture, so the context
 * is created on `unlock`.
 */
export class Sound {
  private ctx: AudioLike | undefined;
  private master: any;
  /** The last stage before the speakers: effects and, once routed, the music meet here so their sum cannot clip. */
  private bus: any;
  private noise: any;
  private voices = 0;
  private lastAt: Record<string, number> = {};
  /** A pause must stay silent even when a key press or click calls `unlock`. */
  private paused = false;
  private readonly makeContext: () => AudioLike | undefined;
  private readonly now: () => number;
  muted: boolean;
  /** The player's effects volume, 0 to 1, applied on top of SFX_LEVEL. */
  volume = 1;

  constructor(makeContext: () => AudioLike | undefined, muted = false, now: () => number = () => performance.now()) {
    this.makeContext = makeContext;
    this.muted = muted;
    this.now = now;
  }

  get ready(): boolean {
    return this.ctx !== undefined;
  }

  unlock(): void {
    if (!this.ctx) {
      this.ctx = this.makeContext();
      if (!this.ctx) return;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.gain();
      // The effects limiter keeps a burst of effects at the raised level in check; the bus limiter catches what the
      // effects and the music add up to.
      const limiter = (threshold: number): any => {
        const l = this.ctx!.createDynamicsCompressor();
        l.threshold.value = threshold;
        l.knee.value = 0;
        l.ratio.value = 20;
        l.attack.value = 0.003;
        l.release.value = 0.2;
        return l;
      };
      this.bus = limiter(-2);
      this.bus.connect(this.ctx.destination);
      this.master.connect(limiter(-7.5)).connect(this.bus);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0) as Float32Array;
      let s = 1234567;
      for (let i = 0; i < len; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        data[i] = s / 2147483648 - 1;
      }
    }
    if (!this.paused) void this.ctx.resume();
  }

  /** Sends a media element (a music deck) through the bus limiter; returns false when there is no context to route into. */
  route(element: unknown): boolean {
    if (!this.ctx?.createMediaElementSource || !this.bus) return false;
    this.ctx.createMediaElementSource(element).connect(this.bus);
    return true;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    this.applyGain();
  }

  private gain(): number {
    return this.muted ? 0 : SFX_LEVEL * this.volume;
  }

  private applyGain(): void {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.gain(), this.ctx.currentTime, 0.05);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    void (paused ? this.ctx.suspend() : this.ctx.resume());
  }

  /** At most one cue of a kind per `gap` milliseconds, so a crowd of hits does not become a wall of noise. */
  private ready_(key: string, gap: number): boolean {
    if (!this.ctx || this.muted || this.voices >= MAX_VOICES) return false;
    const t = this.now();
    if (t - (this.lastAt[key] ?? -1e9) < gap) return false;
    this.lastAt[key] = t;
    return true;
  }

  private done(node: { onended: (() => void) | null }): void {
    this.voices++;
    node.onended = () => { this.voices--; };
  }

  private tone(type: OscillatorType, from: number, to: number, dur: number, gain: number, delay = 0): void {
    const c = this.ctx!;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t0);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.01, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
    this.done(o);
  }

  private burst(kind: BiquadFilterType, freq: number, endFreq: number, dur: number, gain: number, delay = 0): void {
    const c = this.ctx!;
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noise;
    f.type = kind;
    f.frequency.setValueAtTime(freq, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.02);
    this.done(src);
  }

  cue(id: 'card' | 'start' | 'over'): void {
    if (!this.ready_(`cue-${id}`, 120)) return;
    if (id === 'card') { this.tone('sine', 660, 880, 0.14, 0.07); this.tone('sine', 990, 990, 0.18, 0.04, 0.05); }
    else if (id === 'start') { this.tone('triangle', 220, 440, 0.4, 0.12); this.tone('sine', 660, 660, 0.5, 0.06, 0.12); }
    else { this.tone('sawtooth', 220, 55, 1.2, 0.14); this.burst('lowpass', 800, 80, 1.0, 0.12); }
  }

  /** The entrance is scored against the same timeline the view plays (see spectacle-view.ts), so the delays below mirror its milestones. */
  private specEntrance(kind: number): void {
    if (kind === 4) {
      this.burst('bandpass', 260, 2600, 1.3, 0.13);
      this.tone('sawtooth', 60, 70, 1.6, 0.05);
      this.tone('square', 640, 380, 0.16, 0.09, 1.95);
      this.tone('sine', 1480, 1480, 0.5, 0.05, 1.95);
      this.burst('highpass', 3000, 900, 0.25, 0.12, 1.95);
      this.tone('sine', 180, 1100, 1.15, 0.08, 2.35);
    } else if (kind === 5) {
      this.burst('highpass', 5000, 700, 0.3, 0.2, 0.28);
      this.tone('sine', 2200, 260, 0.35, 0.1, 0.28);
      this.tone('sine', 70, 34, 0.7, 0.24, 1.7);
      this.burst('lowpass', 700, 90, 0.5, 0.14, 1.7);
    } else {
      this.tone('sine', 48, 72, 1.1, 0.22, 1.9);
      this.burst('lowpass', 420, 90, 1.1, 0.14, 1.9);
      this.burst('bandpass', 980, 320, 0.18, 0.10, 2.81);
    }
  }

  private specStrike(kind: number): void {
    if (kind === 4) { this.tone('sine', 110, 35, 1.0, 0.3); this.burst('lowpass', 900, 100, 0.9, 0.22); }
    else if (kind === 5) for (const [i, f] of [523, 659, 784, 1046].entries()) this.tone('triangle', f, f, 0.3, 0.07, i * 0.06);
    else { this.tone('sine', 112, 31, 0.46, 0.30); this.burst('lowpass', 1050, 95, 0.34, 0.20); }
  }

  handle(events: readonly SimEvent[]): void {
    if (!this.ctx || this.muted) return;
    for (const e of events) {
      switch (e.t) {
        case 'hit':
          if (this.ready_('hit', 55)) this.burst('highpass', e.immune ? 800 : 3200, 1500, 0.035, e.immune ? 0.025 : 0.05);
          break;
        case 'kill':
          if (this.ready_('kill', 38)) this.tone('triangle', 300 + Math.random() * 160, 120, 0.09, 0.07);
          break;
        case 'pickup':
          if (this.ready_('pickup', 45)) this.tone('sine', 880 + Math.random() * 120, 1500, 0.06, 0.035);
          break;
        case 'hurt':
          if (this.ready_('hurt', 120)) { this.tone('sine', 130, 50, 0.28, 0.28); this.burst('lowpass', 500, 120, 0.2, 0.18); }
          break;
        case 'swing':
          if (this.ready_('swing', 80)) this.burst('bandpass', 700, 1800, 0.14, 0.1);
          break;
        case 'terrain':
          if (e.kind === 0) for (const [i, f] of [523, 659, 784].entries()) this.tone('triangle', f, f, 0.25, 0.08, i * 0.08);
          else if (e.kind === 1) this.tone('sine', 300, 700, 0.5, 0.09);
          else if (e.kind === 2) { this.tone('sine', 120, 70, 0.7, 0.14); this.burst('lowpass', 500, 120, 0.6, 0.1); }
          else if (e.kind === 4) this.tone('sawtooth', 90, 420, 3.2, 0.07);
          else if (e.kind === 5) for (const [i, f] of [392, 494, 587].entries()) this.tone('sine', f, f, 0.5, 0.07, i * 0.25);
          else if (e.kind === 6) this.tone('sine', 70, 40, 1.2, 0.12);
          else for (let i = 0; i < 3; i++) this.tone('square', 160, 120, 0.15, 0.06, i * 0.18);
          break;
        case 'spec':
          if (e.phase === 0) this.specEntrance(e.kind);
          else if (e.phase === 1) this.specStrike(e.kind);
          else if (e.phase === 3) {
            this.tone('triangle', 218, 39, 0.29, 0.15);
            this.burst('bandpass', 1520, 180, 0.31, 0.17);
          }
          break;
        case 'bossLaser':
          if (e.stage === 'charge') this.tone('triangle', 84, 520, 1.08, 0.13);
          else { this.tone('sawtooth', 188, 56, 0.38, 0.17); this.burst('bandpass', 2200, 430, 0.31, 0.16); }
          break;
        case 'viralWave':
          this.burst('bandpass', 1350, 290, 0.42, 0.12);
          this.tone('sine', 128, 57, 0.38, 0.15);
          break;
        case 'landmark':
          for (const [i, f] of [587, 740, 880].entries()) this.tone('sine', f, f, 0.22, 0.09, i * 0.07);
          break;
        case 'spit':
          if (this.ready_('spit', 90)) this.burst('bandpass', 1500, 500, 0.12, 0.07);
          break;
        case 'beam':
          if (this.ready_('beam', 80)) this.tone('sine', 520, 1000, 0.16, 0.06);
          break;
        case 'ring':
          if (this.ready_('ring', 100)) { this.tone('sine', 150, 55, 0.45, 0.16); this.burst('lowpass', 900, 150, 0.35, 0.08); }
          break;
        case 'synergy':
          if (this.ready_('synergy', 140)) for (const [i, f] of [660 + e.id * 40, 990 + e.id * 60].entries()) this.tone('sine', f, f * 1.02, 0.28, 0.05, i * 0.06);
          break;
        case 'plugBreak':
          if (this.ready_('plugBreak', 120)) { this.burst('highpass', 1400, 600, 0.22, 0.12); this.tone('triangle', 330, 90, 0.2, 0.08); }
          break;
        case 'netThrow':
          if (this.ready_('net', 100)) this.burst('highpass', 1800, 4000, 0.12, 0.06);
          break;
        case 'shot':
          if (this.ready_('shot', 60)) this.tone('sine', 780, 1150, 0.07, 0.04);
          break;
        case 'levelup':
          if (this.ready_('levelup', 200)) for (const [i, f] of [523, 659, 784, 1047].entries()) this.tone('sine', f, f, 0.2, 0.09, i * 0.07);
          break;
        case 'pulse':
          if (!this.ready_('pulse', 150)) break;
          if (e.tone === 0) { this.tone('sawtooth', 90, 40, 0.35, 0.1); this.burst('lowpass', 1200, 200, 0.3, 0.07); }
          else if (e.tone === 1) { this.tone('sine', 420, 90, 0.6, 0.16); this.burst('highpass', 2500, 600, 0.4, 0.06); }
          else if (e.tone === 2) for (const [i, f] of [1175, 1568].entries()) this.tone('sine', f, f * 1.02, 0.35, 0.05, i * 0.06);
          else if (e.tone === 3) { this.tone('sine', 180, 330, 0.6, 0.09); this.burst('lowpass', 700, 250, 0.4, 0.05); }
          else if (e.tone === 4) { this.burst('highpass', 1200, 3500, 0.18, 0.16); this.tone('sine', 220, 110, 0.18, 0.1); }
          else this.tone('sawtooth', 200, 760, 0.3, 0.07);
          break;
        case 'summon':
          if (this.ready_('summon', 200)) for (const [i, f] of [660, 880, 990].entries()) this.tone('triangle', f, f * 1.5, 0.18, 0.05, i * 0.05);
          break;
        case 'boss':
          this.tone('sawtooth', 55, 40, 1.6, 0.22);
          this.tone('sawtooth', 58, 43, 1.6, 0.16);
          break;
        case 'bossMove':
          if (e.kind === 'aim') this.tone('triangle', e.half > 0 ? 160 : 90, e.half > 0 ? 420 : 380, e.half > 0 ? 0.8 : 1.0, 0.09);
          else if (e.kind === 'dash') { this.burst('lowpass', 400, 2200, 0.35, 0.14); this.tone('sawtooth', 70, 140, 0.35, 0.08); }
          else if (e.kind === 'impact') { this.tone('sine', 90, 35, 0.4, 0.25); this.burst('lowpass', 900, 100, 0.35, 0.15); }
          else if (e.kind === 'lash') { this.burst('highpass', 3000, 900, 0.22, 0.1); this.tone('triangle', 300, 120, 0.2, 0.05); }
          else if (e.kind === 'split') { this.tone('sine', 220, 440, 0.3, 0.1); this.tone('sine', 330, 660, 0.3, 0.08, 0.08); }
          else { this.tone('sawtooth', 160, 90, 0.6, 0.08); this.tone('sine', 500, 250, 0.5, 0.05); }
          break;
        case 'bossDown':
          for (const [i, f] of [392, 523, 659, 784, 1047].entries()) this.tone('triangle', f, f, 0.5, 0.1, i * 0.1);
          break;
        case 'blast':
          if (this.ready_('blast', 80)) { this.tone('sine', 95, 30, 0.45, 0.32); this.burst('lowpass', 600, 80, 0.4, 0.2); }
          break;
        case 'backlash':
          for (let i = 0; i < 3; i++) this.tone('square', 330, 330, 0.12, 0.07, i * 0.2);
          break;
        case 'loan':
          if (e.phase === 'pulse') this.tone('sine', 520, 780, 0.1, 0.04);
          else if (e.phase === 'open') this.tone('triangle', 220, 330, 0.25, 0.08);
          else if (e.phase === 'repaid') this.tone('sine', 440, 880, 0.2, 0.06);
          break;
        case 'reform':
          if (this.ready_('reform', 120)) this.tone('sine', 300, 520, 0.12, 0.035);
          break;
      }
    }
  }
}
