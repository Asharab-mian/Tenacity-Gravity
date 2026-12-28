/**
 * Level tuning + shared scene layout for the four-season 1000 m mountain course.
 *
 * Everything that defines fairness — jump arc, hitboxes, the Hard → Relax → Hard
 * cactus wave rhythm and the 0.6s eagle warning — lives here so the engine, the
 * renderer and the docs read from a single source of truth.
 */

/* ------------------------------------------------------------------ */
/* Small math helpers                                                  */
/* ------------------------------------------------------------------ */

export const TAU = Math.PI * 2;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

export function mod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/** Deterministic PRNG (mulberry32) so wave pacing is reproducible in tests. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

/* ------------------------------------------------------------------ */
/* World & tuning constants                                            */
/* ------------------------------------------------------------------ */

/**
 * Hero sprite manifest for `public/assets/character.png` (450×600, drawn as
 * supplied). The transparent padding is trimmed at draw time so `heroWidth` /
 * `heroHeight` describe the visible Markhor: opaque pixels span x 62–382 and
 * y 33–561, and the boot soles sit exactly on the bottom trim edge.
 */
export const HERO_SPRITE = {
  sourceWidth: 450,
  sourceHeight: 600,
  trimX: 62,
  trimY: 33,
  trimWidth: 320,
  trimHeight: 528,
} as const;

/**
 * Eagle sprite manifest for `public/assets/obstacle.png` (the supplied
 * `Obstacle.png`, 600×600 with transparent padding). Opaque pixels span
 * x 72–557 and y 76–474; the padding is trimmed at draw time so `eagleWidth`
 * is the visible wingspan and the drawn aspect stays 486:399.
 */
export const EAGLE_SPRITE = {
  sourceWidth: 600,
  sourceHeight: 600,
  trimX: 72,
  trimY: 76,
  trimWidth: 486,
  trimHeight: 399,
} as const;

/** Visible eagle aspect ratio (486×399 source trim; drawn level at `EAGLE_VISUAL.flightRotation`). */
export const BIRD_ASPECT = EAGLE_SPRITE.trimWidth / EAGLE_SPRITE.trimHeight;

/**
 * Exact Markhor body proportions (CSS px) — identical on every viewport.
 * Standing: 80px wide × 96px tall. Leaning/ducking: tilted +0.48 rad and
 * squashed vertically (scaleY 0.56) about the hooves (groundY), giving a
 * ~52px-tall silhouette whose feet stay planted on the grass line.
 *
 * Run cadence is distance-driven: one full two-leg stride covers
 * `runCycleDistance` CSS px of ground (0.30 s at 320 px/s). Each leg spends
 * `runStanceFraction` of that cycle planted (≈ 0.081 s here, close to a real
 * sprint's contact time) and the rest swinging with a lifted, knee-bent heel
 * kick. Stance travel of each sole equals the grass scrolled beneath it, so
 * planted boots do not skate.
 */
export const HERO = {
  /** Standing render + collision width. */
  width: 80,
  /** Standing render + collision height. */
  height: 96,
  /** Ducked collision / rendered height while leaning. */
  leanHeight: 52,
  /** Vertical squash while power-sliding (96px × 0.54 × 1.12 stretch, tilted → ~52.7px silhouette). */
  leanScaleY: 0.54,
  /** Horizontal stretch while power-sliding. */
  leanScaleX: 1.12,
  /** Forward slide pitch while leaning (rad; +0.55 rad ≈ +31.5°). */
  leanTilt: 0.55,
  /** Ground distance covered by one complete two-step run cycle (CSS px). */
  runCycleDistance: 96,
  /** Fraction of the run cycle each leg spends on the ground (0..1). */
  runStanceFraction: 0.27,
  /** Forward torso lean while running (rad; +0.085 rad ≈ +4.9°). */
  runLean: 0.085,
  /** Airborne tilt (rad): nose up while rising (vy < 0), nose down while falling (vy > 0). */
  airRiseTilt: -0.2,
  airFallTilt: 0.15,
} as const;

/**
 * Exact cactus proportions (CSS px) — every cactus is the same fair size,
 * shorter than the 96px standing Markhor. The 32×62 inner hitbox is centred
 * inside the 44×72 sprite (6px side margins, 10px blossom margin) so outer
 * arm/blossom pixels never cause unfair deaths.
 */
export const CACTUS = {
  width: 44,
  height: 72,
  hitWidth: 32,
  hitHeight: 62,
} as const;

