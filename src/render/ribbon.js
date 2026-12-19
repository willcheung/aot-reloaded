import * as T from "three";

export function ribbon(scene, count, color, fade, add = true, edge = false) {
  const geo = new T.BufferGeometry();
  const pts = new T.BufferAttribute(new Float32Array(count * 6), 3);
  let uv = [],
    indices = [];
  for (let i = 0; i < count; i++) {
    uv.push(i / (count - 1), -1, i / (count - 1), 1);
    let s = 2 * i;
    if (i) indices.push(s - 2, s - 1, s, s - 1, s, s + 1);
  }
  geo.setIndex(indices);
  geo.setAttribute("position", pts);
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const uniforms = { rgb: { value: new T.Color(color) }, power: { value: 1 }, trailing: { value: fade } };
  let mat = new T.ShaderMaterial({
    transparent: true,
    // A solid cable occludes the sky even though its rim feathers to
    // a sub-pixel edge. Otherwise the depth-of-field pass smears the
    // entire hook line into the distant buildings.
    depthWrite: !add,
    polygonOffset: !add,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    side: T.DoubleSide,
    blending: add ? T.AdditiveBlending : T.NormalBlending,
    uniforms,
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    defines: edge ? { BLADE_TRAIL: 1 } : add ? {} : { SOLID_STRAND: 1 },
    fragmentShader: `varying vec2 v;uniform vec3 rgb;uniform float power,trailing;
 void main(){
  #ifdef BLADE_TRAIL
  float rim=1.-smoothstep(.02,.17,abs(v.y-.51));
  float k=.67*rim+.45*(1.-smoothstep(.05,1.,abs(v.y)));
  #else
  float k=1.-smoothstep(.28,1.,abs(v.y));
  #endif
  float a=k*power*mix(1.,pow(max(0.,1.-v.x),1.65),trailing);
  #ifdef SOLID_STRAND
  if(a < .095) discard;
  #endif
  gl_FragColor=vec4(rgb,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    mesh,
    pts,
    draw(a) {
      uniforms.power.value = a;
      mesh.visible = a > 0.002;
      pts.needsUpdate = true;
    },
  };
}
