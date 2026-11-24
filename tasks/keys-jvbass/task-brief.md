---
title: "Keys: jvbass eligibility and grouped sound picker"
type: enhancement
issue: 113
status: approved
---

# Task brief: `jvbass` on Keys

- **Product brief:** [product-brief.md](product-brief.md)
- **Durable product doc:** [Keys virtual keyboard](../../docs/product-docs/features/virtual-keyboard/README.md), especially the Sound behavior, acceptance criterion 4, and privacy/security sections
- **Issue:** [#113](https://github.com/wygarner/streusel/issues/113) (`enhancement`, open)
- **System contracts:** [architecture.md](../../docs/system-docs/engineering/architecture.md) (Running untrusted code and privacy), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md) (typed protocol, catalog trust, Keys, samples), [stack.md](../../docs/system-docs/engineering/stack.md), [job-queue.md](../../docs/system-docs/engineering/job-queue.md), and [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md)
- **Related product contract:** [Sounds catalog](../../docs/product-docs/features/strudel-sound-parity/README.md)

## Approval gate

**Human approval:** approved by the operator on 2026-11-24 after merging planning PR #115, with the explicit instruction to implement.

## Outcome and scope

One web-only implementation PR makes `dirt-samples/jvbass` an exact, curated Keys sound and changes the Keys sound dialog to use the Sounds panel's collapsible group presentation. The same eligibility contract governs protocol parsing, stored preferences, picker filtering, parent calls, and player catalog lookup, so adding the Dirt group cannot admit any other Dirt entry.

The work does **not** change the source sound catalog, `previewTemplate` classification, sample maps, external hosts, CSP, APIs, database, worker, queue, conversion, AI, inserted-take notation, or browser-storage keys. `jvbass` remains a one-shot preview on the general Sounds surfaces; only Keys treats the exact `(dirt-samples, jvbass)` pair as pitched.

## Engineering decisions

### E1. Validate a sound pair, not a group

`apps/web/src/protocol/player.ts` gains one reusable Keys-sound schema and inferred type:

- existing naturally pitched groups (`synths`, `zzfx`, `piano`, `vcsl`, `uzu-wavetables`, `gm`) accept a bounded `SoundName`; and
- the only curated sample exception is the literal pair `{ group: 'dirt-samples', name: 'jvbass' }`.

The `key-on`, `keys-load`, and `take` schemas apply that pair contract. `dirt-samples/casio`, every drum group, and every other group/name exception fail protocol parsing. Application-facing Keys types use the inferred pair type rather than widening `PitchedGroupId` or casting a catalog group. Keep `PitchedGroupId` for the naturally pitched group list; do not add `dirt-samples` to it.

The player still independently looks up an accepted pair in its own trusted catalog. A valid `jvbass` message whose catalog entry is missing returns the existing `unknown_sound`; a malformed or ineligible pair is rejected by `readFromParent` before dispatch, like a drum-group Keys message today.

### E2. One eligibility source from storage to player

Export a pure eligibility parser/guard from the protocol module and use it in:

- `SoundPicker` catalog filtering, retaining only entries whose exact group/name pair parses;
- the `streusel.keysSettings` Zod field, so `dirt-samples/jvbass` persists but another Dirt name falls back field-by-field to `piano`;
- `useKeys`, `usePlayer`, recording metadata, and take playback types; and
- the player-side message schemas and trusted-catalog lookup.

Do not maintain a second name allowlist in the picker or player. Catalog presence remains a separate check: eligibility says the product permits the pair; `findCatalogEntry` proves this player actually registered it.

### E3. Share disclosure behavior without sharing actions

Extract the small, presentation-only group disclosure shell and its expansion/search state from `features/sounds/SoundBrowser.tsx` into a package-local module under `features/sounds/`. Both Sounds and Keys use it for:

- catalog-order group headings;
- label plus filtered-entry count;
- chevron, `aria-expanded`, `aria-controls`, keyboard-operable button, and the same focus-ring/layout classes;
- only the first eligible group open in the non-search state;
- all matching groups open when search begins, independent collapse while searching, and restoration of the untouched non-search expansion state when search clears.

Keep entry rendering separate. Sounds retains Preview, Copy and optional Insert. Keys renders only selectable sound-name buttons with `aria-current`; it gains none of those Sounds actions. Search remains the existing case-insensitive substring filter, and unavailable or empty groups are absent from the eligible Keys list.

## Ordered implementation subtasks

### 1. Shared web contracts and schemas

Files:

- `apps/web/src/protocol/player.ts`
- `apps/web/src/protocol/player.test.ts`

Add the exact Keys-sound pair schema/type and apply it to all three Keys messages. Add positive coverage for `dirt-samples/jvbass` in `key-on`, `keys-load`, and `take`, plus negative coverage for another Dirt entry in all three paths. Preserve number bounds, take-shape checks, unknown-field stripping, opaque-origin message reading, and the existing rejection of drum groups and invalid names.

This is an internal player protocol refinement under `v: 1`: no deployed old/new server process is involved, and parent and player ship in the same web artifact. Do not change the message fields or version.

