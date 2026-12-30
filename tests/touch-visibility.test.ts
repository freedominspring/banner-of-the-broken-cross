import { describe, expect, it } from 'vitest';
import { TouchControllerVisibility } from '../src/engine/input/touch-visibility';

const xbox = (index = 0) => ({ index, id: 'Xbox (045e:028e)', connected: true });
describe('controller-connected touch visibility policy (simulated packets, not hardware)', () => {
  it('minimizes on launch-connected and hotplug without requiring a button press', () => {
    const state = new TouchControllerVisibility(); expect(state.shown(false)).toBe(true);
    state.update([null, xbox(1)]); expect(state.connected).toBe(true); expect(state.shown(false)).toBe(false);
  });
  it('retains manual re-show through neutral packets, another controller, menus and same-device resume', () => {
    const state = new TouchControllerVisibility(); state.update([xbox()]); state.toggle(false);
    for (let i = 0; i < 10; i++) { state.update([xbox(), xbox(1)]); expect(state.shown(false)).toBe(true); }
    state.update([xbox()]); expect(state.shown(false)).toBe(true);
    state.toggle(false); state.update([xbox()]); expect(state.shown(false)).toBe(false);
  });
  it('restores touch on final disconnect; a new connection starts minimized again', () => {
    const state = new TouchControllerVisibility(); state.update([xbox()]); state.toggle(false);
    state.update([]); expect(state.shown(false)).toBe(true); expect(state.connected).toBe(false);
    state.update([xbox()]); expect(state.shown(false)).toBe(false);
  });
  it('keeps a valid choice until the final controller disconnects, not merely when P1 leaves', () => {
    const state = new TouchControllerVisibility(); state.update([xbox(), xbox(1)]); state.toggle(false);
    state.update([null, xbox(1)]); expect(state.shown(false)).toBe(true);
    state.update([{ ...xbox(1), connected: false }]); expect(state.connected).toBe(false); expect(state.shown(false)).toBe(true);
  });
  it('honors existing show-with-controller preference and an explicit settings change', () => {
    const state = new TouchControllerVisibility(); state.update([xbox()]); expect(state.shown(true)).toBe(true);
    state.toggle(true); expect(state.shown(true)).toBe(false); state.resetChoice(); expect(state.shown(true)).toBe(true);
  });
});
