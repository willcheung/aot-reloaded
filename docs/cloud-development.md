# Private Cloud development

Use **willcheung/aot-reloaded-dev** for the Vesper Ward game. The older **willcheung/aot-reloaded** repository is public. Keep its branches and visibility untouched. Work only in the private repository, with one Cloud workspace and one feature branch per task. `main` is the stable integration branch.

## One-time Cloud setup

In **Settings → Codex Cloud → Environments**, create a private environment named **aot-reloaded-dev**. Under **Repositories**, select **willcheung/aot-reloaded-dev**, branch **main**, and enable refresh for new sessions where available. Use the repository root for the commands below. Use a Linux image with Git, Node 22 or newer, npm, Bash and Chromium. Allow the package-manager preset and GitHub access to the private project. No production database, personal tokens or local media are required.

Under **Scripts → Install script**, run the following from the repository.

```sh
npm run setup:cloud
npm run build:web
```

For the first checkout verification, run `npm run build` and `npm run test:cloud` after installation. On a software renderer use `QA_PIXEL_RATIO=0.35 QA_TIMEOUT_MS=180000 npm run test:cloud` to reduce pixel work while rendering every frame. Allow several minutes for the full playthrough.

The setup script uses the lockfile and development dependencies. It checks Playwright, headless Chromium and WebGL 2. On Linux, the managed system Chromium avoids an extra browser download. If the image lacks Chromium, the script attempts a Playwright Chromium install. The browser needs its Linux runtime libraries. Prefer a Cloud image with those libraries and system Chromium installed.

Under **HTTP Previews**, add **3000** as an owner-authenticated HTTP preview. Under **Scripts → Start skill**, use this text.

> Work in the private repository root. Verify the checkout and fetched main before starting a new task. If dependencies are absent or the lockfile has changed, run npm run setup:cloud. For a requested preview, check for an existing game on port 3000 and reuse it. Otherwise run npm run start:cloud as a background service on port 3000, following the Cloud runtime's restart-on-wake guidance. Verify HTTP 200 and the game title. Use only the configured HTTP preview URL for that port. Keep QA headless with Pointer Lock mocked before all navigation. Never deploy.

Apply the setup in the editor and choose **Save for future chats**. Start a fresh chat with the saved environment to confirm the repo, tools and preview. Existing sessions keep their own checkouts. A cached environment can lag behind GitHub, so fetch at the start of each task.

## Start an independent task

Check [AGENTS.md](../AGENTS.md) first. Use a fresh checkout when another task is in progress. Check the owner, visibility and default branch on GitHub with the connector or the authenticated CLI.

```sh
git rev-parse --show-toplevel
git status --short --branch
git worktree list
git log -1 --oneline
gh repo view willcheung/aot-reloaded-dev --json nameWithOwner,visibility,defaultBranchRef
npm run task:start -- scout-animation
```

Confirm **PRIVATE** and **main**. The helper checks the fetch and push destinations, stops for uncommitted work, checks repository metadata when the GitHub CLI is authenticated, fetches `origin/main`, and creates a new local branch at that commit. It appends UTC time and a random suffix to avoid collisions. Keep the printed base SHA. When the CLI is unavailable, use the GitHub connector to confirm visibility and the default branch. If a new branch includes a dependency change since the cached setup, run `npm run setup:cloud` again. When resuming, check the existing feature branch and its remote tip instead of creating another branch. Never reset or clean a shared checkout.

| Example branch prefix | Suggested scope |
| --- | --- |
| `feature/scout-animation` | Scout rig, poses and movement transitions |
| `feature/titan-combat` | Titan attacks, guards and blade contact |
| `feature/campaign` | Mission logic, progress and dialogue |
| `feature/environment` | District geometry, lighting and collisions |
| `feature/performance` | Rendering, memory and frame times |

Coordinate changes to shared files such as `src/main.js`, `src/simulation.mjs` and `web/shell.html` in the PR descriptions. Keep the change focused and leave unrelated edits intact.

## Verify and share a feature

Follow the movement and background QA rules in [AGENTS.md](../AGENTS.md). Run the affected tests and both builds when changing gameplay. For a migration or cross-cutting change, also run the full unit suite. See [testing](testing.md) for the longer camera, campaign and browser runs.

```sh
npm run test:links
npm run build
npm run build:web
node --test tests/unit/powers.test.mjs tests/unit/campaign.test.mjs tests/unit/vesper.test.mjs
npm run test:cloud
git diff --check
git status --short
```

The Cloud smoke test uses a separate headless profile with mocked Pointer Lock. It starts a temporary loopback server on 3000 and checks the three missions, four powers, combat, rendered frames and decoded assets. If the preview already listens on IPv4, use `QA_LOOPBACK=ipv6 npm run test:cloud`. Leave an existing service running. For private playtesting use `npm run start:cloud` and the official port 3000 HTTP preview.

Stage only the intended paths. Inspect `git diff --cached --stat`, `git diff --cached`, and the outgoing commits. Keep credentials, environment files, Passport media, source footage, personal recordings, private motion studies, local scores, logs and generated builds out of Git. Commit the reviewed change. Recheck that **origin** points only to the private repository for both fetch and push and that GitHub still reports **PRIVATE**.

```sh
git fetch origin
branch=$(git branch --show-current)
git merge origin/main
git diff --check origin/main...HEAD
git log --oneline origin/main..HEAD
```

If there is a conflict, reconcile both features on your own branch, review the resolution and commit it. Rerun the relevant tests on the merged code. For a new branch confirm the exact remote name is unused with `git ls-remote --heads origin "refs/heads/$branch"`. If another session owns that name, create a new local branch with a unique suffix. For an existing PR, compare both tips before updating it. Never force-push, rewrite shared history or push to another task's branch.

```sh
git push --set-upstream origin "HEAD:refs/heads/$branch"
gh pr create --repo willcheung/aot-reloaded-dev --base main --head "$branch"
```

Use the GitHub connector for metadata and PRs when the CLI is unavailable. Record the task, base SHA, player-visible behavior, tests, known limitations and overlap with other PRs. Keep unfinished work in a draft PR or separate branch until ready.

## Integrate completed work

1. Review the PR against current `main`. Check the changed paths, game behavior, assets and QA results. Review overlapping PRs one at a time.
2. If `main` moved, merge `origin/main` into the feature branch, resolve conflicts there, rerun checks and push normally. Recheck GitHub mergeability and required checks.
3. With authorization, use GitHub’s **Merge pull request** on the approved PR. Keep branches and backups unless their removal was separately requested. Do not deploy, change repository visibility or update the public game.
4. Fetch the new `origin/main`, record its SHA and verify a fresh checkout. Other open sessions should bring the new `main` into their own feature branches and retest before integration.

## Reusable task prompt

> In the private aot-reloaded-dev Cloud environment, follow AGENTS.md. Verify the private remote, fetch main and create a unique feature branch from its latest SHA. Implement [task], run focused checks with isolated headless QA and mocked Pointer Lock, then commit, push your branch and open a PR into main. Report the base SHA, branch, PR and checks. Leave main, other branches and deployment alone.
