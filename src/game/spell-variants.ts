import { dist2, wrapAngle } from '../engine/math';
import { arcanaSpellCost, arcanaSpellDuration, type MasterySpell } from './data/spell-variants';
import { spawnProj } from './guns';
import { playerDamageMul, spendResource, tierMul } from './player';
import { applyBarricadeSpellWard, applyHeroSpellWard } from './spell-wards';
import { onRepair } from './talents';
import type { Sim } from './sim';
import type { Player, PlayerCommand } from './types';

type Vec3 = [number, number, number];

export function castMasterySpell(sim: Sim, p: Player, cmd: PlayerCommand, spell: MasterySpell, origin: Vec3, direction: Vec3, aimPoint: Vec3): boolean {
  if ((p.masterySpellCooldowns?.get(spell.id) ?? -Infinity) > sim.time) return false;
  const t = sim.playerTf, arcana = sim.opts.heroAttributes.magic;
  const threshold = spell.id === 'edmund:copper-stitch' || spell.id === 'edmund:forge-lock' ? aimedBarricade(sim, cmd.camYaw) : undefined;
  if (threshold === -1) { sim.emit({ t: 'denied', reason: 'Aim at a damaged barricade within 7 metres' }); return false; }
  if (!spendResource(sim, p, arcanaSpellCost(spell.cost, arcana), true)) return false;

  (p.masterySpellCooldowns ??= new Map()).set(spell.id, sim.time + spell.cooldown);
  p.idleT = 0;
  t.yaw = cmd.camYaw;
  const power = playerDamageMul(sim, p) * tierMul(p.signatureTier);
  const owner = sim.rewardOwner(p.hero);
  const burn = (enemy: number, seconds: number, dps: number) => sim.applyBurn(enemy, arcanaSpellDuration(seconds, arcana), dps * power, owner);
  const hit = (enemy: number, damage: number, knock: number, stun: number, guardBreak = false) => sim.damageEnemy(enemy, damage * power,
    { source: 'magic', kind: spell.id, hero: owner.hero, companion: owner.companion, profileId: owner.profileId, fromX: t.x, fromZ: t.z, knock, stun, guardBreak });
  const reveal = (enemy: number, seconds: number) => {
    const actor = sim.world.get(enemy, 'actor')!;
    actor.reveal = Math.max(actor.reveal, arcanaSpellDuration(seconds, arcana));
  };
  let effect: Vec3 = [t.x, t.y + 1.25, t.z];
  switch (spell.id) {
    case 'christian:hearth-ward': applyHeroSpellWard(sim, p, spell.id, 14, 4); break;
    case 'christian:furnace-arc':
      for (const e of visibleEnemies(sim, t.x, t.z, 4, cmd.camYaw, .58)) hit(e, 17, 1.2, .50, true);
      effect = forward(sim, cmd.camYaw, 2);
      break;
    case 'christian:cinder-seal':
      effect = placedEffect(sim, cmd.camYaw, aimPoint, 8);
      for (const e of visibleEnemies(sim, effect[0], effect[2], 2.4)) burn(e, 3, 8);
      break;
    case 'christian:witness-fire':
      for (const e of visibleEnemies(sim, t.x, t.z, 5.5, cmd.camYaw, .8)) {
        if (!hit(e, 14, 1.3, .6, true)) burn(e, 3, 7);
      }
      applyHeroSpellWard(sim, p, spell.id, 10, 3);
      effect = forward(sim, cmd.camYaw, 2.5);
      break;
    case 'natalie:lantern-thread':
    case 'natalie:shearing-thread': {
      const revealShot = spell.id === 'natalie:lantern-thread';
      spawnProj(sim, origin, direction, revealShot ? 44 : 54, { spell: spell.id, kind: 'thread', dmg: (revealShot ? 12 : 29) * power,
        radius: .19, pierce: revealShot ? 0 : 2, knock: .25, life: 1.6, ...(revealShot ? { mark: arcanaSpellDuration(5, arcana) } : {}), color: [.43, .76, 1] });
      effect = origin;
      break;
    }
    case 'natalie:radiant-peel':
      for (const e of visibleEnemies(sim, t.x, t.z, 4.4)) hit(e, 11, 5.5, .52);
      break;
    case 'natalie:binding-lattice':
      effect = placedEffect(sim, cmd.camYaw, aimPoint, 9);
      for (const e of visibleEnemies(sim, effect[0], effect[2], 2.8)) {
        const actor = sim.world.get(e, 'actor')!, enemy = sim.world.get(e, 'enemy')!;
        const binding = enemy.def.bodyless && (actor.reveal > 0 || actor.bound > 0);
        if (!hit(e, binding ? 38 : 15, .4, .16)) { reveal(e, 5); actor.chill = Math.max(actor.chill, 1.4); }
      }
      break;
    case 'edmund:copper-stitch':
    case 'edmund:forge-lock': {
      const index = threshold!, barricade = sim.arena.thresholds[index], strong = spell.id === 'edmund:forge-lock';
      const count = Math.min(strong ? 2 : 1, barricade.maxSegments - barricade.segments);
      sim.setBarricade(index, barricade.segments + count);
      sim.stats.repairs += count;
      onRepair(sim);
      sim.emit({ t: 'barricade', ti: index, segments: barricade.segments, repaired: true });
      applyBarricadeSpellWard(sim, barricade, spell.id, strong ? 2 : 1, strong ? 4 : 3);
      const [x, z] = barricade.inner;
      effect = [x, (sim.arena.terrainHeight?.(x, z) ?? t.y) + 1.1, z];
      if (strong) for (const e of visibleEnemies(sim, x, z, 3.25)) hit(e, 10, 1.5, .65);
      break;
    }
    case 'edmund:rivet-pulse':
      for (const e of visibleEnemies(sim, t.x, t.z, 4.6, cmd.camYaw, .76)) hit(e, 12, 2, .72);
      effect = forward(sim, cmd.camYaw, 2);
      break;
    case 'edmund:copper-screen':
      spawnProj(sim, origin, direction, 9, { spell: spell.id, kind: 'spark', dmg: 7 * power, radius: 1.15,
        pierce: 10, eatsProjectiles: true, life: .75, knock: 1, stun: .45, color: [.7, 1, .9] });
      effect = origin;
      break;
  }
  sim.emit({ t: 'cast', kind: spell.name, x: effect[0], y: effect[1], z: effect[2] });
  sim.emit({ t: 'spellFx', id: spell.id, x: effect[0], y: effect[1], z: effect[2] });
  return true;
}

