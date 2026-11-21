// Package-level guarantees for the bundled content (task brief A14, A15).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const CONTENT = join(import.meta.dirname, 'content');
const SRC = import.meta.dirname;

describe('bundled content', () => {
  it('is exactly the generated snapshot and provenance files', () => {
    expect(readdirSync(CONTENT).sort()).toEqual([
      'SOURCE.md',
      'docs.json',
      'functions.json',
      'index.json',
      'songs-index.json',
    ]);
  });

  it('stays within the 600 KB gzip budget for the lazy chunk (A14)', () => {
    const gzipped = readdirSync(CONTENT).reduce(
      (n, f) => n + gzipSync(readFileSync(join(CONTENT, f))).length,
      0,
    );
    expect(gzipped).toBeLessThan(600 * 1024);
  });
});

describe('browser safety', () => {
  it('runtime source imports no Node APIs and fetches only through songs.ts', () => {
    for (const file of readdirSync(SRC).filter(
      (f) => f.endsWith('.ts') && !f.endsWith('.test.ts'),
    )) {
      const text = readFileSync(join(SRC, file), 'utf8');
      expect(text, file).not.toMatch(/from ['"]node:|require\(/);
      if (file !== 'songs.ts') expect(text, file).not.toMatch(/\bfetch\(/);
    }
  });
});
