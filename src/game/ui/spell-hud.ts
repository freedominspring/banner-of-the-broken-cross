import { THREAD_CHARGE_TIME } from '../data/spell-variants';
import { equippedSpell, spellCostLabel, type HeroCombatLoadout, type SpellSlot } from '../meta/combat-loadout';
import type { Player } from '../types';
import { healingPosePhase, healingRank, healingResource } from '../healing';

export interface SpellHudOwner {
  player: Player;
  loadout: HeroCombatLoadout;
  level: number;
  arcana: number;
}

export function spellHudReadout({ player, loadout, level, arcana }: SpellHudOwner, time: number, slot: SpellSlot) {
  if (slot === 'main' && player.magicSelection === 'healing') {
    const { cost, name } = healingResource(player.hero), cooldown = (player.healingReadyAt ?? 0) - time;
    const status = healingPosePhase(player, time) !== undefined ? 'Casting' : cooldown > .01 ? `${(Math.ceil(cooldown * 10) / 10).toFixed(1)}s` : '';
    return { id: 'healing', name: `Healing · Rank ${healingRank(player.healingXp)}`, cost: `${cost} ${name}`, status };
  }
  const spell = equippedSpell(loadout, player.hero, slot, level);
  const cooldown = spell.mastery ? (player.masterySpellCooldowns?.get(spell.id) ?? 0) - time
    : spell.nativeSlot === 'main' ? player.fireCd : player.altCd;
  const cost = spellCostLabel(spell, arcana);
  const charge = player.castChargeSlot === slot ? (player.castCharge >= THREAD_CHARGE_TIME ? 'Release' : 'Charging') : '';
  const status = charge || (cooldown > .01 ? `${(Math.ceil(cooldown * 10) / 10).toFixed(1)}s` : '');
  return { id: spell.id, name: spell.name, cost, status };
}
