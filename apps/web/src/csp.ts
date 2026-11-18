// Content Security Policies for the two pages, injected into the built HTML by vite.config.ts (not in
// dev, where Vite's HMR needs inline scripts). Documented in docs/system-docs/engineering/player-sandbox.md.

/** Strudel sample maps and audio files. Every default sample source lives here. */
export const SAMPLE_HOSTS = ['https://raw.githubusercontent.com'] as const;

/** Third-party origins the parent app may call: the AI provider, called with the user's own key. */
export const PARENT_CONNECT_HOSTS: readonly string[] = ['https://api.anthropic.com'];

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
 * The player: runs untrusted pattern code, so it lives in an opaque-origin sandbox. Strudel evaluates
 * code with `Function` ('unsafe-eval') and superdough loads its AudioWorklets from a data: URL. Both are
 * acceptable only because the document has no origin of its own and no access to the app.
 */
export const PLAYER_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval' data:",
  `connect-src ${SAMPLE_HOSTS.join(' ')}`,
  `media-src ${SAMPLE_HOSTS.join(' ')} blob: data:`,
  "style-src 'unsafe-inline'",
  'img-src data:',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
