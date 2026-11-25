import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useCallback, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../lib/storage';
import type { CatalogGroup, KeysSound as KeysSoundTarget } from '../../protocol/player';
import type { KeysSound as PlayerKeysSound, usePlayer } from '../player/usePlayer';
import { keyRange, octavesFor, KEY_CODES } from './keyboard-model';
import { chordModeUnavailable, KeysDrawer } from './KeysDrawer';
import { notesFor, useKeys } from './useKeys';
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
  { id: 'dirt-samples', status: 'ok', entries: [{ name: 'casio' }, { name: 'jvbass' }] },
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
    expect(
      readKeysSettings(
        JSON.stringify({
          ...DEFAULT_KEYS_SETTINGS,
          sound: { group: 'dirt-samples', name: 'jvbass' },
        }),
      ).sound,
    ).toEqual({ group: 'dirt-samples', name: 'jvbass' });
    expect(
      readKeysSettings(
        JSON.stringify({
          ...DEFAULT_KEYS_SETTINGS,
          sound: { group: 'dirt-samples', name: 'casio' },
        }),
      ).sound,
    ).toEqual(DEFAULT_KEYS_SETTINGS.sound);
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
      loadKeysSound: (sound: KeysSoundTarget) => {
        sent.push(['load', sound.group, sound.name]);
        setKeysSound({
          id: `k${sent.length}`,
          ...sound,
          state: sound.name === opts.failLoad ? 'error' : 'ready',
        });
      },
      keyOn: (voice: number, sound: KeysSoundTarget, midi: number) =>
        sent.push(['on', voice, sound.group, sound.name, midi]),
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

  describe('one key at a time (#125)', () => {
    const ons = (sent: unknown[][]) => sent.filter((m) => m[0] === 'on');

    it('is off by default and stored with the other settings', async () => {
      expect(DEFAULT_KEYS_SETTINGS.oneKey).toBe(false);
      const stored = { ...DEFAULT_KEYS_SETTINGS, oneKey: true };
      expect(readKeysSettings(JSON.stringify(stored)).oneKey).toBe(true);
      expect(readKeysSettings(JSON.stringify({ ...stored, oneKey: 'yes' })).oneKey).toBe(false);
      const { sent } = setup();
      const box = screen.getByRole('checkbox', { name: 'One key at a time' });
      expect(box).not.toBeChecked();
      await userEvent.setup().click(box);
      expect(box).toBeChecked();
      // Turning it on with nothing held sends nothing.
      expect(sent).toEqual([['load', 'piano', 'piano']]);
    });

    it('off: held keys sound together', () => {
      const { sent } = setup();
      fireEvent.pointerDown(key(/^C3/), { pointerId: 1 });
      fireEvent.pointerDown(key(/^E3/), { pointerId: 2 });
      expect(sent.filter((m) => m[0] === 'off')).toEqual([]);
      expect(key(/^C3/)).toHaveAttribute('aria-pressed', 'true');
      expect(key(/^E3/)).toHaveAttribute('aria-pressed', 'true');
    });

    it('a second finger cuts off the first; releasing either never brings it back', () => {
      const { sent } = setup({ settings: { oneKey: true } });
      fireEvent.pointerDown(key(/^C3/), { pointerId: 1 });
      fireEvent.pointerDown(key(/^E3/), { pointerId: 2 });
      expect(sent.slice(1)).toEqual([
        ['on', 0, 'piano', 'piano', 48],
        ['off', 0],
        ['on', 0, 'piano', 'piano', 52],
      ]);
      expect(key(/^C3/)).toHaveAttribute('aria-pressed', 'false');
      expect(key(/^E3/)).toHaveAttribute('aria-pressed', 'true');
      const before = sent.length;
      // The cut-off finger lifting does nothing.
      fireEvent.pointerUp(keyboard(), { pointerId: 1 });
      expect(sent.length).toBe(before);
      // The newer finger lifting ends its note and leaves silence.
      fireEvent.pointerUp(keyboard(), { pointerId: 2 });
      expect(sent.slice(before)).toEqual([['off', 0]]);
      expect(ons(sent)).toHaveLength(2);
    });

    it('works across the pointer and computer keys together', () => {
      const { sent } = setup({ settings: { oneKey: true } });
      fireEvent.pointerDown(key(/^G3/), { pointerId: 1 });
      act(() => keyboard().focus());
      fireEvent.keyDown(keyboard(), { code: 'KeyA', key: 'a' });
      expect(sent.slice(1)).toEqual([
        ['on', 0, 'piano', 'piano', 55],
        ['off', 0],
        ['on', 0, 'piano', 'piano', 48],
      ]);
      // A computer key cut off by the pointer: its key-up does nothing.
      fireEvent.pointerDown(key(/^E3/), { pointerId: 3 });
      const before = sent.length;
      fireEvent.keyUp(keyboard(), { code: 'KeyA', key: 'a' });
      expect(sent.length).toBe(before);
      expect(key(/^E3/)).toHaveAttribute('aria-pressed', 'true');
    });

    it('in chord mode cuts off the whole chord; an out-of-scale key cuts nothing', () => {
      const { sent } = setup({ settings: { oneKey: true, chordMode: true } });
      fireEvent.pointerDown(key(/^C3/), { pointerId: 1 });
      fireEvent.pointerDown(key(/^C#3/), { pointerId: 2 });
      expect(sent.filter((m) => m[0] === 'off')).toEqual([]);
      fireEvent.pointerDown(key(/^A3/), { pointerId: 3 });
      expect(sent.slice(4)).toEqual([
        ['off', 0],
        ['off', 1],
        ['off', 2],
        ['on', 0, 'piano', 'piano', 57],
        ['on', 1, 'piano', 'piano', 60],
        ['on', 2, 'piano', 'piano', 64],
      ]);
      expect(key(/^G3/)).toHaveAttribute('aria-pressed', 'false');
    });

    it('turning it on leaves held keys sounding; it applies from the next press', () => {
      // In the drawer, clicking the checkbox blurs the keyboard, which already releases everything
      // (#100); the hook itself must not cut off keys held when the setting changes.
      const sent: unknown[][] = [];
      const player = {
        catalog: CATALOG,
        status: { kind: 'ready' },
        keysSound: { id: 'k1', group: 'piano', name: 'piano', state: 'ready' },
        loadKeysSound: () => undefined,
        keyOn: (voice: number, _s: unknown, midi: number) => sent.push(['on', voice, midi]),
        keyOff: (voice: number) => sent.push(['off', voice]),
      } as unknown as ReturnType<typeof usePlayer>;
      const view = renderHook(({ settings }) => useKeys(player, settings, true), {
        initialProps: { settings: DEFAULT_KEYS_SETTINGS },
      });
      act(() => void view.result.current.press('p1', 48));
      act(() => void view.result.current.press('p2', 52));
      view.rerender({ settings: { ...DEFAULT_KEYS_SETTINGS, oneKey: true } });
      expect(sent.filter((m) => m[0] === 'off')).toEqual([]);
      act(() => void view.result.current.press('p3', 55));
      expect(sent.slice(2)).toEqual([
        ['off', 0],
        ['off', 1],
        ['on', 0, 55],
      ]);
      expect([...view.result.current.pressed]).toEqual([55]);
    });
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
    expect(within(list).getByRole('button', { name: 'Synths' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(within(list).getByRole('button', { name: 'Piano' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await user.type(screen.getByRole('searchbox', { name: 'Search pitched sounds' }), 'JVBASS');
    const dirt = within(list).getByRole('button', { name: 'Dirt samples' });
    expect(dirt).toHaveAttribute('aria-expanded', 'true');
    expect(dirt).toHaveTextContent(/Dirt samples\s*1/);
    expect(within(list).queryByRole('button', { name: /Preview|Copy|Insert/ })).toBeNull();
    await user.click(within(list).getByRole('button', { name: 'jvbass' }));
    expect(sent.at(-1)).toEqual(['load', 'dirt-samples', 'jvbass']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.pointerDown(key(/^C3/), { pointerId: 4 });
    expect(sent.at(-1)).toEqual(['on', 0, 'dirt-samples', 'jvbass', 48]);
  });

  it('keeps normal expansion state separate from search-time collapse', async () => {
    setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Sound:/ }));
    const list = screen.getByRole('dialog', { name: 'Choose a sound' });
    const piano = within(list).getByRole('button', { name: 'Piano' });
    await user.click(piano);
    expect(piano).toHaveAttribute('aria-expanded', 'true');
    const search = within(list).getByRole('searchbox', { name: 'Search pitched sounds' });
    await user.type(search, 'jvbass');
    const dirt = within(list).getByRole('button', { name: 'Dirt samples' });
    expect(dirt).toHaveAttribute('aria-expanded', 'true');
    await user.click(dirt);
    expect(dirt).toHaveAttribute('aria-expanded', 'false');
    await user.clear(search);
    expect(within(list).getByRole('button', { name: 'Piano' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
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
    const { sent } = setup({ failLoad: 'jvbass' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Sound:/ }));
    await user.type(screen.getByRole('searchbox', { name: 'Search pitched sounds' }), 'jvbass');
    await user.click(screen.getByRole('button', { name: 'jvbass' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load jvbass. Still using piano.');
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
