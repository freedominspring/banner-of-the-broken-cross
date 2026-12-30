import { describe, expect, it } from 'vitest';
import { Sim } from '../src/game/sim';
import { giveWeapon, purchaseWeapon, meleeProfile } from '../src/game/player';
import { WEAPONS } from '../src/game/data/weapons';
import { itemMods, type Item } from '../src/game/meta/loot';
import {
  createWeaponItem, sanitizeCarriedWeapon, restoreWeaponItem, snapshotWeapon,
  snapshotPlayerWeapons, syncCarriedWeapons, restoreCarriedWeapons,
  type PersistentSpoil, type WeaponPickupGuard, type WeaponPickupRequest,
} from '../src/game/meta/carried-weapons';
import { newProfile } from '../src/game/meta/save';
import { beginHordeRun, endHordeRun, acceptHordePickup, pickupGuard } from '../src/game/meta/mode-inventory';

type Host = Sim & { onWeaponPickup?: WeaponPickupGuard };
const sim=()=>new Sim({hero:'christian',seed:715,godMode:true}) as Host;

describe('actual carried weapon factory and state',()=>{
  it.each(Object.keys(WEAPONS))('creates and restores the canonical %s, without converting ordinary affix gear',id=>{
    const item=createWeaponItem(id,'christian')!,spoil=restoreWeaponItem(item,'christian')!;
    expect(item.weapon?.id).toBe(id);expect(item.slot).toBe('attunement');expect(item.affixes).toEqual([]);expect(spoil.def).toBe(WEAPONS[id]);expect(spoil.inventoryUid).toBe(item.uid);expect(spoil.durability).toBe(100);
    if(WEAPONS[id].gun){expect(spoil.gun?.mag).toBe(WEAPONS[id].gun!.mag);expect(spoil.gun?.reserve).toBe(WEAPONS[id].gun!.reserve);}
    const ordinary={...item,weapon:undefined,name:'Dominion Service Pistol'};expect(restoreWeaponItem(ordinary,'christian')).toBeUndefined();expect(itemMods([item]).dmgMul).toBe(1);
  });
  it('round-trips spent ammo, temper, condition, heat, reload and cooldown without a refill',()=>{
    const item=createWeaponItem('service_pistol','christian')!,sp=restoreWeaponItem(item,'christian',10)!;sp.tier=3;sp.durability=37;Object.assign(sp.gun!,{mag:2,reserve:7,heat:63,overheat:1.3,reloadT:.45,reloadDur:1.4,magIn:true,activeTried:true,reloadEmpty:true,cooldown:.35,bloom:4,lastShot:9.8,shotIndex:9,dmgBuff:1.1});
    item.weapon=snapshotWeapon(sp,10,1)!.weapon;const encoded=JSON.parse(JSON.stringify(item)) as Item;
    for(let i=0;i<12;i++){const restored=restoreWeaponItem(encoded,'christian',100+i)!;expect(restored.tier).toBe(3);expect(restored.gun!.tier).toBe(3);expect(restored.durability).toBe(37);expect(restored.gun!.mag).toBe(2);expect(restored.gun!.reserve).toBe(7);expect(restored.gun!.heat).toBe(63);expect(restored.gun!.overheat).toBe(1.3);expect(restored.gun!.reloadT).toBe(.45);expect(restored.gun!.magIn).toBe(true);expect(restored.gun!.activeTried).toBe(true);expect(restored.gun!.cooldown).toBe(.35);expect(restored.gun!.lastShot).toBeCloseTo(100+i-.2);}
  });
  it('missing ammo is empty, malformed identities are rejected and condition is never silently repaired',()=>{
    expect(sanitizeCarriedWeapon({schema:1,id:'__proto__',tier:0,durability:100})).toBeUndefined();expect(createWeaponItem('invented-gun','christian')).toBeUndefined();
    const item=createWeaponItem('service_pistol','christian')!;delete item.weapon!.gun;const empty=restoreWeaponItem(item,'christian')!;expect(empty.gun!.mag).toBe(0);expect(empty.gun!.reserve).toBe(0);
    item.weapon!.durability=0;expect(restoreWeaponItem(item,'christian')).toBeUndefined();
    const sane=sanitizeCarriedWeapon({schema:1,id:'service_pistol',tier:500,durability:NaN,gun:{mag:9999,reserve:Infinity,reloadT:Infinity}})!;expect(sane.tier).toBe(3);expect(sane.durability).toBe(0);expect(sane.gun?.mag).toBe(12);expect(sane.gun?.reserve).toBe(0);
  });
  it('never routes Campaign loan weapons into Horde restoration or another character’s carry',()=>{
    const item=createWeaponItem('warden_sword','christian',{campaign:{mission:2,reward:'plain-loan-blade',essential:true}})!;
    expect(restoreWeaponItem(item,'christian')).toBeUndefined();expect(restoreWeaponItem(item,'christian',0,'campaign')?.def.id).toBe('warden_sword');expect(restoreWeaponItem(item,'natalie',0,'campaign')).toBeUndefined();
    const s=sim();expect(giveWeapon(s,s.player,'warden_sword',{item})).toBe(false);expect(s.player.spoils).toEqual([null,null]);
  });
});

