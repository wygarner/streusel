import { expect, test, type Page } from '@playwright/test';

// Create's transport (#173) in the playlist header: the section row seeks, the corner loops. Pause
// and resume, in the real player and sandbox.

const PLAYER = 'iframe[title="Pattern player"]';
/** A playlist track with these sections ([name, bars]), playing `engine`. */
const playlist = (sections: [string, number][], engine: string) => {
  const steps = sections.flatMap(([name, bars]) => [name, ...Array<string>(bars - 1).fill('-')]);
  return [
    'const playlist = {',
    `  section: "${steps.join(' ')}",`,
    `  tone:    "${steps.map(() => 'x').join(' ')}",`,
    '}',
    'const lanes = {',
    "  tone: { color: 'orange', clips: { x: silence } },",
    '}',
    engine,
  ].join('\n');
};
// One bar a second. Each section plays its own pitch, so a heard note says where the track is.
const SONG = playlist(
  [
    ['intro', 30],
    ['build', 30],
    ['drop', 20],
  ],
  'setcps(1)\nstack(note("45*4").mask("<1!30 0!50>"), note("57*4").mask("<0!30 1!30 0!20>"), note("69*4").mask("<0!60 1!20>")).s("sawtooth").decay(.1).sustain(0)',
);
const [INTRO, BUILD, DROP] = [110, 220, 440];

interface Start {
  at: number;
  hz: number;
}

async function setEditor(page: Page, code: string) {
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}
async function play(page: Page, name = /^(Play|Update|Resume)$/) {
  await page.getByRole('button', { name }).click();
  const start = page.frameLocator(PLAYER).getByRole('button', { name: 'Click to start audio' });
  const playing = page.getByRole('status').filter({ hasText: 'Playing' });
  const first = await Promise.race([
    start.waitFor({ timeout: 15_000 }).then(() => 'start' as const),
    playing.waitFor({ timeout: 15_000 }).then(() => 'playing' as const),
  ]);
  if (first === 'start') await start.click();
  await expect(playing).toBeVisible({ timeout: 15_000 });
}
/** Every oscillator the player has started: when it starts (epoch ms) and its pitch. */
const starts = (page: Page) =>
  page
    .frameLocator(PLAYER)
    .locator('body')
    .evaluate(() => (window as unknown as { __starts: Start[] }).__starts);
const epoch = (page: Page) => page.evaluate(() => performance.timeOrigin + performance.now());
const slider = (page: Page) => page.getByRole('slider', { name: 'Position' });
/** Clicks bar `n` (from 1) on the section row, scrolling the playlist sideways to it first. */
async function seekTo(page: Page, n: number) {
  const cell = page.locator(`.cm-playlistHeader-bar[data-bar="${n - 1}"]`);
  await cell.evaluate((el) => {
    const bar = document.querySelector<HTMLElement>('.cm-playlistScrollbar-top')!;
    bar.scrollLeft = Math.max(0, el.offsetLeft - 40);
  });
  await page.waitForTimeout(50);
  const at = (await cell.boundingBox())!;
  const strip = (await slider(page).boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, strip.y + strip.height / 2);
}
const bar = async (page: Page) =>
  Number(/^Bar (\d+)/.exec((await slider(page).getAttribute('aria-valuetext'))!)![1]);
/** The pitches starting after `since`. */
const pitches = async (page: Page, since: number) => [
  ...new Set((await starts(page)).filter((s) => s.at > since).map((s) => s.hz)),
];
const seen = (page: Page, type: string) =>
  page.evaluate(
    (t) => (window as unknown as { __seen: string[] }).__seen.filter((s) => s === t).length,
    type,
  );

test.beforeEach(async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  await page.addInitScript(() => {
    const w = window as unknown as { __starts: Start[]; __seen: string[] };
    w.__starts = [];
    w.__seen = [];
    const original = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when = 0) {
      w.__starts.push({
        at:
          performance.timeOrigin +
          performance.now() +
          Math.max(0, when - this.context.currentTime) * 1000,
        hz: Math.round(this.frequency.value),
      });
      original.call(this, when);
    };
    window.addEventListener('message', (event) => {
      const type = (event.data as { type?: unknown } | null)?.type;
      if (event.origin === 'null' && typeof type === 'string') w.__seen.push(type);
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 20_000 });
  await setEditor(page, SONG);
});

