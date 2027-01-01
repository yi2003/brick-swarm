/**
 * Crate rewards: barrel kits, airstrike, golem, Level-3 toys (mend / drum / spring),
 * plus Level-4 marble and Level-5 beacon.
 */
export type Reward = 'twin' | 'triple' | 'jet' | 'golem' | 'mend' | 'drum' | 'spring' | 'marble' | 'beacon';
export type BossKind = 'trex' | 'gorilla' | 'dragon';
export type Biome = 'desk' | 'river' | 'track' | 'canyon' | 'attic';
export type { PropDef, PropKind } from './ArenaProps';
import type { PropDef } from './ArenaProps';

export interface LaneShape {
  half(z: number): number;
  center?(z: number): number;
  height?(z: number): number;
}

export interface GateDef {
  u: number;
  z: number;
  w: number;
  /** mul copies the unit that walks through; add drops in that many basic soldiers beside it. */
  op: 'mul' | 'add';
  value: number;
  color: 'yellow' | 'red' | 'blue';
  slide?: { amp: number; period: number; phase?: number };
  /** The value climbs by one every `every` hits, up to `max`. */
  upgrade?: { every: number; max: number };
}

export interface CrateDef {
  u: number;
  z: number;
  hp: number;
  reward: Reward;
}

export interface WallDef {
  u: number;
  z0: number;
  z1: number;
}

/** A fast strip of lane. rapid also speeds up the cannon while it is lined up with the strip. */
export interface BoostDef {
  u0: number;
  u1: number;
  z0: number;
  z1: number;
  speed: number;
  rapid?: number;
}

/** A blocked gap: the bridge drops across it after `hp` hits. */
export interface DrawbridgeDef {
  z0: number;
  z1: number;
  hp: number;
}

export interface BossDef {
  kind: BossKind;
  name: string;
  hp: number;
  u: number;
  z: number;
  scale: number;
  /** Beating every main boss wins the level. */
  main?: boolean;
  crown?: boolean;
  /** Lane units per second towards the cannon. */
  advance?: number;
  /** Most damage per second the crowd can do, which sets how long the fight lasts. */
  melt: number;
  roarEvery: number;
  minions: number;
}

export interface WaveDef {
  at: number;
  n: number;
  over: number;
  brutes?: number;
}

