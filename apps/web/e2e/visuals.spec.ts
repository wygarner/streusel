import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Strudel visuals and sliders in Create (#68, task brief E4–E8). Patterns still run only in the
// opaque-origin player; the frame itself is the visual area: in the side panel, or below the editor (#128).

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
      // Highlights (#97) and the clock (#119) stream while playing; they say nothing about restarts.
      if (typeof type === 'string' && type !== 'highlight' && type !== 'clock') seen.push(type);
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 20_000 });
});

const ROLL = 'note("c3 e3 g3 b3").s("sawtooth").color("orange").pianoroll()';
type Box = { x: number; y: number; width: number; height: number };
const box = async (locator: Locator): Promise<Box> => (await locator.boundingBox())!;
const sidePanel = (page: Page) => page.getByRole('complementary', { name: 'Side panel' });
const editorBox = (page: Page) => box(page.getByTestId('code-editor'));
const frameBox = (page: Page) => box(page.locator(PLAYER));

/** The visual is at the bottom of the side panel, filling its width, under the tab content. */
async function expectDocked(page: Page) {
  await expect
    .poll(async () => {
      const [frame, panel] = [await frameBox(page), await box(sidePanel(page))];
      return (
        Math.abs(frame.x - panel.x) < 1 &&
        Math.abs(frame.width - panel.width) < 1 &&
        Math.abs(frame.y + frame.height - (panel.y + panel.height)) < 1 &&
        frame.height >= 110
      );
    })
    .toBe(true);
}

/** The visual is in the editor's column, under the editor and, when given, the Keys drawer. */
async function expectBelowEditor(page: Page, keys = false) {
  await expect
    .poll(async () => {
      const [frame, editor] = [await frameBox(page), await editorBox(page)];
      const above = keys ? await box(page.locator('#create-keys-drawer').first()) : editor;
      return (
        Math.abs(frame.x - editor.x) < 1 &&
        Math.abs(frame.width - editor.width) < 1 &&
        frame.y >= above.y + above.height - 1 &&
        frame.height >= 110
      );
    })
    .toBe(true);
}

/** Every canvas's backing size matches the size it is shown at: nothing is stretched. */
async function expectCrisp(page: Page, count = 1) {
  await expect
    .poll(() =>
      page
        .frameLocator(PLAYER)
        .locator('body')
        .evaluate((_body, expected) => {
          const all = [...document.querySelectorAll('canvas')];
          const rows = all.filter((c) => c.id.startsWith('inline-visual-'));
          const shown = rows.length > 0 ? rows : all;
          return (
            shown.length === expected &&
            shown.every((c) => {
              const r = c.getBoundingClientRect();
              return (
                Math.abs(c.width - r.width * devicePixelRatio) <= 2 &&
                Math.abs(c.height - r.height * devicePixelRatio) <= 2 &&
                Math.abs(r.width - innerWidth) <= 1
              );
            })
          );
        }, count),
    )
    .toBe(true);
}

/** Counts loads of Create's player, and lists the evaluations it reported playing. */
function watchPlayback(page: Page) {
  let loads = 0;
  page.on('framenavigated', (frame) => {
    void frame
      .frameElement()
      .then((el) => el.getAttribute('title'))
      .then((title) => {
        if (title === 'Pattern player') loads++;
      })
      .catch(() => undefined);
  });
  return {
    async expectUninterrupted() {
      await expect(page.getByRole('status').filter({ hasText: 'Playing' })).toBeVisible();
      const seen = await page.evaluate(
        () => (window as unknown as { __playerMessages: string[] }).__playerMessages,
      );
      expect(seen.filter((t) => t === 'playing')).toHaveLength(1);
      expect(seen).not.toContain('stopped');
      expect(seen).not.toContain('error');
      expect(loads).toBe(0);
    },
  };
}

