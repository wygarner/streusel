import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useCallback, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../lib/storage';
import type { CatalogGroup } from '../../protocol/player';
import type { KeysSound as PlayerKeysSound, usePlayer } from '../player/usePlayer';
import { keyRange, octavesFor, KEY_CODES } from './keyboard-model';
import { chordModeUnavailable, KeysDrawer } from './KeysDrawer';
import { notesFor } from './useKeys';
import {
  DEFAULT_KEYS_SETTINGS,
  KEYS_HEIGHT_DEFAULT,
  KEYS_HEIGHT_MAX,
  KEYS_HEIGHT_MIN,
  readKeysHeight,
  readKeysSettings,
  type KeysSettings,
} from './useKeysPrefs';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

const CATALOG: CatalogGroup[] = [
  { id: 'synths', status: 'ok', entries: [{ name: 'triangle' }, { name: 'sawtooth' }] },
  { id: 'drum-machines', status: 'ok', entries: [{ name: 'RolandTR808', drums: ['bd'] }] },
  { id: 'piano', status: 'ok', entries: [{ name: 'piano' }] },
  { id: 'gm', status: 'ok', entries: [{ name: 'gm_epiano1' }] },
  { id: 'dirt-samples', status: 'ok', entries: [{ name: 'casio' }] },
];

describe('preferences', () => {
  it('reads settings field by field, defaulting anything missing or invalid', () => {
    expect(readKeysSettings(null)).toEqual(DEFAULT_KEYS_SETTINGS);
    expect(readKeysSettings('not json')).toEqual(DEFAULT_KEYS_SETTINGS);
    expect(
      readKeysSettings(
        JSON.stringify({
          root: 'D',
          scale: 'minor',
          octave: 99,
          sound: { group: 'bd', name: 'x' },
        }),
      ),
    ).toEqual({ ...DEFAULT_KEYS_SETTINGS, root: 'D', scale: 'minor' });
  });
  it('clamps the drawer height', () => {
    expect(readKeysHeight(null)).toBe(KEYS_HEIGHT_DEFAULT);
    expect(readKeysHeight('10')).toBe(KEYS_HEIGHT_MIN);
    expect(readKeysHeight('9000')).toBe(KEYS_HEIGHT_MAX);
    expect(readKeysHeight('abc')).toBe(KEYS_HEIGHT_DEFAULT);
  });
});

describe('keyboard model', () => {
  it('lays out octaves from C, with black keys after their white key', () => {
    const keys = keyRange(3, 2);
    expect(keys).toHaveLength(24);
    expect(keys[0]).toEqual({ midi: 48, black: false, whiteIndex: 0 });
    expect(keys[1]).toEqual({ midi: 49, black: true, whiteIndex: 0 });
    expect(keys.filter((k) => !k.black)).toHaveLength(14);
  });
  it('fits one to four octaves', () => {
    expect(octavesFor(100)).toBe(1);
    expect(octavesFor(500)).toBe(2);
    expect(octavesFor(5000)).toBe(4);
  });
  it('maps the home row to white keys and the row above to black keys', () => {
    expect(KEY_CODES.KeyA).toBe(0);
    expect(KEY_CODES.KeyW).toBe(1);
    expect(KEY_CODES.Semicolon).toBe(16);
  });
});

describe('notesFor', () => {
  const s = (patch: Partial<KeysSettings>) => ({ ...DEFAULT_KEYS_SETTINGS, ...patch });
  it('plays the key, or its diatonic chord in chord mode', () => {
    expect(notesFor(62, s({}))).toEqual([62]);
    expect(notesFor(62, s({ chordMode: true }))).toEqual([62, 65, 69]);
    expect(notesFor(62, s({ chordMode: true, chordSize: 'seventh' }))).toEqual([62, 65, 69, 72]);
    expect(notesFor(61, s({ chordMode: true }))).toBeNull();
  });
  it('ignores chord mode where it isn’t available', () => {
    expect(notesFor(61, s({ chordMode: true, scale: 'chromatic' }))).toEqual([61]);
    expect(chordModeUnavailable('chromatic')).toBe('Chord mode needs a scale.');
    expect(chordModeUnavailable('blues')).toBe('Chord mode needs a seven-note scale.');
    expect(chordModeUnavailable('dorian')).toBeNull();
  });
});

