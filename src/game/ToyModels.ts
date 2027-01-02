import {
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
} from 'three';
import type { Object3D } from 'three';
import { FACE, Kit, SPIN, SWING } from './Kit';
import type { BossDef, GateDef, Reward } from './LevelData';
import { canvas, faceAtlas, labelTexture, paintCrate, paintHpBar, texture } from './Textures';

export const time = { value: 0 };

const GOLD = '#ffb91a';
const SKY = '#1fa9ee';
const FACE_UV = [0, 0.5, 0.25, 1] as const;
const MONSTER_UV = [0, 0, 0.25, 0.5] as const;

/** Glossy molded ABS, shared by every static toy. Vertex colours carry the brick colours. */
export const plastic = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.18, envMapIntensity: 0.9 });
/** Bare toy-block wood and other matte parts. */
export const matte = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
export const metal = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.55, clearcoat: 0.7, clearcoatRoughness: 0.15, envMapIntensity: 1.5 });

/** Crowd plastic: printed faces, per-unit tint, and limbs that swing in the vertex shader. */
export function crowdMaterial() {
  const m = new MeshStandardMaterial({ vertexColors: true, map: faceAtlas(), roughness: 0.3, envMapIntensity: 0.95 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTint;\nattribute vec3 aPart;\nattribute vec2 aAnim;\nuniform float uTime;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        if (aPart.x > 2.5) vMapUv.x += floor(fract(aAnim.x * 3.7) * 3.0) * 0.25;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vColor.rgb = mix(color.rgb, instanceColor.rgb, aTint) + aAnim.y * vec3(0.8, 0.75, 0.6);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (aPart.x > 0.5 && aPart.x < 2.5) {
          bool spin = aPart.x > 1.5;
          float a = spin ? uTime * 7.0 + aAnim.x : sin(uTime * 14.0 + aAnim.x) * aPart.z;
          float c = cos(a), s = sin(a);
          vec3 q = transformed - vec3(0.0, aPart.y, 0.0);
          transformed = spin ? vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z) : vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c);
          transformed.y += aPart.y;
        }`,
      );
  };
  return m;
}

/** Marches towards -z, so the player sees the backpack and head stud. */
export function soldierGeometry() {
  const k = new Kit();
  const cheap = { cheap: true, pitch: 0 };
  k.brick(0.16, 0.26, 0.2, '#0b62b8', -0.11, 0, 0, { ...cheap, part: [SWING, 0.26, 0.7] });
  k.brick(0.16, 0.26, 0.2, '#0b62b8', 0.11, 0, 0, { ...cheap, part: [SWING, 0.26, -0.7] });
  k.brick(0.42, 0.3, 0.26, SKY, 0, 0.26, 0, { ...cheap, tint: 1 });
  k.brick(0.1, 0.28, 0.14, SKY, -0.27, 0.27, 0, { ...cheap, tint: 1, part: [SWING, 0.52, -0.8] });
  k.brick(0.1, 0.28, 0.14, SKY, 0.27, 0.27, 0, { ...cheap, tint: 1, part: [SWING, 0.52, 0.8] });
  k.brick(0.24, 0.2, 0.1, '#ffffff', 0, 0.31, 0.17, cheap);
  k.brick(0.31, 0.24, 0.28, '#c9f1ff', 0, 0.56, 0, cheap);
  k.brick(0.34, 0.08, 0.31, SKY, 0, 0.77, 0, { cheap: true, pitch: 0.34, tint: 1 });
  k.add(new PlaneGeometry(0.31, 0.24), '#ffffff', { y: 0.68, z: -0.143, ry: Math.PI, uv: FACE_UV, part: [FACE, 0, 0] });
  return k.build(true);
}

/** Waddles towards +z with a printed scowl and a silver key turning on its back. */
export function monsterGeometry() {
  const k = new Kit();
  const cheap = { cheap: true, pitch: 0 };
  k.brick(0.22, 0.14, 0.32, '#ff7a14', -0.17, 0, 0.04, { ...cheap, part: [SWING, 0.2, 0.6] });
  k.brick(0.22, 0.14, 0.32, '#ff7a14', 0.17, 0, 0.04, { ...cheap, part: [SWING, 0.2, -0.6] });
  k.brick(0.64, 0.56, 0.46, '#5b2a9a', 0, 0.13, 0, { cheap: true, pitch: 0.32, tint: 1 });
  k.brick(0.12, 0.28, 0.18, '#5b2a9a', -0.4, 0.24, 0.05, { ...cheap, tint: 1, part: [SWING, 0.5, -0.9] });
  k.brick(0.12, 0.28, 0.18, '#5b2a9a', 0.4, 0.24, 0.05, { ...cheap, tint: 1, part: [SWING, 0.5, 0.9] });
  k.cylinder(0, 0.09, 0.24, '#ffb35c', { x: -0.27, y: 0.78, z: 0.06, rz: 0.35 }, 5);
  k.cylinder(0, 0.09, 0.24, '#ffb35c', { x: 0.27, y: 0.78, z: 0.06, rz: -0.35 }, 5);
  k.add(new PlaneGeometry(0.58, 0.5), '#ffffff', { y: 0.41, z: 0.234, uv: MONSTER_UV, part: [FACE, 0, 0] });
  const spin = { part: [SPIN, 0.62, 0] as const };
  k.cylinder(0.035, 0.035, 0.2, '#cfd8e3', { y: 0.62, z: -0.3, rx: Math.PI / 2, ...spin }, 5);
  k.brick(0.24, 0.2, 0.06, '#dfe7f0', -0.15, 0.52, -0.4, { ...cheap, ...spin });
  k.brick(0.24, 0.2, 0.06, '#dfe7f0', 0.15, 0.52, -0.4, { ...cheap, ...spin });
  return k.build(true);
}

function part(parent: Object3D, x: number, y: number, z: number, build: (k: Kit) => void, material = plastic) {
  const k = new Kit();
  build(k);
  const m = new Mesh(k.build(), material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- cannon

export class CannonModel {
  readonly group = new Group();
  private readonly body = new Group();
  private readonly barrels: Object3D[] = [];
  private readonly key: Object3D;
  private readonly ring: ShaderMaterial;
  private readonly glow: MeshBasicMaterial;
  private recoil = 0;
  private spin = 0;

  constructor() {
    this.group.add(this.body);
    part(this.body, 0, 0, 0, (k) => {
      k.brick(2.1, 0.42, 1.9, '#1478d4', 0, 0.28, 0, { pitch: 0.42 });
      k.brick(1.5, 0.46, 1.25, SKY, 0, 0.7, 0.1, { pitch: 0.42 });
      k.brick(0.3, 0.62, 0.8, '#ffffff', -0.72, 0.9, -0.05, { pitch: 0.3 });
      k.brick(0.3, 0.62, 0.8, '#ffffff', 0.72, 0.9, -0.05, { pitch: 0.3 });
      for (const x of [-1.12, 1.12])
        for (const z of [-0.62, 0.62]) {
          k.cylinder(0.42, 0.42, 0.26, '#ffcf2e', { x, y: 0.42, z, rz: Math.PI / 2 });
          k.cylinder(0.2, 0.2, 0.32, '#e8453c', { x, y: 0.42, z, rz: Math.PI / 2 }, 12);
        }
    });
    const profile = [[0, -0.75], [0.36, -0.72], [0.47, -0.5], [0.46, 0.1], [0.38, 1.1], [0.4, 1.35], [0.5, 1.4], [0.5, 1.66], [0.36, 1.7], [0.32, 1.66], [0.3, 0.9], [0, 0.85]].map(([x, y]) => new Vector2(x, y));
    for (const [x, s] of [[0, 1], [-0.42, 0.78], [0.42, 0.78]]) {
      const b = part(this.body, x, 1.42, -0.1, (k) => {
        const barrel = new LatheGeometry(profile, 24);
        k.add(barrel, SKY);
        k.add(new TorusGeometry(0.45, 0.07, 8, 28), '#ffffff', { y: 0.2, rx: Math.PI / 2 });
        k.add(new TorusGeometry(0.49, 0.07, 8, 28), GOLD, { y: 1.53, rx: Math.PI / 2 });
        k.add(new CircleGeometry(0.31, 20), '#0b2c55', { y: 1.1, rx: -Math.PI / 2 });
      });
      b.rotation.x = -1.0;
      b.scale.setScalar(s);
      this.barrels.push(b);
    }
    this.key = part(
      this.body, 0, 1.12, 0.78,
      (k) => {
        k.cylinder(0.09, 0.09, 0.62, '#f2b63a', { z: 0.25, rx: Math.PI / 2 }, 12);
        for (const s of [-1, 1]) k.add(new TorusGeometry(0.27, 0.1, 10, 22), '#ffc64a', { x: s * 0.34, z: 0.58 });
        k.brick(0.34, 0.2, 0.16, '#f2b63a', 0, -0.1, 0.58, { pitch: 0 });
      },
      metal,
    );
    this.setBarrels(1);

    this.ring = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uFill: { value: 0 }, uTime: time },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vP; uniform float uFill, uTime;
        void main() {
          float a = fract(atan(vP.x, -vP.y) / 6.28318 + 0.5);
          float lit = step(a, uFill);
          float full = step(0.999, uFill);
          vec3 gold = mix(vec3(1.0, 0.55, 0.05), vec3(1.0, 0.86, 0.3), 0.5 + 0.5 * sin(uTime * (3.0 + full * 9.0) - a * 12.0));
          float seg = smoothstep(0.02, 0.06, abs(fract(a * 16.0) - 0.5) * -1.0 + 0.5);
          gl_FragColor = vec4(mix(vec3(0.06, 0.13, 0.28), gold, lit), (0.55 + 0.45 * lit) * seg);
          #include <colorspace_fragment>
        }`,
    });
    const ring = new Mesh(new RingGeometry(1.55, 1.95, 64), this.ring);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    this.glow = new MeshBasicMaterial({ color: '#ffc83a', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
    const glow = new Mesh(new CircleGeometry(2.5, 40), this.glow);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.04;
    this.group.add(glow, ring);
  }

  setBarrels(n: number) {
    this.barrels[0].visible = n !== 2;
    this.barrels[1].visible = this.barrels[2].visible = n > 1;
    this.barrels[0].position.y = n === 3 ? 1.72 : 1.42;
    this.barrels[1].position.x = n === 3 ? -0.62 : -0.44;
    this.barrels[2].position.x = -this.barrels[1].position.x;
    this.barrels[0].scale.setScalar(n === 3 ? 0.85 : 1);
  }

  kick() {
    this.recoil = 1;
  }

  update(dt: number, firing: boolean, charge: number, lean: number, alive: boolean) {
    this.body.visible = alive;
    this.recoil *= Math.exp(-dt * 16);
    this.spin += ((firing ? 15 : 0.6) - this.spin) * Math.min(1, dt * 6);
    this.key.rotation.z -= this.spin * dt;
    const s = 1 + this.recoil * 0.07;
    this.body.scale.set(s, 1 - this.recoil * 0.08, s);
    this.body.position.z = this.recoil * 0.14;
    this.body.rotation.z = -lean * 0.05;
    this.body.rotation.y = -lean * 0.06;
    this.ring.uniforms.uFill.value = alive ? charge : 0;
    this.glow.opacity = alive && charge >= 1 ? 0.34 + 0.2 * Math.sin(time.value * 9) : 0;
  }
}

