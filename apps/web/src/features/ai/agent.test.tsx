// The Create agent in the app (#54 PR 4, task brief subtask 21): read-only lookups through the same
// requests the panel tabs make, activity lines, Stop and failures, the trusted sound catalogue, and the
// privacy rules (product AC 2, 6, 8–10, 18).
import { EditorView } from '@codemirror/view';
import type { AiMessagesRequest, AiStreamEvent, AiToolName } from '@streusel/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import {
  FAST,
  fakeApi,
  FakeTracks,
  finalMessage,
  ndjson,
  rawStream,
  type Recorded,
} from '../../test/fake-api';

const MESSAGE = 'MESSAGE-SENTINEL use the bassline from my track Night drive';
const BASS = 'note("<BASS-SENTINEL a1 e2>").s("sawtooth")';
const FINAL =
  'REPLY-SENTINEL The Night drive bassline outlines a repeating root-and-fifth motion. Listen for how its stable register anchors the track, then try adapting that contour in your own phrase.';

function renderApp() {
  window.history.replaceState(null, '', '/create');
  const user = userEvent.setup();
  render(<App sourceUrl="https://example.org/src" timings={FAST} />);
  return user;
}

const doc = () =>
  EditorView.findFromDOM(
    screen.getByTestId('code-editor').querySelector<HTMLElement>('.cm-editor')!,
  )!.state.doc.toString();

async function send(user: ReturnType<typeof userEvent.setup>, message = MESSAGE) {
  await user.type(await screen.findByLabelText('Message'), message);
  await user.click(screen.getByRole('button', { name: 'Send' }));
}

let callId = 0;
/** A provider turn that asks for one lookup. */
const toolCall = (name: AiToolName, input: Record<string, string>) => () =>
  rawStream(
    ndjson([
      {
        type: 'message',
        content: [{ type: 'tool_use', id: `toolu_${++callId}`, name, input }],
        stopReason: 'tool_use',
        usage: { inputTokens: 10, outputTokens: 5 },
      } satisfies AiStreamEvent,
    ]),
  );
const finalReply =
  (text = FINAL) =>
  () =>
    rawStream(ndjson([{ type: 'text_delta', text }, finalMessage(text)]));

/** AI replies in order; the last repeats. */
function replies(...list: (() => Response)[]) {
  let n = 0;
  return () => list[Math.min(n++, list.length - 1)]!();
}

const aiBodies = (requests: Recorded[]) =>
  requests
    .filter((r) => r.method === 'POST' && r.url === '/api/ai/messages')
    .map((r) => JSON.parse(r.body as string) as AiMessagesRequest);
const lookups = () => screen.queryByRole('list', { name: 'Lookups' });
type Block = { type: string; content?: string; is_error?: boolean };
/** Every content block of a request, user and assistant alike. */
const blocks = (body: AiMessagesRequest): Block[] =>
  body.messages.flatMap((m) => m.content as readonly Block[]);

afterEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Create agent lookups (#54)', () => {
  it('reads a saved track with only the GETs the panel makes and teaches without editing (AC 2, 8–10)', async () => {
    const tracks = new FakeTracks({ library: [{ name: 'Night drive', code: BASS }] });
    const { requests } = fakeApi({
      tracks,
      ai: replies(
        toolCall('list_saved', { section: 'library', query: 'QUERY-SENTINEL night' }),
        toolCall('list_saved', { section: 'library', query: 'night' }),
        toolCall('read_saved', { section: 'library', name: 'Night drive' }),
        finalReply(),
      ),
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const warn = vi.spyOn(console, 'warn');
    const user = renderApp();
    await screen.findByLabelText('Message');
    const frames = [...document.querySelectorAll('iframe')];
    const posts = frames.map((f) => vi.spyOn(f.contentWindow!, 'postMessage'));
    const before = requests.length;
    const codeBefore = doc();

    await send(user);
    await screen.findByText(/REPLY-SENTINEL/);
    expect(doc()).toBe(codeBefore);

    // Activity lines, as text, under the reply.
    const lines = within(lookups()!)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(lines).toEqual([
      'Looked through your tracks “QUERY-SENTINEL night”',
      'Looked through your tracks “night”',
      'Read track: Night drive',
    ]);

    // AC 8 and 10: besides the AI requests to the local API, only GETs of the track list and of a listed
    // track. No request outside /api/, and none carries the message, the reply or the agent's query.
    const turn = requests.slice(before);
    const other = turn.filter((r) => r.url !== '/api/ai/messages');
    expect(other.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET /api/tracks/library',
      'GET /api/tracks/library',
      'GET /api/tracks/library/Night%20drive',
    ]);
    for (const r of turn) {
      expect(r.url.startsWith('/api/')).toBe(true);
      expect(r.url).not.toMatch(/anthropic/);
    }
    for (const r of other) {
      expect(r.body ?? '').toBe('');
      expect(r.url).not.toMatch(/SENTINEL|\?/); // the agent's query is filtered here, never sent
    }
    // AC 2: nothing was written, renamed or deleted.
    expect(turn.some((r) => r.method !== 'GET' && r.url !== '/api/ai/messages')).toBe(false);
    // The track's code went to the model as a tool result, inside the data wrapper.
    const last = aiBodies(requests).at(-1)!;
    const results = blocks(last).filter((b) => b.type === 'tool_result');
    expect(results.at(-1)).toMatchObject({ content: expect.stringContaining('BASS-SENTINEL') });
    expect(last.promptVersion).toBe('v10');

    // AC 9: no browser storage, no message to any player, no logging of content.
    expect(setItem).not.toHaveBeenCalled();
    for (const post of posts) expect(post).not.toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/SENTINEL|Night drive|night/);
  });

  it('never reads a name that no list returned in this turn (A11)', async () => {
    const tracks = new FakeTracks({ library: [{ name: 'Night drive', code: BASS }] });
    const { requests } = fakeApi({
      tracks,
      ai: replies(
        toolCall('read_saved', { section: 'library', name: 'Night drive' }),
        finalReply('No file.'),
      ),
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp();
    await screen.findByLabelText('Message');
    const before = requests.length;
    await send(user);
    await screen.findByText('No file.');
    expect(requests.slice(before).some((r) => r.url.startsWith('/api/tracks'))).toBe(false);
    const last = aiBodies(requests).at(-1)!;
    const result = blocks(last).find((b) => b.type === 'tool_result');
    expect(result).toMatchObject({ is_error: true, content: 'not_found' });
  });

  it('a failed song fetch shows a failed line, logs only { tool, kind }, and the turn completes (AC 18)', async () => {
    const { requests } = fakeApi({
      ai: replies(toolCall('read_song', { path: 'E-V-1.js' }), finalReply()),
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp();
    const codeBefore = doc();
    await send(user, 'MESSAGE-SENTINEL write something like E-V-1');
    await screen.findByText(/REPLY-SENTINEL/);
    expect(doc()).toBe(codeBefore);
    const line = within(lookups()!).getByRole('listitem');
    expect(line).toHaveTextContent('Couldn’t reach the example songs');
    expect(line).toHaveAttribute('data-status', 'failed');
    expect(warn).toHaveBeenCalledWith('[streusel] AI lookup failed', {
      tool: 'read_song',
      kind: 'unavailable',
    });
    // The fetch went to the pinned songs path only (the CSP's one extra source).
    const song = requests.find((r) => r.url.includes('strudel-songs-collection'))!;
    expect(song.url).toBe(
      'https://raw.githubusercontent.com/eefano/strudel-songs-collection/04ec3d64a841b82b016a3c228a23a8c8ce81af24/E-V-1.js',
    );
  });

  it('Stop during a lookup leaves the file unchanged and asks the AI nothing more (AC 6)', async () => {
    const tracks = new FakeTracks({ library: [{ name: 'Night drive', code: BASS }] });
    const { requests } = fakeApi({
      tracks,
      ai: replies(
        toolCall('list_saved', { section: 'library' }),
        toolCall('read_saved', { section: 'library', name: 'Night drive' }),
        finalReply(),
      ),
    });
    // The track read never answers, so Stop arrives mid-lookup.
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === '/api/tracks/library/Night%20drive'
        ? new Promise<Response>(() => {})
        : inner(input, init),
    );
    const user = renderApp();
    await screen.findByLabelText('Message');
    const start = doc();
    await send(user);
    await screen.findByText(/Read track: Night drive/);
    const aiCount = aiBodies(requests).length;
    await user.click(screen.getByRole('button', { name: 'Stop reply' }));
    await screen.findByText('Stopped. Your track is unchanged.');
    expect(doc()).toBe(start);
    expect(aiBodies(requests)).toHaveLength(aiCount);
  });
});

describe('search_sounds uses the trusted catalogue only (A10)', () => {
  const catalog = (name: string) => ({
    v: 1,
    type: 'catalog',
    groups: [{ id: 'synths', status: 'ok', entries: [{ name }] }],
  });

  it('mounts the preview-only player, reads its catalogue, and ignores one from Create’s player', async () => {
    const { requests } = fakeApi({
      ai: replies(toolCall('search_sounds', { query: 'saw' }), finalReply('Use sawtooth.')),
    });
    const user = renderApp();
    await screen.findByLabelText('Message');
    expect(document.querySelector('iframe[title="Panel sound player"]')).toBeNull();
    await send(user, 'which saw synth is there?');
    const panel = await waitFor(() => {
      const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Panel sound player"]');
      expect(frame).not.toBeNull();
      return frame!;
    });
    const create = document.querySelector<HTMLIFrameElement>('iframe[title="Pattern player"]')!;
    // A forged catalogue from the frame that runs user code is ignored…
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: catalog('sawFORGED'),
          origin: 'null',
          source: create.contentWindow,
        }),
      );
    });
    // …and the preview-only frame's catalogue is used.
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: catalog('sawtooth'),
          origin: 'null',
          source: panel.contentWindow,
        }),
      );
    });
    await screen.findByText('Use sawtooth.');
    const last = aiBodies(requests).at(-1)!;
    const result = JSON.stringify(blocks(last).find((b) => b.type === 'tool_result'));
    expect(result).toContain('sawtooth');
    expect(result).not.toContain('FORGED');
  });
});
