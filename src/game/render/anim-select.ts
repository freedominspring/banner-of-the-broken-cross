// Which sprite animation a player state plays. Pure, so the mapping is unit-tested (tests/sprites.test.ts).
import type { Player } from '../types';
export function playerAnim(p: Pick<Player, 'state' | 'attack' | 'blockHeld' | 'mode' | 'aiming' | 'fireCd' | 'parryT'>, moving: boolean): string {
  switch (p.state) {
    case 'dead': return 'death';
    case 'down': return 'downed';
    case 'dodge': return 'dodge';
    case 'hit': return 'hit';
    case 'finisher': return 'finisher';
    case 'attack': return p.attack && p.attack.kind !== 'light' ? 'heavy' : 'light1';
    case 'ability': case 'charge': case 'font': return 'cast';
  }
  if (p.blockHeld) return p.parryT > 0 ? 'parry' : 'block';
  if (p.mode !== 'melee' && (p.aiming || p.fireCd > -0.4)) return 'ranged';
  return moving ? 'run' : 'idle';
}
