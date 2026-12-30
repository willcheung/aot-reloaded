import * as T from "three";
import { gates } from "../world/woodland.mjs";
import { alarmGate } from "../game/campaign.mjs";
import { lookout } from "../game/companions.mjs";
import { bell } from "../world/gantry.mjs";

// One draw per live flare. Each wisp inherits the rocket position at the
// time it left the plume, then drifts in the crosswind and dissipates.
// Depth testing keeps the trail behind trees and the moving Scout.
function plume(scene) {
  const plane = new T.PlaneGeometry(2, 2);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute("position", plane.attributes.position);
  geometry.setAttribute(
    "delay",
    new T.InstancedBufferAttribute(
      Float32Array.from({ length: 64 }, (_, i) => (63 - i) / 63),
      1,
    ),
  );
  const age = { value: 0 },
    hue = { value: new T.Color() };
  const material = new T.ShaderMaterial({
    uniforms: { age, hue },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float delay;
      uniform float age;
      varying vec2 uvw;
      varying float fade,seed,head;
      void main(){
        uvw=position.xy;
        head=1.-step(.001,delay);
        float t=max(0.,age-delay*1.65);
        float drift=age-t;
        seed=delay*62.81;
        float radius=mix(.42+drift*1.13,3.75,head);
        vec3 path=vec3(2.25*t,22.*t-4.9*t*t,0.);
        path.x+=drift*(1.4+.56*cos(seed*1.16+age));
        path.y+=drift*(1.8+.4*sin(seed));
        vec4 p=modelViewMatrix*vec4(path,1.);
        float away=smoothstep(4.,16.,-p.z);
        p.xy+=uvw*radius;
        fade=away*step(.001,t)*(1.-smoothstep(2.3,3.1,age));
        fade*=mix(.45*(1.-delay),1.,head);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform vec3 hue;
      varying vec2 uvw;
      varying float fade,seed,head;
      void main(){
        float d=length(uvw);
        float grain=.11*sin(9.*uvw.x+seed)*cos(13.*uvw.y+seed);
        float smoke=1.-smoothstep(.12,1.,d+grain);
        float edge=1.-smoothstep(.52,1.,d);
        float glow=exp(-d*6.7);
        vec3 color=mix(hue*.82,hue*4.+vec3(10.*exp(-d*14.)),head);
        gl_FragColor=vec4(color,fade*edge*mix(smoke,min(1.,glow*2.25),head));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = mesh.visible = false;
  scene.add(mesh);
  let start = null;
  return {
    fire(time, point, color) {
      start = time;
      mesh.position.copy(point);
      hue.value.setHex(color);
    },
    tick(t) {
      age.value = t - start;
      mesh.visible = start !== null && age.value >= 0 && age.value < 3.1;
    },
    reset() {
      start = null;
      mesh.visible = false;
    },
  };
}

export function flares(scene) {
  const left = plume(scene),
    right = plume(scene);
  let last = -1,
    rescued = false,
    blocked = false;
  function clear() {
    last = -1;
    rescued = blocked = false;
    left.reset();
    right.reset();
  }
  function draw(g) {
    const t = g.total;
    if (g.trial) {
      const i = g.trial.index;
      if (i !== last && [alarmGate, 11, 16].includes(i)) {
        const gate = gates[i];
        const point = gate.center.clone().addScaledVector(gate.right, -10).addScaledVector(gate.dir, 12);
        point.y = Math.max(1, point.y - 8);
        left.fire(t, point, 0xff2711);
      }
      last = i;
    } else if (g.swarm) {
      if (g.defeated !== last && g.defeated > 0 && g.swarm.alive === 0)
        left.fire(t, bell.clone().addScalar(2), 0xffac35);
      last = g.defeated;
    } else {
      if (last === -1) {
        left.fire(t, lookout, 0x1cfa89);
        last = 0;
      }
      if (g.story.returned && !blocked) {
        blocked = true;
        right.fire(t, g.escape.p.pos, 0xffbc51);
      }
      if (!rescued && g.story.rescued) {
        rescued = true;
        left.fire(t, g.escape.p.pos.clone().add(new T.Vector3(0, 1, 0)), 0xffbe49);
      }
    }
    left.tick(t);
    right.tick(t);
  }
  return { clear, draw };
}
