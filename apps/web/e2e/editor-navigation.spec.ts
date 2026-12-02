import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './fixtures/api';

// Create editor navigation (#197) against the production build: token colours for comments and
// definitions in both themes, bold `// MARK:` headings, the pinned definition line, the minimap with
// its section labels, phone width, and typing in a long file.

test.beforeEach(async ({ page }) => {
  // Offline and deterministic: no sample maps.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
});

const editor = (page: Page) => page.locator('.cm-content');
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
