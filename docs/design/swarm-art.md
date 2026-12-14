# The ordinary Titans of Vesper Ward

## Source material

The player supplied three faces in motion, an open jaw, a running silhouette, two views of the forest group, and a comparison of unusual runs. These informed the expressions, proportions and gestures. The last image suggested both the backward lean with raised fingers and the sideways bank with arms spread.

The game embeds one [new nine-face texture](../../assets/textures/swarm/dazed.png) for the street Titans. Imagegen produced the 1,254 × 1,254 PNG in two passes. Each square is 418 pixels wide. The first pass established the characters. The second pushed the expressions and supplied the final texture. The reference stills and the earlier clothed models are outside the game bundle.

Pout, Trudge and Bank use [paired eye landmarks](../../src/characters/swarm-gaze.mjs) in the material. Each pair shares one gaze direction, even when one eyelid sits higher. The [browser test](../../tests/browser/expressions.cjs) checks the rendered pupils on Pout.

## In the game

| Slot | Gait | Detail to look for |
| --- | --- | --- |
| 01 | Pout | A vacant stare, a protruding lower lip and fists pumping toward the chest |
| 02 | Sway | A sideways grin, swinging hair and one wrist falling below the other |
| 03 | Howl | An open jaw and two hands waving above the shoulders |
| 04 | Prance | Skyward chin, loose belly, bent elbows and two pointing fingers |
| 05 | Drift | Bald head, missing teeth and a lopsided reach |
| 06 | Trudge | Bowl cut, broad jaw, dangling arms and short steps |
| 07 | Waddle | A squat body, clenched teeth and one raised index finger |
| 08 | Scuttle | Pursed mouth, hunched posture, high elbows and quick feet |
| 09 | Bank | Tongue out, arms extended and a long sideways lean |

[Profiles](../../src/characters/swarm-cast.mjs) set the proportions, colors and cadence. The [body](../../src/characters/swarm-body.js) connects shoulders, trunk and legs with shared rings of vertices. The [skin shader](../../src/characters/swarm-skin.js) supplies the chalk grain and bands of shadow. The Titans have smooth, stylized fantasy anatomy and no clothing. The [heads](../../src/characters/swarm-head.js) have individual face landmarks, a jaw hinge and sculpted hair where applicable.

[Poses](../../src/animation/swarm-motion.mjs) respond to stride phase and transfer control to the encounter animation as a Titan gets close. Feet travel relative to the moving body so the planted foot holds its ground. The [Group camera](../../src/characters/procession.js) tracks the runners on concentric paths. It switches to three rows on narrow screens. Zoom, orbit and pause use the same viewer as the bosses.
