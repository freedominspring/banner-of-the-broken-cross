import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIRS } from '../src/engine/render/direction';
import { Renderer } from '../src/engine/render/renderer';
import { SpriteLibrary, validateSheet, type AnimSheet, type CharSprites, type ManifestAnimation,
  type ManifestChar, type SpriteAnchor, type SpritePoseOptions, type SpriteSink } from '../src/engine/render/sprites';

afterEach(() => vi.unstubAllGlobals());
const texture = (id: string) => ({ id }) as unknown as WebGLTexture;
function sheet(id: string, frames = 6, extra: Partial<AnimSheet> = {}): AnimSheet {
  return { tex: texture(id), frames, fps: 10, loop: true, rows: 8, fw: 100, fh: 100, w: frames * 100, h: 800, ...extra };
}
function fixture() {
  const body: CharSprites = { id: 'painted', pivot: [.5, .9], worldHeight: 4, strideLength: 4,
    aspect: 1, mirror: false, order: DIRS, unarmed: true, procedural: false,
    aliases: { run_unarmed: 'run_equipped', idle_unarmed: 'idle_equipped', heavy_unarmed: 'heavy_equipped' },
    attachmentAliases: { weapon_sword: 'sword' },
    equipmentSlots: { weapon: { x: .7, y: .6, rotation: 0 }, head: { x: .5, y: .15 }, back: { x: .3, y: .4, behind: true } },
    equipmentLayers: [{ id: 'sword', slot: 'weapon', showWhenUnarmed: true }],
    anims: new Map([
      ['idle', sheet('painted-idle', 2)], ['run', sheet('painted-run')],
      ['heavy', sheet('painted-heavy', 3, { loop: false, hitFrame: 1 })],
      ['idle_equipped', sheet('old-body-idle', 4)], ['run_equipped', sheet('old-body-run', 4)],
      ['heavy_equipped', sheet('old-body-heavy', 4)], ['heavy_weapon_sword', sheet('old-weapon-body', 4)],
    ]) };
  const sword: CharSprites = { ...body, id: 'sword', aliases: {}, attachmentAliases: undefined,
    equipmentLayers: undefined, equipmentSlots: undefined, jointLayer: true, pivot: [.5, .5],
    grip: { x: .2, y: .8, rotation: Math.PI / 4 }, worldHeight: 1.2, order: [...DIRS].reverse(),
    anims: new Map([['idle', sheet('sword', 2, { fw: 40, fh: 80, w: 160, h: 640, sourceColumn: 2 })]]) };
  const lib = new SpriteLibrary(() => texture('loaded'));
  lib.chars.set('painted', body); lib.attachments.set('sword', sword);
  lib.attachments.set('axe', { ...sword, id: 'axe', anims: new Map([['idle', sheet('axe', 4)]]) });
  lib.attachments.set('hat', { ...sword, id: 'hat', anims: new Map([['idle', sheet('hat', 1)]]) });
  lib.ready = true;
  const actor = (options: SpritePoseOptions = {}, anim = 'idle', z = 0, yaw = 0, scale = 1) =>
    lib.actor(1, 'painted', anim, yaw, 0, 0, z, undefined, 0, scale, 0, options);
  const draw = (time = 0, options: SpritePoseOptions = {}, anim = 'idle', z = 0, yaw = 0, scale = 1) => {
    lib.begin(time); actor(options, anim, z, yaw, scale); return lib.draws;
  };
  return { lib, body, sword, actor, draw };
}
function emit(lib: SpriteLibrary, yaw = 0, view = 'main', right?: number[]) {
  const calls: Parameters<SpriteSink['sprite']>[] = [];
  lib.emit({ sprite: (...args) => { calls.push(args); } }, yaw, [0, 2, -10], view, right);
  return calls;
}
function track(frames: number, make: (row: number, frame: number) => SpriteAnchor | null) {
  return Array.from({ length: 8 }, (_, row) => Array.from({ length: frames }, (_, frame) => make(row, frame)));
}
const manifestBody: ManifestChar = { frameWidth: 100, frameHeight: 100, worldHeight: 4,
  equipmentSlots: { weapon: { x: .7, y: .6 } }, equipmentLayers: [{ id: 'sword', slot: 'weapon' }],
  animations: { idle: { image: 'body.png', frames: 2, directions: 8 } } };
const manifestProp: ManifestChar = { frameWidth: 40, frameHeight: 80, worldHeight: 1.2, jointLayer: true,
  grip: { x: .2, y: .8, rotation: .4 }, animations: { idle: { image: 'prop.png', frames: 1, directions: 8 } } };
async function load(body = manifestBody, prop = manifestProp) {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ characters: { painted: body }, attachments: { sword: prop } }) }));
  vi.stubGlobal('Image', class { width = 800; height = 800; src = ''; async decode() {
    if (this.src.includes('wrong-mask')) this.width = 400;
  } });
  const make = vi.fn((_source: TexImageSource) => texture('loaded')), lib = new SpriteLibrary(make);
  await lib.load(); return { lib, make };
}

