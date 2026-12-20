(() => {
  const S = BGGSolver;
  const WINDOW = 28;            // trimestres visibles (1 s = 1 trimestre)
  const HORIZON = 40;           // horizonte de las tablas (trimestres)
  const ANNUAL_KEYS = new Set(["rn", "pi", "spread", "spread1", "spread2", "rr"]);

  // ------------------------------------------------------------------ textos
  const MODEL_INFO = {
    baseline: {
      title: "Bernanke, Gertler & Gilchrist (1999)",
      tag: "Modelo base · Sec. 4.2",
      paragraphs: [
        "Verificación costosa de estado (CSV) dentro de un modelo Neokeynesiano. El costo del financiamiento externo depende inversamente del patrimonio neto, de modo que los shocks se amplifican por el lazo precio del capital → patrimonio → prima → inversión.",
        "Las curvas son las respuestas al impulso exactas del sistema log-lineal (ecs. 4.14–4.27) y los shocks se superponen linealmente. Pulsa un shock, elige un gráfico y el panel mostrará los números reales de la transmisión."
      ]
    },
    delay: {
      title: "Extensión: Investment Delays",
      tag: "Retardo j = 1 · Sec. 4.2.1.1",
      paragraphs: [
        "La inversión se decide un trimestre antes: E_t{q_{t+1} − φ(i_{t+1} − k_{t+1})} = 0. Por eso i_t es predeterminada (no se mueve en t = 0) mientras que q_t y la prima saltan de inmediato.",
        "El producto y la inversión responden con forma de joroba: el pico llega en t = 1 y no en t = 0, como en la Fig. 5 del paper."
      ]
    },
    heterogeneous: {
      title: "Extensión: Heterogeneous Firms",
      tag: "2 sectores · Sec. 4.2.1.2",
      paragraphs: [
        "Dos bienes intermedios agregados con una CES (a = 0.5125, ρ_CES = 0.9). Sector 1: acceso fácil al crédito (prima 1% anual, retardo j = 2). Sector 2: restringido (prima 3% anual, retardo j = 1). El costo de ajuste baja a φ = 0.10, como en el paper.",
        "Ante una baja de tasas la inversión del sector restringido reacciona casi 3 veces más que la del sector 1 (Fig. 6). Nota: la condición de arbitraje del texto impreso no se impone como ecuación extra (ver nota del panel de diagnóstico)."
      ]
    }
  };

  const CHARTS_BY_MODEL = {
    baseline: [
      { id: "y", title: "Producto (y_t)", unit: "% SS", keys: ["y"], colors: ["#e0be52"] },
      { id: "i", title: "Inversión (i_t)", unit: "% SS", keys: ["i"], colors: ["#e0be52"] },
      { id: "c", title: "Consumo (c_t)", unit: "% SS", keys: ["c"], colors: ["#c9d6ea"] },
      { id: "rn", title: "Tasa Nominal (r^n_t)", unit: "pp anual", keys: ["rn"], colors: ["#7db2ff"] },
      { id: "spread", title: "Prima Externa (s_t)", unit: "pp anual", keys: ["spread"], colors: ["#e07a5f"] },
      { id: "pi", title: "Inflación (π_t)", unit: "pp anual", keys: ["pi"], colors: ["#c78bff"] },
      { id: "n", title: "Patrimonio Neto (n_{t+1})", unit: "% SS", keys: ["n"], colors: ["#6ee0b3"] },
      { id: "q", title: "Precio del Capital (q_t)", unit: "% SS", keys: ["q"], colors: ["#e0be52"] },
      { id: "k", title: "Capital (k_t)", unit: "% SS", keys: ["k"], colors: ["#9aa7bd"] }
    ],
    heterogeneous: [
      { id: "y", title: "Producto Agregado (y_t)", unit: "% SS", keys: ["y"], colors: ["#e0be52"] },
      { id: "y_sec", title: "Producto S1 (azul) vs S2 (oro)", unit: "% SS", keys: ["y1", "y2"], colors: ["#7db2ff", "#e0be52"] },
      { id: "c", title: "Consumo (c_t)", unit: "% SS", keys: ["c"], colors: ["#c9d6ea"] },
      { id: "rn", title: "Tasa Nominal (r^n_t)", unit: "pp anual", keys: ["rn"], colors: ["#7db2ff"] },
      { id: "spread_sec", title: "Prima S1 (azul) vs S2 (rojo)", unit: "pp anual", keys: ["spread1", "spread2"], colors: ["#7db2ff", "#e07a5f"] },
      { id: "pi", title: "Inflación (π_t)", unit: "pp anual", keys: ["pi"], colors: ["#c78bff"] },
      { id: "n_sec", title: "Patrimonio S1 (azul) vs S2 (verde)", unit: "% SS", keys: ["n1", "n2"], colors: ["#7db2ff", "#6ee0b3"] },
      { id: "i_sec", title: "Inversión S1 (azul) vs S2 (oro)", unit: "% SS", keys: ["i1", "i2"], colors: ["#7db2ff", "#e0be52"] },
      { id: "i", title: "Inversión agregada (i_t)", unit: "% SS", keys: ["i"], colors: ["#e0be52"] }
    ]
  };
  CHARTS_BY_MODEL.delay = CHARTS_BY_MODEL.baseline.map((d) =>
    d.id === "y" ? { ...d, title: "Producto (y_t, j=1)" } : d.id === "i" ? { ...d, title: "Inversión (i_t, j=1)" } : d);

  const KEY_LABEL = {
    y: "y_t", y1: "y₁", y2: "y₂", i: "i_t", i1: "i₁", i2: "i₂", c: "c_t", k: "k_t", q: "q_t", n: "n_{t+1}",
    n1: "n₁", n2: "n₂", rn: "r^n_t", pi: "π_t", spread: "s_t", spread1: "s₁", spread2: "s₂"
  };

  // ------------------------------------------------------------------ documentación por variable
  function docs(id, ctx) {
    const st = ctx.st, p = ctx.p;
    const f = (v, d = 3) => v.toFixed(d);
    const D = {
      y: {
        title: "Producto Agregado (y_t)",
        derivation: "Restricción de recursos log-linealizada (ec. 4.14): es una identidad contable. El producto se mueve porque se mueven sus componentes; la oferta (ec. 4.20–4.21) determina horas y markup dado ese y.",
        eq: "y_t = \\tfrac{C}{Y}c_t + \\tfrac{I}{Y}i_t + \\tfrac{G}{Y}g_t + \\tfrac{C^e}{Y}c^e_t",
        params: [
          ["C/Y, I/Y, G/Y, Cᵉ/Y", `${f(st.CY, 2)}, ${f(st.IY, 2)}, ${f(st.GY, 2)}, ${f(st.CeY, 2)} (I/Y y C/Y salen de K/Y; Cᵉ/Y es supuesto)`],
          ["ν", "Amplifica el salto de i_t vía q_t y la prima (canal del acelerador)."],
          ["θ", "Rigidez de precios: gobierna κ y cuánto del shock nominal pasa a cantidades."]
        ]
      },
      i: {
        title: "Inversión Agregada (i_t)",
        derivation: "Se obtiene invirtiendo la condición de costos de ajuste (ec. 4.19) y la ley de movimiento del capital (ec. 4.23). Con retardo (pestaña Delay) i_t está predeterminada y solo vale esta relación desde t ≥ j.",
        eq: "i_t = k_t + \\tfrac{1}{\\varphi}\\,q_t \\qquad k_{t+1}=\\delta\\, i_t+(1-\\delta)k_t",
        params: [
          ["φ", `${f(p.varphi, 2)}: elasticidad de q respecto a I/K. 1/φ = ${f(1 / p.varphi, 1)} es la respuesta de i a q.`],
          ["δ", `${f(p.delta, 3)} trimestral (paper: 0.025).`]
        ]
      },
      c: {
        title: "Consumo (c_t)",
        derivation: "Ecuación de Euler de los hogares (ec. 4.15). El consumo de hoy es menos la suma de todas las tasas reales futuras (más el nivel de largo plazo).",
        eq: "c_t = -\\,r_{t+1} + E_t c_{t+1}",
        params: [["r_{t+1}", "Tasa real ex ante = r^n_{t+1} − E_tπ_{t+1} (Fisher)."]]
      },
      rn: {
        title: "Tasa de Interés Nominal (r^n_t)",
        derivation: "Regla de política con suavizamiento (ec. 4.25). El shock ε^{rn} entra en la misma fecha; luego la tasa decae con ρ y responde a la inflación rezagada.",
        eq: "r^n_t = \\rho\\, r^n_{t-1} + \\varsigma\\, \\pi_{t-1} + \\varepsilon^{rn}_t",
        params: [
          ["ρ", `${f(p.rho, 2)}: suavizamiento (paper: 0.90).`],
          ["ς", `${f(p.varsigma, 2)}: respuesta a π rezagada (paper: 0.11). Respuesta de largo plazo ς/(1−ρ) = ${p.rho >= 0.999 ? "∞" : f(p.varsigma / (1 - p.rho), 2)}; el principio de Taylor exige > 1 (umbral exacto verificado por conteo de raíces).`],
          ["Unidades", "El shock es de 25 pb anuales = 0.0625 pp trimestrales; los gráficos muestran la tasa anualizada (×4)."]
        ]
      },
      spread: {
        title: "Prima de Financiamiento Externo (s_t)",
        derivation: "Resultado del contrato óptimo CSV (ec. 4.17): la prima esperada sube cuando el patrimonio cae respecto al valor del capital. Mostrada anualizada (×4).",
        eq: "E_t r^k_{t+1} - r_{t+1} = -\\nu\\,[\\,n_{t+1} - (q_t + k_{t+1})\\,]",
        params: [
          ["ν", `${f(p.nu, 3)}: elasticidad de la prima al apalancamiento (ν = ψ/ψ′ del contrato; ν = 0 apaga el acelerador).`],
          ["K/N", `${f(p.kOverN, 1)}: apalancamiento de estado estacionario; entra en Γ = γR^kK/N = ${f(st.Gam, 2)}.`]
        ]
      },
      pi: {
        title: "Inflación (π_t)",
        derivation: "Curva de Phillips con precios fijados antes del shock (ec. 4.22): π_t = E_{t−1}{…}. Por eso π_0 = 0 siempre y la inflación solo reacciona desde t = 1; la regla de tasas, además, mira π_{t−1}.",
        eq: "\\pi_t = E_{t-1}\\{-\\kappa\\, x_t + \\beta\\,\\pi_{t+1}\\}",
        params: [["κ", `${f(st.kappa, 4)} = (1−θ)(1−θβ)/θ; x_t es el markup (contracíclico).`]]
      },
      n: {
        title: "Patrimonio Neto Empresarial (n_{t+1})",
        derivation: "Evolución del patrimonio de los empresarios sobrevivientes (ec. 4.24). Un retorno ex post del capital mayor al esperado se multiplica por el apalancamiento Γ.",
        eq: "n_{t+1} = \\tfrac{\\gamma R^k K}{N}\\,(r^k_t - r_t) + r_t + n_t + \\varepsilon^n_t",
        params: [
          ["Γ = γRᵏK/N", `${f(st.Gam, 2)} (γ = 0.9728, Rᵏ = R + 0.5% trimestral).`],
          ["εⁿ", "Shock de riqueza: entra directamente en n_{t+1}; la amplificación posterior es endógena."]
        ]
      },
      q: {
        title: "Precio del Capital (q_t)",
        derivation: "Condición de costos de ajuste de la q de Tobin (ec. 4.19). (La ec. 4.18 es el retorno del capital, que depende de q_{t+1} y q_t.)",
        eq: "q_t = \\varphi\\,(i_t - k_t)",
        params: [["φ", `${f(p.varphi, 2)}: curvatura del costo de ajuste; con φ > 0 una mayor inversión eleva q_t y n_{t+1}.`]]
      },
      k: {
        title: "Capital (k_t)",
        derivation: "Ley de movimiento del capital (ec. 4.23). Es predeterminado: k_0 = 0 y se acumula con retardo respecto a i_t.",
        eq: "k_{t+1} = \\delta\\, i_t + (1-\\delta)\\,k_t",
        params: [["δ", `${f(p.delta, 3)} trimestral.`]]
      },
      y_sec: {
        title: "Producto Sectorial (y₁ vs y₂)",
        derivation: "Agregador CES de los bienes intermedios (ecs. 4.29–4.30). Se usa ρ_CES = 0.9 para no confundirlo con el ρ de la regla de política.",
        eq: "Y_t = \\left[a\\,Y_{1t}^{\\rho_{CES}} + (1-a)\\,Y_{2t}^{\\rho_{CES}}\\right]^{1/\\rho_{CES}}",
        params: [["a", "0.5125 (paper, Sec. 5.2.3): ponderación del sector con acceso fácil al crédito."]]
      },
      i_sec: {
        title: "Vínculo q–Inversión por sector",
        derivation: "Condición de costos de ajuste con retardo j_i (Sec. 4.2.1.2): E_t{Q_{i,t+j_i} − [Φ′(I/K)]⁻¹} = 0. Log-linealizada es la misma relación q–i de la ec. 4.19, pero por sector y con retardos distintos.",
        eq: "E_t\\{\\,q_{i,t+j_i} - \\varphi\\,(i_{i,t+j_i} - k_{i,t+j_i})\\,\\} = 0",
        params: [
          ["j₁ = 2, j₂ = 1", "Retardos del sector 1 (fácil acceso) y del sector 2 (restringido)."],
          ["φ", `${f(p.varphi, 2)} (paper: 0.10 en esta variante).`]
        ]
      },
      spread_sec: {
        title: "Prima por sector (s₁ vs s₂)",
        derivation: "Misma ec. 4.17 en cada sector con su propia elasticidad ν_i y apalancamiento (K/N)_i. Primas de estado estacionario: 1% (S1) y 3% (S2) anual.",
        eq: "E_t r^k_{i,t+1} - r_{t+1} = -\\nu_i\\,[\\,n_{i,t+1} - (q_{i,t} + k_{i,t+1})\\,]",
        params: [["ν_i", `ν₁ = ${f(p.nu * S.FIXED.nuRel[0], 3)}, ν₂ = ${f(p.nu * S.FIXED.nuRel[1], 3)} (cociente calculado con el contrato CSV del Ap. A; son aproximados).`]]
      },
      n_sec: {
        title: "Patrimonio por sector (n₁ vs n₂)",
        derivation: "Ec. 4.24 aplicada a cada sector, con Γ_i = γ R^k_i (K/N)_i.",
        eq: "n_{i,t+1} = \\Gamma_i\\,(r^k_{i,t} - r_t) + r_t + n_{i,t} + \\varepsilon^n_t",
        params: [["Γ_i", `Γ₁ = ${f(0.9728 * (st.R + S.FIXED.spreadSec[0]) * p.kOverN * S.FIXED.knRel[0], 2)}, Γ₂ = ${f(0.9728 * (st.R + S.FIXED.spreadSec[1]) * p.kOverN * S.FIXED.knRel[1], 2)}.`]]
      }
    };
    return D[id] || D.y;
  }

  // ------------------------------------------------------------------ estado
  let model = "baseline";
  let params = { ...S.getDefaultsForModel(model) };
  let sol = null;
  let cacheNoFA = null;
  const cachePaper = {};
  let events = [];
  let lastEvent = null;
  let selectedChartId = null;
  let showNoFA = false;
  let tSec = 0;
  let lastTs = null;
  let chartRefs = [];
  let dirtyAt = null;          // marca de tiempo del último cambio de slider pendiente de recalcular
  let sensToken = 0;
  const sensCache = new Map();

  // ------------------------------------------------------------------ DOM
  const $ = (id) => document.getElementById(id);
  const landingView = $("landing-view"), labView = $("lab-view");
  const statusBadge = $("status-badge");
  const shocksContainer = $("shocks-container"), paramsContainer = $("params-container");
  const chartsGrid = $("charts-grid");
  const expModeTag = $("exp-mode-tag"), expTitle = $("exp-title"), expBody = $("exp-body");
  const btnNoFA = $("btn-nofa");

  // ------------------------------------------------------------------ utilidades numéricas
  function renderLatex(tex) {
    if (window.katex) return window.katex.renderToString(tex, { throwOnError: false, displayMode: true });
    return tex.replace(/\\[a-zA-Z]+/g, "").replace(/[{}]/g, "");
  }
  const sgn = (v, d = 2) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
  const cls = (v) => (Math.abs(v) < 0.005 ? "flat" : v > 0 ? "pos" : "neg");
  function arrow(v, eps = 0.005) { return Math.abs(v) < eps ? "≈" : v > 0 ? "↑" : "↓"; }
  function unitOf(key) { return ANNUAL_KEYS.has(key) ? "pp anual" : "%"; }
  function pct(v) {
    if (!Number.isFinite(v)) return "—";
    return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0) + "%";
  }

  function irfVal(solObj, id, key, tau) {
    if (tau < 0 || !solObj || !solObj.irf || !solObj.irf[id]) return 0;
    const arr = solObj.irf[id][key];
    if (!arr) return 0;
    const T = arr.length - 1;
    if (tau >= T) return arr[T];
    const i = Math.floor(tau), f = tau - i;
    return arr[i] * (1 - f) + arr[i + 1] * f;
  }
  function seriesAt(solObj, key, t) {
    let v = 0;
    for (const e of events) v += e.amount * irfVal(solObj, e.id, key, t - e.t0);
    return v;
  }
  function scaled(solObj, shockId, key, amount, len = HORIZON + 1) {
    const arr = solObj.irf[shockId][key];
    const out = [];
    for (let t = 0; t < len; t++) out.push(amount * arr[Math.min(t, arr.length - 1)]);
    return out;
  }
  function stats(arr) {
    let peak = 0, peakT = 0;
    for (let t = 0; t < arr.length; t++) if (Math.abs(arr[t]) > Math.abs(peak) + 1e-12) { peak = arr[t]; peakT = t; }
    let cum = 0;
    for (let t = 0; t < 12; t++) cum += arr[t];
    let half = null;
    if (Math.abs(peak) > 1e-9) for (let t = peakT + 1; t < arr.length; t++) if (Math.abs(arr[t]) <= Math.abs(peak) / 2) { half = t - peakT; break; }
    return { impact: arr[0], peak, peakT, cum, half, lr: arr[arr.length - 1] };
  }

  // ------------------------------------------------------------------ cómputo del modelo
  function getNoFA() {
    if (!cacheNoFA) cacheNoFA = S.solve({ ...params, nu: 0 }, model, { determinacy: false, convergence: false });
    return cacheNoFA;
  }
  function getPaper() {
    if (!cachePaper[model]) cachePaper[model] = S.solve(S.getDefaultsForModel(model), model, { determinacy: false, convergence: false });
    return cachePaper[model];
  }
  function paramsDiffer() {
    const d = S.getDefaultsForModel(model);
    return S.PARAM_DEFS.filter((def) => Math.abs(params[def.key] - d[def.key]) > 1e-9);
  }

  function recompute(full) {
    sol = S.solve(params, model, { convergence: full });
    cacheNoFA = null;
    updateStatus();
    dirtyAt = null;
  }

  function updateStatus() {
    const d = sol.determinacy;
    let text, klass = "stable";
    const lr = d.taylorLR === Infinity ? "∞" : d.taylorLR.toFixed(2);
    if (d.status === "determinate") {
      text = `Equilibrio único · |λ|>1: ${d.unstable} = saltos ${d.jumpers}`;
      if (sol.convErr > 0.03) { text += " · ⚠ convergencia lenta"; klass = "warn"; }
    } else if (d.status === "indeterminate") {
      text = `Indeterminación · |λ|>1: ${d.unstable} < saltos ${d.jumpers}`; klass = "unstable";
    } else if (d.status === "explosive") {
      text = `Sin solución acotada · |λ|>1: ${d.unstable} > saltos ${d.jumpers}`; klass = "unstable";
    } else { text = "Sistema singular"; klass = "unstable"; }
    statusBadge.className = "status-badge " + klass;
    statusBadge.textContent = text;
    statusBadge.title = `Conteo de raíces por el principio del argumento. Taylor de largo plazo ς/(1−ρ) = ${lr} (debe ser > 1). Clic para ver el diagnóstico.`;
    chartRefs.forEach((r) => r.card.classList.toggle("exploding", d.status !== "determinate"));
    updateParamNotes();
  }

  // ------------------------------------------------------------------ shocks
  function renderShocks() {
    shocksContainer.innerHTML = "";
    S.SHOCK_DEFS.forEach((s) => {
      const row = document.createElement("div");
      row.className = "shock-row";
      row.innerHTML = `
        <div class="shock-info"><span class="shock-name">${s.name}</span><span class="shock-sym">${s.sym}</span></div>
        <div class="shock-btns">
          <button class="shock-btn" data-shock="${s.id}" data-sign="-1" aria-label="Shock negativo ${s.name}">−</button>
          <button class="shock-btn" data-shock="${s.id}" data-sign="1" aria-label="Shock positivo ${s.name}">+</button>
        </div>`;
      shocksContainer.appendChild(row);
    });
    shocksContainer.querySelectorAll(".shock-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const def = S.SHOCK_DEFS.find((d) => d.id === btn.dataset.shock);
        const sign = Number(btn.dataset.sign);
        const ev = { t0: tSec, id: def.id, amount: sign * def.step };
        events.push(ev);
        if (events.length > 300) events.shift();
        lastEvent = ev;
        renderPanel({ sens: true });
      });
    });
  }

  // ------------------------------------------------------------------ parámetros
  function decimalsOf(def) { return def.step < 0.01 ? 3 : def.step < 0.1 ? 2 : 1; }
  function renderParams() {
    paramsContainer.innerHTML = "";
    S.PARAM_DEFS.forEach((def) => {
      const item = document.createElement("div");
      item.className = "param-item";
      item.innerHTML = `
        <div class="param-top">
          <span class="param-label"><code>${def.sym}</code>${def.label}</span>
          <span class="param-val" id="val-${def.key}">${params[def.key].toFixed(decimalsOf(def))}</span>
        </div>
        <input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${params[def.key]}" data-key="${def.key}" />
        ${def.key === "varsigma" ? '<div class="param-note" id="note-varsigma"></div>' : ""}`;
      paramsContainer.appendChild(item);
    });
    paramsContainer.querySelectorAll('input[type="range"]').forEach((input) => {
      input.addEventListener("input", () => {
        const def = S.PARAM_DEFS.find((d) => d.key === input.dataset.key);
        params[def.key] = Number(input.value);
        $(`val-${def.key}`).textContent = params[def.key].toFixed(decimalsOf(def));
        updateParamNotes();
        dirtyAt = performance.now();
      });
      input.addEventListener("change", () => { recompute(true); renderPanel({ sens: true }); });
    });
    updateParamNotes();
  }

  function updateParamNotes() {
    const note = $("note-varsigma");
    if (!note) return;
    const lr = params.rho >= 0.999 ? Infinity : params.varsigma / (1 - params.rho);
    const bad = lr <= 1 + 1e-9;
    note.textContent = `ς/(1−ρ) = ${lr === Infinity ? "∞" : lr.toFixed(2)} · Taylor exige > 1`;
    note.classList.toggle("bad", bad);
    $("val-varsigma").classList.toggle("bad", bad);
  }

  // ------------------------------------------------------------------ gráficos
  function renderChartsGrid() {
    chartsGrid.innerHTML = "";
    chartRefs = [];
    CHARTS_BY_MODEL[model].forEach((def) => {
      const card = document.createElement("div");
      card.className = "chart-card" + (selectedChartId === def.id ? " selected" : "");
      card.innerHTML = `
        <div class="chart-head"><span class="chart-title">${def.title}</span><span class="chart-live-val">0.00 ${def.unit}</span></div>
        <div class="chart-canvas-wrap"><canvas></canvas></div>`;
      card.addEventListener("click", () => {
        selectedChartId = def.id;
        document.querySelectorAll(".chart-card").forEach((c) => c.classList.remove("selected"));
        card.classList.add("selected");
        renderPanel({ sens: true });
      });
      chartsGrid.appendChild(card);
      const canvas = card.querySelector("canvas");
      chartRefs.push({ def, card, canvas, ctx: canvas.getContext("2d"), liveEl: card.querySelector(".chart-live-val") });
    });
    resizeAllCanvases();
    if (sol) updateStatus();
  }

  function resizeAllCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    chartRefs.forEach((ref) => {
      const rect = ref.canvas.parentElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      ref.canvas.width = Math.floor(rect.width * dpr);
      ref.canvas.height = Math.floor(rect.height * dpr);
      ref.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    });
  }

  function drawChart(ref, now) {
    const { ctx, canvas, def, liveEl } = ref;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    ctx.clearRect(0, 0, w, h);

    const padL = 38, padR = 8, padT = 8, padB = 14;
    const pw = w - padL - padR, ph = h - padT - padB;
    const tStart = now - WINDOW;
    const N = Math.max(60, Math.min(220, Math.floor(pw / 3)));
    const ts = [];
    for (let i = 0; i <= N; i++) ts.push(tStart + (WINDOW * i) / N);

    const main = def.keys.map((k) => ts.map((t) => seriesAt(sol, k, t)));
    let ghost = null;
    if (showNoFA && sol.reliable) {
      const nf = getNoFA();
      ghost = def.keys.map((k) => ts.map((t) => seriesAt(nf, k, t)));
    }
    let maxAbs = 0.25;
    for (const arr of main) for (const v of arr) if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    if (ghost) for (const arr of ghost) for (const v of arr) if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    maxAbs *= 1.15;

    const xOf = (t) => padL + ((t - tStart) / WINDOW) * pw;
    const yOf = (v) => padT + ph * 0.5 - (v / maxAbs) * (ph * 0.46);

    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (const frac of [0.2, 0.5, 0.8]) {
      const yy = padT + ph * frac;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(padL + pw, yy); ctx.stroke();
    }
    // marcas de shock
    ctx.strokeStyle = "rgba(224,190,82,0.22)";
    for (const e of events) {
      if (e.t0 < tStart || e.t0 > now) continue;
      const xx = xOf(e.t0);
      ctx.beginPath(); ctx.moveTo(xx, padT); ctx.lineTo(xx, padT + ph); ctx.stroke();
    }
    const y0 = yOf(0);
    ctx.strokeStyle = "rgba(201,162,39,0.28)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(padL, y0); ctx.lineTo(padL + pw, y0); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(154,167,189,0.85)";
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(maxAbs.toFixed(2), padL - 4, padT + 4);
    ctx.fillText("0.00", padL - 4, y0);
    ctx.fillText((-maxAbs).toFixed(2), padL - 4, padT + ph - 4);

    const drawLine = (vals, color, width, dash) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
      ctx.beginPath();
      for (let i = 0; i < vals.length; i++) {
        const xx = xOf(ts[i]), yy = yOf(vals[i]);
        if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
      }
      ctx.stroke(); ctx.setLineDash([]);
    };
    if (ghost) ghost.forEach((arr) => drawLine(arr, "rgba(200,210,225,0.55)", 1.3, [5, 4]));
    main.forEach((arr, idx) => drawLine(arr, def.colors[idx], 1.9));

    const last = main[0][main[0].length - 1];
    liveEl.textContent = `${Math.abs(last) < 0.005 ? "" : last > 0 ? "+" : ""}${last.toFixed(2)} ${def.unit}`;
  }

  // ------------------------------------------------------------------ panel derecho
  function setPanel(tag, title, html) {
    expModeTag.textContent = tag;
    expTitle.textContent = title;
    expBody.innerHTML = html;
  }

  function renderDefaultExplanation() {
    const info = MODEL_INFO[model];
    setPanel(info.tag, info.title, info.paragraphs.map((p) => `<p>${p}</p>`).join("") +
      `<p class="muted-note">Calibración: la del paper (Sec. 5) salvo supuestos explícitos: markup X = 1.1, Cᵉ/Y = 0.01. Valores de σ² = 0.28 y μ = 0.12 del Ap. A solo se usan para el cociente ν₁:ν₂ y (K/N)₁:(K/N)₂ de la variante de firmas heterogéneas.</p>`);
  }

  function renderDiagnostic() {
    const d = sol.determinacy;
    const lr = d.taylorLR === Infinity ? "∞" : d.taylorLR.toFixed(2);
    let title, tag, body = "";
    if (d.status === "determinate") {
      tag = "Diagnóstico · Blanchard-Kahn"; title = "Equilibrio único";
      body += `<div class="ok-box"><strong>${d.unstable} raíces con |λ| > 1 = ${d.jumpers} variables de salto</strong> (c_t, q_t, π_{t+1}${d.jumpers === 4 ? ", q₂" : ""}). El sistema tiene una única trayectoria acotada.</div>`;
    } else {
      tag = "Singularidad detectada";
      title = d.status === "indeterminate" ? "Indeterminación" : d.status === "explosive" ? "Sin trayectoria acotada" : "Sistema singular";
      body += `<div class="alert-box"><strong>${d.detail}</strong></div>`;
      body += `<p>Los gráficos muestran la solución del problema de horizonte finito (80 trimestres), que es <strong>una</strong> de las trayectorias posibles (o ninguna acotada); no es una predicción del modelo.</p>`;
    }
    body += `<div class="metrics"><table class="mtable"><tr><th>Criterio</th><th>Valor</th><th></th></tr>
      <tr><td>ς/(1−ρ) (Taylor)</td><td class="${d.taylorOK ? "pos" : "neg"}">${lr}</td><td>debe ser &gt; 1</td></tr>
      <tr><td>Raíces |λ|&gt;1</td><td>${d.unstable ?? "—"}</td><td>saltos: ${d.jumpers}</td></tr>
      <tr><td>Raíces 0&lt;|λ|&lt;1</td><td>${d.stable ?? "—"}</td><td></td></tr></table></div>`;
    if (d.status === "indeterminate") body += `<p>Con ρ = ${params.rho.toFixed(2)} necesitas ς &gt; 1−ρ = ${(1 - params.rho).toFixed(2)}. También puedes subir ρ (con ς fijo, ς/(1−ρ) crece). Con los valores del paper (ρ = 0.90) el umbral es ς = 0.10, no un número fijo: depende de ρ.</p>`;
    if (d.status === "explosive") body += `<p>Reduce <strong>ν</strong> o <strong>K/N</strong>: el factor de autocorrección del patrimonio (1 − Γν, con Γ = γR<sup>k</sup>K/N) deja de ser estable.</p>`;
    body += `<p class="muted-note">En el rango de sliders del paper (ν ≤ 0.25, K/N ≤ 5.5) el acelerador por sí solo no desestabiliza el modelo; lo que rompe la determinación es la regla de política. La explosión por acelerador aparece con ν y K/N muy altos (p. ej. ν ≥ 0.5 con K/N = 5.5).</p>`;
    if (model === "heterogeneous") body += `<p class="muted-note">Nota sobre el paper: la condición «E_t{[R^k₁ − R^k₂]βC_t/C_{t+1}} = 0» impresa en la Sec. 4.2.1.2 no puede imponerse literalmente junto con primas de estado estacionario distintas (1% vs 3%), y sobreidentifica el sistema; aquí cada sector tiene su contrato (4.17) y su vínculo q–i.</p>`;
    setPanel(tag, title, body);
  }

  function renderVarExplanation(chartId, hint) {
    const st = S.steady(params);
    const doc = docs(chartId, { st, p: params });
    const glossary = doc.params.map(([k, v]) => `<div class="param-glossary-item"><code>${k}</code> ${v}</div>`).join("");
    setPanel("Ecuación estructural", doc.title,
      `<p>${doc.derivation}</p><div class="eq-box">${renderLatex(doc.eq)}</div><div class="param-glossary">${glossary}</div>` +
      (hint ? `<p class="muted-note">${hint}</p>` : ""));
  }

  function shockLabel(ev) {
    const def = S.SHOCK_DEFS.find((d) => d.id === ev.id);
    if (ev.id === "rn") return `ε^rn = ${sgn(ev.amount, 4)} pp trim. (${sgn(ev.amount * 4, 2)} pp anual)`;
    return `ε^${ev.id} = ${sgn(ev.amount, 2)}% · ${def.name}`;
  }

  // Cadena causal con valores reales del último shock (todas las magnitudes salen de la IRF)
  function buildChain(ev, keys) {
    const I = sol.irf[ev.id];
    const v = (k, t) => ev.amount * I[k][t];
    const out = [];
    out.push({ txt: shockLabel(ev), v: ev.amount });
    if (ev.id === "rn") {
      out.push({ txt: `r^n_0 = ${sgn(v("rn", 0))} pp anual → tasa real r_1 = ${sgn(v("rr", 1))} pp anual (persistencia ρ)`, v: v("rn", 0) });
      out.push({ txt: `Euler: c_0 = ${sgn(v("c", 0))}%`, v: v("c", 0) });
    } else if (ev.id === "a") {
      out.push({ txt: `TFP a_t = ${sgn(ev.amount)}% (ρₐ = ${params.rhoA.toFixed(2)}) → horas h_0 = ${sgn(v("h", 0))}%, markup x_0 = ${sgn(v("x", 0))}%`, v: ev.amount });
      out.push({ txt: `Euler: c_0 = ${sgn(v("c", 0))}%`, v: v("c", 0) });
    } else if (ev.id === "g") {
      out.push({ txt: `Efecto mecánico: (G/Y)g_0 = ${sgn(v("gY", 0))} pp de y; en equilibrio general c_0 = ${sgn(v("c", 0))}%`, v: ev.amount });
    } else {
      out.push({ txt: `n_1 = ${sgn(v("n", 0))}% (shock + multiplicador: el retorno del capital sube y se apalanca ×Γ)`, v: v("n", 0) });
    }
    out.push({ txt: `Precio del capital q_0 = ${sgn(v("q", 0))}% ; patrimonio n_1 = ${sgn(v("n", 0))}%`, v: v("q", 0) });
    out.push({ txt: `Prima s_0 = ${sgn(v("spread", 0))} pp anual`, v: v("spread", 0) });
    out.push({ txt: `Inversión i_0 = ${sgn(v("i", 0))}%${model !== "baseline" && Math.abs(v("i", 0)) < 1e-9 ? " (predeterminada)" : ""} ; producto y_0 = ${sgn(v("y", 0))}%`, v: v("y", 0) });
    return out;
  }

  function fmtMetric(x, key) { return `${sgn(x, 2)}`; }

  function metricsTable(ev, keys) {
    const nf = getNoFA();
    let html = "";
    for (const key of keys) {
      const a = stats(scaled(sol, ev.id, key, ev.amount));
      const b = stats(scaled(nf, ev.id, key, ev.amount));
      const ratio = (x, y) => (Math.abs(y) < 1e-3 * Math.max(1e-9, Math.abs(x)) + 1e-6 ? "n/a" : (x / y).toFixed(2) + "×");
      const rows = [
        ["Impacto (t=0)", a.impact, b.impact],
        [`Pico (t=${a.peakT})`, a.peak, b.peak],
        ["Acum. 12 trim.", a.cum, b.cum],
        ["Largo plazo (t=40)", a.lr, b.lr]
      ];
      html += `<div class="sub-h"><span class="var">${KEY_LABEL[key] || key}</span> <span class="unit">${unitOf(key)}</span> · vida media ${a.half ?? ">40"} trim. (con) / ${b.half ?? ">40"} (sin)</div>
        <table class="mtable"><tr><th></th><th>Con acel.</th><th>Sin (ν=0)</th><th>Amplif.</th></tr>` +
        rows.map(([l, x, y]) => `<tr><td>${l}</td><td class="${cls(x)}">${sgn(x)}</td><td>${sgn(y)}</td><td>${ratio(x, y)}</td></tr>`).join("") + "</table>";
    }
    return html;
  }

  function decomposition(ev, chartId) {
    const I = sol.irf[ev.id], a = ev.amount;
    const g = (k, t) => a * I[k][Math.min(t, I[k].length - 1)];
    const st = S.steady(params);
    const two = model === "delay" ? [1, 4] : [0, 4];
    let title = "", formula = "", cols = two, rows = [], totalLabel = "Total";
    const sum = (arrs) => arrs.reduce((s, x) => s + x, 0);
    switch (chartId) {
      case "y":
        title = "Contribución a y"; formula = "y = (C/Y)c + (I/Y)i + (G/Y)g + (Cᵉ/Y)cᵉ"; cols = [0, 4, 12];
        rows = [["(C/Y)·c", (t) => g("cY", t)], ["(I/Y)·i", (t) => g("iY", t)], ["(G/Y)·g", (t) => g("gY", t)], ["(Cᵉ/Y)·cᵉ", (t) => g("ceY", t)]];
        totalLabel = "y_t"; break;
      case "i":
        if (model === "heterogeneous") return null;
        title = "Descomposición de i_t"; formula = "i = k + q/φ";
        rows = [["k_t", (t) => g("k", t)], ["q_t/φ", (t) => g("q", t) / params.varphi]]; totalLabel = "i_t"; break;
      case "q":
        if (model === "heterogeneous") return null;
        title = "Descomposición de q_t"; formula = "q = φ·i − φ·k";
        rows = [["φ·i_t", (t) => params.varphi * g("i", t)], ["−φ·k_t", (t) => -params.varphi * g("k", t)]]; totalLabel = "q_t"; break;
      case "spread":
        if (model === "heterogeneous") return null;
        title = "Descomposición de s_t (anualizada)"; formula = "s = −ν[n − q − k]·4";
        rows = [["−ν·n_{t+1}", (t) => -4 * params.nu * g("n", t)], ["+ν·q_t", (t) => 4 * params.nu * g("q", t)], ["+ν·k_{t+1}", (t) => 4 * params.nu * g("k", t + 1)]];
        totalLabel = "s_t"; break;
      case "n":
        if (model === "heterogeneous") return null;
        title = "Descomposición de n_{t+1}"; formula = "n′ = Γ(rᵏ − r) + r + n + εⁿ";
        rows = [["Γ·(rᵏ_t − r_t)", (t) => st.Gam * (g("rk", t) - g("rr", t) / 4)], ["r_t", (t) => g("rr", t) / 4],
          ["n_t", (t) => (t === 0 ? 0 : g("n", t - 1))], ["εⁿ", (t) => (t === 0 && ev.id === "n" ? a : 0)]];
        totalLabel = "n_{t+1}"; break;
      case "rn":
        title = "Descomposición de r^n_t (anual)"; formula = "rⁿ = ρ·rⁿ₋₁ + ς·π₋₁ + 4ε"; cols = [0, 1, 4];
        rows = [["ρ·r^n_{t−1}", (t) => (t === 0 ? 0 : params.rho * g("rn", t - 1))], ["ς·π_{t−1}", (t) => (t === 0 ? 0 : params.varsigma * g("pi", t - 1))],
          ["ε^rn (×4)", (t) => (t === 0 && ev.id === "rn" ? 4 * a : 0)]];
        totalLabel = "r^n_t"; break;
      case "pi":
        title = "Descomposición de π_t (anual)"; formula = "π = −κ·x + β·π₊₁"; cols = [1, 4, 8];
        rows = [["−κ·x_t (×4)", (t) => -4 * st.kappa * g("x", t)], ["β·π_{t+1}", (t) => params.beta * g("pi", t + 1)]]; totalLabel = "π_t"; break;
      case "k":
        if (model === "heterogeneous") return null;
        title = "Descomposición de k_t"; formula = "k = δ·i₋₁ + (1−δ)·k₋₁"; cols = [1, 4, 12];
        rows = [["δ·i_{t−1}", (t) => params.delta * g("i", t - 1)], ["(1−δ)·k_{t−1}", (t) => (1 - params.delta) * g("k", t - 1)]]; totalLabel = "k_t"; break;
      case "c": {
        title = "Euler: c_0 = −Σ r_j + c_∞"; formula = "c₀ = −Σ_{j≥1} r_j + c_∞";
        const sr = sum(Array.from({ length: 200 }, (_, j) => (j >= 1 ? g("rr", j) / 4 : 0)));
        const cinf = g("c", 200);
        return { title, formula, cols: ["—"], rows: [["−Σ r_j (trim.)", [-sr]], ["c_∞", [cinf]]], totals: [g("c", 0)], totalLabel: "c_0" };
      }
      default: return null;
    }
    const vals = rows.map(([l, f]) => [l, cols.map((t) => f(t))]);
    const totals = cols.map((t) => (chartId === "y" ? g("y", t) : chartId === "i" ? g("i", t)
      : chartId === "q" ? g("q", t) : chartId === "spread" ? g("spread", t) : chartId === "n" ? g("n", t)
      : chartId === "rn" ? g("rn", t) : chartId === "pi" ? g("pi", t) : g("k", t)));
    return { title, formula, cols: cols.map((t) => `t=${t}`), rows: vals, totals, totalLabel };
  }

  function decompTable(dc) {
    const max = Math.max(1e-9, ...dc.rows.flatMap(([, vs]) => vs.map(Math.abs)), ...dc.totals.map(Math.abs));
    let html = `<div class="sub-h">${dc.title}</div><div class="formula-line">${dc.formula}</div><table class="mtable"><tr><th></th>${dc.cols.map((c) => `<th>${c}</th>`).join("")}</tr>`;
    for (const [l, vs] of dc.rows) html += `<tr><td>${l}</td>${vs.map((x) => `<td class="${cls(x)}">${sgn(x)}</td>`).join("")}</tr>`;
    html += `<tr class="total"><td>${dc.totalLabel}</td>${dc.totals.map((x) => `<td class="${cls(x)}">${sgn(x)}</td>`).join("")}</tr></table>`;
    return html;
  }

  function vsPaperBlock(ev, keys) {
    const diff = paramsDiffer();
    if (!diff.length) return `<div class="sub-h">Frente a la calibración del paper</div><p class="muted-note">Estás en los valores del paper: no hay cambios que comparar.</p>`;
    const pap = getPaper();
    const dparams = S.getDefaultsForModel(model);
    const chg = diff.map((d) => {
      const rel = dparams[d.key] !== 0 ? (params[d.key] - dparams[d.key]) / Math.abs(dparams[d.key]) : NaN;
      return `<span class="chg"><code>${d.sym}</code> ${dparams[d.key].toFixed(decimalsOf(d))}→${params[d.key].toFixed(decimalsOf(d))} (${pct(rel)})</span>`;
    }).join("");
    let html = `<div class="sub-h">Cambio frente a la calibración del paper</div><div class="chg-row">${chg}</div>`;
    for (const key of keys) {
      const a = stats(scaled(sol, ev.id, key, ev.amount)), b = stats(scaled(pap, ev.id, key, ev.amount));
      const rel = (x, y) => (Math.abs(y) < 1e-9 ? NaN : (x - y) / Math.abs(y));
      html += `<table class="mtable"><tr><th class="var">${KEY_LABEL[key] || key}</th><th>Paper</th><th>Actual</th><th>Δ</th></tr>` +
        [["Impacto", a.impact, b.impact], ["Pico", a.peak, b.peak], ["Acum. 12", a.cum, b.cum]]
          .map(([l, x, y]) => `<tr><td>${l}</td><td>${sgn(y)}</td><td class="${cls(x)}">${sgn(x)}</td><td>${pct(rel(x, y))}</td></tr>`).join("") + "</table>";
    }
    return html;
  }

  function renderQuant(opts = {}) {
    const ev = lastEvent;
    const def = CHARTS_BY_MODEL[model].find((d) => d.id === selectedChartId);
    const keys = def.keys;
    const st = S.steady(params);
    const doc = docs(selectedChartId, { st, p: params });
    const chain = buildChain(ev, keys);
    const chainHTML = chain.map((s, i) => `${i ? '<div class="chain-arrow">↓</div>' : ""}<div class="chain-step"><b class="dir">${arrow(s.v)}</b> ${s.txt}</div>`).join("");
    const dc = decomposition(ev, selectedChartId);

    expModeTag.textContent = "Estática comparativa · cuantitativa";
    expTitle.textContent = doc.title;
    expBody.innerHTML = `
      <p class="muted-note">Último shock pulsado (solo su efecto; los gráficos suman todos los shocks). Valores en % del estado estacionario o pp anualizados.</p>
      <div class="chain-box">${chainHTML}</div>
      <div class="sub-h">Respuesta de la variable seleccionada</div>
      ${metricsTable(ev, keys)}
      ${dc ? decompTable(dc) : ""}
      ${vsPaperBlock(ev, keys)}
      <div id="sens-slot"></div>
      <details class="eq-details"><summary>Ecuación y parámetros</summary>
        <p>${doc.derivation}</p><div class="eq-box">${renderLatex(doc.eq)}</div>
        <div class="param-glossary">${doc.params.map(([k, v]) => `<div class="param-glossary-item"><code>${k}</code> ${v}</div>`).join("")}</div>
      </details>`;
    if (opts.sens) startSensitivity(ev, def);
    else paintSensitivity(ev, def);
  }

  // Sensibilidad local: +10% en cada parámetro → cambio % del pico y del acumulado
  function sensKey(ev, def) { return `${model}|${JSON.stringify(params)}|${ev.id}|${def.id}`; }
  function paintSensitivity(ev, def, pending) {
    const slot = $("sens-slot");
    if (!slot) return;
    const rows = sensCache.get(sensKey(ev, def));
    if (!rows) { slot.innerHTML = `<div class="sub-h">Sensibilidad local</div><p class="muted-note">${pending ? "Calculando…" : "—"}</p>`; return; }
    const shown = rows.filter((r) => Math.abs(r.dPeak) > 5e-4 || Math.abs(r.dCum) > 5e-4).sort((a, b) => Math.abs(b.dPeak) - Math.abs(a.dPeak)).slice(0, 6);
    const maxAbs = Math.max(0.01, ...shown.map((r) => Math.abs(r.dPeak)));
    slot.innerHTML = `<div class="sub-h">Sensibilidad local de <span class="var">${KEY_LABEL[def.keys[0]] || def.keys[0]}</span> <span class="unit">(por cada +10% del parámetro)</span></div>` +
      (shown.length ? shown.map((r) => `<div class="sens-row"><span class="sens-name"><code>${r.sym}</code></span>
        <span class="sens-bar"><i class="${r.dPeak >= 0 ? "up" : "down"}" style="width:${Math.min(100, (Math.abs(r.dPeak) / maxAbs) * 100)}%"></i></span>
        <span class="sens-val ${cls(r.dPeak)}">${pct(r.dPeak)} pico · ${pct(r.dCum)} acum.</span></div>`).join("") : '<p class="muted-note">Ningún parámetro mueve esta variable más de 0.05% ante +10%.</p>') +
      `<p class="muted-note">Cada fila re-resuelve el modelo completo moviendo ese parámetro (hasta ±10%, acotado al rango del slider) y reescala linealmente a «+10%». Cambios grandes pueden ser no lineales.</p>`;
  }

  function startSensitivity(ev, def) {
    const token = ++sensToken;
    if (sensCache.has(sensKey(ev, def))) { paintSensitivity(ev, def); return; }
    paintSensitivity(ev, def, true);
    const key = sensKey(ev, def);
    const k0 = def.keys[0];
    const base = stats(scaled(sol, ev.id, k0, ev.amount));
    const list = S.PARAM_DEFS.filter((d) => params[d.key] !== 0);
    const out = [];
    let i = 0;
    const step = () => {
      if (token !== sensToken) return;
      if (i >= list.length) { sensCache.set(key, out); paintSensitivity(ev, def); return; }
      const d = list[i++];
      const v0 = params[d.key];
      const upRoom = (d.max - v0) / v0, downRoom = (v0 - d.min) / v0;
      const sign = upRoom >= Math.min(0.1, downRoom) ? 1 : -1;
      const rel = Math.max(1e-3, Math.min(0.1, sign > 0 ? upRoom : downRoom));
      const scale = 0.1 / rel;                       // se reescala linealmente a "+10%"
      const p2 = { ...params, [d.key]: v0 * (1 + sign * rel) };
      const r2 = S.solve(p2, model, { convergence: false });
      if (r2.reliable && !r2.singular) {
        const s2 = stats(scaled(r2, ev.id, k0, ev.amount));
        const rp = Math.abs(base.peak) < 1e-9 ? 0 : (s2.peak - base.peak) / Math.abs(base.peak) * sign * scale;
        const rc = Math.abs(base.cum) < 1e-9 ? 0 : (s2.cum - base.cum) / Math.abs(base.cum) * sign * scale;
        out.push({ sym: d.sym, dPeak: rp, dCum: rc });
      }
      setTimeout(step, 0);
    };
    setTimeout(step, 30);
  }

  function renderPanel(opts = {}) {
    if (!sol) return;
    if (sol.determinacy.status !== "determinate") { renderDiagnostic(); return; }
    if (selectedChartId && lastEvent) { renderQuant(opts); return; }
    if (selectedChartId) { renderVarExplanation(selectedChartId, "Pulsa un shock para ver la estática comparativa cuantitativa de esta variable."); return; }
    renderDefaultExplanation();
  }

  // ------------------------------------------------------------------ ciclo
  function loop(ts) {
    if (lastTs === null) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    if (labView.classList.contains("active")) {
      if (dirtyAt !== null && performance.now() - dirtyAt > 90) {
        recompute(false);
        if (selectedChartId && lastEvent && sol.determinacy.status === "determinate") renderQuant({ sens: false });
        else if (sol.determinacy.status !== "determinate") renderDiagnostic();
      }
      tSec += dt;
      chartRefs.forEach((ref) => drawChart(ref, tSec));
    }
    requestAnimationFrame(loop);
  }

  function resetAll(keepModel) {
    params = { ...S.getDefaultsForModel(model) };
    events = []; lastEvent = null; selectedChartId = null; tSec = 0;
    renderParams();
    recompute(true);
    renderChartsGrid();
    renderPanel();
  }

  function init() {
    renderShocks();
    renderParams();
    recompute(true);
    renderChartsGrid();
    renderDefaultExplanation();

    $("btn-start").addEventListener("click", () => {
      landingView.classList.remove("active");
      labView.classList.add("active");
      resizeAllCanvases();
    });
    $("btn-back").addEventListener("click", () => {
      labView.classList.remove("active");
      landingView.classList.add("active");
    });
    $("btn-reset-all").addEventListener("click", () => resetAll());
    $("btn-reset-params").addEventListener("click", () => {
      params = { ...S.getDefaultsForModel(model) };
      renderParams();
      recompute(true);
      renderPanel({ sens: true });
    });
    statusBadge.addEventListener("click", () => renderDiagnostic());
    btnNoFA.addEventListener("click", () => {
      showNoFA = !showNoFA;
      btnNoFA.classList.toggle("active", showNoFA);
    });
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        model = btn.dataset.model;
        resetAll();
      });
    });
    window.addEventListener("resize", resizeAllCanvases);
    requestAnimationFrame(loop);
  }

  // gancho de pruebas (no afecta a la UI)
  window.__bgg = {
    get sol() { return sol; }, get params() { return params; }, get events() { return events; },
    shock(id, sign) { const b = document.querySelector(`.shock-btn[data-shock="${id}"][data-sign="${sign}"]`); b.click(); },
    selectChart(id) { const i = CHARTS_BY_MODEL[model].findIndex((d) => d.id === id); chartRefs[i].card.click(); },
    setParam(k, v) { const el = document.querySelector(`input[data-key="${k}"]`); el.value = v; el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change")); },
    advance(sec) { tSec += sec; }
  };

  init();
})();
