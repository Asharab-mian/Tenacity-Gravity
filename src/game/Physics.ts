/**
 * Exact vertical physics for the Markhor's jump. Distances are CSS pixels and
 * time is seconds; `vy` follows screen convention (negative = rising, positive
 * = falling), matching the renderer's air-tilt math.
 */

/** Fixed simulation step — physics never sees a variable dt. */
export const FIXED_DT = 1 / 60;
/** A single frame never contributes more than 50 ms of simulation. */
export const MAX_FRAME_DELTA = 0.05;
/** Caps catch-up work so a slow frame cannot spiral. */
export const MAX_STEPS_PER_FRAME = 5;

/** Downward acceleration while airborne (px/s²). */
export const GRAVITY = 1950;
/**
 * Takeoff velocity (px/s): −720 px/s, i.e. 720 px/s upward.
 * Combined with apex hang-time, a full jump crests around ~128px —
 * comfortably above the 62px cactus hitbox — with a ~0.75s airtime.
 */
export const JUMP_VELOCITY = -720;
/** Downward acceleration while Down/Lean is held mid-air (px/s²): snappy fast-fall. */
export const FAST_FALL_GRAVITY = 3600;
/** Softens gravity near the peak so the arc levels into a floaty apex hang-time. */
export const APEX_GRAVITY_FACTOR = 0.72;
/** Vertical speed band (px/s around 0) where apex hang-time smoothly applies. */
export const APEX_VELOCITY_THRESHOLD = 160;
/** A Jump pressed up to 140ms before touchdown fires immediately on landing. */
export const JUMP_BUFFER_SECONDS = 0.14;
/** Remaining upward speed is multiplied by this when Jump is released early. */
export const JUMP_CUT_MULTIPLIER = 0.62;
/**
 * Minimum full-power rise before an early release can trim a jump, so even a
 * quick Space tap sails comfortably over the 72px cactus.
 */
export const JUMP_MIN_RISE_SECONDS = 0.16;

export interface VerticalStepResult {
  elevation: number;
  vy: number;
  landed: boolean;
}

/**
 * Semi-implicit Euler integration for a body whose height is measured upward
 * from the grass (elevation 0). `vy` is screen-space (negative = rising), so
 * gravity adds to it and it subtracts from the elevation.
 *
 * Near the peak (|vy| < APEX_VELOCITY_THRESHOLD) gravity eases gently for a
 * natural hang-time float unless fast-fall is held.
 */
export function integrateVertical(
  elevation: number,
  vy: number,
  dt: number,
  fastFall = false,
  floorElevation = 0,
): VerticalStepResult {
  let gravity: number;
  if (fastFall) {
    gravity = FAST_FALL_GRAVITY;
  } else if (Math.abs(vy) < APEX_VELOCITY_THRESHOLD) {
    const t = Math.abs(vy) / APEX_VELOCITY_THRESHOLD; // 0 at peak, 1 at band edge
    gravity = GRAVITY * (APEX_GRAVITY_FACTOR + (1 - APEX_GRAVITY_FACTOR) * t);
  } else {
    gravity = GRAVITY;
  }
  const nextVy = vy + gravity * dt;
  const nextElevation = elevation - nextVy * dt;
  if (nextElevation <= floorElevation && nextVy >= 0) {
    return { elevation: floorElevation, vy: 0, landed: true };
  }
  return { elevation: nextElevation, vy: nextVy, landed: false };
}

/**
 * Heavy, smooth rise easing for the Rising Ground block: a slow start, strong
 * mid-lift and a soft settle so the top lands exactly flush without a pop.
 */
export function easedRiseProgress(t: number): number {
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

/** Variable-height jump: releasing Jump early trims the remaining rise (negative vy). */
export function applyJumpCut(vy: number): number {
  return vy < 0 ? vy * JUMP_CUT_MULTIPLIER : vy;
}

/**
 * Closed-form apex of a full (held) jump, kept as a pure helper so gameplay
 * tuning can be sanity-checked without booting the engine.
 */
export function fullJumpApex(): number {
  return (JUMP_VELOCITY * JUMP_VELOCITY) / (2 * GRAVITY);
}

/** Full airtime (seconds) of an uncut jump landing at the same elevation. */
export function fullJumpAirtime(): number {
  return (2 * Math.abs(JUMP_VELOCITY)) / GRAVITY;
}

export interface AxisAlignedBox {
  left: number;
  right: number;
  /** Height of the bottom edge above the grass. */
  bottom: number;
  /** Height of the top edge above the grass. */
  top: number;
}

export function boxesOverlap(a: AxisAlignedBox, b: AxisAlignedBox): boolean {
  return a.left < b.right && a.right > b.left && a.top > b.bottom && a.bottom < b.top;
}

/** Moves `current` toward `target` by at most `maxDelta` (linear approach). */
export function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return target;
}

/** Ease-out cubic, used for the knock-back tilt. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  return 1 - Math.pow(1 - clamped, 3);
}
