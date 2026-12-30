import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnyInput, playCinematic } from '../src/game/cinematic/view';
import { defaultSubtitleSettings } from '../src/game/ui/subtitles';
import type { AudioEngine } from '../src/engine/audio';

// In-memory browser surfaces only: these tests never create a window or audio device.
class Element extends EventTarget {
  style: Record<string, string> = {}; dataset: Record<string, string> = {};
  children: Element[] = []; parent?: Element; id = ''; textContent = ''; disabled = false;
  onclick?: () => void; width = 480; height = 270;
  append(...items: Element[]) { for (const item of items) { item.parent = this; this.children.push(item); } }
  appendChild(item: Element) { this.append(item); return item; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(item => item !== this); }
  setAttribute() {}
  getContext() {
    return new Proxy({ measureText: (text: string) => ({ width: text.length }), createRadialGradient: () => ({ addColorStop() {} }) }, {
      get(target, key) { return key in target ? target[key as keyof typeof target] : () => {}; },
    });
  }
}
class Key extends Event {
  repeat = false;
  constructor(readonly code: string) { super('keydown', { cancelable: true }); }
}
async function flush() { for (let i = 0; i < 20; i++) await Promise.resolve(); }
function fixture(decode: () => Promise<void> = async () => {}) {
  vi.useFakeTimers();
  const win = new EventTarget(), doc = Object.assign(new EventTarget(), { hidden: false, body: new Element(), createElement: () => new Element() });
  const frames: FrameRequestCallback[] = [], pads: { connected: boolean; buttons: { pressed: boolean; value: number }[] }[] = [];
  vi.stubGlobal('window', Object.assign(win, { innerHeight: 720, innerWidth: 1280 }));
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { getGamepads: () => pads });
  vi.stubGlobal('KeyboardEvent', Key);
  vi.stubGlobal('Image', class { src = ''; width = 480; height = 270; decode = decode; });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  const audio = { ctx: { state: 'running' }, busGain: { vo: 1, master: 1 }, unlock: vi.fn(), play: vi.fn(), stopSounds: vi.fn(), loop: vi.fn(async () => {}), getVoiceOutput: () => null } as unknown as AudioEngine;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
    { image: 'one.png', durationMs: 1000, transition: 'cut', pan: { from: [.5, .5, 1], to: [.5, .5, 1] }, sfx: [], subtitle: { speaker: 'Narrator', text: 'Original dialogue.' } },
  ]))));
  const find = (id: string, element = doc.body): Element | undefined => element.id === id ? element : element.children.map(child => find(id, child)).find(Boolean);
  const play = () => playCinematic({ audio, subtitles: defaultSubtitleSettings() });
  const frame = () => { const callback = frames.shift(); expect(callback).toBeDefined(); callback!(performance.now()); };
  return { win, doc, audio, frames, pads, find, play, frame };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('intro preparation and voice controls', () => {
  it('exits while an artwork decode is stalled, without unlocking audio or retaining input listeners', async () => {
    const f = fixture(() => new Promise(() => {})), result = f.play(); await flush();
    expect(f.find('cinematic')?.dataset.state).toBe('loading');
    f.find('cinematic-exit')!.onclick!();
    expect(await result).toMatchObject({ skipped: true, slides: 1 }); expect(f.doc.body.children).toHaveLength(0);
    expect(f.audio.unlock).not.toHaveBeenCalled(); expect(f.frames).toHaveLength(0);
    const key = new Key('Space'); f.win.dispatchEvent(key); expect(key.defaultPrevented).toBe(false);
  });

  it('exits the blocked-audio gate and stops its pending input polling', async () => {
    const f = fixture(); Object.assign(f.audio.ctx!, { state: 'suspended' });
    const result = f.play(); await flush(); await vi.advanceTimersByTimeAsync(30);
    expect(f.find('cinematic')?.dataset.state).toBe('gate'); expect(f.frames).toHaveLength(1);
    f.find('cinematic-exit')!.onclick!();
    expect(await result).toMatchObject({ skipped: true }); f.frame();
    expect(f.frames).toHaveLength(0); expect(f.doc.body.children).toHaveLength(0);
    expect(f.audio.unlock).toHaveBeenCalledOnce(); expect(f.audio.loop).not.toHaveBeenCalled();
  });

  it.each(['gamepaddisconnected', 'barbelo-mobile-controller-disconnect'])('pauses on %s and unlocks audio on controller resume', async event => {
    const f = fixture(), result = f.play(); await flush(); await vi.advanceTimersByTimeAsync(30);
    const root = f.find('cinematic')!;
    f.win.dispatchEvent(new Event(event)); expect(root.dataset.paused).toBe('true');
    f.pads.push({ connected: true, buttons: Array.from({ length: 10 }, (_, index) => ({ pressed: index === 9, value: index === 9 ? 1 : 0 })) });
    f.frame(); expect(root.dataset.paused).toBe('false'); expect(f.audio.unlock).toHaveBeenCalledTimes(2);
    await flush(); f.find('cinematic-exit')!.onclick!(); f.frame(); await vi.advanceTimersByTimeAsync(420);
    expect(await result).toMatchObject({ skipped: true }); expect(f.frames).toHaveLength(0);
    f.win.dispatchEvent(new Event(event)); expect(root.dataset.paused).toBe('false');
  });

  it('leaves Tab navigation and focused-button activation available to keyboard users', () => {
    const f = fixture(), input = new AnyInput();
    const tab = new Key('Tab'); f.win.dispatchEvent(tab); expect(tab.defaultPrevented).toBe(false);
    const enter = new Key('Enter'); Object.defineProperty(enter, 'target', { value: { closest: () => ({}) } });
    f.win.dispatchEvent(enter); expect(enter.defaultPrevented).toBe(false);
    const space = new Key('Space'); f.win.dispatchEvent(space); expect(space.defaultPrevented).toBe(true);
    input.dispose();
  });
});
