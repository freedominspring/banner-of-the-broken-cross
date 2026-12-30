import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIRS, DIRS_16, DIRS_32, directionOrder, viewCount, dirIndex, dirIndexHyst, rowFor } from '../src/engine/render/direction';
import { SpriteLibrary, frameUV, validateSheet, type AnimSheet, type CharSprites,
  type FrameRect, type ManifestAnimation, type ManifestChar, type SpriteAnchor, type SpriteSink } from '../src/engine/render/sprites';

// Independent expectations: never derive the expected labels/rows from the renderer.
const EIGHT = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
const SIXTEEN = ['S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW', 'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE'];
const THIRTY_TWO = SIXTEEN.flatMap(name => [name, `${name}+11.25`]);
const FIVE = ['S', 'SW', 'W', 'NW', 'N'];
const TAU = Math.PI * 2, EPSILON = 1e-7, FIVE_DEGREES = 5 * Math.PI / 180;
const orders = (count: number) => count === 32 ? THIRTY_TWO : count === 16 ? SIXTEEN : count === 5 ? FIVE : EIGHT;
const yawFor = (index: number, count: number, camera = 0) => camera + Math.PI - index * TAU / count;
const shuffled = (order: readonly string[]) => order.map((_, row) => order[(row * 5 + 3) % order.length]);
const texture = (id: string) => ({ id }) as unknown as WebGLTexture;
type SpriteCall = Parameters<SpriteSink['sprite']>;

afterEach(() => vi.unstubAllGlobals());

function sheet(id: string, rows: number, extra: Partial<AnimSheet> = {}): AnimSheet {
  const frames = 3;
  // Every row/frame owns a separate atlas cell. Variable widths also detect using
  // an eight-view weapon index to look up a sixteen-view body's draw metrics.
  const frameRects: FrameRect[][] = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: frames }, (_, frame) => [(frame + 1) * 64, (row + 1) * 64, 24 + row, 40 + frame]));
  return { tex: texture(id), frames, fps: 10, loop: true, rows, fw: 40, fh: 64,
    w: (frames + 2) * 64, h: (rows + 2) * 64, frameRects, ...extra };
}

function character(id: string, anims: Record<string, AnimSheet>, extra: Partial<CharSprites> = {}): CharSprites {
  const first = Object.values(anims)[0];
  return { id, anims: new Map(Object.entries(anims)), aliases: {}, pivot: [.3, .8], worldHeight: 3.2,
    aspect: first.fw / first.fh, mirror: first.rows === 5, order: orders(first.rows),
    unarmed: true, procedural: false, ...extra };
}

function library(characters: CharSprites[], attachments: CharSprites[] = []) {
  const lib = new SpriteLibrary(() => texture('unused-upload'));
  for (const c of characters) lib.chars.set(c.id, c);
  for (const c of attachments) lib.attachments.set(c.id, c);
  lib.ready = true;
  return lib;
}

function emit(lib: SpriteLibrary, camera = 0, view = 'main'): SpriteCall[] {
  const calls: SpriteCall[] = [];
  lib.emit({ sprite: (...args) => { calls.push(args); } }, camera, [0, 4, -10], view);
  return calls;
}

function uvAt(s: AnimSheet, row: number, frame: number, flip = false) {
  const [x, y, w, h] = s.frameRects![row][frame];
  return flip ? [(x + w) / s.w, y / s.h, x / s.w, (y + h) / s.h]
    : [x / s.w, y / s.h, (x + w) / s.w, (y + h) / s.h];
}

function manifestAnimation(image: string, s: AnimSheet): ManifestAnimation {
  return { image, frames: s.frames, fps: s.fps, loop: s.loop, rows: s.rows,
    frameWidth: s.fw, frameHeight: s.fh, frameRects: s.frameRects,
    directionOrder: s.directionOrder ? [...s.directionOrder] : undefined };
}

const manifestCharacter = (animations: Record<string, ManifestAnimation>, extra: Partial<ManifestChar> = {}): ManifestChar =>
  ({ frameWidth: 40, frameHeight: 64, pivot: [.3, .8], worldHeight: 3.2, unarmed: true, animations, ...extra });

