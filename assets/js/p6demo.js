/* ==========================================================================
   QHead: demonstração do ciclo SAP PM > Primavera P6 > SAP PM
   Reprodução ilustrativa da tela do P6 (dados fictícios). A rede é calculada de
   verdade: F9 programa pelas ligações, "Nivelar" respeita o limite da equipe e
   "Dissolver" tira uma atividade e religa a anterior na seguinte.
   ========================================================================== */
(function () {
  "use strict";
  var root = document.querySelector("[data-qx]");
  if (!root) return;
  var $ = function (s, c) { return (c || root).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || root).querySelectorAll(s)); };
  var DAY = 8, DAYS = 5, HOURS = DAY * DAYS, LIMIT = 2, ROW = 21;

  // [operação, nome, recurso, horas]
  var ORDERS = [
    { id: "40051200", name: "B-101A · REVISÃO GERAL", ops: [["0010", "Liberar equipamento", "OPERACAO", 2], ["0020", "Montar andaime", "ANDAIME", 4], ["0030", "Desmontar bomba", "MECANICA", 6], ["0040", "Trocar rolamentos", "MECANICA", 6], ["0050", "Montar e alinhar", "MECANICA", 8]] },
    { id: "40051237", name: "P-205B · VAZAMENTO PELO SELO", ops: [["0010", "Liberar equipamento", "OPERACAO", 2], ["0020", "Remover selo", "MECANICA", 6], ["0030", "Montar selo novo", "MECANICA", 6], ["0040", "Testar em operação", "OPERACAO", 2]] },
    { id: "40051274", name: "TC-204 · LIMPEZA E TESTE", ops: [["0010", "Liberar equipamento", "OPERACAO", 2], ["0020", "Remover cabeçote", "MECANICA", 6], ["0030", "Hidrojatear feixe", "HIDROJATO", 8], ["0040", "Teste hidrostático", "MECANICA", 4]] },
    { id: "40051311", name: "PV-310 · TROCA DE GAXETAS", ops: [["0010", "Liberar equipamento", "OPERACAO", 2], ["0020", "Trocar gaxetas", "MECANICA", 4], ["0030", "Testar válvula", "INSTRUM", 2]] }
  ];
  var acts = [], rows = [];
  ORDERS.forEach(function (o) {
    rows.push({ order: o });
    o.acts = o.ops.map(function (p) {
      var a = { id: o.id + "-" + p[0], op: p[0], order: o, name: p[1], res: p[2], dur: p[3], s: 0, on: false, out: false };
      acts.push(a); rows.push({ act: a });
      return a;
    });
  });

  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  var when = function (h, end) { // hora útil > [dia, hora]
    var d = Math.floor(h / DAY), r = h % DAY;
    if (end && h > 0 && r === 0) { d--; r = DAY; }
    return [18 + d, pad(8 + r) + ":00"];
  };
  var fmt = function (h, end) { var w = when(h, end); return w[0] + "-Jan-27 " + w[1]; };

  /* ---------- Montagem da janela ---------- */
  var el = $("[data-p6]"), html = "";
  var days = ["S", "T", "Q", "Q", "S"];
  var head = '<div class="p6__days">' + days.map(function (d, i) { return "<span>" + d + "<b>" + (18 + i) + "</b></span>"; }).join("") + "</div>";
  var gridRow = function (cls, a, b, c, d, e, f) {
    return '<div class="p6r ' + cls + '"><span class="c-id">' + a + '</span><span class="c-nm">' + b + '</span><span class="c-rs">' + c + '</span><span class="c-du">' + d + '</span><span class="c-dt" data-s>' + e + '</span><span class="c-dt" data-f>' + f + "</span></div>";
  };
  html += '<div class="p6__menu" aria-hidden="true"><span>Arquivo</span><span>Editar</span><span>Exibir</span><span>Projeto</span><span>Empresa</span><span>Ferramentas</span><span>Ajuda</span></div>';
  html += '<div class="p6__bar"><strong>Atividades</strong><div class="p6__tools"><button type="button" data-act="f9"><kbd>F9</kbd> Programar</button><button type="button" data-act="level">Nivelar</button><button type="button" data-act="cut" disabled>Dissolver</button><button type="button" data-act="sap" class="is-gold">Devolver ao SAP</button></div></div>';
  html += '<div class="p6__main"><div class="p6__table"><div class="p6r p6r--head"><span class="c-id">ID da Atividade</span><span class="c-nm">Nome da Atividade</span><span class="c-rs">Recurso</span><span class="c-du">Duração</span><span class="c-dt">Início</span><span class="c-dt">Término</span></div><div class="p6__rows">';
  html += gridRow("p6r--proj", "", "PROGRAMAÇÃO SEMANAL · SEMANA 03", "", "", "", "") + gridRow("p6r--area", "", "OFICINA MECÂNICA", "", "", "", "");
  rows.forEach(function (r) {
    html += r.order ? gridRow("p6r--wbs", "", r.order.name, "", "", "", "") : gridRow("p6r--act", r.act.id, r.act.name, r.act.res, r.act.dur + ".0h", "", "");
  });
  html += '</div></div><div class="p6__gantt"><div class="p6r p6r--head p6r--scale"><em>Jan 2027</em>' + head + '</div><div class="p6__plot"><svg class="p6__links" aria-hidden="true"></svg></div></div></div>';
  html += '<div class="p6__foot"><div class="p6__res"><div class="p6__sub">Exibir: Recursos do Projeto Atual</div><div class="p6r p6r--res"><span>MECANICA</span><span>Equipe de mecânica</span><span>Limite: ' + LIMIT + ' frentes</span></div><p data-hint>Clique numa atividade para ver as ligações.</p></div><div class="p6__hist" role="img" aria-label="Histograma da equipe de mecânica por período"><i class="p6__limit"></i></div></div>';
  html += '<div class="p6__toast" role="status"></div>';
  html += '<div class="sapw" aria-hidden="true"><div class="sapw__bar"><b>SAP PM</b><span>Datas programadas das operações</span></div><div class="sapw__row sapw__row--head"><span>Ordem</span><span>Oper.</span><span>Início</span><span>Fim</span><span></span></div><div class="sapw__rows"></div><div class="sapw__end">Datas gravadas nas quatro ordens</div></div>';
  el.innerHTML = html;

  var actRows = $$(".p6r--act", el), allRows = $$(".p6__rows .p6r", el), plot = $(".p6__plot", el), svg = $(".p6__links", el), toast = $(".p6__toast", el), hint = $("[data-hint]", el), hist = $(".p6__hist", el), sap = $(".sapw", el), sapRows = $(".sapw__rows", el), cutBtn = $('[data-act="cut"]', el);
  var bars = [], sums = [], cols = [], sel = null, scheduled = false;
  acts.forEach(function (a, i) {
    a.row = actRows[i]; a.y = allRows.indexOf(a.row);
    a.row.tabIndex = 0; a.row.setAttribute("role", "button");
    var b = document.createElement("i"); b.className = "p6b"; b.style.top = a.y * ROW + 5 + "px"; plot.appendChild(b); a.bar = b; bars.push(b);
    var pick = function () { user(); select(sel === a ? null : a); };
    a.row.addEventListener("click", pick); b.addEventListener("click", pick);
    a.row.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
  [-2, -1].concat(ORDERS).forEach(function (o) {
    var s = document.createElement("i"), y = o === -2 ? 0 : o === -1 ? 1 : o.acts[0].y - 1;
    s.className = "p6s"; s.style.top = y * ROW + 6 + "px"; plot.appendChild(s);
    sums.push({ el: s, row: allRows[y], acts: o.acts || acts });
  });
  plot.style.height = allRows.length * ROW + "px";
  for (var q = 0; q < HOURS / 2; q++) { var c = document.createElement("i"); c.className = "p6h"; hist.appendChild(c); cols.push(c); }

  /* ---------- Rede ---------- */
  var live = function () { return acts.filter(function (a) { return a.on && !a.out; }); };
  var chain = function (o) { return o.acts.filter(function (a) { return a.on && !a.out; }); };
  var use = function (skip) {
    var u = []; for (var i = 0; i < HOURS * 2; i++) u.push(0);
    live().forEach(function (a) { if (a.res === "MECANICA" && a !== skip && a.s >= 0) for (var h = a.s; h < a.s + a.dur; h++) u[h]++; });
    return u;
  };
  function program(level) {
    live().forEach(function (a) { a.s = -1; });
    ORDERS.forEach(function (o) {
      var t = 0;
      chain(o).forEach(function (a) {
        if (level && a.res === "MECANICA") {
          var u = use(a), ok = function (s) { for (var h = s; h < s + a.dur; h++) if (u[h] >= LIMIT) return false; return true; };
          while (!ok(t)) t++;
        }
        a.s = t; t += a.dur;
      });
    });
  }
  function critical() {
    var end = Math.max.apply(null, live().map(function (a) { return a.s + a.dur; }).concat(0));
    ORDERS.forEach(function (o) {
      var ch = chain(o), last = ch[ch.length - 1], crit = !!last && last.s + last.dur === end;
      for (var i = ch.length - 1; i >= 0; i--) { ch[i].crit = crit && scheduled; if (i && ch[i - 1].s + ch[i - 1].dur < ch[i].s) crit = false; }
    });
  }
  var pct = function (h) { return (h / HOURS) * 100 + "%"; };
  function paint() {
    critical();
    acts.forEach(function (a) {
      a.row.classList.toggle("is-on", a.on);
      a.row.classList.toggle("is-out", a.out);
      a.row.tabIndex = a.on ? 0 : -1;
      a.bar.className = "p6b" + (a.on && !a.out ? " is-on" : "") + (a.crit && !a.out ? " is-crit" : "") + (sel === a ? " is-sel" : "");
      a.bar.style.left = pct(a.s); a.bar.style.width = pct(a.dur);
      $("[data-s]", a.row).textContent = a.on && !a.out ? fmt(a.s) : "";
      $("[data-f]", a.row).textContent = a.on && !a.out ? fmt(a.s + a.dur, true) : "";
    });
    sums.forEach(function (s) {
      var l = s.acts.filter(function (a) { return a.on && !a.out; });
      s.el.classList.toggle("is-on", !!l.length);
      if (!l.length) { $("[data-s]", s.row).textContent = $("[data-f]", s.row).textContent = ""; return; }
      var a = Math.min.apply(null, l.map(function (x) { return x.s; })), b = Math.max.apply(null, l.map(function (x) { return x.s + x.dur; }));
      s.el.style.left = pct(a); s.el.style.width = pct(b - a);
      $("[data-s]", s.row).textContent = fmt(a); $("[data-f]", s.row).textContent = fmt(b, true);
    });
    var u = use();
    cols.forEach(function (c, i) {
      var v = Math.max(u[i * 2], u[i * 2 + 1]);
      c.style.setProperty("--v", v / 4); c.classList.toggle("is-over", v > LIMIT);
    });
    links();
  }
  function links() {
    var W = plot.clientWidth, d = "", hot = "";
    svg.setAttribute("viewBox", "0 0 " + W + " " + allRows.length * ROW);
    if (scheduled) ORDERS.forEach(function (o) {
      var ch = chain(o);
      for (var i = 1; i < ch.length; i++) {
        var a = ch[i - 1], b = ch[i], x = ((a.s + a.dur) / HOURS) * W, x2 = (b.s / HOURS) * W + 3, y = a.y * ROW + 10, y2 = b.y * ROW + 4;
        var p = "M" + (x - 1) + " " + y + "H" + Math.max(x2, x + 3) + "V" + y2 + "m-3 -4l3 4l3 -4";
        if (sel && (a === sel || b === sel)) hot += p; else d += p;
      }
    });
    svg.innerHTML = '<path d="' + d + '"/><path class="is-hot" d="' + hot + '"/>';
    svg.classList.remove("is-in"); void svg.getBoundingClientRect(); svg.classList.add("is-in");
  }
  function select(a) {
    sel = a && a.on && !a.out ? a : null;
    acts.forEach(function (x) { x.row.classList.toggle("is-sel", x === sel); x.row.setAttribute("aria-pressed", String(x === sel)); });
    cutBtn.disabled = !sel;
    hint.textContent = sel ? sel.name + ": " + sel.dur + " h, " + fmt(sel.s) + " até " + fmt(sel.s + sel.dur, true) + "." : "Clique numa atividade para ver as ligações.";
    paint();
  }
  function say(t) { if (t) toast.textContent = t; toast.classList.toggle("is-on", !!t); }

  /* ---------- Cenas ---------- */
  var tabs = $$(".qx__tab"), shots = $$(".qx__shot"), cap = $("[data-qx-cap]"), playBtn = $("[data-qx-play]"), timers = [], cur = -1, playing = true, seen = false, levelled = false;
  var CAPS = tabs.map(function (t) { return t.getAttribute("data-cap"); });
  var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
  var clear = function () { timers.forEach(clearTimeout); timers = []; };
  function user() { if (playing) setPlay(false); }
  function setPlay(v) {
    playing = v; root.classList.toggle("is-paused", !v);
    playBtn.setAttribute("aria-label", v ? "Pausar a demonstração" : "Continuar a demonstração");
    if (!v) { clear(); finish(); }
  }
  var closeSap = function () { sap.classList.remove("is-on", "is-done"); sap.setAttribute("aria-hidden", "true"); };
  function finish() { // pausa no meio de uma cena: deixa a tela completa, nunca pela metade
    say("");
    if (cur === 3 && !acts[acts.length - 1].on) { acts.forEach(function (a) { a.on = true; }); scheduled = true; program(false); paint(); }
    if (cur === 4) $$(".sapw__row", sapRows).forEach(function (r) { r.classList.add("is-on"); });
  }
  function reset() { acts.forEach(function (a) { a.on = a.out = a.crit = false; a.s = 0; }); scheduled = levelled = false; sel = null; closeSap(); select(null); }
  function f9() { closeSap(); scheduled = true; levelled = false; program(false); paint(); cap.textContent = "F9: o P6 calcula as datas pelas ligações. A mecânica passa do limite, em vermelho no histograma."; }
  function level() { closeSap(); scheduled = levelled = true; program(true); paint(); cap.textContent = "Nivelado: o trabalho se redistribui até caber na equipe."; }
  function toSap() {
    if (!live().length) return;
    say(""); sapRows.innerHTML = "";
    live().forEach(function (a) {
      var s = when(a.s), f = when(a.s + a.dur, true), r = document.createElement("div");
      r.className = "sapw__row";
      r.innerHTML = "<span>" + a.order.id + "</span><span>" + a.op + "</span><span>" + s[0] + "/01 " + s[1] + "</span><span>" + f[0] + "/01 " + f[1] + "</span><span>✓</span>";
      sapRows.appendChild(r); a.sap = r;
    });
    sap.classList.remove("is-done"); sap.classList.add("is-on"); sap.setAttribute("aria-hidden", "false");
    cap.textContent = CAPS[4];
    live().forEach(function (a, i, l) {
      later(function () {
        acts.forEach(function (x) { x.row.classList.remove("is-send"); });
        a.row.classList.add("is-send"); a.sap.classList.add("is-on");
        if (i === l.length - 1) { sap.classList.add("is-done"); later(function () { a.row.classList.remove("is-send"); }, 500); }
      }, 700 + i * 230);
    });
  }
  function receive() {
    reset();
    acts.forEach(function (a, i) {
      later(function () { a.on = true; paint(); say("⇪ QHead · recebendo atividades " + (i + 1) + "/" + acts.length); }, 500 + i * 190);
    });
    var t = 500 + acts.length * 190;
    later(function () { say("✓ " + acts.length + " atividades recebidas"); }, t);
    later(function () { say("F9 · Programar"); f9(); }, t + 1300);
    later(function () { say("Nivelar recursos"); level(); }, t + 4900);
    later(function () { say(""); }, t + 7000);
    return t + 8200;
  }
  function show(i) {
    clear(); cur = i;
    tabs.forEach(function (t, k) { t.classList.toggle("is-active", k === i); t.setAttribute("aria-selected", String(k === i)); t.tabIndex = k === i ? 0 : -1; });
    shots.forEach(function (s, k) { s.classList.toggle("is-active", k === i); });
    var p6 = i > 2, ms = 4600;
    el.classList.toggle("is-active", p6); el.setAttribute("aria-hidden", String(!p6));
    root.classList.toggle("is-p6", p6);
    cap.textContent = CAPS[i];
    if (i === 3) ms = receive();
    if (i === 4) { if (!levelled) { acts.forEach(function (a) { a.on = true; }); level(); } toSap(); ms = 8200; }
    var bar = $("i", tabs[i]); bar.style.animation = "none"; void bar.offsetWidth; bar.style.animation = ""; bar.style.animationDuration = ms + "ms";
    if (playing) later(function () { show((i + 1) % tabs.length); }, ms);
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { playing = false; setPlay(false); show(i); });
    t.addEventListener("keydown", function (e) {
      var n = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!n) return;
      e.preventDefault(); setPlay(false); show((i + n + tabs.length) % tabs.length); tabs[cur].focus();
    });
  });
  playBtn.addEventListener("click", function () { if (playing) setPlay(false); else { setPlay(true); show(cur); } });
  $$("[data-act]", el).forEach(function (b) {
    b.addEventListener("click", function () {
      user(); clear(); finish(); var k = b.getAttribute("data-act");
      if (k === "f9") f9();
      if (k === "level") level();
      if (k === "sap") toSap();
      if (k === "cut" && sel) {
        var a = sel, ch = chain(a.order), i = ch.indexOf(a), p = ch[i - 1], n = ch[i + 1];
        a.out = true; select(null); if (levelled) program(true); else program(false); scheduled = true; paint();
        cap.textContent = "“" + a.name + "” saiu" + (p && n ? ", e “" + p.name + "” ligou direto em “" + n.name + "”." : " da rede.");
      }
    });
  });
  if ("ResizeObserver" in window) new ResizeObserver(function () { if (cur > 2) links(); }).observe(plot);
  root.classList.add("is-live");
  if (!("IntersectionObserver" in window)) { setPlay(false); show(3); return; }
  new IntersectionObserver(function (en) {
    var v = en[0].isIntersecting;
    if (v && !seen) { seen = true; show(0); }
    else if (v && playing && !timers.length) show(cur);
    else if (!v && seen && playing) { clear(); finish(); }
  }, { threshold: 0.35 }).observe($(".qx__stage"));
})();
