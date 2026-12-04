# AI Chat educational playground

> **Status:** Proposed enhancement; no matching GitHub Issue exists as of 2026-12-04.
> **Brief:** [tasks/educational-ai-chat/product-brief.md](../../../../tasks/educational-ai-chat/product-brief.md)
> **Supersedes when implemented:** the Create agent's direct-edit behavior in [Create workspace § Chat tab](../create-workspace/README.md#chat-tab), the edit-producing behavior in [Create Agent](README.md), and the need for change marks and AI-edit explanations in [Create chat change marks and explanations](../create-chat-change-explain/README.md).

## User problem and intended outcome

The current AI Chat acts primarily as a code-changing agent. It can alter the open file, then explain the result. That makes it useful for producing code, but it makes the interaction less useful for someone who wants to understand music theory, hear a concept in isolation, experiment safely, and decide for themselves how the idea belongs in their track.

**Outcome:** AI Chat becomes an educational playground. It teaches music theory and Strudel together, grounds the lesson in the user's current file, cites the sources behind its explanations, and provides small snippets the user can edit, play, stop, and loop. It never changes the current file.

## Target user

A person learning music theory, Strudel, or both while working on a track in Create. They want explanations connected to their own music, immediate audible examples, and control over whether and how anything reaches the editor.

## User-facing behavior

### Tutor, not editor

- The agent's goal is to explain a musical idea and teach the user how to apply it in Streusel.
- Every turn includes the complete current file as context, including the user's manual changes since the previous turn. The agent may quote short, relevant parts of that file and refer to its harmony, rhythm, arrangement, sounds, and Strudel syntax.
- The agent never creates, replaces, patches, or otherwise mutates the current file. A response cannot create an editor undo step, dirty the file, move the cursor, change the selection, add change marks, or start playback of the current file.
- When the user asks for a change, the agent reframes the request as a lesson: what to change, why it works, where it could fit, and a playable example. It does not silently refuse the user's intent or claim that the file was changed.
- The agent retains its existing read-only tools for the sound catalogue, saved Tracks, Patterns and Imports, Strudel documentation, and approved examples. Tool activity stays visible. A lookup never opens, saves, edits, or plays user content.

### Cited teaching

- Explanations distinguish music-theory claims from Strudel-specific behavior and cite each substantive claim near the relevant text.
- A citation has a descriptive label and a user-openable destination. A bare URL or an unattributed “according to the docs” is not sufficient.
- Strudel syntax and behavior cite the matching page or reference entry from the existing bundled Strudel documentation at the player's pinned version. The link may open the corresponding page on strudel.cc, as it does today.
- Music-theory citations must come from an approved, attributable source. Streusel does not invent a citation, cite a search-results page, or present an unverified claim as sourced.
- When an approved source does not support a claim, the agent states the limitation or narrows the explanation rather than fabricating support.
- Selecting, licensing, packaging, and retrieving any music-theory sources beyond the existing Strudel documentation is a decision for engineering and product before implementation.

### Interactive snippets

- When code would make a lesson clearer, the reply includes one or more **interactive snippet cards**. Each card is a small, focused example of one idea rather than a replacement track.
- Each card contains:
  - a short title naming the concept;
  - editable Strudel code shown as text;
  - **Play/Stop** and **Loop** controls;
  - a concise explanation of how the code works;
  - what the user should listen for;
  - how the concept relates to the current file and where the user could apply it; and
  - citations supporting the theory and Strudel behavior used.
- A snippet is independently playable. It does not rely on hidden state from the current file, and playing it does not also play the current track.
- Snippets follow the [Streusel code standard](../code-standard/README.md) where it applies. A small teaching snippet does not need a full-track metadata header or arrangement, but it uses readable names, valid Strudel syntax, catalogue sounds, an explicit tempo when tempo matters, and comments only when they teach something the code does not already say.
- A snippet never plays automatically. **Play** is always an explicit user action. **Loop** repeats only that snippet until the user turns Loop off, presses Stop, plays another snippet, starts the current track, or leaves the relevant Create context.
- Editing a snippet changes only that snippet. The user can immediately replay or loop the edited version. The agent can discuss the edited version in a follow-up.
- Snippet code and edits live only in the open app's memory for the conversation lifetime. They are not saved to the track, Patterns, browser storage, server storage, logs, or the URL.
- Snippets are isolated learning artifacts. There is no automatic or one-click Apply/Insert action in this enhancement. The user applies a lesson manually by adapting or copying the code they choose.
- Snippet code is untrusted and runs only through Streusel's opaque-origin player sandbox. The parent app never evaluates it.

