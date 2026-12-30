import { describe, expect, it } from 'vitest';
import {
  createSpriteMotion, stepSpriteMotion,
  type SpriteMotionInput, type SpriteMotionPose, type SpriteMotionState,
} from '../src/engine/render/sprite-motion';
import { DIRS, dirIndexHyst, gaitDirection } from '../src/engine/render/direction';
import { SpriteLibrary, type AnimSheet, type CharSprites, type SpriteSink } from '../src/engine/render/sprites';
import { strikePhase } from '../src/game/render/model-motion';

const sample = (extra: Partial<SpriteMotionInput> = {}): SpriteMotionInput => ({
  yaw: 0, dt: 1 / 60, velocityX: 0, velocityZ: 0, referenceSpeed: 4, ...extra,
});
const neutral = { leanX: 0, leanZ: 0, scaleY: 1 };
const degrees = (angle: number) => angle * 180 / Math.PI;

function advance(state: SpriteMotionState, duration: number, frames: number, input: Partial<SpriteMotionInput> = {}) {
  for (let i = 0; i < frames; i++) state = stepSpriteMotion(state, sample({ ...input, dt: duration / frames }));
  return state;
}

function expectSameMotion(a: SpriteMotionState, b: SpriteMotionState) {
  for (const field of ['visualYaw', 'fastX', 'fastZ', 'slowX', 'slowZ', 'breathAmount'] as const) {
    expect(a[field], field).toBeCloseTo(b[field], 11);
  }
  // Phase is cyclic: 0 and 2PI represent the same point in the breathing cycle.
  expect(Math.sin(a.breathPhase)).toBeCloseTo(Math.sin(b.breathPhase), 11);
  expect(Math.cos(a.breathPhase)).toBeCloseTo(Math.cos(b.breathPhase), 11);
  for (const field of ['leanX', 'leanZ', 'scaleY'] as const) expect(a.pose[field], field).toBeCloseTo(b.pose[field], 11);
}

describe('continuous visual facing', () => {
  it('starts and recycles with immediate logical facing and a planted neutral pose', () => {
    const initialized = stepSpriteMotion(undefined, sample({ yaw: 5 * Math.PI / 2, dt: 20, freeze: true, velocityZ: 4 }));
    expect(initialized.visualYaw).toBeCloseTo(Math.PI / 2);
    expect(initialized.pose).toEqual(neutral);
    expect(initialized.breathPhase).toBe(0);
    expect(initialized.fastZ).toBe(0);
    expect(createSpriteMotion(-Math.PI / 2).visualYaw).toBeCloseTo(-Math.PI / 2);
  });

  it('turns monotonically without overshooting for tiny and large time steps', () => {
    for (const dt of [1e-8, 1 / 144, 1 / 30, .5, 10]) {
      const next = stepSpriteMotion(createSpriteMotion(0), sample({ yaw: Math.PI / 2, dt }));
      expect(next.visualYaw).toBeGreaterThanOrEqual(0);
      expect(next.visualYaw).toBeLessThanOrEqual(Math.PI / 2);
      expect(next.visualYaw).toBeCloseTo(Math.PI / 2 * (1 - Math.exp(-14 * dt)), 11);
    }
    let state = createSpriteMotion(0);
    for (let i = 0; i < 40; i++) {
      const next = stepSpriteMotion(state, sample({ yaw: Math.PI / 2 }));
      expect(next.visualYaw).toBeGreaterThanOrEqual(state.visualYaw);
      state = next;
    }
  });

  it('crosses either PI seam by the short arc and normalizes multiple full turns', () => {
    for (const sign of [-1, 1]) {
      const state = createSpriteMotion(sign * 179 * Math.PI / 180);
      const next = stepSpriteMotion(state, sample({ yaw: -sign * 179 * Math.PI / 180 }));
      expect(Math.abs(degrees(next.visualYaw))).toBeGreaterThan(179);
      expect(Math.abs(Math.sin(next.visualYaw) - Math.sin(state.visualYaw))).toBeLessThan(.02);
      const equivalent = stepSpriteMotion(state, sample({ yaw: -sign * 179 * Math.PI / 180 + 200 * Math.PI }));
      expectSameMotion(next, equivalent);
    }
    const tie = stepSpriteMotion(createSpriteMotion(0), sample({ yaw: Math.PI }));
    expect(tie.visualYaw).toBeLessThan(0);
    expect(tie.visualYaw).toBe(stepSpriteMotion(createSpriteMotion(0), sample({ yaw: -Math.PI })).visualYaw);
  });

  it('is independent of frame partitions for facing, idle breathing and movement filters', () => {
    for (const input of [{ yaw: 2.5 }, { yaw: -2.5, velocityX: 3, velocityZ: -2 }]) {
      const single = advance(createSpriteMotion(-3), 1.75, 1, input);
      for (const frames of [30, 60, 144, 300]) expectSameMotion(single, advance(createSpriteMotion(-3), 1.75, frames, input));
      let irregular = createSpriteMotion(-3);
      for (const dt of [.003, .2, .017, .63, .4, .5]) irregular = stepSpriteMotion(irregular, sample({ ...input, dt }));
      expectSameMotion(single, irregular);
    }
  });

  it('snapFacing and combat immediately align with aim without changing the input', () => {
    const state = advance(createSpriteMotion(0), .5, 30, { velocityZ: 4 });
    for (const extra of [{ snapFacing: true }, { mode: 'combat' as const }]) {
      const input = Object.freeze(sample({ yaw: 7 * Math.PI / 2, dt: 1e-6, ...extra }));
      const next = stepSpriteMotion(state, input);
      expect(next.visualYaw).toBeCloseTo(-Math.PI / 2);
      expect(input.yaw).toBe(7 * Math.PI / 2);
      if (extra.mode === 'combat') expect(next.pose).toEqual(neutral);
    }
  });
});

