import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './fixtures/api';

// The playlist section (#221): one playlist object whose rows don't wrap and scroll sideways together,
// with pinned lane names, a sticky header of bar numbers and section names, two scrollbars in step,
// zebra rows, bar selection, copy and paste-insert, the right-click menu and Add lane.

test.beforeEach(async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
});

const editor = (page: Page) => page.locator('.cm-content');
const scroller = (page: Page) => page.locator('.cm-scroller');
const header = (page: Page) => page.locator('.cm-playlistHeader');
const topBar = (page: Page) => page.locator('.cm-playlistScrollbar-top');
const bottomBar = (page: Page) => page.locator('.cm-playlistScrollbar-bottom');

const BARS = 64;
const row = (key: string, step: (i: number) => string) =>
  `  ${key}: "${Array.from({ length: BARS }, (_, i) => step(i)).join(' ')}",`;

/** A playlist-layout track: 64 bars, 6 lanes and a section row. */
export function playlistTrack(): string {
  const names = ['intro', 'verse', 'chorus', 'bridge'];
  return [
    '// MARK: PLAYLIST',
    'const playlist = {',
    row('section', (i) => (i % 16 === 0 ? names[i / 16]! : '-')),
    row('kick   ', () => 'x'),
    row('hats   ', (i) => (i % 2 ? 'h' : '-')),
    row('bass   ', (i) => (i % 8 === 3 ? '[i i]' : 'i')),
    row('chords ', (i) => (i < 16 ? '-' : 'c')),
    row('lead   ', (i) => (i >= 32 ? 'l' : '-')),
    row('fills  ', (i) => (i % 16 === 15 ? 's' : i % 16 === 14 ? 't' : '-')),
    '}',
    '',
    '// MARK: LANES',
    'const lanes = {',
    "  kick:   { color: 'orange', clips: { x: kick } },",
    "  hats:   { color: 'yellow', clips: { h: hats } },",
    "  bass:   { color: 'blue', clips: { i: bass } },",
    "  chords: { color: 'green', clips: { c: chords } },",
    "  lead:   { color: 'purple', clips: { l: lead } },",
    "  fills:  { color: 'red', clips: { s: snareBuild, t: tomFill } },",
    '}',
    '',
    '// MARK: CLIPS',
    'const kick = s("bd*4")',
    'const hats = s("hh*8")',
    'const bass = note("c2 eb2").s("sawtooth")',
    'const chords = note("<c3 e3 g3>").s("piano")',
    'const lead = note("c5 d5 e5 g5").s("triangle")',
    'const snareBuild = s("sd*8")',
    'const tomFill = s("ht mt lt")',
    '',
    '// MARK: ENGINE',
    '// A long comment line that should keep wrapping like every other line outside the playlist section does today in Create.',
    'stack(kick, hats, bass)',
  ].join('\n');
}

async function open(page: Page, code: string, width = 1200) {
  await mockApi(page);
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/create');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
  await page.keyboard.press('ControlOrMeta+Home');
  await expect(header(page)).toBeVisible();
}

/** The line element holding `text`. */
const lineWith = (page: Page, text: string) =>
  editor(page).locator('.cm-line', { hasText: text }).first();

/** Screen x of the `n`th step (0-based) in the row for `lane`. */
async function stepX(page: Page, lane: string, n: number) {
  return lineWith(page, `${lane}`).evaluate(
    (line, [lane, n]) => {
      const text = line.textContent ?? '';
      const quote = text.indexOf('"');
      // Walk the steps of the row's text to find the n-th step's start offset.
      const body = text.slice(quote + 1);
      let depth = 0;
      let count = -1;
      let start = -1;
      for (let i = 0; i < body.length; i++) {
        const ch = body[i]!;
        if (depth === 0 && ch !== ' ' && (i === 0 || body[i - 1] === ' ')) {
          count++;
          if (count === n) {
            start = i;
            break;
          }
        }
        if (ch === '[' || ch === '<') depth++;
        if (ch === ']' || ch === '>') depth--;
      }
      if (start < 0) throw new Error(`no step ${n} in ${lane}`);
      // Find the DOM text position for offset quote+1+start.
      const target = quote + 1 + start;
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      let seen = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const len = node.textContent!.length;
        if (seen + len > target) {
          const range = document.createRange();
          range.setStart(node, target - seen);
          range.setEnd(node, target - seen + 1);
          const r = range.getBoundingClientRect();
          return r.left;
        }
        seen += len;
      }
      throw new Error('offset not found');
    },
    [lane, n] as const,
  );
}

