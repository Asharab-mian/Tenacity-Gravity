import { WORLD } from './LevelData';

/**
 * Timeline for the 1000 m → 1060 m Cinematic Spectator Finale.
 *
 * Every visual beat is a pure function of `elapsed` (seconds since the finish
 * line) so the fixed 1/60 s simulation and the renderer stay frame-repeatable:
 *
 *   0.00 s  spectator autopilot gallops off through the summit (1000 m → 1060 m)
 *   3.56 s  automatic athletic leap launches toward the final summit cactus at 1030 m
 *   4.31 s  landing snow/dust burst; autopilot keeps cruising
 *   4.15 s  warm sun bloom / volumetric rays / golden motes ramp in (full by 6.30 s)
 *   6.48 s  camera pushes in and pans the runner to the center-right (~60% W)
 *   6.63 s  autopilot decelerates from full gallop; stops at 9.13 s at 1060 m
 *   8.68 s  crossfade into the heroic back-view sun-gaze pose (settled by 10.08 s)
 *   9.55 s  uplifting victory chord fires once
 *  10.35 s  HTML caption overlay begins its linear top→bottom traverse (18 s)
 *  28.35 s  caption traverse completes; sunlit sand settles across the fade zone
 *  28.50 s  post-caption action bar gently fades in
 */
const RUN_SPEED = WORLD.runSpeed;
const RUN_METERS = 60;
const RUN_DISTANCE_PX = RUN_METERS * WORLD.pixelsPerMeter;
/** Final 3D-shaded summit cactus sits 30 m past the 1000 m portal (at ~1030 m). */
const SUMMIT_CACTUS_METERS = 30;
const SUMMIT_CACTUS_RUN_DISTANCE_PX = SUMMIT_CACTUS_METERS * WORLD.pixelsPerMeter;
/** Smoothstep deceleration from full gallop to a stop (seconds). */
const DECEL_SECONDS = 2.5;
/** Cruise time before deceleration: covers 60 m minus the decel tail (v·t/2). */
const CRUISE_SECONDS = (RUN_DISTANCE_PX - RUN_SPEED * DECEL_SECONDS * 0.5) / RUN_SPEED;
const STOP_SECONDS = CRUISE_SECONDS + DECEL_SECONDS;
/**
 * Half of the 0.75 s full-jump horizontal travel (320 px/s × 0.375 s), so the
 * Markhor's automatic leap crests directly over the summit cactus at 1030 m.
 */
const LEAP_LEAD_PX = 120;
const LEAP_TAKEOFF_SECONDS = (SUMMIT_CACTUS_RUN_DISTANCE_PX - LEAP_LEAD_PX) / RUN_SPEED;

export const FINALE_TIMING = {
  /** Autopilot run length past the finish line (metres). */
  runMeters: RUN_METERS,
  runDistancePx: RUN_DISTANCE_PX,
  /** Distance from the 1000 m finish to the final summit cactus (metres / px). */
  summitCactusMeters: SUMMIT_CACTUS_METERS,
  summitCactusRunDistancePx: SUMMIT_CACTUS_RUN_DISTANCE_PX,
  /** Cruise → smoothstep deceleration → stop. */
  cruiseSeconds: CRUISE_SECONDS,
  decelStartSeconds: CRUISE_SECONDS,
  decelSeconds: DECEL_SECONDS,
  stopSeconds: STOP_SECONDS,
  /** Automatic athletic leap timing (takeoff; landing is resolved by Physics). */
  leapLeadPx: LEAP_LEAD_PX,
  leapTakeoffSeconds: LEAP_TAKEOFF_SECONDS,
  /** Camera push-in/pan to center-right, timed with the deceleration. */
  cameraStartSeconds: CRUISE_SECONDS - 0.15,
  cameraEndSeconds: STOP_SECONDS + 0.55,
  /** Crossfade window into the back-view sun-gaze pose. */
  gazeStartSeconds: STOP_SECONDS - 0.45,
  gazeEndSeconds: STOP_SECONDS + 0.95,
  /** Warm sun bloom + volumetric rays ramp (complete before the camera pans). */
  sunGlowStartSeconds: 4.15,
  sunGlowEndSeconds: 6.3,
  /** One-shot warm victory chord cue. */
  chordSeconds: STOP_SECONDS + 0.42,
  /** HTML caption overlay: linear top→bottom traverse (18 s) + calm settle. */
  captionsStartSeconds: STOP_SECONDS + 1.225,
  captionTravelSeconds: 18,
  /** Short settle after the captions exit before the action bar fades in. */
  actionBarDelaySeconds: 0.15,
  /** Eased final camera magnification. */
  zoom: 1.18,
  /** Final resting screen slot of the Markhor (center-right of the frame). */
  heroStopScreenX: 0.6,
  /** Cinematic letterbox bar height (CSS px, matched by the DOM overlay). */
  letterboxPx: 28,
} as const;

