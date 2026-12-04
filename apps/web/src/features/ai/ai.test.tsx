import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { CHANGED_FILE_MARK, NOT_APPLIED_MARK } from '@streusel/prompts';
import { AiMessagesRequest } from '@streusel/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import {
  aiStream,
  FAST,
  fakeApi,
  FakeTracks,
  finalMessage,
  hangingAiStream,
  job,
  json,
  ndjson,
  rawStream,
  RESULT,
  type Recorded,
} from '../../test/fake-api';
import { GENERATION_MESSAGES } from './generate';

const OLD_KEY = 'sk-ant-TEST-SENTINEL-KEY-0001';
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

async function send(user: ReturnType<typeof userEvent.setup>, message = PROMPT) {
  await user.type(await screen.findByLabelText('Message'), message);
  await user.click(screen.getByRole('button', { name: 'Send' }));
}

/** AI replies in order; the last repeats. */
function replies(...list: ((init?: RequestInit) => Response)[]) {
  let n = 0;
  return (init?: RequestInit) => list[Math.min(n++, list.length - 1)]!(init);
}

const aiCalls = (requests: Recorded[]) =>
  requests.filter((r) => r.method === 'POST' && r.url === '/api/ai/messages');
const aiBodies = (requests: Recorded[]) =>
  aiCalls(requests).map((r) => JSON.parse(r.body as string) as AiMessagesRequest);
const texts = (body: AiMessagesRequest, i: number) =>
  body.messages[i]!.content.map((c) => (c.type === 'text' ? c.text : ''));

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
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AI availability (#57)', () => {
  it('has no key form; with the server configured, the chat is ready', async () => {
    const { requests } = fakeApi({});
    renderApp();
    expect(await screen.findByLabelText('Message')).toBeInTheDocument();
    expect(screen.queryByLabelText(/api key/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\bkey\b/i })).not.toBeInTheDocument();
    expect(screen.getByText(/go through your Streusel server to Anthropic/)).toBeInTheDocument();
    expect(requests.some((r) => r.method === 'GET' && r.url === '/api/ai/status')).toBe(true);
  });

  it('without a server key, explains the server setup and makes no AI request', async () => {
    const { requests } = fakeApi({ aiStatus: json({ configured: false }) });
    renderApp();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('ANTHROPIC_API_KEY');
    expect(alert).toHaveTextContent('restart Streusel');
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.queryByText(/sk-ant/)).toBeNull();
    expect(aiCalls(requests)).toHaveLength(0);
  });

  it('after the operator sets the key and restarts, Check again makes Chat ready without a reload', async () => {
    let configured = false;
    const { requests } = fakeApi({ aiStatus: () => json({ configured }) });
    const user = renderApp();
    expect(await screen.findByRole('alert')).toHaveTextContent('ANTHROPIC_API_KEY');
    configured = true;
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByLabelText('Message')).toBeInTheDocument();
    expect(requests.filter((r) => r.url === '/api/ai/status')).toHaveLength(2);
    expect(aiCalls(requests)).toHaveLength(0);
  });

  it('when the status check fails, offers to try again', async () => {
    let up = false;
    fakeApi({
      aiStatus: () => (up ? json({ configured: true }) : new TypeError('Failed to fetch')),
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp();
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t check');
    up = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Message')).toBeInTheDocument();
  });

  it('checks the server only once Create is showing', async () => {
    const { requests } = fakeApi({});
    const user = renderApp('/sounds');
    await screen.findByRole('heading', { name: 'Sounds' });
    const status = () => requests.filter((r) => r.url === '/api/ai/status');
    expect(status()).toHaveLength(0);
    await user.click(screen.getAllByRole('link', { name: 'Create' })[0]!);
    expect(await screen.findByLabelText('Message')).toBeInTheDocument();
    expect(status()).toHaveLength(1);
  });

  it('removes a browser-held key left by an earlier version', async () => {
    localStorage.setItem('streusel.anthropicKey', OLD_KEY);
    fakeApi({});
    renderApp();
    await screen.findByLabelText('Message');
    expect(localStorage.getItem('streusel.anthropicKey')).toBeNull();
  });
});

