# Streusel 0.2.0

## Before you upgrade from 0.1.2

This release changes how Streusel is set up and secured. Read this section first.

- **Streusel now runs on your own machine only.** There is no login. The hosted setup, its ngrok tunnel and Google sign-in are gone, and so are the `hosted:*` commands. Turn off any tunnel or scheduled backup you set up for 0.1.2. Never expose Streusel to a network: anyone who reaches it can use your tracks and your Anthropic credits. (#57)
- **Your Anthropic key moves to the server.** Set `ANTHROPIC_API_KEY` in `.env`. The app no longer asks for it, and removes any key an older version saved in the browser. Leave it empty to run without AI. (#57)
- **After upgrading, audio conversion is off until you run `docker compose run --rm worker fetch-models` once.** It shows the Demucs model's research-only terms, asks for your agreement, and downloads about 84 MB from Meta. (#76)
- **Other `.env` changes:** `TRACKS_HOST_DIR` is new (default `./tracks`). Remove `OPERATOR_TOKEN`; it is ignored.
- **Back up your database first.** This version adds a database migration.

**Going back to 0.1.2:** 0.1.2 won't start on the upgraded database. To go back you must restore a database dump taken before upgrading, and any conversion jobs made since are lost. Saved tracks and patterns are files outside the database. We advise against going back: 0.1.2 predates localhost-only operation, and its worker images contain the Demucs weights.

Upgrade, backup and rollback steps: [release strategy](../../docs/system-docs/operations/release-strategy.md).

## Getting it

Streusel's source is now public. Check out `v0.2.0` and build it: see [Getting a version](../../docs/system-docs/operations/release-strategy.md#getting-a-version). The published container images are private, so pulling them needs access.

## What's new

- **Create workspace:** a full-screen editor with a side panel for Chat, Tracks, Patterns, Imports, Sounds and Reference.
- **Saved tracks and patterns:** kept as plain files on your machine. Conversions are saved to Imports. Tracks have their own URLs, and Create warns before you lose unsaved changes.
- **Keys:** a virtual keyboard to play, capture and record notes and chords as patterns.
- **A better AI assistant:** it can look up sounds, your saved work, the Strudel docs and example songs, and it writes commented, organized code.
- **Sounds and Reference:** browse and preview Strudel's default sounds, and search its function reference.
- **Better conversions:** chord names, song sections and instrument parts.
- **Playback:** highlighted notes, Strudel visuals and sliders.
- **Navigation:** Library, Imports and Create in a side bar that collapses.

Fixes: scrolling in Create, the Keys sound list, slider dragging, and the size of inline visuals after an error.
