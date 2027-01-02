import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, ShadowMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Look } from './Backdrop';
import { Kit } from './Kit';
import { FAR_Z, NEAR_Z, SPAWN_Z } from './Lane';
import type { Lane } from './Lane';
import type { LevelDef } from './LevelData';
import { canvas, drawGlyphs, floorTexture, railTexture, rng, texture } from './Textures';
import { buildTrain, matte, plastic } from './ToyModels';

const forward = new Vector3(0, 0, 1);

/** The parts of a level that are not gameplay objects: floor, fences, toy chest, drawbridge and scenery. */
export class LevelScene {
  readonly root = new Group();
  private readonly hinge: Object3D | null = null;
  private readonly bridgeSign: Mesh | null = null;
  private bridgeOpen = false;
  private train: ReturnType<typeof buildTrain> | null = null;

  constructor(private readonly level: LevelDef, private readonly lane: Lane, look: Look) {
    const { biome } = level;
    const floor = { desk: 'planks', river: 'sticks', track: 'plate', canyon: 'blocks', attic: 'planks', kitchen: 'tiles', arcade: 'playfield', moon: 'moon', sky: 'sky' } as const;
    const gap = level.drawbridge;
    const mat = new MeshStandardMaterial({ map: floorTexture(floor[biome], 3), roughness: biome === 'track' || biome === 'arcade' || biome === 'sky' ? 0.38 : 0.62 });
    const deep = biome === 'canyon' || biome === 'arcade' || biome === 'kitchen';
    if (gap) {
      this.ribbon(NEAR_Z, gap.z0, (z) => -lane.halfAt(z), (z) => lane.halfAt(z), 0, deep, mat);
      this.ribbon(gap.z1, FAR_Z, (z) => -lane.halfAt(z), (z) => lane.halfAt(z), 0, deep, mat);
      [this.hinge, this.bridgeSign] = this.buildDrawbridge(gap.z0, gap.z1, gap.hp);
    } else this.ribbon(NEAR_Z, FAR_Z, (z) => -lane.halfAt(z), (z) => lane.halfAt(z), 0, deep, mat);

    for (const b of level.boosts) {
      const rails = new MeshStandardMaterial({ map: railTexture(), roughness: 0.6 });
      this.ribbon(b.z0, b.z1, (z) => Math.max(b.u0 + 0.2, -lane.halfAt(z) + 0.2), (z) => Math.min(b.u1 - 0.2, lane.halfAt(z) - 0.2), 0.03, false, rails, 5);
    }

    this.buildFences(look);
    this.buildChest();
    if (biome === 'river') this.buildSticks();
    if (biome === 'canyon') this.buildCanyon();
    if (biome === 'track') this.buildRailway();
    if (biome === 'attic') this.buildAttic();
    if (biome === 'kitchen') this.buildKitchen();
    if (biome === 'arcade') this.buildArcade();
    if (biome === 'moon') this.buildMoon();
    if (biome === 'sky') this.buildSky();

    // Catches live shadows on top of the baked desk picture.
    const catcher = new Mesh(new PlaneGeometry(40, 66), new ShadowMaterial({ color: biome === 'sky' ? '#1c5c96' : '#3a1c08', opacity: biome === 'sky' ? 0.16 : 0.38 }));
    catcher.rotation.x = -Math.PI / 2;
    catcher.position.set(0, 0.04, -21);
    catcher.receiveShadow = true;
    this.root.add(catcher);
  }

