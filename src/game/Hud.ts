import { LEVELS } from './LevelData';

export interface HudActions {
  level(i: number): void;
  primary(): void;
  mute(): void;
  auto(): void;
  restart(): void;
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
  private readonly hint: HTMLElement;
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

  constructor(actions: HudActions) {
    const top = make('div', 'top', this.root);
    this.badge = make('div', 'badge', top);
    const boss = make('div', 'boss', top);
    this.bossName = make('div', 'boss-name', boss);
    const bar = make('div', 'boss-bar', boss);
    this.bossFill = make('div', 'boss-fill', bar);
    this.bossHp = make('div', 'boss-hp', bar);

    const side = make('div', 'side', this.root);
    const button = (label: string, title: string, act: () => void, parent = side) => {
      const b = make('button', 'stud', parent, label);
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

    this.hint = make('div', 'hint', this.root);
    this.hint.innerHTML = '<b>Hold to fire</b><span>Drag left or right to aim</span>';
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

  setLevel(i: number, boss: string) {
    this.badge.innerHTML = `<small>Level</small>${i + 1}`;
    this.bossName.textContent = boss;
    this.shownHp = -1;
    this.picks.forEach((b, k) => b.classList.toggle('on', k === i));
  }

  setBoss(hp: number, max: number) {
    const v = Math.max(0, Math.ceil(hp));
    if (v === this.shownHp) return;
    this.shownHp = v;
    this.bossHp.textContent = String(v);
    this.bossFill.style.transform = `scaleX(${v / max})`;
  }

  showHint(on: boolean) {
    this.hint.classList.toggle('show', on);
  }
  showReady(on: boolean, auto = false) {
    if (on) this.ready.textContent = auto ? 'Tap to launch the champion!' : 'Release to launch the champion!';
    this.ready.classList.toggle('show', on);
  }
  /** Brief pickup banner so new toys read clearly on desktop and touch. */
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
