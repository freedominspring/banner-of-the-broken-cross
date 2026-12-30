import type { ObjectiveGuidance } from '../objectives';
import type { LightU } from '../../engine/render/renderer';

interface GuidanceSink {
  decals: { push(...values: number[]): void };
  particles: { push(...values: number[]): void };
}

/** Gold light, a true-sized standing circle, and rising motes identify the
 * current place/person/item. Terrain grounding matters on the Beatitudes hill. */
export function drawObjectiveGlow(r: GuidanceSink, guidance: ObjectiveGuidance | null, time: number): LightU | null {
  const t = guidance?.objective.target;
  if (!t) return null;
  const pulse = 0.9 + 0.1 * Math.sin(time * 3);
  const radius = t.kind === 'place' ? t.radius : 0.85;
  r.decals.push(t.x, t.y + 0.06, t.z, radius, 1, 0.72, 0.12, pulse, 5, 0, time, 0);
  r.decals.push(t.x, t.y + 0.05, t.z, Math.min(radius, 1.7), 1, 0.57, 0.06, 0.42 * pulse, 2, 0, time, 0);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI * 2 / 12 + time * 0.25;
    const height = (time * 0.42 + i / 12) % 1 * 1.8;
    r.particles.push(t.x + Math.cos(angle) * radius * 0.85, t.y + 0.15 + height, t.z + Math.sin(angle) * radius * 0.85, 0.055 + 0.025 * pulse, 1, 0.72, 0.16, 0.65 * (1 - height / 2.2), 0, 0, 0, 0);
  }
  return { x: t.x, y: t.y + 1.15, z: t.z, r: 5, cr: 1, cg: 0.64, cb: 0.12, i: 1.4 * pulse };
}
