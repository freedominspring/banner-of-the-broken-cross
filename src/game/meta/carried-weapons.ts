import { WEAPONS, isFirearm, weaponTemperLimit } from '../data/weapons';
import type { HeroId } from '../data/heroes';
import type { GunState, Player, Spoil } from '../types';
import type { Item } from './loot';

/** Real weapon state in the existing attunement item slot. Affix gear does not
 * acquire a weapon merely because its name resembles one. Durability is a
 * 0–100 condition value; existing combat has no implicit wear rule to invent. */
export interface CarriedWeapon {
  schema: 1; id: string; tier: number; durability: number;
  heldSlot?: 0 | 1;
  gun?: {
    mag: number; reserve: number; heat: number; overheat: number;
    reloadT: number; reloadDur: number; reloadEmpty: boolean; magIn: boolean; activeTried: boolean;
    bloom: number; shotAge: number; shotIndex: number; cooldown: number; dmgBuff: number; burstLeft: number; first: boolean;
  };
}
export type PersistentSpoil = Spoil & { inventoryUid: string; durability: number };
export type WeaponMode = 'horde' | 'campaign';
export interface WeaponSnapshot { uid: string; weapon: CarriedWeapon }
export interface WeaponPickupRequest {
  player: Player; item: Item; slot: 0 | 1; mode: WeaponMode;
  /** Save these existing guns BEFORE accepting/replacing a slot. Replacement
   * unequips the old item; it remains in the counted carry and is not deleted. */
  equipped: WeaponSnapshot[]; replacedUid?: string;
  source: 'grant' | 'rack' | 'pickup' | 'catalogue';
}
export type WeaponPickupGuard = (request: WeaponPickupRequest) => 'accepted' | 'full' | 'ignored';
export interface WeaponGrantOptions { item?: Item; source?: WeaponPickupRequest['source'] }

const finite = (value: unknown, low: number, high: number, fallback=low) => typeof value==='number' && Number.isFinite(value) ? Math.max(low,Math.min(high,value)) : fallback;
const integer = (value: unknown, low: number, high: number, fallback=low) => Math.floor(finite(value,low,high,fallback));
export function isWeaponId(id: unknown): id is string { return typeof id==='string' && Object.hasOwn(WEAPONS,id); }

/** Missing gun state means EMPTY, never a free full magazine on import. Bounds
 * include all legal handling and three font-tempering reserve increases. */
export function sanitizeCarriedWeapon(raw: unknown): CarriedWeapon | undefined {
  if(!raw || typeof raw!=='object' || Array.isArray(raw))return;
  const value=raw as Partial<CarriedWeapon>;
  if(value.schema!==1 || !isWeaponId(value.id))return;
  const def=WEAPONS[value.id],tier=integer(value.tier,0,weaponTemperLimit(value.id)),out: CarriedWeapon={schema:1,id:value.id,tier,durability:finite(value.durability,0,100)};
  if(value.heldSlot===0 || value.heldSlot===1)out.heldSlot=value.heldSlot;
  if(def.gun){
    const g=value.gun??{} as Partial<NonNullable<CarriedWeapon['gun']>>,gs=def.gun;
    out.gun={mag:integer(g.mag,0,gs.mag),reserve:integer(g.reserve,0,Math.ceil(gs.reserve*1.5*Math.pow(1.5,tier))+4),heat:finite(g.heat,0,100),overheat:finite(g.overheat,0,10),
      reloadT:finite(g.reloadT,0,30),reloadDur:finite(g.reloadDur,0,30),reloadEmpty:g.reloadEmpty===true,magIn:g.magIn===true,activeTried:g.activeTried===true,
      bloom:finite(g.bloom,0,100),shotAge:finite(g.shotAge,0,9,9),shotIndex:integer(g.shotIndex,0,1000000),cooldown:finite(g.cooldown,0,30),dmgBuff:finite(g.dmgBuff,1,1.1,1),burstLeft:integer(g.burstLeft,0,gs.burst??0),first:g.first===true};
    if(!out.gun.reloadDur)out.gun.reloadT=0;
    out.gun.reloadT=Math.min(out.gun.reloadT,out.gun.reloadDur);
  }
  return out;
}

let serial=0;
/** Only call for a genuinely new rack/ground/catalogue weapon. Loading or
 * selecting an existing weapon must use restoreWeaponItem, not this factory. */
export function createWeaponItem(id: string, owner: HeroId, options: {uid?: string; tier?: number; reserveMul?: number; durability?: number; campaign?: Item['campaign']}={}): Item | undefined {
  if(!isWeaponId(id))return;
  const def=WEAPONS[id],tier=integer(options.tier,0,weaponTemperLimit(id)),uid=options.uid??`weapon-${Date.now().toString(36)}-${(++serial).toString(36)}-${Math.random().toString(36).slice(2)}`;
  const weapon: CarriedWeapon={schema:1,id,tier,durability:finite(options.durability,0,100,100)};
  if(def.gun)weapon.gun={mag:def.gun.mag,reserve:Math.round(def.gun.reserve*finite(options.reserveMul,1,1.5,1)),heat:0,overheat:0,reloadT:0,reloadDur:0,reloadEmpty:false,magIn:false,activeTried:false,bloom:0,shotAge:9,shotIndex:0,cooldown:0,dmgBuff:1,burstLeft:0,first:true};
  return {uid,name:def.name,owner,slot:'attunement',rarity:def.rarity==='wonder'?'legendary':def.rarity==='rare'?'rare':'common',ilvl:1,affixes:[],level:0,rerolls:0,weapon,...(options.campaign?{campaign:{...options.campaign}}:{})};
}

