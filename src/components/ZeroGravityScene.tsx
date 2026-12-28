import { useEffect, useId, useRef } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import './ZeroGravityScene.css';

interface ZeroGravitySceneProps {
  className?: string;
}

type CssVars = CSSProperties & Record<string, string | number>;

/* ------------------------------------------------------------------ */
/* Deterministic scenery generators (stable across renders)           */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Blade {
  readonly d: string;
  readonly color: string;
  readonly width: number;
  readonly opacity: number;
}

function createBlades(options: {
  seed: number;
  count: number;
  baseMin: number;
  baseMax: number;
  heightMin: number;
  heightMax: number;
  leanMax: number;
  widthMin: number;
  widthMax: number;
  colors: readonly string[];
  opacityMin: number;
  opacityMax: number;
}): Blade[] {
  const random = mulberry32(options.seed);
  const blades: Blade[] = [];

  for (let index = 0; index < options.count; index += 1) {
    const x = random() * 1600;
    const baseY = options.baseMin + random() * (options.baseMax - options.baseMin);
    const height = options.heightMin + random() * (options.heightMax - options.heightMin);
    const lean = (random() * 2 - 1) * options.leanMax;
    const tipX = x + lean;
    const tipY = baseY - height;
    const color = options.colors[Math.floor(random() * options.colors.length)];
    const width = options.widthMin + random() * (options.widthMax - options.widthMin);
    const opacity = options.opacityMin + random() * (options.opacityMax - options.opacityMin);

    blades.push({
      d: `M ${x.toFixed(1)} ${baseY.toFixed(1)} C ${(x + lean * 0.12).toFixed(1)} ${(baseY - height * 0.4).toFixed(1)}, ${(x + lean * 0.58).toFixed(1)} ${(baseY - height * 0.78).toFixed(1)}, ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
      color,
      width,
      opacity,
    });
  }

  return blades;
}

const BACK_BLADES = createBlades({
  seed: 20261223,
  count: 165,
  baseMin: 232,
  baseMax: 262,
  heightMin: 42,
  heightMax: 138,
  leanMax: 48,
  widthMin: 1.2,
  widthMax: 2.3,
  colors: ['#1f4a36', '#2b6243', '#3f7c4c', '#5d9150', '#809f4e', '#b7b764', '#d4c47a'],
  opacityMin: 0.6,
  opacityMax: 0.96,
});

const FRONT_BLADES = createBlades({
  seed: 7101984,
  count: 86,
  baseMin: 246,
  baseMax: 270,
  heightMin: 74,
  heightMax: 192,
  leanMax: 62,
  widthMin: 2.1,
  widthMax: 4.3,
  colors: ['#102c22', '#173d2d', '#1e4b35', '#285a3c', '#3b6c42', '#567d46', '#7f964c'],
  opacityMin: 0.82,
  opacityMax: 1,
});

interface Flower {
  readonly x: number;
  readonly y: number;
  readonly stem: string;
  readonly petalColor: string;
  readonly centerColor: string;
  readonly petalRadius: number;
  readonly centerRadius: number;
  readonly petalCount: number;
}

const FLOWERS: Flower[] = (() => {
  const random = mulberry32(4417);
  const palette = [
    ['#fff7e2', '#f5b93b'],
    ['#ffe07a', '#c06b22'],
    ['#ffe8ef', '#f2a53b'],
    ['#d9c7ff', '#f6c453'],
    ['#ffd0a8', '#d97706'],
    ['#fffaf0', '#eab308'],
  ] as const;
  const flowers: Flower[] = [];

  for (let index = 0; index < 22; index += 1) {
    const x = 24 + random() * 1552;
    const baseY = 240 + random() * 22;
    const height = 52 + random() * 78;
    const lean = (random() * 2 - 1) * 34;
    const tipX = x + lean;
    const tipY = baseY - height;
    const [petalColor, centerColor] = palette[Math.floor(random() * palette.length)];

    flowers.push({
      x: tipX,
      y: tipY,
      stem: `M ${x.toFixed(1)} ${baseY.toFixed(1)} Q ${(x + lean * 0.25).toFixed(1)} ${(baseY - height * 0.6).toFixed(1)}, ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
      petalColor,
      centerColor,
      petalRadius: 2.1 + random() * 2.1,
      centerRadius: 1.2 + random() * 1,
      petalCount: 5 + Math.floor(random() * 2),
    });
  }

  return flowers;
})();

interface Mote {
  readonly left: number;
  readonly top: number;
  readonly size: number;
  readonly duration: number;
  readonly delay: number;
  readonly drift: number;
  readonly opacity: number;
  readonly blur: number;
  readonly color: string;
}

const MOTES: Mote[] = (() => {
  const random = mulberry32(9051);
  const colors = [
    'rgba(255, 247, 214, 0.95)',
    'rgba(255, 227, 153, 0.88)',
    'rgba(255, 255, 255, 0.82)',
    'rgba(203, 239, 196, 0.78)',
    'rgba(255, 214, 170, 0.85)',
  ];

  return Array.from({ length: 22 }, () => ({
    left: 2 + random() * 96,
    top: 34 + random() * 54,
    size: 2.2 + random() * 4.6,
    duration: 10 + random() * 13,
    delay: -random() * 20,
    drift: -36 + random() * 76,
    opacity: 0.55 + random() * 0.4,
    blur: random() > 0.68 ? 0.8 + random() * 1.4 : 0.2,
    color: colors[Math.floor(random() * colors.length)],
  }));
})();

const ORBIT_LEAVES = [
  { left: '-8%', top: '23%', size: 15, color: '#d8dc86', opacity: 0.92, duration: 9.5, delay: -2, dx: 20, dy: -28, rotate: -22 },
  { left: '97%', top: '31%', size: 12, color: '#a8cf78', opacity: 0.88, duration: 11, delay: -5, dx: -16, dy: 24, rotate: 38 },
  { left: '82%', top: '86%', size: 14, color: '#e2ce7f', opacity: 0.86, duration: 10.5, delay: -1, dx: 24, dy: -20, rotate: 12 },
  { left: '3%', top: '72%', size: 11, color: '#7fba74', opacity: 0.9, duration: 8.5, delay: -4, dx: -18, dy: -32, rotate: -48 },
  { left: '104%', top: '64%', size: 10, color: '#d9d58a', opacity: 0.8, duration: 12, delay: -7, dx: 14, dy: 26, rotate: 56 },
  { left: '34%', top: '-7%', size: 13, color: '#b9d884', opacity: 0.82, duration: 9.8, delay: -3, dx: -22, dy: 22, rotate: -10 },
];

