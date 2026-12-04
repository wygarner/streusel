import { expect, test, type Page } from '@playwright/test';
import { routeSounds } from './fixtures/sounds';

type CapturedCatalog = { groups: { id: string; status: string; entries?: { name: string }[] }[] };
const GROUP_IDS = [
  'synths',
  'zzfx',
  'drum-machines',
  'piano',
  'vcsl',
  'uzu-drumkit',
  'uzu-wavetables',
  'mridangam',
  'dirt-samples',
  'gm',
] as const;
const KIT_SOUNDS = ['bd', 'sd', 'hh', 'oh', 'cp', 'lt', 'cr', 'rd'] as const;
const MAP_ROUTES = [
  ['dirt-samples', '**/tidalcycles/dirt-samples/**/strudel.json'],
  ['drum-machines', '**/felixroos/dough-samples/**/tidal-drum-machines.json'],
  ['piano', '**/felixroos/dough-samples/**/piano.json'],
  ['vcsl', '**/felixroos/dough-samples/**/vcsl.json'],
  ['mridangam', '**/felixroos/dough-samples/**/mridangam.json'],
  ['uzu-drumkit', '**/tidalcycles/uzu-drumkit/**/strudel.json'],
  ['uzu-wavetables', '**/tidalcycles/uzu-wavetables/**/strudel.json'],
] as const;

