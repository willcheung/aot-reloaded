import { Vector3, MathUtils } from "three";
export const V = Vector3,
  pi = Math.PI,
  tau = pi * 2,
  rad = pi / 180;
export const { clamp, lerp, smoothstep } = MathUtils;
export const sat = (x) => clamp(x, 0, 1),
  decay = (rate, dt) => 1 - Math.exp(-rate * dt),
  smooth = (x) => smoothstep(x, 0, 1);
export function deltaAngle(a, b) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}
export function random(seed = 72259) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
