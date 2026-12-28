/* ==========================================================================
   Qualidados — motor das maquetes 3D
   WebGL 2 direto, sem biblioteca. A luz (sol, sombra, luminárias) foi calculada
   antes, no Blender, e vem pronta em duas versões, dia e noite: o navegador só
   desenha. Cada maquete é um arquivo .maq (geometria compactada) e dois .webp.
   Como gerar de novo: ver "Maquetes 3D" no README.
   ========================================================================== */
const BASE = new URL("../3d/", import.meta.url).href;
const { sin, cos, tan, min, max, abs, hypot, PI, exp, floor, round } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RAD = PI / 180, FOV = 30 * RAD;

export function supported(force) {
  if (typeof DecompressionStream === "undefined") return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    return force || !/swiftshader|llvmpipe|software|basic render/i.test(name); // sem placa de vídeo, fica a imagem
  } catch (e) { return false; }
}

/* ---------- arquivos ---------- */
const files = new Map();
const once = (key, fn) => { if (!files.has(key)) files.set(key, fn().catch((e) => { files.delete(key); throw e; })); return files.get(key); };
async function readMaq(name) {
  const res = await fetch(BASE + name + ".maq");
  if (!res.ok) throw new Error(name);
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const b = new Uint8Array(buf);
  let o = 4 + n;
  // desfaz "diferença entre vizinhos" + planos de byte
  const read16 = (count, k, Out) => {
    const out = new Out(count * k);
    for (let c = 0; c < k; c++) { let v = 0; for (let i = 0; i < count; i++) { v = (v + (b[o + i] | (b[o + count + i] << 8))) & 65535; out[i * k + c] = v; } o += count * 2; }
    return out;
  };
  const read8 = (count, k, pad) => {
    const out = new Uint8Array(count * pad);
    for (let c = 0; c < k; c++) { let v = 0; for (let i = 0; i < count; i++) { v = (v + b[o + i]) & 255; out[i * pad + c] = v; } o += count; }
    return out;
  };
  for (const m of head.meshes) {
    m.pos = read16(m.n, 4, Int16Array);
    m.nor = new Int8Array(read8(m.n, 4, 4).buffer);
    m.col = read8(m.n, 4, 4);
    if (m.uv) m.uvs = read16(m.n, 2, Uint16Array); else { m.l0 = read8(m.n, 2, 2); m.l1 = read8(m.n, 2, 2); }
    const idx = new Uint32Array(m.i);
    for (let i = 0, hi = 0; i < m.i; i++) {
      const d = b[o + i] | (b[o + m.i + i] << 8) | (b[o + 2 * m.i + i] << 16) | (b[o + 3 * m.i + i] << 24);
      const v = hi - d; idx[i] = v; if (v >= hi) hi = v + 1;
    }
    o += m.i * 4;
    m.idx = m.n < 65536 ? new Uint16Array(idx) : idx;
  }
  return head;
}
const readImage = async (name) => {
  const res = await fetch(BASE + name + ".webp");
  if (!res.ok) throw new Error(name);
  return createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
};
export const load = (name) => once(name, async () => Object.assign(await readMaq(name), { name }));
const loadLight = (name, night) => once(name + (night ? "-noite" : "-dia"), () => readImage(name + (night ? "-noite" : "-dia")));
const loadParts = () => once("pecas", () => readMaq("pecas"));

/* ---------- matrizes (z para cima) ---------- */
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const model = (x, y, z, yaw = 0, pitch = 0, roll = 0, s = 1) => {
  const a = cos(yaw), b = sin(yaw), c = cos(pitch), d = sin(pitch), e = cos(roll), f = sin(roll);
  return new Float32Array([a * c * s, b * c * s, d * s, 0, (-b * e + a * d * -f) * s, (a * e + b * d * -f) * s, c * f * s, 0, (b * f - a * d * e) * s, (-a * f - b * d * e) * s, c * e * s, 0, x, y, z, 1]);
};
const IDENT = model(0, 0, 0);

