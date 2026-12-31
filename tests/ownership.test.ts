import { describe, expect, it, vi } from 'vitest';
import { itemOwner, ownershipGuide, silverExchange } from '../src/game/ui/ownership';
import { newProfile } from '../src/game/meta/save';
import type { Item as Gear } from '../src/game/meta/loot';
import type { Item } from '../src/game/ui/menu';
import { HEROES } from '../src/game/data/heroes';

const body = (items: Item[]) => items.map(i => `${i.label} ${i.kind === 'text' ? i.body : ''}`).join('\n');
const button = (items: Item[], id: string) => items.find(i => i.kind === 'button' && i.id === id) as Extract<Item, { kind: 'button' }>;
describe('ownership and currency explanations', () => {
  it('labels ownership independently of hero attunement', () => {
    const item = { hero: 'natalie' } as Gear;
    expect(itemOwner(item)).toBe('Owner: Player Profile · shared');
    item.owner = 'christian'; expect(itemOwner(item)).toBe(`Owner: ${HEROES.christian.name}`);
  });
  it('explains permanent profile/character belongings, match-only Valor and vendor currencies', () => {
    const text = body(ownershipGuide());
    for (const term of ['Gold', 'Silver', 'Valor', 'Mastery XP', 'Pilgrim Marks', 'Battle-Dust', 'Storm Glass', 'Gold-to-Silver', 'Archive vendors and auctions', 'different player profile']) expect(text).toContain(term);
  });
});
describe('explicit saved Silver-to-Gold exchange', () => {
  it('previews each purse before conversion and plays the Gold cue only on a committed transfer', () => {
    const p = newProfile(); p.heroes.christian.silver = 125;
    const sound = vi.fn(), save = vi.fn(() => true);
    const exchange = silverExchange(p, save, vi.fn(), sound), items = exchange('christian');
    expect(button(items, 'silver-exchange-10').detail).toContain('Horde Silver · 125 → 115. Profile Gold · 250 → 260.');
    expect(button(items, 'silver-exchange-surplus').detail).toContain('Horde Silver · 125 → 75. Profile Gold · 250 → 300.');
    expect(button(items, 'silver-exchange-all').detail).toContain('Horde Silver · 125 → 0. Profile Gold · 250 → 375.');
    save.mockReturnValueOnce(false);
    button(items, 'silver-exchange-surplus').action();
    expect(sound).not.toHaveBeenCalledWith('ui.gold');
    button(items, 'silver-exchange-surplus').action();
    expect(sound).toHaveBeenLastCalledWith('ui.gold');
    expect([p.heroes.christian.silver, p.silver]).toEqual([75, 300]);
  });
  it('requires a separate confirmation and discards cancelled, stale or cross-hero quotes', () => {
    const p = newProfile(); p.heroes.christian.silver = 37; p.heroes.natalie.silver = 41;
    const save = vi.fn(), exchange = silverExchange(p, save, vi.fn(), vi.fn());
    const quote = () => {
      button(exchange('christian'), 'silver-exchange-all').action();
      return button(exchange('christian'), 'silver-exchange-confirm');
    };
    const cancel = quote(); button(exchange('christian'), 'silver-exchange-cancel').action(); cancel.action();
    const stale = quote(); p.heroes.christian.silver++; stale.action();
    const other = quote(); exchange('natalie'); other.action();
    expect(save).not.toHaveBeenCalled();
    expect([p.silver, p.heroes.christian.silver, p.heroes.natalie.silver]).toEqual([250, 38, 41]);
    const final = quote(); final.action(); final.action();
    expect(save).toHaveBeenCalledOnce(); expect(p.silver).toBe(288);
  });
  it('shows the source, destination, rate, direction and accurate saved receipt', () => {
    const p = newProfile(1); p.heroes.christian.silver = 35; p.heroes.natalie.silver = 90;
    const save = vi.fn(), redraw = vi.fn(), exchange = silverExchange(p, save, redraw, vi.fn());
    expect(body(exchange('christian'))).toContain('1 Silver = 1 Gold, with no fee');
    button(exchange('christian'), 'silver-exchange-10').action();
    expect([p.heroes.christian.silver, p.heroes.natalie.silver, p.silver]).toEqual([25, 90, 260]);
    expect(body(exchange('christian'))).toContain('paid 10 Silver → this Player Profile received 10 Gold');
    expect(save).toHaveBeenCalledOnce(); expect(redraw).toHaveBeenCalledOnce();
  });
  it('blocks insufficient and repeated stale exchanges without going negative', () => {
    const p = newProfile(1); p.heroes.christian.silver = 10;
    const save = vi.fn(), sound = vi.fn(), exchange = silverExchange(p, save, vi.fn(), sound);
    const stale = button(exchange('christian'), 'silver-exchange-10'); stale.action(); stale.action();
    expect(p.heroes.christian.silver).toBe(0); expect(p.silver).toBe(260); expect(save).toHaveBeenCalledOnce();
    expect(sound).toHaveBeenCalledWith('ui.error'); expect(button(exchange('christian'), 'silver-exchange-all').disabled).toBe(true);
    expect(body(exchange('christian'))).toContain('Nothing was transferred');
  });
  it('restores both balances and shows a truthful error if persistence fails', () => {
    const p = newProfile(1); p.heroes.christian.silver = 21;
    const save = vi.fn(() => { throw Error('Storage full'); }), exchange = silverExchange(p, save, vi.fn(), vi.fn());
    button(exchange('christian'), 'silver-exchange-all').action();
    button(exchange('christian'), 'silver-exchange-confirm').action();
    expect(p.heroes.christian.silver).toBe(21); expect(p.silver).toBe(250);
    expect(body(exchange('christian'))).toContain('Both balances were restored'); expect(body(exchange('christian'))).not.toContain('Saved:');
  });
  it('never touches another player profile or the selected hero’s progression and items', () => {
    const one = newProfile(1), two = newProfile(2); one.heroes.natalie.silver = 17; two.heroes.natalie.silver = 33;
    const snapshot = structuredClone(two), heroBefore = structuredClone(one.heroes.natalie);
    const exchange = silverExchange(one, vi.fn(), vi.fn(), vi.fn());
    button(exchange('natalie'), 'silver-exchange-all').action();
    button(exchange('natalie'), 'silver-exchange-confirm').action();
    expect(two).toEqual(snapshot); expect(one.heroes.natalie).toEqual({ ...heroBefore, silver: 0 });
    expect(one.silver).toBe(267); expect(one.stash).toEqual([]); expect(one.recruits).toEqual([]);
  });
});
