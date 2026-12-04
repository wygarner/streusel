import { diatonicChord, supportsChords } from '@streusel/pattern-gen';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeysSound as KeysSoundSchema,
  MAX_KEYS_VOICES,
  type CatalogGroup,
  type KeysSound,
} from '../../protocol/player';
import type { usePlayer } from '../player/usePlayer';
import type { KeysSettings } from './useKeysPrefs';

type Player = ReturnType<typeof usePlayer>;
/** A note starting or ending, stamped with the key event's time (epoch ms), for recording. */
export interface NoteEvent {
  midi: number;
  on: boolean;
  at: number;
}
export type NoteListener = (event: NoteEvent) => void;

/** Epoch ms of a DOM event: the same clock the player's metronome uses. */
export function eventEpoch(timeStamp: number): number {
  return performance.timeOrigin + timeStamp;
}

export type { KeysSound } from '../../protocol/player';

/** Sounds tried, in order, when the remembered one isn't in this player's catalog. */
const FALLBACKS: KeysSound[] = [
  { group: 'piano', name: 'piano' },
  { group: 'synths', name: 'triangle' },
];

export function inCatalog(catalog: readonly CatalogGroup[] | null, sound: KeysSound): boolean {
  const group = catalog?.find((g) => g.id === sound.group);
  return group?.status === 'ok' && group.entries.some((e) => e.name === sound.name);
}

/** The notes one key press sounds: the key, or (chord mode, in-scale key) its diatonic chord. */
export function notesFor(midi: number, settings: KeysSettings): number[] | null {
  if (!settings.chordMode || !supportsChords(settings.scale)) return [midi];
  return diatonicChord(midi, settings.root, settings.scale, settings.chordSize)?.notes ?? null;
}

/**
 * Plays the Keys drawer through the preview-only sound player (#100). Each press (a pointer or a
 * computer key) holds one or more voices until its release. The sound in use (`active`) changes only
 * once a newly chosen sound has loaded; until then, and if it fails, the previous one keeps playing.
 */
export function useKeys(player: Player, settings: KeysSettings, enabled: boolean) {
  const { catalog, status, keysSound, loadKeysSound, keyOn, keyOff } = player;
  const [active, setActive] = useState<KeysSound | null>(null);
  const [failed, setFailed] = useState<KeysSound | null>(null);
  const [pressed, setPressed] = useState<ReadonlySet<number>>(new Set());
  const presses = useRef(new Map<string, { voices: number[]; notes: number[] }>());
  const requested = useRef<string | null>(null);
  // The recorder's listener (PR 4): told about every note that starts or ends.
  const listener = useRef<NoteListener | null>(null);
  const listen = useCallback((fn: NoteListener | null) => {
    listener.current = fn;
  }, []);

  const ready = status.kind !== 'loading' && catalog !== null;

  // Load the chosen sound (or a fallback the catalog has) once the drawer is open and the player ready.
  const wanted: KeysSound | null = !ready
    ? null
    : inCatalog(catalog, settings.sound)
      ? settings.sound
      : (FALLBACKS.find((s) => inCatalog(catalog, s)) ?? null);
  const wantedKey = wanted ? `${wanted.group}/${wanted.name}` : null;
  useEffect(() => {
    if (!enabled || !wanted || wantedKey === requested.current) return;
    requested.current = wantedKey;
    // Reloading the sound in use after a failure keeps the failure message up.
    if (!active || active.group !== wanted.group || active.name !== wanted.name) setFailed(null);
    loadKeysSound(wanted);
  }, [enabled, wanted, wantedKey, active, loadKeysSound]);

  useEffect(() => {
    if (!keysSound) return;
    const sound = KeysSoundSchema.parse(keysSound);
    if (keysSound.state === 'ready') setActive(sound);
    if (keysSound.state === 'error') {
      setFailed(sound);
      // Let the same sound be chosen again later.
      requested.current = null;
    }
  }, [keysSound]);

  const lit = useCallback(() => {
    const notes = new Set<number>();
    for (const press of presses.current.values()) for (const n of press.notes) notes.add(n);
    setPressed(notes);
  }, []);

  const freeVoice = useCallback((taken: Set<number>): number | null => {
    const used = new Set<number>(taken);
    for (const press of presses.current.values()) for (const v of press.voices) used.add(v);
    for (let v = 0; v < MAX_KEYS_VOICES; v++) if (!used.has(v)) return v;
    return null;
  }, []);

  /** Ends a press: its voices stop and recording hears its notes end at `at`. False if not held. */
  const end = useCallback(
    (id: string, at: number): boolean => {
      const held = presses.current.get(id);
      if (!held) return false;
      presses.current.delete(id);
      for (const voice of held.voices) keyOff(voice);
      for (const note of held.notes) listener.current?.({ midi: note, on: false, at });
      return true;
    },
    [keyOff],
  );

  /**
   * Starts a press. `at` is the key event's time (epoch ms); recording uses it, never audio time.
   * Returns false when the key can't play (chord mode, outside the scale).
   */
  const press = useCallback(
    (id: string, midi: number, at: number = eventEpoch(performance.now())): boolean => {
      if (!active || presses.current.has(id)) return false;
      const notes = notesFor(midi, settings);
      if (!notes) return false;
      // One key at a time (#125): a key that can play cuts off every other press first, as if it
      // were released at this press. Its later release finds nothing and does nothing.
      if (settings.oneKey) for (const other of [...presses.current.keys()]) end(other, at);
      const voices: number[] = [];
      const taken = new Set<number>();
      for (const note of notes) {
        const voice = freeVoice(taken);
        if (voice === null) break;
        taken.add(voice);
        voices.push(voice);
        keyOn(voice, active, note);
      }
      presses.current.set(id, { voices, notes });
      for (const note of notes) listener.current?.({ midi: note, on: true, at });
      lit();
      return true;
    },
    [active, settings, end, freeVoice, keyOn, lit],
  );

  const release = useCallback(
    (id: string, at: number = eventEpoch(performance.now())) => {
      if (end(id, at)) lit();
    },
    [end, lit],
  );

  const releaseAll = useCallback(() => {
    for (const id of [...presses.current.keys()]) release(id);
  }, [release]);
  const heldNotes = useCallback(() => [...presses.current.values()].flatMap((p) => p.notes), []);

  const isPressed = useCallback((id: string) => presses.current.has(id), []);

  // Leaving Create releases everything held; so does closing the drawer (which unmounts it).
  useEffect(() => {
    if (!enabled) releaseAll();
  }, [enabled, releaseAll]);
  useEffect(() => releaseAll, [releaseAll]);

  const loading = keysSound?.state === 'loading';
  return {
    ready,
    active,
    failed,
    loading,
    pressed,
    press,
    release,
    releaseAll,
    isPressed,
    listen,
    heldNotes,
  };
}
