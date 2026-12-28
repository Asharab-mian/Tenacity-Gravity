import type { TriggerPreset } from '../types';

/** Longest display name accepted by the lightweight login. */
export const NAME_MAX_LENGTH = 24;

/** Longest custom "Something else" trigger (kept from the original check-in). */
export const CUSTOM_TRIGGER_MAX_LENGTH = 60;

/** A visitor can pick up to two things weighing on them. */
export const MAX_SELECTED_TRIGGERS = 2;

/** The preset id that swaps its label for a short free-text answer. */
export const CUSTOM_TRIGGER_ID = 'something-else';

/**
 * Merged "interests" check-in: the original five struggle presets are joined
 * by everyday confidence and anger triggers, plus the custom option.
 */
export const TRIGGER_PRESETS: readonly TriggerPreset[] = [
  { id: 'tough-exams', label: 'Tough exams', icon: 'exam' },
  { id: 'hard-topics', label: 'Hard topics', icon: 'topic' },
  { id: 'feeling-stuck', label: 'Feeling stuck', icon: 'stuck' },
  { id: 'self-doubt', label: 'Self-doubt', icon: 'doubt' },
  { id: 'fear-of-failing', label: 'Fear of failing', icon: 'fear' },
  { id: 'comparing-myself', label: 'Comparing myself', icon: 'compare' },
  { id: 'time-pressure', label: 'Time pressure', icon: 'time' },
  { id: 'harsh-criticism', label: 'Harsh criticism', icon: 'criticism' },
  { id: 'losing-focus', label: 'Losing focus', icon: 'focus' },
  { id: 'being-overlooked', label: 'Being overlooked', icon: 'overlooked' },
  { id: 'just-exploring', label: 'Just exploring', icon: 'explore' },
  { id: CUSTOM_TRIGGER_ID, label: 'Something else', icon: 'custom' },
] as const;

/** Friendly, lowercase-first wording for a trigger inside a sentence. */
export function softenTrigger(label: string): string {
  if (/^[A-Z][a-z]/.test(label)) return label[0].toLowerCase() + label.slice(1);
  return label;
}

/** "tough exams and self-doubt" (or a neutral fallback when none were picked). */
export function describeTriggers(triggers: readonly string[]): string {
  const softened = triggers.map(softenTrigger);
  if (softened.length === 0) return 'a lot at once';
  if (softened.length === 1) return softened[0];
  return `${softened.slice(0, -1).join(', ')} and ${softened[softened.length - 1]}`;
}
