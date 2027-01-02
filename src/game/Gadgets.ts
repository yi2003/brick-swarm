import { AdditiveBlending, CircleGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, RingGeometry, TorusGeometry } from 'three';
import type { Object3D } from 'three';
import type { ArenaProp, PropDef } from './ArenaProps';
import type { AudioEngine } from './AudioEngine';
import { Kit } from './Kit';
import type { Lane } from './Lane';
import { label, plastic } from './ToyModels';
import { FRIENDLY_CAP } from './UnitSystem';
import type { UnitSystem } from './UnitSystem';

/**
 * The later levels' toys. Windmill, magnet, toaster and laser swallow bricks until their counter reaches zero, go
 * off, then rest. Syrup, bumper, spinner and portal work all the time.
 */
export type GadgetKind = 'windmill' | 'magnet' | 'toaster' | 'laser' | 'syrup' | 'bumper' | 'spinner' | 'portal';

/** What a gadget may do to the game around it. */
export interface GadgetWorld {
  units: UnitSystem;
  lane(): Lane;
  audio: AudioEngine;
  burst(u: number, z: number, y: number, n: number, colors: string[], speed: number, size: number, life?: number): void;
  ring(u: number, z: number, size: number, color: string, life?: number): void;
  toast(title: string, detail: string): void;
  /** Hurts any boss or outpost that reaches into the circle. */
  strike(u: number, z: number, r: number, damage: number, source?: GadgetKind): void;
  /** Called when a gadget activates so level objectives can track it. */
  onGadget?(kind: GadgetKind): void;
  shake(power: number): void;
}

interface Charger {
  /** Bricks' worth it swallows before it goes off. */
  need: number;
  /** Seconds it stays on, then seconds before it takes bricks again. */
  on: number;
  rest: number;
  title: string;
  detail: string;
}

const CHARGERS: Partial<Record<GadgetKind, Charger>> = {
  windmill: { need: 14, on: 1.9, rest: 10, title: 'Windmill Gust!', detail: 'The swarm is blown off the lane' },
  magnet: { need: 14, on: 3.4, rest: 12, title: 'Magnet On!', detail: 'Monsters are dragged off your path' },
  toaster: { need: 14, on: 0, rest: 10, title: 'Toast Is Up!', detail: 'Golden bricks fly over the gates' },
  laser: { need: 20, on: 1.5, rest: 14, title: 'Laser Sweep!', detail: 'The dish burns a path to the boss' },
};
const JACKPOT_HITS = 26;
const JACKPOT_REST = 9;
/** Long enough to sweep from L8's dish (z=-16.5) all the way through Captain Squid (z=-39.8). */
const LASER_REACH = 26;
/** The laser swings this far to either side, in radians. */
const LASER_SWING = 0.44;
/** Above this many radians a second the spinner breaks monsters instead of only shoving them. */
const SPINNER_SMASH = 4.8;
/** Every third brick through a portal comes out golden. */
const WARP_GOLD = 3;

export const isGadget = (kind: string): kind is GadgetKind =>
  ['windmill', 'magnet', 'toaster', 'laser', 'syrup', 'bumper', 'spinner', 'portal'].includes(kind);

/** Bricks still wanted before it goes off; 0 for gadgets that do not count. */
export function gadgetNeed(def: PropDef) {
  if (def.kind === 'bumper') return def.need ?? JACKPOT_HITS;
  return isGadget(def.kind) ? (def.need ?? CHARGERS[def.kind]?.need ?? 0) : 0;
}

/** Where a sliding gadget is at this moment. */
export function propU(def: PropDef, clock: number) {
  const s = def.slide;
  return s ? def.u + Math.sin((clock / s.period) * Math.PI * 2 + (s.phase ?? 0)) * s.amp : def.u;
}

// ---------------------------------------------------------------- models

