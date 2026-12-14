import { swarmBody } from "./swarm-body.js";
import { eyelids, mikasaHead } from "./mikasa.js";
import { swarmHead } from "./swarm-head.js";
import { streetMaterial } from "./swarm-skin.js";
import { groom } from "./groom.js";
import { talons, fangs } from "./talons.js";
import { joinGrip } from "./palm.js";
import { fist } from "./fists.js";
import { bareFoot } from "./feet.js";
import { rig } from "../animation/rig.mjs";
import { throwingDigits } from "../animation/boulder.mjs";
import * as T from "three";
import { pi, tau, clamp, lerp, smooth, sat, random } from "../shared.mjs";
import { textures, relief } from "../render/assets.js";

const atlasMaterial = new Map();
let grainTexture;
function grain() {
  if (grainTexture) return grainTexture;
  const size = 256,
    pixels = new Uint8Array(size * size * 4),
    noise = random(40321);
  const streaks = Float32Array.from({ length: size }, () => noise() - 0.5);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let u = (x / size) * tau,
        v = (y / size) * tau;
      let d = 2.6 * Math.sin(2 * v + 1.2 * Math.cos(3 * u)) + 0.74 * Math.sin(5 * v + 2 * u);
      let a = (x + y * size) * 4;
      let roll = Math.cos(29 * u + 1.7 * d) + 0.7 * Math.cos(62 * u + 2.3 * d);
      pixels[a] = 255 * noise();
      pixels[a + 1] = clamp(128 + roll * 45 + streaks[(Math.round(x + d) + 256) % 256] * 118, 0, 255);
      pixels[a + 2] = noise() * 115 + 70 + 31 * Math.sin(14 * u + 3 * v + Math.sin(16 * v + 3 * u));
      pixels[a + 3] = 255;
    }
  let map = new T.DataTexture(pixels, size, size, T.RGBAFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return (grainTexture = map);
}
function portraitMat(map, faceMap) {
  const key = map;
  if (atlasMaterial.has(key)) return atlasMaterial.get(key);
  let m = new T.MeshStandardMaterial({ map, roughness: 0.74, metalness: 0.025 });
  if (map === textures.mikasa) m.userData.eyelid = { value: 0 };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.faces = { value: faceMap };
    shader.uniforms.closeEye = m.userData.eyelid ?? { value: 0 };
    shader.uniforms.grainMap = { value: grain() };
    shader.uniforms.eyeLight = {
      value:
        map === textures.attack
          ? 1
          : map === textures.jaw
            ? 2
            : map === textures.female
              ? 3
              : map === textures.war
                ? 4
                : 0,
    };
    shader.vertexShader =
      `
 attribute vec3 viewB;
 attribute vec3 portrait;
 attribute float shade;
 varying vec3 vRest;
 varying vec3 vAxis;
 varying vec3 vB;
 varying vec3 vFace;
 varying float vShade;
 ` +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
 vB=viewB;vFace=portrait;vShade=shade;vRest=position;vAxis=normal;`,
      );
    shader.fragmentShader =
      `
 uniform sampler2D faces;uniform float eyeLight;uniform float closeEye;
 uniform sampler2D grainMap;
 varying vec3 vRest;
 varying vec3 vAxis;
 varying vec3 vB;
 varying vec3 vFace;
 varying float vShade;
 ` +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
 vec3 surface=mix(texture2D(map,vMapUv).rgb,texture2D(map,vB.xy).rgb,smoothstep(-.31,.31,-vB.z));
 if(vFace.z>2.5){
   // Cool blue-black cut, with a broad highlight swept along each lock.
   float x=vFace.x+.17*sin(7.*vFace.y+vFace.x*.29);
   float band=1.-smoothstep(.24,1.6,fwidth(x));
   float fibres=.48*sin(2.6*x)+.26*cos(5.8*x)+.26*sin(9.7*x);
   float h=(vFace.y-.345-.018*sin(.7*x)-.007*cos(x*1.9))*11.;
   surface=vec3(.016,.017,.022)*(1.+.53*band*fibres+.22*cos(x*.78))
      +vec3(.051,.055,.074)*exp(-h*h)*(.65+.51*band*fibres);
 }else if(vFace.z>1.5){
   // Long dark hair has its own curved UV field. Filter out the narrow
   // highlights when a lock gets smaller than a pixel in play.
   float x=vFace.x+.22*sin(6.5*vFace.y+vFace.x*.24);
   float band=1.-smoothstep(.3,1.6,fwidth(x));
   float strand=.37*sin(x*2.13)+.29*cos(x*4.43)+.29*cos(x*7.6);
   float sheen=pow(max(0.,cos(10.*(vFace.y-.36)+x*.14)),8.);
   surface=vec3(.019,.0144,.0142)*(1.+.52*band*strand+.21*cos(x*.77))
     +vec3(.029,.024,.026)*sheen*(.72+.52*band*strand);
 }else if(vFace.z>.001)surface=mix(surface,texture2D(faces,vFace.xy).rgb,vFace.z);
 ${eyelids}
 // Fine detail is mapped in bind space. It stays fixed to the skin even
 // where the two painted views meet, including the shoulders and elbows.
 vec3 weights=vAxis*vAxis;
 weights/=max(.001,dot(weights,vec3(1.)));
 vec3 pos=vRest*1.62;
 vec3 weave=texture2D(grainMap,pos.zy).rgb*weights.x+texture2D(grainMap,pos.xz).rgb*weights.y+texture2D(grainMap,pos.xy).rgb*weights.z-.5;
 float fibre=eyeLight>3.5?.95:smoothstep(.046,.19,surface.r-surface.g);
 float grit=dot(weave,vec3(.171,.063+.282*fibre,.129))*(1.-.58*clamp(vFace.z,0.,1.));
 // Striations on the ivory fingers follow their bends in bind space.
 if(eyeLight>3.5&&vFace.z<0.){
   vec3 thread=texture2D(grainMap,vFace.xy).rgb-.5;
   grit+=clamp(-vFace.z,0.,1.)*dot(thread,vec3(.158,.373,.123));
 }
 surface*=1.+grit;
 // The hardened fingers and forearms follow their original skin weights.
 float hardened=0.;
 if((eyeLight>2.5&&eyeLight<3.5)||(eyeLight>.5&&eyeLight<1.5)){
  hardened=clamp(-vFace.z,0.,1.);
  float luma=dot(surface,vec3(.36,.46,.18));
  vec3 crystal=eyeLight<1.5?
    vec3(.534,.646,.777)*(.356+grit*.77+1.44*luma):
    vec3(.66,.755,.79)*(.58+grit+luma);
  surface=mix(surface,crystal,hardened);
 }
 diffuseColor.rgb*=surface*vShade;
 if(eyeLight>3.5){
  // The white casing has slightly cooler highlights than the skin beneath.
  float bone=smoothstep(.12,.55,surface.r+surface.b);
  diffuseColor.rgb*=mix(vec3(1.),vec3(1.08,1.16,1.31),bone);
 }else if(eyeLight>2.5&&vFace.z>.3){
  vec2 tex=vFace.xy*vec2(1774.,887.);
  vec2 spot=vec2(abs(tex.x-669.5)-71.6,tex.y-679.);
  float d=length(spot);
  float iris=(1.-smoothstep(8.4,11.8,d))*smoothstep(1.8,4.5,d);
  totalEmissiveRadiance+=iris*vec3(.024,.118,.182)+vec3(.54)*exp(-dot(spot+vec2(2.,-2.),spot+vec2(2.,-2.))/3.8);
 }else if(eyeLight>.5&&vFace.z>.19&&vFace.z<1.5){
  vec2 tex=vFace.xy*vec2(2172.,724.);
  vec2 spot=eyeLight<1.5?vec2(abs(tex.x-400.5)-110.5,tex.y-449.):vec2(abs(tex.x-1086.5)-107.,tex.y-421.);
  float d=dot(spot,spot),power=.72*exp(-d/83.)+.113*exp(-d/355.);
  totalEmissiveRadiance+=power*(eyeLight<1.5?vec3(.09,1.,.51):vec3(1.,.075,.012));
 }
 `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
 roughnessFactor=mix(roughnessFactor,.29,hardened);`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
 metalnessFactor=mix(metalnessFactor,.23,hardened);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
 #include <normal_fragment_maps>
 // Micro relief from the colour's local rate of change, in surface space.
 float ridge=dot(surface,vec3(.4,.45,.15))+grit*.48;
 vec3 kx=dFdx(-vViewPosition);
 vec3 ky=dFdy(-vViewPosition);
 vec3 sx=cross(ky,normal);
 vec3 sy=cross(normal,kx);
 vec3 grad=dFdx(ridge)*sx+dFdy(ridge)*sy;
 normal=normalize(normal-sign(dot(kx,sx))*clamp(grad/(max(length(sx),length(sy))+.000001),vec3(-.3),vec3(.3))*.78);
 if(hardened>0.){
   // A cool sky and a fine sun stripe reflected across each knuckle.
   vec3 reflected=reflect(-normalize(vViewPosition),normal);
   float sky=smoothstep(.04,.38,reflected.y);
   float key=pow(max(0.,dot(reflected,normalize(vec3(-.43,.77,.48)))),18.);
   totalEmissiveRadiance+=vec3(.76,.87,1.)*vShade*hardened*(.15*sky+.57*key);
 }
 `,
        );
  };
  atlasMaterial.set(key, m);
  return m;
}
// Interpolating lofts retain the profile ridges but avoid hard joins at knees and elbows.
function section(rows, y) {
  let i = 0;
  while (i < rows.length - 2 && y > rows[i + 1][0]) ++i;
  let b = rows[i],
    c = rows[i + 1],
    a = rows[Math.max(0, i - 1)],
    d = rows[Math.min(rows.length - 1, i + 2)];
  const s = c[0] - b[0],
    t = sat((y - b[0]) / s);
  return b.map((v, j) => {
    if (j === 0) return y;
    let h = ((c[j] - a[j]) * s) / (c[0] - a[0]),
      k = ((d[j] - v) * s) / (d[0] - b[0]);
    return lerp(v, c[j], smooth(t)) + t * (1 - t) * ((1 - t) * h - t * k);
  });
}
const bump = (x, y, cx, cy, w, h) => Math.exp(-(((x - cx) / w) ** 2 + ((y - cy) / h) ** 2));
const skulls = {
  // atlas radius, eye level, mouth, chin, nose projection and jaw half width
  attack: [266, 274, 517, 684, 0.41, 0.746],
  jaw: [289, 302, 449, 592, 0.26, 0.926],
  beast: [277, 280, 490, 634, 0.44, 0.81],
  female: [181, 209, 350, 437, 0.34, 0.68],
  armored: [176, 188, 338, 437, 0.34, 0.84],
  war: [164, 186, 368, 438, 0.25, 0.85],
  colossal: [153, 153, 325, 435, 0.42, 0.87],
};
const streetGeometry = new Map();
export function makeFigure(id, slot = 0) {
  const skeleton = rig(id, slot, true),
    p = skeleton.profile,
    rider = id === "rider",
    cat = id === "jaw",
    ape = id === "beast";
  const updated = p.revised !== undefined,
    faceMap = p.normal
      ? textures.swarmFaces
      : rider
        ? textures.mikasaFace
        : updated
          ? textures.revised
          : textures.faces;
  const map = p.normal ? faceMap : textures[p.map],
    height = p.normal ? null : relief(map),
    portrait = p.normal || rider ? null : relief(faceMap),
    { width: tw, height: th } = map.image;
  const { front, back, top, bottom, face, head: H } = p;
  const [chin, neck, shoulder, rib, waist, hip, seat, elbow, wrist, knee, ankle] = p.joints;
  const [S, P, R, W, B, N] = p.body,
    [U, A, E, L, F, Q, D, G] = p.arm,
    [J, K, Y, M, C, X, Z, O] = p.leg;
  const { root, bones: table, sides, ids, scale, list: bones } = skeleton;
  const { hips, spine, chest, neck: throat, head } = table;
  // Each silhouette uses the same skeleton as its moving collision targets.
  function bind(geo) {
    const material = p.normal ? streetMaterial(p, faceMap, grain()) : portraitMat(map, faceMap);
    const mesh = new T.SkinnedMesh(geo, material);
    mesh.add(hips);
    mesh.bind(new T.Skeleton(bones));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    root.scale.setScalar(p.height / 1.8);
    return { id, root, bones: table, sides, mesh, scale, profile: p, headH: H * scale };
  }
  if (p.normal && streetGeometry.has(p)) return bind(streetGeometry.get(p));
  const vertices = [],
    uv = [],
    rear = [],
    port = [],
    ao = [],
    indices = [],
    skin = [],
    weights = [];
  const push = (x, y, z, fx, fy, bx, by, c, fa, fb, blend, sh, attach) => {
    let n = vertices.length / 3;
    vertices.push(x * scale, (bottom - y) * scale, z * scale);
    uv.push(fx / tw, 1 - fy / th);
    rear.push(bx / tw, 1 - by / th, c);
    // Portrait weights in [0,1] sample the portrait atlas. Negative
    // weights mark hardening and 2 stores lock coordinates.
    if (blend < 0 || blend > 1) port.push(fa, fb, blend);
    else port.push(fa / faceMap.image.width, 1 - fb / faceMap.image.height, blend);
    ao.push(sh);
    const [a, b = a, t = 0, extra, share = 0] = attach;
    skin.push(ids.get(a), ids.get(b), extra ? ids.get(extra) : 0, 0);
    weights.push((1 - t) * (1 - share), t * (1 - share), share, 0);
    return n;
  };
  function chain(y, links) {
    for (let i = 1; i < links.length; i++) {
      let [j, mid, spread] = links[i];
      if (y < mid + spread) return [links[i - 1][0], j, smooth((y - mid + spread) / (2 * spread))];
    }
    return [links.at(-1)[0]];
  }
  function sweep(n, m, rows, sample, join = false, hole = null) {
    if (Array.isArray(join)) return joinGrip(indices, n, m, sample, join, hole);
    if (p.normal) {
      // A crowd can occupy the same frame. Keep the face profile and hands,
      // and use fewer sections on broad regions of the body.
      const detail = n === 88 ? 0.57 : 0.39;
      n = Math.max(6, Math.round(n * detail));
      m = Math.max(6, Math.round(m * detail));
    }
    // A palm shares the last forearm ring. Both sides of the crease
    // use exactly the same normals, UVs and moving skin weights.
    const base = vertices.length / 3 - (join ? n : 0);
    for (let i = join ? 1 : 0; i <= m; i++) {
      let t = i / m,
        y = lerp(rows[0][0], rows.at(-1)[0], t),
        r = section(rows, y);
      for (let j = 0; j < n; j++) {
        let a = (j * tau) / n;
        sample(r, Math.sin(a), Math.cos(a), t, a);
        if (i) {
          let p = base + i * n + j,
            q = base + i * n + ((j + 1) % n);
          indices.push(p - n, p, q, p - n, q, q - n);
        }
      }
    }
  }
  // Project both view sheets onto the same tangent ring, then use the local
  // luminance to displace it before skinning. No billboard follows the camera.
  function bodyPoint(
    x,
    y,
    z,
    c,
    attach,
    shadow = 1,
    tx = x,
    ty = y,
    detail = 1,
    bias = 0,
    center = 0,
    crystal = 0,
    fibreU = 0,
    fibreV = 0,
  ) {
    if (p.normal) {
      push(x, y, z, 0, 0, 0, 0, c, 0, 0, 0, shadow, attach);
      return;
    }
    if (rider && ty < 178) {
      // Neck between the jaw and scarf. Never project a second face here.
      const shade = 0.5 + 0.28 * smooth((y - 149) / 28);
      return push(x, y, z, front, 170, back, 150, c, 872 + tx * 2, 749 + (y - 153) * 2, 1, shade, attach);
    }
    let fx = front + tx,
      bx = back - tx + bias,
      by = ty;
    fx = height.inset(fx, ty, front + center);
    bx = height.inset(bx, by, back - center);
    let l = lerp(height(bx, by), height(fx, ty), 0.5 + c * 0.5);
    let d = clamp((l - 0.38) * 6, -2.5, 3) * detail;
    return push(x, y, z + c * d, fx, ty, bx, by, c, fibreU, fibreV, -crystal, shadow, attach);
  }
  if (p.normal) {
    const emit = ({ x, y, z, shade, bones }) => push(x, y, z, 0, 0, 0, 0, 0, 0, 0, 0, shade, bones);
    swarmBody({ p, table, sides, chain, section, indices, emit });
  } else {
    let bodyChain = [
      [throat],
      [chest, neck, N * 0.72],
      [spine, rib, (waist - rib) * 0.49],
      [hips, waist + 12, (hip - waist) * 0.56],
    ];
    let collar = lerp(neck, shoulder, id === "attack" ? 0.413 : 0.5),
      pec = lerp(shoulder, rib, 0.43);
    const body = ape
      ? [
          [60, 29, 32, 1],
          [77, 95, 49, 0],
          [103, 157, 69, 0],
          [151, 208, 89, 0],
          [193, 225, 113, 0],
          [243, 212, 124, 4],
          [306, 188, 114, 1],
          [392, 154, 111, 1],
          [458, 164, 117, 2],
          [515, 154, 105, 3],
          [571, 124, 97, 3],
          [624, 67, 53, 1],
          [641, 4, 6, 1],
        ]
      : [
          [chin - H * 0.85, N * 0.7, N * 0.78, 0],
          [chin - H * 0.27, N, N, 2],
          [neck, N * 1.11, N * 1.05, 0],
          [collar, S * (rider ? 0.68 : id === "attack" ? 0.896 : 0.84), P * 0.45, 0],
          [shoulder, S, P * 0.52, 0],
          [pec, P, P * 0.58, 0],
          [rib, R, R * 0.57, 0],
          [lerp(rib, waist, 0.65), W * 0.99, W * 0.66, 2],
          [waist, W, W * 0.69, 2],
          [lerp(waist, hip, 0.67), B * 0.99, B * 0.63, 0],
          [hip, B, B * 0.65, -3],
          [lerp(hip, seat, 0.54), B * 0.94, B * 0.58, -4],
          [seat - 6, B * 0.52, B * 0.42, 2],
          [seat + 4, 1, 1, 6],
        ];
    for (let k = 1; k < body.length; k++) body[k][0] = Math.max(body[k][0], body[k - 1][0] + 1);
    sweep(72, 98, body, ([y, w, d, z], u, c) => {
      let x = w * u,
        s = Math.abs(x),
        v = c * d + z;
      let zone = (y - rib) / (hip - rib);
      if (c > 0) {
        let breast = (rider ? 12 : 16) * bump(s, y, P * 0.48, pec + 6, P * 0.42, (rib - shoulder) * 0.45);
        let abs =
          (ape ? 0.25 : 1) *
          smooth(zone * 7) *
          smooth((1 - zone) * 4) *
          (5 + Math.sin(8 * pi * zone) * 2.5) *
          bump(s, y, W * 0.25, waist, W * 0.38, hip - waist + 20);
        let middle = -4 * bump(s, y, 0, pec + 10, P * 0.065, rib - shoulder + 25);
        let abdomen = ape ? 42 * bump(x, y, 0, 457, 142, 109) : 0;
        v += (breast + abs + middle + abdomen) * c;
      } else {
        v -=
          Math.abs(c) *
          (7 * bump(s, y, S * 0.45, pec, P * 0.37, 42) +
            8 * bump(s, y, B * 0.45, hip, B * 0.43, 41) -
            5 * bump(s, y, 0, rib, 7, hip - pec));
      }
      let sh =
        1.07 -
        0.29 * bump(x, y, 0, neck, 1.9 * N, H * 0.95) -
        0.23 * bump(s, y, S * 0.9, rib - A * 0.26, 27, 45);
      let tx = x * 0.945;
      if (c < 0 && (id === "attack" || id === "female" || id === "war")) {
        // Relief follows the two sloping shoulder blades down into the lats.
        const span = Math.abs(x) / S,
          t = (y - shoulder) / (waist - shoulder);
        const plane = bump(span, t, 0.63 - 0.37 * t, 0.192, 0.273, 0.33);
        const lat = bump(span, t, 0.82 - 0.442 * t, 0.482, 0.242, 0.26);
        const backLine = bump(span, t, 0.152 + 0.105 * (1 - t), 0.665, 0.115, 0.53);
        const cut = bump(span, t, 0.482 - 0.32 * t, 0.344, 0.062, 0.238);
        const center = bump(x, t, 0, 0.56, 6.5, 0.562);
        v += c * (10 * plane + 9.5 * lat + 5.3 * backLine - 3.4 * cut - 4.1 * center);
        sh *= 1 + c * (0.16 * cut + 0.165 * center + 0.136 * lat - 0.06 * plane);
      }
      if (y < shoulder) tx *= ape ? 0.88 : 0.91;
      if (y < neck && rider) tx *= 0.86;
      bodyPoint(
        x,
        y,
        v,
        c,
        chain(y, bodyChain),
        sh,
        tx,
        Math.min(seat - 7, cat ? Math.max(277, y) : y),
        rider ? 1.27 : 1.52,
      );
    });
  }
  const ht = chin - top;
  if (p.normal) {
    const emit = (x, y, z, fx, fy, strength, shade, attach, hair = 0) =>
      push(x, y, z, 0, 0, 0, 0, 0, fx, fy, hair ? -hair : strength, shade, attach);
    swarmHead({ p, sweep, emit, bones: table });
  } else if (rider) {
    mikasaHead({ p, sweep, push, bones: table });
  } else {
    const faceData = skulls[id];
    const [fw, eyes, mouth, gy, pr, jaw] = faceData;
    const topH = top + 2;
    const headRows = [
      [topH, 1, 1, -H * 0.13],
      [top + 0.05 * ht, 0.49, 0.63, -0.12],
      [top + 0.14 * ht, 0.79, 0.966, -0.106],
      [top + 0.28 * ht, 0.97, 1.16, -0.066],
      [top + 0.4 * ht, 1, 1.14, 0.02],
      [top + 0.53 * ht, 0.958, 1.085, 0.085],
      [top + 0.61 * ht, 0.941, 0.985, 0.18],
      [top + 0.72 * ht, 0.865, 0.865, 0.275],
      [top + 0.835 * ht, jaw, 0.713, 0.423],
      [top + 0.939 * ht, jaw * 0.66, 0.505, 0.56],
      [chin - 1, 0.274, 0.296, 0.676],
      [chin + 1, 0.04, 0.04, 0.7],
    ].map(([y, w, d, z], i) => [y, i ? w * H : 0.002, i ? d * H : 0.002, i ? z * H : z]);
    sweep(88, 74, headRows, ([y, w, d, z], u, c, t) => {
      let x = u * w,
        v = z + c * d,
        q = x / H,
        xa = Math.abs(q);
      let eye = cat ? 0.615 : face === 7 ? 0.49 : 0.53,
        mt = cat ? 0.824 : 0.805;
      let ty =
        t < eye
          ? lerp(10, eyes, t / eye)
          : t < mt
            ? lerp(eyes, mouth, (t - eye) / (mt - eye))
            : lerp(mouth, gy, (t - mt) / (1 - mt));
      if (cat && t < eye) ty = t < 0.42 ? lerp(16, 103, t / 0.42) : lerp(103, 302, (t - 0.42) / (eye - 0.42));
      let px = updated ? [400, 1086, 1811][p.revised] + q * fw : ((face % 4) + 0.5) * 443.5 + q * fw,
        py = updated ? ty : Math.floor(face / 4) * 443.5 + ty;
      let sc = Math.max(0, c);
      let nose = pr * 0.78 * bump(q, t, 0, 0.657, 0.176, 0.084) + 0.135 * bump(q, t, 0, 0.561, 0.135, 0.118);
      let brow = 0.085 * bump(xa, t, 0.4, 0.46, 0.367, 0.044);
      let socket = -0.087 * bump(xa, t, 0.388, eye, 0.21, 0.052);
      let cheek = 0.114 * bump(xa, t, 0.53, 0.622, 0.26, 0.06);
      let lips = 0.093 * bump(q, t, 0, mt, 0.47, 0.05) - 0.048 * bump(q, t, 0, mt, 0.45, 0.009);
      let mandible = 0.11 * bump(q, t, 0, 0.93, 0.42, 0.052);
      if (cat || ape) lips += (cat ? 0.054 : 0.139) * bump(q, t, 0, 0.75, 0.75, 0.154);
      v += sc * H * (nose + brow + socket + cheek + lips + mandible);
      let blend = smooth((c - 0.07) / 0.53) * smooth((t - 0.065) / 0.214);
      if (face === 7 || face === 6) blend *= smooth((t - 0.18) / 0.14);
      if (cat) blend = smooth((c + 0.06) / 0.44) * smooth((t - 0.29) / 0.122);
      let depth = blend ? portrait(px, py) : height(front + x * 0.93, y);
      v += sc * (depth - 0.4) * 3.2;
      if (id === "war") {
        // Keep the flutes pronounced when the player sees the lower mask edge-on.
        let bars = smooth((t - 0.708) * 28) * smooth((1 - t) * 19) * smooth((c - 0.31) * 5);
        v += bars * 2.2 * (depth - 0.27);
      }
      if (ape) v += H * 0.52;
      let link = [head],
        shade = 1.01;
      if (cat) {
        const hinge = smooth((c - 0.075) / 0.54);
        let bite = smooth((t - 0.806) * 29);
        link = [head, table.mandible, hinge * bite];
        let interior = smooth((t - 0.788) * 38) * smooth((0.863 - t) * 41) * hinge;
        v -= interior * 35;
        shade *= 1 - interior * 0.995;
        if (interior > 0.28) {
          px = 945 + x * 0.11;
          py = 305;
        }
      }
      push(
        x,
        y,
        v,
        height.inset(front + x * 0.934, y, front),
        y,
        height.inset(back - x * 0.91, y, back),
        y,
        c,
        px,
        py,
        blend,
        shade,
        link,
      );
    });
    if (cat) fangs({ sweep, push, head, mandible: table.mandible });
  }
  for (let { s, arm, fore, hand, thigh, shin, foot, toes, fingers } of sides) {
    if (!p.normal) {
      let armChain = [
        [chest],
        [arm, shoulder - A * 0.94, A * 0.9],
        [fore, elbow, L * 1.05],
        [hand, cat ? wrist - 0.81 * G : wrist, cat ? 1.13 * G : G],
      ];
      const len = elbow - shoulder,
        r = ape ? 0.89 : 1;
      const rows = [
        [shoulder - A * 1.04, U * 0.93, 0.001, 0.001, 0],
        [shoulder - A * 0.92, U * 0.96, A * 0.62, A * 0.57, 0],
        [shoulder - A * 0.53, U, A * 0.91, A * 0.92, 0],
        [shoulder, U, A, A * 1.11, 0],
        [shoulder + len * 0.21, lerp(U, E, 0.2), A * 0.88, A, 0],
        [shoulder + len * 0.42, lerp(U, E, 0.46), A * 0.77, A * 0.86, 0],
        [shoulder + len * 0.61, lerp(U, E, 0.63), A * 0.77, A * 0.9, 0],
        [elbow - L * 0.54, E - L * 0.18, L * 1.13, L * 1.19, -2],
        [elbow, E, L, L * 1.08, -3],
        [lerp(elbow, wrist, 0.19), lerp(E, F, 0.71), Q * 0.97, Q, 1],
        [lerp(elbow, wrist, 0.38), F, Q, Q * 1.12, 2],
        [lerp(elbow, wrist, 0.7), lerp(F, D, 0.54), lerp(Q, G, 0.56), lerp(Q, G, 0.51), 4],
        [wrist - G * 0.52, D - G * 0.077, G * 1.08, G * 1.21, 4],
        [wrist, D, G, G * 1.11, 5],
        ...(rider || cat || ape
          ? [
              [wrist + G * 0.53, D, G * 0.79, G * 0.87, 6],
              [wrist + G * 0.78, D, 2, 2, 6],
            ]
          : []),
      ];
      for (let i = 1; i < rows.length; i++) rows[i][0] = Math.max(rows[i][0], rows[i - 1][0] + 0.5);
      const flex = id === "attack" ? 1 : id === "female" ? 0.6 : id === "war" || cat ? 0.47 : 0;
      sweep(36, id === "attack" ? 113 : 59, rows, ([y, x, w, d, z], u, c) => {
        const restWidth = w;
        if (flex) {
          // Keep the cap round when the upper arm rises. Offset the
          // two muscle silhouettes rather than widening the whole limb.
          const v = (y - shoulder) / len;
          const cap = Math.exp(-((v / 0.247) ** 2));
          const belly = Math.exp(-(((v - 0.564) / 0.275) ** 2));
          const taper = Math.exp(-(((y - elbow - 0.42 * (wrist - elbow)) / (0.321 * (wrist - elbow))) ** 2));
          w *= 1 + flex * (0.165 * cap + 0.247 * belly - 0.087 * taper);
          d *= 1 + flex * (0.156 * cap + 0.181 * belly - 0.097 * taper);
          z += flex * 4.8 * belly;
        }
        const lifted = id === "attack" ? 9.4 * smooth((shoulder + 0.68 * A - y) / (1.28 * A)) : 0;
        let biceps = bump(y, Math.abs(u), shoulder + len * 0.59, 0.18, len * 0.21, 0.58);
        let sh = 0.99 - 0.21 * bump(u * s, y, -0.86, shoulder + A, A, 28);
        let plate = 0;
        if (id === "attack") {
          // Give the elbow a continuous contour as the forearm turns.
          const joint = Math.exp(-(((y - elbow) / (L * 0.92)) ** 2));
          const cuff = Math.exp(-(((y - wrist) / (G * 1.52)) ** 2));
          w *= 1 + 0.18 * joint + 0.081 * cuff;
          d *= 1 + 0.132 * joint + 0.048 * cuff;
        }
        if (id === "attack" && y > elbow) {
          const t = (y - elbow) / (wrist - elbow);
          const ridge = 0.074 * s * u + 0.039 * c;
          plate = smooth((t - 0.268 + ridge + 0.032 * Math.sin(23 * u)) / 0.163);
          const line = t + 0.71 * ridge;
          const band = line < 0.7 ? line - 0.552 : line - 0.825;
          const seam = 1 - smooth(Math.abs(band) / 0.031);
          const rim = 1 - smooth(Math.abs(band - 0.037) / 0.032);
          const bevel = plate * (0.041 + 0.023 * Math.cos(21 * c) - 0.081 * seam + 0.032 * rim);
          w *= 1 + bevel;
          d *= 1 + bevel;
          sh *= 1 - 0.85 * seam + 0.24 * rim;
        }
        let tx = s * x + u * w * (rider ? 0.87 : 0.88) * r;
        let ty = y;
        if (!rider) {
          // The top of a rounded deltoid must sample the full painted cap, not
          // a narrow row. Arc length also distributes pixels around the sides.
          const cap = smooth((shoulder + 0.29 * A - y) / (A * 1.12));
          const ring = (2 * Math.asin(clamp(u, -1, 1))) / pi;
          const circum = u * 0.51 + ring * 0.49;
          tx = s * x + circum * restWidth * 0.913 * r;
          tx = lerp(tx, s * U * 0.934 + circum * restWidth * 0.78, cap);
          ty = y + cap * A * ((ape ? 0.39 : 0.201) + u * s * 0.107 + Math.abs(c) * 0.049);
        }
        bodyPoint(
          x * s + u * w,
          y - lifted,
          z + c * (d + biceps * 4),
          c,
          chain(y, armChain),
          sh,
          tx,
          ty,
          1.34 * smooth(w / 6),
          0,
          s * x,
          plate,
        );
      });
    }
    if (cat) talons({ s, hand, foot, toes, wrist, ankle, D, Z, push, sweep, bodyPoint });
    else if (!rider && !ape && !p.normal) {
      fist({
        s,
        hand,
        fingers,
        h: p.hand,
        id,
        D,
        wrist,
        G,
        bodyPoint,
        sweep,
        wristStart: vertices.length / 3 - 36,
      });
    } else {
      let h = p.hand;
      const palm = [
        [wrist - G * 0.36, D, G * 0.8, G * 1.06, 5],
        [wrist + G * 0.12, D, G * 1.06, G * 1.29, 6],
        [wrist + h * 0.99, D + h * 0.11, h * 0.85, h * 1.1, 6],
        [wrist + h * 1.44, D + h * 0.18, h * 0.82, h * 1.13, 6],
        [wrist + h * 1.82, D + h * 0.23, h * 0.35, h * 0.79, 6],
        [wrist + h * 1.9, D + h * 0.23, 1, 1, 6],
      ];
      sweep(28, 20, palm, ([y, x, w, d, z], u, c) => {
        let tx = D + (x - D) * (ape ? -0.96 : 0.45) + u * w * s * 0.65;
        const grip = ape && s === 1;
        const t = (y - wrist) / h;
        if (grip) {
          // Carry the tendons along the back of the hand into the first
          // joint and scallop the webbing between neighboring fingers.
          const knuckles = Math.sin((c * d * Math.PI) / (0.604 * h)) ** 2;
          const back = smooth(u) * smooth(t);
          x -= h * back * (0.43 - 0.071 * knuckles);
          y += h * (knuckles - 0.42) * 0.09 * smooth(t - 0.6);
          tx = D - h * (0.31 + 0.37 * t + c * 0.46);
        }
        bodyPoint(
          s * x + u * w,
          y,
          z + c * d,
          c,
          [hand],
          grip ? 0.94 + 0.095 * u : 0.94,
          tx * s,
          grip ? wrist + h * (0.31 + 0.59 * t) : Math.min(wrist + 1.3 * h, y),
          1,
          0,
          s * D,
        );
      });
      function digit(j, t) {
        const d = fingers[j < 0 ? 4 : j];
        if (!d) return [hand];
        if (t < 0.23 || d.thumb) return [hand, d.knuckle, smooth(t / 0.23)];
        return [d.knuckle, d.tip, smooth((t - 0.38) / 0.24)];
      }
      const tight = p.normal && (p.gait === "Pout" || (p.gait === "Waddle" && s < 0));
      if (ape && s === 1) {
        for (const [j, { links }] of fingers.entries()) {
          const { base, width, length, joints, thumb } = throwingDigits[j];
          const chainLinks = [[hand], ...links.map((bone, i) => [bone, joints[i].offset, width * 1.19])];
          // Rounded pads with a slight swelling over each knuckle. The
          // first ring is buried in the palm, even at full opposition.
          sweep(20, 39, [[-width * 0.77], [length]], ([at], u, c, t) => {
            const crease = Math.min(...joints.map(({ offset }) => Math.abs(at - offset)));
            const joint = Math.exp(-((crease / (width * 0.68)) ** 2));
            const fold = Math.exp(-(((crease - width * 0.56) / (width * 0.18)) ** 2));
            const cap = Math.sqrt(1 - smooth((at - length + width * 0.8) / (width * 0.8)));
            const pad = 0.096 * Math.sin(3 * pi * t) ** 2;
            const nail = smooth((u - 0.58) * 3.3) * smooth((t - 0.823) / 0.047) * smooth((1 - t) / 0.051);
            const radius = h * width * (1 - 0.218 * t + 0.178 * joint - 0.047 * fold + pad) * cap;
            bodyPoint(
              D + base.x * h + radius * (u + 0.087 * nail + 0.103 * joint),
              wrist + (at - base.y) * h,
              3 + base.z * h + radius * c,
              c,
              chain(at, chainLinks),
              (0.94 + 0.13 * u - 0.19 * fold + 0.4 * nail) * (0.87 + 0.13 * smooth(t * 6)),
              D - h * (0.33 + 0.14 * j + 0.38 * t) + u * radius * 0.89,
              wrist + h * (0.65 + t * (thumb ? 0.83 : 1.18)),
              0.32 * cap,
              0,
              D,
            );
          });
        }
      } else if (tight) {
        // The knuckles turn under the palm. Use an arc frame for the bent fingers
        // to avoid flattening them where they turn back toward the wrist.
        for (let j = 0; j < 4; j++) {
          const rz = (1.5 - j) * h * 0.537;
          let radius = [0.673, 0.707, 0.666, 0.562][j];
          sweep(13, 23, [[0], [1]], (_, u, c, t) => {
            const q = t * pi * 1.048,
              r = h * (0.287 + 0.036 * Math.cos(t * 5 * pi)) * (1 - 0.937 * smooth((t - 0.79) / 0.21));
            const reach = h * radius;
            let dx = (D + h * 0.666 - reach * (1 - Math.cos(q))) * s + r * u * Math.cos(q);
            let y = wrist + h * (1.29 - 0.044 * j) + (reach + r * s * u) * Math.sin(q);
            let z = 6 + rz + c * r;
            bodyPoint(
              dx,
              y,
              z,
              c,
              digit(j, t),
              (0.87 + 0.11 * Math.cos(0.45 * j)) * (1 - 0.53 * c ** 4),
              s * (D + h * 0.18) + r * u,
              wrist + h * (0.7 + 0.23 * t) + r * c,
              0.2,
              0,
              s * D,
            );
          });
        }
        sweep(15, 20, [[0], [1]], (_, u, c, t) => {
          let r = h * 0.393 * (1 - 0.28 * t) * (1 - 0.96 * smooth((t - 0.74) / 0.26));
          let x = s * (D - h * (0.099 + 1.01 * Math.sin(pi * t * 0.582))) + r * u;
          let y = wrist + h * (0.57 + 1.031 * smooth(t)) + r * c;
          let z = 6 + h * (0.814 + 0.33 * Math.sin(t * pi) - 0.986 * t);
          bodyPoint(
            x,
            y,
            z,
            0.5,
            digit(4, t),
            1,
            s * (D + h * 0.09) + r * u,
            wrist + h * 0.89 + r * c,
            0.28,
            0,
            s * D,
          );
        });
      } else {
        // The four fingers arc towards the palm. The opposable thumb has its own saddle.
        const point = p.gait === "Prance" || (p.gait === "Waddle" && s > 0);
        for (let j = -1; j < 4; j++) {
          if (point && j < 0) {
            // The raised thumb goes across the palm, so rotate its section
            // with the knuckle instead of extruding it along the other digits.
            sweep(26, 35, [[0], [1]], (_, u, c, t) => {
              const radius =
                h *
                (0.409 - 0.145 * t + 0.025 * Math.cos(t * pi * 4)) *
                Math.sqrt(1 - smooth((t - 0.808) / 0.192));
              const x = s * (D - h * (0.163 + 0.365 * t)) + u * radius;
              const y = wrist + h * (0.682 + 1.024 * t) - c * radius * 0.793;
              const z = 6 + h * (0.636 + 1.424 * t - 0.126 * Math.sin(pi * t)) + c * radius * 0.609;
              bodyPoint(x, y, z, c, digit(j, t), 0.87 + 0.105 * t);
            });
            continue;
          }
          let thumb = j < 0,
            rz = thumb ? h * 0.37 : (1.46 - j) * h * 0.524;
          let long = ape
              ? thumb
                ? 2.29
                : [3.69, 4.08, 3.83, 3.22][j]
              : thumb
                ? 1.56
                : rider
                  ? 0.92
                  : [1.86, 2.09, 1.97, 1.55][j],
            base = thumb ? 0.43 : 1.3;
          let rad = h * (ape ? 1.145 : 1) * (thumb ? 0.39 : j === 3 ? 0.251 : 0.29);
          sweep(
            point ? 24 : 10,
            point ? 29 : 14,
            [
              [0, 1],
              [1, 1],
            ],
            (_, u, c, t) => {
              let q = smooth(t),
                d = rad * (1 - 0.37 * q + 0.104 * Math.cos(4 * pi * t)) * (0.04 + 0.96 * smooth((1 - t) * 6));
              let curl = ape
                ? thumb
                  ? 0.24 + t * 1.12
                  : 0.15 + t * t * 0.54
                : thumb
                  ? 0.17 + q * 0.86
                  : (rider ? 0.87 : 1.26) * q ** 1.72;
              if (p.normal) {
                if (point) {
                  curl = j === 0 ? 0.075 * q : 1.21 * smooth(t * 1.49);
                  d =
                    rad *
                    (1 - 0.154 * q + 0.074 * Math.cos(4 * pi * t)) *
                    Math.sqrt(1 - smooth((t - 0.853) / 0.147));
                } else curl = thumb ? 0.114 + q * 0.73 : (0.44 + 0.132 * j) * q;
              }
              let x =
                s * (D + h * (thumb ? -0.18 : 0.31) - h * curl + (ape && !thumb ? (j - 1.5) * t * 8 : 0)) +
                u * d;
              let y = wrist + h * (base + long * (t - (ape ? 0.08 : rider ? 0.54 : 0.34) * t ** 3));
              let z = 6 + rz * (ape ? 1 + t * 0.438 : 1) + c * d + (thumb ? h * t * (ape ? 1.68 : 0.82) : 0);
              if (p.normal) {
                if (point) {
                  if (j === 0) y = wrist + h * (1.26 + 2.05 * t);
                  if (j > 0) y = wrist + h * (1.26 + 0.83 * Math.sin(t * 2.94) - 0.09 * j * t);
                } else if (!thumb) {
                  y += h * 0.41 * t;
                  z += h * (1.49 - j) * 0.223 * q;
                }
              }
              let tx = s * (D + h * (ape ? -0.69 : 0.14)) + u * d * 0.9;
              bodyPoint(
                x,
                y,
                z,
                c,
                digit(j, t),
                0.81 + 0.14 * (j % 2 === 0),
                tx,
                wrist + (ape ? 0.64 + t : 0.48 + t * 0.65) * h,
                1,
                0,
                s * D,
              );
            },
          );
        }
      }
    }
    if (!p.normal) {
      const legChain = [
        [hips],
        [thigh, hip - K * 0.13, K * 0.92],
        [shin, knee, M * 0.98],
        [foot, ankle, O * 1.15],
      ];
      const gap = knee - hip;
      let legs = [
        [hip - K * 0.94, J * 0.86, 0.001, 0.001, 0],
        [hip - K * 0.69, J * 0.97, K * 0.71, K * 0.8, -1],
        [hip, J, K * 0.98, K * 1.19, -3],
        [hip + gap * 0.2, J * 0.99, K, K * 1.19, -3],
        [hip + gap * 0.43, lerp(J, Y, 0.4), K * 0.996, K * 1.16, 0],
        [hip + gap * 0.65, lerp(J, Y, 0.69), K * 0.89, K * 1.05, 3],
        [knee - M * 0.66, Y - M * 0.11, M * 1.07, M * 1.19, 4],
        [knee, Y, M, M * 1.15, 6],
        [knee + M * 0.74, Y + 1, M * 0.92, M, 4],
        [lerp(knee, ankle, 0.32), C, X, X * 1.12, -4],
        [lerp(knee, ankle, 0.46), C + 1, X * 0.97, X * 1.07, -6],
        [lerp(knee, ankle, 0.65), lerp(C, Z, 0.47), lerp(O, X, 0.57), lerp(O, X, 0.59), -5],
        [ankle - O * 0.77, Z, O * 0.98, O * 1.1, -2],
        [ankle, Z, O * 1.16, O * 1.27, -2],
        [ankle + O * 0.92, Z, O * 0.78, O * 0.8, -2],
        [ankle + O * 1.31, Z, 1, 1, -2],
      ];
      for (let i = 1; i < legs.length; i++) legs[i][0] = Math.max(legs[i][0], legs[i - 1][0] + 0.4);
      sweep(40, 78, legs, ([y, x, w, d, z], u, c) => {
        let tx = s * x + u * w * (rider ? 0.91 : 0.9);
        if (cat) {
          // The folded hind leg exposes the top ring of the thigh. Keep
          // the UV on the hip rather than the painted contour of the waist.
          const cap = smooth((hip + K * 0.81 - y) / (K * 1.37));
          tx = lerp(tx, s * J * 0.76 + u * w * 0.65, cap);
        }
        if (id === "attack" || id === "female") {
          const sweep = bump(y, s * u, hip + gap * 0.46, 0.41, gap * 0.35, 1.51);
          const inner = bump(y, s * u, hip + gap * 0.77, -0.79, gap * 0.173, 0.72);
          const factor = id === "attack" ? 1 : 0.42;
          w *= 1 + factor * (0.21 * sweep + 0.17 * inner);
          d *= 1 + factor * (0.13 * sweep + 0.07 * inner);
        }
        if (y > seat && y < knee && tx * s < 7) tx = 7 * s;
        let vent = 4 * bump(u * s, y, 0.09, knee, 1, M * 0.86);
        let fold = 0;
        if (c < 0 && (id === "attack" || id === "female" || id === "war")) {
          const t = (y - knee) / (ankle - knee);
          fold = bump(u * s, t, -0.03, 0, 0.49, 0.081) + 0.57 * bump(u * s, t, -0.124, 0.375, 0.124, 0.195);
          d +=
            5.7 * bump(u * s, t, -0.347, 0.29, 0.34, 0.132) +
            4.8 * bump(u * s, t, 0.27, 0.351, 0.42, 0.132) -
            4 * fold;
        }
        let sh = 1 - 0.22 * bump(y, u * s, hip, -0.75, 74, 0.84) - 0.18 * fold;
        bodyPoint(
          x * s + u * w,
          y,
          z + c * d + Math.max(c, 0) * vent,
          c,
          chain(y, legChain),
          sh,
          tx,
          y,
          1.35 * smooth(w / 6),
          0,
          s * x,
        );
      });
    }
    if (cat) continue;
    if (!rider) {
      bareFoot({
        side: s,
        bone: foot,
        center: Z,
        radius: O,
        ankle,
        bottom,
        top,
        ape,
        attack: id === "attack",
        sweep,
        bodyPoint,
      });
      continue;
    }
    let length = bottom - ankle;
    let shoe = O * 1.31;
    let footrows = [
      [ankle - 8, Z, 1, 1, -2],
      [ankle + 2, Z, O * 0.92, O * 1.16, 0],
      [ankle + length * 0.33, Z, O * 1.1, O * 1.47, O * 0.18],
      [ankle + length * 0.55, Z + 1, shoe * 0.84, O * 1.97, O * 0.66],
      [ankle + length * 0.73, Z + 3, shoe, O * 2.38, O * 1.1],
      [bottom - 4, Z + 4, shoe, O * 2.33, O * 1.13],
      [bottom - 1, Z + 4, shoe * 0.94, O * 2.29, O * 1.13],
      [bottom, Z + 4, 0.1, 0.1, O],
    ];
    sweep(32, 28, footrows, ([y, x, w, d, z], u, c) => {
      let dx = u * w;
      let tx = s * x + dx * (c >= 0 ? 0.875 : 0.76);
      bodyPoint(s * x + dx, y, z + c * d, c, [foot], 0.9, tx, Math.min(bottom - 5, y), 0.9, 0, s * x);
    });
  }
  // Profile hair and ears remain volumetric when the player orbits the head.
  const rand = random(292 + H);
  function strand(start, end, width, tx, ty, color = 1, attach = head, depth = 0.6) {
    const [x, y, z] = start,
      [ex, ey, ez] = end;
    // Each tapered lock samples a different strip of the supplied hair or mane.
    const origin = 2 * 443.5 + 198 + (rand() - 0.5) * 44;
    sweep(
      7,
      10,
      [
        [0, 0],
        [1, 0],
      ],
      (_, u, c, t) => {
        let w = width * (0.024 + 0.98 * Math.sin((t * 0.967 + 0.033) * pi) ** 0.68);
        let x1 = lerp(x, ex, t) + u * w + Math.sin(pi * t * 2.21) * width * 0.46,
          y1 = lerp(y, ey, t),
          z1 = lerp(z, ez, t) + c * w * depth;
        let px = tx + u * width * 0.55,
          py = ty + (t - 0.5) * width * 1.38;
        let dx = lerp(x, ex, 0.5) < 0 ? -1 : 1;
        x1 += dx * Math.sin(pi * t) * 0.71 * width;
        z1 += width * 0.7 * Math.sin(pi * t) * Math.sign(ez);
        let tu = origin + u * (4 + width * 0.48) + t * 3;
        let tv = lerp(6, 78, t);
        push(
          x1,
          y1,
          z1,
          front + px,
          py,
          back - px,
          py,
          c,
          tu,
          tv,
          0.79,
          color * (0.87 + 0.37 * Math.sin(t * pi)),
          [attach],
        );
      },
    );
  }
  if (id === "armored") {
    const count = 139;
    for (let i = 0; i < count; i++) {
      let a = (rand() - 0.5) * 3.71,
        xx = Math.sin(a),
        zz = -Math.cos(a),
        elevation = rand();
      const reach = 1.07;
      let y1 = top + ht * (0.108 + elevation * 0.29);
      let y2 = top + ht * (0.29 + rand() * 0.26);
      let bright = 0.66 + 0.44 * rand();
      let tx = xx * H * 0.74,
        ty = top + ht * 0.15;

      let endA = a + (rand() - 0.5) * 0.36;
      let startR = H * (0.64 + elevation * 0.31);
      strand(
        [xx * startR, y1, zz * startR],
        [
          Math.sin(endA) * H * reach * (0.79 + rand() * 0.33),
          y2,
          -Math.cos(endA) * H * reach * (0.7 + rand() * 0.48) - H * 0.07,
        ],
        (0.026 + 0.091 * rand()) * H,
        tx,
        ty,
        bright,
        head,
        1.47,
      );
    }
  }
  if (id === "armored") {
    for (let i = 0; i < 149; i++) {
      let a = rand() * tau,
        s = Math.sin(a),
        c = Math.cos(a);
      let frontSide = c > 0;
      let base = H * (0.33 + rand() * 0.34);
      let mx = 0.33;
      let reach = H * (0.952 + 0.16 * rand());
      let zScale = frontSide ? 1.08 : 1.22;
      let phase = rand() * 0.71;
      let fan = 0.11;
      let sweepA = a + fan * Math.sign(s) + 0.08 * Math.sin(a * 3);
      let tx = H * 0.45 * s,
        ty = top + ht * 0.19;
      let x0 = s * base,
        y0 = top + ht * (0.089 + phase * 0.125),
        z0 = base * c - H * 0.1;
      let x1 = Math.sin(sweepA) * reach,
        y1 = top + ht * mx * (0.73 + rand() * 0.31),
        z1 = Math.cos(sweepA) * reach * zScale;
      strand(
        [x0, y0, z0],
        [x1, y1, z1],
        H * (0.049 + 0.076 * rand()),
        tx,
        ty,
        0.78 + 0.39 * rand(),
        head,
        1.27,
      );
    }
  }
  if (updated || id === "female")
    groom({ sweep, push, head, H, top, front, back, id, sides, chest, spine, mandible: table.mandible });
  if (id === "armored") {
    for (let j = 0; j < 112; j++) {
      let a = rand() * tau,
        dx = Math.sin(a),
        dz = Math.cos(a),
        u = H * (0.1 + rand() * 0.21);
      let start = [dx * u, top + ht * 0.041, -H * 0.144 + dz * u];
      let end = [(dx * 0.92 + 0.14) * H, top + ht * (0.133 + rand() * 0.187), dz * H * 0.96 - H * 0.12];
      strand(
        start,
        end,
        H * (0.043 + 0.089 * rand()),
        dx * H * 0.5,
        top + ht * 0.19,
        0.73 + 0.44 * rand(),
        head,
        1.37,
      );
    }
  }
  if (["attack", "beast"].includes(id)) {
    for (let s of [-1, 1]) {
      sweep(
        14,
        18,
        [
          [0, 1],
          [1, 1],
        ],
        (_, u, c, t) => {
          let w = Math.sin(t * pi) ** 0.73;
          let x = s * H * ((ape ? 1.36 : 1.52) - (ape ? 0.54 : 0.71) * t) + u * 0.159 * H * w;
          let y = top + ht * ((ape ? 0.373 : 0.335) + t * 0.388);
          let z = H * ((ape ? 0.58 : 0.31) + 0.12 * t + c * 0.12 * w);
          let px = (ape ? 1811 : 400) + s * (341 - t * 88) + u * w * H * 0.14;
          let py = 213 + t * 126;
          push(
            x,
            y,
            z,
            front + s * H * 0.72,
            top + ht * 0.47,
            back - s * H * 0.68,
            top + ht * 0.44,
            c,
            px,
            py,
            smooth(c),
            1.24,
            [head],
          );
        },
      );
    }
  }
  const geo = new T.BufferGeometry();
  for (let [key, b, n] of [
    ["position", vertices, 3],
    ["uv", uv, 2],
    ["viewB", rear, 3],
    ["portrait", port, 3],
    ["shade", ao, 1],
    ["skinWeight", weights, 4],
  ])
    geo.setAttribute(key, new T.Float32BufferAttribute(b, n));
  geo.setAttribute("skinIndex", new T.Uint16BufferAttribute(skin, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (p.normal) streetGeometry.set(p, geo);
  return bind(geo);
}
