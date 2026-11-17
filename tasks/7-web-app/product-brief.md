---
title: Web app for audio conversion and safe pattern playback
type: new-feature
issue: 7
status: ready-for-engineering-planning
---

# Product brief: Web app for audio conversion and safe pattern playback

## Problem and intended outcome

Users need an understandable browser flow from temporary audio upload to editable, playable Strudel source. The application must show conversion progress, keep filenames out of the experience after upload, and contain untrusted pattern code away from the parent app.

## Scope

- File selection, conversion submission, polling, stage-aware progress, safe error messages, and successful-result handoff to pattern generation.
- Editable Strudel editor and an opaque-origin player with a typed evaluate/stop/ready/error interaction.
- Copy and JavaScript-file download export only.
- One-time operator-token prompt when the existing API returns 401, with local browser storage for that token only.

## Non-goals

- Accounts, public sharing, saved server patterns, collaboration, or AI-assisted generation.
- Changes to uploads, jobs, conversion results, worker behavior, API contracts, or retention guarantees.
- Allowing sandbox code same-origin privileges or parent-document/local-storage access.

## User-visible requirements and acceptance criteria

The UI represents job stages and safe failure codes in plain language. It never displays or retains the filename after upload begins. A successful result becomes editable source and can play only after user action in an opaque-origin player. A user can copy or download code, not publish it. Automated tests prove sandbox isolation; a hosted-instance manual check proves the full synthesized-audio journey plays.

## Links and constraints

- Durable product document: [Web app](../../docs/product-docs/features/web-app/README.md)
- Issue: [#7](https://github.com/wygarner/streusel/issues/7)
- Dependency: [#6 pattern generation](https://github.com/wygarner/streusel/issues/6)
- [Architecture](../../docs/system-docs/engineering/architecture.md)
- [Stack](../../docs/system-docs/engineering/stack.md)
- [Job queue contract](../../docs/system-docs/engineering/job-queue.md)
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)

## Assumptions, decisions, open questions, and risks

- The product decision is to keep source-generation failure recoverable and separate from a completed conversion job.
- Pattern generation is required before the success path is complete.
- No open product question blocks planning. Engineering owns message-protocol, CSP, retry, editor, and accessibility details without weakening sandbox isolation.
- Risks: browser autoplay/opaque-origin variation, message-boundary regressions, and confusing long-running conversion states.

## Source request

GitHub Issue #7 requests the audio-to-source browser flow, a Strudel editor, an opaque-origin sandboxed player, private export, and optional operator-token entry. This brief makes explicit the recoverable source-generation failure behavior and keeps all existing privacy and sandbox constraints binding.
