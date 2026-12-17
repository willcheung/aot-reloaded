import { V, tau, clamp } from "../shared.mjs";
import { blocks, surface } from "../world/ward.mjs";
import { bell } from "../game/swarm.mjs";
import { canShift, shiftRadius } from "../game/shift.mjs";

// North-up plan of the real streets. The player arrow is the direction of the
// camera, which can differ from both the scout and the course of a grapple.
export function radar(canvas, marks) {
  const ctx = canvas.getContext("2d");
  const radius = 154,
    point = new V(),
    direction = new V(),
    nodes = [];
  function diamond(x, y, r, color, width = 3) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function circle(x, y, r, color, fill = false, width = 2) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    if (fill) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
  function visible(origin, anchor) {
    const n = Math.ceil(origin.distanceTo(anchor) / 2.8);
    for (let i = 1; i < n; i++) {
      const u = i / n;
      const x = origin.x + (anchor.x - origin.x) * u,
        z = origin.z + (anchor.z - origin.z) * u;
      if (surface(x, z) > origin.y + (anchor.y - origin.y) * u) return false;
    }
    return true;
  }
  function contact(e, g, cam, n) {
    if (!nodes[n]) {
      const item = document.createElement("i");
      marks.append(item);
      nodes[n] = item;
    }
    const selected = e === g.e;
    const node = nodes[n];
    // A floating chevron identifies the chosen head. Clear it as the blue
    // strike indicator appears or a building blocks the view.
    point.copy(e.face);
    point.y += e.h * (e.low ? 0.21 : 0.166) + 0.51;
    const d = point.distanceTo(cam.position);
    node.hidden =
      !e.hp || d < 7 || d > 110 || (selected && (g.p.ready || g.p.pass || Math.abs(g.p.angle) > 1.41));
    if (node.hidden) return;
    if (!visible(cam.position, point)) {
      node.hidden = true;
      return;
    }
    point.project(cam);
    node.hidden = point.z >= 1 || point.z <= 0 || Math.abs(point.x) > 0.96 || Math.abs(point.y) > 0.89;
    if (node.hidden) return;
    node.className = (selected ? "chosen " : "") + (!e.normal ? "boss " : e.sieging ? "alarm " : "");
    node.style.transform =
      "translate(" + ((1 + point.x) * innerWidth) / 2 + "px," + ((1 - point.y) * innerHeight) / 2 + "px)";
  }
  return (g, cam) => {
    const { p, swarm: s } = g;
    const zoom = radius / Math.max(68, Math.hypot(p.pos.x, p.pos.z - 42) + 8);
    ctx.clearRect(0, 0, 340, 340);
    ctx.save();
    ctx.translate(170, 170);
    circle(0, 0, radius + 5, "#15191dd9", true);
    circle(0, 0, radius + 5, s.alarm > 0.1 ? "#ff7051" : "#f7da9bab", false, 3);
    circle(0, 0, radius - 2, "#cfba916e");
    ctx.beginPath();
    ctx.arc(0, 0, radius - 4, 0, tau);
    ctx.clip();
    ctx.fillStyle = "#c3bcb04f";
    for (const b of blocks) {
      if (Math.abs(b.x * zoom) > radius + 40 || Math.abs((b.z - 42) * zoom) > radius + 40) continue;
      ctx.fillRect((b.x - b.w / 2) * zoom, (b.z - 42 - b.d / 2) * zoom, b.w * zoom, b.d * zoom);
    }
    circle(0, 0, radius * 0.51, "#ffe6aa23", false, 1.5);
    function xy(v, r = 17) {
      const x = v.x * zoom,
        y = (v.z - 42) * zoom;
      const k = Math.min(1, (radius - r) / Math.max(1, Math.hypot(x, y)));
      return [x * k, y * k];
    }
    const [bx, by] = xy(bell);
    circle(bx, by, 18, "#ffc65836", true);
    circle(bx, by, 12, "#21180e", true);
    diamond(bx, by, 12, s.alarm ? "#ff6037" : "#ffd573", 5);
    circle(bx, by, 4, "#ffdb88", true);
    const spare = g.district.supply;
    if (spare && !spare.spent) {
      const [x, y] = xy(spare.pos);
      circle(x, y, 8, "#09272a", true);
      diamond(x, y, 6, "#77f7ff", 3);
    }
    if (canShift(g)) {
      const [x, y] = xy(g.e.pos);
      circle(x, y, zoom * shiftRadius(s), "#83cdff26", true);
      circle(x, y, zoom * shiftRadius(s), "#a0e3ffcf", false, 2.5);
    }
    for (const [i, e] of s.units.entries()) {
      contact(e, g, cam, i);
      if (!e.hp) continue;
      const [x, y] = xy(e.pos);
      if (e.sieging) circle(x, y, 10 + 4 * Math.sin(g.time * 9), "#ff9761", false, 3);
      const r = !e.normal ? 10 : e.id === "bulky" ? 8 : 6;
      circle(x, y, r + 2, "#280c0b", true);
      circle(
        x,
        y,
        r,
        e.stun ? "#bae0f7" : !e.normal ? "#ff425c" : e.id === "slender" ? "#ffba7c" : "#ff785b",
        true,
      );
      if (e === g.e) diamond(x, y, 15, "#fff9db", 3.5);
    }
    for (let i = s.units.length; i < nodes.length; i++) nodes[i].hidden = true;
    const [x, y] = xy(p.pos);
    cam.getWorldDirection(direction);
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(direction.x, -direction.z));
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(
      0,
      0,
      54,
      -Math.PI / 2 - clamp(cam.aspect * 0.52, 0.31, 1.14),
      -Math.PI / 2 + clamp(cam.aspect * 0.52, 0.31, 1.14),
    );
    ctx.closePath();
    ctx.fillStyle = "#a5effe35";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(10, 10);
    ctx.lineTo(0, 6);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.strokeStyle = "#102f42";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#8affff";
    ctx.fill();
    ctx.restore();
  };
}
