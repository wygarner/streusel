---
title: Playback highlighting in Create
type: enhancement
issue: 97
status: approved
---

# Task brief: playback highlighting

- Product brief: [product-brief.md](product-brief.md). Doc: [playback highlighting](../../docs/product-docs/features/playback-highlighting/README.md). Issue [#97](https://github.com/wygarner/streusel/issues/97). The implementation PR closes the Issue.
- Constraints: [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md). The evaluator stays out of the app, the player stays opaque-origin, and only numbers cross the boundary.

## Approach

Strudel tags every event with `context.locations: {start, end}[]`, given as offsets into the evaluated code (mini-notation leaves and other traced literals). strudel.cc highlights the locations of the events active at the draw time. We do the same, split across the sandbox boundary.

## Subtasks (narrow → wide)

1. **Protocol** (`apps/web/src/protocol/player.ts`): add player → parent `{ v: 1, type: 'highlight', id, ranges: [from, to][] }`.
   - At most `MAX_HIGHLIGHTS` = 256 ranges.
   - Each is a pair of integers with `0 ≤ from < to ≤ 1,000,000`.
   - The parent treats the ranges as untrusted numbers.
2. **Player** (`src/player/highlights.ts`, new, with no Strudel imports so it can be unit-tested; `main.ts`; `visuals.ts`):
   - A pure `activeRanges(haps, time)` returns the deduped, sorted, capped `[start, end]` of haps with `whole.begin ≤ time < endClipped`. Malformed contexts are ignored.
   - The existing `Drawer` callback computes the ranges every frame, before the painters, for Create evaluations only. It posts `highlight` only when the set changes, so the rate is at most one message per frame.
   - `highlightId` is set on a successful `evaluate`. A failed evaluation keeps the old id, because the old pattern keeps playing. `preview` and `stop` clear it, and `stop` posts `stopped` as today.
3. **Parent** (`features/player/usePlayer.ts`):
   - Accept `highlight` only when its `id` is the one the last `playing` reported for the code we sent.
   - Deliver it through a subscription (`subscribeHighlights`), not React state, so 60 messages a second don't re-render the workspace.
   - `stopped` delivers `null`.
4. **Editor** (`features/editor/playback-highlights.ts`, new; `CodeEditor.tsx`; `PatternPanel.tsx`):
   - A `StateField` holds the evaluated code, a `ChangeDesc` composed from every edit since the document equalled that code, and the last ranges.
   - Each range is mapped through the composed changes. A range whose text was edited is dropped. If the document doesn't equal the code when that code's first highlights arrive, nothing shows until the next Play.
   - Ranges are drawn as `Decoration.mark` with class `cm-strudel-playing`: an outline in `--primary` and a faint background.
   - Updates are effect-only transactions, so there is no history entry, no `onChange` and no selection change.
5. **Docs:** add the protocol row and a "Playback highlighting" note to `player-sandbox.md`, and set the product doc's status.

## Must not change

- The sandbox attributes, the CSPs, the `no-restricted-imports` rule and the e2e "no evaluator in the app bundle" check.
- The existing messages, sliders and visuals.
- The Sounds players. Their code is preview code, so they never send `highlight` with an id Create accepts.

**Migration:** none, because there is no server or storage change.

**Logging:** no new failure paths that need logs. The player ignores bad hap contexts without throwing, so the draw loop keeps running. The parent silently drops highlight messages that fail validation, as it does for other player messages. Never log code or ranges.

## Success criteria and tests

- Unit tests:
  - `highlight` schema (bounds, cap, `from < to`).
  - `activeRanges` (active window, dedupe, sort, cap, malformed input).
  - Editor field: aligned show, follow-through edits, drop on touched text, `null` clears, no history entry or `onChange`, nothing shown when not aligned.
  - `usePlayer`: wrong id ignored, `stopped` clears.
- e2e (`visuals.spec.ts`):
  - `note("c3 e3 g3 b3")` playing marks exactly one token at a time, and that token is one of the four notes.
  - Stop clears the marks.
  - The evaluator bundle check still passes.
- Commands:
  - `pnpm --filter @streusel/web test`
  - `pnpm typecheck`
  - `pnpm exec eslint . --ignore-pattern 'tracks/**'`
  - `pnpm exec prettier --check .`
  - `apps/web: pnpm build && pnpm exec playwright test`
  - CI is unavailable (billing), so local output is the evidence.

## Branches

| Branch | Into | Status |
|---|---|---|
| `enhancement/97-playback-highlighting-spec` (product docs) | `develop` | Merged in [#98](https://github.com/wygarner/streusel/pull/98) |
| `enhancement/97-playback-highlighting` (this brief + implementation) | `develop` | Merged in [#99](https://github.com/wygarner/streusel/pull/99) |