// ---------------------------------------------------------------- bosses

export interface BossPose {
  /** 0..1 roar envelope. */
  roar: number;
  hurt: number;
  /** 0..1 stagger dizzy state. */
  stagger?: number;
  /** Level 9 Diamond Cyclops lifecycle state: normal blue -> crimson frenzy -> ash-grey decay. */
  mode?: 'normal' | 'frenzy' | 'decay';
  /** 0..1 eye laser beam charge/firing intensity. */
  beam?: number;
}

export interface BossModel {
  group: Group;
  height: number;
  colors: string[];
  /** Recognizable brick sub-assemblies detached at 2/3 and 1/3 HP. */
  detachables: { node: Object3D; name: string }[];
  /** Top-to-bottom structural pieces used for layered collapse on death. */
  layers: Object3D[];
  update(t: number, pose: BossPose): void;
}

function bossMaterial() {
  const m = plastic.clone();
  m.emissive = new Color('#ff5a3c');
  m.emissiveIntensity = 0;
  return m;
}

export function buildBoss(def: BossDef): BossModel {
  const model = { trex, gorilla, dragon, crab, robot, squid, cyclops }[def.kind](!!def.crown);
  model.group.scale.setScalar(def.scale);
  model.height *= def.scale;
  return model;
}

function eyes(k: Kit, x: number, y: number, z: number, s: number) {
  for (const d of [-1, 1]) {
    k.brick(s, s, s * 0.4, '#ffffff', d * x, y, z, { pitch: 0 });
    k.brick(s * 0.45, s * 0.6, s * 0.2, '#141019', d * x * 0.9, y + s * 0.12, z + s * 0.28, { pitch: 0, bevel: 0.02 });
  }
}

function applyBossEmissive(mat: MeshPhysicalMaterial, t: number, hurt: number, stagger = 0) {
  if (stagger > 0.01) {
    mat.emissive.set('#ffd42e');
    mat.emissiveIntensity = 0.25 + 0.25 * Math.abs(Math.sin(t * 14));
  } else {
    mat.emissive.set('#ff5a3c');
    mat.emissiveIntensity = hurt * 0.16;
  }
}

function trex(crown: boolean): BossModel {
  const mat = bossMaterial();
  const group = new Group();
  const hips = new Group();
  hips.position.y = 2;
  group.add(hips);
  const Y = '#ffc814';
  const R = '#e6301f';
  const legs = [-1, 1].map((s) =>
    part(group, s * 1.05, 2.1, 0, (k) => {
      k.brick(0.9, 1.1, 1.3, Y, 0, -1, 0, { pitch: 0 });
      k.brick(0.7, 0.8, 0.8, R, 0, -1.75, -0.1, { pitch: 0 });
      k.brick(1, 0.4, 1.5, Y, 0, -2.1, 0.3, { pitch: 0.4 });
      for (const t of [-0.3, 0, 0.3]) k.brick(0.2, 0.24, 0.3, '#ffffff', t, -2.1, 1.12, { pitch: 0 });
    }, mat),
  );
  const torso = part(hips, 0, 0, 0, (k) => {
    k.brick(2.1, 0.8, 2.2, Y, 0, -0.5, -0.1);
    k.brick(2.4, 0.9, 2, Y, 0, 0.3, 0.1);
    k.brick(2.1, 0.8, 1.7, Y, 0, 1.2, 0.35);
    k.brick(1.5, 1.7, 0.3, '#fff0b8', 0, -0.2, 1.1, { pitch: 0 });
  }, mat);
  const dorsal = part(torso, 0, 0, 0, (k) => {
    for (let i = 0; i < 4; i++) k.brick(0.55, 0.72, 0.55, R, 0, 1.95 - i * 0.62, -0.7 - i * 0.28, { pitch: 0.45 });
  }, mat);
  const tail = part(hips, 0, 0, -1.1, (k) => {
    k.brick(1.5, 0.8, 1, Y, 0, -0.4, -0.4);
    k.brick(1.1, 0.6, 1, R, 0, -0.35, -1.3);
    k.brick(0.7, 0.45, 1, Y, 0, -0.3, -2.2);
  }, mat);
  const arms = [-1, 1].map((s) =>
    part(torso, s * 1.2, 1.3, 1, (k) => {
      k.brick(0.35, 0.35, 0.9, R, 0, -0.2, 0.35, { pitch: 0.35 });
      k.brick(0.42, 0.22, 0.25, '#ffffff', 0, -0.25, 0.85, { pitch: 0 });
    }, mat),
  );
  const head = part(torso, 0, 2, 0.7, (k) => {
    k.brick(1.3, 0.7, 1.1, Y, 0, -0.2, 0);
    k.brick(2.1, 0.9, 1.6, Y, 0, 0.4, 0.4);
    k.brick(1.8, 0.65, 1.3, Y, 0, 0.45, 1.6);
    k.brick(2.2, 0.28, 0.5, R, 0, 1.25, 0.8, { pitch: 0.45 });
    eyes(k, 0.72, 0.9, 1.22, 0.5);
    for (const s of [-0.45, 0.45]) k.brick(0.2, 0.14, 0.1, '#7a1408', s, 0.85, 2.25, { pitch: 0, bevel: 0.03 });
    for (let i = 0; i < 6; i++) k.cylinder(0.12, 0, 0.3, '#ffffff', { x: -0.7 + i * 0.28, y: 0.32, z: 2.12 }, 5);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.cylinder(0.12, 0, 0.3, '#ffffff', { x: s * 0.8, y: 0.32, z: 1.8 - i * 0.36 }, 5);
  }, mat);
  const crownPart = crown
    ? part(head, 0, 0, 0, (k) => {
        k.brick(1.7, 0.4, 1.4, GOLD, 0, 1.32, 0.1, { pitch: 0 });
        for (const x of [-0.65, 0, 0.65]) for (const z of [-0.45, 0.6]) k.brick(0.36, 0.5, 0.3, GOLD, x, 1.7, z, { pitch: 0.3 });
        k.brick(0.34, 0.3, 0.12, '#ff2e63', 0, 1.38, 0.84, { pitch: 0 });
      }, mat)
    : null;
  const jaw = part(head, 0, 0.3, 0.5, (k) => {
    k.brick(1.6, 0.35, 1.9, R, 0, -0.5, 0.75, { pitch: 0 });
    k.brick(1.2, 0.08, 1.4, '#ff8f8f', 0, -0.16, 0.75, { pitch: 0, bevel: 0.02 });
    for (let i = 0; i < 5; i++) k.cylinder(0, 0.11, 0.26, '#ffffff', { x: -0.6 + i * 0.3, y: -0.05, z: 1.6 }, 5);
  }, mat);
  const detachables = crownPart
    ? [{ node: dorsal, name: 'Dorsal Spikes' }, { node: crownPart, name: 'King Crown' }]
    : [{ node: dorsal, name: 'Dorsal Spikes' }, { node: tail, name: 'Rex Tail' }];
  return {
    group,
    height: crown ? 7.6 : 6.8,
    colors: [Y, R, '#fff0b8'],
    detachables,
    layers: [head, torso, tail, legs[0], legs[1]],
    update(t, { roar, hurt, stagger = 0 }) {
      applyBossEmissive(mat, t, hurt, stagger);
      const w = Math.sin(t * 2.6);
      legs[0].rotation.x = w * 0.22;
      legs[1].rotation.x = -w * 0.22;
      hips.position.y = 2 + Math.abs(w) * 0.16;
      hips.rotation.z = w * 0.05 + (stagger ? Math.sin(t * 14) * 0.14 : 0);
      if (tail.parent === hips) tail.rotation.y = Math.sin(t * 2.1) * 0.35;
      head.rotation.x = stagger ? 0.35 : -roar * 0.55 + Math.sin(t * 2.6) * 0.05 + hurt * 0.06;
      head.rotation.y = stagger ? Math.sin(t * 9) * 0.35 : Math.sin(t * 0.9) * 0.22 * (1 - roar);
      jaw.rotation.x = 0.12 + roar * 0.55 + Math.max(0, Math.sin(t * 5.2)) * 0.3;
      arms[0].rotation.x = arms[1].rotation.x = Math.sin(t * 6) * 0.3 - roar;
    },
  };
}

