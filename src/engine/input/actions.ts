// Action-based input abstraction (§22). Pure logic: no DOM. Devices feed RawInput snapshots.
export type ActionId =
  | 'moveX' | 'moveY' | 'lookX' | 'lookY'
  | 'attackLight' | 'attackHeavy' | 'execution' | 'block' | 'dodge' | 'sprint' | 'aimRanged' | 'fireRanged'
  | 'ability1' | 'ability2' | 'ultimate' | 'interact' | 'lockOn' | 'swapSpoil' | 'consumable1' | 'consumable2' | 'consumable3' | 'consumable4'
  | 'consumableCycle' | 'consumableUse' | 'weaponRadial' | 'companionRadial' | 'pingMarker'
  | 'map' | 'pause' | 'abilityMod'
  | 'jump' | 'codex' | 'reload' | 'altFire' | 'cycleMode' | 'quickSwap' | 'swapInMode' | 'quickMelee' | 'swapMelee' | 'cycleRanged' | 'shoulderSwap'
  | 'uiUp' | 'uiDown' | 'uiLeft' | 'uiRight' | 'uiConfirm' | 'uiBack' | 'uiTabL' | 'uiTabR';

export type DeviceKind = 'kbm' | 'pad' | 'touch';
export type PadType = 'xbox' | 'playstation' | 'nintendo' | 'generic';

/** §22.1 interactions, declared per binding: `tap` fires once on release if released before `tap` seconds;
 *  `hold` is active only once held for `hold` seconds; `doubleTap` fires on a second press within that window. */
export interface Gesture { tap?: number; hold?: number; doubleTap?: number }
export type Binding = (
  | { type: 'key'; code: string }
  | { type: 'chord'; codes: string[] }
  | { type: 'mouse'; button: number }
  | { type: 'wheel'; dir: 1 | -1 }
  | { type: 'padButton'; index: number; mod?: number; notMod?: number }
  | { type: 'padAxis'; index: number; dir: 1 | -1; threshold?: number }) & Gesture;
/** tap/hold split shared by Q, D-pad ↑/→ and View/Touchpad (§22.2–22.3) */
export const TAP_HOLD = 0.3;
/** View/Select: tap = Codex, hold 0.4 s = Map (§22.3, v0.7 §26) */
export const VIEW_HOLD = 0.4;

export interface RawInput {
  keys: ReadonlySet<string>;
  mouseButtons: ReadonlySet<number>;
  mouseDx: number; mouseDy: number; wheel: number;
  pad: { connected: boolean; id: string; buttons: number[]; axes: number[] } | null;
  /** any keyboard/mouse activity this frame (key down, click, mouse move > jitter) */
  kbmActivity: boolean;
  touch?: import('./mobile-input').TouchSnapshot;
}

export interface ActionState { pressed: boolean; held: boolean; released: boolean; value: number; holdTime: number; device: DeviceKind; padButton?: number; }

/** Standard Gamepad API layout indices */
export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, HOME: 16, TOUCHPAD: 17 } as const;

export type BindingMap = Record<ActionId, { kbm: Binding[]; pad: Binding[] }>;

const k = (code: string): Binding => ({ type: 'key', code });
const pb = (index: number, extra: Partial<{ mod: number; notMod: number }> & Gesture = {}): Binding => ({ type: 'padButton', index, ...extra });
const tap = (b: Binding, t = TAP_HOLD): Binding => ({ ...b, tap: t });
const hold = (b: Binding, t = TAP_HOLD): Binding => ({ ...b, hold: t });

