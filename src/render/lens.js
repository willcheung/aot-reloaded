import * as T from "three";
import { clamp } from "../shared.mjs";

// Where moving foliage or the swinging bell crosses the boom, feather
// only the foreground in the scout's sight line. The shadow
// pass still sees each intact piece. A zero sight vector disables this
// during inspection and the dedicated shot of the collapsing bell.
export function foregroundClearance(material, sight, clearance = 0.92, overhang = 0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.scoutSight = { value: sight };
    shader.uniforms.scoutClearance = { value: clearance };
    shader.uniforms.scoutOverhang = { value: overhang };
    shader.fragmentShader =
      "uniform vec3 scoutSight; uniform float scoutClearance; uniform float scoutOverhang;\n" +
      shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `#include <alphatest_fragment>
       float reach = -scoutSight.z;
       // A short camera boom can put a canopy just beyond the scout's
       // head while the threat is above it. Only street props opt in.
       float extra = scoutOverhang * (1. - smoothstep(4.,7.,reach));
       if (reach > 0. && vViewPosition.z < reach + extra) {
         float z = vViewPosition.z;
         float t = z/reach;
         vec3 separation = vViewPosition + t*scoutSight;
         float r = length(separation.xy * vec2(1.,.69));
         float aperture = 1.-smoothstep(.52+.35*t,1.14+1.3*t,r);
         float nearCover = 1.-smoothstep(scoutClearance,scoutClearance+2.92,z);
         float cut = max(nearCover,aperture)*(1.-smoothstep(.95*reach+.6*extra,reach+extra,z));
         float pattern = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
         if (cut>pattern) discard;
       }`,
      );
  };
}
// Reuse the existing skin pass. A negative alpha in the floating-point
// scene buffer identifies only the visible, depth-tested target pixels.
// The direct renderer uses the same soft rim without writing that mask.
// Label bind-space vertices once. The normal skinning pass then moves the
// highlight with the fingers and knees without a duplicate character mesh.
export function bodyLabels(m) {
  const mesh = m.mesh,
    geo = mesh.geometry;
  if (geo.hasAttribute("scoutPart")) return;
  const labels = new Map([
    [m.bones.head, 5],
    [m.bones.neck, 0],
  ]);
  for (const s of m.sides) {
    labels.set(s.thigh, s.s > 0 ? 1 : 2);
    labels.set(s.arm, s.s > 0 ? 3 : 4);
  }
  const zones = mesh.skeleton.bones.map((b) => {
    for (let bone = b; bone; bone = bone.parent) if (labels.has(bone)) return labels.get(bone);
    return -1;
  });
  const { skinWeight, skinIndex } = geo.attributes;
  const parts = new Float32Array(skinIndex.count);
  for (let i = 0; i < parts.length; i++) {
    let index = i * 4;
    for (let j = i * 4 + 1; j < i * 4 + 4; j++) if (skinWeight.array[j] > skinWeight.array[index]) index = j;
    parts[i] = zones[skinIndex.array[index]];
  }
  geo.setAttribute("scoutPart", new T.BufferAttribute(parts, 1));
}

