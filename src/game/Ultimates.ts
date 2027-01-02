/** Selectable run ultimates — pick one, charge it from combat, fire when ready. */
export type UltId = 'summonGate' | 'rainbowRage' | 'toyUfo';

export interface UltDef {
  id: UltId;
  label: string;
  blurb: string;
  /** Compact self-explanatory icon + short label readable on mobile without hover tooltips. */
  tag: string;
  color: string;
  /** Active duration once fired (seconds). Summon Gate uses this as gate lifetime. */
  duration: number;
}

export const ULTIMATES: UltDef[] = [
  {
    id: 'summonGate',
    label: 'Summon Gate',
    blurb: 'Drop a temporary ×2 glowing gate ahead of the cannon',
    tag: '⚡×2',
    color: '#2596d9',
    duration: 10,
  },
  {
    id: 'rainbowRage',
    label: 'Rainbow Rage',
    blurb: 'Rainbow aura — faster bricks, ~2× impact',
    tag: '★ Rage',
    color: '#d93ea8',
    duration: 8,
  },
  {
    id: 'toyUfo',
    label: 'Toy UFO',
    blurb: 'Chunky UFO abducts the densest enemy cluster',
    tag: '◎ UFO',
    color: '#24a664',
    duration: 6.5,
  },
];

export const ULT_BY_ID = Object.fromEntries(ULTIMATES.map((u) => [u.id, u])) as Record<UltId, UltDef>;

/** Seconds of normal combat to fill the meter with no bonuses. */
export const ULT_CHARGE_TIME = 22;
