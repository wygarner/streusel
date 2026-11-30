import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { routeSounds } from './fixtures/sounds';

// Keys audio in a preview-only player (#100, PR 2): held notes, release, latency, metronome and take.
// There is no Keys UI yet, so the test posts the typed messages to the Sounds page's preview player,
// which is the same player.html, and watches Web Audio inside the sandboxed frame. Playwright init
// scripts run in every frame, including opaque-origin ones; nothing is added to the product for this.

type AudioLog = {
  starts: {
    node: number;
    /** superdough also uses ConstantSourceNodes as timers (webAudioTimeout): those aren't sound. */
    timer: boolean;
    epoch: number;
    when: number;
    now: number;
    latency: number;
    freq: number | null;
    /** A sample's natural length in seconds (it can't sound longer unless looped), or null. */
    buffer: number | null;
    loop: boolean;
    loopBegin: number | null;
    loopEnd: number | null;
  }[];
  stops: { node: number; epoch: number; when: number; now: number }[];
  releases: { epoch: number; now: number }[];
  /** Key presses in this frame: when the browser created the event, and when the page first saw it. */
  keyDowns: { event: number; seen: number }[];
  /** When `key-off` messages reached this frame. */
  keyOffs: number[];
};

async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as Window & {
      __playerMessages?: unknown[];
      __audio?: AudioLog;
    };
    const epoch = () => performance.timeOrigin + performance.now();
    w.__audio = { starts: [], stops: [], releases: [], keyDowns: [], keyOffs: [] };
    const log = w.__audio;
    const ids = new WeakMap<object, number>();
    let next = 0;
    const idOf = (node: object) => {
      if (!ids.has(node)) ids.set(node, ++next);
      return ids.get(node)!;
    };
    // superdough drops a sample that would start late (Keys then retries it): it stops the source before
    // ever starting it, which throws, then runs a silent start/stop so `onended` fires
    // (releaseAudioNode). Such a source never sounds, so it isn't logged (#132). A source that was
    // started first always is, so a real early stop still shows.
    const started = new WeakSet<object>();
    const dropped = new WeakSet<object>();
    // AudioBufferSourceNode has its own start(when, offset, duration); hook it as well as the base.
    for (const proto of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
      const start = proto.start as (this: AudioScheduledSourceNode, ...args: number[]) => void;
      proto.start = function (this: AudioScheduledSourceNode, when?: number, ...rest: number[]) {
        if (dropped.has(this)) return start.call(this, when ?? 0, ...rest);
        started.add(this);
        const ctx = this.context as AudioContext;
        log.starts.push({
          node: idOf(this),
          timer: this instanceof ConstantSourceNode,
          epoch: epoch(),
          when: when ?? 0,
          now: ctx.currentTime,
          latency: (ctx.baseLatency ?? 0) + (ctx.outputLatency ?? 0),
          freq: this instanceof OscillatorNode ? this.frequency.value : null,
          buffer:
            this instanceof AudioBufferSourceNode && this.buffer && !this.loop
              ? this.buffer.duration / this.playbackRate.value
              : null,
          loop: this instanceof AudioBufferSourceNode && this.loop,
          loopBegin:
            this instanceof AudioBufferSourceNode && this.buffer
              ? this.loopStart / this.buffer.duration
              : null,
          loopEnd:
            this instanceof AudioBufferSourceNode && this.buffer
              ? this.loopEnd / this.buffer.duration
              : null,
        });
        return start.call(this, when ?? 0, ...rest);
      } as typeof proto.start;
    }
    const proto = AudioScheduledSourceNode.prototype;
    const stop = proto.stop;
    proto.stop = function (this: AudioScheduledSourceNode, when?: number) {
      if (!started.has(this)) {
        dropped.add(this);
        return stop.call(this, when);
      }
      log.stops.push({
        node: idOf(this),
        epoch: epoch(),
        when: when ?? 0,
        now: this.context.currentTime,
      });
      return stop.call(this, when);
    };
    const target = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (value, time, constant) {
      if (value === 0) log.releases.push({ epoch: epoch(), now: time });
      return target.call(this, value, time, constant);
    };
    window.addEventListener(
      'keydown',
      (e) => log.keyDowns.push({ event: performance.timeOrigin + e.timeStamp, seen: epoch() }),
      { capture: true },
    );
    window.addEventListener(
      'message',
      (e) => {
        if ((e.data as { type?: unknown } | null)?.type === 'key-off') log.keyOffs.push(epoch());
      },
      { capture: true },
    );
    if (window.parent === window) {
      w.__playerMessages = [];
      window.addEventListener('message', (event) => {
        if (event.origin === 'null') w.__playerMessages!.push(event.data);
      });
    }
  });
}

async function openPlayer(page: Page): Promise<Frame> {
  await routeSounds(page);
  await instrument(page);
  await page.goto('/sounds');
  const preview = page.getByRole('button', { name: 'Preview sawtooth', exact: true });
  await expect(preview).toBeEnabled({ timeout: 20_000 });
  // A user click starts audio (as the drawer's first interaction will); then stop the preview.
  await page.getByRole('searchbox', { name: 'Search sounds' }).fill('sawtooth');
  await preview.click();
  await expect(page.getByRole('button', { name: 'Stop sawtooth', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'Stop sawtooth', exact: true }).click();
  // Create's player is mounted too; the preview player is the one titled for the Sounds page.
  const handle = await page.locator('iframe[title="Sound preview player"]').elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error('player frame not found');
  return frame;
}

/** Posts a message to the preview player as the parent app does, returning the parent's epoch. */
function send(page: Page, message: Record<string, unknown>): Promise<number> {
  return page.evaluate((m) => {
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Sound preview player"]',
    )!;
    const sentAt = performance.timeOrigin + performance.now();
    frame.contentWindow!.postMessage({ v: 1, ...m }, '*');
    return sentAt;
  }, message);
}