describe('chat', () => {
  it('streams a changed file into the editor as one undo step, without playing it', async () => {
    const { requests } = fakeApi({
      ai: aiStream([REPLY.slice(0, 40), REPLY.slice(40, 90), REPLY.slice(90)]),
    });
    const user = renderApp();
    const player = (screen.getByTitle('Pattern player') as HTMLIFrameElement).contentWindow!;
    const posted = vi.spyOn(player, 'postMessage');
    setDoc('s("hh*8")');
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

    // A typed envelope to the local API: no key, model, system prompt or provider setting.
    const [call] = aiCalls(requests);
    expect(call!.headers.get('content-type')).toBe('application/json');
    expect(call!.headers.get('authorization')).toBeNull();
    expect(call!.headers.get('x-api-key')).toBeNull();
    const [body] = aiBodies(requests);
    expect(AiMessagesRequest.safeParse(body).success).toBe(true);
    expect(Object.keys(body!).sort()).toEqual(['messages', 'promptVersion']);
    expect(body!.promptVersion).toBe('v10'); // the Create agent with the standard clip form (#54, #68, #84, #171, #180, #192, #221)
    expect(body!.messages).toHaveLength(1);
    expect(texts(body!, 0)).toEqual([
      expect.stringContaining('<pattern>\ns("hh*8")\n</pattern>'),
      PROMPT,
    ]);
  });

  describe('targeted edits (#171)', () => {
    const BEFORE = 'setcps(1)\n\nstack(\n  s("bd*4"),\n  s("hh*8"),\n)\n';
    const AFTER = BEFORE.replace('hh*8', 'hh*16');
    const block = (old: string, next: string) =>
      `<edit>\n<old>\n${old}\n</old>\n<new>\n${next}\n</new>\n</edit>`;
    const GOOD = `Busier hats.\n${block('  s("hh*8"),', '  s("hh*16"),')}`;
    const BAD = `Wrong place.\n${block('  s("EDIT-SENTINEL"),', '  s("x"),')}`;

    async function start(...list: ((init?: RequestInit) => Response)[]) {
      const { requests } = fakeApi({ ai: replies(...list) });
      const user = renderApp();
      await screen.findByLabelText('Message');
      setDoc(BEFORE);
      return { requests, user };
    }

    it('touches only the changed text, keeps the cursor, and is one undo step', async () => {
      const { user } = await start(aiStream([GOOD.slice(0, 20), GOOD.slice(20)]));
      const cursor = BEFORE.indexOf('bd*4');
      act(() => view().dispatch({ selection: { anchor: cursor } }));
      const setState = vi.spyOn(EditorView.prototype, 'setState');
      await send(user);
      await screen.findByText('Changed the file');
      expect(doc()).toBe(AFTER);
      expect(view().state.selection.main.head).toBe(cursor);
      expect(setState).not.toHaveBeenCalled(); // the editor isn't rebuilt
      expect(view().state.facet(EditorState.readOnly)).toBe(false);
      expect(conversation()).toHaveTextContent('Busier hats.');
      expect(conversation()).not.toHaveTextContent('<edit>');

      view().focus();
      await user.keyboard('{Control>}z{/Control}');
      expect(doc()).toBe(BEFORE);
    });

    describe('change marks, chips and explanations (#180)', () => {
      const LABELLED = `Busier hats: \`s("hh*16")\` plays 16 per cycle.\n${block('  s("hh*8"),', '  s("hh*16"),').replace('<edit>', '<edit label="LABEL-SENTINEL hats">')}`;
      const changedLines = () => document.querySelectorAll('.cm-ai-changed-line').length;
      const bar = () => document.querySelector('.cm-ai-bar');
      const chip = () => screen.getByRole('button', { name: /^Show change: L5/ });

      it('marks the change, explains it with code and offers a chip, without moving the cursor', async () => {
        const { user, requests } = await start(aiStream([LABELLED]), aiStream(['Ok.']));
        act(() => view().dispatch({ selection: { anchor: 0 } }));
        await send(user);
        await screen.findByText('Changed the file');
        expect(doc()).toBe(AFTER);
        expect(view().state.selection.main.head).toBe(0);
        expect(changedLines()).toBe(1);
        expect(document.querySelector('.cm-ai-changed')).toHaveTextContent('16');
        expect(bar()).toHaveTextContent('1 change');
        expect(conversation()!.querySelector('code')).toHaveTextContent('s("hh*16")');
        expect(chip()).toHaveTextContent('L5 · LABEL-SENTINEL hats');

        await user.click(chip());
        expect(view().state.selection.main.head).toBe(AFTER.indexOf('16'));

        // Labels and marks are never sent back to the model.
        await send(user, 'next');
        await screen.findByText('Ok.');
        expect(JSON.stringify(aiBodies(requests)[1])).not.toContain('LABEL-SENTINEL');
      });

      it('marks never add an undo step or change the unsaved state', async () => {
        const { user } = await start(aiStream([LABELLED]));
        await send(user);
        await screen.findByText('Changed the file');
        await user.click(screen.getByRole('button', { name: 'Dismiss change marks' }));
        expect(changedLines()).toBe(0);
        expect(bar()).toBeNull();
        view().focus();
        await user.keyboard('{Control>}z{/Control}');
        expect(doc()).toBe(BEFORE); // dismissing was not an undo step; the AI change was
      });

      it('an edit inside the change clears its mark and disables its chip', async () => {
        const { user } = await start(aiStream([LABELLED]));
        await send(user);
        await screen.findByText('Changed the file');
        const at = AFTER.indexOf('16');
        act(() => view().dispatch({ changes: { from: at, to: at + 2, insert: '12' } }));
        expect(changedLines()).toBe(0);
        expect(
          screen.getByRole('button', { name: /^Change no longer in the file: L5/ }),
        ).toBeDisabled();
      });

      it('undo of the AI change and Revert clear the marks', async () => {
        const { user } = await start(aiStream([LABELLED]), aiStream([LABELLED]));
        await send(user);
        await screen.findByText('Changed the file');
        view().focus();
        await user.keyboard('{Control>}z{/Control}');
        expect(changedLines()).toBe(0);
        await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
        expect(changedLines()).toBe(0); // redo doesn't bring them back

        setDoc(BEFORE);
        await send(user, 'again');
        await screen.findByRole('button', { name: 'Revert this change' });
        expect(changedLines()).toBe(1);
        await user.click(screen.getByRole('button', { name: 'Revert this change' }));
        expect(changedLines()).toBe(0);
      });

      it('Clear chat clears the marks', async () => {
        const { user } = await start(aiStream([LABELLED]));
        await send(user);
        await screen.findByText('Changed the file');
        await user.click(screen.getByRole('button', { name: 'Clear chat' }));
        expect(changedLines()).toBe(0);
        expect(doc()).toBe(AFTER);
      });

      it('a change that is not made shows no marks or chips', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { user } = await start(aiStream([BAD]), aiStream([BAD]));
        await send(user);
        await screen.findByText(/didn’t match the file/);
        expect(changedLines()).toBe(0);
        expect(bar()).toBeNull();
        expect(screen.queryByRole('list', { name: 'Changes in the file' })).toBeNull();
      });

      it('a whole new file gets no marks', async () => {
        const { user } = await start(aiStream([REPLY]));
        setDoc('');
        await send(user);
        await screen.findByText('Changed the file');
        expect(changedLines()).toBe(0);
        expect(bar()).toBeNull();
      });

      it('never renders markup from a reply', async () => {
        const evil = `<img src=x onerror="alert(1)"> [x](javascript:alert(1)) <script>alert(1)</script>\n${block('  s("hh*8"),', '  s("hh*16"),')}`;
        const { user } = await start(aiStream([evil]));
        await send(user);
        await screen.findByText('Changed the file');
        const log = conversation()!;
        expect(log.querySelector('img, script')).toBeNull();
        expect(log.querySelector('a')).toBeNull();
        expect(log).toHaveTextContent('<script>alert(1)</script>');
      });
    });

    it('Revert puts the file back', async () => {
      const { user } = await start(aiStream([GOOD]));
      await send(user);
      await user.click(await screen.findByRole('button', { name: 'Revert this change' }));
      expect(doc()).toBe(BEFORE);
    });

    it('edits that do not match are corrected once, showing only the new reply', async () => {
      const { user, requests } = await start(aiStream([BAD]), aiStream([GOOD]));
      await send(user);
      await screen.findByText('Changed the file');
      expect(doc()).toBe(AFTER);
      expect(conversation()).not.toHaveTextContent('Wrong place.');
      expect(aiCalls(requests)).toHaveLength(2);
      const second = aiBodies(requests)[1]!;
      expect(AiMessagesRequest.safeParse(second).success).toBe(true);
      expect(texts(second, 2)[0]).toContain('is not in the file');
    });

    it('when the correction fails too, the file is unchanged and the chat and model are told', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { user, requests } = await start(aiStream([BAD]), aiStream([BAD]), aiStream(['Ok.']));
      await send(user);
      await screen.findByText(/didn’t match the file/);
      expect(doc()).toBe(BEFORE);
      expect(view().state.facet(EditorState.readOnly)).toBe(false);
      expect(screen.queryByText('Changed the file')).not.toBeInTheDocument();
      expect(aiCalls(requests)).toHaveLength(2);
      expect(warn).toHaveBeenCalledWith('[streusel] AI edits not applied', {
        kinds: ['not_found'],
      });
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/SENTINEL/);

      await send(user, 'again');
      await screen.findByText('Ok.');
      expect(texts(aiBodies(requests)[2]!, 1)[0]).toContain(NOT_APPLIED_MARK);
    });

    it.each([
      ['inside an edit', `${GOOD}\n<edit>\n<old>\nsetcps`],
      ['after an edit', GOOD],
    ])('a reply cut off %s changes nothing and says so', async (_name, reply) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { user } = await start(aiStream([reply], 'max_tokens'));
      await send(user);
      await screen.findByText(/cut off, so its change wasn’t made/);
      expect(doc()).toBe(BEFORE);
      expect(screen.queryByText('Changed the file')).not.toBeInTheDocument();
    });

    it('is read-only once an edit starts, and Stop changes nothing', async () => {
      const { user } = await start(hangingAiStream(`${GOOD}\n<edit>`));
      await send(user);
      await waitFor(() => expect(view().state.facet(EditorState.readOnly)).toBe(true));
      expect(doc()).toBe(BEFORE);
      await user.click(screen.getByRole('button', { name: 'Stop reply' }));
      await screen.findByText('Stopped. The file is unchanged.');
      expect(doc()).toBe(BEFORE);
      expect(view().state.facet(EditorState.readOnly)).toBe(false);
    });
  });

  it('handles lines and multi-byte characters split across chunks', async () => {
    const reply = `Grüße 🎛️ ok.\n<file>\n// ünïcödé 🎶\ns("bd")\n</file>`;
    fakeApi({ ai: aiStream([reply.slice(0, 7), reply.slice(7)], 'end_turn', { split: 1 }) });
    const user = renderApp();
    await send(user);
    await screen.findByText('Changed the file');
    expect(conversation()).toHaveTextContent('Grüße 🎛️ ok.');
    expect(doc()).toBe('// ünïcödé 🎶\ns("bd")\n');
  });

  it('sends the conversation and the current file, including hand edits, on every turn', async () => {
    const { requests } = fakeApi({
      ai: replies(
        aiStream([`Here is a beat.\n<file>\n${FILE}</file>`]),
        aiStream(['It is 118 BPM.']),
      ),
    });
    const user = renderApp();
    await send(user, 'write a beat');
    await screen.findByText('Changed the file');
    setDoc(`${FILE}// my own edit\n`);
    await send(user, 'what tempo?');
    await screen.findByText('It is 118 BPM.');

    const [, second] = aiBodies(requests);
    expect(second!.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(texts(second!, 0)[0]).toBe('write a beat');
    expect(texts(second!, 1)[0]).toBe(`Here is a beat.\n\n${CHANGED_FILE_MARK}`);
    expect(texts(second!, 1)[0]).not.toContain('setcps');
    expect(texts(second!, 2)[0]).toContain('// my own edit');
    expect(texts(second!, 2)[1]).toBe('what tempo?');
  });

  it('a reply without a file leaves the editor untouched', async () => {
    fakeApi({ ai: aiStream(['It runs at 120 BPM. Try:\n```js\nsetcps(1)\n```']) });
    const user = renderApp();
    const before = doc();
    await send(user, 'what tempo?');
    await screen.findByText(/It runs at 120 BPM/);
    expect(doc()).toBe(before);
    expect(screen.queryByText('Changed the file')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revert this change' })).not.toBeInTheDocument();
  });

  it('Revert puts the file back, and is offered only until the user edits by hand', async () => {
    fakeApi({ ai: aiStream([REPLY]) });
    const user = renderApp();
    await screen.findByLabelText('Message');
    setDoc('original');
    await send(user);
    await user.click(await screen.findByRole('button', { name: 'Revert this change' }));
    expect(doc()).toBe('original');
    expect(screen.queryByRole('button', { name: 'Revert this change' })).not.toBeInTheDocument();

    await send(user);
    await screen.findByRole('button', { name: 'Revert this change' });
    setDoc(`${FILE}// hand edit`);
    expect(screen.queryByRole('button', { name: 'Revert this change' })).not.toBeInTheDocument();
  });

  it('the editor is read-only while a reply streams; Stop aborts the request and restores the file', async () => {
    let signal: AbortSignal | undefined;
    const hanging = hangingAiStream('Working on it.\n<file>\nsetcps(1)\ns("half');
    fakeApi({
      ai: (init) => {
        signal = init?.signal ?? undefined;
        return hanging(init);
      },
    });
    const user = renderApp();
    await screen.findByLabelText('Message');
    setDoc('before');
    await send(user);
    await waitFor(() => expect(doc()).toContain('s("half'));
    expect(view().state.facet(EditorState.readOnly)).toBe(true);
    expect(signal?.aborted).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Stop reply' }));
    await screen.findByText('Stopped. The file is unchanged.');
    expect(signal?.aborted).toBe(true);
    expect(doc()).toBe('before');
    expect(view().state.facet(EditorState.readOnly)).toBe(false);
    expect(conversation()).toHaveTextContent(PROMPT);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  const afterDeltas = (error: string) => () =>
    rawStream(
      ndjson([
        { type: 'text_delta', text: 'Partial.\n<file>\nsetcps(1)\n' },
        { type: 'error', error: error as 'ai_failed' },
      ]),
    );

  it.each([
    ['refusal', aiStream(['I can’t help'], 'refusal'), GENERATION_MESSAGES.refusal],
    [
      'not configured',
      () => json({ error: 'ai_not_configured' }, 503),
      GENERATION_MESSAGES.not_configured,
    ],
    ['provider auth', () => json({ error: 'ai_auth' }, 502), GENERATION_MESSAGES.auth],
    ['rate limit', () => json({ error: 'ai_rate_limited' }, 429), GENERATION_MESSAGES.rate_limit],
    [
      'provider unreachable',
      () => json({ error: 'ai_provider_unavailable' }, 502),
      GENERATION_MESSAGES.network,
    ],
    ['server unreachable', () => new TypeError('Failed to fetch'), GENERATION_MESSAGES.offline],
    [
      'error after streaming started',
      afterDeltas('ai_provider_unavailable'),
      GENERATION_MESSAGES.network,
    ],
    ['other failure', () => json({ error: 'ai_failed' }, 502), GENERATION_MESSAGES.api],
    [
      'malformed line',
      () => rawStream(`${ndjson([{ type: 'text_delta', text: 'x' }])}{not json\n`),
      GENERATION_MESSAGES.api,
    ],
    [
      'unknown event',
      () => rawStream('{"type":"text_delta","text":"x","extra":1}\n'),
      GENERATION_MESSAGES.api,
    ],
    [
      'stream cut off before the final message',
      () => rawStream(ndjson([{ type: 'text_delta', text: '<file>\nsetcps(1)\n' }])),
      GENERATION_MESSAGES.api,
    ],
    [
      'truncated final line',
      () => rawStream(ndjson([finalMessage('ok')]).slice(0, -12)),
      GENERATION_MESSAGES.api,
    ],
    [
      'not NDJSON',
      () => rawStream('<html>hi</html>', { headers: { 'content-type': 'text/html' } }),
      GENERATION_MESSAGES.api,
    ],
  ])('shows a plain message on %s; the file and the question stay', async (_name, reply, text) => {
    fakeApi({ ai: reply });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = renderApp();
    await screen.findByLabelText('Message');
    setDoc('unchanged');
    await send(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(doc()).toBe('unchanged');
    expect(view().state.facet(EditorState.readOnly)).toBe(false);
    expect(conversation()).toHaveTextContent(PROMPT);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain('PROMPT-SENTINEL');
    expect(logged).not.toContain('unchanged');
  });

  it('a provider key failure never suggests entering a key in the browser', () => {
    for (const copy of Object.values(GENERATION_MESSAGES)) {
      expect(copy).not.toMatch(/add your|paste|this browser/i);
    }
  });

  it('AI requests carry no credential, token or tunnel header (#57)', async () => {
    const { requests } = fakeApi({ ai: aiStream(['Ok.']) });
    const user = renderApp();
    await send(user);
    await screen.findByText('Ok.');
    for (const r of requests) {
      for (const name of [
        'authorization',
        'x-api-key',
        'x-operator-token',
        'ngrok-skip-browser-warning',
      ])
        expect(r.headers.get(name)).toBeNull();
    }
  });

  it('says when the reply was cut off', async () => {
    fakeApi({ ai: aiStream([`Here.\n<file>\n${FILE}`], 'max_tokens') });
    const user = renderApp();
    await send(user);
    expect(await screen.findByText(/cut off/)).toBeInTheDocument();
    expect(doc()).toBe(FILE);
  });

  it('Enter sends and Shift+Enter adds a new line', async () => {
    const { requests } = fakeApi({ ai: aiStream(['Ok.']) });
    const user = renderApp();
    await user.type(
      await screen.findByLabelText('Message'),
      'line one{Shift>}{Enter}{/Shift}line two{Enter}',
    );
    await screen.findByText('Ok.');
    const [body] = aiBodies(requests);
    expect(texts(body!, 0)[1]).toBe('line one\nline two');
    expect(screen.getByLabelText('Message')).toHaveValue('');
  });

  it('Clear chat, New and Open each clear the conversation', async () => {
    fakeApi({
      ai: aiStream(['Ok.']),
      tracks: new FakeTracks({ library: [{ name: 'Other', code: 's("cp")' }] }),
    });
    const user = renderApp();

    await send(user);
    await screen.findByText('Ok.');
    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    expect(conversation()).not.toBeInTheDocument();

    await send(user);
    await screen.findByText('Ok.');
    await user.click(screen.getByRole('button', { name: 'New' }));
    const discard = screen.queryByRole('alertdialog');
    if (discard)
      await user.click(within(discard).getByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => expect(conversation()).not.toBeInTheDocument());

    await send(user);
    await screen.findByText('Ok.');
    await user.click(screen.getByRole('tab', { name: 'Tracks' }));
    await user.click(await screen.findByRole('button', { name: 'Open Other' }));
    const confirm = screen.queryByRole('alertdialog');
    if (confirm)
      await user.click(within(confirm).getByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => expect(doc()).toBe('s("cp")'));
    await user.click(screen.getByRole('tab', { name: 'Chat' }));
    await screen.findByLabelText('Message');
    expect(conversation()).not.toBeInTheDocument();
  });

  it('opening a track while a reply streams loads that track, untouched by the reply', async () => {
    fakeApi({
      ai: hangingAiStream('Working.\n<file>\npartial'),
      tracks: new FakeTracks({ library: [{ name: 'Other', code: 's("cp")' }] }),
    });
    const user = renderApp();
    await send(user);
    await waitFor(() => expect(doc()).toContain('partial'));
    await user.click(screen.getByRole('tab', { name: 'Tracks' }));
    await user.click(await screen.findByRole('button', { name: 'Open Other' }));
    const confirm = screen.queryByRole('alertdialog');
    if (confirm)
      await user.click(within(confirm).getByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => expect(doc()).toBe('s("cp")'));
    expect(view().state.facet(EditorState.readOnly)).toBe(false);
    await new Promise((r) => setTimeout(r, 20));
    expect(doc()).toBe('s("cp")');
  });

  it('stores nothing in the browser: no key, conversation or reply', async () => {
    fakeApi({ ai: aiStream([REPLY]) });
    const user = renderApp();
    await send(user);
    await screen.findByText('Changed the file');
    for (const key of Object.keys(localStorage)) {
      expect(key).not.toMatch(/anthropic|key/i);
      const value = localStorage.getItem(key) ?? '';
      expect(value).not.toMatch(/SENTINEL|setcps/);
    }
    expect(sessionStorage.length).toBe(0);
  });
});

describe('isolation (#57)', () => {
  it('AI goes only to the local API; content reaches no other route, and the player only on Play', async () => {
    const { requests } = fakeApi({
      ai: aiStream([REPLY]),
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

    await send(user);
    await screen.findByText('Changed the file');
    expect(posted).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Play' }));

    // A conversion afterwards (on Imports, #40). Its auto-save sends only the conversion's code.
    await user.click(screen.getAllByRole('link', { name: 'Imports' })[0]!);
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Leave without saving',
      }),
    );
    await user.upload(
      screen.getByLabelText('Audio file'),
      new File([new Uint8Array([1])], 'a.wav', { type: 'audio/wav' }),
    );
    await user.click(screen.getByRole('button', { name: 'Convert' }));
    await screen.findByText(/Saved to Imports as/);

    // Every request is same-origin: nothing goes to the provider from the browser.
    for (const r of requests) expect(r.url.startsWith('/api/')).toBe(true);
    expect(aiCalls(requests)).toHaveLength(1);
    const others = requests.filter((r) => !r.url.startsWith('/api/ai/'));
    expect(others.length).toBeGreaterThanOrEqual(2);
    for (const r of others) {
      const text = serialize(r);
      expect(text).not.toContain('PROMPT-SENTINEL');
      expect(text).not.toContain('REPLY-SENTINEL');
      expect(text).not.toContain('COMPLETION-SENTINEL');
    }

    expect(posted).toHaveBeenCalled();
    for (const [message] of posted.mock.calls) {
      const text = JSON.stringify(message);
      expect(text).not.toContain('PROMPT-SENTINEL');
      expect(text).not.toContain('REPLY-SENTINEL');
      expect(['evaluate', 'stop']).toContain((message as { type: string }).type);
    }
  });
});