function aimedBarricade(sim: Sim, yaw: number) {
  const t = sim.playerTf;
  let best = -1, nearest = 49;
  for (const [index, threshold] of sim.arena.thresholds.entries()) {
    const [x, z] = threshold.inner;
    const distance = dist2(t.x, t.z, x, z);
    if (distance >= nearest || threshold.segments >= threshold.maxSegments) continue;
    if (distance > 2.25 && Math.abs(wrapAngle(Math.atan2(x - t.x, z - t.z) - yaw)) > .7) continue;
    if (!sim.arena.grid.los(t.x, t.z, x, z, 1.2)) continue;
    best = index;
    nearest = distance;
  }
  return best;
}

function visibleEnemies(sim: Sim, x: number, z: number, radius: number, yaw = 0, arc = Math.PI) {
  return sim.enemiesNear(x, z, radius).filter(e => {
    const et = sim.world.get(e, 'tf')!;
    return Math.abs(wrapAngle(Math.atan2(et.x - x, et.z - z) - yaw)) <= arc && sim.arena.grid.los(x, z, et.x, et.z, 1.2);
  });
}

function forward(sim: Sim, yaw: number, distance: number): Vec3 {
  const t = sim.playerTf, x = t.x + Math.sin(yaw) * distance, z = t.z + Math.cos(yaw) * distance;
  const reachable = Math.max(0, sim.arena.grid.raycast(t.x, t.z, x, z, 1.2) - .02);
  return [t.x + (x - t.x) * reachable, t.y + 1.05, t.z + (z - t.z) * reachable];
}

function placedEffect(sim: Sim, yaw: number, aim: Vec3, range: number): Vec3 {
  const t = sim.playerTf;
  const aimDepth = (aim[0] - t.x) * Math.sin(yaw) + (aim[2] - t.z) * Math.cos(yaw);
  return forward(sim, yaw, Math.max(1, Math.min(aimDepth, range)));
}
