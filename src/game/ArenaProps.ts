import { Group, MathUtils, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import type { Object3D } from 'three';
import { buildGadget, buildPortalExit, gadgetNeed, isGadget } from './Gadgets';
import type { GadgetKind } from './Gadgets';
import { Kit } from './Kit';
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

/** Red danger ring used as a boss attack telegraph on the lane. */
export function buildTelegraph() {
  const mat = new MeshBasicMaterial({ color: '#ff3a2f', transparent: true, opacity: 0.55, depthWrite: false });
  const ring = new Mesh(new RingGeometry(0.6, 1.55, 40), mat);
  ring.rotation.x = -Math.PI / 2;
  const fill = new Mesh(new RingGeometry(0.01, 0.6, 28), mat.clone());
  fill.material.opacity = 0.28;
  fill.rotation.x = -Math.PI / 2;
  const g = new Group();
  g.add(ring, fill);
  g.visible = false;
  return { group: g, ring, fill, mat, pulse(t: number, strength: number) {
    const s = 1 + Math.sin(t * 14) * 0.08 * strength;
    ring.scale.setScalar(s);
    mat.opacity = 0.35 + 0.35 * strength;
  } };
}

/** Glowing toy-brick boss shield shell + exposed weak core. */
export function buildBossShield(scale: number) {
  const shell = new Group();
  const k = new Kit();
  k.brick(2.8 * scale, 2.2 * scale, 2.4 * scale, '#54cdfa', 0, 1.2 * scale, 0, { pitch: 0.2, bevel: 0.08 });
  const mesh = new Mesh(k.build(), plastic.clone());
  (mesh.material as typeof plastic).transparent = true;
  (mesh.material as typeof plastic).opacity = 0.55;
  (mesh.material as typeof plastic).emissive.set('#54cdfa');
  (mesh.material as typeof plastic).emissiveIntensity = 0.55;
  shell.add(mesh);

  const coreKit = new Kit();
  coreKit.brick(0.7 * scale, 0.7 * scale, 0.7 * scale, '#ff6ad5', 0, 1.3 * scale, 1.1 * scale, { pitch: 0.4 });
  const core = new Mesh(coreKit.build(), plastic.clone());
  (core.material as typeof plastic).emissive.set('#ff6ad5');
  (core.material as typeof plastic).emissiveIntensity = 0.9;
  shell.add(core);
  shell.visible = false;
  return {
    group: shell,
    core,
    set(on: boolean, t: number) {
      shell.visible = on;
      if (!on) return;
      shell.rotation.y = t * 1.2;
      const pulse = 0.7 + 0.3 * Math.sin(t * 8);
      (core.material as typeof plastic).emissiveIntensity = pulse;
      shell.scale.setScalar(0.95 + 0.05 * Math.sin(t * 5));
    },
  };
}

export function setSwitchVisual(model: Object3D, on: boolean) {
  const lever = model.getObjectByName('lever');
  if (lever) lever.rotation.z = MathUtils.lerp(lever.rotation.z, on ? 0.55 : -0.55, 0.4);
}
