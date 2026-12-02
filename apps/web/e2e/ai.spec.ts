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

// Scrolling (#169). A real browser, because jsdom has no layout.
const LINES = Array.from({ length: 12 }, (_, i) => `Line ${i} of a long reply.`).join('\n');

/** Fakes the AI in the page, so a test decides when each part of a reply arrives. */
async function openChat(page: Page) {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  await page.route('**/api/ai/status', (route) => route.fulfill({ json: { configured: true } }));
  await page.addInitScript(() => {
    const real = window.fetch;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes('/api/ai/messages')) return real(input, init);
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          const w = window as unknown as Record<string, unknown>;
          w.aiPush = (e: object) => c.enqueue(new TextEncoder().encode(`${JSON.stringify(e)}\n`));
          w.aiClose = () => c.close();
        },
      });
      const headers = { 'content-type': 'application/x-ndjson; charset=utf-8' };
      return Promise.resolve(new Response(body, { status: 200, headers }));
    };
  });
  await page.goto('/create');
}

const type = async (page: Page, text: string) => {
  await page.getByLabel('Message', { exact: true }).fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Stop reply' })).toBeVisible();
};

const delta = (page: Page, text: string) =>
  page.evaluate(
    (t) =>
      (window as unknown as { aiPush: (e: object) => void }).aiPush({
        type: 'text_delta',
        text: t,
      }),
    text,
  );

const finish = async (page: Page, text: string) => {
  await page.evaluate((t) => {
    const w = window as unknown as { aiPush: (e: object) => void; aiClose: () => void };
    w.aiPush({
      type: 'message',
      content: [{ type: 'text', text: t }],
      stopReason: 'end_turn',
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    w.aiClose();
  }, text);
};

const thread = (page: Page) => page.getByRole('group', { name: 'Chat thread' });
const fromBottom = (page: Page) =>
  thread(page).evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight));
const expectAtBottom = (page: Page) => expect.poll(() => fromBottom(page)).toBeLessThanOrEqual(1);
const scrollToTop = async (page: Page) => {
  await thread(page).evaluate((el) => (el.scrollTop = 0));
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
};

/** Five long exchanges. */
async function converse(page: Page) {
  for (let i = 0; i < 5; i++) {
    await type(page, `Question ${i}`);
    await delta(page, LINES);
    await finish(page, LINES);
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
  }
}

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 390, height: 700 },
]) {
  test(`at ${viewport.width} px a long chat scrolls only its thread, ending at the bottom`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openChat(page);
    if (viewport.width < 700) await page.getByRole('button', { name: 'Side panel' }).click();
    await converse(page);
    await expectAtBottom(page);

    const layout = await page.evaluate(() => {
      const form = document.querySelector('#chat-message')!.closest('form')!;
      const panel = form.closest('[role="tabpanel"]')!;
      const scroller = document.querySelector('[aria-label="Chat thread"]')!;
      return {
        page: document.scrollingElement!.scrollHeight - window.innerHeight,
        panel: panel.scrollHeight - panel.clientHeight,
        thread: scroller.scrollHeight - scroller.clientHeight,
        gap: form.getBoundingClientRect().top - scroller.getBoundingClientRect().bottom,
        below: window.innerHeight - form.getBoundingClientRect().bottom,
      };
    });
    expect(layout.page).toBe(0);
    expect(layout.panel).toBe(0);
    expect(layout.thread).toBeGreaterThan(500);
    expect(layout.gap).toBeGreaterThanOrEqual(0);
    expect(layout.below).toBeGreaterThanOrEqual(0);
  });
}

test('sending and a finished reply go to the bottom; scrolling up mid-reply is respected', async ({
  page,
}) => {
  await openChat(page);
  await converse(page);

  await scrollToTop(page);
  await type(page, 'One more');
  await expectAtBottom(page);

  // Follows the reply as it streams.
  await delta(page, LINES);
  await expect(thread(page).getByText('Line 11').last()).toBeInViewport();
  await expectAtBottom(page);

  // Not while the operator is reading something earlier.
  await scrollToTop(page);
  await delta(page, '\nSTILL STREAMING');
  await expect(thread(page)).toContainText('STILL STREAMING');
  expect(await thread(page).evaluate((el) => el.scrollTop)).toBe(0);

  await finish(page, `${LINES}\nSTILL STREAMING`);
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
  await expectAtBottom(page);
});

test('a reply that finishes while another tab is showing is at the bottom on return', async ({
  page,
}) => {
  await openChat(page);
  await converse(page);
  await scrollToTop(page);
  await type(page, 'One more');
  await page.getByRole('tab', { name: 'Patterns' }).click();
  await delta(page, LINES);
  await finish(page, LINES);
  await expect(
    page.getByRole('button', { name: 'Send', exact: true, includeHidden: true }),
  ).toHaveCount(1);
  await page.getByRole('tab', { name: 'Chat' }).click();
  await expectAtBottom(page);
});

test('an AI edit off-screen is marked, signposted and reachable from its chip (#180)', async ({
  page,
}) => {
  const parts = Array.from(
    { length: 60 },
    (_, i) => `  s("bd").gain(0.${(i % 9) + 1}), // part ${i}`,
  );
  const LONG = `setcps(1)\n\nstack(\n${parts.join('\n')}\n  s("hh*8"),\n)\n`;
  const replies = [
    `A long file.\n<file>\n${LONG}</file>`,
    'Busier hats: `s("hh*16")` plays 16 per cycle.\n<edit label="hats">\n<old>\n  s("hh*8"),\n</old>\n<new>\n  s("hh*16"),\n</new>\n</edit>',
  ];
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  await page.route('**/api/ai/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/ai/status') return route.fulfill({ json: { configured: true } });
    const text = replies.shift()!;
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/x-ndjson; charset=utf-8' },
      body: ndjson([
        { type: 'text_delta', text },
        {
          type: 'message',
          content: [{ type: 'text', text }],
          stopReason: 'end_turn',
          usage: { inputTokens: 1, outputTokens: 5 },
        },
      ]),
    });
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/create');
  const message = page.getByLabel('Message', { exact: true });
  const log = page.getByRole('log', { name: 'Conversation' });
  await message.fill('a long file');
  await page.keyboard.press('Enter');
  await expect(log.getByText('Changed the file')).toHaveCount(1, { timeout: 15_000 });
  // A whole new file gets no marks.
  await expect(page.locator('.cm-ai-bar')).toHaveCount(0);

  await page.locator('.cm-scroller').evaluate((el) => (el.scrollTop = 0));
  await message.fill('busier hats');
  await page.keyboard.press('Enter');
  await expect(log.getByText('Changed the file')).toHaveCount(2, { timeout: 15_000 });

  const bar = page.locator('.cm-ai-bar');
  await expect(bar).toContainText('1 change · 1 below');
  expect(await page.locator('.cm-scroller').evaluate((el) => el.scrollTop)).toBe(0);
  await expect(log.locator('code')).toHaveText('s("hh*16")');

  await log.getByRole('button', { name: /^Show change: L64 · hats/ }).click();
  await expect(page.locator('.cm-ai-changed-line')).toBeInViewport();
  await expect(bar).toHaveText(/^1 change↑↓✕$/);

  await page.getByRole('button', { name: 'Dismiss change marks' }).click();
  await expect(page.locator('.cm-ai-changed-line')).toHaveCount(0);
  await expect(log.getByRole('button', { name: /no longer in the file/ })).toBeDisabled();
});
