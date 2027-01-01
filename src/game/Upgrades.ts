/**
 * Fixed run multipliers (no mid-run card picker).
 * Kept as a small struct so Game/UnitSystem can still scale drum/ult/tower feel without a modal.
 */
export interface RunMods {
  fireRate: number;
  charge: number;
  gateBonus: number;
  bomberBlast: number;
  shieldHp: number;
  spreadWidth: number;
  split: number;
  ricochet: boolean;
  pierceBoss: number;
  tough: number;
  champion: number;
  ultCharge: number;
  ultDuration: number;
  towerDamage: number;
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
    ultCharge: 1,
    ultDuration: 0,
    towerDamage: 1,
  };
}