function gorilla(crown = false): BossModel {
  const mat = bossMaterial();
  const group = new Group();
  const P = '#6b35c4';
  const D = '#43208a';
  const S = '#c3ccd9';
  const legs = [-1, 1].map((s) =>
    part(group, s * 0.95, 0, -0.3, (k) => {
      k.brick(1.1, 1.3, 1.2, D, 0, 0.4, 0, { pitch: 0 });
      k.brick(1.25, 0.45, 1.6, P, 0, 0, 0.2);
    }, mat),
  );
  const torso = part(group, 0, 1.6, 0, (k) => {
    k.brick(2.6, 1, 1.8, P, 0, 0, 0);
    k.brick(3.5, 1.7, 2.1, P, 0, 0.95, 0.1);
    k.brick(2.4, 1.3, 0.3, S, 0, 1.15, 1.2, { pitch: 0 });
    k.brick(0.7, 0.7, 0.25, GOLD, 0, 1.45, 1.42, { pitch: 0 });
    for (const x of [-0.9, 0.9]) for (const y of [1.3, 2.05]) k.cylinder(0.11, 0.11, 0.12, '#8995a8', { x, y, z: 1.38, rx: Math.PI / 2 }, 10);
  }, mat);
  const crownPart = crown
    ? part(torso, 0, 0, 0, (k) => {
        k.brick(1.4, 0.35, 1.4, GOLD, 0, 2.55, 0, { pitch: 0.4 });
        for (const x of [-0.45, 0, 0.45]) k.brick(0.28, 0.55, 0.28, '#fff0a8', x, 2.9, 0, { pitch: 0.28 });
      }, mat)
    : null;
  const arms = [-1, 1].map((s) =>
    part(torso, s * 2.15, 2.3, 0.2, (k) => {
      k.brick(1.4, 0.85, 1.6, S, 0, -0.25, 0, { pitch: 0.46 });
      k.brick(1.05, 1.5, 1.1, P, s * 0.1, -1.6, 0, { pitch: 0 });
      k.brick(1.3, 1.1, 1.4, D, s * 0.1, -2.7, 0.2, { pitch: 0 });
      k.brick(1.45, 0.85, 1.6, '#ff8a1c', s * 0.1, -3.5, 0.3, { pitch: 0.48 });
    }, mat),
  );
  const head = part(torso, 0, 2.6, 0.5, (k) => {
    k.brick(1.7, 1.5, 1.4, P, 0, 0, 0);
    k.brick(1.3, 0.7, 0.5, '#b58cff', 0, 0.1, 0.85, { pitch: 0 });
    k.brick(1.6, 0.35, 0.45, D, 0, 1.02, 0.75, { pitch: 0.4 });
    eyes(k, 0.38, 0.72, 0.85, 0.38);
    k.brick(1.9, 0.4, 1.6, S, 0, 1.45, 0, { pitch: 0.45 });
    for (const s of [-0.38, 0.38]) k.cylinder(0, 0.13, 0.36, '#ffffff', { x: s, y: 0.32, z: 1.14 }, 5);
  }, mat);
  return {
    group,
    height: 6.4,
    colors: [P, S, '#ff8a1c'],
    detachables: [{ node: arms[0], name: 'Left Armor Arm' }, { node: crownPart ?? arms[1], name: crownPart ? 'Gorilla Crown' : 'Right Armor Arm' }],
    layers: [head, torso, legs[0], legs[1]],
    update(t, { roar, hurt, stagger = 0 }) {
      applyBossEmissive(mat, t, hurt, stagger);
      torso.position.y = 1.6 + Math.sin(t * 3) * 0.08;
      torso.rotation.z = Math.sin(t * 1.5) * 0.05 + (stagger ? Math.sin(t * 14) * 0.15 : 0);
      head.rotation.y = stagger ? Math.sin(t * 10) * 0.35 : Math.sin(t * 1.1) * 0.25;
      head.rotation.x = stagger ? 0.35 : -roar * 0.4;
      // Chest beating during a roar, a heavy knuckle sway otherwise.
      const beat = Math.sin(t * 22);
      arms.forEach((a, i) => {
        if (a.parent !== torso) return;
        const s = i ? 1 : -1;
        a.rotation.x = stagger ? 0.25 : roar * (-1.5 + beat * s * 0.4) + Math.sin(t * 2.2 + i * Math.PI) * 0.28 * (1 - roar);
        a.rotation.z = s * (0.1 + roar * 0.1);
      });
    },
  };
}

function dragon(crown = false): BossModel {
  const mat = bossMaterial();
  const group = new Group();
  const G = '#e0283c';
  const O = '#ff9a1f';
  const T = '#12a594';
  const body = part(group, 0, 1.8, 0, (k) => {
    k.brick(2.4, 1, 2.4, G, 0, -0.4, 0);
    k.brick(2.7, 1.1, 2.2, G, 0, 0.6, 0.1);
    k.brick(2, 0.8, 1.6, G, 0, 1.7, 0.4);
    k.brick(1.6, 2.4, 0.35, O, 0, -0.2, 1.25, { pitch: 0 });
    for (let i = 0; i < 3; i++) k.brick(1.62, 0.1, 0.1, '#c96a08', 0, 0.3 + i * 0.6, 1.42, { pitch: 0, bevel: 0.02 });
    for (let i = 0; i < 3; i++) k.brick(0.45, 0.6, 0.45, T, 0, 2.4 - i * 0.75, -0.55 - i * 0.35, { pitch: 0.45 });
    if (crown) {
      k.brick(1.5, 0.35, 1.2, GOLD, 0, 2.7, 0.2, { pitch: 0.4 });
      for (const x of [-0.5, 0, 0.5]) k.brick(0.28, 0.5, 0.28, '#fff0a8', x, 3.05, 0.2, { pitch: 0.28 });
    }
  }, mat);
  const legs = [-1, 1].map((s) =>
    part(group, s * 1.15, 0, 0.2, (k) => {
      k.brick(1, 1.4, 1.3, G, 0, 0.4, 0, { pitch: 0 });
      k.brick(1.15, 0.45, 1.7, O, 0, 0, 0.3);
      for (const t of [-0.35, 0, 0.35]) k.cylinder(0, 0.12, 0.4, '#ffffff', { x: t, y: 0.2, z: 1.25, rx: Math.PI / 2 }, 5);
    }, mat),
  );
  const wings = [-1, 1].map((s) => {
    const w = part(body, s * 1.1, 1.6, -0.5, (k) => {
      k.brick(2.6, 0.35, 0.5, G, s * 1.3, 0, 0, { pitch: 0.45 });
      for (let i = 0; i < 4; i++) k.brick(0.62, 0.14, 1.9 - i * 0.3, i % 2 ? T : '#19c4b0', s * (0.45 + i * 0.64), 0.02, 0.95 - i * 0.15, { pitch: 0.31 });
    }, mat);
    const tip = part(w, s * 2.6, 0.05, 0, (k) => {
      k.brick(1.7, 0.28, 0.42, G, s * 0.8, 0, 0, { pitch: 0.42 });
      for (let i = 0; i < 3; i++) k.brick(0.55, 0.12, 1.2 - i * 0.3, i % 2 ? '#19c4b0' : T, s * (0.35 + i * 0.56), 0.02, 0.6 - i * 0.15, { pitch: 0.28 });
    }, mat);
    return { w, tip, s };
  });
  const neck = part(body, 0, 2.3, 0.6, (k) => {
    k.brick(1.2, 0.7, 1.1, G, 0, 0, 0);
    k.brick(1.05, 0.7, 1, O, 0, 0.7, 0.15);
  }, mat);
  const head = part(neck, 0, 1.4, 0.3, (k) => {
    k.brick(1.8, 1, 1.5, G, 0, 0, 0.1);
    k.brick(1.4, 0.55, 1.1, G, 0, 0.1, 1.25);
    eyes(k, 0.56, 0.62, 0.88, 0.42);
    for (const s of [-1, 1]) {
      k.brick(0.36, 0.5, 0.4, O, s * 0.6, 1, -0.2, { pitch: 0 });
      k.cylinder(0, 0.2, 0.8, '#fff1cf', { x: s * 0.7, y: 1.8, z: -0.4, rx: -0.4, rz: -s * 0.25 }, 8);
      k.brick(0.18, 0.14, 0.1, '#5e0914', s * 0.36, 0.5, 1.82, { pitch: 0, bevel: 0.03 });
    }
    for (let i = 0; i < 5; i++) k.cylinder(0.11, 0, 0.28, '#ffffff', { x: -0.52 + i * 0.26, y: 0, z: 1.7 }, 5);
  }, mat);
  const jaw = part(head, 0, 0.05, 0.6, (k) => {
    k.brick(1.25, 0.28, 1.3, O, 0, -0.35, 0.55, { pitch: 0 });
  }, mat);
  const tail = part(body, 0, -0.2, -1.2, (k) => {
    k.brick(1.4, 0.7, 1, G, 0, -0.2, -0.4);
    k.brick(1, 0.55, 1, O, 0, -0.15, -1.3);
    k.brick(0.6, 0.4, 1, G, 0, -0.1, -2.2);
  }, mat);
  return {
    group,
    height: 7.2,
    colors: [G, O, T],
    detachables: [{ node: wings[0].w, name: 'Left Wing' }, { node: wings[1].w, name: 'Right Wing' }],
    layers: [head, neck, body, tail, legs[0], legs[1]],
    update(t, { roar, hurt, stagger = 0 }) {
      applyBossEmissive(mat, t, hurt, stagger);
      const f = Math.sin(t * (4 + roar * 6));
      body.position.y = 1.8 + Math.max(0, -f) * 0.35;
      body.rotation.z = stagger ? Math.sin(t * 14) * 0.14 : 0;
      for (const { w, tip, s } of wings) {
        if (w.parent !== body) continue;
        w.rotation.z = s * (0.35 + f * 0.4);
        w.rotation.x = 0.35;
        tip.rotation.z = s * (-0.15 + Math.sin(t * (4 + roar * 6) - 0.9) * 0.4);
      }
      neck.rotation.x = stagger ? 0.38 : Math.sin(t * 1.8) * 0.1 - roar * 0.3;
      head.rotation.x = 0.25 - roar * 0.15;
      head.rotation.y = stagger ? Math.sin(t * 10) * 0.4 : Math.sin(t * 1.2) * 0.3;
      jaw.rotation.x = 0.1 + roar * 0.6 + Math.max(0, Math.sin(t * 4)) * 0.2;
      tail.rotation.y = Math.sin(t * 1.9) * 0.4;
    },
  };
}

