# AI Chat educational playground

> **Status:** Proposed enhancement; no matching GitHub Issue exists as of 2026-12-04.
> **Brief:** [tasks/educational-ai-chat/product-brief.md](../../../../tasks/educational-ai-chat/product-brief.md)
> **Supersedes when implemented:** the Create agent's direct-edit behavior in [Create workspace § Chat tab](../create-workspace/README.md#chat-tab), the edit-producing behavior in [Create Agent](README.md), and the need for change marks and AI-edit explanations in [Create chat change marks and explanations](../create-chat-change-explain/README.md).

## User problem and intended outcome

The current AI Chat acts primarily as a code-changing agent. It can alter the open file, then explain the result. That makes it useful for producing code, but it makes the interaction less useful for someone who wants to understand music theory, hear a concept in isolation, experiment safely, and decide for themselves how the idea belongs in their track.

**Outcome:** AI Chat becomes an educational playground. It teaches music theory and Strudel together, grounds the lesson and its examples in the user's current track, uses strong citations when they are available, and provides small examples the user can edit, play, stop, and loop. It never changes the current file.

## Target user

A person learning music theory, Strudel, or both while working on a track in Create. They want explanations connected to their own music, immediate audible examples, and control over whether and how anything reaches the editor.

## User-facing behavior

### Tutor, not editor

- The agent's goal is to explain a musical idea and teach the user how to apply it in Streusel.
- The agent's goal is never to produce copy-paste-ready code for the current file. Code in chat is an interactive teaching example: it makes an idea audible and editable so the user can understand it, then make their own change in the editor.
- Every turn includes the complete current file as context, including the user's manual changes since the previous turn. The agent may quote short, relevant parts of that file and refer to its harmony, rhythm, arrangement, sounds, and Strudel syntax.
- The agent never creates, replaces, patches, or otherwise mutates the current file. A response cannot create an editor undo step, dirty the file, move the cursor, change the selection, add change marks, or start playback of the current file.
- When the user asks for a change, the agent reframes the request as a lesson: what to change, why it works, where it could fit, and a playable example. It does not silently refuse the user's intent or claim that the file was changed.
- The agent retains its existing read-only tools for the sound catalogue, saved Tracks, Patterns and Imports, Strudel documentation, and approved examples. Tool activity stays visible. A lookup never opens, saves, edits, or plays user content.

### Teaching and sources

- Explanations distinguish music-theory ideas from Strudel-specific behavior and make the idea understandable in their own words.
- A strong, directly relevant citation is included near the explanation when one is available from an approved source. The explanation must still stand on its own without requiring the user to open a link.
- Strudel syntax and behavior should cite the matching page or reference entry from the existing bundled Strudel documentation at the player's pinned version when that documentation directly supports the explanation. The link may open the corresponding page on strudel.cc, as it does today.
- Music-theory citations, when available, come from an approved, attributable source.
- A missing strong citation does not prevent the agent from explaining a useful idea. It proceeds with a clear explanation and practical example without presenting the idea as sourced.
- Streusel never invents a citation, cites a search-results page, or attaches a weak or unrelated source merely to make a reply look cited.
- Selecting, licensing, packaging, and retrieving any music-theory sources beyond the existing Strudel documentation is a decision for engineering and product, but it is not a prerequisite for the educational playground.

### Interactive teaching examples

- When code would make a lesson clearer, the reply includes one or more **interactive example cards**. Each card is a small, focused demonstration of one idea rather than a proposed replacement, patch, or ready-to-paste block for the track.
- When the current file is not empty, every example draws from the track's actual musical and code elements. Depending on the question, it uses recognizable tempo, sounds or banks, harmony, melody, rhythm, named parts, effects, and arrangement structure instead of substituting an unrelated generic example.
- For a location-specific question, the agent relates both the explanation and example to that location. For example, “How can we increase tension leading up to the drop at measure 94?” identifies the material leading into that measure, explains why it currently creates more or less tension, and demonstrates the tension-building idea using recognizable elements from that passage.
- The reply names the part or section it used and explains what it kept versus what the teaching variation changes. If the requested measure or section cannot be mapped reliably from the file, the agent says so and asks for the missing context or clearly labels a narrow assumption; it never pretends to have located it.
- Each card contains:
  - a short title naming the concept;
  - editable Strudel code shown as text;
  - **Play/Stop** and **Loop** controls;
  - a concise explanation of how the code works;
  - what the user should listen for;
  - how the concept relates to the current file and the steps the user can take to apply the idea themselves; and
  - relevant citations when strong supporting sources are available.