const audio = (frame: Frame | Page) =>
  frame.evaluate(() => (window as Window & { __audio: AudioLog }).__audio);
const resetAudio = (frame: Frame | Page) =>
  frame.evaluate(() => {
    const log = (window as Window & { __audio: AudioLog }).__audio;
    log.starts = [];
    log.stops = [];
    log.releases = [];
    log.keyDowns = [];
    log.keyOffs = [];
  });
/** How far this frame's epoch clock (`timeOrigin + now()`) is behind the wall clock, in ms. */
const clockOffset = (frame: Frame | Page) =>
  frame.evaluate(() => Date.now() - (performance.timeOrigin + performance.now()));
const messages = (page: Page) =>
  page.evaluate(
    () =>
      (window as Window & { __playerMessages: { type: string; id?: string; code?: string }[] })
        .__playerMessages,
  );

async function load(page: Page, id: string, group: string, name: string) {
  await send(page, { type: 'keys-load', id, group, name });
  await expect
    .poll(async () => (await messages(page)).find((m) => m.id === id)?.type, { timeout: 15_000 })
    .toBe('loaded');
}

const SOUNDS: [group: string, name: string][] = [
  ['synths', 'triangle'],
  ['piano', 'piano'],
  ['vcsl', 'glockenspiel'],
  ['gm', 'gm_acoustic_bass'],
  ['dirt-samples', 'jvbass'],
];

/** Waits for `name`'s key-on to sound, then checks that nothing has released or stopped it. */
async function expectHeld(page: Page, frame: Frame, name: string) {
  await expect
    .poll(async () => (await audio(frame)).starts.filter((s) => !s.timer).length, {
      message: `${name} starts`,
    })
    .toBeGreaterThan(0);
  await page.waitForTimeout(600);
  const held = await audio(frame);
  // Only the nodes this note started count (superdough also tidies up after earlier sounds).
  const ours = new Set(held.starts.filter((s) => !s.timer).map((s) => s.node));
  expect(ours.size, `${name} started a sound`).toBeGreaterThan(0);
  expect(held.releases, `${name} is still held`).toHaveLength(0);
  if (name === 'jvbass') {
    const looped = held.starts.find((start) => ours.has(start.node) && start.loop);
    expect(looped, 'jvbass loops while held').toBeDefined();
    // The attack and decay are outside the repeated region: holding extends the tone instead of
    // replaying the full sample as a series of audible notes.
    expect(looped?.loopBegin).toBeGreaterThan(0.1);
    expect(looped?.loopEnd).toBeLessThan(0.3);
  }
  // Every stop scheduled so far for this note is the hold cap, or a sample's natural end.
  for (const stop of held.stops.filter((s) => ours.has(s.node))) {
    const started = held.starts.find((s) => s.node === stop.node)!;
    const natural = started.buffer === null ? Infinity : started.when + started.buffer;
    expect(
      // the hold cap, or no earlier than the sample's end, or cleanup after it already ended
      stop.when - stop.now > 10 || Math.max(stop.when, stop.now) >= natural - 0.02,
      `${name} not stopped early`,
    ).toBe(true);
  }
  return { held, ours };
}

test('a held key sounds until release, for synths, samples and soundfonts', async ({ page }) => {
  test.setTimeout(60_000);
  const frame = await openPlayer(page);
  for (const [i, [group, name]] of SOUNDS.entries()) {
    await load(page, `k${100 + i}`, group, name);
    await resetAudio(frame);
    await send(page, { type: 'key-on', voice: i, group, name, midi: 60 });
    const { held, ours } = await expectHeld(page, frame, name);

    const offAt = await send(page, { type: 'key-off', voice: i });
    await expect.poll(async () => (await audio(frame)).releases.length).toBeGreaterThan(0);
    const released = await audio(frame);
    expect(released.releases[0]!.epoch - offAt, `${name} released promptly`).toBeLessThan(50);
    const late = released.stops.slice(held.stops.length).filter((s) => ours.has(s.node));
    expect(late.length, `${name} sources stopped`).toBeGreaterThan(0);
    expect(late.every((s) => s.when - s.now < 0.5)).toBe(true);
    await send(page, { type: 'stop' });
  }
  expect((await messages(page)).filter((m) => m.type === 'error')).toEqual([]);
});

