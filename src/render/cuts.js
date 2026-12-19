// Draw a stroke directly in the character's existing skin pass. Rest
// coordinates survive blended skin weights, light changes and ragdolls.
// This also gives every mark the skin's depth test, fog and fade.
import { Vector4 } from "three";
import { maxCuts } from "../game/blade.mjs";
import { bruiseLight, bruisePass } from "./bruises.js";

const edges = 2 * maxCuts;
// Positive force is the leading wrist, negative is the crossing wrist.
// Four independent strokes share one fragment-uniform slot.
const groups = Math.ceil(edges / 4);
const ink = `
uniform int cutCount;
uniform vec4 cutOrigin[${edges}];
uniform vec4 cutEdge[${edges}];
uniform vec4 cutNormal[${edges}];
uniform vec4 cutForce[${groups}];
// Fractures kink at the boundaries of the chipped facets. Branches
// start at the sword path and radiate only as far as the blow carries.
vec3 fracture(vec3 light, vec2 q, vec3 seed, float aa, float force, float reveal, float coverage, float chalk) {
  float u=abs(q.y);
  if(u>1.15) return light;
  // The position in the atlas and the stroke tangent choose a different
  // fault on either side. No screen coordinates or noise in the clock.
  vec3 h=fract(seed*(q.y>0.?23.03:15.157)+seed.yzx*11.7);
  float signX=h.z>.5?1.:-1.;
  float a=.12+.26*h.y;
  float b=a+.115+.13*h.x;
  float origin=h.x-.45;
  float slope=.21+.85*h.z;
  float x=q.x*signX-origin;
  float primary=u*slope-(slope+.59)*max(0.,u-a)+1.24*max(0.,u-b)+.039*chalk;
  float branch=a*slope+(u-a)*1.42-.98*max(0.,u-b)+.03*chalk;
  float d=x-primary;
  if(u>a && u<b+.14 && abs(x-branch)<abs(d)) d=x-branch;
  float extent=force*reveal*(.59+.6*h.y);
  float k=1.-smoothstep(.37,1.,u/(extent+.008));
  float w=.014+.035*k;
  float line=1.-smoothstep(.007,w+aa,abs(d));
  float lip=1.-smoothstep(.008,.024+aa,abs(d+w+.014));
  float crack=coverage*smoothstep(.04,.13,u)*k;
  light*=1.-.93*line*crack;
  return light+vec3(.76,.66,.5)*lip*crack*(.48+chalk*.49);
}
vec3 cutLight(vec3 light, vec3 rest, vec3 outward, float textureNoise) {
  float footprint = length(fwidth(rest));
  for (int i=0; i<${edges}; ++i) {
    if(i>=cutCount) break;
    vec4 at=cutOrigin[i];
    vec3 q=(rest-at.xyz)*at.w;
    if(dot(q,q)>5.8) continue;
    vec4 stroke=cutEdge[i];
    vec4 plane=cutNormal[i];
    float front=dot(q,plane.xyz);
    float face=dot(outward,plane.xyz);
    if(front< -1.02 || front>0.82 || face< -0.28) continue;
    float fade=smoothstep(-1.02,-.41,front)*smoothstep(-.28,.24,face);
    float x=dot(q,stroke.xyz);
    float y=dot(q,cross(stroke.xyz,plane.xyz))-plane.w;
    float strength=cutForce[i/4][i%4];
    float power=abs(strength);
    float age=abs(stroke.w);
    float delay=strength<0.?.014:0.;
    float travel=smoothstep(0.,1.,(age-delay+.017)/(.109-.039*power));
    float head=-.78+2.65*travel;
    if(x>head+.23) continue;
    float spark=1.-smoothstep(.01,.172,age);
    float drawn=1.-smoothstep(head-.22,head+.23,x);
    float wet=1.-smoothstep(.18,4.7,age);
    float aa=clamp(at.w*footprint*.46,.012,.26);
    float tooth=sin(18.*x+plane.w*13.)+.53*sin(36.*x);
    y+=.034*sin(4.*x+plane.w)+.014*tooth+.028*textureNoise;
    float taper=1.-smoothstep(.36,1.01+.53*power,abs(x));
    float width=(.104+.025*tooth+.043*textureNoise)*taper*(.56+.53*power);
    float d=abs(y);
    float trench=1.-smoothstep(width*.46-aa,width+aa,d);
    float depth=1.-smoothstep(0.,.1+aa,d);
    float bevel=1.-smoothstep(.008,.048+aa,abs(y-width-.029));
    float stain=1.-smoothstep(.068,.42+.12*textureNoise+.03*tooth,d);
    float drag=1.-smoothstep(.017,.083+aa,abs(y+.178+.042*x));
    float haze=taper*fade*drawn;
    float nick=1.-smoothstep(.022,.094+aa,abs(y+width+.03));
    float point=1.-smoothstep(.03,.42+aa,abs(x-head));
    if(stroke.w<0. && power>.41){
      vec3 seed=fract(at.xyz*vec3(83.4,67.7,31.9)+stroke.xyz*7.9+plane.w*2.5);
      light=fracture(light,vec2(x,y),seed,aa,power,smoothstep(.016,.207,age-delay),haze,textureNoise);
    }
    vec3 stone=vec3(.094,.066,.046);
    vec3 red=vec3(.265,.012,.007);
    vec3 tint=stroke.w<0.?stone:red;
    float brightness=clamp(dot(light,vec3(.32,.55,.13))*3.,.12,1.);
    light=mix(light,.55*light+tint*(.39+.34*wet),haze*stain*.67);
    light*=1.-.45*nick*haze;
    light=mix(light,tint*vec3(.8,.46,.35)*brightness,haze*drag*smoothstep(-.7,.17,x)*.76);
    light=mix(light, mix(tint,vec3(.019,.002,.003),depth)*brightness,haze*trench);
    vec3 lip=stroke.w<0.?vec3(.7,.61,.47):vec3(.75,.163,.069);
    light+=haze*(lip*bevel*(.83+.54*textureNoise)*(.39+.65*wet)*(.17+.83*brightness)+
                 vec3(1.27,.31,.066)*spark*(trench+.28*stain));
    // A tight travelling glint stays in the material when an arm twists
    // away from the separate world-space fan of sparks.
    light+=fade*taper*point*spark*(trench+.37*stain)*vec3(4.2,2.05,.58)*(.38+.62*power);
  }
  return light;
}
`;

