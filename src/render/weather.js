import * as T from "three";
import { locatePart } from "../game/zones.mjs";
import { pi, random, smooth } from "../shared.mjs";
const rng = random(105);
export function mist(scene, N) {
  const geo = new T.InstancedBufferGeometry();
  geo.copy(new T.PlaneGeometry(1, 1));
  geo.instanceCount = N;
  let position = new T.InstancedBufferAttribute(new Float32Array(4 * N), 4);
  let tint = new T.InstancedBufferAttribute(new Float32Array(4 * N), 4);
  geo.setAttribute("offset", position);
  geo.setAttribute("tint", tint);
  let mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { t: { value: 0 } },
    vertexShader: `
 attribute vec4 offset,tint;
 varying vec4 color;
 varying vec2 point;
 varying float spin;
 void main(){
  vec4 eye=modelViewMatrix*vec4(offset.xyz,1.);
  color=tint;
  color.a*=smoothstep(.03,.44,-eye.z/offset.w);
  spin=mod(float(gl_InstanceID)*.373,6.28);
  point=uv-.5;
  eye.xy+=position.xy*offset.w;
  gl_Position=projectionMatrix*eye;
 }`,
    fragmentShader: `
 uniform float t;
 varying vec2 point;
 varying float spin;
 varying vec4 color;
 float hash21(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
 }
 float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);
 }
 void main(){
 float dist=length(point);
 if(dist>.5)discard;
 vec2 p=point*4.+spin;
 float cloud=.52*noise(p+vec2(t*.09,-t*.065))+.31*noise(p*2.33-vec2(t*.14,t*.117))+.17*noise(p*5.-t*.21);
 float op=(1.-smoothstep(.03,.5,dist))*smoothstep(.16,.8,cloud);
 gl_FragColor=vec4(color.rgb*(.89+.31*cloud),op*color.a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  let fog = new T.Mesh(geo, mat);
  fog.frustumCulled = false;
  fog.renderOrder = 2;
  scene.add(fog);
  return { mat, geo, position, tint };
}
export function haze(scene, sources, dusk = { value: 0 }) {
  // 120 ambient particles, two Colossal-sized plumes (or one plus
  // foot dust), and six wisps for each of the nine street Titans.
  const N = 120 + 42 + 36 + 6 * 9;
  const { mat, geo, position, tint } = mist(scene, N);
  const route = [
    [-21, 9, 8],
    [29, 12, 3],
    [-45, 10, -52],
    [56, 13, -29],
    [-65, 9, 47],
    [-4, 8, -92],
    [80, 11, 74],
    [5, 11, 124],
  ];
  const clouds = Array.from({ length: N }, (_, i) => ({ phase: rng(), shift: rng() * 7, drift: rng() * 6 }));
  const flakes = new T.BufferGeometry(),
    pts = [];
  for (let i = 0; i < 1210; i++) pts.push(rng() * 239 - 119.5, rng() * 46, rng() * 239 - 119.5);
  flakes.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  const ember = new T.Points(
    flakes,
    new T.ShaderMaterial({
      uniforms: { t: mat.uniforms.t, dusk },
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
        uniform float t,dusk;
        varying vec4 tint;
        void main(){
          float seed=fract(position.x*.893+position.y*.387+position.z*.497);
          float u=fract(t*(.031+seed*.033)+position.y/46.);
          float sway=t*(.42+.61*seed)+position.z;
          vec3 p=vec3(position.x+19.*u+sin(sway)*1.4,u*46.,position.z+cos(sway*.92)*1.61);
          vec4 eye=modelViewMatrix*vec4(p,1.);
          float z=max(.33,-eye.z);
          float w=smoothstep(1.4,4.2,z)*(1.-smoothstep(28.,94.,z));
          w*=sin(3.14159*u)*(.55+.39*sin(sway*3.17));
          tint=vec4(mix(vec3(1.39,1.04,.58),vec3(2.51,.68,.13),dusk),w);
          gl_PointSize=clamp((92.+84.*seed)/z,1.5,9.);
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader: `
        varying vec4 tint;
        void main(){
          float r=length(gl_PointCoord-.5)*2.;
          gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.01,1.,r)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(ember);
  // Soft grounded shadows back up the directional shadow when the contact patch is subpixel.
  let shade = new T.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    vertexShader: `varying vec2 v;void main(){
      v=uv-.5;
      vec4 p=vec4(position,1.);
      #ifdef USE_INSTANCING
      p=instanceMatrix*p;
      #endif
      gl_Position=projectionMatrix*modelViewMatrix*p;
    }`,
    fragmentShader: `varying vec2 v;void main(){gl_FragColor=vec4(.038,.024,.028,.78*(1.-smoothstep(0.,.51,length(v))));}`,
  });
  let patches = Array.from({ length: 9 }, () => {
    let m = new T.Mesh(new T.PlaneGeometry(1, 1), shade);
    m.rotation.x = -pi / 2;
    scene.add(m);
    return m;
  });
  const crowd = new T.InstancedMesh(patches[0].geometry, shade, 36);
  crowd.frustumCulled = false;
  scene.add(crowd);
  const patch = new T.Object3D();
  patch.rotation.x = -pi / 2;
  const injury = { zone: 0, zonePoint: new T.Vector3(), zoneAxis: new T.Vector3() };
  function tick(
    t,
    hero,
    titan,
    floor = 0,
    steam = 0,
    ownSteam = 0,
    study = false,
    defense = null,
    forest = false,
  ) {
    ember.visible = !!titan;
    if (!titan) {
      geo.instanceCount = 0;
      crowd.count = 0;
      for (const m of patches) m.visible = false;
      const p = hero.root.position;
      patches[0].visible = p.y - floor < 0.35;
      patches[0].position.set(p.x, floor + 0.06, p.z);
      patches[0].scale.set(1.31, 0.79, 1);
      return;
    }
    const night = dusk.value;
    mat.uniforms.t.value = t;
    let duel = hero.id !== "rider";
    const solo = study && defense?.swarm.units.length === 1;
    for (let i = 0; i < 120; i++) {
      let { phase, shift, drift } = clouds[i];
      if (i < 80) {
        let [x, y, z] = route[i % route.length],
          q = (phase + t * 0.052) % 1;
        position.setXYZW(
          i,
          x + q * q * 29 + Math.cos(q * 8 + shift) * 2,
          y + q * 40 + drift,
          z + Math.sin(q * 6 + shift) * 4,
          13 + q * 29,
        );
        let light = q * (night ? 0.052 : 0.23);
        tint.setXYZW(
          i,
          (night ? 0.026 : 0.082) + light,
          (night ? 0.033 : 0.075) + light,
          (night ? 0.061 : 0.082) + light,
          0.53 * smooth(q * 8) * (1 - q),
        );
      } else {
        let q = (phase + t * 0.041) % 1,
          pos = sources[i % sources.length];
        if (!pos) {
          tint.setXYZW(i, 0, 0, 0, 0);
          continue;
        }
        position.setXYZW(i, pos.x + q * 11, pos.y + q * 20, pos.z + Math.sin(q * 10 + shift), 4 + q * 16);
        tint.setXYZW(
          i,
          night ? 0.162 : 0.67,
          night ? 0.214 : 0.64,
          night ? 0.288 : 0.6,
          0.31 * smooth(q * 11) * (1 - q),
        );
      }
    }

    // Submit only live emitters. The reticle can change every frame, so
    // neither steam nor wounds should follow the selected enemy.
    let count = 120;
    function plume(owner, flow, amount) {
      if (owner.id !== "colossal" || !owner.root.visible) return;
      const center = owner.fallen?.heart ?? owner.root.position;
      const r = owner.root.scale.y * 1.8;
      const strength = (study ? 0.035 : 0.292) * (forest ? 0.34 : 1);
      for (let j = 0; j < amount; j++) {
        const i = count++;
        const { phase, shift, drift } = clouds[i];
        const q = (phase + t * (0.27 + flow * 0.14)) % 1;
        const a = shift + t * 0.072;
        const radius = r * (0.18 + drift * 0.025 + q * flow * 0.23);
        position.setXYZW(
          i,
          center.x + Math.sin(a) * radius + q * 4,
          center.y + r * (drift * 0.099 + q * 0.44),
          center.z + Math.cos(a) * radius,
          (0.093 + 0.44 * q) * r,
        );
        tint.setXYZW(i, 0.92, 0.78, 0.66, (strength + flow * 0.61) * Math.sin(q * pi));
      }
    }
    const captain = defense?.swarm.captain;
    if (captain?.id === "colossal" && captain.hp && captain !== defense.e) {
      plume(captain.model, Math.min(1, captain.wind * 0.53 + captain.smash * 0.41), 42);
    } else plume(titan, steam, 42);
    if (duel) plume(hero, ownSteam, 36);

    if (defense) {
      const units = defense.swarm.units;
      for (const runner of units) {
        const zone = runner.injuryZone;
        const remaining = runner.refractory?.[zone];
        if (!runner.normal || !runner.hp || !remaining) continue;
        // Use the same moving surface point as the strike, even in a fall.
        injury.zone = zone;
        locatePart(injury, runner);
        const origin = injury.zonePoint;
        const size = runner.h;
        for (let j = 0; j < 6; j++) {
          const i = count++;
          const age = (j / 6 + t * 0.81 + zone * 0.3) % 1;
          const swirl = age * 7 - t * 2 + zone;
          position.setXYZW(
            i,
            origin.x + size * (0.016 * Math.sin(swirl) + age * age * 0.039),
            origin.y + size * (age * 0.17 - 0.012),
            origin.z + size * 0.02 * Math.cos(swirl),
            size * (0.042 + age * 0.1),
          );
          tint.setXYZW(
            i,
            1.24,
            1.19,
            1.08,
            (night ? 0.19 : 0.36) * smooth(remaining * 2) * Math.sin(age * pi),
          );
        }
      }

      // Earth-colored foot dust stays below the knees, never on the body.
      const dust = solo ? 9 : study ? 78 : 36;
      for (let j = 0; j < dust && units.length; j++) {
        const runner = units[j % units.length];
        const weight = study ? 0.395 : runner.dead || runner.fall ? 0 : runner.walk * 0.198;
        if (!weight) continue;
        const i = count++;
        const { phase, shift } = clouds[(study ? 120 : 162) + j];
        const root = runner.model.root;
        const q = (phase + t * 0.826) % 1,
          a = root.rotation.y;
        const w = runner.h;
        const spread = w * (shift - 3.5) * 0.054;
        const lag = w * (q * 0.39 - 0.044);
        position.setXYZW(
          i,
          root.position.x + spread * Math.cos(a) - lag * Math.sin(a),
          w * (0.024 + q * 0.101),
          root.position.z - spread * Math.sin(a) - lag * Math.cos(a),
          w * (0.14 + q * 0.47),
        );
        tint.setXYZW(i, 0.714, 0.568, 0.421, weight * Math.sin(pi * q));
      }
    }
    geo.instanceCount = count;
    position.needsUpdate = tint.needsUpdate = true;
    let p = hero.root.position;
    patches[0].position.set(p.x, floor + 0.023, p.z);
    patches[0].scale.set(1.27, 0.77, 1);
    patches[0].visible = !study && !duel && p.y < floor + 0.24;
    // The crowd uses one extra draw call, including on the low graphics setting.
    crowd.count = 0;
    if (defense)
      for (const other of defense.swarm.units) {
        if (other === defense.e || other.dead > 0) continue;
        for (const side of other.model.sides) {
          patch.position.setFromMatrixPosition(side.foot.matrixWorld);
          if (patch.position.y > other.h * 0.16) continue;
          patch.position.y = 0.015;
          patch.scale.set(other.h * 0.208, other.h * 0.27, 1);
          patch.updateMatrix();
          crowd.setMatrixAt(crowd.count++, patch.matrix);
        }
      }
    crowd.visible = crowd.count > 0;
    if (crowd.visible) crowd.instanceMatrix.needsUpdate = true;
    for (let i = 1; i < 9; i++) {
      if (i > 4 && !duel) {
        patches[i].visible = false;
        continue;
      }
      let actor = i > 4 ? hero : titan,
        r = actor.root.scale.y * 1.8,
        k = (i - 1) % 4;
      let obj = k <= 1 ? actor.sides[k].foot : actor.sides[k - 2].hand;
      let v = obj.getWorldPosition(patches[i].position);
      patches[i].visible = actor.root.visible && v.y < r * 0.16;
      v.y = 0.015;
      patches[i].scale.set(r * 0.208, r * 0.27, 1);
    }
  }
  return tick;
}
