import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh } from 'three';
import type { BufferGeometry, Material } from 'three';
import { CANNON_Z, FAR_Z, NEAR_Z, SPAWN_Z } from './Lane';
import type { Lane } from './Lane';
import type { BoostDef, LevelDef } from './LevelData';

export const CAPACITY = 2000;
/** Soldiers beyond this many turn into super bricks instead of extra bodies. */
export const FRIENDLY_CAP = 1800;

const SUPER_WORTH = 3;
/** Brutes soak hits, but stay readable against the slower 3.0 Rapid / 1.8 Spread cadence. */
const BRUTE_HP = 9;
const FRIEND_SPEED = 7.2;
/** Slightly slower than PR #4's 2.85 so clashes stay readable, but fast enough that AFK still loses. */
const ENEMY_SPEED = 2.68;

// Fine grid for contact and separation, coarse grid for "where is the nearest crowd".
const CELL = 0.85;
const U_MIN = -9;
const COLS = 22;
const Z_MIN = FAR_Z - 3;
const ROWS = Math.ceil((NEAR_Z + 2 - Z_MIN) / CELL);
const CELLS = COLS * ROWS;
const COARSE = 2.25;
const CCOLS = 8;
const CROWS = Math.ceil((NEAR_Z + 2 - Z_MIN) / COARSE);

export interface GateState {
  u: number;
  z: number;
  w: number;
  op: 'mul' | 'add' | 'sub' | 'div';
  value: number;
  /** False once a temporary gate expires. */
  active: boolean;
}

/** A solid box on the lane; friends spend themselves against it, monsters walk around it. */
export interface Block {
  u: number;
  z: number;
  hw: number;
  hd: number;
  active: boolean;
}

export interface Target {
  u: number;
  z: number;
  r: number;
  active: boolean;
}

/** A sticky patch on the lane; the numbers multiply walking speed inside it. */
export interface SlowZone {
  u: number;
  z: number;
  r: number;
  friend: number;
  enemy: number;
}

/** Soldiers higher than this are in flight and cannot be touched; bounces and gate hops stay below it. */
const FLIGHT = 1.7;

export interface UnitEvents {
  gate(gate: number, made: number, u: number, z: number): void;
  clash(u: number, z: number, big: boolean): void;
  block(block: number, damage: number, u: number, z: number): void;
  /** Returns false when the target cannot be hurt any faster; the soldier then bounces off and tries again. */
  target(target: number, damage: number, u: number, z: number, troop: number): boolean;
  breach(u: number, size: number, troop?: number): void;
  /** Bomber brick detonated. */
  boom?(u: number, z: number, troop: number): void;
}

/** One crowd: structure-of-arrays state plus the instanced mesh that draws it. */
class Crowd {
  n = 0;
  readonly u = new Float32Array(CAPACITY);
  readonly z = new Float32Array(CAPACITY);
  readonly y = new Float32Array(CAPACITY);
  readonly vy = new Float32Array(CAPACITY);
  readonly vu = new Float32Array(CAPACITY);
  /** Knock-back, which fades out on its own. */
  readonly ku = new Float32Array(CAPACITY);
  readonly kz = new Float32Array(CAPACITY);
  readonly hp = new Int16Array(CAPACITY);
  readonly big = new Uint8Array(CAPACITY);
  /** 0 rapid, 1 shield tank, 2 bomber. */
  readonly troop = new Uint8Array(CAPACITY);
  /** Remaining pierce-through hits for bombers. */
  readonly pierce = new Uint8Array(CAPACITY);
  /** Ricochet charges left (0 or 1). */
  readonly bounce = new Uint8Array(CAPACITY);
  readonly passedGatesMask = new Uint32Array(CAPACITY);
  readonly phase = new Float32Array(CAPACITY);
  readonly flash = new Float32Array(CAPACITY);
  readonly shade = new Float32Array(CAPACITY);
  readonly cell = new Uint16Array(CAPACITY);
  readonly start = new Int32Array(CELLS + 1);
  readonly items = new Uint16Array(CAPACITY);
  readonly cu = new Float32Array(CCOLS * CROWS);
  readonly cz = new Float32Array(CCOLS * CROWS);
  readonly cn = new Uint16Array(CCOLS * CROWS);
  private readonly columns = [this.u, this.z, this.y, this.vy, this.vu, this.ku, this.kz, this.hp, this.big, this.troop, this.pierce, this.bounce, this.passedGatesMask, this.phase, this.flash, this.shade];
  readonly mesh: InstancedMesh;
  private readonly anim: InstancedBufferAttribute;

