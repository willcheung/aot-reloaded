# Visual and gameplay references

Attack on Titan Reloaded uses original gameplay code, a new scout, and a compact district. The Titan art adapts the images supplied with the request. The linked videos were sampled to study camera movement, timing, silhouettes, and lighting. The playable file contains no video footage.

## What the footage changed

| Reference | Observation and decision |
| --- | --- |
| [Revolution highlights](https://aotrevolution.com/) and [Beast sequence at 0:42](https://www.youtube.com/watch?v=RKOv4rCkhH8&t=42s) | Beast’s long wind-up gives the throw its weight. The game raises the throwing arm, shows the boulder, locks the target, and follows the projectile on a fixed arc. |
| [City flight at 1:14](https://www.youtube.com/watch?v=EEAh7q1NcA8&t=74s) | Rooflines and streaks of vapor make travel speed easier to judge. The scout leaves two short trails and banks toward the swing. |
| [Colossal footage at 0:35](https://www.youtube.com/watch?v=AMfUlsWhtNc&t=35s) | A steam burst makes the character’s size apparent. Colossal has a much wider effect and a longer warning than a close-range strike. |
| [Pursuit at 0:16](https://www.youtube.com/watch?v=owTNYRScZoE&t=16s) | The pursuit and transformation sequences informed the brief flash, debris, and skippable opening of a clash. |
| [Koei Tecmo game page](https://www.koeitecmoamerica.com/attackontitan3/us/) and [playlist](https://www.youtube.com/playlist?list=PLCLeSTzz6trbCa0ZmGd9jHjT7vZS5VVOf) | The console reference informed the close third-person viewpoint and the use of haze to distinguish the wall from the rooftops. |
| [Part 2 at 10:30](https://www.youtube.com/watch?v=SCNOlqRl1eY&t=630s) and [12:22](https://www.youtube.com/watch?v=SCNOlqRl1eY&t=742s) | The transition from streets to roofs and the orbit around a moving target informed the camera boom. AoT Evolution checks the nearby roofs, shortens the boom when obstructed, and widens the view during a fast pass. |
| [Part 6 at 11:36](https://www.youtube.com/watch?v=cp5k4MkDMaA&t=696s) and [Part 1 at 23:25](https://www.youtube.com/watch?v=4yhuXZRMNvo&t=1405s) | Fog, debris, and short impact effects separate the approach from the hit. In AoT Evolution, the camera steadies around the target and the strike window briefly slows time. |

## How the Swarm mission evolved

I revisited [the gameplay highlights](https://aotrevolution.com/) for the second pass. Three details changed how a run works.

| What was missing | What changed in AoT Evolution |
| --- | --- |
| A reason to switch targets | The [mission guide](https://official-attack-on-titans-revolution.fandom.com/wiki/Missions) describes defending a position, protecting an ally, and escorting civilians. In Swarm, street Titans approach a bronze bell from several directions. Defenders must decide when to leave a fight to stop an attack on the tower. |
| Information about the wider fight | The [objective display at 0:35](https://www.youtube.com/watch?v=AMfUlsWhtNc&t=35s) gives progress alongside the fight. AoT Evolution shows the number left, bell strength, and a bonus for two perfect cuts. The street map also previews how many enemies a shift could hit. |
| A way to specialize and earn a transformation | The [skill selection at 1:22](https://www.youtube.com/watch?v=RKOv4rCkhH8&t=82s) and [Revolution’s game description](https://www.roblox.com/games/13379208636/Attack-on-Titan-Revolution) prompted a choice after each wave. Repair the bell, improve the line, or stun nearby attackers. Regular and perfect cuts also charge one War Hammer shift. It uses the shape the player drew in the Forge. |

**What I would add next.** An escort through the market would turn the stationary defense into a moving one and give rooftop flanking a new purpose. After that, a second district with taller anchors would change the best flight lines. The current game is single-player. Cooperative play would require a separate networking project.

## Character details

The [portrait atlas](../../assets/textures/cast/portraits.png) and lineup informed the initial faces, relative sizes, and silhouettes. The additional reference set contains 15 boss images and six ordinary Titan references. The roster excludes Cart.

The street Titans have nine faces and nine sets of proportions across three movement classes. The [art and motion notes](swarm-art.md) show how the expressions, bare stylized bodies and odd strides came from the supplied references. Each Titan has its own stride length, foot lift and posture. The final wave uses all nine at once. Hands and heads follow the moving skeleton while the Titans run, turn or fall.

- **Female** has a layered blonde bob with a loose forward lock, blue irises, exposed red fibers around the eyes and arms, and pale shell panels. The supporting foot stays level as the other knee chambers for a high kick. Close-up and side view.
- **War Hammer** has a close white shell, shadowed sockets, a red barred mouth, striped throat, and a fluted hammer. The Forge turns drawn paths into real geometry. In Inspect, choose Attack to pause and rotate the creations. Mask and Imprint.
- **Jaw** uses a swept gold mane, ivory mask, hinged lower jaw with separate teeth, and curved claws on all four limbs. The pounce takes its height from the rival’s torso.
- **Beast** has a smaller head, high fur mantle, broad abdomen, long forearms, and splayed fingers. The boulder leaves the same hand used by the animated model.
- **Attack** combines dark layers, pointed ears, green eye glow, and exposed teeth. The scout can see the hair from the side and back during a pass. Approach and nape.
- **Armored** and **Colossal** have separate front and rear textures and distinct proportions. An armored shoulder rush closes distance while Colossal fills the skyline above the ward. Night approach.

## Asset provenance

The [art log](art.md) records the generated material sheets. Each body type has a lofted, skinned mesh. Front and rear texture projections share the same rest pose, and the head blends into a portrait texture. Procedural details include strands of hair, the Jaw Titan’s teeth, individual fingers and toes, the scout’s harness and scarf, and the growth of each crystal. A tree texture comes from the creator’s earlier local environment art.

[*Bells of Vesper*](../../assets/audio/bells-of-vesper.mp3) is a new composition. Its [score](../../studio/score/score.py) combines a synthesized choir with individual instrument recordings from [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE). The soundtrack contains no audio from the anime, the commercial games, or the videos. See [licenses](../../LICENSES.txt) for third-party asset, font, and software details.
