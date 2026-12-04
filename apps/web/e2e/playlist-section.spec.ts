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
  // The number's text: its cell starts half a space early, where the bar guide is drawn.
  const box = await header(page).locator(`[data-bar="${n}"] > span`).boundingBox();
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
  // Typing a clip letter sets the clicked bar (the t at bar 31 becomes s).
  await page.keyboard.type('s');
  await expect(lineWith(page, 'fills')).toContainText('- - s s');
  await page.keyboard.press('ControlOrMeta+z');
  // The caret is revealed at either end of the row.
  await page.keyboard.press('Home');
  await expect.poll(() => bottomBar(page).evaluate((b) => b.scrollLeft)).toBe(0);
  const max = await bottomBar(page).evaluate((b) => b.scrollWidth - b.clientWidth);
  expect(max).toBeGreaterThan(300);
  await page.keyboard.press('End');
  // To the row's end: the scroll range also has room for + bars after it.
  await expect
    .poll(() => bottomBar(page).evaluate((b) => b.scrollLeft))
    .toBeGreaterThanOrEqual(max - 100);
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

// ── Bars, menu and Add lane (spec §4–§5) ──────────────────────────────────────────────────────────

/** Each row's step count, by lane name (and `section`). */
async function stepCounts(page: Page) {
  return editor(page).evaluate((root) => {
    const out: Record<string, number> = {};
    for (const line of root.querySelectorAll('.cm-playlistLine')) {
      const m = /^\s*(\w+)\s*:\s*"(.*)",?$/.exec(line.textContent ?? '');
      if (m)
        out[m[1]!] = m[2]!
          .trim()
          .split(/\s+(?![^[<]*[\]>])/)
          .filter(Boolean).length;
    }
    return out;
  });
}
const barCell = (page: Page, n: number) => header(page).locator(`[data-bar="${n - 1}"]`);
const menu = (page: Page) => page.getByRole('menu', { name: 'Playlist' });

test('select bars 5–8, copy, paste before bar 9: every row grows by 4, one undo', async ({
  page,
}) => {
  await open(page, playlistTrack());
  const before = await editor(page).textContent();
  await barCell(page, 5).click();
  await barCell(page, 8).click({ modifiers: ['Shift'] });
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(4);
  // Selected steps are shaded in every row: 7 rows × 4 bars.
  await expect(editor(page).locator('.cm-playlistSteps .cm-playlistBarSelected')).toHaveCount(28);
  await page.keyboard.press('ControlOrMeta+c');
  await barCell(page, 9).click();
  await page.keyboard.press('ControlOrMeta+v');
  const counts = await stepCounts(page);
  expect(Object.values(counts)).toEqual(Array(7).fill(BARS + 4));
  // The section row carries the copied bars' names: bars 5–8 had none, so the chorus still starts at 21.
  await expect(header(page).locator('.cm-playlistHeader-section')).toHaveText([
    'intro',
    'verse',
    'chorus',
    'bridge',
  ]);
  // The pasted bars are selected.
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(4);
  await expect(barCell(page, 9)).toHaveClass(/cm-playlistBarSelected/);
  await page.keyboard.press('Escape');
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await editor(page).textContent()).toBe(before);
});

test('dragging over bar numbers selects a range; clicking in the code clears it', async ({
  page,
}) => {
  await open(page, playlistTrack());
  const a = (await barCell(page, 2).boundingBox())!;
  const b = (await barCell(page, 6).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(5);
  // Keyboard: Shift+→ extends, → moves.
  await page.keyboard.press('Shift+ArrowRight');
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(6);
  await page.keyboard.press('ArrowRight');
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(1);
  await lineWith(page, 'MARK: CLIPS').click();
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(0);
});

test('with no bars selected, Cmd/Ctrl+C and V copy and paste text', async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL! });
  await open(page, playlistTrack());
  await lineWith(page, 'const tomFill').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(editor(page).locator('.cm-line', { hasText: 'const tomFill' })).toHaveCount(2);
});

