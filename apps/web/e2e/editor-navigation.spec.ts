import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './fixtures/api';

// Create editor navigation (#197) against the production build: token colours for comments and
// definitions in both themes, bold `// MARK:` headings, the pinned definition line, the minimap with
// its section labels, phone width, and typing in a long file.

test.beforeEach(async ({ page }) => {
  // Offline and deterministic: no sample maps.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
});

// The main editor's content; the lane card's code editor (#219) has its own `.cm-content` after it.
const editor = (page: Page) => page.locator('.cm-content').first();
const scroller = (page: Page) => page.locator('.cm-scroller');
const sticky = (page: Page) => page.locator('.cm-stickyDefinition');
const minimap = (page: Page) => page.locator('.cm-minimap');

/** A ~500-line track: three MARK sections, each with a long multi-line definition. */
function longTrack(): string {
  const block = (name: string, n: number) =>
    [`const ${name} = {`, ...Array.from({ length: n }, (_, i) => `  p${i}: s("bd hh"),`), '}'].join(
      '\n',
    );
  return [
    '// MARK: CLIPS',
    '// Each instrument on its own',
    block('bigClips', 160),
    '',
    '// MARK: PLAYLIST',
    block('pages', 160),
    '',
    '// MARK: LANES',
    block('lanes', 160),
    'stack(bigClips.p0, pages.p0, lanes.p0)',
  ].join('\n');
}

async function open(page: Page, code: string, width = 1400) {
  await mockApi(page);
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/create');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
  await page.keyboard.press('ControlOrMeta+Home');
}

/** The computed colour of the first span in the editor whose text is exactly `text`. */
async function colourOf(page: Page, text: string) {
  return editor(page).evaluate((root, t) => {
    const span = [...root.querySelectorAll('span')].find((s) => s.textContent === t);
    return span ? getComputedStyle(span).color : null;
  }, text);
}

async function lineHeight(page: Page) {
  return editor(page)
    .locator('.cm-line')
    .first()
    .evaluate((l) => l.getBoundingClientRect().height);
}

async function scrollToLine(page: Page, line: number) {
  const h = await lineHeight(page);
  await scroller(page).evaluate((s, top) => (s.scrollTop = top), (line - 1) * h);
}

const COLOURS = {
  dark: {
    comment: 'rgb(168, 162, 158)',
    definition: 'rgb(147, 197, 253)',
    keyword: 'rgb(196, 181, 253)',
    number: 'rgb(134, 239, 172)',
    string: 'rgb(252, 165, 165)',
    template: 'rgb(253, 186, 116)',
    atom: 'rgb(103, 232, 249)',
    property: 'rgb(214, 211, 209)',
    caret: 'rgb(245, 245, 244)',
  },
  light: {
    comment: 'rgb(153, 68, 0)',
    definition: 'rgb(0, 0, 255)',
    keyword: 'rgb(119, 0, 136)',
    number: 'rgb(17, 102, 68)',
    string: 'rgb(170, 17, 17)',
    template: 'rgb(238, 68, 0)',
    atom: 'rgb(34, 17, 153)',
    property: 'rgb(0, 0, 204)',
    caret: 'rgb(28, 25, 23)',
  },
};

for (const scheme of ['dark', 'light'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('comments, names, keywords, numbers, strings and atoms use the colour tokens', async ({
      page,
    }) => {
      const c = COLOURS[scheme];
      await open(
        page,
        '// a comment\nconst bass = note("c2").gain(0.5)\nconst t = `x`\nconst f = [true, null]\nconst o = { kick: 1 }\nbass',
      );
      expect(await colourOf(page, '// a comment')).toBe(c.comment);
      expect(await colourOf(page, 'bass')).toBe(c.definition);
      expect(await colourOf(page, 'const')).toBe(c.keyword);
      expect(await colourOf(page, '0.5')).toBe(c.number);
      expect(await colourOf(page, '"c2"')).toBe(c.string);
      expect(await colourOf(page, '`x`')).toBe(c.template);
      expect(await colourOf(page, 'true')).toBe(c.atom);
      expect(await colourOf(page, 'null')).toBe(c.atom);
      expect(await colourOf(page, 'kick')).toBe(c.property);
      const caret = page.locator('.cm-cursor-primary');
      await expect(caret).toHaveCount(1);
      expect(await caret.evaluate((el) => getComputedStyle(el).borderLeftColor)).toBe(c.caret);
    });
  });
}

