/** Every sound is synthesised on the spot. Nothing plays until the first click, tap or key unlocks audio. */
export class AudioEngine {
  muted = false;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private readonly last: Record<string, number> = {};
  private step = 0;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16;
    squash.ratio.value = 5;
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.75;
    this.out.connect(squash).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime, 0.02);
    return this.muted;
  }

  /** True at most once per `gap` seconds for each name, so a thousand hits do not become a thousand voices. */
  private ready(name: string, gap: number) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] ?? -1) < gap) return false;
    this.last[name] = now;
    return true;
  }

  private tone(type: OscillatorType, f0: number, f1: number, length: number, gain: number, delay = 0, attack = 0.003) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + length + 0.02);
  }

  private hiss(type: BiquadFilterType, f0: number, f1: number, q: number, length: number, gain: number, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + length);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.5, length + 0.02);
  }

  /** A hollow plastic "plop" with the wind-up mechanism ticking under it. */
  fire() {
    if (!this.ready('fire', 0.055)) return;
    const f = 250 + Math.random() * 60;
    this.tone('sine', f * 2.3, f, 0.075, 0.2);
    this.hiss('bandpass', 1900, 1100, 3, 0.03, 0.09);
    if (this.step++ % 2 === 0) this.hiss('bandpass', 5200, 4600, 9, 0.014, 0.2, 0.028);
  }

  /** Marimba run, higher and longer for bigger multipliers. */
  gate(value: number) {
    if (!this.ready('gate', 0.13)) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const base = 392 * 2 ** (Math.min(value, 10) / 14);
    const n = Math.min(5, 2 + Math.floor(value / 2));
    const from = this.step++ % 3;
    for (let i = 0; i < n; i++) {
      const f = base * 2 ** (scale[from + i] / 12);
      this.tone('sine', f, f, 0.3, 0.13, i * 0.045);
      this.tone('sine', f * 3.93, f * 3.93, 0.07, 0.05, i * 0.045);
    }
  }

  private clack(gain: number, delay: number) {
    const f = 1500 + Math.random() * 2600;
    this.hiss('bandpass', f, f * 0.8, 11, 0.035, gain, delay);
    this.tone('triangle', f * 0.42, f * 0.36, 0.022, gain * 0.35, delay);
  }

  clash() {
    if (!this.ready('clash', 0.045)) return;
    this.clack(0.5, 0);
    this.clack(0.32, 0.012 + Math.random() * 0.02);
  }

  knock() {
    if (!this.ready('knock', 0.05)) return;
    this.tone('triangle', 330, 190, 0.07, 0.3);
    this.hiss('bandpass', 900, 600, 4, 0.04, 0.25);
  }

  bossHit() {
    if (!this.ready('bossHit', 0.06)) return;
    this.tone('triangle', 190 + Math.random() * 40, 110, 0.08, 0.26);
    this.clack(0.35, 0);
  }

  shatter(size: number) {
    if (!this.ready('shatter', 0.08)) return;
    const n = Math.round(14 * size);
    for (let i = 0; i < n; i++) this.clack(0.5 * (1 - i / n), (i / n) ** 1.6 * 0.55 * size + Math.random() * 0.02);
    this.tone('sine', 170, 48, 0.24 * size, 0.42);
  }

  reward() {
    if (!this.ready('reward', 0.1)) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      this.tone('triangle', f, f, 0.26, 0.16, i * 0.06);
      this.tone('sine', f * 2, f * 2, 0.18, 0.07, i * 0.06);
    });
  }

  blast() {
    if (!this.ready('blast', 0.07)) return;
    this.tone('sine', 150, 36, 0.4, 0.6);
    this.hiss('lowpass', 1900, 160, 0.8, 0.36, 0.45);
  }

  jet() {
    if (!this.ready('jet', 1)) return;
    this.tone('sawtooth', 150, 430, 1.0, 0.07, 0, 0.3);
    this.tone('sawtooth', 430, 120, 1.3, 0.07, 1.0, 0.02);
    this.hiss('bandpass', 700, 2400, 1.4, 1.9, 0.14);
  }

  /** Toy drum roll when the wind-up drum crate pops. */
  drum() {
    if (!this.ready('drum', 0.2)) return;
    for (let i = 0; i < 8; i++) {
      this.hiss('bandpass', 180 + (i % 2) * 90, 120, 1.2, 0.07, 0.28, i * 0.055);
      this.tone('triangle', 140 + i * 18, 90, 0.08, 0.16, i * 0.055);
    }
    this.tone('sine', 520, 780, 0.22, 0.18, 0.42);
  }

  /** Hard plastic marble rolling and knocking studs. */
  marble() {
    if (!this.ready('marble', 0.25)) return;
    this.tone('sine', 220, 90, 0.35, 0.22);
    this.hiss('bandpass', 420, 900, 0.7, 0.45, 0.22);
    for (let i = 0; i < 5; i++) this.tone('triangle', 180 + i * 40, 110, 0.1, 0.14, 0.08 + i * 0.07);
  }

  /** Mode switch click — short plastic stud press. */
  mode() {
    if (!this.ready('mode', 0.05)) return;
    this.tone('triangle', 520, 380, 0.06, 0.22);
    this.hiss('bandpass', 2400, 1600, 6, 0.03, 0.16);
  }

  /** Roguelite card pick fanfare. */
  pick() {
    if (!this.ready('pick', 0.12)) return;
    [523, 659, 784].forEach((f, i) => this.tone('triangle', f, f * 1.01, 0.2, 0.16, i * 0.05));
  }

  /** Track switch lever thunk. */
  lever() {
    if (!this.ready('lever', 0.1)) return;
    this.tone('square', 220, 140, 0.08, 0.18);
    this.clack(0.4, 0.02);
  }

  /** Bounce pad boing. */
  bounce() {
    if (!this.ready('bounce', 0.08)) return;
    this.tone('sine', 280, 620, 0.14, 0.28);
    this.tone('triangle', 420, 900, 0.1, 0.12, 0.02);
  }

  /** Toaster: spring twang, then the bell. */
  toast() {
    if (!this.ready('toast', 0.2)) return;
    this.tone('triangle', 160, 520, 0.14, 0.3);
    this.hiss('bandpass', 1400, 2600, 3, 0.08, 0.2);
    this.tone('sine', 2093, 2093, 0.9, 0.16, 0.1);
    this.tone('sine', 4186, 4186, 0.5, 0.06, 0.1);
  }

  /** A long breath of wind from the windmill. */
  gust() {
    if (!this.ready('gust', 0.3)) return;
    this.hiss('bandpass', 420, 1300, 0.8, 0.7, 0.4);
    this.hiss('bandpass', 1300, 380, 0.8, 0.9, 0.34, 0.55);
  }

  /** Magnet: a wavering electric hum. */
  magnet() {
    if (!this.ready('magnet', 0.3)) return;
    for (let i = 0; i < 6; i++) this.tone('sawtooth', i % 2 ? 110 : 138, i % 2 ? 138 : 110, 0.5, 0.09, i * 0.45, 0.05);
    this.clack(0.5, 0);
  }

  /** Laser: a rising whine and a steady burn. */
  laser() {
    if (!this.ready('laser', 0.3)) return;
    this.tone('sawtooth', 240, 1400, 0.22, 0.12);
    this.tone('square', 880, 620, 1.4, 0.07, 0.18);
    this.hiss('highpass', 3200, 1800, 0.7, 1.4, 0.14, 0.18);
  }

  /** Pinball bumper: a bright double bell. */
  bumper() {
    if (!this.ready('bumper', 0.07)) return;
    const f = [1319, 1568, 1760][this.step++ % 3];
    this.tone('square', f, f, 0.09, 0.07);
    this.tone('sine', f * 2, f * 2, 0.16, 0.08, 0.03);
    this.tone('triangle', 200, 120, 0.05, 0.22);
  }

  /** One brick through a portal. */
  warp() {
    if (!this.ready('warp', 0.09)) return;
    this.tone('sine', 380, 1180, 0.16, 0.14);
    this.tone('sine', 1180, 560, 0.18, 0.09, 0.1);
  }

  /** Harsh warning sting when a red hazard gate eats bricks. */
  hazard() {
    if (!this.ready('hazard', 0.12)) return;
    this.tone('square', 220, 90, 0.16, 0.2);
    this.tone('sawtooth', 160, 70, 0.2, 0.12);
    this.hiss('bandpass', 900, 300, 2, 0.18, 0.22);
  }

  /** Ultimate ready / fire fanfare. */
  ult() {
    if (!this.ready('ult', 0.15)) return;
    [392, 523, 659, 784].forEach((f, i) => this.tone('triangle', f, f * 1.02, 0.22, 0.14, i * 0.045));
    this.hiss('bandpass', 1800, 900, 1.4, 0.25, 0.12, 0.08);
  }

  /** Soft UFO tractor hum. */
  ufo() {
    if (!this.ready('ufo', 0.25)) return;
    this.tone('sine', 180, 320, 0.55, 0.16);
    this.tone('triangle', 240, 420, 0.7, 0.1, 0.05);
    this.hiss('lowpass', 700, 220, 0.6, 0.6, 0.12);
  }

  /** Outpost tower collapse. */
  tower() {
    if (!this.ready('tower', 0.2)) return;
    this.tone('sine', 140, 48, 0.35, 0.45);
    this.shatter(1.1);
  }

  /** Soft night-light hum when the glow beacon fires. */
  beacon() {
    if (!this.ready('beacon', 0.3)) return;
    this.tone('sine', 330, 660, 0.55, 0.2);
    this.tone('triangle', 520, 1040, 0.7, 0.12, 0.05);
    this.tone('sine', 880, 1320, 0.45, 0.1, 0.18);
    this.hiss('lowpass', 1400, 400, 0.5, 0.55, 0.14);
  }

  charged() {
    if (!this.ready('charged', 0.5)) return;
    for (const [i, f] of [784, 1175, 1568].entries()) this.tone('triangle', f, f, 0.3, 0.15, i * 0.07);
  }

  champion() {
    if (!this.ready('champion', 0.2)) return;
    this.tone('sine', 110, 420, 0.28, 0.4);
    this.horn(392, 0.12, 0.16, 0.12);
    this.horn(587, 0.26, 0.34, 0.14);
  }

  roar() {
    if (!this.ready('roar', 0.4)) return;
    this.tone('sawtooth', 120, 58, 0.75, 0.24, 0, 0.08);
    this.tone('square', 87, 44, 0.75, 0.12, 0, 0.08);
    this.hiss('bandpass', 620, 210, 1.6, 0.7, 0.34);
  }

  breach() {
    if (!this.ready('breach', 0.15)) return;
    this.tone('square', 300, 140, 0.16, 0.16);
    this.shatter(0.6);
  }

  private horn(f: number, delay: number, length: number, gain: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(2400, t + 0.07);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.03);
    g.gain.setValueAtTime(gain, t + length * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + length);
    lp.connect(g).connect(this.out);
    for (const detune of [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(lp);
      o.start(t);
      o.stop(t + length + 0.02);
    }
  }

  win() {
    if (!this.ready('win', 1)) return;
    for (const [f, at, len] of [[196, 0, 0.16], [262, 0.17, 0.16], [330, 0.34, 0.16], [392, 0.51, 0.32], [330, 0.85, 0.15], [392, 1.01, 0.95]]) {
      this.horn(f, at, len, 0.17);
      this.horn(f / 2, at, len, 0.13);
    }
    for (const f of [523, 659]) this.horn(f, 1.01, 0.95, 0.09);
  }

  /** Slide whistle down, then the clatter. */
  lose() {
    if (!this.ready('lose', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const wobble = ctx.createOscillator();
    const depth = ctx.createGain();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(1250, t);
    o.frequency.exponentialRampToValueAtTime(230, t + 1.05);
    wobble.frequency.value = 7;
    depth.gain.value = 22;
    wobble.connect(depth).connect(o.frequency);
    g.gain.setValueAtTime(0.26, t);
    g.gain.setValueAtTime(0.26, t + 0.9);
    g.gain.linearRampToValueAtTime(0.0001, t + 1.1);
    o.connect(g).connect(this.out);
    for (const n of [o, wobble]) {
      n.start(t);
      n.stop(t + 1.15);
    }
    for (let i = 0; i < 12; i++) this.clack(0.5 * (1 - i / 14), 1.05 + (i / 12) ** 1.5 * 0.6);
  }
}
