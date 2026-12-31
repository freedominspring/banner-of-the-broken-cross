import { describe, expect, it } from 'vitest';
import { beginCampaignGuestSession, campaignInventory, creditCharacterSilver } from '../src/game/meta/mode-inventory';
import { exchangeSilver } from '../src/game/meta/character-inventory';
import { newProfile } from '../src/game/meta/save';
import { createCurrencyHud, currencyHudBalances, type CurrencyHudState } from '../src/game/ui/currency-hud';

const amounts = (balances: readonly { id: string; amount: number }[]) => Object.fromEntries(balances.map(({ id, amount }) => [id, amount]));

describe('currency HUD balances', () => {
  it('reads every purse from its owner and updates after a real Silver exchange', () => {
    const profile = newProfile();
    profile.heroes.christian.silver = 205;
    profile.heroes.christian.marks = 7;
    profile.heroes.christian.attributePoints = 3;
    profile.heroes.wayward.silver = 403;
    profile.silver = 1_234_567; profile.dust = 13; profile.glass = 19;
    profile.stats.savedValor = 12_450;
    profile.inventory.campaign.christian.canonicalSilver = 91;
    profile.inventory.campaign.christian.silver = 42;
    const state: CurrencyHudState = { mode: 'horde', valor: 500, primary: { profile, hero: 'christian' } };
    const before = currencyHudBalances(state);
    expect(before.run).toEqual({ id: 'valor', label: 'Run Valor', amount: 500 });
    expect(before.primary!.savedValor).toEqual({ id: 'saved-valor', label: 'Lifetime Horde Valor earned', amount: 12_450 });
    expect(amounts(before.primary!.character)).toEqual({ 'horde-silver': 205, 'campaign-silver': 91, 'pilgrim-marks': 7, 'attribute-points': 3 });
    expect(amounts(before.primary!.profile)).toEqual({ gold: 1_234_567, 'battle-dust': 13, 'storm-glass': 19 });

    expect(exchangeSilver(profile, 'christian', 100)).toBe(true);
    const after = currencyHudBalances(state);
    expect(amounts(after.primary!.character)['horde-silver']).toBe(105);
    expect(amounts(after.primary!.profile).gold).toBe(1_234_667);
    expect(amounts(after.primary!.character)['campaign-silver']).toBe(91);
    expect(after.run).toEqual(before.run);
    expect(after.primary!.savedValor).toEqual(before.primary!.savedValor);
    expect(currencyHudBalances({ ...state, mode: 'archive' }).run).toBeUndefined();
    expect(currencyHudBalances({ ...state, mode: 'archive' }).primary!.savedValor).toBeUndefined();
  });

  it('uses Campaign live and temporary guest wallets without blending them with the ongoing story', () => {
    const host = newProfile(), guest = newProfile();
    host.inventory.campaign.wayward.silver = 31;
    host.inventory.campaign.wayward.canonicalSilver = 71;
    guest.inventory.campaign.wayward.silver = 201;
    guest.inventory.campaign.wayward.canonicalSilver = 201;
    guest.heroes.wayward.silver = 830;
    guest.silver = 2_050;
    beginCampaignGuestSession(guest, 2, { mission: 2, scene: 2, beat: 1 });
    expect(creditCharacterSilver(guest, 'wayward', 27, 'campaign')).toBe(true);
    expect(campaignInventory(guest, 'wayward').silver).toBe(27);
    expect(guest.inventory.campaign.wayward.silver).toBe(201);
    const state: CurrencyHudState = { mode: 'campaign', valor: 617, split: true, primary: { hero: 'wayward', profile: host }, guest: { hero: 'wayward', profile: guest } };
    const balances = currencyHudBalances(state);
    expect(balances.run).toEqual({ id: 'valor', label: 'Party Valor', amount: 617 });
    expect(balances.primary!.character).toContainEqual({ id: 'campaign-silver', label: 'Campaign Silver', amount: 31 });
    expect(balances.guest!.character).toContainEqual({ id: 'campaign-silver', label: 'Campaign Silver (replay)', amount: 27 });
    expect(amounts(balances.guest!.character)['horde-silver']).toBe(830);
    expect(amounts(balances.guest!.profile).gold).toBe(2_050);
    expect(balances.primary!.savedValor).toBeUndefined();
    expect(balances.guest!.savedValor).toBeUndefined();
    expect(currencyHudBalances({ ...state, guest: undefined }).guest).toBeUndefined();
    expect(currencyHudBalances({ ...state, guest: { hero: 'wayward' } }).guest).toBeUndefined();
  });

  it('labels training Valor clearly and does not invent a profile wallet', () => {
    expect(currencyHudBalances({ mode: 'training', valor: 0, primary: { hero: 'christian' } })).toEqual({
      run: { id: 'valor', label: 'Practice Valor', amount: 0 }, primary: undefined, guest: undefined,
    });
    const profile = newProfile();
    expect(currencyHudBalances({ mode: 'horde', valor: 0, primary: { hero: 'christian', profile } }).primary!.savedValor?.amount).toBe(0);
    profile.stats.savedValor = 180;
    expect(currencyHudBalances({ mode: 'training', valor: 0, primary: { hero: 'christian', profile } }).primary!.savedValor).toBeUndefined();
  });
});

