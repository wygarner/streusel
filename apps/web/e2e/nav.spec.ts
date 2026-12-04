import { expect, test, type Locator, type Page } from '@playwright/test';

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
    ['/sounds', 'Sounds'],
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
  await nav(page).getByRole('link', { name: 'Sounds' }).click();
  await expect(page).toHaveURL(/\/sounds$/);

  await page.goBack();
  await expect(heading(page)).toHaveText('Imports');
  await page.goForward();
  await expect(heading(page)).toHaveText('Sounds');
  await page.goBack();
  await page.goBack();
  await expect(heading(page)).toHaveText('Library');
  await page.goBack();
  await expect(heading(page)).toHaveText('Create');
  await page.goForward();
  await expect(heading(page)).toHaveText('Library');
});

test('the collapsed side nav survives a reload', async ({ page }) => {
  await page.goto('/library');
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

test('Create collapses the nav without changing the preference, on reload, Back and Forward', async ({
  page,
}) => {
  const toggle = page.getByRole('button', { name: 'Side navigation' });
  await page.goto('/library');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await nav(page).getByRole('link', { name: 'Create' }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.goBack();
  await expect(heading(page)).toHaveText('Library');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.goForward();
  await expect(heading(page)).toHaveText('Create');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => localStorage.getItem('streusel.navCollapsed'))).toBeNull();
});

test('at phone width: no sideways scroll, and the nav is a drawer', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/create', '/library', '/imports', '/sounds']) {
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

test('the source link names the license in full, unclipped, at every nav width', async ({
  page,
}) => {
  const label = 'Source code (AGPL-3.0-or-later)';
  /** Every line of the label lies inside the link, and the link inside the window. */
  const fits = (link: Locator) =>
    link.evaluate((a) => {
      const box = a.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(a.querySelector('span')!);
      const lines = [...text.getClientRects()];
      return (
        lines.length > 0 &&
        box.right <= window.innerWidth &&
        box.bottom <= window.innerHeight &&
        lines.every(
          (r) =>
            r.left >= box.left &&
            r.right <= box.right &&
            r.top >= box.top &&
            r.bottom <= box.bottom,
        )
      );
    });

  await page.goto('/library');
  const link = page.getByRole('link', { name: label, exact: true });
  await expect(link).toBeVisible();
  expect(await fits(link), 'expanded side nav').toBe(true);

  // Collapsed: the same square as the rail's other items, with the label as its name and tooltip.
  await page.getByRole('button', { name: 'Side navigation' }).click();
  await expect(link).toHaveAttribute('title', label);
  await expect
    .poll(async () => {
      const box = await link.boundingBox();
      return box && [Math.round(box.width), Math.round(box.height)];
    })
    .toEqual([39, 40]);

  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const drawer = page.getByRole('dialog', { name: 'Streusel' });
  const drawerLink = drawer.getByRole('link', { name: label, exact: true });
  await expect(drawerLink).toBeVisible();
  expect(await fits(drawerLink), 'phone menu').toBe(true);
});

test('the players stay the same opaque-origin sandboxes across page changes', async ({ page }) => {
  await page.goto('/');
  const play = page.getByRole('button', { name: 'Play' });
  await expect(play).toBeEnabled({ timeout: 20_000 }); // player loaded and reported ready
  // The Sounds player loads on the first visit to Sounds, not before.
  await expect(page.locator('iframe[title="Sound preview player"]')).toHaveCount(0);

  await nav(page).getByRole('link', { name: 'Sounds' }).click();
  const preview = page.getByRole('button', { name: 'Preview sawtooth', exact: true });
  await expect(preview).toBeEnabled({ timeout: 20_000 });

  for (const name of ['Library', 'Imports', 'Sounds', 'Create']) {
    await nav(page).getByRole('link', { name }).click();
  }
  await expect(heading(page)).toHaveText('Create');
  for (const title of ['Pattern player', 'Sound preview player']) {
    const frames = page.locator(`iframe[title="${title}"]`);
    await expect(frames).toHaveCount(1);
    await expect(frames).toHaveAttribute('sandbox', 'allow-scripts');
  }
  // Still ready: the frames were kept, not reloaded.
  await expect(play).toBeEnabled();
  await nav(page).getByRole('link', { name: 'Sounds' }).click();
  await expect(preview).toBeEnabled();
});
