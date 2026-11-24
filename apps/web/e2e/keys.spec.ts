import { expect, test, type Frame, type Page } from '@playwright/test';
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
  }[];
  stops: { node: number; epoch: number; when: number; now: number }[];
  releases: { epoch: number; now: number }[];
};

async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as Window & {
      __playerMessages?: unknown[];
      __audio?: AudioLog;
    };
    const epoch = () => performance.timeOrigin + performance.now();
    w.__audio = { starts: [], stops: [], releases: [] };
    const log = w.__audio;
    const ids = new WeakMap<object, number>();
    let next = 0;
    const idOf = (node: object) => {
      if (!ids.has(node)) ids.set(node, ++next);
      return ids.get(node)!;
    };
    // AudioBufferSourceNode has its own start(when, offset, duration); hook it as well as the base.
    for (const proto of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
      const start = proto.start as (this: AudioScheduledSourceNode, ...args: number[]) => void;
      proto.start = function (this: AudioScheduledSourceNode, when?: number, ...rest: number[]) {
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
        });
        return start.call(this, when ?? 0, ...rest);
      } as typeof proto.start;
    }
    const proto = AudioScheduledSourceNode.prototype;
    const stop = proto.stop;
    proto.stop = function (this: AudioScheduledSourceNode, when?: number) {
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

const audio = (frame: Frame) =>
  frame.evaluate(() => (window as Window & { __audio: AudioLog }).__audio);
const resetAudio = (frame: Frame) =>
  frame.evaluate(() => {
    const log = (window as Window & { __audio: AudioLog }).__audio;
    log.starts = [];
    log.stops = [];
    log.releases = [];
  });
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
];

test('a held key sounds until release, for synths, samples and soundfonts', async ({ page }) => {
  test.setTimeout(60_000);
  const frame = await openPlayer(page);
  for (const [i, [group, name]] of SOUNDS.entries()) {
    await load(page, `k${100 + i}`, group, name);
    await resetAudio(frame);
    await send(page, { type: 'key-on', voice: i, group, name, midi: 60 });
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

test('a preview-only player refuses Keys sounds outside its catalog or pitched groups', async ({
  page,
}) => {
  await openPlayer(page);
  await send(page, { type: 'keys-load', id: 'k11', group: 'piano', name: 'not_a_sound' });
  await send(page, { type: 'key-on', voice: 0, group: 'gm', name: 'gm_not_loaded', midi: 60 });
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
});

// ---- The Keys drawer in Create (PR 3).

async function openDrawer(page: Page) {
  await routeSounds(page);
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

test('at phone width the drawer fits without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await openDrawer(page);
  expect(await noPageScroll(page)).toBe(true);
  await expect(page.getByRole('group', { name: /^Keyboard/ })).toBeVisible();
});
