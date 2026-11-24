import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Strudel visuals and sliders in Create (#68, task brief E4–E8). Patterns still run only in the
// opaque-origin player; the frame itself is the visual area below the editor.

const PLAYER = 'iframe[title="Pattern player"]';

async function setEditor(page: Page, code: string) {
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

/** Presses Play and, if the browser wants a click inside the player first, gives it one. */
async function play(page: Page) {
  await page.getByRole('button', { name: /^(Play|Update)$/ }).click();
  const start = page.frameLocator(PLAYER).getByRole('button', { name: 'Click to start audio' });
  const playing = page.getByRole('status').filter({ hasText: 'Playing' });
  const first = await Promise.race([
    start.waitFor({ timeout: 15_000 }).then(() => 'start' as const),
    playing.waitFor({ timeout: 15_000 }).then(() => 'playing' as const),
  ]);
  if (first === 'start') await start.click();
  await expect(playing).toBeVisible({ timeout: 15_000 });
}

/** True when any canvas in the player has a non-transparent pixel. */
async function playerHasDrawing(page: Page): Promise<boolean> {
  return page
    .frameLocator(PLAYER)
    .locator('body')
    .evaluate(() =>
      [...document.querySelectorAll('canvas')].some((canvas) => {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx || canvas.width === 0 || canvas.height === 0) return false;
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return true;
        return false;
      }),
    );
}

test.beforeEach(async ({ page }) => {
  // Offline and deterministic: no sample maps. Synths still load.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  // Record the player's messages (types only) so a test can tell whether playback restarted.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __playerMessages: string[] }).__playerMessages = seen;
    window.addEventListener('message', (event) => {
      if (event.origin !== 'null') return;
      const type = (event.data as { type?: unknown } | null)?.type;
      // Highlights stream every frame while playing (#97); they say nothing about restarts.
      if (typeof type === 'string' && type !== 'highlight') seen.push(type);
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 20_000 });
});

test('a piano roll draws in the player below the editor, and Stop clears it', async ({ page }) => {
  const frame = page.locator(PLAYER);
  await expect(frame).toHaveClass(/h-0/);

  await setEditor(page, 'note("c3 e3 g3 b3").s("sawtooth").color("orange").pianoroll()');
  await play(page);

  await expect(frame).not.toHaveClass(/h-0/);
  const editorBox = (await page.getByTestId('code-editor').boundingBox())!;
  const frameBox = (await frame.boundingBox())!;
  expect(frameBox.height).toBeGreaterThanOrEqual(110);
  expect(frameBox.y).toBeGreaterThanOrEqual(editorBox.y + editorBox.height - 1);
  await expect.poll(() => playerHasDrawing(page), { timeout: 10_000 }).toBe(true);

  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(frame).toHaveClass(/h-0/);
  await expect.poll(() => playerHasDrawing(page)).toBe(false);
});

test('an inline visual (._punchcard) also shows below the editor', async ({ page }) => {
  await setEditor(page, 'note("c3 e3 g3").s("triangle")._punchcard()');
  await play(page);
  await expect(page.locator(PLAYER)).not.toHaveClass(/h-0/);
  await expect.poll(() => playerHasDrawing(page), { timeout: 10_000 }).toBe(true);
});

test('code without a visual keeps the player collapsed', async ({ page }) => {
  await setEditor(page, 'note("c3 e3").s("sawtooth")');
  await play(page);
  await expect(page.locator(PLAYER)).toHaveClass(/h-0/);
});

test('dragging a slider rewrites the code and changes the playing value without a restart', async ({
  page,
}) => {
  const code = 'note("c3 e3").s("sawtooth").lpf(slider(800, 100, 4000, 10))';
  await setEditor(page, code);
  await play(page);

  const slider = page.locator('.cm-strudel-slider input');
  await expect(slider).toHaveCount(1);
  const sliderId = (await slider.getAttribute('data-slider-id'))!;
  const before = await page.evaluate(() =>
    (window as unknown as { __playerMessages: string[] }).__playerMessages.join(','),
  );

  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 5 });
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();

  // The literal in the code changed…
  const text = await page.locator('.cm-content').innerText();
  const literal = Number(/slider\((\d+(?:\.\d+)?)/.exec(text)![1]);
  expect(literal).toBeGreaterThan(800);
  // …the player now plays that value (read through the player's own sliderWithID)…
  await expect
    .poll(() =>
      page
        .frameLocator(PLAYER)
        .locator('body')
        .evaluate(
          (_body, id) =>
            (
              globalThis as unknown as {
                sliderWithID: (
                  id: string,
                  v: number,
                ) => {
                  firstCycle(): { value: unknown }[];
                };
              }
            )
              .sliderWithID(id, -1)
              .firstCycle()[0]!.value,
          sliderId,
        ),
    )
    .toBe(literal);
  // …and playback was never restarted: no new evaluate round trip.
  const after = await page.evaluate(() =>
    (window as unknown as { __playerMessages: string[] }).__playerMessages.join(','),
  );
  expect(after).toBe(before);

  // One undo step puts the original value back.
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(page.locator('.cm-content')).toContainText('slider(800, 100, 4000, 10)');
});

