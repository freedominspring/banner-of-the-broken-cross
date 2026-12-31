import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openCharacterInventory, CAMPAIGN_SHOPS, ARCHIVE_BANK_TAB } from '../src/game/ui/character-inventory';
import { openProfileMenu } from '../src/game/ui/profile-menu';
import { openStation, type StationCtx } from '../src/game/hub/stations';
import { MenuPanel, type Item, type MenuOpts } from '../src/game/ui/menu';
import { InventoryBrowser } from '../src/game/ui/inventory-browser';
import { carryCapacity } from '../src/game/meta/carry-capacity';
import { hordeFirearmRule, loadSaveSlots, newProfile, saveProfile, migrate } from '../src/game/meta/save';
import { archiveSaves } from '../src/game/ui/menu-save';
import { saveRecovery } from '../src/game/ui/profile-export';
import { hordeCoopDenial, HORDE_COOP_RESTRICTED } from '../src/game/ui/horde-firearms-choice';
import { HEROES, HERO_IDS, type HeroId } from '../src/game/data/heroes';
import { type Item as Gear, baseValue, EQUIP_SLOTS, slotOf } from '../src/game/meta/loot';
import { combatLoadoutFor, spellCatalogFor, combatMoveCatalogFor } from '../src/game/meta/combat-loadout';
import { signatureFeatId } from '../src/game/meta/hero-specializations';
import { masteryXpToNext, wardenXpToNext } from '../src/game/meta/progression';
import { nodesFor } from '../src/game/meta/skills';
import { campaignInventory, grantCampaignItem, beginHordeRun, endHordeRun, hordeCarryItems, type InventoryContext } from '../src/game/meta/character-inventory';
import { createWeaponItem } from '../src/game/meta/carried-weapons';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { beginCampaignGuestSession, beginCampaignSession } from '../src/game/meta/mode-inventory';
import { Sim } from '../src/game/sim';

// Test real progression/inventory/loadout actions through the menu's public
// configuration. Only the DOM/input renderer is replaced for these node tests.
vi.mock('../src/game/ui/menu', () => {
  function element(tag = 'div'): any {
    return { tag, className: '', textContent: '', children: [], attributes: {}, max: 0, value: 0,
      append(...nodes: any[]) { this.children.push(...nodes); },
      setAttribute(key: string, value: string) { this.attributes[key] = value; },
    };
  }
  return { MenuPanel: class {
    root = element(); tab = 0; items: Item[] = [];
    constructor(_parent: HTMLElement, public options: MenuOpts) {
      this.root.ownerDocument = { createElement: element };
      this.root.querySelector = () => ({ before: (...nodes: any[]) => this.root.append(...nodes) });
      this.items = readTab(options, 0);
    }
    refresh = vi.fn(() => { this.items = readTab(this.options, this.tab); });
    close = vi.fn();
    setTab = vi.fn((tab: number) => { this.tab = tab; this.refresh(); });
  } };
});

interface Node { tag: string; className: string; textContent: string; children: Node[]; max: number; value: number }
interface Harness { root: Node; tab: number; items: Item[]; options: MenuOpts; refresh: ReturnType<typeof vi.fn>; setTab: ReturnType<typeof vi.fn> }
const parent = {} as HTMLElement;
const harness = (panel: MenuPanel) => panel as unknown as Harness;
function readTab(options: MenuOpts, index: number): Item[] {
  const tab = options.tabs[index];
  if (!(tab.content instanceof InventoryBrowser)) return tab.items();
  const { entries, summary, detail } = tab.content.options;
  const { title, text, actions } = summary();
  return [{ kind: 'text', label: title, body: text }, ...actions, ...entries().flatMap(entry => {
    const view = detail(entry);
    return [{ kind: 'text' as const, label: entry.item.name, body: view.text }, ...view.actions];
  })];
}
const page = (panel: Harness, tab: number) => readTab(panel.options, tab);
const text = (items: Item[]) => items.map(it => `${it.label} ${it.kind === 'text' ? it.body ?? '' : ''}`).join('\n');
function button(items: Item[], labelOrId: string) {
  const it = items.find(it => it.kind === 'button' && (it.label.startsWith(labelOrId) || it.id === labelOrId));
  expect(it, `Missing button: ${labelOrId}`).toBeDefined();
  return it as Extract<Item, { kind: 'button' }>;
}
function summary(panel: Harness) { return panel.root.children.find(node => node.className.endsWith('-summary'))!; }
function nodeText(node: Node): string { return [node.textContent, ...node.children.map(nodeText)].join(' '); }
const gear = (uid: string, extra: Partial<Gear> = {}): Gear => ({ uid, name: uid, slot: 'hands', rarity: 'common', ilvl: 5, level: 0, rerolls: 0, affixes: [], ...extra });
function character(p = newProfile(1), hero: HeroId = 'christian', shop?: string, initialTab = 0, pack: Gear[] = [], context?: InventoryContext) {
  const save = vi.fn(), close = vi.fn(), sound = vi.fn();
  const panel = harness(openCharacterInventory(parent, p, hero, pack, shop, save, close, sound, initialTab, context));
  return { p, hero, pack, panel, save, close, sound };
}
function profile(p = newProfile(1)) {
  const save = vi.fn(), close = vi.fn(), sound = vi.fn();
  return { p, save, close, sound, panel: harness(openProfileMenu(parent, p, save, close, sound)) };
}

beforeEach(() => vi.clearAllMocks());

