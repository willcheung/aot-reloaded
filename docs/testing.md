# Testing Reloaded

[Project overview](../README.md) · [Field guide](playing.md) · [Captures](../studio/README.md)

Run these commands from the repository root after `npm ci`. Node.js 22 or newer runs the simulation tests. Browser tests use Playwright. On Linux the harness prefers system Chromium, then a Playwright installation, then Chrome. To use Playwright’s Chromium instead, run `npx playwright install chromium` and set `CHROME_CHANNEL=chromium`. Use a browser with WebGL 2 enabled.

```sh
npm run qa
```

The full run checks links, builds the offline game, exercises the simulation and camera, opens the offline game in a browser, then builds and tests the web edition. Browser scenarios run in sequence to keep the graphics workload predictable. Allow several minutes.

## Run a smaller check

For a fresh [Cloud checkout](cloud-development.md), run `npm run setup:cloud`, `npm run build:web` and `npm run test:cloud`. The smoke test serves only that checkout on loopback port 3000. Use `QA_LOOPBACK=ipv6 npm run test:cloud` if an IPv4 preview already occupies the port. It verifies campaign launch, media decoding, animated gameplay, four playable Scouts, locked powers and real hits in an isolated profile. It seeds a completed save only inside that profile. The full campaign playthrough still exercises unlock progression from a fresh save.

Run browser scenarios one at a time on a software renderer. Use `QA_PIXEL_RATIO=0.35 QA_TIMEOUT_MS=360000` before the command to lower the canvas resolution and allow time for slow WebGL frames and screenshots. For the full `node tests/browser/campaign.cjs` journey, the controller and touch checks can each queue hundreds of frames at a time. Use `QA_TIMEOUT_MS=1800000` if needed. These settings keep browser input, simulation steps and assertions intact.

| Command | Coverage |
| --- | --- |
| `npm run test:links` | Relative links, assets and section headings in project documentation. |
| `npm test` | [Node tests](../tests/unit/) for movement, world geometry, combat, character poses and game state. |
| `npm run test:camera` | [Scripted approaches](../tests/camera/) including an intentionally undefended run. Some simulated scouts lose. The assertions check that the camera still follows the action. |
| `npm run build && npm run test:browser` | [Offline browser scenarios](../tests/browser/) for launch, audio, controls, targets, powers, impacts, maps and modes. |
| `npm run build:web && npm run test:web` | Serve the distribution on a temporary port and check the menu, saved camera preferences, art, fonts, music and hunt on desktop and emulated phone viewports. |
| `npm run build:classic && npm run test:classic` | Build the [early prototype](../legacy/classic/) and exercise its day and night combat. |

Use `GAME_URL` to run the web check against a deployed site. Set `SHOTS` to choose where screenshots go. The [browser helper](../tests/helpers/chrome.cjs) defaults to an `aot-reloaded-qa` directory under the system’s temporary directory.

```sh
GAME_URL=https://aot-reloaded.vibecodingdad.com/ npm run test:web
```

## Verify the Scout models

Run `node --test tests/unit/scout-skins.test.mjs` for cable clearance, blade alignment, scarf switching and the transition from flight to a smooth jacket. The tests cover the three fitted models, Hange’s procedural rig, the four roster poses and the switch back to combat grips. Run `npm run build:web && node tests/browser/web.cjs` to check model downloads and decoding on desktop and phone.

In Arcade, open the Scout roster. On desktop and tall phones, check that the four thumbnails centre on the Scouts’ faces. Check Mikasa’s split dive and curling scarf, Armin’s crossed arms with one blade behind the shoulder, Hange’s high guard and low lunge, and Levi’s reverse cut over a raised knee. Rotate the view to check that the wrists and airborne feet stay in frame. Each Scout wears a jacket without a cloak. Select **Face** and rotate each model on desktop and phone. Both eyes should be clear from the front and the face should keep its proportions across screen sizes. Locked Scouts can still be previewed. In a hunt, hold **Space** and watch the cables leave the hip units. Strike on the blue cue. The blade trails should follow the swords and the jacket should settle on landing. Check that Levi’s cravat and jacket crest stay in place through Crosscut. After a campaign race, reopen Levi in the roster to check the handoff from race partner to playable Scout.

## Measure live frame pacing

Run `npm run build` for each revision you want to compare. Stop other capture sessions, then run each measurement on its own. Keep display refresh rate, browser and power settings constant.

```sh
AT=1920 node tests/browser/perf.cjs
```

The [profile](../tests/browser/perf.cjs) uses real keyboard input, waits for combat cues and resupplies between waves. It samples two Swarm waves, four Inspect scenes and two forest scenes. Each JSON line describes a window of about 3.14 seconds after a 0.41 second warmup. Check `over25` and `longestFrameMs` alongside `averageHz`. These measure the browser’s animation callbacks. Display refresh can cap the result. A 60 fps movie by itself tells us nothing about this cost.

Use `AT=1280` for 720p on Low or `AT=1440` for 1440 × 900 on High. Omitting `AT` runs all three sizes. The live timing of a hook or dodge can vary between runs. Repeat the same control sequence for frame comparisons.

## Reproduce a blade pass

Run `node --test tests/unit/{pass,reactions,strikes,openings,cut-replay}.test.mjs` to check contact speed, blade clearance, local recoil, damage, scoring and replay timing. The [pass tests](../tests/unit/pass.test.mjs) exercise both directions on all seven bosses. The [camera tests](../tests/camera/parts-camera.mjs) check visibility as a Titan falls and gets up around walls, trees and roofs.

Run `node tests/browser/blade-surface.cjs` for a second check against the textured meshes. It tests both directions on six body parts for all seven bosses and nine Swarm builds. In each pass it checks hand clearance during the reach, then intersects the finite blade segments with the posed triangles and measures how far the flash is from the skin. On the Swarm arm passes it tracks the scout past the returning fist for another 27 ticks.

For a visual check, follow the [movement study](design/console-study.md#blade-passes) in Inspect. Pause during a strike. Switch the camera back and forth, then seek past the hit and back to it. The two poses and cuts should stay aligned, and seeking should stay silent. To check actual play, run `npm run build && node tests/browser/body-parts.cjs && node tests/browser/skills.cjs`.

## Optional local editions

To make an offline copy with your own default soundtrack, place an AAC recording you can use at `local/openings.m4a`. Run `npm run build:personal` and `npm run test:personal`. The result is `offline/personal.html`. Keep that file private. The public web build and standard offline build use the bundled score. Git ignores both `local/` and `offline/`.

The [historical comparison tools](../studio/README.md#historical-comparisons) use archived builds that are optional for development and excluded from the standard checks.
