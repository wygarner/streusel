import { EditorView } from '@codemirror/view';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { createPath, replace } from '../../lib/router';
import { STORAGE_KEYS } from '../../lib/storage';
import {
  created,
  FAST,
  fakeApi,
  FakeTracks,
  job,
  json,
  RESULT,
  type Recorded,
} from '../../test/fake-api';
import { savedAgo } from './TrackList';
import { trackToken } from './track-url';

const SECRET_NAME = 'My Artist - Secret Track.wav';

function renderApp(path = '/') {
  window.history.replaceState(null, '', path);
  const user = userEvent.setup();
  render(<App sourceUrl="https://example.org/src" timings={FAST} />);
  return user;
}

// The code only: the editor also holds overlays (minimap labels, the pinned line) drawn a frame later.
const editorText = () =>
  screen.getByTestId('code-editor').querySelector('.cm-content')?.textContent ?? '';

/** Replaces the editor's document through CodeMirror, so the app sees a real edit. */
function setEditor(text: string) {
  const dom = screen.getByTestId('code-editor').querySelector<HTMLElement>('.cm-editor')!;
  const view = EditorView.findFromDOM(dom)!;
  act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }));
}

const mainNav = () => screen.getAllByRole('navigation', { name: 'Main' })[0]!;
const goTo = (user: ReturnType<typeof userEvent.setup>, page: string) =>
  user.click(within(mainNav()).getByRole('link', { name: page }));

// Track calls only: Create's Chat also checks GET /api/ai/status (#57).
const calls = (requests: Recorded[]) =>
  requests.filter((r) => r.url !== '/api/ai/status').map((r) => `${r.method} ${r.url}`);
const bodyOf = (r: Recorded) => JSON.parse(String(r.body)) as Record<string, string>;

/**
 * Waits for a track to finish opening. Open fetches, derives the URL token and only then navigates, so
 * acting sooner would hit the previous page, or let the open land in a later test.
 */
async function opened(code: string) {
  await waitFor(() => {
    expect(window.location.pathname).toBe('/create');
    expect(screen.getByRole('button', { name: 'Save' })).toBeVisible();
    expect(editorText()).toContain(code);
  });
}

async function convert(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(screen.getByLabelText('Audio file')).toBeEnabled());
  await user.upload(
    screen.getByLabelText('Audio file'),
    new File([new Uint8Array([1, 2, 3])], SECRET_NAME, { type: 'audio/wav' }),
  );
  await user.click(screen.getByRole('button', { name: 'Convert' }));
}

