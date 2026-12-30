// Third-person follow, first-person firearm view, wall collision, and recoil.
// Pure math + grid, no GL.
import { mat4, perspective, lookAt, mul, clamp, wrapAngle, type Mat4, type Vec3 } from '../../engine/math';
import type { Grid } from '../../engine/grid';

export interface CamSettings { fov: number; shoulder: number; distance: number; shake: number }
export interface FollowCameraContext {
  /** The followed character's world X/Z velocity in metres per second. */
  velocity?: readonly [number, number];
  /** A nearby point worth including in the normal framing. */
  interest?: readonly [number, number];
  pressure?: number;
  /** Authored resting pitch for a scene that needs a specific sightline. */
  basePitch?: number;
  constrained?: boolean;
}

interface CameraUpdate {
  ads: number;
  shoulderSide: number;
  kick: { pitch: number; yaw: number };
  shake: [number, number, number];
  fovPunch: number;
  aspect: number;
  lockAt?: [number, number] | null;
  /** Scene bearing during normal play. Aiming and authored shots control their own orientation. */
  followYaw?: number;
  follow?: FollowCameraContext;
  allowControllerOrbit?: boolean;
  /** Explicit override for scripted view cuts. Omit to keep the input-selected view. */
  firstPerson?: boolean;
}

export const FIRST_PERSON_EYE_HEIGHT = 1.58;
const FIRST_PERSON_EYE_FORWARD = .12;
const FIRST_PERSON_NEAR = .045;
const FIRST_PERSON_PITCH = 1.42;
const FIRST_PERSON_RAY_PITCH = 1.49;
const FOLLOW_PITCH = 0.42;
const FOLLOW_DISTANCE = 0.9;
const BOOM_PADDING = 0.35;
const BOOM_HEADINGS = [Math.PI / 12, -Math.PI / 12, Math.PI / 6, -Math.PI / 6];
type Planar = [number, number];

/** A central ray and two offset rays keep the boom edges out of a glancing wall. */
function sweepFraction(grid: Grid, x: number, z: number, dx: number, dz: number, height: number, radius: number) {
  const length = Math.hypot(dx, dz);
  if (length < 1e-6) return 1;
  const nx = -dz / length * radius, nz = dx / length * radius;
  return Math.min(
    grid.raycast(x, z, x + dx, z + dz, height),
    grid.raycast(x + nx, z + nz, x + dx + nx, z + dz + nz, height),
    grid.raycast(x - nx, z - nz, x + dx - nx, z + dz - nz, height),
  );
}

function limitOffset(x: number, z: number, distance: number): Planar {
  const scale = Math.min(1, distance / (Math.hypot(x, z) || 1));
  return [x * scale, z * scale];
}

function clipOffset(grid: Grid, x: number, z: number, dx: number, dz: number, height: number): Planar {
  const fraction = sweepFraction(grid, x, z, dx, dz, Math.max(0.2, height), 0.22);
  return fraction === 1 ? [dx, dz] : limitOffset(dx, dz, Math.max(0, Math.hypot(dx, dz) * fraction - 0.16));
}

function availableBoom(grid: Grid, pivot: Vec3, yaw: number, pitch: number, distance: number) {
  const planar = Math.cos(pitch) * distance;
  const height = Math.max(0.2, pivot[1] + Math.min(0, Math.sin(pitch) * distance));
  const fraction = sweepFraction(grid, pivot[0], pivot[2], -Math.sin(yaw) * planar, -Math.cos(yaw) * planar, height, 0.28);
  return Math.max(0, distance * fraction - BOOM_PADDING);
}

export class OrbitCamera {
  yaw = 0; pitch = 0.22; dist = 4.2; fov = 70; eye: Vec3 = [0, 3, -4]; target: Vec3 = [0, 1.5, 0]; fwd: Vec3 = [0, 0, 1]; right: Vec3 = [1, 0, 0]; up: Vec3 = [0, 1, 0];
  proj = mat4(); view = mat4(); vp = mat4(); private sm: Vec3 = [0, 1.5, 0]; private colDist = 4.2;
  settings: CamSettings = { fov: 70, shoulder: 0.55, distance: 4.2, shake: 1 };
  private followFraming = 0;
  private aimKick = { pitch: 0, yaw: 0 };
  private followLead: Planar = [0, 0];
  private combatFraming = 0;
  private avoidanceYaw = 0;
  private pendingYaw = 0;
  private pendingYawTime = 0;
  private movementHeading?: number;
  private controllerOrbit?: { yaw: number; pitch: number };
  private recenteringOrbit = false;
  private firstPersonActive = false;
  private firstPersonPoseReady = false;

