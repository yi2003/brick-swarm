import { LEVELS } from './LevelData';
import type { LevelDef } from './LevelData';
import { MODES } from './Modes';
import type { ModeId } from './Modes';
import { ULTIMATES } from './Ultimates';
import type { UltId } from './Ultimates';

export interface HudActions {
  level(i: number): void;
  primary(): void;
  mute(): void;
  auto(): void;
  restart(): void;
  mode(id: ModeId): void;
  ult(id: UltId): void;
  fireUlt(): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  parent.append(e);
  return e;
}

/** All text overlays. Everything here disappears in clean recording mode. */
export class Hud {
  private readonly root = document.getElementById('ui')!;
  private readonly badge: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly bossHp: HTMLElement;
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
  private readonly detail: HTMLElement;
  private readonly primary: HTMLButtonElement;
  private readonly muteButton: HTMLButtonElement;
  private readonly autoButton: HTMLButtonElement;
  private readonly toast: HTMLElement;
  private readonly toastTitle: HTMLElement;
  private readonly toastDetail: HTMLElement;
  private shownHp = -1;
  private toastUntil = 0;
  private phaseTag: HTMLElement;

  constructor(actions: HudActions) {
    const top = make('div', 'top', this.root);
    this.badge = make('div', 'badge', top);
    const boss = make('div', 'boss', top);
    this.bossName = make('div', 'boss-name', boss);
    this.phaseTag = make('div', 'phase-tag', boss);
    const bar = make('div', 'boss-bar', boss);
    this.bossFill = make('div', 'boss-fill', bar);
    this.bossHp = make('div', 'boss-hp', bar);

    const side = make('div', 'side', this.root);
    const button = (label: string, title: string, act: () => void, parent = side, cls = 'stud') => {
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
    LEVELS.forEach((l, i) => this.picks.push(button(String(i + 1), `Level ${i + 1}: ${l.name}`, () => actions.level(i))));
    const tools = make('div', 'tools', this.root);
    this.autoButton = button('AUTO', 'Auto-fire (F)', actions.auto, tools);
    this.muteButton = button('SOUND', 'Mute (M)', actions.mute, tools);
    button('RETRY', 'Restart level (R)', actions.restart, tools);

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
    this.hint.innerHTML = '<b>Hold to fire</b><span>Drag to aim · Q W E T troops · U ultimate</span>';
    this.tip = make('em', '', this.hint);
    this.ready = make('div', 'ready', this.root, 'Release to launch the champion!');
    this.toast = make('div', 'toast', this.root);
    this.toastTitle = make('b', '', this.toast);
    this.toastDetail = make('span', '', this.toast);

    this.card = make('div', 'card', this.root);
    this.title = make('h1', '', this.card);
    this.detail = make('p', '', this.card);
    this.primary = make('button', 'go', this.card);
    this.primary.type = 'button';
    this.primary.addEventListener('click', actions.primary);
  }

  setLevel(i: number, boss: string, level: LevelDef) {
    this.tip.textContent = level.tip ? `${level.name}: ${level.tip}` : '';
    this.badge.innerHTML = `<small>Level</small>${i + 1}`;
    this.bossName.textContent = boss;
    this.shownHp = -1;
    this.phaseTag.textContent = '';
    this.picks.forEach((b, k) => b.classList.toggle('on', k === i));
  }

  setBoss(hp: number, max: number) {
    const v = Math.max(0, Math.ceil(hp));
    if (v === this.shownHp) return;
    this.shownHp = v;
    this.bossHp.textContent = String(v);
    this.bossFill.style.transform = `scaleX(${v / max})`;
  }

  setPhase(phase: number, shielded: boolean) {
    if (phase < 2 && !shielded) {
      this.phaseTag.textContent = '';
      this.bossFill.classList.remove('phase2', 'shielded');
      return;
    }
    this.phaseTag.textContent = shielded ? `PHASE ${phase} · SHIELD` : `PHASE ${phase}`;
    this.bossFill.classList.toggle('phase2', phase >= 2);
    this.bossFill.classList.toggle('shielded', shielded);
  }

  setMode(id: ModeId) {
    this.modeButtons.forEach((b) => b.classList.toggle('on', b.dataset.mode === id));
  }

  setUlt(id: UltId) {
    this.ultButtons.forEach((b) => b.classList.toggle('on', b.dataset.ult === id));
  }

  setUltMeter(fill: number, ready: boolean, active: boolean) {
    this.ultFill.style.transform = `scaleX(${Math.min(1, Math.max(0, fill))})`;
    this.ultFire.classList.toggle('ready', ready);
    this.ultFire.classList.toggle('active', active);
    const label = this.ultFire.querySelector('.ult-label');
    if (label) label.textContent = active ? 'GO!' : ready ? 'FIRE' : 'ULT';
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
  tickToast() {
    if (this.toastUntil && performance.now() >= this.toastUntil) {
      this.toast.classList.remove('show');
      this.toastUntil = 0;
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

  showCard(kind: 'win' | 'lose', title: string, detail: string, action: string) {
    this.card.className = `card show ${kind}`;
    this.title.textContent = title;
    this.detail.textContent = detail;
    this.primary.textContent = action;
  }
  hideCard() {
    this.card.className = 'card';
  }
}
