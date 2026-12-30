import * as T from "three";
import { moveInstance } from "./instances.js";
import { random } from "../shared.mjs";

// These five bays sit outside the playable district. Keep the original
// transforms so that a return to Arcade restores every merlon and coping.
export function breach(scene, gate) {
  const roll = random(773),
    axis = new T.Vector3(0, 0, 1);
  const panels = gate.map(({ matrix }) => {
    const center = new T.Vector3().setFromMatrixPosition(matrix);
    const offset = center.x + 12.5;
    const edge = Math.abs(offset) > 19;
    const height = edge ? (offset < 0 ? 14 : 5) : offset < -7 ? 32 : offset > 7 ? 23 : 45;
    const tilt = Math.sign(offset) * (edge ? 0.24 : 0.44) * (1 + roll() * 0.33);
    const m = new T.Matrix4().makeRotationAxis(axis, tilt);
    m.multiply(new T.Matrix4().makeTranslation(-center.x, -51, -center.z));
    m.premultiply(new T.Matrix4().makeTranslation(center.x, 51 - height - roll() * 3, center.z + roll() * 2));
    return m.multiply(matrix);
  });
  const plane = new T.PlaneGeometry(2, 2);
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute("position", plane.attributes.position);
  geo.index = plane.index;
  const plumes = [];
  for (let i = 0; i < 144; i++) {
    const fire = i >= 88;
    plumes.push(roll() ** 1.43 * 39 - 19, roll(), roll(), fire ? 1 : 0);
  }
  geo.setAttribute("seed", new T.InstancedBufferAttribute(new Float32Array(plumes), 4));
  const time = { value: 0 };
  const smoke = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time },
      vertexShader: `
      attribute vec4 seed;
      uniform float time;
      varying vec2 st;
      varying float flame,fade,age,swirl;
      void main(){
        st=position.xy;
        flame=seed.w;
        float rate=mix(.089,.53,flame);
        age=fract(seed.z+time*rate*(.72+seed.y*.51));
        float y=age*mix(127.,12.+seed.y*5.,flame);
        float x=seed.x - 12.5 + y*(.32+seed.y*.33);
        swirl=12.56*seed.y+age*5.;
        x+=sin(swirl)*(1.+age*4.);
        y+=9.+(seed.x<0.?-seed.x*.18:seed.x*.49)+seed.y*3.;
        vec4 p=modelViewMatrix*vec4(x,y,-172.+seed.y*12.+flame*3.,1.);
        float size=mix(10.+age*(16.+seed.y*13.),(3.+seed.y*4.)*(1.-.76*age),flame);
        p.xy+=st*size*vec2(1.,1.+flame*.75);
        fade=(1.-smoothstep(.12,1.,age))*smoothstep(0.,.1,age);
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `
      varying vec2 st;
      varying float flame,fade,age,swirl;
      void main(){
        float r=length(st);
        float noise=.089*sin(st.x*13.+swirl)*cos(st.y*11.-swirl)+.075*cos(st.y*15.+st.x*6.+swirl);
        float ink=1.-smoothstep(.22,1.,r+noise);
        vec3 soot=mix(vec3(.023,.012,.011),vec3(.13,.135,.146),clamp(age+.13*r+noise,0.,1.));
        vec3 ember=mix(vec3(4.9,1.1,.18),vec3(1.83,.117,.007),smoothstep(.02,.82,r+age));
        gl_FragColor=vec4(mix(soot,ember,flame),fade*ink*mix(.54,.68,flame));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  smoke.frustumCulled = smoke.visible = false;
  scene.add(smoke);
  function set(on) {
    if (on === smoke.visible) return;
    smoke.visible = on;
    gate.forEach(({ mesh, index, matrix }, i) => moveInstance(mesh, index, on ? panels[i] : matrix));
  }
  return {
    draw(g) {
      set(true);
      time.value = g.district.clock;
    },
    clear() {
      set(false);
    },
  };
}