test('a generated import plays with its piano roll and one volume slider per instrument', async ({
  page,
}) => {
  // pattern-gen's reviewed snapshot for a drums + bass + other result (#68 PR 3).
  const code = readFileSync(
    new URL('../../../packages/pattern-gen/__snapshots__/multi-stem.strudel.js', import.meta.url),
    'utf8',
  );
  await setEditor(page, code);
  await play(page);
  // No pattern error in the editor pane (the Chat tab's AI-setup alert is unrelated: no API in e2e).
  await expect(page.getByRole('region', { name: 'Editor' }).getByRole('alert')).toHaveCount(0);
  await expect(page.locator(PLAYER)).not.toHaveClass(/h-0/);
  await expect(page.locator('.cm-strudel-slider input')).toHaveCount(3);
  await expect.poll(() => playerHasDrawing(page), { timeout: 10_000 }).toBe(true);
});

test('a new track plays its four-on-the-floor starter with kick and hats sliders and a piano roll (#93, #95)', async ({
  page,
}) => {
  // The editor holds the starter code on first load.
  await expect(page.locator('.cm-content')).toContainText('kick: s("bd*4")');
  await expect(page.locator('.cm-strudel-slider input')).toHaveCount(0); // ranges come after a run
  await play(page);
  await expect(page.locator('.cm-strudel-slider input')).toHaveCount(2); // kick and hats (#95)
  const frame = page.locator(PLAYER);
  await expect(frame).not.toHaveClass(/h-0/);
  await expect.poll(() => playerHasDrawing(page), { timeout: 10_000 }).toBe(true);
  await page.getByRole('button', { name: 'Stop' }).click();
});

/** The text of every highlighted token in the editor right now. */
const highlighted = (page: Page) =>
  page.locator('.cm-strudel-playing').evaluateAll((els) => els.map((el) => el.textContent ?? ''));
/** The same, without the sound name (`.s("sawtooth")` is mini-notation too, and sounds all along). */
const notes = async (page: Page) => (await highlighted(page)).filter((t) => t !== 'sawtooth');

test('the playing note is highlighted in the code, in turn, and Stop clears it (#97)', async ({
  page,
}) => {
  await setEditor(page, 'note("c3 e3 g3 b3").s("sawtooth")');
  await play(page);

  const seen = new Set<string>();
  await expect
    .poll(
      async () => {
        const now = await notes(page);
        // One note at a time, and only ever one of the four notes.
        expect(now.length).toBeLessThanOrEqual(1);
        for (const text of now) {
          expect(['c3', 'e3', 'g3', 'b3']).toContain(text);
          seen.add(text);
        }
        return seen.size;
      },
      { timeout: 10_000, intervals: [50] },
    )
    .toBeGreaterThanOrEqual(3);

  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.cm-strudel-playing')).toHaveCount(0);
});

test('a chord symbol is highlighted while its chord plays (#97)', async ({ page }) => {
  await setEditor(page, 'chord("<Am C>").voicing().s("sawtooth")');
  await play(page);
  await expect
    .poll(async () => (await notes(page)).join(','), { timeout: 10_000 })
    .toMatch(/^(Am|C)$/);
});
