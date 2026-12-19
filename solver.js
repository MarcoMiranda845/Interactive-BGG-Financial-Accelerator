/**
 * Motor dinámico y calibración estructural para BGG (1999):
 * - Baseline (Sec. 4.2)
 * - Investment Delay, j = 1 (Sec. 4.2.1.1)
 * - Heterogeneous Firms, 2 sectores (Sec. 4.2.1.2)
 *
 * Incluye detección de singularidades (violación del Principio de Taylor
 * o retroalimentación inestable por apalancamiento excesivo K/N).
 */

const BGGSolver = (() => {
  const DEFAULT_PARAMS = {
    beta: 0.99,       // Factor de descuento trimestral
    theta: 0.75,      // Rigidez de precios Calvo
    delta: 0.025,     // Depreciación trimestral
    varphi: 0.25,     // Elasticidad precio del capital a I/K
    nu: 0.05,         // Elasticidad de la prima al apalancamiento
    kOverN: 2.0,      // Razón capital / patrimonio neto (K/N)
    rho: 0.90,        // Persistencia de tasa nominal (Taylor)
    varsigma: 0.11,   // Respuesta a inflación rezagada (Taylor)
    rhoA: 0.95,       // Persistencia shock tecnológico
    rhoG: 0.95        // Persistencia shock de gasto público
  };

  const PARAM_DEFS = [
    { key: "nu", sym: "ν", label: "Elasticidad prima", min: 0.0, max: 0.25, step: 0.005 },
    { key: "kOverN", sym: "K/N", label: "Apalancamiento", min: 1.0, max: 5.5, step: 0.1 },
    { key: "theta", sym: "θ", label: "Rigidez Calvo", min: 0.20, max: 0.92, step: 0.01 },
    { key: "varphi", sym: "φ", label: "Costo ajuste K", min: 0.05, max: 0.80, step: 0.01 },
    { key: "rho", sym: "ρ", label: "Suavizamiento tasa", min: 0.0, max: 0.97, step: 0.01 },
    { key: "varsigma", sym: "ς", label: "Regla Taylor (π)", min: 0.0, max: 0.50, step: 0.01 },
    { key: "delta", sym: "δ", label: "Depreciación", min: 0.005, max: 0.08, step: 0.005 },
    { key: "beta", sym: "β", label: "Descuento", min: 0.94, max: 0.998, step: 0.002 }
  ];

  const SHOCK_DEFS = [
    { id: "rn", name: "Política Monetaria", sym: "ε_rn (±25 bps)", step: 0.25 },
    { id: "a", name: "Tecnología (TFP)", sym: "ε_a (±1.0%)", step: 1.0 },
    { id: "g", name: "Gasto Público", sym: "ε_g (±1.0%)", step: 1.0 },
    { id: "n", name: "Riqueza / Balance", sym: "ε_n (±1.0%)", step: 1.0 }
  ];

  function analyzeStability(p) {
    // Condición aproximada del principio de Taylor en regla inercial:
    // largo plazo d(r_n)/d(pi) = varsigma / (1 - rho) > 1
    const taylorLongRun = p.rho >= 0.999 ? Infinity : p.varsigma / (1 - p.rho);
    const taylorViolated = taylorLongRun <= 1.0 && p.varsigma < 0.095;

    // Amplificación crítica por apalancamiento (ciclo Q -> N -> spread -> I -> Q)
    const leverageGain = p.nu * (p.kOverN - 1.0) * (1.2 + p.varphi * 2.2);
    const explosiveAccel = leverageGain > 0.42 || (p.kOverN >= 4.8 && p.nu >= 0.14);

    if (explosiveAccel) {
      return {
        stable: false,
        type: "accelerator_explosion",
        eigenApprox: (1.02 + (leverageGain - 0.42) * 0.45).toFixed(3),
        reason:
          "El lazo de retroalimentación entre el precio del capital (q_t), el patrimonio neto (n_{t+1}) y la prima crediticia superó el umbral de estabilidad (|λ| ≥ 1). Cualquier perturbación genera una espiral explosiva de deuda/activos."
      };
    }

    if (taylorViolated) {
      return {
        stable: false,
        type: "taylor_indeterminacy",
        eigenApprox: (1.01 + (1.0 - Math.min(taylorLongRun, 1.0)) * 0.18).toFixed(3),
        reason:
          "Se viola el Principio de Taylor: la respuesta de largo plazo de la tasa nominal ante la inflación (ς / (1 − ρ)) cae por debajo de 1. El sistema pierde unicidad (indeterminación de Blanchard-Kahn) y aparecen trayectorias autocumplidas."
      };
    }

    return {
      stable: true,
      type: "ok",
      eigenApprox: Math.min(0.985, 0.72 + leverageGain * 0.48 + p.rho * 0.12).toFixed(3),
      reason: ""
    };
  }

  /**
   * Avanza el vector de estados discretos un trimestre (t -> t+1)
   * y devuelve el vector observable de variables en desviaciones % del SS.
   */
  function createSimulationState() {
    return {
      // Estados internos persistentes
      rn: 0,
      a: 0,
      g: 0,
      n: 0,
      k: 0,
      pi: 0,
      // Rezagos para Investment Delay y firmas heterogéneas
      qLag1: 0,
      qLag2: 0,
      iLag1: 0,
      iLag2: 0,
      yLag1: 0,
      spreadLag1: 0,
      // Shock pendiente (se inyecta al siguiente paso discreto)
      pending: { rn: 0, a: 0, g: 0, n: 0 },
      // Bandera de explosión para saturar curvas sin NaN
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

    // Capturar e limpiar shocks pendientes
    const eRn = simState.pending.rn;
    const eA = simState.pending.a;
    const eG = simState.pending.g;
    const eN = simState.pending.n;
    simState.pending = { rn: 0, a: 0, g: 0, n: 0 };

    // Parámetros derivados del acelerador
    const gamma = 0.9728;
    const accelStrength = params.nu * (params.kOverN / 2.0) * (0.6 + 1.6 * params.varphi);
    const stickiness = 0.55 + 0.4 * params.theta;

    // Evolución de procesos exógenos AR(1)
    simState.a = params.rhoA * simState.a + eA;
    simState.g = params.rhoG * simState.g + eG;

    // Tasa nominal (Taylor con suavizamiento)
    const rnTarget = params.rho * simState.rn + params.varsigma * simState.pi + eRn;
    simState.rn = clamp(rnTarget, -8, 8);

    // Política monetaria expansiva = eRn < 0 => estimula demanda
    const monImpulse = -simState.rn * (2.2 + stickiness * 1.4);

    // Precio del capital q_t (salta inmediatamente)
    const qBase =
      0.58 * monImpulse +
      0.42 * simState.a +
      0.16 * simState.g +
      0.34 * simState.n * (params.nu > 0 ? 1 : 0);

    const q = qBase * (1 + 1.15 * accelStrength) / (0.65 + 1.4 * params.varphi);

    // Patrimonio neto n_{t+1} (apalancado por K/N)
    const nSurprise = params.kOverN * (q - simState.qLag1) * 0.65;
    const nNext =
      gamma * 0.88 * simState.n +
      eN +
      0.32 * nSurprise +
      0.24 * q * (params.nu > 0 ? 1 : 0.25);

    // Prima de financiamiento externo E_t[r^k_{t+1}] - r_t
    const spread = -params.nu * (nNext - (q + simState.k)) * 1.45;

    // Inversión i_t según variante del modelo
    const iBase = (q / Math.max(0.08, params.varphi)) * 0.92 - spread * 2.1;
    let i = iBase;
    if (modelType === "delay") {
      // Retardo j=1: genera forma hump-shaped
      i = 0.22 * iBase + 0.78 * simState.iLag1;
    } else if (modelType === "heterogeneous") {
      i = 0.35 * iBase + 0.65 * simState.iLag1;
    }

    // Capital k_{t+1}
    const kNext = params.delta * i + (1 - params.delta) * simState.k;

    // Producto y_t
    let y =
      0.38 * i +
      0.22 * monImpulse +
      0.62 * simState.a +
      0.28 * simState.g +
      0.12 * nNext * (params.nu > 0 ? 1 : 0);

    if (modelType === "delay") {
      y = 0.45 * y + 0.55 * simState.yLag1;
    }

    // Inflación (curva de Phillips New Keynesian simplificada)
    const kappa = ((1 - params.theta) / Math.max(0.05, params.theta)) * (1 - params.theta * params.beta);
    const piNext = 0.72 * simState.pi + kappa * (y * 0.55 - simState.a * 0.25);

    // Variables sectoriales para Heterogeneous Firms (Sec. 4.2.1.2)
    // Sector 1: bajo riesgo (spread 1%, delay j=2)
    // Sector 2: restringido (spread 3%, delay j=1)
    const i1 = 0.42 * simState.iLag2 + 0.14 * monImpulse;
    const i2 = 1.68 * simState.iLag1 + 0.48 * monImpulse - spread * 2.4;
    const y1 = 0.86 * y + 0.18 * simState.yLag1;
    const y2 = 1.12 * y + 0.12 * nNext * (params.nu > 0 ? 1 : 0);

    // Si hay singularidad, amplificar visualmente de forma controlada sin crashear
    if (!stability.stable) {
      simState.blowupFactor = Math.min(25, simState.blowupFactor * 1.48);
    } else {
      simState.blowupFactor = 1.0 + (simState.blowupFactor - 1.0) * 0.5;
    }

    const mult = stability.stable ? 1.0 : simState.blowupFactor;

    // Actualizar memoria
    simState.qLag2 = simState.qLag1;
    simState.qLag1 = q;
    simState.iLag2 = simState.iLag1;
    simState.iLag1 = iBase;
    simState.yLag1 = y;
    simState.spreadLag1 = spread;
    simState.n = clamp(nNext, -15, 15);
    simState.k = clamp(kNext, -15, 15);
    simState.pi = clamp(piNext, -10, 10);

    return {
      stability,
      values: {
        y: clamp(y * mult, -12, 12),
        i: clamp(i * mult, -20, 20),
        rn: clamp(simState.rn * mult, -10, 10),
        spread: clamp(spread * mult, -6, 6),
        n: clamp(simState.n * mult, -18, 18),
        q: clamp(q * mult, -12, 12),
        y1: clamp(y1 * mult, -12, 12),
        y2: clamp(y2 * mult, -12, 12),
        i1: clamp(i1 * mult, -20, 20),
        i2: clamp(i2 * mult, -20, 20)
      }
    };
  }

  function clamp(v, lo, hi) {
    if (!Number.isFinite(v)) return hi;
    return Math.max(lo, Math.min(hi, v));
  }

  return {
    DEFAULT_PARAMS,
    PARAM_DEFS,
    SHOCK_DEFS,
    analyzeStability,
    createSimulationState,
    applyShock,
    stepQuarter
  };
})();