export function defaultBindings(): BindingMap {
  return {
    moveX: { kbm: [], pad: [] }, moveY: { kbm: [], pad: [] }, lookX: { kbm: [], pad: [] }, lookY: { kbm: [], pad: [] },
    attackLight: { kbm: [{ type: 'mouse', button: 0 }, k('KeyJ')], pad: [pb(PAD.X, { notMod: PAD.LB })] },
    attackHeavy: { kbm: [{ type: 'mouse', button: 2 }, k('KeyK')], pad: [pb(PAD.Y, { notMod: PAD.LB })] },
    execution: { kbm: [k('KeyN')], pad: [pb(PAD.Y, { mod: PAD.B, notMod: PAD.LB })] },
    block: { kbm: [k('ShiftLeft'), { type: 'mouse', button: 3 }], pad: [pb(PAD.RB, { notMod: PAD.LB })] },
    dodge: { kbm: [k('AltLeft')], pad: [pb(PAD.B)] },          // v0.6 §26.2: off Space (Jump). Double-tap direction is an option (game layer)
    jump: { kbm: [k('Space')], pad: [pb(PAD.A)] },              // v0.6 §26.1
    codex: { kbm: [k('KeyB')], pad: [pb(PAD.VIEW, { tap: VIEW_HOLD }), pb(PAD.TOUCHPAD, { tap: VIEW_HOLD })] }, // v0.6 §26.4: J → B. Pad: View/Select (Touchpad) tap
    sprint: { kbm: [k('ControlLeft')], pad: [pb(PAD.L3)] },
    // KB+M aim/fire are RMB/LMB in Gun & Magic modes (resolved in the game layer, §22.2)
    aimRanged: { kbm: [], pad: [pb(PAD.LT)] },
    fireRanged: { kbm: [], pad: [pb(PAD.RT)] },
    reload: { kbm: [k('KeyR')], pad: [] },            // pad: X while aiming (game layer)
    altFire: { kbm: [{ type: 'mouse', button: 1 }, k('KeyG')], pad: [] }, // pad: Y while aiming
    cycleMode: { kbm: [{ type: 'wheel', dir: 1 }, { type: 'wheel', dir: -1 }], pad: [] },
    quickSwap: { kbm: [tap(k('KeyQ'))], pad: [] },          // Q tap
    weaponRadial: { kbm: [hold(k('KeyQ'))], pad: [pb(PAD.UP, { hold: TAP_HOLD })] }, // Q hold / D-pad ↑ hold: time slows to 30%
    companionRadial: { kbm: [k('KeyC')], pad: [pb(PAD.RIGHT, { hold: TAP_HOLD })] }, // C (hold) / D-pad → hold
    pingMarker: { kbm: [k('KeyZ')], pad: [] },              // pad: RB double-tap, optional and off by default (Settings.padPingDoubleTap)
    swapInMode: { kbm: [k('KeyX')], pad: [] },
    quickMelee: { kbm: [k('KeyV')], pad: [] },
    swapMelee: { kbm: [], pad: [pb(PAD.LEFT)] },
    cycleRanged: { kbm: [], pad: [pb(PAD.UP, { tap: TAP_HOLD })] }, // D-pad ↑ tap
    shoulderSwap: { kbm: [{ type: 'mouse', button: 4 }, k('KeyH')], pad: [] }, // pad: R3 while aiming
    ability1: { kbm: [k('Digit1')], pad: [pb(PAD.X, { mod: PAD.LB })] },
    ability2: { kbm: [k('Digit2')], pad: [pb(PAD.Y, { mod: PAD.LB })] },
    ultimate: { kbm: [k('KeyT'), { type: 'chord', codes: ['Digit1', 'Digit2'] }], pad: [pb(PAD.RB, { mod: PAD.LB })] }, // T, alt 1 + 2 together
    abilityMod: { kbm: [], pad: [pb(PAD.LB)] },
    interact: { kbm: [k('KeyE'), k('KeyF')], pad: [pb(PAD.X, { notMod: PAD.LB })] }, // v0.6 §26.3: pad X shared with Light; hold 0.4s at a prompt = interact, tap = Light (finisher/riposte prompt: tap = finisher). Not while aiming (X = reload)
    lockOn: { kbm: [k('Tab')], pad: [pb(PAD.R3)] },
    swapSpoil: { kbm: [], pad: [] },
    consumable1: { kbm: [k('Digit3')], pad: [] }, consumable2: { kbm: [k('Digit4')], pad: [] },
    consumable3: { kbm: [k('Digit5')], pad: [] }, consumable4: { kbm: [k('Digit6')], pad: [] },
    consumableCycle: { kbm: [], pad: [pb(PAD.RIGHT, { tap: TAP_HOLD })] }, // D-pad → tap cycles the belt
    consumableUse: { kbm: [], pad: [pb(PAD.DOWN)] },                       // D-pad ↓ uses the selected slot
    map: { kbm: [k('KeyM')], pad: [pb(PAD.VIEW, { hold: VIEW_HOLD }), pb(PAD.TOUCHPAD, { hold: VIEW_HOLD })] },   // View/Select (Touchpad) hold 0.4 s
    pause: { kbm: [k('KeyP')], pad: [pb(PAD.MENU)] },
    uiUp: { kbm: [k('ArrowUp'), k('KeyW')], pad: [pb(PAD.UP), { type: 'padAxis', index: 1, dir: -1, threshold: 0.5 }] },
    uiDown: { kbm: [k('ArrowDown'), k('KeyS')], pad: [pb(PAD.DOWN), { type: 'padAxis', index: 1, dir: 1, threshold: 0.5 }] },
    uiLeft: { kbm: [k('ArrowLeft'), k('KeyA')], pad: [pb(PAD.LEFT), { type: 'padAxis', index: 0, dir: -1, threshold: 0.5 }] },
    uiRight: { kbm: [k('ArrowRight'), k('KeyD')], pad: [pb(PAD.RIGHT), { type: 'padAxis', index: 0, dir: 1, threshold: 0.5 }] },
    uiConfirm: { kbm: [k('Enter'), k('Space')], pad: [pb(PAD.A)] },
    uiBack: { kbm: [k('Backspace')], pad: [pb(PAD.B)] },
    uiTabL: { kbm: [k('KeyQ')], pad: [pb(PAD.LB)] },
    uiTabR: { kbm: [k('KeyE')], pad: [pb(PAD.RB)] },
  };
}

