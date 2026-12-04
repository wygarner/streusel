import { ToolError } from '@streusel/prompts';
import { describe, expect, it } from 'vitest';
import type { CatalogGroup } from '../../../protocol/player';
import { createExecutors, loadDocs } from './executors';

const groups: CatalogGroup[] = [
  { id: 'synths', status: 'ok', entries: [{ name: 'sawtooth' }, { name: 'triangle' }] },
  { id: 'drum-machines', status: 'ok', entries: [{ name: 'RolandTR808', drums: ['bd', 'sd'] }] },
];
const run = createExecutors({ catalog: async () => groups });

describe('agent executors', () => {
  it('search_sounds searches the catalogue it is given', async () => {
    const out = await run.search_sounds({ query: '808' }, {});
    expect(out).toContain('RolandTR808');
    expect(out).not.toContain('sawtooth');
  });

  it('a catalogue that never arrives is "unavailable"', async () => {
    const slow = createExecutors({
      catalog: () => Promise.reject(new ToolError('unavailable')),
    });
    await expect(slow.search_sounds({ query: 'saw' }, {})).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });

  it('docs load lazily once and find Strudel visuals', async () => {
    const [a, b] = await Promise.all([loadDocs(), loadDocs()]);
    expect(a).toBe(b);
    const hits = await run.search_docs({ query: 'pianoroll' }, {});
    expect(hits).toContain('fn:pianoroll');
    expect(await run.read_doc({ id: 'fn:pianoroll' }, {})).toContain('strudel.cc');
    await expect(run.read_doc({ id: 'fn:nope-not-a-function' }, {})).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('songs: search the index, and only read an indexed path', async () => {
    expect(await run.search_songs({ query: 'chord voicing' }, {})).toMatch(/\.js/);
    await expect(run.read_song({ path: '../../etc/passwd' }, {})).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('an aborted lookup rejects promptly', async () => {
    const controller = new AbortController();
    const hang = createExecutors({ catalog: () => new Promise(() => {}) });
    const pending = hang.search_sounds({ query: 'x' }, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
