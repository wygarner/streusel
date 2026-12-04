import { EditorView } from '@codemirror/view';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { STORAGE_KEYS } from '../../lib/storage';
import { FAST, fakeApi, FakeTracks, type Recorded } from '../../test/fake-api';
import { matchesSearch } from './tabs/BrowseList';
import { readPanelSize } from './usePanelPrefs';

function renderApp(path = '/create') {
  window.history.replaceState(null, '', path);
  const user = userEvent.setup();
  render(<App sourceUrl="https://example.org/src" timings={FAST} />);
  return user;
}

const view = () =>
  EditorView.findFromDOM(
    screen.getByTestId('code-editor').querySelector<HTMLElement>('.cm-editor')!,
  )!;
const doc = () => view().state.doc.toString();
const setDoc = (text: string, selection?: { anchor: number; head?: number }) =>
  act(() =>
    view().dispatch({
      changes: { from: 0, to: view().state.doc.length, insert: text },
      ...(selection ? { selection } : {}),
    }),
  );
const select = (anchor: number, head: number) =>
  act(() => view().dispatch({ selection: { anchor, head } }));

const panel = () => screen.getByRole('complementary', { name: 'Side panel' });
const tab = (name: string) => within(panel()).getByRole('tab', { name });
const trackCalls = (requests: Recorded[]) =>
  requests.filter((r) => r.url.startsWith('/api/tracks')).map((r) => `${r.method} ${r.url}`);

