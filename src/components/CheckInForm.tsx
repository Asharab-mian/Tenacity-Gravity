import { useRef, useState } from 'react';
import type { ComponentType, FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CUSTOM_TRIGGER_ID,
  CUSTOM_TRIGGER_MAX_LENGTH,
  MAX_SELECTED_TRIGGERS,
  NAME_MAX_LENGTH,
  TRIGGER_PRESETS,
} from '../data/triggers';
import type { TriggerIconName, UserProfile } from '../types';
import {
  ArrowRightIcon,
  BookIcon,
  CapIcon,
  CheckIcon,
  ClockIcon,
  CloudIcon,
  CompassIcon,
  EyeIcon,
  FocusIcon,
  LoopIcon,
  MessageIcon,
  PencilIcon,
  ShieldIcon,
  SparkIcon,
  UserIcon,
  UsersIcon,
} from './icons';
import type { IconProps } from './icons';

interface CheckInFormProps {
  initialProfile?: UserProfile | null;
  onSubmit: (profile: UserProfile) => void;
}

interface FormState {
  name: string;
  selectedIds: string[];
  customText: string;
}

const TRIGGER_ICONS: Record<TriggerIconName, ComponentType<IconProps>> = {
  exam: CapIcon,
  topic: BookIcon,
  stuck: LoopIcon,
  doubt: CloudIcon,
  fear: ShieldIcon,
  compare: UsersIcon,
  time: ClockIcon,
  criticism: MessageIcon,
  focus: FocusIcon,
  overlooked: EyeIcon,
  explore: CompassIcon,
  custom: PencilIcon,
};

const PRESET_BY_ID = new Map(TRIGGER_PRESETS.map((preset) => [preset.id, preset]));
const PRESET_BY_LABEL = new Map(TRIGGER_PRESETS.map((preset) => [preset.label.toLowerCase(), preset]));

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-white';

function resolveInitialState(profile?: UserProfile | null): FormState {
  const state: FormState = { name: profile?.name ?? '', selectedIds: [], customText: '' };
  if (!profile) return state;

  for (const rawTrigger of profile.triggers) {
    if (state.selectedIds.length >= MAX_SELECTED_TRIGGERS) break;
    const trigger = rawTrigger.trim();
    if (!trigger) continue;

    const preset = PRESET_BY_LABEL.get(trigger.toLowerCase());
    if (preset?.id === CUSTOM_TRIGGER_ID) {
      state.selectedIds.push(CUSTOM_TRIGGER_ID);
      state.customText = trigger.slice(0, CUSTOM_TRIGGER_MAX_LENGTH);
    } else if (preset) {
      if (!state.selectedIds.includes(preset.id)) state.selectedIds.push(preset.id);
    } else if (!state.selectedIds.includes(CUSTOM_TRIGGER_ID)) {
      // Unknown labels are the visitor's own "Something else" answer.
      state.selectedIds.push(CUSTOM_TRIGGER_ID);
      state.customText = trigger.slice(0, CUSTOM_TRIGGER_MAX_LENGTH);
    }
  }

  return state;
}

/**
 * Opening login / merged interests page: a name, plus up to two things making
 * the visitor angry or shaking their confidence. No password, no account.
 */