/** Scrolls the rows to `x` with the bottom scrollbar and waits until the top one follows. */
async function scrollRows(page: Page, x: number) {
  await bottomBar(page).evaluate((b, x) => (b.scrollLeft = x), x);
  const max = await bottomBar(page).evaluate((b) => b.scrollWidth - b.clientWidth);
  await expect.poll(() => topBar(page).evaluate((b) => b.scrollLeft)).toBe(Math.min(x, max));
}

async function barX(page: Page, n: number) {
  const box = await header(page).locator(`[data-bar="${n}"]`).boundingBox();
  return box!.x;
}

test('rows do not wrap; lines outside the section still wrap', async ({ page }) => {
  await open(page, playlistTrack());
  const lineHeight = await lineWith(page, 'MARK: PLAYLIST').evaluate(
    (l) => l.getBoundingClientRect().height,
  );
  for (const lane of ['kick', 'bass', 'fills', 'section'])
    expect(
      await lineWith(page, `${lane}`).evaluate((l) => l.getBoundingClientRect().height),
    ).toBeLessThan(lineHeight * 1.5);
  const comment = lineWith(page, 'A long comment line');
  await comment.scrollIntoViewIfNeeded();
  await page.setViewportSize({ width: 700, height: 900 });
  expect(await comment.evaluate((l) => l.getBoundingClientRect().height)).toBeGreaterThan(
    lineHeight * 1.5,
  );
  // The editor itself never scrolls sideways.
  expect(await scroller(page).evaluate((s) => s.scrollWidth - s.clientWidth)).toBeLessThanOrEqual(
    1,
  );
});

test('both scrollbars move every row together; lane names stay put', async ({ page }) => {
  await open(page, playlistTrack());
  const keyBefore = await lineWith(page, 'bass').locator('.cm-playlistKey').boundingBox();
  const step0 = await stepX(page, 'bass', 10);
  await bottomBar(page).evaluate((b) => (b.scrollLeft = 200));
  await expect.poll(() => topBar(page).evaluate((b) => b.scrollLeft)).toBe(200);
  const step1 = await stepX(page, 'bass', 10);
  expect(step0 - step1).toBeCloseTo(200, 0);
  expect(await lineWith(page, 'bass').locator('.cm-playlistKey').boundingBox()).toEqual(keyBefore);
  await topBar(page).evaluate((b) => (b.scrollLeft = 50));
  await expect.poll(() => bottomBar(page).evaluate((b) => b.scrollLeft)).toBe(50);
  // Shift+wheel over a row scrolls sideways.
  const box = (await lineWith(page, 'kick').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, 120);
  await page.keyboard.up('Shift');
  await expect.poll(() => bottomBar(page).evaluate((b) => b.scrollLeft)).toBeGreaterThan(50);
});

test('header bar numbers line up with each row, also after scrolling', async ({ page }) => {
  await open(page, playlistTrack());
  for (const scroll of [0, 300]) {
    await scrollRows(page, scroll);
    for (const n of [0, 3, 4, 12, 20]) {
      const bar = await barX(page, n);
      for (const lane of ['kick', 'bass', 'fills', 'section'])
        expect(Math.abs((await stepX(page, lane, n)) - bar)).toBeLessThanOrEqual(1);
    }
  }
  await expect(header(page).locator('.cm-playlistHeader-section')).toHaveText([
    'intro',
    'verse',
    'chorus',
    'bridge',
  ]);
});

