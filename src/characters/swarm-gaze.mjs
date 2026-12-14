// Socket landmarks in the 418 px head tiles. Each opening has its own
// angle and lid height, but the two irises share a single gaze vector.
// x, y, half width, rise to outer screen right, upper/lower lid distances.
const pairs = {
  0: {
    left: [146, 165, 39, -6, 37, 7],
    right: [296, 154, 41, 4, 47, 5],
    gaze: [0, 0, 11.4],
  },
  5: {
    left: [135, 140, 45, -7, 10.5, 10.6],
    right: [289, 139, 44, 6, 11.6, 10.5],
    gaze: [-2, -5, 11.8],
  },
  8: {
    left: [151, 134, 39, -10.5, 13, 11.5],
    right: [304, 130, 39, 6, 9, 6.5],
    gaze: [8, -4, 10.2],
  },
};

export function sockets(face) {
  const pair = pairs[face];
  if (!pair) return null;
  const originX = (face % 3) * 418;
  const originY = Math.floor(face / 3) * 418;
  const atlas = ([x, y, width, slope]) => [originX + x, originY + y, width, slope];
  return {
    left: atlas(pair.left),
    right: atlas(pair.right),
    lids: [...pair.left.slice(4), ...pair.right.slice(4)],
    gaze: pair.gaze,
  };
}

// Stay in portrait space so the eyes turn with the skull, even in a fall.
// The lower eyelid is flatter than the upper one. Leave the ink and the
// asymmetric brow outside the opening intact.
export const eyeShader = `
  uniform vec4 swLeft,swRight,swLids;
  uniform vec3 swGaze;
  vec3 streetEyes(vec3 paint, vec2 uv) {
    vec2 pixel=vec2(uv.x,1.-uv.y)*1254.;
    bool left=pixel.x < .5*(swLeft.x+swRight.x);
    vec4 eye=left?swLeft:swRight;
    vec2 lids=left?swLids.xy:swLids.zw;
    vec2 local=pixel-eye.xy;
    float x=local.x/eye.z;
    float y=local.y-x*eye.w;
    float arc=max(0.,1.-x*x);
    float top=y+lids.x*pow(arc,.64);
    float lower=lids.y*sqrt(arc)-y;
    float edge=min(min(top,lower),eye.z-abs(local.x));
    float aa=clamp(.55*fwidth(pixel.x)+.38*fwidth(pixel.y),.85,5.);
    vec2 d=local-vec2(swGaze.x,swGaze.y+.5*(lids.y-lids.x));
    float iris=length(d);
    float shade=1.-.38*pow(abs(clamp(x,-1.,1.)),1.8);
    shade*=.51+.49*smoothstep(-1.,lids.x*.63,top);
    vec3 white=vec3(.552,.389,.284)*shade;
    vec3 ring=mix(vec3(.041,.021,.013),vec3(.174,.085,.037),smoothstep(-8.,8.,d.y));
    ring*=.47+.53*smoothstep(0.,3.,swGaze.z-iris);
    ring=mix(vec3(.016,.009,.008),ring,smoothstep(5.6-aa,5.6+aa,iris));
    vec3 eyeColor=mix(ring,white,smoothstep(swGaze.z-aa,swGaze.z+aa,iris));
    vec2 glint=d+vec2(4.,4.);
    eyeColor+=vec3(.57,.474,.386)*exp(-dot(glint,glint)/3.);
    eyeColor*=.61+.39*smoothstep(0.,3.1,edge);
    return mix(paint,eyeColor,smoothstep(-aa-.55,aa-.55,edge));
  }
`;