test('a sample dropped for starting late is retried, and the dropped source never counts (#132)', async ({
  page,
}) => {
  const [group, name] = ['piano', 'piano'];
  const frame = await openPlayer(page);
  await load(page, 'k150', group, name);
  // Hold the main thread past the key's lead while the sample's source is being made, once.
  await frame.evaluate(() => {
    const w = window as Window & { __lateDrops?: number };
    w.__lateDrops = 0;
    const proto = BaseAudioContext.prototype;
    const create = proto.createBufferSource;
    proto.createBufferSource = function (this: BaseAudioContext) {
      if (w.__lateDrops === 0) {
        w.__lateDrops = 1;
        const until = this.currentTime + 0.03;
        const deadline = performance.now() + 2000;
        while (this.currentTime < until && performance.now() < deadline);
      }
      return create.call(this);
    };
  });
  await resetAudio(frame);
  await send(page, { type: 'key-on', voice: 0, group, name, midi: 60 });
  await expectHeld(page, frame, name);
  const sounding = (await audio(frame)).starts.filter((s) => !s.timer);
  expect(
    await frame.evaluate(() => (window as Window & { __lateDrops?: number }).__lateDrops),
  ).toBe(1);
  // The retry's lead, not the first attempt's: the first one really was dropped.
  expect(sounding).toHaveLength(1);
  expect(sounding[0]!.when - sounding[0]!.now).toBeGreaterThan(0.02);
  await send(page, { type: 'key-off', voice: 0 });
});

test('Streusel adds little latency to a note (median ≤ 40 ms, p95 ≤ 70 ms)', async ({ page }) => {
  // Measured: the parent posting key-on → the note's scheduled start on the audio clock. The output
  // device's own latency (baseLatency + outputLatency) is reported separately: headless Chromium's fake
  // device reports ~200 ms, which says nothing about a real machine (player-sandbox.md § Keys).
  test.setTimeout(60_000);
  const frame = await openPlayer(page);
  const results: Record<string, { median: number; p95: number; device: number }> = {};
  for (const [i, [group, name]] of SOUNDS.entries()) {
    await load(page, `k${200 + i}`, group, name);
    const added: number[] = [];
    let device = 0;
    for (let n = 0; n < 20; n++) {
      await resetAudio(frame);
      const sentAt = await send(page, { type: 'key-on', voice: 5, group, name, midi: 60 + n });
      await expect
        .poll(async () => (await audio(frame)).starts.filter((s) => !s.timer).length, {
          message: `${name} note ${n}`,
        })
        .toBeGreaterThan(0);
      const first = (await audio(frame)).starts.find((s) => !s.timer)!;
      added.push(first.epoch - sentAt + Math.max(0, first.when - first.now) * 1000);
      device = first.latency * 1000;
      await send(page, { type: 'key-off', voice: 5 });
      await page.waitForTimeout(60);
    }
    added.sort((a, b) => a - b);
    results[name] = { median: added[10]!, p95: added[18]!, device };
  }
  console.log('[keys latency ms]', JSON.stringify(results));
  for (const [name, r] of Object.entries(results)) {
    expect(r.median, `${name} median`).toBeLessThanOrEqual(40);
    expect(r.p95, `${name} p95`).toBeLessThanOrEqual(70);
  }
});

test('the metronome clicks once per beat from startAt, accenting each bar', async ({ page }) => {
  const frame = await openPlayer(page);
  await load(page, 'k7', 'synths', 'triangle');
  await resetAudio(frame);
  const startAt = await page.evaluate(() => performance.timeOrigin + performance.now() + 300);
  await send(page, { type: 'metronome', id: 'k8', startAt, bpm: 240, beats: 8 });
  await expect.poll(async () => (await audio(frame)).starts.filter((s) => !s.timer).length).toBe(8);
  const clicks = (await audio(frame)).starts.filter((s) => !s.timer);
  expect(clicks.map((c) => (c.freq ?? 0) > 1500)).toEqual([
    true,
    false,
    false,
    false,
    true,
    false,
    false,
    false,
  ]);
  const gaps = clicks.slice(1).map((c, i) => c.when - clicks[i]!.when);
  for (const gap of gaps) expect(gap).toBeCloseTo(0.25, 3);
  // Stop cancels clicks not yet heard.
  await send(page, { type: 'stop' });
});

test('a take plays once from numbers the player turns into code, then stops', async ({ page }) => {
  const frame = await openPlayer(page);
  await resetAudio(frame);
  await send(page, {
    type: 'take',
    id: 'k9',
    group: 'synths',
    name: 'triangle',
    bpm: 240,
    grid: '1/4',
    bars: 1,
    root: 'D',
    scale: 'minor',
    steps: [
      [{ midi: 62, len: 1 }],
      [
        { midi: 65, len: 1 },
        { midi: 69, len: 1 },
      ],
      [],
      [],
    ],
  });
  await expect
    .poll(async () => (await messages(page)).filter((m) => m.id === 'k9').map((m) => m.type), {
      timeout: 10_000,
    })
    .toEqual(['playing', 'stopped']);
  expect((await audio(frame)).starts.length).toBeGreaterThanOrEqual(3);
});

/** A one-bar 1/4 triangle take message, plus overrides (#119). */
const clipMessage = (id: string, over: Record<string, unknown> = {}) => ({
  type: 'take',
  id,
  group: 'synths',
  name: 'triangle',
  bpm: 240,
  grid: '1/4',
  bars: 1,
  root: 'C',
  scale: 'major',
  steps: [
    [{ midi: 60, len: 1 }],
    [{ midi: 62, len: 1 }],
    [{ midi: 64, len: 1 }],
    [{ midi: 65, len: 1 }],
  ],
  ...over,
});