export interface LevelDef {
  name: string;
  biome: Biome;
  lane: LaneShape;
  walls: WallDef[];
  gates: GateDef[];
  crates: CrateDef[];
  boosts: BoostDef[];
  /** Shootable toy props: TNT barrels, track switches, bounce pads. */
  props?: PropDef[];
  drawbridge?: DrawbridgeDef;
  bosses: BossDef[];
  waves: WaveDef[];
  /** After the last wave the final two repeat every `loop` seconds, each time a little larger. */
  loop: number;
  /** Monsters keep to this strip while they pass the side lanes. */
  enemyStrip?: { u0: number; u1: number; z0: number; z1: number };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const LEVELS: LevelDef[] = [
  {
    name: 'Sunny Oak Desk',
    biome: 'desk',
    lane: { half: () => 7.5 },
    walls: [
      { u: -4.12, z0: -6, z1: -21 },
      { u: 4.12, z0: -6, z1: -21 },
    ],
    gates: [
      { u: -2.1, z: -13, w: 3.5, op: 'mul', value: 3, color: 'yellow' },
      { u: -2.3, z: -25, w: 3.9, op: 'mul', value: 6, color: 'red' },
      { u: 3.2, z: -25, w: 4.25, op: 'add', value: 2, color: 'blue' },
    ],
    crates: [
      { u: -5.81, z: -12, hp: 5, reward: 'twin' },
      { u: 5.81, z: -16, hp: 30, reward: 'jet' },
    ],
    boosts: [],
    props: [
      { kind: 'tnt', u: 2.4, z: -18, group: 1 },
      { kind: 'tnt', u: 4.1, z: -20.5, group: 1 },
      { kind: 'bounce', u: -3.2, z: -21, kick: 1 },
    ],
    bosses: [{ kind: 'trex', name: 'Brick T-Rex', hp: 500, melt: 20, u: 0, z: -39, scale: 1.35, main: true, roarEvery: 9, minions: 50 }],
    waves: [
      { at: 1, n: 40, over: 3 },
      { at: 6, n: 100, over: 5, brutes: 1 },
      { at: 13, n: 220, over: 7, brutes: 3 },
      { at: 22, n: 340, over: 8, brutes: 6 },
      { at: 32, n: 420, over: 8, brutes: 8 },
    ],
    loop: 10,
    enemyStrip: { u0: -3.75, u1: 3.75, z0: -4, z1: -21 },
  },
  {
    name: 'Craft-Stick River Bridge',
    biome: 'river',
    lane: {
      half: (z) => 7 - 1.1 * smooth(-3, -9, z) + 1.4 * smooth(-32, -37, z),
      height: (z) => 0.9 + 1.1 * Math.sin(Math.PI * Math.min(1, Math.max(0, (-z - 2) / 34))),
    },
    walls: [{ u: -2.12, z0: -6, z1: -27 }],
    gates: [
      { u: -4, z: -11, w: 3.38, op: 'add', value: 1, color: 'blue', upgrade: { every: 40, max: 3 } },
      { u: -4, z: -19, w: 3.38, op: 'add', value: 1, color: 'blue', upgrade: { every: 90, max: 3 } },
      { u: 2.5, z: -15, w: 3.88, op: 'mul', value: 4, color: 'yellow' },
      { u: 1.88, z: -25, w: 3.12, op: 'mul', value: 10, color: 'red', slide: { amp: 2.12, period: 5 } },
    ],
    crates: [
      { u: 4.62, z: -13, hp: 15, reward: 'twin' },
      { u: -4.05, z: -25, hp: 70, reward: 'golem' },
    ],
    boosts: [{ u0: -5.88, u1: -2.12, z0: -3, z1: -27, speed: 1.6, rapid: 1.5 }],
    props: [
      { kind: 'switch', u: 4.8, z: -17, boostHalf: 2.2 },
      { kind: 'tnt', u: -0.5, z: -22, group: 2 },
      { kind: 'tnt', u: 1.4, z: -24, group: 2 },
      { kind: 'bounce', u: 3.6, z: -28, kick: 1.15 },
    ],
    bosses: [{ kind: 'gorilla', name: 'Armored Brick Gorilla', hp: 800, melt: 27, u: 0, z: -39, scale: 1.35, main: true, roarEvery: 8, minions: 70 }],
    waves: [
      { at: 1, n: 55, over: 3 },
      { at: 6, n: 155, over: 5, brutes: 3 },
      { at: 13, n: 330, over: 7, brutes: 6 },
      { at: 22, n: 480, over: 8, brutes: 10 },
      { at: 32, n: 600, over: 8, brutes: 14 },
    ],
    loop: 10,
    enemyStrip: { u0: -1.62, u1: 5.5, z0: -4, z1: -27 },
  },
  {
    name: 'Curved Toy Track',
    biome: 'track',
    lane: { half: () => 6.5, center: (z) => 2.1 * Math.sin(((z + 1) * Math.PI * 2) / 40) * smooth(0, -5, z) },
    walls: [{ u: 3.12, z0: -5, z1: -28 }],
    // Three dual-gate pairs: early / mid on the main lane, late with a boost-lane companion.
    gates: [
      { u: -3.05, z: -10, w: 3.35, op: 'mul', value: 2, color: 'yellow' },
      { u: 0.95, z: -10, w: 3.35, op: 'add', value: 2, color: 'blue' },
      { u: -3.3, z: -16.5, w: 3.25, op: 'mul', value: 4, color: 'yellow', slide: { amp: 0.35, period: 5.5 } },
      { u: 1.2, z: -16.5, w: 3.2, op: 'add', value: 3, color: 'blue', upgrade: { every: 55, max: 5 } },
      { u: -2.2, z: -23.5, w: 3.55, op: 'mul', value: 6, color: 'red', slide: { amp: 1.55, period: 6.5, phase: 2 } },
      { u: 4.81, z: -23.5, w: 3, op: 'add', value: 2, color: 'blue', upgrade: { every: 60, max: 4 } },
    ],
    // Four earned crates (was six) — twin opener, one mid toy, late jet, golem closer.
    crates: [
      { u: 4.81, z: -9, hp: 12, reward: 'twin' },
      { u: -5.15, z: -15.5, hp: 18, reward: 'drum' },
      { u: 4.81, z: -22, hp: 26, reward: 'jet' },
      { u: -4.9, z: -27.5, hp: 42, reward: 'golem' },
    ],
    boosts: [{ u0: 3.12, u1: 6.5, z0: -3, z1: -28, speed: 1.9, rapid: 1.55 }],
    props: [
      { kind: 'switch', u: -4.6, z: -14, boostHalf: 2 },
      { kind: 'tnt', u: -0.4, z: -19, group: 3 },
      { kind: 'tnt', u: 1.6, z: -20.5, group: 3 },
      { kind: 'bounce', u: 4.9, z: -18, kick: 1.2 },
    ],
    bosses: [
      { kind: 'trex', name: 'Mini Rex', hp: 150, melt: 20, u: -4, z: -31, scale: 0.7, advance: 0.25, roarEvery: 11, minions: 8 },
      { kind: 'trex', name: 'Mini Rex', hp: 150, melt: 20, u: 4, z: -31, scale: 0.7, advance: 0.25, roarEvery: 11, minions: 8 },
      { kind: 'trex', name: 'Giant Brick T-Rex King', hp: 1000, melt: 32, u: 0, z: -39.5, scale: 1.5, main: true, crown: true, roarEvery: 8, minions: 80 },
    ],
    waves: [
      { at: 1, n: 32, over: 3 },
      { at: 6, n: 78, over: 5, brutes: 1 },
      { at: 13, n: 160, over: 7, brutes: 3 },
      // Between the original brutal finale and the too-easy PR #1 pass.
      { at: 22, n: 245, over: 8, brutes: 5 },
      { at: 32, n: 340, over: 8, brutes: 8 },
    ],
    loop: 10,
    enemyStrip: { u0: -6.12, u1: 2.62, z0: -4, z1: -28 },
  },
  {
    name: 'Playroom Canyon',
    biome: 'canyon',
    lane: {
      half: () => 7.5,
      height: (z) => 0.6 + 2.6 * (1 - smooth(-13, -18, z)) + 1.7 * smooth(-29, -34, z),
    },
    walls: [
      { u: -4.25, z0: -13, z1: -27 },
      { u: 4.25, z0: -13, z1: -27 },
    ],
    // Three dual-gate pairs after the drawbridge; side pockets hold the crates.
    gates: [
      { u: -2.05, z: -14, w: 3.3, op: 'mul', value: 2, color: 'yellow' },
      { u: 2.05, z: -14, w: 3.3, op: 'add', value: 2, color: 'blue' },
      { u: -2.15, z: -20, w: 3.2, op: 'mul', value: 4, color: 'yellow', slide: { amp: 0.55, period: 5.8 } },
      { u: 2.15, z: -20, w: 3.15, op: 'add', value: 3, color: 'blue', upgrade: { every: 50, max: 5 } },
      { u: -2.0, z: -26, w: 3.4, op: 'mul', value: 7, color: 'red', slide: { amp: 1.35, period: 6.2, phase: 1.2 } },
      { u: 2.05, z: -26, w: 3.2, op: 'add', value: 2, color: 'blue', upgrade: { every: 70, max: 4 } },
    ],
    // Signature toy: bowling marble. Twin opener, jet mid, golem closer — four crates total.
    crates: [
      { u: -5.88, z: -16, hp: 14, reward: 'twin' },
      { u: 5.88, z: -19, hp: 20, reward: 'marble' },
      { u: -5.88, z: -23.5, hp: 28, reward: 'jet' },
      { u: 5.88, z: -26, hp: 48, reward: 'golem' },
    ],
    boosts: [{ u0: 4.35, u1: 7.4, z0: -12, z1: -28, speed: 1.7, rapid: 1.4 }],
    props: [
      { kind: 'bounce', u: 0, z: -12.2, kick: 1.3 },
      { kind: 'tnt', u: -3.2, z: -22, group: 4 },
      { kind: 'tnt', u: 0, z: -23.5, group: 4 },
      { kind: 'tnt', u: 3.2, z: -22, group: 4 },
      { kind: 'switch', u: -5.6, z: -18.5, boostHalf: 2.1 },
    ],
    drawbridge: { z0: -7, z1: -10.5, hp: 5 },
    bosses: [
      { kind: 'dragon', name: 'Cliff Drake', hp: 180, melt: 22, u: -4.2, z: -31.5, scale: 0.72, advance: 0.22, roarEvery: 10, minions: 10 },
      { kind: 'dragon', name: 'Cliff Drake', hp: 180, melt: 22, u: 4.2, z: -31.5, scale: 0.72, advance: 0.22, roarEvery: 10, minions: 10 },
      { kind: 'dragon', name: 'Mega Brick Dragon', hp: 1100, melt: 33, u: 0, z: -39.5, scale: 1.4, main: true, crown: true, roarEvery: 7.5, minions: 78 },
    ],
    waves: [
      { at: 1, n: 38, over: 3 },
      { at: 7, n: 95, over: 5, brutes: 2 },
      { at: 14, n: 185, over: 7, brutes: 4 },
      { at: 23, n: 275, over: 8, brutes: 6 },
      { at: 33, n: 365, over: 8, brutes: 9 },
    ],
    loop: 10,
    enemyStrip: { u0: -3.75, u1: 3.75, z0: -11, z1: -27 },
  },
  {
    name: 'Glow-Stick Attic',
    biome: 'attic',
    lane: {
      half: (z) => 7.1 - 1.55 * smooth(-7, -13, z) + 1.35 * smooth(-17, -21, z) - 1.25 * smooth(-26, -31, z) + 1.6 * smooth(-35, -39, z),
      center: (z) => 2.55 * Math.sin(((z + 1.5) * Math.PI * 2) / 34) * smooth(0, -5, z),
      height: (z) => 0.5 + 1.05 * smooth(-4, -11, z) * (1 - 0.55 * smooth(-28, -35, z)),
    },
    walls: [
      { u: -2.55, z0: -8, z1: -17 },
      { u: 2.75, z0: -19, z1: -29 },
    ],
    // Dual choices weave with the zig-zag: early fork, mid pinch, late boost companion.
    gates: [
      { u: 1.35, z: -11, w: 3.2, op: 'mul', value: 3, color: 'yellow' },
      { u: 4.55, z: -11, w: 3.0, op: 'add', value: 2, color: 'blue' },
      { u: -3.35, z: -18, w: 3.15, op: 'mul', value: 4, color: 'yellow', slide: { amp: 0.7, period: 5.4 } },
      { u: 0.15, z: -18, w: 3.1, op: 'add', value: 3, color: 'blue', upgrade: { every: 55, max: 5 } },
      { u: -3.9, z: -25.5, w: 3.25, op: 'mul', value: 7, color: 'red', slide: { amp: 1.2, period: 6.4, phase: 1.8 } },
      { u: 0.55, z: -25.5, w: 3.05, op: 'add', value: 2, color: 'blue', upgrade: { every: 65, max: 4 } },
    ],
    // Signature toy: glow beacon. Twin opener, jet mid, golem closer.
    crates: [
      { u: -5.55, z: -12.5, hp: 14, reward: 'twin' },
      { u: 5.55, z: -17, hp: 22, reward: 'beacon' },
      { u: -5.7, z: -23, hp: 30, reward: 'jet' },
      { u: 5.4, z: -28, hp: 52, reward: 'golem' },
    ],
    boosts: [{ u0: -7.0, u1: -3.2, z0: -6, z1: -30, speed: 1.85, rapid: 1.45 }],
    props: [
      { kind: 'switch', u: 5.2, z: -14, boostHalf: 2.3 },
      { kind: 'bounce', u: -1.2, z: -21, kick: 1.25 },
      { kind: 'tnt', u: 2.2, z: -27, group: 5 },
      { kind: 'tnt', u: 4.0, z: -28.5, group: 5 },
      { kind: 'bounce', u: -4.4, z: -29, kick: 1.1 },
    ],
    bosses: [
      { kind: 'trex', name: 'Attic Hatchling', hp: 160, melt: 20, u: -4.4, z: -32, scale: 0.68, advance: 0.28, roarEvery: 11, minions: 9 },
      { kind: 'trex', name: 'Attic Hatchling', hp: 160, melt: 20, u: 4.4, z: -32, scale: 0.68, advance: 0.28, roarEvery: 11, minions: 9 },
      { kind: 'gorilla', name: 'Glow Goliath Gorilla', hp: 1250, melt: 34, u: 0, z: -39.8, scale: 1.45, main: true, crown: true, roarEvery: 7.2, minions: 85 },
    ],
    waves: [
      { at: 1, n: 36, over: 3 },
      { at: 7, n: 100, over: 5, brutes: 2 },
      { at: 14, n: 195, over: 7, brutes: 4 },
      { at: 23, n: 290, over: 8, brutes: 7 },
      { at: 33, n: 385, over: 8, brutes: 10 },
    ],
    loop: 10,
    enemyStrip: { u0: -5.8, u1: 5.8, z0: -5, z1: -30 },
  },
];
