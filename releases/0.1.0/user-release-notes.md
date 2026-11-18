# Streusel 0.1.0

Turn audio into Strudel patterns, and write new ones with AI.

## What you can do
- **Convert a track to Strudel code.** Upload a WAV, MP3, FLAC or OGG you have the rights to. Streusel splits it into drums, bass, vocals and other, transcribes each one, and writes readable Strudel code: one commented block per part, so you can mute a part by commenting it out. Your audio is deleted as soon as conversion finishes, and the filename never leaves your browser.
- **Edit and play the code.** Patterns play in an isolated player that can't reach the rest of the app. Press Play to hear it. Some browsers ask for one more click inside the player to start audio.
- **Write with AI.** Add your own Anthropic API key, describe a track or ask for a change to the current pattern, and watch the code stream into the editor. Your key, prompts and results go from your browser straight to Anthropic, never through Streusel's server, and nothing is saved.
- **Export.** Copy the code or download it as a `.js` file. There are no share links.

## Good to know
- Transcription is approximate: notes snap to a 16th-note grid, and loudness isn't carried over yet.
- Conversion takes about as long as the track on the hosted machine.