### Response shape

The agent adapts the depth to the question, but a useful teaching reply normally follows this order:

1. a direct answer in plain language;
2. the relevant music theory;
3. how the current file already uses, conflicts with, or could use the idea;
4. an interactive snippet when sound or code would clarify it;
5. what to listen for and one suggested experiment; and
6. citations next to the claims they support.

The agent does not force a snippet into a conceptual question where one would add no teaching value. It does not overwhelm a beginner with a full arrangement when a two-line pattern demonstrates the concept.

### Conversation and errors

- The conversation remains multi-turn and in memory only. New, opening another track, Clear chat, and reload clear the conversation and its snippets.
- If the current file is empty, the agent still teaches with standalone snippets and explains how the user could start applying the concept.
- If the current file is too large for the bounded AI request, the user gets a clear error; Streusel does not silently omit part of the file while claiming full context.
- A failed citation or read-only lookup does not mutate the file or play anything. The response identifies the limitation and continues only when it can still give a supported answer.

## Scope

- Redefine AI Chat's purpose and prompt from code-changing agent to educational tutor.
- Give every turn the complete current file as read-only context.
- Provide cited music-theory and Strudel explanations.
- Render editable, playable, stoppable, loopable snippet cards in chat.
- Let follow-up teaching account for user edits to a snippet.
- Update the AI eval to measure educational quality, citation grounding, file non-mutation, snippet validity, and snippet play/loop behavior.
- Preserve the existing read-only lookup tools, provider path, conversation lifetime, logging rules, and player trust boundary.

## Explicit non-goals

- Direct, targeted, streaming, or whole-file edits by the agent.
- Automatic or one-click insertion of a snippet into the editor.
- Accept/reject diffs, change marks, Revert, or undo integration for AI output.
- The agent saving, renaming, opening, or deleting tracks, imports, or patterns.
- The agent listening to audio or observing what the player sounds like.
- Persisted lessons, snippet libraries, course progress, quizzes, grades, or a fixed curriculum.
- Open-web search, user-selectable models, additional AI providers, or a hosted/shared deployment.
- Changing audio conversion, temporary-upload handling, saved-track behavior, or the current-file editor.

## Acceptance criteria

1. Every AI turn receives the complete current file and the conversation required for that turn. A test with a distinctive value at the end of a long valid file proves that the agent can reference it; the product does not claim full context if any part was omitted.
2. Sending a message, receiving a reply, editing a snippet, playing it, looping it, stopping it, or using a lookup leaves the current editor text, undo history, dirty state, cursor, selection, scroll position, and change marks unchanged.
3. A request such as “make this bassline more syncopated” produces an explanation, a focused playable example, and instructions for applying the idea, but no file edit or claim that an edit occurred.
4. A substantive Strudel explanation cites the matching approved Strudel documentation or reference entry. A substantive music-theory explanation cites an approved theory source near the claim it supports.
5. Every displayed citation has a descriptive label, resolves to the represented source, and supports the adjacent claim. The agent never fabricates a title, source, or destination.
6. When no approved source supports a claim, the reply identifies the limitation or omits the unsupported claim.
7. An interactive snippet card shows editable code, Play/Stop, and Loop; explains the syntax, audible result, theory, and relationship to the current file; and includes the relevant citations.
8. Each snippet is valid, independently playable Strudel that follows the applicable code-standard rules and uses sounds available in Streusel.
9. Snippets never auto-play. Playing one evaluates only that snippet in an opaque-origin sandbox. It does not play or modify the current file, contact the AI provider, or grant the snippet access to app state, storage, or the local API.
10. Loop repeats only the selected snippet. Stop, disabling Loop, playing another snippet, starting current-file playback, clearing chat, opening/New, leaving Create, and an execution error end it predictably.
11. Editing a snippet and replaying it uses the visible edited code. A follow-up question can refer to that edited version without changing the current file.
12. Snippet code, snippet edits, conversation content, citations selected for a turn, and the current file are never written to logs, browser storage, server storage, track files, or URLs. They remain in memory only, except for the provider request the user initiates.
13. The provider key remains on the operator's local API and never reaches the browser, snippet, player, response text, or logs. The browser never calls the AI provider directly.
14. Uploaded audio remains temporary and is never available to the chat or a snippet. Imports exposed through a read-only tool contain generated code only.
15. The prompt eval includes representative theory questions, current-file-specific teaching, requests phrased as edits, unsupported-source behavior, citation correctness, standalone snippet validity, and preservation of existing code-standard constraints. Quality remains non-blocking in CI as today.
16. Keyboard and screen-reader users can edit, play, stop, and toggle Loop for each snippet, distinguish which snippet is active, and access citation labels and destinations.