export function CheckInForm({ initialProfile, onSubmit }: CheckInFormProps) {
  const [state, setState] = useState<FormState>(() => resolveInitialState(initialProfile));
  const customInputRef = useRef<HTMLInputElement>(null);

  const trimmedName = state.name.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX_LENGTH);
  const trimmedCustom = state.customText.trim();
  const customSelected = state.selectedIds.includes(CUSTOM_TRIGGER_ID);
  const customMissing = customSelected && trimmedCustom.length === 0;
  const atLimit = state.selectedIds.length >= MAX_SELECTED_TRIGGERS;
  const canSubmit = trimmedName.length > 0 && !customMissing;

  const triggers = state.selectedIds
    .map((id) => {
      const preset = PRESET_BY_ID.get(id);
      if (!preset) return '';
      return id === CUSTOM_TRIGGER_ID ? trimmedCustom : preset.label;
    })
    .filter((label): label is string => label.length > 0);

  const toggleTrigger = (id: string) => {
    setState((previous) => {
      const isSelected = previous.selectedIds.includes(id);
      if (isSelected) {
        return { ...previous, selectedIds: previous.selectedIds.filter((candidate) => candidate !== id) };
      }
      if (previous.selectedIds.length >= MAX_SELECTED_TRIGGERS) return previous;
      return { ...previous, selectedIds: [...previous.selectedIds, id] };
    });

    if (id === CUSTOM_TRIGGER_ID && !customSelected) {
      window.setTimeout(() => customInputRef.current?.focus(), 80);
    }
  };

  const handleCustomChange = (value: string) => {
    setState((previous) => ({ ...previous, customText: value.slice(0, CUSTOM_TRIGGER_MAX_LENGTH) }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit({ name: trimmedName, triggers });
  };

  let helperText = 'Tell us your name and we’ll float you in.';
  let helperTone: 'idle' | 'ready' | 'attention' = 'idle';
  if (canSubmit) {
    helperTone = 'ready';
    helperText =
      triggers.length > 0
        ? `Checked in as ${trimmedName} · ${triggers.length} of ${MAX_SELECTED_TRIGGERS} chosen`
        : `Checked in as ${trimmedName} · triggers are optional`;
  } else if (trimmedName.length > 0 && customMissing) {
    helperTone = 'attention';
    helperText = 'Add a word or two for “Something else” to continue.';
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby="checkin-title"
      className="rounded-[28px] border border-white/90 bg-white/88 p-4 shadow-[0_30px_70px_-34px_rgba(30,64,120,0.45)] backdrop-blur-xl sm:p-6 compact:p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-brand">
            <SparkIcon className="h-3 w-3" />
            Your gentle check-in
          </p>
          <h2
            id="checkin-title"
            className="mt-2.5 font-display text-[22px] font-extrabold leading-tight tracking-[-0.025em] text-ink sm:text-[26px] compact:mt-1.5 compact:text-[21px]"
          >
            First, a little about you.
          </h2>
        </div>
        <span className="mt-0.5 hidden shrink-0 rounded-full border border-line bg-cloud px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-muted sm:inline-flex">
          No password
        </span>
      </div>

      {/* Name */}
      <div className="mt-4 compact:mt-3">
        <label htmlFor="player-name" className="block text-[12.5px] font-semibold text-ink">
          What should we call you?
        </label>
        <div className="mt-1.5 flex h-11 items-center gap-2.5 rounded-xl border border-line bg-white px-3.5 transition-all duration-200 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10 hover:border-brand/30 compact:h-10">
          <UserIcon className="h-4 w-4 shrink-0 text-brand" />
          <input
            id="player-name"
            name="name"
            type="text"
            value={state.name}
            onChange={(event) => setState((previous) => ({ ...previous, name: event.target.value }))}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="given-name"
            autoCapitalize="words"
            spellCheck={false}
            placeholder="Your name"
            aria-describedby="checkin-helper"
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-ink-muted/50"
          />
          <span className="shrink-0 text-[11px] font-medium tabular-nums text-ink-muted/55" aria-hidden="true">
            {state.name.length}/{NAME_MAX_LENGTH}
          </span>
        </div>
      </div>

      {/* Triggers (merged interests check-in) */}
      <fieldset className="mt-4 border-0 p-0 compact:mt-3">
        <legend className="flex w-full items-baseline justify-between gap-3">
          <span id="trigger-group-label" className="text-[12.5px] font-semibold leading-snug text-ink">
            What makes you angry or shakes your confidence?
          </span>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
              atLimit ? 'bg-amber-100 text-amber-800' : 'bg-cloud text-ink-muted'
            }`}
          >
            {state.selectedIds.length}/{MAX_SELECTED_TRIGGERS}
          </span>
        </legend>
        <p id="trigger-helper" className="mt-0.5 text-[11.5px] leading-snug text-ink-muted">
          Choose up to two — or skip if you’d rather not say.
        </p>

        <div
          role="group"
          aria-labelledby="trigger-group-label"
          aria-describedby="trigger-helper"
          className="mt-2.5 grid grid-cols-2 gap-1.5 sm:gap-2 compact:mt-2 compact:gap-1.5"
        >
          {TRIGGER_PRESETS.map((preset) => {
            const Icon = TRIGGER_ICONS[preset.icon];
            const isSelected = state.selectedIds.includes(preset.id);
            const isLocked = atLimit && !isSelected;

            return (
              <motion.button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                disabled={isLocked}
                title={isLocked ? 'Up to two — deselect one to swap' : undefined}
                onClick={() => toggleTrigger(preset.id)}
                whileTap={isLocked ? undefined : { scale: 0.97 }}
                className={`inline-flex h-9 min-w-0 items-center gap-1.5 rounded-xl border px-2.5 text-left text-[12.5px] font-medium transition-[background-color,border-color,color,box-shadow,opacity] duration-200 compact:h-[34px] compact:text-xs ${focusRing} ${
                  isSelected
                    ? 'border-reward bg-gradient-to-b from-amber-50 to-amber-100 text-ink shadow-gold'
                    : isLocked
                      ? 'cursor-not-allowed border-line/70 bg-cloud/60 text-ink-muted/45'
                      : 'border-line bg-white text-ink-muted hover:border-brand/30 hover:bg-mist/50 hover:text-ink'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                    isSelected ? 'text-amber-600' : isLocked ? 'text-ink-muted/30' : 'text-ink-muted/65'
                  }`}
                />
                <span className="min-w-0 flex-1 truncate">{preset.label}</span>
                {isSelected && (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-reward text-white">
                    <CheckIcon className="h-2.5 w-2.5" />
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>

        <AnimatePresence initial={false}>
          {customSelected && (
            <motion.div
              key="custom-trigger"
              initial={{ height: 0, opacity: 0, marginTop: 0 }}
              animate={{ height: 'auto', opacity: 1, marginTop: 10 }}
              exit={{ height: 0, opacity: 0, marginTop: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <label htmlFor="custom-trigger" className="sr-only">
                Name your own trigger (maximum {CUSTOM_TRIGGER_MAX_LENGTH} characters)
              </label>
              <div
                className={`flex h-10 items-center gap-2 rounded-xl border bg-white px-3 transition-all duration-200 ${
                  customMissing
                    ? 'border-amber-400 ring-4 ring-amber-400/15'
                    : 'border-line focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10'
                }`}
              >
                <PencilIcon className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <input
                  ref={customInputRef}
                  id="custom-trigger"
                  name="custom-trigger"
                  type="text"
                  value={state.customText}
                  onChange={(event) => handleCustomChange(event.target.value)}
                  maxLength={CUSTOM_TRIGGER_MAX_LENGTH}
                  autoComplete="off"
                  placeholder="Name it in your own words…"
                  className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-muted/50"
                />
                <span className="shrink-0 text-[11px] font-medium tabular-nums text-ink-muted/55" aria-hidden="true">
                  {state.customText.length}/{CUSTOM_TRIGGER_MAX_LENGTH}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </fieldset>

      {/* Primary CTA */}
      <motion.button
        type="submit"
        disabled={!canSubmit}
        whileTap={canSubmit ? { scale: 0.985 } : undefined}
        className={`group mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 font-display text-[15px] font-bold transition-all duration-200 compact:mt-3 compact:h-11 ${focusRing} ${
          canSubmit
            ? 'bg-brand text-white shadow-[0_14px_28px_-12px_rgba(79,70,229,0.7)] hover:bg-brand-hover hover:shadow-[0_18px_32px_-12px_rgba(79,70,229,0.75)]'
            : 'cursor-not-allowed border border-line bg-cloud text-ink-muted/45'
        }`}
      >
        Take the Leap
        <ArrowRightIcon className={`h-[18px] w-[18px] transition-transform duration-200 ${canSubmit ? 'group-hover:translate-x-0.5' : ''}`} />
      </motion.button>

      <p
        id="checkin-helper"
        aria-live="polite"
        className={`mt-2.5 flex min-h-[18px] items-center gap-1.5 text-[11.5px] leading-snug compact:mt-2 ${
          helperTone === 'attention' ? 'text-amber-700' : 'text-ink-muted'
        }`}
      >
        {helperTone === 'ready' ? (
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700">
            <CheckIcon className="h-3 w-3" />
          </span>
        ) : (
          <SparkIcon className={`h-3.5 w-3.5 shrink-0 ${helperTone === 'attention' ? 'text-amber-600' : 'text-ink-muted/50'}`} />
        )}
        <span>{helperText}</span>
      </p>
    </form>
  );
}
