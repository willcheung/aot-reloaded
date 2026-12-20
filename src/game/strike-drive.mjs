// One short valve opening on a live Titan line. The choice belongs to
// this pass, so a second Scout, a retarget or a delayed render cannot
// change its takeoff. Clearance is checked again at actual contact.
export const strikeGas = 0.05; // Roughly 64 ms at the Hunt reel's normal flow.
export function launchStyle(p, pass, input) {
  if (p.cable !== "titan" || p.ground || p.gas < strikeGas) return null;
  if (pass.form !== "cross" || input.dive || Math.abs(input.x) > 0.8) return "drive";
  if (pass.wide) return "split";
  // Carry a fast entry over the shoulder. A more deliberate approach
  // or a countercut on the returning line opens into a side aerial.
  return pass.quick && !pass.crit ? "flip" : "wheel";
}

// The direct jet still produces thrust, but steering, a low target
// or a diving cut keeps its own line and body mechanics.
export function aerialCut(action) {
  return !!action?.launch && action.launch !== "drive";
}