const MARKHOR_SRC = '/assets/character.png';
const FEATHER_PATH =
  'M12.1 3.2c.6 4.2 2.3 5.9 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.6 5.9-2.3 6.5-6.5Zm6.2 11.3c.25 1.85.98 2.58 2.83 2.83-1.85.25-2.58.98-2.83 2.83-.25-1.85-.98-2.58-2.83-2.83 1.85-.25 2.58-.98 2.83-2.83Z';

/* ------------------------------------------------------------------ */
/* Cursor wake helpers                                                 */
/* ------------------------------------------------------------------ */

type Rgb = [number, number, number];

const SKY_STOPS: readonly { readonly t: number; readonly c: Rgb }[] = [
  { t: 0, c: [31, 99, 168] },
  { t: 0.2, c: [63, 140, 201] },
  { t: 0.43, c: [121, 184, 228] },
  { t: 0.62, c: [183, 220, 240] },
  { t: 0.82, c: [244, 229, 199] },
  { t: 1, c: [246, 212, 166] },
];

const GOLD_DUST_COLORS = ['#fde68a', '#fbbf24', '#f59e0b', '#fff4c8', '#fcd34d'] as const;

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const clamped = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * clamped, a[1] + (b[1] - a[1]) * clamped, a[2] + (b[2] - a[2]) * clamped];
}

function skyColor(y: number): Rgb {
  for (let index = 0; index < SKY_STOPS.length - 1; index += 1) {
    const from = SKY_STOPS[index];
    const to = SKY_STOPS[index + 1];
    if (y <= to.t) return mixRgb(from.c, to.c, (y - from.t) / (to.t - from.t));
  }
  return [246, 212, 166];
}

/**
 * Samples a paint color from the scene's own palette at normalized (x, y),
 * so scattered wake particles carry the sky, mountain, meadow and sunlit gold
 * of the artwork they were brushed out of.
 */
function sampleSceneColor(nx: number, ny: number): Rgb {
  const x = Math.max(0, Math.min(1, nx));
  const y = Math.max(0, Math.min(1, ny));

  let color: Rgb;
  if (y < 0.36) {
    color = skyColor(y / 0.36);
  } else if (y < 0.54) {
    color = mixRgb([96, 132, 172], [92, 122, 130], (y - 0.36) / 0.18);
  } else if (y < 0.72) {
    color = mixRgb([92, 122, 130], [134, 162, 98], (y - 0.54) / 0.18);
  } else if (y < 0.86) {
    color = mixRgb([134, 162, 98], [78, 126, 74], (y - 0.72) / 0.14);
  } else if (y < 0.95) {
    color = mixRgb([78, 126, 74], [36, 76, 50], (y - 0.86) / 0.09);
  } else {
    color = mixRgb([30, 58, 38], [14, 35, 24], (y - 0.95) / 0.05);
  }

  const shade = 1 + Math.sin(x * 41 + y * 27) * 0.055;
  color = [color[0] * shade, color[1] * shade, color[2] * shade];

  const sunGlow = Math.max(0, 1 - Math.hypot((x - 0.82) / 0.26, (y - 0.22) / 0.2));
  if (sunGlow > 0) color = mixRgb(color, [255, 236, 178], sunGlow * sunGlow * 0.62);

  const markhorGlow = Math.max(0, 1 - Math.hypot((x - 0.52) / 0.11, (y - 0.46) / 0.16));
  if (markhorGlow > 0) color = mixRgb(color, [196, 158, 112], markhorGlow * 0.5);

  return [Math.round(color[0]), Math.round(color[1]), Math.round(color[2])];
}

interface WakeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
  alpha: number;
  drag: number;
  phase: number;
}

interface WakeMote {
  ox: number;
  oy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  seed: number;
  color: string;
  alpha: number;
}

/** Jittered grid of spring-tethered color samples that trail the cursor. */
function createWakeMotes(): WakeMote[] {
  const random = mulberry32(88421);
  const motes: WakeMote[] = [];
  const spacing = 31;

  for (let gridY = -4; gridY <= 4; gridY += 1) {
    for (let gridX = -4; gridX <= 4; gridX += 1) {
      const ox = gridX * spacing + (random() * 2 - 1) * 7;
      const oy = gridY * spacing + (random() * 2 - 1) * 7;
      const dist = Math.hypot(ox, oy);
      if (dist > 128 || dist < 10) continue;

      motes.push({
        ox,
        oy,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 1.2 + random() * 1.8,
        seed: random() * Math.PI * 2,
        color: 'rgb(255, 236, 178)',
        alpha: (0.26 + random() * 0.32) * (1 - dist / 190),
      });
    }
  }

  return motes;
}

/* ------------------------------------------------------------------ */
/* Small scenery pieces                                               */
/* ------------------------------------------------------------------ */

const CACTUS_SPINES: readonly (readonly [number, number, number, number])[] = [
  [69, 88, 60, 83],
  [69, 108, 60, 104],
  [69, 132, 60, 127],
  [69, 156, 61, 151],
  [69, 180, 61, 176],
  [69, 204, 60, 199],
  [107, 96, 116, 91],
  [107, 120, 116, 115],
  [107, 144, 116, 140],
  [107, 168, 116, 163],
  [107, 192, 117, 187],
  [107, 216, 117, 212],
  [25, 112, 17, 107],
  [25, 132, 17, 128],
  [25, 152, 18, 149],
  [146, 94, 154, 90],
  [146, 114, 154, 109],
  [146, 132, 154, 128],
];

