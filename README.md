# Attack on Titan Reloaded

[Play in your browser](https://aot-reloaded.vibecodingdad.com/) · [Field guide](docs/playing.md) · [Run locally](#run-locally) · [Tests](docs/testing.md)

[![A scout on the rooftops of Vesper Ward faces the Attack Titan](web/rooftop.webp)](https://aot-reloaded.vibecodingdad.com/)

Grapple across the rooftops of Vesper Ward or swing through the giant trees of Elderwood. This single-player Three.js fan game works with a mouse and keyboard, touch controls or a gamepad.

| Mode | What to try |
| --- | --- |
| [Swarm](docs/playing.md#defend-the-bell) | Keep the bell standing. Pick supplies between waves and make the most of your Titan shift. |
| [Scout hunt](docs/playing.md#scout-hunt) | Take on seven Titans. Disable a leg, break a guard and swing around for a clear shot at the nape. |
| [Titan clash](docs/playing.md#titan-clash) | Fight as a Titan. Try the War Hammer’s Forge to draw your own creation. |
| [Flight trial](docs/playing.md#flight-trial) | Race through 20 forest gates and beat the ghost of your best flight. |

**First flight** — Choose **Scout hunt** and **Elderwood**. Hold **Space** to reel in, steer with **A** or **D**, then click or press **J** when the cue turns blue. Press **T** to change targets, **F** to toggle mouse capture and **Esc** to pause. See the [controls](docs/playing.md#controls) for touch and gamepad inputs.

## Run locally

Use Node.js 22 or newer and npm. The game needs a browser with WebGL 2.

```sh
git clone https://github.com/willcheung/aot-reloaded.git
cd aot-reloaded
npm ci
npm start
```

Open [localhost on port 4173](http://127.0.0.1:4173/). Set `PORT` to change the port. Run `npm run build:web` again after editing, then reload the page.

| Command | Result |
| --- | --- |
| `npm run build` | A self-contained `offline/index.html` that can be opened directly without a server. |
| `npm run build:web` | A static site in `dist/` with hashed assets and separate textures, fonts and music. [Vercel](vercel.json) uses this build. |
| `npm test` | Simulation, animation and collision tests using Node’s test runner. |
| `npm run qa` | Documentation, builds, automated gameplay and browser checks. See [test prerequisites](docs/testing.md). |

The game includes [*Bells of Vesper*](studio/score/README.md), an orchestral score that changes as you fight. **Settings → Choose audio** plays a track from your device for the current session. Audio you choose stays on your device.

## Find your way around

- [src/main.js](src/main.js) starts the game. [Simulation](src/simulation.mjs) connects [game rules](src/game/) to [the world](src/world/).
- [Characters](src/characters/), [animation](src/animation/) and [rendering](src/render/) turn the simulation into the 3D scene. See [the artwork guide](docs/design/art.md) for texture sources.
- [Interface](src/ui/), [sound](src/audio/) and [the HTML and CSS](web/) handle controls, menus and feedback.
- [Build scripts](scripts/), [tests](tests/) and [design notes](docs/design/references.md) cover development and verification.
- [Studio](studio/README.md) contains capture tools, editable timelines and score sources. [Classic](legacy/classic/README.md) preserves the early prototype.

This is an independent fan project unaffiliated with the creators or publishers of *Attack on Titan*. The series and its characters belong to their respective owners. See [third-party notices](LICENSES.txt) for software and asset credits.