describe('Archive menu save failures', () => {
  it('rolls back Marks, moves and character upgrades on declined writes', () => {
    const p = newProfile(); Object.assign(p.heroes.christian, { marks: 10, level: 15, attributePoints: 2 });
    const save = vi.fn(() => false);
    const panel = harness(openCharacterInventory(parent, p, 'christian', [], undefined, save, vi.fn(), vi.fn()));
    const before = structuredClone(p);
    for (const id of ['christian:form', 'christian:heavy']) {
      button(page(panel, 2), 'move-buy-' + id).action();
      expect(text(page(panel, 2))).toContain('Could not save');
      expect(p).toEqual(before);
    }
    button(page(panel, 3), 'attribute-hp').action();
    expect(save).toHaveBeenCalledTimes(3); expect(p).toEqual(before);
  });
  it('rolls back the Campaign purse, equipped item and checkpoint for declined purchases and sales', () => {
    const p = newProfile(), session = beginCampaignSession(p, 1, 'beginning'), story = campaignInventory(p, 'christian');
    const item = gear('keepsake', { owner: 'christian', campaign: { mission: 1, reward: 'keepsake', essential: true } });
    grantCampaignItem(p, 'christian', item, session.point); story.equipped.hands = item.uid; story.silver = 100;
    const save = vi.fn(() => { throw Error('Storage full'); });
    const panel = harness(openCharacterInventory(parent, p, 'christian', [], 'Merchant', save, vi.fn(), vi.fn(), 5, { mode: 'campaign', point: session.point }));
    const before = structuredClone(p);
    button(page(panel, 5), 'Buy Reinforced Work Wraps').action();
    expect(text(page(panel, 5))).toContain('Could not save'); expect(p).toEqual(before);
    button(page(panel, 0), 'Sell keepsake').action(); button(page(panel, 0), 'Sell anyway').action();
    expect(p).toEqual(before); expect(story.items[0]).toBe(item);
    expect(text(page(panel, 0))).toContain('Could not save'); expect(save).toHaveBeenCalledTimes(2);
  });
  it('preserves live carry and weapon selection on storage errors without a second save', () => {
    let full = false;
    const p = newProfile(), save = vi.fn(() => { if (full) throw Error('Storage full'); });
    p.heroes.christian.silver = 100;
    const inventory = new GameplayInventory({ profile: p, hero: 'christian', save });
    const sim = new Sim({ hero: 'christian', ...inventory.options() }); inventory.bind(sim);
    const gun = createWeaponItem('service_pistol', 'christian')!;
    sim.bankLoot(gun);
    const committed = vi.fn(), menuSave = vi.fn(() => false);
    const panel = harness(openCharacterInventory(parent, p, 'christian', sim.pack, 'Quartermaster', menuSave, vi.fn(), vi.fn(), 0, inventory.context(), {
      equip: (uid, slot) => inventory.equipWeapon(p, 'christian', uid, slot), unequip: uid => inventory.unequipWeapon(p, 'christian', uid),
    }, undefined, { onCommitted: committed }));
    const pack = sim.pack, before = structuredClone(p);
    button(page(panel, 5), 'Buy Reinforced Work Wraps').action();
    expect(p).toEqual(before); expect(sim.pack).toBe(pack);
    full = true;
    button(page(panel, 0), 'weapon-equip-' + gun.uid + '-0').action();
    expect(sim.player.spoils[0]).toBeNull(); expect(p).toEqual(before);
    full = false;
    button(page(panel, 0), 'weapon-equip-' + gun.uid + '-0').action();
    expect(sim.player.spoils[0]?.inventoryUid).toBe(gun.uid);
    const equipped = structuredClone(p); full = true;
    button(page(panel, 0), 'Unequip ' + gun.name).action();
    expect(sim.player.spoils[0]?.inventoryUid).toBe(gun.uid); expect(p).toEqual(equipped);
    expect(committed).toHaveBeenCalledOnce(); expect(menuSave).toHaveBeenCalledOnce();
    button(page(panel, 0), 'Sell ' + gun.name).action();
    expect(p).toEqual(equipped); expect(sim.pack[0]).toBe(gun);
  });
  it('keeps Copy Hall stock, ownership, listings and purses consistent on declined trades', () => {
    const p = newProfile(); p.rank = 40; p.silver = 100000; p.heroes.christian.silver = 200;
    const item = gear('storm-born', { rarity: 'mythic', owner: 'christian' });
    p.stash.push(item); p.equipped.christian.hands = item.uid;
    const save = vi.fn(() => false);
    const ctx: StationCtx = { ui: parent, audio: { play: vi.fn() } as unknown as StationCtx['audio'], profile: p,
      save, onClose: vi.fn(), play: vi.fn(), replace: vi.fn() };
    const panel = harness(openStation('exchange', ctx));
    const before = structuredClone(p);
    button(page(panel, 0), p.market.stock[0].name).action(); expect(p).toEqual(before);
    button(page(panel, 1), 'horde-supply-work-wrap').action(); expect(p).toEqual(before);
    expect(button(page(panel, 2), item.name).disabled).toBe(true);
    button(page(panel, 3), 'List ' + item.name).action(); expect(p).toEqual(before);
    button(page(panel, 3), 'Confirm · List').action(); expect(p).toEqual(before);
    expect(save).toHaveBeenCalledTimes(3); expect(text(page(panel, 3))).toContain('Could not save');
  });
  function archive() {
    const entries = new Map<string, string>();
    let full = false;
    const store = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { if (full) throw new Error('Storage full'); entries.set(key, value); },
    };
    const p = newProfile(1); p.heroes.christian.silver = 110;
    saveProfile(p, store);
    full = true;
    const play = vi.fn(), resume = vi.fn(), sound = vi.fn();
    let menu: MenuPanel | undefined;
    const recover = vi.fn((retry: () => boolean) => {
      menu?.close();
      saveRecovery(parent, [p], retry, resume, panel => { menu = panel; }, sound);
    });
    const saves = archiveSaves(() => saveProfile(p, store), recover);
    const ctx: StationCtx = { ui: parent, audio: { play: sound } as unknown as StationCtx['audio'], profile: p,
      save: saves.save, onClose: resume, play, replace: vi.fn() };
    return { p, saves, recover, resume, play, sound, freeSpace: () => { full = false; },
      stored: () => loadSaveSlots(store).profiles[0]!,
      open: (id: 'kit' | 'doors' | 'board') => harness(menu = openStation(id, ctx)), current: () => harness(menu!) };
  }

  it('restores reversible purchases and choices so an unrelated later save cannot commit them', async () => {
    const f = archive(), { p, saves, sound } = f, initial = carryCapacity(p);
    const inventory = harness(openCharacterInventory(parent, p, 'christian', [], undefined, saves.save, vi.fn(), sound));
    button(page(inventory, 0), 'carry-capacity-upgrade').action();
    expect(text(page(inventory, 0))).toContain('No Gold was spent');
    button(page(inventory, 5), 'silver-exchange-10').action();
    expect(text(page(inventory, 5))).toContain('Both balances were restored');
    const profile = harness(openProfileMenu(parent, p, saves.save, vi.fn(), sound));
    button(page(profile, 4), 'silver-exchange-all').action();
    button(page(profile, 4), 'silver-exchange-confirm').action();
    expect(text(page(profile, 4))).toContain('Both balances were restored');
    const kit = f.open('kit'), purse = () => kit.options.tabs.find(t => t.name === 'Character purses')!.items();
    button(purse(), HEROES.christian.name).action();
    expect(text(purse())).toContain('Both balances were restored');
    const doors = f.open('doors');
    for (const id of ['go-christian', 'horde-rule-disabled', 'horde-rule-confirm-disabled']) button(page(doors, 0), id).action();
    expect(text(page(doors, 0))).toContain('Your choice could not be saved');
    await Promise.resolve();
    expect(f.play).not.toHaveBeenCalled(); expect(f.recover).not.toHaveBeenCalled();
    expect(saves.pending).toBe(false);
    f.freeSpace(); expect(saves.save()).toBe(true);
    for (const check of [p, f.stored()]) {
      expect([check.silver, check.heroes.christian.silver, carryCapacity(check)]).toEqual([250, 110, initial]);
      expect(hordeFirearmRule(check)).toBeUndefined();
    }
    button(page(doors, 0), 'horde-rule-confirm-disabled').action();
    expect(f.play).toHaveBeenCalledOnce(); expect(hordeFirearmRule(f.stored())).toBe('disabled');
  });

  it('lets Notice Board construction finish before showing one blocking save retry panel', async () => {
    const f = archive(); f.p.silver += 7;
    const board = f.open('board');
    expect(f.saves.pending).toBe(true); expect(f.saves.save()).toBe(false);
    await Promise.resolve();
    expect(f.current()).not.toBe(board); expect(f.current().options.id).toBe('save-recovery');
    const retry = button(page(f.current(), 0), 'retry-save');
    retry.action();
    expect(f.resume).not.toHaveBeenCalled(); expect(f.stored().silver).toBe(250);
    f.freeSpace(); expect(f.saves.save()).toBe(false);
    retry.action();
    expect(f.saves.pending).toBe(false); expect(f.recover).toHaveBeenCalledOnce();
    expect(f.resume).toHaveBeenCalledOnce(); expect(f.stored().silver).toBe(257);
    expect(f.saves.save()).toBe(true);
  });
});

