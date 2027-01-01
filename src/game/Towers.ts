import { Group, Mesh } from 'three';
import type { Object3D } from 'three';
import { Kit } from './Kit';
import { HpBar, plastic } from './ToyModels';

export interface TowerDef {
  u: number;
  z: number;
  hp: number;
  /** Extra monsters released while the tower stands. */
  reinforce: number;
  /** Seconds between reinforce pulses. */
  every: number;
  scale?: number;
}

export interface OutpostTower {
  def: TowerDef;
  hp: number;
  model: Object3D;
  bar: HpBar;
  next: number;
  alive: boolean;
  hurt: number;
}

function part(parent: Group, build: (k: Kit) => void) {
  const k = new Kit();
  build(k);
  const mesh = new Mesh(k.build(), plastic);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Chunky enemy brick outpost — stacked fortress with warning studs. */
export function buildOutpost(scale = 1): Group {
  const g = new Group();
  part(g, (k) => {
    const s = scale;
    k.brick(2.4 * s, 0.45 * s, 2.4 * s, '#5b2a9a', 0, 0.22 * s, 0, { pitch: 0.35 });
    k.brick(2.0 * s, 1.1 * s, 2.0 * s, '#8a4fd0', 0, 0.95 * s, 0, { pitch: 0.4 });
    k.brick(1.55 * s, 0.85 * s, 1.55 * s, '#ff7a14', 0, 1.85 * s, 0, { pitch: 0.45 });
    k.brick(1.1 * s, 0.7 * s, 1.1 * s, '#f23a36', 0, 2.55 * s, 0, { pitch: 0.5 });
    // Corner battlements.
    for (const [x, z] of [
      [-0.85, -0.85],
      [0.85, -0.85],
      [-0.85, 0.85],
      [0.85, 0.85],
    ] as const) {
      k.brick(0.45 * s, 0.55 * s, 0.45 * s, '#ffcf2e', x * s, 3.05 * s, z * s, { pitch: 0.35 });
    }
    k.brick(0.55 * s, 0.35 * s, 0.55 * s, '#ffffff', 0, 3.35 * s, 0, { pitch: 0.4 });
  });
  g.scale.setScalar(1);
  return g;
}

export function makeTower(def: TowerDef): OutpostTower {
  const scale = def.scale ?? 1;
  const model = buildOutpost(scale);
  const bar = new HpBar(def.hp, 3.8 * scale);
  // First reinforce waits much longer so the player can build a gate swarm before the outpost dumps.
  return { def, hp: def.hp, model, bar, next: def.every * 2.6, alive: true, hurt: 0 };
}
