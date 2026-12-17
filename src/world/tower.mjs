import { floorLevels } from "./ward.mjs";
import { pi } from "../shared.mjs";

// The same cut list builds both the intact tower and the rigid bodies.
// Each tier leaves the static batch once, when the support below fails.
// Tier 0 is the surviving plinth. Tier 4 carries the slate crown.
export const roofTaper = { eave: 0.7, lantern: 0.49, pinnacle: 0.015 };
export const stoneColors = {
  ashlar: 0xd8cdc1,
  trim: 0xeee1ca,
  arch: 0xe4d4c2,
  timber: 0x493531,
  eave: 0x596f81,
  lantern: 0x637c8e,
  pinnacle: 0x556d85,
  bell: 0xc48c49,
  finial: 0xd6a263,
};

export function towerParts(b, emit) {
  const { x, z, w, h, rise } = b;
  const half = w / 2;
  const add = (tier, kind, dx, y, dz, a, height, depth, yaw = 0) =>
    emit(tier, kind, x + dx, y, z + dz, a, height, depth, yaw);
  const corners = (tier, kind, y, size, height) => {
    for (const i of [-1, 1])
      for (const j of [-1, 1]) add(tier, kind, i * (half - 0.38), y, j * (half - 0.38), size, height, size);
  };
  const faces = (fn) => {
    for (let i = 0; i < 4; i++) {
      const yaw = (i * pi) / 2,
        s = Math.sin(yaw),
        c = Math.cos(yaw);
      fn((tier, kind, at, y, offset, width, height, depth) =>
        add(tier, kind, c * at + s * offset, y, c * offset - s * at, width, height, depth, yaw),
      );
    }
  };
  const cornice = (tier, h0) =>
    faces((place) => place(tier, "trim", 0, h0 - 0.245, half - 0.3, w - 0.6, 0.49, 0.88));
  const foundation = h * floorLevels[0];
  add(0, "ashlar", 0, foundation / 2, 0, w - 0.42, foundation, w - 0.42);
  corners(0, "trim", foundation / 2, 0.88, foundation);
  cornice(0, foundation);
  for (const tier of [1, 2]) {
    const lo = h * floorLevels[tier - 1],
      hi = h * floorLevels[tier];
    const row = (hi - lo - 0.49) / 2;
    for (let n = 0; n < 2; n++) {
      const y = lo + row * (n + 0.5);
      corners(tier, "trim", y, 0.82, row);
      const width = (w - 1.54) / 2;
      faces((place) => {
        for (const side of [-1, 1])
          place(tier, "ashlar", (side * width) / 2, y, half - 0.68, width, row, 0.94);
      });
    }
    cornice(tier, hi);
  }
  // Four arched openings with an actual bell suspended between the piers.
  const sill = h * floorLevels[2],
    space = h - sill - 0.49;
  const vault = Math.min(space * 0.46, 3.42),
    width = w - 1.54,
    post = (width - 4.62) / 2;
  corners(3, "trim", sill + space / 2, 0.82, space);
  faces((place) => {
    for (const side of [-1, 1])
      place(
        3,
        "ashlar",
        (side * (width - post)) / 2,
        sill + (space - vault) / 2,
        half - 0.68,
        post,
        space - vault,
        0.94,
      );
    place(3, "arch", 0, sill + space - vault / 2, half - 0.68, width, vault, 0.94);
  });
  cornice(3, h);
  const beam = sill + space * 0.75;
  add(3, "timber", 0, beam, 0, w - 1.64, 0.47, 0.55);
  add(3, "bell", 0, beam - 1.91, 0, 3.54, 3.45, 3.54);
  for (const side of [-1, 1]) add(3, "timber", 0, beam, side * (half + 0.11), 6.34, 0.143, 0.159);
  // Keep seams coincident so the three sections read as a single roof.
  let y = h,
    diameter = w;
  for (const [kind, ratio] of Object.entries(roofTaper)) {
    const height = (diameter * (1 - ratio) * rise) / w;
    add(4, kind, 0, y + height / 2, 0, diameter, height, diameter);
    y += height;
    diameter *= ratio;
  }
  corners(4, "trim", h + 1.21, 1.02, 2.42);
  corners(4, "pinnacle", h + 4.03, 1.17, 3.29);
  add(4, "finial", 0, h + rise + 0.82, 0, 0.17, 2.08, 0.17);
  return beam;
}
