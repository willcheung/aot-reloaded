import * as T from "three";
import { gates, featherRadius } from "../world/woodland.mjs";
import { smooth, tau, random } from "../shared.mjs";

// Twin ferrules are real tether points on the luminous ring. The outer
// filaments breathe with the timing window. Only the next gate accepts a pass.
function hoop(root) {
  const group = new T.Group();
  root.add(group);
  const ink = { value: new T.Color() },
    t = { value: 0 },
    opacity = { value: 1 },
    front = { value: 0 };
  const halo = new T.ShaderMaterial({
    uniforms: { ink, t, opacity, front },
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      varying vec2 p;
      void main(){
        p=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform vec3 ink;
      uniform float t,opacity,front; varying vec2 p;
      void main(){
        float d=length(p)-1.;
        if(abs(d)>.246) discard;
        float a=atan(p.y,p.x);
        float aa=clamp(fwidth(d),.002,.073);
        float pulse=sin(6.*a-4.*t);
        float body=1.-smoothstep(.008,.014+aa,abs(d));
        float gold=exp(-abs(d)*24.);
        float ring=1.-smoothstep(.001,.004+aa,abs(d-.065));
        float bars=step(.83,cos(32.*a-t*1.23))*smoothstep(.031,.046,d)*(1.-smoothstep(.079,.094,d));
        float trace=ring*smoothstep(-.8,.1,sin(a*4.+t*.71))+.39*bars;
        float line=1.-smoothstep(.001,.004+aa,abs(d+.037+sin(a*9.+t*6.)*.007));
        float flare=gold*(.61+.14*pulse)+.099*exp(-abs(d)*9.);
        vec3 col=ink*(.92*body+flare+front*(trace+.59*line)) + vec3(.72*body);
        gl_FragColor=vec4(col,opacity*(1.-smoothstep(.121,.242,abs(d))));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const ring = new T.Mesh(new T.PlaneGeometry(2.52, 2.52), halo);
  ring.renderOrder = 3;
  group.add(ring);
  const metal = new T.MeshStandardMaterial({ color: 0xd2a253, metalness: 0.42, roughness: 0.4 });
  const bright = new T.MeshBasicMaterial({ color: 0xffde7f });
  const latch = new T.OctahedronGeometry(1);
  const small = new T.OctahedronGeometry(0.64);
  const sockets = new T.Group();
  for (let i = 0; i < 4; i++) {
    const mount = new T.Group();
    mount.rotation.z = (i * tau) / 4;
    const dark = new T.Mesh(latch, metal);
    dark.position.x = 1;
    dark.scale.set(0.134, 0.061, 0.055);
    const gem = new T.Mesh(small, bright);
    gem.position.x = 1;
    gem.scale.set(0.096, 0.038, 0.132);
    mount.add(dark, gem);
    sockets.add(mount);
  }
  group.add(sockets);
  const matrix = new T.Matrix4();
  return function draw(gate, rad, time, role, alpha, gold, distress) {
    group.visible = !!gate && alpha > 0.001;
    if (!group.visible) return;
    group.position.copy(gate.center);
    group.scale.setScalar(rad);
    matrix.makeBasis(gate.right, gate.up, gate.dir.clone().negate());
    group.quaternion.setFromRotationMatrix(matrix);
    const active = role === 0;
    front.value = +active;
    t.value = time;
    sockets.visible = active;
    bright.color.setHex(gold ? 0xffff96 : 0x97fff9);
    ink.value.setRGB(
      ...(gold
        ? [3.75, 1.42, 0.089]
        : distress
          ? [3.1, 0.19, 0.075]
          : active
            ? [0.11, 2.32, 2.67]
            : [0.18, 0.85, 1.27]),
    );
    opacity.value = alpha;
  };
}
// In-plane feather and wake. The bright dotted perimeter is the pickup
// radius. A dimmer copy one gate ahead lets players anticipate the turn.
function windMarker(root) {
  const uniforms = { clock: { value: 0 }, strength: { value: 0 }, side: { value: 1 } };
  const wing = new T.Mesh(
    new T.PlaneGeometry(2.6 * featherRadius, 2.6 * featherRadius),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      vertexShader: `
        varying vec2 p;
        void main(){
          p=(uv-.5)*2.6;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform float clock, strength, side;
        varying vec2 p;
        void main(){
          float d=length(p);
          if(d>1.24) discard;
          float a=atan(p.y,p.x);
          float edge=abs(d-1.);
          float aa=clamp(fwidth(d),.003,.045);
          float angle=.59+.08*cos(4.2*clock);
          vec2 q=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*vec2(p.x*side,p.y);
          float pulse=sin(clock*5.);
          q.y+=.044*pulse;
          float along=clamp((q.y+.603)*.74,0.,1.);
          float x=q.x-.24*q.y*q.y+.07;
          float width=.233*pow(max(0.,sin(3.14159*along)),.68);
          float vane=1.-smoothstep(-aa,aa,abs(x)-width+.003);
          float lines=q.y-abs(x)*.94;
          float split=smoothstep(.02,.185,abs(x))*smoothstep(.63,.92,sin(54.*lines));
          float stem=(1.-smoothstep(.019,.027+aa,abs(x)))*step(-.804,q.y)*step(q.y,.709);
          float ink=clamp(vane*(1.-split)+stem,0.,1.);
          float trace=(.49+.36*cos(4.*a+3.*clock))*(.41+.59*step(.0,cos(36.*a)))*exp(-edge*63.);
          float aura=(.26+.045*pulse)*exp(-3.7*d*d)+.067*exp(-edge*17.);
          vec3 gold=vec3(3.1,1.05,.12)*(trace+aura+ink)+vec3(1.3,1.1,.52)*(stem+.32*ink);
          gl_FragColor=vec4(gold,strength*(1.-smoothstep(1.1,1.24,d)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  wing.renderOrder = 4;
  root.add(wing);
  const matrix = new T.Matrix4();
  return (gate, t, strength) => {
    wing.visible = !!gate?.feather;
    if (!wing.visible) return;
    uniforms.clock.value = t;
    uniforms.strength.value = strength;
    uniforms.side.value = gate.side;
    wing.quaternion.setFromRotationMatrix(matrix.makeBasis(gate.right, gate.up, gate.dir.clone().negate()));
    wing.position.copy(gate.feather);
  };
}

export function beacons(root) {
  const rings = [hoop(root), hoop(root), hoop(root), hoop(root)];
  const feather = windMarker(root),
    preview = windMarker(root);
  const rng = random(3031),
    verts = [];
  for (let i = 0; i < 204; i++) verts.push(rng() * tau, rng(), rng());
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  const uniforms = { elapsed: { value: 0 }, tint: { value: new T.Color() } };
  const bloom = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      blending: T.AdditiveBlending,
      transparent: true,
      vertexShader: `
     varying float alpha;
     uniform float elapsed;
     void main(){
       float a=position.x;
       float r=1.+elapsed*(position.y-.19);
       vec3 p=vec3(r*cos(a),r*sin(a)-elapsed*elapsed*.42,elapsed*(position.z*1.72-.45));
       vec4 eye=modelViewMatrix*vec4(p,1.);
       gl_Position=projectionMatrix*eye;
       alpha=(1.-smoothstep(.21,.75,elapsed))*smoothstep(.0,2.,-eye.z);
       gl_PointSize=clamp(55.*(.11+position.y)/max(1.,-eye.z),1.,9.);
     }`,
      fragmentShader: `
     varying float alpha;
     uniform vec3 tint;
     void main(){
       gl_FragColor=vec4(tint,(1.-smoothstep(.11,.5,distance(gl_PointCoord,vec2(.5))))*alpha);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`,
    }),
  );
  bloom.frustumCulled = false;
  root.add(bloom);
  const basis = new T.Matrix4();
  return (time, t, still) => {
    const { radius: r, index: i } = t;
    const ready = t.ready || t.armed > 0;
    const age = time - t.last;
    feather(t.night && gates[i], time, 1);
    preview(t.night && gates[i + 1], time, 0.49);
    rings[0](gates[i], r, time, 0, 1, ready, t.distress);
    rings[1](gates[i + 1], r, time, 1, 0.39, false, t.distress);
    rings[2](gates[i + 2], r, time, 2, i > 0 ? 0.1 : 0, false);
    rings[3](gates[i - 1], r * (1 + age * 0.85), time, 3, still ? 0 : 1 - smooth(age / 0.29), t.hit);
    bloom.visible = !still && i > 0 && age < 0.75;
    if (bloom.visible) {
      const b = gates[i - 1];
      bloom.quaternion.setFromRotationMatrix(basis.makeBasis(b.right, b.up, b.dir.clone().negate()));
      bloom.position.copy(b.center);
      bloom.scale.setScalar(r);
      uniforms.elapsed.value = age;
      uniforms.tint.value.setRGB(...(t.hit ? [4.1, 1.73, 0.34] : [0.43, 2.36, 2.62]));
    }
  };
}
