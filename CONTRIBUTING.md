# Contributing to Streusel

Bugs, ideas and pull requests are welcome.

## Issues

Search the open Issues first. Maintainers label each one `new-feature`, `enhancement`, `technical-improvement` or `bug-fix`. For anything larger than a small fix, agree on the approach in an Issue before writing code.

Don't attach audio, API keys, `.env` files or logs containing private data. Report vulnerabilities privately instead: see [SECURITY.md](SECURITY.md).

## Pull requests

1. Fork the repository and branch from `develop`. `production` is for releases only.
2. Keep the change focused, with tests for new behavior and updates to the docs it affects.
3. Run the checks for what you touched, and list them in the PR.
4. Open the PR into `develop` and link its Issue.

Set up your machine with [developer setup](docs/system-docs/engineering/developer-setup.md). The usual checks, after `pnpm install`:

```sh
pnpm build
pnpm lint && pnpm typecheck && pnpm test
(cd workers/convert && uv sync --locked && uv run ruff check && uv run ruff format --check && uv run pytest -q)
```

The `ci-ok` check must pass before a PR can merge. It covers every CI job except the AI prompt eval, which never blocks. Jobs that don't apply to your changes are skipped, and that counts as passing.

A maintainer approves workflow runs on outside contributors' PRs. PRs from forks can't read repository secrets, so the AI prompt eval is skipped on them.

## GitHub Actions

Every Action from outside this repository is pinned to a full commit SHA, with its release in a comment (`# v7.0.1`). GitHub refuses to run an unpinned one. Dependabot proposes updates weekly. Before merging an update, or adding an Action:

1. Read the release notes, and compare the old and new commits.
2. Check that the SHA is the commit the release tag points to in the Action's own repository: `git ls-remote --tags https://github.com/<owner>/<action>.git`. For an annotated tag, use the line ending in `^{}`.
3. Check that the comment names that release.

## Rules the code must keep

- Uploaded audio is temporary. Never store it, and never log filenames, prompts, track names or keys.
- The AI key stays in the local API. It never reaches the browser.
- Patterns are untrusted code. They run only in the [sandboxed player](docs/system-docs/engineering/player-sandbox.md).
- Streusel is localhost-only. Don't add or document a way to expose it.
- Never commit secrets, audio recordings or model weights. Tests use synthesized audio.

More: [architecture](docs/system-docs/engineering/architecture.md) and [stack](docs/system-docs/engineering/stack.md). Larger changes have briefs in `tasks/`, which maintainers write.

## License

Contributions are licensed under [AGPL-3.0-or-later](LICENSE), like the rest of Streusel. There is no contributor agreement. Submit only work you have the right to license this way, and credit third-party material in [third-party content](docs/third-party-content.md).
