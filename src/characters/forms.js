import { scoutBoot } from "./scout-boot.mjs";
import { swarmBody } from "./swarm-body.js";
import { scoutFitting, coatWeights } from "./scout-fitting.mjs";
import { scoutGlove } from "./scout-glove.mjs";
import { eyelids, mikasaHead } from "./mikasa.js";
import { wardHead, hairstyles } from "./ward-scout.js";
import { swarmHead } from "./swarm-head.js";
import { streetMaterial } from "./swarm-skin.js";
import { groom } from "./groom.js";
import { titanPainter, surface, hardening, crystal, roughness, lighting } from "./titan-finish.js";
import { capRing, loftTrunk, joinShoulder, joinHip } from "./titan-skin.js";
import { sculptTorso, sculptLeg } from "./titan-sculpt.mjs";
import { titanHinges } from "./titan-hinges.mjs";
import { armProfile, armSkin } from "./arm-skin.mjs";
import { bossHead, iris } from "./boss-head.js";
import { talons } from "./talons.js";
import { chain, joinGrip } from "./palm.js";
import { fist } from "./fists.js";
import { bareFoot } from "./feet.js";
import { figureRig } from "../animation/rig.mjs";
import { pointsWithIndex } from "../animation/digits.mjs";
import { throwingHand } from "./throwing-hand.js";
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
function portraitMat(map, faceMap, id, effort, cut) {
  // Two live Scouts can blink and look in different directions.
  const key = id === "rider" ? null : map;
  if (key && !effort && atlasMaterial.has(key)) return atlasMaterial.get(key);
  let m = new T.MeshStandardMaterial({ map, roughness: 0.74, metalness: 0.025 });
  if (map === textures.mikasa) {
    m.userData.partLips = { value: 0 };
    m.userData.eyelid = { value: 0 };
    m.userData.gaze = { value: new T.Vector2() };
  }
  const paint = (shader) => {
    shader.uniforms.faces = { value: faceMap };
    shader.uniforms.faceTile = { value: new T.Vector2(cut ? 1 / 3 : 1, cut ? cut.tile / 3 : 0) };
    shader.uniforms.hairColor = { value: new T.Vector3(...(cut?.color ?? [0.016, 0.017, 0.022])) };
    shader.uniforms.hairGlint = { value: new T.Vector3(...(cut?.glint ?? [0.051, 0.055, 0.074])) };
    Object.assign(shader.uniforms, iris(id, faceMap.image));
    shader.uniforms.spotEye = m.userData.gaze ?? { value: new T.Vector2() };
    shader.uniforms.partLips = m.userData.partLips ?? { value: 0 };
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
 ${effort ? "uniform float titanType; uniform vec4 titanLoad;" : ""}
 uniform vec4 eyeRegion,eyeReflect;
 uniform sampler2D faces;uniform float eyeLight;uniform float closeEye;uniform float partLips;uniform vec2 spotEye;
 uniform sampler2D grainMap;
 uniform vec2 faceTile;
 uniform vec3 hairColor,hairGlint;
 vec3 portraitColor(vec2 uv) {
   return texture2D(faces,vec2(uv.x*faceTile.x+faceTile.y,uv.y)).rgb;
 }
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
 if(vFace.z>3.5){
   // Beast's mane runs lengthwise from the crest to the outer
   // shoulder. Fade fine fibres early at gameplay distances.
   float x=vFace.x+.56*sin(8.1*vFace.y+vFace.x*.23)+.19*cos(16.8*vFace.y+vFace.x*.39);
   float thin=1.-smoothstep(.25,1.5,fwidth(x));
   vec3 fur=texture2D(grainMap,vec2(.014*x,.171*vFace.y+.023*x)).rgb-.5;
   float strands=.46*sin(2.32*x)+.31*cos(4.98*x)+.23*sin(8.7*x);
   float gloss=.5+.5*cos(10.1*(vFace.y-.45)+.41*x+fur.x);
   float strand=max(.09,1.+thin*(.67*strands+.34*cos(.78*x))+dot(fur,vec3(.44,.92,.36)));
   surface=surface*(.63+.58*strand)+vec3(.019,.009,.005)*gloss*gloss*(.77+thin*.61*strands);
 }else if(vFace.z>2.5){
   // Sweep a broad highlight along each lock.
   float x=vFace.x+.17*sin(7.*vFace.y+vFace.x*.29);
   float band=1.-smoothstep(.24,1.6,fwidth(x));
   float fibres=.48*sin(2.6*x)+.26*cos(5.8*x)+.26*sin(9.7*x);
   float h=(vFace.y-.345-.018*sin(.7*x)-.007*cos(x*1.9))*11.;
   surface=hairColor*(1.+.53*band*fibres+.22*cos(x*.78))
      +hairGlint*exp(-h*h)*(.65+.51*band*fibres);
 }else if(vFace.z>1.5){
   // Long dark hair has its own curved UV field. Filter out the narrow
   // highlights when a lock gets smaller than a pixel in play.
   float x=vFace.x+.22*sin(6.5*vFace.y+vFace.x*.24);
   float band=1.-smoothstep(.3,1.6,fwidth(x));
   float strand=.37*sin(x*2.13)+.29*cos(x*4.43)+.29*cos(x*7.6);
   float sheen=pow(max(0.,cos(10.*(vFace.y-.36)+x*.14)),8.);
   surface=vec3(.019,.0144,.0142)*(1.+.52*band*strand+.21*cos(x*.77))
     +vec3(.029,.024,.026)*sheen*(.72+.52*band*strand);
 }else if(vFace.z>.001)surface=mix(surface,portraitColor(vFace.xy),vFace.z);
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
 ${effort ? surface : "surface*=1.+grit;"}
 // The hardened fingers and forearms follow their original skin weights.
 float hardened=0.;
 if((eyeLight>2.5&&eyeLight<3.5)||(eyeLight>.5&&eyeLight<1.5)){
  ${effort ? hardening : "hardened=clamp(-vFace.z,0.,1.);"}
  float luma=dot(surface,vec3(.36,.46,.18));
  vec3 crystal=eyeLight<1.5?
    vec3(.534,.646,.777)*(.356+grit*.77+1.44*luma):
    vec3(.66,.755,.79)*(.58+grit+luma);
  ${effort ? crystal : "surface=mix(surface,crystal,hardened);"}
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
 if(eyeRegion.w>0.&&vFace.z>.45&&vFace.z<1.5){
  vec2 spot=vFace.xy-eyeRegion.xy;
  spot.x-=sign(spot.x)*eyeRegion.z;
  spot.y*=eyeReflect.w;
  spot/=eyeRegion.w;
  float d=length(spot);
  float rim=(1.-smoothstep(.73,1.06,d))*smoothstep(.17,.4,d);
  vec2 key=spot+vec2(.24,-.26);
  float glint=.14*exp(-dot(key,key)/.043);
  totalEmissiveRadiance+=eyeReflect.rgb*rim+vec3(glint);
 }
 `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
 ${effort ? roughness : ""}
 roughnessFactor=mix(roughnessFactor,.29,hardened);`,
        )
        .replace(
          "#include <opaque_fragment>",
          `${effort ? lighting : ""}
 // Suppress the skin highlight in the shadow beneath the teeth.
 if(vShade<.2&&vFace.z>.52) outgoingLight*=mix(vec3(.34,.084,.062),vec3(1.),smoothstep(.04,.2,vShade));
 #include <opaque_fragment>`,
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
  m.onBeforeCompile = effort ? titanPainter(paint, id, effort) : paint;
  if (key && !effort) atlasMaterial.set(key, m);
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
const streetGeometry = new Map();
export function makeFigure(id, slot = 0, scout = "Mikasa") {
  const cut = id === "rider" && hairstyles[scout];
  const skeleton = figureRig(id, slot),
    p = skeleton.profile,
    rider = id === "rider",
    cat = id === "jaw",
    ape = id === "beast";
  const updated = p.revised !== undefined,
    faceMap = p.normal
      ? textures.swarmFaces
      : rider
        ? cut
          ? textures.scouts
          : textures.mikasaFace
        : updated
          ? textures.revised
          : textures.faces;
  const map = p.normal ? faceMap : textures[p.map],
    height = p.normal ? null : relief(map),
    portrait = p.normal || rider ? null : relief(faceMap),
    { width: tw, height: th } = map.image;
  const { front, back, top, bottom, head: H } = p;
  const [chin, neck, shoulder, rib, waist, hip, seat, elbow, wrist, knee, ankle] = p.joints;
  const [S, P, R, W, B, N] = p.body,
    [U, A, E, L, F, Q, D, G] = p.arm,
    [J, K, Y, M, C, X, Z, O] = p.leg;
  const { root, bones: table, sides, ids, scale, list: bones } = skeleton;
  const { hips, spine, chest, neck: throat, head } = table;
  if (rider) scoutFitting(skeleton);
  else titanHinges(skeleton);
  // Each silhouette uses the same skeleton as its moving collision targets.
  function bind(geo) {
    // The renderer clones the material to add per-actor effects. Both
    // copies read this actor's uniform through the shader closure.
    const streetLids = p.normal ? { value: new T.Vector2() } : null;
    const skinLoad = sides[0].scapula ? { value: new T.Vector4(0, 0, 0, 0) } : null;
    const material = p.normal
      ? streetMaterial(p, faceMap, grain(), streetLids)
      : portraitMat(map, faceMap, id, skinLoad, cut);
    const mesh = new T.SkinnedMesh(geo, material);
    mesh.add(hips);
    mesh.bind(new T.Skeleton(bones));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    root.scale.setScalar(p.height / 1.8);
    return {
      id,
      scout: rider ? scout : undefined,
      root,
      bones: table,
      sides,
      mesh,
      scale,
      profile: p,
      headH: H * scale,
      streetLids,
      skinLoad,
    };
  }
  if (p.normal && streetGeometry.has(p)) return bind(streetGeometry.get(p));
  const flexSkin = sides[0].scapula ? {} : null;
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
    // weights mark hardening and higher values select hair materials.
    if (blend < 0 || blend > 1) port.push(fa, fb, blend);
    else if (rider) port.push(fa / 1254, 1 - fb / 1254, blend);
    else port.push(fa / faceMap.image.width, 1 - fb / faceMap.image.height, blend);
    ao.push(sh);
    const [a, b = a, t = 0, extra, share = 0, muscle, load = 0] = attach;
    const base = (1 - share) * (1 - load);
    skin.push(ids.get(a), ids.get(b), extra ? ids.get(extra) : 0, muscle ? ids.get(muscle) : 0);
    weights.push((1 - t) * base, t * base, share * (1 - load), load);
    return n;
  };
  function sweep(n, m, rows, sample, join = false, hole = null, cap = false) {
    if (Array.isArray(join)) {
      if (!p.normal) return joinGrip(indices, n, m, sample, join, hole);
      // The street rig emits the sleeves alongside the torso. Match
      // their existing end rings even after the head and legs are built.
      const palm = (_, u, c, t) => sample(section(rows, rows.at(-1)[0] * t), u, c);
      return joinGrip(indices, join.length, 10, palm, join);
    }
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
    if (cap && flexSkin) capRing(indices, base + m * n, n);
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
      return push(x, y, z, 0, 0, 0, 0, c, 0, 0, 0, shadow, attach);
    }
    if (rider && ty < 178) {
      // Neck between the jaw and scarf. Never project a second face here.
      const shade = 0.5 + 0.28 * smooth((y - 149) / 28);
      return push(x, y, z, front, 170, back, 150, c, 872 + tx * 2, 749 + (y - 153) * 2, 1, shade, attach);
    }
    if (ape && Math.abs(center) >= U && ty < wrist + G) {
      // Keep both projections under the coat. Around the bent upper
      // arm a triangle can bridge a notch in the painted silhouette,
      // even with every vertex clamped to an opaque texel.
      const axis =
        ty < elbow
          ? lerp(U, E, (ty - shoulder) / (elbow - shoulder))
          : lerp(E, D, (ty - elbow) / (wrist - elbow));
      const span = 0.46 + 0.21 * smooth((ty - shoulder + A) / (3 * A));
      const inset = (1 - span) * smooth((wrist + G - ty) / (2 * G));
      tx = lerp(tx, Math.sign(center) * axis, inset);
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
  let cuffs, shoulderNormals, sockets;
  const buffers = [
    [vertices, 3],
    [uv, 2],
    [rear, 3],
    [ao, 1],
  ];
  if (p.normal) {
    const emit = ({ x, y, z, shade, bones }) => push(x, y, z, 0, 0, 0, 0, 0, 0, 0, 0, shade, bones);
    ({ cuffs, shoulderNormals } = swarmBody({ p, table, sides, chain, section, indices, emit }));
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
    const paintTorso = ([y, w, d, z], u, c) => {
      let x = w * u,
        s = Math.abs(x),
        v = c * d + z;
      // Pull the throat beneath the chin so that an opening jaw can
      // rotate behind the teeth. The first neck ring sits under the skull.
      if (id === "colossal" || id === "armored" || id === "war") {
        const inset = 1 - smooth((y - chin + H * 0.85) / (H * 0.58));
        x *= 1 - 0.27 * inset;
        v += inset * (0.24 * H - c * d * 0.38);
        if (id === "colossal" && c > 0) {
          const throat = 1 - smooth((y - chin - H * 0.23) / (H * 0.9));
          v -= 0.47 * N * c * c * throat;
        }
      }
      let zone = (y - rib) / (hip - rib);
      if (c > 0) {
        let breast =
          (cut ? 5 : rider ? 12 : 16) * bump(s, y, P * 0.48, pec + 6, P * 0.42, (rib - shoulder) * 0.45);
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
      // Project throat or fur under the mobile skull. Sampling the
      // portrait on the body here leaves a second fixed row of teeth.
      let skinY = y;
      if (!rider && !cat && y < (ape ? 151 : neck + H * 0.46)) {
        const low = ape ? 151 : neck + H * 0.46;
        const high = ape ? 60 : chin - H * 0.85;
        const occlusion = (low - y) / (low - high);
        const mask = smooth((c + 0.21) / 0.72);
        skinY += (ape ? 49 : chin + 3 - high) * occlusion * mask;
        sh *= 1 - occlusion * 0.46 * mask;
      }
      if (cut) {
        // Tailor the upper jacket without moving the rig or the cable sockets.
        const jacket = smooth((y - 183) / 74) * smooth((499 - y) / 95);
        x *= 1 + jacket * (scout === "Levi" ? 0.105 : scout === "Armin" ? 0.061 : 0.041);
        v *= 1 + jacket * 0.048;
      }
      const skin = chain(y, bodyChain);
      if (flexSkin) {
        sculptTorso(skeleton, x, y, c, skin, flexSkin);
        x = flexSkin.x;
        v += flexSkin.z;
        sh *= flexSkin.shade;
      }
      return bodyPoint(
        x,
        y,
        v,
        c,
        rider ? coatWeights(table, p, skin, x, y, c) : skin,
        sh,
        tx,
        Math.min(seat - 7, cat ? Math.max(277, skinY) : skinY),
        rider ? 1.27 : 1.52,
      );
    };
    if (flexSkin) sockets = loftTrunk(p, body, section, paintTorso, indices, hips, bodyPoint);
    else sweep(72, 98, body, paintTorso);
  }
  const ht = chin - top;
  if (p.normal) {
    const emit = (x, y, z, fx, fy, strength, shade, attach, hair = 0) =>
      push(x, y, z, 0, 0, 0, 0, 0, fx, fy, hair ? -hair : strength, shade, attach);
    swarmHead({ p, sweep, emit, bones: table });
  } else if (rider) {
    const head = { p, sweep, push, bones: table };
    if (cut) wardHead(head, scout);
    else mikasaHead(head);
  } else {
    bossHead({ id, p, table, height, portrait, section, sweep, push });
  }
  for (const side of sides) {
    const { s, arm, fore, hand, thigh, shin, foot, toes, fingers, claws } = side;
    if (!p.normal) {
      let armChain = [
        [rider ? table["scapula" + s] : chest],
        [arm, shoulder - A * (rider ? 0.16 : 0.94), A * (rider ? 1.04 : 0.9)],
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
        [lerp(elbow, wrist, 0.19), lerp(E, F, flexSkin && id !== "armored" ? 0.52 : 0.71), Q * 0.97, Q, 1],
        [lerp(elbow, wrist, 0.38), F, Q, Q * 1.12, 2],
        [lerp(elbow, wrist, 0.7), lerp(F, D, 0.54), lerp(Q, G, 0.56), lerp(Q, G, 0.51), 4],
        [wrist - G * 0.52, D - G * 0.077, G * 1.08, G * 1.21, 4],
        [wrist, D, G, G * 1.11, 5],
        ...(rider || cat
          ? [
              [wrist + G * 0.53, D, G * 0.79, G * 0.87, 6],
              [wrist + G * 0.78, D, 2, 2, 6],
            ]
          : []),
      ];
      for (let i = 1; i < rows.length; i++) rows[i][0] = Math.max(rows[i][0], rows[i - 1][0] + 0.5);
      const flex = id === "attack" ? 1 : id === "female" ? 0.6 : id === "war" || cat ? 0.47 : 0;
      const surface = !rider && armProfile(id, shoulder, elbow, wrist);
      const paintArm = ([y, x, w, d, z], u, c, capOnly = false) => {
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
          // The extensor tendons remain visible after the crystal recedes.
          const channel = Math.cos(13 * u + 2.4 * c + 1.71 * t);
          const tendon = plate * channel * smooth((1 - t) / 0.14);
          w *= 1 + 0.019 * tendon;
          d *= 1 + 0.024 * tendon;
          sh *= 1 + 0.085 * tendon;
        }
        let tx = s * x + u * w * (rider ? 0.87 : 0.88) * r;
        let ty = y;
        if (surface) {
          // The top of a rounded deltoid must sample the full painted cap, not
          // a narrow row. Arc length also distributes pixels around the sides.
          const cap = smooth((shoulder + 0.29 * A - y) / (A * 1.12));
          const ring = (2 * Math.asin(clamp(u, -1, 1))) / pi;
          const circum = u * 0.51 + ring * 0.49;
          const form = surface(y, s * u, c, s * circum);
          w *= form.shape;
          d *= form.shape;
          sh *= form.shade;
          tx = s * x + (circum * 0.913 * r + s * form.uv) * restWidth;
          tx = lerp(tx, s * U * 0.934 + circum * restWidth * 0.78, cap);
          ty = y + cap * A * ((ape ? 0.39 : 0.201) + u * s * 0.107 + Math.abs(c) * 0.049) + A * form.shear;
        }
        return bodyPoint(
          x * s + u * w,
          y - lifted,
          z + c * (d + biceps * 4),
          c,
          capOnly
            ? [side.deltoid]
            : armSkin(chain(y, armChain), side, (y - shoulder) / len, (y - elbow) / L, c, s * u),
          sh,
          tx,
          ty,
          1.34 * smooth(w / 6),
          0,
          s * x,
          plate,
        );
      };
      const samples = id === "attack" || id === "armored" ? 113 : 59;
      if (sockets) {
        const count = Math.round((samples * (wrist - shoulder - 1.57 * A)) / (wrist - rows[0][0]));
        const start = wrist - (count / samples) * (wrist - rows[0][0]);
        const first = section(rows, start);
        joinShoulder({
          p,
          id,
          side,
          chest,
          collar: sockets.collar,
          index: indices,
          paint: bodyPoint,
          surface,
          armRing: (u, c) => paintArm(first, u, c),
          buffers,
        });
        sweep(
          36,
          count,
          [first, ...rows.filter((r) => r[0] > start)],
          (row, u, c) => paintArm(row, u, c),
          true,
        );
      } else {
        if (side.deltoid) {
          // Cap the rotating humeral head with a separate shoulder muscle.
          // It shares the arm's painted attachment, plates and UV projection.
          const shoulderPad = [
            [shoulder - A * 1.025, U * 0.94, 0.001, 0.001, 0],
            [shoulder - A * 0.81, U * 0.97, A * 0.69, A * 0.66, 0],
            [shoulder - A * 0.42, U, A * 0.985, A, 0],
            [shoulder, U, A * 1.03, A * 1.09, 0],
            [shoulder + A * 0.43, U, A * 0.91, A, 0],
            [shoulder + A * 0.76, U, A * 0.62, A * 0.7, 0],
            [shoulder + A * 0.98, U, 0.001, 0.001, 0],
          ];
          sweep(26, 16, shoulderPad, (row, u, c) => paintArm(row, u, c, true));
        }
        sweep(36, samples, rows, (row, u, c) => paintArm(row, u, c));
      }
    }
    if (cat) talons({ s, hand, foot, toes, claws, wrist, ankle, D, Z, push, sweep, bodyPoint });
    else if (rider) scoutGlove(sides[s === 1 ? 1 : 0], scale, D, wrist, sweep, bodyPoint);
    else if (!ape || s < 0) {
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
        cuff: cuffs?.get(hand),
        pointing: pointsWithIndex(p, s),
        wristStart: vertices.length / 3 - 36,
      });
    } else
      throwingHand({
        hand,
        fingers,
        h: p.hand,
        D,
        wrist,
        G,
        bodyPoint,
        sweep,
        wristStart: vertices.length / 3 - 36,
      });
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
      // Keep every painted joint under its moving hinge. The original
      // sheet places the ankle up the shin and shortens the femur.
      const legV = (y) => {
        if (!p.legAtlas || y <= hip) return y;
        const [k, a] = p.legAtlas;
        return y <= knee ? lerp(hip, k, (y - hip) / (knee - hip)) : lerp(k, a, (y - knee) / (ankle - knee));
      };
      const kneeOffset = id === "attack" ? 6 : id === "armored" ? 2 : 3;
      const kneeTaper = id === "attack" ? 0.11 : id === "armored" ? 0.064 : 0.083;
      const paintLeg = ([y, x, w, d, z], u, c, bind = null) => {
        // The long fur flares beyond the painted calf and thigh.
        const width = ape ? 0.62 : rider ? 0.91 : 0.9;
        let tx = s * x + u * w * width;
        if (cat) {
          // The folded hind leg exposes the top ring of the thigh. Keep
          // the UV on the hip rather than the painted contour of the waist.
          const cap = smooth((hip + K * 0.81 - y) / (K * 1.37));
          tx = lerp(tx, s * J * 0.76 + u * w * 0.65, cap);
        }
        if (id === "attack" || id === "female") {
          const sweep = bump(y, s * u, hip + gap * 0.46, 0.41, gap * 0.35, 1.51);
          const inner = bump(y, s * u, hip + gap * 0.77, -0.79, gap * 0.173, 0.72);
          // Keep the extra breadth on the sides. The muscle surface
          // already describes the depth and taper of the quadriceps.
          const factor = id === "attack" ? 1 : 0.42;
          w *= 1 + factor * (0.057 * sweep + 0.074 * inner);
        }
        const inside = id === "female" ? 21 : 7;
        if (y > seat && y < knee && tx * s < inside) tx = inside * s;
        // The front of the lower thigh narrows into the patellar tendon.
        // Center the outer condyle over the shin before adding the cap.
        if (p.legAtlas) {
          const joint = Math.exp(-(((y - (knee + 24)) / (0.29 * (ankle - knee))) ** 2));
          w *= 1 - kneeTaper * joint;
          d *= 1 - 1.34 * kneeTaper * joint;
          x -= kneeOffset * joint;
          z -= Math.min(5, kneeOffset) * joint;
        }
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
        const skin = bind || chain(y, legChain);
        if (flexSkin) {
          sculptLeg(skeleton, side, y, u, c, skin, flexSkin);
          w *= flexSkin.shape;
          d *= flexSkin.shape;
          sh *= flexSkin.shade;
        }
        return bodyPoint(
          x * s + u * w,
          y,
          z + c * d + Math.max(c, 0) * vent,
          c,
          skin,
          sh,
          tx,
          legV(y),
          1.35 * smooth(w / 6),
          0,
          s * x,
          id === "female" && s > 0
            ? smooth((y - knee + 24) / 63) * smooth((ankle - y) / 44) * smooth(c + 0.47)
            : 0,
        );
      };
      if (sockets) {
        const end = joinHip({
          p,
          scale,
          side,
          hips,
          sockets,
          section,
          legs,
          paint: paintLeg,
          index: indices,
          buffers,
        });
        const lower = [section(legs, end), ...legs.filter((row) => row[0] > end && row[0] <= ankle)];
        sweep(48, 56, lower, (row, u, c) => paintLeg(row, u, c), true);
      } else sweep(40, 78, legs, (row, u, c) => paintLeg(row, u, c));
    }
    if (cat) continue;
    if (!rider) {
      bareFoot({
        connected: !!sockets,
        side: s,
        bone: foot,
        center: Z,
        radius: O,
        ankle,
        atlasAnkle: p.legAtlas?.[1],
        bottom,
        top,
        ape,
        attack: id === "attack",
        sweep,
        bodyPoint,
      });
      continue;
    }
    scoutBoot(s, foot, Z, O, ankle, bottom, sweep, bodyPoint);
  }
  // Profile hair and ears remain volumetric when the player orbits the head.
  if (updated || id === "female" || id === "armored")
    groom({
      sweep,
      push,
      head,
      H,
      top,
      front,
      back,
      id,
      sides,
      chest,
      spine,
      mandible: table.mandible,
      locks: table,
    });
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
          let shade = 1.24;
          if (ape) {
            const side = u * s;
            const ridge = bump(t, side, 0.49, 0.694, 0.36, 0.238);
            const hollow = bump(t, side, 0.548, 0.129, 0.217, 0.443);
            const lobe = bump(t, side, 0.686, -0.428, 0.135, 0.301);
            y -= H * 0.34 * (1 - t);
            x += H * (u * 0.041 * w + s * 0.067 * (1 - t));
            z += H * w * (ridge * 0.059 - hollow * 0.103 + lobe * 0.076) * smooth(c);
            shade = 0.63 + smooth(c) * (0.27 * ridge - 0.48 * hollow + 0.14 * lobe);
            px = 1813 + s * (41 + 21 * t) + u * w * 16;
            py = 141 + 44 * t;
          }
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
            shade,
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
  shoulderNormals?.(geo.attributes.normal);
  if (p.normal) streetGeometry.set(p, geo);
  return bind(geo);
}
