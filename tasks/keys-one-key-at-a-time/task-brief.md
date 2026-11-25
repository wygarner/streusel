---
title: "Keys: option to play one key at a time"
type: enhancement
issue: 125
status: approved
---

# Task brief: One key at a time on Keys

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product doc:** [Keys virtual keyboard](../../docs/product-docs/features/virtual-keyboard/README.md), especially Playing (One key at a time), acceptance criteria 8 and 24–26, and Privacy and security
- **Issue:** [#125](https://github.com/wygarner/streusel/issues/125) (`enhancement`, open)
- **System contracts:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (Keys protocol), [stack.md](../../docs/system-docs/engineering/stack.md), [job-queue.md](../../docs/system-docs/engineering/job-queue.md) (unaffected), and [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md) (browser storage)

## Approval gate

**Human approval:** approved by the operator on 2026-11-25 ("implement"), before planning PR #126 merged.

## Outcome and scope

One web-only implementation PR adds a remembered `oneKey` boolean to the Keys settings, a **One key at a time** checkbox in the drawer, and a cut-off rule in `useKeys.press`. The rule reuses the existing `key-off` path and the existing capture `noteOff`. There is no protocol, player, API, database, worker or storage-key change.

## Engineering decisions

### E1. Enforce the rule in `useKeys.press`, in the parent

`useKeys` already tracks every live press from every input source in one `presses` map, keyed by source id (`p<pointerId>`, `k<code>`). That map is the single place that knows "what Keys is sounding", so the rule lives there:

1. `press(id, midi, at)` runs its existing guards first: an active sound, `id` not already held, and `notesFor` returning notes. **A key that can't play (an out-of-scale key in chord mode) cuts nothing off.**
2. If `settings.oneKey` is on, it cuts off **every other entry** in `presses` before starting the new voices. For each entry it sends `keyOff(voice)` for each voice, deletes the entry, and emits `{ on: false, at }` for each note to the listener, using the **new press's `at`**.
3. It then starts the new press exactly as today and updates the lit keys once.

A cut-off entry is removed from `presses`, so the source's later release finds nothing and is ignored by the existing `if (!held) return` in `release`. No "cut" state is needed, and nothing is relit or stopped twice. Pressing the key again creates a new entry. A computer key still held after being cut off can't sound again until it is released, because `Keyboard` ignores `e.repeat`. That matches "pressing it again plays it again".

Extract the body of `release` into a small internal helper (for example `end(id, at)`) that both `release` and the cut-off call. That way the voice, capture and lit behaviour of a cut-off is identical to a normal release.

This doesn't add last-note priority, and it doesn't cut keys already held when the setting is toggled, because the rule only runs on a new press. Both are product decisions, recorded as assumptions in the product brief.

### E2. Reuse `key-off`; no player or protocol change

`KeysVoices.off` already applies a short release fade before stopping a voice's sources. `KeysVoices.on` on a reused voice index also releases its previous note first. This covers the click risk and the `jvbass` sustain loop, because both go through `KeysVoices.off`. The `key-on`/`key-off` messages, the 64-voice limit, the 20-second safety cap and `player/main.ts` are unchanged.

Cut-offs happen before the new voices are allocated, so `freeVoice` can reuse freed indices. Any order would be correct, but this one keeps a cut-off from ever crowding the new chord out of the voice limit.

### E3. Capture needs no new API

`CaptureBuffer.noteOff(midi, at)` already ends an open note. The cut-off emits `on: false` events with the new press's `at` before the new `on: true` events. When the old and new notes share a pitch (overlapping chord-mode chords), `noteOff` then `noteOn` on the same MIDI number gives one ended note and one new one, as with a normal release and re-press. When capture is paused, `noteOff` still ends kept notes, as today.

### E4. Setting and storage

Add `oneKey: z.boolean()` to `KeysSettings` with default `false`. `readKeysSettings` already reads field by field, so a stored value without `oneKey` (from older builds) gets `false`. Older builds ignore the extra field, because they iterate only their own keys, and `update` re-parses with the current schema. The field goes into the existing `streusel.keysSettings` key; no new storage key.

### E5. UI

The control is a native checkbox labelled **One key at a time**, placed beside the Chord mode fieldset in `KeysDrawer.tsx`. A native checkbox gives the accessible name, the checked state and keyboard operation without custom ARIA. It stays enabled in every scale and in chord mode, and it doesn't change the keyboard's `aria-label` or the per-key labels. No live-region announcement is added; the checkbox state is announced by assistive technology.

## Ordered implementation subtasks

### 1. Shared contracts and schemas

None. `apps/web/src/protocol/player.ts` and `packages/pattern-gen` are unchanged. The `KeysSettings` Zod schema is local to the web feature and is covered in subtask 4.

### 2. API/backend

No changes. No REST contract, server schema, auth, AI-provider or saved-track impact.

### 3. Worker and other services

No changes. No Python, conversion, queue, lease, retry, upload or deletion path is touched.

### 4. Web client

| Module | Planned change |
|---|---|
| `apps/web/src/features/keys/useKeysPrefs.ts` | Add `oneKey: z.boolean()` to `KeysSettings`, and `oneKey: false` to `DEFAULT_KEYS_SETTINGS` |
| `apps/web/src/features/keys/useKeys.ts` | Shared `end(id, at)` helper; cut off other presses in `press` when `settings.oneKey` and the new key can play (E1) |
| `apps/web/src/features/keys/KeysDrawer.tsx` | **One key at a time** checkbox beside chord mode, wired to `update({ oneKey })` |
| `apps/web/src/features/keys/keys.test.tsx` | Preferences: default `false`, stored `true` kept, invalid value falls back. Drawer: with it on, a second pointer press and a computer key over a held pointer each send `key-off` for the first voice(s) and unlight them; chord mode cuts off the whole chord; releasing the second key sends no `key-on` for the first; releasing the cut-off source sends nothing; an unplayable key cuts nothing off; toggling on with keys held leaves them sounding; off keeps today's polyphony |
| `apps/web/src/features/keys/capture.test.tsx` | With it on, overlapping presses record each cut-off note's `off` at the next press's time, and the snapped clip has no overlaps from them; same-pitch overlap across chord-mode chords; paused capture still ends kept notes |
| `apps/web/e2e/keys.spec.ts` | Through the real sandbox, with it on: hold a key, press a second; the first voice's release is logged in `__audio.releases`, the second sounds, and the first doesn't restart when the second is released. Run once for a synth and once for `dirt-samples/jvbass`. The existing latency test still passes |

The existing `stored state` test ("uses only the three Keys keys") must keep passing unchanged.

### 5. Documentation

- `docs/system-docs/security/configuration-and-secrets.md`: add "one key at a time on/off (off by default, #125)" to the `streusel.keysSettings` row and `#125` to its trigger column.
- `docs/system-docs/engineering/player-sandbox.md`: one sentence in the Keys section saying that One key at a time is enforced by the parent with ordinary `key-off` messages, and that the protocol is unchanged.
- `docs/product-docs/features/virtual-keyboard/README.md`: change the #125 status note from "specified" to "implemented" in the implementation PR.

## Behavior and contracts to preserve

- The parent never evaluates code. Only `key-on`/`key-off` with a voice number, an eligible catalog sound pair and a MIDI number cross to the preview-only player.
- With `oneKey` off, behaviour is byte-for-byte today's: several held keys sound together, and capture is unchanged.
- Latency budget (median ≤ 40 ms, p95 ≤ 70 ms) is unchanged. The cut-off adds only `key-off` posts before the existing `key-on` posts.
- Glissando, focus-scoped computer keys, `e.repeat` suppression, blur releasing everything, closing the drawer releasing everything, and previews/takes ending held notes are unchanged.
- `jvbass` sustain stops through `KeysVoices.off` with no retrigger (#117, #118).
- The capture buffer stays memory-only, and clip snapping, Insert and Save as pattern are unchanged.
- Storage: still only the three Keys keys. `oneKey` is a non-sensitive boolean inside `streusel.keysSettings`.

## Logging and alerting

No new failure mode. A cut-off is a normal `key-off`. If the player has already dropped a voice, `KeysVoices.off` is a no-op, as today. No log line is added, and notes, presses and settings are never logged. Streusel has no alert routing for this client-only feature.

## Database and rollout plan

No migration is needed. There's no database or server change. Parent and player ship in the same web build, and the protocol is unchanged anyway. The storage field is forward- and backward-compatible (E4).

## Success criteria

1. The **One key at a time** checkbox is accessible, works from the keyboard, is off by default and survives a reload.
2. With it on, a second press from any source, or combination of sources, releases every earlier voice and unlights it before the new voices start. In chord mode the whole chord is released.
3. Releasing the newer key never restarts the earlier key, and releasing a cut-off source sends nothing.
4. Capture records each cut-off note as ending at the next press, and the snapped clip has no overlapping notes from it.
5. With it off, every existing Keys and capture test passes unchanged.
6. The real-browser test shows the first voice released and no restart for both a synth and `jvbass`, and the latency budget still holds.

## Test plan

TypeScript only; no Python area is touched.

```sh
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web test -- src/features/keys
pnpm --filter @streusel/web test:e2e -- e2e/keys.spec.ts
pnpm lint
pnpm test          # full workspace before opening the PR
```

GitHub Actions is unavailable because of account billing, so the PR body must include the local output of these commands.

## Branch / PR table

No nested branches. Every branch starts from current `develop` and targets `develop`.

| Purpose | Branch | Target | Issue link | Status |
|---|---|---|---|---|
| Product specification and engineering plan | `enhancement/125-keys-one-key-at-a-time` | `develop` | Refs #125 | Open: [#126](https://github.com/wygarner/streusel/pull/126) |
| Implementation | `enhancement/125-keys-one-key-at-a-time-implementation` | `develop` | Completes the Issue (closing keyword goes only in that PR) | Awaiting engineering review in [#127](https://github.com/wygarner/streusel/pull/127) |

Only the implementation PR closes the Issue. No PR is merged without explicit human approval.

## Residual risks and review focus

1. **Double handling across sources.** Review that a cut-off deletes the `presses` entry, so later pointer-up, key-up, blur or glissando release paths are no-ops, and that the test covers mouse plus computer key.
2. **Capture ordering.** The `off` events must be emitted before the new `on` events at the same `at`, or same-pitch chords would lose a note. A unit test must cover this.
3. **Clicks on very short notes.** Fast lines with `jvbass` rely on the existing release fade. Check by ear in the browser and note the result in the PR.
4. **No CI.** Local evidence replaces the green-CI gate while Actions is blocked.