  constructor(geometry: BufferGeometry, material: Material) {
    this.mesh = new InstancedMesh(geometry, material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(DynamicDrawUsage);
    this.anim = new InstancedBufferAttribute(new Float32Array(CAPACITY * 2), 2).setUsage(DynamicDrawUsage);
    geometry.setAttribute('aAnim', this.anim);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }

  add(u: number, z: number, hp: number, big: boolean, mask = 0, troop = 0, pierce = 0, bounce = 0) {
    const i = this.n++;
    this.u[i] = u;
    this.z[i] = z;
    this.y[i] = this.vy[i] = this.vu[i] = this.ku[i] = this.kz[i] = 0;
    this.hp[i] = hp;
    this.big[i] = big ? 1 : 0;
    this.troop[i] = troop;
    this.pierce[i] = pierce;
    this.bounce[i] = bounce;
    this.passedGatesMask[i] = mask;
    this.phase[i] = Math.random() * 6.283;
    this.shade[i] = Math.random();
    this.flash[i] = 0;
    return i;
  }

  /** Drops the dead by moving the last unit into each hole. */
  compact() {
    for (let i = this.n - 1; i >= 0; i--) {
      if (this.hp[i] > 0) continue;
      const j = --this.n;
      if (i === j) continue;
      for (const a of this.columns) a[i] = a[j];
    }
  }

  /** Counting sort into the uniform grid, and crowd centroids into the coarse one. */
  index() {
    const { u, z, cell, start, items, n } = this;
    start.fill(0);
    this.cu.fill(0);
    this.cz.fill(0);
    this.cn.fill(0);
    for (let i = 0; i < n; i++) {
      const c = Math.min(COLS - 1, Math.max(0, ((u[i] - U_MIN) / CELL) | 0));
      const r = Math.min(ROWS - 1, Math.max(0, ((z[i] - Z_MIN) / CELL) | 0));
      cell[i] = r * COLS + c;
      start[cell[i] + 1]++;
      const k = Math.min(CROWS - 1, Math.max(0, ((z[i] - Z_MIN) / COARSE) | 0)) * CCOLS + Math.min(CCOLS - 1, Math.max(0, ((u[i] - U_MIN) / COARSE) | 0));
      this.cu[k] += u[i];
      this.cz[k] += z[i];
      this.cn[k]++;
    }
    for (let c = 0; c < CELLS; c++) start[c + 1] += start[c];
    for (let i = n - 1; i >= 0; i--) items[--start[cell[i] + 1]] = i;
    // The pass above shifted every start down by one slot's population; realign so cell c is start[c]..start[c+1].
    for (let c = 0; c < CELLS; c++) start[c] = start[c + 1];
    start[CELLS] = n;
  }

  /** Sideways pull towards the closest group just ahead (dir is -1 up the lane, 1 down it). */
  pull(from: Crowd, i: number, dir: number) {
    const u = from.u[i];
    const z = from.z[i];
    const c0 = ((u - U_MIN) / COARSE) | 0;
    const r0 = ((z - Z_MIN) / COARSE) | 0;
    let best = 26;
    let pull = 0;
    for (let dr = 0; dr <= 2; dr++) {
      const r = r0 + dr * dir;
      if (r < 0 || r >= CROWS) break;
      for (let c = Math.max(0, c0 - 1); c <= Math.min(CCOLS - 1, c0 + 1); c++) {
        const k = r * CCOLS + c;
        const m = this.cn[k];
        if (!m) continue;
        const du = this.cu[k] / m - u;
        const dz = this.cz[k] / m - z;
        const d = du * du + dz * dz;
        if (d < best) {
          best = d;
          pull = du;
        }
      }
    }
    return Math.max(-2.4, Math.min(2.4, pull * 1.4));
  }

  /** Direction to the closest group on any side, or false when none is within reach. */
  seek(from: Crowd, i: number, reach: number, out: { u: number; z: number }) {
    const u = from.u[i];
    const z = from.z[i];
    const c0 = ((u - U_MIN) / COARSE) | 0;
    const r0 = ((z - Z_MIN) / COARSE) | 0;
    let best = reach * reach;
    for (let r = Math.max(0, r0 - 1); r <= Math.min(CROWS - 1, r0 + 1); r++)
      for (let c = Math.max(0, c0 - 1); c <= Math.min(CCOLS - 1, c0 + 1); c++) {
        const k = r * CCOLS + c;
        const m = this.cn[k];
        if (!m) continue;
        const du = this.cu[k] / m - u;
        const dz = this.cz[k] / m - z;
        const d = du * du + dz * dz;
        if (d >= best) continue;
        best = d;
        const l = Math.sqrt(d) + 0.01;
        out.u = du / l;
        out.z = dz / l;
      }
    return best < reach * reach;
  }

  /** Soft positional push so neighbours stand side by side instead of inside each other. */
  separate(radius: number, bigRadius: number) {
    const { u, z, start, items, big, hp } = this;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const a = r * COLS + c;
        const a1 = start[a + 1];
        for (let ia = start[a]; ia < a1; ia++) {
          const i = items[ia];
          if (hp[i] <= 0) continue;
          const ri = big[i] ? bigRadius : radius;
          let budget = 14;
          // Own cell, then the four neighbours that have not been paired with this cell yet.
          for (let k = 0; k < 5 && budget > 0; k++) {
            const cc = k === 0 ? c : k === 1 ? c + 1 : c + k - 3;
            const rr = k < 2 ? r : r + 1;
            if (cc < 0 || cc >= COLS || rr >= ROWS) continue;
            const b = rr * COLS + cc;
            const b1 = start[b + 1];
            for (let ib = k === 0 ? ia + 1 : start[b]; ib < b1; ib++) {
              const j = items[ib];
              const reach = ri + (big[j] ? bigRadius : radius);
              let du = u[j] - u[i];
              let dz = z[j] - z[i];
              const d2 = du * du + dz * dz;
              if (d2 >= reach * reach) continue;
              let d = Math.sqrt(d2);
              if (d < 0.01) {
                du = Math.random() - 0.5;
                dz = Math.random() - 0.5;
                d = Math.hypot(du, dz) + 0.01;
              }
              const push = ((reach - Math.min(d, reach)) * 0.22) / d;
              u[i] -= du * push;
              z[i] -= dz * push;
              u[j] += du * push;
              z[j] += dz * push;
              if (--budget <= 0) break;
            }
          }
        }
      }
  }

