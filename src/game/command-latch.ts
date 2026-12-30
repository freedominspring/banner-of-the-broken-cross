import type { PlayerCommand } from './types';
import { COMBAT_BUFFER_SECONDS } from './combat-timing';

const combatEdges = ['light', 'heavyPress', 'execution', 'blockPress', 'dodge', 'reload', 'firePress', 'alt', 'ability1', 'ability2', 'ultimate', 'quickSwap', 'swapInMode', 'quickMelee', 'swapMelee', 'cycleRanged', 'shoulderSwap'] as const;
type CombatEdge = typeof combatEdges[number];

/** Preserve fresh gameplay edges across render frames without replaying them across fixed steps. */
export class CommandLatch {
  private edges = new Map<CombatEdge, number>();
  private context: string | undefined;
  private radial?: { choice: string; expires: number };

  capture(command: PlayerCommand, now: number, context: string | undefined) {
    if (context === undefined || context !== this.context) this.clear();
    this.context = context;
    if (context !== undefined && command.radialPick) this.radial = { choice: command.radialPick, expires: now + COMBAT_BUFFER_SECONDS };
    if (command.light || command.heavyPress) {
      this.edges.delete('light');
      this.edges.delete('heavyPress');
      if (command.heavyPress) command.light = false;
    }
    for (const edge of combatEdges) {
      if (context !== undefined && command[edge]) this.edges.set(edge, now + COMBAT_BUFFER_SECONDS);
      command[edge] = false;
    }
  }

  deliver(command: PlayerCommand, now: number) {
    for (const [edge, until] of this.edges) command[edge] = command[edge] || now <= until;
    if (this.radial && now <= this.radial.expires) command.radialPick ||= this.radial.choice;
    this.radial = undefined;
    this.edges.clear();
  }

  clear() {
    this.edges.clear();
    this.context = undefined;
    this.radial = undefined;
  }
}
