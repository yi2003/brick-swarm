import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  Color,
  DepthTexture,
  DirectionalLight,
  Group,
  HalfFloatType,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import type { Material, Object3D, PerspectiveCamera, WebGLRenderer } from 'three';
import { Kit } from './Kit';
import type { Biome } from './LevelData';
import { canvas, deskTexture, paintGrain, rng, rugTexture, texture } from './Textures';
import { matte, plastic } from './ToyModels';

export interface Look {
  sun: string;
  sunPower: number;
  sky: string;
  ground: string;
  fill: number;
  desk: [base: string, grain: string];
  fence: string[];
  wall: string;
}

export const LOOKS: Record<Biome, Look> = {
  desk: { sun: '#ffe2b0', sunPower: 2.6, sky: '#dff0ff', ground: '#c98a4a', fill: 0.54, desk: ['#b9763a', '#64320f'], fence: ['#ff5a3c', '#ffc91f', '#2f9df6', '#48c26a'], wall: '#ffffff' },
  river: { sun: '#fff1d2', sunPower: 2.5, sky: '#d8f2ff', ground: '#9fb37a', fill: 0.61, desk: ['#cf9a5c', '#7c481b'], fence: ['#ffffff', '#ff7a5c'], wall: '#ffc91f' },
  track: { sun: '#ffdca0', sunPower: 2.5, sky: '#ffeede', ground: '#b5764a', fill: 0.58, desk: ['#b67a45', '#6a3712'], fence: ['#f23a36', '#ffffff', '#f23a36', '#ffc91f'], wall: '#2f7df6' },
  canyon: { sun: '#ffcf96', sunPower: 2.7, sky: '#ffe3cf', ground: '#a55f3c', fill: 0.58, desk: ['#a8693a', '#59290d'], fence: ['#ff8a1c', '#12a594', '#ffc91f'], wall: '#7a45d6' },
  // Warm attic boards under cool window light; glow-stick fence colours.
  attic: { sun: '#ffd7b8', sunPower: 2.35, sky: '#d7e4ff', ground: '#8d6a45', fill: 0.5, desk: ['#9a6a3d', '#4d2a12'], fence: ['#7CFC9A', '#FF6AD5', '#54cdfa', '#ffcf2e'], wall: '#b48cff' },
  // Morning light on a pale butcher-block counter.
  kitchen: { sun: '#fff0cf', sunPower: 2.6, sky: '#e8f6ff', ground: '#d8b98c', fill: 0.58, desk: ['#dcb98a', '#a87743'], fence: ['#ff7a5c', '#fff6e2', '#54c6d8', '#fff6e2'], wall: '#ffc21a' },
  // A dim games room, with the table itself kept bright so dark monsters still stand out.
  arcade: { sun: '#ffe6f2', sunPower: 2.5, sky: '#d9ccff', ground: '#6a4a8a', fill: 0.6, desk: ['#5b4690', '#2b1d52'], fence: ['#ff4fa0', '#ffffff', '#ffcf2e', '#ffffff'], wall: '#ffcf2e' },
  moon: { sun: '#fff4e0', sunPower: 2.45, sky: '#c8d6ff', ground: '#5a6090', fill: 0.62, desk: ['#3f4a80', '#1e2450'], fence: ['#54cdfa', '#ffffff', '#9b5cff', '#ffffff'], wall: '#ff9d14' },
  sky: { sun: '#fff9eb', sunPower: 2.6, sky: '#9ad8ff', ground: '#bce6ff', fill: 0.72, desk: ['#68bef8', '#3c98e4'], fence: ['#2fa8f6', '#ffffff', '#ffd02e', '#ffffff'], wall: '#ffd02e' },
};

export const SUN_OFFSET = [-13, 27, 11] as const;

/** Lights shared by the live scene and the baked desk, so the two match. */
export function addLights(scene: Scene, look: Look, half: number, mapSize: number, centerZ: number) {
  const sun = new DirectionalLight(look.sun, look.sunPower);
  sun.position.set(SUN_OFFSET[0] * 2, SUN_OFFSET[1] * 2, SUN_OFFSET[2] * 2 + centerZ);
  sun.target.position.set(0, 0, centerZ);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  const c = sun.shadow.camera;
  c.left = c.bottom = -half;
  c.right = c.top = half;
  c.near = 1;
  c.far = 160;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target, new HemisphereLight(look.sky, look.ground, look.fill), new AmbientLight('#ffffff', 0.12));
  return sun;
}

