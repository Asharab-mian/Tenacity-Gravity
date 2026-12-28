import { useCallback, useState } from 'react';
import type { ComponentType } from 'react';
import { motion } from 'framer-motion';
import type { UserProfile } from '../types';
import { CheckInForm } from './CheckInForm';
import { Header } from './Header';
import { HowItWorksModal } from './HowItWorksModal';
import { JumpIcon, SparkIcon, UserIcon } from './icons';
import type { IconProps } from './icons';

interface LoginPageProps {
  muted: boolean;
  onToggleMute: () => void;
  /** Prefills the form when a player comes back to edit their check-in. */
  initialProfile?: UserProfile | null;
  onSubmit: (profile: UserProfile) => void;
}

interface Step {
  icon: ComponentType<IconProps>;
  step: string;
  title: string;
  body: string;
  tone: string;
}

const STEPS: readonly Step[] = [
  {
    icon: UserIcon,
    step: '01',
    title: 'Say hello',
    body: 'Your name and up to two things weighing on you.',
    tone: 'bg-mist text-brand',
  },
  {
    icon: SparkIcon,
    step: '02',
    title: 'Float a little',
    body: 'Meet Markhor in zero gravity before the run begins.',
    tone: 'bg-amber-50 text-amber-600',
  },
  {
    icon: JumpIcon,
    step: '03',
    title: 'Take the leap',
    body: 'Play the ridge with your name cheering you on.',
    tone: 'bg-emerald-50 text-emerald-700',
  },
];

/**
 * Opening login screen. The old "interests" check-in now lives inside the
 * sign-in card, beside the name field — no password, no account.
 */
