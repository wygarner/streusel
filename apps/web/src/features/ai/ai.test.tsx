import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { CHANGED_FILE_MARK } from '@streusel/prompts';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import {
  anthropicStream,
  FAST,
  fakeApi,
  FakeTracks,
  job,
  json,
  RESULT,
  type Recorded,
} from '../../test/fake-api';
import { GENERATION_MESSAGES } from './generate';

const KEY = 'sk-ant-TEST-SENTINEL-KEY-0001';
const PROMPT = 'PROMPT-SENTINEL add a dub techno groove';
const FILE = 'setcps(118/60/4)\n\n// COMPLETION-SENTINEL\nstack(\n  s("bd*4"),\n)\n';
const REPLY = `REPLY-SENTINEL Added a four-on-the-floor kick.\n<file>\n${FILE}</file>`;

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
const setDoc = (text: string) =>
  act(() => view().dispatch({ changes: { from: 0, to: view().state.doc.length, insert: text } }));
const conversation = () => screen.queryByRole('log', { name: 'Conversation' });

async function saveKey(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Anthropic API key'), KEY);
  await user.click(screen.getByRole('button', { name: 'Save key' }));
}

async function send(user: ReturnType<typeof userEvent.setup>, message = PROMPT) {
  await user.type(screen.getByLabelText('Message'), message);
  await user.click(screen.getByRole('button', { name: 'Send' }));
}

/** Provider replies in order; the last repeats. */
function replies(...list: ((init?: RequestInit) => Response)[]) {
  let n = 0;
  return (init?: RequestInit) => list[Math.min(n++, list.length - 1)]!(init);
}

const providerBodies = (requests: Recorded[]) =>
  requests
    .filter((r) => r.url.startsWith('https://api.anthropic.com/'))
    .map(
      (r) =>
        JSON.parse(r.body as string) as {
          system: string;
          messages: { role: string; content: { text: string }[] }[];
        },
    );

/** A stream that sends a partial file and then waits until it is aborted, like a real fetch. */
function hangingStream(partial: string) {
  return (init?: RequestInit) => {
    const enc = new TextEncoder();
    const ev = (type: string, data: object) =>
      enc.encode(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(
          ev('message_start', {
            message: {
              id: 'msg_hang',
              type: 'message',
              role: 'assistant',
              model: 'claude-opus-5-5',
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: 1, output_tokens: 1 },
            },
          }),
        );
        c.enqueue(
          ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
        );
        c.enqueue(
          ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: partial } }),
        );
        init?.signal?.addEventListener('abort', () =>
          c.error(new DOMException('The operation was aborted.', 'AbortError')),
        );
      },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
}

function serialize(r: Recorded): string {
  const headers = [...r.headers].map(([k, v]) => `${k}: ${v}`).join('\n');
  let body = '';
  if (typeof r.body === 'string') body = r.body;
  else if (r.body instanceof FormData) {
    for (const [k, v] of r.body) body += `${k}=${typeof v === 'string' ? v : `[file ${v.name}]`}\n`;
  }
  return `${r.method} ${r.url}\n${headers}\n${body}`;
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AI key settings', () => {
  it('saves the key only in this browser and clears it', async () => {
    fakeApi({});
    const user = renderApp();
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
    await saveKey(user);
    expect(localStorage.getItem('streusel.anthropicKey')).toBe(KEY);
    expect(document.body.textContent).not.toContain(KEY);
    expect(screen.getByLabelText('Message')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear key' }));
    expect(localStorage.getItem('streusel.anthropicKey')).toBeNull();
    expect(screen.getByLabelText('Anthropic API key')).toBeInTheDocument();
  });
});

