import * as T from "three";
import { fullEvacuation } from "../game/campaign.mjs";
import { random } from "../shared.mjs";

// One light for each person across the canal. Keep even a perfect rescue
// to a single draw. Paper and halo share a depth test against the roofs.
export function lanterns(scene) {
  const shape = new T.PlaneGeometry(2, 2);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = shape.index;
  geometry.setAttribute("position", shape.attributes.position);
  const roll = random(1884);
  const origin = [];
  for (let i = 0; i < fullEvacuation; i++) {
    const side = i % 2 ? 1 : -1;
    const near = roll() < 0.25;
    origin.push(
      side * (near ? 13 + roll() * 21 : 10 + roll() * 50),
      10 + roll() * 3,
      near ? 82 + roll() * 18 : 29 - roll() * 80,
      roll(),
    );
  }
  const launch = new T.InstancedBufferAttribute(new Float32Array(fullEvacuation), 1);
  geometry.setAttribute("origin", new T.InstancedBufferAttribute(new Float32Array(origin), 4));
  geometry.setAttribute("launch", launch);
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time },
    vertexShader: `
      attribute vec4 origin;
      attribute float launch;
      uniform float time;
      varying vec2 paper;
      varying float light;
      void main(){
        float t=max(0.,time-launch);
        float seed=origin.w*24.;
        float a=t*(.68+.85*origin.w);
        vec3 at=origin.xyz;
        at.x+=a*.54 + sin(seed+t*.39)*1.8;
        at.z-=a*.48;
        at.y+= 14.*(1.-exp(-a*.19)) + .44*a + .51*cos(seed+t*.5);
        vec4 p=modelViewMatrix*vec4(at,1.);
        float angle=.13*sin(t*.95+seed);
        paper=position.xy;
        float s=sin(angle), c=cos(angle);
        p.xy+=mat2(c,s,-s,c)*paper*(1.76+.55*origin.w);
        light=smoothstep(0.,.6,t)*smoothstep(12.,28.,-p.z)*(1.-smoothstep(52.,86.,at.y));
        light*=.95+.05*sin(seed+time*4.);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec2 paper;
      varying float light;
      void main(){
        vec2 v=paper;
        float core=length(v);
        float halo=exp(-core*4.)*(1.-smoothstep(.65,1.,core));
        float shell=length(vec2(max(abs(v.x)-.12-.026*v.y,0.),max(abs(v.y)-.2,0.)));
        float edge=max(.026,fwidth(shell));
        float skin=1.-smoothstep(.04,.04+edge,shell);
        float rim=smoothstep(.16,.23,abs(v.y));
        vec3 paperColor=mix(vec3(4.,1.2,.17),vec3(.62,.1,.02),rim);
        vec3 glow=vec3(2.2,.47,.061)*(.57+halo);
        gl_FragColor=vec4(mix(glow,paperColor,skin),light*max(halo*1.04,skin));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = mesh.visible = false;
  scene.add(mesh);
  function clear() {
    geometry.instanceCount = 0;
    mesh.visible = false;
  }
  clear();
  function draw(g) {
    const { saved, previous } = g.story;
    time.value = g.total;
    mesh.visible = saved > 0;
    if (geometry.instanceCount === saved) return;
    for (let i = geometry.instanceCount; i < saved; i++) {
      // On return from the supply screen, the previous convoy is already
      // in the sky. New lights leave in a ripple from the water.
      launch.setX(
        i,
        g.total + (i < previous ? -7 - (previous - i) * 0.14 : (i - geometry.instanceCount) * 0.054),
      );
    }
    launch.needsUpdate = true;
    geometry.instanceCount = saved;
  }
  return { clear, draw };
}