/** Studio softboxes and a bright window, only ever seen as reflections in the plastic. */
export function studioEnvironment(renderer: WebGLRenderer) {
  const scene = new Scene();
  const panel = (w: number, h: number, x: number, y: number, z: number, c: string, power: number) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(power), side: 2 }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  scene.add(new Mesh(new SphereGeometry(30, 16, 12), new MeshBasicMaterial({ color: '#8d8076', side: BackSide })));
  for (const x of [-1, 1]) for (const y of [0, 1]) panel(6, 6, -18 + x * 2, 9 + y * 7, 10 + x * 3.4, '#fff3da', 9);
  panel(16, 7, 6, 24, -6, '#ffffff', 4.5);
  panel(8, 14, 22, 8, 4, '#cfe6ff', 2);
  panel(60, 60, 0, -22, 0, '#a8693a', 0.8);
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  return env;
}

// ---------------------------------------------------------------- tabletop props

type Prop = (seed: number) => Object3D;

function solid(build: (k: Kit) => void, material: Material = plastic) {
  const k = new Kit();
  build(k);
  const m = new Mesh(k.build(), material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

const props: Record<string, Prop> = {
  succulent(seed) {
    const g = new Group();
    g.add(
      solid((k) => {
        k.cylinder(2.6, 2, 3.4, '#f4efe6', { y: 1.7 }, 40);
        k.cylinder(2.75, 2.75, 0.5, '#ffffff', { y: 3.3 }, 40);
        k.cylinder(2.4, 2.4, 0.1, '#5a3a22', { y: 3.52 }, 30);
      }),
      solid((k) => {
        const r = rng(seed);
        for (let ring = 0; ring < 5; ring++) {
          const n = 11 - ring * 2;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * 6.283 + ring * 0.4;
            const tilt = 1.2 - ring * 0.25;
            const leaf = new SphereGeometry(1, 10, 8);
            leaf.scale(0.42, 1.25 - ring * 0.1, 0.2).translate(0, 1.1, 0).rotateX(tilt).rotateY(a);
            k.add(leaf, new Color().setHSL(0.36 + r() * 0.05, 0.38, 0.38 + ring * 0.05), { y: 3.5 + ring * 0.35 });
          }
        }
      }, matte),
    );
    return g;
  },
  pencils(seed) {
    const g = new Group();
    const r = rng(seed);
    g.add(
      solid((k) => {
        k.cylinder(2.3, 2.1, 5, '#3f7fd9', { y: 2.5 }, 36);
        k.cylinder(2.38, 2.38, 0.35, '#ffffff', { y: 4.9 }, 36);
        k.cylinder(2.05, 2.05, 0.1, '#1a2c4a', { y: 5.06 }, 30);
      }),
      solid((k) => {
        for (const [i, c] of ['#ffc91f', '#e8453c', '#48c26a', '#ff8a1c', '#b05cf0', '#22b4f2'].entries()) {
          const a = i * 1.05 + r() * 0.4;
          const at = { rx: Math.cos(a) * 0.24, rz: -Math.sin(a) * 0.24 };
          const x = Math.sin(a) * 1.7;
          const z = Math.cos(a) * 1.7;
          const h = 7.2 + r() * 1.6;
          k.cylinder(0.33, 0.33, h, c, { x, y: h / 2 + 0.8, z, ...at }, 6);
          const tip = h + 1.1;
          k.cylinder(0.06, 0.33, 0.9, '#f1cf9b', { x: x + Math.sin(a) * h * 0.13, y: tip, z: z + Math.cos(a) * h * 0.13, ...at }, 6);
        }
      }, matte),
    );
    return g;
  },
  tape() {
    const g = new Group();
    const roll = (r: number, w: number, c: string, y: number) => {
      const m = solid((k) => {
        for (let i = 0; i < 6; i++) k.add(new TorusGeometry(r - i * 0.22, 0.24, 8, 48), c, { rx: Math.PI / 2, y: 0.24 });
        for (let i = 0; i < 3; i++) k.cylinder(r + 0.22, r + 0.22, w, c, { y: w / 2 }, 48);
      }, matte);
      m.position.y = y;
      return m;
    };
    // A solid drum with a dark core reads as a roll from above.
    g.add(roll(2.3, 1.5, '#f2dc9a', 0), solid((k) => k.cylinder(1.35, 1.35, 0.06, '#7a5426', { y: 1.52 }, 36), matte), solid((k) => k.add(new TorusGeometry(1.4, 0.13, 8, 40), '#cfa765', { rx: Math.PI / 2, y: 1.52 }), matte));
    return g;
  },
  blocks(seed) {
    const r = rng(seed);
    const cs = ['#e8564a', '#f4b73a', '#4f9fe0', '#58b86c', '#e9c18c'];
    return solid((k) => {
      k.brick(2.6, 2.6, 2.6, cs[Math.floor(r() * 5)], 0, 0, 0, { pitch: 0, bevel: 0.16, ry: 0.2 });
      k.brick(2.6, 2.6, 2.6, cs[Math.floor(r() * 5)], 3, 0, 0.6, { pitch: 0, bevel: 0.16, ry: -0.35 });
      k.brick(2.6, 2.6, 2.6, cs[Math.floor(r() * 5)], 1.4, 2.62, 0.2, { pitch: 0, bevel: 0.16, ry: 0.6 });
      k.cylinder(1.2, 1.2, 3.6, cs[Math.floor(r() * 5)], { x: -1.6, y: 1.2, z: 3.4, rz: Math.PI / 2, ry: 0.7 }, 30);
    }, matte);
  },
  bricks(seed) {
    const r = rng(seed);
    const cs = ['#ff5a3c', '#ffc91f', '#2f9df6', '#48c26a', '#ffffff', '#ff8a1c'];
    return solid((k) => {
      for (let i = 0; i < 9; i++) k.brick(1 + Math.floor(r() * 3), 0.62, 1 + Math.floor(r() * 1.6), cs[i % 6], (r() - 0.5) * 9, 0, (r() - 0.5) * 7, { pitch: 0.5, ry: r() * 6 });
    });
  },
  books(seed) {
    const r = rng(seed);
    return solid((k) => {
      let y = 0;
      for (const c of ['#2c6e8f', '#e06a4e', '#f0b941']) {
        const ry = (r() - 0.5) * 0.4;
        const h = 1 + r() * 0.5;
        k.brick(9, h, 12, c, 0, y, 0, { pitch: 0, ry, bevel: 0.12 });
        k.brick(8.6, h * 0.7, 11.8, '#fbf3e2', 0.35, y + h * 0.15, 0.25, { pitch: 0, ry, bevel: 0.05 });
        y += h;
      }
    }, matte);
  },
  crayons(seed) {
    const r = rng(seed);
    return solid((k) => {
      for (const [i, c] of ['#ff4d6d', '#3cb962', '#3f7fd9', '#ff9d14'].entries()) {
        const ry = 0.25 + (r() - 0.5) * 0.7;
        const x = i * 1.5;
        k.cylinder(0.42, 0.42, 5, c, { x, y: 0.42, rz: Math.PI / 2, ry }, 16);
        k.cylinder(0.14, 0.38, 0.8, c, { x: x + Math.cos(ry) * 2.9, y: 0.42, z: -Math.sin(ry) * 2.9, rz: -Math.PI / 2, ry }, 14);
        k.cylinder(0.44, 0.44, 2.6, '#fff6e2', { x, y: 0.42, rz: Math.PI / 2, ry }, 16);
      }
    }, matte);
  },
  mug() {
    return solid((k) => {
      k.cylinder(2.4, 2.2, 4.2, '#ff8f70', { y: 2.1 }, 40);
      k.add(new TorusGeometry(2.3, 0.16, 8, 40), '#ffb39c', { rx: Math.PI / 2, y: 4.2 });
      k.cylinder(2.1, 2.1, 0.06, '#6b3a1c', { y: 4.22 }, 36);
      k.add(new TorusGeometry(1.2, 0.32, 10, 26), '#ff8f70', { x: 2.7, y: 2.2 });
    });
  },
  ball() {
    return solid((k) => {
      k.add(new SphereGeometry(3, 32, 22), '#ffcf2e', { y: 3 });
      k.add(new TorusGeometry(2.97, 0.3, 8, 48), '#e8453c', { y: 3, rx: 1.2, ry: 0.4 });
      k.add(new TorusGeometry(2.97, 0.3, 8, 48), '#2f7df6', { y: 3, rx: 1.2, ry: 1.9 });
    });
  },
  boxes(seed) {
    const r = rng(seed);
    const tones = ['#c9854a', '#e8c28a', '#a86a38', '#f0d4a4', '#8d5528'];
    return solid((k) => {
      let y = 0;
      for (let i = 0; i < 3; i++) {
        const w = 5.2 - i * 0.55 + r() * 0.8;
        const d = 4.4 - i * 0.35;
        const h = 2.4 + r() * 0.7;
        k.brick(w, h, d, tones[(i + Math.floor(r() * 3)) % 5], (r() - 0.5) * 0.8, y, (r() - 0.5) * 0.6, { pitch: 0, bevel: 0.14, ry: (r() - 0.5) * 0.35 });
        k.brick(w * 0.92, 0.18, d * 0.92, '#fff6df', 0, y + h, 0, { pitch: 0, bevel: 0.05 });
        y += h;
      }
      // A couple of glow sticks leaning on the stack.
      for (const [i, c] of ['#7CFC9A', '#FF6AD5', '#54cdfa'].entries()) {
        const a = 0.4 + i * 0.35;
        k.cylinder(0.22, 0.22, 5.5, c, { x: 2.6 + i * 0.45, y: 2.4, z: 1.2, rz: a, rx: -0.2 }, 10);
      }
    }, matte);
  },
  ruler() {
    const [c, ctx] = canvas(1024, 128);
    paintGrain(ctx, 0, 0, 1024, 128, '#f5cf7e', '#a8713a', 9, 0.6);
    ctx.fillStyle = '#4a2a10';
    for (let i = 0; i <= 60; i++) ctx.fillRect(12 + i * 16.6, 0, 3, i % 5 ? 26 : 52);
    const m = new Mesh(new BoxGeometry(20, 0.25, 2.5), new MeshStandardMaterial({ map: texture(c), roughness: 0.5 }));
    m.position.y = 0.13;
    m.castShadow = m.receiveShadow = true;
    return m;
  },
};

Object.assign(props, {
  /** A plate of toast and a jam jar. */
  breakfast() {
    return solid((k) => {
      k.cylinder(4.2, 3.4, 0.5, '#ffffff', { y: 0.25 }, 44);
      k.cylinder(3.3, 3.3, 0.06, '#bfe3ee', { y: 0.52 }, 44);
      for (let i = 0; i < 3; i++) {
        k.brick(3.2, 0.55, 3, '#c97a34', -0.5 + i * 0.4, 0.5 + i * 0.5, -0.4 + i * 0.2, { pitch: 0, ry: i * 0.5, bevel: 0.2 });
        k.brick(2.7, 0.58, 2.5, '#f6d08a', -0.5 + i * 0.4, 0.5 + i * 0.5, -0.4 + i * 0.2, { pitch: 0, ry: i * 0.5, bevel: 0.16 });
      }
      k.cylinder(1.5, 1.5, 2.8, '#d8324a', { x: 5.6, y: 1.4, z: 1.6 }, 30);
      k.cylinder(1.6, 1.6, 0.6, '#ffe9b8', { x: 5.6, y: 3, z: 1.6 }, 30);
    }, matte);
  },
  /** Stacks of arcade tokens. */
  tokens(seed: number) {
    const r = rng(seed);
    return solid((k) => {
      for (let s = 0; s < 5; s++) {
        const n = 2 + Math.floor(r() * 7);
        const x = (r() - 0.5) * 8;
        const z = (r() - 0.5) * 6;
        for (let i = 0; i < n; i++) k.cylinder(1.25, 1.25, 0.32, i % 2 ? '#ffcf2e' : '#e0a010', { x: x + (r() - 0.5) * 0.2, y: 0.18 + i * 0.35, z: z + (r() - 0.5) * 0.2 }, 28);
      }
    });
  },
  /** A joystick and two fat buttons. */
  joystick() {
    return solid((k) => {
      k.brick(7.5, 1.4, 5, '#2b2f4a', 0, 0, 0, { pitch: 0, bevel: 0.3 });
      k.cylinder(0.3, 0.3, 2.8, '#dfe7f0', { x: -2, y: 2.6, rz: 0.15 }, 14);
      k.add(new SphereGeometry(1, 22, 16), '#e8453c', { x: -2.2, y: 4.2 });
      k.cylinder(0.85, 0.85, 0.5, '#54cdfa', { x: 1, y: 1.6, z: 0.7 }, 24);
      k.cylinder(0.85, 0.85, 0.5, '#ffcf2e', { x: 2.7, y: 1.6, z: -0.5 }, 24);
    });
  },
  rocket() {
    return solid((k) => {
      k.cylinder(1.7, 1.9, 6, '#ffffff', { y: 4.4 }, 32);
      k.cylinder(0, 1.7, 3, '#e8453c', { y: 8.9 }, 32);
      k.cylinder(1.95, 1.95, 0.5, '#ffcf2e', { y: 2 }, 32);
      k.cylinder(0.7, 0.7, 0.2, '#54cdfa', { y: 5.6, z: 1.78, rx: Math.PI / 2 }, 24);
      for (let i = 0; i < 4; i++) k.brick(0.4, 3, 2.2, '#2f7df6', Math.sin(i * 1.571) * 2.5, 0, Math.cos(i * 1.571) * 2.5, { pitch: 0, ry: i * 1.571 });
    });
  },
  planet(seed: number) {
    const c = ['#ffb04a', '#62d0b0', '#ff7f9f', '#7d8bff'][seed % 4];
    return solid((k) => {
      k.add(new SphereGeometry(3, 32, 22), c, { y: 3.4 });
      k.add(new TorusGeometry(4.3, 0.3, 8, 52), '#fff0c4', { y: 3.4, rx: 1.25, ry: 0.3 });
      k.cylinder(1, 1.6, 0.8, '#aeb9c9', { y: 0.4 }, 24);
    });
  },
  cloud(seed: number) {
    const w = 1 + (seed % 3) * 0.16;
    return solid((k) => {
      k.brick(5.2 * w, 1.3, 3.2, '#ffffff', 0, 2.2, 0, { pitch: 0.55 });
      k.brick(3.4 * w, 1.4, 2.5, '#f4fbff', -1.2, 3.4, 0.15, { pitch: 0.55 });
      k.brick(2.8 * w, 1.2, 2.3, '#ffffff', 1.5, 3.1, -0.2, { pitch: 0.55 });
      k.brick(2.1 * w, 0.9, 1.9, '#e7f5ff', 0.1, 4.4, 0, { pitch: 0.55 });
    });
  },
  balloon(seed: number) {
    const cols = ['#ff5f7e', '#ffcf2e', '#3cb962', '#54cdfa'];
    const c1 = cols[seed % 4];
    const c2 = cols[(seed + 1) % 4];
    return solid((k) => {
      k.brick(1.4, 1.2, 1.4, '#c78c4e', 0, 3.6, 0, { pitch: 0.45 });
      k.cylinder(2.5, 1.5, 2.8, c1, { y: 7.4 }, 18);
      k.add(new SphereGeometry(2.55, 22, 16), c2, { y: 8.6 });
      k.add(new TorusGeometry(2.5, 0.24, 8, 30), '#ffffff', { y: 8.3, rx: Math.PI / 2 });
    });
  },
  rainbow() {
    const bands = ['#f23a36', '#ff9d14', '#ffcf2e', '#3cb962', '#2f9df6'];
    return solid((k) => {
      bands.forEach((col, i) => {
        const r = 4.6 - i * 0.5;
        for (let a = 0; a <= 10; a++) {
          const ang = (a / 10) * Math.PI;
          k.brick(0.75, 0.65, 0.9, col, Math.cos(ang) * r, 2.5 + Math.sin(ang) * r, 0, { pitch: 0, rz: ang - Math.PI / 2 });
        }
      });
      k.brick(3.1, 1.2, 2.1, '#ffffff', -4.2, 2.0, 0, { pitch: 0.5 });
      k.brick(3.1, 1.2, 2.1, '#ffffff', 4.2, 2.0, 0, { pitch: 0.5 });
    });
  },
} satisfies Record<string, Prop>);

/** [prop, x, z, turn, scale] */
type Placement = [keyof typeof props, number, number, number, number];

const LAYOUTS: Record<Biome, Placement[]> = {
  desk: [
    ['succulent', -15.7, -33, 0, 1.15], ['pencils', 15.7, -36, 0.4, 1.1], ['tape', 15.2, -8, 0, 1], ['blocks', -15.2, -10, 0.3, 0.9], ['bricks', 15.7, -21, 0, 0.85],
    ['books', -29, -24, 0.3, 1.2], ['mug', 28, -30, -0.6, 1.3], ['ruler', -26, 0, 0.5, 1.1], ['crayons', 22, -4, 0.2, 1.1], ['bricks', -20, -42, 1, 1], ['blocks', 38, -12, 1, 1.2], ['succulent', -42, -42, 0, 1.4], ['pencils', -42, -6, 1, 1.2], ['books', 30, -56, -0.5, 1.2], ['tape', -14, -57, 0, 1.2], ['blocks', 9, -60, 0.4, 1.2],
  ],
  river: [
    ['tape', -15.2, -3, 0, 0.9], ['crayons', 13.7, -3, 0.3, 0.85], ['pencils', -15.7, -39, 0, 1.05], ['succulent', 15.7, -39, 0, 1.1], ['bricks', 24, -1, 0, 1], ['books', 32, -45, 0.4, 1.2], ['mug', -28, -44, 2, 1.2],
    ['ruler', -27, 0, -0.3, 1.1], ['blocks', 40, -2, 0.2, 1.2], ['blocks', -44, -40, 0.7, 1.2], ['bricks', -14, -58, 0, 1.2], ['tape', 12, -60, 0, 1.2],
  ],
  track: [
    ['blocks', -15.2, -7, 0.4, 1], ['ball', -16.2, -37, 0, 1.1], ['bricks', 17.2, -8, 0, 0.9], ['blocks', 17.2, -33, 1, 1], ['crayons', -18.2, -22, 1.2, 1], ['ball', 34, -20, 1, 1.5], ['books', -34, -14, 0.5, 1.2],
    ['bricks', 25, -40, 1, 1.2], ['blocks', -30, -44, 0, 1.4], ['tape', 27, -3, 0, 1.1], ['mug', 46, -42, 0, 1.4], ['bricks', -13, -58, 0, 1.2], ['blocks', 12, -60, 0.5, 1.3],
  ],
  canyon: [
    ['blocks', -17.2, -5, 0.2, 1.1], ['blocks', 17.2, -39, 0.9, 1.2], ['ball', -18.2, -42, 0, 1.2], ['bricks', 18.2, -6, 0.3, 1], ['books', 33, -18, -0.3, 1.3], ['blocks', -33, -22, 0.4, 1.6], ['ball', 40, -46, 0, 1.6],
    ['bricks', -27, -3, 0, 1.2], ['succulent', -46, -46, 0, 1.5], ['crayons', 25, -2, 0.5, 1.2], ['blocks', -10, -61, 0.5, 1.4], ['pencils', 14, -60, 0, 1.3],
  ],
  attic: [
    ['boxes', -16.5, -6, 0.2, 1.05], ['boxes', 16.8, -38, -0.4, 1.15], ['tape', -17.2, -40, 0.5, 1], ['bricks', 17.5, -8, 0.3, 0.95], ['books', 31, -20, -0.4, 1.25],
    ['boxes', -32, -18, 0.6, 1.35], ['ball', 38, -44, 0, 1.45], ['crayons', 24, -2, 0.4, 1.1], ['pencils', -28, -3, 0.8, 1.05], ['mug', -44, -44, 0.2, 1.35],
    ['boxes', -12, -58, 0.3, 1.3], ['blocks', 12, -60, 0.5, 1.25], ['tape', 42, -12, 0, 1.1],
  ],
  kitchen: [
    ['breakfast', -19.5, -12, 0.3, 1], ['mug', 17.5, -7, -0.5, 1.1], ['breakfast', 20, -34, 2.2, 1.05], ['succulent', -17, -36, 0, 1.15], ['mug', -31, -30, 1, 1.3], ['books', 33, -16, 0.3, 1.1],
    ['breakfast', -36, -4, 1.2, 1.2], ['breakfast', 42, -46, 0.5, 1.3], ['mug', 12, -60, 0.2, 1.2], ['succulent', -12, -60, 0, 1.3], ['ruler', 29, 0, 0.3, 1.1],
  ],
  arcade: [
    ['tokens', -17.5, -6, 0, 0.9], ['joystick', 18.5, -9, -0.3, 1], ['tokens', 18, -28, 1, 1], ['ball', -18, -38, 0, 1.1], ['joystick', -21, -22, 0.5, 1], ['tokens', 31, -44, 0.4, 1.3],
    ['ball', 36, -20, 0.5, 1.4], ['tokens', -36, -34, 2, 1.3], ['joystick', -38, -4, 0.2, 1.2], ['tokens', -11, -60, 0, 1.2], ['tokens', 12, -61, 1, 1.2],
  ],
  moon: [
    ['planet', -18.5, -9, 0, 0.9], ['rocket', 18, -33, 0, 1], ['planet', 19, -6, 0.6, 0.8], ['rocket', -18.5, -36, 0.4, 1.05], ['blocks', 30, -18, 0.3, 1.2], ['planet', -33, -22, 0.2, 1.5],
    ['rocket', 38, -46, 0, 1.4], ['bricks', -28, -2, 0, 1.2], ['planet', 42, -4, 1, 1.3], ['planet', -10, -61, 0, 1.2], ['rocket', 13, -61, 0, 1.1],
  ],
  sky: [
    ['cloud', -18, -8, 0.1, 1.25], ['cloud', 18.5, -14, -0.15, 1.2], ['rainbow', -20, -25, 0.22, 1.05], ['balloon', 21, -30, 0.2, 0.9],
    ['cloud', -19.5, -39, 0, 1.35], ['balloon', -28, -16, -0.2, 0.85], ['cloud', 31, -20, 0.1, 1.55], ['cloud', -32, -32, -0.1, 1.6],
    ['balloon', 34, -42, 0.3, 1.1], ['cloud', 15, -52, 0, 1.45], ['cloud', -14, -55, 0.1, 1.4], ['cloud', 26, -3, -0.1, 1.2],
  ],
};

function riverTexture() {
  const [c, ctx] = canvas(1024, 512);
  ctx.fillStyle = '#1b8fe0';
  ctx.fillRect(0, 0, 1024, 512);
  const r = rng(12);
  ctx.lineCap = 'round';
  for (let i = 0; i < 150; i++) {
    const x = r() * 1024;
    const y = r() * 512;
    const w = 26 + r() * 90;
    ctx.strokeStyle = r() > 0.6 ? 'rgba(214,244,255,.75)' : 'rgba(110,205,255,.6)';
    ctx.lineWidth = 3 + r() * 5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + w * 0.3, y - 12, x + w * 0.6, y + 12, x + w, y);
    ctx.stroke();
  }
  const t = texture(c, 'repeat');
  t.repeat.set(1 / 34, 1 / 17);
  return t;
}