  /** Writes matrices, tints and animation phases straight into the instance buffers. */
  write(lane: Lane, time: number, dir: 1 | -1, cheer: boolean, size: number, bigSize: number, paint: (i: number, out: Float32Array, at: number) => void, scaleOf?: (i: number) => number) {
    const { n, u, z, y, vu, phase, big, flash } = this;
    const M = this.mesh.instanceMatrix.array as Float32Array;
    const C = this.mesh.instanceColor!.array as Float32Array;
    const A = this.anim.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const s = scaleOf ? scaleOf(i) : big[i] ? bigSize : size;
      const slope = lane.slopeAt(z[i]);
      const angle = cheer ? (dir < 0 ? Math.PI : 0) + Math.sin(time * 3 + phase[i]) * 0.3 : Math.atan(slope + dir * vu[i] * 0.12);
      const roll = Math.sin(time * 14 + phase[i]) * (dir > 0 ? 0.13 : 0.05);
      const hop = cheer ? Math.abs(Math.sin(time * 6 + phase[i])) * 0.5 : Math.abs(Math.sin(time * 14 + phase[i])) * 0.07;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const o = i * 16;
      M[o] = ca * cr * s;
      M[o + 1] = sr * s;
      M[o + 2] = -sa * cr * s;
      M[o + 3] = 0;
      M[o + 4] = -ca * sr * s;
      M[o + 5] = cr * s;
      M[o + 6] = sa * sr * s;
      M[o + 7] = 0;
      M[o + 8] = sa * s;
      M[o + 9] = 0;
      M[o + 10] = ca * s;
      M[o + 11] = 0;
      M[o + 12] = lane.x(u[i], z[i]);
      M[o + 13] = lane.y(z[i]) + y[i] + hop;
      M[o + 14] = z[i];
      M[o + 15] = 1;
      paint(i, C, i * 3);
      A[i * 2] = phase[i];
      A[i * 2 + 1] = flash[i];
    }
    this.mesh.count = n;
    for (const [attr, width] of [[this.mesh.instanceMatrix, 16], [this.mesh.instanceColor!, 3], [this.anim, 2]] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * width);
      attr.needsUpdate = true;
    }
  }
}

export class UnitSystem {
  readonly friends: Crowd;
  readonly enemies: Crowd;
  gates: GateState[] = [];
  blocks: Block[] = [];
  targets: Target[] = [];
  slows: SlowZone[] = [];
  /** Friends and monsters both stop here until the drawbridge drops. */
  barrier: { z0: number; z1: number } | null = null;
  /** Where the cannon stands; monsters head for it at the end. */
  cannonU = 0;
  cheer: 'none' | 'friends' | 'enemies' = 'none';
  /** Soldiers owed by gates that had no free slot; every two upgrade one body to a super brick. */
  private overflow = 0;
  private cursor = 0;
  private readonly dir = { u: 0, z: 0 };
  private lane!: Lane;
  private level!: LevelDef;
  /** Extra gate copies from inter-level mods. */
  gateBonus = 0;
  /** Extra soldier spawned every 5 positive gate passes (inter-level mod). */
  gateEvery5 = 0;
  private gatePassCount = 0;
  /** Bricks spawn with a ricochet charge when the upgrade is owned. */
  ricochet = false;
  /** Temporary boost strips from track switches. */
  extraBoosts: BoostDef[] = [];
  /** Rainbow Rage movement multiplier. */
  friendSpeed = 1;
  /** Rainbow Rage clash / boss damage multiplier (applied as HP-scaled hits). */
  friendPower = 1;
  /** L8 Ink Vortex pull strength (0..1): pulls front-line friends backward and slows their march. */
  vortexPull = 0;
  /** Div gates count survivors so only 1/value keep marching. */
  private readonly divHits = new Int32Array(32);

  constructor(
    soldier: BufferGeometry,
    monster: BufferGeometry,
    material: Material,
    private readonly events: UnitEvents,
  ) {
    this.friends = new Crowd(soldier, material);
    this.enemies = new Crowd(monster, material);
  }