const seeded = () =>
  new FakeTracks({
    library: [{ name: 'Night bass', code: 'note("c2 g1").s("sawtooth")' }],
    imports: [{ name: 'Import 2026-11-18 14.32', code: 's("bd sd")' }],
    patterns: [{ name: 'Groove', code: '\ns("bd*4")\n.gain(0.8)\n.room(0.2)' }],
  });

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('layout', () => {
  it('keeps a page heading for assistive tech, the source link, and one toolbar with every control', () => {
    fakeApi({});
    renderApp();
    expect(screen.getByRole('heading', { level: 1, name: 'Create' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Source code (AGPL-3.0-or-later)' })).toHaveAttribute(
      'href',
      'https://example.org/src',
    );
    const toolbar = screen.getByRole('toolbar', { name: 'Track' });
    for (const name of [
      'Play',
      'Stop',
      'Save',
      'New',
      'Copy',
      'Download .js',
      'Save as pattern',
      'Side panel',
    ]) {
      expect(within(toolbar).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(toolbar).getByText('Unsaved track')).toBeInTheDocument();
  });

  it('has Chat, Tracks, Patterns, Imports, Sounds and Reference tabs in order, Chat first', async () => {
    fakeApi({});
    renderApp();
    const tabs = within(panel()).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Chat',
      'Tracks',
      'Patterns',
      'Imports',
      'Sounds',
      'Reference',
    ]);
    expect(tab('Chat')).toHaveAttribute('aria-selected', 'true');
    expect(await within(panel()).findByLabelText('Message')).toBeVisible();
  });

  it('switching tabs keeps each tab’s state', async () => {
    fakeApi({ tracks: seeded() });
    const user = renderApp();
    await user.type(await within(panel()).findByLabelText('Message'), 'draft message');
    await user.click(tab('Tracks'));
    const search = await within(panel()).findByLabelText('Search Library tracks');
    await user.type(search, 'night');
    await user.click(tab('Chat'));
    expect(within(panel()).getByLabelText('Message')).toHaveValue('draft message');
    await user.click(tab('Tracks'));
    expect(within(panel()).getByLabelText('Search Library tracks')).toHaveValue('night');
  });

  it('loads nothing until a list tab is opened, and only that tab’s list', async () => {
    const { requests } = fakeApi({ tracks: seeded() });
    const user = renderApp();
    expect(trackCalls(requests)).toEqual([]);
    await user.click(tab('Patterns'));
    await within(panel()).findByRole('list', { name: 'Patterns' });
    expect(trackCalls(requests)).toEqual(['GET /api/tracks/patterns']);
  });

  it('hides and shows the panel, remembering the choice; the resize handle has a name', async () => {
    fakeApi({});
    const user = renderApp();
    expect(screen.getByRole('separator', { name: 'Resize side panel' })).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Side panel' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem(STORAGE_KEYS.createPanelOpen)).toBe('0');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(localStorage.getItem(STORAGE_KEYS.createPanelOpen)).toBe('1');
  });

  it('clamps a stored panel width to 20–50%', () => {
    expect(readPanelSize(null)).toBe(33);
    expect(readPanelSize('abc')).toBe(33);
    expect(readPanelSize('5')).toBe(20);
    expect(readPanelSize('80')).toBe(50);
    expect(readPanelSize('41.6')).toBe(42);
  });

  it('at phone width the panel is a sheet that opens and closes', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    fakeApi({});
    const user = renderApp();
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Side panel' }));
    const sheet = await screen.findByRole('dialog', { name: 'Side panel' });
    expect(within(sheet).getAllByRole('tab')).toHaveLength(6);
    await user.click(within(sheet).getByRole('button', { name: 'Close panel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('visual slot (#128)', () => {
  /** A `matchMedia` whose width can be switched while the app is running. */
  function switchableWidth() {
    let desktop = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (q: string) => ({
      get matches() {
        return desktop;
      },
      media: q,
      // Only the app's width query: CodeMirror listens for `print` with an event argument.
      addEventListener: (_: string, l: () => void) => q.includes('min-width') && listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    }));
    return (next: boolean) =>
      act(() => {
        desktop = next;
        for (const l of listeners) l();
      });
  }

  it('is there only while a visual plays beside a shown panel; the player and editor never remount', async () => {
    const setDesktop = switchableWidth();
    fakeApi({});
    const user = renderApp();
    const frame = screen.getByTitle('Pattern player') as HTMLIFrameElement;
    const editor = view();
    const fromPlayer = (data: unknown) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', { data, origin: 'null', source: frame.contentWindow }),
        );
      });
    const slot = () => screen.queryByTestId('visual-slot');
    const toggle = () => screen.getByRole('button', { name: 'Side panel' });

    fromPlayer({ v: 1, type: 'ready' });
    fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    expect(slot()).toBeNull(); // no visual
    fromPlayer({ v: 1, type: 'playing', id: 'e2', visual: true });
    expect(panel()).toContainElement(slot());
    await user.click(tab('Patterns'));
    expect(panel()).toContainElement(slot());

    await user.click(toggle());
    expect(slot()).toBeNull();
    await user.click(toggle());
    expect(slot()).not.toBeNull();

    setDesktop(false);
    expect(slot()).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.createPanelOpen)).toBe('1');
    await user.click(toggle());
    expect(await screen.findByRole('dialog', { name: 'Side panel' })).not.toContainElement(frame);
    expect(slot()).toBeNull();
    setDesktop(true);
    expect(panel()).toContainElement(slot());

    fromPlayer({ v: 1, type: 'error', id: 'e3', code: 'audio_blocked', message: 'x' });
    expect(slot()).toBeNull();
    fromPlayer({ v: 1, type: 'playing', id: 'e3', visual: true });
    expect(slot()).not.toBeNull();
    fromPlayer({ v: 1, type: 'stopped' });
    expect(slot()).toBeNull();

    expect(screen.getByTitle('Pattern player')).toBe(frame);
    expect(view()).toBe(editor);
  });
});

