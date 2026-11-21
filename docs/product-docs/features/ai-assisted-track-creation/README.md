# AI-assisted track creation with a user-provided key

**Issue:** [#8](https://github.com/wygarner/streusel/issues/8)  
**Status:** Implemented (PR for #8). The one-shot *Write with AI* form was replaced by the Create chat in #46; see [Create workspace § Chat tab](../create-workspace/README.md#chat-tab). The key, privacy and sandbox rules below still apply. Live eval runs once the `ANTHROPIC_API_KEY` CI secret is added

> **Superseded in part (implemented, [#57](https://github.com/wygarner/streusel/issues/57)):** the browser-held key (entry, clearing, storage) and the browser-to-provider path described below no longer exist. One operator-managed key on the local Streusel API serves every AI request, and Streusel is localhost-only with no authentication. [Server-managed Create AI](../server-managed-create-ai/README.md) is the source of truth for the key, the request path and the privacy boundary; the rest of this document is historical.

## User problem and outcome

A user wants help drafting a new Strudel pattern or revising the pattern they are editing, without giving Streusel custody of an AI-provider key or prompt. The result should appear progressively in the editor and remain subject to the same sandbox boundary as any other untrusted pattern.

The target user is the person operating Streusel in their own browser. This is not an accounts, billing, prompt-history, or server-side AI feature.

## Product behavior

- The user may enter an Anthropic API key in a dedicated settings control, remove it with a clear-key control, and use it for AI generation from that browser.
- The key stays in the parent app's browser local storage and is sent directly from the browser to the provider. It is never included in a request to the Streusel API, written to server-side storage, logged, or shared with the player iframe.
- The user can choose **new track from prompt** or **edit current pattern**. Editing sends the current editor source as context to the provider; neither prompts nor completions are sent to Streusel's server.
- Generated source streams into the editor, where the user can inspect and edit it. It is not auto-published, saved on the server, or granted special trust.
- Generated source runs only through the opaque-origin player. It must not be evaluated in the parent app or receive the user's key through `postMessage` or another channel.
- Versioned, repository-held prompt instructions guide the provider toward valid Strudel code, appropriate tempo, and requested instruments. They do not contain user data or credentials.
- A non-blocking CI evaluation reports whether fixture outputs parse, evaluate headlessly, schedule events over eight cycles, and meet fixture tempo/instrument constraints. The report aids quality monitoring but does not make AI availability a merge gate.

## Non-goals

- Provider-neutral support, provider account management, server-side proxying, key recovery, billing, or storing user prompts/completions.
- Guaranteed musical quality, copyright clearance, or a guarantee that generated code is safe to run outside the player sandbox.
- Changing the conversion workflow, public sharing policy, or player isolation model.

## Acceptance criteria

1. A user can add, clear, and use an Anthropic key in the browser for both new-pattern and edit-current-pattern generation.
2. Tests show the key does not appear in any request to the Streusel API or in any message sent to the player.
3. User prompts and streamed completions have no Streusel server path or server logs.
4. The editor visibly receives streamed generated source, which the user can revise before playing.
5. Generated source is evaluated only by the existing opaque-origin player boundary.
6. Versioned prompt fixtures have a non-blocking CI evaluation that reports parsing, headless execution, event presence over eight cycles, and requested tempo/instrument constraints.

## Privacy and security

The user's provider key, prompt, and completion are sensitive browser-side data. Streusel must never send them to its API, persist them server-side, include them in logs, expose them to the sandbox, or include them in telemetry. The provider call is a direct browser-to-provider relationship. AI output is untrusted code and inherits the player sandbox requirements: opaque origin, no same-origin access, strict CSP, and typed messages only.

## Decisions and assumptions

- **Decision:** Anthropic is the v1 provider. Supporting another provider is a future product request, not an implicit extension of this work.
- **Decision:** Streaming output appears in the editor but does not play automatically; the user retains the playback action.
- **Decision:** Prompts and completions have no Streusel-managed history or cross-device synchronization. This avoids creating a new retention promise.
- **Assumption:** The web-app player boundary (Issue #7) and headless evaluator (Issue #6) are available before the respective UI and CI paths complete.
- **Engineering decision:** Provider SDK/request mechanics, prompt wording, fixture selection, browser error states, secret handling in CI, and CI wiring are engineering details that must preserve these privacy and execution boundaries.

## Risks

- Direct browser access can be limited by provider policy, CORS behavior, or provider-key configuration.
- AI output can be malformed or musically unsuitable; the user must be able to inspect it and it remains sandboxed.
- A browser-side key is exposed to any code that gains parent-app access, making sandbox containment and dependency hygiene critical.
- Non-deterministic provider output can make quality metrics noisy; evaluation reports must be read as signal, not a release guarantee.

## Related constraints

- [Architecture: user-provided keys and untrusted-pattern sandbox](../../../system-docs/engineering/architecture.md)
- [Stack: chosen provider access and prompt/eval package direction](../../../system-docs/engineering/stack.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
