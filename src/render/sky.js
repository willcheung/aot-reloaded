import * as T from "three";
import { clamp } from "../shared.mjs";
import { textures } from "./assets.js";
import { buildCity } from "../world/city.js";
import { rooks } from "../world/rooks.js";
import { buildForest } from "../world/forest.js";

// Pennants on the front and back of a tower see the same crosswind.
// Share one animated surface per position along X, with independent
// visibility for each tower when its top course gives way.
function pennant(shapes, f) {
  const key = [f.x, f.w, f.h].join("/");
  let g = shapes.get(key)?.g;
  if (!g) {
    g = new T.PlaneGeometry(f.w, f.h, 6, 20);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = (i % 7) / 6 - 0.5,
        v = Math.floor(i / 7) / 20;
      pos.setY(i, f.h * (0.5 - v) + v ** 9 * (0.47 - Math.abs(u) * 0.95));
    }
    shapes.set(key, { g, f });
  }
  return g;
}

const ripple = new Float64Array(7 * 21);
function wave(panels, t) {
  if (!panels?.length) return;
  for (let i = 0; i < ripple.length; i++) {
    const u = (i % 7) / 6 - 0.5,
      v = Math.floor(i / 7) / 20;
    ripple[i] = 0.14 * Math.sin(9 * u + v * 6 - t * 3);
  }
  for (const { g, f } of panels) {
    const pos = g.attributes.position;
    for (let row = 0; row <= 20; row++) {
      const v = row / 20;
      const drift = v * v * (1 + Math.sin(t * 3 + v * 4 + f.x * 0.5) * 0.4);
      const bow = 0.43 * Math.cos(8 * v + f.x - t * 4);
      for (let j = 0; j <= 6; j++) {
        const i = row * 7 + j;
        pos.setX(i, (j / 6 - 0.5) * f.w + drift);
        pos.setZ(i, v * (bow + ripple[i]));
      }
    }
    pos.needsUpdate = true;
  }
}

