import { expect, test, type Page } from '@playwright/test';

// A test sentinel, not a credential.
const SECRET = 'PARENT-SECRET-0123456789'; // gitleaks:allow

// Pattern code that tries to reach the app from inside the player, then reports what happened by
// throwing: the player sends the error text back through the typed protocol and the app shows it.
// Wrapped in an IIFE: Strudel's transpiler needs the code to end in an expression.
const PROBE = `(() => {
const out = [];
const probe = (name, f) => {
  try { out.push(name + ':LEAK:' + String(f())); } catch (e) { out.push(name + ':blocked'); }
};
probe('parent.localStorage', () => parent.localStorage.getItem('streusel.sandboxProbe'));
probe('top.document', () => top.document.cookie);
probe('parent.document.body', () => window.parent.document.body.innerHTML.length);
probe('parent.location.href', () => parent.location.href);
probe('own.localStorage', () => localStorage.length);
probe('own.cookie', () => document.cookie);
throw new Error('PROBE ' + out.join(' | '));
})()`;

async function setEditor(page: Page, code: string) {
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

test.beforeEach(async ({ page }) => {
  // Keep the test offline and deterministic: no sample maps. Synths still load.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
});

test('pattern code in the player cannot read the app’s storage, document or location', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate((s) => {
    localStorage.setItem('streusel.sandboxProbe', s);
    document.cookie = `session=${s}`;
  }, SECRET);
  await page.reload();

  const play = page.getByRole('button', { name: 'Play' });
  await expect(play).toBeEnabled({ timeout: 20_000 }); // player loaded and reported ready

  await setEditor(page, PROBE);
  await play.click();

  // Some browsers want a click inside the frame before audio starts; the probe runs after it.
  const start = page.frameLocator('iframe[title="Pattern player"]').getByRole('button', {
    name: 'Click to start audio',
  });
  const report = page.getByRole('alert').filter({ hasText: 'PROBE' });
  // (Locator.or can't span frames, so race the two.)
  const first = await Promise.race([
    start.waitFor({ timeout: 15_000 }).then(() => 'start' as const),
    report.waitFor({ timeout: 15_000 }).then(() => 'report' as const),
  ]);
  if (first === 'start') await start.click();

  await expect(report).toBeVisible({ timeout: 15_000 });
  const text = (await report.textContent()) ?? '';
  for (const name of [
    'parent.localStorage',
    'top.document',
    'parent.document.body',
    'parent.location.href',
    'own.localStorage',
    'own.cookie',
  ]) {
    expect(text).toContain(`${name}:blocked`);
  }
  expect(text).not.toContain(':LEAK:');
  expect(text).not.toContain(SECRET);
});

test('the player iframe is sandboxed without same-origin access', async ({ page }) => {
  await page.goto('/');
  const frame = page.locator('iframe[title="Pattern player"]');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  // An opaque-origin document reports the origin "null".
  const origin = await page
    .frameLocator('iframe[title="Pattern player"]')
    .locator('body')
    .evaluate(() => window.origin);
  expect(origin).toBe('null');
});

test('the app bundle contains no pattern evaluator; only the player does', async ({
  page,
  request,
}) => {
  await page.goto('/');
  const html = await (await request.get('/')).text();
  const appScripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]!);
  expect(appScripts.length).toBeGreaterThan(0);
  const visited = new Set<string>();
  const queue = [...appScripts];
  while (queue.length) {
    const src = queue.shift()!;
    if (visited.has(src)) continue;
    visited.add(src);
    const js = await (await request.get(src)).text();
    expect(js, src).not.toContain('evalScope');
    expect(js, src).not.toContain('superdough');
    for (const m of js.matchAll(/from"\.\/([^"]+\.js)"/g)) queue.push(`/assets/${m[1]}`);
  }
  const playerHtml = await (await request.get('/player.html')).text();
  expect(playerHtml).toContain('unsafe-eval');
  expect(html).not.toContain('unsafe-eval');
});