/* ---------- shaders ---------- */
const COMMON = `
uniform mat4 uVP; uniform vec3 uEye; uniform float uTime, uNight, uGrow;
// a noite chega varrendo a maquete de um lado para o outro
float noiteEm(vec3 p){ return smoothstep(-9., 9., mix(-86., 86., uNight) - p.x*.8 - p.y*.45 - p.z*.5); }
`;
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aNor; layout(location=2) in vec4 aCol;
layout(location=3) in vec2 aUv; layout(location=4) in vec2 aL0; layout(location=5) in vec2 aL1;
uniform mat4 uModel; uniform float uQ, uMapped; uniform vec2 uTop;
${COMMON}
out vec3 vW, vN, vC, vL0, vL1; out vec2 vUv; out float vD; flat out float vM, vR, vSeed;
void main(){
  vec3 p = aPos.xyz/uQ; float z0 = aPos.w/uQ;
  float w = aNor.w < 0. ? aNor.w + 256. : aNor.w;
  vM = floor(aCol.w/8. + .001); vR = aCol.w - vM*8.;
  bool agua = vM == 4.;
  vD = agua ? w/10. : 9.;
  float at = agua ? 0. : w/255.;
  float t = clamp((uGrow - at*.62)/.38, 0., 1.), s = t - 1.;
  float e = 1. + 2.3*s*s*s + 1.3*s*s;            // cresce, passa um pouquinho e assenta
  if (uMapped > -1. ) p.z = z0 + (p.z - z0)*e;
  if (vM == 5.) { float k = .035*(p.z - z0); p.xy += k*vec2(sin(uTime*1.3 + p.x*.7), cos(uTime*1.1 + p.y*.6)); }
  vec4 W = uModel*vec4(p, 1.);
  if (agua) W.z += (.10*sin(W.x*.32 + uTime*.9) + .08*sin(W.y*.41 - uTime*.7))*clamp(min(49.5 - abs(W.x), 39.5 - abs(W.y))/7., 0., 1.);
  vW = W.xyz; vN = mat3(uModel)*(aNor.xyz/127.); vC = aCol.rgb/255.; vUv = vec2(aUv.x, 1. - aUv.y);
  vL0 = vec3(aL0.x, mix(aL0.x, aL0.y, .45), aL0.y); vL0 *= vL0*uTop.x; vL1 = vec3(aL1.x, mix(aL1.x, aL1.y, .45), aL1.y); vL1 *= vL1*uTop.y;
  vSeed = fract(sin(dot(floor(aPos.xyz/uQ*.9), vec3(12.99, 78.23, 37.7)))*43758.5);
  gl_Position = uVP*W;
  if (t <= 0. && uGrow < 1.) gl_Position = vec4(3., 3., 3., 1.);
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vW, vN, vC, vL0, vL1; in vec2 vUv; in float vD; flat in float vM, vR, vSeed;
uniform sampler2D uDia, uNoite; uniform float uRaw, uExt, uFar, uMapped, uHot, uHotAmt, uFocus, uFocusAmt, uCarry; uniform vec2 uTop; uniform vec4 uSpot;
${COMMON}
out vec4 o;
const vec3 SUN = vec3(-.668, -.418, .616);
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + 1.), f.x), f.y); }
vec3 ceu(vec3 r, float nt){
  float u = clamp(r.z, 0., 1.);
  vec3 d = mix(vec3(1.05, .90, .74), vec3(.30, .54, .90), pow(u, .55));
  vec3 n = mix(vec3(.26, .10, .13), vec3(.03, .05, .13), pow(u, .5));
  d = mix(d, vec3(.34, .27, .22), smoothstep(0., -.35, r.z)); n = mix(n, vec3(.05, .03, .04), smoothstep(0., -.3, r.z));
  return mix(d, n, nt);
}
void main(){
  if (uRaw > .5) {                                    // lê a maquete de cima: cor, altura e luz da borda
    if (vM == 5.) discard;
    float z = clamp((vW.z + 32.)/64., 0., 1.)*255.;
    vec3 a = texture(uDia, vUv).rgb, b = texture(uNoite, vUv).rgb;
    o = uRaw < 1.5 ? vec4(vC, vM/8.) : uRaw < 2.5 ? vec4(floor(z)/255., fract(z), 0., 1.) : uRaw < 3.5 ? vec4(a, 1.) : vec4(b, 1.);
    return;
  }
  float nt = noiteEm(vW), longe = 1.;
  if (uExt > 0.) {                                    // fora da base: o terreno segue e se desfaz ao longe
    longe = uExt*(1. - smoothstep(26., uFar, length(max(abs(vW.xy) - vec2(41., 31.), 0.)) - 9.));
    if (longe < .004) discard;
  }
  vec3 N = normalize(vN), V = normalize(uEye - vW);
  if (dot(N, V) < 0. && vM != 4.) N = -N;
  vec3 L0, L1;
  if (uMapped > .5) { L0 = texture(uDia, vUv).rgb; L0 *= L0*uTop.x; L1 = texture(uNoite, vUv).rgb; L1 *= L1*uTop.y; } else { L0 = vL0; L1 = vL1; }
  L1 *= mix(vec3(.50, .56, .74), vec3(1.12, 1.05, .95), smoothstep(.06, .60, max(L1.r, L1.g))); // noite com mais contraste
  vec3 L = mix(L0, L1 + uCarry*vec3(.13, .10, .09), nt);
  float sol = smoothstep(.35, 1., L0.r)*(1. - nt);   // onde bate sol, tem brilho
  // farol do drone, que segue o ponteiro
  float sp = smoothstep(uSpot.z, uSpot.z*.35, length(vW.xy - uSpot.xy))*uSpot.w;
  L += sp*vec3(1.5, 1.32, 1.05)*(.35 + .65*max(0., N.z*.8 + .2))*mix(.18, 1., nt);
  vec3 base = pow(vC, vec3(2.2)); L *= mix(1.12, 1.05, nt); vec3 c = base*L;
  float nv = clamp(dot(N, V), 0., 1.);
  if (vM == 1.) {                                     // metal
    vec3 R = reflect(-V, N); float f = .16 + .62*pow(1. - nv, 3.);
    c = mix(c, ceu(R, nt)*(base*.7 + .3)*min(1., .25 + L.g), f) + pow(max(0., dot(R, SUN)), 38.)*1.6*sol;
  } else if (vM == 2. || vM == 6.) {                  // vidro
    vec3 R = reflect(-V, N); float f = .22 + .7*pow(1. - nv, 3.);
    c = mix(c*.8, ceu(R, nt)*min(1., .35 + L.g), f) + pow(max(0., dot(R, SUN)), 90.)*2.5*sol;
    if (vM == 6.) c += nt*mix(vec3(1.25, .74, .32), vec3(1.05, .92, .72), vSeed)*(.45 + .75*vSeed);
  } else if (vM == 3.) c = mix(c*1.1 + base*.15, base*2.2, nt);
  else if (vM == 4.) {                                // água
    vec2 q = vW.xy; float t = uTime;
    vec2 g = vec2(cos(q.x*.9 + q.y*.35 + t*1.1) + .7*cos(q.x*2.1 - q.y*1.3 - t*1.7), cos(q.y*1.1 - q.x*.3 + t*.9) + .7*cos(q.y*2.4 + q.x*1.1 + t*1.5));
    g += 1.6*(vec2(n2(q*2.6 + t*.5), n2(q*2.6 - t*.45 + 9.)) - .5);
    float perto = 1./(1. + pow(length(uEye - vW)/185., 5.)); // ao longe o mar alisa, sem trama repetida
    vec3 W = normalize(vec3(g*.055*perto, 1.)), R = reflect(-V, W); float f = .04 + .75*pow(1. - clamp(dot(W, V), 0., 1.), 4.);
    c = mix(base*(L*.95 + .03), ceu(R, nt)*(.5 + .5*min(1., L.g)), f);
    c += pow(max(0., dot(R, SUN)), 140.)*3.2*sol + L1*nt*pow(clamp(R.z, 0., 1.), 5.)*.10;
    float b = n2(q*1.7 + t*.15), onda = sin(vD*2.1 + t*.85 + 2.2*n2(q*.22));
    float esp = smoothstep(.55, .98, onda)*smoothstep(6., .4, vD)*smoothstep(.28, .62, b) + smoothstep(.75 + .35*sin(t*.8 + q.x*.2), .15, vD)*.9;
    esp += .35*smoothstep(.80, .93, n2(q*vec2(.55, 1.3) + t*.18))*step(6., vD)*smoothstep(.45, .8, b);
    c = mix(c, vec3(.92, .97, 1.)*(L*.92 + .04), clamp(esp, 0., 1.)*.9*(.25 + .75*perto));
  } else if (vM == 5.) c *= 1.12;
  float mine = 1. - step(.5, abs(vR - uHot)), foco = 1. - step(.5, abs(vR - uFocus));
  c *= mix(1., mix(.45, 1., foco), uFocusAmt);
  c += uHotAmt*mine*(vec3(.95, .66, .26)*(.10 + .55*pow(1. - nv, 2.)) + c*.28);
  c = mix(c, 1. - exp(-c*1.25), smoothstep(.55, 1.4, max(c.r, max(c.g, c.b))));
  c = pow(max(c, 0.), vec3(1./2.2));
  o = vec4(c*longe, longe);
}`;
// brilho das luminárias, fumaça e chama: tudo em pontos, num desenho só
const PVS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in float aK;
uniform float uH;
${COMMON}
out vec4 vC; flat out float vK;
void main(){
  vec3 p = aP.xyz; float s = aP.w, a = 0.; vK = aK; vec3 c = aC.rgb; float nt = noiteEm(p), on = smoothstep(.82, 1., uGrow);
  if (aK < .5) a = nt*.62;
  else if (aK < 1.5) {
    float l = fract(uTime*.085 + aC.a); p += vec3(5.5*l*l + sin(uTime*.6 + aC.a*20.)*.4*l, 2.*l, 7.*l); s *= .7 + 3.1*l;
    a = .26*smoothstep(0., .12, l)*smoothstep(1., .35, l); c = mix(vec3(.97, .95, .93), vec3(.50, .38, .40), nt);
  } else {
    float l = fract(uTime*1.15 + aC.a), w = sin(uTime*7. + aC.a*40.)*.28*l; p += vec3(w + 1.1*l*l, w*.6, 3.5*l); s *= (1. - l*.72);
    a = smoothstep(0., .1, l)*smoothstep(1., .3, l)*.75; c = mix(vec3(1., .86, .48), vec3(1., .26, .06), l);
  }
  vC = vec4(c, a*on); vec4 q = uVP*vec4(p, 1.); gl_Position = q; gl_PointSize = min(300., s*uH/q.w);
  if (vC.a < .004) gl_Position = vec4(3., 3., 3., 1.);
}`;
const PFS = `#version 300 es
precision mediump float; in vec4 vC; flat in float vK; out vec4 o;
void main(){ float d = length(gl_PointCoord - .5)*2.; if (d > 1.) discard;
  float a = vK < .5 ? pow(1. - d, 2.6) + smoothstep(.16, .02, d)*.7 : vK < 1.5 ? pow(1. - d, 1.4) : pow(1. - d, 1.3);
  a *= vC.a; o = vec4(vC.rgb*a, vK > .5 && vK < 1.5 ? a : a*.12); }`;
// sombra macia no chão
const SVS = `#version 300 es
precision highp float; uniform mat4 uVP; uniform vec4 uAt; uniform vec4 uDim; out vec2 vP;
void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2. - 1.; vP = q; vec2 r = q*uDim.xy; float a = uAt.w;
  gl_Position = uVP*vec4(uAt.xy + vec2(r.x*cos(a) - r.y*sin(a), r.x*sin(a) + r.y*cos(a)), uAt.z, 1.); gl_Position.z -= .0006*gl_Position.w; }`;
