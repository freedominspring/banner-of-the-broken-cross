import { describe, expect, it, vi } from 'vitest';
import { newProfile } from '../src/game/meta/save';
import { EndLevelProgression } from '../src/game/meta/end-level-progression';
import { openEndLevelTraining } from '../src/game/ui/end-level-training';
import type { MenuOpts, Item } from '../src/game/ui/menu';
vi.mock('../src/game/ui/menu', () => ({ MenuPanel: class {
  root = { setAttribute: vi.fn() }; close = vi.fn(); refresh = vi.fn();
  constructor(_parent: HTMLElement, public options: MenuOpts) {}
} }));
function setup() {
  const p = newProfile(1), p2 = newProfile(2), ledger = new EndLevelProgression(); p.heroes.christian.attributePoints = 2; p2.heroes.natalie.attributePoints = 1;
  ledger.register(p, 'christian'); ledger.register(p2, 'natalie'); const save = vi.fn(), complete = vi.fn(), sound = vi.fn();
  const panel: any = openEndLevelTraining({} as HTMLElement, ledger, save, complete, sound), items = (): Item[] => panel.options.tabs[0].items();
  const button = (id: string) => items().find(i => i.kind === 'button' && i.id === id) as Extract<Item, { kind: 'button' }>;
  return { p, p2, ledger, save, complete, sound, panel, items, button };
}
describe('required end-level training', () => {
  it('has no skip and Back cannot close with pending points', () => {
    const f = setup(); expect(f.button('training-continue').disabled).toBe(true); f.panel.options.onBack();
    expect(f.complete).not.toHaveBeenCalled(); expect(f.panel.close).not.toHaveBeenCalled(); expect(f.sound).toHaveBeenCalledWith('ui.error');
    f.button('training-continue').action(); expect(f.complete).not.toHaveBeenCalled(); expect(f.items().some(i => /skip|return to game|title/i.test(i.label))).toBe(false);
  });
  it('requires both profiles to allocate their own points, completes once', () => {
    const f = setup(); f.button('end-attribute-hp').action(); f.button('end-attribute-damage').action();
    expect(f.p.heroes.christian.attributes).toMatchObject({ hp: 1, damage: 1 }); expect(f.p2.heroes.natalie.attributes.hp).toBe(0);
    f.panel.options.onBack(); expect(f.complete).not.toHaveBeenCalled(); f.button('training-continue').action(); expect(f.items()[0].label).toContain('Player 2');
    f.button('end-attribute-magic').action(); expect(f.p2.heroes.natalie.attributes.magic).toBe(1); expect(f.save).toHaveBeenCalledTimes(3);
    f.button('training-continue').action(); f.panel.options.onBack(); expect(f.complete).toHaveBeenCalledOnce(); expect(f.panel.close).toHaveBeenCalledOnce();
  });
  it('shows save failure and cannot bypass or lose a point', () => {
    const f = setup(); f.save.mockImplementation(() => { throw Error('quota'); }); f.button('end-attribute-hp').action();
    expect(f.p.heroes.christian.attributePoints).toBe(2); expect(f.items().some(i => i.label === 'Save failed')).toBe(true);
    expect(f.button('training-continue').disabled).toBe(true); f.panel.options.onBack(); expect(f.complete).not.toHaveBeenCalled();
  });
  it('guards stale attribute callbacks and preserves Marks', () => {
    const f = setup(), stale = f.button('end-attribute-speed'), marks = f.p.heroes.christian.marks;
    stale.action(); stale.action(); stale.action(); expect(f.p.heroes.christian.attributes.speed).toBe(2); expect(f.p.heroes.christian.attributePoints).toBe(0); expect(f.p.heroes.christian.marks).toBe(marks);
  });
});
