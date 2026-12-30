/** The small renderer surface needed by pickup visuals, kept easy to test without WebGL. */
export interface PickupParticleSink {
  particles: { push(...values: number[]): void };
  particlesAlpha: { push(...values: number[]): void };
}

/**
 * Draws the health pickup as a readable, low-poly healing vial:
 * round red liquid body, glass shoulders, narrow neck, gold rim and cork.
 * The layered billboard particles keep it visible in the horde without a
 * new texture or sprite dependency.
 */
export function drawHealthPotion(r: PickupParticleSink, x: number, y: number, z: number, time: number, id: number) {
  const bob = y + Math.sin(time * 3 + id) * 0.1;
  const pulse = 0.88 + Math.sin(time * 4 + id * 0.7) * 0.12;

  // Warm aura: the pickup remains legible through enemies and dark map zones.
  r.particles.push(x, bob, z, 0.64 * pulse, 1, 0.06, 0.02, 0.16, 0, 0, 0, 0);

  // Glass silhouette and red liquid, layered vertically to suggest the classic
  // round bottle instead of the old single red orb.
  r.particlesAlpha.push(x, bob - 0.16, z, 0.46, 1.0, 0.28, 0.22, 0.62, 0, 0, 0, 0);
  r.particlesAlpha.push(x, bob + 0.01, z, 0.54, 1.0, 0.44, 0.34, 0.42, 0, 0, 0, 0);
  r.particlesAlpha.push(x, bob + 0.18, z, 0.40, 1.0, 0.62, 0.52, 0.52, 0, 0, 0, 0);
  r.particles.push(x, bob - 0.16, z, 0.34, 1.0, 0.04, 0.01, 0.9, 0, 0, 0, 0);
  r.particles.push(x, bob + 0.01, z, 0.43, 0.95, 0.06, 0.02, 0.95, 0, 0, 0, 0);
  r.particles.push(x, bob + 0.16, z, 0.28, 0.9, 0.13, 0.04, 0.86, 0, 0, 0, 0);

  // Neck, rim and cork.
  r.particlesAlpha.push(x, bob + 0.31, z, 0.23, 0.95, 0.58, 0.35, 0.7, 0, 0, 0, 0);
  r.particlesAlpha.push(x, bob + 0.39, z, 0.19, 0.88, 0.63, 0.38, 0.85, 0, 0, 0, 0);
  r.particles.push(x, bob + 0.40, z, 0.22, 1.0, 0.58, 0.12, 0.8, 0, 0, 0, 0);
  r.particlesAlpha.push(x, bob + 0.48, z, 0.16, 0.52, 0.30, 0.16, 1.0, 0, 0, 0, 0);

  // A small glass highlight gives the bottle a readable edge while moving.
  r.particles.push(x - 0.15, bob + 0.07, z - 0.01, 0.07, 1.0, 0.8, 0.7, 0.9, 0, 0, 0, 0);
}