/** Kitchen boss: a crab wearing a skillet, snapping egg-whisk claws. */
function crab(crown = false): BossModel {
  const mat = bossMaterial();
  const group = new Group();
  const R = '#f0532d';
  const D = '#b8321a';
  const P = '#3b4250';
  const legs: { m: Mesh; s: number; i: number }[] = [];
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const m = part(group, s * 1.7, 1.5, 0.9 - i * 0.95, (k) => {
        k.brick(1.3, 0.42, 0.5, D, s * 0.55, 0, 0, { pitch: 0.42, rz: s * 0.35 });
        k.brick(0.42, 1.7, 0.42, R, s * 1.2, -1.5, 0, { pitch: 0 });
        k.brick(0.5, 0.25, 0.6, '#ffe2c0', s * 1.2, -1.5, 0.08, { pitch: 0 });
      }, mat);
      legs.push({ m, s, i });
    }
  const body = part(group, 0, 1.5, 0, (k) => {
    k.brick(3.6, 0.9, 2.7, D, 0, -0.35, 0, { pitch: 0 });
    k.brick(4.1, 1.2, 2.9, R, 0, 0.45, 0);
    k.brick(2.6, 0.6, 0.3, '#ffd9b0', 0, -0.2, 1.42, { pitch: 0 });
    for (const x of [-0.5, 0, 0.5]) k.cylinder(0.13, 0, 0.34, '#ffffff', { x, y: 0.28, z: 1.6 }, 5);
  }, mat);
  const skillet = part(body, 0, 0, 0, (k) => {
    // The skillet, with a fried egg inside it.
    k.cylinder(2.25, 1.95, 0.6, P, { y: 1.98, z: -0.15 }, 34);
    k.cylinder(1.98, 1.98, 0.06, '#1f242e', { y: 2.3, z: -0.15 }, 34);
    k.brick(0.5, 0.3, 2.2, '#8d5528', 0, 1.85, -3.2, { pitch: 0 });
    k.cylinder(1.35, 1.4, 0.14, '#fffaf0', { x: 0.15, y: 2.38, z: -0.1 }, 22);
    k.cylinder(0.5, 0.6, 0.3, '#ffc21a', { x: 0.25, y: 2.56, z: -0.05 }, 20);
    if (crown) for (let i = 0; i < 6; i++) k.brick(0.34, 0.7, 0.34, GOLD, Math.cos(i * 1.047) * 2.05, 2.2, Math.sin(i * 1.047) * 2.05 - 0.15, { pitch: 0.3 });
  }, mat);
  const stalks = [-1, 1].map((s) =>
    part(body, s * 0.75, 1.3, 1.3, (k) => {
      k.cylinder(0.16, 0.2, 1.1, R, { y: 0.55 }, 10);
      k.brick(0.72, 0.72, 0.5, '#ffffff', 0, 1, 0.05, { pitch: 0 });
      k.brick(0.32, 0.42, 0.14, '#141019', -s * 0.06, 1.1, 0.35, { pitch: 0, bevel: 0.02 });
      k.brick(0.82, 0.2, 0.6, D, 0, 1.68, 0.05, { pitch: 0.4, rz: -s * 0.25 });
    }, mat),
  );
  const claws = [-1, 1].map((s) => {
    const arm = part(body, s * 2.2, 0.6, 1, (k) => {
      k.brick(0.8, 0.7, 1.5, D, s * 0.3, -0.3, 0.5, { pitch: 0.4, ry: s * 0.4 });
      k.brick(1.6, 1.15, 1.3, R, s * 0.75, -0.35, 1.7);
      k.brick(0.55, 0.9, 1.25, R, s * 0.3, -0.25, 2.7, { pitch: 0.45 });
      for (let i = 0; i < 3; i++) k.brick(0.18, 0.2, 0.24, '#ffffff', s * 0.62, 0.05, 2.45 + i * 0.35, { pitch: 0 });
    }, mat);
    const pincer = part(arm, s * 1.2, 0.1, 2.2, (k) => k.brick(0.55, 0.9, 1.35, '#ff8a4a', 0, -0.35, 0.65, { pitch: 0.45 }), mat);
    return { arm, pincer, s };
  });
  return {
    group,
    height: crown ? 5.4 : 5,
    colors: [R, P, '#ffc21a', '#fffaf0'],
    detachables: [{ node: claws[0].arm, name: 'Left Claw' }, { node: claws[1].arm, name: 'Right Claw' }],
    layers: [skillet, stalks[0], stalks[1], body, ...legs.map((l) => l.m)],
    update(t, { roar, hurt, stagger = 0 }) {
      applyBossEmissive(mat, t, hurt, stagger);
      body.position.y = 1.5 + Math.abs(Math.sin(t * 5)) * 0.14;
      body.rotation.z = Math.sin(t * 2.5) * 0.05 + (stagger ? Math.sin(t * 15) * 0.18 : 0);
      for (const { m, s, i } of legs) m.rotation.z = s * Math.max(0, Math.sin(t * 9 + i * 2.1 + s)) * 0.32;
      stalks.forEach((m, i) => (m.rotation.x = stagger ? 0.45 + Math.sin(t * 14 + i) * 0.25 : Math.sin(t * 2 + i * 1.4) * 0.16 - roar * 0.35));
      for (const { arm, pincer, s } of claws) {
        if (arm.parent !== body) continue;
        arm.rotation.x = stagger ? 0.3 : -0.1 - roar * 0.9 + Math.sin(t * 2.2 + s) * 0.14;
        pincer.rotation.y = s * (0.25 + Math.max(0, Math.sin(t * (5 + roar * 14) + s)) * 0.45);
      }
    },
  };
}

/** Arcade boss: a tin robot with a slot machine for a chest. */
function robot(crown = false): BossModel {
  const mat = bossMaterial();
  const group = new Group();
  const B = '#2ba7b8';
  const W = '#eef3f8';
  const M = '#ff4fa0';
  const feet = [-1, 1].map((s) =>
    part(group, s * 1.05, 0, 0, (k) => {
      k.brick(1.3, 0.55, 2, '#3d4a7a', 0, 0, 0.15, { pitch: 0.44 });
      k.brick(0.75, 1.3, 0.8, W, 0, 0.5, 0, { pitch: 0 });
    }, mat),
  );
  const torso = part(group, 0, 1.7, 0, (k) => {
    k.brick(2.7, 0.5, 1.8, '#3d4a7a', 0, 0, 0, { pitch: 0 });
    k.brick(3.5, 2.5, 2.2, B, 0, 0.45, 0);
    k.brick(2.9, 1.3, 0.25, '#ffcf2e', 0, 1.2, 1.1, { pitch: 0 });
    k.brick(2.6, 1, 0.1, '#241a3a', 0, 1.35, 1.22, { pitch: 0, bevel: 0.02 });
    for (const x of [-1, 0, 1]) k.cylinder(0.17, 0.17, 0.12, M, { x: x * 0.9, y: 0.85, z: 1.14, rx: Math.PI / 2 }, 12);
    // Pull lever.
    k.cylinder(0.09, 0.09, 1.3, W, { x: 2, y: 2.9, z: 0.2, rz: -0.2 }, 8);
    k.add(new SphereGeometry(0.3, 14, 10), '#e8453c', { x: 2.14, y: 3.6, z: 0.2 });
  }, mat);
  const reels = [-1, 0, 1].map((x) =>
    part(torso, x * 0.82, 1.85, 1.05, (k) => {
      // Six faces of bright bricks, so a turning reel flickers between prizes.
      ['#ffffff', '#e8453c', '#ffffff', '#ffcf2e', '#ffffff', '#3cb962'].forEach((c, i) => {
        const a = (i * Math.PI) / 3;
        k.brick(0.68, 0.36, 0.14, c, 0, Math.sin(a) * 0.34 - 0.18, Math.cos(a) * 0.34, { pitch: 0, rx: -a, bevel: 0.03 });
      });
    }, mat),
  );
  const arms = [-1, 1].map((s) =>
    part(torso, s * 2.1, 2.3, 0.1, (k) => {
      k.brick(0.95, 0.85, 1.1, M, 0, -0.3, 0, { pitch: 0.45 });
      for (let i = 0; i < 4; i++) k.cylinder(0.3, 0.3, 0.26, i % 2 ? '#aeb9c9' : W, { y: -0.45 - i * 0.3 }, 14);
      k.brick(1, 0.75, 1.1, B, 0, -2.25, 0.1, { pitch: 0.45 });
      for (const d of [-0.32, 0.32]) k.brick(0.28, 0.6, 0.7, '#ffcf2e', d, -2.75, 0.3, { pitch: 0 });
    }, mat),
  );
  const head = part(torso, 0, 3.2, 0, (k) => {
    k.cylinder(0.45, 0.5, 0.3, '#aeb9c9', { y: 0 }, 16);
    k.brick(2.2, 1.3, 1.6, W, 0, 0.15, 0);
    k.brick(1.9, 0.6, 0.15, '#241a3a', 0, 0.65, 0.8, { pitch: 0, bevel: 0.03 });
    for (const x of [-0.45, 0.45]) k.cylinder(0.24, 0.24, 0.12, '#7dffce', { x, y: 0.95, z: 0.92, rx: Math.PI / 2 }, 16);
    for (let i = 0; i < 5; i++) k.brick(0.2, 0.22, 0.1, i % 2 ? M : '#ffcf2e', -0.5 + i * 0.25, 0.28, 0.82, { pitch: 0, bevel: 0.02 });
    for (const s of [-1, 1]) k.cylinder(0.3, 0.3, 0.3, M, { x: s * 1.2, y: 0.8, rz: Math.PI / 2 }, 16);
    if (crown) for (const x of [-0.75, -0.25, 0.25, 0.75]) k.brick(0.34, 0.55, 0.34, GOLD, x, 1.5, 0.1, { pitch: 0.3 });
    else k.cylinder(0.06, 0.06, 0.8, '#aeb9c9', { y: 1.9 }, 8);
  }, mat);
  return {
    group,
    height: crown ? 7 : 6.9,
    colors: [B, W, M, '#ffcf2e'],
    detachables: [{ node: arms[0], name: 'Left Cannon Arm' }, { node: arms[1], name: 'Right Cannon Arm' }],
    layers: [head, torso, feet[0], feet[1]],
    update(t, { roar, hurt, stagger = 0 }) {
      applyBossEmissive(mat, t, hurt, stagger);
      const w = Math.sin(t * 3.4);
      feet[0].position.y = Math.max(0, w) * 0.3;
      feet[1].position.y = Math.max(0, -w) * 0.3;
      torso.rotation.z = w * 0.04 + (stagger ? Math.sin(t * 15) * 0.14 : 0);
      torso.position.y = 1.7 + Math.abs(w) * 0.06;
      // The reels only race while it calls up monsters.
      reels.forEach((m, i) => (m.rotation.x = roar > 0.05 || stagger ? t * (17 + i * 5) : Math.round(t * 0.5 + i) * (Math.PI / 3)));
      head.rotation.y = stagger ? Math.sin(t * 11) * 0.45 : Math.sin(t * 1.3) * 0.35 * (1 - roar);
      head.position.y = 3.2 + roar * 0.3;
      if (arms[0].parent === torso) arms[0].rotation.x = w * 0.35 - roar * 1.9;
      if (arms[1].parent === torso) arms[1].rotation.x = -w * 0.35 - roar * 1.9;
    },
  };
}