describe('independent anchored equipment layers', () => {
  it('never swaps the painted body to retained equipped/weapon-specific bodies or doubles weapons', () => {
    const { lib, draw } = fixture();
    for (const anim of ['idle', 'run', 'heavy']) {
      draw(0, { attachment: 'weapon_sword', phase: .38 }, anim);
      expect(lib.draws.map(d => d.id)).toEqual(['painted', 'sword']);
      expect(lib.draws[0].anim).toBe(anim);
      expect(lib.draws[1].jointTo).toBe(lib.draws[0]);
      expect(lib.draws[1].attachmentTo).toBeUndefined();
    }
  });

  it('allows unrelated prop frame counts, dimensions, view order, and viewport heights', () => {
    const { lib, draw } = fixture(); draw(0, { phase: .75 }, 'heavy');
    expect(lib.draws.map(d => d.frame)).toEqual([2, 1]);
    const calls = emit(lib);
    expect(calls[0].slice(6, 10)).toEqual([2 / 3, .5, 1, .625]);
    expect(calls[1].slice(6, 10)).toEqual([.75, .375, 1, .5]);
    expect(calls[1][4]).toBeCloseTo(.6); expect(calls[1][5]).toBeCloseTo(1.2);
    expect(calls[1][15]).toBe(.8); expect(calls[1][17]).toBe(.2);
  });

  it('uses body row/frame anchors with independent per-camera visibility, order and rotation', () => {
    const { lib, body, draw } = fixture();
    body.anims.get('heavy')!.anchors = { weapon: track(3, (row, frame) => frame !== 1 ? null
      : { x: row === 4 ? .75 : .25, y: .25, rotation: Math.PI / 2, behind: row === 4 }) };
    draw(0, { phase: .38 }, 'heavy');
    const rear = emit(lib, 0, 'rear'), front = emit(lib, Math.PI, 'front');
    expect(rear.map(c => c[0])).toEqual([lib.draws[1].sheet.tex, lib.draws[0].sheet.tex]);
    expect(front.map(c => c[0])).toEqual([lib.draws[0].sheet.tex, lib.draws[1].sheet.tex]);
    expect(rear[0][1]).toBeCloseTo(-1); expect(rear[0][2]).toBeCloseTo(2.6); expect(rear[0][3]).toBeCloseTo(.025);
    expect(front[1][1]).toBeCloseTo(-1); expect(front[1][3]).toBeCloseTo(.025);
    expect(rear[0][18]).toBeCloseTo(Math.PI / 4);
    expect(lib.draws.map(d => d.frame)).toEqual([1, 0]);
    draw(.1, { phase: 1 }, 'heavy'); expect(emit(lib)).toHaveLength(1);
  });

  it('resolves all eight real rows without duplication or phase advancement between cameras', () => {
    const { lib, body, draw } = fixture();
    body.anims.get('run')!.anchors = { weapon: track(6, row => ({ x: row / 10, y: .6 })) };
    draw(0, {}, 'run'); draw(.1, {}, 'run', 1);
    const calls = Array.from({ length: 8 }, (_, camera) => emit(lib, camera * Math.PI / 4, `p${camera}`));
    expect(new Set(calls.map(c => c[0][7])).size).toBe(8);
    expect(new Set(calls.map(c => c[1][7])).size).toBe(8);
    expect(lib.draws.map(d => d.frame)).toEqual([1, 0]);
  });

  it('keeps crowd equipment order per eye and rebuilds each frame without stale layers', () => {
    const { lib, body } = fixture();
    body.equipmentLayers!.push({ id: 'hat', slot: 'head', kind: 'accessory' });
    body.anims.get('idle')!.anchors = {
      weapon: track(2, row => ({ x: .7, y: .6, behind: row === 4 })),
    };
    lib.chars.set('plain', { ...body, id: 'plain', equipmentLayers: undefined, equipmentSlots: undefined,
      anims: new Map([['idle', sheet('plain-idle', 2)]]) });
    const textureIds = (calls: ReturnType<typeof emit>) => calls.map(([tex]) => (tex as unknown as { id: string }).id);
    lib.begin(0);
    lib.actor(1, 'plain', 'idle', 0, -2, 0, 0);
    lib.actor(2, 'painted', 'idle', 0, 0, 0, 0);
    lib.actor(3, 'plain', 'idle', 0, 2, 0, 0);
    expect(textureIds(emit(lib, 0, 'rear'))).toEqual(['plain-idle', 'sword', 'painted-idle', 'hat', 'plain-idle']);
    expect(textureIds(emit(lib, Math.PI, 'front'))).toEqual(['plain-idle', 'painted-idle', 'sword', 'hat', 'plain-idle']);
    const visible: Parameters<SpriteSink['sprite']>[] = [];
    lib.emit({ sprite: (...args) => { visible.push(args); } }, Math.PI, [0, 2, -10], 'front', undefined, 2);
    expect(textureIds(visible)).toEqual(['plain-idle', 'plain-idle']);
    lib.begin(.1);
    lib.actor(2, 'plain', 'idle', 0, 0, 0, 0);
    expect(textureIds(emit(lib, 0, 'rear'))).toEqual(['plain-idle']);
  });

  it('reflects off-center anchors and grip basis angles only when art explicitly mirrors', () => {
    const { lib, body, sword, draw } = fixture();
    Object.assign(body.anims.get('idle')!, { rows: 1, mirrorFacing: true, pivot: [.2, .9] });
    body.equipmentSlots!.weapon = { x: .7, y: .6, rotation: .6 };
    Object.assign(sword.anims.get('idle')!, { rows: 1, mirrorFacing: true });
    draw(0, {}, 'idle', 0, -Math.PI / 2);
    const calls = emit(lib);
    expect(calls[1][1]).toBeCloseTo(2); expect(calls[1][2]).toBeCloseTo(1.2);
    expect(calls[1][17]).toBeCloseTo(.8); expect(calls[1][18]).toBeCloseTo(Math.PI / 4 - .6);
    sword.anims.get('idle')!.mirrorFacing = false;
    expect(emit(lib)[1][18]).toBeCloseTo(Math.PI - .6 - Math.PI / 4);
  });

  it('handles tight frameRects and per-frame grip positions with body viewport scaling', () => {
    const { lib, body, sword, draw } = fixture();
    const b = body.anims.get('heavy')!, p = sword.anims.get('idle')!;
    b.frameRects = Array.from({ length: 8 }, () => [[0, 0, 80, 100], [100, 0, 50, 100], [200, 0, 90, 100]]);
    b.worldHeight = 5; b.pivot = [.3, .8];
    b.anchors = { weapon: track(3, () => ({ x: .7, y: .4, scale: 2 })) };
    p.grips = Array.from({ length: 8 }, () => [{ x: .1, y: .2, rotation: .3 }, { x: .4, y: .5 }]);
    draw(0, { phase: .38, height: 10 }, 'heavy');
    const calls = emit(lib);
    expect(calls[0][5]).toBe(10); expect(calls[0][4]).toBe(5);
    expect(calls[1][1]).toBeCloseTo(-2); expect(calls[1][2]).toBeCloseTo(4);
    expect(calls[1][5]).toBeCloseTo(4.8); expect(calls[1][17]).toBe(.1); expect(calls[1][15]).toBe(.2);
    expect(calls[1][18]).toBeCloseTo(-.3);
  });

  it('replaces a default weapon once and supports accessories, palette tints and peaceful sheathing', () => {
    const { lib, body, draw } = fixture();
    Object.assign(body.equipmentLayers![0], { tint: [.8, .9, 1, 1], scale: .75 });
    body.equipmentLayers!.push({ id: 'hat', slot: 'head', kind: 'accessory', tint: [.5, .6, .7, .8], scale: 2 });
    draw(0, { attachment: 'axe', unarmed: true });
    expect(lib.draws.map(d => d.id)).toEqual(['painted', 'axe', 'hat']);
    expect(lib.draws[1].tint).toEqual([.8, .9, 1, 1]); expect(lib.draws[1].scale).toBe(.75);
    expect(lib.draws[2].tint).toEqual([.5, .6, .7, .8]); expect(lib.draws[2].scale).toBe(2);
    body.equipmentLayers![0].showWhenUnarmed = false;
    draw(.1, { unarmed: true }); expect(lib.draws.map(d => d.id)).toEqual(['painted', 'hat']);
    draw(.2, { attachment: 'axe', layers: [{ id: 'weapon_sword', slot: 'weapon', tint: [1, .5, .25, 1] }] });
    expect(lib.draws.map(d => d.id)).toEqual(['painted', 'sword', 'hat']);
    expect(lib.draws[1].tint).toEqual([1, .5, .25, 1]);
  });

  it('supports identity-authored sheath slots, one-entry defaults and species-specific accessories without weapons', () => {
    const { lib, body, draw } = fixture();
    body.equipmentSlots!.weapon = [{ x: .3, y: .5, behind: true }];
    draw(); expect(emit(lib)[0][0]).toBe(lib.draws[1].sheet.tex);
    body.equipmentLayers = [{ id: 'hat', slot: 'crest', kind: 'accessory' }];
    body.equipmentSlots!.crest = Array.from({ length: 8 }, (_, row) => ({ x: .5, y: row / 10 }));
    body.anims.get('idle')!.rows = 1;
    draw(.1, { unarmed: true });
    expect(emit(lib)[1][2]).toBeCloseTo(2);
    expect(emit(lib, Math.PI, 'other')[1][2]).toBeCloseTo(3.6);
  });

  it('is generic for a complete 90-identity roster, with no hero-only equipment path', () => {
    const { lib, body } = fixture(); lib.begin(0);
    for (let i = 0; i < 90; i++) {
      const id = `identity-${i}`;
      lib.chars.set(id, { ...body, id, equipmentSlots: { species_slot: { x: .25, y: .4, behind: i % 2 === 0 } },
        equipmentLayers: [{ id: 'hat', slot: 'species_slot', kind: 'accessory' }] });
      lib.actor(i, id, 'idle', i * .2, i, 0, 0, undefined, 0, .5 + i / 90, 0, { unarmed: true });
    }
    expect(lib.draws).toHaveLength(180); expect(emit(lib)).toHaveLength(180);
    expect(new Set(lib.draws.filter(d => !d.jointTo).map(d => d.id)).size).toBe(90);
  });

  it('inherits body flash/concealment and camera fade while applying layer tint independently', () => {
    const { lib, body } = fixture();
    body.equipmentLayers![0].tint = [.5, .8, 1, .6];
    lib.begin(0); lib.actor(1, 'painted', 'idle', 0, 0, 0, 0, [1.2, .9, .8, .5], .7, 1, .3, { cameraFade: true });
    const calls: Parameters<SpriteSink['sprite']>[] = [];
    lib.emit({ sprite: (...args) => { calls.push(args); } }, 0, [0, 2, 0], 'near');
    expect(calls[1][10]).toBeCloseTo(.6); expect(calls[1][11]).toBeCloseTo(.72); expect(calls[1][12]).toBe(.8);
    expect(calls[0][13]).toBeCloseTo(.5 * .12); expect(calls[1][13]).toBeCloseTo(.5 * .6 * .12);
    expect(calls[1][14]).toBe(.7); expect(calls[1][16]).toBe(0);
  });

  it('retains displacement gait through equipment/frame-count changes and frozen movement', () => {
    const { lib, draw } = fixture(); draw(0, {}, 'run'); draw(.1, {}, 'run', 1);
    expect(lib.draws.map(d => d.frame)).toEqual([1, 0]);
    draw(.2, { attachment: 'axe' }, 'run', 2); expect(lib.draws.map(d => d.frame)).toEqual([3, 2]);
    draw(.3, { attachment: 'axe', freeze: true }, 'run', 3); expect(lib.draws.map(d => d.frame)).toEqual([3, 2]);
    draw(.4, { attachment: 'weapon_sword' }, 'run', 4); expect(lib.draws.map(d => d.frame)).toEqual([4, 1]);
    draw(.5, {}, 'run', 100); expect(lib.draws.map(d => d.frame)).toEqual([4, 1]);
  });

  it('preserves contact timing, hitstop and the Christian charge hold with independent props', () => {
    const { lib, sword, draw } = fixture();
    sword.anims.set('heavy', sheet('sword-heavy', 8, { loop: false, hitFrame: 5 }));
    draw(0, { phase: .38 }, 'heavy'); expect(lib.draws.map(d => d.frame)).toEqual([1, 5]);
    draw(.1, { phase: .9, freeze: true }, 'heavy'); expect(lib.draws.map(d => d.frame)).toEqual([1, 5]);
    draw(.2, {}, 'charge');
    for (let i = 3; i < 20; i++) {
      draw(i * .1, {}, 'charge');
      expect(lib.draws[0].frame).toBeLessThan(1); expect(lib.draws[1].frame).toBeLessThan(5);
    }
    draw(2, { phase: .38 }, 'heavy'); expect(lib.draws.map(d => d.frame)).toEqual([1, 5]);
  });

  it('fails explicitly for absent authored anchors, missing layers and ambiguous migration', () => {
    const { lib, body, draw } = fixture();
    delete body.equipmentSlots!.weapon; draw(); expect(() => emit(lib)).toThrow('Missing joint equipment anchor');
    body.equipmentSlots!.weapon = { x: .5, y: .5 };
    expect(() => draw(0, { layers: [{ id: 'absent', slot: 'head' }] })).toThrow('Missing joint equipment layer');
    lib.attachments.set('old', { ...lib.attachments.get('sword')!, jointLayer: false, fullFrame: true });
    expect(() => draw(0, { attachment: 'old' })).toThrow('legacy full-frame weapon');
    draw(0, { attachment: 'old', layers: [{ id: 'axe', slot: 'weapon' }] });
    expect(lib.draws.map(d => d.id)).toEqual(['painted', 'axe']);
  });
});

