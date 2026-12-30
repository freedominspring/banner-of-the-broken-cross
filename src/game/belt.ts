// Consumable belt, radial picks and ping (§22.2–22.3; v0.7 §26 binding table).
import type { Sim } from './sim';
import type { Player, PlayerCommand } from './types';
import { CONSUMABLES } from './data/consumables';

export function useConsumable(sim: Sim, p: Player, slot: number): boolean {
  const s = p.belt[slot]; if (!s) return false; const def = CONSUMABLES[s.id]; const t = sim.playerTf;
  if (s.n <= 0) { sim.emit({ t: 'denied', reason: `No ${def.name} left` }); return false; }
  switch (s.id) {
    case 'draught': if (sim.playerActor.hp >= sim.playerActor.maxHp) { sim.emit({ t: 'denied', reason: 'Already at full health' }); return false; } p.healOverT = 2; break;
    case 'water': { // thrown: quench fire around you (dousing a rite is the Interact hold, see interact.ts)
      const before = sim.hazards.length; sim.hazards = sim.hazards.filter(h => !(h.kind === 'fire' && Math.hypot(h.x - t.x, h.z - t.z) < 4));
      sim.playerActor.burn = 0; sim.emit({ t: 'message', text: before !== sim.hazards.length ? 'Water hisses on the coals' : 'You empty the pail', kind: 'info' }); break;
    }
    case 'salt': p.saltT = 6; break;
    case 'ember_flask': { const fx = t.x + Math.sin(t.yaw) * 5, fz = t.z + Math.cos(t.yaw) * 5; sim.hazards.push({ kind: 'fire', x: fx, z: fz, r: 3, life: 4, maxLife: 4, dps: 22, team: 0 }); break; }
  }
  s.n--; sim.emit({ t: 'message', text: `${def.name} (${s.n} left)`, kind: 'info' }); return true;
}
export function giveConsumable(sim: Sim, p: Player, id: Player['belt'][number]['id'], n = 1): boolean {
  const s = p.belt.find(b => b.id === id); if (!s) return false; const max = CONSUMABLES[id].max; if (s.n >= max) return false;
  s.n = Math.min(max, s.n + n); return true;
}

export function stepBelt(sim: Sim, p: Player, cmd: PlayerCommand, dt: number) {
  if (cmd.consumable >= 0) { p.beltSel = cmd.consumable; useConsumable(sim, p, cmd.consumable); }
  if (cmd.consumableCycle) { p.beltSel = (p.beltSel + 1) % p.belt.length; sim.emit({ t: 'message', text: `Belt: ${CONSUMABLES[p.belt[p.beltSel].id].name} (${p.belt[p.beltSel].n})` }); }
  if (cmd.consumableUse) useConsumable(sim, p, p.beltSel);
  if (p.healOverT > 0) { const a = sim.playerActor; const k = Math.min(dt, p.healOverT); p.healOverT -= dt; a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.175 * k); }
  if (p.saltT > 0) { p.saltT -= dt; const t = sim.playerTf; for (const e of sim.enemiesNear(t.x, t.z, 10)) { const a = sim.world.get(e, 'actor')!; a.reveal = Math.max(a.reveal, 0.5); } }
  // ping: mark the enemy under the crosshair (or a point ahead) for 6s; companions (M2) will act on it
  p.pingT -= dt;
  if (cmd.ping) {
    const t = sim.playerTf; const fx = Math.sin(cmd.camYaw), fz = Math.cos(cmd.camYaw); let best = -1, bs = 0.97;
    for (const e of sim.enemiesNear(t.x, t.z, 30)) { const et = sim.world.get(e, 'tf')!; const dx = et.x - t.x, dz = et.z - t.z; const l = Math.hypot(dx, dz) || 1; const c = (dx * fx + dz * fz) / l; if (c > bs) { bs = c; best = e; } }
    p.pingE = best; p.pingT = 6; if (best >= 0) { const et = sim.world.get(best, 'tf')!; p.pingX = et.x; p.pingZ = et.z; } else { p.pingX = t.x + fx * 10; p.pingZ = t.z + fz * 10; }
    sim.emit({ t: 'ping', x: p.pingX, z: p.pingZ, e: best });
  }
  if (p.pingT > 0 && p.pingE >= 0) { const et = sim.world.get(p.pingE, 'tf'); const a = sim.world.get(p.pingE, 'actor'); if (!et || !a || a.dead) p.pingE = -1; else { p.pingX = et.x; p.pingZ = et.z; } }
  if (cmd.companionOrder && !sim.companions.length) sim.emit({ t: 'message', text: `Companion order "${cmd.companionOrder}": no companions on this run (bring one from the Bronze Doors)`, kind: 'info' });
}

/** The wheel selects either Destruction or innate Healing within Magic mode. */
export function applyRadialPick(p: Player, pick: string): { mode: Player['mode']; gunSlot?: number; melee?: number; magicSelection?: Player['magicSelection'] } | null {
  switch (pick) {
    case 'melee': return { mode: 'melee' };
    case 'sig': return { mode: 'melee', melee: -1 };
    case 'spoil': { const i = p.spoils.findIndex(s => s && !s.gun); return i >= 0 ? { mode: 'melee', melee: i } : null; }
    case 'g0': case 'g1': { const i = pick === 'g0' ? 0 : 1; return p.spoils[i]?.gun ? { mode: 'gun', gunSlot: i } : null; }
    case 'magic': return { mode: 'magic' };
    case 'healing': return { mode: 'magic', magicSelection: 'healing' };
  }
  return null;
}
