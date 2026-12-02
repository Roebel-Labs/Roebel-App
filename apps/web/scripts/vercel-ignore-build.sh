#!/usr/bin/env bash
# Ignore the roebel-web build when a push does not affect apps/web.
#
# Vercel ignoreCommand semantics (vercel.json, project Root Directory apps/web):
#   exit 0 — skip the build. Vercel cancels the deployment before `next build`.
#   exit 1 — run the build.
# This script exits only with 0 or 1. A missing parent, a shallow clone whose
# previous commit cannot be fetched, or any git error exits 1 (build). Skipping
# a build that was actually needed is the failure mode this avoids.
# Older Vercel docs treat any exit code greater than 0 as "build". Exiting 1
# matches both that and the current "0 skips, 1 builds" contract.
#
# The command in vercel.json resolves this file from the git toplevel, so it
# works when Vercel runs it in the Root Directory (apps/web) and when the cwd
# is the repository root.
#
# Comparison base is VERCEL_GIT_PREVIOUS_SHA (the previous deployment), not
# HEAD^. Vercel clones are shallow, so HEAD^ is often missing, and the previous
# deployment may be more than one commit back. An empty previous SHA — the
# first commit of a branch, or the project's first deployment — builds.
#
# A path triggers a build when it is:
#   apps/web/**,
#   a workspace package @roebel/web depends on (dependencies whose spec is
#   workspace:*, plus runtime workspace dependencies of those packages),
#   or a root install/build input: pnpm-lock.yaml, pnpm-workspace.yaml,
#   package.json, turbo.json, .npmrc.
# apps/expo, contracts, docs, and other packages do not. `pnpm test:web`
# checks the package list against apps/web/package.json (--list-relevant).

set -uo pipefail

export GIT_TERMINAL_PROMPT=0

# Runtime workspace packages of @roebel/web, plus root install/build inputs.
# --list-relevant prints these. The unit test fails if package.json drifts.
RELEVANT=(
  apps/web
  packages/credential-registry
  packages/miniapp-sdk
  packages/nostr
  packages/protocol
  packages/record-client
  packages/workspace
  packages/card-design
  pnpm-lock.yaml
  pnpm-workspace.yaml
  package.json
  turbo.json
  .npmrc
)

if [[ "${1:-}" == "--list-relevant" ]]; then
  printf '%s\n' "${RELEVANT[@]}"
  exit 0
fi

build() {
  printf 'vercel-ignore-build: %s\n' "$1"
  exit 1
}

skip() {
  printf 'vercel-ignore-build: %s\n' "$1"
  exit 0
}

repo_root=$(git rev-parse --show-toplevel 2>/dev/null) || build "not a git checkout; building"
cd "$repo_root" || build "cannot enter ${repo_root}; building"

current="${VERCEL_GIT_COMMIT_SHA:-}"
if [[ -z "$current" ]]; then
  current=$(git rev-parse HEAD 2>/dev/null) || build "cannot resolve HEAD; building"
fi

previous="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [[ -z "$previous" || "$previous" == "0000000000000000000000000000000000000000" ]]; then
  build "no VERCEL_GIT_PREVIOUS_SHA (first commit of this branch, or first deployment); building"
fi

have_commit() {
  git cat-file -e "${1}^{commit}" 2>/dev/null
}

git_fetch() {
  if command -v timeout >/dev/null 2>&1; then
    timeout 20 git fetch --no-tags "$@" >/dev/null 2>&1 || true
  else
    git fetch --no-tags "$@" >/dev/null 2>&1 || true
  fi
}

if ! have_commit "$previous" || ! have_commit "$current"; then
  echo "vercel-ignore-build: commit missing from this clone; fetching"
  git_fetch --depth=1 origin "$previous"
  if ! have_commit "$current"; then
    git_fetch --depth=1 origin "$current"
  fi
  if ! have_commit "$previous" || ! have_commit "$current"; then
    git_fetch --deepen=50 origin
  fi
fi

have_commit "$current" || build "current SHA ${current} is not available; building"
have_commit "$previous" || build "previous SHA ${previous} is not available after fetch (shallow clone); building"

if ! names=$(git diff --name-only "$previous" "$current"); then
  build "git diff failed; building"
fi

if [[ -z "${names}" ]]; then
  skip "no file changes between ${previous} and ${current}"
fi

is_relevant() {
  local path="$1" entry
  for entry in "${RELEVANT[@]}"; do
    if [[ "$path" == "$entry" || "$path" == "$entry"/* ]]; then
      return 0
    fi
  done
  return 1
}

while IFS= read -r path; do
  [[ -z "$path" ]] && continue
  if is_relevant "$path"; then
    build "relevant change: ${path}"
  fi
done <<< "$names"

skip "no apps/web-relevant paths changed"
