import {
  HighlightStyle,
  defaultHighlightStyle,
  syntaxHighlighting,
  type TagStyle,
} from '@codemirror/language';
import { tags } from '@lezer/highlight';

/**
 * Streusel's syntax colours: CodeMirror's default style, with comments and variable-name definitions
 * (#197), keywords and numbers (#202), and strings and `true`/`false`/`null` (#204) taken from design
 * tokens so they stay readable in the dark theme. The light values of the tokens equal the defaults.
 * Every other token keeps its default spec.
 */
export const OVERRIDES = new Map<unknown, Omit<TagStyle, 'tag'>>([
  [tags.comment, { color: 'var(--code-comment)', fontStyle: 'italic' }],
  [tags.definition(tags.variableName), { color: 'var(--code-definition)' }],
  [tags.local(tags.variableName), { color: 'var(--code-local)' }],
  [tags.keyword, { color: 'var(--code-keyword)' }],
  // The default spec is `[literal, inserted]`; in JavaScript, literal covers numbers.
  [tags.literal, { color: 'var(--code-number)' }],
  // `[string, deleted]`: quoted strings, including mini-notation.
  [tags.string, { color: 'var(--code-string)' }],
  // `[regexp, escape, special(string)]`: template strings and regular expressions.
  [tags.regexp, { color: 'var(--code-string-special)' }],
  // `[atom, bool, url, contentSeparator, labelName]`: `true` and `false`.
  [tags.atom, { color: 'var(--code-atom)' }],
  // Object keys (`kick:`, `color:`, `clips:`).
  [tags.definition(tags.propertyName), { color: 'var(--code-property)' }],
]);

/**
 * Specs with no default entry. `null` has none in CodeMirror's default style, so it falls back to the
 * literal (number) colour; it gets the same colour as `true` and `false` instead.
 */
export const ADDITIONS: TagStyle[] = [{ tag: tags.null, color: 'var(--code-atom)' }];

/** The override for a default spec, matching a single tag or a tag inside a tag list. */
export function overrideFor(spec: TagStyle): Omit<TagStyle, 'tag'> | undefined {
  const specTags: unknown[] = Array.isArray(spec.tag) ? spec.tag : [spec.tag];
  for (const tag of specTags) {
    const override = OVERRIDES.get(tag);
    if (override) return override;
  }
  return undefined;
}

export const streuselHighlightStyle = HighlightStyle.define([
  ...defaultHighlightStyle.specs.map((spec) => {
    const override = overrideFor(spec);
    return override ? { ...spec, ...override } : spec;
  }),
  ...ADDITIONS,
]);

/** Installed after `basicSetup`: a non-fallback style, so CodeMirror's default fallback is unused. */
export const streuselHighlighting = () => syntaxHighlighting(streuselHighlightStyle);
