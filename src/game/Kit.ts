import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import type { ColorRepresentation } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** How the crowd shader moves a vertex: [mode, pivot height, amplitude]. */
export type Part = readonly [mode: number, pivotY: number, amp: number];
export const SWING = 1;
export const SPIN = 2;
export const FACE = 3;

export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** 1 lets the instance colour replace this part's own colour. */
  tint?: number;
  part?: Part;
  /** Maps the geometry's 0..1 UVs into this atlas rectangle. */
  uv?: readonly [u0: number, v0: number, u1: number, v1: number];
}

export interface BrickOptions extends Place {
  /** Distance between studs; 0 leaves the top smooth. */
  pitch?: number;
  /** Plain six-sided box instead of a bevelled one. */
  cheap?: boolean;
  bevel?: number;
}

const m4 = new Matrix4();
const m3 = new Matrix3();
const q = new Quaternion();
const e = new Euler();
const p = new Vector3();
const one = new Vector3(1, 1, 1);
const color = new Color();
const studs = new Map<string, BufferGeometry>();

function studGeometry(r: number, h: number, sides: number) {
  const key = `${r.toFixed(3)}/${h.toFixed(3)}/${sides}`;
  let g = studs.get(key);
  if (!g) {
    g = new CylinderGeometry(r * 0.96, r, h, sides, 1);
    // Drop the hidden bottom cap.
    g.setIndex(Array.from(g.index!.array).slice(0, sides * 9));
    studs.set(key, g);
  }
  return g;
}

/** Glues primitives into one vertex-coloured geometry, so a whole toy is a single draw call. */
export class Kit {
  private pos: number[] = [];
  private nor: number[] = [];
  private uvs: number[] = [];
  private col: number[] = [];
  private tint: number[] = [];
  private part: number[] = [];

  add(geo: BufferGeometry, c: ColorRepresentation, at: Place = {}) {
    e.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
    m4.compose(p.set(at.x ?? 0, at.y ?? 0, at.z ?? 0), q.setFromEuler(e), one);
    m3.getNormalMatrix(m4);
    color.set(c);
    const P = geo.attributes.position;
    const N = geo.attributes.normal;
    const U = geo.attributes.uv;
    const index = geo.index;
    const n = index ? index.count : P.count;
    const [mode, pivot, amp] = at.part ?? [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const k = index ? index.getX(i) : i;
      p.fromBufferAttribute(P, k).applyMatrix4(m4);
      this.pos.push(p.x, p.y, p.z);
      p.fromBufferAttribute(N, k).applyMatrix3(m3).normalize();
      this.nor.push(p.x, p.y, p.z);
      if (at.uv) {
        const [u0, v0, u1, v1] = at.uv;
        this.uvs.push(u0 + (u1 - u0) * U.getX(k), v0 + (v1 - v0) * U.getY(k));
      } else this.uvs.push(0.95, 0.5);
      this.col.push(color.r, color.g, color.b);
      this.tint.push(at.tint ?? 0);
      this.part.push(mode, pivot, amp);
    }
    return this;
  }

  /** A box standing on y, with molded studs on top. */
  brick(w: number, h: number, d: number, c: ColorRepresentation, x = 0, y = 0, z = 0, o: BrickOptions = {}) {
    const bevel = Math.min(o.bevel ?? 0.06, w / 3, h / 3, d / 3);
    const body = o.cheap ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, bevel);
    const at = { ...o, x, y: y + h / 2, z };
    this.add(body, c, at);
    body.dispose();
    const pitch = o.pitch ?? 0.5;
    if (pitch > 0) {
      const nx = Math.max(1, Math.round(w / pitch));
      const nz = Math.max(1, Math.round(d / pitch));
      const s = Math.min(w / nx, d / nz);
      const stud = studGeometry(s * 0.3, s * 0.2, o.cheap ? 6 : 12);
      const local = new Matrix4().makeRotationFromEuler(new Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0));
      const offset = new Vector3();
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          offset.set(((i + 0.5) / nx - 0.5) * w, h / 2 + s * 0.1, ((j + 0.5) / nz - 0.5) * d).applyMatrix4(local);
          this.add(stud, c, { ...o, x: x + offset.x, y: y + h / 2 + offset.y, z: z + offset.z });
        }
    }
    return this;
  }

  cylinder(r0: number, r1: number, h: number, c: ColorRepresentation, at: Place = {}, sides = 20) {
    const g = new CylinderGeometry(r0, r1, h, sides, 1);
    this.add(g, c, at);
    g.dispose();
    return this;
  }

  /** crowd adds the attributes the instanced crowd shader needs. */
  build(crowd = false) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    if (crowd) {
      g.setAttribute('aTint', new BufferAttribute(new Float32Array(this.tint), 1));
      g.setAttribute('aPart', new BufferAttribute(new Float32Array(this.part), 3));
    }
    g.computeBoundingSphere();
    return g;
  }
}
