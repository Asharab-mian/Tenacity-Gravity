import { useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FINALE_CAPTIONS } from '../data/quotes';
import { FINALE_TIMING } from '../game/finale';
import { LoopIcon } from './icons';

interface VictoryScreenProps {
  /** True while the 1000 m finale caption overlay should be mounted. */
  captionsActive: boolean;
  /** True once the captions have finished traversing — reveals the action bar. */
  visible: boolean;
  /** Replays the full 1000 m four-season course from 0 m Spring Ridge. */
  onPlayAgain: () => void;
  /** Returns to the welcome stage to start a fresh check-in. */
  onNewCheckIn: () => void;
}

interface CaptionSegment {
  text: string;
  /** Amber-Gold italic emphasis run. */
  highlight: boolean;
}

/**
 * Amber-Gold italic emphasis inside each finale sentence (strict 1..6).
 * Derived from FINALE_CAPTIONS so the rendered HTML always matches the copy.
 */
const CAPTION_HIGHLIGHTS: readonly (readonly string[])[] = [
  ['1000m summit', 'refused to quit'],
  ['honest effort every single day'],
  ['never change who you are'],
  ['power to get back up'],
  ['rise again', '1% better every single time'],
  ['Keep trying', 'brightest horizon is still ahead'],
];

function splitCaptionSegments(text: string, phrases: readonly string[]): CaptionSegment[] {
  const segments: CaptionSegment[] = [];
  let cursor = 0;
  for (const phrase of phrases) {
    const index = text.indexOf(phrase, cursor);
    if (index < 0) continue;
    if (index > cursor) segments.push({ text: text.slice(cursor, index), highlight: false });
    segments.push({ text: phrase, highlight: true });
    cursor = index + phrase.length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), highlight: false });
  return segments.length > 0 ? segments : [{ text, highlight: false }];
}

const FINALE_CAPTION_SEGMENTS: readonly CaptionSegment[][] = FINALE_CAPTIONS.map((text, index) =>
  splitCaptionSegments(text, CAPTION_HIGHLIGHTS[index] ?? []),
);

/**
 * Six-sentence 1000 m finale message rendered as real HTML `<p>` elements in
 * strict 1 → 6 DOM order. A stationary mask softly fades the top and bottom
 * edges; the full-height track glides linearly from translateY(-100%) to
 * translateY(110%) over 18 s while the canvas sand particles drift across the
 * bottom fade zone. The track stacks visually bottom-up (column-reverse) so
 * sentence 1 enters the top fade first as the track travels downward. With
 * reduced motion the track stays static, readable and scrollable instead.
 */
function FinaleCaptionsOverlay() {
  return (
    <section
      id="finale-captions"
      aria-label="1000 metre summit message"
      className="finale-captions-mask pointer-events-none absolute inset-0 z-20 select-none overflow-hidden"
    >
      <div
        className="finale-captions-track"
        style={{
          animationDelay: `${FINALE_TIMING.captionsStartSeconds}s`,
          animationDuration: `${FINALE_TIMING.captionTravelSeconds}s`,
        }}
      >
        {FINALE_CAPTION_SEGMENTS.map((segments, paragraphIndex) => (
          <p key={paragraphIndex} className="finale-caption-text font-semibold">
            {segments.map((segment, segmentIndex) =>
              segment.highlight ? (
                <em key={segmentIndex}>{segment.text}</em>
              ) : (
                <span key={segmentIndex}>{segment.text}</span>
              ),
            )}
          </p>
        ))}
      </div>
    </section>
  );
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-cloud';

/**
 * 1000 m Cinematic Spectator Finale overlays:
 * - the six-sentence HTML/CSS caption passage glides top→bottom beneath the
 *   Spectator Finale pill while canvas sand drifts across the bottom fade,
 * - after the captions exit, the whole scene softly blurs behind a centered
 *   circular reload button that restarts from 0 m Spring Ridge, while the
 *   calm New Check-In action sits in the bottom-right corner.
 */
export function VictoryScreen({
  captionsActive,
  visible,
  onPlayAgain,
  onNewCheckIn,
}: VictoryScreenProps) {
  const playAgainRef = useRef<HTMLButtonElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!visible) return;
    // Move keyboard focus to the primary action once the captions finish.
    const frame = window.requestAnimationFrame(() => {
      playAgainRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [visible]);

  return (
    <>
      {captionsActive ? <FinaleCaptionsOverlay key="finale-captions" /> : null}
      <AnimatePresence>
        {visible ? (
          <motion.div
            key="finale-actions"
            role="group"
            aria-label="Summit finale actions"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.3 : 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-0 z-40 bg-cloud/10 backdrop-blur-[5px]"
          >
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <button
                ref={playAgainRef}
                type="button"
                onClick={onPlayAgain}
                aria-label="Play Again"
                title="Play Again — restart from 0 m Spring Ridge"
                className={`group pointer-events-auto inline-flex h-20 w-20 items-center justify-center rounded-full border border-white/80 bg-brand text-white shadow-[0_22px_50px_-16px_rgba(79,70,229,0.95),0_0_38px_rgba(253,230,138,0.45)] transition duration-200 hover:scale-[1.04] hover:bg-brand-hover active:scale-[0.98] sm:h-24 sm:w-24 ${focusRing}`}
              >
                <LoopIcon className="h-9 w-9 transition-transform duration-300 group-hover:-rotate-45 sm:h-10 sm:w-10" />
              </button>
            </div>

            <button
              type="button"
              onClick={onNewCheckIn}
              className={`pointer-events-auto absolute bottom-[44px] right-4 inline-flex h-11 items-center justify-center rounded-full border border-line bg-white/95 px-5 font-display text-sm font-bold tracking-[-0.01em] text-ink shadow-[0_16px_36px_-18px_rgba(15,23,42,0.5)] transition hover:border-brand/30 hover:bg-white active:scale-[0.98] sm:bottom-[48px] sm:right-6 sm:h-12 sm:px-6 ${focusRing}`}
            >
              New Check-In
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