test('a piano roll draws at the bottom of the side panel, taking nothing from the editor or Keys, and Stop clears it (#128)', async ({
  page,
}) => {
  const frame = page.locator(PLAYER);
  await expect(frame).toHaveClass(/h-0/);
  await setEditor(page, ROLL);
  const keys = page.getByRole('button', { name: 'Keys', exact: true });
  const closed = await editorBox(page);
  await keys.click();
  await expect(page.getByRole('region', { name: 'Keys' })).toBeVisible();
  const open = await editorBox(page);
  const tabContent = page.getByRole('tabpanel', { name: 'Chat' });
  const tabBefore = await box(tabContent);

  await play(page);
  await expectDocked(page);
  expect((await editorBox(page)).height).toBeCloseTo(open.height, 0);
  await keys.click();
  await expect(page.getByRole('region', { name: 'Keys' })).toHaveCount(0);
  expect((await editorBox(page)).height).toBeCloseTo(closed.height, 0);

  // The tab content ends above the visual, and the page doesn't scroll.
  const tab = await box(tabContent);
  expect(tab.y + tab.height).toBeLessThanOrEqual((await frameBox(page)).y + 1);
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
  ).toBeLessThanOrEqual(0);
  await expect.poll(() => playerHasDrawing(page), { timeout: 10_000 }).toBe(true);

  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(frame).toHaveClass(/h-0/);
  await expect(page.getByTestId('visual-slot')).toHaveCount(0);
  await expect.poll(() => playerHasDrawing(page)).toBe(false);
  expect((await box(tabContent)).height).toBeCloseTo(tabBefore.height, 0);
});

test('the track plays on while the layout changes, and the visual follows it (#128)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await setEditor(page, ROLL);
  await play(page);
  const playback = watchPlayback(page);
  const toggle = page.getByRole('button', { name: 'Side panel' });
  const handle = page.getByRole('separator', { name: 'Resize side panel' });
  const check = async (docked: boolean, keys = false) => {
    if (docked) await expectDocked(page);
    else await expectBelowEditor(page, keys);
    await expectCrisp(page);
    await expect.poll(() => playerHasDrawing(page)).toBe(true);
    await playback.expectUninterrupted();
  };
  await check(true);

  // Keyboard resize, then a pointer drag to the left (the panel grows).
  await handle.focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft');
  await check(true);
  const before = (await box(sidePanel(page))).width;
  const grip = await box(handle);
  const y = grip.y + 200;
  await page.mouse.move(grip.x + 3, y);
  await page.mouse.down();
  await page.mouse.move(grip.x + 60, y, { steps: 8 });
  await page.mouse.up();
  expect((await box(sidePanel(page))).width).toBeLessThan(before - 30);
  await check(true);

  // Starting a drag level with the visual works too: the frame takes no pointer events.
  const low = await box(handle);
  const lowY = (await frameBox(page)).y + 40;
  await page.mouse.move(low.x + 3, lowY);
  await page.mouse.down();
  await page.mouse.move(low.x - 60, lowY, { steps: 8 });
  await page.mouse.up();
  expect((await box(handle)).x).toBeLessThan(low.x - 30);
  await check(true);

  await page.getByRole('tab', { name: 'Reference' }).click();
  await check(true);

  // Dragged shut: below the editor. Shown again: back in the panel.
  const wide = await box(handle);
  await page.mouse.move(wide.x + 3, 200);
  await page.mouse.down();
  await page.mouse.move(page.viewportSize()!.width - 2, 200, { steps: 12 });
  await page.mouse.up();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await check(false);
  await toggle.click();
  await check(true);

  // Hidden with Keys open: below the drawer.
  await page.getByRole('button', { name: 'Keys', exact: true }).click();
  await check(true);
  await toggle.click();
  await check(false, true);
  await toggle.click();
  await check(true);

  // Phone width and back, with Keys still open.
  const desktopDrawer = await box(page.getByRole('region', { name: 'Keys' }));
  const desktopPanel = await box(sidePanel(page));
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 800 });
  await check(false, true);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.setViewportSize(size);
  await check(true);
  // The drawer and panel get their own sizes back, not the phone's.
  await expect
    .poll(async () => {
      const drawer = await box(page.getByRole('region', { name: 'Keys' }));
      return Math.abs(drawer.height - desktopDrawer.height);
    })
    .toBeLessThan(5);
  expect(Math.abs((await box(sidePanel(page))).width - desktopPanel.width)).toBeLessThan(5);
});

