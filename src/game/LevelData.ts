/**
 * Crate rewards: barrel kits, airstrike, golem, Level-3 toys (mend / drum / spring),
 * plus Level-4 marble and Level-5 beacon. Mend, spring and triple come back in Levels 6, 7 and 8.
 */
export type Reward = 'twin' | 'triple' | 'jet' | 'golem' | 'mend' | 'drum' | 'spring' | 'marble' | 'beacon';
export type BossKind = 'trex' | 'gorilla' | 'dragon' | 'crab' | 'robot' | 'squid' | 'cyclops';
export type BossAttack = 'slam' | 'boulder' | 'shock';
export type Biome = 'desk' | 'river' | 'track' | 'canyon' | 'attic' | 'kitchen' | 'arcade' | 'moon' | 'sky';
export type { PropDef, PropKind } from './ArenaProps';
import type { PropDef } from './ArenaProps';
export type { TowerDef } from './Towers';
import type { TowerDef } from './Towers';

export interface LaneShape {
  half(z: number): number;
  center?(z: number): number;
  height?(z: number): number;
}

export interface GateDef {
  u: number;
  z: number;
  w: number;
  /** mul copies; add spawns; sub removes nearby friends; div keeps 1/value that pass. */
  op: 'mul' | 'add' | 'sub' | 'div';
  value: number;
  /** hazard = red subtraction/divider with warning stripes; purple = mega multiplier buff. */
  color: 'yellow' | 'purple' | 'blue' | 'hazard';
  slide?: { amp: number; period: number; phase?: number };
  /** The value climbs by one every `every` hits, up to `max`. */
  upgrade?: { every: number; max: number };
  /** Periodic L5-L8 polarity flip: flashes 0.8s then turns red hazard for `dur` seconds every `every` seconds. */
  flip?: { every: number; dur: number; value?: number; phase?: number };
  /** Temporary summon-gate lifetime (seconds); omitted for permanent gates. */
  life?: number;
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
  /** Steps from side to side, so the crowd has to be steered after it. */
  sway?: { amp: number; period: number };
  /** Most damage per second the crowd can do, which sets how long the fight lasts. */
  melt: number;
  roarEvery: number;
  /** Attacks in the order it uses them. Without it the boss picks by its place in the level and repeats one in phase 2. */
  attacks?: BossAttack[];
  /** Monsters per roar once the fight is 40 s old; earlier roars bring fewer. */
  minions: number;
}

export interface WaveDef {
  at: number;
  n: number;
  over: number;
  brutes?: number;
  /** Light fast flankers rushing down the outer edges toward the barricade (Levels 4+). */
  flankers?: number;
  /** Shielded vanguards (40% front DR) charging the player's front line (Levels 5+). */
  vanguards?: number;
  /** Disruptor raiders knocking back front soldiers (Levels 5+). */
  disruptors?: number;
}

