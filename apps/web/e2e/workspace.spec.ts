import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './fixtures/api';

// The Create workspace (#46) against the production build, with `/api/**` mocked: the resizable side
// panel (keyboard resize, persistence, hide/show), inserting from the Tracks tab with one undo step,
// saving a selection as a pattern and inserting it, and phone width.

test.beforeEach(async ({ page }) => {
  // Offline and deterministic: no sample maps.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
});

const panel = (page: Page) => page.getByRole('complementary', { name: 'Side panel' });
const editor = (page: Page) => page.locator('.cm-content');
const editorText = (page: Page) => editor(page).evaluate((el) => (el as HTMLElement).innerText);

async function setEditor(page: Page, code: string) {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

const panelWidth = async (page: Page) => (await panel(page).boundingBox())!.width;

test('the panel resizes from the keyboard, remembers its width, and hides and shows', async ({
  page,
}) => {
  await mockApi(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/create');
  await expect(panel(page)).toBeVisible();
  const before = await panelWidth(page);

  const handle = page.getByRole('separator', { name: 'Resize side panel' });
  await handle.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft'); // the panel grows
  await expect.poll(() => panelWidth(page)).toBeGreaterThan(before + 20);
  const grown = await panelWidth(page);

  await page.reload();
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => panelWidth(page)).toBeGreaterThan(grown - 15);

  // The editor always keeps at least half the width.
  await handle.focus();
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowLeft');
  const editorBox = (await page.getByRole('region', { name: 'Editor' }).boundingBox())!;
  expect(editorBox.width).toBeGreaterThanOrEqual((await panelWidth(page)) - 2);

  const toggle = page.getByRole('button', { name: 'Side panel' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => panelWidth(page)).toBeLessThan(2);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Side panel' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await page.getByRole('button', { name: 'Side panel' }).click();
  await expect.poll(() => panelWidth(page)).toBeGreaterThan(200);
});

test('Insert from Tracks puts the code at the cursor, and one undo removes it', async ({
  page,
}) => {
  const sections = await mockApi(page);
  sections.library!.push({
    name: 'Night bass',
    code: 'note("c2 g1").s("sawtooth")',
    savedAt: '2026-11-18T12:00:00.000Z',
  });
  await page.goto('/create');
  await setEditor(page, 'setcps(1)\n');
  await panel(page).getByRole('tab', { name: 'Tracks' }).click();
  await panel(page).getByRole('button', { name: 'Insert Night bass' }).click();
  await expect.poll(() => editorText(page)).toContain('note("c2 g1").s("sawtooth")');
  await expect(page.getByText(/Unsaved changes/)).toBeVisible();

  await editor(page).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => editorText(page)).not.toContain('sawtooth');
  await expect.poll(() => editorText(page)).toContain('setcps(1)');
});

test('save a selection as a pattern, then insert it', async ({ page }) => {
  const sections = await mockApi(page);
  await page.goto('/create');
  await setEditor(page, 's("bd*4").gain(0.8)');
  const save = page.getByRole('button', { name: 'Save as pattern' });
  await expect(save).toBeDisabled();
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await expect(save).toBeEnabled();
  await save.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Kick');
  await dialog.getByRole('button', { name: 'Save pattern' }).click();
  await expect(page.getByText('Saved pattern “Kick”.')).toBeVisible();
  expect(sections.patterns!.map((p) => [p.name, p.code])).toEqual([
    ['Kick', 's("bd*4").gain(0.8)'],
  ]);

  await panel(page).getByRole('tab', { name: 'Patterns' }).click();
  const list = panel(page).getByRole('list', { name: 'Patterns' });
  await expect(list.locator('pre')).toHaveText('s("bd*4").gain(0.8)');
  await setEditor(page, '');
  await list.getByRole('button', { name: 'Insert Kick' }).click();
  await expect.poll(() => editorText(page)).toContain('s("bd*4").gain(0.8)');
});

test('at phone width the editor is full width and the panel is a sheet', async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/create');
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expect(page.getByRole('separator')).toHaveCount(0);

  const toggle = page.getByRole('button', { name: 'Side panel' });
  await toggle.click();
  const sheet = page.getByRole('dialog', { name: 'Side panel' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('tab')).toHaveCount(6);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(toggle).toBeFocused();
});

test('the Sounds tab loads its own sandboxed player on first use and inserts a name inline', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/create');
  await expect(page.locator('iframe[title="Panel sound player"]')).toHaveCount(0);
  await setEditor(page, 's("")');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');

  await panel(page).getByRole('tab', { name: 'Sounds' }).click();
  const frame = page.locator('iframe[title="Panel sound player"]');
  await expect(frame).toHaveCount(1);
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  // Synths always load, even with the sample maps blocked.
  const insert = panel(page).getByRole('button', { name: 'Insert sawtooth', exact: true });
  await expect(insert).toBeVisible({ timeout: 20_000 });
  await insert.click();
  await expect.poll(() => editorText(page)).toContain('s("sawtooth")');
  await expect(
    panel(page).getByRole('button', { name: 'Preview sawtooth', exact: true }),
  ).toBeEnabled();
});