test('a looping clip keeps playing past one pass until stop, and reports when it started (#119)', async ({
  page,
}) => {
  const frame = await openPlayer(page);
  await resetAudio(frame);
  const sentAt = await send(page, clipMessage('k20', { loop: true }));
  await expect
    .poll(async () => (await messages(page)).find((m) => m.id === 'k20')?.type, { timeout: 10_000 })
    .toBe('playing');
  const playing = (await messages(page)).find((m) => m.id === 'k20') as { at?: number };
  // When the first step is heard: after the message was sent, and soon after.
  expect(playing.at).toBeGreaterThan(sentAt);
  expect(playing.at! - sentAt).toBeLessThan(3_000);
  // One pass at 240 BPM is 1 s; after 2.5 s more than one pass of four notes has started.
  await page.waitForTimeout(2_500);
  expect((await audio(frame)).starts.filter((x) => !x.timer).length).toBeGreaterThan(4);
  expect((await messages(page)).filter((m) => m.id === 'k20').map((m) => m.type)).toEqual([
    'playing',
  ]);
  await send(page, { type: 'stop' });
  await expect
    .poll(async () => (await messages(page)).some((m) => m.type === 'stopped' && !m.id))
    .toBe(true);
  const sounding = async () => (await audio(frame)).starts.filter((x) => !x.timer).length;
  const after = await sounding();
  await page.waitForTimeout(1_200);
  expect(await sounding()).toBe(after);
});

test('a clip plays from a scrub position to its end, then stops (#119)', async ({ page }) => {
  const frame = await openPlayer(page);
  await resetAudio(frame);
  // From step 2 of 4: e4 and f4 only, then stopped.
  await send(page, clipMessage('k21', { from: 2 }));
  await expect
    .poll(async () => (await messages(page)).filter((m) => m.id === 'k21').map((m) => m.type), {
      timeout: 10_000,
    })
    .toEqual(['playing', 'stopped']);
  const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
  const heard = (midi: number) =>
    notes.some((n) => n.freq !== null && Math.abs(n.freq - hz(midi)) < 1);
  const notes = (await audio(frame)).starts.filter((s) => !s.timer && s.freq !== null);
  expect([60, 62, 64, 65].map(heard)).toEqual([false, false, true, true]);
});

test('the player accepts a 32-bar clip (#119)', async ({ page }) => {
  await openPlayer(page);
  const steps = Array.from({ length: 32 * 4 }, (_, i) => (i === 0 ? [{ midi: 60, len: 1 }] : []));
  await send(page, clipMessage('k22', { bars: 32, steps, loop: true }));
  await expect
    .poll(async () => (await messages(page)).find((m) => m.id === 'k22')?.type, { timeout: 10_000 })
    .toBe('playing');
  await send(page, { type: 'stop' });
});

test('a continuous metronome clicks past 36 beats and stops on metronome-off (#119)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const frame = await openPlayer(page);
  await load(page, 'k23', 'synths', 'triangle');
  await resetAudio(frame);
  const startAt = await page.evaluate(() => performance.timeOrigin + performance.now() + 300);
  await send(page, { type: 'metronome', id: 'k24', startAt, bpm: 240 });
  // 240 BPM: 4 clicks a second, so 40 clicks take about 10 s.
  await expect
    .poll(async () => (await audio(frame)).starts.filter((s) => !s.timer).length, {
      timeout: 20_000,
    })
    .toBeGreaterThan(36);
  const clicks = (await audio(frame)).starts.filter((s) => !s.timer);
  const gaps = clicks.slice(1).map((c, i) => c.when - clicks[i]!.when);
  for (const gap of gaps) expect(gap).toBeCloseTo(0.25, 2);
  await send(page, { type: 'metronome-off' });
  await page.waitForTimeout(400); // clicks already scheduled within the 0.2 s horizon may sound
  const after = (await audio(frame)).starts.filter((s) => !s.timer).length;
  await page.waitForTimeout(1_000);
  expect((await audio(frame)).starts.filter((s) => !s.timer).length).toBe(after);
});

test('a preview-only player refuses Keys sounds outside its catalog or eligible pairs', async ({
  page,
}) => {
  await openPlayer(page);
  await send(page, { type: 'keys-load', id: 'k11', group: 'piano', name: 'not_a_sound' });
  await send(page, { type: 'key-on', voice: 0, group: 'gm', name: 'gm_not_loaded', midi: 60 });
  // Dirt is not a group-wide exception: any name except the curated jvbass fails the schema.
  await send(page, { type: 'keys-load', id: 'k13', group: 'dirt-samples', name: 'casio' });
  // A drum group fails the schema in the player and gets no reply at all.
  await send(page, { type: 'keys-load', id: 'k12', group: 'drum-machines', name: 'RolandTR808' });
  await expect
    .poll(async () =>
      (await messages(page)).filter((m) => m.type === 'error').map((m) => [m.id ?? null, m.code]),
    )
    .toEqual([
      ['k11', 'unknown_sound'],
      [null, 'unknown_sound'],
    ]);
  await page.waitForTimeout(300);
  expect((await messages(page)).some((m) => m.id === 'k12')).toBe(false);
  expect((await messages(page)).some((m) => m.id === 'k13')).toBe(false);
});

// ---- The Keys drawer in Create (PR 3).

