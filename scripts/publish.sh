#!/usr/bin/env bash
set -euo pipefail

# An older build can finish after a newer one. Only the current main may ship.
head=$(git ls-remote --exit-code origin refs/heads/main | cut -f1)
if [[ $head != "${GITHUB_SHA:?}" ]]; then
  echo "Skipping superseded build $GITHUB_SHA"
  exit 0
fi

name=opencode-desktop-pr-monitor
archive="dist/$name.zip"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
unzip -q "$archive" -d "$stage"
tag="v$(jq -er .version "$stage/$name/package.json")"

# Build the Git tree from the tested ZIP, without checking out stable or
# mixing source files, dependencies or the workflow into the runtime branch.
tree=$(
  export GIT_DIR="$PWD/.git" GIT_INDEX_FILE="$stage/index"
  cd "$stage/$name"
  git add --force -- .
  git write-tree
)

if git show-ref --verify --quiet "refs/tags/$tag"; then
  # A retry after the push may still need to finish the GitHub Release.
  if [[ $(git rev-parse "refs/tags/$tag^{tree}") != "$tree" ]]; then
    echo "Refusing to overwrite an existing version: $tag" >&2
    exit 1
  fi
else
  parent=$(git rev-parse --verify --quiet refs/remotes/origin/stable || true)
  commit=$(git -c user.name='github-actions[bot]' \
    -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit-tree "$tree" ${parent:+-p "$parent"} -m "Release $tag from $GITHUB_SHA")
  git push --atomic origin "$commit:refs/heads/stable" "$commit:refs/tags/$tag"
fi

if ! gh release view "$tag" >/dev/null 2>&1; then
  gh release create "$tag" "$archive" --verify-tag --title "$tag" \
    --notes "Source: https://github.com/${GITHUB_REPOSITORY:?}/commit/$GITHUB_SHA

OpenCode Desktop: \`github:$GITHUB_REPOSITORY#stable\`"
fi