function part(parent: Object3D, build: (k: Kit) => void, material: typeof plastic = plastic) {
  const k = new Kit();
  build(k);
  const mesh = new Mesh(k.build(), material);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function named<T extends Object3D>(o: T, name: string) {
  o.name = name;
  return o;
}

function flat(parent: Object3D, geometry: RingGeometry | CircleGeometry, color: string, opacity: number, y: number) {
  const m = new Mesh(geometry, new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  parent.add(m);
  return m;
}

/** Countdown that floats in front of a gadget, in the same lettering as the gates. */
function addSign(parent: Object3D, y: number, z: number) {
  const sign = named(new Mesh(new PlaneGeometry(2.3, 1.15), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false })), 'sign');
  sign.position.set(0, y, z);
  sign.rotation.x = -0.6;
  sign.renderOrder = 7;
  parent.add(sign);
}

const BUILD: Record<GadgetKind, (g: Group, def: PropDef) => void> = {
  windmill(g) {
    part(g, (k) => {
      k.brick(1.7, 0.3, 1.5, '#ffc91f', 0, 0, 0, { pitch: 0.42 });
      k.brick(1.15, 0.9, 1.05, '#ffffff', 0, 0.3, 0, { pitch: 0 });
      k.brick(0.95, 0.8, 0.9, '#ff8a1c', 0, 1.2, 0, { pitch: 0 });
      k.brick(1.15, 0.35, 1.1, '#e8453c', 0, 2, 0, { pitch: 0.38 });
      k.brick(0.34, 0.5, 0.08, '#6a3712', 0, 0.3, 0.54, { pitch: 0 });
    });
    const blades = named(part(g, (k) => {
      k.cylinder(0.24, 0.24, 0.3, '#ffc91f', { rx: Math.PI / 2 }, 14);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        k.brick(0.56, 1.35, 0.1, i % 2 ? '#12a594' : '#ffffff', -Math.sin(a) * 0.9, Math.cos(a) * 0.9 - 0.675, 0.04, { pitch: 0, rz: a, bevel: 0.03 });
      }
    }), 'turn');
    blades.position.set(0, 1.85, 0.72);
    addSign(g, 0.75, 1.5);
  },
  magnet(g) {
    part(g, (k) => {
      k.brick(1.9, 0.28, 1.5, '#3a2a55', 0, 0, 0, { pitch: 0.38 });
      k.cylinder(0.3, 0.42, 0.5, '#ffcf2e', { y: 0.5 }, 16);
    });
    const shoe = named(part(g, (k) => {
      k.add(new TorusGeometry(0.72, 0.27, 12, 26, Math.PI), '#e8453c', { y: 0.72, rz: Math.PI });
      for (const s of [-1, 1]) {
        k.cylinder(0.27, 0.27, 0.6, '#e8453c', { x: s * 0.72, y: 1 }, 16);
        k.cylinder(0.275, 0.275, 0.42, '#eef3f8', { x: s * 0.72, y: 1.5 }, 16);
      }
    }), 'turn');
    shoe.position.y = 0.75;
    for (const r of [1.6, 2.6, 3.6]) named(flat(g, new RingGeometry(r - 0.12, r, 44), '#ff5a7a', 0, 0.1), 'field');
    addSign(g, 0.7, 1.5);
  },
  toaster(g) {
    part(g, (k) => {
      for (const x of [-0.85, 0.85]) for (const z of [-0.5, 0.5]) k.brick(0.3, 0.2, 0.3, '#3a2a2a', x, 0, z, { pitch: 0 });
      k.brick(2.3, 1.25, 1.5, '#54c6d8', 0, 0.18, 0, { pitch: 0, bevel: 0.22 });
      k.brick(2.36, 0.24, 1.56, '#ffffff', 0, 0.55, 0, { pitch: 0, bevel: 0.08 });
      for (const z of [-0.34, 0.34]) k.brick(1.6, 0.08, 0.3, '#3a2320', 0, 1.4, z, { pitch: 0, bevel: 0.02 });
      k.brick(0.24, 0.2, 0.42, '#e8453c', 1.25, 0.95, 0, { pitch: 0 });
    });
    named(part(g, (k) => {
      for (const z of [-0.34, 0.34]) {
        k.brick(1.3, 1, 0.22, '#d98a3c', 0, 0, z, { pitch: 0, bevel: 0.08 });
        k.brick(1.06, 0.76, 0.26, '#f6d08a', 0, 0.12, z, { pitch: 0, bevel: 0.06 });
      }
    }), 'slices').position.y = 0.8;
    addSign(g, 0.65, 1.5);
  },
  laser(g) {
    part(g, (k) => {
      k.cylinder(1, 1.15, 0.3, '#3d4a7a', { y: 0.15 }, 24);
      k.cylinder(0.7, 0.85, 0.3, '#ffcf2e', { y: 0.45 }, 20);
      k.brick(0.5, 0.8, 0.5, '#e6ecf5', 0, 0.6, 0, { pitch: 0 });
    });
    const head = named(new Group(), 'turn');
    head.position.y = 1.55;
    g.add(head);
    part(head, (k) => {
      k.cylinder(1.05, 0.35, 0.5, '#f4f7fb', { z: -0.25, rx: -Math.PI / 2 }, 26);
      k.cylinder(0.92, 0.92, 0.05, '#54cdfa', { z: -0.52, rx: -Math.PI / 2 }, 26);
      k.cylinder(0.08, 0.14, 0.9, '#e8453c', { z: -0.85, rx: -Math.PI / 2 }, 10);
      k.brick(0.55, 0.55, 0.5, '#3d4a7a', 0, -0.28, 0.25, { pitch: 0 });
    });
    const beam = named(new Group(), 'beam');
    for (const [w, color, opacity] of [[1.1, '#ff4fa0', 0.45], [0.42, '#ffffff', 0.95]] as const) {
      const m = new Mesh(new PlaneGeometry(w, LASER_REACH), new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, -0.5, -LASER_REACH / 2 - 0.8);
      m.renderOrder = 4;
      beam.add(m);
    }
    beam.visible = false;
    head.add(beam);
    addSign(g, 0.5, 1.6);
  },
  syrup(g, def) {
    const r = def.r ?? 2.6;
    const pool = new MeshPhysicalMaterial({ color: '#c8641a', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.86 });
    const blob = (x: number, z: number, s: number) => {
      const m = new Mesh(new CircleGeometry(s, 36), pool.clone());
      m.rotation.x = -Math.PI / 2;
      // Each pool sits a hair above the last so they never flicker into each other.
      m.position.set(x, 0.05 + g.children.length * 0.006, z);
      m.receiveShadow = true;
      g.add(m);
    };
    blob(0, 0, r * 0.82);
    for (let i = 0; i < 6; i++) blob(Math.cos(i * 1.05) * r * 0.66, Math.sin(i * 1.05) * r * 0.66, r * (i % 2 ? 0.3 : 0.38));
    pool.dispose();
    // A pat of butter.
    part(g, (k) => k.brick(0.85, 0.3, 0.7, '#ffe680', 0.5, 0.06, 0.3, { pitch: 0, ry: 0.5, bevel: 0.07 }));
  },
  bumper(g) {
    part(g, (k) => {
      k.cylinder(1.15, 1.25, 0.25, '#ffffff', { y: 0.12 }, 30);
      k.cylinder(0.85, 0.85, 0.75, '#2f7df6', { y: 0.55 }, 26);
      k.add(new TorusGeometry(0.98, 0.16, 10, 36), '#ffcf2e', { y: 0.55, rx: Math.PI / 2 });
    });
    named(part(g, (k) => {
      k.cylinder(0.95, 1.1, 0.32, '#e8453c', { y: 0 }, 30);
      k.cylinder(0.55, 0.55, 0.1, '#ffffff', { y: 0.2 }, 24);
    }), 'cap').position.y = 1.08;
    addSign(g, 1.9, 0.5);
  },
  spinner(g, def) {
    const r = def.r ?? 2.8;
    part(g, (k) => {
      k.cylinder(0.8, 0.95, 0.35, '#ffffff', { y: 0.18 }, 26);
      k.cylinder(0.34, 0.34, 1, '#ffcf2e', { y: 0.7 }, 18);
    });
    const arm = named(part(g, (k) => {
      for (const s of [-1, 1]) {
        k.brick(r - 0.3, 0.42, 0.46, '#ff4fa0', (s * r) / 2, 0, 0, { pitch: 0.46, bevel: 0.1 });
        k.cylinder(0.36, 0.36, 0.5, '#ffcf2e', { x: s * (r - 0.2), y: 0.22 }, 18);
      }
      k.cylinder(0.5, 0.5, 0.56, '#2f7df6', { y: 0.24 }, 22);
    }), 'turn');
    arm.position.y = 0.62;
    named(flat(g, new RingGeometry(r - 0.06, r + 0.08, 54), '#ffcf2e', 0.5, 0.07), 'field');
  },
  portal(g) {
    hoop(g, '#9b5cff', '#54cdfa');
  },
};