- An example is independently playable inside its card. It includes only the visible setup needed to demonstrate the idea, may simplify or isolate the track material for teaching, does not rely on hidden state, and does not also play the current track.
- Examples follow the [Streusel code standard](../code-standard/README.md) where it applies. A small teaching example does not need a full-track metadata header or arrangement, but it uses readable names, valid Strudel syntax, catalogue sounds, an explicit tempo when tempo matters, and comments only when they teach something the code does not already say.
- Playability exists for experimentation inside the lesson, not to make the code ready for insertion into the track. The agent explains the musical and Strudel changes the user can make, rather than presenting the example as the exact code to paste.
- An example never plays automatically. **Play** is always an explicit user action. **Loop** repeats only that example until the user turns Loop off, presses Stop, plays another example, starts the current track, or leaves the relevant Create context.
- Editing an example changes only that example. The user can immediately replay or loop the edited version. The agent can discuss the edited version in a follow-up.
- Example code and edits live only in the open app's memory for the conversation lifetime. They are not saved to the track, Patterns, browser storage, server storage, logs, or the URL.
- Interactive examples are isolated learning artifacts. There is no Copy, Apply, or Insert action, and adding one is not a future extension of this product direction. The user learns from the example and edits their track themselves.
- Example code is untrusted and runs only through Streusel's opaque-origin player sandbox. The parent app never evaluates it.

### Response shape

The agent adapts the depth to the question, but a useful teaching reply normally follows this order:

1. a direct answer in plain language;
2. the relevant music theory;
3. how the current file already uses, conflicts with, or could use the idea;
4. an interactive example when sound or code would clarify it;
5. what to listen for and one suggested experiment; and
6. citations next to the claims they support, when strong sources are available.

The agent does not force an interactive example into a conceptual question where one would add no teaching value. It does not overwhelm a beginner with a full arrangement when a two-line pattern demonstrates the concept.

### Conversation and errors

- The conversation remains multi-turn and in memory only. New, opening another track, Clear chat, and reload clear the conversation and its examples.
- If the current file is empty, the agent may use a standalone teaching example and explains how the user could begin applying the concept. This is the exception to the track-grounding requirement.
- If the current file is too large for the bounded AI request, the user gets a clear error; Streusel does not silently omit part of the file while claiming full context.
- A failed citation or read-only lookup does not mutate the file or play anything. The agent continues with a clear explanation when it can do so responsibly, without inventing a source.

## Scope

- Redefine AI Chat's purpose and prompt from code-changing agent to educational tutor.
- Give every turn the complete current file as read-only context.
- Provide clear music-theory and Strudel explanations, with strong citations when available.
- Render editable, playable, stoppable, loopable teaching examples grounded in the current track's actual musical and code elements, without producing paste-ready track code.
- Let follow-up teaching account for user edits to an example.
- Update the AI eval to measure educational quality, the validity of citations when present, file non-mutation, example validity, and example play/loop behavior.
- Preserve the existing read-only lookup tools, provider path, conversation lifetime, logging rules, and player trust boundary.

## Explicit non-goals

- Direct, targeted, streaming, or whole-file edits by the agent.
- Copy-paste-ready snippets, exact replacement blocks, patches, or automatic/manual Copy, Apply, and Insert actions from chat.
- Accept/reject diffs, change marks, Revert, or undo integration for AI output.
- The agent saving, renaming, opening, or deleting tracks, imports, or patterns.
- The agent listening to audio or observing what the player sounds like.
- Persisted lessons, example libraries, course progress, quizzes, grades, or a fixed curriculum.
- Open-web search, user-selectable models, additional AI providers, or a hosted/shared deployment.
- Changing audio conversion, temporary-upload handling, saved-track behavior, or the current-file editor.