function bank(near: number, far: number, wobble: number) {
  const s = new Shape();
  const edge = (x: number, base: number, k: number) => base + Math.sin(x * 0.13 + k) * wobble + Math.sin(x * 0.31 + k * 2) * wobble * 0.4;
  s.moveTo(-110, -edge(-110, near, 0));
  for (let x = -110; x <= 110; x += 2) s.lineTo(x, -edge(x, near, 0));
  for (let x = 110; x >= -110; x -= 2) s.lineTo(x, -edge(x, far, 2));
  return new ShapeGeometry(s);
}

const RUGS = {
  track: ['#f6e7cd', '#69b7c9', '#f6e7cd', '#ef8f6b'],
  canyon: ['#f3dcc0', '#8a6bd1', '#f3dcc0', '#f0a24a'],
  attic: ['#e8d5b5', '#7a5a9a', '#e8d5b5', '#54cdfa'],
  kitchen: ['#fff8ea', '#f0836a', '#fff8ea', '#ffd27a'],
  arcade: ['#4a3a86', '#ff6ab0', '#4a3a86', '#3fb8d8'],
  moon: ['#333d78', '#5866b0', '#333d78', '#8a6bd1'],
};

function skyCanvasTexture() {
  const [c, ctx] = canvas(1024, 1024);
  const grad = ctx.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, '#44a5f2');
  grad.addColorStop(0.45, '#78c7fb');
  grad.addColorStop(0.82, '#bde6ff');
  grad.addColorStop(1, '#e6f6ff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);
  const r = rng(99);
  for (let i = 0; i < 65; i++) {
    const x = r() * 1024;
    const y = r() * 1024;
    const rx = 40 + r() * 110;
    const ry = 18 + r() * 42;
    ctx.fillStyle = `rgba(255,255,255,${0.14 + r() * 0.22})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, 7);
    ctx.fill();
  }
  return texture(c);
}

function buildTabletop(biome: Biome) {
  const scene = new Scene();
  const look = LOOKS[biome];
  addLights(scene, look, 62, 4096, -22);
  const flat = (mesh: Mesh, y: number) => {
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  if (biome === 'sky') {
    flat(new Mesh(new PlaneGeometry(260, 260), new MeshBasicMaterial({ map: skyCanvasTexture() })), -3);
  } else {
    const wood = deskTexture(look.desk[0], look.desk[1], 41);
    wood.repeat.set(4, 4);
    flat(new Mesh(new PlaneGeometry(260, 260), new MeshPhysicalMaterial({ map: wood, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.4, envMapIntensity: 0.5 })), 0);
  }
  if (biome === 'river') {
    flat(new Mesh(bank(-3.6, -33.6, 1), new MeshStandardMaterial({ color: '#79c267', roughness: 1 })), 0.08);
    flat(new Mesh(bank(-6.4, -30.6, 1), new MeshStandardMaterial({ color: '#e9fbff', roughness: 0.8 })), 0.16);
    flat(new Mesh(bank(-7, -30, 1), new MeshPhysicalMaterial({ map: riverTexture(), roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 })), 0.24);
  }
  if (biome !== 'desk' && biome !== 'river' && biome !== 'sky') {
    const weave = rugTexture(
      RUGS[biome],
      5,
    );
    weave.repeat.set(4.5, 5);
    flat(new Mesh(new PlaneGeometry(58, 64), new MeshStandardMaterial({ map: weave, roughness: 1 })), 0.12);
    scene.children.at(-1)!.position.z = -22;
  }
  LAYOUTS[biome].forEach(([kind, x, z, turn, scale], i) => {
    const o = props[kind](i * 17 + 3);
    o.position.set(x, biome === 'sky' ? 0.5 + (i % 3) * 0.9 : 0.1, z);
    o.rotation.y = turn;
    o.scale.setScalar(scale);
    scene.add(o);
  });
  return scene;
}

/**
 * The desk and its props never move, and neither does the camera, so they are drawn once, blurred by
 * their distance from the lane, and shown as a plain background picture. That buys a deep depth-of-field
 * look for the cost of one full-screen quad.
 */
export class Backdrop {
  private scene: Scene | null = null;
  private biome: Biome | null = null;
  private output: WebGLRenderTarget | null = null;
  private readonly quadScene = new Scene();
  private readonly quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly blur = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { tColor: { value: null }, tDepth: { value: null }, uInverse: { value: new Matrix4() }, uTexel: { value: new Vector2() }, uRadius: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tColor, tDepth; uniform mat4 uInverse; uniform vec2 uTexel; uniform float uRadius;
      float coc(vec2 uv) {
        vec4 p = uInverse * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0);
        p.xyz /= p.w;
        vec2 out2 = max(vec2(abs(p.x) - 9.5, abs(p.z + 21.0) - 25.0), 0.0);
        return uRadius * (smoothstep(0.0, 26.0, length(out2)) + 0.3 * smoothstep(2.0, 9.0, p.y));
      }
      void main() {
        float own = coc(vUv);
        vec3 sum = texture2D(tColor, vUv).rgb;
        float total = 1.0;
        for (int i = 1; i < 120; i++) {
          float f = sqrt(float(i) / 120.0);
          float a = float(i) * 2.39996;
          float r = f * uRadius * 1.2;
          vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
          float c = min(coc(uv), max(own * 1.3, 1.0));
          float w = smoothstep(r - 1.5, r + 0.5, max(c, 0.75));
          sum += min(texture2D(tColor, uv).rgb, vec3(4.0)) * w;
          total += w;
        }
        vec2 v = vUv - 0.5;
        gl_FragColor = vec4(sum / total * (1.0 - dot(v, v) * 0.55), 1.0);
      }`,
  });

  constructor(private readonly renderer: WebGLRenderer, private readonly env: Scene['environment']) {
    this.quadScene.add(new Mesh(new PlaneGeometry(2, 2), this.blur));
  }

  bake(biome: Biome, camera: PerspectiveCamera, width: number, height: number) {
    // A retry on the same level and window size keeps the picture it has.
    if (this.output && this.biome === biome && this.output.width === width && this.output.height === height) return this.output.texture;
    if (this.biome !== biome) {
      this.scene?.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        if (o.material === plastic || o.material === matte) return;
        o.material.map?.dispose();
        o.material.dispose();
      });
      this.scene = buildTabletop(biome);
      this.scene.environment = this.env;
      this.scene.environmentIntensity = 0.5;
      this.biome = biome;
    }
    const scene = this.scene!;
    const k = Math.min(1.5, 3000 / Math.max(width, height));
    const w = Math.round(width * k);
    const h = Math.round(height * k);
    const sharp = new WebGLRenderTarget(w, h, { type: HalfFloatType, depthTexture: new DepthTexture(w, h, UnsignedIntType) });
    this.output?.dispose();
    this.output = new WebGLRenderTarget(width, height, { type: HalfFloatType, depthBuffer: false, colorSpace: NoColorSpace });
    const r = this.renderer;
    r.setRenderTarget(sharp);
    r.clear();
    r.render(scene, camera);
    // One picture is all this light is for; its shadow map is large, so give it back.
    scene.traverse((o) => {
      if (!(o instanceof DirectionalLight) || !o.shadow.map) return;
      o.shadow.map.depthTexture?.dispose();
      o.shadow.map.dispose();
      o.shadow.map = null;
    });
    const u = this.blur.uniforms;
    u.tColor.value = sharp.texture;
    u.tDepth.value = sharp.depthTexture;
    u.uInverse.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    u.uTexel.value.set(1 / w, 1 / h);
    u.uRadius.value = h * 0.013;
    r.setRenderTarget(this.output);
    r.render(this.quadScene, this.quadCamera);
    r.setRenderTarget(null);
    sharp.depthTexture!.dispose();
    sharp.dispose();
    return this.output.texture;
  }
}
