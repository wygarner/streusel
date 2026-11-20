import { expect, test } from '@playwright/test';

// The Create chat (#46) from a real browser under the production CSP. The provider is faked by
// Playwright (no real key, no cost): the test checks the request leaves the browser for
// api.anthropic.com only, the reply shows in the chat, and its file lands in the editor without
// playing, as one undo step.
const CODE = 'setcps(96/60/4)\n\n// E2E-COMPLETION\nstack(\n  s("bd ~ sd ~"),\n)\n';
const REPLY = `Here is a simple beat at 96 BPM.\n<file>\n${CODE}</file>`;

function sse(text: string) {
  const ev = (type: string, data: object) =>
    `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  return [
    ev('message_start', {
      message: {
        id: 'msg_e2e',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    }),
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } }),
    ev('content_block_stop', { index: 0 }),
    ev('message_delta', {
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 5 },
    }),
    ev('message_stop', {}),
  ].join('');
}

test('chat streams a file into the editor from the browser, under the app CSP', async ({
  page,
  baseURL,
}) => {
  const appOrigin = new URL(baseURL!).origin;
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  const providerCalls: string[] = [];
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
  };
  await page.route('https://api.anthropic.com/**', async (route) => {
    providerCalls.push(`${route.request().method()} ${route.request().url()}`);
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors });
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/event-stream' },
      body: sse(REPLY),
    });
  });
  const otherRequests: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (
      u.origin !== appOrigin &&
      u.hostname !== 'api.anthropic.com' &&
      u.hostname !== 'raw.githubusercontent.com'
    )
      otherRequests.push(r.url());
  });
  const cspViolations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) cspViolations.push(m.text());
  });

  await page.goto('/create');
  const before = await page.locator('.cm-content').innerText();
  await page.getByLabel('Anthropic API key').fill('sk-ant-e2e-fake-key');
  await page.getByRole('button', { name: 'Save key' }).click();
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
  expect(
    providerCalls.some((c) => c.startsWith('POST https://api.anthropic.com/v1/messages')),
  ).toBe(true);
  expect(otherRequests).toEqual([]);
  expect(cspViolations).toEqual([]);
});