function Cactus({ flower = '#ff9ab2' }: { flower?: string }) {
  const rawId = useId();
  const prefix = `zg-cactus-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const bodyId = `${prefix}-body`;
  const armId = `${prefix}-arm`;

  return (
    <svg viewBox="0 0 170 252" role="presentation" focusable="false">
      <defs>
        <linearGradient id={bodyId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2c6b4c" />
          <stop offset="0.34" stopColor="#69ae72" />
          <stop offset="0.62" stopColor="#4a915f" />
          <stop offset="1" stopColor="#245c44" />
        </linearGradient>
        <linearGradient id={armId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2b684b" />
          <stop offset="0.45" stopColor="#63a76e" />
          <stop offset="1" stopColor="#255d46" />
        </linearGradient>
        <radialGradient id={`${prefix}-center`} cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#ffe58a" />
          <stop offset="1" stopColor="#f59e0b" />
        </radialGradient>
      </defs>

      {/* Dark silhouette underneath gives each arm a rounded, solid rim */}
      <g fill="none" stroke="#143c2e" strokeLinecap="round" strokeLinejoin="round">
        <path d="M88 252 V66" strokeWidth="42" />
        <path d="M88 166 H54 Q38 166 38 150 V102" strokeWidth="31" />
        <path d="M88 136 H122 Q138 136 138 120 V78" strokeWidth="31" />
      </g>

      {/* Fleshy body */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M88 252 V66" stroke={`url(#${bodyId})`} strokeWidth="36" />
        <path d="M88 166 H54 Q38 166 38 150 V102" stroke={`url(#${armId})`} strokeWidth="24" />
        <path d="M88 136 H122 Q138 136 138 120 V78" stroke={`url(#${armId})`} strokeWidth="24" />
      </g>

      {/* Sunlit ridges */}
      <g fill="none" strokeLinecap="round" opacity="0.44">
        <path d="M78 244 V74" stroke="#c7ebbb" strokeWidth="4" />
        <path d="M46 158 V108" stroke="#c7ebbb" strokeWidth="3" />
        <path d="M129 128 V84" stroke="#c7ebbb" strokeWidth="3" />
      </g>

      {/* Shaded ribs */}
      <g fill="none" strokeLinecap="round" opacity="0.28">
        <path d="M99 246 V74" stroke="#0d3528" strokeWidth="3.4" />
        <path d="M57 164 V106" stroke="#0d3528" strokeWidth="2.4" />
        <path d="M119 134 V83" stroke="#0d3528" strokeWidth="2.4" />
      </g>

      {/* Fine spines along the silhouettes */}
      <g stroke="#f4f0d0" strokeWidth="1.4" strokeLinecap="round" opacity="0.72">
        {CACTUS_SPINES.map(([x1, y1, x2, y2], index) => (
          <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} />
        ))}
      </g>

      {/* A little desert bloom */}
      <g transform="translate(88 53)">
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <ellipse key={angle} cx="0" cy="-8.5" rx="4.6" ry="8.4" fill={flower} transform={`rotate(${angle})`} />
        ))}
        <circle r="4.8" fill={`url(#${prefix}-center)`} />
      </g>
    </svg>
  );
}

function SkyBird({ tone = 'slate' }: { tone?: 'slate' | 'warm' }) {
  const fill = tone === 'warm' ? '#263f55' : '#142d43';

  return (
    <svg className="zg-bird-svg" viewBox="0 0 130 64" role="presentation" focusable="false">
      <g fill={fill}>
        <path className="zg-wing zg-wing--left" d="M64 30 C51 8 27 1 2 17 C23 14 43 21 62 34 Z" />
        <path className="zg-wing zg-wing--right" d="M66 30 C79 8 103 1 128 17 C107 14 87 21 68 34 Z" />
        <path d="M65 23 C72 23 77 28 78 34 C78 42 74 51 69 58 L65 45 L61 58 C56 51 52 42 52 34 C53 28 58 23 65 23 Z" />
      </g>
      <circle cx="68.8" cy="29.2" r="1.15" fill="rgba(255, 246, 219, 0.9)" />
    </svg>
  );
}

