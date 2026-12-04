import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './fixtures/api';

// MARK sections fold (ad-hoc): a `// MARK:` heading's section collapses from the fold gutter or the
// fold shortcut, and the playlist section's header and scrollbars fold away with its rows.

test.beforeEach(async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
});

const editor = (page: Page) => page.locator('.cm-content');
const lineWith = (page: Page, text: string) =>
  editor(page).locator('.cm-line', { hasText: text }).first();
const fold = process.platform === 'darwin' ? 'Meta+Alt+BracketLeft' : 'Control+Shift+BracketLeft';
const unfold =
  process.platform === 'darwin' ? 'Meta+Alt+BracketRight' : 'Control+Shift+BracketRight';

/** A small playlist-layout track: PLAYLIST, LANES, CLIPS and ENGINE sections. */
const track = [
  '// MARK: PLAYLIST',
  'const playlist = {',
  '  section: "intro - drop -",',
  '  kick:    "x x x x",',
  '  hats:    "- h h h",',
  '}',
  '',
  '// MARK: LANES',
  'const lanes = {',
  "  kick: { color: 'orange', clips: { x: kick } },",
  "  hats: { color: 'yellow', clips: { h: hats } },",
  '}',
  '',
  '// ───────────────',
  '// MARK: CLIPS',
  'const kick = s("bd*4")',
  'const hats = s("hh*8")',
  'const snareBuild = s("sd*8")',
  'const tomFill = s("ht mt lt")',
  '',
  '// MARK: ENGINE',
  'stack(kick, hats)',
].join('\n');

async function open(page: Page) {
  await mockApi(page);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/create');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(track);
  await page.keyboard.press('ControlOrMeta+Home');
}

test('the fold shortcut on a MARK heading collapses its section, and unfolds it', async ({
  page,
}) => {
  await open(page);
  await lineWith(page, '// MARK: CLIPS').click();
  await page.keyboard.press(fold);
  await expect(lineWith(page, 'const snareBuild')).toHaveCount(0);
  await expect(page.locator('.cm-foldPlaceholder')).toHaveCount(1);
  await expect(lineWith(page, '// MARK: CLIPS')).toBeVisible();
  await expect(lineWith(page, '// MARK: ENGINE')).toBeVisible();

  await page.keyboard.press(unfold);
  // Folding is view state only: every line of the section comes back unchanged.
  for (const line of ['const kick = s("bd*4")', 'const snareBuild = s("sd*8")', 'const tomFill'])
    await expect(lineWith(page, line)).toBeVisible();
  await expect(page.locator('.cm-foldPlaceholder')).toHaveCount(0);
});

test('the fold gutter arrow on a MARK heading collapses its section', async ({ page }) => {
  await open(page);
  const heading = await lineWith(page, '// MARK: CLIPS').boundingBox();
  const gutter = await page.locator('.cm-foldGutter').boundingBox();
  await page.mouse.click(gutter!.x + gutter!.width / 2, heading!.y + heading!.height / 2);
  await expect(lineWith(page, 'const tomFill')).toHaveCount(0);
  await page.locator('.cm-foldPlaceholder').click();
  await expect(lineWith(page, 'const tomFill')).toBeVisible();
});

test('folding PLAYLIST hides the rows, the bar header and both scrollbars', async ({ page }) => {
  await open(page);
  await expect(page.locator('.cm-playlistHeader')).toBeVisible();
  await lineWith(page, '// MARK: PLAYLIST').click();
  await page.keyboard.press(fold);
  await expect(lineWith(page, 'kick:    "x x x x"')).toHaveCount(0);
  await expect(page.locator('.cm-playlistHeader')).toHaveCount(0);
  await expect(page.locator('.cm-playlistScrollbar-top')).toHaveCount(0);
  await expect(page.locator('.cm-playlistScrollbar-bottom')).toHaveCount(0);
  await expect(lineWith(page, '// MARK: LANES')).toBeVisible();

  await page.keyboard.press(unfold);
  await expect(page.locator('.cm-playlistHeader')).toBeVisible();
});
