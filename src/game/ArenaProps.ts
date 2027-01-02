import { CircleGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry } from 'three';
import type { Object3D } from 'three';
import { buildGadget, buildPortalExit, gadgetNeed, isGadget } from './Gadgets';
import type { GadgetKind } from './Gadgets';
import { Kit } from './Kit';
import type { BossAttack } from './LevelData';
import { plastic } from './ToyModels';

/** TNT, switch and bounce pad live here; the later levels' toys are in Gadgets.ts. */
export type PropKind = 'tnt' | 'switch' | 'bounce' | GadgetKind;

export interface PropDef {
  kind: PropKind;
  u: number;
  z: number;
  /** TNT barrels with the same group id chain-react. */
  group?: number;
  /** Switch: half-width of the boost strip it enables. */
  boostHalf?: number;
  /** Bounce: vertical kick and forward shove. */
  kick?: number;
  /** Gadgets: bricks to fill the counter, when the kind's usual number does not suit. */
  need?: number;
  /** Syrup pool or spinner arm radius. */
  r?: number;
  /** Gadgets that drift from side to side. */
  slide?: { amp: number; period: number; phase?: number };
  /** Portal: where bricks come out. */
  toU?: number;
  toZ?: number;
}

export interface ArenaProp {
  def: PropDef;
  model: Object3D;
  /** False once consumed (TNT) or still true for reusable pads/switches. */
  alive: boolean;
  /** Switch on/off. */
  on: boolean;
  /** Bounce pad cooldown so one brick doesn't retrigger forever. */
  cool: number;
  hitFlash: number;
  /** Where it is now; differs from def.u only for sliding gadgets. */
  u: number;
  /** Countdown to going off; a portal counts travellers up instead. */
  left: number;
  /** Seconds a gadget stays on. */
  active: number;
  /** Steps until a laser hurts bosses again. */
  tick: number;
  /** Spinner arm angle and speed. */
  angle: number;
  spin: number;
  /** Countdown value on the sign. */
  shown: number;
  /** Moving pieces of a gadget by name, looked up once. */
  parts: Record<string, Object3D | undefined>;
  fields: Mesh<RingGeometry, MeshBasicMaterial>[];
  /** A portal's far end, placed separately. */
  exit: Object3D | null;
}

