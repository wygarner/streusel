# Player Sandbox

> **Source of truth:** `apps/web/src/protocol/player.ts`, `apps/web/src/player/main.ts`, `apps/web/src/csp.ts`, `apps/web/vite.config.ts`, `deploy/Caddyfile`, `eslint.config.js`. Tests: `apps/web/e2e/sandbox.spec.ts`, `apps/web/src/features/editor/pattern-panel.test.tsx`, `apps/web/src/protocol/player.test.ts`.
> Principle: [architecture.md § Running untrusted code](architecture.md).

Strudel works by evaluating JavaScript. Every pattern is untrusted, whether converted, pasted or AI-written, so it runs only in the player: a separate page in an iframe with an **opaque origin**. The app (the parent) never evaluates pattern code.

## The boundary

| Layer | What it does |
|---|---|
| `<iframe src="/player.html" sandbox="allow-scripts" allow="autoplay">` | Scripts run, but **no `allow-same-origin`**: the document's origin is `null`. It cannot read the app's `localStorage`, cookies, DOM or location, or its own storage. Verified in a real browser by `e2e/sandbox.spec.ts`. |
| Typed `postMessage` protocol | The only channel. Zod schemas on both sides; anything else is ignored. |
| Player CSP | Limits what pattern code can load or send (below). |
| Lint rule | `no-restricted-imports` bans `@strudel/*`, `superdough` and `@streusel/pattern-gen/headless` everywhere in `apps/web/src` except `src/player/`. The e2e test also checks that the built app bundle has no evaluator in it. |
| Plain CodeMirror in the app | `@strudel/codemirror` is not used: it bundles the evaluator. The editor is CodeMirror with JavaScript highlighting. |
| One frame for the app's lifetime | The player lives on the Create page, which stays mounted (hidden) while the user is on Library or Imports, so the frame is never re-created by navigation. Leaving Create sends `stop`. Routes carry no data to the player (#37). |

## Protocol (`v: 1`)

| Direction | Message | Notes |
|---|---|---|
| parent → player | `{ type: 'evaluate', id, code }` | `code` is editor text. Evaluates and plays (replaces what's playing). Never sent automatically: AI output plays only when the user presses Play |
| parent → player | `{ type: 'stop' }` | |
| player → parent | `{ type: 'ready' }` | Strudel loaded and sample maps registered. Play is disabled until then |
| player → parent | `{ type: 'playing', id }` / `{ type: 'stopped' }` | |
| player → parent | `{ type: 'error', id?, code, message }` | `code`: `eval` (pattern error, `message` ≤ 500 chars, shown as text), `audio_blocked`, `internal` |

- **Parent:** accepts a message only when `event.source` is the player's window, `event.origin === 'null'`, and the schema parses. It sends only through `sendToPlayer()`, which validates and strips unknown fields. It posts with target `'*'`, the only target that reaches an opaque origin, and this is why only editor text may ever be sent: never keys, tokens or app state.
- **Player:** accepts only messages from `window.parent` that parse.
- Pattern code runs in the player's window, so it *can* post messages to the parent that look like player messages. The worst it can do is change the player status the app shows. Error text is rendered as text, never as HTML.

## CSPs

Both are defined in `apps/web/src/csp.ts` and injected as `<meta>` tags into the built HTML (the player's by the inlining plugin, with the inline script's hash). They are not injected in `vite dev`, because HMR needs inline scripts; the sandbox attribute still applies there. Caddy adds the directives that only work as a header (`frame-ancestors 'self'; object-src 'none'; base-uri 'none'`) to every page. Header and meta policies intersect, so a header can only narrow a page's policy.

**Player** (`player.html`):

```
default-src 'none'; script-src 'sha256-<inline player>' 'unsafe-eval' data:; connect-src https://raw.githubusercontent.com;
media-src https://raw.githubusercontent.com blob: data:; style-src 'unsafe-inline'; img-src data:;
base-uri 'none'; form-action 'none'
```

- `'sha256-…'`: the one inline script (the whole player), by hash. No `'self'`: the player loads no scripts from our server.
- `'unsafe-eval'`: Strudel evaluates code with `Function`.
- `data:` in `script-src`: superdough 1.3.0's prebuilt bundle loads its AudioWorklets from a `data:text/javascript` URL, and `audioWorklet.addModule` is governed by `script-src`.
- Both are acceptable only because the document has no origin and no access to the app. `connect-src` limits pattern code's network reach to the sample host.

**App** (`index.html`): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'` (CodeMirror injects styles); `connect-src 'self' https://api.anthropic.com` (AI generation with the user's own key, #8); `frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. No `'unsafe-eval'`.

## Self-contained player: no requests to our server

`player.html` is built as one file: `pnpm build` runs a second Vite build (`--mode player`, no code splitting) and a small plugin in `vite.config.ts` inlines the whole player bundle into the page. After its own page loads, the player requests nothing from our server, and only reaches `raw.githubusercontent.com` for samples.

This is required, not an optimisation. A document with an opaque origin makes cross-origin requests even to the server that served it (`Origin: null`), and browsers send **no cookies** with them. Behind a cookie-based edge login those requests get the login instead of the file. On the hosted instance, ngrok's Google OAuth redirected them to its sign-in page, and on the free plan its browser-warning page replaced them as well. The player never loaded (#30). The page itself is a frame navigation, which does carry cookies, so it passes the login like any page.

`e2e/sandbox.spec.ts` guards this: it refuses every same-origin request from the player frame except its page, and the player must still become ready. Under `vite dev` the player isn't inlined, and the dev server allows origin `null` instead.

## Samples

The player's function scope is `@strudel/core`, `@strudel/mini`, `@strudel/tonal` (for `scale()`) and `@strudel/webaudio`. The headless evaluator uses the same scope minus audio, so the AI eval accepts what the player can play.

At startup the player registers Strudel's synths, loads `github:tidalcycles/dirt-samples`, then registers the eight drum names pattern-gen emits (`bd sd hh oh cp lt cr rd`) from the Roland TR-909 kit in `felixroos/dough-samples/tidal-drum-machines.json`. Plain dirt-samples has no `oh` or `rd`, and one kit keeps generated drums consistent. Every file comes from `raw.githubusercontent.com`. If the maps can't load, synths still play and drum lines are silent.

## Starting audio

Play in the app sends `evaluate`. The player calls `AudioContext.resume()` and waits up to about 300 ms for it to be running.

- **Chromium:** resuming works from the parent's click (the `allow="autoplay"` delegation). Verified in headless Chromium by the e2e test.
- **Other browsers:** if the context stays suspended, the player reports `audio_blocked`, the app shows the iframe, and the iframe shows **Click to start audio**. That click is a user action inside the frame, which starts audio and plays the pending pattern.
- **Safari and Firefox:** not yet checked by hand. Record the result here after the hosted check.
