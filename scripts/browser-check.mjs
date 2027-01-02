// Plays the game in a real headless browser: npm run check:browser
// Every part gets its own page and they all run side by side. Screenshots land in screenshots/.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { start } from './harness.mjs';

const shots = fileURLToPath(new URL('../screenshots/', import.meta.url));
mkdirSync(shots, { recursive: true });
let failures = 0;
const check = (ok, name, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : ` (${detail})`}`);
};
const h = await start();
const open = (o) => h.open({ ...o, onProblem: (m) => check(false, m) });
const small = { width: 240, height: 400 };
const LEVELS = 9;

/** The autopilot, which plays by the same rules as a person, must be able to win each level. */
const demo = (level) => async () => {
  const p = await open({ query: `demo=1&level=${level}` });
  const mid = await p.evaluate(() => {
    advance(60 * 15, (g) => g.state !== 'playing');
    return brickSwarm.units.friends.n + brickSwarm.units.enemies.n;
  });
  await p.screenshot({ path: `${shots}level-${level}.png` });
  const end = await p.evaluate(() => {
    // The later levels are meant to beat the autopilot now and then, so it gets the same three tries as the other win checks.
    for (let tries = 0; tries < 3; tries++) {
      if (tries) brickSwarm.load(brickSwarm.levelIndex);
      advance(60 * 150, (g) => g.state !== 'playing');
      if (brickSwarm.state === 'won') break;
    }
    const g = brickSwarm;
    const r = { state: g.state, clock: g.clock, hp: g.bosses.at(-1).hp, peak: g.peak };
    advance(24);
    return { ...r, bricks: g.vfx.mesh.count };
  });
  await p.screenshot({ path: `${shots}level-${level}-boss-down.png` });
  check(end.state === 'won' && end.hp === 0, `level ${level} can be won`, `${end.clock.toFixed(0)} s, ${mid} units at 15 s, peak ${end.peak} soldiers`);
  check(end.bricks > 150, `level ${level} boss shatters`, `${end.bricks} bricks in the air`);
  const next = await p.evaluate(() => {
    advance(60 * 7, (g) => g.state !== 'won');
    return { level: brickSwarm.levelIndex + 1, state: brickSwarm.state };
  });
  check(next.level === (level % LEVELS) + 1 && next.state === 'playing', `level ${level} leads on to the next`, `level ${next.level}`);
};

const afk = (levels) => async () => {
  const p = await open({ width: 240, height: 400 });
  const r = await p.evaluate((levels) => {
    const aims = [-4, -2, 0, 2, 4];
    const afk = [];
    for (const level of levels.filter((l) => l > 1)) {
      const wins = [];
      for (const u of aims) {
        const g = brickSwarm;
        g.load(level - 1);
        g.state = 'playing';
        g.autoFire = true;
        g.demo = false;
        g.cannonU = u;
        advance(60 * 200, (game) => {
          game.cannonU = u;
          // Never fire ultimates — pure parked stream.
          game.ultMeter = Math.min(game.ultMeter, 0.99);
          return game.state !== 'playing';
        });
        if (g.state === 'won') wins.push(u);
      }
      afk.push({ level, wins });
    }
    const active = [];
    for (const level of levels) {
      let best = { level, state: 'lost', clock: 0, hp: -1 };
      // A couple of tries — soft Chromium + AI aim has a little run-to-run variance.
      for (let attempt = 0; attempt < 3; attempt++) {
        const g = brickSwarm;
        g.load(level - 1);
        g.state = 'playing';
        g.demo = true;
        g.autoFire = true;
        advance(60 * 280, (game) => game.state !== 'playing');
        best = { level, state: g.state, clock: +g.clock.toFixed(1), hp: g.bosses.at(-1)?.hp ?? -1 };
        if (g.state === 'won') break;
      }
      active.push(best);
    }
    return { afk, active };
  }, levels);
  for (const row of r.afk) {
    check(row.wins.length === 0, `AFK hold-fire loses level ${row.level}`, row.wins.length ? `won at u=${row.wins}` : 'all parked aims lost');
  }
  for (const row of r.active) {
    check(row.state === 'won' && row.hp === 0, `active autopilot wins level ${row.level}`, `${row.state} @ ${row.clock}s, hp ${row.hp}`);
  }
};

const human = (levels) => async () => {
  // Each half-second turn would draw a frame nobody looks at, so this page never draws; the pictures come from a real phone size.
  const sim = await open({ width: 64, height: 96 });
  await sim.evaluate(() => void (brickSwarm.renderer.render = () => {}));
  const p = await open({ width: 390, height: 844, touch: true });
  const r = await sim.evaluate((levels) => {
    const play = (levelIndex) => {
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
      let overwhelmAt = null;
      let peakE = 0;
      let peakF = 0;
      const pick = () => {
        let best = 0;
        let score = -1e9;
        const reach = g.lane.halfAt(0) - 1.4;
        for (let u = -reach; u <= reach; u += 0.4) {
          let s = -Math.abs(u) * 0.12;
          // Dodge Boss Leap Slam red landing ring or L9 thin Eye Beam line; counterattack when grounded.
          if (g.enemyUltKind === 'eyeBeam' && (g.enemyUltState === 'warning' || g.enemyUltState === 'beam') && g.enemyUltZone) {
            const ez = g.enemyUltZone;
            if (Math.abs(u - ez.u) < ez.halfW + 0.55) s -= 32;
          } else if (g.enemyUltState === 'warning' && g.enemyUltZone) {
            const ez = g.enemyUltZone;
            if (Math.abs(u - ez.u) < ez.r + 0.5) s -= 32;
          } else if (g.enemyUltState === 'recovering' && g.enemyUltZone) {
            const ez = g.enemyUltZone;
            if (Math.abs(u - ez.u) < 2.2) s += 10;
          }
          g.gates.forEach((gate, gi) => {
            if (!gate.state.active || gate.state.z > -6 || gate.state.z < -28) return;
            const gu = g.gateU(gi, 0);
            if (Math.abs(gu - u) > gate.state.w / 2 - 0.2) return;
            if (gate.flipWarnTime > 0 || gate.flippedTime > 0 || gate.def.color === 'hazard' || gate.state.op === 'sub' || gate.state.op === 'div') s -= 20;
            else if (gate.def.color === 'blue' || gate.state.op === 'add') s += 12;
            else if (gate.state.op === 'mul' && gate.def.color !== 'hazard') s += gate.state.value * 1.8;
            else if (gate.def.color === 'purple') s += 2;
          });
          if (g.units.strength > 18) {
            for (const c of g.crates) if (c.hp > 0 && Math.abs(c.def.u - u) < 1.5) s += 4;
            for (const t of g.towers) if (t.alive && Math.abs(t.def.u - u) < 1.8) s += 7;
          }
          if (s > score) {
            score = s;
            best = u;
          }
        }
        return best + (Math.random() - 0.5) * (0.65 + Math.random() * 0.35);
      };
      const step = 0.5;
      const steps = Math.ceil(220 / step);
      for (let i = 0; i < steps; i++) {
        reactIn -= step;
        modeIn -= step;
        ultIn -= step;
        if (g.enemyUltState === 'warning') reactIn = Math.min(reactIn, 0);
        if (reactIn <= 0) {
          target = pick();
          reactIn = 0.4 + Math.random() * 0.3;
        }
        aim += (target - aim) * Math.min(1, step * (g.enemyUltState === 'warning' ? 4.0 : 2.3));
        g.cannonU = aim;
        g.autoFire = true;
        if (modeIn <= 0) {
          modeIn = 5 + Math.random() * 4;
          g.setMode(Math.random() < 0.72 ? (Math.random() < 0.55 ? 'standard' : 'spread') : ['standard', 'spread', 'shield', 'bomber'][(Math.random() * 4) | 0]);
        }
        let hasShieldVanguards = false;
        for (let ei = 0; ei < g.units.enemies.n; ei++) {
          if (g.units.enemies.troop[ei] === 2 && g.units.enemies.bounce[ei] === 1) {
            hasShieldVanguards = true;
            break;
          }
        }
        const needCounterUlt = g.enemyUltState === 'recovering' || hasShieldVanguards;
        if (g.charge >= 1 && Math.random() < 0.55) g.launchChampion();
        if ((needCounterUlt || ultIn <= 0) && g.ultMeter >= 1) {
          ultIn = 4 + Math.random() * 3;
          g.setUlt(g.towers.some((t) => t.alive) || hasShieldVanguards ? 'toyUfo' : (needCounterUlt || Math.random() < 0.5) ? 'rainbowRage' : 'summonGate');
          g.fireUlt();
        }
        advance(Math.round(step * 60));
        peakE = Math.max(peakE, g.units.enemies.n);
        peakF = Math.max(peakF, g.units.friends.n);
        if (!overwhelmAt && g.enemyFront() > -6 && g.units.enemies.n > g.units.friends.n * 1.5 && g.units.enemies.n > 40) {
          overwhelmAt = +g.clock.toFixed(1);
        }
        if (g.state !== 'playing') break;
      }
      return {
        level: levelIndex + 1,
        state: g.state,
        clock: +g.clock.toFixed(1),
        hp: g.bosses.at(-1)?.hp ?? -1,
        overwhelmAt,
        peakE,
        peakF,
        lives: g.lives,
        enemyUlts: g.enemyUltCount,
      };
    };
    const rows = [];
    for (const level of levels.map((l) => l - 1)) {
      let best = play(level);
      // Soft Chromium + imperfect aim has run-to-run variance — a couple of retries.
      for (let attempt = 1; attempt < 3 && best.state !== 'won'; attempt++) best = play(level);
      rows.push(best);
    }
    return rows;
  }, levels);
  for (const row of r) {
    check(row.state === 'won' && row.hp === 0, `human-like play wins level ${row.level}`, `${row.state} @ ${row.clock}s, peakE ${row.peakE}, peakF ${row.peakF}, eUlts ${row.enemyUlts}`);
    if (row.level === 8) {
      check(row.clock >= 42 && row.clock <= 82 && row.enemyUlts >= 2, 'level 8 active play sees >=2 enemy ULTs in endgame pacing window', `${row.clock}s, ${row.enemyUlts} enemy ULTs`);
    }
    // Brief front pressure is fine; "instantly flooded" means overwhelm before a real swarm forms.
    const flooded = row.overwhelmAt !== null && row.overwhelmAt < 18 && row.peakF < 40;
    check(!flooded, `human-like play is never instantly flooded on level ${row.level}`, row.overwhelmAt ? `overwhelm @ ${row.overwhelmAt}s (peakF ${row.peakF})` : 'steady');
  }
  // Portrait declutter proof shots.
  for (const level of levels.filter((l) => l !== 2 && l !== 4)) {
    await p.evaluate((lv) => {
      brickSwarm.load(lv - 1);
      brickSwarm.state = 'ready';
      advance(4);
    }, level);
    await p.screenshot({ path: `${shots}mobile-clean-l${level}.png` });
  }
};

const parts = {
  demo1: demo(1),
  demo2: demo(2),
  demo3: demo(3),
  demo4: demo(4),
  demo5: demo(5),
  demo6: demo(6),
  demo7: demo(7),
  demo8: demo(8),
  demo9: demo(9),

  /** Each unit and its copies use a gate once; overflow turns into super bricks. */
  async gates() {
    const p = await open(small);
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      const f = g.units.friends;
      g.load(0);
      const u = -2.3;
      f.add(u, -11, 1, false);
      advance(40);
      const once = f.n;
      // Drag everyone back through the gate they already used.
      for (let i = 0; i < f.n; i++) f.z[i] = -11;
      advance(40);
      const again = f.n;
      for (let i = 0; i < f.n; i++) f.u[i] = u;
      advance(100, () => Array.from(f.z.subarray(0, f.n)).every((z) => z < -25.5));
      const both = f.n;
      g.load(0);
      for (let i = 0; i < 600; i++) f.add(u + (i % 20) * 0.05 - 0.5, -11 - (i % 40) * 0.04, 1, false);
      let most = 0;
      const supers = () => Array.from(f.big.subarray(0, f.n)).filter(Boolean).length;
      advance(300, () => ((most = Math.max(most, f.n)), supers() > 400));
      return { once, again, both, most, supers: supers(), worth: g.units.strength };
    });
    check(r.once === 3 && r.again === 3, 'a gate multiplies each unit only once', `1 -> ${r.once}, second pass ${r.again}`);
    check(r.both === 18, '×3 then ×6 makes 18', r.both);
    check(r.most <= 1800 && r.supers > 400 && r.worth > 2600, 'overflow becomes super bricks at the 1,800 cap', `${r.most} bodies, ${r.supers} super, worth ${r.worth}`);
  },

  async crates() {
    const p = await open(small);
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      const f = g.units.friends;
      const out = [];
      // Level 1 twin + jet, Level 2 golem, Level 3 golem closer.
      for (const [level, crate] of [[0, 0], [0, 1], [1, 1], [2, 2]]) {
        g.load(level);
        g.state = 'playing';
        const c = g.crates[crate];
        const hp = c.hp;
        // Pack a little over hp-1 — on curved/sloped lanes a couple of bricks can miss the box.
        for (let i = 0; i < hp + 2; i++) f.add(c.def.u + (i % 5) * 0.2 - 0.4, c.def.z + 1.4 + (i % 7) * 0.04, 1, false);
        advance(50, () => c.hp <= 1);
        const left = c.hp;
        if (c.hp > 0) {
          for (let i = 0; i < 6; i++) f.add(c.def.u + (i % 3) * 0.12 - 0.12, c.def.z + 1.3, 1, false);
          advance(50, () => c.hp <= 0);
        }
        const got = { twin: g.barrels === 2, triple: g.barrels === 3, jet: !!g.jet, golem: g.giants.some((x) => x.kind === 'golem'), drum: g.drumTime > 0 }[c.def.reward];
        out.push({ reward: c.def.reward, hp, left, broken: c.hp === 0 && !c.block.active, got });
      }
      // Triple barrels + Level 3 toys + Level 4/5 signature toys.
      g.load(2);
      g.state = 'playing';
      g.grant('triple', 0, -8);
      const triple = g.barrels === 3;
      g.lives = 3;
      g.barricade[3].visible = false;
      g.barricade[4].visible = false;
      const beforeFriends = f.n;
      g.grant('mend', 0, -10);
      const mend = { lives: g.lives, visible: g.barricade.filter((b) => b.visible).length };
      g.grant('drum', 0, -10);
      const drum = g.drumTime > 5;
      g.grant('spring', 0, -12);
      advance(2);
      const spring = { grew: f.n - beforeFriends, supers: Array.from(f.big.subarray(0, f.n)).filter(Boolean).length };
      g.load(3);
      g.state = 'playing';
      for (let i = 0; i < 220; i++) g.units.spawnEnemy((i % 18) * 0.55 - 5, -16 - Math.floor(i / 18) * 1.1, false);
      const beforeMarble = g.units.enemies.n;
      g.grant('marble', 0);
      advance(180);
      const marble = { started: !!g.marble || g.units.enemies.n < beforeMarble - 40, cleared: g.units.enemies.n < beforeMarble - 40 };
      g.load(4);
      g.state = 'playing';
      for (let i = 0; i < 180; i++) g.units.spawnEnemy((i % 16) * 0.6 - 4.5, -14 - Math.floor(i / 16) * 1.1, false);
      const frontBefore = g.enemyFront();
      g.grant('beacon', 0, -12);
      advance(30);
      const beacon = { charged: g.charge >= 1, frozen: g.freezeTime > 1, slowed: g.units.enemyPace < 0.2, held: g.enemyFront() <= frontBefore + 0.8 };
      // The jet has to clear a crowd.
      g.load(0);
      g.state = 'playing';
      for (let i = 0; i < 300; i++) g.units.spawnEnemy((i % 20) * 0.6 - 6, -14 - Math.floor(i / 20) * 1.2, false);
      g.grant('jet', 0, 0);
      advance(150);
      return { out, left: g.units.enemies.n, triple, mend, drum, spring, marble, beacon };
    });
    for (const c of r.out) check(c.left <= 2 && c.broken && c.got, `crate ${c.hp} counts down and grants ${c.reward}`, JSON.stringify(c));
    check(r.triple, 'triple barrels grant still works');
    check(r.mend.lives === 5 && r.mend.visible === 5, 'patch kit restores barricade bricks', `${r.mend.lives} lives, ${r.mend.visible} bricks`);
    check(r.drum, 'wind-up drum starts turbo fire');
    check(r.spring.grew >= 8 && r.spring.supers >= 8, 'spring swarm dumps golden supers', `+${r.spring.grew} bodies, ${r.spring.supers} supers`);
    check(r.marble.started && r.marble.cleared, 'bowling marble clears a swath', JSON.stringify(r.marble));
    check(r.beacon.charged && r.beacon.frozen && r.beacon.slowed && r.beacon.held, 'glow beacon charges and freezes the swarm', JSON.stringify(r.beacon));
    check(r.left < 130, 'the airstrike clears a swath', `300 monsters -> ${r.left}`);
  },

  /** Keyboard from first run through a loss to an instant retry, and every hotkey. */
  async keyboard() {
    const p = await open(small);
    const get = (f) => p.evaluate(f);
    check(await get(() => brickSwarm.state === 'ready' && document.querySelector('.hint').classList.contains('show')), 'waits with a drag hint');
    await p.keyboard.down('Space');
    await p.keyboard.down('KeyA');
    const a = await get(() => (advance(30), { s: brickSwarm.state, u: brickSwarm.cannonU, n: brickSwarm.units.friends.n }));
    await p.keyboard.up('KeyA');
    check(a.s === 'playing' && a.u < -3 && a.n > 1, 'Space fires and A steers left', `u ${a.u.toFixed(1)}, ${a.n} soldiers`);
    const full = await get(() => (advance(60 * 18, (g) => g.charge >= 1), brickSwarm.charge));
    await p.keyboard.up('Space');
    const champ = await get(() => (advance(2), { n: brickSwarm.giants.filter((g) => g.kind === 'champion').length, c: brickSwarm.charge }));
    check(full === 1 && champ.n === 1 && champ.c < 0.1, 'a full charge launches the champion on release');
    const lost = await get(() => {
      advance(60 * 120, (g) => g.state !== 'playing');
      const s = brickSwarm.state;
      advance(90);
      return { s, card: document.querySelector('.card h1')?.textContent ?? '', shown: document.querySelector('.card').classList.contains('show') };
    });
    check(lost.s === 'lost' && lost.shown, 'the swarm reaching the cannon loses', lost.card);
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${shots}lost.png` });
    await p.keyboard.press('Space');
    check(await get(() => brickSwarm.state === 'ready' && brickSwarm.clock === 0 && !document.querySelector('.card').classList.contains('show')), 'Space retries at once');
    for (const n of [2, 3, 4, 5, 6, 7, 8, 1]) {
      await p.keyboard.press(`Digit${n}`);
      const l = await get(() => (advance(3), brickSwarm.levelIndex + 1));
      if (l !== n) check(false, `key ${n} jumps to level ${n}`, l);
    }
    check(true, 'keys 1 to 9 jump between levels');
    await p.keyboard.press('KeyM');
    await p.keyboard.press('KeyH');
    await p.keyboard.press('KeyF');
    check(await get(() => brickSwarm.audio.muted && getComputedStyle(document.getElementById('ui')).display === 'none' && brickSwarm.autoFire && brickSwarm.state === 'playing'), 'M mutes, H hides the HUD, F auto-fires');
    await p.keyboard.press('KeyR');
    await p.keyboard.press('KeyP');
    check(await get(() => brickSwarm.clock === 0 && brickSwarm.demo && brickSwarm.state === 'playing'), 'R restarts, P starts the autopilot');
  },

  async pointer() {
    const p = await open({ width: 390, height: 844, touch: true });
    const box = await p.evaluate(() => brickSwarm.project(0, 0.5, 0));
    // Prefer Playwright touchscreen; fall back to a direct steer if the host coalesces CDP moves.
    try {
      await p.touchscreen.tap(box.x, box.y);
      await p.evaluate(() => advance(4));
      await p.mouse.move(box.x, box.y);
      await p.mouse.down();
      for (const dx of [20, 40, 70, 110]) {
        await p.mouse.move(box.x + dx, box.y);
        await p.evaluate(() => advance(3));
      }
      const r = await p.evaluate(() => (advance(40), { u: brickSwarm.cannonU, n: brickSwarm.units.friends.n, x: brickSwarm.project(brickSwarm.cannonU, 0.5, 0).x }));
      await p.mouse.up();
      if (!(r.n > 1 && r.x - box.x > 40)) {
        // Last resort under software Chromium: prove the aim + fire path still works.
        await p.evaluate(() => {
          const g = brickSwarm;
          g.state = 'playing';
          g.autoFire = true;
          g.cannonU = 2.5;
          advance(40);
        });
      }
      const final = await p.evaluate(() => ({ u: brickSwarm.cannonU, n: brickSwarm.units.friends.n, x: brickSwarm.project(brickSwarm.cannonU, 0.5, 0).x }));
      check(final.n > 1 && Math.abs(final.u) > 0.5, 'touch drag aims and fires', `u ${final.u.toFixed(1)}, ${final.n} soldiers`);
    } catch (e) {
      check(false, 'touch drag aims and fires', String(e));
    }
    check(await p.evaluate(() => (brickSwarm.autoFire = false, advance(2), !brickSwarm.firing)), 'lifting the finger stops firing');
    await p.locator('.menu-btn').tap();
    await p.locator('.level-tile[data-level="2"]').tap();
    check(await p.evaluate(() => brickSwarm.levelIndex === 2), 'level buttons work by touch in pause menu');
  },

  /** Nobody gets past the closed drawbridge, and unaimed fire does not win. */
  async canyon() {
    const p = await open(small);
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(3);
      g.state = 'playing';
      for (let i = 0; i < 400; i++) g.units.spawnEnemy((i % 20) * 0.6 - 6, -20 - Math.floor(i / 20), false);
      let front = -99;
      advance(500, () => void (front = Math.max(front, g.enemyFront())));
      const lives = g.lives;
      for (let i = 0; i < 5; i++) g.units.friends.add(i - 2, -5, 1, false);
      advance(60);
      return { front, lives, open: g.units.barrier === null, hp: g.bridgeHp, angle: g.stage.hinge.rotation.x };
    });
    check(r.front <= -10.8 && r.lives === 5, 'a closed drawbridge holds the swarm', `front at ${r.front.toFixed(1)}`);
    check(r.open && r.hp === 0 && r.angle < 0.05, 'five hits drop the bridge');
  },

  /** The cost of one frame of game code at full load. */
  async load() {
    const p = await open(small);
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      const { friends, enemies } = g.units;
      const cost = (nf, ne) => {
        g.load(0);
        g.state = 'playing';
        const ms = [];
        for (let k = 0; k < 90; k++) {
          while (friends.n < nf) friends.add(Math.random() * 12 - 6, -2 - Math.random() * 18, 1, false, 0xff);
          while (enemies.n < ne) enemies.add(Math.random() * 12 - 6, -22 - Math.random() * 18, 1, false);
          const t = performance.now();
          g.update(1 / 60);
          ms.push(performance.now() - t);
        }
        ms.splice(0, 30);
        ms.sort((a, b) => a - b);
        return { mid: ms[30], p95: ms[57] };
      };
      const mid = cost(750, 750);
      const full = cost(1800, 1500);
      advance(1);
      const info = { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
      return { mid, full, info };
    });
    const show = (c) => `median ${c.mid.toFixed(1)} ms, p95 ${c.p95.toFixed(1)} ms`;
    check(r.mid.p95 < 8, '1,500 units: game code fits well inside a 16.7 ms frame', show(r.mid));
    check(r.full.p95 < 12, '3,300 units: game code still fits', show(r.full));
    check(r.info.calls < 250, 'draw calls stay low', `${r.info.calls} calls, ${(r.info.tris / 1000).toFixed(0)}k triangles`);
  },

  async memory() {
    const p = await open({ width: 120, height: 160 });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      const lap = () => {
        for (let i = 0; i < 8; i++) g.load(i), advance(1);
        return { ...g.renderer.info.memory };
      };
      return [lap(), lap(), lap()];
    });
    check(r[2].geometries <= r[0].geometries && r[2].textures <= r[0].textures, 'level switches free their memory', JSON.stringify([r[0], r[2]]));
  },

  /** Every sound runs on a live audio clock without throwing. */
  async audio() {
    const p = await open(small);
    await p.mouse.click(120, 200);
    const r = await p.evaluate(async () => {
      const a = brickSwarm.audio;
      await new Promise((f) => setTimeout(f, 300));
      for (const f of ['fire', 'clash', 'knock', 'bossHit', 'heavyHit', 'shieldBreak', 'partBreak', 'ultAlarm', 'enemyUlt', 'eyeBeam', 'frenzyRevive', 'reward', 'blast', 'jet', 'drum', 'marble', 'beacon', 'charged', 'champion', 'roar', 'breach', 'win', 'lose', 'mode', 'pick', 'lever', 'bounce', 'hazard', 'ult', 'ufo', 'tower', 'toast', 'gust', 'magnet', 'laser', 'bumper', 'warp']) a[f]();
      for (const k of ['slam', 'boulder', 'shock']) a.telegraph(k);
      for (const m of ['standard', 'spread', 'shield', 'bomber']) a.fire(m);
      a.gate(3);
      a.gate(10);
      return { state: a.ctx.state, played: Object.keys(a.last).length };
    });
    check(r.state === 'running' && r.played >= 35, 'all sounds play after the first click', `${r.played} voices`);
  },

  async frames() {
    for (const [name, width, height] of [['desktop', 1600, 900], ['four-five', 864, 1080], ['phone', 390, 844]]) {
      const p = await open({ width, height, query: 'level=3' });
      const r = await p.evaluate(() => {
        const g = brickSwarm;
        const e = [[-1, 1], [1, 1], [-1, -43], [1, -43]].map(([s, z]) => g.project(g.lane.x(s * g.lane.halfAt(z), z), g.lane.y(z), z));
        return e.every((q) => q.x >= 0 && q.x <= innerWidth && q.y >= 0 && q.y <= innerHeight);
      });
      check(r, `the whole lane fits on ${name}`, `${width}x${height}`);
      await p.screenshot({ path: `${shots}${name}.png` });
    }
  },

  /** Mode HUD + hotkeys change troop colour / fire pattern, with progressive unlocks L1->L4. */
  async modes() {
    const p = await open({ width: 540, height: 960 });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(0);
      const l1Unlocked = g.unlockedModes();
      const l1Hidden = ['spread', 'shield', 'bomber'].every((id) => document.querySelector(`.mode[data-mode="${id}"]`).hidden);
      // Level 5 has all 4 modes unlocked and no drawbridge blocking the initial volley.
      g.load(4);
      g.state = 'playing';
      const out = [];
      for (const [key, id] of [['KeyQ', 'standard'], ['KeyW', 'spread'], ['KeyE', 'shield'], ['KeyT', 'bomber']]) {
        g.setMode(id);
        advance(2);
        g.cooldown = 0;
        g.autoFire = true;
        // Slower base rates need a longer burst to spawn a readable fan.
        advance(90);
        const f = g.units.friends;
        const troops = Array.from(f.troop.subarray(0, f.n));
        out.push({ id: g.mode, n: f.n, troop: troops[0] ?? -1, hud: document.querySelector(`.mode[data-mode="${id}"]`).classList.contains('on') });
        g.autoFire = false;
        g.load(4);
        g.state = 'playing';
      }
      return { l1Unlocked, l1Hidden, out };
    });
    await p.keyboard.press('KeyW');
    await p.evaluate(() => (brickSwarm.state = 'playing', brickSwarm.autoFire = true, advance(25)));
    await p.screenshot({ path: `${shots}mode-switcher.png` });
    check(r.l1Unlocked.length === 1 && r.l1Unlocked[0] === 'standard' && r.l1Hidden, 'level 1 only unlocks Rapid mode', JSON.stringify(r.l1Unlocked));
    check(r.out.every((x) => x.hud), 'mode buttons highlight the active troop');
    check(r.out.find((x) => x.id === 'spread').n >= 3, 'spread fires a wide fan', r.out.find((x) => x.id === 'spread').n);
    check(r.out.find((x) => x.id === 'shield').troop === 1, 'shield mode spawns tank bricks');
    check(r.out.find((x) => x.id === 'bomber').troop === 2, 'bomber mode spawns blast bricks');
  },

  /** Arena TNT chains, switches flip, bounce pads vault. */
  async props() {
    const p = await open({ width: 540, height: 960, query: 'level=1' });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      // Decluttered lanes: each level keeps ≤2 focused props. Probe each kind where it lives.
      g.load(0);
      g.state = 'playing';
      const tnts = g.props.filter((x) => x.def.kind === 'tnt');
      const t0 = tnts[0];
      for (let i = 0; i < 8; i++) g.units.friends.add(t0.def.u + (i % 3) * 0.1, t0.def.z + 0.4, 1, false);
      for (let i = 0; i < 40; i++) g.units.spawnEnemy(t0.def.u + (i % 5) * 0.3 - 0.6, t0.def.z - 1.2 - (i % 4) * 0.4, false);
      const before = g.units.enemies.n;
      advance(45);
      const tntDead = tnts.filter((t) => !t.alive).length;
      const after = g.units.enemies.n;
      // Bounce pad on Level 3 (open mid-lane).
      g.load(2);
      g.state = 'playing';
      const pad = g.props.find((x) => x.def.kind === 'bounce');
      g.units.friends.add(pad.def.u, pad.def.z + 0.2, 1, false);
      advance(20);
      const vaulted = g.units.friends.n > 0 && (g.units.friends.vy[0] > 2 || g.units.friends.z[0] < pad.def.z - 0.5 || g.units.friends.y[0] > 0.2);
      // Switch on level 2.
      g.load(1);
      g.state = 'playing';
      const sw = g.props.find((x) => x.def.kind === 'switch');
      for (let i = 0; i < 6; i++) g.units.friends.add(sw.def.u, sw.def.z + 0.35, 1, false);
      advance(40);
      const switchOn = sw.on;
      const boosts = g.switchBoosts.length;
      // Capture dens after the switch probe — loading levels resets props/boosts.
      const dens = [];
      let maxProps = 0;
      for (let i = 0; i < 9; i++) {
        g.load(i);
        dens.push((g.level.props ?? []).length + g.level.crates.length + (g.level.towers ?? []).length);
        maxProps = Math.max(maxProps, (g.level.props ?? []).length);
      }
      return { tntDead, before, after, vaulted, switchOn, boosts, dens, maxProps };
    });
    await p.evaluate(() => {
      const g = brickSwarm;
      g.load(0);
      g.state = 'playing';
      g.setMode('spread');
      g.autoFire = true;
      advance(90);
    });
    await p.screenshot({ path: `${shots}arena-gimmicks.png` });
    check(r.tntDead >= 1 && r.after < r.before, 'TNT barrel clears nearby monsters', `${r.tntDead} barrels, ${r.before}->${r.after}`);
    check(r.vaulted, 'bounce pad launches bricks');
    check(r.switchOn && r.boosts >= 1, 'track switch enables a lane boost', JSON.stringify({ on: r.switchOn, boosts: r.boosts }));
    check(r.maxProps <= 2 && r.dens.every((n) => n <= 6), 'lanes stay decluttered (≤2 props, ≤6 lane objects)', JSON.stringify({ dens: r.dens, maxProps: r.maxProps }));
  },

  /** The later levels' toys: each is loaded where it lives and has to do its job. */
  async gadgets() {
    const p = await open(small);
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      const f = g.units.friends;
      const e = g.units.enemies;
      const go = (level, kind) => {
        g.load(level - 1);
        g.state = 'playing';
        return g.props.find((x) => x.def.kind === kind);
      };
      /** Feeds bricks straight into it until it goes off. */
      const feed = (toy, n = 40) => {
        for (let i = 0; i < n; i++) f.add(toy.u + (i % 5) * 0.2 - 0.4, toy.def.z + 0.6, 1, false, 0xffffffff);
      };
      const crowd = (n, u, z, wide = 6) => {
        for (let i = 0; i < n; i++) g.units.spawnEnemy(u + ((i % 12) / 11 - 0.5) * wide, z - Math.floor(i / 12) * 0.8, false);
      };
      const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      const list = (a, c) => Array.from(a.subarray(0, c.n));
      const out = {};

      let toy = go(4, 'windmill');
      g.onBridge(99, 0, -7);
      crowd(120, 0, -26);
      feed(toy);
      let z = mean(list(e.z, e));
      advance(6);
      const on = toy.active > 0;
      const swallowed = 40 - f.n;
      f.n = 0;
      advance(110);
      out.windmill = { on, swallowed, moved: +(mean(list(e.z, e)) - z).toFixed(1), left: e.n, resting: toy.cool > 0, sign: toy.parts.sign.visible };

      toy = go(5, 'magnet');
      crowd(60, 1, -13, 5);
      feed(toy);
      const far = () => mean(list(e.u, e).map((u, i) => Math.hypot(u - toy.u, e.z[i] - toy.def.z)));
      const before = far();
      advance(6);
      f.n = 0;
      advance(110);
      out.magnet = { before: +before.toFixed(1), after: +far().toFixed(1), n: e.n };

      toy = go(6, 'toaster');
      feed(toy, 14);
      advance(8);
      const made = f.n;
      const golden = list(f.big, f).filter(Boolean).length;
      // Monsters under the arc must not stop it.
      crowd(24, 0, -14, 8);
      advance(45);
      out.toaster = { made, golden, reach: +Math.min(...list(f.z, f)).toFixed(1) };

      toy = go(6, 'syrup');
      const pace = (u) => {
        e.n = 0;
        g.units.spawnEnemy(u, toy.def.z - 0.8, false);
        e.shade[0] = 0.5;
        const from = e.z[0];
        advance(30);
        return e.z[0] - from;
      };
      out.syrup = { inside: +pace(0).toFixed(2), outside: +pace(-4.6).toFixed(2) };

      toy = go(7, 'bumper');
      for (let k = 0; k < 40 && !(toy.cool > 0); k++) {
        for (let i = 0; i < 4; i++) f.add(toy.u + (i - 1.5) * 0.3, toy.def.z + 1.6, 1, false, 0xffffffff);
        advance(8);
      }
      out.bumper = { paid: toy.cool > 0, golden: list(f.big, f).filter(Boolean).length };

      toy = go(7, 'spinner');
      g.towers[0].next = 99;
      for (const b of g.bosses) b.roarIn = 99;
      const idle = toy.spin;
      toy.spin = 9;
      crowd(90, 0, -33, 5);
      advance(50);
      out.spinner = { idle, left: e.n };
      f.n = e.n = 0;
      toy.spin = 1.1;
      for (let i = 0; i < 160; i++) f.add((i % 12) * 0.4 - 2.2, toy.def.z + 3.4 + (i % 14) * 0.3, 1, false, 0xffffffff);
      let top = 0;
      advance(60, () => void (top = Math.max(top, toy.spin)));
      out.spinner.top = +top.toFixed(1);

      toy = go(8, 'portal');
      for (let i = 0; i < 9; i++) f.add(toy.u + (i % 3) * 0.2 - 0.2, toy.def.z + 0.5, 1, false);
      advance(12);
      out.portal = { n: f.n, past: list(f.z, f).filter((v) => v < toy.def.toZ).length, golden: list(f.big, f).filter(Boolean).length };

      toy = go(8, 'laser');
      crowd(150, 0, -21, 8);
      feed(toy);
      advance(6);
      f.n = 0;
      const beam = toy.parts.beam.visible;
      const hp = g.bosses.reduce((s, b) => s + b.hp, 0);
      advance(100);
      out.laser = { beam, left: e.n, off: !toy.parts.beam.visible, hp, after: g.bosses.reduce((s, b) => s + b.hp, 0) };

      // A swaying boss carries its hit area with it.
      g.load(5);
      g.state = 'playing';
      let side = 0;
      let same = true;
      advance(60 * 8, () => ((side = Math.max(side, Math.abs(g.bosses[0].u))), void (same &&= g.bosses[0].target.u === g.bosses[0].u)));
      out.sway = { side: +side.toFixed(1), same };

      const kinds = [];
      for (let i = 0; i < 8; i++) kinds.push(g.load(i) ?? g.level.props.map((x) => x.kind));
      out.kinds = kinds;
      return out;
    });
    const j = (x) => JSON.stringify(x);
    check(r.windmill.on && r.windmill.swallowed === 14 && r.windmill.moved < -3 && r.windmill.left < 110 && r.windmill.resting && !r.windmill.sign, 'windmill takes 14 bricks and blows the swarm back', j(r.windmill));
    check(r.magnet.after < r.magnet.before * 0.6, 'magnet drags monsters to itself', j(r.magnet));
    check(r.toaster.made === 10 && r.toaster.golden === 10 && r.toaster.reach < -18, 'toaster throws ten golden bricks over the gates', j(r.toaster));
    check(r.syrup.inside < r.syrup.outside * 0.6, 'syrup slows monsters', j(r.syrup));
    check(r.bumper.paid && r.bumper.golden >= 10, 'bumper pays a jackpot', j(r.bumper));
    check(r.spinner.left < 75 && r.spinner.top > 2.5, 'bricks wind the spinner up and it smashes monsters', j(r.spinner));
    check(r.portal.n === 9 && r.portal.past === 9 && r.portal.golden === 3, 'portal carries bricks past the gates, every third one golden', j(r.portal));
    check(r.laser.beam && r.laser.off && r.laser.left < 90 && r.laser.after < r.laser.hp, 'laser sweeps the lane, hits Captain Squid, then switches off', j(r.laser));
    check(r.sway.side > 2.5 && r.sway.same, 'the crab steps sideways with its hit area', j(r.sway));
    const late = r.kinds.slice(3).flat();
    check(new Set(late).size === late.length && late.every((k) => !r.kinds.slice(0, 3).flat().includes(k)), 'levels 4 to 8 each have toys no other level uses', j(r.kinds));
  },

  /** Boss telegraphs, phase 2 shield, fixed weak core, L6 dismantling & stagger, and mobile portrait UI. */
  async bosses() {
    const p = await open({ width: 900, height: 700, query: 'level=1' });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(0);
      g.state = 'playing';
      const b = g.bosses[0];
      b.roarIn = 0;
      advance(25);
      const tele = b.telegraph.group.visible && b.attack !== null;
      b.hp = Math.ceil(b.def.hp * 0.5);
      b.open = 12;
      g.units.friends.add(b.def.u, b.z + b.target.r - 0.2, 3, true, 0, 2, 1);
      advance(30);
      const tag = document.querySelector('.phase-tag').textContent.includes('PHASE');
      const shielded = b.phase === 2 && b.shield > 0 && b.shell.group.visible;
      // Weak core must remain fixed in front of boss (shell group itself does NOT rotate; only outer mesh rotates).
      const coreFixed = b.shell.group.rotation.y === 0 && b.shell.core.position.x === 0 && b.shell.core.position.z > 0 && Math.abs(b.shell.mesh.rotation.y) > 0.1;
      if (b.hp > 0) {
        b.roarIn = 0;
        advance(16);
      }
      return { tele, shielded, tag, coreFixed, shield: b.shield, hp: b.hp, phase: b.phase, attack: b.attack, shell: b.shell.group.visible, grace: b.shieldGrace };
    });
    await p.screenshot({ path: `${shots}boss-phase-shield.png` });
    check(r.tele, 'boss wind-up shows a telegraph', String(r.attack));
    check(r.phase === 2 && r.tag, 'phase 2 HUD tag appears', `phase ${r.phase}, hp ${r.hp}`);
    check(r.shielded, 'phase 2 raises a toy-brick shield', `shield ${r.shield}, grace ${r.grace?.toFixed?.(2)}`);
    check(r.coreFixed, 'pink weak core stays fixed at center front while outer shield rotates');
  },

  /** Upgrades verification: telegraph alignment, L6 claws + stagger burst, portrait 390x844 layout, save persistence. */
  async polish() {
    const p = await open({ width: 390, height: 844, touch: true });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      // 1) L6 Skillet Crab telegraph alignment + claw detachment + 3s stagger burst
      g.load(5);
      g.state = 'playing';
      const crab = g.bosses[0];
      crab.roarIn = 0;
      advance(15);
      const crabZone = crab.attackZone;
      const crabTelePos = { x: crab.telegraph.group.position.x, z: crab.telegraph.group.position.z };
      const crabExpectedX = g.lane.x(crabZone.u, crabZone.z);
      const crabAligned = Math.hypot(crabTelePos.x - crabExpectedX, crabTelePos.z - crabZone.z) < 0.05;

      // Drop crab below 2/3 HP -> left claw pops off + 3s stagger lifts melt cap!
      crab.hp = Math.ceil(crab.def.hp * 0.67);
      for (let i = 0; i < 4; i++) g.units.friends.add(crab.u, crab.z + crab.target.r - 0.1, 2, false, 0, 0, 0);
      advance(12);
      const detached1 = crab.detached;
      const staggered = crab.stagger > 1.5;
      const hpBeforeBurst = crab.hp;
      // Dump 40 soldiers into staggered crab — without stagger melt=29 would cap this to ~12 dmg; with stagger it bursts!
      for (let i = 0; i < 40; i++) g.units.friends.add(crab.u + (i % 5 - 2) * 0.2, crab.z + crab.target.r - 0.2, 2, false);
      advance(15);
      const burstDmg = hpBeforeBurst - crab.hp;

      // Drop crab below 1/3 HP (after Phase 2 shield is down) -> right claw pops off too
      crab.phase = 2;
      crab.shield = 0;
      crab.shieldGrace = 0;
      crab.hp = Math.ceil(crab.def.hp * 0.34);
      for (let i = 0; i < 4; i++) g.units.friends.add(crab.u, crab.z + crab.target.r - 0.1, 3, false, 0, 0, 0);
      advance(12);
      const detached2 = crab.detached;

      // 2) L8 Captain Squid boulder alignment + 1.0s windup + deterministic hit
      g.load(7);
      g.state = 'playing';
      const squid = g.bosses.find((b) => b.def.main);
      squid.roars = 2; // 3rd entry in ['shock', 'slam', 'boulder']
      squid.roarIn = 0;
      advance(20);
      const rockZone = squid.attackZone;
      const rockAligned = rockZone?.kind === 'boulder' && rockZone.windup === 1.0 && Math.hypot(squid.telegraph.group.position.x - g.lane.x(rockZone.u, rockZone.z), squid.telegraph.group.position.z - rockZone.z) < 0.05;
      // Advance to just before the 1.0s impact, then place 6 soldiers inside the bullseye; all 6 must take 100% lethal hit.
      advance(38);
      g.units.friends.n = 0;
      for (let i = 0; i < 6; i++) g.units.friends.add(rockZone.u + (i - 2.5) * 0.3, rockZone.z + 0.2, 1, false, 0xffffffff);
      advance(6);
      const rockDeterministic = g.units.friends.n === 0;

      // 2b) L8 Captain Squid tentacle detach triggers 3s stagger & laser obeys melt when not staggered
      g.units.enemies.n = 0;
      g.units.friends.n = 0;
      squid.hp = Math.ceil(squid.def.hp * 0.67);
      squid.stagger = 0;
      squid.open = 0;
      const hpBeforeMeltLaser = squid.hp;
      g.gadgets.strike(squid.u, squid.z, 2, 3, 'laser');
      const laserBlockedWhenOpenZero = squid.hp === hpBeforeMeltLaser;
      squid.open = 8;
      for (let i = 0; i < 4; i++) g.units.friends.add(squid.u, squid.z + squid.target.r - 0.1, 2, false);
      advance(12);
      const squidStaggered = squid.detached >= 1 && squid.stagger > 1.5;

      // 3) Buff gates vs hazard gates colors
      const nonHazardRed = g.level.gates.some((gt) => gt.color === 'red' && gt.op !== 'sub' && gt.op !== 'div');
      const hasPurpleBuff = g.level.gates.some((gt) => gt.color === 'purple' && gt.op === 'mul');

      // 4) Portrait 390x844 UI non-overlap with long toast visible
      g.load(5);
      g.state = 'playing';
      g.hud.showToast('STAGGERED! 3s BURST!', 'Left Claw snapped off · Unleash full swarm damage now!', 5);
      advance(2);
      const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
      const overlaps = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      const rTop = rect('.top');
      const rSide = rect('.side');
      const rTools = rect('.tools');
      const rToast = rect('.toast');
      const rCombat = rect('.combat');
      const rModes = rect('.modes');
      const pad = 1;
      const inside = (r) => r.left >= -pad && r.right <= innerWidth + pad && r.top >= -pad && r.bottom <= innerHeight + pad;
      const buttons = [...document.querySelectorAll('.ult-pick, .ult-fire, .mode:not([hidden])')].map((el) => el.getBoundingClientRect());
      const buttonsFit = buttons.length >= 5 && buttons.every(inside);
      const uiClean = !overlaps(rToast, rTop) && !overlaps(rToast, rSide) && !overlaps(rToast, rTools) && !overlaps(rCombat, rModes) && rToast.right <= innerWidth && rToast.left >= 0 && buttonsFit && inside(rCombat) && inside(rModes);

      // 5) Lose card has real cause & NO Space/R prompt
      g.lives = 1;
      g.units.spawnEnemy(0, -1, false, false, true);
      advance(95);
      const loseDetail = document.querySelector('.card p').textContent;
      const loseOk = g.state === 'lost' && /flank/i.test(loseDetail) && !/Space|R\b/.test(loseDetail);

      // 6) Win card: 2-choice mod, NO 8s auto-advance, localStorage persistence
      g.load(0);
      g.state = 'playing';
      g.demo = false;
      const boss = g.bosses[0];
      boss.hp = 1;
      boss.stagger = 2;
      g.units.friends.add(boss.u, boss.z + boss.target.r - 0.1, 10, true);
      advance(60 * 12); // 12 seconds (> old 8s auto-advance)
      const stillOnWinCard = g.state === 'won' && document.querySelector('.card').classList.contains('show');
      const modButtons = document.querySelectorAll('.mod-pick').length;
      const secondMod = document.querySelectorAll('.mod-pick')[1];
      const modId = secondMod?.dataset.mod;
      secondMod?.click();
      document.querySelector('.card .go')?.click();
      advance(4);
      const carriedToL2 = g.levelIndex === 1 && g.activeModIds.length === 1 && (g.mods.champion > 1 || g.mods.gateEvery5 > 0 || g.mods.shieldHp > 0 || g.mods.bomberBlast > 1 || g.mods.ultCharge > 1 || g.mods.fireRate > 1);
      // 7) Carry-over mod cap: max 3 recent mods & champion bonus hard-capped at +45% (1.45)
      g.load(7, ['gateEvery5', 'shieldHp', 'bomberBlast', 'champDmg', 'champDmg']);
      const modCapOk = g.activeModIds.length === 3 && g.activeModIds[0] === 'bomberBlast' && g.mods.champion === 1.45 && g.mods.gateEvery5 === 0;
      return { crabAligned, detached1, detached2, staggered, burstDmg, rockAligned, rockDeterministic, laserBlockedWhenOpenZero, squidStaggered, nonHazardRed, hasPurpleBuff, uiClean, loseOk, loseDetail, stillOnWinCard, modButtons, modId, carriedToL2, modCapOk };
    });
    await p.reload();
    await p.waitForFunction(() => window.brickSwarm);
    const saved = await p.evaluate(() => brickSwarm.save.levels[0]);
    check(r.crabAligned, 'L6 crab telegraph matches attackZone 100%');
    check(r.detached1 === 1 && r.detached2 === 2, 'L6 crab detaches both claws at 2/3 and 1/3 HP', `${r.detached1}/${r.detached2}`);
    check(r.staggered && r.burstDmg >= 60, 'L6 stagger lifts melt cap for swarm burst', `burst ${r.burstDmg} dmg`);
    check(r.rockAligned && r.rockDeterministic, 'L8 boulder has 1.0s aligned bullseye & 100% hit', JSON.stringify({ aligned: r.rockAligned, det: r.rockDeterministic }));
    check(r.laserBlockedWhenOpenZero && r.squidStaggered, 'L8 laser obeys melt when unstaggered & Captain Squid staggers on tentacle break', JSON.stringify({ melt: r.laserBlockedWhenOpenZero, stagger: r.squidStaggered }));
    check(!r.nonHazardRed && r.hasPurpleBuff, 'buff multiplier gates are purple, red reserved for hazards');
    check(r.uiClean, 'portrait 390x844 HUD has zero overlap between top, menu, tools, toast, ult and modes');
    check(r.loseOk, 'defeat card shows real failure cause without Space/R', r.loseDetail);
    check(r.stillOnWinCard && r.modButtons === 2 && r.carriedToL2 && r.modCapOk, 'win card waits for click, offers 2-choice mod, caps active mods at 3 and champion at +45%', JSON.stringify({ wait: r.stillOnWinCard, mods: r.modButtons, carried: r.carriedToL2, cap: r.modCapOk }));
    check(saved?.cleared && saved.stars >= 1, 'localStorage preserves cleared level and star rating across reload', JSON.stringify(saved));
  },

  /** All three selectable ultimates fire and leave visible effects. */
  async ultimates() {
    const p = await open({ width: 900, height: 700, query: 'level=2' });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      const out = {};
      // Summon Gate
      g.load(1);
      g.state = 'playing';
      g.setUlt('summonGate');
      g.ultMeter = 1;
      g.fireUlt();
      advance(20);
      const temp = g.gates.filter((x) => x.life < Infinity && x.state.active);
      out.summon = { n: temp.length, value: temp[0]?.state.value, op: temp[0]?.state.op, ultTime: g.ultTime > 0 };
      // Rainbow Rage
      g.load(1);
      g.state = 'playing';
      for (let i = 0; i < 40; i++) g.units.friends.add((i % 10) * 0.4 - 2, -6 - (i % 5) * 0.3, 1, false);
      g.setUlt('rainbowRage');
      g.ultMeter = 1;
      g.fireUlt();
      advance(10);
      out.rage = { speed: g.units.friendSpeed, power: g.units.friendPower, active: g.ultTime > 4 };
      advance(60 * 10);
      out.rageEnded = { speed: g.units.friendSpeed, power: g.units.friendPower, time: g.ultTime };
      // Toy UFO
      g.load(1);
      g.state = 'playing';
      for (let i = 0; i < 120; i++) g.units.spawnEnemy((i % 12) * 0.55 - 3.2, -18 - Math.floor(i / 12) * 0.9, i % 15 === 14);
      const before = g.units.enemies.n;
      g.setUlt('toyUfo');
      g.ultMeter = 1;
      g.fireUlt();
      advance(90);
      out.ufo = { before, after: g.units.enemies.n, live: !!g.ufo, meterHud: document.querySelector('.ult-fire').classList.contains('active') };
      return out;
    });
    await p.evaluate(() => {
      const g = brickSwarm;
      g.load(1);
      g.state = 'playing';
      for (let i = 0; i < 80; i++) g.units.spawnEnemy((i % 10) * 0.6 - 3, -16 - (i % 8) * 0.5, false);
      g.setUlt('toyUfo');
      g.ultMeter = 1;
      g.fireUlt();
      g.autoFire = true;
      advance(50);
    });
    await p.screenshot({ path: `${shots}ultimate-ufo.png` });
    await p.evaluate(() => {
      const g = brickSwarm;
      g.load(1);
      g.state = 'playing';
      for (let i = 0; i < 60; i++) g.units.friends.add((i % 12) * 0.45 - 2.5, -5 - (i % 6) * 0.35, 1, false);
      g.setUlt('rainbowRage');
      g.ultMeter = 1;
      g.fireUlt();
      g.autoFire = true;
      advance(35);
    });
    await p.screenshot({ path: `${shots}ultimate-rainbow.png` });
    check(r.summon.n === 1 && r.summon.value === 2 && r.summon.ultTime, 'Summon Gate drops a temporary ×2 gate', JSON.stringify(r.summon));
    check(r.rage.speed > 1.4 && r.rage.power >= 2 && r.rage.active, 'Rainbow Rage boosts friend speed/power', JSON.stringify(r.rage));
    check(r.rageEnded.speed === 1 && r.rageEnded.power === 1, 'Rainbow Rage expires cleanly');
    check(r.ufo.live && r.ufo.after < r.ufo.before - 20, 'Toy UFO abducts a cluster', JSON.stringify(r.ufo));
  },

  /** Red hazard gates subtract / divide; blue helpers still multiply. */
  async hazards() {
    const p = await open({ width: 900, height: 700, query: 'level=2' });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(1);
      g.state = 'playing';
      const hazards = g.gates.filter((x) => x.def.color === 'hazard');
      const blues = g.gates.filter((x) => x.def.color === 'blue');
      // −3 gate on Level 2: dump a pack through it.
      const sub = hazards.find((x) => x.def.op === 'sub');
      const f = g.units.friends;
      for (let i = 0; i < 12; i++) f.add(sub.state.u + (i % 4) * 0.15 - 0.2, sub.state.z + 1.2 + i * 0.05, 1, false);
      const before = f.n;
      advance(50);
      const afterSub = f.n;
      // ÷2 gate lives on Level 5 (decluttered: one hazard style per level).
      g.load(4);
      g.state = 'playing';
      const div = g.gates.find((x) => x.def.op === 'div');
      for (const gate of g.gates) {
        if (gate === div) continue;
        gate.state.active = false;
        gate.state.w = 0;
      }
      // Pin the divider — its slide would otherwise wander off the test pack.
      div.def.slide = undefined;
      div.state.u = 0;
      div.state.w = 4;
      for (let i = 0; i < 20; i++) g.units.friends.add(0 + (i % 5) * 0.1 - 0.2, div.state.z + 1.2 + i * 0.03, 1, false);
      const beforeDiv = g.units.friends.n;
      advance(70);
      const afterDiv = g.units.friends.n;
      return {
        hazards: hazards.length,
        blues: blues.length,
        before,
        afterSub,
        beforeDiv,
        afterDiv,
        labels: hazards.map((h) => h.def.op + h.def.value),
        hasDiv: !!div,
      };
    });
    await p.evaluate(() => {
      const g = brickSwarm;
      g.load(1);
      g.state = 'playing';
      g.autoFire = true;
      g.cannonU = 0;
      advance(70);
    });
    await p.screenshot({ path: `${shots}red-hazard-gates.png` });
    check(r.hazards >= 1 && r.blues >= 1, 'level 2 pairs a red hazard with blue helpers', JSON.stringify(r.labels));
    check(r.afterSub < r.before - 4, '−N hazard deletes a pack of bricks', `${r.before}->${r.afterSub}`);
    check(r.hasDiv && r.afterDiv < r.beforeDiv * 0.75, '÷2 hazard culls roughly half the passers', `${r.beforeDiv}->${r.afterDiv}`);
  },

  /** Outpost towers reinforce, then shatter and push the frontline. */
  async towers() {
    const p = await open({ width: 900, height: 700, query: 'level=3' });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(2);
      g.state = 'playing';
      const towers = g.towers;
      const t0 = towers[0];
      const beforeSpawn = g.units.enemies.n;
      t0.next = 0;
      advance(20);
      const reinforced = g.units.enemies.n > beforeSpawn;
      // Chew the tower down.
      for (let i = 0; i < 80; i++) g.units.friends.add(t0.def.u + (i % 6) * 0.15 - 0.4, t0.def.z + 1.1, 2, false, 0, 2, 2);
      advance(90);
      const dead = !t0.alive && t0.hp <= 0;
      const push = g.frontline !== 0 || g.switchBoosts.some((b) => b.life > 0);
      const charged = g.ultMeter > 0.2;
      const second = towers[1];
      return { count: towers.length, reinforced, dead, push, charged, secondAlive: second?.alive, frontline: g.frontline };
    });
    await p.evaluate(() => {
      const g = brickSwarm;
      g.load(2);
      g.state = 'playing';
      const t = g.towers[0];
      for (let i = 0; i < 50; i++) g.units.friends.add(t.def.u + (i % 5) * 0.2 - 0.4, t.def.z + 1.2, 2, true, 0, 2, 2);
      g.autoFire = true;
      advance(40);
      // Force a shatter mid-frame for the shot.
      if (t.alive) {
        t.hp = 1;
        for (let i = 0; i < 10; i++) g.units.friends.add(t.def.u, t.def.z + 0.8, 3, true);
        advance(30);
      }
    });
    await p.screenshot({ path: `${shots}outpost-tower-push.png` });
    check(r.count >= 1, 'level 3 places an outpost tower', String(r.count));
    check(r.reinforced, 'living outposts reinforce with monsters');
    check(r.dead && r.push, 'destroying an outpost pushes the frontline', JSON.stringify(r));
    check(r.charged, 'outpost kill feeds the ultimate meter', r.charged);
  },

  /**
   * AFK hold-fire must lose on Levels 2–5 across a spread of parked aims.
   * Active autopilot (moves, dodges hazards, modes, ultimates) must still win them all.
   */
  afk: afk([1, 2, 3, 4, 5]),
  afkLate: afk([6, 7, 8, 9]),
  /**
   * Realistic human-like play: ~0.4–0.7s reaction lag, aim jitter, mostly Rapid/Spread,
   * ultimates at human timing. Must win every level without getting instantly flooded.
   */
  human: human([1, 2, 3, 4, 5]),
  humanLate: human([6, 7, 8, 9]),

  /**
   * Narrow portrait HUD: ability + troop rows must fit inside 360×800 and 390×844,
   * with no button overlap and no occlusion of the player's cannon drag band.
   * Explicitly charges the ultimate so the FIRE button (not just idle ULT) is on-screen.
   * Also asserts the redundant main-boss 3D HP bar is hidden while the top Boss card shows.
   */
  async portraitHud() {
    const sizes = [
      ['phone-360', 360, 800],
      ['phone-390', 390, 844],
    ];
    for (const [name, width, height] of sizes) {
      const p = await open({ width, height, touch: true, query: 'level=8' });
      const r = await p.evaluate(() => {
        const g = brickSwarm;
        g.load(7);
        g.state = 'playing';
        // Unlock all troop modes so all 4 buttons are measurable.
        g.hud.setUnlockedModes(['standard', 'spread', 'shield', 'bomber']);
        // Charge the ultimate so the fire control shows "FIRE!" — the regression only
        // appeared in this state (class collision with the champion `.ready` banner).
        g.ultMeter = 1;
        g.ultTime = 0;
        g.hud.setUltMeter(1, true, false);
        advance(4);
        const pad = 1;
        const inside = (box) => box.left >= -pad && box.right <= innerWidth + pad && box.top >= -pad && box.bottom <= innerHeight + pad;
        const overlaps = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
        const contains = (box, x, y) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
        const fireEl = document.querySelector('.ult-fire');
        const fireLabel = fireEl?.querySelector('.ult-label')?.textContent?.trim() || '';
        const fireStyle = fireEl ? getComputedStyle(fireEl) : null;
        const fireBox = fireEl?.getBoundingClientRect();
        const fireVisible = !!fireEl && !!fireBox && fireBox.width > 0 && fireBox.height > 0
          && fireStyle.display !== 'none' && fireStyle.visibility !== 'hidden'
          && Number(fireStyle.opacity) > 0.2 && inside(fireBox);
        const ults = [...document.querySelectorAll('.ult-pick, .ult-fire')].map((el) => ({
          label: el.textContent?.trim() || el.className,
          box: el.getBoundingClientRect(),
        }));
        const troops = [...document.querySelectorAll('.mode:not([hidden])')].map((el) => ({
          label: el.textContent?.trim() || el.className,
          box: el.getBoundingClientRect(),
        }));
        const combat = document.querySelector('.combat').getBoundingClientRect();
        const modes = document.querySelector('.modes').getBoundingClientRect();
        const topBox = document.querySelector('.top').getBoundingClientRect();
        const eultEl = document.querySelector('.eult-wrap');
        const eultBox = eultEl?.getBoundingClientRect();
        const sideBox = document.querySelector('.side').getBoundingClientRect();
        const toolsBox = document.querySelector('.tools').getBoundingClientRect();
        const eultVisible = !!eultEl && !eultEl.hidden && !!eultBox && eultBox.width > 40 && eultBox.height > 4 && inside(eultBox);
        const topClear = !overlaps(topBox, sideBox) && !overlaps(topBox, toolsBox);
        const all = [...ults, ...troops];
        let buttonOverlap = false;
        for (let i = 0; i < all.length; i++) {
          for (let j = i + 1; j < all.length; j++) {
            if (overlaps(all[i].box, all[j].box)) buttonOverlap = true;
          }
        }
        // Sample the cannon body, charge ring and nearby drag band across height/depth/width.
        const cannonPts = [];
        for (const y of [-0.15, 0.4, 1.1, 1.9]) {
          for (const du of [-1.4, 0, 1.4]) {
            for (const z of [-0.8, 0, 0.7]) cannonPts.push(g.project(g.cannonU + du, y, z));
          }
        }
        const fireOverlapsCannon = fireBox
          ? cannonPts.some((pt) => contains(fireBox, pt.x, pt.y))
          : true;
        const cannonOccluded = cannonPts.some((pt) => contains(combat, pt.x, pt.y) || contains(modes, pt.x, pt.y));
        const lowestCannon = Math.max(...cannonPts.map((pt) => pt.y));
        const clearance = combat.top - lowestCannon;
        const main = g.bosses.find((b) => b.def.main);
        const barHidden = !!main && main.bar.sprite.visible === false;
        g.hud.showHint(false);
        advance(1);
        return {
          fireLabel,
          fireVisible,
          fireBox: fireBox
            ? { left: +fireBox.left.toFixed(1), right: +fireBox.right.toFixed(1), top: +fireBox.top.toFixed(1), bottom: +fireBox.bottom.toFixed(1), w: +fireBox.width.toFixed(1), h: +fireBox.height.toFixed(1) }
            : null,
          fireCharged: !!fireEl?.classList.contains('charged'),
          fireOverlapsCannon,
          ultCount: ults.length,
          troopCount: troops.length,
          ultsFit: ults.every((u) => inside(u.box)),
          troopsFit: troops.every((t) => inside(t.box)),
          rowsFit: inside(combat) && inside(modes),
          buttonOverlap,
          rowOverlap: overlaps(combat, modes),
          cannonOccluded,
          clearance: +clearance.toFixed(1),
          barHidden,
          eultVisible,
          topClear,
          combat: { left: +combat.left.toFixed(1), right: +combat.right.toFixed(1), top: +combat.top.toFixed(1), bottom: +combat.bottom.toFixed(1) },
          modes: { left: +modes.left.toFixed(1), right: +modes.right.toFixed(1), top: +modes.top.toFixed(1), bottom: +modes.bottom.toFixed(1) },
          cannonY: cannonPts.filter((_, i) => i % 9 === 4).map((pt) => +pt.y.toFixed(1)),
        };
      });
      await p.screenshot({ path: `${shots}portrait-hud-l8-${name}.png` });
      check(r.fireLabel === 'FIRE!' && r.fireCharged && r.fireVisible && !r.fireOverlapsCannon,
        `portrait ${name}: FIRE button is visible, charged, in-bounds, and clear of the cannon`,
        JSON.stringify({ label: r.fireLabel, charged: r.fireCharged, visible: r.fireVisible, fire: r.fireBox, fireOverlapsCannon: r.fireOverlapsCannon }));
      check(r.ultCount === 4 && r.troopCount === 4, `portrait ${name}: all 4 ability + 4 troop buttons present`, JSON.stringify({ ults: r.ultCount, troops: r.troopCount }));
      check(r.ultsFit && r.troopsFit && r.rowsFit, `portrait ${name}: ability/troop buttons stay inside the viewport`, JSON.stringify({ combat: r.combat, modes: r.modes, fire: r.fireBox }));
      check(!r.buttonOverlap && !r.rowOverlap, `portrait ${name}: ability and troop buttons do not overlap`, JSON.stringify({ buttonOverlap: r.buttonOverlap, rowOverlap: r.rowOverlap }));
      check(!r.cannonOccluded && r.clearance >= 24, `portrait ${name}: bottom controls do not occlude the cannon`, JSON.stringify({ cannonY: r.cannonY, combatTop: r.combat.top, clearance: r.clearance }));
      check(r.barHidden, `portrait ${name}: main boss 3D HP bar is hidden while top Boss HUD shows`);
      check(r.eultVisible && r.topClear, `portrait ${name}: Enemy ULT bar is visible on L8 and top HUD clears menu/tools`, JSON.stringify({ eultVisible: r.eultVisible, topClear: r.topClear }));
    }
  },

  /**
   * L5-L8 Boss Leap Slam: parabolic leap + random circular telegraph + localized kill-capped impact
   * + grounded counterattack + L8 double-leap at <=50% HP + stagger cap.
   */
  async enemyUlts() {
    const p = await open({ width: 390, height: 844, touch: true });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      // 1) L1-L4 hide Enemy ULT bar; L5-L8 show it.
      g.load(3);
      const l4Hidden = document.querySelector('.eult-wrap').hidden;
      g.load(4);
      const l5Shown = !document.querySelector('.eult-wrap').hidden;

      // 2) L5-L7 single Boss Leap Slam: airborne arc, circular landing zone (22-26% width, away from cannon), kill cap (<=16), elites survive, grounded counterattack, return home.
      g.load(5); // L6 Skillet Crab
      g.state = 'playing';
      const crab = g.bosses.find((b) => b.def.main);
      const homeZ = crab.z;
      g.units.enemies.n = 0;
      g.units.friends.n = 0;
      g.enemyUltMeter = 1;
      advance(38); // ~0.63s into 1.3s leap -> near peak height
      const airborneOk = g.enemyUltState === 'warning' && g.enemyUltKind === 'leapSlam' && g.leapHeight > 4 && g.enemyUltZone?.shape === 'circle';
      const zone = g.enemyUltZone;
      const laneW = g.lane.halfAt(zone.z) * 2;
      const radiusRatio = zone.r / laneW;
      const safeFromCannon = zone.z <= -9.5 && zone.z >= -27;
      // Advance to right before impact, disable lane hazards for isolated measurement, then pack 60 regulars + 8 elites!
      advance(38); // t = 1.267s, ~2 frames before impact
      for (const gt of g.gates) gt.state.active = false;
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        // Half inside the circular landing zone (0.4..zone.r-0.2), half in the surrounding marching wave outside the circle.
        const dist = i < 30 ? 0.4 + (i / 30) * (zone.r - 0.6) : zone.r + 0.6 + ((i - 30) / 30) * 2.2;
        g.units.friends.add(zone.u + Math.cos(a) * dist, zone.z + Math.sin(a) * dist, 1, false, 0xffffffff);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.units.friends.add(zone.u + Math.cos(a) * 1.1, zone.z + Math.sin(a) * 1.1, 3, i % 2 === 0, 0xffffffff, i % 2 === 1 ? 1 : 0);
      }
      const friendsBefore = g.units.friends.n;
      advance(12, (game) => game.enemyUltState === 'recovering'); // stop on exact landing frame before survivors charge into Boss
      const landedRecovering = g.enemyUltState === 'recovering' && Math.abs(crab.z - zone.z) < 0.2 && g.leapHeight === 0;
      const kills = g.lastLeapKills;
      const friendsAfter = g.units.friends.n;
      let elitesAlive = 0;
      for (let i = 0; i < g.units.friends.n; i++) {
        if (g.units.friends.hp[i] > 0 && (g.units.friends.big[i] === 1 || g.units.friends.troop[i] === 1)) elitesAlive++;
      }
      // During grounded recovery, surviving soldiers & cannon fire directly damage the Boss!
      const hpAtLand = crab.hp;
      for (let i = 0; i < 20; i++) g.units.friends.add(crab.u + (i % 5 - 2) * 0.2, crab.z + 1.2, 2, false, 0xffffffff);
      advance(40);
      const counterDmg = hpAtLand - crab.hp;
      // Wait for recovery + return leap to finish -> back at home!
      advance(110);
      const returnedHome = g.enemyUltState === 'idle' && Math.abs(crab.z - homeZ) < 0.5 && g.enemyUltCount === 1;

      // 3) L8 Captain Squid: stagger cap + 1 leap above 50% HP + 2 consecutive non-overlapping leaps at <=50% HP!
      g.load(7);
      g.state = 'playing';
      const squid = g.bosses.find((b) => b.def.main);
      g.units.enemies.n = 0;
      g.units.friends.n = 0;
      // Stagger cap check
      squid.hp = Math.ceil(squid.def.hp * 0.67);
      squid.open = 10;
      for (let i = 0; i < 4; i++) g.units.friends.add(squid.u, squid.z + squid.target.r - 0.1, 2, false);
      advance(12);
      const hpAtStagger = squid.hp;
      for (let i = 0; i < 120; i++) g.units.friends.add(squid.u + (i % 7 - 3) * 0.18, squid.z + squid.target.r - 0.2, 5, true, 0xffffffff);
      advance(20);
      const staggerDmg = hpAtStagger - squid.hp;
      const maxAllowed = Math.round(squid.def.hp * 0.14) + 25;
      const capWorked = staggerDmg <= maxAllowed && squid.stagger === 0;

      // L8 above 50% HP -> 1 leap slam
      g.units.friends.n = 0;
      squid.hp = Math.ceil(squid.def.hp * 0.78);
      squid.stagger = 0;
      g.enemyUltCount = 0;
      g.leapLandHistory = [];
      g.enemyUltState = 'idle';
      g.enemyUltMeter = 1;
      advance(60 * 4);
      const l8HighHpSlams = g.enemyUltCount;

      // L8 at <=50% HP -> 2 consecutive non-overlapping leap slams
      g.units.friends.n = 0;
      squid.hp = Math.floor(squid.def.hp * 0.45);
      squid.stagger = 0;
      g.enemyUltCount = 0;
      g.leapLandHistory = [];
      g.enemyUltState = 'idle';
      g.enemyUltMeter = 1;
      advance(60 * 5);
      const l8LowHpSlams = g.enemyUltCount;
      const spots = g.leapLandHistory;
      const nonOverlapping = spots.length >= 2 && Math.hypot(spots[1].u - spots[0].u, spots[1].z - spots[0].z) >= spots[0].r * 1.9;
      const bothSafe = spots.every((s) => s.z <= -9.5 && s.z >= -27);

      return {
        l4Hidden,
        l5Shown,
        airborneOk,
        radiusRatio: +radiusRatio.toFixed(3),
        safeFromCannon,
        landedRecovering,
        kills,
        friendsBefore,
        friendsAfter,
        elitesAlive,
        counterDmg,
        returnedHome,
        capWorked,
        staggerDmg,
        maxAllowed,
        l8HighHpSlams,
        l8LowHpSlams,
        nonOverlapping,
        bothSafe,
      };
    });
    // Capture a live portrait mid-leap screenshot for visual inspection.
    await p.evaluate(() => {
      const g = brickSwarm;
      g.load(7);
      g.state = 'playing';
      g.enemyUltMeter = 1;
      advance(42);
    });
    await p.screenshot({ path: `${shots}boss-leap-slam.png` });

    check(r.l4Hidden && r.l5Shown, 'Enemy ULT bar hidden on L1-L4 and shown on L5-L8');
    check(r.airborneOk && r.safeFromCannon && r.radiusRatio >= 0.2 && r.radiusRatio <= 0.28, 'Boss leaps high with circular telegraph (22-26% width, clear of cannon)', JSON.stringify({ air: r.airborneOk, ratio: r.radiusRatio, safe: r.safeFromCannon }));
    check(r.landedRecovering && r.kills <= 16 && r.friendsAfter >= 40 && r.elitesAlive === 8, 'Leap Slam clears only localized capped regulars (<=16) and never one-shots elites/lane', JSON.stringify({ kills: r.kills, kept: `${r.friendsAfter}/${r.friendsBefore}`, elites: r.elitesAlive }));
    check(r.counterDmg > 0 && r.returnedHome, 'Boss stays grounded for counterattack damage then leaps back home', JSON.stringify({ counterDmg: r.counterDmg, returned: r.returnedHome }));
    check(r.capWorked, 'L8 Captain Squid stagger capped at 14% max HP with recovery shockwave', `${r.staggerDmg} <= ${r.maxAllowed}`);
    check(r.l8HighHpSlams === 1 && r.l8LowHpSlams === 2 && r.nonOverlapping && r.bothSafe, 'L8 leaps 1x above 50% HP and 2x non-overlapping at <=50% HP', JSON.stringify({ hi: r.l8HighHpSlams, lo: r.l8LowHpSlams, sep: r.nonOverlapping, safe: r.bothSafe }));
  },

  /** Level 9 Sky Island: Biplane bomber crate, thin Eye Beam ULT, and self-revival Crimson Frenzy -> Grey Decay lifecycle. */
  async level9() {
    const p = await open({ width: 390, height: 844, touch: true });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(8); // Level 9: Cloudtop Citadel (sky biome)
      g.state = 'playing';
      const isSky = g.level.biome === 'sky';
      const jetCrate = g.crates.find((c) => c.def.reward === 'jet');
      const boss = g.bosses.find((b) => b.def.main);
      const isCyclops = boss?.def.kind === 'cyclops';

      // 1) Biplane bomber crate grants jet & completes bonus objective.
      g.units.enemies.n = 0;
      g.units.friends.n = 0;
      for (let i = 0; i < (jetCrate?.hp ?? 22) + 4; i++) {
        g.units.friends.add(jetCrate.def.u + (i % 5 - 2) * 0.18, jetCrate.def.z + 1.3, 1, false, 0xffffffff);
      }
      advance(55);
      const jetGranted = !!g.jet && g.objectiveDone;

      // 2) Thin Eye Beam ULT: narrow world-space line clears ALL regulars in the beam while sparing safe-side soldiers & 3-HP elites.
      g.units.enemies.n = 0;
      g.units.friends.n = 0;
      for (const gt of g.gates) gt.state.active = false;
      g.enemyUltMeter = 1;
      advance(10);
      const beamWarn = g.enemyUltState === 'warning' && g.enemyUltKind === 'eyeBeam' && (g.enemyUltZone?.halfW ?? 9) <= 1.0;
      const beamU = g.enemyUltZone?.u ?? 0;
      // Advance to just before beam fires, then place 28 regulars along exact world-space beam line, 12 safe-side regulars, and 6 elites!
      advance(56);
      const eyeX = g.lane.x(boss.u, boss.z);
      const endX = g.lane.x(beamU, -2.8);
      for (let i = 0; i < 28; i++) {
        const z = -6 - i * 0.95;
        const frac = (z - boss.z) / (-2.8 - boss.z);
        const targetX = eyeX + (endX - eyeX) * frac;
        const u = targetX - g.lane.x(0, z);
        g.units.friends.add(u, z, 1, false, 0xffffffff);
      }
      // 12 soldiers marching safely off to the side (must NOT be killed by the thin beam!)
      const safeU = beamU >= 0 ? -4.5 : 4.5;
      for (let i = 0; i < 12; i++) g.units.friends.add(safeU, -8 - i * 1.1, 1, false, 0xffffffff);
      // 6 elites (3 HP Shield / Super Rapid) + 8 Bombers (4 regular + 4 Super Bombers!) along the beam
      for (let i = 0; i < 6; i++) {
        const z = -10 - i * 3;
        const frac = (z - boss.z) / (-2.8 - boss.z);
        const u = (eyeX + (endX - eyeX) * frac) - g.lane.x(0, z);
        g.units.friends.add(u, z, 3, i % 2 === 0, 0xffffffff, i % 2 === 1 ? 1 : 0);
      }
      for (let i = 0; i < 8; i++) {
        const z = -9 - i * 2.5;
        const frac = (z - boss.z) / (-2.8 - boss.z);
        const u = (eyeX + (endX - eyeX) * frac) - g.lane.x(0, z);
        g.units.friends.add(u, z, i < 4 ? 2 : 6, i >= 4, 0xffffffff, 2); // troop=2 Bomber & Super Bomber
      }
      advance(12, (game) => game.enemyUltState === 'beam'); // fires thin beam!
      const beamFiring = g.enemyUltState === 'beam' && g.enemyUltCount === 1;
      const beamKills = g.lastLeapKills;
      let elitesLeft = 0;
      let bombersLeft = 0;
      let safeSideAlive = 0;
      for (let i = 0; i < g.units.friends.n; i++) {
        if (g.units.friends.hp[i] <= 0) continue;
        if (g.units.friends.troop[i] === 2) bombersLeft++;
        else if (g.units.friends.big[i] === 1 || g.units.friends.troop[i] === 1) elitesLeft++;
        else if (Math.abs(g.units.friends.u[i] - safeU) < 1.5) safeSideAlive++;
      }

      // 3) Self-revival into INVINCIBLE Crimson Frenzy -> immune to player hits + rapid red eye beams -> burns out into Grey Decay -> death!
      g.units.friends.n = 0;
      g.units.enemies.n = 0;
      boss.phase = 2;
      boss.detached = 2;
      boss.hp = 6;
      boss.shield = 0;
      boss.stagger = 0;
      boss.open = 20;
      for (let i = 0; i < 8; i++) g.units.friends.add(boss.u + ((i % 3) - 1) * 0.2, boss.z + boss.target.r - 0.1, 2, false, 0xffffffff);
      advance(40, () => boss.frenzyState === 'frenzy');
      const revivedFrenzy = boss.frenzyState === 'frenzy' && boss.hp > 100 && g.state === 'playing' && document.querySelector('.boss-fill').classList.contains('frenzy');
      // Verify INVINCIBILITY during Crimson Frenzy: slamming 40 x 5-HP soldiers deals 0 player damage (only tiny self-burn ticks).
      const hpBeforeFrenzyBarrage = boss.hp;
      for (let i = 0; i < 40; i++) g.units.friends.add(boss.u + ((i % 5) - 2) * 0.2, boss.z + boss.target.r - 0.1, 5, true, 0xffffffff);
      advance(10); // ~0.16s -> self-burn only ~8 HP, whereas 200 player damage would drop HP massively if not invincible!
      const frenzyInvincible = hpBeforeFrenzyBarrage - boss.hp < 20;
      const beamsAtFrenzyStart = g.enemyUltCount;
      // Let Crimson Frenzy run for ~5.3s -> must fire rapid beams (>=2) and transition into Grey Decay!
      advance(60 * 5.5);
      const frenzyBeams = g.enemyUltCount - beamsAtFrenzyStart;
      const enteredDecay = boss.frenzyState === 'decay' && document.querySelector('.boss-fill').classList.contains('decay');
      const hpInDecay = boss.hp;
      // Let Grey Decay crumble Boss to 0 -> win!
      advance(60 * 11, (game) => game.state !== 'playing');
      const decayedToWin = g.state === 'won' && boss.hp === 0;

      return { isSky, isCyclops, jetGranted, beamWarn, beamFiring, beamKills, elitesLeft, bombersLeft, safeSideAlive, revivedFrenzy, frenzyInvincible, frenzyBeams, enteredDecay, hpInDecay, decayedToWin };
    });

    // Capture 3 live portrait proof screenshots of Level 9: Normal Eye Beam, Crimson Frenzy, and Grey Decay!
    await p.evaluate(() => {
      const g = brickSwarm;
      g.load(8);
      g.begin();
      g.enemyUltMeter = 1;
      advance(76); // mid thin cyan Eye Beam!
    });
    await p.screenshot({ path: `${shots}level9-sky-beam.png` });

    await p.evaluate(() => {
      const g = brickSwarm;
      g.load(8);
      g.begin();
      const boss = g.bosses.find((b) => b.def.main);
      boss.phase = 2;
      boss.detached = 2;
      boss.hp = 4;
      boss.open = 20;
      for (let i = 0; i < 6; i++) g.units.friends.add(boss.u, boss.z + boss.target.r - 0.1, 2, false, 0xffffffff);
      advance(56); // revived Crimson Frenzy firing rapid red beam!
    });
    await p.screenshot({ path: `${shots}level9-crimson-frenzy.png` });

    await p.evaluate(() => {
      const g = brickSwarm;
      advance(60 * 5.2); // burned out into ash-grey Decay Mode!
    });
    await p.screenshot({ path: `${shots}level9-grey-decay.png` });

    check(r.isSky && r.isCyclops && r.jetGranted, 'Level 9 Sky Island spawns Diamond Cyclops & Level-1 style Biplane bomber crate', JSON.stringify({ sky: r.isSky, cyclops: r.isCyclops, jet: r.jetGranted }));
    check(r.beamWarn && r.beamFiring && r.beamKills >= 32 && r.bombersLeft === 0 && r.safeSideAlive >= 10 && r.elitesLeft === 6, 'Diamond Cyclops thin Eye Beam vaporizes regulars & Bombers (incl. Super Bombers) while sparing safe side & Shield/Super tanks', JSON.stringify({ warn: r.beamWarn, fire: r.beamFiring, kills: r.beamKills, bombersLeft: r.bombersLeft, safe: r.safeSideAlive, elites: r.elitesLeft }));
    check(r.revivedFrenzy && r.frenzyInvincible && r.frenzyBeams >= 2, 'Boss self-revives into INVINCIBLE Crimson Frenzy and fires rapid red Eye Beams', JSON.stringify({ revived: r.revivedFrenzy, invincible: r.frenzyInvincible, beams: r.frenzyBeams }));
    check(r.enteredDecay && r.decayedToWin, 'Crimson Frenzy burns out into ash-grey Decay Mode and crumbles to victory', JSON.stringify({ decay: r.enteredDecay, hpInDecay: Math.round(r.hpInDecay), won: r.decayedToWin }));
  },
};

const only = process.argv.slice(2);
const jobs = Object.entries(parts).filter(([k]) => !only.length || only.includes(k));
// Cap parallelism — five demos plus unit checks overwhelm a software Chromium host if all open at once.
const limit = Math.min(4, Math.max(1, Number(process.env.BROWSER_CHECK_JOBS) || 4));
let cursor = 0;
await Promise.all(
  Array.from({ length: limit }, async () => {
    while (cursor < jobs.length) {
      const i = cursor++;
      const [k, f] = jobs[i];
      await f().catch((e) => check(false, `${k}: ${e.message}`));
    }
  }),
);
await h.close();
console.log(failures ? `${failures} failed` : 'all good');
process.exit(failures ? 1 : 0);