  /** A strip that follows the lane between two edges, with side skirts that give it thickness. */
  private ribbon(z0: number, z1: number, left: (z: number) => number, right: (z: number) => number, lift: number, deep: boolean, material: MeshStandardMaterial, tile = 8) {
    const n = Math.max(2, Math.round((z0 - z1) / 0.5));
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= n; i++) {
      const z = z0 + ((z1 - z0) * i) / n;
      const y = this.lane.y(z) + lift;
      const base = lift ? y : deep ? 0 : y - 0.45;
      const l = this.lane.x(left(z), z);
      const r = this.lane.x(right(z), z);
      pos.push(l, y, z, r, y, z, l, y, z, l, base, z, r, y, z, r, base, z);
      const v = -z / tile;
      const d = (y - base) / tile;
      uv.push(0, v, 1, v, 0.02, v, 0.02 + d, v, 0.98, v, 0.98 - d, v);
      if (i === n) break;
      const a = i * 6;
      index.push(a, a + 1, a + 6, a + 1, a + 7, a + 6);
      if (!lift) index.push(a + 2, a + 8, a + 3, a + 8, a + 9, a + 3, a + 4, a + 5, a + 10, a + 5, a + 11, a + 10);
    }
    if (!lift) {
      // Close both ends.
      for (const [i, flip] of [[0, false], [n, true]] as const) {
        const a = i * 6;
        const b = pos.length / 3;
        for (const k of [2, 3, 4, 5]) {
          pos.push(...pos.slice((a + k) * 3, (a + k) * 3 + 3));
          uv.push(k < 4 ? 0 : 1, k % 2 ? 0 : 0.2);
        }
        index.push(...(flip ? [b, b + 2, b + 1, b + 2, b + 3, b + 1] : [b, b + 1, b + 2, b + 2, b + 1, b + 3]));
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const m = new Mesh(g, material);
    m.receiveShadow = true;
    m.castShadow = !lift;
    this.root.add(m);
  }

  private buildFences(look: Look) {
    const spots: { from: Vector3; to: Vector3; color: string }[] = [];
    const line = (u: (z: number) => number, z0: number, z1: number, colors: string[]) => {
      const n = Math.max(1, Math.round(z0 - z1));
      for (let i = 0; i < n; i++) {
        const a = z0 + ((z1 - z0) * i) / n;
        const b = z0 + ((z1 - z0) * (i + 1)) / n;
        const p = (z: number) => new Vector3(this.lane.x(u(z), z), this.lane.y(z), z);
        spots.push({ from: p(a), to: p(b), color: colors[i % colors.length] });
      }
    };
    const gap = this.level.drawbridge;
    for (const s of [-1, 1]) {
      const edge = (z: number) => s * (this.lane.halfAt(z) - 0.02);
      if (gap) {
        line(edge, 3, gap.z0, look.fence);
        line(edge, gap.z1, SPAWN_Z + 1, look.fence);
      } else line(edge, 3, SPAWN_Z + 1, look.fence);
    }
    for (const w of this.level.walls) line(() => w.u, w.z0, w.z1, [look.wall, look.fence[0]]);

    const brick = new Kit().brick(0.4, 0.55, 0.985, '#ffffff', 0, 0, 0, { pitch: 0.46, bevel: 0.05 }).build();
    const mesh = new InstancedMesh(brick, plastic, spots.length);
    const m = new Matrix4();
    const q = new Quaternion();
    const s = new Vector3();
    const c = new Color();
    spots.forEach(({ from, to, color }, i) => {
      const d = to.clone().sub(from);
      const len = d.length();
      m.compose(from.clone().add(to).multiplyScalar(0.5), q.setFromUnitVectors(forward, d.normalize().negate()), s.set(1, 1, len));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(color));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.root.add(mesh);

    // Studded posts mark where the side lanes begin and end.
    this.solid((k) => {
      for (const w of this.level.walls)
        for (const z of [w.z0, w.z1]) {
          const x = this.lane.x(w.u, z);
          const y = this.lane.y(z);
          k.brick(0.62, 0.9, 0.62, '#ffc91f', x, y, z, { pitch: 0.31 });
          k.brick(0.46, 0.35, 0.46, '#f23a36', x, y + 0.9, z, { pitch: 0.46 });
        }
    });
  }

  private solid(build: (k: Kit) => void, material: typeof plastic | typeof matte = plastic, parent: Object3D = this.root) {
    const k = new Kit();
    build(k);
    const m = new Mesh(k.build(), material);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /** The open toy chest the monsters climb out of. */
  private buildChest() {
    const y = this.lane.y(SPAWN_Z);
    const x = this.lane.x(0, SPAWN_Z);
    const half = this.lane.halfAt(SPAWN_Z);
    const g = new Group();
    g.position.set(x, 0, SPAWN_Z);
    this.root.add(g);
    const w = half * 2 + 1;
    this.solid((k) => {
      k.brick(w, 0.12, 4.4, '#3a1f4d', 0, y + 0.02, -1.6, { pitch: 0, bevel: 0.02 });
      for (const s of [-1, 1]) {
        k.brick(0.5, 2.6 + y, 5, '#d9893f', (s * w) / 2, 0, -1.5, { pitch: 0, bevel: 0.1 });
        k.brick(0.56, 0.5, 5.1, '#ffcf2e', (s * w) / 2, y + 1.3, -1.5, { pitch: 0, bevel: 0.1 });
      }
      k.brick(w + 0.5, 3 + y, 0.5, '#c97a34', 0, 0, -4, { pitch: 0, bevel: 0.1 });
      const n = 5;
      for (let i = 0; i < n; i++) k.brick((w + 0.4) / n - 0.06, 3.4, 0.45, i % 2 ? '#ffe2a8' : '#e8564a', (i / (n - 1) - 0.5) * (w * 0.8), y + 2.6, -4.9, { pitch: 0, bevel: 0.1, rx: -0.55 });
    }, matte, g);
  }

  private buildSticks() {
    const stick = new Kit();
    stick.brick(11.4, 0.14, 0.72, '#ffffff', 0, -0.14, 0, { pitch: 0, bevel: 0.05 });
    for (const s of [-1, 1]) stick.cylinder(0.36, 0.36, 0.14, '#ffffff', { x: s * 5.7, y: -0.07 }, 18);
    const n = 56;
    const mesh = new InstancedMesh(stick.build(), matte, n);
    const r = rng(8);
    const m = new Matrix4();
    const q = new Quaternion();
    const c = new Color();
    for (let i = 0; i < n; i++) {
      const z = 3.6 - i * 0.86;
      const half = this.lane.halfAt(z);
      m.compose(new Vector3((r() - 0.5) * 0.3, this.lane.y(z) - 0.01, z), q.setFromAxisAngle(new Vector3(0, 1, 0), (r() - 0.5) * 0.03), new Vector3((half + 0.45) / 5.9, 1, 1));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set('#f0cd94').offsetHSL(0, 0, (r() - 0.5) * 0.1));
    }
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    // Stacked-brick piers stand in the river.
    this.solid((k) => {
      for (const z of [-9, -18, -27])
        for (const s of [-1, 1]) {
          const top = this.lane.y(z) - 0.2;
          for (let y = 0, i = 0; y < top; y += 0.5, i++) k.brick(1.1, Math.min(0.5, top - y), 1.5, i % 2 ? '#ffffff' : '#ff7a5c', s * (this.lane.halfAt(z) + 0.3), y, z, { pitch: 0.5 });
        }
    });
  }

  private buildCanyon() {
    const r = rng(23);
    const tones = ['#ecc48e', '#e0a765', '#f3d6a6', '#d98f55', '#e8745a', '#58a99c'];
    this.solid((k) => {
      for (const s of [-1, 1])
        for (let z = 1; z > -44; z -= 2.6) {
          const h = this.lane.y(z);
          const outer = this.lane.halfAt(z);
          const tier = h + 0.5 + Math.abs(Math.sin(z * 0.33 + s)) * 1.7;
          if (z > -6 || z < -11.5) k.brick(1.9, tier, 2.5, tones[Math.floor(r() * 6)], s * (outer + 1.25), 0, z, { pitch: 0, bevel: 0.14 });
          k.brick(2.1, tier * 0.55 + r(), 2.5, tones[Math.floor(r() * 6)], s * (outer + 3.3), 0, z + r() * 0.5, { pitch: 0, bevel: 0.14 });
          if (r() > 0.55) k.cylinder(0.62, 0.62, 1.4, tones[4 + Math.floor(r() * 2)], { x: s * (outer + 3.3), y: tier * 0.55 + 1.5, z }, 20);
        }
    }, matte);
  }

  private buildRailway() {
    const lane = this.lane;
    const rails = new MeshStandardMaterial({ map: railTexture(), roughness: 0.6 });
    this.ribbon(NEAR_Z, SPAWN_Z, (z) => lane.halfAt(z) + 0.55, (z) => lane.halfAt(z) + 2.05, -0.38, false, rails, 4);
    this.train = buildTrain();
    this.root.add(this.train.root);
    this.solid((k) => {
      for (const z of [3.6, SPAWN_Z + 0.6]) {
        const x = lane.x(lane.halfAt(z) + 1.3, z);
        for (const s of [-1, 1]) k.brick(0.6, 2.3, 1.6, s > 0 ? '#e8745a' : '#58a99c', x + s * 1.15, 0, z, { pitch: 0, bevel: 0.1 });
        k.brick(3.1, 0.7, 1.8, '#f4b73a', x, 2.3, z, { pitch: 0, bevel: 0.1 });
      }
    }, matte);
  }

  /** Cardboard box stacks and leaning glow sticks along the attic zig-zag. */
  private buildAttic() {
    const r = rng(41);
    const boxes = ['#c9854a', '#e8c28a', '#a86a38', '#f0d4a4'];
    const sticks = ['#7CFC9A', '#FF6AD5', '#54cdfa', '#ffcf2e'];
    this.solid((k) => {
      for (const s of [-1, 1])
        for (let z = 2; z > -44; z -= 5.2) {
          const outer = this.lane.halfAt(z);
          const x = s * (outer + 1.7 + r() * 0.4);
          const y0 = this.lane.y(z);
          let y = 0;
          const tiers = 2 + (Math.abs(z / 5) | 0) % 2;
          for (let t = 0; t < tiers; t++) {
            const h = 1.1 + r() * 0.45;
            k.brick(1.8 - t * 0.15, h, 2.1, boxes[(t + Math.floor(r() * 4)) % 4], x, y, z + (r() - 0.5) * 0.4, { pitch: 0, bevel: 0.1, ry: (r() - 0.5) * 0.25 });
            y += h;
          }
          if (r() > 0.4) {
            const c = sticks[Math.floor(r() * sticks.length)];
            k.cylinder(0.14, 0.14, 2.8 + r(), c, { x: x + s * 0.9, y: y0 + 1.4, z: z + 0.6, rz: s * (0.35 + r() * 0.4) }, 10);
          }
        }
      // Soft loft beams over the far chest.
      for (const s of [-1, 1]) k.brick(0.55, 0.45, 18, '#8d5a30', s * 6.5, 4.2, -28, { pitch: 0, bevel: 0.08 });
      k.brick(14, 0.4, 0.55, '#8d5a30', 0, 4.4, -20, { pitch: 0, bevel: 0.08 });
    }, matte);
  }

  /** Pancake stacks, milk cartons and spoons stand along the counter. */
  private buildKitchen() {
    const r = rng(57);
    this.solid((k) => {
      for (const s of [-1, 1])
        for (let z = 0, i = 0; z > -44; z -= 5.4, i++) {
          const x = s * (this.lane.halfAt(z) + 2.1);
          const kind = (i + (s > 0 ? 1 : 0)) % 3;
          if (kind === 0) {
            k.cylinder(1.75, 1.5, 0.18, '#ffffff', { x, y: 0.1, z }, 30);
            const n = 4 + Math.floor(r() * 3);
            for (let j = 0; j < n; j++) k.cylinder(1.3, 1.3, 0.3, j % 2 ? '#e9ad5c' : '#d48a3a', { x: x + (r() - 0.5) * 0.2, y: 0.36 + j * 0.32, z: z + (r() - 0.5) * 0.2 }, 26);
            k.brick(0.6, 0.25, 0.6, '#ffe680', x, 0.2 + n * 0.32, z, { pitch: 0, ry: r() * 2 });
          } else if (kind === 1) {
            const c = ['#54a8e0', '#ff7f9f', '#62bd72'][Math.floor(r() * 3)];
            k.brick(1.5, 2.3, 1.5, '#ffffff', x, 0, z, { pitch: 0, bevel: 0.08 });
            k.brick(1.54, 0.8, 1.54, c, x, 0.7, z, { pitch: 0, bevel: 0.04 });
            for (const d of [-1, 1]) k.brick(1.5, 0.12, 1, c, x, 2.5, z + d * 0.36, { pitch: 0, bevel: 0.03, rx: d * 0.75 });
            k.brick(1.5, 0.4, 0.12, '#ffffff', x, 2.85, z, { pitch: 0, bevel: 0.03 });
          } else {
            // A bowl of berries.
            k.cylinder(1.5, 0.85, 1, '#ffb347', { x, y: 0.5, z }, 30);
            for (let j = 0; j < 9; j++) {
              const a = j * 2.4;
              k.add(new SphereGeometry(0.36, 10, 8), j % 3 ? '#d8324a' : '#4c5fd0', { x: x + Math.cos(a) * 0.3 * Math.sqrt(j), y: 1.1, z: z + Math.sin(a) * 0.3 * Math.sqrt(j) });
            }
          }
        }
    }, matte);
  }

  /** Cabinet rails with score lamps, and slingshots at the near corners. */
  private buildArcade() {
    const lamps = ['#ff4fa0', '#ffcf2e', '#54cdfa', '#7CFC9A'];
    this.solid((k) => {
      for (const s of [-1, 1])
        for (let z = 2.5, i = 0; z > -44; z -= 1.7, i++) {
          const x = s * (this.lane.halfAt(z) + 1);
          const top = this.lane.y(z) + 0.7;
          k.brick(1.3, top, 1.72, i % 2 ? '#5a3fa8' : '#6a4cc0', x, 0, z, { pitch: 0, bevel: 0.05 });
          k.cylinder(0.3, 0.3, 0.22, lamps[i % 4], { x, y: top + 0.1, z }, 16);
        }
    });
    // A marquee behind the chest.
    const y = this.lane.y(SPAWN_Z);
    this.solid((k) => {
      for (const s of [-1, 1]) k.brick(0.7, y + 5.2, 0.7, '#3d2a7a', s * 8.6, 0, SPAWN_Z - 5.6, { pitch: 0 });
      for (let i = 0; i < 9; i++) k.cylinder(0.42, 0.42, 0.3, lamps[i % 4], { x: -7 + i * 1.75, y: y + 5.5, z: SPAWN_Z - 5.2, rx: Math.PI / 2 }, 18);
      k.brick(17.6, 1.7, 0.5, '#ff4fa0', 0, y + 4.6, SPAWN_Z - 5.6, { pitch: 0.55 });
    });
  }

  /** Struts hold the track over the rug; little rockets, flags and moon rocks line it. */
  private buildMoon() {
    const r = rng(71);
    this.solid((k) => {
      for (let z = 1; z > -44; z -= 5)
        for (const s of [-1, 1]) {
          const x = this.lane.x(s * (this.lane.halfAt(z) - 0.6), z);
          const h = this.lane.y(z) - 0.4;
          k.cylinder(0.24, 0.24, h, '#aeb9c9', { x, y: h / 2, z }, 12);
          k.cylinder(0.7, 0.8, 0.2, '#ffcf2e', { x, y: 0.1, z }, 18);
        }
      for (const s of [-1, 1])
        for (let z = -2, i = 0; z > -44; z -= 6.2, i++) {
          const x = this.lane.x(s * (this.lane.halfAt(z) + 2), z);
          const kind = (i + (s > 0 ? 2 : 0)) % 3;
          if (kind === 0) {
            k.cylinder(0.75, 0.85, 2.2, '#ffffff', { x, y: 1.5, z }, 22);
            k.cylinder(0, 0.75, 1.2, '#e8453c', { x, y: 3.2, z }, 22);
            k.cylinder(0.32, 0.32, 0.1, '#54cdfa', { x, y: 1.9, z: z + 0.8, rx: Math.PI / 2 }, 16);
            for (let j = 0; j < 3; j++) k.brick(0.2, 1, 0.9, '#2f7df6', x + Math.sin(j * 2.1) * 0.95, 0.1, z + Math.cos(j * 2.1) * 0.95, { pitch: 0, ry: j * 2.1 });
          } else if (kind === 1) {
            for (let j = 0; j < 4; j++) k.brick(0.8 + r(), 0.6 + r() * 0.9, 0.8 + r(), ['#b6bfd4', '#98a3bf', '#d3daea'][j % 3], x + (r() - 0.5) * 1.6, 0, z + (r() - 0.5) * 1.8, { pitch: 0, bevel: 0.18, ry: r() * 3 });
          } else {
            // A ringed planet on a stand.
            k.cylinder(0.12, 0.5, 1.4, '#aeb9c9', { x, y: 0.7, z }, 12);
            k.add(new SphereGeometry(0.95, 22, 16), ['#ffb04a', '#7d8bff', '#62d0b0'][i % 3], { x, y: 2.2, z });
            k.add(new TorusGeometry(1.4, 0.12, 8, 36), '#ffe9b8', { x, y: 2.2, z, rx: 1.2, ry: 0.3 });
          }
        }
    });
  }

  /** Aerial sky-island scenery: fluffy brick clouds, floating golden rings, colorful hot-air balloons, tiny brick planes & a rainbow arch. */
  private buildSky() {
    this.solid((k) => {
      // Brick rainbow arch floating off the left edge of the lane.
      const rbZ = -19;
      const rbX = this.lane.x(-this.lane.halfAt(rbZ) - 3.6, rbZ);
      const bands = ['#f23a36', '#ff9d14', '#ffcf2e', '#3cb962', '#2f9df6'];
      bands.forEach((col, bi) => {
        const rad = 2.6 - bi * 0.28;
        for (let a = 0; a <= 8; a++) {
          const ang = (a / 8) * Math.PI;
          k.brick(0.45, 0.36, 0.55, col, rbX + Math.cos(ang) * rad, 1.6 + Math.sin(ang) * rad, rbZ, { pitch: 0, rz: ang - Math.PI / 2 });
        }
      });
      k.brick(1.9, 0.7, 1.2, '#ffffff', rbX - 2.3, 1.25, rbZ, { pitch: 0.45 });
      k.brick(1.9, 0.7, 1.2, '#ffffff', rbX + 2.3, 1.25, rbZ, { pitch: 0.45 });

      // Side floating clouds, golden rings, tiny hot-air balloons & mini propeller planes.
      const zs = [-7, -15, -24, -33, -40];
      for (const s of [-1, 1]) {
        zs.forEach((z, i) => {
          const x = this.lane.x(s * (this.lane.halfAt(z) + 2.7 + (i % 2) * 1.1), z);
          const cy = 0.8 + ((i + (s > 0 ? 1 : 0)) % 3) * 0.75;
          // Brick cloud puff
          k.brick(2.8, 0.75, 1.9, '#ffffff', x, cy, z, { pitch: 0.48 });
          k.brick(1.8, 0.7, 1.4, '#eef8ff', x - s * 0.45, cy + 0.65, z + 0.1, { pitch: 0.48 });
          if (i === 1 && s > 0) {
            // Floating golden crystal ring
            k.add(new TorusGeometry(1.05, 0.16, 8, 28), '#ffd02e', { x, y: cy + 2.2, z, ry: 0.4 });
          } else if (i === 3 && s < 0) {
            k.add(new TorusGeometry(0.95, 0.15, 8, 28), '#ffd02e', { x, y: cy + 2.0, z, ry: -0.35 });
          } else if (i === 2 && s > 0) {
            // Tiny colorful brick hot-air balloon
            k.brick(0.65, 0.55, 0.65, '#c78c4e', x, cy + 1.1, z, { pitch: 0.35 });
            k.add(new SphereGeometry(1.15, 18, 14), '#ff5f7e', { x, y: cy + 2.9, z });
            k.add(new TorusGeometry(1.12, 0.12, 8, 24), '#ffcf2e', { x, y: cy + 2.9, z, rx: Math.PI / 2 });
          } else if (i === 0 && s > 0) {
            // Tiny brick propeller glider
            k.brick(0.45, 0.38, 1.5, '#ffffff', x, cy + 1.55, z, { pitch: 0, ry: -0.5 });
            k.brick(1.8, 0.16, 0.45, '#54cdfa', x, cy + 1.68, z, { pitch: 0, ry: -0.5 });
            k.brick(0.65, 0.12, 0.12, '#ffcf2e', x - 0.35, cy + 1.62, z - 0.65, { pitch: 0, ry: -0.5 });
          }
        });
      }
    });
  }

  private buildDrawbridge(z0: number, z1: number, hp: number) {
    const len = z0 - z1 + 0.2;
    const half = this.lane.halfAt(z0);
    const hinge = new Group();
    hinge.position.set(this.lane.x(0, z0), this.lane.y(z0), z0);
    hinge.rotation.x = Math.PI / 2 - 0.12;
    this.root.add(hinge);
    this.solid((k) => {
      const n = 5;
      for (let i = 0; i < n; i++) k.brick(half * 2 - 0.1, 0.22, len / n - 0.05, i % 2 ? '#e6a55c' : '#f0c184', 0, -0.22, -((i + 0.5) * len) / n, { pitch: 0, bevel: 0.05 });
      for (const s of [-1, 1]) k.brick(0.35, 0.12, len, '#e8453c', s * (half - 0.5), 0, -len / 2, { pitch: 0.35 });
    }, matte, hinge);
    const [c, ctx] = canvas(256, 256);
    ctx.fillStyle = '#ffe9c4';
    ctx.beginPath();
    ctx.roundRect(18, 18, 220, 220, 44);
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#e8453c';
    ctx.stroke();
    drawGlyphs(ctx, String(hp), 128, 128, 150, '#40210d');
    const sign = new Mesh(new PlaneGeometry(2.6, 2.6), new MeshStandardMaterial({ map: texture(c), transparent: true, roughness: 0.5 }));
    sign.rotation.x = -Math.PI / 2;
    sign.position.set(0, 0.06, -len * 0.55);
    hinge.add(sign);
    return [hinge, sign] as const;
  }

  setBridge(hp: number) {
    const map = (this.bridgeSign!.material as MeshStandardMaterial).map!;
    const ctx = (map.image as HTMLCanvasElement).getContext('2d')!;
    ctx.fillStyle = '#ffe9c4';
    ctx.fillRect(40, 40, 176, 176);
    drawGlyphs(ctx, String(Math.max(0, hp)), 128, 128, 150, '#40210d');
    map.needsUpdate = true;
  }

  openBridge() {
    this.bridgeOpen = true;
    this.bridgeSign!.visible = false;
  }

  update(dt: number, t: number) {
    if (this.hinge && this.bridgeOpen) this.hinge.rotation.x += (0 - this.hinge.rotation.x) * Math.min(1, dt * 9);
    if (this.train) {
      const { cars } = this.train;
      const len = NEAR_Z - SPAWN_Z;
      cars.forEach((car, i) => {
        const z = NEAR_Z - ((t * 5 + 40 - i * 2.1) % len);
        car.position.set(this.lane.x(this.lane.halfAt(z) + 1.3, z), 0.16 + Math.abs(Math.sin(t * 16 + i)) * 0.03, z);
        car.rotation.y = Math.atan(this.lane.slopeAt(z));
        car.visible = z < 3.6 && z > SPAWN_Z + 0.6;
      });
    }
  }
}