test('an open Keys drawer takes the phone or desktop height when the width changes (#128)', async ({
  page,
}) => {
  const phone = { width: 390, height: 800 };
  const size = page.viewportSize()!;
  const keys = page.getByRole('region', { name: 'Keys' });
  const height = async () => (await box(keys)).height;
  await page.getByRole('button', { name: 'Keys', exact: true }).click();
  await expect(keys).toBeVisible();
  const desktop = await height();

  for (let i = 0; i < 2; i++) {
    await page.setViewportSize(phone);
    // 60% of the screen's height (`phoneKeysHeight`).
    await expect.poll(async () => Math.abs((await height()) - 480)).toBeLessThan(5);
    await page.setViewportSize(size);
    await expect.poll(async () => Math.abs((await height()) - desktop)).toBeLessThan(5);
  }
});

test('a page loaded at phone width gets the remembered panel when widened, and playing carries on (#128)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.evaluate(() => localStorage.setItem('streusel.createPanelSize', '40'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 20_000 });
  await setEditor(page, ROLL);
  await play(page);
  const playback = watchPlayback(page);
  await expectBelowEditor(page);
  await page.setViewportSize({ width: 1400, height: 800 });
  await expectDocked(page);
  const { width } = await box(sidePanel(page));
  expect(width).toBeGreaterThan(1300 * 0.37);
  expect(width).toBeLessThan(1400 * 0.42);
  expect(await page.evaluate(() => localStorage.getItem('streusel.createPanelSize'))).toBe('40');
  await playback.expectUninterrupted();
});

test('a slider still rewrites its own literal after the width changes under edited code (#128)', async ({
  page,
}) => {
  await setEditor(page, 'note("c3 e3").s("sawtooth").lpf(slider(800, 100, 4000, 10))');
  await play(page);
  // Move the literal after the evaluation, then cross the breakpoint both ways.
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.insertText('// edited\n');
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(sidePanel(page)).toHaveCount(0);
  await page.setViewportSize(size);
  await expect(sidePanel(page)).toBeVisible();
  const slider = page.locator('.cm-strudel-slider input');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.cm-content')).toContainText(
    /\/\/ edited.*lpf\(\s*slider\(810, 100, 4000, 10\)\)/s,
  );
});

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`at device pixel ratio ${deviceScaleFactor}`, () => {
    test.use({ deviceScaleFactor });
    test('two inline visuals keep their shape when the frame is resized (#128)', async ({
      page,
    }) => {
      await setEditor(
        page,
        'stack(note("c3 e3").s("sawtooth")._pianoroll(), note("g3 b3").s("triangle")._punchcard())',
      );
      await play(page);
      await expectDocked(page);
      await expectCrisp(page, 2);
      await page.getByRole('button', { name: 'Side panel' }).click();
      await expectBelowEditor(page);
      // Past Strudel's own 200 ms resize handling, which used to undo the rows' layout.
      await page.waitForTimeout(400);
      await expectCrisp(page, 2);
      await expect.poll(() => playerHasDrawing(page)).toBe(true);
    });
  });
}

test('an inline visual keeps its shape when the code fails after creating it (#131)', async ({
  page,
}) => {
  await setEditor(page, ROLL);
  await play(page);
  await expectDocked(page);
  for (const [code, rows] of [
    ['stack(note("c3 e3").s("sawtooth")._pianoroll(), undefinedThing)', 1],
    [
      'stack(note("c3").s("sawtooth")._pianoroll(), note("g3").s("triangle")._punchcard(), undefinedThing)',
      2,
    ],
  ] as const) {
    await setEditor(page, code);
    await page.getByRole('button', { name: /^(Play|Update)$/ }).click();
    await expect(page.getByRole('region', { name: 'Editor' }).getByRole('alert')).toContainText(
      'undefinedThing',
    );
    await expectCrisp(page, rows);
  }
  // The next successful run draws as usual.
  await setEditor(page, 'note("c3 e3").s("sawtooth")._pianoroll()');
  await play(page);
  await expectCrisp(page, 1);
  await expect.poll(() => playerHasDrawing(page)).toBe(true);
});

