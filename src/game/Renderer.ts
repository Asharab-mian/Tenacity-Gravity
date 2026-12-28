/**
 * Sunlit Horizon gameplay renderer.
 *
 * Layers (back to front): sky + sun → drifting clouds → three parallax mountain
 * tiles → horizon haze → wrapping grass/soil tile → cacti → Markhor → incoming
 * eagles → particles, floating text and the right-edge eagle warning.
 *
 * The sky is painted per frame (cheap gradients); the repeating mountain and
 * ground tiles are baked into DPR-scaled offscreen canvases on resize so the
 * 60 fps loop mostly composites images and draws a handful of sprites.
 */

import { HERO_MOTION, type FinaleState, type QuoteCloudState, type RenderState } from './Entities';
import { QUOTE_CLOUD_TAGS, QUOTE_CLOUD_TIMING } from '../data/quotes';
import { FINALE_STOP_DISTANCE_PX, FINALE_TIMING } from './finale';
import {
  BIRD_ASPECT,
  COURSE_LENGTH_PX,
  EAGLE_HAZARD,
  EAGLE_SPRITE,
  EAGLE_VISUAL,
  HERO,
  HERO_SPRITE,
  IMPOSSIBLE_GAP,
  TAU,
  WORLD,
  clamp,
  computeMetrics,
  getSeasonBlend,
  lerp,
  mod,
  mulberry32,
  type SceneMetrics,
  type SeasonBlend,
  type SeasonId,
} from './LevelData';
import { easedRiseProgress } from './Physics';

const PALETTE = {
  cloud: '#F8FAFC',
  mist: '#EEF2FF',
  brand: '#4F46E5',
  brandHover: '#4338CA',
  brandSoft: '#C7D2FE',
  reward: '#F59E0B',
  rewardBright: '#FBBF24',
  rewardPale: '#FDE68A',
  hazard: '#F43F5E',
  ink: '#0F172A',
} as const;

const HERO_SRC = `${import.meta.env.BASE_URL}assets/character.png`;
const BIRD_SRC = `${import.meta.env.BASE_URL}assets/obstacle.png`;
const preloadedImages: HTMLImageElement[] = [];

/**
 * Warms the HTTP cache and async decode for the gameplay sprites while the
 * player is still on the welcome screen, so starting a run is hitch-free.
 */
export function preloadRendererImages(): void {
  for (const src of [HERO_SRC, BIRD_SRC]) {
    if (preloadedImages.some((img) => img.src.endsWith(src))) continue;
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    preloadedImages.push(img);
    try {
      void img.decode().catch(() => undefined);
    } catch {
      // Older browsers without decode() simply fetch the file into cache.
    }
  }
  // Warm the finale caption serif for the HTML overlay while the player is
  // still on welcome/check-in, so Cormorant Garamond is ready long before the
  // 1000 m captions mount.
  if (typeof document !== 'undefined' && 'fonts' in document) {
    void document.fonts.load('600 28px "Cormorant Garamond"').catch(() => undefined);
    void document.fonts.load('italic 600 28px "Cormorant Garamond"').catch(() => undefined);
  }
}
const FONT_DISPLAY = '"Plus Jakarta Sans", Inter, ui-sans-serif, system-ui, sans-serif';

/** Extra pixels baked above the grass line so tall blade tips are not clipped. */
const GROUND_PAD = 18;

/** Camera-follow fractions for the far → near mountain ranges (far moves slowest). */
const PARALLAX = [0.07, 0.15, 0.26] as const;

/** Pixels of parallax applied to the drifting clouds per pixel of camera travel. */
const CLOUD_PARALLAX = 0.03;

/* ------------------------------------------------------------------ */
/* Four-season visual palettes (baked per season, cross-faded smoothly) */
/* ------------------------------------------------------------------ */

type AmbientKind = 'petal' | 'pollen' | 'leaf' | 'snow';
type Rgb = readonly [number, number, number];

function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function lerpHex(from: string, to: string, t: number): string {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

interface GroundPalette {
  soil: readonly [string, string, string, string];
  strata: readonly [string, string, string, string];
  pebbleLight: string;
  pebbleDark: string;
  pebbleHighlight: string;
  lipShadow: string;
  grassBed: readonly [string, string, string];
  grassBack: readonly [string, string, string, string];
  grassFront: readonly [string, string, string, string];
  flowerPetal: string;
  flowerPetalAlt: string;
  flowerCenter: string;
  flowerCenterAlt: string;
  flowerStem: string;
  hasFlowers: boolean;
}

interface MountainPaint {
  top: string;
  bottom: string;
  ridge: string;
  snow: string | null;
  snowDepth: number;
}

interface SeasonPalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonWash: string;
  horizonAlpha: number;
  haloInner: string;
  haloInnerAlpha: number;
  haloMid: string;
  haloMidAlpha: number;
  sunStops: readonly [string, string, string, string];
  sunRimAlpha: number;
  cloudShade: string;
  haze: string;
  hazeAlphaMid: number;
  hazeAlphaBottom: number;
  rays: {
    inner: string;
    mid: string;
    outer: string;
    innerAlpha: number;
    midAlpha: number;
    outerAlpha: number;
    drawAlpha: number;
  };
  mountains: readonly [MountainPaint, MountainPaint, MountainPaint];
  ground: GroundPalette;
  ambient: AmbientKind;
}

const SPRING_GROUND: GroundPalette = {
  soil: ['#8B5A34', '#734526', '#54311B', '#35200F'],
  strata: [
    'rgba(214, 160, 104, 0.16)',
    'rgba(46, 26, 13, 0.24)',
    'rgba(198, 140, 86, 0.12)',
    'rgba(24, 13, 7, 0.26)',
  ],
  pebbleLight: 'rgba(206, 158, 108, 0.3)',
  pebbleDark: 'rgba(32, 18, 9, 0.4)',
  pebbleHighlight: 'rgba(255, 232, 196, 0.22)',
  lipShadow: 'rgba(20, 11, 6, 0.46)',
  grassBed: ['#4ADE80', '#22C55E', '#15803D'],
  grassBack: ['#15803D', '#16A34A', '#22C55E', '#34D399'],
  grassFront: ['#4ADE80', '#86EFAC', '#A7F3D0', '#BBF7D0'],
  flowerPetal: '#FFFFFF',
  flowerPetalAlt: '#FBCFE8',
  flowerCenter: '#F59E0B',
  flowerCenterAlt: '#FBBF24',
  flowerStem: '#15803D',
  hasFlowers: true,
};

const SUMMER_GROUND: GroundPalette = {
  soil: ['#96613A', '#7C4A28', '#5C361E', '#3A230F'],
  strata: [
    'rgba(228, 174, 108, 0.18)',
    'rgba(54, 30, 14, 0.22)',
    'rgba(214, 156, 88, 0.14)',
    'rgba(26, 14, 7, 0.24)',
  ],
  pebbleLight: 'rgba(224, 176, 118, 0.32)',
  pebbleDark: 'rgba(36, 20, 10, 0.4)',
  pebbleHighlight: 'rgba(255, 238, 190, 0.26)',
  lipShadow: 'rgba(24, 13, 6, 0.46)',
  grassBed: ['#BEF264', '#84CC16', '#4D7C0F'],
  grassBack: ['#3F6212', '#4D7C0F', '#65A30D', '#84CC16'],
  grassFront: ['#A3E635', '#BEF264', '#D9F99D', '#FDE047'],
  flowerPetal: '#FEF08A',
  flowerPetalAlt: '#FFFFFF',
  flowerCenter: '#D97706',
  flowerCenterAlt: '#F59E0B',
  flowerStem: '#4D7C0F',
  hasFlowers: true,
};

const AUTUMN_GROUND: GroundPalette = {
  soil: ['#7C4624', '#63351B', '#492513', '#2E170C'],
  strata: [
    'rgba(224, 152, 82, 0.2)',
    'rgba(46, 21, 10, 0.26)',
    'rgba(236, 160, 84, 0.13)',
    'rgba(24, 11, 6, 0.28)',
  ],
  pebbleLight: 'rgba(224, 156, 92, 0.32)',
  pebbleDark: 'rgba(34, 16, 8, 0.44)',
  pebbleHighlight: 'rgba(255, 224, 176, 0.24)',
  lipShadow: 'rgba(24, 10, 5, 0.5)',
  grassBed: ['#F59E0B', '#D97706', '#92400E'],
  grassBack: ['#92400E', '#B45309', '#D97706', '#F59E0B'],
  grassFront: ['#FB923C', '#F59E0B', '#FBBF24', '#FDE68A'],
  flowerPetal: '#FDE68A',
  flowerPetalAlt: '#FDBA74',
  flowerCenter: '#B45309',
  flowerCenterAlt: '#92400E',
  flowerStem: '#92400E',
  hasFlowers: true,
};

const WINTER_GROUND: GroundPalette = {
  soil: ['#475569', '#334155', '#1E293B', '#0F172A'],
  strata: [
    'rgba(226, 232, 240, 0.2)',
    'rgba(15, 23, 42, 0.32)',
    'rgba(191, 219, 254, 0.13)',
    'rgba(2, 6, 23, 0.34)',
  ],
  pebbleLight: 'rgba(226, 232, 240, 0.34)',
  pebbleDark: 'rgba(15, 23, 42, 0.44)',
  pebbleHighlight: 'rgba(255, 255, 255, 0.34)',
  lipShadow: 'rgba(15, 23, 42, 0.42)',
  grassBed: ['#F8FAFC', '#F1F5F9', '#CBD5E1'],
  grassBack: ['#64748B', '#94A3B8', '#A8B8CC', '#CBD5E1'],
  grassFront: ['#F8FAFC', '#FFFFFF', '#E0F2FE', '#DBEAFE'],
  flowerPetal: '#FFFFFF',
  flowerPetalAlt: '#E0F2FE',
  flowerCenter: '#93C5FD',
  flowerCenterAlt: '#BFDBFE',
  flowerStem: '#94A3B8',
  hasFlowers: false,
};

/**
 * Exact seasonal atmosphere stack. Every season keeps the same geometry and
 * layer band scales; only the palette + ambient particle kind change, which
 * makes alpha cross-fades between neighbouring seasons seamless.
 */
const SEASON_PALETTES: readonly SeasonPalette[] = [
  {
    // Stage 1 — Spring Ridge (Fresh Beginnings)
    skyTop: '#F8FAFC',
    skyMid: '#F1F5FF',
    skyBottom: '#E0E7FF',
    horizonWash: '#FDE68A',
    horizonAlpha: 0.22,
    haloInner: '#FDE68A',
    haloInnerAlpha: 0.5,
    haloMid: '#FBBF24',
    haloMidAlpha: 0.18,
    sunStops: ['#FEF9C3', '#FDE68A', '#FBBF24', '#F59E0B'],
    sunRimAlpha: 0.6,
    cloudShade: '#C7D2FE',
    haze: '#F8FAFC',
    hazeAlphaMid: 0.3,
    hazeAlphaBottom: 0.62,
    rays: {
      inner: '#FEF9C3',
      mid: '#FDE68A',
      outer: '#FBBF24',
      innerAlpha: 0.3,
      midAlpha: 0.17,
      outerAlpha: 0.06,
      drawAlpha: 0.78,
    },
    mountains: [
      {
        top: withAlpha('#A5B4FC', 0.82),
        bottom: withAlpha('#E0E7FF', 0.42),
        ridge: 'rgba(255, 255, 255, 0.52)',
        snow: 'rgba(255, 255, 255, 0.86)',
        snowDepth: 0.17,
      },
      {
        top: withAlpha('#818CF8', 0.86),
        bottom: withAlpha('#C7D2FE', 0.44),
        ridge: 'rgba(255, 255, 255, 0.4)',
        snow: 'rgba(255, 255, 255, 0.72)',
        snowDepth: 0.15,
      },
      {
        top: withAlpha('#6366F1', 0.54),
        bottom: withAlpha('#A5B4FC', 0.26),
        ridge: 'rgba(255, 255, 255, 0.28)',
        snow: null,
        snowDepth: 0.12,
      },
    ] as const,
    ground: SPRING_GROUND,
    ambient: 'petal',
  },
  {
    // Stage 2 — Golden Summer (Full Momentum)
    skyTop: '#FEF9C3',
    skyMid: '#EEF8FF',
    skyBottom: '#DBEAFE',
    horizonWash: '#FDE047',
    horizonAlpha: 0.28,
    haloInner: '#FEF08A',
    haloInnerAlpha: 0.68,
    haloMid: '#F59E0B',
    haloMidAlpha: 0.28,
    sunStops: ['#FFFBEB', '#FEF08A', '#FDE047', '#F59E0B'],
    sunRimAlpha: 0.72,
    cloudShade: '#FDE68A',
    haze: '#FEF9C3',
    hazeAlphaMid: 0.26,
    hazeAlphaBottom: 0.52,
    rays: {
      inner: '#FEF08A',
      mid: '#FDE047',
      outer: '#F59E0B',
      innerAlpha: 0.46,
      midAlpha: 0.3,
      outerAlpha: 0.14,
      drawAlpha: 1,
    },
    mountains: [
      {
        top: withAlpha('#B4A492', 0.88),
        bottom: withAlpha('#FEF3C7', 0.5),
        ridge: 'rgba(255, 236, 179, 0.42)',
        snow: 'rgba(255, 251, 235, 0.52)',
        snowDepth: 0.13,
      },
      {
        top: withAlpha('#94806C', 0.9),
        bottom: withAlpha('#F5DEB3', 0.5),
        ridge: 'rgba(255, 236, 179, 0.34)',
        snow: 'rgba(255, 248, 225, 0.42)',
        snowDepth: 0.12,
      },
      {
        top: withAlpha('#685C52', 0.62),
        bottom: withAlpha('#CAB08E', 0.24),
        ridge: 'rgba(253, 230, 138, 0.28)',
        snow: null,
        snowDepth: 0.1,
      },
    ] as const,
    ground: SUMMER_GROUND,
    ambient: 'pollen',
  },
  {
    // Stage 3 — Amber Autumn (Resilience Through Change)
    skyTop: '#FFEDD5',
    skyMid: '#F3E8FF',
    skyBottom: '#E0E7FF',
    horizonWash: '#FDBA74',
    horizonAlpha: 0.3,
    haloInner: '#FDBA74',
    haloInnerAlpha: 0.58,
    haloMid: '#EA580C',
    haloMidAlpha: 0.22,
    sunStops: ['#FFF7ED', '#FED7AA', '#FDBA74', '#EA580C'],
    sunRimAlpha: 0.66,
    cloudShade: '#FED7AA',
    haze: '#FFEDD5',
    hazeAlphaMid: 0.3,
    hazeAlphaBottom: 0.58,
    rays: {
      inner: '#FFEDD5',
      mid: '#FDBA74',
      outer: '#F59E0B',
      innerAlpha: 0.4,
      midAlpha: 0.24,
      outerAlpha: 0.1,
      drawAlpha: 0.88,
    },
    mountains: [
      {
        top: withAlpha('#818CF8', 0.78),
        bottom: withAlpha('#FFEDD5', 0.48),
        ridge: 'rgba(255, 247, 237, 0.44)',
        snow: null,
        snowDepth: 0.13,
      },
      {
        top: withAlpha('#9A4A2E', 0.88),
        bottom: withAlpha('#FDBA74', 0.44),
        ridge: 'rgba(255, 237, 213, 0.34)',
        snow: null,
        snowDepth: 0.12,
      },
      {
        top: withAlpha('#4C1D95', 0.56),
        bottom: withAlpha('#9A3412', 0.3),
        ridge: 'rgba(255, 237, 213, 0.22)',
        snow: null,
        snowDepth: 0.1,
      },
    ] as const,
    ground: AUTUMN_GROUND,
    ambient: 'leaf',
  },
  {
    // Stage 4 — Winter Summit (Endurance to the Top)
    skyTop: '#E0F2FE',
    skyMid: '#DBEAFE',
    skyBottom: '#C7D2FE',
    horizonWash: '#E0F2FE',
    horizonAlpha: 0.34,
    haloInner: '#FFFFFF',
    haloInnerAlpha: 0.56,
    haloMid: '#93C5FD',
    haloMidAlpha: 0.2,
    sunStops: ['#FFFFFF', '#E0F2FE', '#BAE6FD', '#93C5FD'],
    sunRimAlpha: 0.62,
    cloudShade: '#CBD5E1',
    haze: '#E0F2FE',
    hazeAlphaMid: 0.32,
    hazeAlphaBottom: 0.64,
    rays: {
      inner: '#FFFFFF',
      mid: '#E0F2FE',
      outer: '#BFDBFE',
      innerAlpha: 0.25,
      midAlpha: 0.16,
      outerAlpha: 0.07,
      drawAlpha: 0.68,
    },
    mountains: [
      {
        top: withAlpha('#CBD5E1', 0.92),
        bottom: withAlpha('#E0F2FE', 0.58),
        ridge: 'rgba(255, 255, 255, 0.66)',
        snow: 'rgba(248, 250, 252, 0.95)',
        snowDepth: 0.23,
      },
      {
        top: withAlpha('#94A3B8', 0.94),
        bottom: withAlpha('#C7D2FE', 0.54),
        ridge: 'rgba(255, 255, 255, 0.56)',
        snow: 'rgba(248, 250, 252, 0.92)',
        snowDepth: 0.21,
      },
      {
        top: withAlpha('#64748B', 0.72),
        bottom: withAlpha('#94A3B8', 0.38),
        ridge: 'rgba(224, 242, 254, 0.4)',
        snow: 'rgba(226, 232, 240, 0.84)',
        snowDepth: 0.18,
      },
    ] as const,
    ground: WINTER_GROUND,
    ambient: 'snow',
  },
] as const;

function mixTuple3<T extends readonly [string, string, string]>(
  a: T,
  b: T,
  t: number,
): [string, string, string] {
  return [lerpHex(a[0], b[0], t), lerpHex(a[1], b[1], t), lerpHex(a[2], b[2], t)];
}

function mixTuple4<T extends readonly [string, string, string, string]>(
  a: T,
  b: T,
  t: number,
): [string, string, string, string] {
  return [
    lerpHex(a[0], b[0], t),
    lerpHex(a[1], b[1], t),
    lerpHex(a[2], b[2], t),
    lerpHex(a[3], b[3], t),
  ];
}

/** Blends the interactive foreground ground colours across a seasonal cross-fade. */
function blendGroundPalette(a: GroundPalette, b: GroundPalette, t: number): GroundPalette {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const preferB = t >= 0.5;
  return {
    soil: mixTuple4(a.soil, b.soil, t),
    strata: preferB ? b.strata : a.strata,
    pebbleLight: preferB ? b.pebbleLight : a.pebbleLight,
    pebbleDark: preferB ? b.pebbleDark : a.pebbleDark,
    pebbleHighlight: preferB ? b.pebbleHighlight : a.pebbleHighlight,
    lipShadow: preferB ? b.lipShadow : a.lipShadow,
    grassBed: mixTuple3(a.grassBed, b.grassBed, t) as [string, string, string],
    grassBack: mixTuple4(a.grassBack, b.grassBack, t) as [string, string, string, string],
    grassFront: mixTuple4(a.grassFront, b.grassFront, t) as [string, string, string, string],
    flowerPetal: lerpHex(a.flowerPetal, b.flowerPetal, t),
    flowerPetalAlt: lerpHex(a.flowerPetalAlt, b.flowerPetalAlt, t),
    flowerCenter: lerpHex(a.flowerCenter, b.flowerCenter, t),
    flowerCenterAlt: lerpHex(a.flowerCenterAlt, b.flowerCenterAlt, t),
    flowerStem: lerpHex(a.flowerStem, b.flowerStem, t),
    hasFlowers: preferB ? b.hasFlowers : a.hasFlowers,
  };
}

function get2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available.');
  return ctx;
}

function createLayer(
  width: number,
  height: number,
  dpr: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = Math.max(1, Math.round(width * dpr));
  layer.height = Math.max(1, Math.round(height * dpr));
  const ctx = get2d(layer);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  paint(ctx);
  return layer;
}

/* ------------------------------------------------------------------ */
/* Layer 1 — Sky, sun, clouds and distant parallax mountains          */
/* ------------------------------------------------------------------ */

function paintSky(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  pal: SeasonPalette,
  includeSun = true,
): void {
  const { width: W, height: H, groundTop, sunX, sunY, sunRadius } = m;

  const sky = ctx.createLinearGradient(0, 0, 0, groundTop);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(0.55, pal.skyMid);
  sky.addColorStop(1, pal.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, groundTop + 2);

  // Seasonal horizon wash.
  const horizonTop = groundTop - H * 0.32;
  const horizon = ctx.createLinearGradient(0, horizonTop, 0, groundTop);
  horizon.addColorStop(0, withAlpha(pal.horizonWash, 0));
  horizon.addColorStop(1, withAlpha(pal.horizonWash, pal.horizonAlpha));
  ctx.fillStyle = horizon;
  ctx.fillRect(0, horizonTop, W, groundTop - horizonTop + 2);

  if (!includeSun) return;

  // Sun halo.
  const haloR = clamp(Math.max(W, H) * 0.42, 300, 660);
  const halo = ctx.createRadialGradient(sunX, sunY, sunRadius * 0.4, sunX, sunY, haloR);
  halo.addColorStop(0, withAlpha(pal.haloInner, pal.haloInnerAlpha));
  halo.addColorStop(0.32, withAlpha(pal.haloMid, pal.haloMidAlpha));
  halo.addColorStop(1, withAlpha(pal.haloMid, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - haloR, sunY - haloR, haloR * 2, haloR * 2);

  // Sun disc.
  const disc = ctx.createRadialGradient(
    sunX - sunRadius * 0.32,
    sunY - sunRadius * 0.36,
    sunRadius * 0.08,
    sunX,
    sunY,
    sunRadius,
  );
  disc.addColorStop(0, pal.sunStops[0]);
  disc.addColorStop(0.42, pal.sunStops[1]);
  disc.addColorStop(0.78, pal.sunStops[2]);
  disc.addColorStop(1, pal.sunStops[3]);
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunRadius, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha('#FFFBEB', pal.sunRimAlpha);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunRadius + 5, 0, TAU);
  ctx.stroke();
}

interface CloudSpec {
  nx: number;
  ny: number;
  scale: number;
  speed: number;
  opacity: number;
}

const CLOUDS: readonly CloudSpec[] = [
  { nx: 0.07, ny: 0.17, scale: 1.0, speed: 4.6, opacity: 0.92 },
  { nx: 0.37, ny: 0.095, scale: 0.68, speed: 3.2, opacity: 0.8 },
  { nx: 0.6, ny: 0.27, scale: 0.84, speed: 4.0, opacity: 0.78 },
  { nx: 0.83, ny: 0.37, scale: 0.56, speed: 2.4, opacity: 0.66 },
  { nx: 0.2, ny: 0.35, scale: 0.5, speed: 2.0, opacity: 0.58 },
];

function drawCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  opacity: number,
  shade: string,
): void {
  // Soft seasonal-tinted underbelly.
  ctx.save();
  ctx.translate(x, y + size * 0.22);
  ctx.scale(1, 0.3);
  const under = ctx.createRadialGradient(0, 0, size * 0.2, 0, 0, size * 1.9);
  under.addColorStop(0, withAlpha(shade, 0.28 * opacity));
  under.addColorStop(1, withAlpha(shade, 0));
  ctx.fillStyle = under;
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.9, 0, TAU);
  ctx.fill();
  ctx.restore();

  const puffs: ReadonlyArray<readonly [number, number, number]> = [
    [-1.05, 0.14, 0.44],
    [-0.52, -0.08, 0.66],
    [0.06, -0.3, 0.86],
    [0.66, -0.08, 0.62],
    [1.12, 0.16, 0.42],
    [0.08, 0.22, 0.74],
  ];
  for (const [px, py, pr] of puffs) {
    const cx = x + px * size;
    const cy = y + py * size;
    const r = pr * size;
    const g = ctx.createRadialGradient(cx, cy - r * 0.18, r * 0.12, cx, cy, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${opacity})`);
    g.addColorStop(0.62, `rgba(255, 255, 255, ${opacity * 0.8})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
  }
}

function paintClouds(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  time: number,
  cameraX: number,
  ambientDrift: boolean,
  shade: string,
  extendLeft = false,
): void {
  const baseSize = clamp(Math.min(m.width, m.height) * 0.075, 34, 86);
  for (const spec of CLOUDS) {
    const size = baseSize * spec.scale;
    const cloudW = size * 2.7;
    const travel = m.width + cloudW * 2;
    const drift = ambientDrift ? time * spec.speed : 0;
    // Clouds trail the camera very slowly, on top of their gentle ambient drift.
    const x = mod(spec.nx * m.width + drift - cameraX * CLOUD_PARALLAX, travel) - cloudW;
    const y = spec.ny * m.height;
    drawCloud(ctx, x, y, size, spec.opacity, shade);
    // Finale camera pans the runner center-right, exposing a strip of sky to
    // the left of scene x=0: repeat the cloud field there so it stays alive.
    if (extendLeft) drawCloud(ctx, x - m.width, y, size, spec.opacity, shade);
  }
}

type ProfilePoint = readonly [number, number];

interface MountainLayer {
  points: readonly ProfilePoint[];
  bandScale: number;
}

// Profiles span exactly one tile width: the first and last points share the
// same height so neighbouring tiles meet without a seam while scrolling.
// Colours, snow caps and ridge highlights come from each season's palette.
const MOUNTAIN_LAYERS: readonly MountainLayer[] = [
  {
    bandScale: 1,
    points: [
      [0, 0.16], [0.03, 0.33], [0.075, 0.57], [0.115, 0.42], [0.165, 0.75], [0.21, 0.5],
      [0.255, 0.61], [0.305, 0.45], [0.35, 0.59], [0.405, 0.88], [0.45, 0.65], [0.49, 0.54],
      [0.55, 0.72], [0.6, 0.46], [0.655, 0.65], [0.71, 0.41], [0.765, 0.56], [0.82, 0.36],
      [0.875, 0.54], [0.93, 0.34], [0.97, 0.25], [1, 0.16],
    ],
  },
  {
    bandScale: 0.82,
    points: [
      [0, 0.14], [0.02, 0.3], [0.085, 0.62], [0.135, 0.43], [0.2, 0.79], [0.255, 0.52],
      [0.315, 0.37], [0.38, 0.62], [0.445, 0.87], [0.5, 0.56], [0.56, 0.43], [0.625, 0.68],
      [0.685, 0.45], [0.75, 0.57], [0.815, 0.36], [0.875, 0.6], [0.94, 0.4], [0.975, 0.24], [1, 0.14],
    ],
  },
  {
    bandScale: 0.6,
    points: [
      [0, 0.22], [0.04, 0.44], [0.115, 0.62], [0.19, 0.42], [0.27, 0.54], [0.35, 0.34],
      [0.43, 0.58], [0.515, 0.38], [0.6, 0.52], [0.685, 0.33], [0.775, 0.5], [0.86, 0.31],
      [0.93, 0.4], [0.97, 0.3], [1, 0.22],
    ],
  },
];

