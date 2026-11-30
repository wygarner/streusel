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

describe('visual slot (#128)', () => {
  const RECT = { left: 800, top: 500, width: 400, height: 200 };
  const slotOf = (rect: typeof RECT) => {
    const slot = document.createElement('div');
    slot.getBoundingClientRect = () => rect as DOMRect;
    return slot;
  };
  const panelWith = (slot: HTMLElement | null, onVisualChange?: (v: boolean) => void) => (
    <PatternPanel
      code={CODE}
      onCodeChange={() => {}}
      visualSlot={slot}
      onVisualChange={onVisualChange}
    />
  );
  function setupSlot(slot: HTMLElement | null) {
    const showing: boolean[] = [];
    const onVisualChange = (v: boolean) => void showing.push(v);
    const { rerender } = render(panelWith(slot, onVisualChange));
    const frame = screen.getByTitle('Pattern player') as HTMLIFrameElement;
    const fromPlayer = (data: unknown) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', { data, origin: 'null', source: frame.contentWindow }),
        );
      });
    return {
      frame,
      fromPlayer,
      showing,
      setSlot: (s: HTMLElement | null) => rerender(panelWith(s, onVisualChange)),
    };
  }

  it('shows a visual over the slot, and below the editor without one, in the same iframe', () => {
    const { frame, fromPlayer, setSlot } = setupSlot(slotOf(RECT));
    expect(frame.style.position).toBe(''); // nothing to show yet
    fromPlayer({ v: 1, type: 'playing', id: 'e1', visual: true });
    expect(frame.style.position).toBe('fixed');
    expect(frame.style.left).toBe('800px');
    expect(frame.style.width).toBe('400px');
    expect(frame.className).toContain('pointer-events-none');

    setSlot(null);
    expect(frame.style.position).toBe('');
    expect(frame.className).not.toContain('h-0');
    setSlot(slotOf({ ...RECT, width: 0 })); // the panel was dragged shut
    expect(frame.style.position).toBe('');
    setSlot(slotOf(RECT));
    expect(frame.style.position).toBe('fixed');
    expect(screen.getByTitle('Pattern player')).toBe(frame);

    fromPlayer({ v: 1, type: 'stopped' });
    expect(frame.style.position).toBe('');
    expect(frame.className).toContain('h-0');
  });

  it('keeps the click-to-start frame under the editor, and reports when a visual shows', () => {
    const { frame, fromPlayer, showing } = setupSlot(slotOf(RECT));
    fromPlayer({ v: 1, type: 'playing', id: 'e1', visual: true });
    fromPlayer({ v: 1, type: 'error', id: 'e2', code: 'audio_blocked', message: 'x' });
    expect(frame.style.position).toBe('');
    expect(frame.className).toContain('h-12');
    expect(frame.className).not.toContain('pointer-events-none');
    fromPlayer({ v: 1, type: 'playing', id: 'e2', visual: true });
    fromPlayer({ v: 1, type: 'stopped' });
    expect(showing).toEqual([false, true, false, true, false]);
  });
});

describe('playback highlighting', () => {
  // In CODE, `bd` is at 13–15 and `sd` at 16–18.
  const marks = () =>
    [...document.querySelectorAll('.cm-strudel-playing')].map((m) => m.textContent);

  it('marks what the playing evaluation reports, and Stop clears it', async () => {
    const { user, fromPlayer } = setup();
    fromPlayer({ v: 1, type: 'ready' });
    await user.click(screen.getByRole('button', { name: 'Play' }));
    // Before `playing`, highlights have nothing to refer to.
    fromPlayer({ v: 1, type: 'highlight', id: 'e1', ranges: [[13, 15]] });
    expect(marks()).toEqual([]);
    fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    fromPlayer({ v: 1, type: 'highlight', id: 'e1', ranges: [[13, 15]] });
    expect(marks()).toEqual(['bd']);
    fromPlayer({ v: 1, type: 'highlight', id: 'e1', ranges: [[16, 18]] });
    expect(marks()).toEqual(['sd']);
    fromPlayer({ v: 1, type: 'stopped' });
    expect(marks()).toEqual([]);
  });

  it('ignores highlights for another evaluation, or with a bad shape', async () => {
    const { user, fromPlayer } = setup();
    fromPlayer({ v: 1, type: 'ready' });
    await user.click(screen.getByRole('button', { name: 'Play' }));
    fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    fromPlayer({ v: 1, type: 'highlight', id: 'p9', ranges: [[13, 15]] });
    fromPlayer({ v: 1, type: 'highlight', id: 'e1', ranges: [[15, 13]] });
    fromPlayer({ v: 1, type: 'highlight', id: 'e1', ranges: [[13.5, 15]] });
    fromPlayer({ v: 1, type: 'highlight', id: 'e1', ranges: [[13, 15]] }, { source: window });
    expect(marks()).toEqual([]);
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
