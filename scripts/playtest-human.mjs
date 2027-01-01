// Diagnostic: human-like play + AFK pressure probes + mobile clutter screenshots.
// Run: node scripts/playtest-human.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { start } from './harness.mjs';

const shots = fileURLToPath(new URL('../screenshots/', import.meta.url));
mkdirSync(shots, { recursive: true });
const outPath = fileURLToPath(new URL('../screenshots/playtest-report.json', import.meta.url));

const h = await start();
const p = await h.open({ width: 390, height: 844, touch: true });

const report = await p.evaluate(() => {
  /** Imperfect human aim: reaction lag + lateral jitter, prefers blue, dodges red/hazard. */
  const playHuman = (levelIndex, seconds = 140) => {
    const g = brickSwarm;
    g.load(levelIndex);
    g.state = 'playing';
    g.demo = false;
    g.autoFire = true;
    g.adaptive = false;

    let reactIn = 0.5;
    let aim = 0;
    let target = 0;
    let modeIn = 4;
    let ultIn = 3;
    const samples = [];
    let peakEnemies = 0;
    let peakFriends = 0;
    let minLives = g.lives;
    let firstBreach = null;
    let overwhelmAt = null;
    let maxEnemyRate = 0;
    let prevEn = 0;
    let prevT = 0;

    const pickTarget = () => {
      let best = 0;
      let score = -1e9;
      const reach = g.lane.halfAt(0) - 1.4;
      for (let u = -reach; u <= reach; u += 0.4) {
        let s = -Math.abs(u) * 0.15;
        g.gates.forEach((gate, gi) => {
          if (!gate.state.active || gate.state.z > -6 || gate.state.z < -28) return;
          const gu = g.gateU(gi, 0);
          if (Math.abs(gu - u) > gate.state.w / 2 - 0.2) return;
          if (gate.def.color === 'blue' || gate.state.op === 'add') s += 12;
          else if (gate.state.op === 'mul' && gate.def.color !== 'hazard') s += gate.state.value * 1.8;
          else if (gate.def.color === 'hazard' || gate.state.op === 'sub' || gate.state.op === 'div') s -= 18;
          else if (gate.def.color === 'red') s += 2;
        });
        if (g.units.strength > 20) {
          for (const c of g.crates) if (c.hp > 0 && Math.abs(c.def.u - u) < 1.5) s += 4;
          for (const t of g.towers) if (t.alive && Math.abs(t.def.u - u) < 1.8) s += 6;
        }
        if (s > score) {
          score = s;
          best = u;
        }
      }
      return best + (Math.random() - 0.5) * (0.7 + Math.random() * 0.4);
    };

    // Batch ~0.5s steps so software Chromium stays fast (render only at step end).
    const step = 0.5;
    const steps = Math.ceil(seconds / step);
    for (let i = 0; i < steps; i++) {
      reactIn -= step;
      modeIn -= step;
      ultIn -= step;
      if (reactIn <= 0) {
        target = pickTarget();
        reactIn = 0.4 + Math.random() * 0.3;
      }
      aim += (target - aim) * Math.min(1, step * 2.4);
      g.cannonU = aim;
      g.autoFire = true;

      if (modeIn <= 0) {
        modeIn = 5 + Math.random() * 4;
        g.setMode(Math.random() < 0.7 ? (Math.random() < 0.55 ? 'standard' : 'spread') : ['standard', 'spread', 'shield', 'bomber'][(Math.random() * 4) | 0]);
      }
      if (ultIn <= 0 && g.ultMeter >= 1) {
        ultIn = 4 + Math.random() * 3;
        g.setUlt(g.towers.some((t) => t.alive) ? 'toyUfo' : Math.random() < 0.5 ? 'rainbowRage' : 'summonGate');
        g.fireUlt();
      }

      advance(Math.round(step * 60));
      const en = g.units.enemies.n;
      const fr = g.units.friends.n;
      peakEnemies = Math.max(peakEnemies, en);
      peakFriends = Math.max(peakFriends, fr);
      minLives = Math.min(minLives, g.lives);
      const rate = (en - prevEn) / Math.max(0.01, g.clock - prevT);
      if (rate > 0) maxEnemyRate = Math.max(maxEnemyRate, rate);
      prevEn = en;
      prevT = g.clock;
      if (!firstBreach && g.lives < 5) firstBreach = +g.clock.toFixed(1);
      if (!overwhelmAt && g.enemyFront() > -6 && en > fr * 1.35 && en > 35) overwhelmAt = +g.clock.toFixed(1);
      if (i % 2 === 0) {
        samples.push({
          t: +g.clock.toFixed(1),
          friends: fr,
          enemies: en,
          lives: g.lives,
          front: +g.enemyFront().toFixed(1),
          wave: g.nextWave,
          towersAlive: g.towers.filter((t) => t.alive).length,
        });
      }
      if (g.state !== 'playing') break;
    }

    return {
      level: levelIndex + 1,
      name: g.level.name,
      state: g.state,
      clock: +g.clock.toFixed(1),
      bossHp: g.bosses.at(-1)?.hp ?? null,
      peakEnemies,
      peakFriends,
      peakSoldiers: g.peak,
      minLives,
      firstBreach,
      overwhelmAt,
      maxEnemyRate: +maxEnemyRate.toFixed(1),
      lives: g.lives,
      crates: g.level.crates.length,
      props: (g.level.props ?? []).length,
      towers: (g.level.towers ?? []).length,
      gates: g.level.gates.length,
      hazards: g.level.gates.filter((x) => x.color === 'hazard').length,
      waveRates: g.level.waves.map((w) => ({ at: w.at, n: w.n, over: w.over, brutes: w.brutes ?? 0, eps: +(w.n / w.over).toFixed(2) })),
      towerDefs: (g.level.towers ?? []).map((t) => ({ reinforce: t.reinforce, every: t.every, rps: +(t.reinforce / t.every).toFixed(2) })),
      samples,
    };
  };

  const clutter = [];
  for (let i = 0; i < 5; i++) {
    const g = brickSwarm;
    g.load(i);
    g.state = 'ready';
    advance(2);
    clutter.push({
      level: i + 1,
      name: g.level.name,
      crates: g.level.crates.map((c) => `${c.reward}@z${c.z}`),
      props: (g.level.props ?? []).map((pr) => `${pr.kind}@z${pr.z}`),
      towers: (g.level.towers ?? []).map((t) => `r${t.reinforce}/e${t.every}`),
      gates: g.level.gates.length,
      hazards: g.level.gates.filter((x) => x.color === 'hazard').length,
      objectsOnLane: g.level.crates.length + (g.level.props ?? []).length + (g.level.towers ?? []).length,
    });
  }

  const human = [];
  for (let i = 0; i < 5; i++) human.push(playHuman(i, 145));

  const afk = [];
  for (const level of [2, 3, 4, 5]) {
    const g = brickSwarm;
    g.load(level - 1);
    g.state = 'playing';
    g.demo = false;
    g.autoFire = true;
    g.cannonU = 0;
    advance(60 * 130, (game) => {
      game.cannonU = 0;
      game.ultMeter = Math.min(game.ultMeter, 0.99);
      return game.state !== 'playing';
    });
    afk.push({ level, state: g.state, clock: +g.clock.toFixed(1), lives: g.lives });
  }

  return { clutter, human, afk };
});

for (let i = 0; i < 5; i++) {
  await p.evaluate((level) => {
    brickSwarm.load(level);
    brickSwarm.state = 'ready';
    advance(3);
  }, i);
  await p.screenshot({ path: `${shots}mobile-before-l${i + 1}.png` });
}

writeFileSync(outPath, JSON.stringify(report, null, 2));
const summary = {
  clutter: report.clutter,
  human: report.human.map((h) => ({
    level: h.level,
    state: h.state,
    clock: h.clock,
    overwhelmAt: h.overwhelmAt,
    firstBreach: h.firstBreach,
    peakE: h.peakEnemies,
    peakF: h.peakFriends,
    minLives: h.minLives,
    maxEnemyRate: h.maxEnemyRate,
    objects: h.crates + h.props + h.towers,
    waves: h.waveRates,
    towers: h.towerDefs,
  })),
  afk: report.afk,
};
console.log(JSON.stringify(summary, null, 2));
await h.close();
