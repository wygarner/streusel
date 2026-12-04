import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App, STARTER_CODE } from '../../App';
import { created, FAST, fakeApi, job, json, RESULT } from '../../test/fake-api';
import { FAILURE_MESSAGES } from './messages';

vi.mock('@streusel/pattern-gen', async (importOriginal) => ({
  // The rest of the module (e.g. the Keys constants the player protocol uses) stays real.
  ...(await importOriginal<typeof import('@streusel/pattern-gen')>()),
  generatePattern: () => {
    throw new Error('internal detail that must not be shown');
  },
}));

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('shows a recoverable plain error when pattern generation fails, without resubmitting', async () => {
  const { requests } = fakeApi({
    post: created(),
    polls: [json(job({ status: 'succeeded', result: RESULT }))],
  });
  window.history.replaceState(null, '', '/imports');
  const user = userEvent.setup();
  render(<App sourceUrl="https://example.org/src" timings={FAST} />);
  await waitFor(() => expect(screen.getByLabelText('Audio file')).toBeEnabled());
  await user.upload(
    screen.getByLabelText('Audio file'),
    new File([new Uint8Array([1])], 'a.wav', { type: 'audio/wav' }),
  );
  await user.click(screen.getByRole('button', { name: 'Convert' }));

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(FAILURE_MESSAGES.pattern_failed);
  expect(alert).not.toHaveTextContent('internal detail');
  expect(screen.getByRole('button', { name: 'Convert another file' })).toBeInTheDocument();
  expect(requests.filter((r) => r.method === 'POST')).toHaveLength(1); // no upload retry, no save
  expect(screen.getByTestId('code-editor').textContent).toContain(STARTER_CODE.split('\n')[0]);
});