/** Seconds until the HTML caption traverse finishes and the sand has settled. */
export const FINALE_CAPTIONS_END_SECONDS =
  FINALE_TIMING.captionsStartSeconds + FINALE_TIMING.captionTravelSeconds;

/** Seconds until the Play Again / New Check-In action bar fades in. */
export const FINALE_ACTION_BAR_AT_SECONDS =
  FINALE_CAPTIONS_END_SECONDS + FINALE_TIMING.actionBarDelaySeconds;

/** Ground distance the autopilot covers before stopping (1000 m → 1060 m). */
export const FINALE_STOP_DISTANCE_PX = FINALE_TIMING.runDistancePx;

export interface FinaleRunState {
  /** Ground distance covered since the 1000 m finish line (px, 0 → 2520). */
  distancePx: number;
  /** Remaining speed as a 0..1 fraction of the normal run speed. */
  speedFactor: number;
  /** 0..1 smoothstep deceleration progress (0 while cruising, 1 at rest). */
  stopProgress: number;
}

export interface FinaleEnvelope {
  /** 0..1 smoothstep autopilot deceleration progress. */
  stopProgress: number;
  /** Remaining speed as a 0..1 fraction of the normal run speed. */
  speedFactor: number;
  /** 0..1 gallop → upright proud walk blend. */
  walkBlend: number;
  /** 0..1 ease-in-out camera pan/zoom progress. */
  cameraProgress: number;
  /** 0..1 crossfade into the back-view sun-gaze pose. */
  gazeProgress: number;
  /** 0..1 warm sun bloom, god-ray and golden particle intensity. */
  sunGlow: number;
}

export function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

export function smoothstep01(value: number): number {
  const u = clamp01(value);
  return u * u * (3 - 2 * u);
}

export function easeInOutCubic(value: number): number {
  const u = clamp01(value);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function windowProgress(elapsed: number, start: number, end: number): number {
  return clamp01((elapsed - start) / Math.max(0.0001, end - start));
}

/**
 * Exact autopilot ground travel + speed profile at `elapsed` seconds.
 * Cruise at full run speed, then an eased smoothstep deceleration whose
 * distance integral is analytically closed-form (so 60 m ends at rest at 1060 m).
 */
export function finaleRunState(elapsed: number): FinaleRunState {
  const t = Math.max(0, elapsed);
  if (t <= CRUISE_SECONDS) {
    return { distancePx: RUN_SPEED * t, speedFactor: 1, stopProgress: 0 };
  }
  if (t >= STOP_SECONDS) {
    return { distancePx: RUN_DISTANCE_PX, speedFactor: 0, stopProgress: 1 };
  }
  const u = (t - CRUISE_SECONDS) / DECEL_SECONDS;
  const stopProgress = smoothstep01(u);
  // ∫₀ᵘ (1 − (3s² − 2s³)) ds = u − u³ + ½u⁴, scaled by runSpeed · decelSeconds.
  const distancePx =
    RUN_SPEED * CRUISE_SECONDS +
    RUN_SPEED * DECEL_SECONDS * (u - u * u * u + 0.5 * u * u * u * u);
  return { distancePx, speedFactor: 1 - stopProgress, stopProgress };
}

/** Resolves every finale envelope for a given elapsed time (seconds). */
export function finaleEnvelope(elapsed: number): FinaleEnvelope {
  const t = Math.max(0, elapsed);
  const run = finaleRunState(t);
  const speedFactor = run.speedFactor;
  // Hold the gallop until roughly 70% speed, then settle into a proud walk.
  const walkBlend = 1 - smoothstep01((speedFactor - 0.18) / (0.7 - 0.18));
  const cameraProgress = easeInOutCubic(
    windowProgress(t, FINALE_TIMING.cameraStartSeconds, FINALE_TIMING.cameraEndSeconds),
  );
  const gazeProgress = smoothstep01(
    windowProgress(t, FINALE_TIMING.gazeStartSeconds, FINALE_TIMING.gazeEndSeconds),
  );
  const sunGlow = smoothstep01(
    windowProgress(t, FINALE_TIMING.sunGlowStartSeconds, FINALE_TIMING.sunGlowEndSeconds),
  );
  return {
    stopProgress: run.stopProgress,
    speedFactor,
    walkBlend,
    cameraProgress,
    gazeProgress,
    sunGlow,
  };
}