function drawSnowCap(
  ctx: CanvasRenderingContext2D,
  prev: ProfilePoint,
  peak: ProfilePoint,
  next: ProfilePoint,
  W: number,
  baseY: number,
  band: number,
  depth: number,
  color: string,
): void {
  const snowH = peak[1] - depth;
  if (snowH <= prev[1] || snowH <= next[1]) return;
  const tl = (snowH - prev[1]) / (peak[1] - prev[1]);
  const tr = (snowH - next[1]) / (peak[1] - next[1]);
  const xL = prev[0] + (peak[0] - prev[0]) * clamp(tl, 0, 1);
  const xR = peak[0] + (next[0] - peak[0]) * clamp(tr, 0, 1);
  const toX = (nx: number) => nx * W;
  const toY = (nh: number) => baseY - nh * band;

  ctx.beginPath();
  ctx.moveTo(toX(xL), toY(snowH));
  ctx.lineTo(toX(peak[0]), toY(peak[1]));
  ctx.lineTo(toX(xR), toY(snowH));
  const steps: ReadonlyArray<readonly [number, number]> = [
    [0.78, -0.028],
    [0.56, 0.022],
    [0.36, -0.032],
    [0.17, 0.018],
  ];
  for (const [t, delta] of steps) {
    const nx = xR + (xL - xR) * t;
    ctx.lineTo(toX(nx), toY(snowH + delta));
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Paints one seamless mountain-range tile (transparent sky) for the given layer. */
function paintMountainTile(
  ctx: CanvasRenderingContext2D,
  layer: MountainLayer,
  m: SceneMetrics,
  paint: MountainPaint,
): void {
  const { width: W, groundTop, mountainBand: farBand } = m;
  const baseY = groundTop + 6;
  const band = farBand * layer.bandScale;
  const pts = layer.points;

  ctx.save();

  const fill = ctx.createLinearGradient(0, baseY - band, 0, baseY);
  fill.addColorStop(0, paint.top);
  fill.addColorStop(1, paint.bottom);
  ctx.beginPath();
  ctx.moveTo(0, baseY);
  for (const [nx, nh] of pts) ctx.lineTo(nx * W, baseY - nh * band);
  ctx.lineTo(W, baseY);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();

  if (paint.snow) {
    const snowMinHeight = layer.bandScale > 0.7 ? 0.63 : 0.64;
    for (let i = 1; i < pts.length - 1; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const next = pts[i + 1];
      if (cur[1] > prev[1] && cur[1] >= next[1] && cur[1] >= snowMinHeight) {
        drawSnowCap(ctx, prev, cur, next, W, baseY, band, paint.snowDepth, paint.snow);
      }
    }
  }

  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0] * W;
    const y = baseY - pts[i][1] * band;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = paint.ridge;
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/** Soft hazy band where the mountain bases meet the horizon. */
function paintHazeStrip(ctx: CanvasRenderingContext2D, m: SceneMetrics, pal: SeasonPalette): void {
  const { width: W, groundTop } = m;
  const hazeTop = groundTop - m.mountainBand * 0.56;
  const haze = ctx.createLinearGradient(0, hazeTop, 0, groundTop);
  haze.addColorStop(0, withAlpha(pal.haze, 0));
  haze.addColorStop(0.65, withAlpha(pal.haze, pal.hazeAlphaMid));
  haze.addColorStop(1, withAlpha(pal.haze, pal.hazeAlphaBottom));
  ctx.fillStyle = haze;
  ctx.fillRect(0, hazeTop, W, groundTop - hazeTop + 2);
}

/**
 * Bakes soft diagonal sunbeams radiating from the top-right sun across the
 * 2D mountain peaks. Painted once into a DPR-scaled transparent layer so the
 * per-frame cost is one composited drawImage with a gentle alpha breathe.
 */
function paintGodRays(ctx: CanvasRenderingContext2D, m: SceneMetrics, pal: SeasonPalette): void {
  const { width: W, groundTop, sunX, sunY, sunRadius } = m;
  const reach = Math.hypot(W, m.height) * 1.08;
  const ray = ctx.createRadialGradient(sunX, sunY, sunRadius * 0.55, sunX, sunY, reach);
  ray.addColorStop(0, withAlpha(pal.rays.inner, pal.rays.innerAlpha));
  ray.addColorStop(0.28, withAlpha(pal.rays.mid, pal.rays.midAlpha));
  ray.addColorStop(0.62, withAlpha(pal.rays.outer, pal.rays.outerAlpha));
  ray.addColorStop(1, withAlpha(pal.rays.outer, 0));

  // Angles point left-and-down from the sun so beams sweep across the peaks.
  const beams = [
    { angle: 2.3, spread: 0.052, alpha: 0.72 },
    { angle: 2.48, spread: 0.04, alpha: 0.9 },
    { angle: 2.66, spread: 0.058, alpha: 0.68 },
    { angle: 2.83, spread: 0.036, alpha: 0.85 },
    { angle: 3.0, spread: 0.046, alpha: 0.6 },
  ] as const;

  const originX = sunX - sunRadius * 0.25;
  const originY = sunY + sunRadius * 0.35;
  const cos = Math.cos;
  const sin = Math.sin;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, groundTop + 2);
  ctx.clip();
  for (const beam of beams) {
    const a0 = beam.angle - beam.spread;
    const a1 = beam.angle + beam.spread;
    ctx.globalAlpha = beam.alpha * pal.rays.drawAlpha;
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(originX + cos(a0) * reach, originY + sin(a0) * reach);
    ctx.lineTo(originX + cos(a1) * reach, originY + sin(a1) * reach);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Seasonal ambient particles (petals, pollen, leaves, snowflakes)     */
/* ------------------------------------------------------------------ */

interface AmbientSpec {
  nx: number;
  ny: number;
  size: number;
  drift: number;
  sway: number;
  phase: number;
  alpha: number;
  rise: number;
  fall: number;
  spin: number;
  variant: number;
}

const SEASON_IDS: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

function buildAmbient(
  seed: number,
  count: number,
  kind: AmbientKind,
  foreground: boolean,
): AmbientSpec[] {
  const rng = mulberry32(seed);
  const specs: AmbientSpec[] = [];
  const minSize = kind === 'petal' ? 7 : kind === 'pollen' ? 5 : kind === 'leaf' ? 9 : 3.6;
  const sizeSpread = kind === 'petal' ? 5 : kind === 'pollen' ? 6 : kind === 'leaf' ? 7 : 4.4;
  for (let i = 0; i < count; i += 1) {
    specs.push({
      nx: rng(),
      ny: rng(),
      size: (foreground ? 1.5 : 1) * (minSize + rng() * sizeSpread),
      drift: (kind === 'leaf' ? 24 : 10) + rng() * 22,
      sway: (kind === 'leaf' ? 26 : kind === 'snow' ? 12 : 16) + rng() * 20,
      phase: rng() * TAU,
      alpha: foreground ? 0.6 + rng() * 0.32 : 0.34 + rng() * 0.3,
      rise: 7 + rng() * 11,
      fall: kind === 'snow' ? 26 + rng() * 36 : kind === 'leaf' ? 32 + rng() * 44 : kind === 'petal' ? 13 + rng() * 18 : 0,
      spin: kind === 'pollen' ? 0 : (rng() - 0.5) * 2.8,
      variant: rng() < 0.5 ? 0 : 1,
    });
  }
  return specs;
}

const AMBIENT_SPECS: Record<SeasonId, { back: readonly AmbientSpec[]; fore: readonly AmbientSpec[] }> = {
  spring: {
    back: buildAmbient(0x51f1a1, 26, 'petal', false),
    fore: buildAmbient(0x51f1f2, 10, 'petal', true),
  },
  summer: {
    back: buildAmbient(0x51f2a1, 24, 'pollen', false),
    fore: buildAmbient(0x51f2f2, 9, 'pollen', true),
  },
  autumn: {
    back: buildAmbient(0x51f3a1, 24, 'leaf', false),
    fore: buildAmbient(0x51f3f2, 10, 'leaf', true),
  },
  winter: {
    back: buildAmbient(0x51f4a1, 28, 'snow', false),
    fore: buildAmbient(0x51f4f2, 12, 'snow', true),
  },
};

function bakeAmbientSprite(
  paint: (ctx: CanvasRenderingContext2D, size: number) => void,
): HTMLCanvasElement {
  const size = 32;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const ctx = get2d(sprite);
  paint(ctx, size);
  return sprite;
}

const ambientSpriteCache: Array<readonly HTMLCanvasElement[] | null> = [null, null, null, null];

function getAmbientSprites(seasonIndex: number): readonly HTMLCanvasElement[] {
  const cached = ambientSpriteCache[seasonIndex];
  if (cached) return cached;
  const seasonId = SEASON_IDS[seasonIndex] ?? 'spring';
  let sprites: HTMLCanvasElement[];
  if (seasonId === 'spring') {
    sprites = [
      bakeAmbientSprite((ctx, s) => {
        ctx.translate(s / 2, s / 2);
        ctx.rotate(-0.5);
        const g = ctx.createLinearGradient(-9, -6, 9, 7);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.5, '#FBCFE8');
        g.addColorStop(1, '#F472B6');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.bezierCurveTo(-5, -8, 6, -7.5, 10, -1);
        ctx.bezierCurveTo(6, 7.5, -4, 7.5, -10, 0);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.beginPath();
        ctx.ellipse(-2.5, -2.4, 3.6, 1.3, -0.42, 0, TAU);
        ctx.fill();
      }),
      bakeAmbientSprite((ctx, s) => {
        ctx.translate(s / 2, s / 2);
        ctx.rotate(0.4);
        const g = ctx.createLinearGradient(-9, -6, 9, 7);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.6, '#FDE68A');
        g.addColorStop(1, '#FDBA74');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.bezierCurveTo(-5, -7.5, 6, -7, 10, 0);
        ctx.bezierCurveTo(6, 7, -4, 7.5, -10, 0);
        ctx.fill();
      }),
    ];
  } else if (seasonId === 'summer') {
    sprites = [
      bakeAmbientSprite((ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255, 251, 235, 0.98)');
        g.addColorStop(0.28, 'rgba(253, 230, 138, 0.86)');
        g.addColorStop(0.65, 'rgba(251, 191, 36, 0.3)');
        g.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }),
      bakeAmbientSprite((ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        g.addColorStop(0.24, 'rgba(254, 240, 138, 0.85)');
        g.addColorStop(0.62, 'rgba(250, 204, 21, 0.26)');
        g.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }),
    ];
  } else if (seasonId === 'autumn') {
    const leaf = (light: string, mid: string, dark: string) =>
      bakeAmbientSprite((ctx, s) => {
        ctx.translate(s / 2, s / 2);
        ctx.rotate(-0.35);
        const g = ctx.createLinearGradient(-11, -8, 11, 8);
        g.addColorStop(0, light);
        g.addColorStop(0.55, mid);
        g.addColorStop(1, dark);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.bezierCurveTo(-6, -10, 6, -9.5, 12, 0);
        ctx.bezierCurveTo(6, 10, -6, 9.5, -12, 0);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 247, 237, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(120, 53, 15, 0.28)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-5, 0);
        ctx.lineTo(-2, -4.2);
        ctx.moveTo(1, 0);
        ctx.lineTo(4, 4);
        ctx.stroke();
      });
    sprites = [leaf('#FDE68A', '#F59E0B', '#C2410C'), leaf('#FDBA74', '#EA580C', '#9A3412')];
  } else {
    sprites = [
      bakeAmbientSprite((ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255, 255, 255, 1)');
        g.addColorStop(0.38, 'rgba(248, 250, 252, 0.85)');
        g.addColorStop(0.72, 'rgba(224, 242, 254, 0.3)');
        g.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }),
      bakeAmbientSprite((ctx, s) => {
        const c = s / 2;
        const g = ctx.createRadialGradient(c, c, 0, c, c, c);
        g.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
        g.addColorStop(0.55, 'rgba(224, 242, 254, 0.22)');
        g.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.lineWidth = 1.7;
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i += 1) {
          const a = (i / 3) * Math.PI + Math.PI / 6;
          ctx.beginPath();
          ctx.moveTo(c - Math.cos(a) * 9.5, c - Math.sin(a) * 9.5);
          ctx.lineTo(c + Math.cos(a) * 9.5, c + Math.sin(a) * 9.5);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
        ctx.beginPath();
        ctx.arc(c, c, 2.2, 0, TAU);
        ctx.fill();
      }),
    ];
  }
  ambientSpriteCache[seasonIndex] = sprites;
  return sprites;
}

/**
 * Draws one season's ambient particle layer. `weight` lets the renderer
 * cross-fade neighbouring seasons' particle fields across a transition zone.
 */
function drawAmbientSeason(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  timeSeconds: number,
  reducedMotion: boolean,
  foreground: boolean,
  seasonIndex: number,
  weight: number,
): void {
  if (weight <= 0.001) return;
  const seasonId = SEASON_IDS[seasonIndex] ?? 'spring';
  const sprites = getAmbientSprites(seasonIndex);
  const specs = AMBIENT_SPECS[seasonId][foreground ? 'fore' : 'back'];
  const kind = SEASON_PALETTES[seasonIndex]?.ambient ?? 'petal';
  const span = m.width + 64;
  const airTop = 8;
  const airBottom = Math.max(airTop + 40, m.groundTop - 6);
  const airH = airBottom - airTop;
  const t = timeSeconds * (reducedMotion ? 0.3 : 1);

  ctx.save();
  ctx.globalAlpha = 1;
  for (const spec of specs) {
    let x: number;
    let y: number;
    let rot: number;
    if (kind === 'pollen') {
      x = mod(spec.nx * span - t * spec.drift * 0.75 + Math.sin(t * 0.55 + spec.phase) * spec.sway, span) - 32;
      y = lerp(airTop, airBottom, spec.ny) + Math.sin(t * 0.42 + spec.phase * 1.7) * spec.rise;
      rot = 0;
    } else {
      x = mod(spec.nx * span - t * spec.drift + Math.sin(t * (kind === 'leaf' ? 1.25 : 0.6) + spec.phase) * spec.sway, span) - 32;
      y = airTop + mod(spec.ny * airH + t * spec.fall, airH);
      rot =
        kind === 'leaf'
          ? spec.phase + t * spec.spin + Math.sin(t * 1.6 + spec.phase) * 0.6
          : spec.phase + t * spec.spin * (kind === 'snow' ? 0.35 : 0.7);
    }
    const twinkle =
      kind === 'pollen' || kind === 'snow'
        ? 0.62 + 0.38 * Math.sin(t * 1.1 + spec.phase * 2.3)
        : 0.86 + 0.14 * Math.sin(t * 0.9 + spec.phase);
    const sprite = sprites[spec.variant % sprites.length];
    const size = spec.size;
    ctx.globalAlpha = clamp(spec.alpha * twinkle * weight, 0, 1);
    if (rot !== 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
      ctx.restore();
    } else {
      ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
    }
  }
  ctx.restore();
}

/** Draws the blended seasonal particle field (from-season plus cross-fading to-season). */
function drawAmbientMotes(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  timeSeconds: number,
  reducedMotion: boolean,
  foreground: boolean,
  blend: SeasonBlend,
): void {
  if (blend.t <= 0) {
    drawAmbientSeason(ctx, m, timeSeconds, reducedMotion, foreground, blend.fromIndex, 1);
    return;
  }
  drawAmbientSeason(ctx, m, timeSeconds, reducedMotion, foreground, blend.fromIndex, 1 - blend.t);
  drawAmbientSeason(ctx, m, timeSeconds, reducedMotion, foreground, blend.toIndex, blend.t);
}

/* ------------------------------------------------------------------ */
/* Layer 2 — Foreground grass ground                                   */
/* ------------------------------------------------------------------ */