describe('authored direction labels and camera-relative selection', () => {
  it('exposes complete independent 8/16/32 orders and retains legacy view counts', () => {
    expect(DIRS).toEqual(EIGHT); expect(DIRS_16).toEqual(SIXTEEN); expect(DIRS_32).toEqual(THIRTY_TWO);
    for (const count of [8, 16, 32]) {
      expect(directionOrder(count)).toEqual(orders(count));
      expect(new Set(directionOrder(count)).size).toBe(count);
    }
    for (const rows of [1, 5, 8]) expect(viewCount(rows)).toBe(8);
    expect(viewCount(16)).toBe(16); expect(viewCount(32)).toBe(32);
    for (const count of [0, 1, 5, 12, 24, 64]) expect(() => directionOrder(count)).toThrow('Unsupported');
  });

  it.each([16, 32])('selects every %i-view yaw, including rotations and nonzero cameras', count => {
    for (let index = 0; index < count; index++) for (const camera of [0, .37, -2.1, Math.PI]) {
      for (const turns of [-2, -1, 0, 1, 2]) {
        const yaw = yawFor(index, count, camera) + turns * TAU;
        expect(dirIndex(yaw, camera, count), `view ${count}, direction ${index}, camera ${camera}`).toBe(index);
        expect(dirIndexHyst(yaw, camera, -1, undefined, count)).toBe(index);
      }
    }
  });

  it.each([8, 16, 32])('resolves epsilon boundaries and the S wrap in %i views', count => {
    const half = Math.PI / count;
    for (let index = 0; index < count; index++) {
      const center = yawFor(index, count, .42);
      expect(dirIndex(center - half + EPSILON, .42, count)).toBe(index);
      expect(dirIndex(center - half - EPSILON, .42, count)).toBe((index + 1) % count);
      expect(dirIndex(center + half - EPSILON, .42, count)).toBe(index);
      expect(dirIndex(center + half + EPSILON, .42, count)).toBe((index + count - 1) % count);
      expect(dirIndexHyst(center - half - EPSILON, .42, index, 0, count)).toBe((index + 1) % count);
    }
    expect(dirIndex(Math.PI - EPSILON, 0, count)).toBe(0);
    expect(dirIndex(-Math.PI + EPSILON, 0, count)).toBe(0);
    expect(dirIndexHyst(-Math.PI + EPSILON, 0, 0, undefined, count)).toBe(0);
  });

  it.each([8, 16, 32])('holds boundary jitter but releases within the next %i-view sector', count => {
    const step = TAU / count;
    for (let index = 0; index < count; index++) {
      const center = yawFor(index, count);
      for (const sign of [-1, 1]) {
        expect(dirIndexHyst(center + sign * (step / 2 + EPSILON), 0, index, undefined, count)).toBe(index);
        expect(dirIndexHyst(center + sign * step * .75, 0, index, undefined, count))
          .toBe((index - sign + count) % count);
      }
      for (const invalid of [-1, count, count + 3])
        expect(dirIndexHyst(center, 0, invalid, undefined, count)).toBe(index);
    }
  });

  it('retains the explicit five-degree legacy hysteresis threshold on both sides of wrap', () => {
    const edge = TAU / 16 + FIVE_DEGREES;
    for (const sign of [-1, 1]) {
      expect(dirIndexHyst(Math.PI + sign * (edge - EPSILON), 0, 0)).toBe(0);
      expect(dirIndexHyst(Math.PI + sign * (edge + EPSILON), 0, 0)).toBe(sign < 0 ? 1 : 7);
    }
  });
});