const succeeded = () => ({
  post: created(),
  polls: [json(job({ status: 'succeeded', result: RESULT }))],
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('auto-saving conversions to Imports', () => {
  it('keeps the code when saving fails: open, download, then retry', async () => {
    let failSave = true;
    const { requests, tracks } = fakeApi({
      ...succeeded(),
      trackReplies: {
        'POST /api/tracks/imports': () =>
          failSave ? json({ error: 'tracks_unavailable' }, 503) : undefined,
      },
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp('/imports');
    await convert(user);

    const alert = await screen.findByText(/couldn’t be saved to Imports/);
    expect(alert).toHaveTextContent('Saved tracks are unavailable right now.');
    expect(warn).toHaveBeenCalledWith('[streusel] import save failed', {
      code: 'tracks_unavailable',
      jobId: expect.any(String),
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('setcps');

    // Download offers the code as a .js file.
    // jsdom has no object URLs: stub them for this download only.
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      created.push(b);
      return 'blob:x';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('streusel-pattern.js');
    });
    await user.click(screen.getByRole('button', { name: 'Download .js' }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(await created[0]!.text()).toContain('setcpm(120/4)');

    // Retry saves it.
    failSave = false;
    await user.click(screen.getByRole('button', { name: 'Retry save' }));
    await screen.findByText(/Saved to Imports as/);
    expect(tracks.names('imports')).toHaveLength(1);
    expect(calls(requests).filter((c) => c === 'POST /api/tracks/imports')).toHaveLength(2);
  });

  it('opens the unsaved code in Create as a new track', async () => {
    fakeApi({
      ...succeeded(),
      trackReplies: { 'POST /api/tracks/imports': json({ error: 'tracks_full' }, 507) },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp('/imports');
    await convert(user);
    await user.click(await screen.findByRole('button', { name: 'Open in Create' }));
    expect(window.location.pathname).toBe('/create');
    expect(editorText()).toContain('setcpm(120/4)');
    expect(screen.getByText('Unsaved track')).toBeVisible();
  });

  it('treats already_imported as saved', async () => {
    fakeApi({
      ...succeeded(),
      trackReplies: { 'POST /api/tracks/imports': json({ error: 'already_imported' }, 409) },
    });
    const user = renderApp('/imports');
    await convert(user);
    expect(await screen.findByText('This conversion is already saved in Imports.')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opens a just-saved import in Create as a copy', async () => {
    const { tracks } = fakeApi(succeeded());
    const user = renderApp('/imports');
    await convert(user);
    await screen.findByText(/Saved to Imports as/);
    await user.click(screen.getByRole('button', { name: 'Open in Create' }));
    await opened('setcpm(120/4)');
    expect(screen.getByText(`Copy of import “${tracks.names('imports')[0]}”`)).toBeVisible();
    expect(editorText()).toContain('setcpm(120/4)');
  });
});

describe('saving from Create', () => {
  it('first save asks for a name and creates a Library track; the next save overwrites it', async () => {
    const { requests, tracks } = fakeApi({});
    const user = renderApp('/create');
    setEditor('s("bd*4")');
    expect(screen.getByText(/Unsaved changes/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText('Name') as HTMLInputElement;
    expect(name.value).toMatch(/^Track \d{4}-\d{2}-\d{2} \d{2}\.\d{2}$/);
    await user.clear(name);
    await user.type(name, 'Night bass');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await screen.findByText('Saved to Library as “Night bass”.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tracks.sections.library).toEqual([
      expect.objectContaining({ name: 'Night bass', code: 's("bd*4")' }),
    ]);
    expect(screen.queryByText(/Unsaved changes/)).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/create');
    expect(window.location.search).toMatch(/^\?track=l_[A-Za-z0-9_-]{43}$/);
    expect(window.location.href).not.toContain('Night');

    setEditor('s("bd*4, hh*8")');
    expect(screen.getByText(/Unsaved changes/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tracks.sections.library).toHaveLength(1);
    expect(tracks.sections.library[0]!.code).toBe('s("bd*4, hh*8")');
    expect(calls(requests)).toEqual([
      'POST /api/tracks/library',
      'PUT /api/tracks/library/Night%20bass',
    ]);
  });

  it('rejects a taken or invalid name inline and overwrites nothing', async () => {
    const { tracks } = fakeApi({
      tracks: new FakeTracks({ library: [{ name: 'Loop', code: 'one' }] }),
    });
    const user = renderApp('/create');
    setEditor('two');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText('Name');

    await user.clear(name);
    await user.type(name, 'loop');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('already uses that name');
    expect(tracks.sections.library[0]!.code).toBe('one');

    await user.clear(name);
    await user.type(name, 'a/b');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Use 1–100 characters');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(tracks.sections.library).toHaveLength(1);
  });

  it('a Library track deleted elsewhere: Save keeps the code and asks for a name next time', async () => {
    fakeApi({
      tracks: new FakeTracks({ library: [{ name: 'Gone', code: 'gone code' }] }),
      trackReplies: { 'PUT /api/tracks/library/Gone': json({ error: 'not_found' }, 404) },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp('/library');
    await user.click(await screen.findByRole('button', { name: 'Open Gone' }));
    await opened('gone code');
    setEditor('changed');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer exists');
    expect(editorText()).toContain('changed');
    expect(screen.getByText('Unsaved track')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('dialog')).toBeVisible();
  });

  it('New asks before discarding unsaved changes', async () => {
    fakeApi({});
    const user = renderApp('/create');
    setEditor('my work');
    await user.click(screen.getByRole('button', { name: 'New' }));
    let confirm = await screen.findByRole('alertdialog');
    expect(confirm).toHaveTextContent('Discard unsaved changes?');
    await user.click(within(confirm).getByRole('button', { name: 'Stay' }));
    expect(editorText()).toContain('my work');

    await user.click(screen.getByRole('button', { name: 'New' }));
    confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Leave without saving' }));
    expect(editorText()).toContain('Write your own pattern here');
  });

  it('New on an unchanged track does not ask', async () => {
    fakeApi({});
    const user = renderApp('/create');
    await user.click(screen.getByRole('button', { name: 'New' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('Create track URLs', () => {
  it('loads a Library track directly without playing or exposing its name', async () => {
    const name = 'Private library title';
    const token = await trackToken('library', name);
    fakeApi({ tracks: new FakeTracks({ library: [{ name, code: 's("cp")' }] }) });
    const user = renderApp(`/create?track=${token}`);
    expect(await screen.findByText(name)).toBeVisible();
    await waitFor(() => expect(editorText()).toContain('s("cp")'));
    expect(window.location.href).not.toContain('Private');
    expect(screen.getByRole('button', { name: 'Play' })).toBeVisible();

    setEditor('changed');
    await goTo(user, 'Library');
    const warning = await screen.findByRole('alertdialog');
    expect(within(warning).getByRole('button', { name: 'Stay' })).toHaveFocus();
    await user.click(within(warning).getByRole('button', { name: 'Stay' }));
    expect(window.location.search).toBe(`?track=${token}`);
    expect(editorText()).toContain('changed');
  });

  it('loads an Import URL as an unsaved copy and Save replaces it with a Library token', async () => {
    const name = 'Private import title';
    const importToken = await trackToken('imports', name);
    fakeApi({ tracks: new FakeTracks({ imports: [{ name, code: 's("hh")' }] }) });
    const user = renderApp(`/create?track=${importToken}`);
    expect(await screen.findByText(`Copy of import “${name}”`)).toBeVisible();
    expect(window.location.search).toBe(`?track=${importToken}`);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText(/Saved to Library as/);
    expect(window.location.search).toMatch(/^\?track=l_[A-Za-z0-9_-]{43}$/);
    expect(window.location.search).not.toBe(`?track=${importToken}`);
  });

  it('shows unavailable for malformed or missing tokens and can start new', async () => {
    fakeApi({});
    const user = renderApp('/create?track=l_not-a-track-name');
    expect(await screen.findByRole('heading', { name: 'Track unavailable' })).toBeVisible();
    expect(document.body).not.toHaveTextContent('l_not-a-track-name');
    await user.click(screen.getByRole('button', { name: 'Start a new track' }));
    expect(window.location.pathname + window.location.search).toBe('/create');
    expect(screen.getByText('Unsaved track')).toBeVisible();
  });

  it('shows a content-free error and retries the same URL safely', async () => {
    const name = 'Never log this title';
    const token = await trackToken('library', name);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fakeApi({
      tracks: new FakeTracks({ library: [{ name, code: 's("sd")' }] }),
      trackReplies: {
        'GET /api/tracks/library': [
          new Error('offline'),
          json({
            tracks: [{ section: 'library', name, savedAt: '2026-11-30T12:00:00.000Z' }],
          }),
        ],
      },
    });
    const user = renderApp(`/create?track=${token}`);
    expect(await screen.findByRole('heading', { name: 'Couldn’t open track' })).toBeVisible();
    expect(document.body).not.toHaveTextContent(name);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(name);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(token);

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(name)).toBeVisible();
    await waitFor(() => expect(editorText()).toContain('s("sd")'));
    expect(window.location.search).toBe(`?track=${token}`);
  });

  it('registers the browser-native unload guard only while Create is dirty', async () => {
    fakeApi({});
    const user = renderApp('/create');
    const clean = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(clean)).toBe(true);

    setEditor('dirty');
    const dirty = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(dirty)).toBe(false);
    expect(dirty.defaultPrevented).toBe(true);

    await user.click(screen.getByRole('button', { name: 'New' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Leave without saving',
      }),
    );
    const reset = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(reset)).toBe(true);
  });
});

describe('a track that is slow to open (#165)', () => {
  /** Opens `Slow` from Library, held back until `arrive()`. */
  async function openSlow(prepare?: (user: ReturnType<typeof userEvent.setup>) => Promise<void>) {
    fakeApi({
      tracks: new FakeTracks({
        library: [
          { name: 'Slow', code: 'slow code' },
          { name: 'Quick', code: 'quick code' },
        ],
      }),
    });
    const api = globalThis.fetch;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let delivered = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/tracks/library/Slow') {
        await held;
        delivered += 1;
      }
      return api(input, init);
    });
    const user = renderApp(prepare ? '/create' : '/library');
    if (prepare) await prepare(user);
    await user.click(await screen.findByRole('button', { name: 'Open Slow' }));
    /** Delivers the track and lets Open do everything it can without the user. */
    const arrive = async () => {
      const digest = vi.spyOn(globalThis.crypto.subtle, 'digest');
      release();
      // Open derives the track's token after it arrives: wait for that, not for a fixed time.
      await waitFor(() => expect(digest).toHaveBeenCalled());
      await act(async () => {
        await digest.mock.results[0]!.value;
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(delivered).toBe(1);
    };
    return { user, arrive };
  }

  const goToCreate = async (user: ReturnType<typeof userEvent.setup>) => {
    await goTo(user, 'Create');
    expect(await screen.findByRole('button', { name: 'Save' })).toBeVisible();
  };
  const confirmButton = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
    user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name }));

  it('asks before replacing edits made meanwhile; Stay keeps them', async () => {
    const { user, arrive } = await openSlow();
    await goToCreate(user);
    setEditor('my edit');
    await arrive();
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Discard unsaved changes?');
    expect(editorText()).toContain('my edit');
    await confirmButton(user, 'Stay');
    expect(editorText()).toContain('my edit');
    expect(screen.getByText(/Unsaved changes/)).toBeVisible();
    expect(window.location.pathname + window.location.search).toBe('/create');
  });

  it('asks before replacing edits made meanwhile; Leave without saving opens the track', async () => {
    const { user, arrive } = await openSlow();
    await goToCreate(user);
    setEditor('my edit');
    await arrive();
    await confirmButton(user, 'Leave without saving');
    await opened('slow code');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/Unsaved changes/)).not.toBeInTheDocument();
  });

  it('is cancelled by going to another page', async () => {
    const { user, arrive } = await openSlow();
    const before = editorText();
    await goTo(user, 'Sounds');
    await waitFor(() => expect(window.location.pathname).toBe('/sounds'));
    await arrive();
    expect(window.location.pathname).toBe('/sounds');
    expect(editorText()).toBe(before);
  });

  it('does not ask when Create is unchanged', async () => {
    const { user, arrive } = await openSlow();
    await goToCreate(user);
    await arrive();
    await opened('slow code');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('does not ask twice about the same changes', async () => {
    const { user, arrive } = await openSlow(async (user) => {
      setEditor('my edit');
      await goTo(user, 'Library');
      await confirmButton(user, 'Leave without saving');
    });
    await confirmButton(user, 'Leave without saving');
    await arrive();
    await opened('slow code');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('asks again if changes were agreed to and more were made', async () => {
    const { user, arrive } = await openSlow(async (user) => {
      setEditor('my edit');
      await goTo(user, 'Library');
      await confirmButton(user, 'Leave without saving');
    });
    await confirmButton(user, 'Leave without saving');
    await goToCreate(user);
    setEditor('my second edit');
    await arrive();
    await confirmButton(user, 'Stay');
    expect(editorText()).toContain('my second edit');
  });

  it('waits for a leave-page question instead of replacing it', async () => {
    const { user, arrive } = await openSlow();
    await goToCreate(user);
    setEditor('my edit');
    await goTo(user, 'Sounds');
    await screen.findByRole('alertdialog');
    await arrive();
    await confirmButton(user, 'Leave without saving');
    await waitFor(() => expect(window.location.pathname).toBe('/sounds'));
    // The question is answered, the open is cancelled, and navigation still works.
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(editorText()).toContain('my edit');
    await goToCreate(user);
    expect(editorText()).toContain('my edit');
  });

  it('asks after Stay on a leave-page question', async () => {
    const { user, arrive } = await openSlow();
    await goToCreate(user);
    setEditor('my edit');
    await goTo(user, 'Sounds');
    await screen.findByRole('alertdialog');
    await arrive();
    await confirmButton(user, 'Stay');
    await confirmButton(user, 'Leave without saving');
    await opened('slow code');
  });

  it('asks after another question, without replacing it', async () => {
    const { user, arrive } = await openSlow();
    await goToCreate(user);
    setEditor('my edit');
    await user.click(screen.getByRole('button', { name: 'New' }));
    await screen.findByRole('alertdialog');
    await arrive();
    await confirmButton(user, 'Stay');
    await confirmButton(user, 'Stay');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(editorText()).toContain('my edit');
  });

  it('is replaced by a later Open', async () => {
    const { user, arrive } = await openSlow();
    await user.click(screen.getByRole('button', { name: 'Open Quick' }));
    await opened('quick code');
    await arrive();
    expect(editorText()).toContain('quick code');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('a track URL that is slow to load (#167)', () => {
  /** Starts loading `Slow` from its URL, held back until `arrive()`. */
  async function loadSlow() {
    const token = await trackToken('library', 'Slow');
    fakeApi({
      ...succeeded(),
      tracks: new FakeTracks({
        library: [
          { name: 'Slow', code: 'slow code' },
          { name: 'Quick', code: 'quick code' },
        ],
      }),
      trackReplies: { 'POST /api/tracks/imports': json({ error: 'tracks_full' }, 507) },
    });
    const api = globalThis.fetch;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let requested = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/tracks/library/Slow') {
        requested += 1;
        await held;
      }
      return api(input, init);
    });
    const user = renderApp(`/create?track=${token}`);
    await waitFor(() => expect(requested).toBe(1));
    /** Delivers the track and lets the load finish. */
    const arrive = () =>
      act(async () => {
        release();
        await new Promise((resolve) => setTimeout(resolve, 100));
      });
    return { user, arrive, token };
  }

  it('loads when nothing else was chosen, including while on another page', async () => {
    const { user, arrive, token } = await loadSlow();
    await goTo(user, 'Sounds');
    await waitFor(() => expect(window.location.pathname).toBe('/sounds'));
    await arrive();
    expect(window.location.pathname).toBe('/sounds');
    await goTo(user, 'Create');
    await opened('slow code');
    expect(window.location.search).toBe(`?track=${token}`);
  });

  it('does not replace edits made after going to plain Create', async () => {
    const { user, arrive } = await loadSlow();
    await goTo(user, 'Sounds');
    await goTo(user, 'Create');
    expect(await screen.findByRole('button', { name: 'Save' })).toBeVisible();
    setEditor('my edit');
    await arrive();
    expect(editorText()).toContain('my edit');
    expect(screen.getByText(/Unsaved changes/)).toBeVisible();
    expect(window.location.pathname + window.location.search).toBe('/create');
  });

  it('does not replace a track opened after it, or its edits', async () => {
    const { user, arrive } = await loadSlow();
    await goTo(user, 'Library');
    await user.click(await screen.findByRole('button', { name: 'Open Quick' }));
    await opened('quick code');
    setEditor('my edit');
    await arrive();
    expect(editorText()).toContain('my edit');
    expect(screen.getByText('Quick')).toBeVisible();
    expect(window.location.search).toBe(`?track=${await trackToken('library', 'Quick')}`);
  });

  it('shows the track when Open finishes while the same URL is loading', async () => {
    const name = 'Slow';
    const token = await trackToken('library', name);
    fakeApi({ tracks: new FakeTracks({ library: [{ name, code: 'slow code' }] }) });
    const api = globalThis.fetch;
    const held: (() => void)[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/tracks/library/Slow')
        await new Promise<void>((resolve) => held.push(resolve));
      return api(input, init);
    });
    const user = renderApp('/library');
    await user.click(await screen.findByRole('button', { name: 'Open Slow' }));
    await waitFor(() => expect(held).toHaveLength(1));
    act(() => replace(createPath(token)));
    await waitFor(() => expect(held).toHaveLength(2));
    expect(screen.getByRole('heading', { name: 'Opening track…' })).toBeVisible();

    held[0]!(); // Open's request; the URL's is still waiting.
    await opened('slow code');
    setEditor('my edit');
    await act(async () => {
      held[1]!();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(editorText()).toContain('my edit');
  });

  it('does not replace unsaved code opened after it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { user, arrive } = await loadSlow();
    await goTo(user, 'Imports');
    await convert(user);
    await user.click(await screen.findByRole('button', { name: 'Open in Create' }));
    await opened('setcpm(120/4)');
    await arrive();
    expect(editorText()).not.toContain('slow code');
    expect(screen.getByText('Unsaved track')).toBeVisible();
  });
});

describe('Library and Imports lists', () => {
  const seeded = () =>
    new FakeTracks({
      library: [
        { name: 'Older', code: 's("sd")' },
        { name: 'Newer', code: 's("bd")' },
      ],
      imports: [{ name: 'Import 2026-11-18 14.32', code: 'setcps(1)\ns("hh")' }],
    });

  it('lists newest first with the time saved, as text', async () => {
    fakeApi({ tracks: seeded() });
    renderApp('/library');
    const list = await screen.findByRole('list', { name: 'Library tracks' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.querySelector('p')!.textContent)).toEqual(['Newer', 'Older']);
    expect(items[0]!.querySelector('time')).toHaveAttribute('datetime');
  });

  it('opens a Library track into Create without playing it, asking first if Create has changes', async () => {
    fakeApi({ tracks: seeded() });
    const user = renderApp('/create');
    const posted = vi.spyOn(
      (screen.getByTitle('Pattern player') as HTMLIFrameElement).contentWindow!,
      'postMessage',
    );
    setEditor('unsaved work');
    await goTo(user, 'Library');
    let confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Stay' }));
    expect(window.location.pathname).toBe('/create');

    await goTo(user, 'Library');
    confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Leave without saving' }));
    await screen.findByRole('button', { name: 'Open Newer' });
    await user.click(await screen.findByRole('button', { name: 'Open Newer' }));
    confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Stay' }));
    expect(window.location.pathname).toBe('/library');

    await user.click(screen.getByRole('button', { name: 'Open Newer' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Leave without saving',
      }),
    );
    await opened('s("bd")');
    expect(editorText()).toContain('s("bd")');
    expect(screen.getByText('Newer')).toBeVisible();
    expect(screen.queryByText(/Unsaved changes/)).not.toBeInTheDocument();
    // Leaving Create sent one stop; opening never sent the code to the player.
    expect(posted.mock.calls.map(([m]) => (m as { type: string }).type)).not.toContain('evaluate');
  });

  it('an opened import is a copy: Save creates a Library track and never writes the import', async () => {
    const { requests, tracks } = fakeApi({ tracks: seeded() });
    const user = renderApp('/imports');
    await user.click(await screen.findByRole('button', { name: 'Open Import 2026-11-18 14.32' }));
    await opened('s("hh")');
    expect(screen.getByText('Copy of import “Import 2026-11-18 14.32”')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Import 2026-11-18 14.32 edit');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved to Library as “Import 2026-11-18 14.32 edit”.');

    expect(tracks.names('library')).toContain('Import 2026-11-18 14.32 edit');
    expect(tracks.sections.imports[0]!.code).toBe('setcps(1)\ns("hh")');
    expect(calls(requests).some((c) => c.startsWith('PUT /api/tracks/imports'))).toBe(false);
    expect(bodyOf(requests.find((r) => r.method === 'POST')!)).toEqual({
      name: 'Import 2026-11-18 14.32 edit',
      code: 'setcps(1)\ns("hh")',
    });
  });

  it('renames the open track, and its new name shows in Create', async () => {
    const { tracks } = fakeApi({ tracks: seeded() });
    const user = renderApp('/library');
    await user.click(await screen.findByRole('button', { name: 'Open Newer' }));
    await opened('s("bd")');
    await goTo(user, 'Library');
    await user.click(await screen.findByRole('button', { name: 'Rename Newer' }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Older');
    await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('already uses that name');
    await user.clear(name);
    await user.type(name, 'Renamed');
    await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(tracks.names('library')).toEqual(expect.arrayContaining(['Renamed', 'Older']));
    expect(await screen.findByRole('button', { name: 'Open Renamed' })).toBeVisible();
    await goTo(user, 'Create');
    expect(screen.getByText('Renamed')).toBeVisible();
  });

  it('deletes after confirmation; deleting the open track keeps its code unsaved', async () => {
    const { tracks } = fakeApi({ tracks: seeded() });
    const user = renderApp('/library');
    await user.click(await screen.findByRole('button', { name: 'Open Newer' }));
    await opened('s("bd")');
    await goTo(user, 'Library');

    await user.click(await screen.findByRole('button', { name: 'Delete Newer' }));
    let confirm = await screen.findByRole('alertdialog');
    expect(confirm).toHaveTextContent('Delete “Newer”?');
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(tracks.names('library')).toContain('Newer');

    await user.click(screen.getByRole('button', { name: 'Delete Newer' }));
    confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Open Newer' })).not.toBeInTheDocument(),
    );
    expect(tracks.names('library')).toEqual(['Older']);

    await goTo(user, 'Create');
    expect(editorText()).toContain('s("bd")');
    expect(screen.getByText('Unsaved track')).toBeVisible();
  });

  it('shows an error with Retry when the list cannot load', async () => {
    let fail = true;
    fakeApi({
      tracks: seeded(),
      trackReplies: {
        'GET /api/tracks/library': () =>
          fail ? json({ error: 'tracks_unavailable' }, 503) : undefined,
      },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp('/library');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Saved tracks are unavailable right now.');
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('list', { name: 'Library tracks' })).toBeVisible();
  });

  it('rejects a list containing a name the API would never produce', async () => {
    fakeApi({ tracks: new FakeTracks({ library: [{ name: 'a &amp; b <!-- c', code: 'x' }] }) });
    // `<` is not a valid name, so the client rejects the list instead of rendering it.
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderApp('/library');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The server sent a response we didn’t understand.',
    );
  });

  it('renders a name with markup-like characters literally', async () => {
    fakeApi({
      tracks: new FakeTracks({ library: [{ name: 'Tom &amp; Jerry’s {beat}', code: 'x' }] }),
    });
    renderApp('/library');
    const list = await screen.findByRole('list', { name: 'Library tracks' });
    expect(within(list).getByText('Tom &amp; Jerry’s {beat}')).toBeVisible();
  });
});

describe('privacy', () => {
  it('after a full flow, stores nothing new in the browser and never sends the filename', async () => {
    const { requests } = fakeApi(succeeded());
    const user = renderApp('/imports');
    await convert(user);
    await screen.findByText(/Saved to Imports as/);
    await user.click(screen.getByRole('button', { name: 'Open in Create' }));
    await opened('setcpm(120/4)');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }),
    );
    await screen.findByText(/Saved to Library as/);

    const allowed = new Set<string>(Object.values(STORAGE_KEYS));
    for (let i = 0; i < localStorage.length; i++) expect(allowed).toContain(localStorage.key(i));
    expect(sessionStorage.length).toBe(0);
    for (const r of requests) {
      expect(`${r.url} ${String(r.body ?? '')}`).not.toContain('Secret');
    }
  });
});

describe('savedAgo', () => {
  const now = Date.parse('2026-11-18T12:00:00Z');
  it('reads naturally', () => {
    expect(savedAgo('2026-11-18T11:59:50Z', now)).toMatch(/now/);
    expect(savedAgo('2026-11-18T11:55:00Z', now)).toMatch(/5 minutes ago/);
    expect(savedAgo('2026-11-18T09:00:00Z', now)).toMatch(/3 hours ago/);
    expect(savedAgo('2026-11-17T12:00:00Z', now)).toMatch(/yesterday/);
    expect(savedAgo('2026-10-01T12:00:00Z', now)).toMatch(/2026/);
  });
});
