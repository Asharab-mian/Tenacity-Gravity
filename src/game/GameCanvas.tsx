import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { GameHUD, type ProgressBarRefs } from '../components/GameHUD';
import { QuoteBanner, type QuoteNotice, type SeasonShiftNotice } from '../components/QuoteBanner';
import { VictoryScreen } from '../components/VictoryScreen';
import { JumpIcon, LeanIcon } from '../components/icons';
import { pillarBag, reflectionBag } from '../data/quotes';
import { GameAudioEngine } from './audioEngine';
import { GameEngine } from './GameEngine';
import type { HitCause, HudSnapshot, InputKey, VictorySummary } from './Entities';
import { COURSE_LENGTH_PX, SEASONS, WORLD, clamp, lerp } from './LevelData';
import { FIXED_DT, MAX_FRAME_DELTA, MAX_STEPS_PER_FRAME } from './Physics';
import { Renderer } from './Renderer';

interface GameCanvasProps {
  struggle: string;
  /** Player's name, shown in the top-right HUD on the ridge. */
  playerName: string;
  muted: boolean;
  onToggleMute: () => void;
  onBack: () => void;
}

interface HeldState {
  jump: boolean;
  lean: boolean;
}

const INITIAL_HUD: HudSnapshot = {
  meters: 0,
  courseLengthMeters: WORLD.courseLengthMeters,
  progress: 0,
  totalMeters: 0,
  seasonIndex: 0,
  seasonStage: SEASONS[0].stage,
  seasonName: SEASONS[0].name,
  seasonSubtitle: SEASONS[0].subtitle,
  seasonTagline: SEASONS[0].tagline,
  leapsTaken: 0,
  pillarsRisen: 0,
  phase: 'running',
};

/** Keyboard codes mapped to the two gameplay actions (layout independent). */
const KEY_ACTIONS: Record<string, InputKey> = {
  Space: 'jump',
  KeyW: 'jump',
  ArrowUp: 'jump',
  ArrowDown: 'lean',
  KeyS: 'lean',
};

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-cloud';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Live 100dvh gameplay stage: fixed-step 60 fps simulation (engine), DPR-aware
 * canvas renderer, keyboard + pointer input and the frosted HUD.
 *
 * React only hears about discrete events (throttled HUD snapshot at ~10 Hz,
 * reflection quotes). The animation loop reads mutable engine state directly,
 * so no React state updates ever happen per frame.
 */
