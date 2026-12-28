import type { MutableRefObject } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { HudSnapshot } from '../game/Entities';
import { LogoMark } from './LogoMark';
import { ProfileChip } from './ProfileChip';
import {
  ArrowLeftIcon,
  FlagIcon,
  SoundOffIcon,
  SoundOnIcon,
  SparkIcon,
} from './icons';

export interface ProgressBarRefs {
  fill: HTMLDivElement | null;
  tip: HTMLSpanElement | null;
}

interface GameHUDProps {
  hud: HudSnapshot;
  playerName: string;
  muted: boolean;
  onToggleMute: () => void;
  onBack: () => void;
  /** Warps to 985 m for a quick one-click preview of the 1000 m finale. */
  onPreviewFinale: () => void;
  /** Direct DOM refs driven at 60 fps by the game loop (zero React re-renders). */
  progressRefs?: MutableRefObject<ProgressBarRefs>;
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-cloud';

/** Subtle 25%, 50%, 75% course ticks (they align with the 250 / 500 / 750 m season gates). */
const PROGRESS_TICKS = [25, 50, 75] as const;

/**
 * Frosted Sunlit Horizon HUD for the four-season 1000 m course:
 * live `XXX / 1000 m` progress with 25/50/75% ticks, dynamic stage subtitle,
 * leap/pillar counters and profile controls. Pointer-events stay contained so
 * gameplay input is never blocked.
 *
 * At 1000 m the HUD fades away into Autopilot Spectator Mode and is replaced
 * by the subtle frosted `🎬 SPECTATOR FINALE • 1000M SUMMIT` pill below the
 * cinematic letterbox bar.
 */
export function GameHUD({
  hud,
  playerName,
  muted,
  onToggleMute,
  onBack,
  onPreviewFinale,
  progressRefs,
}: GameHUDProps) {
  const progress = Math.min(Math.max(hud.progress, 0), 1);
  const progressPercent = progress * 100;
  const finaleActive = hud.phase === 'victory';
  const reduceMotion = useReducedMotion();

  return (
    <>
      <AnimatePresence>
        {!finaleActive ? (
          <motion.div
            key="game-hud"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : -10 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-x-0 top-0 z-20 p-3 sm:p-4 lg:px-6 lg:py-5"
          >
            <header className="pointer-events-auto mx-auto flex w-full max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-white/80 bg-white/75 px-3 py-2.5 shadow-card backdrop-blur-md sm:px-4">
              <div className="flex shrink-0 items-center gap-2.5">
                <LogoMark className="h-11 w-11 sm:h-12 sm:w-12" />
                <div
                  className="hidden leading-tight sm:block sm:min-w-[10.5rem]"
                  title={`${hud.seasonName} — ${hud.seasonTagline}`}
                >
                  <p className="font-display text-[15px] font-extrabold tracking-[-0.02em] text-ink">
                    Tenacity <span className="text-brand">Gravity</span>
                  </p>
                  <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                    {hud.seasonSubtitle}
                  </p>
                </div>
              </div>

              <div className="order-last flex w-full min-w-0 items-center gap-2.5 lg:order-none lg:w-auto lg:flex-1 lg:px-2">
                <span className="hidden shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted xl:inline-flex">
                  <FlagIcon className="h-3.5 w-3.5 text-brand" />
                  Course progress
                </span>
                <div className="relative min-w-0 flex-1">
                  <div
                    className="relative h-2.5 overflow-hidden rounded-full bg-brand-soft/45 ring-1 ring-inset ring-line"
                    role="progressbar"
                    aria-label="Course progress across the four-season 1000 metre mountain course"
                    aria-valuemin={0}
                    aria-valuemax={hud.courseLengthMeters}
                    aria-valuenow={hud.meters}
                    aria-valuetext={`${hud.meters} of ${hud.courseLengthMeters} metres · ${hud.seasonSubtitle}`}
                  >
                    <div
                      ref={(node) => {
                        if (progressRefs) progressRefs.current.fill = node;
                      }}
                      className="h-full w-full origin-left rounded-full bg-gradient-to-r from-brand to-brand-hover"
                      style={{ transform: `scaleX(${progress})` }}
                    />
                    {PROGRESS_TICKS.map((tick) => (
                      <span
                        key={tick}
                        aria-hidden="true"
                        title={`${tick}% · ${Math.round((hud.courseLengthMeters * tick) / 100)} m`}
                        className="absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-ink/20"
                        style={{ left: `${tick}%` }}
                      />
                    ))}
                  </div>
                  {/* Amber-gold leading tip: the same "Rising Ground" warmth marks effort. */}
                  <span
                    ref={(node) => {
                      if (progressRefs) progressRefs.current.tip = node;
                    }}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-reward shadow-[0_0_0_2px_rgba(245,158,11,0.28)]"
                    style={{ left: `${progressPercent}%` }}
                  />
                </div>
                <span className="min-w-[5.75rem] shrink-0 text-right text-xs font-semibold tabular-nums text-ink">
                  {hud.meters} / {hud.courseLengthMeters} m
                </span>
              </div>

              <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5 lg:ml-0">
                <div
                  role="status"
                  aria-label={`Leaps taken: ${hud.leapsTaken}. Pillars risen: ${hud.pillarsRisen}.`}
                  title="Impossible-gap leaps taken and Rising Ground pillars risen"
                  className="flex shrink-0 flex-col rounded-xl border border-amber-200/80 bg-amber-50/85 px-2 py-1 text-[9.5px] font-bold uppercase leading-tight tracking-[0.04em] text-amber-800 shadow-sm backdrop-blur sm:px-2.5"
                >
                  <span className="flex items-center justify-between gap-2 whitespace-nowrap">
                    <span className="flex items-center gap-1">
                      <SparkIcon className="h-2.5 w-2.5 text-amber-500" />
                      Leaps Taken
                    </span>
                    <span className="text-[11px] tabular-nums text-amber-900">{hud.leapsTaken}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2 whitespace-nowrap">
                    <span>Pillars Risen</span>
                    <span className="text-[11px] tabular-nums text-amber-900">{hud.pillarsRisen}</span>
                  </span>
                </div>
                <ProfileChip name={playerName} tone="light" compactOnMobile />

                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.blur();
                    onBack();
                  }}
                  aria-label="Back to welcome"
                  title="Back to welcome"
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white/85 text-ink-muted shadow-sm backdrop-blur transition hover:border-brand/30 hover:bg-white hover:text-ink ${focusRing}`}
                >
                  <ArrowLeftIcon className="h-[18px] w-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.blur();
                    onPreviewFinale();
                  }}
                  aria-label="Preview 1000 metre finale ending"
                  title="Preview 1000 m ending (key 9)"
                  className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-line/80 bg-white/60 px-1.5 text-[10px] font-semibold uppercase tracking-[0.05em] text-ink-muted shadow-sm backdrop-blur transition hover:border-brand/30 hover:bg-white hover:text-ink sm:h-9 sm:px-2.5 ${focusRing}`}
                >
                  <span
                    aria-hidden="true"
                    className="rounded-md border border-line/90 bg-white/90 px-1 py-px font-sans text-[9px] font-bold tabular-nums text-ink-muted shadow-sm"
                  >
                    9
                  </span>
                  <span aria-hidden="true" className="hidden whitespace-nowrap sm:inline">
                    Preview 1000m
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.blur();
                    onToggleMute();
                  }}
                  aria-pressed={muted}
                  aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                  title={muted ? 'Sound off — click to unmute' : 'Sound on — click to mute'}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white/85 shadow-sm backdrop-blur transition hover:border-brand/30 hover:bg-white ${
                    muted ? 'text-ink-muted' : 'text-ink'
                  } ${focusRing}`}
                >
                  {muted ? <SoundOffIcon className="h-[18px] w-[18px]" /> : <SoundOnIcon className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </header>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {finaleActive ? (
          <motion.div
            key="spectator-pill"
            initial={{ opacity: 0, y: reduceMotion ? 0 : -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: reduceMotion ? 0.18 : 0.25, ease: 'easeOut' } }}
            transition={{ duration: 0.55, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-x-0 top-[40px] z-30 flex justify-center px-4"
          >
            <p
              role="status"
              className="inline-flex items-center justify-center rounded-full border border-white/70 bg-white/70 px-4 py-1.5 text-center font-display text-[10px] font-extrabold uppercase tracking-[0.16em] text-ink shadow-[0_12px_30px_-16px_rgba(15,23,42,0.5)] backdrop-blur-md sm:text-[11px]"
            >
              🎬 SPECTATOR FINALE • 1000M SUMMIT
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