describe('authored row mapping, validation and UVs', () => {
  it.each([16, 32])('uses every distinct %i-row cell in custom order without mirroring', count => {
    const order = shuffled(orders(count)), s = sheet(`body-${count}`, count);
    for (let index = 0; index < count; index++) {
      const row = order.indexOf(orders(count)[index]);
      expect(rowFor(index, order, false, count, count)).toEqual([row, false]);
      for (let frame = 0; frame < s.frames; frame++)
        expect(frameUV(s, 99, index, order, false, frame, count)).toEqual(uvAt(s, row, frame));
    }
    expect(new Set(s.frameRects!.map(row => JSON.stringify(row))).size).toBe(count);
  });

  it.each([16, 32])('gives clip-local %i-row ordering precedence over identity ordering', count => {
    const identityOrder = [...orders(count)].reverse(), clipOrder = shuffled(orders(count));
    const s = sheet('override', count, { directionOrder: clipOrder });
    for (let index = 0; index < count; index++)
      expect(frameUV(s, 0, index, identityOrder, false, 2, count))
        .toEqual(uvAt(s, clipOrder.indexOf(orders(count)[index]), 2));
  });

  it.each([16, 32])('preserves grid columns and source offsets with %i authored rows', count => {
    const s = sheet('grid', count, { frameRects: undefined, fw: 24, fh: 40,
      sourceColumn: 2, sourceRow: 3, w: 5 * 24, h: (count + 3) * 40 });
    for (let row = 0; row < count; row++)
      expect(frameUV(s, .21, row, orders(count), false, undefined, count))
        .toEqual([4 / 5, (row + 3) / (count + 3), 1, (row + 4) / (count + 3)]);
  });

  it('converts explicit index counts without losing the legacy eight-view default', () => {
    const eightRows = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 0];
    for (let index = 0; index < 16; index++) expect(rowFor(index, EIGHT, false, 8, 16)).toEqual([eightRows[index], false]);
    for (let index = 0; index < 8; index++) {
      expect(rowFor(index, SIXTEEN, false, 16)).toEqual([index * 2, false]);
      expect(rowFor(index, THIRTY_TWO, false, 32)).toEqual([index * 4, false]);
    }
    expect(rowFor(-1, SIXTEEN, false, 16, 16)).toEqual([15, false]);
    expect(rowFor(32, THIRTY_TWO, false, 32, 32)).toEqual([0, false]);
  });

  it.each([16, 32])('validates complete unmirrored %i-view layouts and defaults their labels', count => {
    const s = sheet('valid', count), a = manifestAnimation('fixture.png', s), c = manifestCharacter({ idle: a });
    expect(validateSheet('body/idle', a, c, s.w, s.h)).toMatchObject({ rows: count, directionOrder: orders(count) });
    const grid = { ...a, rows: undefined, directions: count, frameRects: undefined };
    expect(validateSheet('body/idle', grid, c, a.frames * s.fw, count * s.fh).rows).toBe(count);
    const identity = shuffled(orders(count)), override = [...orders(count)].reverse();
    expect(validateSheet('body/idle', a, { ...c, directionOrder: identity }, s.w, s.h).directionOrder).toEqual(identity);
    expect(validateSheet('body/idle', { ...a, directionOrder: override }, { ...c, directionOrder: identity }, s.w, s.h).directionOrder).toEqual(override);
    expect(() => validateSheet('body/idle', a, { ...c, mirror: true }, s.w, s.h)).toThrow('directions');
    expect(() => validateSheet('body/idle', { ...a, frameRects: s.frameRects!.slice(0, -1) }, c, s.w, s.h)).toThrow('frameRects');
    expect(() => validateSheet('body/idle', grid, c, a.frames * s.fw, (count - 1) * s.fh)).toThrow('outside atlas');
  });

  for (const count of [8, 16, 32]) {
    const labels = orders(count);
    const invalidOrders = [
      ['missing label', labels.slice(0, -1)],
      ['duplicate label', [...labels.slice(0, -1), labels[0]]],
      ['unknown label', [...labels.slice(0, -1), 'not-a-direction']],
      ['only eight labels', count === 8 ? ['S'] : EIGHT],
    ] as const;
    it.each(invalidOrders)(`rejects ${count}-view %s at identity and clip scope`, (_reason, order) => {
      const s = sheet('invalid', count), a = manifestAnimation('fixture.png', s), c = manifestCharacter({ idle: a });
      expect(() => validateSheet('body/idle', a, { ...c, directionOrder: [...order] }, s.w, s.h)).toThrow('directionOrder');
      expect(() => validateSheet('body/idle', { ...a, directionOrder: [...order] }, c, s.w, s.h)).toThrow('directionOrder');
    });
  }
});

