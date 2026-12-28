import {
  HERO_MOTION,
  type CactusEntity,
  type EagleEntity,
  type FinaleState,
  type FloatingText,
  type GapEntity,
  type HitCause,
  type HudSnapshot,
  type InputKey,
  type Particle,
  type ParticleKind,
  type QuoteCause,
  type RenderState,
  type RunPhase,
  type VictorySummary,
} from './Entities';
import { QUOTE_CLOUD_TIMING } from '../data/quotes';
import {
  FINALE_ACTION_BAR_AT_SECONDS,
  FINALE_TIMING,
  finaleEnvelope,
  finaleRunState,
} from './finale';
import {
  CACTUS,
  CACTUS_PACING,
  COURSE_LENGTH_PX,
  EAGLE_HAZARD,
  EAGLE_VISUAL,
  HERO,
  HERO_HITBOX,
  IMPACT,
  IMPOSSIBLE_GAP,
  SEASONS,
  SEASON_MILESTONES,
  TAU,
  TOTAL_GAP_COUNT,
  WORLD,
  clamp,
  computeMetrics,
  gapPlanForIndex,
  gapPlansInRange,
  getSeasonIndexForMeters,
  lerp,
  mulberry32,
  planCactusCluster,
  randRange,
  type SceneMetrics,
  type SeasonDefinition,
} from './LevelData';
import {
  JUMP_BUFFER_SECONDS,
  JUMP_MIN_RISE_SECONDS,
  JUMP_VELOCITY,
  applyJumpCut,
  easeOutCubic,
  easedRiseProgress,
  integrateVertical,
} from './Physics';

export interface EngineCallbacks {
  /** Draws the next reflection quote from the shared non-repeating shuffle bag. */
  nextReflectionQuote: () => string;
  /** Draws the next Rising Ground quote from its own non-repeating shuffle bag. */
  nextPillarQuote: () => string;
  /** Fired once per collision with a fresh reflection quote. */
  onReflection: (payload: { quote: string; cause: HitCause }) => void;
  /** Fired once when an impossible-gap leap summons the Rising Ground block. */
  onPillarTriggered: (payload: { quote: string; leapsTaken: number }) => void;
  /** Fired once when the rising block locks 100% flush with the main ground. */
  onPillarLocked?: (payload: { pillarsRisen: number }) => void;
  /** Fired when walking off a gap without jumping triggers the gentle rewind nudge. */
  onWalkOffNudge?: () => void;
  /** Fired once at each 250 m / 500 m / 750 m seasonal boundary. */
  onSeasonShift?: (payload: { season: SeasonDefinition; previous: SeasonDefinition }) => void;
  /** Fired once when the Markhor reaches the 1000 m Winner Summit portal (finale start). */
  onVictory?: (summary: VictorySummary) => void;
  /** Fired once when the back-view sun gaze locks in — cue the warm victory chord. */
  onFinaleChord?: () => void;
  /** Fired once when the final movie caption finishes scrolling — reveal the action bar. */
  onFinaleComplete?: () => void;
  /** Throttled HUD snapshot (≈10 Hz, only when displayed values change). */
  onHudUpdate: (snapshot: HudSnapshot) => void;
  /** Fired when the Markhor leans under an eagle and it passes cleanly. */
  onDodge?: (dodges: number) => void;
}

export interface GameEngineOptions {
  seed?: number;
  reducedMotion?: boolean;
}

/**
 * Critically damped lean spring (rad/s). ω·t = 5.3 at 110ms reaches ~97% of
 * the target with ease-out motion and zero overshoot — no instant snap.
 */
const LEAN_SPRING_OMEGA = 5.3 / HERO_MOTION.leanInSeconds;
/** Landing squash impulse decay (1 → 0 in ~0.22s). */
const LAND_IMPACT_DECAY = 4.5;
/** Takeoff launch impulse decay (1 → 0 in ~0.24s). */
const TAKEOFF_IMPACT_DECAY = 4.2;
/** Seconds the 2px landing camera thud takes to settle. */
const LAND_THUD_DURATION = 0.16;
const MAX_PARTICLES = 160;
const MAX_FLOATING_TEXTS = 6;
const HUD_INTERVAL = 0.1;

const DUST_COLORS = ['#EBD9BC', '#D9BF99', '#F4E8D2'];
/** Summit snow + sunlit golden dust kicked up by the finale leap. */
const SUMMIT_BURST_COLORS = ['#FFFFFF', '#F8FAFC', '#E0F2FE', '#FEF3C7', '#FDE68A', '#FBBF24'];
const SUMMIT_SPARK_COLORS = ['#FBBF24', '#FDE68A', '#FFFFFF', '#F59E0B'];
/** Grand 3D-shaded summit cactus the automatic finale leap clears at ~1030 m. */
const SUMMIT_CACTUS_WIDTH = 50;
const SUMMIT_CACTUS_HEIGHT = 82;
const LEAF_COLORS = ['#4A8C2B', '#69AE38', '#2F6B24', '#7CBE44'];
const EARTH_COLORS = ['#6B4226', '#8B5A34', '#4E2E18', '#A16A3F'];
const FEATHER_COLORS = ['#7C4A2D', '#A16A3F', '#4B2E1E', '#D8B48A', '#FFF3DC', '#FDE68A'];
const SPARK_COLORS = ['#FBBF24', '#F59E0B', '#FDE68A'];
const MOTE_COLORS = ['#FDE68A', '#FBBF24', '#F59E0B', '#FFF7D6'];
/** How far below the ground line the gap fall continues before the catch trigger. */
const GAP_FALL_FLOOR = -IMPOSSIBLE_GAP.dropDepth - 220;

interface SpringStep {
  x: number;
  v: number;
}

/**
 * Exact closed-form step of a critically damped spring toward `target`
 * (x'' = -2ωx' - ω²(x - target)). Stable at the fixed 1/60s step and returns
 * the same curve regardless of frame rate.
 */
function stepSpring(x: number, v: number, target: number, omega: number, dt: number): SpringStep {
  const offset = x - target;
  const decay = Math.exp(-omega * dt);
  const c2 = v + omega * offset;
  return {
    x: target + (offset + c2 * dt) * decay,
    v: (c2 - omega * (offset + c2 * dt)) * decay,
  };
}

function createFinaleState(): FinaleState {
  return {
    elapsed: 0,
    stopProgress: 0,
    speedFactor: 1,
    walkBlend: 0,
    running: false,
    cameraProgress: 0,
    gazeProgress: 0,
    sunGlow: 0,
    captionsDone: false,
  };
}

function createPlayer(): RenderState['player'] {
  return {
    elevation: 0,
    prevElevation: 0,
    vy: 0,
    grounded: true,
    leaning: false,
    leanProgress: 0,
    fastFalling: false,
    runPhase: 0,
    canCutJump: false,
    hitTilt: 0,
    landImpact: 0,
    takeoffImpact: 0,
    ridingPillar: false,
  };
}

/**
 * Owns every piece of mutable gameplay state and advances it in fixed 1/60s
 * steps. React never sees per-frame data: it only receives discrete callbacks
 * (reflection quote, throttled HUD snapshot, dodge count).
 *
 * Gameplay loop per step: buffered jump + variable-height cut → gravity → lean
 * → world scroll → Hard/Relax cactus waves → eagle warning/flight → collisions.
 */
export class GameEngine {
  readonly state: RenderState;

  dodges = 0;
  leapsTaken = 0;
  pillarsRisen = 0;

  private readonly callbacks: EngineCallbacks;
  private readonly rng: () => number;
  private reducedMotion: boolean;
  private metrics: SceneMetrics = computeMetrics(1280, 720);
  private width = 0;
  private height = 0;
  private ready = false;

  /** Left clear edge of the next cactus cluster in world coordinates. */
  private cursorX = 0;
  private eagleTimer = 0;
  /** Next deterministic gap index to spawn into `state.gaps`. */
  private nextGapIndex = 0;
  /** Next seasonal boundary index in SEASON_MILESTONES (0..2 → 250/500/750 m). */
  private nextMilestoneIndex = 0;
  /** Seconds spent running this attempt (pauses during impact/rescue freeze). */
  private runElapsedSeconds = 0;
  /** Effort recorded at takeoff (1 = committed jump leap, 0 = walked off the edge). */
  private lastJumpEffort = 0;
  /** Forward velocity at takeoff (always positive while sprinting right). */
  private takeoffVx = 0;
  /** Active Rising Ground rescue while the block animates up beneath the Markhor. */
  private rescue: { gap: GapEntity; elapsed: number; moteClock: number } | null = null;

  private readonly input = { jump: false, lean: false };
  private jumpQueued = false;
  private jumpBuffer = 0;
  private airTime = 0;

  private impactTimer = 0;
  private impactDuration = IMPACT.duration;
  private shakeClock = 0;
  private shakeAmplitude: number = IMPACT.maxShake;

  private hudClock = 0;
  private lastHud: HudSnapshot | null = null;
  private nextId = 1;
  private lastStepIndex = 0;
  private lastToeIndex = -1;
  private slideDustClock = 0;
  /** Velocity of the critically damped leanProgress spring. */
  private leanVelocity = 0;
  /** Damped 2px landing camera thud envelope. */
  private landThudClock = LAND_THUD_DURATION;
  private landThudAmp = 0;
  /** Remaining real-time seconds of the close-dodge micro-slowdown. */
  private slowMoTimer = 0;
  /** One-shot finale cue latches (chord + post-caption action bar). */
  private finaleChordFired = false;
  private finaleCompleteFired = false;

  constructor(callbacks: EngineCallbacks, options: GameEngineOptions = {}) {
    this.callbacks = callbacks;
    this.rng = mulberry32(options.seed ?? (Date.now() ^ 0x9e3779b9) >>> 0);
    this.reducedMotion = options.reducedMotion ?? false;
    this.state = {
      phase: 'running',
      cameraX: 0,
      prevCameraX: 0,
      speed: WORLD.runSpeed,
      player: createPlayer(),
      cacti: [],
      eagles: [],
      gaps: [],
      particles: [],
      floatingTexts: [],
      quoteCloud: null,
      shakeX: 0,
      shakeY: 0,
      slowMo: 0,
      impactFlash: 0,
      resetWipe: 0,
      hitProgress: 0,
      finale: createFinaleState(),
    };
  }

