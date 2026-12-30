// Console-style access screens. Dispose all input polling before navigation,
// including navigation triggered inside a gamepad frame.
import { ensureTheme, promptBar, padTypeOf, type GlyphDevice } from './theme';
import { emberField } from './embers';
import { GAME_TITLE, GAME_VERSION } from '../../version';
import './access.css';
import { isTouchEnvironment } from '../../engine/input/mobile-input';

export interface TitleItem { id: string; label: string; description?: string; enabled?: boolean; locked?: boolean }
export interface TitleHooks { select(id: string): void; back?(): void; sound?(id: string): void }
export interface TitleOptions { id?: string; heading?: string; note?: string; pressStart?: boolean; initialSelection?: number }

export class TitleMenu {
  root: HTMLDivElement;
  private sel = 0;
  private btns: HTMLButtonElement[] = [];
  private raf = 0;
  private padPrev: boolean[];
  private padAxisT = 0;
  private foot: HTMLDivElement;
  private embers: { stop(): void };
  private closed = false;
  private dev: GlyphDevice = 'kbm';

  constructor(parent: HTMLElement, private items: TitleItem[], private hooks: TitleHooks, private opts: TitleOptions = {}) {
    ensureTheme();
    const pad = [...(navigator.getGamepads?.() ?? [])].find(x => x?.connected);
    this.padPrev = pad?.buttons.map(b => b.pressed) ?? [];
    if (pad) this.dev = padTypeOf(pad.id);
    const r = this.root = document.createElement('div');
    r.className = 'menu bh-overlay bc-access' + (opts.pressStart ? ' bc-splash' : '');
    r.id = opts.id ?? 'title-menu';
    r.dataset.screen = opts.pressStart ? 'press-start' : r.id;
    const cv = document.createElement('canvas'); cv.className = 'bc-embers'; cv.setAttribute('aria-hidden', 'true');
    r.append(cv); this.embers = emberField(cv, 36);
    const content = document.createElement('div'); content.className = 'bc-content';
    const emblem = document.createElement('div'); emblem.className = 'bc-emblem'; emblem.setAttribute('aria-hidden', 'true');
    emblem.innerHTML = '<svg viewBox="0 0 90 100" fill="none"><path d="M37 6h16v25h24v15H55l-7 9-11-6H13V31h24V6Zm0 51 10 5 6-7v39H37V57Z" fill="currentColor"/><path d="M5 49h25l13 9 12-9h30" stroke="currentColor" stroke-width="1" opacity=".45"/></svg>';
    const logo = document.createElement('h1'); logo.className = 'bc-logo'; logo.setAttribute('aria-label', GAME_TITLE);
    logo.innerHTML = '<span class="bc-banner">Banner</span><span class="bc-of">of the</span><span class="bc-cross">Broken Cross</span>';
    content.append(emblem, logo);
    if (opts.heading) { const h = document.createElement('h2'); h.className = 'bc-heading'; h.textContent = opts.heading; content.append(h); }
    const list = document.createElement('nav'); list.className = 'bc-list'; list.setAttribute('aria-label', opts.heading ?? 'Main menu');
    items.forEach((it, i) => {
      const b = document.createElement('button'); b.dataset.id = it.id; b.dataset.locked = String(!!it.locked); b.disabled = it.enabled === false; b.className = 'bc-menu-item';
      const label = document.createElement('span'); label.className = 'bc-label'; label.textContent = it.label; b.append(label);
      if (it.description) { const d = document.createElement('span'); d.className = 'bc-description'; d.textContent = it.description; b.append(d); }
      b.onmouseenter = () => { this.setDev('kbm'); this.focus(i); };
      b.onfocus = () => this.focus(i, true);
      b.onclick = () => this.activate(i);
      this.btns.push(b); list.append(b);
    });
    content.append(list);
    if (opts.note) { const note = document.createElement('p'); note.className = 'bc-note'; note.textContent = opts.note; content.append(note); }
    r.append(content);
    this.foot = document.createElement('div'); this.foot.className = 'bc-footer'; r.append(this.foot);
    const version = document.createElement('div'); version.className = 'bc-version'; version.textContent = `v${GAME_VERSION}`; r.append(version);
    this.paintFoot(); parent.append(r);
    const first = items.findIndex(x => x.enabled !== false);
    this.focus(opts.initialSelection ?? Math.max(0, first), true);
    window.addEventListener('keydown', this.onKey, true);
    this.raf = requestAnimationFrame(this.pollPad);
  }

