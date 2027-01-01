/** Crate rewards: barrel kits, airstrike, golem, plus Level-3 toys (mend / drum / spring). */
export type Reward = 'twin' | 'triple' | 'jet' | 'golem' | 'mend' | 'drum' | 'spring';
export type BossKind = 'trex' | 'gorilla' | 'dragon';
export type Biome = 'desk' | 'river' | 'track' | 'canyon';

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
    crates: [
      { u: 4.81, z: -9, hp: 10, reward: 'twin' },
      { u: -5.15, z: -13, hp: 12, reward: 'mend' },
      { u: 4.81, z: -18, hp: 18, reward: 'drum' },
      { u: -5.05, z: -20.5, hp: 22, reward: 'spring' },
      { u: 4.81, z: -26.5, hp: 28, reward: 'jet' },
      { u: -4.9, z: -27.5, hp: 40, reward: 'golem' },
    ],
    boosts: [{ u0: 3.12, u1: 6.5, z0: -3, z1: -28, speed: 1.9, rapid: 1.55 }],
    bosses: [
      { kind: 'trex', name: 'Mini Rex', hp: 150, melt: 20, u: -4, z: -31, scale: 0.7, advance: 0.25, roarEvery: 11, minions: 8 },
      { kind: 'trex', name: 'Mini Rex', hp: 150, melt: 20, u: 4, z: -31, scale: 0.7, advance: 0.25, roarEvery: 11, minions: 8 },
      { kind: 'trex', name: 'Giant Brick T-Rex King', hp: 1000, melt: 32, u: 0, z: -39.5, scale: 1.5, main: true, crown: true, roarEvery: 8, minions: 80 },
    ],
    waves: [
      { at: 1, n: 32, over: 3 },
      { at: 6, n: 78, over: 5, brutes: 1 },
      { at: 13, n: 150, over: 7, brutes: 3 },
      // Finale eased: fewer bodies and brutes so the dual gates and toys can carry the fight.
      { at: 22, n: 195, over: 8, brutes: 4 },
      { at: 32, n: 250, over: 9, brutes: 5 },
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
    gates: [
      { u: 0, z: -15, w: 4.1, op: 'mul', value: 3, color: 'yellow', slide: { amp: 2.25, period: 5 } },
      { u: 0, z: -25, w: 3.9, op: 'mul', value: 8, color: 'red', slide: { amp: 2.5, period: 6, phase: 1.5 } },
    ],
    crates: [
      { u: -5.88, z: -17, hp: 15, reward: 'triple' },
      { u: 5.88, z: -17, hp: 30, reward: 'jet' },
      { u: 5.88, z: -23, hp: 70, reward: 'golem' },
    ],
    boosts: [],
    drawbridge: { z0: -7, z1: -10.5, hp: 5 },
    bosses: [{ kind: 'dragon', name: 'Mega Brick Dragon', hp: 1200, melt: 34, u: 0, z: -39.5, scale: 1.35, main: true, roarEvery: 7.5, minions: 90 }],
    waves: [
      { at: 1, n: 40, over: 3 },
      { at: 7, n: 105, over: 5, brutes: 2 },
      { at: 14, n: 215, over: 7, brutes: 4 },
      { at: 23, n: 340, over: 8, brutes: 8 },
      { at: 33, n: 460, over: 8, brutes: 12 },
    ],
    loop: 10,
    enemyStrip: { u0: -3.75, u1: 3.75, z0: -11, z1: -27 },
  },
];
