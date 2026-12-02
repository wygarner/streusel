import { JOB_ERROR_CODES } from '@streusel/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { UPLOAD_FILENAME } from '../../api/client';
import { created, FAST, fakeApi, JOB_ID, job, json, RESULT } from '../../test/fake-api';
import { FAILURE_MESSAGES } from './messages';

const SECRET_NAME = 'My Artist - Secret Track.wav';
const audio = () => new File([new Uint8Array([1, 2, 3])], SECRET_NAME, { type: 'audio/wav' });

async function submit(file = audio()) {
  // Conversion lives on Imports (#40).
  window.history.replaceState(null, '', '/imports');
  const user = userEvent.setup();
  render(<App sourceUrl="https://example.org/src" timings={FAST} />);
  await waitFor(() => expect(screen.getByLabelText('Audio file')).toBeEnabled());
  await user.upload(screen.getByLabelText('Audio file'), file);
  await user.click(screen.getByRole('button', { name: 'Convert' }));
  return user;
}

// The code only: the editor also holds overlays (minimap labels, the pinned line) drawn a frame later.
const editorText = () =>
  screen.getByTestId('code-editor').querySelector('.cm-content')?.textContent ?? '';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('conversion flow', () => {
  it.each([
    ['not_set_up', 'Conversion needs a one-time model setup'],
    ['disabled', 'Conversion is turned off'],
  ] as const)('disables uploads while conversion is %s', async (state, message) => {
    window.history.replaceState(null, '', '/imports');
    const { requests } = fakeApi({ conversionStatus: json({ state }) });
    render(<App sourceUrl="https://example.org/src" timings={FAST} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Audio file')).toBeDisabled();
    expect(
      requests.some((request) => request.method === 'POST' && request.url === '/api/jobs'),
    ).toBe(false);
  });

  it('checks model setup again without uploading audio', async () => {
    window.history.replaceState(null, '', '/imports');
    const replies = [json({ state: 'not_set_up' }), json({ state: 'ready' })];
    const { requests } = fakeApi({
      conversionStatus: () => replies.shift() ?? json({ state: 'ready' }),
    });
    const user = userEvent.setup();
    render(<App sourceUrl="https://example.org/src" timings={FAST} />);
    await user.click(await screen.findByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(screen.getByLabelText('Audio file')).toBeEnabled());
    expect(requests.filter((request) => request.url === '/api/jobs/status')).toHaveLength(2);
  });

  it('shows each stage, then saves the generated source to Imports without touching the editor', async () => {
    const stagesSeen = new Set<string>();
    const { requests, tracks } = fakeApi({
      post: created(),
      polls: [
        json(job({ status: 'queued' })),
        json(job({ status: 'running', stage: 'separating' })),
        json(job({ status: 'running', stage: 'transcribing' })),
        json(job({ status: 'succeeded', result: RESULT })),
      ],
    });
    const observer = new MutationObserver(() => {
      const current = document.querySelector('[aria-current="step"]')?.textContent;
      if (current) stagesSeen.add(current.replace(/^\W+/, ''));
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    await submit();
    await screen.findByText(/Saved to Imports as/);
    observer.disconnect();
    expect([...stagesSeen]).toEqual(
      expect.arrayContaining([
        'Uploading',
        'Waiting for a worker',
        'Separating stems',
        'Transcribing notes',
      ]),
    );
    const saves = requests.filter((r) => r.method === 'POST' && r.url === '/api/tracks/imports');
    expect(saves).toHaveLength(1);
    const body = JSON.parse(String(saves[0]!.body)) as {
      jobId: string;
      name: string;
      code: string;
    };
    expect(body.jobId).toBe(JOB_ID);
    expect(body.name).toMatch(/^Import \d{4}-\d{2}-\d{2} \d{2}\.\d{2}$/);
    expect(body.code).toContain('setcpm(120/4)');
    expect(body.code).toContain('s("<[bd ~ ~ ~');
    expect(body.code).toContain('note("<[c2@4');
    expect(tracks.names('imports')).toEqual([body.name]);
    // Listed, marked New, and not opened or played.
    const list = await screen.findByRole('list', { name: 'Imported tracks' });
    await waitFor(() => expect(list).toHaveTextContent(body.name));
    expect(list).toHaveTextContent('New');
    expect(editorText()).toContain('Write your own pattern here');
    expect(editorText()).not.toContain('note("<[c2@4');
  });

  it.each(JOB_ERROR_CODES)('shows a plain message when the job fails with %s', async (code) => {
    fakeApi({ post: created(), polls: [json(job({ status: 'failed', error: code }))] });
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILURE_MESSAGES[code]);
  });

  it.each([
    [415, 'unsupported_format'],
    [413, 'too_large'],
    [429, 'rate_limited'],
    [400, 'bad_request'],
  ] as const)('shows a plain message when the upload is refused (%i %s)', async (status, code) => {
    fakeApi({ post: json({ error: code }, status) });
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILURE_MESSAGES[code]);
  });

  it('treats an expired result as its own failure', async () => {
    fakeApi({ post: created(), polls: [json(job({ status: 'expired' }))] });
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILURE_MESSAGES.expired);
  });

  it('never shows raw server text for an unparseable response', async () => {
    fakeApi({ post: new Response('<html>proxy error</html>', { status: 502 }) });
    await submit();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(FAILURE_MESSAGES.bad_response);
    expect(alert).not.toHaveTextContent('proxy error');
  });

  it('keeps polling through network errors, showing that it is reconnecting', async () => {
    let calls = 0;
    const flaky = () => {
      calls++;
      if (calls <= 2) return new TypeError('Failed to fetch');
      return json(job({ status: 'succeeded', result: RESULT }));
    };
    fakeApi({ post: created(), polls: [flaky] });
    await submit();
    await screen.findByText(/Saved to Imports as/);
    expect(calls).toBe(3);
  });

  it('gives up after repeated network errors', async () => {
    fakeApi({ post: created(), polls: [() => new TypeError('Failed to fetch')] });
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILURE_MESSAGES.network);
  });

  it('lets the user start over after a failure', async () => {
    fakeApi({ post: json({ error: 'too_large' }, 413) });
    const user = await submit();
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: 'Convert another file' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('filename privacy', () => {
  it('never sends, shows or stores the filename', async () => {
    const { requests } = fakeApi({
      post: created(),
      polls: [json(job({ status: 'succeeded', result: RESULT }))],
    });
    await submit();
    await screen.findByText(/Saved to Imports as/);

    const upload = requests.find((r) => r.method === 'POST');
    const part = (upload?.body as FormData).get('file') as File;
    expect(part.name).toBe(UPLOAD_FILENAME);
    for (const r of requests) {
      expect(r.url).not.toContain('Secret');
      expect(String(r.body ?? '')).not.toContain('Secret');
      for (const [, v] of r.headers) expect(v).not.toContain('Secret');
    }
    expect(document.body.textContent).not.toContain('Secret Track');
    expect((screen.getByLabelText('Audio file') as HTMLInputElement).value).toBe('');
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      expect(`${key}=${localStorage.getItem(key)}`).not.toContain('Secret');
    }
  });
});

describe('no authentication (#57)', () => {
  it('sends no token or tunnel header, and removes a token left by an earlier version', async () => {
    localStorage.setItem('streusel.operatorToken', 'operator-token-1234567');
    const { requests } = fakeApi({ polls: [json(job({ status: 'succeeded', result: RESULT }))] });
    await submit();
    await screen.findByText(/Saved to Imports as/);
    expect(localStorage.getItem('streusel.operatorToken')).toBeNull();
    for (const r of requests) {
      expect(r.headers.get('x-operator-token')).toBeNull();
      expect(r.headers.get('ngrok-skip-browser-warning')).toBeNull();
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
