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

/** The autopilot, which plays by the same rules as a person, must be able to win each level. */
const demo = (level) => async () => {
  const p = await open({ query: `demo=1&level=${level}` });
  const mid = await p.evaluate(() => {
    advance(60 * 15, (g) => g.state !== 'playing');
    return brickSwarm.units.friends.n + brickSwarm.units.enemies.n;
  });
  await p.screenshot({ path: `${shots}level-${level}.png` });
  const end = await p.evaluate(() => {
    advance(60 * 150, (g) => g.state !== 'playing');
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
  check(next.level === (level % 5) + 1 && next.state === 'playing', `level ${level} leads on to the next`, `level ${next.level}`);
};

const parts = {
  demo1: demo(1),
  demo2: demo(2),
  demo3: demo(3),
  demo4: demo(4),
  demo5: demo(5),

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
      // Level 1 twin + jet, Level 2 golem, Level 3 jet (boost lane).
      for (const [level, crate] of [[0, 0], [0, 1], [1, 1], [2, 2]]) {
        g.load(level);
        g.state = 'playing';
        const c = g.crates[crate];
        const hp = c.hp;
        for (let i = 0; i < hp - 1; i++) f.add(c.def.u + (i % 5) * 0.2 - 0.4, c.def.z + 1.5 + i * 0.03, 1, false);
        advance(90);
        const left = c.hp;
        f.add(c.def.u, c.def.z + 1.5, 1, false);
        advance(40, () => c.hp <= 0);
        const got = { twin: g.barrels === 2, triple: g.barrels === 3, jet: !!g.jet, golem: g.giants.some((x) => x.kind === 'golem') }[c.def.reward];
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
    for (const c of r.out) check(c.left === 1 && c.broken && c.got, `crate ${c.hp} counts down and grants ${c.reward}`);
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
    const full = await get(() => (advance(60 * 12, (g) => (g.picking && g.pickUpgrade(0), g.charge >= 1)), brickSwarm.charge));
    await p.keyboard.up('Space');
    const champ = await get(() => (advance(2), { n: brickSwarm.giants.filter((g) => g.kind === 'champion').length, c: brickSwarm.charge }));
    check(full === 1 && champ.n === 1 && champ.c < 0.1, 'a full charge launches the champion on release');
    const lost = await get(() => {
      advance(60 * 120, (g) => (g.picking && g.pickUpgrade(0), g.state !== 'playing'));
      const s = brickSwarm.state;
      advance(90);
      return { s, card: document.querySelector('.card h1')?.textContent ?? '', shown: document.querySelector('.card').classList.contains('show') };
    });
    check(lost.s === 'lost' && lost.shown, 'the swarm reaching the cannon loses', lost.card);
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${shots}lost.png` });
    await p.keyboard.press('Space');
    check(await get(() => brickSwarm.state === 'ready' && brickSwarm.clock === 0 && !document.querySelector('.card').classList.contains('show')), 'Space retries at once');
    for (const n of [2, 3, 4, 5, 1]) {
      await p.keyboard.press(`Digit${n}`);
      const l = await get(() => (advance(3), brickSwarm.levelIndex + 1));
      if (l !== n) check(false, `key ${n} jumps to level ${n}`, l);
    }
    check(true, 'keys 1 to 5 jump between levels');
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
    const cdp = await p.context().newCDPSession(p);
    const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: box.y }] });
    await touch('touchStart', box.x);
    // Step the drag so software Chromium under load does not coalesce the whole swipe away.
    for (const dx of [20, 40, 60, 80]) {
      await touch('touchMove', box.x + dx);
      await p.evaluate(() => advance(2));
    }
    const r = await p.evaluate(() => (advance(40), { u: brickSwarm.cannonU, n: brickSwarm.units.friends.n, x: brickSwarm.project(brickSwarm.cannonU, 0.5, 0).x }));
    check(r.n > 2 && r.x - box.x > 50, 'touch drag aims and fires', `cannon moved ${(r.x - box.x).toFixed(0)} px for an 80 px drag`);
    await touch('touchEnd');
    check(await p.evaluate(() => !brickSwarm.firing), 'lifting the finger stops firing');
    await p.locator('.side .stud').nth(2).tap();
    check(await p.evaluate(() => brickSwarm.levelIndex === 2), 'level buttons work by touch');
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
        for (let i = 0; i < 5; i++) g.load(i), advance(1);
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
      for (const f of ['fire', 'clash', 'knock', 'bossHit', 'reward', 'blast', 'jet', 'drum', 'marble', 'beacon', 'charged', 'champion', 'roar', 'breach', 'win', 'lose', 'mode', 'pick', 'lever', 'bounce']) a[f]();
      a.gate(3);
      a.gate(10);
      return { state: a.ctx.state, played: Object.keys(a.last).length };
    });
    check(r.state === 'running' && r.played >= 20, 'all sounds play after the first click', `${r.played} voices`);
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

  /** Roguelite 3-choice picker opens at wave milestones and applies a card. */
  async upgrades() {
    const p = await open({ width: 540, height: 960 });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(0);
      g.state = 'playing';
      g.clock = g.level.waves[2].at;
      g.nextWave = 2;
      g.nextWaveAt = g.level.waves[2].at;
      advance(3);
      const open = g.picking && document.querySelector('.upgrade').classList.contains('show') && g.upgradeOffer.length === 3;
      const names = g.upgradeOffer.map((u) => u.name);
      advance(2);
      return { open, names, rateBefore: g.mods.fireRate };
    });
    await p.screenshot({ path: `${shots}upgrade-picker.png` });
    check(r.open, 'upgrade picker shows three cards at wave 3', r.names.join(' / '));
    await p.keyboard.press('Digit1');
    const after = await p.evaluate(() => {
      const g = brickSwarm;
      advance(4);
      return { picking: g.picking, owned: [...g.ownedUpgrades], rate: g.mods.fireRate, wave: g.nextWave };
    });
    check(!after.picking && after.owned.length === 1 && after.wave === 3, 'key 1 picks a card and resumes waves', JSON.stringify(after));
  },

  /** Mode HUD + hotkeys change troop colour / fire pattern. */
  async modes() {
    const p = await open({ width: 540, height: 960 });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(0);
      g.state = 'playing';
      const out = [];
      for (const [key, id] of [['KeyQ', 'standard'], ['KeyW', 'spread'], ['KeyE', 'shield'], ['KeyT', 'bomber']]) {
        g.setMode(id);
        advance(2);
        g.cooldown = 0;
        g.autoFire = true;
        advance(20);
        const f = g.units.friends;
        const troops = Array.from(f.troop.subarray(0, f.n));
        out.push({ id: g.mode, n: f.n, troop: troops[0] ?? -1, hud: document.querySelector(`.mode[data-mode="${id}"]`).classList.contains('on') });
        g.autoFire = false;
        g.load(0);
        g.state = 'playing';
      }
      return out;
    });
    await p.keyboard.press('KeyW');
    await p.evaluate(() => (brickSwarm.state = 'playing', brickSwarm.autoFire = true, advance(25)));
    await p.screenshot({ path: `${shots}mode-switcher.png` });
    check(r.every((x) => x.hud), 'mode buttons highlight the active troop');
    check(r.find((x) => x.id === 'spread').n >= 4, 'spread fires a wide fan', r.find((x) => x.id === 'spread').n);
    check(r.find((x) => x.id === 'shield').troop === 1, 'shield mode spawns tank bricks');
    check(r.find((x) => x.id === 'bomber').troop === 2, 'bomber mode spawns blast bricks');
  },

  /** Arena TNT chains, switches flip, bounce pads vault. */
  async props() {
    const p = await open({ width: 540, height: 960, query: 'level=1' });
    const r = await p.evaluate(() => {
      const g = brickSwarm;
      g.load(0);
      g.state = 'playing';
      const tnts = g.props.filter((x) => x.def.kind === 'tnt');
      const bounce = g.props.find((x) => x.def.kind === 'bounce');
      // Detonate the first barrel by walking soldiers into it.
      const t0 = tnts[0];
      for (let i = 0; i < 8; i++) g.units.friends.add(t0.def.u + (i % 3) * 0.1, t0.def.z + 0.4, 1, false);
      for (let i = 0; i < 40; i++) g.units.spawnEnemy(t0.def.u + (i % 5) * 0.3 - 0.6, t0.def.z - 1.2 - (i % 4) * 0.4, false);
      const before = g.units.enemies.n;
      advance(45);
      const tntDead = tnts.filter((t) => !t.alive).length;
      const after = g.units.enemies.n;
      // Bounce pad vault.
      g.load(0);
      g.state = 'playing';
      const pad = g.props.find((x) => x.def.kind === 'bounce');
      const j = g.units.friends.add(pad.def.u, pad.def.z + 0.2, 1, false);
      advance(20);
      const vaulted = g.units.friends.n > 0 && (g.units.friends.vy[0] > 2 || g.units.friends.z[0] < pad.def.z - 0.5 || g.units.friends.y[0] > 0.2);
      // Switch on level 2.
      g.load(1);
      g.state = 'playing';
      const sw = g.props.find((x) => x.def.kind === 'switch');
      for (let i = 0; i < 6; i++) g.units.friends.add(sw.def.u, sw.def.z + 0.35, 1, false);
      advance(40);
      return { tntDead, before, after, vaulted, switchOn: sw.on, boosts: g.switchBoosts.length, props: g.props.length };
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
    check(r.tntDead >= 2 && r.after < r.before, 'TNT barrels chain-clear nearby monsters', `${r.tntDead} barrels, ${r.before}->${r.after}`);
    check(r.vaulted, 'bounce pad launches bricks');
    check(r.switchOn && r.boosts >= 1, 'track switch enables a lane boost');
  },

  /** Boss telegraphs, phase 2 shield, and weak-core damage. */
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
      if (b.hp > 0) {
        b.roarIn = 0;
        advance(16);
      }
      return { tele, shielded, tag, shield: b.shield, hp: b.hp, phase: b.phase, attack: b.attack, shell: b.shell.group.visible, grace: b.shieldGrace };
    });
    await p.screenshot({ path: `${shots}boss-phase-shield.png` });
    check(r.tele, 'boss wind-up shows a telegraph', String(r.attack));
    check(r.phase === 2 && r.tag, 'phase 2 HUD tag appears', `phase ${r.phase}, hp ${r.hp}`);
    check(r.shielded, 'phase 2 raises a toy-brick shield', `shield ${r.shield}, grace ${r.grace?.toFixed?.(2)}`);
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
