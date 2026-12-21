# AOT Reloaded development

## Run QA in the background

- Keep QA, replays and captures in the background. Never take desktop focus, move or capture the user's mouse, or send system-wide clicks or keystrokes. Use an isolated headless browser with page-scoped input.
- Disable or mock Pointer Lock in the test harness before the page loads, including retries. Headless mode alone is insufficient. Preserve normal mouse controls in the playable build.
- If a check needs real mouse capture or foreground interaction, use an isolated virtual desktop or ask for explicit permission first. Continue other checks in the background.

## Movement comes first

- For changes to characters, movement, combat, physics or the camera, read the [movement notes](docs/design/movement.md). When `local/motion-review.md` is present, follow its private comparison workflow for every such change.
- Study the relevant seconds of the available references. Check anticipation, weight shift, contact or release, follow-through and recovery. Author the move on the existing rig, connect it to a natural situation and preserve the controls.
- Scouts launch cables from the hips, carry both blades behind them while sprinting and commit to a swing when attacking. Give each Titan its own timing, posture and sense of mass.
- Compare the same inputs before and after at normal speed. Step through the transition, then verify it from the gameplay camera. Report what you tested, how to trigger it and what visibly changed.
- Keep private review tools, source clips, recordings, local tests and credentials out of Git and public builds.

## Keep the work proportional

- For one bug or move, reproduce the specific case, check it and the nearest affected transition, and add a focused regression test for a defect. Save a single comparison when it helps.
- Reserve full test suites, lengthy recordings, unrelated refactors and engine work for changes that need them or explicit requests. Keep reports short. Never deploy without approval.
