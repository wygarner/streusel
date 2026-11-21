#!/usr/bin/env bash
# Tags the current production head as a release, which starts .github/workflows/release.yml.
#
#   pnpm release:tag 0.1.0
#
# Refuses unless origin/production carries releases/<version>/metadata.md (the release PR merged) and
# the tag doesn't exist yet. Prints the tagged commit; verify the published images with `EXPECT_RELEASE=<sha> pnpm smoke`
# (release-strategy.md).
set -euo pipefail

fail() { echo "release-tag: $*" >&2; exit 1; }

VERSION="${1:?usage: release-tag.sh <version, e.g. 0.1.0>}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "version must look like 1.2.3 (no leading v)"
TAG="v$VERSION"

git fetch --quiet --tags origin production
git cat-file -e "origin/production:releases/$VERSION/metadata.md" 2>/dev/null \
  || fail "releases/$VERSION/ is not on origin/production: merge the [Release] $VERSION PR first"
if git ls-remote --exit-code --tags origin "refs/tags/$TAG" >/dev/null; then
  fail "$TAG already exists on origin"
fi

SHA=$(git rev-parse origin/production)
git tag -a "$TAG" -m "Streusel $VERSION" "$SHA"
git push --quiet origin "refs/tags/$TAG"
echo "release-tag: $TAG → $SHA pushed. release.yml is building the images:"
echo "  gh run list --workflow release.yml --limit 1"