describe('joint equipment metadata validation and recoloring', () => {
  it('loads the agreed schema lazily, including masks and authored per-clip/per-pose anchors', async () => {
    const anchors = { weapon: track(2, row => row === 4 ? null : { x: .4, y: .5, rotation: .2, behind: true, scale: .9 }) };
    const { lib, make } = await load({ ...manifestBody, animations: { idle: { ...manifestBody.animations.idle, anchors, recolorMask: 'clothing.png' } } });
    expect(lib.get('painted').anims.get('idle')!.anchors).toEqual(anchors);
    expect(lib.get('painted').anims.get('idle')!.recolorMask!.src).toContain('clothing.png');
    expect(lib.attachments.get('sword')!.grip).toEqual(manifestProp.grip);
    expect(make).not.toHaveBeenCalled(); lib.begin(0); lib.actor(1, 'painted', 'idle', 0, 0, 0, 0);
    expect(emit(lib)).toHaveLength(1); expect(make).toHaveBeenCalledTimes(1);
    lib.dispose();
  });

  it('rejects malformed tracks, normalized coordinates, grips and clothing masks', async () => {
    const a = manifestBody.animations.idle;
    const bad: Partial<ManifestAnimation>[] = [
      { anchors: null as any }, { anchors: [] as any }, { anchors: { weapon: [[{ x: .5, y: .5 }]] } },
      { anchors: { weapon: track(2, () => ({ x: 1.1, y: .5 })) } },
      { anchors: { weapon: track(2, () => ({ x: .5, y: .5, scale: 0 })) } },
      { grips: [[{ x: .5, y: .5 }]] }, { grip: { x: .5, y: NaN } }, { recolorMask: '' },
    ];
    for (const fields of bad) expect(() => validateSheet('body/idle', { ...a, ...fields }, manifestBody, 800, 800)).toThrow();
    await expect(load({ ...manifestBody, animations: { idle: { ...a, recolorMask: 'wrong-mask.png' } } })).rejects.toThrow('mask must match atlas');
    await expect(load(manifestBody, { ...manifestProp, fullFrame: true })).rejects.toThrow('joint layer metadata');
  });

  it('rejects invalid default slots, duplicate defaults and missing joint assets before ready', async () => {
    await expect(load({ ...manifestBody, equipmentSlots: { weapon: [{ x: .5, y: .5 }, null] } })).rejects.toThrow('equipment slot');
    await expect(load({ ...manifestBody, equipmentSlots: { weapon: Array.from({ length: 5 }, () => ({ x: .5, y: .5 })) } })).rejects.toThrow('equipment slot');
    await expect(load({ ...manifestBody, equipmentLayers: [{ id: 'sword', slot: 'weapon' }, { id: 'sword', slot: 'weapon' }] })).rejects.toThrow('duplicate equipment slot');
    await expect(load({ ...manifestBody, equipmentLayers: [{ id: 'missing', slot: 'weapon' }] })).rejects.toThrow('missing joint equipment layer');
    await expect(load({ ...manifestBody, equipmentLayers: [{ id: 'sword', slot: 'weapon', tint: [1, 1, 1, 2] }] })).rejects.toThrow('invalid sprite equipment layer');
  });

  it('recolors clothing only, preserves face/hair/alpha, and keeps differently masked cached slices distinct', async () => {
    const { lib, make } = await load({ ...manifestBody, animations: {
      idle: { ...manifestBody.animations.idle, recolorMask: 'clothing.png' },
      run: { ...manifestBody.animations.idle, recolorMask: 'other-clothing.png' },
      talk: { ...manifestBody.animations.idle, recolorMask: 'clothing.png' },
    } });
    const original = new Uint8ClampedArray([100, 80, 60, 255, 90, 70, 50, 200, 20, 30, 40, 0]);
    const output: Uint8ClampedArray[] = [];
    vi.stubGlobal('document', { createElement: () => {
      let source: HTMLImageElement;
      return { width: 0, height: 0, getContext: () => ({
        drawImage(img: HTMLImageElement) { source = img; }, clearRect() {},
        getImageData() { return { data: source.src.includes('clothing')
          ? new Uint8ClampedArray([255, 255, 255, 0, 255, 255, 255, 255, 255, 255, 255, 0])
          : new Uint8ClampedArray(original) }; },
        putImageData(data: ImageData) { output.push(data.data); },
      }) };
    } });
    const recolor = vi.fn((px: Uint8ClampedArray) => { px.fill(240); });
    lib.skin('painted', 'cloth', recolor); expect(recolor).not.toHaveBeenCalled();
    const skin = lib.get('painted@cloth');
    expect(skin.anims.get('idle')!.tex).toBe(skin.anims.get('talk')!.tex);
    expect(skin.anims.get('run')!.tex).not.toBe(skin.anims.get('idle')!.tex);
    expect(recolor).toHaveBeenCalledTimes(2); expect(make).toHaveBeenCalledTimes(2);
    expect([...output[0]]).toEqual([100, 80, 60, 255, 240, 240, 240, 200, 20, 30, 40, 0]);
    expect(skin.equipmentSlots).toEqual(lib.get('painted').equipmentSlots); lib.dispose();
  });

  it.each<[string, Partial<ManifestChar>]>([
    ['slots without a costume', { equipmentSlots: manifestBody.equipmentSlots }],
    ['empty default layers', { equipmentLayers: [] }],
    ['signature attachment', { jointAttachment: 'sword' }],
    ['attachment-family poses', { jointAnimations: { blade: { idle: 'idle' } } }],
    ['clip-local anchors', { animations: { idle: { ...manifestBody.animations.idle,
      anchors: { weapon: track(2, () => ({ x: .7, y: .6 })) } } } }],
  ])('keeps maskless RGBA and the original lazy texture for modular %s', async (_label, metadata) => {
    const { lib, make } = await load({ ...manifestBody, equipmentSlots: undefined, equipmentLayers: undefined, ...metadata });
    const canvas = vi.fn(() => { throw new Error('Maskless modular art must not be rewritten'); });
    vi.stubGlobal('document', { createElement: canvas });
    const recolor = vi.fn((px: Uint8ClampedArray | Uint8Array) => { px.fill(240); });
    lib.skin('painted', 'cloth', recolor);
    const original = lib.get('painted').anims.get('idle')!, skinned = lib.get('painted@cloth').anims.get('idle')!;
    expect(skinned).toBe(original); expect(make).not.toHaveBeenCalled();
    expect(skinned.tex).toBe(original.tex); expect(make).toHaveBeenCalledTimes(1);
    expect(make.mock.calls[0][0]).toBe(original.img);
    expect(recolor).not.toHaveBeenCalled(); expect(canvas).not.toHaveBeenCalled(); lib.dispose();
  });

  it('keeps maskless special actions unchanged across masked clip transitions, including shared atlases', async () => {
    const a = manifestBody.animations.idle;
    // A garment mask alone opts the whole identity into safe recoloring;
    // no signature weapon or arbitrary default accessory is necessary.
    const { lib, make } = await load({ ...manifestBody, equipmentSlots: undefined, equipmentLayers: undefined, unarmed: true,
      animations: { idle: { ...a, recolorMask: 'clothing.png' }, run: { ...a, recolorMask: 'clothing.png' },
        cough: { ...a, directions: 1, sourceRow: 1 }, swim: { ...a, image: 'special.png' } } });
    const original = new Uint8ClampedArray([100, 80, 60, 255, 90, 70, 50, 200, 20, 30, 40, 0]);
    const output: Uint8ClampedArray[] = [];
    const canvas = vi.fn(() => {
      let source: HTMLImageElement;
      return { width: 0, height: 0, getContext: () => ({
        drawImage(img: HTMLImageElement) { source = img; }, clearRect() {},
        getImageData() { return { data: source.src.includes('clothing')
          ? new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0])
          : new Uint8ClampedArray(original) }; },
        putImageData(data: ImageData) { output.push(data.data); },
      }) };
    });
    vi.stubGlobal('document', { createElement: canvas });
    const recolor = vi.fn((px: Uint8ClampedArray | Uint8Array) => { px.fill(240); });
    lib.skin('painted', 'cloth', recolor);
    const base = lib.get('painted'), skin = lib.get('painted@cloth');
    expect(skin.anims.get('cough')!.img).toBe(base.anims.get('idle')!.img);
    const calls = ['idle', 'cough', 'swim', 'run', 'idle'].map((anim, i) => {
      lib.begin(i * .1); lib.actor(1, 'painted', anim, 0, 0, 0, 0, undefined, 0, 1, 0,
        { unarmed: true, skin: 'cloth', recolor });
      return emit(lib)[0];
    });
    expect(calls[1][0]).toBe(base.anims.get('cough')!.tex);
    expect(calls[2][0]).toBe(base.anims.get('swim')!.tex);
    expect(calls[0][0]).not.toBe(calls[1][0]);
    expect(calls[3][0]).toBe(calls[0][0]); expect(calls[4][0]).toBe(calls[0][0]);
    expect(make.mock.calls[1][0]).toBe(base.anims.get('cough')!.img);
    expect(make.mock.calls[2][0]).toBe(base.anims.get('swim')!.img);
    expect(recolor).toHaveBeenCalledTimes(1); expect(canvas).toHaveBeenCalledTimes(1); expect(make).toHaveBeenCalledTimes(3);
    expect([...output[0]]).toEqual([100, 80, 60, 255, 240, 240, 240, 200, 20, 30, 40, 0]); lib.dispose();
  });
});

