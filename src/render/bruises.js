import { Vector4 } from "three";
import { smooth } from "../shared.mjs";
import { maxBruises } from "../world/bruise.mjs";

// Pressure broadens into a broken ring under skin. Hardened plates
// pick up chalky wear and a dark compressed centre instead of a welt.
export const bruiseLight = `
uniform int bruiseCount;
uniform vec4 bruiseOrigin[${maxBruises}];
uniform vec4 bruiseAxis[${maxBruises}];
vec3 pressureLight(vec3 light, vec3 rest, vec3 outward, float grain) {
  for(int i=0; i<${maxBruises}; ++i) {
    if(i>=bruiseCount) break;
    vec4 mark=bruiseOrigin[i];
    vec3 d=(rest-mark.xyz)*mark.w;
    if(dot(d,d)>3.4) continue;
    vec4 impact=bruiseAxis[i];
    float facing=dot(impact.xyz,outward);
    float depth=dot(d,impact.xyz);
    if(facing<-.22 || abs(depth)>1.12) continue;
    vec3 plane=d-depth*impact.xyz;
    float edge=.085*sin(dot(plane,vec3(8.,-3.,6.)))+.059*cos(dot(plane,vec3(4.,11.,-7.)));
    float r=length(plane)+edge+.16*grain;
    float mask=smoothstep(-.22,.37,facing)*(1.-smoothstep(.56,1.12,abs(depth)));
    float spread=1.-smoothstep(.22,1.37,r);
    float core=1.-smoothstep(.09,.82,r);
    float rim=1.-smoothstep(.03,.24,abs(r-.71));
    float weight=mask*abs(impact.w);
    vec3 blood=light*mix(vec3(1.,.36,.32),vec3(.29,.13,.24),core);
    blood+=rim*vec3(.064,.006,.004);
    vec3 scuff=light*mix(vec3(.88,.78,.69),vec3(.21,.19,.18),core);
    if(impact.w<0.) scuff+=vec3(.32,.24,.18)*(rim*.5+grain*.75);
    light=mix(light,impact.w<0.?scuff:blood,weight*spread);
  }
  return light;
}
`;

export function bruisePass() {
  const slots = () => ({ value: Array.from({ length: maxBruises }, () => new Vector4()) });
  const state = { bruiseCount: { value: 0 }, bruiseOrigin: slots(), bruiseAxis: slots() };
  function sync(marks, t) {
    let n = 0;
    if (marks)
      for (const mark of marks) {
        const age = t - mark.time;
        if (age < 0 || age > 10) continue;
        const pressure = mark.strength * (0.49 + 0.51 * smooth(age / 0.18)) * (1 - smooth((age - 4) / 6));
        state.bruiseOrigin.value[n].copy(mark.center).setW(1 / mark.radius);
        state.bruiseAxis.value[n++].copy(mark.normal).setW(mark.hard ? -pressure : pressure);
      }
    state.bruiseCount.value = n;
  }
  return { state, sync };
}
