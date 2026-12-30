#!/usr/bin/env bash
# Create one branch from the fetched private main without moving any local branch.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
topic=${1:-}
if [[ $# != 1 || ! "$topic" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
  echo 'Use npm run task:start -- scout-animation (one lowercase topic).' >&2
  exit 2
fi
git status --short --branch
git worktree list
git log -1 --oneline
if [[ -n "$(git status --porcelain)" ]]; then
  echo 'Existing work found. Resume its branch or use another clean checkout.' >&2
  exit 1
fi
repo=willcheung/aot-reloaded-dev
for url in "$(git remote get-url --all origin)" "$(git remote get-url --push --all origin)"; do
  case "$url" in
    "https://github.com/$repo"|"https://github.com/$repo.git"|"git@github.com:$repo.git") ;;
    *) echo 'Expected only the private AOT development remote for fetch and push.' >&2; exit 1 ;;
  esac
done
git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main
base=$(git rev-parse --verify refs/remotes/origin/main)
branch="feature/$topic-$(date -u +%Y%m%d-%H%M%S)-$(node -e 'process.stdout.write(require("node:crypto").randomBytes(3).toString("hex"))')"
git switch --no-track -c "$branch" "$base"
test "$(git rev-parse HEAD)" = "$base"
printf 'Started %s from origin/main %s\n' "$branch" "$base"
