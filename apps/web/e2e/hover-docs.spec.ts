import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './fixtures/api';

// Editor hover docs (#178) against the production build: a card after resting on a Strudel function
// name, the close rules, synonyms, no card in strings or comments, Open in Reference, the toolbar
// toggle with its keyboard fallback, phone width, and no third-party requests.

test.beforeEach(async ({ page, context }) => {
  // Offline and deterministic: no sample maps, and strudel.cc is never actually visited.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  await context.route('https://strudel.cc/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>strudel</title>' }),
  );
});

const card = (page: Page) => page.getByTestId('hover-docs');
const panel = (page: Page) => page.getByRole('complementary', { name: 'Side panel' });
const editor = (page: Page) => page.locator('.cm-content');

async function setEditor(page: Page, code: string) {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

/** The screen centre of the `nth` whole-word occurrence of `word` in the editor. */
async function wordCentre(page: Page, word: string, nth = 0) {
  const box = await editor(page).evaluate(
    (root, [w, n]) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let seen = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        const re = new RegExp(`\\b${w as string}\\b`, 'g');
        for (let m = re.exec(text); m; m = re.exec(text)) {
          if (seen++ !== n) continue;
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + (w as string).length);
          const r = range.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
      }
      return null;
    },
    [word, nth] as const,
  );
  if (!box) throw new Error(`"${word}" not in the editor`);
  return box;
}

async function hover(page: Page, word: string, nth = 0) {
  const { x, y } = await wordCentre(page, word, nth);
  await page.mouse.move(x, y);
}

/** Somewhere in the editor with no code: below the last line. */
async function rest(page: Page) {
  const box = (await editor(page).boundingBox())!;
  await page.mouse.move(box.x + box.width - 10, box.y + box.height - 10);
}

async function open(page: Page, code: string) {
  await mockApi(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/create');
  await setEditor(page, code);
  await rest(page);
}

test('resting on a function shows its card; passing over code does not', async ({ page }) => {
  await open(page, 'note("c e g").s("piano").lpf(800)');

  // Sweep quickly across the whole line, ending away from the code.
  const start = await wordCentre(page, 'note');
  const end = await wordCentre(page, 'lpf');
  await page.mouse.move(start.x, start.y);
  await page.mouse.move(end.x + 80, end.y, { steps: 5 });
  await rest(page);
  await page.waitForTimeout(900);
  await expect(card(page)).toHaveCount(0);

  await hover(page, 'note');
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toHaveAttribute('role', 'tooltip');
  await expect(card(page)).toContainText('note');
  await expect(card(page).getByRole('button', { name: 'Open in Reference' })).toBeVisible();
  await expect(card(page).getByRole('link', { name: 'View on strudel.cc' })).toBeVisible();
});

test('the pointer can move into the card; leaving, Escape, typing and scrolling close it', async ({
  page,
}) => {
  await open(page, `${'s("bd")\n'.repeat(60)}note("c").lpf(800)`);
  await page.locator('.cm-scroller').evaluate((el) => (el.scrollTop = 0));
  await rest(page);

  await hover(page, 's');
  await expect(card(page)).toBeVisible();
  const box = (await card(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 12, { steps: 4 });
  await page.waitForTimeout(600);
  await expect(card(page)).toBeVisible();
  // Its text can be selected (drag across the function's name).
  const name = (await card(page).locator('p').first().boundingBox())!;
  await page.mouse.move(name.x + 1, name.y + name.height / 2, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(name.x + 40, name.y + name.height / 2, { steps: 4 });
  await page.mouse.up();
  expect(await page.evaluate(() => getSelection()?.toString().trim())).toBeTruthy();
  await expect(card(page)).toBeVisible();

  await rest(page);
  await expect(card(page)).toHaveCount(0);

  await hover(page, 's');
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);

  await editor(page).click({ position: { x: 5, y: 5 } });
  await hover(page, 's');
  await expect(card(page)).toBeVisible();
  await page.keyboard.type('x');
  await expect(card(page)).toHaveCount(0);

  await hover(page, 's', 2);
  await expect(card(page)).toBeVisible();
  await page.mouse.wheel(0, 300);
  await expect(card(page)).toHaveCount(0);
});

test('a synonym names its main function; strings and comments show nothing', async ({ page }) => {
  await open(page, '// note here\ns("bd sd").cutoff(800)');

  await hover(page, 'cutoff');
  await expect(card(page)).toContainText('cutoff is a synonym of lpf');
  await rest(page);
  await expect(card(page)).toHaveCount(0);

  for (const word of ['bd', 'note']) {
    await hover(page, word);
    await page.waitForTimeout(900);
    await expect(card(page)).toHaveCount(0);
    await rest(page);
  }
});

test('Open in Reference shows the hidden panel at the function; strudel.cc opens a new tab', async ({
  page,
}) => {
  await open(page, 's("bd").lpf(800)');
  const toggle = page.getByRole('button', { name: 'Side panel' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await hover(page, 'lpf');
  const popup = page.waitForEvent('popup');
  await card(page).getByRole('link', { name: 'View on strudel.cc' }).click();
  expect((await popup).url()).toMatch(/^https:\/\/strudel\.cc\//);

  await page.bringToFront();
  await hover(page, 'lpf');
  await card(page).getByRole('button', { name: 'Open in Reference' }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel(page).getByRole('heading', { name: 'lpf', level: 3 })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await panel(page).getByRole('button', { name: 'Back' }).click();
  await expect(panel(page).getByLabel('Search functions')).toBeVisible();
});

test('the toggle turns hover off and is remembered; the shortcut still works', async ({ page }) => {
  await open(page, 'note("c")');
  const toggle = page.getByRole('button', { name: 'Hover docs' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  await hover(page, 'note');
  await page.waitForTimeout(900);
  await expect(card(page)).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Hover docs' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await setEditor(page, 'note("c")');
  await page.keyboard.press('Home');
  await page.keyboard.press('ControlOrMeta+K');
  await page.keyboard.press('ControlOrMeta+I');
  const dialog = page.getByRole('dialog', { name: 'note documentation' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialog).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
});

test('at phone width the card fits and Open in Reference opens the sheet', async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/create');
  await setEditor(page, 'note("c e g b").s("sawtooth").lpf(800).room(0.4)');
  await rest(page);

  await hover(page, 'lpf');
  await expect(card(page)).toBeVisible();
  const box = (await card(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

  await card(page).getByRole('button', { name: 'Open in Reference' }).click();
  const sheet = page.getByRole('dialog', { name: 'Side panel' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'lpf', level: 3 })).toBeVisible();
});

test('hovering makes no requests beyond the app itself', async ({ page, baseURL }) => {
  await open(page, 'note("c").lpf(800)');
  const foreign: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL!) && !r.url().startsWith('data:')) foreign.push(r.url());
  });
  await hover(page, 'note');
  await expect(card(page)).toBeVisible();
  await rest(page);
  await hover(page, 'lpf');
  await expect(card(page)).toContainText('lpf');
  expect(foreign).toEqual([]);
});
