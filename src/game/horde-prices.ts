import type { HordeTowerSim, FloorPurchaseRequest } from './horde-tower';
import type { Arena, Interactable } from './map';
import type { Player } from './types';
import { floorLabel, stairRound, towerPressure, towerSceneFloors, FLOOR_HEIGHT } from './horde-tower-map';
import { floorOffer, floorSpecialty, roomStockPreview } from './horde-floor-content';
import { WEAPONS, FONT_TIERS, SPOIL_RARE } from './data/weapons';
import { LAMPS, type LampId } from './data/lamps';
import { meleeProfile } from './player';
import { MOD_LABEL } from './meta/mods';
import { hasteReloadPreview, heldShopGun, liveShopContext, rackPreview, temperPreview } from './shop-previews';
import { hordePurchaseIcon, hordeSignMount, weaponPurchaseIcon, type HordePurchaseIcon } from './horde-wall-signs';
import { HORDE_AMMO_STATION_COST, HORDE_AMMO_STATION_NAME, hordeAmmoDenial } from './horde-ammo';
import { firearmUpgradeQuote, FIREARM_STATION_NAME, FIREARM_STATION_REF } from './horde-firearm-upgrade';
import { fieldPerkForRef, INACTIVE_FIREARM_BENCH, INACTIVE_FIREARM_REASON } from './horde-field-perks';

export type HordeDisplayState = 'available' | 'unaffordable' | 'owned' | 'locked' | 'full' | 'cooldown';
export type HordeWallDisplay = { id: string; floor: number; zone: string; x: number; y: number; z: number; name: string; description: string; cost: number; price: string; state: HordeDisplayState; status: string; icon: HordePurchaseIcon };
export const valorPriceText = (cost: number, valor: number) => `${cost} Valor${cost > valor ? ` · need ${cost - valor} more` : cost > 0 ? ' · affordable' : ' · free'}`;
export function hordePricePrompt(text: string, cost: number, valor: number) { return `${text} · ${valorPriceText(cost, valor)}`; }

/** All legacy Horde services use their authoritative data, never guessed prices.
 * Parent can use this for world labels, map inspection and controller hints. */
