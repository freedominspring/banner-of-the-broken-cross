// Presentation only: existing equipped UIDs determine visuals, never stats,
// unlocks, inventory ownership, save fields, rarity rolls or body identities.
import type { CharSprites, SpriteLayerOptions, SpritePoseOptions } from '../../engine/render/sprites';
import type { HeroId } from '../data/heroes';
import type { Companion } from '../companions';
import { slotOf, type EquipSlot, type Item } from '../meta/loot';
import type { Profile } from '../meta/save';

interface AccessoryVisual { id: string; slots: readonly string[]; pair?: boolean }
const visual = (id: string, ...slots: string[]): AccessoryVisual => ({ id: 'accessory_' + id, slots });
const POUCH = visual('pouch', 'waist'), SATCHEL = visual('satchel', 'back');
const SCARF = visual('scarf', 'chest'), PAULDRON = visual('pauldron', 'shoulder');
const COLLAR = visual('collar', 'neck'), PENDANT = visual('pendant', 'chest');
const BRACERS: AccessoryVisual = { ...visual('bracer', 'hands_left', 'hands_right'), pair: true };
const BOOTS: AccessoryVisual = { ...visual('boot', 'feet_left', 'feet_right'), pair: true };
/** Keep live inventory accents available when a peaceful scene scopes its roster. */
export const ACCESSORY_SPRITE_IDS = [...new Set([POUCH, SATCHEL, SCARF, PAULDRON, COLLAR, PENDANT, BRACERS, BOOTS].map(v => v.id))];
// Stable priority when two items want the same physical attachment point.
// Both relics still apply their existing modifiers; the first owns the visual.
const VISUAL_ORDER: readonly EquipSlot[] = ['body', 'head', 'hands', 'feet', 'relic1', 'relic2', 'attunement'];

/** Only actual fitted accessories. Clothing material lives on the body sprite;
 * a loose pauldron/satchel/collar icon must not pretend to be a coat or hood. */
export function itemAccessoryVisual(item: Pick<Item, 'slot'|'name'|'unique'>): AccessoryVisual | undefined {
  switch(item.slot) {
    case 'body': case 'head': return undefined;
    case 'hands': return item.unique==='charcoal'?undefined:BRACERS;
    case 'feet': return BOOTS;
    case 'relic': return /\b(manuscript|pages|catalogue slip|strip of names)\b/i.test(item.name)?SATCHEL:PENDANT;
    case 'attunement': return POUCH;
  }
}

type VisualIdentity = Pick<CharSprites, 'id'|'equipmentSlots'|'equipmentLayers'|'jointAttachment'|'attachmentAliases'>;
type VisualAttachment = Pick<CharSprites, 'jointLayer'|'pairable'>;
type VisualProfile = Pick<Profile, 'stash'|'equipped'>;

/** Pure, live projection of equipped inventory. Missing art/anchors opt out
 * during ingestion; single boots/bracers never stand in for a complete pair. */
export function equippedAccessoryLayers(profile: VisualProfile | null | undefined, hero: HeroId,
  identity: VisualIdentity | undefined, attachments: ReadonlyMap<string, VisualAttachment>,
  options: Pick<SpritePoseOptions, 'attachment'|'unarmed'> = {}): SpriteLayerOptions[] {
  if(!profile || !identity || identity.id.split('@')[0]!==hero)return [];
  // Do not mix new accents into the retained full-frame weapon/body workflow.
  if(options.attachment && !options.unarmed
    && !attachments.get(identity.attachmentAliases?.[options.attachment] ?? options.attachment)?.jointLayer)return [];
  const equipped=profile.equipped[hero] ?? {}, usedItems=new Set<string>(), usedSlots=new Set<string>();
  // Authored slots are the capability declaration; no default costume or
  // signature weapon is required to display genuinely equipped inventory.
  const layers:SpriteLayerOptions[]=[], anchors=identity.equipmentSlots ?? {};
  const supported=(slot:string)=>{
    const anchor=anchors[slot];return !!anchor && (!Array.isArray(anchor) || anchor.some(a=>a!==null));
  };
  const distinctPair=(slots:readonly string[])=>{
    const at=(slot:string,row:number)=>{
      const anchor=anchors[slot];return Array.isArray(anchor)?anchor[anchor.length===1?0:row]:anchor;
    };
    return Array.from({length:8},(_,row)=>row).some(row=>{
      const left=at(slots[0],row),right=at(slots[1],row);
      return left && right && Math.hypot(left.x-right.x,left.y-right.y)>1e-5;
    });
  };
  for(const equipSlot of VISUAL_ORDER) {
    const uid=equipped[equipSlot];if(!uid || usedItems.has(uid))continue;
    const item=profile.stash.find(item=>item.uid===uid);
    if(!item || slotOf(equipSlot)!==item.slot || item.owner && item.owner!==hero || item.hero && item.hero!==hero)continue;
    usedItems.add(uid);
    const choice=itemAccessoryVisual(item);if(!choice)continue;
    const attachment=attachments.get(identity.attachmentAliases?.[choice.id] ?? choice.id);
    if(!attachment?.jointLayer || !choice.slots.every(slot=>supported(slot)&&!usedSlots.has(slot)))continue;
    if(choice.pair && (!attachment.pairable || !distinctPair(choice.slots)))continue;
    for(const slot of choice.slots) {layers.push({id:choice.id,slot,kind:'accessory'});usedSlots.add(slot);}
  }
  return layers;
}

/** A disconnected P2 keeps their canonical profile; never borrow P1's gear
 * merely because that companion has returned to AI control. */
export function companionEquipmentProfile(primary: Profile | undefined,
  companion: Pick<Companion, 'human'|'rewardProfile'>, registered: ReadonlyMap<string, Profile>, partner?: Profile | null): Profile | undefined {
  const id=companion.rewardProfile;
  if(id)return registered.get(id) ?? (partner?.profileId===id?partner:primary?.profileId===id?primary:undefined);
  return companion.human?partner ?? undefined:primary;
}