/** A standing ring with a swirling film; the way in is violet, the way out gold. */
function hoop(g: Group, rim: string, film: string) {
  const lean = new Group();
  lean.rotation.x = -0.42;
  g.add(lean);
  const ring = named(part(lean, (k) => {
    k.add(new TorusGeometry(1.12, 0.17, 10, 34), rim);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      k.brick(0.3, 0.3, 0.42, i % 2 ? '#ffffff' : '#ffcf2e', Math.cos(a) * 1.12, Math.sin(a) * 1.12 - 0.15, 0, { pitch: 0 });
    }
  }), 'turn');
  ring.position.y = 1.2;
  const disc = new Mesh(new CircleGeometry(1.02, 34), new MeshBasicMaterial({ color: film, transparent: true, opacity: 0.55, depthWrite: false, side: 2 }));
  disc.position.y = 1.2;
  lean.add(disc);
  const core = new Mesh(new RingGeometry(0.3, 0.55, 5), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false, side: 2 }));
  core.position.set(0, 1.2, 0.03);
  lean.add(named(core, 'swirl'));
  part(g, (k) => k.brick(1.5, 0.22, 0.7, '#3d4a7a', 0, 0, 0, { pitch: 0.35 }));
}

export function buildGadget(def: PropDef & { kind: GadgetKind }) {
  const g = new Group();
  BUILD[def.kind](g, def);
  return g;
}

