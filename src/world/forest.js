import { scatterForest, rings } from "./forest-plan.mjs";
import * as T from "three";
import { V, random, smooth, tau } from "../shared.mjs";
import { course, glade } from "./woodland.mjs";
import { textures } from "../render/assets.js";
import { beacons } from "../render/beacons.js";
import { foregroundClearance } from "../render/lens.js";
const { sin, cos, max } = Math;

// Repeat each painted quadrant independently. A mirrored border keeps
// cracks and roots continuous across repeats, also at oblique angles.
const materials = `
  varying vec3 place;
  vec3 tile(vec2 p, vec2 corner) {
    vec2 uv = 1. - abs(mod(p, 2.)-1.);
    return texture2D(map, corner + .004 + .492*uv).rgb;
  }
  vec3 moss(vec2 p) {return tile(p,vec2(.5,.5));}
  float ripple(vec2 p){
    return sin(p.x+.7*cos(p.y))*.37+.27*sin(p.y*1.16 + sin(p.x))+
           .19*cos(2.89*p.y+1.65*p.x)+.17*sin(5.34*p.x-1.47*p.y);
  }
`;
const light = `
  vec2 shadePoint=place.xz+place.y*vec2(.16,.71);
  float openSky = smoothstep(-.21,.43,ripple(shadePoint*.53)+.31*ripple(shadePoint*3.74));
  outgoingLight *= mix(vec3(.48,.61,.69), vec3(1.45,1.34,.92),openSky);
`;
function natural(surface, sight) {
  const m = new T.MeshStandardMaterial({ map: textures.woodland, vertexColors: true, roughness: 0.96 });
  // The flared roots can cross the lens even with clear collision
  // cylinders. Keep Hunt windups visible without removing the shadow.
  if (sight) foregroundClearance(m, sight);
  const clear = sight && m.onBeforeCompile;
  m.customProgramCacheKey = () => "elderwood-" + surface + (sight ? "-hunt" : "");
  const paint = {
    bark: `
      vec3 timber=tile(vMapUv,vec2(0.,.5));
      vec3 fern=moss(vMapUv*1.43);
      float climb=1.-smoothstep(1.1,7.29,place.y+3.8*ripple(vMapUv*4.)+2.*ripple(place.xz));
      diffuseColor.rgb*=mix(timber,fern,climb*.91);
    `,
    trail: `
      vec2 p=place.xz;
      vec3 needles=tile(p*.227,vec2(0.));
      vec3 stone=tile(p*.235,vec2(.5,0.));
      vec3 carpet=moss(p*.208+vec2(.5))*.76+moss(p*.87)*.24;
      float damp=ripple(p*.57)+.46*ripple(p*2.81);
      float grass=smoothstep(.16,.77,vMapUv.x+.24*damp);
      diffuseColor.rgb*=mix(mix(needles,stone,.47*smoothstep(.34,.73,damp)),carpet,grass);
    `,
    crag: `
      vec3 stone=tile(vMapUv,vec2(.5,0.));
      float green=smoothstep(-.35,.45,ripple(place.xz)+.37*ripple(place.yy*6.));
      diffuseColor.rgb*=mix(stone,moss(vMapUv*.74),green*.91);
    `,
  }[surface];
  m.onBeforeCompile = (shader) => {
    clear?.(shader);
    shader.vertexShader =
      "varying vec3 place;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n place=position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_pars_fragment>", "#include <map_pars_fragment>\n" + materials)
      .replace("#include <map_fragment>", paint)
      .replace(
        "#include <normal_fragment_maps>",
        `
        // Recover small local ridges without a second set of texture maps.
        float h=dot(diffuseColor.rgb,vec3(.26,.64,.10));
        vec3 du=dFdx(-vViewPosition),dv=dFdy(-vViewPosition);
        vec3 a=cross(dv,normal),b=cross(normal,du);
        float det=dot(du,a);
        vec3 grad=sign(det)*(dFdx(h)*a+dFdy(h)*b);
        normal=normalize(normal-${surface === "bark" ? ".061" : ".036"}*grad/max(abs(det),.000001));
      `,
      )
      .replace("#include <opaque_fragment>", light + "\n#include <opaque_fragment>");
  };
  return m;
}