async function captureCatalog(page: Page): Promise<CapturedCatalog> {
  await page.addInitScript(() => {
    window.addEventListener('message', (event) => {
      if (event.origin === 'null' && event.data?.type === 'catalog') {
        (window as Window & { __soundCatalog?: unknown }).__soundCatalog = event.data;
      }
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 20_000 });
  await page.waitForFunction(() =>
    Boolean((window as Window & { __soundCatalog?: unknown }).__soundCatalog),
  );
  return page.evaluate(
    () => (window as Window & { __soundCatalog: CapturedCatalog }).__soundCatalog,
  );
}

test('the player catalog reports every registered sound group', async ({ page }) => {
  for (const [group, routePattern] of MAP_ROUTES) {
    const entries: Record<string, string[]> =
      group === 'drum-machines'
        ? Object.fromEntries(KIT_SOUNDS.map((name) => [`RolandTR909_${name}`, [`${name}.wav`]]))
        : {
            [group === 'uzu-wavetables' ? 'wt_fixture' : `${group}_fixture`]: ['fixture.wav'],
          };
    await page.route(`https://raw.githubusercontent.com/${routePattern}`, (route) =>
      route.fulfill({ json: { _base: 'https://example.invalid/branch/', ...entries } }),
    );
  }
  const catalog = await captureCatalog(page);
  expect(catalog.groups.map((group) => group.id)).toEqual(GROUP_IDS);
  expect(catalog.groups.every((group) => group.status === 'ok')).toBe(true);
  const drums = catalog.groups.find((group) => group.id === 'drum-machines');
  for (const name of KIT_SOUNDS)
    expect(drums?.entries?.some((entry) => entry.name === name)).toBe(true);
});

test('one failed source does not block the player or other catalog groups', async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  const catalog = await captureCatalog(page);
  for (const id of ['synths', 'zzfx', 'gm']) {
    expect(catalog.groups.find((group) => group.id === id)?.status).toBe('ok');
  }
  for (const id of GROUP_IDS.filter((id) => !['synths', 'zzfx', 'gm'].includes(id))) {
    expect(catalog.groups.find((group) => group.id === id)?.status).toBe('unavailable');
  }
});

// ---- Sounds page (PR 2). Every pinned URL is served from e2e/fixtures/sounds; nothing reaches GitHub.

const PREVIEW_ONE_PER_GROUP: [label: string, name: string, file?: string][] = [
  ['Synths', 'sawtooth'],
  ['ZZFX', 'z_sawtooth'],
  ['Drum machines', 'RolandTR808', '808/bd.wav'],
  ['Piano', 'piano', 'piano/'],
  ['VCSL', 'glockenspiel', 'vcsl/glock_c5.wav'],
  ['Uzu drumkit', 'tom', 'uzu/tom.wav'],
  ['Uzu wavetables', 'wt_digital', 'wt/digital.wav'],
  ['Mridangam', 'mridangam_ta', 'mrid/ta.wav'],
  ['Dirt samples', 'casio', 'casio/'],
  ['General MIDI', 'gm_acoustic_bass', '/felixroos/webaudiofontdata/'],
];
const PINNED = /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[0-9a-f]{40}\//;

/** Opens /sounds and waits until its player has sent the catalog and is ready. */
async function openSounds(page: Page) {
  await page.addInitScript(() => {
    const w = window as Window & { __playerMessages?: unknown[] };
    w.__playerMessages = [];
    window.addEventListener('message', (event) => {
      if (event.origin === 'null') w.__playerMessages!.push(event.data);
    });
  });
  await page.goto('/sounds');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sounds');
  await expect(page.getByRole('button', { name: 'Preview sawtooth', exact: true })).toBeEnabled({
    timeout: 20_000,
  });
}

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search sounds' });

async function findEntry(page: Page, name: string) {
  await search(page).fill(name);
  return page.getByRole('button', { name: new RegExp(`^(Preview|Stop) ${name}$`) });
}

test('the Sounds page lists every group, with exactly the names the player registered', async ({
  page,
}) => {
  await routeSounds(page);
  await openSounds(page);
  const catalog = (await page.evaluate(() =>
    (window as Window & { __playerMessages: { type: string }[] }).__playerMessages.find(
      (m) => m.type === 'catalog',
    ),
  )) as CapturedCatalog;

  // Open every group, then read each group's names from its Copy buttons.
  const closed = page
    .getByRole('region', { name: 'Sound list' })
    .locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
  const sections = page.locator('h2:has(button[aria-controls])');
  const count = await sections.count();
  expect(count).toBe(GROUP_IDS.length);
  const pageNames = new Set(
    (await page
      .locator('button[aria-label^="Copy "]')
      .evaluateAll((buttons) =>
        buttons.map((b) => b.getAttribute('aria-label')!.slice('Copy '.length)),
      )) as string[],
  );
  const playerNames = new Set(catalog.groups.flatMap((g) => g.entries?.map((e) => e.name) ?? []));
  expect([...pageNames].sort()).toEqual([...playerNames].sort());
  // A kit name that Dirt-Samples also defines is listed once, under drum machines (TR-909 plays it).
  await expect(page.getByRole('button', { name: 'Copy bd', exact: true })).toHaveCount(1);
});

test('one preview per group requests its pinned file, plays, and stops by itself', async ({
  page,
}) => {
  // Ten real previews of ~3 s each (one 2 s cycle + 0.5 s tail + loading) need more than the default.
  test.setTimeout(90_000);
  const requested = await routeSounds(page);
  await openSounds(page);
  for (const [, name, file] of PREVIEW_ONE_PER_GROUP) {
    const button = await findEntry(page, name);
    await button.click();
    await expect(page.getByRole('button', { name: `Stop ${name}`, exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: `Preview ${name}`, exact: true })).toHaveText(
      'Preview',
      { timeout: 10_000 },
    );
    if (file) {
      expect(
        requested.some((url) => url.includes(file) && PINNED.test(url)),
        `${name} fetched ${file} from a pinned URL`,
      ).toBe(true);
    }
  }
  await expect(page.getByText('Couldn’t play this sound')).toHaveCount(0);
});

test('a preview whose file is missing says so, and the page keeps working', async ({ page }) => {
  await routeSounds(page, { missing: ['casio/'] });
  await openSounds(page);
  await (await findEntry(page, 'casio')).click();
  await expect(page.getByText('Couldn’t play this sound')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('status')).toHaveText('Couldn’t play casio.');
  await (await findEntry(page, 'tom')).click();
  await expect(page.getByRole('button', { name: 'Stop tom', exact: true })).toBeVisible({
    timeout: 15_000,
  });
});

test('with one source blocked, only its group is unavailable; Create still plays', async ({
  page,
}) => {
  await routeSounds(page, { abort: ['vcsl'] });
  await openSounds(page);
  await expect(page.getByRole('heading', { name: /^VCSL/ })).toContainText('Unavailable right now');
  await expect(page.getByRole('heading', { name: /^Piano/ })).not.toContainText('Unavailable');
  await (await findEntry(page, 'piano')).click();
  await expect(page.getByRole('button', { name: 'Stop piano', exact: true })).toBeVisible({
    timeout: 15_000,
  });

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Create' })
    .click();
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText('note("c3").s("sawtooth")');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Update' })).toBeVisible({ timeout: 15_000 });
});

test('leaving Sounds mid-preview stops it', async ({ page }) => {
  await routeSounds(page);
  await openSounds(page);
  await (await findEntry(page, 'piano')).click();
  await expect(page.getByRole('button', { name: 'Stop piano', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Library' })
    .click();
  // The player answers `stop` with a `stopped` that names no preview (the timer's would carry an id).
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as Window & { __playerMessages: { type: string; id?: string }[] }
        ).__playerMessages.some((m) => m.type === 'stopped' && m.id === undefined),
      ),
    )
    .toBe(true);
});

test('keyboard only: search, preview and copy a bank; phone width; no API calls or storage', async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL! });
  await routeSounds(page);
  const apiCalls: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.startsWith('/api')) apiCalls.push(req.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await openSounds(page);
  const storageBefore = await page.evaluate(() => Object.keys(localStorage).sort());

  await search(page).focus();
  await page.keyboard.type('808');
  await page.keyboard.press('Tab'); // the group's disclosure button
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Preview RolandTR808' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Stop RolandTR808' })).toBeVisible({
    timeout: 15_000,
  });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Copy RolandTR808' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText(
    'Copied .bank("RolandTR808") to the clipboard.',
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('.bank("RolandTR808")');

  await search(page).fill('');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(apiCalls).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(storageBefore);
});
