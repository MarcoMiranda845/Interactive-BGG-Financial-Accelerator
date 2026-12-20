/**
 * BGG (1999) — Motor dinámico exacto.
 *
 * Resuelve el modelo log-linealizado del Handbook (ecs. 4.14-4.27) SIN coeficientes
 * inventados: el sistema completo (todas las fechas t = 0..T) se apila como un problema
 * de valores en la frontera lineal, con previsión perfecta tras el shock inicial y la
 * condición terminal "las variables dejan de moverse" (necesario para el shock tecnológico
 * permanente, rho_a = 1). Como el modelo es lineal, una sola factorización LU da la
 * respuesta al impulso (IRF) de cada shock y cualquier secuencia de shocks es superposición.
 *
 * Modelos:
 *   baseline       Sec. 4.2          ec. (4.19): q_t = phi (i_t - k_t)
 *   delay          Sec. 4.2.1.1      i_0 predeterminada; E_t{q_{t+1} - phi(i_{t+1}-k_{t+1})}=0
 *   heterogeneous  Sec. 4.2.1.2      2 sectores (CES), j1 = 2, j2 = 1, phi = 0.10
 *
 * Determinación (Blanchard-Kahn): se cuentan las raíces de det P(lambda) dentro del
 * círculo unitario con el principio del argumento y se comparan con las condiciones
 * iniciales del sistema.
 */
