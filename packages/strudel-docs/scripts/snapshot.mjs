// Dev-only: snapshots Strudel's documentation and API reference into src/content/ (task brief A12).
//
//   node scripts/snapshot.mjs                 fetch STRUDEL_COMMIT (Codeberg, then the GitHub mirror)
//   node scripts/snapshot.mjs --src <dir>     use an existing checkout at STRUDEL_COMMIT
//
// It reads files only: nothing from the Strudel checkout is executed. MDX becomes plain Markdown
// (MiniRepl tunes become code blocks, JsDoc embeds become the function's reference, other components
// are dropped and counted). The API reference is extracted from the JSDoc comments of the packages
// the player runs (@strudel/core and @strudel/tonal), not from Strudel's own jsdoc build.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkout, CONTENT_DIR, sourceConstant, writeJson } from './lib.mjs';

const COMMIT = sourceConstant('STRUDEL_COMMIT');
const SITE = sourceConstant('STRUDEL_SITE');

/** English pages from the strudel.cc sidebar, minus features Streusel's player doesn't have. */
const EXCLUDED_PAGES = {
  'learn/input-output': 'MIDI and OSC output: not available in the player',
  'learn/input-devices': 'gamepad and keyboard input: not available in the player',
  'learn/devicemotion': 'device motion input: not available in the player',
  'learn/csound': 'Csound: not loaded by the player',
  'learn/hydra': 'Hydra visuals: not loaded by the player',
  'learn/visual-feedback': 'pianoroll and other visuals: the player has no visual output',
  'learn/colors': 'colours for visual feedback: the player has no visual output',
  'learn/mondo-notation': '@strudel/mondo: not loaded by the player',
  'learn/xen': '@strudel/xen: not loaded by the player',
  'learn/pwa': 'installing strudel.cc offline: about strudel.cc, not Streusel',
};
const SECTIONS = ['workshop', 'learn', 'functions', 'recipes', 'understand'];
/** Packages whose functions the player's scope includes (player-sandbox.md § function scope). */
const FUNCTION_PACKAGES = ['core', 'tonal'];

// Keep in sync with src/search.ts. A drift test rebuilds the committed index with the runtime
// implementation, so changing tokenization in one place cannot silently stale index.json.
function tokenize(text) {
  const out = [];
  const plain = text.replace(/\*+/g, '');
  for (const m of plain.matchAll(/[A-Za-z]+(?:-[A-Za-z]+)+/g))
    out.push(m[0].replace(/-/g, '').toLowerCase());
  for (const word of plain.match(/[A-Za-z0-9_$]+/g) ?? []) {
    out.push(word.toLowerCase());
    const parts = word.split(/(?<=[a-z0-9])(?=[A-Z])|_/).filter(Boolean);
    if (parts.length > 1) for (const part of parts) out.push(part.toLowerCase());
  }
  return out;
}

function buildSearchIndex(docs) {
  const documentFrequencies = new Map();
  const documents = docs.map((doc) => {
    const terms = new Map();
    let length = 0;
    for (const field of doc.fields) {
      for (const token of tokenize(field.text)) {
        terms.set(token, (terms.get(token) ?? 0) + field.weight);
        length += field.weight;
      }
    }
    for (const token of terms.keys())
      documentFrequencies.set(token, (documentFrequencies.get(token) ?? 0) + 1);
    return {
      id: doc.id,
      ...(doc.names ? { names: doc.names } : {}),
      length,
      terms: [...terms].sort(([a], [b]) => a.localeCompare(b)),
    };
  });
  return {
    version: 1,
    documents,
    documentFrequencies: [...documentFrequencies].sort(([a], [b]) => a.localeCompare(b)),
    averageLength:
      documents.reduce((total, document) => total + document.length, 0) /
      Math.max(documents.length, 1),
  };
}

// ---------------------------------------------------------------------------------------------
// API reference from JSDoc comments.

