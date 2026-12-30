# Parallel Cloud development

Use the existing **public** repository [willcheung/aot-reloaded](https://github.com/willcheung/aot-reloaded). Each session needs its own checkout and one feature branch. All commits, PRs and assets pushed to GitHub are public.

## Choose the starting branch

| State of the project | Start from and target feature PRs at |
| --- | --- |
| Vesper Ward is awaiting integration | `integration/vesper-ward` |
| `main` contains the campaign and the task helper | `main` |

The [task helper](../scripts/start-task.sh) fetches `origin/main` and checks for both `src/game/campaign.mjs` and `scripts/start-task.sh`. Until both land it fetches the shared Vesper Ward branch. It stops if neither branch has the required files. This also works after a squash merge.

**Production safety.** The [Vercel configuration](../vercel.json) disables automatic Git deployments for `integration/vesper-ward` and `feature/**`. A merge into `main` can update the live game. Keep the integration PR open until the owner explicitly approves release. Never force-push, deploy or change repository visibility without authorization.

## Start an independent task

Choose the starting branch above in Codex Cloud. If a fresh checkout landed on the old `main` and lacks the helper, first check the repository, status and worktrees. In a clean, unused checkout only, fetch and switch to the shared baseline.

```sh
git fetch --no-tags origin refs/heads/integration/vesper-ward:refs/remotes/origin/integration/vesper-ward
git switch --detach origin/integration/vesper-ward
```

Read [AGENTS.md](../AGENTS.md). Verify both fetch and push destinations point only to `willcheung/aot-reloaded`. Avoid printing credentials embedded in URLs. Confirm GitHub reports the expected public repository with `main` as its default branch. Use the GitHub connector for metadata and pull requests when the CLI is unavailable.

```sh
git rev-parse --show-toplevel
git status --short --branch
git worktree list
git log -1 --oneline
gh repo view willcheung/aot-reloaded --json nameWithOwner,visibility,defaultBranchRef
npm run task:start -- scout-animation
```

Keep the printed base name and SHA. The helper checks both remote URLs, refuses dirty checkouts and adds UTC time and a random suffix to each task branch. Install dependencies with `npm run setup:cloud` for a fresh checkout or a changed lockfile. When resuming work, check your existing branch and remote tip first. Leave unrelated files and other sessions’ work intact.

| Example branch prefix | Suggested scope |
| --- | --- |
| `feature/scout-animation` | Scout rig, poses and movement transitions |
| `feature/titan-combat` | Titan attacks, guards and blade contact |
| `feature/campaign` | Mission logic, progress and dialogue |
| `feature/environment` | District geometry, lighting and collisions |
| `feature/performance` | Rendering, memory and frame times |

Coordinate changes to shared files such as `src/main.js`, `src/simulation.mjs` and `web/shell.html` in the PR descriptions. Keep the change focused and leave unrelated edits intact.

## Verify and share a feature

Run the affected tests. For gameplay changes, build both versions and follow the movement and background QA rules in [AGENTS.md](../AGENTS.md). Also run `npm test` for cross-cutting changes. See [testing](testing.md) for additional browser and camera checks.

```sh
npm run test:links
npm run build
npm run build:web
node --test tests/unit/powers.test.mjs tests/unit/campaign.test.mjs tests/unit/vesper.test.mjs
npm run test:cloud
git diff --check
git status --short
```

The smoke test runs in headless Chromium with Pointer Lock mocked before navigation. It checks all four powers, combat, mission starts, rendering and decoded assets on loopback port 3000. If the Cloud preview already listens on IPv4, use `QA_LOOPBACK=ipv6 npm run test:cloud`. Leave the existing service running.

Stage only the intended paths. Inspect `git diff --cached --stat` and `git diff --cached` before committing. Exclude credentials, personal data, private media and motion studies, Passport files, local scores, environment files, generated builds and backups. Check your commit email before publishing. GitHub provides a no-reply address for public commits.

After committing, refresh the base and compare it with the recorded starting point. Stop if the remote check fails. If the base moved, merge it into your feature branch, resolve conflicts there, and repeat the relevant checks. Review every outgoing commit, including deleted files.

```sh
base=$(bash scripts/start-task.sh --base) || exit 1
branch=$(git branch --show-current)
case "$branch" in feature/*) ;; *) echo "Switch to your feature branch first"; exit 1 ;; esac
git merge "origin/$base"
git diff --check "origin/$base...HEAD"
git log --oneline "origin/$base..HEAD"
git ls-remote --heads origin "refs/heads/$branch"
```

For a new feature the last command should find no branch. If another session owns the name, choose a different one. For a resumed feature, verify the remote tip is yours and is an ancestor of your proposed update. When conflicts are resolved and checks pass, push only your branch.

```sh
git push --set-upstream origin "HEAD:refs/heads/$branch"
gh pr create --repo willcheung/aot-reloaded --base "$base" --head "$branch"
```

Include the base SHA, player-visible behavior, checks, risks and overlapping files. Use a draft PR for unfinished work.

## Integrate completed work

1. Review overlapping pull requests one at a time. Check the changed files, game behavior, assets, and test results.
2. Refresh the base again, verify mergeability and resolve conflicts on the feature branch. If the Vesper Ward PR has landed, retarget open features to `main`, reconcile changes and repeat QA.
3. With owner authorization, merge reviewed features into the shared base. The Vesper Ward PR carries changes from the integration branch into `main` at release. Confirm deployment approval before updating `main`.
4. Verify the integrated SHA from a fresh checkout. Bring that revision into other open feature branches before merging them. Preserve existing branches and backups.

## One-time Cloud setup

In **Settings → Codex Cloud → Environments**, select **willcheung/aot-reloaded** and the current starting branch above. Enable refresh where available. Use a Linux image with Git, Node 22 or newer, npm, Bash and Chromium. Allow GitHub and package manager access. Keep credentials and production databases out of the checkout.

Under **Scripts → Install script**, run the following from the repository.

```sh
npm run setup:cloud
npm run build:web
```

For the first checkout verification, run `npm run build` and `npm run test:cloud` after installation. On a software renderer use `QA_PIXEL_RATIO=0.35 QA_TIMEOUT_MS=600000 npm run test:cloud` to reduce pixel work while rendering every frame. Run browser checks one at a time. The smoke test uses a disposable profile to check mission starts. The [full campaign test](testing.md) also checks progression.

The setup script uses the lockfile and development dependencies. It checks Playwright, headless Chromium and WebGL 2. On Linux, the managed system Chromium avoids an extra browser download. If the image lacks Chromium, the script attempts a Playwright Chromium install. The browser needs its Linux runtime libraries. Prefer a Cloud image with those libraries and system Chromium installed.

Under **HTTP Previews**, add **3000** as an owner-authenticated HTTP preview. Under **Scripts → Start skill**, use this text.

> Work in the willcheung/aot-reloaded checkout. Read AGENTS.md and verify the latest shared base before starting a new task. If dependencies are absent or the lockfile has changed, run npm run setup:cloud. For a requested preview, check for an existing game on port 3000 and reuse it. Otherwise run npm run start:cloud as a background service on port 3000, following the Cloud runtime's restart-on-wake guidance. Verify HTTP 200 and the game title. Use only the configured HTTP preview URL for that port. Keep QA headless with Pointer Lock mocked before all navigation. Never deploy.

Apply the setup in the editor and choose **Save for future chats**. Start a fresh chat with the saved environment to confirm the repo, tools and preview. Existing sessions keep their own checkouts. A cached environment can lag behind GitHub, so fetch at the start of each task.

## Reusable task prompt

> Work in willcheung/aot-reloaded. Start from the latest integration/vesper-ward until the campaign lands on main. Follow AGENTS.md and run npm run task:start -- TOPIC. Implement TASK. Test headlessly with Pointer Lock mocked before every page. Review the outgoing changes for private material, commit, push only your feature branch and open a PR against the base the helper reports. Report the base SHA, branch, PR and checks. Do not merge, force-push or deploy.
