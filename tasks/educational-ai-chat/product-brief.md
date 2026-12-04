---
title: "Redefine AI Chat as an educational playground"
type: enhancement
issue: null
status: ready for engineering
---

# Product brief: educational AI Chat

## Problem and intended outcome

AI Chat currently acts primarily as a code-changing agent. Users can receive working code without learning the music theory or Strudel concepts behind it, and the agent's direct edits make experimentation part of the user's file rather than a safe learning space.

**Outcome:** AI Chat becomes an educational playground. It uses the complete current file as read-only context, teaches music theory and how to apply it in Streusel, uses strong citations when available, and provides track-specific snippets the user can edit, play, stop, and loop. It never changes the current file.

## Scope

- Reorient the agent's prompt and UI around teaching rather than file mutation.
- Include the complete current file as read-only context on each turn.
- Explain relevant theory, Strudel syntax, audible effect, and application to the current file.
- Use approved, user-openable citations when strong sources directly support an explanation; do not block an otherwise useful lesson when they do not.
- Render focused interactive snippet cards with editable code, Play/Stop, and Loop, grounded in the current track's actual musical and code elements.
- Let follow-up teaching account for a user's edits to a snippet.
- Preserve existing read-only lookup tools, memory-only conversation, local-API provider path, logging rules, and sandbox boundary.
- Replace edit-oriented AI eval coverage with education, optional-citation validity, snippet, non-mutation, and code-standard coverage.

## Non-goals

- Any direct, targeted, streaming, or whole-file edit by the agent.
- Automatic or one-click Apply/Insert from a snippet into the editor.
- AI diffs, change marks, Revert, or editor undo integration.
- Persisted lessons, snippets, chat history, course progress, quizzes, or a fixed curriculum.
- Agent audio listening, open-web search, new providers, model selection, or hosted/shared deployment.
- Changes to conversion, uploads, saved tracks, API contracts, infrastructure, or the player trust model as product requirements. Engineering must propose and document any required contract or system-doc changes.

## User-visible requirements

1. The agent presents itself and behaves as a tutor, not an editor.
2. Every turn uses the complete current file. The agent explains how a concept relates to that file but cannot mutate it or any editor state.
3. Requests phrased as edits are answered with a lesson, a focused variation of the track's relevant material, and application guidance; the reply never claims the file changed.
4. Theory and Strudel ideas are explained clearly in the agent's own words. Strong, directly relevant citations are included when available; their absence does not block the explanation, and sources are never fabricated.
5. With a non-empty file, a snippet reuses and identifies the relevant tempo, sounds, harmony, melody, rhythm, named parts, effects, or arrangement structure from that track instead of substituting an unrelated generic example.
6. For a location-specific question such as increasing tension before a drop at measure 94, the explanation and snippet address the material at that location. If the location cannot be mapped reliably, the agent says so rather than inventing it.
7. A code-based lesson provides a focused interactive card containing editable Strudel code, Play/Stop, Loop, an explanation, what to listen for, application guidance, and relevant citations when available.
8. A snippet is independently playable, visibly includes the minimum setup and definitions it needs from the track, uses available sounds, follows applicable [Streusel formatting rules](../../docs/product-docs/features/code-standard/README.md), and never auto-plays.
9. Playing or looping a snippet affects only that snippet. It never plays or changes the current file. Starting other audio or leaving the context ends it predictably.
10. Editing a snippet changes only that in-memory snippet, can be heard immediately, and can be discussed in a follow-up.
11. Clearing or ending the conversation removes its snippets. Snippet content and edits are never persisted.
12. The experience is keyboard and screen-reader accessible, including active-playback state and any displayed citation labels.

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

- Interactive snippets are isolated learning artifacts. The user manually copies or adapts anything they want in the file; this enhancement adds no Apply/Insert action.
- A snippet is shown when code or sound materially improves the lesson, not mechanically in every reply.
- A standalone generic snippet is acceptable only when the current file is empty or the user explicitly asks for a contrasting example.
- Small teaching snippets follow the parts of the code standard that apply; they do not need full-track metadata or arrangements.
- Existing read-only tools and visible activity lines remain useful for education.
- The current non-blocking prompt-eval policy remains.

## Decisions already made

- The request is an `enhancement` because it redefines an existing AI Chat capability.
- The agent is an educational tutor and no longer edits the current file.
- The agent has full current-file context.
- Explanations cover theory, syntax, audible purpose, and application, with strong citations when available.
- Snippets are editable, playable, stoppable, and loopable, but never auto-play.
- Snippets use the user's track elements and address requested measures, sections, or parts rather than defaulting to generic examples.
- The operator's AI key stays on the local API, and untrusted snippets stay in the opaque-origin sandbox.
- No existing Issue matches this scope, so the brief records `issue: null`; #192 remains a separate explanation-quality bug.

## Decisions for engineering

- Validation of citations when present, and optional acquisition of additional theory sources without making them a prerequisite for teaching.
- Snippet-card component structure, playback protocol details, loop coordination, and active-audio ownership.
- Mapping measure, section, and named-part references to the current file while surfacing uncertainty when the mapping is not reliable.
- Prompt/reply representation for structured snippets and edited-snippet follow-ups.
- Exact request-budget behavior while preserving the product's full-file-context promise.
- Prompt versioning, eval implementation, and any required system-doc or API-contract update.

## Open questions

1. Should product approve an additional music-theory source set to improve citation coverage?
2. Should a future version add an explicit user-triggered Copy or Insert action?
3. Should future teaching remain question-led or add optional structured lessons?

## Risks

- Hallucinated or weakly grounded citations could make the educational experience misleading.
- Full-file and snippet context can increase provider cost and exceed request limits.
- A focused snippet extracted from a complex track may omit dependencies or misidentify the requested measure or section.
- Competing snippet and track playback can confuse users without clear active-audio behavior.
- Removing direct edits changes a workflow existing users may rely on.

## Source request

The operator asked to redefine AI Chat as an educational playground: the agent should stop editing the file, teach music theory and its application in Streusel, provide explanations with strong citations when available and editable/playable/loopable snippets that follow Streusel's formatting rules, explain how and why each snippet works, and use the complete current file as context. Follow-ups clarified that missing strong citations must not block a clear explanation and that snippets must use the user's track elements, including at a requested location such as the buildup to a drop at a specific measure. No sensitive input was included in this brief.