test('pause holds the place, resume continues from it with the edits, and Stop goes back to bar 1', async ({
  page,
}) => {
  await play(page);
  await expect.poll(() => bar(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
  const asked = await epoch(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Paused' })).toBeVisible();
  const clicked = await epoch(page);
  const held = await bar(page);
  await page.waitForTimeout(2_000);
  const late = (await starts(page)).map((s) => s.at - clicked).filter((ms) => ms > 400);
  expect(late).toEqual([]);
  expect(clicked - asked).toBeLessThan(2_000);
  expect(await bar(page)).toBe(held);

  // Seeking while paused is silent. Edits made while paused are heard on Resume.
  const quiet = (await starts(page)).length;
  await seekTo(page, 61);
  await page.waitForTimeout(500);
  expect((await starts(page)).length).toBe(quiet);
  await setEditor(page, SONG.replace('69*4', '81*4'));
  const resumed = await epoch(page);
  await play(page, /^Resume$/);
  await expect.poll(() => pitches(page, resumed)).toEqual([880]);
  expect(await bar(page)).toBeGreaterThanOrEqual(61);

  await page.getByRole('button', { name: 'Stop' }).click();
  expect(await bar(page)).toBe(1);
  await page.waitForTimeout(500);
  const again = await epoch(page);
  await play(page, /^Play$/);
  await expect.poll(() => pitches(page, again)).toEqual([INTRO]);
});

test('resume continues from the paused place, however long the pause', async ({ page }) => {
  await play(page);
  await expect.poll(() => bar(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  const held = await bar(page);
  await page.waitForTimeout(4_000);
  await play(page, /^Resume$/);
  expect((await bar(page)) - held).toBeLessThanOrEqual(2);
  await expect.poll(() => bar(page)).toBeGreaterThan(held);
});

test('a seek while playing jumps within half a second, without evaluating again', async ({
  page,
}) => {
  await play(page);
  await expect.poll(async () => (await starts(page)).length).toBeGreaterThan(4);
  for (const [hz, first] of [
    [DROP, 61],
    [BUILD, 31],
  ] as const) {
    const asked = await epoch(page);
    await seekTo(page, first);
    await expect
      .poll(async () => (await starts(page)).some((s) => s.at > asked && s.hz === hz))
      .toBe(true);
    const heard = (await starts(page)).find((s) => s.at > asked && s.hz === hz)!;
    // The click itself takes a moment; the scheduler's share is checked in transport.test.ts.
    expect(heard.at - asked).toBeLessThan(700);
    await expect.poll(() => bar(page)).toBeGreaterThanOrEqual(first);
    expect(await bar(page)).toBeLessThan(first + 5);
    // Nothing from the place it left.
    await page.waitForTimeout(600);
    expect(await pitches(page, heard.at + 1)).toEqual([hz]);
  }
  expect(await seen(page, 'playing')).toBe(1);
  expect(await seen(page, 'stopped')).toBe(0);
});

test('play from a bar chosen while stopped, by mouse drag and by keyboard', async ({ page }) => {
  // The visible part of the strip: the header's clipped rows.
  const box = (await page.locator('.cm-playlistHeader-rows').boundingBox())!;
  const y = (await slider(page).boundingBox())!.y + 6;
  await page.mouse.move(box.x + 4, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.9, y, { steps: 5 });
  await page.mouse.move(box.x + box.width * 0.9, y - 60);
  await page.mouse.up();
  expect(await bar(page)).toBeGreaterThan(10);
  await slider(page).press('Home');
  expect(await bar(page)).toBe(1);
  await slider(page).press('PageUp');
  await slider(page).press('ArrowRight');
  expect(await bar(page)).toBe(10);
  await slider(page).press('End');
  expect(await bar(page)).toBe(80);
  await seekTo(page, 31);
  const asked = await epoch(page);
  await play(page, /^Play$/);
  await expect.poll(() => pitches(page, asked)).toEqual([BUILD]);
  // The file is untouched: still exactly the code typed.
  expect((await page.locator('.cm-line').allTextContents()).join('\n')).toBe(SONG);
});

test('the piano roll freezes on pause and follows a seek and a resume', async ({ page }) => {
  await setEditor(page, `${SONG}.color("orange").pianoroll()`);
  await play(page);
  const shot = () =>
    page
      .frameLocator(PLAYER)
      .locator('body')
      .evaluate(() => document.querySelector('canvas')!.toDataURL());
  /** Whether anything is drawn in the right half, ahead of the playhead. */
  const ahead = () =>
    page
      .frameLocator(PLAYER)
      .locator('body')
      .evaluate(() => {
        const c = document.querySelector('canvas')!;
        if (c.width === 0 || c.height === 0) return false;
        const from = Math.floor(c.width * 0.75);
        const d = c.getContext('2d')!.getImageData(from, 0, c.width - from, c.height).data;
        return d.some((value, i) => i % 4 === 3 && value > 0);
      });
  await expect.poll(ahead).toBe(true);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.waitForTimeout(200);
  const frozen = await shot();
  await page.waitForTimeout(600);
  expect(await shot()).toBe(frozen);

  await seekTo(page, 61);
  await play(page, /^Resume$/);
  await page.waitForTimeout(400);
  expect(await ahead()).toBe(true);
  await seekTo(page, 31);
  await page.waitForTimeout(500);
  expect(await ahead()).toBe(true);
  // Highlights follow: the code sounding is the build's.
  await expect
    .poll(async () => (await page.locator('.cm-strudel-playing').allTextContents()).join())
    .toContain('57');
});

test('leaving Create ends a pause and returns to bar 1', async ({ page }) => {
  await play(page);
  await expect.poll(() => bar(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  // The typed code is unsaved: leaving asks, and the code is kept on the way back or not, either way
  // playback has ended.
  await page.getByRole('link', { name: 'Library' }).click();
  await page.getByRole('button', { name: 'Leave without saving' }).click();
  await page.getByRole('link', { name: 'Create' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(await bar(page)).toBe(1);
});

test('at phone width nothing scrolls sideways, and there is no bar above the editor', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(slider(page)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await expect(page.getByRole('group', { name: 'Track position' })).toHaveCount(0);
  const corner = (await page.getByRole('button', { name: 'Loop section' }).boundingBox())!;
  expect(corner.x + corner.width).toBeLessThanOrEqual(390);
});

test('a section loops in time, and turning it off plays on', async ({ page }) => {
  // Four bars at two a second: a b (looped) c d, each its own pitch.
  await setEditor(
    page,
    playlist(
      [
        ['a', 1],
        ['b', 2],
        ['c', 1],
      ],
      'setcps(2)\nnote("<45 57 59 69>").s("sawtooth").decay(.1).sustain(0).color("orange").pianoroll()',
    ),
  );
  await seekTo(page, 2);
  const loop = page.getByRole('button', { name: 'Loop section' });
  await loop.click();
  await play(page, /^Play$/);
  await expect
    .poll(async () => (await starts(page)).length, { timeout: 15_000 })
    .toBeGreaterThan(8);
  const looped = await starts(page);
  expect(looped.map((s) => s.hz)).toEqual(looped.map((_, i) => (i % 2 ? 247 : 220)));
  const gaps = looped.slice(1).map((s, i) => s.at - looped[i]!.at);
  for (const gap of gaps) expect(Math.abs(gap - 500)).toBeLessThan(15);
  for (let i = 0; i < 10; i++) {
    expect([2, 3]).toContain(await bar(page));
    await page.waitForTimeout(100);
  }
  expect(await seen(page, 'playing')).toBe(1);

  await loop.click();
  await expect
    .poll(async () => (await starts(page)).some((s) => s.hz === 440), { timeout: 5_000 })
    .toBe(true);
  // In order from where it was: each pitch is followed by the next of the song.
  const all = (await starts(page)).map((s) => s.hz);
  expect(all[all.indexOf(440) - 1]).toBe(247);
  const after = await starts(page);
  for (const gap of after.slice(1).map((s, i) => s.at - after[i]!.at))
    expect(Math.abs(gap - 500)).toBeLessThan(15);
});

test('the loop starts again after Stop, and follows a section chosen while it plays', async ({
  page,
}) => {
  await seekTo(page, 31);
  await page.getByRole('button', { name: 'Loop section' }).click();
  await play(page, /^Play$/);
  await seekTo(page, 61);
  await expect.poll(async () => (await starts(page)).some((s) => s.hz === DROP)).toBe(true);
  // Near the section's end, it goes back to its start.
  await slider(page).press('End');
  await expect.poll(() => bar(page), { timeout: 5_000 }).toBe(80);
  await expect.poll(() => bar(page), { timeout: 5_000 }).toBe(61);
  await page.getByRole('button', { name: 'Stop' }).click();
  expect(await bar(page)).toBe(61);
});

test('a looped section’s piano roll shows it coming round', async ({ page }) => {
  // Only the looped bar has notes: anything drawn ahead of the playhead is a later pass.
  await setEditor(
    page,
    playlist(
      [
        ['a', 1],
        ['b', 1],
        ['c', 6],
      ],
      'setcps(2)\nnote("<~ 57 ~!6>").s("sawtooth").color("orange").pianoroll()',
    ),
  );
  await seekTo(page, 2);
  await page.getByRole('button', { name: 'Loop section' }).click();
  await play(page, /^Play$/);
  await page.waitForTimeout(1_000);
  const ahead = () =>
    page
      .frameLocator(PLAYER)
      .locator('body')
      .evaluate(() => {
        const c = document.querySelector('canvas')!;
        if (c.width === 0 || c.height === 0) return false;
        const from = Math.floor(c.width * 0.75);
        const d = c.getContext('2d')!.getImageData(from, 0, c.width - from, c.height).data;
        return d.some((value, i) => i % 4 === 3 && value > 0);
      });
  expect(await ahead()).toBe(true);
  await page.getByRole('button', { name: 'Loop section' }).click();
  await expect.poll(ahead, { timeout: 2_000, intervals: [50] }).toBe(false);
});