export const WORLD = {
  /** Forward run speed of the grass (px/s). Mountains scroll by parallax fractions of it. */
  runSpeed: 320,
  pixelsPerMeter: 42,
  /** Total playable course distance: 0 m → 1000 m. */
  courseLengthMeters: 1000,
  /** Each seasonal stage spans 250 m: 0–250, 250–500, 500–750, 750–1000. */
  stageLengthMeters: 250,
  /** Smooth color/atmosphere cross-fade width centred on each 250 m boundary (m). */
  seasonTransitionMeters: 35,
} as const;

/* ------------------------------------------------------------------ */
/* Four-season course (0 m → 1000 m)                                   */
/* ------------------------------------------------------------------ */

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SeasonDefinition {
  /** Zero-based index (0..3). */
  index: number;
  /** One-based display stage number (1..4). */
  stage: number;
  id: SeasonId;
  name: string;
  tagline: string;
  startMeters: number;
  endMeters: number;
  /** HUD subtitle, e.g. "STAGE 2 • GOLDEN SUMMER". */
  subtitle: string;
  /** Seasonal milestone badge copy, e.g. "SEASON SHIFT: AMBER AUTUMN — Keep Rising". */
  shiftMessage: string;
}

export const SEASONS: readonly SeasonDefinition[] = [
  {
    index: 0,
    stage: 1,
    id: 'spring',
    name: 'Spring Ridge',
    tagline: 'Fresh Beginnings',
    startMeters: 0,
    endMeters: 250,
    subtitle: 'STAGE 1 • SPRING RIDGE',
    shiftMessage: 'SEASON SHIFT: SPRING RIDGE — Fresh Beginnings',
  },
  {
    index: 1,
    stage: 2,
    id: 'summer',
    name: 'Golden Summer',
    tagline: 'Full Momentum',
    startMeters: 250,
    endMeters: 500,
    subtitle: 'STAGE 2 • GOLDEN SUMMER',
    shiftMessage: 'SEASON SHIFT: GOLDEN SUMMER — Keep Rising',
  },
  {
    index: 2,
    stage: 3,
    id: 'autumn',
    name: 'Amber Autumn',
    tagline: 'Resilience Through Change',
    startMeters: 500,
    endMeters: 750,
    subtitle: 'STAGE 3 • AMBER AUTUMN',
    shiftMessage: 'SEASON SHIFT: AMBER AUTUMN — Keep Rising',
  },
  {
    index: 3,
    stage: 4,
    id: 'winter',
    name: 'Winter Summit',
    tagline: 'Endurance to the Top',
    startMeters: 750,
    endMeters: 1000,
    subtitle: 'STAGE 4 • WINTER SUMMIT',
    shiftMessage: 'SEASON SHIFT: WINTER SUMMIT — Keep Rising',
  },
] as const;

/** Boundary metres where the next season begins (250, 500, 750). 1000 m is victory. */
export const SEASON_MILESTONES: readonly number[] = [250, 500, 750];

/** Stage index (0..3) for a distance along the course; clamped at both ends. */
export function getSeasonIndexForMeters(meters: number): number {
  const clamped = clamp(meters, 0, WORLD.courseLengthMeters - 0.0001);
  return clamp(Math.floor(clamped / WORLD.stageLengthMeters), 0, SEASONS.length - 1);
}

export interface SeasonBlend {
  /** Stage shown in the HUD (changes exactly at the 250 m boundary). */
  stageIndex: number;
  /** Season being faded from (background layers). */
  fromIndex: number;
  /** Season being faded to (background layers). */
  toIndex: number;
  /** 0..1 eased cross-fade progress; 0 outside every transition zone. */
  t: number;
}

/**
 * Resolves the seasonal backdrop blend at a given course distance. Each
 * boundary has a 35 m cross-fade centred on it (e.g. 232.5–267.5 m for the
 * Spring → Summer shift), so colours and atmosphere never snap.
 */
export function getSeasonBlend(meters: number): SeasonBlend {
  const clamped = clamp(meters, 0, WORLD.courseLengthMeters);
  const stageIndex = getSeasonIndexForMeters(clamped);
  const half = WORLD.seasonTransitionMeters / 2;
  for (let boundary = WORLD.stageLengthMeters; boundary < WORLD.courseLengthMeters; boundary += WORLD.stageLengthMeters) {
    const delta = clamped - boundary;
    if (Math.abs(delta) <= half) {
      const u = clamp((delta + half) / (2 * half), 0, 1);
      const eased = u * u * (3 - 2 * u);
      const toIndex = Math.round(boundary / WORLD.stageLengthMeters);
      if (eased >= 1) return { stageIndex, fromIndex: toIndex, toIndex, t: 0 };
      return { stageIndex, fromIndex: toIndex - 1, toIndex, t: eased };
    }
  }
  return { stageIndex, fromIndex: stageIndex, toIndex: stageIndex, t: 0 };
}

