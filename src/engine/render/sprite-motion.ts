// Presentation only: no actor identities, sheet rows, gait or action clocks.
const TAU = Math.PI * 2;
const MAX_LEAN = Math.PI / 60; // Three degrees, including diagonal lean.
const TURN_RATE = 14;
const FAST_RATE = 16;
const SLOW_RATE = 6;
const BREATH_RATE = 6;
const BREATH_FREQUENCY = TAU / 4;

export interface SpriteMotionPose {
  /** World-space tilt of the body axis toward +X/+Z, radians; length <= 3 degrees. */
  readonly leanX: number;
  readonly leanZ: number;
  /** Vertical scale about the planted root, within 1 +/- .002; no root translation. */
  readonly scaleY: number;
}

export interface SpriteMotionState {
  readonly visualYaw: number;
  /** Internal filters; retain the entire returned state, never edit its fields. */
  readonly fastX: number;
  readonly fastZ: number;
  readonly slowX: number;
  readonly slowZ: number;
  readonly breathPhase: number;
  readonly breathAmount: number;
  readonly pose: SpriteMotionPose;
}

export interface SpriteMotionInput {
  /** Logical world yaw, 0 = +Z, atan2(x, z). Never write visualYaw back to aim. */
  readonly yaw: number;
  /** This presentation interval's elapsed seconds; <= 0 holds existing state. */
  readonly dt: number;
  /** Collision-resolved world velocity (units/second), not held movement input. */
  readonly velocityX: number;
  readonly velocityZ: number;
  /** Positive actor locomotion speed in the same units, for species-neutral lean. */
  readonly referenceSpeed: number;
  /** Pause/hitstop: hold facing, pose, filters and breathing, without catch-up. */
  readonly freeze?: boolean;
  /** Explicit discontinuity/reappearance: snap yaw and reset to a neutral pose. */
  readonly teleport?: boolean;
  /** Immediate facing for aim, block/parry or any other authoritative direction. */
  readonly snapFacing?: boolean;
  /**
   * natural (default): start/stop/strafe lean and tiny idle breathing.
   * combat: snap facing, neutral pose throughout windup/contact/recovery/charge.
   * talk: only tiny breathing (1 +/- .00075), no lean.
   * authored: neutral pose for swim/roll/hit/death/scripted gestures; use
   * snapFacing too when their authored facing must be exact.
   */
  readonly mode?: 'natural' | 'combat' | 'talk' | 'authored';
}

