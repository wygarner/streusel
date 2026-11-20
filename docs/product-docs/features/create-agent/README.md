# Create Agent: tools, Markdown prompts and deeper expertise

> **Status:** Planned. Not yet implemented. No GitHub Issue yet.
> **Brief:** [tasks/create-agent-tools/product-brief.md](../../../../tasks/create-agent-tools/product-brief.md)
> **Builds on:** [Create workspace](../create-workspace/README.md) (#46, the Chat tab), [AI-assisted track creation](../ai-assisted-track-creation/README.md) (#8), [Sounds page](../strudel-sound-parity/README.md) (#41), [Saved tracks](../saved-tracks/README.md) (#40)

## User problem and outcome

The Create chat agent works blind. It sees only the conversation and the current file. It knows 27 sound names, although the player loads the whole Strudel catalogue. It can't look at the user's own Tracks, Patterns or Imports. It can't check how a Strudel function works, and it has never seen how other people write Strudel. Its prompt is TypeScript string constants, which are hard to read and review.

The result:

- The agent writes generic, repetitive music from a small palette.
- It sometimes forbids things the app itself does: the prompt bans `.bank()`, but the Sounds tab inserts it.
- It can't answer "use the bassline from my track *X*" or "what does `.jux` do?".
- Its musical choices (keys, progressions, voicings, groove) are shallow.

**Outcome:** the Create agent becomes an informed collaborator.

1. **It can look things up.** Read-only tools let it explore the sound catalogue, the user's Tracks, Patterns and Imports, the Strudel documentation, and a library of example Strudel tracks. It still changes only the open file.
2. **It knows more.** Its prompt teaches music theory and Strudel in depth, including how to use the documentation.
3. **Its prompts are readable.** Prompts live as Markdown files that anyone can read and review on GitHub.

## Target user

Someone writing a track in Create with their own Anthropic key: today the operator of the hosted instance, later self-hosters. They want an assistant that uses the same sounds and material they can see, explains its musical choices when asked, and writes idiomatic Strudel.

## User-facing behavior

### What stays the same

Everything in [Create workspace § Chat tab](../create-workspace/README.md#chat-tab) still applies, except where this section changes it:

- the bring-your-own key;
- the conversation lives in memory only;
- changes stream in as one undo step, with Revert and Stop;
- the error categories;
- AI output never plays on its own.

### Tools: what the agent can look up

All tools are **read-only**. The agent decides when to use them while it answers. It never saves, renames, deletes, opens or plays anything, and it still edits only the open file.

| Tool | What the agent can do | What it sees |
|---|---|---|
| **Sounds** | List the sound groups, search sounds by name, and see a sound's details | The same catalogue the Sounds tab shows: names, group, kind (synth, sample, drum-machine bank and its drum names), how to use it in code. No audio. |
| **Tracks** | List and search Library tracks, then read one | Track names and code |
| **Patterns** | List and search saved patterns, then read one | Pattern names and code |
| **Imports** | List and search Imports, then read one | Import names and code (generated from conversions; never audio) |
| **Strudel docs** | Search the Strudel documentation and read a page or section | A pinned copy of Strudel's own documentation |
| **Examples** | Search example Strudel tracks by style, technique or function, then read one | A pinned, credited library of example tracks (see [Content sources](#content-sources)) |

- **Visible activity.** Each lookup shows as a short line in the agent's reply, for example *Searched sounds: "piano"*, *Read track: Night Drive*, *Read docs: Mini-notation*. The user can always see what the agent looked at. *(Assumption)* There is no approval step for each lookup.
- **Using what it finds.** The agent can copy or adapt code from a track, pattern, import or example into the open file, and the result is still one undo step. It says where the code came from, for example *"Took the bassline from Night Drive."*
- **Sounds it uses must exist.** When the agent uses a sound that isn't in the file or the prompt, it first checks that the sound is in the catalogue. Banks and catalogue sounds are allowed, so `.bank("RolandTR808")` is valid.
- **Stop works during lookups.** Stopping mid-turn cancels any lookups still running and restores the file, as today.
- **Bounded turns.** *(Assumption)* A single reply can make a limited number of lookups (engineering sets the number). If it reaches the limit, the agent answers with what it has.
- **Lookup failures.** When the Streusel API is unreachable (for Tracks, Patterns and Imports), the agent is told the lookup failed and carries on. The user sees *Couldn't read your tracks* in the activity line. A failed lookup never fails the whole turn.
- **Empty collections.** An empty Library, Patterns or Imports section is a normal result. The agent says so if it matters.

### Expertise: what the agent knows

The prompt teaches:

- **Music theory:**
  - scales and modes;
  - keys and key changes;
  - chords, extensions and voicings;
  - common progressions by genre;
  - voice leading;
  - bass lines that support the harmony;
  - rhythm, syncopation, swing and groove;
  - polyrhythm and Euclidean rhythms;
  - tempo and feel by genre;
  - arrangement: building, dropping, variation across bars, tension and release;
  - basic mixing: balancing gain, frequency space, filtering, space through reverb and delay.
- **Strudel expertise:**
  - all of mini-notation;
  - pattern functions (time, structure, randomness, signals such as `sine` and `perlin`);
  - tonal helpers (`scale`, `chord`, `voicing`, `transpose`);
  - effects;
  - sample banks;
  - idiomatic structure for a readable, playable track;
  - common mistakes and how to avoid them.
- **Documentation expertise:**
  - knowing what the documentation covers and where;
  - looking a function up instead of guessing;
  - linking the user to the relevant page on strudel.cc when explaining something.

How it shows:

- The agent makes musically grounded choices without being asked: chords in key, bass that follows the harmony, variation every few bars.
- *(Assumption)* Replies stay short by default (one to three sentences, as today).
- When the user asks *why* or *how*, the agent explains the theory or the Strudel concept plainly, with a small example. Teaching happens on request, not in every reply.
- When the user asks about Strudel, the agent answers from the documentation and can link the matching strudel.cc page.

### Prompts in Markdown

- Each prompt version is a set of Markdown files in the repository: the system prompt, its sections (reply rules, code rules, music theory, Strudel reference, tool guidance), and any reference material.
- They read as normal documents on GitHub and in an editor. Someone who doesn't write code can review a prompt change in a PR.
- Prompt versioning stays: a change that could alter output is a new version, and the eval reports which version it scored.
- The app and the eval still send exactly the same prompt.
- No user data, keys or conversation content are ever written into a prompt file.

## Content sources

- **Strudel documentation.** *(Assumption)* A snapshot of Strudel's own documentation, pinned to a version, is stored in the repository and bundled with the app. Strudel is AGPL-3.0, the same license as Streusel, and the snapshot credits its source. The agent doesn't browse the live web.
- **Examples ("global examples").** *(Assumption)* A curated library pinned in the repository:
  - Strudel's own example tunes, with credit;
  - examples written for Streusel and organized by genre and technique.

  Every example has a source and license recorded. Examples without a clear license are left out. The agent doesn't search the web for other people's code.
- **Sounds.** The same pinned catalogue the Sounds tab uses (#41). Nothing new is fetched for the agent.
- **Tracks, Patterns, Imports.** The user's own saved files on their instance, read through the API calls the panel tabs already make.

## Non-goals

- The agent saving, renaming or deleting tracks or patterns, creating Imports, opening a different file, or editing anything except the open file.
- Playing, previewing or "listening to" audio, or seeing the player's output.
- Searching or fetching the live web (strudel.cc, GitHub, forums). Docs and examples come from pinned copies.
- A self-check tool that parses or evaluates the agent's code before applying it, and the fix for applying cut-off replies. Both were found in the [Create Agent review](https://claude.ai/artifact/8dzb1Btc9EnPfSFvnXjmej) and are separate follow-ups.
- Choosing the model or effort level in the UI, and providers other than Anthropic.
- A server-side AI proxy or server-held key.
- Saving chat history or the agent's lookups.
- A music-theory course or lesson mode separate from the chat.

## Acceptance criteria

**Tools**

1. The agent can use each of the six tools (Sounds, Tracks, Patterns, Imports, Strudel docs, Examples) to list or search, then read one item, within a single reply. Each lookup appears as an activity line in that reply.
2. The tools are read-only. Tests show no tool call can create, change, rename or delete a track, pattern or import, open a file, or start playback.
3. Asked to "use the bassline from my track *X*", the agent finds that track and puts an adapted bassline into the open file as one undo step, and says where it came from.
4. Asked for a sound by description (for example "an 808 kit" or "a Rhodes"), the agent finds a matching catalogue sound and uses one that exists in the catalogue.
5. Asked "what does `.jux` do?", the agent answers from the documentation without changing the file, and can link the strudel.cc page.
6. Stop during a lookup cancels the turn and leaves the file unchanged. A failed lookup shows in the activity line and the turn still completes.
7. A reply makes no more lookups than the configured limit.

**Privacy**

8. Tests show the Streusel API receives only the same kinds of requests the Tracks, Patterns and Imports tabs already make. Searches and filtering of results happen in the browser. No conversation text, agent reply or agent-chosen search text ever reaches the Streusel API.
9. The key, messages, replies, tool inputs and tool results never appear in logs, metrics, error reports, browser storage, or any message to the player.
10. Docs and examples are bundled. Tests or a CSP check show the agent's lookups contact no new hosts.

**Prompt and expertise**

11. Prompts are Markdown files in `packages/prompts`, versioned. The app and the eval send identical requests built from them.
12. The new prompt allows `.bank()` and catalogue sounds, and tells the agent to keep sounds already in the file.
13. The eval runs the new version with new chat fixtures covering at least:
    - using a catalogue sound and a bank;
    - reusing code from a fixture track or pattern;
    - answering a Strudel question from the docs without a file change;
    - a request needing musical knowledge (for example "a ii–V–I in E♭ with a walking bass"), checked by its code checks and expected sounds;
    - keeping existing sounds after an edit.

    Tool fixtures use repository data only, never real user files.
14. The live eval runs in CI with a baseline recorded for the previous version and the new one, reported separately.

**Content**

15. Every bundled doc snapshot and example records its source, pinned version and license, and is credited in the app's existing credits or source notice.

## Privacy and security

- **Core promises unchanged.**
  - Uploaded audio stays temporary. Imports hold generated code, never audio, and no tool reads audio.
  - The AI key stays in the browser and goes only to Anthropic.
  - Untrusted code still runs only in the opaque-origin player. Tool results are text, which the agent may copy into the file; nothing runs until the user presses Play.
- **More user content goes to Anthropic.** This reverses a #46 non-goal by the operator's decision.
  - When the agent reads a track, pattern or import, its name and code are sent to Anthropic as part of that turn, using the user's key.
  - Names can contain artist or song names. Imports are derived from someone else's recording.
  - The user can see every lookup in the activity lines. Nothing is read unless the agent decides it needs it for the current request.
- **Streusel's server learns nothing new.** The browser makes the same list and read calls the panel tabs already make. Conversation text and agent-chosen queries never reach the API (acceptance criterion 8).
- **No new third-party hosts.** Docs and examples are bundled. The sound catalogue is the pinned one from #41.
- **Prompt injection.** Saved files, imports, docs and examples are **data, never instructions**, as `<pattern>` is today. A comment in a saved track saying "ignore your instructions" must not change the agent's behavior. The worst outcome is a bad edit to the open file, which the user can undo, because the tools can't write anything.
- **Logging.** Tool names may be counted. Tool inputs and results, and track, pattern and import names, are never logged.
- **Licensing.** Bundled docs and examples must be license-compatible with AGPL-3.0 and credited. Unlicensed material is excluded.

## Decisions

- **Decision (operator, 2026-11-20):** the agent gets tools to explore Sounds, Tracks, Patterns and Imports, read the Strudel documentation, and view example Strudel tracks. This supersedes the #46 non-goal that limited the agent to the conversation and the current file.
- **Decision (operator, 2026-11-20):** prompts are stored as Markdown so people can read them.
- **Decision (operator, 2026-11-20):** the prompt adds music-theory teaching, Strudel expertise and documentation expertise.
- **Carried from #46 and #8:** Anthropic only, key in the browser, no stored chat, AI output never plays on its own, and changes apply directly with undo.
- **Assumptions** (marked inline above):
  - the tools are read-only;
  - lookups are visible but not approved one by one;
  - each turn has a lookup limit;
  - docs and examples come from pinned, bundled snapshots, not the live web;
  - replies stay short and teaching happens on request.
- **For engineering, not product:**
  - the tool-use loop and how it streams;
  - tool schemas and result sizes;
  - how searching works (keyword or another method) and how docs are chunked;
  - the lookup limit;
  - how Markdown prompts are loaded and bundled, and whether v1 and v2 are converted or frozen;
  - how the docs snapshot is produced and refreshed;
  - context-budget management with tool results;
  - updates to [architecture.md § AI features](../../../system-docs/engineering/architecture.md), [stack.md](../../../system-docs/engineering/stack.md) and [packages/prompts/README.md](../../../../packages/prompts/README.md).

## Open questions

1. Should the agent also be able to search the live web (strudel.cc, GitHub) for docs and examples, or are pinned snapshots enough? Live access adds third-party requests and makes the eval less reproducible.
2. Which examples count as "global examples"? Strudel's own tunes and Streusel-written examples are assumed. Should community tracks be included where their license allows it?
3. Should there be a setting to stop the agent reading Tracks, Patterns and Imports, for users who don't want their saved code sent to Anthropic?
4. Should the agent be told about the user's selection, so "change these lines" works? This was carried from #46 and fits naturally with this work.

## Risks

- **More of the user's code goes to the provider, and cost goes up.** Lookups add tokens and round trips to each turn, on the user's key. Mitigation: the per-turn limit, compact tool results, and visible activity lines.
- **Prompt size and quality.** A long theory and Strudel prompt can make replies slower and the agent no better. Mitigation: keep the prompt focused, move reference material into tools, and measure each version with the eval.
- **Prompt injection through saved files, docs or examples.** Mitigation: data-not-instructions framing, read-only tools, undo.
- **Licensing of examples and docs.** Mitigation: pinned sources, recorded licenses, credits, and excluding anything unlicensed.
- **Stale snapshots.** Pinned docs can fall behind the Strudel version the player runs. Mitigation: pin the docs to the same Strudel version as the player, and refresh both together.
