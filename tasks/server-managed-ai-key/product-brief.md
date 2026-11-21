---
title: Server-managed Create AI key for localhost Streusel
type: enhancement
issue: 57
status: ready-for-engineering-planning
---

# Product brief: server-managed Create AI key

Durable product document: [Server-managed Create AI](../../docs/product-docs/features/server-managed-create-ai/README.md). It is the source of truth; this brief summarizes the implementation handoff.

## Problem and intended outcome

Streusel is an open-source application run by one operator on localhost. Requiring that operator to enter and retain an Anthropic key in browser storage is unnecessary. The operator should configure one server-only key in their local environment, and Create AI should work without exposing the credential to browser code.

## Scope

- One operator-managed Anthropic credential per local Streusel instance, supplied through a server-only environment variable.
- Create chat and agent turns use the local Streusel API as their only Anthropic path, including streaming and cancellation.
- Remove browser key entry, clearing, storage, and direct browser-to-Anthropic traffic.
- Show a configuration-required state when the server has no key.
- Keep prompts, code context, conversations, tool inputs/results, and completions memory-only for the active request and out of logs.
- Update product, architecture, stack, configuration/privacy, operator setup, and package-local documentation to reflect localhost-only operation and the new trust boundary.

## Non-goals

- Accounts, authentication, multiple users, per-user keys, or a key-management UI.
- Hosted, public, tunneled, or network-accessible operation.
- A project-supplied key, billing, usage resale, multiple AI providers, or stored chat history.
- Changes to audio conversion or deletion, saved-file privacy, automatic playback, or the player sandbox.

## User-visible requirements and acceptance criteria

1. With the server key configured, Create Chat works without asking for a browser key.
2. Without it, Chat tells the operator to configure the local server and makes no provider call.
3. The credential never reaches the browser, bundle, API responses, health responses, URLs, logs, storage, errors, or player.
4. AI requests stream browser → local API → Anthropic and back; direct browser-provider requests are removed.
5. Sensitive AI content is used only for the active request and is not persisted, logged, placed in metrics labels, or included in errors.
6. Stop, Revert, undo, memory-only conversation behavior, error categories, and explicit playback continue to work.
7. AI output remains untrusted and executes only in the opaque-origin player.
8. Documentation and enforcement keep the application localhost-only and do not offer an unauthenticated public deployment path.
9. Uploaded-audio deletion and sandbox-isolation guarantees remain unchanged.

The complete acceptance criteria are in the [durable product document](../../docs/product-docs/features/server-managed-create-ai/README.md#acceptance-criteria).

## Links and constraints

- Product doc: [Server-managed Create AI](../../docs/product-docs/features/server-managed-create-ai/README.md)
- Issue: [#57](https://github.com/wygarner/streusel/issues/57)
- Superseded AI behavior: [AI-assisted track creation](../../docs/product-docs/features/ai-assisted-track-creation/README.md)
- Create UI: [Create workspace](../../docs/product-docs/features/create-workspace/README.md)
- In-flight agent work: [Create Agent](../../docs/product-docs/features/create-agent/README.md), Issue [#54](https://github.com/wygarner/streusel/issues/54)
- [Architecture](../../docs/system-docs/engineering/architecture.md)
- [Stack](../../docs/system-docs/engineering/stack.md)
- [Configuration and secrets](../../docs/system-docs/security/configuration-and-secrets.md)
- [Player sandbox](../../docs/system-docs/engineering/player-sandbox.md)

## Assumptions and decisions already made

- Streusel is strictly localhost-only and run by one operator from their own fork.
- There are no accounts, users, login, or application authentication.
- One server-only Anthropic key serves the local instance.
- The browser never receives or stores the key; the local API is the only provider path.
- AI content may transit the local API for the active request but is never retained or logged.
- Anthropic-only, memory-only chat, no auto-play, undo/Revert/Stop, and the opaque-origin player remain.
- Hosted-era product docs (deployment and release, saved tracks, side navigation, web app, Strudel sound parity) are reconciled with this decision: the hosted instance, ngrok/OAuth edge and optional operator token are retired, and saved-track backups are the operator's responsibility. This covers the documentation part of acceptance criterion 9 in the durable product document.
- Engineering owns the API contract, streaming and cancellation mechanics, safe logging schema, configuration validation, localhost enforcement, request limits, and rollout sequencing.

## Open questions

None block planning.

## Risks

- Incorrect network binding could expose unauthenticated provider spending.
- Proxy code could accidentally log or retain credentials or user content.
- A single credential creates one shared quota and failure point.
- “Local” may be mistaken for “not sent to Anthropic”; operator-facing language must remain accurate.
- Issue #54 work assumes browser-direct calls and may need to be rebased or sequenced after this change.

## Source request

The operator requested that Create AI use one operator-managed, server-only Anthropic environment variable. They clarified that Streusel will be open source, each operator will run their own fork strictly on localhost, and the product has no users or authentication. This brief contains no credential or sensitive content.
