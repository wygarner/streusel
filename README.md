# Streusel

A [Strudel](https://strudel.cc) studio.


- **Audio → Strudel.** Upload a track you have the rights to. Streusel splits it into stems, transcribes each one, and gives you Strudel code. Your audio is deleted as soon as the job finishes.
- **AI-assisted track creation.** Chat with an AI to understand strudel and edit your track. Set your Anthropic API key as `ANTHROPIC_API_KEY` in `.env`; your local Streusel server holds it and calls Anthropic, and the browser never sees it.

Streusel runs on your own machine only (`127.0.0.1`). It has no accounts or login, so don't expose it to a network.

## Run it

Start Docker first (OrbStack: `orbctl start`; Colima: `colima start`; or open Docker Desktop).

```sh
git clone https://github.com/wygarner/streusel.git
cd streusel
cp .env.example .env            # set POSTGRES_PASSWORD (and ANTHROPIC_API_KEY for AI)
pnpm stack:up                   # web, API, worker, Postgres (or: docker compose up --build)
docker compose run --rm worker fetch-models  # review the terms and enable audio conversion
open http://127.0.0.1:8080
```

Streusel does not redistribute Demucs model weights. The setup command shows their research-only
terms, asks before downloading about 84 MB directly from Meta, and verifies the file. See the Demucs
author's statements in [#327](https://github.com/facebookresearch/demucs/issues/327) and
[#508](https://github.com/facebookresearch/demucs/issues/508).

This builds Streusel from source. The published container images are private. `develop` is the latest code; check out a version tag to run a release ([how](docs/system-docs/operations/release-strategy.md#getting-a-version)).

Details: [developer setup](docs/system-docs/engineering/developer-setup.md). Releases: [release strategy](docs/system-docs/operations/release-strategy.md).

## Docs

- [Architecture principles](docs/system-docs/engineering/architecture.md)
- [Stack decision record](docs/system-docs/engineering/stack.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report vulnerabilities privately: [SECURITY.md](SECURITY.md).

## License

[AGPL-3.0-or-later](LICENSE). Streusel is built on Strudel, which is AGPL-3.0-or-later. See the [third-party content notice](docs/third-party-content.md) for sample, soundfont, documentation and example-song credits.
