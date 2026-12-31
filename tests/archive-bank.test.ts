import { describe, expect, it, vi } from 'vitest';
import { openStation, type StationCtx } from '../src/game/hub/stations';
import { newProfile } from '../src/game/meta/save';
import { beginHordeRun, campaignInventory, hordeCarryItems, grantCampaignItem } from '../src/game/meta/character-inventory';
import { carryCapacity } from '../src/game/meta/carry-capacity';
import { createWeaponItem } from '../src/game/meta/carried-weapons';
import type { Item as Gear } from '../src/game/meta/loot';
import type { Item, MenuOpts } from '../src/game/ui/menu';

vi.mock('../src/game/ui/menu', () => ({ MenuPanel: class {
  constructor(_parent: HTMLElement, public options: MenuOpts) {}
  refresh = vi.fn(); close = vi.fn();
} }));
const gear = (uid: string, extra: Partial<Gear> = {}): Gear => ({ uid, name: uid, slot: 'hands', rarity: 'common', ilvl: 1, level: 0, rerolls: 0, affixes: [], ...extra });
function station(profile = newProfile()) {
  const ctx = { ui: {} as HTMLElement, profile, save: vi.fn(), onClose: vi.fn(), play: vi.fn(), replace: vi.fn(), audio: { play: vi.fn() } } as unknown as StationCtx;
  const panel = openStation('kit', ctx) as unknown as { options: MenuOpts };
  const tab = (name: string) => panel.options.tabs.find(t => t.name === name)!.items();
  const picker = tab('Stash').find(it => it.kind === 'choice') as Extract<Item, { kind: 'choice' }>;
  picker.set('christian');
  return { ctx, profile, tab };
}
const action = (items: Item[], id: string) => items.find(it => it.kind === 'button' && it.id === id) as Extract<Item, { kind: 'button' }>;
describe('Archive Kit Chest bank and carry controls', () => {
  it('offers both held slots for a melee weapon and keeps firearms banked until the match', () => {
    const p = newProfile(), staff = createWeaponItem('pilgrim_staff', 'christian', { uid: 'staff' })!;
    p.stash.push(staff, createWeaponItem('service_pistol', 'christian', { uid: 'pistol' })!,
      gear('token', { slot: 'attunement', owner: 'christian' }));
    const { tab } = station(p);
    const gun = action(tab('Stash'), 'withdraw-pistol');
    expect(gun.disabled).toBe(true); gun.action();
    for (const id of ['token', 'staff']) action(tab('Stash'), 'withdraw-' + id).action();
    expect(hordeCarryItems(p, 'christian').map(it => it.uid)).toEqual(['token', 'staff']);
    action(tab('Horde carry'), 'carry-equip-token').action();
    expect(action(tab('Horde carry'), 'carry-equip-staff')).toBeUndefined();
    for (const slot of [0, 1]) {
      action(tab('Horde carry'), 'carry-hold-staff-' + slot).action();
      expect(staff.weapon!.heldSlot).toBe(slot);
      expect(p.equipped.christian.attunement).toBe('token');
    }
  });
  it('withdraws, equips and deposits owned items with a real capacity guard, even from stale buttons', () => {
    const p = newProfile(), capacity = carryCapacity(p);
    const carry = beginHordeRun(p, 'christian', { withdraw: [] });
    carry.items.push(...Array.from({ length: capacity - 1 }, (_, i) => gear(`bank-${i}`, { owner: 'christian' })));
    p.stash = [gear('last', { owner: 'christian' }), gear('extra', { owner: 'christian' })];
    const { tab } = station(p), stale = action(tab('Stash'), 'withdraw-extra');
    action(tab('Stash'), 'withdraw-last').action();
    expect(action(tab('Stash'), 'withdraw-extra').disabled).toBe(true); stale.action();
    expect(hordeCarryItems(p, 'christian')).toHaveLength(capacity); expect(p.stash.map(it => it.uid)).toEqual(['extra']);
    action(tab('Horde carry'), 'carry-equip-bank-0').action(); expect(p.equipped.christian.hands).toBe('bank-0');
    action(tab('Horde carry'), 'deposit-bank-0').action(); expect(p.equipped.christian.hands).toBeUndefined();
    expect(p.stash.map(it => it.uid).sort()).toEqual(['bank-0', 'extra']);
    expect(action(tab('Stash'), 'withdraw-extra').disabled).toBe(false);
  });
  it('filters other owners and campaign gear and exchanges only Horde Silver', () => {
    const p = newProfile(); p.stash.push(gear('mine', { owner: 'christian' }), gear('other', { owner: 'natalie' }));
    const story = campaignInventory(p, 'christian'); story.silver = 900;
    grantCampaignItem(p, 'christian', gear('story'), { mission: 1, scene: 0, beat: 0 });
    const { tab } = station(p);
    expect(action(tab('Stash'), 'withdraw-mine')).toBeDefined(); expect(action(tab('Stash'), 'withdraw-other')).toBeUndefined(); expect(action(tab('Stash'), 'withdraw-story')).toBeUndefined();
    const purse = tab('Character purses').find(it => it.kind === 'button' && it.label.startsWith('Christian')) as Extract<Item, { kind: 'button' }>;
    expect(purse.disabled).toBe(true); purse.action(); expect(p.silver).toBe(250); expect(story.silver).toBe(900);
  });
});
