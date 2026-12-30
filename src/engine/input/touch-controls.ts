import { defaultTouchOptions, isTouchEnvironment, loadTouchOptions, saveTouchOptions, sanitizeTouchOptions, touchInput, touchStickResponse, type TouchOptions } from './mobile-input';
import type { ActionId } from './actions';
import { TouchControllerVisibility } from './touch-visibility';
import './touch-controls.css';

type TouchButton = { action: ActionId; label: string; className?: string; extra?: boolean };
type StickPointer = { id: number; x: number; y: number; radius: number };
const INPUT_OVERLAYS = '.menu, #map-overlay, .coop-picker';
const BUTTONS: TouchButton[] = [
  { action: 'attackLight', label: 'Attack', className: 'attack' }, { action: 'attackHeavy', label: 'Heavy', className: 'heavy' },
  { action: 'dodge', label: 'Dodge', className: 'dodge' }, { action: 'jump', label: 'Jump', className: 'jump' },
  { action: 'block', label: 'Block', className: 'block' }, { action: 'interact', label: 'Interact', className: 'interact' },
  { action: 'ability1', label: 'Skill 1', className: 'ability1' }, { action: 'ability2', label: 'Skill 2', className: 'ability2' },
  { action: 'ultimate', label: 'Ultimate', className: 'ultimate' }, { action: 'lockOn', label: 'Lock', className: 'lock' },
  { action: 'consumableUse', label: 'Use item', className: 'use' }, { action: 'cycleMode', label: 'Weapon', className: 'weapon' },
  { action: 'sprint', label: 'Sprint', className: 'sprint' }, { action: 'pause', label: 'Menu', className: 'pause' },
  { action: 'map', label: 'Map', className: 'map' },
  { action: 'execution', label: 'Execute', extra: true },
  { action: 'reload', label: 'Reload', className: 'reload' }, { action: 'altFire', label: 'Alt attack', extra: true },
  { action: 'consumableCycle', label: 'Next item', extra: true }, { action: 'quickMelee', label: 'Melee', extra: true },
  { action: 'swapInMode', label: 'Swap', extra: true }, { action: 'companionRadial', label: 'Orders', extra: true },
  { action: 'weaponRadial', label: 'Weapons', extra: true }, { action: 'pingMarker', label: 'Ping', extra: true },
  { action: 'codex', label: 'Codex', extra: true },
];
export class TouchControls {
  readonly root: HTMLDivElement; options = loadTouchOptions();
  private stick: HTMLDivElement; private thumb: HTMLDivElement; private movement?: StickPointer;
  private cameraStick?: { base: HTMLDivElement; thumb: HTMLDivElement; pointer?: StickPointer };
  private looking = new Map<number, [x: number, y: number, world: boolean]>();
  private primaryPointers = new Set<number>(); private activePointers = new Set<number>();
  private captures = new Map<number, HTMLElement>();
  private buttonElements = new Map<ActionId, HTMLButtonElement>(); private extras: HTMLDivElement;
  private raf = 0; private lastRepeat = 0; private lastMode = ''; private context = ''; private closed = false; private paused = false;
  private controllerVisibility = new TouchControllerVisibility(); private visibilityButton: HTMLButtonElement;
  private menuObserver: MutationObserver;
  constructor(private canvas: HTMLCanvasElement) {
    touchInput.setSuspended(false); touchInput.clear();
    const r = this.root = document.createElement('div'); r.id = 'mobile-controls'; r.setAttribute('aria-label', 'Touch game controls');
    this.stick = document.createElement('div'); this.stick.className = 'mobile-stick'; this.stick.setAttribute('aria-label', 'Movement joystick');
    this.thumb = document.createElement('div'); this.thumb.className = 'mobile-thumb'; this.stick.append(this.thumb); r.append(this.stick);
    if (document.documentElement.classList.contains('barbelo-android')) {
      r.classList.add('android-dual-stick');
      const base = document.createElement('div'), thumb = document.createElement('div');
      base.className = 'mobile-look-stick'; base.setAttribute('aria-label', 'Look joystick');
      thumb.className = 'mobile-look-thumb'; base.append(thumb); r.append(base);
      this.cameraStick = { base, thumb };
    }
    this.extras = document.createElement('div'); this.extras.className = 'mobile-extras'; this.extras.hidden = true;
    for (const def of BUTTONS) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.action = def.action;
      button.className = `mobile-button ${def.extra ? 'extra' : def.className ?? ''}`; button.textContent = def.label; button.setAttribute('aria-label', def.label);
      button.addEventListener('pointerdown', e => this.press(e, def.action));
      button.addEventListener('pointermove', this.movePointer); button.addEventListener('pointerup', this.releasePointer);
      button.addEventListener('pointercancel', this.releasePointer); button.addEventListener('lostpointercapture', this.releasePointer);
      button.addEventListener('click', e => e.preventDefault());
      button.hidden = def.action === 'reload';
      this.buttonElements.set(def.action, button); (def.extra ? this.extras : r).append(button);
    }
    const more = document.createElement('button'); more.type = 'button'; more.className = 'mobile-button more'; more.textContent = 'More';
    const toggleMore = () => {
      if (this.unavailable()) return;
      const expand = !!this.extras.hidden; this.clear(); this.extras.hidden = !expand; this.root.classList.toggle('expanded', expand);
    };
    more.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation(); toggleMore();
    });
    more.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (e.detail === 0) toggleMore(); }); r.append(more, this.extras);
    const visibility = this.visibilityButton = document.createElement('button'); visibility.type = 'button'; visibility.className = 'mobile-touch-toggle';
    visibility.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation(); this.toggleVisibility();
    });
    visibility.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (e.detail === 0) this.toggleVisibility(); });
    r.append(visibility); document.body.append(r); this.applyOptions(); this.canvas.style.touchAction = 'none';
    window.addEventListener('pointerdown', this.beginCanvasPointer, { passive: false });
    window.addEventListener('pointermove', this.movePointer, { passive: false });
    window.addEventListener('pointerup', this.releasePointer); window.addEventListener('pointercancel', this.releasePointer);
    window.addEventListener('blur', this.clear); document.addEventListener('visibilitychange', this.onVisibility);
    if (this.cameraStick) window.addEventListener('resize', this.clear);
    window.addEventListener('barbelo-touch-options', this.onOptions); window.addEventListener('barbelo-mobile-lifecycle', this.onLifecycle);
    window.addEventListener('gamepadconnected', this.onControllerChange); window.addEventListener('gamepaddisconnected', this.onControllerChange);
    window.addEventListener('lostpointercapture', this.releasePointer); window.addEventListener('pagehide', this.clear); window.addEventListener('pageshow', this.onVisibility);
    // Menus may open/close between rendered frames. Clear immediately on opening
    // so a held attack or queued pulse cannot survive that brief menu interval.
    this.menuObserver = new MutationObserver(records => {
      const opened = records.some(r => [...r.addedNodes].some(n => n instanceof Element && (n.matches(INPUT_OVERLAYS) || n.querySelector(INPUT_OVERLAYS))));
      if (opened || document.querySelector(INPUT_OVERLAYS)) this.clear();
      this.refreshVisibility();
    });
    this.menuObserver.observe(document.body, { childList: true, subtree: true });
    this.refreshVisibility(); this.raf = requestAnimationFrame(this.frame); (window as any).__BARBELO_TOUCH__ = this;
  }
  private applyOptions() {
    touchInput.setLookInversion(this.cameraStick ? this.options : undefined);
    this.root.style.setProperty('--touch-scale', String(this.options.scale)); this.root.style.setProperty('--touch-opacity', String(this.options.opacity));
    this.root.classList.toggle('left-handed', this.options.leftHanded);
  }
  private onOptions = (event: Event) => {
    const next = sanitizeTouchOptions((event as CustomEvent<TouchOptions>).detail);
    if (next.showWithController !== this.options.showWithController) this.controllerVisibility.resetChoice();
    this.options = next; this.clear(); this.applyOptions(); this.refreshVisibility();
  };
  private onLifecycle = (event: Event) => { this.paused = !!(event as CustomEvent<{ paused: boolean }>).detail?.paused; this.clear(); this.refreshVisibility(); };
  private onVisibility = () => { this.clear(); this.refreshVisibility(); };
  private onControllerChange = () => { this.clear(); this.refreshVisibility(); };
  private refreshVisibility() {
    if (this.closed) return;
    // Native Android's exclusive Gamepad API backend is populated at launch and
    // hotplug. Poll again on resume instead of trusting stale activeDevice flags.
    try { this.controllerVisibility.update(navigator.getGamepads?.() ?? []); } catch { /* preserve last known choice if the browser denies enumeration */ }
    const game = (window as any).__game, hub = (window as any).__hub;
    const context = document.querySelector(INPUT_OVERLAYS) || !game && !hub ? 'menu' : hub && !game ? 'archive' : 'game';
    const hide = this.paused || document.hidden || context === 'menu';
    const minimized = !this.controllerVisibility.shown(this.options.showWithController);
    if (!!this.root.hidden !== hide || this.root.classList.contains('minimized') !== minimized || this.context !== context) this.clear();
    this.root.hidden = hide; this.root.classList.toggle('minimized', minimized); this.context = context; this.root.dataset.context = context;
    this.visibilityButton.hidden = !this.controllerVisibility.connected;
    const label = minimized ? 'Show Touch Controls' : 'Hide Touch Controls';
    if (this.visibilityButton.textContent !== label) this.visibilityButton.textContent = label;
    this.visibilityButton.setAttribute('aria-expanded', String(!minimized));
    touchInput.setSuspended(hide || minimized);
  }
  private toggleVisibility() {
    if (this.closed || this.paused || document.hidden || this.root.hidden || document.querySelector(INPUT_OVERLAYS)) return;
    this.clear(); this.controllerVisibility.toggle(this.options.showWithController); this.refreshVisibility();
  }
  private unavailable() { return this.closed || this.paused || document.hidden || !!this.root.hidden || this.root.classList.contains('minimized') || !!document.querySelector(INPUT_OVERLAYS); }
  private clear = () => {
    const captures = [...this.captures]; this.captures.clear();
    touchInput.clear(); this.looking.clear(); this.primaryPointers.clear(); this.activePointers.clear(); this.resetMovementStick(); this.resetLookStick();
    this.lastRepeat = 0; this.extras.hidden = true; this.root.classList.remove('expanded');
    this.root.querySelectorAll('.held').forEach(e => e.classList.remove('held'));
    for (const [pointer, element] of captures) if (element.hasPointerCapture(pointer)) element.releasePointerCapture(pointer);
  };
  private press(event: PointerEvent, action: ActionId) {
    if (this.unavailable() || event.pointerType === 'mouse' && event.button !== 0) return;
    if (action === 'pause' || action === 'map' || action === 'codex') {
      event.preventDefault(); event.stopPropagation(); this.clear(); touchInput.pulse(action); return;
    }
    event.preventDefault(); event.stopPropagation(); (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.captures.set(event.pointerId, event.currentTarget as HTMLElement);
    this.activePointers.add(event.pointerId); touchInput.hold(action, event.pointerId); (event.currentTarget as HTMLElement).classList.add('held');
    if (action === 'attackLight') { if (!this.primaryPointers.size) this.lastRepeat = performance.now(); this.primaryPointers.add(event.pointerId); }
    if (['attackLight', 'attackHeavy', 'weaponRadial', 'companionRadial'].includes(action)) this.looking.set(event.pointerId, [event.clientX, event.clientY, false]);
  }
  private resetMovementStick() {
    this.movement = undefined;
    this.stick.classList.remove('engaged'); this.thumb.style.transform = '';
    this.stick.style.left = this.stick.style.top = this.stick.style.right = this.stick.style.bottom = '';
  }
  private resetLookStick() {
    const look = this.cameraStick; if (!look) return;
    look.pointer = undefined; look.thumb.style.transform = ''; look.base.classList.remove('engaged');
    touchInput.releaseLookStick();
  }
  private beginCanvasPointer = (event: PointerEvent) => {
    if (this.unavailable() || this.context === 'menu' || event.pointerType !== 'touch' && event.pointerType !== 'pen' || (event.target as Element)?.closest(`${INPUT_OVERLAYS},button,#mobile-controls`)) return;
    const look = this.cameraStick;
    if (event.target !== this.canvas || look && !this.extras.hidden) return;
    const rect = look?.base.getBoundingClientRect();
    const lookX = rect ? rect.x + rect.width / 2 : 0, lookY = rect ? rect.y + rect.height / 2 : 0;
    const onLookStick = !!rect?.width && Math.hypot(event.clientX - lookX, event.clientY - lookY) <= rect.width * .55;
    if (onLookStick && look?.pointer) return;
    event.preventDefault(); this.canvas.setPointerCapture(event.pointerId);
    this.captures.set(event.pointerId, this.canvas);
    touchInput.addLook(0, 0);
    this.activePointers.add(event.pointerId);
    if (onLookStick && look && rect) {
      look.pointer = { id: event.pointerId, x: lookX, y: lookY, radius: Math.max(1, (rect.width - look.thumb.getBoundingClientRect().width) / 2) };
      look.base.classList.add('engaged'); this.movePointer(event); return;
    }
    const leftSide = this.options.leftHanded ? event.clientX > innerWidth * .55 : event.clientX < innerWidth * .45;
    if (leftSide && event.clientY > innerHeight * .25 && !this.movement) {
      const moveRect = this.stick.getBoundingClientRect();
      const radius = Math.max(1, (moveRect.width - this.thumb.getBoundingClientRect().width) / 2);
      let x = moveRect.x + moveRect.width / 2, y = moveRect.y + moveRect.height / 2;
      if (this.options.floatingStick) {
        x = event.clientX; y = event.clientY; this.stick.style.left = `${x - moveRect.width / 2}px`;
        this.stick.style.top = `${y - moveRect.height / 2}px`; this.stick.style.right = this.stick.style.bottom = 'auto';
      }
      this.movement = { id: event.pointerId, x, y, radius };
      this.stick.classList.add('engaged');
      this.movePointer(event);
    } else if (!look || !leftSide) this.looking.set(event.pointerId, [event.clientX, event.clientY, true]);
  };
  private movePointer = (event: PointerEvent) => {
    if (!this.activePointers.has(event.pointerId)) return;
    event.preventDefault();
    const look = this.cameraStick, move = this.movement;
    const aimPointer = look?.pointer;
    const pointer = move?.id === event.pointerId ? move : aimPointer?.id === event.pointerId ? aimPointer : undefined;
    if (pointer) {
      const x = (event.clientX - pointer.x) / pointer.radius, y = (event.clientY - pointer.y) / pointer.radius;
      const magnitude = Math.hypot(x, y), visualScale = pointer.radius / Math.max(1, magnitude);
      const isLook = pointer === aimPointer && !!look;
      (isLook ? look.thumb : this.thumb).style.transform = `translate(${x * visualScale}px,${y * visualScale}px)`;
      if (isLook) touchInput.setLookStick(touchStickResponse(x, y, .11, 1.65), this.options);
      else {
        const [mx, my] = look ? touchStickResponse(x, y, .12, 1.1, .92) : [x, y];
        touchInput.setMove(mx, -my);
        if (this.options.autoSprint) {
          if (magnitude > .95) touchInput.hold('sprint', event.pointerId);
          else touchInput.releaseAction('sprint', event.pointerId, true);
        }
      }
      return;
    }
    const previous = this.looking.get(event.pointerId); if (!previous) return;
    this.looking.set(event.pointerId, [event.clientX, event.clientY, previous[2]]);
    const player = (window as any).__game?.sim?.player;
    const aiming = !!player?.aiming || !!player && player.mode !== 'melee' && touchInput.heldAction('attackHeavy');
    const speed = this.options.sensitivity * (aiming ? this.options.aimSensitivity : 1) * Math.PI / Math.max(320, innerHeight);
    touchInput.addLook((event.clientX - previous[0]) * speed, (event.clientY - previous[1]) * speed, !!look && previous[2]);
  };
  private releasePointer = (event: PointerEvent) => {
    if (!this.activePointers.has(event.pointerId)) return;
    touchInput.release(event.pointerId, event.type === 'pointercancel' || event.type === 'lostpointercapture');
    this.primaryPointers.delete(event.pointerId); this.looking.delete(event.pointerId); this.activePointers.delete(event.pointerId);
    const element = this.captures.get(event.pointerId); this.captures.delete(event.pointerId);
    if (element && ![...this.captures.values()].includes(element)) element.classList.remove('held');
    if (element?.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    if (event.pointerId === this.movement?.id) { touchInput.setMove(0, 0); this.resetMovementStick(); }
    if (event.pointerId === this.cameraStick?.pointer?.id) this.resetLookStick();
  };
  private frame = (time: number) => {
    if (this.closed) return;
    const game = (window as any).__game; this.refreshVisibility();
    const mode = game?.sim?.player?.mode ?? 'melee';
    if (mode !== this.lastMode) {
      this.lastMode = mode;
      this.buttonElements.get('reload')!.hidden = mode !== 'gun';
      this.buttonElements.get('lockOn')!.hidden = mode === 'gun';
      const primary = this.buttonElements.get('attackLight')!, heavy = this.buttonElements.get('attackHeavy')!;
      primary.textContent = mode === 'melee' ? 'Attack' : mode === 'magic' ? 'Cast' : 'Fire';
      heavy.textContent = mode === 'melee' ? 'Heavy' : 'Aim';
      primary.setAttribute('aria-label', primary.textContent);
      heavy.setAttribute('aria-label', heavy.textContent);
    }
    if (!this.unavailable() && mode === 'melee' && this.options.autoAttack && this.primaryPointers.size && time - this.lastRepeat > 240) { touchInput.pulse('attackLight'); this.lastRepeat = time; }
    this.raf = requestAnimationFrame(this.frame);
  };
  resetOptions() { this.options = saveTouchOptions(defaultTouchOptions()); }
  dispose() {
    this.closed = true; cancelAnimationFrame(this.raf); this.menuObserver.disconnect(); this.clear(); touchInput.setSuspended(true); this.root.remove();
    touchInput.setLookInversion();
    window.removeEventListener('pointerdown', this.beginCanvasPointer); window.removeEventListener('pointermove', this.movePointer);
    window.removeEventListener('pointerup', this.releasePointer); window.removeEventListener('pointercancel', this.releasePointer);
    window.removeEventListener('blur', this.clear); document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.cameraStick) window.removeEventListener('resize', this.clear);
    window.removeEventListener('barbelo-touch-options', this.onOptions); window.removeEventListener('barbelo-mobile-lifecycle', this.onLifecycle);
    window.removeEventListener('gamepadconnected', this.onControllerChange); window.removeEventListener('gamepaddisconnected', this.onControllerChange);
    window.removeEventListener('lostpointercapture', this.releasePointer); window.removeEventListener('pagehide', this.clear); window.removeEventListener('pageshow', this.onVisibility);
    if ((window as any).__BARBELO_TOUCH__ === this) delete (window as any).__BARBELO_TOUCH__;
  }
}
export function installTouchControls(canvas: HTMLCanvasElement) { return isTouchEnvironment() ? new TouchControls(canvas) : null; }