describe('Archive run preparation and Forge', () => {
  function station(id: 'doors' | 'vault', p: ReturnType<typeof newProfile>) {
    const play = vi.fn(), save = vi.fn();
    const ctx: StationCtx = { ui: parent, audio: { play: vi.fn() } as unknown as StationCtx['audio'], profile: p, save, onClose: vi.fn(), play, replace: vi.fn() };
    return { panel: harness(openStation(id, ctx)), play, save };
  }

  it('omits the firearm from starting kit and requires confirmation when gear overflows', () => {
    const p = newProfile();
    p.hordeFirearms = 'enabled';
    for (const [index, slot] of EQUIP_SLOTS.entries()) {
      const it = gear(`kit-${index}`, { slot: slotOf(slot), owner: 'christian' });
      p.stash.push(it); p.equipped.christian[slot] = it.uid;
    }
    const pistol = createWeaponItem('service_pistol', 'christian')!, axe = createWeaponItem('axe_haft', 'christian')!;
    pistol.weapon!.heldSlot = 0; axe.weapon!.heldSlot = 1; p.stash.push(pistol, axe);
    const carry = beginHordeRun(p, 'christian', { withdraw: [] });
    carry.items.push(...Array.from({ length: carryCapacity(p) - 7 }, (_, i) => gear(`prepared-${i}`, { owner: 'christian' })));
    const { panel, play } = station('doors', p), prepare = button(page(panel, 0), 'go-christian');
    expect(prepare.detail).not.toContain(pistol.name);
    expect(prepare.detail).toContain(axe.name);
    expect(prepare.detail).toContain(`0/${carryCapacity(p)} spaces free`);
    expect(prepare.detail).toContain('Archive: kit-6');
    prepare.action(); expect(play).not.toHaveBeenCalled();
    button(page(panel, 0), 'go-accept-carry').action();
    expect(play).toHaveBeenCalledWith('christian', 'warden');
  });

  it('requires explicit confirmation before permanently starting No Firearms Horde', () => {
    const p = newProfile();
    const { panel, play, save } = station('doors', p);
    const open = () => button(page(panel, 0), 'go-christian').action();
    const choose = () => button(page(panel, 0), 'horde-rule-disabled').action();
    open();
    expect(text(page(panel, 0))).toContain('every character in this save during Horde');
    expect(button(page(panel, 0), 'horde-rule-disabled').detail).toContain('Spend your own Valor');
    choose(); panel.options.onBack!();
    button(page(panel, 0), 'horde-rule-back').action();
    expect(hordeFirearmRule(p)).toBeUndefined();
    expect(save).not.toHaveBeenCalled(); expect(play).not.toHaveBeenCalled();
    open(); choose();
    expect(button(page(panel, 0), 'horde-rule-change').label).toBe('Change choice');
    const confirm = button(page(panel, 0), 'horde-rule-confirm-disabled').action;
    confirm(); confirm();
    expect(hordeFirearmRule(p)).toBe('disabled');
    expect(save).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledExactlyOnceWith('christian', 'warden');
  });

  it('keeps the rules prompt open and the save unlocked after a write error', () => {
    const p = newProfile();
    const { panel, play, save } = station('doors', p);
    save.mockImplementationOnce(() => { throw new Error('Storage unavailable'); });
    button(page(panel, 0), 'go-christian').action();
    button(page(panel, 0), 'horde-rule-enabled').action();
    button(page(panel, 0), 'horde-rule-confirm-enabled').action();
    expect(text(page(panel, 0))).toContain('Your choice could not be saved');
    expect(hordeFirearmRule(p)).toBeUndefined();
    expect(play).not.toHaveBeenCalled();
    button(page(panel, 0), 'horde-rule-confirm-enabled').action();
    expect(hordeFirearmRule(p)).toBe('enabled');
    expect(play).toHaveBeenCalledExactlyOnceWith('christian', 'warden');
  });

  it('shows permanent Horde rules on Profile and allows Standard guests on a No Firearms host', () => {
    const standard = newProfile(), noFirearms = newProfile();
    standard.hordeFirearms = 'enabled'; noFirearms.hordeFirearms = 'disabled';
    expect(text(page(profile(noFirearms).panel, 0))).toContain('Horde · No Firearms');
    expect(hordeCoopDenial('enabled', noFirearms)).toBe(HORDE_COOP_RESTRICTED);
    expect(hordeCoopDenial('disabled', standard)).toBeUndefined();
    expect(hordeFirearmRule(standard)).toBe('enabled');
  });

  it('offers a real temper instead of an item-level upgrade on weapons and skips empty gear', () => {
    const p = newProfile(); p.rank = 8; p.silver = 1000; p.dust = 25;
    const pistol = createWeaponItem('service_pistol', 'christian')!;
    const empty = gear('empty');
    const gloves = gear('affixed', { affixes: [{ id: 'meleeDmg', v: .1 }] });
    p.stash.push(pistol, empty, gloves);
    const { panel } = station('vault', p), rows = page(panel, 0);
    expect(rows.some(row => row.kind === 'button' && (row.id === `upgrade-${pistol.uid}` || row.id === 'upgrade-empty'))).toBe(false);
    const upgrade = button(rows, 'upgrade-affixed');
    expect(upgrade.detail).toContain('Affix strength 100% → 125%');
    upgrade.action(); expect(gloves.level).toBe(3);
    const temper = button(page(panel, 0), `temper-${pistol.uid}`);
    expect(temper.detail).toContain('Weapon damage ×1 → ×2');
    temper.action(); expect(pistol.weapon!.tier).toBe(1);
    expect(pistol.level).toBe(0);
  });
});

