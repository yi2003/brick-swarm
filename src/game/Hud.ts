import { LEVELS } from './LevelData';
import type { LevelDef } from './LevelData';
import { MODES } from './Modes';
import type { ModeId } from './Modes';
import { ULTIMATES } from './Ultimates';
import type { UltId } from './Ultimates';
import { INTER_MOD_BY_ID, MAX_ACTIVE_MODS } from './Upgrades';
import type { InterModDef, SaveData } from './Upgrades';

export interface HudActions {
  level(i: number): void;
  primary(): void;
  mute(): void;
  auto(): void;
  restart(): void;
  mode(id: ModeId): void;
  ult(id: UltId): void;
  fireUlt(): void;
  pause(open: boolean): void;
  pickMod(id: string): void;
}

export interface WinCardInfo {
  title: string;
  detail: string;
  action: string;
  stars: number;
  lives: number;
  objectiveLabel: string;
  objectiveDone: boolean;
  bestTime: number | null;
  isNewBest: boolean;
  mods: [InterModDef, InterModDef] | null;
  selectedModId: string | null;
  activeModIds: string[];
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  parent.append(e);
  return e;
}

function starsText(n: number) {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
}

/** All text overlays. Everything here disappears in clean recording mode. */
export class Hud {
  private readonly root = document.getElementById('ui')!;
  private readonly badge: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly bossHp: HTMLElement;
  private readonly eultWrap: HTMLElement;
  private readonly eultTag: HTMLElement;
  private readonly eultFill: HTMLElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly menuBackdrop: HTMLElement;
  private readonly menuMods: HTMLElement;
  private readonly picks: HTMLButtonElement[] = [];
  private readonly modeButtons: HTMLButtonElement[] = [];
  private readonly ultButtons: HTMLButtonElement[] = [];
  private readonly ultFire: HTMLButtonElement;
  private readonly ultFill: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly ready: HTMLElement;
  private readonly card: HTMLElement;
  private readonly title: HTMLElement;
  private readonly cardStars: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly cardGoals: HTMLElement;
  private readonly cardMods: HTMLElement;
  private readonly primary: HTMLButtonElement;
  private readonly muteButton: HTMLButtonElement;
  private readonly autoButton: HTMLButtonElement;
  private readonly toast: HTMLElement;
  private readonly toastTitle: HTMLElement;
  private readonly toastDetail: HTMLElement;
  private readonly worldTip: HTMLElement;
  private shownHp = -1;
  private toastUntil = 0;
  private worldTipUntil = 0;
  private phaseTag: HTMLElement;
  private menuOpen = false;
  private readonly actions: HudActions;

