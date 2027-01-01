import type { LaneShape } from './LevelData';

export const CANNON_Z = 0;
/** Monsters climb out of the toy chest here. */
export const SPAWN_Z = -44;
export const NEAR_Z = 4;
export const FAR_Z = -47;

const STEP = 0.25;
const COUNT = Math.round((NEAR_Z - FAR_Z) / STEP) + 2;

/**
 * Everything is simulated in lane space: u is the distance off the centre line, z the distance along it.
 * The lane bends and climbs only when a position is mapped to the world, through these tables.
 */
export class Lane {
  readonly center = new Float32Array(COUNT);
  readonly slope = new Float32Array(COUNT);
  readonly height = new Float32Array(COUNT);
  readonly half = new Float32Array(COUNT);

  constructor(shape: LaneShape) {
    for (let i = 0; i < COUNT; i++) {
      const z = NEAR_Z - i * STEP;
      this.center[i] = shape.center?.(z) ?? 0;
      this.height[i] = shape.height?.(z) ?? 0.5;
      this.half[i] = shape.half(z);
    }
    for (let i = 0; i < COUNT; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(COUNT - 1, i + 1);
      this.slope[i] = (this.center[a] - this.center[b]) / ((b - a) * STEP);
    }
  }

  private at(table: Float32Array, z: number) {
    const f = Math.min(COUNT - 1.001, Math.max(0, (NEAR_Z - z) / STEP));
    const i = f | 0;
    return table[i] + (table[i + 1] - table[i]) * (f - i);
  }

  x(u: number, z: number) {
    return u + this.at(this.center, z);
  }
  y(z: number) {
    return this.at(this.height, z);
  }
  halfAt(z: number) {
    return this.at(this.half, z);
  }
  /** Sideways drift of the centre line per unit of z. */
  slopeAt(z: number) {
    return this.at(this.slope, z);
  }
}
