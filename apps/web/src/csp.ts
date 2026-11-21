// Content Security Policies for the two pages, injected into the built HTML by vite.config.ts (not in
// dev, where Vite's HMR needs inline scripts). Documented in docs/system-docs/engineering/player-sandbox.md.

/** Strudel sample maps and audio files. Every default sample source lives here. */
export const SAMPLE_HOSTS = ['https://raw.githubusercontent.com'] as const;

/**
 * Third-party origins the parent app may call. None: AI goes through the local API (#57), so a direct
 * browser call to the provider is a CSP violation.
 */
export const PARENT_CONNECT_HOSTS: readonly string[] = [];

/** The app. Never evaluates pattern code, so no 'unsafe-eval'. */
export const PARENT_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  `connect-src 'self' ${PARENT_CONNECT_HOSTS.join(' ')}`.trim(),
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/**
 * The player: runs untrusted pattern code, so it lives in an opaque-origin sandbox. Its whole bundle is
 * inlined into player.html at build time (vite.config.ts), so it loads nothing from our server: a frame
 * with an opaque origin sends no cookies, so cookie-based edge logins and warning pages would block any
 * request it made. The inline script is allowed by its sha256 hash. Strudel evaluates code with
 * `Function` ('unsafe-eval') and superdough loads its AudioWorklets from data: URLs. Both are acceptable
 * only because the document has no origin of its own and no access to the app.
 */
export function playerCsp(scriptHashes: readonly string[]): string {
  return [
    "default-src 'none'",
    `script-src ${scriptHashes.map((h) => `'${h}'`).join(' ')} 'unsafe-eval' data:`,
    `connect-src ${SAMPLE_HOSTS.join(' ')}`,
    `media-src ${SAMPLE_HOSTS.join(' ')} blob: data:`,
    "style-src 'unsafe-inline'",
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}