  constructor(actions: HudActions) {
    this.actions = actions;
    const top = make('div', 'top', this.root);
    this.badge = make('div', 'badge', top);
    const boss = make('div', 'boss', top);
    this.bossName = make('div', 'boss-name', boss);
    this.phaseTag = make('div', 'phase-tag', boss);
    const bar = make('div', 'boss-bar', boss);
    this.bossFill = make('div', 'boss-fill', bar);
    this.bossHp = make('div', 'boss-hp', bar);
    this.eultWrap = make('div', 'eult-wrap', boss);
    this.eultTag = make('span', 'eult-tag', this.eultWrap, 'ENEMY ULT');
    const ebar = make('div', 'eult-bar', this.eultWrap);
    this.eultFill = make('div', 'eult-fill', ebar);
    this.eultWrap.hidden = true;

    const button = (label: string, title: string, act: () => void, parent: HTMLElement, cls = 'stud') => {
      const b = make('button', cls, parent, label);
      b.type = 'button';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', () => {
        b.blur();
        act();
      });
      return b;
    };

    // Compact left trigger replaces the old 8 always-visible level studs so portrait top stays clear.
    const side = make('div', 'side', this.root);
    this.menuButton = button('☰ LVL', 'Levels & Pause Menu', () => this.toggleMenu(), side, 'stud menu-btn');

    const tools = make('div', 'tools', this.root);
    this.autoButton = button('AUTO', 'Auto-fire (F)', actions.auto, tools);
    this.muteButton = button('SFX', 'Mute (M)', actions.mute, tools);
    button('RETRY', 'Restart level (R)', actions.restart, tools, 'stud retry-top');

    // Pause / Level Select Menu overlay
    this.menuBackdrop = make('div', 'menu-backdrop', this.root);
    this.menuBackdrop.addEventListener('click', (e) => {
      if (e.target === this.menuBackdrop) this.setMenu(false);
    });
    const panel = make('div', 'menu-panel', this.menuBackdrop);
    const head = make('div', 'menu-head', panel);
    make('h2', '', head, 'Levels & Pause');
    button('✕', 'Resume game', () => this.setMenu(false), head, 'stud menu-close');
    const grid = make('div', 'level-grid', panel);
    LEVELS.forEach((l, i) => {
      const b = make('button', 'level-tile', grid);
      b.type = 'button';
      b.dataset.level = String(i);
      b.setAttribute('aria-label', `Level ${i + 1}: ${l.name}`);
      b.innerHTML = `<span class="lt-num">L${i + 1}</span><span class="lt-name">${l.name}</span><span class="lt-meta"><span class="lt-stars">☆☆☆</span><span class="lt-time">—</span></span>`;
      b.addEventListener('click', () => {
        b.blur();
        this.setMenu(false);
        actions.level(i);
      });
      this.picks.push(b);
    });
    this.menuMods = make('div', 'active-mods menu-mods', panel);
    this.menuMods.hidden = true;
    const foot = make('div', 'menu-foot', panel);
    button('Restart Level', 'Restart current level (R)', () => {
      this.setMenu(false);
      actions.restart();
    }, foot, 'stud menu-act');
    button('Resume', 'Resume game', () => this.setMenu(false), foot, 'stud menu-act on');

    const combat = make('div', 'combat', this.root);
    const ults = make('div', 'ults', combat);
    ULTIMATES.forEach((u) => {
      const b = button(u.tag, `${u.label} — ${u.blurb}`, () => actions.ult(u.id), ults, 'ult-pick');
      b.dataset.ult = u.id;
      b.style.setProperty('--ult', u.color);
      this.ultButtons.push(b);
    });
    this.ultFire = button('', 'Fire ultimate (U) when charged', () => actions.fireUlt(), combat, 'ult-fire');
    make('span', 'ult-label', this.ultFire, 'ULT');
    const meter = make('div', 'ult-meter', this.ultFire);
    this.ultFill = make('div', 'ult-fill', meter);

    const modes = make('div', 'modes', this.root);
    MODES.forEach((m) => {
      const b = button(m.label, `${m.label} (${m.hotkey}) — ${m.blurb}`, () => actions.mode(m.id), modes, 'mode');
      b.dataset.mode = m.id;
      b.style.setProperty('--mode', m.color);
      this.modeButtons.push(b);
    });

    this.hint = make('div', 'hint', this.root);
    this.hint.innerHTML = '<b>Hold & drag to fire</b><span>Aim for blue &amp; purple gates · Avoid red hazards</span>';
    this.tip = make('em', '', this.hint);
    this.ready = make('div', 'ready', this.root, 'Release to launch the champion!');
    this.toast = make('div', 'toast', this.root);
    this.toastTitle = make('b', '', this.toast);
    this.toastDetail = make('span', '', this.toast);
    this.worldTip = make('div', 'world-tip', this.root);

    this.card = make('div', 'card', this.root);
    this.title = make('h1', '', this.card);
    this.cardStars = make('div', 'card-stars', this.card);
    this.detail = make('p', '', this.card);
    this.cardGoals = make('div', 'card-goals', this.card);
    this.cardMods = make('div', 'card-mods', this.card);
    this.primary = make('button', 'go', this.card);
    this.primary.type = 'button';
    this.primary.addEventListener('click', actions.primary);
  }

  get isMenuOpen() {
    return this.menuOpen;
  }

  toggleMenu() {
    this.setMenu(!this.menuOpen);
  }

  setMenu(open: boolean) {
    if (this.menuOpen === open) return;
    this.menuOpen = open;
    this.menuBackdrop.classList.toggle('show', open);
    this.menuButton.classList.toggle('on', open);
    this.actions.pause(open);
  }

  syncSave(save: SaveData, activeIndex: number) {
    this.picks.forEach((b, k) => {
      const rec = save.levels[k];
      b.classList.toggle('on', k === activeIndex);
      b.classList.toggle('cleared', Boolean(rec?.cleared));
      const starsEl = b.querySelector('.lt-stars');
      const timeEl = b.querySelector('.lt-time');
      if (starsEl) starsEl.textContent = starsText(rec?.stars ?? 0);
      if (timeEl) timeEl.textContent = rec?.bestTime ? `${rec.bestTime.toFixed(0)}s` : '—';
    });
  }

  setLevel(i: number, boss: string, level: LevelDef, save?: SaveData) {
    this.tip.textContent = level.tip ? `${level.name}: ${level.tip}` : '';
    this.badge.innerHTML = `<small>Level</small>${i + 1}`;
    this.bossName.textContent = boss;
    this.shownHp = -1;
    this.phaseTag.textContent = '';
    this.bossFill.classList.remove('phase2', 'shielded', 'staggered', 'frenzy', 'decay');
    this.eultWrap.hidden = i < 4;
    this.eultWrap.classList.remove('warn', 'active');
    this.eultTag.textContent = 'ENEMY ULT';
    this.eultFill.style.transform = 'scaleX(0)';
    this.picks.forEach((b, k) => b.classList.toggle('on', k === i));
    if (save) this.syncSave(save, i);
  }

  setBoss(hp: number, max: number) {
    const v = Math.max(0, Math.ceil(hp));
    if (v === this.shownHp) return;
    this.shownHp = v;
    this.bossHp.textContent = String(v);
    this.bossFill.style.transform = `scaleX(${v / max})`;
  }

  setPhase(phase: number, shielded: boolean, staggerLeft = 0, mode: 'normal' | 'frenzy' | 'decay' = 'normal') {
    this.bossFill.classList.toggle('frenzy', mode === 'frenzy');
    this.bossFill.classList.toggle('decay', mode === 'decay');
    if (mode === 'frenzy') {
      this.phaseTag.textContent = 'CRIMSON FRENZY! · INVINCIBLE';
      this.bossFill.classList.remove('staggered', 'shielded');
      return;
    }
    if (mode === 'decay') {
      this.phaseTag.textContent = 'DECAY MODE · BURNED OUT!';
      this.bossFill.classList.remove('staggered', 'shielded');
      return;
    }
    if (staggerLeft > 0) {
      this.phaseTag.textContent = phase >= 2
        ? `PHASE ${phase} · STAGGERED! (${staggerLeft.toFixed(1)}s)`
        : `STAGGERED · BURST! (${staggerLeft.toFixed(1)}s)`;
      this.bossFill.classList.add('staggered');
      this.bossFill.classList.toggle('phase2', phase >= 2);
      this.bossFill.classList.toggle('shielded', false);
      return;
    }
    this.bossFill.classList.remove('staggered');
    if (phase < 2 && !shielded) {
      this.phaseTag.textContent = '';
      this.bossFill.classList.remove('phase2', 'shielded');
      return;
    }
    this.phaseTag.textContent = shielded ? `PHASE ${phase} · SHIELD` : `PHASE ${phase}`;
    this.bossFill.classList.toggle('phase2', phase >= 2);
    this.bossFill.classList.toggle('shielded', shielded);
  }

  setEnemyUlt(visible: boolean, fill: number, mode: 'charging' | 'warning' | 'active', label = 'ENEMY ULT') {
    this.eultWrap.hidden = !visible;
    if (!visible) return;
    this.eultFill.style.transform = `scaleX(${Math.min(1, Math.max(0, fill))})`;
    this.eultWrap.classList.toggle('warn', mode === 'warning');
    this.eultWrap.classList.toggle('active', mode === 'active');
    if (this.eultTag.textContent !== label) this.eultTag.textContent = label;
  }

  setUnlockedModes(unlocked: ModeId[]) {
    const set = new Set(unlocked);
    this.modeButtons.forEach((b) => {
      const id = b.dataset.mode as ModeId;
      const open = set.has(id);
      b.hidden = !open;
      b.disabled = !open;
    });
  }

  setMode(id: ModeId) {
    this.modeButtons.forEach((b) => b.classList.toggle('on', b.dataset.mode === id));
  }

  setUlt(id: UltId) {
    this.ultButtons.forEach((b) => b.classList.toggle('on', b.dataset.ult === id));
  }

  setUltMeter(fill: number, ready: boolean, active: boolean) {
    this.ultFill.style.transform = `scaleX(${Math.min(1, Math.max(0, fill))})`;
    // Use `charged` — not `ready` — so this never matches the champion-launch `.ready` banner styles
    // (left:50% / translateX(-50%)), which shoved the FIRE button off-screen on portrait.
    this.ultFire.classList.toggle('charged', ready);
    this.ultFire.classList.toggle('active', active);
    const label = this.ultFire.querySelector('.ult-label');
    if (label) label.textContent = active ? 'GO!' : ready ? 'FIRE!' : 'ULT';
  }

  showHint(on: boolean) {
    this.hint.classList.toggle('show', on);
  }
  showReady(on: boolean, auto = false) {
    if (on) this.ready.textContent = auto ? 'Tap to launch the champion!' : 'Release to launch the champion!';
    this.ready.classList.toggle('show', on);
  }
  showToast(title: string, detail: string, seconds = 2.4) {
    this.toastTitle.textContent = title;
    this.toastDetail.textContent = detail;
    this.toast.classList.add('show');
    this.toastUntil = performance.now() + seconds * 1000;
  }

  showWorldTip(text: string, screenX: number, screenY: number, seconds = 3.2) {
    this.worldTip.textContent = text;
    const padX = 110;
    const x = Math.min(innerWidth - padX, Math.max(padX, screenX));
    const y = Math.min(innerHeight - 160, Math.max(155, screenY));
    this.worldTip.style.left = `${x}px`;
    this.worldTip.style.top = `${y}px`;
    this.worldTip.classList.add('show');
    this.worldTipUntil = performance.now() + seconds * 1000;
  }

  hideWorldTip() {
    this.worldTip.classList.remove('show');
    this.worldTipUntil = 0;
  }

  tickToast() {
    const now = performance.now();
    if (this.toastUntil && now >= this.toastUntil) {
      this.toast.classList.remove('show');
      this.toastUntil = 0;
    }
    if (this.worldTipUntil && now >= this.worldTipUntil) {
      this.worldTip.classList.remove('show');
      this.worldTipUntil = 0;
    }
  }
  setMuted(on: boolean) {
    this.muteButton.classList.toggle('off', on);
  }
  setAuto(on: boolean) {
    this.autoButton.classList.toggle('on', on);
  }
  setClean(on: boolean) {
    this.root.classList.toggle('clean', on);
  }

  setActiveMods(modIds: string[]) {
    if (!modIds.length) {
      this.menuMods.hidden = true;
      this.menuMods.innerHTML = '';
      return;
    }
    this.menuMods.hidden = false;
    const chips = modIds
      .map((id) => INTER_MOD_BY_ID[id])
      .filter(Boolean)
      .map((m) => `<span class="active-chip"><b>${m.badge}</b> ${m.title}</span>`)
      .join('');
    this.menuMods.innerHTML = `<div class="active-mods-head">Active Upgrades (${modIds.length}/${MAX_ACTIVE_MODS})</div><div class="active-chips">${chips}</div>`;
  }

  showWinCard(info: WinCardInfo) {
    this.card.className = 'card show win';
    this.title.textContent = info.title;
    this.cardStars.textContent = starsText(info.stars);
    this.cardStars.hidden = false;
    const best = info.bestTime ? ` · Best ${info.bestTime.toFixed(1)}s${info.isNewBest ? ' (NEW!)' : ''}` : '';
    this.detail.textContent = `${info.detail}${best}`;

    this.cardGoals.innerHTML = '';
    this.cardGoals.hidden = false;
    const rows: [boolean, string][] = [
      [true, 'Boss defeated'],
      [info.lives >= 4, `Barricade ≥ 4 bricks (${info.lives}/5)`],
      [info.objectiveDone, info.objectiveLabel],
    ];
    for (const [ok, text] of rows) {
      const row = make('div', `goal-row${ok ? ' done' : ''}`, this.cardGoals);
      row.textContent = `${ok ? '★' : '☆'} ${text}`;
    }

    this.cardMods.innerHTML = '';
    if (info.mods) {
      this.cardMods.hidden = false;
      const full = info.activeModIds.length >= MAX_ACTIVE_MODS;
      const oldest = full ? INTER_MOD_BY_ID[info.activeModIds[0]] : null;
      if (info.activeModIds.length > 0) {
        const activeWrap = make('div', 'active-mods', this.cardMods);
        const chips = info.activeModIds
          .map((id) => INTER_MOD_BY_ID[id])
          .filter(Boolean)
          .map((m) => `<span class="active-chip"><b>${m.badge}</b> ${m.title}</span>`)
          .join('');
        activeWrap.innerHTML = `<div class="active-mods-head">Active (${info.activeModIds.length}/${MAX_ACTIVE_MODS})${oldest ? ` · Replaces ${oldest.title}` : ''}</div><div class="active-chips">${chips}</div>`;
      }
      make('div', 'mods-label', this.cardMods, full ? 'Pick 1 upgrade (replaces oldest):' : 'Choose 1 carry-over upgrade:');
      const row = make('div', 'mods-row', this.cardMods);
      for (const m of info.mods) {
        const btn = make('button', `mod-pick${info.selectedModId === m.id ? ' on' : ''}`, row);
        btn.type = 'button';
        btn.dataset.mod = m.id;
        btn.innerHTML = `<span class="mod-badge">${m.badge}</span><b>${m.title}</b><small>${m.detail}</small>`;
        btn.addEventListener('click', () => {
          this.actions.pickMod(m.id);
          row.querySelectorAll('.mod-pick').forEach((el) => el.classList.toggle('on', (el as HTMLElement).dataset.mod === m.id));
        });
      }
    } else {
      this.cardMods.hidden = true;
    }

    this.primary.textContent = info.action;
  }

  showLoseCard(title: string, reason: string, action: string) {
    this.card.className = 'card show lose';
    this.title.textContent = title;
    this.cardStars.hidden = true;
    this.cardGoals.hidden = true;
    this.cardMods.hidden = true;
    this.detail.textContent = reason;
    this.primary.textContent = action;
  }

  hideCard() {
    this.card.className = 'card';
  }
}