/** Moon boss: a space squid in a bubble helmet. */
function squid(crown = false): BossModel {
  const mat = bossMaterial();
  const group = new Group();
  const C = '#ff5f9e';
  const D = '#c22f78';
  const T = '#ffd0e2';
  const leftCluster = new Group();
  const rightCluster = new Group();
  group.add(leftCluster, rightCluster);
  const tentacles = Array.from({ length: 8 }, (_, i) => {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const root = new Group();
    root.position.set(Math.sin(a) * 1.3, 1.5, Math.cos(a) * 1.1);
    root.rotation.y = a;
    // Indices 5, 6 sit on the visible left flank; indices 1, 2 sit on the visible right flank.
    const host = i === 5 || i === 6 ? leftCluster : i === 1 || i === 2 ? rightCluster : group;
    host.add(root);
    const upper = part(root, 0, 0, 0, (k) => {
      k.brick(0.8, 0.6, 1.3, i % 2 ? C : D, 0, -0.35, 0.5, { pitch: 0.4, rx: 0.5 });
    }, mat);
    const lower = part(upper, 0, -0.7, 1.1, (k) => {
      k.brick(0.62, 0.5, 1.3, i % 2 ? D : C, 0, -0.45, 0.45, { pitch: 0.4, rx: 0.1 });
      k.brick(0.45, 0.36, 0.7, T, 0, -0.4, 1.35, { pitch: 0.4, rx: -0.5 });
    }, mat);
    return { root, host, upper, lower, i };
  });
  const head = part(group, 0, 1.9, 0, (k) => {
    k.brick(2.5, 0.8, 2.2, D, 0, -0.4, 0);
    k.brick(3, 1.7, 2.6, C, 0, 0.35, 0);
    k.brick(2.4, 1.1, 2.1, C, 0, 2, -0.05);
    k.brick(1.5, 0.7, 1.4, D, 0, 3.05, -0.1);
    eyes(k, 0.72, 0.85, 1.35, 0.85);
    k.brick(0.8, 0.28, 0.14, '#5e0f38', 0, 0.45, 1.34, { pitch: 0, bevel: 0.03 });
    for (const [x, y] of [[-1.1, 2.4], [0.9, 2.7], [0.3, 2.2]]) k.cylinder(0.22, 0.22, 0.1, T, { x, y, z: 1.02, rx: Math.PI / 2 }, 14);
    // Collar of the helmet.
    k.add(new TorusGeometry(2.05, 0.24, 10, 40), '#e6ecf5', { y: 0.15, rx: Math.PI / 2 });
    for (const s of [-1, 1]) k.cylinder(0.34, 0.34, 0.5, '#ffcf2e', { x: s * 2.1, y: 0.2, rz: Math.PI / 2 }, 16);
    if (crown) {
      k.cylinder(0.95, 0.95, 0.35, GOLD, { y: 3.95, z: -0.1 }, 20);
      for (let i = 0; i < 6; i++) k.brick(0.3, 0.55, 0.3, GOLD, Math.cos(i * 1.047) * 0.78, 4.05, Math.sin(i * 1.047) * 0.78 - 0.1, { pitch: 0.28 });
    }
  }, mat);
  const glass = new Mesh(new SphereGeometry(2.35, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.56), new MeshPhysicalMaterial({ color: '#d8f4ff', transparent: true, opacity: 0.16, roughness: 0.05, clearcoat: 1, depthWrite: false }));
  glass.position.y = 0.75;
  glass.scale.y = 1.25;
  head.add(glass);
  return {
    group,
    height: crown ? 6.9 : 6.2,
    colors: [C, D, T, '#e6ecf5'],
    detachables: [{ node: leftCluster, name: 'Left Tentacles' }, { node: rightCluster, name: 'Right Tentacles' }],
    layers: [head, ...tentacles.filter((x) => x.host === group).map((x) => x.root)],
    update(t, { roar, hurt, stagger = 0 }) {
      applyBossEmissive(mat, t, hurt, stagger);
      // It floats, so the whole toy bobs rather than steps.
      head.position.y = 1.9 + Math.sin(t * 1.9) * 0.28 + roar * 0.4;
      head.rotation.z = Math.sin(t * 1.3) * 0.07 + (stagger ? Math.sin(t * 14) * 0.16 : 0);
      head.rotation.x = stagger ? 0.3 : -roar * 0.25;
      for (const { host, upper, lower, i } of tentacles) {
        if (host !== group && host.parent !== group) continue;
        upper.rotation.x = Math.sin(t * 2.6 + i * 0.9) * 0.24 - roar * 0.9;
        lower.rotation.x = Math.sin(t * 2.6 + i * 0.9 - 0.9) * 0.4 - roar * 0.5;
        upper.rotation.y = Math.sin(t * 1.7 + i) * 0.16;
      }
    },
  };
}