async function openDrawer(page: Page, options: { missing?: string[] } = {}) {
  await routeSounds(page, options);
  await instrument(page);
  await page.goto('/create');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Keys' }).click();
  await expect(page.getByRole('region', { name: 'Keys' })).toBeVisible();
  await expect
    .poll(async () => (await messages(page)).some((m) => m.type === 'loaded'), { timeout: 20_000 })
    .toBe(true);
  const handle = await page.locator('iframe[title="Panel sound player"]').elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error('panel player frame not found');
  return frame;
}

const noPageScroll = (page: Page) =>
  page.evaluate(() => {
    const el = document.scrollingElement!;
    return el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth;
  });

test('the drawer plays a held key over a playing track, without stopping it', async ({ page }) => {
  const frame = await openDrawer(page);
  expect(await noPageScroll(page)).toBe(true);
  await page.getByRole('button', { name: 'Play' }).click();
  const status = page.getByRole('toolbar', { name: 'Track' }).getByRole('status');
  await expect(status).toHaveText('Playing', { timeout: 15_000 });

  await resetAudio(frame);
  const key = page
    .getByRole('group', { name: /^Keyboard/ })
    .getByRole('button', { name: /^E3, in scale/ });
  await key.hover();
  await page.mouse.down();
  await expect
    .poll(async () => (await audio(frame)).starts.filter((s) => !s.timer).length)
    .toBeGreaterThan(0);
  await expect(key).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
  await expect.poll(async () => (await audio(frame)).releases.length).toBeGreaterThan(0);
  await expect(status).toHaveText('Playing');

  // Computer keys play only with the keyboard focused.
  await resetAudio(frame);
  await page.getByRole('group', { name: /^Keyboard/ }).focus();
  await page.keyboard.down('KeyD');
  await expect
    .poll(async () => (await audio(frame)).starts.filter((s) => !s.timer).length)
    .toBeGreaterThan(0);
  await page.keyboard.up('KeyD');
  expect((await messages(page)).filter((m) => m.type === 'error')).toEqual([]);
});

for (const sound of [
  { group: 'synths', name: 'triangle' },
  { group: 'dirt-samples', name: 'jvbass' },
]) {
  test(`one key at a time cuts off the held key, with no restart (${sound.name}, #125)`, async ({
    page,
  }) => {
    await page.addInitScript(
      (stored) => {
        try {
          localStorage.setItem('streusel.keysSettings', stored);
        } catch {
          // The opaque-origin player frame has no storage.
        }
      },
      JSON.stringify({ sound, oneKey: true }),
    );
    const frame = await openDrawer(page);
    await expect(page.getByRole('checkbox', { name: 'One key at a time' })).toBeChecked();
    await expect(page.getByRole('button', { name: /^Sound:/ })).toContainText(sound.name);
    const board = page.getByRole('group', { name: /^Keyboard/ });
    const first = board.getByRole('button', { name: /^C3, root/ });
    const second = board.getByRole('button', { name: /^E3, in scale/ });
    const sounding = async () => (await audio(frame)).starts.filter((s) => !s.timer).length;

    await resetAudio(frame);
    await first.hover();
    await page.mouse.down();
    await expect.poll(sounding).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    expect((await audio(frame)).releases).toHaveLength(0);
    const firstStarts = await sounding();

    // The computer key, with the mouse still holding C3, cuts it off.
    await resetAudio(page);
    await page.keyboard.down('KeyD');
    await expect.poll(async () => (await audio(frame)).releases.length).toBeGreaterThan(0);
    const cut = await audio(frame);
    // Timed from the key event itself, so the test's own delay in sending it doesn't count. A failure
    // says where the time went (#135).
    const key = (await audio(page)).keyDowns[0]!;
    const released = cut.releases[0]!.epoch;
    const offMessage = cut.keyOffs[0];
    const ms = (n: number | undefined) => (n === undefined ? 'not seen' : `${n.toFixed(1)} ms`);
    const steps = [
      `event to page ${ms(key.seen - key.event)}`,
      `page to key-off in player ${ms(offMessage && offMessage - key.seen)}`,
      `key-off to release ${ms(offMessage && released - offMessage)}`,
      `wall clock ahead by: page ${ms(await clockOffset(page))}, player ${ms(await clockOffset(frame))}`,
    ].join('; ');
    expect(released - key.event, `cut off promptly (${steps})`).toBeLessThan(70);
    await expect.poll(sounding).toBeGreaterThan(firstStarts);
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await expect(second).toHaveAttribute('aria-pressed', 'true');

    // Releasing the newer key leaves silence; releasing the mouse afterwards does nothing.
    await page.keyboard.up('KeyD');
    await expect.poll(async () => (await audio(frame)).releases.length).toBeGreaterThan(1);
    const after = await sounding();
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await sounding(), 'the cut-off key never restarts').toBe(after);
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    expect((await messages(page)).filter((m) => m.type === 'error')).toEqual([]);
  });
}