describe('paused Horde Archive Bank', () => {
  it('appends a discoverable bank tab and leaves Archive/Campaign tab indices intact', () => {
    const p = newProfile(), session = beginHordeRun(p, 'christian', { withdraw: [] });
    p.stash.push(gear('banked', { owner: 'christian' }), gear('other-owner', { owner: 'natalie' }), gear('legacy'));
    grantCampaignItem(p, 'christian', gear('story'), { mission: 1, scene: 0, beat: 0 });
    const before = structuredClone(p), archive = character(p), story = character(p, 'christian', undefined, 6, [], { mode: 'campaign' });
    const { panel, save } = character(p, 'christian', undefined, ARCHIVE_BANK_TAB, [], { mode: 'horde', runId: session.runId });
    expect(panel.options.tabs.slice(0, 6).map(t => t.name)).toEqual(archive.panel.options.tabs.map(t => t.name));
    expect(panel.options.tabs[ARCHIVE_BANK_TAB].name).toBe('Archive Bank'); expect(panel.tab).toBe(ARCHIVE_BANK_TAB);
    expect(story.panel.options.tabs).toHaveLength(6); expect(story.panel.tab).toBe(0);
    expect(text(panel.items)).toContain('banked'); expect(text(panel.items)).toContain('legacy');
    expect(text(panel.items)).not.toContain('other-owner'); expect(text(panel.items)).not.toContain('story ·');
    button(page(panel, 0), 'character-archive-bank').action(); expect(panel.tab).toBe(ARCHIVE_BANK_TAB);
    expect(p).toEqual(before); expect(save).not.toHaveBeenCalled();
  });
  it.each([1, 15, 30])('counts equipped gear at rank %i, rejects full carry, and deposits without losing items', rank => {
    const p = newProfile(); p.rank = rank; const capacity = carryCapacity(p);
    p.stash = Array.from({ length: capacity + 1 }, (_, i) => gear(`bank-${i}`, { owner: 'christian' }));
    p.equipped.christian.hands = 'bank-0'; const session = beginHordeRun(p, 'christian');
    session.items.push(...p.stash.splice(0, capacity - 2));
    const { panel, save, sound } = character(p, 'christian', undefined, ARCHIVE_BANK_TAB, session.items, { mode: 'horde', runId: session.runId });
    const staleWithdraw = button(panel.items, `bank-transfer-bank-${capacity}`);
    button(page(panel, ARCHIVE_BANK_TAB), `bank-transfer-bank-${capacity - 1}`).action();
    expect(text(page(panel, ARCHIVE_BANK_TAB))).toContain(`${capacity.toLocaleString()} / ${capacity.toLocaleString()} carried items`);
    expect(button(page(panel, ARCHIVE_BANK_TAB), `bank-transfer-bank-${capacity}`).disabled).toBe(true);
    const full = structuredClone(p), saves = save.mock.calls.length; staleWithdraw.action();
    expect(p).toEqual(full); expect(save).toHaveBeenCalledTimes(saves); expect(sound).toHaveBeenCalledWith('ui.error');
    const staleDeposit = button(page(panel, 0), 'bank-transfer-bank-0'); staleDeposit.action();
    expect(p.equipped.christian.hands).toBeUndefined(); expect(p.stash.some(it => it.uid === 'bank-0')).toBe(true);
    const deposited = structuredClone(p); staleDeposit.action(); expect(p).toEqual(deposited);
    button(page(panel, ARCHIVE_BANK_TAB), `bank-transfer-bank-${capacity}`).action();
    expect(hordeCarryItems(p, 'christian')).toHaveLength(capacity);
    expect(new Set([...p.stash, ...session.items].map(it => it.uid)).size).toBe(capacity + 1);
  });
  it.each(['absent', 'ended', 'replacement', 'missing-id'] as const)('never prepares a run from a %s Horde menu', state => {
    const p = newProfile(); p.stash.push(gear('kept', { owner: 'christian' }));
    const session = state === 'absent' || state === 'missing-id' ? undefined : beginHordeRun(p, 'christian', { runId: 'original', withdraw: [] });
    const { panel, save } = character(p, 'christian', undefined, ARCHIVE_BANK_TAB, [], { mode: 'horde', runId: state === 'missing-id' ? undefined : 'original' });
    const stale = button(panel.items, 'bank-transfer-kept');
    if (session) endHordeRun(p, 'christian', session.runId);
    if (state === 'replacement' || state === 'missing-id') beginHordeRun(p, 'christian', { runId: 'new-run', withdraw: [] });
    const before = structuredClone(p); stale.action();
    expect(p).toEqual(before); expect(save).not.toHaveBeenCalled();
    expect(button(page(panel, ARCHIVE_BANK_TAB), 'bank-transfer-kept').disabled).toBe(true);
  });
  it('keeps Archive prepare-run transfers and guards stale training actions', () => {
    const p = newProfile(); p.stash.push(gear('prepared', { owner: 'christian' }));
    const archive = character(p); button(page(archive.panel, 0), 'bank-transfer-prepared').action();
    expect(p.inventory.horde.christian?.started).toBe(false); expect(hordeCarryItems(p, 'christian')[0].uid).toBe('prepared');
    p.stash.push(gear('training-bank', { owner: 'christian' }));
    const { panel, save } = character(p, 'christian', undefined, ARCHIVE_BANK_TAB, [], { mode: 'horde', training: true, runId: p.inventory.horde.christian!.runId });
    const before = structuredClone(p);
    for (const id of ['prepared', 'training-bank']) { const action = button(panel.items, `bank-transfer-${id}`); expect(action.disabled).toBe(true); action.action(); }
    expect(p).toEqual(before); expect(save).not.toHaveBeenCalled();
  });
  it('requires the live adapter for a started Horde run and rejects a replaced carry array', () => {
    const p = newProfile(), gun = createWeaponItem('service_pistol', 'christian')!;
    gun.weapon!.heldSlot = 0; p.stash.push(gun);
    const inventory = new GameplayInventory({ profile: p, hero: 'christian', save: () => {} });
    const sim = new Sim({ hero: 'christian', ...inventory.options() }); inventory.bind(sim);
    const missing = character(p, 'christian', undefined, ARCHIVE_BANK_TAB, sim.pack, inventory.context());
    const action = button(missing.panel.items, `bank-transfer-${gun.uid}`), before = structuredClone(p);
    expect(action.disabled).toBe(true); action.action(); expect(p).toEqual(before); expect(missing.save).not.toHaveBeenCalled();
    const prepared = newProfile(); prepared.stash.push(gear('bank')); beginHordeRun(prepared, 'christian', { runId: 'array', withdraw: [] });
    const ui = character(prepared, 'christian', undefined, ARCHIVE_BANK_TAB, [], { mode: 'horde', runId: 'array' });
    const stale = button(ui.panel.items, 'bank-transfer-bank'); prepared.inventory.horde.christian!.items = [];
    const replaced = structuredClone(prepared); stale.action(); expect(prepared).toEqual(replaced); expect(ui.save).not.toHaveBeenCalled();
  });
  it('snapshots actual held firearm state before a live UI deposit, and refreshes equipment bonuses', () => {
    const p = newProfile(), gun = createWeaponItem('service_pistol', 'christian')!;
    gun.weapon!.heldSlot = 0; p.stash.push(gun, gear('gloves', { owner: 'christian', affixes: [{ id: 'dmgMul', v: .25 }] }));
    p.equipped.christian.hands = 'gloves';
    const inventory = new GameplayInventory({ profile: p, hero: 'christian', save: () => {} });
    const sim = new Sim({ hero: 'christian', ...inventory.options() }); inventory.bind(sim);
    expect(sim.player.spoils[0]).toBeNull();
    expect(inventory.transferBankItem(p, 'christian', gun.uid, 'withdraw', inventory.runId).ok).toBe(true);
    expect(inventory.equipWeapon(p, 'christian', gun.uid, 0)).toBe(true);
    const changed = vi.fn(() => { inventory.refreshWeaponSelection(p); Object.assign(sim.opts, inventory.options()); sim.refreshHeroAttributes(); });
    const panel = harness(openCharacterInventory(parent, p, 'christian', sim.pack, undefined, changed, vi.fn(), vi.fn(), ARCHIVE_BANK_TAB, inventory.context(), {
      equip: (uid, slot) => inventory.equipWeapon(p, 'christian', uid, slot), unequip: uid => inventory.unequipWeapon(p, 'christian', uid),
    }, {
      withdraw: uid => inventory.transferBankItem(p, 'christian', uid, 'withdraw', inventory.runId),
      deposit: uid => inventory.transferBankItem(p, 'christian', uid, 'deposit', inventory.runId),
    }));
    Object.assign(sim.player.spoils[0]!.gun!, { mag: 0, reserve: 2, reloadT: .4, reloadDur: 1, reloadEmpty: true });
    sim.player.spoils[0]!.durability = 37; sim.player.spoils[0]!.tier = 2;
    button(panel.items, `bank-transfer-${gun.uid}`).action();
    expect(p.stash.find(it => it.uid === gun.uid)).toBe(gun);
    expect(gun.weapon).toMatchObject({ durability: 37, tier: 2, gun: { mag: 0, reserve: 2, reloadT: .4 } });
    expect(gun.weapon!.heldSlot).toBeUndefined(); expect(sim.player.spoils).toEqual([null, null]);
    expect(sim.opts.persistentBonus.dmgMul).toBe(1.25);
    button(page(panel, ARCHIVE_BANK_TAB), 'bank-transfer-gloves').action();
    expect(sim.opts.persistentBonus.dmgMul).toBe(1); expect(p.equipped.christian.hands).toBeUndefined();
    button(page(panel, ARCHIVE_BANK_TAB), `bank-transfer-${gun.uid}`).action();
    expect(sim.player.spoils).toEqual([null, null]);
    button(page(panel, 0), `weapon-equip-${gun.uid}-0`).action();
    expect(sim.player.spoils[0]).toMatchObject({ durability: 37, tier: 2, gun: { mag: 0, reserve: 2, reloadT: .4 } });
    inventory.syncWeapons(); expect(sim.pack.filter(it => it.uid === gun.uid)).toHaveLength(1); expect(changed).toHaveBeenCalledTimes(4);
  });
});

