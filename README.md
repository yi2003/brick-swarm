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
| Q / W / E / T | troop modes: Rapid, Spread, Shield, Bomber |
| Bottom mode buttons | same troop switch on touch |
| Ult chips + ULT button / `U` | pick and fire a charged ultimate |
| F | auto-fire |
| R | restart (Space also retries after a loss) |
| 1 to 8 | jump to a level |
| M | mute |
| H | hide the HUD for recording; the boss's own bar stays in the scene |
| P, or `?demo=1` | autopilot, which plays through every level |

Also in the URL: `?level=3` starts there, `?hud=0` starts clean, `?debug` exposes the game as `window.brickSwarm`.

## Rules worth knowing

- Five barricade bricks guard the cannon. Each monster that gets through takes one (big ones take two); when all are gone you lose.
- `×` gates copy the unit that walks through, super bricks included. `+` gates add that many basic soldiers beside it. Side-by-side pairs are a choice: pick a path or split the crowd.
- Base fire rate is deliberately slow — swarm size comes from gates, not cannon spam. Twin barrels add parallel streams without also multiplying trigger rate; drum / boost strips are soft-capped.
- Crates drop toys: twin/triple barrels, airstrike jet, golem, patch kit, wind-up drum, spring swarm, bowling marble (Levels 4 and 8) and glow beacon (Level 5).
- Troop modes trade rate for width, armor or blast: Rapid, Spread shotgun, Shield tanks, Bomber pierce. They are tuned to win about equally often; gates copy a brick's hp and blast too, so small changes in `Modes.ts` go a long way.
- Boss roars bring more monsters as the fight goes on, from 35% of `minions` at the start to all of them at 40 s.
- Selectable ultimates charge from combat: **Summon Gate** (temporary ×2), **Rainbow Rage** (speed + ~2× impact), **Toy UFO** (tractor-beam abduction). Pick with the chips above the troop row; fire with ULT / `U`.
- Levels 2–8 add **red hazard gates** (`−N` / `÷2` with warning stripes) beside blue helpers, and **one enemy brick outpost** per level that reinforces slowly until destroyed — capturing it pushes the frontline and dumps friendly reinforcements.
- Arena props stay sparse on purpose (≤2 per level): a TNT, track switch, or bounce pad with open wooden-track space around it so mobile portrait stays readable.
- From Level 4 on, every level has toys of its own (`Gadgets.ts`). Those with a number swallow that many bricks, go off, then rest:
  - Level 4 **windmill**: blows the whole swarm back up the lane, and many monsters off it.
  - Level 5 **magnet**: drags nearby monsters to itself for a few seconds.
  - Level 6 **toaster**: flings ten golden bricks over the gates. **Syrup** slows monsters to under half speed.
  - Level 7 **bumper**: counts bounces and pays a jackpot of golden bricks. **Spinner**: bricks wind it up, and once fast it smashes monsters.
  - Level 8 **portal**: drifts about and carries bricks past the red gates, every third one golden. **Laser dish**: sweeps a beam across the lane.
- Place toys that swallow bricks behind a gate or off the main path: a brick taken before the gates costs the twenty it would have become.
- New bosses: the Skillet Crab and Captain Squid step from side to side (`sway`), and the Jackpot Robot walks towards the cannon. `attacks` sets the order a boss uses its moves in.
- Bosses telegraph slam / boulder / shockwave attacks, raise a glowing shield in phase 2 (~50% HP), and expose a weak core that takes bonus damage.
- At 1,800 soldiers the surplus turns into golden super bricks worth three each.
- A boss can only be chipped so fast (`melt` in `LevelData.ts`). Surplus soldiers bounce off and crowd round it. Champions, golems and airstrike bombs ignore that limit; Bomber bricks do not.

## How it fits together

- `game/LevelData.ts` holds everything about the eight levels: lane shape, gates, crates, towers, waves, bosses. Spawn pacing and mobile declutter live here.
- `game/Lane.ts`: the simulation runs in lane space (distance off the centre line, distance along it). Curves and slopes are applied only when drawing.
- `game/UnitSystem.ts` keeps both crowds in typed arrays, drawn as one `InstancedMesh` each, with a spatial hash grid for separation and combat and a per-unit gate bitmask.
- `game/Backdrop.ts` draws the desk and props once, blurs them by distance from the lane and shows the result as a still background. It is redrawn when the level or window size changes.
- `game/Kit.ts` glues studded bricks into single meshes; `game/ToyModels.ts` builds the toys from it; `game/LevelScene.ts` builds the lane.
- `game/Game.ts` owns the loop, input, bosses, allies and level flow. `Modes.ts` / `ArenaProps.ts` / `Gadgets.ts` / `Ultimates.ts` / `Towers.ts` power the strategic systems; `Hud.ts`, `VFX.ts`, `AudioEngine.ts` and `Autopilot.ts` do what their names say.

The game lowers its render resolution, then drops crowd shadows, when frames run slower than about 51 fps.
