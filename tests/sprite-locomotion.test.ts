import { describe, expect, it } from 'vitest';
import { DIRS, gaitDirection } from '../src/engine/render/direction';
import { SpriteLibrary, type AnimSheet, type CharSprites, type SpritePoseOptions, type SpriteSink } from '../src/engine/render/sprites';
import { hasGroundDisplacement } from '../src/game/render/model-motion';

function fixture(overrides: Partial<CharSprites> = {}) {
  const sheet = (frames = 8, extra: Partial<AnimSheet> = {}): AnimSheet => ({
    tex: {} as WebGLTexture, frames, fps: 12, loop: true, rows: 8, fw: 16, fh: 24,
    w: frames * 16, h: 192, ...extra,
  });
  const character: CharSprites = {
    id: 'hero', pivot: [.5, .9], worldHeight: 2, strideLength: 4, aspect: 2 / 3,
    mirror: false, order: DIRS, unarmed: true, procedural: false, aliases: {},
    anims: new Map([
      ['idle', sheet(6)], ['ready', sheet(6)], ['idle_unarmed', sheet(6)],
      ['run', sheet()], ['walk', sheet(6)], ['run_unarmed', sheet(12)], ['run_equipped', sheet(12)],
      ['light1', sheet(8, { loop: false, hitFrame: 3 })],
      ['heavy', sheet(10, { loop: false, hitFrame: 5 })],
    ]), ...overrides,
  };
  const lib = new SpriteLibrary(() => ({} as WebGLTexture));
  lib.chars.set('hero', character);
  lib.attachments.set('weapon_sword', { ...character, id: 'weapon_sword', fullFrame: true,
    anims: new Map([['idle', character.anims.get('idle')!], ['run', character.anims.get('run_equipped')!]]) });
  lib.ready = true;
  const actor = (z: number, options: SpritePoseOptions = {}, anim = 'run', x = 0, y = 0, yaw = 0, entity = 1, scale = 1) => {
    lib.actor(entity, 'hero', anim, yaw, x, y, z, undefined, 0, scale, 0, options);
    return lib.draws.at(-1)!;
  };
  const draw = (time: number, z: number, options: SpritePoseOptions = {}, anim = 'run', x = 0, y = 0, yaw = 0, scale = 1) => {
    lib.begin(time); return actor(z, options, anim, x, y, yaw, 1, scale);
  };
  return { lib, character, actor, draw };
}

