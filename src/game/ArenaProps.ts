import { CircleGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SphereGeometry, Vector3 } from 'three';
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
 * High-contrast ground telegraph dedicated to L5-L8 Boss Leap Slam:
 * - Landing target: red danger disc + bold red outer ring + shrinking outer-to-inner countdown ring + growing Boss shadow
 * - Airborne moving ground shadow directly beneath the leaping Boss
 */
export function buildEnemyUltTelegraph() {
  const g = new Group();
  g.visible = false;

  // --- Landing zone (unit radius 1.0 scaled by r) ---
  const target = new Group();
  const fillMat = new MeshBasicMaterial({ color: '#ff1f2d', transparent: true, opacity: 0.25, depthWrite: false });
  const fill = new Mesh(new CircleGeometry(1, 44), fillMat);
  fill.rotation.x = -Math.PI / 2;

  const outerMat = new MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.94, depthWrite: false });
  const outer = new Mesh(new RingGeometry(0.87, 1.0, 48), outerMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = 0.02;

  const shrinkMat = new MeshBasicMaterial({ color: '#ffcf2e', transparent: true, opacity: 0.9, depthWrite: false });
  const shrink = new Mesh(new RingGeometry(0.86, 0.99, 44), shrinkMat);
  shrink.rotation.x = -Math.PI / 2;
  shrink.position.y = 0.03;

  const targetShadowMat = new MeshBasicMaterial({ color: '#140c1f', transparent: true, opacity: 0.25, depthWrite: false });
  const targetShadow = new Mesh(new CircleGeometry(1, 36), targetShadowMat);
  targetShadow.rotation.x = -Math.PI / 2;
  targetShadow.position.y = 0.015;

  target.add(fill, targetShadow, outer, shrink);
  target.visible = false;

  // --- Moving ground shadow tracking the airborne Boss projection ---
  const airShadowMat = new MeshBasicMaterial({ color: '#140c1f', transparent: true, opacity: 0.35, depthWrite: false });
  const airShadow = new Mesh(new CircleGeometry(1, 32), airShadowMat);
  airShadow.rotation.x = -Math.PI / 2;
  airShadow.visible = false;

  // --- Level 9 Diamond Cyclops thin Eye Beam telegraph + focused razor-thin laser line ---
  const beamGroup = new Group();
  const beamLineMat = new MeshBasicMaterial({ color: '#ff2b3a', transparent: true, opacity: 0.35, depthWrite: false });
  const beamLine = new Mesh(new PlaneGeometry(1, 1), beamLineMat);
  beamLine.rotation.x = -Math.PI / 2;
  const beamCoreStripMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.88, depthWrite: false });
  const beamCoreStrip = new Mesh(new PlaneGeometry(0.18, 1), beamCoreStripMat);
  beamCoreStrip.rotation.x = -Math.PI / 2;
  beamCoreStrip.position.y = 0.02;

  const beamOuterMat = new MeshBasicMaterial({ color: '#38e8ff', transparent: true, opacity: 0.62, depthWrite: false });
  const beamOuter = new Mesh(new CylinderGeometry(0.24, 0.24, 1, 12, 1, true), beamOuterMat);
  const beamInnerMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.96, depthWrite: false });
  const beamInner = new Mesh(new CylinderGeometry(0.1, 0.1, 1, 10, 1, true), beamInnerMat);
  const beamRay = new Group();
  beamRay.add(beamOuter, beamInner);
  beamRay.visible = false;

  const eyeOrbMat = new MeshBasicMaterial({ color: '#66f2ff', transparent: true, opacity: 0.85, depthWrite: false });
  const eyeOrb = new Mesh(new SphereGeometry(0.45, 16, 12), eyeOrbMat);
  const tipOrbMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false });
  const tipOrb = new Mesh(new SphereGeometry(0.38, 14, 10), tipOrbMat);
  tipOrb.visible = false;

  beamGroup.add(beamLine, beamCoreStrip, beamRay, eyeOrb, tipOrb);
  beamGroup.visible = false;

  const beamFrom = new Vector3();
  const beamTo = new Vector3();
  const beamDir = new Vector3();
  const upAxis = new Vector3(0, 1, 0);

  g.add(target, airShadow, beamGroup);
  g.traverse((o) => { o.renderOrder = 7; });

  return {
    group: g,
    showLeap(
      landX: number,
      landY: number,
      landZ: number,
      r: number,
      progress: number,
      t: number,
      bossX: number,
      bossFloorY: number,
      bossZ: number,
      bossHeight: number,
    ) {
      g.visible = true;
      target.visible = true;
      beamGroup.visible = false;
      target.position.set(landX, landY, landZ);
      target.scale.set(r, 1, r);

      const p = MathUtils.clamp(progress, 0, 1);
      const blink = 0.8 + 0.2 * Math.sin(t * 24);
      fillMat.opacity = (0.2 + 0.26 * p) * blink;
      outerMat.opacity = (0.78 + 0.22 * p) * blink;
      // Outer-to-inner shrinking countdown ring
      shrink.scale.setScalar(Math.max(0.1, 1 - p * 0.9));
      shrinkMat.opacity = 0.65 + 0.35 * p;
      // Growing dark Boss shadow inside the landing zone
      targetShadow.scale.setScalar(0.18 + 0.72 * p);
      targetShadowMat.opacity = 0.14 + 0.44 * p;

      // Moving projection shadow under the leaping Boss
      airShadow.visible = true;
      airShadow.position.set(bossX, bossFloorY, bossZ);
      const airScale = Math.max(1.1, r * (0.85 - Math.min(0.45, bossHeight * 0.032)));
      airShadow.scale.set(airScale, 1, airScale);
      airShadowMat.opacity = Math.max(0.18, 0.48 - bossHeight * 0.02);
    },
    showShadowOnly(bossX: number, bossFloorY: number, bossZ: number, r: number, bossHeight: number) {
      g.visible = true;
      target.visible = false;
      beamGroup.visible = false;
      airShadow.visible = true;
      airShadow.position.set(bossX, bossFloorY, bossZ);
      const airScale = Math.max(1.1, r * (0.85 - Math.min(0.45, bossHeight * 0.032)));
      airShadow.scale.set(airScale, 1, airScale);
      airShadowMat.opacity = Math.max(0.18, 0.48 - bossHeight * 0.02);
    },
    showEyeBeam(
      eyeX: number,
      eyeY: number,
      eyeZ: number,
      endX: number,
      floorY: number,
      endZ: number,
      halfW: number,
      firing: boolean,
      progress: number,
      t: number,
      frenzy: boolean,
    ) {
      g.visible = true;
      target.visible = false;
      airShadow.visible = false;
      beamGroup.visible = true;

      const lenZ = Math.max(2, Math.abs(endZ - eyeZ));
      const midZ = (eyeZ + endZ) * 0.5;
      const midX = (eyeX + endX) * 0.5;
      const yaw = Math.atan2(endX - eyeX, endZ - eyeZ);
      const p = MathUtils.clamp(progress, 0, 1);
      const blink = 0.78 + 0.22 * Math.sin(t * (frenzy ? 38 : 26));

      // Sleek thin ground warning strip along the beam trajectory (rotation.z = yaw matches XZ direction when rotation.x = -PI/2).
      beamLine.position.set(midX, floorY + 0.16, midZ);
      beamLine.rotation.z = yaw;
      beamLine.scale.set(halfW * 2, lenZ, 1);
      beamLineMat.color.set(frenzy ? '#ff1724' : '#ff2e3d');
      beamLineMat.opacity = firing ? 0.48 : (0.18 + 0.28 * p) * blink;

      beamCoreStrip.position.set(midX, floorY + 0.18, midZ);
      beamCoreStrip.rotation.z = yaw;
      beamCoreStrip.scale.set(firing ? 1.5 : 0.45 + 0.7 * p, lenZ, 1);
      beamCoreStripMat.color.set(firing ? '#ffffff' : frenzy ? '#ff8a8a' : '#8bf6ff');
      beamCoreStripMat.opacity = firing ? 0.92 : (0.45 + 0.45 * p) * blink;

      // Eye charge glow orb
      eyeOrb.position.set(eyeX, eyeY, eyeZ);
      eyeOrb.scale.setScalar(firing ? 1.45 + 0.25 * Math.sin(t * 45) : 0.45 + 0.85 * p);
      eyeOrbMat.color.set(frenzy ? '#ff2a2a' : '#5ef2ff');
      eyeOrbMat.opacity = firing ? 0.95 : 0.45 + 0.45 * p;

      if (firing) {
        // Razor-thin focused laser beam from the Boss eye directly down the narrow path
        beamFrom.set(eyeX, eyeY, eyeZ);
        beamTo.set(endX, floorY + 0.26, endZ);
        beamDir.subVectors(beamTo, beamFrom);
        const dist = Math.max(0.5, beamDir.length());
        beamRay.visible = true;
        beamRay.position.copy(beamFrom).addScaledVector(beamDir, 0.5);
        beamRay.quaternion.setFromUnitVectors(upAxis, beamDir.normalize());
        const pulse = 0.85 + 0.22 * Math.sin(t * 50);
        beamRay.scale.set(pulse, dist, pulse);
        beamOuterMat.color.set(frenzy ? '#ff2222' : '#38e8ff');
        beamOuterMat.opacity = 0.68;
        beamInnerMat.opacity = 0.96;

        tipOrb.visible = true;
        tipOrb.position.copy(beamTo);
        tipOrb.scale.setScalar(1.0 + 0.35 * Math.sin(t * 42));
        tipOrbMat.color.set(frenzy ? '#ff9494' : '#c8fcff');
      } else {
        beamRay.visible = false;
        tipOrb.visible = false;
      }
    },
    hide() {
      g.visible = false;
      target.visible = false;
      airShadow.visible = false;
      beamGroup.visible = false;
    },
  };
}

export function setSwitchVisual(model: Object3D, on: boolean) {
  const lever = model.getObjectByName('lever');
  if (lever) lever.rotation.z = MathUtils.lerp(lever.rotation.z, on ? 0.55 : -0.55, 0.4);
}