/** The far end of a portal; it stands on its own because the lane bends and climbs between the two. */
export function buildPortalExit() {
  const g = new Group();
  hoop(g, '#ff9d14', '#ffe08a');
  return g;
}

// ---------------------------------------------------------------- simulation

const mod = (a: number, n: number) => ((a % n) + n) % n;

export function stepGadget(p: ArenaProp, world: GadgetWorld, dt: number, clock: number, playing: boolean) {
  const kind = p.def.kind as GadgetKind;
  p.u = propU(p.def, clock);
  p.cool = Math.max(0, p.cool - dt);
  p.hitFlash *= Math.exp(-dt * 9);
  if (playing) {
    if (CHARGERS[kind]) stepCharger(p, CHARGERS[kind]!, world, dt);
    else if (kind === 'bumper') stepBumper(p, world);
    else if (kind === 'spinner') stepSpinner(p, world, dt);
    else if (kind === 'portal') stepPortal(p, world);
  }
  pose(p, world.lane(), dt, clock);
}

function stepCharger(p: ArenaProp, c: Charger, world: GadgetWorld, dt: number) {
  const { units } = world;
  const { z } = p.def;
  if (p.active > 0) {
    p.active -= dt;
    if (p.def.kind === 'windmill') blow(p, world, dt);
    else if (p.def.kind === 'magnet') drag(p, world);
    else burn(p, world, c.on);
    if (p.active <= 0) {
      p.active = 0;
      p.cool = c.rest;
      p.left = gadgetNeed(p.def);
    }
    return;
  }
  if (p.cool > 0) return;
  const f = units.friends;
  for (let i = 0; i < f.n && p.left > 0; i++) {
    if (f.hp[i] <= 0 || Math.abs(f.u[i] - p.u) > 1.15 || Math.abs(f.z[i] - z) > 0.85) continue;
    p.left = Math.max(0, p.left - f.hp[i]);
    f.hp[i] = 0;
    p.hitFlash = 1;
    world.audio.knock();
    world.burst(f.u[i], f.z[i], 0.7, 2, ['#22b4f2', '#c9f1ff', '#ffcf2e'], 4, 0.17, 0.6);
  }
  if (p.left > 0) return;
  world.toast(c.title, c.detail);
  world.ring(p.u, z, 5, '#ffe08a', 0.5);
  world.onGadget?.(p.def.kind as GadgetKind);
  if (p.def.kind === 'toaster') {
    pop(p, world);
    p.cool = c.rest;
    p.left = gadgetNeed(p.def);
    return;
  }
  p.active = c.on;
  p.tick = 0;
  if (p.def.kind === 'windmill') world.audio.gust();
  else if (p.def.kind === 'magnet') world.audio.magnet();
  else world.audio.laser();
}

