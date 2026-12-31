import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseCoopPlayer } from '../src/game/ui/coop';
import type { AudioEngine } from '../src/engine/audio';

vi.mock('../src/game/meta/save', () => ({
  loadSaveSlots: () => ({ profiles: [{ rank: 1, recruits: [] }, { rank: 1, recruits: [], heroes: { christian: { level: 1 }, natalie: { level: 1 }, wayward: { level: 1 }, bard: { level: 1 } } }, null] }),
  createProfileInSlot: vi.fn(),
}));

class ElementStub {
  style = {}; className = ''; textContent = ''; type = ''; children: ElementStub[] = []; removed = false;
  onclick?: (event: Event) => void;
  append(...elements: ElementStub[]) { this.children.push(...elements); }
  replaceChildren() { this.children = []; }
  remove() { this.removed = true; }
  scrollIntoView() {}
}
class Key extends Event {
  constructor(public code: string, public repeat = false) { super('keydown', { cancelable: true }); }
}

describe('co-op picker keyboard/native/touch Back', () => {
  let host: EventTarget, ui: ElementStub, audio: AudioEngine, pads: any[], frames: Map<number, FrameRequestCallback>, sequence: number;
  const tick = () => { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(1000)); };
  beforeEach(() => {
    host = new EventTarget(); ui = new ElementStub(); audio = { play: vi.fn() } as unknown as AudioEngine;
    frames = new Map(); sequence = 0;
    pads = [null, null, { connected: true, buttons: Array.from({ length: 17 }, () => ({ value: 0 })), axes: [0, 0] }];
    vi.stubGlobal('window', host); vi.stubGlobal('document', { createElement: () => new ElementStub() });
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++sequence, callback); return sequence; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  });
  afterEach(() => vi.unstubAllGlobals());
  it.each(['Backspace', 'KeyP'])('%s cancels and disposes the profile prompt exactly once', async code => {
    const selection = chooseCoopPlayer(ui as unknown as HTMLElement, audio, 2, 0), event = new Key(code);
    host.dispatchEvent(event); expect(event.defaultPrevented).toBe(true); expect(await selection).toBeNull();
    expect(ui.children[0].removed).toBe(true); expect(frames.size).toBe(0);
    const after = new Key(code); host.dispatchEvent(after); expect(after.defaultPrevented).toBe(false);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });
  it('ignores a repeated Back and supports the tappable Back button', async () => {
    const selection = chooseCoopPlayer(ui as unknown as HTMLElement, audio, 2, 0);
    host.dispatchEvent(new Key('Backspace', true)); expect(frames.size).toBe(1);
    const panel = ui.children[0].children[0], back = panel.children[3].children[0];
    expect(back.textContent).toBe('Back'); back.onclick!(new Event('click'));
    expect(await selection).toBeNull(); expect(frames.size).toBe(0);
  });
  it('keeps A owned by Player 2, and character Back returns to the profile prompt', async () => {
    const selection = chooseCoopPlayer(ui as unknown as HTMLElement, audio, 2, 0);
    pads[0] = { connected: true, buttons: [{ value: 1 }], axes: [0, 0] }; tick();
    expect(ui.children[0].children[0].children[0].textContent).toContain('PROFILE');
    pads[2].buttons[0].value = 1; tick(); await Promise.resolve();
    expect(ui.children[0].children[0].children[0].textContent).toContain('CHARACTER');
    host.dispatchEvent(new Key('Backspace')); await Promise.resolve();
    expect(ui.children[0].children[0].children[0].textContent).toContain('PROFILE');
    host.dispatchEvent(new Key('KeyP')); expect(await selection).toBeNull(); expect(frames.size).toBe(0);
  });
  it('controller disconnection resolves the pending prompt without a leaked polling loop', async () => {
    const selection = chooseCoopPlayer(ui as unknown as HTMLElement, audio, 2, 0);
    pads[2] = null; tick(); expect(await selection).toBeNull(); expect(frames.size).toBe(0);
  });
});
