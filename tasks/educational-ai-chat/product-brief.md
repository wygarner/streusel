---
title: "Redefine AI Chat as an educational playground"
type: enhancement
issue: null
status: ready for engineering
---

# Product brief: educational AI Chat

## Problem and intended outcome

AI Chat currently acts primarily as a code-changing agent. Users can receive working code without learning the music theory or Strudel concepts behind it, and the agent's direct edits make experimentation part of the user's file rather than a safe learning space.

**Outcome:** AI Chat becomes an educational playground. It uses the complete current file as read-only context, teaches music theory and how to apply it in Streusel, uses strong citations when available, and provides track-specific examples the user can edit, play, stop, and loop. It never changes the current file.

## Scope

- Reorient the agent's prompt and UI around teaching rather than file mutation.
- Include the complete current file as read-only context on each turn.
- Explain relevant theory, Strudel syntax, audible effect, and application to the current file.
- Use approved, user-openable citations when strong sources directly support an explanation; do not block an otherwise useful lesson when they do not.
- Render focused interactive teaching examples with editable code, Play/Stop, and Loop, grounded in the current track's actual musical and code elements but never presented as paste-ready track code.
- Let follow-up teaching account for a user's edits to an example.
- Preserve existing read-only lookup tools, memory-only conversation, local-API provider path, logging rules, and sandbox boundary.
- Replace edit-oriented AI eval coverage with education, optional-citation validity, interactive-example, non-mutation, and code-standard coverage.

## Non-goals

- Any direct, targeted, streaming, or whole-file edit by the agent.
- Copy-paste-ready snippets, exact replacement blocks, patches, or Copy, Apply, and Insert actions from chat.
- AI diffs, change marks, Revert, or editor undo integration.
- Persisted lessons, examples, chat history, course progress, quizzes, or a fixed curriculum.
- Agent audio listening, open-web search, new providers, model selection, or hosted/shared deployment.
- Changes to conversion, uploads, saved tracks, API contracts, infrastructure, or the player trust model as product requirements. Engineering must propose and document any required contract or system-doc changes.

## User-visible requirements

1. The agent presents itself and behaves as a tutor, not an editor.
2. Every turn uses the complete current file. The agent explains how a concept relates to that file but cannot mutate it or any editor state.
3. Requests phrased as edits are answered with a lesson, a focused demonstration using recognizable track material, and steps the user can perform themselves; the reply never supplies a paste-ready replacement or claims the file changed.
4. Theory and Strudel ideas are explained clearly in the agent's own words. Strong, directly relevant citations are included when available; their absence does not block the explanation, and sources are never fabricated.
5. With a non-empty file, an example uses and identifies recognizable tempo, sounds, harmony, melody, rhythm, named parts, effects, or arrangement structure from that track instead of substituting unrelated generic material.
6. For a location-specific question such as increasing tension before a drop at measure 94, the explanation and example address the material at that location. If the location cannot be mapped reliably, the agent says so rather than inventing it.
7. A code-based lesson provides a focused interactive card containing editable Strudel code, Play/Stop, Loop, an explanation, what to listen for, steps the user can take themselves, and relevant citations when available.
8. An example is independently playable inside its card, uses available sounds, follows applicable [Streusel formatting rules](../../docs/product-docs/features/code-standard/README.md), and never auto-plays. It is framed as a teaching abstraction, not code ready to paste into the track.
9. The response offers no Copy, Apply, or Insert action, file/edit block, exact replacement, or instruction to paste the example unchanged.
10. Playing or looping an example affects only that example. It never plays or changes the current file. Starting other audio or leaving the context ends it predictably.
11. Editing an example changes only that in-memory example, can be heard immediately, and can be discussed in a follow-up.
12. Clearing or ending the conversation removes its examples. Example content and edits are never persisted.
13. The experience is keyboard and screen-reader accessible, including active-playback state and any displayed citation labels.

The complete, normative acceptance criteria are in the [durable product document](../../docs/product-docs/features/create-agent/educational-playground.md#acceptance-criteria).

## Links

- **Durable product document:** [AI Chat educational playground](../../docs/product-docs/features/create-agent/educational-playground.md)
- **Existing feature being redefined:** [Create Agent](../../docs/product-docs/features/create-agent/README.md)
- **Current Chat behavior:** [Create workspace § Chat tab](../../docs/product-docs/features/create-workspace/README.md#chat-tab)
- **Related open bug, not this enhancement:** [Issue #192](https://github.com/wygarner/streusel/issues/192)
- **System constraints:** [architecture.md](../../docs/system-docs/engineering/architecture.md), [stack.md](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md)
- **Formatting:** [Streusel code standard](../../docs/product-docs/features/code-standard/README.md)
- **Provider privacy:** [Server-managed Create AI](../../docs/product-docs/features/server-managed-create-ai/README.md)

## Assumptions

- Interactive examples are isolated learning artifacts. The agent teaches the change; the user makes their own editor changes rather than copying example code.
- An example is shown when code or sound materially improves the lesson, not mechanically in every reply.
- A standalone generic example is acceptable only when the current file is empty or the user explicitly asks for a contrast.
- Small teaching examples follow the parts of the code standard that apply; they do not need full-track metadata or arrangements.
- Existing read-only tools and visible activity lines remain useful for education.
- The current non-blocking prompt-eval policy remains.

## Decisions already made

- The request is an `enhancement` because it redefines an existing AI Chat capability.
- The agent is an educational tutor and no longer edits the current file.
- The agent has full current-file context.
- Explanations cover theory, syntax, audible purpose, and application, with strong citations when available.
- Examples are editable, playable, stoppable, and loopable, but never auto-play.
- Examples use recognizable elements from the user's track and address requested measures, sections, or parts rather than defaulting to generic material.
- The agent never aims to produce copy-paste-ready snippets; explanations teach the user how to make their own changes.
- The operator's AI key stays on the local API, and untrusted examples stay in the opaque-origin sandbox.
- No existing Issue matches this scope, so the brief records `issue: null`; #192 remains a separate explanation-quality bug.

## Decisions for engineering

- Validation of citations when present, and optional acquisition of additional theory sources without making them a prerequisite for teaching.
- Example-card component structure, playback protocol details, loop coordination, and active-audio ownership.
- Mapping measure, section, and named-part references to the current file while surfacing uncertainty when the mapping is not reliable.
- Prompt/reply representation for structured examples and edited-example follow-ups.
- Exact request-budget behavior while preserving the product's full-file-context promise.
- Prompt versioning, eval implementation, and any required system-doc or API-contract update.

## Open questions

1. Should product approve an additional music-theory source set to improve citation coverage?
2. Should future teaching remain question-led or add optional structured lessons?

## Risks

- Hallucinated or weakly grounded citations could make the educational experience misleading.
- Full-file and example context can increase provider cost and exceed request limits.
- An example can become too generic to illuminate the user's track or so complete that it looks like paste-ready replacement code.
- Competing example and track playback can confuse users without clear active-audio behavior.
- Removing direct edits changes a workflow existing users may rely on.

## Source request

The operator asked to redefine AI Chat as an educational playground: the agent should stop editing the file, teach music theory and its application in Streusel, provide explanations with strong citations when available and editable/playable/loopable examples that follow Streusel's formatting rules, explain how and why each example works, and use the complete current file as context. Follow-ups clarified that missing strong citations must not block a clear explanation, examples must use the user's track elements at requested locations, and the agent's goal is never to produce copy-paste-ready snippets. No sensitive input was included in this brief.

