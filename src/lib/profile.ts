import { CUSTOM_TRIGGER_MAX_LENGTH, MAX_SELECTED_TRIGGERS, NAME_MAX_LENGTH } from '../data/triggers';
import type { UserProfile } from '../types';
import { readStorage, STORAGE_KEYS, writeStorage } from './storage';

function collapseWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * Turns unknown storage input into a safe profile: a non-empty name (max 24
 * characters) and up to two unique trigger labels.
 */
export function sanitizeProfile(value: unknown): UserProfile | null {
  if (!value || typeof value !== 'object') return null;

  const candidate = value as { name?: unknown; triggers?: unknown };
  if (typeof candidate.name !== 'string') return null;

  const name = collapseWhitespace(candidate.name).slice(0, NAME_MAX_LENGTH);
  if (!name) return null;

  const triggers: string[] = [];
  if (Array.isArray(candidate.triggers)) {
    for (const item of candidate.triggers) {
      if (typeof item !== 'string') continue;
      const label = collapseWhitespace(item).slice(0, CUSTOM_TRIGGER_MAX_LENGTH);
      if (!label || triggers.includes(label)) continue;
      triggers.push(label);
      if (triggers.length === MAX_SELECTED_TRIGGERS) break;
    }
  }

  return { name, triggers };
}

export function loadProfile(): UserProfile | null {
  return sanitizeProfile(readStorage<unknown>(STORAGE_KEYS.profile, null));
}

export function saveProfile(profile: UserProfile): void {
  const sanitized = sanitizeProfile(profile);
  if (sanitized) writeStorage(STORAGE_KEYS.profile, sanitized);
}
