# Create Agent: tools, Markdown prompts and deeper expertise

> **Proposed successor (2026-12-04):** [AI Chat educational playground](educational-playground.md) redefines the agent as a music-theory and Strudel tutor with interactive snippets and strong citations when available. When implemented, it supersedes this document's direct-edit behavior; this document continues to record the implemented #54 tool and prompt work.
>
> **Status:** Implemented ([#54](https://github.com/wygarner/streusel/issues/54)): Markdown prompts (#55), the Strudel docs pack (#56), the agent loop and eval (#65), and the web client (`enhancement/54-create-agent-web`). The app uses prompt v10: it includes the [Streusel code standard](../code-standard/README.md) (#68), labelled and stricter change explanations (#180, #192), the playlist layout contract (#221), and the standard clip form (2026-12-04): clips written inline in each lane's entry, with the standard letters `x` base, `v` variation, `e` ease, `f` fade, `b` build, `d` drop, `k` break, `t` fill, and lane rows of single letters ([playlist section §5b, §5d](../create-playlist-section/README.md)). Edits keep a file's letters unless the user asks to standardize them. Task brief: [tasks/create-agent-tools/task-brief.md](../../../../tasks/create-agent-tools/task-brief.md)
> **Brief:** [tasks/create-agent-tools/product-brief.md](../../../../tasks/create-agent-tools/product-brief.md)
> **Builds on:** [Create workspace](../create-workspace/README.md) (#46, the Chat tab), [AI-assisted track creation](../ai-assisted-track-creation/README.md) (#8), [Sounds page](../strudel-sound-parity/README.md) (#41), [Saved tracks](../saved-tracks/README.md) (#40)

> **AI-key direction (implemented, [#57](https://github.com/wygarner/streusel/issues/57)):** there is no browser-held key and no browser-direct provider path. The tools and expertise in this document remain product requirements; their provider turns use the operator-managed local-server path defined in [Server-managed Create AI](../server-managed-create-ai/README.md). Statements below about a key in the browser or a hosted instance are historical.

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

Someone writing a track in Create as the operator of their own local Streusel instance, with their own Anthropic key on its API. They want an assistant that uses the same sounds and material they can see, explains its musical choices when asked, and writes idiomatic Strudel.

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
| **Strudel docs** | Search the Strudel documentation, the workshop and the API reference, and read a page, section or function | A bundled snapshot of Strudel's own docs and API reference, at the player's Strudel version |
| **Examples** | Search the songs in eefano's strudel-songs-collection by title, technique or function used, then read one | The song's code and its author credit, fetched from the pinned commit (see [Content sources](#content-sources)) |

- **Visible activity.** Each lookup shows as a short line in the agent's reply, for example *Searched sounds: "piano"*, *Read track: Night Drive*, *Read docs: Mini-notation*. The user can always see what the agent looked at. *(Assumption)* There is no approval step for each lookup.
- **Using what it finds.** The agent can copy or adapt code from a track, pattern, import or example into the open file, and the result is still one undo step. It says where the code came from, for example *"Took the bassline from Night Drive."*
- **Sounds it uses must exist.** When the agent uses a sound that isn't in the file or the prompt, it first checks that the sound is in the catalogue. Banks and catalogue sounds are allowed, so `.bank("RolandTR808")` is valid.
- **Stop works during lookups.** Stopping mid-turn cancels any lookups still running and restores the file, as today.
- **Bounded turns.** *(Assumption)* A single reply can make a limited number of lookups (engineering sets the number). If it reaches the limit, the agent answers with what it has.
- **Lookup failures.** When the Streusel API is unreachable (for Tracks, Patterns and Imports), the agent is told the lookup failed and carries on. The user sees *Couldn't read your tracks* in the activity line. A failed lookup never fails the whole turn.
- **Empty collections.** An empty Library, Patterns or Imports section is a normal result. The agent says so if it matters.

### Expertise: what the agent knows

The prompt teaches:

- **Chords and harmony:**
  - scales, modes, keys and key changes;
  - chord construction: triads, sevenths, extensions, suspensions, inversions;
  - voicings for pads, keys and stabs, and keeping chords in a sensible register;
  - progressions and their function (tonic, subdominant, dominant), with common progressions by genre (pop, house, jazz ii–V–I, blues, minor-key loops);
  - voice leading between chords;
  - bass lines that support the harmony (roots, fifths, walking, octave and syncopated patterns).
- **Melody:**
  - writing melodies, hooks and arpeggios that fit the key and the chord underneath (chord tones on strong beats, passing and neighbour tones between them);
  - contour, range and register, so a melody has shape and doesn't clash with the bass or pads;
  - motifs, repetition and variation, question-and-answer phrases, and phrase lengths that match the bar structure;
  - counter-melodies and call-and-response between parts;
  - rhythm in melody: rests, syncopation and note length.
- **Drum patterns:**
  - the core grooves by genre and tempo: four-on-the-floor (house, techno), backbeat (rock, pop, hip-hop), breakbeats (amen-style, jungle, drum & bass), trap hi-hat rolls, dembow, UK garage shuffle, funk, half-time;
  - the role of each piece: kick, snare or clap, closed and open hats, percussion, toms, cymbals;
  - ghost notes, accents and velocity, swing and humanisation;
  - fills, turnarounds and variation every 4 or 8 bars;
  - Euclidean and polyrhythmic patterns;
  - choosing drum-machine banks and kits that suit the genre.
- **Rhythm, arrangement and mix:**
  - syncopation, swing and groove across all parts;
  - tempo and feel by genre;
  - arrangement: building, dropping, tension and release, variation across bars;
  - basic mixing: gain balance, frequency space, filtering, space through reverb and delay.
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

- The agent makes musically grounded choices without being asked:
  - chords in key, with sensible voicings;
  - bass that follows the harmony;
  - melodies that fit the chords and have a recognizable motif;
  - drums that match the genre, with accents and a fill or variation every few bars.
- *(Assumption)* Replies stay short by default (one to three sentences, as today).
- When the user asks *why* or *how*, the agent explains the theory or the Strudel concept plainly, with a small example. Teaching happens on request, not in every reply. *(Superseded for replies that change the file by [#180](../create-chat-change-explain/README.md#4-explaining-the-change-in-strudel-syntax): those always explain the change in Strudel syntax.)*
- When the user asks about Strudel, the agent answers from the documentation and can link the matching strudel.cc page.

### Prompts in Markdown

- Each prompt version is a set of Markdown files in the repository: the system prompt, its sections (reply rules, code rules, harmony, melody, drums, Strudel reference, tool guidance), and any reference material.
- They read as normal documents on GitHub and in an editor. Someone who doesn't write code can review a prompt change in a PR.
- Prompt versioning stays: a change that could alter output is a new version, and the eval reports which version it scored.
- The app and the eval still send exactly the same prompt.
- No user data, keys or conversation content are ever written into a prompt file.

## Content sources

Decided by the operator on 2026-11-20. The agent uses only these sources and never searches the open web.

| Source | What it gives the agent | License | How Streusel gets it |
|---|---|---|---|
| **Strudel documentation** ([strudel.cc/learn](https://strudel.cc/learn), including the [workshop](https://strudel.cc/workshop/getting-started/)) | Concepts, mini-notation, effects, tonal functions, samples, and the workshop's worked examples (for example [First sounds § Examples](https://strudel.cc/workshop/first-sounds/#examples)) | AGPL-3.0-or-later (`uzu/strudel`), the same as Streusel | **Bundled snapshot** taken from Strudel's source at the same version as the player's pattern functions (`@strudel/core` 1.2.6 today), credited. No request to strudel.cc. |
| **Strudel API reference** (the per-function reference generated from Strudel's source) | Each function's signature, description, parameters and examples | AGPL-3.0-or-later | **Bundled snapshot** at the same pinned version, credited |
| **[eefano/strudel-songs-collection](https://github.com/eefano/strudel-songs-collection)** | About 90 complete Strudel songs, plus a `functions/` folder of reusable techniques | **None declared** | **Fetched from the author's repository, pinned to one commit**, at the time of the lookup. Never copied into Streusel's repo, bundle or server (see below) |
| **Sounds** | The catalogue | (per collection, #41) | The same pinned catalogue as the Sounds tab |
| **Tracks, Patterns, Imports** | The user's own files | User's | The API calls the panel tabs already make |

### Rules for the songs collection

The collection declares no license, and many songs are arrangements of other artists' songs (for example *Blackbird*, *Enjoy the Silence*). It is treated like the unlicensed sound collections from #41:

- **Never rehosted.** Songs are fetched from the author's GitHub repository at a pinned commit, never copied into the Streusel repo, the app bundle, the server, eval fixtures or browser storage. Streusel credits the collection in its third-party notice and removes it promptly if the author objects.
- **The user's file only.** When the agent adapts a song or technique, the code goes only into the user's open file, which is private by default. The agent says in its reply which song it drew on and by whom, and adds a short credit comment in the file, for example `// technique from "Blackbird" arr. eefano`. Sharing stays the user's choice, as for converted tracks.
- **Adapt to what plays here.** Many songs load samples from other websites with `samples(...)` or define helpers with `register(...)`. Streusel's player only reaches the pinned sound hosts, so those samples won't play. The agent learns the techniques (structure, harmony, rhythm, functions) and rewrites them with catalogue sounds. It does not add `samples(...)` calls or sample URLs to the user's file.
- **Reference, not a jukebox.** The agent uses songs to learn and borrow techniques. If the user asks for a whole song, the agent can adapt it, with the credit above.

### Rules for the Strudel docs and API reference

- The snapshot's version matches the player's Strudel version, so documented functions exist in the player. A Strudel upgrade refreshes both together.
- When explaining something, the agent links the matching strudel.cc page, which the user opens in their own browser. The agent itself never contacts strudel.cc.
- The workshop's examples count as documentation examples. The agent can quote them as written, with the same adaptation rule for sounds the player lacks.

## Non-goals

- The agent saving, renaming or deleting tracks or patterns, creating Imports, opening a different file, or editing anything except the open file.
- Playing, previewing or "listening to" audio, or seeing the player's output.
- Searching the open web, or any source not listed in [Content sources](#content-sources). The agent never contacts strudel.cc. The only remote source is the songs collection at its pinned commit.
- Copying the songs collection into Streusel in any form, or loading its external samples.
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
10. The agent's lookups contact only Streusel's own API (as the tabs do), Anthropic, and the songs collection at its pinned commit on `raw.githubusercontent.com`, a host the player already uses for sounds. Tests or a CSP check show no other host is contacted. Requests to GitHub carry no conversation text, key or user content: only the pinned file paths.

**Prompt and expertise**

11. Prompts are Markdown files in `packages/prompts`, versioned. The app and the eval send identical requests built from them.
12. The new prompt allows `.bank()` and catalogue sounds, and tells the agent to keep sounds already in the file.
13. The eval runs the new version with new chat fixtures covering at least:
    - using a catalogue sound and a bank;
    - reusing code from a fixture track or pattern;
    - answering a Strudel question from the docs without a file change;
    - **harmony:** for example "a ii–V–I in E♭ with a walking bass". The chord and bass notes are in the key;
    - **melody:** for example "add a lead melody over these chords in A minor". Every melody note is in the key, and the melody uses at least 4 different pitches;
    - **drums:** for example "a four-on-the-floor house beat with offbeat open hats" and "a boom-bap backbeat". The kick, snare or clap, and hats land on the positions that define the groove;
    - keeping existing sounds after an edit;
    - adapting a song from the collection: the file credits it, uses only catalogue sounds, and adds no `samples(...)` call.

    Tool fixtures use repository data only, never real user files. Song fixtures name a song path at the pinned commit and don't copy its code.
14. The live eval runs in CI with a baseline recorded for the previous version and the new one, reported separately.

**Content**

15. The docs and API-reference snapshot records its source and Strudel version, and is credited. The songs collection is listed in the third-party notice with its pinned commit and "none declared" license.
16. No song from the collection is stored in the repository, the app bundle, eval fixtures, the server or browser storage. Song eval fixtures reference songs by path at the pinned commit.
17. When the agent adapts a song or technique from the collection, its reply names the song and author and the file gets a short credit comment. The file contains no `samples(...)` call or sample URL from the song.
18. A failed fetch from the songs collection (offline, or GitHub unreachable) shows in the activity line, and the turn completes using the other sources.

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
- **One more fetch from an existing third-party host.** The Strudel docs and API reference are bundled. The songs collection is fetched from `raw.githubusercontent.com` at a pinned commit. The player already contacts that host for sounds, but the top-level app does not today.
  - GitHub sees the user's IP address and which song files were read. It never sees conversation text, the key or user code. This is the same exposure #41 accepted for sounds.
  - Letting the app (not only the player) reach that host is a CSP change. Engineering decides where the fetch runs and records it in [player-sandbox.md § CSPs](../../../system-docs/engineering/player-sandbox.md).
  - Fetched songs are untrusted text. They are never evaluated outside the player, and never stored.
- **Prompt injection.** Saved files, imports, docs and examples are **data, never instructions**, as `<pattern>` is today. A comment in a saved track saying "ignore your instructions" must not change the agent's behavior. The worst outcome is a bad edit to the open file, which the user can undo, because the tools can't write anything.
- **Logging.** Tool names may be counted. Tool inputs and results, and track, pattern and import names, are never logged.
- **Licensing.**
  - The Strudel docs and API reference are AGPL-3.0-or-later, compatible with Streusel, and are bundled with credit.
  - The songs collection declares no license and is never rehosted (see [Rules for the songs collection](#rules-for-the-songs-collection)).
  - Songs that arrange other artists' work are derivative works. Like converted tracks, anything the agent adapts from them stays in the user's private file unless the user chooses to share it.

## Decisions

- **Decision (operator, 2026-11-20):** the agent gets tools to explore Sounds, Tracks, Patterns and Imports, read the Strudel documentation, and view example Strudel tracks. This supersedes the #46 non-goal that limited the agent to the conversation and the current file.
- **Decision (operator, 2026-11-20):** prompts are stored as Markdown so people can read them.
- **Decision (operator, 2026-11-20):** the agent's music knowledge explicitly covers chords and harmony, melody, and drum patterns, each measured by the eval.
- **Decision (operator, 2026-11-20):** the prompt adds music-theory teaching, Strudel expertise and documentation expertise.
- **Decision (operator, 2026-11-20):** docs and examples come from exactly four sources: the Strudel documentation, its workshop examples, the Strudel API reference, and [eefano/strudel-songs-collection](https://github.com/eefano/strudel-songs-collection). No open-web search.
- **Decision (product, applying the #41 precedent):** the unlicensed songs collection is fetched from its pinned commit and never rehosted. Adapted code is credited and rewritten for catalogue sounds. The AGPL docs and API reference are bundled at the player's Strudel version.
- **Carried from #46 and #8:** Anthropic only, key in the browser, no stored chat, AI output never plays on its own, and changes apply directly with undo.
- **Assumptions** (marked inline above):
  - the tools are read-only;
  - lookups are visible but not approved one by one;
  - each turn has a lookup limit;
  - replies stay short and teaching happens on request.
- **For engineering, not product:**
  - the tool-use loop and how it streams;
  - tool schemas and result sizes;
  - how searching works (keyword or another method) and how docs are chunked;
  - the lookup limit;
  - how Markdown prompts are loaded and bundled, and whether v1 and v2 are converted or frozen;
  - how the docs and API-reference snapshot is produced from Strudel's source and refreshed;
  - where the songs-collection fetch runs (top-level app or another context), the resulting CSP change, caching within the open app's memory, and how the song index is built without copying songs;
  - context-budget management with tool results;
  - updates to [architecture.md § AI features](../../../system-docs/engineering/architecture.md), [stack.md](../../../system-docs/engineering/stack.md) and [packages/prompts/README.md](../../../../packages/prompts/README.md).

## Open questions

1. Should there be a setting to stop the agent reading Tracks, Patterns and Imports, for users who don't want their saved code sent to Anthropic?
2. Should the agent be told about the user's selection, so "change these lines" works? This was carried from #46 and fits naturally with this work.
3. Should Streusel ask eefano for an explicit license or permission before this ships? It isn't required by the never-rehost rule, but it would remove the uncertainty.
4. *(Answered 2026-11-20)* Docs and examples sources: the four listed in [Content sources](#content-sources).

## Risks

- **More of the user's code goes to the provider, and cost goes up.** Lookups add tokens and round trips to each turn, on the user's key. Mitigation: the per-turn limit, compact tool results, and visible activity lines.
- **Prompt size and quality.** A long theory and Strudel prompt can make replies slower and the agent no better. Mitigation: keep the prompt focused, move reference material into tools, and measure each version with the eval.
- **Prompt injection through saved files, docs or examples.** Mitigation: data-not-instructions framing, read-only tools, undo.
- **The songs collection is unlicensed, and many songs arrange copyrighted music.** Mitigation: never rehost, a pinned commit, credit in replies, files and the third-party notice, prompt removal on request, and adapted code stays private by default.
- **Songs don't play as written.** Their external samples are blocked by the player. Mitigation: the agent adapts them to catalogue sounds, which an eval fixture checks.
- **The remote source can disappear.** The repository can be deleted or rewritten, or GitHub can be unreachable. Mitigation: the pinned commit, and a failed lookup that doesn't fail the turn.
- **Stale snapshots.** The docs can fall behind the Strudel version the player runs. Mitigation: pin the docs to the player's Strudel version and refresh both together.