test('the player loads nothing from our server after player.html (works behind any edge login)', async ({
  page,
  baseURL,
}) => {
  // A frame with an opaque origin sends no cookies, so behind any cookie-based gate (e.g. a proxy an
  // operator adds) any further request it made would be answered by the gate, not the app.
  // Simulate that: every same-origin request from the player frame, other than its page, is refused.
  const appOrigin = new URL(baseURL!).origin;
  const refused: string[] = [];
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  await page.route(`${appOrigin}/**`, (route) => {
    const req = route.request();
    const fromPlayer = req.frame().url().includes('/player.html') && !req.isNavigationRequest();
    if (fromPlayer) {
      refused.push(new URL(req.url()).pathname);
      return route.fulfill({ status: 302, headers: { location: 'https://login.invalid/' } });
    }
    return route.continue();
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 20_000 });
  expect(refused).toEqual([]);
});

test('the Sounds page’s player is the same sandbox and loads nothing from our server', async ({
  page,
  baseURL,
}) => {
  const appOrigin = new URL(baseURL!).origin;
  const refused: string[] = [];
  await page.route(`${appOrigin}/**`, (route) => {
    const req = route.request();
    const fromPlayer = req.frame().url().includes('/player.html') && !req.isNavigationRequest();
    if (fromPlayer) {
      refused.push(new URL(req.url()).pathname);
      return route.fulfill({ status: 302, headers: { location: 'https://login.invalid/' } });
    }
    return route.continue();
  });
  await page.goto('/sounds');
  const frame = page.locator('iframe[title="Sound preview player"]');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(frame).toHaveAttribute('src', '/player.html');
  const origin = await page
    .frameLocator('iframe[title="Sound preview player"]')
    .locator('body')
    .evaluate(() => window.origin);
  expect(origin).toBe('null');
  await expect(page.getByRole('button', { name: 'Preview sawtooth', exact: true })).toBeEnabled({
    timeout: 20_000,
  });
  expect(refused).toEqual([]);
});

test('the app may connect only to its own origin and the pinned songs path (#54 A16)', async ({
  page,
}) => {
  await page.goto('/');
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  const connect = (csp ?? '')
    .split(';')
    .map((d) => d.trim())
    .find((d) => d.startsWith('connect-src'));
  expect(connect).toBe(
    "connect-src 'self' https://raw.githubusercontent.com/eefano/strudel-songs-collection/04ec3d64a841b82b016a3c228a23a8c8ce81af24/",
  );
});

test('only Create’s player reports the track’s clock, as bounded numbers, while playing (#119)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (window.parent !== window) return;
    const w = window as Window & { __clocks?: { from: string; data: unknown }[] };
    w.__clocks = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: string };
      if (event.origin !== 'null' || data?.type !== 'clock') return;
      const from = [...document.querySelectorAll('iframe')].find(
        (f) => f.contentWindow === event.source,
      );
      w.__clocks!.push({ from: from?.title ?? 'unknown', data });
    });
  });
  await page.goto('/');
  const play = page.getByRole('button', { name: 'Play' });
  await expect(play).toBeEnabled({ timeout: 20_000 });
  await setEditor(page, 'setcpm(120/4)\nnote("c3 e3").s("triangle")');
  await play.click();
  const start = page.frameLocator('iframe[title="Pattern player"]').getByRole('button', {
    name: 'Click to start audio',
  });
  if (await start.isVisible().catch(() => false)) await start.click();

  const clocks = () =>
    page.evaluate(
      () =>
        (window as Window & { __clocks: { from: string; data: Record<string, unknown> }[] })
          .__clocks,
    );
  await expect.poll(async () => (await clocks()).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const all = await clocks();
  expect(new Set(all.map((c) => c.from))).toEqual(new Set(['Pattern player']));
  const { data } = all[0]!;
  expect(Object.keys(data).sort()).toEqual(['at', 'cps', 'cycle', 'id', 'type', 'v']);
  expect(data.cps).toBeCloseTo(0.5, 6);
  expect(typeof data.at).toBe('number');
  expect(data.cycle as number).toBeGreaterThanOrEqual(0);

  // Stopped: no more clocks.
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.waitForTimeout(300);
  const stoppedAt = (await clocks()).length;
  await page.waitForTimeout(2_500);
  expect((await clocks()).length).toBe(stoppedAt);
});
