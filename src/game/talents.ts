// Deeper skill nodes (v0.9, §14.5): talent flags that change how a hero plays, not just a number. Each flag is bought in
// the hero's tree (meta/skills.ts) and reaches the sim through opts.skills. The hooks are called from the combat code
// (perfect parry, perfect dodge, finisher, kill, barricade repair). Christian's Last Stand predates this file (player.ts).
import type { Sim } from './sim';
import type { Entity } from '../engine/ecs';
import { gainResource } from './player';
import { compActor } from './companions';
export { TALENTS } from './data/talents';
const has = (sim: Sim, f: string) => sim.opts.skills.includes(f);
const heal = (sim: Sim, frac: number) => { const a = sim.playerActor; a.hp = Math.min(a.maxHp, a.hp + a.maxHp * frac); };
export function onPerfectParry(sim: Sim, from: Entity | null) {
  const a = from !== null ? sim.world.get(from, 'actor') : undefined; const p = sim.player;
  if (from !== null && a && !a.dead && has(sim, 'christian_ember_parry')) sim.applyBurn(from, 3, 8, { hero: p.hero, companion: -1 });
  if (a && !a.dead && has(sim, 'natalie_footnote')) { a.reveal = Math.max(a.reveal, 3); a.bound = Math.max(a.bound, 3); }
  if (has(sim, 'aseel_crystal')) p.mercyShield = Math.max(p.mercyShield, 25);
}
export function onPerfectDodge(sim: Sim) {
  const p = sim.player, t = sim.playerTf;
  if (has(sim, 'wayward_second_wind')) { p.stamina = Math.min(100, p.stamina + 40); p.grief = Math.min(100, p.grief + 15); }
  if (has(sim, 'kayfa_overcharge')) gainResource(p, 20);
  if (has(sim, 'amara_smoke')) p.stealthT = Math.max(p.stealthT, 2);
  if (has(sim, 'walter_unfold')) for (const e of sim.enemiesNear(t.x, t.z, 3)) { const et = sim.world.get(e, 'tf')!, ea = sim.world.get(e, 'actor')!; const l = Math.hypot(et.x - t.x, et.z - t.z) || 1; ea.knockX += ((et.x - t.x) / l) * 8; ea.knockZ += ((et.z - t.z) / l) * 8; }
}
export function onFinisher(sim: Sim, owner = sim) {
  const p = owner.player, t = owner.playerTf;
  if (has(owner, 'wayward_bow')) p.iframes = Math.max(p.iframes, 1.5);
  if (has(owner, 'edmund_rivet')) for (const e of sim.enemiesNear(t.x, t.z, 3.5)) { const en = sim.world.get(e, 'enemy')!; if (en.def.role === 'boss' || en.state === 'dead') continue; en.state = 'stagger'; en.t = Math.max(en.t, 0.9); }
  if (has(owner, 'bard_rally')) {
    heal(owner, 0.04);
    if (p.e !== sim.player.e && sim.player.state !== 'down' && sim.player.state !== 'dead') heal(sim, 0.1);
    for (const c of sim.companions) if (c.e !== p.e && c.state === 'active') { const ca = compActor(sim, c); ca.hp = Math.min(ca.maxHp, ca.hp + ca.maxHp * 0.1); }
  }
}
export function onPlayerKill(sim: Sim, revealed: boolean) { if (revealed && has(sim, 'stone_second_telling')) heal(sim, 0.03); }
export function onRepair(sim: Sim) { if (has(sim, 'edmund_overtime')) heal(sim, 0.03); }
export const circleSecs = (sim: Sim) => (has(sim, 'natalie_long_circle') ? 9 : 6);
