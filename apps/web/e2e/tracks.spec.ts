import { expect, test, type Page, type Route } from '@playwright/test';

// Saved tracks (#40) against the production build, with `/api/**` mocked in the test: convert on
// Imports → auto-saved and listed → open in Create → play in the sandboxed player; saving, renaming
// and deleting from the keyboard; and phone width. The mock's state lives in the test, so it survives
// page reloads like the real API's files do.

const JOB_ID = '7f1d6a2e-3b4c-4d5e-8f90-a1b2c3d4e5f6';
const RESULT = {
  durationSec: 2,
  tempoBpm: 120,
  notes: [
    { kind: 'pitched', stem: 'bass', startSec: 0, endSec: 0.5, midi: 36, velocity: 0.7 },
    { kind: 'pitched', stem: 'bass', startSec: 0.5, endSec: 1, midi: 43, velocity: 0.7 },
  ],
};

interface Stored {
  name: string;
  code: string;
  savedAt: string;
}

/** A small in-test API: jobs that succeed at once, and the tracks contract for library/imports. */
async function mockApi(page: Page) {
  const sections: Record<string, Stored[]> = { library: [], imports: [] };
  let clock = Date.parse('2026-11-18T12:00:00Z');
  const now = () => new Date((clock += 60_000)).toISOString();
  const summary = (section: string, t: Stored) => ({ section, name: t.name, savedAt: t.savedAt });
  const find = (section: string, name: string) =>
    sections[section]!.find((t) => t.name.toLowerCase() === name.toLowerCase());

  await page.route('**/api/**', async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const reply = (status: number, body?: unknown) =>
      route.fulfill({ status, json: body ?? undefined });
    if (url.pathname === '/api/jobs' && method === 'POST') return reply(201, { jobId: JOB_ID });
    if (url.pathname === `/api/jobs/${JOB_ID}`) {
      return reply(200, {
        jobId: JOB_ID,
        status: 'succeeded',
        stage: null,
        error: null,
        result: RESULT,
      });
    }
    const m = /^\/api\/tracks\/(library|imports)(?:\/([^/]+))?$/.exec(url.pathname);
    if (!m) return reply(404, { error: 'not_found' });
    const section = m[1]!;
    const name = m[2] === undefined ? undefined : decodeURIComponent(m[2]);
    const body = (req.postDataJSON() ?? {}) as Record<string, string>;
    if (name === undefined) {
      if (method === 'GET') {
        const tracks = [...sections[section]!]
          .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
          .map((t) => summary(section, t));
        return reply(200, { tracks });
      }
      if (find(section, body.name!)) return reply(409, { error: 'name_taken' });
      const track = { name: body.name!, code: body.code!, savedAt: now() };
      sections[section]!.push(track);
      return reply(201, summary(section, track));
    }
    const track = find(section, name);
    if (!track) return reply(404, { error: 'not_found' });
    if (method === 'GET') return reply(200, { ...summary(section, track), code: track.code });
    if (method === 'PUT') {
      if (section !== 'library') return reply(405, { error: 'read_only' });
      Object.assign(track, { code: body.code, savedAt: now() });
      return reply(200, summary(section, track));
    }
    if (method === 'PATCH') {
      if (find(section, body.name!) && find(section, body.name!) !== track)
        return reply(409, { error: 'name_taken' });
      track.name = body.name!;
      return reply(200, summary(section, track));
    }
    if (method === 'DELETE') {
      sections[section] = sections[section]!.filter((t) => t !== track);
      return route.fulfill({ status: 204 });
    }
    return reply(400, { error: 'bad_request' });
  });
  return sections;
}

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
  await expect(page).toHaveURL(/\/create$/);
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