describe('physical weapon and authored sale controls', () => {
  it('holds prepared melee weapons in Archive and explains the spawn restriction on firearms', () => {
    const p = newProfile(), staff = createWeaponItem('pilgrim_staff', 'christian', { uid: 'staff' })!;
    p.stash.push(staff, createWeaponItem('service_pistol', 'christian', { uid: 'pistol' })!);
    beginHordeRun(p, 'christian', { withdraw: ['staff'] });
    const { panel, save } = character(p);
    button(page(panel, 0), 'weapon-equip-staff-0').action();
    expect(staff.weapon!.heldSlot).toBe(0); expect(save).toHaveBeenCalledOnce();
    for (const control of ['weapon-equip-pistol-1', 'bank-transfer-pistol']) {
      const gun = button(page(panel, 0), control);
      expect(gun.disabled).toBe(true); expect(gun.hint).toMatch(/bank at spawn/i); gun.action();
    }
    expect(save).toHaveBeenCalledOnce();
  });
  it('inspects legacy gear with missing affixes without losing the original record', () => {
    const raw = { uid: 'old', name: 'Old gloves', slot: 'hands', rarity: 'common', ilvl: 1, level: 0, rerolls: 0 };
    const p = migrate({ stash: [raw] }), { panel } = character(p);
    expect(text(page(panel, 0))).toContain('Repaired bonuses');
    expect(p.stash[0].affixes).toEqual([]);
    expect(JSON.parse(p.stash[0].recovery!.original)).toEqual(raw);
    expect(migrate(p).stash[0]).toEqual(p.stash[0]);
  });
  it('uses the production weapon callbacks to select two counted items without refilling ammo or duplicating them', () => {
    const p = newProfile(), inventory = new GameplayInventory({ profile: p, hero: 'christian', save: () => {} });
    const sim = new Sim({ hero: 'christian', ...inventory.options() }); inventory.bind(sim);
    const gun = createWeaponItem('service_pistol', 'christian')!, staff = createWeaponItem('pilgrim_staff', 'christian')!;
    gun.weapon!.gun!.mag = 1; gun.weapon!.gun!.reserve = 3; gun.weapon!.durability = 35;
    sim.bankLoot(gun); sim.bankLoot(staff);
    const panel = harness(openCharacterInventory(parent, p, 'christian', sim.pack, undefined, () => {}, () => {}, () => {}, 0, inventory.context(), {
      equip: (uid, slot) => inventory.equipWeapon(p, 'christian', uid, slot), unequip: uid => inventory.unequipWeapon(p, 'christian', uid),
    }));
    button(page(panel, 0), `weapon-equip-${gun.uid}-0`).action(); button(page(panel, 0), `weapon-equip-${staff.uid}-1`).action();
    expect(sim.player.spoils.map(s => s?.inventoryUid)).toEqual([gun.uid, staff.uid]); expect(sim.pack).toHaveLength(2);
    expect(text(page(panel, 0))).toContain(`2 / ${carryCapacity(p).toLocaleString()} carried items`); expect(text(page(panel, 0))).toContain('magazine 1, reserve 3');
    button(page(panel, 0), `Unequip ${gun.name}`).action(); button(page(panel, 0), `weapon-equip-${gun.uid}-0`).action();
    expect(sim.player.spoils[0]!.gun).toMatchObject({ mag: 1, reserve: 3 }); expect(sim.player.spoils[0]!.durability).toBe(35);
    expect(new Set(sim.pack.map(i => i.uid)).size).toBe(2); expect(p.stash).toEqual([]);
  });
  it('discloses a zero-Silver essential resale and removes it without increasing either per-hero purse', () => {
    const p = newProfile(), point = { mission: 1, scene: 0, beat: 3 }, context = { mode: 'campaign' as const, point };
    const item = gear('credited-essential', { owner: 'christian', campaign: { mission: 1, reward: 'credited-essential', essential: true } });
    grantCampaignItem(p, 'christian', item, point); const story = campaignInventory(p, 'christian'); story.silver = 41; story.canonicalSilver = 41; story.saleCredits['1:credited-essential'] = true;
    p.heroes.christian.silver = 77;
    const { panel } = character(p, 'christian', 'Story merchant', 0, [], context);
    expect(text(page(panel, 0))).toContain('Sell credited-essential · 0 Silver · no remaining story sale credit');
    button(page(panel, 0), 'Sell credited-essential').action();
    expect(text(panel.items)).toContain('canonical Silver once per character');
    button(panel.items, 'Sell anyway · 0 Silver').action();
    expect(story.items).toEqual([]); expect(story.silver).toBe(41); expect(story.canonicalSilver).toBe(41);
    expect(p.heroes.christian.silver).toBe(77); expect(campaignInventory(p, 'natalie').silver).toBe(0); expect(p.silver).toBe(250);
  });
});

describe('character menu navigation and progression', () => {
  it('shows the guest’s temporary Campaign Silver, solo balance and shared Valor without mixing purses', () => {
    const p = newProfile(), point = { mission: 2, scene: 10, beat: 1 };
    p.heroes.natalie.silver = 47;
    p.inventory.campaign.natalie.canonicalSilver = 312;
    beginCampaignGuestSession(p, 2, point);
    campaignInventory(p, 'natalie').silver = 14;
    const panel = harness(openCharacterInventory(parent, p, 'natalie', [], undefined, vi.fn(), vi.fn(), vi.fn(), 0,
      { mode: 'campaign', point }, undefined, undefined, { ownerLabel: 'P2', valor: { amount: 725, name: 'Party Valor' } }));
    expect(nodeText(summary(panel))).toContain('47 Horde Silver · 14 Campaign Silver (guest) · 250 Profile Gold · 725 Party Valor');
    expect(nodeText(summary(panel))).toContain('Ongoing Campaign balance · 312 Silver');
    expect(text(page(panel, 5))).toContain('Guest purse · temporary');
    expect(text(page(panel, 5))).not.toContain('Replay purse');
  });
  it('keeps the legacy call and the six public tab indices', () => {
    const f = character();
    expect(f.panel.options.tabs.map(t => t.name)).toEqual(['Inventory', 'Spellbook', 'Combat Moves', 'Character Level / Training', 'Skills', 'Purse / Shop']);
    expect(f.panel.tab).toBe(0);
    const legacy = harness(openCharacterInventory(parent, f.p, f.hero, [], undefined, f.save, f.close, f.sound));
    expect(legacy.tab).toBe(0);
    expect(legacy.options.onBack).toBeDefined();
    legacy.options.onBack!(); expect(f.close).toHaveBeenCalledOnce();
  });
  it.each([1, 2, 3, 4, 5])('opens initialTab %i directly', tab => {
    const { panel } = character(newProfile(1), 'christian', undefined, tab);
    expect(panel.tab).toBe(tab); expect(panel.setTab).toHaveBeenCalledWith(tab);
  });
  it.each([-1, 6, 1.5, NaN, Infinity])('uses Inventory for invalid initialTab %s', tab => {
    const { panel } = character(newProfile(1), 'christian', undefined, tab);
    expect(panel.tab).toBe(0); expect(panel.setTab).not.toHaveBeenCalled();
  });
  it('links Training with setTab(3) and keeps character Silver visible', () => {
    const p = newProfile(1); p.heroes.christian.silver = 43; p.heroes.christian.xp = 250;
    const { panel } = character(p);
    button(page(panel, 0), 'character-training').action();
    expect(panel.tab).toBe(3);
    expect(nodeText(summary(panel))).toContain('43 Horde Silver · 0 Campaign Silver · 250 Profile Gold · No active run');
    expect(summary(panel).children[0].children[2]).toMatchObject({ tag: 'progress', value: 250, max: 500 });
  });
  it('spends one earned training point and guards repeated or stale actions', () => {
    const p = newProfile(1); p.heroes.christian.attributePoints = 1;
    const { panel, save } = character(p, 'christian', undefined, 3);
    const vitality = button(page(panel, 3), 'attribute-hp');
    vitality.action(); vitality.action();
    expect(p.heroes.christian.attributes.hp).toBe(1); expect(p.heroes.christian.attributePoints).toBe(0);
    expect(save).toHaveBeenCalledOnce();
    expect(button(page(panel, 3), 'attribute-hp').disabled).toBe(true);
    expect(text(page(panel, 3))).toContain('Vitality +8% health');
  });
  it('shows character Mastery at low Warden Rank and the final cap', () => {
    const p = newProfile(1); p.heroes.christian.level = 5;
    const { panel } = character(p, 'christian', undefined, 3);
    expect(text(page(panel, 3))).toContain('Mastery grows with this character’s play up to level 30');
    expect(summary(panel).children[0].children[2]).toMatchObject({ value: 0, max: masteryXpToNext(5) });
    p.rank = 60; p.heroes.christian.level = 30;
    expect(text(page(panel, 3))).toContain('Maximum character level 30 reached');
  });
  it('uses hero Marks and Mastery, with prerequisite and capstone guards', () => {
    const p = newProfile(1); p.heroes.christian.marks = 20;
    const { panel, save } = character(p, 'christian', undefined, 4);
    const nodes = nodesFor('christian'), first = nodes.find(n => n.branch === 0 && n.tier === 1)!;
    const second = nodes.find(n => n.branch === 0 && n.tier === 2)!;
    const firstButton = button(page(panel, 4), `character-skill-${first.id}`);
    expect(firstButton.disabled).toBe(true); firstButton.action(); expect(save).not.toHaveBeenCalled();
    p.heroes.christian.level = 5;
    const secondButton = button(page(panel, 4), `character-skill-${second.id}`);
    expect(secondButton.disabled).toBe(true); secondButton.action(); expect(save).not.toHaveBeenCalled();
    firstButton.action(); firstButton.action(); secondButton.action();
    expect(p.heroes.christian.nodes).toEqual([first.id, second.id]);
    expect(p.heroes.christian.marks).toBe(20 - first.cost - second.cost);
    expect(p.silver).toBe(250); expect(save).toHaveBeenCalledTimes(2);
    p.heroes.christian.level = 20; p.heroes.christian.nodes.push(nodes.find(n => n.tier === 4)!.id);
    const caps = nodes.filter(n => n.tier === 5);
    button(page(panel, 4), `character-skill-${caps[0].id}`).action();
    const other = button(page(panel, 4), `character-skill-${caps[1].id}`);
    expect(other.disabled).toBe(true); other.action();
    expect(p.heroes.christian.nodes.filter(id => id.includes('_cap'))).toEqual([caps[0].id]);
  });
});