function DistantFlock() {
  const birds = [
    'M8 40 q10 -11 20 0 q10 -11 20 0',
    'M52 29 q9 -10 18 0 q9 -10 18 0',
    'M96 20 q8 -9 16 0 q8 -9 16 0',
    'M42 53 q7 -8 14 0 q7 -8 14 0',
    'M84 43 q7 -8 14 0 q7 -8 14 0',
    'M124 34 q6 -7 12 0 q6 -7 12 0',
    'M120 54 q5 -6 10 0 q5 -6 10 0',
  ];

  return (
    <div className="zg-flock" aria-hidden="true">
      <svg viewBox="0 0 170 74" role="presentation" focusable="false">
        <g fill="none" stroke="#17364f" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          {birds.map((d, index) => (
            <path key={d} d={d} style={{ animationDelay: `${-index * 0.38}s` }} />
          ))}
        </g>
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The zero-gravity stage                                             */
/* ------------------------------------------------------------------ */

/**
 * Full-bleed zero-gravity highland: hand-built SVG peaks, meadow, cacti,
 * clouds, soaring birds, drifting pollen — and Markhor hovering in the
 * middle. Sweeping the pointer anywhere across the stage leaves a soft,
 * feathered wake: turbulent displaced blur at the trailing cursor plus
 * drifting scene-sampled and golden-amber dust that springs back to rest.
 */
export function ZeroGravityScene({ className = '' }: ZeroGravitySceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const wakeBlurRef = useRef<HTMLDivElement>(null);
  const wakeCanvasRef = useRef<HTMLCanvasElement>(null);
  const turbulenceRef = useRef<SVGFETurbulenceElement>(null);
  const displacementRef = useRef<SVGFEDisplacementMapElement>(null);
  const reducedMotionRef = useRef(false);

  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (name: string) => `${uid}-${name}`;
  const paint = (name: string) => `url(#${id(name)})`;

  // Window-level pointer parallax, written directly to the five moving layers
  // (no React re-renders and no inherited root custom properties to recalc).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const cloudLayer = root.querySelector<HTMLElement>('.zg-layer--clouds');
    const landLayer = root.querySelector<SVGElement>('.zg-land');
    const birdLayer = root.querySelector<HTMLElement>('.zg-layer--birds');
    const cactusLayer = root.querySelector<HTMLElement>('.zg-cacti');
    const grassLayer = root.querySelector<HTMLElement>('.zg-grass-layer');

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motionQuery.matches;
    reducedMotionRef.current = reduced;
    let lastNx = Number.NaN;
    let lastNy = Number.NaN;

    const applyParallax = (nx: number, ny: number) => {
      if (cloudLayer) {
        cloudLayer.style.transform = `translate3d(${(nx * -14).toFixed(2)}px, ${(ny * -6).toFixed(2)}px, 0) scale(1.04)`;
      }
      if (landLayer) {
        landLayer.style.transform = `translate3d(${(nx * -5).toFixed(2)}px, ${(ny * -3).toFixed(2)}px, 0) scale(1.02)`;
      }
      if (birdLayer) {
        birdLayer.style.transform = `translate3d(${(nx * -22).toFixed(2)}px, ${(ny * -10).toFixed(2)}px, 0)`;
      }
      if (cactusLayer) {
        cactusLayer.style.transform = `translate3d(${(nx * 8).toFixed(2)}px, ${(ny * 3).toFixed(2)}px, 0)`;
      }
      if (grassLayer) {
        grassLayer.style.transform = `translate3d(${(nx * 13).toFixed(2)}px, ${(ny * 4).toFixed(2)}px, 0)`;
      }
    };

    const resetParallax = () => {
      if (cloudLayer) cloudLayer.style.transform = 'translate3d(0px, 0px, 0) scale(1.04)';
      if (landLayer) landLayer.style.transform = 'translate3d(0px, 0px, 0) scale(1.02)';
      if (birdLayer) birdLayer.style.transform = 'translate3d(0px, 0px, 0)';
      if (cactusLayer) cactusLayer.style.transform = 'translate3d(0px, 0px, 0)';
      if (grassLayer) grassLayer.style.transform = 'translate3d(0px, 0px, 0)';
      lastNx = Number.NaN;
      lastNy = Number.NaN;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (reduced || event.pointerType === 'touch') return;
      const nx = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight) * 2 - 1));
      if (Math.abs(nx - lastNx) < 0.002 && Math.abs(ny - lastNy) < 0.002) return;
      lastNx = nx;
      lastNy = ny;
      applyParallax(nx, ny);
    };

    const handleMotionChange = () => {
      reduced = motionQuery.matches;
      reducedMotionRef.current = reduced;
      if (reduced) resetParallax();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    motionQuery.addEventListener('change', handleMotionChange);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      motionQuery.removeEventListener('change', handleMotionChange);
      resetParallax();
    };
  }, []);

  // Cursor wake — rAF-driven trailing coords, spring-damped wake intensity,
  // feathered turbulent blur and canvas particle scatter.
  useEffect(() => {
    const root = rootRef.current;
    const hit = hitRef.current;
    const blurLayer = wakeBlurRef.current;
    const canvas = wakeCanvasRef.current;
    const ctx = canvas ? canvas.getContext('2d') : null;
    if (!root || !hit || !blurLayer || !canvas || !ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motionQuery.matches;
    reducedMotionRef.current = reduced;

    const particles: WakeParticle[] = [];
    const motes = createWakeMotes();

    const wake = {
      active: false,
      targetX: 0,
      targetY: 0,
      smoothX: 0,
      smoothY: 0,
      vx: 0,
      vy: 0,
      intensity: 0,
      intensityVel: 0,
      width: Math.max(1, root.clientWidth),
      height: Math.max(1, root.clientHeight),
      touchPointerId: null as number | null,
      lastTime: 0,
      lastTurbulence: 0,
      lastRecolor: 0,
      spawnCarry: 0,
      dirty: false,
      writtenX: -99999,
      writtenY: -99999,
      writtenStrength: -1,
    };

    // Cache the scene rect so pointer handling never forces a layout read
    // after the wake layer's style has been touched.
    const sceneRect = { left: 0, top: 0, width: wake.width, height: wake.height };

    const refreshSceneRect = () => {
      const rect = root.getBoundingClientRect();
      sceneRect.left = rect.left;
      sceneRect.top = rect.top;
      sceneRect.width = Math.max(1, rect.width);
      sceneRect.height = Math.max(1, rect.height);
    };

    const resizeCanvas = () => {
      refreshSceneRect();
      wake.width = sceneRect.width;
      wake.height = sceneRect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(wake.width * dpr));
      canvas.height = Math.max(1, Math.round(wake.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const resetMotes = (x: number, y: number) => {
      for (const mote of motes) {
        mote.x = x + mote.ox;
        mote.y = y + mote.oy;
        mote.vx = 0;
        mote.vy = 0;
      }
    };

    const recolorMotes = (x: number, y: number) => {
      for (const mote of motes) {
        const [red, green, blue] = sampleSceneColor((x + mote.ox) / wake.width, (y + mote.oy) / wake.height);
        mote.color = `rgb(${red}, ${green}, ${blue})`;
      }
    };

    const setTargetFromClient = (
      clientX: number,
      clientY: number,
      rect: { left: number; top: number; width: number; height: number },
    ) => {
      if (reduced) return;
      const x = Math.min(Math.max(clientX - rect.left, 0), rect.width);
      const y = Math.min(Math.max(clientY - rect.top, 0), rect.height);

      if (!wake.active) {
        wake.smoothX = x;
        wake.smoothY = y;
        wake.vx = 0;
        wake.vy = 0;
        resetMotes(x, y);
        recolorMotes(x, y);
      }

      wake.targetX = x;
      wake.targetY = y;
      wake.active = true;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (reduced) return;

      if (event.pointerType === 'touch') {
        if (wake.touchPointerId !== event.pointerId) return;
        setTargetFromClient(event.clientX, event.clientY, sceneRect);
        return;
      }

      const inside =
        event.clientX >= sceneRect.left &&
        event.clientX <= sceneRect.left + sceneRect.width &&
        event.clientY >= sceneRect.top &&
        event.clientY <= sceneRect.top + sceneRect.height;

      if (inside) {
        setTargetFromClient(event.clientX, event.clientY, sceneRect);
      } else if (wake.active) {
        wake.active = false;
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (reduced || event.pointerType !== 'touch') return;
      const target = event.target;
      if (!(target instanceof Node) || !hit.contains(target)) return;
      wake.touchPointerId = event.pointerId;
      setTargetFromClient(event.clientX, event.clientY, sceneRect);
    };

    const handleTouchEnd = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || wake.touchPointerId !== event.pointerId) return;
      wake.touchPointerId = null;
      wake.active = false;
    };

    const handlePointerOut = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.relatedTarget) return;
      wake.active = false;
    };

    const handleWindowBlur = () => {
      wake.active = false;
    };

    const spawnDust = () => {
      const angle = Math.random() * Math.PI * 2;
      const spread = 2 + Math.random() * 12;
      const x = wake.smoothX + Math.cos(angle) * spread;
      const y = wake.smoothY + Math.sin(angle) * spread;
      const golden = Math.random() < 0.48;

      let color: string;
      if (golden) {
        color = GOLD_DUST_COLORS[Math.floor(Math.random() * GOLD_DUST_COLORS.length)];
      } else {
        const [red, green, blue] = sampleSceneColor(x / wake.width, y / wake.height);
        color = `rgb(${red}, ${green}, ${blue})`;
      }

      const speed = Math.hypot(wake.vx, wake.vy);
      const along = 0.22 + Math.random() * 0.55;
      const outward = 16 + Math.random() * 62 + Math.min(speed * 0.05, 70);
      const tangentX = speed > 1 ? -wake.vy / speed : 0;
      const tangentY = speed > 1 ? wake.vx / speed : 0;
      const swirl = (Math.random() * 2 - 1) * (24 + Math.random() * 36);

      particles.push({
        x,
        y,
        vx: wake.vx * along + Math.cos(angle) * outward + tangentX * swirl,
        vy: wake.vy * along + Math.sin(angle) * outward + tangentY * swirl,
        age: 0,
        life: 0.55 + Math.random() * 0.85,
        size: 0.9 + Math.random() * 1.8 + (golden ? 0.35 : 0),
        color,
        alpha: 0.45 + Math.random() * 0.45,
        drag: 1.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
      });
    };

    const handleMotionChange = () => {
      reduced = motionQuery.matches;
      reducedMotionRef.current = reduced;
      if (reduced) {
        wake.active = false;
        wake.intensity = 0;
        wake.intensityVel = 0;
        wake.vx = 0;
        wake.vy = 0;
        wake.touchPointerId = null;
        particles.length = 0;
        wake.writtenStrength = -1;
        blurLayer.style.opacity = '0';
        ctx.clearRect(0, 0, wake.width, wake.height);
        wake.dirty = false;
      }
    };

    let rafId = 0;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      if (reduced) {
        wake.lastTime = now;
        return;
      }

      const dt = wake.lastTime === 0 ? 0 : Math.min((now - wake.lastTime) / 1000, 0.05);
      wake.lastTime = now;
      if (dt <= 0) return;

      const previousX = wake.smoothX;
      const previousY = wake.smoothY;
      // Frame-rate independent version of a 0.12 per-frame trailing lerp.
      const follow = 1 - Math.pow(1 - 0.12, dt * 60);
      wake.smoothX += (wake.targetX - wake.smoothX) * follow;
      wake.smoothY += (wake.targetY - wake.smoothY) * follow;

      const velocityBlend = 1 - Math.exp(-dt * 12);
      wake.vx += ((wake.smoothX - previousX) / dt - wake.vx) * velocityBlend;
      wake.vy += ((wake.smoothY - previousY) / dt - wake.vy) * velocityBlend;
      wake.vx = Math.max(-2400, Math.min(2400, wake.vx));
      wake.vy = Math.max(-2400, Math.min(2400, wake.vy));
      const speed = Math.hypot(wake.vx, wake.vy);

      if (wake.active) {
        wake.intensityVel += ((1 - wake.intensity) * 170 - wake.intensityVel * 24) * dt;
        wake.intensity += wake.intensityVel * dt;
        if (wake.intensity >= 1) {
          wake.intensity = 1;
          if (wake.intensityVel > 0) wake.intensityVel = 0;
        }
        if (wake.intensity < 0) {
          wake.intensity = 0;
          wake.intensityVel = 0;
        }
      } else {
        // Smooth exponential settle (~450ms) back into razor-sharp focus.
        const decay = Math.exp(-dt / 0.15);
        wake.intensity *= decay;
        wake.intensityVel *= decay;
        if (wake.intensity < 0.003) {
          wake.intensity = 0;
          wake.intensityVel = 0;
        }
      }

      const strength = Math.max(0, Math.min(1, wake.intensity));
      if (
        Math.abs(wake.smoothX - wake.writtenX) > 0.04 ||
        Math.abs(wake.smoothY - wake.writtenY) > 0.04 ||
        Math.abs(strength - wake.writtenStrength) > 0.002
      ) {
        wake.writtenX = wake.smoothX;
        wake.writtenY = wake.smoothY;
        wake.writtenStrength = strength;
        blurLayer.style.transform = `translate3d(${(wake.smoothX - 160).toFixed(2)}px, ${(wake.smoothY - 160).toFixed(2)}px, 0) scale(${(0.92 + strength * 0.08).toFixed(3)})`;
        blurLayer.style.opacity = strength.toFixed(3);
      }

      if (strength > 0.01 && now - wake.lastTurbulence > 52) {
        wake.lastTurbulence = now;
        const seconds = now * 0.001;
        turbulenceRef.current?.setAttribute(
          'baseFrequency',
          `${(0.017 + Math.sin(seconds * 0.83) * 0.0032).toFixed(4)} ${(0.023 + Math.cos(seconds * 0.61) * 0.0042).toFixed(4)}`,
        );
        displacementRef.current?.setAttribute('scale', (22 + strength * 10).toFixed(1));
      }

      if (wake.active) {
        wake.spawnCarry += dt * (14 + Math.min(speed * 0.05, 52));
        let spawned = 0;
        while (wake.spawnCarry >= 1 && particles.length < 180 && spawned < 8) {
          wake.spawnCarry -= 1;
          spawned += 1;
          spawnDust();
        }
        if (wake.spawnCarry > 8) wake.spawnCarry = 8;
      } else {
        wake.spawnCarry = 0;
      }

      for (let index = particles.length - 1; index >= 0; index -= 1) {
        const particle = particles[index];
        particle.age += dt;
        if (particle.age >= particle.life) {
          particles[index] = particles[particles.length - 1];
          particles.pop();
          continue;
        }

        const drag = Math.exp(-particle.drag * dt);
        particle.vx *= drag;
        particle.vy *= drag;
        particle.vx += Math.sin(particle.age * 5.2 + particle.phase) * 26 * dt;
        particle.vy += Math.cos(particle.age * 4.6 + particle.phase * 1.4) * 22 * dt - 10 * dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
      }

      if (strength > 0.005) {
        if (now - wake.lastRecolor > 180) {
          wake.lastRecolor = now;
          recolorMotes(wake.smoothX, wake.smoothY);
        }

        const seconds = now * 0.001;
        for (const mote of motes) {
          const homeX = wake.smoothX + mote.ox;
          const homeY = wake.smoothY + mote.oy;
          mote.vx += ((homeX - mote.x) * 150 - mote.vx * 20) * dt;
          mote.vy += ((homeY - mote.y) * 150 - mote.vy * 20) * dt;
          mote.vx += Math.sin(seconds * 1.7 + mote.seed) * 48 * dt;
          mote.vy += Math.cos(seconds * 1.35 + mote.seed * 1.6) * 42 * dt;
          mote.x += mote.vx * dt;
          mote.y += mote.vy * dt;
        }
      }

      if (strength > 0.002 || particles.length > 0) {
        ctx.clearRect(0, 0, wake.width, wake.height);
        wake.dirty = true;

        if (strength > 0.006) {
          for (const mote of motes) {
            const dist = Math.hypot(mote.x - wake.smoothX, mote.y - wake.smoothY);
            const radialFade = Math.max(0, 1 - dist / 150);
            const alpha = mote.alpha * strength * radialFade * radialFade;
            if (alpha <= 0.004) continue;

            ctx.fillStyle = mote.color;
            ctx.globalAlpha = alpha * 0.32;
            ctx.beginPath();
            ctx.arc(mote.x, mote.y, mote.size * 2.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(mote.x, mote.y, mote.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        for (const particle of particles) {
          const progress = particle.age / particle.life;
          const fade = Math.min(1, progress * 8) * (1 - progress) * (1 - progress);
          const alpha = particle.alpha * fade;
          if (alpha <= 0.004) continue;

          ctx.fillStyle = particle.color;
          ctx.globalAlpha = alpha * 0.34;
          ctx.beginPath();
          ctx.arc(particle.x, particle.y, particle.size * 2.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (wake.dirty) {
        ctx.clearRect(0, 0, wake.width, wake.height);
        wake.dirty = false;
      }
    };

    resizeCanvas();
    rafId = window.requestAnimationFrame(frame);

    const resizeObserver = new ResizeObserver(() => resizeCanvas());
    resizeObserver.observe(root);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handleTouchEnd, { passive: true });
    window.addEventListener('pointercancel', handleTouchEnd, { passive: true });
    window.addEventListener('scroll', refreshSceneRect, { passive: true });
    document.addEventListener('pointerout', handlePointerOut, { passive: true });
    window.addEventListener('blur', handleWindowBlur);
    motionQuery.addEventListener('change', handleMotionChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handleTouchEnd);
      window.removeEventListener('pointercancel', handleTouchEnd);
      window.removeEventListener('scroll', refreshSceneRect);
      document.removeEventListener('pointerout', handlePointerOut);
      window.removeEventListener('blur', handleWindowBlur);
      motionQuery.removeEventListener('change', handleMotionChange);
      particles.length = 0;
    };
  }, []);

  const handleMarkhorTilt = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' || reducedMotionRef.current) return;
    const hit = hitRef.current;
    if (!hit) return;

    const rect = hit.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const x = Math.min(Math.max(event.clientX - rect.left, 0), rect.width);
    const y = Math.min(Math.max(event.clientY - rect.top, 0), rect.height);
    const rotateX = (0.5 - y / rect.height) * 9;
    const rotateY = (x / rect.width - 0.5) * 11;
    hit.style.setProperty('--zg-rot-x', `${rotateX.toFixed(2)}deg`);
    hit.style.setProperty('--zg-rot-y', `${rotateY.toFixed(2)}deg`);
  };

  const resetMarkhorTilt = () => {
    const hit = hitRef.current;
    if (!hit) return;
    hit.style.setProperty('--zg-rot-x', '0deg');
    hit.style.setProperty('--zg-rot-y', '0deg');
  };

  return (
    <div
      ref={rootRef}
      className={`zg-scene ${className}`}
      role="img"
      aria-label="Sunlit highland valley with snow-capped mountains, tall grass, cacti, drifting clouds and birds. Markhor floats weightlessly in the center. Sweep the pointer across the scene to leave a soft, swirling particle wake."
    >
      <svg className="zg-wake-defs" aria-hidden="true" focusable="false">
        <defs>
          <filter
            id={id('wake-turb')}
            x="-15%"
            y="-15%"
            width="130%"
            height="130%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              ref={turbulenceRef}
              type="fractalNoise"
              baseFrequency="0.017 0.023"
              numOctaves={2}
              seed={7}
              result="wake-noise"
            />
            <feDisplacementMap
              ref={displacementRef}
              in="SourceGraphic"
              in2="wake-noise"
              scale="28"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>

      {/* Sky, sun and rotating rays */}
      <div className="zg-sky" aria-hidden="true" />
      <div className="zg-sun-wrap" aria-hidden="true">
        <div className="zg-sun-rays" />
        <div className="zg-sun" />
      </div>

      {/* Soft clouds drifting at three depths */}
      <div className="zg-layer zg-layer--clouds" aria-hidden="true">
        <div className="zg-cloud zg-cloud--one" />
        <div className="zg-cloud zg-cloud--two" />
        <div className="zg-cloud zg-cloud--three" />
        <div className="zg-cloud zg-cloud--four" />
      </div>

      {/* Hand-built mountain, meadow and foreground ridge landscape */}
      <svg
        className="zg-land"
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        role="presentation"
        focusable="false"
      >
        <defs>
          <linearGradient id={id('far-mountain')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5e86b4" />
            <stop offset="0.45" stopColor="#86a7ca" />
            <stop offset="1" stopColor="#c4d8e7" />
          </linearGradient>
          <linearGradient id={id('mid-mountain')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#345f77" />
            <stop offset="0.5" stopColor="#557f8d" />
            <stop offset="1" stopColor="#7da093" />
          </linearGradient>
          <linearGradient id={id('haze')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e9f3f6" stopOpacity="0" />
            <stop offset="0.6" stopColor="#f6eedf" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fbeedb" stopOpacity="0.82" />
          </linearGradient>
          <linearGradient id={id('meadow-far')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#b2cb80" />
            <stop offset="0.48" stopColor="#80a55c" />
            <stop offset="1" stopColor="#5a864e" />
          </linearGradient>
          <linearGradient id={id('meadow-mid')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7fa755" />
            <stop offset="0.55" stopColor="#4d7d48" />
            <stop offset="1" stopColor="#2e5a3b" />
          </linearGradient>
          <linearGradient id={id('foreground')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2c5638" />
            <stop offset="1" stopColor="#142f22" />
          </linearGradient>
          <radialGradient id={id('sun-patch')} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#fff0a6" stopOpacity="0.72" />
            <stop offset="0.55" stopColor="#e8e28b" stopOpacity="0.32" />
            <stop offset="1" stopColor="#d7da7f" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id('valley-light')} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#fff4c8" stopOpacity="0.5" />
            <stop offset="1" stopColor="#fff4c8" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Far snow-capped range */}
        <path
          d="M-80 602 L20 548 L84 562 L160 488 L212 520 L286 440 L334 486 L392 456 L470 352 L508 404 L552 388 L622 470 L690 430 L745 456 L822 370 L880 428 L950 398 L1012 444 L1096 326 L1148 392 L1208 360 L1286 458 L1352 410 L1422 462 L1490 402 L1560 452 L1680 530 L1680 700 L-80 700 Z"
          fill={paint('far-mountain')}
        />

        {/* Shaded rock faces for depth */}
        <g fill="#436c99" opacity="0.34">
          <path d="M470 352 L552 388 L510 446 L474 420 Z" />
          <path d="M1096 326 L1208 360 L1150 436 L1116 380 Z" />
          <path d="M822 370 L880 428 L842 458 L826 420 Z" />
          <path d="M286 440 L334 486 L300 510 L292 472 Z" />
          <path d="M1490 402 L1560 452 L1524 492 L1490 450 Z" />
        </g>
        <g fill="#dbe8f2" opacity="0.26">
          <path d="M470 352 L392 456 L446 414 L474 424 Z" />
          <path d="M1096 326 L1012 444 L1070 396 L1100 406 Z" />
          <path d="M822 370 L745 456 L804 416 L826 426 Z" />
        </g>

        {/* Snow caps */}
        <g fill="#f5f9fc">
          <path d="M470 352 L436 414 L458 400 L474 422 L490 398 L507 414 Z" />
          <path d="M1096 326 L1058 396 L1084 380 L1098 404 L1116 378 L1137 398 Z" opacity="0.97" />
          <path d="M822 370 L796 414 L814 404 L826 422 L838 402 L853 414 Z" opacity="0.93" />
          <path d="M286 440 L264 478 L280 468 L291 484 L301 465 L313 476 Z" opacity="0.88" />
          <path d="M1490 402 L1468 438 L1482 430 L1494 444 L1505 426 L1518 438 Z" opacity="0.86" />
          <path d="M20 548 L6 570 L18 562 L26 574 L36 560 L46 568 Z" opacity="0.68" />
          <path d="M950 398 L932 424 L944 417 L954 430 L963 414 L974 424 Z" opacity="0.8" />
        </g>

        {/* Valley haze tucked between ranges */}
        <rect x="0" y="520" width="1600" height="190" fill={paint('haze')} />

        {/* Mid range */}
        <path
          d="M-60 690 L40 628 L120 598 L204 644 L296 566 L360 606 L430 552 L512 614 L590 588 L676 644 L770 596 L842 620 L920 562 L1000 624 L1084 590 L1170 644 L1250 578 L1328 624 L1418 590 L1510 638 L1600 612 L1680 654 L1680 790 L-60 790 Z"
          fill={paint('mid-mountain')}
        />
        <g fill="#234f66" opacity="0.42">
          <path d="M430 552 L512 614 L470 654 L432 614 Z" />
          <path d="M920 562 L1000 624 L964 668 L926 626 Z" />
          <path d="M1250 578 L1328 624 L1288 670 L1256 632 Z" />
          <path d="M770 596 L842 620 L812 662 L778 636 Z" />
        </g>
        <g fill="#a8c8b3" opacity="0.28">
          <path d="M430 552 L360 606 L402 610 L430 624 Z" />
          <path d="M920 562 L842 620 L888 608 L924 628 Z" />
          <path d="M1250 578 L1170 644 L1214 614 L1254 628 Z" />
        </g>
        <g fill="#eff5f4" opacity="0.78">
          <path d="M430 552 L410 586 L424 578 L434 594 L446 576 L457 586 Z" />
          <path d="M920 562 L900 592 L914 586 L926 600 L938 582 L948 592 Z" opacity="0.85" />
          <path d="M1250 578 L1232 606 L1244 600 L1254 612 L1264 598 L1274 606 Z" opacity="0.72" />
        </g>

        {/* Far meadow */}
        <path
          d="M-40 720 C 120 672 250 694 400 672 C 560 648 680 698 840 664 C 1000 628 1140 664 1290 648 C 1420 634 1530 658 1660 646 L1660 930 L-40 930 Z"
          fill={paint('meadow-far')}
        />
        <ellipse cx="430" cy="748" rx="360" ry="76" fill={paint('sun-patch')} opacity="0.68" />
        <ellipse cx="1210" cy="716" rx="360" ry="74" fill={paint('sun-patch')} opacity="0.6" />
        <ellipse cx="840" cy="712" rx="260" ry="46" fill={paint('valley-light')} opacity="0.8" />

        {/* Mid meadow */}
        <path
          d="M-40 790 C 160 736 330 794 520 752 C 700 712 880 778 1070 748 C 1240 720 1410 764 1660 726 L1660 930 L-40 930 Z"
          fill={paint('meadow-mid')}
        />
        <path
          d="M-40 790 C 160 736 330 794 520 752 C 700 712 880 778 1070 748 C 1240 720 1410 764 1660 726"
          fill="none"
          stroke="#e1ea9d"
          strokeOpacity="0.3"
          strokeWidth="3.5"
        />
        <path
          d="M-40 844 C 210 798 420 854 650 826 C 880 792 1110 850 1350 816 C 1470 800 1580 814 1660 804 L1660 930 L-40 930 Z"
          fill={paint('foreground')}
        />
      </svg>

      {/* Cacti stand on the meadow, tucked behind the foreground grass */}
      <div className="zg-cacti" aria-hidden="true">
        <div className="zg-cactus zg-cactus--left">
          <Cactus />
        </div>
        <div className="zg-cactus zg-cactus--right">
          <Cactus flower="#ffb38a" />
        </div>
        <div className="zg-cactus zg-cactus--small-left">
          <Cactus flower="#f9a8d4" />
        </div>
        <div className="zg-cactus zg-cactus--small-right">
          <Cactus flower="#fde68a" />
        </div>
      </div>

      {/* Markhor upstream birds and the distant flock */}
      <div className="zg-layer zg-layer--birds" aria-hidden="true">
        <div className="zg-bird zg-bird--one">
          <span className="zg-bird-bob">
            <SkyBird />
          </span>
        </div>
        <div className="zg-bird zg-bird--two">
          <span className="zg-bird-bob">
            <SkyBird tone="warm" />
          </span>
        </div>
        <div className="zg-bird zg-bird--three">
          <span className="zg-bird-bob">
            <SkyBird />
          </span>
        </div>
        <DistantFlock />
      </div>

      {/* Foreground grasses and wildflowers, swaying in the breeze */}
      <div className="zg-layer zg-grass-layer" aria-hidden="true">
        <svg viewBox="0 0 1600 260" preserveAspectRatio="none" role="presentation" focusable="false">
          <defs>
            <linearGradient id={id('grass-ground')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#234c34" />
              <stop offset="0.55" stopColor="#153628" />
              <stop offset="1" stopColor="#0a2118" />
            </linearGradient>
          </defs>
          <path
            d="M0 224 C 260 190 520 232 820 206 C 1100 182 1360 214 1600 194 L1600 260 L0 260 Z"
            fill={paint('grass-ground')}
          />

          <g className="zg-grass zg-grass--back">
            {BACK_BLADES.map((blade, index) => (
              <path
                key={index}
                d={blade.d}
                fill="none"
                stroke={blade.color}
                strokeWidth={blade.width}
                strokeLinecap="round"
                opacity={blade.opacity}
              />
            ))}
          </g>

          <g className="zg-grass zg-grass--front">
            {FRONT_BLADES.map((blade, index) => (
              <path
                key={index}
                d={blade.d}
                fill="none"
                stroke={blade.color}
                strokeWidth={blade.width}
                strokeLinecap="round"
                opacity={blade.opacity}
              />
            ))}

            {FLOWERS.map((flower, index) => (
              <g key={index}>
                <path
                  d={flower.stem}
                  fill="none"
                  stroke="#4f8048"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                {Array.from({ length: flower.petalCount }, (_, petalIndex) => {
                  const angle = (Math.PI * 2 * petalIndex) / flower.petalCount;
                  return (
                    <circle
                      key={petalIndex}
                      cx={flower.x + Math.cos(angle) * flower.petalRadius * 0.86}
                      cy={flower.y + Math.sin(angle) * flower.petalRadius * 0.86}
                      r={flower.petalRadius * 0.72}
                      fill={flower.petalColor}
                      opacity="0.95"
                    />
                  );
                })}
                <circle cx={flower.x} cy={flower.y} r={flower.centerRadius} fill={flower.centerColor} />
              </g>
            ))}
          </g>
        </svg>
      </div>

      {/* Zero-gravity dust and pollen */}
      <div className="zg-motes" aria-hidden="true">
        {MOTES.map((mote, index) => (
          <span
            key={index}
            className="zg-mote"
            style={
              {
                '--zg-left': `${mote.left.toFixed(2)}%`,
                '--zg-top': `${mote.top.toFixed(2)}%`,
                '--zg-size': `${mote.size.toFixed(2)}px`,
                '--zg-dur': `${mote.duration.toFixed(2)}s`,
                '--zg-delay': `${mote.delay.toFixed(2)}s`,
                '--zg-drift': `${mote.drift.toFixed(1)}px`,
                '--zg-op': mote.opacity.toFixed(2),
                '--zg-blur': `${mote.blur.toFixed(2)}px`,
                '--zg-color': mote.color,
              } as CssVars
            }
          />
        ))}
      </div>

      {/* Markhor — weightless in the middle of the interactive scene */}
      <div className="zg-markhor-anchor">
        <div className="zg-markhor-halo" aria-hidden="true" />
        <div className="zg-orbit zg-orbit--one" aria-hidden="true" />
        <div className="zg-orbit zg-orbit--two" aria-hidden="true" />

        {ORBIT_LEAVES.map((leaf, index) => (
          <span
            key={index}
            className="zg-leaf"
            aria-hidden="true"
            style={
              {
                left: leaf.left,
                top: leaf.top,
                '--zg-size': `${leaf.size}px`,
                '--zg-color': leaf.color,
                '--zg-op': leaf.opacity,
                '--zg-dur': `${leaf.duration}s`,
                '--zg-delay': `${leaf.delay}s`,
                '--zg-dx': `${leaf.dx}px`,
                '--zg-dy': `${leaf.dy}px`,
                '--zg-rot': `${leaf.rotate}deg`,
              } as CssVars
            }
          />
        ))}

        <div className="zg-markhor-float">
          <div className="zg-markhor-tilt">
            <div
              ref={hitRef}
              className="zg-markhor-hit"
              onPointerMove={handleMarkhorTilt}
              onPointerLeave={resetMarkhorTilt}
            >
              <img
                className="zg-markhor-img"
                src={MARKHOR_SRC}
                alt=""
                width={450}
                height={600}
                draggable={false}
                decoding="async"
              />
            </div>
          </div>
        </div>

        <div className="zg-markhor-hint" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
            <path d={FEATHER_PATH} />
          </svg>
          <span className="zg-markhor-hint__mouse">Move across the scene to stir the mist</span>
          <span className="zg-markhor-hint__touch">Touch &amp; drag to stir the mist</span>
        </div>
      </div>

      {/* Cursor wake: soft feathered blur with turbulent displacement... */}
      <div
        ref={wakeBlurRef}
        className="zg-wake-blur"
        aria-hidden="true"
        style={{ filter: `url(#${id('wake-turb')})` }}
      />
      <canvas ref={wakeCanvasRef} className="zg-wake-canvas" aria-hidden="true" />

      {/* Cinematic finish */}
      <div className="zg-vignette" aria-hidden="true" />
      <div className="zg-grain" aria-hidden="true" />
    </div>
  );
}
