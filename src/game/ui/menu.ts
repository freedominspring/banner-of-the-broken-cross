// Generic DOM menu panel navigable by mouse, keyboard (arrows/WASD, Enter/Space, P/Backspace) and gamepad
// (D-pad / left stick, A confirm, B back, LB/RB tabs). Items: button, toggle, slider, choice, bind, text.
import { ensureTheme, addCorners, illuminated, promptBar, padTypeOf, type GlyphDevice } from './theme';
import { isTouchEnvironment } from '../../engine/input/mobile-input';
export type Item = (
  | { kind: 'button'; label: string; id?: string; action: () => void; disabled?: boolean; hint?: string; detail?: string; /** extra CSS for a round medallion icon (e.g. a portrait) */ icon?: string }
  | { kind: 'toggle'; label: string; get: () => boolean; set: (v: boolean) => void; hint?: string }
  | { kind: 'slider'; label: string; get: () => number; set: (v: number) => void; min: number; max: number; step: number; fmt?: (v: number) => string }
  | { kind: 'choice'; label: string; get: () => string; set: (v: string) => void; options: { v: string; label: string }[] }
  | { kind: 'bind'; label: string; value: () => string; action: () => void; hint?: string }
  | { kind: 'text'; label: string; body?: string; icon?: string }) & { disabled?: boolean };
/** A specialized tab can share the modal, input ownership and tab navigation. */
export interface MenuContent {
  mount(host: HTMLElement): void;
  refresh(): void;
  move(x: number, y: number): void;
  confirm(): void;
  back?(controller?: boolean): boolean;
  setControllerActive?(active: boolean): void;
  pageBy?(direction: number): void;
  key?(event: KeyboardEvent): boolean;
}
export interface Tab { name: string; items: () => Item[]; content?: MenuContent }
export interface MenuOpts {
  title: string; tabs: Tab[]; onBack?: (controller?: boolean) => void; onDispose?: () => void;
  sound?: (id: string) => void; footer?: string; wide?: boolean; id?: string; nativeControls?: boolean;
  /** Include text and unavailable rows in directional reading order. */
  browseRows?: boolean;
  ownerLabel?: string; padIndex?: () => number | undefined; excludePadIndex?: () => number | undefined;
}

const menuDirections = {
  up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0],
} as const;
type MenuDirection = keyof typeof menuDirections;

function menuDirection(pad: Gamepad, held?: MenuDirection, waiting = false): MenuDirection | undefined {
  const buttons = pad.buttons;
  const horizontal = Number(!!buttons[15]?.pressed) - Number(!!buttons[14]?.pressed);
  const vertical = Number(!!buttons[13]?.pressed) - Number(!!buttons[12]?.pressed);
  if (vertical) return vertical < 0 ? 'up' : 'down';
  if (horizontal) return horizontal < 0 ? 'left' : 'right';
  if ([12, 13, 14, 15].some(index => buttons[index]?.pressed)) return;

  const [x = 0, y = 0] = pad.axes;
  const threshold = held || waiting ? 0.38 : 0.6;
  if (Math.max(Math.abs(x), Math.abs(y)) <= threshold) return;
  if (held) {
    const [hx, hy] = menuDirections[held];
    const target = x * hx + y * hy, across = Math.abs(x * hy + y * hx);
    if (target > threshold && across < target + 0.12) return held;
  }
  return Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down');
}