/** Windmill: the whole swarm is carried back up the lane, and many of the small ones off it. */
function blow(p: ArenaProp, world: GadgetWorld, dt: number) {
  const e = world.units.enemies;
  for (let i = 0; i < e.n; i++) {
    if (e.hp[i] <= 0 || e.z[i] < p.def.z - 13) continue;
    e.kz[i] = Math.min(e.kz[i], e.big[i] ? -5.5 : -8);
    if (e.big[i] || Math.random() > dt * 0.45) continue;
    e.hp[i] = 0;
    world.burst(e.u[i], e.z[i], 0.9, 2, ['#5b2a9a', '#ff7a14', '#ffffff'], 9, 0.22);
  }
  world.burst(p.u + (Math.random() - 0.5) * 11, p.def.z + 18 - Math.random() * 30, 0.8, 1, ['#ffffff', '#d8f2ff'], 5, 0.16, 0.5);
}

/** Magnet: monsters nearby slide to it and stay there until it lets go. */
function drag(p: ArenaProp, world: GadgetWorld) {
  const e = world.units.enemies;
  world.units.each(e, p.u, p.def.z, 7.5, (i, d) => {
    const pull = (e.big[i] ? 4 : 7) * Math.min(1, d / 1.6);
    e.ku[i] = ((p.u - e.u[i]) / (d + 0.1)) * pull;
    // Cancels the march as well, or the pack would creep past.
    e.kz[i] = ((p.def.z - e.z[i]) / (d + 0.1)) * pull - 2.4;
  });
}

/** Toaster: golden bricks arc over the gates and land deep in the lane. */
function pop(p: ArenaProp, world: GadgetWorld) {
  const f = world.units.friends;
  const { z } = p.def;
  for (let i = 0; i < 10 && f.n < FRIENDLY_CAP; i++) {
    // The full mask means no gate touches them in flight, good or bad.
    const j = f.add(p.u + ((i % 5) - 2) * 0.28, z - 0.3 - (i >> 2) * 0.2, 3, true, 0xffffffff);
    f.y[j] = 1.4;
    f.vy[j] = 11.5 + Math.random() * 2;
    f.kz[j] = -46 - Math.random() * 14;
    f.ku[j] = -Math.sign(p.u) * (5 + Math.random() * 14);
  }
  world.audio.toast();
  world.shake(0.3);
  world.burst(p.u, z, 1.8, 26, ['#f6d08a', '#d98a3c', '#ffb91a'], 8, 0.3, 1.2);
}

/** Laser: a beam that swings once across the lane. */
function burn(p: ArenaProp, world: GadgetWorld, on: number) {
  const e = world.units.enemies;
  const a = laserAngle(p, p.active / on);
  const su = Math.sin(a);
  const sz = -Math.cos(a);
  for (let i = 0; i < e.n; i++) {
    if (e.hp[i] <= 0) continue;
    const du = e.u[i] - p.u;
    const dz = e.z[i] - p.def.z;
    const along = du * su + dz * sz;
    if (along < 0 || along > LASER_REACH || Math.abs(du * sz - dz * su) > 0.72) continue;
    e.hp[i] -= 1;
    e.flash[i] = 1;
    if (e.hp[i] <= 0 && Math.random() < 0.3) world.burst(e.u[i], e.z[i], 0.5, 2, ['#ff4fa0', '#ffffff', '#5b2a9a'], 6, 0.22);
  }
  p.tick -= 1;
  if (p.tick > 0) return;
  p.tick = 7;
  for (const d of [6, 10, 14, 18, 21, 24.5]) world.strike(p.u + su * d, p.def.z + sz * d, 1.15, 5, 'laser');
}

