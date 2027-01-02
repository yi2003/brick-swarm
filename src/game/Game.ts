import { Group, InstancedMesh, MathUtils, Mesh, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Quaternion, Scene, Texture, Vector3, WebGLRenderer } from 'three';
import type { Object3D } from 'three';
import { buildBossShield, buildEnemyUltTelegraph, buildProp, buildTelegraph, setSwitchVisual } from './ArenaProps';
import type { ArenaProp, PropKind } from './ArenaProps';
import { AudioEngine } from './AudioEngine';
import { Autopilot } from './Autopilot';
import { addLights, Backdrop, LOOKS, studioEnvironment } from './Backdrop';
import { isGadget, stepGadget } from './Gadgets';
import type { GadgetWorld } from './Gadgets';
import { Hud } from './Hud';
import { Kit } from './Kit';
import { CANNON_Z, Lane, SPAWN_Z } from './Lane';
import { LEVELS } from './LevelData';
import type { BossAttack, BossDef, CrateDef, GateDef, LevelDef, Reward, WaveDef } from './LevelData';
import { LevelScene } from './LevelScene';
import { FIRE_RATE_CAP, MODE_BY_ID, MODE_HOTKEYS, MODES } from './Modes';
import type { ModeId } from './Modes';
import { makeTower } from './Towers';
import type { OutpostTower } from './Towers';
import { ULT_BY_ID, ULT_CHARGE_TIME } from './Ultimates';
import type { UltId } from './Ultimates';
import { buildBeacon, buildBomb, buildBoss, buildGiant, buildJet, buildMarble, buildUfo, CannonModel, CrateModel, crowdMaterial, GateModel, HpBar, matte, metal, monsterGeometry, plastic, soldierGeometry, time } from './ToyModels';
import type { BossModel, GiantModel } from './ToyModels';
import { FRIENDLY_CAP, UnitSystem } from './UnitSystem';
import type { Block, GateState, Target } from './UnitSystem';
import { buildModsFromIds, freshMods, loadSave, MAX_ACTIVE_MODS, pickTwoMods, pushActiveMod, recordLevelWin, unlockedModesForLevel } from './Upgrades';
import type { InterModDef, RunMods, SaveData } from './Upgrades';
import { VFX } from './VFX';

const CHARGE_TIME = 10;
const BARREL_TIME = 14;
/** Short burst — enough to feel punchy without carrying a whole wave. */
const DRUM_TIME = 7;
/** Modest drum boost — stacked with cards/strips, still capped by FIRE_RATE_CAP. */
const DRUM_FIRE = 1.3;
const LIVES = 5;
/** A boss's first roars bring only part of its minions: a full drop at 12 s lands before any swarm exists. */
const MINION_START = 0.35;
const MINION_FULL_AT = 40;
/** Golden supers from a spring crate; kept modest so dual gates still matter. */
const SPRING_SUPERS = 9;
/** Beacon freezes the enemy march for this many seconds. */
const BEACON_FREEZE = 3.2;
const KEY_SPEED = 15;
const SOLDIER_BITS = ['#22b4f2', '#0b62b8', '#c9f1ff'];
const MONSTER_BITS = ['#5b2a9a', '#ff7a14', '#8a4fd0'];
const WOOD_BITS = ['#eec189', '#c98745', '#f6dcae'];
const GOLD_BITS = ['#ffb91a', '#ffe08a', '#e08a06'];

const PROP_TIPS: Record<PropKind, string> = {
  tnt: 'Shoot the TNT barrel to blast nearby monsters!',
  switch: 'Hit the lever to power up a fast lane boost!',
  bounce: 'Bounce pad vaults bricks right over hazards!',
  windmill: 'Feed 14 bricks into the Windmill to blow the swarm back!',
  magnet: 'Feed 14 bricks into the Magnet to pull monsters aside!',
  toaster: 'Feed 14 bricks into the Toaster to launch golden supers!',
  syrup: 'Sticky syrup slows monsters marching through here!',
  bumper: 'Bounce bricks off the Bumper for a golden jackpot!',
  spinner: 'Feed the Spinner fast so its arms smash monsters!',
  portal: 'Send bricks through the Portal to skip red hazards!',
  laser: 'Feed 20 bricks into the Dish to laser the Boss!',
};

interface AttackZone {
  kind: BossAttack;
  u: number;
  z: number;
  r: number;
  halfW: number;
  halfD: number;
  windup: number;
}

interface FallingPart {
  mesh: Object3D;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  floor: number;
  colors: string[];
  delay: number;
}

export type EnemyUltKind = 'leapSlam' | 'eyeBeam';

export interface EnemyUltZone {
  shape: 'circle' | 'line';
  u: number;
  z: number;
  halfW: number;
  halfD: number;
  r: number;
  side: number;
}

