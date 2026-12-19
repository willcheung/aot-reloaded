// Socket landmarks in the 418 px head tiles. Each opening has its own
// angle and lid height, but the two irises share a single gaze vector.
// x, y, half width, rise to outer screen right, upper/lower lid distances.
const pairs = {
  0: {
    left: [146, 165, 39, -6, 37, 7],
    right: [296, 154, 41, 4, 47, 5],
    gaze: [0, 0, 11.4],
  },
  1: {
    left: [141, 132, 41, -12, 16, 4],
    right: [288, 106, 41, -4, 12, 3],
    gaze: [2, 0.7, 11.2],
    // Compensate for the extra vertical space given to Sway’s narrow eye sockets.
    aspect: 1.31,
  },
  2: {
    left: [144, 94, 31, -8.5, 24, 3],
    right: [274, 86, 31, 7, 26, 2],
    gaze: [1, -3, 9.8],
  },
  // Prance's lids are both closed. Keep the laugh intact.
  4: {
    left: [139, 127, 35, -4.5, 22, 5],
    right: [279, 127, 37, 5.5, 31, 6],
    gaze: [-2.5, -1, 8.9],
  },
  5: {
    left: [135, 140, 45, -7, 10.5, 10.6],
    right: [289, 139, 44, 6, 11.6, 10.5],
    gaze: [-2, -2.6, 11.8],
  },
  6: {
    left: [138, 133, 39, -8, 38, 1],
    right: [295, 132, 39, 8, 43, 1],
    gaze: [-1.5, -7.5, 11],
  },
  7: {
    left: [141, 131, 38, -11, 16, 1],
    right: [278, 119, 36, 6, 37, 1],
    gaze: [0, -1.6, 9.2],
  },
  8: {
    left: [151, 134, 39, -10.5, 13, 11.5],
    right: [304, 130, 39, 6, 9, 6.5],
    gaze: [4, -1.7, 10.2],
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
    aspect: pair.aspect ?? 1,
  };
}

// A tilted portrait can put one pupil above the ridge of the brow
// when it wraps over the animated skull. Fit the centre of each painted
// opening to the same orbital line, retaining the asymmetric eyelids.
export function eyeLine(face, row) {
  const pair = pairs[face];
  if (!pair) return null;
  const centre = ([, y, , , top, bottom]) => y + 0.5 * (bottom - top);
  return [centre(pair.left) - row, centre(pair.right) - row];
}

// Stay in portrait space so the eyes turn with the skull, even in a fall.
// The lower eyelid is flatter than the upper one. Leave the ink and the
// asymmetric brow outside the opening intact.
export const eyeShader = `
  uniform vec4 swLeft,swRight,swLids;
  uniform vec4 swGaze;
  uniform vec2 swBlink;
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
    d.y*=swGaze.w;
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
    // Close the two lids over the same forward gaze. Most travel is
    // in the upper lid. Keep a narrow ink crease at their meeting.
    float close=left?swBlink.x:swBlink.y;
    if(close>0.) {
      float crease=top-.74*(top+lower);
      float shut=min(top-.74*(top+lower)*close,lower-.26*(top+lower)*close);
      float fold=1.-smoothstep(1.-aa,2.85+aa,abs(crease));
      vec3 lid=mix(vec3(.39,.151,.075),vec3(.077,.029,.018),fold)*shade;
      eyeColor=mix(eyeColor,lid,(1.-smoothstep(-aa,aa,shut)*(1.-smoothstep(.86,1.,close)))*smoothstep(0.,.22,close));
    }
    return mix(paint,eyeColor,smoothstep(-aa-.55,aa-.55,edge));
  }
`;
