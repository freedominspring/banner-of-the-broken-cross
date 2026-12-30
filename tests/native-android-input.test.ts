import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { androidGamepad, initializeNativeAndroid, normalizeAndroidPadPacket } from '../src/engine/native-android';

describe('native Android controller packet normalization', () => {
  it.each([null, undefined, 1, 'pad', {}, { index: -1 }, { index: 4 }, { index: .5 }, { index: NaN }])('rejects malformed slots (%j)', packet => {
    expect(normalizeAndroidPadPacket(packet)).toBeNull();
  });
  it('pads short vectors, clamps values and treats malformed samples as neutral', () => {
    const pad = androidGamepad({ index: 2, id: 'Xbox (045e:028e)', connected: true, axes: [2, -2, NaN, Infinity], buttons: [-1, 2, .4, NaN] });
    expect(pad.axes).toEqual([1, -1, 0, 0]); expect(pad.buttons).toHaveLength(17);
    expect(pad.buttons.slice(0, 4).map(b => b.value)).toEqual([0, 1, .4, 0]); expect(pad.buttons[1].pressed).toBe(true); expect(pad.buttons[2].touched).toBe(true);
    expect(pad.mapping).toBe('standard'); expect(pad.index).toBe(2);
  });
  it('does not trust missing arrays, string booleans or a non-string controller ID', () => {
    const packet = normalizeAndroidPadPacket({ index: 0, id: 15, connected: 'yes', buttons: null, axes: 'bad' })!;
    expect(packet.connected).toBe(false); expect(packet.id).toBe('Android controller'); expect(packet.buttons).toEqual(Array(17).fill(0)); expect(packet.axes).toEqual([0, 0, 0, 0]);
  });
  it('keeps native VID/PID IDs padded and locale-independent in the activity', () => {
    const source = readFileSync(new URL('../android/app/src/main/java/com/barbelo/horde/android/MainActivity.java', import.meta.url), 'utf8');
    expect(source).toContain('String.format(java.util.Locale.ROOT,"%04x:%04x"');
    expect(source).toContain('device.getVendorId()&0xffff'); expect(source).toContain('device.getProductId()&0xffff');
  });
  it('uses a synchronous bounded native clipboard result, without logging export data', () => {
    const source = readFileSync(new URL('../android/app/src/main/java/com/barbelo/horde/android/MainActivity.java', import.meta.url), 'utf8');
    const copy = source.slice(source.indexOf('@JavascriptInterface public boolean copyText'), source.indexOf('@JavascriptInterface public void requestExit'));
    expect(copy).toContain('text.length()>400000'); expect(copy).toContain('clipboard.setPrimaryClip'); expect(copy).toContain('return true;');
    expect(copy).toContain('catch(Exception ignored) { return false; }'); expect(copy).not.toContain('ui.post'); expect(copy).not.toContain('Log.');
  });
});

