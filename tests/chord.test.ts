// Bug fix: on KB+M, pressing 1 then 2 a few frames apart (a human "together") fired Ability 1, then the Ultimate.
import { describe, it, expect } from 'vitest';
import { InputMapper, type RawInput } from '../src/engine/input/actions';
import { CommandResolver, CHORD_WINDOW, type CommandContext } from '../src/game/command';

const raw = (keys: string[]): RawInput => ({ keys: new Set(keys), mouseButtons: new Set(), mouseDx: 0, mouseDy: 0, wheel: 0, kbmActivity: keys.length > 0, pad: null });
const ctx: CommandContext = { camYaw: 0, camPitch: 0, eye: [0, 1.6, 0], mode: 'melee', promptVisible: false, finisherAvailable: false, aiming: false, wheel: 0 };
/** play a sequence of key frames; returns what each frame sent */
function play(frames: string[][], dt = 1 / 60) {
  const m = new InputMapper(); const r = new CommandResolver(); const out = { a1: 0, a2: 0, ult: 0, a1Frame: -1 };
  frames.forEach((k, i) => { m.update(raw(k), dt); const c = r.resolve(m, ctx, dt); if (c.ability1) { out.a1++; if (out.a1Frame < 0) out.a1Frame = i; } out.a2 += +c.ability2; out.ult += +c.ultimate; });
  return out;
}
const rep = <T,>(n: number, v: T) => Array.from({ length: n }, () => v);

describe('1 + 2 chord → Ultimate (KB+M)', () => {
  it('same frame: Ultimate only', () => { expect(play([['Digit1', 'Digit2'], ...rep(20, ['Digit1', 'Digit2']), ...rep(10, [])])).toMatchObject({ a1: 0, a2: 0, ult: 1 }); });
  for (const gap of [1, 2, 3, 4]) {
    it(`1 then 2, ${gap} frame(s) apart: Ultimate only, no Ability 1`, () => {
      expect(play([...rep(gap, ['Digit1']), ...rep(20, ['Digit1', 'Digit2']), ...rep(10, [])])).toMatchObject({ a1: 0, a2: 0, ult: 1 });
    });
    it(`2 then 1, ${gap} frame(s) apart: Ultimate only, no Ability 2`, () => {
      expect(play([...rep(gap, ['Digit2']), ...rep(20, ['Digit1', 'Digit2']), ...rep(10, [])])).toMatchObject({ a1: 0, a2: 0, ult: 1 });
    });
  }
  it('a quick tap of 1 still casts Ability 1 (on release)', () => { const o = play([['Digit1'], ['Digit1'], [], ...rep(10, [])]); expect(o).toMatchObject({ a1: 1, ult: 0 }); expect(o.a1Frame).toBe(2); });
  it('holding 1 alone casts Ability 1 within the chord window', () => {
    const o = play(rep(30, ['Digit1'])); expect(o).toMatchObject({ a1: 1, a2: 0, ult: 0 }); expect(o.a1Frame).toBeLessThanOrEqual(Math.ceil(CHORD_WINDOW * 60));
  });
  it('T is the Ultimate with no delay', () => { const o = play([['KeyT'], []]); expect(o.ult).toBe(1); });
  it('pad abilities are not delayed', () => {
    const r = new CommandResolver();
    const v = { activeDevice: 'pad' as const, move: [0, 0] as [number, number], get: (a: string) => ({ pressed: a === 'ability1', held: a === 'ability1', released: false, value: 0, holdTime: 0, device: 'pad' as const }) };
    expect(r.resolve(v as any, ctx, 1 / 60).ability1).toBe(true);
  });
});