  reset(lane: Lane, level: LevelDef) {
    this.lane = lane;
    this.level = level;
    this.friends.n = this.enemies.n = 0;
    this.gates = [];
    this.blocks = [];
    this.targets = [];
    this.slows = [];
    this.barrier = null;
    this.overflow = 0;
    this.cheer = 'none';
    this.enemyPace = 1;
    this.gateBonus = 0;
    this.gateEvery5 = 0;
    this.gatePassCount = 0;
    this.ricochet = false;
    this.extraBoosts = [];
    this.friendSpeed = 1;
    this.friendPower = 1;
    this.vortexPull = 0;
    this.divHits.fill(0);
  }

  /** Total soldiers' worth on the lane, counting a super brick as three. */
  get strength() {
    let s = 0;
    for (let i = 0; i < this.friends.n; i++) s += this.friends.hp[i];
    return s;
  }

  fire(u: number, opts: { hp?: number; troop?: number; pierce?: number; vu?: number; vy?: number; kz?: number } = {}) {
    const f = this.friends;
    if (f.n >= FRIENDLY_CAP) {
      this.overflow++;
      return -1;
    }
    const i = f.add(u + (Math.random() - 0.5) * 0.16, CANNON_Z - 1.6, opts.hp ?? 1, false, 0, opts.troop ?? 0, opts.pierce ?? 0, this.ricochet ? 1 : 0);
    f.y[i] = 0.9;
    f.vy[i] = opts.vy ?? 2.6;
    f.kz[i] = opts.kz ?? -9;
    f.vu[i] = opts.vu ?? 0;
    return i;
  }

  /** 1 = normal march; beacon glow can drop this toward 0 to freeze the swarm. */
  enemyPace = 1;

  spawnEnemy(u: number, z: number, brute: boolean, thrown = false, flanker = false) {
    const e = this.enemies;
    if (e.n >= CAPACITY) return;
    const i = e.add(u, z, brute ? BRUTE_HP : 1, brute, 0, flanker && !brute ? 1 : 0);
    e.vy[i] = thrown ? 5 + Math.random() * 3 : 3 + Math.random() * 2;
    e.y[i] = 0.6;
    if (thrown) {
      e.ku[i] = (Math.random() - 0.5) * 12;
      e.kz[i] = 4 + Math.random() * 9;
    }
  }

  /** Spawns L5-L8 elite counter-units: shielded vanguard (troop=2, 40% front DR) or disruptor (troop=3). */
  spawnSpecialEnemy(u: number, z: number, kind: 'vanguard' | 'disruptor', thrown = false) {
    const e = this.enemies;
    if (e.n >= CAPACITY) return;
    const isVanguard = kind === 'vanguard';
    // bounce=1 encodes an active 40% front-reduction shield on vanguard troopers.
    const i = e.add(u, z, isVanguard ? 5 : 2, false, 0, isVanguard ? 2 : 3, 0, isVanguard ? 1 : 0);
    e.vy[i] = thrown ? 5.5 + Math.random() * 2.5 : 3 + Math.random() * 1.5;
    e.y[i] = 0.6;
    if (thrown) {
      e.ku[i] = (Math.random() - 0.5) * 8;
      e.kz[i] = 4 + Math.random() * 6;
    }
  }

  /** Shatters all vanguard front-reduction shields (called when the player fires FIRE! ultimate). */
  shatterEnemyShields() {
    const e = this.enemies;
    let broken = 0;
    for (let i = 0; i < e.n; i++) {
      if (e.hp[i] <= 0 || e.troop[i] !== 2 || !e.bounce[i]) continue;
      e.bounce[i] = 0;
      e.hp[i] = Math.max(1, e.hp[i] - 2);
      e.flash[i] = 1;
      e.vy[i] = 4.5;
      broken++;
    }
    return broken;
  }

  /** Friendlies and monsters inside a circle; the callback may change hp. */
  each(crowd: Crowd, u: number, z: number, r: number, f: (i: number, d: number) => void) {
    for (let i = 0; i < crowd.n; i++) {
      if (crowd.hp[i] <= 0) continue;
      const du = crowd.u[i] - u;
      const dz = crowd.z[i] - z;
      const d2 = du * du + dz * dz;
      if (d2 < r * r) f(i, Math.sqrt(d2));
    }
  }

  knock(crowd: Crowd, i: number, u: number, z: number, force: number) {
    const du = crowd.u[i] - u;
    const dz = crowd.z[i] - z;
    const d = Math.hypot(du, dz) + 0.1;
    crowd.ku[i] += (du / d) * force;
    crowd.kz[i] += (dz / d) * force;
    crowd.vy[i] = Math.max(crowd.vy[i], force * 0.45);
  }

  step(dt: number) {
    const { friends: f, enemies: e } = this;
    f.index();
    e.index();
    this.moveFriends(dt);
    this.moveEnemies(dt);
    this.spendOverflow();
    f.index();
    e.index();
    f.separate(0.3, 0.4);
    e.separate(0.4, 0.74);
    this.fight();
    for (let i = 0; i < f.n; i++) this.confine(f, i, 0.28);
    for (let i = 0; i < e.n; i++) {
      this.confine(e, i, e.big[i] ? 0.68 : 0.38);
      // Checked after the crowd has shoved itself apart, or the back rows push the front through the closed bridge.
      if (this.barrier) e.z[i] = Math.min(e.z[i], this.barrier.z1 - 0.4);
    }
    f.compact();
    e.compact();
  }

