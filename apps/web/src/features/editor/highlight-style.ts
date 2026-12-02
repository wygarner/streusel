import {
  HighlightStyle,
  defaultHighlightStyle,
  syntaxHighlighting,
  type TagStyle,
} from '@codemirror/language';
import { tags } from '@lezer/highlight';

/**
 * Streusel's syntax colours (#197): CodeMirror's default style, with comments and variable-name
 * definitions taken from design tokens so they stay readable in the dark theme. The light values of
 * the tokens equal the defaults. Every other token keeps its default spec unchanged.
 */
export const OVERRIDES = new Map<unknown, Omit<TagStyle, 'tag'>>([
  [tags.comment, { color: 'var(--code-comment)', fontStyle: 'italic' }],
  [tags.definition(tags.variableName), { color: 'var(--code-definition)' }],
  [tags.local(tags.variableName), { color: 'var(--code-local)' }],
]);

export const streuselHighlightStyle = HighlightStyle.define(
  defaultHighlightStyle.specs.map((spec) => {
    const override = OVERRIDES.get(spec.tag);
    return override ? { ...spec, ...override } : spec;
  }),
);

/** Installed after `basicSetup`: a non-fallback style, so CodeMirror's default fallback is unused. */
export const streuselHighlighting = () => syntaxHighlighting(streuselHighlightStyle);
