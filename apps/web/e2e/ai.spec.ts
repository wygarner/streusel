import { expect, test, type Page } from '@playwright/test';

// The Create chat (#46) from a real browser under the production CSP, through the local API (#57).
// `/api/ai/*` is faked by Playwright (no key, no provider, no cost): the test checks the browser calls
// only its own origin, the reply shows in the chat, and its file lands in the editor without playing,
// as one undo step. A direct browser call to the provider is blocked by the app's CSP.
const CODE = 'setcps(96/60/4)\n\n// E2E-COMPLETION\nstack(\n  s("bd ~ sd ~"),\n)\n';
const REPLY = `Here is a simple beat at 96 BPM.\n<file>\n${CODE}</file>`;

const ndjson = (events: object[]) => events.map((e) => `${JSON.stringify(e)}\n`).join('');

function watch(page: Page, appOrigin: string) {
  const offOrigin: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.origin !== appOrigin && u.hostname !== 'raw.githubusercontent.com')
      offOrigin.push(r.url());
  });
  const cspViolations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) cspViolations.push(m.text());
  });
  return { offOrigin, cspViolations };
}

test('chat streams a file into the editor through the local API, under the app CSP', async ({
  page,
  baseURL,
}) => {
  const appOrigin = new URL(baseURL!).origin;
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  const aiRequests: { method: string; path: string; body: string | null }[] = [];
  await page.route('**/api/ai/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    aiRequests.push({ method: req.method(), path, body: req.postData() });
    if (path === '/api/ai/status') return route.fulfill({ json: { configured: true } });
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/x-ndjson; charset=utf-8' },
      body: ndjson([
        { type: 'text_delta', text: REPLY.slice(0, 30) },
        { type: 'text_delta', text: REPLY.slice(30) },
        {
          type: 'message',
          content: [{ type: 'text', text: REPLY }],
          stopReason: 'end_turn',
          usage: { inputTokens: 1, outputTokens: 5 },
        },
      ]),
    });
  });
  const { offOrigin, cspViolations } = watch(page, appOrigin);

  await page.goto('/create');
  const before = await page.locator('.cm-content').innerText();
  await expect(page.getByLabel(/api key/i)).toHaveCount(0);
  await page.getByLabel('Message', { exact: true }).fill('a simple beat at 96 BPM');
  await page.keyboard.press('Enter');

  const log = page.getByRole('log', { name: 'Conversation' });
  await expect(log.getByText('Changed the file')).toBeVisible({ timeout: 15_000 });
  await expect(log).toContainText('Here is a simple beat at 96 BPM.');
  await expect(log).not.toContainText('<file>');
  await expect(page.locator('.cm-content')).toContainText('E2E-COMPLETION');
  await expect(page.getByRole('status').filter({ hasText: 'Playing' })).toHaveCount(0);

  // One undo step puts the file back.
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.cm-content')).not.toContainText('E2E-COMPLETION');
  expect(await page.locator('.cm-content').innerText()).toBe(before);

  const post = aiRequests.find((r) => r.method === 'POST');
  expect(post?.path).toBe('/api/ai/messages');
  const body = JSON.parse(post!.body!) as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(['messages', 'promptVersion']);
  expect(offOrigin).toEqual([]);
  expect(cspViolations).toEqual([]);
  // Nothing about the AI is kept in browser storage.
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(stored).not.toMatch(/anthropic|E2E-COMPLETION|96 BPM/i);
});

test('without a server key, Chat explains the setup and makes no AI request', async ({
  page,
  baseURL,
}) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  const posts: string[] = [];
  await page.route('**/api/ai/**', async (route) => {
    if (route.request().method() === 'POST') posts.push(route.request().url());
    if (new URL(route.request().url()).pathname === '/api/ai/status')
      return route.fulfill({ json: { configured: false } });
    return route.fulfill({ status: 503, json: { error: 'ai_not_configured' } });
  });
  const { offOrigin } = watch(page, new URL(baseURL!).origin);

  await page.goto('/create');
  await expect(page.getByRole('alert')).toContainText('ANTHROPIC_API_KEY');
  await expect(page.getByLabel('Message', { exact: true })).toHaveCount(0);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  expect(posts).toEqual([]);
  expect(offOrigin).toEqual([]);
});

test('the app CSP blocks a direct browser call to the AI provider', async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  await page.route('**/api/ai/status', (route) => route.fulfill({ json: { configured: true } }));
  const reached: string[] = [];
  await page.route('https://api.anthropic.com/**', (route) => {
    reached.push(route.request().url());
    return route.fulfill({ status: 200, body: '{}' });
  });
  const cspViolations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) cspViolations.push(m.text());
  });

  await page.goto('/create');
  const outcome = await page.evaluate(() =>
    fetch('https://api.anthropic.com/v1/messages', { method: 'POST' }).then(
      () => 'reached',
      () => 'blocked',
    ),
  );
  expect(outcome).toBe('blocked');
  expect(reached).toEqual([]);
  await expect.poll(() => cspViolations.length).toBeGreaterThan(0);
});
