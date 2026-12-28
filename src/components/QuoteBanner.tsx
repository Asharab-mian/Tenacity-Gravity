import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { SparkIcon } from './icons';
import type { QuoteCause } from '../game/Entities';
import { QUOTE_CLOUD_TAGS, QUOTE_CLOUD_TIMING } from '../data/quotes';

export interface QuoteNotice {
  /** Monotonic id so back-to-back quotes of the same text still re-announce. */
  id: number;
  quote: string;
  cause: QuoteCause;
}

export interface SeasonShiftNotice {
  /** Monotonic id so consecutive seasonal milestones animate cleanly. */
  id: number;
  /** Copy from LevelData, e.g. "SEASON SHIFT: AMBER AUTUMN — Keep Rising". */
  message: string;
}

interface QuoteBannerProps {
  notice: QuoteNotice | null;
  onDismiss: (id: number) => void;
  /** Non-blocking seasonal milestone badge shown at 250 m / 500 m / 750 m. */
  seasonShift?: SeasonShiftNotice | null;
  onSeasonShiftDismiss?: (id: number) => void;
}

/** Matches the canvas sky cloud's 6.5s gather → hold → dispersal lifetime. */
const QUOTE_CLOUD_HIDE_MS = Math.round(QUOTE_CLOUD_TIMING.totalSeconds * 1000);
/** Seasonal transition badges flash briefly and then fade out without pausing play. */
const SEASON_SHIFT_HIDE_MS = 3400;

/**
 * Non-blocking quote presentation shell.
 *
 * Quote text itself is rendered as a volumetric sky cloud on the gameplay
 * canvas at top: 115px — never as a rectangular card and never in a bottom
 * overlay lane. This component only keeps the polite screen-reader
 * announcement (auto-dismissed in sync with the cloud) and the compact seasonal
 * milestone badge.
 */
export function QuoteBanner({
  notice,
  onDismiss,
  seasonShift = null,
  onSeasonShiftDismiss,
}: QuoteBannerProps) {
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => onDismiss(notice.id), QUOTE_CLOUD_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [notice, onDismiss]);

  useEffect(() => {
    if (!seasonShift || !onSeasonShiftDismiss) return;
    const timer = window.setTimeout(
      () => onSeasonShiftDismiss(seasonShift.id),
      SEASON_SHIFT_HIDE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [seasonShift, onSeasonShiftDismiss]);

  const announcement = notice
    ? `${QUOTE_CLOUD_TAGS[notice.cause === 'pillar' ? 'pillar' : 'reflection']}: ${notice.quote}`
    : '';

  return (
    <>
      {/* Screen-reader equivalent of the visible sky quote cloud. */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Seasonal milestone pill only — clears the wrapped meter line on mobile and the single-row HUD on desktop. */}
      <div
        className="pointer-events-none absolute inset-x-0 top-[132px] z-30 flex justify-center px-3 sm:px-5 lg:top-[84px]"
        aria-live="polite"
      >
        <AnimatePresence>
          {seasonShift ? (
            <motion.div
              key={`season-${seasonShift.id}`}
              role="status"
              aria-atomic="true"
              initial={{ opacity: 0, y: -14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.97 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex max-w-[calc(100vw-1.5rem)] items-center gap-2.5 overflow-hidden rounded-full border border-amber-200/90 bg-white/85 py-2 pl-4 pr-4 shadow-card backdrop-blur-md sm:pr-5"
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500"
              />
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <SparkIcon className="h-3.5 w-3.5" />
              </span>
              <p className="truncate font-display text-[12px] font-bold tracking-[0.01em] text-ink sm:text-[13px]">
                {seasonShift.message}
              </p>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </>
  );
}
