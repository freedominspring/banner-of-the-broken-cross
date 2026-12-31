// Browser device backends: keyboard, mouse (Pointer Lock), Gamepad API, rumble.
import type { RawInput } from './actions';
import { nativeDesktop } from '../native-desktop';
import { isTouchEnvironment, touchInput } from './mobile-input';
export class BrowserDevices {
  keys = new Set<string>(); mouseButtons = new Set<number>();
  /** taps that went down and up between two polls still count as held for one poll */
  private tapKeys = new Set<string>(); private tapButtons = new Set<number>();
  private dx = 0; private dy = 0; private wheel = 0; private activity = false;
  pointerLocked = false; wantLock = false;
  lastPadId = '';
  /** keys pressed this frame (for rebinding capture) */
  capture: ((code: string | null, mouse: number | null) => void) | null = null;
  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('barbelo-native-mouse', this.onNativeMouse);
    window.addEventListener('barbelo-native-lock', this.onNativeLock);
  }
  private onKeyDown = (e: KeyboardEvent) => {
      if (this.capture) { if (e.code !== 'Escape') e.preventDefault(); this.capture(e.code, null); return; }
      // Native form editing belongs to the dialog. Do not turn text, arrows
      // or Tab into gameplay input, even during a device handoff.
      if (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (['Tab', 'Space', 'AltLeft', 'AltRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F1'].includes(e.code) || (e.code.startsWith('Key') && this.pointerLocked)) e.preventDefault();
      this.keys.add(e.code); this.tapKeys.add(e.code); this.activity = true;
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };
  private onBlur = () => {
    this.keys.clear(); this.mouseButtons.clear(); this.tapKeys.clear(); this.tapButtons.clear();
    if (this.pointerLocked) this.unlock();
  };
  private onMouseDown = (e: MouseEvent) => {
      if ((e as MouseEvent & { sourceCapabilities?: { firesTouchEvents: boolean } }).sourceCapabilities?.firesTouchEvents) return;
      if (this.capture) { e.preventDefault(); this.capture(null, e.button); return; }
      this.mouseButtons.add(e.button); this.tapButtons.add(e.button); this.activity = true;
      if (this.wantLock && !this.pointerLocked && e.target === this.canvas) this.lock();
  };
  private onMouseUp = (e: MouseEvent) => { this.mouseButtons.delete(e.button); };
  private onContextMenu = (e: MouseEvent) => { e.preventDefault(); };
  private onMouseMove = (e: MouseEvent) => {
      if (this.pointerLocked && !nativeDesktop()) { this.dx += e.movementX; this.dy += e.movementY; }
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) this.activity = true; // ignore jitter < 3px
  };
  private onWheel = (e: WheelEvent) => { this.wheel += Math.sign(e.deltaY); this.activity = true; };
  private onPointerLockChange = () => {
    if (nativeDesktop()) return;
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (!this.pointerLocked) this.dx = this.dy = 0;
  };
  private onNativeMouse = (event: Event) => { const {dx,dy}=(event as CustomEvent<{dx:number;dy:number}>).detail;if(this.pointerLocked){this.dx+=dx;this.dy+=dy;this.activity=true;} };
  private onNativeLock = (event: Event) => {
    this.pointerLocked = !!(event as CustomEvent<boolean>).detail;
    if (!this.pointerLocked) this.dx = this.dy = 0;
  };
  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('barbelo-native-mouse', this.onNativeMouse);
    window.removeEventListener('barbelo-native-lock', this.onNativeLock);
    this.capture = null; this.keys.clear(); this.mouseButtons.clear(); this.tapKeys.clear(); this.tapButtons.clear();
    this.unlock();
  }
  lock() { if(isTouchEnvironment())return;const desktop=nativeDesktop();if(desktop){void desktop.invoke<boolean>('native_pointer_lock',{enabled:true}).then(locked=>this.pointerLocked=locked).catch(()=>{});return;} try { const p = this.canvas.requestPointerLock() as any; if (p?.catch) p.catch(() => {}); } catch { /* ignore */ } }
  unlock() { this.pointerLocked=false;this.dx=this.dy=0;const desktop=nativeDesktop();if(desktop){void desktop.invoke('native_pointer_lock',{enabled:false}).catch(()=>{});return;} if (document.pointerLockElement) document.exitPointerLock(); }
  private pad(excludePadIndex?: number): Gamepad | null {
    for (const i of this.connectedPadIndices()) {
      if (i === excludePadIndex) continue;
      const p = this.padAt(i); if (p) return p;
    }
    return null;
  }
  /** Stable Gamepad API slots for split-screen and join detection. */
  connectedPadIndices(): number[] {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const out: number[] = [];
    for (let i = 0; i < pads.length; i++) if (pads[i]?.connected) out.push(i);
    return out;
  }
  padAt(index: number): Gamepad | null {
    const p = navigator.getGamepads ? navigator.getGamepads()[index] : null;
    return p && p.connected ? p : null;
  }
  pollPad(index: number): RawInput {
    const p = this.padAt(index);
    if (p) this.lastPadId = p.id;
    return { keys: new Set(), mouseButtons: new Set(), mouseDx: 0, mouseDy: 0, wheel: 0,
      pad: p ? { connected: true, id: p.id, buttons: p.buttons.map(b => b.value), axes: Array.from(p.axes) } : null,
      kbmActivity: false };
  }
  poll(excludePadIndex?: number): RawInput {
    const p = this.pad(excludePadIndex);
    if (p) this.lastPadId = p.id;
    const raw: RawInput = {
      keys: this.tapKeys.size ? new Set([...this.keys, ...this.tapKeys]) : this.keys, mouseButtons: this.tapButtons.size ? new Set([...this.mouseButtons, ...this.tapButtons]) : this.mouseButtons, mouseDx: this.dx, mouseDy: this.dy, wheel: this.wheel,
      pad: p ? { connected: true, id: p.id, buttons: p.buttons.map(b => b.value), axes: Array.from(p.axes) } : null,
      kbmActivity: this.activity,
      touch: isTouchEnvironment() ? touchInput.poll() : undefined,
    };
    this.dx = this.dy = this.wheel = 0; this.activity = false; this.tapKeys.clear(); this.tapButtons.clear();
    return raw;
  }
  padConnected() { return !!this.pad(); }
  rumble(strong: number, weak: number, ms: number, intensity: number, padIndex?: number, excludePadIndex?: number) {
    if (intensity <= 0) return;
    const p = (padIndex === undefined ? this.pad(excludePadIndex) : this.padAt(padIndex)) as any; const act = p?.vibrationActuator;
    try { act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong * intensity), weakMagnitude: Math.min(1, weak * intensity) }); } catch { /* unsupported */ }
  }
}
