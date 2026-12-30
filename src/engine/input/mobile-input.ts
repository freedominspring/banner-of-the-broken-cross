import type { ActionId } from './actions';

interface LookInversion { invertX: boolean; invertY: boolean }

export interface TouchSnapshot {
  move: [number, number]; look: [number, number];
  actions: Partial<Record<ActionId, number>>; activity: boolean; presses?: ActionId[];
  /** World swipes can orbit independently of drags on weapon and radial buttons. */
  orbit?: [number, number];
  /** A held stick supplies a rate on every input frame. Swipes supply one-shot deltas. */
  lookStick?: { axes: [number, number]; sensitivity: number; aimSensitivity: number };
  /** Native touch can choose a direction independently of the mouse and controller. */
  lookInversion?: Readonly<LookInversion>;
}
export interface TouchOptions extends LookInversion {
  scale: number; opacity: number; sensitivity: number; aimSensitivity: number;
  floatingStick: boolean; leftHanded: boolean; autoSprint: boolean; autoAttack: boolean;
  showWithController: boolean;
}
export const TOUCH_OPTIONS_KEY = 'barbelo.touch.v1';
export const defaultTouchOptions = (): TouchOptions => ({ scale: 1, opacity: .72, sensitivity: 1,
  aimSensitivity: .55, invertX: false, invertY: false, floatingStick: true, leftHanded: false, autoSprint: false,
  autoAttack: true, showWithController: false });
export function sanitizeTouchOptions(raw: Partial<TouchOptions> | null): TouchOptions {
  const d = defaultTouchOptions(), r = raw ?? {};
  const number = (key: keyof TouchOptions, min: number, max: number) => typeof r[key] === 'number' && Number.isFinite(r[key]) ? Math.min(max, Math.max(min, r[key] as number)) : d[key] as number;
  return { scale: number('scale', .75, 1.45), opacity: number('opacity', .25, 1),
    sensitivity: number('sensitivity', .25, 3), aimSensitivity: number('aimSensitivity', .2, 1),
    invertX: r.invertX === true, invertY: r.invertY === true,
    floatingStick: typeof r.floatingStick === 'boolean' ? r.floatingStick : d.floatingStick,
    leftHanded: typeof r.leftHanded === 'boolean' ? r.leftHanded : d.leftHanded,
    autoSprint: typeof r.autoSprint === 'boolean' ? r.autoSprint : d.autoSprint,
    autoAttack: typeof r.autoAttack === 'boolean' ? r.autoAttack : d.autoAttack,
    showWithController: typeof r.showWithController === 'boolean' ? r.showWithController : d.showWithController };
}
export function loadTouchOptions(): TouchOptions {
  try { return sanitizeTouchOptions(JSON.parse(localStorage.getItem(TOUCH_OPTIONS_KEY) ?? '{}')); }
  catch { return defaultTouchOptions(); }
}
export function saveTouchOptions(options: TouchOptions) {
  const clean = sanitizeTouchOptions(options);
  try { localStorage.setItem(TOUCH_OPTIONS_KEY, JSON.stringify(clean)); } catch { /* session options still work */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('barbelo-touch-options', { detail: clean }));
  return clean;
}
export function isTouchEnvironment() {
  return typeof window !== 'undefined' && (!!(window as any).BrokenCrossAndroid ||
    /Android|iPhone|iPad|iPod/i.test(typeof navigator === 'undefined' ? '' : navigator.userAgent) || new URLSearchParams(typeof location === 'undefined' ? '' : location.search).has('touch'));
}

export function touchStickResponse(x: number, y: number, deadzone: number, exponent: number, outer = 1): [number, number] {
  const distance = Math.hypot(x, y);
  if (!Number.isFinite(distance) || distance <= deadzone) return [0, 0];
  const amplitude = Math.pow(Math.min(1, (distance - deadzone) / (outer - deadzone)), exponent) / distance;
  return [x * amplitude, y * amplitude];
}
/** Physical pointers own separate holds. Releasing one finger cannot release another.
 * Look deltas are consumed once; short action taps survive a slow rendered frame. */
