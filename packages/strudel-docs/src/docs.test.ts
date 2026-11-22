import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import docsJson from './content/docs.json' with { type: 'json' };
import functionsJson from './content/functions.json' with { type: 'json' };
import indexJson from './content/index.json' with { type: 'json' };
import { DOC_SEARCH_LIMIT, DOCS_SOURCE, readDoc, searchDocs } from './docs.js';
import { buildSearchIndex, type SearchDoc } from './search.js';
import {
  SONGS_SHA,
  STRUDEL_COMMIT,
  STRUDEL_LICENSE,
  STRUDEL_REPO,
  STRUDEL_SITE,
  STRUDEL_VERSION,
} from './source.js';

describe('snapshot provenance', () => {
  it('records the pinned commit, version and license in both content files', () => {
    for (const source of [DOCS_SOURCE, functionsJson.source]) {
      expect(source).toEqual({
        repo: STRUDEL_REPO,
        commit: STRUDEL_COMMIT,
        version: STRUDEL_VERSION,
        license: STRUDEL_LICENSE,
      });
    }
  });

  it('records both pinned sources, the license and snapshot date in SOURCE.md', () => {
    const source = readFileSync(join(import.meta.dirname, 'content', 'SOURCE.md'), 'utf8');
    expect(source).toContain(STRUDEL_COMMIT);
    expect(source).toContain(SONGS_SHA);
    expect(source).toContain(STRUDEL_LICENSE);
    expect(source).toMatch(/Generated: \d{4}-\d{2}-\d{2}/);
  });

  it('keeps the precomputed search index in sync with the snapshot', () => {
    const documents: SearchDoc[] = [];
    for (const page of docsJson.pages) {
      for (const section of page.sections) {
        documents.push({
          id: section.anchor ? `${page.id}#${section.anchor}` : `${page.id}#top`,
          fields: [
            { text: page.title, weight: 2 },
            { text: section.heading, weight: 3 },
            { text: section.text, weight: 1 },
          ],
        });
      }
    }
    for (const fn of functionsJson.functions) {
      documents.push({
        id: `fn:${fn.name}`,
        names: [fn.name, ...fn.synonyms],
        fields: [
          { text: [fn.name, ...fn.synonyms].join(' '), weight: 4 },
          { text: fn.description, weight: 1 },
          {
            text: fn.params.map((param) => `${param.name} ${param.description}`).join(' '),
            weight: 1,
          },
        ],
      });
    }
    expect(indexJson).toEqual({ source: DOCS_SOURCE, ...buildSearchIndex(documents) });
  });

  it('covers the workshop and guides, and leaves out pages for features the player lacks', () => {
    const ids = docsJson.pages.map((p) => p.id);
    expect(ids).toEqual(
      expect.arrayContaining(['workshop/first-sounds', 'learn/mini-notation', 'learn/tonal']),
    );
    for (const { id } of docsJson.excluded) expect(ids).not.toContain(id);
    expect(ids.some((id) => /^(de|technical-manual)\//.test(id))).toBe(false);
  });

  it('documents only functions from the packages the player runs', () => {
    expect(new Set(functionsJson.functions.map((f) => f.package))).toEqual(
      new Set(['@strudel/core', '@strudel/tonal', '@strudel/draw', '@strudel/webaudio']),
    );
    expect(functionsJson.functions.length).toBeGreaterThan(300);
  });

  it('includes Strudel visuals now that the player draws them (#68)', () => {
    const names = new Set(functionsJson.functions.map((f) => f.name));
    for (const name of ['pianoroll', 'scope', 'spectrum', 'spiral', 'pitchwheel', 'color'])
      expect(names.has(name), name).toBe(true);
    const excluded = docsJson.excluded.map((e) => e.id);
    expect(excluded).not.toContain('learn/visual-feedback');
    expect(excluded).not.toContain('learn/colors');
    expect(searchDocs('pianoroll')[0]?.id).toBe('fn:pianoroll');
  });
});

describe('searchDocs', () => {
  it.each(['jux', 'scale', 'bank', 'lpf', 'voicing', 'swing'])('ranks fn:%s first', (name) => {
    expect(searchDocs(name)[0]!.id).toBe(`fn:${name}`);
  });

  it("doesn't let a one-word function name take over a phrase", () => {
    expect(searchDocs('lowpass filter')[0]!.id).not.toBe('fn:filter');
    expect(searchDocs('high pass filter', { limit: 5 }).map((h) => h.id)).toContain('fn:hpf');
  });

  it('finds the workshop examples section (product: "First sounds § Examples")', () => {
    const hits = searchDocs('first sounds examples', { kind: 'workshop' }).map((h) => h.id);
    expect(hits).toContain('workshop/first-sounds#examples');
  });

  it('filters by kind and caps the limit', () => {
    expect(
      searchDocs('filter', { kind: 'function', limit: 5 }).every((h) => h.kind === 'function'),
    ).toBe(true);
    expect(searchDocs('pattern', { limit: 500 }).length).toBeLessThanOrEqual(DOC_SEARCH_LIMIT);
  });

  it('returns short snippets and strudel.cc (or pinned source) links', () => {
    for (const hit of searchDocs('note', { limit: 20 })) {
      expect(hit.snippet.length).toBeLessThanOrEqual(200);
      expect(
        hit.url.startsWith(`${STRUDEL_SITE}/`) ||
          hit.url.startsWith(`${STRUDEL_REPO}/src/commit/${STRUDEL_COMMIT}/`),
      ).toBe(true);
    }
  });
});

describe('readDoc', () => {
  it('reads a function, by name or synonym, with its examples', () => {
    const lpf = readDoc('fn:lpf')!;
    expect(lpf.kind).toBe('function');
    expect(lpf.text).toContain('```js');
    expect(readDoc('fn:cutoff')!.id).toBe('fn:lpf');
    expect(lpf.url).toBe(`${STRUDEL_SITE}/learn/effects/`);
  });

  it('reads a section, a page’s opening section and a whole page', () => {
    const section = readDoc('workshop/first-sounds#examples')!;
    expect(section.url).toBe(`${STRUDEL_SITE}/workshop/first-sounds/#examples`);
    expect(section.text).toContain('```js');
    const page = readDoc('workshop/first-sounds')!;
    expect(page.text.length).toBeGreaterThan(section.text.length);
    expect(page.text).toContain('## Examples');
  });

  it('returns null for unknown ids', () => {
    expect(readDoc('fn:notAFunction')).toBeNull();
    expect(readDoc('learn/nope')).toBeNull();
    expect(readDoc('')).toBeNull();
  });

  it('has no leftover MDX in the converted docs', () => {
    for (const page of docsJson.pages) {
      const text = page.sections.map((s) => s.text).join('\n');
      // Strip code blocks: Strudel examples may legitimately contain angle brackets.
      const prose = text.replace(/```[\s\S]*?```/g, '');
      expect(prose, page.id).not.toMatch(
        /<(MiniRepl|JsDoc|Box|QA)\b|^import |client:(visible|idle)/m,
      );
    }
  });
});