/** 0 points straight up the lane. Centered on the main boss lane depth so the sweep crosses Captain Squid. */
const laserAngle = (p: ArenaProp, left: number) => Math.atan2(-p.u, 22.5) + (left - 0.5) * 2 * LASER_SWING * Math.sign(p.u || 1);

/** Bumper: knocks both sides away, counts the bricks and pays out. */
function stepBumper(p: ArenaProp, world: GadgetWorld) {
  const { units } = world;
  const { z } = p.def;
  const f = units.friends;
  units.each(f, p.u, z, 1.35, (i) => {
    // The flash marks a brick that has only just bounced.
    if (f.flash[i] > 0.35) return;
    units.knock(f, i, p.u, z, 9);
    f.ku[i] += Math.sign(f.u[i] - p.u || 1) * 6;
    // Off to the side and onwards: a bounce back down the lane would cost more than the jackpot pays.
    f.kz[i] = Math.min(f.kz[i], -3);
    f.flash[i] = 0.9;
    p.hitFlash = 1;
    world.audio.bumper();
    if (p.cool <= 0) p.left--;
  });
  units.each(units.enemies, p.u, z, 1.5, (i) => {
    units.knock(units.enemies, i, p.u, z, 8);
    p.hitFlash = 1;
  });
  if (p.left > 0) return;
  p.left = gadgetNeed(p.def);
  p.cool = JACKPOT_REST;
  for (let i = 0; i < 10 && f.n < FRIENDLY_CAP; i++) {
    const a = (i / 10) * Math.PI * 2;
    const j = f.add(p.u + Math.cos(a) * 1.5, z + Math.sin(a) * 1.5, 3, true);
    f.vy[j] = 5 + Math.random() * 2;
    f.ku[j] = Math.cos(a) * 7;
    f.flash[j] = 1;
  }
  world.audio.reward();
  world.burst(p.u, z, 1.6, 40, ['#ffcf2e', '#ffe08a', '#ff4fa0', '#ffffff'], 9, 0.3, 1.3);
  world.ring(p.u, z, 5, '#ffcf2e', 0.6);
  world.toast('Jackpot!', 'Golden bricks pour out of the bumper');
  world.onGadget?.('bumper');
}

/** Spinner: bricks that run into an arm wind it up; once fast it smashes monsters. */
function stepSpinner(p: ArenaProp, world: GadgetWorld, dt: number) {
  const { units } = world;
  const { z } = p.def;
  const r = p.def.r ?? 2.8;
  p.spin = 1.1 + (p.spin - 1.1) * Math.exp(-dt * 0.8);
  p.angle += p.spin * dt;
  const au = Math.cos(p.angle);
  const az = -Math.sin(p.angle);
  // Which way the arm end on this side is moving, and how far the unit is from the arm's middle line.
  const touch = (u: number, zz: number) => {
    const du = u - p.u;
    const dz = zz - z;
    const along = du * au + dz * az;
    return Math.abs(du * az - dz * au) < 0.5 && Math.abs(along) > 0.3 ? Math.sign(along) : 0;
  };
  const f = units.friends;
  units.each(f, p.u, z, r + 0.2, (i) => {
    const side = f.flash[i] > 0.35 ? 0 : touch(f.u[i], f.z[i]);
    if (!side) return;
    p.spin = Math.min(9, p.spin + 0.16);
    f.ku[i] += side * az * 4;
    f.kz[i] -= 3;
    f.flash[i] = 0.9;
  });
  const e = units.enemies;
  const fast = p.spin > SPINNER_SMASH;
  units.each(e, p.u, z, r + 0.3, (i, d) => {
    const side = touch(e.u[i], e.z[i]);
    if (!side) return;
    const speed = Math.max(5, p.spin * d * 0.9);
    e.ku[i] = side * az * speed;
    e.kz[i] = -side * au * speed - 2;
    e.vy[i] = Math.max(e.vy[i], 3);
    if (!fast || Math.random() > dt * 22) return;
    e.hp[i] -= 1;
    e.flash[i] = 1;
    world.audio.clash();
    if (e.hp[i] <= 0) world.burst(e.u[i], e.z[i], 0.6, 2, ['#ff4fa0', '#5b2a9a', '#ff7a14'], 7, 0.22, 0.8);
  });
}

