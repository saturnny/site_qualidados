/* ==========================================================================
   Qualidados — missão drone
   Cena 3D com luz de dia: a sede em Salvador (orla, morros e casario do Rio
   Vermelho) e os locais de contratos (Camaçari, Refinaria de Mataripe, FPSO P-58
   e CBMM). Ao escolher um destino (evento "qd:drone-dest", disparado por main.js),
   o drone sobe e voa até lá. Cada destino tem pontos de interesse (POIS, evento
   "qd:drone-poi"): a câmera se aproxima e orbita o ponto escolhido.
   Cenas ilustrativas: não representam as plantas reais.
   Desempenho: resolução adaptativa e sombras recalculadas só ao trocar de destino.
   ========================================================================== */
import * as THREE from "three";

const root = document.querySelector("[data-drone]");
const state = (window.QDDrone = window.QDDrone || { dest: 0 });

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    // Sem aceleração gráfica o 3D travaria a página: fica a foto de cada destino (force: só para depuração)
    const o = { failIfMajorPerformanceCaveat: !state.force };
const gl = window.WebGLRenderingContext && (c.getContext("webgl2", o) || c.getContext("webgl", o));
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    return !!state.force || !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch (e) {
    return false;
  }
}

if (root) {
  if (!hasWebGL()) root.classList.add("no-webgl");
  else if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((en) => {
      if (en[0].isIntersecting) { io.disconnect(); build(); }
    }, { rootMargin: "1400px 0px" });
    io.observe(root);
  } else build();
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function build() {
  const stage = root.querySelector(".drone__stage");
  const reduce = document.documentElement.classList.contains("motion-reduced");
  const small = window.innerWidth < 768;
  const lite = small || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;

  let seed = 20260922;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const rand = (a, b) => a + rnd() * (b - a);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  /* ---------- Renderer, cena, câmera ---------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  // Resolução adaptativa: começa no teto e cai se o quadro ficar lento
  const DPR_MAX = Math.min(small ? 1.25 : 1.5, window.devicePixelRatio || 1);
  let dpr = DPR_MAX;
  renderer.setPixelRatio(dpr);
  renderer.debug.checkShaderErrors = false; // a checagem trava a página enquanto a placa compila
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = small ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // cena estática: sombras só quando o destino muda
  renderer.domElement.className = "drone__canvas";
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 5, 40000);

  // Luz de dia, céu azul e névoa atmosférica leve (referência: vista aérea real de Salvador)
  const HAZE = new THREE.Color("#d3d3d0");
  const FOG_NEAR = 450, FOG_FAR = 8200;
  scene.fog = new THREE.Fog(HAZE, FOG_NEAR, FOG_FAR);
  const SUN_DIR = V(-0.74, 0.46, 0.5).normalize(); // fim de tarde: ~27° de elevação, sombras longas
  const ZENITH = new THREE.Color("#1f5cab");
  const HORIZON = new THREE.Color("#b9d0e6");

  const qdTime = { value: 0 };

  /* ---------- Texturas procedurais (geradas aqui, sem download) ----------
     surfTex: R mancha suave · G escorridos verticais · B trincas · A grão fino
     waveTex: normais de ondulação para o mar */
  const surfTex = (() => {
    const S = small ? 256 : 512, data = new Uint8Array(S * S * 4);
    const lattice = (px, py) => { const a = new Float32Array(px * py); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
    const layer = (px, py) => {
      const g = lattice(px, py);
      return (x, y) => {
        const fx = (x / S) * px, fy = (y / S) * py, ix = Math.floor(fx), iy = Math.floor(fy);
        let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const x1 = (ix + 1) % px, y1 = (iy + 1) % py;
        const a = g[iy * px + ix], b = g[iy * px + x1], c = g[y1 * px + ix], d = g[y1 * px + x1];
        return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
      };
    };
    const soft = [4, 8, 16, 32, 64].map((k) => layer(k, k)), streak = [[24, 2], [64, 4], [128, 6]].map(([a, b]) => layer(a, b));
    const crack = [layer(6, 6), layer(14, 14), layer(40, 40)], grain = layer(S / 4, S / 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let r = 0, w = 0.5;
      for (const f of soft) { r += f(x, y) * w; w *= 0.5; }
      const g = streak[0](x, y) * 0.5 + streak[1](x, y) * 0.32 + streak[2](x, y) * 0.18;
      const c = crack[0](x, y) * 0.55 + crack[1](x, y) * 0.3 + crack[2](x, y) * 0.15;
      const i = (y * S + x) * 4;
      data[i] = Math.min(255, r * 263); data[i + 1] = g * 255;
      data[i + 2] = Math.pow(1 - Math.min(1, Math.abs(c - 0.5) * 9), 3) * 255;
      data[i + 3] = (grain(x, y) * 0.55 + rnd() * 0.45) * 255;
    }
    const tx = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.generateMipmaps = true; tx.anisotropy = 8; tx.needsUpdate = true;
    return tx;
  })();
  const waveTex = (() => {
    const S = surfTex.image.width, src = surfTex.image.data, data = new Uint8Array(S * S * 4);
    const h = (x, y) => { const i = (((y + S) % S) * S + ((x + S) % S)) * 4; return src[i] / 255; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      data[i] = Math.max(0, Math.min(255, 128 + (h(x - 1, y) - h(x + 1, y)) * 1500)); data[i + 1] = Math.max(0, Math.min(255, 128 + (h(x, y - 1) - h(x, y + 1)) * 1500));
      data[i + 2] = 255; data[i + 3] = 255;
    }
    const tx = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.generateMipmaps = true; tx.anisotropy = 8; tx.needsUpdate = true;
    return tx;
  })();

  /* ---------- Céu + mapa de ambiente para reflexos ---------- */
  const skyVS = "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
  const skyFS = `
    uniform vec3 uSunDir, uZenith, uHorizon, uHaze, uGround; uniform sampler2D tD; uniform float uTime, uClouds; varying vec3 vDir;
    void main(){
      vec3 d = normalize(vDir);
      float h = max(d.y, 0.0);
      vec3 col = mix(uHorizon, uZenith, pow(h, 0.42));
      col = mix(uHaze, col, smoothstep(0.0, 0.07, h));
      float s = max(dot(d, uSunDir), 0.0);
      col += vec3(1.0, 0.8, 0.55) * pow(s, 6.0) * 0.32;
      // Nuvens procedurais numa camada alta, iluminadas pelo lado do sol
      if (uClouds > 0.5 && d.y > 0.012) {
        vec2 cp = d.xz / (d.y + 0.16) * vec2(0.075, 0.11) + uTime * 0.0004; cp += (texture2D(tD, cp * 1.7).rg - 0.5) * 0.05;
        vec2 off = normalize(uSunDir.xz) * 0.012;
        float a = texture2D(tD, cp).r * 0.62 + texture2D(tD, cp * 3.1 + 0.3).r * 0.27 + texture2D(tD, cp * 9.0).r * 0.11;
        float b = texture2D(tD, cp + off).r * 0.62 + texture2D(tD, (cp + off) * 3.1 + 0.3).r * 0.27 + texture2D(tD, cp * 9.0).r * 0.11;
        float dens = smoothstep(0.47, 0.78, a) * smoothstep(0.03, 0.26, d.y);
        vec3 lit = mix(vec3(0.62, 0.66, 0.74), vec3(1.25, 1.16, 1.02), clamp(0.55 + (a - b) * 6.0, 0.0, 1.0));
        col = mix(col, lit, dens * 0.88);
      }
      col += vec3(1.0, 0.97, 0.9) * pow(s, 64.0) * 0.6;
      col += vec3(1.0, 0.98, 0.94) * smoothstep(0.9993, 0.9997, s) * 7.0;
      if (d.y < 0.0) col = uGround;
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  const skyUniforms = (env) => ({ tD: { value: surfTex }, uTime: qdTime, uClouds: { value: env ? 0 : 1 }, uGround: { value: env ? new THREE.Color(0.15, 0.13, 0.105) : HAZE }, uSunDir: { value: SUN_DIR }, uZenith: { value: ZENITH }, uHorizon: { value: HORIZON }, uHaze: { value: HAZE } });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 16), new THREE.ShaderMaterial({ uniforms: skyUniforms(), vertexShader: skyVS, fragmentShader: skyFS, side: THREE.BackSide, depthWrite: false, fog: false }));
  sky.renderOrder = -1;
  scene.add(sky);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({ uniforms: skyUniforms(true), vertexShader: skyVS, fragmentShader: skyFS, side: THREE.BackSide, depthWrite: false })));
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;

  /* ---------- Sol (~27° de elevação), com sombras ---------- */
  scene.add(new THREE.HemisphereLight(0xe8e6e0, 0x8a6e50, 0.3));
  const sun = new THREE.DirectionalLight(0xffdcb0, 4.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 2048 : 4096, small ? 2048 : 4096);
  sun.shadow.radius = 2;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.8;
  scene.add(sun, sun.target);
  function aimSun(center, size) {
    const sc = sun.shadow.camera;
    sc.left = -size; sc.right = size; sc.top = size; sc.bottom = -size;
    sc.near = 10; sc.far = 5000;
    sc.updateProjectionMatrix();
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(SUN_DIR, 2000);
    sun.target.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true;
  }

  /* ---------- Destinos ---------- */
  const SITES = [
    { key: "SSA", name: "Sede · Salvador", label: "ALVO · ED. QUALIDADOS EMPRESARIAL", center: V(0, 0, 0), r: 132, h: 54, lookY: 10, hero: 1.18, shadow: 380, box: [[-24, 24], [0, 26], [-16, 20]], lat: -13.0112, lon: -38.4905 },
    { key: "CAM", name: "Polo de Camaçari", label: "ALVO · POLO PETROQUÍMICO DE CAMAÇARI", center: V(2400, 0, -3600), r: 500, h: 172, lookY: 26, hero: 2.3, shadow: 520, box: [[-330, 330], [0, 80], [-230, 230]], lat: -12.672, lon: -38.302 },
    { key: "MAT", name: "Refinaria de Mataripe", label: "ALVO · REFINARIA DE MATARIPE", center: V(-2350, 0, -3180), r: 800, h: 232, lookY: -30, hero: 1.72, shadow: 560, box: [[-360, 360], [0, 110], [-250, 250]], lat: -12.716, lon: -38.572 },
    { key: "P58", name: "Plataforma P-58", label: "ALVO · FPSO P-58 · PETROBRAS", center: V(1800, 0, 5200), r: 330, h: 92, lookY: 24, hero: 0.55, shadow: 320, box: [[-158, 158], [-2, 64], [-30, 30]], lat: -21.21, lon: -40.05 },
    { key: "ARX", name: "CBMM · Araxá", label: "ALVO · CBMM · ARAXÁ", center: V(-7000, 0, 1800), r: 760, h: 300, lookY: -30, hero: 1.95, shadow: 700, box: [[-600, 420], [-140, 60], [-400, 400]], lat: -19.66, lon: -46.94 }
  ];
  // Pontos de interesse de cada destino (mesma ordem dos botões [data-poi] no HTML).
  // p: posição relativa ao centro do destino · a: ângulo da câmera · r: distância · h: altura
  const POIS = [
    [{ p: [0, 13, 10], a: 1.3, r: 74, h: 30 }, { p: [70, 26, -190], a: 1.75, r: 250, h: 92 }, { p: [-70, 6, 62], a: 0.42, r: 150, h: 34 }],
    [{ p: [150, 40, -60], a: 2.1, r: 190, h: 74 }, { p: [-206, 14, -128], a: 2.5, r: 180, h: 66 }, { p: [-150, 18, 118], a: 2.0, r: 165, h: 52 }],
    [{ p: [110, 44, 80], a: 1.05, r: 190, h: 72 }, { p: [-190, 14, -118], a: 2.3, r: 250, h: 92 }, { p: [-86, 16, 560], a: 0.5, r: 230, h: 66 }],
    [{ p: [10, 30, 0], a: 0.95, r: 150, h: 62 }, { p: [-134, 46, 0], a: 2.35, r: 120, h: 72 }, { p: [160, 74, 0], a: 0.7, r: 190, h: 78 }],
    [{ p: [-250, -60, 0], a: 1.5, r: 430, h: 190 }, { p: [390, 22, 0], a: 1.8, r: 300, h: 110 }, { p: [330, 40, 130], a: 2.6, r: 190, h: 74 }]
  ];
  const BAY = { x: -2300, z: -1300, rx: 700, rz: 1500 };
  const PIT = { x: -7250, z: 1800, r: 380 };

  /* ---------- Materiais e geometrias base ---------- */
  const std = (color, rough = 0.8, metal = 0, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra));
  /* Superfícies: cor, rugosidade e relevo procedurais em coordenadas do mundo.
     Cada tipo (kind) tem o seu desgaste; tudo some com a distância para não cintilar. */
  const SURF_VS = `
    vQL = transformed; vQO = objectNormal;
    mat4 qm = modelMatrix;
    #ifdef USE_INSTANCING
      qm = modelMatrix * instanceMatrix;
    #endif
    vQS = vec3(length(qm[0].xyz), length(qm[1].xyz), length(qm[2].xyz));
    vQL *= vQS;
    vQW = (qm * vec4(transformed, 1.0)).xyz;
    vQN = normalize(mat3(qm) * (objectNormal / max(vQS * vQS, vec3(1e-5))));
    vQH = fract(sin(dot(qm[3].xz, vec2(12.9898, 78.233))) * 43758.5453);`;
  const SURF_VARY = "varying vec3 vQW, vQN, vQL, vQO, vQS; flat varying float vQH;"; // vQH constante por prédio
  const SURF_FN = `
    uniform sampler2D tD; float qHgt = 0.0; float qRgh = 0.0; float qFade = 1.0;
    float qHash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    float qLine(float x, float per, float w){ float d = abs(fract(x / per + 0.5) - 0.5) * per; float f = max(fwidth(x), 1e-4); return (1.0 - smoothstep(w, w + f, d)) * clamp(per / (f * 4.0), 0.0, 1.0) * min(1.0, w * 2.0 / f + 0.15); }
    // Coordenada da superfície: planta (faces horizontais), fachada ou cilindro desenrolado
    vec2 qUV(){
      vec3 a = abs(vQN);
      if (a.y > 0.7) return vQW.xz;
      #ifdef Q_CYL
        float R = max(vQS.x, 0.2); float u1 = atan(vQO.z, vQO.x), u2 = atan(-vQO.z, -vQO.x);
        return vec2((fwidth(u1) < fwidth(u2) + 1e-4 ? u1 : u2 + 3.14159) * R, vQW.y);
      #else
        return a.x > a.z ? vQW.zy : vQW.xy;
      #endif
    }`;
  const KINDS = {
    glass: `vec2 pc = floor(vec2(uv.x / 2.0, vQL.y / 3.5 + vQW.y * 0.2)); float ph = qHash(vec3(pc, 3.0)); vec4 s1 = texture2D(tD, uv * 0.06);
      c *= 0.55 + ph * 0.75; c = mix(c, vec3(0.32, 0.29, 0.24), step(0.8, ph) * 0.28); qRgh = ph * 0.05 + s1.r * 0.03; qHgt = s1.r * 0.05;`,
    earth: `vec4 s1 = texture2D(tD, uv * 0.013), s2 = texture2D(tD, uv * 0.11); vec4 s3 = texture2D(tD, vec2(uv.x * 0.012, vQW.y * 0.09));
      c *= 0.62 + s1.r * 0.5 + (s2.r - 0.5) * 0.5; c *= 0.78 + s3.g * 0.44; c *= 1.0 - s2.b * 0.22; c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.62) * vec3(1.0, 0.98, 0.94); qHgt = s2.r * 0.5;`,
    corr: `vec4 s1 = texture2D(tD, uv * vec2(0.04, 0.015)); float rib = 0.5 + 0.5 * cos((abs(vQN.y) > 0.3 ? vQL.z : uv.x) * 6.2831 / 1.1); float vis = clamp(1.1 / (fwidth(uv.x) + fwidth(uv.y)) * 0.18, 0.0, 1.0);
      c *= 0.8 + s1.r * 0.34; c *= 1.0 - (1.0 - rib) * 0.22 * vis; c = mix(c, vec3(0.2, 0.09, 0.045), smoothstep(0.58, 0.85, s1.g) * 0.4); qHgt = rib * 0.05 * vis;`,
    concrete: `vec4 s1 = texture2D(tD, uv * 0.011), s2 = texture2D(tD, uv * 0.093), s3 = texture2D(tD, uv * 0.6);
      float jt = max(qLine(uv.x, 9.0, 0.05), qLine(uv.y, 9.0, 0.05));
      c *= 0.72 + s1.r * 0.42 + (s2.r - 0.5) * 0.34; c *= 1.0 - s2.b * 0.16; c *= 0.9 + s3.a * 0.2; c = mix(c, c * 0.5, jt * 0.32);
      qHgt = s3.a * 0.02 - jt * 0.05 - s2.b * 0.02; qRgh = (s2.r - 0.5) * 0.3;`,
    asphalt: `vec4 s1 = texture2D(tD, uv * 0.017), s2 = texture2D(tD, uv * 0.12), s3 = texture2D(tD, uv * 1.1);
      c *= 0.62 + s1.r * 0.72; c = mix(c, c * 0.55, s2.b * 0.55); c += (s3.a - 0.5) * 0.035; c = mix(c, vec3(0.012), smoothstep(0.62, 0.72, s1.g) * 0.35);
      qHgt = s3.a * 0.02; qRgh = (s1.r - 0.5) * 0.35;`,
    tank: `vec4 s1 = texture2D(tD, uv * vec2(0.03, 0.012)), s2 = texture2D(tD, uv * 0.17);
      float side = step(abs(vQN.y), 0.5); float seam = max(qLine(uv.y, 2.4, 0.035), qLine(uv.x + floor(uv.y / 2.4) * 3.1, 7.4, 0.03)) * side;
      float top = smoothstep(0.35, 1.0, fract(vQL.y / max(vQS.y, 0.1) * 0.999));
      float run = smoothstep(0.5, 0.78, s1.g) * mix(0.35, 1.0, top) * side;
      c *= 0.86 + s2.r * 0.24; c = mix(c, vec3(0.2, 0.085, 0.035), run * 0.5); c *= 1.0 - seam * 0.3;
      c = mix(c, vec3(0.24, 0.19, 0.14), (1.0 - smoothstep(0.0, 2.2, vQW.y)) * 0.35 * side);
      qHgt = seam * 0.03 + s2.r * 0.02; qRgh = run * 0.3 + (s2.r - 0.5) * 0.25;`,
    steel: `vec4 s1 = texture2D(tD, uv * vec2(0.06, 0.02)), s2 = texture2D(tD, uv * 0.3);
      float seam = qLine(uv.y, 3.2, 0.03); c *= 0.78 + s1.r * 0.42; c = mix(c, vec3(0.17, 0.08, 0.04), smoothstep(0.58, 0.86, s1.g) * 0.4); c *= 1.0 - seam * 0.28;
      qHgt = seam * 0.02 + s2.r * 0.015; qRgh = (s1.r - 0.45) * 0.45;`,
    paint: `vec4 s1 = texture2D(tD, uv * vec2(0.05, 0.02)), s2 = texture2D(tD, uv * 0.33);
      c *= 0.84 + s1.r * 0.3; c = mix(c, vec3(0.13, 0.06, 0.035), smoothstep(0.6, 0.85, s1.g) * 0.38); c *= 0.94 + s2.a * 0.12;
      qHgt = s2.r * 0.02; qRgh = (s1.r - 0.45) * 0.4;`,
    tile: `vec4 s1 = texture2D(tD, vQW.xz * 0.05), s2 = texture2D(tD, vQW.xz * 0.5);
      float r = qLine(vQL.z, 0.42, 0.07); float rw = qLine(vQL.y, 0.3, 0.03);
      c *= 0.62 + s1.r * 0.62; c *= 0.86 + qHash(floor(vQL * vec3(3.0, 0.0, 2.4)) + vQH) * 0.24; c = mix(c, vec3(0.05, 0.05, 0.035), smoothstep(0.55, 0.8, s1.r) * 0.35); c *= 1.0 - r * 0.42 - rw * 0.2;
      qHgt = -r * 0.09;`,
    sand: `vec4 s1 = texture2D(tD, uv * 0.012), s2 = texture2D(tD, uv * vec2(0.05, 0.12)), s3 = texture2D(tD, uv * 0.8);
      c *= 0.8 + s1.r * 0.26 + (s2.r - 0.5) * 0.24; c *= 0.93 + s3.a * 0.14; float wet = smoothstep(0.62, 0.9, vQUv.y + (s1.r - 0.5) * 0.24);
      c = mix(c, c * vec3(0.42, 0.4, 0.4), wet); qHgt = (s2.r * 0.25 + s3.a * 0.03) * (1.0 - wet); qRgh = -wet * 0.72;`,
    leaf: `vec4 s1 = texture2D(tD, uv * 0.35), s2 = texture2D(tD, uv * 1.3);
      float under = clamp(vQO.y * 0.5 + 0.55, 0.0, 1.0); c *= mix(0.32, 1.12, under); c *= 0.55 + s2.a * 0.95; c = mix(c, c * vec3(1.5, 1.25, 0.6), smoothstep(0.45, 0.75, s1.r) * 0.4); c *= 0.8 + vQH * 0.4;
      qHgt = s2.a * 0.22 + s1.r * 0.3;`
  };
  const BUMP = `
    { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
      float dt = dot(sx, r1); vec2 dh = vec2(dFdx(qHgt), dFdy(qHgt)) * qFade;
      vec3 bn = abs(dt) * normal - sign(dt) * (dh.x * r1 + dh.y * r2);
      if (dot(bn, bn) > 1e-12) normal = normalize(bn); }`;
  function surf(m, kind, cyl) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.tD = { value: surfTex };
      const sand = kind === "sand" ? "varying vec2 vQUv;" : "";
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${SURF_VARY}${sand}`)
        .replace("#include <project_vertex>", `#include <project_vertex>\n{${SURF_VS}${sand ? "vQUv = uv;" : ""}}`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\n${cyl ? "#define Q_CYL" : ""}\n${SURF_VARY}${sand}${SURF_FN}`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          { vec2 uv = qUV(); vec3 c = diffuseColor.rgb; ${KINDS[kind]}
            qFade = 1.0 - smoothstep(180.0, 700.0, length(vViewPosition)); diffuseColor.rgb = max(c, vec3(0.0)); }`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + qRgh, 0.05, 1.0);")
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${BUMP}`);
    };
    m.customProgramCacheKey = () => `qd-${kind}-${cyl ? 1 : 0}`;
    return m;
  }
  const M = {
    concrete: std(0xa29d94, 0.95), asphalt: std(0x3a3a3d, 0.92), tank: std(0xffffff, 0.55, 0.15), white: std(0xece9e2, 0.6, 0.05),
    steel: std(0xffffff, 0.38, 0.75), steelDark: std(0x6c7075, 0.5, 0.7), red: std(0xb8262e, 0.55, 0.1), stackMat: std(0xcdc9c1, 0.8),
    alu: std(0xc9ccd0, 0.35, 0.85), roof: std(0x6a6662, 0.9), tankBlue: std(0x3b7bbd, 0.45, 0.1), sand: std(0xd9c39c, 1), sidewalk: std(0xbab2a5, 0.9),
    glass: std(0x2b4a57, 0.06, 0.92, { envMapIntensity: 1.3 }), glassWarm: std(0x3b4a4f, 0.08, 0.85, { emissive: 0xffc98a, emissiveIntensity: 0.18, envMapIntensity: 1.2 }),
    slab: std(0xe9e5de, 0.7), hull: std(0x7c2127, 0.6, 0.25), deck: std(0x8a8d90, 0.8, 0.3), mod: std(0xffffff, 0.6, 0.4), yellow: std(0xd9a21c, 0.55, 0.2),
    earth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide }), ore: std(0x5e2e22, 1),
    crown: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), trunk: std(0x5a4431, 1), car: std(0xffffff, 0.35, 0.6)
  };
  M.concrete.color.set(0xb0aa9f); M.car.vertexColors = true;
  M.rock = std(0xffffff, 0.95); M.corr = std(0xffffff, 0.6, 0.3); M.corrRoof = std(0x8fa3ad, 0.5, 0.5); M.ground = std(0xffffff, 1);
  [["concrete", "concrete"], ["sidewalk", "concrete"], ["slab", "concrete"], ["roof", "concrete"], ["stackMat", "tank", 1], ["asphalt", "asphalt"], ["tank", "tank", 1], ["white", "paint"], ["steel", "steel", 1], ["steelDark", "paint"], ["red", "paint"],
    ["hull", "paint"], ["deck", "concrete"], ["mod", "paint"], ["yellow", "paint"], ["ore", "earth"], ["earth", "earth"], ["rock", "earth"], ["corr", "corr"], ["corrRoof", "corr"], ["ground", "concrete"], ["glass", "glass"], ["glassWarm", "glass"], ["sand", "sand"], ["crown", "leaf"]].forEach(([k, kind, cyl]) => surf(M[k], kind, cyl));
  const BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 28).translate(0, 0.5, 0);
  const CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0);
  const SPH = new THREE.SphereGeometry(1, 28, 18);
  const DOME = new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const TOR = new THREE.TorusGeometry(1, 0.05, 5, 28).rotateX(Math.PI / 2);
  const CONE = new THREE.ConeGeometry(1, 1, 18).translate(0, 0.5, 0);
  // Junta geometrias simples numa só (posição, normal e cor por vértice)
  function merge(parts) {
    const pos = [], nor = [], cl = [], c = new THREE.Color();
    parts.forEach(([g0, hex]) => {
      const g = g0.index ? g0.toNonIndexed() : g0, n = g.attributes.position.count;
      c.set(hex === undefined ? 0xffffff : hex);
      for (let i = 0; i < n * 3; i++) { pos.push(g.attributes.position.array[i]); nor.push(g.attributes.normal.array[i]); }
      for (let i = 0; i < n; i++) cl.push(c.r, c.g, c.b);
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(cl, 3));
    return out;
  }
  // Esfera irregular: base das copas de árvore e das pedras
  const lump = (r, x, y, z, amp, det = 1) => {
    const g = new THREE.IcosahedronGeometry(1, det), a = g.attributes.position, v = V();
    const ph = rand(0, 9);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i);
      const k = 1 + amp * (Math.sin(v.x * 4.1 + ph) * Math.sin(v.y * 3.7 + ph * 2) + 0.6 * Math.sin(v.z * 6.3 + v.x * 3 + ph));
      const l = v.clone();
      v.multiplyScalar(r * k); a.setXYZ(i, v.x + x, v.y + y, v.z + z);
      g.attributes.normal.setXYZ(i, l.x, l.y, l.z);
    }
    return g;
  };
  const CROWN = merge([[lump(0.72, 0.1, 0.12, 0, 0.16)], [lump(0.55, -0.45, -0.12, 0.2, 0.18)], [lump(0.5, 0.35, -0.18, -0.4, 0.18)], [lump(0.46, 0.2, -0.1, 0.52, 0.18)]]);
  const ROCK = lump(1, 0, 0, 0, 0.2); ROCK.computeVertexNormals();
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const wheel = (x, z, r) => new THREE.CylinderGeometry(r, r, 0.14, 10).rotateZ(Math.PI / 2).scale(1, 1.3, 0.44).translate(x, r * 1.3, z);
  const CAR = (() => {
    const cabin = box(0.86, 0.36, 0.52, 0, 0.74, -0.04), a = cabin.attributes.position;
    for (let i = 0; i < a.count; i++) if (a.getY(i) > 0.8) { a.setX(i, a.getX(i) * 0.82); a.setZ(i, a.getZ(i) * 0.68 - 0.02); }
    cabin.computeVertexNormals();
    return merge([[box(1, 0.4, 1, 0, 0.38, 0)], [box(0.94, 0.06, 0.92, 0, 0.6, 0)], [cabin, 0x0c1216], [box(0.72, 0.04, 0.36, 0, 0.93, -0.05)],
      [box(0.8, 0.09, 0.02, 0, 0.46, 0.5), 0xfff4d8], [box(0.86, 0.08, 0.02, 0, 0.48, -0.5), 0x8a0f12],
      ...[[-0.46, 0.3], [0.46, 0.3], [-0.46, -0.3], [0.46, -0.3]].map(([x, z]) => [wheel(x, z, 0.17), 0x0a0a0b])]);
  })();
  const TRUCK = merge([[box(0.8, 0.2, 0.95, 0, 0.36, 0), 0x3a3a3c], [box(0.95, 0.4, 0.62, 0, 0.68, -0.16)], [box(0.8, 0.06, 0.5, 0, 0.9, -0.16), 0x4a2016], [box(0.9, 0.1, 0.3, 0, 0.93, 0.28)], [box(0.5, 0.34, 0.2, -0.16, 0.66, 0.36)], [box(0.44, 0.14, 0.02, -0.16, 0.72, 0.47), 0x0c1216],
    ...[[-0.42, 0.3], [0.42, 0.3], [-0.42, -0.3], [0.42, -0.3]].map(([x, z]) => [wheel(x, z, 0.22), 0x0a0a0b])]);
  // Copa de palmeira: folhas curvas que saem do centro e caem nas pontas
  const PALM = (() => {
    const pos = [], idx = [], uv = [], LV = 7, FR = 16;
    for (let k = 0; k < FR; k++) {
      const a = (k / FR) * Math.PI * 2 + rand(-0.12, 0.12), ca = Math.cos(a), sa = Math.sin(a), up = [0.42, 0.12, 0.28][k % 3], len = rand(0.88, 1.08);
      for (let j = 0; j <= LV; j++) {
        const q = j / LV, u = q * len, w = 0.2 * Math.sin(Math.PI * (0.12 + q * 0.86)), y = up * Math.sin(q * 2.3) * 1.6 - q * q * 0.95;
        const b = pos.length / 3;
        pos.push(ca * u - sa * w, y - w * 0.55, sa * u + ca * w, ca * u, y, sa * u, ca * u + sa * w, y - w * 0.55, sa * u - ca * w);
        uv.push(1, q, 0, q, 1, q);
        if (j < LV) idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  })();
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  function place(list, geo, mat, parent, opts = {}) {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      dummy.position.set(it.p[0], it.p[1], it.p[2]);
      dummy.rotation.set(...(it.r || [0, 0, 0]));
      dummy.scale.set(...(it.s || [1, 1, 1]));
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (it.c) m.setColorAt(i, col.set(it.c));
    });
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.receive !== false;
    if (m.computeBoundingSphere) m.computeBoundingSphere();
    (parent || scene).add(m);
    return m;
  }

  // Fachadas procedurais: cada prédio recebe um estilo (janelas, sacadas ou pano de vidro),
  // com caixilho, peitoril, cortinas, ar-condicionado, escorrido de chuva e laje impermeabilizada
  function windowed(base, house) {
    const m = base.clone();
    m.onBeforeCompile = (sh) => {
      sh.uniforms.tD = { value: surfTex };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${SURF_VARY}`)
        .replace("#include <project_vertex>", `#include <project_vertex>\n{${SURF_VS}}`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\n${SURF_VARY}${SURF_FN}\nfloat qPane = 0.0, qLit = 0.0, qCurt = 0.0;`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          {
            vec3 c = diffuseColor.rgb; vec2 uv = qUV(); float dist = length(vViewPosition);
            vec4 s1 = texture2D(tD, uv * vec2(0.05, 0.016) + vQH), s2 = texture2D(tD, uv * 0.21);
            if (abs(vQN.y) < 0.5) {
              bool sx = abs(vQO.x) > 0.5; float W = sx ? vQS.z : vQS.x; float side = sx ? 1.0 : 0.0;
              float lx = (sx ? vQL.z : vQL.x) + W * 0.5, top = vQS.y - vQL.y;
              float FH = ${house ? "3.0" : "3.2"}, base = ${house ? "2.5" : "3.0"};
              float yy = vQL.y - base; float fl = floor(yy / FH), fy = fract(yy / FH);
              float bay = ${house ? "3.4" : "mix(2.7, 4.2, vQH)"}; float n = max(1.0, floor(W / bay)); float cx = lx / W * n; float ci = floor(cx), fx = fract(cx); float bw = W / n;
              float h1 = qHash(vec3(ci, fl, vQH * 91.0 + side * 7.0)), h2 = qHash(vec3(fl, ci, vQH * 37.0 + side * 3.0));
              float style = ${house ? "0.0" : "vQH"};
              // meia-largura e altura do vão, conforme o estilo
              vec2 hw = style > 0.72 ? vec2(0.47, 0.36) : style > 0.38 ? vec2(0.4, 0.4) : vec2(${house ? "0.2, 0.2" : "0.3, 0.25"});
              float cy = style > 0.38 ? 0.48 : 0.55;
              vec2 q = abs(vec2(fx - 0.5, fy - cy)) - hw; vec2 qm = vec2(q.x * bw, q.y * FH);
              vec2 aa = vec2(fwidth(lx), fwidth(vQL.y)) * 0.75 + 0.004;
              float inside = (1.0 - smoothstep(-aa.x, aa.x, qm.x)) * (1.0 - smoothstep(-aa.y, aa.y, qm.y));
              float valid = step(0.0, yy) * step(${house ? "0.7" : "1.6"}, top + 0.0) * step(0.0, top - FH * 0.12);
              valid *= ${house ? "step(0.28, h1)" : "1.0"};
              float frame = inside * (1.0 - (1.0 - smoothstep(-0.09 - aa.x, -0.09 + aa.x, qm.x)) * (1.0 - smoothstep(-0.09 - aa.y, -0.09 + aa.y, qm.y)));
              float mull = (1.0 - smoothstep(0.035, 0.035 + aa.x, abs(fx - 0.5) * bw)) * inside;
              frame = max(frame, mull);
              // parede: manchas, escorridos sob o parapeito, linhas de laje
              c *= 0.84 + s2.r * 0.26; float run = smoothstep(0.52, 0.8, s1.g) * smoothstep(14.0, 0.0, top); c = mix(c, c * vec3(0.5, 0.48, 0.45), run * 0.55);
              c *= 1.0 - (1.0 - smoothstep(0.0, 2.5, vQL.y - base)) * 0.22;
              float slab = 1.0 - smoothstep(0.05, 0.05 + fwidth(yy) / FH, min(fy, 1.0 - fy)); c *= 1.0 - slab * 0.16 * step(0.0, yy);
              float det = 1.0 - smoothstep(500.0, 1500.0, dist);
              // sombra da verga e do peitoril (profundidade aparente do vão)
              float shade = (1.0 - smoothstep(0.0, 0.42, -qm.y)) * step(cy, fy);
              qPane = inside * valid * (1.0 - frame); qLit = step(0.93, h1); qCurt = step(0.62, h2) * step(fy, cy + hw.y) * step(cy - hw.y + h1 * 0.5, fy);
              vec3 pane = mix(vec3(0.022, 0.034, 0.042) * (0.6 + h1 * 0.9), vec3(0.34, 0.31, 0.26) * (0.6 + h2 * 0.5), qCurt * 0.75);
              pane *= 1.0 - shade * 0.7;
              vec3 fr = style > 0.55 ? vec3(0.09) : vec3(0.62);
              c = mix(c, fr, frame * valid * 0.85);
              // caixa de ar-condicionado sob algumas janelas
              float ac = step(0.72, h2) * step(abs(fx - 0.72) * bw, 0.42) * step(abs(fy - 0.12) * FH, 0.26) * valid * ${house ? "0.0" : "step(style, 0.72)"};
              c = mix(c, vec3(0.5, 0.5, 0.48) * (0.7 + 0.3 * step(0.1, fy)), ac * det);
              float avg = 4.0 * hw.x * hw.y * valid; float far = 1.0 - det;
              c = mix(c, pane, mix(qPane, avg * 0.6, far)); qPane *= det;
              qHgt = -inside * valid * 0.12 + ac * 0.1;
              ${house ? "" : "// térreo: vitrines e portaria\n if (yy > 0.0 && yy < 3.0) { float v = step(0.08, fx) * step(fx, 0.92) * step(0.3, yy) * step(yy, 2.5); c = mix(c, vec3(0.05, 0.055, 0.06) + 0.1 * h1, v * det); qPane = v * det; qLit = step(0.6, h1); }"}
            } else {
              // cobertura: manta, manchas de umidade e platibanda
              vec2 e = vQS.xz * 0.5 - abs(vQL.xz); float ed = min(e.x, e.y);
              vec4 r1 = texture2D(tD, vQW.xz * 0.045), r2 = texture2D(tD, vQW.xz * 0.3);
              c = mix(c * 0.5, vec3(0.2, 0.195, 0.185), 0.55) * (0.6 + r1.r * 0.8) * (0.85 + r2.a * 0.25); c *= 1.0 - smoothstep(0.55, 0.75, r1.g) * 0.3;
              float para = 1.0 - smoothstep(0.3, 0.36 + fwidth(ed), ed); c = mix(c * (1.0 - 0.45 * (1.0 - smoothstep(0.3, 1.5, ed))), diffuseColor.rgb * 0.9, para);
              qHgt = para * 0.35;
            }
            qFade = 1.0 - smoothstep(160.0, 600.0, dist);
            diffuseColor.rgb = max(c, vec3(0.0));
          }`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.06 + qCurt * 0.12, qPane);")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.0, qPane);")
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${BUMP}`)
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += qPane * qLit * vec3(1.0, 0.66, 0.34) * 0.55;");
    };
    m.customProgramCacheKey = () => (house ? "qd-house" : "qd-city");
    return m;
  }
  const cityMat = windowed(std(0xffffff, 0.85, 0));

  /* ---------- Terreno, orla, baía e mar ---------- */
  const shore = (x) => 64 + 12 * Math.sin(x * 0.0065 + 1.2) + 5 * Math.sin(x * 0.019) + 5200 * smooth(-3200, -5600, x);

  // Relevo de Salvador: orla plana e morros logo atrás (até ~75 m), só na região da sede
  const HILL = { x: 2400, z0: -2600 };
  function elev(x, z) {
    if (Math.abs(x) >= HILL.x || z <= HILL.z0) return 0;
    const coast = smooth(130, 520, shore(x) - z);
    if (coast <= 0) return 0;
    const fade = smooth(HILL.x, HILL.x - 700, Math.abs(x)) * smooth(HILL.z0, HILL.z0 + 700, z) * smooth(150, 380, Math.hypot(x, z));
    const n = 0.55 + 0.4 * Math.sin(x * 0.0042 + 0.6) * Math.cos(z * 0.0051 - 0.9) + 0.22 * Math.sin(x * 0.011 + z * 0.008) + 0.1 * Math.sin(x * 0.023 - z * 0.019);
    return Math.max(0, 72 * n) * coast * fade;
  }
  // Manchas de mata atlântica entre os bairros
  const veg = (x, z) => Math.sin(x * 0.0061 + 1.3) * Math.sin(z * 0.0073 - 0.4) + 0.5 * Math.sin(x * 0.017 - z * 0.013 + 2.1);

  function strip(x0, x1, seg, zA, zB, y, mat, receive = true) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const x = x0 + (x1 - x0) * (i / seg);
      pos.push(x, y, zA(x), x, y, zB(x));
      uv.push(i / seg, 0, i / seg, 1);
      if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = receive;
    scene.add(m);
    return m;
  }

  const landMat = std(0xffffff, 1, 0);
  landMat.onBeforeCompile = (sh) => {
    sh.uniforms.uBay = { value: new THREE.Vector4(BAY.x, BAY.z, BAY.rx, BAY.rz) };
    sh.uniforms.uPit = { value: new THREE.Vector3(PIT.x, PIT.z, PIT.r) };
    sh.uniforms.tD = { value: surfTex };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vQW;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvQW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vQW; uniform vec4 uBay; uniform vec3 uPit; uniform sampler2D tD;
        float lBand(float x, float a, float b){ float f = fwidth(x) + 0.12; return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }
        float lH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float lN(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(lH(i), lH(i + vec2(1.0, 0.0)), u.x), mix(lH(i + vec2(0.0, 1.0)), lH(i + vec2(1.0, 1.0)), u.x), u.y); }
        float lF(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * lN(p); p *= 2.03; a *= 0.5; } return s; }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 qb = (vQW.xz - uBay.xy) / uBay.zw;
        if (dot(qb, qb) < 1.0) discard;
        float dp = length(vQW.xz - uPit.xy);
        if (dp < uPit.z - 3.0) discard;
        float n1 = lF(vQW.xz * 0.0032);
        float n2 = lF(vQW.xz * 0.021 + 13.1);
        vec3 grass = mix(vec3(0.052, 0.082, 0.03), vec3(0.125, 0.14, 0.06), n2);
        vec3 c = mix(grass, vec3(0.26, 0.23, 0.15), smoothstep(0.5, 0.75, n1));
        c = mix(c, vec3(0.2, 0.12, 0.07), smoothstep(0.64, 0.82, n2) * 0.45);
        float urban = 1.0 - smoothstep(1100.0, 1800.0, length(vQW.xz));
        vec4 t1 = texture2D(tD, vQW.xz * 0.02), t2 = texture2D(tD, vQW.xz * 0.16), t3 = texture2D(tD, vQW.xz * 0.9);
        c *= 0.7 + t1.r * 0.45 + (t2.r - 0.5) * 0.5; c *= 0.86 + t3.a * 0.28;
        {
          // Mesma malha de ruas usada para distribuir as casas (isStreet)
          float su = mod(vQW.x + 38.0 * sin(vQW.z * 0.0041), 92.0), sv = mod(vQW.z + 26.0 * sin(vQW.x * 0.0053 + 1.1), 66.0);
          float vg = sin(vQW.x * 0.0061 + 1.3) * sin(vQW.z * 0.0073 - 0.4) + 0.5 * sin(vQW.x * 0.017 - vQW.z * 0.013 + 2.1);
          vec3 yard = mix(vec3(0.2, 0.185, 0.16), vec3(0.17, 0.115, 0.075), smoothstep(0.42, 0.62, t1.r));
          yard = mix(yard, vec3(0.06, 0.1, 0.03), smoothstep(0.5, 0.6, lF(vQW.xz * 0.045 + 7.0) * 0.75 + t2.r * 0.25)); yard = mix(yard, vec3(0.035, 0.07, 0.02), smoothstep(0.4, 0.7, vg));
          yard *= 0.7 + t2.r * 0.6;
          float walk = max(lBand(su, -0.5, 9.4), lBand(sv, -0.5, 8.4)), road = max(lBand(su, 1.4, 7.4), lBand(sv, 1.4, 6.6));
          vec3 cc = mix(yard, vec3(0.27, 0.255, 0.23) * (0.75 + t2.r * 0.4), walk);
          cc = mix(cc, vec3(0.055, 0.054, 0.056) * (0.7 + t1.r * 0.7) * (1.0 - t2.b * 0.35), road);
          float cl = max(lBand(su, 4.3, 4.5) * step(0.5, fract(vQW.z / 7.0)) * (1.0 - lBand(sv, -0.5, 8.4)), lBand(sv, 3.9, 4.1) * step(0.5, fract(vQW.x / 7.0)) * (1.0 - lBand(su, -0.5, 9.4)));
          cc = mix(cc, vec3(0.5, 0.42, 0.2), cl * 0.6 * road);
          c = mix(c, cc, urban);
        }
        float red = 1.0 - smoothstep(uPit.z * 1.05, uPit.z * 2.6, dp);
        c = mix(c, vec3(0.2, 0.088, 0.048) + (n2 - 0.5) * 0.06, red * (0.75 + 0.25 * n1));
        diffuseColor.rgb = c;`);
  };
  // Terra plana fora da região da sede + malha com relevo em volta dela
  strip(-14000, -HILL.x, 260, () => -14000, (x) => shore(x) - 40, 0.4, landMat);
  strip(HILL.x, 9000, 150, () => -14000, (x) => shore(x) - 40, 0.4, landMat);
  strip(-HILL.x, HILL.x, 60, () => -14000, () => HILL.z0, 0.4, landMat);
  {
    const NX = small ? 120 : 200, NZ = small ? 70 : 115;
    const pos = [], idx = [];
    for (let i = 0; i <= NX; i++) {
      const x = -HILL.x + (2 * HILL.x * i) / NX, zEnd = shore(x) - 40;
      for (let j = 0; j <= NZ; j++) {
        const z = HILL.z0 + (zEnd - HILL.z0) * (j / NZ);
        pos.push(x, 0.4 + elev(x, z), z);
        if (i < NX && j < NZ) { const a = i * (NZ + 1) + j, b = a + NZ + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const hills = new THREE.Mesh(g, landMat);
    hills.receiveShadow = true;
    scene.add(hills);
  }
  strip(-14000, 9000, 520, (x) => shore(x) - 48, (x) => shore(x) + 5, 0.3, M.sand);
  strip(-1700, 1700, 170, (x) => shore(x) - 62, (x) => shore(x) - 52, 0.55, M.sidewalk);
  strip(-1700, 1700, 170, (x) => shore(x) - 52, (x) => shore(x) - 40, 0.56, M.asphalt);
  strip(-1700, 1700, 170, (x) => shore(x) - 40, (x) => shore(x) - 33, 0.6, M.sidewalk);

  const dashPts = [];
  for (let i = 0; i <= 340; i++) { const x = -1700 + i * 10; dashPts.push(V(x, 0.75, shore(x) - 46)); }
  const dash = new THREE.Line(new THREE.BufferGeometry().setFromPoints(dashPts), new THREE.LineDashedMaterial({ color: 0xf2efe6, dashSize: 4, gapSize: 5 }));
  dash.computeLineDistances();
  scene.add(dash);

  const oceanUniforms = {
    tD: { value: surfTex }, tW: { value: waveTex },
    uTime: qdTime,
    uDeep: { value: new THREE.Color("#06364f") },
    uShallow: { value: new THREE.Color("#1c8f8c") },
    uSun: { value: new THREE.Color("#ffd9a0") },
    uSunDir: { value: SUN_DIR },
    uZenith: { value: ZENITH }, uHorizon: { value: HORIZON }, uHaze: { value: HAZE },
    uFogNear: { value: FOG_NEAR }, uFogFar: { value: FOG_FAR },
    uBay: { value: new THREE.Vector4(BAY.x, BAY.z, BAY.rx, BAY.rz) },
    uPit: { value: new THREE.Vector3(PIT.x, PIT.z, PIT.r + 40) },
    uHull: { value: new THREE.Vector4(SITES[3].center.x, SITES[3].center.z, 152, 29) }
  };
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(80000, 80000),
    new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `
        uniform sampler2D tD, tW; uniform float uTime, uFogNear, uFogFar; uniform vec3 uDeep, uShallow, uSun, uSunDir, uZenith, uHorizon, uHaze;
        uniform vec4 uBay, uHull; uniform vec3 uPit; varying vec3 vW;
        float shoreZ(float x){ float t = clamp((-3200.0 - x) / 2400.0, 0.0, 1.0); t = t * t * (3.0 - 2.0 * t);
          return 64.0 + 12.0 * sin(x * 0.0065 + 1.2) + 5.0 * sin(x * 0.019) + 5200.0 * t; }
        vec3 skyCol(vec3 d){ float h = max(d.y, 0.0); vec3 c = mix(uHorizon, uZenith, pow(h, 0.42)); return mix(uHaze, c, smoothstep(0.0, 0.07, h)); }
        void main(){
          if (length(vW.xz - uPit.xy) < uPit.z) discard;
          vec2 p = vW.xz; float t = uTime;
          // Soma de ondas em direções variadas; as mais finas somem quando ficam menores que o pixel
          float fp = max(length(fwidth(p)), 1e-3);
          p += vec2(sin(p.y * 0.011 + 1.7) + 0.6 * sin(p.y * 0.027 + p.x * 0.008), sin(p.x * 0.013) + 0.6 * sin(p.x * 0.031 - p.y * 0.009)) * 16.0;
          vec2 g = vec2(0.0);
          #define WAVE(ang, k, a, s) { vec2 dd = vec2(cos(ang), sin(ang)); float lam = 6.2831 / k; float fd = smoothstep(3.0 * fp, 7.0 * fp, lam); g += dd * (a * k * cos(dot(dd, p) * k + t * s)) * fd; }
          WAVE(0.35, 0.018, 1.0, 0.7)
          WAVE(1.27, 0.027, 0.72, 0.9)
          WAVE(2.11, 0.041, 0.52, 1.2)
          WAVE(2.93, 0.063, 0.36, 1.5)
          WAVE(3.83, 0.097, 0.24, 1.9)
          WAVE(4.61, 0.151, 0.15, 2.4)
          WAVE(5.47, 0.233, 0.1, 2.9)
          WAVE(0.93, 0.357, 0.065, 3.4)
          WAVE(3.31, 0.55, 0.04, 4.1)
          float dist = length(cameraPosition - vW);
          vec2 w1 = texture2D(tW, vW.xz * 0.011 + vec2(t * 0.012, t * 0.007)).xy - 0.5, w2 = texture2D(tW, vW.zx * 0.027 - vec2(t * 0.016, -t * 0.011)).xy - 0.5, w3 = texture2D(tW, vW.xz * 0.0023 + t * 0.002).xy - 0.5;
          g += (w1 * 0.34 + w2 * 0.3) * (1.0 - smoothstep(300.0, 2600.0, dist) * 0.75) + w3 * 0.16;
          vec3 N = normalize(vec3(-g.x * 1.35, 1.0, -g.y * 1.35));
          vec3 Vv = normalize(cameraPosition - vW);
          float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, Vv), 0.0), 5.0);
          // Nada de mar por baixo da terra firme (evita cintilação a distância)
          float dsh = vW.z - shoreZ(vW.x);
          vec2 qb = (vW.xz - uBay.xy) / uBay.zw; float qq = dot(qb, qb); float inBay = step(qq, 1.0);
          if (dsh < -30.0 && qq > 1.01) discard;
          float shallow = max((1.0 - smoothstep(0.0, 240.0, dsh)) * (1.0 - inBay), inBay * 0.55);
          vec4 bed = texture2D(tD, vW.xz * 0.0045);
          float sh2 = clamp(shallow + (bed.r - 0.5) * 0.7 * shallow, 0.0, 1.0);
          vec3 water = mix(uDeep, uShallow, sh2 * 0.8); water = mix(water, vec3(0.42, 0.4, 0.27), (1.0 - smoothstep(0.0, 34.0, dsh)) * (1.0 - inBay) * 0.65);
          water *= 0.8 + texture2D(tD, vW.xz * 0.0011 + t * 0.0004).r * 0.4;
          vec3 R = reflect(-Vv, N); R.y = abs(R.y);
          vec3 col = mix(water, skyCol(R), fres);
          float s = max(dot(R, uSunDir), 0.0);
          col += uSun * (pow(s, 380.0) * 7.0 + pow(s, 38.0) * 0.3);
          float foam = 0.0;
          if (inBay < 0.5) foam = (1.0 - smoothstep(0.0, 16.0, dsh)) * step(-2.0, dsh);
          foam = max(foam, (1.0 - smoothstep(0.0, 0.05, abs(1.0 - qq))) * 0.8);
          vec2 hq = abs(vW.xz - uHull.xy) - uHull.zw;
          float hd = length(max(hq, 0.0)) + min(max(hq.x, hq.y), 0.0);
          foam = max(foam, (1.0 - smoothstep(0.0, 12.0, hd)) * step(0.0, hd) * 0.9);
          // Arrebentação: três linhas que avançam para a praia, rasgadas por ruído
          float fn = texture2D(tD, vW.xz * 0.03 + t * 0.006).r * 0.6 + texture2D(tD, vW.xz * 0.13 - t * 0.01).r * 0.4;
          float phw = fract((dsh + 10.0 * fn) / 26.0 + t * 0.055 + bed.r * 0.6); float line = smoothstep(0.72, 0.97, phw) * (1.0 - smoothstep(0.97, 1.0, phw));
          foam = foam * smoothstep(0.34, 0.62, fn) + (1.0 - inBay) * line * smoothstep(0.42, 0.62, fn) * (1.0 - smoothstep(20.0, 78.0, dsh)) * step(-4.0, dsh);
          col = mix(col, vec3(0.95, 0.96, 0.95), clamp(foam, 0.0, 1.0) * 0.85);
          col = mix(col, uHaze, smoothstep(uFogNear, uFogFar, dist));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(-2000, 0, 5000);
  scene.add(ocean);

  /* ---------- Árvores (instanciadas) ---------- */
  const trees = [], trunks = [];
  const greens = ["#3b6a2c", "#4a7a33", "#2f5b27", "#56803a", "#3f6f3a"];
  function addTree(x, z, s = 1) {
    const h = rand(4, 7) * s, y = elev(x, z);
    trunks.push({ p: [x, y - 0.5, z], s: [0.35 * s, h * 0.55 + 0.9, 0.35 * s] });
    trees.push({ p: [x, y + h * 0.55 + h * 0.35, z], s: [h * 0.55, h * 0.45, h * 0.55], r: [0, rand(0, 6), 0], c: pick(greens) });
  }

  /* ---------- Sede: Edifício Qualidados Empresarial (representação) ---------- */
  const sede = new THREE.Group();
  scene.add(sede);
  const HW = 34, HD = 20, G = 4.6, F = 3.5, N = 4, TOP = 0.6 + G + N * F;
  function hbox(w, h, d, x, y, z, mat, cast = true) {
    const m = new THREE.Mesh(BOX, mat);
    m.scale.set(w, h, d); m.position.set(x, y, z);
    m.castShadow = cast; m.receiveShadow = true;
    sede.add(m);
    return m;
  }
  hbox(HW + 14, 0.5, HD + 40, 0, 0.35, 8, M.concrete, false);
  hbox(HW - 3, G, HD - 3, 0, 0.6, 0, M.glass);
  const cols = [];
  for (let i = 0; i <= 6; i++) for (const pz of [-HD / 2 + 0.8, HD / 2 - 0.8]) cols.push({ p: [-HW / 2 + 1 + i * ((HW - 2) / 6), 0.6, pz], s: [0.8, G, 0.8] });
  place(cols, BOX, M.slab, sede);
  const mullions = [];
  for (let i = 0; i < N; i++) {
    const y0 = 0.6 + G + i * F;
    hbox(HW + 0.8, 0.45, HD + 0.8, 0, y0, 0, M.slab);
    hbox(HW, F - 0.45, HD, 0, y0 + 0.45, 0, i === N - 1 ? M.glassWarm : M.glass);
    for (let k = 0; k <= 17; k++) {
      const x = -HW / 2 + k * (HW / 17);
      mullions.push({ p: [x, y0 + 0.45, HD / 2 + 0.05], s: [0.16, F - 0.45, 0.22] });
      mullions.push({ p: [x, y0 + 0.45, -HD / 2 - 0.05], s: [0.16, F - 0.45, 0.22] });
    }
    for (let k = 0; k <= 10; k++) {
      const z = -HD / 2 + k * (HD / 10);
      mullions.push({ p: [HW / 2 + 0.05, y0 + 0.45, z], s: [0.22, F - 0.45, 0.16] });
      mullions.push({ p: [-HW / 2 - 0.05, y0 + 0.45, z], s: [0.22, F - 0.45, 0.16] });
    }
  }
  place(mullions, BOX, M.alu, sede, { cast: false });
  hbox(HW + 1, 0.8, HD + 1, 0, TOP, 0, M.slab);
  hbox(HW + 1, 1.1, 0.3, 0, TOP + 0.8, HD / 2 + 0.35, M.slab);
  hbox(HW + 1, 1.1, 0.3, 0, TOP + 0.8, -HD / 2 - 0.35, M.slab);
  hbox(7, 2.2, 5, -8, TOP + 0.8, -3, M.roof);
  hbox(4.5, 1.8, 4.5, 9, TOP + 0.8, -4, M.roof);
  hbox(3.2, 2.2, 2.4, 12, TOP + 0.8, 3, M.tankBlue);
  hbox(3.2, 2.2, 2.4, 7.6, TOP + 0.8, 3, M.tankBlue);
  hbox(6, 3.4, 1.6, 0, 0.6, HD / 2 + 3.5, M.slab);

  function signTexture() {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 180;
    const x = c.getContext("2d");
    x.fillStyle = "#6b1520"; x.fillRect(0, 20, 1024, 124);
    x.fillStyle = "#c9a961"; x.fillRect(0, 144, 1024, 6);
    x.fillStyle = "#ffffff";
    x.font = "italic 700 86px Poppins, 'Segoe UI', Arial, sans-serif";
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText("QUALIDADOS", 512, 84);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(20, 3.5), new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.4, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 }));
  sign.position.set(0, TOP + 3.2, HD / 2 + 0.55);
  sede.add(sign);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { sign.material.map = signTexture(); sign.material.needsUpdate = true; });

  // Carros estacionados na frente
  const parked = [];
  const carCols = ["#d9d6d0", "#1d1d20", "#7a1f26", "#8b9096", "#c7c9cc", "#2f3a4a", "#f2f2f2"];
  for (let i = 0; i < 12; i++) parked.push({ p: [-HW / 2 + 3 + i * 2.9, 0.6, HD / 2 + 12 + (i % 2) * 7], s: [1.9, 1.45, 4.3], c: pick(carCols) });
  place(parked, CAR, M.car, sede);

  // Arborização dos terrenos vizinhos à sede
  for (let i = 0; i < 46; i++) { const sd = i % 2 ? 1 : -1; addTree(sd * rand(30, 56), rand(-44, 8), rand(0.8, 1.25)); }
  // Vagas pintadas, canteiros, marquise de entrada e bancos
  {
    const lines = [], beds = [], hedge = [], y = 0.86;
    for (let i = 0; i <= 12; i++) for (const row of [0, 1]) lines.push({ p: [-HW / 2 + 1.55 + i * 2.9, y, HD / 2 + 12 + row * 7], s: [0.12, 0.02, 4.8] });
    place(lines, BOX, new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.9 }), sede, { cast: false });
    [[-14.5, HD / 2 + 4.6, 11, 2], [14.5, HD / 2 + 4.6, 11, 2], [-HW / 2 - 4.6, 0, 2.2, HD], [HW / 2 + 4.6, 0, 2.2, HD]].forEach(([x, z, w, d]) => {
      beds.push({ p: [x, 0.8, z], s: [w, 0.5, d] });
      for (let k = 0; k < Math.max(w, d) / 1.1; k++) { const u = (k / (Math.max(w, d) / 1.1) - 0.5) * (Math.max(w, d) - 1); hedge.push({ p: [x + (w > d ? u : 0), 1.7, z + (w > d ? 0 : u)], s: [0.95, rand(0.7, 1.1), 0.95], r: [0, rand(0, 6), 0], c: pick(greens) }); }
    });
    place(beds, BOX, M.concrete, sede); place(hedge, CROWN, M.crown, sede);
    hbox(9, 0.28, 5, 0, 4.4, HD / 2 + 2.6, M.white);
    const posts = [], arms = [];
    for (let x = -1500; x <= 1500; x += 34) { const z = shore(x) - 38.6; posts.push({ p: [x, 0.6, z], s: [0.13, 9.4, 0.13] }); arms.push({ p: [x, 9.9, z - 1.5], s: [0.28, 0.14, 3.4] }); }
    place(posts, CYL8, M.alu, scene); place(arms, BOX, M.alu, scene, { cast: false });
    // Praia: guarda-sóis e cadeiras
    const um = [], pole = [], mat2 = [];
    for (let i = 0; i < (small ? 40 : 110); i++) {
      const x = rand(-420, 420), z = shore(x) - rand(12, 29), h = rand(2.1, 2.5);
      um.push({ p: [x, 0.3 + h, z], s: [1.6, 0.6, 1.6], r: [rand(-0.15, 0.15), rand(0, 3), rand(-0.15, 0.15)], c: pick(["#c8242c", "#f2f0ea", "#e8b22a", "#1f6fb2", "#e8642a", "#2a8f6a"]) });
      pole.push({ p: [x, 0.3, z], s: [0.05, h + 0.3, 0.05] });
      mat2.push({ p: [x + 1.4, 0.34, z + 0.6], s: [0.7, 0.28, 1.8], r: [0, rand(-0.5, 0.5), 0], c: pick(["#f4f1ea", "#2f7fb8", "#d8443a"]) });
    }
    place(um, new THREE.ConeGeometry(1, 1, 10).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }), scene);
    place(pole, CYL8, M.alu, scene, { cast: false }); place(mat2, BOX, std(0xffffff, 0.9), scene, { cast: false });
  }

  // Cidade ao redor (Rio Vermelho): torres brancas na orla e casario subindo os morros
  const city = [], tanksBlue = [];
  const tones = ["#eeece7", "#e5e2db", "#f3f1eb", "#dbd6cc", "#e9e3d7", "#d1ccc2", "#ddd4c5", "#f0ece4"];
  const occupied = new Set();
  const CELL = 34;
  const inBay = (x, z, m) => { const qx = (x - BAY.x) / (BAY.rx + m), qz = (z - BAY.z) / (BAY.rz + m); return qx * qx + qz * qz < 1; };
  for (let gx = -46; gx <= 46; gx++) {
    for (let gz = -46; gz <= 3; gz++) {
      const x = gx * CELL + rand(-5, 5), z = gz * CELL + rand(-5, 5);
      if (z > shore(x) - 80 || inBay(x, z, 60)) continue;
      if (Math.abs(x) < 50 && z > -46) continue;
      const d0 = Math.hypot(x, z);
      if (d0 > 1650) continue;
      const nearHQ = d0 < 200; // vizinhança baixa: a órbita do drone passa por aqui
      let h;
      if (shore(x) - z < 230) { if (rnd() < 0.15) continue; h = nearHQ ? rand(7, 16) : rnd() < 0.6 ? rand(32, 78) : rand(14, 30); }
      else if (!nearHQ && rnd() < 0.06) h = rand(18, 50);
      else continue;
      const w = rand(14, 24), d = rand(14, 22), y = elev(x, z);
      city.push({ p: [x, y - 3, z], s: [w, h + 3, d], c: pick(tones) });
      occupied.add(gx + "," + gz);
      if (rnd() < 0.5) tanksBlue.push({ p: [x + rand(-w / 4, w / 4), y + h, z + rand(-d / 4, d / 4)], s: [2.6, 1.6, 2] });
    }
  }
  if (small) city.length = Math.min(city.length, 420);
  place(city, BOX, cityMat, scene);
  place(tanksBlue, BOX, M.tankBlue, scene, { cast: false });
  {
    const pent = [], ac = [], balc = [], guard = [];
    city.forEach((b) => {
      const [x, y, z] = b.p, [w, h, d] = b.s, top = y + h;
      pent.push({ p: [x + rand(-w / 6, w / 6), top, z - d / 5], s: [w * rand(0.25, 0.42), rand(2.4, 4.5), d * 0.32], c: b.c });
      for (let k = 0; k < 3; k++) ac.push({ p: [x + rand(-w * 0.4, w * 0.4), top, z + rand(0, d * 0.4)], s: [rand(1, 2), rand(0.8, 1.4), rand(1, 1.6)] });
      // Sacadas voltadas para o mar nas torres
      if (h > 30 && !small && rnd() < 0.62) {
        const bw = w * rand(0.5, 0.86);
        for (let q = y + 3 + 3.2; q < top - 3; q += 3.2) {
          balc.push({ p: [x, q - 0.12, z + d / 2 + 0.75], s: [bw, 0.24, 1.7], c: b.c });
          guard.push({ p: [x, q + 0.12, z + d / 2 + 1.55], s: [bw, 0.95, 0.07] });
        }
      }
    });
    place(pent, BOX, M.ground, scene);
    place(ac, BOX, M.alu, scene, { cast: false });
    place(balc, BOX, std(0xffffff, 0.85), scene);
    place(guard, BOX, std(0x55707a, 0.1, 0.5), scene, { cast: false });
  }

  // Casario: 1 a 3 pavimentos, telhado cerâmico ou laje com caixa d'água azul, ruas sinuosas e manchas de mata
  const houses = [], gables = [], lajes = [], caixas = [];
  const wallTones = ["#efe9dc", "#e8dcc4", "#f1e3b5", "#e9c9b4", "#d5e2dc", "#d9d2c4", "#b9785a", "#c4876a", "#a8694e", "#f4f1ea"];
  const tileTones = ["#b0603c", "#a2553a", "#bf7048", "#94503a", "#c27a52", "#8c4a34"];
  const isStreet = (x, z) => {
    const u = x + 38 * Math.sin(z * 0.0041), v = z + 26 * Math.sin(x * 0.0053 + 1.1);
    return ((u % 92) + 92) % 92 < 9 || ((v % 66) + 66) % 66 < 8;
  };
  const HS = small ? 18 : 15, HR = small ? 900 : 1350;
  for (let x0 = -HR; x0 <= HR; x0 += HS) {
    for (let z0 = -HR; z0 <= 0; z0 += HS) {
      const x = x0 + rand(-3, 3), z = z0 + rand(-3, 3), d0 = Math.hypot(x, z);
      if (d0 > HR || z > shore(x) - 92 || inBay(x, z, 80) || (Math.abs(x) < 60 && z > -60)) continue;
      if (d0 > HR * 0.72 && rnd() < (d0 - HR * 0.72) / (HR * 0.28)) continue;
      if (occupied.has(Math.round(x / CELL) + "," + Math.round(z / CELL)) || isStreet(x, z)) continue;
      if (veg(x, z) > 0.62 || rnd() < 0.06) { addTree(x + rand(-4, 4), z + rand(-4, 4), rand(1, 1.5)); if (rnd() < 0.6) addTree(x + rand(-6, 6), z + rand(-6, 6), rand(0.9, 1.4)); continue; }
      const w = rand(7, 11.5), d = rand(8, 13), y = elev(x, z), ry = rand(-0.12, 0.12);
      const h = (rnd() < 0.5 ? 1 : rnd() < 0.7 ? 2 : 3) * 3 + rand(0, 0.6);
      houses.push({ p: [x, y - 2.5, z], s: [w, h + 2.5, d], r: [0, ry, 0], c: pick(wallTones) });
      if (rnd() < 0.64) {
        const along = w > d;
        gables.push({ p: [x, y + h, z], s: along ? [d + 0.8, rand(1.6, 2.6), w + 0.8] : [w + 0.8, rand(1.6, 2.6), d + 0.8], r: [0, ry + (along ? Math.PI / 2 : 0), 0], c: pick(tileTones) });
      } else {
        lajes.push({ p: [x, y + h, z], s: [w + 0.3, 0.35, d + 0.3], r: [0, ry, 0], c: pick(["#a49e94", "#b3ada2", "#8f8a82", "#9a948b"]) });
        if (rnd() < 0.7) caixas.push({ p: [x + rand(-w / 4, w / 4), y + h + 0.35, z + rand(-d / 4, d / 4)], s: [0.8, 1.2, 0.8] });
      }
    }
  }
  // Prisma unitário (base 0, cumeeira 1, ao longo de z) para telhados de duas águas
  const GABLE = new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(-Math.PI / 2).scale(1 / 1.732, 1 / 1.5, 1).translate(0, 1 / 3, 0);
  place(houses, BOX, windowed(std(0xffffff, 0.92, 0), true), scene);
  place(gables, GABLE, surf(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true }), "tile"), scene);
  place(lajes, BOX, M.ground, scene, { cast: false });
  place(caixas, CYL8, M.tankBlue, scene, { cast: false });

  // Pedras escuras nos trechos rochosos da linha d'água
  const rocks = [];
  for (let x = -3000; x <= 3000; x += rand(3, 7)) {
    if (Math.sin(x * 0.0037 + 0.8) + 0.4 * Math.sin(x * 0.013) < 0.35) continue;
    const s = rand(1.4, 4.6);
    rocks.push({ p: [x, rand(-1.2, 0.3), shore(x) + rand(-4, 22)], s: [s * rand(1, 1.8), s * rand(0.5, 0.9), s * rand(1, 1.6)], r: [rand(0, 3), rand(0, 6), rand(0, 3)], c: pick(["#4f4842", "#5d554c", "#433d38", "#6a6056"]) });
  }
  place(rocks, ROCK, M.rock, scene);
  const palms = [];
  for (let x = -1600; x <= 1600; x += rand(16, 26)) palms.push(x);
  const palmTrunk = [], palmCrown = [];
  palms.forEach((x) => {
    const z = shore(x) - 36.5, h = rand(8, 11);
    palmTrunk.push({ p: [x, 0.6, z], s: [0.28, h, 0.28], r: [rand(-0.1, 0.1), 0, rand(-0.1, 0.1)] });
    palmCrown.push({ p: [x, h + 0.7, z], s: [4.4, 3.4, 4.4], r: [0, rand(0, 6), 0], c: pick(greens) });
  });
  place(palmTrunk, CYL8, M.trunk, scene);
  const palmMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide });
  palmMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vPf;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPf = uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vPf;").replace("#include <color_fragment>", `#include <color_fragment>
      float pf = fract(vPf.y * 26.0 - vPf.x * 1.6); if (vPf.x > 0.12 && pf > 0.62 && fwidth(vPf.y) * 26.0 < 0.9) discard;
      diffuseColor.rgb *= mix(1.5, 0.75, vPf.x) * (0.75 + 0.5 * vPf.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.27, 0.08), (1.0 - smoothstep(0.0, 0.1, vPf.x)) * 0.6);`);
  };
  place(palmCrown, PALM, palmMat, scene);

  // Carros circulando na Av. Oceânica
  const CARS = small ? 30 : 64;
  const cars = new THREE.InstancedMesh(CAR, M.car, CARS);
  const carState = [];
  for (let i = 0; i < CARS; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    carState.push({ x: rand(-1600, 1600), dir, lane: dir > 0 ? -49 : -43, v: rand(10, 16) });
    cars.setColorAt(i, col.set(pick(carCols)));
  }
  scene.add(cars);

  /* ---------- Plantas industriais: Camaçari e Mataripe ---------- */
  const flames = [], emitters = [];
  function buildPlant(cx, cz, cfg) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    scene.add(g);
    const W = cfg.w, D = cfg.d;
    const pad = new THREE.Mesh(BOX, M.concrete);
    pad.scale.set(W, 0.5, D); pad.position.y = 0.25; pad.receiveShadow = true;
    g.add(pad);
    const roads = [];
    for (let i = -1; i <= 1; i++) { roads.push({ p: [0, 0.76, (i * D) / 3], s: [W, 0.08, 9] }); roads.push({ p: [(i * W) / 3, 0.76, 0], s: [9, 0.08, D] }); }
    place(roads, BOX, M.asphalt, g, { cast: false });
    // Quadras com pisos diferentes (brita, concreto, gramado) e muro do perímetro
    const blocks = [], walls = [];
    const xs = [-W / 2, -W / 3, 0, W / 3, W / 2], zs = [-D / 2, -D / 3, 0, D / 3, D / 2];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const bw = xs[i + 1] - xs[i] - 16, bd = zs[j + 1] - zs[j] - 16;
      blocks.push({ p: [(xs[i] + xs[i + 1]) / 2, 0.5, (zs[j] + zs[j + 1]) / 2], s: [bw, 0.12, bd], c: pick(cfg.grounds) });
    }
    place(blocks, BOX, M.ground, g, { cast: false });
    [[0, -D / 2, W, 0.6], [0, D / 2, W, 0.6]].forEach(([x, z, w, d]) => walls.push({ p: [x, 0.4, z], s: [w, 2.6, d] }));
    [-W / 2, W / 2].forEach((x) => walls.push({ p: [x, 0.4, 0], s: [0.6, 2.6, D] }));
    place(walls, BOX, M.slab, g, { cast: false });

    const tanks = [], roofs = [], rims = [], stairs = [], dikes = [], floors = [], frames = [], vessels = [], fans = [], columns = [], rings = [], caps = [], spheres = [], legs = [], equip = [], stacks = [], bands = [], racks = [], pipes = [], offices = [];
    // Parque de tanques
    const tx0 = -W / 2 + 40, tz0 = -D / 2 + 40;
    for (let i = 0; i < cfg.tankCols; i++) for (let j = 0; j < cfg.tankRows; j++) {
      const r = rand(11, 18), h = rand(11, 17);
      const x = tx0 + i * 52, z = tz0 + j * 52;
      tanks.push({ p: [x, 0.5, z], s: [r, h, r], c: pick(["#eeebe4", "#e1ddd4", "#f4f1ea", "#d6d2c9"]) });
      roofs.push({ p: [x, h + 0.5, z], s: [r, r * 0.14, r] });
      rims.push({ p: [x, h + 0.5, z], s: [r * 1.01, 6, r * 1.01] }, { p: [x, h * 0.62, z], s: [r * 1.005, 3, r * 1.005] });
      // Escada helicoidal no costado e bacia de contenção
      const a0 = rand(0, 6);
      for (let k = 0; k < 16; k++) { const a = a0 + k * 0.1; stairs.push({ p: [x + Math.cos(a) * (r + 0.6), 0.6 + (k / 16) * h, z + Math.sin(a) * (r + 0.6)], s: [1.7, 0.4, 1.5], r: [0, -a, 0] }); }
      floors.push({ p: [x, 0.62, z], s: [49, 0.1, 49], c: "#b7ad9b" });
      dikes.push({ p: [x, 0.5, z - 25], s: [51, 2.1, 1] }, { p: [x, 0.5, z + 25], s: [51, 2.1, 1] }, { p: [x - 25, 0.5, z], s: [1, 2.1, 51] }, { p: [x + 25, 0.5, z], s: [1, 2.1, 51] });
    }
    // Unidades de processo
    cfg.units.forEach(([ux, uz]) => {
      const n = 3 + Math.floor(rnd() * 4);
      for (let c = 0; c < n; c++) {
        const r = rand(2, 4.2), h = rand(28, 74);
        const x = ux + rand(-20, 20), z = uz + rand(-16, 16);
        columns.push({ p: [x, 0.5, z], s: [r, h, r], c: pick(["#b3b8bd", "#c9ccd0", "#e8e6e0", "#9fa4a9"]) });
        for (let y = 9; y < h - 3; y += 9) rings.push({ p: [x, y, z], s: [r * 1.45, 1, r * 1.45] });
        caps.push({ p: [x, h + 0.5, z], s: [r, r * 0.55, r] });
      }
      // Estruturas metálicas abertas, com pisos, vasos horizontais e trocadores
      for (let f = 0; f < 2; f++) {
        const fx = ux + (f ? 30 : -30) + rand(-4, 4), fz = uz + rand(-14, 14), fw = rand(20, 28), fd = rand(13, 18), lv = 2 + Math.floor(rnd() * 3), lh = 6.5;
        for (let l = 1; l <= lv; l++) {
          frames.push({ p: [fx, 0.5 + l * lh, fz], s: [fw, 0.5, fd] });
          [-1, 1].forEach((sgn) => frames.push({ p: [fx, 1.6 + l * lh, fz + (sgn * fd) / 2], s: [fw, 0.16, 0.16] }));
          if (rnd() < 0.85) vessels.push({ p: [fx + fw * 0.36, 0.5 + l * lh - lh * 0.5, fz + rand(-3, 3)], s: [rand(1.5, 2.4), fw * 0.72, rand(1.5, 2.4)], r: [0, 0, Math.PI / 2], c: pick(["#d9dbdd", "#b9bec3", "#e9e6df", "#c4a15a"]) });
        }
        for (let x = 0; x < 4; x++) for (const s of [-1, 1]) frames.push({ p: [fx - fw / 2 + (x * fw) / 3, 0.5, fz + (s * fd) / 2], s: [0.5, lv * lh + 1.4, 0.5] });
        for (let v = 0; v < 3; v++) vessels.push({ p: [fx + fw * 0.4, 3.2, fz + (f ? -1 : 1) * (fd * 0.5 + 5 + v * 4.4)], s: [1.5, fw * 0.75, 1.5], r: [0, 0, Math.PI / 2], c: pick(["#cfd2d5", "#aeb3b8", "#e3e0d9"]) });
      }
      for (let k = 0; k < 2; k++) equip.push({ p: [ux + rand(-26, 26), 0.5, uz + rand(-22, 22)], s: [rand(12, 22), rand(8, 18), rand(9, 16)], c: pick(["#8e9296", "#a7abaf", "#7d8286", "#b9b4a8"]) });
    });
    // Esferas de GLP
    cfg.spheres.forEach(([sx, sz]) => {
      const r = 8.5;
      spheres.push({ p: [sx, 12, sz], s: [r, r, r] });
      for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; legs.push({ p: [sx + Math.cos(a) * r * 0.82, 0.5, sz + Math.sin(a) * r * 0.82], s: [0.42, 12, 0.42] }); }
    });
    // Fornos e chaminés
    cfg.stacks.forEach(([sx, sz]) => {
      equip.push({ p: [sx + 14, 0.5, sz], s: [22, 13, 12], c: "#8b8f93" });
      const sh = rand(55, 88);
      stacks.push({ p: [sx, 0.5, sz], s: [1.9, sh, 1.9] });
      bands.push({ p: [sx, sh - 7, sz], s: [1.95, 3, 1.95] });
      bands.push({ p: [sx, sh - 14, sz], s: [1.95, 3, 1.95] });
      emitters.push(V(cx + sx, sh + 1, cz + sz));
    });
    // Racks de tubulação
    const rackLen = W * 0.62;
    for (const rz of cfg.racksZ) {
      racks.push({ p: [0, 7.5, rz], s: [rackLen, 0.7, 8] });
      for (let x = -rackLen / 2; x <= rackLen / 2; x += 12) { legs.push({ p: [x, 0.5, rz - 3.5], s: [0.35, 7.2, 0.35] }); legs.push({ p: [x, 0.5, rz + 3.5], s: [0.35, 7.2, 0.35] }); }
      // Resfriadores a ar sobre o rack
      for (let x = -rackLen / 2 + 20; x < rackLen / 2 - 20; x += 15) if (rnd() < 0.62) { equip.push({ p: [x, 13, rz], s: [13, 1.8, 8.6], c: "#dadcdd" }); fans.push({ p: [x - 3.2, 14.8, rz], s: [2.6, 0.7, 2.6] }, { p: [x + 3.2, 14.8, rz], s: [2.6, 0.7, 2.6] }); [-6, 6].forEach((o) => legs.push({ p: [x + o, 8, rz - 3.8], s: [0.22, 5, 0.22] }, { p: [x + o, 8, rz + 3.8], s: [0.22, 5, 0.22] })); }
      for (let k = 0; k < 5; k++) pipes.push({ p: [rackLen / 2, 8.6 + (k % 2) * 0.9, rz - 3 + k * 1.5], s: [0.45, rackLen, 0.45], r: [0, 0, Math.PI / 2] });
    }
    // Prédios administrativos
    cfg.offices.forEach(([ox, oz]) => offices.push({ p: [ox, 0.5, oz], s: [rand(26, 40), rand(8, 13), rand(14, 20)], c: "#e7e3dc" }));
    // Torres de resfriamento: células em linha, com ventiladores no topo e vapor
    (cfg.cooling || []).forEach(([x0, z0, n]) => {
      for (let k = 0; k < n; k++) {
        equip.push({ p: [x0 + k * 15, 2.4, z0], s: [14, 11, 16], c: "#c9bfa9" }, { p: [x0 + k * 15, 0.5, z0], s: [14.6, 1.8, 17], c: "#5b7f86" });
        fans.push({ p: [x0 + k * 15, 13.4, z0], s: [5, 4, 5], w: 1 });
      }
      emitters.push(V(cx + x0 + 15, 18, cz + z0), V(cx + x0 + (n - 1) * 15, 18, cz + z0));
    });
    // Silos de polímero e galpões (indústria petroquímica)
    (cfg.silos || []).forEach(([x0, z0, nx, nz]) => { for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { columns.push({ p: [x0 + i * 10, 5, z0 + j * 10], s: [4.3, 24, 4.3], c: "#eceae5" }); caps.push({ p: [x0 + i * 10, 29, z0 + j * 10], s: [4.3, 2, 4.3] }); legs.push({ p: [x0 + i * 10, 0.5, z0 + j * 10], s: [2.4, 5, 2.4] }); } });
    const sheds = [];
    (cfg.sheds || []).forEach(([x, z, w, d]) => { equip.push({ p: [x, 0.5, z], s: [w, 10, d], c: "#dfdcd5" }); sheds.push({ p: [x, 10.5, z], s: [w + 2, 4.5, d + 2] }); });
    place(sheds, GABLE, std(0x9db0ba, 0.5, 0.4), g);
    // Estacionamento dos prédios administrativos
    const lot = [];
    cfg.offices.forEach(([ox, oz]) => { for (let k = 0; k < 9; k++) lot.push({ p: [ox - 14 + k * 3.4, 0.6, oz + 18], s: [1.9, 1.5, 4.4], c: pick(carCols) }); });
    place(lot, CAR, M.car, g);
    // Tocha
    const [fx, fz] = cfg.flare;
    stacks.push({ p: [fx, 0.5, fz], s: [1.2, 104, 1.2] });
    bands.push({ p: [fx, 96, fz], s: [1.25, 4, 1.25] });
    flames.push(V(cx + fx, 107, cz + fz));

    place(tanks, CYL, M.tank, g);
    place(roofs, DOME, M.white, g, { cast: false });
    place(rims, TOR, M.steelDark, g, { cast: false });
    place(stairs, BOX, M.steelDark, g, { cast: false });
    place(floors, BOX, std(0xffffff, 1), g, { cast: false });
    place(dikes, BOX, M.slab, g, { cast: false });
    place(frames, BOX, M.steelDark, g);
    place(vessels, CYL, M.steel, g);
    place(fans, CYL, M.stackMat, g, { cast: false });
    place(columns, CYL, M.steel, g);
    place(rings, TOR, M.steelDark, g, { cast: false });
    place(caps, DOME, M.steel, g, { cast: false });
    place(spheres, SPH, M.white, g);
    place(legs, CYL8, M.steelDark, g, { cast: false });
    place(equip, BOX, M.mod, g);
    place(stacks, CYL, M.stackMat, g);
    place(bands, CYL, M.red, g, { cast: false });
    place(racks, BOX, M.steelDark, g);
    place(pipes, CYL8, M.alu, g, { cast: false });
    place(offices, BOX, cityMat, g);
    const tr = [];
    for (let i = 0; i < 160; i++) {
      const a = rand(0, Math.PI * 2), rr = rand(Math.max(W, D) * 0.62, Math.max(W, D) * 1.2);
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      const qx = (x - BAY.x) / BAY.rx, qz = (z - BAY.z) / BAY.rz;
      if (qx * qx + qz * qz < 1.1) continue;
      addTree(x, z, rand(0.9, 1.4));
    }
    return g;
  }

  // Camaçari: petroquímica (silos de polímero, galpões e torres de resfriamento)
  buildPlant(SITES[1].center.x, SITES[1].center.z, {
    w: 640, d: 440, tankCols: 4, tankRows: 3, grounds: ["#a9a498", "#b5b0a5", "#9a968c", "#6f8152", "#a29c8e"],
    units: [[52, -118], [160, -62], [56, 42], [158, 48]],
    spheres: [[-270, 176], [-245, 176], [-220, 176], [-270, 202], [-245, 202]],
    stacks: [[110, -165], [246, -20]], racksZ: [-22, 88], offices: [[-46, -190], [6, -190]], flare: [290, 195],
    cooling: [[-196, 118, 7]], silos: [[70, 128, 6, 3], [150, 128, 5, 3]], sheds: [[-30, 180, 40, 60], [240, -170, 60, 44], [250, 150, 40, 70]]
  });
  // Mataripe: refino (mais tanques e unidades, craqueamento e uma unidade em parada)
  const mat = buildPlant(SITES[2].center.x, SITES[2].center.z, {
    w: 720, d: 480, tankCols: 6, tankRows: 4, grounds: ["#a8a295", "#b2ab9e", "#99948a", "#a39a88"],
    units: [[60, -110], [150, -60], [250, -110], [30, 30], [200, 40], [280, 130], [-60, 150]],
    spheres: [[-300, 176], [-274, 176], [-248, 176], [-222, 176]],
    stacks: [[120, -190], [300, -30], [10, 190]], racksZ: [-22, 112], offices: [[-60, -212], [-8, -212]], flare: [330, -205],
    cooling: [[-196, 206, 5]]
  });
  /* Unidade em parada: conversor, andaimes, guindaste e área de contêineres */
  {
    const UX = 110, UZ = 76;
    const big = [{ p: [UX, 8, UZ], s: [7.5, 34, 7.5], c: "#cfd3d6" }, { p: [UX - 19, 4, UZ + 3], s: [4.6, 52, 4.6], c: "#e2dfd8" }];
    const domes = [{ p: [UX, 42, UZ], s: [7.5, 6, 7.5] }, { p: [UX - 19, 56, UZ + 3], s: [4.6, 3.5, 4.6] }];
    const duct = [{ p: [UX, 44, UZ], s: [1.8, 22, 1.8], r: [0, 0, 1.15] }, { p: [UX, 14, UZ], s: [1.8, 22, 1.8], r: [0, 0, 1.9] }];
    place(big, CYL, M.steel, mat); place(domes, DOME, M.steel, mat); place(duct, CYL8, M.alu, mat);
    const sc = [], pl = [];
    for (let l = 0; l <= 9; l++) {
      const y = 1 + l * 4.6;
      [-1, 1].forEach((s) => { pl.push({ p: [UX, y, UZ + s * 10.5], s: [23, 0.3, 2.2] }, { p: [UX + s * 10.5, y, UZ], s: [2.2, 0.3, 23] }); });
    }
    for (let k = 0; k <= 5; k++) [-1, 1].forEach((s) => { const o = -11.5 + k * 4.6; sc.push({ p: [UX + o, 0.5, UZ + s * 11.5], s: [0.2, 45, 0.2] }, { p: [UX + s * 11.5, 0.5, UZ + o], s: [0.2, 45, 0.2] }); });
    place(sc, CYL8, M.alu, mat, { cast: false }); place(pl, BOX, std(0xc79a4b, 0.8), mat);
    // Guindaste sobre esteiras, com lança treliçada e carga içada
    const cr = new THREE.Group(); cr.position.set(UX + 44, 0.5, UZ + 34); cr.rotation.y = 0.66; mat.add(cr);
    const B = (w, h, d, x, y, z, m) => { const q = new THREE.Mesh(BOX, m); q.scale.set(w, h, d); q.position.set(x, y, z); q.castShadow = true; cr.add(q); return q; };
    B(12, 2.6, 2.6, 0, 0, -4, M.steelDark); B(12, 2.6, 2.6, 0, 0, 4, M.steelDark); B(12, 4.6, 7, 2, 2.6, 0, M.yellow); B(4, 4, 7.4, 9, 2.8, 0, M.steelDark);
    const BL = 88, BT = 0.5, boom = new THREE.Group(); boom.position.set(-3, 5, 0); boom.rotation.z = BT; cr.add(boom);
    const bm = [];
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => bm.push({ p: [a * 1.1, 0, b * 1.1], s: [0.28, BL, 0.28] }));
    for (let y = 0; y < BL; y += 3.4) bm.push({ p: [0, y, 1.1], s: [0.18, 4.1, 0.18], r: [0, 0, y % 6.8 < 3.4 ? 0.55 : -0.55] }, { p: [0, y, -1.1], s: [0.18, 4.1, 0.18], r: [0, 0, y % 6.8 < 3.4 ? -0.55 : 0.55] });
    place(bm, BOX, M.yellow, boom);
    const tipX = -3 - Math.sin(BT) * BL, tipY = 5 + Math.cos(BT) * BL;
    B(0.25, 26, 0.25, tipX, tipY - 26, 0, M.steelDark); B(7, 3.4, 3.4, tipX, tipY - 29.4, 0, M.red);
    const cont = [];
    for (let i = 0; i < 14; i++) cont.push({ p: [UX + 60 + (i % 7) * 7.2, 0.6 + (i > 10 ? 2.7 : 0), UZ + 58 + Math.floor((i % 14) / 7) * 15], s: [2.6, 2.7, 12], c: pick(["#9e2235", "#c9a961", "#e9e6df", "#31566d", "#6c7075"]) });
    place(cont, BOX, std(0xffffff, 0.6, 0.2), mat);
  }
  // Píer em T e navio-tanque, dentro da baía
  const hullShape = (l, w) => {
    const s = new THREE.Shape();
    s.moveTo(-l / 2, -w * 0.42); s.lineTo(-l / 2 + w * 0.4, -w / 2); s.lineTo(l * 0.34, -w / 2); s.quadraticCurveTo(l * 0.47, -w * 0.42, l / 2, 0);
    s.quadraticCurveTo(l * 0.47, w * 0.42, l * 0.34, w / 2); s.lineTo(-l / 2 + w * 0.4, w / 2); s.lineTo(-l / 2, w * 0.42);
    return s;
  };
  {
    const pierZ = 240, L = 330, px = -134;
    const deckP = [{ p: [px, 3, pierZ + L / 2], s: [9, 1.2, L] }, { p: [px, 3, pierZ + L], s: [22, 1.4, 90] }], piles = [], arms = [], pp = [];
    for (let z = pierZ + 110; z < pierZ + L; z += 16) [-3.5, 3.5].forEach((o) => piles.push({ p: [px + o, -8, z], s: [0.7, 11, 0.7] }));
    for (let z = pierZ + L - 40; z <= pierZ + L + 40; z += 16) [-9, 9].forEach((o) => piles.push({ p: [px + o, -8, z], s: [0.9, 11, 0.9] }));
    for (let k = 0; k < 3; k++) pp.push({ p: [px - 3 + k * 1.3, 5, pierZ], s: [0.4, L + 20, 0.4], r: [Math.PI / 2, 0, 0] });
    for (let k = 0; k < 4; k++) arms.push({ p: [px + 8, 4, pierZ + L - 12 + k * 8], s: [0.5, 14, 0.5] }, { p: [px + 8, 17.5, pierZ + L - 12 + k * 8], s: [0.4, 15, 0.4], r: [0, 0, -1.9] });
    place(deckP, BOX, M.concrete, mat); place(piles, CYL8, M.concrete, mat, { cast: false }); place(pp, CYL8, M.alu, mat, { cast: false }); place(arms, CYL8, M.red, mat);
    const tanker = new THREE.Group();
    const ex = (l, w, h, y, m) => { const q = new THREE.Mesh(new THREE.ExtrudeGeometry(hullShape(l, w), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), m); q.position.y = y; q.castShadow = q.receiveShadow = true; tanker.add(q); };
    ex(190, 34, 5, -2, M.hull); ex(190, 34, 8, 3, std(0x20262d, 0.6, 0.2)); ex(186, 32, 0.5, 11, std(0x8a4038, 0.85));
    const bx = [{ p: [-78, 11.4, 0], s: [16, 17, 27], c: "#f0ede6" }, { p: [-74, 28, 0], s: [9, 3.4, 33], c: "#f0ede6" }, { p: [-88, 11.4, 0], s: [6, 24, 8], c: "#9e2235" }];
    const tp = [];
    for (let k = -2; k <= 2; k++) tp.push({ p: [76, 13 + (k & 1) * 0.6, k * 1.7], s: [0.45, 138, 0.45], r: [0, 0, Math.PI / 2] });
    for (let k = 0; k < 6; k++) bx.push({ p: [-50 + k * 22, 11.4, 0], s: [1, 2.2, 28], c: "#b9bec3" });
    place(bx, BOX, std(0xffffff, 0.6), tanker); place(tp, CYL8, M.alu, tanker, { cast: false });
    place([{ p: [10, 11.4, 9], s: [0.7, 14, 0.7] }, { p: [10, 24, 9], s: [0.5, 16, 0.5], r: [0.4, 0, 1.2] }], CYL8, M.yellow, tanker);
    tanker.position.set(px + 34, 0, pierZ + L);
    tanker.rotation.y = -Math.PI / 2;
    mat.add(tanker);
  }

  /* ---------- FPSO P-58 (Petrobras) em alto-mar ---------- */
  let heliRotor = null;
  const fpso = new THREE.Group();
  fpso.position.copy(SITES[3].center);
  scene.add(fpso);
  {
    const s = new THREE.Shape();
    s.moveTo(-150, -28); s.lineTo(118, -28); s.quadraticCurveTo(152, -24, 156, 0); s.quadraticCurveTo(152, 24, 118, 28); s.lineTo(-150, 28); s.lineTo(-150, -28);
    const hg = new THREE.ExtrudeGeometry(s, { depth: 26, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -10, 0);
    const hull = new THREE.Mesh(hg, M.hull); hull.castShadow = true; hull.receiveShadow = true;
    fpso.add(hull);
    const band = new THREE.Mesh(BOX, M.white); band.scale.set(300, 1.6, 57); band.position.set(0, 14.2, 0); fpso.add(band);
    const deck = new THREE.Mesh(BOX, M.deck); deck.scale.set(296, 1, 54); deck.position.set(0, 15.8, 0); deck.receiveShadow = true; fpso.add(deck);
    const mods = [];
    for (let i = 0; i < 9; i++) for (let j = -1; j <= 1; j += 2) mods.push({ p: [-80 + i * 22, 16.8, j * 13], s: [rand(15, 19), rand(8, 20), rand(16, 20)], c: pick(["#9aa0a6", "#c7c9cc", "#e3e1dc", "#b98b3a", "#5f7c8e", "#8f959a"]) });
    // Módulos de processo: estrutura aberta com pisos, vasos e skids menores
    const fr = [], ves = [], inner = [];
    mods.forEach((m) => {
      const [x, , z] = m.p, [w, h, d] = m.s, lv = Math.max(2, Math.round(h / 6.5));
      for (let l = 1; l <= lv; l++) {
        const y = 16.4 + l * 6;
        fr.push({ p: [x, y, z], s: [w, 0.5, d] });
        inner.push({ p: [x + rand(-3, 3), y - 5.4, z + rand(-3, 3)], s: [w * rand(0.4, 0.66), rand(3, 5), d * rand(0.35, 0.6)], c: m.c });
        ves.push({ p: [x + w * 0.42, y - 3, z + rand(-6, 6)], s: [1.5, w * 0.84, 1.5], r: [0, 0, Math.PI / 2], c: pick(["#dfe1e3", "#c4c8cc", "#d9b25a"]) });
      }
      for (const a of [-1, 0, 1]) for (const b of [-1, 1]) fr.push({ p: [x + (a * w) / 2, 16.2, z + (b * d) / 2], s: [0.6, lv * 6 + 1.6, 0.6] });
      if (rnd() < 0.45) ves.push({ p: [x + rand(-4, 4), 16.4 + lv * 6, z], s: [1.6, rand(6, 13), 1.6], c: "#e5e6e6" });
    });
    place(fr, BOX, std(0x8d959b, 0.55, 0.4), fpso); place(inner, BOX, M.mod, fpso); place(ves, CYL, M.steel, fpso);
    // Baleeiras, chaminés e um helicóptero no heliponto
    const lb = [];
    for (let k = 0; k < 3; k++) [-1, 1].forEach((s) => lb.push({ p: [-142 + k * 9, 22, s * 26], s: [3.6, 1.7, 1.7] }));
    place(lb, SPH, std(0xe0621f, 0.5), fpso);
    place([{ p: [-112, 16, 16], s: [2, 34, 2] }, { p: [-112, 16, -16], s: [2, 34, 2] }], CYL, M.stackMat, fpso);
    const hc = new THREE.Group(); hc.position.set(-134, 48, 0); hc.rotation.y = 0.7; hc.scale.setScalar(1.25);
    const hb = new THREE.Mesh(SPH, M.white); hb.scale.set(4.4, 1.9, 1.7); hb.castShadow = true;
    const hw = new THREE.Mesh(SPH, M.glass); hw.scale.set(1.9, 1.35, 1.45); hw.position.set(2.7, 0.25, 0);
    const ht = new THREE.Mesh(BOX, M.red); ht.scale.set(7, 0.7, 0.6); ht.position.set(-6, 0.2, 0);
    const hf = new THREE.Mesh(BOX, M.red); hf.scale.set(1.2, 2.6, 0.3); hf.position.set(-9.2, 0.2, 0);
    heliRotor = new THREE.Group(); heliRotor.position.y = 2.3;
    for (let k = 0; k < 2; k++) { const bl = new THREE.Mesh(BOX, M.steelDark); bl.scale.set(13, 0.08, 0.45); bl.rotation.y = (k * Math.PI) / 2; heliRotor.add(bl); }
    hc.add(hb, hw, ht, hf, heliRotor); fpso.add(hc);
    const pipesF = [];
    for (let k = 0; k < 4; k++) pipesF.push({ p: [120, 19 + k * 0.9, -1.5 + k], s: [0.5, 220, 0.5], r: [0, 0, Math.PI / 2] });
    place(pipesF, CYL8, M.alu, fpso, { cast: false });
    const acc = new THREE.Mesh(BOX, cityMat); acc.scale.set(26, 28, 46); acc.position.set(-134, 16.3, 0); acc.castShadow = true; fpso.add(acc);
    const heliTex = (() => {
      const c = document.createElement("canvas"); c.width = c.height = 256;
      const x = c.getContext("2d");
      x.fillStyle = "#3d4a44"; x.fillRect(0, 0, 256, 256);
      x.strokeStyle = "#e8c33a"; x.lineWidth = 14; x.beginPath(); x.arc(128, 128, 84, 0, Math.PI * 2); x.stroke();
      x.fillStyle = "#ffffff"; x.font = "700 120px Arial"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("H", 128, 134);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const heli = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 1.2, 8), [M.steelDark, new THREE.MeshStandardMaterial({ map: heliTex, roughness: 0.8 }), M.steelDark]);
    heli.position.set(-134, 45, 0); fpso.add(heli);
    const flareBoom = new THREE.Mesh(CYL8, M.steelDark); flareBoom.scale.set(1.4, 92, 1.4); flareBoom.position.set(138, 16, 0); flareBoom.rotation.z = -0.42; flareBoom.castShadow = true; fpso.add(flareBoom);
    flames.push(V(SITES[3].center.x + 138 + Math.sin(0.42) * 92, 16 + Math.cos(0.42) * 92 + 3, SITES[3].center.z));
    const cranes = [];
    cranes.push({ p: [40, 16, 24], s: [2.4, 12, 2.4] }, { p: [-60, 16, -24], s: [2.4, 12, 2.4] });
    place(cranes, CYL, M.yellow, fpso);
    const booms = [];
    booms.push({ p: [40, 28, 24], s: [44, 1.6, 1.6], r: [0, 0.6, 0.35] }, { p: [-60, 28, -24], s: [44, 1.6, 1.6], r: [0, -2.4, 0.35] });
    place(booms, BOX, M.yellow, fpso);
  }
  const boat = new THREE.Group();
  { const b1 = new THREE.Mesh(BOX, std(0x24313f, 0.6, 0.3)); b1.scale.set(14, 7, 62); b1.position.y = -3; const b2 = new THREE.Mesh(BOX, M.white); b2.scale.set(12, 8, 14); b2.position.set(0, 4, 16); boat.add(b1, b2); }
  scene.add(boat);

  /* ---------- CBMM: mina a céu aberto e planta ---------- */
  {
    const pts = [];
    let r = PIT.r, y = 0.4;
    for (let k = 0; k < 10; k++) {
      pts.push(new THREE.Vector2(r, y));
      pts.push(new THREE.Vector2(r - 12, y));
      r -= 32; y -= 14;
    }
    pts.push(new THREE.Vector2(r, y));
    pts.push(new THREE.Vector2(0, y));
    const lg = new THREE.LatheGeometry(pts.reverse(), 64);
    const cattr = [];
    const pa = lg.getAttribute("position");
    for (let i = 0; i < pa.count; i++) {
      const yy = pa.getY(i);
      const f = Math.abs(((yy % 14) + 14) % 14) < 1 ? 1 : 0;
      const base = new THREE.Color().setRGB(0.52 + 0.08 * f, 0.27 + 0.05 * f, 0.16 + 0.03 * f, THREE.SRGBColorSpace);
      base.offsetHSL(0, 0, (yy / 140) * 0.08 + (Math.random() - 0.5) * 0.03);
      cattr.push(base.r, base.g, base.b);
    }
    lg.setAttribute("color", new THREE.Float32BufferAttribute(cattr, 3));
    const pit = new THREE.Mesh(lg, M.earth);
    pit.position.set(PIT.x, 0, PIT.z);
    pit.receiveShadow = true;
    scene.add(pit);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 40), std(0x3d5a4c, 0.2, 0.3));
    pond.rotation.x = -Math.PI / 2; pond.position.set(PIT.x, y + 0.5, PIT.z);
    scene.add(pond);
    const plantX = PIT.x + PIT.r + 260;
    const blds = [], silos = [], piles = [], stacksM = [], bandsM = [], conv = [];
    for (let i = 0; i < 18; i++) blds.push({ p: [plantX + rand(-120, 140), 0.4, PIT.z + rand(-170, 170)], s: [rand(24, 60), rand(10, 28), rand(20, 44)], c: pick(["#d8d4cc", "#b8bcc0", "#9aa3ab", "#e6e2da", "#8b6f5a"]) });
    for (let i = 0; i < 6; i++) silos.push({ p: [plantX - 40 + (i % 3) * 18, 0.4, PIT.z + 120 + Math.floor(i / 3) * 18], s: [7, 26, 7] });
    for (let i = 0; i < 4; i++) piles.push({ p: [plantX - 150 + i * 46, 0.4, PIT.z - 210 + rand(-10, 10)], s: [rand(20, 30), rand(14, 22), rand(20, 30)] });
    for (let i = 0; i < 2; i++) {
      const sx = plantX + 60 + i * 30, sz = PIT.z - 40;
      stacksM.push({ p: [sx, 0.4, sz], s: [2.2, 70, 2.2] });
      bandsM.push({ p: [sx, 62, sz], s: [2.25, 3, 2.25] });
      emitters.push(V(sx, 72, sz));
    }
    // Correias transportadoras da borda da cava até a planta e entre os prédios
    const cx0 = PIT.x + PIT.r + 12, cx1 = plantX - 110, cl = cx1 - cx0;
    conv.push({ p: [(cx0 + cx1) / 2, 14, PIT.z - 20], s: [cl * 1.03, 3, 4], r: [0, 0, 0.17] }, { p: [plantX - 60, 24, PIT.z + 40], s: [4, 3, 130] }, { p: [plantX + 40, 20, PIT.z - 90], s: [150, 3, 4], r: [0, 0.3, 0.05] });
    for (let k = 0; k <= 5; k++) conv.push({ p: [cx0 + (k / 5) * cl, 0.4, PIT.z - 20], s: [1.2, 5 + k * 3.6, 3.4] });
    // Espessadores: tanques circulares com ponte raspadora
    const thick = [], thickW = [], bridge = [];
    [[-10, 250, 26], [60, 236, 22], [126, 252, 26]].forEach(([x, z, r]) => { thick.push({ p: [plantX + x, 0.4, PIT.z + z], s: [r, 4, r] }); thickW.push({ p: [plantX + x, 4, PIT.z + z], s: [r * 0.94, 0.6, r * 0.94] }); bridge.push({ p: [plantX + x, 5.4, PIT.z + z], s: [r * 2, 1.2, 2.2], r: [0, x * 0.02, 0] }); });
    place(thick, CYL, M.concrete, scene); place(thickW, CYL, std(0x5d8a84, 0.15, 0.4), scene, { cast: false }); place(bridge, BOX, M.yellow, scene);
    // Galpões industriais com telhado de duas águas
    place(blds, BOX, M.corr, scene);
    place(blds.map((b) => ({ p: [b.p[0], b.p[1] + b.s[1], b.p[2]], s: [b.s[0] + 2, 5, b.s[2] + 2] })), GABLE, M.corrRoof, scene);
    place(silos, CYL, M.white, scene);
    place(piles, CONE, M.ore, scene);
    place(stacksM, CYL, M.stackMat, scene);
    place(bandsM, CYL, M.red, scene, { cast: false });
    place(conv, BOX, M.steelDark, scene);
    for (let i = 0; i < 260; i++) {
      const a = rand(0, Math.PI * 2), rr = rand(PIT.r * 1.5, PIT.r * 3.2);
      addTree(SITES[4].center.x + Math.cos(a) * rr, SITES[4].center.z + Math.sin(a) * rr, rand(0.9, 1.4));
    }
  }
  const TRUCKS = 8;
  const truckMat = std(0xd9a21c, 0.55, 0.2); truckMat.vertexColors = true;
  const trucks = new THREE.InstancedMesh(TRUCK, truckMat, TRUCKS);
  scene.add(trucks);

  // Mata em manchas em volta das plantas de Camaçari e Mataripe
  [[SITES[1].center, 380, 290], [SITES[2].center, 410, 310]].forEach(([c, hw, hd]) => {
    for (let i = 0, n = 0; i < 9000 && n < (small ? 260 : 1100); i++) {
      const a = rand(0, Math.PI * 2), rr = 300 + Math.pow(rnd(), 0.7) * 1100, x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
      if ((Math.abs(x - c.x) < hw && Math.abs(z - c.z) < hd) || inBay(x, z, 45) || z > shore(x) - 80) continue;
      if (Math.sin(x * 0.011 + 0.7) * Math.sin(z * 0.013) + 0.6 * Math.sin(x * 0.027 - z * 0.021) < 0.28) continue;
      if (Math.abs(x - c.x + 86) < 30 && z > c.z) continue; // acesso ao píer
      addTree(x, z, rand(1.3, 2.3)); n++;
    }
  });
  place(trunks, CYL8, M.trunk, scene, { cast: false });
  place(trees, CROWN, M.crown, scene);

  /* ---------- Chamas, fumaça e nuvens (sprites) ---------- */
  function radialTex(stops, size = 128) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, cstr]) => g.addColorStop(o, cstr));
    x.fillStyle = g; x.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const flameTex = radialTex([[0, "rgba(255,255,240,1)"], [0.25, "rgba(255,214,120,0.95)"], [0.55, "rgba(255,120,30,0.55)"], [1, "rgba(255,60,0,0)"]]);
  const flameSprites = flames.map((p) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: new THREE.Color(3, 2.4, 1.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.position.copy(p); s.scale.set(16, 26, 1);
    scene.add(s);
    return s;
  });

  const smokeTex = radialTex([[0, "rgba(235,232,228,0.55)"], [0.6, "rgba(215,210,205,0.25)"], [1, "rgba(200,200,200,0)"]]);
  const SMOKE = small ? 60 : 140;
  const smoke = [];
  for (let i = 0; i < SMOKE; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 }));
    s.userData = { life: 1, emitter: i % Math.max(1, emitters.length), age: rnd() };
    scene.add(s);
    smoke.push(s);
  }

  // Anéis de "realidade aumentada" que marcam o alvo
  const arRings = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(1, 1.03, 128), new THREE.MeshBasicMaterial({ color: 0xc9a961, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    r.rotation.x = -Math.PI / 2;
    r.userData.phase = i / 2;
    arRings.add(r);
  }
  arRings.visible = false; // sem anéis de mira sobre a cena
  scene.add(arRings);

  /* ---------- HUD ---------- */
  const hud = {};
  root.querySelectorAll("[data-hud]").forEach((el) => { hud[el.getAttribute("data-hud")] = el; });
  const setText = (k, v) => { const el = hud[k]; if (el && el.textContent !== v) el.textContent = v; };
  if (hud.compass && !hud.compass.childElementCount) {
    const labels = { 0: "N", 45: "NE", 90: "L", 135: "SE", 180: "S", 225: "SO", 270: "O", 315: "NO" };
    let html = "";
    for (let a = -180; a <= 540; a += 15) {
      const n = ((a % 360) + 360) % 360;
      html += `<span style="left:${(a + 180) * 3}px"${labels[n] !== undefined ? ' class="major"' : ""}>${labels[n] !== undefined ? labels[n] : n % 45 === 0 ? n : "·"}</span>`;
    }
    hud.compass.innerHTML = html;
  }
  const dms = (v, pos, neg) => {
    const a = Math.abs(v);
    const d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60) % 60;
    return `${d}°${String(m).padStart(2, "0")}′${String(s).padStart(2, "0")}″${v >= 0 ? pos : neg}`;
  };

  /* ---------- Voo ---------- */
  let mode = "idle", cur = -1, flight = null, fov = 46, roll = 0, dragV = 0;
  // Navegação: zoom (distância da órbita), altura (arrastar na vertical), órbita automática e recentralização
  let zoomF = 1, zoomCur = 1, heightF = 1, heightCur = 1, autoOrbit = !reduce, recenterTo = null;
  const look = V(0, 0, 0), tmp = V(), tmp2 = V(), fwd = V(), right = V(), lastPos = V();
  let from = { lat: SITES[0].lat, lon: SITES[0].lon };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // Plano atual da órbita (a: ângulo, r: distância, h: altura, x/y/z: ponto observado) e transição entre planos
  const P = { a: 0, r: 0, h: 0, x: 0, y: 0, z: 0 };
  let poi = -1, shot = null;
  const planOf = (i, k) => {
    const s = SITES[i];
    if (k < 0) return { a: s.hero, r: s.r, h: s.h, x: s.center.x, y: s.lookY, z: s.center.z };
    const q = POIS[i][k];
    return { a: q.a, r: q.r, h: q.h, x: s.center.x + q.p[0], y: q.p[1], z: s.center.z + q.p[2] };
  };
  const interact = () => window.dispatchEvent(new CustomEvent("qd:drone-interact"));

  function planPose(q, outPos, outLook) {
    const r = q.r * zoomCur, px = q.x + Math.cos(q.a) * r, pz = q.z + Math.sin(q.a) * r;
    const hh = Math.max(18, q.h * zoomCur * heightCur);
    outPos.set(px, Math.max(hh, elev(px, pz) + 24), pz);
    outLook.set(q.x, q.y, q.z);
  }
  const resetView = () => { zoomF = zoomCur = heightF = heightCur = 1; dragV = 0; };
  function showPoi(k) {
    if (cur < 0 || mode !== "orbit") { poi = -1; return; }
    if (k === poi && !shot) return;
    poi = k;
    recenterTo = null;
    zoomF = heightF = 1;
    const to = planOf(cur, k);
    to.a = P.a + wrapA(to.a - P.a); // gira pelo lado mais curto
    if (reduce || state.snap) Object.assign(P, to);
    else shot = { from: Object.assign({}, P), to, t: 0, dur: 2.8 };
  }

  // Rota desenhada no céu durante o voo
  const ROUTE_N = 80;
  const routeGeo = new THREE.BufferGeometry();
  routeGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ROUTE_N * 3), 3));
  const routeMat = new THREE.LineDashedMaterial({ color: 0xe8c77a, dashSize: 46, gapSize: 30, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const route = new THREE.Line(routeGeo, routeMat);
  route.frustumCulled = false;
  scene.add(route);
  function bez(a, b, c, d, t, out) {
    const u = 1 - t;
    return out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
  }
  function flyTo(i) {
    const s = SITES[i];
    if (!s || (i === cur && mode === "orbit") || (flight && flight.i === i)) return;
    const p0 = camera.position.clone(), l0 = look.clone();
    const p3 = V(), l3 = V();
    resetView();
    shot = null; poi = -1;
    planPose(planOf(i, -1), p3, l3);
    const dist = p0.distanceTo(p3);
    const cruise = Math.max(p0.y, p3.y, Math.min(780, 260 + dist * 0.085));
    const p1 = p0.clone().lerp(p3, 0.16); p1.y = cruise;
    const p2 = p0.clone().lerp(p3, 0.84); p2.y = cruise;
    from = cur >= 0 ? { lat: SITES[cur].lat, lon: SITES[cur].lon } : { lat: s.lat, lon: s.lon };
    flight = { i, p0, p1, p2, p3, l0, l3, t: 0, dur: reduce ? 0.001 : Math.min(7.5, Math.max(3.4, 2.4 + dist / 1500)) };
    if (!reduce) {
      const ra = routeGeo.attributes.position;
      for (let k = 0; k < ROUTE_N; k++) {
        bez(p0, p1, p2, p3, k / (ROUTE_N - 1), tmp2);
        ra.setXYZ(k, tmp2.x, tmp2.y - 28, tmp2.z);
      }
      ra.needsUpdate = true;
      route.computeLineDistances();
      routeMat.opacity = 0.9;
    }
    // Faixa "em rota": origem, destino e distância em linha reta
    const rad = Math.PI / 180, dLat = (s.lat - from.lat) * rad, dLon = (s.lon - from.lon) * rad;
    const km = 12742 * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(from.lat * rad) * Math.cos(s.lat * rad) * Math.sin(dLon / 2) ** 2));
    setText("from", cur >= 0 ? SITES[cur].key : "MAR");
    setText("to", s.key);
    setText("toname", s.name);
    setText("km", cur >= 0 ? `≈ ${(km > 200 ? Math.round(km / 10) * 10 : Math.round(km)).toLocaleString("pt-BR")} km em linha reta` : "Chegando pela orla");
    recenterTo = null;
    mode = "transit";
    aimSun(s.center, s.shadow);
    root.classList.add("is-transit");
    if (reduce) { root.classList.remove("is-cut"); void root.offsetWidth; root.classList.add("is-cut"); }
  }

  // Posição inicial: sobre o mar, chegando a Salvador
  camera.position.set(-900, 620, 2100);
  look.set(0, 10, 0);
  camera.lookAt(look);
  aimSun(SITES[0].center, SITES[0].shadow);
  flyTo(state.dest || 0);
  window.addEventListener("qd:drone-dest", (e) => flyTo(e.detail.index));
  window.addEventListener("qd:drone-poi", (e) => showPoi(e.detail.index));

  let arrivedAt = -1;

  /* Drone que aparece à frente da câmera durante o voo */
  const quad = new THREE.Group(), rotors = [];
  {
    const dark = std(0x23262b, 0.45, 0.4), wine = std(0x9e2235, 0.4, 0.2), gold = std(0xc9a961, 0.35, 0.7);
    const part = (geo, m, s, q, r) => { const o = new THREE.Mesh(geo, m); o.scale.set(...s); o.position.set(...q); if (r) o.rotation.set(...r); quad.add(o); return o; };
    part(SPH, wine, [0.62, 0.24, 0.95], [0, 0, 0]); part(BOX, dark, [0.7, 0.14, 1.1], [0, -0.22, 0]); part(SPH, dark, [0.2, 0.2, 0.2], [0, -0.32, -0.75]);
    part(BOX, gold, [0.1, 0.06, 1.5], [0, 0.2, 0]);
    const blur = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => {
      part(BOX, dark, [1.55, 0.1, 0.16], [a * 0.72, 0, b * 0.72], [0, a * b * Math.PI / 4, 0]);
      part(CYL8, dark, [0.13, 0.32, 0.13], [a * 1.25, -0.04, b * 1.25]);
      part(new THREE.CircleGeometry(0.72, 28), blur, [1, 1, 1], [a * 1.25, 0.32, b * 1.25], [-Math.PI / 2, 0, 0]);
      const bl = part(BOX, dark, [1.36, 0.02, 0.1], [a * 1.25, 0.31, b * 1.25]); rotors.push(bl);
      part(SPH, new THREE.MeshBasicMaterial({ color: b < 0 ? 0xff3350 : 0x7dffb0, fog: false }), [0.07, 0.07, 0.07], [a * 1.25, -0.08, b * 1.25]);
    });
    quad.visible = false;
    scene.add(quad);
  }
  let quadK = 0;

  // Arrastar: horizontal gira a órbita, vertical sobe/desce o drone
  let dragging = false, lastX = 0, lastY = 0;
  stage.addEventListener("pointerdown", (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId);
    root.classList.add("is-dragging");
    interact();
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    dragV = (e.clientX - lastX) * -0.004;
    heightF = clamp(heightF + (e.clientY - lastY) * 0.005, 0.35, 2.4);
    lastX = e.clientX; lastY = e.clientY;
  });
  const endDrag = () => { dragging = false; root.classList.remove("is-dragging"); };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  // Botões de controle
  root.querySelectorAll("[data-drone-zoom]").forEach((b) => b.addEventListener("click", () => {
    zoomF = clamp(zoomF * (b.getAttribute("data-drone-zoom") === "in" ? 0.75 : 1.32), 0.42, 2.3);
    interact();
  }));
  const orbitBtn = root.querySelector("[data-drone-orbit]");
  const syncOrbitBtn = () => { if (orbitBtn) { orbitBtn.classList.toggle("is-on", autoOrbit); orbitBtn.setAttribute("aria-pressed", String(autoOrbit)); } };
  syncOrbitBtn();
  if (orbitBtn) orbitBtn.addEventListener("click", () => { autoOrbit = !autoOrbit; syncOrbitBtn(); interact(); });
  const recBtn = root.querySelector("[data-drone-recenter]");
  if (recBtn) recBtn.addEventListener("click", () => { zoomF = 1; heightF = 1; if (cur >= 0) recenterTo = planOf(cur, poi).a; });
  window.addEventListener("qd:drone-zoom", (e) => { zoomF = clamp(zoomF * (e.detail.dir === "in" ? 0.75 : 1.32), 0.42, 2.3); });

  /* ---------- Pós-processamento (só no desktop): oclusão ambiente, brilho e cor ----------
     Carregado à parte; se falhar ou o quadro ficar lento, a cena segue sem ele. */
  let post = null, postOff = lite, postReady = Promise.resolve();
  if (!lite && renderer.capabilities.isWebGL2) {
    postReady = import("../vendor/three-post.min.js").then(({ EffectComposer, N8AOPass, UnrealBloomPass, ShaderPass }) => {
      const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
      const comp = new EffectComposer(renderer);
      const ao = new N8AOPass(scene, camera, w, h);
      ao.configuration.gammaCorrection = false; ao.configuration.halfRes = true;
      ao.configuration.aoRadius = 7; ao.configuration.distanceFalloff = 1; ao.configuration.intensity = 3.2;
      ao.configuration.color = new THREE.Color(0.02, 0.025, 0.04);
      ao.setQualityMode("Medium");
      ao.beautyRenderTarget.samples = 4;
      comp.addPass(ao);
      const bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.22, 0.6, 1.6);
      comp.addPass(bloom);
      comp.addPass(new ShaderPass(new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
          void main(){
            vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(30.0));
            float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
            c = mix(vec3(l), c, 1.1);
            c *= mix(vec3(1.0, 0.995, 1.01), vec3(1.035, 1.0, 0.95), smoothstep(0.03, 0.55, l)); // sombra fria, luz quente
            vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.42;
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
          }`
      }), "tDiffuse"));
      post = { comp, ao };
      resize();
    }).catch(() => { postOff = true; });
  }

  /* ---------- Resize, visibilidade ---------- */
  const panelEl = root.querySelector(".drone__panel");
  let panelRight = 10;
  function resize() {
    panelRight = panelEl ? panelEl.offsetLeft + panelEl.offsetWidth + 24 : 10;
    const w = stage.clientWidth || window.innerWidth, h = stage.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    if (post) { post.comp.setPixelRatio(dpr); post.comp.setSize(w, h); }
    camera.aspect = w / h;
    const wide = w > 900;
    camera.setViewOffset(w, h, wide ? -w * 0.17 : 0, wide ? 0 : h * 0.14, w, h);
    camera.updateProjectionMatrix();
  }
  resize();
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(stage);
  else window.addEventListener("resize", resize);
  let visible = true;
  if ("IntersectionObserver" in window) new IntersectionObserver((en) => { visible = en[0].isIntersecting; }, { threshold: 0 }).observe(root);

  function project(v, w, h) {
    tmp.copy(v).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h, z: tmp.z };
  }

  /* ---------- Minimapa (norte para cima, clicável) ---------- */
  const MM = { x0: -8400, x1: 3800, z0: -5400, z1: 6800, S: 200 };
  const mmX = (x) => ((x - MM.x0) / (MM.x1 - MM.x0)) * MM.S;
  const mmY = (z) => ((z - MM.z0) / (MM.z1 - MM.z0)) * MM.S;
  let mmCtx = null, mmStatic = null, mmFrame = 0;
  if (hud.minimap) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    hud.minimap.width = MM.S * dpr; hud.minimap.height = MM.S * dpr;
    mmCtx = hud.minimap.getContext("2d");
    mmCtx.scale(dpr, dpr);
    mmStatic = document.createElement("canvas");
    mmStatic.width = MM.S * dpr; mmStatic.height = MM.S * dpr;
    const c = mmStatic.getContext("2d");
    c.scale(dpr, dpr);
    c.fillStyle = "#1c0c10"; c.fillRect(0, 0, MM.S, MM.S);
    c.strokeStyle = "rgba(234,219,181,.06)"; c.lineWidth = 1;
    for (let g = 0; g <= MM.S; g += 20) { c.beginPath(); c.moveTo(g, 0); c.lineTo(g, MM.S); c.stroke(); c.beginPath(); c.moveTo(0, g); c.lineTo(MM.S, g); c.stroke(); }
    c.beginPath();
    c.moveTo(0, mmY(shore(MM.x0)));
    for (let x = MM.x0; x <= MM.x1; x += 80) c.lineTo(mmX(x), mmY(shore(x)));
    c.lineTo(MM.S, MM.S); c.lineTo(0, MM.S); c.closePath();
    c.fillStyle = "rgba(16,74,96,.9)"; c.fill();
    c.beginPath();
    c.ellipse(mmX(BAY.x), mmY(BAY.z), (BAY.rx / (MM.x1 - MM.x0)) * MM.S, (BAY.rz / (MM.z1 - MM.z0)) * MM.S, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "rgba(201,169,97,.45)"; c.beginPath();
    for (let x = MM.x0; x <= MM.x1; x += 80) { const px = mmX(x), py = mmY(shore(x)); if (x === MM.x0) c.moveTo(px, py); else c.lineTo(px, py); }
    c.stroke();
    c.fillStyle = "rgba(160,80,48,.85)"; c.beginPath(); c.arc(mmX(PIT.x), mmY(PIT.z), 4, 0, Math.PI * 2); c.fill();
    hud.minimap.addEventListener("click", (e) => {
      const r = hud.minimap.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * MM.S, py = ((e.clientY - r.top) / r.height) * MM.S;
      let best = -1, bd = 26;
      SITES.forEach((s, i) => { const d = Math.hypot(mmX(s.center.x) - px, mmY(s.center.z) - py); if (d < bd) { bd = d; best = i; } });
      if (best >= 0) window.dispatchEvent(new CustomEvent("qd:drone-go", { detail: { index: best } }));
    });
  }
  function drawMinimap(t) {
    if (!mmCtx || (mmFrame++ % 2)) return;
    const c = mmCtx;
    c.clearRect(0, 0, MM.S, MM.S);
    c.drawImage(mmStatic, 0, 0, MM.S, MM.S);
    if (flight) {
      c.setLineDash([4, 4]); c.strokeStyle = "rgba(232,199,122,.9)"; c.lineWidth = 1.4; c.beginPath();
      c.moveTo(mmX(flight.p0.x), mmY(flight.p0.z)); c.lineTo(mmX(flight.p3.x), mmY(flight.p3.z)); c.stroke(); c.setLineDash([]);
    }
    c.font = "500 9.5px 'IBM Plex Mono', monospace";
    SITES.forEach((s, i) => {
      const x = mmX(s.center.x), y = mmY(s.center.z);
      const here = i === cur && !flight, target = flight && flight.i === i;
      if (here || target) {
        const pr = (t * 0.9) % 1;
        c.strokeStyle = target ? `rgba(224,64,90,${1 - pr})` : `rgba(201,169,97,${1 - pr})`;
        c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 5 + pr * 10, 0, Math.PI * 2); c.stroke();
      }
      c.fillStyle = target ? "#E0405A" : here ? "#EADBB5" : "#C9A961";
      c.beginPath(); c.arc(x, y, here || target ? 4 : 3, 0, Math.PI * 2); c.fill();
      c.fillStyle = here || target ? "#F6EEE9" : "rgba(246,238,233,.7)";
      c.fillText(s.key, x > MM.S - 28 ? x - 22 : x + 6, y - 7);
    });
    // Drone e campo de visão
    const dx = mmX(camera.position.x), dy = mmY(camera.position.z);
    const ang = Math.atan2(fwd.z, fwd.x);
    c.fillStyle = "rgba(234,219,181,.12)";
    c.beginPath(); c.moveTo(dx, dy); c.arc(dx, dy, 34, ang - 0.42, ang + 0.42); c.closePath(); c.fill();
    c.save(); c.translate(dx, dy); c.rotate(ang);
    c.fillStyle = "#FFFFFF"; c.beginPath(); c.moveTo(7, 0); c.lineTo(-5, -4.5); c.lineTo(-3, 0); c.lineTo(-5, 4.5); c.closePath(); c.fill();
    c.restore();
  }

  const clock = new THREE.Clock();
  let recStart = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible || document.hidden) { clock.getDelta(); qLast = 0; return; }
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    qdTime.value = t;
    lastPos.copy(camera.position);

    let e = 0;
    if (mode === "transit" && flight) {
      flight.t = state.snap ? 1 : Math.min(1, flight.t + dt / flight.dur); // snap: só para depuração
      e = easeInOut(flight.t);
      bez(flight.p0, flight.p1, flight.p2, flight.p3, e, camera.position);
      bez(flight.p0, flight.p1, flight.p2, flight.p3, Math.min(1, e + 0.02), tmp2);
      tmp2.sub(camera.position);
      if (tmp2.lengthSq() > 1e-6) tmp2.normalize(); else tmp2.set(0, 0, -1);
      tmp2.multiplyScalar(600).add(camera.position);
      tmp2.y -= 160;
      look.copy(flight.l0).lerp(tmp2, smooth(0, 0.3, e)).lerp(flight.l3, smooth(0.62, 1, e));
      fov = 46 + Math.sin(e * Math.PI) * 12;
      if (flight.t >= 1) {
        cur = flight.i;
        Object.assign(P, planOf(cur, -1));
        mode = "orbit";
        flight = null;
        root.classList.remove("is-transit");
      }
    } else if (mode === "orbit") {
      const k = 1 - Math.exp(-dt * 4);
      zoomCur += (zoomF - zoomCur) * k;
      heightCur += (heightF - heightCur) * k;
      if (shot) {
        shot.t = Math.min(1, shot.t + dt / shot.dur);
        const u = smooth(0, 1, shot.t);
        for (const key in P) P[key] = shot.from[key] + (shot.to[key] - shot.from[key]) * u;
        if (shot.t >= 1) shot = null;
      } else if (recenterTo !== null) {
        const d = wrapA(recenterTo - P.a);
        P.a += d * 0.06;
        if (Math.abs(d) < 0.005) recenterTo = null;
      } else {
        P.a += dt * (autoOrbit ? (reduce ? 0.012 : 0.045) : 0) + dragV;
      }
      dragV *= 0.9;
      planPose(P, camera.position, look);
      if (!reduce) { camera.position.y += Math.sin(t * 1.1) * 0.5; camera.position.x += Math.sin(t * 0.7) * 0.4; }
      fov += (46 - fov) * 0.1;
    }
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }

    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    const vel = tmp2.copy(camera.position).sub(lastPos).divideScalar(Math.max(dt, 1e-3));
    camera.getWorldDirection(fwd);
    right.crossVectors(fwd, camera.up).normalize();
    roll += (Math.max(-0.2, Math.min(0.2, -vel.dot(right) * 0.0011)) - roll) * 0.06;
    if (!reduce) camera.rotateZ(roll);
    sky.position.copy(camera.position);

    // Drone à vista só em trânsito
    quadK += ((flight && flight.t > 0.06 && flight.t < 0.86 ? 1 : 0) - quadK) * (1 - Math.exp(-dt * 3.2));
    quad.visible = quadK > 0.02 && !reduce;
    if (quad.visible) {
      quad.position.set(1.6 + Math.sin(t * 0.9) * 0.5, (camera.aspect < 1 ? 0.6 : -0.9) + Math.sin(t * 1.7) * 0.18, -13 + (1 - quadK) * 5);
      camera.updateMatrixWorld();
      camera.localToWorld(quad.position);
      quad.quaternion.copy(camera.quaternion);
      quad.rotateX(0.16 + 0.1 * quadK);
      quad.rotateZ(-roll * 1.8 + Math.sin(t * 1.3) * 0.03);
      quad.scale.setScalar(0.9 * quadK);
      rotors.forEach((o, i) => { o.rotation.y = t * 34 * (i % 2 ? 1 : -1); });
    }
    if (heliRotor) heliRotor.rotation.y = t * 1.2;

    const spd = vel.length();

    // Vida da cena
    for (let i = 0; i < CARS; i++) {
      const c = carState[i];
      c.x += c.dir * c.v * dt;
      if (c.x > 1600) c.x = -1600; else if (c.x < -1600) c.x = 1600;
      const slope = (shore(c.x + 1) - shore(c.x - 1)) / 2;
      dummy.position.set(c.x, 0.6, shore(c.x) + c.lane);
      dummy.rotation.set(0, -Math.atan(slope) + (c.dir < 0 ? Math.PI : 0) + Math.PI / 2, 0);
      dummy.scale.set(1.9, 1.45, 4.3);
      dummy.updateMatrix();
      cars.setMatrixAt(i, dummy.matrix);
    }
    cars.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < TRUCKS; i++) {
      const bench = 1 + (i % 6);
      const rr = PIT.r - bench * 32 + 6;
      const a = t * (0.05 + (i % 3) * 0.01) * (i % 2 ? 1 : -1) + i * 0.8;
      dummy.position.set(PIT.x + Math.cos(a) * rr, 0.4 - bench * 14 + 0.3, PIT.z + Math.sin(a) * rr);
      dummy.rotation.set(0, -a + (i % 2 ? 0 : Math.PI), 0);
      dummy.scale.set(8, 6.5, 14);
      dummy.updateMatrix();
      trucks.setMatrixAt(i, dummy.matrix);
    }
    trucks.instanceMatrix.needsUpdate = true;

    const ba = t * 0.035;
    boat.position.set(SITES[3].center.x + Math.cos(ba) * 420, 0, SITES[3].center.z + Math.sin(ba) * 300);
    boat.rotation.y = -ba;

    flameSprites.forEach((s, i) => {
      const k = 1 + Math.sin(t * 13 + i) * 0.12 + Math.sin(t * 7.3 + i * 2) * 0.1;
      s.scale.set(15 * k, 26 * k, 1);
    });
    for (let i = 0; i < smoke.length && emitters.length; i++) {
      const s = smoke[i], u = s.userData;
      u.age += dt * 0.09;
      if (u.age >= 1) { u.age = 0; u.emitter = Math.floor(rnd() * emitters.length); }
      const em = emitters[u.emitter];
      const a = u.age;
      s.position.set(em.x + a * 90, em.y + a * 70, em.z - a * 20);
      const sc = 8 + a * 60;
      s.scale.set(sc, sc, 1);
      s.material.opacity = Math.sin(a * Math.PI) * 0.45;
    }

    const target = cur >= 0 && mode === "orbit" ? SITES[cur] : flight ? SITES[flight.i] : SITES[0];
    arRings.position.set(target.center.x, (target.key === "P58" ? 0.6 : 1.2), target.center.z);
    arRings.children.forEach((r) => {
      const k = (t * 0.25 + r.userData.phase) % 1;
      const base = target.r * 0.35;
      const s = base * (0.7 + k * 0.8);
      r.scale.set(s, s, s);
      r.material.opacity = (poi >= 0 ? 0 : mode === "orbit" ? 0.32 : 0.12) * (1 - k);
    });

    if (!flight && routeMat.opacity > 0) routeMat.opacity = Math.max(0, routeMat.opacity - dt * 0.6);
    route.visible = routeMat.opacity > 0.01;

    if (post && !postOff) post.comp.render(dt); else renderer.render(scene, camera);
    drawMinimap(t);
    adaptQuality(now);

    /* HUD */
    const w = stage.clientWidth, h = stage.clientHeight;
    const hdg = ((Math.atan2(fwd.x, -fwd.z) * 180) / Math.PI + 360) % 360;
    const ref = flight ? SITES[flight.i] : SITES[Math.max(0, cur)];
    const dist = Math.hypot(camera.position.x - ref.center.x, camera.position.z - ref.center.z);
    setText("alt", String(Math.round(camera.position.y)).padStart(3, "0"));
    setText("dst", String(Math.round(dist)).padStart(3, "0"));
    setText("hdg", String(Math.round(hdg)).padStart(3, "0") + "°");
    setText("spd", String(Math.min(120, Math.round(spd * 0.36))).padStart(2, "0"));
    let lat, lon;
    if (flight) {
      lat = from.lat + (SITES[flight.i].lat - from.lat) * e;
      lon = from.lon + (SITES[flight.i].lon - from.lon) * e;
    } else {
      lat = ref.lat - (camera.position.z - ref.center.z) / 111000;
      lon = ref.lon + (camera.position.x - ref.center.x) / 108000;
    }
    setText("lat", dms(lat, "N", "S"));
    setText("lon", dms(lon, "L", "O"));
    const secs = Math.floor((performance.now() - recStart) / 1000);
    setText("rec", `00:${String(Math.floor(secs / 60) % 60).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`);
    if (flight) {
      setText("mode", `EM ROTA → ${SITES[flight.i].key}`);
      setText("eta", `ETA 00:${String(Math.ceil((1 - flight.t) * flight.dur)).padStart(2, "0")}`);
    } else if (cur >= 0) {
      setText("mode", `ÓRBITA · ${SITES[cur].key}`);
      setText("eta", poi >= 0 ? `PONTO ${poi + 1}/${POIS[cur].length}` : "ALVO TRAVADO");
    }
    if (hud.compass) hud.compass.style.transform = `translateX(${-(hdg + 180) * 3}px)`;
    if (hud.horizon) hud.horizon.style.transform = `translate(-50%, ${Math.max(-60, Math.min(60, fwd.y * 160))}px) rotate(${(-roll * 180) / Math.PI}deg)`;

    // Progresso do voo (faixa "em rota")
    if (hud.flight) hud.flight.style.transform = `scaleX(${flight ? flight.t : 1})`;
    const wide = w > 900, minPin = wide ? panelRight : 10;
    if (arrivedAt !== cur) { arrivedAt = cur; root.dispatchEvent(new CustomEvent("qd:drone-arrived", { detail: { index: cur } })); }

    // Caixa de alvo (só na vista geral)
    if (hud.target) {
      let show = mode === "orbit" && cur >= 0 && poi < 0 && !shot;
      if (show) {
        const s = SITES[cur], b = s.box;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const bx of b[0]) for (const by of b[1]) for (const bz of b[2]) {
          const p = project(tmp2.set(s.center.x + bx, by, s.center.z + bz), w, h);
          if (p.z > 1) show = false;
          minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
        }
        minX = Math.max(minPin, minX); minY = Math.max(110, minY); maxX = Math.min(w - 32, maxX); maxY = Math.min(h - 32, maxY);
        if (show && maxX - minX > 10 && maxY - minY > 10) {
          hud.target.style.transform = `translate(${minX}px, ${minY}px)`;
          hud.target.style.width = `${maxX - minX}px`;
          hud.target.style.height = `${maxY - minY}px`;
        } else show = false;
      }
      hud.target.style.opacity = show ? "1" : "0";
    }
  }

  // Qualidade adaptativa: se a média entre quadros passar de ~24 ms (< 40 fps), reduz por etapas:
  // resolução até 1×, amostras da oclusão, pós-processamento e, por fim, resolução mínima
  let qT0 = 0, qN = 0, qSum = 0, qLast = 0, aoLow = false;
  function adaptQuality(now) {
    const iv = qLast ? now - qLast : 0;
    qLast = now;
    if (!iv || state.snap) return;
    qSum += Math.min(iv, 150); qN++; // um engasgo isolado não derruba a média
    if (!qT0) qT0 = now;
    if (now - qT0 < 1500) return;
    if (qSum / qN > 24) {
      const setDpr = (v) => { dpr = v; renderer.setPixelRatio(dpr); resize(); };
      if (dpr > 1) setDpr(Math.max(1, dpr - 0.25));
      else if (post && !postOff && !aoLow) { aoLow = true; post.ao.setQualityMode("Performance"); }
      else if (post && !postOff) postOff = true;
      else if (dpr > 0.75) setDpr(0.75);
    }
    qT0 = now; qN = 0; qSum = 0;
  }
  // Compila os materiais em segundo plano; até lá a foto do destino segura a seção
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  Promise.race([postReady, wait(6000)]).then(() => {
    if (!renderer.compileAsync) return null;
    if (post) renderer.setRenderTarget(post.ao.beautyRenderTarget);
    const done = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    return Promise.race([done, wait(15000)]);
  }).catch(() => {}).then(() => {
    requestAnimationFrame(frame);
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("is-ready")));
  });
}