describe('distance-driven sprite gait', () => {
  it('takes identical steps over identical distances regardless of slow walking speed or haste', () => {
    const slow = fixture(), fast = fixture();
    slow.draw(0, 0); fast.draw(0, 0);
    for (let i = 1; i <= 50; i++) slow.draw(i * .1, i * .02, { speed: .1 });
    for (let i = 1; i <= 2; i++) fast.draw(i * .1, i * .5, { speed: 3 });
    expect(slow.lib.draws[0].frame).toBe(2);
    expect(fast.lib.draws[0].frame).toBe(2);
  });

  it('plants once at a wall and never walks in place', () => {
    const { draw } = fixture();
    draw(0, 0); expect(draw(.1, 1.4).frame).toBe(2);
    expect(draw(.2, 1.4).frame).toBe(4);
    for (let i = 3; i < 30; i++) expect(draw(i * .1, 1.4, { speed: 2 }).frame).toBe(4);
  });

  it('resumes from the last planted foot after idle, instead of restarting every step', () => {
    const { draw } = fixture();
    draw(0, 0); draw(.1, 1.4);
    draw(.2, 1.4, {}, 'idle'); draw(.3, 1.4, {}, 'idle');
    expect(draw(.4, 1.9).frame).toBe(5);
    draw(.5, 1.9, {}, 'ready');
    expect(draw(.6, 2.4).frame).toBe(5);
  });

  it('uses clip stride overrides and rescales stride with the actor', () => {
    const normal = fixture(), big = fixture(), short = fixture();
    short.character.anims.get('run')!.strideLength = 2;
    normal.draw(0, 0); big.draw(0, 0, {}, 'run', 0, 0, 0, 2); short.draw(0, 0);
    expect(normal.draw(.1, .5).frame).toBe(1);
    expect(big.draw(.1, .5, {}, 'run', 0, 0, 0, 2).frame).toBe(0);
    expect(short.draw(.1, .5).frame).toBe(2);
  });

  it('uses six-frame walks and authored contact phases from the first pose', () => {
    const { character, draw } = fixture();
    Object.assign(character.anims.get('walk')!, { strideLength: 3, footContacts: [.5, 0] });
    expect(draw(0, 0, {}, 'walk').frame).toBe(3);
    expect(draw(.1, .5, {}, 'walk').frame).toBe(4);
    expect(draw(.2, .5, {}, 'walk').frame).toBe(3);
  });

  it('supports quadruped and single-contact gait cycles', () => {
    const quad = fixture({ footContacts: [0, .25, .5, .75] }), bird = fixture({ footContacts: [0] });
    quad.draw(0, 0); bird.draw(0, 0);
    quad.draw(.1, .8); bird.draw(.1, .8);
    expect(quad.draw(.2, .8).frame).toBe(2);
    expect(bird.draw(.2, .8).frame).toBe(0);
  });

  it('counts diagonal and stair travel as distance along the supporting surface', () => {
    const flat = fixture(), diagonal = fixture(), stairs = fixture();
    flat.draw(0, 0); diagonal.draw(0, 0); stairs.draw(0, 0, { groundY: 0 });
    const a = flat.draw(.1, Math.SQRT1_2);
    const b = diagonal.draw(.1, .5, {}, 'run', .5);
    const c = stairs.draw(.1, .5, { groundY: .5 }, 'run', 0, .5);
    expect(a.frame).toBe(1); expect(b.frame).toBe(a.frame); expect(c.frame).toBe(a.frame);
  });

  it('excludes airborne bobbing and vertical-only motion from footsteps', () => {
    const { draw } = fixture();
    draw(0, 0, { groundY: 0 });
    expect(draw(.1, 0, { groundY: 0 }, 'run', 0, 2).frame).toBe(0);
    expect(draw(.2, .5, { groundY: 0 }, 'run', 0, 3).frame).toBe(1);
  });

  it('ignores teleports and does not catch up distance while temporarily absent', () => {
    const { lib, actor, draw } = fixture();
    draw(0, 0); draw(.1, .5);
    expect(draw(.2, 100).frame).toBe(1);
    expect(draw(.3, 100.5).frame).toBe(2);
    lib.begin(.4); lib.begin(.5); actor(101);
    expect(lib.draws[0].frame).toBe(2);
    expect(draw(.6, 101.5).frame).toBe(3);
    lib.forget(1); expect(draw(.7, 300).frame).toBe(0);
  });

  it('rebases frozen and paused positions so resuming never catches up footsteps', () => {
    const { lib, actor, draw } = fixture();
    draw(0, 0); draw(.1, .5);
    expect(draw(.2, 1, { freeze: true }).frame).toBe(1);
    expect(draw(.3, 1.5).frame).toBe(2);
    lib.begin(.3); actor(2); expect(lib.draws[0].frame).toBe(2);
    expect(draw(.4, 2.5).frame).toBe(3);
    lib.begin(.5, 0); actor(3); expect(lib.draws[0].frame).toBe(3);
    expect(draw(.6, 3.5).frame).toBe(4);
  });

  it('samples interpolated movement between sim ticks without advancing combat time', () => {
    const { lib, actor } = fixture();
    lib.begin(0, .05); actor(0); actor(0, {}, 'idle', 0, 0, 0, 2);
    lib.begin(0, .05); actor(.5); actor(0, {}, 'idle', 0, 0, 0, 2);
    expect(lib.draws.map(d => d.frame)).toEqual([1, 0]);
    actor(.5); expect(lib.draws[2].frame).toBe(1);
  });
});

