import { MeshStandardMaterial } from "three";
import {
  titanPainter,
  surface,
  hardening,
  crystal,
  roughness,
  lighting,
  reliefNormal,
} from "./titan-finish.js";

// Pigment is a linear vertex colour. All shading, pressure marks, wounds
// and the two independent hardening fronts are evaluated in the live scene.
export function titanPigment(id, load, grain) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.025 });
  const varyings = "varying vec3 vRest, vAxis, vFace;\n";
  function paint(shader) {
    shader.uniforms.grainMap = { value: grain };
    shader.vertexShader =
      "attribute vec3 portrait;\n" +
      varyings +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\n vRest=position; vAxis=normal; vFace=portrait;",
      );
    shader.fragmentShader =
      varyings +
      `uniform sampler2D grainMap;
      uniform float titanType;
      uniform vec4 titanLoad;
      const float vShade=1.;
      ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec3 surface=diffuseColor.rgb;
          vec3 vB=vec3(0.,0.,vAxis.z);
          vec3 weights=vAxis*vAxis;
          weights/=max(.001,dot(weights,vec3(1.)));
          vec3 pos=vRest*1.62;
          vec3 weave=texture2D(grainMap,pos.zy).rgb*weights.x
                    +texture2D(grainMap,pos.xz).rgb*weights.y
                    +texture2D(grainMap,pos.xy).rgb*weights.z-.5;
          float grit=dot(weave,vec3(.171,.342,.129));
          ${surface}
          if(hair>.5){
            float u=(vFace.x-4.)*68.+.84*sin(vFace.y*14.);
            float keep=1.-smoothstep(.4,2.7,fwidth(u));
            float strand=.27*sin(u*3.7)+.17*cos(u*1.9)+.14*sin(u*8.5);
            surface*=1.+strand*keep;
            grit*=.32;
          } else if(vFace.z>.5){
            // The moving lids occlude a stationary cornea and limbal ring.
            float iris=1.-smoothstep(.23,.91,abs(vFace.x-3.));
            float glint=step(6.9,vFace.x);
            totalEmissiveRadiance+=vec3(.128,.335,.086)*iris+vec3(.51)*glint;
            grit*=.17;
          } else {
            surface*=vec3(.876,.919,.946);
          }
          float hardened=0.;
          ${hardening}
          float luma=dot(surface,vec3(.36,.46,.18));
          vec3 crystal=vec3(.534,.646,.777)*(.356+grit*.77+1.44*luma);
          ${crystal}
          diffuseColor.rgb=surface;`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          ${roughness}
          roughnessFactor=mix(roughnessFactor,.29,hardened);`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
          metalnessFactor=mix(metalnessFactor,.23,hardened);`,
        )
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n ${reliefNormal}`)
        .replace(
          "#include <opaque_fragment>",
          `${lighting}
          // A broad broken sheen on the outer ridges follows live key and sky light.
          float band=1.-smoothstep(.03,.19,abs(vFace.y-.414+.042*cos(vFace.x*23.)));
          outgoingLight+=hair*exposure*band*(.15+.85*lightBand)*vec3(.013,.011,.012);
          #include <opaque_fragment>`,
        );
  }
  material.onBeforeCompile = titanPainter(paint, id, load);
  return material;
}