// Static batches keep the whole grove to a few draw calls. The geometry
// carries ambient occlusion at the roots, up the trunk and under the canopy.
function batch() {
  const p = [],
    uv = [],
    c = [],
    idx = [];
  return {
    add(x, y, z, u, v, r, g = r, b = r) {
      p.push(x, y, z);
      uv.push(u, v);
      c.push(r, g, b);
      return p.length / 3 - 1;
    },
    quad(a, b, c, d) {
      idx.push(a, b, c, a, c, d);
    },
    mount(parent, material, shadow = true) {
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(c, 3));
      geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new T.Mesh(geo, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    },
  };
}

function floorMesh(root, { ground, routeDistance }) {
  const soil = batch(),
    n = 218;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = (i / n - 0.5) * 394,
        z = (j / n - 0.5) * 394;
      const dist = routeDistance(x, z);
      const d = smooth((dist - 1.4) / 6.2);
      let shade = 0.86 + 0.17 * sin(x * 0.27 + z * 0.12) + 0.1 * sin(z * 0.98);
      const h = ground(x, z) - 0.035;
      const k = soil.add(x, h, z, d, 0, shade * 0.98, shade * 1.12, shade);
      if (i && j) soil.quad(k - n - 2, k - 1, k, k - n - 1);
    }
  soil.mount(root, natural("trail"), false);
}

