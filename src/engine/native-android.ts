import { installAndroidStorage, type AndroidStorageBridge } from './android-storage';
export interface AndroidBridge extends Partial<AndroidStorageBridge> {
  ready(): void; information(): string; rumble(index: number, strong: number, weak: number, milliseconds: number): void;
  /** Native reports success synchronously; undefined supports older bridges/test fixtures. */
  saveProfileText?(text: string): boolean;
  copyText(text: string): boolean | void; requestExit(): void;
}
export interface AndroidPadPacket { index: number; id: string; connected: boolean; buttons?: readonly number[]; axes?: readonly number[] }
const finite = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : 0;
export function nativeAndroid(): AndroidBridge | undefined {
  return typeof window === 'undefined' ? undefined : (window as Window & { BrokenCrossAndroid?: AndroidBridge }).BrokenCrossAndroid;
}
/** Boundary for JSON from the native activity. A malformed slot never enters the mapper. */
export function normalizeAndroidPadPacket(raw: unknown): AndroidPadPacket | null {
  if (!raw || typeof raw !== 'object') return null;
  const packet = raw as Partial<AndroidPadPacket>;
  if (!Number.isInteger(packet.index) || packet.index! < 0 || packet.index! >= 4) return null;
  return { index: packet.index!, id: typeof packet.id === 'string' && packet.id.trim() ? packet.id : 'Android controller',
    connected: packet.connected === true,
    axes: Array.from({ length: 4 }, (_, i) => finite(Array.isArray(packet.axes) ? packet.axes[i] : 0, -1, 1)),
    buttons: Array.from({ length: 17 }, (_, i) => finite(Array.isArray(packet.buttons) ? packet.buttons[i] : 0, 0, 1)) };
}
export function androidGamepad(raw: AndroidPadPacket): Gamepad {
  const packet = normalizeAndroidPadPacket(raw); if (!packet) throw new RangeError('Invalid Android controller slot');
  return { id: packet.id, index: packet.index, connected: packet.connected, mapping: 'standard', timestamp: performance.now(),
    axes: [...packet.axes!],
    buttons: packet.buttons!.map(value => ({ value, pressed: value > .5, touched: value > 0 })),
    vibrationActuator: { type: 'dual-rumble', playEffect: async (_effect: string, args: { duration: number; strongMagnitude: number; weakMagnitude: number }) => {
      nativeAndroid()?.rumble(packet.index, finite(args.strongMagnitude, 0, 1), finite(args.weakMagnitude, 0, 1), finite(args.duration, 0, 1000)); return 'complete';
    } } } as unknown as Gamepad;
}
let installed: { host: Window; stop: () => void } | null = null;
/** Stable native slots exclusively replace Chromium's duplicate backend. */
export function initializeNativeAndroid(): (() => void) | undefined {
  const bridge = nativeAndroid(); if (!bridge) return;
  if (installed?.host === window) return installed.stop;
  installed?.stop();
  const stopStorage = installAndroidStorage(bridge);
  const originalPads = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  let pads: (Gamepad | null)[] = Array(4).fill(null), paused = false;
  const neutralize = () => { pads = pads.map(p => p ? androidGamepad({ index: p.index, id: p.id, connected: true }) : null); };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  const dispatchPad = (type: string, pad: Gamepad) => {
    const event = new CustomEvent(type, { detail: pad });
    Object.defineProperty(event, 'gamepad', { value: pad });
    window.dispatchEvent(event);
  };
  const visibility = () => { neutralize(); };
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', visibility); window.addEventListener('pageshow', visibility);
  (window as any).__BARBELO_ANDROID_EVENT__ = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const message = raw as { type?: string; pads?: unknown; paused?: boolean; insets?: unknown };
    if (message.type === 'profileExport') {
      const status = (message as { status?: unknown }).status;
      window.dispatchEvent(new CustomEvent('barbelo-profile-export', { detail: status === 'saved' || status === 'cancelled' ? status : 'failed' }));
    } else if (message.type === 'pads') {
      const previous = pads, next: (Gamepad | null)[] = Array(4).fill(null);
      for (const rawPacket of Array.isArray(message.pads) ? message.pads : []) {
        const packet = normalizeAndroidPadPacket(rawPacket); if (!packet?.connected || next[packet.index]) continue;
        if (paused || document.hidden) { packet.buttons = []; packet.axes = []; }
        next[packet.index] = androidGamepad(packet);
      }
      // Event observers must see the current backend, including a reused slot.
      pads = next;
      for (let i = 0; i < 4; i++) {
        const old = previous[i], current = next[i], replaced = !!old && !!current && old.id !== current.id;
        if (old && (!current || replaced)) {
          dispatchPad('gamepaddisconnected', old);
          window.dispatchEvent(new CustomEvent('barbelo-mobile-controller-disconnect', { detail: { index: i } }));
        }
        if (current && (!old || replaced)) dispatchPad('gamepadconnected', current);
      }
    } else if (message.type === 'lifecycle') {
      paused = message.paused === true; neutralize();
      window.dispatchEvent(new CustomEvent('barbelo-mobile-lifecycle', { detail: { paused } }));
      if (paused) window.dispatchEvent(new Event('blur'));
    } else if (message.type === 'back') {
      const inMenu = !!document.querySelector('.menu, #map-overlay, .coop-picker'), code = inMenu ? 'Backspace' : 'KeyP';
      if (document.querySelector('#title-menu.bc-splash')) { bridge.requestExit(); return; }
      window.dispatchEvent(new KeyboardEvent('keydown', { code, key: inMenu ? 'Backspace' : 'p', bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code, key: inMenu ? 'Backspace' : 'p', bubbles: true }));
    } else if (message.type === 'insets' && Array.isArray(message.insets) && message.insets.length === 4) {
      const insets = message.insets;
      ['top', 'right', 'bottom', 'left'].forEach((side, i) => document.documentElement.style.setProperty(`--mobile-safe-${side}`, `${finite(insets[i], 0, 10000)}px`));
    }
  };
  let clipboardInstalled = false;
  try {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string): Promise<void> => {
      try {
        if (bridge.copyText(text) === false) throw new Error('Native clipboard refused the copy');
      } catch {
        // One actionable error, never the exported profile or a native exception containing it.
        throw new Error('Could not copy to the Android clipboard. Keep the export code and copy it manually.');
      }
    } } }); clipboardInstalled = true;
  } catch { /* existing platform clipboard */ }
  document.documentElement.classList.add('barbelo-android');
  const stop = () => {
    stopStorage?.();
    document.removeEventListener('visibilitychange', visibility); window.removeEventListener('pagehide', visibility); window.removeEventListener('pageshow', visibility);
    delete (window as any).__BARBELO_ANDROID_EVENT__;
    if (originalPads) Object.defineProperty(navigator, 'getGamepads', originalPads); else delete (navigator as any).getGamepads;
    if (clipboardInstalled) { if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard); else delete (navigator as any).clipboard; }
    document.documentElement.classList.remove('barbelo-android'); installed = null;
  };
  installed = { host: window, stop }; bridge.ready(); return stop;
}