/** A stand-in for the preview-only player: records Keys traffic, loads a sound when told. */
function setup(opts: { settings?: Partial<KeysSettings>; failLoad?: string } = {}) {
  const sent: unknown[][] = [];
  let resolveLoad: (state: 'ready' | 'error') => void = () => undefined;
  function Harness() {
    const [settings, setSettings] = useState<KeysSettings>({
      ...DEFAULT_KEYS_SETTINGS,
      ...opts.settings,
    });
    const [keysSound, setKeysSound] = useState<PlayerKeysSound | null>(null);
    const update = useCallback(
      (patch: Partial<KeysSettings>) => setSettings((s) => ({ ...s, ...patch })),
      [],
    );
    resolveLoad = (state) => setKeysSound((k) => (k ? { ...k, state } : k));
    const player = {
      catalog: CATALOG,
      status: { kind: 'ready' },
      keysSound,
      loadKeysSound: (group: string, name: string) => {
        sent.push(['load', group, name]);
        setKeysSound({
          id: `k${sent.length}`,
          group: group as PlayerKeysSound['group'],
          name,
          state: name === opts.failLoad ? 'error' : 'ready',
        });
      },
      keyOn: (...args: unknown[]) => sent.push(['on', ...args]),
      keyOff: (...args: unknown[]) => sent.push(['off', ...args]),
    } as unknown as ReturnType<typeof usePlayer>;
    return (
      <>
        <input aria-label="Elsewhere" />
        <KeysDrawer player={player} settings={settings} update={update} active />
      </>
    );
  }
  render(<Harness />);
  return { sent, resolveLoad: (s: 'ready' | 'error') => act(() => resolveLoad(s)) };
}

const keyboard = () => screen.getByRole('group', { name: /^Keyboard/ });
const key = (label: RegExp) => within(keyboard()).getByRole('button', { name: label });