  private moveFriends(dt: number) {
    const f = this.friends;
    const drag = Math.exp(-dt * 5);
    const born = f.n;
    for (let i = 0; i < born; i++) {
      const u0 = f.u[i];
      const z0 = f.z[i];
      const vortexSlow = this.vortexPull > 0 && z0 < -8 ? 0.45 : 1;
      const speed = FRIEND_SPEED * this.friendSpeed * slowAt(this.slows, u0, z0, 'friend') * vortexSlow;
      let vu = this.enemies.pull(f, i, -1);
      let vz = -speed * Math.max(boostAt(this.level.boosts, u0, z0), boostAt(this.extraBoosts, u0, z0));
      if (this.vortexPull > 0 && z0 < -10) {
        // Ink Vortex drags front-line soldiers backward toward mid-lane and swirls them inward.
        f.kz[i] = Math.max(f.kz[i], 6.5 * this.vortexPull);
        vu += -u0 * 0.45 * this.vortexPull;
      }
      const t = this.nearestTarget(u0, z0);
      if (t && this.enemies.seek(f, i, 3.6, this.dir)) {
        // Around a boss the crowd turns on nearby monsters first instead of letting them slip past.
        vu = this.dir.u * speed;
        vz = this.dir.z * speed;
      } else if (t) {
        const du = t.u - u0;
        const dz = t.z - z0;
        const d = Math.hypot(du, dz) + 0.01;
        vu = (du / d) * speed;
        vz = (dz / d) * speed;
      }
      f.vu[i] += (vu - f.vu[i]) * Math.min(1, dt * 7);
      f.u[i] += (f.vu[i] + f.ku[i]) * dt;
      f.z[i] = Math.max(SPAWN_Z - 1, z0 + (vz + f.kz[i]) * dt);
      this.settle(f, i, dt, drag);
      if (f.hp[i] > 0) this.passGates(i, z0);
      if (this.barrier && f.z[i] < this.barrier.z0 + 0.4 && f.hp[i] > 0) this.hitBlock(-1, i);
      // Ricochet: bounce once off the lane fences instead of sticking.
      if (f.bounce[i] && f.hp[i] > 0) {
        const half = this.lane.halfAt(f.z[i]) - 0.45;
        if (f.u[i] <= -half || f.u[i] >= half) {
          f.vu[i] *= -1.15;
          f.ku[i] = -Math.sign(f.u[i] || 1) * 6;
          f.kz[i] = Math.min(f.kz[i], -8);
          f.bounce[i] = 0;
          f.flash[i] = 0.7;
        }
      }
    }
    for (let i = 0; i < f.n; i++)
      for (let b = 0; b < this.blocks.length; b++) {
        const k = this.blocks[b];
        if (k.active && f.hp[i] > 0 && Math.abs(f.u[i] - k.u) < k.hw + 0.2 && Math.abs(f.z[i] - k.z) < k.hd + 0.25) this.hitBlock(b, i);
      }
  }

  private hitBlock(b: number, i: number) {
    const f = this.friends;
    const damage = f.hp[i];
    f.hp[i] = 0;
    this.events.block(b, damage, f.u[i], f.z[i]);
  }

  private moveEnemies(dt: number) {
    const e = this.enemies;
    const drag = Math.exp(-dt * 5);
    const strip = this.level.enemyStrip;
    for (let i = 0; i < e.n; i++) {
      const u0 = e.u[i];
      const z0 = e.z[i];
      const kind = e.troop[i];
      const flanker = kind === 1;
      const vanguard = kind === 2;
      const disruptor = kind === 3;
      let vu = 0;
      if (flanker) {
        // Light fast flankers hug the outer edges of the active combat corridor and sprint for the barricade.
        const side = u0 < 0 ? -1 : 1;
        const rawEdge = side * Math.max(1.8, this.lane.halfAt(z0) - 1.15);
        const edgeU = strip && z0 < strip.z0 && z0 > strip.z1 - 9
          ? (side < 0 ? Math.max(rawEdge, strip.u0 + 0.2) : Math.min(rawEdge, strip.u1 - 0.2))
          : rawEdge;
        vu = Math.max(-4.5, Math.min(4.5, (edgeU - u0) * 3));
      } else {
        vu = this.friends.pull(e, i, 1) * (vanguard || disruptor ? 1.55 : 1);
        if (strip && z0 < strip.z0 && z0 > strip.z1 - 9) {
          if (u0 < strip.u0) vu = Math.max(1.6, vu);
          else if (u0 > strip.u1) vu = Math.min(-1.6, vu);
        }
        // The last stretch is a charge at the cannon itself, which carries stragglers into its line of fire.
        if (z0 > -10) vu = Math.max(-4.5, Math.min(4.5, (this.cannonU - u0) * 2));
      }
      e.vu[i] += (vu - e.vu[i]) * Math.min(1, dt * (flanker ? 7 : 4));
      e.u[i] += (e.vu[i] * 0.7 + e.ku[i]) * dt;
      const mult = flanker ? 1.56 : disruptor ? 1.28 : vanguard ? 1.16 : e.big[i] ? 0.72 : 1;
      const speed = mult * ENEMY_SPEED * (0.9 + e.shade[i] * 0.25) * this.enemyPace * slowAt(this.slows, u0, z0, 'enemy');
      e.z[i] = Math.max(SPAWN_Z - 1.5, z0 + (speed + e.kz[i]) * dt);
      this.settle(e, i, dt, drag);
      for (const k of this.blocks) {
        const r = e.big[i] ? 0.68 : 0.38;
        if (k.active && Math.abs(e.u[i] - k.u) < k.hw + r && Math.abs(e.z[i] - k.z) < k.hd + r) {
          if (flanker) {
            // Agile light flankers hop over side crates instead of jamming behind them.
            e.y[i] = Math.max(e.y[i], 1.85);
            e.vy[i] = Math.max(e.vy[i], 2.5);
          } else {
            // Slide off the side nearest the open lane; in a sealed side lane they just queue behind the crate.
            e.z[i] = Math.min(e.z[i], z0);
            e.u[i] += (k.u > 0 ? -1 : 1) * 2.4 * dt;
          }
        }
      }
      if (e.z[i] > CANNON_Z - 0.7 && e.hp[i] > 0) {
        this.events.breach(e.u[i], e.big[i] ? 3 : 1, e.troop[i]);
        e.hp[i] = 0;
      }
    }
  }

