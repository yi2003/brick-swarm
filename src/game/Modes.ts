/** On-the-fly cannon / troop modes — each trades rate for power, width or durability. */
export type ModeId = 'standard' | 'spread' | 'shield' | 'bomber';

export interface ModeDef {
  id: ModeId;
  /** Short HUD label. */
  label: string;
  /** One-line trade-off for toast / title. */
  blurb: string;
  hotkey: string;
  /** Accent used by HUD button and brick tint. */
  color: string;
  /** Base shots per second (before barrels / drum / upgrades). */
  rate: number;
  /** Bricks spawned per trigger. */
  count: number;
  /** Lateral spacing across the fan. */
  spread: number;
  /** Starting HP of each brick. */
  hp: number;
  /** 0 rapid, 1 shield tank, 2 bomber/pierce. */
  troop: 0 | 1 | 2;
  /** Extra lateral kick so the fan fans out. */
  fan: number;
  /** Bomber blast radius in lane units (0 = none). */
  blast: number;
  /** HP the blast takes off each monster inside it. Gates copy bombers, so every copy gets its own blast. */
  blastDamage: number;
  /** How many enemies a brick can pass through before dying. */
  pierce: number;
}

/**
 * Base shots/sec are deliberately slow so swarm size comes from gates, not spam.
 * Gates copy a brick with its hp and blast, so compare modes by hp per second: Rapid 4, Spread 4.2, Shield 4.5,
 * Bomber 2.7 plus its blasts. Keep them close, or one mode wins every level on its own.
 */
export const MODES: ModeDef[] = [
  {
    id: 'standard',
    label: 'Rapid',
    blurb: 'Steady stream — aim the gates to grow',
    hotkey: 'Q',
    color: '#1fa9ee',
    rate: 4.0,
    count: 1,
    spread: 0,
    hp: 1,
    troop: 0,
    fan: 0,
    blast: 0,
    blastDamage: 0,
    pierce: 0,
  },
  {
    id: 'spread',
    label: 'Spread',
    blurb: 'Wide fan — cover dual gates, slower cadence',
    hotkey: 'W',
    color: '#3cb962',
    rate: 1.4,
    count: 3,
    spread: 1.45,
    hp: 1,
    troop: 0,
    fan: 2.2,
    blast: 0,
    blastDamage: 0,
    pierce: 0,
  },
  {
    id: 'shield',
    label: 'Shield',
    blurb: 'Heavy tanks — soak boss slams & brutes',
    hotkey: 'E',
    color: '#f0c420',
    rate: 1.5,
    count: 1,
    spread: 0,
    hp: 3,
    troop: 1,
    fan: 0,
    blast: 0,
    blastDamage: 0,
    pierce: 0,
  },
  {
    id: 'bomber',
    label: 'Bomber',
    blurb: 'Piercing blast bricks — crack clusters & shields',
    hotkey: 'T',
    color: '#e8453c',
    rate: 1.35,
    count: 1,
    spread: 0,
    hp: 2,
    troop: 2,
    fan: 0,
    blast: 1.3,
    blastDamage: 2,
    pierce: 1,
  },
];

/** Hard ceiling on trigger rate after drum / cards / boost strips (per mode). */
export const FIRE_RATE_CAP: Record<ModeId, number> = {
  standard: 5.8,
  spread: 3.0,
  shield: 2.2,
  bomber: 2.5,
};

export const MODE_BY_ID = Object.fromEntries(MODES.map((m) => [m.id, m])) as Record<ModeId, ModeDef>;

export const MODE_HOTKEYS: Record<string, ModeId> = {
  KeyQ: 'standard',
  KeyW: 'spread',
  KeyE: 'shield',
  KeyT: 'bomber',
};