export function hordeInteractionDisplay(sim: HordeTowerSim, it: Interactable, arena: Arena = sim.arena, p = sim.player): HordeWallDisplay | null {
  const floor = arena.hordeFloor ?? sim.floor, state = sim.floors.get(floor), owner = sim.ownerForPlayer(p), balance = sim.valorFor(owner);
  let name = '', description = '', cost = 0, status: HordeDisplayState = 'available', reason = '';
  let icon = hordePurchaseIcon(it, floor);
  const offer = floorOffer(floor, it.ref === 'stock' ? `offer:${floor}:gallery` : it.ref ?? '');
  if (offer) {
    name = offer.name; description = offer.description; cost = offer.cost;
    const comparison = offer.kind === 'equipment' && !state?.claimed.has(it.id) ? sim.describeFloorOfferComparison(offer) : undefined;
    if (comparison) description += ` · ${comparison}`;
    if (state?.claimed.has(it.id)) status = 'owned';
    else if (!state?.clears) { status = 'locked'; reason = 'Clear one wave on this floor'; }
    else if (offer.zone !== (arena.startZone ?? 'bw') && !arena.doors.some(d => d.open && d.zones[1] === offer.zone)) { status = 'locked'; reason = 'Unlock this room first'; }
    else if (offer.kind === 'equipment') {
      const request: FloorPurchaseRequest = { floor, id: it.id, cost, hero: p.hero, offer };
      const denied = p === sim.player ? sim.itemCapacityDenial(request) : undefined;
      if (denied) { status = 'full'; reason = denied; }
    } else {
      const effect = sim.lessonEffect(offer); description += `; actual gain ${MOD_LABEL[effect.id](effect.v)}`;
      if (effect.v <= 0) { status = 'owned'; reason = 'Total lesson cap reached'; }
    }
    if (status === 'available' && sim.phase !== 'intermission') { status = 'locked'; reason = 'Buy between waves'; }
  } else switch (it.kind) {
    case 'door': {
      const door = arena.doors[Number(it.ref)]; if (!door) return null;
      name = door.name; description = `Opens ${arena.zones?.find(z => z.id === door.zones[1])?.name ?? door.zones[1]} for this run`; cost = door.cost;
      const stock = roomStockPreview(floor, door.zones[1], balance - (door.open ? 0 : door.cost));
      if (stock) description += ` · ${stock}`;
      if (door.open) status = 'owned';
      else if (door.requires === 'slip' && !p.hasSlip) { status = 'locked'; reason = 'Requires Catalogue Slip'; }
      break;
    }
    case 'rack': {
      const weapon = WEAPONS[it.ref!]; if (!weapon) return null;
      const owned = p.spoils.find(s => s?.def.id === weapon.id);
      name = weapon.name; description = `${weapon.notes}; ${weapon.gun ? `${weapon.gun.dmg} damage per projectile; ${weapon.gun.mag} magazine` : `${weapon.dmg} base damage; ${weapon.reach} reach`}`; cost = weapon.cost;
      if (owned) {
        if (!owned.gun || owned.gun.reserve >= weapon.gun!.reserve && owned.gun.mag >= weapon.gun!.mag) status = 'owned';
        else { name = `${weapon.name} ammo`; description = 'Refill carried weapon ammunition'; cost = weapon.refill ?? 300; icon = weaponPurchaseIcon(weapon.id, true); }
      } else if (weapon.gun) {
        const capacity = weapon.gun.heat ? 'Heat-powered' : weapon.gun.mag + ' magazine';
        description = [weapon.notes, capacity, rackPreview(liveShopContext(sim), weapon)].filter(Boolean).join(' · ');
      }
      break;
    }
    case 'catalogue': name = 'Paper-Bird Catalogue'; description = 'Order one random weapon; Wrong Century returns only 475 of 950 Valor'; cost = 950;
      if (sim.catalogue.state !== 'idle') { status = 'cooldown'; reason = sim.catalogue.state === 'ready' ? 'Weapon ready to take free' : 'Delivery in progress'; }
      if (sim.catalogue.state === 'ready' && sim.catalogue.desk === it.id) icon = weaponPurchaseIcon(sim.catalogue.weapon);
      break;
    case 'font': {
      const gun = heldShopGun(p), melee = gun ? undefined : meleeProfile(p);
      const tier = gun?.tier ?? melee?.tier ?? 0, next = FONT_TIERS[Math.min(tier, 2)];
      name = `Storm-Tempering Font · ${next.name}`; description = `${next.desc}; tier prices 5000 / 10000 / 15000 Valor`; cost = next.cost;
      const preview = temperPreview(liveShopContext(sim), gun, melee);
      if (preview) description += ' · ' + preview;
      if (tier >= 3) { status = 'owned'; reason = 'Held weapon fully tempered'; }
      else if (sim.opts.rank < (tier === 2 ? 18 : 4)) { status = 'locked'; reason = `Requires Warden Rank ${tier === 2 ? 18 : 4}`; }
      break;
    }
    case 'lamp': {
      const lamp = LAMPS[it.ref as LampId]; if (!lamp) return null;
      name = lamp.name; description = lamp.desc; cost = lamp.cost;
      const preview = it.ref === 'haste' && !p.lamps.includes('haste') ? hasteReloadPreview(liveShopContext(sim)) : '';
      if (preview) description += ' · ' + preview;
      if (p.lamps.includes(it.ref as LampId)) status = 'owned';
      else if (p.lamps.length >= (sim.opts.rank >= 18 ? 5 : 4) + sim.opts.persistentBonus.lampSlots) { status = 'full'; reason = 'Lamp capacity reached'; }
      break;
    }
    case 'trap': name = it.ref === 'chains' ? 'Catalog Chains' : it.ref === 'closes_ranks' ? 'The Library Closes Ranks' : 'Toppling Charred Shelves';
      description = it.ref === 'chains' ? 'Bind at most three ordinary enemies for 4s; 30s reset' : it.ref === 'closes_ranks' ? 'Block enemy movement for 8s; 30s reset' : 'Crush nearby enemies; 200 base damage to elites/bosses; 30s reset';
      cost = Math.round((it.cost ?? 1000) * (p.lamps.includes('eastern') ? .75 : 1));
      if ((sim.trapCd[it.id] ?? 0) > sim.time) { status = 'cooldown'; reason = 'Trap resetting'; }
      break;
    case 'scouting': name = 'Scouting Slip'; description = 'Reveal the next special wave; once per round'; cost = it.cost ?? 500;
      if (sim.scoutingRound === sim.round) status = 'owned'; break;
    case 'witness_desk': {
      const have = new Set(p.spoils.map(s => s?.def.id));
      const weapon = WEAPONS[!have.has('silver_blade') ? 'silver_blade' : SPOIL_RARE.find(id => !have.has(id) && !WEAPONS[id].gun) ?? 'warden_sword'];
      name = `Witness-Copy Desk · ${weapon.name}`; description = `${weapon.notes}; guaranteed weapon at twice rack price`; cost = weapon.cost * 2; icon = weaponPurchaseIcon(weapon.id); break;
    }
    case 'tower': {
      const perk = fieldPerkForRef(it.ref);
      if (perk && sim.hordeFieldPerks) {
        name = perk.name; description = `${perk.effect} for this run. Once per player, including other floors.`; cost = perk.cost;
        if (sim.hordeFieldPerks.bonus(sim.valorPool(owner), perk.id)) { status = 'owned'; reason = 'Already learned for this run'; }
        else if (it.zone !== (arena.startZone ?? 'bw') && !arena.doors.some(d => d.open && d.zones[1] === it.zone)) { status = 'locked'; reason = 'Unlock this room first'; }
        break;
      }
      if (it.ref === INACTIVE_FIREARM_BENCH || sim.hordeFieldPerks && it.ref === FIREARM_STATION_REF) {
        name = FIREARM_STATION_NAME; description = 'Firearm upgrades are inactive'; status = 'locked'; reason = INACTIVE_FIREARM_REASON;
        break;
      }
      if (it.ref === FIREARM_STATION_REF) {
        const quote = firearmUpgradeQuote(p);
        name = FIREARM_STATION_NAME; description = quote.description; cost = quote.cost;
        if (!quote.weapon) { status = quote.complete ? 'owned' : 'locked'; reason = quote.reason; }
        break;
      }
      if (it.ref === 'ammo') {
        name = HORDE_AMMO_STATION_NAME; description = `Refill all carried ${sim.hordeFieldPerks ? 'bows' : 'firearms and bows'}`; cost = HORDE_AMMO_STATION_COST;
        reason = hordeAmmoDenial(sim, p) ?? '';
        if (sim.hordeFieldPerks) reason = reason.replace('a firearm or bow', 'a bow');
        if (reason) status = reason === 'Ammunition already full' ? 'owned' : 'locked';
        break;
      }
      if (it.ref === 'signature-lesson') {
        const lesson = sim.signatureLessonQuote(floor, owner); if (!lesson) return null;
        ({ name, description, cost, reason } = lesson);
        if (lesson.learned) status = 'owned'; else if (reason) status = 'locked';
        break;
      }
      if (it.ref !== 'up' && it.ref !== 'down') return null;
      const to = floor + (it.ref === 'up' ? 1 : -1), pressure = towerPressure(to), owned = sim.unlocked.has(to);
      name = `${it.ref === 'up' ? 'Ascend' : 'Descend'} · ${floorLabel(to)}`; cost = sim.stairBalance(to);
      description = `Damage dealt/taken ×${pressure.damage} · rewards ×${pressure.reward} · ${floorSpecialty(to).stock} in ${floorSpecialty(to).room}`;
      if (owned) status = 'owned'; else if (sim.stats.roundsSurvived < stairRound(to)) { status = 'locked'; reason = `Clear round ${stairRound(to)}`; }
      break;
    }
    default: return null;
  }
  if (!icon) return null;
  if (status === 'available' && cost > balance) status = 'unaffordable';
  // Wall placards sit beside each service at eye level. Rendering gets exact
  // world Y, including either floor composed while physically on the stairs.
  const mount = hordeSignMount(arena, it);
  const inactiveBench = it.ref === INACTIVE_FIREARM_BENCH || sim.hordeFieldPerks && it.ref === FIREARM_STATION_REF;
  return { id: it.id, floor, zone: it.zone, x: mount.x, y: floor * FLOOR_HEIGHT + 2.1, z: mount.z, name, description, cost, icon,
    price: inactiveBench ? 'Inactive' : `${cost} Valor`, state: status, status: reason || ({ available: 'Affordable · hold Interact', unaffordable: `Need ${cost - balance} more Valor`, owned: 'Owned / unlocked', locked: 'Locked', full: 'Inventory full', cooldown: 'Resetting' }[status]) };
}
function doorWallInteractable(arena: Arena, index: number): Interactable | undefined {
  const door = arena.doors[index];
  if (!door) return;
  const [x0, z0, x1, z1] = door.rect;
  return { id: `door_${index}`, kind: 'door', x: (x0 + x1) / 2, z: (z0 + z1) / 2, radius: 3, zone: door.zones[0], ref: String(index) };
}

