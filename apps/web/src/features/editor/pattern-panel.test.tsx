import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeLaneCard, openLaneCard } from './lane-card';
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

describe('transport in the playlist header (#173)', () => {
  /** A playlist track: `sections` as [name, bars], one kick lane, single-character steps. */
  const playlist = (sections: [string, number][], engine = 's("bd")') => {
    const steps = sections.flatMap(([name, bars]) => [name, ...Array<string>(bars - 1).fill('-')]);
    return [
      'const playlist = {',
      `  section: "${steps.join(' ')}",`,
      `  kick:    "${steps.map(() => 'x').join(' ')}",`,
      '}',
      'const lanes = {',
      "  kick: { color: 'orange', clips: { x: kick } },",
      '}',
      'const kick = s("bd")',
      engine,
    ].join('\n');
  };
  const MAP: [string, number][] = [
    ['intro', 30],
    ['build', 30],
    ['drop', 20],
  ];
  const code = (engine: string) => playlist(MAP, engine);
  function transport(initial = code('s("bd")')) {
    const user = userEvent.setup();
    const ui = (text: string, resetKey = 0) => (
      <PatternPanel code={text} onCodeChange={() => {}} resetKey={resetKey} />
    );
    const { rerender } = render(ui(initial));
    const frame = screen.getByTitle('Pattern player') as HTMLIFrameElement;
    const posted = vi.spyOn(frame.contentWindow!, 'postMessage');
    const fromPlayer = (data: object) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: { v: 1, ...data },
            origin: 'null',
            source: frame.contentWindow,
          }),
        );
      });
    const click = (name: string) => user.click(screen.getByRole('button', { name }));
    fromPlayer({ type: 'ready' });
    return {
      user,
      fromPlayer,
      click,
      last: () => posted.mock.calls.at(-1)?.[0] as unknown,
      sent: () => posted.mock.calls.length,
      edit: (text: string, resetKey?: number) => rerender(ui(text, resetKey)),
      async start() {
        await click('Play');
        fromPlayer({ type: 'playing', id: 'e1' });
      },
    };
  }
  const slider = () => screen.getByRole('slider', { name: 'Position' });
  const text = () => slider().getAttribute('aria-valuetext');
  const now = () => performance.timeOrigin + performance.now();
  /** The strip measured at one pixel per character, and the pointer at bar `n`'s column. */
  const at = (bar: number) => {
    const strip = slider();
    const width = parseFloat(strip.closest<HTMLElement>('.cm-playlistHeader-track')!.style.width);
    strip.getBoundingClientRect = () => ({ left: 0, width }) as DOMRect;
    const cell = document.querySelector<HTMLElement>(`.cm-playlistHeader-bar[data-bar="${bar}"]`)!;
    return { clientX: parseFloat(cell.style.left) + 0.5, button: 0 };
  };
  const pointTo = (bar: number) => {
    fireEvent.pointerDown(slider(), at(bar));
    fireEvent.pointerUp(window);
  };

  it('pauses, resumes the edited code from the held cycle, and Stop returns to bar 1', async () => {
    const t = transport();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    await t.start();
    await t.click('Pause');
    expect(t.last()).toEqual({ v: 1, type: 'pause' });
    t.fromPlayer({ type: 'paused', id: 'e1', cycle: 31.25 });
    expect(screen.getByText('Paused')).toBeInTheDocument();
    expect(text()).toBe('Bar 32 of 80 · build');
    t.edit(code('s("sd")'));
    await t.click('Resume');
    expect(t.last()).toEqual({
      v: 1,
      type: 'evaluate',
      id: 'e2',
      code: code('s("sd")'),
      from: 31.25,
    });
    // An error leaves it paused at the same place.
    t.fromPlayer({ type: 'error', id: 'e2', code: 'eval', message: 'bad' });
    expect(screen.getByRole('alert')).toHaveTextContent('bad');
    expect(text()).toBe('Bar 32 of 80 · build');
    await t.click('Resume');
    expect(t.last()).toMatchObject({ id: 'e3', from: 31.25 });
    t.fromPlayer({ type: 'playing', id: 'e3' });
    await t.click('Stop');
    expect(text()).toBe('Bar 1 of 80 · intro');
    t.fromPlayer({ type: 'stopped' });
    await t.click('Play');
    expect(t.last()).not.toHaveProperty('from');
  });

  it('there is no bar above the editor, and no strip without a playlist section', () => {
    transport('s("bd")');
    expect(screen.queryByRole('group', { name: 'Track position' })).toBeNull();
    expect(screen.queryByRole('slider', { name: 'Position' })).toBeNull();
  });

  it('seeks while stopped by clicking a bar of the section row', async () => {
    const t = transport();
    const sent = t.sent();
    pointTo(60);
    expect(text()).toBe('Bar 61 of 80 · drop');
    expect(t.sent()).toBe(sent);
    expect(screen.getByText('Moved to Bar 61 of 80 · drop')).toBeInTheDocument();
    await t.click('Play');
    expect(t.last()).toMatchObject({ type: 'evaluate', from: 60 });
  });

  it('seeks while playing without evaluating, ignoring clocks from before it', async () => {
    const t = transport();
    await t.start();
    t.fromPlayer({ type: 'clock', id: 'e1', at: now(), cycle: 2, cps: 0.001 });
    pointTo(60);
    expect(t.last()).toEqual({ v: 1, type: 'seek', cycle: 60, loop: null });
    t.fromPlayer({ type: 'clock', id: 'e1', at: now(), cycle: 2, cps: 0.001 });
    expect(text()).toBe('Bar 61 of 80 · drop');
    t.fromPlayer({ type: 'clock', id: 'e1', at: now(), cycle: 60, cps: 0.001 });
    fireEvent.keyDown(slider(), { key: 'PageDown' });
    expect(t.last()).toEqual({ v: 1, type: 'seek', cycle: 52, loop: null });
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(t.last()).toEqual({ v: 1, type: 'seek', cycle: 53, loop: null });
    fireEvent.keyDown(slider(), { key: 'End' });
    expect(t.last()).toEqual({ v: 1, type: 'seek', cycle: 79, loop: null });
  });

  it('seeks once, when a drag ends, and not when it is cancelled', async () => {
    const t = transport();
    await t.start();
    const sent = t.sent();
    fireEvent.pointerDown(slider(), at(40));
    expect(text()).toBe('Bar 41 of 80 · build');
    expect(t.sent()).toBe(sent);
    fireEvent.pointerMove(window, at(45));
    fireEvent.pointerUp(window);
    expect(t.sent()).toBe(sent + 1);
    expect(t.last()).toEqual({ v: 1, type: 'seek', cycle: 45, loop: null });
    fireEvent.pointerDown(slider(), at(10));
    fireEvent.pointerCancel(window);
    expect(t.sent()).toBe(sent + 1);
  });

  it('a seek made while the track is starting applies once it plays', async () => {
    const t = transport();
    await t.click('Play');
    pointTo(7);
    t.fromPlayer({ type: 'playing', id: 'e1' });
    expect(t.last()).toEqual({ v: 1, type: 'seek', cycle: 7, loop: null });
  });

  it('a playlist that shrinks past a held position moves it to bar 1', async () => {
    const t = transport();
    await t.start();
    await t.click('Pause');
    t.fromPlayer({ type: 'paused', id: 'e1', cycle: 20 });
    t.edit(playlist([['solo', 8]]));
    expect(text()).toBe('Bar 1 of 8 · solo');
  });

  it('Open and New end a pause and forget the position', async () => {
    const t = transport();
    await t.start();
    await t.click('Pause');
    t.fromPlayer({ type: 'paused', id: 'e1', cycle: 20 });
    t.edit(code('s("hh")'), 1);
    expect(t.last()).toEqual({ v: 1, type: 'stop' });
    expect(text()).toBe('Bar 1 of 80 · intro');
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('wraps past the last bar', async () => {
    const t = transport();
    await t.start();
    await t.click('Pause');
    t.fromPlayer({ type: 'paused', id: 'e1', cycle: 85 });
    expect(text()).toBe('Bar 6 of 80 · intro');
  });

  describe('looping a section', () => {
    const loopButton = () => screen.getByRole('button', { name: 'Loop section' });

    it('plays the section the position is in, goes round, and Stop returns to its start', async () => {
      const t = transport();
      pointTo(40);
      await t.user.click(loopButton());
      expect(loopButton()).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText('Looping build')).toBeInTheDocument();
      await t.click('Play');
      expect(t.last()).toMatchObject({ from: 40, loop: { start: 30, end: 60 } });
      t.fromPlayer({ type: 'playing', id: 'e1' });
      // The clock counts on; the song has gone round twice.
      t.fromPlayer({ type: 'clock', id: 'e1', at: now(), cycle: 105, cps: 0.001 });
      await t.click('Pause');
      t.fromPlayer({ type: 'paused', id: 'e1', cycle: 45 });
      expect(text()).toBe('Bar 46 of 80 · build');
      await t.click('Stop');
      expect(text()).toBe('Bar 31 of 80 · build');
    });

    it('turns on and off while playing without evaluating, keeping the song’s place', async () => {
      const t = transport();
      await t.start();
      t.fromPlayer({ type: 'clock', id: 'e1', at: now(), cycle: 35, cps: 0.001 });
      await t.user.click(loopButton());
      expect(t.last()).toEqual({ v: 1, type: 'loop', loop: { start: 30, end: 60 } });
      t.fromPlayer({ type: 'clock', id: 'e1', at: now(), cycle: 75, cps: 0.001 });
      await t.user.click(loopButton());
      expect(t.last()).toEqual({ v: 1, type: 'loop', loop: null });
      // A clock from before the change doesn't move the position; the one after it does.
      t.fromPlayer({ type: 'clock', id: 'e1', at: now(), cycle: 75, cps: 0.001 });
      await t.click('Update');
      await t.click('Pause');
      t.fromPlayer({ type: 'paused', id: 'e1', cycle: 45.2 });
      expect(text()).toBe('Bar 46 of 80 · build');
    });

    it('follows a seek to another section', async () => {
      const t = transport();
      await t.user.click(loopButton());
      await t.start();
      pointTo(30);
      expect(t.last()).toEqual({
        v: 1,
        type: 'seek',
        cycle: 30,
        loop: { start: 30, end: 60 },
      });
    });

    it('follows the playlist’s sections, and is not offered without them', async () => {
      const t = transport();
      await t.user.click(loopButton());
      t.edit(
        playlist([
          ['a', 8],
          ['b', 8],
        ]),
      );
      await t.click('Play');
      expect(t.last()).toMatchObject({ loop: { start: 0, end: 8 } });
      t.fromPlayer({ type: 'playing', id: 'e1' });
      await t.click('Stop');
      t.fromPlayer({ type: 'stopped' });
      t.edit('s("bd")');
      expect(screen.queryByRole('button', { name: 'Loop section' })).toBeNull();
      await t.click('Play');
      expect(t.last()).not.toHaveProperty('loop');
    });

    it('a loop turned on while the track is starting applies once it plays', async () => {
      const t = transport();
      await t.click('Play');
      await t.user.click(loopButton());
      t.fromPlayer({ type: 'playing', id: 'e1' });
      expect(t.last()).toEqual({ v: 1, type: 'seek', cycle: 0, loop: { start: 0, end: 30 } });
    });

    it('past the last bar, returns to the first pass to loop', async () => {
      const t = transport();
      await t.start();
      t.fromPlayer({ type: 'clock', id: 'e1', at: now(), cycle: 85, cps: 0.001 });
      await t.user.click(loopButton());
      expect(t.last()).toEqual({ v: 1, type: 'seek', cycle: 5, loop: { start: 0, end: 30 } });
    });

    it('Open and New end it', async () => {
      const t = transport();
      pointTo(40);
      await t.user.click(loopButton());
      t.edit(code('s("hh")'), 1);
      expect(loopButton()).toHaveAttribute('aria-pressed', 'false');
      expect(text()).toBe('Bar 1 of 80 · intro');
      await t.click('Play');
      expect(t.last()).not.toHaveProperty('loop');
    });
  });
});