describe('Tracks and Imports tabs', () => {
  it('Insert puts the code at the cursor as one step, marks unsaved, and never plays', async () => {
    fakeApi({ tracks: seeded() });
    const user = renderApp();
    const player = (screen.getByTitle('Pattern player') as HTMLIFrameElement).contentWindow!;
    const posted = vi.spyOn(player, 'postMessage');
    setDoc('setcps(1)\n', { anchor: 10 });
    await user.click(tab('Tracks'));
    await user.click(await within(panel()).findByRole('button', { name: 'Insert Night bass' }));
    await waitFor(() => expect(doc()).toBe('setcps(1)\nnote("c2 g1").s("sawtooth")'));
    expect(screen.getByText(/Unsaved changes/)).toBeInTheDocument();
    expect(screen.getByText('Unsaved track')).toBeInTheDocument(); // still the same track
    expect(posted).not.toHaveBeenCalled();
    view().focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(doc()).toBe('setcps(1)\n');
  });

  it('search filters by any part of a name, ignoring case, with a way to clear', async () => {
    fakeApi({
      tracks: new FakeTracks({
        library: [
          { name: 'Night bass', code: 'a' },
          { name: 'Morning keys', code: 'b' },
        ],
      }),
    });
    const user = renderApp();
    await user.click(tab('Tracks'));
    const list = await within(panel()).findByRole('list', { name: 'Library tracks' });
    await user.type(within(panel()).getByLabelText('Search Library tracks'), 'BASS');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    await user.clear(within(panel()).getByLabelText('Search Library tracks'));
    await user.type(within(panel()).getByLabelText('Search Library tracks'), 'zzz');
    expect(within(panel()).getByText(/Nothing matches/)).toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Clear search' }));
    expect(within(panel()).getAllByRole('listitem')).toHaveLength(2);
    expect(matchesSearch('gm_acoustic_bass', 'Bass')).toBe(true);
  });

  it('Open asks first when there are unsaved changes, then loads the track with fresh undo', async () => {
    fakeApi({ tracks: seeded() });
    const user = renderApp();
    setDoc('my unsaved work');
    await user.click(tab('Tracks'));
    await user.click(await within(panel()).findByRole('button', { name: 'Open Night bass' }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => expect(doc()).toBe('note("c2 g1").s("sawtooth")'));
    expect(
      within(screen.getByRole('toolbar', { name: 'Track' })).getByText('Night bass'),
    ).toBeVisible();
    expect(within(panel()).getByText('Open in the editor')).toBeInTheDocument();
    view().focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(doc()).toBe('note("c2 g1").s("sawtooth")'); // undo can't cross into the old track
  });

  it('Imports tab: Open loads a copy of the import', async () => {
    fakeApi({ tracks: seeded() });
    const user = renderApp();
    await user.click(tab('Imports'));
    await user.click(
      await within(panel()).findByRole('button', { name: 'Open Import 2026-11-18 14.32' }),
    );
    await waitFor(() => expect(doc()).toBe('s("bd sd")'));
    expect(screen.getByText('Copy of import “Import 2026-11-18 14.32”')).toBeInTheDocument();
  });

  it('empty and error states link to their pages', async () => {
    fakeApi({ trackReplies: { 'GET /api/tracks/imports': new Response(null, { status: 503 }) } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp();
    await user.click(tab('Tracks'));
    expect(await within(panel()).findByText(/No saved tracks yet/)).toBeInTheDocument();
    expect(within(panel()).getByRole('link', { name: 'Manage in Library' })).toHaveAttribute(
      'href',
      '/library',
    );
    await user.click(tab('Imports'));
    expect(await within(panel()).findByRole('alert')).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(within(panel()).getByRole('link', { name: 'Convert audio on Imports' })).toHaveAttribute(
      'href',
      '/imports',
    );
  });
});

describe('Patterns tab', () => {
  it('Save as pattern needs a selection and saves exactly the selected text', async () => {
    const { requests, tracks } = fakeApi({});
    const user = renderApp();
    const toolbarSave = screen.getByRole('button', { name: 'Save as pattern' });
    expect(toolbarSave).toBeDisabled();
    expect(toolbarSave).toHaveAccessibleDescription('Select code in the editor first.');

    setDoc('setcps(1)\nnote("c3 e3").s("piano")\n');
    select(10, 34);
    expect(toolbarSave).toBeEnabled();
    await user.click(toolbarSave);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Name')).toHaveValue('note');
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'Piano line');
    await user.click(within(dialog).getByRole('button', { name: 'Save pattern' }));
    await screen.findByText('Saved pattern “Piano line”.');

    const post = requests.find((r) => r.method === 'POST' && r.url === '/api/tracks/patterns')!;
    expect(JSON.parse(String(post.body))).toEqual({
      name: 'Piano line',
      code: 'note("c3 e3").s("piano")',
    });
    expect(tracks.names('patterns')).toEqual(['Piano line']);
    expect(tracks.names('library')).toEqual([]);
  });

  it('lists patterns with a text preview; Insert, Rename (inline errors) and Delete', async () => {
    const { tracks } = fakeApi({
      tracks: new FakeTracks({
        patterns: [
          { name: 'Groove', code: 's("bd*4")' },
          { name: 'Hats', code: 's("hh*8")' },
        ],
      }),
    });
    const user = renderApp();
    setDoc('', { anchor: 0 });
    await user.click(tab('Patterns'));
    const list = await within(panel()).findByRole('list', { name: 'Patterns' });
    expect(within(list).getByText('s("bd*4")').tagName).toBe('PRE');

    await user.click(within(list).getByRole('button', { name: 'Insert Groove' }));
    await waitFor(() => expect(doc()).toBe('s("bd*4")'));

    await user.click(within(list).getByRole('button', { name: 'Rename Groove' }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'hats');
    await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('already uses that name');
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'Four on the floor');
    await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
    await within(panel()).findByRole('button', { name: 'Delete Four on the floor' });

    await user.click(within(panel()).getByRole('button', { name: 'Delete Four on the floor' }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(tracks.names('patterns')).toEqual(['Hats']));
    expect(doc()).toBe('s("bd*4")'); // deleting a pattern never touches the editor
  });

  it('a taken pattern name is rejected inline and nothing is overwritten', async () => {
    const { tracks } = fakeApi({
      tracks: new FakeTracks({ patterns: [{ name: 'Groove', code: 'original' }] }),
    });
    const user = renderApp();
    setDoc('new code', { anchor: 0, head: 8 });
    await user.click(screen.getByRole('button', { name: 'Save as pattern' }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'GROOVE');
    await user.click(within(dialog).getByRole('button', { name: 'Save pattern' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('already uses that name');
    expect(tracks.sections.patterns).toEqual([expect.objectContaining({ code: 'original' })]);
  });
});

describe('Sounds tab', () => {
  const CATALOG = [
    { id: 'synths', status: 'ok', entries: [{ name: 'sawtooth' }, { name: 'square' }] },
    {
      id: 'drum-machines',
      status: 'ok',
      entries: [{ name: 'RolandTR808', drums: ['bd', 'sd'] }],
    },
  ];

  /** Opens the tab, then has its preview player report its catalog and readiness. */
  async function openSounds(user: ReturnType<typeof userEvent.setup>) {
    expect(screen.queryByTitle('Panel sound player')).not.toBeInTheDocument(); // lazy
    await user.click(tab('Sounds'));
    const frame = screen.getByTitle('Panel sound player') as HTMLIFrameElement;
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    const player = frame.contentWindow!;
    const send = (data: unknown) =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: player }));
      });
    send({ v: 1, type: 'catalog', groups: CATALOG });
    send({ v: 1, type: 'ready' });
    return { player, posted: vi.spyOn(player, 'postMessage') };
  }

  it('lists the preview player’s sounds, and Insert puts the name inline at the cursor', async () => {
    fakeApi({});
    const user = renderApp();
    setDoc('s("")', { anchor: 3 });
    await openSounds(user);
    await user.click(within(panel()).getByRole('button', { name: 'Insert sawtooth' }));
    expect(doc()).toBe('s("sawtooth")');
    expect(within(panel()).getByRole('status')).toHaveTextContent('Inserted sawtooth.');

    // A bank inserts as .bank("Name"); search finds it by part of its name.
    setDoc('s("bd sd")', { anchor: 10 }); // after the closing paren
    await user.type(within(panel()).getByLabelText('Search sounds'), '808');
    await user.click(within(panel()).getByRole('button', { name: 'Insert RolandTR808' }));
    expect(doc()).toBe('s("bd sd").bank("RolandTR808")');
    view().focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(doc()).toBe('s("bd sd")');
  });

  it('with the cursor outside any string, Insert adds a playable s("name"), never a bare name', async () => {
    fakeApi({});
    const user = renderApp();
    const file = 'stack(\n  s("hh*8"),\n)\n';
    setDoc(file, { anchor: file.length }); // the end of the file
    await openSounds(user);
    await user.click(within(panel()).getByRole('button', { name: 'Insert sawtooth' }));
    expect(doc()).toBe('stack(\n  s("hh*8"),\n)\ns("sawtooth")');
    expect(within(panel()).getByRole('status')).toHaveTextContent('Inserted s("sawtooth").');
  });

  it('one sound at a time: a preview stops Create, Play stops the preview, leaving the tab stops it', async () => {
    fakeApi({});
    const user = renderApp();
    const create = (screen.getByTitle('Pattern player') as HTMLIFrameElement).contentWindow!;
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { v: 1, type: 'ready' },
          origin: 'null',
          source: create,
        }),
      );
    });
    const createPosted = vi.spyOn(create, 'postMessage');
    const { posted } = await openSounds(user);
    const types = (spy: typeof posted) => spy.mock.calls.map(([m]) => (m as { type: string }).type);

    await user.click(within(panel()).getByRole('button', { name: 'Preview sawtooth' }));
    expect(types(posted)).toEqual(['preview']); // a name only: never code
    expect(JSON.stringify(posted.mock.calls[0]![0])).not.toContain('setcps');
    expect(types(createPosted)).toEqual(['stop']);

    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(types(posted)).toEqual(['preview', 'stop']);
    expect(types(createPosted)).toEqual(['stop', 'evaluate']);

    await user.click(tab('Chat'));
    expect(types(posted)).toEqual(['preview', 'stop', 'stop']);
  });

  it('ignores a catalog from any other window, such as Create’s player', async () => {
    fakeApi({});
    const user = renderApp();
    await user.click(tab('Sounds'));
    const create = (screen.getByTitle('Pattern player') as HTMLIFrameElement).contentWindow!;
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { v: 1, type: 'catalog', groups: CATALOG },
          origin: 'null',
          source: create,
        }),
      );
    });
    expect(within(panel()).getByText('Loading sounds…')).toBeInTheDocument();
    expect(
      within(panel()).queryByRole('button', { name: 'Insert sawtooth' }),
    ).not.toBeInTheDocument();
  });
});

