import type { Threshold } from './map';
import type { Sim } from './sim';
import type { Hazard, Player } from './types';

const heroWards = new WeakMap<Player, { damage: number; expires: number; spell: string }>();
const barricadeWards = new WeakMap<Threshold, { hits: number; expires: number; visual: Hazard }>();

export function applyHeroSpellWard(sim: Sim, player: Player, spell: string, damage: number, seconds: number) {
  heroWards.set(player, { spell, damage, expires: sim.time + seconds });
}

export function absorbHeroSpellWard(sim: Sim, player: Player, damage: number) {
  const ward = heroWards.get(player);
  if (!ward || damage <= 0) return damage;
  if (ward.expires <= sim.time) { heroWards.delete(player); return damage; }
  const blocked = Math.min(damage, ward.damage);
  ward.damage -= blocked;
  if (ward.damage <= 0) heroWards.delete(player);
  const t = sim.world.get(player.e, 'tf')!;
  sim.emit({ t: 'spellFx', id: ward.spell, x: t.x, y: t.y + 1.2, z: t.z, phase: 'impact' });
  return damage - blocked;
}

export function applyBarricadeSpellWard(sim: Sim, threshold: Threshold, spell: string, hits: number, seconds: number) {
  const old = barricadeWards.get(threshold);
  if (old) old.visual.life = 0;
  const [x, z] = threshold.inner;
  const visual: Hazard = { spell, kind: 'anchor', x, z, r: 1.1, life: seconds, maxLife: seconds, dps: 0, team: 0 };
  sim.hazards.push(visual);
  barricadeWards.set(threshold, { hits, expires: sim.time + seconds, visual });
}

export function absorbBarricadeSpellWard(sim: Sim, threshold: Threshold): boolean {
  const ward = barricadeWards.get(threshold);
  if (!ward) return false;
  if (ward.expires <= sim.time || ward.visual.life <= 0) {
    barricadeWards.delete(threshold);
    return false;
  }
  const [x, z] = threshold.inner;
  sim.emit({ t: 'spellFx', id: ward.visual.spell!, x, y: (sim.arena.terrainHeight?.(x, z) ?? 0) + 1, z, phase: 'impact' });
  if (--ward.hits <= 0) { ward.visual.life = 0; barricadeWards.delete(threshold); }
  return true;
}