describe('character inventory and purse', () => {
  it('persists a permanent carry purchase once and restores both Gold and capacity if saving throws', () => {
    const { p, panel, save } = character();
    const initial = carryCapacity(p), gold = p.silver, upgrade = button(page(panel, 0), 'carry-capacity-upgrade');
    save.mockImplementationOnce(() => { throw new Error('storage full'); });
    upgrade.action();
    expect(p.silver).toBe(gold); expect(carryCapacity(p)).toBe(initial);
    expect(text(page(panel, 0))).toContain('No Gold was spent');
    upgrade.action();
    expect(p.silver).toBe(gold - 200); expect(carryCapacity(p)).toBe(initial + 100);
    expect(save).toHaveBeenCalledTimes(2);
    const training = character(p, 'christian', undefined, 0, [], { mode: 'horde', training: true });
    expect(page(training.panel, 0).some(row => row.kind === 'button' && row.id === 'carry-capacity-upgrade')).toBe(false);
  });
  it('isolates owners, deduplicates gear, and transfers carried items before equipping', () => {
    const p = newProfile(1), shared = gear('shared'), owned = gear('mine', { owner: 'christian' }), foreign = gear('foreign', { owner: 'natalie' });
    p.stash.push(shared, owned, foreign);
    const carried = gear('carried', { owner: 'christian' });
    const { panel, pack, save } = character(p, 'christian', undefined, 0, [carried, owned]);
    expect(text(page(panel, 0))).not.toContain('foreign');
    expect(page(panel, 0).filter(it => it.label === 'Equip mine')).toHaveLength(1);
    button(page(panel, 0), 'Equip carried').action();
    expect(p.equipped.christian.hands).toBe(carried.uid); expect(p.stash).toContain(carried);
    expect(pack).not.toContain(carried); expect(save).toHaveBeenCalledOnce();
    button(page(panel, 0), 'Unequip carried').action(); expect(p.equipped.christian.hands).toBeUndefined();
  });
  it('guards hero attunement for both relic slots even if a disabled action is called', () => {
    const p = newProfile(1); p.stash.push(gear('wrong relic', { slot: 'relic', hero: 'natalie' }));
    const { panel, save } = character(p);
    const actions = page(panel, 0).filter(it => it.kind === 'button' && it.label.startsWith('Equip wrong relic')) as Extract<Item, { kind: 'button' }>[];
    expect(actions).toHaveLength(2); actions.forEach(a => { expect(a.disabled).toBe(true); a.action(); });
    expect(p.equipped.christian).toEqual({}); expect(save).not.toHaveBeenCalled();
  });
  it('supports both relic slots without equipping the same UID twice', () => {
    const p = newProfile(1); p.stash.push(gear('token', { slot: 'relic', owner: 'christian' }));
    const { panel } = character(p);
    button(page(panel, 0), 'Equip token').action();
    button(page(panel, 0), 'Equip token in relic slot 2').action();
    expect(p.equipped.christian).toEqual({ relic2: 'token' });
  });
  it('requires a vendor and explicit confirmation for an essential campaign sale', () => {
    const p = newProfile(1), item = gear('story', { owner: 'christian', campaign: { mission: 2, reward: 'story', essential: true } });
    const context: InventoryContext = { mode: 'campaign', point: { mission: 2, scene: 8, beat: 0 } }, story = campaignInventory(p, 'christian');
    grantCampaignItem(p, 'christian', item, context.point!); story.equipped.hands = item.uid;
    expect(page(character(p, 'christian', undefined, 0, [], context).panel, 0).some(it => it.label.startsWith('Sell '))).toBe(false);
    const { panel, save, close } = character(p, 'christian', 'London market', 0, [], context);
    button(page(panel, 0), 'Sell story').action();
    expect(text(page(panel, 0))).toContain('replaying Mission 02'); expect(story.items).toContain(item); expect(save).not.toHaveBeenCalled();
    panel.options.onBack!(); expect(close).not.toHaveBeenCalled(); expect(story.items).toContain(item);
    button(page(panel, 0), 'Sell story').action(); button(page(panel, 0), 'Keep the item').action();
    expect(story.items).toContain(item);
    button(page(panel, 0), 'Sell story').action(); const confirm = button(page(panel, 0), 'Sell anyway'); confirm.action(); confirm.action();
    expect(story.items).not.toContain(item); expect(story.equipped.hands).toBeUndefined();
    expect(story.silver).toBe(Math.max(1, Math.round(baseValue(item) * .25))); expect(p.heroes.christian.silver).toBe(0);
    expect(p.silver).toBe(250); expect(save).toHaveBeenCalledOnce();
  });
  it('rechecks ownership if an item changes while the sale warning is open', () => {
    const p = newProfile(1), item = gear('story', { campaign: { mission: 1, reward: 'story', essential: true } }), context: InventoryContext = { mode: 'campaign', point: { mission: 1, scene: 0, beat: 0 } };
    grantCampaignItem(p, 'christian', item, context.point!);
    const { panel, save } = character(p, 'christian', 'merchant', 0, [], context);
    button(page(panel, 0), 'Sell story').action(); const confirm = button(page(panel, 0), 'Sell anyway');
    item.owner = 'natalie'; confirm.action();
    expect(campaignInventory(p, 'christian').items).toContain(item); expect(p.heroes.christian.silver).toBe(0); expect(save).not.toHaveBeenCalled();
  });
  it('buys only for the selected campaign purse and keeps Horde exchange separate', () => {
    const p = newProfile(1); p.heroes.christian.silver = 35; p.heroes.natalie.silver = 999;
    const story = campaignInventory(p, 'christian'); story.silver = 35;
    const { panel, save } = character(p, 'christian', 'merchant', 5, [], { mode: 'campaign', point: { mission: 1, scene: 0, beat: 0 } });
    button(page(panel, 5), 'Buy Reinforced Work Wraps').action();
    expect(story.items[0].owner).toBe('christian'); expect(story.silver).toBe(15); expect(p.stash).toEqual([]);
    expect(page(panel, 5).some(it => it.label.startsWith('Convert'))).toBe(false); expect(p.heroes.christian.silver).toBe(35); expect(save).toHaveBeenCalledOnce();
    expect(p.heroes.natalie.silver).toBe(999); expect(nodeText(summary(panel))).toContain('35 Horde Silver · 15 Campaign Silver');
    const archive = character(p, 'christian', undefined, 5).panel;
    button(page(archive, 5), 'Convert all').action();
    button(page(archive, 5), 'silver-exchange-confirm').action(); expect(p.silver).toBe(285); expect(p.heroes.christian.silver).toBe(0); expect(story.silver).toBe(15);
  });
  it('puts Campaign purchase comparisons on rows before the player can buy', () => {
    const p = newProfile(1);
    const { panel } = character(p, 'christian', 'merchant', 5, [], { mode: 'campaign', point: { mission: 3, scene: 0, beat: 0 } });
    const boots = button(page(panel, 5), 'Buy Crosswind Boots');
    expect(boots.disabled).toBe(true);
    expect(boots.detail).toBe('Need 65 more Campaign Silver. · Loadout max health 150 → 162 · Recover 50 stamina at rest 1.67s → 1.54s');
    expect(p.stash).toEqual([]);
  });
  it('retains all campaign shop locations', () => {
    expect(CAMPAIGN_SHOPS.map(s => s.cell)).toEqual(['tavern', 'ontario', 'basement', 'm2-medieval-city', 'm2-marches', 'm2-marches', 'm3-london', 'm3-london', 'm3-tavern']);
    expect(CAMPAIGN_SHOPS.filter(s => s.cell === 'm3-london').map(s => [s.x, s.z])).toEqual([[-49, -54], [47, -14]]);
  });
});