describe('Reference tab (#88)', () => {
  const openReference = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(tab('Reference'));
    return within(panel()).findByLabelText('Search functions', {}, { timeout: 5000 });
  };

  it('browses by topic and searches by synonym and part of a name', async () => {
    fakeApi({});
    const user = renderApp();
    const search = await openReference(user);
    expect(within(panel()).getByRole('heading', { name: 'Audio effects' })).toBeInTheDocument();
    await user.type(search, 'cutoff');
    const results = within(panel()).getByRole('list', { name: 'Search results' });
    expect(within(results).getAllByRole('button')[0]).toHaveTextContent(/^lpf/);
    await user.clear(search);
    await user.type(search, 'zzqxv');
    expect(within(panel()).getByText('No functions match.')).toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
  });

  it('opens a function, follows a mention, and Back returns with the search kept', async () => {
    fakeApi({});
    const user = renderApp();
    const search = await openReference(user);
    await user.type(search, 'chunkBack');
    await user.click(within(panel()).getAllByRole('button', { name: /^chunkBack/ })[0]!);
    expect(within(panel()).getByRole('heading', { name: 'chunkBack', level: 3 })).toHaveFocus();
    expect(within(panel()).getByRole('link', { name: /View on strudel.cc/ })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    await user.click(within(panel()).getAllByRole('button', { name: /open chunk$/i })[0]!);
    expect(within(panel()).getByRole('heading', { name: 'chunk', level: 3 })).toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Back' }));
    expect(
      within(panel()).getByRole('heading', { name: 'chunkBack', level: 3 }),
    ).toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Back' }));
    expect(within(panel()).getByLabelText('Search functions')).toHaveValue('chunkBack');
  });

  it('Insert puts an example at the cursor as one undo step without playing; Copy copies it', async () => {
    fakeApi({});
    const user = renderApp();
    setDoc('setcpm(30)', { anchor: 10 });
    const search = await openReference(user);
    await user.type(search, 'lpf');
    await user.click(within(panel()).getAllByRole('button', { name: /^lpf/ })[0]!);
    await user.click(within(panel()).getByRole('button', { name: 'Insert example 1' }));
    expect(doc()).toBe('setcpm(30)\ns("bd sd [~ bd] sd,hh*6").lpf("<4000 2000 1000 500 200 100>")');
    view().focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(doc()).toBe('setcpm(30)');
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(within(panel()).getByRole('button', { name: 'Copy example 1' }));
    expect(write).toHaveBeenCalledWith(
      's("bd sd [~ bd] sd,hh*6").lpf("<4000 2000 1000 500 200 100>")',
    );
    expect(within(panel()).getByRole('status')).toHaveTextContent('Copied the example');
  });
});

