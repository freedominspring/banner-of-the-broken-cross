import { describe, it, expect } from 'vitest';
import doc from '../docs/bindings.md?raw';
import { renderBindingsDoc } from '../src/engine/input/bindings-doc';
import { defaultBindings, InputMapper, PAD, type RawInput } from '../src/engine/input/actions';

describe('bindings.md is generated from defaultBindings()', () => {
  it('matches', async () => {
    const gen = renderBindingsDoc();
    // @ts-ignore node globals without @types/node
    if (globalThis.process?.env?.UPDATE_BINDINGS) { // @ts-ignore
      const fs = await import('node:fs'); fs.writeFileSync('docs/bindings.md', gen); return; }
    expect(doc).toBe(gen);
  });
});
const raw = (o: Partial<RawInput> & { buttons?: number[] } = {}): RawInput => ({ keys: new Set(), mouseButtons: new Set(), mouseDx: 0, mouseDy: 0, wheel: 0, kbmActivity: false, pad: o.buttons ? { connected: true, id: 'xbox', buttons: o.buttons, axes: [0, 0, 0, 0] } : null, ...o });
const btn = (i: number) => { const b = new Array(18).fill(0); b[i] = 1; return b; };
const none = () => new Array(18).fill(0);
describe('v0.7 §26 binding table', () => {
  it('View tap = Codex, View hold = Map', () => {
    const m = new InputMapper(); const seen: string[] = [];
    m.update(raw({ buttons: btn(PAD.VIEW) }), 0.016); m.update(raw({ buttons: none() }), 0.016); if (m.pressed('codex')) seen.push('codex');
    expect(seen).toEqual(['codex']);
    for (let i = 0; i < 30; i++) { m.update(raw({ buttons: btn(PAD.VIEW) }), 0.016); if (m.pressed('map')) seen.push('map'); if (m.pressed('codex')) seen.push('codex'); }
    m.update(raw({ buttons: none() }), 0.016); if (m.pressed('codex')) seen.push('codex');
    expect(seen).toEqual(['codex', 'map']);
  });
  it('D-pad → tap cycles the belt, hold opens the companion radial', () => {
    const m = new InputMapper(); m.update(raw({ buttons: btn(PAD.RIGHT) }), 0.016); m.update(raw({ buttons: none() }), 0.016);
    expect(m.pressed('consumableCycle')).toBe(true); expect(m.held('companionRadial')).toBe(false);
    for (let i = 0; i < 25; i++) m.update(raw({ buttons: btn(PAD.RIGHT) }), 0.016);
    expect(m.held('companionRadial')).toBe(true); m.update(raw({ buttons: none() }), 0.016); expect(m.pressed('consumableCycle')).toBe(false);
  });
  it('Q tap quick-swaps, Q hold opens the weapon radial; D-pad ↑ likewise', () => {
    const m = new InputMapper(); m.update(raw({ keys: new Set(['KeyQ']) }), 0.016); m.update(raw(), 0.016); expect(m.pressed('quickSwap')).toBe(true);
    for (let i = 0; i < 25; i++) m.update(raw({ keys: new Set(['KeyQ']) }), 0.016); expect(m.held('weaponRadial')).toBe(true);
    m.update(raw(), 0.016); expect(m.pressed('quickSwap')).toBe(false);
    for (let i = 0; i < 25; i++) m.update(raw({ buttons: btn(PAD.UP) }), 0.016); expect(m.held('weaponRadial')).toBe(true);
  });
  it('1 + 2 together is the Ultimate; four belt keys; ping on Z; RB double-tap ping only when enabled', () => {
    const m = new InputMapper(); m.update(raw({ keys: new Set(['Digit1', 'Digit2']) }), 0.016); expect(m.pressed('ultimate')).toBe(true);
    const b = defaultBindings(); expect(['consumable1', 'consumable2', 'consumable3', 'consumable4'].map(a => (b as any)[a].kbm[0].code)).toEqual(['Digit3', 'Digit4', 'Digit5', 'Digit6']);
    expect(b.pingMarker.kbm[0]).toMatchObject({ code: 'KeyZ' }); expect(b.pingMarker.pad).toEqual([]);
    const tapRB = (mm: InputMapper) => { let hit = false; for (const v of [1, 0, 1, 0]) { mm.update(raw({ buttons: v ? btn(PAD.RB) : none() }), 0.05); hit ||= mm.pressed('pingMarker'); } return hit; };
    expect(tapRB(new InputMapper())).toBe(false);
    const m2 = new InputMapper(); m2.settings.padPingDoubleTap = true; expect(tapRB(m2)).toBe(true);
  });
});