describe('SpriteLibrary authored multi-view emission', () => {
  it.each([16, 32])('emits all %i real rows independently for opposite cameras without advancing frames', count => {
    const order = shuffled(orders(count)), s = sheet('body', count, { directionOrder: order });
    const lib = library([character('body', { idle: s })]), selected = new Set<number>();
    for (let index = 0; index < count; index++) {
      lib.begin(index / 60);
      lib.actor(index + 1, 'body', 'idle', yawFor(index, count), 0, 0, 0, undefined, 0, 1, 0, { phase: .6 });
      const draw = lib.draws[0], frame = draw.frame;
      for (const [camera, view, expected] of [[0, 'p1', index], [Math.PI, 'p2', (index + count / 2) % count], [0, 'p1', index]] as const) {
        const calls = emit(lib, camera, view), row = order.indexOf(orders(count)[expected]);
        expect(calls).toHaveLength(1);
        expect(calls[0].slice(6, 10), `${count} views, ${view}, index ${index}`).toEqual(uvAt(s, row, frame));
        expect(calls[0][4]).toBeCloseTo(3.2 * s.frameRects![row][frame][2] / s.frameRects![row][frame][3]);
        expect(draw.frame).toBe(frame);
        if (view === 'p1') selected.add(calls[0][7]);
      }
      expect(draw.directions.size).toBe(2);
    }
    expect(selected.size).toBe(count);
  });

  it('loads identity ordering and mixed 16/32 movement / 8 combat clip overrides', async () => {
    const identityOrder = shuffled(SIXTEEN), movementOrder = [...THIRTY_TWO].reverse(), combatOrder = shuffled(EIGHT);
    const fixtures = {
      'idle.png': sheet('idle', 16),
      'run.png': sheet('run', 32, { directionOrder: movementOrder }),
      'combat.png': sheet('combat', 8, { directionOrder: combatOrder }),
    };
    const body = manifestCharacter({ idle: manifestAnimation('idle.png', fixtures['idle.png']),
      run: manifestAnimation('run.png', fixtures['run.png']), light1: manifestAnimation('combat.png', fixtures['combat.png']) },
    { directionOrder: identityOrder });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ characters: { body } }) })));
    vi.stubGlobal('Image', class {
      width = 0; height = 0; src = '';
      async decode() {
        const name = new URL(this.src).pathname.split('/').at(-1)!;
        const s = fixtures[name as keyof typeof fixtures];
        if (!s) throw new Error(`Unexpected fixture image: ${name}`);
        this.width = s.w; this.height = s.h;
      }
    });
    const lib = new SpriteLibrary(() => texture('loaded'));
    await lib.load('http://fixture.test/sprites/manifest.json', ['body']);
    expect(lib.ready).toBe(true); expect(lib.errors).toEqual([]);
    expect(lib.get('body').order).toEqual(identityOrder);
    for (const [clip, count, order] of [['idle', 16, identityOrder], ['run', 32, movementOrder], ['light1', 8, combatOrder]] as const) {
      const s = lib.get('body').anims.get(clip)!;
      expect(s.directionOrder).toEqual(order);
      for (let index = 0; index < count; index++) {
        lib.begin(index / 60);
        lib.actor(count * 100 + index, 'body', clip, yawFor(index, count), 0, 0, 0, undefined, 0, 1, 0, { phase: .6 });
        expect(emit(lib)[0].slice(6, 10)).toEqual(uvAt(s, order.indexOf(orders(count)[index]), 1));
      }
    }
  });

  it.each([16, 32])('keeps %i-view camera hysteresis independent at an adjacent-sector boundary', count => {
    const s = sheet('body', count), lib = library([character('body', { idle: s })]);
    lib.begin(0); lib.actor(1, 'body', 'idle', 0, 0, 0, 0);
    const boundaryCamera = TAU / count / 2 + EPSILON;
    expect(emit(lib, 0, 'p1')[0].slice(6, 10)).toEqual(uvAt(s, count / 2, 0));
    expect(emit(lib, boundaryCamera, 'p2')[0].slice(6, 10)).toEqual(uvAt(s, count / 2 + 1, 0));
    expect(emit(lib, boundaryCamera, 'p1')[0].slice(6, 10)).toEqual(uvAt(s, count / 2, 0));
    expect(emit(lib, boundaryCamera, 'p2')[0].slice(6, 10)).toEqual(uvAt(s, count / 2 + 1, 0));
    expect(lib.draws[0].directions.size).toBe(2); expect(lib.draws[0].frame).toBe(0);
  });

  it.each([[8, 16], [16, 32]] as const)('does not reinterpret a cached %i-view index when switching to %i views', (oldCount, nextCount) => {
    const oldSheet = sheet('old', oldCount, { directionOrder: orders(oldCount) });
    const nextSheet = sheet('next', nextCount, { directionOrder: orders(nextCount) });
    const lib = library([character('body', { idle: oldSheet, run: nextSheet })]), previous = oldCount / 2;
    lib.begin(0); lib.actor(1, 'body', 'idle', 0, 0, 0, 0);
    expect(emit(lib)[0].slice(6, 10)).toEqual(uvAt(oldSheet, previous, 0));
    // Keep the actor's visual yaw fixed; change camera-relative facing so this
    // test isolates view-count caches from the separate natural-turn smoother.
    const nextCamera = -yawFor(previous + .5, nextCount) + EPSILON;
    expect(dirIndex(0, nextCamera, nextCount)).toBe(previous + 1);
    expect(dirIndexHyst(0, nextCamera, previous, undefined, nextCount)).toBe(previous);
    lib.begin(.1); lib.actor(1, 'body', 'run', 0, 0, 0, 0, undefined, 0, 1, 0, { phase: 0 });
    expect(emit(lib, nextCamera)[0].slice(6, 10)).toEqual(uvAt(nextSheet, previous + 1, 0));
    expect(lib.draws[0].directions.size).toBe(2);
    // Returning to the original count retains its own history, so edge jitter
    // still holds the original sector rather than restarting all caches.
    lib.begin(.2); lib.actor(1, 'body', 'idle', 0, 0, 0, 0);
    const oldCamera = -yawFor(previous + .5, oldCount) + EPSILON;
    expect(emit(lib, oldCamera)[0].slice(6, 10)).toEqual(uvAt(oldSheet, previous, 0));
  });
});