export function restoreWeaponItem(item: Item, hero: HeroId, time=0, mode: WeaponMode='horde'): PersistentSpoil | undefined {
  if(!item.uid || item.owner!==hero || item.slot!=='attunement' || !!item.campaign!==(mode==='campaign'))return;
  const weapon=sanitizeCarriedWeapon(item.weapon);if(!weapon || weapon.durability<=0)return;
  const def=WEAPONS[weapon.id],spoil: PersistentSpoil={inventoryUid:item.uid,durability:weapon.durability,def,tier:weapon.tier};
  if(def.gun && weapon.gun){const g=weapon.gun;spoil.gun={...g,def,tier:weapon.tier,lastShot:time-g.shotAge} as GunState;delete (spoil.gun as GunState & {shotAge?: number}).shotAge;}
  return spoil;
}

/** Copies state; does not refill, upgrade, spend, bank, create an item or touch
 * another hero. The runtime's live ammo, reload and temper tier are authoritative. */
export function snapshotWeapon(spoil: Spoil, time=0, heldSlot?: 0|1): WeaponSnapshot | undefined {
  const tracked=spoil as Partial<PersistentSpoil>;
  if(!tracked.inventoryUid || !isWeaponId(spoil.def.id))return;
  const weapon: CarriedWeapon={schema:1,id:spoil.def.id,tier:spoil.tier,durability:tracked.durability??100,...(heldSlot===undefined?{}:{heldSlot})};
  if(spoil.gun){const {def:_def,tier:_tier,lastShot,...state}=spoil.gun;weapon.gun={...state,shotAge:Math.max(0,time-lastShot)};}
  const clean=sanitizeCarriedWeapon(weapon);return clean?{uid:tracked.inventoryUid,weapon:clean}:undefined;
}
export function snapshotPlayerWeapons(player: Player,time=0): WeaponSnapshot[] {
  return player.spoils.flatMap((spoil,slot)=>spoil && slot<2 ? snapshotWeapon(spoil,time,slot as 0|1)??[] : []);
}

/** Call before autosave, replacement and ALL endings (including death), not
 * merely extraction. Items in inactive/banked slots keep their last state. */
export function syncCarriedWeapons(items: readonly Item[],player: Player,time=0,mode: WeaponMode='horde'): number {
  const updates=snapshotPlayerWeapons(player,time);let updated=0;
  for(const item of items){if(item.owner!==player.hero || !!item.campaign!==(mode==='campaign') || !item.weapon)continue;
    const update=updates.find(u=>u.uid===item.uid);
    if(update){item.weapon={...update.weapon,...(update.weapon.gun?{gun:{...update.weapon.gun}}:{})};updated++;}
    else delete item.weapon.heldSlot;
  }
  return updated;
}

/** Parent chooses carried UIDs in the inventory UI. With no explicit choice,
 * restore only persisted held slots. An unequipped bag item is not a free gun. */
export function restoreCarriedWeapons(player: Player,items: readonly Item[],options: {selected?: readonly string[];time?: number;mode?: WeaponMode;noHordeFirearms?: boolean}={}): number {
  const candidates=options.selected ? [...new Set(options.selected)].map(uid=>items.find(i=>i.uid===uid)).filter((i): i is Item=>!!i) : items.filter(i=>i.weapon?.heldSlot!==undefined).sort((a,b)=>a.weapon!.heldSlot!-b.weapon!.heldSlot!);
  const slots: (PersistentSpoil|null)[]=[null,null],used=new Set<string>();let count=0;
  for(const item of candidates){if(used.has(item.uid) || options.noHordeFirearms && item.weapon && isFirearm(item.weapon.id))continue;const spoil=restoreWeaponItem(item,player.hero,options.time??0,options.mode??'horde');if(!spoil)continue;
    const slot=options.selected?slots.findIndex(s=>!s):item.weapon!.heldSlot!;if(slot<0 || slot>1 || slots[slot])continue;slots[slot]=spoil;used.add(item.uid);count++;if(count===2)break;
  }
  player.spoils=slots;player.meleeSlot=-1;player.gunSlot=0;
  for(const [slot,spoil] of slots.entries())if(spoil){if(spoil.gun)player.gunSlot=slot as 0|1;else if(player.meleeSlot<0)player.meleeSlot=slot as 0|1;}
  player.lastRanged=slots.some(s=>!!s?.gun)?'gun':'magic';player.mode=player.meleeSlot>=0?'melee':player.lastRanged==='gun'?'gun':'melee';
  return count;
}