test('clicking a scrolled step puts the caret on it; moving the caret reveals it', async ({
  page,
}) => {
  await open(page, playlistTrack());
  await scrollRows(page, 400);
  const y = (await lineWith(page, 'fills').boundingBox())!;
  const x = await stepX(page, 'fills', 30);
  await page.mouse.click(x + 2, y.y + y.height / 2);
  await page.keyboard.type('Q');
  await expect(lineWith(page, 'fills')).toContainText('Qt');
  await page.keyboard.press('ControlOrMeta+z');
  // The caret is revealed at either end of the row.
  await page.keyboard.press('Home');
  await expect.poll(() => bottomBar(page).evaluate((b) => b.scrollLeft)).toBe(0);
  const max = await bottomBar(page).evaluate((b) => b.scrollWidth - b.clientWidth);
  expect(max).toBeGreaterThan(300);
  await page.keyboard.press('End');
  await expect
    .poll(() => bottomBar(page).evaluate((b) => b.scrollLeft))
    .toBeGreaterThanOrEqual(max - 1);
});

test('a step card opens on the hovered letter of a scrolled row', async ({ page }) => {
  await open(page, playlistTrack());
  await scrollRows(page, 400);
  const y = (await lineWith(page, 'fills').boundingBox())!;
  const x = await stepX(page, 'fills', 30);
  await page.mouse.move(x + 3, y.y + y.height / 2);
  const card = page.getByTestId('lane-card');
  await expect(card).toBeVisible();
  await expect(card.locator('.cm-laneCard-current')).toContainText('t');
});

test('a track with two playlist objects has no playlist section', async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/create');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(
    playlistTrack().replace('// MARK: LANES', 'const more = {\n  kick: "x x",\n}\n// MARK: LANES'),
  );
  await expect(editor(page)).toContainText('const more');
  await expect(header(page)).toHaveCount(0);
});

test('playback highlights land on the playing bar in scrolled rows', async ({ page }) => {
  // A silent marker per row, one step per bar, fast enough to move through bars quickly. The clips
  // move above the lanes table: with `const`, a table that names clips declared later can't run.
  const track = playlistTrack();
  const clips = track.slice(track.indexOf('// MARK: CLIPS'), track.indexOf('// MARK: ENGINE'));
  const reordered = track.replace(clips, '').replace('// MARK: LANES', `${clips}// MARK: LANES`);
  const code = reordered.replace(
    'stack(kick, hats, bass)',
    [
      'setcpm(240)',
      `const marker = (row) => n(row.fmap(() => 0)).s('bd').gain(0).slow(${BARS})`,
      'stack(kick, ...Object.keys(lanes).map((k) => marker(playlist[k])))',
    ].join('\n'),
  );
  await open(page, code);
  await scrollRows(page, 120);
  await page.getByRole('button', { name: /^Play$/ }).click();
  const start = page
    .frameLocator('iframe[title="Pattern player"]')
    .getByRole('button', { name: 'Click to start audio' });
  const playing = page.getByRole('status').filter({ hasText: 'Playing' });
  const first = await Promise.race([
    start.waitFor({ timeout: 15_000 }).then(() => 'start' as const),
    playing.waitFor({ timeout: 15_000 }).then(() => 'playing' as const),
  ]);
  if (first === 'start') await start.click();
  await expect(playing).toBeVisible({ timeout: 15_000 });
  // The playing cells are marked inside the clipped, scrolled steps, all in one bar's column.
  const marked = page.locator('.cm-playlistLine .cm-playlistSteps .cm-strudel-playing');
  await expect
    .poll(
      async () => {
        const lefts = await marked.evaluateAll((els) =>
          els.map((e) => Math.round(e.getBoundingClientRect().left)),
        );
        return lefts.length >= 3 && Math.max(...lefts) - Math.min(...lefts) <= 1;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Stop' }).click();
});
