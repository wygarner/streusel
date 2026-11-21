// Shared helpers for the dev-only snapshot scripts. Never imported by src/ (which must stay
// browser-safe) and never run in CI or at runtime.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CONTENT_DIR = join(PACKAGE_DIR, 'src', 'content');

/** Reads a pinned constant from src/source.ts, so the scripts and the package can't disagree. */
export function sourceConstant(name) {
  const text = readFileSync(join(PACKAGE_DIR, 'src', 'source.ts'), 'utf8');
  const m = new RegExp(`export const ${name} = '([^']+)'`).exec(text);
  if (!m) throw new Error(`src/source.ts has no ${name}`);
  return m[1];
}

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/**
 * A checkout of `commit`: `--src <dir>` if given (it must already be at that commit), otherwise a
 * shallow fetch into a temp dir from each remote in turn. The commit hash is verified either way,
 * so a mirror can only ever supply the identical tree.
 */
export function checkout(remotes, commit, argv = process.argv) {
  const i = argv.indexOf('--src');
  if (i !== -1) {
    const dir = resolve(argv[i + 1]);
    const head = git(dir, 'rev-parse', 'HEAD');
    if (head !== commit) throw new Error(`--src is at ${head}, expected ${commit}`);
    return dir;
  }
  const dir = mkdtempSync(join(tmpdir(), 'streusel-snapshot-'));
  git(dir, 'init', '-q');
  for (const remote of remotes) {
    try {
      git(dir, 'fetch', '-q', '--depth', '1', remote, commit);
      git(dir, 'checkout', '-q', 'FETCH_HEAD');
      if (git(dir, 'rev-parse', 'HEAD') === commit) return dir;
    } catch (e) {
      console.warn(
        `fetch from ${remote} failed: ${e instanceof Error ? e.message.split('\n')[0] : e}`,
      );
    }
  }
  throw new Error(`could not fetch ${commit} from ${remotes.join(', ')}`);
}

/** Stable, diff-friendly JSON: one entry per line. */
export function writeJson(file, value) {
  const body = Array.isArray(value)
    ? `[\n${value.map((v) => `  ${JSON.stringify(v)}`).join(',\n')}\n]\n`
    : `${JSON.stringify(value, null, 2)}\n`;
  writeFileSync(file, body);
}