const SFS = `#version 300 es
precision highp float; in vec2 vP; uniform vec4 uTint; uniform vec4 uDim; out vec4 o;
void main(){ float d = length(vP); float a = uDim.z > .5 ? smoothstep(1., .86, d)*smoothstep(.70, .86, d) : smoothstep(1., .1, d); o = vec4(uTint.rgb*a*uTint.a, a*uTint.a*uDim.w); }`;

/* ---------- roteiro das peças móveis de cada maquete ---------- */
function track(P, closed) {
  const acc = [0];
  for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
  const T = acc[acc.length - 1];
  return (s) => {
    s = closed ? ((s % T) + T) % T : clamp(s, 0, T);
    let i = 1; while (i < P.length - 1 && acc[i] < s) i++;
    const a = P[i - 1], b = P[i], k = (s - acc[i - 1]) / (acc[i] - acc[i - 1] || 1), c = P[min(i + 1, P.length - 1)], z = P[max(0, i - 2)];
    const h0 = Math.atan2(b[1] - z[1], b[0] - z[0]); let h1 = Math.atan2(c[1] - a[1], c[0] - a[0]); h1 = h0 + Math.atan2(sin(h1 - h0), cos(h1 - h0));
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k, h: h0 + (h1 - h0) * k, p: Math.atan2(b[2] - a[2], hypot(b[0] - a[0], b[1] - a[1])), T, end: smooth(0, 5, s) * smooth(T, T - 5, s) };
  };
}
function cast(sc) {
  const out = [], M = sc.maq, P = {};
  for (const k in M.paths) P[k] = track(M.paths[k], true);
  // put(peça, matriz, sombra) — chamado a cada quadro
  const ride = (path, key, speed, off, len) => out.push((t, put) => { const q = P[path](t * speed + off); put(key, model(q.x, q.y, q.z, q.h, q.p, 0, q.end), [q.x, q.y, q.z + 0.03, q.h, len, len * 0.55]); });
  const cars = (list) => list.forEach((c, i) => ride(i % 2 ? "rua2" : "rua", c[0], c[1], c[2], c[0] === "caminhao" ? 3.4 : 1.6));
  if (M.name === "ssa") {
    cars([["carro1", 5.2, 0], ["carro2", 5.6, 12], ["carro3", 5.2, 27], ["carro1", 5.6, 48], ["carro2", 5.2, 55], ["carro3", 5.6, 80], ["carro2", 5.2, 78]]);
    [[-30, -27, 1.3, 0.9], [4, -31, 1, 0.7], [30, -29, 1.15, 1.2]].forEach(([x, y, s, v], i) => out.push((t, put) => { const a = t * 0.05 * v + i * 2; put("barco", model(x + 6 * sin(a), y + 2.4 * cos(a), -0.3 + 0.1 * sin(t + i), 0.4 * sin(a * 0.7) + i, 0.03 * sin(t * 1.2 + i), 0.09 * sin(t * 0.9 + i), s)); }));
  } else if (M.name === "cam") {
    cars([["caminhao", 4.2, 0], ["carro2", 5.2, 10], ["carro1", 4.2, 34], ["caminhao", 5.2, 52], ["carro3", 4.2, 62]]);
  } else if (M.name === "mat") {
    cars([["caminhao", 4.2, 20], ["carro2", 5.2, 10], ["carro1", 4.2, 66], ["carro3", 5.2, 60]]);
    out.push((t, put) => put("navio", model(4, -36.1, 0.12 * sin(t * 0.5), PI, 0.004 * sin(t * 0.4), 0.012 * sin(t * 0.6))));
    const [vx, vy] = M.dyn.vaso;
    for (let i = 0; i < 5; i++) out.push((t, put, S) => { const g = clamp(S.job * 6 - i, 0, 1); if (g > 0.01) put("andaime", model(vx, vy, 1.4 + i * 1.88 - (1 - g) * 0.8, 0, 0, 0, 0.86 + 0.14 * g)); });
    const cx = -19.4, cy = -9.6, aim = Math.atan2(vy - cy, vx - cx);
    out.push((t, put) => {
      const k = smooth(0.1, 0.42, (t * 0.045) % 1) - smooth(0.62, 0.94, (t * 0.045) % 1), a = aim - 1.75 * (1 - k), hook = 13.6 - 3.2 * k - 6.5 * (1 - k) * smooth(0, 1, abs(sin(t * 0.14))) * 0.5;
      put("esteira", model(cx, cy, 0.15, 0.1), [cx, cy, 0.2, 0.1, 3.6, 2.6]); put("guindaste", model(cx, cy, 0, a));
      const x = cx + 9.2 * cos(a), y = cy + 9.2 * sin(a), sw = 0.05 * sin(t * 1.1); put("carga", model(x, y, max(hook, 13) + 4.2, a + 0.6, sw, sw * 0.7), [x, y, 0.32, a + 0.6, 2.2, 1]);
    });
  } else if (M.name === "p58") {
    const [hx, hy, hz] = M.dyn.heli;
    out.push((t, put) => {
      const c = (t * 0.032) % 1, up = smooth(0.12, 0.3, c) - smooth(0.78, 0.96, c), a = smooth(0.14, 0.94, c) * 2 * PI, r = 30 * smooth(0.16, 0.36, c) * (1 - smooth(0.72, 0.92, c));
      const x = hx + r * sin(a) * 1.1, y = hy - r * (1 - cos(a)) * 0.72 - r * 0.25, z = hz + 1.4 + up * 9, yaw = a * 1 + PI * 0.5 * up;
      put("heli", model(x, y, z, yaw, -0.1 * up, 0.1 * up * sin(a)), [x, y, r < 4 ? hz + 0.06 : 0.3, yaw, 2.6, 1.8]); put("rotor", model(x, y, z + 1.45, t * (7 + 16 * smooth(0.02, 0.14, c + (c > 0.97 ? -1 : 0)))));
    });
    out.push((t, put) => { const a = t * 0.06; put("apoio", model(6 + 14 * sin(a), -17 - 3 * cos(a * 1.3), 0.12 * sin(t * 0.9), 0.35 * cos(a), 0.03 * sin(t * 0.8), 0.05 * sin(t * 1.1))); });
  } else if (M.name === "arx") {
    const q = track(M.paths.mina, false), T = q(0).T;
    for (let i = 0; i < 6; i++) out.push((t, put) => { const u = (((t * 3.4 + (i * 2 * T) / 6) % (2 * T)) + 2 * T) % (2 * T), back = u > T, s = back ? 2 * T - u : u, p = q(s), e = smooth(0, 3, s) * smooth(T, T - 3, s), sd = back ? 0.62 : -0.62; const x = p.x - sin(p.h) * sd, y = p.y + cos(p.h) * sd; put("fora", model(x, y, p.z + 0.05, p.h + (back ? PI : 0), back ? -p.p : p.p, 0, 0.62 * e), [x, y, p.z + 0.08, p.h, 1.9, 1.2]); });
  }
  return out;
}

/* ---------- o mundo em volta ----------
   A maquete termina numa base; aqui o chão, o mar e as ruas continuam a partir do que
   existe na borda dela, com mato (e casas, em Salvador) espalhados. Tudo nasce no
   navegador: não pesa nada no download. */
