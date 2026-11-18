---
title: Pattern generation from conversion results
type: new-feature
issue: 6
status: ready-for-engineering-planning
---

# Product brief: Pattern generation from conversion results

## Problem and intended outcome

Users need readable, editable Strudel code from a completed audio conversion. This work turns the worker's validated note-event result into playable source, with a reusable no-audio evaluator for automated AI prompt checks.

## Scope

- Produce explicit-tempo Strudel source with `stack(...)` and separately commentable source blocks for converted stems.
- Quantize events to a 16th-note grid, use supplied tempo when available, derive tempo from timing when absent, and use 120 BPM only when timing cannot support derivation.
- Render drums as separate non-empty hit-type mini-notation lines; render pitched notes and simultaneous pitched notes as chords.
- Abbreviate only repeated complete bars when the abbreviated and expanded forms schedule equivalent events.
- Provide a reusable headless, no-audio evaluator for a requested cycle count.

## Non-goals

- Changes to conversion, shared note-event contracts, database state, server APIs, the player sandbox, uploads, or audio retention.
- A UI for editing or playing the source.
- Changing musical events beyond quantization or promising a perfect transcription.

## User-visible requirements and acceptance criteria

The generated source is executable, readable, contains a playable tempo, and permits a user to mute a source stem by commenting out its block. It represents drums, pitched notes, and simultaneous pitched notes as specified in the durable product document. Empty input yields valid silent source. Round-trip evaluation preserves expected pitches and grid-tolerant onsets; repeated-bar shorthand is behaviorally equivalent to expanded bars.

## Links and constraints

- Durable product document: [Pattern generation](../../docs/product-docs/features/pattern-gen/README.md)
- Issue: [#6](https://github.com/wygarner/streusel/issues/6)
- [Architecture](../../docs/system-docs/engineering/architecture.md)
- [Stack](../../docs/system-docs/engineering/stack.md)
- [Job queue contract](../../docs/system-docs/engineering/job-queue.md)
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)

## Assumptions, decisions, open questions, and risks

- Separate drum lines and preservation of the four existing stem groups are product decisions.
- The default 120 BPM fallback applies only when tempo derivation cannot be made from the result; it keeps the output usable without changing the worker contract.
- No open product question blocks planning. Engineering must choose implementation details without changing the stated behavior.
- Risks: sparse timing can yield a musically weak tempo estimate; syntax limitations or unsafe compression can affect readability or round-trip equivalence.

## Source request

GitHub Issue #6 asks for a pure TypeScript conversion-result-to-Strudel package, readable output, round-trip and snapshot coverage, and a reusable headless evaluator. This brief adds the product choice of separate readable drum lines and a safe playable fallback for timing-sparse results.