/**
 * Hero collision box (CSS px): the exact 80×96 body box while standing, and
 * the 52px ducked height while leaning under an eagle.
 */
export const HERO_HITBOX = {
  halfWidth: HERO.width / 2,
  /** Hoof/leg half-width for ground obstacles — matches the visual boot span (prevents phantom edge hits). */
  footHalfWidth: 24,
  standHeight: HERO.height,
  leanHeight: HERO.leanHeight,
} as const;

/**
 * Cactus pacing = Hard → Relax → Hard waves.
 * Each cluster holds 2–3 cacti (all 44×72), centres 340–420px apart. After every
 * cluster there is an edge-to-edge run of clear grass 750–950px wide — enough
 * to land, breathe and fit an eagle encounter on plain ground.
 */
export const CACTUS_PACING = {
  clusterMin: 2,
  clusterMax: 3,
  /** Centre-to-centre distance between cacti inside one cluster (px). */
  intraSpacingMin: 340,
  intraSpacingMax: 420,
  /** Clear grass between the last cactus of a cluster and the next cluster (px). */
  breathingRoomMin: 750,
  breathingRoomMax: 950,
  /** Open grass before the very first cluster enters, measured from the right edge. */
  initialClearRun: 520,
  /** Extra breathing room granted after a reset. */
  resetExtraClearRun: 140,
  /** Spawn the next cluster once its clear edge is this close to entering the screen. */
  spawnLookahead: 320,
  /** Cacti are removed once this far behind the player. */
  cullBehind: 180,
} as const;

/**
 * Incoming eagle hazards.
 * `clearance` is the gap between the grass and the eagle's lowest pixel: on
 * level flight the rotated sprite sits directly above that line, so its
 * physical box spans [clearance, clearance + rotated sprite height] above grass.
 * A constant ~62px chest/head-height flight line sits above the 52px leaning
 * Markhor (safe lean dodge) and through the 96px upright silhouette (hit).
 *
 * The eagle is a lethal hazard for any Markhor whose body box overlaps the
 * sprite's box: running straight into it collides, leaning ducks the hitbox
 * under it, and a jump only clears it if the Markhor is actually above the
 * eagle when they cross (jumping into it still counts as contact). Encounters
 * are scheduled only when enough plain grass lies ahead for warning + full pass.
 */
export const EAGLE_HAZARD = {
  warningSeconds: 0.6,
  /** Constant chest/head-height flight clearance above the grass (px). */
  clearanceMin: 62,
  clearanceMax: 62,
  /**
   * Eagle's own leftward world speed (px/s); closing speed adds the run speed.
   * Tuned so a full warning + flight + pass fits inside one 750–950px wave
   * breathing room at common viewport widths.
   */
  worldSpeed: 660,
  /** Collision half-width as a fraction of the drawn eagle width. */
  hitHalfWidthFactor: 0.3,
  firstDelayMin: 4.2,
  firstDelayMax: 5.6,
  intervalMin: 4.6,
  intervalMax: 7.0,
  /** Extra cull margin beyond the drawn eagle width. */
  cullMargin: 90,
  /** Small landing margin (px) kept between the eagle's pass and the next cactus zone. */
  clearGroundBuffer: 50,
} as const;

/** Sprite presentation constants shared by the renderer and eagle collision logic. */
export const EAGLE_VISUAL = {
  /**
   * Rotation about the trimmed sprite centre (rad; negative = counterclockwise
   * in canvas coordinates) so beak, torso and tail fly completely horizontal.
   */
  flightRotation: -0.2,
  /** Soaring bob: `sin(time * soarFrequency) * soarAmplitude` px around the flight line. */
  soarFrequency: 5,
  soarAmplitude: 6,
  /** Lowest opaque pixel below the rotated centre as a fraction of eagle width. */
  bottomExtentRatio: 0.382,
  /** Total opaque height of the level-flying rotated eagle as a fraction of eagle width. */
  rotatedHeightRatio: 0.859,
  /** Fraction of the eagle width the fallback vector eagle dips below its centre. */
  fallbackBottomExtentRatio: 0.16,
} as const;

