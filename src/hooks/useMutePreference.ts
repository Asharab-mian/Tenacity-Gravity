import { useCallback, useEffect, useState } from 'react';
import { readStorage, STORAGE_KEYS, writeStorage } from '../lib/storage';

/**
 * Persistent sound preference for the header mute toggle.
 * Phase 6's audioEngine will read the same `muted` value once sound is wired in.
 */
export function useMutePreference() {
  const [muted, setMuted] = useState<boolean>(() => readStorage<boolean>(STORAGE_KEYS.muted, false));

  useEffect(() => {
    writeStorage(STORAGE_KEYS.muted, muted);
  }, [muted]);

  const toggleMuted = useCallback(() => setMuted((previous) => !previous), []);

  return { muted, toggleMuted } as const;
}
