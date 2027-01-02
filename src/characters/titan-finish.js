// Five profiles share one shader variant. Use the same diffuse pass for
// the gallery, the Arena and the game. Later hooks add wounds and lock-on.
const type = { attack: 1, female: 2, armored: 3, beast: 4, colossal: 5 };

// Give the shared Three.js program cache a distinct hook for these
// materials. Each actor supplies a separate live effort vector.
export function titanPainter(paint, id, effort) {
  return (shader) => {
    shader.uniforms.titanType = { value: type[id] };
    shader.uniforms.titanLoad = effort;
    paint(shader);
  };
}

// Differentiate bone, tensile fibres and coat by the pigments in each
// original sheet. All fine patterns live on the unposed body so that a
// rotating limb cannot swim through a screen-space texture.
export const surface = `
 vec3 rest=vRest;
 float backFace=1.-smoothstep(-.36,.36,vB.z);
 float red=1.-smoothstep(.19,.484,surface.g/max(surface.r,.004));
 float flesh=1.-smoothstep(.0,.42,vFace.z);
 float pigment=smoothstep(.025,.17,surface.r);
 float muscle=(titanType==2.||titanType==3.||titanType==5.)?red*pigment:0.;
 float plate=titanType==3.?(1.-red)*pigment:0.;
 float coat=titanType==4.?(1.-smoothstep(.041,.18,surface.r))*flesh:0.;
 float hair=max(coat,smoothstep(1.5,2.,vFace.z));
 float handSide=step(0.,rest.x);
 float tension=titanLoad.w;
 float power=titanLoad.z;
 float chestBand=smoothstep(.89,1.28,rest.y)*(1.-smoothstep(1.43,1.58,rest.y));
 float limbBand=smoothstep(.155,.263,abs(rest.x));
 float slope=mix(-.24,.65,backFace);
 float sweep=rest.y+slope*abs(rest.x)+.062*cos(14.*rest.y+4.4*abs(rest.x));
 float axis=mix(abs(rest.x)+.17*rest.z+.019*sin(13.*rest.y),sweep,chestBand*(1.-limbBand));
 float cord=axis*432.+sin(axis*61.+rest.z*21.)*1.82;
 float contrast=1.-smoothstep(.62,3.12,fwidth(cord));
 float thread=contrast*(.62*sin(cord)+.38*sin(1.92*cord+1.84*weave.r));
 float strandMask=flesh*(.43+.92*muscle+.42*coat)*(1.-plate*.92);
 // Pores stay subtle on skin. Break up the dry bone with chalky
 // inclusions and carry longer grain along muscle and guard hairs.
 float salt=smoothstep(.27,.446,weave.r+.41*weave.g);
 float chalk=plate*(salt*.208-.028+.075*weave.b);
 grit=grit*(.47+.38*plate+.31*coat)+strandMask*thread*(.081+.017*tension)+chalk;
 surface*=max(.42,1.+grit);
 float lum=dot(surface,vec3(.3,.59,.11));
 vec3 graded=mix(vec3(lum),surface,1.06+.052*muscle);
 surface=max(vec3(0.),graded);
 if(titanType==1.){
   surface*=mix(vec3(1.),vec3(1.096,1.008,.937),flesh);
 }else if(titanType==2.){
   surface*=mix(vec3(1.073,1.066,1.051),vec3(1.12,.89,.94),muscle);
 }else if(titanType==3.){
   surface*=mix(vec3(1.09,.83,.85),vec3(1.147,1.134,1.102),plate);
 }else if(titanType==4.){
   surface*=mix(vec3(1.),vec3(1.27,1.18,1.14),coat);
 }else if(titanType==5.){
   surface*=mix(vec3(1.05,1.061,1.066),vec3(1.045,.81,.92),muscle);
   // Heat builds along the fibres and under the ribs first. Keep
   // occluded tissue dark during release so the relief remains visible.
   float vent=chestBand*smoothstep(.083,.21,abs(rest.x))*(1.-smoothstep(.268,.427,abs(rest.x)));
   float heat=power*muscle*(.18+.19*chestBand+.77*vent);
   float flow=clamp(.49+.37*thread+.29*weave.g+.33*backFace,.12,1.);
   totalEmissiveRadiance+=vec3(.39,.092,.031)*heat*flow*smoothstep(.044,.41,surface.r);
 }
`;