/** actions that are part of the gameplay context (for conflict detection) */
export const GAMEPLAY_ACTIONS: ActionId[] = ['attackLight', 'attackHeavy', 'execution', 'block', 'dodge', 'jump', 'codex', 'sprint', 'aimRanged', 'fireRanged', 'reload', 'altFire', 'cycleMode', 'quickSwap', 'swapInMode', 'quickMelee', 'swapMelee', 'cycleRanged', 'shoulderSwap', 'ability1', 'ability2', 'ultimate', 'interact', 'lockOn', 'consumable1', 'consumable2', 'consumable3', 'consumable4', 'consumableCycle', 'consumableUse', 'weaponRadial', 'companionRadial', 'pingMarker', 'map', 'pause'];
/** intentional shared bindings (context-resolved) */
export const SHARED: [ActionId, ActionId][] = [['attackLight', 'interact'], ['attackLight', 'reload'],
  ['quickSwap', 'weaponRadial'], ['cycleRanged', 'weaponRadial'], ['consumableCycle', 'companionRadial'], ['codex', 'map'], ['ultimate', 'ability1'], ['ultimate', 'ability2']];
/** §26.3: hold duration that confirms purchases/repairs (and disambiguates pad X tap vs hold) */
export const INTERACT_HOLD = 0.4;
export const REBINDABLE: ActionId[] = GAMEPLAY_ACTIONS.filter(a => a !== 'pause');
export const MENU_ACTIONS: ActionId[] = ['uiUp', 'uiDown', 'uiLeft', 'uiRight', 'uiConfirm', 'uiBack', 'uiTabL', 'uiTabR'];

export function bindingEq(a: Binding, b: Binding) {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'key': return a.code === (b as any).code;
    case 'chord': return a.codes.join('+') === (b as any).codes.join('+');
    case 'mouse': return a.button === (b as any).button;
    case 'wheel': return a.dir === (b as any).dir;
    case 'padButton': return a.index === (b as any).index && (a.mod ?? -1) === ((b as any).mod ?? -1);
    case 'padAxis': return a.index === (b as any).index && a.dir === (b as any).dir;
  }
}

export interface Settings {
  mouseSens: number; aimSensMult: number; invertY: boolean; invertX: boolean;
  deadzone: number; outerDeadzone: number; lookCurve: number; lookSpeedH: number; lookSpeedV: number; triggerThreshold: number;
  vibration: number; holdToggleBlock: boolean; sprintToggle: boolean;
  /** §22.3: Ping on RB double-tap, optional, off by default */
  padPingDoubleTap: boolean;
}
export const defaultSettings = (): Settings => ({ mouseSens: 2.5, aimSensMult: 0.6, invertY: false, invertX: false, deadzone: 0.1, outerDeadzone: 0.95, lookCurve: 1.8, lookSpeedH: 180, lookSpeedV: 130, triggerThreshold: 0.35, vibration: 0.7, holdToggleBlock: false, sprintToggle: false, padPingDoubleTap: false });