describe('chat', () => {
  it('streams a changed file into the editor as one undo step, without playing it', async () => {
    const { requests } = fakeApi({
      anthropic: anthropicStream([REPLY.slice(0, 40), REPLY.slice(40, 90), REPLY.slice(90)]),
    });
    const user = renderApp();
    const player = (screen.getByTitle('Pattern player') as HTMLIFrameElement).contentWindow!;
    const posted = vi.spyOn(player, 'postMessage');
    setDoc('s("hh*8")');
    await saveKey(user);
    await send(user);

    const log = await screen.findByRole('log', { name: 'Conversation' });
    await within(log).findByText('Changed the file');
    expect(log).toHaveTextContent('REPLY-SENTINEL Added a four-on-the-floor kick.');
    expect(log).not.toHaveTextContent('<file>');
    expect(doc()).toBe(FILE);
    expect(posted).not.toHaveBeenCalled(); // never plays

    view().focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(doc()).toBe('s("hh*8")');

    const call = requests.find((r) => r.url.startsWith('https://api.anthropic.com/'))!;
    expect(call.url).toBe('https://api.anthropic.com/v1/messages');
    expect(call.headers.get('authorization')).toContain(KEY);
    expect(call.headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    const [body] = providerBodies(requests);
    expect(body).toMatchObject({ model: 'claude-opus-5-5', stream: true, fallbacks: 'default' });
    expect(body!.system).toContain('<file>');
    expect(body!.messages).toHaveLength(1);
    expect(body!.messages[0]!.content.map((c) => c.text)).toEqual([
      expect.stringContaining('<pattern>\ns("hh*8")\n</pattern>'),
      PROMPT,
    ]);
  });

  it('sends the conversation and the current file, including hand edits, on every turn', async () => {
    const { requests } = fakeApi({
      anthropic: replies(
        anthropicStream([`Here is a beat.\n<file>\n${FILE}</file>`]),
        anthropicStream(['It is 118 BPM.']),
      ),
    });
    const user = renderApp();
    await saveKey(user);
    await send(user, 'write a beat');
    await screen.findByText('Changed the file');
    setDoc(`${FILE}// my own edit\n`);
    await send(user, 'what tempo?');
    await screen.findByText('It is 118 BPM.');

    const [, second] = providerBodies(requests);
    expect(second!.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(second!.messages[0]!.content[0]!.text).toBe('write a beat');
    expect(second!.messages[1]!.content[0]!.text).toBe(`Here is a beat.\n\n${CHANGED_FILE_MARK}`);
    expect(second!.messages[1]!.content[0]!.text).not.toContain('setcps');
    expect(second!.messages[2]!.content[0]!.text).toContain('// my own edit');
    expect(second!.messages[2]!.content[1]!.text).toBe('what tempo?');
  });

  it('a reply without a file leaves the editor untouched', async () => {
    fakeApi({ anthropic: anthropicStream(['It runs at 120 BPM. Try:\n```js\nsetcps(1)\n```']) });
    const user = renderApp();
    const before = doc();
    await saveKey(user);
    await send(user, 'what tempo?');
    await screen.findByText(/It runs at 120 BPM/);
    expect(doc()).toBe(before);
    expect(screen.queryByText('Changed the file')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revert this change' })).not.toBeInTheDocument();
  });

  it('Revert puts the file back, and is offered only until the user edits by hand', async () => {
    fakeApi({ anthropic: anthropicStream([REPLY]) });
    const user = renderApp();
    setDoc('original');
    await saveKey(user);
    await send(user);
    await user.click(await screen.findByRole('button', { name: 'Revert this change' }));
    expect(doc()).toBe('original');
    expect(screen.queryByRole('button', { name: 'Revert this change' })).not.toBeInTheDocument();

    await send(user);
    await screen.findByRole('button', { name: 'Revert this change' });
    setDoc(`${FILE}// hand edit`);
    expect(screen.queryByRole('button', { name: 'Revert this change' })).not.toBeInTheDocument();
  });

  it('the editor is read-only while a reply streams; Stop restores the file and keeps the chat', async () => {
    fakeApi({ anthropic: hangingStream('Working on it.\n<file>\nsetcps(1)\ns("half') });
    const user = renderApp();
    setDoc('before');
    await saveKey(user);
    await send(user);
    await waitFor(() => expect(doc()).toContain('s("half'));
    expect(view().state.facet(EditorState.readOnly)).toBe(true);
    expect(screen.getByRole('button', { name: 'Stop reply' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Stop reply' }));
    await screen.findByText('Stopped. The file is unchanged.');
    expect(doc()).toBe('before');
    expect(view().state.facet(EditorState.readOnly)).toBe(false);
    expect(conversation()).toHaveTextContent(PROMPT);
  });

  it.each([
    ['refusal', anthropicStream(['I can’t help'], 'refusal'), GENERATION_MESSAGES.refusal],
    [
      'auth',
      () => json({ type: 'error', error: { type: 'authentication_error', message: 'x' } }, 401),
      GENERATION_MESSAGES.auth,
    ],
    [
      'rate limit',
      () =>
        new Response(
          JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'x' } }),
          {
            status: 429,
            headers: { 'content-type': 'application/json', 'x-should-retry': 'false' },
          },
        ),
      GENERATION_MESSAGES.rate_limit,
    ],
  ])('shows a plain message on %s; the file and the question stay', async (_name, reply, text) => {
    fakeApi({ anthropic: reply });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp();
    setDoc('unchanged');
    await saveKey(user);
    await send(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(doc()).toBe('unchanged');
    expect(conversation()).toHaveTextContent(PROMPT);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('PROMPT-SENTINEL');
    expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY);
  });

  it('says when the reply was cut off', async () => {
    fakeApi({ anthropic: anthropicStream([`Here.\n<file>\n${FILE}`], 'max_tokens') });
    const user = renderApp();
    await saveKey(user);
    await send(user);
    expect(await screen.findByText(/cut off/)).toBeInTheDocument();
    expect(doc()).toBe(FILE);
  });

  it('Enter sends and Shift+Enter adds a new line', async () => {
    const { requests } = fakeApi({ anthropic: anthropicStream(['Ok.']) });
    const user = renderApp();
    await saveKey(user);
    await user.type(
      screen.getByLabelText('Message'),
      'line one{Shift>}{Enter}{/Shift}line two{Enter}',
    );
    await screen.findByText('Ok.');
    const [body] = providerBodies(requests);
    expect(body!.messages[0]!.content[1]!.text).toBe('line one\nline two');
    expect(screen.getByLabelText('Message')).toHaveValue('');
  });

  it('Clear chat, New and Open each clear the conversation', async () => {
    fakeApi({
      anthropic: anthropicStream(['Ok.']),
      tracks: new FakeTracks({ library: [{ name: 'Other', code: 's("cp")' }] }),
    });
    const user = renderApp();
    await saveKey(user);

    await send(user);
    await screen.findByText('Ok.');
    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    expect(conversation()).not.toBeInTheDocument();

    await send(user);
    await screen.findByText('Ok.');
    await user.click(screen.getByRole('button', { name: 'New' }));
    const discard = screen.queryByRole('alertdialog');
    if (discard) await user.click(within(discard).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(conversation()).not.toBeInTheDocument());

    await send(user);
    await screen.findByText('Ok.');
    await user.click(screen.getByRole('tab', { name: 'Tracks' }));
    await user.click(await screen.findByRole('button', { name: 'Open Other' }));
    const confirm = screen.queryByRole('alertdialog');
    if (confirm) await user.click(within(confirm).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(doc()).toBe('s("cp")'));
    await user.click(screen.getByRole('tab', { name: 'Chat' }));
    expect(conversation()).not.toBeInTheDocument();
  });

  it('opening a track while a reply streams loads that track, untouched by the reply', async () => {
    fakeApi({
      anthropic: hangingStream('Working.\n<file>\npartial'),
      tracks: new FakeTracks({ library: [{ name: 'Other', code: 's("cp")' }] }),
    });
    const user = renderApp();
    await saveKey(user);
    await send(user);
    await waitFor(() => expect(doc()).toContain('partial'));
    await user.click(screen.getByRole('tab', { name: 'Tracks' }));
    await user.click(await screen.findByRole('button', { name: 'Open Other' }));
    const confirm = screen.queryByRole('alertdialog');
    if (confirm) await user.click(within(confirm).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(doc()).toBe('s("cp")'));
    expect(view().state.facet(EditorState.readOnly)).toBe(false);
    await new Promise((r) => setTimeout(r, 20));
    expect(doc()).toBe('s("cp")');
  });

  it('stores nothing but the key: no conversation in browser storage', async () => {
    fakeApi({ anthropic: anthropicStream([REPLY]) });
    const user = renderApp();
    await saveKey(user);
    await send(user);
    await screen.findByText('Changed the file');
    expect(Object.keys(localStorage)).toEqual(['streusel.anthropicKey']);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('key isolation (issue #8 done-when)', () => {
  it('the key, messages and replies never reach the Streusel API, and the key and messages never reach the player', async () => {
    const { requests } = fakeApi({
      anthropic: anthropicStream([REPLY]),
      polls: [json(job({ status: 'succeeded', result: RESULT }))],
    });
    const user = renderApp();
    const frame = screen.getByTitle('Pattern player') as HTMLIFrameElement;
    const player = frame.contentWindow!;
    const posted = vi.spyOn(player, 'postMessage');
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { v: 1, type: 'ready' },
          origin: 'null',
          source: player,
        }),
      );
    });

    await saveKey(user);
    await send(user);
    await screen.findByText('Changed the file');
    await user.click(screen.getByRole('button', { name: 'Play' }));

    // A conversion afterwards (on Imports, #40), so the Streusel API is exercised with the key in
    // storage. Its auto-save sends only the conversion's code, never the AI's.
    await user.click(screen.getAllByRole('link', { name: 'Imports' })[0]!);
    await user.upload(
      screen.getByLabelText('Audio file'),
      new File([new Uint8Array([1])], 'a.wav', { type: 'audio/wav' }),
    );
    await user.click(screen.getByRole('button', { name: 'Convert' }));
    await screen.findByText(/Saved to Imports as/);

    const streusel = requests.filter((r) => r.url.startsWith('/api'));
    const provider = requests.filter((r) => r.url.startsWith('https://api.anthropic.com/'));
    expect(streusel.length).toBeGreaterThanOrEqual(2);
    expect(provider).toHaveLength(1);
    for (const r of streusel) {
      const text = serialize(r);
      expect(text).not.toContain(KEY);
      expect(text).not.toContain('PROMPT-SENTINEL');
      expect(text).not.toContain('REPLY-SENTINEL');
      expect(text).not.toContain('COMPLETION-SENTINEL');
    }
    expect(provider[0]!.headers.get('authorization')).toContain(KEY);
    expect(String(provider[0]!.body)).not.toContain(KEY);

    expect(posted).toHaveBeenCalled();
    for (const [message] of posted.mock.calls) {
      const text = JSON.stringify(message);
      expect(text).not.toContain(KEY);
      expect(text).not.toContain('PROMPT-SENTINEL');
      expect(text).not.toContain('REPLY-SENTINEL');
      expect(['evaluate', 'stop']).toContain((message as { type: string }).type);
    }
    for (const r of requests) {
      expect(r.url.startsWith('/api/') || r.url.startsWith('https://api.anthropic.com/')).toBe(
        true,
      );
    }
    expect(within(document.body).queryByText(KEY)).toBeNull();
  });
});