test('the right-click menu copies and pastes at the end', async ({ page }) => {
  await open(page, playlistTrack());
  // Right-clicking the lane name gives the browser's menu, not ours.
  await lineWith(page, 'bass').locator('.cm-playlistKey').click({ button: 'right' });
  await expect(menu(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await barCell(page, 2).click({ button: 'right' });
  await expect(menu(page)).toBeVisible();
  await expect(
    menu(page).getByRole('menuitem', { name: 'Paste bars before bar 2' }),
  ).toBeDisabled();
  await expect(menu(page).getByRole('menuitem', { name: 'Paste at end' })).toBeDisabled();
  await menu(page).getByRole('menuitem', { name: 'Copy bars' }).click();
  await expect(menu(page)).toHaveCount(0);
  // A step: its bar is selected and the menu opens there.
  const y = (await lineWith(page, 'kick').boundingBox())!;
  await page.mouse.click(await stepX(page, 'kick', 3), y.y + y.height / 2, { button: 'right' });
  await expect(barCell(page, 4)).toHaveClass(/cm-playlistBarSelected/);
  await menu(page).getByRole('menuitem', { name: 'Paste at end' }).click();
  expect(Object.values(await stepCounts(page))).toEqual(Array(7).fill(BARS + 1));
});

test('Shift+F10 opens the menu by keyboard at the caret', async ({ page }) => {
  await open(page, playlistTrack());
  const y = (await lineWith(page, 'hats').boundingBox())!;
  await page.mouse.click(await stepX(page, 'hats', 1), y.y + y.height / 2);
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(menu(page).getByRole('menuitem', { name: 'Copy bars' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
});

test('Add lane: a row of rests for every bar and a lanes entry, one undo', async ({ page }) => {
  await open(page, playlistTrack());
  const before = await editor(page).textContent();
  await header(page).getByRole('button', { name: '+ Lane' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add lane' });
  await expect(dialog).toBeVisible();
  const input = dialog.getByLabel('Lane name');
  await input.fill('Pad');
  await expect(dialog.getByText(/lowerCamelCase/)).toBeVisible();
  await input.fill('bass');
  await expect(dialog.getByText(/already a lane/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Add lane' })).toBeDisabled();
  await input.fill('pad');
  await input.press('Enter');
  await expect(dialog).toHaveCount(0);
  expect((await stepCounts(page)).pad).toBe(BARS);
  await expect(editor(page)).toContainText("pad:    { color: 'cyan', clips: {} },");
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await editor(page).textContent()).toBe(before);
});

test('Add lane from a row menu goes after that lane', async ({ page }) => {
  await open(page, playlistTrack());
  const y = (await lineWith(page, 'kick').boundingBox())!;
  await page.mouse.click(await stepX(page, 'kick', 0), y.y + y.height / 2, { button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Add lane…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add lane' });
  await dialog.getByLabel('Lane name').fill('perc');
  await dialog.getByRole('button', { name: 'Add lane' }).click();
  const rows = await editor(page)
    .locator('.cm-playlistLine')
    .evaluateAll((ls) => ls.map((l) => /^\s*(\w+)\s*:/.exec(l.textContent ?? '')?.[1] ?? ''));
  expect(rows.filter(Boolean)).toEqual([
    'section',
    'kick',
    'perc',
    'hats',
    'bass',
    'chords',
    'lead',
    'fills',
  ]);
});

test('the header stays at the top while scrolling a tall playlist, below the pinned line', async ({
  page,
}) => {
  await mockApi(page);
  await page.setViewportSize({ width: 1200, height: 520 });
  await page.goto('/create');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  // 16 more lanes make the playlist taller than the editor.
  const extra = Array.from({ length: 16 }, (_, i) => `lane${i}`);
  let code = playlistTrack();
  code = code.replace(
    '\n}\n\n// MARK: LANES',
    `\n${extra.map((k) => row(k.padEnd(7), () => '-')).join('\n')}\n}\n\n// MARK: LANES`,
  );
  code = code.replace(
    'clips: { s: snareBuild, t: tomFill } },',
    `clips: { s: snareBuild, t: tomFill } },\n${extra.map((k) => `  ${k}: { color: 'gray', clips: {} },`).join('\n')}`,
  );
  await page.keyboard.insertText(code);
  await page.keyboard.press('ControlOrMeta+Home');
  await expect(header(page)).toBeVisible();
  await scroller(page).evaluate((s) => (s.scrollTop = 220));
  const sticky = page.locator('.cm-stickyDefinition');
  await expect(sticky).toBeVisible();
  await expect
    .poll(async () => {
      const h = (await header(page).boundingBox())!;
      const p = (await sticky.boundingBox())!;
      return Math.abs(h.y - (p.y + p.height));
    })
    .toBeLessThanOrEqual(2);
  // Past the end of the object it leaves with it.
  await scroller(page).evaluate((s) => (s.scrollTop = 2000));
  await expect
    .poll(async () => {
      const h = await header(page).boundingBox();
      const s = (await scroller(page).boundingBox())!;
      return !h || h.y + h.height <= s.y + 1;
    })
    .toBe(true);
});

test('a 500-line track with a 128-bar, 12-lane playlist stays responsive', async ({ page }) => {
  const lanes = Array.from({ length: 12 }, (_, i) => `lane${i}`);
  const steps = (i: number) =>
    Array.from({ length: 128 }, (_, b) => ((b + i) % 3 ? 'x' : '-')).join(' ');
  const code = [
    '// MARK: PLAYLIST',
    'const playlist = {',
    `  section: "${Array.from({ length: 128 }, (_, b) => (b % 16 ? '-' : `part${b / 16}`)).join(' ')}",`,
    ...lanes.map((k, i) => `  ${k.padEnd(7)}: "${steps(i)}",`),
    '}',
    '// MARK: LANES',
    'const lanes = {',
    ...lanes.map((k) => `  ${k}: { color: 'gray', clips: { x: kick } },`),
    '}',
    '// MARK: CLIPS',
    ...Array.from({ length: 460 }, (_, i) => `const clip${i} = s("hh").gain(0.${i % 9})`),
    'const kick = s("bd*4")',
    '// MARK: ENGINE',
    'stack(kick)',
  ].join('\n');
  await open(page, code);
  // Type inside a row and at the end of the file.
  const y = (await lineWith(page, 'lane5').boundingBox())!;
  await page.mouse.click(await stepX(page, 'lane5', 2), y.y + y.height / 2);
  let started = Date.now();
  await page.keyboard.type(' x'.repeat(20));
  expect(Date.now() - started).toBeLessThan(5000);
  await page.keyboard.press('ControlOrMeta+End');
  started = Date.now();
  await page.keyboard.type('.gain(0.5)'.repeat(20));
  expect(Date.now() - started).toBeLessThan(5000);
  await expect(editor(page)).toContainText('.gain(0.5).gain(0.5)');
});

test('typing after selecting bars ends bar mode: arrows and copy go back to the text', async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL! });
  await open(page, playlistTrack());
  await lineWith(page, 'const tomFill').click();
  await page.keyboard.press('End');
  await barCell(page, 3).click();
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(1);
  await page.keyboard.type('q');
  await expect(header(page).locator('.cm-playlistBarSelected')).toHaveCount(0);
  await expect(lineWith(page, 'const tomFill')).toHaveText('const tomFill = s("ht mt lt")q');
  // ← moves the caret, and Shift+← and Cmd/Ctrl+C work on text.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('w');
  await expect(lineWith(page, 'const tomFill')).toHaveText('const tomFill = s("ht mt lt")wq');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ControlOrMeta+c');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('q');
});