test('MARK headings are bold in the heading colour until they stop matching', async ({ page }) => {
  await open(page, '// MARK: CLIPS\n// just a comment\nconst a = 1');
  const heading = editor(page).locator('.cm-markHeading');
  await expect(heading).toHaveCount(1);
  await expect(heading).toHaveText('// MARK: CLIPS');
  const style = await heading.evaluate((l) => {
    const inner = l.querySelector('span') ?? l;
    return { weight: getComputedStyle(inner).fontWeight, colour: getComputedStyle(inner).color };
  });
  expect(Number(style.weight)).toBeGreaterThanOrEqual(700);
  expect(style.colour).not.toBe(await colourOf(page, '// just a comment'));

  // Delete the colon after MARK.
  await page.keyboard.press('ControlOrMeta+Home');
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Backspace');
  await expect(heading).toHaveCount(0);
});

test('the first line of a long definition stays pinned while scrolling through it', async ({
  page,
}) => {
  await open(page, longTrack());
  await expect(sticky(page)).toBeHidden();

  await scrollToLine(page, 60); // inside bigClips (lines 3–164)
  await expect(sticky(page)).toBeVisible();
  await expect(sticky(page)).toContainText('const bigClips = {');
  await expect(sticky(page)).toContainText('3');
  await expect(sticky(page)).toHaveAttribute('aria-hidden', 'true');

  // Clicking it scrolls the real line to the top, without focusing or editing the code.
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await sticky(page).click();
  await expect(sticky(page)).toBeHidden();
  const top = await scroller(page).evaluate((s) => s.scrollTop);
  expect(top).toBeLessThan(5 * (await lineHeight(page)));
  expect(await editor(page).evaluate((c) => c.contains(document.activeElement))).toBe(false);

  await scrollToLine(page, 200); // inside pages (lines 167–328)
  await expect(sticky(page)).toContainText('const pages = {');
});

test('the minimap shows MARK labels and scrolls the editor', async ({ page }) => {
  await open(page, longTrack());
  await expect(minimap(page)).toBeVisible();
  await expect(minimap(page)).toHaveAttribute('aria-hidden', 'true');
  const labels = minimap(page).locator('.cm-minimap-label');
  await expect(labels).toHaveText(['CLIPS', 'PLAYLIST', 'LANES']);
  for (const label of await labels.all()) await expect(label).toBeVisible();

  // A label scrolls its heading to the top.
  await labels.nth(2).click();
  await expect(editor(page).locator('.cm-markHeading', { hasText: 'LANES' })).toBeInViewport();
  const lanesTop = await scroller(page).evaluate((s) => s.scrollTop);
  expect(lanesTop).toBeGreaterThan(0);

  // Dragging the viewport box scrolls continuously.
  await labels.nth(0).click();
  await expect.poll(() => scroller(page).evaluate((s) => s.scrollTop)).toBeLessThan(50);
  const box = (await minimap(page).locator('.cm-minimap-viewport').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 150, { steps: 6 });
  const mid = await scroller(page).evaluate((s) => s.scrollTop);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 300, { steps: 6 });
  await page.mouse.up();
  const end = await scroller(page).evaluate((s) => s.scrollTop);
  expect(mid).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(mid);
});

test('no minimap at phone width', async ({ page }) => {
  await open(page, longTrack(), 390);
  await expect(editor(page)).toBeVisible();
  await expect(minimap(page)).toHaveCount(0);
});

test('typing in a 500-line file stays responsive', async ({ page }) => {
  await open(page, longTrack());
  await page.keyboard.press('ControlOrMeta+End');
  const started = Date.now();
  await page.keyboard.type('.gain(0.5)'.repeat(20));
  const elapsed = Date.now() - started;
  await expect(editor(page)).toContainText('.gain(0.5).gain(0.5)');
  expect(elapsed).toBeLessThan(5000);
});

// ── Code navigation (#206) ──────────────────────────────────────────────────────────────────────────