describe('signature defaults, sheathing and painted attachment-family poses', () => {
  it('supplies an aliased default signature without caller state and stows it at an authored waist slot', () => {
    const { lib, body, draw } = fixture();
    body.equipmentLayers = undefined; body.jointAttachment = 'weapon_sword';
    body.equipmentSlots!.waist = { x: .25, y: .7, behind: true };
    draw(0, {}, 'idle');
    expect(lib.draws.map(d => d.id)).toEqual(['painted', 'sword']);
    expect(lib.draws[1].layer!.slot).toBe('waist'); expect(emit(lib)[0][0]).toBe(lib.draws[1].sheet.tex);
    draw(.1, {}, 'heavy'); expect(lib.draws[1].layer!.slot).toBe('weapon');
    draw(.2, { attachment: 'axe' }, 'heavy'); expect(lib.draws.map(d => d.id)).toEqual(['painted', 'axe']);
    draw(.3, {}, 'heavy'); expect(lib.draws.map(d => d.id)).toEqual(['painted', 'sword']);
  });

  it('suppresses default weapons for unarmed/story poses without selecting retained body aliases', () => {
    const { lib, body, draw } = fixture();
    body.equipmentLayers = [{ id: 'hat', slot: 'head', kind: 'accessory' }]; body.jointAttachment = 'sword';
    body.anims.set('talk', sheet('painted-talk', 2)); body.aliases.interact = 'talk'; body.aliases.custom_scene = 'talk';
    draw(0, { unarmed: true }, 'idle'); expect(lib.draws.map(d => d.id)).toEqual(['painted', 'hat']);
    expect(lib.draws[0].anim).toBe('idle');
    draw(.1, { unarmed: true, attachment: 'axe' }, 'heavy'); expect(lib.draws.map(d => d.id)).toEqual(['painted', 'hat']);
    draw(.2, {}, 'talk'); expect(lib.draws.map(d => d.id)).toEqual(['painted', 'hat']);
    draw(.3, { layers: [{ id: 'axe', slot: 'weapon', showWhenUnarmed: true }] }, 'interact');
    expect(lib.draws.map(d => d.id)).toEqual(['painted', 'hat']); expect(lib.draws[0].anim).toBe('talk');
    draw(.4, {}, 'custom_scene'); expect(lib.draws.map(d => d.id)).toEqual(['painted', 'hat']);
  });

  it('uses back/waist storage only for relaxed locomotion and held grip anchors for combat', () => {
    const { lib, body, draw } = fixture(); body.jointAttachment = 'sword';
    body.equipmentLayers![0].stowedSlot = 'back'; body.anims.set('walk', sheet('painted-walk'));
    body.anims.get('heavy')!.anchors = { weapon: track(3, () => ({ x: .8, y: .25, rotation: .7 })) };
    for (const anim of ['idle', 'ready', 'run', 'walk']) {
      draw(0, {}, anim); expect(lib.draws[1].layer!.slot).toBe('back');
      expect(emit(lib)[0][0]).toBe(lib.draws[1].sheet.tex);
    }
    draw(.1, { phase: .38 }, 'heavy');
    expect(lib.draws[1].layer!.slot).toBe('weapon');
    const calls = emit(lib); expect(calls[1][2]).toBeCloseTo(2.6); expect(calls[1][18]).toBeCloseTo(.7 - Math.PI / 4);
    draw(.2, {}, 'charge'); expect(lib.draws[1].layer!.slot).toBe('weapon');
  });

  it('excludes overlays where canonical art already contains an inherent prop, including aliases', () => {
    const { lib, body, draw } = fixture(); body.jointAttachment = 'sword';
    body.equipmentLayers![0].hideAnimations = ['idle', 'heavy'];
    body.equipmentLayers![0].stowedSlot = 'back';
    draw(0); expect(lib.draws).toHaveLength(1);
    draw(.1, {}, 'ready'); expect(lib.draws).toHaveLength(1);
    draw(.2, {}, 'finisher'); expect(lib.draws).toHaveLength(1);
    draw(.3, {}, 'run', 1); expect(lib.draws).toHaveLength(2);
    expect(lib.draws[1].layer!.slot).toBe('back');
    expect(lib.draws[0].anim).toBe('run');
  });

  it('opts into new same-identity rifle shoot/reload poses without inferring legacy weapon bodies', () => {
    const { lib, body, sword, draw } = fixture();
    body.jointAttachment = 'sword'; sword.attachmentFamily = 'rifle';
    body.anims.set('ranged', sheet('painted-ranged', 3, { hitFrame: 1 }));
    body.anims.set('shoot_rifle', sheet('painted-rifle-shoot', 2, { loop: false, hitFrame: 1 }));
    body.anims.set('reload_rifle', sheet('painted-rifle-reload', 2, { loop: false }));
    body.anims.set('shoot_weapon_sword', sheet('old-weapon-body-shoot', 4));
    body.aliases.shoot = 'ranged';
    body.jointAnimations = { rifle: { shoot: 'shoot_rifle', reload: 'reload_rifle' } };
    draw(0, { phase: .38 }, 'shoot');
    expect(lib.draws[0]).toMatchObject({ id: 'painted', anim: 'shoot_rifle', frame: 1 });
    draw(.1, { phase: .9, freeze: true }, 'shoot'); expect(lib.draws[0].frame).toBe(1);
    draw(.2, { phase: .6 }, 'reload'); expect(lib.draws[0]).toMatchObject({ anim: 'reload_rifle', frame: 1 });
    draw(.3, { attachment: 'axe', phase: .38 }, 'shoot'); expect(lib.draws[0].anim).toBe('ranged');
    draw(.4, { unarmed: true, phase: .38 }, 'shoot'); expect(lib.draws[0].anim).toBe('ranged');
    expect(lib.draws[0].sheet.tex).not.toBe(body.anims.get('shoot_weapon_sword')!.tex);
  });

  it('resolves explicitly mapped equivalent combat actions and keeps gait continuous through sheathing', () => {
    const { lib, body, sword, draw } = fixture(); body.jointAttachment = 'sword';
    body.equipmentLayers![0].stowedSlot = 'back'; sword.attachmentFamily = 'blade';
    body.anims.set('attack_blade', sheet('painted-blade-attack', 3, { hitFrame: 1 }));
    body.jointAnimations = { blade: { heavy: 'attack_blade' } };
    draw(0, {}, 'run'); draw(.1, {}, 'run', 1); expect(lib.draws[0].frame).toBe(1);
    draw(.2, { phase: .38 }, 'finisher', 1); expect(lib.draws[0].anim).toBe('attack_blade');
    expect(lib.draws[1].layer!.slot).toBe('weapon');
    draw(.3, { attachment: 'axe' }, 'run', 2); expect(lib.draws[0].frame).toBe(3);
    expect(lib.draws[1].layer!.slot).toBe('back');
    // A renamed heavy variant must retain the charge windup hold too.
    for (let i = 4; i < 20; i++) {
      draw(i * .1, {}, 'charge', 2); expect(lib.draws[0].anim).toBe('attack_blade');
      expect(lib.draws[0].frame).toBeLessThan(1);
    }
    draw(2, { phase: .38 }, 'heavy', 2); expect(lib.draws[0].frame).toBe(1);
  });

  it('does not invent hand equipment for any natural-attack creature lacking an explicit default', () => {
    const { lib, body } = fixture(); lib.begin(0);
    for (let i = 0; i < 5; i++) {
      const id = `creature-${i}`; lib.chars.set(id, { ...body, id, equipmentLayers: undefined, jointAttachment: undefined });
      lib.actor(i, id, 'heavy', 0, i, 0, 0, undefined, 0, 1, 0, { phase: .38 });
    }
    expect(lib.draws).toHaveLength(5); expect(lib.draws.every(d => !d.jointTo)).toBe(true);
  });

  it('loads defaults/family maps and rejects missing references, legacy targets and malformed policy fields', async () => {
    const body: ManifestChar = { ...manifestBody, equipmentLayers: undefined, jointAttachment: 'signature',
      attachmentAliases: { signature: 'sword' }, jointAnimations: { staff: { idle: 'idle' } } };
    const { lib } = await load(body, { ...manifestProp, attachmentFamily: 'staff' });
    expect(lib.get('painted').jointAttachment).toBe('signature');
    expect(lib.attachments.get('sword')!.attachmentFamily).toBe('staff');
    expect(lib.animation(lib.get('painted'), 'idle')).toBe('idle'); lib.dispose();
    await expect(load({ ...body, jointAttachment: 'missing' })).rejects.toThrow('missing default joint attachment');
    await expect(load({ ...body, jointAnimations: { staff: { shoot: 'absent' } } })).rejects.toThrow('missing joint animation');
    await expect(load({ ...body, jointAnimations: { staff: { shoot: 'shoot_equipped' } } })).rejects.toThrow('invalid painted joint animation');
    await expect(load({ ...body, jointAnimations: null as any })).rejects.toThrow('invalid joint animations');
    await expect(load({ ...manifestBody, equipmentLayers: [{ id: 'sword', slot: 'weapon', stowedSlot: '' }] })).rejects.toThrow('invalid sprite equipment layer');
    await expect(load({ ...manifestBody, equipmentLayers: [{ id: 'sword', slot: 'weapon', hideAnimations: [1] as any }] })).rejects.toThrow('invalid sprite equipment layer');
  });
});

