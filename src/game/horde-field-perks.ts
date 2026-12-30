import { isFirearm, WEAPONS } from './data/weapons';
import type { Interactable } from './map';

const REF_PREFIX = 'field-perk:';
export const INACTIVE_FIREARM_BENCH = 'firearm-temper-inactive';
export const INACTIVE_FIREARM_REASON = 'Unavailable in No Firearms Horde';

const perkByWeapon = {
  service_pistol: { id: 'melee', name: 'Witness’s Edge', amount: .12, glyph: 'short-sword', effect: '+12% melee hit damage' },
  ration_smg: { id: 'stamina', name: 'Pilgrim’s Second Wind', amount: .15, glyph: 'haste', effect: '+15% stamina recovery' },
  checkpoint_shotgun: { id: 'protection', name: 'Gatekeeper’s Padding', amount: .10, glyph: 'coat', effect: '10% less damage from direct hits' },
  magisterium_carbine: { id: 'parry', name: 'Patient Guard', amount: .025, glyph: 'ring', effect: '+25 ms to normal and perfect parry windows' },
  arc_repeater: { id: 'anchor', name: 'Foundation Anchor', amount: .25, glyph: 'boots', effect: '25% less incoming knockback' },
} as const;
type FirearmRack = keyof typeof perkByWeapon;
type FieldPerkId = typeof perkByWeapon[FirearmRack]['id'];
export type HordeFieldPerk = typeof perkByWeapon[FirearmRack] & { cost: number };

export function fieldPerkForRef(ref?: string): HordeFieldPerk | undefined {
  if (!ref?.startsWith(REF_PREFIX)) return;
  const weapon = ref.slice(REF_PREFIX.length);
  if (!isFirearm(weapon) || !Object.hasOwn(perkByWeapon, weapon)) return;
  return { ...perkByWeapon[weapon as FirearmRack], cost: WEAPONS[weapon].cost };
}

export function firearmRackToFieldPerk(it: Interactable): Interactable {
  return it.kind === 'rack' && it.ref && isFirearm(it.ref)
    ? { ...it, kind: 'tower', ref: REF_PREFIX + it.ref } : it;
}

/** Spend and stock ownership are both scoped to the existing personal Valor key. */
export class HordeFieldPerks {
  private readonly owned = new Map<string, Map<FieldPerkId, number>>();

  bonus(owner: string, id: FieldPerkId) { return this.owned.get(owner)?.get(id) ?? 0; }

  buy(owner: string, perk: HordeFieldPerk, pay: (cost: number) => boolean) {
    if (this.bonus(owner, perk.id) || !pay(perk.cost)) return false;
    const current = this.owned.get(owner) ?? new Map<FieldPerkId, number>();
    current.set(perk.id, perk.amount);
    this.owned.set(owner, current);
    return true;
  }
}