describe('auditioning a clip from the lane card (#219)', () => {
  const TRACK = [
    'setcpm(120/4)',
    'const snareBuild = s("sd*4").gain(0.8)',
    'const tomFill = s("ht")',
    'const page = {',
    '  fills: "- s t",',
    '}',
    'const lanes = { fills: { clips: { s: snareBuild, t: tomFill } } }',
    'stack(snareBuild, tomFill)',
  ].join('\n');

  function setupTrack() {
    const user = userEvent.setup();
    render(<PatternPanel code={TRACK} onCodeChange={() => {}} />);
    const player = (screen.getByTitle('Pattern player') as HTMLIFrameElement).contentWindow!;
    const posted = vi.spyOn(player, 'postMessage');
    const fromPlayer = (data: unknown) =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: player }));
      });
    const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!;
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    view.dispatch({});
    const openCard = () =>
      act(() => {
        openLaneCard(view, TRACK.indexOf('- s t') + 2);
      });
    const sent = () => posted.mock.calls.map(([m]) => m as { type: string; [k: string]: unknown });
    const card = () => document.querySelector<HTMLElement>('[data-testid="lane-card"]');
    const playButton = (name: string) =>
      card()!.querySelector<HTMLButtonElement>(`.cm-laneCard-play[data-clip-name="${name}"]`)!;
    const status = () =>
      screen.getByRole('toolbar', { name: 'Track' }).querySelector('[role="status"]')!;
    return { user, posted, fromPlayer, view, openCard, sent, card, playButton, status };
  }

  it('plays the clip alone once, pauses and resumes it, and the seek bar stays stopped', async () => {
    const t = setupTrack();
    t.fromPlayer({ v: 1, type: 'ready' });
    t.openCard();
    const play = t.playButton('snareBuild');
    expect(play).toHaveAccessibleName('Play snareBuild');
    await t.user.click(play);
    const [stop, evaluate] = t.sent();
    expect(stop).toEqual({ v: 1, type: 'stop' });
    expect(evaluate).toEqual({
      v: 1,
      type: 'evaluate',
      id: 'e1',
      code: 'setcpm(120/4)\nconst snareBuild = s("sd*4").gain(0.8)\nsnareBuild',
      loop: { start: 0, end: 1 },
      until: 1,
    });
    // The stop's own reply doesn't end the audition that is starting.
    t.fromPlayer({ v: 1, type: 'stopped' });
    t.fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    expect(t.status()).toHaveTextContent('Playing clip snareBuild');
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    // Same element, updated in place: focus stays on it.
    expect(t.playButton('snareBuild')).toBe(play);
    expect(play).toHaveAccessibleName('Pause snareBuild');

    await t.user.click(play);
    expect(t.sent().at(-1)).toEqual({ v: 1, type: 'pause' });
    t.fromPlayer({ v: 1, type: 'paused', id: 'e1', cycle: 0.5 });
    expect(t.status()).toHaveTextContent('Paused clip snareBuild');
    expect(play).toHaveAccessibleName('Play snareBuild');

    const before = t.sent().length;
    await t.user.click(play);
    // Resuming sends no stop, and starts from the held place, still one pass.
    expect(t.sent().slice(before)).toEqual([
      expect.objectContaining({ type: 'evaluate', id: 'e2', from: 0.5, until: 1 }),
    ]);
    t.fromPlayer({ v: 1, type: 'playing', id: 'e2' });
    // It ends itself after the pass.
    t.fromPlayer({ v: 1, type: 'stopped', id: 'e2' });
    expect(t.status()).toHaveTextContent('Ready');
    expect(play).toHaveAccessibleName('Play snareBuild');
  });

  it('Loop repeats the audition, and off ends it at the pass it is in', async () => {
    const t = setupTrack();
    t.fromPlayer({ v: 1, type: 'ready' });
    t.openCard();
    const loop = t.card()!.querySelector<HTMLButtonElement>('.cm-laneCard-loop')!;
    expect(loop).toHaveAttribute('aria-pressed', 'false');
    await t.user.click(loop);
    expect(loop).toHaveAttribute('aria-pressed', 'true');
    await t.user.click(t.playButton('tomFill'));
    const evaluate = t.sent().find((m) => m.type === 'evaluate')!;
    expect(evaluate).not.toHaveProperty('until');
    expect(evaluate.code).toBe('setcpm(120/4)\nconst tomFill = s("ht")\ntomFill');
    t.fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    t.fromPlayer({
      v: 1,
      type: 'clock',
      id: 'e1',
      at: performance.timeOrigin + performance.now(),
      cycle: 3.25,
      cps: 0.5,
    });
    await t.user.click(loop);
    expect(t.sent().at(-1)).toEqual({ v: 1, type: 'loop', loop: { start: 0, end: 1 }, until: 4 });
    await t.user.click(loop);
    expect(t.sent().at(-1)).toEqual({
      v: 1,
      type: 'loop',
      loop: { start: 0, end: 1 },
      until: null,
    });
  });

  it('the track’s Play ends an audition, and closing the card stops it', async () => {
    const t = setupTrack();
    t.fromPlayer({ v: 1, type: 'ready' });
    t.openCard();
    await t.user.click(t.playButton('snareBuild'));
    t.fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    await t.user.click(screen.getByRole('button', { name: 'Play' }));
    expect(t.sent().slice(-2)).toEqual([
      { v: 1, type: 'stop' },
      { v: 1, type: 'evaluate', id: 'e2', code: TRACK },
    ]);
    // A click outside the card closes it too; the track plays.
    t.fromPlayer({ v: 1, type: 'stopped' });
    t.fromPlayer({ v: 1, type: 'playing', id: 'e2' });
    expect(t.status()).toHaveTextContent('Playing');
    t.openCard();
    expect(t.playButton('snareBuild')).toHaveAccessibleName('Play snareBuild');

    // An audition stops the playing track first.
    await t.user.click(t.playButton('tomFill'));
    expect(t.sent().at(-2)).toEqual({ v: 1, type: 'stop' });
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
    t.fromPlayer({ v: 1, type: 'stopped' });
    t.fromPlayer({ v: 1, type: 'playing', id: 'e3' });
    const before = t.sent().length;
    act(() => {
      closeLaneCard(t.view);
    });
    expect(t.sent().slice(before)).toEqual([{ v: 1, type: 'stop' }]);
    expect(t.status()).toHaveTextContent('Ready');
  });

  it('keeps the start the user chose for a stopped track, and resets a playing one (review of #226)', async () => {
    const t = setupTrack();
    t.fromPlayer({ v: 1, type: 'ready' });
    const position = () => screen.getByRole('slider', { name: 'Position' });
    // Stopped, moved to the last bar: an audition leaves that start alone.
    fireEvent.keyDown(position(), { key: 'End' });
    t.openCard();
    await t.user.click(t.playButton('snareBuild'));
    t.fromPlayer({ v: 1, type: 'stopped' });
    t.fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    t.fromPlayer({ v: 1, type: 'stopped', id: 'e1' });
    await t.user.click(screen.getByRole('button', { name: 'Play' }));
    expect(t.sent().at(-1)).toMatchObject({ type: 'evaluate', id: 'e2', from: 2 });

    // Playing: an audition stops the track, which goes back to bar 1.
    t.fromPlayer({ v: 1, type: 'playing', id: 'e2' });
    t.openCard();
    await t.user.click(t.playButton('snareBuild'));
    t.fromPlayer({ v: 1, type: 'stopped' });
    t.fromPlayer({ v: 1, type: 'playing', id: 'e3' });
    t.fromPlayer({ v: 1, type: 'stopped', id: 'e3' });
    await t.user.click(screen.getByRole('button', { name: 'Play' }));
    expect(t.sent().at(-1)).toEqual({ v: 1, type: 'evaluate', id: 'e4', code: TRACK });
  });

  it('a Loop toggle made while the audition starts is sent once it plays (review of #226)', async () => {
    const t = setupTrack();
    t.fromPlayer({ v: 1, type: 'ready' });
    t.openCard();
    const loop = t.card()!.querySelector<HTMLButtonElement>('.cm-laneCard-loop')!;
    await t.user.click(t.playButton('snareBuild'));
    expect(t.sent().at(-1)).toMatchObject({ type: 'evaluate', until: 1 });
    // Still starting: nothing is sent yet.
    await t.user.click(loop);
    expect(loop).toHaveAttribute('aria-pressed', 'true');
    expect(t.sent().at(-1)).toMatchObject({ type: 'evaluate' });
    t.fromPlayer({ v: 1, type: 'stopped' });
    t.fromPlayer({ v: 1, type: 'playing', id: 'e1' });
    expect(t.sent().at(-1)).toEqual({
      v: 1,
      type: 'loop',
      loop: { start: 0, end: 1 },
      until: null,
    });
    // Toggled back and forth while starting: nothing extra once it plays.
    await t.user.click(loop); // off, sent at once (playing)
    const count = t.sent().length;
    await t.user.click(t.playButton('tomFill'));
    await t.user.click(loop); // on
    await t.user.click(loop); // off again, as sent
    t.fromPlayer({ v: 1, type: 'stopped' });
    t.fromPlayer({ v: 1, type: 'playing', id: 'e2' });
    expect(
      t
        .sent()
        .slice(count)
        .map((m) => m.type),
    ).toEqual(['stop', 'evaluate']);
  });

  it('shows a clip’s error in the card as text, and disables Play while the player loads', async () => {
    const t = setupTrack();
    t.openCard();
    expect(t.playButton('snareBuild')).toBeDisabled();
    t.fromPlayer({ v: 1, type: 'ready' });
    expect(t.playButton('snareBuild')).toBeEnabled();
    await t.user.click(t.playButton('snareBuild'));
    t.fromPlayer({ v: 1, type: 'stopped' });
    t.fromPlayer({ v: 1, type: 'error', id: 'e1', code: 'eval', message: '<b>bad</b> clip' });
    expect(t.card()!.querySelector('.cm-laneCard-error')).toHaveTextContent('<b>bad</b> clip');
    expect(t.card()!.querySelector('.cm-laneCard-error b')).toBeNull();
    expect(t.playButton('snareBuild')).toHaveAccessibleName('Play snareBuild');
  });
});