describe('pause, hitstop and discontinuities', () => {
  it('holds every field, including pending facing/mode changes, while frozen or paused', () => {
    const moving = advance(createSpriteMotion(0), .25, 15, { yaw: .7, velocityX: 2 });
    const breathing = advance(createSpriteMotion(0), 1, 60);
    for (const active of [moving, breathing]) {
      Object.freeze(active.pose); Object.freeze(active);
      for (const extra of [{ freeze: true, dt: 40 }, { dt: 0 }, { dt: -1 }]) {
        expect(stepSpriteMotion(active, sample({ yaw: -2, velocityZ: -4, mode: 'combat', snapFacing: true, ...extra }))).toBe(active);
      }
    }
  });

  it('resumes with only active elapsed time and never accumulates frozen movement or breathing', () => {
    const state = advance(createSpriteMotion(0), .2, 12, { velocityZ: 4 });
    let frozen = state;
    for (let i = 0; i < 100; i++) frozen = stepSpriteMotion(frozen, sample({ yaw: 2, dt: 1, velocityX: -400, freeze: true }));
    const resumed = stepSpriteMotion(frozen, sample({ yaw: .5, velocityX: 1 }));
    expectSameMotion(resumed, stepSpriteMotion(state, sample({ yaw: .5, velocityX: 1 })));
    expect(resumed.visualYaw).toBeLessThan(.5);
  });

  it('teleports snap and clear momentum/breathing even during pause or hitstop', () => {
    const moving = advance(createSpriteMotion(0), 1, 60, { velocityZ: 4 });
    const breathing = advance(createSpriteMotion(0), 1, 60);
    for (const previous of [moving, breathing]) {
      const next = stepSpriteMotion(previous, sample({ yaw: -2, velocityX: 400, dt: 0, teleport: true, freeze: true }));
      expect(next).toEqual(createSpriteMotion(-2));
      expect(stepSpriteMotion(next, sample({ yaw: -2 })).pose.leanX).toBe(0);
      expect(stepSpriteMotion(next, sample({ yaw: -2 })).pose.leanZ).toBe(0);
    }
  });

  it('does not mutate previous state and returns deterministic independent results', () => {
    const previous = advance(createSpriteMotion(.2), .25, 15);
    Object.freeze(previous.pose); Object.freeze(previous);
    const input = Object.freeze(sample({ yaw: 2, velocityX: 3, velocityZ: 1 }));
    const next = stepSpriteMotion(previous, input);
    expect(next).not.toBe(previous);
    expect(next.pose).not.toBe(previous.pose);
    expect(next).toEqual(stepSpriteMotion(previous, input));
    expect(createSpriteMotion(.2)).toEqual(createSpriteMotion(.2));
  });
});