const BGGSolver = (() => {
  // ---------------------------------------------------------------- calibración
  // Valores del paper (Sec. 5.1) salvo los marcados "supuesto".
  const FIXED = {
    alpha: 0.35,        // participación del capital
    labShare: 0.64,     // participación del trabajo de los hogares (1-a)(1-Omega) = 0.64
    eta: 3.0,           // elasticidad oferta de trabajo
    gamma: 0.9728,      // supervivencia empresarial (1 - 0.0272)
    gY: 0.20,           // G/Y
    spreadSS: 0.005,    // R^k - R = 200 pb anuales = 0.5% trimestral
    markup: 1.10,       // X: supuesto (el paper no lo reporta); afecta solo K/Y, I/Y
    ceY: 0.01,          // C^e/Y: supuesto (el paper solo dice "bajo peso")
    a: 0.5125,          // peso CES del sector 1 (Sec. 5.2.3)
    rhoCES: 0.9,        // exponente CES (Sec. 5.2.3)
    // contrato CSV (Ap. A, sigma^2 = 0.28, mu = 0.12): elasticidades relativas por sector
    nuRel: [0.70, 1.19],   // nu_i / nu  (premio 1% y 3% anual)
    knRel: [0.953, 1.038], // (K/N)_i / (K/N)
    spreadSec: [0.0025, 0.0075], // 1% y 3% anual en trimestral
    lag: [2, 1]         // j1, j2
  };

  const DEFAULT_PARAMS = {
    beta: 0.99, theta: 0.75, delta: 0.025, varphi: 0.25, nu: 0.05, kOverN: 2.0,
    rho: 0.90, varsigma: 0.11, rhoA: 1.00, rhoG: 0.95
  };

  function getDefaultsForModel(modelType) {
    return { ...DEFAULT_PARAMS, varphi: modelType === "heterogeneous" ? 0.10 : 0.25 };
  }

  const PARAM_DEFS = [
    { key: "nu", sym: "ν", label: "Elasticidad prima", min: 0.0, max: 0.60, step: 0.005 },
    { key: "kOverN", sym: "K/N", label: "Apalancamiento", min: 1.0, max: 5.5, step: 0.1 },
    { key: "theta", sym: "θ", label: "Rigidez Calvo", min: 0.05, max: 0.95, step: 0.01 },
    { key: "varphi", sym: "φ", label: "Costo ajuste K", min: 0.05, max: 0.80, step: 0.01 },
    { key: "rho", sym: "ρ", label: "Suavizamiento tasa", min: 0.0, max: 0.99, step: 0.01 },
    { key: "varsigma", sym: "ς", label: "Regla Taylor (π)", min: 0.0, max: 0.50, step: 0.01 },
    { key: "rhoA", sym: "ρₐ", label: "Persistencia TFP", min: 0.50, max: 1.00, step: 0.01 },
    { key: "rhoG", sym: "ρ_g", label: "Persistencia gasto", min: 0.0, max: 0.99, step: 0.01 },
    { key: "delta", sym: "δ", label: "Depreciación", min: 0.005, max: 0.08, step: 0.005 },
    { key: "beta", sym: "β", label: "Descuento", min: 0.94, max: 0.998, step: 0.002 }
  ];

  // 25 pb anuales = 0.0625 pp trimestrales (el modelo es trimestral). "+" = alza de tasa.
  const SHOCK_DEFS = [
    { id: "rn", name: "Política Monetaria", sym: "ε_rn (±25 pb anual)", step: 0.0625, unit: "pp trim." },
    { id: "a", name: "Tecnología (TFP)", sym: "ε_a (±1.0%)", step: 1.0, unit: "%" },
    { id: "g", name: "Gasto Público", sym: "ε_g (±1.0%)", step: 1.0, unit: "%" },
    { id: "n", name: "Riqueza / Balance", sym: "ε_n (±1.0%)", step: 1.0, unit: "%" }
  ];

  const T_DEFAULT = 480; // horizonte del problema apilado (trimestres): raíces cercanas a 1 exigen horizonte largo

  // ---------------------------------------------------------------- estado estacionario
  function steady(p) {
    const F = FIXED;
    const R = 1 / p.beta;
    const Rk = R + F.spreadSS;
    const eps = (1 - p.delta) / Rk;
    const KY = F.alpha / (F.markup * (Rk - 1 + p.delta));
    const IY = p.delta * KY;
    const CeY = F.ceY;
    const GY = F.gY;
    const CY = 1 - IY - GY - CeY;
    const kappa = ((1 - p.theta) / p.theta) * (1 - p.theta * p.beta);
    const Gam = F.gamma * Rk * p.kOverN;
    return { R, Rk, eps, KY, IY, CeY, GY, CY, kappa, Gam, lab: F.labShare, alpha: F.alpha, eta: F.eta };
  }

  // ---------------------------------------------------------------- álgebra lineal
  // LU con pivoteo parcial para matrices de banda (kl subdiagonales, ku superdiagonales).
  // Almacenamiento por filas: fila r guarda columnas [r-kl, r+ku+kl] en W = 2kl+ku+1 celdas.
  function bandCreate(N, kl, ku) {
    const W = 2 * kl + ku + 1;
    return { N, kl, ku, W, d: new Float64Array(N * W) };
  }
  function bandIdx(B, r, c) { return r * B.W + (c - r + B.kl); }

  function bandFactor(B) {
    const { N, kl, ku, W, d } = B;
    const piv = new Int32Array(N);
    const reach = kl + ku;
    for (let c = 0; c < N; c++) {
      const rmax = Math.min(c + kl, N - 1);
      let m = c, best = Math.abs(d[bandIdx(B, c, c)]);
      for (let r = c + 1; r <= rmax; r++) {
        const v = Math.abs(d[bandIdx(B, r, c)]);
        if (v > best) { best = v; m = r; }
      }
      piv[c] = m;
      if (best < 1e-14) return { singular: true, B, piv };
      const jmax = Math.min(c + reach, N - 1);
      if (m !== c) {
        for (let j = c; j <= jmax; j++) {
          const i1 = bandIdx(B, c, j), i2 = bandIdx(B, m, j);
          const t = d[i1]; d[i1] = d[i2]; d[i2] = t;
        }
      }
      const piv0 = d[bandIdx(B, c, c)];
      for (let r = c + 1; r <= rmax; r++) {
        const ir = bandIdx(B, r, c);
        const f = d[ir];
        if (f === 0) continue;
        const l = f / piv0;
        d[ir] = l;
        for (let j = c + 1; j <= jmax; j++) {
          const u = d[bandIdx(B, c, j)];
          if (u !== 0) d[bandIdx(B, r, j)] -= l * u;
        }
      }
    }
    return { singular: false, B, piv };
  }

  function bandSolve(lu, b) {
    const { B, piv } = lu;
    const { N, kl, ku, d } = B;
    const x = Float64Array.from(b);
    for (let c = 0; c < N; c++) {
      const m = piv[c];
      if (m !== c) { const t = x[c]; x[c] = x[m]; x[m] = t; }
      const xc = x[c];
      if (xc !== 0) {
        const rmax = Math.min(c + kl, N - 1);
        for (let r = c + 1; r <= rmax; r++) {
          const l = d[bandIdx(B, r, c)];
          if (l !== 0) x[r] -= l * xc;
        }
      }
    }
    const reach = kl + ku;
    for (let r = N - 1; r >= 0; r--) {
      let sum = x[r];
      const jmax = Math.min(r + reach, N - 1);
      for (let j = r + 1; j <= jmax; j++) sum -= d[bandIdx(B, r, j)] * x[j];
      x[r] = sum / d[bandIdx(B, r, r)];
    }
    return x;
  }

  // det complejo por eliminación gaussiana (matrices pequeñas n x n)
  function cdet(n, re, im) {
    let dr = 1, di = 0;
    for (let c = 0; c < n; c++) {
      let m = c, best = re[c * n + c] ** 2 + im[c * n + c] ** 2;
      for (let r = c + 1; r < n; r++) {
        const v = re[r * n + c] ** 2 + im[r * n + c] ** 2;
        if (v > best) { best = v; m = r; }
      }
      if (best < 1e-300) return [0, 0];
      if (m !== c) {
        for (let j = 0; j < n; j++) {
          let t = re[c * n + j]; re[c * n + j] = re[m * n + j]; re[m * n + j] = t;
          t = im[c * n + j]; im[c * n + j] = im[m * n + j]; im[m * n + j] = t;
        }
        dr = -dr; di = -di;
      }
      const pr = re[c * n + c], pi = im[c * n + c];
      const nr = dr * pr - di * pi, ni = dr * pi + di * pr;
      dr = nr; di = ni;
      const den = pr * pr + pi * pi;
      for (let r = c + 1; r < n; r++) {
        const fr = (re[r * n + c] * pr + im[r * n + c] * pi) / den;
        const fi = (im[r * n + c] * pr - re[r * n + c] * pi) / den;
        if (fr === 0 && fi === 0) continue;
        for (let j = c; j < n; j++) {
          const ur = re[c * n + j], ui = im[c * n + j];
          re[r * n + j] -= fr * ur - fi * ui;
          im[r * n + j] -= fr * ui + fi * ur;
        }
      }
    }
    return [dr, di];
  }

  // ---------------------------------------------------------------- definición de modelos
  // Cada modelo expone: n (variables por fecha), names, resid(U, exo, T) y outputs(U, exo, T).
  // exo = { a, g, rn, n }: trayectorias exógenas (Float64Array T+1; fuera de rango: 0 antes, último valor después).

  function makeAccessors(n, T) {
    return {
      get(U, t, v) { if (t < 0) return 0; if (t > T) t = T; return U[t * n + v]; },
      ex(arr, t) { if (t < 0) return 0; if (t > T) t = T; return arr[t]; }
    };
  }

  function modelBaselineOrDelay(p, modelType, T) {
    const s = steady(p);
    const n = 7; // c, q, i, k, n, pi, rn
    const C = 0, Q = 1, I = 2, K = 3, N = 4, PI = 5, RN = 6;
    const names = ["c", "q", "i", "k", "n", "pi", "rn"];
    const { get, ex } = makeAccessors(n, T);
    const lag = modelType === "delay" ? 1 : 0;

    // magnitudes derivadas en la fecha t (y, h, x, rk, r)
    function derived(U, exo, t) {
      const c = get(U, t, C), i = get(U, t, I), k = get(U, t, K);
      const y = s.CY * c + s.IY * i + s.GY * ex(exo.g, t) + s.CeY * get(U, t + 1, N);
      const h = (y - ex(exo.a, t) - s.alpha * k) / s.lab;
      const x = y - c - h * (1 + 1 / s.eta);
      const rk = (1 - s.eps) * (y - k - x) + s.eps * get(U, t, Q) - get(U, t - 1, Q);
      const r = get(U, t, RN) - get(U, t, PI);
      return { y, h, x, rk, r };
    }

    function residAt(U, exo, t, res) {
      {
        const d0 = derived(U, exo, t), d1 = derived(U, exo, t + 1);
        const b = t * n;
        // E1 Euler (4.15): c_t = -r_{t+1} + c_{t+1}
        res[b + C] = get(U, t, C) - get(U, t + 1, C) + d1.r;
        // E2 prima (4.17)+(4.18): r^k_{t+1} - r_{t+1} = -nu [n_{t+1} - (q_t + k_{t+1})]
        res[b + Q] = d1.rk - d1.r + p.nu * (get(U, t + 1, N) - get(U, t, Q) - get(U, t + 1, K));
        // E3 inversión-q (4.19) o con retardo j (Sec. 4.2.1.1): i_t predeterminada para t < j
        res[b + I] = t < lag ? get(U, t, I) : get(U, t, Q) - p.varphi * (get(U, t, I) - get(U, t, K));
        // E4 capital (4.23), dato como k_t = delta i_{t-1} + (1-delta) k_{t-1}
        res[b + K] = get(U, t, K) - p.delta * get(U, t - 1, I) - (1 - p.delta) * get(U, t - 1, K);
        // E5 patrimonio (4.24) como n_t = Gam (rk_{t-1} - r_{t-1}) + r_{t-1} + n_{t-1} + eps_n_{t-1}
        if (t === 0) res[b + N] = get(U, 0, N);
        else {
          const dm = derived(U, exo, t - 1);
          res[b + N] = get(U, t, N) - (s.Gam * (dm.rk - dm.r) + dm.r + get(U, t - 1, N) + ex(exo.n, t - 1));
        }
        // E6 Phillips (4.22): pi_t = E_{t-1}{-kappa x_t + beta pi_{t+1}}; pi_0 = 0 (precios fijados antes)
        res[b + PI] = t === 0 ? get(U, 0, PI)
          : get(U, t, PI) + s.kappa * d0.x - p.beta * get(U, t + 1, PI);
        // E7 regla de política (4.25)
        res[b + RN] = get(U, t, RN) - p.rho * get(U, t - 1, RN) - p.varsigma * get(U, t - 1, PI) - ex(exo.rn, t);
      }
    }

    function outputs(U, exo) {
      const o = { y: [], i: [], c: [], k: [], q: [], n: [], pi: [], rn: [], rr: [], spread: [], x: [], h: [], rk: [],
        cY: [], iY: [], gY: [], ceY: [] };
      for (let t = 0; t <= T; t++) {
        const d = derived(U, exo, t);
        o.y.push(d.y); o.i.push(get(U, t, I)); o.c.push(get(U, t, C)); o.k.push(get(U, t, K));
        o.q.push(get(U, t, Q)); o.n.push(get(U, t + 1, N)); o.pi.push(4 * get(U, t, PI));
        o.rn.push(4 * get(U, t, RN)); o.rr.push(4 * d.r);
        o.spread.push(-4 * p.nu * (get(U, t + 1, N) - get(U, t, Q) - get(U, t + 1, K)));
        o.x.push(d.x); o.h.push(d.h); o.rk.push(d.rk);
        o.cY.push(s.CY * get(U, t, C)); o.iY.push(s.IY * get(U, t, I));
        o.gY.push(s.GY * ex(exo.g, t)); o.ceY.push(s.CeY * get(U, t + 1, N));
      }
      return o;
    }
    return { n, names, residAt, outputs, steady: s, T, jumpers: 3 };
  }

  function modelHeterogeneous(p, T) {
    const F = FIXED;
    const s = steady(p);
    const a = F.a, rhoC = F.rhoCES;
    const n = 11; // c, pi, rn, y q1 i1 k1 n1, q2 i2 k2 n2
    const C = 0, PI = 1, RN = 2;
    const sec = [3, 7]; // base de cada sector: q, i, k, n (+0..+3)
    const names = ["c", "pi", "rn", "q1", "i1", "k1", "n1", "q2", "i2", "k2", "n2"];
    const { get, ex } = makeAccessors(n, T);
    const w = [a, 1 - a];
    const nu_i = [p.nu * F.nuRel[0], p.nu * F.nuRel[1]];
    const kn_i = [p.kOverN * F.knRel[0], p.kOverN * F.knRel[1]];
    const Rk_i = [s.R + F.spreadSec[0], s.R + F.spreadSec[1]];
    const eps_i = Rk_i.map((r) => (1 - p.delta) / r);
    const Gam_i = [0, 1].map((i) => F.gamma * Rk_i[i] * kn_i[i]);
    const phi = p.varphi;
    const ell = 1 / s.lab;

    function agg(U, t, off) { return w[0] * get(U, t, sec[0] + off) + w[1] * get(U, t, sec[1] + off); }

    function derived(U, exo, t) {
      const c = get(U, t, C);
      const iA = agg(U, t, 1), kA = agg(U, t, 2);
      const y = s.CY * c + s.IY * iA + s.GY * ex(exo.g, t) + s.CeY * w[0] * get(U, t + 1, sec[0] + 3) + s.CeY * w[1] * get(U, t + 1, sec[1] + 3);
      const A = ex(exo.a, t);
      const k1 = get(U, t, sec[0] + 2), k2 = get(U, t, sec[1] + 2);
      const d = (ell * s.alpha * (k1 - k2)) / (ell - rhoC); // y1 - y2
      const y1 = y + w[1] * d, y2 = y - w[0] * d;
      const h = ell * (y - A - s.alpha * kA);
      const h1 = ell * (y1 - A - s.alpha * k1);
      const x = (rhoC - 1) * (y1 - y) + y1 - h1 - c - h / s.eta;
      const pr = [(rhoC - 1) * (y1 - y), (rhoC - 1) * (y2 - y)];
      const yy = [y1, y2];
      const r = get(U, t, RN) - get(U, t, PI);
      const rk = [0, 1].map((i) =>
        (1 - eps_i[i]) * (pr[i] + yy[i] - get(U, t, sec[i] + 2) - x) + eps_i[i] * get(U, t, sec[i]) - get(U, t - 1, sec[i]));
      return { y, y1, y2, h, x, r, rk, pr };
    }

    function residAt(U, exo, t, res) {
      {
        const d0 = derived(U, exo, t), d1 = derived(U, exo, t + 1);
        const b = t * n;
        res[b + C] = get(U, t, C) - get(U, t + 1, C) + d1.r;
        res[b + PI] = t === 0 ? get(U, 0, PI) : get(U, t, PI) + s.kappa * d0.x - p.beta * get(U, t + 1, PI);
        res[b + RN] = get(U, t, RN) - p.rho * get(U, t - 1, RN) - p.varsigma * get(U, t - 1, PI) - ex(exo.rn, t);
        for (let i = 0; i < 2; i++) {
          const o = sec[i];
          // prima sectorial (4.17)
          res[b + o] = d1.rk[i] - d1.r + nu_i[i] * (get(U, t + 1, o + 3) - get(U, t, o) - get(U, t + 1, o + 2));
          // vínculo q-inversión con retardo j_i
          res[b + o + 1] = t < F.lag[i] ? get(U, t, o + 1) : get(U, t, o) - phi * (get(U, t, o + 1) - get(U, t, o + 2));
          // capital sectorial
          res[b + o + 2] = get(U, t, o + 2) - p.delta * get(U, t - 1, o + 1) - (1 - p.delta) * get(U, t - 1, o + 2);
          // patrimonio sectorial
          if (t === 0) res[b + o + 3] = get(U, 0, o + 3);
          else {
            const dm = derived(U, exo, t - 1);
            res[b + o + 3] = get(U, t, o + 3) -
              (Gam_i[i] * (dm.rk[i] - dm.r) + dm.r + get(U, t - 1, o + 3) + ex(exo.n, t - 1));
          }
        }
      }
    }

    function outputs(U, exo) {
      const o = { y: [], y1: [], y2: [], i: [], i1: [], i2: [], c: [], k: [], q: [], n: [], n1: [], n2: [],
        pi: [], rn: [], rr: [], spread: [], spread1: [], spread2: [], x: [], h: [],
        cY: [], iY: [], gY: [], ceY: [] };
      for (let t = 0; t <= T; t++) {
        const d = derived(U, exo, t);
        const sp = [0, 1].map((i) => -4 * nu_i[i] * (get(U, t + 1, sec[i] + 3) - get(U, t, sec[i]) - get(U, t + 1, sec[i] + 2)));
        o.y.push(d.y); o.y1.push(d.y1); o.y2.push(d.y2);
        o.i.push(agg(U, t, 1)); o.i1.push(get(U, t, sec[0] + 1)); o.i2.push(get(U, t, sec[1] + 1));
        o.c.push(get(U, t, C)); o.k.push(agg(U, t, 2)); o.q.push(agg(U, t, 0));
        o.n.push(w[0] * get(U, t + 1, sec[0] + 3) + w[1] * get(U, t + 1, sec[1] + 3));
        o.n1.push(get(U, t + 1, sec[0] + 3)); o.n2.push(get(U, t + 1, sec[1] + 3));
        o.pi.push(4 * get(U, t, PI)); o.rn.push(4 * get(U, t, RN)); o.rr.push(4 * d.r);
        o.spread.push(w[0] * sp[0] + w[1] * sp[1]); o.spread1.push(sp[0]); o.spread2.push(sp[1]);
        o.x.push(d.x); o.h.push(d.h);
        o.cY.push(s.CY * get(U, t, C)); o.iY.push(s.IY * agg(U, t, 1)); o.gY.push(s.GY * ex(exo.g, t));
        o.ceY.push(s.CeY * (w[0] * get(U, t + 1, sec[0] + 3) + w[1] * get(U, t + 1, sec[1] + 3)));
      }
      return o;
    }
    return { n, names, residAt, outputs, steady: s, T, jumpers: 4 };
  }

  function buildModel(p, modelType, T) {
    return modelType === "heterogeneous" ? modelHeterogeneous(p, T) : modelBaselineOrDelay(p, modelType, T);
  }

  // ---------------------------------------------------------------- IRFs
  const LAGS = 2; // las ecuaciones de la fecha t usan u_{t-2} .. u_{t+2}

  function zeroExo(T) {
    return { a: new Float64Array(T + 1), g: new Float64Array(T + 1), rn: new Float64Array(T + 1), n: new Float64Array(T + 1) };
  }

  function exoForShock(id, amount, p, T) {
    const e = zeroExo(T);
    if (id === "rn") e.rn[0] = amount;
    else if (id === "n") e.n[0] = amount;
    else if (id === "a") for (let t = 0; t <= T; t++) e.a[t] = amount * Math.pow(p.rhoA, t);
    else if (id === "g") for (let t = 0; t <= T; t++) e.g[t] = amount * Math.pow(p.rhoG, t);
    return e;
  }

  // Jacobiano en banda: la fecha t solo depende de las columnas t-2..t+2.
  function jacobianBand(model) {
    const { n, residAt, T } = model;
    const N = (T + 1) * n;
    const kl = (LAGS + 1) * n - 1, ku = (LAGS + 1) * n - 1;
    const B = bandCreate(N, kl, ku);
    const ex0 = zeroExo(T);
    const U = new Float64Array(N);
    const out = new Float64Array(N);
    for (let t = 0; t <= T; t++) {
      for (let tc = Math.max(0, t - LAGS); tc <= Math.min(T, t + LAGS); tc++) {
        for (let v = 0; v < n; v++) {
          const col = tc * n + v;
          U[col] = 1;
          for (let e = 0; e < n; e++) out[t * n + e] = 0;
          residAt(U, ex0, t, out);
          U[col] = 0;
          for (let e = 0; e < n; e++) {
            const val = out[t * n + e];
            if (val !== 0) B.d[bandIdx(B, t * n + e, col)] = val;
          }
        }
      }
    }
    return B;
  }

  // Bloques M_j (j = -2..2) de una fecha interior: P(lambda) = sum M_j lambda^(j+2)
  function blocksAt(model, tm) {
    const { n, residAt, T } = model;
    const N = (T + 1) * n;
    const ex0 = zeroExo(T);
    const U = new Float64Array(N);
    const out = new Float64Array(N);
    const blocks = {};
    for (let j = -LAGS; j <= LAGS; j++) {
      const M = new Float64Array(n * n);
      for (let v = 0; v < n; v++) {
        const col = (tm + j) * n + v;
        U[col] = 1;
        for (let e = 0; e < n; e++) out[tm * n + e] = 0;
        residAt(U, ex0, tm, out);
        U[col] = 0;
        for (let e = 0; e < n; e++) M[e * n + v] = out[tm * n + e];
      }
      blocks[j] = M;
    }
    return { blocks, n };
  }

  function residFull(model, U, exo) {
    const N = (model.T + 1) * model.n;
    const res = new Float64Array(N);
    for (let t = 0; t <= model.T; t++) model.residAt(U, exo, t, res);
    return res;
  }

  const SHOCK_IDS = ["rn", "a", "g", "n"];

  // IRFs unitarias (+1 unidad de cada shock) y diagnóstico del sistema.
  function computeIRFs(p, modelType, T = T_DEFAULT) {
    const model = buildModel(p, modelType, T);
    const B = jacobianBand(model);
    const lu = bandFactor(B);
    const N = (T + 1) * model.n;
    const out = { model, T, singular: lu.singular, irf: {} };
    if (lu.singular) return out;
    for (const id of SHOCK_IDS) {
      const exo = exoForShock(id, 1, p, T);
      const rhs = residFull(model, new Float64Array(N), exo);
      for (let j = 0; j < N; j++) rhs[j] = -rhs[j];
      const U = bandSolve(lu, rhs);
      out.irf[id] = model.outputs(U, exo);
    }
    return out;
  }

  // ---------------------------------------------------------------- determinación (Blanchard-Kahn)
  // Cuenta ceros de det P(lambda) dentro de un círculo de radio rad (principio del argumento).
  function windingInside(blocks, n, rad, reverse, samples) {
    let prev = null, wind = 0, minAbs = Infinity;
    for (let k = 0; k <= samples; k++) {
      const th = (2 * Math.PI * k) / samples;
      const re = new Float64Array(n * n), im = new Float64Array(n * n);
      for (let j = -LAGS; j <= LAGS; j++) {
        const deg = j + LAGS;
        const pw = reverse ? 2 * LAGS - deg : deg;     // reverse: mu^(4) P(1/mu)
        const mag = Math.pow(rad, pw);
        const lr = mag * Math.cos(pw * th), li = mag * Math.sin(pw * th);
        const M = blocks[j];
        for (let q = 0; q < n * n; q++) { re[q] += M[q] * lr; im[q] += M[q] * li; }
      }
      const [dr, di] = cdet(n, re, im);
      const ph = Math.atan2(di, dr);
      minAbs = Math.min(minAbs, Math.hypot(dr, di));
      if (prev !== null) {
        let dph = ph - prev;
        while (dph > Math.PI) dph -= 2 * Math.PI;
        while (dph < -Math.PI) dph += 2 * Math.PI;
        wind += dph;
      }
      prev = ph;
    }
    return Math.round(wind / (2 * Math.PI));
  }

  // U = # raíces finitas, no nulas, con |lambda| > 1;  S = # con 0 < |lambda| < 1.
  function rootCounts(model) {
    const { blocks, n } = blocksAt(model, Math.floor(model.T / 2));
    const SAMPLES = 1800, EPS = 1e-3, TOL = 1e-4;
    // Una raíz exactamente en 1 (p. ej. el patrimonio con nu = 0, que sigue un paseo aleatorio) es inocua: no se cuenta como inestable.
    const unitRev = windingInside(blocks, n, 1 / (1 + TOL), true, SAMPLES); // raíces de P_rev dentro: |lambda|>1+TOL o lambda=inf
    const tinyRev = windingInside(blocks, n, EPS, true, SAMPLES);   // solo lambda=inf
    const unit = windingInside(blocks, n, 1 + TOL, false, SAMPLES);
    const tiny = windingInside(blocks, n, EPS, false, SAMPLES);     // solo lambda=0
    return { unstable: unitRev - tinyRev, stable: unit - tiny };
  }

  function analyzeDeterminacy(res, modelType, p) {
    const J = res.model.jumpers;
    const taylorLR = p.rho >= 0.999 ? Infinity : p.varsigma / (1 - p.rho);
    const out = { jumpers: J, taylorLR, taylorOK: taylorLR > 1, status: "determinate", detail: "", unstable: null, stable: null };
    if (res.singular) {
      out.status = "singular";
      out.detail = "El sistema apilado es singular: no hay solución única.";
      return out;
    }
    const rc = rootCounts(res.model);
    out.unstable = rc.unstable; out.stable = rc.stable;
    if (rc.unstable < J) {
      out.status = "indeterminate";
      out.detail = `Hay ${rc.unstable} raíces con |λ|>1 y ${J} variables de salto (c, q, π_{t+1}${J === 4 ? ", q₂" : ""}): faltan raíces inestables para fijar las variables de salto ⇒ indeterminación (múltiples equilibrios autocumplidos).`;
    } else if (rc.unstable > J) {
      out.status = "explosive";
      out.detail = `Hay ${rc.unstable} raíces con |λ|>1 pero solo ${J} variables de salto: sobran raíces inestables ⇒ no existe trayectoria acotada (la espiral deuda-activos explota).`;
    }
    if (out.status === "determinate" && taylorLR <= 1 + 1e-9) {
      out.status = "indeterminate";
      out.detail = "Frontera del principio de Taylor: ς/(1−ρ) = 1 (raíz unitaria). Con ς/(1−ρ) ≤ 1 no hay solución única.";
    }
    return out;
  }

  // ---------------------------------------------------------------- API
  // Primero se diagnostica la determinación (con un horizonte corto, solo hacen falta los bloques de la
  // ecuación en diferencias). Si hay solución única se resuelve con horizonte largo; si no, la solución
  // del problema de horizonte finito es solo una de infinitas (o ninguna acotada) y se marca como tal.
  function solve(p, modelType, opts = {}) {
    const { T = T_DEFAULT, determinacy = true, convergence = true } = opts;
    const small = { model: buildModel(p, modelType, 24), singular: false };
    let det = null;
    if (determinacy) det = analyzeDeterminacy(small, modelType, p);
    const ok = !det || det.status === "determinate";
    const res = computeIRFs(p, modelType, ok ? T : 80);
    res.params = { ...p };
    res.modelType = modelType;
    res.determinacy = det;
    res.reliable = ok;
    if (ok && convergence && !res.singular) {
      const half = computeIRFs(p, modelType, Math.round(T / 2));
      let num = 0, den = 1e-12;
      for (const id of SHOCK_IDS) for (let t = 0; t <= 40; t++) {
        num = Math.max(num, Math.abs(res.irf[id].y[t] - half.irf[id].y[t]));
        den = Math.max(den, Math.abs(res.irf[id].y[0]));
      }
      res.convErr = num / den; // diferencia relativa entre horizontes T y T/2
    }
    return res;
  }

  return {
    FIXED, DEFAULT_PARAMS, getDefaultsForModel, PARAM_DEFS, SHOCK_DEFS, SHOCK_IDS, T_DEFAULT,
    steady, solve, computeIRFs, buildModel, blocksAt, rootCounts, analyzeDeterminacy,
    exoForShock, zeroExo, bandCreate, bandFactor, bandSolve
  };
})();

if (typeof module !== "undefined") module.exports = BGGSolver;
