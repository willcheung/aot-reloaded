# Artwork and character inspection

[Project overview](../../README.md) · [Design references](references.md) · [Swarm studies](swarm-art.md)

[The texture registry](../../src/render/assets.js) maps the source images in [assets/textures](../../assets/textures/) to the game. Load images through that module so both the web and single-file builds pick up your changes. Check the [build script](../../scripts/build.cjs) before changing dimensions or file types.

| Source | Used for |
| --- | --- |
| [revised](../../assets/textures/revised/) | Seven Titan surfaces and the face atlas. |
| [cast](../../assets/textures/cast/) | Scout details and portrait art. |
| [swarm](../../assets/textures/swarm/) | The nine street Titan faces. [Character notes](swarm-art.md) describe their variation. |
| [ward](../../assets/textures/ward/) and [tree.png](../../assets/textures/tree.png) | Sky, façades, masonry, market details, trees and forest foliage. |

The [character code](../../src/characters/) shapes the meshes. [Animation](../../src/animation/) sets poses and joint motion. From the title screen, choose **Inspect** and rotate a model to see how those layers fit. Check the face, silhouette, feet and hands from the front and back. For War Hammer, press **4** twice to compare both sides of the grip. Use **Space** to freeze a frame.

After an edit, rebuild both editions and run the [web and offline checks](../testing.md). Test a flight in each map to see the materials in motion and at different distances.