function forest(root, layout, sight) {
  floorMesh(root, layout);
  const bark = batch(),
    leaf = batch(),
    rocks = batch();
  function bough(x, y, z, span, height, angle, tilt, tile, shade = 1) {
    const dx = cos(angle),
      dz = -sin(angle),
      s = sin(tilt),
      c = cos(tilt);
    const ox = (tile % 2) * 0.5 + 0.003,
      oy = tile < 2 ? 0.502 : 0.002;
    const k = leaf.add(
      x - dx * span * 0.5,
      y,
      z - dz * span * 0.5,
      ox,
      oy,
      shade * 0.61,
      shade * 0.64,
      shade * 0.65,
    );
    leaf.add(
      x + dx * span * 0.5,
      y,
      z + dz * span * 0.5,
      ox + 0.494,
      oy,
      shade * 0.61,
      shade * 0.64,
      shade * 0.65,
    );
    const a = x - dz * height * s,
      b = z + dx * height * s;
    leaf.add(
      a + dx * span * 0.5,
      y + c * height,
      b + dz * span * 0.5,
      ox + 0.494,
      oy + 0.495,
      shade,
      shade,
      shade,
    );
    leaf.add(a - dx * span * 0.5, y + c * height, b - dz * span * 0.5, ox, oy + 0.495, shade, shade, shade);
    leaf.quad(k, k + 1, k + 2, k + 3);
  }
  function boulder(x, y, z, r, a, h, sx, sz) {
    for (let i = 0; i < 6; i++) {
      const t = i / 5,
        w = cos(t * 1.57);
      for (let j = 0; j <= 10; j++) {
        const th = (j / 10) * tau + a;
        const u = w * r * (0.92 + 0.14 * sin(5 * th + t * 4) + 0.09 * sin(3 * th - t));
        const k = rocks.add(
          x + sx * sin(th) * u,
          y + h * sin(t * 1.58),
          z + sz * cos(th) * u,
          j * 0.2,
          t,
          0.44 + t * 0.53,
        );
        if (i && j) rocks.quad(k - 12, k - 11, k, k - 1);
      }
    }
  }
  const pole = new V(),
    out = new V(),
    across = new V(),
    up = new V(0, 1, 0);
  function branch(start, end, r) {
    pole.subVectors(end, start).normalize();
    across.crossVectors(up, pole).normalize();
    out.crossVectors(pole, across);
    for (let j = 0; j <= 3; j++) {
      const t = j / 3,
        w = r * (1.02 - 0.92 * t);
      for (let i = 0; i <= 7; i++) {
        const s = sin((tau * i) / 7) * w,
          c = cos((tau * i) / 7) * w;
        const k = bark.add(
          start.x + (end.x - start.x) * t + c * across.x - s * out.x,
          start.y + (end.y - start.y) * t - s * out.y + sin(t * 3.14) * r * 0.49,
          start.z + (end.z - start.z) * t + c * across.z - s * out.z,
          i / 7,
          t * 2,
          0.82,
        );
        if (i && j) bark.quad(k - 9, k - 1, k, k - 8);
      }
    }
  }
  function trunk({ x, y, z, radius: r, phase }, val, shift) {
    const n = r > 2.7 ? 24 : 14,
      bands = max(2, Math.round(1.17 * r) * 2);
    for (const [i, [h, w]] of rings.entries()) {
      for (let j = 0; j <= n; j++) {
        const a = (tau * j) / n;
        const rib = sin(8 * a + phase + h * 0.024) + 0.44 * cos(a * 5 + phase);
        const fold = rib * (0.046 + max(0, 1 - h * 0.27) * 0.21);
        const q = w * r * (1 + fold);
        const shade = val * (0.958 + 0.14 * rib) * (0.45 + 0.55 * smooth((h + 1) / 4.9));
        const k = bark.add(
          x + q * sin(a),
          y + h,
          z + q * cos(a),
          shift + (j / n) * bands + sin(h * 0.28) * 0.029,
          h * 0.127 + shift,
          shade,
          shade * 0.955,
          shade * 0.93,
        );
        if (i && j) bark.quad(k - n - 2, k - n - 1, k, k - 1);
      }
    }
  }
  scatterForest(layout, { trunk, branch, boulder, bough });
  bark.mount(root, natural("bark", sight));
  rocks.mount(root, natural("crag"));
  const foliage = new T.MeshLambertMaterial({
    map: textures.foliage,
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.41,
  });
  const time = { value: 0 };
  foliage.onBeforeCompile = (shader) => {
    shader.uniforms.age = time;
    shader.vertexShader =
      "uniform float age;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
       float tip=fract(uv.y*2.);
       transformed.x+=sin(position.x*.43+position.z*.28+age*1.87)*tip*tip*(position.y>6.?.39:.074);`,
      );
  };
  leaf.mount(root, foliage, false);
  return time;
}

export function buildForest(root, dusk, hunt = false, sight) {
  const age = forest(root, hunt ? glade : course, hunt ? sight : null);
  const markers = hunt ? null : beacons(root);
  const rnd = random(7042);
  const g = new T.BufferGeometry(),
    points = [];
  for (let i = 0; i < 9400; i++) points.push(340 * rnd() - 170, 61 * rnd(), 340 * rnd() - 170);
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  const dust = new T.ShaderMaterial({
    uniforms: { age, dusk },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform float age,dusk; varying vec4 light;
      void main(){
        float seed=fract(sin(position.z*2.+position.y)*153.1);
        vec3 p=position;
        p.y=mod(position.y-age*(.29+seed*.58),61.);
        p.x+=sin(position.x+age*.85)*1.93;
        vec4 pt=modelViewMatrix*vec4(p,1.);
        float fade=smoothstep(1.,5.,-pt.z)*(1.-smoothstep(42.,83.,-pt.z));
        light=vec4(mix(vec3(1.6,1.26,.56),vec3(.55,1.72,1.29),dusk),fade*(.44+.32*sin(age*2.87+seed*14.)));
        gl_Position=projectionMatrix*pt;
        gl_PointSize=clamp(104./max(1.,-pt.z),1.4,11.);
      }`,
    fragmentShader: `
      varying vec4 light;
      void main(){
        float a=1.-smoothstep(.03,.49,distance(gl_PointCoord,vec2(.5)));
        gl_FragColor=vec4(light.rgb,light.a*a*a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  root.add(new T.Points(g, dust));
  return {
    root,
    chimneys: [],
    pennants: [],
    update(t, trial, still) {
      age.value = t;
      markers?.(t, trial, still);
    },
  };
}
