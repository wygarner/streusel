import { expect, test, type Page } from '@playwright/test';

// Side nav and routing against the production build (`vite preview`, or the compose stack's Caddy
// with E2E_BASE_URL): deep links, reloads, history, the collapse preference, phone width, and the
// player staying sandboxed across page changes. Task: collapsible-side-nav.

test.beforeEach(async ({ page }) => {
  // Offline and deterministic: no sample maps. Synths still load, so the player reports ready.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
});

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test('every page can be opened and reloaded from its address', async ({ page }) => {
  for (const [path, title] of [
    ['/library', 'Library'],
    ['/imports', 'Imports'],
    ['/create', 'Create'],
    ['/', 'Create'],
  ] as const) {
    await page.goto(path);
    await expect(heading(page)).toHaveText(title);
    await page.reload();
    await expect(heading(page)).toHaveText(title);
    await expect(page).toHaveTitle(`${title} · Streusel`);
  }
});

test('an unknown address redirects to Create', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page).toHaveURL(/\/create$/);
  await expect(heading(page)).toHaveText('Create');
});

test('Back and Forward move between pages', async ({ page }) => {
  await page.goto('/');
  await nav(page).getByRole('link', { name: 'Library' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await nav(page).getByRole('link', { name: 'Imports' }).click();
  await expect(heading(page)).toHaveText('Imports');

  await page.goBack();
  await expect(heading(page)).toHaveText('Library');
  await page.goBack();
  await expect(heading(page)).toHaveText('Create');
  await page.goForward();
  await expect(heading(page)).toHaveText('Library');
});

test('the collapsed side nav survives a reload', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Side navigation' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(nav(page).getByRole('link', { name: 'Imports' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Side navigation' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('at phone width: no sideways scroll, and the nav is a drawer', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/create', '/library', '/imports']) {
    await page.goto(path);
    await expect(heading(page)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(0);
  }

  await expect(page.getByRole('button', { name: 'Side navigation' })).toBeHidden();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const drawer = page.getByRole('dialog', { name: 'Streusel' });
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  await page.getByRole('button', { name: 'Open navigation' }).click();
  await drawer.getByRole('link', { name: 'Library' }).click();
  await expect(drawer).toBeHidden();
  await expect(heading(page)).toHaveText('Library');
});

test('the player stays the same opaque-origin sandbox across page changes', async ({ page }) => {
  await page.goto('/');
  const play = page.getByRole('button', { name: 'Play' });
  await expect(play).toBeEnabled({ timeout: 20_000 }); // player loaded and reported ready

  for (const name of ['Library', 'Imports', 'Create']) {
    await nav(page).getByRole('link', { name }).click();
  }
  await expect(heading(page)).toHaveText('Create');
  const frames = page.locator('iframe[title="Pattern player"]');
  await expect(frames).toHaveCount(1);
  await expect(frames).toHaveAttribute('sandbox', 'allow-scripts');
  // Still ready: the frame was kept, not reloaded.
  await expect(play).toBeEnabled();
});