describe('muted lanes (2026-12-04)', () => {
  const CODE = [
    'const playlist = {',
    '  kick: "x x",',
    '  hats: "x -",',
    '}',
    'const lanes = {',
    "  kick: { color: 'orange', clips: { x: kick } },",
    "  hats: { color: 'blue', clips: { x: hats } },",
    '}',
    'function kick() { return s("bd") }',
    'function hats() { return s("hh") }',
  ].join('\n');

  it('plays a muted lane as rests, and applies a mute at once while playing', async () => {
    const user = userEvent.setup();
    render(<PatternPanel code={CODE} onCodeChange={() => {}} />);
    const frame = screen.getByTitle('Pattern player') as HTMLIFrameElement;
    const posted = vi.spyOn(frame.contentWindow!, 'postMessage');
    const fromPlayer = (data: object) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: { v: 1, ...data },
            origin: 'null',
            source: frame.contentWindow,
          }),
        );
      });
    const last = () => posted.mock.calls.at(-1)?.[0] as { type: string; code?: string };
    fromPlayer({ type: 'ready' });
    const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!;
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    act(() => view.dispatch({}));
    const mute = (lane: string) =>
      act(() => {
        screen
          .getByRole('button', { name: `Mute ${lane}` })
          .dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
      });

    mute('hats');
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(last()).toMatchObject({
      type: 'evaluate',
      code: CODE.replace('hats: "x -"', 'hats: "- -"'),
    });
    fromPlayer({ type: 'playing', id: 'e1' });
    // Unmuting while playing re-sends the code as it is.
    mute('hats');
    expect(last()).toMatchObject({ type: 'evaluate', id: 'e2', code: CODE });
  });
});