function part(parent: Group, build: (k: Kit) => void) {
  const k = new Kit();
  build(k);
  const mesh = new Mesh(k.build(), plastic);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Studded firework barrel — red body, fuse stud, warning rings. */
export function buildTnt(): Group {
  const g = new Group();
  part(g, (k) => {
    k.cylinder(0.55, 0.55, 1.15, '#e8453c', { y: 0.55 }, 14);
    k.cylinder(0.52, 0.52, 0.18, '#1a1a1a', { y: 1.18 }, 12);
    k.brick(0.55, 0.22, 0.55, '#ffcf2e', 0, 0.72, 0, { pitch: 0.4 });
    k.brick(0.2, 0.35, 0.2, '#2a2a2a', 0, 1.45, 0, { pitch: 0 });
    k.brick(0.16, 0.16, 0.16, '#ff6a4a', 0, 1.7, 0, { pitch: 0.3 });
  });
  return g;
}

/** Lever switch on a yellow plate — shoots flip the handle. */
export function buildSwitch(on: boolean): Group {
  const g = new Group();
  part(g, (k) => {
    k.brick(1.2, 0.22, 1.2, '#ffc91f', 0, 0.12, 0, { pitch: 0.45 });
    k.brick(0.55, 0.35, 0.55, '#ffffff', 0, 0.42, 0, { pitch: 0.4 });
  });
  const lever = part(g, (k) => {
    k.brick(0.22, 0.9, 0.22, on ? '#3cb962' : '#e8453c', 0, 0.55, 0, { pitch: 0.3 });
    k.brick(0.34, 0.22, 0.34, '#ffffff', 0, 1.05, 0, { pitch: 0.35 });
  });
  lever.name = 'lever';
  lever.rotation.z = on ? 0.55 : -0.55;
  return g;
}

/** Spring bounce pad — green plate with coil. */
export function buildBounce(): Group {
  const g = new Group();
  part(g, (k) => {
    k.brick(1.5, 0.18, 1.1, '#3cb962', 0, 0.1, 0, { pitch: 0.4 });
    k.brick(1.1, 0.16, 0.8, '#7CFC9A', 0, 0.28, 0, { pitch: 0.35 });
    for (let i = 0; i < 3; i++) k.cylinder(0.28 - i * 0.04, 0.32 - i * 0.04, 0.14, i % 2 ? '#ffcf2e' : '#ffffff', { y: 0.42 + i * 0.14 }, 10);
    k.brick(0.5, 0.2, 0.5, '#1fa9ee', 0, 0.92, 0, { pitch: 0.4 });
  });
  return g;
}

export function buildProp(def: PropDef): ArenaProp {
  const { kind } = def;
  const model = isGadget(kind) ? buildGadget({ ...def, kind }) : kind === 'tnt' ? buildTnt() : kind === 'switch' ? buildSwitch(false) : buildBounce();
  const parts: ArenaProp['parts'] = {};
  const fields: ArenaProp['fields'] = [];
  model.traverse((o) => {
    if (o.name === 'field') fields.push(o as ArenaProp['fields'][number]);
    else if (o.name) parts[o.name] = o;
  });
  const exit = kind === 'portal' ? buildPortalExit() : null;
  return { def, model, alive: true, on: false, cool: 0, hitFlash: 0, u: def.u, left: gadgetNeed(def), active: 0, tick: 0, angle: 0.4, spin: 1.1, shown: -1, parts, fields, exit };
}

/**
 * Distinct boss attack telegraphs whose exact world footprint matches the hitbox:
 * - slam: solid expanding ring (unit radius 1.0 -> scaled by r)
 * - boulder: bullseye target reticle with crosshairs + shrinking lock ring (unit radius 1.0 -> scaled by r)
 * - shock: horizontal advancing warning band (unit 2x2 -> scaled by halfW, halfD)
 */
export function buildTelegraph() {
  const g = new Group();
  g.visible = false;

  // --- Slam: solid expanding ring ---
  const slam = new Group();
  const slamOuterMat = new MeshBasicMaterial({ color: '#ff3a2f', transparent: true, opacity: 0.72, depthWrite: false });
  const slamOuter = new Mesh(new RingGeometry(0.86, 1.0, 48), slamOuterMat);
  slamOuter.rotation.x = -Math.PI / 2;
  const slamBaseMat = new MeshBasicMaterial({ color: '#ff5a2a', transparent: true, opacity: 0.22, depthWrite: false });
  const slamBase = new Mesh(new CircleGeometry(1.0, 44), slamBaseMat);
  slamBase.rotation.x = -Math.PI / 2;
  slamBase.position.y = -0.01;
  const slamWaveMat = new MeshBasicMaterial({ color: '#ff9a2e', transparent: true, opacity: 0.45, depthWrite: false });
  const slamWave = new Mesh(new CircleGeometry(1.0, 44), slamWaveMat);
  slamWave.rotation.x = -Math.PI / 2;
  slamWave.position.y = 0.01;
  slam.add(slamBase, slamWave, slamOuter);
  slam.visible = false;

  // --- Boulder: bullseye circle + crosshairs ---
  const boulder = new Group();
  const rockOuterMat = new MeshBasicMaterial({ color: '#ff2b2b', transparent: true, opacity: 0.85, depthWrite: false });
  const rockOuter = new Mesh(new RingGeometry(0.9, 1.0, 48), rockOuterMat);
  rockOuter.rotation.x = -Math.PI / 2;
  const rockFillMat = new MeshBasicMaterial({ color: '#ff3a2f', transparent: true, opacity: 0.24, depthWrite: false });
  const rockFill = new Mesh(new CircleGeometry(1.0, 44), rockFillMat);
  rockFill.rotation.x = -Math.PI / 2;
  rockFill.position.y = -0.01;
  const rockInnerMat = new MeshBasicMaterial({ color: '#ffcf2e', transparent: true, opacity: 0.88, depthWrite: false });
  const rockInner = new Mesh(new RingGeometry(0.32, 0.44, 36), rockInnerMat);
  rockInner.rotation.x = -Math.PI / 2;
  rockInner.position.y = 0.015;
  const rockCenter = new Mesh(new CircleGeometry(0.14, 24), rockInnerMat);
  rockCenter.rotation.x = -Math.PI / 2;
  rockCenter.position.y = 0.02;
  const rockLockMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false });
  const rockLock = new Mesh(new RingGeometry(0.92, 1.0, 40), rockLockMat);
  rockLock.rotation.x = -Math.PI / 2;
  rockLock.position.y = 0.025;
  // Crosshair ticks along ±X and ±Z
  const tickMat = new MeshBasicMaterial({ color: '#ffcf2e', transparent: true, opacity: 0.9, depthWrite: false });
  for (const [x, z, w, h] of [
    [0.68, 0, 0.56, 0.09],
    [-0.68, 0, 0.56, 0.09],
    [0, 0.68, 0.09, 0.56],
    [0, -0.68, 0.09, 0.56],
  ]) {
    const tick = new Mesh(new PlaneGeometry(w, h), tickMat);
    tick.rotation.x = -Math.PI / 2;
    tick.position.set(x, 0.02, z);
    boulder.add(tick);
  }
  boulder.add(rockFill, rockOuter, rockInner, rockCenter, rockLock);
  boulder.visible = false;

  // --- Shockwave: horizontal advancing warning strip (unit 2x2 plane) ---
  const shock = new Group();
  const shockFillMat = new MeshBasicMaterial({ color: '#ff3a2f', transparent: true, opacity: 0.24, depthWrite: false });
  const shockFill = new Mesh(new PlaneGeometry(2, 2), shockFillMat);
  shockFill.rotation.x = -Math.PI / 2;
  const shockEdgeMat = new MeshBasicMaterial({ color: '#ff6a4a', transparent: true, opacity: 0.82, depthWrite: false });
  const shockTop = new Mesh(new PlaneGeometry(2, 0.14), shockEdgeMat);
  shockTop.rotation.x = -Math.PI / 2;
  shockTop.position.set(0, 0.015, -0.93);
  const shockBot = new Mesh(new PlaneGeometry(2, 0.14), shockEdgeMat);
  shockBot.rotation.x = -Math.PI / 2;
  shockBot.position.set(0, 0.015, 0.93);
  const shockBarMat = new MeshBasicMaterial({ color: '#ffcf2e', transparent: true, opacity: 0.78, depthWrite: false });
  const shockBar = new Mesh(new PlaneGeometry(2, 0.24), shockBarMat);
  shockBar.rotation.x = -Math.PI / 2;
  shockBar.position.set(0, 0.02, -0.88);
  shock.add(shockFill, shockTop, shockBot, shockBar);
  shock.visible = false;

  g.add(slam, boulder, shock);
  for (const child of [slam, boulder, shock]) child.traverse((o) => { o.renderOrder = 6; });

  return {
    group: g,
    setZone(kind: BossAttack, x: number, y: number, z: number, r: number, halfW: number, halfD: number, wind: number, t: number) {
      g.visible = true;
      g.position.set(x, y, z);
      slam.visible = kind === 'slam';
      boulder.visible = kind === 'boulder';
      shock.visible = kind === 'shock';
      const blink = 0.85 + 0.15 * Math.sin(t * 20);
      if (kind === 'slam') {
        slam.scale.set(r, 1, r);
        const expand = MathUtils.clamp(0.12 + wind * 0.88, 0.12, 1);
        slamWave.scale.setScalar(expand);
        slamWaveMat.opacity = 0.22 + 0.42 * wind;
        slamOuterMat.opacity = (0.55 + 0.4 * wind) * blink;
      } else if (kind === 'boulder') {
        boulder.scale.set(r, 1, r);
        const lock = Math.max(0.14, 1 - wind * 0.86);
        rockLock.scale.setScalar(lock);
        rockLockMat.opacity = 0.55 + 0.4 * wind;
        rockFillMat.opacity = 0.18 + 0.24 * wind;
        rockOuterMat.opacity = (0.65 + 0.35 * wind) * blink;
      } else {
        shock.scale.set(halfW, 1, halfD);
        // Sweeps from back (-1, boss side) toward front (+1, cannon side) across the exact band.
        shockBar.position.z = -0.88 + wind * 1.76;
        shockFillMat.opacity = 0.2 + 0.22 * wind;
        shockEdgeMat.opacity = (0.65 + 0.3 * wind) * blink;
      }
    },
    hide() {
      g.visible = false;
    },
  };
}