describe('Hover docs (#178)', () => {
  // Ctrl held through both keys: jsdom's modifier keydowns carry no keyCode, which CodeMirror's chord
  // prefix needs to skip them. In a browser, releasing Ctrl between the keys works too.
  const chordAt = async (user: ReturnType<typeof userEvent.setup>, pos: number) => {
    act(() => view().dispatch({ selection: { anchor: pos } }));
    view().focus();
    await user.keyboard('{Control>}ki{/Control}');
  };

  it('has a toolbar toggle, on by default and remembered, that leaves the file alone', async () => {
    fakeApi({});
    const user = renderApp();
    setDoc('note("c")');
    const toggle = screen.getByRole('button', { name: 'Hover docs' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(localStorage.getItem(STORAGE_KEYS.hoverDocs)).toBe('0');
    expect(doc()).toBe('note("c")');
    // The keyboard shortcut still shows the card with the toggle off.
    await chordAt(user, 1);
    expect(
      await screen.findByRole('dialog', { name: 'note documentation' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    await user.click(toggle);
    expect(localStorage.getItem(STORAGE_KEYS.hoverDocs)).toBe('1');
    localStorage.removeItem(STORAGE_KEYS.hoverDocs);
  });

  it('Open in Reference shows the hidden panel at the function, and Back returns', async () => {
    fakeApi({});
    const user = renderApp();
    await user.click(screen.getByRole('button', { name: 'Side panel' }));
    expect(screen.getByRole('button', { name: 'Side panel' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    setDoc('s("bd").lpf(800)');
    await chordAt(user, 9);
    await user.click(
      await screen.findByRole('button', { name: 'Open in Reference' }, { timeout: 5000 }),
    );
    expect(screen.getByRole('button', { name: 'Side panel' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(tab('Reference')).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(panel()).findByRole('heading', { name: 'lpf', level: 3 }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('hover-docs')).not.toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Back' }));
    expect(within(panel()).getByLabelText('Search functions')).toBeInTheDocument();
    localStorage.removeItem(STORAGE_KEYS.createPanelOpen);
  });
});

describe('Keys drawer (#100)', () => {
  const toggle = () => screen.getByRole('button', { name: 'Keys' });

  it('opens from the toolbar, mounts the preview-only player, loads a sound and is remembered', async () => {
    fakeApi({});
    const user = renderApp();
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Keys' })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Panel sound player')).not.toBeInTheDocument(); // lazy

    await user.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(localStorage.getItem(STORAGE_KEYS.keysOpen)).toBe('1');
    expect(screen.getByRole('region', { name: 'Keys' })).toBeInTheDocument();
    expect(screen.getByRole('separator', { name: 'Resize Keys drawer' })).toBeInTheDocument();
    const frame = screen.getByTitle('Panel sound player') as HTMLIFrameElement;
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    const player = frame.contentWindow!;
    const posted = vi.spyOn(player, 'postMessage');
    act(() => {
      for (const data of [
        {
          v: 1,
          type: 'catalog',
          groups: [{ id: 'piano', status: 'ok', entries: [{ name: 'piano' }] }],
        },
        { v: 1, type: 'ready' },
      ])
        window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: player }));
    });
    await waitFor(() =>
      expect(posted).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'keys-load', group: 'piano', name: 'piano' }),
        '*',
      ),
    );
    // Keys never sends code: nothing it posts is an evaluate.
    expect(posted.mock.calls.some(([m]) => (m as { type: string }).type === 'evaluate')).toBe(
      false,
    );

    await user.click(toggle());
    expect(localStorage.getItem(STORAGE_KEYS.keysOpen)).toBe('0');
    expect(screen.queryByRole('region', { name: 'Keys' })).not.toBeInTheDocument();
    expect(screen.queryByRole('separator', { name: 'Resize Keys drawer' })).not.toBeInTheDocument();
  });

  it('keeps the editor (and its contents) when the drawer opens and closes', async () => {
    fakeApi({});
    const user = renderApp();
    setDoc('note("c3 e3")');
    const before = view();
    await user.click(toggle());
    await user.click(toggle());
    expect(view()).toBe(before);
    expect(doc()).toBe('note("c3 e3")');
  });

  it('keeps Create’s Play enabled while Keys captures, and Record never stops the file (#119)', async () => {
    fakeApi({});
    const user = renderApp();
    await user.click(toggle());
    const frame = screen.getByTitle('Panel sound player') as HTMLIFrameElement;
    const player = frame.contentWindow!;
    const posted = vi.spyOn(player, 'postMessage');
    const send = (data: unknown) =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: player }));
      });
    send({
      v: 1,
      type: 'catalog',
      groups: [{ id: 'piano', status: 'ok', entries: [{ name: 'piano' }] }],
    });
    send({ v: 1, type: 'ready' });
    await waitFor(() =>
      expect(posted).toHaveBeenCalledWith(expect.objectContaining({ type: 'keys-load' }), '*'),
    );
    const load = posted.mock.calls.find(([m]) => (m as { type: string }).type === 'keys-load')!;
    send({ v: 1, type: 'loaded', id: (load[0] as { id: string }).id });

    const play = within(screen.getByRole('toolbar', { name: 'Track' })).getByRole('button', {
      name: 'Play',
    });
    const record = await screen.findByRole('button', { name: 'Record' });
    await waitFor(() => expect(record).toBeEnabled());
    expect(screen.getByText('Last 30 s')).toBeInTheDocument();
    posted.mockClear();
    await user.click(record);
    // Nothing was played, so there's no clip; nothing was stopped and Play is untouched.
    expect(screen.getByText('Nothing played in the last 30 seconds.')).toBeInTheDocument();
    expect(posted).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'stop' }), '*');
    expect(play).not.toHaveAttribute('title');
  });
});
