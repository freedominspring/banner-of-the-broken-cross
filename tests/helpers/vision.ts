import type { CampaignSim } from '../../src/game/campaign-sim';
import { emptyCommand } from '../../src/game/types';

/** Exercise the real swim controller; do not teleport past a vision gate. */
export function swimThroughVision(sim: CampaignSim) {
  if (!sim.vision.active) sim.step(1 / 60, emptyCommand());
  for (let i = 0; i < 3000 && sim.vision.active; i++) {
    const target = sim.vision.target, cmd = emptyCommand();
    if (target) {
      const dx = target.x - sim.playerTf.x, dz = target.z - sim.playerTf.z, d = Math.hypot(dx, dz);
      if (d > 0.2) { cmd.moveX = -dx / d; cmd.moveY = dz / d; }
    }
    sim.step(0.1, cmd);
  }
  if (sim.vision.active) throw new Error(`Vision did not complete: ${sim.vision.phase}`);
}