// The front advances from the knuckles towards the elbow. On a kick the
// same channel feeds the leading shin. At rest the skin is fully exposed.
export const hardening = `
 float shin=1.-step(.81,rest.y);
 float strength=mix(mix(titanLoad.x,titanLoad.y,handSide),power,shin);
 float ring=mix(clamp((rest.y-.89)*2.85,0.,1.),clamp((rest.y-.19)*1.89,0.,1.),shin);
 float boundary=strength*1.3-.12-ring+.078*cos(83.*rest.x+59.*rest.z)+.079*weave.g;
 hardened=clamp(-vFace.z,0.,1.)*smoothstep(-.08,.09,boundary)*smoothstep(.0,.24,strength);
`;

export const crystal = `
 float facet=abs(fract(dot(rest,vec3(19.,7.,11.))+.12*sin(rest.x*23.))-.5);
 float split=1.-smoothstep(0.,.044+fwidth(facet),facet);
 crystal*=vec3(.59,.92,1.11)*(.83+.39*facet)+vec3(.19)*split;
 surface=mix(surface,crystal,hardened);
 totalEmissiveRadiance+=vec3(.13,.47,.66)*hardened*(.13+.26*split+.61*(1.-smoothstep(0.,.14,abs(boundary))));
`;
export const roughness = `
 roughnessFactor=mix(.85,.715,muscle)-.028*tension+.041*weave.r;
 roughnessFactor=mix(roughnessFactor,.784+.11*weave.b+.057*salt,plate);
 roughnessFactor=mix(roughnessFactor,.942,hair);
`;

// Shape reflected diffuse light, leaving the eye, crystal and damage
// emissions intact. The cast shadows and sky colour come from the stage.
export const lighting = `
 vec3 diffuse=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
 vec3 specular=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
 vec3 lumaWeights=vec3(.3,.59,.11);
 float direct=dot(reflectedLight.directDiffuse,lumaWeights);
 float keyEnergy=direct/max(.018,dot(diffuseColor.rgb,lumaWeights));
 float lightBand=smoothstep(.078,.54,keyEnergy);
 float wrap=smoothstep(.0,.31,keyEnergy)*(1.-smoothstep(.31,.91,keyEnergy));
 vec3 edgeTint=mix(vec3(.99,.505,.319),vec3(.59,.67,.83),plate);
 vec3 tone=mix(vec3(.621,.67,.79),vec3(1.126,1.05,.982),lightBand);
 tone+=.104*wrap*edgeTint*(1.-hair);
 float matte=1.-hardened;
 outgoingLight+=matte*(diffuse*(tone-1.)-specular*(.646+.219*hair-.077*plate));
 // A low, broad cool rim faces the sky. Its strength follows ambient light.
 vec3 eyeRay=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition);
 float edge=1.-clamp(dot(normal,eyeRay),0.,1.);
 float sky=smoothstep(-.23,.83,dot(normal,mat3(viewMatrix)*vec3(.59,.72,-.365)));
 float sheen=edge*edge*sky*(.037+.043*plate+.035*hair+.039*power);
 float exposure=clamp(dot(irradiance,vec3(.16,.27,.07)),.12,1.12);
 outgoingLight+=exposure*vShade*(vec3(.56,.73,1.)*sheen+vec3(.064,.021,.012)*muscle*edge*edge);
`;

export const reliefNormal = `
 // Micro relief from the colour's local rate of change, in surface space.
 float ridge=dot(surface,vec3(.4,.45,.15))+grit*.48;
 vec3 kx=dFdx(-vViewPosition);
 vec3 ky=dFdy(-vViewPosition);
 vec3 sx=cross(ky,normal);
 vec3 sy=cross(normal,kx);
 vec3 grad=dFdx(ridge)*sx+dFdy(ridge)*sy;
 normal=normalize(normal-sign(dot(kx,sx))*clamp(grad/(max(length(sx),length(sy))+.000001),vec3(-.3),vec3(.3))*.78);
 if(hardened>0.){
   // A cool sky and a fine sun stripe reflected across each knuckle.
   vec3 reflected=reflect(-normalize(vViewPosition),normal);
   float sky=smoothstep(.04,.38,reflected.y);
   float key=pow(max(0.,dot(reflected,normalize(vec3(-.43,.77,.48)))),18.);
   totalEmissiveRadiance+=vec3(.76,.87,1.)*vShade*hardened*(.15*sky+.57*key);
 }
`;
