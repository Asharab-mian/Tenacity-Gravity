/**
 * Safe, typed localStorage helpers.
 * Every access is guarded so the app still works in private mode or when
 * storage is unavailable. Keys are namespaced and shared with later phases
 * (audio mute, personal bests, unlocked quotes).
 */

const NAMESPACE = 'tenacity-gravity';

export const STORAGE_KEYS = {
  muted: `${NAMESPACE}:muted`,
  profile: `${NAMESPACE}:profile`,
  bestRun: `${NAMESPACE}:best-run`,
  unlockedQuotes: `${NAMESPACE}:unlocked-quotes`,
} as const;

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStorage<T>(key: string, fallback: T): T {
  const storage = getStorage();
  if (!storage) return fallback;

  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): void {
  const storage = getStorage();
  if (!storage) return;

  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or storage blocked — preferences simply won't persist.
  }
}
