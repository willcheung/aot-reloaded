# Bellfall

Run `npm run build:classic` in the repository root, then open `offline/classic/index.html` in Chrome with WebGL 2 enabled. The self-contained file includes the game, graphics, sounds and fonts. You can move it to another folder or computer. Local best scores belong to the browser profile and may reset if the file moves.

## First flight

Choose **Begin hunt**. Hold **Space** to fly toward the glowing diamond in the first warden’s chest. Click when the strike prompt turns blue. Keep holding Space after a hit to recover and reel back in. Later wardens guard one side. Hold the indicated **A** or **D** until you land the strike.

A toll and a red bar warn of a shockwave. Break an open core to interrupt it or press **Shift** just before the bar fills. Release the tether to recharge pressure. Landing restores pressure more quickly.

| Control | Action |
| --- | --- |
| W A S D | Move on foot or steer in flight |
| Space or right mouse | Hold to grapple the active core |
| Q | Hold to tether to a roof ahead |
| E | Jump from the ground or a roof |
| Left mouse or J | Strike |
| Shift | Dash in your movement direction |
| F | Toggle free look and target tracking |
| Mouse or arrows | Look around in free look |
| Escape or P | Pause |
| P or Resume | Continue |

Touch screens use directional arrows and separate Roof, Grapple, Dash and Strike buttons. Hold Grapple with one finger and steer with another. Landscape gives more room for the controls. Desktop has the full control set. On slower hardware, switch Graphics to Low in the title or pause menu.

## Hunts

- **Day** gives you three wardens with one, three and five core segments. There is no time limit.
- **Night** gives you 75 seconds of game time. The wardens have three, five and seven segments. A red shield deflects attacks until the shockwave passes. Dodge late and strike again.
- Speed at contact, the warden defeated and time left at victory affect your score. Both modes share one local record.

This is a short single-player arcade game with a single district. The city and characters render in real time. Character animation, scarf motion and architecture are procedural. Buildings have simplified collision surfaces. Scarf fabric, grapple lines and giant limbs can pass through scenery. The game has no online services or multiplayer.

## Development

Install dependencies once with `npm ci` in the repository root. Run these commands from this folder. The source uses JavaScript with Three.js and an esbuild bundler. The built HTML runs on its own.

- `npm test` checks roof geometry, targeting, guards, damage, dodge timing, defeat, timeout and both win paths.
- `npm run test:browser` drives the standalone file through Chrome with Playwright. It exercises day and night victories, menu actions, score persistence and emulated touch input. The screenshot scripts use the system’s temporary directory.
- `node view.cjs` captures the menu, opening rooftop and first grapple at 1440 × 900.

The four art textures in the shared texture folder and this folder are copies of the creator’s Last Wall environment assets. Bellfall has its own geometry, animation, rules and interface. Third-party notices are in [LICENSES.txt](../../LICENSES.txt) and in the HTML.
