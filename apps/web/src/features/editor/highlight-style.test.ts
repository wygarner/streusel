import { defaultHighlightStyle } from '@codemirror/language';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADDITIONS, OVERRIDES, overrideFor, streuselHighlightStyle } from './highlight-style';

// Vitest runs from apps/web.
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');

/** A token's value in the light (`:root`) or dark block of index.css. */
function token(name: string, theme: 'light' | 'dark'): string {
  const block = theme === 'light' ? css.slice(0, darkStart) : css.slice(darkStart);
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block);
  if (!match?.[1]) throw new Error(`no --${name} in ${theme}`);
  return match[1].toLowerCase();
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const CODE_TOKENS = [
  'code-comment',
  'code-definition',
  'code-local',
  'code-keyword',
  'code-number',
  'code-string',
  'code-string-special',
  'code-atom',
  'code-property',
  'code-heading',
];
// CodeMirror's default for template strings and regexps (#ee4400) is 4.4:1 on white. The light theme
// keeps its defaults (#204), so that token is checked for contrast in dark only.
const DARK_ONLY_CONTRAST = new Set(['code-string-special']);
// CodeMirror's default colours for the overridden tags (defaultHighlightStyle).
const DEFAULTS = {
  'code-comment': '#994400',
  'code-definition': '#0000ff',
  'code-local': '#3300aa',
  'code-keyword': '#770088',
  'code-number': '#116644',
  'code-string': '#aa1111',
  'code-string-special': '#ee4400',
  'code-atom': '#221199',
  'code-property': '#0000cc',
};

describe('streuselHighlightStyle', () => {
  it('keeps every default spec except the overridden ones, and adds only null', () => {
    const specs = streuselHighlightStyle.specs;
    expect(specs).toHaveLength(defaultHighlightStyle.specs.length + ADDITIONS.length);
    expect(specs.slice(defaultHighlightStyle.specs.length)).toEqual(ADDITIONS);
    let overridden = 0;
    defaultHighlightStyle.specs.forEach((spec, i) => {
      const override = overrideFor(spec);
      if (override) {
        overridden++;
        expect(specs[i]).toMatchObject(override);
      } else expect(specs[i]).toBe(spec);
    });
    // Every override matched exactly one default spec.
    expect(overridden).toBe(OVERRIDES.size);
    expect(OVERRIDES.size).toBe(9);
  });
});

describe('editor colour tokens', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`reach 4.5:1 against the editor background (${theme})`, () => {
      for (const name of CODE_TOKENS.filter((n) => theme === 'dark' || !DARK_ONLY_CONTRAST.has(n)))
        expect(contrast(token(name, theme), token('card', theme)), name).toBeGreaterThanOrEqual(
          4.5,
        );
    });
  }

  it('light keeps the defaults; dark is lighter than the defaults', () => {
    for (const [name, value] of Object.entries(DEFAULTS)) {
      expect(token(name, 'light')).toBe(value);
      expect(luminance(token(name, 'dark'))).toBeGreaterThan(luminance(value));
    }
  });

  it('headings differ from playback highlights, change marks and comments in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const heading = token('code-heading', theme);
      for (const other of [
        'primary',
        'ai-change',
        'code-comment',
        'code-keyword',
        'code-number',
        'code-string',
        'code-string-special',
        'code-atom',
        'code-property',
        'foreground',
      ])
        expect(heading, `${other} (${theme})`).not.toBe(token(other, theme));
    }
  });
});
