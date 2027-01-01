import { AdditiveBlending, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, RingGeometry, PlaneGeometry } from 'three';
import type { ColorRepresentation } from 'three';
import { Kit } from './Kit';
import { canvas, texture } from './Textures';
import { plastic } from './ToyModels';

const MAX = 2400;
const GRAVITY = 24;

interface Wave {
  mesh: Mesh<RingGeometry | PlaneGeometry, MeshBasicMaterial>;
  age: number;
  life: number;
  size: number;
}

/** Pooled bouncing mini-bricks plus a few expanding rings and flashes. */
export class VFX {
  readonly group = new Group();
  /** Camera shake strength, 0..1; the game reads it every frame. */
  shake = 0;
  private readonly mesh: InstancedMesh;
  private readonly p = new Float32Array(MAX * 3);
  private readonly v = new Float32Array(MAX * 3);
  private readonly axis = new Float32Array(MAX * 3);
  private readonly turn = new Float32Array(MAX * 2);
  private readonly size = new Float32Array(MAX);
  private readonly life = new Float32Array(MAX);
  private readonly floor = new Float32Array(MAX);
  private next = 0;
  private live = 0;
  private readonly rings: Wave[] = [];
  private readonly flashes: Wave[] = [];
  private readonly color = new Color();
  private readonly palette = new Map<ColorRepresentation, Color>();

  constructor() {
    const brick = new Kit().brick(1, 0.6, 0.6, '#ffffff', 0, -0.3, 0, { cheap: true, pitch: 0.5 }).build();
    this.mesh = new InstancedMesh(brick, plastic, MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3).setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.group.add(this.mesh);
    const [c, ctx] = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.35, '#b0b0b0');
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const glow = texture(c);
    const pool = (list: Wave[], n: number, geometry: RingGeometry | PlaneGeometry, flat: boolean) => {
      for (let i = 0; i < n; i++) {
        const mesh = new Mesh(geometry, new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
        if (flat) mesh.rotation.x = -Math.PI / 2;
        else {
          // Faces the camera, whose pitch barely changes.
          mesh.rotation.x = -0.97;
          mesh.material.map = glow;
        }
        mesh.visible = false;
        mesh.renderOrder = 8;
        this.group.add(mesh);
        list.push({ mesh, age: 1, life: 1, size: 1 });
      }
    };
    pool(this.rings, 12, new RingGeometry(0.78, 1, 48), true);
    pool(this.flashes, 14, new PlaneGeometry(2.6, 2.6), false);
  }

  clear() {
    this.life.fill(0);
    this.live = 0;
    this.mesh.count = 0;
    for (const w of [...this.rings, ...this.flashes]) w.mesh.visible = false;
  }

  /** Throws n mini-bricks out of a point; floor is the height they bounce on. */
  burst(x: number, y: number, z: number, n: number, colors: ColorRepresentation[], speed: number, size: number, floor: number, life = 1) {
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const a = Math.random() * 6.283;
      const s = speed * (0.35 + Math.random() * 0.8);
      this.p.set([x, y, z], i * 3);
      this.v.set([Math.cos(a) * s, speed * (0.5 + Math.random() * 0.9), Math.sin(a) * s], i * 3);
      const h = Math.random() * 2 - 1;
      const b = Math.random() * 6.283;
      const c = Math.sqrt(1 - h * h);
      this.axis.set([c * Math.cos(b), h, c * Math.sin(b)], i * 3);
      this.turn[i * 2] = Math.random() * 6;
      this.turn[i * 2 + 1] = (Math.random() - 0.5) * 24;
      this.size[i] = size * (0.65 + Math.random() * 0.7);
      this.life[i] = life * (0.6 + Math.random() * 0.6);
      this.floor[i] = floor;
      const key = colors[(Math.random() * colors.length) | 0];
      let col = this.palette.get(key);
      if (!col) this.palette.set(key, (col = new Color(key)));
      this.mesh.instanceColor!.setXYZ(i, col.r, col.g, col.b);
    }
    this.live = Math.max(this.live, this.next, n);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  private wave(list: Wave[], x: number, y: number, z: number, size: number, life: number, color: ColorRepresentation) {
    const w = list.reduce((a, b) => (b.age / b.life > a.age / a.life ? b : a));
    w.age = 0;
    w.life = life;
    w.size = size;
    w.mesh.position.set(x, y, z);
    w.mesh.material.color.copy(this.color.set(color));
    w.mesh.visible = true;
  }

  ring(x: number, y: number, z: number, size: number, life: number, color: ColorRepresentation) {
    this.wave(this.rings, x, y, z, size, life, color);
  }

  flash(x: number, y: number, z: number, size: number, color: ColorRepresentation) {
    this.wave(this.flashes, x, y, z, size, 0.22, color);
  }

  update(dt: number) {
    this.shake *= Math.exp(-dt * 5);
    for (const list of [this.rings, this.flashes])
      for (const w of list) {
        if (!w.mesh.visible) continue;
        w.age += dt;
        const t = w.age / w.life;
        if (t >= 1) {
          w.mesh.visible = false;
          continue;
        }
        const e = 1 - (1 - t) ** 3;
        w.mesh.scale.setScalar(w.size * (0.15 + 0.85 * e));
        w.mesh.material.opacity = (1 - t) * 0.85;
      }

    const { p, v, axis, turn, size, life, floor } = this;
    const M = this.mesh.instanceMatrix.array as Float32Array;
    let top = 0;
    for (let i = 0; i < this.live; i++) {
      const o = i * 16;
      if (life[i] <= 0) {
        M.fill(0, o, o + 16);
        continue;
      }
      top = i + 1;
      life[i] -= dt;
      const k = i * 3;
      v[k + 1] -= GRAVITY * dt;
      p[k] += v[k] * dt;
      p[k + 1] += v[k + 1] * dt;
      p[k + 2] += v[k + 2] * dt;
      const rest = floor[i] + size[i] * 0.3;
      if (p[k + 1] < rest) {
        p[k + 1] = rest;
        v[k + 1] = Math.abs(v[k + 1]) > 1.4 ? -v[k + 1] * 0.45 : 0;
        v[k] *= 0.6;
        v[k + 2] *= 0.6;
        turn[i * 2 + 1] *= 0.45;
      }
      turn[i * 2] += turn[i * 2 + 1] * dt;
      const s = size[i] * Math.min(1, Math.max(0, life[i]) * 5);
      const a = turn[i * 2];
      const c = Math.cos(a);
      const n = Math.sin(a);
      const t = 1 - c;
      const x = axis[k];
      const y = axis[k + 1];
      const z = axis[k + 2];
      M[o] = (t * x * x + c) * s;
      M[o + 1] = (t * x * y + n * z) * s;
      M[o + 2] = (t * x * z - n * y) * s;
      M[o + 4] = (t * x * y - n * z) * s;
      M[o + 5] = (t * y * y + c) * s;
      M[o + 6] = (t * y * z + n * x) * s;
      M[o + 8] = (t * x * z + n * y) * s;
      M[o + 9] = (t * y * z - n * x) * s;
      M[o + 10] = (t * z * z + c) * s;
      M[o + 12] = p[k];
      M[o + 13] = p[k + 1];
      M[o + 14] = p[k + 2];
      M[o + 3] = M[o + 7] = M[o + 11] = 0;
      M[o + 15] = 1;
    }
    this.live = top;
    if (top === 0) this.next = 0;
    this.mesh.count = top;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, top * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