function parseJsDoc(block) {
  const lines = block
    .replace(/^\/\*\*|\*\/$/g, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\* ?/, ''));
  const out = { description: [], params: [], examples: [], synonyms: [], tags: new Set() };
  let current = null; // 'description' | 'example' | 'param'
  for (const line of lines) {
    const tag = /^@(\w+)\s*(.*)$/.exec(line);
    if (tag) {
      const [, name, rest] = tag;
      out.tags.add(name);
      if (name === 'name') out.name = rest.trim();
      else if (name === 'synonyms')
        out.synonyms = rest
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      else if (name === 'example') {
        out.examples.push(rest ? [rest] : []);
        current = 'example';
        continue;
      } else if (name === 'param') {
        const m = /^(?:\{([^}]*)\}\s*)?(\[?[\w.]+\]?)\s*(.*)$/.exec(rest.trim());
        if (m) out.params.push({ name: m[2], type: m[1] ?? '', description: m[3] });
        current = 'param';
        continue;
      }
      current = null;
      continue;
    }
    if (current === 'example') out.examples.at(-1).push(line);
    else if (current === 'param' && line.trim() && out.params.length)
      out.params.at(-1).description += ` ${line.trim()}`;
    else if (current === null && out.tags.size === 0) out.description.push(line);
  }
  return out;
}