describe('character Spellbook and Combat Moves', () => {
  it.each(HERO_IDS)('uses only %s’s spell catalog and swaps Main/Alternate without spending currency', hero => {
    const { p, panel, save } = character(newProfile(1), hero, undefined, 1);
    const spells = spellCatalogFor(hero), before = structuredClone(p.heroes[hero]);
    expect(text(page(panel, 1))).toContain(spells[0].name);
    button(page(panel, 1), `spell-main-${spells[1].id}`).action();
    expect(combatLoadoutFor(p, hero).spells).toEqual({ main: spells[1].id, alternate: spells[0].id });
    expect(p.heroes[hero].marks).toBe(before.marks); expect(p.heroes[hero].silver).toBe(before.silver); expect(p.silver).toBe(250);
    expect(save).toHaveBeenCalledOnce();
    expect(button(page(panel, 1), `spell-main-${spells[1].id}`).disabled).toBe(true);
    button(page(panel, 1), `spell-alternate-${spells[1].id}`).action();
    expect(combatLoadoutFor(p, hero).spells).toEqual({ main: spells[0].id, alternate: spells[1].id });
    expect(save).toHaveBeenCalledTimes(2);
    if (hero === 'natalie') expect(text(page(panel, 1))).toContain('charged Radiance');
  });
  it('shows the signature feat and equips exactly one unlocked option in the Archive', () => {
    const p = newProfile(1), { panel, save } = character(p, 'natalie', undefined, 2);
    expect(text(page(panel, 2))).toContain('Signature feat · 0/6');
    expect(button(page(panel, 2), 'specialization-power').disabled).toBe(true);
    p.challenges.progress[signatureFeatId('natalie')] = 6;
    expect(text(page(panel, 2))).toContain('Signature feat · Complete');
    const power = button(page(panel, 2), 'specialization-power');
    expect(power.detail).toContain('25% more damage');
    power.action();
    expect(combatLoadoutFor(p, 'natalie').specialization).toBe('power');
    button(page(panel, 2), 'specialization-utility').action();
    expect(combatLoadoutFor(p, 'natalie').specialization).toBe('utility');
    expect(button(page(panel, 2), 'specialization-power').disabled).toBe(false);
    expect(save).toHaveBeenCalledTimes(2);
    const horde = character(p, 'natalie', undefined, 2, [], { mode: 'horde' });
    expect(button(page(horde.panel, 2), 'specialization-power').disabled).toBe(true);
  });
  it('guards character levels and Marks, then learns and equips exactly one technique', () => {
    const p = newProfile(1); p.heroes.christian.marks = 3;
    const { panel, save } = character(p, 'christian', undefined, 2);
    const moves = combatMoveCatalogFor('christian');
    const native = moves.find(m => m.id === 'christian:native')!, heavy = moves.find(m => m.id === 'christian:heavy')!;
    const combo = moves.find(m => m.id.startsWith('christian:combo:'))!;
    const learnHeavy = button(page(panel, 2), `move-buy-${heavy.id}`);
    expect(learnHeavy.disabled).toBe(true); learnHeavy.action(); expect(save).not.toHaveBeenCalled();
    p.heroes.christian.level = 3; learnHeavy.action(); learnHeavy.action();
    expect(p.heroes.christian.marks).toBe(2); expect(combatLoadoutFor(p, 'christian').move).toBe(native.id);
    button(page(panel, 2), `move-equip-${heavy.id}`).action();
    expect(combatLoadoutFor(p, 'christian').move).toBe(heavy.id);
    const learnCombo = button(page(panel, 2), `move-buy-${combo.id}`);
    expect(learnCombo.disabled).toBe(true); learnCombo.action(); expect(p.heroes.christian.marks).toBe(2);
    p.heroes.christian.level = 5; learnCombo.action(); button(page(panel, 2), `move-equip-${combo.id}`).action();
    expect(combatLoadoutFor(p, 'christian')).toMatchObject({ move: combo.id, ownedMoves: [heavy.id, combo.id] });
    expect(p.heroes.christian.marks).toBe(0); expect(p.silver).toBe(250);
    button(page(panel, 2), `move-equip-${native.id}`).action(); expect(combatLoadoutFor(p, 'christian').move).toBe(native.id);
  });
  it('prevents stale equip after a level change and displays the stamina tradeoff', () => {
    const p = newProfile(1); p.heroes.christian.level = 3;
    const { panel, save } = character(p, 'christian', undefined, 2);
    const heavy = combatMoveCatalogFor('christian').find(m => m.id === 'christian:heavy')!;
    button(page(panel, 2), `move-buy-${heavy.id}`).action();
    const equip = button(page(panel, 2), `move-equip-${heavy.id}`);
    p.heroes.christian.level = 1; equip.action();
    expect(combatLoadoutFor(p, 'christian').move).toBe('christian:native'); expect(save).toHaveBeenCalledOnce();
    expect(text(page(panel, 2))).toContain('+4 stamina'); expect(text(page(panel, 2))).toContain('Character Level 3');
  });
});