describe('species-neutral planted-root pose', () => {
  it('leans on start, settles into gentle travel, briefly brakes on stop, then plants', () => {
    const start = stepSpriteMotion(createSpriteMotion(0), sample({ velocityZ: 4, dt: .1 }));
    const moving = advance(start, 2, 120, { velocityZ: 4 });
    expect(degrees(start.pose.leanZ)).toBeGreaterThan(1.5);
    expect(degrees(moving.pose.leanZ)).toBeCloseTo(1.35, 3);
    expect(start.pose.leanZ).toBeGreaterThan(moving.pose.leanZ);
    const stop = stepSpriteMotion(moving, sample({ dt: .1 }));
    expect(stop.pose.leanZ).toBeLessThan(0);
    const planted = advance(stop, 3, 180);
    expect(planted.pose.leanZ).toBeCloseTo(0, 7);
    expect(planted.pose.leanX).toBe(0);
  });

  it('has identical start/stop transients at 30, 60 and 144 fps', () => {
    const run = (fps: number) => {
      let state = createSpriteMotion(0);
      state = advance(state, .5, fps / 2, { yaw: 1, velocityX: 2, velocityZ: 3 });
      const start = state;
      state = advance(state, .5, fps / 2);
      return { start, stopped: state };
    };
    const reference = run(60);
    for (const fps of [30, 144]) {
      const result = run(fps);
      expectSameMotion(result.start, reference.start);
      expectSameMotion(result.stopped, reference.stopped);
    }
  });

  it('supports strafing/backward motion without turning visual facing toward velocity', () => {
    const strafe = advance(createSpriteMotion(0), 1, 60, { velocityX: 4 });
    expect(strafe.visualYaw).toBe(0);
    expect(strafe.pose.leanX).toBeGreaterThan(0);
    expect(strafe.pose.leanZ).toBe(0);
    const backward = advance(createSpriteMotion(0), 1, 60, { velocityZ: -4 });
    expect(backward.visualYaw).toBe(0);
    expect(backward.pose.leanZ).toBeLessThan(0);
    const facing = stepSpriteMotion(createSpriteMotion(Math.PI), sample({ yaw: 0, velocityZ: -4 }));
    expect(gaitDirection(0, 0, -1)).toBe(-1);
    expect(gaitDirection(facing.visualYaw, 0, -1)).toBe(1); // Why gait must retain logical yaw.
  });

  it('uses resolved velocity so a blocked actor settles, even when its yaw keeps changing', () => {
    let state = advance(createSpriteMotion(0), .5, 30, { velocityX: 4 });
    for (let i = 0; i < 300; i++) state = stepSpriteMotion(state, sample({ yaw: i * .05 }));
    expect(Math.hypot(state.pose.leanX, state.pose.leanZ)).toBeLessThan(1e-10);
    expect(state.breathAmount).toBeCloseTo(.002, 10);
  });

  it('normalizes different species speeds and caps total diagonal/reversal tilt at 3 degrees', () => {
    const baseline = advance(createSpriteMotion(0), .25, 15, { velocityX: 2, velocityZ: 3 });
    for (const scale of [.05, 2, 50]) {
      expectSameMotion(baseline, advance(createSpriteMotion(0), .25, 15, {
        velocityX: 2 * scale, velocityZ: 3 * scale, referenceSpeed: 4 * scale,
      }));
    }
    let state = createSpriteMotion(0);
    for (let i = 0; i < 2000; i++) {
      const angle = Math.floor(i / 8) * 2.9;
      state = stepSpriteMotion(state, sample({ velocityX: 1e6 * Math.sin(angle), velocityZ: 1e6 * Math.cos(angle) }));
      expect(degrees(Math.hypot(state.pose.leanX, state.pose.leanZ))).toBeLessThanOrEqual(3 + 1e-12);
      expect(state.pose.scaleY).toBeGreaterThanOrEqual(.998);
      expect(state.pose.scaleY).toBeLessThanOrEqual(1.002);
    }
  });

  it('breathes subtly on a four-second cycle and gives talk only a smaller breath', () => {
    const idle = advance(createSpriteMotion(0), 1, 60);
    expect(idle.pose.scaleY).toBeGreaterThan(1.0019);
    const exhale = advance(idle, 2, 120);
    expect(exhale.pose.scaleY).toBeLessThan(.9981);
    expect(advance(exhale, 1, 60).pose.scaleY).toBeCloseTo(1, 12);
    const moving = advance(idle, 2, 120, { velocityZ: 4 });
    expect(moving.pose.scaleY).toBeCloseTo(1, 7);
    const talking = advance(createSpriteMotion(0), 1, 60, { mode: 'talk', velocityX: 4 });
    expect(talking.pose.leanX).toBe(0);
    expect(talking.pose.leanZ).toBe(0);
    expect(talking.pose.scaleY).toBeGreaterThan(1.0007);
    expect(talking.pose.scaleY).toBeLessThanOrEqual(1.00075);
    const entry = stepSpriteMotion(idle, sample({ mode: 'talk', dt: 1e-8 }));
    expect(entry.breathAmount).toBeLessThanOrEqual(.00075);
    expect(entry.pose.scaleY).toBeLessThanOrEqual(1.00075);
  });

  it('immediately suppresses offsets for combat and authored swim/roll/death/story poses', () => {
    const moving = advance(createSpriteMotion(0), .5, 30, { velocityZ: 4 });
    for (const mode of ['combat', 'authored', 'talk'] as const) {
      const suppressed = stepSpriteMotion(moving, sample({ mode, velocityX: 4 }));
      expect(suppressed.pose.leanX).toBe(0);
      expect(suppressed.pose.leanZ).toBe(0);
      if (mode !== 'talk') expect(suppressed.pose).toEqual(neutral);
      expect(suppressed.fastZ).toBe(0);
      expect(suppressed.slowZ).toBe(0);
      expect(stepSpriteMotion(suppressed, sample()).pose.leanZ).toBe(0);
    }
    const authored = stepSpriteMotion(moving, sample({ mode: 'authored', yaw: -2, snapFacing: true }));
    expect(authored.visualYaw).toBeCloseTo(-2);
  });

  it('rejects non-finite samples or invalid speed instead of poisoning persistent state', () => {
    expect(() => createSpriteMotion(Infinity)).toThrow(RangeError);
    for (const field of ['yaw', 'dt', 'velocityX', 'velocityZ', 'referenceSpeed'] as const) {
      for (const value of [NaN, Infinity, -Infinity]) {
        expect(() => stepSpriteMotion(createSpriteMotion(0), sample({ [field]: value }))).toThrow(RangeError);
      }
    }
    for (const referenceSpeed of [0, -4]) {
      expect(() => stepSpriteMotion(undefined, sample({ referenceSpeed }))).toThrow(RangeError);
    }
  });
});

