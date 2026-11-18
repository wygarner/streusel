---
title: AI-assisted track creation with a user-provided key
type: new-feature
issue: 8
status: ready-for-engineering-planning
---

# Product brief: AI-assisted track creation with a user-provided key

## Problem and intended outcome

Users need browser-based help creating or revising Strudel patterns while retaining control of their AI-provider key and keeping prompts, completions, and executable output outside Streusel's server and parent-app security boundary.

## Scope

- Anthropic key entry and removal in browser settings; direct browser-to-provider generation.
- New-track-from-prompt and edit-current-pattern modes, with streamed source shown in the editor.
- Versioned repository prompt instructions and non-blocking CI quality evaluation using the headless evaluator.
- Generated code played only through the existing opaque-origin sandbox.

## Non-goals

- A server AI proxy, server-held keys, prompt/completion history, accounts, billing, provider-neutral support, or automatic playback.
- Any change to conversion, upload retention, sharing, or sandbox isolation constraints.

## User-visible requirements and acceptance criteria

Users can set and clear their key, generate a new pattern or edit the current one, watch source stream into the editor, revise it, and explicitly choose to play it. The key, prompt, and completion never go to the Streusel API or the player. CI reports non-blocking parse, headless-execution, event, tempo, and instrument checks for fixtures over eight cycles.

## Links and constraints

- Durable product document: [AI-assisted track creation](../../docs/product-docs/features/ai-assisted-track-creation/README.md)
- Issue: [#8](https://github.com/wygarner/streusel/issues/8)
- Dependencies: [#6 pattern generation](https://github.com/wygarner/streusel/issues/6), [#7 web app](https://github.com/wygarner/streusel/issues/7)
- [Architecture](../../docs/system-docs/engineering/architecture.md)
- [Stack](../../docs/system-docs/engineering/stack.md)
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)

## Assumptions, decisions, open questions, and risks

- Anthropic-only v1, explicit playback, and no Streusel-managed prompt/completion history are product decisions.
- The UI and evaluation paths depend on the player sandbox and headless evaluator, respectively.
- No open product question blocks planning. Engineering must preserve direct-to-provider traffic, secret separation, and untrusted-code containment.
- Risks: provider browser-access limitations, malformed output, browser-side key exposure if containment regresses, and non-deterministic quality results.

## Source request

GitHub Issue #8 requests browser-direct Anthropic generation, two authoring modes, versioned prompts, a non-blocking evaluation harness, and tests that isolate the key from the API and player. This brief records explicit no-history and no-autoplay choices to keep the data and trust boundaries clear.
