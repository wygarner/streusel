import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import {
  anthropicStream,
  FAST,
  fakeApi,
  job,
  json,
  RESULT,
  type Recorded,
} from '../../test/fake-api';
import { GENERATION_MESSAGES } from './AiPanel';

const KEY = 'sk-ant-TEST-SENTINEL-KEY-0001';
const PROMPT = 'PROMPT-SENTINEL a dub techno groove';
const COMPLETION = 'setcps(118/60/4)\n\n// COMPLETION-SENTINEL\nstack(\n  s("bd*4"),\n)\n';

const editorText = () => screen.getByTestId('code-editor').textContent ?? '';

function renderApp() {
  const user = userEvent.setup();
  render(<App sourceUrl="https://example.org/src" timings={FAST} />);
  return user;
}

async function saveKey(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Anthropic API key'), KEY);
  await user.click(screen.getByRole('button', { name: 'Save key' }));
}

async function generate(user: ReturnType<typeof userEvent.setup>, prompt = PROMPT) {
  await user.type(screen.getByLabelText('Prompt'), prompt);
  await user.click(screen.getByRole('button', { name: 'Generate' }));
}

/** Everything a request carried, as text: URL, headers and body. */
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
    expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled();
    await saveKey(user);
    expect(localStorage.getItem('streusel.anthropicKey')).toBe(KEY);
    expect(document.body.textContent).not.toContain(KEY);
    expect(screen.queryByLabelText('Anthropic API key')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear key' }));
    expect(localStorage.getItem('streusel.anthropicKey')).toBeNull();
    expect(screen.getByLabelText('Anthropic API key')).toBeInTheDocument();
  });
});

describe('generation', () => {
  it('new track: streams the code into the editor and does not play it', async () => {
    const { requests } = fakeApi({
      anthropic: anthropicStream([
        '```js\nsetcps(118',
        '/60/4)\n\n// COMPLETION-SENTINEL\nstack(\n  s("bd*4"),\n)\n```',
      ]),
    });
    const user = renderApp();
    const player = (screen.getByTitle('Pattern player') as HTMLIFrameElement).contentWindow!;
    const posted = vi.spyOn(player, 'postMessage');
    await saveKey(user);
    await generate(user);

    await screen.findByText('Done. Review the code, then press Play.');
    expect(editorText()).toContain('COMPLETION-SENTINEL');
    expect(editorText()).not.toContain('```');
    expect(posted).not.toHaveBeenCalled(); // no autoplay

    const call = requests.find((r) => r.url.startsWith('https://api.anthropic.com/'))!;
    expect(call.url).toBe('https://api.anthropic.com/v1/messages');
    // SDK 1.x sends the key in the authorization header.
    expect(call.headers.get('authorization')).toContain(KEY);
    expect(call.headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    const body = JSON.parse(call.body as string);
    expect(body).toMatchObject({ model: 'claude-opus-5-5', stream: true, fallbacks: 'default' });
    expect(body.messages[0].content).toEqual([{ type: 'text', text: PROMPT }]);
  });

  it('edit mode sends the current pattern as context, and the previous code can be restored', async () => {
    const { requests } = fakeApi({ anthropic: anthropicStream([COMPLETION]) });
    const user = renderApp();
    const before = editorText();
    await saveKey(user);
    await user.click(screen.getByLabelText('Edit current pattern'));
    await generate(user, 'make it faster');
    await screen.findByText('Done. Review the code, then press Play.');

    const body = JSON.parse(requests.find((r) => r.url.includes('anthropic'))!.body as string);
    expect(body.messages[0].content[0].text).toContain('<pattern>');
    expect(body.messages[0].content[0].text).toContain('setcps(120/60/4)');
    expect(body.messages[0].content[1].text).toBe('make it faster');
    expect(editorText()).toContain('COMPLETION-SENTINEL');

    await user.click(screen.getByRole('button', { name: 'Restore previous code' }));
    expect(editorText()).toBe(before);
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
  ])('shows a plain message on %s, never the provider body', async (_name, reply, text) => {
    fakeApi({ anthropic: reply });
    const user = renderApp();
    await saveKey(user);
    await generate(user);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text);
  });

  it('warns when the output was cut off', async () => {
    fakeApi({ anthropic: anthropicStream([COMPLETION], 'max_tokens') });
    const user = renderApp();
    await saveKey(user);
    await generate(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('cut off');
  });

  it('keeps no prompt or completion history', async () => {
    fakeApi({ anthropic: anthropicStream([COMPLETION]) });
    const user = renderApp();
    await saveKey(user);
    await generate(user);
    await screen.findByText('Done. Review the code, then press Play.');
    expect(Object.keys(localStorage)).toEqual(['streusel.anthropicKey']);
  });
});

describe('key isolation (issue #8 done-when)', () => {
  it('the key, prompt and completion never reach the Streusel API, and the key and prompt never reach the player', async () => {
    const { requests } = fakeApi({
      anthropic: anthropicStream([COMPLETION]),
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

    // AI generation, then play the generated code.
    await saveKey(user);
    await generate(user);
    await screen.findByText('Done. Review the code, then press Play.');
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
    await waitFor(() => expect(requests.some((r) => r.url.startsWith('/api/jobs/'))).toBe(true));

    const streusel = requests.filter((r) => r.url.startsWith('/api'));
    const provider = requests.filter((r) => r.url.startsWith('https://api.anthropic.com/'));
    expect(streusel.length).toBeGreaterThanOrEqual(2);
    expect(provider).toHaveLength(1);
    for (const r of streusel) {
      const text = serialize(r);
      expect(text).not.toContain(KEY);
      expect(text).not.toContain('PROMPT-SENTINEL');
      expect(text).not.toContain('COMPLETION-SENTINEL');
    }
    // The key goes to the provider, in its auth header only (never in the body).
    expect(provider[0]!.headers.get('authorization')).toContain(KEY);
    expect(String(provider[0]!.body)).not.toContain(KEY);

    expect(posted).toHaveBeenCalled();
    for (const [message] of posted.mock.calls) {
      const text = JSON.stringify(message);
      expect(text).not.toContain(KEY);
      expect(text).not.toContain('PROMPT-SENTINEL');
      expect(['evaluate', 'stop']).toContain((message as { type: string }).type);
    }
    // Only requests to these two places were made at all.
    for (const r of requests) {
      expect(r.url.startsWith('/api/') || r.url.startsWith('https://api.anthropic.com/')).toBe(
        true,
      );
    }
    expect(within(document.body).queryByText(KEY)).toBeNull();
  });
});