describe('mixed sixteen-view bodies and eight-view modular weapons', () => {
  function fixture() {
    const bodyOrder = shuffled(SIXTEEN), weaponOrder = [...EIGHT].reverse();
    const anchors: SpriteAnchor[][] = Array.from({ length: 16 }, (_, row) =>
      Array.from({ length: 3 }, (_, frame) => ({ x: .18 + row / 40 + frame / 1000,
        y: .25 + row / 100 + frame / 2000, rotation: .1 + row / 20 + frame / 100,
        behind: row % 2 === 0, scale: 1 + row / 100 })));
    const bodySheet = sheet('body', 16, { directionOrder: bodyOrder, anchors: { weapon: anchors },
      worldHeight: 4.2, pivot: [.28, .86] });
    const weaponSheet = sheet('weapon', 8, { directionOrder: weaponOrder, frames: 2, worldHeight: .9,
      frameRects: sheet('weapon-cells', 8).frameRects!.map(row => row.slice(0, 2)),
      grips: Array.from({ length: 8 }, (_, row) => Array.from({ length: 2 }, (_, frame) =>
        ({ x: .1 + row / 20 + frame / 200, y: .4 + row / 40 + frame / 100, rotation: .2 + row / 10 + frame / 50 }))) });
    const body = character('body', { idle: bodySheet }, { order: bodyOrder,
      equipmentLayers: [{ id: 'weapon', slot: 'weapon' }] });
    const weapon = character('weapon', { idle: weaponSheet }, { order: weaponOrder, jointLayer: true, worldHeight: 1.2 });
    return { lib: library([body], [weapon]), body, bodySheet, weaponSheet, bodyOrder, weaponOrder, anchors };
  }

  it('preserves all sixteen body rows, palm positions and metrics even when a weapon emits first', () => {
    const { lib, bodySheet, weaponSheet, bodyOrder, weaponOrder, anchors } = fixture();
    const selected = new Set<number>(), weaponSelected = new Set<number>();
    let behind = 0, ahead = 0;
    for (let index = 0; index < 16; index++) {
      lib.begin(index / 60);
      // Bias exact 8-view ties by epsilon, retaining the centered 16-view pose.
      lib.actor(index + 1, 'body', 'idle', yawFor(index, 16) - EPSILON, 7, 2, -3, undefined, 0, 1.25, 0, { phase: .6 });
      expect(lib.draws.map(draw => draw.frame)).toEqual([1, 1]);
      for (const camera of [0, Math.PI, 0]) {
        const view = camera === 0 ? 'p1' : 'p2', bodyIndex = (index + (camera === 0 ? 0 : 8)) % 16;
        const weaponIndex = (Math.floor((index + 1) / 2) + (camera === 0 ? 0 : 4)) % 8;
        const row = bodyOrder.indexOf(SIXTEEN[bodyIndex]), weaponRow = weaponOrder.indexOf(EIGHT[weaponIndex]);
        const anchor = anchors[row][1], grip = weaponSheet.grips![weaponRow][1], calls = emit(lib, camera, view);
        expect(calls).toHaveLength(2);
        expect(calls.map(call => call[0])).toEqual(anchor.behind ? [weaponSheet.tex, bodySheet.tex] : [bodySheet.tex, weaponSheet.tex]);
        anchor.behind ? behind++ : ahead++;
        const bodyCall = calls.find(call => call[0] === bodySheet.tex)!;
        const weaponCall = calls.find(call => call[0] === weaponSheet.tex)!;
        expect(bodyCall.slice(6, 10), `body direction ${bodyIndex}, ${view}`).toEqual(uvAt(bodySheet, row, 1));
        expect(weaponCall.slice(6, 10), `weapon direction ${weaponIndex}, ${view}`).toEqual(uvAt(weaponSheet, weaponRow, 1));
        const rect = bodySheet.frameRects![row][1], height = 4.2 * 1.25;
        const side = (anchor.x - .28) * height * rect[2] / rect[3], depth = anchor.behind ? .025 : -.025;
        expect(weaponCall[1]).toBeCloseTo(7 - Math.cos(camera) * side + Math.sin(camera) * depth);
        expect(weaponCall[2]).toBeCloseTo(2 + (.86 - anchor.y) * height);
        expect(weaponCall[3]).toBeCloseTo(-3 + Math.sin(camera) * side + Math.cos(camera) * depth);
        expect(weaponCall[5]).toBeCloseTo(.9 * 1.25 * anchor.scale!);
        expect(weaponCall[17]).toBeCloseTo(grip.x); expect(weaponCall[15]).toBeCloseTo(grip.y);
        expect(weaponCall[18]).toBeCloseTo(anchor.rotation! - grip.rotation!);
        expect(lib.draws.map(draw => draw.frame)).toEqual([1, 1]);
        if (camera === 0) { selected.add(bodyCall[7]); weaponSelected.add(weaponCall[7]); }
      }
      expect(lib.draws[0].directions.size).toBe(4);
    }
    expect(selected.size).toBe(16); expect(weaponSelected.size).toBe(8);
    expect(behind).toBeGreaterThan(0); expect(ahead).toBeGreaterThan(0);
  });

  it('maps fallback slots in identity order while body UVs use a clip override', () => {
    const { lib, body, bodySheet, weaponSheet, bodyOrder } = fixture();
    body.order = SIXTEEN; bodySheet.anchors = undefined;
    body.equipmentSlots = { weapon: SIXTEEN.map((_, index) => ({ x: .2 + index / 30, y: .3 + index / 50 })) };
    lib.begin(0); lib.actor(1, 'body', 'idle', yawFor(5, 16) - EPSILON, 0, 0, 0, undefined, 0, 1, 0, { phase: .6 });
    const calls = emit(lib), row = bodyOrder.indexOf(SIXTEEN[5]), rect = bodySheet.frameRects![row][1];
    expect(calls[0].slice(6, 10)).toEqual(uvAt(bodySheet, row, 1));
    const weaponCall = calls.find(call => call[0] === weaponSheet.tex)!;
    expect(weaponCall[1]).toBeCloseTo(-(.2 + 5 / 30 - .28) * 4.2 * rect[2] / rect[3]);
    expect(weaponCall[2]).toBeCloseTo((.86 - (.3 + 5 / 50)) * 4.2);
  });

  it('hides an explicitly occluded sixteen-view palm only in that camera', () => {
    const { lib, bodySheet, weaponSheet, bodyOrder } = fixture();
    bodySheet.anchors!.weapon[bodyOrder.indexOf('SSW')][1] = null;
    lib.begin(0); lib.actor(1, 'body', 'idle', yawFor(1, 16) - EPSILON, 0, 0, 0, undefined, 0, 1, 0, { phase: .6 });
    expect(emit(lib, 0, 'p1').map(call => call[0])).toEqual([bodySheet.tex]);
    expect(emit(lib, Math.PI, 'p2').map(call => call[0])).toContain(weaponSheet.tex);
    expect(emit(lib, 0, 'p1').map(call => call[0])).toEqual([bodySheet.tex]);
    expect(lib.draws.map(draw => draw.frame)).toEqual([1, 1]);
  });
});

