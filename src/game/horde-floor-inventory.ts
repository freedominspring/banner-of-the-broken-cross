import type { Profile } from './meta/save';
import { pickupGuard, acceptHordePickup, type HordeSession } from './meta/mode-inventory';
import { affixText, type Item } from './meta/loot';
import type { FloorPurchaseHooks, FloorPurchaseRequest } from './horde-tower';
import { gearReplacementPreview, profileShopContext } from './shop-previews';

/** Bind floor purchases to one canonical profile/hero/run. Never fall back to
 * another player or directly push into a carried array. The mode inventory API
 * owns the capacity policy (including equipped gear and recovered old carry). */
export function createHordeFloorPurchaseHooks(profile: Profile, session: HordeSession,
  onCommitted?: (profile: Profile, item: Item, request: FloorPurchaseRequest) => void): FloorPurchaseHooks {
  const ownsSession = (request: FloorPurchaseRequest) => profile.profileId === session.profileId && request.hero === session.hero;
  return {
    canReceiveItem(request) {
      if (!ownsSession(request)) return 'This inventory session belongs to another player or hero.';
      if (session.training) return 'Training runs do not grant permanent floor equipment.';
      return pickupGuard(profile, request.hero, undefined, session) || 'Carry full or run ended: make space at the bank before buying.';
    },
    describeComparison(offer, stats) {
      const equipped = profile.equipped[session.hero];
      const combat = stats?.hero === session.hero ? stats : profileShopContext(profile, session.hero, { mode: 'horde', runId: session.runId });
      const slots = offer.slot === 'relic' ? [equipped.relic1, equipped.relic2] : [equipped[offer.slot]];
      const current = slots.map((uid, index) => {
        const worn = session.items.find(item => item.uid === uid && (!item.owner || item.owner === session.hero) && (!item.hero || item.hero === session.hero));
        const activeEffects = worn?.affixes.map(affix => affixText(affix, worn.level)).join(', ') || 'no stat bonus';
        const description = worn ? `Equipped ${worn.name}: ${activeEffects}${worn.unique ? ', unique effect' : ''}` : 'Slot empty';
        const preview = gearReplacementPreview(combat, worn, offer);
        const comparison = [description, preview].filter(Boolean).join(' · ');
        return offer.slot === 'relic' ? `Relic ${index + 1} · ${comparison}` : comparison;
      }).join(' · ');
      return `${current} · Carry ${session.items.length}/${session.capacity}`;
    },
    receiveItem(item, request) {
      if (!ownsSession(request)) return false;
      return acceptHordePickup(profile, request.hero, item, session);
    },
    onItemCommitted(item, request) { onCommitted?.(profile, item, request); },
  };
}
