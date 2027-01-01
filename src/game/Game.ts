import { Group, InstancedMesh, MathUtils, Mesh, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer } from 'three';
import type { Object3D } from 'three';
import { AudioEngine } from './AudioEngine';
import { Autopilot } from './Autopilot';
import { addLights, Backdrop, LOOKS, studioEnvironment } from './Backdrop';
import { Hud } from './Hud';
import { Kit } from './Kit';
import { CANNON_Z, Lane, SPAWN_Z } from './Lane';
import { LEVELS } from './LevelData';
import type { BossDef, CrateDef, GateDef, LevelDef, Reward, WaveDef } from './LevelData';
import { LevelScene } from './LevelScene';
import { buildBeacon, buildBomb, buildBoss, buildGiant, buildJet, buildMarble, CannonModel, CrateModel, crowdMaterial, GateModel, HpBar, matte, metal, monsterGeometry, plastic, soldierGeometry, time } from './ToyModels';
import type { BossModel, GiantModel } from './ToyModels';
import { FRIENDLY_CAP, UnitSystem } from './UnitSystem';
import type { Block, GateState, Target } from './UnitSystem';
import { VFX } from './VFX';

const FIRE_RATE = 7;
const CHARGE_TIME = 10;
const BARREL_TIME = 14;
/** Short burst — enough to feel punchy without carrying a whole wave. */
const DRUM_TIME = 8;
const DRUM_FIRE = 1.7;
const LIVES = 5;
/** Golden supers from a spring crate; kept modest so dual gates still matter. */
const SPRING_SUPERS = 9;
/** Beacon freezes the enemy march for this many seconds. */
const BEACON_FREEZE = 3.2;
const KEY_SPEED = 15;
const SOLDIER_BITS = ['#22b4f2', '#0b62b8', '#c9f1ff'];
const MONSTER_BITS = ['#5b2a9a', '#ff7a14', '#8a4fd0'];
const WOOD_BITS = ['#eec189', '#c98745', '#f6dcae'];
const GOLD_BITS = ['#ffb91a', '#ffe08a', '#e08a06'];

interface Gate {
  def: GateDef;
  state: GateState;
  model: GateModel;
  hits: number;
}
interface Crate {
  def: CrateDef;
  hp: number;
  block: Block;
  model: CrateModel;
}
interface Boss {
  def: BossDef;
  hp: number;
  z: number;
  target: Target;
  model: BossModel;
  bar: HpBar;
  hurt: number;
  /** Damage the crowd may still do right now; refills at the boss's `melt` rate. */
  open: number;
  roarIn: number;
  /** Seconds into the current roar, or -1. */
  roar: number;
  boomed: boolean;
  stage: number;
}
interface Giant {
  kind: 'champion' | 'golem';
  hp: number;
  u: number;
  z: number;
  y: number;
  vy: number;
  model: GiantModel;
}
interface Bomb {
  u: number;
  z: number;
  y: number;
  vy: number;
  model: Object3D;
}
interface Emitter {
  wave: WaveDef;
  age: number;
  sent: number;
}

export type GameState = 'ready' | 'playing' | 'won' | 'lost';

