import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { STORAGE_KEYS } from '../../lib/storage';
import { created, FAST, fakeApi, job, json, RESULT } from '../../test/fake-api';

const SOURCE = 'https://example.org/src';
const SECRET_NAME = 'My Artist - Secret Track.wav';

function renderApp(path = '/') {
  window.history.replaceState(null, '', path);
  const user = userEvent.setup();
  const { unmount } = render(<App sourceUrl={SOURCE} timings={FAST} />);
  return Object.assign(user, { unmount });
}

/** The desktop nav (the phone drawer's nav only exists while it's open). */
const mainNav = () => screen.getAllByRole('navigation', { name: 'Main' })[0]!;
const link = (name: string) => within(mainNav()).getByRole('link', { name });
const heading = () => screen.getByRole('heading', { level: 1 });
// The code only: the editor also holds overlays (minimap labels, the pinned line) drawn a frame later.
const editorText = () =>
  screen.getByTestId('code-editor').querySelector('.cm-content')?.textContent ?? '';

beforeEach(() => {
  fakeApi({});
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('side nav', () => {
  it('lists Library, Imports, Create and Sounds in order, and marks the current page', async () => {
    const user = renderApp('/library');
    const names = within(mainNav())
      .getAllByRole('link')
      .map((a) => a.textContent);
    expect(names).toEqual(['Library', 'Imports', 'Create', 'Sounds']);
    expect(link('Library')).toHaveAttribute('aria-current', 'page');
    expect(link('Create')).not.toHaveAttribute('aria-current');

    await user.click(link('Imports'));
    expect(window.location.pathname).toBe('/imports');
    expect(link('Imports')).toHaveAttribute('aria-current', 'page');
    expect(link('Library')).not.toHaveAttribute('aria-current');
    expect(heading()).toHaveTextContent('Imports');

    await user.click(link('Create'));
    expect(link('Create')).toHaveAttribute('aria-current', 'page');
  });

  it('Create collapses the nav without changing the remembered preference (#46)', async () => {
    const user = renderApp('/library');
    const toggle = () => screen.getByRole('button', { name: 'Side navigation' });
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');

    await user.click(link('Create'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem(STORAGE_KEYS.navCollapsed)).toBeNull();

    // Expanding on Create lasts until the user leaves, and is not stored.
    await user.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(localStorage.getItem(STORAGE_KEYS.navCollapsed)).toBeNull();

    await user.click(link('Sounds'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'true'); // the stored (expanded) preference
    await user.click(link('Create'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'false'); // collapsed again on the next visit
  });

  it('a stored collapsed preference stays collapsed after leaving Create', async () => {
    localStorage.setItem(STORAGE_KEYS.navCollapsed, '1');
    const user = renderApp('/create');
    const toggle = () => screen.getByRole('button', { name: 'Side navigation' });
    await user.click(toggle()); // expand on Create only
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    await user.click(link('Library'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem(STORAGE_KEYS.navCollapsed)).toBe('1');
  });

  it('Create opens with the nav collapsed on reload, Back and Forward', async () => {
    const user = renderApp('/create');
    const toggle = () => screen.getByRole('button', { name: 'Side navigation' });
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    await user.click(link('Library'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 0));
    });
    await waitFor(() => expect(window.location.pathname).toBe('/create'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('collapses to an icon rail that keeps accessible names, and remembers the choice', async () => {
    const user = renderApp('/library');
    const toggle = screen.getByRole('button', { name: 'Side navigation' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('aria-controls', mainNav().id);

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem(STORAGE_KEYS.navCollapsed)).toBe('1');
    for (const name of ['Library', 'Imports', 'Create', 'Sounds'])
      expect(link(name)).toBeInTheDocument();

    // A reload reads the stored preference.
    user.unmount();
    renderApp('/library');
    expect(screen.getByRole('button', { name: 'Side navigation' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('still collapses when storage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const user = renderApp('/library');
    const toggle = screen.getByRole('button', { name: 'Side navigation' });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('leaves modified clicks (new tab, new window) to the browser', () => {
    renderApp('/');
    const event = fireEvent.click(link('Library'), { ctrlKey: true });
    expect(event).toBe(true); // not prevented
    expect(window.location.pathname).toBe('/create');
  });

  it('opens as a drawer on narrow screens and closes after navigating', async () => {
    const user = renderApp('/');
    await user.click(screen.getByRole('button', { name: 'Open navigation' }));
    const drawer = await screen.findByRole('dialog', { name: 'Streusel' });
    await user.click(within(drawer).getByRole('link', { name: 'Library' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname).toBe('/library');
  });

  it('closes the drawer with Escape', async () => {
    const user = renderApp('/');
    await user.click(screen.getByRole('button', { name: 'Open navigation' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('pages and routing', () => {
  it('opens a page from its address and titles it', () => {
    const { unmount } = renderApp('/library');
    expect(heading()).toHaveTextContent('Library');
    expect(document.title).toBe('Library · Streusel');
    unmount();

    renderApp('/sounds');
    expect(heading()).toHaveTextContent('Sounds');
    expect(document.title).toBe('Sounds · Streusel');
    expect(link('Sounds')).toHaveAttribute('aria-current', 'page');
  });

  it('shows Create at / and redirects an unknown address to /create', async () => {
    const { unmount } = renderApp('/');
    expect(heading()).toHaveTextContent('Create');
    expect(window.location.pathname).toBe('/create');
    unmount();

    const before = window.history.length;
    renderApp('/no-such-page');
    await waitFor(() => expect(window.location.pathname).toBe('/create'));
    expect(heading()).toHaveTextContent('Create');
    expect(window.history.length).toBe(before); // replaced: Back doesn't return to the bad address
  });

  it('moves focus to the page heading after navigating, but not on first load', async () => {
    const user = renderApp('/');
    expect(document.activeElement).toBe(document.body);
    await user.click(link('Library'));
    expect(document.activeElement).toBe(heading());
    expect(heading()).toHaveTextContent('Library');
  });

  it('links to the source on every page', async () => {
    const user = renderApp('/');
    for (const page of ['Library', 'Imports', 'Create', 'Sounds']) {
      await user.click(link(page));
      expect(screen.getByRole('link', { name: 'Source code (AGPL-3.0-or-later)' })).toHaveAttribute(
        'href',
        SOURCE,
      );
    }
  });

  it('Library and Imports list their own section only, with empty states', async () => {
    const { requests } = fakeApi({});
    const user = renderApp('/library');
    expect(await screen.findByText('Nothing saved yet')).toBeVisible();
    await user.click(link('Imports'));
    expect(await screen.findByText('Nothing saved yet')).toBeVisible();
    expect(screen.getByText(/Convert an audio file above/)).toBeVisible();
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET /api/tracks/library',
      'GET /api/tracks/imports',
      'GET /api/jobs/status',
    ]);

    await user.click(link('Library'));
    await user.click(await screen.findByRole('link', { name: 'Go to Create' }));
    expect(window.location.pathname).toBe('/create');
    expect(heading()).toHaveTextContent('Create');
  });

  it('keeps the editor and a running conversion across pages, saves it there, and never shows the filename', async () => {
    let finished = false;
    const { tracks } = fakeApi({
      post: created(),
      polls: [
        () =>
          finished
            ? json(job({ status: 'succeeded', result: RESULT }))
            : json(job({ status: 'running', stage: 'separating' })),
      ],
    });
    const user = renderApp('/imports');
    const before = editorText();
    await waitFor(() => expect(screen.getByLabelText('Audio file')).toBeEnabled());
    await user.upload(
      screen.getByLabelText('Audio file'),
      new File([new Uint8Array([1, 2, 3])], SECRET_NAME, { type: 'audio/wav' }),
    );
    await user.click(screen.getByRole('button', { name: 'Convert' }));
    await screen.findByText('Separating stems');

    // Leave while the job is running; it finishes, and is saved, while the user is elsewhere.
    await user.click(link('Library'));
    finished = true;
    await waitFor(() => expect(tracks.names('imports')).toHaveLength(1));
    expect(tracks.names('imports')[0]).not.toContain('Secret');
    expect(document.body.textContent).not.toContain(SECRET_NAME);
    expect(JSON.stringify({ ...localStorage })).not.toContain(SECRET_NAME);
    expect(editorText()).toBe(before);

    await user.click(link('Imports'));
    expect(screen.getByText(/Saved to Imports as/)).toBeVisible();
    expect(await screen.findByRole('list', { name: 'Imported tracks' })).toHaveTextContent('New');
  });

  it('stops playback once when leaving Create, and keeps the same sandboxed player', async () => {
    const user = renderApp('/');
    const frame = screen.getByTitle('Pattern player') as HTMLIFrameElement;
    const posted = vi.spyOn(frame.contentWindow!, 'postMessage');

    await user.click(link('Library'));
    await user.click(link('Imports'));
    await user.click(link('Create'));

    const stops = posted.mock.calls.filter(([msg]) => (msg as { type?: string }).type === 'stop');
    expect(stops).toHaveLength(1);
    expect(posted).toHaveBeenCalledTimes(1); // nothing but that stop was sent
    expect(screen.getByTitle('Pattern player')).toBe(frame); // never re-created
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
  });

  it('loads the Sounds player only on the first visit, keeps it, and stops it on leaving', async () => {
    const user = renderApp('/');
    expect(screen.queryByTitle('Sound preview player')).not.toBeInTheDocument();

    await user.click(link('Sounds'));
    const frame = screen.getByTitle('Sound preview player') as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('src')).toBe('/player.html');
    const posted = vi.spyOn(frame.contentWindow!, 'postMessage');

    await user.click(link('Create'));
    await user.click(link('Sounds'));
    expect(screen.getByTitle('Sound preview player')).toBe(frame); // kept, not reloaded
    expect(posted.mock.calls.map(([msg]) => msg)).toEqual([{ v: 1, type: 'stop' }]);
  });
});