## Privacy and security implications

- **Provider boundary:** the browser sends the conversation, full current file, relevant edited snippet state, and read-only lookup results through the local API to Anthropic. The operator initiates each turn. The local API holds the operator's key, adds fixed model/prompt/limits, and retains none of the request after it completes.
- **No new retention:** conversation text, current-file context, snippet code, snippet edits, replies, and lookup details stay in the open app's memory. They never enter browser storage, saved files, server persistence, URLs, telemetry, or logs.
- **Untrusted execution:** generated and user-edited snippets are untrusted code. They inherit the [player sandbox](../../../system-docs/engineering/player-sandbox.md): opaque origin, no same-origin access, strict CSP, typed messages, and no evaluation in the parent app.
- **Read-only current file:** full context increases how much user-authored code reaches the provider, but it does not give the model or snippet write access. The UI must not imply that citations or explanations are private from the configured provider.
- **Links and sources:** citation destinations are displayed as links, not executed as code. Engineering must preserve safe text rendering and decide how approved theory sources are acquired without weakening the network or content trust boundaries.
- **Core promises unchanged:** uploads remain temporary; the AI-provider key stays with the local API and out of the browser and logs; every untrusted pattern and snippet runs only in the opaque-origin sandbox.

## Decisions made

- **Operator, 2026-12-04:** AI Chat's purpose is an educational playground.
- **Operator, 2026-12-04:** the agent no longer edits the current file directly.
- **Operator, 2026-12-04:** teaching includes cited explanations and interactive snippets that are editable, playable, and loopable.
- **Operator, 2026-12-04:** explanations cover how snippets work, what they accomplish, and the music theory behind them, while following Streusel's formatting rules.
- **Operator, 2026-12-04:** the agent has the full current file as context.
- **Product assumption:** snippets are isolated and copy/adapt-only; there is no Insert/Apply action in this enhancement.
- **Carried constraints:** Anthropic through the local API, memory-only conversation, read-only tools, no auto-play, no audio access, and opaque-origin execution.

## Decisions for engineering and product before implementation

- Select and approve attributable music-theory sources, including licensing, versioning, and removal/update policy. The existing Strudel docs remain the syntax source.
- Define how citation grounding is verified and how the UI behaves when a cited source is unavailable, without allowing fabricated fallback citations.
- Design snippet execution and loop coordination so it preserves the existing opaque-origin boundary and one-sound-at-a-time behavior.
- Define the bounded representation of edited snippet state in follow-up turns while meeting the product requirement that the agent can discuss what the user edited.
- Replace edit-oriented prompt/eval contracts without changing the local API's key, logging, or retention boundaries. Any API-contract change is an engineering decision and must be documented separately.

## Open product questions

1. Should a later enhancement offer an explicit user-triggered Copy or Insert action, or is manual selection/copy the right permanent boundary?
2. Which attributable, licensable music-theory source set should product approve beyond the existing Strudel documentation?
3. Should the playground offer optional structured lessons later, or remain entirely question-led?

## Risks

- Citations can be plausible but wrong, stale, or unrelated to the adjacent claim; grounding and evaluation need a higher bar than link-shaped output.
- Full-file context plus edited snippets can increase provider cost and may hit request limits on large files.
- Users may mistake an isolated snippet for a drop-in change even when their file has different names, tempo, or structure.
- Multiple playable snippets can create confusing audio ownership unless Play, Stop, Loop, and current-track playback coordinate clearly.
- Replacing direct edits may frustrate users who relied on the agent as an automation tool; the UI must state the educational purpose plainly.

## Related constraints

- [Architecture § AI features and running untrusted code](../../../system-docs/engineering/architecture.md)
- [Stack § AI provider access](../../../system-docs/engineering/stack.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Streusel code standard](../code-standard/README.md)
- [Server-managed Create AI](../server-managed-create-ai/README.md)

