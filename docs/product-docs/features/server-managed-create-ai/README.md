# Server-managed Create AI for localhost Streusel

> **Status:** Implemented ([#57](https://github.com/wygarner/streusel/issues/57): PRs #60, #62 and the localhost-only PR).
> **Supersedes:** the browser-held, bring-your-own-key behavior in [AI-assisted track creation](../ai-assisted-track-creation/README.md), [Create workspace](../create-workspace/README.md), and [Create Agent](../create-agent/README.md).

## User problem and intended outcome

Streusel is an open-source application that an operator forks and runs on their own machine. Asking the operator to paste an Anthropic key into every browser is unnecessary and leaves a long-lived secret in browser storage.

The operator should configure one Anthropic key in the local server environment. Create AI should then work without a key-entry screen. The key stays on the machine running Streusel and is never delivered to browser JavaScript.

## Target user and deployment boundary

The target is the single operator running their own Streusel fork locally.

- Streusel is strictly localhost-only. It is not a hosted service and is not designed for access from another machine or over a public tunnel.
- There are no accounts, users, login flow, or application authentication.
- One operator-managed Anthropic key serves all Create AI requests made through that local instance.
- A fork does not ship with a key. Its operator supplies their own key through a server-only environment variable.

Engineering must preserve the localhost boundary. The exact bind-address enforcement, request path, streaming protocol, and defense-in-depth controls are engineering decisions.

## User-facing behavior

- Create's Chat is available when the local server has a valid Anthropic key configured.
- The browser has no key-entry, save-key, or clear-key control and stores no AI-provider key.
- When no key is configured, Chat explains that the operator must configure the server environment and restart Streusel. It never asks the user to paste a key into the browser.
- A chat turn, including its prompt, current code, prior in-memory conversation, and agent tool context, is sent to the local Streusel API. The API calls Anthropic with the operator-managed key and streams the result back.
- Existing Create behavior remains: the conversation is in memory only; AI changes are one undo step; Stop and Revert work; AI output never plays automatically; generated code remains untrusted and runs only in the opaque-origin player after the operator presses Play.
- Provider authentication, rate-limit, connection, abort, and general failures remain understandable without exposing provider response bodies or credentials.

## Scope

- One server-only Anthropic credential supplied by the operator through the local server environment.
- A local server path for Create chat and agent turns, including streaming responses and tool-enabled turns.
- Removal of browser AI-key entry and browser persistence.
- Configuration guidance for fork operators that uses placeholders only and never includes a real credential.
- Updates to privacy language so it accurately states that AI content transits the local Streusel process but is not retained.

## Non-goals

- Accounts, authentication, multiple users, per-user credentials, key selection, or a key-management UI.
- A network-accessible, hosted, tunneled, or multi-machine deployment.
- Streusel-provided Anthropic credentials, billing, usage resale, or a shared project-operated AI service.
- Persisted chat history, prompt analytics, request replay, or server-side storage of prompts, code context, tool inputs/results, or completions.
- Provider choice or support for providers other than Anthropic.
- Changing the player sandbox, automatic playback rules, uploaded-audio lifecycle, conversion behavior, or saved-file privacy rules.

## Acceptance criteria

1. A fresh fork contains no Anthropic credential. After the operator configures the documented server-only environment variable and restarts the local stack, Create Chat works without browser key entry.
2. The Anthropic key is never sent to the browser, included in HTML or JavaScript bundles, returned by any API or health response, placed in a URL, stored in browser storage, written to a file by Streusel, or exposed to the player.
3. With no key configured, Create shows a configuration-required state and makes no provider request. A real or example key is never rendered.
4. Chat and agent turns go browser → local Streusel API → Anthropic and stream back through the local API. Direct browser-to-Anthropic requests stop.
5. Prompts, conversation messages, current code, track/pattern/import names or contents, tool inputs/results, and completions exist server-side only for the active request. They are not persisted, logged, measured as labels, returned in errors, or included in telemetry.
6. Logs for AI requests contain only safe operational fields approved by engineering, such as a generated request ID, normalized outcome, duration, and aggregate token counts when the provider supplies them. Logs never contain credentials or user content.
7. Stop cancels the active provider request and restores the editor to its pre-turn state. A failed request leaves the file unchanged and preserves the existing user-facing error categories.
8. AI output never starts playback. It can execute only through the existing opaque-origin player after an explicit Play action.
9. The documented and enforced deployment boundary is localhost. No feature documentation instructs operators to expose the AI route through ngrok, a public hostname, or another network interface.
10. Existing audio deletion guarantees and the player-sandbox isolation tests remain unchanged and passing.

## Privacy and security implications

This change deliberately revises the earlier promise that Streusel's server never receives an AI-provider key or AI content.

- The key is held by the local Streusel server process and sent only from that process to Anthropic. It is never available to browser code or the player.
- AI prompts, code context, conversation history for the active page, agent tool inputs/results, and completions transit the local server process. They are sensitive user content and must remain memory-only for the active request.
- Anthropic still receives the content needed for the turn. The UI and operator documentation must not imply that local proxying keeps that content from Anthropic.
- Localhost-only operation is part of the privacy and spend boundary. Exposing the server would create an unauthenticated route that can spend the operator's credits and submit local content.
- Provider errors can echo request details. Engineering must sanitize them before display or logging.
- The uploaded-audio and opaque-origin sandbox promises do not change.

## Decisions and assumptions

- **Decision (operator, 2026-11-20):** Streusel is an open-source project that operators fork and run strictly on localhost.
- **Decision (operator, 2026-11-20):** each local instance has one operator-managed Anthropic key supplied as a server-only environment variable.
- **Decision (operator, 2026-11-20):** there are no users, accounts, or authentication.
- **Decision:** browser key entry and browser key storage are removed; the local API becomes the only path to Anthropic.
- **Decision:** AI content may transit the local server for the active request but is never retained or logged.
- **Carried forward:** Anthropic only, memory-only chat, no automatic playback, direct editor application with undo, and opaque-origin execution.
- **Assumption:** one operator controls both the local server environment and the browser using it.
- **For engineering:** API shape, streaming transport, cancellation propagation, provider SDK placement, configuration validation, safe log fields, request limits, localhost enforcement, and rollout sequencing.

## Open product decisions

None block engineering planning.

## Risks

- A misconfigured bind address could expose an unauthenticated spending endpoint beyond localhost.
- Provider requests now pass through code that could accidentally log or retain sensitive content.
- One key means all local AI activity shares one provider quota and failure state.
- Operators may confuse “local server” with “provider-private”; Anthropic still receives each turn's content.
- Existing and in-flight Create Agent work assumes browser-direct provider calls and will need coordinated contract changes.

## Related documentation

- [Issue #57](https://github.com/wygarner/streusel/issues/57)
- [AI-assisted track creation](../ai-assisted-track-creation/README.md)
- [Create workspace](../create-workspace/README.md)
- [Create Agent](../create-agent/README.md)
- [Architecture](../../../system-docs/engineering/architecture.md)
- [Stack](../../../system-docs/engineering/stack.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
- [Player sandbox](../../../system-docs/engineering/player-sandbox.md)
