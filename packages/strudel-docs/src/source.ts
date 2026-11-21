// The pinned sources behind this package's content. Changing a pin means re-running the matching
// script in scripts/ and committing its output in the same PR (README § Refreshing).

/**
 * uzu/strudel at the commit tagged `@strudel/core@1.2.6` (also mini, tonal and transpiler 1.2.6),
 * the version of the pattern functions the player runs. AGPL-3.0-or-later.
 */
export const STRUDEL_COMMIT = 'd198910a86fcaecd658ef528bfa6d7884e93490b';
export const STRUDEL_VERSION = '1.2.6';
export const STRUDEL_REPO = 'https://codeberg.org/uzu/strudel';
/** The archived GitHub mirror holds the same commit; the snapshot script verifies the hash. */
export const STRUDEL_MIRROR = 'https://github.com/tidalcycles/strudel';
export const STRUDEL_LICENSE = 'AGPL-3.0-or-later';
export const STRUDEL_SITE = 'https://strudel.cc';

/**
 * eefano/strudel-songs-collection, pinned. No license is declared: songs are fetched from the
 * author's repository at this commit and never copied into Streusel (product doc § Content sources).
 */
export const SONGS_SHA = '04ec3d64a841b82b016a3c228a23a8c8ce81af24';
export const SONGS_REPO = 'https://github.com/eefano/strudel-songs-collection';
export const SONGS_AUTHOR = 'eefano';
export const SONGS_LICENSE = 'none declared';
/** Every song URL starts with this; the web app's CSP allows exactly this prefix (task brief A16). */
export const SONGS_BASE = `https://raw.githubusercontent.com/eefano/strudel-songs-collection/${SONGS_SHA}/`;