  private settle(c: Crowd, i: number, dt: number, drag: number) {
    c.ku[i] *= drag;
    c.kz[i] *= drag;
    c.flash[i] *= drag;
    c.vy[i] -= 22 * dt;
    c.y[i] += c.vy[i] * dt;
    if (c.y[i] <= 0) {
      c.y[i] = 0;
      c.vy[i] = 0;
    }
  }

  private nearestTarget(u: number, z: number) {
    let best: Target | null = null;
    let d = 9.5;
    for (const t of this.targets) {
      if (!t.active) continue;
      const k = Math.hypot(t.u - u, t.z - z) - t.r;
      if (k < d) {
        d = k;
        best = t;
      }
    }
    return best;
  }

  /** Each gate has its own mask bit, so a unit and all its copies trigger it at most once. */
  private passGates(i: number, z0: number) {
    const f = this.friends;
    for (let g = 0; g < this.gates.length; g++) {
      const gate = this.gates[g];
      if (!gate.active || gate.w <= 0) continue;
      const bit = (1 << g) >>> 0;
      if (z0 <= gate.z || f.z[i] > gate.z || f.passedGatesMask[i] & bit || Math.abs(f.u[i] - gate.u) > gate.w / 2) continue;
      f.passedGatesMask[i] |= bit;
      if (gate.op === 'sub' || gate.op === 'div') {
        this.hazardGate(g, i, gate);
        continue;
      }
      f.flash[i] = 0.55;
      f.vy[i] = 3;
      this.gatePassCount++;
      const modExtra = this.gateEvery5 > 0 && this.gatePassCount % 5 === 0 ? this.gateEvery5 : 0;
      const bonus = this.gateBonus + modExtra;
      const extra = (gate.op === 'mul' ? gate.value - 1 : gate.value) + bonus;
      const copySuper = gate.op === 'mul' && f.big[i] === 1;
      const room = Math.min(extra, FRIENDLY_CAP - f.n);
      for (let k = 0; k < room; k++) {
        const a = Math.random() * 6.283;
        const j = f.add(
          f.u[i] + Math.cos(a) * 0.35,
          f.z[i] + Math.sin(a) * 0.3,
          copySuper ? SUPER_WORTH : Math.max(1, f.hp[i]),
          copySuper,
          f.passedGatesMask[i],
          f.troop[i],
          f.pierce[i],
          f.bounce[i],
        );
        f.y[j] = f.y[i];
        f.vy[j] = 2 + Math.random() * 3;
        f.ku[j] = Math.cos(a) * 5;
        f.kz[j] = Math.sin(a) * 2.5;
        f.flash[j] = 0.55;
      }
      this.overflow += (extra - Math.max(0, room)) * (copySuper ? SUPER_WORTH : 1);
      this.events.gate(g, extra, f.u[i], gate.z);
    }
  }

  /** Red hazard: −N deletes nearby friends; ÷N keeps only every Nth passer. */
  private hazardGate(g: number, i: number, gate: GateState) {
    const f = this.friends;
    let lost = 0;
    if (gate.op === 'div') {
      const n = Math.max(2, gate.value | 0);
      this.divHits[g] = (this.divHits[g] + 1) % n;
      if (this.divHits[g] !== 0) {
        f.hp[i] = 0;
        lost = 1;
      } else {
        f.flash[i] = 0.7;
        f.vy[i] = 2.4;
      }
    } else {
      // −N: the passer plus nearby friends, up to `value` bodies.
      const need = Math.max(1, gate.value | 0);
      const victims: number[] = [i];
      for (let j = 0; j < f.n && victims.length < need; j++) {
        if (j === i || f.hp[j] <= 0) continue;
        if (Math.abs(f.u[j] - gate.u) > gate.w * 0.65 || Math.abs(f.z[j] - gate.z) > 1.4) continue;
        victims.push(j);
      }
      for (const j of victims) {
        f.hp[j] = 0;
        f.flash[j] = 1;
        lost++;
      }
    }
    this.events.gate(g, -lost, f.u[i], gate.z);
  }