  get firstPerson() { return this.firstPersonActive; }

  /** Gunfire samples the last presented eye. A draw before its first render uses the actor's eye. */
  get aimEye(): Vec3 {
    return this.firstPerson && !this.firstPersonPoseReady ? [NaN, NaN, NaN] : this.eye;
  }

  setFirstPerson(active: boolean, facingYaw = this.yaw, keepHeading = false) {
    if (active === this.firstPersonActive) return;
    this.firstPersonActive = active;
    this.firstPersonPoseReady = false;
    this.movementHeading = undefined;
    this.controllerOrbit = undefined;
    this.recenteringOrbit = false;
    this.avoidanceYaw = this.pendingYaw = this.pendingYawTime = 0;
    this.pitch = active ? 0 : FOLLOW_PITCH;
    if (active) this.yaw = wrapAngle(facingYaw);
    else {
      this.colDist = this.settings.distance;
      if (keepHeading) this.rememberOrbit();
    }
    this.refreshAimRay();
  }

  /** Use the presented heading for a new gesture, then keep its world direction through automatic camera turns. */
  followInputYaw(x: number, z: number, anchor: number, turning = false) {
    const offset = this.avoidanceYaw;
    const heading = turning || this.controllerOrbit || this.recenteringOrbit ? this.yaw
      : anchor + clamp(wrapAngle(this.yaw - anchor), Math.min(0, offset), Math.max(0, offset));
    if (Math.hypot(x, z) <= .1) this.movementHeading = undefined;
    else if (turning || this.movementHeading === undefined) this.movementHeading = heading;
    return this.movementHeading ?? heading;
  }