function drawGrassBlade(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  lean: number,
  width: number,
  color: string,
): void {
  const tipX = x + lean;
  const tipY = baseY - height;
  const ctrlX = x + lean * 0.32;
  const ctrlY = baseY - height * 0.62;
  ctx.beginPath();
  ctx.moveTo(x - width / 2, baseY);
  ctx.quadraticCurveTo(ctrlX - width * 0.25, ctrlY, tipX, tipY);
  ctx.quadraticCurveTo(ctrlX + width * 0.6, ctrlY, x + width / 2, baseY);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawWildflower(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  stemHeight: number,
  petal: string,
  center: string,
  stem: string,
): void {
  ctx.strokeStyle = stem;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.quadraticCurveTo(x + 2, baseY - stemHeight * 0.55, x + 1, baseY - stemHeight);
  ctx.stroke();
  const cx = x + 1;
  const cy = baseY - stemHeight;
  ctx.fillStyle = petal;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 2.6, cy + Math.sin(a) * 2.6, 2, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = center;
  ctx.beginPath();
  ctx.arc(cx, cy, 1.7, 0, TAU);
  ctx.fill();
}

/**
 * Tileable wavy strata band. Integer harmonics across one tile width keep both
 * tile edges at the same height so the ground scrolls without a seam.
 */
function drawWavyBand(
  ctx: CanvasRenderingContext2D,
  W: number,
  centerY: number,
  thickness: number,
  amplitude: number,
  phase: number,
  color: string,
): void {
  const steps = Math.max(64, Math.round(W / 16));
  const wave = (x: number) =>
    centerY +
    Math.sin((TAU * 3 * x) / W + phase) * amplitude +
    Math.sin((TAU * 7 * x) / W + phase * 2.3) * amplitude * 0.4;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const x = (i / steps) * W;
    const y = wave(x) - thickness / 2;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i -= 1) {
    const x = (i / steps) * W;
    ctx.lineTo(x, wave(x) + thickness / 2);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Draws an element at its wrapped position too when it sits near a tile edge. */
function drawWrapped(
  x: number,
  W: number,
  margin: number,
  draw: (wrappedX: number) => void,
): void {
  draw(x);
  if (x < margin) draw(x + W);
  else if (x > W - margin) draw(x - W);
}

/**
 * Paints one seamless ground tile. Local y = GROUND_PAD is the grass line; the
 * tile is GROUND_PAD + groundHeight tall and is drawn twice side by side while
 * scrolling so parallax = 1.0 (full run speed).
 */
function paintGroundTile(ctx: CanvasRenderingContext2D, m: SceneMetrics, ground: GroundPalette): void {
  const { width: W, groundHeight } = m;
  const gt = GROUND_PAD;
  const bottom = gt + groundHeight;

  // Season-tinted earthy soil base.
  const soil = ctx.createLinearGradient(0, gt, 0, bottom);
  soil.addColorStop(0, ground.soil[0]);
  soil.addColorStop(0.22, ground.soil[1]);
  soil.addColorStop(0.58, ground.soil[2]);
  soil.addColorStop(1, ground.soil[3]);
  ctx.fillStyle = soil;
  ctx.fillRect(0, gt, W, groundHeight);

  // Wavy strata layers.
  drawWavyBand(ctx, W, gt + groundHeight * 0.34, groundHeight * 0.09, Math.min(9, groundHeight * 0.05), 0.6, ground.strata[0]);
  drawWavyBand(ctx, W, gt + groundHeight * 0.53, groundHeight * 0.055, Math.min(7, groundHeight * 0.04), 2.1, ground.strata[1]);
  drawWavyBand(ctx, W, gt + groundHeight * 0.7, groundHeight * 0.08, Math.min(10, groundHeight * 0.055), 4.0, ground.strata[2]);
  drawWavyBand(ctx, W, gt + groundHeight * 0.86, groundHeight * 0.05, Math.min(6, groundHeight * 0.035), 5.2, ground.strata[3]);

  // Embedded pebbles and clods (wrapped across the tile seam).
  const rng = mulberry32(20261222);
  const pebbleCount = Math.round(clamp((W * groundHeight) / 8500, 14, 46));
  for (let i = 0; i < pebbleCount; i += 1) {
    const baseX = rng() * W;
    const py = gt + 26 + rng() * Math.max(10, groundHeight - 38);
    const rx = 1.6 + rng() * 4.2;
    const ry = rx * (0.55 + rng() * 0.25);
    const light = rng() > 0.42;
    const rotation = rng() * Math.PI;
    drawWrapped(baseX, W, 10, (px) => {
      ctx.fillStyle = light ? ground.pebbleLight : ground.pebbleDark;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rotation, 0, TAU);
      ctx.fill();
      if (light) {
        ctx.fillStyle = ground.pebbleHighlight;
        ctx.beginPath();
        ctx.ellipse(px - rx * 0.25, py - ry * 0.3, rx * 0.45, ry * 0.3, 0, 0, TAU);
        ctx.fill();
      }
    });
  }

  // Bottom soil darkening.
  const deep = ctx.createLinearGradient(0, bottom - groundHeight * 0.32, 0, bottom);
  deep.addColorStop(0, 'rgba(20, 11, 6, 0)');
  deep.addColorStop(1, 'rgba(20, 11, 6, 0.32)');
  ctx.fillStyle = deep;
  ctx.fillRect(0, bottom - groundHeight * 0.32, W, groundHeight * 0.32);

  // Lush seasonal grass bed with a scalloped lower edge (periodic across the tile).
  const grassDepth = clamp(groundHeight * 0.115, 16, 24);
  const grassBed = ctx.createLinearGradient(0, gt - 2, 0, gt + grassDepth + 6);
  grassBed.addColorStop(0, ground.grassBed[0]);
  grassBed.addColorStop(0.35, ground.grassBed[1]);
  grassBed.addColorStop(1, ground.grassBed[2]);
  const bedSteps = Math.max(48, Math.round(W / 12));
  ctx.beginPath();
  ctx.moveTo(0, gt - 1);
  ctx.lineTo(W, gt - 1);
  for (let i = bedSteps; i >= 0; i -= 1) {
    const x = (i / bedSteps) * W;
    const y =
      gt + grassDepth + Math.sin((TAU * 11 * x) / W) * 2.4 + Math.sin((TAU * 4 * x) / W + 1.7) * 3;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = grassBed;
  ctx.fill();

  // Soft shadow cast by the grass lip onto the soil.
  const lipShadow = ctx.createLinearGradient(0, gt + grassDepth - 3, 0, gt + grassDepth + 18);
  lipShadow.addColorStop(0, 'rgba(31, 18, 9, 0.36)');
  lipShadow.addColorStop(1, 'rgba(31, 18, 9, 0)');
  ctx.fillStyle = lipShadow;
  ctx.fillRect(0, gt + grassDepth - 3, W, 22);

  // Grass blades — back pass (wrapped so leaning tips cross the tile edge cleanly).
  const rngBlades = mulberry32(77031);
  const bladeMargin = 30;
  for (let x = 0; x < W; x += 6 + rngBlades() * 6) {
    const h = 11 + rngBlades() * (grassDepth * 0.62);
    const lean = (rngBlades() - 0.5) * 14 + 2.5;
    const width = 2.4 + rngBlades() * 1.6;
    const color = ground.grassBack[Math.floor(rngBlades() * ground.grassBack.length)];
    drawWrapped(x, W, bladeMargin, (px) => drawGrassBlade(ctx, px, gt + 9, h, lean, width, color));
  }
  // Sparse tall blades.
  const tallCount = Math.max(4, Math.round(W / 95));
  for (let i = 0; i < tallCount; i += 1) {
    const x = rngBlades() * W;
    const h = 20 + rngBlades() * 12;
    const lean = (rngBlades() - 0.5) * 18;
    const width = 3 + rngBlades() * 1.4;
    const color = ground.grassBack[Math.floor(rngBlades() * ground.grassBack.length)];
    drawWrapped(x, W, bladeMargin, (px) => drawGrassBlade(ctx, px, gt + 11, h, lean, width, color));
  }
  // Front pass — brighter and shorter.
  for (let x = 0; x < W; x += 5 + rngBlades() * 5) {
    const h = 7 + rngBlades() * 12;
    const lean = (rngBlades() - 0.5) * 12 + 2;
    const width = 2.1 + rngBlades() * 1.5;
    const color = ground.grassFront[Math.floor(rngBlades() * ground.grassFront.length)];
    drawWrapped(x, W, bladeMargin, (px) => drawGrassBlade(ctx, px, gt + 13, h, lean, width, color));
  }

  // Tiny seasonal wildflowers tucked into the meadow (snow season stays clean).
  if (ground.hasFlowers) {
    const flowerCount = Math.round(clamp(W / 320, 2, 6));
    for (let i = 0; i < flowerCount; i += 1) {
      const fx = (i + 0.25 + rngBlades() * 0.5) * (W / flowerCount);
      const stem = 9 + rngBlades() * 8;
      const alternate = i % 3 === 1;
      const petal = alternate ? ground.flowerPetalAlt : ground.flowerPetal;
      const center = alternate ? ground.flowerCenterAlt : ground.flowerCenter;
      drawWrapped(fx, W, 20, (px) =>
        drawWildflower(ctx, px, gt + 11, stem, petal, center, ground.flowerStem),
      );
    }
  }
}

function drawContactShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, Math.max(0.12, ry / rx));
  const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
  g.addColorStop(0, `rgba(20, 30, 16, ${alpha})`);
  g.addColorStop(0.6, `rgba(20, 30, 16, ${alpha * 0.55})`);
  g.addColorStop(1, 'rgba(20, 30, 16, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Season-tinted short grass tufts at the base of the hero and cacti. */
function drawBaseTufts(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  span: number,
  groundTop: number,
  seed: number,
  ground: GroundPalette,
): void {
  const rng = mulberry32(seed);
  const count = 5;
  for (let i = 0; i < count; i++) {
    const x = centerX - span / 2 + (i / (count - 1)) * span + (rng() - 0.5) * 5;
    const h = 7 + rng() * 9;
    const lean = (rng() - 0.5) * 10;
    drawGrassBlade(
      ctx,
      x,
      groundTop + 13,
      h,
      lean,
      2.2 + rng() * 1.2,
      ground.grassFront[Math.floor(rng() * ground.grassFront.length)],
    );
  }
}

interface InteractiveBladeSpec {
  x: number;
  height: number;
  width: number;
  depth: number;
  colorSlot: number;
  lean: number;
  phase: number;
}

const INTERACTIVE_GRASS_TILE = 1400;

const INTERACTIVE_GRASS: readonly InteractiveBladeSpec[] = (() => {
  const rng = mulberry32(20261224);
  const blades: InteractiveBladeSpec[] = [];
  const count = 46;
  for (let i = 0; i < count; i += 1) {
    const front = rng() > 0.45;
    blades.push({
      x: (i / count) * INTERACTIVE_GRASS_TILE + (rng() - 0.5) * 16,
      height: front ? 15 + rng() * 13 : 12 + rng() * 10,
      width: 2.6 + rng() * 1.5,
      depth: front ? 1 : 0,
      colorSlot: Math.floor(rng() * 4),
      lean: (rng() - 0.5) * 9 + 2,
      phase: rng() * TAU,
    });
  }
  return blades.sort((a, b) => a.depth - b.depth);
})();

/**
 * World-anchored tall grass blades along the top grass line. Each blade bends
 * away from the Markhor as he sprints or power-slides past, with a stronger
 * wake while leaning. Pure function of camera + time.
 */
function drawInteractiveGrass(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  cameraX: number,
  timeSeconds: number,
  reducedMotion: boolean,
  ground: GroundPalette,
  extendLeft = false,
): void {
  const p = state.player;
  const lean = p.grounded ? clamp(p.leanProgress, 0, 1) : 0;
  const influence = p.grounded ? 1 : 0.4;
  const radius = 62 + 46 * lean;
  const push = (17 + 19 * lean + Math.min(6, Math.abs(p.vy) * 0.004)) * influence;
  const baseY = m.groundTop + 8;
  const tile = INTERACTIVE_GRASS_TILE;
  const offset = mod(-cameraX, tile);
  const t = reducedMotion ? timeSeconds * 0.35 : timeSeconds;
  // Interactive blades never grow inside a canyon gap cut.
  const gapSpans = state.gaps
    .map((gap) => ({ left: gap.x - cameraX, right: gap.x + gap.width - cameraX }))
    .filter((span) => span.right > -40 && span.left < m.width + 40);
  ctx.save();
  for (const blade of INTERACTIVE_GRASS) {
    let sx = blade.x + offset;
    if (sx >= tile) sx -= tile;
    const palette = blade.depth ? ground.grassFront : ground.grassBack;
    const color = palette[blade.colorSlot % palette.length];
    const firstCopy = extendLeft ? -1 : 0;
    for (let copy = firstCopy; copy < 2; copy += 1) {
      const x = sx + copy * tile;
      if (x < -36 || x > m.width + 36) continue;
      if (gapSpans.some((span) => x > span.left - 2 && x < span.right + 2)) continue;
      const d = x - m.heroX;
      const dist = Math.abs(d);
      let bend = blade.lean + Math.sin(t * 1.7 + blade.phase) * 1.3;
      if (dist < radius) {
        const falloff = 1 - dist / radius;
        bend += (d >= 0 ? 1 : -1) * push * falloff * falloff;
      }
      drawGrassBlade(
        ctx,
        x,
        baseY + blade.depth * 4,
        blade.height,
        bend,
        blade.width,
        color,
      );
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Impossible gaps — cliff edges, abyss mist & Rising Ground block      */
/* ------------------------------------------------------------------ */

/** Overhanging seasonal grass lip painted on both cliff edges of an open gap. */
function drawCliffLip(
  ctx: CanvasRenderingContext2D,
  edgeX: number,
  groundTop: number,
  depth: number,
  dir: 1 | -1,
  ground: GroundPalette,
): void {
  const overhang = 11;
  const grad = ctx.createLinearGradient(0, groundTop - 2, 0, groundTop + depth + 6);
  grad.addColorStop(0, ground.grassFront[1]);
  grad.addColorStop(0.38, ground.grassBed[1]);
  grad.addColorStop(1, ground.grassBed[2]);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(edgeX - dir * 3, groundTop - 1);
  ctx.lineTo(edgeX + dir * overhang, groundTop - 1);
  ctx.quadraticCurveTo(
    edgeX + dir * (overhang + 1.5),
    groundTop + depth * 0.46,
    edgeX + dir * (overhang - 1.5),
    groundTop + depth * 0.64,
  );
  ctx.quadraticCurveTo(
    edgeX + dir * (overhang - 4),
    groundTop + depth * 0.92,
    edgeX - dir * 3,
    groundTop + depth + 1,
  );
  ctx.closePath();
  ctx.fill();

  // Dark lip shadow cast onto the earth wall below.
  const shadow = ctx.createLinearGradient(0, groundTop + depth - 2, 0, groundTop + depth + 18);
  shadow.addColorStop(0, ground.lipShadow);
  shadow.addColorStop(1, 'rgba(20, 11, 6, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(dir === 1 ? edgeX : edgeX - 7, groundTop + depth - 2, 7, 20);

  // A couple of blades curling over the cliff edge.
  const tipX = edgeX + dir * (overhang - 2);
  drawGrassBlade(ctx, tipX, groundTop + 3, 12, dir * 5, 2.2, ground.grassBack[2]);
  drawGrassBlade(ctx, tipX - dir * 5, groundTop + 5, 9, dir * 2.5, 1.9, ground.grassFront[0]);
}

/** Layered earth cliff walls hugging both sides of a gap. */
function drawCliffEdges(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  x: number,
  width: number,
  ground: GroundPalette,
): void {
  const gt = m.groundTop;
  const wallW = 18;
  const wallH = Math.min(m.groundHeight * 0.66, 124);
  const layers = [
    lerpHex(ground.soil[0], '#FFFFFF', 0.2),
    ground.soil[0],
    ground.soil[1],
    ground.soil[2],
  ] as const;
  const bandH = 21;

  for (const dir of [1, -1] as const) {
    const left = dir === 1 ? x : x + width - wallW;
    const innerX = dir === 1 ? left + wallW : left;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, gt, wallW, wallH);
    ctx.clip();
    for (let i = 0; i < Math.ceil(wallH / bandH); i += 1) {
      const by = gt + i * bandH;
      ctx.fillStyle = layers[Math.min(i, layers.length - 1)];
      ctx.fillRect(left, by, wallW, bandH + 1);
      // Sunlit strata lip + darker seam beneath it.
      ctx.fillStyle = i % 2 === 0 ? ground.pebbleHighlight : ground.strata[0];
      ctx.fillRect(left, by, wallW, 2.2);
      ctx.fillStyle = ground.lipShadow;
      ctx.fillRect(left, by + bandH - 1.6, wallW, 1.8);
    }
    // Soft inner face shadow facing the canyon.
    const face = ctx.createLinearGradient(innerX, 0, innerX - dir * wallW, 0);
    face.addColorStop(0, 'rgba(15, 8, 4, 0.4)');
    face.addColorStop(0.45, 'rgba(15, 8, 4, 0.1)');
    face.addColorStop(1, 'rgba(15, 8, 4, 0)');
    ctx.fillStyle = face;
    ctx.fillRect(left, gt, wallW, wallH);
    // Fade the bottom of the wall into the canyon depths.
    const fade = ctx.createLinearGradient(0, gt + wallH * 0.58, 0, gt + wallH);
    fade.addColorStop(0, withAlpha(ground.soil[3], 0));
    fade.addColorStop(1, withAlpha(ground.soil[3], 0.96));
    ctx.fillStyle = fade;
    ctx.fillRect(left, gt + wallH * 0.58, wallW, wallH * 0.42);
    ctx.restore();
  }

  const lipDepth = clamp(m.groundHeight * 0.115, 16, 24);
  drawCliffLip(ctx, x, gt, lipDepth, 1, ground);
  drawCliffLip(ctx, x + width, gt, lipDepth, -1, ground);
}

/** Lush seasonal grass cap for the rising amber stone bridge block. */
function drawBlockGrassCap(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  x: number,
  width: number,
  topY: number,
  ground: GroundPalette,
): void {
  const grassDepth = clamp(m.groundHeight * 0.115, 16, 24);
  const cap = ctx.createLinearGradient(0, topY - 2, 0, topY + grassDepth + 6);
  cap.addColorStop(0, ground.grassBed[0]);
  cap.addColorStop(0.35, ground.grassBed[1]);
  cap.addColorStop(1, ground.grassBed[2]);
  const steps = Math.max(24, Math.round(width / 14));
  ctx.fillStyle = cap;
  ctx.beginPath();
  ctx.moveTo(x, topY - 1);
  ctx.lineTo(x + width, topY - 1);
  for (let i = steps; i >= 0; i -= 1) {
    const px = x + (i / steps) * width;
    const rel = (px - x) / width;
    const py =
      topY +
      grassDepth +
      Math.sin(TAU * 11 * rel) * 2.2 +
      Math.sin(TAU * 4 * rel + 1.7) * 2.6;
    ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // Soft shadow cast by the grass lip onto the amber stone.
  const lipShadow = ctx.createLinearGradient(0, topY + grassDepth - 3, 0, topY + grassDepth + 18);
  lipShadow.addColorStop(0, 'rgba(31, 18, 9, 0.38)');
  lipShadow.addColorStop(1, 'rgba(31, 18, 9, 0)');
  ctx.fillStyle = lipShadow;
  ctx.fillRect(x, topY + grassDepth - 3, width, 22);

  // Grass blades sprouting along the bridge top.
  const rng = mulberry32(77031 + Math.round(width));
  for (let px = x + 5; px < x + width - 4; px += 6 + rng() * 6) {
    const h = 8 + rng() * 12;
    const lean = (rng() - 0.5) * 12 + 2;
    const bladeW = 2.1 + rng() * 1.3;
    const front = rng() > 0.45;
    const colors = front ? ground.grassFront : ground.grassBack;
    const color = colors[Math.floor(rng() * colors.length)];
    drawGrassBlade(ctx, px, topY + 8, h, lean, bladeW, color);
  }
}

/** Warm Amber-Gold stone-and-grass bridge block rising out of the canyon. */
function drawRisingBlock(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  x: number,
  width: number,
  topOffset: number,
  gapId: number,
  locked: boolean,
  settle: number,
  time: number,
  ground: GroundPalette,
): void {
  const topY = m.groundTop + topOffset;
  const H = m.height;
  const bottom = H + 2;
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.1 + gapId);

  // Golden halo + upward light rays radiating from the bridge surface.
  ctx.save();
  const rayTop = topY - 190;
  ctx.beginPath();
  ctx.rect(x - 26, rayTop, width + 52, bottom - rayTop);
  ctx.clip();
  const cx = x + width / 2;
  const glow = ctx.createRadialGradient(cx, topY, 4, cx, topY, width * 0.72);
  const glowAlpha = (0.3 + pulse * 0.08) * (0.5 + settle * 0.5);
  glow.addColorStop(0, `rgba(255, 238, 170, ${glowAlpha.toFixed(3)})`);
  glow.addColorStop(0.55, `rgba(245, 158, 11, ${(glowAlpha * 0.48).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 26, topY - 178, width + 52, 182);

  const rayCount = 7;
  for (let i = 0; i < rayCount; i += 1) {
    const baseX = x + width * ((i + 0.5) / rayCount);
    const sway = Math.sin(time * 1.9 + i * 1.37 + gapId) * 8;
    const rayLen = 112 + ((i * 37 + gapId * 11) % 54);
    const halfW = 11 + (i % 3) * 5;
    const rayGrad = ctx.createLinearGradient(0, topY, 0, topY - rayLen);
    const alpha =
      (0.36 + 0.1 * Math.sin(time * 2.4 + i)) * (locked ? 0.42 + 0.22 * settle : 0.95);
    rayGrad.addColorStop(0, `rgba(255, 240, 184, ${alpha.toFixed(3)})`);
    rayGrad.addColorStop(0.55, `rgba(253, 230, 138, ${(alpha * 0.45).toFixed(3)})`);
    rayGrad.addColorStop(1, 'rgba(253, 230, 138, 0)');
    ctx.fillStyle = rayGrad;
    ctx.beginPath();
    ctx.moveTo(baseX - halfW, topY);
    ctx.lineTo(baseX + halfW, topY);
    ctx.lineTo(baseX + sway + halfW * 0.36, topY - rayLen);
    ctx.lineTo(baseX + sway - halfW * 0.36, topY - rayLen);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Stone body: warm amber-gold near the surface, deep bronze toward the depths.
  const body = ctx.createLinearGradient(0, topY, 0, bottom);
  body.addColorStop(0, '#FCD34D');
  body.addColorStop(0.08, '#F59E0B');
  body.addColorStop(0.42, '#D97706');
  body.addColorStop(1, '#78350F');
  ctx.fillStyle = body;
  ctx.fillRect(x, topY, width, bottom - topY);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, topY, width, bottom - topY);
  ctx.clip();

  // Staggered stone-block seams.
  const rowH = 26;
  let row = 0;
  for (let py = topY + rowH; py < bottom; py += rowH, row += 1) {
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, py);
    ctx.lineTo(x + width, py);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.14)';
    ctx.beginPath();
    ctx.moveTo(x, py + 1.7);
    ctx.lineTo(x + width, py + 1.7);
    ctx.stroke();
    const offset = row % 2 === 0 ? 0 : 32;
    for (let px = x + offset + 34; px < x + width - 8; px += 68) {
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.24)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px, py - rowH + 2);
      ctx.lineTo(px, py);
      ctx.stroke();
    }
  }

  // Sunlit glowing edges on both sides of the block.
  const edgeL = ctx.createLinearGradient(x, 0, x + 14, 0);
  edgeL.addColorStop(0, 'rgba(255, 247, 214, 0.42)');
  edgeL.addColorStop(1, 'rgba(255, 247, 214, 0)');
  ctx.fillStyle = edgeL;
  ctx.fillRect(x, topY, 14, bottom - topY);
  const edgeR = ctx.createLinearGradient(x + width, 0, x + width - 14, 0);
  edgeR.addColorStop(0, 'rgba(255, 247, 214, 0.42)');
  edgeR.addColorStop(1, 'rgba(255, 247, 214, 0)');
  ctx.fillStyle = edgeR;
  ctx.fillRect(x + width - 14, topY, 14, bottom - topY);
  ctx.restore();

  drawBlockGrassCap(ctx, m, x, width, topY, ground);

  // Subtle top-edge highlight so the flush lock reads cleanly against the grass.
  ctx.strokeStyle = `rgba(253, 230, 138, ${(0.45 + pulse * 0.2).toFixed(3)})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x + 1, topY - 0.7);
  ctx.lineTo(x + width - 1, topY - 0.7);
  ctx.stroke();
}

/** Abyss cut, cliff walls, golden mist and the rising bridge for every gap in view. */
function drawGapsFrame(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  cameraX: number,
  timeSeconds: number,
  reducedMotion: boolean,
  ground: GroundPalette,
): void {
  if (state.gaps.length === 0) return;
  const time = reducedMotion ? timeSeconds * 0.25 : timeSeconds;
  const gt = m.groundTop;
  const bottom = m.height + 2;

  for (const gap of state.gaps) {
    const x = gap.x - cameraX;
    const width = gap.width;
    const right = x + width;
    if (right < -70 || x > m.width + 70) continue;

    // 1. Canyon interior: dark warm abyss with golden mist rising from below.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, gt, width, bottom - gt);
    ctx.clip();
    const abyss = ctx.createLinearGradient(0, gt, 0, bottom);
    abyss.addColorStop(0, '#3B2316');
    abyss.addColorStop(0.45, '#26150D');
    abyss.addColorStop(1, '#150B07');
    ctx.fillStyle = abyss;
    ctx.fillRect(x, gt, width, bottom - gt);

    const mistRise = ctx.createLinearGradient(0, bottom, 0, gt + m.groundHeight * 0.12);
    mistRise.addColorStop(0, 'rgba(245, 158, 11, 0.3)');
    mistRise.addColorStop(0.55, 'rgba(251, 191, 36, 0.12)');
    mistRise.addColorStop(1, 'rgba(253, 230, 138, 0)');
    ctx.fillStyle = mistRise;
    ctx.fillRect(x, gt, width, bottom - gt);

    if (gap.pillarState === 'dormant') {
      const spanH = Math.max(40, m.groundHeight * 0.8);
      for (let i = 0; i < 4; i += 1) {
        const phase = i * 1.73 + gap.id * 0.61;
        const drift = Math.sin(time * 0.6 + phase) * 34;
        const rise = mod(time * (10 + i * 3) + i * 47, spanH);
        const cx = x + width * (0.16 + i * 0.22) + drift;
        const cy = bottom - 18 - rise;
        const r = 42 + i * 9;
        const wisp = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        wisp.addColorStop(0, 'rgba(253, 230, 138, 0.16)');
        wisp.addColorStop(0.55, 'rgba(245, 158, 11, 0.08)');
        wisp.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = wisp;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      for (let i = 0; i < 6; i += 1) {
        const phase = i * 2.11 + gap.id;
        const lifeT = mod(time * (0.22 + i * 0.03) + i * 0.19, 1);
        const sx =
          x + width * (0.1 + ((i * 0.37 + 0.13) % 0.8)) + Math.sin(time * 1.1 + phase) * 8;
        const sy = gt + m.groundHeight * (0.92 - lifeT * 0.75);
        const sr = 1.3 + (i % 3) * 0.55;
        ctx.globalAlpha = Math.sin(lifeT * Math.PI) * 0.55;
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 2. Clean cliff edges on both sides until the bridge locks flush.
    if (gap.pillarState !== 'locked') drawCliffEdges(ctx, m, x, width, ground);

    // 3. Rising / locked golden stone-and-grass bridge block.
    if (gap.pillarState !== 'dormant') {
      const eased = easedRiseProgress(gap.pillarProgress);
      const topOffset = IMPOSSIBLE_GAP.dropDepth * (1 - eased);
      const locked = gap.pillarState === 'locked';
      const settle = locked ? clamp(1 - gap.lockedAge / 1.6, 0, 1) : 1;
      drawRisingBlock(ctx, m, x, width, topOffset, gap.id, locked, settle, time, ground);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Final Winner Summit portal + banner at 1000 m                       */
/* ------------------------------------------------------------------ */

function traceRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** Golden summit arch behind the hero where the 1000 m finish line sits. */
function tracePortalArch(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  halfW: number,
  springY: number,
): void {
  ctx.beginPath();
  ctx.moveTo(cx - halfW, baseY);
  ctx.lineTo(cx - halfW, springY);
  ctx.arc(cx, springY, halfW, Math.PI, 0, false);
  ctx.lineTo(cx + halfW, baseY);
}

/**
 * Draws the Final Winner Summit portal + banner at the 1000 m mark. The portal
 * world position matches the hero's screen slot at the end of the course, so
 * the Markhor sprints through the golden arch as the Victory screen fires.
 */
function drawSummitPortal(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  cameraX: number,
  timeSeconds: number,
  reducedMotion: boolean,
  victory: boolean,
): void {
  const worldX = COURSE_LENGTH_PX + m.heroX;
  const cx = worldX - cameraX;
  const W = m.width;
  const baseY = m.groundTop + 8;
  const portalH = Math.min(
    m.heroHeight * 2.55,
    Math.max(m.heroHeight * 1.7, m.groundTop - 86),
  );
  const portalW = portalH * 0.64;
  if (cx < -portalW * 2.4 - 150 || cx > W + portalW * 2.4 + 150) return;

  const halfW = portalW / 2;
  const topY = baseY - portalH;
  const archR = halfW;
  const springY = topY + archR;
  const pulse = reducedMotion ? 0.45 : 0.5 + 0.5 * Math.sin(timeSeconds * 2.1);
  const glowBoost = victory ? 1.5 : 1;

  // Soft golden halo spilling onto the grass around the arch.
  ctx.save();
  const haloR = portalW * 1.65;
  const halo = ctx.createRadialGradient(cx, baseY - portalH * 0.48, portalW * 0.12, cx, baseY - portalH * 0.48, haloR);
  halo.addColorStop(0, `rgba(253, 230, 138, ${(0.28 + pulse * 0.08) * glowBoost})`);
  halo.addColorStop(0.55, `rgba(251, 191, 36, ${(0.12 + pulse * 0.04) * glowBoost})`);
  halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - haloR, baseY - portalH * 0.48 - haloR, haloR * 2, haloR * 2);

  // Warm gateway interior (clipped to the arch silhouette).
  tracePortalArch(ctx, cx, baseY, halfW, springY);
  ctx.closePath();
  ctx.save();
  ctx.clip();
  const interior = ctx.createLinearGradient(0, topY, 0, baseY);
  interior.addColorStop(0, `rgba(255, 251, 235, ${0.5 + pulse * 0.1})`);
  interior.addColorStop(0.45, 'rgba(254, 240, 138, 0.28)');
  interior.addColorStop(1, 'rgba(253, 230, 138, 0.08)');
  ctx.fillStyle = interior;
  ctx.fillRect(cx - halfW, topY, portalW, portalH);
  // Rising light shaft inside the doorway.
  const shaftR = halfW * 1.15;
  const shaft = ctx.createRadialGradient(cx, baseY, 4, cx, baseY - portalH * 0.34, shaftR);
  shaft.addColorStop(0, `rgba(255, 255, 255, ${(0.36 + pulse * 0.12) * glowBoost})`);
  shaft.addColorStop(0.6, 'rgba(253, 230, 138, 0.12)');
  shaft.addColorStop(1, 'rgba(253, 230, 138, 0)');
  ctx.fillStyle = shaft;
  ctx.fillRect(cx - halfW, topY, portalW, portalH);
  ctx.restore();

  // Golden arch frame + crisp white inner highlight + indigo brand trim.
  const frameW = clamp(portalW * 0.06, 6.5, 10.5);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const frameGrad = ctx.createLinearGradient(0, topY, 0, baseY);
  frameGrad.addColorStop(0, '#FEF3C7');
  frameGrad.addColorStop(0.42, '#FBBF24');
  frameGrad.addColorStop(1, '#D97706');
  tracePortalArch(ctx, cx, baseY, halfW, springY);
  ctx.strokeStyle = frameGrad;
  ctx.lineWidth = frameW;
  ctx.stroke();
  tracePortalArch(ctx, cx, baseY, halfW, springY);
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.78)';
  ctx.lineWidth = Math.max(1.4, frameW * 0.22);
  ctx.stroke();
  if (halfW > frameW + 4) {
    tracePortalArch(ctx, cx, baseY, halfW - frameW * 0.2, springY);
    ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Elegant finial + tiny pennant flags at the crown of the arch.
  ctx.fillStyle = '#4F46E5';
  ctx.beginPath();
  ctx.arc(cx, topY - 1, clamp(portalW * 0.045, 3.5, 6), 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.arc(cx, topY - 1, clamp(portalW * 0.045, 3.5, 6) * 0.52, 0, TAU);
  ctx.fill();

  // Banner ribbon straddling the arch top.
  const title = 'WINNER SUMMIT';
  const subtitle = '1000 m • FINAL FINISH';
  const titleSize = clamp(portalW * 0.105, 10.5, 16);
  const subSize = Math.max(8, titleSize * 0.62);
  ctx.font = `800 ${titleSize.toFixed(1)}px ${FONT_DISPLAY}`;
  const titleW = ctx.measureText(title).width;
  ctx.font = `700 ${subSize.toFixed(1)}px ${FONT_DISPLAY}`;
  const subW = ctx.measureText(subtitle).width;
  const bannerW = Math.max(titleW, subW) + titleSize * 2.2;
  const bannerH = titleSize * 3.05;
  const bannerX = cx - bannerW / 2;
  const bannerY = clamp(topY - bannerH - 8, 8, baseY);
  const tail = titleSize * 0.9;

  // Indigo ribbon tails behind the amber banner.
  ctx.fillStyle = 'rgba(67, 56, 202, 0.94)';
  for (const dir of [-1, 1] as const) {
    const edge = dir === 1 ? bannerX + bannerW : bannerX;
    ctx.beginPath();
    ctx.moveTo(edge - dir * 8, bannerY + bannerH * 0.2);
    ctx.lineTo(edge + dir * tail, bannerY + bannerH * 0.28);
    ctx.lineTo(edge + dir * (tail - 5), bannerY + bannerH * 0.58);
    ctx.lineTo(edge + dir * tail, bannerY + bannerH * 0.9);
    ctx.lineTo(edge - dir * 8, bannerY + bannerH * 0.82);
    ctx.closePath();
    ctx.fill();
  }

  // Banner body with a soft drop shadow.
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  traceRoundRect(ctx, bannerX, bannerY, bannerW, bannerH, Math.min(12, bannerH * 0.28));
  const ribbon = ctx.createLinearGradient(0, bannerY, 0, bannerY + bannerH);
  ribbon.addColorStop(0, '#FEF3C7');
  ribbon.addColorStop(0.45, '#FBBF24');
  ribbon.addColorStop(1, '#F59E0B');
  ctx.fillStyle = ribbon;
  ctx.fill();
  ctx.restore();
  traceRoundRect(ctx, bannerX, bannerY, bannerW, bannerH, Math.min(12, bannerH * 0.28));
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Banner type.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 ${titleSize.toFixed(1)}px ${FONT_DISPLAY}`;
  ctx.fillText(title, cx, bannerY + bannerH * 0.37);
  ctx.fillStyle = 'rgba(120, 53, 15, 0.92)';
  ctx.font = `700 ${subSize.toFixed(1)}px ${FONT_DISPLAY}`;
  ctx.fillText(subtitle, cx, bannerY + bannerH * 0.72);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Layer 3 — Markhor hero                                              */
/* ------------------------------------------------------------------ */

function drawMarkhorFallback(ctx: CanvasRenderingContext2D, x: number, feetY: number, height: number): void {
  const s = height / 320;
  const furLight = '#F3E7D3';
  const furMid = '#E2D0B8';
  const furShade = '#C2AE93';
  const furDark = '#B5A086';
  const scarf = PALETTE.brand;
  const scarfDark = PALETTE.brandHover;
  const hood = '#5B52E8';

  ctx.save();
  ctx.translate(x, feetY);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Tail.
  ctx.fillStyle = furShade;
  ctx.beginPath();
  ctx.moveTo(-64, -140);
  ctx.bezierCurveTo(-86, -140, -98, -158, -94, -180);
  ctx.bezierCurveTo(-86, -166, -74, -158, -60, -158);
  ctx.closePath();
  ctx.fill();

  const legStroke = (color: string | CanvasGradient, width: number, path: () => void) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    path();
    ctx.stroke();
  };
  const hoof = (hx: number, hy: number, w: number, h: number) => {
    ctx.fillStyle = '#2B2833';
    ctx.beginPath();
    ctx.roundRect(hx, hy, w, h, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(120, 112, 160, 0.5)';
    ctx.fillRect(hx + 3, hy + 2, w - 8, 1.6);
  };

  // Far legs.
  legStroke(furDark, 19, () => {
    ctx.moveTo(-40, -124);
    ctx.bezierCurveTo(-56, -98, -58, -74, -48, -50);
    ctx.bezierCurveTo(-42, -38, -42, -24, -42, -12);
  });
  hoof(-55, -13, 24, 13);
  legStroke(furDark, 18, () => {
    ctx.moveTo(28, -130);
    ctx.bezierCurveTo(24, -104, 20, -82, 22, -58);
    ctx.bezierCurveTo(23, -44, 24, -30, 26, -14);
  });
  hoof(14, -13, 24, 13);

  // Near legs.
  legStroke(furMid, 21, () => {
    ctx.moveTo(-28, -122);
    ctx.bezierCurveTo(-40, -98, -40, -76, -30, -54);
    ctx.bezierCurveTo(-25, -42, -25, -26, -24, -14);
  });
  hoof(-38, -14, 25, 14);
  legStroke(furLight, 20, () => {
    ctx.moveTo(48, -128);
    ctx.bezierCurveTo(56, -104, 58, -84, 54, -62);
    ctx.bezierCurveTo(52, -46, 52, -30, 54, -16);
  });
  hoof(41, -15, 26, 15);

  // Body and chest.
  const bodyGrad = ctx.createLinearGradient(-70, -196, 50, -102);
  bodyGrad.addColorStop(0, furLight);
  bodyGrad.addColorStop(0.55, furMid);
  bodyGrad.addColorStop(1, furShade);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(-14, -148, 70, 46, -0.1, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(34, -158, 32, 0, TAU);
  ctx.fill();

  // Fur texture strokes.
  ctx.strokeStyle = 'rgba(124, 102, 78, 0.28)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) {
    const fx = -44 + i * 18;
    ctx.beginPath();
    ctx.moveTo(fx, -168 + (i % 2) * 6);
    ctx.quadraticCurveTo(fx + 4, -154, fx - 2, -142 + (i % 2) * 4);
    ctx.stroke();
  }

  // Neck.
  const neckGrad = ctx.createLinearGradient(28, -228, 72, -170);
  neckGrad.addColorStop(0, furLight);
  neckGrad.addColorStop(1, furMid);
  legStroke(neckGrad, 48, () => {
    ctx.moveTo(30, -170);
    ctx.lineTo(62, -222);
  });

  // Flowing scarf tail.
  const scarfGrad = ctx.createLinearGradient(-80, -200, 26, -176);
  scarfGrad.addColorStop(0, '#818CF8');
  scarfGrad.addColorStop(0.5, hood);
  scarfGrad.addColorStop(1, scarf);
  ctx.fillStyle = scarfGrad;
  ctx.beginPath();
  ctx.moveTo(22, -196);
  ctx.bezierCurveTo(-10, -186, -40, -206, -82, -190);
  ctx.bezierCurveTo(-56, -182, -42, -168, -10, -180);
  ctx.bezierCurveTo(2, -184, 12, -188, 22, -190);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = hood;
  ctx.beginPath();
  ctx.moveTo(20, -200);
  ctx.bezierCurveTo(-6, -202, -28, -220, -58, -216);
  ctx.bezierCurveTo(-40, -206, -22, -196, 14, -192);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(30, 27, 75, 0.28)';
  ctx.beginPath();
  ctx.moveTo(-70, -192);
  ctx.quadraticCurveTo(-36, -190, 4, -190);
  ctx.quadraticCurveTo(-32, -182, -62, -184);
  ctx.closePath();
  ctx.fill();

  // Scarf wrap at the neck.
  const wrapGrad = ctx.createLinearGradient(20, -198, 78, -188);
  wrapGrad.addColorStop(0, hood);
  wrapGrad.addColorStop(1, scarfDark);
  legStroke(wrapGrad, 20, () => {
    ctx.moveTo(20, -192);
    ctx.bezierCurveTo(36, -180, 58, -182, 76, -200);
  });
  ctx.strokeStyle = 'rgba(30, 27, 75, 0.32)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(26, -190);
  ctx.quadraticCurveTo(46, -182, 68, -191);
  ctx.stroke();

  // Sun-burst medallion on the chest.
  const medal = ctx.createRadialGradient(36, -165, 2, 40, -160, 13);
  medal.addColorStop(0, '#FEF3C7');
  medal.addColorStop(0.45, PALETTE.rewardBright);
  medal.addColorStop(1, PALETTE.reward);
  ctx.fillStyle = medal;
  ctx.beginPath();
  ctx.arc(40, -160, 12.5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.beginPath();
  ctx.ellipse(36.5, -164, 3.2, 2.1, -0.6, 0, TAU);
  ctx.fill();

  // Horns (corkscrew ridges) before the head so the roots tuck behind it.
  // Back horn.
  ctx.strokeStyle = '#B38F5A';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(58, -262);
  ctx.bezierCurveTo(44, -274, 28, -278, 20, -294);
  ctx.stroke();
  ctx.strokeStyle = '#C4A16B';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(20, -294);
  ctx.bezierCurveTo(14, -306, 18, -315, 32, -315);
  ctx.stroke();
  ctx.strokeStyle = '#D2B27B';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(32, -315);
  ctx.bezierCurveTo(43, -315, 49, -308, 47, -300);
  ctx.stroke();
  // Front horn.
  ctx.strokeStyle = '#C29C63';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(84, -264);
  ctx.bezierCurveTo(96, -274, 102, -286, 96, -300);
  ctx.stroke();
  ctx.strokeStyle = '#D1AE76';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(96, -300);
  ctx.bezierCurveTo(91, -310, 81, -313, 72, -307);
  ctx.stroke();
  ctx.strokeStyle = '#E0C28F';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(72, -307);
  ctx.bezierCurveTo(66, -302, 66, -295, 72, -292);
  ctx.stroke();
  // Horn ridge shading.
  ctx.strokeStyle = 'rgba(122, 90, 48, 0.4)';
  ctx.lineWidth = 1.5;
  for (const [rx, ry] of [
    [36, -280], [27, -291], [29, -308], [90, -278], [97, -291], [85, -304],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(rx - 4, ry - 3);
    ctx.lineTo(rx + 4, ry + 3);
    ctx.stroke();
  }

  // Ear.
  ctx.fillStyle = furShade;
  ctx.beginPath();
  ctx.moveTo(50, -262);
  ctx.bezierCurveTo(36, -270, 30, -280, 34, -286);
  ctx.bezierCurveTo(46, -282, 56, -272, 58, -262);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#E7B5A8';
  ctx.beginPath();
  ctx.moveTo(48, -264);
  ctx.bezierCurveTo(40, -270, 36, -277, 38, -280);
  ctx.bezierCurveTo(46, -278, 52, -271, 54, -264);
  ctx.closePath();
  ctx.fill();

  // Head and muzzle.
  const headGrad = ctx.createLinearGradient(44, -270, 92, -214);
  headGrad.addColorStop(0, furLight);
  headGrad.addColorStop(1, furMid);
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(68, -240, 27, 29, -0.12, 0, TAU);
  ctx.fill();
  ctx.fillStyle = furMid;
  ctx.beginPath();
  ctx.ellipse(92, -226, 24, 15, 0.35, 0, TAU);
  ctx.fill();
  ctx.fillStyle = furLight;
  ctx.beginPath();
  ctx.ellipse(88, -229, 17, 10, 0.3, 0, TAU);
  ctx.fill();

  // Beard.
  ctx.fillStyle = furDark;
  ctx.beginPath();
  ctx.moveTo(82, -214);
  ctx.bezierCurveTo(82, -200, 76, -188, 68, -178);
  ctx.bezierCurveTo(76, -186, 86, -196, 94, -212);
  ctx.closePath();
  ctx.fill();

  // Nose and mouth.
  ctx.fillStyle = '#3A3038';
  ctx.beginPath();
  ctx.ellipse(113, -221, 5.6, 4.4, 0.4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#5A4A44';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(106, -212);
  ctx.quadraticCurveTo(98, -208, 90, -214);
  ctx.stroke();

  // Eye.
  ctx.fillStyle = '#FFFDF8';
  ctx.beginPath();
  ctx.ellipse(82, -247, 7.2, 5, -0.15, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#C2740A';
  ctx.beginPath();
  ctx.arc(83.5, -247, 4.1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1F1720';
  ctx.beginPath();
  ctx.arc(84, -247, 2.3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(83, -248.5, 1.1, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#6B5A4C';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(73, -253);
  ctx.quadraticCurveTo(82, -257, 91, -251);
  ctx.stroke();

  ctx.restore();
}

function hasSprite(image: HTMLImageElement | null): image is HTMLImageElement {
  return image !== null && image.complete && image.naturalWidth > 0;
}

/* ------------------------------------------------------------------ */
/* Hero sprite rig — paper-doll legs cut from character.png            */
/* ------------------------------------------------------------------ */

interface Pt {
  x: number;
  y: number;
}

/**
 * Rig geometry in source-image pixels of `character.png` (450×600):
 * - `hipBoundary` is the seam across the hips. The torso layer keeps everything
 *   above it with a soft feathered hem; each thigh owns everything below it
 *   plus a hip "joint" disc that tucks underneath the hem.
 * - Each leg is a two-bone chain (hip → knee → sole) cut perpendicular to the
 *   leg axis at the knee. The shin+boot layer rotates about the knee; the thigh
 *   keeps a feathered knee disc so no gap opens however deep the knee bends.
 * - Rest joint positions are measured from the supplied art, so zero rotations
 *   reproduce the original sprite exactly. Both legs are split further into a
 *   `thigh` and a `shin`+boot layer; `back` is the far (left) leg and `front`
 *   the near (right) leg.
 * - `groundOffset` slides the rig down a few source pixels so the planted back
 *   sole rests exactly on the original trim baseline (source y = 561).
 */
const HERO_RIG = {
  feather: 5,
  kneeFeather: 8,
  jointBand: 28,
  backSplitX: 238,
  frontSplitX: 220,
  backHip: { x: 188, y: 405 },
  frontHip: { x: 268, y: 402 },
  backKnee: { x: 160, y: 458 },
  frontKnee: { x: 287, y: 452 },
  backFoot: { x: 96, y: 558 },
  frontFoot: { x: 300, y: 543 },
  backJointRadius: 70,
  frontJointRadius: 74,
  backKneeRadius: 48,
  frontKneeRadius: 40,
  hipCentre: { x: 232, y: 430 },
  emblem: { x: 258, y: 333 },
  groundOffset: 3,
  hipBoundary: [
    [40, 392],
    [110, 392],
    [135, 405],
    [155, 419],
    [180, 430],
    [205, 436],
    [228, 438],
    [242, 441],
    [258, 438],
    [282, 440],
    [305, 439],
    [330, 433],
    [350, 424],
    [372, 410],
    [410, 404],
    [450, 400],
  ],
} as const;

/* Two-bone leg solver ------------------------------------------------ */

interface LegBones {
  hip: Pt;
  knee: Pt;
  foot: Pt;
  /** Thigh length (hip → knee) in source pixels. */
  l1: number;
  /** Shin + boot length (knee → sole contact) in source pixels. */
  l2: number;
  /** Rest angle of the hip → knee bone. */
  uAngle: number;
  /** Rest angle of the knee → sole bone. */
  vAngle: number;
}

function makeLegBones(hip: Pt, knee: Pt, foot: Pt): LegBones {
  return {
    hip,
    knee,
    foot,
    l1: Math.hypot(knee.x - hip.x, knee.y - hip.y),
    l2: Math.hypot(foot.x - knee.x, foot.y - knee.y),
    uAngle: Math.atan2(knee.y - hip.y, knee.x - hip.x),
    vAngle: Math.atan2(foot.y - knee.y, foot.x - knee.x),
  };
}

const BACK_BONES = makeLegBones(HERO_RIG.backHip, HERO_RIG.backKnee, HERO_RIG.backFoot);
const FRONT_BONES = makeLegBones(HERO_RIG.frontHip, HERO_RIG.frontKnee, HERO_RIG.frontFoot);

/** One leg's IK answer: rotations relative to the rest layer pose (radians). */
interface LegAngles {
  thigh: number;
  shin: number;
}

/**
 * Analytic two-bone IK for a leg (human-style knee that points forward, +x).
 * The hip and knee positions are fixed; the sole is driven to `(targetX,
 * targetY)` in pre-offset source pixels, with the hip dropped by `bodyDrop`.
 * Out-of-reach targets clamp smoothly to the leg's reach cone.
 */
function solveLegIK(bones: LegBones, targetX: number, targetY: number, bodyDrop: number): LegAngles {
  const hx = bones.hip.x;
  const hy = bones.hip.y + bodyDrop;
  let dx = targetX - hx;
  let dy = targetY - hy;
  let d = Math.hypot(dx, dy);
  const maxD = bones.l1 + bones.l2 - 0.02;
  const minD = Math.abs(bones.l1 - bones.l2) + 2;
  if (d < 1e-3) {
    dx = 0;
    dy = minD;
    d = minD;
  }
  if (d > maxD) {
    const k = maxD / d;
    dx *= k;
    dy *= k;
    d = maxD;
  } else if (d < minD) {
    const k = minD / d;
    dx *= k;
    dy *= k;
    d = minD;
  }

  const base = Math.atan2(dy, dx);
  const cosAlpha = clamp(
    (bones.l1 * bones.l1 + d * d - bones.l2 * bones.l2) / (2 * bones.l1 * d),
    -1,
    1,
  );
  const alpha = Math.acos(cosAlpha);
  // Forward knee: the thigh sits counter-clockwise of the hip → foot chord.
  const uWorld = base - alpha;
  const thigh = uWorld - bones.uAngle;
  const kx = hx + Math.cos(uWorld) * bones.l1;
  const ky = hy + Math.sin(uWorld) * bones.l1;
  const shinWorld = Math.atan2(hy + dy - ky, hx + dx - kx) - bones.vAngle;
  return { thigh, shin: shinWorld - thigh };
}

/**
 * Run-cycle leg spec (all lengths in source pixels, pre-offset coordinates).
 * The sole is planted at `groundY` and travels linearly from `lead` to
 * `trail` relative to the hip during stance, then swings through with a
 * `lift` arc while the IK bends the knee.
 */
interface RunLegSpec {
  bones: LegBones;
  lead: number;
  trail: number;
  groundY: number;
  lift: number;
}

/**
 * Run-cycle leg spec (all lengths in source pixels, pre-offset coordinates).
 * The sole is planted at `groundY` and travels linearly from `lead` to
 * `trail` relative to the hip during stance, then swings through with a
 * `lift` arc while the IK bends the knee.
 *
 * Stance travel matches the scrolling grass exactly: each span is 104 source
 * px = 26.0 CSS px, and at 320 px/s over a 0.27 × 0.30 s stance the ground
 * moves 25.9 CSS px, so a planted boot doesn't skate.
 */
const BACK_RUN: RunLegSpec = {
  bones: BACK_BONES,
  lead: 36,
  trail: -68,
  groundY: HERO_RIG.backFoot.y,
  lift: 62,
};

const FRONT_RUN: RunLegSpec = {
  bones: FRONT_BONES,
  lead: 48,
  trail: -56,
  groundY: HERO_RIG.frontFoot.y,
  lift: 56,
};

const GAIT_TUNE = {
  /** Body drop (source px) at ground contact and the ±bounce around it. */
  bobBase: 15,
  bobAmp: 9.5,
  /** Torso lean added/subtracted through the stride (rad). */
  leanPulse: 0.028,
  torsoSway: 0.02,
  /** Airborne body drop (source px), i.e. how tucked the hips sit mid-leap. */
  airDrop: 4,
  /** Ready / impact stance body drop (source px). */
  readyDrop: 10,
  slideDrop: 9,
  /** Extra knee-compression dip on touchdown while the gait eases back in. */
  landDrop: 7,
  /** Extra hip/knee bend driven by the 120ms landing squash envelope. */
  landSquashDrop: 8,
} as const;

const EMBLEM_GLOW_RADIUS = 88;

interface HeroRig {
  torso: HTMLCanvasElement;
  backThigh: HTMLCanvasElement;
  backShin: HTMLCanvasElement;
  frontThigh: HTMLCanvasElement;
  frontShin: HTMLCanvasElement;
  /** Pre-baked warm halo for the chest medallion (no per-frame gradient). */
  glow: HTMLCanvasElement | null;
}

/** Bakes the emblem halo once: centre at (radius, radius), fully transparent at the edge. */
function bakeEmblemGlow(): HTMLCanvasElement | null {
  const radius = EMBLEM_GLOW_RADIUS;
  const canvas = document.createElement('canvas');
  canvas.width = radius * 2;
  canvas.height = radius * 2;
  const cctx = canvas.getContext('2d');
  if (!cctx) return null;
  const halo = cctx.createRadialGradient(radius, radius, 4, radius, radius, radius);
  halo.addColorStop(0, 'rgba(253, 230, 138, 0.72)');
  halo.addColorStop(0.42, 'rgba(251, 191, 36, 0.36)');
  halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
  cctx.fillStyle = halo;
  cctx.fillRect(0, 0, radius * 2, radius * 2);
  return canvas;
}

/** Per-frame pose resolved by the gait solver and consumed by the renderer. */
interface HeroGait {
  back: LegAngles;
  front: LegAngles;
  /** Downward dip of hips + torso relative to the planted feet (source px). */
  bodyDrop: number;
  /** Forward torso lean + subtle stride sway about the hip centre (rad). */
  torsoLean: number;
}

function smoothstep01(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/** Hip-seam height in source pixels at source x (smoothly interpolated polyline). */
function heroBoundaryY(x: number): number {
  const pts = HERO_RIG.hipBoundary;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (x <= first[0]) return first[1];
  for (let i = 1; i < pts.length; i += 1) {
    const next = pts[i];
    if (x <= next[0]) {
      const prev = pts[i - 1];
      return lerp(prev[1], next[1], smoothstep01((x - prev[0]) / (next[0] - prev[0])));
    }
  }
  return last[1];
}

/**
 * Pre-bakes the hero sprite into five straight-alpha layers (torso, back
 * thigh, back shin+boot, front thigh, front shin+boot) once when
 * character.png finishes loading. Done pixel-by-pixel so the feathered hip and
 * knee seams plus their joint discs stay exact on every browser.
 */
function buildHeroRig(image: HTMLImageElement): HeroRig | null {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (width <= 0 || height <= 0) return null;

  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const sctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;
  sctx.drawImage(image, 0, 0);

  let source: ImageData;
  try {
    source = sctx.getImageData(0, 0, width, height);
  } catch {
    return null;
  }

  const clone = (): ImageData => {
    const data = sctx.createImageData(width, height);
    data.data.set(source.data);
    return data;
  };
  const torso = clone();
  const backLeg = clone();
  const frontLeg = clone();

  const edge: number[] = [];
  for (let x = 0; x < width; x += 1) edge.push(heroBoundaryY(x));

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const ai = (y * width + x) * 4 + 3;
      const a = source.data[ai];
      if (a === 0) continue;
      const seam = edge[x];

      // Torso: everything above the hip seam, soft feathered hem.
      const torsoWeight = 1 - smoothstep01((y - (seam - HERO_RIG.feather)) / (2 * HERO_RIG.feather));
      if (torsoWeight < 1) torso.data[ai] = Math.round(a * torsoWeight);

      // Far (left/back) leg: below the seam on the left half + its hip disc.
      if (x < HERO_RIG.backSplitX) {
        let w = y >= seam ? 1 : 0;
        if (w === 0 && y >= seam - HERO_RIG.jointBand) {
          const d = Math.hypot(x - HERO_RIG.backHip.x, y - HERO_RIG.backHip.y);
          w = clamp((HERO_RIG.backJointRadius - d) / 6, 0, 1);
        }
        if (w < 1) backLeg.data[ai] = Math.round(a * w);
      } else {
        backLeg.data[ai] = 0;
      }

      // Near (right/front) leg: below the seam on the right half + its hip disc.
      if (x >= HERO_RIG.frontSplitX) {
        let w = y >= seam ? 1 : 0;
        if (w === 0 && y >= seam - HERO_RIG.jointBand) {
          const d = Math.hypot(x - HERO_RIG.frontHip.x, y - HERO_RIG.frontHip.y);
          w = clamp((HERO_RIG.frontJointRadius - d) / 6, 0, 1);
        }
        if (w < 1) frontLeg.data[ai] = Math.round(a * w);
      } else {
        frontLeg.data[ai] = 0;
      }
    }
  }

  /**
   * Splits one leg into thigh (above the perpendicular knee seam + a knee
   * disc) and shin+boot (below the seam). The disc lives in the thigh layer so
   * it rounds the knee and hides any gap when the shin rotates.
   */
  const splitLeg = (legPixels: ImageData, bones: LegBones, kneeRadius: number) => {
    const thigh = sctx.createImageData(width, height);
    const shin = sctx.createImageData(width, height);
    const feather = HERO_RIG.kneeFeather;
    const w0x = bones.foot.x - bones.hip.x;
    const w0y = bones.foot.y - bones.hip.y;
    const w0len = Math.hypot(w0x, w0y);

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const a = legPixels.data[i + 3];
        if (a === 0) continue;

        // Signed distance along the hip → sole axis from the knee cut line.
        const t = ((x - bones.knee.x) * w0x + (y - bones.knee.y) * w0y) / w0len;
        const seam = smoothstep01((t + feather) / (2 * feather));
        const kneeDist = Math.hypot(x - bones.knee.x, y - bones.knee.y);
        const kneeDisc = 1 - smoothstep01((kneeDist - (kneeRadius - feather)) / feather);
        const thighWeight = Math.max(1 - seam, kneeDisc);
        const shinWeight = seam;
        if (thighWeight <= 0 && shinWeight <= 0) continue;

        const r = legPixels.data[i];
        const g = legPixels.data[i + 1];
        const b = legPixels.data[i + 2];
        thigh.data[i] = r;
        thigh.data[i + 1] = g;
        thigh.data[i + 2] = b;
        thigh.data[i + 3] = Math.round(a * thighWeight);
        shin.data[i] = r;
        shin.data[i + 1] = g;
        shin.data[i + 2] = b;
        shin.data[i + 3] = Math.round(a * shinWeight);
      }
    }
    return { thigh, shin };
  };

  const backSplit = splitLeg(backLeg, BACK_BONES, HERO_RIG.backKneeRadius);
  const frontSplit = splitLeg(frontLeg, FRONT_BONES, HERO_RIG.frontKneeRadius);

  const bake = (data: ImageData): HTMLCanvasElement | null => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const cctx = canvas.getContext('2d');
    if (!cctx) return null;
    cctx.putImageData(data, 0, 0);
    return canvas;
  };
  const torsoCanvas = bake(torso);
  const backThighCanvas = bake(backSplit.thigh);
  const backShinCanvas = bake(backSplit.shin);
  const frontThighCanvas = bake(frontSplit.thigh);
  const frontShinCanvas = bake(frontSplit.shin);
  if (!torsoCanvas || !backThighCanvas || !backShinCanvas || !frontThighCanvas || !frontShinCanvas) {
    return null;
  }
  return {
    torso: torsoCanvas,
    backThigh: backThighCanvas,
    backShin: backShinCanvas,
    frontThigh: frontThighCanvas,
    frontShin: frontShinCanvas,
    glow: bakeEmblemGlow(),
  };
}

/** Target sole position (pre-offset source pixels) for one leg at cycle phase `v` (0..1). */
function runFootTarget(spec: RunLegSpec, v: number): Pt {
  const phase = mod(v, 1);
  const stance = HERO.runStanceFraction;
  const hipX = spec.bones.hip.x;

  if (phase < stance) {
    // Stance: the boot is planted on the grass and tracks linearly from the
    // lead landing spot to the trailing push-off spot (constant ground speed).
    const t = phase / stance;
    return { x: hipX + lerp(spec.lead, spec.trail, t), y: spec.groundY };
  }

  // Swing: the foot leaves the grass, folds up under a bent knee (heel kick)
  // and swings forward to the next lead landing. Lift peaks slightly before
  // mid-swing; the easing slows just before touchdown.
  const t = (phase - stance) / (1 - stance);
  const ease = t * t * (3 - 2 * t);
  const lift = Math.sin(Math.PI * Math.pow(t, 0.9));
  return {
    x: hipX + lerp(spec.trail, spec.lead, ease),
    y: spec.groundY - spec.lift * lift,
  };
}

/**
 * Per-frame human-running gait translated onto the four-bone sprite rig:
 *
 * - Stance/swing split: each leg is planted for `runStanceFraction` of the
 *   stride (back touches down at phase 0, front half a stride later) and
 *   swings for the rest; the two flight windows sit between them.
 * - Foot path: a planted sole tracks straight back across the grass, then
 *   lifts into a folded-knee swing arc and eases forward to land.
 * - Two-bone IK: the analytic solver above bends each knee forward as the hip
 *   drops; the swing-leg knee folds hard because the foot target rises toward
 *   the hip.
 * - Centre of mass: the torso/hips bob twice per stride — lowest at
 *   mid-stance (knee flexed under load), highest mid-flight — and never dip
 *   with the old independent sine. The upper body leans forward and sways
 *   gently opposite the driving leg.
 * - Airborne: flows out of the stride on takeoff, drives the front knee up,
 *   tucks across the apex, then both legs reach down and absorb into the run
 *   on landing. Leaning blends into a low slide (lead boot skimming ahead,
 *   trail leg folded under). Everything is IK-driven so modes blend without
 *   angle pops.
 */
interface RunPose {
  backTarget: Pt;
  frontTarget: Pt;
  bodyDrop: number;
  torsoLean: number;
}

/** One frame of the grounded stride at cycle phase `phase` (0..1 per stride). */
function runCyclePose(phase: number): RunPose {
  const u = mod(phase, 1);
  const stance = HERO.runStanceFraction;
  // Lowest at mid-stance (u = stance/2 and stance/2 + 0.5), highest mid-flight.
  const bob = Math.cos(TAU * 2 * (u - stance / 2));
  return {
    backTarget: runFootTarget(BACK_RUN, u),
    frontTarget: runFootTarget(FRONT_RUN, u + 0.5),
    bodyDrop: GAIT_TUNE.bobBase + GAIT_TUNE.bobAmp * bob,
    torsoLean:
      HERO.runLean +
      GAIT_TUNE.leanPulse * bob +
      GAIT_TUNE.torsoSway * Math.sin(TAU * u),
  };
}

function computeHeroGait(p: RenderState['player'], state: RenderState, landSquash = 0): HeroGait {
  const lean = clamp(p.leanProgress, 0, 1);
  // The 1000 m spectator finale keeps the runner's stride alive while the
  // autopilot eases onto the overlook, blending into an upright proud walk.
  const finaleAutopilotRun =
    state.phase === 'victory' && state.finale.running && p.grounded && !p.leaning;
  const running =
    p.grounded && !p.leaning && (state.phase === 'running' || finaleAutopilotRun) && !p.ridingPillar;
  let pose: RunPose;

  if (running) {
    pose = runCyclePose(p.runPhase / TAU);

    if (finaleAutopilotRun) {
      const walk = clamp(state.finale.walkBlend, 0, 1);
      const u = mod(p.runPhase / TAU, 1);
      const bob = Math.cos(TAU * 2 * (u - HERO.runStanceFraction / 2));
      // Proud walk: torso rises upright and the gallop bounce settles.
      pose.bodyDrop -= GAIT_TUNE.bobAmp * bob * walk * 0.62;
      pose.torsoLean = lerp(pose.torsoLean, 0.015, walk);
      pose.torsoLean -= GAIT_TUNE.torsoSway * Math.sin(TAU * u) * walk * 0.5;
    }

    // Touchdown absorption: start from the reaching landing pose and ease into
    // the stride while the knees compress (matches the squash/impact decay).
    const absorb = smoothstep01(clamp(p.landImpact * 2.2, 0, 1));
    if (absorb > 0.001) {
      const landBack = { x: HERO_RIG.backHip.x - 40, y: BACK_RUN.groundY - 8 };
      const landFront = { x: HERO_RIG.frontHip.x + 38, y: FRONT_RUN.groundY - 6 };
      pose.backTarget = {
        x: lerp(pose.backTarget.x, landBack.x, absorb),
        y: lerp(pose.backTarget.y, landBack.y, absorb),
      };
      pose.frontTarget = {
        x: lerp(pose.frontTarget.x, landFront.x, absorb),
        y: lerp(pose.frontTarget.y, landFront.y, absorb),
      };
      pose.bodyDrop += GAIT_TUNE.landDrop * absorb;
      pose.torsoLean = lerp(pose.torsoLean, 0.035, absorb * 0.6);
    }
    // Knee-bend landing squash: drop the hips so both planted knees flex while
    // the 120ms squash envelope recovers.
    if (landSquash > 0.001) {
      pose.bodyDrop += GAIT_TUNE.landSquashDrop * landSquash;
      pose.torsoLean += 0.04 * landSquash;
    }
  } else if (!p.grounded) {
    // Airborne: vy < 0 rising, vy > 0 falling, near zero across the apex.
    const vyN = clamp(-p.vy / 790, -1, 1);
    const rising = smoothstep01(Math.max(0, vyN));
    const falling = smoothstep01(Math.max(0, -vyN));
    const glide = Math.max(0, 1 - rising - falling);

    // Back leg: trails off the toe-off, tucks at the apex, reaches down to land.
    const backRise = { x: HERO_RIG.backHip.x - 52, y: BACK_RUN.groundY - 18 };
    const backGlide = { x: HERO_RIG.backHip.x - 24, y: HERO_RIG.backHip.y + 118 };
    const backFall = { x: HERO_RIG.backHip.x - 40, y: BACK_RUN.groundY - 8 };
    let backTarget = {
      x: rising * backRise.x + glide * backGlide.x + falling * backFall.x,
      y: rising * backRise.y + glide * backGlide.y + falling * backFall.y,
    };

    // Front leg: bold knee drive on the rise, tucked across the apex, reaches down to land.
    const frontRise = { x: HERO_RIG.frontHip.x + 38, y: HERO_RIG.frontHip.y + 104 };
    const frontGlide = { x: HERO_RIG.frontHip.x + 34, y: HERO_RIG.frontHip.y + 108 };
    const frontFall = { x: HERO_RIG.frontHip.x + 38, y: FRONT_RUN.groundY - 6 };
    let frontTarget = {
      x: rising * frontRise.x + glide * frontGlide.x + falling * frontFall.x,
      y: rising * frontRise.y + glide * frontGlide.y + falling * frontFall.y,
    };
    let bodyDrop: number = GAIT_TUNE.airDrop;
    let torsoLean = 0.045 * rising - 0.02 * falling;

    // Takeoff blend: the first airborne frames flow out of the exact stride
    // pose the runner left the grass with, so the launch never pops.
    const launch = clamp(p.takeoffImpact, 0, 1);
    if (launch > 0.001) {
      const start = runCyclePose(p.runPhase / TAU);
      backTarget = {
        x: lerp(backTarget.x, start.backTarget.x, launch),
        y: lerp(backTarget.y, start.backTarget.y, launch),
      };
      frontTarget = {
        x: lerp(frontTarget.x, start.frontTarget.x, launch),
        y: lerp(frontTarget.y, start.frontTarget.y, launch),
      };
      bodyDrop = lerp(bodyDrop, start.bodyDrop, launch);
      torsoLean = lerp(torsoLean, start.torsoLean, launch);
    }
    pose = { backTarget, frontTarget, bodyDrop, torsoLean };
  } else {
    // Grounded but static (impact tumble, resumed frame): balanced ready stance.
    pose = {
      bodyDrop: GAIT_TUNE.readyDrop,
      torsoLean: 0.015,
      backTarget: { x: HERO_RIG.backHip.x + 12, y: BACK_RUN.groundY },
      frontTarget: { x: HERO_RIG.frontHip.x + 28, y: FRONT_RUN.groundY },
    };
  }

  if (p.grounded && lean > 0.001) {
    // Low slide: lead boot skims ahead on the grass, trail leg folds under the hip.
    const slideBack = { x: HERO_RIG.backHip.x - 22, y: BACK_RUN.groundY - 52 };
    const slideFront = { x: HERO_RIG.frontHip.x + 46, y: FRONT_RUN.groundY };
    pose.backTarget = {
      x: lerp(pose.backTarget.x, slideBack.x, lean),
      y: lerp(pose.backTarget.y, slideBack.y, lean),
    };
    pose.frontTarget = {
      x: lerp(pose.frontTarget.x, slideFront.x, lean),
      y: lerp(pose.frontTarget.y, slideFront.y, lean),
    };
    pose.bodyDrop = lerp(pose.bodyDrop, GAIT_TUNE.slideDrop, lean);
    pose.torsoLean = lerp(pose.torsoLean, 0, lean);
  }

  return {
    back: solveLegIK(BACK_BONES, pose.backTarget.x, pose.backTarget.y, pose.bodyDrop),
    front: solveLegIK(FRONT_BONES, pose.frontTarget.x, pose.frontTarget.y, pose.bodyDrop),
    bodyDrop: pose.bodyDrop,
    torsoLean: pose.torsoLean,
  };
}

/** Draws the five pre-baked layers in source-image coordinates. */
function paintHeroRig(
  ctx: CanvasRenderingContext2D,
  rig: HeroRig,
  gait: HeroGait,
  glow: number,
): void {
  const drawLeg = (
    bones: LegBones,
    layer: HTMLCanvasElement,
    angles: LegAngles,
    shin: boolean,
  ) => {
    ctx.save();
    // Hip bobs with the body; the sole target stays planted on the grass.
    ctx.translate(bones.hip.x, bones.hip.y + gait.bodyDrop);
    ctx.rotate(angles.thigh);
    ctx.translate(-bones.hip.x, -bones.hip.y);
    if (shin) {
      // Shin + boot hang from the knee inside the already-rotated thigh frame.
      ctx.translate(bones.knee.x, bones.knee.y);
      ctx.rotate(angles.shin);
      ctx.translate(-bones.knee.x, -bones.knee.y);
    }
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  };

  ctx.save();
  // Plant the rig's sole baseline on the original trim bottom (source y = 561).
  ctx.translate(0, HERO_RIG.groundOffset);

  // Far leg, then near leg: shin first so the thigh's knee disc covers the joint.
  drawLeg(BACK_BONES, rig.backShin, gait.back, true);
  drawLeg(BACK_BONES, rig.backThigh, gait.back, false);
  drawLeg(FRONT_BONES, rig.frontShin, gait.front, true);
  drawLeg(FRONT_BONES, rig.frontThigh, gait.front, false);

  // Torso + arms ride the same bob; the upper body leans from the hips only,
  // so the pelvis/legs stay under the runner while the chest pitches forward.
  ctx.save();
  ctx.translate(0, gait.bodyDrop);
  ctx.translate(HERO_RIG.hipCentre.x, HERO_RIG.hipCentre.y);
  ctx.rotate(gait.torsoLean);
  ctx.translate(-HERO_RIG.hipCentre.x, -HERO_RIG.hipCentre.y);
  ctx.drawImage(rig.torso, 0, 0);

  // Golden emblem pulse (warm halo centred on the chest medallion).
  if (glow > 0.01 && rig.glow) {
    const ex = HERO_RIG.emblem.x;
    const ey = HERO_RIG.emblem.y;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= clamp(glow, 0, 1);
    ctx.drawImage(rig.glow, ex - EMBLEM_GLOW_RADIUS, ey - EMBLEM_GLOW_RADIUS);
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();
}

/** Deterministic wind streaks trailing the runner (screen-space, behind the hero). */
const RUN_STREAKS = [
  { lift: 0.8, length: 34, period: 0.52, phase: 0.05, alpha: 0.34, width: 2.0, warm: false },
  { lift: 0.62, length: 54, period: 0.64, phase: 0.38, alpha: 0.26, width: 2.4, warm: true },
  { lift: 0.46, length: 28, period: 0.44, phase: 0.66, alpha: 0.24, width: 1.8, warm: false },
  { lift: 0.31, length: 46, period: 0.58, phase: 0.86, alpha: 0.26, width: 2.2, warm: false },
  { lift: 0.12, length: 40, period: 0.48, phase: 0.22, alpha: 0.3, width: 2.0, warm: false },
  { lift: 0.035, length: 26, period: 0.38, phase: 0.52, alpha: 0.34, width: 2.0, warm: true },
] as const;

function paintRunWind(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  elevation: number,
  timeSeconds: number,
): void {
  const p = state.player;
  const lean = clamp(p.leanProgress, 0, 1);
  // Lightest mid-air, strongest while sliding low under an eagle.
  const intensity = !p.grounded ? 0.55 : lean > 0.2 ? 1.25 : 1;
  const baseY = m.groundTop + 8;
  const travel = m.heroWidth * 2.1;
  ctx.save();
  ctx.lineCap = 'round';
  for (const streak of RUN_STREAKS) {
    const u = mod(timeSeconds / streak.period + streak.phase, 1);
    const fade = Math.sin(Math.PI * u);
    if (fade <= 0.02) continue;
    const x = m.heroX - 14 - u * travel;
    const y = baseY - elevation * (0.2 + streak.lift * 0.5) - m.heroHeight * streak.lift;
    ctx.globalAlpha = fade * streak.alpha * intensity;
    ctx.strokeStyle = streak.warm ? '#FDE68A' : '#FFFDF5';
    ctx.lineWidth = streak.width * (0.7 + fade * 0.5);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + streak.length * (0.55 + fade * 0.45), y);
    ctx.stroke();
  }
  ctx.restore();
}

interface SlipstreamArc {
  color: string;
  core: string;
  width: number;
  speed: number;
  phase: number;
  span: number;
  alpha: number;
  pts: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
}

/** Curved indigo/gold arcs relative to (heroX, leaned silhouette top). */
const LEAN_SLIPSTREAM_ARCS: readonly SlipstreamArc[] = [
  {
    color: '#4F46E5',
    core: '#A5B4FC',
    width: 2.5,
    speed: 1.75,
    phase: 0.02,
    span: 0.5,
    alpha: 0.88,
    pts: [[-58, 26], [-26, -16], [28, -21], [78, 8]],
  },
  {
    color: '#F59E0B',
    core: '#FDE68A',
    width: 2.4,
    speed: 1.5,
    phase: 0.34,
    span: 0.46,
    alpha: 0.9,
    pts: [[-66, 42], [-30, 2], [16, -5], [68, 22]],
  },
  {
    color: '#4F46E5',
    core: '#C7D2FE',
    width: 2.1,
    speed: 2.05,
    phase: 0.58,
    span: 0.44,
    alpha: 0.74,
    pts: [[-44, 8], [-8, -28], [38, -27], [86, 1]],
  },
  {
    color: '#F59E0B',
    core: '#FEF3C7',
    width: 1.9,
    speed: 1.9,
    phase: 0.78,
    span: 0.52,
    alpha: 0.78,
    pts: [[-70, 36], [-18, 12], [38, 18], [86, 30]],
  },
];

const ARC_BUF_X = new Float32Array(13);
const ARC_BUF_Y = new Float32Array(13);

/**
 * Sleek Electric Indigo & Warm Amber-Gold aerodynamic slipstream arcs flowing
 * smoothly over the Markhor's lowered back and horns while power-sliding.
 */
function paintLeanSlipstream(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  feetY: number,
  timeSeconds: number,
  lean: number,
): void {
  if (state.phase !== 'running' || lean <= 0.02) return;
  const bodyTop = feetY - lerp(m.heroHeight, 53, lean);
  const cx = m.heroX;
  const steps = 12;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const arc of LEAN_SLIPSTREAM_ARCS) {
    const cycle = mod(timeSeconds * arc.speed + arc.phase, 1);
    const fade = Math.sin(Math.PI * cycle);
    if (fade <= 0.03) continue;
    const head = cycle;
    const tail = Math.max(0, cycle - arc.span);
    for (let i = 0; i <= steps; i += 1) {
      const t = lerp(tail, head, i / steps);
      const u = 1 - t;
      const b0 = u * u * u;
      const b1 = 3 * u * u * t;
      const b2 = 3 * u * t * t;
      const b3 = t * t * t;
      ARC_BUF_X[i] = cx + arc.pts[0][0] * b0 + arc.pts[1][0] * b1 + arc.pts[2][0] * b2 + arc.pts[3][0] * b3;
      ARC_BUF_Y[i] =
        bodyTop + arc.pts[0][1] * b0 + arc.pts[1][1] * b1 + arc.pts[2][1] * b2 + arc.pts[3][1] * b3;
    }
    const drawPath = () => {
      ctx.beginPath();
      ctx.moveTo(ARC_BUF_X[0], ARC_BUF_Y[0]);
      for (let i = 1; i <= steps; i += 1) ctx.lineTo(ARC_BUF_X[i], ARC_BUF_Y[i]);
      ctx.stroke();
    };
    // Soft wide halo, crisp coloured arc, then thin pale core.
    ctx.globalAlpha = fade * arc.alpha * lean * 0.26;
    ctx.strokeStyle = arc.color;
    ctx.lineWidth = arc.width * 2.9;
    drawPath();
    ctx.globalAlpha = fade * arc.alpha * lean;
    ctx.strokeStyle = arc.color;
    ctx.lineWidth = arc.width;
    drawPath();
    ctx.globalAlpha = fade * arc.alpha * lean * 0.8;
    ctx.strokeStyle = arc.core;
    ctx.lineWidth = Math.max(1, arc.width * 0.42);
    drawPath();
  }
  ctx.restore();
}

/** Expanding two-tone shockwave ring + soft dust halo on the grass line. */
function paintGroundShockRing(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  impact: number,
  kind: 'takeoff' | 'landing',
): void {
  if (impact <= 0.02) return;
  const t = clamp(1 - impact, 0, 1);
  const ease = 1 - (1 - t) * (1 - t);
  const fade = Math.pow(clamp(impact, 0, 1), 1.1);
  const rx = m.heroWidth * (0.3 + ease * (kind === 'takeoff' ? 0.62 : 0.52));
  const ry = 3 + ease * 4.6;
  const x = kind === 'takeoff' ? m.heroX - 3 : m.heroX;
  const y = m.groundTop + 8;
  ctx.save();
  ctx.globalAlpha = fade * 0.4;
  ctx.fillStyle = kind === 'takeoff' ? 'rgba(244, 232, 210, 0.6)' : 'rgba(214, 178, 132, 0.6)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 0.88, ry * 0.72, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = fade * 0.85;
  ctx.strokeStyle = kind === 'takeoff' ? '#FFF7D6' : '#FDE68A';
  ctx.lineWidth = 2.6 - ease * 0.9;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = fade * 0.6;
  ctx.strokeStyle = '#FFFDF5';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 0.74, ry * 0.74, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws the Markhor at its fixed screen x with its feet at the interpolated
 * elevation. Motion stack: wind + launch/landing shock rings → contact shadow
 * → squash/stretch → airborne pitch → spring power-slide (with 15%/8% ghost
 * trails and indigo/gold slipstream arcs) → hit tumble. With the sprite rig
 * loaded the legs stride and plant independently; otherwise the vector
 * fallback keeps its simple bounce.
 */
function drawHeroFrame(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  heroImage: HTMLImageElement | null,
  rig: HeroRig | null,
  elevation: number,
  timeSeconds: number,
  reducedMotion: boolean,
  landSquash: number,
  cameraX: number,
  ground: GroundPalette,
  masterAlpha = 1,
): void {
  const p = state.player;
  const lean = clamp(p.leanProgress, 0, 1);
  const feetY = m.groundTop + 8 - elevation;
  const spriteImage = hasSprite(heroImage) ? heroImage : null;
  const useRig = rig !== null && spriteImage !== null;
  const riding = p.ridingPillar;
  const finaleAutopilot =
    state.phase === 'victory' && (state.finale.running || state.finale.speedFactor > 0.01);
  const onRun = p.grounded && (state.phase === 'running' || finaleAutopilot) && !riding;
  const running = onRun && !p.leaning;
  const windActive =
    state.phase === 'running' || (finaleAutopilot && state.finale.speedFactor > 0.2 && masterAlpha > 0.5);

  // Run wind streaks and the landing shock ring sit behind the runner.
  if (!reducedMotion && windActive && !riding) {
    paintRunWind(ctx, m, state, elevation, timeSeconds);
  }
  // Expanding shockwave dust rings on launch and touchdown.
  paintGroundShockRing(ctx, m, p.takeoffImpact, 'takeoff');
  paintGroundShockRing(ctx, m, p.landImpact, 'landing');

  // Lean-aware gait: two-bone leg IK, planted soles, knee-bent swing and a
  // stride-synced gallop bounce/lean. Computed before the transform so both
  // the rig and the vector/sprite fallback share the same pose.
  const gait = computeHeroGait(p, state, landSquash);

  // Airborne pitch: snaps to the -0.20 rad upward launch tilt leaving the
  // ground, levels smoothly to 0 rad across the apex hang-time, and pitches
  // softly downward (+0.15 rad) while reaching for the landing.
  let airTilt = 0;
  if (!p.grounded) {
    const band = 260;
    if (p.vy < 0) {
      airTilt = lerp(
        HERO_MOTION.apexTilt,
        HERO_MOTION.launchTilt,
        smoothstep01(-p.vy / band),
      );
    } else {
      airTilt = lerp(HERO_MOTION.apexTilt, HERO.airFallTilt, smoothstep01(p.vy / band));
    }
  }

  // Athletic power-slide: pitch smoothly forward (+0.55 rad ≈ +31.5°), compress
  // vertically to 0.54 and stretch slightly to 1.12 anchored at the hooves
  // (groundY). Silhouette top stays ≈52.7px — matching the fair 52px hitbox.
  const leanRot = lean * HERO_MOTION.leanTilt;
  const leanScaleY = lerp(1, HERO_MOTION.leanScaleY, lean);
  const leanScaleX = lerp(1, HERO_MOTION.leanScaleX, lean);
  // The rig leans its torso internally from the hips; the sprite fallback leans as a whole.
  const tilt = p.hitTilt + airTilt + leanRot + (useRig ? 0 : gait.torsoLean);

  // Squash & stretch about the hooves:
  // - Takeoff: a brief squash (first ~2 frames), then an upward stretch that
  //   eases back to a level silhouette through the apex hang-time.
  // - Landing: knee-bend squash to scaleY 0.84, recovering over 120ms.
  let squashX = 1;
  let squashY = 1;
  if (!p.grounded) {
    const launchT = 1 - clamp(p.takeoffImpact, 0, 1); // 0 at launch → 1 after ~0.24s
    const takeoffSquash = clamp(1 - launchT / 0.16, 0, 1);
    const rise = clamp(-p.vy / 320, 0, 1); // 1 while rising fast → 0 at apex
    const stretch =
      clamp(-p.vy / 7200, 0, 0.08) +
      clamp(launchT / 0.35, 0, 1) * 0.06 * rise;
    const net = stretch * (1 - takeoffSquash) - takeoffSquash * 0.1;
    squashX = 1 - net * 0.58;
    squashY = 1 + net;
  } else if (landSquash > 0) {
    const amount = (1 - HERO_MOTION.landSquashScaleY) * landSquash;
    squashX = 1 + amount * 0.68;
    squashY = 1 - amount;
  }

  // Dynamic contact shadow beneath the hooves: shrinks and fades as the
  // Markhor climbs, and subtly pulses with the grounded gallop bounce. Over an
  // open gap the shadow rides the rising block instead of floating in the void.
  const heroWorldX = cameraX + m.heroX;
  const overOpenGap = state.gaps.some(
    (gap) => gap.pillarState !== 'locked' && heroWorldX > gap.x && heroWorldX < gap.x + gap.width,
  );
  const shadowY = m.groundTop + 8 - Math.min(0, elevation);
  const lift = clamp(1 - Math.max(0, elevation) / 340, 0.22, 1);
  const stridePulse = p.grounded && running ? 1 + 0.06 * Math.sin(p.runPhase * 2) : 1;
  if (riding || !overOpenGap) {
    drawContactShadow(
      ctx,
      m.heroX - m.heroWidth * 0.06,
      shadowY,
      m.heroWidth * 0.46 * lift * stridePulse * (1 + lean * 0.1),
      Math.max(3.4, m.heroHeight * 0.05) * lift,
      0.34 * lift * masterAlpha,
    );
  }
  if (!riding && !overOpenGap) {
    drawBaseTufts(ctx, m.heroX, m.heroWidth * 0.58, m.groundTop, 31, ground);
  }

  // Exact standing size (80×96 CSS px) regardless of source trim aspect ratio.
  const scaleX = m.heroWidth / HERO_SPRITE.trimWidth;
  const scaleY = m.heroHeight / HERO_SPRITE.trimHeight;
  const anchorX = m.heroX;
  // The rig plants its own soles; the flat fallback bounces by the same body drop.
  const anchorY = feetY + (useRig ? 0 : gait.bodyDrop * scaleY);
  const baseAlpha = (1 - clamp(state.hitProgress * 0.3, 0, 0.3)) * masterAlpha;
  const glowBase = reducedMotion
    ? 0
    : running
      ? 0.34 + 0.16 * Math.sin(timeSeconds * 6.2)
      : lean > 0.05
        ? 0.45 * lean
        : 0;
  const glow = state.phase === 'victory' ? glowBase * clamp(state.finale.speedFactor, 0, 1) : glowBase;

  const paintBody = (alpha: number, offsetX: number, offsetY: number, bodyGlow: number) => {
    ctx.save();
    ctx.globalAlpha = baseAlpha * alpha;
    ctx.translate(anchorX + offsetX, anchorY + offsetY);
    ctx.rotate(tilt);
    ctx.scale(squashX * leanScaleX, leanScaleY * squashY);
    if (useRig && rig) {
      // Scale source pixels directly to exact 80×96 standing bounds, hoof-anchored.
      ctx.scale(scaleX, scaleY);
      ctx.translate(
        -(HERO_SPRITE.trimX + HERO_SPRITE.trimWidth / 2),
        -(HERO_SPRITE.trimY + HERO_SPRITE.trimHeight),
      );
      paintHeroRig(ctx, rig, gait, bodyGlow);
    } else if (spriteImage) {
      ctx.drawImage(
        spriteImage,
        HERO_SPRITE.trimX,
        HERO_SPRITE.trimY,
        HERO_SPRITE.trimWidth,
        HERO_SPRITE.trimHeight,
        -m.heroWidth / 2,
        -m.heroHeight,
        m.heroWidth,
        m.heroHeight,
      );
    } else {
      drawMarkhorFallback(ctx, 0, 0, m.heroHeight);
    }
    ctx.restore();
  };

  // Afterimage motion ghosts (off for reduced motion): two faint fading
  // silhouette trails at 15% and 8% opacity behind a power-slide, or trailing
  // upward behind a fast-fall slide.
  const ghostLean = p.grounded ? lean : 0;
  const ghostFall = !p.grounded && p.fastFalling ? clamp(p.vy / 620, 0, 1) : 0;
  if (!reducedMotion && spriteImage) {
    if (ghostLean > 0.08 && ghostLean >= ghostFall) {
      paintBody(0.08 * ghostLean, -34 * ghostLean, 0, 0);
      paintBody(0.15 * ghostLean, -17 * ghostLean, 0, 0);
    } else if (ghostFall > 0.08) {
      paintBody(0.08 * ghostFall, -5 * ghostFall, -30 * ghostFall, 0);
      paintBody(0.15 * ghostFall, -2.5 * ghostFall, -15 * ghostFall, 0);
    }
  }
  paintBody(1, 0, 0, useRig ? glow : 0);

  // Aerodynamic slipstream arcs sweeping over the lowered back and horns.
  if (!reducedMotion && p.grounded && lean > 0.02 && state.phase === 'running') {
    paintLeanSlipstream(ctx, m, state, feetY, timeSeconds, lean);
  }
}

/* ------------------------------------------------------------------ */
/* Layer 4 — Cacti, incoming eagles & warning indicator                */
/* ------------------------------------------------------------------ */

interface CactusArm {
  side: -1 | 1;
  joinY: number;
  armX: number;
  topY: number;
  width: number;
}

function drawCactusFlower(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  variant: 0 | 1,
): void {
  const petals = variant === 0 ? ['#FDA4AF', '#FB7185', '#F43F5E'] : ['#FEF3C7', '#FDE68A', '#FBBF24'];
  const petalEdge = variant === 0 ? '#9F1239' : '#B45309';
  const centerOuter = variant === 0 ? PALETTE.reward : '#F97316';

  ctx.save();
  ctx.translate(cx, cy);

  // Shadowed sepals / leaves beneath the bloom.
  ctx.fillStyle = '#245C37';
  ctx.beginPath();
  ctx.ellipse(0, 4, 9.5, 4.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(141, 198, 93, 0.5)';
  ctx.beginPath();
  ctx.ellipse(-2.2, 3.2, 5.2, 2.1, -0.15, 0, TAU);
  ctx.fill();

  // Back ring of petals, deeper in shadow.
  for (let i = 0; i < 5; i++) {
    const a = ((i + 0.5) / 5) * TAU - Math.PI / 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = petals[2];
    ctx.beginPath();
    ctx.ellipse(0, -6.6, 3.7, 6.2, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Front petals: sunlit left/top gradient, bright rim, deep right edge.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - Math.PI / 2;
    ctx.save();
    ctx.rotate(a);
    const grad = ctx.createLinearGradient(-4, -13, 4, -1);
    grad.addColorStop(0, petals[0]);
    grad.addColorStop(0.55, petals[1]);
    grad.addColorStop(1, petals[2]);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, -7, 4.6, 7.4, 0, 0, TAU);
    ctx.fill();

    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2.6, -11.8);
    ctx.quadraticCurveTo(-4.2, -7.5, -2.8, -3.6);
    ctx.stroke();

    ctx.save();
    ctx.globalAlpha *= 0.45;
    ctx.strokeStyle = petalEdge;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(2.7, -11.4);
    ctx.quadraticCurveTo(4.1, -7.3, 2.8, -3.4);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  // Warm radial center disc with stamen glints.
  const centerGrad = ctx.createRadialGradient(-1.4, -1.5, 0.5, 0, 0, 4.2);
  centerGrad.addColorStop(0, '#FEF3C7');
  centerGrad.addColorStop(0.55, '#FCD34D');
  centerGrad.addColorStop(1, centerOuter);
  ctx.fillStyle = centerGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 3.9, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.arc(-1.3, -1.4, 1.25, 0, TAU);
  ctx.fill();
  ctx.fillStyle = variant === 0 ? '#B45309' : '#9A3412';
  for (const [sx, sy] of [
    [1.1, 0.7],
    [0.3, 2.0],
    [-0.8, 1.6],
    [1.7, -0.9],
  ] as const) {
    ctx.beginPath();
    ctx.arc(sx, sy, 0.55, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Shaded, sun-rimmed flower bud perched on an arm tip. */
function drawCactusBud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  variant: 0 | 1,
  size = 1,
): void {
  const grad = ctx.createLinearGradient(-4, -6, 4, 6);
  if (variant === 0) {
    grad.addColorStop(0, '#FDA4AF');
    grad.addColorStop(0.55, '#FB7185');
    grad.addColorStop(1, '#9F1239');
  } else {
    grad.addColorStop(0, '#FEF3C7');
    grad.addColorStop(0.55, '#FBBF24');
    grad.addColorStop(1, '#B45309');
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size, size);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.3, 6.6, 0.12, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#2E6B3D';
  ctx.beginPath();
  ctx.ellipse(0, 5.4, 3.6, 2.1, 0.1, 0, TAU);
  ctx.fill();

  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.65)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2.8, -3.8);
  ctx.quadraticCurveTo(-3.8, 0, -2.2, 3.4);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(20, 30, 16, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(2.7, -3.4);
  ctx.quadraticCurveTo(3.8, 0.2, 2.0, 3.8);
  ctx.stroke();
  ctx.restore();
}

function drawCactus(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  width: number,
  height: number,
  variant: 0 | 1,
): void {
  // Exact rendered bounding box: `width` × `height` (44×72 CSS px) for both variants.
  const spanX = variant === 0 ? 158 : 137;
  const sX = width / spanX;
  const sY = height / 217;
  const outline = '#173D28';
  const spineLight = 'rgba(255, 250, 220, 0.9)';
  const spineShade = 'rgba(214, 206, 166, 0.55)';
  const deepShade = 'rgba(8, 34, 22, 0.58)';
  const trunkW = variant === 0 ? 46 : 42;
  const half = trunkW / 2;
  const trunkTop = -200;

  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(sX, sY);

  // Sunlit from the left: bright rim → mid green → deep right-side shading.
  const bodyGrad = ctx.createLinearGradient(-half - 6, 0, half + 6, 0);
  bodyGrad.addColorStop(0, '#7ACB5C');
  bodyGrad.addColorStop(0.16, '#58AE4E');
  bodyGrad.addColorStop(0.42, '#3F9147');
  bodyGrad.addColorStop(0.68, '#2F763D');
  bodyGrad.addColorStop(0.88, '#1E5632');
  bodyGrad.addColorStop(1, '#133D25');

  const arms: readonly CactusArm[] =
    variant === 0
      ? [
          { side: -1, joinY: -98, armX: -62, topY: -142, width: 24 },
          { side: 1, joinY: -72, armX: 66, topY: -122, width: 25 },
        ]
      : [
          { side: -1, joinY: -78, armX: -52, topY: -120, width: 23 },
          { side: 1, joinY: -92, armX: 56, topY: -150, width: 24 },
        ];

  // Arms (stroked tubes with rounded caps).
  for (const arm of arms) {
    const sgn = arm.side;
    const startX = sgn * half * 0.35;
    const trace = (ox: number) => {
      ctx.beginPath();
      ctx.moveTo(startX + ox, arm.joinY);
      ctx.bezierCurveTo(
        sgn * Math.abs(arm.armX) * 0.55 + ox,
        arm.joinY + 3,
        sgn * arm.armX + ox,
        arm.joinY - 5,
        sgn * arm.armX + ox,
        arm.joinY - 30,
      );
      ctx.lineTo(sgn * arm.armX + ox, arm.topY + Math.abs(ox) * 0.5);
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = outline;
    ctx.lineWidth = arm.width + 5.5;
    trace(0);
    ctx.stroke();
    ctx.strokeStyle = bodyGrad;
    ctx.lineWidth = arm.width;
    trace(0);
    ctx.stroke();
    // Deep right-side core shadow.
    ctx.strokeStyle = 'rgba(9, 37, 24, 0.4)';
    ctx.lineWidth = arm.width * 0.26;
    trace(5.4);
    ctx.stroke();
    // Sunlit rim highlight on the left edge.
    ctx.strokeStyle = 'rgba(214, 250, 170, 0.68)';
    ctx.lineWidth = 3.2;
    trace(-5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 230, 0.5)';
    ctx.lineWidth = 1.1;
    trace(-6.2);
    ctx.stroke();

    // Rounded tip highlight.
    const tipX = sgn * arm.armX;
    ctx.fillStyle = 'rgba(214, 250, 172, 0.5)';
    ctx.beginPath();
    ctx.ellipse(tipX - 2.4, arm.topY - 0.4, arm.width * 0.2, arm.width * 0.26, 0, 0, TAU);
    ctx.fill();

    // Spines along the outer edge (brighter on the sunlit left, softer right).
    const outerX = sgn * arm.armX + sgn * (arm.width / 2);
    ctx.strokeStyle = sgn < 0 ? spineLight : spineShade;
    ctx.lineWidth = 1.4;
    for (let y = arm.topY + 22; y < arm.joinY - 26; y += 15) {
      ctx.beginPath();
      ctx.moveTo(outerX, y);
      ctx.lineTo(outerX + sgn * 4.5, y - 1.5);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(sgn * arm.armX, arm.topY - arm.width / 2);
    ctx.lineTo(sgn * arm.armX + sgn * 1.5, arm.topY - arm.width / 2 - 4);
    ctx.stroke();
  }

  // Main trunk.
  const trunk = new Path2D();
  trunk.moveTo(-half, 8);
  trunk.lineTo(-half, trunkTop + half);
  trunk.arc(0, trunkTop + half, half, Math.PI, 0);
  trunk.lineTo(half, 8);
  trunk.closePath();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke(trunk);
  ctx.fillStyle = bodyGrad;
  ctx.fill(trunk);

  // Ribs, rim light and deep right-side shading clipped inside the trunk.
  ctx.save();
  ctx.clip(trunk);

  // Broad deep shade across the right flank.
  const rightShade = ctx.createLinearGradient(-half * 0.1, 0, half + 2, 0);
  rightShade.addColorStop(0, 'rgba(8, 34, 22, 0)');
  rightShade.addColorStop(0.55, 'rgba(8, 34, 22, 0.26)');
  rightShade.addColorStop(1, deepShade);
  ctx.fillStyle = rightShade;
  ctx.fillRect(-half, trunkTop - 2, trunkW, -trunkTop + 12);

  // Warm sunlit rim hugging the left silhouette.
  const leftRim = ctx.createLinearGradient(-half, 0, -half * 0.35, 0);
  leftRim.addColorStop(0, 'rgba(236, 255, 196, 0.62)');
  leftRim.addColorStop(0.45, 'rgba(190, 240, 150, 0.24)');
  leftRim.addColorStop(1, 'rgba(190, 240, 150, 0)');
  ctx.fillStyle = leftRim;
  ctx.fillRect(-half, trunkTop - 2, half * 0.65, -trunkTop + 12);

  // Soft top-left sun kiss on the crown.
  const crownGlow = ctx.createRadialGradient(
    -half * 0.38,
    trunkTop + half * 0.72,
    1,
    -half * 0.38,
    trunkTop + half * 0.72,
    half * 0.95,
  );
  crownGlow.addColorStop(0, 'rgba(240, 255, 206, 0.5)');
  crownGlow.addColorStop(1, 'rgba(240, 255, 206, 0)');
  ctx.fillStyle = crownGlow;
  ctx.fillRect(-half, trunkTop - 2, trunkW, half * 1.5);

  const ribs: ReadonlyArray<readonly [number, string, number]> = [
    [-half * 0.62, 'rgba(214, 246, 176, 0.62)', 3.6],
    [-half * 0.22, 'rgba(24, 72, 38, 0.34)', 2.4],
    [half * 0.18, 'rgba(190, 232, 156, 0.26)', 2.6],
    [half * 0.58, 'rgba(8, 38, 24, 0.5)', 2.8],
  ];
  for (const [rx, color, width] of ribs) {
    ctx.beginPath();
    ctx.moveTo(rx, 8);
    ctx.quadraticCurveTo(rx + (rx / half) * 2.5, -90, rx, trunkTop - 6);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  const baseShade = ctx.createLinearGradient(0, -46, 0, 8);
  baseShade.addColorStop(0, 'rgba(16, 48, 26, 0)');
  baseShade.addColorStop(1, 'rgba(16, 48, 26, 0.42)');
  ctx.fillStyle = baseShade;
  ctx.fillRect(-half, -46, trunkW, 54);
  ctx.restore();

  // Spines along the trunk: bright on the sunlit left, subdued on the shaded right.
  ctx.lineWidth = 1.4;
  for (let y = trunkTop + half + 8; y < 2; y += 15) {
    for (const side of [-1, 1] as const) {
      const jitter = ((y * 7 + side * 13) % 5) * 0.5;
      ctx.strokeStyle = side < 0 ? spineLight : spineShade;
      ctx.beginPath();
      ctx.moveTo(side * (half + 1), y + jitter);
      ctx.lineTo(side * (half + 5.5), y - 1.5 + jitter);
      ctx.stroke();
    }
  }
  for (let y = trunkTop + half + 14; y < -4; y += 19) {
    for (const rx of [-half * 0.62, half * 0.18]) {
      ctx.fillStyle = rx < 0 ? 'rgba(255, 250, 220, 0.68)' : 'rgba(236, 226, 184, 0.42)';
      ctx.beginPath();
      ctx.arc(rx, y, 1.1, 0, TAU);
      ctx.fill();
    }
  }

  // Blooming crown flower + buds on both arm tips.
  drawCactusFlower(ctx, 0, trunkTop - 3, variant);
  const [armA, armB] = arms;
  const taller = armA.topY <= armB.topY ? armA : armB;
  const shorter = taller === armA ? armB : armA;
  drawCactusBud(ctx, taller.side * taller.armX, taller.topY - 3.5, variant, 0.95);
  drawCactusBud(ctx, shorter.side * shorter.armX, shorter.topY - 2.5, variant, 0.68);

  ctx.restore();
}

/** Draws every cactus currently inside (or just outside) the viewport. */
function drawCactiFrame(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  cameraX: number,
  ground: GroundPalette,
  timeSeconds = 0,
  reducedMotion = false,
): void {
  const baseY = m.groundTop + 8;
  for (const cactus of state.cacti) {
    const x = cactus.x - cameraX;
    const reach = cactus.width * 0.5 + 30;
    if (x < -reach || x > m.width + reach) continue;

    // Ground contact shadow: broad pool offset away from the sun plus a tight
    // darker core directly under the trunk base.
    drawContactShadow(
      ctx,
      x + cactus.width * 0.08,
      baseY + 1,
      cactus.width * 0.48,
      Math.max(4.2, cactus.height * 0.052),
      0.24,
    );
    drawContactShadow(
      ctx,
      x,
      baseY - 1,
      cactus.width * 0.3,
      Math.max(3.6, cactus.height * 0.04),
      0.28,
    );

    // Ceremonial 3D-shaded summit cactus at ~1030 m: a warm golden aura and
    // crown glints lift it out of the landscape as the leap's focal point.
    if (cactus.summit) {
      const auraX = x;
      const auraY = baseY - cactus.height * 0.56;
      const auraR = cactus.width * 2.3;
      const pulse = reducedMotion ? 0.86 : 0.82 + 0.18 * Math.sin(timeSeconds * 1.9);
      const aura = ctx.createRadialGradient(auraX, auraY, 4, auraX, auraY, auraR);
      aura.addColorStop(0, `rgba(254, 243, 199, ${(0.6 * pulse).toFixed(3)})`);
      aura.addColorStop(0.42, `rgba(251, 191, 36, ${(0.32 * pulse).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(auraX, auraY, auraR, 0, TAU);
      ctx.fill();
    }

    drawCactus(ctx, x, baseY, cactus.width, cactus.height, cactus.variant);
    drawBaseTufts(ctx, x, cactus.width * 0.55, m.groundTop, cactus.variant === 0 ? 51 : 87, ground);

    if (cactus.summit) {
      // Four-point golden crown glints twinkling around the summit cactus.
      const glints: ReadonlyArray<readonly [number, number, number, number]> = [
        [-18, -0.86, 5.4, 0.2],
        [16, -0.62, 4.2, 1.7],
        [4, -0.98, 3.6, 3.1],
        [-6, -0.34, 3.1, 4.6],
      ];
      ctx.save();
      ctx.fillStyle = '#FFF7D6';
      for (const [gx, gyRatio, size, phase] of glints) {
        const twinkle = reducedMotion ? 0.68 : 0.5 + 0.5 * Math.sin(timeSeconds * 2.6 + phase);
        if (twinkle <= 0.05) continue;
        const px = x + gx;
        const py = baseY + gyRatio * cactus.height;
        const r = size * (0.65 + 0.35 * twinkle);
        ctx.globalAlpha = twinkle * 0.9;
        ctx.beginPath();
        ctx.moveTo(px, py - r * 1.9);
        ctx.quadraticCurveTo(px + r * 0.22, py - r * 0.22, px + r * 1.9, py);
        ctx.quadraticCurveTo(px + r * 0.22, py + r * 0.22, px, py + r * 1.9);
        ctx.quadraticCurveTo(px - r * 0.22, py + r * 0.22, px - r * 1.9, py);
        ctx.quadraticCurveTo(px - r * 0.22, py - r * 0.22, px, py - r * 1.9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

/** Clean vector eagle used until (or instead of) the sprite loading. Faces left. */
function drawBirdFallback(
  ctx: CanvasRenderingContext2D,
  width: number,
  wingPhase: number,
): void {
  const s = width / 120;
  ctx.save();
  // Mirrored so the fallback eagle also flies left toward the Markhor.
  ctx.scale(-s, s);

  // Tail.
  ctx.fillStyle = '#BE123C';
  ctx.beginPath();
  ctx.moveTo(-24, 0);
  ctx.lineTo(-56, -10);
  ctx.lineTo(-48, 2);
  ctx.lineTo(-58, 12);
  ctx.lineTo(-22, 9);
  ctx.closePath();
  ctx.fill();

  // Far wing.
  const farWing = Math.sin(wingPhase) * 0.12;
  ctx.save();
  ctx.translate(2, -6);
  ctx.rotate(-0.2 + farWing);
  ctx.fillStyle = '#9F1239';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-4, -28, 14, -42, 34, -34);
  ctx.bezierCurveTo(24, -22, 12, -10, 0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Body.
  const bodyGrad = ctx.createLinearGradient(0, -16, 0, 16);
  bodyGrad.addColorStop(0, '#FB7185');
  bodyGrad.addColorStop(0.55, PALETTE.hazard);
  bodyGrad.addColorStop(1, '#BE123C');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(-4, 1, 30, 16, -0.05, 0, TAU);
  ctx.fill();

  // Head.
  ctx.fillStyle = '#FB7185';
  ctx.beginPath();
  ctx.arc(21, -8, 13, 0, TAU);
  ctx.fill();

  // Beak.
  ctx.fillStyle = PALETTE.rewardBright;
  ctx.beginPath();
  ctx.moveTo(32, -11);
  ctx.lineTo(47, -5);
  ctx.lineTo(32, -2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.reward;
  ctx.beginPath();
  ctx.moveTo(32, -5);
  ctx.lineTo(44, -5);
  ctx.lineTo(32, -1);
  ctx.closePath();
  ctx.fill();

  // Near wing.
  ctx.save();
  ctx.translate(-4, -5);
  ctx.rotate(0.05 + farWing * 1.4);
  const wingGrad = ctx.createLinearGradient(-10, -34, 22, -4);
  wingGrad.addColorStop(0, '#E11D48');
  wingGrad.addColorStop(1, '#9F1239');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-10, 2);
  ctx.bezierCurveTo(-16, -24, -2, -44, 24, -38);
  ctx.bezierCurveTo(16, -24, 8, -10, 4, 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 228, 230, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-4, -6);
  ctx.quadraticCurveTo(2, -24, 16, -32);
  ctx.stroke();
  ctx.restore();

  // Eye.
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.arc(25, -11, 3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(26, -12, 1.1, 0, TAU);
  ctx.fill();

  // Breast highlight.
  ctx.fillStyle = 'rgba(255, 241, 242, 0.32)';
  ctx.beginPath();
  ctx.ellipse(8, 7, 15, 6, 0.15, 0, TAU);
  ctx.fill();

  ctx.restore();
}

/** Soft translucent wind-stream streaks trailing behind a flying eagle. */
function paintEagleWind(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  width: number,
  time: number,
  phase: number,
): void {
  const streaks = [
    { dy: -0.2, len: 0.38, delay: 0.05, speed: 3.4, alpha: 0.3, line: 2.0, warm: true },
    { dy: -0.06, len: 0.5, delay: 0.34, speed: 4.1, alpha: 0.24, line: 1.8, warm: false },
    { dy: 0.12, len: 0.42, delay: 0.62, speed: 3.0, alpha: 0.22, line: 1.7, warm: false },
    { dy: 0.27, len: 0.3, delay: 0.86, speed: 3.8, alpha: 0.18, line: 1.5, warm: true },
  ] as const;

  ctx.save();
  ctx.lineCap = 'round';
  for (const streak of streaks) {
    const u = mod(time * streak.speed + phase + streak.delay, 1);
    const fade = Math.sin(Math.PI * u);
    if (fade <= 0.03) continue;
    const tailX = centerX + width * (0.18 + u * 0.5);
    const length = width * streak.len * (0.55 + fade * 0.45);
    const y = centerY + width * streak.dy;
    ctx.globalAlpha = fade * streak.alpha;
    ctx.strokeStyle = streak.warm ? '#FDE68A' : '#FFFDF5';
    ctx.lineWidth = streak.line * (0.75 + fade * 0.4);
    ctx.beginPath();
    ctx.moveTo(tailX, y);
    ctx.lineTo(tailX + length, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Vertical screen-space centre of an eagle whose lowest pixel sits `clearance`
 * px above the grass (the Markhor's feet line). Uses the rotated level-flight
 * extent for the supplied sprite, or the fallback extent for the vector eagle.
 * Shared by the eagle sprite, its shadow and the warning pill.
 */
function eagleCenterY(m: SceneMetrics, clearance: number, sprite: boolean): number {
  const extent = sprite ? EAGLE_VISUAL.bottomExtentRatio : EAGLE_VISUAL.fallbackBottomExtentRatio;
  return m.groundTop + 8 - clearance - extent * m.eagleWidth;
}

/**
 * Draws one flying eagle around its trimmed-sprite centre:
 * - rotates by `EAGLE_VISUAL.flightRotation` so beak, torso and tail fly level,
 * - rides the soaring wave `Math.sin(time * 5) * 6px`,
 * - applies a subtle scaleY wing-beat flex,
 * - trails wind-stream streaks behind its wings.
 */
function drawEagle(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | null,
  centerX: number,
  centerY: number,
  width: number,
  time: number,
  phase: number,
): void {
  const waveY = Math.sin(time * EAGLE_VISUAL.soarFrequency) * EAGLE_VISUAL.soarAmplitude;
  const wingFlex = 1 + Math.sin(time * 8.4 + phase) * 0.045;
  const cx = centerX;
  const cy = centerY + waveY;

  paintEagleWind(ctx, cx, cy, width, time, phase);

  if (hasSprite(image)) {
    const h = width / BIRD_ASPECT;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(EAGLE_VISUAL.flightRotation);
    ctx.scale(1, wingFlex);
    // Trim the transparent padding of the supplied obstacle.png and draw the
    // visible eagle centred so rotation + wing flex pivot about its torso.
    ctx.drawImage(
      image,
      EAGLE_SPRITE.trimX,
      EAGLE_SPRITE.trimY,
      EAGLE_SPRITE.trimWidth,
      EAGLE_SPRITE.trimHeight,
      -width / 2,
      -h / 2,
      width,
      h,
    );
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, wingFlex);
  drawBirdFallback(ctx, width, time * 9 + phase);
  ctx.restore();
}

/** Soft ground shadows under flying eagles so their height reads at a glance. */
function drawEagleShadows(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  cameraX: number,
  sprite: boolean,
): void {
  for (const eagle of state.eagles) {
    if (eagle.state !== 'flying') continue;
    const x = eagle.x - cameraX;
    if (x < -m.eagleWidth * 1.4 || x > m.width + m.eagleWidth * 1.4) continue;
    const drop = m.groundTop + 8 - eagleCenterY(m, eagle.clearance, sprite);
    const scale = clamp(1 - drop / 560, 0.4, 0.9);
    drawContactShadow(
      ctx,
      x,
      m.groundTop + 8,
      m.eagleWidth * 0.36 * scale,
      Math.max(3, m.eagleWidth * 0.045 * scale),
      0.22 * scale,
    );
  }
}

function drawEaglesFrame(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  cameraX: number,
  time: number,
  image: HTMLImageElement | null,
): void {
  const sprite = hasSprite(image);
  for (const eagle of state.eagles) {
    if (eagle.state !== 'flying') continue;
    const x = eagle.x - cameraX;
    if (x < -m.eagleWidth * 1.4 || x > m.width + m.eagleWidth * 1.4) continue;
    drawEagle(ctx, image, x, eagleCenterY(m, eagle.clearance, sprite), m.eagleWidth, time, eagle.phase);
  }
}

/**
 * Right-edge warning shown for EAGLE_HAZARD.warningSeconds (0.6s) before an
 * eagle enters. The pill hovers at the eagle's flight height so the player can
 * tell instantly to lean under it (or leap clear) before it arrives.
 */
function drawEagleWarnings(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  time: number,
  sprite: boolean,
): void {
  for (const eagle of state.eagles) {
    if (eagle.state !== 'warning') continue;

    const elapsed = 1 - clamp(eagle.warningLeft / EAGLE_HAZARD.warningSeconds, 0, 1);
    const flightY = eagleCenterY(m, eagle.clearance, sprite);
    const pillW = 112;
    const pillH = 46;
    const x = m.width - pillW - 14;
    const y = clamp(flightY - pillH / 2, 96, m.groundTop - pillH - 16);
    const pulse = 0.5 + 0.5 * Math.sin(time * 16);

    // Soft amber glow + frosted cream card.
    ctx.save();
    ctx.shadowColor = `rgba(245, 158, 11, ${(0.28 + pulse * 0.22).toFixed(3)})`;
    ctx.shadowBlur = 18 + pulse * 8;
    ctx.fillStyle = 'rgba(255, 251, 235, 0.95)';
    ctx.beginPath();
    ctx.roundRect(x, y, pillW, pillH, 15);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = `rgba(245, 158, 11, ${(0.75 + pulse * 0.25).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, pillW - 2, pillH - 2, 14);
    ctx.stroke();

    // Two chevrons sliding left, toward where the eagle will arrive.
    const slide = pulse * 5;
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 2; i += 1) {
      const cx = x + 20 + i * 9 - slide;
      ctx.globalAlpha = 1 - i * 0.35;
      ctx.beginPath();
      ctx.moveTo(cx + 3, y + 12);
      ctx.lineTo(cx - 2, y + 17.5);
      ctx.lineTo(cx + 3, y + 23);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Label.
    ctx.fillStyle = '#B45309';
    ctx.font = `800 10px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('EAGLE', x + 39, y + 17.5);

    // Round danger badge.
    ctx.fillStyle = PALETTE.reward;
    ctx.beginPath();
    ctx.arc(x + pillW - 19, y + 17, 9.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 12px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText('!', x + pillW - 19, y + 17.8);

    // 0.6s countdown bar.
    const barX = x + 12;
    const barY = y + pillH - 11;
    const barW = pillW - 24;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 4, 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.reward;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(3, barW * elapsed), 4, 2);
    ctx.fill();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Layer 5 — Particles, floating text and impact overlays              */
/* ------------------------------------------------------------------ */

function drawParticlesFrame(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  cameraX: number,
): void {
  const baseY = m.groundTop + 8;
  for (const particle of state.particles) {
    const alpha = clamp(particle.life / particle.maxLife, 0, 1);
    if (alpha <= 0) continue;
    const x = particle.x - cameraX;
    if (x < -60 || x > m.width + 60) continue;
    const y = baseY - particle.altitude;
    const s = particle.size;

    const baseAlpha = Math.min(1, alpha * 1.35);
    ctx.save();
    ctx.globalAlpha = baseAlpha;
    ctx.translate(x, y);
    ctx.rotate(particle.rotation);
    ctx.fillStyle = particle.color;

    switch (particle.kind) {
      case 'dust': {
        const grow = 1 + (1 - alpha) * 0.9;
        ctx.beginPath();
        ctx.arc(0, 0, s * grow, 0, TAU);
        ctx.fill();
        break;
      }
      case 'spark': {
        // Soft golden halo makes sliding sparks glow without expensive shadowBlur.
        ctx.globalAlpha = baseAlpha * 0.28;
        ctx.beginPath();
        ctx.arc(0, 0, s * 3.1, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = baseAlpha;
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.9);
        ctx.lineTo(s * 0.7, 0);
        ctx.lineTo(0, s * 1.9);
        ctx.lineTo(-s * 0.7, 0);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'feather': {
        // Tapered vane with a notched tip and protruding quill so shed feathers
        // read as feathers rather than plain ovals while drifting behind wings.
        ctx.beginPath();
        ctx.moveTo(-s * 1.55, 0);
        ctx.quadraticCurveTo(-s * 0.45, -s * 0.95, s * 1.05, -s * 0.55);
        ctx.quadraticCurveTo(s * 0.55, -s * 0.2, s * 1.45, 0);
        ctx.quadraticCurveTo(s * 0.55, s * 0.2, s * 1.05, s * 0.55);
        ctx.quadraticCurveTo(-s * 0.45, s * 0.95, -s * 1.55, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 244, 230, 0.62)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-s * 2.1, 0);
        ctx.lineTo(s * 1.65, 0);
        ctx.stroke();
        break;
      }
      case 'leaf': {
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 1.25, s * 0.55, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(18, 58, 32, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.lineTo(s, 0);
        ctx.stroke();
        break;
      }
      case 'blade': {
        // Curved cut grass blade tumbling backward.
        ctx.beginPath();
        ctx.moveTo(-s * 0.55, 0);
        ctx.quadraticCurveTo(0, -s * 0.78, s * 0.55, 0);
        ctx.quadraticCurveTo(0, -s * 0.3, -s * 0.55, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(24, 74, 28, 0.4)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-s * 0.4, -s * 0.05);
        ctx.quadraticCurveTo(0, -s * 0.5, s * 0.42, -s * 0.06);
        ctx.stroke();
        break;
      }
      case 'clod': {
        // Crisp earth clod with a sunlit top-left chip.
        ctx.beginPath();
        ctx.ellipse(0, 0, s, s * 0.72, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 232, 196, 0.32)';
        ctx.beginPath();
        ctx.ellipse(-s * 0.26, -s * 0.22, s * 0.42, s * 0.28, 0, 0, TAU);
        ctx.fill();
        break;
      }
      case 'streak': {
        // Tapered horizontal friction trail skimming along the grass.
        const thick = s * 0.13;
        ctx.beginPath();
        ctx.moveTo(-s * 0.5, 0);
        ctx.lineTo(s * 0.5, -thick);
        ctx.lineTo(s * 0.5, thick);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = baseAlpha * 0.85;
        ctx.strokeStyle = '#FFF7E6';
        ctx.lineWidth = Math.max(0.8, thick * 0.34);
        ctx.beginPath();
        ctx.moveTo(-s * 0.32, 0);
        ctx.lineTo(s * 0.42, 0);
        ctx.stroke();
        break;
      }
      case 'mote': {
        // Soft glowing golden mote drifting up from the rising block.
        const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 4.2);
        halo.addColorStop(0, particle.color);
        halo.addColorStop(1, 'rgba(253, 230, 138, 0)');
        ctx.globalAlpha = baseAlpha * 0.34;
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, s * 4.2, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = Math.min(1, baseAlpha * 1.15);
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.95, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#FFFDF5';
        ctx.beginPath();
        ctx.arc(0, -s * 0.14, s * 0.38, 0, TAU);
        ctx.fill();
        break;
      }
      case 'ring': {
        // Expanding elliptical wind-gust ring: soft wide glow, crisp ring, pale core.
        const progress = 1 - alpha;
        const ease = 1 - Math.pow(1 - progress, 3);
        const rx = Math.max(2, s * ease);
        const ry = Math.max(1, s * 0.2 * ease + 1.2);
        const fadeRing = Math.pow(alpha, 1.15);
        ctx.globalAlpha = baseAlpha * fadeRing * 0.3;
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = 6.5 * (1 - progress * 0.45);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = baseAlpha * fadeRing;
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = 2.6 * (1 - progress * 0.4);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = baseAlpha * fadeRing * 0.85;
        ctx.strokeStyle = '#FFF7E6';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.8, ry * 0.8, 0, 0, TAU);
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = clamp(t, 0, 1) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

function drawFloatingTextsFrame(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  state: RenderState,
  cameraX: number,
): void {
  const baseY = m.groundTop + 8;
  for (const float of state.floatingTexts) {
    const age = clamp(1 - float.life / float.maxLife, 0, 1);
    const alpha = clamp(float.life / (float.maxLife * 0.45), 0, 1);
    const scale = 0.82 + easeOutBack(clamp(age / 0.22, 0, 1)) * 0.18;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(float.x - cameraX, baseY - float.altitude);
    ctx.scale(scale, scale);
    if (float.badge) {
      // Compact Warm Amber-Gold micro-badge pill (e.g. "CLOSE DODGE! ✨").
      ctx.font = `800 12.5px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const textW = ctx.measureText(float.text).width;
      const padX = 9;
      const w = textW + padX * 2;
      const h = 23;
      // Keep the pill fully readable near the viewport edges as the camera runs on.
      const rawX = float.x - cameraX;
      const clampedX = clamp(rawX, w / 2 + 14, m.width - w / 2 - 14);
      ctx.translate(clampedX - rawX, 0);
      const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      grad.addColorStop(0, '#F59E0B');
      grad.addColorStop(1, '#FBBF24');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 251, 235, 0.9)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 0.65, -h / 2 + 0.65, w - 1.3, h - 1.3, (h - 1.3) / 2);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(float.text, 0, 0.8);
      ctx.restore();
      continue;
    }
    ctx.font = `800 16px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.92)';
    ctx.strokeText(float.text, 0, 0);
    ctx.fillStyle = float.color;
    ctx.fillText(float.text, 0, 0);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Sky quote cloud — smoke gather → volumetric cumulus → dispersal     */
/* ------------------------------------------------------------------ */

type QuoteCloudKind = 'pillar' | 'reflection';

interface QuoteCloudTheme {
  glow: string;
  face: string;
  shade: string;
  shadeDeep: string;
  tag: string;
  smoke: readonly string[];
}

const QUOTE_CLOUD_THEMES: Record<QuoteCloudKind, QuoteCloudTheme> = {
  pillar: {
    glow: '#F59E0B',
    face: '#FFFDF5',
    shade: '#FDE68A',
    shadeDeep: '#F59E0B',
    tag: '#B45309',
    smoke: ['#F59E0B', '#FBBF24', '#FDE68A', '#FFF7D6', '#FFFFFF'],
  },
  reflection: {
    glow: '#4F46E5',
    face: '#F8FAFC',
    shade: '#C7D2FE',
    shadeDeep: '#818CF8',
    tag: '#4338CA',
    smoke: ['#4F46E5', '#818CF8', '#C7D2FE', '#EEF2FF', '#FFFFFF'],
  },
};

interface CumulusPuffSpec {
  /** Normalized horizontal position within the cloud body (-1..1). */
  nx: number;
  /** Normalized vertical position relative to cloud height (-0.5..0.5). */
  ny: number;
  /** Puff radius as a fraction of the cloud height. */
  r: number;
}

/** 28 varied overlapping lobes: tall back billows, wide shoulders, flat base. */
const CUMULUS_PUFFS: readonly CumulusPuffSpec[] = [
  // Upper billows (drawn first, form the sunlit crown).
  { nx: -0.6, ny: -0.22, r: 0.24 },
  { nx: -0.46, ny: -0.24, r: 0.26 },
  { nx: -0.3, ny: -0.21, r: 0.29 },
  { nx: -0.12, ny: -0.18, r: 0.32 },
  { nx: 0.06, ny: -0.17, r: 0.33 },
  { nx: 0.24, ny: -0.2, r: 0.3 },
  { nx: 0.42, ny: -0.23, r: 0.27 },
  { nx: 0.58, ny: -0.2, r: 0.24 },
  { nx: 0.72, ny: -0.14, r: 0.21 },
  // Mid shoulders widen the silhouette.
  { nx: -0.8, ny: -0.06, r: 0.2 },
  { nx: -0.66, ny: -0.03, r: 0.25 },
  { nx: -0.48, ny: -0.05, r: 0.29 },
  { nx: -0.28, ny: -0.06, r: 0.31 },
  { nx: -0.08, ny: -0.06, r: 0.32 },
  { nx: 0.12, ny: -0.06, r: 0.31 },
  { nx: 0.32, ny: -0.05, r: 0.29 },
  { nx: 0.5, ny: -0.03, r: 0.26 },
  { nx: 0.68, ny: 0.0, r: 0.23 },
  { nx: 0.82, ny: 0.06, r: 0.19 },
  // Lower base row (drawn last so it naturally carries the cool underside).
  { nx: -0.74, ny: 0.18, r: 0.19 },
  { nx: -0.56, ny: 0.24, r: 0.24 },
  { nx: -0.36, ny: 0.22, r: 0.27 },
  { nx: -0.14, ny: 0.22, r: 0.27 },
  { nx: 0.08, ny: 0.22, r: 0.27 },
  { nx: 0.3, ny: 0.23, r: 0.26 },
  { nx: 0.5, ny: 0.24, r: 0.24 },
  { nx: 0.68, ny: 0.2, r: 0.21 },
  { nx: 0.82, ny: 0.14, r: 0.18 },
];

interface QuoteSmokeSpec {
  angle: number;
  orbitX: number;
  orbitY: number;
  swirl: number;
  size: number;
  delay: number;
  tone: number;
}

/** Deterministic 32-puff smoke ring used for both gathering and dispersing. */
const QUOTE_SMOKE_SPECS: readonly QuoteSmokeSpec[] = (() => {
  const rng = mulberry32(0x51c10d);
  const specs: QuoteSmokeSpec[] = [];
  for (let i = 0; i < QUOTE_CLOUD_TIMING.smokePuffCount; i += 1) {
    specs.push({
      angle: rng() * TAU,
      orbitX: 0.2 + rng() * 0.34,
      orbitY: 0.34 + rng() * 0.58,
      swirl: (rng() < 0.5 ? -1 : 1) * (0.7 + rng() * 1.0),
      size: 0.14 + rng() * 0.24,
      delay: rng() * 0.14,
      tone: Math.floor(rng() * 5),
    });
  }
  return specs;
})();

function drawSmokePuff(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.002) return;
  const g = ctx.createRadialGradient(
    x - radius * 0.16,
    y - radius * 0.2,
    radius * 0.04,
    x,
    y,
    radius,
  );
  g.addColorStop(0, withAlpha(color, alpha));
  g.addColorStop(0.3, withAlpha(color, alpha * 0.55));
  g.addColorStop(0.68, withAlpha(color, alpha * 0.18));
  g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

function wrapCloudQuote(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface CloudTextLayout {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  tagSize: number;
}

function layoutCloudText(
  ctx: CanvasRenderingContext2D,
  quote: string,
  cloudW: number,
  cloudH: number,
  compact: boolean,
): CloudTextLayout {
  const maxWidth = cloudW * (compact ? 0.82 : 0.78);
  const tagSize = compact ? 10.5 : 11.5;
  const availableH = Math.max(44, cloudH - 22 - (tagSize + 4));
  let fontSize = compact ? clamp(cloudW / 26, 13, 14.5) : clamp(cloudW / 35, 15, 17.5);
  let lines: string[] = [];
  let lineHeight = fontSize * 1.36;
  for (let guard = 0; guard < 12; guard += 1) {
    ctx.font = `600 ${fontSize.toFixed(1)}px ${FONT_DISPLAY}`;
    lines = wrapCloudQuote(ctx, quote, maxWidth);
    lineHeight = fontSize * 1.36;
    if (lines.length * lineHeight <= availableH || fontSize <= 11) break;
    fontSize = Math.max(11, fontSize - 0.5);
  }
  return { lines, fontSize, lineHeight, tagSize };
}

/**
 * Screen-space sky cloud for pillar + reflection quotes:
 * 0–0.65s smoke wisps swirl inward, the cumulus body builds underneath, text
 * fades in through 0.8s and stays fully legible until 5.8s, then the cloud and
 * drifting wisps dissolve into the sky by 6.5s. Always positioned at top: 115px
 * in the upper-center sky, above the Markhor's jump arc and below the HUD.
 */
function drawQuoteCloud(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  cloud: QuoteCloudState | null,
  timeSeconds: number,
  reducedMotion: boolean,
): void {
  if (!cloud || cloud.elapsed < 0 || cloud.elapsed >= cloud.duration) return;
  const timing = QUOTE_CLOUD_TIMING;
  const elapsed = cloud.elapsed;
  const kind: QuoteCloudKind = cloud.cause === 'pillar' ? 'pillar' : 'reflection';
  const theme = QUOTE_CLOUD_THEMES[kind];
  const tag = QUOTE_CLOUD_TAGS[kind];

  const compact = m.width < 560;
  const cloudW = Math.min(compact ? 440 : 620, Math.max(260, m.width - (compact ? 16 : 48)));
  const desiredH = compact
    ? clamp(cloudW * 0.46, 150, 180)
    : clamp(cloudW * 0.3, 160, 190);
  // On short viewports keep the cumulus underside above the Markhor's jump apex.
  const jumpClearanceH = m.groundTop - m.heroHeight - 132 - 115;
  const cloudH = Math.min(desiredH, Math.max(118, jumpClearanceH));
  const cx = m.width / 2;
  const cy = 115 + cloudH / 2;

  // Cloud body stays hidden until the smoke has begun coalescing, then swells in
  // over the 0.65s mark while the outer puffs melt into its silhouette.
  const build = smoothstep01(clamp((elapsed - 0.28) / 0.55, 0, 1));
  const disperse = clamp(
    (elapsed - timing.holdUntilSeconds) / (timing.totalSeconds - timing.holdUntilSeconds),
    0,
    1,
  );
  // Body thins first; lingering wisps float away through the rest of the window.
  const vanish = smoothstep01(clamp(disperse / 0.8, 0, 1));
  const cloudAlpha = build * (1 - vanish);
  const appearEase = 1 - Math.pow(1 - clamp((elapsed - 0.28) / 0.55, 0, 1), 3);
  const bob = reducedMotion ? 0 : Math.sin(timeSeconds * 0.95 + cloud.id * 0.71) * 2.2;
  const breath = reducedMotion ? 1 : 1 + Math.sin(timeSeconds * 0.8 + cloud.id) * 0.006;
  const cloudScale = lerp(0.78, 1, appearEase) * breath * (1 + vanish * 0.07);
  const shiftY = bob - vanish * 5;
  const spread = smoothstep01(disperse);

  if (cloudAlpha > 0.002) {
    ctx.save();
    ctx.translate(cx, cy + shiftY);
    ctx.scale(cloudScale, cloudScale);
    ctx.translate(-cx, -cy);
    ctx.globalAlpha = cloudAlpha;

    // Soft atmospheric halo tinted by the trigger (amber-gold or sky-indigo).
    const haloR = cloudW * 0.62;
    const halo = ctx.createRadialGradient(cx, cy - cloudH * 0.04, cloudH * 0.16, cx, cy, haloR);
    halo.addColorStop(0, withAlpha(theme.glow, 0.16));
    halo.addColorStop(0.5, withAlpha(theme.glow, 0.07));
    halo.addColorStop(1, withAlpha(theme.glow, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, haloR, 0, TAU);
    ctx.fill();

    const spanX = Math.max(34, cloudW * 0.5 - cloudH * 0.28);

    // A soft flattened bed unifies the base of the cumulus so the lobes read as
    // one billowing mass instead of separate circles.
    const bedW = cloudW * 0.38 * (1 + spread * 0.08);
    const bedH = cloudH * 0.34;
    ctx.save();
    ctx.translate(cx, cy + cloudH * 0.12);
    ctx.scale(1, bedH / bedW);
    const bed = ctx.createRadialGradient(-bedW * 0.12, -bedW * 0.1, bedW * 0.08, 0, 0, bedW);
    bed.addColorStop(0, withAlpha(theme.face, 0.96));
    bed.addColorStop(0.62, withAlpha(theme.face, 0.82));
    bed.addColorStop(0.86, withAlpha(theme.shade, 0.38));
    bed.addColorStop(1, withAlpha(theme.shade, 0));
    ctx.fillStyle = bed;
    ctx.beginPath();
    ctx.arc(0, 0, bedW, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Soft form shadows behind the billows give the underside its volume.
    for (const spec of CUMULUS_PUFFS) {
      const px = cx + spec.nx * spanX + spec.nx * cloudW * 0.05 * spread;
      const py = cy + spec.ny * cloudH + cloudH * 0.06 - cloudH * 0.06 * spread;
      const r = spec.r * cloudH;
      const underY = py + r * 0.26;
      const under = ctx.createRadialGradient(px, underY, r * 0.1, px, underY, r * 1.06);
      under.addColorStop(0, withAlpha(theme.shadeDeep, 0.16));
      under.addColorStop(0.6, withAlpha(theme.shadeDeep, 0.09));
      under.addColorStop(1, withAlpha(theme.shadeDeep, 0));
      ctx.fillStyle = under;
      ctx.beginPath();
      ctx.arc(px, underY, r * 1.06, 0, TAU);
      ctx.fill();
    }

    // Billowing lobes — crown drawn first, base last, each lit from the upper
    // left and feathering out so overlapping lobes melt into one soft cloud.
    for (const spec of CUMULUS_PUFFS) {
      const px = cx + spec.nx * spanX + spec.nx * cloudW * 0.05 * spread;
      const py =
        cy +
        spec.ny * cloudH -
        cloudH * 0.05 * spread * (0.4 + Math.abs(spec.nx) * 0.4);
      const r = spec.r * cloudH * (1 + spread * 0.1);
      const g = ctx.createRadialGradient(
        px - r * 0.22,
        py - r * 0.28,
        r * 0.04,
        px,
        py,
        r,
      );
      g.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      g.addColorStop(0.46, 'rgba(255, 255, 255, 0.93)');
      g.addColorStop(0.7, withAlpha(theme.face, 0.86));
      g.addColorStop(0.86, withAlpha(theme.shade, 0.38));
      g.addColorStop(0.95, withAlpha(theme.shade, 0.14));
      g.addColorStop(1, withAlpha(theme.shade, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.fill();
    }

    // Cohesive underside tint + gentle sunlit wash for volumetric shading.
    ctx.save();
    ctx.translate(cx, cy + cloudH * 0.2);
    ctx.scale(1, 0.34);
    const underside = ctx.createRadialGradient(0, 0, cloudW * 0.02, 0, 0, cloudW * 0.36);
    underside.addColorStop(0, withAlpha(theme.shadeDeep, 0.16));
    underside.addColorStop(0.62, withAlpha(theme.shadeDeep, 0.07));
    underside.addColorStop(1, withAlpha(theme.shadeDeep, 0));
    ctx.fillStyle = underside;
    ctx.beginPath();
    ctx.arc(0, 0, cloudW * 0.36, 0, TAU);
    ctx.fill();
    ctx.restore();

    const sunWash = ctx.createLinearGradient(cx, cy - cloudH * 0.5, cx, cy + cloudH * 0.2);
    sunWash.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    sunWash.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sunWash;
    ctx.beginPath();
    ctx.ellipse(cx, cy - cloudH * 0.16, cloudW * 0.38, cloudH * 0.3, 0, 0, TAU);
    ctx.fill();

    // Frosted-glass veil behind the quote text.
    const veil = ctx.createRadialGradient(
      cx,
      cy + cloudH * 0.02,
      cloudW * 0.03,
      cx,
      cy + cloudH * 0.02,
      cloudW * 0.36,
    );
    veil.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    veil.addColorStop(0.66, 'rgba(255, 255, 255, 0.1)');
    veil.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = veil;
    ctx.fillRect(cx - cloudW * 0.38, cy - cloudH * 0.5, cloudW * 0.76, cloudH);

    // Upper-left sunlit glints on a few leading billows.
    CUMULUS_PUFFS.forEach((spec, index) => {
      if (index % 3 === 1 || spec.ny > 0.05) return;
      const px = cx + spec.nx * spanX + spec.nx * cloudW * 0.05 * spread;
      const py = cy + spec.ny * cloudH;
      const r = spec.r * cloudH;
      const hx = px - r * 0.24;
      const hy = py - r * 0.3;
      const hr = r * 0.52;
      const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
      hg.addColorStop(0, 'rgba(255, 255, 255, 0.46)');
      hg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, TAU);
      ctx.fill();
    });
    ctx.restore();
  }

  // Smoke stage 1: 32 wisps swirl inward from the surrounding sky and coalesce
  // into the cloud center, each starting on its own orbit and spiraling home.
  if (elapsed < timing.gatherSeconds + 0.02) {
    for (const spec of QUOTE_SMOKE_SPECS) {
      const local = clamp(
        (elapsed - spec.delay) / (timing.gatherSeconds - spec.delay),
        0,
        1,
      );
      if (local <= 0 || local >= 1) continue;
      const ease = smoothstep01(local);
      const spin = reducedMotion ? 0 : spec.swirl * ease;
      const cos = Math.cos(spin);
      const sin = Math.sin(spin);
      const targetX = cx + Math.cos(spec.angle * 1.7) * cloudW * 0.22;
      const targetY = cy + Math.sin(spec.angle * 2.3) * cloudH * 0.18;
      const startX = cx + Math.cos(spec.angle) * cloudW * (0.48 + spec.orbitX * 0.42);
      const startY = cy + Math.sin(spec.angle) * cloudH * (0.55 + spec.orbitY * 0.45);
      const dx = startX - targetX;
      const dy = startY - targetY;
      const x = targetX + (dx * cos - dy * sin) * (1 - ease);
      const y = targetY + (dx * sin + dy * cos) * (1 - ease) + shiftY;
      const alpha =
        Math.min(1, local / 0.14) *
        (1 - smoothstep01(clamp((local - 0.58) / 0.42, 0, 1))) *
        0.5;
      const radius = cloudH * spec.size * lerp(0.5, 1.0, ease);
      drawSmokePuff(ctx, x, y, radius, theme.smoke[spec.tone], alpha);
    }
  }

  // Mist dissipation: lingering wisps drift outward and upward as the cloud fades.
  if (disperse > 0 && disperse < 1) {
    for (const spec of QUOTE_SMOKE_SPECS) {
      const local = disperse;
      const eased = smoothstep01(local);
      const spin = reducedMotion ? 0 : spec.swirl * 0.55 * eased;
      const theta = spec.angle + spin;
      const startX = cx + Math.cos(spec.angle) * cloudW * 0.26;
      const startY = cy + Math.sin(spec.angle) * cloudH * 0.22 + shiftY;
      const x = startX + Math.cos(theta) * cloudW * (0.16 + spec.orbitX * 0.45) * eased;
      const y =
        startY +
        Math.sin(theta) * cloudH * (0.1 + spec.orbitY * 0.28) * eased -
        cloudH * 0.34 * eased;
      const alpha = Math.pow(Math.sin(local * Math.PI), 0.75) * 0.5;
      const radius = cloudH * spec.size * lerp(1.05, 1.75, eased);
      drawSmokePuff(ctx, x, y, radius, theme.smoke[spec.tone], alpha);
    }
  }

  // Typography fades in inside the cloud and stays fully legible for 5.0s.
  const reveal = smoothstep01(
    clamp(
      (elapsed - timing.textRevealStartSeconds) /
        (timing.textRevealEndSeconds - timing.textRevealStartSeconds),
      0,
      1,
    ),
  );
  const textOut = smoothstep01(clamp((elapsed - timing.holdUntilSeconds) / 0.35, 0, 1));
  const textAlpha = reveal * (1 - textOut);
  if (textAlpha > 0.004) {
    const layout = layoutCloudText(ctx, cloud.quote, cloudW, cloudH, compact);
    const tagHeight = layout.tagSize + 4;
    const blockHeight = tagHeight + 4 + layout.lines.length * layout.lineHeight;
    const blockTop = cy + shiftY * 0.2 - blockHeight / 2 + (1 - reveal) * 6;

    ctx.save();
    ctx.globalAlpha = textAlpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = theme.tag;
    ctx.font = `700 ${layout.tagSize.toFixed(1)}px ${FONT_DISPLAY}`;
    ctx.fillText(tag, cx, blockTop + tagHeight / 2);

    ctx.fillStyle = '#0F172A';
    ctx.font = `600 ${layout.fontSize.toFixed(1)}px ${FONT_DISPLAY}`;
    const firstLineY = blockTop + tagHeight + 4 + layout.lineHeight / 2;
    for (let i = 0; i < layout.lines.length; i += 1) {
      ctx.fillText(layout.lines[i], cx, firstLineY + i * layout.lineHeight);
    }
    ctx.restore();
  }
}

/** Coral impact vignette + cloud-white wipe that eases the restart. */
function drawImpactOverlay(ctx: CanvasRenderingContext2D, m: SceneMetrics, state: RenderState): void {
  if (state.impactFlash > 0.01) {
    const flash = clamp(state.impactFlash, 0, 1);
    const cx = m.width / 2;
    const cy = m.height / 2;
    const inner = Math.min(m.width, m.height) * 0.34;
    const outer = Math.hypot(m.width, m.height) * 0.58;
    const vignette = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
    vignette.addColorStop(0, 'rgba(244, 63, 94, 0)');
    vignette.addColorStop(0.7, `rgba(244, 63, 94, ${(0.12 * flash).toFixed(3)})`);
    vignette.addColorStop(1, `rgba(225, 29, 72, ${(0.34 * flash).toFixed(3)})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, m.width, m.height);
  }
  if (state.resetWipe > 0.01) {
    ctx.fillStyle = `rgba(248, 250, 252, ${(clamp(state.resetWipe, 0, 1) * 0.92).toFixed(3)})`;
    ctx.fillRect(0, 0, m.width, m.height);
  }
  // Brief amber-gold cinematic edge glow during the close-dodge micro-slowdown.
  if (state.slowMo > 0.01) {
    const glow = clamp(state.slowMo, 0, 1);
    const cx = m.width * 0.22;
    const cy = m.groundTop - m.heroHeight * 0.35;
    const outer = Math.hypot(m.width, m.height) * 0.72;
    const slow = ctx.createRadialGradient(cx, cy, outer * 0.22, cx, cy, outer);
    slow.addColorStop(0, 'rgba(245, 158, 11, 0)');
    slow.addColorStop(0.66, `rgba(245, 158, 11, ${(0.05 * glow).toFixed(3)})`);
    slow.addColorStop(1, `rgba(217, 119, 6, ${(0.15 * glow).toFixed(3)})`);
    ctx.fillStyle = slow;
    ctx.fillRect(0, 0, m.width, m.height);
  }
}

/* ------------------------------------------------------------------ */
/* 1000 m Cinematic Spectator Finale                                   */
/* ------------------------------------------------------------------ */

interface FinaleCamera {
  /** Eased magnification (1 → 1.18). */
  zoom: number;
  /** Screen-space position of the transformed original focus (hero feet). */
  tx: number;
  ty: number;
  /** Original scene-space focus (fixed hero feet spot on the ground line). */
  fx: number;
  fy: number;
}

/**
 * Movie-style camera for the ending: eases from identity to a 1.18x push-in
 * that pans the hero to center-right (60% W) on the 85.5% H overlook line,
 * leaving the sun pool upper-right; once settled it keeps a barely-there
 * breathing drift.
 */
function computeFinaleCamera(
  m: SceneMetrics,
  cameraProgress: number,
  timeSeconds: number,
  reducedMotion: boolean,
): FinaleCamera {
  const fx = m.heroX;
  const fy = m.groundTop + 8;
  // Reduced motion: hold the gameplay framing still (no zoom, pan or drift);
  // the light, cross-fade, captions and action bar still play in place.
  if (reducedMotion) return { zoom: 1, tx: fx, ty: fy, fx, fy };
  const p = clamp(cameraProgress, 0, 1);
  let tx = lerp(fx, m.width * FINALE_TIMING.heroStopScreenX, p);
  let ty = lerp(fy, m.height * 0.855, p);
  if (p > 0.985) {
    const drift = clamp((p - 0.985) / 0.015, 0, 1);
    tx += Math.sin(timeSeconds * 0.34) * 2.2 * drift;
    ty += Math.sin(timeSeconds * 0.27 + 1.1) * 1.6 * drift;
  }
  return { zoom: 1 + (FINALE_TIMING.zoom - 1) * p, tx, ty, fx, fy };
}

function projectFinalePoint(cam: FinaleCamera, x: number, y: number): { x: number; y: number } {
  return { x: cam.tx + cam.zoom * (x - cam.fx), y: cam.ty + cam.zoom * (y - cam.fy) };
}

/** Wide, sunlit snow-dusted summit overlook the Markhor stops on at 1060 m. */
function drawSummitOverlook(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  cameraX: number,
  timeSeconds: number,
  reducedMotion: boolean,
  finale: FinaleState,
): void {
  const stopWorldX = COURSE_LENGTH_PX + FINALE_STOP_DISTANCE_PX + m.heroX;
  const cx = stopWorldX - cameraX;
  if (cx + 500 < -60 || cx - 500 > m.width + 60) return;
  const feetY = m.groundTop + 8;
  const glow = 0.35 + 0.65 * finale.sunGlow;
  const t = reducedMotion ? timeSeconds * 0.3 : timeSeconds;

  ctx.save();

  // Wide golden sun pool spilling along the ridge around the overlook.
  ctx.save();
  ctx.translate(cx, feetY + 6);
  ctx.scale(1, 0.16);
  const pool = ctx.createRadialGradient(0, 0, 10, 0, 0, 340);
  pool.addColorStop(0, `rgba(253, 230, 138, ${(0.38 * glow).toFixed(3)})`);
  pool.addColorStop(0.45, `rgba(251, 191, 36, ${(0.24 * glow).toFixed(3)})`);
  pool.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.arc(0, 0, 340, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Flanking snow-capped summit rocks behind the terrace lip.
  const rockBaseY = feetY + 2;
  const drawRock = (rx: number, w: number, h: number, flip: 1 | -1) => {
    const rockGrad = ctx.createLinearGradient(rx - w / 2, rockBaseY - h, rx + w / 2, rockBaseY);
    rockGrad.addColorStop(0, '#A8B4C8');
    rockGrad.addColorStop(0.55, '#7C8AA3');
    rockGrad.addColorStop(1, '#4B5568');
    ctx.fillStyle = rockGrad;
    ctx.beginPath();
    ctx.moveTo(rx - w / 2, rockBaseY);
    ctx.lineTo(rx - w * 0.26 * flip, rockBaseY - h * 0.62);
    ctx.lineTo(rx - w * 0.08, rockBaseY - h * 0.56);
    ctx.lineTo(rx + w * 0.08 * flip, rockBaseY - h);
    ctx.lineTo(rx + w * 0.26, rockBaseY - h * 0.6);
    ctx.lineTo(rx + w / 2, rockBaseY);
    ctx.closePath();
    ctx.fill();
    // Snow cap catching the amber light on the sun-facing edge.
    const cap = ctx.createLinearGradient(rx, rockBaseY - h, rx + w * 0.3, rockBaseY - h * 0.55);
    cap.addColorStop(0, '#FFF7E6');
    cap.addColorStop(1, '#FDE68A');
    ctx.fillStyle = cap;
    ctx.beginPath();
    ctx.moveTo(rx + w * 0.08 * flip, rockBaseY - h);
    ctx.lineTo(rx + w * 0.26, rockBaseY - h * 0.6);
    ctx.lineTo(rx + w * 0.02, rockBaseY - h * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.45 + 0.45 * finale.sunGlow).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(rx + w * 0.08 * flip, rockBaseY - h);
    ctx.lineTo(rx + w * 0.26, rockBaseY - h * 0.6);
    ctx.stroke();
  };
  drawRock(cx - 274, 62, 25, -1);
  drawRock(cx + 272, 78, 34, 1);
  drawRock(cx + 336, 44, 17, 1);

  // Wide sunlit snow-dusted stone terrace under the hero's hooves.
  const terraceGrad = ctx.createLinearGradient(0, feetY - 4, 0, feetY + 44);
  terraceGrad.addColorStop(0, 'rgba(255, 251, 235, 0.96)');
  terraceGrad.addColorStop(0.28, 'rgba(254, 243, 199, 0.84)');
  terraceGrad.addColorStop(0.56, 'rgba(226, 232, 240, 0.66)');
  terraceGrad.addColorStop(1, 'rgba(148, 163, 184, 0)');
  ctx.fillStyle = terraceGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 238, feetY + 4);
  ctx.quadraticCurveTo(cx - 150, feetY - 1, cx - 58, feetY);
  ctx.quadraticCurveTo(cx, feetY - 2, cx + 62, feetY);
  ctx.quadraticCurveTo(cx + 158, feetY - 1, cx + 240, feetY + 5);
  ctx.quadraticCurveTo(cx + 212, feetY + 26, cx + 150, feetY + 38);
  ctx.quadraticCurveTo(cx, feetY + 48, cx - 150, feetY + 36);
  ctx.quadraticCurveTo(cx - 212, feetY + 25, cx - 238, feetY + 4);
  ctx.closePath();
  ctx.fill();

  // Crisp amber rim light along the terrace lip.
  ctx.save();
  ctx.strokeStyle = `rgba(251, 191, 36, ${(0.55 + 0.4 * finale.sunGlow).toFixed(3)})`;
  ctx.shadowColor = 'rgba(251, 191, 36, 0.8)';
  ctx.shadowBlur = 9;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 234, feetY + 4);
  ctx.quadraticCurveTo(cx - 150, feetY - 1, cx - 58, feetY);
  ctx.quadraticCurveTo(cx, feetY - 2, cx + 62, feetY);
  ctx.quadraticCurveTo(cx + 158, feetY - 1, cx + 236, feetY + 4);
  ctx.stroke();
  ctx.restore();

  // Gentle snow glints breathing with the sun.
  for (let i = 0; i < 7; i += 1) {
    const gx = cx - 190 + i * 64 + Math.sin(i * 2.1) * 12;
    const twinkle = reducedMotion ? 0.35 : 0.32 + 0.3 * Math.sin(t * 1.4 + i * 1.7);
    ctx.fillStyle = `rgba(255, 255, 255, ${(Math.max(0.1, twinkle) * finale.sunGlow).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(gx, feetY + 9 + (i % 3) * 6, 1.3 + (i % 2) * 0.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Heroic back-view Markhor silhouette facing the radiant horizon sun: broad
 * back and shaggy shoulders, signature corkscrew horns, upturned head gazing
 * at the sunlight, and the Electric Indigo scarf fluttering in the breeze.
 * Drawn at the hero's feet anchor; `alpha` drives the crossfade from the side
 * runner and `gaze`/`sunGlow` drive the posture, head tilt, scarf and rim light.
 */
function drawMarkhorBackView(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  timeSeconds: number,
  alpha: number,
  gaze: number,
  sunGlow: number,
  reducedMotion: boolean,
): void {
  const visualAlpha = clamp(alpha, 0, 1);
  if (visualAlpha <= 0.002) return;

  const t = reducedMotion ? timeSeconds * 0.3 : timeSeconds;
  const g = clamp(gaze, 0, 1);
  const appear = visualAlpha;
  // Vector spans hooves (0) → horn tips (−168), so normalise to the same
  // 96 px standing silhouette height as the side-view Markhor sprite.
  const scale = m.heroHeight / 168;
  const breath = reducedMotion ? 0 : Math.sin(t * 1.25) * 0.007;
  const lift = reducedMotion ? 0 : Math.sin(t * 1.25) * 0.8;

  const ink = '#140F1F';
  const coatDark = '#221828';
  const coatMid = '#33222F';
  const coatWarm = '#4A3138';
  const hornBase = '#2A1D28';

  ctx.save();
  ctx.globalAlpha = appear;
  ctx.translate(m.heroX, m.groundTop + 8 + (reducedMotion ? 0 : (1 - appear) * 7));
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Grounding contact shadow under the hooves.
  ctx.save();
  ctx.translate(1, 1.5);
  ctx.scale(1, 0.26);
  const shadow = ctx.createRadialGradient(0, 0, 2, 0, 0, 44);
  shadow.addColorStop(0, 'rgba(15, 23, 42, 0.5)');
  shadow.addColorStop(0.55, 'rgba(15, 23, 42, 0.22)');
  shadow.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Warm sun halo spilling behind the glowing silhouette.
  const halo = ctx.createRadialGradient(10, -82, 4, 10, -82, 104);
  halo.addColorStop(0, `rgba(253, 230, 138, ${(0.3 + 0.34 * sunGlow).toFixed(3)})`);
  halo.addColorStop(0.42, `rgba(251, 191, 36, ${(0.14 + 0.22 * sunGlow).toFixed(3)})`);
  halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-105, -195, 230, 235);

  // Idle breathing anchored at the hooves (the pose is never fully still).
  ctx.translate(0, -lift);
  ctx.scale(1, 1 + breath);

  /* --- Legs & hooves ------------------------------------------------ */
  const drawLeg = (
    topX: number,
    topY: number,
    botX: number,
    botY: number,
    topW: number,
    botW: number,
    color: string,
  ) => {
    const hwTop = topW / 2;
    const hwBot = botW / 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(topX - hwTop, topY);
    ctx.quadraticCurveTo(topX - hwTop * 0.82, topY + (botY - topY) * 0.55, botX - hwBot, botY);
    ctx.lineTo(botX + hwBot, botY);
    ctx.quadraticCurveTo(topX + hwTop * 0.82, topY + (botY - topY) * 0.55, topX + hwTop, topY);
    ctx.closePath();
    ctx.fill();
  };
  const drawHoof = (cx: number, width: number, warm: boolean) => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(cx - width / 2, -5.5);
    ctx.lineTo(cx + width / 2, -5.5);
    ctx.lineTo(cx + width / 2 + 1.1, 0);
    ctx.lineTo(cx - width / 2 - 1.1, 0);
    ctx.closePath();
    ctx.fill();
    if (warm) {
      ctx.strokeStyle = `rgba(251, 191, 36, ${(0.35 + 0.4 * sunGlow).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx + width / 2, -5);
      ctx.lineTo(cx + width / 2 + 1.1, -0.4);
      ctx.stroke();
    }
  };

  // Front legs (far side, splayed slightly outward — proud stance).
  drawLeg(-18, -58, -22, -4, 11, 7, coatDark);
  drawLeg(19, -58, 23, -4, 11, 7, coatMid);
  drawHoof(-22, 10.5, false);
  drawHoof(23, 10.5, true);

  // Hind legs + shaggy winter-coat tufts on the outer thighs.
  drawLeg(-13, -60, -13, -3, 17.5, 8.5, coatDark);
  drawLeg(13, -60, 13, -3, 17.5, 8.5, coatMid);
  ctx.fillStyle = coatMid;
  for (const [tx, ty, s, dir] of [
    [-21, -46, 5, -1],
    [-20, -37, 4.2, -1],
    [21, -46, 5, 1],
    [20, -37, 4.2, 1],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(tx, ty - 4);
    ctx.lineTo(tx + dir * s, ty + 1.5);
    ctx.lineTo(tx, ty + 4);
    ctx.closePath();
    ctx.fill();
  }
  drawHoof(-13, 11.5, false);
  drawHoof(13, 11.5, true);

  // Fluffy tail resting over the rump.
  ctx.fillStyle = coatDark;
  ctx.beginPath();
  ctx.moveTo(-2, -60);
  ctx.bezierCurveTo(-9, -53, -14, -43, -10, -31);
  ctx.bezierCurveTo(-6, -37, -1, -46, 5, -58);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(251, 191, 36, ${(0.25 + 0.35 * sunGlow).toFixed(3)})`;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(2, -57);
  ctx.bezierCurveTo(-1, -49, -5, -42, -8, -35);
  ctx.stroke();

  /* --- Broad back & shaggy shoulders -------------------------------- */
  const bodyGrad = ctx.createLinearGradient(-20, -56, 22, -98);
  bodyGrad.addColorStop(0, coatDark);
  bodyGrad.addColorStop(0.52, coatMid);
  bodyGrad.addColorStop(1, coatWarm);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-21, -55);
  ctx.bezierCurveTo(-25, -64, -21, -76, -26, -86);
  ctx.bezierCurveTo(-28, -94, -18, -99, -6, -99);
  ctx.bezierCurveTo(6, -102, 20, -99, 26, -90);
  ctx.bezierCurveTo(22, -76, 25, -64, 21, -54);
  ctx.bezierCurveTo(12, -49, -11, -49, -21, -55);
  ctx.closePath();
  ctx.fill();

  // Shaggy shoulder ruff along the top contour.
  ctx.fillStyle = coatWarm;
  for (const [fx, fy, w, h] of [
    [-20, -91, 8, 6],
    [-10, -97, 9, 6],
    [2, -99, 9, 6],
    [13, -98, 9, 6],
    [22, -93, 8, 6],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(fx - w / 2, fy + h * 0.35);
    ctx.lineTo(fx - w * 0.08, fy - h * 0.65);
    ctx.lineTo(fx + w / 2, fy + h * 0.2);
    ctx.closePath();
    ctx.fill();
  }

  // Spine groove + soft back fur highlights.
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.36)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -57);
  ctx.quadraticCurveTo(-1.5, -76, 1, -95);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 237, 213, 0.2)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(2.4, -58);
  ctx.quadraticCurveTo(1, -76, 3.4, -94);
  ctx.stroke();
  for (let i = 0; i < 4; i += 1) {
    const fy = -62 - i * 8;
    const side = i % 2 === 0 ? -1 : 1;
    ctx.strokeStyle = 'rgba(255, 237, 213, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(side * (8 + i * 1.6), fy);
    ctx.quadraticCurveTo(side * (13 + i * 1.8), fy - 2, side * (16 + i * 1.2), fy - 5);
    ctx.stroke();
  }

  /* --- Neck & upturned head gazing at the sun ----------------------- */
  ctx.fillStyle = coatMid;
  ctx.beginPath();
  ctx.moveTo(-11, -96);
  ctx.quadraticCurveTo(-7, -107, 3, -114);
  ctx.lineTo(17, -112);
  ctx.quadraticCurveTo(20, -102, 15, -93);
  ctx.closePath();
  ctx.fill();

  // Warm sunlight pooling across the center of the back.
  const backLight = ctx.createRadialGradient(6, -82, 2, 6, -82, 36);
  backLight.addColorStop(0, `rgba(253, 230, 138, ${(0.14 + 0.36 * sunGlow).toFixed(3)})`);
  backLight.addColorStop(1, 'rgba(253, 230, 138, 0)');
  ctx.fillStyle = backLight;
  ctx.beginPath();
  ctx.arc(6, -82, 36, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.translate(9, -106);
  ctx.rotate(lerp(0.1, -0.26, g));
  ctx.translate(-9, 106);
  ctx.translate(lerp(0, 1.6, g), lerp(3.2, 0, g));

  // Left & right ears (golden rim on the sun-facing right ear).
  ctx.fillStyle = coatDark;
  ctx.beginPath();
  ctx.moveTo(2, -119);
  ctx.quadraticCurveTo(-7, -125, -10, -129);
  ctx.quadraticCurveTo(-3, -124, 2, -112);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = coatWarm;
  ctx.beginPath();
  ctx.moveTo(17, -121);
  ctx.quadraticCurveTo(26, -128, 29, -133);
  ctx.quadraticCurveTo(24, -124, 20, -113);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(251, 191, 36, ${(0.45 + 0.4 * sunGlow).toFixed(3)})`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(18, -121);
  ctx.quadraticCurveTo(26, -128, 29, -132);
  ctx.stroke();

  // Rounded back of the head.
  const headGrad = ctx.createLinearGradient(0, -126, 22, -108);
  headGrad.addColorStop(0, coatMid);
  headGrad.addColorStop(1, coatWarm);
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(10, -116, 11.5, 10.8, -0.12, 0, TAU);
  ctx.fill();

  // Muzzle peeking up-right toward the sun (upturned gaze).
  ctx.fillStyle = coatWarm;
  ctx.beginPath();
  ctx.moveTo(16, -120);
  ctx.quadraticCurveTo(24, -126, 29, -127);
  ctx.quadraticCurveTo(28, -120, 21, -111);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(20, 15, 31, 0.9)';
  ctx.beginPath();
  ctx.ellipse(27.2, -124.4, 1.7, 1.25, -0.5, 0, TAU);
  ctx.fill();

  // Markhor beard hanging from the chin, swaying in the breeze.
  const beardSway = reducedMotion ? 0 : Math.sin(t * 1.7) * 1.6;
  ctx.fillStyle = coatDark;
  ctx.beginPath();
  ctx.moveTo(16, -113);
  ctx.quadraticCurveTo(21, -104, 18 + beardSway, -92);
  ctx.quadraticCurveTo(14, -100, 12, -110);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(251, 191, 36, ${(0.25 + 0.3 * sunGlow).toFixed(3)})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(17, -111);
  ctx.quadraticCurveTo(20, -103, 18 + beardSway, -94);
  ctx.stroke();

  // Signature corkscrew horns: tapered curves with twisted ridge grooves.
  const drawSpiralHorn = (
    baseX: number,
    baseY: number,
    c1x: number,
    c1y: number,
    c2x: number,
    c2y: number,
    tipX: number,
    tipY: number,
    thickness: number,
  ) => {
    const steps = 16;
    const pts: { x: number; y: number; w: number }[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const v = 1 - u;
      const x = v * v * v * baseX + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * tipX;
      const y = v * v * v * baseY + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * tipY;
      pts.push({ x, y, w: lerp(thickness, thickness * 0.24, Math.pow(u, 0.85)) });
    }
    const edgeA: [number, number][] = [];
    const edgeB: [number, number][] = [];
    for (let i = 0; i < pts.length; i += 1) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const p = pts[i];
      edgeA.push([p.x + nx * p.w * 0.5, p.y + ny * p.w * 0.5]);
      edgeB.push([p.x - nx * p.w * 0.5, p.y - ny * p.w * 0.5]);
    }
    ctx.beginPath();
    ctx.moveTo(edgeA[0][0], edgeA[0][1]);
    for (let i = 1; i < edgeA.length; i += 1) ctx.lineTo(edgeA[i][0], edgeA[i][1]);
    ctx.quadraticCurveTo(tipX, tipY - 1.4, tipX, tipY);
    for (let i = edgeB.length - 1; i >= 0; i -= 1) ctx.lineTo(edgeB[i][0], edgeB[i][1]);
    ctx.closePath();
    const hornGrad = ctx.createLinearGradient(baseX, baseY, tipX, tipY);
    hornGrad.addColorStop(0, '#3D2A34');
    hornGrad.addColorStop(0.55, hornBase);
    hornGrad.addColorStop(1, '#1D1420');
    ctx.fillStyle = hornGrad;
    ctx.fill();

    // Corkscrew ridge grooves twisting across the horn.
    ctx.strokeStyle = 'rgba(255, 237, 213, 0.3)';
    ctx.lineWidth = Math.max(0.85, thickness * 0.15);
    for (let i = 2; i < pts.length - 1; i += 2) {
      const a = edgeA[i];
      const b = edgeB[i];
      const twist = (i % 4 === 0 ? 1 : -1) * 1.5;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.quadraticCurveTo((a[0] + b[0]) / 2 + twist, (a[1] + b[1]) / 2 - twist, b[0], b[1]);
      ctx.stroke();
    }

    // Golden rim light along the sun-facing edge of the horn.
    const sumA = edgeA.reduce((acc, p) => acc + p[0], 0);
    const sumB = edgeB.reduce((acc, p) => acc + p[0], 0);
    const rim = sumA >= sumB ? edgeA : edgeB;
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.5 + 0.4 * sunGlow).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rim[0][0], rim[0][1]);
    for (let i = 1; i < rim.length; i += 1) ctx.lineTo(rim[i][0], rim[i][1]);
    ctx.stroke();
  };

  drawSpiralHorn(3, -121, -11, -129, -16, -150, -1, -161, 5.6);
  drawSpiralHorn(15, -121, 28, -131, 34, -152, 20, -167, 5.8);
  ctx.restore();

  /* --- Electric Indigo scarf: fluttering tails + wrapped neck band --- */
  const flutter = reducedMotion ? 0 : 1;
  const drawScarfTail = (
    len: number,
    width: number,
    baseY: number,
    phase: number,
    droop: number,
    shade: string,
  ) => {
    const segments = 8;
    const top: [number, number][] = [];
    const bottom: [number, number][] = [];
    for (let i = 0; i <= segments; i += 1) {
      const u = i / segments;
      const px = -13 - u * len;
      const wave =
        Math.sin(t * 2.05 * flutter - u * 4.6 + phase) *
        (1.2 + u * 7.2) *
        (0.45 + 0.55 * g) *
        flutter;
      const py = baseY + droop * u + wave;
      const half = lerp(width * 0.5, width * 0.16, u);
      top.push([px, py - half]);
      bottom.push([px, py + half]);
    }
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < top.length; i += 1) ctx.lineTo(top[i][0], top[i][1]);
    for (let i = bottom.length - 1; i >= 0; i -= 1) ctx.lineTo(bottom[i][0], bottom[i][1]);
    ctx.closePath();
    ctx.fillStyle = shade;
    ctx.fill();
    // Soft indigo highlight along the upper fold.
    ctx.strokeStyle = 'rgba(199, 210, 254, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < top.length; i += 1) ctx.lineTo(top[i][0], top[i][1]);
    ctx.stroke();
  };

  // Back tail first (deeper indigo), then the brighter front tail.
  drawScarfTail(44, 7.6, -93, 2.2, 8, '#4338CA');
  drawScarfTail(58, 9.2, -96, 0, 10, '#4F46E5');

  // Wrapped band around the base of the neck.
  const scarfBand = ctx.createLinearGradient(-20, -100, 22, -90);
  scarfBand.addColorStop(0, '#3730A3');
  scarfBand.addColorStop(0.45, '#4F46E5');
  scarfBand.addColorStop(0.82, '#6366F1');
  scarfBand.addColorStop(1, '#818CF8');
  ctx.fillStyle = scarfBand;
  ctx.beginPath();
  ctx.moveTo(-19, -92);
  ctx.quadraticCurveTo(0, -86, 20, -93);
  ctx.quadraticCurveTo(22, -99, 20, -102);
  ctx.quadraticCurveTo(0, -96, -18, -101);
  ctx.quadraticCurveTo(-21, -97, -19, -92);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(199, 210, 254, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-15, -96.5);
  ctx.quadraticCurveTo(0, -91, 17, -97.5);
  ctx.stroke();
  // Knot at the back-left of the neck.
  ctx.fillStyle = '#4338CA';
  ctx.beginPath();
  ctx.ellipse(-14, -95.5, 4.6, 3.6, -0.35, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(129, 140, 248, 0.85)';
  ctx.beginPath();
  ctx.ellipse(-13, -96.6, 2.4, 1.5, -0.35, 0, TAU);
  ctx.fill();

  /* --- Golden rim lighting from the sun on right-facing edges ------- */
  ctx.save();
  ctx.shadowColor = 'rgba(251, 191, 36, 0.85)';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = `rgba(251, 191, 36, ${(0.5 + 0.42 * sunGlow).toFixed(3)})`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(25.5, -90);
  ctx.bezierCurveTo(23, -78, 24, -66, 21, -56);
  ctx.stroke();
  ctx.strokeStyle = `rgba(254, 243, 199, ${(0.55 + 0.35 * sunGlow).toFixed(3)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(18, -96.5);
  ctx.bezierCurveTo(24, -96, 27, -93, 26, -88);
  ctx.stroke();
  // Sun-kissed right hind leg edge.
  ctx.strokeStyle = `rgba(251, 191, 36, ${(0.35 + 0.35 * sunGlow).toFixed(3)})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(21.5, -46);
  ctx.quadraticCurveTo(20, -26, 17, -7);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function hashFraction(value: number): number {
  return value - Math.floor(value);
}

/**
 * Screen-space finale light: enlarged radiant sun, warm bloom, volumetric
 * god-rays fanning across the sky, focused beams and a golden pool landing on
 * the Markhor's back/shoulders, plus upward-drifting golden light particles.
 */
function drawFinaleAtmosphere(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  finale: FinaleState,
  cam: FinaleCamera,
  timeSeconds: number,
  reducedMotion: boolean,
): void {
  const glow = clamp(finale.sunGlow, 0, 1);
  if (glow <= 0.001) return;
  const W = m.width;
  const H = m.height;
  const t = reducedMotion ? timeSeconds * 0.25 : timeSeconds;
  // Screen-space sun: the finale shadows the baked sky sun with this enlarged
  // sun before the camera pans, then keeps it anchored upper-right while the
  // Markhor settles center-right (~60% W) beneath its beams.
  const sx = m.sunX;
  const sy = m.sunY;
  const heroFeet = projectFinalePoint(cam, m.heroX, m.groundTop + 8);
  const targetX = heroFeet.x + 4 * cam.zoom;
  const targetY = heroFeet.y - 52 * cam.zoom;
  const pulse = reducedMotion ? 0.92 : 0.9 + 0.1 * Math.sin(timeSeconds * 0.75);
  const g = glow * pulse;
  const reach = Math.hypot(W, H) * 1.25;
  const baseAngle = Math.atan2(targetY - sy, targetX - sx);

  ctx.save();

  // 1. Warm sun bloom washing over the scene.
  const bloomR = Math.max(W, H) * (0.58 + 0.22 * g);
  const bloom = ctx.createRadialGradient(sx, sy, 0, sx, sy, bloomR);
  bloom.addColorStop(0, `rgba(255, 251, 235, ${(0.62 * g).toFixed(3)})`);
  bloom.addColorStop(0.14, `rgba(253, 230, 138, ${(0.5 * g).toFixed(3)})`);
  bloom.addColorStop(0.34, `rgba(251, 191, 36, ${(0.26 * g).toFixed(3)})`);
  bloom.addColorStop(0.62, `rgba(245, 158, 11, ${(0.11 * g).toFixed(3)})`);
  bloom.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, W, H);

  // 2. Enlarged radiant sun disc with a white-hot core.
  const discR = m.sunRadius * cam.zoom * (1.08 + 0.16 * g);
  const disc = ctx.createRadialGradient(
    sx - discR * 0.22,
    sy - discR * 0.24,
    discR * 0.04,
    sx,
    sy,
    discR,
  );
  disc.addColorStop(0, 'rgba(255, 255, 246, 1)');
  disc.addColorStop(0.42, 'rgba(254, 243, 199, 0.98)');
  disc.addColorStop(0.78, 'rgba(251, 191, 36, 0.96)');
  disc.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sx, sy, discR * 1.14, 0, TAU);
  ctx.fill();

  // 3. Volumetric god-rays fanning from the sun across the sunlit sky.
  const rayCount = 9;
  for (let i = 0; i < rayCount; i += 1) {
    const f = i / (rayCount - 1);
    const sway = reducedMotion ? 0 : Math.sin(t * 0.32 + i * 1.7) * 0.035;
    const theta = baseAngle + lerp(-0.78, 0.3, f) + sway;
    const halfWidth = 0.024 + 0.02 * (0.5 + 0.5 * Math.sin(i * 2.3 + 0.6));
    const len = reach * (0.78 + 0.22 * Math.sin(i * 1.9 + 0.4));
    const grad = ctx.createLinearGradient(
      sx,
      sy,
      sx + Math.cos(theta) * len,
      sy + Math.sin(theta) * len,
    );
    grad.addColorStop(0, `rgba(253, 230, 138, ${(0.36 * g).toFixed(3)})`);
    grad.addColorStop(0.35, `rgba(251, 191, 36, ${(0.15 * g).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(theta - halfWidth) * len, sy + Math.sin(theta - halfWidth) * len);
    ctx.lineTo(sx + Math.cos(theta + halfWidth) * len, sy + Math.sin(theta + halfWidth) * len);
    ctx.closePath();
    ctx.fill();
  }

  // 4. Focused beams + golden pool landing on the Markhor's back and shoulders.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const [offset, spread] of [
    [-22, 26],
    [0, 34],
    [22, 24],
  ] as const) {
    const px = targetX + offset * cam.zoom;
    const py = targetY + 8 * cam.zoom;
    const dx = px - sx;
    const dy = py - sy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const w0 = 3;
    const w1 = spread * cam.zoom;
    const beam = ctx.createLinearGradient(sx, sy, px, py);
    beam.addColorStop(0, `rgba(254, 243, 199, ${(0.38 * g).toFixed(3)})`);
    beam.addColorStop(0.55, `rgba(251, 191, 36, ${(0.16 * g).toFixed(3)})`);
    beam.addColorStop(1, `rgba(253, 230, 138, ${(0.24 * g).toFixed(3)})`);
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(sx + nx * w0, sy + ny * w0);
    ctx.lineTo(sx - nx * w0, sy - ny * w0);
    ctx.lineTo(px - nx * w1, py - ny * w1);
    ctx.quadraticCurveTo(px + dx * 0.04, py + dy * 0.04, px + nx * w1, py + ny * w1);
    ctx.closePath();
    ctx.fill();
  }
  const shoulderGlow = ctx.createRadialGradient(
    targetX,
    targetY,
    2,
    targetX,
    targetY,
    92 * cam.zoom,
  );
  shoulderGlow.addColorStop(0, `rgba(253, 230, 138, ${(0.36 * g).toFixed(3)})`);
  shoulderGlow.addColorStop(0.5, `rgba(251, 191, 36, ${(0.15 * g).toFixed(3)})`);
  shoulderGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = shoulderGlow;
  const glowSpan = 100 * cam.zoom;
  ctx.fillRect(targetX - glowSpan, targetY - glowSpan, glowSpan * 2, glowSpan * 2);
  ctx.restore();

  // 5. Upward-drifting golden light particles around the hero and rays
  // (reduced motion holds a calm, static scatter of warm glints instead).
  // Each halo reuses a small pre-baked glow sprite so no radial gradient is
  // allocated per particle per frame.
  const particleCount = reducedMotion ? 10 : 26;
  ctx.save();
  for (let i = 0; i < particleCount; i += 1) {
    const seed = i * 12.9898 + 4.1414;
    const h1 = hashFraction(Math.sin(seed) * 43758.5453);
    const h2 = hashFraction(Math.sin(seed * 1.71 + 1.3) * 24634.6345);
    const h3 = hashFraction(Math.sin(seed * 2.37 + 2.1) * 15731.743);
    const speed = 0.045 + 0.05 * h3;
    const life = reducedMotion ? h3 : hashFraction(t * speed + h1);
    const rise = (reducedMotion ? 0.2 + 0.55 * h1 : life) * 250 * cam.zoom;
    const baseX = cam.tx + lerp(-150, 330, h2) * cam.zoom;
    const sway = reducedMotion
      ? 0
      : Math.sin(life * TAU * 1.4 + h3 * TAU) * (8 + 10 * h1) * cam.zoom;
    const px = baseX + sway;
    const py = cam.ty + 14 * cam.zoom - rise;
    const fade = Math.sin(Math.PI * life);
    const alpha = (reducedMotion ? 0.55 : fade * fade) * g * (0.6 + 0.4 * (i % 3 === 0 ? 1 : 0.5));
    if (alpha <= 0.01) continue;
    const size = (1.5 + 2.6 * h3) * cam.zoom;
    const color =
      i % 4 === 0
        ? '253, 230, 138'
        : i % 4 === 1
          ? '251, 191, 36'
          : i % 4 === 2
            ? '245, 158, 11'
            : '255, 247, 214';
    const haloR = size * 3.4;
    ctx.globalAlpha = alpha;
    ctx.drawImage(getFinaleGlowSprite(color), px - haloR, py - haloR, haloR * 2, haloR * 2);
    ctx.fillStyle = `rgba(255, 251, 235, ${(alpha * 0.85).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, size * 0.55, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

/** Pre-baked warm radial halos shared by the finale's rising light motes. */
const finaleGlowSprites = new Map<string, HTMLCanvasElement>();

function getFinaleGlowSprite(rgb: string): HTMLCanvasElement {
  const cached = finaleGlowSprites.get(rgb);
  if (cached) return cached;
  const sprite = document.createElement('canvas');
  sprite.width = 128;
  sprite.height = 128;
  const sctx = get2d(sprite);
  const glow = sctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, `rgba(${rgb}, 1)`);
  glow.addColorStop(0.4, `rgba(${rgb}, 0.35)`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  sctx.fillStyle = glow;
  sctx.fillRect(0, 0, 128, 128);
  finaleGlowSprites.set(rgb, sprite);
  return sprite;
}

/* ------------------------------------------------------------------ */
/* Finale blowing sand — golden / frost-white grains across the fade   */
/* ------------------------------------------------------------------ */

/** Golden + frost-white sand palette (matches the Sunlit Horizon tokens). */
const SAND_COLORS = [
  '#FBBF24',
  '#FDE68A',
  '#F59E0B',
  '#FCD34D',
  '#FFFFFF',
  '#FFFBEB',
  '#F8FAFC',
  '#E0F2FE',
] as const;
const SAND_GLOW_COLORS = ['251, 191, 36', '253, 230, 138', '255, 255, 255', '224, 242, 254'] as const;

/** Deterministic 0..1 hash for sand grain jitter (no per-frame RNG state). */
function sandHash(a: number, b: number, c: number): number {
  const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/** One deterministic wind-blown sand grain drifting across the bottom fade. */
interface FinaleSandGrain {
  /** Starting horizontal phase in the wrap span (0..1). */
  xSeed: number;
  /** Normalized height inside the bottom sand band (0 = top, 1 = bottom). */
  yFraction: number;
  /** Rightward wind speed (px/s). */
  speed: number;
  /** Gentle vertical drift (px/s, positive = downward). */
  driftY: number;
  bobAmp: number;
  bobFreq: number;
  phase: number;
  /** Tail length in px for the occasional wind-streak grain (0 = round grain). */
  streak: number;
  size: number;
  color: string;
  /** Golden halo sprite tint for the occasional glinting grain. */
  glintRgb: string | null;
  baseAlpha: number;
  shimmerFreq: number;
  shimmerPhase: number;
}

/**
 * Screen-space blowing sand that accompanies the HTML caption overlay.
 * Particles are pre-seeded per viewport (deterministic, pure function of
 * elapsed finale time) and drift left→right across the lower fade zone;
 * there is no text drawing here — captions live in the DOM overlay.
 */
class FinaleSandField {
  private key = '';
  private grains: FinaleSandGrain[] = [];

  clear(): void {
    this.key = '';
    this.grains = [];
  }

  private ensure(width: number, height: number): FinaleSandGrain[] {
    const key = `${width}x${height}`;
    if (key === this.key) return this.grains;
    this.key = key;
    const count = Math.round(clamp(width / 8, 80, 170));
    const grains: FinaleSandGrain[] = [];
    for (let i = 0; i < count; i += 1) {
      const hSeed = sandHash(i, 1.7, 2.3);
      const hY = sandHash(i, 2.9, 4.1);
      const hSpeed = sandHash(i, 5.3, 6.7);
      const hSize = sandHash(i, 7.9, 8.3);
      const hColor = sandHash(i, 10.1, 11.7);
      const glint = i % 8 === 0;
      const streak = i % 4 === 0;
      const goldIndex = Math.floor(hColor * 4) % 4;
      const frostIndex = 4 + (Math.floor(hColor * 11.3) % 4);
      grains.push({
        xSeed: hSeed,
        // Bias density toward the lower part of the fade zone where captions dissolve.
        yFraction: Math.pow(hY, 0.78),
        speed: 34 + 96 * hSpeed + (streak ? 26 : 0),
        driftY: (sandHash(i, 12.3, 13.9) - 0.5) * 9,
        bobAmp: 4 + 12 * sandHash(i, 14.1, 15.7),
        bobFreq: 0.65 + 1.7 * sandHash(i, 16.3, 17.9),
        phase: TAU * sandHash(i, 18.1, 19.3),
        streak: streak ? 5 + 8 * sandHash(i, 20.7, 21.1) : 0,
        size: 0.85 + (glint ? 1.6 : 1.05) * hSize,
        color: hColor < 0.6 ? SAND_COLORS[goldIndex] : SAND_COLORS[frostIndex],
        glintRgb: glint
          ? SAND_GLOW_COLORS[Math.floor(hColor * SAND_GLOW_COLORS.length) % SAND_GLOW_COLORS.length]
          : null,
        baseAlpha: 0.28 + 0.56 * sandHash(i, 22.3, 23.9),
        shimmerFreq: 1.6 + 4.2 * sandHash(i, 24.7, 25.3),
        shimmerPhase: TAU * sandHash(i, 26.9, 27.7),
      });
    }
    this.grains = grains;
    return grains;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    elapsed: number,
    reducedMotion: boolean,
  ): void {
    if (reducedMotion) return;
    const travel = FINALE_TIMING.captionTravelSeconds;
    const rel = elapsed - FINALE_TIMING.captionsStartSeconds;
    if (rel < 0 || rel > travel) return;

    // Fade the field in as the captions enter and let it settle with the last fade.
    const fadeIn = smoothstep01(rel / 0.9);
    const fadeOut = 1 - smoothstep01((rel - (travel - 2.6)) / 2.6);
    const envelope = fadeIn * fadeOut;
    if (envelope <= 0.004) return;

    const grains = this.ensure(width, height);
    const groundTop = height - Math.min(Math.max(height * 0.23, 84), 210);
    const bandTop = height * 0.54;
    const bandBottom = Math.min(height * 0.88, groundTop + height * 0.06);
    const bandSpan = Math.max(1, bandBottom - bandTop);
    const wrapSpan = width + 140;
    // Slow breathing gust so the wind never feels mechanical.
    const gust = Math.sin(rel * 0.44 + 0.6) * 0.08 + Math.sin(rel * 0.17 + 2.1) * 0.04;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (const grain of grains) {
      const x = mod(grain.xSeed * wrapSpan + grain.speed * rel * (1 + gust), wrapSpan) - 70;
      const y =
        bandTop +
        grain.yFraction * bandSpan +
        grain.driftY * rel +
        Math.sin(rel * grain.bobFreq + grain.phase) * grain.bobAmp +
        Math.sin(rel * 0.52 + grain.yFraction * 5.2) * 5;
      const yFade =
        smoothstep01((y - (bandTop - 18)) / 34) * smoothstep01((bandBottom + 18 - y) / 34);
      const xFade = smoothstep01((x + 34) / 62) * smoothstep01((width + 34 - x) / 62);
      const shimmer = 0.74 + 0.26 * Math.sin(rel * grain.shimmerFreq + grain.shimmerPhase);
      const alpha = envelope * grain.baseAlpha * yFade * xFade * shimmer;
      if (alpha <= 0.012) continue;

      const size = grain.size;
      if (grain.streak > 0) {
        const len = grain.streak * (1 + Math.abs(gust) * 2.5);
        ctx.globalAlpha = alpha * 0.5;
        ctx.strokeStyle = grain.color;
        ctx.lineWidth = Math.max(0.7, size * 0.62);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - len, y - len * 0.045);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      if (grain.glintRgb) {
        const pulse = 0.82 + 0.18 * Math.sin(rel * grain.shimmerFreq * 1.35 + grain.shimmerPhase);
        const haloR = size * 5.4 * pulse;
        ctx.globalAlpha = alpha * 0.5;
        ctx.drawImage(getFinaleGlowSprite(grain.glintRgb), x - haloR, y - haloR, haloR * 2, haloR * 2);
        const starR = size * (2.2 + 0.65 * pulse);
        ctx.save();
        ctx.globalAlpha = alpha * 0.58;
        ctx.strokeStyle = '#FFFBEB';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(x - starR, y);
        ctx.lineTo(x + starR, y);
        ctx.moveTo(x, y - starR);
        ctx.lineTo(x, y + starR);
        ctx.stroke();
        ctx.restore();
      }

      ctx.globalAlpha = alpha;
      ctx.fillStyle = grain.color;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, TAU);
      ctx.fill();
      if (
        (grain.color === '#FBBF24' ||
          grain.color === '#FDE68A' ||
          grain.color === '#FCD34D' ||
          grain.color === '#F59E0B') &&
        size > 1.05
      ) {
        // Tiny sunlit core on the larger golden grains.
        ctx.globalAlpha = alpha * 0.65;
        ctx.fillStyle = '#FFFBEB';
        ctx.beginPath();
        ctx.arc(x - size * 0.24, y - size * 0.24, size * 0.42, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

/**
 * Subtle cinematic letterbox: Deep Slate bars ease in to 28 px at the top and
 * bottom while the camera pushes in; a faint warm hairline along the inner
 * edge catches the summit sunlight. Reduced motion fades them in place.
 */
function drawFinaleLetterbox(
  ctx: CanvasRenderingContext2D,
  m: SceneMetrics,
  elapsed: number,
  reducedMotion: boolean,
): void {
  const W = m.width;
  const H = m.height;
  const target = FINALE_TIMING.letterboxPx;
  const appear = smoothstep01(elapsed / (reducedMotion ? 0.45 : 1.15));
  if (appear <= 0.002) return;
  const barH = reducedMotion ? target : target * appear;

  ctx.save();
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, W, barH);
  ctx.fillRect(0, H - barH, W, barH);

  // Warm sunlit hairline along the inner rim of each bar.
  const rim = ctx.createLinearGradient(0, 0, W, 0);
  rim.addColorStop(0, 'rgba(245, 158, 11, 0)');
  rim.addColorStop(0.24, `rgba(251, 191, 36, ${(0.42 * appear).toFixed(3)})`);
  rim.addColorStop(0.7, `rgba(253, 230, 138, ${(0.6 * appear).toFixed(3)})`);
  rim.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = rim;
  const rimY = barH > 0.5 ? barH - 0.75 : 0;
  ctx.fillRect(0, rimY, W, 1.5);
  const bottomGrad = ctx.createLinearGradient(0, 0, W, 0);
  bottomGrad.addColorStop(0, 'rgba(245, 158, 11, 0)');
  bottomGrad.addColorStop(0.3, `rgba(251, 191, 36, ${(0.26 * appear).toFixed(3)})`);
  bottomGrad.addColorStop(0.78, `rgba(251, 191, 36, ${(0.34 * appear).toFixed(3)})`);
  bottomGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, H - barH + 0.75, W, 1.5);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Renderer facade                                                     */
/* ------------------------------------------------------------------ */

interface TileLayer {
  canvas: HTMLCanvasElement;
  y: number;
  h: number;
}

interface MountainTile extends TileLayer {
  factor: number;
}

interface SceneCache {
  /** Full sky + sun baking, one per season (index = season index). */
  sky: TileLayer[];
  /**
   * Sun-less sky per season. The finale cross-fades into these while its
   * screen-space sun (fixed under the top-right bloom) takes over, so the sun
   * stays perfectly still while the camera pans the Markhor center-right.
   */
  finaleSky: TileLayer[];
  /** Three parallax mountain bands per season: [season][band]. */
  mountains: MountainTile[][];
  haze: TileLayer[];
  rays: TileLayer[];
  ground: TileLayer[];
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private metrics: SceneMetrics = computeMetrics(1280, 720);
  private cache: SceneCache | null = null;
  private heroImage: HTMLImageElement | null = null;
  private heroRig: HeroRig | null = null;
  private eagleImage: HTMLImageElement | null = null;
  private pendingImages: HTMLImageElement[] = [];
  private reducedMotion = false;
  /** Tracks touchdown edges so the knee-bend squash recovers over a crisp 120ms. */
  private wasGrounded = true;
  private landSquashStart = Number.NEGATIVE_INFINITY;
  /** Quantized cache for the blended foreground ground palette during a season cross-fade. */
  private groundBlendKey = '';
  private groundBlend: GroundPalette | null = null;
  /** Screen-space blowing golden/white sand that drifts across the caption fade. */
  private readonly finaleSand = new FinaleSandField();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = get2d(canvas);
    // Warm the finale serif during gameplay so the HTML caption overlay never
    // swaps from a fallback face when it mounts ~10 s into the finish sequence.
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.load('600 28px "Cormorant Garamond"').catch(() => undefined);
      void document.fonts.load('italic 600 28px "Cormorant Garamond"').catch(() => undefined);
    }
  }

  /** Loads the sprite assets; calls onReady whenever a sprite finishes loading. */
  loadImages(onReady: () => void): void {
    const load = (src: string, onLoad: (img: HTMLImageElement) => void) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        onLoad(img);
        onReady();
      };
      img.onerror = () => {
        // Keep the clean vector fallback when an asset cannot be loaded.
      };
      img.src = src;
      this.pendingImages.push(img);
    };

    load(HERO_SRC, (img) => {
      this.heroImage = img;
      // Split the sprite into torso + two-bone legs (thigh + shin/boot) for the run cycle.
      this.heroRig = buildHeroRig(img);
    });
    load(BIRD_SRC, (img) => {
      this.eagleImage = img;
    });
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  /** Sizes the DPR bitmap and rebuilds every baked tile for the new layout. */
  resize(width: number, height: number, dpr: number): void {
    if (!(width > 0) || !(height > 0)) return;
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.metrics = computeMetrics(width, height);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    // Bilinear 'low' keeps the 1:1 baked layers pixel-sharp while avoiding the
    // expensive resampling path Chromium uses for 'medium'/'high'. Measured:
    // ~36-41 fps -> ~60 fps on an integrated GPU (same visuals).
    this.ctx.imageSmoothingQuality = 'low';
    this.cache = null;
    this.finaleSand.clear();
  }

  /**
   * Renders one frame. `alpha` (0..1) is the fraction of the next fixed step
   * already accumulated, used to interpolate camera scroll and jump height.
   */
  render(state: RenderState, timeSeconds: number, alpha = 0): void {
    if (this.width <= 0 || this.height <= 0) return;
    const cache = this.ensureCache();
    const m = this.metrics;
    const ctx = this.ctx;
    const { width: W, height: H } = this;
    const blend = clamp(alpha, 0, 1);
    const cameraX = lerp(state.prevCameraX, state.cameraX, blend);
    const elevation = lerp(state.player.prevElevation, state.player.elevation, blend);
    const sprite = hasSprite(this.eagleImage);

    // Seasonal atmosphere is sampled from the interpolated camera position so
    // the 35 m cross-fade at 250 / 500 / 750 m stays perfectly smooth.
    const meters = clamp(cameraX / WORLD.pixelsPerMeter, 0, WORLD.courseLengthMeters);
    const seasonBlend = getSeasonBlend(meters);
    const palFrom = SEASON_PALETTES[seasonBlend.fromIndex];
    const palTo = SEASON_PALETTES[seasonBlend.toIndex];
    const crossT = seasonBlend.t;
    const frameGround = this.resolveGroundBlend(seasonBlend);

    // Touchdown edge → 0..1 landing squash envelope (0.84 scaleY → 1 in 120ms).
    // Also tracks the finale autopilot's automatic summit leap.
    let landSquash = 0;
    if (state.phase === 'running' || state.phase === 'victory') {
      if (!this.wasGrounded && state.player.grounded && state.resetWipe <= 0.001) {
        this.landSquashStart = timeSeconds;
      }
      const landElapsed = timeSeconds - this.landSquashStart;
      if (
        state.player.grounded &&
        landElapsed >= 0 &&
        landElapsed < HERO_MOTION.landSquashRecovery
      ) {
        landSquash = 1 - smoothstep01(landElapsed / HERO_MOTION.landSquashRecovery);
      }
    } else {
      this.landSquashStart = Number.NEGATIVE_INFINITY;
    }
    this.wasGrounded = state.player.grounded;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);

    // 1000 m Spectator Finale: own the camera (ease-in-out pan + 1.18x zoom)
    // and cross-fade the side runner into the back-view sun-gaze silhouette.
    const finaleActive = state.phase === 'victory';
    const finale = state.finale;
    const finaleCam = finaleActive
      ? computeFinaleCamera(m, finale.cameraProgress, timeSeconds, this.reducedMotion)
      : null;
    const backViewAlpha = finaleActive ? smoothstep01(finale.gazeProgress) : 0;
    const sideAlpha = finaleActive
      ? 1 - smoothstep01(clamp(finale.gazeProgress * 1.06, 0, 1))
      : 1;

    ctx.save();
    // Whole-scene camera shake (snapped to device pixels so tiles stay crisp);
    // the finale camera replaces it with a projected zoom/pan about hero feet.
    const shakeX = Math.round(state.shakeX * this.dpr) / this.dpr;
    const shakeY = Math.round(state.shakeY * this.dpr) / this.dpr;
    if (finaleCam) {
      ctx.translate(finaleCam.tx + shakeX, finaleCam.ty + shakeY);
      ctx.scale(finaleCam.zoom, finaleCam.zoom);
      ctx.translate(-finaleCam.fx, -finaleCam.fy);
    } else {
      ctx.translate(shakeX, shakeY);
    }

    // Layer 1 — sky, drifting clouds, parallax mountains and horizon haze.
    // Each season's static backdrop is pre-baked once; transitions cross-fade
    // the incoming season over the outgoing one with a single globalAlpha.
    // In the finale the baked sun cross-fades into a sun-less sky while the
    // screen-space finale sun takes over in place, so the sun never drifts
    // off-frame when the camera pans the Markhor to center-right.
    const sunlessBlend = finaleActive ? smoothstep01(finale.sunGlow) : 0;
    const drawSkyBackdrop = (
      layer: TileLayer,
      weight: number,
      extendLeft: boolean,
    ) => {
      if (weight <= 0.001) return;
      ctx.save();
      ctx.globalAlpha = weight;
      ctx.drawImage(layer.canvas, 0, layer.y, W, layer.h);
      // The pan exposes scene x < 0; the sun-less sky is horizontally cohesive,
      // so one extra tile to the left fills it seamlessly.
      if (extendLeft) ctx.drawImage(layer.canvas, -W, layer.y, W, layer.h);
      ctx.restore();
    };
    const drawSky = (index: number, weight: number) => {
      if (weight <= 0.001) return;
      const sunlitWeight = weight * (1 - sunlessBlend);
      const finaleWeight = weight * sunlessBlend;
      drawSkyBackdrop(cache.sky[index], sunlitWeight, false);
      drawSkyBackdrop(cache.finaleSky[index], finaleWeight, finaleActive);
    };
    drawSky(seasonBlend.fromIndex, 1);
    if (crossT > 0) drawSky(seasonBlend.toIndex, crossT);

    const cloudShade = crossT > 0 ? lerpHex(palFrom.cloudShade, palTo.cloudShade, crossT) : palFrom.cloudShade;
    paintClouds(ctx, m, timeSeconds, cameraX, !this.reducedMotion, cloudShade, finaleActive);

    const drawMountains = (index: number, weight: number) => {
      if (weight <= 0.001) return;
      ctx.save();
      ctx.globalAlpha = weight;
      for (const tile of cache.mountains[index]) {
        const offset = Math.round(mod(cameraX * tile.factor, W) * this.dpr) / this.dpr;
        ctx.drawImage(tile.canvas, -offset, tile.y, W, tile.h);
        ctx.drawImage(tile.canvas, -offset + W, tile.y, W, tile.h);
        if (finaleActive) ctx.drawImage(tile.canvas, -offset - W, tile.y, W, tile.h);
      }
      ctx.restore();
    };
    drawMountains(seasonBlend.fromIndex, 1);
    if (crossT > 0) drawMountains(seasonBlend.toIndex, crossT);

    const drawHaze = (index: number, weight: number) => {
      if (weight <= 0.001) return;
      const layer = cache.haze[index];
      ctx.save();
      ctx.globalAlpha = weight;
      ctx.drawImage(layer.canvas, 0, layer.y, W, layer.h);
      if (finaleActive) ctx.drawImage(layer.canvas, -W, layer.y, W, layer.h);
      ctx.restore();
    };
    drawHaze(seasonBlend.fromIndex, 1);
    if (crossT > 0) drawHaze(seasonBlend.toIndex, crossT);

    // Sunlit god-rays (cached layer, gentle breathing alpha) across the 2D peaks.
    const rayBreath = this.reducedMotion ? 0.92 : 0.84 + 0.14 * Math.sin(timeSeconds * 0.42);
    const drawRays = (index: number, weight: number) => {
      if (weight <= 0.001) return;
      const layer = cache.rays[index];
      ctx.save();
      ctx.globalAlpha = rayBreath * weight;
      ctx.drawImage(layer.canvas, 0, layer.y, W, layer.h);
      ctx.restore();
    };
    drawRays(seasonBlend.fromIndex, 1 - crossT);
    if (crossT > 0) drawRays(seasonBlend.toIndex, crossT);

    // Seasonal ambient particles: spring petals, summer pollen, autumn leaves, winter snow.
    drawAmbientMotes(ctx, m, timeSeconds, this.reducedMotion, false, seasonBlend);

    // Layer 2 — foreground grass + soil scrolling at full run speed, cut cleanly
    // around every canyon gap with an even-odd clip.
    const groundOffset = Math.round(mod(cameraX, W) * this.dpr) / this.dpr;
    const cutTop = m.groundTop - 26;
    const groundClip = new Path2D();
    // In the finale the camera pans/zooms past scene x = 0, so widen the soil
    // clip leftwards (the extra ground tile is drawn below) to keep the lower
    // foreground seamless under the zoomed overlook.
    groundClip.rect(finaleActive ? -W - 4 : -2, cutTop, finaleActive ? W * 2 + 8 : W + 4, H - cutTop + 4);
    for (const gap of state.gaps) {
      const sx = gap.x - cameraX;
      if (sx > W + 12 || sx + gap.width < -12) continue;
      groundClip.rect(sx, cutTop - 1, gap.width, H - cutTop + 6);
    }
    ctx.save();
    ctx.clip(groundClip, 'evenodd');
    const drawGround = (index: number, weight: number) => {
      if (weight <= 0.001) return;
      const layer = cache.ground[index];
      ctx.save();
      ctx.globalAlpha = weight;
      if (finaleActive) {
        ctx.drawImage(layer.canvas, -groundOffset - W, layer.y, W, layer.h);
      }
      ctx.drawImage(layer.canvas, -groundOffset, layer.y, W, layer.h);
      ctx.drawImage(layer.canvas, -groundOffset + W, layer.y, W, layer.h);
      ctx.restore();
    };
    drawGround(seasonBlend.fromIndex, 1);
    if (crossT > 0) drawGround(seasonBlend.toIndex, crossT);
    ctx.restore();
    // Abyss cut, cliff walls, golden mist and any rising/locked bridge block.
    drawGapsFrame(ctx, m, state, cameraX, timeSeconds, this.reducedMotion, frameGround);
    // Final Winner Summit portal + banner at the 1000 m finish.
    drawSummitPortal(ctx, m, cameraX, timeSeconds, this.reducedMotion, state.phase === 'victory');
    // Interactive top grass blades bend away as the Markhor sprints or slides past.
    drawInteractiveGrass(
      ctx,
      m,
      state,
      cameraX,
      timeSeconds,
      this.reducedMotion,
      frameGround,
      finaleActive,
    );
    // 1000 m finale: sunlit summit overlook the autopilot eases onto.
    if (finaleActive) {
      drawSummitOverlook(ctx, m, cameraX, timeSeconds, this.reducedMotion, finale);
    }

    // Layer 3 — cacti and the Markhor.
    drawEagleShadows(ctx, m, state, cameraX, sprite);
    drawCactiFrame(ctx, m, state, cameraX, frameGround, timeSeconds, this.reducedMotion);
    drawHeroFrame(
      ctx,
      m,
      state,
      this.heroImage,
      this.heroRig,
      elevation,
      timeSeconds,
      this.reducedMotion,
      landSquash,
      cameraX,
      frameGround,
      sideAlpha,
    );
    // Heroic back-view silhouette gazing up at the sun (cross-faded in).
    if (finaleActive) {
      drawMarkhorBackView(
        ctx,
        m,
        timeSeconds,
        backViewAlpha,
        finale.gazeProgress,
        finale.sunGlow,
        this.reducedMotion,
      );
    }

    // Layer 4 — incoming eagles, foreground motes, particles, floating text, warning.
    drawEaglesFrame(ctx, m, state, cameraX, timeSeconds, this.eagleImage);
    drawAmbientMotes(ctx, m, timeSeconds, this.reducedMotion, true, seasonBlend);
    drawParticlesFrame(ctx, m, state, cameraX);
    drawFloatingTextsFrame(ctx, m, state, cameraX);
    drawEagleWarnings(ctx, m, state, timeSeconds, sprite);

    ctx.restore();

    // Screen-space finale light, blowing sand and cinematic letterbox bars.
    if (finaleActive && finaleCam) {
      drawFinaleAtmosphere(ctx, m, finale, finaleCam, timeSeconds, this.reducedMotion);
      this.finaleSand.draw(ctx, W, H, finale.elapsed, this.reducedMotion);
      drawFinaleLetterbox(ctx, m, finale.elapsed, this.reducedMotion);
    }

    // Screen-space sky quote cloud — pinned ~115px from the top, below the HUD
    // and above the action; never shaken and never blocking input.
    drawQuoteCloud(ctx, m, state.quoteCloud, timeSeconds, this.reducedMotion);

    // Impact vignette + cloud-white reset wipe stay steady (never shaken).
    drawImpactOverlay(ctx, m, state);
  }

  /** Blended foreground palette for the current season cross-fade (cached per step). */
  private resolveGroundBlend(blend: SeasonBlend): GroundPalette {
    if (blend.t <= 0) return SEASON_PALETTES[blend.fromIndex].ground;
    if (blend.t >= 1) return SEASON_PALETTES[blend.toIndex].ground;
    const key = `${blend.fromIndex}:${blend.toIndex}:${Math.round(blend.t * 512)}`;
    if (key !== this.groundBlendKey || !this.groundBlend) {
      this.groundBlend = blendGroundPalette(
        SEASON_PALETTES[blend.fromIndex].ground,
        SEASON_PALETTES[blend.toIndex].ground,
        blend.t,
      );
      this.groundBlendKey = key;
    }
    return this.groundBlend;
  }

  dispose(): void {
    for (const img of this.pendingImages) {
      img.onload = null;
      img.onerror = null;
    }
    this.pendingImages = [];
    this.cache = null;
    this.finaleSand.clear();
    this.heroRig = null;
    this.heroImage = null;
    this.eagleImage = null;
  }

  private ensureCache(): SceneCache {
    if (this.cache) return this.cache;
    const { width: W, height: H, dpr, metrics: m } = this;

    const build = (
      topY: number,
      height: number,
      paint: (ctx: CanvasRenderingContext2D) => void,
    ): TileLayer => ({
      canvas: createLayer(W, height, dpr, (ctx) => {
        ctx.translate(0, -topY);
        paint(ctx);
      }),
      y: topY,
      h: height,
    });

    // Layer 1 backdrops — one pre-baked set per season so cross-fades are pure
    // GPU compositing (no per-frame gradient churn on the 60 fps loop).
    const skyHeight = Math.ceil(m.groundTop + 2);
    const sky: TileLayer[] = SEASON_PALETTES.map((pal) => ({
      canvas: createLayer(W, skyHeight, dpr, (ctx) => paintSky(ctx, m, pal)),
      y: 0,
      h: skyHeight,
    }));
    const finaleSky: TileLayer[] = SEASON_PALETTES.map((pal) => ({
      canvas: createLayer(W, skyHeight, dpr, (ctx) => paintSky(ctx, m, pal, false)),
      y: 0,
      h: skyHeight,
    }));

    const mountains: MountainTile[][] = SEASON_PALETTES.map((pal) =>
      MOUNTAIN_LAYERS.map((layer, index) => {
        const band = m.mountainBand * layer.bandScale;
        const topY = Math.floor(m.groundTop - band * 1.03 - 10);
        const bottomY = Math.ceil(m.groundTop + 8);
        return {
          ...build(topY, bottomY - topY, (ctx) => paintMountainTile(ctx, layer, m, pal.mountains[index])),
          factor: PARALLAX[Math.min(index, PARALLAX.length - 1)],
        };
      }),
    );

    const hazeTop = Math.floor(m.groundTop - m.mountainBand * 0.58);
    const hazeHeight = Math.ceil(m.groundTop + 4) - hazeTop;
    const haze: TileLayer[] = SEASON_PALETTES.map((pal) =>
      build(hazeTop, hazeHeight, (ctx) => paintHazeStrip(ctx, m, pal)),
    );
    const rayHeight = Math.ceil(m.groundTop + 4);
    const rays: TileLayer[] = SEASON_PALETTES.map((pal) =>
      build(0, rayHeight, (ctx) => paintGodRays(ctx, m, pal)),
    );

    const groundTop = m.groundTop - GROUND_PAD;
    const groundHeight = H - groundTop + 2;
    const ground: TileLayer[] = SEASON_PALETTES.map((pal) => ({
      // paintGroundTile draws in tile-local coordinates (grass line = GROUND_PAD),
      // matching this layer's top edge at screen y = groundTop.
      canvas: createLayer(W, groundHeight, dpr, (ctx) => paintGroundTile(ctx, m, pal.ground)),
      y: groundTop,
      h: groundHeight,
    }));

    this.cache = { sky, finaleSky, mountains, haze, rays, ground };
    return this.cache;
  }
}
