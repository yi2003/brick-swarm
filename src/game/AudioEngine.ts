import type { BossAttack } from './LevelData';
import type { ModeId } from './Modes';

/**
 * Procedural tabletop-toy audio engine.
 * Separates routine chatter (fire/clash/gate) onto a duckable background bus so heavy impacts
 * (champion punches, shield breaks, boss part detachments, barricade shatters) punch through cleanly.
 */
export class AudioEngine {
  muted = false;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private bgBus!: GainNode;
  private heavyBus!: GainNode;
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
    this.out.gain.value = this.muted ? 0 : 0.78;
    this.out.connect(squash).connect(ctx.destination);

    this.bgBus = ctx.createGain();
    this.bgBus.gain.value = 1;
    this.bgBus.connect(this.out);

    this.heavyBus = ctx.createGain();
    this.heavyBus.gain.value = 1;
    this.heavyBus.connect(this.out);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.78, this.ctx.currentTime, 0.02);
    return this.muted;
  }

  /** Briefly ducks routine fire/clash/gate audio so heavy impacts land with weight. */
  private duck(level = 0.28, recover = 0.24) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bgBus.gain.cancelScheduledValues(t);
    this.bgBus.gain.setTargetAtTime(level, t, 0.01);
    this.bgBus.gain.setTargetAtTime(1, t + 0.06, recover * 0.45);
  }

  /** True at most once per `gap` seconds for each name, so a thousand hits do not become a thousand voices. */
  private ready(name: string, gap: number) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] ?? -1) < gap) return false;
    this.last[name] = now;
    return true;
  }

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    length: number,
    gain: number,
    delay = 0,
    attack = 0.003,
    heavy = false,
    cutoff = 0,
  ) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    const dest = heavy ? this.heavyBus : this.bgBus;
    if (cutoff > 0) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(cutoff, t);
      o.connect(lp).connect(g).connect(dest);
    } else {
      o.connect(g).connect(dest);
    }
    o.start(t);
    o.stop(t + length + 0.025);
  }

  private hiss(
    type: BiquadFilterType,
    f0: number,
    f1: number,
    q: number,
    length: number,
    gain: number,
    delay = 0,
    heavy = false,
  ) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.004, length * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(f).connect(g).connect(heavy ? this.heavyBus : this.bgBus);
    s.start(t, Math.random() * 0.5, length + 0.025);
  }

  /** Tactile plastic/wood thud: short sub-body + warm resonant knock + crisp transient snap. */
  private woodThud(f0: number, f1: number, len: number, gain: number, delay = 0, heavy = true) {
    this.tone('sine', f0, f1, len, gain, delay, 0.002, heavy);
    this.tone('triangle', f0 * 1.85, f1 * 1.25, len * 0.55, gain * 0.55, delay, 0.002, heavy, 950);
    this.hiss('bandpass', 720, 320, 2.2, Math.min(0.055, len * 0.35), gain * 0.65, delay, heavy);
  }

  private clack(gain: number, delay: number, heavy = false) {
    const f = 1200 + Math.random() * 1900;
    this.hiss('bandpass', f, f * 0.72, 8.5, 0.032, gain, delay, heavy);
    this.tone('triangle', f * 0.38, f * 0.3, 0.024, gain * 0.32, delay, 0.002, heavy, 2400);
  }

  /** 4-troop distinct cannon firing sounds (plastic plop, spread rattle, shield thunk, bomber mortar). */
  fire(mode: ModeId = 'standard') {
    if (!this.ready('fire', 0.06)) return;
    if (mode === 'spread') {
      const f = 310 + Math.random() * 50;
      this.tone('triangle', f * 1.9, f, 0.065, 0.14, 0, 0.002, false, 1800);
      this.hiss('bandpass', 2400, 1400, 3.6, 0.028, 0.09);
      this.hiss('bandpass', 3200, 2100, 5, 0.022, 0.07, 0.024);
    } else if (mode === 'shield') {
      const f = 165 + Math.random() * 25;
      this.tone('sine', f * 1.8, f * 0.72, 0.095, 0.22);
      this.tone('triangle', f * 2.4, f * 1.1, 0.055, 0.12, 0, 0.002, false, 820);
      this.hiss('bandpass', 950, 520, 3.2, 0.038, 0.12);
    } else if (mode === 'bomber') {
      const f = 140 + Math.random() * 20;
      this.tone('sine', f * 1.65, f * 0.55, 0.11, 0.24);
      this.hiss('lowpass', 1400, 420, 1.4, 0.06, 0.14);
      this.hiss('bandpass', 3600, 2200, 4, 0.04, 0.06, 0.015);
    } else {
      const f = 250 + Math.random() * 55;
      this.tone('sine', f * 2.1, f, 0.07, 0.16);
      this.hiss('bandpass', 1800, 1050, 3.2, 0.026, 0.075);
      if (this.step++ % 2 === 0) this.hiss('bandpass', 4400, 3600, 8, 0.012, 0.11, 0.025);
    }
  }

  /** Warm, throttled wooden marimba tap — avoids noisy high-frequency clutter during big swarms. */
  gate(value: number) {
    if (!this.ready('gate', 0.28)) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const base = 330 * 2 ** (Math.min(value, 8) / 16);
    const n = Math.min(3, 2 + Math.floor(value / 4));
    const from = this.step++ % 3;
    for (let i = 0; i < n; i++) {
      const f = base * 2 ** (scale[from + i] / 12);
      this.tone('sine', f, f * 0.995, 0.2, 0.065, i * 0.045);
      this.tone('triangle', f * 2.98, f * 2.95, 0.045, 0.022, i * 0.045, 0.002, false, 2200);
    }
  }

  clash() {
    if (!this.ready('clash', 0.055)) return;
    this.clack(0.36, 0);
    this.clack(0.22, 0.014 + Math.random() * 0.018);
  }

  knock() {
    if (!this.ready('knock', 0.06)) return;
    this.tone('triangle', 290, 165, 0.065, 0.22, 0, 0.002, false, 1200);
    this.hiss('bandpass', 840, 520, 3.8, 0.036, 0.18);
  }

  bossHit() {
    if (!this.ready('bossHit', 0.065)) return;
    this.tone('triangle', 175 + Math.random() * 32, 95, 0.075, 0.22, 0, 0.002, false, 900);
    this.clack(0.26, 0);
  }

  /** Heavy Champion / Golem strike on Boss — chunky sub-punch + tactile wood/plastic snap. */
  heavyHit() {
    if (!this.ready('heavyHit', 0.08)) return;
    this.duck(0.25, 0.28);
    this.woodThud(148, 42, 0.3, 0.58, 0, true);
    this.woodThud(260, 88, 0.16, 0.34, 0.015, true);
    this.hiss('bandpass', 1550, 480, 2.4, 0.11, 0.38, 0, true);
    this.clack(0.45, 0.02, true);
    this.clack(0.32, 0.055, true);
  }

  /** Boss shield shattered — hollow plastic snap + bright crack + deep bass drop. */
  shieldBreak() {
    if (!this.ready('shieldBreak', 0.12)) return;
    this.duck(0.22, 0.32);
    this.woodThud(170, 46, 0.32, 0.52, 0, true);
    this.hiss('bandpass', 2600, 900, 3.5, 0.16, 0.42, 0, true);
    for (let i = 0; i < 6; i++) this.clack(0.42 * (1 - i / 7), 0.02 + i * 0.032, true);
    this.tone('triangle', 680, 340, 0.18, 0.18, 0.01, 0.002, true, 1900);
  }

  /** Boss part (claw / wing / tentacle / armor) snapped off and smashed on the lane. */
  partBreak() {
    if (!this.ready('partBreak', 0.1)) return;
    this.duck(0.22, 0.34);
    this.woodThud(135, 38, 0.34, 0.6, 0, true);
    this.hiss('lowpass', 1350, 220, 1.2, 0.22, 0.42, 0, true);
    for (let i = 0; i < 8; i++) this.clack(0.48 * (1 - i / 9), 0.02 + i * 0.035 + Math.random() * 0.015, true);
  }

  /** Urgent dual-tone warning siren when an L5-L8 Enemy ULT starts telegraphing. */
  ultAlarm() {
    if (!this.ready('ultAlarm', 0.35)) return;
    this.duck(0.45, 0.35);
    this.tone('triangle', 520, 740, 0.18, 0.24, 0, 0.01, true, 1900);
    this.tone('triangle', 520, 740, 0.18, 0.24, 0.24, 0.01, true, 1900);
    this.woodThud(120, 58, 0.28, 0.34, 0, true);
  }

  /** Deep-sea / EMP / artillery / Leap Slam Enemy ULT trigger punch. */
  enemyUlt() {
    if (!this.ready('enemyUlt', 0.25)) return;
    this.duck(0.22, 0.38);
    this.woodThud(130, 34, 0.42, 0.62, 0, true);
    this.hiss('bandpass', 1400, 260, 1.8, 0.38, 0.42, 0, true);
    this.tone('triangle', 260, 78, 0.36, 0.24, 0.02, 0.01, true, 900);
  }

  /** Focused thin crystalline eye laser beam zap (L9 Diamond Cyclops). */
  eyeBeam(frenzy = false) {
    if (!this.ready('eyeBeam', 0.16)) return;
    this.duck(0.28, 0.32);
    this.woodThud(frenzy ? 165 : 138, 46, 0.26, 0.48, 0, true);
    this.tone('triangle', frenzy ? 980 : 780, frenzy ? 420 : 320, 0.36, 0.22, 0, 0.008, true, 2200);
    this.hiss('bandpass', frenzy ? 2800 : 2100, 900, 4.2, 0.34, 0.26, 0.01, true);
  }

  /** Dramatic crimson overdrive revival surge (L9 Diamond Cyclops Frenzy). */
  frenzyRevive() {
    if (!this.ready('frenzyRevive', 0.4)) return;
    this.duck(0.18, 0.5);
    this.woodThud(110, 36, 0.45, 0.66, 0, true);
    this.tone('triangle', 220, 620, 0.48, 0.26, 0.02, 0.02, true, 1600);
    this.hiss('bandpass', 800, 2400, 2.2, 0.45, 0.34, 0.04, true);
  }

  /** Three distinct boss attack telegraph cues (slam / boulder / shockwave). */
  telegraph(kind: BossAttack) {
    if (!this.ready(`telegraph_${kind}`, 0.35)) return;
    this.duck(0.55, 0.22);
    if (kind === 'slam') {
      // Heavy hollow double-thump stomp buildup
      this.woodThud(118, 52, 0.22, 0.42, 0, true);
      this.woodThud(140, 58, 0.24, 0.48, 0.19, true);
      this.hiss('bandpass', 580, 920, 2.5, 0.26, 0.2, 0.08, true);
    } else if (kind === 'boulder') {
      // Whistling lob arc + pebble clatter warning (matches 1.0s windup)
      this.tone('sine', 760, 410, 0.55, 0.16, 0, 0.025, true);
      this.tone('triangle', 380, 220, 0.45, 0.12, 0.05, 0.02, true, 900);
      this.clack(0.32, 0.04, true);
      this.clack(0.26, 0.16, true);
    } else {
      // Sweeping resonant horizontal shockwave whoosh
      this.hiss('bandpass', 240, 1180, 2.2, 0.52, 0.34, 0, true);
      this.tone('triangle', 92, 148, 0.48, 0.26, 0, 0.03, true, 420);
    }
  }

  shatter(size: number) {
    if (!this.ready('shatter', 0.08)) return;
    if (size >= 1) this.duck(0.3, 0.28);
    const n = Math.round(14 * size);
    for (let i = 0; i < n; i++) this.clack(0.46 * (1 - i / n), (i / n) ** 1.6 * 0.52 * size + Math.random() * 0.02, size >= 1);
    this.woodThud(160, 44, 0.26 * size, 0.44, 0, true);
  }

  reward() {
    if (!this.ready('reward', 0.1)) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      this.tone('triangle', f, f, 0.24, 0.14, i * 0.055, 0.003, true, 3200);
      this.tone('sine', f * 2, f * 2, 0.16, 0.05, i * 0.055, 0.003, true);
    });
  }

  blast() {
    if (!this.ready('blast', 0.07)) return;
    this.duck(0.35, 0.24);
    this.woodThud(145, 34, 0.38, 0.55, 0, true);
    this.hiss('lowpass', 1500, 150, 0.9, 0.34, 0.4, 0, true);
  }

  jet() {
    if (!this.ready('jet', 1)) return;
    this.tone('triangle', 140, 360, 0.95, 0.11, 0, 0.25, true, 900);
    this.tone('triangle', 360, 115, 1.25, 0.1, 0.95, 0.02, true, 750);
    this.hiss('bandpass', 650, 1900, 1.3, 1.85, 0.16, 0, true);
  }

  /** Toy drum roll when the wind-up drum crate pops. */
  drum() {
    if (!this.ready('drum', 0.2)) return;
    for (let i = 0; i < 8; i++) {
      this.hiss('bandpass', 210 + (i % 2) * 85, 130, 1.4, 0.065, 0.25, i * 0.055, true);
      this.tone('triangle', 145 + i * 16, 88, 0.075, 0.16, i * 0.055, 0.002, true, 700);
    }
    this.tone('sine', 520, 780, 0.2, 0.16, 0.42, 0.004, true);
  }

  /** Hard plastic marble rolling and knocking studs. */
  marble() {
    if (!this.ready('marble', 0.25)) return;
    this.tone('sine', 210, 88, 0.32, 0.22, 0, 0.004, true);
    this.hiss('bandpass', 420, 860, 0.8, 0.42, 0.2, 0, true);
    for (let i = 0; i < 5; i++) this.tone('triangle', 175 + i * 36, 105, 0.095, 0.14, 0.08 + i * 0.07, 0.003, true, 900);
  }

  /** Mode switch click — short plastic stud press. */
  mode() {
    if (!this.ready('mode', 0.05)) return;
    this.tone('triangle', 490, 340, 0.055, 0.18, 0, 0.002, true, 1600);
    this.hiss('bandpass', 2100, 1350, 5.5, 0.028, 0.14, 0, true);
  }

  /** Mod pick fanfare. */
  pick() {
    if (!this.ready('pick', 0.12)) return;
    [523, 659, 784].forEach((f, i) => this.tone('triangle', f, f * 1.01, 0.2, 0.15, i * 0.05, 0.003, true, 2800));
  }

  /** Track switch lever thunk (wooden click, no raw square wave). */
  lever() {
    if (!this.ready('lever', 0.1)) return;
    this.woodThud(240, 125, 0.09, 0.26, 0, true);
    this.clack(0.36, 0.02, true);
  }

  /** Bounce pad boing. */
  bounce() {
    if (!this.ready('bounce', 0.08)) return;
    this.tone('sine', 270, 590, 0.14, 0.24, 0, 0.003, true);
    this.tone('triangle', 410, 860, 0.1, 0.1, 0.02, 0.003, true, 2200);
  }

  /** Toaster: spring twang, then the bell. */
  toast() {
    if (!this.ready('toast', 0.2)) return;
    this.tone('triangle', 160, 510, 0.14, 0.28, 0, 0.003, true, 1800);
    this.hiss('bandpass', 1400, 2500, 3, 0.08, 0.18, 0, true);
    this.tone('sine', 2093, 2093, 0.85, 0.14, 0.1, 0.003, true);
    this.tone('sine', 4186, 4186, 0.45, 0.05, 0.1, 0.003, true);
  }

  /** A long breath of wind from the windmill. */
  gust() {
    if (!this.ready('gust', 0.3)) return;
    this.duck(0.45, 0.35);
    this.hiss('bandpass', 420, 1250, 0.85, 0.7, 0.36, 0, true);
    this.hiss('bandpass', 1250, 360, 0.85, 0.9, 0.3, 0.55, true);
  }

  /** Magnet: warm lowpass-filtered hum (replaces raw sawtooth buzz). */
  magnet() {
    if (!this.ready('magnet', 0.3)) return;
    for (let i = 0; i < 6; i++) {
      this.tone('triangle', i % 2 ? 105 : 132, i % 2 ? 132 : 105, 0.48, 0.12, i * 0.45, 0.05, true, 420);
      this.tone('sine', i % 2 ? 210 : 264, i % 2 ? 264 : 210, 0.48, 0.05, i * 0.45, 0.05, true);
    }
    this.clack(0.44, 0, true);
  }

  /** Laser: warm filtered resonant beam sweep (replaces the harsh 1.4s pure square wave). */
  laser() {
    if (!this.ready('laser', 0.3)) return;
    this.duck(0.32, 0.4);
    // Warm charge-up chime + low sub thrum
    this.tone('triangle', 220, 680, 0.22, 0.16, 0, 0.015, true, 1600);
    this.woodThud(150, 72, 0.2, 0.32, 0.16, true);
    // Filtered dual-triangle beam resonance + airy plasma shimmer (zero square wave)
    this.tone('triangle', 320, 210, 1.35, 0.12, 0.18, 0.04, true, 1100);
    this.tone('sine', 640, 420, 1.35, 0.075, 0.18, 0.04, true);
    this.tone('sine', 110, 82, 1.35, 0.18, 0.18, 0.05, true);
    this.hiss('bandpass', 1800, 760, 2.6, 1.35, 0.18, 0.18, true);
  }

  /** Pinball bumper: bright wooden bell chime (replaces raw square). */
  bumper() {
    if (!this.ready('bumper', 0.07)) return;
    const f = [1319, 1568, 1760][this.step++ % 3];
    this.tone('triangle', f, f, 0.1, 0.11, 0, 0.002, true, 3200);
    this.tone('sine', f * 1.5, f * 1.5, 0.16, 0.07, 0.025, 0.002, true);
    this.woodThud(210, 110, 0.06, 0.22, 0, true);
  }

  /** One brick through a portal. */
  warp() {
    if (!this.ready('warp', 0.11)) return;
    this.tone('sine', 380, 1100, 0.14, 0.11);
    this.tone('sine', 1100, 540, 0.16, 0.07, 0.08);
  }

  /** Low hollow warning thud when a red hazard gate eats bricks (no harsh square/saw). */
  hazard() {
    if (!this.ready('hazard', 0.16)) return;
    this.woodThud(190, 78, 0.18, 0.3, 0, true);
    this.tone('triangle', 148, 66, 0.2, 0.16, 0.02, 0.004, true, 480);
    this.hiss('bandpass', 780, 260, 2.2, 0.16, 0.2, 0, true);
  }

  /** Ultimate ready / fire fanfare. */
  ult() {
    if (!this.ready('ult', 0.15)) return;
    this.duck(0.35, 0.25);
    [392, 523, 659, 784].forEach((f, i) => this.tone('triangle', f, f * 1.02, 0.22, 0.15, i * 0.045, 0.003, true, 2800));
    this.hiss('bandpass', 1700, 850, 1.5, 0.24, 0.12, 0.08, true);
  }

  /** Soft UFO tractor hum. */
  ufo() {
    if (!this.ready('ufo', 0.25)) return;
    this.tone('sine', 180, 320, 0.55, 0.16, 0, 0.01, true);
    this.tone('triangle', 240, 420, 0.7, 0.1, 0.05, 0.01, true, 1200);
    this.hiss('lowpass', 680, 220, 0.7, 0.58, 0.12, 0, true);
  }

  /** Outpost tower collapse. */
  tower() {
    if (!this.ready('tower', 0.2)) return;
    this.duck(0.26, 0.3);
    this.woodThud(145, 42, 0.36, 0.5, 0, true);
    this.shatter(1.1);
  }

  /** Soft night-light hum when the glow beacon fires. */
  beacon() {
    if (!this.ready('beacon', 0.3)) return;
    this.tone('sine', 330, 660, 0.55, 0.18, 0, 0.01, true);
    this.tone('triangle', 520, 1040, 0.7, 0.11, 0.05, 0.01, true, 2400);
    this.tone('sine', 880, 1320, 0.45, 0.09, 0.18, 0.01, true);
    this.hiss('lowpass', 1300, 380, 0.6, 0.52, 0.13, 0, true);
  }

  charged() {
    if (!this.ready('charged', 0.5)) return;
    for (const [i, f] of [784, 1175, 1568].entries()) this.tone('triangle', f, f, 0.28, 0.14, i * 0.065, 0.003, true, 3400);
  }

  champion() {
    if (!this.ready('champion', 0.2)) return;
    this.duck(0.4, 0.26);
    this.woodThud(125, 360, 0.26, 0.38, 0, true);
    this.horn(392, 0.12, 0.16, 0.12);
    this.horn(587, 0.26, 0.34, 0.14);
  }

  /** Boss roar — warm filtered low growl + airy noise, no harsh raw square wave. */
  roar() {
    if (!this.ready('roar', 0.4)) return;
    this.duck(0.4, 0.3);
    this.tone('sawtooth', 112, 54, 0.72, 0.22, 0, 0.07, true, 480);
    this.tone('triangle', 82, 42, 0.72, 0.22, 0, 0.07, true, 360);
    this.hiss('bandpass', 560, 190, 1.5, 0.68, 0.32, 0, true);
  }

  /** Barricade brick cracked and shattered — chunky wooden crunch + brick clatter. */
  breach() {
    if (!this.ready('breach', 0.14)) return;
    this.duck(0.24, 0.28);
    this.woodThud(165, 48, 0.24, 0.52, 0, true);
    this.hiss('bandpass', 1200, 380, 2.0, 0.15, 0.34, 0, true);
    for (let i = 0; i < 6; i++) this.clack(0.42 * (1 - i / 7), 0.015 + i * 0.032, true);
  }

  private horn(f: number, delay: number, length: number, gain: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, t);
    lp.frequency.linearRampToValueAtTime(2100, t + 0.07);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.03);
    g.gain.setValueAtTime(gain, t + length * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + length);
    lp.connect(g).connect(this.heavyBus);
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
    this.duck(0.2, 0.6);
    for (const [f, at, len] of [[196, 0, 0.16], [262, 0.17, 0.16], [330, 0.34, 0.16], [392, 0.51, 0.32], [330, 0.85, 0.15], [392, 1.01, 0.95]]) {
      this.horn(f, at, len, 0.17);
      this.horn(f / 2, at, len, 0.13);
    }
    for (const f of [523, 659]) this.horn(f, 1.01, 0.95, 0.09);
  }

  /** Slide whistle down, then the clatter. */
  lose() {
    if (!this.ready('lose', 1)) return;
    this.duck(0.15, 0.6);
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
    g.gain.setValueAtTime(0.24, t);
    g.gain.setValueAtTime(0.24, t + 0.9);
    g.gain.linearRampToValueAtTime(0.0001, t + 1.1);
    o.connect(g).connect(this.heavyBus);
    for (const n of [o, wobble]) {
      n.start(t);
      n.stop(t + 1.15);
    }
    for (let i = 0; i < 12; i++) this.clack(0.46 * (1 - i / 14), 1.05 + (i / 12) ** 1.5 * 0.6, true);
  }
}
