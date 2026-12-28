import { PencilIcon } from './icons';

interface ProfileChipProps {
  name: string;
  /** When provided the chip becomes a button (used to edit the check-in). */
  onClick?: () => void;
  tone?: 'light' | 'scene';
  className?: string;
  /** On phones, show only the initial badge so the game HUD row stays compact. */
  compactOnMobile?: boolean;
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent';

/**
 * The player's name in the top-right corner of the welcome stage and the game
 * HUD. A tiny initial badge keeps it recognisable even when space is tight.
 */
export function ProfileChip({
  name,
  onClick,
  tone = 'light',
  className = '',
  compactOnMobile = false,
}: ProfileChipProps) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  const shell =
    tone === 'scene'
      ? 'border-white/40 bg-white/90 text-ink shadow-[0_12px_30px_-14px_rgba(4,20,35,0.65)] backdrop-blur-md hover:bg-white'
      : 'border-line bg-white/85 text-ink shadow-sm backdrop-blur hover:bg-white';
  const padding = compactOnMobile ? 'pl-1.5 pr-1.5 sm:pr-3' : 'pl-1.5 pr-3';

  const content = (
    <>
      <span
        aria-hidden="true"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand via-indigo-500 to-amber-400 font-display text-[11px] font-extrabold text-white shadow-[0_4px_10px_-4px_rgba(79,70,229,0.8)]"
      >
        {initial}
      </span>
      <span
        className={`${compactOnMobile ? 'hidden sm:inline ' : ''}max-w-[8.5rem] truncate text-[12.5px] font-semibold tracking-[-0.01em] sm:max-w-[11rem] sm:text-[13px]`}
      >
        {name}
      </span>
      {onClick && <PencilIcon className="h-3.5 w-3.5 shrink-0 text-ink-muted/70" />}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={`Signed in as ${name} — edit your check-in`}
        aria-label={`Signed in as ${name}. Edit your check-in.`}
        className={`inline-flex h-10 items-center gap-2 rounded-full border text-left transition ${padding} ${shell} ${focusRing} ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      title={`Playing as ${name}`}
      className={`inline-flex h-10 select-none items-center gap-2 rounded-full border ${padding} ${shell} ${className}`}
    >
      {content}
    </span>
  );
}