  private setDev(d: GlyphDevice) { if (d !== this.dev) { this.dev = d; this.paintFoot(); } }
  private paintFoot() {
    this.foot.replaceChildren();
    if (this.opts.pressStart) { this.foot.textContent = isTouchEnvironment() ? 'Tap Press Start · START / A on controller' : 'START / A on controller · Enter / Space on keyboard'; return; }
    const prompts = document.createElement('div'); prompts.className = 'bc-prompts';
    prompts.innerHTML = isTouchEnvironment() && this.dev === 'kbm' ? '<span>Tap to select</span><span>Back</span>' : promptBar(this.dev, false);
    const backPrompt = prompts.lastElementChild?.innerHTML ?? 'Back';
    prompts.lastElementChild?.remove(); this.foot.append(prompts);
    if (this.hooks.back) {
      const b = document.createElement('button'); b.className = 'bc-back'; b.dataset.id = 'back'; b.innerHTML = backPrompt;
      b.onclick = () => this.back(); this.foot.append(b);
    }
  }
  private focus(i: number, silent = false) {
    if (this.closed || this.items[i]?.enabled === false || !this.items[i]) return;
    if (i !== this.sel && !silent) this.hooks.sound?.('ui.hover'); this.sel = i;
    this.btns.forEach((b, j) => { b.classList.toggle('sel', j === i); b.setAttribute('aria-current', j === i ? 'true' : 'false'); });
    this.btns[i]?.scrollIntoView({ block: 'nearest' });
  }
  private move(d: number) {
    let i = this.sel;
    for (let k = 0; k < this.items.length; k++) { i = (i + d + this.items.length) % this.items.length; if (this.items[i].enabled !== false) break; }
    this.focus(i);
  }
  private activate(i: number) {
    if (this.closed || !this.items[i] || this.items[i].enabled === false) return;
    this.hooks.sound?.('ui.confirm'); const id = this.items[i].id;
    this.dispose(); this.hooks.select(id);
  }
  private back() { if (this.closed || !this.hooks.back) return; this.hooks.sound?.('ui.back'); this.dispose(); this.hooks.back(); }
  private onKey = (e: KeyboardEvent) => {
    if (this.closed || e.repeat) return;
    this.setDev('kbm'); let used = true;
    if (this.opts.pressStart && ['Enter', 'Space'].includes(e.code)) this.activate(0);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.move(1);
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') this.move(-1);
    else if (['Enter', 'Space', 'KeyE'].includes(e.code)) this.activate(this.sel);
    else if (e.code === 'Backspace') this.back(); else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  private pollPad = () => {
    if (this.closed) return;
    const p = [...(navigator.getGamepads?.() ?? [])].find(x => x?.connected);
    if (p) {
      const b = p.buttons.map(x => x.pressed), edge = (i: number) => b[i] && !this.padPrev[i];
      if (b.some((x, i) => x && !this.padPrev[i])) this.setDev(padTypeOf(p.id));
      if (this.opts.pressStart) { if (edge(9) || edge(0)) this.activate(0); }
      else {
        if (edge(13)) this.move(1); if (edge(12)) this.move(-1);
        if (edge(0) || edge(9)) this.activate(this.sel);
        if (!this.closed && edge(1)) this.back();
        const ay = p.axes[1] ?? 0; this.padAxisT -= 1 / 60;
        if (Math.abs(ay) > 0.6 && this.padAxisT <= 0) { this.setDev(padTypeOf(p.id)); this.move(ay > 0 ? 1 : -1); this.padAxisT = 0.22; }
        if (Math.abs(ay) < 0.3) this.padAxisT = 0;
      }
      this.padPrev = b;
    } else this.padPrev = [];
    if (!this.closed) this.raf = requestAnimationFrame(this.pollPad);
  };
  dispose() {
    if (this.closed) return;
    this.closed = true; this.embers.stop(); cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey, true); this.root.remove();
  }
}
