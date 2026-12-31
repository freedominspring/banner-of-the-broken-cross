import type { Profile } from '../meta/save';
import type { Item as Gear } from '../meta/loot';
import { HEROES, type HeroId } from '../data/heroes';
import { exchangeSilver, HORDE_SILVER_RESERVE, SILVER_PER_GOLD, surplusHordeSilver } from '../meta/character-inventory';
import { characterSilver, type InventoryMode } from '../meta/mode-inventory';
import type { Item } from './menu';
import { commitMenuTransaction, type MenuSave } from './menu-save';

export function itemOwner(item: Gear): string {
  return item.owner ? `Owner: ${HEROES[item.owner]?.name ?? item.owner}` : 'Owner: Player Profile · shared';
}

/** One explanation in both modes and the Archive; these labels describe the
 * existing economy, not a new inventory or save migration. */
export function ownershipGuide(): Item[] {
  return [
    { kind: 'text', label: 'Player Profile · shared by your characters', body: 'Gold, shared gear, reserve belt supplies, Battle-Dust, Storm Glass, lifetime Horde Valor earned (a record only), Wardens’ Arts, character unlocks, appearances, campaign records and carry capacity upgrades belong to this profile. Profile Level / Warden Rank has its own XP. A different player profile has separate possessions.' },
    { kind: 'text', label: 'Individual character · not shared', body: 'Character Level / Mastery XP, attributes, attribute points, Pilgrim Marks, skills, spells and combat moves apply in Campaign and Horde. Campaign gear and Silver stay in the story. Horde Silver and each character’s unlimited Archive bank are separate. Horde and Campaign each start with 1,000 gear slots, including equipped gear. Your Warden Rank and permanent Gold upgrades raise the limit for your profile. Every carried item returns to its owner’s bank on death, extraction or exit.' },
    { kind: 'text', label: 'Current match · temporary', body: 'Run Valor pays for doors, weapons and upgrades during the match. The run purse expires when the match ends. Your current belt is separate from the profile’s reserve supplies.' },
    { kind: 'text', label: 'Buying and selling · check the named currency', body: 'Campaign merchants use only campaign Silver. It cannot be exchanged for Gold or funded with Horde Silver or Gold. Horde Silver can be exchanged for profile Gold. Shared Archive vendors and auctions trade in profile Gold. The Horde quartermaster and weapon resupply accept the hero’s Horde Silver. Legacy shared gear exists once and gains a character owner when equipped or withdrawn. There is no transfer to a different player profile or Gold-to-Silver feature.' },
  ];
}

/** The Kit Chest and both inventory screens must roll back the same purses. */
export function saveSilverExchange(p: Profile, hero: HeroId, amount: number, save: MenuSave, mode: InventoryMode = 'archive') {
  const character = p.heroes[hero], beforeSilver = character.silver, beforeGold = p.silver;
  if (!exchangeSilver(p, hero, amount, mode)) return 'unavailable';
  try { commitMenuTransaction(save); }
  catch { character.silver = beforeSilver; p.silver = beforeGold; return 'failed'; }
  return 'saved';
}

function exchangePreview(p: Profile, hero: HeroId, amount: number) {
  const silver = p.heroes[hero].silver;
  if (amount > silver) return `Need ${amount - silver} more Horde Silver.`;
  return `Horde Silver · ${silver} → ${silver - amount}. Profile Gold · ${p.silver} → ${p.silver + amount / SILVER_PER_GOLD}.`;
}

export function surplusButton(p: Profile, hero: HeroId, convert: (hero: HeroId, amount: number) => void, kit = false): Item {
  const amount = surplusHordeSilver(p, hero);
  return {
    kind: 'button', id: kit ? `silver-exchange-surplus-${hero}` : 'silver-exchange-surplus',
    label: kit ? `${HEROES[hero].name} · ${amount} Silver → Gold` : `Convert ${amount} Silver to Gold · keep ${HORDE_SILVER_RESERVE} Silver`,
    detail: amount ? exchangePreview(p, hero, amount) : `Keep ${HORDE_SILVER_RESERVE} Horde Silver for supplies. Current balance · ${p.heroes[hero].silver}.`,
    disabled: !amount,
    action: () => { if (amount && amount === surplusHordeSilver(p, hero)) convert(hero, amount); },
  };
}