  private clampRayPitch(pitch: number) {
    return this.firstPerson ? clamp(pitch, -FIRST_PERSON_RAY_PITCH, FIRST_PERSON_RAY_PITCH) : clamp(pitch, -1.0, 1.25);
  }
  private refreshAimRay() {
    this.aimYaw = this.yaw + this.aimKick.yaw;
    this.aimPitch = this.clampRayPitch(this.pitch - this.aimKick.pitch);
  }
  look(dyaw: number, dpitch: number) {
    this.yaw = wrapAngle(this.yaw + dyaw);
    this.pitch = this.firstPerson ? clamp(this.pitch + dpitch, -FIRST_PERSON_PITCH, FIRST_PERSON_PITCH)
      : clamp(this.pitch + dpitch, -0.9, 1.15);
    this.refreshAimRay();
  }
  /** Keep the selected view even at rest. Normal follow still frames motion and obstacles. */
  orbitWithStick(look?: readonly [number, number]): boolean {
    if (this.firstPerson || !look || (look[0] === 0 && look[1] === 0)) return false;
    this.look(...look);
    this.pitch = this.rememberOrbit().pitch;
    this.refreshAimRay();
    return true;
  }
  private rememberOrbit() {
    this.recenteringOrbit = false;
    return this.controllerOrbit = { yaw: this.yaw, pitch: clamp(this.pitch, -.55, .98) };
  }
  recenterOrbit() {
    this.recenteringOrbit ||= !!this.controllerOrbit;
    this.controllerOrbit = undefined;
  }
  /** Apply look to the next view after the current shot has been sampled. */
  orientAim(aiming: boolean, look?: readonly [number, number], fromController = false) {
    if (aiming && look) {
      this.look(...look);
      if (fromController && !this.firstPerson) this.rememberOrbit();
    } else this.refreshAimRay();
  }
  /** Hard cut used only while the campaign curtain is black between authored locations. */
  snap(px: number, py: number, pz: number, yaw?: number) {
    this.sm = [px, py + 1.55, pz];
    this.firstPersonPoseReady = false;
    this.colDist = this.settings.distance;
    this.followLead = [0, 0];
    this.combatFraming = 0;
    this.avoidanceYaw = this.pendingYaw = this.pendingYawTime = 0;
    this.movementHeading = undefined;
    this.controllerOrbit = undefined;
    this.recenteringOrbit = false;
    if (yaw !== undefined) this.yaw = wrapAngle(yaw);
    this.refreshAimRay();
  }
  private chooseFollowYaw(dt: number, grid: Grid, pivot: Vec3, anchor: number, pitch: number, distance: number) {
    const clearance = (offset: number) => availableBoom(grid, pivot, anchor + offset, pitch, distance);
    const straight = clearance(0);
    let wanted = this.avoidanceYaw;
    if (straight >= distance * 0.72) wanted = 0;
    else if (straight < distance * 0.48) {
      const score = (offset: number) => clearance(offset) - Math.abs(offset) * 0.55;
      const currentScore = wanted ? score(wanted) : straight;
      let bestScore = currentScore + 0.55;
      for (const candidate of [0, ...BOOM_HEADINGS]) {
        const candidateScore = candidate ? score(candidate) : straight;
        if (candidateScore > bestScore) { wanted = candidate; bestScore = candidateScore; }
      }
    }
    // Brief wall/opening changes should not roll a new angle in or out each frame.
    if (wanted !== this.pendingYaw) { this.pendingYaw = wanted; this.pendingYawTime = 0; }
    if (wanted !== this.avoidanceYaw) {
      this.pendingYawTime += dt;
      if (this.pendingYawTime >= (wanted ? 0.18 : 0.36)) this.avoidanceYaw = wanted;
    } else this.pendingYawTime = 0;
    return anchor + this.avoidanceYaw;
  }
  private viewAngles(o: CameraUpdate) {
    this.aimKick.yaw = o.kick.yaw;
    this.aimKick.pitch = o.kick.pitch;
    this.refreshAimRay();
    const yaw = this.aimYaw + o.shake[0], pitch = this.clampRayPitch(this.pitch - o.kick.pitch + o.shake[1]);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    this.fwd = [sy * cp, -sp, cy * cp]; this.right = [-cy, 0, sy];
    return [yaw, pitch] as const;
  }
  private projectView(o: CameraUpdate, near: number) {
    this.target = [this.eye[0] + this.fwd[0], this.eye[1] + this.fwd[1], this.eye[2] + this.fwd[2]];
    const r = this.right, f = this.fwd;
    this.up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    if (this.up[1] < 0) this.up = [-this.up[0], -this.up[1], -this.up[2]];
    this.fov = this.settings.fov + (this.settings.fov * 0.72 - this.settings.fov) * o.ads + o.fovPunch * 20;
    perspective(this.proj, (this.fov * Math.PI) / 180, o.aspect, near, 900);
    lookAt(this.view, this.eye, this.target, [o.shake[2], 1, 0]); mul(this.vp, this.proj, this.view);
  }
  private updateFirstPerson(px: number, py: number, pz: number, grid: Grid, o: CameraUpdate) {
    this.sm = [px, py + 1.55, pz];
    this.viewAngles(o);
    const height = py + FIRST_PERSON_EYE_HEIGHT;
    const dx = Math.sin(this.yaw) * FIRST_PERSON_EYE_FORWARD, dz = Math.cos(this.yaw) * FIRST_PERSON_EYE_FORWARD;
    const clear = sweepFraction(grid, px, pz, dx, dz, Math.max(.2, height), FIRST_PERSON_NEAR);
    const fraction = clear === 1 ? 1 : Math.max(0, clear - FIRST_PERSON_NEAR / FIRST_PERSON_EYE_FORWARD);
    this.eye = [px + dx * fraction, height, pz + dz * fraction];
    this.dist = 0;
    this.projectView(o, FIRST_PERSON_NEAR);
    this.firstPersonPoseReady = true;
  }
  /** ads 0..1, shoulder ±1, kick from FX recoil, shake offsets */
  update(dt: number, px: number, py: number, pz: number, grid: Grid, o: CameraUpdate) {
    if (o.firstPerson !== undefined) this.setFirstPerson(o.firstPerson);
    if (this.firstPerson) {
      this.updateFirstPerson(px, py, pz, grid, o);
      return;
    }
    const follow = o.followYaw === undefined ? undefined : o.follow;
    const orbit = o.followYaw !== undefined && o.allowControllerOrbit !== false && !o.lockAt ? this.controllerOrbit : undefined;
    const framingTarget = o.followYaw === undefined ? 0 : 1;
    this.followFraming += (framingTarget - this.followFraming) * (1 - Math.exp(-dt * 10));
    const k = 1 - Math.exp(-dt * 14);
    this.sm[0] += (px - this.sm[0]) * k; this.sm[1] += (py + 1.55 - this.sm[1]) * (1 - Math.exp(-dt * 8)); this.sm[2] += (pz - this.sm[2]) * k;
    const pressure = clamp(follow?.pressure ?? 0, 0, 1) * (follow?.constrained ? 0.3 : 1);
    this.combatFraming += (pressure - this.combatFraming) * (1 - Math.exp(-dt * 4));
    const framing = this.combatFraming * (1 - o.ads);
    const distance = this.settings.distance + FOLLOW_DISTANCE * this.followFraming + 1.9 * framing;
    const dist = distance + (1.7 - distance) * o.ads;
    const pitchTarget = orbit?.pitch ?? ((follow?.basePitch ?? FOLLOW_PITCH) + 0.14 * framing);

    const [baseX, baseZ] = follow ? clipOffset(grid, px, pz, this.sm[0] - px, this.sm[2] - pz, py + 1.55)
      : [this.sm[0] - px, this.sm[2] - pz];
    const focus: Vec3 = [px + baseX, this.sm[1] + 0.25 * o.ads, pz + baseZ];
    let desiredLead: Planar = [0, 0];
    if (follow) {
      const leadTime = follow.constrained ? 0.11 : 0.25;
      const [vx, vz] = follow.velocity ?? [0, 0];
      const interest = follow.interest;
      const interestWeight = orbit ? 0.08 : 0.16;
      const [ix, iz] = interest ? limitOffset((interest[0] - px) * interestWeight, (interest[1] - pz) * interestWeight, follow.constrained ? 0.18 : 0.85) : [0, 0];
      desiredLead = limitOffset(vx * leadTime + ix, vz * leadTime + iz, follow.constrained ? 0.48 : 1.55);
    }
    const leadRate = 1 - Math.exp(-dt * (follow ? 7 : 12));
    this.followLead = clipOffset(grid, focus[0], focus[2],
      this.followLead[0] + (desiredLead[0] - this.followLead[0]) * leadRate,
      this.followLead[1] + (desiredLead[1] - this.followLead[1]) * leadRate, focus[1]);
    focus[0] += this.followLead[0] * (1 - o.ads);
    focus[2] += this.followLead[1] * (1 - o.ads);

    let following = orbit?.yaw ?? o.followYaw;
    if (!orbit && following !== undefined && follow && !follow.constrained && !o.lockAt) {
      following = this.chooseFollowYaw(dt, grid, focus, following, pitchTarget, dist);
    } else this.avoidanceYaw = this.pendingYaw = this.pendingYawTime = 0;
    if (o.lockAt) { const want = Math.atan2(o.lockAt[0] - px, o.lockAt[1] - pz); const d = wrapAngle(want - this.yaw); this.yaw = wrapAngle(this.yaw + d * Math.min(1, dt * 6)); this.pitch += (0.3 - this.pitch) * Math.min(1, dt * 3); }
    else if (following !== undefined) {
      const turn = 1 - Math.exp(-dt * 6);
      this.yaw = wrapAngle(this.yaw + wrapAngle(following - this.yaw) * turn);
      this.pitch += (pitchTarget - this.pitch) * turn;
      if (this.recenteringOrbit && Math.abs(wrapAngle(following - this.yaw)) < 0.01) this.recenteringOrbit = false;
    }
    const [yaw, pitch] = this.viewAngles(o);
    const sh = (this.settings.shoulder * (1 - this.followFraming) + 0.15 * o.ads) * o.shoulderSide;
    const pivot: Vec3 = [focus[0] - this.right[0] * sh, focus[1], focus[2] - this.right[2] * sh];
    // collision: march the boom through the grid; pull in fast, ease out slowly
    const wx = pivot[0] - this.fwd[0] * dist, wz = pivot[2] - this.fwd[2] * dist; const wy = pivot[1] - this.fwd[1] * dist;
    const want = follow ? availableBoom(grid, pivot, yaw, pitch, dist)
      : Math.max(0.6, dist * grid.raycast(pivot[0], pivot[2], wx, wz, Math.max(0.2, Math.min(pivot[1], wy))) - BOOM_PADDING);
    this.colDist = want < this.colDist ? want : this.colDist + (want - this.colDist) * Math.min(1, dt * 3);
    const d = Math.min(this.colDist, dist);
    this.eye = [pivot[0] - this.fwd[0] * d, Math.max(0.35, pivot[1] - this.fwd[1] * d), pivot[2] - this.fwd[2] * d];
    this.projectView(o, .1);
    this.dist = d;
  }
  /** aim ray (crosshair) yaw/pitch — matches guns.aimDir: yaw 0 = +z, pitch positive = looking down; excludes shake */
  aimYaw = 0; aimPitch = 0;
}
export function worldToScreen(vp: Mat4, x: number, y: number, z: number, w: number, h: number): [number, number, boolean] {
  const X = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], Y = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], W = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  if (W <= 0.01) return [0, 0, false]; return [(X / W * 0.5 + 0.5) * w, (1 - (Y / W * 0.5 + 0.5)) * h, true];
}