/** radial deadzone with outer clamp, returns rescaled vector */
export function radialDeadzone(x: number, y: number, inner: number, outer: number): [number, number] {
  const m = Math.hypot(x, y); if (m < inner) return [0, 0];
  const t = Math.min(1, (m - inner) / (outer - inner)); return [(x / m) * t, (y / m) * t];
}

export class InputMapper {
  bindings: BindingMap; settings: Settings;
  states = new Map<ActionId, ActionState>();
  activeDevice: DeviceKind = 'kbm'; padType: PadType = 'xbox';
  move: [number, number] = [0, 0];       // x = right, y = forward
  look: [number, number] = [0, 0];       // radians this frame (yaw delta, pitch delta)
  /** Calibrated controller-only look at normal orbit speed, even during ADS. */
  mouseLook: [number, number] = [0, 0];
  padLook: [number, number] = [0, 0];
  touchLook: [number, number] = [0, 0];
  touchOrbit: [number, number] = [0, 0];
  private prevHeld = new Set<ActionId>();
  private padButtons: readonly number[] = [];
  private previousPadButtons: readonly number[] = [];
  /** per-binding gesture timers: raw source hold time, last release time (double-tap), hold already fired */
  private gest = new Map<string, { t: number; was: boolean; lastPress: number; clock: number }>();
  private clock = 0;
  /** set by the game layer: true while aiming (ADS sensitivity multiplier) */
  aimingHint = false;
  onDeviceChange?: (d: DeviceKind) => void;
  constructor(bindings = defaultBindings(), settings = defaultSettings()) { this.bindings = bindings; this.settings = settings; }

  get(a: ActionId): ActionState { return this.states.get(a) ?? { pressed: false, held: false, released: false, value: 0, holdTime: 0, device: this.activeDevice }; }
  pressed(a: ActionId) { return this.get(a).pressed; }
  held(a: ActionId) { return this.get(a).held; }
  padButton(index: number) {
    if (!this.padButtons.length) return undefined;
    const held = (this.padButtons[index] ?? 0) >= .5;
    return { held, pressed: held && (this.previousPadButtons[index] ?? 0) < .5 };
  }

  private bindingValue(b: Binding, raw: RawInput): number {
    const pad = raw.pad;
    switch (b.type) {
      case 'key': return raw.keys.has(b.code) ? 1 : 0;
      case 'chord': return b.codes.every(c => raw.keys.has(c)) ? 1 : 0;
      case 'mouse': return raw.mouseButtons.has(b.button) ? 1 : 0;
      case 'wheel': return Math.sign(raw.wheel) === b.dir ? 1 : 0;
      case 'padButton': {
        if (!pad) return 0;
        if (b.mod !== undefined && !((pad.buttons[b.mod] ?? 0) > 0.5)) return 0;
        if (b.notMod !== undefined && (pad.buttons[b.notMod] ?? 0) > 0.5) return 0;
        const v = pad.buttons[b.index] ?? 0;
        const thr = b.index === PAD.LT || b.index === PAD.RT ? this.settings.triggerThreshold : 0.5;
        return v >= thr ? 1 : 0;
      }
      case 'padAxis': {
        if (!pad || b.index < 0) return 0;
        const v = (pad.axes[b.index] ?? 0) * b.dir; return v >= (b.threshold ?? 0.5) ? 1 : 0;
      }
    }
  }

  /** apply a binding's tap/hold/doubleTap gesture to its raw value (§22.1) */
  private gesture(key: string, b: Binding, raw01: number, dt: number): number {
    if (b.tap === undefined && b.hold === undefined && b.doubleTap === undefined) return raw01;
    let g = this.gest.get(key); if (!g) { g = { t: 0, was: false, lastPress: -99, clock: 0 }; this.gest.set(key, g); }
    const down = raw01 > 0; let out = 0;
    if (down) { if (!g.was) { if (b.doubleTap !== undefined && this.clock - g.lastPress <= b.doubleTap) { out = 1; g.lastPress = -99; } else g.lastPress = this.clock; g.t = 0; } else g.t += dt; }
    if (b.hold !== undefined && down && g.t >= b.hold) out = 1;
    if (b.tap !== undefined && !down && g.was && g.t < b.tap) out = 1;
    if (b.doubleTap !== undefined && b.hold === undefined && b.tap === undefined && down && g.was) out = 0;
    g.was = down; return out;
  }

