import type { ModeId } from './Modes';

/** Mid-run power that stacks for the rest of the level. */
export interface RunMods {
  fireRate: number;
  charge: number;
  /** Extra bricks worth when a gate multiplies (added to copies). */
  gateBonus: number;
  bomberBlast: number;
  shieldHp: number;
  spreadWidth: number;
  /** Chance 0..1 to fire one bonus brick beside the volley. */
  split: number;
  /** Bricks bounce once off the side fences. */
  ricochet: boolean;
  /** Bonus damage vs boss shields / weak cores. */
  pierceBoss: number;
  /** Flat HP added to every fired brick. */
  tough: number;
  /** Champion / golem punch multiplier. */
  champion: number;
}

export function freshMods(): RunMods {
  return {
    fireRate: 1,
    charge: 1,
    gateBonus: 0,
    bomberBlast: 1,
    shieldHp: 0,
    spreadWidth: 1,
    split: 0,
    ricochet: false,
    pierceBoss: 1,
    tough: 0,
    champion: 1,
  };
}

export type UpgradeId =
  | 'rapid'
  | 'ricochet'
  | 'split'
  | 'gateBoost'
  | 'bomberBoom'
  | 'shieldUp'
  | 'chargeBoost'
  | 'spreadWide'
  | 'tough'
  | 'champPower'
  | 'corePierce';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  detail: string;
  /** Stud colour on the pick card. */
  color: string;
  /** Prefer offering this when the player is on a related mode. */
  favors?: ModeId;
  apply(m: RunMods): void;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'rapid',
    name: 'Turbo Wind-up',
    detail: '+35% fire rate',
    color: '#1fa9ee',
    favors: 'standard',
    apply: (m) => {
      m.fireRate *= 1.35;
    },
  },
  {
    id: 'ricochet',
    name: 'Ricochet Studs',
    detail: 'Bricks bounce off fences once',
    color: '#54cdfa',
    apply: (m) => {
      m.ricochet = true;
    },
  },
  {
    id: 'split',
    name: 'Split Bricks',
    detail: '25% chance of a bonus twin shot',
    color: '#7CFC9A',
    favors: 'spread',
    apply: (m) => {
      m.split = Math.min(0.55, m.split + 0.25);
    },
  },
  {
    id: 'gateBoost',
    name: 'Gate Multiplier+',
    detail: '+1 copy from every gate',
    color: '#ffc91f',
    apply: (m) => {
      m.gateBonus += 1;
    },
  },
  {
    id: 'bomberBoom',
    name: 'Bigger Boom',
    detail: '+45% bomber blast radius',
    color: '#e8453c',
    favors: 'bomber',
    apply: (m) => {
      m.bomberBlast *= 1.45;
    },
  },
  {
    id: 'shieldUp',
    name: 'Thicker Armor',
    detail: 'Shield bricks +3 HP',
    color: '#f0c420',
    favors: 'shield',
    apply: (m) => {
      m.shieldHp += 3;
    },
  },
  {
    id: 'chargeBoost',
    name: 'Champion Charge',
    detail: 'Champion ring fills 30% faster',
    color: '#ffb91a',
    apply: (m) => {
      m.charge *= 1.3;
    },
  },
  {
    id: 'spreadWide',
    name: 'Wider Fan',
    detail: 'Spread mode +40% width',
    color: '#3cb962',
    favors: 'spread',
    apply: (m) => {
      m.spreadWidth *= 1.4;
    },
  },
  {
    id: 'tough',
    name: 'Hardened ABS',
    detail: 'Every brick +1 HP',
    color: '#c9f1ff',
    favors: 'shield',
    apply: (m) => {
      m.tough += 1;
    },
  },
  {
    id: 'champPower',
    name: 'Golden Punch',
    detail: 'Champion & golem hit 40% harder',
    color: '#ffe08a',
    apply: (m) => {
      m.champion *= 1.4;
    },
  },
  {
    id: 'corePierce',
    name: 'Core Cracker',
    detail: '+60% damage to boss shields',
    color: '#ff6ad5',
    favors: 'bomber',
    apply: (m) => {
      m.pierceBoss *= 1.6;
    },
  },
];

/** Wave indices (0-based) that pause for a 3-card pick before spawning. */
export const UPGRADE_WAVES = new Set([2, 4]);

/** Pick 3 distinct upgrades, biased toward the active mode. */
export function rollUpgrades(owned: Set<UpgradeId>, mode: ModeId, rng = Math.random): UpgradeDef[] {
  const pool = UPGRADES.filter((u) => !owned.has(u.id) || u.id === 'rapid' || u.id === 'tough' || u.id === 'gateBoost' || u.id === 'split');
  const scored = pool.map((u) => ({ u, w: (u.favors === mode ? 2.4 : 1) * (0.65 + rng()) }));
  scored.sort((a, b) => b.w - a.w);
  const out: UpgradeDef[] = [];
  const seen = new Set<UpgradeId>();
  for (const { u } of scored) {
    if (seen.has(u.id)) continue;
    seen.add(u.id);
    out.push(u);
    if (out.length === 3) break;
  }
  // Rare empty pool (everything owned): refill with stackable staples.
  while (out.length < 3) {
    const u = UPGRADES[out.length % UPGRADES.length];
    if (!seen.has(u.id)) {
      seen.add(u.id);
      out.push(u);
    } else out.push(UPGRADES[(out.length * 3) % UPGRADES.length]);
  }
  return out.slice(0, 3);
}