class HudNode {
  constructor(readonly tag: string) {}
  ownerDocument = hudDocument;
  children: HudNode[] = [];
  parentElement?: HudNode;
  textContent = '';
  hidden = false;
  className = '';
  dataset: Record<string, string> = {};
  setAttribute() {}
  append(...children: HudNode[]) {
    for (const child of children) {
      child.remove();
      child.parentElement = this; this.children.push(child);
    }
  }
  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter(child => child !== this);
    this.parentElement = undefined;
  }
}
const hudDocument = { createElement: (tag: string) => new HudNode(tag) };
const visibleDescendants = (node: HudNode): HudNode[] => node.hidden ? [] : [node, ...node.children.flatMap(visibleDescendants)];

it('renders complete formatted balances live and detaches a guest wallet in spectator view', () => {
  const mount = new HudNode('div');
  const hud = createCurrencyHud(mount as unknown as HTMLElement);
  const host = newProfile(), guest = newProfile();
  host.silver = 123_456_789;
  guest.silver = 98_765_432;
  host.stats.savedValor = 100_123;
  guest.stats.savedValor = 42_321;
  const state: CurrencyHudState = { mode: 'horde', valor: 314, split: true, primary: { hero: 'christian', profile: host }, guest: { hero: 'natalie', profile: guest } };
  hud.update(state);
  const cells = (id: string) => visibleDescendants(mount).filter(node => node.dataset.currency === id);
  const records = (id: string) => cells(id).map(node => node.children.find(child => child.tag === 'dd')?.textContent);
  expect(records('gold')).toEqual(['123,456,789', '98,765,432']);
  expect(records('valor')).toEqual(['314']);
  expect(cells('valor')[0].children[0].textContent).toBe('Party Valor');
  expect(records('saved-valor')).toEqual(['100,123', '42,321']);
  expect(cells('saved-valor')[0].children[0].textContent).toBe('Lifetime Horde Valor earned');
  expect(cells('saved-valor')[0].parentElement).toBe(cells('valor')[0].parentElement);
  const guestWallet = visibleDescendants(mount).find(node => node.dataset.player === 'guest');
  expect(visibleDescendants(guestWallet!)).toContain(cells('saved-valor')[1]);
  guest.dust = 17;
  hud.update({ ...state, valor: 64 });
  expect(records('valor')).toEqual(['64']);
  expect(records('saved-valor')).toEqual(['100,123', '42,321']);
  expect(records('battle-dust')).toEqual([String(host.dust), '17']);
  guest.stats.savedValor = 42_571;
  hud.update({ ...state, valor: 64 });
  expect(records('saved-valor')).toEqual(['100,123', '42,571']);
  hud.update({ ...state, guest: undefined });
  expect(records('gold')).toEqual(['123,456,789']);
  expect(records('saved-valor')).toEqual(['100,123']);
  hud.update({ ...state, mode: 'campaign' });
  expect(records('saved-valor')).toEqual([]);
  expect(records('valor')).toEqual(['314']);
  hud.update({ ...state, mode: 'archive', split: false });
  expect(records('saved-valor')).toEqual([]);
  expect(records('valor')).toEqual([]);
  hud.update();
  expect(mount.children[0].hidden).toBe(true);
  hud.close();
  expect(mount.children).toEqual([]);
});
