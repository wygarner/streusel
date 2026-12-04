import { EditorView } from '@codemirror/view';
import { AiMessagesRequest } from '@streusel/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { aiStream, FAST, fakeApi, json, type Recorded } from '../../test/fake-api';
import { GENERATION_MESSAGES } from './generate';

const PROMPT = 'How can I increase tension before the drop at measure 94?';
const TRACK = `setcps(128/60/4)
const bass = note("c2 ~ eb2 g2").s("sawtooth")
// MARK: BUILD
const build = stack(bass, s("bd*4"))
// MARK: DROP
const drop = stack(bass, s("bd*4, hh*16"))
arrange([4, build], [8, drop])
`;
const EXAMPLE_CODE = 'stack(note("c2 eb2 g2").s("sawtooth"), s("bd*4"))\n';
const TEACHING_REPLY = `The BUILD already preserves the drop's C-minor bass material. Shortening the rhythmic space before DROP can increase expectation without changing the harmony. See [Strudel pattern docs](https://strudel.cc/learn/mini-notation/) for the timing notation.

<example>
<title>Hear the build tighten</title>
<cycles>4</cycles>
<code>
${EXAMPLE_CODE}</code>
<explanation>This isolates the track's bass and kick so you can hear how repetition creates expectation before the DROP.</explanation>
<listen>Notice how the repeated C, E-flat, and G keep the harmony stable while the pulse feels increasingly insistent.</listen>
<practice>Try changing one rhythmic gap in your BUILD, then compare it with the unchanged DROP.</practice>
</example>`;

function renderApp() {
  window.history.replaceState(null, '', '/create');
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
const aiBodies = (requests: Recorded[]) =>
  requests
    .filter((request) => request.method === 'POST' && request.url === '/api/ai/messages')
    .map((request) => JSON.parse(request.body as string) as AiMessagesRequest);

async function send(user: ReturnType<typeof userEvent.setup>, message = PROMPT) {
  await user.type(await screen.findByLabelText('Message'), message);
  await user.click(screen.getByRole('button', { name: 'Send' }));
}

function replies(...list: ReturnType<typeof aiStream>[]) {
  let index = 0;
  return (init?: RequestInit) => list[Math.min(index++, list.length - 1)]!(init);
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AI availability', () => {
  it('keeps provider configuration on the server', async () => {
    const { requests } = fakeApi({});
    renderApp();
    expect(await screen.findByLabelText('Message')).toBeInTheDocument();
    expect(screen.queryByLabelText(/api key/i)).not.toBeInTheDocument();
    expect(screen.getByText(/go through your Streusel server to Anthropic/)).toBeInTheDocument();
    expect(requests.some((request) => request.url === '/api/ai/status')).toBe(true);
  });

  it('explains local server setup without exposing a browser key form', async () => {
    const { requests } = fakeApi({ aiStatus: json({ configured: false }) });
    renderApp();
    expect(await screen.findByRole('alert')).toHaveTextContent('ANTHROPIC_API_KEY');
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(requests.some((request) => request.url === '/api/ai/messages')).toBe(false);
  });
});

describe('educational AI Chat', () => {
  it('sends v11 with the complete current file and renders a teaching example without editing', async () => {
    const { requests } = fakeApi({ ai: aiStream([TEACHING_REPLY]) });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const user = renderApp();
    await screen.findByLabelText('Message');
    setDoc(TRACK);
    await send(user);

    const log = await screen.findByRole('log', { name: 'Conversation' });
    expect(await within(log).findByText('Hear the build tighten')).toBeInTheDocument();
    expect(doc()).toBe(TRACK);
    expect(log).toHaveTextContent('C-minor bass material');
    expect(log).not.toHaveTextContent('<example>');
    expect(screen.getByLabelText('Editable example')).toHaveValue(EXAMPLE_CODE);
    expect(
      within(log).queryByRole('button', { name: /copy|apply|insert/i }),
    ).not.toBeInTheDocument();
    expect(setItem).not.toHaveBeenCalled();

    const [body] = aiBodies(requests);
    expect(AiMessagesRequest.safeParse(body).success).toBe(true);
    expect(body!.promptVersion).toBe('v11'); // the educational playground
    expect(body!.messages).toHaveLength(1);
    const latest = body!.messages[0]!.content.map((block) =>
      block.type === 'text' ? block.text : '',
    );
    expect(latest).toEqual([expect.stringContaining(`<pattern>\n${TRACK}\n</pattern>`), PROMPT]);
    expect(Object.keys(body!).sort()).toEqual(['messages', 'promptVersion']);
  });

  it('keeps example edits in memory and sends their bounded state only on a follow-up', async () => {
    const SECOND = 'Compare your edited rhythm with the original idea.';
    const { requests } = fakeApi({
      ai: replies(aiStream([TEACHING_REPLY]), aiStream([SECOND])),
    });
    const user = renderApp();
    await screen.findByLabelText('Message');
    setDoc(TRACK);
    await send(user);
    const editor = await screen.findByLabelText('Editable example');
    await user.clear(editor);
    await user.type(editor, 's("bd*8")');
    expect(doc()).toBe(TRACK);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    await send(user, 'What changed in my example?');
    await screen.findByText(SECOND);
    const second = aiBodies(requests)[1]!;
    const serialized = JSON.stringify(second.messages);
    const assistantState = second.messages[1]!.content[0];
    expect(serialized).toContain('<example_state>');
    expect(assistantState?.type === 'text' ? assistantState.text : '').toContain('s(\\"bd*8\\")');
    expect(serialized).not.toContain('example-2-1');
    expect(doc()).toBe(TRACK);
  });

  it('plays an example for its bounded cycle range only in the opaque-origin sandbox', async () => {
    fakeApi({ ai: aiStream([TEACHING_REPLY]) });
    const user = renderApp();
    await screen.findByLabelText('Message');
    setDoc(TRACK);
    await send(user);
    await screen.findByText('Hear the build tighten');
    const frame = screen.getByTitle('Chat teaching example player') as HTMLIFrameElement;
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
    const posted = vi.spyOn(frame.contentWindow!, 'postMessage');
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { v: 1, type: 'ready' },
          origin: 'null',
          source: frame.contentWindow,
        }),
      );
    });
    const card = screen.getByText('Hear the build tighten').closest('section')!;
    await user.click(within(card).getByRole('button', { name: 'Play' }));
    expect(posted).toHaveBeenCalledWith(
      expect.objectContaining({
        v: 1,
        type: 'evaluate',
        code: EXAMPLE_CODE,
        loop: { start: 0, end: 4 },
        until: 4,
      }),
      '*',
    );
    expect(doc()).toBe(TRACK);
  });

  it('rejects legacy file/edit output after one correction and leaves the track unchanged', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const legacy = '<file>\ns("bd*16")\n</file>';
    const { requests } = fakeApi({ ai: aiStream([legacy]) });
    const user = renderApp();
    await screen.findByLabelText('Message');
    setDoc(TRACK);
    await send(user);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(GENERATION_MESSAGES.invalid_reply),
    );
    expect(aiBodies(requests)).toHaveLength(2);
    expect(doc()).toBe(TRACK);
    expect(screen.queryByText('Changed the file')).not.toBeInTheDocument();
  });
});
