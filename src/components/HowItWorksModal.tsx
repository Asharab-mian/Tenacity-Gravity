import { useEffect, useRef } from 'react';
import type { ComponentType } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BirdIcon, BoltIcon, CloseIcon, FlagIcon, PillarIcon, SparkIcon } from './icons';
import type { IconProps } from './icons';

interface HowItWorksModalProps {
  open: boolean;
  onClose: () => void;
}

interface Step {
  icon: ComponentType<IconProps>;
  tone: 'brand' | 'reward' | 'hazard';
  title: string;
  body: string;
}

const STEPS: readonly Step[] = [
  {
    icon: FlagIcon,
    tone: 'brand',
    title: 'Check in with your “impossible”',
    body: 'Share your name and, if you like, up to two things weighing on you. It shapes the welcome waiting for you.',
  },
  {
    icon: SparkIcon,
    tone: 'brand',
    title: 'Take a zero-gravity breath',
    body: 'Before the run, Markhor floats through a sunlit valley. Move your pointer over Markhor to blur the spot beneath it.',
  },
  {
    icon: BoltIcon,
    tone: 'brand',
    title: 'Charge your leap',
    body: 'Hold Jump to fill the effort arc around your runner. Release at 85% or more to give the leap everything you’ve got.',
  },
  {
    icon: PillarIcon,
    tone: 'reward',
    title: 'Fall with full effort? Rise instead.',
    body: 'Impossible gaps are too wide to clear. When an all-in jump falls short, a glowing Rising Pillar lifts you safely to the next ledge — with a fresh reminder that never repeats.',
  },
  {
    icon: BirdIcon,
    tone: 'hazard',
    title: 'Bump a bird or hold back? Reflect and retry.',
    body: 'A hesitant jump or a patrolling bird returns you to the last checkpoint with an honest, encouraging nudge. No lectures, no repeated quotes.',
  },
];

const TONE_TILE: Record<Step['tone'], string> = {
  brand: 'bg-mist text-brand',
  reward: 'bg-amber-50 text-reward',
  hazard: 'bg-rose-50 text-hazard',
};

/**
 * Accessible "How It Works" dialog: backdrop + Escape to close, focus moved
 * into the panel on open and restored on close, and Tab kept inside the panel.
 */
export function HowItWorksModal({ open, onClose }: HowItWorksModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => panelRef.current?.focus(), 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab' || !panelRef.current) return;

      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || active === panelRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="how-it-works"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <div className="absolute inset-0 bg-ink/45 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />

          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="how-it-works-title"
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-white p-4 shadow-[0_30px_70px_-24px_rgba(15,23,42,0.45)] outline-none sm:p-6 compact:p-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-700">
                  <SparkIcon className="h-3 w-3" />
                  The rules of rising
                </p>
                <h2
                  id="how-it-works-title"
                  className="mt-2.5 font-display text-xl font-bold leading-tight tracking-[-0.02em] text-ink sm:mt-3 sm:text-2xl"
                >
                  How Tenacity Gravity works
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted sm:text-sm">
                  A tiny obstacle course about giving your all — especially when the gap looks impossible.
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close How It Works"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink-muted transition hover:bg-cloud hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-3 sm:mt-4 sm:space-y-3 compact:mt-3 compact:space-y-2.5">
              {STEPS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li key={step.title} className="flex gap-3 sm:gap-3.5">
                    <span
                      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${TONE_TILE[step.tone]}`}
                    >
                      <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                      <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-line bg-white text-[9px] font-bold tabular-nums text-ink-muted">
                        {index + 1}
                      </span>
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold leading-snug text-ink sm:text-[15px]">
                        {step.title}
                      </h3>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted sm:text-[13px]">{step.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>

            <div className="mt-4 rounded-xl border border-line bg-cloud px-3.5 py-2.5 sm:mt-4 sm:px-4 compact:mt-3 compact:py-2">
              <p className="text-xs leading-relaxed text-ink-muted">
                <span className="font-semibold text-ink">Controls:</span> WASD / Arrow Keys + Space on desktop, or
                the on-screen touch buttons on mobile. Hold Jump to charge effort.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 font-display text-sm font-bold text-white shadow-[0_12px_24px_-10px_rgba(79,70,229,0.65)] transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 compact:mt-3"
            >
              Got it — let’s rise
              <SparkIcon className="h-4 w-4" />
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
