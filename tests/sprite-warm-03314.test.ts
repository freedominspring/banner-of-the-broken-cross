import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpriteLibrary } from '../src/engine/render/sprites';
import { Renderer } from '../src/engine/render/renderer';
import { defaultGraphics } from '../src/engine/render/graphics';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function roster(large = false) {
  const clip = (image: string) => ({ image, frames: 2, directions: 8 });
  const actor = (id: string) => ({
    frameWidth: 16, frameHeight: 16, animationAliases: { run: 'stride' },
    animations: { idle: clip(id + '-idle.png'), stride: clip(id + '-run.png'), attack: clip(id + '-attack.png') },
    equipmentSlots: { hand: { x: .3, y: .5 } },
    equipmentLayers: [{ id: 'sword', slot: 'hand' }],
  });
  const gear = (image: string) => ({
    frameWidth: 16, frameHeight: 16, jointLayer: true, animations: { idle: clip(image) },
  });
  const manifest = {
    characters: { a: actor('a'), b: actor('b'), c: actor('c'), d: actor('d') },
    attachments: { sword: gear('sword.png'), axe: gear('axe.png') },
  };
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => manifest }));
  vi.stubGlobal('Image', class {
    width = large ? 4096 : 32; height = large ? 4096 : 128; src = '';
    async decode() {}
  });
  const make = vi.fn((_src: TexImageSource) => ({} as WebGLTexture)), remove = vi.fn();
  const lib = new SpriteLibrary(make, remove);
  await lib.load();
  return { lib, make, remove };
}

describe('bounded enemy texture warmup', () => {
  it('shares aliases and gear, caps uploads and leaves unrelated identities lazy', async () => {
    const { lib, make, remove } = await roster();
    expect(make).not.toHaveBeenCalled();
    expect(lib.warmFirstView(['unknown', 'a', 'a', 'b', 'c', 'd'])).toBe(6);
    expect(lib.warmFirstView(['d'])).toBe(0);
    expect(lib.draws).toHaveLength(0);
    expect(make.mock.calls.map(([src]) => (src as HTMLImageElement).src.split('/').pop())).toEqual([
      'a-run.png', 'sword.png', 'b-run.png', 'c-run.png', 'a-idle.png', 'b-idle.png',
    ]);
    expect(lib.stats.warmBytes).toBeLessThanOrEqual(32 * 1024 * 1024);
    lib.begin(0);
    for (let i = 0; i < 24; i++) lib.actor(i, 'a', 'run', 0, i, 0, 0);
    const sprite = vi.fn();
    lib.emit({ sprite, spriteVisible: () => false }, 0, [0, 0, 0], 'left');
    lib.emit({ sprite }, Math.PI, [0, 0, 0], 'right');
    expect(lib.stats).toMatchObject({ poseHits: 24, submitted: 48, culled: 48, textureUploads: 6 });
    expect(make).toHaveBeenCalledTimes(6);
    expect(lib.draws[0].directions.get('right')).not.toBe(lib.draws[0].directions.get('left'));
    lib.begin(1);
    lib.actor(0, 'a', 'run', 0, 0, 0, 0, undefined, 0, 1, 0, { layers: [{ id: 'axe', slot: 'hand' }] });
    lib.actor(1, 'a', 'run', 0, 0, 0, 0);
    expect(lib.draws.map(d => d.id)).toEqual(['a', 'axe', 'a', 'sword']);
    lib.emit({ sprite }, 0, [0, 0, 0]);
    expect(lib.stats.textureUploads).toBe(7);
    lib.dispose();
    expect(remove).toHaveBeenCalledTimes(7);
    expect(lib.warmFirstView(['a'])).toBe(0);
  });

  it('limits a quiet frame to one small sheet and abandons unfinished requests before combat', async () => {
    const { lib, make } = await roster();
    const actors = [{ id: 'c', attack: 'attack' }];
    lib.planUpcoming(actors);
    lib.prepareNextSheet();
    lib.cancelUpcoming();
    await Promise.resolve();
    lib.prepareNextSheet();
    expect(make).not.toHaveBeenCalled();
    lib.planUpcoming(actors);
    lib.prepareNextSheet();
    await Promise.resolve();
    expect(make).not.toHaveBeenCalled();
    lib.prepareNextSheet();
    expect(make).toHaveBeenCalledTimes(1);
    expect(lib.stats.intermissionUploads).toBe(1);
    lib.cancelUpcoming();
    lib.planUpcoming(actors);
    lib.prepareNextSheet();
    await Promise.resolve();
    lib.dispose();
    lib.prepareNextSheet();
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('does not force an oversized atlas onto the GPU', async () => {
    const { lib, make } = await roster(true);
    lib.planUpcoming([{ id: 'a', attack: 'attack' }]);
    for (let n=0; n<10; n++) { lib.prepareNextSheet(); await Promise.resolve(); }
    expect(lib.warmFirstView(['a'])).toBe(0);
    expect(make).not.toHaveBeenCalled();
    lib.dispose();
  });
});

describe('match-owned texture settings', () => {
  function fixture() {
    vi.stubGlobal('window', {}); // No Settings panel or UI listener.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail!: (error: Error) => void;
    const loading = new Promise<void>((_, reject) => { fail = reject; });
    const setResolution = vi.fn((level: string) => level === 'lowest' ? Promise.resolve() : loading);
    const renderer: Renderer = Object.assign(Object.create(Renderer.prototype), {
      graphics: defaultGraphics(), characters: { ready: true, resolution: 'lowest', setResolution }, resize: vi.fn(),
    });
    const rollback = vi.fn();
    return { renderer, rollback, setResolution, fail };
  }

  it('restores the last working setting after the user leaves the menu', async () => {
    const { renderer, rollback, fail, setResolution } = fixture();
    renderer.applyGraphics({ ...defaultGraphics(), spriteResolution: 'original' }, rollback);
    renderer.applyGraphics({ ...defaultGraphics(), spriteResolution: 'original', showFps: true }, rollback);
    expect(setResolution).toHaveBeenCalledTimes(1);
    fail(new Error('decode failed'));
    await Promise.resolve();
    expect(renderer.graphics.spriteResolution).toBe('lowest');
    expect(rollback).toHaveBeenCalledExactlyOnceWith('lowest');
  });

  it('ignores stale failures when the pending change is canceled', async () => {
    const { renderer, rollback, fail, setResolution } = fixture();
    renderer.applyGraphics({ ...defaultGraphics(), spriteResolution: 'low' }, rollback);
    renderer.applyGraphics(defaultGraphics(), rollback);
    fail(new Error('stale failure'));
    await Promise.resolve();
    expect(setResolution).toHaveBeenCalledTimes(2);
    expect(rollback).not.toHaveBeenCalled();
  });
});