/** Sky Island Boss: faceted crystal Diamond Cyclops with detachable matte-black bat wings, big central eye, and Normal/Frenzy/Decay color shifts. */
function cyclops(crown = false): BossModel {
  const crystalMat = bossMaterial();
  const detailMat = bossMaterial();
  const eyeGlowMat = new MeshPhysicalMaterial({
    color: '#66f2ff',
    emissive: new Color('#38e8ff'),
    emissiveIntensity: 0.7,
    roughness: 0.12,
    clearcoat: 1,
  });
  const group = new Group();
  const body = new Group();
  body.position.y = 2.6;
  group.add(body);

  // Neutral-shaded crystal facets so crystalMat.color cleanly shifts between icy-blue (normal), crimson-red (frenzy), and ash-grey (decay).
  const HI = '#ffffff';
  const MID = '#dce8f2';
  const SH = '#a5bacd';
  const DP = '#7890a8';

  const topCap = part(body, 0, 1.55, 0, (k) => {
    k.brick(2.5, 0.75, 2.2, MID, 0, 0, 0, { pitch: 0.45 });
    k.brick(1.75, 0.7, 1.6, HI, 0, 0.72, 0, { pitch: 0.42 });
    k.brick(1.05, 0.55, 1.0, MID, 0, 1.38, 0, { pitch: 0.35 });
  }, crystalMat);

  const midBand = part(body, 0, 0, 0, (k) => {
    k.brick(3.45, 0.9, 2.7, HI, 0, 0.7, 0, { pitch: 0.45 });
    k.brick(3.85, 0.85, 2.95, MID, 0, -0.05, 0, { pitch: 0.45 });
    k.brick(3.25, 0.75, 2.55, SH, 0, -0.78, 0, { pitch: 0.45 });
  }, crystalMat);

  const lowTip = part(body, 0, -1.45, 0, (k) => {
    k.brick(2.3, 0.68, 1.95, SH, 0, 0, 0, { pitch: 0.4 });
    k.brick(1.45, 0.62, 1.35, DP, 0, -0.62, 0, { pitch: 0.35 });
    k.brick(0.75, 0.48, 0.75, DP, 0, -1.12, 0, { pitch: 0 });
  }, crystalMat);

  // Big iconic central white eye + dark pupil + glowing crystal iris core + optional golden crown.
  const face = part(body, 0, 0.15, 1.48, (k) => {
    k.cylinder(1.12, 1.12, 0.34, '#ffffff', { x: 0, y: 0, z: 0.08, rx: Math.PI / 2 }, 24);
    k.brick(0.72, 0.72, 0.24, '#14141c', 0, -0.02, 0.24, { pitch: 0, bevel: 0.05 });
    k.brick(0.2, 0.2, 0.1, '#ffffff', 0.18, 0.18, 0.34, { pitch: 0, bevel: 0.01 });
  }, detailMat);

  const irisGlow = new Mesh(new SphereGeometry(0.26, 16, 12), eyeGlowMat);
  irisGlow.position.set(0, -0.02, 0.32);
  face.add(irisGlow);

  const crownPart = crown
    ? part(topCap, 0, 1.92, 0, (k) => {
        k.cylinder(0.86, 0.78, 0.36, GOLD, { y: 0.12 }, 20);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          k.brick(0.26, 0.56, 0.26, GOLD, Math.cos(a) * 0.68, 0.34, Math.sin(a) * 0.68, { pitch: 0.25 });
        }
      }, detailMat)
    : null;

  // Detachable matte-black brick bat wings on grey hinge joints.
  const makeWing = (side: -1 | 1) => {
    const hinge = new Group();
    hinge.position.set(side * 1.92, 0.45, -0.05);
    body.add(hinge);
    part(hinge, 0, 0, 0, (k) => {
      // Grey hinge pin
      k.brick(0.42, 0.38, 0.38, '#7d8694', side * 0.12, 0, 0, { pitch: 0 });
      // Stepped matte-black bat wing membrane
      k.brick(1.05, 0.95, 0.28, '#23262e', side * 0.72, 0.18, 0, { pitch: 0.35, rz: side * 0.18 });
      k.brick(1.15, 0.85, 0.26, '#1b1d24', side * 1.48, 0.32, 0, { pitch: 0.35, rz: side * -0.16 });
      k.brick(0.68, 0.72, 0.24, '#23262e', side * 2.1, -0.05, 0, { pitch: 0.35, rz: side * -0.45 });
      // Pointed lower wing scallops
      k.brick(0.32, 0.42, 0.22, '#14161c', side * 0.9, -0.45, 0, { pitch: 0, rz: side * 0.2 });
      k.brick(0.32, 0.42, 0.22, '#14161c', side * 1.5, -0.34, 0, { pitch: 0, rz: side * -0.15 });
    }, detailMat);
    return hinge;
  };
  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);

  return {
    group,
    height: crown ? 6.5 : 5.7,
    colors: ['#54cdfa', '#2f88e8', '#ffffff', '#23262e'],
    detachables: [
      { node: leftWing, name: 'Left Bat Wing' },
      { node: rightWing, name: 'Right Bat Wing' },
    ],
    layers: [crownPart ?? topCap, topCap, midBand, lowTip].filter((v, idx, a) => a.indexOf(v) === idx),
    update(t, { roar, hurt, stagger = 0, mode = 'normal', beam = 0 }) {
      // Shift faceted crystal colors cleanly for Normal (icy blue), Frenzy (blazing crimson), and Decay (cracked ash-grey).
      if (mode === 'frenzy') {
        crystalMat.color.set('#ff2a2a');
        crystalMat.roughness = 0.14;
        crystalMat.emissive.set('#ff1a1a');
        crystalMat.emissiveIntensity = 0.42 + 0.28 * Math.abs(Math.sin(t * 18)) + beam * 0.35;
        eyeGlowMat.color.set('#ff5252');
        eyeGlowMat.emissive.set('#ff1f1f');
        eyeGlowMat.emissiveIntensity = 1.1 + beam * 0.9;
      } else if (mode === 'decay') {
        crystalMat.color.set('#808894');
        crystalMat.roughness = 0.85;
        crystalMat.emissive.set('#3a3e46');
        crystalMat.emissiveIntensity = hurt * 0.12;
        eyeGlowMat.color.set('#555b66');
        eyeGlowMat.emissive.set('#2a2e35');
        eyeGlowMat.emissiveIntensity = 0.15;
      } else {
        crystalMat.color.set('#5fd3ff');
        crystalMat.roughness = 0.18;
        if (stagger > 0.01) {
          crystalMat.emissive.set('#ffd42e');
          crystalMat.emissiveIntensity = 0.26 + 0.24 * Math.abs(Math.sin(t * 14));
        } else {
          crystalMat.emissive.set('#1cb8ff');
          crystalMat.emissiveIntensity = 0.14 + hurt * 0.2 + beam * 0.38;
        }
        eyeGlowMat.color.set('#8bf6ff');
        eyeGlowMat.emissive.set('#38e8ff');
        eyeGlowMat.emissiveIntensity = 0.6 + beam * 1.2;
      }
      applyBossEmissive(detailMat, t, hurt, stagger);
      irisGlow.scale.setScalar(1 + beam * 0.55);

      const speed = mode === 'frenzy' ? 5.2 : mode === 'decay' ? 1.1 : 2.3;
      const hoverAmp = mode === 'decay' ? 0.12 : 0.32;
      const sink = mode === 'decay' ? -0.55 : 0;
      const jitter = mode === 'frenzy' ? Math.sin(t * 42) * 0.08 : mode === 'decay' ? Math.sin(t * 24) * 0.05 : 0;
      body.position.set(jitter, 2.6 + sink + Math.sin(t * speed) * hoverAmp + roar * 0.35, 0);
      body.rotation.z = mode === 'decay' ? 0.12 * Math.sin(t * 2.1) : Math.sin(t * 1.4) * 0.07 + (stagger ? Math.sin(t * 14) * 0.18 : 0);
      body.rotation.x = stagger ? 0.28 : mode === 'decay' ? 0.18 : -roar * 0.22;

      const flapSpeed = mode === 'frenzy' ? 14 : mode === 'decay' ? 2.2 : 6.4;
      const flapAmp = mode === 'frenzy' ? 0.42 : mode === 'decay' ? 0.08 : 0.26;
      const droop = mode === 'decay' ? -0.35 : 0;
      if (leftWing.parent === body) {
        leftWing.rotation.z = droop + Math.sin(t * flapSpeed) * flapAmp + roar * 0.28;
        leftWing.rotation.y = Math.cos(t * flapSpeed) * 0.14;
      }
      if (rightWing.parent === body) {
        rightWing.rotation.z = -droop - Math.sin(t * flapSpeed) * flapAmp - roar * 0.28;
        rightWing.rotation.y = -Math.cos(t * flapSpeed) * 0.14;
      }
    },
  };
}

/** Red bar and number that float over a boss in the 3D scene, so they stay in clean recordings. */
export class HpBar {
  readonly sprite: Sprite;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: CanvasTexture;
  private shown = -1;

  constructor(private readonly max: number, width: number) {
    const [c, ctx] = canvas(512, 144);
    this.ctx = ctx;
    this.tex = texture(c);
    this.sprite = new Sprite(new SpriteMaterial({ map: this.tex, depthTest: false, transparent: true, toneMapped: false }));
    this.sprite.scale.set(width, (width * 144) / 512, 1);
    this.sprite.renderOrder = 20;
    this.set(max);
  }

