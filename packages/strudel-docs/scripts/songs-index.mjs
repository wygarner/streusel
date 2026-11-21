// Dev-only: indexes eefano/strudel-songs-collection at SONGS_SHA into src/content/songs-index.json
// (task brief A15). The collection declares no license, so this writes METADATA ONLY: path, title
// and credit lines (attribution), the Strudel function names a file calls (facts, for search by
// technique) and its size. Never song code. Run after snapshot.mjs (it reads functions.json).
//
//   node scripts/songs-index.mjs              fetch SONGS_SHA from GitHub
//   node scripts/songs-index.mjs --src <dir>  use an existing checkout at SONGS_SHA
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checkout, CONTENT_DIR, sourceConstant, writeJson } from './lib.mjs';

const SHA = sourceConstant('SONGS_SHA');
const MAX_FIELD = 200;

const clip = (s) => s.replace(/\s+/g, ' ').trim().slice(0, MAX_FIELD);

/** Title and credits from the leading comment block, e.g. `// "Blackbird"` and `// song @by …`. */
export function header(text, fallback) {
  const comments = [];
  for (const line of text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .slice(0, 8)) {
    const m = /^\s*\/\/\s?(.*)$/.exec(line);
    if (m) comments.push(m[1]);
    else if (line.trim()) break;
  }
  const quoted = comments.length ? /^"([^"]+)"/.exec(comments[0].trim()) : null;
  const title = clip(quoted ? quoted[1] : (comments[0]?.replace(/@by.*$/, '') ?? '') || fallback);
  const credits = comments
    .filter((c) => c.includes('@by'))
    .map((c) => clip(c.replace(/@by/g, 'by')));
  return { title: title || fallback, credits: credits.slice(0, 4) };
}

function main() {
  const src = checkout([sourceConstant('SONGS_REPO')], SHA);
  const { functions } = JSON.parse(readFileSync(join(CONTENT_DIR, 'functions.json'), 'utf8'));
  const names = new Set(functions.flatMap((f) => [f.name, ...f.synonyms]));
  const entries = [];
  for (const [dir, kind] of [
    ['', 'song'],
    ['functions', 'technique'],
  ]) {
    for (const file of readdirSync(join(src, dir))
      .filter((f) => f.endsWith('.js'))
      .sort()) {
      const path = dir ? `${dir}/${file}` : file;
      const text = readFileSync(join(src, path), 'utf8');
      const used = new Set();
      for (const m of text.matchAll(/(?<![\w$])([A-Za-z_$][\w$]*)\s*\(/g))
        if (names.has(m[1])) used.add(m[1]);
      entries.push({
        path,
        kind,
        ...header(text, file.replace(/\.js$/, '')),
        functions: [...used].sort().slice(0, 80),
        bytes: statSync(join(src, path)).size,
      });
    }
  }
  writeJson(join(CONTENT_DIR, 'songs-index.json'), entries);
  console.log(
    `${entries.length} entries (${entries.filter((e) => e.kind === 'song').length} songs)`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