/** Glowing toy-brick boss shield shell (rotates) + exposed weak core (fixed dead-center in front of boss). */
export function buildBossShield(scale: number) {
  const shell = new Group();
  const k = new Kit();
  k.brick(2.8 * scale, 2.2 * scale, 2.4 * scale, '#54cdfa', 0, 1.2 * scale, 0, { pitch: 0.2, bevel: 0.08 });
  const mesh = new Mesh(k.build(), plastic.clone());
  (mesh.material as typeof plastic).transparent = true;
  (mesh.material as typeof plastic).opacity = 0.52;
  (mesh.material as typeof plastic).emissive.set('#54cdfa');
  (mesh.material as typeof plastic).emissiveIntensity = 0.55;
  shell.add(mesh);

  // Weak core sits directly on `shell` (non-rotating) facing the player at z = +1.25 * scale so visual === hitbox.
  const coreKit = new Kit();
  coreKit.brick(0.76 * scale, 0.76 * scale, 0.55 * scale, '#ff6ad5', 0, 0, 0, { pitch: 0.4 });
  const core = new Mesh(coreKit.build(), plastic.clone());
  core.position.set(0, 1.3 * scale, 1.25 * scale);
  (core.material as typeof plastic).emissive.set('#ff6ad5');
  (core.material as typeof plastic).emissiveIntensity = 0.95;
  shell.add(core);
  shell.visible = false;
  return {
    group: shell,
    mesh,
    core,
    set(on: boolean, t: number) {
      shell.visible = on;
      if (!on) return;
      mesh.rotation.y = t * 1.2;
      mesh.scale.setScalar(0.96 + 0.04 * Math.sin(t * 5));
      const pulse = 0.78 + 0.35 * Math.sin(t * 9);
      (core.material as typeof plastic).emissiveIntensity = pulse;
      core.scale.setScalar(0.96 + 0.08 * Math.sin(t * 9));
    },
  };
}