export function targetLight(material, sight, opening, veil, focus) {
  const paint = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const rim = { value: new T.Vector4(0, 0, 0, 0) };
  material.customProgramCacheKey = () => key + "-focus";
  material.onBeforeCompile = (shader, renderer) => {
    paint(shader, renderer);
    shader.uniforms.scoutRim = rim;
    shader.uniforms.scoutOpening = { value: opening };
    shader.uniforms.scoutVeil = veil;
    shader.uniforms.scoutSight = { value: sight };
    shader.uniforms.scoutFocus = focus;
    shader.vertexShader =
      "attribute float scoutPart; varying float onPart; uniform float scoutFocus;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nonPart = 1. - step(.25, abs(scoutPart - scoutFocus));",
      );
    // A fast orbit can put a head between the lens and the scout. Feather
    // only the obstructing foreground with stable screen-space stippling.
    // Clash, the gallery and every shadow pass keep the full silhouette.
    shader.fragmentShader =
      "varying float onPart; uniform vec4 scoutRim; uniform vec3 scoutSight; uniform vec3 scoutOpening; uniform float scoutVeil;\n" +
      shader.fragmentShader
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
       float scoutCover = 0.;
       float reach2 = dot(scoutSight,scoutSight);
       if (reach2 > .01) {
         float t = dot(-vViewPosition,scoutSight) / reach2;
         if (t < 1.) {
           float lateral = length((vViewPosition + t*scoutSight)*vec3(1.,.66,1.));
           // The surface directly under the harness receives the
           // stroke. Only fade foreground skin along the line of sight.
           float separation = (1.-t)*sqrt(reach2);
           float cone = 1.-smoothstep(.18+.12*t,.42+.17*t,lateral);
           scoutCover = cone * smoothstep(.13,.54,separation);
         }
         // Only a surface between the lens and harness can block the
         // scout. A distant lock must never cut through the next rank.
         float z = vViewPosition.z;
         if (scoutOpening.z < -.01 && scoutRim.r == 0. && z < -scoutSight.z) {
           vec2 a = z*scoutSight.xy/scoutSight.z;
           vec2 d = z*scoutOpening.xy/scoutOpening.z - a;
           float u = clamp(dot(vViewPosition.xy-a,d)/max(dot(d,d),.0001),0.,1.);
           float r = length((vViewPosition.xy-a-u*d)*vec2(1.,.76));
           // A crossing torso widens the clearance around the cable.
           // Keep the rest of that actor solid, including the far side.
           float width = (.18+.045*z)*(1.+.85*scoutVeil);
           float cable = 1.-smoothstep(width,2.4*width,r);
           float nearLens = 1.-smoothstep(.45,1.65,z);
           float gap = smoothstep(.13,.54,-scoutSight.z-z);
           scoutCover = max(scoutCover,max(cable,nearLens)*gap);
         }
         if(scoutCover > 0.) {
           float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
           if(scoutCover > grain) discard;
         }
       }`,
        )
        .replace(
          "#include <opaque_fragment>",
          `float glancing = 1. - clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
       outgoingLight += scoutRim.rgb * (.46 + .19 * normal.y) * pow(glancing, 3.25);
       outgoingLight += scoutRim.rgb * smoothstep(.05,.9,onPart) * (.105 + .63 * glancing * glancing);
       #include <opaque_fragment>
       // A binary stencil here drew a bright loop around the entire
       // feathered area even when the surface was almost opaque.
       if (scoutRim.a > .5) gl_FragColor.a = mix(-2.,1.,smoothstep(.02,.85,scoutCover));`,
        );
  };
  return rim.value;
}

// Lighting is integrated in linear space. The final pass handles contact shade,
// the soft shoulder of the highlights, depth haze and motion at the edge of view.
function canopyGaps() {
  // A periodic canopy mask in world space. No new images or full-size
  // render targets. Each texel represents about 20 cm at branch height.
  const n = 256,
    data = new Uint8Array(n * n);
  const { sin, cos } = Math;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i / n) * 6.2831853,
        z = (j / n) * 6.2831853;
      const a =
        sin(5 * x + cos(4 * z)) +
        sin(6 * z + sin(2 * x)) +
        0.63 * cos(11 * x - 9 * z + cos(z * 7)) +
        0.57 * sin(14 * z + cos(13 * x)) +
        0.31 * sin(27 * x + 23 * z);
      data[i + j * n] = 255 * clamp((a - 0.75) / 1.48, 0, 1);
    }
  const gaps = new T.DataTexture(data, n, n, T.RedFormat);
  gaps.magFilter = gaps.minFilter = T.LinearFilter;
  gaps.wrapS = gaps.wrapT = T.RepeatWrapping;
  gaps.needsUpdate = true;
  return gaps;
}
export function lens(renderer, world) {
  const supported = renderer.extensions.has("EXT_color_buffer_float");
  const depth = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const buffer = new T.WebGLRenderTarget(1, 1, {
    type: supported ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: depth,
    samples: supported ? 2 : 0,
  });
  const screen = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const uniforms = {
    frame: { value: buffer.texture },
    outline: { value: new T.Vector3() },
    sun: { value: new T.Vector3() },
    canopy: world.canopy,
    dusk: world.dusk,
    holes: { value: canopyGaps() },
    viewBasis: { value: new T.Matrix4() },
    spread: { value: new T.Vector2() },
    depths: { value: depth },
    texel: { value: new T.Vector2() },
    clip: { value: new T.Vector2() },
    speed: { value: 0 },
    glint: { value: 0 },
    concentration: { value: 0 },
    pain: { value: 0 },
    exposure: { value: 1 },
    time: { value: 0 },
  };
  uniforms.focusDistance = { value: 0 };
  const shader = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
 varying vec2 v;
 void main(){ v=uv;gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `
 varying vec2 v;
 uniform sampler2D frame;
 uniform sampler2D depths;
 uniform vec2 texel;
 uniform vec2 clip;
 uniform vec3 outline;
 uniform vec3 sun;
 uniform float canopy,dusk;
 uniform mat4 viewBasis;
 uniform vec2 spread;
 uniform sampler2D holes;
 uniform float speed,glint,concentration,pain,time,exposure,focusDistance;
 float eyeZ(vec2 p){
   float d=texture2D(depths,p).r;
   return clip.x*clip.y/(clip.y-d*(clip.y-clip.x));
 }
 float rand(vec2 st){return fract(52.982*fract(dot(st,vec2(.06711056,.00583715))));}
 void main(){
 vec2 dir=v-.5;
 float r2=dot(dir,dir);
 float noise=rand(gl_FragCoord.xy+floor(time*24.));
 float dist=eyeZ(v);
 vec4 sampleHere=texture2D(frame,v);
 vec3 col=sampleHere.rgb;
 if(focusDistance>0.&&dist>focusDistance*1.16){
  // Depth-aware sampling keeps the silhouette sharp against the distant ward.
  float circle=smoothstep(1.16,1.96,dist/focusDistance);
  vec2 radius=vec2(texel.x/texel.y,1.)*.013*circle;
  float samples=1.;
  for(int i=0;i<22;i++){
   float angle=2.39996323*float(i)+noise*.49;
   vec2 p=v+radius*sqrt((float(i)+.5)/22.)*vec2(sin(angle),cos(angle));
   float k=smoothstep(1.12,1.28,eyeZ(p)/focusDistance);
   col+=k*texture2D(frame,p).rgb;samples+=k;
  }
  col/=samples;
 }
 // Rotated paired depth samples favor creases over planar slopes.
 if(dist<165.&&(focusDistance==0.||dist<focusDistance*1.26)){
 float occ=0.;
 float radius=clamp(.142/dist,.001,.023);
 vec2 offset=vec2(radius*texel.x/texel.y,radius);
 float limit=clamp(.068*dist,.16,1.4);
 float a=noise*3.14;
 vec2 n=vec2(cos(a),sin(a));
 for(int i=0;i<6;i++){
   vec2 dv=offset*n*(.19+.19*float(i));
   float dp=dist-eyeZ(v+dv);
   float dm=dist-eyeZ(v-dv);
   float more=max(dp,dm);
   float crease=smoothstep(.008,.17,(dp+dm)/limit);
   occ+=crease*smoothstep(.015,.13,more/limit)*(1.-smoothstep(.41,1.8,more/limit));
   n=mat2(.423,.906,-.906,.423)*n;
 }
 col*=1.-.085*occ;
 }
 vec3 sheen=vec3(0.);
 for(int i=0;i<8;i++){
 float a=.7854*float(i);
 vec3 tap=texture2D(frame,v+texel*vec2(cos(a),sin(a))*(i%2==0?3.:7.)).rgb;
 sheen+=max(tap-.88,vec3(0.));
 }
 col+=min(sheen*.035,vec3(.85));
 // The cloud break casts shafts only through visible sky. The reconstruction
 // uses scene depth, so a passing head, roofline or spire also cuts the beam.
 if(canopy>.5 && dist>1.){
   // Integrate scattered light only up to the nearest surface. Trunks
   // and the flying scout occlude the lit haze as the camera banks.
   vec3 axis=(viewBasis*vec4(dir*spread,-1.,0.)).xyz;
   vec3 origin=viewBasis[3].xyz;
   vec3 towards=normalize(vec3(-.38,1.,-1.27));
   vec2 base=origin.xz-origin.y*towards.xz/towards.y;
   vec2 increment=axis.xz-axis.y*towards.xz/towards.y;
   float span=min(63.,dist);
   float jitter=rand(gl_FragCoord.xy);
   float veil=0.;
   for(int i=0;i<15;i++){
     float stepZ=span*(float(i)+jitter)/15.;
     float l=texture2D(holes,(base+increment*stepZ)*.019).r;
     veil+=l*(1.-stepZ*.014);
   }
   float direct=pow(max(0.,dot(normalize(axis),towards)),4.);
   float scatter=(.31+1.14*direct)*veil*span/945.;
   col+=scatter*mix(vec3(.85,.606,.283),vec3(.069,.17,.25),dusk);
 } else if(sun.z>0. && dist<340.){
   vec2 ray=sun.xy-v;
   vec2 offset=ray*vec2(texel.y/texel.x,1.);
   float fog=sun.z*exp(-4.67*dot(offset,offset))*smoothstep(1.6,17.,dist);
   if(fog>.008) {
     float light=0.;
     for(int i=0;i<9;i++){
       float t=(float(i)+noise)/9.;
       light+=smoothstep(235.,398.,eyeZ(v+ray*(.04+.76*t)));
     }
     col+=vec3(.096,.064,.034)*fog*(light/9.);
   }
 }
 if(speed>.07){
 vec3 smear=vec3(0.);
 for(int i=1;i<=6;i++)smear+=texture2D(frame,v-dir*(float(i)+noise)*speed*r2*.044).rgb;
 col=mix(col,smear/6.,smoothstep(.025,.38,r2)*min(1.,speed*1.35));
 }
 if(outline.y>0. && sampleHere.a < .98) {
   // Draw just inside the silhouette so a scout, chimney or second Titan
   // passing in front never inherits the selected actor's outline.
   float mask=clamp((1.-sampleHere.a)/3.,0.,1.);
   vec2 d=texel*clamp(.00172/texel.y,1.15,2.9);
   float edge=0.;
   for(int i=0;i<4;i++){
     vec2 n=vec2(cos(1.5707963*float(i)),sin(1.5707963*float(i)));
     float a=texture2D(frame,v+n*d).a;
     float o=texture2D(frame,v+n*d*2.45).a;
     edge=max(edge,clamp((a-sampleHere.a)/3.,0.,1.)+.19*clamp((o-sampleHere.a)/3.,0.,1.));
   }
   col+=outline*edge*mask;
 }
 float vig=smoothstep(.05,.5,r2);
 col*=exposure*(1.-vig*.38);
 float luma=dot(col,vec3(.2126,.7152,.0722));
 col=mix(vec3(luma),col,1.04);
 col=mix(col,col*vec3(.835,.963,1.13)+vec3(.003,.007,.014),1.-smoothstep(.04,.54,luma));
 // Cool the periphery when the strike opens. The centre and HUD
 // keep their contrast so the player can still pick a moving limb.
 col=mix(col,vec3(.59,.84,1.16)*luma,concentration*(.25+.41*vig));
 col+=glint*vec3(.66,.49,.34)*(1.-vig)*(.39+1.58*smoothstep(.06,.71,luma));
 col=mix(col,vec3(.78,.022,.009),pain*vig);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb+=.014*(noise-.5);
 }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
  screen.add(quad);
  let on = true;
  return {
    resize(high) {
      on = high && supported;
      const size = renderer.getDrawingBufferSize(new T.Vector2());
      buffer.setSize(on ? size.x : 1, on ? size.y : 1);
      uniforms.texel.value.set(1 / size.x, 1 / size.y);
    },
    get outline() {
      return on;
    },
    // Lighting and output encoding are part of the program key. Use
    // the same target that the city will be drawn into, with no draw.
    prepare(group, scene, camera) {
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(on ? buffer : null);
        renderer.compile(group, camera, scene);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    draw(scene, camera, time, velocity = 0, flash = 0, hurt = 0, focus = 0, rim = null, concentration = 0) {
      if (!on) {
        renderer.render(scene, camera);
        return;
      }
      uniforms.clip.value.set(camera.near, camera.far);
      uniforms.viewBasis.value.copy(camera.matrixWorld);
      uniforms.spread.value.set(
        2 / camera.projectionMatrix.elements[0],
        2 / camera.projectionMatrix.elements[5],
      );
      const sun = uniforms.sun.value;
      sun.copy(world.key).transformDirection(camera.matrixWorldInverse);
      if (sun.z < -0.28 && !world.dusk.value && !focus) {
        sun.applyMatrix4(camera.projectionMatrix);
        const edge = Math.max(Math.abs(sun.x), Math.abs(sun.y));
        sun.set(0.5 * sun.x + 0.5, 0.5 * sun.y + 0.5, clamp((1.09 - edge) / 0.31, 0, 1));
      } else sun.setScalar(0);
      if (rim) uniforms.outline.value.copy(rim);
      else uniforms.outline.value.setScalar(0);
      uniforms.focusDistance.value = focus;
      uniforms.speed.value = clamp((velocity - 18) / 39, 0, 1);
      uniforms.glint.value = flash;
      uniforms.concentration.value = concentration;
      uniforms.pain.value = hurt;
      uniforms.time.value = time;
      renderer.setRenderTarget(buffer);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(screen, ortho);
    },
  };
}

// Shape the existing scene light in view space. Keep the GLB's painted
// occlusion and strand colours, including under the fringe and at the jaw.
const scoutFinishes = {
  Complexion: `
    float wrap = smoothstep(-.58, .96, facing);
    vec3 bounce = mix(vec3(.65,.65,.69), vec3(1.32,1.23,1.15), wrap);
    vec3 skin = outgoingLight + totalDiffuse * (bounce - 1.);
    skin += reflectedLight.indirectDiffuse * vec3(.31,.17,.08) * (1.-wrap);
    skin += skyLight * vec3(.021,.015,.012) * pow(max(0.,dot(normal,halfKey)), 24.);
    outgoingLight = mix(outgoingLight,skin,nearby);`,
  Iris: `
    // Let light through the lower iris without washing out the pupil.
    float lower = 1.-smoothstep(-.34,.18,normal.y);
    float pigment = 1. - smoothstep(.14,.53,diffuseColor.r);
    vec3 iris = outgoingLight * (1. + pigment * (vec3(.18,.32,.43) + .32*lower));
    iris += skyLight * vec3(.16,.21,.24) * pow(max(0.,dot(normal,halfKey)), 184.);
    outgoingLight = mix(outgoingLight,iris,nearby);`,
  Hair: `
    #if defined(USE_NORMALMAP_TANGENTSPACE) && defined(USE_MAP)
      // The U gradient runs across the locks. Its perpendicular follows
      // the fibres as they bend, even after skinning and normal mapping.
      vec3 fibre = cross(nonPerturbedNormal,tbn[0]);
      float f2 = dot(fibre,fibre);
      float along = dot(fibre,halfKey);
      float sheen = exp2(-21. * along * along / max(f2,1e-5)) * smoothstep(0.,.001,f2);
      vec3 grain = skyLight * sampledDiffuseColor.r;
      float height = dot(nonPerturbedNormal-halfKey,normalize(scoutUp));
      float shine = exp2(-48. * height * height) * (.78+.22*sheen);
      float gold = smoothstep(.019,.21,diffuseColor.r);
      vec3 glint = mix(vec3(.063,.067,.072),vec3(.42,.23,.072),gold);
      float sky = grazing * grazing * smoothstep(-.86,.48,normal.y);
      vec3 hair = outgoingLight * mix(.62,1.02,smoothstep(-.55,.94,facing));
      float ribbon = shine * smoothstep(-.02,.78,facing);
      hair += grain * glint * (ribbon + .76 * sky);
      hair += grain * vec3(.021,.021,.023) * (1.-gold) * (.30+.58*facing*facing);
      float rim = pow(grazing,3.5) * smoothstep(-.7,.8,normal.y-normal.x);
      hair += grain * vec3(.36,.27,.17) * rim;
      outgoingLight = mix(outgoingLight,hair,nearby);
    #endif`,
  Mantle: `
    // The broad cape faces the sky in flight. Keep its grazing light
    // diffuse so the entire embroidered panel doesn't flash white.
    outgoingLight += .22 * reflectedLight.indirectDiffuse - .7 * totalSpecular;
    edgeGain = .09;`,
  Hide: `
    float polish = pow(max(0.,dot(normal,halfKey)),16.);
    vec3 leather = outgoingLight * mix(.76,1.21,smoothstep(-.43,.9,facing));
    leather += skyLight * vec3(.17,.105,.063) * polish * (1.-roughnessFactor);
    outgoingLight = mix(outgoingLight,leather,nearby);`,
};

// A grazing key across the jacket and boots separates the fighter from
// the shaded side of a Titan without a HUD outline or another draw pass.
export function scoutLight(material, strength = { value: 0 }) {
  const original = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const finish = Object.hasOwn(scoutFinishes, material.name) ? material.name : "";
  material.customProgramCacheKey = () => key + "-scout-edge-" + finish;
  const surface = finish
    ? `float nearby = 1.-smoothstep(2.,8.,length(vViewPosition));
       // Reuse the diffuse irradiance of the sky and the ground so the
       // highlights follow changes of scene, including night and forest.
       vec3 skyLight = min(irradiance * 1.38, vec3(1.12));
       vec3 softKey = normalize(vec3(-.96,.72,.55));
       vec3 halfKey = normalize(softKey + scoutView);
       float facing = dot(normal,softKey);
       // Retain the chase silhouette without bleaching the new highlights.
       baseFill *= 1.-.75*nearby;
       ${scoutFinishes[finish]}`
    : "";
  material.onBeforeCompile = (shader, renderer) => {
    original(shader, renderer);
    if (finish === "Hair") {
      // A shared, skinned crown axis keeps the reflection continuous
      // across separate locks when the head turns or the Scout flips.
      const axis = "varying vec3 scoutUp;\n";
      shader.vertexShader =
        axis +
        shader.vertexShader.replace(
          "#include <skinnormal_vertex>",
          `#include <skinnormal_vertex>
         #ifdef USE_SKINNING
           scoutUp = normalize(normalMatrix * skinMatrix[1].xyz);
         #else
           scoutUp = normalize(normalMatrix[1]);
         #endif`,
        );
      shader.fragmentShader = axis + shader.fragmentShader;
    }
    shader.uniforms.scoutEdge = strength;
    shader.fragmentShader =
      "uniform float scoutEdge;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float baseFill = .045, edgeGain = 1.;
       vec3 scoutView = normalize(vViewPosition);
       float grazing=1.-clamp(abs(dot(normal,scoutView)),0.,1.);
       ${surface}
       float keyFacing=clamp(.56+.34*normal.y-.21*normal.x,.15,1.);
       vec3 thread=mix(vec3(.28,.51,.74),vec3(1.,.77,.49),keyFacing);
       // Keep the dark fibres and face shading intact when inspecting
       // a joint at portrait distance. Retain the key in the chase view.
       float fill=.08+.92*smoothstep(.94,2.41,length(vViewPosition));
       outgoingLight+=scoutEdge*fill*edgeGain*(thread*(baseFill+.88*grazing*grazing)*keyFacing);
       #include <opaque_fragment>`,
      );
  };
  return strength;
}
