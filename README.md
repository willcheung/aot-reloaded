# Attack on Titan Reloaded

[Play in your browser](https://aot-reloaded.vibecodingdad.com/) · [Gameplay preview](https://vibecodingdad.com/static/images/projects/aot-reloaded.mp4) · [Field guide](docs/playing.md) · [Run locally](#run-locally)

Play as Mikasa Ackerman. Defend the bell in Vesper Ward, hunt seven Titans or race through the trees of Elderwood. This single-player Three.js fan game works with a mouse and keyboard, touch controls or a gamepad.

[![Mikasa faces the Attack Titan above the rooftops of Vesper Ward](web/rooftop.webp)](https://aot-reloaded.vibecodingdad.com/)

## Your first flight

Aim at the nearest Titan in **Swarm**. When the ring turns gold, **hold Space** to grapple. **Click when the nape turns blue.** Release Space, aim at the next Titan and hold again.

**WASD** steers. **Shift** dodges a red warning. Try the optional moves when you want a different approach. **1** vaults behind a Titan, **2** cuts twice and **3** breaks a guard.

**[Try a leg combo](https://aot-reloaded.vibecodingdad.com/#leg-combo).** Choose **Begin hunt** with Attack selected. Press **T** once to select the leg, hold Space and click on blue twice, once per pass. When the knee gives way, the target returns to the nape. Click on the next blue opening for bonus points.

**Break a guard.** In Scout hunt, press **T** when the Titan covers its neck. Cut the guarding arm, then press **T** again to select the leg on the injured side. One more cut drops the Titan and gives you extra time at the nape. Armored and Colossal need at least one knockdown before the finishing blow.

**Try a corkscrew.** Jump from the starting roof, catch a side line with **Q** and release it at speed as you steer hard right with **D**. Leave room above the rooftops for the flip. Catch the next line with **E**.

**Try a roof swing.** In Vesper Ward, tap **C** to jump and hold **E** for one right-hand swing. Let go early to keep your momentum. Press **Q** to catch a roof on the left. Holding a key never fires a second line.

| [Scout hunt in Elderwood](docs/playing.md#scout-hunt) | [Flight trial at night](docs/playing.md#flight-trial) |
| --- | --- |
| ![The scout swings past the Colossal Titan’s shoulder](docs/images/forest.jpg) | ![A golden feather hangs inside a glowing forest gate](docs/images/flight.jpg) |

## Pick a mode

| Mode | Goal | Something to try |
| --- | --- | --- |
| [Swarm](docs/playing.md#defend-the-bell) | Survive three waves. The last brings nine street Titans and the boss you picked. | Build 12 charges with successful cuts. Press **V** near a group to shift into War Hammer once per defense. |
| [Scout hunt](docs/playing.md#scout-hunt) | Clear all seven bosses in the city or forest. Nightfall adds one HP per boss and gives you 130 seconds. | Target one leg until the knee folds. A roof or tree can catch the falling Titan, so watch where the nape lands. |
| [Titan clash](docs/playing.md#titan-clash) | Choose your Titan and opponent from 42 possible matchups. | Pick War Hammer, press **R** and draw a shape in the [Forge](docs/playing.md#make-a-custom-war-hammer-creation). Equip it and press **Space** to cast it. |
| [Flight trial](docs/playing.md#flight-trial) | Fly through 20 gates. Beat your own ghost or go for gold in 18 seconds. | Hold **Space** and **W**, then tap **J** as a gate turns gold. Steer through the feathers for extra speed. |

**Watch a perfect cut.** On the title screen, press **I**, **6**, then **8**. Choose **Leg** and turn on **Wide view** to see the knee fold on the second hit. Pause with **Space** and step with **,** and **.** to see the blades pass. For a rooftop collapse, open **Inspect** and press **5**. [Viewer controls](docs/playing.md#inspect-the-characters)

## Controls at a glance

| Input | Scout | Titan clash |
| --- | --- | --- |
| **W A S D** | Run or steer | Approach, retreat or circle |
| **Space** | Hold to grapple a nearby Titan or swing to scenery | Use a skill |
| **J** or left mouse | Strike on blue, parry on gold | Punch or chain a combo |
| **T** | Choose a leg, arm, face or nape. In Hunt, **R** returns to the nape. | — |
| **Q** / **E** | Q hooks left, E hooks right. Both catch roofs, walls and tall trees. | Cycle War Hammer creations |
| **C** / **Shift** | Jump or climb / dash | Guard / dodge |
| **P** or **Esc** | Pause and release the mouse | Pause |

Mouse play starts in free look. **F** toggles tracking. For a precise shot in Scout hunt or Swarm, turn off **Grapple assist** in Pause. **Space** will only catch the surface under the reticle. See [all controls](docs/playing.md#controls) for touch and gamepads.

The [original score](studio/score/README.md) changes with the fight. **Settings → Choose audio** plays a local file for the current session without uploading it.

## High scores

Press **H** or choose the trophy to see the global top ten. Scroll down or choose **View more** to see everyone else. Your rank and the gap to the next player stay in view. If you're in first place, chase the next milestone.

Each mode, hunt location and time of day ranks comparable runs together. Combat rewards the most points. Flight Trial rewards the fastest time, down to a hundredth of a second. Earlier runs win ties.

After a new best, enter up to ten characters. **Post** shares your name and result publicly. **Play again** and **Main menu** skip entry. On a controller, use up and down to change letters, left and right to move, X to delete, A to confirm and the right stick to scroll. The right bumper loads another ten.

One anonymous cookie identifies this browser on this site. Improving your score replaces your previous entry even if you change your name. Two players can use the same name. Switching browsers or clearing cookies creates a new identity.

The portable game works offline. Personal bests and flight ghosts stay on this device. A private window or blocked browser storage may keep results only for the session.

## Run locally

Use Node.js 22 or newer, npm and a WebGL 2 browser.

```sh
git clone https://github.com/willcheung/aot-reloaded.git
cd aot-reloaded
npm ci
npm start
```

Open [the local game](http://127.0.0.1:4173/). Set `PORT` to change the port. After editing, run `npm run build:web` and reload the page.

### Shared scores

`npm start` shares a development board across browsers connected to that server. Scores persist in the ignored file `local/leaderboard.json`. The public deployment uses [api/scores.js](api/scores.js) and a separate database. The portable build keeps personal records and hides the leaderboard.

For a public board, connect [Upstash Redis through Vercel](https://vercel.com/docs/redis) and set the server-only pair `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` or the integration's `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Never embed credentials in the game. [Redis REST](https://upstash.com/docs/redis/features/restapi) handles atomic updates. Vercel previews and production use distinct key prefixes. Test posting and reading from separate browser sessions on the preview before release.

Starting a web run requests a single-use ticket for its board. Public submissions include the display name and result, plus gate times and reset count for flights. The service checks input, elapsed time and submission limits. It does not verify a complete gameplay replay or authenticate names. Treat the board as casual competition.

| Command | Result |
| --- | --- |
| `npm run build` | A self-contained `offline/index.html` that runs directly from disk. |
| `npm run build:web` | A static site in `dist/` with separately cached assets. [Vercel](vercel.json) uses this build. |
| `npm test` | Simulation, animation and collision tests using Node’s test runner. |
| `npm run qa` | Documentation, builds, camera and browser checks. See [test prerequisites](docs/testing.md). |

## Where to find things

- [Entry point](src/main.js) and [simulation](src/simulation.mjs) connect the [game rules](src/game/), [world](src/world/) and [controls](src/ui/).
- [Characters](src/characters/), [animation](src/animation/) and [rendering](src/render/) turn the simulation into the 3D scene. See the [artwork guide](docs/design/art.md), [animation system](docs/design/movement.md) and [movement studies](docs/design/flight-references.md).
- The [fall solver](src/animation/fall.mjs) and [buildings](src/world/ward.mjs) share a 120 Hz clock. [Cannon ES](src/world/fracture.mjs) handles detached tiles, timber and wall sections at 90 Hz.
- [HTML and CSS](web/), [audio](src/audio/), [build scripts](scripts/) and [tests](tests/) handle menus, sound, builds and verification.
- [Studio](studio/README.md) contains capture tools, editable timelines and score sources. [Classic](legacy/classic/README.md) preserves the early prototype.

This is an independent fan project unaffiliated with the creators or publishers of *Attack on Titan*. The series and its characters belong to their respective owners. See [third-party notices](LICENSES.txt) for software and asset credits.