const DECLARATIONS = [
  /^\s*export\s+(?:async\s+)?function\*?\s+([\w$]+)/,
  /^\s*export\s+const\s*\{\s*([\w$]+)/,
  /^\s*export\s+(?:const|let)\s+([\w$]+)/,
  /^\s*(?:const|let|function)\s+([\w$]+)/,
  /^\s*Pattern\.prototype\.([\w$]+)\s*=/,
];

function inferName(after) {
  for (const re of DECLARATIONS) {
    const m = re.exec(after);
    if (m) return m[1];
  }
  return undefined;
}

function extractFunctions(src) {
  const byName = new Map();
  for (const pkg of FUNCTION_PACKAGES) {
    const dir = join(src, 'packages', pkg);
    const files = readdirSync(dir, { recursive: true })
      .filter(
        (f) =>
          /\.(mjs|js)$/.test(f) &&
          !/(^|\/)(node_modules|dist|test|bench)\//.test(f) &&
          !f.includes('.test.'),
      )
      .sort();
    for (const file of files) {
      const text = readFileSync(join(dir, file), 'utf8');
      for (const m of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
        const doc = parseJsDoc(m[0]);
        // Like jsdoc, a block without @name documents the declaration that follows it.
        doc.name = (
          doc.name ?? inferName(text.slice(m.index + m[0].length, m.index + m[0].length + 300))
        )?.replace(/^Pattern[.#]/, '');
        if (!doc.name || !/^[A-Za-z_$][\w$]*$/.test(doc.name)) continue;
        if (!doc.tags.has('name') && !doc.tags.has('example') && !doc.tags.has('param')) continue;
        if (doc.tags.has('private') || doc.tags.has('ignore')) continue;
        const entry = byName.get(doc.name) ?? {
          name: doc.name,
          synonyms: [],
          description: '',
          params: [],
          examples: [],
          package: `@strudel/${pkg}`,
          file: `packages/${pkg}/${file}`,
        };
        const description = doc.description.join('\n').trim();
        if (!entry.description && description) entry.description = description;
        if (!entry.params.length) entry.params = doc.params;
        entry.synonyms = [...new Set([...entry.synonyms, ...doc.synonyms])];
        for (const ex of doc.examples) {
          const code = ex.join('\n').trim();
          if (code && !entry.examples.includes(code)) entry.examples.push(code);
        }
        if (doc.tags.has('deprecated')) entry.deprecated = true;
        byName.set(doc.name, entry);
      }
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function renderFunction(f) {
  const sig = `${f.name}(${f.params.map((p) => p.name).join(', ')})`;
  const lines = [`\`${sig}\``];
  if (f.synonyms.length) lines.push(`Synonyms: ${f.synonyms.map((s) => `\`${s}\``).join(', ')}`);
  if (f.deprecated) lines.push('Deprecated.');
  if (f.description) lines.push('', f.description);
  if (f.params.length) {
    lines.push('', 'Parameters:');
    for (const p of f.params)
      lines.push(
        `- \`${p.name}\`${p.type ? ` (${p.type})` : ''}${p.description ? `: ${p.description}` : ''}`,
      );
  }
  for (const ex of f.examples) lines.push('', '```js', ex, '```');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------
// MDX → Markdown.

/** Mirrors the strudel.cc heading anchors closely enough to link a section. */
export function slug(heading) {
  return heading
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

/** Replaces each `<Tag …/>` or `<Tag …>` (attributes may span lines and hold `{…}` expressions). */
function replaceTags(text, name, fn) {
  let out = '';
  let i = 0;
  for (;;) {
    const start = text.indexOf(`<${name}`, i);
    if (start === -1 || !/[\s/>]/.test(text[start + name.length + 1] ?? '')) {
      if (start === -1) return out + text.slice(i);
      out += text.slice(i, start + 1);
      i = start + 1;
      continue;
    }
    // Walk attributes, skipping over {…} expressions and quoted strings, to the tag's end.
    let j = start + name.length + 1;
    let depth = 0;
    let quote = null;
    for (; j < text.length; j++) {
      const c = text[j];
      if (quote) {
        if (c === '\\') j++;
        else if (c === quote) quote = null;
      } else if (c === '`' || ((c === '"' || c === "'") && depth > 0) || (c === '"' && depth === 0))
        quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    const raw = text.slice(start, j + 1);
    out += text.slice(i, start) + fn(raw);
    i = j + 1;
  }
}

function attr(raw, key) {
  const str = new RegExp(`${key}="([^"]*)"`).exec(raw);
  if (str) return str[1];
  const expr = new RegExp(`${key}=\\{\\s*([\`'"])([\\s\\S]*?)(?<!\\\\)\\1\\s*\\}`).exec(raw);
  return expr ? expr[2].replace(/\\([`'"\\])/g, '$1') : null;
}

export function mdxToMarkdown(mdx, functions, skipped, onEmbed = () => {}) {
  let body = mdx.replace(/^---\n[\s\S]*?\n---\n/, '');
  // Split out fenced code so nothing below touches code.
  const fences = [];
  body = body.replace(/^```[\s\S]*?^```/gm, (m) => `\u0000${fences.push(m) - 1}\u0000`);
  body = body.replace(/^import .*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  body = replaceTags(body, 'MiniRepl', (raw) => {
    const tune = attr(raw, 'tune');
    if (tune === null) {
      skipped.MiniRepl = (skipped.MiniRepl ?? 0) + 1;
      return '';
    }
    return `\u0000${fences.push('```js\n' + tune.trim() + '\n```') - 1}\u0000`;
  });
  body = replaceTags(body, 'JsDoc', (raw) => {
    const name = attr(raw, 'name')?.replace(/^Pattern[.#]/, '');
    const f = functions.get(name ?? '');
    if (!f) {
      skipped[`JsDoc:${name}`] = (skipped[`JsDoc:${name}`] ?? 0) + 1;
      return name ? `See the Strudel reference for \`${name}\`.` : '';
    }
    onEmbed(f.name);
    return `\u0000${fences.push(`#### ${f.name}\n\n${renderFunction(f)}`) - 1}\u0000`;
  });
  body = replaceTags(body, 'QA', (raw) => `**${attr(raw, 'q') ?? 'Answer'}**\n`);
  body = body
    .replace(
      /<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g,
      (_, href, text) => `[${text.trim()}](${href.startsWith('/') ? SITE + href : href})`,
    )
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<img[^>]*\/?>(<\/img>)?/g, '')
    .replace(/<\/?(details|summary|Box|QA)[^>]*>/g, '');
  // Any other component (<Colors />, <C>…</C>, chord widgets): drop the tags, keep inner text.
  body = body.replace(/<\/?([A-Z][A-Za-z0-9]*)\b[^>]*>/g, (_, name) => {
    skipped[name] = (skipped[name] ?? 0) + 1;
    return '';
  });
  const fencePlaceholder = new RegExp(
    `${String.fromCharCode(0)}(\\d+)${String.fromCharCode(0)}`,
    'g',
  );
  body = body.replace(fencePlaceholder, (_, n) => fences[Number(n)]);
  return body.replace(/\n{3,}/g, '\n\n').trim();
}

/** Splits a page at `#` and `##` headings (outside code fences). */
export function sections(markdown) {
  const out = [{ heading: '', lines: [] }];
  let inFence = false;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence;
    const h = !inFence && /^(#{1,2})\s+(.+)$/.exec(line);
    if (h) out.push({ heading: h[2].trim(), lines: [] });
    else out.at(-1).lines.push(line);
  }
  return out
    .map((s) => ({
      heading: s.heading,
      anchor: s.heading ? slug(s.heading) : '',
      text: s.lines.join('\n').trim(),
    }))
    .filter((s) => s.text || s.heading);
}

function main() {
  const src = checkout([sourceConstant('STRUDEL_REPO'), sourceConstant('STRUDEL_MIRROR')], COMMIT);
  const functions = extractFunctions(src);
  const byName = new Map(functions.map((f) => [f.name, f]));
  for (const f of functions) for (const syn of f.synonyms) if (!byName.has(syn)) byName.set(syn, f);
  const skipped = {};
  const pages = [];
  const excluded = [];
  for (const section of SECTIONS) {
    const dir = join(src, 'website', 'src', 'pages', section);
    for (const file of readdirSync(dir)
      .filter((f) => f.endsWith('.mdx'))
      .sort()) {
      const id = `${section}/${file.replace(/\.mdx$/, '')}`;
      if (EXCLUDED_PAGES[id]) {
        excluded.push({ id, reason: EXCLUDED_PAGES[id] });
        continue;
      }
      const mdx = readFileSync(join(dir, file), 'utf8');
      const title =
        /^title:\s*(.+)$/m
          .exec(mdx)?.[1]
          ?.replace(/^['"]|['"]$/g, '')
          .trim() ?? id;
      pages.push({
        id,
        title,
        kind: section === 'workshop' ? 'workshop' : 'guide',
        url: `${SITE}/${id}/`,
        sections: sections(
          mdxToMarkdown(mdx, byName, skipped, (name) => {
            const f = byName.get(name);
            if (f && !f.page) f.page = id;
          }),
        ),
      });
    }
  }
  const source = {
    repo: sourceConstant('STRUDEL_REPO'),
    commit: COMMIT,
    version: sourceConstant('STRUDEL_VERSION'),
    license: sourceConstant('STRUDEL_LICENSE'),
  };
  const searchDocs = [];
  for (const page of pages) {
    for (const section of page.sections) {
      searchDocs.push({
        id: section.anchor ? `${page.id}#${section.anchor}` : `${page.id}#top`,
        fields: [
          { text: page.title, weight: 2 },
          { text: section.heading, weight: 3 },
          { text: section.text, weight: 1 },
        ],
      });
    }
  }
  for (const f of functions) {
    searchDocs.push({
      id: `fn:${f.name}`,
      names: [f.name, ...f.synonyms],
      fields: [
        { text: [f.name, ...f.synonyms].join(' '), weight: 4 },
        { text: f.description, weight: 1 },
        { text: f.params.map((p) => `${p.name} ${p.description}`).join(' '), weight: 1 },
      ],
    });
  }
  writeJson(join(CONTENT_DIR, 'docs.json'), {
    source,
    excluded,
    skippedComponents: skipped,
    pages,
  });
  writeJson(join(CONTENT_DIR, 'functions.json'), {
    source,
    packages: FUNCTION_PACKAGES.map((p) => `@strudel/${p}`),
    functions,
  });
  writeJson(join(CONTENT_DIR, 'index.json'), {
    source,
    ...buildSearchIndex(searchDocs),
  });
  writeFileSync(
    join(CONTENT_DIR, 'SOURCE.md'),
    `# Snapshot sources

Generated: ${new Date().toISOString().slice(0, 10)}

- Strudel documentation and API reference: ${source.repo} at \`${source.commit}\` (` +
      `@strudel/core ${source.version}), ${source.license}.
- Example-song metadata: ${sourceConstant('SONGS_REPO')} at \`${sourceConstant('SONGS_SHA')}\`, ` +
      `${sourceConstant('SONGS_LICENSE')} (song code is not included).

MDX components that could not be converted are counted in \`docs.json\` under ` +
      `\`skippedComponents\`.
`,
  );
  console.log(
    `${pages.length} pages, ${functions.length} functions, skipped components: ${JSON.stringify(skipped)}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