export class MenuPanel {
  private static owners = new WeakMap<HTMLElement, MenuPanel>();
  root: HTMLDivElement; private body: HTMLDivElement; private tabsEl: HTMLDivElement; private tab = 0; private sel = 0; private items: Item[] = []; private rows: HTMLDivElement[] = [];
  private raf = 0; private padPrev: boolean[] = []; private lastPad?: number;
  private heldDirection?: MenuDirection;
  private repeatAt = 0;
  private waitForNeutral = false;
  private content?: MenuContent; closed = false;
  private browseRows = false;
  private tabResize?: ResizeObserver;
  private captureMessage?: string; private cancelCapture?: () => void;
  private recordingPad = false;
  private foot!: HTMLDivElement; private dev: GlyphDevice = 'kbm';
  constructor(parent: HTMLElement, private o: MenuOpts) {
    // Replacements own the same modal slot; a discarded panel must not retain
    // a key listener or controller poll underneath its successor.
    MenuPanel.owners.get(parent)?.close(); MenuPanel.owners.set(parent, this);
    ensureTheme();
    const r = this.root = document.createElement('div'); r.className = 'menu bh-overlay'; if (o.id) r.id = o.id;
    if (o.nativeControls) r.classList.add('bh-native-controls');
    const title = o.ownerLabel ? o.ownerLabel + ' · ' + o.title : o.title;
    r.setAttribute('role', 'dialog'); r.setAttribute('aria-label', title); r.setAttribute('aria-modal', 'true');
    const box = document.createElement('div'); box.className = 'bh-panel'; box.style.width = o.wide ? 'min(1000px, 92vw)' : 'min(660px, 92vw)';
    const parch = document.createElement('div'); parch.className = 'bh-parch'; parch.style.flex = '1 1 auto';
    const h = document.createElement('div'); h.className = 'bh-title'; h.innerHTML = illuminated(title);
    const rule = document.createElement('div'); rule.className = 'bh-rule';
    this.tabsEl = document.createElement('div'); this.tabsEl.className = 'bh-tabs';
    this.body = document.createElement('div'); this.body.className = 'bh-body';
    this.foot = document.createElement('div'); this.foot.className = 'bh-foot';
    parch.append(h, rule, this.tabsEl, this.body); box.append(parch, this.foot); addCorners(box, (o.title.length * 31) % 97 + 3); r.appendChild(box); parent.appendChild(r);
    const pad = this.menuPad();
    this.primePad(pad);
    if (pad) this.dev = padTypeOf(pad.id);
    r.addEventListener('mousemove', () => this.setDev('kbm'));
    if (o.tabs.length > 1 && typeof ResizeObserver !== 'undefined') {
      this.tabResize = new ResizeObserver(() => this.revealTab());
    }
    this.render(); this.paintFoot(); this.focusSetting(); window.addEventListener('keydown', this.onKey, true); this.raf = requestAnimationFrame(this.pollPad);
  }
  private setDev(d: GlyphDevice) {
    if (d === this.dev) return;
    this.dev = d; this.content?.setControllerActive?.(d !== 'kbm'); this.paintFoot();
  }
  private paintFoot() {
    if (this.captureMessage) {
      this.foot.textContent = this.captureMessage;
      if (this.cancelCapture) {
        const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'mobile-menu-back bh-cancel-rebind';
        cancel.textContent = 'Cancel rebinding';
        cancel.onmousedown = e => e.stopPropagation();
        cancel.onclick = () => this.cancelCapture?.();
        this.foot.append(cancel);
        return;
      }
    } else if (this.o.footer) this.foot.textContent = this.o.footer;
    else if (isTouchEnvironment() && this.dev === 'kbm') {
      this.foot.textContent = this.o.nativeControls ? 'Tap − / + to adjust · Swipe to scroll'
        : this.content ? 'Tap an item · Swipe to scroll' : 'Tap a row · Swipe to scroll';
    } else {
      const pageAction = this.content?.pageBy ? 'Pages' : this.browseRows ? 'Scroll' : undefined;
      this.foot.innerHTML = promptBar(this.dev, this.o.tabs.length > 1, [], pageAction);
    }
    if (isTouchEnvironment() && this.o.onBack) { const back = document.createElement('button'); back.type = 'button'; back.className = 'mobile-menu-back'; back.textContent = 'Back'; back.onclick = event => { event.stopPropagation(); this.back(); }; this.foot.append(back); }
  }
  setCapture(message?: string, cancel?: () => void, recordingPad = true) {
    this.captureMessage = message;
    this.cancelCapture = cancel;
    this.recordingPad = !!cancel && recordingPad;
    this.paintFoot();
    if (cancel) {
      if (recordingPad) this.foot.querySelector('button')?.focus({ preventScroll: true });
    }
    else {
      this.primePad(this.menuPad());
      this.focusSetting();
    }
  }
  refresh() { if (!this.closed) { if (this.content) this.content.refresh(); else this.render(); } }
  setTab(i: number) { if (this.cancelCapture) return; this.captureMessage = undefined; this.tab = (i + this.o.tabs.length) % this.o.tabs.length; this.sel = 0; this.primePad(this.menuPad()); this.o.sound?.(this.o.id === 'character-inventory' ? 'ui.page' : 'ui.tab'); this.render(); this.paintFoot(); this.focusSetting(); this.body.classList.remove('turn'); void this.body.offsetWidth; this.body.classList.add('turn'); }
  private revealTab() {
    if (!this.closed) this.tabsEl.children[this.tab]?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }
  private render() {
    const active = this.o.nativeControls ? document.activeElement as HTMLElement | null : null;
    const control = active && this.root.contains(active) ? active.dataset.menuControl : undefined;
    this.tabResize?.disconnect();
    this.tabsEl.innerHTML = '';
    if (this.o.tabs.length > 1) this.o.tabs.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('aria-pressed', String(i === this.tab));
      b.textContent = t.name; b.dataset.tab = t.name; b.className = 'bh-tab' + (i === this.tab ? ' on' : ''); b.onclick = () => this.setTab(i); this.tabsEl.appendChild(b);
    });
    // A late web font or a rotation can change the strip width after selection.
    if (this.o.tabs.length > 1) {
      this.revealTab();
      if (this.tabResize) {
        this.tabResize.observe(this.tabsEl);
        for (const button of this.tabsEl.children) this.tabResize.observe(button);
      }
    }
    const tab = this.o.tabs[this.tab]; this.body.innerHTML = ''; this.rows = [];
    this.content = tab.content;
    if (this.content) {
      this.items = []; this.body.scrollTop = 0; this.content.mount(this.body);
      this.content.setControllerActive?.(this.dev !== 'kbm');
      return;
    }
    this.items = tab.items();
    this.browseRows = !!this.o.browseRows || this.items.every(item => item.kind === 'text');
    this.sel = Math.max(0, Math.min(this.items.length - 1, this.sel));
    this.items.forEach((it, i) => {
      const row = document.createElement('div'); row.dataset.label = it.label; if (it.kind === 'button' && it.id) row.dataset.id = it.id; row.className = 'bh-row' + (it.kind === 'text' ? ' text' : '');
      const l = document.createElement('div'); l.className = 'l'; const v = document.createElement('div'); v.className = 'v';
      const visibleDetail = it.kind === 'button' && (it.detail || (this.browseRows && it.hint));
      if (visibleDetail) {
        const title = document.createElement('span'); title.textContent = it.label;
        const detail = document.createElement('div'); detail.className = 'bh-detail'; detail.textContent = visibleDetail;
        l.append(title, detail); row.classList.add('with-detail');
      } else l.textContent = it.label;
      if ('icon' in it && it.icon) {
        const ic = document.createElement('div'); ic.className = 'bh-icon'; ic.style.cssText += it.icon;
        ic.setAttribute('aria-hidden', 'true');
        const wrap = document.createElement('div'); wrap.style.display = 'flex'; wrap.style.alignItems = 'center'; wrap.append(ic, l);
        row.append(wrap);
      } else row.append(l);
      if (it.kind === 'text') { if (it.body) v.textContent = it.body; }
      else if (it.kind === 'toggle') v.textContent = it.get() ? 'On' : 'Off';
      else if (it.kind === 'slider') { const f = (it.get() - it.min) / (it.max - it.min); v.innerHTML = `<span style="display:inline-block;width:140px;height:6px;background:#6a4a26;border-radius:3px;box-shadow:inset 0 1px 2px #000;vertical-align:middle;margin-right:10px"><span style="display:block;height:6px;border-radius:3px;width:${(f * 100).toFixed(0)}%;background:linear-gradient(90deg,#7a1a0e,#e08a2a)"></span></span>${it.fmt ? it.fmt(it.get()) : it.get().toFixed(2)}`; }
      else if (it.kind === 'choice') v.textContent = '◂ ' + (it.options.find(x => x.v === it.get())?.label ?? it.get()) + ' ▸';
      else if (it.kind === 'bind') v.textContent = it.value();
      if (it.disabled) row.classList.add('disabled');
      if ('hint' in it && it.hint) row.title = it.hint;
      if (this.o.nativeControls && it.kind !== 'text') this.renderSetting(row, v, it, i);
      else row.append(v);
      if (!this.o.nativeControls) {
        if (it.kind !== 'text') {
          row.setAttribute('role', 'button');
          row.setAttribute('aria-disabled', String(!!it.disabled));
          if (it.kind === 'toggle') row.setAttribute('aria-pressed', String(it.get()));
        } else if (this.browseRows) {
          row.setAttribute('role', 'group');
          row.setAttribute('aria-label', [it.label, it.body].filter(Boolean).join('. '));
        }
        row.onfocus = () => { if (this.sel !== i && !this.skipRow(i)) this.focus(i); };
      }
      row.onmouseenter = () => { if (!this.skipRow(i) && !this.o.nativeControls && it.kind !== 'text' && !it.disabled) this.focus(i, false); };
      row.onclick = () => { if (this.cancelCapture || this.skipRow(i)) return; this.focus(i); this.focusSetting(); this.activate(0); };
      this.body.appendChild(row); this.rows.push(row);
    });
    if (this.skipRow(this.sel)) this.move(1, true);
    this.paint(true);
    if (control) this.focusSetting(control);
  }
  private renderSetting(row: HTMLElement, value: HTMLElement, item: Item, index: number) {
    const makeButton = (text: string, label: string, control: string, direction: number) => {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = text;
      button.className = 'bh-setting-control'; button.disabled = !!item.disabled;
      button.dataset.menuControl = control; button.setAttribute('aria-label', label);
      button.onfocus = () => this.focus(index);
      button.onclick = event => { event.stopPropagation(); if (!this.cancelCapture) { this.focus(index); this.focusSetting(control); this.activate(direction); } };
      return button;
    };
    if (item.kind === 'slider' || item.kind === 'choice') {
      const current = item.kind === 'slider' ? item.fmt?.(item.get()) ?? item.get().toFixed(2) : item.options.find(option => option.v === item.get())?.label ?? item.get();
      const backward = item.kind === 'slider' ? 'Decrease' : 'Previous';
      const forward = item.kind === 'slider' ? 'Increase' : 'Next';
      value.setAttribute('role', 'group'); value.setAttribute('aria-label', item.label);
      value.classList.add('bh-setting-value');
      const readout = document.createElement('span'); readout.textContent = current;
      value.replaceChildren(
        makeButton('−', `${backward} ${item.label} (current: ${current})`, 'minus', -1),
        readout,
        makeButton('+', `${forward} ${item.label} (current: ${current})`, 'plus', 1),
      );
    } else {
      const displayed = value.textContent;
      const label = item.kind === 'bind' ? `Rebind ${item.label} (current: ${displayed})` : item.label;
      const button = makeButton(displayed || item.label, label, 'action', 0);
      if (item.kind === 'toggle') button.setAttribute('aria-pressed', String(item.get()));
      if (item.kind === 'button' && !item.detail && !item.icon) {
        button.classList.add('bh-setting-action');
        row.replaceChildren(button);
        return;
      }
      value.replaceChildren(button);
    }
    row.append(value);
  }
  private focusSetting(control?: string) {
    if (!this.o.nativeControls || this.cancelCapture) return;
    const row = this.rows[this.sel];
    const target = control ? row?.querySelector<HTMLButtonElement>(`[data-menu-control="${control}"]:enabled`) : undefined;
    (target ?? row?.querySelector<HTMLButtonElement>('button:enabled'))?.focus({ preventScroll: true });
  }
  private paint(focus: boolean) {
    this.rows.forEach((row, i) => {
      const selected = i === this.sel && !this.skipRow(i);
      row.classList.toggle('sel', selected);
      if (!this.o.nativeControls) row.tabIndex = selected ? 0 : -1;
      if (!selected || !focus) return;
      if (!this.o.nativeControls) row.focus({ preventScroll: true });
      row.scrollIntoView({ block: 'nearest' });
    });
  }
  private focus(i: number, focus = true) { if (this.closed) return; if (i !== this.sel) this.o.sound?.('ui.hover'); this.sel = i; this.paint(focus); }
  private skipRow(i: number) { return !this.browseRows && (this.items[i]?.kind === 'text' || !!this.items[i]?.disabled); }
  private move(d: number, silent = false) { const n = this.items.length; if (!n) return; let i = this.sel; for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!this.skipRow(i)) break; } if (this.skipRow(i)) return; if (silent) { this.sel = i; return; } this.focus(i); this.focusSetting(); }
  /** dir: 0 = confirm, ±1 = left/right */
  private activate(dir: number) {
    if (this.closed) return;
    const it = this.items[this.sel]; if (!it || it.kind === 'text') return;
    if (it.disabled) { if (dir === 0) this.o.sound?.('ui.error'); return; }
    if (it.kind === 'button') { if (dir === 0 && !it.disabled) { this.o.sound?.('ui.confirm'); it.action(); } else if (it.disabled && dir === 0) this.o.sound?.('ui.error'); return; }
    if (it.kind === 'toggle') { if (dir === 0 || dir) { it.set(!it.get()); this.o.sound?.('ui.toggle'); } }
    else if (it.kind === 'slider') { const d = dir === 0 ? 1 : dir; let v = Math.round((it.get() + d * it.step) / it.step) * it.step; if (dir === 0 && v > it.max) v = it.min; it.set(Math.max(it.min, Math.min(it.max, +v.toFixed(4)))); this.o.sound?.('ui.click'); }
    else if (it.kind === 'choice') { const i = it.options.findIndex(x => x.v === it.get()); const n = it.options.length; it.set(it.options[(i + (dir === 0 ? 1 : dir) + n) % n].v); this.o.sound?.('ui.click'); }
    else if (it.kind === 'bind') { if (dir === 0) { this.o.sound?.('ui.rebind'); it.action(); } return; }
    this.render();
  }
  private moveInput(x: number, y: number) {
    if (this.content) this.content.move(x, y);
    else if (y) this.move(y);
    else this.activate(x);
  }
  private confirm() { if (this.content) this.content.confirm(); else this.activate(0); }
  private pageList(direction: number) {
    if (this.content) { this.content.pageBy?.(direction); return; }
    const previous = this.body.scrollTop;
    this.body.scrollTop += direction * Math.max(44, this.body.clientHeight * .8);
    if (this.body.scrollTop === previous) return;
    // Keep focus in the new viewport. A page turn must not leave an
    // off-screen purchase selected behind the text being read.
    const bounds = this.body.getBoundingClientRect();
    const next = this.rows.findIndex((row, index) => {
      const rect = row.getBoundingClientRect();
      return !this.skipRow(index) && rect.bottom > bounds.top && rect.top < bounds.bottom;
    });
    if (next >= 0) {
      this.focus(next, false);
      if (this.o.nativeControls) this.focusSetting();
      else this.rows[next].focus({ preventScroll: true });
    }
  }
  back(controller = false) { if (this.closed) return; if (this.cancelCapture) { this.cancelCapture(); return; } this.o.sound?.('ui.back'); if (!this.content?.back?.(controller)) this.o.onBack?.(controller); }
  private onKey = (e: KeyboardEvent) => {
    if (this.closed) return; const c = e.code;
    if (c === 'Tab') {
      e.stopImmediatePropagation();
      const controls = 'button:enabled,input:enabled,textarea:enabled,select:enabled,[tabindex="0"]';
      const buttons = [...this.root.querySelectorAll<HTMLElement>(this.cancelCapture ? '.bh-cancel-rebind' : controls)]
        .filter(control => control.tabIndex >= 0 && control.getClientRects().length);
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (buttons.length && (at < 0 || (e.shiftKey ? at === 0 : at === buttons.length - 1))) {
        e.preventDefault(); buttons[e.shiftKey ? buttons.length - 1 : 0].focus();
      }
      return;
    }
    if (this.cancelCapture) return;
    if ((c === 'Enter' || c === 'Space') && typeof HTMLButtonElement !== 'undefined' && e.target instanceof HTMLButtonElement
        && this.root.contains(e.target) && (this.o.nativeControls || e.target.matches('.bh-tab,.mobile-menu-back'))) {
      if (e.repeat) e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (this.content && (e.altKey || e.metaKey || e.ctrlKey)) return;
    if (this.content && e.isComposing) return;
    if (this.content && e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable="true"]')) {
      this.setDev('kbm');
      // Select arrows and text editing stay native. Menu shortcuts only
      // take precedence on closed list selectors, never within typed text.
      if (e.target.matches('input[type=search]') && c === 'Enter' && this.content.key?.(e)) {
        e.preventDefault(); e.stopImmediatePropagation(); return;
      }
      if (!e.target.matches('select') || !['KeyP', 'Backspace', 'KeyQ', 'KeyE'].includes(c)) return;
    }
    if (!this.content && (c === 'PageDown' || c === 'PageUp')) {
      e.preventDefault(); e.stopImmediatePropagation(); this.setDev('kbm'); this.pageList(c === 'PageDown' ? 1 : -1); return;
    }
    const customKey = this.content?.key?.(e);
    const used = customKey || ['ArrowDown', 'KeyS', 'ArrowUp', 'KeyW', 'ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD', 'Enter', 'Space', 'Backspace', 'KeyP'].includes(c) || (this.o.tabs.length > 1 && ['KeyQ', 'KeyE'].includes(c));
    if (!used) return;
    // Consume before navigating: callbacks can close this panel and install a
    // new listener, which must never receive the same press.
    e.preventDefault(); e.stopImmediatePropagation(); this.setDev('kbm');
    if (customKey) return;
    if (c === 'ArrowDown' || c === 'KeyS') this.moveInput(0, 1); else if (c === 'ArrowUp' || c === 'KeyW') this.moveInput(0, -1);
    else if (c === 'ArrowLeft' || c === 'KeyA') this.moveInput(-1, 0); else if (c === 'ArrowRight' || c === 'KeyD') this.moveInput(1, 0);
    else if ((c === 'Enter' || c === 'Space') && !e.repeat) this.confirm(); else if ((c === 'KeyP' || c === 'Backspace') && !e.repeat) this.back();
    else if (c === 'KeyQ' && this.o.tabs.length > 1) this.setTab(this.tab - 1); else if (c === 'KeyE' && this.o.tabs.length > 1) this.setTab(this.tab + 1);
  };
  private menuPad() {
    const pads = [...(navigator.getGamepads?.() ?? [])], index = this.o.padIndex?.(), excluded = this.o.excludePadIndex?.();
    return pads.find(p => p?.connected && p.index !== excluded && (!this.o.padIndex || p.index === index));
  }
  private primePad(pad: Gamepad | null | undefined) {
    this.lastPad = pad?.index;
    this.padPrev = pad?.buttons.map(button => button.pressed) ?? [];
    this.heldDirection = undefined;
    this.waitForNeutral = !!pad && !!menuDirection(pad);
  }

  private movePad(pad: Gamepad, time: number) {
    const direction = menuDirection(pad, this.heldDirection, this.waitForNeutral);
    if (!direction) {
      this.waitForNeutral = false; this.heldDirection = undefined;
      return;
    }
    if (this.waitForNeutral) return;
    const changed = direction !== this.heldDirection;
    if (!changed && time < this.repeatAt) return;
    this.heldDirection = direction;
    this.repeatAt = time + (changed ? 320 : 120);
    const [x, y] = menuDirections[direction];
    this.moveInput(x, y);
  }

  private pollPad = (time: number) => {
    if (this.closed) return;
    const pad = this.menuPad();
    if (pad?.index !== this.lastPad) {
      this.primePad(pad);
      if (!pad) this.setDev('kbm');
    }
    if (pad) {
      const buttons = pad.buttons.map(button => button.pressed);
      const edge = (index: number) => buttons[index] && !this.padPrev[index];
      const active = buttons.some((pressed, index) => pressed && !this.padPrev[index]) || menuDirection(pad);
      if (active && !this.cancelCapture) this.setDev(padTypeOf(pad.id));
      const back = edge(1), start = edge(9), confirm = edge(0);
      const previousTab = edge(4), nextTab = edge(5), previousPage = edge(6), nextPage = edge(7);
      this.padPrev = buttons;
      if (this.cancelCapture) {
        if (start || (back && !this.recordingPad)) this.cancelCapture();
      } else {
        if (back || start) this.back(!!back && !start);
        else if ((previousTab || nextTab) && this.o.tabs.length > 1) this.setTab(this.tab + (nextTab ? 1 : -1));
        else if (previousPage || nextPage) this.pageList(nextPage ? 1 : -1);
        else if (confirm) this.confirm();
        else this.movePad(pad, time);
      }
    }
    if (!this.closed) this.raf = requestAnimationFrame(this.pollPad);
  };
  close() { if (this.closed) return; this.closed = true; this.tabResize?.disconnect(); cancelAnimationFrame(this.raf); window.removeEventListener('keydown', this.onKey, true); this.root.remove(); this.o.onDispose?.(); }
}
