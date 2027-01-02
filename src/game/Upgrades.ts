import type { ModeId } from './Modes';

/**
 * Run multipliers (no mid-battle card picker modal).
 * Lightweight inter-level 2-choice mods chosen on the Victory card carry into the next level.
 */
export interface RunMods {
  fireRate: number;
  charge: number;
  gateBonus: number;
  /** Extra soldier spawned every 5 positive gate passes. */
  gateEvery5: number;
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
    gateEvery5: 0,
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

export interface InterModDef {
  id: string;
  title: string;
  detail: string;
  badge: string;
  apply(mods: RunMods): void;
}

export const MAX_ACTIVE_MODS = 3;

export const INTER_MODS: InterModDef[] = [
  {
    id: 'champDmg',
    title: 'Champion +30% DMG',
    detail: 'Golden Champion & Golem hit bosses harder (cap +45%)',
    badge: 'GOLD',
    apply: (m) => { m.champion = Math.min(1.45, +(m.champion + 0.3).toFixed(2)); },
  },
  {
    id: 'gateEvery5',
    title: '+1 Soldier / 5 Gates',
    detail: 'Every 5th buff gate spawns 1 bonus soldier (cap +2)',
    badge: 'GATE',
    apply: (m) => { m.gateEvery5 = Math.min(2, m.gateEvery5 + 1); },
  },
  {
    id: 'shieldHp',
    title: 'Shield Bricks +1 HP',
    detail: 'Shield tanks soak extra slams & heavy clashes (cap +2)',
    badge: 'TANK',
    apply: (m) => { m.shieldHp = Math.min(2, m.shieldHp + 1); },
  },
  {
    id: 'bomberBlast',
    title: 'Bomber Blast +25%',
    detail: 'Larger explosion radius for flankers & packs (cap +50%)',
    badge: 'BOOM',
    apply: (m) => { m.bomberBlast = Math.min(1.5, +(m.bomberBlast + 0.25).toFixed(2)); },
  },
  {
    id: 'ultCharge',
    title: 'Ultimate Charge +25%',
    detail: 'Fill the ultimate meter faster in battle (cap +50%)',
    badge: 'ULT',
    apply: (m) => { m.ultCharge = Math.min(1.5, +(m.ultCharge + 0.25).toFixed(2)); },
  },
  {
    id: 'spreadRate',
    title: 'Fire Rate +12%',
    detail: 'Faster cannon cadence & wider Spread fan (cap +36%)',
    badge: 'FIRE',
    apply: (m) => {
      m.fireRate = Math.min(1.36, +(m.fireRate + 0.12).toFixed(2));
      m.spreadWidth = Math.min(1.3, +(m.spreadWidth + 0.15).toFixed(2));
    },
  },
];

export const INTER_MOD_BY_ID = Object.fromEntries(INTER_MODS.map((m) => [m.id, m])) as Record<string, InterModDef>;

/** Keeps only the most recent MAX_ACTIVE_MODS carry-over selections (replacing the oldest). */
export function pushActiveMod(current: string[], modId: string): string[] {
  if (!INTER_MOD_BY_ID[modId]) return current.slice(-MAX_ACTIVE_MODS);
  return [...current, modId].slice(-MAX_ACTIVE_MODS);
}

/** Rebuilds RunMods deterministically from the active mod list (max 3 + stat hard caps). */
export function buildModsFromIds(modIds: string[]): RunMods {
  const mods = freshMods();
  for (const id of modIds.slice(-MAX_ACTIVE_MODS)) {
    INTER_MOD_BY_ID[id]?.apply(mods);
  }
  return mods;
}

/** Picks two distinct inter-level mods suited to the upcoming level. */
export function pickTwoMods(nextLevelIndex: number): [InterModDef, InterModDef] {
  const pool = nextLevelIndex <= 1
    ? [INTER_MODS[0], INTER_MODS[1], INTER_MODS[4], INTER_MODS[5]]
    : nextLevelIndex === 2
      ? [INTER_MODS[0], INTER_MODS[1], INTER_MODS[2], INTER_MODS[4], INTER_MODS[5]]
      : INTER_MODS;
  const a = pool[nextLevelIndex % pool.length];
  const rest = pool.filter((m) => m.id !== a.id);
  const b = rest[(nextLevelIndex * 2 + 1) % rest.length];
  return [a, b];
}

/** Progressive troop unlocks: L1 Rapid -> L2 +Spread -> L3 +Shield -> L4+ +Bomber. */
export function unlockedModesForLevel(levelIndex: number): ModeId[] {
  if (levelIndex <= 0) return ['standard'];
  if (levelIndex === 1) return ['standard', 'spread'];
  if (levelIndex === 2) return ['standard', 'spread', 'shield'];
  return ['standard', 'spread', 'shield', 'bomber'];
}

// ---------------------------------------------------------------- localStorage save

const SAVE_KEY = 'brick-swarm-save-v1';

export interface LevelRecord {
  cleared: boolean;
  stars: number;
  bestTime: number | null;
  objectiveDone: boolean;
}

export interface SaveData {
  levels: Record<number, LevelRecord>;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { levels: {} };
    const parsed = JSON.parse(raw) as SaveData;
    if (parsed && typeof parsed === 'object' && parsed.levels && typeof parsed.levels === 'object') return parsed;
  } catch {
    // Private browsing or blocked storage — degrade gracefully.
  }
  return { levels: {} };
}

export function writeSave(data: SaveData) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota / security errors.
  }
}

export function recordLevelWin(
  save: SaveData,
  levelIndex: number,
  timeSec: number,
  livesLeft: number,
  objectiveDone: boolean,
): { stars: number; isNewBest: boolean; record: LevelRecord } {
  const stars = 1 + (livesLeft >= 4 ? 1 : 0) + (objectiveDone ? 1 : 0);
  const prev = save.levels[levelIndex];
  const rounded = Math.round(timeSec * 10) / 10;
  const isNewBest = !prev?.bestTime || rounded < prev.bestTime;
  const record: LevelRecord = {
    cleared: true,
    stars: Math.max(prev?.stars ?? 0, stars),
    bestTime: prev?.bestTime ? Math.min(prev.bestTime, rounded) : rounded,
    objectiveDone: Boolean(prev?.objectiveDone || objectiveDone),
  };
  save.levels[levelIndex] = record;
  writeSave(save);
  return { stars, isNewBest, record };
}
