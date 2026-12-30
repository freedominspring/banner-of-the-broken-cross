import type { MeshBuilder } from '../../engine/render/mesh';
import type { Renderer } from '../../engine/render/renderer';
import { LOTHEN_RADIUS, LOTHEN_SHELTERS, type CampaignParty } from '../campaign-party';

export function instrumentPose(party: CampaignParty, time: number) {
  const l = party.lothen!, yaw = party.simYaw;
  return { x: l.x + (party.carrying ? Math.cos(yaw) * 0.4 : 0), z: l.z - (party.carrying ? Math.sin(yaw) * 0.4 : 0), y: party.carrying ? 1.05 + Math.sin(time * 2.2) * 0.02 : 0.9 };
}

/** A small engraved red-glass instrument, not a humanoid placeholder. */
export function appendLothenMesh(m: MeshBuilder, party: CampaignParty, time: number) {
  const l = party.lothen; if (!l) return;
  const { x: bx, z: bz, y } = instrumentPose(party, time), scale = 0.4;
  const profile = [[0, 0.2], [0.04, 0.28], [0.27, 0.3], [0.43, 0.2], [0.48, 0.12], [0.64, 0.12], [0.69, 0.19]];
  for (let k = 0; k < profile.length - 1; k++) for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8;
    const [ya, ra] = profile[k], [yb, rb] = profile[k + 1];
    const point = (angle: number, radius: number, height: number) => [bx + Math.cos(angle) * radius * scale, y + height * scale, bz + Math.sin(angle) * radius * scale];
    const c = k === 0 || k >= 4 ? [0.7, 0.48, 0.22] : [0.51, 0.1, 0.14];
    m.quad(point(a, ra, ya), point(b, ra, ya), point(b, rb, yb), point(a, rb, yb), [Math.cos((a + b) / 2), 0.1, Math.sin((a + b) / 2)], c, k === 0 || k >= 4 ? 4 : 8);
    if (k === 2 && i % 2 === 0) {
      const x = bx + Math.cos(a) * 0.305 * scale, z = bz + Math.sin(a) * 0.305 * scale;
      m.box(x - 0.014 * scale, y + 0.15 * scale, z - 0.014 * scale, x + 0.014 * scale, y + 0.34 * scale, z + 0.014 * scale, [0.88, 0.7, 0.38], 4);
    }
  }
  m.box(bx - 0.07 * scale, y + 0.68 * scale, bz - 0.07 * scale, bx + 0.07 * scale, y + 0.74 * scale, bz + 0.07 * scale, [0.26, 0.25, 0.22], 4);
}

export function drawLothenVeil(r: Pick<Renderer, 'particles' | 'particlesAlpha' | 'decals'>, party: CampaignParty, time: number) {
  const l = party.lothen; if (!l) return;
  const pose = instrumentPose(party, time), y = pose.y + 0.19, pulse = 0.8 + Math.sin(time * 2.4) * 0.1;
  const intensity = party.lit ? pulse * (party.charge < 25 ? 0.55 + 0.45 * Math.sin(time * 17) ** 2 : 1) : 0.12;
  r.particles.push(pose.x, y, pose.z, 0.1, 0.86, 0.91, 1, intensity, 0, 0, 0, 0);
  if (party.lit) {
    const hidden = party.revealT <= 0;
    for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12 + time * (ring % 2 ? -0.5 : 0.5), radius = 0.16 + ring * 0.04;
      r.particles.push(pose.x + Math.cos(a) * radius, y + Math.sin(a * 2 + ring + time) * 0.1, pose.z + Math.sin(a) * radius, 0.016 + ring * 0.004, 0.77 + ring * 0.08, 0.84, 1, intensity, 0, 0, 0, 0);
    }
    r.decals.push(l.x, 0.04, l.z, LOTHEN_RADIUS, hidden ? 0.68 : 0.9, hidden ? 0.79 : 0.35, hidden ? 1 : 0.22, 0.24 * intensity, 5, 0, time, 0);
    for (let i = 0; i < 42; i++) {
      const a = i * 2.39996 + time * 0.12, radius = LOTHEN_RADIUS * Math.sqrt((i + 0.5) / 42), rise = (time * 0.22 + i * 0.31) % 2;
      r.particlesAlpha.push(l.x + Math.cos(a) * radius, 0.12 + rise, l.z + Math.sin(a) * radius, 0.025 + 0.015 * Math.sin(time + i) ** 2, 0.81, 0.86, 1, (1 - rise / 2) * 0.5 * intensity, 0, 0, 0, 0);
    }
  }
  for (const s of LOTHEN_SHELTERS) r.decals.push(s.x, 0.035, s.z, 4.5, 0.3, 0.65, 0.85, 0.24, 5, 0, time, 0);
}
