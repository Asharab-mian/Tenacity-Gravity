/**
 * Plain data contracts shared by the engine, the physics helpers and the renderer.
 * Everything here is mutable simulation data owned by `GameEngine` — never React state.
 */

/**
 * Shared hero motion envelopes (presentation timings + poses):
 * - `launchTilt`: nose-up pitch (rad) while rising out of a jump launch.
 * - `apexTilt`: level pitch (rad) held across the apex hang-time.
 * - `landSquashScaleY`: vertical scale at touchdown (knee-bend compression).
 * - `landSquashRecovery`: seconds for the landing squash to ease back to 1.
 * - `leanTilt` / `leanScaleX` / `leanScaleY`: athletic power-slide pose
 *   (rotated forward +0.55 rad ≈ +31.5°, lengthened 1.12×, compressed 0.54×
 *   about groundY — silhouette top stays ≈52.7px, matching the 52px hitbox).
 * - `leanInSeconds`: spring settle target for leanProgress (110ms).
 * - Near-miss: eagle close-dodge threshold, micro-slowdown scale + duration.
 */
export const HERO_MOTION = {
  launchTilt: -0.2,
  apexTilt: 0,
  landSquashScaleY: 0.84,
  landSquashRecovery: 0.12,
  leanTilt: 0.55,
  leanScaleX: 1.12,
  leanScaleY: 0.54,
  leanInSeconds: 0.11,
  nearMissLeanThreshold: 0.7,
  nearMissSlowMoScale: 0.65,
  nearMissSlowMoSeconds: 0.06,
} as const;

export type RunPhase = 'running' | 'impact' | 'victory';
export type HitCause = 'cactus' | 'eagle';
/** Quote banner causes: hazard reflections plus the signature Rising Ground rescue. */
export type QuoteCause = HitCause | 'pillar';
export type InputKey = 'jump' | 'lean';
export type EagleState = 'warning' | 'flying';
export type PillarState = 'dormant' | 'rising' | 'locked';

export interface PlayerState {
  /** Feet height above the grass in CSS pixels (0 = standing on the grass). */
  elevation: number;
  /** Elevation before the latest fixed step, used for render interpolation. */
  prevElevation: number;
  /** Vertical velocity in px/s; screen convention (negative = rising, positive = falling). */
  vy: number;
  grounded: boolean;
  /** True while Lean is held and the Markhor is on the grass. */
  leaning: boolean;
  /** Smoothed 0..1 lean progress (critically damped spring, ~110ms) driving the power-slide pose + hitbox. */
  leanProgress: number;
  /** True while Down/Lean is held mid-air (snappy fast-fall slide). */
  fastFalling: boolean;
  /** Distance-driven run-cycle phase (radians); TAU = one full two-leg stride. */
  runPhase: number;
  /** Allows exactly one variable-height jump cut per jump. */
  canCutJump: boolean;
  /** Knock-back tumble (radians) while the impact shake plays. */
  hitTilt: number;
  /** 0..1 landing squash impulse set on touchdown, decaying to 0 (purely feel/visuals). */
  landImpact: number;
  /** 0..1 takeoff launch impulse set on jump, decaying to 0 (purely feel/visuals). */
  takeoffImpact: number;
  /** True while standing on the Rising Ground block as it lifts him back to ground level. */
  ridingPillar: boolean;
}

/**
 * A canyon gap cut cleanly from the grassy ground. Once the Markhor leaps into
 * it, its `pillarState` runs dormant → rising → locked, with the block top
 * finishing exactly flush at `groundTop` (pillarProgress = 1).
 */
export interface GapEntity {
  id: number;
  /** World x of the left cliff edge. */
  x: number;
  /** Gap width in px (520–600). */
  width: number;
  pillarState: PillarState;
  /** 0..1 linear rise progress (0 = catch depth below ground, 1 = flush bridge). */
  pillarProgress: number;
  /** Seconds since the block locked flush (drives post-lock glow settle). */
  lockedAge: number;
}

export interface CactusEntity {
  id: number;
  /** World x of the trunk centre. */
  x: number;
  /** Visual width in px (44px). */
  width: number;
  /** Visual height in px (72px). */
  height: number;
  variant: 0 | 1;
  /** Inner hitbox top above the grass (px, 62px). */
  hitHeight: number;
  /** Inner hitbox half-width (px, 16px → 32px wide). */
  halfWidth: number;
  /** True for the ceremonial 3D-shaded summit cactus the finale autopilot leaps over. */
  summit?: boolean;
}

export interface EagleEntity {
  id: number;
  /** Gap between the grass and the eagle's lowest point (px). */
  clearance: number;
  /** World x of the eagle sprite centre. */
  x: number;
  state: EagleState;
  /** Seconds left on the right-edge warning. */
  warningLeft: number;
  /** True once the eagle has passed the Markhor without a hit. */
  passed: boolean;
  /** Wing/flight animation phase. */
  phase: number;
  /** Countdown (s) until the next feather sheds behind the wings. */
  featherClock: number;
  /** True once this pass triggered its close-call gust ring + badge. */
  nearMissed: boolean;
}

