// The Streusel code standard (#68): the fixed names, colours and defaults that every piece of Strudel code
// Streusel writes shares. Pure data. Product rules: docs/product-docs/features/code-standard/README.md.

/** Instrument groups, in the order they appear in a track. `guitar` is the fallback when rhythm and lead can't be told apart. */
export const INSTRUMENTS = [
  'drums',
  'bass',
  'rhythmGuitar',
  'leadGuitar',
  'guitar',
  'keys',
  'other',
] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

/** Plain words for comments ("// Rhythm guitar"). */
export const INSTRUMENT_LABELS: Readonly<Record<Instrument, string>> = {
  drums: 'drums',
  bass: 'bass',
  rhythmGuitar: 'rhythm guitar',
  leadGuitar: 'lead guitar',
  guitar: 'guitar',
  keys: 'keys',
  other: 'other',
};

/** One fixed CSS named colour per instrument, the same in every Streusel track, for `.color()` in the piano roll. */
export const INSTRUMENT_COLORS: Readonly<Record<Instrument, string>> = {
  drums: 'orange',
  bass: 'dodgerblue',
  rhythmGuitar: 'limegreen',
  leadGuitar: 'crimson',
  guitar: 'mediumseagreen',
  keys: 'violet',
  other: 'silver',
};

/** The `@details` text of the metadata header, by where the code came from. Never anything about the source audio. */
export const HEADER_DETAILS = {
  import: 'Imported from audio with Streusel. Sections, instruments and chords are estimates.',
  create: 'Written with Streusel Create.',
} as const;
export type HeaderKind = keyof typeof HEADER_DETAILS;

/** The per-instrument volume slider in imports: `.gain(slider(0.8, 0, 1))`. */
export const VOLUME_SLIDER = { value: 0.8, min: 0, max: 1 } as const;

/** Step used when the editor's slider control rewrites a value. */
export const SLIDER_STEP = 0.01;

/** Strudel's own visuals (`@strudel/draw` and `@strudel/webaudio`). Each also has an inline `_name` form. */
export const STRUDEL_VISUALS = [
  'pianoroll',
  'punchcard',
  'scope',
  'spectrum',
  'spiral',
  'pitchwheel',
] as const;
export type StrudelVisual = (typeof STRUDEL_VISUALS)[number];