/** The same irreversible exchange appears in three menus. Keep Cancel in the
 * original controller position and require a separate move to Confirm. */
export function allSilverButtons(p: Profile, convert: (hero: HeroId, amount: number) => void, redraw: () => void) {
  let pending: { hero: HeroId; amount: number; gold: number } | undefined;
  return (hero: HeroId, kit = false): Item[] => {
    const amount = p.heroes[hero].silver, gold = p.silver, name = HEROES[hero].name;
    const id = kit ? `silver-exchange-all-${hero}` : 'silver-exchange-all';
    if (pending && (!kit && pending.hero !== hero || pending.gold !== gold || pending.hero === hero && pending.amount !== amount)) pending = undefined;
    const quote = pending;
    if (quote?.hero !== hero) return [{
      kind: 'button', id, disabled: amount < SILVER_PER_GOLD,
      label: kit ? `${name} · ${amount} Horde Silver → ${amount} profile Gold` : `Convert all character Silver into Gold · ${name}`,
      detail: amount ? `${exchangePreview(p, hero, amount)} Review before confirming.` : 'No Horde Silver to exchange.',
      action: () => { if (amount > 0) { pending = { hero, amount, gold }; redraw(); } },
    }];
    return [
      { kind: 'button', id: 'silver-exchange-cancel', label: `Keep ${name}’s ${amount} Horde Silver`, action: () => { pending = undefined; redraw(); } },
      { kind: 'button', id: 'silver-exchange-confirm', label: `Confirm · spend all ${amount} Horde Silver for ${amount} profile Gold`,
        detail: `${name} · ${exchangePreview(p, hero, amount)} Cannot be reversed.`,
        action: () => {
          if (pending !== quote) return;
          pending = undefined;
          if (p.heroes[hero].silver !== amount || p.silver !== gold) { redraw(); return; }
          convert(hero, amount);
        } },
    ];
  };
}

/** Explicit source/destination, unchanged 1:1 exchange, and saved feedback.
 * Keep the existing button labels and character-tab indices compatible. */
export function silverExchange(p: Profile, save: MenuSave, redraw: () => void, sound: (id: string) => void, mode: InventoryMode = 'archive') {
  let notice = '';
  const convert = (hero: HeroId, amount: number) => {
    const character = p.heroes[hero], beforeSilver = character.silver, beforeGold = p.silver;
    const result = saveSilverExchange(p, hero, amount, save, mode);
    if (result === 'unavailable') { notice = mode === 'campaign' ? 'Campaign Silver stays in this story and cannot be exchanged.' : 'Not enough Silver in the selected character’s purse. Nothing was transferred.'; sound('ui.error'); redraw(); return; }
    const paid = beforeSilver - character.silver, received = p.silver - beforeGold;
    if (result === 'saved') {
      sound('ui.gold');
      notice = `Saved: ${HEROES[hero].name} paid ${paid} Silver → this Player Profile received ${received} Gold. Remaining: ${character.silver} Horde Silver · ${p.silver} profile Gold.`;
    } else { notice = 'Could not save the exchange. Both balances were restored. Nothing was transferred. Please try again.'; sound('ui.error'); }
    redraw();
  };
  const all = allSilverButtons(p, convert, redraw);
  return (hero: HeroId): Item[] => mode === 'campaign' ? [
    { kind: 'text', label: `${HEROES[hero].name} · ${characterSilver(p, hero, 'campaign')} campaign Silver`, body: 'Spend campaign Silver at story merchants. Campaign Silver and gear stay in the story; Gold and Horde Silver cannot fund this purse.' },
  ] : [
    { kind: 'text', label: `FROM ${HEROES[hero].name} · ${p.heroes[hero].silver} Silver (Horde)`, body: `TO this Player Profile · ${p.silver} Gold. Rate: ${SILVER_PER_GOLD} Silver = 1 Gold, with no fee. You cannot convert Gold back to Silver. Keep Horde Silver for gear, repairs and supplies.` },
    { kind: 'button', id: 'silver-exchange-10', label: `Convert 10 Silver into 10 Gold · ${HEROES[hero].name}`, detail: exchangePreview(p, hero, 10), disabled: p.heroes[hero].silver < 10, action: () => convert(hero, 10) },
    surplusButton(p, hero, convert),
    ...all(hero),
    ...(notice ? [{ kind: 'text' as const, label: 'Exchange receipt', body: notice }] : []),
  ];
}
