/* ==========================================================================
   Qualidados — topo da página inicial
   Os quatro modos do topo mostram as maquetes do tour (motor em maquete.js):
   0 Engenharia (P-58, a mais leve) · 1 Presença (Salvador)
   2 Inovação (refinaria à noite) · 3 Dados (a mesma refinaria vira gêmeo digital). Ouve "qd:mode", enviado por main.js.
   ========================================================================== */
import { createStage, supported } from "./maquete.js";

const mount = document.querySelector("[data-hero3d]");
const reduce = document.documentElement.classList.contains("motion-reduced");
const net = navigator.connection || {};
const light = net.saveData || /2g/.test(net.effectiveType || ""); // rede lenta: só a primeira maquete
const MODES = [{ s: "p58", night: false }, { s: "ssa", night: false }, { s: "mat", night: true }, { s: "mat", night: true, scan: true }];

async function init() {
  const layout = (w, h) => (w > 900 ? { center: [0.47, 0.07], fit: 1.16, fitH: 0.8 } : { center: [0, h > w ? -0.72 : 0], fit: 1.02, fitH: 0.6 });
  const stage = await createStage(mount, { reduce, layout, center: [0.47, 0.07], parallax: 0.09, maxDpr: 1.5, onState: (s) => { if (s === "montando") mount.classList.add("is-ready"); } });
  let now = null;
  const set = (i) => {
    const m = light ? { ...MODES[0], scan: i === 3 } : MODES[i] || MODES[0];
    stage.scan(!!m.scan);
    if (now === m.s) stage.night(m.night); else { now = m.s; stage.show(m.s, { night: m.night }); }
    const next = MODES[(i + 1) % 4];
    if (!light) setTimeout(() => stage.prepare(next.s, next.night).catch(() => {}), 2500);
  };
  window.addEventListener("qd:mode", (e) => set(e.detail.index));
  set(window.QD_MODE || 0);
  window.QDHero = stage;
}
if (mount && supported(window.QDDrone && window.QDDrone.force)) init().catch(() => mount.classList.add("no-webgl"));
else if (mount) mount.classList.add("no-webgl");
