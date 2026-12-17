# Testing Reloaded

[Project overview](../README.md) · [Field guide](playing.md) · [Captures](../studio/README.md)

Run these commands from the repository root after `npm ci`. Node.js 22 or newer runs the simulation tests. Browser tests use Playwright with an installed Google Chrome by default. To use Playwright’s Chromium instead, run `npx playwright install chromium` and set `CHROME_CHANNEL=chromium`. Use a browser with WebGL 2 enabled.

```sh
npm run qa
```

The full run checks links, builds the offline game, exercises the simulation and camera, opens the offline game in a browser, then builds and tests the web edition. Browser scenarios run in sequence to keep the graphics workload predictable. Allow several minutes.

## Run a smaller check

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

## Reproduce a blade pass

Run `node --test tests/unit/{pass,reactions,strikes,openings,cut-replay}.test.mjs` to check contact speed, blade clearance, local recoil, damage, scoring and replay timing. The [pass tests](../tests/unit/pass.test.mjs) exercise both directions on all seven bosses. The [camera tests](../tests/camera/parts-camera.mjs) check visibility as a Titan falls and gets up around walls, trees and roofs.

Run `node tests/browser/blade-surface.cjs` for a second check against the textured meshes. It tests both directions on six body parts for all seven bosses and nine Swarm builds. In each pass it checks hand clearance during the reach, then intersects the finite blade segments with the posed triangles and measures how far the flash is from the skin. On the Swarm arm passes it tracks the scout past the returning fist for another 27 ticks.

For a visual check, follow the [movement study](design/console-study.md#blade-passes) in Inspect. Pause during a strike. Switch the camera back and forth, then seek past the hit and back to it. The two poses and cuts should stay aligned, and seeking should stay silent. To check actual play, run `npm run build && node tests/browser/body-parts.cjs && node tests/browser/skills.cjs`.

## Optional local editions

To make an offline copy with your own default soundtrack, place an AAC recording you can use at `local/openings.m4a`. Run `npm run build:personal` and `npm run test:personal`. The result is `offline/personal.html`. Keep that file private. The public web build and standard offline build use the bundled score. Git ignores both `local/` and `offline/`.

The [historical comparison tools](../studio/README.md#historical-comparisons) use archived builds that are optional for development and excluded from the standard checks.