  private spendOverflow() {
    const f = this.friends;
    const cost = SUPER_WORTH - 1;
    for (let tries = f.n; tries > 0 && this.overflow >= cost; tries--) {
      const i = (this.cursor = (this.cursor + 1) % f.n);
      if (f.big[i] || f.hp[i] <= 0) continue;
      f.big[i] = 1;
      f.hp[i] = SUPER_WORTH;
      f.flash[i] = 1;
      this.overflow -= cost;
    }
    // Everyone is already super: nothing left to upgrade.
    if (this.overflow >= cost) this.overflow = 0;
  }

  private fight() {
    const { friends: f, enemies: e } = this;
    for (let i = 0; i < e.n; i++) {
      if (e.hp[i] <= 0) continue;
      const reach = (e.big[i] ? 0.76 : 0.45) + 0.36;
      const c0 = e.cell[i] % COLS;
      const r0 = (e.cell[i] / COLS) | 0;
      search: for (let r = Math.max(0, r0 - 1); r <= Math.min(ROWS - 1, r0 + 1); r++)
        for (let c = Math.max(0, c0 - 1); c <= Math.min(COLS - 1, c0 + 1); c++) {
          const cell = r * COLS + c;
          for (let k = f.start[cell]; k < f.start[cell + 1]; k++) {
            const j = f.items[k];
            if (f.hp[j] <= 0 || f.y[j] > FLIGHT) continue;
            const du = f.u[j] - e.u[i];
            const dz = f.z[j] - e.z[i];
            if (du * du + dz * dz > reach * reach) continue;
            let damage = Math.min(e.hp[i], Math.max(1, Math.round(f.hp[j] * this.friendPower)));
            // Bombers punch above their remaining HP while piercing.
            if (f.troop[j] === 2) damage = Math.min(e.hp[i], Math.max(damage, Math.round(2 * this.friendPower)));
            // Shielded Vanguard (troop=2, bounce=1) takes 40% less damage from front hits until shattered by player ULT.
            if (e.troop[i] === 2 && e.bounce[i] === 1 && this.friendPower <= 1.15) {
              if (damage === 1) damage = Math.random() < 0.4 ? 0 : 1;
              else damage = Math.max(1, Math.round(damage * 0.6));
            }
            e.hp[i] -= damage;
            e.flash[i] = 0.8;
            // Disruptor (troop=3) knocks nearby front soldiers back on contact.
            if (e.troop[i] === 3 && f.troop[j] !== 1) {
              f.kz[j] = Math.max(f.kz[j], 5.5);
              f.ku[j] += (f.u[j] - e.u[i] >= 0 ? 1 : -1) * 2.5;
            }
            if (f.pierce[j] > 0) {
              f.pierce[j]--;
              f.flash[j] = 0.9;
              if (f.hp[j] > 1) f.hp[j]--;
            } else {
              f.hp[j] -= Math.min(f.hp[j], e.big[i] || e.troop[i] === 2 ? 2 : 1);
            }
            // A wounded super brick drops back to an ordinary soldier.
            if (f.hp[j] > 0 && f.big[j] && f.hp[j] < SUPER_WORTH) {
              this.overflow += f.hp[j] - 1;
              f.hp[j] = 1;
              f.big[j] = 0;
            }
            if (f.hp[j] <= 0 && f.troop[j] === 2) this.events.boom?.(f.u[j], f.z[j], f.troop[j]);
            this.events.clash((f.u[j] + e.u[i]) / 2, (f.z[j] + e.z[i]) / 2, e.big[i] === 1 && e.hp[i] <= 0);
            if (e.hp[i] <= 0) break search;
          }
        }
    }
    for (let t = 0; t < this.targets.length; t++) {
      const target = this.targets[t];
      if (!target.active) continue;
      for (let i = 0; i < f.n && target.active; i++) {
        if (f.hp[i] <= 0) continue;
        const du = f.u[i] - target.u;
        const dz = f.z[i] - target.z;
        if (du * du + dz * dz > target.r * target.r) continue;
        const base = f.troop[i] === 2 ? Math.max(f.hp[i], 2) : f.hp[i];
        const dmg = Math.max(1, Math.round(base * this.friendPower));
        if (this.events.target(t, dmg, f.u[i], f.z[i], f.troop[i])) {
          if (f.troop[i] === 2) this.events.boom?.(f.u[i], f.z[i], f.troop[i]);
          f.hp[i] = 0;
        } else {
          const d = Math.hypot(du, dz) + 0.01;
          f.u[i] = target.u + (du / d) * target.r;
          f.z[i] = target.z + (dz / d) * target.r;
          f.ku[i] = (du / d) * 5;
          f.kz[i] = (dz / d) * 5;
          f.vy[i] = 3;
        }
      }
    }
  }