// Reference geometry consumer: main owns the actual billboard implementation.
// Shear by relative height, keeping the entire planted support plane fixed.
function transformPoint(pose: SpriteMotionPose, point: readonly number[], root: readonly number[]) {
  const x = point[0] - root[0], y = (point[1] - root[1]) * pose.scaleY, z = point[2] - root[2];
  const angle = Math.hypot(pose.leanX, pose.leanZ);
  const slope = angle ? Math.tan(angle) / angle : 1;
  return [
    root[0] + x + y * slope * pose.leanX,
    root[1] + y,
    root[2] + z + y * slope * pose.leanZ,
  ];
}

describe('render caller integration contract', () => {
  it('fixes the whole foot plane and keeps coincident body/palm/equipment points together', () => {
    const state = advance(createSpriteMotion(0), .2, 12, { velocityX: 3, velocityZ: -2 });
    const root = [7, 3, -9], palm = [7.3, 4.7, -8.9];
    expect(transformPoint(state.pose, root, root)).toEqual(root);
    for (const foot of [[6.5, 3, -9.5], [7.5, 3, -9.5], [6.5, 3, -8.5], [7.5, 3, -8.5]]) {
      expect(transformPoint(state.pose, foot, root)).toEqual(foot);
    }
    const bodyPalm = transformPoint(state.pose, palm, root);
    const weaponGrip = transformPoint(state.pose, [...palm], root);
    expect(weaponGrip).toEqual(bodyPalm);
    const top = transformPoint(state.pose, [7, 5, -9], root);
    expect(top[0]).toBeGreaterThan(root[0]);
    expect(top[2]).toBeLessThan(root[2]);
    const tilt = Math.atan2(Math.hypot(top[0] - root[0], top[2] - root[2]), top[1] - root[1]);
    expect(tilt).toBeCloseTo(Math.hypot(state.pose.leanX, state.pose.leanZ), 12);
    const breathing = advance(createSpriteMotion(0), 1, 60);
    expect(transformPoint(breathing.pose, [6.5, 3, -9.5], root)).toEqual([6.5, 3, -9.5]);
  });

  it('selects independent camera rows from a single visual yaw without resampling state', () => {
    const input = Object.freeze(sample({ yaw: Math.PI / 2 }));
    const state = stepSpriteMotion(createSpriteMotion(0), input);
    Object.freeze(state.pose); Object.freeze(state);
    for (const [count, expectedP1] of [[8, 4], [16, 7], [32, 14]]) {
      const p1 = dirIndexHyst(state.visualYaw, 0, -1, undefined, count);
      const p2 = dirIndexHyst(state.visualYaw, Math.PI, -1, undefined, count);
      expect(p1).toBe(expectedP1);
      expect(p2).toBe((p1 + count / 2) % count);
      expect(p1).not.toBe(dirIndexHyst(input.yaw, 0, -1, undefined, count));
      expect(dirIndexHyst(state.visualYaw, 0, p1, undefined, count)).toBe(p1);
    }
    expect(input.yaw).toBe(Math.PI / 2);
    expect(state).toEqual(stepSpriteMotion(createSpriteMotion(0), input));
  });

  it('leaves real authored combat frame/contact phases and equipment alignment intact', () => {
    const sheet: AnimSheet = {
      tex: {} as WebGLTexture, frames: 10, fps: 12, loop: false, rows: 8,
      fw: 16, fh: 24, w: 160, h: 192, hitFrame: 4,
    };
    const character: CharSprites = {
      id: 'actor', pivot: [.4, .9], worldHeight: 2, aspect: 2 / 3,
      mirror: false, order: DIRS, unarmed: true, procedural: false, aliases: {},
      anims: new Map([['light1_unarmed', sheet], ['idle', { ...sheet, loop: true }]]),
    };
    const library = () => {
      const lib = new SpriteLibrary(() => ({} as WebGLTexture));
      lib.chars.set('actor', character);
      lib.attachments.set('weapon', { ...character, id: 'weapon', fullFrame: true, anims: new Map([['light1', sheet]]) });
      lib.ready = true;
      return lib;
    };
    const lib = library(), baseline = library();
    let state = createSpriteMotion(0);
    let clock = 0;
    for (const elapsed of [0, .1, .2, .25, .3, .45, .6]) {
      const phase = strikePhase(elapsed, .2, .1, .3);
      const options = Object.freeze({ phase, attachment: 'weapon', token: 'one-strike' });
      state = stepSpriteMotion(state, sample({ yaw: Math.PI / 2, mode: 'combat' }));
      lib.begin(clock); baseline.begin(clock); clock += 1 / 60;
      // Actor sampling retains logical yaw and the exact authored timing options.
      lib.actor(1, 'actor', 'light1', Math.PI / 2, 0, 0, 0, undefined, 0, 1, 0, options);
      baseline.actor(1, 'actor', 'light1', Math.PI / 2, 0, 0, 0, undefined, 0, 1, 0, options);
      for (const draw of lib.draws) draw.yaw = state.visualYaw; // Presentation payload only.
      expect(lib.draws.map(draw => draw.frame)).toEqual(baseline.draws.map(draw => draw.frame));
      if (elapsed === .2 || elapsed === .25) expect(lib.draws.map(draw => draw.frame)).toEqual([4, 4]);
      if (elapsed === .3) expect(lib.draws.map(draw => draw.frame)).toEqual([5, 5]);
      expect(state.pose).toEqual(neutral);
      const calls: unknown[][] = [];
      const sink = { sprite: (...args: unknown[]) => calls.push(args) } as SpriteSink;
      lib.emit(sink, 0, [0, 3, -10], 'p1');
      lib.emit(sink, Math.PI, [0, 3, 10], 'p2');
      expect(calls).toHaveLength(4);
      expect(calls[0].slice(1, 10)).toEqual(calls[1].slice(1, 10));
      expect(calls[2].slice(1, 10)).toEqual(calls[3].slice(1, 10));
      expect(options.phase).toBe(phase);
    }
    const heldFrames = lib.draws.map(draw => draw.frame);
    const frozen = stepSpriteMotion(state, sample({ yaw: -2, mode: 'combat', freeze: true }));
    lib.begin(clock + 1);
    lib.actor(1, 'actor', 'light1', Math.PI / 2, 0, 0, 0, undefined, 0, 1, 0, { phase: 0, attachment: 'weapon', token: 'one-strike', freeze: true });
    expect(lib.draws.map(draw => draw.frame)).toEqual(heldFrames);
    expect(frozen).toBe(state);
  });
});
