/** Shared view identifiers for the top-level onboarding flow. */
export type AppView = 'login' | 'welcome' | 'game';

/** One selectable answer to "what makes you angry or shakes your confidence?". */
export type TriggerIconName =
  | 'exam'
  | 'topic'
  | 'stuck'
  | 'doubt'
  | 'fear'
  | 'compare'
  | 'time'
  | 'criticism'
  | 'focus'
  | 'overlooked'
  | 'explore'
  | 'custom';

export interface TriggerPreset {
  readonly id: string;
  readonly label: string;
  readonly icon: TriggerIconName;
}

/** The lightweight "login" profile — a name plus up to two chosen triggers. */
export interface UserProfile {
  readonly name: string;
  readonly triggers: readonly string[];
}
