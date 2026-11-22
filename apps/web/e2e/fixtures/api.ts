import type { Page, Route } from '@playwright/test';

// An in-test Streusel API for the e2e specs: jobs that succeed at once, and the saved-tracks contract
// (library, imports, patterns). State lives in the test, so it survives page reloads like the real
// API's files do.

const JOB_ID = '7f1d6a2e-3b4c-4d5e-8f90-a1b2c3d4e5f6';
const RESULT = {
  durationSec: 2,
  tempoBpm: 120,
  notes: [
    { kind: 'pitched', stem: 'bass', startSec: 0, endSec: 0.5, midi: 36, velocity: 0.7 },
    { kind: 'pitched', stem: 'bass', startSec: 0.5, endSec: 1, midi: 43, velocity: 0.7 },
  ],
};

/** The API's pattern preview: the first two non-blank lines, at most 160 characters. */
const preview = (code: string) =>
  code
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim())
    .slice(0, 2)
    .join('\n')
    .slice(0, 160);

interface Stored {
  name: string;
  code: string;
  savedAt: string;
}

export async function mockApi(
  page: Page,
  { conversionState = 'ready' }: { conversionState?: 'ready' | 'disabled' | 'not_set_up' } = {},
) {
  const sections: Record<string, Stored[]> = { library: [], imports: [], patterns: [] };
  let clock = Date.parse('2026-11-18T12:00:00Z');
  const now = () => new Date((clock += 60_000)).toISOString();
  const summary = (section: string, t: Stored) => ({ section, name: t.name, savedAt: t.savedAt });
  const find = (section: string, name: string) =>
    sections[section]!.find((t) => t.name.toLowerCase() === name.toLowerCase());

  await page.route('**/api/**', async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const reply = (status: number, body?: unknown) =>
      route.fulfill({ status, json: body ?? undefined });
    // Create's Chat checks this when Create shows (#57). Chat turns are faked in ai.spec.ts.
    if (url.pathname === '/api/ai/status') return reply(200, { configured: true });
    if (url.pathname === '/api/jobs/status') return reply(200, { state: conversionState });
    if (url.pathname === '/api/jobs' && method === 'POST') return reply(201, { jobId: JOB_ID });
    if (url.pathname === `/api/jobs/${JOB_ID}`) {
      return reply(200, {
        jobId: JOB_ID,
        status: 'succeeded',
        stage: null,
        error: null,
        result: RESULT,
      });
    }
    const m = /^\/api\/tracks\/(library|imports|patterns)(?:\/([^/]+))?$/.exec(url.pathname);
    if (!m) return reply(404, { error: 'not_found' });
    const section = m[1]!;
    const name = m[2] === undefined ? undefined : decodeURIComponent(m[2]);
    const body = (req.postDataJSON() ?? {}) as Record<string, string>;
    if (name === undefined) {
      if (method === 'GET') {
        const tracks = [...sections[section]!]
          .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
          .map((t) =>
            section === 'patterns'
              ? { ...summary(section, t), preview: preview(t.code) }
              : summary(section, t),
          );
        return reply(200, { tracks });
      }
      if (find(section, body.name!)) return reply(409, { error: 'name_taken' });
      const track = { name: body.name!, code: body.code!, savedAt: now() };
      sections[section]!.push(track);
      return reply(201, summary(section, track));
    }
    const track = find(section, name);
    if (!track) return reply(404, { error: 'not_found' });
    if (method === 'GET') return reply(200, { ...summary(section, track), code: track.code });
    if (method === 'PUT') {
      if (section !== 'library') return reply(405, { error: 'read_only' });
      Object.assign(track, { code: body.code, savedAt: now() });
      return reply(200, summary(section, track));
    }
    if (method === 'PATCH') {
      if (find(section, body.name!) && find(section, body.name!) !== track)
        return reply(409, { error: 'name_taken' });
      track.name = body.name!;
      return reply(200, summary(section, track));
    }
    if (method === 'DELETE') {
      sections[section] = sections[section]!.filter((t) => t !== track);
      return route.fulfill({ status: 204 });
    }
    return reply(400, { error: 'bad_request' });
  });
  return sections;
}