export type ParticleKind =
  | 'dust'
  | 'spark'
  | 'feather'
  | 'leaf'
  /** Cut grass blade kicked up by a power-slide or landing. */
  | 'blade'
  /** Earth clod kicked up by a landing. */
  | 'clod'
  /** Horizontal sliding friction trail left along the grass. */
  | 'streak'
  /** Expanding elliptical wind-gust / shockwave ring. */
  | 'ring'
  /** Soft glowing golden mote drifting upward from a rising block. */
  | 'mote';

export interface Particle {
  kind: ParticleKind;
  /** World x. */
  x: number;
  /** Height above the grass. */
  altitude: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  life: number;
  maxLife: number;
  size: number;
  rotation: number;
  spin: number;
  color: string;
}

export interface FloatingText {
  id: number;
  x: number;
  altitude: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  /** Renders as a compact amber-gold pill badge instead of plain stroked text. */
  badge?: boolean;
}

/**
 * Active upper-sky quote cloud. Owned by the engine so it keeps its timing
 * across collision resets and stays independent from React re-renders.
 */
export interface QuoteCloudState {
  id: number;
  quote: string;
  cause: QuoteCause;
  /** Seconds since this quote triggered. */
  elapsed: number;
  /** Total lifetime in seconds (smoke gather → cumulus hold → dispersal). */
  duration: number;
}

/**
 * Presentation timeline for the 1000 m Cinematic Spectator Finale.
 * Owned by the engine so every beat runs on fixed 1/60 s steps; the renderer
 * reads these envelopes and never drives time itself.
 */
export interface FinaleState {
  /** Seconds since the Markhor crossed the 1000 m finish line. */
  elapsed: number;
  /** 0..1 smoothstep progress of the autopilot deceleration to a stop at 1060 m. */
  stopProgress: number;
  /** Forward speed as a 0..1 fraction of the normal run speed. */
  speedFactor: number;
  /** 0..1 blend from gallop into an upright proud walk. */
  walkBlend: number;
  /** True while the side-view runner is still moving along the 60 m summit run. */
  running: boolean;
  /** 0..1 ease-in-out camera push-in/pan to center-right (→ 1.18x zoom). */
  cameraProgress: number;
  /** 0..1 crossfade into the back-view sun-gaze pose. */
  gazeProgress: number;
  /** 0..1 warm sun bloom, god-rays and golden particle intensity. */
  sunGlow: number;
  /** True once the caption stream and its wind-swept sand have fully settled. */
  captionsDone: boolean;
}

export interface HudSnapshot {
  /** Whole metres travelled along the 1000 m course (0..1000). */
  meters: number;
  /** Total course length in metres (1000). */
  courseLengthMeters: number;
  /** 0..1 fill for the course progress bar. */
  progress: number;
  /** Whole metres travelled in total (alias of `meters`). */
  totalMeters: number;
  /** Active season index (0..3). */
  seasonIndex: number;
  /** Active display stage (1..4). */
  seasonStage: number;
  seasonName: string;
  /** Dynamic HUD subtitle, e.g. "STAGE 2 • GOLDEN SUMMER". */
  seasonSubtitle: string;
  seasonTagline: string;
  /** Impossible-gap leaps taken (Rising Ground rescues summoned) this run. */
  leapsTaken: number;
  /** Rising blocks that have locked flush with the ground this run. */
  pillarsRisen: number;
  phase: RunPhase;
}

/** Final run summary handed to the Victory screen at the 1000 m summit portal. */
export interface VictorySummary {
  courseLengthMeters: number;
  leapsTaken: number;
  pillarsRisen: number;
  dodges: number;
  elapsedSeconds: number;
  /** Stage index reached at completion (always the Winter Summit, 3). */
  seasonIndex: number;
}

/** Read-only frame view handed to `Renderer.render`. */
export interface RenderState {
  phase: RunPhase;
  cameraX: number;
  prevCameraX: number;
  speed: number;
  player: PlayerState;
  cacti: CactusEntity[];
  eagles: EagleEntity[];
  gaps: GapEntity[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  /** Active sky-cloud quote overlay (screen-space; null when no quote is showing). */
  quoteCloud: QuoteCloudState | null;
  /** Screen-space camera shake offset in CSS pixels. */
  shakeX: number;
  shakeY: number;
  /** 0..1 cinematic micro-slowdown envelope during a close eagle dodge. */
  slowMo: number;
  /** 0..1 coral vignette right after a hit. */
  impactFlash: number;
  /** 0..1 cloud-white fade that eases the restart after a hit. */
  resetWipe: number;
  /** 0..1 progress through the impact sequence. */
  hitProgress: number;
  /** 1000 m spectator finale timeline (all zeroes while not in `victory`). */
  finale: FinaleState;
}