## Acceptance criteria

1. Every AI turn receives the complete current file and the conversation required for that turn. A test with a distinctive value at the end of a long valid file proves that the agent can reference it; the product does not claim full context if any part was omitted.
2. Sending a message, receiving a reply, editing an example, playing it, looping it, stopping it, or using a lookup leaves the current editor text, undo history, dirty state, cursor, selection, scroll position, and change marks unchanged.
3. A request such as “make this bassline more syncopated” produces an explanation and focused playable demonstration using recognizable elements of the track's bassline, tempo, harmony, and sound where relevant, plus steps the user can perform themselves. It does not produce a replacement block, file edit, or claim that an edit occurred.
4. A substantive explanation makes the music-theory or Strudel idea understandable without requiring an external source. When a strong approved source directly supports it, the reply includes a nearby descriptive citation.
5. Every displayed citation has a descriptive label, resolves to the represented source, and supports the adjacent claim. The agent never fabricates a title, source, or destination.
6. The absence of a strong citation does not fail or block a lesson. The agent explains the idea plainly and with an example, while avoiding any claim that the explanation is sourced.
7. With a non-empty current file, every example uses and identifies recognizable track elements. A generic substitute with unrelated tempo, sounds, harmony, rhythm, or structure fails this criterion unless the user explicitly asks for a contrasting example.
8. Asked how to build tension before a drop at measure 94, the agent identifies the corresponding location and material from a fixture track, explains the theory and what the user could change, and produces a focused demonstration using those elements. It does not produce a paste-ready replacement for that passage. If the location cannot be derived, it says so rather than inventing a mapping.
9. An interactive example card shows editable code, Play/Stop, and Loop; explains the syntax, audible result, theory, and relationship to the current file; and includes relevant citations when strong sources are available.
10. Each example is valid, independently playable Strudel inside the card, follows the applicable code-standard rules, and uses sounds available in Streusel. It is visibly framed as a teaching abstraction, not code ready to paste into the track.
11. Replies contain no Copy, Apply, or Insert action, no file or edit block, and no instruction that tells the user to paste the example unchanged. The explanation instead identifies the concept and the changes the user can make themselves.
12. Examples never auto-play. Playing one evaluates only that example in an opaque-origin sandbox. It does not play or modify the current file, contact the AI provider, or grant the example access to app state, storage, or the local API.
13. Loop repeats only the selected example. Stop, disabling Loop, playing another example, starting current-file playback, clearing chat, opening/New, leaving Create, and an execution error end it predictably.
14. Editing an example and replaying it uses the visible edited code. A follow-up question can refer to that edited version without changing the current file.
15. Example code, example edits, conversation content, citations selected for a turn, and the current file are never written to logs, browser storage, server storage, track files, or URLs. They remain in memory only, except for the provider request the user initiates.
16. The provider key remains on the operator's local API and never reaches the browser, example, player, response text, or logs. The browser never calls the AI provider directly.
17. Uploaded audio remains temporary and is never available to the chat or an example. Imports exposed through a read-only tool contain generated code only.
18. The prompt eval includes representative theory questions, current-file-specific and location-specific teaching, requests phrased as edits, preservation and reuse of fixture-track elements, rejection of paste-ready output, useful explanations without citations, citation correctness when citations are present, example validity, and preservation of existing code-standard constraints. Quality remains non-blocking in CI as today.
19. Keyboard and screen-reader users can edit, play, stop, and toggle Loop for each example, distinguish which example is active, and access any displayed citation labels and destinations.

## Privacy and security implications

