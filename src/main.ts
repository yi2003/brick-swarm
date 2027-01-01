import './style.css';
import { Game } from './game/Game';
import { LEVELS } from './game/LevelData';

const query = new URLSearchParams(location.search);
const game = new Game(document.getElementById('view') as HTMLCanvasElement, {
  level: Math.min(LEVELS.length, Math.max(1, Number(query.get('level')) || 1)) - 1,
  demo: query.get('demo') === '1',
  clean: query.get('hud') === '0',
});
game.start();
if (query.has('debug')) Object.assign(window, { brickSwarm: game });
