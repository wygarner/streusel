# 0.2.0 scope

Issues completed since 0.1.2, and changes without an Issue.

## New features
- #37 Collapsible side navigation: Library, Imports, Create
- #40 Saved tracks: .js files in Library and Imports, conversion on Imports
- #46 Create workspace: full-screen editor with Chat, Tracks, Patterns and Imports side panel
- #88 Create: Reference tab to view, navigate and search the Strudel API reference
- #100 Create: Keys drawer, a virtual keyboard to play and record notes and chords as patterns

## Enhancements
- #41 Strudel sound parity and a Sounds page
- #54 Create Agent: read-only tools, Markdown prompts, music-theory and Strudel expertise
- #57 Create AI: operator-managed server key for localhost-only Streusel
- #66 Structured imports: chord names, song sections and instrument parts
- #68 Streusel code standard: comments, named groups, sections, chords, Strudel visuals and sliders
- #84 Create chat piano rolls are always coloured and labelled
- #91 Create: side-panel tab bar fits all six tabs without scrolling
- #93 Create: new tracks start with a four-on-the-floor groove, a slider and a piano roll
- #95 Create: new-track starter has separate kick and hats sliders
- #97 Create: highlight notes and chords in the code while a pattern plays
- #111 New-track starter: 909 kick, D-70 hats and a jvbass line, with full sliders
- #113 Keys: make jvbass available as a pitched sound
- #119 Keys: always capture the last 30 seconds; Record makes a trimmable clip
- #125 Keys: option to play one key at a time
- #128 Create: show the visual below the side panel
- Create: track URLs and unsaved-change warnings (PR #139)

## Bug fixes
- #86 Create: tab bar and page container scroll when they shouldn't
- #107 Keys: the sound list is clipped by the drawer; show the sound selector in a modal
- #109 Create: slider drags stop, jump, or show the wrong position when there are many sliders
- #131 Create: an inline visual's canvas is the wrong size after a runtime error

## Technical improvements
- #76 Don't distribute Demucs weights: operators fetch them in an explicit setup step
- #132 Flaky e2e: held piano key reported as stopped early
- #140 Make this repository public
- #146 Require CI checks before merging into develop and production
- #147 Show AGPL-3.0-or-later in the in-app source link
- #148 Pin third-party GitHub Actions to commit SHAs
