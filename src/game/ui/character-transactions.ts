import type { HeroId } from '../data/heroes';
import type { Item } from '../meta/loot';
import { campaignWalletAttempt, modeInventories, type InventoryContext } from '../meta/mode-inventory';
import type { Profile } from '../meta/save';
import { commitMenuTransaction, type MenuSave } from './menu-save';

/** Keep the same records and arrays. The running simulation, co-op guest and
 * inventory browser can each have a reference to a live carry or wallet. */
function snapshot(record: object) {
  const before = { ...record };
  return () => {
    for (const key of Object.keys(record)) if (!Object.hasOwn(before, key)) Reflect.deleteProperty(record, key);
    Object.assign(record, before);
  };
}

function snapshotList<T>(items: T[]) {
  const before = items.slice();
  return () => { items.length = 0; for (const item of before) items.push(item); };
}

interface Trade { context: InventoryContext; pack: Item[]; sold?: Item }

/** A merchant sale also changes equipped slots, once-only story credit and
 * checkpoint state. Saving just the refunded balance would duplicate rewards. */
function snapshotTrade(p: Profile, hero: HeroId, { context, pack, sold }: Trade) {
  const data = modeInventories(p), undo = [snapshotList(pack)];
  if (sold?.weapon) undo.push(snapshot(sold.weapon));
  if (context.mode === 'campaign') {
    const story = data.campaign[hero], attempt = campaignWalletAttempt(p, hero);
    undo.push(snapshot(story), snapshotList(story.items), snapshotList(data.campaignLegacy),
      snapshot(story.equipped), snapshot(story.origins), snapshot(story.transient),
      snapshot(story.saleCredits), snapshot(story.snapshots));
    if (attempt) undo.push(snapshot(attempt), snapshotList(attempt.sold));
    if (data.session) {
      const available = data.session.available;
      undo.push(snapshot(available));
      if (available[hero]) undo.push(snapshotList(available[hero]));
    }
  } else {
    const carry = data.horde[hero];
    if (carry && carry.items !== pack) undo.push(snapshotList(carry.items));
    if (context.mode === 'archive') undo.push(snapshotList(p.stash));
    if (sold) undo.push(...Object.values(p.equipped).map(snapshot));
  }
  return undo;
}

export function saveCharacterAction(p: Profile, hero: HeroId, save: MenuSave, apply: () => boolean, trade?: Trade) {
  const progress = p.heroes[hero], undo = [snapshot(progress)];
  if (trade) undo.push(...snapshotTrade(p, hero, trade));
  else undo.push(snapshot(progress.attributes), snapshotList(progress.nodes));
  return commitAction(save, apply, undo);
}

/** Copy Hall transactions touch both wallets, the stock item's owner, and
 * the hero's equipped slots when a banked item leaves the Archive. */
export function saveMarketAction(p: Profile, hero: HeroId, save: MenuSave, apply: () => boolean) {
  const undo = [snapshot(p), snapshot(p.heroes[hero]), snapshot(p.market), snapshot(p.market.demand),
    snapshotList(p.market.listings), snapshotList(p.stash), snapshot(p.belt),
    ...p.market.stock.map(snapshot), ...Object.values(p.equipped).map(snapshot)];
  if (p.commissions) undo.push(snapshotList(p.commissions));
  return commitAction(save, apply, undo);
}

function commitAction(save: MenuSave, apply: () => boolean, undo: (() => void)[]) {
  if (!apply()) return 'unavailable';
  try { commitMenuTransaction(save); }
  catch {
    for (const restore of undo) restore();
    return 'failed';
  }
  return 'saved';
}
