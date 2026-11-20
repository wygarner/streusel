import { useCallback, useState } from 'react';
import { readStored, STORAGE_KEYS, writeStored } from '../../lib/storage';

export const PANEL_MIN = 20;
export const PANEL_MAX = 50;
export const PANEL_DEFAULT = 33;

/** A stored width, clamped to 20–50%; anything unreadable is the default (C9). */
export function readPanelSize(raw: string | null): number {
  const n = raw === null ? Number.NaN : Number(raw);
  if (!Number.isFinite(n)) return PANEL_DEFAULT;
  return Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(n)));
}

/**
 * Create's side panel width (percent) and visibility, remembered in this browser. Two UI preferences
 * listed in configuration-and-secrets.md § Browser storage; nothing else about the panel is stored.
 */
export function usePanelPrefs() {
  const [size, setSizeState] = useState(() =>
    readPanelSize(readStored(STORAGE_KEYS.createPanelSize)),
  );
  const [open, setOpenState] = useState(() => readStored(STORAGE_KEYS.createPanelOpen) !== '0');

  const setSize = useCallback((next: number) => {
    const clamped = readPanelSize(String(next));
    setSizeState(clamped);
    writeStored(STORAGE_KEYS.createPanelSize, String(clamped));
  }, []);

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    writeStored(STORAGE_KEYS.createPanelOpen, next ? '1' : '0');
  }, []);

  return { size, setSize, open, setOpen };
}
