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
| Plain CodeMirror in the app | `@strudel/codemirror` is not used: it bundles the evaluator. The editor is CodeMirror with JavaScript highlighting. Its slider controls (`slider-widgets.ts`, #68) are drawn from positions the player reports and never evaluate anything. |
| Two frames, each kept for the app's lifetime | **Create** and **Sounds** each have their own player iframe: the same `player.html`, rendered by one `PlayerFrame` component, so the sandbox attributes are defined once. Create's player mounts with the app. The Sounds player mounts on the first visit to `/sounds`, so Create's startup is unaffected until then. Each page stays mounted (hidden) while the user is elsewhere, so navigation never re-creates a frame. Leaving either page sends `stop` to its own player, and the two pages are never visible together, so only one sound plays at a time. The Sounds player receives only `preview` and `stop`, never `evaluate`. Create has a third frame of the same kind, titled "Panel sound player", shared by the **Sounds tab** (#46), the **Keys drawer** (#100) and the agent's sound search. It mounts the first time one of them needs it, and it is rendered under the editor (not inside the Sounds tab), so its "Click to start audio" bar is reachable whichever panel tab is open. It receives only `preview`, `stop` and the Keys messages (`key-on`, `key-off`, `keys-load`, `metronome`, `metronome-off`, `take`; see [Keys](#keys-100)), never `evaluate`, and so never sends `clock`. One sound at a time: a preview stops Create's playback, and a preview or take also ends notes held on Keys. Create's Play, or leaving the Sounds tab, stops a preview or take that is playing, but not notes held on Keys, which may sound over a track. A Create route may carry an opaque saved-item token, but route data is never sent to either player; URL loading changes editor text only, and code still crosses the boundary only after Play. |

## Protocol (`v: 1`)

| Direction | Message | Notes |
|---|---|---|
| parent → player | `{ type: 'evaluate', id, code, from?, loop? }` | `from` (#173) is the cycle to start at (0–1e7) and `loop` (#176) the section to loop, whole cycles `{ start, end }`. Both are used only when nothing is playing. `code` is editor text. Evaluates and plays (replaces what's playing). Never sent automatically: AI output, an opened saved track or a conversion result plays only when the user presses Play. The Library and Imports lists, Open, Save and the conversion's auto-save never send anything to the player (#40). Nor do the Create side panel's tabs: Insert and Open only change the editor's text, and pattern previews are shown as text (#46) |
| parent → player | `{ type: 'preview', id, group, name }` | Requests a catalog entry. The player constructs fixed preview code; the parent never supplies preview code |
| parent → player | `{ type: 'pause' }` / `{ type: 'seek', cycle, loop }` / `{ type: 'loop', loop }` | Create's transport (#173, #176). Pause is answered by `paused`; a seek moves the playing track, and `loop` changes the looped section or ends it (`null`), without evaluating. A player with no Create evaluation playing ignores them, so the preview-only players do |
| parent → player | `{ type: 'stop' }` | Also clears any visual |
| parent → player | `{ type: 'slider', sliderId, value }` | A dragged slider's new value (#68). `sliderId` matches `/^slider_\d{1,7}$/`, and `value` is a finite number taken from the editor text. The player applies it only to a slider in the code it last evaluated, without re-evaluating. The preview players have none, so they ignore it. Sent at most once per slider per animation frame |
| parent → player | `{ type: 'key-on', voice, group, name, midi }` | Keys (#100, #113), sent only to a preview-only player. Starts a held note: `voice` 0–63; the sound pair is either a bounded name in a naturally pitched group (`synths zzfx piano vcsl uzu-wavetables gm`) or exactly `dirt-samples/jvbass`; the player must also find it in its own catalog; `midi` 0–127. The same voice again releases its previous note first |
| parent → player | `{ type: 'key-off', voice }` | Releases that note (Keys) |
| parent → player | `{ type: 'keys-load', id, group, name }` | Loads an eligible Keys sound (the same exact pair contract as `key-on`) before its first note; `id` matches `/^k\d{1,12}$/`. Answered by `loaded` or `error` (`unknown_sound`, `sound_unavailable`). Doesn't need audio to be running, so never answers `audio_blocked` |
| parent → player | `{ type: 'metronome', id, startAt, bpm, beats? }` | Keys clicks at `bpm` (40–240), the first *heard* at `startAt` (epoch ms on the shared `performance.timeOrigin + performance.now()` clock), accenting each bar's first beat. With `beats` (1–36), exactly that many quarter notes. Without `beats` (#119), **continuous**: the player schedules clicks 0.2 s ahead on a 100 ms timer, skipping any a stalled timer missed rather than bunching them, until `metronome-off`, `stop` or another `metronome`. Refused (one console line, no reply) when `startAt` is in the past or more than 5 s ahead |
| parent → player | `{ type: 'metronome-off' }` | Stops metronome clicks only (#119). Held Keys notes and take playback go on |
| parent → player | `{ type: 'take', id, group, name, bpm, grid, bars, root, scale, steps, from?, loop? }` | Plays a Keys take or clip with an eligible Keys sound pair. Numbers only: `bars` is a whole number from 1 to 32 (`MAX_CLIP_BARS`, #119); `steps` has exactly `bars × steps-per-bar` entries (at most 768) of at most 8 `{ midi, len }`, none running past the end. `from` (default 0, less than the step count) starts playback at that step. Without `loop`, it plays from `from` to the end once, then `stopped` with its id. With `loop` (#119), it repeats the whole take until `stop` or another sound, with no `stopped` of its own. **The player writes the code itself** with `takePlaybackCode` from `@streusel/pattern-gen` (`setcpm(<bpm>/4)`, `takeCode`, `.early(from)` for the start position, and for a single pass `.filterWhen` so the next pass can't begin while the last note rings), as it builds previews, so no code crosses from the app |
| player → parent | `{ type: 'catalog', groups }` | The bounded, validated catalog that this player actually registered; sent before `ready` |
| player → parent | `{ type: 'ready' }` | Strudel loaded and sample maps registered. Play is disabled until then |
| player → parent | `{ type: 'playing', id, visual?, at? }` / `{ type: 'stopped', id? }` | A preview includes its id when it stops itself. `visual: true` means the evaluated code draws a Strudel visual, so Create shows the frame (#68). `at` (Keys takes only, #119) is the epoch ms when the take's first step is heard, read from the scheduler's first tick; the clip editor's playhead counts from it. It is left out when the player can't tell |
| player → parent | `{ type: 'clock', id, at, cycle, cps }` | Where Create's playing track is (#119). Sent only by Create's user-code player, for the evaluation that is playing: 250 ms after each successful `evaluate`, then every 2 s while it plays. `cycle` (0–1e7) is heard at epoch ms `at`, at `cps` (greater than 0, at most 10) cycles per second, from Strudel's anchor `(c − num_cycles_at_cps_change) / cps + seconds_at_cps_change + latency`, converted to the time it is heard (`contextTimeToEpoch`, output latency included where the browser reports it). Nothing is sent before the scheduler's first tick after a start or tempo change, when the anchor is stale. Untrusted numbers: the parent keeps only a clock about the evaluation `playing` reported, drops it on `stopped` or `error`, and Create shows it as the position (#173), and Keys uses it only to place a clip's default start on the track's bar line (see `src/player/clock.ts`) |
| player → parent | `{ type: 'paused', id, cycle }` | Create's track is held at `cycle` (0–1e7, #173). Untrusted: it sets only the position shown and the next `from`. Accepted only for the evaluation that is playing |
| player → parent | `{ type: 'loaded', id }` | A `keys-load` finished: the next note won't wait for the sound (#100) |
| player → parent | `{ type: 'sliders', id, sliders }` | Sent after each successful `evaluate`: each numeric-literal `slider(...)` in that code as `{ sliderId, from, to, value, min, max, step? }`, at most 64. Offsets are bounded to 1,000,000, and `from < to`, `min < max`, all finite. Untrusted: the parent shows a control only where the current editor text at `from`–`to` still holds that number, and renders it as an `<input type="range">` |
| player → parent | `{ type: 'highlight', id, ranges }` | Playback highlighting (#97). `ranges` are the `[from, to]` offsets in the evaluated code of the events sounding now, from Strudel's `hap.context.locations`: at most 256 integer pairs, bounded to 1,000,000, with `from < to`. Sent from the draw loop only when the set changes, so at most once per frame, and only for Create evaluations. Previews and Stop clear the id. Untrusted: the parent accepts it only for the evaluation `playing` reported, and the editor marks only text it can map back to that code |
| player → parent | `{ type: 'error', id?, code, message }` | `code`: `eval` (pattern error, `message` ≤ 500 chars, shown as text), `audio_blocked`, `internal`, `sound_unavailable`, or `unknown_sound` |

- **Parent:** accepts a message only when `event.source` is the player's window, `event.origin === 'null'`, and the schema parses. It sends only through `sendToPlayer()`, which validates and strips unknown fields. It posts with target `'*'`, the only target that reaches an opaque origin, and this is why only editor text may ever be sent: never keys, tokens or app state.
- **Player:** accepts only messages from `window.parent` that parse.
- Pattern code runs in the player's window, so it *can* post messages to the parent that look like player messages. The worst it can do is change the player status the app shows. Error text is rendered as text, never as HTML.
- A catalog is data from the sandbox. The Sounds page and Create's Sounds tab each accept it only from their own preview-only iframe, which receives `preview` but never user pattern code. Create's player runs user code, so its catalog is ignored. The Create agent's `search_sounds` (#54) reads the same trusted catalog: `SoundCatalogProvider` owns the Sounds tab's preview-only player and mounts it on the agent's first sound search if the tab hasn't been opened. A forged catalog would otherwise reach the AI as text. Names are regex-limited and rendered as text. A forged catalog could at worst display incorrect names.

## Visuals and sliders (#68)

Create's player frame is also the **visual area**: at the bottom of the side panel, or below the editor and Keys when the panel is hidden or at phone width (#128). The frame is never moved to another parent, because that reloads it and stops the sound. In the side panel it is positioned (`position: fixed`) over an empty slot that `useDockRect` measures, and Create keeps one layout tree at every width so the frame never remounts. Strudel's visuals (`pianoroll`, `punchcard`, `scope`, `spectrum`, `spiral`, `pitchwheel`, `.color()`) and their inline `_` forms draw on canvases inside the player document, which stays opaque-origin. `src/player/visuals.ts`:

- registers `@strudel/draw`, pinned `1.2.6` and already a dependency of `@strudel/webaudio`, in the function scope, and runs Strudel's `Drawer` so `onPaint` visuals (pitchwheel and others) draw;
- marks an evaluation as visual when any of those methods runs, and the parent then shows the frame at `clamp(120px, 28vh, 240px)` with pointer events still disabled. Otherwise the frame stays collapsed, and the Sounds frames never show it;
- gives inline forms equal-height rows on separate canvases, at most four (more are ignored with one console warning). Streusel creates these canvases itself and lays the rows out again whenever the frame is resized (#128);
- stops animations before each evaluation but keeps the last frame, so a pattern error leaves it frozen. Stop clears it;
- defines `sliderWithID(id, value)` as `ref(() => dragged value ?? value)`. A `slider` message changes the sound at the next scheduler query, with no restart. A new evaluation resets to the values in the code, which the editor has already rewritten.

The editor rewrites a dragged slider's literal as one undo step per gesture, and disables the controls while an AI change streams. Each control sits just before its value literal, so a literal that changes length while it is dragged never moves the control under the pointer. The control's DOM is kept for the whole gesture, and its thumb is moved to whatever number the code holds (#109). A value outside `min`–`max` is shown clamped by the browser. `e2e/visuals.spec.ts` covers these: drawing in the side panel or below the editor, uninterrupted playback while the layout changes (#128), Stop clearing, a collapsed frame without visuals, a slider drag that changes the code and the playing value without a new evaluate round trip, and a drag among 40 sliders that follows the pointer and leaves the thumb on the code's number (#109).

Budgets (2026-11-22, headless Chromium, production preview, live GitHub, median of five new browser contexts, same machine as the baseline run): Create's Play-enabled time went from 642 ms on `develop` to 663 ms (+21 ms). `player.html` went from 271.32 KB to 276.26 KB gzip (+4.94 KB), because `@strudel/draw` was already bundled through `@strudel/webaudio`.

## Playback highlighting (#97)

While Create plays, the code that is sounding is marked in the editor, as on strudel.cc, without `@strudel/codemirror`:

- **Player** (`src/player/highlights.ts`, `main.ts`): the existing `Drawer` callback picks the events active at the draw time, takes their `context.locations`, then dedupes, sorts and caps them, and posts `highlight` when the set changes. Events left over from the previous evaluation are excluded, because their offsets refer to older code. A failed evaluation keeps the old pattern and its id.
- **Parent** (`usePlayer.ts`): passes accepted highlights to subscribers (`subscribeHighlights`) instead of React state, because they can arrive every frame. `stopped` clears them.
- **Editor** (`features/editor/playback-highlights.ts`): a CodeMirror field keeps the evaluated code and the edits made since the document equalled it. Each range is mapped through those edits, and a range whose text was edited is dropped. If the document already differs from the code when that code's first highlights arrive, nothing is marked until the next Play. Updates are effect-only transactions, so there is no history entry, no `onChange` and no selection change. Marks use the class `cm-strudel-playing`.
- Only numbers cross the boundary. Nothing is logged or stored. `e2e/visuals.spec.ts` covers notes highlighting in turn, chord symbols, and Stop clearing the marks.

## Seek, pause and resume (#173)

The parent holds the position while stopped or paused (`usePlayer`, in memory only); the player has no transport state beyond the scheduler. `src/player/transport.ts` works on `Cyclist`'s own fields, each checked first. If one is missing, a seek is refused and Pause becomes Stop, with one console warning (`Seek unavailable`). `transport.test.ts` runs against Strudel's real scheduler, so an upgrade that changes these fields fails there.

- **Seek while playing:** sets `lastEnd` and zeroes `num_ticks_since_cps_change`, so the next tick queries from the target at the clock's current phase and re-anchors. There is no restart, gap or overlap. It is heard after what is already scheduled (at most about 0.35 s).
- **Pause** reads `lastEnd`, stops the scheduler and reports it. `Cyclist.pause()` isn't used: it keeps the clock's phase, so a later start skips ahead through the paused time. **Resume** is `evaluate` with `from`.
- **Visuals:** Pause cancels animations and keeps the last frame. After a jump the `Drawer` is emptied and refilled, and each recorded `.draw()` is run again, so a piano roll shows what is ahead of the new position. Resizing the frame while paused blanks the frozen visual until Resume.
- **Stale clocks:** after a seek the parent ignores `clock` until one is anchored at the target, or 1 s passes.
- **Looping** (#176, `src/player/loop.ts`): the scheduler's clock counts on, and the pattern it queries (wrapped through `editPattern`) maps time past the loop's end back into the section, splitting queries at each pass. The loop point is exact, and the `Drawer` sees the loop. Each `.draw()` gets the same view, because it queries its pattern itself. `clock` therefore reports unlooped cycles: the app maps them with `songCycle` (`protocol/loop.ts`), and Keys' bar alignment is unaffected because sections are whole bars. `paused` reports the song's cycle. Ending a loop, or moving it, seeks the clock to the song's place.
- **Song map:** one `// Song map:` comment, parsed as bounded text in the app (`features/player/songMap.ts`); nothing is evaluated.

## Keys (#100)

Keys plays through **Create's preview-only "Panel sound player"**, never Create's user-code player. That frame never receives `evaluate`, so its catalog stays trusted. Keys can sound over a playing track without touching Create's scheduler, sliders or highlights. Only names and numbers cross the boundary; take code is written inside the player (`take` above). Source: `src/player/keys.ts` and the `key-on`/`key-off`/`keys-load`/`metronome`/`metronome-off`/`take` cases in `src/player/main.ts`. Tests: `src/player/keys.test.ts` and `e2e/keys.spec.ts`. The drawer (#119) keeps the last 30 seconds of key events in the parent's memory (`features/keys/captureBuffer.ts`, never sent to the player or stored), runs a continuous `metronome` while it's on, and plays the open clip with `take`. Clips reuse the `take` path with `from` and `loop`, and their notation, boundaries, token spans and alignment are pure functions in `packages/pattern-gen/src/keys/clip.ts` (tests: `clip.test.ts`, including headless Strudel checks of `.early`, looping and a single pass).

Keys eligibility is one shared `(group, name)` schema (#113), not a group-only allowlist. Every bounded catalog name in the six naturally pitched groups is eligible, plus exactly `dirt-samples/jvbass`. Another Dirt name fails protocol parsing before dispatch. An eligible pair must still be present under that group in the preview-only player's own catalog, so the curated exception does not bypass catalog trust. General Sounds previews still classify Dirt entries, including `jvbass`, as one-shots; this exception applies only to Keys.

**One key at a time** (#125) is enforced in the parent (`useKeys.press`): when it is on, a new press that can play first ends every other live press with ordinary `key-off` messages, then sends its `key-on`s. The protocol and the player are unchanged. A cut-off uses `KeysVoices.off`'s usual release fade, including for `jvbass`'s sustain loop.

- **Holding a note.** superdough fixes a note's length when it starts and has no note-off. A held note therefore:
  - starts the sound the way superdough does internally (`getSound(name).onTrigger(t, { s, note, duration }, …)`), with a 20 s hold cap;
  - goes through its own gain node into superdough's output (`connectToDestination`).

  `key-off` (or `stop`, or the cap) ramps that gain to zero (time constant 40 ms), then stops the handle and its `nodes.source`. Soundfont handles' `stop()` does nothing, so their buffer sources are stopped directly.

  A non-looping sample still ends at its own natural length, as it does in a pattern: a piano note decays even while the key is held. The curated `dirt-samples/jvbass` exception plays its attack once, then loops a stable tail cycle for a live held note so the tone extends until `key-off` (or the same 20-second safety cap); it does not repeat the whole note. General Sounds previews and pattern/take playback remain unchanged. A `key-off` that overtakes a still-starting note releases it as soon as it starts. Voice ids are 0–63, so at most 64 notes are held.
- **Start lead.** A note starts 10 ms ahead of the audio clock. superdough's sampler silently drops a note whose start time has passed once its buffer lookup resolves, and starting at `currentTime` always loses that race. A note dropped anyway, because its buffer was still loading, gets one retry 50 ms ahead.
- **Metronome.** Sine clicks scheduled on the audio clock. The first beat of each bar is higher (1760 Hz vs 1320 Hz) and louder. Epoch → audio time goes through `AudioContext.getOutputTimestamp()`, so `startAt` is when the click is *heard*. The fallback is `currentTime` minus `baseLatency + outputLatency`. `stop` cancels clicks not yet heard.
- **Latency (2026-11-23, headless Chromium, production preview, fixture sounds, 20 notes per sound).** This is the time from the parent posting `key-on` to the note's scheduled start: median 10.2–10.5 ms, p95 10.2–10.6 ms for `triangle`, `piano`, a VCSL instrument and a GM font. That is almost all of it the 10 ms start lead; the e2e budget is median ≤ 40 ms, p95 ≤ 70 ms. The output device adds its own latency on top. Headless Chromium's fake device reports 197.8 ms (`baseLatency + outputLatency`), which says nothing about real hardware. A real device's figure must be checked by hand and recorded here (release checklist).
- **Budget.** `player.html` went from 277.86 KB to 281.32 KB gzip (+3.45 KB), for `src/player/keys.ts` and pattern-gen's Keys module. Keys adds no frame: the panel sound player mounts lazily, as before.

## CSPs

Both are defined in `apps/web/src/csp.ts` and injected as `<meta>` tags into the built HTML (the player's by the inlining plugin, with the inline script's hash). They are not injected in `vite dev`, because HMR needs inline scripts; the sandbox attribute still applies there. Caddy adds the directives that only work as a header (`frame-ancestors 'self'; object-src 'none'; base-uri 'none'`) to every page. Header and meta policies intersect, so a header can only narrow a page's policy.

Both player iframes (Create and Sounds) load the same `player.html`, so they share one CSP.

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

**App** (`index.html`): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'` (CodeMirror injects styles); `connect-src 'self' https://raw.githubusercontent.com/eefano/strudel-songs-collection/<SONGS_SHA>/` (AI goes through the local API, #57, so a direct browser call to the provider is a CSP violation; the one extra source is a path prefix, the Create agent's example songs at their pinned commit, #54 A16, `SONGS_CONNECT_SOURCE` in `csp.ts`, checked against `SONGS_BASE` by a unit test and against the built page by `e2e/sandbox.spec.ts`); `frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. No `'unsafe-eval'`.

## Self-contained player: no requests to our server

`player.html` is built as one file: `pnpm build` runs a second Vite build (`--mode player`, no code splitting) and a small plugin in `vite.config.ts` inlines the whole player bundle into the page. After its own page loads, the player requests nothing from our server, and only reaches `raw.githubusercontent.com` for samples.

This is required, not an optimisation. A document with an opaque origin makes cross-origin requests even to the server that served it (`Origin: null`), and browsers send **no cookies** with them. Behind any cookie-based gate those requests get the gate's page instead of the file. That happened on the former hosted instance's edge login, and the player never loaded (#30). Streusel is now localhost-only with no gate (#57), but the player stays self-contained: it needs nothing from our server after its page, which keeps it independent of how the app is served. The page itself is a frame navigation, which does carry cookies.

`e2e/sandbox.spec.ts` guards this: it refuses every same-origin request from the player frame except its page, and the player must still become ready. Under `vite dev` the player isn't inlined, and the dev server allows origin `null` instead.

## Samples

The player's function scope is `@strudel/core`, `@strudel/mini`, `@strudel/tonal` (for `scale()`) and `@strudel/webaudio`. The headless evaluator uses the same scope minus audio, so the AI eval accepts what the player can play.

At startup the player registers built-in synths and ZZFX, then General MIDI soundfonts. It fetches all sample maps in parallel and registers them in a fixed order: Dirt-Samples, tidal-drum-machines, piano, VCSL, mridangam, uzu-drumkit, and uzu-wavetables. Drum-machine aliases follow, then the eight bare drum names pattern-gen emits (`bd sd hh oh cp lt cr rd`) are registered from Roland TR-909 last. Thus existing generated drums keep their sound. When names collide, the last registrar owns the catalog name. A source failure marks only that group unavailable and logs only its safe group id.

Every map and its `_base` is pinned to a 40-character commit under `raw.githubusercontent.com`; no branch URL is used. Full repository, revision, license, and attribution details are in the [third-party content notice](../../third-party-content.md). No sample or soundfont audio is rehosted.

General MIDI comes from `@strudel/soundfonts` 1.3.0. Its `.js` font text is fetched from the pinned `felixroos/webaudiofontdata` revision and evaluated inside the player. It therefore has the same rights and containment as user pattern code; the pin limits execution to one reviewed revision.

Previews are built inside the player from fixed templates: a four-note phrase for pitched groups, a short beat for drum-machine banks, or one hit for one-shot groups, all at `setcps(0.5)`. Before evaluation, samples preload their first URL through `@strudel/webaudio`'s `loadBuffer(url, audioContext, label, 0)`; GM preloads with `getFontBufferSource(font, { note: 'c3' }, audioContext)`. A 10-second timeout reports `sound_unavailable`. Playback stops after one 2-second cycle plus a 0.5-second tail.

Startup budget measurements (2026-11-19, headless Chromium, production preview, live GitHub, median of five new browser contexts): Create's Play-enabled time rose from 410 ms to 630 ms (+220 ms), within the 500 ms budget. The catalog arrived with ready at the same 630 ms median, within the 3-second budget. `player.html` grew from 241.85 KB gzip to 276.35 KB gzip (+34.50 KB), within the 150 KB budget.

Sounds page (2026-11-19, same method): from navigating to `/sounds` to the catalog listed with a fetched group (Piano), the median was 1,025 ms (runs 950–1,682 ms), within the 3-second budget. Create's Play-enabled median in the same runs was 645 ms. The page adds no code to `player.html`, which is unchanged.

## Starting audio

Play in the app sends `evaluate`. The player calls `AudioContext.resume()` and waits up to about 300 ms for it to be running.

- **Chromium:** resuming works from the parent's click (the `allow="autoplay"` delegation). Verified in headless Chromium by the e2e test.
- **Other browsers:** if the context stays suspended, the player reports `audio_blocked`, the app shows the iframe, and the iframe shows **Click to start audio**. That click is a user action inside the frame, which starts audio and plays the pending pattern, preview or take.
- **Keys:** loading a sound tries to start audio but never asks for the click, so a drawer left open doesn't show the button on page load. The first note starts audio and asks only if the browser refuses. A key released while audio is starting sounds as a short note. A note the browser blocked isn't replayed after the click. Once audio runs, the player sends `ready`, which clears `audio_blocked` in the app. A metronome turned on before audio can start begins when audio does.
- **Safari and Firefox:** not yet checked by hand. Record the result here after the manual check in the release verification checklist. The same check covers Keys' clip alignment (#119): `clock` adds the browser's reported `outputLatency`, which varies by browser, so confirm that a clip played over a track starts on the bar line heard (the product tolerance is one grid step; Chromium is covered by `e2e/keys.spec.ts`).