  /* ---------------------------------------------------------------- */
  /* Commands in                                                       */
  /* ---------------------------------------------------------------- */

  /** Called by the host whenever the canvas CSS size changes. */
  resize(width: number, height: number): void {
    if (!(width > 0) || !(height > 0)) return;
    if (this.ready && this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;
    this.metrics = computeMetrics(width, height);
    if (!this.ready) {
      this.ready = true;
      this.resetRun(true);
    }
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  /** Edge + hold input. Jump is queued on the press edge; Lean is level-based. */
  setInput(key: InputKey, pressed: boolean): void {
    if (this.state.phase === 'victory') {
      // Spectator finale locks out gameplay input until Play Again resets the run.
      this.input.jump = false;
      this.input.lean = false;
      this.jumpQueued = false;
      return;
    }
    if (key === 'jump') {
      if (pressed && !this.input.jump && this.state.phase === 'running' && !this.rescue) {
        this.jumpQueued = true;
      }
      this.input.jump = pressed;
    } else {
      this.input.lean = pressed;
    }
  }

  /** Drops every held input (window blur / tab hidden) so nothing sticks. */
  releaseInputs(): void {
    this.input.jump = false;
    this.input.lean = false;
    this.jumpQueued = false;
    this.jumpBuffer = 0;
    this.airTime = 0;
  }

  /** Resets the full 1000 m course and clears the victory state for a fresh run. */
  restart(): void {
    if (!this.ready) return;
    this.state.quoteCloud = null;
    this.resetRun(false);
  }

  /**
   * Quick finale preview: warps the run to 985 m (the last 15 m before the
   * summit), cleans the final stretch of hazards and lands the Markhor in a
   * calm running stance so the final 15 m automatically crosses the 1000 m
   * portal into the Autopilot Spectator Finale. Ignored once the finale is
   * already running.
   */
  previewFinale(): void {
    if (!this.ready || this.state.phase === 'victory') return;
    const s = this.state;
    const p = s.player;
    const targetCameraX = (WORLD.courseLengthMeters - 15) * WORLD.pixelsPerMeter;

    s.phase = 'running';
    s.cameraX = targetCameraX;
    s.prevCameraX = targetCameraX;
    s.speed = WORLD.runSpeed;
    s.cacti = [];
    s.eagles = [];
    s.gaps = [];
    s.particles = [];
    s.floatingTexts = [];
    s.quoteCloud = null;
    s.shakeX = 0;
    s.shakeY = 0;
    s.slowMo = 0;
    s.impactFlash = 0;
    s.hitProgress = 0;
    s.finale = createFinaleState();
    this.finaleChordFired = false;
    this.finaleCompleteFired = false;

    // Land cleanly at ground level on the final 15 m plain-grass stretch.
    p.elevation = 0;
    p.prevElevation = 0;
    p.vy = 0;
    p.grounded = true;
    p.leaning = false;
    p.leanProgress = 0;
    p.fastFalling = false;
    p.runPhase = 0;
    p.canCutJump = false;
    p.hitTilt = 0;
    p.landImpact = 0;
    p.takeoffImpact = 0;
    p.ridingPillar = false;

    this.rescue = null;
    this.lastJumpEffort = 0;
    this.takeoffVx = 0;
    this.input.jump = false;
    this.input.lean = false;
    this.jumpQueued = false;
    this.jumpBuffer = 0;
    this.airTime = 0;
    this.leanVelocity = 0;
    this.landThudClock = LAND_THUD_DURATION;
    this.landThudAmp = 0;
    this.slowMoTimer = 0;
    this.impactTimer = 0;
    this.impactDuration = IMPACT.duration;
    this.lastStepIndex = 0;
    this.lastToeIndex = -1;
    this.slideDustClock = 0;

    // Clean preview attempt: skip already-passed seasonal gates and counters.
    this.leapsTaken = 0;
    this.pillarsRisen = 0;
    this.dodges = 0;
    this.runElapsedSeconds = 0;
    this.nextMilestoneIndex = SEASON_MILESTONES.length;

    // Keep the last 15 m hazard-free: no remaining gaps, no cactus clusters
    // (cursorX stays past the widest horizon all the way to the portal), no eagles.
    this.nextGapIndex = TOTAL_GAP_COUNT;
    this.cursorX = COURSE_LENGTH_PX + this.width + CACTUS_PACING.spawnLookahead + 1;
    this.eagleTimer = EAGLE_HAZARD.firstDelayMax;

    // Soft cloud-white wipe makes the long-distance warp read as one move.
    s.resetWipe = 1;
    this.hudClock = 0;
    this.emitHud(true);
  }

  /**
   * Starts (or refreshes) the screen-space sky quote cloud for a newly drawn
   * pillar or reflection quote. Collision resets keep it alive; only the full
   * Play Again restart or reaching the summit clears it early.
   */
  private startQuoteCloud(quote: string, cause: QuoteCause): void {
    this.state.quoteCloud = {
      id: this.nextId++,
      quote,
      cause,
      elapsed: 0,
      duration: QUOTE_CLOUD_TIMING.totalSeconds,
    };
  }

  /** Advances the sky cloud on real frame time, independent of slow-motion. */
  private stepQuoteCloud(dt: number): void {
    const cloud = this.state.quoteCloud;
    if (!cloud) return;
    cloud.elapsed += dt;
    if (cloud.elapsed >= cloud.duration) this.state.quoteCloud = null;
  }

  private launchJump(): void {
    const s = this.state;
    const m = this.metrics;
    const p = s.player;
    p.vy = JUMP_VELOCITY;
    p.grounded = false;
    p.leaning = false;
    p.canCutJump = true;
    p.takeoffImpact = 1;
    p.landImpact = 0;
    p.ridingPillar = false;
    // Effort + forward velocity are latched at takeoff for the impossible-gap check.
    this.lastJumpEffort = 1;
    this.takeoffVx = WORLD.runSpeed;
    this.jumpBuffer = 0;
    this.airTime = 0;
    this.landThudClock = LAND_THUD_DURATION;
    this.landThudAmp = 0;
    // Takeoff kick: crisp two-sided dust puff under the hooves plus kicked grass flecks.
    const footX = s.cameraX + m.heroX;
    this.spawnDust(footX - m.heroWidth * 0.2, 2, 5, -145, 52, 0.48, 4.8);
    this.spawnDust(footX + m.heroWidth * 0.12, 1, 2, -60, 34, 0.36, 3.8);
    this.spawnLeafFleck(footX - m.heroWidth * 0.22, 4);
    this.spawnLeafFleck(footX + m.heroWidth * 0.12, 2);
    // Expanding shockwave dust ring hugging the grass (paired with the canvas ring).
    this.spawnJumpShockwave(footX);
  }

  /* ---------------------------------------------------------------- */
  /* Fixed-step simulation                                             */
  /* ---------------------------------------------------------------- */

  step(dt: number): void {
    if (!this.ready || dt <= 0) return;
    // Cinematic close-dodge micro-slowdown: scales every simulated motion for
    // the 60ms window while real time keeps driving the timer.
    let simDt = dt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      simDt = dt * HERO_MOTION.nearMissSlowMoScale;
    }
    this.state.resetWipe = Math.max(0, this.state.resetWipe - dt / IMPACT.wipeDuration);
    this.stepQuoteCloud(dt);
    if (this.state.phase === 'impact') {
      this.stepImpact(dt);
    } else if (this.state.phase === 'victory') {
      this.stepVictory(dt);
    } else {
      this.stepRunning(simDt);
    }
    this.stepFx(simDt);
    this.state.slowMo =
      this.slowMoTimer > 0
        ? clamp(this.slowMoTimer / HERO_MOTION.nearMissSlowMoSeconds, 0, 1)
        : 0;
    this.stepHud(dt);
  }

  private stepRunning(dt: number): void {
    const s = this.state;
    const m = this.metrics;
    const p = s.player;

    this.runElapsedSeconds += dt;
    s.prevCameraX = s.cameraX;
    p.prevElevation = p.elevation;
    s.speed = WORLD.runSpeed;
    p.landImpact = Math.max(0, p.landImpact - LAND_IMPACT_DECAY * dt);
    p.takeoffImpact = Math.max(0, p.takeoffImpact - TAKEOFF_IMPACT_DECAY * dt);

    // Landing thud: a subtle 2px damped downward camera nudge.
    if (this.landThudClock < LAND_THUD_DURATION) {
      this.landThudClock += dt;
      const settle = clamp(1 - this.landThudClock / LAND_THUD_DURATION, 0, 1);
      const envelope = Math.exp(-this.landThudClock / 0.05) * Math.cos(this.landThudClock * 58);
      s.shakeY = this.landThudAmp * envelope * settle;
    } else {
      s.shakeY = 0;
    }
    s.shakeX = 0;

    // Rising Ground rescue takes over the run: the world freezes while the
    // Amber-Gold bridge block lifts the Markhor back to flush ground level.
    if (this.rescue) {
      this.stepRescue(dt);
      return;
    }

    // 1. Buffered jump start (press edge only; holding never re-triggers).
    if (this.jumpQueued) {
      this.jumpBuffer = JUMP_BUFFER_SECONDS;
      this.jumpQueued = false;
    }
    if (p.grounded && this.jumpBuffer > 0) {
      this.launchJump();
    } else if (!p.grounded) {
      this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    }
    // Walking off a ledge without jumping is never a leap: gently rewind just
    // before the gap with a "Press Jump" nudge instead of dropping the run.
    if (p.grounded) {
      const standingGap = this.findOpenGapAt(s.cameraX + m.heroX);
      if (standingGap) {
        this.handleWalkOff(standingGap);
        return;
      }
    }

    // 2. Variable-height jump: let go of Jump while rising (after the minimum
    //    full-power rise window) and the arc is trimmed once.
    if (!p.grounded && p.canCutJump && !this.input.jump && this.airTime >= JUMP_MIN_RISE_SECONDS) {
      p.vy = applyJumpCut(p.vy);
      p.canCutJump = false;
    }

    // 3. Lean — only while grounded, so a mid-air crouch can never cheat an eagle.
    //    Holding Down/S mid-air triggers snappy fast-fall gravity instead.
    p.leaning = p.grounded && this.input.lean;
    p.fastFalling = !p.grounded && this.input.lean;
    // Spring ease-out interpolation (~110ms to settle, zero overshoot).
    const leanStep = stepSpring(
      p.leanProgress,
      this.leanVelocity,
      p.leaning ? 1 : 0,
      LEAN_SPRING_OMEGA,
      dt,
    );
    p.leanProgress = clamp(leanStep.x, 0, 1);
    this.leanVelocity = leanStep.v;
    p.hitTilt = 0;

    // 4. Gravity (with fast-fall when Down/S is held mid-air). Over an open gap
    //    the ground line is removed so the hero visibly drops into the canyon.
    if (!p.grounded) {
      this.airTime += dt;
      const fallSpeed = Math.max(0, p.vy);
      const gapUnderfoot = this.findOpenGapAt(s.cameraX + m.heroX);
      const floorElevation = gapUnderfoot ? GAP_FALL_FLOOR : 0;
      const result = integrateVertical(
        p.elevation,
        p.vy,
        dt,
        this.input.lean,
        floorElevation,
      );
      p.elevation = result.elevation;
      p.vy = result.vy;

      if (gapUnderfoot && p.elevation <= -IMPOSSIBLE_GAP.dropDepth) {
        if (
          this.lastJumpEffort >= IMPOSSIBLE_GAP.effortThreshold &&
          this.takeoffVx > 0
        ) {
          this.startRescue(gapUnderfoot);
        } else {
          // Safety net: only a committed forward leap earns the rescue.
          this.handleWalkOff(gapUnderfoot);
        }
        return;
      }

      if (result.landed) {
        p.elevation = 0;
        p.vy = 0;
        p.grounded = true;
        p.canCutJump = false;
        p.ridingPillar = false;
        this.airTime = 0;
        p.leaning = this.input.lean;
        p.fastFalling = false;
        // Back on solid ground: the next ledge step-off counts as a walk-off
        // until a fresh Jump is launched.
        this.lastJumpEffort = 0;
        this.takeoffVx = 0;
        const land = clamp(fallSpeed / 1500, 0.3, 1);
        p.landImpact = Math.max(p.landImpact, land);
        // 2px camera thud + crisp earth-and-grass touchdown burst.
        this.landThudClock = 0;
        this.landThudAmp = (this.reducedMotion ? 0.4 : 2) * land;
        this.spawnDust(s.cameraX + m.heroX, 2, Math.round(5 + land * 5), -20, 62, 0.5, 5.2 + land);
        this.spawnDust(s.cameraX + m.heroX - m.heroWidth * 0.26, 1, 2, -120, 36, 0.4, 4.4);
        this.spawnLandingBurst(s.cameraX + m.heroX, land);
        // Buffered jump triggers immediately upon touchdown (zero dropped inputs).
        if (this.jumpBuffer > 0) {
          this.launchJump();
        }
      }
    } else {
      p.elevation = 0;
      p.vy = 0;
      p.fastFalling = false;
      p.ridingPillar = false;
      this.airTime = 0;
    }

    // 5. Run cycle + footfall effects (frozen mid-air / leaning).
    // A full TAU of runPhase is one two-leg stride; each leg contacts at the
    // start of its own half-cycle (back at 0, front at π). Dust fires at the
    // actual contact point under each planted boot, plus a lighter push-off
    // puff when that leg leaves the grass `runStanceFraction` later.
    if (p.grounded && !p.leaning) {
      p.runPhase += dt * (WORLD.runSpeed / HERO.runCycleDistance) * TAU;
      const stepIndex = Math.floor(p.runPhase / Math.PI);
      if (stepIndex !== this.lastStepIndex) {
        this.lastStepIndex = stepIndex;
        const backFoot = stepIndex % 2 === 0;
        // Actual sole contact points on the rig (rig centre = 222 source px):
        // back lead (224) ≈ 0, front lead (316) ≈ +0.295 of the 80px body.
        const footX = s.cameraX + m.heroX + m.heroWidth * (backFoot ? 0.0 : 0.295);
        this.spawnDust(footX, 1, 2, backFoot ? -100 : -70, 28, 0.32, backFoot ? 3.4 : 4.0);
        if (stepIndex % 4 === 0) this.spawnLeafFleck(footX + m.heroWidth * 0.04, 2);
      }
      const toeIndex = Math.floor((p.runPhase - HERO.runStanceFraction * TAU) / Math.PI);
      if (toeIndex !== this.lastToeIndex) {
        this.lastToeIndex = toeIndex;
        if (toeIndex >= 0) {
          const backToe = toeIndex % 2 === 0;
          // Toe-off points: back trail (120) ≈ −0.32, front trail (212) ≈ −0.03.
          const toeX = s.cameraX + m.heroX + m.heroWidth * (backToe ? -0.32 : -0.03);
          this.spawnDust(toeX, 1, 3, backToe ? -165 : -125, 46, 0.4, backToe ? 4.0 : 3.2);
          if (backToe && this.rng() < 0.7) this.spawnLeafFleck(toeX, 1);
        }
      }
      this.slideDustClock = 0;
    } else if (p.leaning) {
      this.slideDustClock += dt;
      if (this.slideDustClock >= 0.048) {
        this.slideDustClock = 0;
        const slideX = s.cameraX + m.heroX;
        // Sliding friction trails hugging the grass behind the hooves.
        this.spawnFrictionTrail(
          slideX - m.heroWidth * (0.08 + this.rng() * 0.4),
          1 + (this.rng() < 0.4 ? 1 : 0),
        );
        // Continuous grass-blade cuttings thrown backward.
        this.spawnBladeCut(
          slideX - m.heroWidth * (0.26 + this.rng() * 0.34),
          1 + (this.rng() < 0.35 ? 1 : 0),
        );
        // Glowing golden dust sparks off the sliding hooves.
        this.spawnSlideSparks(
          slideX - m.heroWidth * (0.24 + this.rng() * 0.32),
          1 + (this.rng() < 0.5 ? 1 : 0),
        );
        this.spawnDust(slideX - m.heroWidth * 0.42, 2, 2, -150, 28, 0.32, 3.6);
      }
    } else {
      this.slideDustClock = 0;
      // Keep the event counters aligned so a resumed stride never replays stale puffs.
      this.lastStepIndex = Math.floor(p.runPhase / Math.PI);
      this.lastToeIndex = Math.floor((p.runPhase - HERO.runStanceFraction * TAU) / Math.PI);
    }

    // 6. Scroll forward, then resolve seasonal milestones / the 1000 m summit.
    s.cameraX += WORLD.runSpeed * dt;
    if (this.checkCourseProgress()) return;

    // 7. Hazards: spawn/cull, then resolve collisions (cacti first, then eagles).
    this.spawnGapsAhead();
    this.spawnCactiAhead();
    if (this.resolveCactusCollisions()) return;
    this.updateEagles(dt);
  }

  /**
   * Detects the 250 / 500 / 750 m seasonal milestones and the 1000 m finish.
   * Returns true once the summit portal has been reached (the rest of the
   * running step is skipped on that frame).
   */
  private checkCourseProgress(): boolean {
    const s = this.state;
    const meters = s.cameraX / WORLD.pixelsPerMeter;
    if (meters >= WORLD.courseLengthMeters) {
      this.completeCourse();
      return true;
    }
    while (this.nextMilestoneIndex < SEASON_MILESTONES.length) {
      const boundary = SEASON_MILESTONES[this.nextMilestoneIndex];
      if (meters + 1e-9 < boundary) break;
      const seasonIndex = this.nextMilestoneIndex + 1;
      const season = SEASONS[seasonIndex];
      const previous = SEASONS[seasonIndex - 1];
      this.nextMilestoneIndex += 1;
      this.callbacks.onSeasonShift?.({ season, previous });
      this.emitHud(true);
    }
    return false;
  }

  /**
   * Reaches the Winner Summit portal at 1000 m: the simulation enters
   * `victory` and the autopilot Spectator Finale takes over (see `stepVictory`).
   */
  private completeCourse(): void {
    const s = this.state;
    const m = this.metrics;
    const p = s.player;

    s.cameraX = COURSE_LENGTH_PX;
    s.prevCameraX = COURSE_LENGTH_PX;
    s.phase = 'victory';
    // The autopilot keeps sprinting at full speed for the first frames, then eases to a stop.
    s.speed = WORLD.runSpeed;
    s.shakeX = 0;
    s.shakeY = 0;
    s.slowMo = 0;
    s.impactFlash = 0;
    s.hitProgress = 0;
    s.finale = createFinaleState();
    this.finaleChordFired = false;
    this.finaleCompleteFired = false;

    // Clear ordinary hazards; the 60 m summit run keeps only its ceremonial
    // final cactus at ~1030 m for the automatic cinematic leap.
    s.cacti = [
      {
        id: this.nextId++,
        x: COURSE_LENGTH_PX + FINALE_TIMING.summitCactusRunDistancePx + m.heroX,
        width: SUMMIT_CACTUS_WIDTH,
        height: SUMMIT_CACTUS_HEIGHT,
        variant: 0,
        hitHeight: CACTUS.hitHeight,
        halfWidth: CACTUS.hitWidth / 2,
        summit: true,
      },
    ];
    s.eagles = [];
    s.gaps = [];

    p.elevation = 0;
    p.prevElevation = 0;
    p.vy = 0;
    p.grounded = true;
    p.leaning = false;
    p.leanProgress = 0;
    p.fastFalling = false;
    p.canCutJump = false;
    p.hitTilt = 0;
    p.landImpact = 0;
    p.takeoffImpact = 0;
    p.ridingPillar = false;

    this.leanVelocity = 0;
    this.input.jump = false;
    this.input.lean = false;
    this.jumpQueued = false;
    this.jumpBuffer = 0;
    this.airTime = 0;
    this.rescue = null;
    this.slowMoTimer = 0;
    this.landThudClock = LAND_THUD_DURATION;
    this.landThudAmp = 0;
    this.state.quoteCloud = null;

    this.spawnVictoryCelebration(m);
    this.emitHud(true);
    this.callbacks.onVictory?.({
      courseLengthMeters: WORLD.courseLengthMeters,
      leapsTaken: this.leapsTaken,
      pillarsRisen: this.pillarsRisen,
      dodges: this.dodges,
      elapsedSeconds: this.runElapsedSeconds,
      seasonIndex: getSeasonIndexForMeters(WORLD.courseLengthMeters),
    });
  }

  /**
   * 1000 m → 1060 m Cinematic Spectator Finale autopilot: the Markhor gallops
   * 60 m past the summit portal, automatically leaps the ceremonial cactus at
   * ~1030 m, decelerates to a stop on the overlook and lets the timeline drive
   * the gaze pose, sun bloom, unified caption stream and action bar.
   */
  private stepVictory(dt: number): void {
    const s = this.state;
    const m = this.metrics;
    const p = s.player;
    const f = s.finale;
    const prevElapsed = f.elapsed;

    f.elapsed += dt;
    const env = finaleEnvelope(f.elapsed);
    const run = finaleRunState(f.elapsed);
    f.stopProgress = env.stopProgress;
    f.speedFactor = env.speedFactor;
    f.walkBlend = env.walkBlend;
    f.cameraProgress = env.cameraProgress;
    f.gazeProgress = env.gazeProgress;
    f.sunGlow = env.sunGlow;
    f.running = env.speedFactor > 0.005;

    s.prevCameraX = s.cameraX;
    // Exact odometer from the run profile: 0 → 60 m (2520 px) ending at rest.
    s.cameraX = COURSE_LENGTH_PX + run.distancePx;
    const speed = WORLD.runSpeed * env.speedFactor;
    s.speed = speed;

    // Subtle 2px damped downward nudge on the summit leap landing.
    if (this.landThudClock < LAND_THUD_DURATION) {
      this.landThudClock += dt;
      const settle = clamp(1 - this.landThudClock / LAND_THUD_DURATION, 0, 1);
      const envelope = Math.exp(-this.landThudClock / 0.05) * Math.cos(this.landThudClock * 58);
      s.shakeY = this.landThudAmp * envelope * settle;
    } else {
      s.shakeY = 0;
    }
    s.shakeX = 0;
    s.slowMo = 0;
    s.impactFlash = 0;
    s.hitProgress = 0;

    p.prevElevation = p.elevation;
    p.hitTilt = 0;
    p.ridingPillar = false;
    p.leaning = false;
    p.fastFalling = false;
    p.landImpact = Math.max(0, p.landImpact - LAND_IMPACT_DECAY * dt);
    p.takeoffImpact = Math.max(0, p.takeoffImpact - TAKEOFF_IMPACT_DECAY * dt);
    const leanRelease = stepSpring(p.leanProgress, this.leanVelocity, 0, LEAN_SPRING_OMEGA, dt);
    p.leanProgress = clamp(leanRelease.x, 0, 1);
    this.leanVelocity = leanRelease.v;

    // Automatic athletic leap over the final summit cactus: full-power arc,
    // launched the instant the takeoff mark crosses (apex centered on the cactus).
    if (
      p.grounded &&
      prevElapsed < FINALE_TIMING.leapTakeoffSeconds &&
      f.elapsed >= FINALE_TIMING.leapTakeoffSeconds
    ) {
      p.grounded = false;
      p.vy = JUMP_VELOCITY;
      p.canCutJump = false;
      p.takeoffImpact = 1;
      p.landImpact = 0;
      this.airTime = 0;
      this.spawnFinaleLeapBurst(s.cameraX + m.heroX, 'takeoff');
    }

    if (!p.grounded) {
      const fallSpeed = Math.max(0, p.vy);
      const result = integrateVertical(p.elevation, p.vy, dt, false, 0);
      p.elevation = result.elevation;
      p.vy = result.vy;
      if (result.landed) {
        const land = clamp(fallSpeed / 1500, 0.35, 1);
        p.elevation = 0;
        p.vy = 0;
        p.grounded = true;
        p.canCutJump = false;
        p.landImpact = land;
        this.airTime = 0;
        this.landThudClock = 0;
        this.landThudAmp = (this.reducedMotion ? 0.4 : 2) * land;
        this.spawnFinaleLeapBurst(s.cameraX + m.heroX, 'landing');
      }
    } else {
      p.elevation = 0;
      p.vy = 0;
      p.canCutJump = false;
    }

    // Distance-driven stride so the planted hooves never skate while slowing.
    if (p.grounded && speed > 0.001) {
      p.runPhase += dt * (speed / HERO.runCycleDistance) * TAU;
    }

    if (!this.finaleChordFired && f.elapsed >= FINALE_TIMING.chordSeconds) {
      this.finaleChordFired = true;
      this.callbacks.onFinaleChord?.();
    }
    if (!this.finaleCompleteFired && f.elapsed >= FINALE_ACTION_BAR_AT_SECONDS) {
      this.finaleCompleteFired = true;
      f.captionsDone = true;
      this.callbacks.onFinaleComplete?.();
    }
  }

  /** Snow + golden dust puffs (and tiny glints) kicked up on the finale leap. */
  private spawnFinaleLeapBurst(worldX: number, phase: 'takeoff' | 'landing'): void {
    const isTakeoff = phase === 'takeoff';
    const puffs = isTakeoff ? 20 : 28;
    for (let i = 0; i < puffs; i += 1) {
      const life = (isTakeoff ? 0.42 : 0.48) + this.rng() * 0.36;
      const side = i % 2 === 0 ? -1 : 1;
      const altitude = 1.5 + this.rng() * (isTakeoff ? 9 : 11);
      this.addParticle({
        kind: 'dust',
        x: worldX + side * (3 + this.rng() * (isTakeoff ? 16 : 26)) + (isTakeoff ? -9 : 9),
        altitude,
        vx: isTakeoff
          ? -38 - this.rng() * 175 + side * 26
          : side * (38 + this.rng() * 118) + 24 + this.rng() * 36,
        vy: (isTakeoff ? 28 : 26) + this.rng() * (isTakeoff ? 108 : 132),
        gravity: 270,
        drag: 2.35,
        life,
        maxLife: life,
        size: (isTakeoff ? 3.2 : 3.9) + this.rng() * 3.0,
        rotation: 0,
        spin: 0,
        color: SUMMIT_BURST_COLORS[Math.floor(this.rng() * SUMMIT_BURST_COLORS.length)],
      });
    }
    const sparks = isTakeoff ? 7 : 11;
    for (let i = 0; i < sparks; i += 1) {
      const life = 0.32 + this.rng() * 0.26;
      const side = i % 2 === 0 ? -1 : 1;
      this.addParticle({
        kind: 'spark',
        x: worldX + side * (2 + this.rng() * 18),
        altitude: 2 + this.rng() * 8,
        vx: side * (45 + this.rng() * 160) + (isTakeoff ? -55 : 20),
        vy: 75 + this.rng() * 140,
        gravity: 430,
        drag: 1.15,
        life,
        maxLife: life,
        size: 1.7 + this.rng() * 1.5,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 16,
        color: SUMMIT_SPARK_COLORS[Math.floor(this.rng() * SUMMIT_SPARK_COLORS.length)],
      });
    }
  }

  /** Golden summit celebration: portal rings, rising motes and a warm spark fountain. */
  private spawnVictoryCelebration(m: SceneMetrics): void {
    const originX = COURSE_LENGTH_PX + m.heroX;
    const celebratoryColors = [
      '#FBBF24', '#F59E0B', '#FDE68A', '#FFFFFF', '#FEF3C7', '#818CF8', '#4F46E5',
    ] as const;

    for (const [size, life, color] of [
      [78, 0.7, '#FBBF24'],
      [118, 0.92, '#FDE68A'],
      [164, 1.1, '#FFFFFF'],
    ] as const) {
      this.addParticle({
        kind: 'ring',
        x: originX,
        altitude: m.heroHeight * 0.56,
        vx: 0,
        vy: 0,
        gravity: 0,
        drag: 0,
        life,
        maxLife: life,
        size,
        rotation: 0,
        spin: 0,
        color,
      });
    }

    for (let i = 0; i < 46; i += 1) {
      const life = 0.75 + this.rng() * 0.85;
      const angle = -Math.PI * (0.12 + (i / 46) * 0.76);
      const speed = 110 + this.rng() * 270;
      this.addParticle({
        kind: 'spark',
        x: originX + (this.rng() - 0.5) * m.heroWidth * 1.1,
        altitude: 10 + this.rng() * (m.heroHeight * 0.9),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * -1,
        gravity: 380,
        drag: 1.05,
        life,
        maxLife: life,
        size: 2.2 + this.rng() * 2.5,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 14,
        color: celebratoryColors[Math.floor(this.rng() * celebratoryColors.length)],
      });
    }

    for (let i = 0; i < 24; i += 1) {
      const life = 1 + this.rng() * 0.9;
      this.addParticle({
        kind: 'mote',
        x: originX + (this.rng() - 0.5) * 150,
        altitude: 6 + this.rng() * 130,
        vx: (this.rng() - 0.5) * 36,
        vy: 34 + this.rng() * 120,
        gravity: 16,
        drag: 0.5,
        life,
        maxLife: life,
        size: 1.8 + this.rng() * 2.4,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 4,
        color: MOTE_COLORS[Math.floor(this.rng() * MOTE_COLORS.length)],
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Impossible gaps & Rising Ground rescue                            */
  /* ---------------------------------------------------------------- */

  /** Spawns deterministic gaps ahead of the camera and culls passed ones. */
  private spawnGapsAhead(): void {
    const s = this.state;
    const horizon = s.cameraX + this.width + IMPOSSIBLE_GAP.spawnLookahead;
    let guard = 0;
    while (guard < 6 && this.nextGapIndex < TOTAL_GAP_COUNT) {
      const plan = gapPlanForIndex(this.nextGapIndex);
      if (plan.x > horizon) break;
      s.gaps.push({
        id: this.nextId++,
        x: plan.x,
        width: plan.width,
        pillarState: 'dormant',
        pillarProgress: 0,
        lockedAge: 0,
      });
      this.nextGapIndex += 1;
      guard += 1;
    }
    const cullX = s.cameraX - IMPOSSIBLE_GAP.cullBehind;
    if (s.gaps.length > 0 && s.gaps[0].x + s.gaps[0].width < cullX) {
      s.gaps = s.gaps.filter(
        (gap) => gap.x + gap.width >= cullX || this.rescue?.gap === gap,
      );
    }
  }

  /** Returns the open (not-yet-locked) gap whose span contains `worldX`. */
  private findOpenGapAt(worldX: number): GapEntity | null {
    for (const gap of this.state.gaps) {
      if (gap.pillarState === 'locked') continue;
      if (worldX > gap.x && worldX < gap.x + gap.width) return gap;
    }
    return null;
  }

  /**
   * Gentle rewind when the Markhor walks off a cliff without jumping: place
   * him just before the gap, fade softly and show a brief "Press Jump" nudge.
   */
  private handleWalkOff(gap: GapEntity): void {
    const s = this.state;
    const m = this.metrics;
    const p = s.player;
    const rewindCamera = Math.max(
      0,
      gap.x - IMPOSSIBLE_GAP.walkOffResetDistance - m.heroX,
    );
    s.cameraX = rewindCamera;
    s.prevCameraX = rewindCamera;
    s.speed = WORLD.runSpeed;
    s.shakeX = 0;
    s.shakeY = 0;
    p.elevation = 0;
    p.prevElevation = 0;
    p.vy = 0;
    p.grounded = true;
    p.leaning = false;
    p.fastFalling = false;
    p.canCutJump = false;
    p.ridingPillar = false;
    p.hitTilt = 0;
    this.lastJumpEffort = 0;
    this.takeoffVx = 0;
    this.airTime = 0;
    this.jumpBuffer = 0;
    this.jumpQueued = false;
    this.landThudClock = LAND_THUD_DURATION;
    this.landThudAmp = 0;
    s.resetWipe = Math.max(s.resetWipe, 0.5);

    const footX = s.cameraX + m.heroX;
    this.spawnDust(footX, 0, 2, -36, 26, 0.34, 3.8);
    const nudge: FloatingText = {
      id: this.nextId++,
      x: footX,
      altitude: m.heroHeight + 24,
      vy: 10,
      life: 1.4,
      maxLife: 1.4,
      text: 'Press JUMP at the edge!',
      color: '#B45309',
      badge: true,
    };
    if (s.floatingTexts.length >= MAX_FLOATING_TEXTS) s.floatingTexts.shift();
    s.floatingTexts.push(nudge);
    this.callbacks.onWalkOffNudge?.();
  }

  /** Committed full-effort leap detected inside the gap: summon the block. */
  private startRescue(gap: GapEntity): void {
    const s = this.state;
    const p = s.player;
    gap.pillarState = 'rising';
    gap.pillarProgress = 0;
    this.rescue = { gap, elapsed: 0, moteClock: 0 };

    // Smooth catch on the rising block at the drop depth.
    p.elevation = -IMPOSSIBLE_GAP.dropDepth;
    p.prevElevation = p.elevation;
    p.vy = 0;
    p.grounded = true;
    p.ridingPillar = true;
    p.leaning = false;
    p.fastFalling = false;
    p.canCutJump = false;
    p.takeoffImpact = 0;
    p.landImpact = 0.55;
    this.airTime = 0;
    this.jumpBuffer = 0;
    this.jumpQueued = false;
    this.slideDustClock = 0;
    s.speed = 0;
    s.shakeX = 0;
    s.shakeY = 0;

    this.spawnPillarMotes(gap, 22);
    this.leapsTaken += 1;
    const quote = this.callbacks.nextPillarQuote();
    this.startQuoteCloud(quote, 'pillar');
    this.callbacks.onPillarTriggered({ quote, leapsTaken: this.leapsTaken });
    this.emitHud(true);
  }

  /** Animates the Amber-Gold block up until its top locks flush at groundTop. */
  private stepRescue(dt: number): void {
    const s = this.state;
    const m = this.metrics;
    const p = s.player;
    const rescue = this.rescue;
    if (!rescue) return;
    const gap = rescue.gap;

    s.speed = 0;
    s.shakeX = 0;
    s.shakeY = 0;
    p.vy = 0;
    p.leaning = false;
    p.fastFalling = false;
    p.hitTilt = 0;
    p.landImpact = Math.max(0, p.landImpact - LAND_IMPACT_DECAY * dt);
    p.takeoffImpact = Math.max(0, p.takeoffImpact - TAKEOFF_IMPACT_DECAY * dt);
    const leanRelease = stepSpring(p.leanProgress, this.leanVelocity, 0, LEAN_SPRING_OMEGA, dt);
    p.leanProgress = clamp(leanRelease.x, 0, 1);
    this.leanVelocity = leanRelease.v;

    rescue.elapsed += dt;
    const t = clamp(rescue.elapsed / IMPOSSIBLE_GAP.riseSeconds, 0, 1);
    gap.pillarProgress = t;
    p.elevation = -IMPOSSIBLE_GAP.dropDepth * (1 - easedRiseProgress(t));

    rescue.moteClock -= dt;
    if (rescue.moteClock <= 0) {
      rescue.moteClock += 0.045;
      this.spawnPillarMotes(gap, 2);
    }

    if (t >= 1) {
      // Locked 100% flush: block top === groundTop, hero back at elevation 0.
      gap.pillarState = 'locked';
      gap.pillarProgress = 1;
      gap.lockedAge = 0;
      p.elevation = 0;
      p.prevElevation = 0;
      p.vy = 0;
      p.grounded = true;
      p.ridingPillar = false;
      p.landImpact = Math.max(p.landImpact, 0.4);
      this.rescue = null;
      this.pillarsRisen += 1;
      this.landThudClock = 0;
      this.landThudAmp = this.reducedMotion ? 0.3 : 1.5;
      this.spawnLockBurst(gap);
      const footX = s.cameraX + m.heroX;
      this.spawnDust(footX, 1, 4, -16, 44, 0.42, 4.6);
      const badge: FloatingText = {
        id: this.nextId++,
        x: footX,
        altitude: m.heroHeight + 22,
        vy: 34,
        life: 1.05,
        maxLife: 1.05,
        text: 'GROUND RISES! ✨',
        color: '#F59E0B',
        badge: true,
      };
      if (s.floatingTexts.length >= MAX_FLOATING_TEXTS) s.floatingTexts.shift();
      s.floatingTexts.push(badge);
      this.callbacks.onPillarLocked?.({ pillarsRisen: this.pillarsRisen });
      this.emitHud(true);
    }
  }

  /** Golden motes drifting upward off the rising block surface. */
  private spawnPillarMotes(gap: GapEntity, count: number): void {
    const p = this.state.player;
    const blockTopElevation = p.ridingPillar ? p.elevation : 0;
    for (let i = 0; i < count; i += 1) {
      const life = 0.6 + this.rng() * 0.55;
      this.addParticle({
        kind: 'mote',
        x: gap.x + this.rng() * gap.width,
        altitude: blockTopElevation + (this.rng() - 0.25) * 26,
        vx: (this.rng() - 0.5) * 34,
        vy: 78 + this.rng() * 150,
        gravity: 24,
        drag: 0.5,
        life,
        maxLife: life,
        size: 1.7 + this.rng() * 2.3,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 4,
        color: MOTE_COLORS[Math.floor(this.rng() * MOTE_COLORS.length)],
      });
    }
  }

  /** Celebratory sparkle fountain when the block locks flush with the ground. */
  private spawnLockBurst(gap: GapEntity): void {
    for (let i = 0; i < 14; i += 1) {
      const life = 0.45 + this.rng() * 0.35;
      this.addParticle({
        kind: 'spark',
        x: gap.x + this.rng() * gap.width,
        altitude: 4 + this.rng() * 10,
        vx: (this.rng() - 0.5) * 90,
        vy: 90 + this.rng() * 170,
        gravity: 300,
        drag: 1.2,
        life,
        maxLife: life,
        size: 2 + this.rng() * 2,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 12,
        color: SPARK_COLORS[Math.floor(this.rng() * SPARK_COLORS.length)],
      });
    }
    this.spawnPillarMotes(gap, 12);
  }

  private stepImpact(dt: number): void {
    const s = this.state;
    const p = s.player;

    s.prevCameraX = s.cameraX;
    p.prevElevation = p.elevation;
    this.impactTimer = Math.max(0, this.impactTimer - dt);
    this.shakeClock += dt;
    s.hitProgress = clamp(1 - this.impactTimer / this.impactDuration, 0, 1);
    s.impactFlash = Math.max(0, s.impactFlash - dt / IMPACT.flashDuration);
    s.speed = 0;

    // If the hit happened mid-jump, let gravity finish the fall.
    if (!p.grounded) {
      const result = integrateVertical(p.elevation, p.vy, dt);
      p.elevation = result.elevation;
      p.vy = result.vy;
      if (result.landed) {
        p.elevation = 0;
        p.vy = 0;
        p.grounded = true;
      }
    }
    p.leaning = false;
    p.fastFalling = false;
    const leanRelease = stepSpring(p.leanProgress, this.leanVelocity, 0, LEAN_SPRING_OMEGA, dt);
    p.leanProgress = clamp(leanRelease.x, 0, 1);
    this.leanVelocity = leanRelease.v;
    p.hitTilt = -0.6 * easeOutCubic(s.hitProgress);
    p.landImpact = Math.max(0, p.landImpact - LAND_IMPACT_DECAY * dt);
    p.takeoffImpact = Math.max(0, p.takeoffImpact - TAKEOFF_IMPACT_DECAY * dt);

    // Camera shake decays to zero right as the smooth reset wipe begins.
    const remaining = this.impactTimer / this.impactDuration;
    const amplitude = this.shakeAmplitude * Math.pow(remaining, 1.6);
    s.shakeX = Math.sin(this.shakeClock * 92) * amplitude;
    s.shakeY = Math.cos(this.shakeClock * 74) * amplitude * 0.78;

    if (this.impactTimer <= 0) this.resetRun(false);
  }

  /** Clears the run and starts fresh from the opening stretch of grass. */
  private resetRun(initial: boolean): void {
    const s = this.state;
    const p = s.player;

    s.phase = 'running';
    s.cameraX = 0;
    s.prevCameraX = 0;
    s.speed = WORLD.runSpeed;
    s.cacti = [];
    s.eagles = [];
    s.gaps = [];
    s.particles = [];
    s.floatingTexts = [];
    s.shakeX = 0;
    s.shakeY = 0;
    s.slowMo = 0;
    s.impactFlash = 0;
    s.hitProgress = 0;
    s.finale = createFinaleState();
    this.finaleChordFired = false;
    this.finaleCompleteFired = false;

    p.elevation = 0;
    p.prevElevation = 0;
    p.vy = 0;
    p.grounded = true;
    p.leaning = false;
    p.leanProgress = 0;
    p.fastFalling = false;
    p.runPhase = 0;
    p.canCutJump = false;
    p.hitTilt = 0;
    p.landImpact = 0;
    p.takeoffImpact = 0;
    p.ridingPillar = false;

    this.leapsTaken = 0;
    this.pillarsRisen = 0;
    this.dodges = 0;
    this.runElapsedSeconds = 0;
    this.nextGapIndex = 0;
    this.nextMilestoneIndex = 0;
    this.rescue = null;
    this.lastJumpEffort = 0;
    this.takeoffVx = 0;
    this.input.jump = false;
    this.input.lean = false;
    this.cursorX =
      this.width +
      CACTUS_PACING.initialClearRun +
      (initial ? 0 : CACTUS_PACING.resetExtraClearRun);
    this.eagleTimer = randRange(this.rng, EAGLE_HAZARD.firstDelayMin, EAGLE_HAZARD.firstDelayMax);
    this.jumpQueued = false;
    this.jumpBuffer = 0;
    this.airTime = 0;
    this.lastStepIndex = 0;
    this.lastToeIndex = -1;
    this.slideDustClock = 0;
    this.leanVelocity = 0;
    this.landThudClock = LAND_THUD_DURATION;
    this.landThudAmp = 0;
    this.slowMoTimer = 0;
    this.hudClock = 0;

    if (!initial) {
      s.resetWipe = 1;
      this.spawnGapsAhead();
      this.spawnCactiAhead();
    }
    this.emitHud(true);
  }

  /* ---------------------------------------------------------------- */
  /* Cactus waves (Hard → Relax → Hard)                                */
  /* ---------------------------------------------------------------- */

  /** Cactus waves are spawned only before the final Winner Summit approach. */
  private spawnCactiAhead(): void {
    const s = this.state;
    const horizon = s.cameraX + this.width + CACTUS_PACING.spawnLookahead;
    const gapMargin = IMPOSSIBLE_GAP.hazardMargin;
    const summitClearX = COURSE_LENGTH_PX + 320;
    let guard = 0;

    while (this.cursorX < horizon && guard < 8) {
      const plan = planCactusCluster(this.metrics, this.rng);
      const clusterEnd = this.cursorX + plan.nextCursorOffset;
      // Keep the final approach to the 1000 m portal calm and hazard-free.
      if (clusterEnd > summitClearX) break;
      // Never let a cactus cluster land on or right beside an impossible gap.
      const blockingGap = gapPlansInRange(
        this.cursorX - gapMargin,
        clusterEnd + gapMargin,
      ).find(
        (gap) =>
          clusterEnd > gap.x - gapMargin &&
          this.cursorX < gap.x + gap.width + gapMargin,
      );
      if (blockingGap) {
        this.cursorX = blockingGap.x + blockingGap.width + gapMargin;
        guard += 1;
        continue;
      }
      for (const spawn of plan.cacti) {
        const cactus: CactusEntity = {
          id: this.nextId++,
          x: this.cursorX + spawn.offset,
          width: CACTUS.width,
          height: CACTUS.height,
          variant: spawn.variant,
          hitHeight: CACTUS.hitHeight,
          halfWidth: CACTUS.hitWidth / 2,
        };
        s.cacti.push(cactus);
      }
      this.cursorX += plan.nextCursorOffset;
      guard += 1;
    }

    // Cacti are appended in increasing x order, so trimming the tail is enough.
    const cullX = s.cameraX - CACTUS_PACING.cullBehind;
    if (s.cacti.length > 0 && s.cacti[0].x < cullX) {
      s.cacti = s.cacti.filter((cactus) => cactus.x >= cullX);
    }
  }

  private resolveCactusCollisions(): boolean {
    const s = this.state;
    const p = s.player;
    // A hero dropped into a gap (or riding the rising block) is below the
    // cactus line; gap margins keep cacti away from gaps anyway.
    if (p.ridingPillar || p.elevation < -2) return false;
    // Use the narrower hoof span (24px) rather than full horn/cloak width (40px)
    // so clearing a cactus matches what the player sees at the hooves.
    const heroHalf = HERO_HITBOX.footHalfWidth;
    const playerX = s.cameraX + this.metrics.heroX;

    for (const cactus of s.cacti) {
      if (Math.abs(cactus.x - playerX) >= cactus.halfWidth + heroHalf) continue;
      // The cactus hits everything below its collision top, so the Markhor's
      // feet simply need to be at or above `hitHeight` while passing over it.
      if (p.elevation < cactus.hitHeight) {
        this.registerHit('cactus', cactus.x);
        return true;
      }
    }
    return false;
  }

  /* ---------------------------------------------------------------- */
  /* Eagles: 0.6s warning → level flight → dodge or hit (plain ground) */
  /* ---------------------------------------------------------------- */

  /**
   * True when the Markhor has enough untouched grass ahead for a whole eagle
   * encounter: from the 0.6s warning until the eagle's trailing edge clears the
   * Markhor — plus a small landing margin — no cactus collision zone may be
   * reached. That keeps each eagle encounter inside one 750–950px breathing
   * room instead of firing mid-cactus-wave.
   */
  private eagleGroundClear(playerX: number): boolean {
    const m = this.metrics;
    const heroHalf = HERO_HITBOX.halfWidth;
    const eagleHalf = m.eagleWidth * EAGLE_HAZARD.hitHalfWidthFactor;
    const closing = WORLD.runSpeed + EAGLE_HAZARD.worldSpeed;
    const meetSeconds = (this.width + eagleHalf + 14 - m.heroX) / closing;
    const passSeconds =
      EAGLE_HAZARD.warningSeconds + meetSeconds + (heroHalf + eagleHalf) / closing;
    const reach = WORLD.runSpeed * passSeconds + EAGLE_HAZARD.clearGroundBuffer;

    for (const cactus of this.state.cacti) {
      const alreadyPassed = cactus.x + cactus.halfWidth + heroHalf <= playerX;
      if (alreadyPassed) continue;
      const clearAhead = cactus.x - cactus.halfWidth - heroHalf - playerX;
      if (clearAhead <= reach) return false;
    }
    // Keep eagle encounters on plain grass: never let one fire into a gap or
    // into the final summit-portal approach.
    if (playerX + reach + 240 > COURSE_LENGTH_PX) return false;
    const gapMargin = 120;
    for (const gap of gapPlansInRange(playerX, playerX + reach + gapMargin)) {
      if (gap.x - gapMargin < playerX + reach && gap.x + gap.width + gapMargin > playerX) {
        return false;
      }
    }
    return true;
  }

  private updateEagles(dt: number): void {
    const s = this.state;
    const m = this.metrics;
    const p = s.player;
    const playerX = s.cameraX + m.heroX;

    this.eagleTimer -= dt;
    const warningActive = s.eagles.some((eagle) => eagle.state === 'warning');
    if (
      this.eagleTimer <= 0 &&
      !warningActive &&
      s.eagles.length < 3 &&
      this.eagleGroundClear(playerX)
    ) {
      const eagle: EagleEntity = {
        id: this.nextId++,
        clearance: randRange(this.rng, m.eagleClearanceMin, m.eagleClearanceMax),
        x: s.cameraX + this.width + m.eagleWidth * 1.1,
        state: 'warning',
        warningLeft: EAGLE_HAZARD.warningSeconds,
        passed: false,
        phase: this.rng() * TAU,
        featherClock: 0.06 + this.rng() * 0.16,
        nearMissed: false,
      };
      s.eagles.push(eagle);
      this.eagleTimer = randRange(this.rng, EAGLE_HAZARD.intervalMin, EAGLE_HAZARD.intervalMax);
    }
    if (s.eagles.length === 0) return;

    const heroHalf = HERO_HITBOX.halfWidth;
    const eagleHalf = m.eagleWidth * EAGLE_HAZARD.hitHalfWidthFactor;
    const eagleSpriteHeight = m.eagleWidth * EAGLE_VISUAL.rotatedHeightRatio;

    for (const eagle of s.eagles) {
      // Parked just past the right edge during the warning so the indicator
      // and the incoming eagle always line up.
      if (eagle.state === 'warning') {
        eagle.x = s.cameraX + this.width + m.eagleWidth * 1.1;
        eagle.warningLeft = Math.max(0, eagle.warningLeft - dt);
        if (eagle.warningLeft <= 0) {
          eagle.state = 'flying';
          eagle.x = s.cameraX + this.width + eagleHalf + 14;
        }
        continue;
      }

      eagle.x -= EAGLE_HAZARD.worldSpeed * dt;
      eagle.phase += dt * 2.2;

      // Shed drifting feathers behind the wings while soaring.
      eagle.featherClock -= dt;
      if (eagle.featherClock <= 0) {
        eagle.featherClock += randRange(this.rng, 0.14, 0.27);
        this.spawnEagleFeather(eagle);
      }

      // Real box contact against the level-flying obstacle.png eagle: the
      // rotated sprite occupies [clearance, clearance + rotated sprite height]
      // above the grass, the Markhor occupies [elevation, elevation + body
      // height]. Touching it at any point — including a mistimed jump into its
      // body — kills the run. A full grounded lean compresses the body box
      // under the eagle's belly (clean dodge), and a high enough jump passes
      // above its back.
      const lean = p.grounded ? clamp(p.leanProgress, 0, 1) : 0;
      const playerTop =
        p.elevation + lerp(HERO_HITBOX.standHeight, HERO_HITBOX.leanHeight, lean);
      const eagleTop = eagle.clearance + eagleSpriteHeight;
      if (
        Math.abs(eagle.x - playerX) < eagleHalf + heroHalf &&
        p.elevation < eagleTop &&
        playerTop > eagle.clearance
      ) {
        this.registerHit('eagle', eagle.x);
        return;
      }

      // Close-call detection: the eagle's body is directly overhead (the
      // horizontal overlap that would have hit an upright runner), the lean
      // ducked the hitbox cleanly underneath at leanProgress > 0.7, and we have
      // not yet fired this pass's gust ring / feathers / badge / micro-slowdown.
      const centeredOverHero = Math.abs(eagle.x - (playerX + m.heroWidth * 0.1)) < eagleHalf + heroHalf * 0.55;
      if (
        !eagle.nearMissed &&
        centeredOverHero &&
        p.grounded &&
        lean > HERO_MOTION.nearMissLeanThreshold &&
        eagle.clearance < p.elevation + HERO_HITBOX.standHeight
      ) {
        eagle.nearMissed = true;
        this.triggerNearMiss(eagle, playerX, playerTop);
      }

      // Once the eagle's trailing edge clears the Markhor, a grounded lean
      // counts as a clean dodge (jumping clear simply avoids the hit).
      if (!eagle.passed && eagle.x + eagleHalf < playerX - heroHalf) {
        eagle.passed = true;
        if (p.grounded && p.leanProgress > 0.5) this.awardDodge(playerX);
      }
    }

    s.eagles = s.eagles.filter(
      (eagle) =>
        eagle.state === 'warning' ||
        eagle.x - s.cameraX > -m.eagleWidth - EAGLE_HAZARD.cullMargin,
    );
  }

  /**
   * Close-call payoff when an eagle skims the ducked Markhor: a crisp golden
   * wind-gust ring between talons and horns, a burst of drifting feathers,
   * glowing sparks, an amber-gold micro-badge and a 60ms 0.65× micro-slowdown.
   */
  private triggerNearMiss(eagle: EagleEntity, playerX: number, playerTop: number): void {
    const s = this.state;
    const m = this.metrics;
    const ringX = playerX + m.heroWidth * 0.16;
    const ringAlt = Math.max(4, (eagle.clearance + playerTop) / 2);
    this.slowMoTimer = HERO_MOTION.nearMissSlowMoSeconds;

    // Golden wind-gust ring (crisp outer + pale inner ellipse) that tracks the runner.
    const rings = [
      { size: 52, life: 0.42, color: '#F59E0B' },
      { size: 36, life: 0.3, color: '#FFF7D6' },
    ] as const;
    for (const ring of rings) {
      this.addParticle({
        kind: 'ring',
        x: ringX,
        altitude: ringAlt,
        vx: WORLD.runSpeed,
        vy: 0,
        gravity: 0,
        drag: 0,
        life: ring.life,
        maxLife: ring.life,
        size: ring.size,
        rotation: 0,
        spin: 0,
        color: ring.color,
      });
    }

    // Drifting feathers torn loose right above the horns.
    for (let i = 0; i < 11; i += 1) {
      const life = 0.72 + this.rng() * 0.55;
      this.addParticle({
        kind: 'feather',
        x: ringX + (this.rng() - 0.5) * 42,
        altitude: Math.max(5, ringAlt + (this.rng() - 0.45) * 24),
        vx: -70 - this.rng() * 190,
        vy: (this.rng() - 0.5) * 130,
        gravity: 110,
        drag: 1.4,
        life,
        maxLife: life,
        size: 3.2 + this.rng() * 2.4,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 7,
        color: FEATHER_COLORS[Math.floor(this.rng() * FEATHER_COLORS.length)],
      });
    }

    // Radial golden spark burst squeezed out of the gap.
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * TAU + this.rng() * 0.4;
      const speed = 70 + this.rng() * 120;
      const life = 0.3 + this.rng() * 0.28;
      this.addParticle({
        kind: 'spark',
        x: ringX + Math.cos(angle) * 8,
        altitude: Math.max(3, ringAlt + Math.sin(angle) * 4),
        vx: Math.cos(angle) * speed + 25,
        vy: Math.sin(angle) * speed * 0.6,
        gravity: 150,
        drag: 1.6,
        life,
        maxLife: life,
        size: 1.8 + this.rng() * 1.5,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 14,
        color: SPARK_COLORS[Math.floor(this.rng() * SPARK_COLORS.length)],
      });
    }

    // Amber-gold micro-badge floating above the lowered Markhor.
    const badge: FloatingText = {
      id: this.nextId++,
      x: playerX + m.heroWidth * 0.12,
      altitude: m.heroHeight * 0.72 + 8,
      vy: 26,
      life: 0.85,
      maxLife: 0.85,
      text: 'CLOSE DODGE! ✨',
      color: '#F59E0B',
      badge: true,
    };
    if (s.floatingTexts.length >= MAX_FLOATING_TEXTS) s.floatingTexts.shift();
    s.floatingTexts.push(badge);
  }

  private awardDodge(playerX: number): void {
    const s = this.state;
    const m = this.metrics;
    this.dodges += 1;

    // Stack DODGED! above a fresh CLOSE DODGE! badge so the two never overlap.
    const badgeActive = s.floatingTexts.some(
      (float) => float.badge && float.life > float.maxLife - 0.35,
    );
    const float: FloatingText = {
      id: this.nextId++,
      x: playerX + m.heroWidth * 0.15,
      altitude: badgeActive ? m.heroHeight * 1.02 + 20 : m.heroHeight * 0.9 + 16,
      vy: 46,
      life: 0.95,
      maxLife: 0.95,
      text: 'DODGED!',
      color: '#B45309',
    };
    if (s.floatingTexts.length >= MAX_FLOATING_TEXTS) s.floatingTexts.shift();
    s.floatingTexts.push(float);

    const originY = s.player.elevation + m.heroHeight * 0.45;
    for (let i = 0; i < 7; i += 1) {
      this.addParticle({
        kind: 'spark',
        x: playerX + (this.rng() - 0.3) * m.heroWidth * 0.9,
        altitude: originY + (this.rng() - 0.5) * 26,
        vx: -40 - this.rng() * 150,
        vy: 40 + this.rng() * 150,
        gravity: 380,
        drag: 1.6,
        life: 0.35 + this.rng() * 0.3,
        maxLife: 0.65,
        size: 2.4 + this.rng() * 2.2,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 12,
        color: SPARK_COLORS[Math.floor(this.rng() * SPARK_COLORS.length)],
      });
    }
    this.callbacks.onDodge?.(this.dodges);
  }

  /* ---------------------------------------------------------------- */
  /* Collision → impact → smooth reset                                 */
  /* ---------------------------------------------------------------- */

  private registerHit(cause: HitCause, sourceX: number): void {
    const s = this.state;
    const p = s.player;
    if (s.phase !== 'running') return;

    s.phase = 'impact';
    this.impactDuration = IMPACT.duration;
    this.impactTimer = IMPACT.duration;
    this.shakeClock = 0;
    this.shakeAmplitude = this.reducedMotion ? IMPACT.reducedShake : IMPACT.maxShake;
    s.impactFlash = 1;
    s.hitProgress = 0;
    s.speed = 0;
    s.slowMo = 0;
    this.slowMoTimer = 0;

    p.leaning = false;
    p.canCutJump = false;
    this.jumpBuffer = 0;
    this.jumpQueued = false;
    this.airTime = 0;

    this.burstImpact(cause, sourceX);
    const quote = this.callbacks.nextReflectionQuote();
    this.startQuoteCloud(quote, cause);
    this.callbacks.onReflection({ quote, cause });
    this.emitHud(true);
  }

  private burstImpact(cause: HitCause, sourceX: number): void {
    const s = this.state;
    const m = this.metrics;
    const playerX = s.cameraX + m.heroX;
    const impactX = (playerX + sourceX) / 2;
    const impactAltitude = s.player.elevation + m.heroHeight * 0.35;

    const burst = (
      kind: ParticleKind,
      count: number,
      colors: readonly string[],
      options: { spreadX: number; vx: number; vy: number; gravity: number; drag: number; life: number; size: number; spin: number },
    ) => {
      for (let i = 0; i < count; i += 1) {
        const life = options.life * (0.7 + this.rng() * 0.6);
        this.addParticle({
          kind,
          x: impactX + (this.rng() - 0.5) * options.spreadX,
          altitude: Math.max(4, impactAltitude + (this.rng() - 0.4) * 60),
          vx: (this.rng() - 0.5) * options.vx + 40,
          vy: (this.rng() - 0.2) * options.vy,
          gravity: options.gravity,
          drag: options.drag,
          life,
          maxLife: life,
          size: options.size * (0.7 + this.rng() * 0.7),
          rotation: this.rng() * TAU,
          spin: (this.rng() - 0.5) * options.spin,
          color: colors[Math.floor(this.rng() * colors.length)],
        });
      }
    };

    if (cause === 'cactus') {
      burst('leaf', 11, LEAF_COLORS, { spreadX: 46, vx: 260, vy: 300, gravity: 560, drag: 1.4, life: 0.62, size: 5, spin: 16 });
      burst('dust', 8, DUST_COLORS, { spreadX: 54, vx: 180, vy: 120, gravity: 260, drag: 2.4, life: 0.5, size: 6, spin: 2 });
    } else {
      burst('feather', 10, FEATHER_COLORS, { spreadX: 40, vx: 240, vy: 150, gravity: 180, drag: 1.8, life: 1.0, size: 7, spin: 8 });
      burst('spark', 8, SPARK_COLORS, { spreadX: 30, vx: 340, vy: 280, gravity: 520, drag: 1.0, life: 0.38, size: 3.2, spin: 12 });
      burst('dust', 6, DUST_COLORS, { spreadX: 50, vx: 170, vy: 100, gravity: 260, drag: 2.4, life: 0.45, size: 5.5, spin: 2 });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Particles, floating text, dust                                    */
  /* ---------------------------------------------------------------- */

  private addParticle(particle: Particle): void {
    const list = this.state.particles;
    if (list.length >= MAX_PARTICLES) list.shift();
    list.push(particle);
  }

  private spawnDust(
    worldX: number,
    altitude: number,
    count: number,
    velocityX: number,
    velocityY: number,
    life: number,
    size: number,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const particleLife = life * (0.7 + this.rng() * 0.6);
      this.addParticle({
        kind: 'dust',
        x: worldX + (this.rng() - 0.3) * 16,
        altitude: Math.max(0, altitude + this.rng() * 4),
        vx: velocityX + (this.rng() - 0.5) * 95,
        vy: velocityY + (this.rng() - 0.5) * 46,
        gravity: 240,
        drag: 2.6,
        life: particleLife,
        maxLife: particleLife,
        size: size * (0.65 + this.rng() * 0.75),
        rotation: 0,
        spin: 0,
        color: DUST_COLORS[Math.floor(this.rng() * DUST_COLORS.length)],
      });
    }
  }

  /** A drifting feather shed from an eagle's trailing wing edge. */
  private spawnEagleFeather(eagle: EagleEntity): void {
    const m = this.metrics;
    const life = 0.72 + this.rng() * 0.48;
    const eagleHeight = m.eagleWidth * EAGLE_VISUAL.rotatedHeightRatio;
    const altitude = Math.max(
      8,
      eagle.clearance + (0.34 + this.rng() * 0.56) * eagleHeight,
    );
    this.addParticle({
      kind: 'feather',
      x: eagle.x + (0.1 + this.rng() * 0.28) * m.eagleWidth,
      altitude,
      vx: -160 - this.rng() * 140,
      vy: (this.rng() - 0.35) * 64,
      gravity: 120,
      drag: 1.25,
      life,
      maxLife: life,
      size: 3.1 + this.rng() * 2.3,
      rotation: this.rng() * TAU,
      spin: (this.rng() - 0.5) * 7,
      color: FEATHER_COLORS[Math.floor(this.rng() * FEATHER_COLORS.length)],
    });
  }

  /** Tiny grass flecks kicked up from a footfall, launch or landing. */
  private spawnLeafFleck(worldX: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const life = 0.34 + this.rng() * 0.22;
      this.addParticle({
        kind: 'leaf',
        x: worldX + (this.rng() - 0.5) * 14,
        altitude: 2 + this.rng() * 4,
        vx: -90 - this.rng() * 90,
        vy: 95 + this.rng() * 80,
        gravity: 640,
        drag: 1.2,
        life,
        maxLife: life,
        size: 2.3 + this.rng() * 1.6,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 16,
        color: LEAF_COLORS[Math.floor(this.rng() * LEAF_COLORS.length)],
      });
    }
  }

  /** Ground-hugging dust + grass ring kicked outward on jump launch. */
  private spawnJumpShockwave(worldX: number): void {
    for (let i = 0; i < 10; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const speed = 48 + this.rng() * 170;
      const life = 0.32 + this.rng() * 0.2;
      this.addParticle({
        kind: 'dust',
        x: worldX + side * (4 + this.rng() * 10),
        altitude: 1 + this.rng() * 3,
        vx: side * speed - 30,
        vy: 14 + this.rng() * 42,
        gravity: 220,
        drag: 2.8,
        life,
        maxLife: life,
        size: 3.2 + this.rng() * 2.2,
        rotation: 0,
        spin: 0,
        color: DUST_COLORS[Math.floor(this.rng() * DUST_COLORS.length)],
      });
    }
    for (let i = 0; i < 4; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const life = 0.3 + this.rng() * 0.18;
      this.addParticle({
        kind: 'blade',
        x: worldX + side * (3 + this.rng() * 8),
        altitude: 2 + this.rng() * 3,
        vx: side * (50 + this.rng() * 120) - 40,
        vy: 90 + this.rng() * 90,
        gravity: 680,
        drag: 1.1,
        life,
        maxLife: life,
        size: 5 + this.rng() * 3,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 16,
        color: LEAF_COLORS[Math.floor(this.rng() * LEAF_COLORS.length)],
      });
    }
  }

  /** Crisp earth clods + cut grass blades thrown outward on touchdown. */
  private spawnLandingBurst(worldX: number, land: number): void {
    const clods = 5 + Math.round(land * 4);
    for (let i = 0; i < clods; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const life = 0.36 + this.rng() * 0.22;
      this.addParticle({
        kind: 'clod',
        x: worldX + side * (4 + this.rng() * 14),
        altitude: 2 + this.rng() * 3,
        vx: side * (42 + this.rng() * 140) - 45,
        vy: 95 + this.rng() * (120 + land * 50),
        gravity: 780,
        drag: 1.0,
        life,
        maxLife: life,
        size: 2.3 + this.rng() * 2.2,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 15,
        color: EARTH_COLORS[Math.floor(this.rng() * EARTH_COLORS.length)],
      });
    }
    const blades = 4 + Math.round(land * 3);
    for (let i = 0; i < blades; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const life = 0.32 + this.rng() * 0.2;
      this.addParticle({
        kind: 'blade',
        x: worldX + side * (3 + this.rng() * 12),
        altitude: 2 + this.rng() * 4,
        vx: side * (40 + this.rng() * 110) - 55,
        vy: 110 + this.rng() * (110 + land * 50),
        gravity: 700,
        drag: 1.05,
        life,
        maxLife: life,
        size: 5.2 + this.rng() * 3.2,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 17,
        color: LEAF_COLORS[Math.floor(this.rng() * LEAF_COLORS.length)],
      });
    }
  }

  /** Horizontal sliding friction trails skimming along the grass behind the hooves. */
  private spawnFrictionTrail(worldX: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const life = 0.26 + this.rng() * 0.18;
      this.addParticle({
        kind: 'streak',
        x: worldX + (this.rng() - 0.5) * 10,
        altitude: 1.2 + this.rng() * 2.2,
        vx: -26 - this.rng() * 68,
        vy: 4 + this.rng() * 10,
        gravity: 36,
        drag: 1.1,
        life,
        maxLife: life,
        size: 20 + this.rng() * 18,
        rotation: (this.rng() - 0.5) * 0.06,
        spin: 0,
        color: this.rng() < 0.55 ? '#FDE68A' : '#F5E6C8',
      });
    }
  }

  /** Continuous cut grass blades kicked up while power-sliding. */
  private spawnBladeCut(worldX: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const life = 0.34 + this.rng() * 0.22;
      this.addParticle({
        kind: 'blade',
        x: worldX + (this.rng() - 0.5) * 12,
        altitude: 2 + this.rng() * 4,
        vx: -130 - this.rng() * 200,
        vy: 95 + this.rng() * 145,
        gravity: 700,
        drag: 1.0,
        life,
        maxLife: life,
        size: 5.6 + this.rng() * 3.6,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 18,
        color: LEAF_COLORS[Math.floor(this.rng() * LEAF_COLORS.length)],
      });
    }
  }

  /** Glowing golden sparks thrown off the grass while the Markhor slides under an eagle. */
  private spawnSlideSparks(worldX: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const life = 0.28 + this.rng() * 0.2;
      this.addParticle({
        kind: 'spark',
        x: worldX + (this.rng() - 0.5) * 12,
        altitude: 2 + this.rng() * 5,
        vx: -110 - this.rng() * 150,
        vy: 45 + this.rng() * 105,
        gravity: 250,
        drag: 1.8,
        life,
        maxLife: life,
        size: 1.7 + this.rng() * 1.5,
        rotation: this.rng() * TAU,
        spin: (this.rng() - 0.5) * 18,
        color: SPARK_COLORS[Math.floor(this.rng() * SPARK_COLORS.length)],
      });
    }
  }

  private stepFx(dt: number): void {
    const s = this.state;

    if (s.particles.length > 0) {
      for (const particle of s.particles) {
        particle.life -= dt;
        particle.vy -= particle.gravity * dt;
        const drag = Math.max(0, 1 - particle.drag * dt);
        particle.vx *= drag;
        if (particle.kind !== 'feather') particle.vy *= drag;
        if (particle.kind === 'feather') {
          // Feathers flutter sideways while drifting down slowly.
          particle.vx += Math.sin(particle.life * 16 + particle.size) * 34 * dt;
        }
        particle.x += particle.vx * dt;
        particle.altitude += particle.vy * dt;
        particle.rotation += particle.spin * dt;
        // Rising-block motes are born below ground level inside the canyon and
        // float up through the gap, so they ignore the grass floor clamp.
        if (particle.altitude < 0 && particle.kind !== 'mote') {
          particle.altitude = 0;
          particle.vy = 0;
          particle.vx *= 0.55;
          particle.spin *= 0.4;
        }
      }
      s.particles = s.particles.filter((particle) => particle.life > 0);
    }

    for (const gap of s.gaps) {
      if (gap.pillarState === 'locked') gap.lockedAge += dt;
    }

    if (s.floatingTexts.length > 0) {
      for (const float of s.floatingTexts) {
        float.life -= dt;
        float.altitude += float.vy * dt;
      }
      s.floatingTexts = s.floatingTexts.filter((float) => float.life > 0);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Throttled HUD snapshots                                           */
  /* ---------------------------------------------------------------- */

  private buildHud(): HudSnapshot {
    const courseLength = WORLD.courseLengthMeters;
    const total = clamp(this.state.cameraX / WORLD.pixelsPerMeter, 0, courseLength);
    const seasonIndex = getSeasonIndexForMeters(total);
    const season = SEASONS[seasonIndex];
    const wholeMeters = Math.min(courseLength, Math.floor(total + 1e-6));
    return {
      meters: wholeMeters,
      courseLengthMeters: courseLength,
      progress: courseLength > 0 ? total / courseLength : 0,
      totalMeters: wholeMeters,
      seasonIndex,
      seasonStage: season.stage,
      seasonName: season.name,
      seasonSubtitle: season.subtitle,
      seasonTagline: season.tagline,
      leapsTaken: this.leapsTaken,
      pillarsRisen: this.pillarsRisen,
      phase: this.state.phase,
    };
  }

  private stepHud(dt: number): void {
    this.hudClock += dt;
    if (this.hudClock < HUD_INTERVAL) return;
    this.hudClock = 0;
    this.emitHud(false);
  }

  private emitHud(force: boolean): void {
    const snapshot = this.buildHud();
    const previous = this.lastHud;
    const changed =
      !previous ||
      previous.phase !== snapshot.phase ||
      previous.meters !== snapshot.meters ||
      previous.totalMeters !== snapshot.totalMeters ||
      previous.seasonIndex !== snapshot.seasonIndex ||
      previous.leapsTaken !== snapshot.leapsTaken ||
      previous.pillarsRisen !== snapshot.pillarsRisen ||
      Math.abs(previous.progress - snapshot.progress) > 0.002;
    if (!force && !changed) return;
    this.lastHud = snapshot;
    this.callbacks.onHudUpdate(snapshot);
  }
}

export type { RunPhase };