/** A playlist-layout track, long enough to scroll. */
function playlistTrack(): string {
  return [
    'const kick = s("bd*4")', // 1
    '  .gain(0.8)', // 2
    'const snareBuild = s("sd")', // 3
    'const tomFill = s("ht")', // 4
    'const bassClips = {', // 5
    '  x: s("jvbass"),', // 6
    '}', // 7
    ...Array.from({ length: 150 }, (_, i) => `const filler${i} = s("hh")`), // 8–157
    '// MARK: PLAYLIST', // 158
    'const bars1to28 = {', // 159
    '  kick:  "x x x x",', // 160
    '  bass:  "x x - -",', // 161
    '  fills: "- - s t",', // 162
    '}', // 163
    '// MARK: LANES', // 164
    'const lanes = {', // 165
    "  kick:  { color: 'orange', clips: { x: kick } },", // 166
    "  bass:  { color: 'blue', clips: bassClips },", // 167
    "  fills: { color: 'orange', clips: { s: snareBuild, t: tomFill } },", // 168
    '}', // 169
    'stack(kick, bassClips.x)', // 170
  ].join('\n');
}

/** The screen centre of the `nth` whole-word `word` among the editor's rendered lines (-1: the last). */
async function wordAt(page: Page, word: string, nth = 0): Promise<{ x: number; y: number }> {
  if (nth < 0) {
    // The last visible occurrence: walk forward until there is no next one.
    let last = 0;
    while (
      await wordAt(page, word, last + 1).then(
        () => true,
        () => false,
      )
    )
      last++;
    return wordAt(page, word, last);
  }
  const box = await editor(page).evaluate(
    (root, [w, n]) => {
      // Only words on screen: CodeMirror also renders lines just outside the visible area.
      const view = root.closest('.cm-scroller')!.getBoundingClientRect();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let seen = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        const re = new RegExp(`\\b${w as string}\\b`, 'g');
        for (let m = re.exec(text); m; m = re.exec(text)) {
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + (w as string).length);
          const r = range.getBoundingClientRect();
          if (r.top < view.top || r.bottom > view.bottom) continue;
          if (n >= 0 && seen++ !== n) continue;
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
      }
      return null;
    },
    [word, nth < 0 ? -1 : nth] as const,
  );
  if (!box) throw new Error(`"${word}" is not rendered`);
  return box;
}

const activeLine = (page: Page) => editor(page).locator('.cm-activeLine');
const goBackKey = process.platform === 'darwin' ? 'Control+Minus' : 'Alt+ArrowLeft';

async function toPlaylist(page: Page) {
  await minimap(page).locator('.cm-minimap-label', { hasText: 'PLAYLIST' }).click();
  await expect(editor(page).getByText('const bars1to28 = {')).toBeInViewport();
}

test('the minimap replaces the scrollbar', async ({ page }) => {
  await open(page, longTrack());
  await expect(minimap(page)).toBeVisible();
  expect(await scroller(page).evaluate((s) => s.offsetWidth - s.clientWidth)).toBe(0);
  // Scrolling still works.
  await scroller(page).hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => scroller(page).evaluate((s) => s.scrollTop)).toBeGreaterThan(0);
});

