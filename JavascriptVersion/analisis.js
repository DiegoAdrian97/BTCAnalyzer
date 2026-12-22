/*
 * El analisis completo, como analisis_btc.py: recibe velas y datos del momento y devuelve las filas que
 * dibuja el dashboard. No pide nada a la red (eso lo hace datos.js), asi se puede comparar con Python.
 */
(function (root) {
  'use strict';
  const Ind = root.Ind || (typeof require !== 'undefined' ? require('./indicadores.js') : null);
  const Apr = root.Apr || (typeof require !== 'undefined' ? require('./aprendizaje.js') : null);
  const { ar, rnd, roundEven } = Ind;
  // precio redondeado con los decimales que pide su tamaño (como analisis_btc.py): 1 BTC, 2 desde 100, 3 desde 10, 4 XRP
  const decPrecio = (x) => { const a = Math.abs(x); return a >= 1000 ? 1 : a >= 100 ? 2 : a >= 10 ? 3 : 4; };
  const rp = (x) => (x === null || x === undefined ? null : rnd(x, decPrecio(x)));

  const MIN_SAMPLES = 40;
  const CHART_BARS = 300;
  const SCENARIO_STEPS = 12;
  const HOUR_MS = 3600000;
  const DAY_MS = 86400000;
  // temporalidad: [dias de historia, horizontes de probabilidad en velas]
  const TIMEFRAMES = { '5m': [30, [3, 12]], '15m': [90, [4, 16]], '30m': [180, [4, 16]], '1h': [365, [4, 24]], '4h': [730, [3, 6]], '1d': [1500, [3, 7, 30]] };   // 30: el plazo de 1 mes
  const DIAS_LARGOS = 3000;      // historia diaria para la semanal y la mensual (como DIAS_LARGOS de Python)
  const TF_MS = { '5m': 300000, '15m': 900000, '30m': 1800000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
  const TF_TXT = { '5m': '5 min', '15m': '15 min', '30m': '30 min', '1h': '1 hora', '4h': '4 horas', '1d': 'diario', '1w': 'semanal', '1M': 'mensual' };
  const NICE_STEPS = [];      // como en Python: 1, 2,5 y 5 por cada potencia de 10
  for (let k = -4; k < 6; k++) for (const m of [1, 2.5, 5]) NICE_STEPS.push(m * 10 ** k);

  // ---------- formato ----------
  const ap = (x) => ar(x, Math.abs(x) >= 1000 ? 0 : Math.abs(x) >= 10 ? 2 : 4);     // precio: con decimales si vale menos de 1.000 (4 debajo de 10)
  const arp = (x, d = 1) => (x > 0 ? '+' : '') + ar(x, d) + '%';
  const pct = (a, b) => (a / b - 1) * 100;
  const lc1 = (s) => {   // sin tocar siglas como R1, POC o EMA 200 (dos mayusculas seguidas) ni onda C
  const d = s.slice(0, 2);
  return d === d.toUpperCase() && d !== d.toLowerCase() ? s : s.slice(0, 1).toLowerCase() + s.slice(1);
};
  const TZ_MS = -3 * HOUR_MS;                                      // Argentina, sin horario de verano
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const local = (ms) => new Date(ms + TZ_MS);
  const fmtLocal = (ms) => { const d = local(ms); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  const isoLocal = (ms) => {
    const d = local(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(ms % 1000, 3)}-03:00`;
  };
  const utcDate = (ms) => new Date(ms).toISOString().slice(0, 10);

  function trendWord(c, e20, e50, e200) {
    if (c > e20 && e20 > e50 && e50 > e200) return 'Alcista fuerte';
    if (c < e20 && e20 < e50 && e50 < e200) return 'Bajista fuerte';
    if (c > e200) return c < e50 ? 'Alcista con dudas' : 'Alcista';
    return c > e50 ? 'Bajista con rebote' : 'Bajista';
  }

  function label(minutes) {
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)} h`;
    return `${Math.floor(minutes / 1440)} d`;
  }

  // ---------- situaciones parecidas ----------
  // la situacion de cada vela (que rasgos se comparan) la elige el aprendizaje: ver aprendizaje.js
  function similar(st, last, warmup) {
    const now = st[st.length - 1];
    let idxs = [], keep = 0;
    for (keep of [4, 3, 2, 1]) {
      idxs = [];
      for (let j = warmup; j < last; j++) {
        const s = st[j];
        if (s && s.slice(0, keep).every((x, k) => x === now[k])) idxs.push(j);
      }
      if (idxs.length >= MIN_SAMPLES) break;
    }
    return [idxs, keep];
  }

  const quantile = (sorted, p) => sorted[Math.min(Math.trunc(p * sorted.length), sorted.length - 1)];

  // ---------- movimiento fuerte en la proxima hora (como movimiento() de Python) ----------
  const MOV_CORTES = [0.8, 1.0, 1.3, 1.6, 2.0, 2.5];
  const MOV_TABLA = { BTC: { prob: [8, 12, 19, 32, 43, 60, 68], veces: [0.8, 0.96, 1.18, 1.53, 1.75, 2.3, 3.0], base: 14 },
    ZEC: { prob: [7, 8, 14, 24, 35, 50, 69], veces: [0.87, 0.94, 1.11, 1.38, 1.6, 2.0, 3.7], base: 11 },
    SOL: { prob: [7, 9, 16, 26, 40, 61, 76], veces: [0.84, 0.94, 1.14, 1.41, 1.77, 2.39, 3.52], base: 12 },
    XRP: { prob: [9, 11, 18, 29, 39, 53, 87], veces: [0.84, 0.94, 1.13, 1.43, 1.68, 2.15, 4.96], base: 14 },
    // BABA: perpetuo de la accion de Alibaba (como analisis_btc.py)
    BABA: { prob: [13, 24, 24, 48, 65, 86, 100], veces: [0.75, 1.15, 1.17, 1.94, 2.56, 3.56, 4.57], base: 22 },
    // NVDA, GOOGL y AMD (como analisis_btc.py)
    NVDA: { prob: [7, 26, 34, 46, 69, 89, 100], veces: [0.71, 1.29, 1.55, 1.85, 2.56, 3.48, 7.52], base: 22 },
    GOOGL: { prob: [10, 25, 36, 50, 58, 96, 100], veces: [0.78, 1.13, 1.55, 1.95, 2.41, 4.17, 3.31], base: 23 },
    AMD: { prob: [7, 20, 31, 40, 69, 79, 100], veces: [0.69, 1.17, 1.42, 1.77, 2.56, 3.43, 4.13], base: 20 },
    // AAPL, MSFT, AMZN, SPCX, META, TSLA y QQQ: futuros de Binance (como analisis_btc.py)
    AAPL: { prob: [10,  23,  33,  54,  72,  93,  100], veces: [0.76,  1.15,  1.41,  2.21,  2.99,  3.75,  4.1], base: 22 },
    MSFT: { prob: [9,  22,  34,  40,  75,  91,  100], veces: [0.75,  1.2,  1.44,  1.79,  2.8,  4.43,  4.33], base: 22 },
    AMZN: { prob: [9,  24,  34,  55,  66,  93,  94], veces: [0.73,  1.23,  1.5,  2.14,  2.67,  3.87,  4.18], base: 22 },
    SPCX: { prob: [9,  33,  41,  60,  67,  84,  92], veces: [0.62,  1.34,  1.68,  2.41,  2.73,  4.48,  4.03], base: 24 },
    META: { prob: [11,  28,  36,  52,  78,  92,  100], veces: [0.75,  1.27,  1.55,  2.13,  3.18,  4.94,  6.39], base: 25 },
    TSLA: { prob: [9,  29,  40,  57,  82,  89,  100], veces: [0.71,  1.37,  1.72,  2.23,  3.48,  4.71,  6.85], base: 25 },
    QQQ: { prob: [5,  15,  25,  50,  61,  61,  50], veces: [0.72,  1.11,  1.35,  2.01,  2.31,  2.5,  2.4], base: 18 },
    SPY: { prob: [5, 15, 24, 48, 63, 70, 100], veces: [0.77, 1.03, 1.32, 1.94, 2.36, 2.43, 2.33], base: 17 },
    // MELI: velas de Bitget (como analisis_btc.py)
    MELI: { prob: [20, 25, 36, 54, 59, 92, 0], veces: [0.95, 1.36, 1.56, 2.14, 2.68, 4.1, 1.79], base: 28 } };
  function percentil(v, q) {
    if (v <= q[0]) return 0;
    if (v >= q[q.length - 1]) return 100;
    for (let i = 1; i < q.length; i++) {
      if (v <= q[i]) { const lo = q[i - 1], hi = q[i], f = hi === lo ? 0 : (v - lo) / (hi - lo); return ((i - 1 + f) / (q.length - 1)) * 100; }
    }
    return 100;
  }
  function fase(y) { return y % 4 === 2 ? 'bajista' : `alcista ${(((y - 3) % 4) + 4) % 4 + 1}`; }
  // minimo probable en los proximos 6 meses (como piso de termometro.py)
  const ACCIONES_PISO = new Set(['BABA', 'NVDA', 'GOOGL', 'AMD', 'AAPL', 'MSFT', 'AMZN', 'SPCX', 'META', 'TSLA', 'QQQ', 'SPY', 'MSTR', 'MELI']);
  function interpCdf(x, xs, ys) {
    if (x <= xs[0]) return 0;
    if (x >= xs[xs.length - 1]) return 1;
    for (let i = 1; i < xs.length; i++) {
      if (x <= xs[i]) { const lo = xs[i - 1], hi = xs[i]; return hi === lo ? ys[i - 1] : ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - lo)) / (hi - lo); }
    }
    return 1;
  }
  /** Probabilidad de que el minimo de los proximos 180 dias quede debajo de exp(x) veces el precio de hoy. */
  function pisoProb(P, moneda, x, vol) {
    const own = P.own[moneda], pz = interpCdf(x / vol, P.zc || P.z, P.grid);   // zc: la zona del ciclo de hoy (si se midio que cambia)
    return own ? 0.5 * pz + 0.5 * interpCdf(x, own, P.grid) : pz;
  }
  const decPiso = (v) => (v >= 1000 ? 0 : v >= 10 ? 2 : 4);
  function piso(moneda, closesD, price, T, nowMs = Date.now()) {
    const P = T && T.piso;
    if (!P || price <= 0 || closesD.length < 366) return null;
    const lr = []; for (let i = closesD.length - 365; i < closesD.length; i++) lr.push(Math.log(closesD[i] / closesD[i - 1]));
    let med = 0; lr.forEach((v) => { med += v; }); med /= 365;
    let sq = 0; lr.forEach((v) => { sq += (v - med) ** 2; });
    const vol = Math.sqrt(sq / 365) * Math.sqrt(P.dias);
    if (!(vol > 0)) return null;
    const niveles = [50, 80, 90, 95].map((conf) => {
      let lo = -6, hi = 1;
      for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (pisoProb(P, moneda, mid, vol) < 1 - conf / 100) lo = mid; else hi = mid; }
      const v = price * Math.exp((lo + hi) / 2);
      return [conf, rnd(v, decPiso(v))];
    });
    // años anteriores desde esta misma fecha (bajistas y alcistas): cuanto cayo en los 180 dias siguientes
    const d = new Date(nowMs), doy = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
    const anterioresDe = (m) => {
      const out = [];
      Object.keys((P.analogos || {})[m] || {}).sort().forEach((y) => {
        const fila = P.analogos[m][y];
        let mejor = fila[0]; fila.forEach((e) => { if (Math.abs(e[0] - doy) < Math.abs(mejor[0] - doy)) mejor = e; });
        if (Math.abs(mejor[0] - doy) <= 4) out.push([+y, fase(+y), mejor[1]]);
      });
      return out;
    };
    const todas = {}; Object.keys(P.analogos || {}).sort().forEach((m) => { todas[m] = anterioresDe(m); });
    const anteriores = todas[moneda] || [];
    // filas completas (doy, caida %) de los años bajistas de cada moneda: el cliente calcula la chance de tocar la liquidacion
    const bajistas = {}; Object.keys(P.analogos || {}).sort().forEach((m) => {
      bajistas[m] = {}; Object.keys(P.analogos[m]).sort().forEach((y) => { if (fase(+y) === 'bajista') bajistas[m][y] = P.analogos[m][y]; });
    });
    return { tabla: 'piso', moneda, dias: P.dias, precio: price, vol: rnd(vol * 100, 1), niveles, anteriores,
      modelo: { grid: P.grid, z: P.z, zc: P.zc || null, zona: P.zona || null, own: P.own, vol: { ...P.vol, [moneda]: rnd(vol, 6) }, anteriores: todas, bajistas } };
  }
  /** Medidor de XRP o SOL (como termometro_alt de termometro.py): su barato o caro y el ciclo de BTC. */
  function termometroAlt(moneda, velasD, price, T, nowMs = Date.now()) {
    const A = T && T.alts && T.alts[moneda], md = T && T.medidor;
    if (!A || !md || price <= 0) return null;
    const hoy = Math.floor(nowMs / 86400000), dias = new Map(A.cierres.map(([d, c]) => [d, c]));
    velasD.forEach((b) => dias.set(Math.floor(b[0] / 86400000), b[4]));
    const closes = [...dias.keys()].filter((d) => d < hoy).sort((a, b) => a - b).map((d) => dias.get(d));
    const comps = A.componentes, conWma = comps.includes('wma200');
    if (closes.length < (conWma ? 1400 : 365)) return null;
    let s = 0; if (conWma) for (const x of closes.slice(-1400)) s += x;
    const wma = conWma ? s / 1400 : null;
    const ath = Math.max(A.ath, Math.max(...closes), price), c365 = closes[closes.length - 365];
    const med = { dd_ath: price / ath - 1, ret365: Math.log(price / c365) };
    if (wma) med.wma200 = Math.log(price / wma);
    const p = {}; comps.forEach((k) => { p[k] = percentil(med[k], A.q[k]); });
    const temp = comps.reduce((a, k) => a + p[k], 0) / comps.length;
    const y = new Date(nowMs).getUTCFullYear(), av = (Math.floor((nowMs - Date.UTC(y, 0, 1)) / 86400000)) / 366;
    const ph = (((y - 2) % 4) + 4) % 4, x = [+(ph === 1), +(ph === 2), +(ph === 3), (ph === 0) * av, (ph === 3) * av];
    let lg = md.intercepto; md.pesos.forEach((w, i) => { lg += w * x[i]; });
    const prob = 1 / (1 + Math.exp(-lg));
    const S = md.peso_valuacion * (1 - temp / 100) + (1 - md.peso_valuacion) * prob;
    const zm = A.zonas.find((q) => q.desde <= S && S < q.hasta), z = T.zonas.find((q) => temp < q.hasta || q.hasta >= 100);
    return { tabla: 'termometro', moneda, medidor: rnd(Math.min(100, Math.max(0, (1 - S) * 100)), 1), medidor_zona: zm.nombre,
      m_sube_180: zm.sube_180, m_mediana_180: zm.mediana_180, m_sube_365: zm.sube_365, m_mediana_365: zm.mediana_365, m_epis: zm.episodios_365 ?? null, avance: Math.round(av * 100),
      funding7: null, funding_ajuste: 0, p_ciclo: Math.round(prob * 100), m_zonas: A.zonas.map((q) => [q.nombre, q.sube_365, q.mediana_365]),
      temp: rnd(temp, 1), zona: z.nombre, año: y, fase: fase(y), fng: null, regla: null, reglas: {}, años: [], ciclos: [],
      p_wma200: wma ? rnd(p.wma200, 1) : null, p_dd_ath: rnd(p.dd_ath, 1), p_ret365: rnd(p.ret365, 1), wma200: wma ? rnd(wma, 4) : null,
      sobre_wma: wma ? rnd((price / wma - 1) * 100, 1) : null, caida_ath: rnd(med.dd_ath * 100, 1), ath: rnd(ath, 4), ret_anual: rnd((price / c365 - 1) * 100, 1) };
  }
  /** MVRV y Puell de hoy (como onchain_hoy de termometro.py), con lo ultimo de CoinMetrics. {} si no hay datos. */
  function onchainHoy(T, price, nowMs = Date.now()) {
    const o = T.onchain;
    if (!o || price <= 0) return {};
    const hoy = Math.floor(nowMs / 86400000), rp = o.rp + o.rp_pend * Math.max(0, Math.min(45, hoy - o.dia)), iss = o.btc_dia * price;
    const out = { mvrv: price / rp, puell: iss / ((o.iss_suma364 + iss) / 365), precio_realizado: rp };
    if (o.mvrv_desvio) {   // bandas de desvio extremo del MVRV (termometro.py: MVRV_BANDAS, con lo medido)
      out.mvrv_z = (price / rp - o.mvrv_media) / o.mvrv_desvio;
      out.bandas = MVRV_BANDAS.map(([k]) => [k, rnd(rp * (o.mvrv_media + k * o.mvrv_desvio), 1)]);
    }
    return out;
  }
  /** Estado general del ciclo de BTC (como estado_ciclo de termometro.py y estadoHoy de la pagina): Z = zonas de compra - zonas de
   *  venta de las 19 de onchain.zonas, con el precio de ahora. piso_x, techo, piso, rally o neutral; null sin zonas. */
  function estadoCiclo(zonas, price, nowMs, mvrv = null, r90 = null) {
    const hoy = Math.floor(nowMs / 86400000), vals = {};
    let nc = 0, nv = 0;
    (zonas || []).forEach((e) => {
      if (!e.id || e.id === 'fng') return;
      const v = e.k ? price * e.k : e.valor !== undefined && e.valor !== null ? e.valor
        : e.a !== undefined && e.a !== null ? Math.log10(price) - (e.a + e.b * Math.log10(hoy - e.gen))
          : e.ath !== undefined && e.ath !== null ? (price >= e.ath ? 0 : hoy - e.ath_dia) : null;
      if (v === null || !isFinite(v)) return;
      vals[e.id] = v;
      const c = e.compra, ve = e.venta;
      if (c !== null && c !== undefined && (e.compra_dir === '>=' ? v >= c : v <= c)) nc++;
      else if (ve !== null && ve !== undefined && (e.venta_dir === '<=' ? v <= ve : v >= ve)) nv++;
    });
    if (!Object.keys(vals).length) return null;
    const z = nc - nv, cvdd = vals.cvdd, sth = vals.sth, mayer = vals.mayer;
    const id = z >= 6 || (cvdd !== undefined && cvdd <= 1.2) || (mvrv !== null && mvrv <= 1) ? 'piso_x' : z <= -3 ? 'techo' : z >= 2 ? 'piso'
      : (sth === undefined || sth > 1) && mayer !== undefined && mayer > 1 && r90 !== null && r90 > 0.1 ? 'rally' : 'neutral';
    return { id, z, nc, nv };
  }
  const ESTADO_NOMBRE = { piso_x: 'piso extremo', piso: 'cerca de un piso', techo: 'posible techo', rally: 'rally alcista', neutral: 'zona neutral' };
  const MVRV_BANDAS = [[-1.0, 'compra fuerte'], [-0.5, 'compra'], [0.0, 'media'], [1.5, 'cara'], [2.0, 'venta'], [2.5, 'venta extrema']];
  const mvrvBanda = (z) => (z <= -1 ? 'compra fuerte' : z <= -0.5 ? 'compra' : z >= 2.5 ? 'venta extrema' : z >= 2 ? 'venta' : z >= 1.5 ? 'cara' : 'normal');
  function ajusteFunding(md, f7) {   // +1 funding de 7 dias negativo (miedo), -1 si es 0,03% o mas (euforia), 0 si no
    const fu = md && md.funding;
    if (!fu || f7 === null || f7 === undefined || Number.isNaN(f7)) return 0;
    return f7 < fu.bajo ? 1 : f7 >= fu.alto ? -1 : 0;
  }
  function termometro(closesD, price, T, fng = null, nowMs = Date.now(), f7 = null) {
    if (closesD.length < 1400 || price <= 0) return null;
    let s = 0; for (const x of closesD.slice(-1400)) s += x;
    const wma = s / 1400, ath = Math.max(T.ath, Math.max(...closesD), price), c365 = closesD[closesD.length - 365];
    const med = { wma200: Math.log(price / wma), dd_ath: price / ath - 1, ret365: Math.log(price / c365) };
    const oc = onchainHoy(T, price, nowMs);
    ['mvrv', 'puell'].forEach((k) => { if (oc[k] !== undefined) med[k] = Math.log(oc[k]); });
    const p = {}; T.componentes.forEach((k) => { if (med[k] !== undefined) p[k] = percentil(med[k], T.q[k]); });
    const pk = Object.keys(p), temp = pk.reduce((a, k) => a + p[k], 0) / pk.length;
    const z = T.zonas.find((x) => temp < x.hasta || x.hasta >= 100);
    const y = new Date(nowMs).getUTCFullYear(), fs = fase(y);
    let regla = null;
    if (fng !== null && fng !== undefined) {
      regla = fng < 25 && fs === 'bajista' ? 'miedo_bajista' : fng > 75 && fs === 'alcista 3' ? 'codicia_alcista3'
        : fng > 75 && (fs === 'alcista 1' || fs === 'alcista 2') ? 'codicia_alcista12' : null;
    }
    const est = estadoCiclo((T.onchain || {}).zonas, price, nowMs, oc.mvrv === undefined ? null : oc.mvrv, closesD.length > 90 ? price / closesD[closesD.length - 91] - 1 : null);
    const cic = T.ciclo || {};
    const d0 = new Date(nowMs), av = (Math.floor((d0 - Date.UTC(y, 0, 1)) / 86400000)) / 366, md = T.medidor;
    let posM = null, zm = null, prob = null;
    const adj = ajusteFunding(md, f7);
    if (md) {
      const ph = (((y - 2) % 4) + 4) % 4, x = [+(ph === 1), +(ph === 2), +(ph === 3), (ph === 0) * av, (ph === 3) * av];
      let lg = md.intercepto; md.pesos.forEach((w, i) => { lg += w * x[i]; });
      prob = 1 / (1 + Math.exp(-lg));
      const S = md.peso_valuacion * (1 - temp / 100) + (1 - md.peso_valuacion) * prob + ((md.funding && md.funding.peso) || 0) * adj;
      zm = md.zonas.find((q) => q.desde <= S && S < q.hasta);
      posM = Math.min(100, Math.max(0, (1 - S) * 100));
    }
    return { tabla: 'termometro', medidor: posM === null ? null : rnd(posM, 1), medidor_zona: zm ? zm.nombre : null,
      m_sube_180: zm ? zm.sube_180 : null, m_mediana_180: zm ? zm.mediana_180 : null, m_sube_365: zm ? zm.sube_365 : null, m_mediana_365: zm ? zm.mediana_365 : null, m_epis: zm ? (zm.episodios_365 ?? null) : null,
      avance: Math.round(av * 100), funding7: f7 === null || f7 === undefined ? null : rnd(f7 * 100, 4), funding_ajuste: adj, p_ciclo: prob === null ? null : Math.round(prob * 100), m_zonas: md ? md.zonas.map((q) => [q.nombre, q.sube_365, q.mediana_365]) : [],
      temp: rnd(temp, 1), zona: z.nombre, año: y, fase: fs, fng: fng === undefined ? null : fng, regla,
      reglas: cic.reglas || {}, años: cic.años || [], ciclos: cic.ciclos || [], p_wma200: rnd(p.wma200, 1), p_dd_ath: rnd(p.dd_ath, 1), p_ret365: rnd(p.ret365, 1),
      p_mvrv: p.mvrv === undefined ? null : rnd(p.mvrv, 1), p_puell: p.puell === undefined ? null : rnd(p.puell, 1),
      mvrv: oc.mvrv === undefined ? null : rnd(oc.mvrv, 3), puell: oc.puell === undefined ? null : rnd(oc.puell, 3),
      precio_realizado: oc.precio_realizado === undefined ? null : rnd(oc.precio_realizado, 1),
      mvrv_z: oc.mvrv_z === undefined ? null : rnd(oc.mvrv_z, 2), mvrv_banda: oc.mvrv_z === undefined ? null : mvrvBanda(oc.mvrv_z),
      mvrv_bandas: oc.bandas || [],
      estado_id: est ? est.id : null, estado_z: est ? est.z : null, estado_nc: est ? est.nc : null, estado_nv: est ? est.nv : null,
      wma200: rnd(wma, 1), sobre_wma: rnd((price / wma - 1) * 100, 1), caida_ath: rnd(med.dd_ath * 100, 1), ath: rnd(ath, 1),
      ret_anual: rnd((price / c365 - 1) * 100, 1), sube_180: z.sube_180, mediana_180: z.mediana_180, sube_365: z.sube_365, mediana_365: z.mediana_365,
      zonas: T.zonas.map((x) => [x.desde, x.hasta, x.nombre, x.sube_365, x.mediana_365]) };
  }
  function movimiento(c5, price, moneda = 'BTC') {
    if (c5.length < 300) return null;
    const af = 2 / 21, as = 2 / 201;
    let ef = null, es = null;
    const serie = [];
    for (const b of c5) {
      const r = (b[2] - b[3]) / b[4], v = r * r;
      ef = ef === null ? v : ef + af * (v - ef);
      es = es === null ? v : es + as * (v - es);
      serie.push(es > 0 ? Math.sqrt(ef / es) : 1);
    }
    const vol = serie[serie.length - 1], rangos = [];
    for (let j = c5.length - 13; j >= 0 && rangos.length < 720; j -= 12) {
      let hi = -Infinity, lo = Infinity;
      for (let k = j + 1; k < j + 13; k++) { hi = Math.max(hi, c5[k][2]); lo = Math.min(lo, c5[k][3]); }
      rangos.push((hi - lo) / c5[j][4]);
    }
    rangos.sort((a, b) => a - b);
    const normal = rangos[Math.floor(rangos.length / 2)], k = MOV_CORTES.filter((x) => vol >= x).length, t = MOV_TABLA[moneda];
    if (!t) return null;     // MSTR: pocas semanas de historia, sin tabla medida (no se inventa)
    const nivel = vol < 0.8 ? 'Calma' : vol < 1.3 ? 'Normal' : vol < 1.8 ? 'Agitado' : 'Se despertó';
    return { tabla: 'movimiento', volatilidad: rnd(vol, 2), nivel, prob_fuerte: t.prob[k], prob_normal: t.base, veces: t.veces[k],
      normal_pct: rnd(normal * 100, 2), esperado_pct: rnd(normal * t.veces[k] * 100, 2), normal_usd: rp(normal * price),
      esperado_usd: rp(normal * t.veces[k] * price), despierto: vol > 1.8 && serie[serie.length - 7] <= 1.8 };
  }


  // ---------- analisis central: todo converge en 5 puntos, en cada temporalidad (ver central en analisis_btc.py) ----------
  const CENTRAL_TF = ['5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M'];
  const CENTRAL_PLAZO = { '5m': '5 min', '15m': '15 min', '1h': '1 hora', '4h': '4 horas', '1d': '1 día', '1w': '1 semana', '1M': '1 mes' };
  const CENTRAL_HORAS = { '5m': 1, '15m': 1, '30m': 2, '1h': 2, '4h': 8, '1d': 24, '1w': 72, '1M': 168 };
  const nz = (x) => (x === undefined ? null : x);
  const ok = (x) => x !== null && x !== undefined;
  // Perfil de volumen de las ultimas 48 velas de la temporalidad de cada plazo (POC, VAH y VAL): entran como soporte/resistencia
  // candidatos con el mismo criterio que los demas niveles; NO suman a la direccion (ver analisis_btc.py)
  const PERFIL_NIVELES = [['poc', 'POC del perfil'], ['vah', 'borde del perfil (VAH)'], ['val', 'borde del perfil (VAL)']];
  function perfilPlazo(bars) {
    const pf = Ind.perfilVolumen(bars.slice(-48));
    return pf ? { poc: rp(pf.poc), vah: rp(pf.vah), val: rp(pf.val) } : null;
  }
  const nivelesPerfil = (plazoRow) => { const pf = plazoRow && plazoRow.perfil; return pf ? PERFIL_NIVELES.map(([k, nombre]) => ({ nombre, precio: pf[k] })) : []; };
  const ESTIRADO = ['Indicadores ', 'Precio arriba de la banda', 'Precio debajo de la banda', 'Posible reversión', 'Posible rebote'];

  // Mismo filtro que integrar_contexto. El pronóstico de cierre se conserva para medirlo aparte.
  // Mismo contrato que trayectorias.py. Los dos signos se miden desde el mismo precio.
  const paresRuta = [
    ['5 min','15 min','5m',1,3,5], ['15 min','4 horas','5m',3,48,5],
    ['1 hora','4 horas','5m',12,48,5], ['4 horas','1 día','1h',4,24,60],
    ['1 día','1 semana','4h',6,42,240], ['1 semana','1 mes','1d',7,30,1440]];
  function escenarios(c,a,b,p,q,precio) {
    if ([p,q].some(r => r.contexto_motivo || r.sin_ventaja_vivo || !(r.sube>0 && r.sube<100))
        || c.length<40*b+1 || !(precio>0) || c.some(x => !(x>0))) return null;
    const familias = [[],[],[],[]], cambios = [];
    let x=0, y=0, xy=0, n=0;
    for (let i=c.length-1-b; i>=0 && n<360; i-=b) {
      const u=c[i+a]>c[i]?1:-1, v=c[i+b]>c[i]?1:-1;
      familias[(u<0?2:0)+(v<0?1:0)].push(i);
      x+=u; y+=v; xy+=u*v; n++;
    }
    x/=n; y/=n;
    const den=Math.sqrt(Math.max(0,(1-x*x)*(1-y*y)));
    if (den<.01) return null;
    const rho=(xy/n-x*y)/den, prior=2/Math.PI*Math.asin(Math.sqrt(a/b));
    const pesoPrior=b===48?400:100;
    const corr=(rho*n+pesoPrior*prior)/(n+pesoPrior), s=p.sube/100, t=q.sube/100;
    const uu=Math.min(s,t,Math.max(0,s+t-1,s*t+corr*Math.sqrt(s*(1-s)*t*(1-t))));
    const probs=[uu,s-uu,t-uu,1-s-t+uu], opciones=[[1,1],[1,-1],[-1,1],[-1,-1]];
    const lado = r => r.veredicto==='Sesgo alcista'?1:r.veredicto==='Sesgo bajista'?-1:0;
    const d=lado(p), e=lado(q);
    for (let j=1;j<c.length;j++) cambios.push(Math.abs(Math.log(c[j]/c[j-1])));
    const media=xs=>xs.reduce((s,v)=>s+v,0)/xs.length;
    const escala=Math.sqrt(Math.min(1.6,Math.max(.5,media(cambios.slice(-b))/(media(cambios)||1))));
    const cuantil=(xs,f)=>xs.sort((a,b)=>a-b)[Math.floor(f*(xs.length-1))];
    const orden=[0,1,2,3].sort((i,j)=>Math.round(probs[j]*1e12)-Math.round(probs[i]*1e12));
    const rutas=[];
    for (const k of orden) {
      const [u,v]=opciones[k], idx=familias[k], prob=Math.max(0,probs[k]);
      if (idx.length<10 || prob<=0) continue;
      const nivel=h=>precio+(precio*cuantil(idx.map(i=>c[i+h]/c[i]),.5)-precio)*escala;
      let ventana=null;
      if (u!==v && idx.length>=20) {
        const giros=idx.map(i=>{
          let mejor=1;
          for (let j=2;j<b;j++) if (u*c[i+j]>u*c[i+mejor]) mejor=j;
          return mejor;
        });
        if (b===48) {
          for (const i of familias[3-k]) {
            let mejor=1;
            for (let j=2;j<b;j++) if (-u*c[i+j]>-u*c[i+mejor]) mejor=j;
            giros.push(mejor);
          }
        }
        const paso=Math.max(1,Math.min(a,Math.ceil(b/12)));
        let lo=Math.floor(cuantil(giros,.2)/paso)*paso, hi=Math.min(b,Math.ceil(cuantil(giros,.8)/paso)*paso);
        if (b===48) {
          lo=Math.round(cuantil(giros,.2)/paso)*paso;
          hi=Math.min(b,Math.max(lo+paso,Math.round(cuantil(giros,.8)/paso)*paso));
        }
        if (hi-lo<=.65*b) ventana=[lo,Math.max(lo+1,hi)];
      }
      rutas.push({k,u,v,prob,casos:idx.length,ventana,primero:nivel(a),segundo:nivel(b)});
    }
    const compatibles=orden.filter(k=>(!d||opciones[k][0]===d)&&(!e||opciones[k][1]===e));
    let elegida=compatibles[0];
    if (compatibles.length>1 && probs[elegida]-probs[compatibles[1]]<.005) elegida=null;
    return {rutas,orden,elegida,probs,rho,n,escala,precio,a,b};
  }

  function trayectorias(rows,candles,precio,ahora) {
    const plazos=new Map(rows.filter(r=>r.tabla==='plazo').map(r=>[r.plazo,r])), out=[];
    for (const [inicio,fin,tf,a,b,minutos] of paresRuta) {
      if (!plazos.has(inicio)||!plazos.has(fin)) continue;
      const velas=(candles[tf]||[]).slice(-360*b-1), paso=minutos*60000;
      const edad=velas.length?ahora-velas[velas.length-1][0]-paso:-1;
      if (edad<0 || edad>=paso || velas.some((v,i)=>i>0 && v[0]-velas[i-1][0]!==paso)) continue;
      const r=escenarios(velas.map(v=>v[4]),a,b,plazos.get(inicio),plazos.get(fin),precio);
      if (r?.rutas.length) out.push({tabla:'trayectoria',inicio,fin,minutos,origen:ahora,...r});
    }
    return out;
  }

  function integrarContexto(rows, now) {
    const plazos = new Map(rows.filter(r => r.tabla === 'plazo').map(r => [r.plazo, r]));
    const eventos = rows.filter(r => r.tabla === 'evento' && r.t > now);
    for (const c of rows) {
      if (c.tabla !== 'central' || !plazos.has(c.plazo)) continue;
      const p = plazos.get(c.plazo);
      p.veredicto_modelo ??= p.veredicto;
      const lado = p.veredicto_modelo === 'Sesgo alcista' ? 1 : p.veredicto_modelo === 'Sesgo bajista' ? -1 : 0;
      const reg = c.regimen_actual, contra = reg === (lado > 0 ? 'tendencia bajista' : 'tendencia alcista');
      const volumen = c.volumen_actual >= 2;
      const votos = c.direccion_silenciada ? {} : c.contexto_puntos;
      const oposicion = Object.keys(votos).filter(k => lado * votos[k] <= -0.5);
      const saldo = lado * Object.values(votos).reduce((a,b) => a+b, 0);
      const corto = ['5m','15m','1h','4h'].includes(c.tf);
      const limite = Math.min(p.t_hasta || now, now + 3600000);
      let pausa = '';
      if (lado && p.t_hasta && p.t_hasta <= now) pausa = 'Pronóstico vencido';
      else if (lado && p.control_hora?.alerta) pausa = 'El modelo perdió precisión en este régimen';
      else if (lado && corto && eventos.some(e => e.t <= limite)) pausa = 'Dato macro de alto impacto antes del cierre';
      else if (lado && corto && reg === 'pánico' && volumen) pausa = 'Pánico con volumen al menos doble';
      else if (lado && saldo <= -1 && (oposicion.length >= 2 || (contra && volumen))) {
        pausa = 'En contra: ' + oposicion.join(', ');
        if (contra && volumen) pausa += ' y tendencia con volumen alto';
      }
      p.veredicto = pausa ? 'Casi moneda' : p.veredicto_modelo;
      p.contexto_motivo = pausa;
      c.direccion_final = pausa || !lado ? 'neutral' : lado > 0 ? 'sube' : 'baja';
    }
  }

  function central(rows, price, candles, now, moneda = 'BTC') {
    const pick = (t) => rows.filter((r) => r.tabla === t);
    const mv = pick('movimiento')[0] || null, hs = pick('horas')[0] || null, tm = pick('termometro')[0] || null;
    const liq = pick('liquidacion'), libros = pick('libro'), niveles = pick('nivel');
    const fu = pick('contexto').find((c) => c.clave === 'funding') || null;
    const iv = pick('contexto').find((c) => c.clave === 'opciones_iv') || null;
    const eventos = pick('evento').filter((r) => r.t && r.t > now).map((r) => r.t).sort((a, b) => a - b);
    // decision de tasa de la Fed (medir_fed.py): la hora del anuncio se movio ~3,2 veces lo normal; la direccion, ~50/50
    const fed = pick('evento').filter((r) => r.t && r.t > now && ['interest rate decision', 'fomc decision', 'interest rate fomc'].some((k) => (r.original || '').toLowerCase().includes(k))).map((r) => r.t).sort((a, b) => a - b);
    const ft = pick('contexto').find((c) => c.clave === 'fed_tasas') || null;
    const fl = pick('flujo')[0] || null;
    const barridas = pick('ict').filter((x) => x.tf === '1h' && x.tipo === 'barrida' && x.t);
    const out = [];
    for (const tf of CENTRAL_TF) {
      const marco = pick('marco').find((m) => m.tf === tf);
      if (!marco) continue;
      const nombrePlazo = CENTRAL_PLAZO[tf];
      const p = nombrePlazo ? pick('plazo').find((r) => r.plazo === nombrePlazo) || null : null;
      const ind = {};
      rows.forEach((r) => { if (r.tabla === 'indicador' && r.tf === tf) ind[r.indicador] = r; });
      const F = [], cf = (punto, lado, peso, texto) => F.push([punto, lado, peso, texto]);
      const corto = tf === '5m' || tf === '15m' || tf === '30m' || tf === '1h';
      // ----- fuerza -----
      let prob = null, base = null;
      if (mv) {
        if (tf === '4h' && ok(mv.modelo_4h)) { prob = mv.modelo_4h; base = mv.modelo_base_4h; }
        else if (corto && ok(mv.modelo_1h)) { prob = mv.modelo_1h; base = mv.modelo_base_1h; }
        else if (corto) { prob = mv.prob_fuerte; base = mv.prob_normal; }
      }
      if (ok(prob) && base) {
        const R0 = roundEven(prob), B0 = roundEven(base);
        if (prob >= 40) cf('fuerza', 1, 3, `Modelo de movimiento fuerte: ${R0}% (lo normal ${B0}%)`);
        else if (prob >= 25) cf('fuerza', 1, 2, `Modelo de movimiento fuerte: ${R0}% (lo normal ${B0}%)`);
        else if (prob >= 1.5 * base) cf('fuerza', 1, 1, `Modelo de movimiento fuerte: ${R0}%, más que lo normal (${B0}%)`);
        else if (prob <= 0.6 * base) cf('fuerza', -1, 1, `Modelo de movimiento fuerte: ${R0}%, menos que lo normal (${B0}%)`);
      }
      if (mv && corto) {
        if (mv.despierto) cf('fuerza', 1, 2, 'El mercado se despertó: la volatilidad corta pasó 1,8 veces la habitual');
        else if (mv.volatilidad >= 1.3) cf('fuerza', 1, 1, `Mercado agitado: volatilidad ${ar(mv.volatilidad, 1)}× la habitual`);
        else if (mv.volatilidad < 0.8) cf('fuerza', -1, 1, `Mercado en calma: volatilidad ${ar(mv.volatilidad, 1)}× la habitual`);
      }
      const comp = candles[tf] ? compresion(candles[tf]) : null;
      if (comp && comp.comprimida) cf('fuerza', 1, 1, `Bollinger comprimidas (entre el ${roundEven(Math.max(1, comp.percentil))}% más angosto de sus últimas 720 velas): suele venir una expansión`);
      // volatilidad implicita (solo BTC). Medido (medir_dvol.py): DVOL en su 20% mas alto de 30 dias -> 4 h siguientes fuertes 18-26% (normal 12-13%)
      if (iv && ok(iv.dvol_pct) && ['15m', '30m', '1h', '4h', '1d'].includes(tf)) {
        if (iv.dvol_pct >= 80) cf('fuerza', 1, 1, `Las opciones esperan movimiento: volatilidad implícita más alta que el ${roundEven(iv.dvol_pct)}% de 30 días`);
        else if (iv.dvol_pct <= 20) cf('fuerza', -1, 1, `Las opciones esperan calma: volatilidad implícita en el ${roundEven(iv.dvol_pct)}% más bajo de 30 días`);
      }
      const vr = ind['Volumen relativo'];
      if (vr && ok(vr.valor) && vr.valor >= 2) cf('fuerza', 1, 1, `Volumen ${ar(vr.valor, 1)} veces el promedio`);
      const adx = ind['ADX 14'];
      if (adx && ok(adx.valor) && adx.valor >= 25) cf('fuerza', 1, 0.5, `ADX ${roundEven(adx.valor)}: tendencia con fuerza`);
      if (hs && corto) {
        if (hs.ahora_f >= 1.25) cf('fuerza', 1, 1, `Hora de mucho movimiento (×${ar(hs.ahora_f, 2)} de una hora típica)`);
        else if (hs.ahora_f <= 0.7) cf('fuerza', -1, 1, `Hora tranquila (×${ar(hs.ahora_f, 2)} de una hora típica)`);
      }
      const ventana = CENTRAL_HORAS[tf] * 3600000, prox = eventos.filter((t) => t - now <= ventana);
      const proxFed = fed.filter((t) => t - now <= ventana), cortoEv = tf !== '1d' && tf !== '1w' && tf !== '1M';
      if (proxFed.length && cortoEv) cf('fuerza', 1, 3, `Decisión de la Fed dentro de ${Math.max(1, roundEven((proxFed[0] - now) / 60000))} min: esa hora se mueve ~3 veces lo normal (medido)`);
      else if (prox.length && cortoEv) cf('fuerza', 1, 2, `Dato fuerte de EE.UU. dentro de ${Math.max(1, roundEven((prox[0] - now) / 60000))} min`);
      if (corto && liq.some((x) => Math.abs(x.precio / price - 1) <= 0.01 && x.longs + x.shorts >= 5)) cf('fuerza', 1, 1, 'Liquidaciones acumuladas a menos de 1%: si llega, el movimiento se puede acelerar');
      // ----- direccion -----
      if (p) {
        const tit = rows.find((e) => e.tabla === 'explicacion' && e.plazo === nombrePlazo && e.tipo === 'titular');
        const sesgo = tit ? tit.sesgo : 'neutral';
        if (sesgo !== 'neutral') {
          const pu = nz(p.primero_arriba);
          const txt = `Casos parecidos y aprendizaje: ${sesgo === 'alcista' ? 'sube' : 'baja'}` + (pu !== null ? ` (${roundEven(sesgo === 'alcista' ? pu : 100 - pu)}% toca primero ese lado)` : '');
          if ((p.sin_ventaja_toque ?? p.sin_ventaja) || (p.factor_primero ?? p.factor) === 0) {
            // sin ventaja medida no es una prediccion (explain() lo dice): no suma, pero se registra con su peso de siempre
            cf('direccion', sesgo === 'alcista' ? 1 : -1, 0, txt + ' · sin ventaja medida: no suma');
            F[F.length - 1].push(1);
          } else cf('direccion', sesgo === 'alcista' ? 1 : -1, 3, txt);
        }
        rows.forEach((e) => {
          if (e.tabla === 'explicacion' && e.plazo === nombrePlazo && e.tipo === 'senal' && (e.sesgo === 'alcista' || e.sesgo === 'bajista')
            && !e.texto.startsWith('Indicadores de') && !e.texto.startsWith('Casos parecidos') && !e.texto.startsWith('Modelo estadístico')) cf('direccion', e.sesgo === 'alcista' ? 1 : -1, 1, e.texto);
        });
      }   // sin plazo propio (30 min): figuras y divergencias no anticipan (medir_estructura.py), no suman
      if (p && nombrePlazo === '1 hora' && (p.coinciden === 'alcista' || p.coinciden === 'bajista'))     // medido: 54,0% contra 51,5%
        cf('direccion', p.coinciden === 'alcista' ? 1 : -1, 1, '15 min, 1 hora y 4 horas apuntan para el mismo lado (medido)');
      const derivados = F.filter(f => f[0] === 'direccion' && CTX_MEDIDO.some(k => f[3].startsWith(SHORT_CTX[k]+':')));
      const iFlujo = F.length;
      // flujo de compras y barridas de liquidez (medir_flujo.py; como en Python: solo lo que gano en los dos tramos)
      if (fl && (tf === '1h' || tf === '4h')) {
        if (tf === '1h' && fl.cvd_div === 'bajista') cf('direccion', -1, 1, 'Divergencia de CVD: el precio hizo máximo de 24 h pero las compras agresivas no acompañan (medido)');
        if (tf === '4h' && fl.cvd_div === 'alcista') cf('direccion', 1, 1, 'Divergencia de CVD: el precio hizo mínimo de 24 h pero las ventas agresivas se agotan (medido)');
        if (tf === '4h' && fl.absorcion === 'alcista') cf('direccion', 1, 1, `En spot se compra mientras el precio cae (${arp(fl.cambio_24h)} en 24 h): absorción (medido)`);
        if (tf === '4h' && fl.absorcion === 'bajista') cf('direccion', -1, 1, `En spot se vende mientras el precio sube (${arp(fl.cambio_24h)} en 24 h) (medido)`);
      }
      const iBarrida = F.length;
      if (tf === '1h' || tf === '4h') {
        const bar = barridas.find((x) => now - (x.t + 3600000) >= 0 && now - (x.t + 3600000) < 3600000);
        if (bar) {
          const al = bar.sesgo === 'alcista';
          cf('direccion', al ? 1 : -1, 1, `Barrida de liquidez en 1 h: la mecha pasó el ${al ? 'mínimo' : 'máximo'} de 20 velas (${ap(bar.bajo)}) y cerró adentro `
            + '(medido)');
        }
      }
      const iFed = F.length;
      // tasas de la Fed (medir_fed_plazos.py): desde 2022 el cambio esperado va al reves de lo que hizo BTC los 3 dias antes de la
      // decision; solo 1 dia y 1 semana, si la ventana del plazo toca esos 3 dias (igual que en Python)
      if (ft && (tf === '1d' || tf === '1w') && ok(ft.effr) && ok(ft.esperada) && ft.fecha) {
        let tDec = fed.find((t) => new Date(t).toISOString().slice(0, 10) === ft.fecha);
        if (tDec === undefined) tDec = Date.parse(ft.fecha + 'T00:00:00Z') + 19 * 3600000;
        const cambioPb = (ft.esperada - ft.effr) * 100, absPb = Math.abs(cambioPb);
        const pesoF = absPb >= 15 ? 1 : absPb >= 7.5 ? 0.5 : 0;
        if (pesoF && now < tDec && now + ventana > tDec - 72 * 3600000) {
          const eti = (pb) => (pb === 0 ? 'mantener' : `${pb > 0 ? 'suba' : 'baja'} ${(Math.abs(pb) / 100).toFixed(2).replace('.', ',')}`);
          const pc = (x) => Math.floor(x * 100 + 0.5);
          const pr = ft.prob || [], [, mF, dF] = ft.fecha.split('-'), dmF = `${+dF}/${+mF}`, sube = cambioPb > 0;
          let txt;
          if (pesoF === 0.5 && pr.length > 1) {
            txt = `Fed el ${dmF}: mercado dividido (${pc(pr[0][1])}% ${eti(pr[0][0])} / ${pc(pr[1][1])}% ${eti(pr[1][0])}): se inclina a `
              + (sube ? 'suba: desde 2022, los días antes BTC suele bajar' : 'baja: desde 2022, los días antes BTC suele subir') + ' (medido, peso chico)';
          } else {
            const e = pr.find((x) => (x[0] > 0) === sube && x[0] !== 0) || pr[0] || null;
            txt = `Fed el ${dmF}: el mercado espera ${e ? eti(e[0]) : (sube ? 'suba' : 'baja')}` + (e ? ` (${pc(e[1])}%)` : '')
              + (sube ? '. Desde 2022, los 3 días antes de una suba esperada BTC bajó ~2,7% en promedio (medido)'
                : '. Desde 2022, los 3 días antes de una baja esperada BTC subió ~3% (medido)');
          }
          cf('direccion', sube ? -1 : 1, pesoF, txt);
        }
      }
      const iFin = F.length;
      // medido (medir_direccion.py): a 1 y 4 h los indicadores de tendencia aciertan menos que una moneda (46-48%): en 4 h o
      // menos cuentan al reves (peso 1, solo el resumen); en diario o mas no cuentan (medir_largos.py: ~50%)
      const r_ = marco.rating, largoTf = tf === '1d' || tf === '1w' || tf === '1M';
      if (ok(r_) && Math.abs(r_) > 0.1) {
        // diario o mas: medido ~50% a 1, 7 y 30 dias (medir_largos.py): ni el resumen ni cada indicador cuentan
        if (!largoTf) cf('direccion', r_ > 0 ? -1 : 1, 1, `Indicadores ${marco.rating_txt.toLowerCase()}: ${r_ > 0 ? 'suele corregir, cuenta para la baja' : 'suele rebotar, cuenta para la suba'} (medido)`);
      }
      // Elliott ya no suma a la direccion (medir_estructura.py: en 1 h acierta 46-49%, al reves; en 4 h y diario ~50%)
      const bb = ind['Bandas de Bollinger %B'];
      if (bb && ok(bb.valor) && (bb.valor >= 100 || bb.valor <= 0) && !largoTf) cf('direccion', bb.valor >= 100 ? -1 : 1, 1,   // medido: vuelve adentro 56-59% (en el diario no)
        `Precio ${bb.valor >= 100 ? 'arriba de la banda superior' : 'debajo de la banda inferior'} de Bollinger: suele volver adentro`);
      let arriba = 0, abajo = 0;
      liq.forEach((x) => { if (x.precio / price - 1 > 0 && x.precio / price - 1 <= 0.03) arriba += x.shorts; if (1 - x.precio / price > 0 && 1 - x.precio / price <= 0.03) abajo += x.longs; });
      const iLiq = F.length;
      if (arriba + abajo >= 10) {
        // medido (medir_nuevo.py): no es un iman; el precio suele ir para el otro lado (52-53%), de 1 hora a 1 dia
        if (['1h', '4h', '1d'].includes(tf)) {
          if (arriba >= 1.5 * abajo) cf('direccion', -1, 1, `Más liquidaciones arriba (${ar(arriba, 0)} M de shorts) que abajo (${ar(abajo, 0)} M): medido, el precio suele ir para el otro lado`);
          else if (abajo >= 1.5 * arriba) cf('direccion', 1, 1, `Más liquidaciones abajo (${ar(abajo, 0)} M de longs) que arriba (${ar(arriba, 0)} M): medido, el precio suele ir para el otro lado`);
        }
      }
      const iCiclo = F.length;
      // los libros y el funding no ganaron en las mediciones: ya no suman a la direccion (igual que en Python)
      // el ciclo no suma a la direccion a 1 y 7 dias; para el MES si (1 punto): a 30 dias fue para el lado de la zona en
      // los tres tramos desde 2015 y en las dos zonas (juntos z +2,6). Igual que en Python
      // UN solo factor de ciclo por plazo, con el peso que gano (medir_peso_ciclo.py): 1 dia 0; 1 semana 0,5 (debil) cerca de un piso; 1 mes +-1
      // junto con la zona del termometro (sin contar dos veces; si discrepan, manda el termometro). Igual que en Python
      const est = tm ? tm.estado_id : null;
      if (tm && tf === '1w' && (est === 'piso' || est === 'piso_x')) cf('direccion', 1, 0.5, `Estado del ciclo: ${ESTADO_NOMBRE[est]} (débil a 1 semana: subió ${est === 'piso_x' ? '55–57%' : '57–61%'} contra 52–56% normal)`);
      if (tm && tf === '1M') {
        const zl = (tm.medidor_zona || '').toLowerCase();
        const lz = zl.includes('compra') ? 1 : zl.includes('venta') || zl.includes('caro') ? -1 : 0;
        const le = est === 'piso' || est === 'piso_x' ? 1 : est === 'techo' ? -1 : 0;
        if (lz && le && lz !== le) cf('direccion', lz, 1, `Ciclo: ${zl} (el estado del ciclo dice ${ESTADO_NOMBRE[est]}, pero pesa más el termómetro)`);
        else if (le) cf('direccion', le, 1, `Estado del ciclo: ${ESTADO_NOMBRE[est]} (a 1 mes ${le > 0 ? 'subió 67–68% contra 55–57% normal' : 'subió solo 42–50% contra 55–57% normal'})` + (lz ? ` · termómetro: ${zl}` : ''));
        else if (lz) cf('direccion', lz, 1, `Ciclo: ${zl}`);
      }
      // lo medido en vivo (medir_central.py): las señales que fallan en vivo pesan menos o nada (solo BTC). El peso de siempre queda de 5.º
      // elemento (historial.anotar_central lo registra igual). Orden: primero se apagan las de m == 0 (no dividen el peso del grupo "precio
      // estirado"), despues estirado y al final se escalan las de 0 < m < 1 sobre el peso ya resuelto. Igual que en Python
      const parciales = [];
      if (nombrePlazo && moneda === 'BTC') {
        const pesos = pesosActuales();
        F.forEach((f) => {
          if (f[0] !== 'direccion' || f.length > 4) return;          // (los casos parecidos sin ventaja ya salen en 0)
          const m = pesos[`${nombrePlazo}|${claveSenal(f[3])}`];
          if (m === undefined || m >= 1) return;
          if (m === 0) { f.push(f[2]); f[2] = 0; f[3] += ' · en vivo no está acertando: no suma'; }
          else parciales.push([f, m]);
        });
      }
      // precio estirado (indicadores al reves, fuera de Bollinger, RSI extremo): dicen lo mismo, cuentan juntas (_estirado en Python); las apagadas no cuentan
      if (!(tf === '1d' || tf === '1w' || tf === '1M')) {
        [1, -1].forEach((ld) => {
          const g = F.filter((f) => f[0] === 'direccion' && f[1] === ld && f[2] > 0 && ESTIRADO.some((x) => f[3].startsWith(x)) && (f[3].includes('suele ') || !f[3].startsWith('Indicadores ')));
          if (g.length >= 2) g.forEach((f) => { f[2] = 0.5; f[3] += ' · mismo motivo (precio estirado): cuentan juntas'; });
        });
      }
      parciales.forEach(([f, m]) => { f.push(f[2]); f[2] = rnd(f[2] * m, 2); f[3] += ` · en vivo pesa ${roundEven(m * 100)}%`; });
      // ----- totales -----
      let fz = 0, dr = 0, aFavor = 0, enContra = 0;
      F.forEach((f) => { if (f[0] === 'fuerza') fz += f[1] * f[2]; else { dr += f[1] * f[2]; if (f[1] > 0) aFavor += f[2]; else enContra += f[2]; } });
      const fuerza = fz >= 4 ? 'alta' : fz >= 2 ? 'media' : 'baja';
      const ladoCrudo = dr >= 2.5 ? 'sube' : dr <= -2.5 ? 'baja' : 'neutral';
      // el plazo entero no le gano a lo normal en vivo (retorno neto <= 0 con casos de sobra): no se marca direccion; la cruda se
      // registra igual. Igual que en Python
      const sinVen = nombrePlazo && moneda === 'BTC' ? plazosActuales()[nombrePlazo] : undefined;
      const lado = ladoCrudo !== 'neutral' && sinVen ? 'neutral' : ladoCrudo;
      // ----- alcance y niveles -----
      // soporte y resistencia de cada temporalidad: los mas cercanos a media vela tipica (ATR) o mas; si no hay, el mas
      // lejano que haya (como central() de Python)
      const lejos = 0.5 * (marco.atr_pct || 0) / 100 * price;
      let sop = null, res = null, sop0 = null, res0 = null;
      niveles.concat(nivelesPerfil(p)).forEach((n) => {          // ademas, el perfil de volumen de este plazo
        if (n.precio < price && (sop0 === null || n.precio < sop0)) sop0 = n.precio;      // si no hay tan lejos: el mas lejano
        if (n.precio > price && (res0 === null || n.precio > res0)) res0 = n.precio;
        if (n.precio < price && n.precio <= price - lejos && (sop === null || n.precio > sop)) sop = n.precio;
        if (n.precio > price && n.precio >= price + lejos && (res === null || n.precio < res)) res = n.precio;
      });
      if (sop === null) sop = sop0;
      if (res === null) res = res0;
      const inv = p ? rows.find((e) => e.tabla === 'explicacion' && e.plazo === nombrePlazo && e.tipo === 'invalida') : null;
      // ----- riesgo -----
      const R = [], rsi = ind['RSI 14'];
      if (eventos.length && eventos[0] - now <= 24 * 3600000) {
        const m = Math.max(1, roundEven((eventos[0] - now) / 60000));
        const cuando = m < 60 ? `${m} min` : (m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`);
        R.push(`Dato fuerte de EE.UU. en ${cuando}: el precio se mueve más`);
      }
      if (fuerza === 'alta') R.push('Se viene movimiento fuerte: revisá stops y tamaño');
      if ((lado === 'sube' && enContra >= 0.6 * aFavor) || (lado === 'baja' && aFavor >= 0.6 * enContra)) R.push('Hay señales en contra casi tan fuertes: dirección poco firme');
      // el titular sale de los puntos; si la probabilidad del mismo plazo (la que muestra la pagina) dice lo contrario, avisarlo
      if (p && ok(p.sube) && ok(p.base) && ((lado === 'sube' && p.sube < p.base) || (lado === 'baja' && p.sube > p.base))) R.push(`${p.fuente_sube === 'modelo' ? 'El modelo estadístico dice' : 'Los casos parecidos dicen'} lo contrario: cierra arriba ${ar(p.sube, 0)}% (normal ${ar(p.base, 0)}%)`);
      if (ladoCrudo !== lado) R.push(`En vivo, los puntos a ${nombrePlazo} no tuvieron ventaja (${ar(sinVen.acierto, 1)}% en ${ar(sinVen.n_ef, 0)} casos, ${ar(sinVen.retorno_neto_pb, 1)} pb netos): no marcan dirección`);
      const grupos = { derivados, flujo: F.slice(iFlujo,iBarrida), liquidez: F.slice(iBarrida,iFed).concat(F.slice(iLiq,iCiclo)),
        Fed: F.slice(iFed,iFin), ciclo: F.slice(iCiclo) };
      const puntos = {};
      for (const [k,fs] of Object.entries(grupos)) if (fs.length)
        puntos[k] = Math.max(-1, Math.min(1, fs.reduce((s,f) => s+f[1]*f[2],0)));
      out.push({ tabla: 'central', contexto_puntos: puntos, regimen_actual: marco.regimen ?? null, volumen_actual: vr?.valor ?? null, tf, plazo: p ? nombrePlazo : null, fuerza, fuerza_puntos: fz, prob_fuerte: nz(prob), prob_normal: nz(base),
        direccion: lado, direccion_cruda: ladoCrudo, direccion_silenciada: ladoCrudo !== lado, direccion_puntos: dr, a_favor: aFavor, en_contra: enContra, primero_arriba: p ? nz(p.primero_arriba) : null,
        rango_min: p ? p.min : null, rango_max: p ? p.max : null, hasta: p ? p.hora : null, obj_arriba: p ? p.obj_arriba : null, obj_abajo: p ? p.obj_abajo : null,
        toca_arriba: p ? nz(p.toca_arriba) : null, toca_abajo: p ? nz(p.toca_abajo) : null, esperado_usd: mv && corto ? mv.esperado_usd : null,
        elliott_objetivo: nz(marco.elliott_objetivo), soporte: sop, resistencia: res, invalida: inv ? inv.texto : null, riesgo: R, factores: F });
    }
    return out;
  }
  // ---------- cuando se mueve: horas de la semana (como perfil_horas de analisis_btc.py) ----------
  // Medido con BTC (medir_fuerza.py): la forma se mantiene (2021-24 contra 2025-26: correlacion 0,93); las 20 franjas mas
  // movidas segun 2021-24 se movieron 1,5 veces lo de una hora tipica en 2025-26 (las 20 menos: 0,48).
  const HORAS_N = 24 * 365, HORAS_MIN = 24 * 7 * 8;
  const mediana = (xs) => { const s = xs.slice().sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  function perfilHoras(c1h) {
    if (!c1h || c1h.length < HORAS_MIN) return null;
    const bars = c1h.slice(-HORAS_N), H_ = 3600000, S_ = 7 * 86400000, suma = new Map(), cuenta = new Map();
    for (const b of bars) { const w = Math.floor(b[0] / S_); suma.set(w, (suma.get(w) || 0) + (b[2] - b[3]) / b[1]); cuenta.set(w, (cuenta.get(w) || 0) + 1); }
    const franjas = Array.from({ length: 168 }, () => []);
    const fr = (t) => (Math.floor(t / H_) % 24) + 24 * ((Math.floor(t / 86400000) + 3) % 7);
    for (const b of bars) {
      const w = Math.floor(b[0] / S_), m = suma.get(w) / cuenta.get(w);
      if (m > 0) franjas[fr(b[0])].push((b[2] - b[3]) / b[1] / m);
    }
    const med = franjas.map((f) => (f.length ? mediana(f) : null)), vals = med.filter((x) => x !== null);
    if (vals.length < 168) return null;
    let s = 0; for (const x of vals) s += x;
    const prom = s / vals.length, t0 = bars[bars.length - 1][0] + H_, prox = [];
    for (let k = 0; k < 24; k++) { const t = t0 + k * H_; prox.push([t, rnd(med[fr(t)] / prom, 2)]); }
    let mx = prox[0], mn = prox[0];
    for (const p of prox) { if (p[1] > mx[1]) mx = p; if (p[1] < mn[1]) mn = p; }
    return { tabla: 'horas', proximas: prox, max_t: mx[0], max_f: mx[1], min_t: mn[0], min_f: mn[1], ahora_f: prox[0][1], corr: 0.93, top_x: 1.5 };
  }

  // ---------- compresion de las Bollinger (velas de 1 hora cerradas; ver compresion en analisis_btc.py) ----------
  // Medido con BTC 2021-2026 (medir_compresion.py): con el ancho entre el 10% mas angosto de 30 dias, el rango de las 24 h
  // siguientes fue en mediana 1,6-1,7 veces el de las 24 h anteriores y mas del doble el 32-43% de las veces (una hora
  // cualquiera: x1,0 y 12-15%). Contra lo habitual de largo plazo, las horas siguientes son MAS tranquilas: el movimiento
  // sale de una base muy chica. No dice para donde. En el modelo de movimiento fuerte no mejoro (ya lo ve por la volatilidad).
  const COMP_N = 720, COMP_CORTE = 10;
  function compresion(c1h) {
    if (!c1h || c1h.length < COMP_N + 20) return null;
    const ancho = [];
    for (let i = c1h.length - COMP_N; i < c1h.length; i++) {
      let s = 0, s2 = 0;
      for (let k = i - 19; k <= i; k++) { s += c1h[k][4]; s2 += c1h[k][4] * c1h[k][4]; }
      const mu = s / 20, sd = Math.sqrt(Math.max(0, s2 / 20 - mu * mu));
      ancho.push(4 * sd / mu);
    }
    const hoy = ancho[ancho.length - 1], pct = (ancho.filter((x) => x < hoy).length / ancho.length) * 100;
    let hi = -Infinity, lo = Infinity;
    for (let k = c1h.length - 24; k < c1h.length; k++) { hi = Math.max(hi, c1h[k][2]); lo = Math.min(lo, c1h[k][3]); }
    return { tabla: 'compresion', ancho_pct: rnd(hoy * 100, 2), percentil: rnd(pct, 1), comprimida: pct <= COMP_CORTE,
      rango_24h: rp(hi - lo), expande: 1.6, mas_doble: 40, mas_doble_normal: 13 };
  }

  // ---------- volatilidad prevista (ver vol_escala en analisis_btc.py) ----------
  const VOL_RAPIDA = 20, VOL_LENTA = 200, VOL_PESO = 0.5, VOL_MIN_FRANJA = 20;
  /** Por cuanto multiplicar el movimiento de cada caso del pasado para llevarlo a la volatilidad de ahora. */
  function volEscala(bars, tfMin, h, partial) {
    const n = bars.length, tfMs = tfMin * 60000, slots = tfMin < 1440 ? Math.floor(1440 / tfMin) : 1;
    const af = 2 / (VOL_RAPIDA + 1), as = 2 / (VOL_LENTA + 1);
    let ef = null, es = null, tm = 0, tc = 0, sNow = null;
    const sm = new Array(slots).fill(0), sc = new Array(slots).fill(0), S = new Array(n).fill(0);
    const now = partial && n > 1 ? n - 2 : n - 1;
    const franjas = (desde) => {
      if (slots === 1 || !tc) return 1;
      const k0 = Math.floor(bars[desde][0] / tfMs);
      let acc = 0;
      for (let k = 1; k <= h; k++) { const x = (k0 + k) % slots; acc += sc[x] >= VOL_MIN_FRANJA ? (sm[x] / sc[x]) / (tm / tc) : 1; }
      return acc / h;
    };
    for (let i = 0; i < n; i++) {
      const r = (bars[i][2] - bars[i][3]) / bars[i][4], v = r * r;
      ef = ef === null ? v : ef + af * (v - ef);
      es = es === null ? v : es + as * (v - es);
      const base = Math.sqrt(VOL_PESO * ef + (1 - VOL_PESO) * es);
      if (i <= now) { const x = Math.floor(bars[i][0] / tfMs) % slots; sm[x] += r; sc[x] += 1; tm += r; tc += 1; }
      S[i] = base * franjas(i);
      if (i === now) sNow = base * franjas(n - 1);
    }
    return S.map((x) => (x > 0 ? sNow / x : 1));
  }
  function volFactor(s, h) {
    if (s.tfMin > 60) return null;      // con velas de 4 h o diarias no mejoro en la prueba con datos reales
    if (!s.vol.has(h)) s.vol.set(h, volEscala(s.bars, s.tfMin, h, s.partial));
    return s.vol.get(h);
  }

  // los retornos van en Float64Array: su sort() es numerico y mucho mas rapido que sort((a, b) => a - b), con el mismo orden
  function outcomes(closes, idxs, h, F = null) {
    let n = 0; for (const i of idxs) if (i + h < closes.length) n++;
    if (!n) return { n: 0, up: 50, p10: 0, p50: 0, p90: 0 };       // sin casos: fila neutral, no rompe el analisis
    const rets = new Float64Array(n); let k = 0, up = 0;
    for (const i of idxs) if (i + h < closes.length) { const r = (closes[i + h] / closes[i] - 1) * (F ? F[i] : 1); rets[k++] = r; if (r > 0) up++; }
    rets.sort();
    return { n, up: (up / n) * 100, p10: quantile(rets, 0.1) * 100,
      p50: quantile(rets, 0.5) * 100, p90: quantile(rets, 0.9) * 100 };
  }

  // ---------- rango del 80% honesto (calibracion "conformal" con su propio pasado; ver analisis_btc.py) ----------
  const CAL_PUNTOS = 200, CAL_MIN = 60, CAL_K = [0.6, 2.0];
  const desdeIdx = (xs, v) => { let a = 0, b = xs.length; while (a < b) { const m = (a + b) >> 1; if (xs[m] < v) a = m + 1; else b = m; } return a; };
  const hastaIdx = (xs, v) => { let a = 0, b = xs.length; while (a < b) { const m = (a + b) >> 1; if (xs[m] <= v) a = m + 1; else b = m; } return a; };
  /** [[vela, puntaje]] de las ultimas `puntos` predicciones del pasado: donde termino el precio, en anchos de rango. */
  /** Velas de cada situacion (con 4, 3, 2 y 1 rasgos), en orden. No depende del horizonte: una vez por receta. */
  function rangoGrupos(st, warmup, jMax) {
    const grupos = new Map();
    for (let i = warmup; i <= jMax; i++) {
      const e = st[i];
      if (!e) continue;
      let k = '';
      for (let keep = 1; keep <= 4; keep++) {         // la misma clave que e.slice(0, keep).join(',')
        if (keep <= e.length) k = keep === 1 ? String(e[0]) : `${k},${e[keep - 1]}`;
        const key = `${keep}|${k}`, g = grupos.get(key);
        if (g) g.push(i); else grupos.set(key, [i]);
      }
    }
    return grupos;
  }
  function rangoPuntajes(closes, st, F, h, warmup, jMax, puntos = CAL_PUNTOS, ventana = null, gruposHechos = null) {
    const grupos = gruposHechos || rangoGrupos(st, warmup, jMax);
    const out = [];
    for (let j = jMax; j >= warmup && out.length < puntos; j -= h) {
      const e = st[j];
      if (!e) continue;
      const desde = ventana ? Math.max(warmup, j - ventana) : warmup;
      let lst = [], a = 0, b = 0;
      for (const keep of [4, 3, 2, 1]) {           // como similar(): la situacion mas completa con casos suficientes
        lst = grupos.get(`${keep}|${e.slice(0, keep).join(',')}`) || [];
        a = desdeIdx(lst, desde); b = hastaIdx(lst, j - h);
        if (b - a >= MIN_SAMPLES) break;
      }
      if (b - a < 10) continue;
      const fj = F ? F[j] : 1, rets = new Float64Array(b - a);
      for (let q = a; q < b; q++) { const i = lst[q]; rets[q - a] = (closes[i + h] / closes[i] - 1) * (F ? F[i] / fj : 1); }
      rets.sort();
      const q10 = quantile(rets, 0.1), q50 = quantile(rets, 0.5), q90 = quantile(rets, 0.9);
      const r = closes[j + h] / closes[j] - 1, ancho = r >= q50 ? q90 - q50 : q50 - q10;
      if (ancho > 0) out.push([j, Math.abs(r - q50) / ancho]);
    }
    return out;
  }
  /** El factor que deja adentro al 80% (entre CAL_K) y cuantas veces el rango sin ajustar acerto (en %). */
  function rangoFactor(puntajes) {
    if (!puntajes.length) return { k: 1, cobertura: null, casos: 0 };
    const xs = puntajes.map((p) => p[1]).sort((a, b) => a - b);
    const cob = (xs.filter((x) => x <= 1).length / xs.length) * 100;
    if (xs.length < CAL_MIN) return { k: 1, cobertura: cob, casos: xs.length };
    return { k: Math.min(CAL_K[1], Math.max(CAL_K[0], quantile(xs, 0.8))), cobertura: cob, casos: xs.length };
  }
  /** rangoFactor de una temporalidad, una receta y un horizonte (una sola vez por analisis). Con velas de 4 h o
   *  diarias no mejoro en la medicion (medir_contexto.py): ahi solo se mide (k = 1). */
  // solo depende de las velas cerradas: se recalcula cuando cierra una nueva (como el aprendizaje)
  const CAL_CACHE = new Map();
  function calibracion(s, receta, h) {
    const key = `${receta}|${h}`;
    if (!s.cal.has(key)) {
      const last = s.closes.length - (s.partial ? 2 : 1), c = s.closed[s.closed.length - 1];
      const clave = `${s.mon}|${s.tfMs}|${key}`, sello = `${s.closed.length}|${c[0]}|${c[4]}|${s.warmup}`;   // con el precio: BTC y ZEC tienen las mismas horas
      const hit = CAL_CACHE.get(clave);
      let cal;
      if (hit && hit[0] === sello) cal = hit[1];
      else {
        if (!s.grupos) s.grupos = new Map();
        if (!s.grupos.has(receta)) { const st = Apr.estados(s.feats, receta); s.grupos.set(receta, [st, rangoGrupos(st, s.warmup, last)]); }
        const [st, gr] = s.grupos.get(receta);
        cal = rangoFactor(rangoPuntajes(s.closes, st, volFactor(s, h), h, s.warmup, last - h, CAL_PUNTOS, null, gr));
        if (s.tfMin > 60) cal.k = 1;
        CAL_CACHE.set(clave, [sello, cal]);
      }
      s.cal.set(key, cal);
    }
    return s.cal.get(key);
  }

  /** Camino tipico/alcista/bajista: el camino real mas parecido a la mediana y a los percentiles 75/25. */
  function scenarios(bars, idxs, price, tfMs, F = null, ancho = 1) {
    const closes = bars.map((b) => b[4]);
    const usable = idxs.filter((j) => j + SCENARIO_STEPS < bars.length);
    if (usable.length < 10) return [[], []];
    const paths = new Map(usable.map((j) => {
      const p = [];
      for (let k = 1; k <= SCENARIO_STEPS; k++) p.push((closes[j + k] / closes[j] - 1) * (F ? F[j] : 1));
      return [j, p];
    }));
    const cols = [];
    for (let k = 0; k < SCENARIO_STEPS; k++) cols.push([...paths.values()].map((p) => p[k]).sort((a, b) => a - b));
    const q = (p) => cols.map((c) => quantile(c, p));
    const targets = [['tipico', q(0.5)], ['alcista', q(0.75)], ['bajista', q(0.25)]];
    const t0 = bars[bars.length - 1][0];
    const candles = [], cone = [];
    targets.forEach(([name, target]) => {
      let best = null, bestD = Infinity;
      paths.forEach((p, j) => {
        let d = 0;
        p.forEach((x, k) => { d += Math.abs(x - target[k]); });
        if (d < bestD) { bestD = d; best = j; }
      });
      const base = closes[best], fj = F ? F[best] : 1;
      const z = (x) => price * (1 + (x / base - 1) * fj);     // el camino real, al precio y la volatilidad de ahora
      for (let k = 1; k <= SCENARIO_STEPS; k++) {
        const [, o, h, l, c] = bars[best + k];
        candles.push({ tabla: 'escenario', tf: null, escenario: name, paso: k, t: t0 + k * tfMs,
          o: rp(z(o)), h: rp(z(h)), l: rp(z(l)), c: rp(z(c)), desde: utcDate(bars[best][0]) });
      }
    });
    const p10 = q(0.1), p50 = q(0.5), p90 = q(0.9);
    for (let k = 0; k < SCENARIO_STEPS; k++) {
      // el cono, ensanchado o angostado alrededor de la mediana con el ajuste del rango (calibracion)
      cone.push({ tabla: 'cono', tf: null, paso: k + 1, t: t0 + (k + 1) * tfMs,
        p10: rp(price * (1 + p50[k] - ancho * (p50[k] - p10[k]))), p50: rp(price * (1 + p50[k])), p90: rp(price * (1 + p50[k] + ancho * (p90[k] - p50[k]))) });
    }
    return [candles, cone];
  }

  /** Probabilidad de TOCAR precios redondos antes de 'when', y precio mas probable a esa hora. */
  function margenWilson(p, n, h) {
    if (!n) return 100;
    const [lo, hi] = Apr.wilson(p * (n / h), n / h);
    return Math.max(p * 100 - lo, hi - p * 100);
  }

  function ventajaMedida(L, objetivo, h) {
    const br = L['brier_' + objetivo];
    return L['medidas_' + objetivo] >= 40 * h && Number.isFinite(br) && br < 0.25 && L['habilidad_' + objetivo] > 0;
  }

  function targets(bars, idxs, price, h, when, f = 1, unitIn = null, pfAp = null, F = null) {
    const usable = idxs.filter((j) => j + h < bars.length);
    if (usable.length < 10) return [[], null];
    const c = bars.map((b) => b[4]);
    const v = (j) => (F ? F[j] : 1);      // cada caso, a la volatilidad de ahora
    const highs = usable.map((j) => { let m = -Infinity; for (let k = j + 1; k <= j + h; k++) m = Math.max(m, bars[k][2]); return (m / c[j] - 1) * v(j); });
    const lows = usable.map((j) => { let m = Infinity; for (let k = j + 1; k <= j + h; k++) m = Math.min(m, bars[k][3]); return (m / c[j] - 1) * v(j); });
    const ends = Float64Array.from(usable, (j) => (c[j + h] / c[j] - 1) * v(j)).sort();
    const q = (p) => quantile(ends, p);
    const spread = (q(0.9) - q(0.1)) * price;
    // la distancia la fija el aprendizaje (es la que viene midiendo); si no hay, la de los casos parecidos
    const unit = unitIn || NICE_STEPS.reduce((best, s) => (Math.abs(s - spread / 4) < Math.abs(best - spread / 4) ? s : best));
    const rows = [];
    // el primer nivel de cada lado queda al menos a medio escalon: uno pegado al precio se toca siempre
    const firstUp = (Math.floor((price + unit / 2) / unit) + 1) * unit;
    const firstDn = Math.floor((price - unit / 2) / unit) * unit;
    for (let k = 0; k < 4; k++) {
      [['arriba', firstUp + k * unit], ['abajo', firstDn - k * unit]].forEach(([side, level]) => {
        const rel = level / price - 1;
        const hits = side === 'arriba' ? highs.filter((x) => x >= rel).length : lows.filter((x) => x <= rel).length;
        rows.push({ precio: level, lado: side, prob: rnd((hits / usable.length) * 100, 1) });
      });
    }
    // cual se toco PRIMERO entre dos niveles A LA MISMA DISTANCIA del precio (precio +/- un escalon)
    const q10 = unit >= 10 ? 10 : unit / 10;      // criptos de precio chico: a la decima parte del escalon
    const upLvl = unit >= 10 ? roundEven((price + unit) / 10) * 10 : roundEven((price + unit) / q10) * q10;
    const dnLvl = unit >= 10 ? roundEven((price - unit) / 10) * 10 : roundEven((price - unit) / q10) * q10;
    // toca y primero se miden en el nivel MOSTRADO (el redondeado), para que el numero coincida con lo que se ve
    const relUp = upLvl / price - 1, relDn = 1 - dnLvl / price;
    const first = [];
    usable.forEach((j) => {
      for (let k = 1; k <= h; k++) {
        const a = (bars[j + k][2] / c[j] - 1) * v(j) >= relUp, b = (bars[j + k][3] / c[j] - 1) * v(j) <= -relDn;
        if (a || b) { first.push(a && b ? 0.5 : a ? 1 : 0); break; }
      }
    });
    const pf = first.length ? first.reduce((s, x) => s + x, 0) / first.length : null;
    const close = {
      mediana: rp(price * (1 + q(0.5))), p25: rp(price * (1 + q(0.25))), p75: rp(price * (1 + q(0.75))), hora: when,
      obj_arriba: upLvl, obj_abajo: dnLvl, distancia: unit,
      toca_arriba: rnd((highs.filter((x) => x >= relUp).length / usable.length) * 100, 1),
      toca_abajo: rnd((lows.filter((x) => x <= -relDn).length / usable.length) * 100, 1),
      // lo que dice el equipo que aprende (o la cruda con la confianza aprendida); la cruda queda aparte
      primero_arriba: pfAp !== null ? rnd(pfAp * 100, 1) : pf === null ? null : rnd(Apr.ajustar(pf, f) * 100, 1),
      primero_crudo: pf === null ? null : rnd(pf * 100, 1),
      margen_primero: pf === null ? null : rnd(margenWilson(pf, first.length, h) * f, 1),
      ninguno: rnd((1 - first.length / usable.length) * 100, 1),
    };
    return [rows, close];
  }

  const NO_CLOSE = { mediana: null, p25: null, p75: null, obj_arriba: null, obj_abajo: null, distancia: null, toca_arriba: null,
    toca_abajo: null, primero_arriba: null, primero_crudo: null, margen_primero: null, ninguno: null,
    toca_arriba_sin_vivo: null, toca_abajo_sin_vivo: null, primero_sin_vivo: null, toca_ajuste_vivo: false };

  /** Lo aprendido para predecir h velas de esta temporalidad, y los casos parecidos segun la receta aprendida. */
  function tune(tf, s, h) {
    if (s.fit.has(h)) return s.fit.get(h);
    const learn = Apr.aprendido(`${s.mon}|${tf}|${h}`, s.closed, s.combo, h, s.warmup, s.X);
    const [pSube, pPrim] = Apr.prediccion(learn, s.combo[s.combo.length - 1], s.X[s.X.length - 1]);
    const r = learn ? learn.receta : 0;
    if (!s.similar.has(r)) s.similar.set(r, similar(Apr.estados(s.feats, r), s.last, s.warmup));
    const [idxs, keep] = s.similar.get(r);
    const fit = { learn, receta: r, factor: learn ? learn.factor : 1, idxs, keep, sample: idxs.length ? idxs : s.base, p_sube: pSube, p_primero: pPrim };
    s.fit.set(h, fit);
    return fit;
  }

  /** Que aprendio el analista para un plazo y como le fue, con la curva de aciertos a lo largo del repaso. */
  function learningRows(name, tf, h, fit) {
    const L = fit.learn || {};
    const g = (k, d) => (L[k] === undefined ? d : L[k]);
    const r2 = (k, d) => (L[k] === undefined || L[k] === null ? null : rnd(L[k], d));
    const rows = [{ tabla: 'aprendizaje', plazo: name, tf, velas: h, receta: fit.receta, receta_txt: Apr.recetaTxt(fit.receta), factor: fit.factor,
      confianza: Apr.confianzaTxt(fit.factor), repasadas: g('repasadas', 0), desde: g('desde', null), hasta: g('hasta', null), cambios: g('cambios', 0),
      distancia: g('distancia', null), medidas: g('medidas', 0),
      brier_aprendido: r2('brier_aprendido', 4), brier_original: r2('brier_original', 4),
      aciertos_aprendido: r2('aciertos_aprendido', 1), aciertos_original: r2('aciertos_original', 1),
      decisivas_aprendido: g('decisivas_aprendido', 0), decisivas_original: g('decisivas_original', 0),
      factor_primero: g('factor_primero', null),
      ...Object.fromEntries(['brier_cierre','brier_base_cierre','brier_toque','brier_base_toque',
        'habilidad_cierre','habilidad_toque','medidas_cierre','medidas_toque'].map(k => [k, r2(k, 6)])),
      habilidad: r2('habilidad', 2), habilidad_original: r2('habilidad_original', 2),
      ic_bajo: r2('ic_bajo', 1), ic_alto: r2('ic_alto', 1), independientes: g('independientes', 0),
      aciertos_seguro: r2('aciertos_seguro', 1), decisivas_seguro: g('decisivas_seguro', 0),
      sep_arriba: r2('sep_arriba', 1), sep_abajo: r2('sep_abajo', 1), margen_sep: r2('margen_sep', 1),
      peso_modelo: L.pesos ? rnd(L.pesos[Apr.MODELO] * 100, 1) : null, peso_base: L.pesos ? rnd(L.pesos[Apr.BASE] * 100, 1) : null,
      lider: L.ranking ? Apr.expertoTxt(L.ranking[0]) : '',
      ranking: g('ranking', []).join(','), calibracion: g('calibracion', []) }];
    g('curva', []).forEach(([k, a, o]) => rows.push({ tabla: 'aprendizaje_curva', plazo: name, paso: k,
      aprendido: a === null ? null : rnd(a, 2), original: o === null ? null : rnd(o, 2) }));
    return rows;
  }

  /** Cambio % contra el precio de hace exactamente `hours` horas (cierre de la vela de 5m de ese momento). */
  function changeSince(closed5m, nowMs, price, hours) {
    const ref = nowMs - hours * HOUR_MS;
    for (let k = closed5m.length - 1; k >= 0; k--) if (closed5m[k][0] + 300000 <= ref) return pct(price, closed5m[k][4]);
    return null;
  }

  // Rango del 80% recalibrado con lo medido en vivo (medir_vivo.py -> "rangos" de track.json, que worker.js baja cada 6 h):
  // factor_80 lleva la cobertura real al 80%. Igual que factores_vivos / rango_80 de analisis_btc.py
  const VIVO_N_EF = 150, VIVO_F = [0.8, 2.0];
  const VIVO_N_VENTAJA = 100;      // casos efectivos minimos para decir que no hay ventaja medida en vivo
  const TF_MIN = { '5m': 5, '15m': 15, '30m': 30, '1h': 60, '4h': 240, '1d': 1440 };
  const fin = (x) => { const n = typeof x === 'string' || typeof x === 'number' ? Number(x) : NaN; return x !== null && x !== '' && Number.isFinite(n) ? n : null; };
  /** {"tf|h": {...}} de lo medido en vivo (track). Cada combinacion usa su propia fila de "rangos" / "probabilidades"; si no llega al
   *  minimo de casos efectivos, la del horizonte agrupado ("por_horizonte": minutos = minutos del tf x h, junta 30m|8, 15m|16 y 1h|4)
   *  cuando ese si llega. Igual que info_vivo de analisis_btc.py */
  function infoVivo(track) {
    if (!track || typeof track !== 'object' || Array.isArray(track)) return {};
    const filas = (k) => {
      const out = {};
      (Array.isArray(track[k]) ? track[k] : []).forEach((r) => { if (r && r.tf !== undefined && Number.isInteger(Number(r.h))) out[`${r.tf}|${Number(r.h)}`] = r; });
      return out;
    };
    const rangos = filas('rangos'), probs = filas('probabilidades');
    const grupos = track.por_horizonte && typeof track.por_horizonte === 'object' && !Array.isArray(track.por_horizonte) ? track.por_horizonte : {};
    const combos = new Set([...Object.keys(rangos), ...Object.keys(probs)]);
    Object.values(grupos).forEach((g) => { if (g && Array.isArray(g.combos)) g.combos.forEach((c) => { const p = String(c).split('|'); if (p.length === 2 && Number.isInteger(Number(p[1])) && p[1] !== '') combos.add(`${p[0]}|${Number(p[1])}`); }); });
    const conFactor = (r) => !!r && typeof r === 'object' && !r.pocos && fin(r.factor_80) !== null && fin(r.n_ef) !== null && fin(r.n_ef) >= VIVO_N_EF;
    const conVentaja = (r, minimo) => !!r && typeof r === 'object' && fin(r.ventaja_normal) !== null && fin(r.n_ef_normal) !== null && fin(r.n_ef_normal) >= minimo;
    const out = {};
    combos.forEach((key) => {
      const [tf, hs] = key.split('|'), h = Number(hs);
      const g0 = TF_MIN[tf] ? grupos[String(TF_MIN[tf] * h)] : undefined, g = g0 && typeof g0 === 'object' ? g0 : null;
      const r = rangos[key];
      const info = { factor: null, cob_factor: null, n_factor: null, cob_cruda: null, n_cruda: null, ventaja: null, ventaja_n: null, sin_ventaja: false };
      const src = conFactor(r) ? r : conFactor(g) ? g : null;
      if (src) { info.factor = fin(src.factor_80); info.cob_factor = fin(src.cobertura_factor); info.n_factor = fin(src.n_ef); }
      for (const c of [r, g]) if (c && typeof c === 'object' && fin(c.cobertura) !== null) { info.cob_cruda = fin(c.cobertura); info.n_cruda = fin(c.n_ef); break; }
      const pr = probs[key], cand = [pr, g];
      if (pr?.precio_v1 && typeof pr.precio_v1 === "object" && !Array.isArray(pr.precio_v1)) info.precio_v1 = pr.precio_v1;
      const v = cand.find((c) => conVentaja(c, VIVO_N_VENTAJA)) || cand.find((c) => conVentaja(c, 0)) || null;
      if (v) { info.ventaja = fin(v.ventaja_normal); info.ventaja_n = fin(v.n_ef_normal); info.sin_ventaja = info.ventaja <= 0 && info.ventaja_n >= VIVO_N_VENTAJA; }
      out[key] = info;
    });
    return out;
  }
  /** {"tf|h": factor_80} de la seccion "rangos" del track; solo los medidos con n_ef >= 150 y sin `pocos`
   *  (si la combinacion no llega, el de su horizonte agrupado cuando ese si llega). */
  function factoresVivos(track) {
    const out = {}, info = infoVivo(track);
    Object.keys(info).forEach((k) => { if (info[k].factor !== null) out[k] = info[k].factor; });
    return out;
  }
  // Peso vivo de cada señal de direccion del central (medir_central.py -> "senales" del track): lo esperado del backtest cuenta como un
  // previo de SEN_K casos efectivos y se mezcla con el acierto en vivo; m = cuanto de la ventaja esperada queda (0 a 1). Igual que
  // pesos_senales de analisis_btc.py. Clave "plazo|clave"; solo las que valen menos de 1
  const SEN_K = 100, SEN_N_MIN = 100;
  function pesosSenales(track) {
    const out = {}, filas = track && typeof track === 'object' && Array.isArray(track.senales) ? track.senales : [];
    filas.forEach((r) => {
      if (!r || typeof r !== 'object' || !r.plazo || !r.clave) return;
      const esp = fin(r.esperado), ac = fin(r.acierto), n = fin(r.n_ef);
      let m;
      if (r.estado === 'deriva') m = 0;
      else if (esp !== null && esp > 50) {
        if (ac === null || n === null) return;
        m = Math.min(1, Math.max(0, ((esp * SEN_K + ac * n) / (SEN_K + n) - 50) / (esp - 50)));
      } else m = n !== null && ac !== null && n >= SEN_N_MIN && ac < 50 ? 0 : 1;
      if (r.estado !== 'deriva' && (n === null || n < SEN_N_MIN)) m = 1;   // con menos de SEN_N_MIN casos efectivos no se ajusta (salvo deriva)
      m = rnd(m, 2);
      if (m < 1) out[`${r.plazo}|${r.clave}`] = m;
    });
    return out;
  }
  /** {plazo: {acierto, n_ef, retorno_neto_pb}} de los plazos que en vivo, con VIVO_N_VENTAJA casos efectivos o mas, no dieron retorno
   *  neto positivo: ahi no se marca direccion. Igual que plazos_sin_ventaja de analisis_btc.py */
  function plazosSinVentaja(track) {
    const out = {}, filas = track && typeof track === 'object' && Array.isArray(track.plazos) ? track.plazos : [];
    filas.forEach((r) => {
      if (!r || typeof r !== 'object' || !r.plazo) return;
      const n = fin(r.n_ef), neto = fin(r.retorno_neto_pb), ac = fin(r.acierto);
      if (n !== null && n >= VIVO_N_VENTAJA && neto !== null && neto <= 0 && ac !== null) out[r.plazo] = { acierto: ac, n_ef: n, retorno_neto_pb: neto };
    });
    return out;
  }
  // "Que toca primero" recalibrado con lo medido en vivo (medir_vivo.py -> "toca" de track.json): por tramo de la calibracion, lo que dijo el
  // modelo (prob) contra lo que paso (real), suavizado hacia la identidad con un previo de TOCA_K casos efectivos. Igual que toca_vivo,
  // calibrar_toca y aplicar_toca_vivo de analisis_btc.py
  const TOCA_K = 50, TOCA_MAX = 10;
  /** {"tf|h": {arriba, abajo, primero}}, cada serie = [[prob, real_s], ...] ordenado por prob (uno por tramo; las filas se pisan: los casos
   *  efectivos de un tramo son n / h). Solo combinaciones sin `pocos` y con VIVO_N_EF casos efectivos o mas; sin tramos no hay ajuste. */
  /** [[x, y, peso]] ordenado por x -> [[x, y']] con y' no decreciente (pool adjacent violators: los bloques que violan el orden se juntan con
   *  su promedio ponderado); un punto por x original con el valor de su bloque. Igual que _isotonica de analisis_btc.py */
  function isotonica(pts) {
    const bl = [];
    pts.forEach(([, y, w]) => {
      bl.push([y * w, w, 1]);
      while (bl.length > 1 && bl[bl.length - 2][0] / bl[bl.length - 2][1] > bl[bl.length - 1][0] / bl[bl.length - 1][1]) {
        const u = bl.pop(), t = bl[bl.length - 1]; t[0] += u[0]; t[1] += u[1]; t[2] += u[2];
      }
    });
    const out = []; let i = 0;
    bl.forEach(([sw, w, k]) => { for (let j = 0; j < k; j++) out.push([pts[i + j][0], sw / w]); i += k; });
    return out;
  }
  function tocaVivo(track) {
    const out = {}, datos = track && typeof track === 'object' && track.toca && typeof track.toca === 'object' && !Array.isArray(track.toca) ? track.toca : {};
    Object.values(datos).forEach((r) => {
      if (!r || typeof r !== 'object' || r.pocos) return;
      const ne = fin(r.n_ef), h = fin(r.h);
      if (ne === null || ne < VIVO_N_EF || h === null || h < 1 || !Number.isInteger(h)) return;
      const ajuste = {};
      ['arriba', 'abajo', 'primero'].forEach((lado) => {
        const serie = r[lado], tramos = serie && typeof serie === 'object' && Array.isArray(serie.calibracion) ? serie.calibracion : [];
        const pts = [];
        tramos.forEach((t) => {
          if (!t || typeof t !== 'object') return;
          const prob = fin(t.prob), real = fin(t.real), n = fin(t.n);
          if (prob === null || real === null || n === null || n <= 0) return;
          const nEf = n / h;
          pts.push([prob, (real * nEf + prob * TOCA_K) / (nEf + TOCA_K), nEf + TOCA_K]);      // [prob, real_s, peso]
        });
        let q = pts;
        if (lado === 'primero' && pts.length) {
          // "Primero" es simetrico (arriba = 100 - abajo): cada tramo suma su espejo (100 - prob, 100 - real_s) con el mismo peso; mapa por (50, 50),
          // solo cambia la confianza, no el lado. Los x iguales se juntan con el promedio ponderado. Igual que toca_vivo de analisis_btc.py
          const porX = new Map();
          pts.concat(pts.map(([x, y, w]) => [100 - x, 100 - y, w])).forEach(([x, y, w]) => { const a = porX.get(x) || [0, 0]; porX.set(x, [a[0] + y * w, a[1] + w]); });
          q = [...porX.entries()].map(([x, [sw, w]]) => [x, sw / w, w]);
        }
        if (q.length) ajuste[lado] = isotonica(q.sort((a, b) => a[0] - b[0] || a[1] - b[1]));
      });
      if (Object.keys(ajuste).length) out[`${String(r.tf)}|${h}`] = ajuste;
    });
    return out;
  }
  /** p (en %) llevada a lo que paso en vivo: sin pts, p; un punto, p + (real_s - prob); varios: en los extremos se desplaza como el extremo y
   *  en el medio se interpola real_s entre los vecinos. Ajuste a +-TOCA_MAX y resultado en [1, 99]. */
  function calibrarToca(p, pts) {
    if (!pts || !pts.length || p === null || p === undefined) return p;
    let v;
    if (pts.length === 1 || p <= pts[0][0] || p >= pts[pts.length - 1][0]) {
      const [x0, y0] = pts.length === 1 || p <= pts[0][0] ? pts[0] : pts[pts.length - 1];
      v = p + (y0 - x0);
    } else {
      let i = 0;
      while (!(p < pts[i + 1][0])) i++;
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      v = y0 + ((y1 - y0) * (p - x0)) / (x1 - x0);
    }
    return rnd(Math.min(99, Math.max(1, p + Math.min(TOCA_MAX, Math.max(-TOCA_MAX, v - p)))), 1);
  }
  /** El `close` de targets con toca y primero recalibrados con lo medido en vivo: reemplaza toca_arriba, toca_abajo y primero_arriba y deja lo de
   *  antes en *_sin_vivo (null si no hubo ajuste). Lo que se REGISTRA en el historial es lo `_sin_vivo` (si existe): medir_vivo sigue midiendo
   *  lo previo al ajuste y la calibracion no oscila. */
  function aplicarTocaVivo(tf, h, close, ajustes) {
    const aj = (ajustes || tocaActual())[`${tf}|${h}`];
    const out = { ...close, toca_arriba_sin_vivo: null, toca_abajo_sin_vivo: null, primero_sin_vivo: null, toca_ajuste_vivo: false };
    if (!aj) return out;
    [['arriba', 'toca_arriba', 'toca_arriba_sin_vivo'], ['abajo', 'toca_abajo', 'toca_abajo_sin_vivo'], ['primero', 'primero_arriba', 'primero_sin_vivo']].forEach(([lado, campo, sin]) => {
      if (close[campo] !== null && close[campo] !== undefined && aj[lado]) { out[sin] = close[campo]; out[campo] = calibrarToca(close[campo], aj[lado]); }
    });
    out.toca_ajuste_vivo = true;
    return out;
  }
  /** Los campos extra de una fila del historial: ta/tb/pa = toca y primero MOSTRADOS (con el ajuste en vivo, si hubo; lo que muestra "Reproducir");
   *  ta0/tb0/pa0 = los de antes del ajuste (*_sin_vivo; sin ajuste, el mismo mostrado). medir_vivo mide los *0. Igual que extra_registro */
  function extraRegistro(prob) {
    const out = { m: prob.mediana, a: prob.obj_arriba, b: prob.obj_abajo, ta: prob.toca_arriba, tb: prob.toca_abajo, pa: prob.primero_arriba };
    if (prob.precio_modelo != null || prob.precio_estimado != null) out.pe = prob.precio_estimado ?? null;
    [['ta0', 'toca_arriba_sin_vivo', 'toca_arriba'], ['tb0', 'toca_abajo_sin_vivo', 'toca_abajo'], ['pa0', 'primero_sin_vivo', 'primero_arriba']]
      .forEach(([c, k, mostrado]) => { out[c] = prob[k] !== null && prob[k] !== undefined ? prob[k] : prob[mostrado]; });
    return out;
  }
  // La clave de cada señal, a partir de su texto. Igual que historial.clave_senal
  const CLAVES = [['Casos parecidos', 'casos'], ['Modelo estadístico', 'modelo'], ['Indicadores', 'indicadores'], ['Precio arriba de la banda', 'bollinger'],
    ['Precio debajo de la banda', 'bollinger'], ['Posible reversión', 'rsi'], ['Posible rebote', 'rsi'],
    ['RSI de', 'rsi_sigue'], ['MACD de', 'macd'], ['Divergencia de CVD', 'cvd'], ['En spot se', 'absorcion'],
    ['Barrida de liquidez', 'barrida'], ['Elliott', 'elliott'], ['Más liquidaciones', 'liquidaciones'],
    ['Estado del ciclo:', 'estado_ciclo'], ['Ciclo:', 'ciclo'], ['Fed el ', 'fed_esperada'], ['15 min, 1 hora y 4 horas', 'coinciden'], ['Divergencia', 'divergencia'],
    ['En el Fibonacci', 'fibonacci'], ['Arriba de la media simple', 'sma200'], ['Debajo de la media simple', 'sma200'],
    ['Wyckoff', 'wyckoff'], ['Open interest', 'oi'], ['Long/short', 'cuentas'], ['Ruptura', 'patron'],
    ['SuperTrend', 'supertrend'], ['Nube de Ichimoku', 'ichimoku'], ['VWAP', 'vwap'], ['OBV', 'obv'],
    ['Chaikin', 'chaikin'], ['Parabolic SAR', 'sar']];
  function claveSenal(texto) {
    for (const [ini, k] of CLAVES) if (texto.startsWith(ini)) return k;
    return texto.includes(' en ') && texto.includes('→') ? 'patron' : 'otra';
  }
  let trackVisto = null, trackFactores = {}, trackInfo = {}, trackPesos = {}, trackPlazos = {}, trackToca = {};
  function actualizarTrack() {
    if (root.TRACK !== trackVisto) {
      trackVisto = root.TRACK; trackInfo = infoVivo(trackVisto); trackFactores = {}; Object.keys(trackInfo).forEach((k) => { if (trackInfo[k].factor !== null) trackFactores[k] = trackInfo[k].factor; });
      trackPesos = pesosSenales(trackVisto); trackPlazos = plazosSinVentaja(trackVisto); trackToca = tocaVivo(trackVisto);
    }
  }
  function pesosActuales() { actualizarTrack(); return trackPesos; }
  function plazosActuales() { actualizarTrack(); return trackPlazos; }
  function factoresActuales() { actualizarTrack(); return trackFactores; }
  function tocaActual() { actualizarTrack(); return trackToca; }
  /** Los campos de lo medido en vivo de una fila de plazo: cobertura_vivo (% de veces que el rango MOSTRADO quedo adentro: con factor si
   *  se aplico el ajuste, sin factor si no), cobertura_n (casos efectivos), ventaja_vivo (pts contra lo normal, puede ser negativa) y
   *  ventaja_vivo_n; null donde no hay datos. `sinVentaja` va aparte (no es de la fila). Igual que vivo_fila de analisis_btc.py */
  function vivoFila(tf, h, aplicado, info) {
    if (!info) { actualizarTrack(); info = trackInfo; }
    const i = info[`${tf}|${h}`];
    if (!i) return [{ cobertura_vivo: null, cobertura_n: null, ventaja_vivo: null, ventaja_vivo_n: null }, false];
    let [cob, n] = aplicado && i.factor !== null ? [i.cob_factor, i.n_factor] : [i.cob_cruda, i.n_cruda];
    if (cob === null) n = null;
    return [{ cobertura_vivo: cob, cobertura_n: n, ventaja_vivo: i.ventaja, ventaja_vivo_n: i.ventaja_n }, i.sin_ventaja];
  }
  /** min/max del 80% ya ajustados (ajuste_vivo = factor usado, null si no se aplico) y los crudos (los que se registran en el historial). */
  function rango80(tf, h, o, k, price, factores) {
    // sin casos no hay rango (la fila neutral de outcomes seria un rango de ancho cero): se registra y se muestra sin rango
    if (o.n === 0) return { min_crudo: null, max_crudo: null, ajuste_vivo: null, min: null, max: null };
    let lo = o.p50 - k * (o.p50 - o.p10), hi = o.p50 + k * (o.p90 - o.p50);
    const out = { min_crudo: rp(price * (1 + lo / 100)), max_crudo: rp(price * (1 + hi / 100)), ajuste_vivo: null };
    let f = (factores || factoresActuales())[`${tf}|${h}`];
    if (f !== undefined) {
      f = Math.min(VIVO_F[1], Math.max(VIVO_F[0], f));
      [lo, hi] = [o.p50 - f * (o.p50 - lo), o.p50 + f * (hi - o.p50)];
      out.ajuste_vivo = f;
    }
    out.min = rp(price * (1 + lo / 100)); out.max = rp(price * (1 + hi / 100));
    return out;
  }

  // Modelo estadistico de direccion (medir_retador.py -> modelo_direccion.json, con compuerta: solo los H cuya ventaja fuera
  // de muestra tiene el limite inferior del IC90 > 0; worker.js lo baja a root.MODELO_DIRECCION). Logistica L2 con los
  // rasgos de 1 h sin volumen taker, para el plazo "1 hora" (H=1) y "4 horas" (H=4). Igual que rasgos_direccion / prob_modelo
  // de analisis_btc.py
  const MODELO_PLAZO = { '5m|12': 1, '30m|8': 4 };         // tf|velas del plazo -> H del modelo (en horas)
  const RASGOS_DIRECCION = ['ret_1', 'ret_2', 'ret_4', 'ret_8', 'ret_24', 'ret_72', 'ret_168', 'vol_24', 'vol_168', 'vol_cociente',
    'rsi_14', 'dist_ema_20', 'dist_ema_50', 'dist_ema_200', 'rango_pos_24', 'rango_pos_168', 'vol_z', 'hora_sin', 'hora_cos', 'dia_semana'];
  // rasgos del perfil de volumen de las ultimas 24 velas de 1 h (el modelo con perfil los pide por nombre, ademas de los de arriba)
  const RASGOS_PERFIL = ['dist_poc', 'pos_zona_valor'];
  const RASGOS_APP = RASGOS_DIRECCION.concat(RASGOS_PERFIL);      // los que sabe calcular rasgosDireccion, en este orden
  const std1 = (xs) => { const m = xs.reduce((a, x) => a + x, 0) / xs.length; return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)); };

  /** Los rasgos sin taker de la ultima vela (se toma como cerrada), en el orden de RASGOS_APP (los de RASGOS_DIRECCION y los 2 del
   *  perfil de volumen de las ultimas 24 velas: NaN si el perfil no se puede armar); null si hay menos de 169 velas. */
  function rasgosDireccion(velas1h) {
    const n = velas1h.length;
    if (n < 169 || velas1h.some((b, i) => !Array.isArray(b) || b.length < 6 || !b.slice(0, 6).every(Number.isFinite) ||
        Math.min(...b.slice(1, 5)) <= 0 || b[5] < 0 || (i && b[0] - velas1h[i-1][0] !== HOUR_MS))) return null;
    const t = velas1h.map((b) => b[0]), h = velas1h.map((b) => b[2]), l = velas1h.map((b) => b[3]), c = velas1h.map((b) => b[4]), vol = velas1h.map((b) => b[5]);
    const lc = c.map(Math.log), i = n - 1;
    const r1 = []; for (let k = i - 167; k <= i; k++) r1.push(lc[k] - lc[k - 1]);
    const v24 = std1(r1.slice(-24)), v168 = std1(r1);
    if (v168 <= 0) return null;
    const emas = {};
    [20, 50, 200].forEach((k) => { const a = 2 / (k + 1); let m = c[0]; for (const x of c) m = m + a * (x - m); emas[k] = m; });
    const g = [0], p = [0];
    for (let k = 1; k < n; k++) { g.push(Math.max(c[k] - c[k - 1], 0)); p.push(Math.max(c[k - 1] - c[k], 0)); }
    let ag = g.slice(1, 15).reduce((a, x) => a + x, 0) / 14, ap = p.slice(1, 15).reduce((a, x) => a + x, 0) / 14;
    for (let k = 15; k < n; k++) { ag = (ag * 13 + g[k]) / 14; ap = (ap * 13 + p[k]) / 14; }
    const rsi = ap === 0 ? 100 : 100 - 100 / (1 + ag / ap);
    const x = [1, 2, 4, 8, 24, 72, 168].map((k) => lc[i] - lc[i - k]).concat([v24, v168, v24 / v168, rsi]);
    [20, 50, 200].forEach((k) => x.push(Math.log(c[i] / emas[k]) / v168));
    [24, 168].forEach((w) => { const mn = Math.min(...l.slice(i - w + 1)), mx = Math.max(...h.slice(i - w + 1)); x.push(mx > mn ? (c[i] - mn) / (mx - mn) : 0.5); });
    const v168s = vol.slice(-168), s168 = std1(v168s);
    x.push(s168 > 0 ? (vol.slice(-24).reduce((a, y) => a + y, 0) / 24 - v168s.reduce((a, y) => a + y, 0) / 168) / s168 : 0);
    const hora = Math.floor(t[i] / HOUR_MS) % 24;
    x.push(Math.sin(2 * Math.PI * hora / 24), Math.cos(2 * Math.PI * hora / 24), (Math.floor(t[i] / DAY_MS) + 3) % 7);
    // perfil de volumen de las ultimas 24 velas: distancia del cierre al POC (en volatilidades de 168 h) y posicion en la zona de
    // valor ((c - VAL) / (VAH - VAL), recortada a [-1, 2])
    const pf = Ind.perfilVolumen(velas1h.slice(-24));
    if (!pf) return x.concat([NaN, NaN]);
    return x.concat([Math.log(c[i] / pf.poc) / v168, Math.min(2, Math.max(-1, (c[i] - pf.val) / (pf.vah - pf.val)))]);
  }

  /** Las velas de 1 h cerradas mas la vela en curso tomada como cerrada al precio actual (abre donde cerro la ultima; maximo y
   *  minimo de las de 5 min de esa hora y del precio; volumen de la ultima hora cerrada). null si falta una vela cerrada. */
  function velasDireccion(h1, c5, price, nowMs) {
    const t0 = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
    if (!h1.length || h1[h1.length - 1][0] !== t0 - HOUR_MS) return null;
    const last = h1[h1.length - 1], o = last[4], dentro = c5.filter((b) => b[0] >= t0 && b[0] <= nowMs);
    return h1.concat([[t0, o, Math.max(o, price, ...dentro.map((b) => b[2])), Math.min(o, price, ...dentro.map((b) => b[3])), price, last[5]]]);
  }

  /** {H: modelo} con los H del json bien armados (rasgos que la app sabe calcular, todo finito); el resto se descarta. */
  const periodosRobustos = [1, 2, 4, 8, 24, 72, 168];
  const rasgosRobustos = [...periodosRobustos.map(k => 'impulso_' + k), ...RASGOS_DIRECCION.slice(7), 'pos_cierre'];
  const rasgosActivos = [...rasgosRobustos,'balance_3','balance_12','balance_48','pos_4','pos_12'];
  function modeloValido(j,moneda='BTC') {
    const out = {}, fin = (a) => Array.isArray(a) && a.every((v) => typeof v === 'number' && Number.isFinite(v));
    const alt = moneda==='SOL'||moneda==='XRP';
    if (!j || !j.H || Array.isArray(j.H) || (j.moneda ?? 'BTC')!==moneda || (!alt && moneda!=='BTC')) return out;
    Object.entries(j.H).forEach(([k, m]) => {
      if (!['1','4'].includes(k) || !m || !fin(m.ic90) || m.ic90.length !== 2 ||
          !(m.ic90[0] > 0 && m.ic90[0] <= m.ic90[1]) || !(m.ventaja > 0)) return;
      // los rasgos se piden por nombre: si alguno no se sabe calcular (o se repite), ese H queda sin modelo
      if ((m.moneda ?? 'BTC')!==moneda || alt!==(m.variante==='logistica_activo_v1')) return;
      const robusto = alt || m.variante === 'logistica_robusta_v1';
      const esperados = alt ? rasgosActivos : rasgosRobustos;
      if (robusto && ((!alt && k !== '1') || !Number.isFinite(m.factor_oos) || m.factor_oos <= 0 || m.factor_oos > 1 ||
          JSON.stringify(m.rasgos) !== JSON.stringify(esperados))) return;
      if (!m || !Array.isArray(m.rasgos) || !m.rasgos.length || new Set(m.rasgos).size !== m.rasgos.length || m.rasgos.some((r) => !(robusto ? esperados : RASGOS_APP).includes(r))) return;
      const n = m.rasgos.length, esc = m.escala;
      if (!fin(m.media) || !fin(esc) || !fin(m.coef) || m.media.length !== n || esc.length !== n || m.coef.length !== n) return;
      if (!fin([m.intercepto, m.normal, m.u10, m.ventaja]) || Math.min(...esc) <= 0 || !(m.u10 > 0 && m.u10 < 0.5) || !(m.normal > 0 && m.normal < 100)) return;
      out[Number(k)] = { rasgos: m.rasgos, media: m.media, escala: esc, coef: m.coef, intercepto: m.intercepto, normal: m.normal, u10: m.u10, ventaja: m.ventaja };
      if (robusto) out[Number(k)].factor_oos = m.factor_oos;
      if (robusto && k === '1' && m.adaptativo) out[1].adaptativo = m.adaptativo;
    });
    return out;
  }
  let modeloVisto, modeloValidado = {};
  function modeloActual(moneda='BTC') {
    if (root.MODELO_DIRECCION !== modeloVisto) {
      modeloVisto = root.MODELO_DIRECCION;
      modeloValidado = { BTC: modeloValido(modeloVisto) };
      for (const s of ['XRP','SOL']) modeloValidado[s] = modeloValido(modeloVisto?.activos?.[s],s);
    }
    return Object.hasOwn(modeloValidado,moneda) ? modeloValidado[moneda] : {};
  }

  /** Probabilidad de cerrar arriba a H horas segun el modelo; null si no hay modelo para ese H o algun rasgo que pide no es finito.
   *  Los rasgos se toman por nombre (los del json, en su orden). */
  function probModelo(H, velas1h, moneda='BTC') {
    const m = modeloActual(moneda)[H];
    const todos = m && velas1h && rasgosDireccion(velas1h);
    return probRasgos(m, velas1h, moneda, todos);
  }
  function probRasgos(m, velas1h, moneda, todos) {
    if (!todos) return null;
    const robusto = m.factor_oos !== undefined;
    const x = m.rasgos.map((nombre) => todos[RASGOS_APP.indexOf(nombre)]);
    if (robusto) {
      const vol = todos[RASGOS_APP.indexOf('vol_168')], b = velas1h[velas1h.length-1];
      periodosRobustos.forEach((k,i) => { x[i] = Math.tanh(todos[i] / (vol * Math.sqrt(k))); });
      x[rasgosRobustos.length-1] = (b[4]-b[3]) / Math.max(.001, b[2]-b[3]);
      if (moneda!=='BTC') {
        for (const n of [3,12,48]) {
          let suma=0;
          for (let j=velas1h.length-n;j<velas1h.length;j++) suma+=Math.sign(velas1h[j][4]-velas1h[j-1][4]);
          x[rasgosActivos.indexOf('balance_'+n)]=suma/n;
        }
        for (const n of [1,4,12]) {
          const ult=velas1h.slice(-n);
          const hi=Math.max(...ult.map(b=>b[2])), lo=Math.min(...ult.map(b=>b[3]));
          x[rasgosActivos.indexOf(n===1?'pos_cierre':'pos_'+n)]=hi>lo?(b[4]-lo)/(hi-lo):.5;
        }
      }
    }
    if (!x.every(Number.isFinite)) return null;
    let z = m.intercepto;
    for (let k = 0; k < x.length; k++) {
      const valor = (x[k] - m.media[k]) / m.escala[k];
      z += m.coef[k] * (robusto ? Math.min(2, Math.max(-2, valor)) : valor);
    }
    if (!Number.isFinite(z)) return null;
    const p = z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
    return robusto ? .5 + m.factor_oos * (p - .5) : p;
  }

  function precioModelo(precio, sube, lo, hi) {
    if (![precio, sube, lo, hi].every(Number.isFinite) || !(0 < lo && lo < precio && precio < hi && sube >= 0 && sube <= 100)) return null;
    return rnd(Math.min(hi, Math.max(lo, precio + .65 * (sube / 100 - .5) * (hi - lo))), 1);
  }

  /** Con modelo para este plazo: sube = el del modelo (el de los casos parecidos queda en sube_casos), base = su tasa normal
   *  y veredicto solo si |p - 0.5| >= u10. Modifica y devuelve prob; sin modelo no toca nada. */
  function cierreCuantil(barras,sube) {
    if (barras.length<721 || !(sube>0 && sube<100)) return null;
    const ult=barras.slice(-721), signo=sube>=50?1:-1, masa=Math.max(sube,100-sube)/100;
    const muestra=[0];
    for (let i=1;i<ult.length;i++) {
      const a=ult[i-1], b=ult[i];
      if (b[0]-a[0]!==3600000 || !(a[4]>0 && b[4]>0)) return null;
      const mov=signo*(b[4]/a[4]-1);
      if (mov>0) muestra.push(mov);
    }
    if (muestra.length<101) return null;
    muestra.sort((a,b)=>a-b);
    return ult[720][4]*(1+signo*muestra[Math.floor((1-.5/masa)*(muestra.length-1))]);
  }

  function adaptarHora(p, velas, a, prob) {
    if (!a || velas.length < 169 || !Number.isFinite(a.hasta)) return p;
    const b = velas.slice(-169), fin = b[168], edad = fin[0]-a.hasta;
    if (edad < 0 || edad > 10*86400000 || b.some((v,i) => i && v[0]-b[i-1][0] !== HOUR_MS)) return p;
    const suma = xs => xs.reduce((acc,x) => acc+x,0);
    const r = b.slice(1).map((v,i) => Math.log(v[4])-Math.log(b[i][4]));
    const cambio = suma(r.slice(-24)), banda = Math.sqrt(suma(r.slice(-24).map(x => x*x)));
    const k = cambio > banda ? 2 : cambio < -banda ? 0 : 1;
    const info = a.especialistas?.[k], activo = a.activo === true;
    if (!info) return p;
    let nuevo = p;
    if (activo) {
      const w = a.pesos?.[k];
      if (!(a.ic90?.[0] > 0 && a.ic90[0] <= a.ic90[1]) || !Array.isArray(w) ||
          w.length !== 9 || !w.every(Number.isFinite)) return p;
      const vol = Math.sqrt(suma(r.map(x => x*x))/168+1e-14);
      const x = [1,3,12,48].map(n => {
        const ult = b.slice(-n), hi = Math.max(...ult.map(j=>j[2])), lo = Math.min(...ult.map(j=>j[3]));
        return hi > lo ? (2*fin[4]-hi-lo)/(hi-lo) : 0;
      });
      for (const n of [1,6,24]) x.push(Math.tanh(suma(r.slice(-n))/(Math.sqrt(n)*vol)));
      x.push(suma(r.slice(-12).map(Math.sign))/12,
        x[0]*Math.tanh(fin[5]/(suma(b.slice(-48).map(j=>j[5]))/48+1e-9)-1));
      const z = suma(x.map((v,i) => v*w[i]));
      if (!Number.isFinite(z)) return p;
      nuevo = (p+.5+Math.min(.12, Math.max(-.12,z)))/2;
    }
    prob.control_hora = {regimen:['bajista','lateral','alcista'][k], activo,
      alerta: info.alerta === true, n:info.n, aciertos:info.aciertos};
    return nuevo;
  }

  // Durante la primera vela de 5 min, la hora recién cerrada pierde peso gradualmente.
  function continuidadHora(velas, ahora) {
    if (!Number.isFinite(ahora) || velas.length < 170) return null;
    const actual = velas[velas.length-1], edad = ahora-actual[0];
    const ultima = velas[velas.length-2].slice();
    if (!(edad >= 0 && edad < 300000) || actual[0]-ultima[0] !== HOUR_MS) return null;
    ultima[2] = Math.max(ultima[2], actual[2]);
    ultima[3] = Math.min(ultima[3], actual[3]);
    ultima[4] = actual[4];
    return [velas.slice(0,-2).concat([ultima]), 1-edad/300000];
  }

  function aplicarModelo(prob, tf, h, velas1h, moneda='BTC', ahora=null) {
    const H = MODELO_PLAZO[`${tf}|${h}`];
    let p = H === undefined ? null : probModelo(H, velas1h, moneda);
    if (p === null) return prob;
    const m = modeloActual(moneda)[H];
    if (H === 1) {
      p = adaptarHora(p, velas1h, m.adaptativo, prob);
      if ((moneda==='BTC' || moneda==='SOL') && m.factor_oos !== undefined) {
        const puente = continuidadHora(velas1h, ahora);
        if (puente) {
          const [anteriores, peso] = puente, previa = probModelo(1, anteriores, moneda);
          if (previa !== null) {
            const control = {};
            p += peso*(adaptarHora(previa, anteriores, m.adaptativo, control)-p);
            if (control.control_hora?.alerta) prob.control_hora = control.control_hora;
          }
        }
      }
    }
    prob.sube_casos = prob.sube;
    prob.sube = rnd(p * 100, 1); prob.baja = rnd(100 - p * 100, 1); prob.base = rnd(m.normal, 1);
    prob.fuente_sube = 'modelo'; prob.modelo_ventaja = rnd(m.ventaja, 2);
    prob.sin_ventaja = prob.sin_ventaja_vivo ?? false;
    const candidato = precioModelo(velas1h[velas1h.length-1][4], prob.sube, prob.min_crudo, prob.max_crudo);
    if (moneda==='BTC' && candidato !== null && prob.mediana != null) {
      prob.precio_modelo = candidato;
      actualizarTrack();
      const prueba = trackInfo[`${tf}|${h}`]?.precio_v1;
      const edad = prob.t_hasta - H * HOUR_MS - prueba?.hasta;
      if (!prob.sin_ventaja && prueba?.usar === true && prueba.n >= 100 && edad >= 0 && edad <= 86400000) prob.precio_estimado = candidato;
    }
    if (H===1 && m.factor_oos!==undefined && !prob.sin_ventaja && prob.precio_estimado==null && prob.mediana!=null) {
      const estimado=cierreCuantil(velas1h,prob.sube);
      if (estimado!==null) prob.precio_estimado=rp(estimado);
    }
    prob.modelo_umbral = rnd(m.u10 * 100, 2);
    prob.veredicto = prob.sin_ventaja || Math.abs(p - 0.5) < m.u10 ? 'Casi moneda' : p > 0.5 ? 'Sesgo alcista' : 'Sesgo bajista';
    return prob;
  }

  /** Todo lo que se puede decir de las proximas h velas a partir de las situaciones parecidas (ya con lo aprendido). */
  function horizonStats(tf, s, h, price, fit) {
    const sample = fit.sample, f = fit.factor;
    const F = volFactor(s, h);
    const o = outcomes(s.closes, sample, h, F), b = outcomes(s.closes, s.base, h);
    // la probabilidad de subir la da el equipo que aprende; sin historia suficiente, los casos parecidos
    const up = fit.p_sube !== null && fit.p_sube !== undefined ? fit.p_sube * 100 : f === 1 ? o.up : Apr.ajustar(o.up / 100, f) * 100;
    // contra la tasa normal moderada igual que la prediccion: si aprendio que no hay ventaja (confianza 0), es moneda
    const baseAj = Apr.ajustar(b.up / 100, f) * 100, edge = up - baseAj;
    const margin = margenWilson(o.up / 100, o.n, h) * f;
    const L = fit.learn || {}, ft = L.factor_primero ?? f;
    let sinVentaja = !ventajaMedida(L, 'cierre', h);
    const sinToque = !ventajaMedida(L, 'toque', h);
    const whenMs = s.bars[s.bars.length - 1][0] + (h + 1) * s.tfMs;
    const when = fmtLocal(whenMs);
    const [tg, close0] = targets(s.bars, sample, price, h, when, ft, L.distancia === undefined ? null : L.distancia, fit.p_primero === undefined ? null : fit.p_primero, F);
    // toca y primero con lo medido en vivo (track.json mide solo BTC)
    const close = close0 && s.mon === 'BTC' ? aplicarTocaVivo(tf, h, close0) : close0 ? aplicarTocaVivo(tf, h, close0, {}) : null;
    const cal = calibracion(s, fit.receta, h), k = cal.k;
    const rango = rango80(tf, h, o, k, price);
    // track.json mide solo BTC: en las demas monedas no hay medicion en vivo (ni cobertura, ni ventaja, ni sin_ventaja por vivo)
    const [vivo, sinVivo] = s.mon === 'BTC' ? vivoFila(tf, h, rango.ajuste_vivo !== null)
      : [{ cobertura_vivo: null, cobertura_n: null, ventaja_vivo: null, ventaja_vivo_n: null }, false];
    if (rango.min === null) { vivo.cobertura_vivo = null; vivo.cobertura_n = null; }     // sin casos no hay rango que cubrir
    // ni a la tasa normal le gano en vivo (con casos de sobra): tampoco es una ventaja
    sinVentaja = sinVentaja || sinVivo;
    const verdict = !o.n || sinVentaja || (up - 50) * edge <= 0 || Math.abs(edge) < Math.max(3, margin) ? 'Casi moneda' : edge > 0 ? 'Sesgo alcista' : 'Sesgo bajista';
    return [{
      tf, horizonte: label(h * s.tfMin), velas: h, sube: rnd(up, 1), baja: rnd(100 - up, 1), base: rnd(baseAj, 1), base_cruda: rnd(b.up, 1),
      sube_crudo: rnd(o.up, 1), receta: fit.receta, factor: f,
      sin_ventaja_toque: sinToque, factor_primero: ft, sin_ventaja_vivo: sinVivo,
      veredicto: verdict, sin_ventaja: sinVentaja, n: o.n, dias: s.days, hora: when, t_hasta: whenMs, margen: rnd(margin, 1), pocos_casos: o.n < 100,
      ...rango, ...vivo,
      rango_k: rnd(k, 2), rango_cobertura: cal.cobertura === null ? null : rnd(cal.cobertura, 1), rango_casos: cal.casos, ...(close || NO_CLOSE),
    }, tg];
  }

  // liquidaciones reales de OKX (como liq_reales de analisis_btc.py): contexto y barridas, sin peso en las probabilidades
  const BARRIDA_USD = 2000000;
  function liqReales(det, now) {
    const suma = (lado, mins) => det.reduce((a, [t, s, u]) => a + (s === lado && t >= now - mins * 60000 ? u : 0), 0);
    const l60 = suma('long', 60), s60 = suma('short', 60), l15 = suma('long', 15), s15 = suma('short', 15);
    const barrida = l15 >= BARRIDA_USD && l15 > 3 * s15 ? 'longs' : s15 >= BARRIDA_USD && s15 > 3 * l15 ? 'shorts' : null;
    const m = (x) => ar(x / 1e6, x < 1e7 ? 1 : 0);
    const det_ = barrida ? `Barrida de ${barrida}: ${m(barrida === 'longs' ? l15 : s15)} M USD liquidados en 15 min solo en OKX. Suele pasar en movimientos bruscos y a veces marca el final del tirón.`
      : l60 > 2 * s60 && l60 > 2e5 ? 'Más longs liquidados: el precio barrió stops abajo' : s60 > 2 * l60 && s60 > 2e5 ? 'Más shorts liquidados: el precio barrió stops arriba' : 'Sin barridas';
    return { tabla: 'contexto', clave: 'liq_reales', titulo: 'Liquidaciones reales 1 h (OKX)', valor: `longs ${m(l60)} M · shorts ${m(s60)} M USD`, senal: 'neutral', detalle: det_,
      longs_1h: rnd(l60), shorts_1h: rnd(s60), longs_15m: rnd(l15), shorts_15m: rnd(s15), barrida };
  }
  // perpetuo contra spot (como base_perp de analisis_btc.py): contexto, sin peso en las probabilidades
  const BASE_ALTA = 0.05, BASE_BAJA = -0.07;
  function basePerp(mark, index, fuente) {
    const b = (mark / index - 1) * 100;
    const [sig, det] = b >= BASE_ALTA ? ['bajista', 'Perpetuo caro contra el spot: compras apalancadas, calentamiento']
      : b <= BASE_BAJA ? ['alcista', 'Perpetuo con descuento: ventas apalancadas o coberturas, miedo'] : ['neutral', 'Perpetuo y spot parejos'];
    return { tabla: 'contexto', clave: 'base_perp', titulo: `Perpetuo vs spot (${fuente})`, valor: arp(b, 3), senal: sig,
      detalle: `${det}. Es contexto: no entra en las probabilidades.`, base: rnd(b, 4) };
  }

  // ---------- opciones de BTC (Deribit; como opciones() de analisis_btc.py): contexto ----------
  const MESES_EN = Object.fromEntries('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ').map((m, i) => [m, i]));
  function vence(nombre) {          // BTC-13NOV26-83000-P -> [ms del vencimiento (08:00 UTC), strike, 'C' o 'P']
    const p = String(nombre).split('-');
    if (p.length !== 4) return null;
    const d = p[1], dia = parseInt(d.slice(0, -5), 10), mes = MESES_EN[d.slice(-5, -2)], anio = 2000 + parseInt(d.slice(-2), 10), k = parseFloat(p[2]);
    if (Number.isNaN(dia) || mes === undefined || Number.isNaN(anio) || Number.isNaN(k)) return null;
    return [Date.UTC(anio, mes, dia, 8), k, p[3]];
  }
  const DVOL_K = 0.72, DVOL_Z = 1.2816, DVOL_VIEJO_MS = 6 * 3600000;
  // ultimo DVOL [[ms, valor]] si no tiene mas de 6 h; si falta o esta viejo, null. Igual en analisis_btc.py
  function dvolVigente(dvol, ahoraMs) {
    if (!dvol || !dvol.length) return null;
    const u = dvol.reduce((a, b) => (b[0] > a[0] ? b : a));
    return u[1] && ahoraMs - u[0] <= DVOL_VIEJO_MS ? u[1] : null;
  }
  // Rango del 80% de "1 día" mezclado con el que implica el DVOL (opciones de Deribit): media geometrica de los limites de la
  // app y de precio * exp(±1,2816 * k * DVOL/100 * raiz(1/365)), k = 0,72. Medido (medir_rangos_dvol.py, BTC 2021-03..2026-11,
  // k ajustado en 2021-03..2023-12): en 2024-01..2026-11 cobertura 77,4% (meta 80%) y puntaje de intervalo 8,93 contra 9,24 de
  // la app sola; z pareado +6,6 y +6,3 en los dos tramos. En 1 semana y 1 mes no ganaba: no se usa. Sin DVOL vigente, igual.
  function mezclaDvolDia(lo, hi, precio, dvol) {
    if (lo === null || lo === undefined || hi === null || hi === undefined || !dvol || lo <= 0 || hi <= 0) return [lo, hi];
    const s = DVOL_Z * DVOL_K * dvol / 100 * Math.sqrt(1 / 365);
    return [rp(Math.sqrt(lo * precio * Math.exp(-s))), rp(Math.sqrt(hi * precio * Math.exp(s)))];
  }
  function opciones(libro, dvol, precio, ahoraMs) {
    const rows = [];
    const add = (key, title, value, detail, num = {}) => rows.push({ tabla: 'contexto', clave: key, titulo: title, valor: value, senal: 'neutral', detalle: detail, ...num });
    const dv = dvol.slice().sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    if (dv.length >= 25) {
      const ahora = dv[dv.length - 1], antes = dv[dv.length - 25], pc = (dv.filter((v) => v < ahora).length / dv.length) * 100;
      add('opciones_iv', 'Volatilidad implícita (DVOL)', `${ar(ahora, 1)} (24 h ${arp(ahora - antes, 1).replace('%', '')})`,
        `Lo que las opciones esperan que se mueva BTC: ≈ ±${ar(ahora / Math.sqrt(365), 1)}% por día. Más alta que el ${ar(pc)}% de los últimos 30 días. Alta: miedo o coberturas; baja: calma.`,
        { dvol: rnd(ahora, 2), dvol_24h: rnd(ahora - antes, 2), dvol_pct: rnd(pc, 1) });
    }
    const ops = [];
    libro.forEach((o) => {
      const v = vence(o.instrument_name || '');
      if (v && v[0] > ahoraMs && (o.open_interest || 0) > 0) ops.push([v[0], v[1], v[2], +o.open_interest, o.mark_iv]);
    });
    if (!ops.length || precio <= 0) return rows;
    const suma = (xs, tipo) => xs.reduce((a, x) => a + (x[2] === tipo ? x[3] : 0), 0);
    const oiC = suma(ops, 'C'), oiP = suma(ops, 'P');
    const viernes = [...new Set(ops.filter((x) => new Date(x[0]).getUTCDay() === 5).map((x) => x[0]))].sort((a, b) => a - b);
    if (viernes.length) {
      const vto = viernes[0], vs = ops.filter((x) => x[0] === vto), vc = suma(vs, 'C'), vp = suma(vs, 'P');
      const strikes = [...new Set(vs.map((x) => x[1]))].sort((a, b) => a - b);
      const dolorDe = (K) => vs.reduce((a, x) => a + x[3] * (x[2] === 'C' ? Math.max(0, K - x[1]) : Math.max(0, x[1] - K)), 0);
      let dolor = strikes[0], mejor = dolorDe(dolor);
      strikes.forEach((K) => { const v = dolorDe(K); if (v < mejor) { mejor = v; dolor = K; } });
      const cuando = fmtLocal(vto);
      if (oiC > 0) add('opciones_pc', 'Opciones: puts / calls', `${ar(oiP / oiC, 2)} (vence ${cuando.slice(0, 5)}: ${vc ? ar(vp / vc, 2) : '—'})`,
        'Contratos abiertos de puts por cada call. Más de 1: coberturas o apuestas a la baja; menos: apuestas a la suba.',
        { ratio: rnd(oiP / oiC, 3), ratio_vto: vc ? rnd(vp / vc, 3) : null });
      add('opciones_dolor', `Dolor máximo (vence ${cuando} h)`, `${ap(dolor)} (${arp(pct(dolor, precio), 1)})`,
        'El precio donde más opciones de ese viernes vencen sin valor. Cerca del vencimiento a veces atrae al precio.',
        { precio: dolor, vence: vto, distancia: rnd(pct(dolor, precio), 2) });
    }
    // sesgo: puts 5-15% abajo contra calls 5-15% arriba, en el primer vencimiento a 7 dias o mas
    const lejos = [...new Set(ops.filter((x) => x[0] - ahoraMs >= 7 * DAY_MS).map((x) => x[0]))].sort((a, b) => a - b);
    if (lejos.length) {
      const vs = ops.filter((x) => x[0] === lejos[0] && x[4]);
      const ivp = vs.filter((x) => x[2] === 'P' && x[1] >= 0.85 * precio && x[1] <= 0.95 * precio).map((x) => x[4]);
      const ivc = vs.filter((x) => x[2] === 'C' && x[1] >= 1.05 * precio && x[1] <= 1.15 * precio).map((x) => x[4]);
      if (ivp.length && ivc.length) {
        const sk = ivp.reduce((a, x) => a + x, 0) / ivp.length - ivc.reduce((a, x) => a + x, 0) / ivc.length;
        add('opciones_sesgo', 'Opciones: puts vs calls (IV)', `${sk > 0 ? '+' : ''}${ar(sk, 1)} puntos`,
          'Volatilidad implícita de los puts 5-15% abajo menos la de los calls 5-15% arriba (vencimiento a 7 días o más). Positivo: pagan más por protegerse de una baja.',
          { sesgo: rnd(sk, 2) });
      }
    }
    return rows;
  }

  // ---------- contexto actual (como analisis_btc.py; en el navegador las fuentes son Bybit, Bitget y Binance) ----------
  /** Cuentas de las ultimas semanas: [texto, senal, posicion %] (igual que cuentas_lectura en Python: ahi esta lo medido). */
  function cuentasLectura(ls) {
    const now = ls[ls.length - 1], pos = rnd((100 * ls.filter((x) => x <= now).length) / ls.length, 1);
    if (ls.length >= 200 && pos >= 90) return [`Más compradas que el ${ar(pos)}% de las últimas semanas: medido, las 4 h y el día siguientes siguió subiendo 53–55%`, 'alcista', pos];
    if (now > 2) return ['Mayoría long', 'neutral', pos];
    if (now < 0.9) return ['Mayoría short', 'neutral', pos];
    return ['Posicionamiento parejo', 'neutral', pos];
  }
  function context(raw, h1) {
    const rows = [];
    const add = (key, title, value, signal, detail, num = {}) => rows.push({ tabla: 'contexto', clave: key, titulo: title, valor: value, senal: signal, detalle: detail, ...num });
    const closes1h = h1.map((b) => b[4]);
    if (raw.oi) {   // open interest en monedas: se pasa a USD con el cierre de cada hora
      const closeAt = new Map(h1.map((b) => [b[0] + HOUR_MS, b[4]]));
      const oi = raw.oi.filter((x) => closeAt.has(x[0])).map((x) => x[1] * closeAt.get(x[0]));
      if (oi.length > 25) {
        [1, 4, 24].forEach((hrs) => {
          const dOi = pct(oi[oi.length - 1], oi[oi.length - 1 - hrs]);
          const dPx = pct(closes1h[closes1h.length - 1], closes1h[closes1h.length - 1 - hrs]);
          let why, sig;
          // medido (medir_nuevo.py; como en Python): entrar largos o cortos no anticipa nada; cerrar largos en 4 h, si
          if (Math.abs(dOi) < 0.5) [why, sig] = ['Posicionamiento estable', 'neutral'];
          else if (dPx >= 0) [why, sig] = [dOi > 0 ? 'Entran longs nuevos' : 'Cierran shorts: suba sin dinero nuevo', 'neutral'];
          else if (dOi > 0) [why, sig] = ['Entran shorts nuevos', 'neutral'];
          else if (hrs === 4 && dOi <= -1) [why, sig] = ['Cierran o liquidan longs: la hora siguiente suele rebotar (medido: 52–54%)', 'alcista'];
          else [why, sig] = ['Cierran o liquidan longs: baja por descarga', 'neutral'];
          add(`oi_${hrs}h`, `Open interest ${hrs} h`, `${arp(dOi)} con precio ${arp(dPx)}`, sig, why, { d_oi: rnd(dOi, 2), d_px: rnd(dPx, 2) });
        });
      }
    }
    if (raw.taker && raw.taker.length) {
      const last = raw.taker[raw.taker.length - 1];
      const buy = raw.taker.reduce((s, x) => s + x.buy, 0), sell = raw.taker.reduce((s, x) => s + x.sell, 0);
      [['1 h', last.buy / last.sell], ['4 h', buy / sell]].forEach(([name, r]) => {
        const sig = r > 1.1 ? 'alcista' : r < 0.9 ? 'bajista' : 'neutral';
        add(`flujo_${name}`, `Compras vs ventas a mercado ${name}`, ar(r, 2), sig,
          sig === 'alcista' ? 'Dominan los compradores agresivos' : sig === 'bajista' ? 'Dominan los vendedores agresivos' : 'Flujo equilibrado', { ratio: rnd(r, 3) });
      });
    }
    if (raw.ls && raw.ls.length) {
      const nowLs = raw.ls[raw.ls.length - 1], prevLs = raw.ls[Math.max(0, raw.ls.length - 25)];
      const [crowd, sig, pos] = cuentasLectura(raw.ls);
      const top = raw.top == null || Number.isNaN(raw.top) ? '' : `, top traders ${ar(raw.top, 2)}`;
      add('long_short', 'Cuentas long / short', `${ar(nowLs, 2)} (24 h antes ${ar(prevLs, 2)}${top})`, sig, crowd, { pct: pos });
    }
    if (raw.base) rows.push(basePerp(raw.base.mark, raw.base.index, 'Bybit'));
    if (raw.liq) rows.push(liqReales(raw.liq, raw.liqT));
    if (raw.funding == null || Number.isNaN(raw.funding)) return [rows, null];
    const fr = raw.funding, f7 = raw.funding7 == null || Number.isNaN(raw.funding7) ? null : raw.funding7;
    add('funding', `Funding ${raw.fundingFuente || 'BingX'}`, arp(fr * 100, 4) + ' cada 8 h' + (f7 === null ? '' : ` (7 días ${arp(f7 * 100, 4)})`), fr > 0.0003 ? 'bajista' : fr < 0 ? 'alcista' : 'neutral',
      fr > 0.0003 ? 'Longs pagando caro: euforia' : fr < 0 ? 'Shorts pagan: miedo' : 'Normal', f7 === null ? {} : { f7 });
    return [rows, fr];
  }

  const BOOK_BAND = 0.001;     // +/-0.1%: el rango que cubren todos los libros publicos
  const WALL_BIN = 25;         // USD por escalon al buscar muros

  /** Ordenes limite esperando en los libros: desequilibrio por exchange y libros sumados para buscar muros. */
  function books(raw) {
    const per = [], mergedBids = new Map(), mergedAsks = new Map(), rows = [];
    raw.forEach(({ name, bids, asks }) => {
      if (!bids.length || !asks.length) return;
      const mid = (bids[0][0] + asks[0][0]) / 2;
      const b = bids.filter(([p]) => p >= mid * (1 - BOOK_BAND)).reduce((s, [, q]) => s + q, 0);
      const a = asks.filter(([p]) => p <= mid * (1 + BOOK_BAND)).reduce((s, [, q]) => s + q, 0);
      const wallB = bids.reduce((m, x) => (x[1] > m[1] ? x : m)), wallA = asks.reduce((m, x) => (x[1] > m[1] ? x : m));
      rows.push({ tabla: 'libro', exchange: name, compras: rnd(b, 2), ventas: rnd(a, 2), desequilibrio: b + a ? rnd(((b - a) / (b + a)) * 100, 1) : 0,
        muro_compra: wallB[0], muro_compra_btc: rnd(wallB[1], 2), muro_venta: wallA[0], muro_venta_btc: rnd(wallA[1], 2), en_total: true });
      per.push([b, a]);
      [[mergedBids, bids], [mergedAsks, asks]].forEach(([side, src]) => src.forEach(([p, q]) => {
        const k = roundEven(p / WALL_BIN) * WALL_BIN;
        side.set(k, (side.get(k) || 0) + q);
      }));
    });
    return [rows, per, mergedBids, mergedAsks];
  }

  /**
   * Liquidaciones pendientes con el mismo modelo y los mismos datos que el mapa de calor (Ind.liqPerfil; como
   * liquidation_map_bybit en Python): raw es lo de api/liquidaciones (velas, open interest de cada exchange y parte larga
   * de las cuentas). Sin esa funcion (una version vieja guardada), el open interest de Bybit en monedas y su ratio.
   */
  function liquidationMap(raw, h1, price) {
    if (raw.velas && raw.oi && !Array.isArray(raw.oi)) {
      const ois = Object.values(raw.oi);
      return Ind.liqPerfil(raw.velas.map((b) => b.slice(0, 5)), ois, Object.values(raw.ls || {}), HOUR_MS, 5 * 864e5, price, 0.12, 0.0025, Ind.LIQ_NIVELES, Ind.LIQ_MANT, Ind.liqEscala(ois, raw.oiAhora));
    }
    const bars = h1.slice(-736), cierre = new Map(bars.map((b) => [b[0], b[4]]));
    const precioDe = (t) => cierre.get(t) || cierre.get(t - HOUR_MS);
    const oi = (raw.oi || []).filter((x) => precioDe(x[0])).map((x) => [x[0], x[1] * precioDe(x[0])]);
    const ls = (raw.ls || []).map(([t, r]) => [t, r / (1 + r)]);
    return Ind.liqPerfil(bars.map((b) => b.slice(0, 5)), [oi], [ls], HOUR_MS, 5 * 864e5, price);
  }

  /** Vela en curso de cualquier temporalidad, armada con las velas de 5m desde que abrio. */
  function formingFrom5m(closed5m, live5m, tf, lastClosedT) {
    const start = lastClosedT + TF_MS[tf];
    const parts = closed5m.filter((c) => c[0] >= start);
    if (live5m && live5m[0] >= start) parts.push(live5m);
    if (!parts.length) return null;
    return [start, parts[0][1], Math.max(...parts.map((c) => c[2])), Math.min(...parts.map((c) => c[3])), parts[parts.length - 1][4], parts.reduce((s, c) => s + c[5], 0)];
  }

  const NO_LINES = { l1_t: null, l1_p: null, l1_m: null, l1_nombre: null, l2_t: null, l2_p: null, l2_m: null, l2_nombre: null };
  [1, 2, 3, 4, 5].forEach((k) => ['t', 'p', 'nombre'].forEach((f) => { NO_LINES[`pt${k}_${f}`] = null; }));

  /** Patron de velas en las ultimas dos velas (con su historial de aciertos) y figura del grafico vigente. */
  // Velas semanales y mensuales armadas con las diarias (como velas_largas / analisis_largo de analisis_btc.py).
  // Llevan grafico, indicadores, giros, Elliott, FVG, patrones y divergencias; no prediccion (pocas velas para repasarla).
  const TF_LARGOS = { '1w': 7 * 1440, '1M': 30 * 1440 };
  function inicioLargo(t, tf) {
    const k = Math.floor(t / 86400000);
    if (tf === '1w') return (k - ((k + 3) % 7)) * 86400000;
    const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  }
  function velasLargas(d1, tf, ultimaEnCurso = false) {
    let grupos = [];
    d1.forEach((b) => {
      const k = inicioLargo(b[0], tf), g = grupos[grupos.length - 1];
      if (g && g[0] === k) { g[2] = Math.max(g[2], b[2]); g[3] = Math.min(g[3], b[3]); g[4] = b[4]; g[5] += b[5]; }
      else grupos.push([k, b[1], b[2], b[3], b[4], b[5], b[0]]);
    });
    if (grupos.length && grupos[0][6] > grupos[0][0]) grupos = grupos.slice(1);
    if (!grupos.length) return [[], false];
    const ult = grupos[grupos.length - 1][0], sig = inicioLargo(ult + (tf === '1M' ? 32 : 7) * 86400000, tf);
    return [grupos.map((g) => g.slice(0, 6)), ultimaEnCurso || sig > d1[d1.length - 1][0] + 86400000];
  }
  // calificar solo mira la ultima vela: con las ultimas 2.000 alcanza (la media de 200 ya olvido el arranque) y en 5m-1h
  // (8.640 velas) tarda 4 veces menos. Las curvas vuelven con el largo de bars (como calificar_ultimas de Python)
  const CALIF_VELAS = 2000;
  function calificarUltimas(bars) {
    if (bars.length <= CALIF_VELAS) return Ind.calificar(bars);
    const off = bars.length - CALIF_VELAS, [rows, summary, overlays] = Ind.calificar(bars.slice(off)), ov = {};
    // el OBV es acumulado: su valor (no su señal) depende de desde donde se suma; va el de toda la historia
    const ob = Ind.obv(bars.map((b) => b[4]), bars.map((b) => b[5]));
    rows.forEach((r) => { if (r.indicador === 'OBV') r.valor = rnd(ob[ob.length - 1], 2); });
    Object.entries(overlays).forEach(([k, v]) => { ov[k] = new Array(off).fill(null).concat(v); });
    return [rows, summary, ov];
  }
  function analisisLargo(d1, tf, price, ultimaEnCurso = false) {
    const [bars, partial] = velasLargas(d1, tf, ultimaEnCurso);
    if (bars.length < 30) return [];
    const tfMin = TF_LARGOS[tf], closes = bars.map((b) => b[4]);
    const [indRows, summary, overlays] = Ind.calificar(bars);
    const e20 = Ind.ema(closes, 20), e50 = Ind.ema(closes, 50), e200 = Ind.ema(closes, 200);
    const rsi = Ind.rsi(closes), [ml, ms, mh] = Ind.macd(closes), i = bars.length - 1;
    const reg = Apr.regimenes(bars, e200), pivots = Ind.zigzag(bars);
    const [waveLabels, waveDesc, waveTarget, waveNow, waveShort] = Ind.elliott(pivots, bars);
    const cross = [i, i - 1].map((k) => (mh[k] > 0 && mh[k - 1] <= 0 ? 'alcista' : mh[k] < 0 && mh[k - 1] >= 0 ? 'bajista' : null)).find((x) => x) || null;
    const rows = [{ tabla: 'marco', tf, tendencia: trendWord(closes[i], e20[i], e50[i], e200[i]), ...summary, macd_cruce: cross, ema50: rp(e50[i]),
      ema200: bars.length >= 200 ? rp(e200[i]) : null, similares: 0, criterio: '', elliott: waveDesc, elliott_objetivo: rp(waveTarget), elliott_curso: waveNow,
      elliott_corto: waveShort, regimen: reg[i] === null ? null : Apr.REGIMENES[reg[i]], velas: bars.length, sin_prediccion: true }];
    indRows.forEach((r) => rows.push({ tabla: 'indicador', tf, ...r }));
    const tail = pivots.slice(-10), offset = tail.length - waveLabels.length;
    tail.forEach(([kind, k, p], n) => rows.push({ tabla: 'giro', tf, t: bars[k][0], precio: rp(p), tipo: kind, onda: n >= offset ? waveLabels[n - offset] : '', en_curso: n === tail.length - 1 }));
    Ind.fvg(bars).forEach((z) => rows.push({ tabla: 'fvg', tf, tipo: z.tipo, t: z.t, bajo: rp(z.bajo), alto: rp(z.alto) }));
    ictFilas(tf, bars, tfMin).forEach((r) => rows.push(r));
    patterns(tf, bars, pivots, e20, 3, tfMin, partial).forEach((r) => rows.push(r));
    Ind.divergencias(bars, pivots).forEach((d) => rows.push({ tabla: 'divergencia', tf, ...d, p1: rp(d.p1), p2: rp(d.p2) }));
    for (let k = Math.max(0, i - CHART_BARS + 1); k <= i; k++) {
      const [t, o, h, l, c, v] = bars[k];
      rows.push({ tabla: 'vela', tf, t, o, h, l, c, v: rnd(v, 2), en_curso: partial && k === i,
        ema20: rp(overlays.ema20[k]), ema50: rp(overlays.ema50[k]), ema200: k >= 199 ? rp(e200[k]) : null, bb_up: rp(overlays.bb_up[k]), bb_lo: rp(overlays.bb_lo[k]),
        rsi: rnd(rsi[k], 1), macd: rnd(ml[k], decPrecio(price) + 1), macd_senal: rnd(ms[k], decPrecio(price) + 1), macd_hist: rnd(mh[k], decPrecio(price) + 1) });
    }
    return rows;
  }
  const ICT_HORIZONTE = 6;
  /** Order blocks, breakers, IFVG, barridas y Power of Three de esta temporalidad, con lo medido (igual que ict_filas en Python). */
  function ictFilas(tf, bars, tfMin) {
    const [zs, st] = Ind.ict(bars, Ind.atrDe(bars), tfMin, ICT_HORIZONTE);
    const plazo = label(ICT_HORIZONTE * tfMin);
    return zs.map((z) => {
      const [n, ok] = st[z.tipo] || [0, 0];
      return { tabla: 'ict', tf, tipo: z.tipo, nombre: Ind.ICT_NOMBRE[z.tipo], sesgo: z.sesgo, t: z.t, t_rompe: z.t_rompe, bajo: rp(z.bajo), alto: rp(z.alto),
        casos: n, exito: n ? Math.floor(ok * 100 / n + 0.5) : null, plazo, descripcion: Ind.ictDescripcion(z, st, ICT_HORIZONTE, plazo) };
    });
  }
  function patterns(tf, bars, pivots, e20, horizon, tfMin, partial) {
    const o = bars.map((b) => b[1]), h = bars.map((b) => b[2]), l = bars.map((b) => b[3]), c = bars.map((b) => b[4]);
    const atr = Ind.atrDe(bars);
    const i = bars.length - 1;
    const rows = [];
    const cerradas = partial ? bars.slice(0,-1) : bars, fin = cerradas.length;
    let stats;
    for (const k of [i, i - 1]) {
      const found = Ind.patronesVelas(o, h, l, c, atr, e20, k);
      if (!found.length) continue;
      const [name, bias] = found[0];
      if (!stats) stats = Ind.estadisticaVelas(o, h, l, c.slice(0,fin), atr, e20, horizon);
      const [n, ok] = stats[name] || [0, 0];
      const rate = n >= 20 ? rnd((ok / n) * 100, 1) : null;
      let desc;
      if (bias === 'neutral') desc = 'Indecisión: compradores y vendedores quedaron parejos en esa vela.';
      else if (rate === null) desc = `Muestra insuficiente (${n} de 20 casos sin solapamiento).`;
      else desc = `Después de este patrón, BTC fue hacia ${bias === 'alcista' ? 'arriba' : 'abajo'} en ${ar(rate)}% de ${n} casos sin solapamiento (${label(horizon * tfMin)} después).`;
      if (partial && k === i) desc = 'Provisional hasta el cierre. ' + desc;
      rows.push({ tabla: 'patron', tf, clase: 'vela', nombre: name, sesgo: bias, t: bars[k][0],
        estado: k === i ? (partial ? 'vela en curso' : 'última vela') : 'vela anterior', objetivo: null, exito: rate, casos: n,
        plazo: label(horizon * tfMin), descripcion: desc, ...NO_LINES });
      if (!partial) break;
    }
    if (fin < 15) return rows;
    const giros = partial ? Ind.zigzag(cerradas) : pivots;
    [Ind.figuraEscalas(cerradas, giros, atr[fin-1]), Ind.wyckoff(cerradas, giros, atr[fin-1])].forEach((g) => {
      if (!g) return;
      const lines = { ...NO_LINES };
      g.lineas.slice(0, 2).forEach((ln, n) => Object.assign(lines, { [`l${n + 1}_t`]: ln[0], [`l${n + 1}_p`]: rp(ln[1]), [`l${n + 1}_m`]: ln[2], [`l${n + 1}_nombre`]: ln[3] }));
      g.puntos.slice(0, 5).forEach((pt, n) => Object.assign(lines, { [`pt${n + 1}_t`]: pt[0], [`pt${n + 1}_p`]: rp(pt[1]), [`pt${n + 1}_nombre`]: pt[2] }));
      rows.push({ tabla: 'patron', tf, clase: 'grafico', nombre: g.nombre, sesgo: g.sesgo, t: cerradas[fin-1][0], escalas: g.escalas ?? null, escala_atr: g.escala_atr ?? null, estado: g.estado, objetivo: g.objetivo,
        exito: null, casos: null, plazo: null, descripcion: g.descripcion, ...lines });
    });
    return rows;
  }

  // plazo: [temporalidad con mas casos para ese plazo, velas, temporalidades cuyas senales pesan,
  //         datos del momento que pesan, vela que confirma o invalida]
  const PLAZOS = [
    ['5 min', '5m', 1, ['5m'], ['libros', 'flujo_1 h'], '5 min'],
    ['15 min', '5m', 3, ['5m', '15m'], ['libros', 'flujo_1 h'], '5 min'],
    ['1 hora', '5m', 12, ['15m', '1h'], ['flujo_1 h', 'flujo_4 h', 'oi_1h', 'oi_4h'], '15 min'],
    ['4 horas', '30m', 8, ['1h', '4h'], ['flujo_4 h', 'oi_24h', 'long_short'], '1 hora'],
    ['1 día', '4h', 6, ['4h', '1d'], ['oi_24h', 'long_short', 'funding'], '4 horas'],
    ['1 semana', '1d', 7, ['1d', '1w'], [], '1 día'],      // plazos largos: como en Python
    ['1 mes', '1d', 30, ['1w', '1M'], [], '1 semana'],
  ];
  // Fibonacci del swing de 90 dias en 4 h (como analisis_btc.py: el unico que mostro ventaja) y su rebote medido
  const FIB_REBOTE = { 0.236: 58, 0.382: 59, 0.5: 59, 0.618: 42, 0.786: 62 };
  function fibonacci(h4, velas = 540) {
    const w = h4.slice(-velas);
    if (w.length < 100) return [];
    const hs = w.map((b) => b[2]), ls = w.map((b) => b[3]), hi = Math.max(...hs), lo = Math.min(...ls);
    const sube = hs.indexOf(hi) > ls.indexOf(lo);
    return Object.keys(FIB_REBOTE).map(Number).sort((a, b) => a - b).map((f) => [f, sube ? hi - (hi - lo) * f : lo + (hi - lo) * f]);
  }
  /** Los dos extremos del swing (como fib_tramo de analisis_btc.py): inicio (nivel 1) y fin (nivel 0). */
  function fibTramo(h4, velas = 540) {
    const w = h4.slice(-velas);
    if (w.length < 100) return null;
    const hs = w.map((b) => b[2]), ls = w.map((b) => b[3]), ih = hs.indexOf(Math.max(...hs)), il = ls.indexOf(Math.min(...ls));
    const [a, b] = ih > il ? [[w[il][0], w[il][3]], [w[ih][0], w[ih][2]]] : [[w[ih][0], w[ih][2]], [w[il][0], w[il][3]]];
    return { t_inicio: a[0], p_inicio: a[1], t_fin: b[0], p_fin: b[1] };
  }
  // (plazo|temporalidad) -> [sobrecompra, sobreventa]: medir_rsi.py (igual que RSI_MEDIDO en Python)
  const DIV_MEDIDO = [];     // plazo|temporalidad donde la divergencia cuenta: medir_estructura.py
  const RSI_MEDIDO = { '1 hora|15m': ['revierte', 'revierte'], '1 hora|1h': ['revierte', 'revierte'], '4 horas|1h': [null, 'revierte'], '1 semana|1d': ['sigue', 'revierte'] };
  const CTX_MEDIDO = ['oi_1h', 'oi_4h', 'oi_24h', 'long_short'];
  const SHORT_CTX = { 'flujo_1 h': 'Compras a mercado 1 h', 'flujo_4 h': 'Compras a mercado 4 h', oi_1h: 'Open interest 1 h',
    oi_4h: 'Open interest 4 h', oi_24h: 'Open interest 24 h', long_short: 'Long/short', libros: 'Libros de órdenes', funding: 'Funding' };

  // cuando 15 min, 1 hora y 4 horas van para el mismo lado (como coinciden de analisis_btc.py; medido 2023-2026)
  const COINCIDEN = { si: 54.0, no: 51.5 };
  function coinciden(rows) {
    const p = {}; rows.forEach((r) => { if (r.tabla === 'plazo') p[r.plazo] = r.sube; });
    const xs = ['15 min', '1 hora', '4 horas'].map((k) => p[k]);
    if (xs.some((x) => x === null || x === undefined)) return null;
    return xs.every((x) => x > 50) ? 'alcista' : xs.every((x) => x < 50) ? 'bajista' : null;
  }

  /** La conclusion de un plazo en pocas palabras: prediccion, hasta 4 razones de cada lado, niveles e invalidacion. */
  function explain(rows, price, spec) {
    const [name, , , , ctxKeys, candle] = spec;
    const get = (t, kw = {}) => rows.filter((r) => r.tabla === t && Object.entries(kw).every(([k, v]) => r[k] === v));
    const main = get('plazo', { plazo: name })[0];
    const hh = main.hora.slice(-5);
    const sigTfs = spec[3].filter((tf) => get('marco', { tf }).length);   // semanal o mensual pueden faltar: el diario siempre esta
    if (!sigTfs.length) sigTfs.push('1d');
    const signals = [];      // [prioridad, sesgo, texto corto]
    sigTfs.forEach((tf, n) => {
      const m = get('marco', { tf })[0];
      if (Math.abs(m.rating) > 0.1) {   // en 4 h o menos, para el lado que cuenta central (medido: corrige); igual que en Python
        const al = m.rating > 0;
        if (!['1d', '1w', '1M'].includes(tf)) signals.push([[2, 3][n], al ? 'bajista' : 'alcista', `Indicadores de ${TF_TXT[tf]}: ${m.rating_txt.toLowerCase()}, ${al ? 'suele corregir' : 'suele rebotar'} (medido)`]);
      }
    });
    // RSI y MACD de cada temporalidad, como los mira un trader
    sigTfs.forEach((tf) => {   // RSI solo donde se midio que anticipa (RSI_MEDIDO, como en Python); el MACD, en el diario o mas
      const m = get('marco', { tf })[0];
      const [sc, sv] = RSI_MEDIDO[`${name}|${tf}`] || [null, null];
      if (sc === 'revierte' && m.rsi >= 70) signals.push([4, 'bajista', `Posible reversión a la baja: RSI de ${TF_TXT[tf]} en sobrecompra (${ar(m.rsi)})`]);
      else if (sc === 'sigue' && m.rsi >= 70) signals.push([4, 'alcista', `RSI de ${TF_TXT[tf]} en sobrecompra (${ar(m.rsi)}): la semana siguiente suele seguir (medido)`]);
      else if (sv === 'revierte' && m.rsi <= 30) signals.push([4, 'alcista', `Posible rebote: RSI de ${TF_TXT[tf]} en sobreventa (${ar(m.rsi)})`]);
    });
    // figuras, Wyckoff, patrones de velas, Elliott y cruce del MACD: medidos (medir_estructura.py), no anticipan a favor;
    // siguen en el grafico y en su seccion. Las divergencias, solo donde estuvieron cerca (DIV_MEDIDO). Igual que en Python
    // figura del grafico diario: cuenta solo para el mes (medir_panel.py, 30 monedas: a 30 dias +3 a +5 puntos). Igual que en Python
    if (name === '1 mes') {
      const p = get('patron').find((x) => x.tf === '1d' && x.clase === 'grafico' && (x.sesgo === 'alcista' || x.sesgo === 'bajista'));
      if (p) signals.push([4, p.sesgo, `${p.nombre} en ${TF_TXT['1d']}${p.objetivo ? ` → ${ap(p.objetivo)}` : ''}`]);
    }
    const divs = new Map();
    get('divergencia').forEach((d) => {
      if (!sigTfs.includes(d.tf) || !DIV_MEDIDO.includes(`${name}|${d.tf}`)) return;
      const k = `${d.tf}|${d.tipo}`;
      if (!divs.has(k)) divs.set(k, [d.tf, d.tipo, []]);
      divs.get(k)[2].push(d.indicador);
    });
    divs.forEach(([tf, tipo, names]) => signals.push([3, tipo, `Divergencia ${tipo} en ${names.join(' y ')} (${TF_TXT[tf]})`]));
    get('contexto').forEach((c) => {
      if ((c.senal === 'alcista' || c.senal === 'bajista') && ctxKeys.includes(c.clave) && CTX_MEDIDO.includes(c.clave)) {   // solo el contexto medido
        signals.push([3, c.senal, `${SHORT_CTX[c.clave]}: ${lc1(c.detalle.split('.')[0].split(':')[0])}`]);
      }
    });
    if (main.veredicto !== 'Casi moneda') {
      signals.push([2, main.veredicto === 'Sesgo alcista' ? 'alcista' : 'bajista', `${main.fuente_sube === 'modelo' ? 'Modelo estadístico: cierra' : 'Casos parecidos: cerró'} arriba ${ar(main.sube)}% (normal ${ar(main.base)}%)`]);
    }
    if (sigTfs.includes('4h')) {   // tocando un Fibonacci de 90 dias que rebota mas que un nivel cualquiera
      const fz = get('nivel').filter((n) => n.fib && n.rebote >= 55 && Math.abs(n.distancia) <= 0.4);
      if (fz.length) {
        const n = fz.reduce((a, b) => (Math.abs(b.distancia) < Math.abs(a.distancia) ? b : a));
        signals.push([3, n.tipo === 'soporte' ? 'alcista' : 'bajista', `En el Fibonacci ${ar(n.fib * 100, 1)}% de 90 días (${ap(n.precio)}): ahí rebotó ${n.rebote}% de las veces`]);
      }
    }
    if (main.coinciden) signals.push([2, main.coinciden, `15 min, 1 hora y 4 horas van para el mismo lado: así acertó ${ar(COINCIDEN.si, 1)}% (2023-26; ${ar(COINCIDEN.no, 1)}% cuando no)`]);
    // la media simple de 200 dias ya no es señal del dia (medir_largos.py: ~50%); sigue como nivel
    signals.sort((a, b) => a[0] - b[0]);

    const up = main.obj_arriba, dn = main.obj_abajo, mg = main.margen_primero || 0;
    const sinToque = main.sin_ventaja_toque ?? main.sin_ventaja;
    const pu = sinToque ? null : main.primero_arriba;     // sin ventaja medida, "que toca primero" tampoco es una prediccion
    // el lado lo decide "primero" SIN el ajuste en vivo (si lo hubo): lo medido cambia la confianza que se muestra, no la direccion
    const pd = main.primero_sin_vivo === null || main.primero_sin_vivo === undefined ? pu : main.primero_sin_vivo;
    const nUp = signals.filter((s) => s[1] === 'alcista').length, nDn = signals.length - nUp;
    let bias, head;
    if (pu !== null && pd - 50 > Math.max(5, mg)) {
      bias = 'alcista';
      head = `Hasta las ${hh} h, es más probable que BTC suba a ${ap(up)} (${ar(pu)}%) antes que baje a ${ap(dn)}.`;
    } else if (pu !== null && 50 - pd > Math.max(5, mg)) {
      bias = 'bajista';
      head = `Hasta las ${hh} h, es más probable que BTC baje a ${ap(dn)} (${ar(100 - pu)}%) antes que suba a ${ap(up)}.`;
    } else {
      bias = 'neutral';
      // el rango real: donde termino el 80% de los casos parecidos (los niveles +/- un escalon se pasan seguido)
      const lo = main.min, hi = main.max;
      const rango = lo && hi ? `8 de cada 10 veces terminó entre ${ap(lo)} y ${ap(hi)}` : `lo más cerca está ${ap(dn)} o ${ap(up)}`;
      const motivo = sinToque ? ' (sin ventaja medida para el primer toque)' : '';
      head = `Hasta las ${hh} h, sin dirección clara${motivo}: ${rango}.`;
    }
    const agree = bias === 'alcista' ? nUp : nDn;
    let why;
    if (!signals.length) why = 'No hay señales fuertes en este plazo.';
    else if (bias === 'neutral') why = `Las señales están repartidas: ${nUp} alcista${nUp === 1 ? '' : 's'} y ${nDn} bajista${nDn === 1 ? '' : 's'}.`;
    else if (agree * 2 > signals.length) why = `Lo acompañan ${agree} de ${signals.length} señales.`;
    else why = `Ojo: solo ${agree} de ${signals.length} señales acompañan. Convicción baja.`;

    const row = (orden, tipo, sesgo, texto, precio = null) => ({ tabla: 'explicacion', plazo: name, orden, tipo, sesgo, texto, precio });
    const out = [row(0, 'titular', bias, head), row(1, 'porque', bias, why)];
    signals.forEach(([, s, txt], k) => out.push(row(k + 2, 'senal', s, txt)));
    // niveles que importan para este plazo: la misma regla que central() (al menos a media vela tipica, ATR, de la
    // temporalidad del plazo; si no hay tan lejos, el mas lejano), asi el resumen, el "por que" y el grafico muestran
    // el mismo soporte y la misma resistencia
    const mTf = get('marco', { tf: sigTfs[sigTfs.length - 1] })[0];
    const lejos = 0.5 * ((mTf && mTf.atr_pct) || 0) / 100 * price;
    const levels = get('nivel').concat(nivelesPerfil(main)).sort((a, b) => a.precio - b.precio);     // con el perfil de volumen de este plazo
    const arriba = levels.filter((n) => n.precio > price), abajo = levels.filter((n) => n.precio < price);
    const res = arriba.find((n) => n.precio >= price + lejos) || arriba[arriba.length - 1];
    const sup = abajo.slice().reverse().find((n) => n.precio <= price - lejos) || abajo[0];
    const k = out.length;
    if (res) out.push(row(k, 'vigilar', 'alcista', `Resistencia ${ap(res.precio)} (${lc1(res.nombre)})`, res.precio));
    if (sup) out.push(row(k + 1, 'vigilar', 'bajista', `Soporte ${ap(sup.precio)} (${lc1(sup.nombre)})`, sup.precio));
    let inval;
    if (bias === 'alcista' && sup) inval = `Si una vela de ${candle} cierra debajo de ${ap(sup.precio)}, la idea deja de valer.`;
    else if (bias === 'bajista' && res) inval = `Si una vela de ${candle} cierra arriba de ${ap(res.precio)}, la idea deja de valer.`;
    else inval = `La dirección la marca la primera vela de ${candle} que cierre fuera de ${ap(dn)} a ${ap(up)}.`;
    out.push(row(k + 2, 'invalida', bias, inval));
    out.push(row(k + 3, 'aprendizaje', bias, learningText(get('aprendizaje', { plazo: name })[0])));
    return out;
  }

  /** En una o dos frases: que aprendio para este plazo y si le esta sirviendo. */
  function learningText(a) {
    if (!a.repasadas) return 'Todavía junta experiencia para este plazo: por ahora usa el método original.';
    let txt = `Repasó sus últimas ${ar(a.repasadas)} predicciones con un equipo de expertos; hoy pesa más ${a.lider}. ${a.confianza}.`;
    const hab = a.habilidad;
    if (hab !== null) {
      if (hab >= 0.5) txt += ` Le gana a lo normal: ${ar(hab, 1)}% menos error que decir siempre lo que pasa en general.`;
      else if (hab > -0.5) txt += ` Todavía no le gana a lo normal en forma clara (${ar(hab, 1)}%): sus probabilidades quedan cerca de lo normal.`;
      else txt += ` Viene peor que lo normal (${ar(hab, 1)}%): por eso modera sus probabilidades.`;
    }
    const ap = a.aciertos_aprendido, lo = a.ic_bajo, hi = a.ic_alto;
    if (ap !== null && lo !== null) txt += ` Acertó ${ar(ap)}% qué tocaba primero (con el margen de error, entre ${ar(lo)}% y ${ar(hi)}%).`;
    return txt;
  }

  /**
   * Suma las predicciones nuevas al registro y mide cuantas acertaron (solo con velas cerradas). Cada una guarda
   * tambien su rango del 80% (registros viejos: sin rango), para medir si el precio termina adentro.
   */
  function logAndScore(log, entries, closesByTf) {
    const seen = new Set(), rows = [];
    function registrar(r) {
      if (!Array.isArray(r) || ![5, 7, 8].includes(r.length)) return;
      const [t, tf, h, p, pr, lo, hi, x] = r, key = `${t}|${tf}|${h}`;
      if (seen.has(key) || !Number.isSafeInteger(t) || t < 0 || !Number.isSafeInteger(h) || h <= 0 ||
          !Number.isFinite(TF_MS[tf]) || !Number.isFinite(p) || p <= 0 || !Number.isFinite(pr) || pr < 0 || pr > 100) return;
      const fila = [t, tf, h, p, rnd(pr, 1)];
      if (lo != null || hi != null) {
        if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(0 < lo && lo <= hi && lo * .9 <= p && p <= hi * 1.1)) return;
        fila.push(rp(lo), rp(hi));
        if (x) fila.push(x);
      }
      seen.add(key);
      rows.push(fila);
    }
    log.forEach(registrar);
    entries.forEach(registrar);
    log.length = 0;
    for (const r of rows.slice(-20000)) log.push(r);
    const score = new Map();      // tf|h -> [casos, aciertos, suma Brier, con rango, adentro del rango, total Brier]
    log.forEach(([t, tf, h, p, pr, lo, hi]) => {
      const future = closesByTf[tf] && closesByTf[tf].get(t + h * TF_MS[tf]);
      if (!Number.isFinite(future) || future <= 0) return;
      const key = `${tf}|${h}`;
      const sc = score.get(key) || [0, 0, 0, 0, 0, 0];
      score.set(key, sc);
      if (lo !== undefined && hi !== undefined) { sc[3] += 1; sc[4] += lo <= future && future <= hi ? 1 : 0; }
      if (future === p) return; // El rango se evalúa aun cuando el cierre empata.
      const prob = pr / 100;
      const up = future > p;
      sc[2] += (prob - (up ? 1 : 0)) ** 2;
      sc[5]++;
      if (prob === 0.5) return;
      sc[0] += 1; sc[1] += (prob > 0.5) === up ? 1 : 0;
    });
    return score;
  }

  /**
   * El analisis completo. input: { candles: {tf: velas cerradas}, live5m, price, now, ctxRaw, booksRaw, liqRaw, log }.
   * Devuelve { rows, log } con el registro de predicciones actualizado.
   */
  function analizar(input) {
    const { candles, live5m, price, now } = input;
    const log = (input.log || []).slice(-20000);
    const full = {};
    Object.keys(TIMEFRAMES).forEach((tf) => {
      const closed = candles[tf];
      const bar = tf === '5m' ? live5m : formingFrom5m(candles['5m'], live5m, tf, closed[closed.length - 1][0]);
      full[tf] = bar ? closed.concat([bar]) : closed;
    });
    // velas de 1 h (365 dias: sobra para que la EMA 200 converja) con la vela en curso al precio actual, para el modelo de direccion
    const v1h = Object.keys(modeloActual(input.moneda || 'BTC')).length ? velasDireccion(candles['1h'], full['5m'], price, now) : null;
    const rows = [], entries = [], byTf = {}, series = {};

    Object.entries(TIMEFRAMES).forEach(([tf, [days, horizons]]) => {
      const bars = full[tf];
      const partial = bars.length > candles[tf].length;
      const tfMs = TF_MS[tf], tfMin = tfMs / 60000;
      const closes = bars.map((b) => b[4]);
      const [indRows, summary, overlays] = calificarUltimas(bars);
      const e20 = Ind.ema(closes, 20), e50 = Ind.ema(closes, 50), e200 = Ind.ema(closes, 200);
      const rsi = Ind.rsi(closes);
      const [ml, ms, mh] = Ind.macd(closes);
      const warmup = Math.min(200, Math.floor(bars.length / 3));
      const atr = Ind.atrDe(bars), boll = Ind.bollinger(closes);     // una vez para los dos (atrDe: el mismo ATR que usan ict y zigzag)
      const feats = Apr.rasgos(bars, tfMin, e50, e200, rsi, mh, atr, boll);
      const X = Apr.continuos(bars, tfMin, e50, e200, rsi, mh, partial, atr, boll);
      const base = [];
      for (let j = warmup; j < bars.length - 1 - Math.max(...horizons); j++) base.push(j);
      series[tf] = { bars, closes, base, tfMs, tfMin, days, closed: candles[tf], feats, combo: Apr.combos(feats), X, warmup,
        last: bars.length - 1 - Math.max(...horizons, SCENARIO_STEPS), similar: new Map(), fit: new Map(), vol: new Map(), cal: new Map(), mon: input.moneda || 'BTC', partial };
      const mainFit = tune(tf, series[tf], horizons[0]);
      const idxs = mainFit.idxs, keep = mainFit.keep;
      const i = bars.length - 1;
      const trend = trendWord(closes[i], e20[i], e50[i], e200[i]);
      const reg = Apr.regimenes(bars, e200);
      byTf[tf] = { summary, trend };
      const pivots = Ind.zigzag(bars);
      const [waveLabels, waveDesc, waveTarget, waveNow, waveShort] = Ind.elliott(pivots, bars);
      // cruce del MACD con su senal en la ultima o la anteultima vela
      const cross = [i, i - 1].map((k) => (mh[k] > 0 && mh[k - 1] <= 0 ? 'alcista' : mh[k] < 0 && mh[k - 1] >= 0 ? 'bajista' : null)).find((x) => x) || null;
      rows.push({ tabla: 'marco', tf, tendencia: trend, ...summary, ema50: rp(e50[i]), ema200: rp(e200[i]), similares: idxs.length,
        criterio: keep ? Apr.recetaTxt(mainFit.receta, keep) : '',
        elliott: waveDesc, elliott_objetivo: rp(waveTarget), elliott_curso: waveNow, elliott_corto: waveShort,
        macd_cruce: cross, regimen: reg[i] === null ? null : Apr.REGIMENES[reg[i]] });   // dato a la vista (no entra en el modelo: no mejoro)
      indRows.forEach((r) => rows.push({ tabla: 'indicador', tf, ...r }));
      const tail = pivots.slice(-10);
      const offset = tail.length - waveLabels.length;
      tail.forEach(([kind, k, p], n) => rows.push({ tabla: 'giro', tf, t: bars[k][0], precio: rp(p), tipo: kind,
        onda: n >= offset ? waveLabels[n - offset] : '', en_curso: n === tail.length - 1 }));
      Ind.fvg(bars).forEach((z) => rows.push({ tabla: 'fvg', tf, tipo: z.tipo, t: z.t, bajo: rp(z.bajo), alto: rp(z.alto) }));
      ictFilas(tf, bars, tfMin).forEach((r) => rows.push(r));
      patterns(tf, bars, pivots, e20, horizons[0], tfMin, partial).forEach((r) => rows.push(r));
      Ind.divergencias(bars, pivots).forEach((d) => rows.push({ tabla: 'divergencia', tf, ...d, p1: rp(d.p1), p2: rp(d.p2) }));

      horizons.forEach((h) => {
        const [prob, tg] = horizonStats(tf, series[tf], h, price, tune(tf, series[tf], h));
        aplicarModelo(prob, tf, h, v1h, input.moneda || 'BTC', now);
        rows.push({ tabla: 'probabilidad', ...prob });
        tg.forEach((t) => rows.push({ tabla: 'objetivo', tf, horizonte: prob.horizonte, hora: prob.hora, ...t }));
        entries.push([bars[i][0] + tfMs, tf, h, closes[i], prob.sube, prob.min_crudo, prob.max_crudo, extraRegistro(prob)]);
      });

      // escenarios y cono del futuro: la pagina ya no los dibuja (SIN_FUTURO); la app los pide sin escenarios y se ahorra
      // armarlos y su calibracion. Por defecto se arman, como en Python
      if (input.escenarios !== false) {
        const [sc, cone] = scenarios(bars, idxs, price, tfMs, volFactor(series[tf], SCENARIO_STEPS), calibracion(series[tf], mainFit.receta, SCENARIO_STEPS).k);
        sc.concat(cone).forEach((r) => { r.tf = tf; rows.push(r); });
      }
      for (let k = Math.max(0, i - CHART_BARS + 1); k <= i; k++) {
        const [t, o, h, l, c, v] = bars[k];
        rows.push({ tabla: 'vela', tf, t, o, h, l, c, v: rnd(v, 2), en_curso: partial && k === i,
          ema20: rp(overlays.ema20[k]), ema50: rp(overlays.ema50[k]), ema200: k >= 199 ? rp(e200[k]) : null, bb_up: rp(overlays.bb_up[k]), bb_lo: rp(overlays.bb_lo[k]),
          rsi: rnd(rsi[k], 1), macd: rnd(ml[k], decPrecio(price) + 1), macd_senal: rnd(ms[k], decPrecio(price) + 1), macd_hist: rnd(mh[k], decPrecio(price) + 1) });
      }
    });

    // semanal y mensual: con toda la historia diaria si la hay (input.d1Largo), mas la vela diaria en curso
    const d1Largo = input.d1Largo ? input.d1Largo.concat(full['1d'].slice(candles['1d'].length)) : full['1d'];
    Object.keys(TF_LARGOS).forEach((tf) => analisisLargo(d1Largo, tf, price, full['1d'].length > candles['1d'].length).forEach((r) => rows.push(r)));

    // una prediccion por plazo, cada una con la temporalidad que mas casos tiene para ese plazo
    PLAZOS.forEach(([name, tf, h]) => {
      const fit = tune(tf, series[tf], h);
      const [prob, tg] = horizonStats(tf, series[tf], h, price, fit);
      aplicarModelo(prob, tf, h, v1h, input.moneda || 'BTC', now);
      rows.push({ tabla: 'plazo', plazo: name, ...prob, perfil: perfilPlazo(series[tf].bars) });
      learningRows(name, tf, h, fit).forEach((r) => rows.push(r));
      tg.forEach((t) => rows.push({ tabla: 'objetivo_plazo', plazo: name, ...t }));
      if (!entries.some((e) => e[1] === tf && e[2] === h)) {
        const s = series[tf];
        entries.push([s.bars[s.bars.length - 1][0] + s.tfMs, tf, h, s.closes[s.closes.length - 1], prob.sube, prob.min_crudo, prob.max_crudo, extraRegistro(prob)]);
      }
    });
    // rango de "1 día" mezclado con el DVOL (solo BTC; va ANTES de la coherencia para que 1 semana siga >= 1 día)
    if ((input.moneda || 'BTC') === 'BTC') {
      const dvHoy = input.opcionesRaw ? dvolVigente(input.opcionesRaw.dvol, now) : null;
      rows.forEach((r) => { if (r.tabla === 'plazo' && r.plazo === '1 día') [r.min, r.max] = mezclaDvolDia(r.min, r.max, price, dvHoy); });
    }
    // coherencia entre plazos: el rango de un plazo mas largo no puede ser mas angosto que el del anterior. Solo ensancha
    { let ant = null;
      rows.forEach((r) => {
        if (r.tabla !== 'plazo' || r.min === null || r.min === undefined || r.max === null || r.max === undefined) return;
        if (ant) { r.min = Math.min(r.min, ant[0]); r.max = Math.max(r.max, ant[1]); }
        ant = [r.min, r.max];
      }); }

    // niveles clave
    const h1 = candles['1h'], d1 = candles['1d'];
    const lowOf = (bs) => Math.min(...bs.map((b) => b[3])), highOf = (bs) => Math.max(...bs.map((b) => b[2]));
    const levels = [];
    [['24 h', 24], ['7 días', 168], ['30 días', 720]].forEach(([n, k]) => {
      levels.push([`Mínimo ${n}`, lowOf(h1.slice(-k))], [`Máximo ${n}`, highOf(h1.slice(-k))]);
    });
    Ind.pivotes(d1[d1.length - 1]).forEach(([k, v]) => levels.push([`Pivote ${k}`, v]));
    const closesD = d1.map((b) => b[4]);
    // con menos de 200 velas diarias estas dos medias no valen: sin dato (null) y sin nivel
    const sma200d = closesD.length >= 200 ? closesD.slice(-200).reduce((s, x) => s + x, 0) / 200 : null;
    const ema200dV = closesD.length >= 200 ? Ind.ema(closesD, 200) : null;
    const ema200d = ema200dV ? ema200dV[ema200dV.length - 1] : null;
    if (sma200d !== null) levels.push(['Media simple 200 días', sma200d]);
    if (ema200d !== null) levels.push(['EMA 200 diaria', ema200d]);
    const cme = (input.moneda || 'BTC') === 'BTC' ? Ind.huecoCme(h1, now) : null;     // nivel que atrae (medido); no suma a la direccion
    if (cme) levels.push([`Hueco del CME (${cme.hueco > 0 ? '+' : '−'}${ar(Math.abs(cme.hueco), 1)}%) · en 3 días se rellenó 67–76%`, cme.precio]);
    levels.forEach(([name, v]) => rows.push({ tabla: 'nivel', nombre: name, precio: rp(v), tipo: v > price ? 'resistencia' : 'soporte', distancia: rnd(pct(v, price), 2) }));
    fibonacci(candles['4h']).forEach(([f, v]) => rows.push({ tabla: 'nivel', nombre: `Fibonacci ${ar(f * 100, 1)}% (90 d) · rebotó ${FIB_REBOTE[f]}%`, precio: rp(v),
      tipo: v > price ? 'resistencia' : 'soporte', distancia: rnd(pct(v, price), 2), fib: f, rebote: FIB_REBOTE[f] }));
    // el perfil de volumen del plazo "1 día" (las ultimas 48 velas de 4 h, ~8 dias) tambien va en la lista de niveles clave
    nivelesPerfil(rows.find((r) => r.tabla === 'plazo' && r.plazo === '1 día')).forEach((n) => rows.push({ tabla: 'nivel', nombre: n.nombre, precio: n.precio,
      tipo: n.precio > price ? 'resistencia' : 'soporte', distancia: rnd(pct(n.precio, price), 2) }));
    const tramo = fibTramo(candles['4h']);
    if (tramo) rows.push({ tabla: 'fib_tramo', t_inicio: tramo.t_inicio, p_inicio: rp(tramo.p_inicio), t_fin: tramo.t_fin, p_fin: rp(tramo.p_fin) });

    let funding = null;
    if (input.ctxRaw) {
      const [ctx, fr] = context(input.ctxRaw, h1);
      ctx.forEach((r) => rows.push(r));
      funding = fr;
    } else {
      rows.push({ tabla: 'contexto', clave: 'error', titulo: 'Contexto no disponible', valor: '', senal: 'neutral', detalle: 'No se pudo leer: Bybit, Bitget y Binance no respondieron' });
    }
    // opciones de BTC (Deribit): volatilidad implicita, puts/calls, dolor maximo del viernes. Contexto, solo BTC
    if (input.opcionesRaw && (input.moneda || 'BTC') === 'BTC') opciones(input.opcionesRaw.libro, input.opcionesRaw.dvol, price, now).forEach((r) => rows.push(r));
    // noticias, ETF y prima de Coinbase (las trae api/contexto.js): para explicar los movimientos fuertes
    if (input.externo && Array.isArray(input.externo.rows)) {
      input.externo.rows.filter((r) => r.clave !== 'prima_coinbase' || (input.moneda || 'BTC') === 'BTC').forEach((r) => rows.push(r));
    }
    const [bookRows, per, mb, ma] = books(input.booksRaw || []);
    bookRows.forEach((r) => rows.push(r));
    if (per.length) {
      const b = per.reduce((s, x) => s + x[0], 0), a = per.reduce((s, x) => s + x[1], 0);
      const imb = b + a ? ((b - a) / (b + a)) * 100 : 0;
      const sig = imb > 15 ? 'alcista' : imb < -15 ? 'bajista' : 'neutral';
      rows.push({ tabla: 'contexto', clave: 'libros', titulo: `Libros de ${per.length} exchanges ±0,1%`,
        valor: `${ar(b)} BTC en compras vs ${ar(a)} en ventas (${arp(imb, 0)})`, senal: sig,
        detalle: (sig === 'alcista' ? 'Más compras esperando debajo' : sig === 'bajista' ? 'Más ventas esperando arriba' : 'Parejo') + '. Son órdenes, no posiciones: pueden retirarse.' });
      [['compra', mb, 'soporte'], ['venta', ma, 'resistencia']].forEach(([side, book, kind]) => {
        let best = null;
        book.forEach((q, p) => { if (Math.abs(p / price - 1) > 0.0005 && (best === null || q > best[1])) best = [p, q]; });  // lo pegado al precio no es un muro
        if (best) rows.push({ tabla: 'nivel', nombre: `Muro de ${side} (${ar(best[1])} BTC en libros)`, precio: best[0], tipo: kind, distancia: rnd(pct(best[0], price), 2) });
      });
    }
    if (input.liqRaw) {
      const heat = liquidationMap(input.liqRaw, h1, price);
      heat.forEach((x) => rows.push({ tabla: 'liquidacion', ...x }));
      [['longs', 'soporte'], ['shorts', 'resistencia']].forEach(([side, kind]) => {
        const near = heat.filter((x) => (x.precio < price) === (side === 'longs') && x[side] > 0);
        if (!near.length) return;
        const top = near.reduce((m, x) => (x[side] > m[side] ? x : m));
        rows.push({ tabla: 'nivel', nombre: `Liquidaciones de ${side} (est.)`, precio: top.precio, tipo: kind, distancia: rnd(pct(top.precio, price), 2) });
      });
    }

    const closesByTf = {};
    Object.entries(candles).forEach(([tf, cs]) => { const ms = TF_MS[tf]; closesByTf[tf] = { get(T) {
      if (!cs.length) return undefined; const i = (T - ms - cs[0][0]) / ms;
      if (Number.isInteger(i) && i >= 0 && i < cs.length && cs[i][0] + ms === T) return cs[i][4];
      let a = 0, b = cs.length; while (a < b) { const m = (a + b) >> 1; if (cs[m][0] + ms < T) a = m + 1; else b = m; }
      return a < cs.length && cs[a][0] + ms === T ? cs[a][4] : undefined; } }; });
    const score = logAndScore(log, entries, closesByTf);
    [...score.entries()].map(([key, v]) => { const [tf, h] = key.split('|'); return [tf, Number(h), v]; })
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]))
      .forEach(([tf, h, [n, hits, brier, nr, adentro, total]]) => rows.push({ tabla: 'acierto', tf, horizonte: label(h * (TF_MS[tf] / 60000)), pronosticos: n,
        aciertos: n ? rnd((hits / n) * 100, 1) : null, brier: total ? rnd(brier / total, 5) : null, pronosticos_brier: total,
        // el rango del 80% es honesto si el precio termina adentro ~80% de las veces
        con_rango: nr, en_rango: nr ? rnd((adentro / nr) * 100, 1) : null }));

    const comp = compresion(candles['1h']);
    if (comp) rows.push(comp);
    const hs = perfilHoras(candles['1h']);
    if (hs) rows.push(hs);
    const mov = movimiento(candles['5m'], price, input.moneda || 'BTC');
    if (mov) {
      // movimiento fuerte segun el modelo de arboles (fuerte.js, como fuerte.py): BTC y, con modelo propio, SOL, XRP y ZEC
      const mon = input.moneda || 'BTC', MF = mon === 'BTC' ? root.MODELO_FUERTE : (root.MODELOS_FUERTE || {})[mon];
      const pf = MF && root.Fuerte ? root.Fuerte.prever(MF, candles['1h'], rows.filter((r) => r.tabla === 'evento').map((r) => r.t)) : null;
      if (pf) Object.assign(mov, { modelo_1h: pf['1h'], modelo_4h: pf['4h'], modelo_base_1h: pf.base_1h, modelo_base_4h: pf.base_4h,
        modelo_hasta: candles['1h'][candles['1h'].length - 1][0] + 2 * 3600000 });
      rows.push(mov);
    }
    // termometro de compra/venta del ciclo de BTC (como termometro.py). Solo BTC
    if ((input.moneda || 'BTC') === 'BTC' && root.TERMOMETRO) {
      const fg = rows.find((r) => r.tabla === 'contexto' && r.clave === 'miedo_codicia');
      const fr = rows.find((r) => r.tabla === 'contexto' && r.clave === 'funding');
      const tm = termometro(candles['1d'].map((b) => b[4]), price, root.TERMOMETRO, fg ? fg.fng : null, now, fr && fr.f7 !== undefined ? fr.f7 : null);
      if (tm) rows.push(tm);
    } else if (root.TERMOMETRO && root.TERMOMETRO.alts && root.TERMOMETRO.alts[input.moneda]) {   // XRP y SOL (ZEC no: ver armar_termometro.py)
      const tm = termometroAlt(input.moneda, candles['1d'], price, root.TERMOMETRO, now);
      if (tm) rows.push(tm);
    }
    if (root.TERMOMETRO && root.TERMOMETRO.piso && !ACCIONES_PISO.has(input.moneda || 'BTC')) {   // minimo probable a 6 meses
      const pi = piso(input.moneda || 'BTC', candles['1d'].map((b) => b[4]), price, root.TERMOMETRO, now);
      if (pi) rows.push(pi);
    }
    const lado = coinciden(rows);
    rows.forEach((r) => { if (r.tabla === 'plazo' && r.plazo === '1 hora') r.coinciden = lado; });
    const explanation = [];
    PLAZOS.forEach((spec) => explain(rows, price, spec).forEach((e) => explanation.push(e)));
    explanation.forEach((e) => rows.push(e));
    if (input.flujoRaw) { const f = Ind.flujoSenales(input.flujoRaw.perp, input.flujoRaw.spot, now); if (f) rows.push({ tabla: 'flujo', ...f }); }
    central(rows, price, candles, now, input.moneda || 'BTC').forEach((e) => rows.push(e));
    integrarContexto(rows, now);
    rows.push(...trayectorias(rows,candles,price,now));
    // logAndScore conserva la primera entrada y la referencia al objeto extra de cada vela.
    const activo = input.moneda || 'BTC';
    if (['BTC','SOL','XRP'].includes(activo)) {
      for (const [nombre,tf,h] of PLAZOS) {
        const extra=entries.find(e=>e[1]===tf && e[2]===h)?.[7];
        const c=rows.find(r=>r.tabla==='central' && r.plazo===nombre);
        const p=rows.find(r=>r.tabla==='plazo' && r.plazo===nombre);
        if (!extra || !c || !p) continue;
        extra.contexto={activo, origen:now, modelo:p.fuente_sube==='modelo',
          inicial:p.veredicto_modelo, final:c.direccion_final, pausa:p.contexto_motivo,
          regimen:c.regimen_actual, volumen:c.volumen_actual, factores:c.contexto_puntos};
        const par=rows.find(r=>r.tabla==='trayectoria' && r.inicio===nombre);
        if (par) extra.contexto.par={fin:par.fin, probs:par.probs, elegida:par.elegida};
      }
    }
    // al registro (para "Reproducir"): lo que decia del movimiento fuerte de la proxima hora. Fuerte = el rango de la
    // hora siguiente pasa el doble del normal (umbral u, en %). Mismo objeto que ya quedo en el registro: solo se completa
    { const c1 = rows.find((r) => r.tabla === 'central' && r.plazo === '1 hora'), mv = rows.find((r) => r.tabla === 'movimiento');
      if (c1) entries.forEach((e) => { if (e[7]) Object.assign(e[7], { f: c1.fuerza, pf: c1.prob_fuerte, pn: c1.prob_normal, u: mv && mv.normal_pct ? rnd(2 * mv.normal_pct, 2) : null }); }); }
    const takeaway = explanation.find((e) => e.plazo === '1 hora' && e.tipo === 'titular').texto;
    rows.unshift({ tabla: 'resumen', fecha: isoLocal(now), hora_local: fmtLocal(now), precio: rp(price),
      cambio_24h: rnd(changeSince(candles['5m'], now, price, 24), 2), cambio_7d: rnd(changeSince(candles['5m'], now, price, 168), 2),
      sma200d: rp(sma200d), sma200d_dist: sma200d === null ? null : rnd(pct(price, sma200d), 2),
      ema200d: rp(ema200d), ema200d_dist: ema200d === null ? null : rnd(pct(price, ema200d), 2), funding: funding === null ? null : rnd(funding * 100, 4),
      rating_1h: byTf['1h'].summary.rating, rating_1d: byTf['1d'].summary.rating, lectura: takeaway, nota_claude: '' });
    return { rows, log };
  }

  const Analisis = { continuidadHora, probRasgos, adaptarHora, cierreCuantil, trayectorias, escenarios, integrarContexto, patterns, precioModelo, ictFilas, piso, pisoProb, velasLargas, analisisLargo, TF_LARGOS, DIAS_LARGOS, analizar, context, liquidationMap, TIMEFRAMES, TF_MS, PLAZOS, formingFrom5m, explain, coinciden, logAndScore, basePerp, opciones, dvolVigente, mezclaDvolDia, rangoPuntajes, rangoFactor, factoresVivos, infoVivo, tocaVivo, calibrarToca, aplicarTocaVivo, extraRegistro, pesosSenales, plazosSinVentaja, claveSenal, vivoFila, rango80, rasgosDireccion, perfilPlazo, nivelesPerfil, velasDireccion, probModelo, aplicarModelo, modeloValido, volEscala, similar, outcomes, horizonStats, scenarios, targets, termometro, termometroAlt, estadoCiclo, percentil, fibonacci, fibTramo, compresion, perfilHoras, central, liqReales, calificarUltimas };
  root.Analisis = Analisis;
  if (typeof module !== 'undefined' && module.exports) module.exports = Analisis;
})(typeof self !== 'undefined' ? self : globalThis);