describe('KeysDrawer', () => {
  it('loads the chosen sound, then plays and releases a key with the pointer', () => {
    const { sent } = setup();
    expect(sent).toEqual([['load', 'piano', 'piano']]);
    fireEvent.pointerDown(key(/^D3, in scale/), { pointerId: 1 });
    expect(sent.at(-1)).toEqual(['on', 0, 'piano', 'piano', 50]);
    expect(key(/^D3/)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerUp(keyboard(), { pointerId: 1 });
    expect(sent.at(-1)).toEqual(['off', 0]);
  });

  it('plays computer keys only while the keyboard has focus, without key repeat', async () => {
    const { sent } = setup();
    const user = userEvent.setup();
    await user.click(screen.getByLabelText('Elsewhere'));
    await user.keyboard('asd');
    expect(sent.filter((m) => m[0] === 'on')).toEqual([]);
    act(() => keyboard().focus());
    fireEvent.keyDown(keyboard(), { code: 'KeyA', key: 'a' });
    fireEvent.keyDown(keyboard(), { code: 'KeyA', key: 'a', repeat: true });
    fireEvent.keyDown(keyboard(), { code: 'KeyW', key: 'w' });
    expect(sent.filter((m) => m[0] === 'on')).toEqual([
      ['on', 0, 'piano', 'piano', 48],
      ['on', 1, 'piano', 'piano', 49],
    ]);
    fireEvent.keyUp(keyboard(), { code: 'KeyA', key: 'a' });
    expect(sent.at(-1)).toEqual(['off', 0]);
    // Leaving the keyboard releases whatever is still held.
    fireEvent.blur(keyboard());
    expect(sent.at(-1)).toEqual(['off', 1]);
  });

  it('Z and X change the octave, and the range is shown', () => {
    setup();
    fireEvent.keyDown(keyboard(), { code: 'KeyX', key: 'x' });
    expect(screen.getByText('C4–B5')).toBeInTheDocument();
    fireEvent.keyDown(keyboard(), { code: 'KeyZ', key: 'z' });
    fireEvent.keyDown(keyboard(), { code: 'KeyZ', key: 'z' });
    expect(screen.getByText('C2–B3')).toBeInTheDocument();
  });

  it('marks the scale without relying on colour, and writes it out', () => {
    setup({ settings: { root: 'D', scale: 'minor' } });
    expect(screen.getByText('D natural minor: D E F G A Bb C')).toBeInTheDocument();
    expect(key(/^D3, root/).querySelector('[data-mark="root"]')).not.toBeNull();
    expect(key(/^F3, in scale/).querySelector('[data-mark="scale"]')).not.toBeNull();
    expect(key(/^Gb3$/).querySelector('[data-mark]')).toBeNull();
  });

  it('plays the diatonic chord in chord mode and disables out-of-scale keys', () => {
    const { sent } = setup({ settings: { chordMode: true } });
    expect(key(/^D3, in scale, chord Dm, ii/)).toBeInTheDocument();
    const outside = key(/^C#3.*not in the scale/);
    expect(outside).toHaveAttribute('aria-disabled', 'true');
    fireEvent.pointerDown(outside, { pointerId: 2 });
    expect(sent.filter((m) => m[0] === 'on')).toEqual([]);
    fireEvent.pointerDown(key(/^D3/), { pointerId: 3 });
    expect(sent.filter((m) => m[0] === 'on').map((m) => m[4])).toEqual([50, 53, 57]);
  });

  it('turns chord mode off, with a reason, for scales without chords', () => {
    setup({ settings: { scale: 'chromatic', chordMode: true } });
    const box = screen.getByRole('checkbox', { name: 'Chord mode' });
    expect(box).toBeDisabled();
    expect(box).not.toBeChecked();
    expect(screen.getByText('Chord mode needs a scale.')).toBeInTheDocument();
  });

  it('lists only pitched sounds, searchable, and switches once the new sound loads', async () => {
    const { sent } = setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Sound:/ }));
    // A modal (#107): not inside the drawer, so the drawer's scroll area can't clip it.
    const list = screen.getByRole('dialog', { name: 'Choose a sound' });
    expect(screen.getByRole('region', { name: 'Keys' })).not.toContainElement(list);
    expect(within(list).queryByText('RolandTR808')).toBeNull();
    expect(within(list).queryByText('casio')).toBeNull();
    await user.type(screen.getByRole('searchbox', { name: 'Search pitched sounds' }), 'EPIANO');
    await user.click(within(list).getByRole('button', { name: 'gm_epiano1' }));
    expect(sent.at(-1)).toEqual(['load', 'gm', 'gm_epiano1']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.pointerDown(key(/^C3/), { pointerId: 4 });
    expect(sent.at(-1)).toEqual(['on', 0, 'gm', 'gm_epiano1', 48]);
  });

  it('closes the sound dialog with Escape and returns focus to the Sound button', async () => {
    setup();
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name: /Sound:/ });
    await user.click(button);
    await waitFor(() =>
      expect(screen.getByRole('searchbox', { name: 'Search pitched sounds' })).toHaveFocus(),
    );
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Radix restores focus asynchronously.
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('keeps the previous sound when a new one fails to load, and says so', async () => {
    const { sent } = setup({ failLoad: 'sawtooth' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Sound:/ }));
    await user.click(screen.getByRole('button', { name: 'sawtooth' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Couldn’t load sawtooth. Still using piano.',
    );
    fireEvent.pointerDown(key(/^C3/), { pointerId: 5 });
    expect(sent.filter((m) => m[0] === 'on').at(-1)).toEqual(['on', 0, 'piano', 'piano', 48]);
  });
});

describe('stored state', () => {
  it('uses only the three Keys keys', () => {
    expect(STORAGE_KEYS.keysOpen).toBe('streusel.keysOpen');
    expect(STORAGE_KEYS.keysHeight).toBe('streusel.keysHeight');
    expect(STORAGE_KEYS.keysSettings).toBe('streusel.keysSettings');
  });
});
