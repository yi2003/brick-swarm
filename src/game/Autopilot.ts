import type { Game } from './Game';
import { boostAt } from './UnitSystem';

/** Plays the way a decent player would: walk a straight line up the lane in the mind, count what it earns, aim there. */
export class Autopilot {
  target = 0;
  private wait = 0;

  update(game: Game, dt: number) {
    this.wait -= dt;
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

  private score(game: Game, u: number, front: number) {
    const { level } = game;
    if (game.bridgeHp > 0) return 1;
    let z = -1.6;
    let t = 0;
    let worth = 1;
    const step = 0.5;
    const seen = new Set<number>();
    for (const w of level.walls) if (Math.abs(u - w.u) < 0.55) return 0;
    while (z > -38) {
      t += step / (7.4 * boostAt(level.boosts, u, z));
      z -= step;
      for (const [i, c] of game.crates.entries()) {
        if (c.hp <= 0 || Math.abs(c.def.u - u) > 1.4 || Math.abs(c.def.z - z) > 0.8) continue;
        // Worth chasing only while the monsters are still well up the lane.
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
