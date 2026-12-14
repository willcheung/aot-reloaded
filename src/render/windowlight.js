// Window centres and pane extents in each of the four façade paintings,
// normalised to a 390-unit tile. Ground-level entrances stay dark.
const houses = [
  [
    [91, 206, 321, 41, 19, 18],
    [90, 205, 320, 165, 18, 21],
    [70, 0, 322, 300, 18, 22],
  ],
  [
    [81, 202, 323, 52, 19, 24],
    [81, 203, 324, 162, 19, 24],
    [80, 0, 321, 309, 32, 35],
  ],
  [
    [76, 201, 321, 50, 20, 22],
    [78, 199, 322, 170, 20, 25],
    [72, 0, 326, 307, 17, 20],
  ],
  [
    [80, 201, 321, 52, 20, 23],
    [79, 202, 320, 171, 19, 24],
    [68, 0, 325, 304, 18, 22],
  ],
];

// All rooms share their existing mesh and depth test. An address comes
// from the building transform, side, floor and column, so a room keeps
// the same light even after falling masonry changes the instance order.
export function windowlight(material, type, dusk) {
  const walls = houses[type];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.dusk = dusk;
    shader.uniforms.frames = { value: walls.flatMap((row) => row.slice(0, 4)) };
    shader.uniforms.panes = { value: walls.flatMap((row) => row.slice(4)) };
    shader.vertexShader =
      "attribute float elevation; varying float vDoor;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
       vec2 site=vec2(0.);
       #ifdef USE_INSTANCING
         site=instanceMatrix[3].xz;
       #endif
       vDoor = floor(dot(site,vec2(.7361,1.3492))*16.)+elevation*261.;`,
      );
    shader.fragmentShader =
      `
      varying float vDoor;
      uniform float dusk;
      uniform vec4 frames[3];
      uniform vec2 panes[3];
    ` +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
      vec2 blockUV = fract(vMapUv * 2.);
      vec2 px=vec2(blockUV.x,1.-blockUV.y)*390.;
      int row = px.y<108.?0:(px.y<240.?1:2);
      int col = px.x<135.?0:(px.x<260.?1:2);
      vec4 grid=frames[row];
      vec2 local=px-vec2(grid[col],grid.w);
      vec2 cell=local/panes[row];
      vec2 d=abs(cell);
      vec2 aa=min(vec2(1.2),fwidth(cell));
      float w=max(d.x,d.y);
      float area=max(aa.x,aa.y);
      if(w<2.2 && (row!=2||col!=1)){
        // Penumbra reaches the stone reveal, while each mullion and the
        // flower boxes in the source painting retain their own albedo.
        float shade=fract(sin(floor(vDoor+.5)+float(row*3+col)*39.83)*431.351);
        float lit=smoothstep(.59,.65,shade);
        float glass=1.-smoothstep(.96-area*.5,1.02+area*.5,w);
        float luma=dot(diffuseColor.rgb,vec3(.24,.65,.11));
        float trim=1.-smoothstep(.028,.145,luma);
        vec2 bars=abs(fract(cell*vec2(2.,2.))-.5);
        float pane=1.-smoothstep(.38,.48,max(bars.x,bars.y));
        pane=mix(pane,.68,smoothstep(.1,.48,area));
        float candle=(.76+.24*shade)*(.81+.19*cell.y)*lit;
        vec3 flame=mix(vec3(3.69,1.24,.23),vec3(3.36,1.79,.64),fract(shade*7.81));
        float spill=1.-smoothstep(.79,2.21,w);
        vec3 light=flame*candle*(glass*trim*pane+ .071*spill*spill);
        vec3 reflected=vec3(.079,.113,.142)*glass*trim*pane*max(0.,.75-.51*cell.y);
        totalEmissiveRadiance+=mix(reflected,light,dusk);
      }`,
      );
  };
}