### 2. API/backend

No API or backend files change. There is no REST contract, shared server schema, authentication, AI-provider, upload, or saved-track impact.

### 3. Worker and other services

No worker, Python, conversion, queue, lease, heartbeat, retry, upload, or deletion path changes. The no-audio-retention contract remains untouched.

### 4. Web player, preferences, picker, and tests

Likely changed or added files:

| Module | Planned change |
|---|---|
| `apps/web/src/player/main.ts` | Use the accepted Keys-sound pair for catalog lookup; keep catalog presence as the independent player-side gate and preserve current error handling/logging |
| `apps/web/src/features/player/usePlayer.ts` | Carry the shared Keys-sound type through load state, `loadKeysSound`, `keyOn`, and take playback without widening group/name pairs |
| `apps/web/src/features/keys/useKeysPrefs.ts` | Validate the remembered sound with the shared pair schema; keep defaults and field-by-field fallback |
| `apps/web/src/features/keys/useKeys.ts` | Use the shared Keys-sound type for active, failed, fallback, catalog lookup, and live-note calls |
| `apps/web/src/features/keys/RecordPanel.tsx` and `KeysDrawer.tsx` | Carry the shared sound type through recording metadata, take playback, and insertion; behavior and notation stay unchanged |
| `apps/web/src/features/keys/SoundPicker.tsx` | Filter by exact eligibility and render the selection-only grouped disclosure UI in catalog order |
| `apps/web/src/features/sounds/SoundBrowser.tsx` | Consume the extracted disclosure presentation/state without changing existing Sounds behavior |
| new module under `apps/web/src/features/sounds/` | Shared disclosure shell and search/non-search expansion state; name chosen by implementation to match local conventions |
| `apps/web/src/features/keys/keys.test.tsx` | Add `jvbass`, another Dirt entry, preference, grouping, counts, expansion, search restoration, selection, load failure, and live/chord traffic coverage |
| `apps/web/src/features/sounds/sounds-page.test.tsx` | Prove the extraction preserves Sounds' initial, toggle, search, and accessible disclosure behavior |
| `apps/web/e2e/fixtures/sounds/index.ts` | Add a generated-audio `jvbass` entry to the offline Dirt fixture; no audio artifact is committed |
| `apps/web/e2e/keys.spec.ts` | Exercise load, held note/release, latency, take playback, picker selection, and rejection of another Dirt entry through the real sandbox |

The existing fixture-generated WAV remains the only e2e audio. Do not download or commit upstream samples.

### 5. Implementation documentation

Update:

- `docs/system-docs/engineering/player-sandbox.md`: document the exact `dirt-samples/jvbass` exception in the Keys protocol and Keys section, while retaining catalog validation and the opaque-origin boundary.
- `docs/system-docs/security/configuration-and-secrets.md`: clarify that the existing `streusel.keysSettings` sound preference may contain the eligible `dirt-samples/jvbass` pair and is validated on read. Add no storage key.

The durable product doc and product brief were already updated in PR #114. No release or operations runbook changes are needed.

## Behavior and contracts to preserve

- The parent app never evaluates pattern code. Live notes, take playback, and generated take code remain in the opaque-origin preview-only player.
- The panel player receives only validated catalog names and bounded numbers. No credentials, keys, prompts, track code, filesystem paths, filenames, or customer data cross the boundary.
- A catalog is trusted only from the preview-only player. Every Keys sound must also exist under its claimed group in that player's registered catalog.
- The sample host remains the pinned `raw.githubusercontent.com` Dirt source already allowed by CSP. No host, sample map, attribution, license decision, or startup registration order changes.
- `previewTemplate('dirt-samples', ...)` remains `one-shot`; general Sounds previews do not become pitched.
- `piano` remains the default. Invalid remembered values fall back only for the invalid field, as today.
- A failed new load leaves the previous sound active and reports accessible text. Closing the dialog still clears search and returns focus to the Sound button.
- Keys note hold/release, 64-voice limit, latency budget (median ≤ 40 ms, p95 ≤ 70 ms), chord expansion, recording timing, take shape, one-sound-at-a-time behavior, and insertion notation remain unchanged. Because `jvbass` is a finite sample, its live Keys voice plays the attack once and loops only a stable tail cycle until key-up or the existing 20-second safety cap; it must not audibly retrigger the whole note. General previews and take notation remain unchanged.
- Sounds page/tab preview, copy, Insert, unavailable-source behavior, grouping, and search behavior remain unchanged after the shared disclosure extraction.
- No API, database, queue, migration, containment-switch, environment-variable, alert, or deployment behavior changes.

## Logging and alerting

No new failure mode needs a new log or alert.