export class Game {
  readonly renderer: WebGLRenderer;
  readonly units: UnitSystem;
  state: GameState = 'ready';
  levelIndex = 0;
  level!: LevelDef;
  lane!: Lane;
  gates: Gate[] = [];
  crates: Crate[] = [];
  bosses: Boss[] = [];
  bridgeHp = 0;
  cannonU = 0;
  charge = 0;
  barrels = 1;
  lives = LIVES;
  /** Seconds of play in this level. */
  clock = 0;
  peak = 0;
  demo = false;
  autoFire = false;
  /** Turned off by tests, where software rendering is always slow. */
  adaptive = true;

  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 5, 260);
  private readonly backdrop: Backdrop;
  private readonly audio = new AudioEngine();
  private readonly hud: Hud;
  private readonly vfx = new VFX();
  private readonly cannon = new CannonModel();
  private readonly pilot = new Autopilot();
  private sun: ReturnType<typeof addLights> | null = null;
  private lights: Object3D[] = [];
  private root = new Group();
  private stage!: LevelScene;
  private barricade: Mesh[] = [];
  private giants: Giant[] = [];
  private bombs: Bomb[] = [];
  private jet: { model: Object3D; z: number; next: number } | null = null;
  private marble: { model: Object3D; u: number; z: number; next: number } | null = null;
  private beaconProp: { model: Object3D; life: number } | null = null;
  private emitters: Emitter[] = [];
  private nextWave = 0;
  private nextWaveAt = 0;
  private barrelTime = 0;
  private drumTime = 0;
  private freezeTime = 0;
  private shot = 0;
  private cooldown = 0;
  private lean = 0;
  private ending = 0;
  private cardShown = false;
  private hold = 0;
  private slow = 0;
  private last = 0;
  private spark = 0;
  private pixelsPerUnit = 30;
  private readonly keys = new Set<string>();
  private pointer: { id: number; x: number; moved: number } | null = null;
  private clean = false;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private slowFrames = 0;
  private quality = 1;

  constructor(private readonly canvas: HTMLCanvasElement, options: { level: number; demo: boolean; clean: boolean }) {
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.toneMapping = NeutralToneMapping;
    r.toneMappingExposure = 0.92;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    this.scene.environment = studioEnvironment(r);
    this.scene.environmentIntensity = 0.5;
    this.backdrop = new Backdrop(r, this.scene.environment);

    this.units = new UnitSystem(soldierGeometry(), monsterGeometry(), crowdMaterial(), {
      gate: (g, made, u, z) => this.onGate(g, made, u, z),
      clash: (u, z, big) => this.onClash(u, z, big),
      block: (b, damage, u, z) => (b < 0 ? this.onBridge(damage, u, z) : this.onCrate(b, damage, u, z)),
      target: (t, damage, u, z) => {
        const b = this.bosses[t];
        if (b.open < damage) return false;
        b.open -= damage;
        this.hitBoss(b, damage, u, z);
        return true;
      },
      breach: (u, size) => this.onBreach(u, size),
    });
    this.cannon.group.scale.setScalar(1.3);
    this.scene.add(this.root, this.units.friends.mesh, this.units.enemies.mesh, this.vfx.group, this.cannon.group);

    this.hud = new Hud({
      level: (i) => this.load(i),
      primary: () => this.advance(),
      mute: () => this.hud.setMuted(this.audio.toggleMute()),
      auto: () => this.toggleAuto(),
      restart: () => this.load(this.levelIndex),
    });
    this.demo = options.demo;
    this.setClean(options.clean);
    this.bindInput();
    this.load(options.level);
    addEventListener('resize', () => this.resize());
  }

  start() {
    const frame = (now: number) => {
      requestAnimationFrame(frame);
      const raw = Math.min(0.1, (now - (this.last || now)) / 1000);
      this.last = now;
      this.update(raw);
      this.renderer.render(this.scene, this.camera);
      if (this.adaptive) this.adapt(raw);
    };
    requestAnimationFrame(frame);
  }

  // -------------------------------------------------------------- level setup

  load(index: number) {
    const sameBiome = this.level?.biome === LEVELS[index].biome;
    this.levelIndex = index;
    const level = (this.level = LEVELS[index]);
    const lane = (this.lane = new Lane(level.lane));
    this.clearRoot();
    if (!sameBiome) {
      for (const l of this.lights) this.scene.remove(l);
      this.sun?.shadow.map?.depthTexture?.dispose();
      this.sun?.dispose();
      const before = new Set(this.scene.children);
      this.sun = addLights(this.scene, LOOKS[level.biome], 29, 2048, -21);
      this.lights = this.scene.children.filter((c) => !before.has(c));
    }

    this.units.reset(lane, level);
    this.vfx.clear();
    this.stage = new LevelScene(level, lane, LOOKS[level.biome]);
    this.root.add(this.stage.root);

    this.gates = level.gates.map((def) => {
      const model = new GateModel(def);
      this.root.add(model.group);
      return { def, model, hits: 0, state: { u: def.u, z: def.z, w: def.w, op: def.op, value: def.value } };
    });
    this.units.gates = this.gates.map((g) => g.state);

    this.crates = level.crates.map((def) => {
      const model = new CrateModel(def.hp, def.reward, 2.6);
      model.group.position.set(lane.x(def.u, def.z), lane.y(def.z), def.z);
      this.root.add(model.group);
      return { def, hp: def.hp, model, block: { u: def.u, z: def.z, hw: 1.3, hd: 1, active: true } };
    });
    this.units.blocks = this.crates.map((c) => c.block);

    const bridge = level.drawbridge;
    this.bridgeHp = bridge?.hp ?? 0;
    this.units.barrier = bridge ? { z0: bridge.z0, z1: bridge.z1 } : null;

    this.bosses = level.bosses.map((def, i) => {
      const model = buildBoss(def);
      const bar = new HpBar(def.hp, def.main ? 6.4 : 3.6);
      this.root.add(model.group, bar.sprite);
      return { def, model, bar, hp: def.hp, z: def.z, hurt: 0, open: 0, roarIn: def.roarEvery + 2 + i * 1.5, roar: -1, boomed: true, stage: 0, target: { u: def.u, z: def.z, r: 1.9 * def.scale, active: true } };
    });
    this.units.targets = this.bosses.map((b) => b.target);

    this.barricade = Array.from({ length: LIVES }, (_, i) => {
      const m = new Mesh(new Kit().brick(1.9, 0.5, 0.6, i % 2 ? '#ffffff' : '#f23a36', 0, 0, 0, { pitch: 0.5 }).build(), plastic);
      const w = lane.halfAt(0) * 2 - 1;
      m.position.set(((i + 0.5) / LIVES - 0.5) * w, lane.y(-2), -2);
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
      return m;
    });

    this.giants = [];
    this.bombs = [];
    this.jet = null;
    this.marble = null;
    this.beaconProp = null;
    this.emitters = [];
    this.nextWave = 0;
    this.nextWaveAt = level.waves[0].at;
    this.lives = LIVES;
    this.charge = this.clock = this.peak = this.shot = this.cooldown = this.barrelTime = this.drumTime = this.freezeTime = this.ending = this.hold = this.slow = 0;
    this.barrels = 1;
    this.cannon.setBarrels(1);
    this.cannonU = 0;
    this.cardShown = false;
    this.state = this.demo ? 'playing' : 'ready';

    const main = level.bosses.find((b) => b.main)!;
    this.hud.setLevel(index, main.name);
    this.hud.setBoss(main.hp, main.hp);
    this.hud.hideCard();
    this.hud.showReady(false);
    this.hud.showHint(this.state === 'ready');
    this.hud.setAuto(this.autoFire || this.demo);

    this.resize();
    this.pose(0);
    this.renderer.compile(this.scene, this.camera);
  }

  private clearRoot() {
    const shared = new Set<unknown>([plastic, matte, metal]);
    this.root.traverse((o) => this.release(o, shared));
    this.scene.remove(this.root);
    this.root = new Group();
    this.scene.add(this.root);
  }

  private release(o: Object3D, shared = new Set<unknown>([plastic, matte, metal])) {
    const m = o as Mesh;
    if (!m.material) return;
    // Sprites share one built-in quad.
    if (m.isMesh) m.geometry.dispose();
    if (o instanceof InstancedMesh) o.dispose();
    for (const mat of [m.material].flat()) {
      if (shared.has(mat)) continue;
      const map = (mat as { map?: Texture | null }).map;
      // Gate labels are cached between levels; everything else is rebuilt.
      if (map && mat.type !== 'MeshBasicMaterial') map.dispose();
      mat.dispose();
    }
  }

  private drop(model: Object3D) {
    this.root.remove(model);
    model.traverse((o) => this.release(o));
  }

  private resize() {
    const w = innerWidth;
    const h = innerHeight;
    const ratio = Math.min(devicePixelRatio, 2) * this.quality;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.frameCamera(w / h);
    this.pixelsPerUnit = this.project(1, 0.5, 0).x - this.project(0, 0.5, 0).x;
    const k = Math.min(devicePixelRatio, 2);
    this.scene.background = this.backdrop.bake(this.level.biome, this.camera, Math.round(w * k), Math.round(h * k));
  }

  private project(x: number, y: number, z: number) {
    const v = new Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }

  /** Fixed pitch; finds the closest position that still shows the whole lane with room for the HUD. */
  private frameCamera(aspect: number) {
    const { camera, lane } = this;
    const wide = MathUtils.smoothstep(aspect, 0.7, 1.7);
    camera.aspect = aspect;
    camera.fov = 34;
    camera.rotation.set(MathUtils.degToRad(-MathUtils.lerp(56.5, 55, wide)), 0, 0);
    camera.position.set(0, 0, 0);
    camera.updateMatrixWorld();
    const points: Vector3[] = [];
    for (let z = 2.6; z >= SPAWN_Z; z -= 2) for (const s of [-1, 1]) points.push(new Vector3(lane.x(s * (lane.halfAt(z) + 0.5), z), lane.y(z), z));
    points.push(new Vector3(0, 4.4, SPAWN_Z - 5));
    // Leave room for the bar that floats over the boss's head.
    for (const b of this.bosses) points.push(new Vector3(lane.x(b.def.u, b.z), lane.y(b.z) + b.model.height + 1.7, b.z));
    const inverse = camera.quaternion.clone().invert();
    for (const p of points) p.applyQuaternion(inverse);

    const t = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const top = t * (1 - 156 / innerHeight);
    const bottom = t * 0.95;
    const side = t * aspect * 0.97;
    const cx = (Math.max(...points.map((p) => p.x)) + Math.min(...points.map((p) => p.x))) / 2;
    // In view space depth is -z. Each edge of the frame gives a linear bound on distance d and height cy.
    let d = 0;
    for (const p of points) d = Math.max(d, Math.abs(p.x - cx) / side + p.z);
    for (const a of points) for (const b of points) d = Math.max(d, (a.y - b.y + top * a.z + bottom * b.z) / (top + bottom));
    const low = Math.max(...points.map((p) => p.y - top * (d - p.z)));
    const high = Math.min(...points.map((p) => p.y + bottom * (d - p.z)));
    camera.position.set(cx, (low + high) / 2, d).applyQuaternion(camera.quaternion);
    // A tight depth range keeps thin layers on the desk from flickering into each other.
    camera.near = d * 0.3;
    camera.far = d * 4;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Drops render resolution, then crowd shadows, when a real machine cannot hold 60 fps. */
  private adapt(raw: number) {
    this.slowFrames = raw > 0.0195 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames < 90 || this.quality < 0.55) return;
    this.slowFrames = 0;
    this.quality *= 0.82;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * this.quality);
    if (this.quality < 0.7) this.units.friends.mesh.castShadow = this.units.enemies.mesh.castShadow = false;
  }

  // -------------------------------------------------------------- input

  private bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (this.pointer) return;
      this.pointer = { id: e.pointerId, x: e.clientX, moved: 0 };
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        // The pointer can already be gone on a very quick tap.
      }
      this.begin();
    });
    c.addEventListener('pointermove', (e) => {
      if (this.pointer?.id !== e.pointerId) return;
      if (!this.demo) this.steer(((e.clientX - this.pointer.x) / this.pixelsPerUnit) * (e.pointerType === 'touch' ? 1.25 : 1));
      this.pointer.x = e.clientX;
    });
    const up = (e: PointerEvent) => {
      if (this.pointer?.id !== e.pointerId) return;
      this.pointer = null;
      this.launchChampion();
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      this.audio.unlock();
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
      if (e.repeat) return;
      if (/^(Digit|Numpad)[1-5]$/.test(e.code)) this.load(Number(e.code.at(-1)) - 1);
      switch (e.code) {
        case 'Space':
        case 'Enter':
          if (this.cardShown) this.advance();
          else if (e.code === 'Space') {
            this.begin();
            this.launchChampion();
          }
          break;
        case 'KeyA':
        case 'KeyD':
        case 'ArrowLeft':
        case 'ArrowRight':
          this.begin();
          break;
        case 'KeyR':
          this.load(this.levelIndex);
          break;
        case 'KeyM':
          this.hud.setMuted(this.audio.toggleMute());
          break;
        case 'KeyH':
          this.setClean(!this.clean);
          break;
        case 'KeyF':
          this.toggleAuto();
          break;
        case 'KeyP':
          this.demo = !this.demo;
          this.hud.setAuto(this.autoFire || this.demo);
          if (this.demo) this.begin();
      }
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.launchChampion();
    });
    addEventListener('blur', () => {
      this.keys.clear();
      this.pointer = null;
    });
  }

  private begin() {
    if (this.state !== 'ready') return;
    this.state = 'playing';
    this.hud.showHint(false);
  }

  private steer(du: number) {
    if (this.state === 'lost') return;
    const reach = this.lane.halfAt(CANNON_Z) - 1.2;
    this.cannonU = MathUtils.clamp(this.cannonU + du, -reach, reach);
    this.lean = MathUtils.clamp(this.lean + du * 1.6, -2, 2);
  }

  private toggleAuto() {
    this.autoFire = !this.autoFire;
    this.hud.setAuto(this.autoFire);
    if (this.autoFire) this.begin();
  }

  private setClean(on: boolean) {
    this.clean = on;
    this.hud.setClean(on);
  }

  /** The card's button: on to the next level, or the same one again. */
  private advance() {
    if (!this.cardShown) return;
    this.load(this.state === 'won' ? (this.levelIndex + 1) % LEVELS.length : this.levelIndex);
  }

  // -------------------------------------------------------------- simulation

  update(raw: number) {
    let scale = 1;
    if (this.hold > 0) {
      this.hold -= raw;
      scale = 0.03;
    } else if (this.slow > 0) {
      this.slow -= raw;
      scale = 0.28;
    }
    const dt = raw * scale;
    const steps = Math.min(3, Math.max(1, Math.ceil(dt * 50)));
    for (let i = 0; i < steps; i++) this.step(Math.min(1 / 30, dt / steps));
    this.pose(dt);
    if (this.state === 'won' || this.state === 'lost') this.finish(raw);
  }

  private step(dt: number) {
    time.value += dt;
    this.spark = Math.min(26, this.spark + dt * 420);
    const playing = this.state === 'playing';
    if (playing) {
      this.clock += dt;
      if (this.demo) {
        this.pilot.update(this, dt);
        this.steer(MathUtils.clamp(this.pilot.target - this.cannonU, -KEY_SPEED * dt, KEY_SPEED * dt));
        if (this.charge >= 1) this.launchChampion();
      }
      const way = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      if (way && !this.demo) this.steer(way * KEY_SPEED * dt);
      this.fire(dt);
      this.sendWaves(dt);
    }
    this.lean *= Math.exp(-dt * 9);

    this.gates.forEach((g, i) => (g.state.u = this.gateU(i, 0)));
    for (const [i, b] of this.bosses.entries()) this.stepBoss(b, i, dt);
    this.stepGiants(dt);
    this.stepJet(dt);
    this.stepMarble(dt);
    if (this.beaconProp) {
      this.beaconProp.life -= dt;
      this.beaconProp.model.rotation.y += dt * 2.4;
      this.beaconProp.model.position.y += Math.sin(time.value * 6) * 0.01;
      if (this.beaconProp.life <= 0) {
        this.drop(this.beaconProp.model);
        this.beaconProp = null;
      }
    }
    if (this.freezeTime > 0) {
      this.freezeTime = Math.max(0, this.freezeTime - dt);
      this.units.enemyPace = this.freezeTime > 0 ? 0.08 : 1;
    } else this.units.enemyPace = 1;
    this.units.cannonU = this.cannonU;
    this.units.step(dt);
    this.peak = Math.max(this.peak, this.units.friends.n);
    this.vfx.update(dt);
  }

  get firing() {
    return this.state === 'playing' && (this.demo || this.autoFire || this.pointer !== null || this.keys.has('Space'));
  }

  private fire(dt: number) {
    if (this.barrelTime > 0 && (this.barrelTime -= dt) <= 0) {
      this.barrels = 1;
      this.cannon.setBarrels(1);
    }
    if (this.drumTime > 0) this.drumTime = Math.max(0, this.drumTime - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.firing) return;
    const drum = this.drumTime > 0;
    const wasFull = this.charge >= 1;
    this.charge = Math.min(1, this.charge + (dt / CHARGE_TIME) * (1 + 0.25 * (this.barrels - 1)) * (drum ? 1.35 : 1));
    if (this.charge >= 1 && !wasFull) this.audio.charged();
    let rate = FIRE_RATE * this.barrels * (drum ? DRUM_FIRE : 1);
    for (const b of this.level.boosts) if (b.rapid && this.cannonU > b.u0 && this.cannonU < b.u1) rate *= b.rapid;
    while (this.cooldown <= 0) {
      this.cooldown += 1 / rate;
      const k = this.shot++ % this.barrels;
      this.units.fire(this.cannonU + (this.barrels === 1 ? 0 : (k - (this.barrels - 1) / 2) * (this.barrels === 2 ? 1.14 : 0.8)));
      this.cannon.kick();
      this.audio.fire();
    }
  }

  private launchChampion() {
    if (this.charge < 1 || this.state !== 'playing') return;
    this.charge = 0;
    this.hud.showReady(false);
    this.addGiant('champion', this.cannonU, CANNON_Z - 2, 1);
    this.audio.champion();
    this.vfx.shake = Math.max(this.vfx.shake, 0.35);
    this.ringAt(this.cannonU, -2, 4, '#ffc83a');
  }

  private addGiant(kind: Giant['kind'], u: number, z: number, y: number) {
    const model = buildGiant(kind);
    model.group.scale.setScalar(1.25);
    this.root.add(model.group);
    this.giants.push({ kind, u, z, y, vy: kind === 'champion' ? 7 : 0, hp: kind === 'champion' ? 90 : 140, model });
  }

  private sendWaves(dt: number) {
    const { waves, loop } = this.level;
    while (this.clock >= this.nextWaveAt) {
      const i = this.nextWave++;
      if (i < waves.length) this.emitters.push({ wave: waves[i], age: 0, sent: 0 });
      else {
        // Out of script: alternate the last two waves, growing each time round.
        const w = waves[waves.length - 2 + (i % 2)];
        const grow = 1.15 ** (i - waves.length + 1);
        this.emitters.push({ wave: { ...w, n: Math.round(w.n * grow), brutes: Math.round((w.brutes ?? 0) * grow) }, age: 0, sent: 0 });
      }
      this.nextWaveAt = waves[i + 1]?.at ?? this.nextWaveAt + loop;
    }
    for (const e of this.emitters) {
      e.age += dt;
      const due = Math.min(e.wave.n, Math.ceil((e.age / e.wave.over) * e.wave.n));
      const every = e.wave.brutes ? Math.floor(e.wave.n / e.wave.brutes) : Infinity;
      for (; e.sent < due; e.sent++) {
        const half = this.lane.halfAt(SPAWN_Z) - 0.8;
        this.units.spawnEnemy((Math.random() * 2 - 1) * half, SPAWN_Z - Math.random() * 1.2, e.sent % every === every - 1);
      }
    }
    this.emitters = this.emitters.filter((e) => e.sent < e.wave.n);
  }

  /** Where gate i will be `ahead` seconds from now. */
  gateU(i: number, ahead: number) {
    const { u, slide } = this.gates[i].def;
    return slide ? u + Math.sin(((this.clock + ahead) / slide.period) * Math.PI * 2 + (slide.phase ?? 0)) * slide.amp : u;
  }

  /** How far down the lane the leading monster has come. */
  enemyFront() {
    const e = this.units.enemies;
    let front = SPAWN_Z;
    for (let i = 0; i < e.n; i++) front = Math.max(front, e.z[i]);
    return front;
  }

  // -------------------------------------------------------------- effects at lane positions

  private burst(u: number, z: number, y: number, n: number, colors: string[], speed: number, size: number, life = 1) {
    const floor = this.lane.y(z);
    this.vfx.burst(this.lane.x(u, z), floor + y, z, n, colors, speed, size, floor, life);
  }
  private ringAt(u: number, z: number, size: number, color: string, life = 0.5) {
    this.vfx.ring(this.lane.x(u, z), this.lane.y(z) + 0.15, z, size, life, color);
  }

  private onGate(g: number, made: number, u: number, z: number) {
    const gate = this.gates[g];
    gate.model.hit();
    gate.hits++;
    const up = gate.def.upgrade;
    if (up && gate.state.value < up.max && gate.hits % up.every === 0) {
      gate.model.setValue(++gate.state.value);
      this.burst(gate.state.u, z, 2, 14, ['#ffd42e', '#2f7df6', '#ffffff'], 6, 0.24);
      this.audio.reward();
    }
    this.audio.gate(made + 1);
    if (this.spark >= 1) {
      this.spark -= 1;
      this.burst(u, z, 0.8, 1, ['#ffffff', '#ffd968', '#22b4f2'], 4, 0.14, 0.6);
    }
  }

  private onClash(u: number, z: number, big: boolean) {
    this.audio.clash();
    if (big) {
      this.burst(u, z, 0.8, 18, ['#ff7a14', '#5b2a9a', '#dfe7f0'], 7, 0.32);
      this.ringAt(u, z, 1.8, '#ff9d4a', 0.3);
    } else if (this.spark >= 1) {
      // The budget keeps a thousand-strong clash from flooding the particle pool.
      this.spark -= 1;
      this.burst(u, z, 0.5, 2, SOLDIER_BITS, 4.5, 0.2, 0.8);
      this.burst(u, z, 0.5, 3, MONSTER_BITS, 4.5, 0.22, 0.8);
    }
  }

  private onCrate(i: number, damage: number, u: number, z: number) {
    const c = this.crates[i];
    if (c.hp <= 0) return;
    c.hp -= damage;
    c.model.hit(c.hp);
    this.audio.knock();
    this.burst(u, z, 0.6, 2, [...SOLDIER_BITS, ...WOOD_BITS], 3.5, 0.17, 0.6);
    if (c.hp <= 0) this.breakCrate(c);
  }

  private breakCrate(c: Crate) {
    c.hp = 0;
    c.block.active = false;
    const { u, z, reward } = c.def;
    this.burst(u, z, 0.9, 42, WOOD_BITS, 8, 0.42, 1.3);
    this.burst(u, z, 2, 26, GOLD_BITS, 9, 0.24, 1.4);
    this.ringAt(u, z, 4, '#ffd968');
    this.vfx.shake = Math.max(this.vfx.shake, 0.3);
    this.audio.shatter(1);
    this.audio.reward();
    this.drop(c.model.group);
    this.grant(reward, u, z);
  }

  grant(reward: Reward, u: number, z: number) {
    if (reward === 'twin' || reward === 'triple') {
      this.barrels = Math.max(this.barrels, reward === 'twin' ? 2 : 3);
      this.barrelTime = BARREL_TIME;
      this.cannon.setBarrels(this.barrels);
      this.burst(this.cannonU, -0.5, 1.6, 20, GOLD_BITS, 6, 0.2);
      this.ringAt(this.cannonU, 0, 3, '#ffd968');
      this.hud.showToast(reward === 'twin' ? 'Twin Barrels!' : 'Triple Barrels!', 'Cannon fires extra lanes');
    } else if (reward === 'jet') {
      if (this.jet) this.drop(this.jet.model);
      const model = buildJet();
      model.scale.setScalar(1.35);
      this.root.add(model);
      this.jet = { model, z: 9, next: -9 };
      this.audio.jet();
      this.hud.showToast('Brick Biplane!', 'Bombs rain down the lane');
    } else if (reward === 'mend') {
      this.grantMend();
    } else if (reward === 'drum') {
      this.drumTime = DRUM_TIME;
      this.audio.drum();
      this.burst(this.cannonU, -0.5, 1.8, 24, ['#e8453c', '#ffcf2e', '#2f7df6', '#ffffff'], 7, 0.24);
      this.ringAt(this.cannonU, 0, 3.4, '#e8453c');
      this.hud.showToast('Wind-up Drum!', 'Turbo fire for a few seconds');
    } else if (reward === 'spring') {
      this.grantSpring(u, z);
    } else if (reward === 'marble') {
      this.grantMarble(u);
    } else if (reward === 'beacon') {
      this.grantBeacon(u, z);
    } else this.addGiant('golem', u, z - 1.5, 16);
    if (reward === 'golem') this.hud.showToast('Brick Golem!', 'A giant marches for you');
  }

  private grantMarble(u: number) {
    if (this.marble) this.drop(this.marble.model);
    const model = buildMarble();
    model.scale.setScalar(1.25);
    this.root.add(model);
    this.marble = { model, u, z: -2, next: -2 };
    this.audio.marble();
    this.burst(u, -2, 1.2, 20, ['#2f7df6', '#54cdfa', '#ffcf2e'], 7, 0.22);
    this.hud.showToast('Bowling Marble!', 'It rolls the lane clear');
  }

  private grantBeacon(u: number, z: number) {
    this.charge = 1;
    this.freezeTime = BEACON_FREEZE;
    this.units.enemyPace = 0.08;
    this.audio.beacon();
    this.audio.charged();
    if (this.beaconProp) this.drop(this.beaconProp.model);
    const model = buildBeacon();
    model.scale.setScalar(1.1);
    model.position.set(this.lane.x(u, z), this.lane.y(z) + 1.2, z);
    this.root.add(model);
    this.beaconProp = { model, life: 1.1 };
    this.burst(u, z, 2.2, 36, ['#ffe08a', '#ffffff', '#b48cff', '#54cdfa'], 9, 0.32, 1.4);
    this.ringAt(u, z, 6, '#ffe08a', 0.7);
    this.vfx.flash(this.lane.x(u, z), this.lane.y(z) + 3, z, 8, '#fff6c8');
    this.hud.showToast('Glow Beacon!', 'Champion ready — swarm frozen!');
  }

  private grantMend() {
    let restored = 0;
    for (const brick of this.barricade) {
      if (brick.visible || restored >= 2) continue;
      brick.visible = true;
      this.lives++;
      restored++;
      this.vfx.burst(brick.position.x, brick.position.y + 0.4, brick.position.z, 16, ['#ffffff', '#f23a36', '#ffd968'], 6, 0.28, brick.position.y);
      this.vfx.ring(brick.position.x, brick.position.y + 0.2, brick.position.z, 2.4, 0.35, '#ffffff');
    }
    this.hud.showToast(restored ? 'Patch Kit!' : 'Barricade Intact!', restored ? `Repaired ${restored} brick${restored > 1 ? 's' : ''}` : 'No damage to fix');
  }

  private grantSpring(u: number, z: number) {
    const f = this.units.friends;
    let made = 0;
    for (let i = 0; i < SPRING_SUPERS; i++) {
      if (f.n >= FRIENDLY_CAP - 1) break;
      const a = (i / SPRING_SUPERS) * Math.PI * 2;
      const j = f.add(u + Math.cos(a) * 0.95, z - 0.6 - (i % 5) * 0.32, 3, true);
      f.vy[j] = 4.2 + Math.random() * 3.2;
      f.vu[j] = Math.cos(a) * 2.4;
      made++;
    }
    this.burst(u, z, 1.4, 36, GOLD_BITS, 9, 0.36, 1.2);
    this.ringAt(u, z, 4.2, '#3cb962');
    this.vfx.shake = Math.max(this.vfx.shake, 0.28);
    this.audio.blast();
    this.hud.showToast('Spring Swarm!', `${made} golden supers bounce out`);
  }

  private onBridge(damage: number, u: number, z: number) {
    if (this.bridgeHp <= 0) return;
    this.bridgeHp -= damage;
    this.stage.setBridge(this.bridgeHp);
    this.audio.knock();
    this.burst(u, z, 0.7, 3, WOOD_BITS, 4, 0.2, 0.7);
    if (this.bridgeHp > 0) return;
    this.bridgeHp = 0;
    this.units.barrier = null;
    this.stage.openBridge();
    this.audio.shatter(0.9);
    this.vfx.shake = Math.max(this.vfx.shake, 0.3);
  }

  private onBreach(u: number, size: number) {
    if (this.state !== 'playing') return;
    for (let k = 0; k < (size > 1 ? 2 : 1) && this.lives > 0; k++) {
      // The nearest barricade brick takes the hit.
      const x = this.lane.x(u, -1.5);
      const near = this.barricade.filter((b) => b.visible).sort((a, b) => Math.abs(a.position.x - x) - Math.abs(b.position.x - x))[0];
      near.visible = false;
      this.lives--;
      this.vfx.burst(near.position.x, near.position.y + 0.3, near.position.z, 14, ['#f23a36', '#ffffff', ...MONSTER_BITS], 6, 0.28, near.position.y);
    }
    this.vfx.shake = Math.max(this.vfx.shake, 0.4);
    this.audio.breach();
    if (this.lives <= 0) this.lose();
  }

  // -------------------------------------------------------------- bosses, allies, airstrike

  private hitBoss(b: Boss, damage: number, u: number, z: number) {
    if (b.hp <= 0 || this.state !== 'playing') return;
    b.hp -= damage;
    b.hurt = 1;
    this.audio.bossHit();
    if (this.spark >= 1) {
      this.spark -= 1;
      this.burst(u, z, 0.8, 2, [...b.model.colors, ...SOLDIER_BITS], 5, 0.22, 0.8);
    }
    b.bar.set(Math.max(0, b.hp));
    if (b.def.main) this.hud.setBoss(b.hp, b.def.hp);
    // A third and two thirds down, the boss answers with an extra roar.
    const stage = Math.floor((1 - b.hp / b.def.hp) * 3);
    if (stage > b.stage && b.hp > 0) {
      b.stage = stage;
      if (b.roar < 0) b.roarIn = 0;
    }
    if (b.hp <= 0) this.killBoss(b);
  }

  private stepBoss(b: Boss, i: number, dt: number) {
    b.hurt *= Math.exp(-dt * 12);
    b.open = Math.min(Math.max(3, b.def.melt * 0.3), b.open + b.def.melt * dt);
    if (b.hp <= 0) return;
    if (this.state === 'playing') {
      if (b.def.advance) {
        b.z += b.def.advance * dt;
        if (b.z > CANNON_Z - 2) this.lose();
      }
      b.roarIn -= dt;
      if (b.roarIn <= 0) {
        b.roarIn = b.def.roarEvery;
        b.roar = 0;
        b.boomed = false;
        this.audio.roar();
      }
    }
    b.target.z = b.z;
    if (b.roar < 0) return;
    b.roar += dt;
    if (!b.boomed && b.roar > 0.45 && this.state === 'playing') {
      b.boomed = true;
      this.roarBlast(b, i);
    }
    if (b.roar > 1.3) b.roar = -1;
  }

  /** Shoves the crowd back, pops part of it and drops a fresh handful of monsters in the gap. */
  private roarBlast(b: Boss, i: number) {
    const { units } = this;
    const reach = 3 + 4 * b.def.scale;
    units.each(units.friends, b.def.u, b.z, reach, (k, d) => {
      units.knock(units.friends, k, b.def.u, b.z, 17 * (1 - d / reach) + 5);
      if (Math.random() < 0.4) units.friends.hp[k] = 0;
    });
    for (let k = 0; k < b.def.minions; k++) units.spawnEnemy(b.def.u + (Math.random() - 0.5) * 4 * b.def.scale, b.z + 1.5 * b.def.scale, k % 25 === 24, true);
    this.ringAt(b.def.u, b.z, reach * 1.1, ['#ffb03a', '#ff6a4a'][i % 2], 0.55);
    this.burst(b.def.u, b.z + 2, 1, 16, SOLDIER_BITS, 7, 0.2);
    this.vfx.shake = Math.max(this.vfx.shake, 0.45 * b.def.scale);
  }

  private killBoss(b: Boss) {
    b.hp = 0;
    b.target.active = false;
    const { scale, u } = b.def;
    const y = this.lane.y(b.z);
    const x = this.lane.x(u, b.z);
    const layers = b.def.main ? 9 : 4;
    for (let k = 0; k < layers; k++) this.vfx.burst(x, y + ((k + 0.5) / layers) * 6 * scale, b.z, b.def.main ? 48 : 20, b.model.colors, 8 + k * 0.7, 0.62 * scale ** 0.5, y, b.def.main ? 3 : 1.6);
    this.vfx.flash(x, y + 3 * scale, b.z, 6 * scale, '#ffdf9a');
    this.ringAt(u, b.z, 11 * scale, '#ffd968', 0.9);
    this.vfx.shake = b.def.main ? 1 : 0.5;
    this.audio.shatter(b.def.main ? 2 : 1.2);
    this.drop(b.model.group);
    this.drop(b.bar.sprite);
    if (this.bosses.every((o) => !o.def.main || o.hp <= 0)) this.win();
  }

  private stepGiants(dt: number) {
    const { units, lane } = this;
    for (const g of this.giants) {
      const falling = g.y > 0;
      g.vy -= 26 * dt;
      g.y = Math.max(0, g.y + g.vy * dt);
      if (falling && g.y === 0) {
        g.vy = 0;
        if (g.kind === 'golem') this.blast(g.u, g.z, 2.6, 0);
      }
      if (g.kind === 'golem' && g.y > 0) continue;
      const boss = this.bosses.filter((b) => b.hp > 0).sort((a, b) => Math.hypot(a.def.u - g.u, a.z - g.z) - Math.hypot(b.def.u - g.u, b.z - g.z))[0];
      if (this.state !== 'won') g.z -= 4.3 * dt;
      if (boss && boss.z > g.z - 12) g.u += MathUtils.clamp(boss.def.u - g.u, -3 * dt, 3 * dt);
      const half = lane.halfAt(g.z) - 1.1;
      g.u = MathUtils.clamp(g.u, -half, half);

      units.each(units.enemies, g.u, g.z, 3, (i, d) => {
        if (d > 1.55) {
          if (Math.abs(units.enemies.kz[i]) < 2) units.knock(units.enemies, i, g.u, g.z + 1.4, 9);
          return;
        }
        const damage = Math.min(units.enemies.hp[i], g.hp);
        units.enemies.hp[i] -= damage;
        g.hp -= damage;
        this.onClash(units.enemies.u[i], units.enemies.z[i], false);
      });
      for (const c of this.crates) if (c.hp > 0 && Math.abs(c.def.u - g.u) < 2.3 && Math.abs(c.def.z - g.z) < 1.5) this.breakCrate(c);
      if (units.barrier && g.z < units.barrier.z0 + 1.2) this.onBridge(99, g.u, g.z);
      for (const b of this.bosses) {
        if (b.hp <= 0 || g.hp <= 0 || Math.hypot(b.def.u - g.u, b.z - g.z) > b.target.r + 1) continue;
        const punch = g.kind === 'golem' ? 100 : 60;
        g.hp = 0;
        this.vfx.flash(lane.x(g.u, g.z), lane.y(g.z) + 2, g.z, 2.4, '#ffe9a8');
        this.vfx.shake = Math.max(this.vfx.shake, 0.55);
        this.audio.blast();
        this.hitBoss(b, punch, g.u, g.z);
      }
      if (g.z < SPAWN_Z + 1) g.hp = 0;
      if (g.hp <= 0) {
        this.burst(g.u, g.z, 1.5, 40, g.kind === 'golem' ? [...SOLDIER_BITS, '#ffb91a'] : GOLD_BITS, 8, 0.38, 1.4);
        this.audio.shatter(0.9);
        this.drop(g.model.group);
      }
    }
    this.giants = this.giants.filter((g) => g.hp > 0);
  }

  private stepMarble(dt: number) {
    const { marble, units, lane } = this;
    if (!marble) return;
    marble.z -= 16 * dt;
    while (marble.z < marble.next && marble.next > -44) {
      marble.next -= 1.8;
      units.each(units.enemies, marble.u, marble.next, 2.6, (i, d) => {
        const hurt = Math.min(units.enemies.hp[i], d < 1.1 ? 3 : 1);
        units.enemies.hp[i] -= hurt;
        units.knock(units.enemies, i, marble.u, marble.next + 1.4, 11 * (1 - d / 2.6));
        this.onClash(units.enemies.u[i], units.enemies.z[i], false);
      });
      for (const c of this.crates) if (c.hp > 0 && Math.abs(c.def.u - marble.u) < 2.4 && Math.abs(c.def.z - marble.next) < 1.6) this.breakCrate(c);
      if (units.barrier && marble.next < units.barrier.z0 + 0.8) this.onBridge(2, marble.u, marble.next);
      for (const b of this.bosses) {
        if (b.hp <= 0 || Math.hypot(b.def.u - marble.u, b.z - marble.next) > b.target.r + 1.2) continue;
        this.hitBoss(b, 35, marble.u, marble.next);
      }
      if (this.spark >= 1) {
        this.spark -= 1;
        this.burst(marble.u, marble.next, 0.9, 4, ['#2f7df6', '#ffcf2e', '#ffffff'], 5, 0.18, 0.7);
      }
    }
    if (marble.z < -48) {
      this.drop(marble.model);
      this.marble = null;
      return;
    }
    marble.model.position.set(lane.x(marble.u, Math.max(-46, marble.z)), lane.y(marble.z) + 0.95, marble.z);
    marble.model.rotation.x -= dt * 10;
    marble.model.rotation.z = Math.sin(time.value * 8) * 0.08;
  }

  private stepJet(dt: number) {
    const { jet, lane } = this;
    if (jet) {
      jet.z -= 25 * dt;
      while (jet.z < jet.next && jet.next > -43) {
        for (const s of [-1, 1]) {
          const model = buildBomb();
          this.root.add(model);
          this.bombs.push({ u: s * lane.halfAt(jet.next) * 0.48, z: jet.next, y: 8, vy: -3, model });
        }
        jet.next -= 4.6;
      }
      if (jet.z < -62) {
        this.drop(jet.model);
        this.jet = null;
      }
    }
    for (const b of this.bombs) {
      b.vy -= 30 * dt;
      b.y += b.vy * dt;
      if (b.y > 0.3) continue;
      this.blast(b.u, b.z, 3, 14);
      this.drop(b.model);
    }
    this.bombs = this.bombs.filter((b) => b.y > 0.3);
  }

  private blast(u: number, z: number, r: number, bossDamage: number) {
    const { units } = this;
    units.each(units.enemies, u, z, r, (i) => {
      units.enemies.hp[i] -= 8;
      if (Math.random() < 0.35) this.burst(units.enemies.u[i], units.enemies.z[i], 0.4, 2, MONSTER_BITS, 7, 0.24);
    });
    for (const b of this.bosses) if (bossDamage && b.hp > 0 && Math.hypot(b.def.u - u, b.z - z) < r + b.target.r) this.hitBoss(b, bossDamage, u, z);
    this.vfx.flash(this.lane.x(u, z), this.lane.y(z) + 0.8, z, r * 0.75, '#ffb347');
    this.ringAt(u, z, r * 1.25, '#ffe0a0', 0.4);
    this.burst(u, z, 0.5, 16, ['#ffb91a', '#ff7a14', '#ffffff'], 9, 0.3);
    this.vfx.shake = Math.max(this.vfx.shake, 0.4);
    this.audio.blast();
  }

  // -------------------------------------------------------------- endings

  private win() {
    this.state = 'won';
    this.ending = 0;
    this.hold = 0.14;
    this.slow = 1.5;
    this.emitters = [];
    this.hud.showReady(false);
    this.units.cheer = 'friends';
    this.audio.win();
  }

  private lose() {
    if (this.state !== 'playing') return;
    this.state = 'lost';
    this.ending = 0;
    this.slow = 0.5;
    this.emitters = [];
    this.hud.showReady(false);
    this.units.cheer = 'enemies';
    const { x, y, z } = this.cannon.group.position;
    for (let i = 0; i < 4; i++) this.vfx.burst(x, y + 0.5 + i * 0.4, z, 26, ['#1fa9ee', '#1478d4', '#ffffff', '#ffcf2e', '#ffc64a', '#e8453c'], 8, 0.48, y, 2.6);
    this.vfx.ring(x, y + 0.2, z, 6, 0.6, '#ff8a5c');
    this.vfx.shake = 1;
    this.audio.lose();
  }

  private finish(raw: number) {
    const before = this.ending;
    this.ending += raw;
    const e = this.units.enemies;
    if (this.state === 'won' && e.n) {
      // Leaderless monsters fall to bits from the back of the lane forwards.
      let pops = Math.ceil(e.n * raw * 2.5);
      for (let i = 0; i < e.n && pops > 0; i++) {
        if (Math.random() > 0.2) continue;
        pops--;
        if (Math.random() < 0.3) this.burst(e.u[i], e.z[i], 0.5, 2, MONSTER_BITS, 4, 0.22);
        e.hp[i] = 0;
      }
    }
    const won = this.state === 'won';
    const last = this.levelIndex === LEVELS.length - 1;
    const delay = won ? 2.1 : 1.1;
    const wait = won ? (this.demo ? 3 : 8) : this.demo ? 3 : Infinity;
    const auto = wait < Infinity && (this.demo || !last);
    const left = (at: number) => Math.ceil(delay + wait - at);
    if (this.ending >= delay && (!this.cardShown || (auto && left(this.ending) !== left(before)))) {
      this.cardShown = true;
      const count = auto ? ` (${Math.max(0, left(this.ending))})` : '';
      if (won) this.hud.showCard('win', last ? 'Every boss in bricks!' : 'Boss smashed!', `${this.clock.toFixed(0)} seconds, ${this.peak.toLocaleString('en')} soldiers at the peak`, `${last ? 'Play again' : 'Next level'}${count}`);
      else this.hud.showCard('lose', 'Cannon down!', 'The swarm reached your cannon. Press Space or R to rebuild it.', `Retry${count}`);
    }
    if (auto && this.ending > delay + wait) this.advance();
  }

  // -------------------------------------------------------------- drawing

  /** Moves every model to match the simulation. */
  private pose(dt: number) {
    const { lane } = this;
    const t = time.value;
    for (const g of this.gates) {
      g.model.group.position.set(lane.x(g.state.u, g.state.z), lane.y(g.state.z), g.state.z);
      g.model.update(dt);
    }
    for (const c of this.crates) if (c.hp > 0) c.model.update(dt, t + c.def.u);
    for (const b of this.bosses) {
      if (b.hp <= 0) continue;
      const x = lane.x(b.def.u, b.z);
      const y = lane.y(b.z);
      b.model.group.position.set(x, y, b.z);
      const roar = b.roar < 0 ? 0 : Math.sin(Math.min(1, b.roar / 1.3) * Math.PI);
      b.model.update(t + b.def.u, { roar, hurt: b.hurt });
      b.bar.sprite.position.set(x, y + b.model.height + 0.6, b.z);
    }
    for (const g of this.giants) {
      g.model.group.position.set(lane.x(g.u, g.z), lane.y(g.z) + g.y, g.z);
      g.model.group.rotation.y = Math.atan(lane.slopeAt(g.z));
      g.model.update(t);
    }
    if (this.jet) {
      const { model, z } = this.jet;
      model.position.set(lane.x(0, Math.max(-46, z)), lane.y(z) + 9.5 + Math.sin(t * 3) * 0.3, z);
      model.rotation.z = Math.sin(t * 2.6) * 0.16;
    }
    for (const b of this.bombs) {
      b.model.position.set(lane.x(b.u, b.z), lane.y(b.z) + b.y, b.z);
      b.model.rotation.x += dt * 7;
    }
    this.cannon.group.position.set(lane.x(this.cannonU, CANNON_Z), lane.y(CANNON_Z), CANNON_Z);
    this.cannon.update(dt, this.firing || this.drumTime > 0, this.charge, this.lean, this.state !== 'lost');
    this.hud.showReady(this.charge >= 1 && this.state === 'playing' && !this.demo, this.autoFire);
    this.hud.tickToast();
    if (this.drumTime > 0 && this.spark >= 2) {
      this.spark -= 2;
      this.burst(this.cannonU, CANNON_Z - 0.4, 0.7, 2, ['#e8453c', '#ffcf2e', '#2f7df6'], 4, 0.16, 0.7);
    }
    this.stage.update(dt, t);
    this.units.write(t);

    const k = this.calm.matches ? 0 : this.vfx.shake ** 2;
    this.canvas.style.transform = k < 0.002 ? '' : `translate(${Math.sin(t * 61) * k * 9}px, ${Math.cos(t * 53) * k * 9}px) scale(${1 + k * 0.03})`;
  }
}