test('a clip played over the track starts on the track’s bar line, at its tempo (#119)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openDrawer(page);
  const editor = page.getByTestId('code-editor').locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText('setcpm(100/4)\nnote("c2*4").s("triangle")');
  const drawer = page.getByRole('region', { name: 'Keys' });
  // The drawer's own tempo differs, so the clip's 100 BPM can only come from the track.
  await drawer.getByRole('spinbutton', { name: /^Tempo/ }).fill('160');
  await drawer.getByRole('spinbutton', { name: /^Tempo/ }).press('Enter');
  await drawer.getByRole('combobox', { name: /^Grid/ }).selectOption('1/4');

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const status = page.getByRole('toolbar', { name: 'Track' }).getByRole('status');
  await expect(status).toHaveText('Playing', { timeout: 15_000 });
  type Clock = { type: string; at: number; cycle: number; cps: number };
  const clocks = async () =>
    (await messages(page)).filter((m) => m.type === 'clock') as unknown as Clock[];
  await expect.poll(async () => (await clocks()).length, { timeout: 10_000 }).toBeGreaterThan(0);

  await drawer.getByRole('group', { name: /^Keyboard/ }).focus();
  const pressedAt = await page.evaluate(() => performance.timeOrigin + performance.now());
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(150);
  await page.keyboard.up('KeyA');
  await drawer.getByRole('button', { name: 'Record' }).click();
  await expect(status).toHaveText('Playing'); // Record never stops the file

  const clip = drawer.getByRole('region', { name: 'Clip' });
  await expect(clip.getByRole('status').first()).toContainText('100 BPM');
  await expect(clip.getByRole('status').first()).toContainText('starts on the track’s bar line');

  // Where the note should sit, from the track's clock: steps (quarters) after the bar line at or
  // before it (half a step early counts as on the line, as in initialClip).
  const clock = (await clocks()).at(-1)!;
  const beatMs = 60_000 / 100;
  const cycleAt = (t: number) => clock.cycle + ((t - clock.at) * clock.cps) / 1000;
  const barLine =
    clock.at + ((Math.floor(cycleAt(pressedAt + beatMs / 2)) - clock.cycle) * 1000) / clock.cps;
  const expected = Math.floor((pressedAt - barLine) / beatMs);
  const label = (await clip
    .getByRole('group', { name: 'Clip timeline' })
    .getByRole('img')
    .first()
    .getAttribute('aria-label'))!;
  const [, bar, beat] = /bar (-?\d+), beat (\d+)/.exec(label)!;
  const position = (Number(bar) - 1) * 4 + (Number(beat) - 1);
  // Within one grid step of the track's bar line.
  expect(Math.abs(position - expected)).toBeLessThanOrEqual(1);
});

test('at phone width the drawer fits without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await openDrawer(page);
  expect(await noPageScroll(page)).toBe(true);
  await expect(page.getByRole('group', { name: /^Keyboard/ })).toBeVisible();
});

// ---- Recording, take and Insert (PR 4).

test('play, Record the last 30 seconds, trim, loop, insert, and it plays without an error (#119)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openDrawer(page);
  await page.getByRole('button', { name: /^Sound:/ }).click();
  const soundDialog = page.getByRole('dialog', { name: 'Choose a sound' });
  await soundDialog.getByRole('searchbox', { name: 'Search pitched sounds' }).fill('jvbass');
  await soundDialog.getByRole('button', { name: 'jvbass', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Sound:/ })).toContainText('jvbass', {
    timeout: 15_000,
  });
  // Clear the file so the clip is the whole track; the default tempo then comes from no setcpm.
  await page.getByTestId('code-editor').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');

  const drawer = page.getByRole('region', { name: 'Keys' });
  await expect(drawer.getByTestId('capture-indicator')).toContainText('Last 30 s');
  await drawer.getByRole('spinbutton', { name: /^Tempo/ }).fill('240');
  await drawer.getByRole('spinbutton', { name: /^Tempo/ }).press('Enter');
  await drawer.getByRole('combobox', { name: /^Grid/ }).selectOption('1/4');

  // Just play: no count-in, Play stays available. At 240 BPM a quarter note is 250 ms: C, a rest, E,
  // then G a beat later.
  const keyboard = drawer.getByRole('group', { name: /^Keyboard/ });
  await keyboard.focus();
  for (const [key, hold, gap] of [
    ['KeyA', 150, 350],
    ['KeyD', 150, 100],
    ['KeyG', 150, 100],
  ] as const) {
    await page.keyboard.down(key);
    await page.waitForTimeout(hold);
    await page.keyboard.up(key);
    await page.waitForTimeout(gap);
  }
  await drawer.getByRole('button', { name: 'Record' }).click();

  const clip = drawer.getByRole('region', { name: 'Clip' });
  await expect(clip).toBeVisible();
  await expect(clip.getByRole('status').first()).toContainText(
    /240 BPM · 1\/4 grid · jvbass · 3 notes/,
  );
  const view = clip.getByLabel('Clip code');
  await expect(view).toContainText('c3');
  await expect(view).toContainText('g3');

  // Trim G off with the end handle from the keyboard; it stays shown, struck through.
  const end = clip.getByRole('slider', { name: 'Clip end', exact: true });
  await end.focus();
  for (let i = 0; i < 8; i++) {
    if (/2 notes/.test((await clip.getByRole('status').first().textContent()) ?? '')) break;
    await page.keyboard.press('ArrowLeft');
  }
  await expect(clip.getByRole('status').first()).toContainText('2 notes');
  await expect(view).toContainText('g3');

  // Loop: still playing after more than one pass, until Pause.
  await clip.getByRole('button', { name: 'Play clip' }).click();
  await expect(clip.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1_500);
  await expect(clip.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(view.locator('[aria-current="true"]')).toHaveCount(1);
  await clip.getByRole('button', { name: 'Pause' }).click();
  await expect(clip.getByRole('button', { name: 'Play clip' })).toBeVisible();

  await expect(clip).toContainText('doesn’t set a tempo');
  await clip.getByRole('button', { name: 'Insert' }).click();
  const text = (await page.getByTestId('code-editor').locator('.cm-content').innerText()).trim();
  expect(text).toMatch(
    /^\/\/ Keys: 1 bar, 240 BPM, 1\/4 grid, jvbass, C major\nnote\("[^"]+"\)\.s\("jvbass"\)$/,
  );
  expect(text).toMatch(/\bc3\b/);
  expect(text).toMatch(/\be3\b/);
  expect(text).not.toMatch(/\bg3\b/);
  // Insert never plays.
  const status = page.getByRole('toolbar', { name: 'Track' }).getByRole('status');
  await expect(status).not.toHaveText('Playing');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(status).toHaveText('Playing', { timeout: 15_000 });
  await expect(page.getByText('The pattern has an error.')).toHaveCount(0);
});

