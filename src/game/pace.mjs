import { Quaternion } from "three";
import { lerp } from "../shared.mjs";

// The player's local best is a recording of the rendered pose. It has
// no physics body and never fires a hook, changes a score or plays audio.
// Each sample holds the clock, root position, hip translation and local
// rotations. 120 clock ticks per second match the simulation step.
const hz = 120,
  interval = hz / 24,
  limit = hz * 120,
  unit = 32767;
// The ghost format stores the original body rig. Render-only joints
// must never change the record width or displace an older run's limbs.
const bodyJoints = (bones) => bones.filter((bone) => !bone.userData.cosmetic);
const stride = (joints) => 7 + 4 * joints.length;
const tick = (time) => Math.round(time * hz);
function vector(a, p, scale) {
  a.push(Math.round(p.x * scale), Math.round(p.y * scale), Math.round(p.z * scale));
}
export function recorder(bones) {
  const joints = bodyJoints(bones);
  const width = stride(joints);
  let data = [],
    last = -interval;
  return {
    sample(time, finish = false) {
      const t = tick(time);
      if (t > limit) {
        data = null;
        return;
      }
      if (!data || (!finish && t - last < interval)) return;
      // A fractional crossing can round back to the previous tick.
      if (t === last) data.length -= width;
      data.push(t);
      vector(data, joints[0].position, 100);
      vector(data, joints[1].position, 4096);
      for (const { quaternion: q } of joints) {
        vector(data, q, unit);
        data.push(Math.round(unit * q.w));
      }
      last = t;
    },
    finish(time) {
      if (!data || last !== tick(time) || data.length < width * 2) return null;
      const bytes = new Uint8Array(Int16Array.from(data).buffer);
      let text = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return { version: 1, time, width, path: btoa(text) };
    },
  };
}
export function replay(record, best, bones) {
  const joints = bodyJoints(bones);
  const width = stride(joints);
  if (
    !record ||
    record.version !== 1 ||
    record.width !== width ||
    record.time !== best ||
    !Number.isFinite(best) ||
    best <= 0 ||
    tick(best) > limit ||
    typeof record.path !== "string" ||
    record.path.length > 3 * width * (limit / interval + 2)
  )
    return null;
  let data;
  try {
    data = new Int16Array(Uint8Array.from(atob(record.path), (c) => c.charCodeAt(0)).buffer);
  } catch {
    return null;
  }
  const end = data.length - width;
  if (end < width || data.length % width || data[0] !== 0 || data[end] !== tick(best)) return null;
  for (let i = 0; i <= end; i += width) {
    if (i && data[i] <= data[i - width]) return null;
    for (let j = i + 7; j < i + width; j += 4) {
      const len = data[j] ** 2 + data[j + 1] ** 2 + data[j + 2] ** 2 + data[j + 3] ** 2;
      if (Math.abs(len / (unit * unit) - 1) > 0.001) return null;
    }
  }
  let i = 0;
  const a = new Quaternion(),
    b = new Quaternion();
  function position(dst, j, scale, u) {
    const read = (k) => lerp(data[k], data[k + width], u) / scale;
    dst.set(read(j), read(j + 1), read(j + 2));
  }
  return (clock) => {
    if (clock < 0 || clock > best) return false;
    const t = Math.min(clock * hz, data[end]);
    while (i > 0 && t < data[i]) i -= width;
    while (i + width < end && t >= data[i + width]) i += width;
    const gap = data[i + width] - data[i];
    // No interpolation across a checkpoint reset and its 1.5 s penalty.
    if (gap > hz / 4 && t > data[i] && t < data[i + width]) return false;
    const u = (t - data[i]) / gap;
    position(joints[0].position, i + 1, 100, u);
    position(joints[1].position, i + 4, 4096, u);
    let j = i + 7;
    for (const joint of joints) {
      a.fromArray(data, j).normalize();
      b.fromArray(data, j + width).normalize();
      joint.quaternion.slerpQuaternions(a, b, u);
      j += 4;
    }
    return true;
  };
}
