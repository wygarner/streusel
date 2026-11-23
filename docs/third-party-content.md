# Third-party content

Streusel credits three kinds of third-party content: [sounds](#sounds) the player fetches, the [Strudel documentation](#strudel-documentation-and-api-reference) bundled for the Create agent, and the [example songs](#example-songs) the agent can read.

## Sounds

Streusel's sandboxed player fetches sound maps and audio directly from the authors' public GitHub repositories at the pinned revisions below. Streusel does not copy, bundle, mirror, or rehost this audio. Collections marked “none declared” are used under the project's product decision to credit the author and fetch only from the original, pinned repository; contact the project if a collection should be removed.

| Collection | Source and pinned revision | Declared license / attribution |
|---|---|---|
| Strudel synths and ZZFX | [uzu/strudel](https://codeberg.org/uzu/strudel), packages 1.2.6/1.3.0 | AGPL-3.0-or-later |
| tidal-drum-machines | [ritchse/tidal-drum-machines@6577395](https://github.com/ritchse/tidal-drum-machines/tree/6577395a4d05031728ced2ec3e5637fa89d8be48) | none declared |
| Salamander Grand Piano V3 | [map@9eacfc8](https://github.com/felixroos/dough-samples/tree/9eacfc86ec4393e68a463ff52b01c19cfaa77f38/piano); [original](https://archive.org/details/SalamanderGrandPianoV3) | CC BY 3.0; Alexander Holm |
| Versilian Community Sample Library | [sgossner/VCSL@c1ea7bc](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | CC0-1.0 |
| uzu-drumkit | [tidalcycles/uzu-drumkit@2f3e05c](https://github.com/tidalcycles/uzu-drumkit/tree/2f3e05c70ab4d73ad053a1467adec89bd27377a0) | Unlicense |
| uzu-wavetables | [tidalcycles/uzu-wavetables@3432ce3](https://github.com/tidalcycles/uzu-wavetables/tree/3432ce3f35746356728f9bea3fea4b76624f98cd) | none declared |
| mridangam | [yaxu/mrid@5ba409c](https://github.com/yaxu/mrid/tree/5ba409cabb2893e6e8a52a15a2812c35585cdadb) | CC BY-SA 4.0; © Arthur Carabott 2022, performed by Harishankar V Menon |
| Dirt-Samples | [tidalcycles/Dirt-Samples@e6f8017](https://github.com/tidalcycles/Dirt-Samples/tree/e6f801712fe7f4753ebedc04afa544e34c2f9501) | none declared |
| General MIDI soundfonts | [felixroos/webaudiofontdata@23ca907](https://github.com/felixroos/webaudiofontdata/tree/23ca907d4370a04fd89ca483a92915e4d6159ab9) | MIT |

The small drum-machine alias map is project data, not audio. It is vendored from `uzu/strudel`'s `website/public/tidal-drum-machines-alias.json`, copied 2026-11-18.

## Strudel documentation and API reference

The Create agent's docs lookups (#54) use a snapshot bundled in [`packages/strudel-docs`](../packages/strudel-docs/README.md), taken from Strudel's own source. It is used under the same license as Streusel.

| Content | Source and pinned revision | License |
|---|---|---|
| Documentation and workshop pages (`website/src/pages/{workshop,learn,functions,recipes,understand}`), converted from MDX to Markdown | [uzu/strudel@d198910](https://codeberg.org/uzu/strudel/src/commit/d198910a86fcaecd658ef528bfa6d7884e93490b) (the `@strudel/core@1.2.6` tag; also on the archived [GitHub mirror](https://github.com/tidalcycles/strudel/tree/d198910a86fcaecd658ef528bfa6d7884e93490b)) | AGPL-3.0-or-later; © the Strudel contributors |
| API reference, extracted from the JSDoc comments of `@strudel/core`, `@strudel/tonal`, `@strudel/draw` and `@strudel/webaudio` | the same revision | AGPL-3.0-or-later |

The same snapshot's API reference is also shown to users directly in Create's Reference tab (#88), under the same license and credit. The agent and the tab link users to the matching page on [strudel.cc](https://strudel.cc). Streusel never fetches from strudel.cc.

## Example songs

| Collection | Source and pinned revision | Declared license / attribution |
|---|---|---|
| strudel-songs-collection | [eefano/strudel-songs-collection@04ec3d6](https://github.com/eefano/strudel-songs-collection/tree/04ec3d64a841b82b016a3c228a23a8c8ce81af24) | none declared; songs by eefano, arranging the credited artists' work where a song says so |

The collection declares no license, so Streusel follows the same rule as the unlicensed sound collections above. It commits only an index (file path, title and credit lines, the Strudel functions each file uses, size), never song code. When the agent reads a song, the browser fetches it from the author's repository at the pinned revision. When the agent adapts a song, it credits it in the chat and in a comment in the user's file. Contact the project if the collection should be removed.

## Model weights (conversion worker)

Streusel's repository, published images and release artifacts do not contain Demucs weights. An
operator who enables audio conversion runs the explicit setup command, reviews the notice, and
downloads the pinned checkpoint directly from Meta. Streusel verifies its size and SHA-256 before
the worker will use it; the running worker never downloads models.

| Model | Used for | Source | License / distribution |
|---|---|---|---|
| Demucs `htdemucs` (Demucs 4.1.0) | Stem separation: drums, bass, vocals and other. The experimental six-stem model is deferred to #81 after exceeding #66's CPU stop rule | [facebookresearch/demucs](https://github.com/facebookresearch/demucs) | **Code: MIT. Weights: not MIT and not redistributed.** The author says the pre-trained weights are for research/scientific use only and not covered by MIT ([#327](https://github.com/facebookresearch/demucs/issues/327), [#508](https://github.com/facebookresearch/demucs/issues/508), [#267](https://github.com/facebookresearch/demucs/issues/267)). Operators fetch them from Meta's official URL after explicit consent |
| Basic Pitch (ICASSP 2022 model, ONNX) | Pitched note transcription | [spotify/basic-pitch](https://github.com/spotify/basic-pitch) 0.4.0 | Apache-2.0; model remains in the worker image |