/** Portal: bricks step in at one end and out at the other, past everything between. */
function stepPortal(p: ArenaProp, world: GadgetWorld) {
  const f = world.units.friends;
  const { z, toU = 0, toZ = z } = p.def;
  for (let i = 0; i < f.n; i++) {
    if (f.hp[i] <= 0 || Math.abs(f.u[i] - p.u) > 1 || Math.abs(f.z[i] - z) > 0.35) continue;
    f.u[i] = toU + (f.u[i] - p.u) * 0.7;
    f.z[i] = toZ - 0.5;
    f.vy[i] = 4;
    f.ku[i] = (Math.random() - 0.5) * 5;
    f.flash[i] = 1;
    p.hitFlash = 1;
    p.left++;
    if (p.left % WARP_GOLD === 0 && !f.big[i]) {
      f.big[i] = 1;
      f.hp[i] = Math.max(3, f.hp[i]);
    }
    world.audio.warp();
    if (p.left % 2 === 0) world.burst(toU, toZ, 1.1, 2, ['#ffe08a', '#9b5cff', '#54cdfa'], 4, 0.16, 0.6);
  }
}

// ---------------------------------------------------------------- drawing

function pose(p: ArenaProp, lane: Lane, dt: number, clock: number) {
  const { def, model, hitFlash } = p;
  const { z } = def;
  const kind = def.kind as GadgetKind;
  model.position.set(lane.x(p.u, z), lane.y(z), z);
  // Lie flat on a lane that climbs.
  model.rotation.x = Math.atan((lane.y(z - 1) - lane.y(z + 1)) / 2);
  const resting = p.cool > 0 && p.active <= 0;
  const turn = p.parts.turn;
  if (kind === 'windmill') turn!.rotation.z -= dt * (p.active > 0 ? 22 : resting ? 0.6 : 2 + hitFlash * 8);
  else if (kind === 'magnet') {
    turn!.rotation.y += dt * (p.active > 0 ? 9 : 0.7);
    p.fields.forEach((m, i) => {
      // Rings close in on the magnet while it pulls.
      const k = mod(i / 3 - clock * 0.9, 1);
      m.scale.setScalar(0.5 + k * 1.3);
      m.material.opacity = p.active > 0 ? 0.75 * Math.sin(k * Math.PI) : 0;
    });
  } else if (kind === 'toaster') p.parts.slices!.position.y = resting ? 0.35 : 0.8 + hitFlash * 0.08 - (p.left / gadgetNeed(def)) * 0.25;
  else if (kind === 'laser') {
    const charger = CHARGERS.laser!;
    const beam = p.parts.beam!;
    beam.visible = p.active > 0;
    const goal = p.active > 0 ? -laserAngle(p, p.active / charger.on) : -laserAngle(p, 0.5);
    turn!.rotation.y += (goal - turn!.rotation.y) * (p.active > 0 ? 1 : Math.min(1, dt * 4));
    beam.scale.x = 0.85 + Math.sin(clock * 60) * 0.15;
  } else if (kind === 'bumper') p.parts.cap!.position.y = 1.08 - hitFlash * 0.16;
  else if (kind === 'spinner') {
    turn!.rotation.y = p.angle;
    for (const m of p.fields) m.material.opacity = 0.2 + Math.min(0.6, p.spin * 0.08);
  } else if (kind === 'portal') {
    for (const o of [model, p.exit!]) {
      o.getObjectByName('turn')!.rotation.z += dt * (0.8 + hitFlash * 5);
      o.getObjectByName('swirl')!.rotation.z -= dt * 3;
    }
    p.exit!.position.set(lane.x(def.toU ?? 0, def.toZ ?? z), lane.y(def.toZ ?? z), def.toZ ?? z);
  }
  if (kind !== 'syrup') model.scale.setScalar(1 + hitFlash * 0.07);

  const sign = p.parts.sign as Mesh<PlaneGeometry, MeshBasicMaterial> | undefined;
  if (!sign) return;
  sign.visible = !resting && p.active <= 0;
  if (p.shown !== p.left && p.left > 0) {
    p.shown = p.left;
    sign.material.map = label(String(p.left));
    sign.material.needsUpdate = true;
  }
}