describe('legacy five-row mirrored and single-direction coexistence', () => {
  it('validates legacy layouts alongside genuine sixteen/thirty-two-row layouts', () => {
    for (const rows of [1, 5, 8, 16, 32]) {
      const s = sheet('legacy', rows), a = manifestAnimation('fixture.png', s);
      const c = manifestCharacter({ idle: a }, { mirror: rows === 5, directionOrder: rows === 5 ? FIVE : undefined });
      expect(() => validateSheet('body/idle', a, c, s.w, s.h)).not.toThrow();
    }
  });

  it('renders legacy flips and all authored rows together without cross-actor cache contamination', () => {
    const five = sheet('five', 5), one = sheet('one', 1, { mirrorFacing: true });
    const sixteen = sheet('sixteen', 16), thirtyTwo = sheet('thirty-two', 32);
    const lib = library([character('five', { idle: five }), character('one', { idle: one }),
      character('sixteen', { idle: sixteen }), character('thirty-two', { idle: thirtyTwo })]);
    const legacyRows = [0, 1, 2, 3, 4, 3, 2, 1];
    for (let index = 0; index < 8; index++) {
      lib.begin(index / 60);
      for (const [entity, id] of [[1, 'five'], [2, 'one'], [3, 'sixteen'], [4, 'thirty-two']] as const)
        lib.actor(index * 4 + entity, id, 'idle', yawFor(index, 8), 0, 0, 0, undefined, 0, 1, 0, { phase: .6 });
      const calls = emit(lib);
      expect(calls).toHaveLength(4);
      expect(calls[0].slice(6, 10)).toEqual(uvAt(five, legacyRows[index], 1, index >= 5));
      expect(calls[1].slice(6, 10)).toEqual(uvAt(one, 0, 1, index >= 5));
      expect(calls[2].slice(6, 10)).toEqual(uvAt(sixteen, index * 2, 1));
      expect(calls[3].slice(6, 10)).toEqual(uvAt(thirtyTwo, index * 4, 1));
      expect(lib.draws.map(draw => draw.directions.size)).toEqual([1, 1, 1, 1]);
    }
  });
});