/**
 * Signature Mechanic A — Impossible Ground Gaps & Rising Ground-Block Rescue.
 *
 * Each 250 m seasonal stage hides two canyon gaps, far wider than the
 * Markhor's maximum jump arc (~236 px horizontal at 320 px/s and 0.74 s
 * airtime), so every season has two signature impossible leaps (eight across
 * the 1000 m course). Any committed leap into a gap drops the hero slightly
 * below the grass line before a warm Amber-Gold bridge block catches him and
 * rises flush with the main ground (`y === groundTop`).
 *
 * Walking off without ever pressing Jump is not a leap: the run gently rewinds
 * just before the gap with a friendly "Press Jump" nudge.
 */
export const IMPOSSIBLE_GAP = {
  /** How far (px) the Markhor drops below the grass line before the block catches him. */
  dropDepth: 85,
  /** Seconds for the rising block to travel from catch depth to flush with the ground. */
  riseSeconds: 0.9,
  /** Effort needed for a rescue. Any launched jump records 1.0; a walk-off records 0. */
  effortThreshold: 0.85,
  /**
   * Gap layout per 250 m stage (offsets from the stage start, px): two
   * impossible leaps in every season, at ≈71 m and ≈171 m into each stage.
   */
  slots: [{ offset: 3000 }, { offset: 7200 }],
  /** Widths cycled across the eight course gaps (520–600 px). */
  widths: [560, 520, 600, 540],
  /** Keep cacti and eagles this far (px) from every gap edge. */
  hazardMargin: 280,
  /** Spawn a gap this far ahead of the right screen edge. */
  spawnLookahead: 360,
  /** Cull a gap once its right edge is this far behind the camera. */
  cullBehind: 240,
  /** Gentle walk-off rewind: place the hero this far before the gap's left edge. */
  walkOffResetDistance: 190,
} as const;

/** World width (px) of one 250 m seasonal stage. */
export const STAGE_LENGTH_PX = WORLD.stageLengthMeters * WORLD.pixelsPerMeter;
/** Total distance (px) that maps to the 1000 m HUD finish line. */
export const COURSE_LENGTH_PX = WORLD.courseLengthMeters * WORLD.pixelsPerMeter;
/** Backwards-compatible alias for one 250 m stage width. */
export const RIDGE_STRETCH_PX = STAGE_LENGTH_PX;

export interface GapPlan {
  /** Monotonic deterministic gap index across the endless course. */
  index: number;
  /** World x of the gap's left cliff edge. */
  x: number;
  width: number;
  slot: number;
  stretch: number;
}

/** Total deterministic gap count on the 1000 m course (2 per seasonal stage). */
export const TOTAL_GAP_COUNT = SEASONS.length * IMPOSSIBLE_GAP.slots.length;

/** Deterministic plan for gap `index` (two per 250 m seasonal stage, eight total). */
export function gapPlanForIndex(index: number): GapPlan {
  const slotCount = IMPOSSIBLE_GAP.slots.length;
  const safeIndex = Math.max(0, Math.floor(index));
  const stretch = Math.min(SEASONS.length - 1, Math.floor(safeIndex / slotCount));
  const slot = safeIndex - stretch * slotCount;
  const spec = IMPOSSIBLE_GAP.slots[Math.min(slotCount - 1, slot)];
  const widths = IMPOSSIBLE_GAP.widths;
  return {
    index: safeIndex,
    x: stretch * STAGE_LENGTH_PX + spec.offset,
    width: widths[stretch % widths.length],
    slot,
    stretch,
  };
}

/** All deterministic gap plans inside the 1000 m course that overlap [fromX, toX]. */
export function gapPlansInRange(fromX: number, toX: number): GapPlan[] {
  const plans: GapPlan[] = [];
  if (!(toX >= fromX)) return plans;
  const slotCount = IMPOSSIBLE_GAP.slots.length;
  const firstStretch = Math.max(0, Math.floor(fromX / STAGE_LENGTH_PX));
  const lastStretch = Math.min(
    SEASONS.length - 1,
    Math.max(0, Math.floor(toX / STAGE_LENGTH_PX)),
  );
  for (let stretch = firstStretch; stretch <= lastStretch; stretch += 1) {
    for (let slot = 0; slot < slotCount; slot += 1) {
      const plan = gapPlanForIndex(stretch * slotCount + slot);
      if (plan.x + plan.width >= fromX && plan.x <= toX) plans.push(plan);
    }
  }
  return plans;
}

/** Impact / reset feel (seconds). */
export const IMPACT = {
  duration: 0.62,
  flashDuration: 0.32,
  wipeDuration: 0.34,
  maxShake: 15,
  reducedShake: 3.5,
} as const;

/* ------------------------------------------------------------------ */
/* Shared scene layout (CSS pixels)                                    */
/* ------------------------------------------------------------------ */