  update(raw: RawInput, dt: number) {
    const s = this.settings; this.clock += dt;
    this.previousPadButtons = this.padButtons;
    this.padButtons = raw.pad?.connected ? raw.pad.buttons.slice() : [];
    const ping = this.bindings.pingMarker.pad; const dt2 = ping.findIndex(b => b.type === 'padButton' && b.index === PAD.RB && b.doubleTap !== undefined);
    if (s.padPingDoubleTap && dt2 < 0) ping.push(pb(PAD.RB, { doubleTap: 0.3, notMod: PAD.LB })); else if (!s.padPingDoubleTap && dt2 >= 0) ping.splice(dt2, 1);
    // device detection (§22.5)
    let padActivity = false;
    if (raw.pad) {
      const [lx, ly] = radialDeadzone(raw.pad.axes[0] ?? 0, raw.pad.axes[1] ?? 0, 0.2, 1);
      const [rx, ry] = radialDeadzone(raw.pad.axes[2] ?? 0, raw.pad.axes[3] ?? 0, 0.2, 1);
      padActivity = raw.pad.buttons.some(v => v > 0.5) || Math.hypot(lx, ly) > 0 || Math.hypot(rx, ry) > 0;
      const id = raw.pad.id.toLowerCase();
      this.padType = /054c|playstation|dualsense|dualshock|sony/.test(id) ? 'playstation' : /057e|nintendo|switch|pro controller/.test(id) ? 'nintendo' : /xbox|xinput|045e|microsoft/.test(id) ? 'xbox' : 'generic';
    }
    const prev = this.activeDevice;
    if (raw.touch?.activity) this.activeDevice = 'touch';
    else if (padActivity && !raw.kbmActivity) this.activeDevice = 'pad';
    else if (raw.kbmActivity && !padActivity) this.activeDevice = 'kbm';
    if (prev !== this.activeDevice) this.onDeviceChange?.(this.activeDevice);

    // buttons: both devices merged (hot-swap never interrupts a held block, §22.5)
    for (const a of Object.keys(this.bindings) as ActionId[]) {
      const set = this.bindings[a];
      let v = 0; let dev: DeviceKind = this.activeDevice, padButton: number | undefined;
      set.kbm.forEach((b, i) => { const bv = this.gesture(`${a}:k${i}`, b, this.bindingValue(b, raw), dt); if (bv > v) { v = bv; dev = 'kbm'; } });
      set.pad.forEach((b, i) => { const bv = this.gesture(`${a}:p${i}`, b, this.bindingValue(b, raw), dt); if (bv > v) { v = bv; dev = 'pad'; padButton = b.type === 'padButton' ? b.index : undefined; } });
      const tv = raw.touch?.actions[a] ?? 0;
      if (Number.isFinite(tv) && tv > v) { v = Math.min(1, Math.max(0, tv)); dev = 'touch'; padButton = undefined; }
      const held = v > 0; const was = this.prevHeld.has(a);
      const old = this.states.get(a);
      this.states.set(a, { pressed: held && (!was || !!raw.touch?.presses?.includes(a)), held, released: !held && was, value: v, holdTime: held ? (old?.held ? old.holdTime + dt : 0) : 0, device: dev, ...(padButton === undefined ? {} : { padButton }) });
      if (held) this.prevHeld.add(a); else this.prevHeld.delete(a);
    }

    // move vector
    let mx = 0, my = 0;
    if (raw.keys.has('KeyD') || raw.keys.has('ArrowRight')) mx += 1;
    if (raw.keys.has('KeyA') || raw.keys.has('ArrowLeft')) mx -= 1;
    if (raw.keys.has('KeyW') || raw.keys.has('ArrowUp')) my += 1;
    if (raw.keys.has('KeyS') || raw.keys.has('ArrowDown')) my -= 1;
    const km = Math.hypot(mx, my); if (km > 1) { mx /= km; my /= km; }
    if (raw.pad) {
      const [lx, ly] = radialDeadzone(raw.pad.axes[0] ?? 0, raw.pad.axes[1] ?? 0, s.deadzone, s.outerDeadzone);
      if (Math.hypot(lx, ly) > Math.hypot(mx, my)) { mx = lx; my = -ly; }
    }
    this.move = [mx, my];
    if (raw.touch && Math.hypot(...raw.touch.move) > Math.hypot(mx, my)) this.move = [...raw.touch.move];

    // look: mouse (raw) + right stick (response curve, deg/s)
    const aimScale = this.aimingHint ? s.aimSensMult : 1;
    const invertX = s.invertX ? -1 : 1, invertY = s.invertY ? -1 : 1;
    const ms = s.mouseSens * 0.0012;
    this.mouseLook = [raw.mouseDx * ms * invertX || 0, raw.mouseDy * ms * invertY || 0];
    let lx = raw.mouseDx * ms * aimScale, ly = raw.mouseDy * ms * aimScale;
    let padX = 0, padY = 0;
    if (raw.pad) {
      const [rx, ry] = radialDeadzone(raw.pad.axes[2] ?? 0, raw.pad.axes[3] ?? 0, s.deadzone, s.outerDeadzone);
      const m = Math.hypot(rx, ry);
      if (m > 0) {
        const curve = Math.pow(m, s.lookCurve) / m;
        padX = rx * curve * s.lookSpeedH * (Math.PI / 180) * dt;
        padY = ry * curve * s.lookSpeedV * (Math.PI / 180) * dt;
        lx += padX * aimScale;
        ly += padY * aimScale;
      }
    }
    const touch = raw.touch;
    const stick = touch?.lookStick;
    const stickStep = stick ? stick.sensitivity * (this.aimingHint ? stick.aimSensitivity : 1) * Math.min(.05, dt) * (Math.PI / 180) : 0;
    const stickX = (stick?.axes[0] ?? 0) * stickStep * 230;
    const stickY = (stick?.axes[1] ?? 0) * stickStep * 125;
    const touchInversion = touch?.lookInversion ?? s;
    const touchSignX = touchInversion.invertX ? -1 : 1, touchSignY = touchInversion.invertY ? -1 : 1;
    const touchX = (touch?.look[0] ?? 0) + stickX, touchY = (touch?.look[1] ?? 0) + stickY;
    this.touchLook = [touchX * touchSignX, touchY * touchSignY];
    this.touchOrbit = [((touch?.orbit?.[0] ?? 0) + stickX) * touchSignX, ((touch?.orbit?.[1] ?? 0) + stickY) * touchSignY];
    this.padLook = [padX * invertX || 0, padY * invertY || 0];
    this.look = [lx * invertX + this.touchLook[0], ly * invertY + this.touchLook[1]];
  }

