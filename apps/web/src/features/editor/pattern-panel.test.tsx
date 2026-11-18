import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOWNLOAD_NAME, PatternPanel } from './PatternPanel';

const CODE = 'setcps(1)\ns("bd sd")';

function setup() {
  const user = userEvent.setup();
  render(<PatternPanel code={CODE} onCodeChange={() => {}} />);
  const frame = screen.getByTitle('Pattern player') as HTMLIFrameElement;
  const player = frame.contentWindow!;
  const posted = vi.spyOn(player, 'postMessage');
  const fromPlayer = (data: unknown, opts: { source?: Window | null; origin?: string } = {}) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data,
          origin: opts.origin ?? 'null',
          source: opts.source === undefined ? player : opts.source,
        }),
      );
    });
  return { user, frame, posted, fromPlayer };
}

afterEach(() => vi.restoreAllMocks());

describe('sandboxed player', () => {
  it('is an opaque-origin iframe: scripts only, never same-origin', () => {
    const { frame } = setup();
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('src')).toBe('/player.html');
    expect(frame.getAttribute('allow')).toBe('autoplay');
  });

  it('enables Play only once the player is ready, then sends only a typed evaluate message', async () => {
    const { user, posted, fromPlayer } = setup();
    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).toBeDisabled();
    fromPlayer({ v: 1, type: 'ready' });
    expect(play).toBeEnabled();

    await user.click(play);
    expect(posted).toHaveBeenCalledTimes(1);
    const [message, target] = posted.mock.calls[0]!;
    expect(target).toBe('*');
    expect(message).toEqual({ v: 1, type: 'evaluate', id: 'e1', code: CODE });

    fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(posted.mock.calls[1]![0]).toEqual({ v: 1, type: 'stop' });
  });

  it('ignores messages from other windows, other origins, or with a bad shape', () => {
    const { fromPlayer } = setup();
    const play = screen.getByRole('button', { name: 'Play' });
    fromPlayer({ v: 1, type: 'ready' }, { source: window });
    fromPlayer({ v: 1, type: 'ready' }, { origin: 'https://evil.example' });
    fromPlayer({ v: 2, type: 'ready' });
    fromPlayer({ type: 'ready' });
    fromPlayer('ready');
    expect(play).toBeDisabled();
  });

  it('shows pattern errors as text and asks for a click inside the player when audio is blocked', () => {
    const { frame, fromPlayer } = setup();
    fromPlayer({ v: 1, type: 'ready' });
    fromPlayer({ v: 1, type: 'error', id: 'e1', code: 'eval', message: '<b>bad</b> pattern' });
    expect(screen.getByRole('alert')).toHaveTextContent('<b>bad</b> pattern');

    fromPlayer({ v: 1, type: 'error', id: 'e2', code: 'audio_blocked', message: 'x' });
    expect(screen.getByText(/needs a click inside the player/)).toBeInTheDocument();
    expect(frame.className).toContain('h-12');
  });
});

describe('export', () => {
  it('copies the code to the clipboard', async () => {
    const { user } = setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith(CODE);
    expect(await screen.findByText('Copied to the clipboard.')).toBeInTheDocument();
  });

  it('downloads the code as a .js file with a fixed name', async () => {
    const { user } = setup();
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      created.push(b);
      return 'blob:x';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe(DOWNLOAD_NAME);
    });
    await user.click(screen.getByRole('button', { name: 'Download .js' }));
    expect(click).toHaveBeenCalled();
    expect(await created[0]!.text()).toBe(CODE);
  });
});
