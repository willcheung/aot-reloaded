// Draw a stroke directly in the character's existing skin pass. Rest
// coordinates survive blended skin weights, light changes and ragdolls.
// This also gives every mark the skin's depth test, fog and fade.
import { Vector4 } from "three";
import { maxCuts } from "../game/blade.mjs";

const edges = 2 * maxCuts;
const ink = `
uniform int cutCount;
uniform vec4 cutOrigin[${edges}];
uniform vec4 cutEdge[${edges}];
uniform vec4 cutNormal[${edges}];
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
    float age=abs(stroke.w);
    float spark=1.-smoothstep(.01,.17,age);
    float wet=1.-smoothstep(.18,4.7,age);
    float aa=clamp(at.w*footprint*.46,.012,.26);
    float tooth=sin(18.*x+plane.w*13.)+.53*sin(36.*x);
    y+=.034*sin(4.*x+plane.w)+.014*tooth+.028*textureNoise;
    float taper=1.-smoothstep(.38,1.51,abs(x));
    float width=(.106+.025*tooth+.043*textureNoise)*taper;
    float d=abs(y);
    float trench=1.-smoothstep(width*.46-aa,width+aa,d);
    float depth=1.-smoothstep(0.,.1+aa,d);
    float bevel=1.-smoothstep(.008,.048+aa,abs(y-width-.029));
    float stain=1.-smoothstep(.068,.42+.12*textureNoise+.03*tooth,d);
    float drag=1.-smoothstep(.017,.083+aa,abs(y+.178+.042*x));
    float haze=taper*fade;
    vec3 stone=vec3(.094,.066,.046);
    vec3 red=vec3(.265,.012,.007);
    vec3 tint=stroke.w<0.?stone:red;
    float brightness=clamp(dot(light,vec3(.32,.55,.13))*3.,.12,1.);
    light=mix(light,.55*light+tint*(.39+.34*wet),haze*stain*.71);
    light=mix(light,tint*vec3(.8,.46,.35)*brightness,haze*drag*smoothstep(-.7,.17,x)*.76);
    light=mix(light, mix(tint,vec3(.019,.002,.003),depth)*brightness,haze*trench);
    vec3 lip=stroke.w<0.?vec3(1.,.87,.64):vec3(.75,.163,.069);
    light+=haze*(lip*bevel*(.53+.48*textureNoise)*(.29+.52*wet)*brightness+
                 vec3(1.94,.41,.081)*spark*(trench+.35*stain));
  }
  return light;
}
`;

export function skinCuts(material, street) {
  const slots = () => ({ value: Array.from({ length: edges }, () => new Vector4()) });
  const state = { cutCount: { value: 0 }, cutOrigin: slots(), cutEdge: slots(), cutNormal: slots() };
  const paint = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-cuts";
  material.onBeforeCompile = (shader, renderer) => {
    paint(shader, renderer);
    Object.assign(shader.uniforms, state);
    const surface = street
      ? "if(swPaint.z>-.05) outgoingLight=cutLight(outgoingLight,swRest,swAxis,chalk.x);"
      : "if(vFace.z<1.5) outgoingLight=cutLight(outgoingLight,vRest,vAxis,weave.x);";
    shader.fragmentShader =
      ink +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      if(cutCount>0) { ${surface} }
      #include <opaque_fragment>`,
      );
  };
  return (cuts, t) => {
    let n = 0;
    if (cuts)
      for (const cut of cuts) {
        const { center, radius, edge, normal, offset, time, hard, second, secondOffset } = cut;
        const age = Math.max(0.001, t - time);
        state.cutOrigin.value[n].copy(center).setW(1 / radius);
        state.cutEdge.value[n].copy(edge).setW(hard ? -age : age);
        state.cutNormal.value[n++].copy(normal).setW(offset);
        if (second) {
          state.cutOrigin.value[n].copy(center).setW(1 / radius);
          state.cutEdge.value[n].copy(second).setW(hard ? -age : age);
          state.cutNormal.value[n++].copy(normal).setW(secondOffset);
        }
      }
    state.cutCount.value = n;
  };
}