| Failure | Handler and user result | Logging contract |
|---|---|---|
| Ineligible pair such as `dirt-samples/casio` | protocol parser rejects before player dispatch; no reply, matching other schema-invalid messages | no new log; never log the rejected payload |
| Eligible `jvbass` absent from the trusted catalog | `keysLoad`/`keyOn` existing `unknown_sound` path | retain the existing safe `{ group }` warning; do not add URLs, filenames, code, or app state |
| `jvbass` preload fails or times out | existing `sound_unavailable` reply; previous active sound stays in use | existing `{ group, name }` warning is allowed because both are bounded public catalog identifiers; never log a sample URL or exception text |
| Held-note trigger fails | existing caught `Keys note failed` path | retain safe `{ group }` only |

Streusel has no alert routing or error tracker for this local client feature. User-visible accessible status plus safe console warnings remain the handling contract.

## Database and rollout plan

No migration is needed. There is no database or server rollout. The parent and sandbox player are built and deployed from the same web commit, so the refined `v: 1` contract changes atomically. An older build that reads a stored `dirt-samples/jvbass` preference already falls back to `piano`; a new build accepts it. This is forward- and backward-safe browser preference behavior.

## Success criteria

1. The typed protocol accepts all existing pitched-group sounds and exactly `dirt-samples/jvbass`, while rejecting other Dirt names in `key-on`, `keys-load`, and `take`.
2. Keys lists eligible groups in catalog order with accessible collapsible headings and eligible-entry counts; only the first starts open.
3. Search hides empty groups, opens matches, permits search-time collapse, and restores the prior non-search expansion state when cleared.
4. `jvbass` appears under Dirt samples, loads from the trusted catalog, becomes active only after successful load, and persists as a valid non-sensitive preference.
5. Live notes, hand chords, chord mode, recording, Play take, and Insert work with `jvbass`; the inserted code still uses `.s("jvbass")` through the existing notation path.
6. Another Dirt name is absent from the picker and cannot reach player dispatch through any Keys message.
7. A missing or failed `jvbass` load uses existing text failure/fallback behavior without logging unsafe fields.
8. Sounds behavior, player sandbox isolation, startup behavior, focus return, latency budgets, and privacy promises do not regress.

## Targeted test plan

Focused tests during implementation:

```sh
pnpm --filter @streusel/web exec vitest run \
  src/protocol/player.test.ts \
  src/features/keys/keys.test.tsx \
  src/features/keys/recorder.test.tsx \
  src/features/sounds/sounds-page.test.tsx

pnpm --filter @streusel/web build
pnpm --filter @streusel/web exec playwright test \
  e2e/keys.spec.ts \
  e2e/sandbox.spec.ts \
  e2e/sounds.spec.ts
```

Required web and repository checks before handoff:

```sh
pnpm --filter @streusel/web test
pnpm --filter @streusel/web typecheck
pnpm --filter @streusel/web build
pnpm lint
pnpm typecheck
```

No shared generated JSON schema changes, so `pnpm schema` is not required. No Python area is touched, so no `uv` command is required. No database or integration stack is touched, so migrations and Compose checks are not required.

CI on the planning PR may fail before starting because the GitHub account currently reports a billing/spending-limit problem. That is external to the plan, but the implementation PR must not be approved or merged with red CI: restore CI availability and obtain green required checks, or report the unresolved gate.

## Branch / PR table

No nested branches. Every branch starts from current `develop` and targets `develop`.

| Purpose | Branch | Target | Issue link | Status |
|---|---|---|---|---|
| Product specification | `enhancement/113-keys-jvbass` | `develop` | Refs #113 | Merged in [#114](https://github.com/wygarner/streusel/pull/114) |
| Engineering plan | `docs/113-keys-jvbass-task-brief` | `develop` | Refs #113 | Merged in [#115](https://github.com/wygarner/streusel/pull/115); approved by the operator 2026-11-24 |
| Implementation | `enhancement/113-keys-jvbass-implementation` | `develop` | **Closes #113** | Merged in [#116](https://github.com/wygarner/streusel/pull/116) |
| Held-note sustain fix | `bug-fix/113-jvbass-sustain` | `develop` | Refs #113 | Merged in [#117](https://github.com/wygarner/streusel/pull/117) |
| Sustain-tail correction | `bug-fix/113-jvbass-sustain-tail` | `develop` | Refs #113 | Awaiting engineering review in [#118](https://github.com/wygarner/streusel/pull/118) |

Only the implementation PR closes the Issue. Engineering reviews it against this brief and the product brief. Neither the planning PR nor implementation PR may be merged without explicit human approval, and red CI must never be approved or merged.

## Residual risks and review focus

1. A group-only widening would admit every Dirt sound. Review the exact pair schema and negative tests first.
2. A picker-only allowlist would display `jvbass` while storage or the sandbox rejects it. Review every consumer of the shared Keys-sound type.
3. Shared disclosure extraction could regress Sounds actions or search state. Review its unchanged Sounds tests as well as the new Keys tests.
4. Fixture success can prove protocol/audio lifecycle but not musical quality across real hardware. Preserve the measured latency budget and include `jvbass` in the existing real-browser held-note/latency loop.
5. GitHub CI is currently unavailable because of account billing. Local evidence is necessary but does not replace the green-CI merge gate.