export function GameCanvas({ struggle, playerName, muted, onToggleMute, onBack }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controlsRef = useRef<{
    press: (key: InputKey, source: string) => void;
    release: (key: InputKey, source: string) => void;
    preview: () => void;
  } | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const audioRef = useRef<GameAudioEngine | null>(null);
  const progressRefs = useRef<ProgressBarRefs>({ fill: null, tip: null });
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const [held, setHeld] = useState<HeldState>({ jump: false, lean: false });
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const reduceMotion = useReducedMotion();
  const [notice, setNotice] = useState<QuoteNotice | null>(null);
  const [seasonShift, setSeasonShift] = useState<SeasonShiftNotice | null>(null);
  const [victory, setVictory] = useState<VictorySummary | null>(null);
  /** True once the final summit caption has finished — reveals the action bar. */
  const [finaleComplete, setFinaleComplete] = useState(false);

  const dismissNotice = useCallback((id: number) => {
    setNotice((current) => (current && current.id === id ? null : current));
  }, []);

  const dismissSeasonShift = useCallback((id: number) => {
    setSeasonShift((current) => (current && current.id === id ? null : current));
  }, []);

  const handleRestart = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setVictory(null);
    setFinaleComplete(false);
    setNotice(null);
    setSeasonShift(null);
    setHud(INITIAL_HUD);
    if (progressRefs.current.fill) progressRefs.current.fill.style.transform = 'scaleX(0)';
    if (progressRefs.current.tip) progressRefs.current.tip.style.left = '0%';
    engine.restart();
  }, []);

  const handlePreviewFinale = useCallback(() => {
    controlsRef.current?.preview();
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new Renderer(canvas);
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const audio = new GameAudioEngine();
    audio.setMuted(mutedRef.current);
    audioRef.current = audio;

    let noticeId = 0;
    let releaseAllInputs = () => {};
    const engine = new GameEngine({
      nextReflectionQuote: () => reflectionBag.next(),
      nextPillarQuote: () => pillarBag.next(),
      onReflection: ({ quote, cause }: { quote: string; cause: HitCause }) => {
        noticeId += 1;
        setNotice({ id: noticeId, quote, cause });
      },
      onPillarTriggered: ({ quote }) => {
        noticeId += 1;
        setNotice({ id: noticeId, quote, cause: 'pillar' });
        audio.playPillarRise();
      },
      onPillarLocked: () => audio.playPillarLock(),
      onWalkOffNudge: () => audio.playNudge(),
      onSeasonShift: ({ season }) => {
        noticeId += 1;
        setSeasonShift({ id: noticeId, message: season.shiftMessage });
      },
      onVictory: (summary) => {
        // Spectator Finale begins: drop any held input and show the action bar
        // only after the last caption has finished.
        releaseAllInputs();
        setFinaleComplete(false);
        setVictory(summary);
      },
      onFinaleChord: () => audio.playFinaleChord(),
      onFinaleComplete: () => setFinaleComplete(true),
      onHudUpdate: (snapshot) => setHud(snapshot),
    });
    engineRef.current = engine;

    engine.setReducedMotion(motionQuery.matches);
    renderer.setReducedMotion(motionQuery.matches);

    // Dev-only inspector for automated gameplay checks (stripped from production builds).
    const debugWindow = window as Window & { __tenacityDebug?: { engine: GameEngine } };
    if (import.meta.env.DEV) debugWindow.__tenacityDebug = { engine };

    /* -------------------------------------------------------------- */
    /* Input: deduplicated sources → engine (keyboard, canvas, hold UI) */
    /* -------------------------------------------------------------- */

    const jumpSources = new Set<string>();
    const leanSources = new Set<string>();
    // Taps/holds on the canvas itself (touch anywhere on the course to jump).
    const canvasPointers = new Set<number>();

    const syncInputs = () => {
      const jump = jumpSources.size > 0;
      const lean = leanSources.size > 0;
      engine.setInput('jump', jump);
      engine.setInput('lean', lean);
      setHeld((previous) =>
        previous.jump === jump && previous.lean === lean ? previous : { jump, lean },
      );
    };

    const press = (key: InputKey, source: string) => {
      // Spectator Finale is autopilot-only: ignore keyboard, touch and hold UI.
      if (engine.state.phase === 'victory') return;
      audio.unlock();
      const set = key === 'jump' ? jumpSources : leanSources;
      set.add(source);
      syncInputs();
    };

    const release = (key: InputKey, source: string) => {
      const set = key === 'jump' ? jumpSources : leanSources;
      if (!set.delete(source)) return;
      syncInputs();
    };

    const releaseEverything = () => {
      jumpSources.clear();
      leanSources.clear();
      canvasPointers.clear();
      engine.releaseInputs();
      setHeld((previous) => (previous.jump || previous.lean ? { jump: false, lean: false } : previous));
    };
    releaseAllInputs = releaseEverything;

    /** One-click / key-9 preview: warp to 985 m and clear finale overlays. */
    const triggerPreview = () => {
      if (engine.state.phase === 'victory') return;
      releaseEverything();
      audio.unlock();
      setVictory(null);
      setFinaleComplete(false);
      setNotice(null);
      setSeasonShift(null);
      engine.previewFinale();
    };

    controlsRef.current = { press, release, preview: triggerPreview };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      // Quick preview shortcut: 9 warps to the final 15 m of the course.
      if (event.code === 'Digit9' || event.code === 'Numpad9') {
        if (engine.state.phase === 'victory') return;
        event.preventDefault();
        if (event.repeat) return;
        triggerPreview();
        return;
      }
      const action = KEY_ACTIONS[event.code];
      if (!action) return;
      // During the spectator finale let Space/Enter activate focused actions.
      if (engine.state.phase === 'victory') return;
      // Keep Space and arrow keys from scrolling or re-clicking focused buttons.
      event.preventDefault();
      if (event.repeat) return;
      press(action, `key:${event.code}`);
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const action = KEY_ACTIONS[event.code];
      if (!action) return;
      release(action, `key:${event.code}`);
    };

    // Tap-and-hold anywhere on the course to jump.
    const handleCanvasDown = (event: PointerEvent) => {
      if (engine.state.phase === 'victory') return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      canvasPointers.add(event.pointerId);
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture can fail if the pointer was already released.
      }
      press('jump', `canvas:${event.pointerId}`);
    };
    const handleCanvasEnd = (event: PointerEvent) => {
      if (!canvasPointers.delete(event.pointerId)) return;
      release('jump', `canvas:${event.pointerId}`);
    };

    /* -------------------------------------------------------------- */
    /* Fixed-step simulation loop with interpolated rendering          */
    /* -------------------------------------------------------------- */

    let rafId = 0;
    let running = false;
    let lastTime = 0;
    let startTime = 0;
    let accumulator = 0;

    let lastBarProgress = -1;
    let lastBarFillNode: HTMLDivElement | null = null;
    const syncProgressBar = (alpha: number) => {
      const nodes = progressRefs.current;
      const fill = nodes.fill;
      const tip = nodes.tip;
      if (!fill && !tip) return;
      const interpCameraX = lerp(engine.state.prevCameraX, engine.state.cameraX, alpha);
      const ratio = clamp(interpCameraX / COURSE_LENGTH_PX, 0, 1);
      if (fill === lastBarFillNode && Math.abs(ratio - lastBarProgress) <= 0.00005) return;
      lastBarFillNode = fill;
      lastBarProgress = ratio;
      if (fill) fill.style.transform = `scaleX(${ratio})`;
      if (tip) tip.style.left = `${ratio * 100}%`;
    };

    const frame = (now: number) => {
      if (!running) return;
      rafId = requestAnimationFrame(frame);

      const delta = Math.min(Math.max((now - lastTime) / 1000, 0), MAX_FRAME_DELTA);
      lastTime = now;
      accumulator += delta;

      let steps = 0;
      while (accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
        engine.step(FIXED_DT);
        accumulator -= FIXED_DT;
        steps += 1;
      }
      // If we hit the step cap, drop the backlog instead of spiralling.
      if (steps === MAX_STEPS_PER_FRAME) accumulator = Math.min(accumulator, FIXED_DT);

      const alpha = accumulator / FIXED_DT;
      syncProgressBar(alpha);
      renderer.render(engine.state, (now - startTime) / 1000, alpha);
    };

    const startLoop = () => {
      if (running) return;
      running = true;
      lastTime = performance.now();
      startTime = lastTime;
      accumulator = 0;
      rafId = requestAnimationFrame(frame);
    };

    const stopLoop = () => {
      running = false;
      cancelAnimationFrame(rafId);
    };

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
      renderer.resize(width, height, dpr);
      engine.resize(width, height);
      if (!running) renderer.render(engine.state, 0, 0);
    };

    /* -------------------------------------------------------------- */
    /* Lifecycle: visibility, blur, DPR changes, reduced motion        */
    /* -------------------------------------------------------------- */

    const handleVisibility = () => {
      if (document.hidden) {
        releaseEverything();
        stopLoop();
      } else {
        startLoop();
      }
    };

    const handleBlur = () => releaseEverything();

    const handleMotionChange = () => {
      engine.setReducedMotion(motionQuery.matches);
      renderer.setReducedMotion(motionQuery.matches);
      if (!running) renderer.render(engine.state, 0, 0);
    };

    let dprQuery: MediaQueryList | null = null;
    const handleDprChange = () => {
      syncSize();
      watchDpr();
    };
    const watchDpr = () => {
      dprQuery?.removeEventListener('change', handleDprChange);
      dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      dprQuery.addEventListener('change', handleDprChange);
    };

    renderer.loadImages(() => {
      if (!running) renderer.render(engine.state, 0, 0);
    });

    const observer = new ResizeObserver(syncSize);
    observer.observe(canvas);
    window.addEventListener('resize', syncSize);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    canvas.addEventListener('pointerdown', handleCanvasDown);
    canvas.addEventListener('pointerup', handleCanvasEnd);
    canvas.addEventListener('pointercancel', handleCanvasEnd);
    canvas.addEventListener('lostpointercapture', handleCanvasEnd);
    document.addEventListener('visibilitychange', handleVisibility);
    motionQuery.addEventListener('change', handleMotionChange);

    syncSize();
    watchDpr();
    if (!document.hidden) startLoop();

    return () => {
      stopLoop();
      controlsRef.current = null;
      observer.disconnect();
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      canvas.removeEventListener('pointerdown', handleCanvasDown);
      canvas.removeEventListener('pointerup', handleCanvasEnd);
      canvas.removeEventListener('pointercancel', handleCanvasEnd);
      canvas.removeEventListener('lostpointercapture', handleCanvasEnd);
      document.removeEventListener('visibilitychange', handleVisibility);
      motionQuery.removeEventListener('change', handleMotionChange);
      dprQuery?.removeEventListener('change', handleDprChange);
      if (debugWindow.__tenacityDebug?.engine === engine) delete debugWindow.__tenacityDebug;
      if (engineRef.current === engine) engineRef.current = null;
      audio.dispose();
      if (audioRef.current === audio) audioRef.current = null;
      renderer.dispose();
    };
  }, []);

  /* ---------------------------------------------------------------- */
  /* On-screen hold buttons (pointer capture keeps releases reliable)  */
  /* ---------------------------------------------------------------- */

  const bindHold = (key: InputKey) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      const source = `btn:${key}:${event.pointerId}`;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failures; pointerup on the button still releases.
      }
      controlsRef.current?.press(key, source);
    },
    onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => {
      controlsRef.current?.release(key, `btn:${key}:${event.pointerId}`);
    },
    onPointerCancel: (event: ReactPointerEvent<HTMLButtonElement>) => {
      controlsRef.current?.release(key, `btn:${key}:${event.pointerId}`);
    },
    onLostPointerCapture: (event: ReactPointerEvent<HTMLButtonElement>) => {
      controlsRef.current?.release(key, `btn:${key}:${event.pointerId}`);
    },
    onContextMenu: (event: ReactPointerEvent<HTMLButtonElement>) => event.preventDefault(),
  });

  return (
    <section
      aria-label="Four-season mountain course gameplay stage"
      className="relative h-dvh w-full select-none overflow-hidden bg-cloud text-ink"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block h-full w-full touch-none"
        role="img"
        aria-describedby={victory && !finaleComplete ? 'finale-captions' : undefined}
        aria-label="Side-scrolling 1000 metre mountain course across four seasons — Spring Ridge, Golden Summer, Amber Autumn and Winter Summit. The Markhor leaps impossible canyon gaps that rise into golden bridges, jumps over cacti, leans low under incoming eagles, and finishes at the Winner Summit portal."
      >
        Live side-scrolling Markhor course across four seasons to the 1000 metre Winner Summit portal.
      </canvas>

      <p className="sr-only">
        Playing as {playerName}. Running to rise above: {struggle}. The course is 1000 metres across four 250-metre
        stages: Spring Ridge, Golden Summer, Amber Autumn and Winter Summit, finishing at the Winner Summit portal.
        Press Space, W, or Up Arrow to jump — hold longer for a higher jump, or tap and hold the course. Leap into the
        wide canyon gaps to summon a golden Rising Ground bridge; walk off without jumping and you are gently nudged
        back to press Jump. Hold Down Arrow, S, or the Lean button to crouch under incoming eagles. Lean under an eagle
        for a clean dodge. Hitting a cactus or an eagle shows a short reflection quote and restarts the run.
        Press 9, or the Preview 1000m button next to the sound control, to preview the 1000 metre summit finale.
      </p>

      {/* Layer 5 — minimalist frosted-glass HUD */}
      <GameHUD
        hud={hud}
        playerName={playerName}
        muted={muted}
        onToggleMute={onToggleMute}
        onBack={onBack}
        onPreviewFinale={handlePreviewFinale}
        progressRefs={progressRefs}
      />

      {/* Screen-reader quote announcement + seasonal milestone badge (visible quotes render as the sky cloud) */}
      <QuoteBanner
        notice={notice}
        onDismiss={dismissNotice}
        seasonShift={seasonShift}
        onSeasonShiftDismiss={dismissSeasonShift}
      />

      {/* 1000 m finale post-caption action bar (Play Again / New Check-In) */}
      <VictoryScreen
        captionsActive={victory !== null && !finaleComplete}
        visible={victory !== null && finaleComplete}
        onPlayAgain={handleRestart}
        onNewCheckIn={onBack}
      />

      {/* Layer 6 — hold controls (touch / mouse) + desktop key hints; fade out
          as the 1000 m Autopilot Spectator Finale takes over the camera. */}
      <AnimatePresence>
        {hud.phase !== 'victory' ? (
          <motion.div
            key="hold-controls"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : 14 }}
            transition={{ duration: reduceMotion ? 0.25 : 0.42, ease: [0.22, 0.61, 0.36, 1] }}
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 p-3 sm:p-4 lg:px-6 lg:pb-5"
          >
        <button
          type="button"
          {...bindHold('lean')}
          aria-label="Hold to lean low under incoming eagles (Down Arrow or S)"
          className={`pointer-events-auto inline-flex h-14 min-w-[8.25rem] touch-none items-center justify-center gap-2.5 rounded-2xl border px-4 shadow-card backdrop-blur-md transition-[transform,background-color,border-color,color] duration-75 active:scale-[0.98] sm:h-16 sm:min-w-[10rem] sm:px-5 ${focusRing} ${
            held.lean
              ? '-translate-y-0.5 border-amber-300 bg-amber-50/95 text-amber-800'
              : 'border-white/85 bg-white/80 text-ink hover:bg-white/95'
          }`}
        >
          <LeanIcon className="h-6 w-6 shrink-0" />
          <span className="flex flex-col items-start whitespace-nowrap leading-tight">
            <span className="font-display text-sm font-extrabold tracking-[-0.01em]">Lean</span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] opacity-70">
              {held.lean ? 'Ducking low' : 'Hold · Duck'}
            </span>
          </span>
        </button>

        <div
          className="pointer-events-none hidden select-none items-center gap-2 pb-1.5 lg:flex"
          aria-hidden="true"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/75 px-3 py-1.5 text-[11px] font-semibold text-ink-muted shadow-sm backdrop-blur-md">
            <kbd className="rounded-md border border-line bg-white px-1.5 py-0.5 font-sans text-[10px] font-bold text-ink shadow-sm">
              Space
            </kbd>
            <kbd className="rounded-md border border-line bg-white px-1.5 py-0.5 font-sans text-[10px] font-bold text-ink shadow-sm">
              W
            </kbd>
            <kbd className="rounded-md border border-line bg-white px-1.5 py-0.5 font-sans text-[10px] font-bold text-ink shadow-sm">
              ↑
            </kbd>
            <span className="ml-0.5 text-ink">Jump</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/75 px-3 py-1.5 text-[11px] font-semibold text-ink-muted shadow-sm backdrop-blur-md">
            <kbd className="rounded-md border border-line bg-white px-1.5 py-0.5 font-sans text-[10px] font-bold text-ink shadow-sm">
              ↓
            </kbd>
            <kbd className="rounded-md border border-line bg-white px-1.5 py-0.5 font-sans text-[10px] font-bold text-ink shadow-sm">
              S
            </kbd>
            <span className="ml-0.5 text-ink">Lean</span>
          </span>
        </div>

        <button
          type="button"
          {...bindHold('jump')}
          aria-label="Hold to jump over cacti and leap impossible gaps (Space, W, Up Arrow, or tap the course)"
          className={`pointer-events-auto inline-flex h-14 min-w-[8.25rem] touch-none items-center justify-center gap-2.5 rounded-2xl border px-4 shadow-card transition-[transform,background-color,border-color,color] duration-75 active:scale-[0.98] sm:h-16 sm:min-w-[10rem] sm:px-5 ${focusRing} ${
            held.jump
              ? 'translate-y-0.5 border-indigo-800 bg-brand-hover text-white'
              : 'border-indigo-500/40 bg-gradient-to-br from-brand to-brand-hover text-white hover:from-brand-hover hover:to-indigo-800'
          }`}
        >
          <JumpIcon className="h-6 w-6 shrink-0" />
          <span className="flex flex-col items-start whitespace-nowrap leading-tight">
            <span className="font-display text-sm font-extrabold tracking-[-0.01em]">Jump</span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] opacity-80">
              {held.jump ? 'Leaping' : 'Hold · Leap'}
            </span>
          </span>
        </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