/**
 * High-contrast ground telegraph dedicated to L5-L8 Enemy ULTs:
 * - rect: half-lane EMP / Tentacle Slam / Shieldbreaker Wave warning box
 * - circle: Artillery bullseye / Ink Vortex swirling ring
 */
export function buildEnemyUltTelegraph() {
  const g = new Group();
  g.visible = false;

  // --- Rect warning box (unit 2x2 scaled by halfW, halfD) ---
  const rect = new Group();
  const rFillMat = new MeshBasicMaterial({ color: '#ff1f2d', transparent: true, opacity: 0.28, depthWrite: false });
  const rFill = new Mesh(new PlaneGeometry(2, 2), rFillMat);
  rFill.rotation.x = -Math.PI / 2;
  const rBorderMat = new MeshBasicMaterial({ color: '#ff4242', transparent: true, opacity: 0.92, depthWrite: false });
  const rTop = new Mesh(new PlaneGeometry(2, 0.1), rBorderMat);
  rTop.rotation.x = -Math.PI / 2;
  rTop.position.set(0, 0.02, -0.95);
  const rBot = new Mesh(new PlaneGeometry(2, 0.1), rBorderMat);
  rBot.rotation.x = -Math.PI / 2;
  rBot.position.set(0, 0.02, 0.95);
  const rLeft = new Mesh(new PlaneGeometry(0.1, 2), rBorderMat);
  rLeft.rotation.x = -Math.PI / 2;
  rLeft.position.set(-0.95, 0.02, 0);
  const rRight = new Mesh(new PlaneGeometry(0.1, 2), rBorderMat);
  rRight.rotation.x = -Math.PI / 2;
  rRight.position.set(0.95, 0.02, 0);
  const rProgMat = new MeshBasicMaterial({ color: '#ffcf2e', transparent: true, opacity: 0.42, depthWrite: false });
  const rProg = new Mesh(new PlaneGeometry(2, 2), rProgMat);
  rProg.rotation.x = -Math.PI / 2;
  rProg.position.y = 0.01;
  rect.add(rFill, rProg, rTop, rBot, rLeft, rRight);
  rect.visible = false;

  // --- Circle warning reticle / vortex (unit radius 1.0 scaled by r) ---
  const circ = new Group();
  const cFillMat = new MeshBasicMaterial({ color: '#ff1f2d', transparent: true, opacity: 0.25, depthWrite: false });
  const cFill = new Mesh(new CircleGeometry(1, 44), cFillMat);
  cFill.rotation.x = -Math.PI / 2;
  const cOuterMat = new MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.92, depthWrite: false });
  const cOuter = new Mesh(new RingGeometry(0.88, 1, 48), cOuterMat);
  cOuter.rotation.x = -Math.PI / 2;
  cOuter.position.y = 0.02;
  const cInnerMat = new MeshBasicMaterial({ color: '#ffcf2e', transparent: true, opacity: 0.85, depthWrite: false });
  const cInner = new Mesh(new RingGeometry(0.86, 0.98, 40), cInnerMat);
  cInner.rotation.x = -Math.PI / 2;
  cInner.position.y = 0.025;
  circ.add(cFill, cOuter, cInner);
  circ.visible = false;

  g.add(rect, circ);
  g.traverse((o) => { o.renderOrder = 7; });

  return {
    group: g,
    showRect(x: number, y: number, z: number, halfW: number, halfD: number, progress: number, t: number, color = '#ff1f2d') {
      g.visible = true;
      g.position.set(x, y, z);
      rect.visible = true;
      circ.visible = false;
      rect.scale.set(halfW, 1, halfD);
      const blink = 0.78 + 0.22 * Math.sin(t * 24);
      rFillMat.color.set(color);
      rFillMat.opacity = (0.2 + 0.22 * progress) * blink;
      rBorderMat.color.set(color);
      rBorderMat.opacity = (0.75 + 0.25 * progress) * blink;
      const p = MathUtils.clamp(progress, 0.05, 1);
      rProg.scale.set(1, p, 1);
      rProg.position.z = -1 + p;
      rProgMat.opacity = 0.22 + 0.35 * progress;
    },
    showCircle(x: number, y: number, z: number, r: number, progress: number, t: number, color = '#ff1f2d') {
      g.visible = true;
      g.position.set(x, y, z);
      rect.visible = false;
      circ.visible = true;
      circ.scale.set(r, 1, r);
      const blink = 0.78 + 0.22 * Math.sin(t * 24);
      cFillMat.color.set(color);
      cFillMat.opacity = (0.2 + 0.25 * progress) * blink;
      cOuterMat.color.set(color);
      cOuterMat.opacity = (0.75 + 0.25 * progress) * blink;
      cInner.scale.setScalar(Math.max(0.15, 1 - progress * 0.85));
      cInnerMat.opacity = 0.55 + 0.4 * progress;
    },
    hide() {
      g.visible = false;
    },
  };
}

export function setSwitchVisual(model: Object3D, on: boolean) {
  const lever = model.getObjectByName('lever');
  if (lever) lever.rotation.z = MathUtils.lerp(lever.rotation.z, on ? 0.55 : -0.55, 0.4);
}