describe('guarded weapon acquisition',()=>{
  it('runs the optional guard before changing any player field and gives the exact request',()=>{
    const s=sim();giveWeapon(s,s.player,'service_pistol');const old=s.player.spoils[0] as PersistentSpoil;old.gun!.mag=2;old.gun!.reserve=5;giveWeapon(s,s.player,'orc_cleaver');const before=JSON.stringify(s.player);let request: WeaponPickupRequest|undefined;
    s.onWeaponPickup=r=>{request=r;expect(JSON.stringify(s.player)).toBe(before);return 'full';};
    expect(giveWeapon(s,s.player,'ration_smg',{source:'pickup'})).toBe(false);expect(JSON.stringify(s.player)).toBe(before);expect(request!.source).toBe('pickup');expect(request!.mode).toBe('horde');expect(request!.item.weapon?.id).toBe('ration_smg');expect(request!.replacedUid).toBe(old.inventoryUid);expect(request!.equipped.find(x=>x.uid===old.inventoryUid)?.weapon.gun?.mag).toBe(2);
  });
  it('returns rejection without altering a retained world item’s state or source ownership',()=>{
    const s=sim(),item=createWeaponItem('service_pistol','christian')!;item.weapon!.gun!.mag=1;item.weapon!.gun!.reserve=3;const before=JSON.stringify(item);s.onWeaponPickup=()=> 'full';
    expect(giveWeapon(s,s.player,'service_pistol',{item,source:'pickup'})).toBe(false);expect(JSON.stringify(item)).toBe(before);expect(s.player.spoils).toEqual([null,null]);
    s.onWeaponPickup=()=> 'accepted';expect(giveWeapon(s,s.player,'service_pistol',{item,source:'pickup'})).toBe(true);expect(s.player.spoils[0]!.gun?.mag).toBe(1);expect(s.player.spoils[0]!.gun?.reserve).toBe(3);
  });
  it('refunds failed paid racks and throwing guards, and charges accepted purchases exactly once',()=>{
    const s=sim();s.valor=2000;s.onWeaponPickup=()=> 'full';expect(purchaseWeapon(s,s.player,'service_pistol')).toBe(false);expect(s.valor).toBe(2000);expect(s.player.spoils).toEqual([null,null]);
    s.onWeaponPickup=()=>{throw new Error('inventory unavailable');};expect(()=>purchaseWeapon(s,s.player,'service_pistol')).toThrow('inventory unavailable');expect(s.valor).toBe(2000);expect(s.player.spoils).toEqual([null,null]);
    s.onWeaponPickup=()=> 'accepted';expect(purchaseWeapon(s,s.player,'service_pistol')).toBe(true);expect(s.valor).toBe(750);const before=JSON.stringify(s.player);expect(purchaseWeapon(s,s.player,'ration_smg')).toBe(false);expect(s.valor).toBe(750);expect(JSON.stringify(s.player)).toBe(before);expect(purchaseWeapon(s,s.player,'service_pistol',-1)).toBe(false);
  });
  it('restores native spoil damage rather than substituting an affix name or hero signature',()=>{
    const s=sim(),item=createWeaponItem('orc_cleaver','christian',{tier:2})!;item.weapon!.heldSlot=0;expect(restoreCarriedWeapons(s.player,[item])).toBe(1);expect(s.player.spoils[0]!.def).toBe(WEAPONS.orc_cleaver);expect(s.player.spoils[0]!.tier).toBe(2);expect(meleeProfile(s.player).name).toBe(WEAPONS.orc_cleaver.name);
  });
});