describe('native Android lifecycle and controller slot handoff', () => {
  let host: EventTarget & Record<string, any>, doc: EventTarget & Record<string, any>, nav: Record<string, any>, stop: (() => void) | undefined;
  const packet = (id = 'Xbox', index = 0) => ({ index, id, connected: true, buttons: [1, 0, 0, 0, 0, 1], axes: [1, -.5, .5, 0] });
  beforeEach(() => {
    host = Object.assign(new EventTarget(), { BrokenCrossAndroid: { ready: vi.fn(), information: vi.fn(), rumble: vi.fn(), copyText: vi.fn(), requestExit: vi.fn() } });
    doc = Object.assign(new EventTarget(), { hidden: false, querySelector: vi.fn(() => null), documentElement: { style: { setProperty: vi.fn() }, classList: { add: vi.fn(), remove: vi.fn() } } });
    nav = { getGamepads: vi.fn(() => ['chromium duplicate']) };
    vi.stubGlobal('window', host); vi.stubGlobal('document', doc); vi.stubGlobal('navigator', nav);
    vi.stubGlobal('KeyboardEvent', class extends Event { code: string; key: string; constructor(type: string, init: KeyboardEventInit = {}) { super(type, init); this.code = init.code ?? ''; this.key = init.key ?? ''; } });
    stop = initializeNativeAndroid();
  });
  afterEach(() => { stop?.(); vi.unstubAllGlobals(); });
  it('exposes four stable exclusive slots before dispatching a standard gamepad event', () => {
    const observed: string[] = [];
    host.addEventListener('gamepadconnected', event => { const pad = (event as any).gamepad; expect(nav.getGamepads()[pad.index]).toBe(pad); observed.push(pad.id); });
    host.__BARBELO_ANDROID_EVENT__({ type: 'pads', pads: [packet('P2', 2), packet('bad', 9), { index: 0, connected: false }] });
    expect(nav.getGamepads().map((p: Gamepad | null) => p?.id ?? null)).toEqual([null, null, 'P2', null]); expect(observed).toEqual(['P2']);
  });
  it('dispatches disconnect then connect for replacement of a controller in the same slot', () => {
    const events: string[] = [], disconnected = vi.fn();
    host.addEventListener('gamepadconnected', e => events.push(`connected:${(e as any).gamepad.id}`));
    host.addEventListener('gamepaddisconnected', e => events.push(`disconnected:${(e as any).gamepad.id}`));
    host.addEventListener('barbelo-mobile-controller-disconnect', disconnected);
    host.__BARBELO_ANDROID_EVENT__({ type: 'pads', pads: [packet('old')] }); host.__BARBELO_ANDROID_EVENT__({ type: 'pads', pads: [packet('new')] });
    expect(events).toEqual(['connected:old', 'disconnected:old', 'connected:new']); expect(disconnected).toHaveBeenCalledTimes(1);
    expect(nav.getGamepads()[0].id).toBe('new');
  });
  it('clears controls on pause and resume, ignores paused packets and requires a fresh packet', () => {
    const blur = vi.fn(); host.addEventListener('blur', blur);
    host.__BARBELO_ANDROID_EVENT__({ type: 'pads', pads: [packet()] }); expect(nav.getGamepads()[0].buttons[0].pressed).toBe(true);
    host.__BARBELO_ANDROID_EVENT__({ type: 'lifecycle', paused: true }); expect(nav.getGamepads()[0].axes).toEqual([0, 0, 0, 0]);
    host.__BARBELO_ANDROID_EVENT__({ type: 'pads', pads: [packet()] }); expect(nav.getGamepads()[0].buttons.some((b: GamepadButton) => b.pressed)).toBe(false);
    host.__BARBELO_ANDROID_EVENT__({ type: 'lifecycle', paused: false }); expect(nav.getGamepads()[0].buttons.every((b: GamepadButton) => b.value === 0)).toBe(true); expect(blur).toHaveBeenCalledTimes(1);
    host.__BARBELO_ANDROID_EVENT__({ type: 'pads', pads: [packet()] }); expect(nav.getGamepads()[0].buttons[0].pressed).toBe(true);
  });
  it('clears native inputs on both document hide and visible resume', () => {
    host.__BARBELO_ANDROID_EVENT__({ type: 'pads', pads: [packet()] }); doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange'));
    host.__BARBELO_ANDROID_EVENT__({ type: 'pads', pads: [packet()] }); expect(nav.getGamepads()[0].axes).toEqual([0, 0, 0, 0]);
    doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange')); expect(nav.getGamepads()[0].buttons[0].value).toBe(0);
  });
  it('sanitizes safe insets and forwards Android Back only as a menu/navigation key', () => {
    host.__BARBELO_ANDROID_EVENT__({ type: 'insets', insets: [NaN, Infinity, -10, 24] }); expect(doc.documentElement.style.setProperty.mock.calls).toEqual([
      ['--mobile-safe-top', '0px'], ['--mobile-safe-right', '0px'], ['--mobile-safe-bottom', '0px'], ['--mobile-safe-left', '24px'],
    ]);
    const codes: string[] = []; host.addEventListener('keydown', e => codes.push((e as KeyboardEvent).code));
    host.__BARBELO_ANDROID_EVENT__({ type: 'back' }); doc.querySelector.mockImplementation((selector: string) => selector === '.menu, #map-overlay, .coop-picker' ? {} : null);
    host.__BARBELO_ANDROID_EVENT__({ type: 'back' }); expect(codes).toEqual(['KeyP', 'Backspace']);
  });
  it('closes the non-menu map overlay through navigation Back, never a gameplay button', () => {
    const codes: string[] = []; host.addEventListener('keydown', e => codes.push((e as KeyboardEvent).code));
    doc.querySelector.mockImplementation((selector: string) => selector.includes('#map-overlay') ? { id: 'map-overlay' } : null);
    host.__BARBELO_ANDROID_EVENT__({ type: 'back' }); expect(codes).toEqual(['Backspace']);
    expect(nav.getGamepads()).toEqual([null, null, null, null]);
  });
  it('initializes once and restores the original backend on disposal', () => {
    expect(initializeNativeAndroid()).toBe(stop); expect(host.BrokenCrossAndroid.ready).toHaveBeenCalledTimes(1);
    stop!(); stop = undefined; expect(nav.getGamepads()).toEqual(['chromium duplicate']); expect(host.__BARBELO_ANDROID_EVENT__).toBeUndefined();
  });
  it.each([true, undefined])('resolves clipboard success/legacy compatibility (%s) to void', async result => {
    host.BrokenCrossAndroid.copyText.mockReturnValue(result);
    await expect(nav.clipboard.writeText('export fixture')).resolves.toBeUndefined();
    expect(host.BrokenCrossAndroid.copyText).toHaveBeenCalledWith('export fixture');
  });
  it('rejects a refused copy once so the caller retains the export code', async () => {
    host.BrokenCrossAndroid.copyText.mockReturnValue(false);
    await expect(nav.clipboard.writeText('private export fixture')).rejects.toThrow('Could not copy to the Android clipboard. Keep the export code and copy it manually.');
    expect(host.BrokenCrossAndroid.copyText).toHaveBeenCalledTimes(1);
  });
  it('reports thrown native failures without leaking private export data or logging', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {}), warnLog = vi.spyOn(console, 'warn').mockImplementation(() => {});
    host.BrokenCrossAndroid.copyText.mockImplementation(() => { throw new Error('private export fixture'); });
    const error = await nav.clipboard.writeText('private export fixture').catch((e: Error) => e);
    expect(error.message).toContain('Could not copy'); expect(error.message).not.toContain('private export fixture');
    expect(errorLog).not.toHaveBeenCalled(); expect(warnLog).not.toHaveBeenCalled(); errorLog.mockRestore(); warnLog.mockRestore();
  });
});