  set(hp: number) {
    const v = Math.ceil(hp);
    if (v === this.shown) return;
    this.shown = v;
    paintHpBar(this.ctx, v, this.max);
    this.tex.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- allies

export interface GiantModel {
  group: Group;
  update(t: number): void;
}

/** Marches towards -z. The champion is solid gold; the golem is cyan and stone with gold trim. */
export function buildGiant(kind: 'champion' | 'golem'): GiantModel {
  const group = new Group();
  const gold = kind === 'champion';
  const mat = gold ? metal : plastic;
  const A = gold ? GOLD : '#22b4f2';
  const B = gold ? '#ffd968' : '#e9f2f8';
  const C = gold ? '#e08a06' : GOLD;
  const legs = [-1, 1].map((s) =>
    part(group, s * 0.42, 1, 0, (k) => {
      k.brick(0.6, 0.75, 0.7, C, 0, -0.8, 0, { pitch: 0 });
      k.brick(0.7, 0.28, 0.95, A, 0, -1, -0.1, { pitch: 0.35 });
    }, mat),
  );
  const torso = part(group, 0, 1, 0, (k) => {
    k.brick(1.4, 0.5, 0.9, B, 0, 0, 0);
    k.brick(1.85, 0.95, 1.1, A, 0, 0.5, 0, { pitch: 0.46 });
    k.brick(0.9, 0.7, 0.3, C, 0, 0.6, 0.65, { pitch: 0.3 });
    k.brick(0.8, 0.5, 0.2, B, 0, 0.7, -0.6, { pitch: 0 });
  }, mat);
  const arms = [-1, 1].map((s) =>
    part(torso, s * 1.2, 1.2, 0, (k) => {
      k.brick(0.75, 0.55, 0.85, B, 0, -0.15, 0, { pitch: 0.37 });
      k.brick(0.5, 0.8, 0.55, A, 0, -0.9, 0, { pitch: 0 });
      k.brick(0.72, 0.6, 0.8, C, 0, -1.4, -0.05, { pitch: 0.36 });
    }, mat),
  );
  const head = part(torso, 0, 1.45, 0, (k) => {
    k.brick(0.95, 0.7, 0.85, B, 0, 0, 0, { pitch: 0 });
    k.brick(1.05, 0.24, 0.95, A, 0, 0.62, 0, { pitch: 0.34 });
    if (gold) for (const x of [-0.36, 0, 0.36]) k.brick(0.22, 0.4, 0.22, '#fff0a8', x, 0.86, 0, { pitch: 0.22 });
    for (const s of [-0.22, 0.22]) k.brick(0.18, 0.2, 0.06, '#12233a', s, 0.28, -0.44, { pitch: 0, bevel: 0.02 });
  }, mat);
  return {
    group,
    update(t) {
      const w = Math.sin(t * 8);
      legs[0].rotation.x = w * 0.6;
      legs[1].rotation.x = -w * 0.6;
      arms[0].rotation.x = -w * 0.9 + 0.3;
      arms[1].rotation.x = w * 0.9 + 0.3;
      torso.position.y = 1 + Math.abs(w) * 0.12;
      head.rotation.y = Math.sin(t * 2) * 0.15;
    },
  };
}

/** Golden brick biplane, nose towards -z. */
export function buildJet() {
  const group = new Group();
  part(group, 0, 0, 0, (k) => {
    k.brick(0.8, 0.7, 2.6, GOLD, 0, -0.35, 0.1, { pitch: 0.4 });
    k.cylinder(0.12, 0.42, 0.9, '#ffe08a', { z: -1.6, rx: -Math.PI / 2 }, 14);
    k.brick(4.4, 0.18, 1, '#ffcf3e', 0, -0.28, -0.1, { pitch: 0.44 });
    k.brick(3.7, 0.18, 0.8, GOLD, 0, 0.72, -0.2, { pitch: 0.42 });
    for (const s of [-1, 1]) {
      k.brick(0.14, 0.9, 0.3, '#e08a06', s * 1.25, -0.15, -0.15, { pitch: 0 });
      k.cylinder(0.24, 0.3, 1, '#ff5a2a', { x: s * 0.62, y: -0.2, z: 1.1, rx: Math.PI / 2 }, 12);
      k.brick(1, 0.14, 0.6, GOLD, s * 0.7, 0.1, 1.35, { pitch: 0.3 });
    }
    k.brick(0.16, 0.95, 0.7, '#e8453c', 0, 0.3, 1.3, { pitch: 0 });
    k.brick(0.5, 0.35, 0.7, '#54cdfa', 0, 0.32, -0.3, { pitch: 0 });
  }, metal);
  return group;
}

/** Studded bowling marble that rolls along the lane. */
export function buildMarble() {
  const group = new Group();
  part(group, 0, 0, 0, (k) => {
    k.add(new SphereGeometry(0.95, 22, 16), '#2f7df6', { y: 0.95 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const elev = i % 2 ? 0.45 : -0.2;
      k.cylinder(0.2, 0.2, 0.16, i % 2 ? '#ffcf2e' : '#54cdfa', { x: Math.cos(a) * 0.7, y: 0.95 + elev, z: Math.sin(a) * 0.7 }, 12);
    }
    k.cylinder(0.26, 0.26, 0.18, '#e8453c', { y: 1.82 }, 12);
  }, metal);
  return group;
}

/** Chunky toy-brick UFO with a glowing tractor dish. */
export function buildUfo() {
  const group = new Group();
  part(group, 0, 0, 0, (k) => {
    k.cylinder(1.55, 1.9, 0.55, '#c9f1ff', { y: 0.35 }, 20);
    k.cylinder(1.15, 1.35, 0.45, '#54cdfa', { y: 0.75 }, 18);
    k.brick(1.4, 0.55, 1.4, '#ffcf2e', 0, 1.15, 0, { pitch: 0.4 });
    k.cylinder(0.7, 0.55, 0.7, '#7CFC9A', { y: 1.7 }, 16);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.brick(0.35, 0.22, 0.35, i % 2 ? '#e8453c' : '#ffffff', Math.cos(a) * 1.35, 0.42, Math.sin(a) * 1.35, { pitch: 0.35 });
    }
  }, metal);
  const beam = new Mesh(
    new LatheGeometry(
      [new Vector2(0.05, 0), new Vector2(0.55, -1.2), new Vector2(1.35, -3.4), new Vector2(0.01, -3.45)],
      18,
    ),
    new MeshBasicMaterial({ color: '#7CFC9A', transparent: true, opacity: 0.35, depthWrite: false }),
  );
  beam.name = 'beam';
  beam.position.y = 0.1;
  group.add(beam);
  return group;
}

/** Glow night-light beacon — a brick lantern with a soft bulb. */
export function buildBeacon() {
  const group = new Group();
  part(group, 0, 0, 0, (k) => {
    k.brick(1.2, 0.35, 1.2, '#3a2a55', 0, 0, 0, { pitch: 0.35 });
    k.brick(0.85, 1.1, 0.85, '#6b4f9a', 0, 0.7, 0, { pitch: 0.4 });
    for (const s of [-1, 1]) k.brick(0.12, 1.0, 0.12, '#ffcf2e', s * 0.55, 0.75, 0.55, { pitch: 0 });
    k.cylinder(0.55, 0.45, 0.7, '#ffe08a', { y: 1.75 }, 18);
    k.cylinder(0.62, 0.62, 0.14, '#ffffff', { y: 2.15 }, 18);
    k.brick(1.05, 0.18, 1.05, '#2a1c40', 0, 2.35, 0, { pitch: 0.35 });
  }, metal);
  return group;
}

function rewardModel(kind: Reward): Object3D {
  const g = new Group();
  if (kind === 'jet') {
    const j = buildJet();
    j.scale.setScalar(0.62);
    g.add(j);
  } else if (kind === 'golem') {
    const m = buildGiant('golem').group;
    m.scale.setScalar(0.68);
    m.position.y = -0.6;
    g.add(m);
  } else if (kind === 'mend') {
    // White/red patch bricks — a clear "repair the barricade" toy.
    part(g, 0, 0, 0, (k) => {
      k.brick(1.4, 0.35, 0.9, '#ffffff', 0, -0.35, 0, { pitch: 0.4 });
      k.brick(0.7, 0.35, 0.7, '#f23a36', -0.35, 0.05, 0, { pitch: 0.4 });
      k.brick(0.7, 0.35, 0.7, '#ffffff', 0.35, 0.05, 0, { pitch: 0.4 });
      k.brick(0.55, 0.2, 0.2, '#f23a36', 0, 0.45, 0.1, { pitch: 0 });
      k.brick(0.2, 0.55, 0.2, '#f23a36', 0, 0.45, 0.1, { pitch: 0 });
    });
  } else if (kind === 'drum') {
    // Wind-up toy drum with a crank key.
    part(g, 0, 0, 0, (k) => {
      k.cylinder(0.7, 0.7, 0.85, '#e8453c', { y: 0.1 }, 20);
      k.cylinder(0.72, 0.72, 0.12, '#ffcf2e', { y: 0.55 }, 20);
      k.cylinder(0.72, 0.72, 0.12, '#ffcf2e', { y: -0.35 }, 20);
      k.brick(0.18, 0.7, 0.18, '#2f7df6', 0.78, 0.1, 0, { pitch: 0 });
      k.brick(0.55, 0.12, 0.35, '#2f7df6', 1.05, 0.35, 0, { pitch: 0.3 });
      for (const a of [-0.45, 0, 0.45]) k.brick(0.12, 0.55, 0.08, '#ffffff', a, 0.1, 0.62, { pitch: 0 });
    }, metal);
  } else if (kind === 'spring') {
    // Coil spring launching a golden super stud.
    part(g, 0, 0, 0, (k) => {
      k.brick(1.1, 0.28, 1.1, '#3cb962', 0, -0.55, 0, { pitch: 0.35 });
      for (let i = 0; i < 4; i++) k.cylinder(0.42 - i * 0.02, 0.42 - i * 0.02, 0.14, i % 2 ? '#ffcf2e' : '#ffffff', { y: -0.2 + i * 0.22 }, 16);
      k.cylinder(0.32, 0.32, 0.55, GOLD, { y: 0.85 }, 16);
      k.cylinder(0.38, 0.38, 0.14, '#ffe08a', { y: 1.15 }, 16);
    }, metal);
  } else if (kind === 'marble') {
    const m = buildMarble();
    m.scale.setScalar(0.72);
    m.position.y = -0.35;
    g.add(m);
  } else if (kind === 'beacon') {
    const m = buildBeacon();
    m.scale.setScalar(0.72);
    m.position.y = -0.55;
    g.add(m);
  } else {
    const n = kind === 'twin' ? 2 : 3;
    part(g, 0, 0, 0, (k) => {
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.62;
        const y = n === 3 && i === 1 ? 0.45 : 0;
        k.cylinder(0.27, 0.34, 1.9, '#ffc64a', { x, y, rx: -1.1 }, 18);
        k.cylinder(0.33, 0.33, 0.2, '#ffe08a', { x, y: y + 0.38, z: -0.75, rx: -1.1 }, 18);
        k.cylinder(0.19, 0.19, 0.04, '#5a3205', { x, y: y + 0.45, z: -0.88, rx: -1.1 }, 14);
      }
      k.brick(1.5, 0.34, 0.9, '#e08a06', 0, -0.62, 0.15, { pitch: 0.3 });
    }, metal);
  }
  return g;
}

// ---------------------------------------------------------------- lane pieces

export class CrateModel {
  readonly group = new Group();
  readonly reward: Object3D;
  private readonly box: Mesh;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: CanvasTexture;
  private punch = 0;
  private painted = -1;

  constructor(private hp: number, kind: Reward, width = 2.1) {
    const [c, ctx] = canvas(256, 256);
    this.ctx = ctx;
    this.tex = texture(c);
    const mat = new MeshStandardMaterial({ map: this.tex, roughness: 0.6 });
    this.box = new Mesh(undefined, mat);
    // Six faces that all show the stamped number the right way up from the player's side.
    const k = new Kit();
    const uv = [0, 0, 1, 1] as const;
    const h = 1.75;
    const d = 1.6;
    k.add(new PlaneGeometry(width, h), '#fff', { y: h / 2, z: d / 2, uv });
    k.add(new PlaneGeometry(width, d), '#fff', { y: h, rx: -Math.PI / 2, uv });
    for (const s of [-1, 1]) k.add(new PlaneGeometry(d, h), '#fff', { x: (s * width) / 2, y: h / 2, ry: (s * Math.PI) / 2, uv });
    this.box.geometry = k.build();
    this.box.castShadow = this.box.receiveShadow = true;
    this.reward = rewardModel(kind);
    this.group.add(this.box, this.reward);
    this.paint();
  }