export class TouchInputState {
  private held = new Map<ActionId, Set<number>>(); private taps = new Map<ActionId, Set<number>>();
  private move: [number, number] = [0, 0]; private look: [number, number] = [0, 0];
  private orbit: [number, number] = [0, 0];
  private lookStick?: TouchSnapshot['lookStick'];
  private lookInversion?: LookInversion;
  private activity = false;
  private suspended = false;
  setSuspended(suspended: boolean) { if (this.suspended !== suspended) { this.clear(); this.suspended = suspended; } }
  setLookInversion(options?: LookInversion) {
    this.lookInversion = options && { invertX: options.invertX, invertY: options.invertY };
  }
  setMove(x: number, y: number) {
    if (this.suspended || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const scale = Math.max(1, Math.abs(x), Math.abs(y)), length = Math.max(1 / scale, Math.hypot(x / scale, y / scale));
    this.move = [x / scale / length, y / scale / length]; this.activity = true;
  }
  addLook(yaw: number, pitch: number, orbit = false) {
    if (this.suspended || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
    this.look[0] = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, this.look[0] + yaw));
    this.look[1] = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, this.look[1] + pitch)); this.activity = true;
    if (orbit) {
      this.orbit[0] = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, this.orbit[0] + yaw));
      this.orbit[1] = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, this.orbit[1] + pitch));
    }
  }
  setLookStick(axes: [number, number], options: Pick<TouchOptions, 'sensitivity' | 'aimSensitivity'>) {
    if (this.suspended || !axes.every(Number.isFinite)) return;
    this.lookStick = { axes, sensitivity: options.sensitivity, aimSensitivity: options.aimSensitivity };
    this.activity = true;
  }
  releaseLookStick() { this.lookStick = undefined; }
  hold(action: ActionId, pointer: number) {
    if (this.suspended || !Number.isSafeInteger(pointer) || pointer < 0) return;
    let owners = this.held.get(action); if (!owners) this.held.set(action, owners = new Set());
    if (owners.has(pointer)) return;
    if (!owners.size) this.tap(action, pointer); owners.add(pointer); this.activity = true;
  }
  private tap(action: ActionId, pointer: number) { let owners = this.taps.get(action); if (!owners) this.taps.set(action, owners = new Set()); owners.add(pointer); }
  releaseAction(action: ActionId, pointer: number, cancel = false) {
    const owners = this.held.get(action); owners?.delete(pointer); if (!owners?.size) this.held.delete(action);
    if (cancel) { const taps = this.taps.get(action); taps?.delete(pointer); if (!taps?.size) this.taps.delete(action); }
  }
  release(pointer: number, cancel = false) { for (const action of new Set([...this.held.keys(), ...this.taps.keys()])) this.releaseAction(action, pointer, cancel); }
  pulse(action: ActionId) { if (!this.suspended) { this.tap(action, -1); this.activity = true; } }
  heldAction(action: ActionId) { return !!this.held.get(action)?.size; }
  clear() {
    this.held.clear(); this.taps.clear(); this.move = [0, 0]; this.look = [0, 0]; this.orbit = [0, 0];
    this.releaseLookStick(); this.activity = false;
  }
  poll(): TouchSnapshot {
    const actions: TouchSnapshot['actions'] = {};
    for (const [action, owners] of this.held) if (owners.size) actions[action] = 1;
    for (const action of this.taps.keys()) actions[action] = 1;
    const snapshot: TouchSnapshot = { move: [...this.move], look: this.look, actions, activity: this.activity || !!this.lookStick, presses: [...this.taps.keys()] };
    if (this.lookInversion) snapshot.lookInversion = this.lookInversion;
    if (this.lookStick) snapshot.lookStick = this.lookStick;
    if (this.orbit[0] || this.orbit[1]) snapshot.orbit = this.orbit;
    this.look = [0, 0]; this.orbit = [0, 0]; this.activity = false; this.taps.clear(); return snapshot;
  }
}
export const touchInput = new TouchInputState();
