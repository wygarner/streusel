---
title: Make this repository public
type: technical-improvement
issue: 140
status: approved
---

# Task brief: Public repository

## Links

- Product brief: [product-brief.md](product-brief.md). Requirement numbers (R1–R13) below are its list.
- Issue: [#140](https://github.com/wygarner/streusel/issues/140) (`technical-improvement`, open)
- Product PR: [#141](https://github.com/wygarner/streusel/pull/141), merged.
- Plan PR: [#142](https://github.com/wygarner/streusel/pull/142), approved by the maintainer and merged 2026-11-30.
- No durable feature doc: app behavior doesn't change.
- System docs: [stack.md](../../docs/system-docs/engineering/stack.md), [architecture.md](../../docs/system-docs/engineering/architecture.md), [configuration-and-secrets.md](../../docs/system-docs/security/configuration-and-secrets.md), [release-strategy.md](../../docs/system-docs/operations/release-strategy.md), [third-party-content.md](../../docs/third-party-content.md)

## Findings that shape the plan (2026-11-30)

- **Protection can't be set up in advance.** The rulesets API returns 403 on this private plan, and fork-PR approval returns 422 ("not allowed for private repositories"). Both follow the visibility change immediately.
- **Forks already get no secrets.** `ci.yml` uses `pull_request`, with read-only permissions. The repository's default workflow permission is `read`. `prompt-eval` skips without its key.
- **Images:** an anonymous GHCR token request for all three names returns 401, so they aren't publicly pullable. Their visibility couldn't be read: the `gh` token lacks `read:packages`.
- **Actions:** 176 runs. The artifact API reports 75; the ones sampled are gitleaks reports. Logs haven't been checked.
- **License mismatch:** `workers/convert/pyproject.toml` says `AGPL-3.0-or-later`, `stack.md` says `AGPL-3.0`, and no `package.json` states one.
- **Clean clone:** the README quick start builds locally, so it needs no published image. It lacks the clone step.
- **No webhooks, deploy keys or environments.** The only collaborator is the maintainer.
- **Branches:** 52 remote. 45 are ancestors of `develop`. Of the other seven, `production` and `releases/*` are release history.

## Engineering decisions

| # | Decision | Why |
|---|---|---|
| E1 | **License: `AGPL-3.0-or-later`** in every `package.json`, the README and `stack.md`. `LICENSE` is unchanged. | It matches the worker's existing declaration and Strudel's own license |
| E2 | **Rulesets on `develop` and `production`:** block deletion and force-push; require a PR with 0 approvals. `production` allows merge commits only. No bypass. | A sole maintainer can't approve their own PR. It also ends direct `docs:` commits to `develop`, which R7 requires |
| E3 | **No required status checks yet.** Add them once CI runs reliably again. | CI can't start jobs now, so required checks would block every merge |
| E4 | **Approve every outside contributor's workflow run** (`all_external_contributors`). | R8; the strictest setting |
| E5 | **Also enable** private vulnerability reporting, secret scanning and push protection. | R10, and a backstop for R4. All free for public repositories |
| E6 | **Keep every existing image private.** Nothing is deleted. | R6; deleting would remove the v0.1.x rollback path |
| E7 | **Leave branches as they are.** | Deletion isn't required, and the two unmerged task branches may hold wanted work |
| E8 | **No PR shuts the Issue.** The maintainer does it by hand after step 4. | The work ends with a settings change, not a merge |

## Must not change

App, API, worker, schemas, queue contract, upload deletion, localhost-only boundary, player sandbox, CI and release workflows, default branch, and repository name.

- **Database migration:** none needed.
- **Logging and alerting:** none. There are no new runtime failures. Audit output stays out of the repository, Issues and PRs; record only counts and pass/fail.

## Subtasks

### 1. Package metadata (PR A)

Add `"license": "AGPL-3.0-or-later"` to the root, `apps/{api,web}` and `packages/{pattern-gen,prompts,shared,strudel-docs}` `package.json` files. Keep `private: true`. The lockfile must not change. (R11)

### 2. Public-facing docs (PR A)

- `stack.md`: replace the "Proposed. Nothing is built" status; license (E1); drop "worker CUDA" from Distribution (`release.yml` builds web, API and worker only); bring the repository layout up to date; point Issue tracking at `CONTRIBUTING.md` instead of the unwritten `development-workflow.md`.
- `architecture.md`: replace the "Not yet implemented" status.
- `.claude/commands/product.md`: the AI key stays with the operator's local server and never reaches the browser (#57).
- `README.md`: `git clone` step, exact license name, and links to the two new files.
- `CONTRIBUTING.md`: Issues and labels, branches and PRs into `develop`, local checks (link developer setup), AGPL terms with no contributor agreement, never commit audio or weights, and that fork PRs don't run the prompt eval.
- `SECURITY.md`: report privately through GitHub; localhost-only scope; don't include audio or keys.
- Sweep the other docs for statements that contradict the code. Fix facts only, and leave task briefs alone as history. (R9, R10)

### 3. Pre-publication gate (no PR)

Run right before the change, with no merges in between. Any failure stops the process. Record the result on #140 as counts and pass/fail only.

1. `gh auth refresh -s read:packages` (maintainer).
2. **Refs (R4):** fresh `git clone --mirror`, then `gitleaks git . --log-opts="--all" --redact`. Only the fingerprint in `.gitleaksignore` may appear. Record the `develop` SHA.
3. **Issues and PRs (R5):** fetch bodies, comments, reviews and review comments; scan with `gitleaks dir --redact`; search for attachments, home paths, email addresses and audio filenames; read every hit.
4. **Actions (R5):** download all available run logs and unexpired artifacts to the scratchpad; scan them the same way.
5. **Images (R6):** every `streusel-*` package reports `visibility: private`. In each package's settings, confirm that its visibility is managed separately from the repository's.
6. **Clean clone (R3):** the README steps and `pnpm smoke` pass from a fresh clone in the scratchpad. Run them isolated from the operator's own `streusel` stack: `docker-compose.yml` fixes the project name, so without these settings the clone would take over its containers, database volume and `:local` images.

   ```sh
   export COMPOSE_PROJECT_NAME=streusel-gate STREUSEL_PORT=8090 STREUSEL_TAG=gate
   unset TRACKS_HOST_DIR ANTHROPIC_API_KEY
   cp .env.example .env              # then set a throwaway POSTGRES_PASSWORD
   docker compose config --format json | jq -r .name    # must print streusel-gate before going on
   pnpm stack:up
   docker compose run --rm worker fetch-models          # the maintainer reviews and accepts the terms
   pnpm smoke http://127.0.0.1:8090
   docker compose -p streusel-gate down -v              # removes only the gate's containers and volumes
   ```

   Don't copy the operator's `.env`. Remove the three `:gate` images afterwards. Nothing is pushed.
7. **Ownership:** the maintainer confirms no employer or client has a claim on the code.
8. **Go-ahead (R13):** the maintainer says explicitly to publish.

### 4. Publish and verify (no PR)

Run in one sitting, in this order:

1. `gh repo edit wygarner/streusel --visibility public --accept-visibility-change-consequences`
2. Re-check the images: still private, and anonymous pull is still refused. If the worker package became public, delete it at once with the maintainer's prior approval: GitHub's docs indicate a public package can't be made private again.
3. Apply E2 (rulesets), E4 and E5 through the API; read each back.
4. **Signed out (R1, R2):** README and license load, HTTPS clone works, and the app's source link opens.
5. **Protection (R7):** read both rulesets back and confirm that they are active and target the right branches. Don't test with a real force-push.
6. **CI (R12):** `gh workflow run ci.yml --ref develop`. If billing still blocks it, record that on #140.
7. Update the `stack.md` row from "not yet done" to the date (PR B). The maintainer then shuts #140.

**If something sensitive appears afterwards:** revoke the credential first, then set the repository back to private. That doesn't recall clones, forks or caches.

## Success criteria

R1–R13 each have a recorded result on #140, and no product behavior changed.

## Test plan

```sh
pnpm install --frozen-lockfile
git diff --exit-code pnpm-lock.yaml
pnpm build && pnpm lint && pnpm typecheck && pnpm test
(cd workers/convert && uv sync --locked && uv run ruff check && uv run ruff format --check && uv run pytest -q)
git diff --check
```

The Python checks guard against accidental change; no Python file should differ. Also check every relative link in the changed Markdown files.

## Branches and PRs

| Purpose | Branch | Issue link | PR | Status |
|---|---|---|---|---|
| Product brief | `technical-improvement/140-public-repo-brief` | Refs #140 | #141 | merged |
| This plan | `docs/140-public-repo-task-brief` | Refs #140 | #142 | merged |
| PR A: metadata and docs (subtasks 1–2) | `technical-improvement/140-public-docs` | Refs #140 | #143 | merged |
| Gate amendment: isolate the clean clone | `docs/140-public-repo-gate` | Refs #140 | #144 | merged |
| Gate and publication (subtasks 3–4) | none | [gate results](https://github.com/wygarner/streusel/issues/140#issuecomment-7290019214) | — | done 2026-11-30 |
| PR B: record the result | `docs/140-public-repo-done` | Refs #140 | this PR | open |

## Publication record (2026-11-30)

- **Published** at 19:53 UTC with `develop` at `466b71f`, after a clean preflight. The gate covered every ref, Issue, PR, run log and artifact that became public.
- **Images:** the three packages stayed private, and anonymous pulls were refused.
- **Protection:** rulesets on both branches are active with no bypass; read back, not tested with a push.
- **Contributors:** every outside workflow run needs approval. Private vulnerability reporting, secret scanning and push protection are on.
- **Signed out:** README, license, `SECURITY.md` and Issues load; HTTPS clone works; the app's source link opens.
- **CI (R12):** green, all nine jobs, in [run 46500222912](https://github.com/wygarner/streusel/actions/runs/46500222912) on `466b71f`.
- **Follow-ups:** required status checks (E3), now that CI runs; the in-app label still says `AGPL-3.0`; third-party Actions use version tags.

## Risks

- **Irreversible exposure:** the gate runs against the exact refs being published, immediately before.
- **Image visibility:** checked before and right after; that's the only weights exposure.
- **Unprotected minutes** between steps 4.1 and 4.3: nobody else has write access, so outsiders still can't push.
- **CI may stay blocked:** local evidence continues to stand in, as it does now.
- **Third-party Actions use version tags, not SHAs.** Existing, and outside this task; consider a follow-up Issue.