/** Resolve just the current interaction on the buyer's floor. A bench or lesson
 * adds a quote identity to its prompt ID so a changed quote resets the hold. */
export function hordeWallOfferForPrompt(sim: HordeTowerSim, promptId: string | null, buyer: Player = sim.player): HordeWallDisplay | null {
  if (!promptId) return null;
  const arena = sim.floorForView(buyer.e), door = /^door_(\d+)$/.exec(promptId);
  const target = door ? doorWallInteractable(arena, Number(door[1])) : arena.interactables.find(it => it.id === promptId)
    ?? arena.interactables.find(it => (it.ref === FIREARM_STATION_REF || it.ref === 'signature-lesson') && promptId.startsWith(`${it.id}:`)
      || it.kind === 'scouting' && promptId === `${it.id}_done`);
  return target ? hordeInteractionDisplay(sim, target, arena, buyer) : null;
}

export function hordeWallDisplays(sim: HordeTowerSim, buyer: Player = sim.player): HordeWallDisplay[] {
  return towerSceneFloors(sim.arena).flatMap(arena => {
    const doors = arena.doors.map((_, index) => doorWallInteractable(arena, index)!);
    return [...arena.interactables, ...doors].flatMap(it => { const d = hordeInteractionDisplay(sim, it, arena, buyer); return d ? [d] : []; });
  });
}