export function LoginPage({ muted, onToggleMute, initialProfile, onSubmit }: LoginPageProps) {
  const [isHowItWorksOpen, setIsHowItWorksOpen] = useState(false);
  const openHowItWorks = useCallback(() => setIsHowItWorksOpen(true), []);
  const closeHowItWorks = useCallback(() => setIsHowItWorksOpen(false), []);

  return (
    <div className="relative flex min-h-dvh w-full flex-col overflow-x-clip bg-[#f6f9ff] text-ink md:h-dvh md:overflow-hidden">
      {/* Calm sunlit sky, soft energy orbs and a faint highland horizon */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(155deg,#f1f7ff_0%,#fbfdff_42%,#fff8ea_100%)]" />
        <div className="bg-dot-grid absolute inset-0 opacity-50" />
        <div className="absolute -right-32 -top-40 h-[540px] w-[540px] rounded-full bg-[radial-gradient(circle_at_center,rgba(251,191,36,0.32)_0%,rgba(251,191,36,0.12)_38%,rgba(251,191,36,0)_70%)]" />
        <div className="absolute -left-40 top-[18%] h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.22)_0%,rgba(99,102,241,0.07)_42%,rgba(99,102,241,0)_72%)]" />
        <div className="absolute right-[28%] top-16 hidden h-28 w-28 rounded-full bg-gradient-to-br from-amber-200/70 via-amber-300/60 to-orange-300/50 blur-[2px] lg:block lg:animate-float-slow" />

        <div className="absolute -left-16 top-[30%] h-20 w-64 rounded-full bg-white/80 blur-2xl" />
        <div className="absolute right-[6%] top-[12%] h-16 w-48 rounded-full bg-white/70 blur-xl" />

        {/* Misty highland ridges along the base */}
        <svg
          viewBox="0 0 1440 420"
          preserveAspectRatio="xMidYMax slice"
          className="absolute inset-x-0 bottom-0 h-[44%] w-full"
        >
          <path
            d="M0 248 C 150 208 250 150 360 96 C 408 148 452 178 520 206 C 610 150 690 82 792 34 C 870 118 944 166 1048 194 C 1140 142 1250 118 1440 178 L1440 420 L0 420 Z"
            fill="#c7dcf3"
            opacity="0.5"
          />
          <path
            d="M0 306 C 160 258 320 272 470 226 C 610 286 740 240 880 202 C 1030 260 1210 224 1440 262 L1440 420 L0 420 Z"
            fill="#b2d2cb"
            opacity="0.4"
          />
          <path
            d="M0 352 C 210 312 380 342 590 312 C 800 346 1040 300 1230 328 C 1340 342 1390 334 1440 326 L1440 420 L0 420 Z"
            fill="#a5cb9f"
            opacity="0.34"
          />
        </svg>

        {/* Drifting pollen specks */}
        <div className="absolute left-[8%] top-[64%] h-2 w-2 rounded-full bg-amber-300/70 animate-float-y" />
        <div className="absolute left-[44%] top-[14%] h-1.5 w-1.5 rounded-full bg-brand/30 animate-float-y [animation-delay:1.4s]" />
        <div className="absolute right-[9%] top-[70%] h-2.5 w-2.5 rounded-full bg-amber-400/60 animate-float-y [animation-delay:0.8s]" />
        <div className="absolute right-[38%] top-[88%] h-1.5 w-1.5 rounded-full bg-emerald-500/35 animate-float-y [animation-delay:2.1s]" />
      </div>

      <Header muted={muted} onToggleMute={onToggleMute} onOpenHowItWorks={openHowItWorks} />

      <main className="relative z-10 mx-auto flex w-full max-w-[1260px] flex-1 flex-col justify-center gap-5 px-4 pb-10 pt-1 sm:px-8 md:grid md:min-h-0 md:grid-cols-[minmax(0,0.84fr)_minmax(0,1.16fr)] md:items-center md:gap-6 md:pb-3 md:pt-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:gap-12 lg:px-10 lg:pb-7 xl:grid-cols-[minmax(0,1fr)_520px] xl:gap-16">
        <motion.section
          aria-labelledby="login-title"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full max-w-[600px] text-center md:mx-0 md:max-w-none md:text-left"
        >
          <p className="inline-flex items-center gap-2 rounded-full border border-white/90 bg-white/70 px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-muted shadow-sm backdrop-blur">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-reward opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-reward" />
            </span>
            A calmer way to begin
          </p>

          <h1
            id="login-title"
            className="mt-3 font-display text-[clamp(2.15rem,8vw,3.4rem)] font-extrabold leading-[1.02] tracking-[-0.04em] text-ink sm:text-[clamp(2.5rem,6vw,4rem)] md:mt-4 md:text-[clamp(2rem,4.1vw,3.2rem)] lg:text-[clamp(2.8rem,4.5vw,4.15rem)] compact:mt-3 compact:text-[clamp(1.9rem,3.8vw,2.7rem)]"
          >
            Set down the weight.
            <br />
            <span className="relative inline-block text-brand">
              Rise through effort.
              <span className="effort-underline absolute -bottom-1 left-0 right-0 h-1 rounded-full bg-gradient-to-r from-amber-300 via-reward to-amber-300 opacity-80 compact:hidden" />
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-[30rem] text-[14.5px] leading-relaxed text-ink-muted sm:text-[15px] md:mx-0 md:mt-4 md:max-w-[25rem] md:text-[13.5px] md:leading-relaxed lg:max-w-[31rem] lg:text-[15.5px] compact:mt-3 compact:text-[13px]">
            No passwords, no pressure. Tell us your name and what’s weighing on you — then float into zero gravity for a
            moment before you take the leap.
          </p>

          <ol className="mt-6 hidden max-w-[31rem] flex-col gap-2.5 lg:flex compact:mt-4 compact:gap-2">
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <motion.li
                  key={step.step}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, delay: 0.12 + index * 0.07, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/55 px-3 py-2 shadow-[0_10px_30px_-24px_rgba(15,23,42,0.45)] backdrop-blur-sm compact:py-1.5"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${step.tone}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-baseline gap-2 font-display text-[13.5px] font-bold leading-tight text-ink">
                      <span className="text-[10px] font-extrabold tracking-[0.08em] text-ink-muted/55">{step.step}</span>
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-snug text-ink-muted">{step.body}</p>
                  </div>
                </motion.li>
              );
            })}
          </ol>
        </motion.section>

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full min-w-0 max-w-[560px] md:flex md:max-h-full md:justify-center md:overflow-y-auto md:py-1 md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden lg:max-w-none"
        >
          <div className="w-full max-w-[540px]">
            <CheckInForm initialProfile={initialProfile} onSubmit={onSubmit} />
          </div>
        </motion.div>
      </main>

      <HowItWorksModal open={isHowItWorksOpen} onClose={closeHowItWorks} />
    </div>
  );
}