test('inserting a sound with the cursor at the end of the file still plays (no "is not defined")', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/create');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await panel(page).getByRole('tab', { name: 'Sounds' }).click();
  const insert = panel(page).getByRole('button', { name: 'Insert sawtooth', exact: true });
  await expect(insert).toBeVisible({ timeout: 20_000 });
  await insert.click();
  await expect.poll(() => editorText(page)).toContain('s("sawtooth")');

  const play = page.getByRole('button', { name: 'Play' });
  await expect(play).toBeEnabled({ timeout: 20_000 });
  await play.click();
  const start = page.frameLocator('iframe[title="Pattern player"]').getByRole('button', {
    name: 'Click to start audio',
  });
  const playing = page.getByRole('status').filter({ hasText: 'Playing' });
  const first = await Promise.race([
    start.waitFor({ timeout: 15_000 }).then(() => 'start' as const),
    playing.waitFor({ timeout: 15_000 }).then(() => 'playing' as const),
  ]);
  if (first === 'start') await start.click();
  await expect(playing).toBeVisible();
  await expect(page.getByText('The pattern has an error.')).toHaveCount(0);
  await expect(page.getByText(/is not defined/)).toHaveCount(0);
});

test('only the editor and the panel content scroll: not the tab bar or the page (#86)', async ({
  page,
}) => {
  await mockApi(page);
  for (const size of [
    { width: 1400, height: 900 },
    { width: 900, height: 500 },
  ]) {
    await page.setViewportSize(size);
    await page.goto('/create');
    await expect(panel(page)).toBeVisible();
    const tabs = page.getByRole('tablist', { name: 'Side panel' });
    const tabBar = await tabs.evaluate((el) => ({
      overflowY: getComputedStyle(el).overflowY,
      overflows: el.scrollHeight > el.clientHeight,
    }));
    expect(tabBar).toEqual({ overflowY: 'hidden', overflows: false });

    // The outer container can't be scrolled at all, not even programmatically.
    const outer = await page.evaluate(() => {
      const el = document.getElementById('root')!.firstElementChild as HTMLElement;
      el.scrollTop = 200;
      return { overflowY: getComputedStyle(el).overflowY, top: el.scrollTop };
    });
    expect(outer).toEqual({ overflowY: 'clip', top: 0 });
    const page_ = await page.evaluate(() => ({
      doc: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }));
    expect(page_.doc).toBeLessThanOrEqual(0);

    // The panel content still scrolls.
    const content = await panel(page)
      .getByRole('tabpanel')
      .evaluate((el) => getComputedStyle(el).overflowY);
    expect(content).toBe('auto');
  }
});