// Constant-time wrapping, including many complete turns. Antipodal ties turn -PI.
function wrap(yaw: number): number {
  return ((yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
}
function weight(rate: number, dt: number): number {
  return -Math.expm1(-rate * dt);
}
function follow(from: number, to: number, alpha: number): number {
  return from + (to - from) * alpha;
}

/** New/recycled actors start planted with immediate facing, even during pause. */
export function createSpriteMotion(yaw: number): SpriteMotionState {
  if (!Number.isFinite(yaw)) throw new RangeError('Sprite motion yaw must be finite');
  return {
    visualYaw: wrap(yaw), fastX: 0, fastZ: 0, slowX: 0, slowZ: 0,
    breathPhase: 0, breathAmount: 0, pose: { leanX: 0, leanZ: 0, scaleY: 1 },
  };
}

/**
 * Pure update; store one state per actor, sample ONCE per presentation interval
 * before rendering any cameras, and discard it on despawn/scene reset. Preserve
 * it through skin/gear/clip changes. undefined or teleport initializes immediately
 * (ignoring dt); otherwise freeze/zero dt wins over mode/snap changes. On resume,
 * pass only the current active interval, never the accumulated paused duration.
 * All numeric inputs must be finite, with referenceSpeed > 0. Teleports are an
 * explicit caller signal; this helper never infers them from speed or camera cuts.
 *
 * Simulation aim, gaitDirection and authored phase/time/contact remain logical
 * and unchanged. Only the draw payload uses visualYaw: each camera still selects
 * its own sheet row and retains its own hysteresis. Do not pass visualYaw into
 * the existing gait calculation or advance this state again for P2/equipment.
 *
 * Geometry contract: transform body AND all registered/stowed equipment around
 * the SAME planted root, after resolving their authored points. For q = point -
 * root and a = hypot(leanX, leanZ), first q.y *= scaleY, then add
 * q.y * tan(a) / a * (leanX, leanZ) to (q.x, q.z), taking the factor as 1 at a=0.
 * This common shear tilts the body axis by at most three degrees while keeping
 * ALL points on the planted foot plane fixed, including quadruped support points.
 * Project that common transform into each billboard view; do not separately
 * tilt equipment around its palm or move the actor's root/shadow. No artwork,
 * frame indices, contact phases, animation rates or physical-size calibration
 * are created/changed here. The caller integrates this transform into geometry.
 */
export function stepSpriteMotion(
  previous: SpriteMotionState | undefined,
  input: SpriteMotionInput,
): SpriteMotionState {
  const { yaw, dt, velocityX, velocityZ, referenceSpeed } = input;
  if (!Number.isFinite(yaw) || !Number.isFinite(dt)
    || !Number.isFinite(velocityX) || !Number.isFinite(velocityZ)
    || !Number.isFinite(referenceSpeed) || referenceSpeed <= 0) {
    throw new RangeError('Sprite motion requires finite inputs and positive referenceSpeed');
  }
  if (!previous || input.teleport) return createSpriteMotion(yaw);
  if (input.freeze || dt <= 0) return previous;

  const mode = input.mode ?? 'natural';
  const visualYaw = mode === 'combat' || input.snapFacing ? wrap(yaw)
    : wrap(previous.visualYaw + wrap(wrap(yaw) - previous.visualYaw) * weight(TURN_RATE, dt));
  // Normalize before filtering: haste or extreme impulses cannot exceed the cap.
  const speed = Math.hypot(velocityX, velocityZ);
  const divisor = Math.max(referenceSpeed, speed);
  const vx = velocityX / divisor, vz = velocityZ / divisor;
  const fast = weight(FAST_RATE, dt), slow = weight(SLOW_RATE, dt);
  // Clear hidden momentum during authored poses so it cannot leak on their exit.
  const natural = mode === 'natural';
  const fastX = natural ? follow(previous.fastX, vx, fast) : 0;
  const fastZ = natural ? follow(previous.fastZ, vz, fast) : 0;
  const slowX = natural ? follow(previous.slowX, vx, slow) : 0;
  const slowZ = natural ? follow(previous.slowZ, vz, slow) : 0;
  // A gentle sustained tilt plus the difference of two exact exponential filters
  // produces a start impulse and a short opposing brake, without per-frame dv/dt.
  let leanX = MAX_LEAN * (.45 * fastX + .85 * (fastX - slowX));
  let leanZ = MAX_LEAN * (.45 * fastZ + .85 * (fastZ - slowZ));
  const limit = Math.max(1, Math.hypot(leanX, leanZ) / MAX_LEAN);
  leanX /= limit; leanZ /= limit;

  const breathLimit = mode === 'talk' ? .00075 : .002;
  const breathTarget = mode === 'talk' ? breathLimit
    : natural ? breathLimit * Math.max(0, 1 - 10 * speed / referenceSpeed) : 0;
  const breathAmount = natural || mode === 'talk'
    ? Math.min(breathLimit, follow(previous.breathAmount, breathTarget, weight(BREATH_RATE, dt))) : 0;
  const breathPhase = (previous.breathPhase + BREATH_FREQUENCY * (dt % 4)) % TAU;
  return {
    visualYaw, fastX, fastZ, slowX, slowZ, breathPhase, breathAmount,
    pose: { leanX, leanZ, scaleY: 1 + breathAmount * Math.sin(breathPhase) },
  };
}
