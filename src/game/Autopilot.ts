import type { Game } from './Game';
import { MODES } from './Modes';
import type { ModeId } from './Modes';
import { boostAt } from './UnitSystem';

/** Plays the way a decent player would: walk a straight line up the lane in the mind, count what it earns, aim there. */
export class Autopilot {
  target = 0;
  private wait = 0;
  private modeWait = 0;

  update(game: Game, dt: number) {
    if (game.picking) {
      game.pickUpgrade(0);
      return;
    }
    this.wait -= dt;
    this.modeWait -= dt;
    if (this.modeWait <= 0) {
      this.modeWait = 4.5;
      this.pickMode(game);
    }
    if (this.wait > 0) return;
    this.wait = 0.12;
    const { level, lane } = game;
    const front = game.enemyFront();
    let best = -1;
    const reach = lane.halfAt(0) - 1.2;
    for (let u = -reach; u <= reach; u += 0.25) {
      const score = this.score(game, u, front) - Math.abs(u - game.cannonU) * 0.06;
      if (score > best) {
        best = score;
        this.target = u;
      }
    }
    if (!level.gates.length) this.target = 0;
  }

  private pickMode(game: Game) {
    const main = game.bosses.find((b) => b.def.main && b.hp > 0);
    let next: ModeId = 'standard';
    if (main && main.shield > 0) next = 'bomber';
    else if (main && main.roar >= 0 && main.attack) next = 'shield';
    else if (game.level.gates.filter((g) => Math.abs(g.z + 10) < 8).length >= 2) next = Math.random() < 0.55 ? 'spread' : 'standard';
    else if (game.enemyFront() > -14) next = 'shield';
    else next = MODES[(Math.random() * 3) | 0].id;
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
    // Prefer lanes with live TNT / bounce pads when the front is still distant.
    for (const p of game.props) {
      if (!p.alive) continue;
      if (Math.abs(p.def.u - u) < 1.2 && front < -16) worth += p.def.kind === 'tnt' ? 8 : p.def.kind === 'bounce' ? 3 : 2;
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
      game.gates.forEach((g, i) => {
        if (seen.has(i) || g.state.z < z || Math.abs(game.gateU(i, t) - u) > g.state.w / 2 - 0.2) return;
        seen.add(i);
        worth *= g.state.op === 'mul' ? g.state.value : g.state.value + 1;
      });
    }
    return worth;
  }
}
