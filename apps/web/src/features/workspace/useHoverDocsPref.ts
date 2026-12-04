import { useCallback, useState } from 'react';
import { readStored, STORAGE_KEYS, writeStored } from '../../lib/storage';

/** On unless exactly '0' was stored: missing or invalid values fall back to on (#178). */
export function readHoverDocs(raw: string | null): boolean {
  return raw !== '0';
}

/**
 * Create's editor hover docs toggle (#178), remembered in this browser. One UI preference listed in
 * configuration-and-secrets.md § Browser storage; nothing about hovers themselves is stored.
 */
export function useHoverDocsPref() {
  const [on, setOnState] = useState(() => readHoverDocs(readStored(STORAGE_KEYS.hoverDocs)));
  const setOn = useCallback((next: boolean) => {
    setOnState(next);
    writeStored(STORAGE_KEYS.hoverDocs, next ? '1' : '0');
  }, []);
  return { on, setOn };
}