  hit(hp: number) {
    this.hp = hp;
    this.punch = 1;
  }

  private paint() {
    this.painted = this.hp;
    paintCrate(this.ctx, Math.max(0, this.hp), this.punch);
    this.tex.needsUpdate = true;
  }

  update(dt: number, t: number) {
    if (this.painted !== this.hp) this.paint();
    this.punch *= Math.exp(-dt * 10);
    this.box.scale.set(1 + this.punch * 0.1, 1 - this.punch * 0.12, 1 + this.punch * 0.1);
    this.reward.position.set(0, 3.7 + Math.sin(t * 2.4) * 0.16, -0.5);
    this.reward.rotation.y = t * 1.5;
  }
}

/** High-multiplier buff gates are vivid purple; red is reserved strictly for hazard gates. */
const GATE_COLORS = {
  yellow: { frame: ['#ffc91f', '#ff9d14'], film: '#ff9a00' },
  purple: { frame: ['#a855f7', '#ffcf2e'], film: '#8b5cf6' },
  red: { frame: ['#a855f7', '#ffcf2e'], film: '#8b5cf6' },
  blue: { frame: ['#2f7df6', '#ffd42e'], film: '#0a6df0' },
  hazard: { frame: ['#f0141e', '#1a1a1a'], film: '#c41018' },
};
const labels = new Map<string, CanvasTexture>();

/** Number textures, drawn once each and kept between levels. */
export function label(text: string) {
  let t = labels.get(text);
  if (!t) labels.set(text, (t = labelTexture(text)));
  return t;
}

function gateGlyph(op: GateDef['op'], v: number) {
  if (op === 'mul') return '×' + v;
  if (op === 'add') return '+' + v;
  if (op === 'sub') return '−' + v;
  return '÷' + v;
}

export class GateModel {
  readonly group = new Group();
  private readonly film: ShaderMaterial;
  private readonly text: MeshBasicMaterial;
  private readonly sign: Mesh;
  private readonly baseFilm: Color;
  private readonly baseHazard: number;
  private pulse = 0;
  private glow = 0;
  private dynamicMode: 'normal' | 'warn' | 'flipped' | 'disabled' = 'normal';

  constructor(private readonly def: GateDef) {
    const { frame, film } = GATE_COLORS[def.color];
    const hazard = def.color === 'hazard' || def.op === 'sub' || def.op === 'div';
    this.baseFilm = new Color(film);
    this.baseHazard = hazard ? 1 : 0;
    const w = def.w;
    const h = 2.5;
    // Leaning back towards the camera keeps the number readable from above.
    const lean = new Group();
    lean.rotation.x = -0.42;
    this.group.add(lean);
    part(lean, 0, 0, 0, (k) => {
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.brick(0.42, h / 4, 0.5, frame[i % 2], (s * w) / 2, (i * h) / 4, 0, { pitch: 0 });
      const n = Math.max(3, Math.round((w + 0.42) / 0.85));
      for (let i = 0; i < n; i++) {
        const stripe = hazard && i % 2 === 0 ? '#ffcf2e' : frame[i % 2];
        k.brick((w + 0.42) / n, 0.42, 0.56, stripe, -(w + 0.42) / 2 + ((i + 0.5) * (w + 0.42)) / n, h, 0, { pitch: 0.42 });
      }
      if (hazard) {
        for (const s of [-1, 1]) k.brick(0.28, 0.28, 0.28, '#ffcf2e', (s * w) / 2, h + 0.35, 0.1, { pitch: 0.35 });
      }
    });
    this.film = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { uColor: { value: new Color(film) }, uTime: time, uPulse: { value: 0 }, uHazard: { value: hazard ? 1 : 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vUv; uniform vec3 uColor; uniform float uTime, uPulse, uHazard;
        void main() {
          vec2 e = min(vUv, 1.0 - vUv);
          float rim = exp(-min(e.x * 3.0, e.y) * 14.0);
          float band = smoothstep(0.35, 0.5, abs(fract((vUv.x + vUv.y * 0.6) * 1.6 - uTime * 0.45) - 0.5));
          float warn = uHazard * smoothstep(0.42, 0.5, abs(fract((vUv.x * 4.0 - vUv.y * 2.0) - uTime * 0.7) - 0.5));
          vec3 c = mix(uColor * (0.85 + band * 0.25), vec3(1.0, 0.82, 0.12), warn * 0.55) + rim * 0.3 + uPulse * 0.1;
          gl_FragColor = vec4(c, clamp(0.72 + rim * 0.2 + uPulse * 0.1 + warn * 0.08 + uHazard * 0.25, 0.0, 0.97));
          #include <colorspace_fragment>
        }`,
    });
    const film3 = new Mesh(new PlaneGeometry(w - 0.4, h), this.film);
    film3.position.y = h / 2;
    // A hazard slides across other gates: it is drawn after them and nearly solid, or the two numbers run together.
    film3.renderOrder = hazard ? 7 : 5;
    this.text = new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    this.sign = new Mesh(new PlaneGeometry(4.4, 2.2), this.text);
    this.sign.position.set(0, h * 0.52, 0.12);
    this.sign.renderOrder = hazard ? 8 : 6;
    lean.add(film3, this.sign);
    this.setValue(def.value);
  }

  setValue(v: number, op: GateDef['op'] = this.def.op) {
    this.text.map = label(gateGlyph(op, v));
    this.text.needsUpdate = true;
    this.pulse = 1;
  }

  /** Dynamic L5-L8 gate visual state: warn (0.8s flash), flipped (red hazard), disabled (EMP lockout). */
  setDynamicState(mode: 'normal' | 'warn' | 'flipped' | 'disabled', op?: GateDef['op'], value?: number) {
    if (this.dynamicMode === mode && op === undefined && value === undefined) return;
    this.dynamicMode = mode;
    if (mode === 'disabled') {
      this.film.uniforms.uColor.value.set('#475569');
      this.film.uniforms.uHazard.value = 0;
      this.text.map = label('EMP');
      this.text.needsUpdate = true;
    } else if (mode === 'flipped') {
      this.film.uniforms.uColor.value.set('#c41018');
      this.film.uniforms.uHazard.value = 1;
      if (op && value !== undefined) this.setValue(value, op);
    } else if (mode === 'warn') {
      this.film.uniforms.uColor.value.set('#ff5522');
      this.film.uniforms.uHazard.value = 1;
      if (op && value !== undefined) this.setValue(value, op);
    } else {
      this.film.uniforms.uColor.value.copy(this.baseFilm);
      this.film.uniforms.uHazard.value = this.baseHazard;
      if (op && value !== undefined) this.setValue(value, op);
    }
  }

  hit() {
    this.pulse = Math.min(1, this.pulse + 0.35);
  }

  /** Hides the number while a hazard slides over it, so the two never read as one. */
  setCovered(on: boolean) {
    this.sign.visible = !on;
  }

  /** Soft emissive pulse for temporary summon gates. */
  setGlow(on: boolean) {
    this.glow = on ? 1 : 0;
  }

  update(dt: number) {
    this.pulse *= Math.exp(-dt * 7);
    if (this.dynamicMode === 'warn') {
      const flash = Math.sin(time.value * 26) > 0;
      this.film.uniforms.uColor.value.set(flash ? '#f0141e' : '#ffcf2e');
      this.film.uniforms.uPulse.value = flash ? 0.9 : 0.2;
    } else if (this.dynamicMode === 'disabled') {
      this.film.uniforms.uPulse.value = 0;
    } else {
      this.film.uniforms.uPulse.value = this.pulse + this.glow * (0.35 + 0.2 * Math.sin(time.value * 6));
    }
    this.sign.scale.setScalar(1 + this.pulse * 0.16 + this.glow * 0.04);
  }
}

/** Airstrike bomb. */
export function buildBomb() {
  const g = new Group();
  part(g, 0, 0, 0, (k) => {
    k.add(new SphereGeometry(0.42, 14, 10), '#e8453c');
    k.brick(0.5, 0.3, 0.5, GOLD, 0, 0.3, 0, { pitch: 0.25 });
  });
  return g;
}

/** Small wooden engine and two wagons, nose towards -z; each car is returned so it can follow a curve. */
export function buildTrain() {
  const cars: Object3D[] = [];
  const wheels = (k: Kit) => {
    for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) k.cylinder(0.26, 0.26, 0.14, '#2b2f3a', { x, y: 0.26, z, rz: Math.PI / 2 }, 14);
  };
  const root = new Group();
  cars.push(
    part(root, 0, 0, 0, (k) => {
      wheels(k);
      k.brick(0.9, 0.36, 1.9, '#e8453c', 0, 0.3, 0, { pitch: 0 });
      k.cylinder(0.36, 0.36, 1.1, '#2f7df6', { y: 1, z: -0.35, rx: Math.PI / 2 });
      k.brick(0.95, 1, 0.7, '#ffcf2e', 0, 0.66, 0.55, { pitch: 0.45 });
      k.cylinder(0.2, 0.13, 0.5, '#e8453c', { y: 1.5, z: -0.6 }, 14);
    }),
  );
  for (const c of ['#3cb962', '#ff9d14'])
    cars.push(
      part(root, 0, 0, 0, (k) => {
        wheels(k);
        k.brick(0.95, 0.7, 1.5, c, 0, 0.3, 0, { pitch: 0.47 });
      }),
    );
  return { root, cars };
}