export function makeWorld(scene) {
  scene.fog = new T.FogExp2(0xb3c6d0, 0.0054);
  const sun = new T.DirectionalLight(0xffdea8, 4.17);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 335, left: -51, right: 51, top: 51, bottom: -51 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.033;
  const skyLight = new T.HemisphereLight(0xd3edff, 0xd4a98a, 1.21);
  const fill = new T.DirectionalLight(0xffebda, 1.04);
  fill.position.set(21, 38, 55);
  const gleam = new T.PointLight(0xff762b, 0, 32, 1.5);
  scene.add(sun, sun.target, skyLight, fill, gleam);
  // Align the shadow camera to its texels in light space. A sub-metre
  // change in scout position should never shift a static roof's shadow.
  const key = new T.Vector3(-26, 54, -124);
  const axis = new T.Vector3(0, 1, 0).cross(key).normalize();
  const up = key.clone().cross(axis).normalize();
  const pitch = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
  const sky = new T.Mesh(
    new T.SphereGeometry(605, 82, 58),
    new T.MeshBasicMaterial({ map: textures.horizon, fog: false, toneMapped: false }),
  );
  sky.geometry.scale(-1, 1, 1);
  sky.rotation.y = 2.743;
  const dusk = { value: 0 },
    canopy = { value: 0 };
  sky.material.onBeforeCompile = (shader) => {
    shader.uniforms.dusk = dusk;
    shader.uniforms.mistTone = { value: scene.fog.color };
    shader.uniforms.canopy = canopy;
    shader.fragmentShader =
      "uniform float dusk,canopy; uniform vec3 mistTone;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
 vec2 p=vMapUv;
 p.y=clamp((p.y-.5)*3.38+.081,.002,.995);
 float edge=1.-smoothstep(.0,.11,min(p.x,1.-p.x));
 vec3 skyTex=mix(texture2D(map,p).rgb,texture2D(map,vec2(1.-p.x,p.y)).rgb,.5*edge);
 skyTex=mix(vec3(.65,.75,.82),skyTex,smoothstep(-.025,.28,p.y));
 skyTex=mix(skyTex,vec3(.095,.251,.387),smoothstep(.67,.997,(vMapUv.y-.5)*3.38+.081));
 vec3 blueSky=pow(skyTex,vec3(2.3))*vec3(.114,.203,.294)+vec3(.009,.016,.044);
 blueSky+=vec3(.23,.064,.022)*pow(1.-p.y,6.);
 vec3 clouds=mix(skyTex,blueSky,dusk);
 diffuseColor.rgb*=mix(clouds,mistTone,canopy*(1.-smoothstep(.63,.85,vMapUv.y)));`,
      );
  };
  scene.add(sky);
  const flock = rooks(scene);
  let stages = [],
    active = -1,
    night = false;
  const chimneys = [],
    sight = new T.Vector3();
  function stage(arena = false) {
    const id = arena === "forest" ? 2 : arena === "glade" ? 3 : Number(arena);
    if (id === active) return;
    if (stages[active]) stages[active].root.visible = false;
    if (id >= 2 && !stages[id]) {
      const root = new T.Group();
      scene.add(root);
      stages[id] = buildForest(root, dusk, id === 3, sight);
    }
    if (!stages[id]) {
      const root = new T.Group();
      scene.add(root);
      const layout = buildCity(root, arena, dusk, sight);
      let pennants = [];
      const shapes = new Map();
      let textile = new T.MeshStandardMaterial({ color: 0x81171b, side: T.DoubleSide, roughness: 0.94 });
      if (layout.sightLine) textile.clippingPlanes = [layout.sightLine];
      for (let f of layout.flags) {
        let m = new T.Mesh(pennant(shapes, f), textile);
        m.position.set(f.x, f.y - f.h * 0.5, f.z);
        root.add(m);
        pennants.push({ m, f });
      }
      stages[id] = { root, pennants, panels: [...shapes.values()], ...layout };
    }
    active = id;
    canopy.value = +(id >= 2);
    stages[id].root.visible = true;
    chimneys.splice(0, chimneys.length, ...stages[id].chimneys);
    lighting(night);
  }
  function damage(district) {
    if (active >= 2) return;
    const city = stages[active];
    city.lean(district);
    city.cargo(district);
    if (city.repair?.(district)) {
      for (const { m, f } of city.pennants) m.visible = (district?.changed.get(f.owner)?.course ?? 3) === 3;
      const smoking = city.chimneys.filter((v) => !district || district.intact(v.cap));
      chimneys.splice(0, chimneys.length, ...smoking);
    }
  }
  function lighting(on) {
    night = on;
    dusk.value = on ? 1 : 0;
    scene.fog.color.setHex(on ? 0x364c6c : 0xa9c0cc);
    scene.fog.density = on ? 0.0059 : 0.00478;
    sun.color.setHex(on ? 0x9bd5ff : 0xffdfa9);
    sun.intensity = on ? 2.61 : 5.04;
    skyLight.color.setHex(on ? 0x83afe9 : 0xcfeaff);
    skyLight.groundColor.setHex(on ? 0xf78660 : 0xd1a285);
    skyLight.intensity = on ? 0.63 : 1.18;
    fill.color.setHex(on ? 0xffbd90 : 0xffebda);
    fill.intensity = on ? 1.02 : 0.89;
    if (!on) fill.position.set(21, 38, 55);
    gleam.intensity = on ? 24 : 0;
    if (active >= 2) {
      scene.fog.color.setHex(on ? 0x264764 : 0x779893);
      scene.fog.density = (on ? 0.0152 : 0.0128) * (active === 3 ? 0.8 : 1);
      skyLight.color.setHex(on ? 0x7db6e2 : 0xb7e1f0);
      skyLight.groundColor.setHex(on ? 0x608290 : 0x99a165);
      skyLight.intensity = on ? 1.13 : 1.65;
      fill.intensity = on ? 0.72 : 1.01;
      sun.intensity = on ? 3.4 : 6.6;
      gleam.intensity = on ? 11 : 0;
    } else stages[active]?.lamps.color.setRGB(...(on ? [4.8, 1.4, 0.32] : [0.82, 0.54, 0.29]));
  }
  function tick(t, cam, target, trial, still) {
    sky.position.copy(cam.position);
    flock(t, night || active >= 2);
    stages[active].update?.(t, trial, still);
    if (night) {
      const x = cam.position.x - target.x,
        z = cam.position.z - target.z;
      fill.position.set(x - 0.64 * z, Math.max(1, Math.hypot(x, z) * 0.33), z + 0.64 * x);
    }
    const plane = stages[active].sightLine;
    if (plane) plane.normal.set(-cam.position.x, 0, -cam.position.z).normalize();
    let v = sun.target.position;
    v.copy(target);
    const x = v.dot(axis),
      y = v.dot(up);
    v.addScaledVector(axis, Math.round(x / pitch) * pitch - x);
    v.addScaledVector(up, Math.round(y / pitch) * pitch - y);
    gleam.position.copy(target);
    gleam.position.x -= 3.7;
    gleam.position.y += 3.3;
    sun.position.copy(v).add(key);
    wave(stages[active].panels, t);
  }
  stage();
  return {
    tick,
    stage,
    get gate() {
      return stages[active].gate;
    },
    damage,
    lighting,
    sight,
    sun,
    chimneys,
    skyLight,
    fill,
    sky,
    gleam,
    dusk,
    key,
    canopy,
  };
}
