// Drives the real game in headless, software-rendered Chromium on a clock that only moves when told to,
// so a run is measured in the player's seconds however slowly this machine draws.
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

export async function start() {
  const server = await createServer({ root, logLevel: 'warn', server: { port: 4417, strictPort: false, open: false } });
  await server.listen();
  const browser = await launch();
  const url = server.resolvedUrls.local[0];
  return {
    browser,
    async open({ width = 540, height = 960, touch = false, query = '', onProblem = (m) => console.log('PROBLEM', m) } = {}) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      page.on('pageerror', (e) => onProblem(`page error: ${e.message}`));
      page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/GPU stall|swiftshader|software/i.test(m.text()) && onProblem(`console ${m.type()}: ${m.text()}`));
      await page.addInitScript(() => {
        let queue = [];
        let clock = 1000;
        window.requestAnimationFrame = (f) => queue.push(f);
        window.cancelAnimationFrame = () => {};
        /** Plays n frames of 1/60 s, drawing only the last; stops early when stop(game) is true. */
        window.advance = (n, stop) => {
          const g = window.brickSwarm;
          const render = g.renderer.render;
          let i = 0;
          for (; i < n; i++) {
            const done = stop?.(g);
            const last = i === n - 1 || done;
            g.renderer.render = last ? render : () => {};
            const due = queue;
            queue = [];
            clock += 1000 / 60;
            for (const f of due) f(clock);
            if (done) break;
          }
          g.renderer.render = render;
          return i;
        };
      });
      await page.goto(`${url}?debug&${query}`);
      await page.waitForFunction(() => window.brickSwarm);
      await page.evaluate(() => {
        brickSwarm.adaptive = false;
        advance(2);
      });
      return page;
    },
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
