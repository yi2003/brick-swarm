import type { Game } from './Game';
import { propU } from './Gadgets';
import type { ModeId } from './Modes';
import { boostAt } from './UnitSystem';

const CROWD_CONTROL = new Set<string>(['magnet', 'laser']);

/** Plays the way a decent player would: walk a straight line up the lane in the mind, count what it earns, aim there. */
export class Autopilot {
  target = 0;
  /**
   * Only pause fire when a real swarm exists and the nearest red hazard is about to eat it.
   * Pausing from frame one starves the lane (peak soldiers stays near zero).
   */
  holdFire = false;
  private wait = 0;
  private modeWait = 0;
  private ultWait = 0;

  update(game: Game, dt: number) {
    this.wait -= dt;
    this.modeWait -= dt;
    this.ultWait -= dt;
    if (this.modeWait <= 0) {
      this.modeWait = 4.5;
      this.pickMode(game);
    }
    if (this.ultWait <= 0 && game.ultMeter >= 1) {
      const hasShieldedEnemies = (() => {
        const e = game.units.enemies;
        for (let i = 0; i < e.n; i++) if (e.hp[i] > 0 && e.troop[i] === 2 && e.bounce[i] === 1) return true;
        return false;
      })();
      const counterNeeded = hasShieldedEnemies || game.enemyUltState === 'recovering';
      if (counterNeeded || game.enemyUltState !== 'warning') {
        this.ultWait = 1.2;
        if (game.towers.some((t) => t.alive) || hasShieldedEnemies) game.setUlt('toyUfo');
        else if (game.units.friends.n > 35 || game.enemyUltState === 'recovering') game.setUlt('rainbowRage');
        else game.setUlt('summonGate');
        game.fireUlt();
      }
    }
    if (this.wait > 0) {
      this.holdFire = this.shouldHold(game, this.target);
      return;
    }
    this.wait = 0.1;
    const { level, lane } = game;
    const front = game.enemyFront();
    let best = -1;
    const reach = lane.halfAt(0) - 1.2;
    for (let u = -reach; u <= reach; u += 0.25) {
      const score = this.score(game, u, front) - Math.abs(u - game.cannonU) * 0.05;
      if (score > best) {
        best = score;
        this.target = u;
      }
    }
    if (!level.gates.length) this.target = 0;
    this.holdFire = this.shouldHold(game, this.target);
  }

  private shouldHold(game: Game, u: number) {
    if (game.units.strength < 25) return false;
    let nearest: { i: number; z: number } | null = null;
    for (const [i, g] of game.gates.entries()) {
      if (!g.state.active || (g.state.op !== 'sub' && g.state.op !== 'div')) continue;
      if (g.state.z > -8 || g.state.z < -20) continue;
      if (!nearest || g.state.z > nearest.z) nearest = { i, z: g.state.z };
    }
    if (!nearest) return false;
    const g = game.gates[nearest.i];
    const travel = Math.max(0.2, (-1.6 - g.state.z) / 7.4);
    const gu = game.gateU(nearest.i, travel);
    return Math.abs(gu - u) <= g.state.w / 2 - 0.35;
  }

  private pickMode(game: Game) {
    const unlocked = game.unlockedModes();
    const has = (id: ModeId) => unlocked.includes(id);
    const main = game.bosses.find((b) => b.def.main && b.hp > 0);
    const e = game.units.enemies;
    let flankThreat = false;
    for (let i = 0; i < e.n; i++) {
      if (e.hp[i] > 0 && e.troop[i] === 1 && e.z[i] > -16) {
        flankThreat = true;
        break;
      }
    }
    let next: ModeId = 'standard';
    const healthy = game.units.friends.n > 55;
    if (flankThreat && has('spread')) next = healthy && has('bomber') && Math.random() < 0.3 ? 'bomber' : 'spread';
    else if (healthy && game.towers.some((t) => t.alive && t.hp < t.def.hp) && has('bomber')) next = 'bomber';
    else if (healthy && main && main.shield > 0 && has('bomber')) next = 'bomber';
    else if (healthy && main && main.roar >= 0 && main.attack === 'slam' && has('shield')) next = 'shield';
    else if (game.level.gates.filter((g) => Math.abs(g.z + 10) < 8).length >= 2 && has('spread')) next = Math.random() < 0.55 ? 'spread' : 'standard';
    else if (game.enemyFront() > -14 && healthy && has('shield')) next = 'shield';
    else next = Math.random() < 0.7 ? (Math.random() < 0.6 ? 'standard' : 'spread') : (unlocked[(Math.random() * unlocked.length) | 0] ?? 'standard');
    if (next !== game.mode) game.setMode(next);
  }

