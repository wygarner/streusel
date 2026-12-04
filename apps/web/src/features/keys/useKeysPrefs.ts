import { GRIDS, ROOTS, SCALE_IDS } from '@streusel/pattern-gen';
import { useCallback, useState } from 'react';
import { z } from 'zod';
import { readStored, STORAGE_KEYS, writeStored } from '../../lib/storage';
import { KeysSound } from '../../protocol/player';
import { DEFAULT_OCTAVE, MAX_OCTAVE, MIN_OCTAVE } from './keyboard-model';

export const KEYS_HEIGHT_MIN = 200;
export const KEYS_HEIGHT_MAX = 520;
export const KEYS_HEIGHT_DEFAULT = 280;
/** At phone width the drawer is a bottom sheet over most of the editor; its height isn't stored. */
export function phoneKeysHeight(viewportHeight: number): number {
  return Math.max(KEYS_HEIGHT_MIN, Math.round(viewportHeight * 0.6));
}

/** The Keys settings remembered in this browser. UI preferences only (configuration-and-secrets.md). */
export const KeysSettings = z.object({
  sound: KeysSound,
  root: z.enum(ROOTS),
  scale: z.enum(SCALE_IDS),
  chordMode: z.boolean(),
  chordSize: z.enum(['triad', 'seventh']),
  octave: z.number().int().min(MIN_OCTAVE).max(MAX_OCTAVE),
  /** Capture (#119): the grid new clips start with, and whether the metronome clicks. */
  grid: z.enum(GRIDS),
  metronome: z.boolean(),
  /** One key at a time (#125): a new press cuts off whatever Keys is sounding. */
  oneKey: z.boolean(),
});
export type KeysSettings = z.infer<typeof KeysSettings>;

export const DEFAULT_KEYS_SETTINGS: KeysSettings = {
  sound: { group: 'piano', name: 'piano' },
  root: 'C',
  scale: 'major',
  chordMode: false,
  chordSize: 'triad',
  octave: DEFAULT_OCTAVE,
  grid: '1/16',
  // Off by default now that there is no count-in (#119); a stored `true` is kept.
  metronome: false,
  oneKey: false,
};

/** Stored settings, field by field: anything missing or invalid is the default. */
export function readKeysSettings(raw: string | null): KeysSettings {
  let parsed: unknown;
  try {
    parsed = raw === null ? {} : JSON.parse(raw);
  } catch {
    parsed = {};
  }
  const stored = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<
    string,
    unknown
  >;
  const result = { ...DEFAULT_KEYS_SETTINGS };
  for (const key of Object.keys(DEFAULT_KEYS_SETTINGS) as (keyof KeysSettings)[]) {
    const field = KeysSettings.shape[key].safeParse(stored[key]);
    if (field.success) (result as Record<string, unknown>)[key] = field.data;
  }
  return result;
}

export function readKeysHeight(raw: string | null): number {
  const n = raw === null ? Number.NaN : Number(raw);
  if (!Number.isFinite(n)) return KEYS_HEIGHT_DEFAULT;
  return Math.min(KEYS_HEIGHT_MAX, Math.max(KEYS_HEIGHT_MIN, Math.round(n)));
}

/** Whether the Keys drawer is open, its height, and its settings, remembered in this browser (#100). */
export function useKeysPrefs() {
  const [open, setOpenState] = useState(() => readStored(STORAGE_KEYS.keysOpen) === '1');
  const [height, setHeightState] = useState(() =>
    readKeysHeight(readStored(STORAGE_KEYS.keysHeight)),
  );
  const [settings, setSettingsState] = useState(() =>
    readKeysSettings(readStored(STORAGE_KEYS.keysSettings)),
  );

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    writeStored(STORAGE_KEYS.keysOpen, next ? '1' : '0');
  }, []);
  const setHeight = useCallback((next: number) => {
    const clamped = readKeysHeight(String(next));
    setHeightState(clamped);
    writeStored(STORAGE_KEYS.keysHeight, String(clamped));
  }, []);
  const update = useCallback((patch: Partial<KeysSettings>) => {
    setSettingsState((current) => {
      const next = KeysSettings.parse({ ...current, ...patch });
      writeStored(STORAGE_KEYS.keysSettings, JSON.stringify(next));
      return next;
    });
  }, []);

  return { open, setOpen, height, setHeight, settings, update };
}
