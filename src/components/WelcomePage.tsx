import { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import { describeTriggers } from '../data/triggers';
import type { UserProfile } from '../types';
import { Header } from './Header';
import { HowItWorksModal } from './HowItWorksModal';
import { ZeroGravityScene } from './ZeroGravityScene';
import { ArrowRightIcon, SparkIcon } from './icons';

interface WelcomePageProps {
  profile: UserProfile;
  muted: boolean;
  onToggleMute: () => void;
  /** Back to the login / check-in form. */
  onEditProfile: () => void;
  /** Enters the playable four-season 1000 m mountain course. */
  onStart: () => void;
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a2035]';

function buildWelcomeCopy(triggers: readonly string[]): string {
  if (triggers.length === 0) {
    return 'Whatever today is carrying, you don’t have to hold it all at once. Set it down for a moment — then let’s rise anyway.';
  }

  return `You came in carrying ${describeTriggers(triggers)}. Set some of that weight down for a moment — then let’s rise anyway.`;
}

/**
 * Post-login home stage: a gentle welcome floating over the zero-gravity
 * highland where Markhor hovers. The player's name sits in the top-right
 * corner and follows them into the game HUD.
 */
export function WelcomePage({ profile, muted, onToggleMute, onEditProfile, onStart }: WelcomePageProps) {
  const [isHowItWorksOpen, setIsHowItWorksOpen] = useState(false);
  const openHowItWorks = useCallback(() => setIsHowItWorksOpen(true), []);
  const closeHowItWorks = useCallback(() => setIsHowItWorksOpen(false), []);

  const copy = buildWelcomeCopy(profile.triggers);

  return (
    <section
      aria-labelledby="welcome-title"
      className="relative flex min-h-dvh w-full flex-col overflow-hidden bg-[#1b4f7a] text-white"
    >
      <ZeroGravityScene className="absolute inset-0 z-0 h-full w-full" />

      <div className="pointer-events-none relative z-20 flex min-h-dvh w-full flex-col">
        <Header
          tone="scene"
          muted={muted}
          onToggleMute={onToggleMute}
          onOpenHowItWorks={openHowItWorks}
          playerName={profile.name}
          onEditProfile={onEditProfile}
        />

        <main className="pointer-events-none relative mx-auto flex w-full max-w-[1320px] flex-1 flex-col justify-end px-4 pb-4 pt-2 sm:px-8 sm:pb-8 lg:px-10 lg:pb-10">
          <motion.div
            initial={{ opacity: 0, y: 26, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-auto w-full max-w-[480px] rounded-[26px] border border-white/25 bg-[#071c2f]/50 p-4 shadow-[0_36px_90px_-34px_rgba(2,14,26,0.92)] backdrop-blur-xl sm:rounded-[30px] sm:p-6 lg:mb-1 compact:p-4 sm:compact:p-5"
          >
            <p className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-amber-100 sm:px-3 sm:text-[10px]">
              <SparkIcon className="h-3 w-3 text-amber-300" />
              A gentle welcome
            </p>

            <h1
              id="welcome-title"
              className="mt-2.5 font-display text-[clamp(1.85rem,7vw,2.75rem)] font-extrabold leading-[1.04] tracking-[-0.035em] text-white sm:mt-3 compact:mt-2.5 compact:text-[2rem]"
            >
              Welcome, <span className="text-amber-200">{profile.name}</span>.
            </h1>

            <p className="mt-2 font-display text-[16px] font-semibold leading-snug text-white/95 sm:mt-2.5 sm:text-[17px] compact:mt-2 compact:text-base">
              Take a breath. You’re here now.
            </p>

            <p className="mt-1.5 max-w-[27rem] text-[13px] leading-relaxed text-white/78 sm:mt-2 sm:text-sm">
              {copy}
            </p>

            {profile.triggers.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 sm:mt-3" aria-label="What you checked in with">
                {profile.triggers.map((trigger) => (
                  <span
                    key={trigger}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-amber-50 sm:text-[11.5px]"
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                    <span className="truncate">{trigger}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="mt-3 flex items-center gap-2 sm:mt-4 sm:gap-2.5 compact:mt-3">
              <motion.button
                type="button"
                onClick={onStart}
                whileTap={{ scale: 0.98 }}
                className={`group inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 font-display text-[14.5px] font-bold text-white shadow-[0_16px_34px_-14px_rgba(79,70,229,0.95)] transition hover:bg-brand-hover sm:h-12 sm:flex-none sm:min-w-[11.5rem] sm:px-5 sm:text-[15px] ${focusRing}`}
              >
                Let’s rise
                <ArrowRightIcon className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-0.5" />
              </motion.button>

              <button
                type="button"
                onClick={onEditProfile}
                className={`inline-flex h-11 shrink-0 items-center justify-center rounded-xl px-2.5 text-xs font-semibold text-white/72 underline decoration-white/25 underline-offset-4 transition hover:text-white hover:decoration-amber-300 sm:px-3 sm:text-[12.5px] ${focusRing}`}
              >
                Change check-in
              </button>
            </div>

            <p className="mt-2.5 text-[10.5px] leading-relaxed text-white/52 sm:mt-3 sm:text-[11px]">
              No password, no pressure — stay at your own pace.
            </p>
          </motion.div>
        </main>
      </div>

      <HowItWorksModal open={isHowItWorksOpen} onClose={closeHowItWorks} />
    </section>
  );
}
