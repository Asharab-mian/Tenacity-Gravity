import { AnimatePresence, motion } from 'framer-motion';
import { LogoMark } from './LogoMark';
import { ProfileChip } from './ProfileChip';
import { ArrowLeftIcon, InfoIcon, SoundOffIcon, SoundOnIcon } from './icons';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-cloud';

interface HeaderProps {
  muted: boolean;
  onToggleMute: () => void;
  /** Renders the "How It Works" modal trigger when provided. */
  onOpenHowItWorks?: () => void;
  /** Renders a back action when provided. */
  onBack?: () => void;
  backLabel?: string;
  /** Shows the player's name in the top-right corner once signed in. */
  playerName?: string;
  /** Makes the name chip an edit-check-in button when provided. */
  onEditProfile?: () => void;
  /** `scene` renders white glass controls for use over photography/illustration. */
  tone?: 'light' | 'scene';
}

/**
 * Shared top bar: brand mark on the left, then the signed-in name (when
 * available), contextual actions and the persistent mute toggle on the right.
 */
export function Header({
  muted,
  onToggleMute,
  onOpenHowItWorks,
  onBack,
  backLabel = 'Back',
  playerName,
  onEditProfile,
  tone = 'light',
}: HeaderProps) {
  const onScene = tone === 'scene';

  const pill = onScene
    ? 'border-white/35 bg-[#0a2238]/35 text-white shadow-[0_10px_28px_-16px_rgba(3,18,32,0.9)] backdrop-blur-md hover:border-white/60 hover:bg-[#0a2238]/50'
    : 'border-line bg-white/80 text-ink-muted shadow-sm backdrop-blur hover:border-brand/30 hover:bg-white hover:text-ink';

  const iconTone = onScene ? 'text-amber-200' : 'text-brand';
  const sceneFocus = onScene
    ? 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#123a5c]'
    : focusRing;

  return (
    <header className="pointer-events-auto relative z-30 mx-auto flex w-full max-w-[1320px] shrink-0 items-center justify-between gap-3 px-4 py-4 sm:px-8 lg:px-10 lg:py-5 compact:py-3">
      <div className="flex min-w-0 items-center gap-2.5" aria-label="Tenacity Gravity">
        <LogoMark className="h-12 w-12 sm:h-14 sm:w-14" />
        <span
          className={`truncate font-display text-[19px] font-extrabold tracking-[-0.02em] sm:text-[21px] ${
            onScene ? 'hidden text-white drop-shadow-[0_2px_10px_rgba(4,22,40,0.45)] sm:inline' : 'text-ink'
          }`}
        >
          Tenacity <span className={onScene ? 'text-amber-200' : 'text-brand'}>Gravity</span>
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {playerName && <ProfileChip name={playerName} onClick={onEditProfile} tone={onScene ? 'scene' : 'light'} />}

        {onOpenHowItWorks && (
          <button
            type="button"
            onClick={onOpenHowItWorks}
            aria-label="How It Works"
            className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition sm:px-3.5 sm:text-[13px] ${pill} ${sceneFocus}`}
          >
            <InfoIcon className={`h-4 w-4 ${iconTone}`} />
            <span className="hidden [@media(min-width:480px)]:inline">How It Works</span>
          </button>
        )}

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition sm:px-3.5 sm:text-[13px] ${pill} ${sceneFocus}`}
          >
            <ArrowLeftIcon className={`h-4 w-4 ${iconTone}`} />
            <span className="hidden sm:inline">{backLabel}</span>
            <span className="sm:hidden">Back</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={muted}
          aria-label={muted ? 'Unmute sound' : 'Mute sound'}
          title={muted ? 'Sound off — click to unmute' : 'Sound on — click to mute'}
          className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition ${pill} ${sceneFocus} ${
            muted ? 'opacity-70' : ''
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={muted ? 'muted' : 'on'}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.12 }}
              className="inline-flex"
            >
              {muted ? <SoundOffIcon className="h-[18px] w-[18px]" /> : <SoundOnIcon className="h-[18px] w-[18px]" />}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
    </header>
  );
}
