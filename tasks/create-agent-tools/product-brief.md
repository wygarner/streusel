---
title: Create Agent — read-only tools, Markdown prompts, music-theory and Strudel expertise
type: enhancement
issue: 54
status: ready-for-engineering-planning
---

> **Dependency update:** [Issue #57](https://github.com/wygarner/streusel/issues/57) supersedes the browser-held key and direct provider path assumed below. The agent tools and prompt requirements remain, but provider turns must follow the [server-managed Create AI product document](../../docs/product-docs/features/server-managed-create-ai/README.md). Engineering must coordinate sequencing with #57.

# Product brief: Create Agent tools and prompts

Durable product doc: [docs/product-docs/features/create-agent/README.md](../../docs/product-docs/features/create-agent/README.md). The doc is the source of truth; this brief summarizes it for planning.

## Problem and intended outcome

The Create chat agent (#46) sees only the conversation and the open file. It knows 27 sounds, can't see the user's saved material, can't look up Strudel functions, and has never seen example Strudel tracks. Its prompt bans `.bank()`, which the Sounds tab inserts. Its prompts are TypeScript strings that are hard to review.

**Outcome:**

- The agent has **read-only tools** for Sounds, Tracks, Patterns, Imports, the Strudel docs and example tracks.
- Its prompt teaches **chords and harmony, melody, drum patterns, Strudel, and how to use the documentation**.
- **Prompts live as Markdown** that people can read.

## Scope

- Six read-only tools, each able to list or search, then read one item:
  - Sounds (the #41 catalogue);
  - Tracks;
  - Patterns;
  - Imports;
  - Strudel docs: the documentation, workshop examples and API reference, as a bundled snapshot at the player's Strudel version (AGPL-3.0, credited);
  - Examples: [eefano/strudel-songs-collection](https://github.com/eefano/strudel-songs-collection), fetched from a pinned commit, never rehosted.
- The agent can make several lookups in one reply, within a limit, and then edits the open file as today: one undo step, with Revert and Stop.
- A visible activity line in the reply for each lookup.
- A new prompt version in Markdown:
  - reply rules;
  - code rules that allow `.bank()` and catalogue sounds and keep existing sounds;
  - chords and harmony, melody, and drum patterns by genre (the full list is in the product doc § Expertise);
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
- Open-web search, or any source other than the four content sources.
- Copying the songs collection into Streusel, or loading its external samples.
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
7. **Privacy.** The Streusel API receives only the requests the panel tabs already make, and searching happens in the browser. No conversation text, reply, tool input or tool result reaches the API, logs, browser storage or the player. Lookups contact only the Streusel API, Anthropic, and the songs collection's pinned commit on `raw.githubusercontent.com`, with pinned file paths only.
8. Prompts are versioned Markdown files, and the eval uses the same requests as the app.
9. The eval adds fixtures for:
   - a catalogue sound or bank;
   - reusing code from a track or pattern;
   - a docs question;
   - adapting a song from the collection, with a credit and catalogue sounds only;
   - harmony (notes in the key);
   - melody (in key, at least 4 pitches);
   - drums (genre-defining hit positions);
   - keeping existing sounds.

   It runs live in CI and reports the old and new versions separately.
10. The docs snapshot records its source and version, and is credited. The songs collection is listed in the third-party notice ("none declared" license, pinned commit). No song is stored in the repo, bundle, fixtures, server or browser storage.
11. Adapted songs are credited in the reply and with a comment in the file, and use only catalogue sounds. A failed song fetch doesn't fail the turn.

## Links

- Product doc: [docs/product-docs/features/create-agent/README.md](../../docs/product-docs/features/create-agent/README.md)
- Chat behavior this extends: [create-workspace § Chat tab](../../docs/product-docs/features/create-workspace/README.md#chat-tab)
- [architecture.md § AI features](../../docs/system-docs/engineering/architecture.md), [stack.md § AI provider access](../../docs/system-docs/engineering/stack.md), [configuration-and-secrets.md § Browser storage](../../docs/system-docs/security/configuration-and-secrets.md), [player-sandbox.md](../../docs/system-docs/engineering/player-sandbox.md)
- [packages/prompts/README.md](../../packages/prompts/README.md)

## Assumptions

- The tools are read-only, and the agent still edits only the open file.
- Lookups are shown in the reply but not approved one by one.
- Each reply has a lookup limit, set by engineering.
- Replies stay short by default. The agent teaches theory when asked.

## Decisions already made

- **Operator, 2026-11-20:**
  - add tools for Sounds, Tracks, Patterns, Imports, the Strudel docs and examples. This supersedes the #46 non-goal.
  - store prompts in Markdown.
  - add music theory, Strudel expertise and documentation expertise to the prompt. Music theory explicitly covers chords and harmony, melody, and drum patterns (operator, 2026-11-20).
  - docs and examples come from the Strudel documentation, its workshop examples, the Strudel API reference, and eefano/strudel-songs-collection.
- **Product, applying the #41 precedent:** the unlicensed songs collection is fetched from its pinned commit and never rehosted. Adapted code is credited and rewritten with catalogue sounds. The AGPL docs are bundled.
- **Carried forward:** Anthropic only, key in the browser, no stored chat, no auto-play, direct apply with undo.
- **For engineering:**
  - the tool loop and streaming;
  - tool schemas and result sizes;
  - search and chunking;
  - the lookup limit;
  - Markdown loading and bundling, and what happens to v1 and v2;
  - producing and refreshing the docs snapshot;
  - where the songs fetch runs, and the CSP change it needs (the app doesn't reach `raw.githubusercontent.com` today);
  - the context budget;
  - updates to the system docs.

## Open questions

1. A setting to stop the agent reading saved Tracks, Patterns and Imports?
2. Include the editor selection as context in this round?
3. Ask eefano for an explicit license or permission before shipping?

## Risks

- More user code is sent to Anthropic, and each turn costs more on the user's key.
- A longer prompt may be slower without being better. Measure it with the eval.
- Prompt injection through saved files, docs or examples. Mitigated by read-only tools and undo.
- The songs collection is unlicensed and many songs arrange copyrighted music. Mitigated by never rehosting, credits, and files staying private by default.
- Songs load samples the player blocks, so they must be adapted. Covered by an eval fixture.
- The remote repository can change or vanish. Mitigated by the pinned commit and failure-tolerant lookups.

## Source request (summary)

After reviewing the Create Agent, the operator asked for three things:

1. Prompts stored as Markdown so people can read them.
2. Agent tools to explore Sounds, Tracks, Patterns and Imports, reference the Strudel documentation, and view examples of Strudel tracks. A follow-up named the sources: the Strudel documentation, its workshop examples, the API reference, and eefano/strudel-songs-collection.
3. A prompt with music-theory teaching, Strudel expertise and documentation expertise.