describe('player Profile menu', () => {
  it('returns MenuPanel with the five-argument entry point and links its pages', () => {
    const { panel, close } = profile();
    expect(panel.options.id).toBe('profile-menu'); expect(panel.options.tabs.map(t => t.name)).toEqual(['Profile Level', 'Shared Inventory', 'Wardens’ Arts', 'Unlocks / Progression', 'Ownership & Currency']);
    button(page(panel, 0), 'profile-inventory').action(); expect(panel.tab).toBe(1);
    button(page(panel, 0), 'profile-arts').action(); expect(panel.tab).toBe(2);
    panel.options.onBack!(); expect(close).toHaveBeenCalledOnce();
  });
  it('uses Warden Rank and profile Gold, never a character’s level or purse', () => {
    const p = newProfile(1); p.rank = 8; p.xp = 1200; p.silver = 2222; p.heroes.christian.level = 3; p.heroes.christian.silver = 9999;
    const { panel } = profile(p);
    expect(nodeText(summary(panel))).toContain('Profile Level 8 · Warden Rank');
    expect(nodeText(summary(panel))).toContain('2,222 Gold'); expect(nodeText(summary(panel))).not.toContain('9,999');
    expect(summary(panel).children[0].children[2]).toMatchObject({ value: 1200, max: wardenXpToNext(8) });
    p.rank = 60; expect(text(page(panel, 0))).toContain('Maximum Profile Level reached');
  });
  it('distinguishes the active character’s two purses from the profile and its lifetime record', () => {
    const p = newProfile(1); p.heroes.natalie.silver = 71; p.stats.savedValor = 2100;
    p.inventory.campaign.natalie.silver = 23; p.inventory.campaign.natalie.canonicalSilver = 92;
    const panel = harness(openProfileMenu(parent, p, vi.fn(), vi.fn(), vi.fn(), 'natalie', undefined,
      { campaign: true, valor: { name: 'Party Valor', amount: 301 } }));
    const wallet = panel.root.children.find(node => node.className === 'profile-character-wallet')!;
    expect(nodeText(wallet)).toContain('Natalie Gabler · 71 Horde Silver · 23 Campaign Silver · 301 Party Valor');
    expect(text(page(panel, 4))).toContain('Lifetime Horde Valor · 2,100');
  });
  it('displays the guest’s session purse without changing solo Campaign Silver', () => {
    const p = newProfile(1); p.inventory.campaign.natalie.silver = 850;
    beginCampaignGuestSession(p, 2, { mission: 2, scene: 1, beat: 0 });
    campaignInventory(p, 'natalie').silver = 117;
    const panel = harness(openProfileMenu(parent, p, vi.fn(), vi.fn(), vi.fn(), 'natalie', undefined, { campaign: true }));
    const wallet = panel.root.children.find(node => node.className === 'profile-character-wallet')!;
    expect(nodeText(wallet)).toContain('117 Campaign Silver (guest)');
    expect(p.inventory.campaign.natalie.silver).toBe(850);
  });
  it.each(['refused', 'thrown'])('refunds Wardens’ Arts after a %s save, then allows one clean retry', failure => {
    const p = newProfile(1); p.silver = 1000;
    let retry = false;
    const save = vi.fn(() => {
      if (retry) return true;
      if (failure === 'thrown') throw new Error('Write failed');
      return false;
    });
    const panel = harness(openProfileMenu(parent, p, save, vi.fn(), vi.fn()));
    const buy = () => button(page(panel, 2), 'profile-art-art_parry1');
    buy().action();
    expect(save).toHaveBeenCalledWith('rollback');
    expect(p.arts).toEqual([]); expect(p.silver).toBe(1000);
    expect(buy().detail).toContain('Gold was restored');
    retry = true; buy().action();
    expect(p.arts).toEqual(['art_parry1']); expect(p.silver).toBe(600);
    expect(buy().detail).toBeUndefined();
  });
  it('keeps character-owned gear out of Shared Inventory and labels separate owned counts', () => {
    const p = newProfile(1), shared = gear('archive accessory', { slot: 'relic' });
    p.stash.push(shared, shared, gear('Christian-private', { owner: 'christian' }), gear('Natalie-private', { owner: 'natalie' }));
    p.equipped.christian.relic1 = shared.uid; p.equipped.natalie.relic1 = shared.uid;
    p.equipped.christian.hands = 'Christian-private';
    const before = structuredClone(p), { panel, save } = profile(p);
    const sharedPage = page(panel, 1);
    expect(sharedPage.filter(it => it.label === 'archive accessory')).toHaveLength(1);
    expect(text(sharedPage)).not.toContain('Christian-private'); expect(text(sharedPage)).not.toContain('Natalie-private');
    expect(text(sharedPage)).toContain('Equipped by Christian Ehrlichman, Natalie Gabler');
    expect(text(page(panel, 3))).toContain('Read-only');
    expect(page(panel, 3).find(it => it.label === HEROES.christian.name)).toMatchObject({ body: expect.stringContaining('1 owned items (1 equipped)') });
    expect(p).toEqual(before); expect(save).not.toHaveBeenCalled();
  });
  it('shows profile belt reserves, unowned Archive accessories and earned appearances', () => {
    const p = newProfile(1); p.belt = { draught: 2, salt: 3, water: 0 }; p.heroes.christian.level = 5;
    p.stash.push(gear('Archive crystal', { slot: 'attunement' }));
    const { panel } = profile(p), items = page(panel, 1);
    expect(text(items)).toContain('Healing Draught × 2'); expect(text(items)).toContain('Salt of Witness × 3');
    expect(text(items)).not.toContain('Water Pail × 0'); expect(text(items)).toContain('1 attunements');
    expect(text(items)).toContain('Ash-Stained Laborer'); expect(text(items)).toContain('current run’s belt is tracked separately');
  });
  it('purchases Wardens’ Arts with only profile Gold and prevents duplicates', () => {
    const p = newProfile(1); p.silver = 1000; p.heroes.christian.silver = 800; p.heroes.christian.marks = 50;
    const { panel, save } = profile(p), buy = button(page(panel, 2), 'profile-art-art_parry1');
    expect(buy.disabled).toBe(false); buy.action(); buy.action();
    expect(p.arts).toEqual(['art_parry1']); expect(p.silver).toBe(600);
    expect(p.heroes.christian.silver).toBe(800); expect(p.heroes.christian.marks).toBe(50);
    expect(save).toHaveBeenCalledOnce(); expect(nodeText(summary(panel))).toContain('600 Gold');
    expect(button(page(panel, 2), 'profile-art-art_parry1').disabled).toBe(true);
  });
  it.each(['rank', 'prerequisite', 'gold'] as const)('rechecks a stale Wardens’ Arts %s guard', gate => {
    const p = newProfile(1); p.rank = 8; p.silver = 2000; p.arts = ['art_parry1'];
    const { panel, save } = profile(p), buy = button(page(panel, 2), 'profile-art-art_parry2');
    expect(buy.disabled).toBe(false);
    if (gate === 'rank') p.rank = 1; else if (gate === 'prerequisite') p.arts = []; else p.silver = 1;
    const before = structuredClone(p); buy.action();
    expect(p).toEqual(before); expect(save).not.toHaveBeenCalled();
  });
  it('distinguishes recruitment trials from recruited heroes and unavailable arenas', () => {
    const p = newProfile(1); p.rank = 60;
    const { panel } = profile(p); const labels = page(panel, 3).map(it => it.label);
    expect(labels).toContain('Trial available · Edmund\'s Recruitment Trial');
    expect(labels).toContain('Coming soon · The Tree and the Remembered Castle');
    p.recruits.push('edmund');
    expect(page(panel, 3).map(it => it.label)).toContain('Recruited · Edmund\'s Recruitment Trial');
    expect(text(page(panel, 3))).toContain('storage is unlimited');
  });
  it('counts only playable campaign completions and keeps empty collections understandable', () => {
    const p = newProfile(1); p.campaign = { completed: [1, 1, 3, 80] };
    const { panel } = profile(p);
    expect(text(page(panel, 0))).toContain('2 / 3 playable missions completed · Mission 01, Mission 03');
    expect(text(page(panel, 0))).toContain('77 planned missions are not yet playable');
    expect(text(page(panel, 1))).toContain('No shared gear'); expect(text(page(panel, 1))).toContain('No reserve supplies');
  });
  it('links ownership/exchange without changing the existing page indices', () => {
    const { panel } = profile();
    button(page(panel, 0), 'profile-exchange').action(); expect(panel.tab).toBe(4);
    expect(text(page(panel, 4))).toContain('Player Profile · shared by your characters');
    expect(text(page(panel, 4))).toContain('Individual character · not shared');
    expect(text(page(panel, 4))).toContain('Gold-to-Silver');
  });
  it('exchanges a chosen character’s purse, including story heroes not recruited for Horde', () => {
    const p = newProfile(1); p.heroes.christian.silver = 31; p.heroes.walter.silver = 23;
    const { panel, save } = profile(p);
    const choice = page(panel, 4).find(it => it.kind === 'choice') as Extract<Item, { kind: 'choice' }>;
    expect(choice.options.map(o => o.v)).toEqual(HERO_IDS);
    choice.set('walter');
    expect(text(page(panel, 4))).toContain(`FROM ${HEROES.walter.name} · 23 Silver`);
    button(page(panel, 4), 'silver-exchange-10').action();
    expect(p.heroes.walter.silver).toBe(13); expect(p.heroes.christian.silver).toBe(31); expect(p.silver).toBe(260);
    expect(save).toHaveBeenCalledOnce(); expect(nodeText(summary(panel))).toContain('260 Gold');
    expect(text(page(panel, 4))).toContain('Saved:'); expect(p.recruits).not.toContain('walter');
    choice.set('not-a-character'); expect(choice.get()).toBe('walter');
  });
  it('defaults exchange to the active story/co-op character while preserving the old entry point', () => {
    const p = newProfile(1), save = vi.fn(); p.heroes.natalie.silver = 15;
    const panel = harness(openProfileMenu(parent, p, save, vi.fn(), vi.fn(), 'natalie'));
    expect(text(page(panel, 4))).toContain(`FROM ${HEROES.natalie.name} · 15 Silver`);
    button(page(panel, 4), 'silver-exchange-all').action();
    button(page(panel, 4), 'silver-exchange-confirm').action();
    expect(p.heroes.natalie.silver).toBe(0); expect(p.silver).toBe(265); expect(save).toHaveBeenCalledOnce();
  });
});