  private score(game: Game, u: number, front: number) {
    const { level } = game;
    if (game.bridgeHp > 0) return 1;
    let z = -1.6;
    let t = 0;
    let worth = 1;
    const step = 0.5;
    const seen = new Set<number>();
    for (const w of level.walls) if (Math.abs(u - w.u) < 0.55) return 0;
    // Dodge L5-L8 Leap Slam red landing circle or L9 thin Eye Beam line; counterattack grounded Boss when recovering.
    if (game.enemyUltKind === 'eyeBeam' && (game.enemyUltState === 'warning' || game.enemyUltState === 'beam') && game.enemyUltZone) {
      const ez = game.enemyUltZone;
      if (Math.abs(u - ez.u) < ez.halfW + 0.55) return 0.08;
      worth += 5;
    } else if (game.enemyUltState === 'warning' && game.enemyUltZone) {
      const ez = game.enemyUltZone;
      if (Math.abs(u - ez.u) < ez.r + 0.4) {
        if (ez.z > -16) return 0.15;
        worth *= 0.45;
      } else {
        worth += 4;
      }
    } else if (game.enemyUltState === 'recovering' && game.enemyUltZone) {
      const ez = game.enemyUltZone;
      if (Math.abs(u - ez.u) < 2.2) worth += 9;
    }
    // Prefer lanes with live TNT / bounce pads when the front is still distant.
    for (const p of game.props) {
      if (!p.alive || Math.abs(propU(p.def, game.clock + 1.5) - u) >= 1.2) continue;
      const ready = p.cool <= 0 && p.active <= 0;
      if (p.def.kind === 'tnt' && front < -16) worth += 8;
      else if (p.def.kind === 'bounce' && front < -16) worth += 3;
      else if (p.def.kind === 'switch' && front < -16) worth += 2;
      // Crowd control is worth its bricks once the swarm is within its reach.
      else if (CROWD_CONTROL.has(p.def.kind) && ready && game.clock > 8 && front > p.def.z - 6 && game.units.enemies.n > 30) worth += 14;
      else if (p.def.kind === 'toaster' && ready && game.clock > 6) worth += 5;
    }
    // Intercept fast flank runners & vanguard/disruptor elites closing in on the barricade bricks.
    const e = game.units.enemies;
    for (let i = 0; i < e.n; i++) {
      if (e.hp[i] <= 0 || e.troop[i] === 0 || e.z[i] < -14) continue;
      if (Math.abs(e.u[i] - u) < 1.9) worth += (e.troop[i] === 1 ? 10 : 7) + (e.z[i] + 14) * 1.5;
    }
    // Only hunt outposts once a real swarm exists — early chase walks into red gates empty-handed.
    if (game.units.strength > 50 || game.clock > 18) {
      for (const tower of game.towers) {
        if (!tower.alive) continue;
        if (Math.abs(tower.def.u - u) < 1.6 && front < tower.def.z + 4) worth += 22 / Math.sqrt(tower.hp);
      }
    }
    while (z > -38) {
      t += step / (7.4 * Math.max(boostAt(level.boosts, u, z), boostAt(game.units.extraBoosts, u, z)));
      z -= step;
      for (const [i, c] of game.crates.entries()) {
        if (c.hp <= 0 || Math.abs(c.def.u - u) > 1.4 || Math.abs(c.def.z - z) > 0.8) continue;
        const calm = front < -17;
        return calm ? (worth * 60) / Math.sqrt(c.hp) + 4 - i * 0.1 : 0.5;
      }
      if (z < front && front > -10) break;
      for (const p of game.props) {
        // A portal carries the walk to its far end, past the gates between.
        if (p.def.kind !== 'portal' || Math.abs(p.def.z - z) > step / 2 || Math.abs(propU(p.def, game.clock + t) - u) > 0.8) continue;
        u = p.def.toU ?? u;
        z = p.def.toZ ?? z;
        game.gates.forEach((g, i) => void (g.state.z > z && seen.add(i)));
        worth *= 1.6;
      }
      game.gates.forEach((g, i) => {
        if (!g.state.active || seen.has(i) || g.state.z < z || Math.abs(game.gateU(i, t) - u) > g.state.w / 2 - 0.2) return;
        seen.add(i);
        // Avoid gates that are flashing to flip into a red hazard!
        if (g.flipWarnTime > 0 || g.state.op === 'sub') worth *= Math.max(0.08, 1 - g.state.value * 0.22);
        else if (g.state.op === 'div') worth /= Math.max(2.4, g.state.value + 0.5);
        else worth *= g.state.op === 'mul' ? g.state.value : g.state.value + 1;
      });
    }
    return worth;
  }
}
