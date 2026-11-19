import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyText, SoundsPage } from '../../pages/SoundsPage';
import type { CatalogGroup } from '../../protocol/player';
import { SOUND_GROUPS } from '../../sounds/sources';
import { fakeApi } from '../../test/fake-api';

const CATALOG: CatalogGroup[] = [
  { id: 'synths', status: 'ok', entries: [{ name: 'sawtooth' }, { name: 'square' }] },
  { id: 'zzfx', status: 'ok', entries: [{ name: 'z_noise' }] },
  {
    id: 'drum-machines',
    status: 'ok',
    entries: [{ name: 'RolandTR808', drums: ['bd', 'sd', 'hh', 'oh'] }, { name: 'bd' }],
  },
  { id: 'piano', status: 'ok', entries: [{ name: 'piano' }] },
  { id: 'vcsl', status: 'unavailable' },
  { id: 'uzu-drumkit', status: 'ok', entries: [{ name: 'tom' }] },
  { id: 'uzu-wavetables', status: 'ok', entries: [{ name: 'wt_digital' }] },
  { id: 'mridangam', status: 'ok', entries: [{ name: 'mridangam_ta' }] },
  { id: 'dirt-samples', status: 'ok', entries: [{ name: 'casio', variants: 3 }] },
  { id: 'gm', status: 'ok', entries: [{ name: 'gm_acoustic_bass' }] },
];

function setup({ active = true } = {}) {
  const user = userEvent.setup();
  const view = render(<SoundsPage active={active} />);
  const frame = screen.getByTitle('Sound preview player') as HTMLIFrameElement;
  const player = frame.contentWindow!;
  const posted = vi.spyOn(player, 'postMessage');
  const fromPlayer = (data: unknown, source: Window | null = player) =>
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source }));
    });
  const load = () => {
    fromPlayer({ v: 1, type: 'catalog', groups: CATALOG });
    fromPlayer({ v: 1, type: 'ready' });
  };
  const sent = () => posted.mock.calls.map(([msg]) => msg);
  return { user, frame, fromPlayer, load, sent, ...view };
}

const disclosure = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
const expand = async (user: ReturnType<typeof userEvent.setup>, group: string) => {
  if (disclosure(group).getAttribute('aria-expanded') === 'false')
    await user.click(disclosure(group));
};
const status = () => screen.getByRole('status');

let requests: ReturnType<typeof fakeApi>['requests'];
beforeEach(() => {
  ({ requests } = fakeApi({}));
});
afterEach(() => vi.restoreAllMocks());