export function skinCuts(material, street) {
  const bruises = bruisePass();
  const slots = (length = edges) => ({ value: Array.from({ length }, () => new Vector4()) });
  const state = {
    cutCount: { value: 0 },
    cutOrigin: slots(),
    cutEdge: slots(),
    cutNormal: slots(),
    cutForce: slots(groups),
  };
  const paint = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-cuts";
  material.onBeforeCompile = (shader, renderer) => {
    paint(shader, renderer);
    Object.assign(shader.uniforms, state, bruises.state);
    const skin = street ? "swPaint.z>-.05" : "vFace.z<1.5";
    const sample = street ? "outgoingLight,swRest,swAxis,chalk.x" : "outgoingLight,vRest,vAxis,weave.x";
    shader.fragmentShader =
      bruiseLight +
      ink +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      if(${skin}) {
        if(bruiseCount>0) outgoingLight=pressureLight(${sample});
        if(cutCount>0) outgoingLight=cutLight(${sample});
      }
      #include <opaque_fragment>`,
      );
  };
  return (cuts, t, marks) => {
    bruises.sync(marks, t);
    let n = 0;
    if (cuts)
      for (const cut of cuts) {
        const { radius, edge, normal, offset, time, hard, second, secondOffset } = cut;
        const center = cut.skin?.rest ?? cut.center;
        if (t < time) continue;
        const age = Math.max(0.001, t - time);
        state.cutForce.value[n >> 2].setComponent(n % 4, cut.force);
        state.cutOrigin.value[n].copy(center).setW(1 / radius);
        state.cutEdge.value[n].copy(edge).setW(hard ? -age : age);
        state.cutNormal.value[n++].copy(normal).setW(offset);
        if (second) {
          state.cutForce.value[n >> 2].setComponent(n % 4, -cut.force);
          state.cutOrigin.value[n].copy(center).setW(1 / radius);
          state.cutEdge.value[n].copy(second).setW(hard ? -age : age);
          state.cutNormal.value[n++].copy(normal).setW(secondOffset);
        }
      }
    state.cutCount.value = n;
  };
}
