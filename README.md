# Streusel

Turn audio into [Strudel](https://strudel.cc) patterns, and write new ones with AI.


- **Audio → Strudel.** Upload a track you have the rights to. Streusel splits it into stems, transcribes each one, and gives you Strudel code. Your audio is deleted as soon as the job finishes.
- **AI-assisted track creation.** Describe a track and get a pattern back, using your own model API key. The key never leaves your browser.

## Run it

```sh
cp .env.example .env            # set POSTGRES_PASSWORD
pnpm stack:up                   # web, API, worker, Postgres (or: docker compose up --build)
open http://127.0.0.1:8080
```

Details: [developer setup](docs/system-docs/engineering/developer-setup.md). Releases: [release strategy](docs/system-docs/operations/release-strategy.md).

## Docs

- [Architecture principles](docs/system-docs/engineering/architecture.md)
- [Stack decision record](docs/system-docs/engineering/stack.md)

## License

[AGPL-3.0](LICENSE). Streusel is built on Strudel, which is AGPL-3.0-or-later. See the [third-party content notice](docs/third-party-content.md) for sample, soundfont, documentation and example-song credits.