test('Reference: search, read, follow a mention, go Back and insert, with no outside requests (#88)', async ({
  page,
}) => {
  await mockApi(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/create');
  await setEditor(page, 'setcpm(30)');
  // Create's player fetches its sample maps at startup; record only what the Reference tab causes.
  await page.waitForLoadState('networkidle');
  const outside: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.origin !== 'http://127.0.0.1:4173' && !url.protocol.startsWith('data'))
      outside.push(url.origin);
  });
  await panel(page).getByRole('tab', { name: 'Reference' }).click();
  const search = panel(page).getByLabel('Search functions');
  await search.fill('cutoff');
  await expect(
    panel(page).getByRole('list', { name: 'Search results' }).getByRole('button').first(),
  ).toContainText('lpf');

  await search.fill('chunkBack');
  await panel(page)
    .getByRole('button', { name: /^chunkBack/ })
    .first()
    .click();
  await expect(panel(page).getByRole('heading', { name: 'chunkBack', level: 3 })).toBeFocused();
  await panel(page)
    .getByRole('button', { name: /open chunk$/i })
    .first()
    .click();
  await expect(panel(page).getByRole('heading', { name: 'chunk', level: 3 })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Back' }).click();
  await panel(page).getByRole('button', { name: 'Back' }).click();
  await expect(search).toHaveValue('chunkBack');

  await search.fill('lpf');
  await panel(page).getByRole('button', { name: /^lpf/ }).first().click();
  await panel(page).getByRole('button', { name: 'Insert example 1' }).click();
  await expect.poll(() => editorText(page)).toContain('.lpf("<4000 2000 1000 500 200 100>")');
  await expect.poll(() => editorText(page)).toMatch(/^setcpm\(30\)\n/);

  // Keyboard only: Back from the keyboard returns to the list with the opened function focused.
  await panel(page).getByRole('button', { name: 'Back' }).focus();
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('button', { name: /^lpf/ }).first()).toBeFocused();
  expect(outside).toEqual([]);
});

test('all six tabs fit without scrolling: labels when wide, icons when narrow (#91)', async ({
  page,
}) => {
  await mockApi(page);
  const tabs = () => page.getByRole('tablist', { name: 'Side panel' });
  const fits = () =>
    tabs().evaluate((list) => {
      const box = list.getBoundingClientRect();
      const inside = [...list.querySelectorAll('[role="tab"]')].every((t) => {
        const r = t.getBoundingClientRect();
        return r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.width > 0;
      });
      return { inside, overflows: list.scrollWidth > list.clientWidth };
    });
  const labelsShown = () =>
    tabs()
      .getByText('Reference', { exact: true })
      .evaluate((el) => el.getBoundingClientRect().width > 1);

  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/create');
  await expect(panel(page)).toBeVisible();
  expect(await fits()).toEqual({ inside: true, overflows: false });
  expect(await labelsShown()).toBe(true);

  // Shrink the panel to its minimum from the keyboard: icons, still no scrolling.
  const handle = page.getByRole('separator', { name: 'Resize side panel' });
  await handle.focus();
  // Step down to the minimum (280px); one more step would hide the panel.
  for (let i = 0; i < 10 && (await panel(page).boundingBox())!.width > 285; i++)
    await page.keyboard.press('ArrowRight');
  expect((await panel(page).boundingBox())!.width).toBeGreaterThan(270);
  expect((await panel(page).boundingBox())!.width).toBeLessThanOrEqual(285);
  expect(await fits()).toEqual({ inside: true, overflows: false });
  expect(await labelsShown()).toBe(false);
  // Icon-only tabs keep their names for assistive tech and as a tooltip.
  await expect(tabs().getByRole('tab', { name: 'Reference' })).toHaveAttribute(
    'title',
    'Reference',
  );

  // Phone width: the panel sheet.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole('button', { name: /panel/i }).first().click();
  expect(await fits()).toEqual({ inside: true, overflows: false });
});
