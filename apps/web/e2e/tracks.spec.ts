import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './fixtures/api';

// Saved tracks (#40) against the production build, with `/api/**` mocked in the test: convert on
// Imports → auto-saved and listed → open in Create → play in the sandboxed player; saving, renaming
// and deleting from the keyboard; and phone width. The mock's state lives in the test, so it survives
// page reloads like the real API's files do.

test.beforeEach(async ({ page }) => {
  // Offline and deterministic: no sample maps. Synths still load, so the player reports ready.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
});

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });

async function convertOnImports(page: Page) {
  await page.goto('/imports');
  await page.getByLabel('Audio file').setInputFiles({
    name: 'My Artist - Secret Track.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from([1, 2, 3]),
  });
  await page.getByRole('button', { name: 'Convert' }).click();
  await expect(page.getByText(/Saved to Imports as/)).toBeVisible();
}

test('before model setup, Imports explains the command and accepts no audio', async ({ page }) => {
  await mockApi(page, { conversionState: 'not_set_up' });
  await page.goto('/imports');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('one-time model setup');
  await expect(alert).toContainText('docker compose run --rm worker fetch-models');
  await expect(page.getByLabel('Audio file')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Convert' })).toBeDisabled();
});

test('convert on Imports → listed → open in Create → plays; the list survives a reload', async ({
  page,
}) => {
  const sections = await mockApi(page);
  await convertOnImports(page);
  const list = page.getByRole('list', { name: 'Imported tracks' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('New');
  await expect(page.locator('body')).not.toContainText('Secret');
  expect(sections.imports![0]!.name).toMatch(/^Import \d{4}-\d{2}-\d{2} \d{2}\.\d{2}$/);

  await page.reload();
  await expect(
    page.getByRole('list', { name: 'Imported tracks' }).getByRole('listitem'),
  ).toHaveCount(1);

  await page.getByRole('button', { name: /^Open Import / }).click();
  await expect(page).toHaveURL(/\/create\?track=i_[A-Za-z0-9_-]{43}$/);
  await expect(page.getByText(/^Copy of import/)).toBeVisible();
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
});

test('keyboard only: save, rename and delete', async ({ page }) => {
  const sections = await mockApi(page);
  await page.goto('/create');

  // Save the starter track under a new name.
  await page.getByRole('button', { name: 'Save', exact: true }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Keyboard track');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved to Library as “Keyboard track”.')).toBeVisible();
  expect(sections.library!.map((t) => t.name)).toEqual(['Keyboard track']);

  // Rename it from Library.
  await nav(page).getByRole('link', { name: 'Library' }).focus();
  await page.keyboard.press('Enter');
  const rename = page.getByRole('button', { name: 'Rename Keyboard track' });
  await rename.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Renamed by keys');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Delete Renamed by keys' })).toBeVisible();

  // Delete it: the confirmation opens with Cancel focused, so Tab to Delete.
  await page.getByRole('button', { name: 'Delete Renamed by keys' }).focus();
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('alertdialog');
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(confirm.getByRole('button', { name: 'Delete' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  expect(sections.library).toEqual([]);
});

test('a saved track URL reloads the same track without exposing its name or playing', async ({
  page,
}) => {
  const sections = await mockApi(page);
  sections.library!.push({
    name: 'Private bookmarked track',
    code: 'note("c3 e3 g3").s("triangle")',
    savedAt: '2026-11-30T12:00:00.000Z',
  });
  await page.goto('/library');
  await page.getByRole('button', { name: 'Open Private bookmarked track' }).click();
  await expect(page).toHaveURL(/\/create\?track=l_[A-Za-z0-9_-]{43}$/);
  expect(page.url()).not.toContain('Private');
  const bookmarked = page.url();
  await expect(page.locator('.cm-content')).toContainText('note("c3 e3 g3")');
  await expect(page.getByRole('status').filter({ hasText: 'Playing' })).toHaveCount(0);

  await page.reload();
  await expect(page).toHaveURL(bookmarked);
  await expect(page.getByText('Private bookmarked track', { exact: true })).toBeVisible();
  await expect(page.locator('.cm-content')).toContainText('note("c3 e3 g3")');
  await expect(page.getByRole('status').filter({ hasText: 'Playing' })).toHaveCount(0);
});

test('dirty Create navigation can stay or leave, and reload uses beforeunload', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/create');
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('s("bd") // unsaved');
  await expect(page.getByText(/Unsaved changes/)).toBeVisible();

  await nav(page).getByRole('link', { name: 'Library' }).click();
  const warning = page.getByRole('alertdialog');
  await expect(warning.getByRole('button', { name: 'Stay' })).toBeFocused();
  await warning.getByRole('button', { name: 'Stay' }).click();
  await expect(page).toHaveURL(/\/create$/);
  await expect(page.locator('.cm-content')).toContainText('unsaved');

  const browserWarningPromise = page.waitForEvent('dialog');
  const reload = page.reload().catch(() => null);
  const browserWarning = await browserWarningPromise;
  expect(browserWarning.type()).toBe('beforeunload');
  await browserWarning.accept();
  await reload;
  await expect(page.locator('.cm-content')).toContainText('Written with Streusel Create');

  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('s("bd") // leave this time');

  await nav(page).getByRole('link', { name: 'Library' }).click();
  await warning.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(/\/library$/);
});

test('dirty Back restores Create on Stay and replays once on Leave', async ({ page }) => {
  await mockApi(page);
  await page.goto('/library');
  await nav(page).getByRole('link', { name: 'Create' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('s("sd") // history guard');

  await page.evaluate(() => history.back());
  const warning = page.getByRole('alertdialog');
  await expect(warning).toBeVisible();
  await warning.getByRole('button', { name: 'Stay' }).click();
  await expect(page).toHaveURL(/\/create$/);
  await expect(page.locator('.cm-content')).toContainText('history guard');

  await page.evaluate(() => history.back());
  await expect(warning).toBeVisible();
  await warning.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/create$/);
  await expect(page.locator('.cm-content')).toContainText('history guard');
});

test('at phone width: Library, Imports and the dialogs fit without sideways scroll', async ({
  page,
}) => {
  await mockApi(page);
  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

  await convertOnImports(page);
  expect(await overflow()).toBe(0);

  await page.getByRole('button', { name: /^Rename Import / }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await page.keyboard.press('Escape');

  await page.goto('/library');
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  expect(await overflow()).toBe(0);
});
