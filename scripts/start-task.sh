#!/usr/bin/env bash
# Fetch the shared game and start a new feature without moving any existing branch.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
topic=${1:-}
if [[ $# != 1 || ( "$topic" != --base && ! "$topic" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ) ]]; then
  echo 'Use npm run task:start -- scout-animation (one lowercase topic).' >&2
  exit 2
fi
if [[ "$topic" != --base ]]; then
  git status --short --branch
  git worktree list
  git log -1 --oneline
  if [[ -n "$(git status --porcelain)" ]]; then
    echo 'Existing work found. Resume its branch or use another clean checkout.' >&2
    exit 1
  fi
fi

repo=willcheung/aot-reloaded
for url in "$(git remote get-url --all origin)" "$(git remote get-url --push --all origin)"; do
  case "$url" in
    "https://github.com/$repo"|"https://github.com/$repo.git"|"git@github.com:$repo.git"|"ssh://git@github.com/$repo.git") ;;
    *) echo 'Expected only willcheung/aot-reloaded for both fetch and push.' >&2; exit 1 ;;
  esac
done
if command -v gh >/dev/null && GH_PROMPT_DISABLED=1 gh auth status --hostname github.com >/dev/null 2>&1; then
  info=$(GH_PROMPT_DISABLED=1 gh api --hostname github.com "repos/$repo" \
    --jq '[.full_name, .visibility, .default_branch, .archived] | @tsv')
  if [[ "$info" != "$repo"$'\tpublic\tmain\tfalse' ]]; then
    echo 'Expected the active public AOT Reloaded repository with main as the default.' >&2
    exit 1
  fi
else
  echo 'Use the GitHub connector to verify the public repository and its default branch.' >&2
fi

# Until the campaign lands on main, the integration branch is the common base.
# Inspect the tree so this also works after a squash merge or in a shallow clone.
has_campaign() {
  git cat-file -e "refs/remotes/origin/$1:src/game/campaign.mjs" 2>/dev/null &&
    git cat-file -e "refs/remotes/origin/$1:scripts/start-task.sh" 2>/dev/null
}
base=main
git fetch --no-tags origin "refs/heads/$base:refs/remotes/origin/$base"
if ! has_campaign "$base"; then
  base=integration/vesper-ward
  git fetch --no-tags origin "refs/heads/$base:refs/remotes/origin/$base"
  if ! has_campaign "$base"; then
    echo 'No complete Vesper Ward baseline found. Check the remote branches.' >&2
    exit 1
  fi
fi
if [[ "$topic" == --base ]]; then
  printf '%s\n' "$base"
  exit 0
fi

revision=$(git rev-parse --verify "refs/remotes/origin/$base^{commit}")
branch="feature/$topic-$(date -u +%Y%m%d-%H%M%S)-$(node -e 'process.stdout.write(require("node:crypto").randomBytes(3).toString("hex"))')"
git switch --no-track -c "$branch" "$revision"
test "$(git rev-parse HEAD)" = "$revision"
printf 'Started %s from origin/%s %s\n' "$branch" "$base" "$revision"
printf 'Open the feature pull request against %s. Do not deploy.\n' "$base"
