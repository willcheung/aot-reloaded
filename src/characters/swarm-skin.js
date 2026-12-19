import * as T from "three";
import { sockets, eyeShader } from "./swarm-gaze.mjs";

// The street Titans have a painted face but no front/back body photographs.
// A continuous peach colour field extends around the entire figure. Bands of
// warm shadow, fine chalk grain and short hatch marks follow the skinned mesh.
export function streetMaterial(p, faces, grainMap, lids) {
  const eye = sockets(p.face);
  const skin = new T.Color(p.skin),
    hair = new T.Color(p.hair);
  const mat = new T.MeshStandardMaterial({ map: faces, roughness: 0.88, metalness: 0 });
  mat.name = "Swarm · " + p.gait;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      swBlink: lids,
      swLeft: { value: new T.Vector4(...(eye?.left ?? [0, 0, 1, 0])) },
      swRight: { value: new T.Vector4(...(eye?.right ?? [0, 0, 1, 0])) },
      swLids: { value: new T.Vector4(...(eye?.lids ?? [0, 0, 0, 0])) },
      swGaze: { value: new T.Vector4(...(eye?.gaze ?? [0, 0, 0]), eye?.aspect ?? 1) },
      swSkin: { value: skin },
      swHair: { value: hair },
      swGrain: { value: grainMap },
      swProfile: {
        value: new T.Vector3(...[p.joints[7], p.joints[9], p.joints[8]].map((y) => (1200 - y) * 0.0015)),
      },
    });
    shader.vertexShader =
      `
    attribute vec3 portrait;
    attribute float shade;
    varying vec3 swPaint,swRest,swAxis;
    varying float swAO;
    ` +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        `
      #include <uv_vertex>
      swPaint=portrait;swRest=position;swAxis=normal;swAO=shade;
    `,
      );
    shader.fragmentShader =
      `
      ${eyeShader}
      uniform vec3 swSkin,swHair,swProfile;
      uniform sampler2D swGrain;
      varying vec3 swPaint,swRest,swAxis;
      varying float swAO;
    ` +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      // The sign distinguishes hair strips from the facial projection. UV
      // interpolation always stays within one portrait, even along the jaw.
      float hairMask=clamp(-swPaint.z,0.,1.);
      float inkMask=max(swPaint.z,0.);
      vec3 tri=swAxis*swAxis;
      tri/=max(.01,dot(tri,vec3(1.)));
      vec3 point=swRest*1.43;
      vec3 chalk=texture2D(swGrain,point.zy).rgb*tri.x+texture2D(swGrain,point.xz).rgb*tri.y+texture2D(swGrain,point.xy).rgb*tri.z-.5;
      vec3 mottled=texture2D(swGrain,point.xy*.213+point.zz*.071).rgb-.5;
      vec3 span=swRest.y-swProfile;
      vec3 rouge=exp(-span*span*vec3(188.,118.,209.));
      float blush=clamp(rouge.y+(rouge.x+rouge.z)*smoothstep(.17,.29,abs(swRest.x)),0.,1.);
      vec3 base=swSkin*vec3(.855,.715,.634)*mix(vec3(1.),vec3(1.04,.8,.73),.68*blush);
      base*=1.+dot(chalk,vec3(.149,.078,.203))+dot(mottled,vec3(.163,.103,.275));
      base*=vec3(1.,.98,.951)+vec3(.17,-.038,-.119)*mottled.z;
      vec3 painted=texture2D(map,swPaint.xy).rgb;
      if(swGaze.z>0.) painted=streetEyes(painted,swPaint.xy);
      vec3 paper=swSkin/vec3(.74,.355,.184);
      painted*=mix(vec3(1.),paper,.66);
      vec3 pigment=mix(base,painted*1.13,inkMask);
      float sheen=texture2D(swGrain,swPaint.xy).g;
      vec3 lock=swHair*(.56+sheen*1.32+.33*chalk.x);
      diffuseColor.rgb *= mix(pigment,lock,hairMask)*swAO;
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
      // Short pen strokes and broken, ochre rim lights in the half tones.
      float nv=abs(dot(normal,normalize(vViewPosition)));
      vec3 brush=normalize(vec3(-.51,.79,.32));
      float halfLight=dot(brush,normal);
      float fill=.643+.30*smoothstep(-.07,.24,halfLight)+.173*smoothstep(.45,.72,halfLight);
      float grain=smoothstep(.14,.34,abs(chalk.y+.11*chalk.x));
      float pen=1.-.18*grain*(1.-smoothstep(-.13,.21,halfLight));
      float contour=smoothstep(.052,.22,nv);
      float shine=pow(1.-nv,2.6)*smoothstep(.15,.81,halfLight);
      float blushLight=clamp(dot(outgoingLight,vec3(.32,.57,.11))*3.,0.,1.);
      outgoingLight*=mix(.39,1.,contour)*mix(fill*pen,1.,inkMask*.7);
      outgoingLight+=blushLight*shine*mix(vec3(.21,.114,.058),vec3(.35,.238,.15),hairMask);
      float band=1.-smoothstep(.07,.37,abs(dot(normal,vec3(-.28,.902,.32))-.57));
      outgoingLight+=hairMask*vec3(.055,.044,.039)*band*band*(.21+1.27*sheen)*smoothstep(.09,.61,nv);
      outgoingLight*=1.+hairMask*(sheen-.5)*.89;
      #include <opaque_fragment>
    `,
        );
  };
  return mat;
}
