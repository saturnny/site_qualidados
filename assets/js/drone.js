/* ==========================================================================
   Qualidados — tour pelas maquetes
   Liga o motor (maquete.js) aos controles da seção "Onde atuamos".
   main.js cuida do roteiro automático e dos textos e avisa por eventos:
   qd:drone-dest {index} · qd:drone-poi {index, -1 = visão geral} · qd:drone-zoom {dir}
   Daqui sai "qd:drone-interact" quando o visitante assume o controle.
   ========================================================================== */
import { createStage, supported, load } from "./maquete.js";

const root = document.querySelector("[data-drone]");
const reduce = document.documentElement.classList.contains("motion-reduced");
const SITES = [
  { s: "ssa", key: "SSA", name: "Sede · Salvador", lat: -13.01, lon: -38.49 },
  { s: "cam", key: "CAM", name: "Polo de Camaçari", lat: -12.67, lon: -38.31 },
  { s: "mat", key: "MAT", name: "Refinaria de Mataripe", lat: -12.71, lon: -38.57, night: true },
  { s: "p58", key: "P58", name: "Plataforma P-58", lat: -21.28, lon: -39.72 },
  { s: "arx", key: "ARX", name: "CBMM · Araxá", lat: -19.67, lon: -46.95 }
];
const $ = (s) => root.querySelector(s);
const hud = (n, v) => { const e = $(`[data-hud="${n}"]`); if (e) e.textContent = v; };
const km = (a, b) => {
  const r = Math.PI / 180, x = (b.lat - a.lat) * r, y = (b.lon - a.lon) * r;
  const d = 12742 * Math.asin(Math.sqrt(Math.sin(x / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(y / 2) ** 2));
  return `≈ ${(d > 200 ? Math.round(d / 10) * 10 : Math.round(d)).toLocaleString("pt-BR")} km em linha reta`;
};

async function init(state) {
  const mount = $(".drone__stage"), tip = $("[data-drone-tip]"), nightBtn = $("[data-drone-night]"), orbitBtn = $("[data-drone-orbit]");
  const send = (n, d) => window.dispatchEvent(new CustomEvent(n, { detail: d }));
  const pois = () => [...root.querySelectorAll(".dest-info.is-active [data-poi]")];
  let cur = -1, chosen = null; // chosen: dia ou noite escolhido pelo visitante vale para todas
  const layout = (w) => {
    if (w <= 900) return { center: [0, 0.34], fit: 1.5, fitH: 1.1 };
    const p = $(".drone__panel").getBoundingClientRect().right / w; // a maquete fica no meio do espaço livre
    return { center: [p * 0.8, 0.0], fit: 1.42, fitH: 1.04 };
  };
  const stage = await createStage(mount, {
    className: "drone__canvas", reduce, layout, center: [0.36, 0.05], drone: true, drag: true, world: true, frame: { p58: 1.3 },
    onHover: (k) => {
      const b = k ? pois()[k - 1] : null;
      root.classList.toggle("is-over", !!b);
      if (tip && b) tip.textContent = b.getAttribute("data-label");
    },
    onPick: (k) => { const b = pois()[k]; if (b) b.click(); },
    onDrag: (on) => { root.classList.toggle("is-dragging", on); if (on) send("qd:drone-interact", {}); },
    onState: (s) => {
      if (s === "montando") root.classList.add("is-ready");
      if (s === "perdida") root.classList.add("no-webgl");
      if (s === "erro") root.classList.remove("is-transit");
    }
  });
  state.stage = stage;
  if (tip) mount.addEventListener("pointermove", (e) => { const r = root.getBoundingClientRect(); tip.style.transform = `translate(${e.clientX - r.left + 18}px, ${e.clientY - r.top + 18}px)`; }, { passive: true });

  const mood = (on) => { root.classList.toggle("is-night", on); if (nightBtn) { nightBtn.setAttribute("aria-pressed", String(on)); nightBtn.classList.toggle("is-on", on); nightBtn.setAttribute("aria-label", on ? "Ver de dia" : "Ver à noite"); } };
  const go = (i) => {
    const s = SITES[i];
    if (!s || i === cur) return;
    hud("from", cur >= 0 ? SITES[cur].key : "BA"); hud("to", s.key); hud("toname", s.name); hud("km", cur >= 0 ? km(SITES[cur], s) : "Primeira parada");
    cur = i;
    const night = chosen == null ? !!s.night : chosen;
    root.classList.add("is-transit"); mood(night);
    stage.show(s.s, { night }).then(() => { if (cur === i) { root.classList.remove("is-transit"); setTimeout(stage.both, 1200); } });
    const next = SITES[(i + 1) % SITES.length];
    setTimeout(() => { load(next.s).then(() => (window.requestIdleCallback || setTimeout)(() => stage.prepare(next.s, chosen == null ? next.night : chosen).catch(() => {}))).catch(() => {}); }, 2500); // a próxima já vai chegando
  };
  window.addEventListener("qd:drone-dest", (e) => go(e.detail.index));
  window.addEventListener("qd:drone-poi", (e) => stage.focus(e.detail.index));
  window.addEventListener("qd:drone-zoom", (e) => { stage.zoom(e.detail.dir === "in" ? 0.78 : 1.28); send("qd:drone-interact", {}); });
  root.querySelectorAll("[data-drone-zoom]").forEach((b) => b.addEventListener("click", () => send("qd:drone-zoom", { dir: b.dataset.droneZoom })));
  if ($("[data-drone-recenter]")) $("[data-drone-recenter]").addEventListener("click", () => stage.recenter());
  if (orbitBtn) orbitBtn.addEventListener("click", () => { const on = !stage.state.spin; stage.spin(on); orbitBtn.classList.toggle("is-on", on); orbitBtn.setAttribute("aria-pressed", String(on)); });
  const flip = () => {
    chosen = !root.classList.contains("is-night");
    mood(chosen);
    if (stage.state.wanted) { cur = -1; go(state.dest); } else stage.night(chosen);
  };
  if (nightBtn) nightBtn.addEventListener("click", flip);
  go(state.dest || 0);
}

if (root) {
  const state = (window.QDDrone = window.QDDrone || {});
  if (!supported(state.force)) root.classList.add("no-webgl");
  else init(state).catch((e) => { root.classList.add("no-webgl"); root.classList.remove("is-transit"); if (state.force) console.error(e); });
}