test('a dialog paints above the docked visual (#128)', async ({ page }) => {
  await setEditor(page, ROLL);
  await play(page);
  await expectDocked(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  // The overlay covers the whole page: at the frame, it is what's on top.
  const f = await frameBox(page);
  const top = await page.evaluate(
    ([x, y]) => {
      const frame = document.querySelector<HTMLElement>('iframe[title="Pattern player"]')!;
      frame.style.pointerEvents = 'auto'; // so hit-testing sees the stacking order
      return document.elementFromPoint(x!, y!)?.tagName;
    },
    [f.x + 10, f.y + 10],
  );
  expect(top).not.toBe('IFRAME');
});

test('an inline visual (._punchcard) also shows', async ({ page }) => {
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

test('a slider in the lane card drives the playing track and rewrites the main code (#219)', async ({
  page,
}) => {
  const code = [
    'const lead = note("c3 e3").s("sawtooth").lpf(slider(800, 100, 4000, 10))',
    'const page = { tune: "x" }',
    'const lanes = { tune: { clips: { x: lead } } }',
    'lead',
  ].join('\n');
  await setEditor(page, code);
  await play(page);
  const main = page.locator('.cm-content').first();
  await expect(main.locator('.cm-strudel-slider input')).toHaveCount(1);
  const before = await page.evaluate(() =>
    (window as unknown as { __playerMessages: string[] }).__playerMessages.join(','),
  );

  // Hover the step `x` in the playlist row, open the clip, and drag the card's slider.
  const box = await main.evaluate((root) => {
    const line = [...root.querySelectorAll('.cm-line')].find((l) =>
      l.textContent!.startsWith('const page'),
    )!;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let offset = line.textContent!.indexOf('"x"') + 1;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const len = node.textContent!.length;
      if (offset < len) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const r = range.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
      offset -= len;
    }
    throw new Error('no step');
  });
  await page.mouse.move(box.x, box.y);
  const card = page.getByTestId('lane-card');
  await card.locator('.cm-laneCard-row').first().click();
  const slider = card.locator('.cm-strudel-slider input');
  await expect(slider).toHaveCount(1);
  const sliderId = (await slider.getAttribute('data-slider-id'))!;
  // The card is a tooltip: it moves to stay in view as its content widens. Drag once it has settled.
  const s = await settledBox(slider);
  await page.mouse.move(s.x + 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width - 2, s.y + s.height / 2, { steps: 8 });
  await page.mouse.up();

  // The drag rewrites the card's draft; the file keeps its value until Save (2026-12-03).
  const literal = Number(
    /slider\((\d+(?:\.\d+)?)/.exec(await card.locator('.cm-content').innerText())![1],
  );
  expect(literal).toBeGreaterThan(800);
  await expect(main).toContainText('slider(800, 100, 4000, 10)');
  await expect
    .poll(() =>
      page
        .frameLocator(PLAYER)
        .locator('body')
        .evaluate(
          (_body, id) =>
            (
              globalThis as unknown as {
                sliderWithID: (id: string, v: number) => { firstCycle(): { value: unknown }[] };
              }
            )
              .sliderWithID(id, -1)
              .firstCycle()[0]!.value,
          sliderId,
        ),
    )
    .toBe(literal);
  // No new evaluate: the track played on.
  const after = await page.evaluate(() =>
    (window as unknown as { __playerMessages: string[] }).__playerMessages.join(','),
  );
  expect(after).toBe(before);
  // Save writes it; one undo step in the editor puts the value back.
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(main).toContainText(`slider(${literal}, 100, 4000, 10)`);
  await main.click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(main).toContainText('slider(800, 100, 4000, 10)');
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

test('a new track plays its starter: 27 sliders on their numbers, a piano roll, and bd, hh and a1 highlighted (#93, #111)', async ({
  page,
}) => {
  // The editor holds the starter code on first load.
  await expect(page.locator('.cm-content')).toContainText('kick: s("bd*4").bank("RolandTR909")');
  await expect(page.locator('.cm-strudel-slider input')).toHaveCount(0); // ranges come after a run
  await play(page);
  const sliders = page.locator('.cm-strudel-slider input');
  await expect(sliders).toHaveCount(27); // nine each for the kick, hats and bass
  // Every starting value is inside its range, so every thumb sits on its number (#109).
  const pairs = await sliders.evaluateAll((inputs) =>
    (inputs as HTMLInputElement[]).map((input) => {
      // The number is the text right after the control (#109 puts the control before its literal).
      let text = '';
      for (let n = input.parentElement!.nextSibling; n && text.length < 12; n = n.nextSibling)
        text += n.textContent ?? '';
      return [Number(input.value), Number(/^[-\d.]+/.exec(text)?.[0])];
    }),
  );
  for (const [thumb, literal] of pairs) expect(thumb).toBe(literal);
  // Playback highlighting (#97): the kick, the hats and the bass note all light up.
  const lit = new Set<string>();
  await expect
    .poll(
      async () => {
        for (const t of await highlighted(page)) lit.add(t);
        return ['bd', 'hh', 'a1'].every((t) => lit.has(t));
      },
      { timeout: 10_000, intervals: [50] },
    )
    .toBe(true);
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

test('with many sliders, a drag follows the pointer and the thumb ends on the number in the code (#109)', async ({
  page,
}) => {
  // Twenty sliders while playing; each literal changes length as it is dragged (`0` → `1010` …).
  const lines = Array.from(
    { length: 20 },
    (_, i) => `  s("bd*4").gain(slider(0.5, 0, 1)).hpf(slider(${i === 4 ? 0 : 20}, 0, 2000)),`,
  );
  await setEditor(page, `stack(\n${lines.join('\n')}\n)`);
  await play(page);

  const sliders = page.locator('.cm-strudel-slider input');
  await expect(sliders).toHaveCount(40);
  const slider = sliders.nth(9); // line 5's hpf, starting at `0`
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  const y = box.y + box.height / 2;
  const literal = async () => {
    const line = await slider.evaluate((el) => el.closest('.cm-line')!.textContent!);
    return Number(/hpf\(slider\(([^,]+)/.exec(line)![1]);
  };

  // Pointer at fractions of the control's width: the value must follow it, never jumping back.
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  const seen: number[] = [];
  for (const f of [0.5, 0.6, 0.7, 0.8, 0.9]) {
    await page.mouse.move(box.x + box.width * f, y, { steps: 2 });
    seen.push(await literal());
  }
  await page.mouse.up();
  for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThan(seen[i - 1]!);
  expect(seen[0]!).toBeGreaterThan(800);
  expect(seen[0]!).toBeLessThan(1200);

  // After release, the thumb sits on the number the code now holds.
  const final = await literal();
  expect(final).toBe(seen.at(-1));
  expect(Number(await slider.inputValue())).toBe(final);
});

// ── Auditioning a clip from the lane card (#219, spec §10) ────────────────────────────────────────

/** Hovers step `step` in the playlist row on the line starting with `prefix`, and returns the card. */
async function hoverStep(page: Page, prefix: string, step: string) {
  const main = page.locator('.cm-content').first();
  const at = await main.evaluate(
    (root, [p, s]) => {
      const line = [...root.querySelectorAll('.cm-line')].find((l) =>
        l.textContent!.startsWith(p),
      )!;
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      const text = line.textContent!;
      const quote = text.indexOf('"');
      const word = new RegExp(`\\b${s}\\b`).exec(text.slice(quote + 1))!;
      let offset = quote + 1 + word.index;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const len = node.textContent!.length;
        if (offset < len) {
          const range = document.createRange();
          range.setStart(node, offset);
          range.setEnd(node, offset + 1);
          const r = range.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
        offset -= len;
      }
      throw new Error('no step');
    },
    [prefix, step] as const,
  );
  await page.mouse.move(at.x, at.y);
  const card = page.getByTestId('lane-card');
  await expect(card).toBeVisible();
  return card;
}

/** The element's box once it has stopped moving (two reads 100 ms apart agree). */
async function settledBox(locator: Locator): Promise<Box> {
  let last = '';
  let box: Box | null = null;
  await expect
    .poll(
      async () => {
        box = await locator.boundingBox();
        const now = JSON.stringify(box);
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [100] },
    )
    .toBe(true);
  return box!;
}

const AUDITION_TRACK = [
  'setcpm(240/4)', // one bar is one second
  'const lead = note("c3 e3").s("sawtooth").lpf(slider(800, 100, 4000, 10))',
  'const pad = note("g2").s("triangle")',
  'const page = { tune: "x y" }',
  'const lanes = { tune: { clips: { x: lead, y: pad } } }',
  'stack(lead, pad)',
].join('\n');

/** Starts audio with the track's Play (the browser may want a click in the player), then stops. */
async function unlockAudio(page: Page) {
  await play(page);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ready' })).toBeVisible();
}

test('a clip auditions alone from the lane card: once, looped, paused, and stopped by Escape (#219)', async ({
  page,
}) => {
  await setEditor(page, AUDITION_TRACK);
  await unlockAudio(page);
  const status = page.getByRole('toolbar', { name: 'Track' }).getByRole('status');

  let card = await hoverStep(page, 'const page', 'x');
  // The header has Play too, for the hovered letter's clip (2026-12-04).
  await expect(card.locator('.cm-laneCard-headerPlay')).toHaveAccessibleName('Play lead');
  await card.getByRole('list').getByRole('button', { name: 'Play lead' }).click();
  await expect(status).toHaveText('Playing clip lead');
  // The seek bar shows the track stopped, and the toolbar offers Play, not Update.
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  // Loop is off: one bar, then it stops by itself.
  await expect(status).toHaveText('Ready', { timeout: 5_000 });
  await expect(card.getByRole('list').getByRole('button', { name: 'Play lead' })).toBeVisible();

  // Loop on: it keeps going.
  await card.getByRole('button', { name: 'Loop' }).click();
  await expect(card.getByRole('button', { name: 'Loop' })).toHaveAttribute('aria-pressed', 'true');
  await card.getByRole('list').getByRole('button', { name: 'Play lead' }).click();
  await expect(status).toHaveText('Playing clip lead');
  await page.waitForTimeout(2_500);
  await expect(status).toHaveText('Playing clip lead');

  await card.getByRole('list').getByRole('button', { name: 'Pause lead' }).click();
  await expect(status).toHaveText('Paused clip lead');
  await card.getByRole('list').getByRole('button', { name: 'Play lead' }).click();
  await expect(status).toHaveText('Playing clip lead');

  // Closing the card stops it.
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(status).toHaveText('Ready');

  // Loop is remembered while Create is open; the track's Play ends an audition.
  card = await hoverStep(page, 'const page', 'y');
  await expect(card.getByRole('button', { name: 'Loop' })).toHaveAttribute('aria-pressed', 'true');
  await card.getByRole('list').getByRole('button', { name: 'Play pad' }).click();
  await expect(status).toHaveText('Playing clip pad');
  await play(page);
  await expect(status).toHaveText('Playing');
});

test('during an audition, sliders show in the editor and the card and drive it without a restart (#219)', async ({
  page,
}) => {
  await setEditor(page, AUDITION_TRACK);
  await unlockAudio(page);
  const main = page.locator('.cm-content').first();
  const card = await hoverStep(page, 'const page', 'x');
  await card.getByRole('button', { name: 'Loop' }).click();
  await card.locator('.cm-laneCard-row').first().click();
  await card.getByRole('button', { name: 'Play lead' }).click();
  await expect(page.getByRole('toolbar', { name: 'Track' }).getByRole('status')).toHaveText(
    'Playing clip lead',
  );
  // The audition's slider positions map back to the document, in the editor and in the card.
  await expect(main.locator('.cm-strudel-slider input').first()).toBeVisible();
  const slider = card.locator('.cm-strudel-slider input');
  await expect(slider).toHaveCount(1);
  const sliderId = (await slider.getAttribute('data-slider-id'))!;
  const before = await page.evaluate(() =>
    (window as unknown as { __playerMessages: string[] }).__playerMessages.join(','),
  );
  // The card is a tooltip: it moves to stay in view as its content widens. Drag once it has settled.
  const s = await settledBox(slider);
  await page.mouse.move(s.x + 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width - 2, s.y + s.height / 2, { steps: 8 });
  await page.mouse.up();
  // The draft's value drives the audition; the file is unchanged until Save.
  const literal = Number(
    /slider\((\d+(?:\.\d+)?)/.exec(await card.locator('.cm-content').innerText())![1],
  );
  expect(literal).toBeGreaterThan(800);
  await expect(main).toContainText('slider(800');
  await expect
    .poll(() =>
      page
        .frameLocator(PLAYER)
        .locator('body')
        .evaluate(
          (_body, id) =>
            (
              globalThis as unknown as {
                sliderWithID: (id: string, v: number) => { firstCycle(): { value: unknown }[] };
              }
            )
              .sliderWithID(id, -1)
              .firstCycle()[0]!.value,
          sliderId,
        ),
    )
    .toBe(literal);
  const after = await page.evaluate(() =>
    (window as unknown as { __playerMessages: string[] }).__playerMessages.join(','),
  );
  expect(after).toBe(before);
});
