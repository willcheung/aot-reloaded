import { decay, smooth, V } from "../shared.mjs";
import { spring3, stepSpring } from "./spring.mjs";

const goal = new V();

// The eyes lead. The brows gather as the athlete loads a line, the jaw
// sets before the effort and the mouth parts on the exhale. Advance only
// on the simulation clock, including ticks skipped during an arena seek.
export function stepExpression(f, dt, cut) {
  const face = (f.expression ??= {
    muscles: spring3(4.3, 1),
    breath: 0,
    exertion: 0,
    pressure: 0,
  });
  const speed = smooth((f.wind[0].length() - 12) / 29);
  const pull = smooth(Math.max(f.catchLoad, f.tension * 0.65, f.pull * 0.61));
  const brace = smooth(Math.max(Math.abs(f.prep), pull, f.burst, cut));
  const hurt = smooth(f.flinch / 0.67);
  const work = Math.max(0.73 * f.run, speed * 0.51, brace, hurt);
  face.exertion += (work - face.exertion) * decay(work > face.exertion ? 4.6 : 0.96, dt);
  face.breath += dt * (2.41 + 4.63 * face.exertion);
  face.pressure = Math.max(brace, hurt, face.pressure * Math.exp(-4.9 * dt));
  const release = Math.max(0, face.pressure - brace);
  const air = (0.68 - 0.31 * Math.cos(face.breath)) * face.exertion;
  const running = smooth((f.run - 0.49) / 0.49) * (1 - smooth(f.weight * 1.8));
  const brow = Math.min(1, 0.42 * speed + 0.79 * brace + 0.17 * f.run + 0.44 * running + hurt);
  const jaw = Math.min(
    1,
    (0.51 + 0.24 * running) * air * (1 - brace) + 0.74 * release + 0.45 * cut + 0.55 * hurt,
  );
  const cheek = Math.min(1, 0.21 * running + 0.47 * speed + 0.64 * brace + 0.74 * hurt);
  stepSpring(face.muscles, goal.set(brow, jaw, cheek), dt);
}