describe('facing, equipment, and per-camera phase continuity', () => {
  it('reverses playback for backward travel while preserving logical aim yaw', () => {
    const { draw } = fixture();
    draw(0, 0); expect(draw(.1, .5).frame).toBe(1);
    const back = draw(.2, 0);
    expect(back.frame).toBe(0); expect(back.yaw).toBe(0);
    expect(draw(.3, -.5).frame).toBe(7);
  });

  it('keeps playback direction stable while passing through side-on travel', () => {
    expect(gaitDirection(0, 0, -1)).toBe(-1);
    expect(gaitDirection(0, 1, .05, -1)).toBe(-1);
    expect(gaitDirection(0, 1, -.05, 1)).toBe(1);
    expect(gaitDirection(0, 0, 1, -1)).toBe(1);
    expect(gaitDirection(Math.PI / 2, -1, 0)).toBe(-1);
  });

  it('shares one phase across all eight actual rows and independent co-op cameras', () => {
    const { lib, draw } = fixture(); draw(0, 0); draw(.1, .5);
    const calls: number[][] = [];
    const sink = { sprite: (...args: number[]) => calls.push(args) } as unknown as SpriteSink;
    for (let camera = 0; camera < 8; camera++) lib.emit(sink, camera * Math.PI / 4, [0, 2, -10], `p${camera}`);
    expect(calls).toHaveLength(8);
    expect(new Set(calls.map(call => call[7])).size).toBe(8);
    expect(calls.every(call => call[6] === 1 / 8 && call[8] === 2 / 8)).toBe(true);
    expect(lib.draws[0].frame).toBe(1);
    lib.emit(sink, 0, [0, 2, -10], 'p0'); expect(lib.draws[0].frame).toBe(1);
  });

  it('does not invent extra view rows for a one-view sheet', () => {
    const { lib, character, draw } = fixture();
    character.anims.get('run')!.rows = 1;
    draw(0, 0); draw(.1, .5);
    const calls: number[][] = [];
    const sink = { sprite: (...args: number[]) => calls.push(args) } as unknown as SpriteSink;
    for (let camera = 0; camera < 8; camera++) lib.emit(sink, camera * Math.PI / 4, [0, 2, -10], `p${camera}`);
    expect(calls).toHaveLength(8);
    expect(new Set(calls.map(call => call.slice(6, 10).join())).size).toBe(1);
  });

  it('maps the retained phase onto new frame counts and aligned equipment without restarting', () => {
    const { lib, character, draw } = fixture();
    character.anims.get('run')!.strideLength = 4;
    character.anims.get('run_equipped')!.worldHeight = 3.6;
    lib.attachments.get('weapon_sword')!.anims.get('run')!.worldHeight = 3.6;
    draw(0, 0); expect(draw(.1, .5).frame).toBe(1);
    draw(.2, 1, { attachment: 'weapon_sword', token: 'equipment' });
    expect(lib.draws.map(d => [d.anim, d.frame])).toEqual([['run_equipped', 3], ['run', 3]]);
    expect(draw(.3, 1.5, { unarmed: true, token: 'peaceful' }).frame).toBe(4);
    expect(draw(.4, 2).frame).toBe(4);
  });

  it('preserves physical size and gait rate when viewport height compensates for equipment padding', () => {
    const padded = fixture(), reference = fixture();
    padded.character.anims.get('run_equipped')!.worldHeight = 3.6;
    const scale = 1.2, peaceful = { unarmed: true, height: 3 };
    // The body occupies the same world height at scale 1 in both source
    // clips. Compensate the taller viewport to preserve its physical size.
    const equipped = { attachment: 'weapon_sword', height: peaceful.height * 3.6 / 2 };
    padded.draw(0, 0, peaceful, 'run', 0, 0, 0, scale);
    reference.draw(0, 0, peaceful, 'run', 0, 0, 0, scale);
    for (let i = 1; i <= 3; i++) {
      padded.draw(i * .1, i * .9, i === 2 ? equipped : peaceful, 'run', 0, 0, 0, scale);
      reference.draw(i * .1, i * .9, peaceful, 'run', 0, 0, 0, scale);
      const body = padded.lib.draws[0], control = reference.lib.draws[0];
      expect(body.scale).toBeCloseTo(control.scale);
      expect(body.frame).toBe(control.frame);
      expect(body.frame).toBe([1, 3, 4][i - 1]);
      if (i === 2) expect(padded.lib.draws[1].frame).toBe(body.frame);
    }
  });

  it('scales gait with the visible body when a fixed height override shrinks a padded clip', () => {
    const { lib, character, draw } = fixture();
    character.anims.get('run_equipped')!.worldHeight = 4;
    const peaceful = { unarmed: true, height: 4 }, equipped = { attachment: 'weapon_sword', height: 4 };
    draw(0, 0, peaceful);
    draw(.1, 1, peaceful);
    expect(lib.draws[0].scale).toBe(2); expect(lib.draws[0].frame).toBe(1);
    // Equal viewport height with twice the padding halves the body size.
    // A stride must shrink by the same factor to keep the feet grounded.
    draw(.2, 2, equipped);
    expect(lib.draws[0].scale).toBe(1); expect(lib.draws.map(d => d.frame)).toEqual([4, 4]);
    draw(.3, 3, peaceful);
    expect(lib.draws[0].scale).toBe(2); expect(lib.draws[0].frame).toBe(6);
  });

  it.each([
    { columns: 8, heightScale: undefined }, { columns: 10, heightScale: undefined },
    { columns: 8, heightScale: 1.5 }, { columns: 10, heightScale: 1.5 },
  ])('retains six/four-frame gait phase with a $columns-column atlas and height scale $heightScale', ({ columns, heightScale }) => {
    const { lib, character, draw } = fixture();
    const strideLength = 2.8, peacefulHeight = 2.75, equippedHeight = 3.6;
    character.strideLength = strideLength;
    for (const name of ['run', 'run_unarmed']) Object.assign(character.anims.get(name)!, {
      frames: 6, w: columns * 16, sourceColumn: 2, worldHeight: peacefulHeight,
      strideLength, footContacts: [0, .5],
    });
    Object.assign(character.anims.get('run_equipped')!, {
      frames: 4, w: 4 * 16, worldHeight: equippedHeight, strideLength, footContacts: [0, .5],
    });
    const peaceful: SpritePoseOptions = { unarmed: true, height: heightScale === undefined ? undefined : peacefulHeight * heightScale };
    const equipped: SpritePoseOptions = { attachment: 'weapon_sword', height: heightScale === undefined ? undefined : equippedHeight * heightScale };
    draw(0, 0, peaceful);
    // Advance exactly one quarter-cycle per sample through both contact
    // phases and wraparound. Switching assets must not reset that fraction.
    for (let i = 1; i <= 5; i++) {
      const armed = i % 2 === 0;
      draw(i * .1, i * strideLength * (heightScale ?? 1) / 4, armed ? equipped : peaceful);
      const body = lib.draws[0], frame = [1, 2, 4, 0, 1][i - 1];
      expect(body.frame).toBe(frame);
      expect(body.scale).toBeCloseTo(heightScale ?? 1);
      expect(lib.draws).toHaveLength(armed ? 2 : 1);
      if (armed) expect(lib.draws[1].frame).toBe(frame);
      const calls: number[][] = [];
      lib.emit({ sprite: (...args: number[]) => calls.push(args) } as unknown as SpriteSink, 0, [0, 2, -10]);
      const start = armed ? 0 : 2, width = armed ? 4 : columns;
      expect(calls[0].slice(6, 10)).toEqual([(start + frame) / width, .5, (start + frame + 1) / width, .625]);
    }
  });

  it('keeps each co-op actor and a recolored identity independent without resetting gait', () => {
    const { lib, character, actor } = fixture();
    lib.chars.set('hero@ash', { ...character, id: 'hero@ash' });
    lib.begin(0); actor(0); actor(0, {}, 'run', 0, 0, 0, 2);
    lib.begin(.1); actor(.5); actor(1, {}, 'run', 0, 0, 0, 2);
    expect(lib.draws.map(d => d.frame)).toEqual([1, 2]);
    lib.begin(.2); actor(1, { skin: 'ash', recolor: () => {} }); actor(1.5, {}, 'run', 0, 0, 0, 2);
    expect(lib.draws.map(d => [d.id, d.frame])).toEqual([['hero@ash', 2], ['hero', 3]]);
  });

  it('leaves explicit combat/contact phases and the Christian charge hold authoritative', () => {
    const { draw } = fixture();
    draw(0, 0);
    expect(draw(.1, 2, { phase: .38 }, 'light1').frame).toBe(3);
    expect(draw(.2, 3, { phase: .9, freeze: true }, 'light1').frame).toBe(3);
    expect(draw(.3, 4, {}, 'charge').frame).toBe(0);
    for (let i = 4; i <= 20; i++) expect(draw(i * .1, i, {}, 'charge').frame).toBeLessThan(5);
    expect(draw(2.1, 25, { phase: .38 }, 'heavy').frame).toBe(5);
    expect(draw(2.2, 26, { phase: .5 }, 'run').frame).toBe(4);
  });
});

describe('collision-resolved locomotion selection', () => {
  it('recognizes slow walks and wall slides but excludes intent and vertical-only movement', () => {
    expect(hasGroundDisplacement({ x: 1, z: 1, px: 1, pz: 1 })).toBe(false);
    expect(hasGroundDisplacement({ x: 1.001, z: 1, px: 1, pz: 1 })).toBe(true);
    expect(hasGroundDisplacement({ x: 1, z: 1.001, px: 1, pz: 1 })).toBe(true);
    expect(hasGroundDisplacement({ x: 1 + 1e-8, z: 1, px: 1, pz: 1 })).toBe(false);
  });
});