describe('Sounds page', () => {
  it('shows a loading state, then every group in order with counts', () => {
    const { load } = setup();
    expect(screen.getByText('Loading sounds…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Preview/ })).not.toBeInTheDocument();

    load();
    expect(screen.queryByText('Loading sounds…')).not.toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'Synths2',
      'ZZFX1',
      'Drum machines2',
      'Piano1',
      'VCSLUnavailable right now',
      'Uzu drumkit1',
      'Uzu wavetables1',
      'Mridangam1',
      'Dirt samples1',
      'General MIDI1',
      'Credits',
    ]);
  });

  it('starts with only the first group open, and groups collapse and expand', async () => {
    const { user, load } = setup();
    load();
    expect(disclosure('Synths')).toHaveAttribute('aria-expanded', 'true');
    expect(disclosure('Piano')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Preview sawtooth' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Preview piano' })).not.toBeInTheDocument();

    await user.click(disclosure('Piano'));
    expect(disclosure('Piano')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Preview piano' })).toBeVisible();
    await user.click(disclosure('Synths'));
    expect(disclosure('Synths')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Preview sawtooth' })).not.toBeInTheDocument();
  });

  it('lists variations, and a bank with its drums', async () => {
    const { user, load } = setup();
    load();
    await expand(user, 'Dirt samples');
    expect(screen.getByText('casio').textContent).toBe('casio · 3');
    await expand(user, 'Drum machines');
    expect(screen.getByText('bd sd hh oh')).toBeInTheDocument();
  });

  it('marks an unavailable group and keeps the others working', async () => {
    const { user, load } = setup();
    load();
    expect(screen.getByRole('heading', { name: /^VCSL/ })).toHaveTextContent(
      'Unavailable right now',
    );
    await expand(user, 'Piano');
    expect(screen.getByRole('button', { name: 'Preview piano' })).toBeEnabled();
  });

  it('searches every group by part of a name, ignoring case, and can clear', async () => {
    const { user, load } = setup();
    load();
    const search = screen.getByRole('searchbox', { name: 'Search sounds' });

    await user.type(search, '808');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Drum machines1',
      'Credits',
    ]);
    // Matches show without opening the group first.
    expect(screen.getByRole('button', { name: 'Preview RolandTR808' })).toBeVisible();

    await user.clear(search);
    await user.type(search, 'BASS');
    expect(screen.getByRole('button', { name: 'Preview gm_acoustic_bass' })).toBeVisible();
    expect(screen.queryByText('VCSL')).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'no-such-sound');
    expect(screen.getByText('No sounds match.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(11);
    // The open state from before the search is back.
    expect(disclosure('Synths')).toHaveAttribute('aria-expanded', 'true');
    expect(disclosure('Piano')).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps Preview disabled until the player is ready', () => {
    const { fromPlayer } = setup();
    fromPlayer({ v: 1, type: 'catalog', groups: CATALOG });
    expect(screen.getByRole('button', { name: 'Preview sawtooth' })).toBeDisabled();
    fromPlayer({ v: 1, type: 'ready' });
    expect(screen.getByRole('button', { name: 'Preview sawtooth' })).toBeEnabled();
  });

  it('previews through the player: Preview → Loading… → Stop → Preview', async () => {
    const { user, load, fromPlayer, sent } = setup();
    load();
    await expand(user, 'Piano');
    const button = () =>
      screen.getByRole('button', { name: /^(Preview|Stop) piano$/ }) as HTMLButtonElement;

    await user.click(button());
    expect(sent()).toEqual([{ v: 1, type: 'preview', id: 'p1', group: 'piano', name: 'piano' }]);
    expect(button()).toHaveTextContent('Loading…');

    fromPlayer({ v: 1, type: 'playing', id: 'p1' });
    expect(button()).toHaveTextContent('Stop');
    expect(button()).toHaveAccessibleName('Stop piano');
    // Only the playing entry changes.
    expect(screen.getByRole('button', { name: 'Preview sawtooth' })).toHaveTextContent('Preview');

    fromPlayer({ v: 1, type: 'stopped', id: 'p1' });
    expect(button()).toHaveTextContent('Preview');
    expect(button()).toHaveAccessibleName('Preview piano');
  });

  it('Stop sends stop; starting another preview replaces the first; stale replies are ignored', async () => {
    const { user, load, fromPlayer, sent } = setup();
    load();
    await user.click(screen.getByRole('button', { name: 'Preview sawtooth' }));
    fromPlayer({ v: 1, type: 'playing', id: 'p1' });
    await user.click(screen.getByRole('button', { name: 'Stop sawtooth' }));
    expect(sent().at(-1)).toEqual({ v: 1, type: 'stop' });
    fromPlayer({ v: 1, type: 'stopped' });
    expect(screen.getByRole('button', { name: 'Preview sawtooth' })).toHaveTextContent('Preview');

    await user.click(screen.getByRole('button', { name: 'Preview sawtooth' }));
    await user.click(screen.getByRole('button', { name: 'Preview square' }));
    expect(sent().slice(-2)).toEqual([
      { v: 1, type: 'preview', id: 'p2', group: 'synths', name: 'sawtooth' },
      { v: 1, type: 'preview', id: 'p3', group: 'synths', name: 'square' },
    ]);
    // A late reply about the first preview changes nothing.
    fromPlayer({ v: 1, type: 'playing', id: 'p2' });
    fromPlayer({ v: 1, type: 'stopped', id: 'p2' });
    expect(screen.getByRole('button', { name: 'Preview square' })).toHaveTextContent('Loading…');
    expect(screen.getByRole('button', { name: 'Preview sawtooth' })).toHaveTextContent('Preview');
    fromPlayer({ v: 1, type: 'playing', id: 'p3' });
    expect(screen.getByRole('button', { name: 'Stop square' })).toBeInTheDocument();
  });

  it('ignores a late reply about a preview stopped while it was loading', async () => {
    const { user, load, fromPlayer, sent } = setup();
    load();
    await user.click(screen.getByRole('button', { name: 'Preview sawtooth' }));
    expect(screen.getByRole('button', { name: 'Preview sawtooth' })).toHaveTextContent('Loading…');
    await user.click(screen.getByRole('button', { name: 'Preview sawtooth' }));
    expect(sent().at(-1)).toEqual({ v: 1, type: 'stop' });
    fromPlayer({ v: 1, type: 'stopped' });
    fromPlayer({ v: 1, type: 'playing', id: 'p1' });
    expect(screen.getByRole('button', { name: 'Preview sawtooth' })).toHaveTextContent('Preview');
  });

  it.each(['sound_unavailable', 'unknown_sound'] as const)(
    'shows a failure on the entry when the player reports %s',
    async (code) => {
      const { user, load, fromPlayer } = setup();
      load();
      await expand(user, 'Piano');
      await user.click(screen.getByRole('button', { name: 'Preview piano' }));
      fromPlayer({ v: 1, type: 'error', id: 'p1', code, message: 'x' });
      const row = screen.getByRole('button', { name: 'Preview piano' }).closest('li')!;
      expect(within(row).getByText('Couldn’t play this sound')).toBeInTheDocument();
      expect(status()).toHaveTextContent('Couldn’t play piano.');
      // The rest of the page keeps working.
      await user.click(screen.getByRole('button', { name: 'Preview sawtooth' }));
      expect(within(row).queryByText('Couldn’t play this sound')).not.toBeInTheDocument();
    },
  );

  it('shows the player for a click when audio is blocked', async () => {
    const { user, load, fromPlayer, frame } = setup();
    load();
    expect(frame.className).toContain('h-0');
    await user.click(screen.getByRole('button', { name: 'Preview sawtooth' }));
    fromPlayer({ v: 1, type: 'error', id: 'p1', code: 'audio_blocked', message: 'x' });
    expect(frame.className).toContain('h-12');
    expect(frame.className).not.toContain('pointer-events-none');
  });

  it('copies a name, or .bank("Name") for a bank, and confirms it', async () => {
    const { user, load } = setup();
    load();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    await user.click(screen.getByRole('button', { name: 'Copy sawtooth' }));
    expect(writeText).toHaveBeenLastCalledWith('sawtooth');
    expect(status()).toHaveTextContent('Copied sawtooth to the clipboard.');

    await expand(user, 'Drum machines');
    await user.click(screen.getByRole('button', { name: 'Copy RolandTR808' }));
    expect(writeText).toHaveBeenLastCalledWith('.bank("RolandTR808")');
    expect(status()).toHaveTextContent('Copied .bank("RolandTR808") to the clipboard.');
    // A bare drum name in the same group is a plain name, not a bank.
    await user.click(screen.getByRole('button', { name: 'Copy bd' }));
    expect(writeText).toHaveBeenLastCalledWith('bd');
  });

  it('says so when the clipboard is unavailable', async () => {
    const { user, load } = setup();
    load();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Copy square' }));
    expect(status()).toHaveTextContent('Couldn’t copy. Select square and copy it by hand.');
  });

  it('ignores a catalog from any window but its own player, and logs a malformed one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fromPlayer } = setup();
    fromPlayer({ v: 1, type: 'catalog', groups: CATALOG }, window);
    expect(screen.getByText('Loading sounds…')).toBeInTheDocument();
    expect(warn).not.toHaveBeenCalled();

    fromPlayer({
      v: 1,
      type: 'catalog',
      groups: [{ id: 'synths', status: 'ok', entries: [{ name: '<img src=x>' }] }],
    });
    expect(screen.getByText('Loading sounds…')).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith('[streusel] sound catalog rejected');
  });

  it('stops a preview when the user leaves the page, but not on first render', () => {
    const { rerender, sent } = setup({ active: false });
    rerender(<SoundsPage active />);
    expect(sent()).toEqual([]);
    rerender(<SoundsPage active={false} />);
    expect(sent()).toEqual([{ v: 1, type: 'stop' }]);
  });

  it('credits every collection, linked from the heading', () => {
    setup();
    expect(screen.getByRole('link', { name: 'Credits' })).toHaveAttribute('href', '#credits');
    const credits = screen.getByRole('heading', { name: 'Credits' }).closest('section')!;
    for (const { credit } of SOUND_GROUPS) {
      expect(within(credits).getAllByRole('link', { name: credit.name })[0]).toHaveAttribute(
        'href',
        credit.repoUrl,
      );
    }
    expect(credits).toHaveTextContent('no license declared');
  });

  it('gives every button an accessible name, calls no API and stores nothing', async () => {
    const before = JSON.stringify({ ...localStorage });
    const { user, load } = setup();
    load();
    for (const group of ['Drum machines', 'Piano', 'Dirt samples', 'General MIDI'])
      await expand(user, group);
    await user.type(screen.getByRole('searchbox', { name: 'Search sounds' }), 'a');
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAccessibleName();
    }
    expect(requests).toHaveLength(0);
    expect(JSON.stringify({ ...localStorage })).toBe(before);
  });
});

describe('copyText', () => {
  it('is the name, or .bank("Name") for a bank', () => {
    expect(copyText({ name: 'piano' })).toBe('piano');
    expect(copyText({ name: 'RolandTR808', drums: ['bd'] })).toBe('.bank("RolandTR808")');
  });
});
