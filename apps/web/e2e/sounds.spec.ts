import { expect, test, type Page } from '@playwright/test';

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