test('the sound selector is a modal, fully on screen, and choosing loads the sound (#107)', async ({
  page,
}) => {
  await openDrawer(page);
  await page.getByRole('button', { name: /^Sound:/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose a sound' });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  await expect(dialog.getByRole('button', { name: 'Synths' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(dialog.getByRole('button', { name: 'Piano' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await dialog.getByRole('searchbox', { name: 'Search pitched sounds' }).fill('jvbass');
  await expect(dialog.getByRole('button', { name: 'Dirt samples' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(dialog.getByText('casio')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'jvbass', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: /^Sound:/ })).toContainText('jvbass', {
    timeout: 15_000,
  });
});

test('a failed jvbass load keeps piano active and reports accessible text', async ({ page }) => {
  await openDrawer(page, { missing: ['jvbass/'] });
  await page.getByRole('button', { name: /^Sound:/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose a sound' });
  await dialog.getByRole('searchbox', { name: 'Search pitched sounds' }).fill('jvbass');
  await dialog.getByRole('button', { name: 'jvbass', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Couldn’t load jvbass. Still using piano.' }),
  ).toHaveText('Couldn’t load jvbass. Still using piano.', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: /^Sound:/ })).toContainText('piano');
});

// ---- Audio the browser hasn't allowed yet: the drawer left open loads with the page.

/**
 * Loads Create with the drawer left open, in a browser that refuses audio in a frame until
 * `__allowAudio` is set there (`click`: by a click inside it; otherwise by the test).
 */
async function openBlocked(page: Page, options: { click: boolean }) {
  await routeSounds(page);
  await instrument(page);
  await page.addInitScript(({ click }) => {
    const w = window as Window & { __allowAudio?: boolean };
    if (w.parent === w) localStorage.setItem('streusel.keysOpen', '1');
    const proto = BaseAudioContext.prototype;
    const state = Object.getOwnPropertyDescriptor(proto, 'state')!.get!;
    Object.defineProperty(proto, 'state', {
      get(this: BaseAudioContext) {
        return w.__allowAudio ? (state.call(this) as string) : 'suspended';
      },
    });
    const resume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function () {
      return w.__allowAudio ? resume.call(this) : new Promise<void>(() => undefined);
    };
    if (click) window.addEventListener('click', () => (w.__allowAudio = true), { capture: true });
  }, options);
  await page.goto('/create');
  await expect
    .poll(async () => (await messages(page)).some((m) => m.type === 'loaded'), { timeout: 20_000 })
    .toBe(true);
  const handle = await page.locator('iframe[title="Panel sound player"]').elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error('panel player frame not found');
  // Past the player's wait for audio, so a late report would show.
  await page.waitForTimeout(600);
  const key = page
    .getByRole('group', { name: /^Keyboard/ })
    .getByRole('button', { name: /^E3, in scale/ });
  return { frame, key, start: frame.getByRole('button', { name: 'Click to start audio' }) };
}
const blockedCount = async (page: Page) =>
  (await messages(page)).filter((m) => m.code === 'audio_blocked').length;
const sounding = async (frame: Frame) => (await audio(frame)).starts.filter((s) => !s.timer).length;

test('a drawer left open never asks to start audio on page load; a blocked note does', async ({
  page,
}) => {
  const { frame, key, start } = await openBlocked(page, { click: true });
  expect(await blockedCount(page)).toBe(0);
  await expect(start).toBeHidden();

  await key.click();
  await expect(start).toBeVisible();
  const bar = page.locator('iframe[title="Panel sound player"]');
  expect((await bar.boundingBox())!.height).toBeGreaterThan(0);
  await start.click();
  // The whole bar goes, not just its button.
  await expect(start).toBeHidden();
  await expect.poll(async () => (await bar.boundingBox())?.height ?? 0).toBe(0);
  await resetAudio(frame);
  await key.click();
  await expect.poll(() => sounding(frame)).toBeGreaterThan(0);
});

test('a first note released before audio starts is short, never stuck', async ({ page }) => {
  const { frame, key } = await openBlocked(page, { click: false });
  await resetAudio(frame);
  await key.hover();
  await page.mouse.down();
  await page.mouse.up();
  await frame.evaluate(() => ((window as Window & { __allowAudio?: boolean }).__allowAudio = true));
  await expect.poll(() => sounding(frame)).toBeGreaterThan(0);
  await expect.poll(async () => (await audio(frame)).releases.length).toBeGreaterThan(0);
  expect(await blockedCount(page)).toBe(0);
});

// ---- Dragging the clip's handles.

/** Opens the drawer, plays eight quarter notes at 240 BPM and records them as a clip. */
async function recordClip(page: Page) {
  await openDrawer(page);
  const drawer = page.getByRole('region', { name: 'Keys' });
  await drawer.getByRole('spinbutton', { name: /^Tempo/ }).fill('240');
  await drawer.getByRole('spinbutton', { name: /^Tempo/ }).press('Enter');
  await drawer.getByRole('combobox', { name: /^Grid/ }).selectOption('1/4');
  await drawer.getByRole('group', { name: /^Keyboard/ }).focus();
  for (const key of ['KeyA', 'KeyD', 'KeyG', 'KeyA', 'KeyD', 'KeyG', 'KeyA', 'KeyD']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(180);
    await page.keyboard.up(key);
    await page.waitForTimeout(70);
  }
  await drawer.getByRole('button', { name: 'Record' }).click();
  const clip = drawer.getByRole('region', { name: 'Clip' });
  await expect(clip).toBeVisible();
  return clip;
}
const centre = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const notesIn = async (clip: Locator) =>
  Number(/(\d+) notes?/.exec((await clip.getByRole('status').first().textContent()) ?? '')?.[1]);

for (const which of ['start', 'end'] as const) {
  test(`one drag moves the code’s ${which} handle across several segments and back`, async ({
    page,
  }) => {
    const clip = await recordClip(page);
    const code = clip.getByLabel('Clip code');
    const before = await notesIn(clip);
    const handle = code.locator(`[data-handle="${which}"]`);
    await handle.scrollIntoViewIfNeeded();
    const tokens = code.locator('[data-inside]').filter({ hasText: /[a-g]#?\d/ });
    const n = await tokens.count();
    expect(n).toBeGreaterThanOrEqual(6);
    const path = which === 'start' ? [1, 2, 3, 4] : [n - 2, n - 3, n - 4, n - 5];
    // Where the segments are when the drag starts: they must not move under the pointer.
    const at = [];
    for (const i of path) at.push(await centre(tokens.nth(i)));
    const text = await code.textContent();
    const from = await centre(handle);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    const counts = [];
    for (const p of at) {
      await page.mouse.move(p.x, p.y, { steps: 4 });
      counts.push(await notesIn(clip));
      expect(await code.textContent()).toBe(text);
    }
    // Each segment passed takes one more note off, live, in a single drag.
    expect(counts[3]! - counts[0]!).toBeLessThanOrEqual(-3);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(counts[3]).toBeLessThan(before - 2);
    for (const p of [...at].reverse()) await page.mouse.move(p.x, p.y, { steps: 4 });
    expect(await notesIn(clip)).toBe(counts[0]);
    await page.mouse.up();
    // Released: moving the pointer does nothing more.
    const now = await notesIn(clip);
    await page.mouse.move(at[3]!.x, at[3]!.y, { steps: 4 });
    expect(await notesIn(clip)).toBe(now);
  });

  test(`dragging the timeline’s ${which} handle follows the pointer and nothing else moves`, async ({
    page,
  }) => {
    const clip = await recordClip(page);
    const timeline = clip.getByRole('group', { name: 'Clip timeline' });
    const handle = timeline.locator(`[data-handle="${which}"]`);
    await handle.scrollIntoViewIfNeeded();
    const notes = () =>
      timeline
        .locator('rect[role="img"]')
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x * 10) / 10));
    const drawn = await notes();
    const frame = (await timeline.boundingBox())!;
    const other = timeline.locator(`[data-handle="${which === 'start' ? 'end' : 'start'}"]`);
    const otherAt = (await centre(other)).x;
    const from = await centre(handle);
    const dir = which === 'start' ? 1 : -1;
    const room = Math.abs(otherAt - from.x);
    // One grid step in px: the 8-note clip is about 8 steps wide.
    const stepPx = room / 8;
    await page.mouse.move(from.x + dir, from.y);
    await page.mouse.down();
    let last = 0;
    for (let i = 1; i <= 24; i++) {
      const moved = (room * 0.7 * i) / 24;
      await page.mouse.move(from.x + dir * (1 + moved), from.y);
      const went = dir * ((await centre(handle)).x - from.x);
      expect(Math.abs(went - moved), `move ${i} follows the pointer`).toBeLessThan(stepPx);
      expect(went, `move ${i} never goes back`).toBeGreaterThanOrEqual(last - 0.2);
      last = went;
      expect(await notes()).toEqual(drawn);
      const b = (await timeline.boundingBox())!;
      expect([b.x, b.y, b.width]).toEqual([frame.x, frame.y, frame.width]);
      expect(Math.abs((await centre(other)).x - otherAt)).toBeLessThan(1);
    }
    expect(last).toBeGreaterThan(room * 0.5);
    // Far past the other handle: it stops one step short of it instead of sticking where it was.
    await page.mouse.move(from.x + dir * room * 1.2, from.y);
    await expect.poll(() => notesIn(clip)).toBeLessThanOrEqual(1);
    await page.mouse.up();
    // Letting go isn't a click on the timeline: the position doesn't move there.
    await expect(clip.getByRole('slider', { name: 'Position' })).toHaveValue('0');
  });
}