interface Gate {
  def: GateDef;
  state: GateState;
  model: GateModel;
  hits: number;
  /** Remaining life for temporary summon gates; Infinity for permanent. */
  life: number;
  /** Original buff op/value so temporary flips & EMP lockouts restore cleanly. */
  baseOp: GateDef['op'];
  baseValue: number;
  /** Seconds remaining disabled by L5 EMP. */
  disabledTime: number;
  /** 0.8s flashing warning before flipping into a red hazard gate. */
  flipWarnTime: number;
  /** Seconds remaining flipped as a temporary red hazard gate. */
  flippedTime: number;
  flipValue: number;
  nextFlipAt: number;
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
  /** Where it stands now; some bosses step from side to side. */
  u: number;
  z: number;
  target: Target;
  model: BossModel;
  bar: HpBar;
  hurt: number;
  /** Damage the crowd may still do right now; refills at the boss's `melt` rate. */
  open: number;
  roarIn: number;
  /** Attacks made so far. */
  roars: number;
  /** Seconds into the current roar, or -1. */
  roar: number;
  boomed: boolean;
  stage: number;
  /** How many recognizable brick parts have already snapped off (0, 1, 2). */
  detached: number;
  /** 1 = opener, 2 = after half HP. */
  phase: 1 | 2;
  /** Remaining shield HP; 0 means exposed. */
  shield: number;
  shieldMax: number;
  /** Brief immunity so the volley that triggers phase 2 cannot instantly melt the new shell. */
  shieldGrace: number;
  /** Stagger window (seconds): pauses attacks and temporarily lifts the melt damage cap. */
  stagger: number;
  staggerCool: number;
  /** Damage taken during the current stagger (capped at 14% max HP on Captain Squid & Diamond Cyclops). */
  staggerDmgTaken: number;
  /** Level 9 Diamond Cyclops lifecycle: normal -> self-revived crimson frenzy -> burned-out grey decay. */
  frenzyState: 'none' | 'frenzy' | 'decay';
  frenzyTime: number;
  frenzyMaxHp: number;
  /** Brief death crack & top-to-bottom collapse before model cleanup. */
  dying: boolean;
  collapseAt: number;
  collapsed: boolean;
  attack: BossAttack | null;
  /** Single source of truth for BOTH telegraph visual and hit detection. */
  attackZone: AttackZone | null;
  /** Lane aim for boulder telegraphs (mirrors attackZone.u). */
  attackU: number;
  telegraph: ReturnType<typeof buildTelegraph>;
  shell: ReturnType<typeof buildBossShield>;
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
  index: number;
  age: number;
  sent: number;
  flankersSent: number;
  vanguardsSent: number;
  disruptorsSent: number;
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
  mode: ModeId = 'standard';
  mods: RunMods = freshMods();
  /** Most recent active carry-over inter-level mod IDs (capped at MAX_ACTIVE_MODS = 3). */
  activeModIds: string[] = [];
  props: ArenaProp[] = [];
  /** Temporary boost strips created by track switches. */
  switchBoosts: { u0: number; u1: number; z0: number; z1: number; speed: number; rapid?: number; life: number }[] = [];
  /** Selected ultimate for this run. */
  ultId: UltId = 'summonGate';
  /** 0..1 ultimate meter. */
  ultMeter = 0;
  /** Seconds remaining on the active ultimate effect. */
  ultTime = 0;
  /** L5-L9 Enemy ULT meter (0..1), state, active kind, warning zone, and total impacts. */
  enemyUltMeter = 0;
  enemyUltState: 'idle' | 'warning' | 'recovering' | 'returning' | 'beam' = 'idle';
  enemyUltKind: EnemyUltKind | null = null;
  enemyUltZone: EnemyUltZone | null = null;
  enemyUltCount = 0;
  /** Current altitude of the leaping Boss above the lane floor during Boss Leap Slam. */
  leapHeight = 0;
  /** Regular soldiers killed in the most recent Leap Slam / Eye Beam (capped to prevent lane wipes). */
  lastLeapKills = 0;
  /** History of Leap Slam / Eye Beam target coordinates in this run. */
  leapLandHistory: { u: number; z: number; r: number }[] = [];
  towers: OutpostTower[] = [];
  /** How far the captured frontline has pushed (lane z). Lower = further toward boss. */
  frontline = 0;
  /** Persistent localStorage progression (stars, best times, clears). */
  save: SaveData = loadSave();
  /** True while the Pause / Level Select menu is open. */
  paused = false;
  /** Human-readable reason shown on the defeat card. */
  failReason = '';
  /** True once the current level's 3-star bonus objective is met. */
  objectiveDone = false;

  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 5, 260);
  private readonly backdrop: Backdrop;
  readonly audio = new AudioEngine();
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
  private fallingParts: FallingPart[] = [];
  private tippedProps = new Set<ArenaProp>();
  private jet: { model: Object3D; z: number; next: number } | null = null;
  private marble: { model: Object3D; u: number; z: number; next: number } | null = null;
  private beaconProp: { model: Object3D; life: number } | null = null;
  private emitters: Emitter[] = [];
  private nextWave = 0;
  private currentWave = 1;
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
  private zoomPunch = 0;
  /** Seconds the cannon has stayed parked at roughly the same lane position. */
  private idleAimTime = 0;
  private lastAimU = 0;
  private last = 0;
  private spark = 0;
  private pixelsPerUnit = 30;
  private readonly keys = new Set<string>();
  private pointer: { id: number; x: number; moved: number } | null = null;
  private clean = false;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private slowFrames = 0;
  private quality = 1;
  private ufo: { model: Object3D; u: number; z: number; life: number; next: number } | null = null;
  private winResult: { stars: number; isNewBest: boolean; bestTime: number | null } | null = null;
  private winModChoices: [InterModDef, InterModDef] | null = null;
  private selectedModId: string | null = null;
  private enemyUltVisual: ReturnType<typeof buildEnemyUltTelegraph> | null = null;
  private enemyUltTimer = 0;
  private enemyUltDur = 1.3;
  private leapBoss: Boss | null = null;
  private leapHomeU = 0;
  private leapHomeZ = -39.5;
  private leapFromU = 0;
  private leapFromZ = -39.5;
  private leapToU = 0;
  private leapToZ = -18;
  private leapSlamsLeft = 0;
  private leapSlamIndex = 0;
  private leapSlamTotal = 1;
  private leapPrevSpot: { u: number; z: number } | null = null;
  private readonly tmpPos = new Vector3();
  private readonly tmpQuat = new Quaternion();
  private readonly tmpScale = new Vector3();

  private readonly gadgets: GadgetWorld;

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
      target: (t, damage, u, z, troop) => {
        const b = this.bosses[t];
        // Stagger window temporarily lifts the global melt limit so big swarms deal burst damage.
        if (b.stagger > 0) {
          this.hitBoss(b, damage, u, z, troop);
          return true;
        }
        const cost = this.bossHitCost(b, damage, troop, u);
        if (b.open < cost) return false;
        b.open -= cost;
        this.hitBoss(b, damage, u, z, troop);
        return true;
      },
      breach: (u, size, troop) => this.onBreach(u, size, troop === 1 ? 'flanker' : 'swarm'),
      boom: (u, z) => this.troopBoom(u, z),
    });
    this.gadgets = {
      units: this.units,
      lane: () => this.lane,
      audio: this.audio,
      burst: (...a) => this.burst(...a),
      ring: (...a) => this.ringAt(...a),
      toast: (title, detail) => this.hud.showToast(title, detail, 1.8),
      strike: (u, z, r, damage, source) => {
        for (const b of this.bosses) {
          if (b.hp <= 0 || Math.hypot(b.u - u, b.z - z) >= r + b.target.r) continue;
          if (source === 'laser') {
            if (b.def.main && this.level.objective.id === 'laserBoss') this.objectiveDone = true;
            // Respect the boss's melt limit when not staggered; stagger windows lift melt for burst.
            if (b.stagger <= 0) {
              const cost = this.bossHitCost(b, damage, 2, u);
              if (b.open < cost) continue;
              b.open -= cost;
            }
          }
          this.hitBoss(b, damage, u, z, 2);
        }
        for (const t of this.towers) if (t.alive && Math.hypot(t.def.u - u, t.def.z - z) < r + 1.3) this.hitTower(t, damage);
      },
      onGadget: (kind) => {
        if (this.level.objective.id === kind) this.objectiveDone = true;
      },
      shake: (power) => (this.vfx.shake = Math.max(this.vfx.shake, power)),
    };
    this.cannon.group.scale.setScalar(1.3);
    this.scene.add(this.root, this.units.friends.mesh, this.units.enemies.mesh, this.vfx.group, this.cannon.group);

    this.hud = new Hud({
      level: (i) => this.load(i),
      primary: () => this.advance(),
      mute: () => this.hud.setMuted(this.audio.toggleMute()),
      auto: () => this.toggleAuto(),
      restart: () => this.load(this.levelIndex),
      mode: (id) => this.setMode(id),
      ult: (id) => this.setUlt(id),
      fireUlt: () => this.fireUlt(),
      pause: (open) => { this.paused = open; },
      pickMod: (id) => {
        this.selectedModId = id;
        this.audio.pick();
      },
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

  unlockedModes(): ModeId[] {
    return unlockedModesForLevel(this.levelIndex);
  }

  load(index: number, carryModIds?: string[]) {
    const sameBiome = this.level?.biome === LEVELS[index].biome;
    this.levelIndex = index;
    const level = (this.level = LEVELS[index]);
    const lane = (this.lane = new Lane(level.lane));
    this.paused = false;
    this.hud.setMenu(false);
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
      return {
        def,
        model,
        hits: 0,
        life: Infinity,
        baseOp: def.op,
        baseValue: def.value,
        disabledTime: 0,
        flipWarnTime: 0,
        flippedTime: 0,
        flipValue: def.flip?.value ?? 5,
        nextFlipAt: def.flip ? (def.flip.phase ?? def.flip.every) : Infinity,
        state: { u: def.u, z: def.z, w: def.w, op: def.op, value: def.value, active: true },
      };
    });
    this.units.gates = this.gates.map((g) => g.state);

    this.enemyUltVisual = buildEnemyUltTelegraph();
    this.root.add(this.enemyUltVisual.group);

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
      const telegraph = buildTelegraph();
      const shell = buildBossShield(def.scale);
      this.root.add(model.group, bar.sprite, telegraph.group, shell.group);
      return {
        def,
        model,
        bar,
        hp: def.hp,
        u: def.u,
        z: def.z,
        hurt: 0,
        open: 0,
        roarIn: def.roarEvery + 2 + i * 1.5,
        roars: 0,
        roar: -1,
        boomed: true,
        stage: 0,
        detached: 0,
        phase: 1,
        shield: 0,
        shieldMax: 0,
        shieldGrace: 0,
        stagger: 0,
        staggerCool: 0,
        staggerDmgTaken: 0,
        frenzyState: 'none' as const,
        frenzyTime: 0,
        frenzyMaxHp: 0,
        dying: false,
        collapseAt: 0,
        collapsed: false,
        attack: null,
        attackZone: null,
        attackU: def.u,
        telegraph,
        shell,
        target: { u: def.u, z: def.z, r: 1.9 * def.scale, active: true },
      };
    });
    this.units.targets = this.bosses.map((b) => b.target);

    this.props = (level.props ?? []).map((def) => {
      const p = buildProp(def);
      p.model.position.set(lane.x(def.u, def.z), lane.y(def.z), def.z);
      this.root.add(p.model);
      if (p.exit) this.root.add(p.exit);
      return p;
    });
    this.units.slows = this.props.filter((p) => p.def.kind === 'syrup').map(({ def }) => ({ u: def.u, z: def.z, r: def.r ?? 2.6, friend: 0.7, enemy: 0.42 }));
    this.switchBoosts = [];
    this.towers = (level.towers ?? []).map((def) => {
      const t = makeTower(def);
      t.model.position.set(lane.x(def.u, def.z), lane.y(def.z), def.z);
      t.bar.sprite.position.set(lane.x(def.u, def.z), lane.y(def.z) + 3.6 * (def.scale ?? 1), def.z);
      this.root.add(t.model, t.bar.sprite);
      return t;
    });
    this.frontline = 0;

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
    this.fallingParts = [];
    this.tippedProps.clear();
    this.jet = null;
    this.marble = null;
    this.beaconProp = null;
    if (this.ufo) {
      this.drop(this.ufo.model);
      this.ufo = null;
    }
    this.emitters = [];
    this.nextWave = 0;
    this.currentWave = 1;
    this.nextWaveAt = level.waves[0].at;
    this.lives = LIVES;
    this.charge = this.clock = this.peak = this.shot = this.cooldown = this.barrelTime = this.drumTime = this.freezeTime = this.ending = this.hold = this.slow = this.zoomPunch = this.idleAimTime = 0;
    this.lastAimU = 0;
    this.ultMeter = 0;
    this.ultTime = 0;
    this.enemyUltMeter = 0;
    this.enemyUltState = 'idle';
    this.enemyUltKind = null;
    this.enemyUltZone = null;
    this.enemyUltCount = 0;
    this.enemyUltTimer = 0;
    this.leapBoss = null;
    this.leapHeight = 0;
    this.leapSlamsLeft = 0;
    this.leapSlamIndex = 0;
    this.leapSlamTotal = 1;
    this.leapPrevSpot = null;
    this.lastLeapKills = 0;
    this.leapLandHistory = [];
    this.barrels = 1;
    this.cannon.setBarrels(1);
    this.cannonU = 0;
    this.cardShown = false;
    this.failReason = '';
    this.objectiveDone = false;
    this.winResult = null;
    this.winModChoices = null;
    this.selectedModId = null;
    this.activeModIds = carryModIds?.length ? carryModIds.slice(-MAX_ACTIVE_MODS) : [];
    this.mods = this.activeModIds.length ? buildModsFromIds(this.activeModIds) : freshMods();
    this.mode = 'standard';
    this.units.gateBonus = this.mods.gateBonus;
    this.units.gateEvery5 = this.mods.gateEvery5;
    this.units.ricochet = this.mods.ricochet;
    this.units.friendSpeed = 1;
    this.units.friendPower = 1;
    this.state = this.demo ? 'playing' : 'ready';

    const main = level.bosses.find((b) => b.main)!;
    this.hud.setLevel(index, main.name, level, this.save);
    this.hud.setActiveMods(this.activeModIds);
    this.hud.setBoss(main.hp, main.hp);
    this.hud.setPhase(1, false, 0);
    this.hud.setUnlockedModes(this.unlockedModes());
    this.hud.setMode(this.mode);
    this.hud.setUlt(this.ultId);
    this.hud.setUltMeter(0, false, false);
    this.hud.setEnemyUlt(index >= 4, 0, 'charging', 'ENEMY ULT');
    this.hud.hideCard();
    this.hud.hideWorldTip();
    this.hud.showReady(false);
    this.hud.showHint(this.state === 'ready');
    this.hud.setAuto(this.autoFire || this.demo);
    this.syncBossBars();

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

  project(x: number, y: number, z: number) {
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
    // Leave room for the bar that floats over the boss's head (side bosses / clean recordings).
    for (const b of this.bosses) for (const s of b.def.sway ? [-1, 1] : [0]) points.push(new Vector3(lane.x(b.def.u + s * (b.def.sway?.amp ?? 0), b.z), lane.y(b.z) + b.model.height + 1.7, b.z));
    const inverse = camera.quaternion.clone().invert();
    for (const p of points) p.applyQuaternion(inverse);

    const t = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const topHudPx = 156;
    // Portrait: troop + ultimate rows (~90px) plus a clear drag band so buttons never cover the cannon.
    const bottomHudPx = aspect <= 7 / 8 ? 196 : Math.max(40, Math.round(innerHeight * 0.05));
    const top = t * (1 - topHudPx / innerHeight);
    const bottom = t * (1 - bottomHudPx / innerHeight);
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
      const mode = MODE_HOTKEYS[e.code];
      if (mode) {
        this.setMode(mode);
        return;
      }
      if (e.code === 'KeyU') {
        this.fireUlt();
        return;
      }
      const pick = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      if (pick && LEVELS[Number(pick[1]) - 1]) this.load(Number(pick[1]) - 1);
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
    this.syncBossBars();
  }

  /** Top Boss HUD already shows main-boss HP; keep the 3D bar for clean recordings and side bosses only. */
  private syncBossBars() {
    for (const b of this.bosses) {
      if (b.hp <= 0) continue;
      b.bar.sprite.visible = this.clean || !b.def.main;
    }
  }

  /** The card's button: on to the next level (carrying up to 3 recent mods), or the same one again. */
  private advance() {
    if (!this.cardShown) return;
    if (this.state === 'won') {
      const nextIndex = (this.levelIndex + 1) % LEVELS.length;
      if (nextIndex === 0) {
        this.load(0);
      } else {
        const nextMods = this.selectedModId ? pushActiveMod(this.activeModIds, this.selectedModId) : this.activeModIds.slice(-MAX_ACTIVE_MODS);
        this.load(nextIndex, nextMods);
      }
    } else {
      this.load(this.levelIndex);
    }
  }

  setMode(id: ModeId) {
    if (!this.unlockedModes().includes(id)) return;
    if (this.mode === id) return;
    this.mode = id;
    this.hud.setMode(id);
    this.audio.mode();
    const m = MODE_BY_ID[id];
    this.hud.showToast(m.label, m.blurb, 1.4);
  }

  setUlt(id: UltId) {
    if (this.ultId === id) return;
    this.ultId = id;
    this.hud.setUlt(id);
    this.audio.mode();
    const u = ULT_BY_ID[id];
    this.hud.showToast(u.label, u.blurb, 1.5);
  }

  /** Spend a full ultimate meter on the selected power. */
  fireUlt() {
    if (this.state !== 'playing' || this.ultMeter < 1 || this.ultTime > 0) return;
    this.begin();
    this.ultMeter = 0;
    const def = ULT_BY_ID[this.ultId];
    this.ultTime = def.duration + this.mods.ultDuration;
    this.audio.ult();
    this.hud.setUltMeter(0, false, true);
    this.hud.showToast(def.label + '!', def.blurb, 1.8);
    // Player FIRE! counterplay: shatters armored vanguard front shields.
    const shattered = this.units.shatterEnemyShields();
    if (shattered > 0) {
      this.audio.shieldBreak();
      this.hud.showToast('SHIELDS SHATTERED!', `Broke ${shattered} armored vanguard shields!`, 1.8);
    }
    if (this.ultId === 'summonGate') this.castSummonGate();
    else if (this.ultId === 'rainbowRage') this.castRainbowRage();
    else this.castToyUfo();
  }

  fillUlt(amount: number) {
    if (this.state !== 'playing' || this.ultTime > 0) return;
    const was = this.ultMeter;
    this.ultMeter = Math.min(1, this.ultMeter + amount * this.mods.ultCharge);
    if (this.ultMeter >= 1 && was < 1) {
      this.audio.charged();
      this.hud.showToast('Ultimate Ready!', 'Tap ULT or press U', 1.6);
    }
  }

  private castSummonGate() {
    const z = MathUtils.clamp(CANNON_Z - 9.5, SPAWN_Z + 6, -8);
    const u = this.cannonU;
    const def: GateDef = { u, z, w: 3.4, op: 'mul', value: 2, color: 'blue', life: this.ultTime };
    const model = new GateModel(def);
    model.setGlow(true);
    this.root.add(model.group);
    const gate: Gate = {
      def,
      model,
      hits: 0,
      life: this.ultTime,
      baseOp: def.op,
      baseValue: def.value,
      disabledTime: 0,
      flipWarnTime: 0,
      flippedTime: 0,
      flipValue: 5,
      nextFlipAt: Infinity,
      state: { u, z, w: def.w, op: 'mul', value: 2, active: true },
    };
    this.gates.push(gate);
    this.units.gates = this.gates.map((g) => g.state);
    this.burst(u, z, 1.4, 28, ['#54cdfa', '#ffffff', '#ffcf2e'], 8, 0.3);
    this.ringAt(u, z, 4.2, '#54cdfa', 0.55);
    this.vfx.shake = Math.max(this.vfx.shake, 0.25);
  }

  private castRainbowRage() {
    this.units.friendSpeed = 1.55;
    this.units.friendPower = 2;
    this.burst(this.cannonU, CANNON_Z - 2, 1.2, 36, ['#ff6ad5', '#54cdfa', '#ffcf2e', '#7CFC9A', '#ffffff'], 9, 0.32);
    this.ringAt(this.cannonU, CANNON_Z - 2, 5, '#ff6ad5', 0.6);
  }

  private castToyUfo() {
    if (this.ufo) this.drop(this.ufo.model);
    const densest = this.densestEnemy();
    const model = buildUfo();
    model.scale.setScalar(1.15);
    this.root.add(model);
    this.ufo = { model, u: densest.u, z: densest.z, life: this.ultTime, next: 0 };
    this.audio.ufo();
    this.ringAt(densest.u, densest.z, 4.5, '#7CFC9A', 0.5);
  }

  private densestEnemy() {
    const e = this.units.enemies;
    if (!e.n) return { u: this.cannonU, z: -18 };
    let bestU = 0;
    let bestZ = -18;
    let best = -1;
    for (let i = 0; i < e.n; i++) {
      if (e.hp[i] <= 0) continue;
      let score = 0;
      for (let j = 0; j < e.n; j++) {
        if (e.hp[j] <= 0) continue;
        const du = e.u[j] - e.u[i];
        const dz = e.z[j] - e.z[i];
        if (du * du + dz * dz < 9) score += e.big[j] ? 3 : 1;
      }
      if (score > best) {
        best = score;
        bestU = e.u[i];
        bestZ = e.z[i];
      }
    }
    return { u: bestU, z: bestZ };
  }

  // -------------------------------------------------------------- simulation

  update(raw: number) {
    if (this.paused) return;
    let scale = 1;
    if (this.hold > 0) {
      this.hold -= raw;
      scale = 0.03;
    } else if (this.slow > 0) {
      this.slow -= raw;
      scale = 0.28;
    }
    this.zoomPunch *= Math.exp(-raw * 18);
    const dt = raw * scale;
    const steps = Math.min(3, Math.max(1, Math.ceil(dt * 50)));
    for (let i = 0; i < steps; i++) this.step(Math.min(1 / 30, dt / steps));
    this.pose(dt);
    if (this.state === 'won' || this.state === 'lost') this.finish(raw);
  }

  /** Brief tactile hitstop (50-70ms) + camera impact punch on heavy hits. */
  private hitstop(ms: number, shake: number) {
    this.hold = Math.max(this.hold, ms / 1000);
    this.vfx.shake = Math.max(this.vfx.shake, shake);
    this.zoomPunch = Math.max(this.zoomPunch, 0.03);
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
      if (Math.abs(this.cannonU - this.lastAimU) > 0.15) {
        this.lastAimU = this.cannonU;
        this.idleAimTime = 0;
      } else {
        this.idleAimTime += dt;
      }
      this.fire(dt);
      this.sendWaves(dt);
    }
    this.lean *= Math.exp(-dt * 9);

    this.gates.forEach((g, i) => {
      if (!g.state.active && g.disabledTime <= 0) return;
      g.state.u = g.life < Infinity ? g.state.u : this.gateU(i, 0);
    });
    this.stepDynamicGates(dt);
    this.stepUlt(dt);
    this.stepEnemyUlt(dt);
    this.stepTowers(dt);
    for (const [i, b] of this.bosses.entries()) this.stepBoss(b, i, dt);
    this.stepGiants(dt);
    this.stepFallingParts(dt);
    this.stepJet(dt);
    this.stepMarble(dt);
    this.stepProps(dt);
    for (const b of this.switchBoosts) b.life -= dt;
    this.switchBoosts = this.switchBoosts.filter((b) => b.life > 0);
    this.units.extraBoosts = this.switchBoosts;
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

  private stepDynamicGates(dt: number) {
    for (const g of this.gates) {
      if (g.life < Infinity) continue;
      if (g.disabledTime > 0) {
        g.disabledTime = Math.max(0, g.disabledTime - dt);
        g.state.active = false;
        g.model.setDynamicState('disabled');
        if (g.disabledTime <= 0) {
          g.state.active = true;
          g.state.op = g.baseOp;
          g.state.value = g.baseValue;
          g.model.setDynamicState('normal', g.baseOp, g.baseValue);
        }
        continue;
      }
      if (g.flippedTime > 0) {
        g.flippedTime = Math.max(0, g.flippedTime - dt);
        g.state.op = 'sub';
        g.state.value = g.flipValue;
        g.model.setDynamicState('flipped', 'sub', g.flipValue);
        if (g.flippedTime <= 0) {
          g.state.op = g.baseOp;
          g.state.value = g.baseValue;
          g.model.setDynamicState('normal', g.baseOp, g.baseValue);
        }
        continue;
      }
      if (g.flipWarnTime > 0) {
        g.flipWarnTime = Math.max(0, g.flipWarnTime - dt);
        g.model.setDynamicState('warn');
        if (g.flipWarnTime <= 0) {
          g.flippedTime = g.def.flip?.dur ?? 2.5;
          g.state.op = 'sub';
          g.state.value = g.flipValue;
          g.model.setDynamicState('flipped', 'sub', g.flipValue);
          this.audio.hazard();
          this.ringAt(g.state.u, g.state.z, 2.8, '#f0141e', 0.35);
        }
        continue;
      }
      if (this.state === 'playing' && g.def.flip && this.clock >= g.nextFlipAt) {
        g.flipWarnTime = 0.8;
        g.nextFlipAt = this.clock + g.def.flip.every;
        g.model.setDynamicState('warn');
      }
    }
  }

  /** L5-L8 Boss Leap Slam & L9 Diamond Cyclops thin Eye Beam ULT state machine. */
  private stepEnemyUlt(dt: number) {
    if (this.levelIndex < 4) {
      this.enemyUltVisual?.hide();
      return;
    }
    const main = this.bosses.find((b) => b.def.main && b.hp > 0 && !b.dying);
    if (!main || this.state !== 'playing') {
      this.enemyUltVisual?.hide();
      this.hud.setEnemyUlt(this.levelIndex >= 4 && !!main, this.enemyUltMeter, 'charging', 'ENEMY ULT');
      return;
    }

    // Level 9 Diamond Cyclops uses a focused thin Eye Laser Beam (normal + rapid Crimson Frenzy, disabled in Grey Decay).
    if (main.def.kind === 'cyclops') {
      this.stepEyeBeamUlt(main, dt);
      return;
    }

    if (this.enemyUltState === 'idle') {
      this.leapHeight = 0;
      this.leapBoss = null;
      this.enemyUltVisual?.hide();
      if (main.stagger <= 0) {
        this.enemyUltMeter = Math.min(1, this.enemyUltMeter + dt / 17.5);
      }
      this.hud.setEnemyUlt(true, this.enemyUltMeter, 'charging', 'ENEMY ULT');
      if (this.enemyUltMeter >= 1 && main.stagger <= 0) this.beginBossLeapSlam(main);
      return;
    }

    const b = this.leapBoss ?? main;
    if (this.enemyUltState === 'warning') {
      this.enemyUltTimer -= dt;
      const p = MathUtils.clamp(1 - this.enemyUltTimer / Math.max(0.1, this.enemyUltDur), 0, 1);
      const ease = p * p * (3 - 2 * p);
      b.u = MathUtils.lerp(this.leapFromU, this.leapToU, ease);
      b.z = MathUtils.lerp(this.leapFromZ, this.leapToZ, ease);
      this.leapHeight = 4 * 7.8 * p * (1 - p);
      b.target.active = false;
      const z = this.enemyUltZone;
      if (z && this.enemyUltVisual) {
        this.enemyUltVisual.showLeap(
          this.lane.x(z.u, z.z),
          this.lane.y(z.z) + 0.16,
          z.z,
          z.r,
          p,
          time.value,
          this.lane.x(b.u, b.z),
          this.lane.y(b.z) + 0.14,
          b.z,
          this.leapHeight,
        );
      }
      const tag = this.leapSlamTotal > 1 ? `BOSS LEAP ${this.leapSlamIndex}/${this.leapSlamTotal}!` : 'INCOMING: LEAP SLAM!';
      this.hud.setEnemyUlt(true, 1, 'warning', tag);
      if (this.enemyUltTimer <= 0) this.executeLeapSlam(b);
      return;
    }

    if (this.enemyUltState === 'recovering') {
      // Boss stays grounded at the landing site so player soldiers & cannon fire can directly counterattack!
      this.leapHeight = 0;
      b.u = this.leapToU;
      b.z = this.leapToZ;
      b.target.active = true;
      b.target.u = b.u;
      b.target.z = b.z;
      this.enemyUltVisual?.hide();
      // If a claw/tentacle snaps off during counterattack, hold Boss on the ground until stagger ends.
      if (b.stagger <= 0) this.enemyUltTimer -= dt;
      const left = Math.max(0, this.enemyUltTimer);
      this.hud.setEnemyUlt(true, MathUtils.clamp(left / Math.max(0.1, this.enemyUltDur), 0, 1), 'active', `COUNTERATTACK! (${left.toFixed(1)}s)`);
      if (this.enemyUltTimer <= 0 && b.stagger <= 0) {
        this.enemyUltState = 'returning';
        this.enemyUltDur = 0.65;
        this.enemyUltTimer = 0.65;
        this.leapFromU = b.u;
        this.leapFromZ = b.z;
        b.target.active = false;
        this.audio.bounce();
      }
      return;
    }

    if (this.enemyUltState === 'returning') {
      this.enemyUltTimer -= dt;
      const p = MathUtils.clamp(1 - this.enemyUltTimer / Math.max(0.1, this.enemyUltDur), 0, 1);
      const ease = p * p * (3 - 2 * p);
      b.u = MathUtils.lerp(this.leapFromU, this.leapHomeU, ease);
      b.z = MathUtils.lerp(this.leapFromZ, this.leapHomeZ, ease);
      this.leapHeight = 4 * 6.5 * p * (1 - p);
      b.target.active = false;
      this.enemyUltVisual?.showShadowOnly(
        this.lane.x(b.u, b.z),
        this.lane.y(b.z) + 0.14,
        b.z,
        this.enemyUltZone?.r ?? 3.1,
        this.leapHeight,
      );
      this.hud.setEnemyUlt(true, 0, 'charging', 'ENEMY ULT');
      if (this.enemyUltTimer <= 0) {
        b.u = this.leapHomeU;
        b.z = this.leapHomeZ;
        b.target.active = true;
        b.target.u = b.u;
        b.target.z = b.z;
        this.leapHeight = 0;
        this.leapBoss = null;
        this.enemyUltState = 'idle';
        this.enemyUltKind = null;
        this.enemyUltZone = null;
        this.enemyUltMeter = 0;
        this.enemyUltVisual?.hide();
        this.ringAt(b.u, b.z, 3.6, '#ffcf2e', 0.35);
      }
    }
  }

  /** Picks a random landing spot in the mid-to-mid-front lane (never directly on top of the cannon), avoiding overlap with `prev`. */
  private pickLeapLanding(prev: { u: number; z: number } | null): EnemyUltZone {
    let bestU = 0;
    let bestZ = -18;
    let bestR = 3.2;
    let bestDist = -1;
    for (let attempt = 0; attempt < 28; attempt++) {
      // Mid-field to mid-front: safely >= 8.5 units clear of barricade (z=-2) and >= 10.5 units clear of cannon (z=0).
      const z = -(10.5 + Math.random() * 14.5);
      const half = this.lane.halfAt(z);
      // Circular slam radius strictly 22%-26% of battlefield width (full width = half * 2).
      const r = MathUtils.clamp(half * 2 * 0.23, 2.8, 3.5);
      const margin = Math.max(0.8, half - r * 0.65);
      const u = (Math.random() * 2 - 1) * margin;
      if (!prev) {
        return { shape: 'circle', u, z, halfW: r, halfD: r, r, side: u < 0 ? -1 : 1 };
      }
      const d = Math.hypot(u - prev.u, z - prev.z);
      if (d >= r * 2.15) {
        return { shape: 'circle', u, z, halfW: r, halfD: r, r, side: u < 0 ? -1 : 1 };
      }
      if (d > bestDist) {
        bestDist = d;
        bestU = u;
        bestZ = z;
        bestR = r;
      }
    }
    // Deterministic non-overlapping fallback on opposite lane side & shifted depth.
    if (prev) {
      const z = prev.z > -18 ? -23.5 : -12;
      const half = this.lane.halfAt(z);
      const r = MathUtils.clamp(half * 2 * 0.23, 2.8, 3.5);
      const margin = Math.max(1.2, half - r * 0.65);
      const u = prev.u >= 0 ? -margin * 0.78 : margin * 0.78;
      return { shape: 'circle', u, z, halfW: r, halfD: r, r, side: u < 0 ? -1 : 1 };
    }
    return { shape: 'circle', u: bestU, z: bestZ, halfW: bestR, halfD: bestR, r: bestR, side: bestU < 0 ? -1 : 1 };
  }

  private beginBossLeapSlam(main: Boss) {
    this.leapBoss = main;
    this.leapHomeU = main.u;
    this.leapHomeZ = main.z;
    this.leapPrevSpot = null;
    // L5-L7: 1 slam; L8 Captain Squid: 1 slam normally, 2 consecutive non-overlapping slams at <=50% HP.
    const doubleSlam = this.levelIndex === 7 && main.hp <= main.def.hp * 0.5;
    this.leapSlamTotal = doubleSlam ? 2 : 1;
    this.leapSlamsLeft = this.leapSlamTotal;
    this.leapSlamIndex = 0;
    // Cancel any normal windup before launching skyward.
    main.roar = -1;
    main.attack = null;
    main.attackZone = null;
    main.telegraph.hide();
    this.launchNextLeap(main, 1.3);
    this.hud.showToast(
      doubleSlam ? 'BOSS DOUBLE LEAP!' : 'BOSS LEAP SLAM!',
      doubleSlam ? 'Dodge both red rings — counterattack after landing!' : 'Dodge the red ring — strike the Boss when it lands!',
      1.6,
    );
  }

  private launchNextLeap(main: Boss, duration: number) {
    const zone = this.pickLeapLanding(this.leapPrevSpot);
    this.leapSlamIndex++;
    this.enemyUltState = 'warning';
    this.enemyUltKind = 'leapSlam';
    this.enemyUltZone = zone;
    this.enemyUltDur = duration;
    this.enemyUltTimer = duration;
    this.leapFromU = main.u;
    this.leapFromZ = main.z;
    this.leapToU = zone.u;
    this.leapToZ = zone.z;
    this.leapHeight = 0.2;
    main.target.active = false;
    this.ringAt(main.u, main.z, 3.8, '#ffcf2e', 0.35);
    this.burst(main.u, main.z, 0.8, 14, main.model.colors, 6, 0.24, 0.8);
    this.audio.ultAlarm();
  }

  private executeLeapSlam(main: Boss) {
    const zone = this.enemyUltZone;
    const f = this.units.friends;
    this.enemyUltCount++;
    this.leapHeight = 0;
    main.u = this.leapToU;
    main.z = this.leapToZ;
    this.audio.enemyUlt();
    this.vfx.shake = Math.max(this.vfx.shake, 0.62);

    let regularKilled = 0;
    if (zone) {
      this.leapLandHistory.push({ u: zone.u, z: zone.z, r: zone.r });
      this.leapPrevSpot = { u: zone.u, z: zone.z };

      // Strictly circular localized impact: collect regular soldiers inside `zone.r`, cap kills at 12 (closest first).
      const MAX_LEAP_KILLS = 12;
      const regulars: { i: number; d: number }[] = [];
      for (let i = 0; i < f.n; i++) {
        if (f.hp[i] <= 0) continue;
        const d = Math.hypot(f.u[i] - zone.u, f.z[i] - zone.z);
        if (d > zone.r) continue;
        const elite = f.big[i] === 1 || f.troop[i] === 1;
        if (elite) {
          // Elites / Supers / Shields are NEVER one-shot: partial chip (leaving >=1 HP) + outward knockback.
          if (f.hp[i] > 1) f.hp[i] = Math.max(1, f.hp[i] - 1);
          f.flash[i] = 1;
          this.units.knock(f, i, zone.u, zone.z, 9 * (1 - d / zone.r) + 4);
        } else {
          regulars.push({ i, d });
        }
      }
      regulars.sort((a, b) => a.d - b.d);
      for (let k = 0; k < regulars.length; k++) {
        const { i, d } = regulars[k];
        if (k < MAX_LEAP_KILLS) {
          f.hp[i] = 0;
          regularKilled++;
        } else {
          // Beyond the kill cap: knock outward so the player's main wave survives and keeps pushing!
          f.flash[i] = 0.8;
          this.units.knock(f, i, zone.u, zone.z, 11 * (1 - d / zone.r) + 4);
        }
      }
      // Giants (Champion / Golem) inside the circle are never one-shot — take minor chip damage and nudge away.
      for (const g of this.giants) {
        const d = Math.hypot(g.u - zone.u, g.z - zone.z);
        if (d <= zone.r + 0.8 && g.hp > 1) {
          g.hp = Math.max(1, g.hp - 18);
          g.z = Math.min(CANNON_Z - 2, g.z + 1.4);
        }
      }

      this.burst(zone.u, zone.z, 1.3, 34, [...main.model.colors, '#ff3b30', '#ffcf2e', '#ffffff'], 9.5, 0.34, 1.1);
      this.ringAt(zone.u, zone.z, zone.r * 1.35, '#ff3b30', 0.58);
      this.ringAt(zone.u, zone.z, zone.r * 0.9, '#ffcf2e', 0.42);
      this.vfx.flash(this.lane.x(zone.u, zone.z), this.lane.y(zone.z) + 1.6, zone.z, 4.5, '#ffb347');
    }
    this.lastLeapKills = regularKilled;
    this.leapSlamsLeft--;

    if (this.leapSlamsLeft > 0) {
      // L8 <=50% HP: immediately launch 2nd leap (~1.15s interval) to a non-overlapping random spot!
      this.launchNextLeap(main, 1.15);
      return;
    }

    // Enter grounded recovery stance (1.3s) so nearby soldiers & cannon fire can directly counterattack the Boss!
    this.enemyUltState = 'recovering';
    this.enemyUltDur = 1.3;
    this.enemyUltTimer = 1.3;
    this.enemyUltVisual?.hide();
    main.target.active = true;
    main.target.u = main.u;
    main.target.z = main.z;
    this.hud.setEnemyUlt(true, 1, 'active', 'COUNTERATTACK! (1.3s)');
    this.hud.showToast('BOSS LANDED!', 'Strike back while it recovers!', 1.3);
  }

  /** Level 9 Diamond Cyclops focused thin Eye Beam ULT: sleek narrow laser line, faster cadence in Crimson Frenzy, disabled in Grey Decay. */
  private stepEyeBeamUlt(main: Boss, dt: number) {
    if (main.frenzyState === 'decay') {
      this.enemyUltState = 'idle';
      this.enemyUltKind = null;
      this.enemyUltZone = null;
      this.enemyUltMeter = 0;
      this.enemyUltVisual?.hide();
      this.hud.setEnemyUlt(true, 0, 'charging', 'POWER DEPLETED');
      return;
    }
    const isFrenzy = main.frenzyState === 'frenzy';
    const eyeX = this.lane.x(main.u, main.z);
    const eyeY = this.lane.y(main.z) + 2.75 * main.def.scale;
    const eyeZ = main.z + 1.5 * main.def.scale;
    const endZ = -2.8;

    if (this.enemyUltState === 'idle') {
      this.enemyUltVisual?.hide();
      if (main.stagger <= 0) {
        // Rapid charge during short Crimson Frenzy (~0.95s) vs steady cadence (~15s) normally.
        const chargeTime = isFrenzy ? 0.95 : 15.0;
        this.enemyUltMeter = Math.min(1, this.enemyUltMeter + dt / chargeTime);
      }
      this.hud.setEnemyUlt(true, this.enemyUltMeter, isFrenzy ? 'warning' : 'charging', isFrenzy ? 'FRENZY BEAM!' : 'EYE BEAM');
      if (this.enemyUltMeter >= 1 && main.stagger <= 0) {
        const half = this.lane.halfAt(-14) - 1.1;
        // Aim thin beam toward the active advancing soldier column (or cannon if lane is sparse).
        const f = this.units.friends;
        let sumU = 0;
        let cnt = 0;
        for (let i = 0; i < f.n; i++) {
          if (f.hp[i] > 0 && f.z[i] < -5 && f.z[i] > -34) {
            sumU += f.u[i];
            cnt++;
          }
        }
        const targetU = cnt >= 6 ? sumU / cnt : this.cannonU;
        const spread = (Math.random() - 0.5) * (isFrenzy ? 4.4 : 1.4);
        const beamU = MathUtils.clamp(targetU + spread, -half, half);
        const halfW = 0.85; // Strictly narrow thin laser line!
        this.enemyUltState = 'warning';
        this.enemyUltKind = 'eyeBeam';
        this.enemyUltDur = isFrenzy ? 0.55 : 1.15;
        this.enemyUltTimer = this.enemyUltDur;
        this.enemyUltZone = { shape: 'line', u: beamU, z: -20, halfW, halfD: 18, r: halfW, side: beamU < 0 ? -1 : 1 };
        this.audio.ultAlarm();
        if (!isFrenzy) this.hud.showToast('EYE BEAM!', 'Dodge the thin red laser line!', 1.3);
      }
      return;
    }

    const z = this.enemyUltZone;
    if (!z) {
      this.enemyUltState = 'idle';
      return;
    }
    const endX = this.lane.x(z.u, endZ);
    const floorY = this.lane.y(-18);

    if (this.enemyUltState === 'warning') {
      this.enemyUltTimer -= dt;
      const p = MathUtils.clamp(1 - this.enemyUltTimer / Math.max(0.1, this.enemyUltDur), 0, 1);
      this.enemyUltVisual?.showEyeBeam(eyeX, eyeY, eyeZ, endX, floorY, endZ, z.halfW, false, p, time.value, isFrenzy);
      this.hud.setEnemyUlt(true, 1, 'warning', isFrenzy ? 'FRENZY BEAM!' : 'INCOMING: EYE BEAM!');
      if (this.enemyUltTimer <= 0) this.fireEyeBeam(main, z, isFrenzy);
      return;
    }

    if (this.enemyUltState === 'beam') {
      this.enemyUltTimer -= dt;
      const p = MathUtils.clamp(1 - this.enemyUltTimer / Math.max(0.1, this.enemyUltDur), 0, 1);
      this.enemyUltVisual?.showEyeBeam(eyeX, eyeY, eyeZ, endX, floorY, endZ, z.halfW, true, p, time.value, isFrenzy);
      // Continuously slice soldiers touching the active thin laser beam in world-space X!
      this.sliceEyeBeam(main, z, eyeX, endX, endZ, isFrenzy, false);
      if (this.spark >= 2) {
        this.spark -= 2;
        const sz = -4 - Math.random() * 28;
        const frac = MathUtils.clamp((sz - main.z) / (endZ - main.z), 0, 1);
        const bx = MathUtils.lerp(eyeX, endX, frac);
        this.vfx.burst(bx, this.lane.y(sz) + 0.5, sz, 2, isFrenzy ? ['#ff2a2a', '#ffcf2e', '#ffffff'] : ['#5ef2ff', '#ffffff', '#2f9df6'], 5, 0.16, this.lane.y(sz), 0.5);
      }
      this.hud.setEnemyUlt(true, Math.max(0, 1 - p), 'active', isFrenzy ? 'CRIMSON BEAM!' : 'EYE BEAM!');
      if (this.enemyUltTimer <= 0) {
        this.enemyUltState = 'idle';
        this.enemyUltKind = null;
        this.enemyUltZone = null;
        this.enemyUltMeter = 0;
        this.enemyUltVisual?.hide();
      }
    }
  }

  private fireEyeBeam(main: Boss, zone: EnemyUltZone, isFrenzy: boolean) {
    this.enemyUltState = 'beam';
    this.enemyUltDur = isFrenzy ? 0.42 : 0.56;
    this.enemyUltTimer = this.enemyUltDur;
    this.enemyUltCount++;
    this.lastLeapKills = 0;
    this.leapLandHistory.push({ u: zone.u, z: -18, r: zone.halfW });
    this.audio.eyeBeam(isFrenzy);
    this.vfx.shake = Math.max(this.vfx.shake, isFrenzy ? 0.44 : 0.36);

    const endZ = -2.8;
    const eyeX = this.lane.x(main.u, main.z);
    const endX = this.lane.x(zone.u, endZ);
    this.sliceEyeBeam(main, zone, eyeX, endX, endZ, isFrenzy, true);

    // Only punish a completely parked AFK player sitting directly in the thin beam line.
    if (this.idleAimTime >= 4.0 && Math.abs(this.lane.x(this.cannonU, -2) - endX) <= zone.halfW + 0.2) {
      this.onBreach(zone.u, 1, 'emp');
    }
    const cols = isFrenzy ? ['#ff2a2a', '#ffcf2e', '#ffffff'] : ['#5ef2ff', '#ffffff', '#2f9df6'];
    this.burst(zone.u, -3.2, 0.7, 18, cols, 7, 0.24, 0.7);
    this.ringAt(zone.u, -3.2, 2.2, isFrenzy ? '#ff2a2a' : '#5ef2ff', 0.35);
  }

  /**
   * Slices friendly soldiers touching the razor-thin world-space laser line from (eyeX, main.z) to (endX, endZ).
   * Matches the visual cylinder 100% on curved lanes, vaporizes regulars cleanly inside the thin strip,
   * and chips/pushes elites sideways without wiping soldiers outside the thin line.
   */
  private sliceEyeBeam(main: Boss, zone: EnemyUltZone, eyeX: number, endX: number, endZ: number, isFrenzy: boolean, initialPulse: boolean) {
    const f = this.units.friends;
    const spanZ = Math.max(1, endZ - main.z);
    const hitHalfW = zone.halfW + 0.22;
    const cols = isFrenzy ? ['#ff2a2a', '#ffcf2e', '#ffffff'] : ['#5ef2ff', '#ffffff', '#2f9df6'];
    let pops = 0;
    for (let i = 0; i < f.n; i++) {
      if (f.hp[i] <= 0 || f.z[i] < main.z || f.z[i] > endZ + 0.5) continue;
      const frac = MathUtils.clamp((f.z[i] - main.z) / spanZ, 0, 1);
      const beamX = MathUtils.lerp(eyeX, endX, frac);
      const sx = this.lane.x(f.u[i], f.z[i]);
      if (Math.abs(sx - beamX) > hitHalfW) continue;
      const isShield = f.troop[i] === 1;
      const isBomber = f.troop[i] === 2;
      if (isShield) {
        // Shield bricks can soak a beam hit (never one-shot from full) & get shoved sideways out of the line.
        if (initialPulse) {
          if (f.hp[i] > 1) f.hp[i] = Math.max(1, f.hp[i] - 2);
          f.flash[i] = 1;
          f.ku[i] += (sx >= beamX ? 1 : -1) * 10;
        }
      } else if (f.big[i] === 1 && !isBomber) {
        // Super Rapid/Spread bricks take heavy chip damage + sideways knockback on initial pulse.
        if (initialPulse) {
          if (f.hp[i] > 1) f.hp[i] = Math.max(1, f.hp[i] - 2);
          f.flash[i] = 1;
          f.ku[i] += (sx >= beamX ? 1 : -1) * 9;
        }
      } else {
        // Regular soldiers AND all Bombers (including Super Bombers!) inside the thin laser beam are cleanly vaporized!
        f.hp[i] = 0;
        this.lastLeapKills++;
        if (pops < 12) {
          pops++;
          const fy = this.lane.y(f.z[i]);
          const popCols = isBomber ? ['#ff7a14', '#ffcf2e', '#f23a36', ...cols] : cols;
          this.vfx.burst(sx, fy + 0.5, f.z[i], isBomber ? 5 : 3, popCols, isBomber ? 7.5 : 6, 0.22, fy, 0.7);
        }
      }
    }
    if (initialPulse) {
      for (const g of this.giants) {
        if (g.z < main.z || g.z > endZ + 0.5) continue;
        const frac = MathUtils.clamp((g.z - main.z) / spanZ, 0, 1);
        const beamX = MathUtils.lerp(eyeX, endX, frac);
        const gx = this.lane.x(g.u, g.z);
        if (Math.abs(gx - beamX) <= hitHalfW + 0.5 && g.hp > 1) {
          g.hp = Math.max(1, g.hp - 24);
          this.vfx.burst(gx, this.lane.y(g.z) + 1.2, g.z, 8, cols, 6.5, 0.24, this.lane.y(g.z), 0.8);
        }
      }
    }
  }

  private stepUlt(dt: number) {
    if (this.ultTime > 0) {
      this.ultTime = Math.max(0, this.ultTime - dt);
      if (this.ultId === 'rainbowRage') {
        this.units.friendSpeed = 1.55;
        this.units.friendPower = 2;
        if (this.spark >= 3) {
          this.spark -= 3;
          const f = this.units.friends;
          if (f.n) {
            const i = (Math.random() * f.n) | 0;
            this.burst(f.u[i], f.z[i], 0.5, 1, ['#ff6ad5', '#54cdfa', '#ffcf2e'], 3, 0.14, 0.45);
          }
        }
      }
      if (this.ultId === 'toyUfo') this.stepUfo(dt);
      for (const g of this.gates) {
        if (g.life >= Infinity) continue;
        g.life -= dt;
        if (g.life <= 0 && g.state.active) {
          g.state.active = false;
          g.state.w = 0;
          g.model.setGlow(false);
          this.drop(g.model.group);
        }
      }
      if (this.ultTime <= 0) this.endUlt();
    }
    this.hud.setUltMeter(this.ultMeter, this.ultMeter >= 1 && this.ultTime <= 0, this.ultTime > 0);
  }

  private endUlt() {
    this.ultTime = 0;
    this.units.friendSpeed = 1;
    this.units.friendPower = 1;
    if (this.ufo) {
      this.drop(this.ufo.model);
      this.ufo = null;
    }
  }

  private stepUfo(dt: number) {
    const ufo = this.ufo;
    if (!ufo) return;
    const aim = this.densestEnemy();
    ufo.u += MathUtils.clamp(aim.u - ufo.u, -5 * dt, 5 * dt);
    ufo.z += MathUtils.clamp(aim.z - ufo.z, -5 * dt, 5 * dt);
    ufo.next -= dt;
    const { units, lane } = this;
    const beamR = 2.35;
    units.each(units.enemies, ufo.u, ufo.z, beamR, (i, d) => {
      const e = units.enemies;
      // Lift and abduct light bricks; heavy damage on brutes.
      if (e.big[i]) {
        e.hp[i] -= Math.max(1, Math.round(18 * dt));
        e.flash[i] = 1;
        e.vy[i] = Math.max(e.vy[i], 4);
        e.y[i] = Math.min(3.2, e.y[i] + 6 * dt);
      } else {
        e.y[i] += 10 * dt;
        e.vy[i] = 2;
        if (e.y[i] > 2.8 || d < 0.55) {
          e.hp[i] = 0;
          this.fillUlt(0.012);
        }
      }
    });
    for (const b of this.bosses) {
      if (b.hp <= 0 || !b.target.active || Math.hypot(b.u - ufo.u, b.z - ufo.z) > beamR + b.target.r) continue;
      if (ufo.next <= 0) {
        ufo.next = 0.18;
        this.hitBoss(b, 8, ufo.u, ufo.z, 2);
      }
    }
    for (const t of this.towers) {
      if (!t.alive || Math.hypot(t.def.u - ufo.u, t.def.z - ufo.z) > beamR + 1.4) continue;
      this.hitTower(t, Math.round(22 * dt));
    }
    ufo.model.position.set(lane.x(ufo.u, ufo.z), lane.y(ufo.z) + 4.4 + Math.sin(time.value * 5) * 0.2, ufo.z);
    ufo.model.rotation.y += dt * 1.6;
    const beam = ufo.model.getObjectByName('beam');
    if (beam) beam.scale.set(1, 1 + Math.sin(time.value * 9) * 0.08, 1);
    if (this.spark >= 2) {
      this.spark -= 2;
      this.burst(ufo.u, ufo.z, 1.2, 2, ['#7CFC9A', '#ffffff', '#54cdfa'], 4, 0.16, 0.5);
    }
  }

  private stepTowers(dt: number) {
    const { units, lane } = this;
    for (const t of this.towers) {
      if (!t.alive) continue;
      t.hurt *= Math.exp(-dt * 10);
      t.model.scale.setScalar((t.def.scale ?? 1) * (1 + t.hurt * 0.06));
      t.next -= dt;
      if (this.state === 'playing' && t.next <= 0) {
        t.next = t.def.every;
        const n = t.def.reinforce;
        for (let i = 0; i < n; i++) {
          units.spawnEnemy(t.def.u + (Math.random() - 0.5) * 2.4, t.def.z + 1.2 + Math.random() * 1.5, i % 7 === 6, true);
        }
        this.ringAt(t.def.u, t.def.z, 2.6, '#ff7a14', 0.3);
      }
      // Friends chew the outpost like a crate/boss hybrid.
      units.each(units.friends, t.def.u, t.def.z, 1.85 * (t.def.scale ?? 1), (i) => {
        const dmg = Math.max(1, Math.round(units.friends.hp[i] * this.mods.towerDamage));
        if (units.friends.troop[i] === 2) this.troopBoom(units.friends.u[i], units.friends.z[i]);
        units.friends.hp[i] = 0;
        this.hitTower(t, dmg);
      });
      t.bar.sprite.position.set(lane.x(t.def.u, t.def.z), lane.y(t.def.z) + 3.6 * (t.def.scale ?? 1), t.def.z);
      t.model.position.set(lane.x(t.def.u, t.def.z), lane.y(t.def.z), t.def.z);
    }
  }

  private hitTower(t: OutpostTower, damage: number) {
    if (!t.alive || this.state !== 'playing') return;
    t.hp -= damage;
    t.hurt = 1;
    t.bar.set(Math.max(0, t.hp));
    this.audio.knock();
    this.fillUlt(0.008 * damage);
    if (this.spark >= 1) {
      this.spark -= 1;
      this.burst(t.def.u, t.def.z, 1.2, 2, ['#ff7a14', '#5b2a9a', '#ffcf2e'], 5, 0.2, 0.7);
    }
    if (t.hp <= 0) this.destroyTower(t);
  }

  private destroyTower(t: OutpostTower) {
    t.alive = false;
    t.hp = 0;
    const { u, z } = t.def;
    this.burst(u, z, 1.4, 48, ['#5b2a9a', '#ff7a14', '#ffcf2e', '#ffffff'], 10, 0.42, 1.5);
    this.burst(u, z, 2.6, 28, ['#f23a36', '#ffcf2e'], 9, 0.3, 1.3);
    this.ringAt(u, z, 6, '#ff7a14', 0.7);
    this.vfx.flash(this.lane.x(u, z), this.lane.y(z) + 2, z, 5, '#ffdf9a');
    this.vfx.shake = Math.max(this.vfx.shake, 0.55);
    this.audio.tower();
    this.drop(t.model);
    this.drop(t.bar.sprite);
    // Frontline push: stop this tower's spawns (already dead), charge ult, dump reinforcements.
    this.frontline = Math.min(this.frontline || z, z);
    this.fillUlt(0.35);
    const f = this.units.friends;
    let made = 0;
    for (let i = 0; i < 16; i++) {
      if (f.n >= FRIENDLY_CAP - 1) break;
      const a = (i / 16) * Math.PI * 2;
      const j = f.add(u + Math.cos(a) * 0.8, z + 0.6 + (i % 4) * 0.25, i % 3 === 0 ? 3 : 1, i % 3 === 0);
      f.vy[j] = 3 + Math.random() * 3;
      f.kz[j] = -6;
      made++;
    }
    // Brief forward lane boost so the push reads clearly.
    this.switchBoosts.push({ u0: u - 3.2, u1: u + 3.2, z0: z + 3, z1: z - 8, speed: 1.85, rapid: 1.35, life: 6 });
    if (this.level.objective.id === 'tower') this.objectiveDone = true;
    this.hud.showToast('Outpost Captured!', `Frontline pushed · +${made} brick reinforcements`, 2.2);
  }

  get firing() {
    if (this.state !== 'playing') return false;
    // Autopilot briefly releases fire when a red hazard covers the aim.
    if (this.demo && this.pilot.holdFire) return false;
    return this.demo || this.autoFire || this.pointer !== null || this.keys.has('Space');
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
    const mode = MODE_BY_ID[this.mode];
    const wasFull = this.charge >= 1;
    this.charge = Math.min(1, this.charge + (dt / CHARGE_TIME) * this.mods.charge * (1 + 0.25 * (this.barrels - 1)) * (drum ? 1.35 : 1));
    if (this.charge >= 1 && !wasFull) this.audio.charged();
    // Passive ult drip while the cannon is chewing — combat events still do the heavy lift.
    this.fillUlt((dt / ULT_CHARGE_TIME) * 0.35);
    // Twin/triple barrels add parallel streams only — they must not also multiply trigger rate
    // (that old combo turned the cannon into a firehose and made AFK hold-fire win).
    let rate = mode.rate * Math.min(1.45, this.mods.fireRate) * (drum ? DRUM_FIRE : 1);
    for (const b of this.level.boosts) if (b.rapid && this.cannonU > b.u0 && this.cannonU < b.u1) rate *= b.rapid;
    for (const b of this.switchBoosts) if (b.rapid && this.cannonU > b.u0 && this.cannonU < b.u1) rate *= b.rapid;
    rate = Math.min(rate, FIRE_RATE_CAP[this.mode]);
    while (this.cooldown <= 0) {
      this.cooldown += 1 / rate;
      this.fireVolley(mode);
      this.cannon.kick();
      this.audio.fire(this.mode);
    }
  }

  private fireVolley(mode: (typeof MODES)[number]) {
    const spread = mode.spread * this.mods.spreadWidth;
    const count = mode.count;
    const hp = mode.hp + this.mods.tough + (mode.troop === 1 ? this.mods.shieldHp : 0);
    const pierce = mode.pierce;
    for (let n = 0; n < this.barrels; n++) {
      const base = this.cannonU + (this.barrels === 1 ? 0 : (n - (this.barrels - 1) / 2) * (this.barrels === 2 ? 1.14 : 0.8));
      for (let k = 0; k < count; k++) {
        const t = count === 1 ? 0 : k / (count - 1) - 0.5;
        const u = base + t * spread * 2;
        const vu = t * mode.fan;
        this.units.fire(u, { hp, troop: mode.troop, pierce, vu });
      }
    }
    if (this.mods.split > 0 && Math.random() < this.mods.split) {
      this.units.fire(this.cannonU + (Math.random() - 0.5) * 1.2, { hp: Math.max(1, hp - 1), troop: mode.troop, pierce: Math.max(0, pierce - 1) });
    }
    this.shot++;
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
    const hp = Math.round((kind === 'champion' ? 90 : 140) * this.mods.champion);
    this.giants.push({ kind, u, z, y, vy: kind === 'champion' ? 7 : 0, hp, model });
  }

  private sendWaves(dt: number) {
    const { waves, loop } = this.level;
    while (this.clock >= this.nextWaveAt) {
      const i = this.nextWave;
      this.nextWave++;
      this.currentWave = i + 1;
      this.spawnWaveIndex(i);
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
      const totalFlankers = e.wave.flankers ?? 0;
      if (totalFlankers > 0) {
        const dueFlank = Math.min(totalFlankers, Math.ceil((e.age / e.wave.over) * totalFlankers));
        for (; e.flankersSent < dueFlank; e.flankersSent++) {
          const half = this.lane.halfAt(SPAWN_Z) - 0.85;
          const side = e.flankersSent % 2 === 0 ? -1 : 1;
          this.units.spawnEnemy(side * half, SPAWN_Z - Math.random() * 0.8, false, false, true);
        }
      }
      const totalVanguards = e.wave.vanguards ?? 0;
      if (totalVanguards > 0) {
        const dueVan = Math.min(totalVanguards, Math.ceil((e.age / e.wave.over) * totalVanguards));
        for (; e.vanguardsSent < dueVan; e.vanguardsSent++) {
          const half = this.lane.halfAt(SPAWN_Z) - 1.5;
          this.units.spawnSpecialEnemy((Math.random() * 2 - 1) * half, SPAWN_Z - Math.random() * 0.8, 'vanguard');
        }
      }
      const totalDisruptors = e.wave.disruptors ?? 0;
      if (totalDisruptors > 0) {
        const dueDis = Math.min(totalDisruptors, Math.ceil((e.age / e.wave.over) * totalDisruptors));
        for (; e.disruptorsSent < dueDis; e.disruptorsSent++) {
          const half = this.lane.halfAt(SPAWN_Z) - 1.2;
          this.units.spawnSpecialEnemy((Math.random() * 2 - 1) * half, SPAWN_Z - Math.random() * 0.8, 'disruptor');
        }
      }
    }
    this.emitters = this.emitters.filter(
      (e) =>
        e.sent < e.wave.n
        || e.flankersSent < (e.wave.flankers ?? 0)
        || e.vanguardsSent < (e.wave.vanguards ?? 0)
        || e.disruptorsSent < (e.wave.disruptors ?? 0),
    );
  }

  private spawnWaveIndex(i: number) {
    const { waves } = this.level;
    if (i < waves.length) this.emitters.push({ wave: waves[i], index: i + 1, age: 0, sent: 0, flankersSent: 0, vanguardsSent: 0, disruptorsSent: 0 });
    else {
      const w = waves[waves.length - 2 + (i % 2)];
      const grow = 1.15 ** (i - waves.length + 1);
      this.emitters.push({
        wave: {
          ...w,
          n: Math.round(w.n * grow),
          brutes: Math.round((w.brutes ?? 0) * grow),
          flankers: w.flankers ? Math.round(w.flankers * grow) : undefined,
          vanguards: w.vanguards ? Math.round(w.vanguards * grow) : undefined,
          disruptors: w.disruptors ? Math.round(w.disruptors * grow) : undefined,
        },
        index: i + 1,
        age: 0,
        sent: 0,
        flankersSent: 0,
        vanguardsSent: 0,
        disruptorsSent: 0,
      });
    }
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
    if (!gate?.state.active) return;
    gate.model.hit();
    gate.hits++;
    if (gate.state.op === 'sub' || gate.state.op === 'div') {
      this.audio.hazard();
      this.burst(u, z, 0.9, 10, ['#f0141e', '#ffcf2e', '#1a1a1a'], 6, 0.22, 0.8);
      this.ringAt(u, z, 2.2, '#f0141e', 0.28);
      // Small ult drip for surviving the hazard lane.
      this.fillUlt(0.01);
      return;
    }
    const up = gate.def.upgrade;
    if (up && gate.state.value < up.max && gate.hits % up.every === 0) {
      gate.model.setValue(++gate.state.value);
      this.burst(gate.state.u, z, 2, 14, ['#ffd42e', '#2f7df6', '#ffffff'], 6, 0.24);
      this.audio.reward();
    }
    this.audio.gate(made + 1);
    this.fillUlt(0.018 + Math.min(0.04, made * 0.004));
    if (this.spark >= 1) {
      this.spark -= 1;
      this.burst(u, z, 0.8, 1, ['#ffffff', '#ffd968', '#22b4f2'], 4, 0.14, 0.6);
    }
  }

  private onClash(u: number, z: number, big: boolean) {
    this.audio.clash();
    this.fillUlt(big ? 0.035 : 0.012);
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
    this.fillUlt(0.1);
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
      if (this.level.objective.id === 'jet') this.objectiveDone = true;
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

  private onBreach(u: number, size: number, source: 'swarm' | 'flanker' | 'boulder' | 'emp' | 'artillery' = 'swarm') {
    if (this.state !== 'playing') return;
    if (source === 'boulder') this.failReason = 'Boss boulder smashed your barricade.';
    else if (source === 'artillery') this.failReason = 'Enemy artillery barrage destroyed your barricade.';
    else if (source === 'emp') this.failReason = 'Boss ultimate surge breached your barricade.';
    else if (source === 'flanker') this.failReason = `Wave ${this.currentWave} flank runner breached your barricade.`;
    else if (size > 1) this.failReason = `Wave ${this.currentWave} heavy brute smashed your barricade.`;
    else this.failReason = `Wave ${this.currentWave} swarm breached your barricade.`;
    for (let k = 0; k < (size > 1 ? 2 : 1) && this.lives > 0; k++) {
      // The nearest barricade brick takes the hit.
      const x = this.lane.x(u, -1.5);
      const near = this.barricade.filter((b) => b.visible).sort((a, b) => Math.abs(a.position.x - x) - Math.abs(b.position.x - x))[0];
      if (!near) break;
      near.visible = false;
      this.lives--;
      this.vfx.burst(near.position.x, near.position.y + 0.3, near.position.z, 14, ['#f23a36', '#ffffff', ...MONSTER_BITS], 6, 0.28, near.position.y);
    }
    this.vfx.shake = Math.max(this.vfx.shake, 0.42);
    this.audio.breach();
    if (this.lives <= 0) this.lose();
  }

  // -------------------------------------------------------------- bosses, allies, airstrike

  /** Melt cost: shield hits cost less open-budget so bombers can still chip. */
  private bossHitCost(b: Boss, damage: number, troop: number, u: number) {
    if (b.shield <= 0) return damage;
    const core = Math.abs(u - b.u) < 0.85 * b.def.scale;
    if (core || troop === 2) return Math.max(1, Math.ceil(damage * 0.55));
    return Math.max(1, Math.ceil(damage * 0.35));
  }

  private hitBoss(b: Boss, damage: number, u: number, z: number, troop = 0) {
    if (b.hp <= 0 || this.state !== 'playing') return;
    // Level 9 Crimson Frenzy overdrive is completely INVINCIBLE — attacks bounce off until it burns out into Grey Decay!
    if (b.frenzyState === 'frenzy') {
      b.hurt = 0.4;
      this.audio.knock();
      if (this.spark >= 1) {
        this.spark -= 1;
        this.burst(u, z, 1.4, 3, ['#ff1f1f', '#ffcf2e', '#ffffff'], 6, 0.2, 0.7);
      }
      return;
    }
    let dmg = damage;
    if (b.shield > 0) {
      if (b.shieldGrace > 0) {
        b.hurt = 0.35;
        this.burst(u, z, 1.1, 2, ['#54cdfa', '#ffffff'], 4, 0.16, 0.5);
        return;
      }
      const core = Math.abs(u - b.u) < 0.85 * b.def.scale;
      const mul = (core ? 2.2 : 1) * (troop === 2 ? 1.5 : 1) * this.mods.pierceBoss;
      const against = dmg * mul;
      if (!core && troop !== 2) {
        b.shield = Math.max(0, b.shield - against);
        b.hurt = 0.6;
        this.audio.knock();
        this.burst(u, z, 1.2, 3, ['#54cdfa', '#ffffff', '#ff6ad5'], 5, 0.2, 0.7);
        if (b.def.main) this.hud.setPhase(b.phase, b.shield > 0, b.stagger);
        if (b.shield > 0) return;
        this.onShieldBroken(b);
      } else {
        b.shield = Math.max(0, b.shield - against * 0.65);
        dmg = Math.max(1, Math.round(dmg * (core ? 1.35 : 1.1)));
        if (b.shield <= 0) this.onShieldBroken(b);
      }
    }
    // L8 Captain Squid & L9 Diamond Cyclops stagger damage cap: at most 14% max HP per part-break stagger.
    let staggerCapped = false;
    if ((b.def.kind === 'squid' || b.def.kind === 'cyclops') && b.stagger > 0 && b.frenzyState === 'none') {
      const cap = Math.round(b.def.hp * 0.14);
      const room = Math.max(0, cap - b.staggerDmgTaken);
      dmg = Math.min(dmg, room);
      b.staggerDmgTaken += dmg;
      if (b.staggerDmgTaken >= cap) staggerCapped = true;
    }
    if (dmg > 0) {
      b.hp -= dmg;
      b.hurt = 1;
      // Accelerated Enemy ULT charge on L5-L9 when player dumps dense high-rate damage into the main boss.
      if (b.def.main && this.levelIndex >= 4 && this.enemyUltState === 'idle' && b.stagger <= 0 && b.frenzyState !== 'decay') {
        this.enemyUltMeter = Math.min(1, this.enemyUltMeter + dmg / (b.def.hp * 2.2));
      }
      this.audio.bossHit();
      if (this.spark >= 1) {
        this.spark -= 1;
        const hitCols = b.frenzyState === 'decay' ? ['#8d95a3', '#cfd5de'] : [...b.model.colors, ...SOLDIER_BITS];
        this.burst(u, z, 0.8, 2, hitCols, 5, 0.22, 0.8);
      }
      const hpMax = b.frenzyState === 'none' ? b.def.hp : b.frenzyMaxHp;
      b.bar.set(Math.max(0, b.hp));
      if (b.def.main) {
        this.hud.setBoss(b.hp, hpMax);
        this.hud.setPhase(b.phase, b.shield > 0, b.stagger, b.frenzyState === 'none' ? 'normal' : b.frenzyState);
      }
    }
    if (staggerCapped && b.hp > 0) {
      // End stagger immediately, blast front crowd back, and accelerate counterattack!
      b.stagger = 0;
      b.roarIn = Math.min(b.roarIn, 0.45);
      this.enemyUltMeter = Math.min(1, this.enemyUltMeter + 0.35);
      this.units.each(this.units.friends, b.u, b.z, 8.5, (k, d) => {
        this.units.knock(this.units.friends, k, b.u, b.z, 18 * (1 - d / 8.5) + 6);
      });
      this.ringAt(b.u, b.z, 8.5, '#ff3b30', 0.65);
      this.burst(b.u, b.z, 2.2, 32, ['#ff5f9e', '#ffcf2e', '#ffffff'], 9.5, 0.34, 1.1);
      this.vfx.shake = Math.max(this.vfx.shake, 0.65);
      this.audio.roar();
      if (b.def.main) {
        this.hud.setPhase(b.phase, b.shield > 0, 0);
        this.hud.showToast('SQUID RECOVERS!', 'Stagger cap hit — repelling shockwave!', 1.8);
      }
    }
    if (b.def.main && b.phase === 1 && b.hp > 0 && b.frenzyState === 'none' && b.hp <= b.def.hp * 0.5) this.enterPhase2(b);
    // Detach recognizable brick parts at 2/3 HP and 1/3 HP (during base HP phase).
    const ratio = b.hp / b.def.hp;
    if (b.hp > 0 && b.frenzyState === 'none' && b.detached === 0 && ratio <= 2 / 3) this.detachBossPart(b, 0);
    if (b.hp > 0 && b.frenzyState === 'none' && b.detached === 1 && ratio <= 1 / 3) this.detachBossPart(b, 1);
    const stage = Math.floor((1 - ratio) * 3);
    if (stage > b.stage && b.hp > 0 && b.frenzyState === 'none') {
      b.stage = stage;
      if (b.roar < 0 && b.stagger <= 0) b.roarIn = 0;
    }
    if (b.hp <= 0) {
      // Level 9 Diamond Cyclops self-revives once into blazing Crimson Frenzy before burning out into Grey Decay!
      if (b.def.main && b.def.kind === 'cyclops' && b.frenzyState === 'none') {
        this.enterCrimsonFrenzy(b);
      } else {
        this.killBoss(b);
      }
    }
  }

  /** Level 9 Diamond Cyclops self-revives on first depletion into a brief, INVINCIBLE high-burn Crimson Frenzy overdrive. */
  private enterCrimsonFrenzy(b: Boss) {
    b.frenzyState = 'frenzy';
    b.frenzyTime = 5.0;
    b.frenzyMaxHp = Math.round(b.def.hp * 0.24);
    b.hp = b.frenzyMaxHp;
    b.phase = 2;
    b.shield = 0;
    b.stagger = 0;
    b.roar = -1;
    b.attack = null;
    b.attackZone = null;
    b.telegraph.hide();
    // Kick off rapid crimson Eye Beams right away!
    this.enemyUltState = 'idle';
    this.enemyUltKind = null;
    this.enemyUltZone = null;
    this.enemyUltVisual?.hide();
    this.enemyUltMeter = 0.85;
    this.hitstop(65, 0.72);
    this.audio.frenzyRevive();
    this.ringAt(b.u, b.z, 9.5 * b.def.scale, '#ff1f1f', 0.85);
    this.burst(b.u, b.z, 2.4, 42, ['#ff1f1f', '#ff6a3c', '#ffcf2e', '#ffffff'], 10.5, 0.42, 1.3);
    this.vfx.flash(this.lane.x(b.u, b.z), this.lane.y(b.z) + 3.2, b.z, 6.5, '#ff4d4d');
    this.units.each(this.units.friends, b.u, b.z, 7.5, (k, d) => {
      this.units.knock(this.units.friends, k, b.u, b.z, 14 * (1 - d / 7.5) + 4);
    });
    b.bar.set(b.hp);
    this.hud.setBoss(b.hp, b.frenzyMaxHp);
    this.hud.setPhase(3, false, 0, 'frenzy');
    this.hud.setEnemyUlt(true, 0.85, 'warning', 'FRENZY BEAM!');
    this.hud.showToast('CRIMSON FRENZY! (INVINCIBLE)', 'Invincible red overdrive — dodge rapid eye beams!', 2.2);
  }

  /** After burning out its short Crimson Frenzy, Diamond Cyclops turns ash-grey and crumbles rapidly in Decay Mode. */
  private enterDecayMode(b: Boss) {
    b.frenzyState = 'decay';
    b.frenzyTime = 0;
    b.roar = -1;
    b.attack = null;
    b.attackZone = null;
    b.telegraph.hide();
    this.enemyUltState = 'idle';
    this.enemyUltKind = null;
    this.enemyUltZone = null;
    this.enemyUltMeter = 0;
    this.enemyUltVisual?.hide();
    this.audio.partBreak();
    this.ringAt(b.u, b.z, 7.0 * b.def.scale, '#9aa3b2', 0.7);
    this.burst(b.u, b.z, 2.2, 34, ['#7e8694', '#a8b0bd', '#555c68'], 8, 0.36, 1.2);
    this.hud.setPhase(3, false, 0, 'decay');
    this.hud.setEnemyUlt(true, 0, 'charging', 'POWER DEPLETED');
    this.hud.showToast('DECAY MODE!', 'Overdrive burned out — Boss turns grey & crumbles!', 2.2);
  }

  private onShieldBroken(b: Boss) {
    this.ringAt(b.u, b.z, 5.2 * b.def.scale, '#54cdfa', 0.5);
    this.burst(b.u, b.z, 2.2, 34, ['#54cdfa', '#ffffff', '#ff6ad5'], 9, 0.34, 1.2);
    this.hitstop(60, 0.58);
    this.audio.shieldBreak();
    this.hud.showToast('Shield Cracked!', 'Weak core exposed', 1.6);
  }

  /** Physically pops a recognizable brick assembly (claws, wings, tentacles, armor) off the boss. */
  private detachBossPart(b: Boss, slot: 0 | 1) {
    b.detached = slot + 1;
    const item = b.model.detachables[slot];
    if (item && item.node.parent) {
      b.model.group.updateMatrixWorld(true);
      item.node.getWorldPosition(this.tmpPos);
      item.node.getWorldQuaternion(this.tmpQuat);
      item.node.getWorldScale(this.tmpScale);
      item.node.removeFromParent();
      item.node.position.copy(this.tmpPos);
      item.node.quaternion.copy(this.tmpQuat);
      item.node.scale.copy(this.tmpScale);
      this.root.add(item.node);
      const side = slot === 0 ? -1 : 1;
      const floor = this.lane.y(b.z);
      this.fallingParts.push({
        mesh: item.node,
        x: this.tmpPos.x,
        y: this.tmpPos.y,
        z: this.tmpPos.z,
        vx: side * (5.2 + Math.random() * 2.2),
        vy: 8.5 + Math.random() * 2,
        vz: 4.5 + Math.random() * 2.5,
        rx: (Math.random() - 0.5) * 9,
        ry: side * 7,
        rz: -side * 8,
        floor,
        colors: b.model.colors,
        delay: 0,
      });
      this.vfx.burst(this.tmpPos.x, this.tmpPos.y, this.tmpPos.z, 22, [...b.model.colors, '#ffcf2e'], 7.5, 0.34, floor, 1.1);
      this.vfx.flash(this.tmpPos.x, this.tmpPos.y, this.tmpPos.z, 3.2 * b.def.scale, '#ffe08a');
    }
    if (b.def.main) {
      this.hitstop(65, 0.65);
      this.audio.partBreak();
      // Skillet Crab (L6), Captain Squid (L8), and Diamond Cyclops (L9) stagger for 3s when parts snap off.
      if (b.def.kind === 'crab' || b.def.kind === 'squid' || b.def.kind === 'cyclops') this.staggerBoss(b, `${item?.name ?? 'Part'} snapped off!`);
      else this.hud.showToast(`${item?.name ?? 'Part'} Broken!`, 'Boss armor shattered', 1.7);
    } else {
      this.audio.partBreak();
    }
  }

  /** Puts a boss into a 3-second staggered state with the melt damage cap temporarily lifted. */
  private staggerBoss(b: Boss, reason: string) {
    b.stagger = 3.0;
    b.staggerCool = 6.0;
    b.staggerDmgTaken = 0;
    b.roar = -1;
    b.attack = null;
    b.attackZone = null;
    b.telegraph.hide();
    if (this.level.objective.id === 'stagger') this.objectiveDone = true;
    this.ringAt(b.u, b.z, 7.5 * b.def.scale, '#ffd42e', 0.7);
    this.burst(b.u, b.z, 2.4, 24, ['#ffd42e', '#ffffff', '#54cdfa'], 8, 0.28, 1.1);
    if (b.def.main) {
      this.hud.setPhase(b.phase, false, b.stagger);
      this.hud.showToast('STAGGERED! 3s BURST!', `${reason} · Armor broken`, 2.2);
    }
  }

  private enterPhase2(b: Boss) {
    b.phase = 2;
    b.stagger = 0;
    b.shieldMax = Math.round(b.def.hp * 0.12);
    b.shield = b.shieldMax;
    b.shieldGrace = 0.9;
    b.roarIn = Math.min(b.roarIn, 1.2);
    this.audio.roar();
    this.vfx.shake = Math.max(this.vfx.shake, 0.55);
    this.ringAt(b.u, b.z, 8 * b.def.scale, '#ff6a4a', 0.7);
    this.burst(b.u, b.z, 2, 28, [...b.model.colors, '#ff6ad5', '#54cdfa'], 8, 0.4, 1.4);
    for (let k = 0; k < 18; k++) this.units.spawnEnemy(b.u + (Math.random() - 0.5) * 5 * b.def.scale, b.z + 2, k % 6 === 5, true);
    if (b.def.main) {
      this.hud.setPhase(2, true, b.stagger);
      this.hud.showToast('Phase 2!', 'Shield up — aim center for the glowing core', 2.2);
    }
  }

  /** Computes the single canonical attack zone shared by BOTH telegraph visuals and hit checks. */
  private makeAttackZone(b: Boss, attack: BossAttack): AttackZone {
    if (attack === 'slam') {
      const z = b.z + 2.2 * b.def.scale;
      const r = 3.2 + 2.2 * b.def.scale;
      return { kind: 'slam', u: b.u, z, r, halfW: r, halfD: r, windup: 0.65 };
    }
    if (attack === 'shock') {
      const z = b.z + 4.5;
      const halfW = Math.max(4.5, this.lane.halfAt(z) - 0.3);
      const halfD = 2.8 + 0.8 * b.def.scale;
      return { kind: 'shock', u: 0, z, r: halfW, halfW, halfD, windup: 0.7 };
    }
    // Boulder: 1.0s bullseye reticle; targets forward army for moving players, or locks onto a parked cannon/barricade.
    const r = 1.75 + 0.55 * b.def.scale;
    const f = this.units.friends;
    let sumU = 0;
    let sumZ = 0;
    let forwardCount = 0;
    for (let i = 0; i < f.n; i++) {
      if (f.hp[i] <= 0 || f.z[i] > -8) continue;
      sumU += f.u[i];
      sumZ += f.z[i];
      forwardCount++;
    }
    let z: number;
    let u: number;
    const parkedAfk = this.levelIndex > 0 && this.idleAimTime >= 9.0;
    if (!parkedAfk && forwardCount >= 3) {
      u = sumU / forwardCount + (Math.random() - 0.5) * 1.4;
      z = MathUtils.clamp(sumZ / forwardCount, b.z + 7, -10.5);
    } else {
      u = this.cannonU;
      z = -2.6;
    }
    const half = this.lane.halfAt(z) - 1;
    u = MathUtils.clamp(u, -half, half);
    return { kind: 'boulder', u, z, r, halfW: r, halfD: r, windup: 1.0 };
  }

  private stepBoss(b: Boss, i: number, dt: number) {
    b.hurt *= Math.exp(-dt * 12);
    if (b.shieldGrace > 0) b.shieldGrace = Math.max(0, b.shieldGrace - dt);
    if (b.staggerCool > 0) b.staggerCool = Math.max(0, b.staggerCool - dt);
    const recoveringBoost = b === this.leapBoss && this.enemyUltState === 'recovering' ? 1.8 : b.frenzyState === 'decay' ? 2.6 : 1;
    const melt = b.def.melt * (b.phase === 2 ? 1.08 : 1) * recoveringBoost;
    b.open = Math.min(Math.max(3, melt * 0.35), b.open + melt * dt);
    if (b.dying) {
      this.stepBossCollapse(b, dt);
      return;
    }
    if (b.hp <= 0) return;
    // Level 9 Diamond Cyclops INVINCIBLE Crimson Frenzy self-burn -> Grey Decay burnout lifecycle.
    if (this.state === 'playing' && b.frenzyState === 'frenzy') {
      b.frenzyTime -= dt;
      // Invincible overdrive burns its own energy rapidly (~11% bar/sec) with crimson sparks until it burns out.
      const floorHp = Math.round(b.frenzyMaxHp * 0.42);
      b.hp = Math.max(floorHp, b.hp - b.frenzyMaxHp * 0.115 * dt);
      b.bar.set(b.hp);
      if (b.def.main) this.hud.setBoss(b.hp, b.frenzyMaxHp);
      if (this.spark >= 2) {
        this.spark -= 2;
        this.burst(b.u + (Math.random() - 0.5) * 3, b.z, 2.2, 2, ['#ff2222', '#ffcf2e'], 5, 0.2, 0.7);
      }
      if (b.frenzyTime <= 0) {
        this.enterDecayMode(b);
      }
    } else if (this.state === 'playing' && b.frenzyState === 'decay') {
      // Exhausted ash-grey Boss stops attacking and steadily crumbles down while taking boosted counterattack damage.
      b.hp = Math.max(0, b.hp - b.frenzyMaxHp * 0.11 * dt);
      b.bar.set(b.hp);
      if (b.def.main) this.hud.setBoss(b.hp, b.frenzyMaxHp);
      if (this.spark >= 2) {
        this.spark -= 2;
        this.burst(b.u + (Math.random() - 0.5) * 2.6, b.z, 1.8, 2, ['#808894', '#b4bac4', '#555c68'], 4, 0.22, 0.7);
      }
      b.telegraph.hide();
      b.target.z = b.z;
      b.target.u = b.u;
      if (b.hp <= 0) this.killBoss(b);
      return;
    }
    if (b === this.leapBoss && this.enemyUltState !== 'idle') {
      if (b.stagger > 0) {
        b.stagger = Math.max(0, b.stagger - dt);
        if (b.def.main) this.hud.setPhase(b.phase, b.shield > 0, b.stagger);
      }
      b.telegraph.hide();
      b.target.z = b.z;
      b.target.u = b.u;
      return;
    }
    if (b.stagger > 0) {
      b.stagger = Math.max(0, b.stagger - dt);
      b.telegraph.hide();
      if (b.def.main) this.hud.setPhase(b.phase, b.shield > 0, b.stagger);
      b.target.z = b.z;
      b.target.u = b.u;
      return;
    }
    if (this.state === 'playing') {
      if (b.def.advance) {
        b.z += b.def.advance * (b.phase === 2 ? 1.15 : 1) * dt;
        if (b.z > CANNON_Z - 2) {
          this.failReason = `Level ${this.levelIndex + 1} ${b.def.name} reached your cannon.`;
          this.lose();
        }
      }
      const { sway } = b.def;
      // Steps start from the middle, so the boss is where the camera first shows it.
      if (sway) b.u = b.def.u + Math.sin((this.clock / sway.period) * Math.PI * 2) * sway.amp;
      if (b.frenzyState === 'frenzy') {
        b.telegraph.hide();
        b.target.z = b.z;
        b.target.u = b.u;
        return;
      }
      b.roarIn -= dt;
      if (b.roarIn <= 0) {
        b.roarIn = b.def.roarEvery * (b.phase === 2 ? 0.72 : 1);
        b.roar = 0;
        b.boomed = false;
        const cycle = b.def.attacks;
        if (cycle) b.attack = cycle[b.roars++ % cycle.length];
        else b.attack = b.phase === 2 ? (['boulder', 'shock', 'slam'] as BossAttack[])[i % 3] : (['slam', 'boulder', 'shock'] as BossAttack[])[(i + b.stage) % 3];
        b.attackZone = this.makeAttackZone(b, b.attack);
        b.attackU = b.attackZone.u;
        this.audio.telegraph(b.attack);
      }
    }
    b.target.z = b.z;
    b.target.u = b.u;
    if (b.roar < 0 || !b.attackZone) {
      b.telegraph.hide();
      return;
    }
    b.roar += dt;
    const zone = b.attackZone;
    // Keep slam centered on a swaying boss so telegraph and impact stay 100% locked together.
    if (zone.kind === 'slam') {
      zone.u = b.u;
      zone.z = b.z + 2.2 * b.def.scale;
      b.attackU = zone.u;
    }
    const wind = Math.min(1, b.roar / zone.windup);
    if (!b.boomed) {
      b.telegraph.setZone(zone.kind, this.lane.x(zone.u, zone.z), this.lane.y(zone.z) + 0.14, zone.z, zone.r, zone.halfW, zone.halfD, wind, time.value);
    }
    if (!b.boomed && b.roar >= zone.windup && this.state === 'playing') {
      b.boomed = true;
      this.roarBlast(b, i);
    }
    if (b.roar > zone.windup + 0.55) {
      b.roar = -1;
      b.attack = null;
      b.attackZone = null;
      b.telegraph.hide();
    }
  }

  /** Executes impact using the exact same `attackZone` drawn by the telegraph. */
  private roarBlast(b: Boss, _i: number) {
    const { units } = this;
    const zone = b.attackZone ?? this.makeAttackZone(b, b.attack ?? 'slam');
    const attack = zone.kind;
    let soakedShields = 0;

    const applyHit = (k: number, d: number, normR: number) => {
      const soak = units.friends.troop[k] === 1;
      units.knock(units.friends, k, zone.u, zone.z, (soak ? 6 : 17) * Math.max(0, 1 - d / normR) + (soak ? 2 : 5));
      if (soak) {
        soakedShields++;
        units.friends.hp[k] = Math.max(0, units.friends.hp[k] - 1);
        units.friends.flash[k] = 1;
      } else if (attack === 'boulder') {
        // 100% deterministic hit inside the boulder target reticle.
        units.friends.hp[k] = 0;
      } else if (Math.random() < (attack === 'shock' ? 0.5 : 0.38)) {
        units.friends.hp[k] = 0;
      }
    };

    if (attack === 'shock') {
      const f = units.friends;
      for (let k = 0; k < f.n; k++) {
        if (f.hp[k] <= 0) continue;
        const du = Math.abs(f.u[k] - zone.u);
        const dz = Math.abs(f.z[k] - zone.z);
        if (du <= zone.halfW && dz <= zone.halfD) applyHit(k, dz, zone.halfD + 0.1);
      }
    } else {
      units.each(units.friends, zone.u, zone.z, zone.r, (k, d) => applyHit(k, d, zone.r));
    }

    // Boulder: 100% deterministic barricade smash whenever the bullseye circle reaches the barricade line (z = -2).
    if (attack === 'boulder' && this.state === 'playing' && Math.abs(-2 - zone.z) <= zone.r) {
      this.onBreach(zone.u, 2, 'boulder');
    }

    // Blocking a main boss's Slam with Shield bricks staggers the boss for 3 seconds!
    if (attack === 'slam' && soakedShields >= 1 && b.def.main && b.stagger <= 0 && b.staggerCool <= 0) {
      this.staggerBoss(b, 'Shield blocked the Slam!');
    }

    const grown = MathUtils.clamp(this.clock / MINION_FULL_AT, MINION_START, 1);
    const minions = Math.round(b.def.minions * grown * (b.phase === 2 ? 1.25 : 1));
    for (let k = 0; k < minions; k++) units.spawnEnemy(b.u + (Math.random() - 0.5) * 4 * b.def.scale, b.z + 1.5 * b.def.scale, k % 25 === 24, true);
    this.ringAt(zone.u, zone.z, attack === 'shock' ? zone.halfW * 1.15 : zone.r * 1.1, attack === 'shock' ? '#ff6a4a' : '#ffb03a', 0.55);
    this.burst(zone.u, zone.z, 1, 18, SOLDIER_BITS, 7, 0.22);
    this.vfx.flash(this.lane.x(zone.u, zone.z), this.lane.y(zone.z) + 1.2, zone.z, Math.min(6, zone.r * 0.6), '#ffb347');
    this.vfx.shake = Math.max(this.vfx.shake, 0.45 * b.def.scale);
    b.telegraph.hide();
  }

  private troopBoom(u: number, z: number) {
    const { blast, blastDamage } = MODE_BY_ID.bomber;
    // No boss damage here: the brick's own hit already counted, and the blast would slip past the boss's melt limit.
    this.blast(u, z, blast * this.mods.bomberBlast, 0, blastDamage);
  }

  /** Boss cracks open first, then collapses top-to-bottom into large falling brick chunks. */
  private killBoss(b: Boss) {
    b.hp = 0;
    b.target.active = false;
    b.shield = 0;
    b.stagger = 0;
    b.dying = true;
    b.collapseAt = 0;
    b.collapsed = false;
    b.telegraph.hide();
    b.shell.set(false, 0);
    if (b === this.leapBoss || b.def.main) {
      this.leapBoss = null;
      this.leapHeight = 0;
      this.enemyUltState = 'idle';
      this.enemyUltKind = null;
      this.enemyUltZone = null;
      this.enemyUltVisual?.hide();
    }
    const { scale } = b.def;
    const { u } = b;
    const y = this.lane.y(b.z);
    const x = this.lane.x(u, b.z);
    // Initial crack burst — dramatic brick spray while the structure begins splitting apart.
    const layers = b.def.main ? 6 : 3;
    for (let k = 0; k < layers; k++) this.vfx.burst(x, y + ((k + 0.5) / layers) * 5.5 * scale, b.z, b.def.main ? 44 : 18, b.model.colors, 7.5 + k * 0.7, 0.58 * scale ** 0.5, y, b.def.main ? 3 : 1.6);
    this.vfx.flash(x, y + 3 * scale, b.z, 6 * scale, '#ffdf9a');
    this.ringAt(u, b.z, 11 * scale, '#ffd968', 0.9);
    this.vfx.shake = b.def.main ? 1 : 0.5;
    this.audio.shatter(b.def.main ? 2 : 1.2);
    this.drop(b.bar.sprite);
    this.drop(b.telegraph.group);
    this.drop(b.shell.group);
    if (this.bosses.every((o) => !o.def.main || o.hp <= 0)) this.win();
  }

  private stepBossCollapse(b: Boss, dt: number) {
    if (b.collapsed) return;
    b.collapseAt += dt;
    const floor = this.lane.y(b.z);
    // Brief crack-apart jitter before layers break loose top-to-bottom.
    if (b.collapseAt < 0.14) {
      b.model.group.position.x = this.lane.x(b.u, b.z) + (Math.random() - 0.5) * 0.35;
      b.model.group.scale.setScalar(b.def.scale * (1.06 + b.collapseAt * 0.8));
      return;
    }
    b.collapsed = true;
    b.model.group.updateMatrixWorld(true);
    b.model.layers.forEach((layer, idx) => {
      if (!layer.parent) return;
      layer.getWorldPosition(this.tmpPos);
      layer.getWorldQuaternion(this.tmpQuat);
      layer.getWorldScale(this.tmpScale);
      layer.removeFromParent();
      layer.position.copy(this.tmpPos);
      layer.quaternion.copy(this.tmpQuat);
      layer.scale.copy(this.tmpScale);
      this.root.add(layer);
      const side = idx % 2 === 0 ? -1 : 1;
      this.fallingParts.push({
        mesh: layer,
        x: this.tmpPos.x,
        y: this.tmpPos.y,
        z: this.tmpPos.z,
        vx: side * (2.2 + idx * 0.7),
        vy: Math.max(1.5, 5.2 - idx * 0.9),
        vz: 1.5 + Math.random() * 2.5,
        rx: (Math.random() - 0.5) * 7,
        ry: side * (3 + Math.random() * 4),
        rz: -side * (3 + Math.random() * 4),
        floor,
        colors: b.model.colors,
        delay: idx * 0.09,
      });
    });
    this.drop(b.model.group);
  }

  private stepFallingParts(dt: number) {
    if (!this.fallingParts.length) return;
    const alive: FallingPart[] = [];
    for (const p of this.fallingParts) {
      if (p.delay > 0) {
        p.delay -= dt;
        alive.push(p);
        continue;
      }
      p.vy -= 26 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      p.mesh.rotation.z += p.rz * dt;
      if (p.y <= p.floor + 0.35) {
        this.vfx.burst(p.x, p.floor + 0.5, p.z, 28, p.colors, 8.5, 0.42, p.floor, 1.5);
        this.vfx.ring(p.x, p.floor + 0.15, p.z, 3.6, 0.4, '#ffd968');
        this.vfx.shake = Math.max(this.vfx.shake, 0.28);
        this.audio.partBreak();
        this.drop(p.mesh);
      } else {
        alive.push(p);
      }
    }
    this.fallingParts = alive;
  }

  private stepProps(dt: number) {
    const { units, lane } = this;
    for (const p of this.props) {
      if (!p.alive) continue;
      // Show a non-blocking world callout the first time the player's bricks approach a level gadget.
      if (this.state === 'playing' && !this.demo && !this.tippedProps.has(p)) {
        const tip = PROP_TIPS[p.def.kind];
        if (tip) {
          let near = false;
          const f = units.friends;
          for (let i = 0; i < f.n; i++) {
            if (f.hp[i] > 0 && Math.hypot(f.u[i] - p.u, f.z[i] - p.def.z) < 5.2) {
              near = true;
              break;
            }
          }
          if (near) {
            this.tippedProps.add(p);
            const pt = this.project(lane.x(p.u, p.def.z), lane.y(p.def.z) + 2.4, p.def.z);
            this.hud.showWorldTip(tip, pt.x, pt.y, 3.2);
          }
        }
      }
      if (isGadget(p.def.kind)) {
        stepGadget(p, this.gadgets, dt, this.clock, this.state === 'playing');
        continue;
      }
      p.cool = Math.max(0, p.cool - dt);
      p.hitFlash *= Math.exp(-dt * 10);
      p.model.scale.setScalar(1 + p.hitFlash * 0.08);
      const { u, z, kind } = p.def;
      const hitR = kind === 'bounce' ? 0.95 : 0.85;
      let triggered = false;
      for (let i = 0; i < units.friends.n; i++) {
        if (units.friends.hp[i] <= 0) continue;
        if (Math.abs(units.friends.u[i] - u) > hitR || Math.abs(units.friends.z[i] - z) > hitR) continue;
        if (kind === 'bounce') {
          if (p.cool > 0) continue;
          const kick = 1.05 * (p.def.kick ?? 1);
          units.friends.vy[i] = Math.max(units.friends.vy[i], 7.5 * kick);
          units.friends.kz[i] = Math.min(units.friends.kz[i], -12 * kick);
          units.friends.flash[i] = 0.8;
          p.cool = 0.35;
          p.hitFlash = 1;
          this.audio.bounce();
          this.ringAt(u, z, 2.2, '#7CFC9A', 0.3);
          triggered = true;
        } else if (kind === 'switch') {
          if (p.cool > 0) continue;
          p.on = !p.on;
          p.cool = 0.8;
          p.hitFlash = 1;
          setSwitchVisual(p.model, p.on);
          this.audio.lever();
          if (p.on) {
            const half = p.def.boostHalf ?? 2;
            this.switchBoosts.push({ u0: u - half, u1: u + half, z0: z + 2, z1: z - 10, speed: 1.55, rapid: 1.18, life: 8 });
            this.hud.showToast('Track Switch!', 'Lane boost online', 1.5);
            this.ringAt(u, z, 3, '#ffc91f', 0.4);
          }
          triggered = true;
        } else if (kind === 'tnt') {
          triggered = true;
          this.fillUlt(0.05);
          this.detonateTnt(p);
          break;
        }
      }
      if (triggered && kind === 'bounce') p.model.position.y = lane.y(z) + Math.sin(time.value * 20) * 0.08;
      else p.model.position.set(lane.x(u, z), lane.y(z), z);
    }
  }

  private detonateTnt(p: ArenaProp) {
    if (!p.alive) return;
    p.alive = false;
    if (this.level.objective.id === 'tnt') this.objectiveDone = true;
    const { u, z, group } = p.def;
    this.blast(u, z, 2.6, 8);
    this.burst(u, z, 1.2, 30, ['#e8453c', '#ffcf2e', '#ffffff'], 10, 0.36, 1.2);
    this.drop(p.model);
    if (group == null) return;
    for (const other of this.props) {
      if (!other.alive || other.def.kind !== 'tnt' || other.def.group !== group || other === p) continue;
      if (Math.hypot(other.def.u - u, other.def.z - z) < 4.8) this.detonateTnt(other);
    }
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
      const boss = this.bosses.filter((b) => b.hp > 0 && b.target.active).sort((a, b) => Math.hypot(a.u - g.u, a.z - g.z) - Math.hypot(b.u - g.u, b.z - g.z))[0];
      if (this.state !== 'won') g.z -= 4.3 * dt;
      if (boss && boss.z > g.z - 12) g.u += MathUtils.clamp(boss.u - g.u, -3 * dt, 3 * dt);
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
        if (b.hp <= 0 || !b.target.active || g.hp <= 0 || Math.hypot(b.u - g.u, b.z - g.z) > b.target.r + 1) continue;
        const punch = Math.round((g.kind === 'golem' ? 100 : 60) * this.mods.champion);
        g.hp = 0;
        this.vfx.flash(lane.x(g.u, g.z), lane.y(g.z) + 2, g.z, 2.8, '#ffe9a8');
        this.ringAt(g.u, g.z, 4.8, '#ffc83a', 0.45);
        this.hitstop(55, 0.65);
        this.audio.heavyHit();
        this.hitBoss(b, punch, g.u, g.z, 2);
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
        if (b.hp <= 0 || Math.hypot(b.u - marble.u, b.z - marble.next) > b.target.r + 1.2) continue;
        this.hitBoss(b, 35, marble.u, marble.next, 2);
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

  private blast(u: number, z: number, r: number, bossDamage: number, damage = 8) {
    const { units } = this;
    units.each(units.enemies, u, z, r, (i) => {
      units.enemies.hp[i] -= damage;
      if (Math.random() < 0.35) this.burst(units.enemies.u[i], units.enemies.z[i], 0.4, 2, MONSTER_BITS, 7, 0.24);
    });
    for (const b of this.bosses) if (bossDamage && b.hp > 0 && Math.hypot(b.u - u, b.z - z) < r + b.target.r) this.hitBoss(b, bossDamage, u, z, 2);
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
    this.hud.hideWorldTip();
    this.units.cheer = 'friends';
    this.audio.win();
    const res = recordLevelWin(this.save, this.levelIndex, this.clock, this.lives, this.objectiveDone);
    this.winResult = { stars: res.stars, isNewBest: res.isNewBest, bestTime: res.record.bestTime };
    this.hud.syncSave(this.save, this.levelIndex);
    const last = this.levelIndex === LEVELS.length - 1;
    if (!last) {
      this.winModChoices = pickTwoMods((this.levelIndex + 1) % LEVELS.length);
      this.selectedModId = this.winModChoices[0].id;
    } else {
      this.winModChoices = null;
      this.selectedModId = null;
    }
  }

  private lose() {
    if (this.state !== 'playing') return;
    this.state = 'lost';
    this.ending = 0;
    this.slow = 0.5;
    this.emitters = [];
    this.hud.showReady(false);
    this.hud.hideWorldTip();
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
    // Never force-advance real players after 8s; only hands-free demo mode auto-advances.
    const wait = this.demo ? 3 : Infinity;
    const auto = wait < Infinity && this.demo;
    const left = (at: number) => Math.ceil(delay + wait - at);
    if (this.ending >= delay && (!this.cardShown || (auto && left(this.ending) !== left(before)))) {
      this.cardShown = true;
      const count = auto ? ` (${Math.max(0, left(this.ending))})` : '';
      if (won) {
        this.hud.showWinCard({
          title: last ? 'Every boss in bricks!' : 'Boss smashed!',
          detail: `${this.clock.toFixed(1)}s · ${this.peak.toLocaleString('en')} peak soldiers`,
          action: `${last ? 'Play Again' : 'Next Level'}${count}`,
          stars: this.winResult?.stars ?? 1,
          lives: this.lives,
          objectiveLabel: this.level.objective.label,
          objectiveDone: this.objectiveDone,
          bestTime: this.winResult?.bestTime ?? null,
          isNewBest: this.winResult?.isNewBest ?? false,
          mods: this.winModChoices,
          selectedModId: this.selectedModId,
          activeModIds: this.activeModIds,
        });
      } else {
        this.hud.showLoseCard(
          'Cannon down!',
          this.failReason || `Wave ${this.currentWave} monsters breached your barricade.`,
          `Play Again${count}`,
        );
      }
    }
    if (auto && this.ending > delay + wait) this.advance();
  }

  // -------------------------------------------------------------- drawing

  /** Moves every model to match the simulation. */
  private pose(dt: number) {
    const { lane } = this;
    const t = time.value;
    for (const g of this.gates) {
      if (!g.state.active && g.disabledTime <= 0) continue;
      g.model.group.position.set(lane.x(g.state.u, g.state.z), lane.y(g.state.z), g.state.z);
      g.model.update(dt);
      const hazard = g.def.color === 'hazard' || g.flippedTime > 0;
      g.model.setCovered(!hazard && this.gates.some((h) => h.def.color === 'hazard' && h.state.active && h.state.z === g.state.z && Math.abs(h.state.u - g.state.u) < (h.state.w + 1.2) / 2));
    }
    for (const c of this.crates) if (c.hp > 0) c.model.update(dt, t + c.def.u);
    for (const b of this.bosses) {
      if (b.hp <= 0) continue;
      const isLeaping = b === this.leapBoss && this.enemyUltState !== 'idle';
      const x = lane.x(b.u, b.z);
      const y = lane.y(b.z) + (isLeaping ? this.leapHeight : 0);
      const anger = b.phase === 2 ? 1.08 : 1;
      const baseScale = b.def.scale * anger;
      b.model.group.position.set(x, y, b.z);
      if (isLeaping) {
        const p = MathUtils.clamp(1 - this.enemyUltTimer / Math.max(0.1, this.enemyUltDur), 0, 1);
        if (this.enemyUltState === 'warning') {
          const arc = Math.sin(p * Math.PI);
          b.model.group.scale.set(baseScale * (1 - 0.08 * arc), baseScale * (1 + 0.16 * arc), baseScale * (1 - 0.08 * arc));
          b.model.group.rotation.x = arc * 0.28;
        } else if (this.enemyUltState === 'recovering') {
          const squash = Math.exp(-p * 9) * 0.24;
          b.model.group.scale.set(baseScale * (1 + squash), baseScale * (1 - squash * 0.85), baseScale * (1 + squash));
          b.model.group.rotation.x = 0.07 * Math.sin(t * 15);
        } else {
          const arc = Math.sin(p * Math.PI);
          b.model.group.scale.set(baseScale * (1 - 0.06 * arc), baseScale * (1 + 0.14 * arc), baseScale * (1 - 0.06 * arc));
          b.model.group.rotation.x = -arc * 0.22;
        }
      } else {
        b.model.group.scale.setScalar(baseScale);
        b.model.group.rotation.x = 0;
      }
      const roar = b.roar < 0 ? 0 : Math.sin(Math.min(1, b.roar / 1.3) * Math.PI);
      const beamGlow = b.def.main && this.enemyUltKind === 'eyeBeam'
        ? (this.enemyUltState === 'beam' ? 1 : this.enemyUltState === 'warning' ? MathUtils.clamp(1 - this.enemyUltTimer / Math.max(0.1, this.enemyUltDur), 0, 1) * 0.8 : 0)
        : 0;
      b.model.update(t + b.def.u, {
        roar: Math.max(roar, b.phase === 2 ? 0.15 : 0),
        hurt: Math.max(b.hurt, b.phase === 2 ? 0.25 : 0),
        stagger: b.stagger > 0 || (isLeaping && this.enemyUltState === 'recovering') ? 1 : 0,
        mode: b.frenzyState === 'none' ? 'normal' : b.frenzyState,
        beam: beamGlow,
      });
      b.bar.sprite.position.set(x, y + b.model.height * anger + 0.6, b.z);
      b.shell.group.position.set(x, y, b.z);
      b.shell.set(b.shield > 0 && !(isLeaping && this.leapHeight > 1), t);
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
    const zoom = this.calm.matches ? 0 : this.zoomPunch;
    this.canvas.style.transform = k < 0.002 && zoom < 0.001 ? '' : `translate(${Math.sin(t * 61) * k * 9}px, ${Math.cos(t * 53) * k * 9}px) scale(${1 + k * 0.03 + zoom})`;
  }
}