- **Provider boundary:** the browser sends the conversation, full current file, relevant edited example state, and read-only lookup results through the local API to Anthropic. The operator initiates each turn. The local API holds the operator's key, adds fixed model/prompt/limits, and retains none of the request after it completes.
- **No new retention:** conversation text, current-file context, example code, example edits, replies, and lookup details stay in the open app's memory. They never enter browser storage, saved files, server persistence, URLs, telemetry, or logs.
- **Untrusted execution:** generated and user-edited examples are untrusted code. They inherit the [player sandbox](../../../system-docs/engineering/player-sandbox.md): opaque origin, no same-origin access, strict CSP, typed messages, and no evaluation in the parent app.
- **Read-only current file:** full context increases how much user-authored code reaches the provider, but it does not give the model or interactive example write access. The UI must not imply that citations or explanations are private from the configured provider.
- **Links and sources:** citation destinations are displayed as links, not executed as code. Engineering must preserve safe text rendering and decide how approved theory sources are acquired without weakening the network or content trust boundaries.
- **Core promises unchanged:** uploads remain temporary; the AI-provider key stays with the local API and out of the browser and logs; every untrusted pattern and interactive example runs only in the opaque-origin sandbox.

## Decisions made

- **Operator, 2026-12-04:** AI Chat's purpose is an educational playground.
- **Operator, 2026-12-04:** the agent no longer edits the current file directly.
- **Operator, 2026-12-04:** teaching uses strong citations when available, but the absence of one must not prevent a clear explanation. Interactive examples remain editable, playable, and loopable.
- **Operator, 2026-12-04:** explanations cover how examples work, what they accomplish, and the music theory behind them, while following Streusel's formatting rules.
- **Operator, 2026-12-04:** the agent has the full current file as context.
- **Operator, 2026-12-04:** examples relate to the user's track and use its elements. Location-specific questions, including a measure before a drop, are answered from the track's actual material.
- **Operator, 2026-12-04:** the agent's goal is never copy-paste-ready snippets. Interactive code demonstrates an idea; explanations teach the user how to make their own changes.
- **Product decision:** examples remain isolated, with no Copy, Insert, or Apply action now or as an assumed follow-up.
- **Carried constraints:** Anthropic through the local API, memory-only conversation, read-only tools, no auto-play, no audio access, and opaque-origin execution.

## Decisions for engineering and product before implementation

- If additional music-theory sources are added, select and approve them with licensing, versioning, and removal/update policy. The existing Strudel docs remain the preferred syntax source.
- Define how citations are validated when present and how unavailable sources are omitted without blocking the explanation or producing fabricated fallback citations.
- Design example execution and loop coordination so it preserves the existing opaque-origin boundary and one-sound-at-a-time behavior.
- Determine how measure, section, and named-part references are mapped to the file's structure while preserving the requirement to report uncertainty instead of inventing a location.
- Define the bounded representation of edited example state in follow-up turns while meeting the product requirement that the agent can discuss what the user edited.
- Replace edit-oriented prompt/eval contracts without changing the local API's key, logging, or retention boundaries. Any API-contract change is an engineering decision and must be documented separately.

## Open product questions

1. Should product approve an additional music-theory source set to improve citation coverage, or rely on citations opportunistically?
2. Should the playground offer optional structured lessons later, or remain entirely question-led?

## Risks

- Citations can be plausible but wrong, stale, or unrelated to the adjacent claim; optional citations still need a higher bar than link-shaped output.
- Full-file context plus edited examples can increase provider cost and may hit request limits on large files.
- A teaching example can drift too far toward either extreme: too generic to illuminate the user's track, or so complete that it looks like paste-ready replacement code.
- Multiple playable examples can create confusing audio ownership unless Play, Stop, Loop, and current-track playback coordinate clearly.
- Replacing direct edits may frustrate users who relied on the agent as an automation tool; the UI must state the educational purpose plainly.

## Related constraints

- [Architecture § AI features and running untrusted code](../../../system-docs/engineering/architecture.md)
- [Stack § AI provider access](../../../system-docs/engineering/stack.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
- [Streusel code standard](../code-standard/README.md)
- [Server-managed Create AI](../server-managed-create-ai/README.md)