const BASE_X = 50, BASE_Y = 40, CORNER = 9;
function outline(n) {
  const sx = 2 * (BASE_X - CORNER), sy = 2 * (BASE_Y - CORNER), arc = CORNER * PI / 2, T = 2 * (sx + sy) + 4 * arc, P = [];
  const seg = [[sx, 1, 0], [arc], [sy, 0, 1], [arc], [sx, -1, 0], [arc], [sy, 0, -1], [arc]], at = [[-sx / 2, -BASE_Y], [sx / 2, -sy / 2, -PI / 2], [BASE_X, -sy / 2], [sx / 2, sy / 2, 0], [sx / 2, BASE_Y], [-sx / 2, sy / 2, PI / 2], [-BASE_X, sy / 2], [-sx / 2, -sy / 2, PI]];
  for (let i = 0; i < n; i++) {
    let s = (i / n) * T, k = 0;
    while (s > seg[k][0]) s -= seg[k++][0];
    const g = seg[k], a = at[k];
    if (k % 2) { const w = a[2] + s / CORNER; P.push([a[0] + CORNER * cos(w), a[1] + CORNER * sin(w), cos(w), sin(w)]); }
    else P.push([a[0] + g[1] * s, a[1] + g[2] * s, g[2], -g[1]]);
  }
  return { P, step: T / n };
}
const hash = (x, y) => { const s = sin(x * 127.1 + y * 311.7) * 43758.5453; return s - floor(s); };
const noise = (x, y) => { const i = floor(x), j = floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
const WATER = 4, LEAF = 5, SUN = [-0.668, -0.418, 0.616];
const ICO = (() => { const g = 1.618 / 1.902, h = 1 / 1.902, V = [[-h, g, 0], [h, g, 0], [-h, -g, 0], [h, -g, 0], [0, -h, g], [0, h, g], [0, -h, -g], [0, h, -g], [g, 0, -h], [g, 0, h], [-g, 0, -h], [-g, 0, h]]; return [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1].map((i) => V[i]); })();

/** edge(modo) devolve um leitor (x, y) => [r, g, b, a] da maquete vista de cima */
const AROUND_Q = 64; // escala própria: em 16 bits, alcança 512 unidades
function surroundings(name, edge, light) {
  const q = AROUND_Q;
  const N = light ? 360 : 480, { P, step } = outline(N), cor = edge(1), alt = edge(2);
  const col = [], mat = [], z = [], raw = [];
  for (const [x, y, nx, ny] of P) {
    const c = cor(x - nx * 0.45, y - ny * 0.45), h = alt(x - nx * 0.45, y - ny * 0.45);
    col.push([c[0], c[1], c[2]]); mat.push(round((c[3] / 255) * 8) === WATER ? 1 : 0); raw.push(((h[0] + h[1] / 255) / 255) * 64 - 32);
  }
  const at = (a, i) => a[((i % N) + N) % N];
  for (let i = 0; i < N; i++) { const w = []; for (let k = -5; k <= 5; k++) if (at(mat, i + k) === mat[i]) w.push(at(raw, i + k)); w.sort((a, b) => a - b); z.push(w[w.length >> 1]); }
  const gray = col.map((c) => (max(...c) - min(...c) < 22 && max(...c) < 120 ? 1 : 0)); // asfalto: a rua segue reto
  const blur = (R) => col.map((_, i) => { const s = [0, 0, 0]; let n = 0; for (let k = -R; k <= R; k++) if (at(mat, i + k) === mat[i] && !at(gray, i + k)) { const c = at(col, i + k); s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n++; } return n ? s.map((v) => v / n) : col[i]; });
  const near = blur(3), wide = blur(34);
  // quanto falta até a terra mais próxima, para a espuma acompanhar a costa
  const shore = mat.map((m, i) => { if (!m) return 0; let k = 1; while (k < 60 && at(mat, i + k) && at(mat, i - k)) k++; return min(25, k * step); });
  const D = [-0.15, 0.6, 1.5, 3, 5, 7.5, 10.5, 14, 18, 23, 29, 36, 44, 54, 66, 80, 98, 125, 165, 230, 330], pos = [], nor = [], rgb = [], own = [], land = [], sea = [];
  const G = D.map((d) => P.map(([x, y, nx, ny], i) => {
    const X = x + nx * d, Y = y + ny * d, sway = d > 1 ? (noise(X * 0.09 + 7, Y * 0.09) - 0.5) * min(16, d * 0.5) / step : 0;
    const j = ((round(i + sway) % N) + N) % N, wet = mat[j];
    const road = at(gray, i) && !mat[i] && d < 70, m = smooth(1, 12, d), a = road ? col[i] : near[j].map((v, k) => v + (wide[j][k] - v) * m);
    const k = road || wet ? 1 : 1 + (noise(X * 0.13, Y * 0.13) - 0.5) * 0.34 * smooth(0, 8, d) + (noise(X * 0.5, Y * 0.5) - 0.5) * 0.12 * smooth(0, 4, d);
    const Z = wet ? z[j] : max(z[i], wet ? -1 : 0) * (1 - 0.8 * smooth(8, 90, d)) + (road ? 0 : 1.7 * (noise(X * 0.05, Y * 0.05) - 0.42) * smooth(4, 26, d));
    return { X, Y, Z: d < 0 ? z[i] + 0.03 : d < 1 ? z[i] : Z, c: a.map((v) => clamp(v * k, 0, 255)), wet: d < 1 ? mat[i] : wet, s: shore[j], road };
  }));
  const push = (x, y, zz, z0, n, c, m, w, i, d) => { pos.push(x * q, y * q, zz * q, z0 * q); nor.push(n[0] * 127, n[1] * 127, n[2] * 127, w > 127 ? w - 256 : w); rgb.push(c[0], c[1], c[2], m * 8); own.push(i, d); return own.length / 2 - 1; };
  G.forEach((ring, r) => ring.forEach((g, i) => {
    const a = at(ring, i + 1), b = at(ring, i - 1), o = G[min(r + 1, D.length - 1)][i], e = G[max(r - 1, 0)][i];
    const u = [a.X - b.X, a.Y - b.Y, a.Z - b.Z], v = [o.X - e.X, o.Y - e.Y, o.Z - e.Z];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = hypot(...n) * (n[2] < 0 ? -1 : 1) || 1; n = g.wet ? [0, 0, 1] : n.map((k) => k / l);
    push(g.X, g.Y, g.Z, g.Z, n, g.c, g.wet ? WATER : 0, g.wet ? min(250, g.s * 10) : 0, i, D[r]);
  }));
  for (let r = 0; r < D.length - 1; r++) for (let i = 0; i < N; i++) {
    const a = r * N + i, b = r * N + ((i + 1) % N), c = a + N, d = b + N, w = [a, b, c, d].map((k) => (G[floor(k / N)][k % N].wet ? 1 : 0));
    // o vértice que manda na cor do triângulo é o último; na divisa, manda a terra
    for (const T of [[a, c, b], [b, c, d]]) { const dry = T.findIndex((k) => !w[[a, b, c, d].indexOf(k)]); (dry < 0 ? sea : land).push(...(dry < 0 ? T : [T[(dry + 1) % 3], T[(dry + 2) % 3], T[dry]])); }
  }
  /* mato e casas */
  let seed = name.charCodeAt(0) * 131 + name.charCodeAt(2);
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const face = (V, c, m, z0, i, d, up) => { const [A, B, C2] = V, u = B.map((v, k) => v - A[k]), v = C2.map((x, k) => x - A[k]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = hypot(...n) || 1; n = n.map((k) => k / l); const id = V.map((p) => push(p[0], p[1], p[2], z0, n, c, m, 40 + (up % 5) * 26, i, d)); for (let k = 1; k < id.length - 1; k++) land.push(id[0], id[k], id[k + 1]); };
  const TREE = [[86, 134, 62], [64, 112, 56], [112, 150, 74], [128, 140, 62]], ROOF = [[186, 88, 54], [170, 74, 48], [200, 108, 66]], WALL = [[244, 236, 220], [238, 214, 170], [226, 190, 170], [214, 226, 228]];
  const many = name === "p58" ? 0 : light ? 240 : 400;
  for (let k = 0; k < many; k++) {
    const i = floor(rnd() * N), d = 2.5 + 78 * Math.pow(rnd(), 1.5), r = max(1, D.findIndex((v) => v > d)), f = (d - D[r - 1]) / (D[r] - D[r - 1]), a = G[r - 1][i], b = G[r][i];
    let ok = true; for (let e = -5; e <= 5 && ok; e++) for (const g of [at(G[r - 1], i + e), at(G[r], i + e)]) if (g.wet || g.road) { ok = false; break; }
    if (!ok) continue;
    const x = a.X + (b.X - a.X) * f, y = a.Y + (b.Y - a.Y) * f, zz = a.Z + (b.Z - a.Z) * f, under = a.c.map((v) => v * 0.62), house = name === "ssa" && rnd() < 0.55;
    const shade = (R, S) => { const V = []; for (let w = 0; w < 8; w++) V.push([x + S + R * cos(w * PI / 4), y + S * 0.6 + R * 0.8 * sin(w * PI / 4), zz + 0.1]); face(V, under, 0, zz, i, d, k); };
    if (house) {
      const w = 1 + rnd() * 0.7, l = 1.2 + rnd() * 0.9, h = 1.3 + rnd() * 1.5, t = rnd() * PI, R = (u, v, e) => [x + u * cos(t) - v * sin(t), y + u * sin(t) + v * cos(t), zz + e], c = WALL[floor(rnd() * 4)], o = ROOF[floor(rnd() * 3)];
      shade(w * 1.7, 0.9);
      const Q = [[-w, -l], [w, -l], [w, l], [-w, l]];
      Q.forEach((p, n) => { const s = Q[(n + 1) % 4]; face([R(...p, -0.6), R(...s, -0.6), R(...s, h), R(...p, h)], c, 0, zz, i, d, k); });
      const e = 1.14, H = h + w * 0.55;
      face([R(-w * e, -l * e, h), R(0, -l * e, H), R(0, l * e, H), R(-w * e, l * e, h)].reverse(), o, 0, zz, i, d, k); face([R(w * e, -l * e, h), R(w * e, l * e, h), R(0, l * e, H), R(0, -l * e, H)], o, 0, zz, i, d, k);
      face([R(-w, -l, h), R(w, -l, h), R(0, -l, H)], c, 0, zz, i, d, k); face([R(w, l, h), R(-w, l, h), R(0, l, H)], c, 0, zz, i, d, k);
    } else {
      const s = 0.8 + rnd() * 0.75, c = TREE[floor(rnd() * 4)], t = rnd() * 6;
      shade(1.25 * s, 0.75 * s);
      for (const [ox, oy, oz, R] of d > 22 ? [[0, 0, 1.9, 1.4]] : [[0, 0, 2.1, 1.3], [0.7, 0.35, 1.65, 0.9]]) for (let n = 0; n < 60; n += 3) face([0, 1, 2].map((e) => { const v = ICO[n + e], j = R * s * (0.86 + 0.28 * hash(v[0] * 9 + k, v[1] * 7 + v[2] * 5)); return [x + ox * s + j * (v[0] * cos(t) - v[1] * sin(t)), y + oy * s + j * (v[0] * sin(t) + v[1] * cos(t)), zz + oz * s + j * v[2] * 0.92]; }), c, LEAF, zz, i, d, k);
      for (let n = 0; n < (d > 22 ? 0 : 4); n++) { const u = n * PI / 2, v = u + PI / 2, g = 0.16 * s; face([[x + g * cos(u), y + g * sin(u), zz - 0.4], [x + g * cos(v), y + g * sin(v), zz - 0.4], [x + g * cos(v), y + g * sin(v), zz + 1.4 * s], [x + g * cos(u), y + g * sin(u), zz + 1.4 * s]], [92, 66, 46], 0, zz, i, d, k); }
    }
  }
  const n = own.length / 2;
  /** luz por vértice a partir da borda: perto da base copia, adiante vale a luz aberta */
  const shine = (night) => {
    const L = edge(night ? 4 : 3), S = P.map(([x, y, nx, ny]) => { const c = L(x - nx * 0.45, y - ny * 0.45); return [c[0], c[2]]; });
    const mid = [0, 1].map((k) => S.map((s) => s[k]).sort((a, b) => a - b)[floor(N * (night ? 0.4 : 0.62))]), out = new Uint8Array(n * 2), sun = 0.72;
    for (let v = 0; v < n; v++) {
      const i = own[v * 2], d = own[v * 2 + 1], ground = v < D.length * N, m = ground ? smooth(0, 5, d) : 1;
      const f = [nor[v * 4] / 127, nor[v * 4 + 1] / 127, nor[v * 4 + 2] / 127], s = max(0, f[0] * SUN[0] + f[1] * SUN[1] + f[2] * SUN[2]) / SUN[2];
      const g = night ? 0.7 + 0.3 * f[2] : Math.sqrt((1 - sun) * (0.7 + 0.3 * f[2]) + sun * s);
      for (let k = 0; k < 2; k++) out[v * 2 + k] = clamp((S[i][k] + (mid[k] - S[i][k]) * m) * (1 + (g - 1) * m), 0, 255);
    }
    return out;
  };
  return { n, pos: new Int16Array(pos.map((v) => clamp(round(v), -32767, 32767))), nor: new Int8Array(nor.map(round)), col: new Uint8Array(rgb.map(round)), idx: new Uint32Array(land.concat(sea)), i: land.length + sea.length, l0: new Uint8Array(n * 2), l1: new Uint8Array(n * 2), shine };
}

/* ==========================================================================
   Palco: uma tela, uma maquete por vez
   opts: center [x, y] em -1..1 (onde a maquete fica na tela), fit (fração útil),
         reduce, drone, drag, world (o terreno continua até a borda da tela), onHover(k), onPick(k), onDrag(), onState(estado)
   ========================================================================== */
export async function createStage(mount, opts = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = opts.className || "";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
  if (!gl) throw new Error("webgl2");

  const par = gl.getExtension("KHR_parallel_shader_compile");
  const build = (vs, fs) => {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([k, src]) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); p["s" + k] = s; });
    gl.linkProgram(p);
    return p;
  };
  const progs = [build(VS, FS), build(PVS, PFS), build(SVS, SFS)];
  if (par) while (!progs.every((p) => gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR))) await new Promise((r) => setTimeout(r, 16));
  progs.forEach((p) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("shader: " + (gl.getShaderInfoLog(p["s" + gl.VERTEX_SHADER]) || gl.getShaderInfoLog(p["s" + gl.FRAGMENT_SHADER]) || gl.getProgramInfoLog(p)));
    p.u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i).name; p.u[a] = gl.getUniformLocation(p, a); }
  });
  const [pMain, pPts, pSh] = progs;
  const emptyVao = gl.createVertexArray();

  const upMesh = (m) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = {}, put = (loc, arr, size, type, norm) => { const b = buf[loc] = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, arr.length / m.n * arr.BYTES_PER_ELEMENT, 0); };
    put(0, m.pos, 4, gl.SHORT, false); put(1, m.nor, 4, gl.BYTE, false); put(2, m.col, 4, gl.UNSIGNED_BYTE, false);
    if (m.uvs) put(3, m.uvs, 2, gl.UNSIGNED_SHORT, true); else { put(4, m.l0, 2, gl.UNSIGNED_BYTE, true); put(5, m.l1, 2, gl.UNSIGNED_BYTE, true); }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buf, i: m.i, type: m.idx.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, mapped: !!m.uvs };
  };
  const upTex = (img) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const upPoints = (M) => {
    const p = [], c = [], k = [], add = (x, y, z, s, r, g, b, a, kind) => { p.push(x, y, z, s); c.push(r, g, b, a); k.push(kind); };
    M.lamps.forEach(([x, y, z, r, g, b, pw]) => add(x, y, z, 2.1 + min(4, Math.sqrt(pw) * 0.16), r, g, b, 0, 0));
    M.smoke.forEach(([x, y, z, s], j) => { for (let i = 0; i < 9; i++) add(x, y, z, s * 1.5, 1, 1, 1, i / 9 + j * 0.137, 1); });
    M.flares.forEach(([x, y, z]) => { for (let i = 0; i < 26; i++) add(x, y, z, 2.5, 1, 1, 1, i / 26, 2); });
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    [[p, 4], [c, 4], [k, 1]].forEach(([a, n], l) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); });
    gl.bindVertexArray(null);
    return { vao, n: k.length };
  };

  /* fotografa a maquete de cima, sem perspectiva, para saber o que há na borda */
  const RW = 480, RH = 400, RX = 60, RY = 50;
  const topView = (s, mode) => {
    const fb = gl.createFramebuffer(), rb = [gl.createRenderbuffer(), gl.createRenderbuffer()], px = new Uint8Array(RW * RH * 4), u = pMain.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]].forEach(([f, a], i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, rb[i]); gl.renderbufferStorage(gl.RENDERBUFFER, f, RW, RH); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, rb[i]); });
    gl.viewport(0, 0, RW, RH); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(pMain);
    gl.uniformMatrix4fv(u.uVP, false, new Float32Array([1 / RX, 0, 0, 0, 0, 1 / RY, 0, 0, 0, 0, -1 / 40, 0, 0, 0, 0, 1]));
    gl.uniformMatrix4fv(u.uModel, false, IDENT); gl.uniform1f(u.uGrow, 1); gl.uniform1f(u.uTime, 0); gl.uniform1f(u.uQ, s.maq.q); gl.uniform1f(u.uMapped, 1); gl.uniform1f(u.uRaw, mode); gl.uniform1i(u.uDia, 0); gl.uniform1i(u.uNoite, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, s.noite || s.dia || null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.dia || s.noite || null);
    const m = s.meshes.find((k) => k.mapped); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.i, m.type, 0); gl.bindVertexArray(null);
    gl.readPixels(0, 0, RW, RH, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.uniform1f(u.uRaw, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); rb.forEach((b) => gl.deleteRenderbuffer(b));
    return (x, y) => { const i = (clamp(floor((y / RY + 1) / 2 * RH), 0, RH - 1) * RW + clamp(floor((x / RX + 1) / 2 * RW), 0, RW - 1)) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; };
  };
  const breathe = () => new Promise((ok) => setTimeout(ok, 0));
  const extend = async (s, night) => {
    await breathe();
    if (!s.around) { const a = surroundings(s.maq.name, (mode) => topView(s, mode), min(window.innerWidth, window.innerHeight) < 600); s.around = Object.assign(upMesh(a), { shine: a.shine }); await breathe(); }
    gl.bindBuffer(gl.ARRAY_BUFFER, s.around.buf[night ? 5 : 4]); gl.bufferData(gl.ARRAY_BUFFER, s.around.shine(night), gl.STATIC_DRAW);
  };

  const scenes = new Map();
  let parts = null;
  // só baixa a luz (dia ou noite) que vai aparecer; a outra vem depois ou quando pedirem
  const lit = (s, night) => {
    const k = night ? "noite" : "dia", w = "vem_" + k;
    if (!s[w]) s[w] = loadLight(s.maq.name, night).then(async (im) => { s[k] = upTex(im); if (opts.world) await extend(s, night); return s; }).catch((e) => { s[w] = null; throw e; });
    return s[w];
  };
  const prepare = (name, night) => scene(name).then((s) => lit(s, night));
  const scene = (name) => {
    if (!scenes.has(name)) scenes.set(name, Promise.all([load(name), loadParts()]).then(([maq, pc]) => {
      if (!parts) { parts = {}; pc.meshes.forEach((m) => { parts[m.k] = upMesh(m); }); parts.q = pc.q; parts.top = pc.top; }
      const s = { maq, meshes: maq.meshes.map(upMesh), pts: upPoints(maq) };
      s.cast = cast(s);
      return s;
    }).catch((e) => { scenes.delete(name); throw e; }));
    return scenes.get(name);
  };

  /* ---------- estado ---------- */
  const reduce = !!opts.reduce;
  const S = { time: 0, grow: 0, growTo: 1, night: opts.night ? 1 : 0, nightTo: opts.night ? 1 : 0, job: 1, hot: 0, hotAmt: 0, focus: 0, focusAmt: 0, scene: null, wanted: null, spin: opts.spin !== false, zoom: 1 };
  const cam = { x: 0, y: 0, z: 3, d: 230, az: -0.6, el: 0.5 }, goal = { ...cam };
  const user = { az: 0, el: 0, vaz: 0, vel: 0 }, par2 = { x: 0, y: 0 };
  let poi = -1, vp = IDENT, eye = [0, 0, 0], W = 1, H = 1, running = false, visible = true, raf = 0, dpr = 1, maxDpr = 1, slow = 0, fast = 0, lastT = 0, alpha = 1;
  const pt = { x: 0, y: 0, in: false, moved: 0 };
  const drone = { x: 0, y: 0, z: 26, vx: 0, vy: 0, yaw: 0, on: 0 };

  const aim = () => {
    const M = S.scene && S.scene.maq; if (!M) return;
    const c = opts.center || [0, 0], fw = (1 - abs(c[0])) * (opts.fit || 0.92), asp = W / H, tf = tan(FOV / 2);
    const k = poi >= 0 ? M.pois[poi] : null;
    if (k) {
      const narrow = max(1, 1.05 / (asp * fw));
      Object.assign(goal, { x: k.p[0], y: k.p[1], z: k.p[2], d: k.d * 1.42 * narrow, az: k.az * RAD, el: k.el * RAD });
    } else {
      const d = max(54 / (tf * asp * fw), 36 / (tf * (opts.fitH || 0.86)));
      Object.assign(goal, { x: M.cam.t[0], y: M.cam.t[1], z: M.cam.t[2] - (asp < 1 ? 0 : 1), d: d * ((opts.frame || {})[M.name] || 1), az: M.cam.az * RAD, el: M.cam.el * RAD });
    }
  };
  const resize = () => {
    const r = mount.getBoundingClientRect();
    W = max(1, r.width); H = max(1, r.height);
    maxDpr = min(window.devicePixelRatio || 1, opts.maxDpr || 1.5, max(0.75, Math.sqrt(3.4e6 / (W * H)))); dpr = min(maxDpr, dpr || maxDpr);
    const w = round(W * dpr), h = round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (opts.layout) Object.assign(opts, opts.layout(W, H));
    aim();
  };

  /* ---------- quadro ---------- */
  function camera(dt) {
    const k = reduce ? 1 : 1 - exp(-dt * (poi >= 0 ? 2.6 : 2.9));
    for (const n of ["x", "y", "z", "d"]) cam[n] += (goal[n] - cam[n]) * k;
    const sway = S.spin && !reduce ? (poi >= 0 ? 0.2 : 0.42) * sin(S.time * (poi >= 0 ? 0.16 : 0.13)) : 0;
    user.az += user.vaz * dt; user.el += user.vel * dt;
    const fr = exp(-dt * 3.4); user.vaz *= fr; user.vel *= fr;
    user.el = clamp(user.el, 0.09 - goal.el, 1.38 - goal.el);
    let da = goal.az + sway + user.az - cam.az; da = Math.atan2(sin(da), cos(da));
    cam.az += da * (pt.drag ? 1 - exp(-dt * 22) : k); cam.el += (goal.el + user.el - cam.el) * (pt.drag ? 1 - exp(-dt * 22) : k);
    const kp = 1 - exp(-dt * 3), pf = opts.parallax && !reduce ? opts.parallax : 0;
    par2.x += ((pt.nx || 0) * pf - par2.x) * kp; par2.y += ((pt.ny || 0) * pf - par2.y) * kp;
    S.z = (S.z || 1) + (S.zoom - (S.z || 1)) * (reduce ? 1 : 1 - exp(-dt * 5));
    const a = cam.az + par2.x, e = clamp(cam.el - par2.y * 0.6, 0.06, 1.45), d = cam.d * S.z * (1 + (1 - S.grow) * (reduce ? 0 : 0.16));
    eye = [cam.x + d * cos(e) * sin(a), cam.y - d * cos(e) * cos(a), cam.z + d * sin(e)];
    const f = [cam.x - eye[0], cam.y - eye[1], cam.z - eye[2]].map((v) => v / d), r = [cos(a), sin(a), 0];
    const u = [r[1] * f[2] - 0, -r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const dotE = (v) => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]);
    const view = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, dotE(r), dotE(u), -dotE(f), 1]);
    const n = max(1, d - 120), far = d + (opts.world ? 480 : 160), t = 1 / tan(FOV / 2), c = opts.center || [0, 0];
    const proj = new Float32Array([t * H / W, 0, 0, 0, 0, t, 0, 0, -c[0], -c[1], (far + n) / (n - far), -1, 0, 0, (2 * far * n) / (n - far), 0]);
    vp = mul(proj, view);
    S.basis = { r, u, f, t };
  }
  const ray = () => {
    const c = opts.center || [0, 0], b = S.basis, x = ((pt.x / W) * 2 - 1 - c[0]) * (W / H) / b.t, y = (1 - (pt.y / H) * 2 - c[1]) / b.t;
    return [0, 1, 2].map((i) => b.f[i] + b.r[i] * x + b.u[i] * y);
  };
  function pick() {
    if (!S.scene || S.grow < 0.98 || !pt.in || pt.drag) return 0;
    const v = ray(), boxes = S.scene.maq.boxes; let best = 0, bt = 1e9;
    for (const k in boxes) {
      const [a, b] = boxes[k]; let t0 = 0, t1 = 1e9;
      for (let i = 0; i < 3; i++) { const p = (a[i] - eye[i]) / v[i], q = (b[i] - eye[i]) / v[i]; t0 = max(t0, min(p, q)); t1 = min(t1, max(p, q)); }
      if (t0 < t1 && t0 < bt) { bt = t0; best = +k; }
    }
    return best;
  }
  function flyDrone(dt) {
    if (!opts.drone) return;
    let tx, ty;
    if (pt.in && S.basis) { const v = ray(), s = (9 - eye[2]) / min(-0.05, v[2]); tx = clamp(eye[0] + v[0] * s, -50, 50); ty = clamp(eye[1] + v[1] * s, -42, 42); }
    else if (poi >= 0) { const p = S.scene.maq.pois[poi].p; tx = p[0] + 9 * cos(S.time * 0.5); ty = p[1] + 7 * sin(S.time * 0.5) - 3; }
    else { tx = 32 * sin(S.time * 0.21); ty = 20 * sin(S.time * 0.33 + 1); }
    const k = 5.5, dmp = 3.6;
    drone.vx += ((tx - drone.x) * k - drone.vx * dmp) * dt; drone.vy += ((ty - drone.y) * k - drone.vy * dmp) * dt;
    const v = hypot(drone.vx, drone.vy); if (v > 60) { drone.vx *= 60 / v; drone.vy *= 60 / v; }
    drone.x += drone.vx * dt; drone.y += drone.vy * dt; drone.z += (24 + 0.7 * sin(S.time * 1.7) - drone.z) * min(1, dt * 2);
    if (v > 1.5) { const h = Math.atan2(drone.vy, drone.vx) - drone.yaw; drone.yaw += Math.atan2(sin(h), cos(h)) * min(1, dt * 4); }
  }
  function draw() {
    const M = S.scene.maq;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const common = (p) => { gl.useProgram(p); gl.uniformMatrix4fv(p.u.uVP, false, vp); if (p.u.uEye) gl.uniform3fv(p.u.uEye, eye); if (p.u.uTime) gl.uniform1f(p.u.uTime, S.time); if (p.u.uNight) gl.uniform1f(p.u.uNight, S.night); if (p.u.uGrow) gl.uniform1f(p.u.uGrow, S.grow); };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const blob = (x, y, z, a, w, h, r, g, b, o, ring = 0, cut = 1) => { gl.uniform4f(pSh.u.uAt, x, y, z, a); gl.uniform4f(pSh.u.uDim, w, h, ring, cut); gl.uniform4f(pSh.u.uTint, r, g, b, o); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    if (!opts.world) { // luz de base sob a maquete
    common(pSh); gl.bindVertexArray(emptyVao); gl.depthMask(false);
    const bot = M.name === "arx" ? -17.4 : M.name === "p58" ? -9.4 : -6.4, g = smooth(0, 0.4, S.grow);
    blob(0, 0, bot, 0, 92, 80, 0.62, 0.15, 0.2, 0.34 * g, 0, 0.2); blob(6, 4, bot, 0, 66, 56, 0.02, 0, 0.005, 0.72 * g);
    gl.depthMask(true);
    }
    gl.disable(gl.BLEND);

    const u = pMain.u;
    common(pMain);
    gl.uniform1i(u.uDia, 0); gl.uniform1i(u.uNoite, 1); gl.uniform1f(u.uQ, M.q); gl.uniform2fv(u.uTop, M.top);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, S.scene.noite || S.scene.dia); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.scene.dia || S.scene.noite);
    gl.uniformMatrix4fv(u.uModel, false, IDENT); gl.uniform1f(u.uCarry, 0);
    gl.uniform1f(u.uHot, S.hot); gl.uniform1f(u.uHotAmt, S.hotAmt); gl.uniform1f(u.uFocus, S.focus); gl.uniform1f(u.uFocusAmt, S.focusAmt);
    gl.uniform4f(u.uSpot, drone.x, drone.y, 11, opts.drone ? drone.on : 0);
    for (const m of S.scene.meshes) { gl.uniform1f(u.uMapped, m.mapped ? 1 : 0); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.i, m.type, 0); }

    if (S.scene.around) {
      const m = S.scene.around;
      gl.enable(gl.BLEND); gl.uniform1f(u.uQ, AROUND_Q); gl.uniform1f(u.uExt, max(0.005, smooth(0.05, 0.6, S.grow))); gl.uniform1f(u.uFar, clamp(cam.d * 0.95, 150, 290)); gl.uniform1f(u.uMapped, 0); gl.uniform1f(u.uHotAmt, 0);
      gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.i, m.type, 0);
      gl.uniform1f(u.uExt, 0); gl.uniform1f(u.uQ, M.q); gl.disable(gl.BLEND);
    }

    const shades = [], on = smooth(0.84, 1, S.grow);
    if (on > 0.01) {
      gl.uniform1f(u.uGrow, 1); gl.uniform1f(u.uMapped, 0); gl.uniform1f(u.uHotAmt, 0); gl.uniform1f(u.uCarry, 1); gl.uniform1f(u.uQ, parts.q);
      const put = (key, mat, sh) => { const m = parts[key]; if (on < 1) for (let i = 0; i < 12; i++) mat[i] *= on; gl.uniformMatrix4fv(u.uModel, false, mat); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.i, m.type, 0); if (sh) shades.push(sh); };
      for (const f of S.scene.cast) f(S.time, put, S);
      if (opts.drone) {
        gl.uniform1f(u.uFocusAmt, 0); gl.uniform4f(u.uSpot, 0, 0, 1, 0);
        const fx = drone.vx * cos(drone.yaw) + drone.vy * sin(drone.yaw), sd = -drone.vx * sin(drone.yaw) + drone.vy * cos(drone.yaw), a = -clamp(fx * 0.012, -0.4, 0.4), b = -clamp(sd * 0.012, -0.4, 0.4), D = 2.1;
        const m0 = model(drone.x, drone.y, drone.z, drone.yaw, a, b, D); put("drone", m0.slice());
        for (const q of [[1.35, 1.2], [1.35, -1.2], [-1.35, 1.2], [-1.35, -1.2]]) { const h = model(q[0], q[1], 0.34, S.time * 31 * (q[0] * q[1] > 0 ? 1 : -1)); put("helice", mul(m0, h)); }
      }
    }
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (shades.length || opts.drone) {
      common(pSh); gl.bindVertexArray(emptyVao); const k = on * (0.5 - 0.2 * S.night);
      for (const s of shades) blob(s[0] + 0.25, s[1] + 0.2, s[2], s[3], s[4], s[5], 0, 0, 0, k);
    }
    common(pPts); gl.uniform1f(pPts.u.uH, canvas.height / 2 / tan(FOV / 2));
    gl.bindVertexArray(S.scene.pts.vao); gl.drawArrays(gl.POINTS, 0, S.scene.pts.n);
    gl.depthMask(true); gl.bindVertexArray(null);
  }
  const toward = (n, to, step) => { S[n] += clamp(to - S[n], -step, step); };
  function tick(now) {
    raf = 0;
    if (!running) return;
    raf = requestAnimationFrame(tick);
    const ms = now - lastT, dt = min(0.05, ms / 1000 || 0.016);
    lastT = now;
    // qualidade se ajusta à máquina: se engasgar, baixa a resolução, nunca trava
    if (ms < 250 && !document.hidden) {
      if (ms > 26) { if (++slow > 24 && dpr > 0.75) { dpr = max(0.75, dpr - 0.25); slow = 0; resize(); } } else if (slow > 0) slow -= 0.5;
    }
    step(dt);
  }
  function step(dt) {
    S.time += dt;
    const sp = reduce ? 99 : 1;
    if (S.wanted) {                      // desmonta a atual e monta a próxima
      if (S.scene) toward("grow", 0, dt * 1.9 * sp);
      if ((!S.scene || S.grow <= 0) && S.wanted.ready) {
        const first = !S.scene, w = S.wanted;
        S.scene = w.ready; S.wanted = null; S.grow = 0; S.focusAmt = S.hotAmt = 0; S.job = 1; poi = -1; S.zoom = 1;
        user.az = user.el = user.vaz = user.vel = 0;
        S.moodAsk = !!w.night; S.night = S.nightTo = w.night ? 1 : 0;
        aim();
        if (first || !reduce) Object.assign(cam, goal, { az: goal.az - (reduce ? 0 : 0.95), el: goal.el + (reduce ? 0 : 0.1) });
        if (opts.onState) opts.onState("montando", w.name);
        w.built = true; S.building = w;
      }
    } else if (S.scene) {
      const was = S.grow; toward("grow", 1, (dt * sp) / 1.9);
      if (was < 1 && S.grow >= 1 && S.building) { const w = S.building; S.building = null; if (opts.onState) opts.onState("pronta", w.name); w.done(); }
    }
    if (!S.scene) return;
    toward("night", S.nightTo, (dt * sp) / 1.3); toward("job", 1, dt / 5);
    if (opts.onHover) { const k = pick(); if (k !== S.hover) { S.hover = k; opts.onHover(k); } if (k) S.hot = k; toward("hotAmt", k && k - 1 !== poi ? 1 : 0, dt * 5); }
    if (poi >= 0) S.focus = poi + 1;
    toward("focusAmt", poi >= 0 ? 0.62 : 0, dt * 1.6 * sp); drone.on += ((S.grow > 0.95 ? 1 : 0) - drone.on) * min(1, dt * 3);
    camera(dt); flyDrone(dt); draw();
  }
  const play = () => { const go = visible && !document.hidden; if (go && !running) { running = true; lastT = performance.now(); raf = requestAnimationFrame(tick); } else if (!go) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; } };

  /* ---------- ponteiro ---------- */
  const at = (e) => { const r = mount.getBoundingClientRect(); pt.x = e.clientX - r.left; pt.y = e.clientY - r.top; pt.nx = (pt.x / W) * 2 - 1; pt.ny = (pt.y / H) * 2 - 1; };
  const touches = new Map();
  if (opts.parallax) window.addEventListener("pointermove", (e) => { if (visible && e.pointerType === "mouse") at(e); }, { passive: true });
  if (opts.drag) {
    let px = 0, py = 0, pinch = 0;
    mount.addEventListener("pointermove", (e) => {
      at(e); pt.in = e.pointerType === "mouse" || pt.drag;
      if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) { const [a, b] = [...touches.values()], q = hypot(a[0] - b[0], a[1] - b[1]); if (pinch) S.zoom = clamp(S.zoom * (pinch / q), 0.4, 1.35); pinch = q; return; }
      if (!pt.drag) return;
      const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY; pt.moved += abs(dx) + abs(dy);
      if (pt.moved > 5) { if (!pt.told) { pt.told = true; if (opts.onDrag) opts.onDrag(true); } user.az -= dx * 0.0062; user.el += dy * 0.0045; user.vaz = -dx * 0.16; user.vel = dy * 0.07; }
    });
    mount.addEventListener("pointerdown", (e) => { if (e.button) return; at(e); touches.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; pt.drag = true; pt.told = false; pt.moved = 0; px = e.clientX; py = e.clientY; user.vaz = user.vel = 0; if (e.pointerType === "mouse") mount.setPointerCapture(e.pointerId); });
    const up = (e) => {
      touches.delete(e.pointerId); if (!pt.drag) return;
      const click = pt.moved <= 5 && e.type === "pointerup"; pt.drag = false;
      if (pt.told && opts.onDrag) opts.onDrag(false);
      if (reduce) user.vaz = user.vel = 0;
      if (click && opts.onPick) { pt.in = true; const k = pick(); pt.in = e.pointerType === "mouse"; if (k) opts.onPick(k - 1); }
      if (e.pointerType !== "mouse") pt.in = false;
    };
    mount.addEventListener("pointerup", up); mount.addEventListener("pointercancel", up);
    mount.addEventListener("pointerleave", () => { pt.in = false; });
    mount.addEventListener("dblclick", () => { S.zoom = S.zoom < 0.9 ? 1 : 0.62; });
  }
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); running = false; visible = false; canvas.remove(); if (opts.onState) opts.onState("perdida"); });

  mount.appendChild(canvas);
  dpr = 9; resize();
  new ResizeObserver(resize).observe(mount);
  new IntersectionObserver((en) => { visible = en[en.length - 1].isIntersecting; play(); }, { rootMargin: "60px" }).observe(mount);
  document.addEventListener("visibilitychange", play);

  return {
    canvas, state: S,
    prepare,
    /** troca de maquete; resolve quando ela termina de se montar */
    show(name, o = {}) {
      return new Promise((done) => {
        const w = { name, night: o.night, done };
        S.wanted = w;
        prepare(name, o.night).then((s) => { w.ready = s; }).catch(() => { if (S.wanted === w) { S.wanted = null; if (opts.onState) opts.onState("erro", name); } });
      });
    },
    focus(k) { poi = k; user.az = user.el = user.vaz = user.vel = 0; S.zoom = 1; if (S.scene && S.scene.maq.name === "mat" && k === 0) S.job = reduce ? 1 : 0; aim(); },
    night(on) { S.moodAsk = !!on; const s = S.scene, go = () => { if (S.moodAsk === !!on) S.nightTo = on ? 1 : 0; }; return s ? lit(s, on).then(go, () => {}) : Promise.resolve(go()); },
    /** deixa a outra luz (dia ou noite) pronta para o botão responder na hora */
    both() { const s = S.scene; if (s) { lit(s, true).catch(() => {}); lit(s, false).catch(() => {}); } },
    spin(on) { S.spin = on; },
    zoom(f) { S.zoom = clamp(S.zoom * f, 0.4, 1.35); },
    recenter() { user.az = user.el = user.vaz = user.vel = 0; S.zoom = 1; aim(); },
    pointer: pt,
    /** usado para gerar as imagens e nos testes: avança o tempo na mão e desenha */
    still(sec, n = 1) { running = false; visible = false; if (raf) cancelAnimationFrame(raf); raf = 0; for (let i = 0; i < n; i++) step(sec / n); gl.finish(); }
  };
}
