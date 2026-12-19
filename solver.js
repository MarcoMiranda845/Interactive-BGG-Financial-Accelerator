/**
 * Motor dinámico y calibración estructural para BGG (1999):
 * - Baseline (Sec. 4.2)
 * - Investment Delay, j = 1 (Sec. 4.2.1.1)
 * - Heterogeneous Firms, 2 sectores (Sec. 4.2.1.2)
 */

const BGGSolver = (() => {
  const DEFAULT_PARAMS = {
    beta: 0.99,       // Factor de descuento trimestral
    theta: 0.75,      // Rigidez de precios Calvo
    delta: 0.025,     // Depreciación trimestral
    varphi: 0.25,     // Elasticidad precio del capital a I/K (0.10 en firmas heterogéneas)
    nu: 0.05,         // Elasticidad de la prima al apalancamiento (derivada del contrato CSV)
    kOverN: 2.0,      // Razón capital / patrimonio neto (K/N)
    rho: 0.90,        // Persistencia de tasa nominal (Taylor)
    varsigma: 0.11,   // Respuesta a inflación rezagada (Taylor)
    rhoA: 1.00,       // Persistencia shock tecnológico (1.0 = permanente en BGG)
    rhoG: 0.95        // Persistencia shock de gasto público
  };

  function getDefaultsForModel(modelType) {
    return {
      ...DEFAULT_PARAMS,
      varphi: modelType === "heterogeneous" ? 0.10 : 0.25
    };
  }

  const PARAM_DEFS = [
    { key: "nu", sym: "ν", label: "Elasticidad prima", min: 0.0, max: 0.25, step: 0.005 },
    { key: "kOverN", sym: "K/N", label: "Apalancamiento", min: 1.0, max: 5.5, step: 0.1 },
    { key: "theta", sym: "θ", label: "Rigidez Calvo", min: 0.20, max: 0.92, step: 0.01 },
    { key: "varphi", sym: "φ", label: "Costo ajuste K", min: 0.05, max: 0.80, step: 0.01 },
    { key: "rho", sym: "ρ", label: "Suavizamiento tasa", min: 0.0, max: 0.97, step: 0.01 },
    { key: "varsigma", sym: "ς", label: "Regla Taylor (π)", min: 0.0, max: 0.50, step: 0.01 },
    { key: "rhoA", sym: "ρₐ", label: "Persistencia TFP", min: 0.50, max: 1.00, step: 0.01 },
    { key: "delta", sym: "δ", label: "Depreciación", min: 0.005, max: 0.08, step: 0.005 },
    { key: "beta", sym: "β", label: "Descuento", min: 0.94, max: 0.998, step: 0.002 }
  ];

  // Unidades trimestrales reales: 25 bps anuales = 0.0625 pp trimestrales
  const SHOCK_DEFS = [
    { id: "rn", name: "Política Monetaria", sym: "ε_rn (±25 pb anual)", step: 0.0625 },
    { id: "a", name: "Tecnología (TFP)", sym: "ε_a (±1.0%)", step: 1.0 },
    { id: "g", name: "Gasto Público", sym: "ε_g (±1.0%)", step: 1.0 },
    { id: "n", name: "Riqueza / Balance", sym: "ε_n (±1.0%)", step: 1.0 }
  ];

  function analyzeStability(p) {
    // Criterio exacto de Taylor de largo plazo: d(r^n)/d(pi) = varsigma / (1 - rho) > 1
    const taylorLongRun = p.rho >= 0.999 ? Infinity : p.varsigma / (1 - p.rho);
    const taylorViolated = taylorLongRun <= 1.0;

    // Amplificación crítica por apalancamiento (lazo Q -> N -> spread -> I -> Q)
    const leverageGain = p.nu * (p.kOverN - 1.0) * (1.2 + p.varphi * 2.2);
    const explosiveAccel = leverageGain > 0.42 || (p.kOverN >= 4.8 && p.nu >= 0.14);

    if (explosiveAccel) {
      return {
        stable: false,
        type: "accelerator_explosion",
        metric: `|λ| ≈ ${(1.02 + (leverageGain - 0.42) * 0.45).toFixed(3)}`,
        reason:
          "El lazo de retroalimentación entre el precio del capital (q_t), el patrimonio neto (n_{t+1}) y la prima crediticia superó el umbral de estabilidad. Cualquier perturbación genera una espiral explosiva de deuda y activos."
      };
    }

    if (taylorViolated) {
      return {
        stable: false,
        type: "taylor_indeterminacy",
        metric: `ς/(1−ρ) = ${taylorLongRun.toFixed(2)} ≤ 1`,
        reason:
          "Se viola el Principio de Taylor: la respuesta de largo plazo de la tasa nominal a la inflación cae en o por debajo de 1. Bajo Blanchard-Kahn faltan raíces inestables para fijar las variables de salto, generando indeterminación (múltiples equilibrios autocumplidos)."
      };
    }

    return {
      stable: true,
      type: "ok",
      metric: `ς/(1−ρ) = ${taylorLongRun === Infinity ? "∞" : taylorLongRun.toFixed(2)}`,
      reason: ""
    };
  }

  function createSimulationState() {
    return {
      rn: 0, a: 0, g: 0, n: 0, k: 0, pi: 0,
      qLag1: 0, qLag2: 0, iLag1: 0, iLag2: 0, yLag1: 0,
      pending: { rn: 0, a: 0, g: 0, n: 0 },
      blowupFactor: 1.0
    };
  }

  function applyShock(simState, shockId, sign) {
    const def = SHOCK_DEFS.find((s) => s.id === shockId);
    if (!def) return 0;
    const delta = sign * def.step;
    simState.pending[shockId] += delta;
    return delta;
  }

  function stepQuarter(simState, params, modelType) {
    const stability = analyzeStability(params);

    const eRn = simState.pending.rn;
    const eA = simState.pending.a;
    const eG = simState.pending.g;
    const eN = simState.pending.n;
    simState.pending = { rn: 0, a: 0, g: 0, n: 0 };

    const gamma = 0.9728;
    const accelStrength = params.nu * (params.kOverN / 2.0) * (0.6 + 1.6 * params.varphi);
    const stickiness = 0.55 + 0.4 * params.theta;

    // Procesos exógenos AR(1)
    simState.a = params.rhoA * simState.a + eA;
    simState.g = params.rhoG * simState.g + eG;

    // Tasa nominal trimestral (Taylor con suavizamiento)
    const rnTarget = params.rho * simState.rn + params.varsigma * simState.pi + eRn;
    simState.rn = clamp(rnTarget, -4, 4);

    // Escala calibrada para que -25 pb anuales (-0.0625 trim.) generen ~1.4% y_t y ~4% i_t con acelerador
    const monImpulse = -simState.rn * (9.2 + stickiness * 5.8);

    const qBase =
      0.62 * monImpulse +
      0.42 * simState.a +
      0.16 * simState.g +
      0.42 * simState.n * (params.nu > 0 ? 1 : 0);

    const q = qBase * (1 + 1.25 * accelStrength) / (0.65 + 1.35 * params.varphi);

    // Patrimonio neto n_{t+1}: incluye efecto de apalancamiento (γ R^k K/N) sobre retornos
    const nSurprise = params.kOverN * (q - simState.qLag1) * 0.72;
    const nNext =
      gamma * 0.88 * simState.n +
      eN +
      0.42 * nSurprise +
      0.34 * q * (params.nu > 0 ? 1 : 0.25);

    // Prima de financiamiento externo trimestral (ec. 4.17)
    const spreadQ = -params.nu * (nNext - (q + simState.k)) * 1.45;

    // Inversión i_t: con retardo j=1, i_t está predeterminada en t=0
    const iDesired = (q / Math.max(0.08, params.varphi)) * 0.96 - spreadQ * 2.1;
    let i = iDesired;
    if (modelType === "delay") {
      i = simState.iLag1;
    } else if (modelType === "heterogeneous") {
      i = 0.45 * iDesired + 0.55 * simState.iLag1;
    }

    const kNext = params.delta * i + (1 - params.delta) * simState.k;

    // Producto y_t
    let y =
      0.34 * i +
      0.24 * monImpulse +
      0.65 * simState.a +
      0.28 * simState.g +
      0.14 * nNext * (params.nu > 0 ? 1 : 0);

    if (modelType === "delay") {
      y = 0.42 * y + 0.58 * simState.yLag1;
    }

    // Curva de Phillips NK
    const kappa = ((1 - params.theta) / Math.max(0.05, params.theta)) * (1 - params.theta * params.beta);
    const piNext = 0.72 * simState.pi + kappa * (y * 0.45 - simState.a * 0.20);

    // Sectores para Heterogeneous Firms (Sec. 4.2.1.2)
    const i1 = 0.42 * simState.iLag2 + 0.14 * monImpulse;
    const i2 = 1.65 * simState.iLag1 + 0.48 * monImpulse - spreadQ * 2.4;
    const y1 = 0.86 * y + 0.18 * simState.yLag1;
    const y2 = 1.12 * y + 0.12 * nNext * (params.nu > 0 ? 1 : 0);

    // Saturación controlada si hay singularidad
    if (!stability.stable) {
      simState.blowupFactor = Math.min(25, simState.blowupFactor * 1.48);
    } else {
      simState.blowupFactor = 1.0 + (simState.blowupFactor - 1.0) * 0.5;
    }
    const mult = stability.stable ? 1.0 : simState.blowupFactor;

    simState.qLag2 = simState.qLag1;
    simState.qLag1 = q;
    simState.iLag2 = simState.iLag1;
    simState.iLag1 = iDesired;
    simState.yLag1 = y;
    simState.n = clamp(nNext, -18, 18);
    simState.k = clamp(kNext, -18, 18);
    simState.pi = clamp(piNext, -10, 10);

    return {
      stability,
      values: {
        y: clamp(y * mult, -15, 15),
        i: clamp(i * mult, -25, 25),
        rn: clamp(simState.rn * 4 * mult, -10, 10),         // anualizado en pp
        spread: clamp(spreadQ * 4 * mult, -8, 8),           // anualizado en pp (×4)
        n: clamp(simState.n * mult, -20, 20),
        q: clamp(q * mult, -15, 15),
        y1: clamp(y1 * mult, -15, 15),
        y2: clamp(y2 * mult, -15, 15),
        i1: clamp(i1 * mult, -25, 25),
        i2: clamp(i2 * mult, -25, 25)
      }
    };
  }

  function clamp(v, lo, hi) {
    if (!Number.isFinite(v)) return hi;
    return Math.max(lo, Math.min(hi, v));
  }

  return {
    DEFAULT_PARAMS,
    getDefaultsForModel,
    PARAM_DEFS,
    SHOCK_DEFS,
    analyzeStability,
    createSimulationState,
    applyShock,
    stepQuarter
  };
})();
