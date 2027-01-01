# Brick Swarm

A tabletop toy crowd-cannon game: a wind-up brick cannon fires brick soldiers up a fenced lane, gates multiply them,
crates unlock power-ups, and the crowd takes apart a giant brick boss.
Vite, TypeScript and Three.js. Every mesh, texture and sound is generated in code; there are no asset files.

    npm install
    npm run dev            # play
    npm run build          # type-check and bundle to dist/
    npm run check:browser  # plays the game in headless Chromium, under a minute; pictures go to screenshots/

`check:browser` always uses software rendering. Name parts to run only those: `npm run check:browser -- gates crates`.

| Input | Action |
| --- | --- |
| Drag, A / D, arrows | slide the cannon |
| Hold mouse, touch or Space | fire |
| Release, or tap Space, when the ring is full | launch the golden champion |
| F | auto-fire |
| R | restart (Space also retries after a loss) |
| 1 to 4 | jump to a level |
| M | mute |
| H | hide the HUD for recording; the boss's own bar stays in the scene |
| P, or `?demo=1` | autopilot, which plays through every level |

Also in the URL: `?level=3` starts there, `?hud=0` starts clean, `?debug` exposes the game as `window.brickSwarm`.

## Rules worth knowing

- Five barricade bricks guard the cannon. Each monster that gets through takes one (big ones take two); when all are gone you lose.
- `×` gates copy the unit that walks through, super bricks included. `+` gates add that many basic soldiers beside it. Side-by-side pairs are a choice: pick a path or split the crowd.
- Crates drop toys: twin/triple barrels, airstrike jet, golem, plus a patch kit (mend barricade), wind-up drum (turbo fire) and spring swarm (golden supers).
- At 1,800 soldiers the surplus turns into golden super bricks worth three each.
- A boss can only be chipped so fast (`melt` in `LevelData.ts`). Surplus soldiers bounce off and crowd round it. Champions, golems and bombs ignore that limit.

## How it fits together

- `game/LevelData.ts` holds everything about the four levels: lane shape, gates, crates, waves, bosses. Balance lives here.
- `game/Lane.ts`: the simulation runs in lane space (distance off the centre line, distance along it). Curves and slopes are applied only when drawing.
- `game/UnitSystem.ts` keeps both crowds in typed arrays, drawn as one `InstancedMesh` each, with a spatial hash grid for separation and combat and a per-unit gate bitmask.
- `game/Backdrop.ts` draws the desk and props once, blurs them by distance from the lane and shows the result as a still background. It is redrawn when the level or window size changes.
- `game/Kit.ts` glues studded bricks into single meshes; `game/ToyModels.ts` builds the toys from it; `game/LevelScene.ts` builds the lane.
- `game/Game.ts` owns the loop, input, bosses, allies and level flow. `Hud.ts`, `VFX.ts`, `AudioEngine.ts` and `Autopilot.ts` do what their names say.

The game lowers its render resolution, then drops crowd shadows, when frames run slower than about 51 fps.