describe('counted carry, inactive weapons and all-end snapshots',()=>{
  it('counts equipped weapons, rejects a full bag even when replacing an active slot, and retains the previous weapon',()=>{
    const p=newProfile(),carry=beginHordeRun(p,'christian',{runId:'weapons-full',withdraw:[]}),s=sim();
    s.onWeaponPickup=r=>{
      if(!pickupGuard(p,r.player.hero,r.item,carry))return 'full';
      for(const state of r.equipped){const old=carry.items.find(i=>i.uid===state.uid);if(old)old.weapon=state.weapon;}
      if(!acceptHordePickup(p,r.player.hero,r.item,carry))return 'full';
      const replaced=carry.items.find(i=>i.uid===r.replacedUid);if(replaced?.weapon)delete replaced.weapon.heldSlot;return 'accepted';
    };
    expect(giveWeapon(s,s.player,'service_pistol')).toBe(true);expect(giveWeapon(s,s.player,'orc_cleaver')).toBe(true);expect(carry.items).toHaveLength(2);
    for(let i=2;i<carry.capacity;i++){const filler=createWeaponItem('axe_haft','christian')!;expect(acceptHordePickup(p,'christian',filler,carry)).toBe(true);}
    const before=JSON.stringify(s.player);expect(giveWeapon(s,s.player,'ration_smg')).toBe(false);expect(JSON.stringify(s.player)).toBe(before);expect(carry.items).toHaveLength(carry.capacity);
  });
  it.each(['dead','extracted','abandoned'] as const)('banks the ENTIRE carried weapon inventory once after %s, preserving used ammunition and temper',end=>{
    const p=newProfile(),carry=beginHordeRun(p,'christian',{runId:`weapon-${end}`,withdraw:[]}),s=sim();
    s.onWeaponPickup=r=>{
      if(!pickupGuard(p,'christian',r.item,carry))return 'full';
      for(const state of r.equipped){const old=carry.items.find(i=>i.uid===state.uid);if(old)old.weapon=state.weapon;}
      if(!acceptHordePickup(p,'christian',r.item,carry))return 'full';
      const old=carry.items.find(i=>i.uid===r.replacedUid);if(old?.weapon)delete old.weapon.heldSlot;return 'accepted';
    };
    giveWeapon(s,s.player,'service_pistol');const pistol=s.player.spoils[0] as PersistentSpoil;pistol.tier=2;pistol.durability=47;pistol.gun!.mag=1;pistol.gun!.reserve=2;
    giveWeapon(s,s.player,'orc_cleaver');giveWeapon(s,s.player,'ration_smg');expect(carry.items).toHaveLength(3);s.player.spoils[s.player.gunSlot]!.gun!.mag=4;
    syncCarriedWeapons(carry.items,s.player,s.time);s.finish(end);expect(endHordeRun(p,'christian',carry.runId)).toHaveLength(3);endHordeRun(p,'christian',carry.runId);expect(p.stash).toHaveLength(3);
    const saved=p.stash.find(i=>i.weapon?.id==='service_pistol')!;expect(saved.weapon!.gun?.mag).toBe(1);expect(saved.weapon!.gun?.reserve).toBe(2);expect(saved.weapon!.tier).toBe(2);expect(saved.weapon!.durability).toBe(47);
    const next=beginHordeRun(p,'christian',{runId:`weapon-${end}-next`,withdraw:[saved.uid]}),r=sim();restoreCarriedWeapons(r.player,next.items,{selected:[saved.uid],time:5});expect(r.player.spoils[0]!.gun!.mag).toBe(1);expect(r.player.spoils[0]!.gun!.reserve).toBe(2);expect(p.stash).toHaveLength(2);
  });
  it('does not equip extra bag items or mutate another hero’s weapon while synchronizing',()=>{
    const s=sim(),held=createWeaponItem('service_pistol','christian')!,extra=createWeaponItem('ration_smg','christian')!,other=createWeaponItem('orc_cleaver','natalie')!;held.weapon!.heldSlot=0;other.weapon!.heldSlot=1;
    restoreCarriedWeapons(s.player,[held,extra,other]);expect(s.player.spoils[0]?.def.id).toBe('service_pistol');expect(s.player.spoils[1]).toBeNull();s.player.spoils[0]!.gun!.mag=0;s.player.spoils[0]!.gun!.reserve=0;const original=JSON.stringify(other);expect(syncCarriedWeapons([held,extra,other],s.player)).toBe(1);expect(JSON.stringify(other)).toBe(original);expect(held.weapon!.gun?.mag).toBe(0);expect(snapshotPlayerWeapons(s.player)).toHaveLength(1);
  });
  it('cannot duplicate a carried UID into two active guns or re-grant a stale full-ammo snapshot',()=>{
    const s=sim(),item=createWeaponItem('service_pistol','christian',{uid:'one-physical-pistol'})!;item.weapon!.heldSlot=0;
    const alias={...item,weapon:{...item.weapon!,heldSlot:1 as const}};expect(restoreCarriedWeapons(s.player,[item,alias])).toBe(1);expect(s.player.spoils.filter(Boolean)).toHaveLength(1);
    s.player.spoils[0]!.gun!.mag=1;s.player.spoils[0]!.gun!.reserve=0;expect(giveWeapon(s,s.player,'service_pistol',{item,source:'pickup'})).toBe(false);expect(s.player.spoils[0]!.gun!.mag).toBe(1);expect(s.player.spoils[0]!.gun!.reserve).toBe(0);expect(s.player.spoils[1]).toBeNull();
  });
});