describe('rotated layer renderer integration', () => {
  it('keeps legacy instance geometry at zero rotation and stores joint rotation in the reserved attribute', () => {
    const sources: string[] = [], pointers: number[][] = [];
    const gl = new Proxy({}, { get: (_target, key) => {
      if (key === 'getShaderParameter' || key === 'getProgramParameter') return () => true;
      if (key === 'shaderSource') return (_shader: unknown, source: string) => sources.push(source);
      if (key === 'vertexAttribPointer') return (...args: number[]) => pointers.push(args);
      if (/^[A-Z_0-9]+$/.test(String(key))) return 1;
      if (String(key).startsWith('create') || key === 'getUniformLocation') return () => ({});
      return () => {};
    } }) as WebGL2RenderingContext;
    const renderer = new Renderer({ getContext: () => gl } as unknown as HTMLCanvasElement);
    renderer.sprite(texture('body'), 0, 0, 0, 2, 4, 0, 0, 1, 1, 1, 1, 1, 1, 0, .9);
    renderer.sprite(texture('prop'), 1, 2, 3, .6, 1.2, 0, 0, 1, 1, 1, 1, 1, 1, 0, .8, 0, .2, Math.PI / 2);
    expect(renderer.sprites.stride).toBe(20); expect(renderer.sprites.data[17]).toBe(0);
    expect(renderer.sprites.data[37]).toBeCloseTo(Math.PI / 2);
    expect(pointers.some(p => p[0] === 5 && p[4] === 80 && p[5] === 64)).toBe(true);
    expect(sources.some(s => s.includes('cos(iExtra.y)') && s.includes('-s * q.x + c * q.y'))).toBe(true);
  });
});