export interface LevelDef {
  name: string;
  /** One line under the start hint that explains the level's own toys. */
  tip?: string;
  /** Level-specific bonus objective for the 3rd star. */
  objective: { id: string; label: string };
  biome: Biome;
  lane: LaneShape;
  walls: WallDef[];
  gates: GateDef[];
  crates: CrateDef[];
  boosts: BoostDef[];
  /** Toys on the lane, at most two a level. From level 4 on, every level has ones no other level uses. */
  props?: PropDef[];
  /** Destructible enemy brick outposts that reinforce waves ahead of the boss. */
  towers?: TowerDef[];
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

/**
 * Mobile declutter + human-readable spawn pacing (post PR #4).
 * Caps: ≤3 crates, ≤2 focused props, ≤1 outpost, ≤1 hazard gate per mid/late pair.
 * Waves: fewer enemies/sec, wider gaps, gentler openers so a thumb-drag player can build through gates.
 */
export const LEVELS: LevelDef[] = [
  {
    name: 'Sunny Oak Desk',
    objective: { id: 'tnt', label: 'Detonate the TNT barrel' },
    biome: 'desk',
    lane: { half: () => 7.5 },
    walls: [
      { u: -4.12, z0: -6, z1: -21 },
      { u: 4.12, z0: -6, z1: -21 },
    ],
    gates: [
      { u: -2.1, z: -13, w: 3.5, op: 'mul', value: 3, color: 'yellow' },
      { u: -2.3, z: -25, w: 3.9, op: 'mul', value: 6, color: 'purple' },
      { u: 3.2, z: -25, w: 4.25, op: 'add', value: 2, color: 'blue' },
    ],
    // Twin opener + jet — roomy side pockets, nothing piled mid-lane.
    crates: [
      { u: -5.81, z: -12, hp: 5, reward: 'twin' },
      { u: 5.81, z: -22, hp: 28, reward: 'jet' },
    ],
    boosts: [],
    // One focused TNT — open wooden track around it.
    props: [{ kind: 'tnt', u: 3.6, z: -18, group: 1 }],
    bosses: [{ kind: 'trex', name: 'Brick T-Rex', hp: 520, melt: 18, u: 0, z: -39, scale: 1.35, main: true, roarEvery: 9, minions: 42 }],
    waves: [
      { at: 2.5, n: 18, over: 5.5 },
      { at: 12, n: 48, over: 7, brutes: 1 },
      { at: 24, n: 110, over: 9, brutes: 2 },
      { at: 38, n: 175, over: 11, brutes: 4 },
      { at: 52, n: 230, over: 12, brutes: 5 },
    ],
    loop: 14,
    enemyStrip: { u0: -3.75, u1: 3.75, z0: -4, z1: -21 },
  },
  {
    name: 'Craft-Stick River Bridge',
    objective: { id: 'tower', label: 'Destroy the outpost tower' },
    biome: 'river',
    lane: {
      half: (z) => 7 - 1.1 * smooth(-3, -9, z) + 1.4 * smooth(-32, -37, z),
      height: (z) => 0.9 + 1.1 * Math.sin(Math.PI * Math.min(1, Math.max(0, (-z - 2) / 34))),
    },
    walls: [{ u: -2.12, z0: -6, z1: -27 }],
    gates: [
      { u: -4, z: -11, w: 3.38, op: 'add', value: 1, color: 'blue', upgrade: { every: 70, max: 3 } },
      { u: -4, z: -19, w: 3.38, op: 'add', value: 1, color: 'blue', upgrade: { every: 180, max: 3 } },
      { u: 2.5, z: -15, w: 3.88, op: 'mul', value: 4, color: 'yellow' },
      // Wide sweep covers yellow through the right edge so parked u=4 still eats −5.
      { u: 1.6, z: -15, w: 3.8, op: 'sub', value: 5, color: 'hazard', slide: { amp: 3.5, period: 3.6 } },
      { u: 1.88, z: -25, w: 3.12, op: 'mul', value: 8, color: 'purple', slide: { amp: 2.12, period: 5.4 } },
    ],
    crates: [
      // Twin sits on the boost ledge — active steer, not a free AFK farm at u=4.
      { u: -5.2, z: -12, hp: 16, reward: 'twin' },
      // Golem on the open right pocket past the mid gates — clear line of fire on the bridge deck.
      { u: 4.5, z: -28, hp: 55, reward: 'golem' },
    ],
    boosts: [{ u0: -5.88, u1: -2.12, z0: -3, z1: -27, speed: 1.55, rapid: 1.2 }],
    // Signature river toy: track switch only.
    props: [{ kind: 'switch', u: 4.8, z: -18, boostHalf: 2.2 }],
    // Single outpost — fun target, not a second spawn lane.
    towers: [{ u: 2.6, z: -32.5, hp: 75, reinforce: 8, every: 8.5, scale: 0.88 }],
    bosses: [{ kind: 'gorilla', name: 'Armored Brick Gorilla', hp: 840, melt: 23, u: 0, z: -39, scale: 1.35, main: true, roarEvery: 7.8, minions: 84 }],
    waves: [
      { at: 3, n: 16, over: 6 },
      { at: 12, n: 85, over: 8, brutes: 2 },
      { at: 24, n: 200, over: 10, brutes: 4 },
      { at: 36, n: 320, over: 11, brutes: 7 },
      { at: 49, n: 430, over: 12, brutes: 11 },
    ],
    loop: 11,
    enemyStrip: { u0: -1.62, u1: 5.5, z0: -4, z1: -27 },
  },
  {
    name: 'Curved Toy Track',
    objective: { id: 'tower', label: 'Destroy the outpost tower' },
    biome: 'track',
    lane: { half: () => 6.5, center: (z) => 2.1 * Math.sin(((z + 1) * Math.PI * 2) / 40) * smooth(0, -5, z) },
    walls: [{ u: 3.12, z0: -5, z1: -28 }],
    // Yellow pays more but every gate on it travels, so it has to be followed; blue stands still and pays less.
    gates: [
      { u: -2.7, z: -10, w: 2.6, op: 'mul', value: 2, color: 'yellow', slide: { amp: 1.7, period: 5 } },
      { u: 1.5, z: -10, w: 2.8, op: 'add', value: 1, color: 'blue' },
      { u: -3.2, z: -17, w: 2.6, op: 'mul', value: 5, color: 'yellow', slide: { amp: 1.3, period: 5.8, phase: 3 } },
      { u: 1.55, z: -17, w: 2.7, op: 'add', value: 2, color: 'blue' },
      // Sweeps yellow↔blue so a parked cannon eventually eats −5; narrow enough that one path is always open.
      { u: -0.4, z: -17, w: 2.4, op: 'sub', value: 5, color: 'hazard', slide: { amp: 3.3, period: 4.0, phase: 0.6 } },
      { u: -1.6, z: -24.5, w: 3, op: 'mul', value: 6, color: 'purple', slide: { amp: 2.8, period: 6.5, phase: 2 } },
      // The only gate on the boost lane, so it has to pay enough to be worth the trip.
      { u: 4.81, z: -24.5, w: 3, op: 'add', value: 4, color: 'blue', upgrade: { every: 60, max: 6 } },
    ],
    // Twin → drum → golem (signature mid toy kept; jet dropped for space).
    crates: [
      { u: 5.1, z: -9, hp: 8, reward: 'twin' },
      { u: -5.2, z: -16.5, hp: 12, reward: 'drum' },
      { u: 5.0, z: -28, hp: 28, reward: 'golem' },
    ],
    boosts: [{ u0: 3.12, u1: 6.5, z0: -3, z1: -28, speed: 1.75, rapid: 1.18 }],
    // One bounce pad in open mid-lane space.
    props: [{ kind: 'bounce', u: 4.9, z: -20.5, kick: 1.2 }],
    towers: [{ u: 0, z: -31, hp: 85, reinforce: 7, every: 9.5, scale: 0.9 }],
    bosses: [
      { kind: 'trex', name: 'Mini Rex', hp: 140, melt: 18, u: -4, z: -33.5, scale: 0.68, advance: 0.24, roarEvery: 11, minions: 7 },
      { kind: 'trex', name: 'Mini Rex', hp: 140, melt: 18, u: 4, z: -33.5, scale: 0.68, advance: 0.24, roarEvery: 11, minions: 7 },
      { kind: 'trex', name: 'Giant Brick T-Rex King', hp: 1000, melt: 27, u: 0, z: -39.5, scale: 1.5, main: true, crown: true, roarEvery: 7.2, minions: 42 },
    ],
    waves: [
      { at: 3, n: 16, over: 5.5 },
      { at: 13, n: 58, over: 7.5, brutes: 1 },
      { at: 26, n: 160, over: 9.5, brutes: 3 },
      { at: 40, n: 300, over: 11, brutes: 5 },
      { at: 54, n: 420, over: 12, brutes: 8 },
    ],
    loop: 13,
    enemyStrip: { u0: -6.12, u1: 2.62, z0: -4, z1: -28 },
  },
  {
    name: 'Playroom Canyon',
    tip: 'fill the windmill between the gates to blow the swarm back.',
    objective: { id: 'windmill', label: 'Trigger the Windmill gust' },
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
      { u: -2.05, z: -14, w: 3.3, op: 'mul', value: 2, color: 'yellow' },
      { u: 2.05, z: -14, w: 3.3, op: 'add', value: 2, color: 'blue' },
      { u: -2.15, z: -20.5, w: 3.2, op: 'mul', value: 4, color: 'yellow', slide: { amp: 0.55, period: 6.0 } },
      { u: 2.15, z: -20.5, w: 3.15, op: 'add', value: 3, color: 'blue', upgrade: { every: 55, max: 4 } },
      // One fast wide sweep across yellow↔blue↔boost edge so no parked aim is safe forever.
      { u: 0, z: -20.5, w: 3.25, op: 'sub', value: 5, color: 'hazard', slide: { amp: 3.6, period: 3.1, phase: 0.15 } },
      { u: -2.0, z: -27, w: 3.4, op: 'mul', value: 6, color: 'purple', slide: { amp: 1.25, period: 6.4, phase: 1.2 } },
      { u: 2.05, z: -27, w: 3.1, op: 'add', value: 2, color: 'blue', upgrade: { every: 70, max: 3 } },
    ],
    // Twin → marble (signature) → golem.
    crates: [
      { u: -5.88, z: -15.5, hp: 14, reward: 'twin' },
      { u: 5.88, z: -21, hp: 20, reward: 'marble' },
      { u: -5.88, z: -27.5, hp: 46, reward: 'golem' },
    ],
    boosts: [{ u0: 4.35, u1: 7.4, z0: -12, z1: -28, speed: 1.55, rapid: 1.18 }],
    // Behind two rows of gates, where a swarm can spare the bricks; in front of them each one costs twenty.
    props: [{ kind: 'windmill', u: 0, z: -23.8 }],
    towers: [{ u: 0, z: -31.2, hp: 95, reinforce: 8, every: 8, scale: 0.9 }],
    drawbridge: { z0: -7, z1: -10.5, hp: 5 },
    bosses: [
      { kind: 'dragon', name: 'Cliff Drake', hp: 160, melt: 19, u: -4.2, z: -33, scale: 0.7, advance: 0.2, roarEvery: 11, minions: 8 },
      { kind: 'dragon', name: 'Cliff Drake', hp: 160, melt: 19, u: 4.2, z: -33, scale: 0.7, advance: 0.2, roarEvery: 11, minions: 8 },
      { kind: 'dragon', name: 'Mega Brick Dragon', hp: 1180, melt: 26, u: 0, z: -39.5, scale: 1.4, main: true, crown: true, roarEvery: 7.0, minions: 115 },
    ],
    waves: [
      { at: 3.5, n: 16, over: 6 },
      { at: 13, n: 70, over: 8, brutes: 2, flankers: 4 },
      { at: 24, n: 216, over: 10, brutes: 4, flankers: 6 },
      { at: 36, n: 380, over: 11, brutes: 7, flankers: 8 },
      { at: 48, n: 510, over: 12, brutes: 10, flankers: 10 },
    ],
    loop: 11,
    enemyStrip: { u0: -3.75, u1: 3.75, z0: -11, z1: -27 },
  },
  {
    name: 'Glow-Stick Attic',
    tip: 'fill the magnet to drag monsters off your path.',
    objective: { id: 'magnet', label: 'Activate the Magnet' },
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
    gates: [
      { u: 1.35, z: -11, w: 3.2, op: 'mul', value: 3, color: 'yellow', slide: { amp: 1.15, period: 4.2 } },
      { u: 4.55, z: -11, w: 3.0, op: 'add', value: 2, color: 'blue', flip: { every: 11.5, dur: 2.5, value: 5, phase: 4 } },
      { u: -3.35, z: -18.5, w: 3.15, op: 'mul', value: 4, color: 'yellow', slide: { amp: 0.95, period: 4.4 } },
      { u: 1.35, z: -18.5, w: 3.0, op: 'add', value: 3, color: 'blue', slide: { amp: 0.9, period: 4.6, phase: 1.5 }, upgrade: { every: 55, max: 5 } },
      // Sweeps yellow↔blue (and centre) so parked AFK on ×4 or +3 still feeds ÷2 often.
      { u: -1.0, z: -18.5, w: 3.3, op: 'div', value: 2, color: 'hazard', slide: { amp: 3.4, period: 3.4, phase: 0.4 } },
      { u: -3.9, z: -26.5, w: 3.25, op: 'mul', value: 7, color: 'purple', slide: { amp: 1.35, period: 5.0, phase: 1.8 } },
      { u: 1.1, z: -26.5, w: 3.05, op: 'add', value: 2, color: 'blue', upgrade: { every: 65, max: 4 }, flip: { every: 12.5, dur: 2.5, value: 5, phase: 8 } },
      // Late −4 rides the blue helper so parked centre/right AFK still bleeds bricks.
      { u: 1.0, z: -26.5, w: 3.0, op: 'sub', value: 4, color: 'hazard', slide: { amp: 1.7, period: 3.8, phase: 2.0 } },
    ],
    // Twin → beacon (signature) → golem.
    crates: [
      { u: -5.55, z: -12, hp: 14, reward: 'twin' },
      { u: 5.55, z: -19, hp: 22, reward: 'beacon' },
      { u: -5.5, z: -28.5, hp: 48, reward: 'golem' },
    ],
    boosts: [{ u0: -7.0, u1: -3.2, z0: -6, z1: -30, speed: 1.7, rapid: 1.18 }],
    // The magnet pulls the swarm into the open right pocket, off the yellow and red gates.
    props: [{ kind: 'magnet', u: 5.3, z: -15 }],
    towers: [{ u: 0, z: -32.5, hp: 90, reinforce: 6, every: 10, scale: 0.92 }],
    bosses: [
      { kind: 'trex', name: 'Attic Hatchling', hp: 145, melt: 18, u: -4.4, z: -34, scale: 0.66, advance: 0.24, roarEvery: 11, minions: 7 },
      { kind: 'trex', name: 'Attic Hatchling', hp: 145, melt: 18, u: 4.4, z: -34, scale: 0.66, advance: 0.24, roarEvery: 11, minions: 7 },
      { kind: 'gorilla', name: 'Glow Goliath Gorilla', hp: 1120, melt: 28, u: 0, z: -39.8, scale: 1.45, main: true, crown: true, attacks: ['boulder', 'slam', 'boulder', 'shock'], roarEvery: 7.2, minions: 100 },
    ],
    waves: [
      { at: 3.5, n: 16, over: 6 },
      { at: 13, n: 68, over: 8, brutes: 2, flankers: 4, disruptors: 2 },
      { at: 25, n: 205, over: 10, brutes: 3, flankers: 6, vanguards: 2, disruptors: 3 },
      { at: 39, n: 325, over: 11, brutes: 6, flankers: 8, vanguards: 3, disruptors: 4 },
      { at: 52, n: 440, over: 12, brutes: 8, flankers: 10, vanguards: 4, disruptors: 4 },
    ],
    loop: 12,
    enemyStrip: { u0: -5.8, u1: 5.8, z0: -5, z1: -30 },
  },
  {
    name: 'Pancake Counter',
    tip: 'load the toaster to fling golden bricks over the gates.',
    objective: { id: 'stagger', label: 'Stagger Skillet Crab' },
    biome: 'kitchen',
    lane: {
      half: (z) => 7.4 - 0.9 * smooth(-19, -23, z) + 0.9 * smooth(-29, -33, z),
      center: (z) => 1.1 * Math.sin(((z + 2) * Math.PI * 2) / 44) * smooth(0, -5, z),
      height: (z) => 0.6 + 1.5 * smooth(-7, -13, z),
    },
    walls: [{ u: 0, z0: -8, z1: -19 }],
    // From here on hazards get a row of their own, so they never cover another gate's number.
    gates: [
      { u: -3.4, z: -10.5, w: 3.3, op: 'mul', value: 3, color: 'yellow', slide: { amp: 1.1, period: 4.2 } },
      { u: 2.6, z: -10.5, w: 3.1, op: 'add', value: 2, color: 'blue', slide: { amp: 0.9, period: 4.6, phase: 2 }, flip: { every: 13, dur: 2.5, value: 5, phase: 6 } },
      // Covers left×3/×4 and right+2/+3 so parked left AFK at u=-4 cannot bypass the hazard indefinitely.
      { u: -0.4, z: -14.2, w: 3.1, op: 'sub', value: 6, color: 'hazard', slide: { amp: 3.8, period: 3.4, phase: 0.4 } },
      { u: -3.4, z: -18, w: 3.2, op: 'mul', value: 4, color: 'yellow', slide: { amp: 1.2, period: 4.7, phase: 2 } },
      { u: 2.9, z: -18, w: 2.9, op: 'add', value: 3, color: 'blue', slide: { amp: 1.35, period: 4.3 }, upgrade: { every: 110, max: 4 } },
      { u: 0, z: -27.5, w: 3.2, op: 'mul', value: 6, color: 'purple', slide: { amp: 3.4, period: 5.2, phase: 1 } },
    ],
    crates: [
      { u: -5.8, z: -14.5, hp: 14, reward: 'twin' },
      { u: 5.7, z: -19.5, hp: 20, reward: 'mend' },
      { u: -5, z: -30, hp: 46, reward: 'golem' },
    ],
    boosts: [],
    props: [
      { kind: 'toaster', u: 5.7, z: -9 },
      { kind: 'syrup', u: 0, z: -23, r: 2.9 },
    ],
    towers: [{ u: 3.4, z: -32, hp: 95, reinforce: 8, every: 8.5, scale: 0.9 }],
    bosses: [{ kind: 'crab', name: 'Skillet Crab', hp: 1180, melt: 34, u: 0, z: -39.5, scale: 1.45, main: true, crown: true, sway: { amp: 3, period: 8.2 }, attacks: ['slam', 'boulder', 'slam', 'shock'], roarEvery: 7, minions: 68 }],
    waves: [
      { at: 3.5, n: 16, over: 6 },
      { at: 12, n: 60, over: 8, brutes: 2, flankers: 4, vanguards: 2 },
      { at: 24, n: 145, over: 10, brutes: 4, flankers: 6, vanguards: 2, disruptors: 2 },
      { at: 37, n: 225, over: 11, brutes: 6, flankers: 8, vanguards: 3, disruptors: 3 },
      { at: 50, n: 310, over: 12, brutes: 8, flankers: 8, vanguards: 4, disruptors: 4 },
    ],
    loop: 11.5,
    enemyStrip: { u0: -4.2, u1: 4.2, z0: -4, z1: -21 },
  },
  {
    name: 'Pinball Alley',
    tip: 'bounce bricks off the bumper for a jackpot.',
    objective: { id: 'bumper', label: 'Hit a Bumper Jackpot' },
    biome: 'arcade',
    lane: { half: () => 7.6, height: (z) => 0.5 + 4.2 * smooth(6, -50, z) },
    walls: [{ u: 4.5, z0: -4, z1: -27 }],
    gates: [
      { u: -2.5, z: -10, w: 3.0, op: 'mul', value: 3, color: 'yellow', slide: { amp: 2.5, period: 3.8 } },
      { u: 2.6, z: -10, w: 2.8, op: 'add', value: 1, color: 'blue', slide: { amp: 0.9, period: 4.4, phase: 1 }, flip: { every: 10.5, dur: 2.5, value: 5, phase: 4.5 } },
      { u: -1, z: -14, w: 2.7, op: 'div', value: 2, color: 'hazard', slide: { amp: 3.0, period: 3.4 } },
      { u: -1.2, z: -18.5, w: 3.2, op: 'mul', value: 5, color: 'yellow', slide: { amp: 3.1, period: 4.4, phase: 1.5 } },
      // The plunger lane: one generous gate for anyone who gives up the middle.
      { u: 6.05, z: -18.5, w: 2.6, op: 'add', value: 4, color: 'blue', upgrade: { every: 60, max: 6 } },
      { u: -1, z: -27, w: 3.1, op: 'mul', value: 6, color: 'purple', slide: { amp: 3.5, period: 5.0, phase: 3 } },
    ],
    crates: [
      { u: 6.05, z: -10, hp: 12, reward: 'twin' },
      { u: -6, z: -17, hp: 24, reward: 'spring' },
      { u: 6.05, z: -28, hp: 44, reward: 'golem' },
    ],
    boosts: [{ u0: 4.5, u1: 7.6, z0: -3, z1: -27, speed: 1.8, rapid: 1.2 }],
    props: [
      { kind: 'bumper', u: -0.6, z: -22.8, slide: { amp: 3.6, period: 7 } },
      { kind: 'spinner', u: 0, z: -31.5, r: 2.9 },
    ],
    towers: [{ u: -5, z: -32, hp: 95, reinforce: 8, every: 8.5, scale: 0.88 }],
    bosses: [
      { kind: 'robot', name: 'Tilt Bot', hp: 170, melt: 19, u: 4.6, z: -34, scale: 0.66, advance: 0.22, roarEvery: 11, minions: 9 },
      // The only main boss that walks: a slow crowd lets it reach the cannon.
      { kind: 'robot', name: 'Jackpot Robot', hp: 1180, melt: 29, u: 0, z: -39.8, scale: 1.4, main: true, crown: true, advance: 0.07, attacks: ['boulder', 'slam', 'boulder', 'shock'], roarEvery: 7, minions: 82 },
    ],
    waves: [
      { at: 3.5, n: 16, over: 6 },
      { at: 13, n: 72, over: 8, brutes: 2, flankers: 4, disruptors: 2 },
      { at: 25, n: 195, over: 10, brutes: 4, flankers: 6, vanguards: 3, disruptors: 3 },
      { at: 38, n: 350, over: 11, brutes: 7, flankers: 8, vanguards: 4, disruptors: 5 },
      { at: 50, n: 470, over: 12, brutes: 10, flankers: 10, vanguards: 6, disruptors: 6 },
      // Steering well wins before this one lands; a cannon that never moves is still here.
      { at: 61, n: 760, over: 11, brutes: 16, flankers: 12, vanguards: 8, disruptors: 8 },
    ],
    loop: 9,
    enemyStrip: { u0: -4.6, u1: 4, z0: -4, z1: -27 },
  },
  {
    name: 'Moonbase Finale',
    tip: 'the portal skips the red hazard gates. Fill the dish to laser the boss.',
    objective: { id: 'laserBoss', label: 'Hit Captain Squid with the Laser' },
    biome: 'moon',
    lane: {
      half: (z) => 7.4 - 0.9 * smooth(-20, -24, z) + 1 * smooth(-30, -35, z),
      // Straight from halfway on, so the laser flies true.
      center: (z) => 2.1 * Math.sin(((z + 1) * Math.PI * 2) / 26) * smooth(0, -5, z) * (1 - smooth(-13, -20, z)),
      height: (z) => 1.5 + 1.1 * smooth(-6, -14, z),
    },
    walls: [{ u: 3.9, z0: -13, z1: -24 }],
    gates: [
      { u: -3, z: -9, w: 3, op: 'mul', value: 3, color: 'yellow', slide: { amp: 1.8, period: 4.0 } },
      { u: 2.6, z: -9, w: 3, op: 'add', value: 3, color: 'blue', slide: { amp: 1.0, period: 4.5, phase: 2 }, flip: { every: 11, dur: 2.5, value: 5, phase: 5 } },
      { u: 0, z: -15, w: 3, op: 'sub', value: 6, color: 'hazard', slide: { amp: 2.5, period: 3.1 } },
      { u: -1.9, z: -18.5, w: 2.8, op: 'mul', value: 4, color: 'yellow', slide: { amp: 2.4, period: 4.5, phase: 2 } },
      { u: 2, z: -18.5, w: 2.6, op: 'add', value: 2, color: 'blue', slide: { amp: 1.1, period: 4.8, phase: 1 }, flip: { every: 12.5, dur: 2.5, value: 5, phase: 9.5 } },
      { u: -0.6, z: -22, w: 3, op: 'div', value: 2, color: 'hazard', slide: { amp: 2.7, period: 3.6, phase: 1 } },
      { u: -1.8, z: -28, w: 3.2, op: 'mul', value: 7, color: 'purple', slide: { amp: 2.6, period: 5.0, phase: 1 } },
      { u: 3.9, z: -28, w: 2.8, op: 'add', value: 4, color: 'blue', slide: { amp: 1.4, period: 4.2, phase: 2 } },
    ],
    crates: [
      { u: -5.7, z: -13.5, hp: 20, reward: 'triple' },
      { u: 5.6, z: -22, hp: 26, reward: 'marble' },
      { u: -4.9, z: -29.5, hp: 48, reward: 'golem' },
    ],
    boosts: [],
    props: [
      { kind: 'portal', u: 0, z: -12, slide: { amp: 3.2, period: 7 }, toU: -1, toZ: -25.5 },
      { kind: 'laser', u: 5.6, z: -16.5 },
    ],
    towers: [{ u: 3.8, z: -32, hp: 100, reinforce: 8, every: 8.5, scale: 0.9 }],
    bosses: [
      { kind: 'squid', name: 'Star Pup', hp: 170, melt: 19, u: -4.4, z: -34, scale: 0.66, advance: 0.2, roarEvery: 11, minions: 9 },
      { kind: 'squid', name: 'Captain Squid', hp: 1860, melt: 32, u: 0, z: -39.8, scale: 1.45, main: true, crown: true, sway: { amp: 2.4, period: 9.5 }, attacks: ['shock', 'slam', 'boulder'], roarEvery: 7, minions: 88 },
    ],
    waves: [
      { at: 3.5, n: 16, over: 6 },
      { at: 13, n: 72, over: 8, brutes: 2, flankers: 6, disruptors: 2 },
      { at: 25, n: 195, over: 10, brutes: 4, flankers: 8, vanguards: 2, disruptors: 3 },
      { at: 37, n: 315, over: 11, brutes: 7, flankers: 10, vanguards: 4, disruptors: 4 },
      // Endgame climax surge hits at 50s while Captain Squid is still fighting — forces a real last stand.
      { at: 50, n: 620, over: 12, brutes: 13, flankers: 12, vanguards: 6, disruptors: 6 },
    ],
    loop: 11.5,
    enemyStrip: { u0: -4.3, u1: 3.4, z0: -4, z1: -24 },
  },
  {
    name: 'Cloudtop Citadel',
    tip: 'dodge the thin eye beam! Break the Biplane crate to bomb the sky lane.',
    objective: { id: 'jet', label: 'Call in the Brick Biplane' },
    biome: 'sky',
    lane: {
      half: (z) => 7.4 - 0.75 * smooth(-17, -22, z) + 0.85 * smooth(-29, -34, z),
      center: (z) => 1.75 * Math.sin(((z + 1.5) * Math.PI * 2) / 36) * smooth(0, -5, z) * (1 - smooth(-24, -32, z)),
      height: (z) => 2.1 + 0.85 * smooth(-6, -15, z),
    },
    walls: [{ u: -3.9, z0: -12, z1: -23 }],
    gates: [
      { u: -2.0, z: -9.5, w: 3.2, op: 'mul', value: 3, color: 'yellow', slide: { amp: 1.5, period: 4.1 } },
      { u: 2.8, z: -9.5, w: 3.0, op: 'add', value: 2, color: 'blue', slide: { amp: 1.0, period: 4.4, phase: 2 }, flip: { every: 12.5, dur: 2.5, value: 5, phase: 6 } },
      { u: 0.4, z: -15.0, w: 3.0, op: 'sub', value: 5, color: 'hazard', slide: { amp: 3.2, period: 3.3 } },
      { u: -1.4, z: -19.0, w: 3.0, op: 'mul', value: 4, color: 'yellow', slide: { amp: 1.8, period: 4.4, phase: 1.8 } },
      { u: 2.7, z: -19.0, w: 2.9, op: 'add', value: 3, color: 'blue', slide: { amp: 1.1, period: 4.7, phase: 0.8 }, upgrade: { every: 70, max: 5 } },
      { u: 0.2, z: -23.0, w: 2.9, op: 'div', value: 2, color: 'hazard', slide: { amp: 3.1, period: 3.6, phase: 1.1 } },
      { u: -1.6, z: -28.0, w: 3.3, op: 'mul', value: 6, color: 'purple', slide: { amp: 2.6, period: 5.0, phase: 1 } },
      { u: 3.3, z: -28.0, w: 2.9, op: 'add', value: 4, color: 'blue', slide: { amp: 1.2, period: 4.3, phase: 2.2 } },
    ],
    // Level 1 callback: Twin -> Brick Biplane Bomber (jet) -> Golem!
    crates: [
      { u: -5.6, z: -13.5, hp: 16, reward: 'twin' },
      { u: 5.5, z: -19.5, hp: 22, reward: 'jet' },
      { u: -5.1, z: -29.5, hp: 46, reward: 'golem' },
    ],
    boosts: [{ u0: -7.2, u1: -4.0, z0: -11, z1: -24, speed: 1.65, rapid: 1.18 }],
    props: [{ kind: 'bounce', u: 4.9, z: -12.5, kick: 1.2 }],
    towers: [{ u: -4.2, z: -32, hp: 95, reinforce: 7, every: 9, scale: 0.9 }],
    bosses: [
      { kind: 'cyclops', name: 'Crystal Imp', hp: 160, melt: 19, u: 4.4, z: -33.5, scale: 0.62, advance: 0.2, roarEvery: 11, minions: 8 },
      { kind: 'cyclops', name: 'Diamond Cyclops', hp: 1680, melt: 32, u: 0, z: -39.8, scale: 1.48, main: true, crown: true, sway: { amp: 2.5, period: 9.0 }, attacks: ['boulder', 'shock', 'slam'], roarEvery: 7.5, minions: 76 },
    ],
    waves: [
      { at: 3.5, n: 16, over: 6 },
      { at: 13, n: 70, over: 8, brutes: 2, flankers: 6, disruptors: 2 },
      { at: 25, n: 185, over: 10, brutes: 4, flankers: 8, vanguards: 2, disruptors: 3 },
      { at: 37, n: 300, over: 11, brutes: 6, flankers: 10, vanguards: 4, disruptors: 4 },
      { at: 50, n: 560, over: 12, brutes: 12, flankers: 12, vanguards: 5, disruptors: 5 },
    ],
    loop: 11.5,
    enemyStrip: { u0: -3.4, u1: 4.6, z0: -4, z1: -24 },
  },
];
