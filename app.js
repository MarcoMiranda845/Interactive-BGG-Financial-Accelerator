(() => {
  const MAX_HISTORY_SEC = 28; // Ventana visible continua en segundos (= trimestres)

  // Definición de modelos y texto corto (máx. 2 párrafos)
  const MODEL_INFO = {
    baseline: {
      title: "Bernanke, Gertler & Gilchrist (1999)",
      tag: "Modelo base · Sec. 4.2",
      paragraphs: [
        "Integra un problema de verificación costosa de estado (CSV) dentro de un marco Dynamic New Keynesian (DNK). Como el costo del financiamiento externo depende inversamente del patrimonio neto empresarial, los shocks reales y monetarios se amplifican mediante el ciclo entre precios de activos, balances y crédito.",
        "Fijar la elasticidad de la prima en ν = 0 apaga el acelerador financiero y recupera la dinámica neokeynesiana estándar sin fricciones crediticias."
      ]
    },
    delay: {
      title: "Extensión: Investment Delays",
      tag: "Retardo j = 1 · Sec. 4.2.1.1",
      paragraphs: [
        "Mantiene la estructura crediticia base pero introduce un rezago de planificación de un trimestre en las decisiones de inversión: E_t{q_{t+1} − φ(i_{t+1} − k_{t+1})} = 0.",
        "Esto permite que el precio del capital y la prima financiera salten de inmediato ante un shock mientras que la inversión y el producto responden con la forma escalonada (hump-shaped) que se observa en los VAR empíricos."
      ]
    },
    heterogeneous: {
      title: "Extensión: Heterogeneous Firms",
      tag: "2 sectores · Sec. 4.2.1.2",
      paragraphs: [
        "Divide la producción en dos sectores que se agregan mediante CES: empresas del Sector 1 con fácil acceso al crédito (prima del 1% anual, rezago j = 2) y firmas del Sector 2 con mayores fricciones (prima del 3% anual, rezago j = 1).",
        "Ante un recorte de tasas, las firmas restringidas muestran una sensibilidad excesiva en su inversión respecto al sector consolidado, replicando la evidencia empírica de asimetría crediticia."
      ]
    }
  };

  // Ecuaciones y glosario por variable al hacer clic en un gráfico
  const VAR_DOCS = {
    y: {
      title: "Producto Agregado (y_t)",
      derivation: "Proviene de la restricción de recursos log-linealizada (ec. 4.14) y la función de producción Cobb-Douglas (ec. 4.20).",
      eq: "y_t = (C/Y)c_t + (I/Y)i_t + (G/Y)g_t + (C^e/Y)c^e_t",
      params: [
        ["I/Y", "Participación de la inversión; canal principal del acelerador."],
        ["ν", "Amplifica el salto de i_t cuando mejora el balance empresarial."],
        ["θ", "Rigidez Calvo; determina cuánto del shock nominal se traslada a cantidades."]
      ]
    },
    i: {
      title: "Inversión Agregada (i_t)",
      derivation: "Surge de invertir la condición de costos de ajuste de capital (ec. 4.19) vinculada a la q de Tobin.",
      eq: "i_t = k_t + (1 / φ) · q_t",
      params: [
        ["φ", "Elasticidad del precio del capital respecto a I/K. Valores bajos generan mayor respuesta de inversión."],
        ["δ", "Tasa de depreciación trimestral que conecta i_t con el stock k_{t+1}."]
      ]
    },
    rn: {
      title: "Tasa de Interés Nominal (r^n_t)",
      derivation: "Regla de política monetaria inercial del banco central (ec. 4.25).",
      eq: "r^n_t = ρ · r^n_{t-1} + ς · π_{t-1} + ε^{rn}_t",
      params: [
        ["ρ", "Grado de suavizamiento de la tasa de interés (0.90 en el paper)."],
        ["ς", "Sensibilidad a la inflación rezagada (0.11 en el paper). Si ς/(1−ρ) ≤ 1 se viola Taylor."]
      ]
    },
    spread: {
      title: "Prima de Financiamiento Externo",
      derivation: "Resultado central del contrato óptimo CSV bajo distribución log-normal (ec. 4.17).",
      eq: "E_t[r^k_{t+1}] − r_{t+1} = −ν [ n_{t+1} − (q_t + k_{t+1}) ]",
      params: [
        ["ν", "Elasticidad de la prima al apalancamiento. ν = 0 apaga el acelerador financiero."],
        ["K/N", "Apalancamiento de estado estacionario; eleva la sensibilidad del patrimonio neto."]
      ]
    },
    n: {
      title: "Patrimonio Neto Empresarial (n_{t+1})",
      derivation: "Evolución de la riqueza acumulada de los emprendedores sobrevivientes (ec. 4.24).",
      eq: "n_{t+1} = (γ·R^k·K / N)(r^k_t − r_t) + r_t + n_t + φ^n_t",
      params: [
        ["γ", "Probabilidad trimestral de supervivencia empresarial (0.9728)."],
        ["K/N", "Multiplica el impacto de sorpresas en el retorno del capital sobre el patrimonio."]
      ]
    },
    q: {
      title: "Precio del Capital (q_t)",
      derivation: "Condición de equilibrio en el mercado de activos y costos de ajuste marginales (ec. 4.19).",
      eq: "q_t = φ · (i_t − k_t)",
      params: [
        ["φ", "Curvatura del costo de ajuste. Con φ > 0 los aumentos en inversión elevan q_t y n_{t+1}."]
      ]
    },
    y_sec: {
      title: "Producto Sectorial (y_{1t} vs y_{2t})",
      derivation: "Descomposición CES de la oferta mayorista entre firmas de fácil acceso (S1) y restringidas (S2) (ec. 4.29–4.30).",
      eq: "Y_t = [ a·Y_{1t}^ρ + (1−a)·Y_{2t}^ρ ]^{1/ρ}",
      params: [
        ["a", "Ponderación del sector menos restringido (0.5125 en el paper)."],
        ["ν_i", "Las firmas del Sector 2 enfrentan mayor prima y fricciones."]
      ]
    },
    i_sec: {
      title: "Vínculo q–Inversión Sectorial (i_{1t} vs i_{2t})",
      derivation: "Arbitraje intersectorial sujeto a costos de ajuste específicos y retardos distintos (Sec. 4.2.1.2).",
      eq: "E_t[(R^k_{1,t+1} - R^k_{2,t+1}) \beta C_t / C_{t+1}] = 0",
      params: [
        ["j_1 = 2", "Retardo de dos trimestres para firmas grandes con mejor acceso al crédito."],
        ["j_2 = 1", "Retardo de un trimestre para firmas restringidas; mayor volatilidad."]
      ]
    }
  };

  const CHARTS_BY_MODEL = {
    baseline: [
      { id: "y", title: "Producto (y_t)", unit: "% SS", keys: ["y"], colors: ["#e0be52"] },
      { id: "i", title: "Inversión (i_t)", unit: "% SS", keys: ["i"], colors: ["#e0be52"] },
      { id: "rn", title: "Tasa Nominal (r^n_t)", unit: "pp", keys: ["rn"], colors: ["#7db2ff"] },
      { id: "spread", title: "Prima Externa (s_t)", unit: "pp", keys: ["spread"], colors: ["#e07a5f"] },
      { id: "n", title: "Patrimonio Neto (n_{t+1})", unit: "% SS", keys: ["n"], colors: ["#6ee0b3"] },
      { id: "q", title: "Precio del Capital (q_t)", unit: "% SS", keys: ["q"], colors: ["#e0be52"] }
    ],
    delay: [
      { id: "y", title: "Producto (y_t, j=1)", unit: "% SS", keys: ["y"], colors: ["#e0be52"] },
      { id: "i", title: "Inversión (i_t, j=1)", unit: "% SS", keys: ["i"], colors: ["#e0be52"] },
      { id: "rn", title: "Tasa Nominal (r^n_t)", unit: "pp", keys: ["rn"], colors: ["#7db2ff"] },
      { id: "spread", title: "Prima Externa (s_t)", unit: "pp", keys: ["spread"], colors: ["#e07a5f"] },
      { id: "n", title: "Patrimonio Neto (n_{t+1})", unit: "% SS", keys: ["n"], colors: ["#6ee0b3"] },
      { id: "q", title: "Precio del Capital (q_t)", unit: "% SS", keys: ["q"], colors: ["#e0be52"] }
    ],
    heterogeneous: [
      { id: "y", title: "Producto Agregado (y_t)", unit: "% SS", keys: ["y"], colors: ["#e0be52"] },
      { id: "y_sec", title: "Producto S1 (azul) vs S2 (oro)", unit: "% SS", keys: ["y1", "y2"], colors: ["#7db2ff", "#e0be52"] },
      { id: "rn", title: "Tasa Nominal (r^n_t)", unit: "pp", keys: ["rn"], colors: ["#7db2ff"] },
      { id: "spread", title: "Prima Promedio (s_t)", unit: "pp", keys: ["spread"], colors: ["#e07a5f"] },
      { id: "i_sec", title: "Inversión S1 (azul) vs S2 (oro)", unit: "% SS", keys: ["i1", "i2"], colors: ["#7db2ff", "#e0be52"] },
      { id: "n", title: "Patrimonio Neto (n_{t+1})", unit: "% SS", keys: ["n"], colors: ["#6ee0b3"] }
    ]
  };

  // Estado de la aplicación
  let currentModel = "baseline";
  let params = { ...BGGSolver.DEFAULT_PARAMS };
  let simState = BGGSolver.createSimulationState();
  let selectedChartId = null;
  let lastShockEvent = null;

  // Buffers para interpolación continua 60 fps
  let tSec = 0;
  let lastTimestamp = null;
  let nextQuarterTime = 1.0;
  let prevSample = zeroSample();
  let targetSample = zeroSample();
  let history = [];
  let chartRefs = [];

  function zeroSample() {
    return { y: 0, i: 0, rn: 0, spread: 0, n: 0, q: 0, y1: 0, y2: 0, i1: 0, i2: 0 };
  }

  function renderLatex(tex) {
    if (window.katex) {
      return window.katex.renderToString(tex, { throwOnError: false, displayMode: true });
    }
    return tex;
  }

  // Referencias DOM
  const landingView = document.getElementById("landing-view");
  const labView = document.getElementById("lab-view");
  const btnStart = document.getElementById("btn-start");
  const btnBack = document.getElementById("btn-back");
  const btnResetAll = document.getElementById("btn-reset-all");
  const btnResetParams = document.getElementById("btn-reset-params");
  const statusBadge = document.getElementById("status-badge");
  const shocksContainer = document.getElementById("shocks-container");
  const paramsContainer = document.getElementById("params-container");
  const chartsGrid = document.getElementById("charts-grid");
  const expModeTag = document.getElementById("exp-mode-tag");
  const expTitle = document.getElementById("exp-title");
  const expBody = document.getElementById("exp-body");

  function initUI() {
    renderShocks();
    renderParams();
    renderChartsGrid();
    renderDefaultExplanation();

    btnStart.addEventListener("click", () => {
      landingView.classList.remove("active");
      labView.classList.add("active");
      resizeAllCanvases();
    });

    btnBack.addEventListener("click", () => {
      labView.classList.remove("active");
      landingView.classList.add("active");
    });

    btnResetAll.addEventListener("click", () => {
      params = { ...BGGSolver.DEFAULT_PARAMS };
      renderParams();
      resetSimulation();
      selectedChartId = null;
      lastShockEvent = null;
      renderChartsGrid();
      renderDefaultExplanation();
    });

    btnResetParams.addEventListener("click", () => {
      params = { ...BGGSolver.DEFAULT_PARAMS };
      renderParams();
      updateStabilityUI();
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentModel = btn.dataset.model;
        selectedChartId = null;
        lastShockEvent = null;
        resetSimulation();
        renderChartsGrid();
        renderDefaultExplanation();
      });
    });

    window.addEventListener("resize", resizeAllCanvases);
    requestAnimationFrame(loop);
  }

  function resetSimulation() {
    simState = BGGSolver.createSimulationState();
    prevSample = zeroSample();
    targetSample = zeroSample();
    history = [];
    tSec = 0;
    nextQuarterTime = 1.0;
    updateStabilityUI();
  }

  function renderShocks() {
    shocksContainer.innerHTML = "";
    BGGSolver.SHOCK_DEFS.forEach((s) => {
      const row = document.createElement("div");
      row.className = "shock-row";
      row.innerHTML = `
        <div class="shock-info">
          <span class="shock-name">${s.name}</span>
          <span class="shock-sym">${s.sym}</span>
        </div>
        <div class="shock-btns">
          <button class="shock-btn" data-shock="${s.id}" data-sign="-1" aria-label="Shock negativo ${s.name}">−</button>
          <button class="shock-btn" data-shock="${s.id}" data-sign="1" aria-label="Shock positivo ${s.name}">+</button>
        </div>
      `;
      shocksContainer.appendChild(row);
    });

    shocksContainer.querySelectorAll(".shock-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.shock;
        const sign = Number(btn.dataset.sign);
        const amount = BGGSolver.applyShock(simState, id, sign);
        lastShockEvent = { id, sign, amount };

        // Dispara respuesta inmediata suave para feedback visual instantáneo
        const stepOut = BGGSolver.stepQuarter(simState, params, currentModel);
        prevSample = getInterpolatedSample();
        targetSample = stepOut.values;
        nextQuarterTime = tSec + 0.65;
        updateStabilityUI(stepOut.stability);

        if (!stepOut.stability.stable) {
          renderSingularityExplanation(stepOut.stability);
        } else if (selectedChartId) {
          renderCausalChain(selectedChartId, lastShockEvent);
        }
      });
    });
  }

  function renderParams() {
    paramsContainer.innerHTML = "";
    BGGSolver.PARAM_DEFS.forEach((def) => {
      const item = document.createElement("div");
      item.className = "param-item";
      const decimals = def.step < 0.005 ? 3 : def.step < 0.02 ? 2 : 1;
      item.innerHTML = `
        <div class="param-top">
          <span class="param-label"><code>${def.sym}</code>${def.label}</span>
          <span class="param-val" id="val-${def.key}">${params[def.key].toFixed(decimals)}</span>
        </div>
        <input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${params[def.key]}" data-key="${def.key}" />
      `;
      paramsContainer.appendChild(item);
    });

    paramsContainer.querySelectorAll('input[type="range"]').forEach((input) => {
      input.addEventListener("input", () => {
        const key = input.dataset.key;
        const def = BGGSolver.PARAM_DEFS.find((d) => d.key === key);
        const decimals = def.step < 0.005 ? 3 : def.step < 0.02 ? 2 : 1;
        params[key] = Number(input.value);
        document.getElementById(`val-${key}`).textContent = params[key].toFixed(decimals);
        const stab = updateStabilityUI();
        if (!stab.stable) {
          renderSingularityExplanation(stab);
        }
      });
    });
  }

  function renderChartsGrid() {
    chartsGrid.innerHTML = "";
    chartRefs = [];
    const defs = CHARTS_BY_MODEL[currentModel];

    defs.forEach((def) => {
      const card = document.createElement("div");
      card.className = "chart-card" + (selectedChartId === def.id ? " selected" : "");
      card.innerHTML = `
        <div class="chart-head">
          <span class="chart-title">${def.title}</span>
          <span class="chart-live-val" id="live-${def.id}">0.00 ${def.unit}</span>
        </div>
        <div class="chart-canvas-wrap">
          <canvas></canvas>
        </div>
      `;
      card.addEventListener("click", () => {
        selectedChartId = def.id;
        document.querySelectorAll(".chart-card").forEach((c) => c.classList.remove("selected"));
        card.classList.add("selected");
        const stab = BGGSolver.analyzeStability(params);
        if (!stab.stable) {
          renderSingularityExplanation(stab);
        } else if (lastShockEvent) {
          renderCausalChain(def.id, lastShockEvent);
        } else {
          renderVarExplanation(def.id);
        }
      });
      chartsGrid.appendChild(card);

      const canvas = card.querySelector("canvas");
      chartRefs.push({
        def,
        card,
        canvas,
        ctx: canvas.getContext("2d"),
        liveEl: card.querySelector(`#live-${def.id}`)
      });
    });

    resizeAllCanvases();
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

  function updateStabilityUI(stabObj) {
    const stab = stabObj || BGGSolver.analyzeStability(params);
    if (stab.stable) {
      statusBadge.className = "status-badge stable";
      statusBadge.textContent = `Equilibrio único (|λ|≈${stab.eigenApprox})`;
      chartRefs.forEach((r) => r.card.classList.remove("exploding"));
    } else {
      statusBadge.className = "status-badge unstable";
      statusBadge.textContent = `Singularidad (|λ|≥1)`;
      chartRefs.forEach((r) => r.card.classList.add("exploding"));
    }
    return stab;
  }

  function renderDefaultExplanation() {
    const info = MODEL_INFO[currentModel];
    expModeTag.textContent = info.tag;
    expTitle.textContent = info.title;
    expBody.innerHTML = info.paragraphs.map((p) => `<p>${p}</p>`).join("");
  }

  function renderVarExplanation(chartId) {
    const doc = VAR_DOCS[chartId] || VAR_DOCS.y;
    expModeTag.textContent = "Ecuación estructural";
    expTitle.textContent = doc.title;
    const glossary = doc.params
      .map(([k, v]) => `<div class="param-glossary-item"><code>${k}</code> ${v}</div>`)
      .join("");
    expBody.innerHTML = `
      <p>${doc.derivation}</p>
      <div class="eq-box">${renderLatex(doc.eq)}</div>
      <div class="param-glossary">${glossary}</div>
    `;
  }

  function renderCausalChain(chartId, shock) {
    const doc = VAR_DOCS[chartId] || VAR_DOCS.y;
    const dir = shock.sign > 0 ? "↑" : "↓";
    const inv = shock.sign > 0 ? "↓" : "↑";
    const labelMap = {
      rn: [`Δε_rn = ${shock.amount > 0 ? "+" : ""}${shock.amount} pp`, `r^n_t ${dir} → r_t ${dir}`, `q_t ${inv} → n_{t+1} ${inv}`, `Prima (s_t) ${dir}`, `Inversión y producto ${inv}`],
      a: [`Δε_a = ${shock.amount > 0 ? "+" : ""}${shock.amount}%`, `Productividad marginal ${dir}`, `q_t ${dir} → n_{t+1} ${dir}`, `Prima (s_t) ${inv}`, `Inversión y producto ${dir}`],
      g: [`Δε_g = ${shock.amount > 0 ? "+" : ""}${shock.amount}%`, `Demanda agregada ${dir}`, `q_t ${dir} → n_{t+1} ${dir}`, `Prima (s_t) ${inv}`, `Efecto amplificado en y_t ${dir}`],
      n: [`Δε_n = ${shock.amount > 0 ? "+" : ""}${shock.amount}%`, `Balance empresarial n_{t+1} ${dir}`, `Prima (s_t) ${inv}`, `Inversión ${dir} → q_t ${dir}`, `Lazo multiplicador en n_{t+1}`]
    };
    const steps = labelMap[shock.id] || labelMap.rn;
    const chainHTML = steps
      .map((st, idx) => `${idx > 0 ? '<div class="chain-arrow">↓</div>' : ""}<div class="chain-step">${st}</div>`)
      .join("");

    expModeTag.textContent = "Estática comparativa";
    expTitle.textContent = doc.title;
    expBody.innerHTML = `
      <p>Transmisión paso a paso del último shock pulsado hacia la variable seleccionada:</p>
      <div class="chain-box">${chainHTML}</div>
      <div class="eq-box">${renderLatex(doc.eq)}</div>
    `;
  }

  function renderSingularityExplanation(stab) {
    expModeTag.textContent = "Singularidad detectada";
    expTitle.textContent = stab.type === "taylor_indeterminacy" ? "Indeterminación de Taylor" : "Explosión del Acelerador";
    expBody.innerHTML = `
      <div class="alert-box">
        <strong>Raíz fuera del círculo unitario (|λ| ≈ ${stab.eigenApprox})</strong><br />
        ${stab.metric}
      </div>
      <p>Las gráficas se saturan de forma controlada para evitar errores numéricos (NaN). Reduce <strong>K/N</strong> o <strong>ν</strong>, o incrementa <strong>ς</strong> para regresar a la zona de equilibrio único de Blanchard-Kahn.</p>
    `;
  }

  function getInterpolatedSample() {
    const alpha = Math.max(0, Math.min(1, 1 - (nextQuarterTime - tSec)));
    const smooth = alpha * alpha * (3 - 2 * alpha); // smoothstep cúbico
    const out = {};
    for (const k of Object.keys(targetSample)) {
      out[k] = prevSample[k] + (targetSample[k] - prevSample[k]) * smooth;
    }
    return out;
  }

  function drawChart(ref, now) {
    const { ctx, canvas, def, liveEl } = ref;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;

    ctx.clearRect(0, 0, w, h);

    // Determinar rango vertical dinámico (simétrico alrededor de 0)
    let maxAbs = 0.25;
    for (const pt of history) {
      for (const k of def.keys) {
        const val = Math.abs(pt.vals[k] || 0);
        if (val > maxAbs) maxAbs = val;
      }
    }
    maxAbs *= 1.18;

    const padL = 36;
    const padR = 8;
    const padT = 8;
    const padB = 18;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const tStart = now - MAX_HISTORY_SEC;

    const xOf = (t) => padL + ((t - tStart) / MAX_HISTORY_SEC) * pw;
    const yOf = (v) => padT + ph * 0.5 - (v / maxAbs) * (ph * 0.45);

    // Rejilla sutil
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (const frac of [0.2, 0.5, 0.8]) {
      const yy = padT + ph * frac;
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(padL + pw, yy);
      ctx.stroke();
    }

    // Eje 0 (estado estacionario)
    const y0 = yOf(0);
    ctx.strokeStyle = "rgba(201,162,39,0.28)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, y0);
    ctx.lineTo(padL + pw, y0);
    ctx.stroke();
    ctx.setLineDash([]);

    // Etiquetas eje Y
    ctx.fillStyle = "rgba(154,167,189,0.8)";
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(maxAbs.toFixed(2), padL - 4, padT + 4);
    ctx.fillText("0.00", padL - 4, y0);
    ctx.fillText((-maxAbs).toFixed(2), padL - 4, padT + ph - 4);

    // Curvas fluidas
    def.keys.forEach((key, idx) => {
      ctx.strokeStyle = def.colors[idx];
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      let started = false;
      for (const pt of history) {
        if (pt.t < tStart) continue;
        const xx = xOf(pt.t);
        const yy = yOf(pt.vals[key] || 0);
        if (!started) {
          ctx.moveTo(xx, yy);
          started = true;
        } else {
          ctx.lineTo(xx, yy);
        }
      }
      ctx.stroke();
    });

    // Actualizar valor en vivo
    if (history.length > 0) {
      const last = history[history.length - 1].vals[def.keys[0]] || 0;
      const sign = last > 0.004 ? "+" : "";
      liveEl.textContent = `${sign}${last.toFixed(2)} ${def.unit}`;
    }
  }

  function loop(ts) {
    if (lastTimestamp === null) lastTimestamp = ts;
    const dt = Math.min(0.05, (ts - lastTimestamp) / 1000);
    lastTimestamp = ts;

    if (labView.classList.contains("active")) {
      tSec += dt;

      if (tSec >= nextQuarterTime) {
        prevSample = { ...targetSample };
        const stepOut = BGGSolver.stepQuarter(simState, params, currentModel);
        targetSample = stepOut.values;
        nextQuarterTime += 1.0;
        updateStabilityUI(stepOut.stability);
      }

      const vals = getInterpolatedSample();
      history.push({ t: tSec, vals });
      const cutoff = tSec - MAX_HISTORY_SEC - 1;
      while (history.length > 0 && history[0].t < cutoff) history.shift();

      chartRefs.forEach((ref) => drawChart(ref, tSec));
    }

    requestAnimationFrame(loop);
  }

  initUI();
})();
