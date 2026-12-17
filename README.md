# Attack on Titan Reloaded

[Play in your browser](https://aot-reloaded.vibecodingdad.com/) · [Gameplay preview](https://vibecodingdad.com/static/images/projects/aot-reloaded.mp4) · [Field guide](docs/playing.md) · [Run locally](#run-locally)

Play as Mikasa Ackerman. Defend the bell in Vesper Ward, hunt seven Titans or race through the trees of Elderwood. This single-player Three.js fan game works with a mouse and keyboard, touch controls or a gamepad.

[![Mikasa faces the Attack Titan above the rooftops of Vesper Ward](web/rooftop.webp)](https://aot-reloaded.vibecodingdad.com/)

## Your first flight

Choose **Scout hunt → Elderwood → Daylight** for an untimed run. Pick a portrait to choose your first opponent.

1. Aim at a Titan until the ring turns gold, then hold **Space**. Steer past a shoulder with **A** or **D**. Release to coast and save gas. There’s one spare per run. Follow the gas marker, land beside the canister and press **B** to refill.
2. Click or press **J** when the nape cue turns **blue**. Aim for the star for a perfect cut. Stay hooked to make another pass.
3. If a hand covers the nape, press **T** to target that arm. Break the guard, then swing back behind the neck. Only nape hits take away health.

**Try a roof swing.** In Vesper Ward, tap **C** to jump and hold **E** for one right-hand swing. Let go early to keep your momentum. Press **Q** to catch a roof on the left. Holding a key never fires a second line.

**Try a combo.** Press **1** to Vault over a Titan. As the scout turns upside down, press **2** to queue Crosscut. Save **3** for Cyclone when several Titans crowd the bell.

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

**Watch the physics.** On the title screen, press **I** then **5** to drop a Titan onto the rooftops. Use the arrows to compare Attack, Armored and Colossal. Press **6** then **7** to follow Mikasa through two grapples and a rooftop landing. **L** toggles half speed. Pause with **Space** and drag to orbit. [More viewer controls](docs/playing.md#inspect-the-characters)

## Controls at a glance

| Input | Scout | Titan clash |
| --- | --- | --- |
| **W A S D** | Run or steer | Approach, retreat or circle |
| **Space** | Hold to grapple a nearby Titan or swing to scenery | Use a skill |
| **J** or left mouse | Strike on blue, parry on gold | Punch or chain a combo |
| **Q** / **E** | Q hooks left, E hooks right. Both catch roofs, walls and tall trees. | Cycle War Hammer creations |
| **C** / **Shift** | Jump or climb / dash | Guard / dodge |
| **P** or **Esc** | Pause and release the mouse | Pause |

Mouse play starts in free look. **F** toggles tracking. For a precise shot in Scout hunt or Swarm, turn off **Grapple assist** in Pause. **Space** will only catch the surface under the reticle. See [all controls](docs/playing.md#controls) for touch and gamepads.

Best scores and flight ghosts stay in this browser on this device. The [original score](studio/score/README.md) changes with the fight. **Settings → Choose audio** plays a local file for the current session without uploading it.

## Run locally

Use Node.js 22 or newer, npm and a WebGL 2 browser.

```sh
git clone https://github.com/willcheung/aot-reloaded.git
cd aot-reloaded
npm ci
npm start
```

Open [the local game](http://127.0.0.1:4173/). Set `PORT` to change the port. After editing, run `npm run build:web` and reload the page.

| Command | Result |
| --- | --- |
| `npm run build` | A self-contained `offline/index.html` that runs directly from disk. |
| `npm run build:web` | A static site in `dist/` with separately cached assets. [Vercel](vercel.json) uses this build. |
| `npm test` | Simulation, animation and collision tests using Node’s test runner. |
| `npm run qa` | Documentation, builds, camera and browser checks. See [test prerequisites](docs/testing.md). |

## Where to find things

- [Entry point](src/main.js) and [simulation](src/simulation.mjs) connect the [game rules](src/game/), [world](src/world/) and [controls](src/ui/).
- [Characters](src/characters/), [animation](src/animation/) and [rendering](src/render/) turn the simulation into the 3D scene. See the [artwork guide](docs/design/art.md) and [movement studies](docs/design/flight-references.md).
- The [fall solver](src/animation/fall.mjs) and [buildings](src/world/ward.mjs) share a 120 Hz clock. [Cannon ES](src/world/fracture.mjs) handles detached tiles, timber and wall sections at 90 Hz.
- [HTML and CSS](web/), [audio](src/audio/), [build scripts](scripts/) and [tests](tests/) handle menus, sound, builds and verification.
- [Studio](studio/README.md) contains capture tools, editable timelines and score sources. [Classic](legacy/classic/README.md) preserves the early prototype.

This is an independent fan project unaffiliated with the creators or publishers of *Attack on Titan*. The series and its characters belong to their respective owners. See [third-party notices](LICENSES.txt) for software and asset credits.
