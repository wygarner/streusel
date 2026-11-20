---
title: Create Agent — read-only tools, Markdown prompts, music-theory and Strudel expertise
type: enhancement
issue: null
status: ready-for-engineering-planning
---

# Product brief: Create Agent tools and prompts

Durable product doc: [docs/product-docs/features/create-agent/README.md](../../docs/product-docs/features/create-agent/README.md). The doc is the source of truth; this brief summarizes it for planning.

## Problem and intended outcome

The Create chat agent (#46) sees only the conversation and the open file. It knows 27 sounds, can't see the user's saved material, can't look up Strudel functions, and has never seen example Strudel tracks. Its prompt bans `.bank()`, which the Sounds tab inserts. Its prompts are TypeScript strings that are hard to review.

**Outcome:**

- The agent has **read-only tools** for Sounds, Tracks, Patterns, Imports, the Strudel docs and example tracks.
- Its prompt teaches **music theory, Strudel and how to use the documentation**.
- **Prompts live as Markdown** that people can read.

## Scope

- Six read-only tools, each able to list or search, then read one item:
  - Sounds (the #41 catalogue);
  - Tracks;
  - Patterns;
  - Imports;
  - Strudel docs (a pinned, bundled snapshot);
  - Examples (a pinned, curated, credited library).
- The agent can make several lookups in one reply, within a limit, and then edits the open file as today: one undo step, with Revert and Stop.
- A visible activity line in the reply for each lookup.
- A new prompt version in Markdown:
  - reply rules;
  - code rules that allow `.bank()` and catalogue sounds and keep existing sounds;
  - music theory;
  - Strudel expertise;
  - documentation expertise;
  - guidance on when to use each tool.
- Prompt files are Markdown. The app and the eval send identical requests.
- Eval:
  - new chat and tool fixtures that use repository data only;
  - the live eval running in CI;
  - previous and new versions reported separately.

## Non-goals

- Tools that write: save, rename, delete, create imports, open another file.
- Playing or listening to audio.
- Live web search or fetch.
- A model or effort picker, or other providers.
- A server proxy.
- Stored chat history.
- The self-check (parse before apply) tool and the cut-off-reply fix. These come from the [Create Agent review](https://claude.ai/artifact/8dzb1Btc9EnPfSFvnXjmej) and are separate follow-ups.

## Requirements and acceptance criteria

The full list is in the [product doc § Acceptance criteria](../../docs/product-docs/features/create-agent/README.md#acceptance-criteria). The main points:

1. All six tools work within a single reply, and each lookup is visible in the reply.
2. The tools are read-only, which tests prove: no writes, no file switching, no playback.
3. "Use the bassline from my track *X*" pulls code from that track into the open file as one undo step and names the source.
4. Sounds the agent requests by description resolve to catalogue sounds that exist. `.bank()` is allowed.
5. Strudel questions are answered from the docs without changing the file, with a strudel.cc link where relevant.
6. Stop mid-lookup restores the file. A failed lookup doesn't fail the turn. The per-turn lookup limit is enforced.
7. **Privacy.** The Streusel API receives only the requests the panel tabs already make, and searching happens in the browser. No conversation text, reply, tool input or tool result reaches the API, logs, browser storage or the player. The agent's lookups contact no new hosts.
8. Prompts are versioned Markdown files, and the eval uses the same requests as the app.
9. The eval adds fixtures for:
   - a catalogue sound or bank;
   - reusing code from a track or pattern;
   - a docs question;
   - a theory-driven request;
   - keeping existing sounds.

   It runs live in CI and reports the old and new versions separately.
10. Every bundled doc and example records its source, version and license, and is credited.

## Links

- Product doc: [docs/product-docs/features/create-agent/README.md](../../docs/product-docs/features/create-agent/README.md)
- Chat behavior this extends: [create-workspace § Chat tab](../../docs/product-docs/features/create-workspace/README.md#chat-tab)
- [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md), [stack.md § AI provider access](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md § Browser storage](../../docs/system-docs/security/configuration-and-secrets.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md)
- [packages/prompts/README.md](../../packages/prompts/README.md)

## Assumptions

- The tools are read-only, and the agent still edits only the open file.
- Lookups are shown in the reply but not approved one by one.
- Each reply has a lookup limit, set by engineering.
- Docs and examples come from pinned snapshots bundled with the app, not the live web. Examples are Strudel's own tunes plus examples written for Streusel, each with a license.
- Replies stay short by default. The agent teaches theory when asked.

## Decisions already made

- **Operator, 2026-11-20:**
  - add tools for Sounds, Tracks, Patterns, Imports, the Strudel docs and examples. This supersedes the #46 non-goal.
  - store prompts in Markdown.
  - add music theory, Strudel expertise and documentation expertise to the prompt.
- **Carried forward:** Anthropic only, key in the browser, no stored chat, no auto-play, direct apply with undo.
- **For engineering:**
  - the tool loop and streaming;
  - tool schemas and result sizes;
  - search and chunking;
  - the lookup limit;
  - Markdown loading and bundling, and what happens to v1 and v2;
  - producing and refreshing the docs snapshot;
  - the context budget;
  - updates to the system docs.

## Open questions

1. Live web access for docs and examples, or pinned snapshots only?
2. Which "global examples" to include: community tracks where licensed, or only Strudel's and Streusel's own?
3. A setting to stop the agent reading saved Tracks, Patterns and Imports?
4. Include the editor selection as context in this round?

## Risks

- More user code is sent to Anthropic, and each turn costs more on the user's key.
- A longer prompt may be slower without being better. Measure it with the eval.
- Prompt injection through saved files, docs or examples. Mitigated by read-only tools and undo.
- Licensing of bundled docs and examples.
- The docs snapshot can drift from the player's Strudel version.

## Source request (summary)

After reviewing the Create Agent, the operator asked for three things:

1. Prompts stored as Markdown so people can read them.
2. Agent tools to explore Sounds, Tracks, Patterns and Imports, reference the Strudel documentation, and view examples of Strudel tracks.
3. A prompt with music-theory teaching, Strudel expertise and documentation expertise.