  /** Keeps a unit between the fences and on its own side of the dividers. */
  private confine(c: Crowd, i: number, r: number) {
    const z = c.z[i];
    const half = this.lane.halfAt(z) - 0.2 - r;
    c.u[i] = Math.max(-half, Math.min(half, c.u[i]));
    for (const w of this.level.walls) {
      if (z > w.z0 || z < w.z1) continue;
      const d = c.u[i] - w.u;
      if (Math.abs(d) < r + 0.2) c.u[i] = w.u + (d < 0 ? -1 : 1) * (r + 0.2);
    }
  }

  write(time: number) {
    const f = this.friends;
    const e = this.enemies;
    f.write(this.lane, time, -1, this.cheer === 'friends', 1.2, 1.7, (i, C, o) => {
      if (f.big[i]) {
        const g = 0.75 + 0.25 * Math.sin(time * 5 + f.phase[i]);
        C[o] = 1.15;
        C[o + 1] = 0.72 + g * 0.2;
        C[o + 2] = 0.12 + g * 0.3;
      } else if (this.friendPower > 1.15 || this.friendSpeed > 1.15) {
        // Rainbow Rage — cycle hue so the aura reads at a glance.
        const hue = (time * 1.8 + f.phase[i] + f.u[i] * 0.15) % 1;
        const s = 0.9 + f.shade[i] * 0.2;
        const a = hue * 6;
        const x = 1 - Math.abs((a % 2) - 1);
        const ramp = (n: number) => {
          const k = Math.floor(n);
          if (k === 0) return [1, x, 0];
          if (k === 1) return [x, 1, 0];
          if (k === 2) return [0, 1, x];
          if (k === 3) return [0, x, 1];
          if (k === 4) return [x, 0, 1];
          return [1, 0, x];
        };
        const [r, g, b] = ramp(a);
        C[o] = r * s;
        C[o + 1] = g * s;
        C[o + 2] = b * s;
      } else if (f.troop[i] === 1) {
        // Shield / heavy — warm gold-yellow tanks.
        const s = 0.88 + f.shade[i] * 0.22;
        C[o] = 0.94 * s;
        C[o + 1] = 0.78 * s;
        C[o + 2] = 0.12 * s;
      } else if (f.troop[i] === 2) {
        // Bomber — hot red-orange.
        const s = 0.88 + f.shade[i] * 0.22;
        C[o] = 0.92 * s;
        C[o + 1] = 0.22 * s;
        C[o + 2] = 0.1 * s;
      } else {
        const s = 0.88 + f.shade[i] * 0.24;
        // Spread bricks lean a touch greener so the fan reads on the lane.
        const green = f.vu[i] * f.vu[i] > 1.5;
        C[o] = green ? 0.05 * s : 0.004;
        C[o + 1] = green ? 0.72 * s : 0.42 * s;
        C[o + 2] = green ? 0.38 * s : 0.92 * s;
      }
    });
    e.write(
      this.lane,
      time,
      1,
      this.cheer === 'enemies',
      1.24,
      2.4,
      (i, C, o) => {
        const s = 0.85 + e.shade[i] * 0.3;
        if (e.troop[i] === 1) {
          // Fast light flanker — vivid electric lime-cyan so players spot flank rushes immediately.
          C[o] = 0.2 * s;
          C[o + 1] = 0.96 * s;
          C[o + 2] = 0.45 * s;
        } else if (e.troop[i] === 2) {
          // Shielded Vanguard — glowing steel-cyan when shield is up, dark slate once shattered.
          const sh = e.bounce[i] === 1;
          C[o] = (sh ? 0.25 : 0.42) * s;
          C[o + 1] = (sh ? 0.82 : 0.45) * s;
          C[o + 2] = (sh ? 1.05 : 0.56) * s;
        } else if (e.troop[i] === 3) {
          // Disruptor Raider — bright crimson-magenta.
          C[o] = 0.98 * s;
          C[o + 1] = 0.14 * s;
          C[o + 2] = 0.62 * s;
        } else if (e.big[i] || e.shade[i] > 0.86) {
          C[o] = 0.95 * s;
          C[o + 1] = 0.17 * s;
          C[o + 2] = 0.008;
        } else {
          C[o] = 0.13 * s;
          C[o + 1] = 0.02 * s;
          C[o + 2] = 0.36 * s;
        }
      },
      (i) => (e.big[i] ? 2.4 : e.troop[i] === 2 ? 1.65 : e.troop[i] === 3 ? 1.38 : e.troop[i] === 1 ? 0.96 : 1.24),
    );
  }
}

export function boostAt(boosts: BoostDef[], u: number, z: number) {
  for (const b of boosts) if (u > b.u0 && u < b.u1 && z < b.z0 && z > b.z1) return b.speed;
  return 1;
}

function slowAt(zones: SlowZone[], u: number, z: number, side: 'friend' | 'enemy') {
  for (const s of zones) if ((u - s.u) ** 2 + (z - s.z) ** 2 < s.r * s.r) return s[side];
  return 1;
}
