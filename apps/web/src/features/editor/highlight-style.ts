import {
  HighlightStyle,
  defaultHighlightStyle,
  syntaxHighlighting,
  type TagStyle,
} from '@codemirror/language';
import { tags } from '@lezer/highlight';

/**
 * Streusel's syntax colours: CodeMirror's default style, with comments and variable-name definitions
 * (#197) and keywords and numbers (#202) taken from design tokens so they stay readable in the dark
 * theme. The light values of the tokens equal the defaults. Every other token keeps its default spec.
 */
export const OVERRIDES = new Map<unknown, Omit<TagStyle, 'tag'>>([
  [tags.comment, { color: 'var(--code-comment)', fontStyle: 'italic' }],
  [tags.definition(tags.variableName), { color: 'var(--code-definition)' }],
  [tags.local(tags.variableName), { color: 'var(--code-local)' }],
  [tags.keyword, { color: 'var(--code-keyword)' }],
  // The default spec is `[literal, inserted]`; in JavaScript, literal covers numbers.
  [tags.literal, { color: 'var(--code-number)' }],
]);

/** The override for a default spec, matching a single tag or a tag inside a tag list. */
export function overrideFor(spec: TagStyle): Omit<TagStyle, 'tag'> | undefined {
  const specTags: unknown[] = Array.isArray(spec.tag) ? spec.tag : [spec.tag];
  for (const tag of specTags) {
    const override = OVERRIDES.get(tag);
    if (override) return override;
  }
  return undefined;
}

export const streuselHighlightStyle = HighlightStyle.define(
  defaultHighlightStyle.specs.map((spec) => {
    const override = overrideFor(spec);
    return override ? { ...spec, ...override } : spec;
  }),
);

/** Installed after `basicSetup`: a non-fallback style, so CodeMirror's default fallback is unused. */
export const streuselHighlighting = () => syntaxHighlighting(streuselHighlightStyle);