test('hovering a variable shows its definition; Strudel names still show docs', async ({
  page,
}) => {
  await open(page, playlistTrack());
  await toPlaylist(page);
  const { x, y } = await wordAt(page, 'bassClips');
  await page.mouse.move(x, y);
  const card = page.getByTestId('definition-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('const bassClips = {');
  await expect(card.getByRole('button', { name: 'Go to definition' })).toBeVisible();
  await expect(page.getByTestId('hover-docs')).toHaveCount(0);
});

test('Cmd/Ctrl+click on a lane name goes straight to its clip, and Go Back returns', async ({
  page,
}) => {
  await open(page, playlistTrack());
  for (const [lane, expected] of [
    ['kick', 'const kick = s("bd*4")'],
    ['bass', 'const bassClips = {'],
    ['fills', "fills: { color: 'orange', clips: { s: snareBuild, t: tomFill } },"],
  ] as const) {
    await toPlaylist(page);
    // The first rendered occurrence after the PLAYLIST jump is the lane name in bars1to28.
    const { x, y } = await wordAt(page, lane);
    await page.keyboard.down('ControlOrMeta');
    await page.mouse.move(x, y);
    await expect(editor(page).locator('.cm-gotoLink')).toHaveText(lane);
    await page.mouse.click(x, y);
    await page.keyboard.up('ControlOrMeta');
    await expect(activeLine(page)).toHaveText(expected);
    await page.keyboard.press(goBackKey);
    await expect(activeLine(page)).toHaveText(new RegExp(`^\\s+${lane}:`));
  }
});

test('hovering a lane name shows its lane card, with Go to definition from a clip (#219)', async ({
  page,
}) => {
  await open(page, playlistTrack());
  await page.keyboard.press('ControlOrMeta+End'); // the cursor starts away from `const kick`
  await toPlaylist(page);
  const { x, y } = await wordAt(page, 'kick');
  await page.mouse.move(x, y);
  const card = page.getByTestId('lane-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('definition-card')).toHaveCount(0);
  await expect(card.locator('.cm-laneCard-crumbs')).toHaveText('kick');
  const rows = card.locator('.cm-laneCard-row');
  await expect(rows).toHaveText([/^x\s*kick\s*line 1$/]);
  await expect(card.locator('[aria-current="true"]')).toHaveCount(0);
  await expect(activeLine(page)).toHaveText('stack(kick, bassClips.x)');
  await rows.first().click();
  await card.getByRole('button', { name: 'Go to definition' }).click();
  await expect(card).toHaveCount(0);
  await expect(activeLine(page)).toHaveText('const kick = s("bd*4")');
  await page.keyboard.press(goBackKey);
  await expect(activeLine(page)).toHaveText(/^\s+kick:/);

  // A lane whose clips are a variable: the card lists that object's entries.
  await toPlaylist(page);
  const bass = await wordAt(page, 'bass');
  await page.mouse.move(bass.x, bass.y);
  await expect(card.locator('.cm-laneCard-crumbs')).toHaveText('bass');
  await expect(card.locator('.cm-laneCard-row')).toHaveText([/^x\s*s\("jvbass"\)\s*line 6$/]);
});

test('F12 goes to a definition and occurrences are highlighted', async ({ page }) => {
  await open(page, playlistTrack());
  await page.keyboard.press('ControlOrMeta+End'); // `stack(kick, bassClips.x)`
  const { x, y } = await wordAt(page, 'kick', -1); // the reference in stack(…)
  await page.mouse.click(x, y);
  await expect(editor(page).locator('.cm-occurrence')).toHaveCount(2); // lanes + stack (def off-screen)
  await page.keyboard.press('F12');
  await expect(activeLine(page)).toHaveText('const kick = s("bd*4")');
  await page.keyboard.press(goBackKey);
  await expect(activeLine(page)).toHaveText('stack(kick, bassClips.x)');
});

test('Cmd/Ctrl+click away from a symbol still adds a cursor', async ({ page }) => {
  await open(page, 'note("c e g")\n\nnote("a")');
  const { x, y } = await wordAt(page, 'note', 1);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.click(x, y);
  await page.keyboard.up('ControlOrMeta');
  await expect(page.locator('.cm-cursor-secondary')).toHaveCount(1);
});

test('the minimap labels top-level definitions without overlap and names the line under the pointer', async ({
  page,
}) => {
  await open(page, playlistTrack());
  const defs = minimap(page).locator('.cm-minimap-def');
  await expect(defs.first()).toBeVisible();
  await expect(defs.filter({ hasText: /^kick$/ })).toHaveCount(1);
  const boxes = await minimap(page)
    .locator('.cm-minimap-label')
    .evaluateAll((ls) => ls.map((l) => l.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
  const sorted = boxes.sort((a, b) => a[0]! - b[0]!);
  for (let i = 1; i < sorted.length; i++)
    expect(sorted[i]![0]).toBeGreaterThanOrEqual(sorted[i - 1]![1]! - 0.5);

  // The tooltip names what is at the pointed line, hidden labels included.
  const map = (await minimap(page).boundingBox())!;
  const rows = 170;
  const row = Math.min(3, map.height / rows);
  await page.mouse.move(map.x + 60, map.y + (100 - 1) * row + row / 2); // line 100: filler92
  await expect(page.locator('.cm-minimap-tooltip')).toHaveText('filler92');
  await page.mouse.move(map.x - 200, map.y + 10);
  await expect(page.locator('.cm-minimap-tooltip')).toBeHidden();
});

// ── Playlist step cards (#213) ──────────────────────────────────────────────────────────────────────

/** The screen centre of `letter` inside the row string of playlist lane `lane`. */
async function rowLetter(page: Page, lane: string, letter: string) {
  const box = await editor(page).evaluate(
    (root, [l, ch]) => {
      for (const line of root.querySelectorAll('.cm-line')) {
        const text = line.textContent ?? '';
        const start = text.indexOf(`${l}: "`);
        if (start < 0) continue;
        const quote = text.indexOf('"', start);
        const at = text.indexOf(` ${ch}`, quote) + 1;
        // Walk the line's text nodes to the character offset.
        const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
        let offset = at;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const len = node.textContent!.length;
          if (offset < len) {
            const range = document.createRange();
            range.setStart(node, offset);
            range.setEnd(node, offset + 1);
            const r = range.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          }
          offset -= len;
        }
      }
      return null;
    },
    [lane, letter] as const,
  );
  if (!box) throw new Error(`no "${letter}" in lane ${lane}`);
  return box;
}

/** The reference track with an instrument the clips use, for drilling. */
function stepTrack(): string {
  return playlistTrack().replace(
    'const snareBuild = s("sd")',
    'const snareBuild = kick.struct("x*4")',
  );
}

test('hovering a step letter lists its lane clips; drilling reaches instruments and back', async ({
  page,
}) => {
  await open(page, stepTrack());
  await toPlaylist(page);
  const laneCard = page.getByTestId('lane-card');

  // A rest shows nothing.
  const rest = await wordAt(page, 'fills');
  await page.mouse.move(rest.x + 50, rest.y);
  await page.waitForTimeout(800);
  await expect(laneCard).toHaveCount(0);

  const { x, y } = await rowLetter(page, 'fills', 's');
  await page.mouse.move(x, y);
  await expect(laneCard).toBeVisible();
  await expect(page.getByTestId('definition-card')).toHaveCount(0);
  const rows = laneCard.locator('.cm-laneCard-row');
  await expect(rows).toHaveText([/^s\s*snareBuild\s*line 3$/, /^t\s*tomFill\s*line 4$/]);
  await expect(rows.first()).toHaveAttribute('aria-current', 'true');

  // The pointer can travel into the card; it stays open.
  const box = (await rows.first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await rows.first().click();
  await expect(laneCard.locator('.cm-laneCard-crumbs')).toHaveText('fills › snareBuild');
  await expect(laneCard).toContainText('const snareBuild = kick.struct("x*4")');
  await expect(rows).toHaveText([/^kick\s*line 1$/]);
  await rows.first().click();
  await expect(laneCard.locator('.cm-laneCard-crumbs')).toHaveText('fills › snareBuild › kick');
  await expect(laneCard).toContainText('const kick = s("bd*4")');

  // Keyboard: Backspace goes up, arrows move, Enter opens, Escape closes.
  await page.keyboard.press('Backspace');
  await expect(laneCard.locator('.cm-laneCard-crumbs')).toHaveText('fills › snareBuild');
  await laneCard.getByRole('button', { name: 'fills' }).click();
  await expect(laneCard.locator('.cm-laneCard-crumbs')).toHaveText('fills');
  await rows.first().focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(laneCard.locator('.cm-laneCard-crumbs')).toHaveText('fills › tomFill');
  // With focus inside, the card stays open after the pointer leaves.
  await page.mouse.move(10, 10);
  await page.waitForTimeout(600);
  await expect(laneCard).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(laneCard).toHaveCount(0);

  // Nothing changed the code.
  await expect(editor(page)).toContainText('fills: "- - s t",');
  await expect(editor(page)).toContainText('const lanes = {');
});

test('Go to definition from the lane card, Go Back to the letter, and Cmd/Ctrl+click on a letter', async ({
  page,
}) => {
  await open(page, playlistTrack());
  await toPlaylist(page);
  let { x, y } = await rowLetter(page, 'fills', 't');
  await page.mouse.move(x, y);
  const laneCard = page.getByTestId('lane-card');
  await laneCard.locator('.cm-laneCard-row').nth(1).click();
  await laneCard.getByRole('button', { name: 'Go to definition' }).click();
  await expect(laneCard).toHaveCount(0);
  await expect(activeLine(page)).toHaveText('const tomFill = s("ht")');
  await page.keyboard.press(goBackKey);
  await expect(activeLine(page)).toHaveText(/^\s+fills: "- - s t",/);

  await toPlaylist(page);
  ({ x, y } = await rowLetter(page, 'fills', 's'));
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.move(x, y);
  await expect(editor(page).locator('.cm-gotoLink')).toHaveText('s');
  await page.mouse.click(x, y);
  await page.keyboard.up('ControlOrMeta');
  await expect(activeLine(page)).toHaveText('const snareBuild = s("sd")');
});

test('the lane card closes on typing and scrolling, and the Hover docs toggle turns it off', async ({
  page,
}) => {
  await open(page, playlistTrack());
  await toPlaylist(page);
  const laneCard = page.getByTestId('lane-card');
  const hover = async () => {
    const { x, y } = await rowLetter(page, 'fills', 's');
    await page.mouse.move(x - 1, y);
    await page.mouse.move(x, y);
  };
  // Put the cursor on a visible line so typing edits the document.
  await editor(page).getByText('const bars1to28 = {').click();
  await hover();
  await expect(laneCard).toBeVisible();
  await page.keyboard.type('x');
  await expect(laneCard).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Z');

  await toPlaylist(page);
  await hover();
  await expect(laneCard).toBeVisible();
  await page.mouse.wheel(0, -200); // the playlist is near the end: scroll up
  await expect(laneCard).toHaveCount(0);

  await page.getByRole('button', { name: 'Hover docs' }).click();
  await toPlaylist(page);
  await hover();
  await page.waitForTimeout(800);
  await expect(laneCard).toHaveCount(0);
});

test.describe('in dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('the lane card uses the app card colours, like the definition card', async ({ page }) => {
    await open(page, playlistTrack());
    await toPlaylist(page);
    const { x, y } = await rowLetter(page, 'fills', 's');
    await page.mouse.move(x, y);
    const laneCard = page.getByTestId('lane-card');
    await expect(laneCard).toBeVisible();
    const colours = await laneCard.evaluate((c) => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = 'var(--card)';
      c.closest('.cm-editor')!.append(probe);
      const card = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { box: getComputedStyle(c).backgroundColor, card };
    });
    expect(colours.box).toBe(colours.card);
    expect(colours.box).not.toBe('rgb(245, 245, 245)');
  });
});

// ── Lane card controls: editing (#219, spec §10) ────────────────────────────────────────────────────

test('editing a clip in the lane card is a draft until Save, and the editor stays where it is', async ({
  page,
}) => {
  await open(page, playlistTrack());
  await toPlaylist(page);
  const scrollTop = () =>
    page
      .locator('.cm-scroller')
      .first()
      .evaluate((s) => s.scrollTop);
  const { x, y } = await rowLetter(page, 'fills', 's');
  await page.mouse.move(x, y);
  const card = page.getByTestId('lane-card');
  await card.locator('.cm-laneCard-row').first().click();
  await expect(card.locator('.cm-laneCard-crumbs')).toHaveText('fills › snareBuild');
  const code = card.locator('.cm-content');
  await expect(code).toHaveText('const snareBuild = s("sd")');
  const top = await scrollTop();

  // Type at the end of the clip's pattern: the card changes, the file doesn't.
  await code.click();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type(' sd');
  await expect(code).toHaveText('const snareBuild = s("sd sd")');
  await expect(card).toContainText('Unsaved changes');
  expect(await scrollTop()).toBe(top);
  // Unsaved changes keep the card open when the pointer leaves and the editor scrolls.
  await page.mouse.move(5, 5);
  await page.waitForTimeout(600);
  await expect(card).toBeVisible();

  // Undo in the card undoes the draft; redo brings it back.
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(code).toHaveText('const snareBuild = s("sd")');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+Z' : 'Control+Y');
  await expect(code).toHaveText('const snareBuild = s("sd sd")');

  // Save writes it as one undo step, keeps the card open and doesn't scroll the editor.
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).not.toContainText('Unsaved changes');
  await expect(card).toBeVisible();
  expect(await scrollTop()).toBe(top);

  // Backspace edits the code rather than going Back; Escape discards that and closes.
  await code.click();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Backspace');
  await expect(card.locator('.cm-laneCard-crumbs')).toHaveText('fills › snareBuild');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Home');
  // The saved edit is in the file; the discarded Backspace isn't.
  await expect(editor(page)).toContainText('const snareBuild = s("sd sd")');
  // The save is one step in the editor's own history.
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(editor(page)).toContainText('const snareBuild = s("sd")');
});

test('typing in the editor still closes a lane card that is being edited', async ({ page }) => {
  await open(page, playlistTrack());
  await toPlaylist(page);
  await editor(page).getByText('const bars1to28 = {').click();
  const { x, y } = await rowLetter(page, 'fills', 't');
  await page.mouse.move(x, y);
  const card = page.getByTestId('lane-card');
  await card.locator('.cm-laneCard-row').nth(1).click();
  await expect(card.locator('.cm-content')).toHaveText('const tomFill = s("ht")');
  await editor(page).getByText('const bars1to28 = {').click();
  await expect(card).toHaveCount(0);
  await page.keyboard.type('x');
  await expect(card).toHaveCount(0);
});