  orbitLook(mouseCaptured: boolean, android: boolean): [number, number] {
    if (mouseCaptured && this.activeDevice === 'kbm' && this.mouseLook.some(Boolean)) return this.mouseLook;
    return android && this.touchOrbit.some(Boolean) ? this.touchOrbit : this.padLook;
  }

  /** rebinding with conflict detection inside the same context (§22.4) */
  findConflicts(action: ActionId, binding: Binding): ActionId[] {
    const ctx = MENU_ACTIONS.includes(action) ? MENU_ACTIONS : GAMEPLAY_ACTIONS;
    const dev = binding.type === 'padButton' || binding.type === 'padAxis' ? 'pad' : 'kbm';
    return ctx.filter(a => a !== action && !SHARED.some(([x, y]) => (x === a && y === action) || (y === a && x === action)) && this.bindings[a][dev].some(b => bindingEq(b, binding)));
  }
  /** mode: 'swap' gives the old binding of `action` to the conflicting action; 'clear' removes it there */
  rebind(action: ActionId, slot: number, binding: Binding, mode: 'swap' | 'clear' = 'swap'): ActionId[] {
    if (action === 'pause') return [];
    const dev = binding.type === 'padButton' || binding.type === 'padAxis' ? 'pad' : 'kbm';
    if (action === 'execution' && dev === 'pad') return [];
    const conflicts = this.findConflicts(action, binding);
    const old = this.bindings[action][dev][slot];
    for (const c of conflicts) {
      const list = this.bindings[c][dev]; const i = list.findIndex(b => bindingEq(b, binding));
      if (mode === 'swap' && old) list[i] = old; else list.splice(i, 1);
    }
    this.bindings[action][dev][slot] = binding;
    return conflicts;
  }
}