export interface SceneMetrics {
  width: number;
  height: number;
  groundTop: number;
  groundHeight: number;
  mountainBand: number;
  sunX: number;
  sunY: number;
  sunRadius: number;
  /** Fixed screen x of the Markhor's feet. */
  heroX: number;
  /** Exact standing size (80×96 CSS px) on every viewport. */
  heroWidth: number;
  heroHeight: number;
  eagleWidth: number;
  /** Eagle flight clearance range above the grass; always ducks-under / hits-standing. */
  eagleClearanceMin: number;
  eagleClearanceMax: number;
}

export function computeMetrics(width: number, height: number): SceneMetrics {
  const groundHeight = clamp(height * 0.23, 84, 210);
  const groundTop = height - groundHeight;

  // Exact, viewport-independent proportions: the Markhor always stands 80×96
  // and every cactus is 44×72 (shorter than the Markhor) on every screen.
  const heroWidth = HERO.width;
  const heroHeight = HERO.height;
  const heroX = clamp(width * 0.17, Math.max(84, heroWidth * 0.5 + 26), 280);

  const eagleWidth = clamp(width * 0.07, 72, 104);
  const sunRadius = clamp(Math.min(width, height) * 0.055, 24, 48);

  // Eagle flight line (~62px above the grass) sits below the top of the 96px
  // standing Markhor — so an upright runner collides — and above the ~52px
  // ducked silhouette, so leaning passes cleanly underneath. Jumping clear is
  // tight by design and only works near the top of the arc at narrower widths.
  const eagleClearanceMin = EAGLE_HAZARD.clearanceMin;
  const eagleClearanceMax = EAGLE_HAZARD.clearanceMax;

  return {
    width,
    height,
    groundTop,
    groundHeight,
    mountainBand: clamp(height * 0.4, 230, 340),
    sunX: width * 0.8,
    sunY: Math.max(height * 0.19, 112),
    sunRadius,
    heroX,
    heroWidth,
    heroHeight,
    eagleWidth,
    eagleClearanceMin,
    eagleClearanceMax,
  };
}

/* ------------------------------------------------------------------ */
/* Cactus wave planner                                                 */
/* ------------------------------------------------------------------ */

export interface CactusSpawn {
  /** Offset of the cactus centre from the cluster's left clear edge (px). */
  offset: number;
  variant: 0 | 1;
}

export interface CactusClusterPlan {
  cacti: CactusSpawn[];
  /** Distance from this cluster's left clear edge to the next cluster's left clear edge. */
  nextCursorOffset: number;
  /** Edge-to-edge clear grass after this cluster (px). */
  breathingRoom: number;
}

/**
 * Plans one Hard wave (2–3 cacti, all 44×72, centres 340–420px apart) followed
 * by one Relax stretch (750–950px of edge-to-edge clear grass). Every cactus
 * is the same size, so `metrics` is accepted for signature stability only.
 */
export function planCactusCluster(_metrics: SceneMetrics, rng: () => number): CactusClusterPlan {
  const count =
    CACTUS_PACING.clusterMin +
    Math.floor(rng() * (CACTUS_PACING.clusterMax - CACTUS_PACING.clusterMin + 1));
  const cacti: CactusSpawn[] = [];
  const halfWidth = CACTUS.width / 2;
  let offset = 0;

  for (let i = 0; i < count; i += 1) {
    const variant: 0 | 1 = rng() < 0.58 ? 0 : 1;
    if (i === 0) {
      offset = halfWidth;
    } else {
      offset += randRange(rng, CACTUS_PACING.intraSpacingMin, CACTUS_PACING.intraSpacingMax);
    }
    cacti.push({ offset, variant });
  }

  const breathingRoom = randRange(rng, CACTUS_PACING.breathingRoomMin, CACTUS_PACING.breathingRoomMax);
  return {
    cacti,
    nextCursorOffset: offset + halfWidth + breathingRoom,
    breathingRoom,
  };
}

/** Technical limits used by the jump tuning docs and sanity checks (all CSS px). */
export const TUNING = {
  heroStandHitHeight: () => HERO_HITBOX.standHeight,
  heroLeanHitHeight: () => HERO_HITBOX.leanHeight,
  heroHitHalfWidth: () => HERO_HITBOX.halfWidth,
  cactusHitHeight: () => CACTUS.hitHeight,
  cactusHitHalfWidth: () => CACTUS.hitWidth / 2,
  eagleHitHalfWidth: (eagleWidth: number) => eagleWidth * EAGLE_HAZARD.hitHalfWidthFactor,
} as const;
