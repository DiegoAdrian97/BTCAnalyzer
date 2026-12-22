(function () {
  const root = document.getElementById('analista');
  const MINI = document.getElementById('mini');   // barra con el precio al bajar (ver miniPintar)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ar = d3.formatLocale({ decimal: ',', thousands: '.', grouping: [3], currency: ['$', ''] });
  const f0 = ar.format(',.0f'), f1 = ar.format(',.1f'), f2 = ar.format(',.2f');
  const sg = (v, d = 2) => (v > 0 ? '+' : '') + ar.format(`,.${d}f`)(v) + '%';
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const TF_TXT = { '5m': '5 min', '15m': '15 min', '30m': '30 min', '1h': '1 hora', '4h': '4 horas', '1d': 'Diario', '1w': 'Semanal', '1M': 'Mensual' };
  const SCEN_TXT = { tipico: 'típico', alcista: 'alcista', bajista: 'bajista' };
  const SIN_FUTURO = true;     // Diego pidio sacar del grafico la simulacion de futuro (tipico, alcista y bajista)
  const tz = { timeZone: 'America/Argentina/Buenos_Aires' };
  // rotulos del eje de tiempo de LWC (que trabaja en UTC) en hora argentina; la marca de "dia" se decide por la medianoche argentina, no la UTC
  const ticAR = (t, tipo) => {
    const d = new Date(t * 1000), f = (o) => d.toLocaleString('es-AR', { ...tz, ...o });
    if (f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) === '00:00' && tipo !== 4) {
      if (f({ day: 'numeric' }) !== '1') return f({ day: 'numeric' });
      return f({ month: 'numeric' }) === '1' ? f({ year: 'numeric' }) : f({ month: 'short' });
    }
    return f(tipo === 4 ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  };
  const fmtT = (t, tf) => new Date(Number(t)).toLocaleString('es-AR', tf === '1d' ? { ...tz, day: '2-digit', month: '2-digit' }
    : { ...tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  // Indice de las filas por tabla, armado una vez por analisis: antes cada pick() recorria las ~3.000 filas (y hay unos 60
  // por dibujado). Devuelve una copia: hay quien la ordena.
  const IDX = new WeakMap();
  const pick = (rows, t, tf) => {
    let m = IDX.get(rows);
    if (!m) { m = new Map(); for (const r of rows) { let a = m.get(r.tabla); if (!a) m.set(r.tabla, a = []); a.push(r); } IDX.set(rows, m); }
    const a = m.get(t) || [];
    return tf === undefined ? a.slice() : a.filter((r) => r.tf === tf);
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  // ---- piezas visuales (menos texto): la cifra se ve, la explicacion queda en el title / la ayuda ----
  // pulseada: a favor de la suba contra a favor de la baja, en una barra partida
  const vTira = (a, b, ka = 'suba', kb = 'baja') => {
    a = Math.max(0, +a || 0); b = Math.max(0, +b || 0); const t = a + b || 1, d = el('div', 'ab-v-tira');
    d.setAttribute('role', 'img'); d.setAttribute('aria-label', `${a} a favor de la ${ka}, ${b} de la ${kb}`); d.title = d.getAttribute('aria-label');
    const fa = el('i', 'up'), fb = el('i', 'dn'); fa.style.flexGrow = String(a / t || 0.0001); fb.style.flexGrow = String(b / t || 0.0001);
    d.append(el('b', 'up', `▲ ${String(a).replace('.', ',')}`), el('span', 'ab-v-tira-b'), el('b', 'dn', `${String(b).replace('.', ',')} ▼`));
    d.children[1].append(fa, fb); return d;
  };
  // medidor: un porcentaje con una marca de referencia (por ejemplo 50%: tirar una moneda)
  const vMedidor = (p, ref, k, sub, cls) => {
    const d = el('div', `ab-v-med ${cls || ''}`.trim()), v = Math.max(0, Math.min(100, +p || 0));
    const bar = el('span', 'ab-v-med-b'), f = el('i'), r = el('u'); f.style.width = `${v}%`; bar.append(f);
    if (ref !== null && ref !== undefined) { r.style.left = `${ref}%`; r.title = `referencia: ${ref}%`; bar.append(r); }
    d.append(el('b', '', `${Math.round(v)}%`), ' ', el('small', '', k), ' ', bar); if (sub) d.append(' ', el('span', 'ab-v-med-s', sub));   // los espacios no se ven (es una grilla) pero separan el texto copiado
    d.setAttribute('role', 'img'); d.setAttribute('aria-label', `${k}: ${Math.round(v)}%${sub ? ` · ${sub}` : ''}`); return d;
  };
  // ficha chica: icono + dato (con color por lado)
  // la regla de precios de una posicion: ya dibujada, cada etiqueta va arriba o abajo donde no pise a otra; si no entra
  // en ninguna fila queda solo la marca (la cifra, en el title)
  const acomodarEsc = (esc) => {
    if (!esc.isConnected) return;
    const filas = [[], []], libre = (f, b) => filas[f].every(([l, r]) => b.right + 6 <= l || b.left >= r + 6);
    const ms = [...esc.querySelectorAll('.ab-pos-esc-m')].sort((a, b) => b.classList.contains('ahora') - a.classList.contains('ahora'));   // "ahora" primero
    ms.forEach((m) => {
      if (m.dataset.k === undefined) m.dataset.k = m.innerHTML;
      m.classList.remove('abajo', 'sin'); m.innerHTML = m.dataset.k;
      if (!m.children.length) { m.classList.add('sin'); return; }
      for (const f of [0, 1]) {
        m.classList.toggle('abajo', f === 1); const b = m.getBoundingClientRect();
        if (libre(f, b)) { filas[f].push([b.left, b.right]); return; }
      }
      m.classList.remove('abajo'); m.classList.add('sin'); m.replaceChildren();
    });
  };
  window.addEventListener('resize', () => document.querySelectorAll('.ab-pos-esc').forEach(acomodarEsc), { passive: true });
  const vFicha = (txt, cls, title) => { const f = el('span', `ab-v-ficha ${cls || ''}`.trim(), txt); if (title) f.title = title; return f; };
  // precio en cifras de ancho fijo; con dir (1 sube, -1 baja) las que cambiaron entran rodando desde ese lado
  const QUIETO = matchMedia('(prefers-reduced-motion: reduce)');
  function ponerPrecio(pe, txt, dir) {
    document.getElementById("pulse-price").textContent = txt;
    let w = pe.querySelector('.ab-pd');
    if (!w) { w = el('span', 'ab-pd'); pe.prepend(w); }
    const viejo = w.textContent;
    if (viejo === txt) return;
    const cifra = (ch, extra) => el('span', (/\d/.test(ch) ? 'd' : '.,'.includes(ch) ? 'p' : '') + (extra ? ' ' + extra : ''), ch);
    if (!dir || QUIETO.matches || viejo.length !== txt.length) { w.replaceChildren(...[...txt].map((ch) => cifra(ch))); return; }
    const hijos = w.children;
    for (let i = 0; i < txt.length; i++) if (txt[i] !== viejo[i]) hijos[i].replaceWith(cifra(txt[i], dir > 0 ? 'r-up' : 'r-dn'));
  }
  const later = (fn) => (reduce ? fn() : requestAnimationFrame(() => requestAnimationFrame(fn)));
  // un solo selector de temporalidad: el del grafico (Diego, nov. 2026). Cada temporalidad muestra SU analisis, el de la
  // vela que viene: 5m → proximos 5 min ... 1S → proxima semana, 1M → proximo mes. 30m no tiene plazo propio en el
  // analisis: usa la proxima hora. Elegir un plazo en la tira de plazos o en una tabla mueve el grafico: nunca quedan
  // el grafico en una temporalidad y el analisis en otra
  const VIEW_PLAZO = { '5m': '5 min', '15m': '15 min', '30m': '1 hora', '1h': '1 hora', '4h': '4 horas', '1d': '1 día', '1w': '1 semana', '1M': '1 mes' };
  const PLAZO_VIEW = { '5 min': '5m', '15 min': '15m', '1 hora': '1h', '4 horas': '4h', '1 día': '1d', '1 semana': '1w', '1 mes': '1M' };
  const plazoTxt = (p) => ({ '1 hora': 'la próxima hora', '4 horas': 'las próximas 4 horas', '1 día': 'el próximo día', '1 semana': 'la próxima semana', '1 mes': 'el próximo mes' }[p] || `los próximos ${p}`);
  // "hasta las 13:00 h" o, en los plazos de dias, "hasta el 22/11" (hasta viene como "dd/mm hh:mm")
  // UN solo "hasta" para toda la app (el de la fila 'plazo'/'central'), con la hora sin "h": "hasta las 21:40"
  const hastaFrase = (c) => (!c || !c.hasta ? '' : ['1 semana', '1 mes'].includes(c.plazo) ? `hasta el ${c.hasta.slice(0, 5)}` : c.plazo === '1 día' ? `hasta el ${c.hasta.slice(0, 5)}, ${c.hasta.slice(-5)}` : `hasta las ${c.hasta.slice(-5)}`);
  const hastaTxt = (c) => (c && c.hasta ? ` · ${hastaFrase(c)}` : '');
  // grafico de velas (por defecto) o de linea: se recuerda en este navegador
  const LINEA_K = 'ab-grafico-linea';
  const lineaGuardada = (() => { try { return localStorage.getItem(LINEA_K) === '1'; } catch (e) { return false; } })();
  const S = { linea: lineaGuardada, plazo: '1 hora', tf: '1h', scen: 'tipico', hz: null, nbars: 90, offset: 0, yzoom: 1, ypan: 0, geom: null, rows: null, sum: null,
    layers: { ema: false, bb: false, fvg: false, patrones: false, ondas: false, fib: false, fibext: false, liq: false, osc: false, plan: true, opc: false, flujo: false, vp: true, ict: false, libro: false, mvrv: false }, log: false, medir: false, iman: false };
  // rango por defecto: la ultima vela real en el centro del ancho (a la derecha queda lugar para la proyeccion)
  const rangoCentrado = () => {
    if (!G.chart || !G.d) return;
    const n = G.d.all.length, nb = Math.min(n + G.d.futN, defBars()), ult = n - 1;
    if (G.d.ruta) {
      const barras=G.d.ruta.b*G.d.ruta.minutos*60000/G.d.tfMs;
      const ancho=Math.max(9,Math.min(nb,barras*3));
      G.chart.timeScale().setVisibleLogicalRange({from:ult-ancho*.52,to:ult+barras+ancho*.29});
    } else G.chart.timeScale().setVisibleLogicalRange({ from: ult - nb / 2, to: ult + nb / 2 });
  };
  const defBars = () => (window.innerWidth < 600 ? 40 : 60);  // velas visibles por defecto: la ultima queda en el centro, a la derecha va la proyeccion
  S.nbars = defBars();
  // en el celu arranca con lo esencial (velas, medias, patrones y liquidaciones); el resto se prende en "Capas"
  if (window.innerWidth < 600) Object.assign(S.layers, { bb: false, fvg: false, ondas: false, osc: false });
  const CAPAS_INI = { ...S.layers };   // capas por defecto (antes de restaurar las guardadas): lo que no esta aca cuenta como "extra"
  const TF_MIN = { '5m': 5, '15m': 15, '30m': 30, '1h': 60, '4h': 240, '1d': 1440, '1w': 10080, '1M': 43200 };
  const dur = (min) => (min < 60 ? `${min} min` : min < 1440 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`);
  const M = (v) => `US$ ${f1(v)} M`;
  let ghostTimer = null, first = true, ghostK = 0;
  let liveBar = null, ws = null, wsTf = null, wsMon = null, ticks = 0;
  let wsTickAt = 0, wsOpenAt = 0, wsRetry = 0, wsPing = 0, wsVig = 0, wsEspera = 15000;   // hora del ultimo tick, de la ultima conexion, los timers (uno de cada uno) y cuanto silencio aguanta el vigilante

  // ---------- controles ----------
  function seg(nav, attr, onPick) {
    const thumb = nav.querySelector('.ab-seg-thumb');
    const place = () => {
      const on = nav.querySelector('button[aria-pressed="true"]');
      if (!on || !thumb) return;
      thumb.style.left = on.offsetLeft + 'px'; thumb.style.width = on.offsetWidth + 'px';
    };
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      nav.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      place(); onPick(b.getAttribute(attr));
    });
    return place;
  }
  // al recargarse (el modo en vivo la recarga cuando cambia el diseno) vuelve a la misma vista
  try {
    const saved = JSON.parse(sessionStorage.getItem('ab-vista') || 'null');
    if (saved) {
      Object.assign(S, { tf: VIEW_PLAZO[saved.tf] ? saved.tf : S.tf, scen: saved.scen, fs: !!saved.fs, log: !!saved.log, iman: !!saved.iman });
      S.plazo = VIEW_PLAZO[S.tf];                       // el plazo siempre es el del grafico
      for (const k of Object.keys(S.layers)) if (saved.layers && typeof saved.layers[k] === 'boolean') S.layers[k] = saved.layers[k];
      document.querySelectorAll('#scens button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.scen === S.scen)));
    }
  } catch (e) { /* sin almacenamiento: arranca con la vista por defecto */ }
  const syncLayers = () => {
    document.querySelectorAll('#layers [data-layer]').forEach((x) => x.setAttribute('aria-pressed', String(!!S.layers[x.dataset.layer])));
    // "Mi plan" cuenta solo si hay plan (el chip se muestra en drawChart: aca PLAN_COMPRAS todavia no existe)
    const planChip = document.querySelector('#layers [data-layer="plan"]');
    const all = Object.keys(S.layers).filter((k) => k !== 'plan' || (planChip && !planChip.hidden));
    document.getElementById('capas-n').textContent = `${all.filter((k) => S.layers[k]).length}/${all.length}`;
    // capas prendidas que no estaban por defecto: en la vista simple muestran "Que estas viendo"
    document.documentElement.classList.toggle('ab-capas-extra', Object.keys(S.layers).some((k) => S.layers[k] && !CAPAS_INI[k]));
    cerrarExOculto();
  };
  // si el recuadro quedo oculto por CSS (vista simple sin capas extra, fuera de pantalla completa) no puede quedar abierto:
  // el toggle limpia ab-ex-largo y el grafico conserva su sticky
  function cerrarExOculto() {
    const h = document.documentElement, ex = document.getElementById('ex-box');
    if (ex.open && !S.fs && h.classList.contains('ab-simple') && !h.classList.contains('ab-capas-extra')) ex.open = false;
  }
  syncLayers();
  // capas y zoom (en el celu se abren con "Capas") y ayuda de gestos
  const capasBtn = document.getElementById('capas-btn'), capas = document.getElementById('capas');
  capasBtn.addEventListener('click', () => {
    const on = !capas.classList.contains('is-open');
    capas.classList.toggle('is-open', on); capasBtn.setAttribute('aria-expanded', String(on));
  });
  const helpBtn = document.getElementById('help-btn'), help = document.getElementById('chart-help');
  helpBtn.addEventListener('click', () => { help.hidden = !help.hidden; helpBtn.setAttribute('aria-expanded', String(!help.hidden)); });
  document.getElementById('ex-box').open = false;   // el grafico es la escena: la explicacion se abre a pedido
  window.addEventListener('pagehide', () => {
    try { sessionStorage.setItem('ab-vista', JSON.stringify({ plazo: S.plazo, tf: S.tf, scen: S.scen, layers: S.layers, fs: S.fs, log: S.log, iman: S.iman })); } catch (e) { /* idem */ }
  });
  const placeTf = seg(document.getElementById('tfs'), 'data-tf', (v) => { S.tf = v; S.hz = null; S.offset = 0; S.plazo = VIEW_PLAZO[v] || S.plazo; draw(); });
  const placeSc = seg(document.getElementById('scens'), 'data-scen', (v) => { S.scen = v; draw(); });
  document.getElementById('layers').addEventListener('click', (e) => {
    const b = e.target.closest('[data-layer]'); if (!b) return;
    const k = b.dataset.layer; S.layers[k] = !S.layers[k];
    if (S.layers[k]) for (const o of ['fib', 'fibext']) if (o !== k) S.layers[o] = false;   // una herramienta armada a la vez
    if (k === 'fib') { G.fibPend = null; G.fibSel = false; } if (k === 'fibext') G.extPts = null;
    syncLayers(); draw();
    // al prender una capa se abre la explicacion (el toggle de ex-box ajusta el layout); no en pantalla completa
    const h = document.documentElement;
    if (S.layers[k] && !S.fs && (!h.classList.contains('ab-simple') || h.classList.contains('ab-capas-extra'))) {
      const ex = document.getElementById('ex-box'); if (!ex.open) ex.open = true;
      // en el celu el recuadro se abre abajo del todo: se lleva a la vista, por encima de la barra de pestañas
      requestAnimationFrame(() => requestAnimationFrame(() => {   // dos cuadros: el toggle de ex-box ya reacomodo el layout
        const sm = ex.querySelector('summary'); if (!sm || sm.getBoundingClientRect().bottom <= window.innerHeight - (innerWidth < 1000 ? 84 : 0)) return;
        sm.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }));
    }
  });
  document.getElementById('replay').addEventListener('click', () => { ghostK += 1; draw(); });
  function setPlazo(name) { S.offset = 0; setTf(S.tf === '30m' && name === '1 hora' ? '30m' : PLAZO_VIEW[name] || S.tf); }
  // ---------- bandas de desvio del MVRV (capa del grafico, solo 1D, 1S y 1M) ----------
  // termometro.json trae la media y el desvio del MVRV de toda la historia y el precio realizado de cada semana
  // (armar_termometro.py). Cada vela usa el precio realizado de su dia (interpolado); despues del ultimo dato sigue su
  // tendencia del ultimo mes, como el MVRV de hoy. Medido: termometro.py, MVRV_BANDAS
  const MVRV_K = [[-1, 'compra fuerte', (P) => P.up, 2], [-0.5, 'compra', (P) => alpha(P.up, 0.6), 1.5], [0, 'media', (P) => alpha(P.mute, 0.6), 1],
    [1.5, 'cara', (P) => alpha(P.warn, 0.8), 1.5], [2, 'venta', (P) => alpha(P.dn, 0.75), 1.5], [2.5, 'venta extrema', (P) => P.dn, 2]];
  let MVRV_T = null, mvrvPidiendo = false;
  function mvrvDatos() {
    if (MVRV_T || mvrvPidiendo) return MVRV_T;
    mvrvPidiendo = true;
    fetch('termometro.json').then((r) => r.json()).then((j) => { MVRV_T = (j && j.onchain && j.onchain.mvrv_desvio) ? j.onchain : { sin: true }; draw(); pintarZonas(); })
      .catch(() => { MVRV_T = { sin: true }; }).finally(() => { mvrvPidiendo = false; });
    return null;
  }
  // ---------- zonas del ciclo (zonas_ciclo.py, medidas con medir_zonas.py) ----------
  // cada indicador: el valor de hoy (con el precio de ahora), su zona de compra y de venta, y lo medido. Marcan zonas
  // (pueden durar meses), no el punto exacto
  let ZONAS_TM = null;
  // aclaraciones de los indicadores on-chain de looknode y bitcoin-data (medir_zonas3.py)
  const NOTA_ZONA = {
    sth: 'Al revés que los otros: el precio por debajo de lo que pagaron los compradores recientes (STH) es mercado bajista.',
    ganancia: 'Usa el último valor publicado (bitcoin-data), aunque depende del precio: no se recalcula con el precio de ahora.',
    perdida: 'Contraintuitivo: los picos de pérdida (zona de venta) marcaron las primeras capitulaciones al COMIENZO de los mercados bajistas, y el año siguiente fue peor; las pérdidas muy bajas, en cambio, anticiparon subas.',
  };
  function zonasHoy() {
    const o = MVRV_T, t = ZONAS_TM, precio = (G.d && G.d.price) || (t && num(t.precio));
    if (!o || o.sin || !precio) return null;
    const hoy = Math.floor(Date.now() / 86400000), out = [];
    if (t && t.mvrv_z !== null && t.mvrv_z !== undefined) {
      const z = num(t.mvrv_z);
      out.push({ nombre: 'MVRV (bandas de desvío)', v: z, compra: -0.5, venta: 2, min: -1.5, max: 3, log: false, fmt: (x) => `${ar.format('+.2f')(x)} σ`,
        compra_medido: '85–88%', venta_medido: '22–40%' });
    }
    (o.zonas || []).forEach((e) => {
      const v = e.k ? precio * e.k : e.valor !== undefined ? e.valor : e.a !== undefined ? Math.log10(precio) - (e.a + e.b * Math.log10(hoy - e.gen))
        : e.ath !== undefined ? (precio >= e.ath ? 0 : hoy - e.ath_dia) : null;
      if (v === null || !isFinite(v)) return;
      const fmt = e.id === 'potencia' ? (x) => `${x >= 0 ? '+' : ''}${f0((Math.pow(10, x) - 1) * 100)}%` : e.id === 'dias_max' ? (x) => `${f0(x)} días`
        : e.id === 'stable' ? (x) => `${x >= 0 ? '+' : ''}${f1(x * 100)}%` : e.id === 'thermocap' ? (x) => f1(x)
        : e.id === 'ganancia' ? (x) => `${f0(x * 100)}%` : e.id === 'rhodl' ? (x) => f0(x) : e.id === 'asopr' ? (x) => ar.format('.3f')(x) : (x) => f2(x);
      out.push({ ...e, v, fmt });
    });
    // Fear & Greed, con la logica de Diego: cuanto mas miedo, mejor para comprar (miedo extremo <= 25: compra; codicia
    // extrema >= 75: venta). Lo medido (medir_zonas2.py) va en su detalle: no paso la prueba de zonas a un año
    if (t && t.fng !== null && t.fng !== undefined && isFinite(num(t.fng))) {
      out.push({ id: 'fng', nombre: 'Fear & Greed (miedo = compra)', v: num(t.fng), compra: 25, venta: 75, min: 0, max: 100, log: false, fmt: (x) => f0(x),
        nota: 'Con miedo extremo, a 30 días subió 57–64% de las veces en 3 de 4 tramos desde 2018 (un día cualquiera: 48–58%); a un año depende del momento: en 2022 siguió bajando meses. Con codicia extrema no hubo un patrón parejo.' });
    }
    out.forEach((e) => {
      const enCompra = e.compra !== null && e.compra !== undefined && (e.compra_dir === '>=' ? e.v >= e.compra : e.v <= e.compra);
      const enVenta = e.venta !== null && e.venta !== undefined && (e.venta_dir === '<=' ? e.v <= e.venta : e.v >= e.venta);
      e.zona = enCompra ? 'compra' : enVenta ? 'venta' : 'neutral';
    });
    return out;
  }
  // ---------- estado general del mercado (medir_estado.py, nov. 2026) ----------
  // Cuando el corto plazo es una moneda al aire, se dice algo mas general: Z = zonas de compra - zonas de venta (las 19 on-chain
  // y de ciclo de arriba) y, en este orden: piso extremo, posible techo, cerca de un piso, rally en curso, zona neutral.
  // Lo medido (% de veces que BTC estaba mas arriba a 1 año / a 90 dias) sale de medir_estado.py; un dia cualquiera: 69% / 59%
  const ESTADOS = {
    piso_x: { n: 'Piso extremo', cls: 'up', a1: '97–100%', m1: '+52% a +104%', a90: '52–68%', pocos: true },
    piso: { n: 'Cerca de un piso', cls: 'up', a1: '93–95%', m1: '+151% a +252%', a90: '72–79%' },
    techo: { n: 'Posible techo', cls: 'dn', a1: '25–39%', m1: '−21% a −40%', a90: '30–50%', solo: true },
    rally: { n: 'Rally alcista en curso', cls: 'up', a1: '69–88%', a90: '67–71%' },
    neutral: { n: 'Zona neutral', cls: '', a1: '58–62%' },
  };
  let ESTADO_PINTADO = null;
  function ret90d(precio) {   // retorno de 90 dias con las velas diarias del analisis (la ultima, con el precio de ahora)
    const v = pick(S.rows || [], 'vela', '1d').map((r) => ({ t: num(r.t), c: num(r.c) })).filter((b) => b.t !== null && b.c > 0).sort((a, b) => a.t - b.t);
    return v.length > 90 && precio > 0 ? precio / v[v.length - 91].c - 1 : null;
  }
  function estadoHoy(Zl) {
    const t = ZONAS_TM;
    // el analisis ya lo trae en la fila del termometro (estado_ciclo de termometro.py / estadoCiclo de analisis.js): es el mismo que usa la conclusion
    if (MON() === 'BTC' && t && ESTADOS[t.estado_id]) return { id: t.estado_id, ...ESTADOS[t.estado_id], z: num(t.estado_z), nc: num(t.estado_nc), nv: num(t.estado_nv) };
    const Z = (Zl || zonasHoy() || []).filter((e) => e.id && e.id !== 'fng');
    if (MON() !== 'BTC' || !Z.length || !t) return null;
    const precio = (G.d && G.d.price) || num(t.precio), nc = Z.filter((e) => e.zona === 'compra').length, nv = Z.filter((e) => e.zona === 'venta').length, z = nc - nv;
    const val = (id) => { const e = Z.find((x) => x.id === id); return e && isFinite(e.v) ? e.v : null; };
    const rp = num(t.precio_realizado), mvrv = rp > 0 && precio > 0 ? precio / rp : t.mvrv !== null && t.mvrv !== undefined ? num(t.mvrv) : null;
    const cvdd = val('cvdd'), sth = val('sth'), mayer = val('mayer'), r90 = ret90d(precio);
    const id = z >= 6 || (cvdd !== null && cvdd <= 1.2) || (mvrv !== null && mvrv <= 1) ? 'piso_x'
      : z <= -3 ? 'techo' : z >= 2 ? 'piso'
        : (sth === null || sth > 1) && mayer !== null && mayer > 1 && r90 !== null && r90 > 0.1 ? 'rally' : 'neutral';
    return { id, ...ESTADOS[id], z, nc, nv };
  }
  const estadoZ = (e) => (e.z === 0 ? '0' : `${e.z > 0 ? '+' : '−'}${Math.abs(e.z)}`);
  function estadoTxt(e) {
    const cuenta = `${e.nc} ${e.nc === 1 ? 'zona' : 'zonas'} de compra y ${e.nv} de venta (Z ${estadoZ(e)})`;
    if (e.id === 'neutral') return `${cuenta}. Sin ventaja de ciclo: pasó lo mismo que un día cualquiera (a 1 año, ~${e.a1} más arriba). Marca zonas de meses, no el día.`;
    return `${cuenta}. Cuando estuvo así${e.pocos ? ' (pocos casos)' : ''}, a 1 año BTC estaba más arriba ${e.solo ? 'solo ' : ''}${e.a1} de las veces (un día cualquiera: 69%). Marca zonas de meses, no el día.`;
  }
  function estadoAyuda(e) {
    return `Estado general del ciclo: ${e.n}. Z = zonas de compra − zonas de venta de las 19 de arriba. Medido (medir_estado.py, 2012–2026, sin mirar el futuro): `
      + (e.id === 'neutral' ? `a 1 año BTC subió ~${e.a1} de las veces, igual que un día cualquiera. `
        : `a 1 año subió ${e.a1} de las veces${e.m1 ? ` (mediana ${e.m1})` : ''}, a 90 días ${e.a90}${e.pocos ? '; pocos episodios (2–4 por período)' : ''}. `)
      + 'Un día cualquiera: 69% a 1 año (mediana +76%), 59% a 90 días (+9%). Marca zonas de meses, no el día: puede seguir bajando antes de subir. '
      + 'La prueba más estricta (si hay un piso o un techo en los próximos 90–180 días) no llegó a z ≥ 2: por eso es una zona a 1 año y 90 días, no un aviso de fecha.';
  }
  function estadoLinea(e) {
    const box = el('div', `ab-estado ${e.cls}`), n = el('b', 'ab-estado-n'), p = el('p', 'ab-estado-t', estadoTxt(e));
    n.append(el('span', '', 'Estado del mercado: '), el('em', '', e.n));
    box.append(n, p); box.title = estadoAyuda(e);
    return box;
  }
  function pintarZonas() {
    const box = document.getElementById('tm-zonas'), Z = zonasHoy();
    const chip = document.getElementById('tm-mvrv');
    if (!Z || !Z.length) { if (box) box.replaceChildren(); return; }
    const nc = Z.filter((e) => e.zona === 'compra').length, nv = Z.filter((e) => e.zona === 'venta').length;
    if (chip) {   // la ficha del ciclo en la respuesta: cuantos marcan zona
      chip.hidden = false;
      chip.textContent = nc || nv ? [nc ? `${nc} ${nc === 1 ? 'zona a favor' : 'zonas a favor'}` : '', nv ? `${nv} en contra` : ''].filter(Boolean).join(' · ') : 'Zonas: —';
      chip.className = `ab-tm-mvrv ${nc > nv ? 'up' : nv > nc ? 'dn' : ''}`.trim();
      chip.title = `De ${Z.length} indicadores de ciclo medidos: ${nc} en zona de compra, ${nv} en zona de venta`;
    }
    if (!box) return;
    const cab = el('div', 'ab-mvrv-cab');
    cab.append(vFicha(`▲ ${nc} de ${Z.length} en zona de compra`, nc ? 'up' : ''), vFicha(`▼ ${nv} en zona de venta`, nv ? 'dn' : ''));
    const lista = el('div', 'ab-zonas-l');
    Z.forEach((e) => {
      const lo = Math.min(e.min, e.compra ?? e.min), hi = Math.max(e.max, e.venta ?? e.max);
      const tr = (x) => (e.log ? Math.log(Math.max(x, 1e-12)) : x), pos = (x) => `${Math.max(0, Math.min(100, ((tr(x) - tr(lo)) / (tr(hi) - tr(lo) || 1)) * 100))}%`;
      const row = el('div', `ab-zona ${e.zona}`), bar = el('span', 'ab-zona-b');
      if (e.compra !== null && e.compra !== undefined) {
        const z = el('i', `c${e.compra_dir === '>=' ? ' der' : ''}`);
        if (e.compra_dir === '>=') { z.style.left = pos(e.compra); z.style.right = '0'; } else { z.style.left = '0'; z.style.width = pos(e.compra); }
        bar.append(z);
      }
      if (e.venta !== null && e.venta !== undefined) {
        const z = el('i', `v${e.venta_dir === '<=' ? ' izq' : ''}`);
        if (e.venta_dir === '<=') { z.style.left = '0'; z.style.width = pos(e.venta); } else { z.style.left = pos(e.venta); z.style.right = '0'; }
        bar.append(z);
      }
      const mk = el('b'); mk.style.left = pos(e.v); bar.append(mk);
      const nom = el('span', 'ab-zona-n', e.nombre.replace(/ \(.*\)$/, '')); nom.title = e.nombre;
      row.append(nom, bar, el('span', `ab-zona-z ${e.zona}`, e.zona === 'compra' ? 'compra' : e.zona === 'venta' ? 'venta' : '—'));
      const med = (m) => (String(m).startsWith('+') ? `a un año, ${m} puntos más que un día cualquiera` : `a un año subió ${m} de las veces`);
      row.title = `${e.nombre}: hoy ${e.fmt(e.v)}.`
        + (e.nota ? ` Zona de compra hasta ${e.fmt(e.compra)}, de venta desde ${e.fmt(e.venta)}. ${e.nota}`
          : (e.compra_medido ? ` Zona de compra (${e.compra_dir === '>=' ? 'desde' : 'hasta'} ${e.fmt(e.compra)}): ${med(e.compra_medido)}.` : ' Su zona de compra no sirvió (no se muestra).')
            + (e.venta_medido ? ` Zona de venta (${e.venta_dir === '<=' ? 'hasta' : 'desde'} ${e.fmt(e.venta)}): ${med(e.venta_medido)}.` : ' Su zona de venta no sirvió.') + ' Un día cualquiera: 60–78%.' + (NOTA_ZONA[e.id] ? ` ${NOTA_ZONA[e.id]}` : ''));
      lista.append(row);
    });
    const nota = el('p', 'ab-note', 'Indicadores de ciclo que marcan zonas (no el punto exacto: pueden durar meses). Medidos con toda la historia de BTC (2012–2019 y 2020–2025, sin mirar el futuro): estando en la zona de compra, un año después BTC estaba más arriba el 70–100% de las veces; en la de venta, el 0–59%; un día cualquiera, el 60–78%. Verde: zona de compra · rojo: de venta · la marca: hoy. Se volvió a medir todo lo descartado: sumaron los días desde el máximo, el Thermocap, los hash ribbons y la emisión de stablecoins y siete on-chain (CVDD, precio balanceado, RHODL, % de la oferta en ganancia, precio realizado de corto plazo, aSOPR y pérdida realizada); el Fear & Greed va con tu lógica (miedo = compra) aunque como zona a un año no fue parejo. Quedaron afuera: SOPR, aSOPR de 7 días, netflow de exchanges, Delta Price, NVT, stock-to-flow, funding, volatilidad, caída desde el máximo, RSI diario y semanal. Pasá el dedo o el mouse por cada uno para ver lo medido.');
    const det = el('details', 'ab-pos-det'); det.append(el('summary', '', 'ⓘ Cómo se lee'), nota);
    const est = estadoHoy(Z); ESTADO_PINTADO = est ? est.id : null;
    box.replaceChildren(...(est ? [estadoLinea(est)] : []), el('p', 'ab-tm-sec', 'Zonas del ciclo'), cab, lista, det);
  }
  function mvrvCapa(all, tf, on) {
    const vacio = () => G.mvrv.forEach((se) => se.setData([]));
    if (!on || !['1d', '1w', '1M'].includes(tf) || MON() !== 'BTC') { vacio(); return; }
    const o = mvrvDatos();
    if (!o || o.sin || !o.rp_sem || !o.rp_sem.length) { vacio(); return; }
    const sem = o.rp_sem, u = sem[sem.length - 1];
    const rpDia = (d) => {
      if (d >= u[0]) return u[1] + (o.rp_pend || 0) * Math.min(45, d - u[0]);
      if (d <= sem[0][0]) return null;
      let a = 0, b = sem.length - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (sem[m][0] <= d) a = m; else b = m; }
      const [d0, r0] = sem[a], [d1, r1] = sem[b];
      return r0 + (r1 - r0) * ((d - d0) / (d1 - d0 || 1));
    };
    const rps = all.map((b) => [b, rpDia(Math.floor(b.t / 86400000))]).filter((x) => x[1] !== null);
    MVRV_K.forEach(([k], i) => G.mvrv[i].setData(rps.map(([b, rp]) => ({ time: T2(b.t), value: rp * (o.mvrv_media + k * o.mvrv_desvio) }))));
  }
  function setTf(tf) {
    S.tf = tf; S.hz = null; S.plazo = VIEW_PLAZO[tf] || S.plazo;
    document.querySelectorAll('#tfs button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tf === tf)));
    placeTf(); draw();
  }

  // ---------- pantalla completa ----------
  // en el iPhone Safari no deja poner un elemento en pantalla completa: el grafico pasa a ocupar toda la ventana
  // con CSS. Donde se puede (compu, Android) ademas se pide la pantalla completa real.
  // ---------- modo claro / oscuro ----------
  // Sin elegir, sigue al sistema. El boton fija claro u oscuro en este navegador (y lo recuerda) y todo se redibuja
  // con los colores de ese tema (el grafico se rehace solo porque cambia su fondo).
  const sisOscuro = window.matchMedia('(prefers-color-scheme: dark)');
  function oscuro() { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : sisOscuro.matches; }
  if (!window.abOscuro) window.abOscuro = oscuro;
  const temaBtn = document.getElementById('tema-btn');
  const SOL = 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z';
  const LUNA = 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z';
  function pintarTema() {
    const on = oscuro();
    temaBtn.setAttribute('aria-pressed', String(on));
    temaBtn.setAttribute('aria-label', on ? 'Pasar a modo claro' : 'Pasar a modo oscuro');
    temaBtn.title = on ? 'Modo claro' : 'Modo oscuro';
    document.getElementById('tema-ico').setAttribute('d', on ? SOL : LUNA);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', abClimaBg(on ? '#000000' : '#ffffff'));
  }
  temaBtn.addEventListener('click', () => {
    const t = oscuro() ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('ab-tema', t); } catch (e) { /* sin almacenamiento: vale hasta recargar */ }
    pintarTema(); if (S.rows) draw();
  });
  // sin eleccion propia, si el sistema cambia de tema tambien se redibuja
  sisOscuro.addEventListener('change', () => { if (!document.documentElement.dataset.theme) { pintarTema(); if (S.rows) draw(); } });
  try { const t = localStorage.getItem('ab-tema'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; } catch (e) { /* idem */ }
  pintarTema();

  // color de la barra del navegador: el primero de la base del fondo Clima (segun el estado del mercado y el tema)
  function abClimaBg(fb) {
    const st = { up: 'up', down: 'dn' }[document.documentElement.dataset.mkt] || 'nd';
    const m = /#[0-9a-f]{3,8}/i.exec(getComputedStyle(document.documentElement).getPropertyValue(`--clima-${st}-base`));
    return m ? m[0] : fb;
  }
  const card = document.getElementById('grafico'), fsBtn = document.getElementById('fs-btn');
  const exBox = document.getElementById('ex-box'), exFsBtn = document.getElementById('ex-fs-btn');
  let exAbierto = exBox.open;                     // como estaba "Que estas viendo" antes de la pantalla completa
  // abierto fuera de pantalla completa: se extiende hacia abajo y el grafico conserva su alto (la escena deja de estar
  // fija y la pagina se alarga, en vez de achicar el grafico)
  // el alto del grafico con "Que estas viendo" cerrado (se va midiendo; al abrirlo ya se achico)
  let altoGraf = 0;
  if ('ResizeObserver' in window) new ResizeObserver(() => {
    if (exBox.open || S.fs) return;
    const c = document.getElementById('chart'), ch = c.getBoundingClientRect().height; if (ch > 120) altoGraf = ch + (parseFloat(getComputedStyle(c).marginTop) || 0);   // la fila incluye el margen
  }).observe(document.getElementById('chart'));
  function exLargo() {
    const on = exBox.open && !S.fs, h = document.documentElement;
    if (on && altoGraf) h.style.setProperty('--graf-fijo', `${Math.round(altoGraf)}px`);
    h.classList.toggle('ab-ex-largo', on);
  }
  exBox.addEventListener('toggle', exLargo);
  // con el toque se cambia el modo ANTES de que se abra o cierre (mismo cuadro): si no, se veia un cuadro con el grafico
  // achicado y otro con el alto de vuelta (el "salto" al abrir)
  exBox.querySelector('summary').addEventListener('click', () => {
    if (S.fs) return;
    const h = document.documentElement, abrir = !exBox.open;
    // la escena deja de estar fija (o vuelve a estarlo): se corrige el scroll para que el titulo quede donde se toco
    // (si no, con la pagina bajada saltaba al final y se veia la columna vacia)
    const sm = exBox.querySelector('summary'), y0 = sm.getBoundingClientRect().top;
    if (abrir && altoGraf) h.style.setProperty('--graf-fijo', `${Math.round(altoGraf)}px`);
    h.classList.toggle('ab-ex-largo', abrir);
    requestAnimationFrame(() => { const d = sm.getBoundingClientRect().top - y0; if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' }); });
  });
  const exPanel = (on) => { card.classList.toggle('ab-fs-ex', on); exFsBtn.setAttribute('aria-expanded', String(on)); };
  exFsBtn.addEventListener('click', () => exPanel(!card.classList.contains('ab-fs-ex')));
  // en pantalla completa el titulo no pliega el panel: en el celular lo cierra
  exBox.querySelector('summary').addEventListener('click', (e) => { if (!S.fs) return; e.preventDefault(); if (window.innerWidth < 900) exPanel(false); });
  let exX = null;
  exBox.addEventListener('touchstart', (e) => { exX = S.fs && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  exBox.addEventListener('touchend', (e) => {
    if (!exX) return; const t = e.changedTouches[0], dx = t.clientX - exX[0], dy = t.clientY - exX[1]; exX = null;
    if (dx > 60 && Math.abs(dx) > 2 * Math.abs(dy) && window.innerWidth < 900) exPanel(false);       // deslizar a la derecha lo cierra
  }, { passive: true });
  function setFs(on, native = true) {
    if (on && !S.fs) exAbierto = exBox.open;
    S.fs = on;
    exBox.open = on ? true : exAbierto;
    if (!on) exPanel(false);
    card.classList.toggle('ab-fs', on);
    document.documentElement.classList.toggle('ab-fs-on', on);
    exLargo();
    fsBtn.setAttribute('aria-pressed', String(on));
    fsBtn.textContent = on ? '✕' : '⤢';
    fsBtn.setAttribute('aria-label', on ? 'Salir de pantalla completa' : 'Ver el gráfico en pantalla completa');
    if (native) {
      try {
        if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
        else if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } catch (e) { /* sin pantalla completa real: queda la de CSS */ }
    }
    S.hz = null;
    requestAnimationFrame(() => { if (S.rows) { drawChart(S.rows, S.sum); placeTf(); placeSc(); } });
  }
  fsBtn.addEventListener('click', () => setFs(!S.fs));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (G.med || S.medir) { setMedir(false); return; }      // primero se borra la medicion
    if (S.fs && card.classList.contains('ab-fs-ex')) { exPanel(false); return; }   // despues, el panel de "Que estas viendo"
    if (S.fs) setFs(false);
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.fs) setFs(false, false); });
  if (S.fs) setFs(true, false);

  // botones de zoom: los gestos (arrastrar, pellizcar, estirar ejes, alto de paneles) los maneja el motor del grafico
  const defRange = () => {
    if (!G.chart || !G.d) return;
    rangoCentrado();
    G.centro = true;
    G.chart.priceScale('right').applyOptions({ autoScale: true });
  };
  document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    if (!G.chart) return;
    const ts = G.chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return;
    const len = Math.max(12, Math.min(600, (r.to - r.from) * (b.dataset.zoom === 'out' ? 1.4 : 1 / 1.4)));
    ts.setVisibleLogicalRange({ from: r.to - len, to: r.to });
  }));
  document.getElementById('fit').addEventListener('click', defRange);
  // escala logaritmica: en el diario y el de 4 h los movimientos grandes se comparan mejor en %
  const logBtn = document.getElementById('log-btn');
  function setLog(on) {
    S.log = on; logBtn.setAttribute('aria-pressed', String(on));
    if (G.chart) G.chart.priceScale('right').applyOptions({ mode: on ? LW.PriceScaleMode.Logarithmic : LW.PriceScaleMode.Normal });
  }
  logBtn.addEventListener('click', () => setLog(!S.log));
  logBtn.setAttribute('aria-pressed', String(S.log));
  // medir: % y velas entre dos puntos, como la regla de TradingView (con el mouse tambien Shift + arrastrar)
  const medirBtn = document.getElementById('medir-btn');
  function setMedir(on) {
    S.medir = on; medirBtn.setAttribute('aria-pressed', String(on));
    document.getElementById('chart').classList.toggle('is-midiendo', on);
    if (!on && G.med) { G.med = null; if (G.over) G.over.update(); }
  }
  medirBtn.addEventListener('click', () => setMedir(!S.medir));
  // iman (como en TradingView): la mira se pega a apertura/maximo/minimo/cierre y la regla tambien
  const imanBtn = document.getElementById('iman-btn');
  function setIman(on) {
    S.iman = on; imanBtn.setAttribute('aria-pressed', String(on));
    if (G.chart) G.chart.applyOptions({ crosshair: { mode: on ? LW.CrosshairMode.MagnetOHLC : LW.CrosshairMode.Normal } });
  }
  imanBtn.addEventListener('click', () => setIman(!S.iman));
  imanBtn.setAttribute('aria-pressed', String(S.iman));
  document.getElementById('foto-btn').addEventListener('click', () => foto());
  // teclas, con el mouse sobre el grafico (o en pantalla completa) y sin escribir en un campo
  document.addEventListener('keydown', (e) => {
    if (!G.chart || e.metaKey || e.ctrlKey || e.altKey || (!G.hoverBox && !S.fs)) return;
    const tg = e.target || {};
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName || '') || tg.isContentEditable) return;
    const ts = G.chart.timeScale(), r = ts.getVisibleLogicalRange();
    const tfs = ['5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M'], k = (e.key || '').toLowerCase();
    if ((k === 'arrowleft' || k === 'arrowright') && r) {
      const step = Math.max(1, (r.to - r.from) * 0.15) * (k === 'arrowleft' ? -1 : 1);
      ts.setVisibleLogicalRange({ from: r.from + step, to: r.to + step });
    } else if ((k === '+' || k === '=' || k === '-' || k === '_') && r) {
      const len = Math.max(12, Math.min(600, (r.to - r.from) * (k === '-' || k === '_' ? 1.4 : 1 / 1.4)));
      ts.setVisibleLogicalRange({ from: r.to - len, to: r.to });
    } else if (k === '0') defRange();
    else if (k === 'l') setLog(!S.log);
    else if (k === 'm') setMedir(!S.medir);
    else if (k === 'i') setIman(!S.iman);
    else if (k === 'f') setFs(!S.fs);
    else if (k >= '1' && k <= '6') setTf(tfs[Number(k) - 1]);
    else return;
    e.preventDefault();
  });

  document.querySelectorAll('.ab-more').forEach((d) => d.addEventListener('toggle', () => { if (d.open && S.rows) draw(); }));

  // ---------- en vivo (solo en la version local con --vivo: en claude.ai la pagina no puede conectarse a Binance) ----------
  function cerrarLive() {   // cierra el socket y limpia sus timers (nada queda colgado entre reconexiones)
    clearTimeout(wsRetry); clearInterval(wsPing); clearTimeout(wsVig); wsRetry = wsPing = wsVig = 0;
    const s0 = ws; ws = null; wsTf = null; if (s0) { try { s0.close(); } catch (e) { /* ya cerrado */ } }
  }
  // vigilante del silencio: sin ticks por 15 s con la pestaña visible se reconecta; si sigue mudo (acciones fuera de horario, sin trades)
  // espera el doble cada vez (15, 30, 60 s, tope 120 s). Un tick, o cambiar de activo/plazo, lo vuelve a 15 s. Un solo timer, limpiado en cerrarLive
  function vigilar(ms) {
    clearTimeout(wsVig);
    wsVig = setTimeout(() => {
      if (!window.abLive || document.hidden || !wsTf) return;
      const falta = wsEspera - (Date.now() - Math.max(wsTickAt, wsOpenAt));
      if (falta > 0) return vigilar(falta);        // llegaron ticks: se vuelve a mirar cuando se cumpla el silencio
      wsEspera = Math.min(wsEspera * 2, 120000); connectLive(true, true);
    }, ms || wsEspera);
  }
  function connectLive(force, silencio) {
    if (!window.abLive || document.hidden || (force !== true && wsTf === S.tf && wsMon === MON())) return;
    cerrarLive();
    if (!silencio) wsEspera = 15000;
    wsTf = S.tf; wsMon = MON(); liveBar = null; S.lastTick = undefined; wsTickAt = 0; wsOpenAt = Date.now();
    // MELI no cotiza en Binance: sus ticks salen de Bitget
    const bitget = MON() === 'MELI', BG_TF = { '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1H', '4h': '4H', '1d': '1D', '1w': '1W', '1M': '1M' };
    const sock = new WebSocket(bitget ? 'wss://ws.bitget.com/v2/ws/public' : `wss://fstream.binance.com/market/ws/${MON().toLowerCase()}usdt@kline_${S.tf}`);
    ws = sock; vigilar();
    if (bitget) {
      sock.onopen = () => sock.send(JSON.stringify({ op: 'subscribe', args: [{ instType: 'USDT-FUTURES', channel: `candle${BG_TF[S.tf]}`, instId: `${MON()}USDT` }] }));
      wsPing = setInterval(() => { if (sock.readyState === 1) sock.send('ping'); }, 25000);
    }
    sock.onmessage = (ev) => {
      if (ev.data === 'pong') return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      let k = m.k;
      if (bitget) { const d = m.data && m.data[m.data.length - 1]; if (!d) return; k = { t: +d[0], o: d[1], h: d[2], l: d[3], c: d[4], v: d[5] }; }
      if (!k || sock !== ws || wsMon !== MON()) return;   // del activo anterior (mensaje tardio, o todavia no llego el analisis del nuevo)
      wsTickAt = Date.now(); wsEspera = 15000;
      liveBar = { tf: wsTf, mon: wsMon, t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v };
      ticks++;
      const pe = root.querySelector('.ab-price');
      if (pe && pe.firstChild) {
        const prev = S.lastTick;
        if (liveBar.c !== prev) ponerPrecio(pe, fp(liveBar.c), prev === undefined ? 0 : liveBar.c > prev ? 1 : -1);
        if (prev !== undefined && liveBar.c !== prev) {
          // sin forzar el calculo de la pagina (void offsetWidth, hasta 4 veces por segundo): el color no tiene animacion
          // que reiniciar, se ve igual
          const up = liveBar.c > prev; pe.classList.toggle('ab-tick-up', up); pe.classList.toggle('ab-tick-dn', !up);
          clearTimeout(S.tickT); S.tickT = setTimeout(() => pe.classList.remove('ab-tick-up', 'ab-tick-dn'), 350);
        }
        S.lastTick = liveBar.c;
      }
      // el titulo de la pestaña y el contador, una vez por segundo (los ticks llegan cada 250 ms)
      if (Date.now() - (S.estT || 0) > 1000) {
        S.estT = Date.now(); document.title = `${fp(liveBar.c)} · ${MON()}`;
        document.getElementById('live-state').textContent = `● en vivo · análisis #${f0(window.abAnalyses || 1)} · ${f0(ticks)} ticks`;
        if (MINI.classList.contains('on')) miniPintar();
        rsAhoraVivo();
      }
      liveTick();
    };
    sock.onclose = () => { if (ws === sock) { wsTf = null; clearInterval(wsPing); clearTimeout(wsRetry); wsRetry = setTimeout(() => connectLive(), 3000); } };
  }
  // frescura del precio: "en vivo" / "hace X s" cerca del rotulo del heroe (celular)
  setInterval(() => {
    if (!window.abLive || document.hidden) return;
    const hv = document.getElementById('hero-vivo'), ahora = Date.now();
    if (!hv) return;
    const edad = wsTickAt ? Math.max(0, Math.round((ahora - wsTickAt) / 1000)) : -1;
    const txt = edad < 0 ? (wsTf ? 'conectando…' : '') : edad < 5 ? 'en vivo' : edad < 60 ? `hace ${edad} s` : `hace ${Math.round(edad / 60)} min`;
    const viejo = edad < 0 || edad >= 5;
    if (hv.dataset.t !== txt) { hv.dataset.t = txt; hv.replaceChildren(...(txt ? [el('i'), document.createTextNode(txt)] : [])); }
    hv.classList.toggle('viejo', viejo);
  }, 1000);
  // con la app en segundo plano no se mantiene el socket (bateria y datos); al volver se reabre
  document.addEventListener('visibilitychange', () => { if (document.hidden) cerrarLive(); else connectLive(true); });

  // al agrandar o achicar un modulo se redibuja a su tamano nuevo (solo cuando cambia el tamano, no el contenido)
  (function watchSizes() {
    if (!window.ResizeObserver) return;
    const seen = new WeakMap();
    let t = null;
    const ro = new ResizeObserver((entries) => {
      let changed = false;
      entries.forEach((e) => {
        const w = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height), prev = seen.get(e.target);
        const isChart = e.target.id === 'chart';
        if (prev && !isChart && Math.abs(prev.w - w) > 2) changed = true;
        seen.set(e.target, { w, h });
      });
      if (changed) { clearTimeout(t); t = setTimeout(() => { if (S.rows) draw(); }, 120); }
    });
    document.querySelectorAll('#analista .ab-card, #analista .ab-more, #chart').forEach((n) => ro.observe(n));
  })();


  // la cripto que se analiza (la version JS puede elegir ZEC) y precio con los decimales que hacen falta
  // el activo a la vista: del contexto de la app (app.js) o BTC en la pagina del servidor
  function MON() { return window.abActivo ? window.abActivo.get() : window.abMoneda || 'BTC'; }
  const ES_CRIPTO = (m) => ['BTC', 'ZEC', 'SOL', 'XRP'].includes(m);     // el plan de compras y las posiciones son solo de estas
  // ---------- foco en los paneles (activos, termometro, avisos): al abrir va al primer control, Tab da la vuelta adentro
  // y al cerrar vuelve al boton que lo abrio (con lector de pantalla o teclado no se pierde en la pagina de atras)
  function abFoco(panel, abierto) {
    if (abierto) {
      panel._prev = document.activeElement;
      const f = panel.querySelector('button, [href], input, select, [tabindex]:not([tabindex="-1"])');
      if (f) setTimeout(() => f.focus({ preventScroll: true }), 30);
    } else if (panel._prev && document.contains(panel._prev) && panel.contains(document.activeElement)) {
      panel._prev.focus({ preventScroll: true }); panel._prev = null;
    } else panel._prev = null;
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const p = [...document.querySelectorAll('.ab-act-panel.on, .ab-tm-panel.on, .ab-nt-modal, .ab-repro:not([hidden])')].find((n) => !n.hidden && getComputedStyle(n).position === 'fixed');
    if (!p) return;
    const fs = [...p.querySelectorAll('button, [href], input, select, [tabindex]:not([tabindex="-1"])')].filter((n) => !n.disabled && n.offsetParent !== null);
    if (!fs.length) return;
    const [a, z] = [fs[0], fs[fs.length - 1]];
    if (!p.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
    else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  });
  // ---------- panel lateral: todos los activos con su precio en vivo (solo en la app, que tiene varios activos) ----------
  (function panelActivos() {
    const A = window.abActivo, panel = document.getElementById('act-panel'), fondo = document.getElementById('act-fondo');
    const sel = document.getElementById('app-moneda-sel'), lista = document.getElementById('act-list'), btn = document.getElementById('act-btn');
    if (!A || !panel || !sel) return;
    btn.hidden = false;
    const borde = document.getElementById('act-borde'), chipT = document.getElementById('act-chip-t');
    borde.hidden = false;
    const ponerChip = () => { const o = [...sel.options].find((x) => x.value === A.get()); chipT.textContent = o ? o.textContent : A.get(); };
    ponerChip(); A.subscribe(ponerChip);
    borde.addEventListener('click', () => abrir());
    const P = {}, filas = {};               // precio y apertura de 24 h de cada activo; la fila de cada uno
    // los grupos y nombres salen del desplegable (asi lo que se agregue ahi aparece aca)
    const grupos = [{ titulo: 'Criptos', items: [] }];
    [...sel.children].forEach((ch) => {
      if (ch.tagName === 'OPTGROUP') grupos.push({ titulo: ch.label, items: [...ch.children] });
      else grupos[0].items.push(ch);
    });
    grupos.forEach((g) => {
      if (!g.items.length) return;
      lista.append(el('p', 'ab-act-g', g.titulo));
      g.items.forEach((o) => {
        const m = o.value, nombre = (o.textContent.split('·')[1] || '').trim();
        const b = el('button', 'ab-act-row'); b.type = 'button';
        const izq = el('span'); izq.append(el('b', '', m), el('i'), el('small', '', nombre));
        const pr = el('span', 'ab-act-p ab-esq', ''), ch = el('span', 'ab-act-c', '');
        b.append(izq, pr, ch);
        b.addEventListener('click', () => { if (!fijo) cerrar(); A.set(m); });
        lista.append(b); filas[m] = { b, pr, ch, listo: izq.querySelector('i') };
      });
    });
    // sin precio a los 15 s (sin conexion): el guion de siempre en vez del esqueleto
    setTimeout(() => Object.values(filas).forEach((f) => { if (f.pr.classList.contains('ab-esq')) { f.pr.classList.remove('ab-esq'); f.pr.textContent = '—'; } }), 15000);
    function pintar(m) {
      const f = filas[m], x = P[m];
      if (!f || !x) return;
      const antes = f.pr.dataset.v ? +f.pr.dataset.v : null;
      if (antes === x.c && f.o === x.o) return;            // el mismo precio: no se toca la pantalla
      f.o = x.o; f.pr.classList.remove('ab-esq'); f.pr.textContent = fp(x.c); f.pr.dataset.v = x.c;
      if (antes !== null && antes !== x.c) { f.pr.classList.remove('sube', 'baja'); f.pr.classList.add(x.c > antes ? 'sube' : 'baja'); clearTimeout(f.tm); f.tm = setTimeout(() => f.pr.classList.remove('sube', 'baja'), 700); }
      const c = x.o > 0 ? (x.c / x.o - 1) * 100 : null;
      f.ch.textContent = c === null ? '' : sg(c, 2); f.ch.className = 'ab-act-c' + (c > 0 ? ' up' : c < 0 ? ' dn' : '');
    }
    function marcar() {
      Object.entries(filas).forEach(([m, f]) => { f.b.setAttribute('aria-current', String(m === A.get())); f.listo.textContent = A.listo(m) ? '✓' : ''; });
    }
    // en vivo: Binance (un solo WebSocket con todos) y Bitget para MELI; si no llega nada, cada 15 s por pedido comun
    let ws = null, wsBg = null, ping = null, rep = null;
    const llegada = {};
    // los precios llegan de a uno (16 activos, varias veces por segundo): se pintan juntos, a lo sumo 3 veces por segundo
    // (antes ~140 cambios por segundo en la pantalla)
    const sucios = new Set(); let cuadro = 0;
    const nuevo = (m, c, o) => {
      if (!(c > 0)) return; P[m] = { c, o }; llegada[m] = Date.now(); sucios.add(m);
      if (!cuadro) cuadro = setTimeout(() => requestAnimationFrame(() => { cuadro = 0; sucios.forEach(pintar); sucios.clear(); }), 330);
    };
    async function porPedido(m) {
      try {
        if (m === 'MELI') { const d = (await (await fetch('https://api.bitget.com/api/v2/mix/market/ticker?symbol=MELIUSDT&productType=usdt-futures', { cache: 'no-store' })).json()).data[0]; nuevo(m, +d.lastPr, +d.open24h); }
        else { const d = await (await fetch(`https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=${m}USDT`, { cache: 'no-store' })).json(); nuevo(m, +d.lastPrice, +d.openPrice); }
      } catch (e) { /* se prueba en la proxima vuelta */ }
    }
    // todos los precios de Binance en un pedido (pesa 2; uno por activo eran 16 pedidos). El cambio de 24 h se calcula
    // contra la apertura que ya se tenia (del WebSocket o del ultimo analisis)
    async function porLote(ms) {
      try {
        const l = await (await fetch('https://fapi.binance.com/fapi/v2/ticker/price', { cache: 'no-store' })).json();
        const por = new Map((Array.isArray(l) ? l : []).map((x) => [x.symbol, +x.price]));
        ms.forEach((m) => { const c = por.get(`${m}USDT`), o = (P[m] && P[m].o) || (A.precio(m) || {}).o; if (c > 0) nuevo(m, c, o > 0 ? o : c); else porPedido(m); });
      } catch (e) { ms.forEach(porPedido); }
    }
    function conectar() {
      desconectar();                     // nunca dos conexiones a la vez (al pasar de celular a compu con el panel abierto)
      const syms = A.todos().filter((m) => m !== 'MELI').map((m) => `${m.toLowerCase()}usdt@miniTicker`).join('/');
      try {
        ws = new WebSocket(`wss://fstream.binance.com/market/stream?streams=${syms}`);
        ws.onmessage = (e) => { try { const d = JSON.parse(e.data).data; if (d && d.s) nuevo(d.s.replace('USDT', ''), +d.c, +d.o); } catch (x) { /* mensaje raro */ } };
      } catch (e) { ws = null; }
      try {
        wsBg = new WebSocket('wss://ws.bitget.com/v2/ws/public');
        wsBg.onopen = () => { wsBg.send(JSON.stringify({ op: 'subscribe', args: [{ instType: 'USDT-FUTURES', channel: 'ticker', instId: 'MELIUSDT' }] })); ping = setInterval(() => { try { wsBg.send('ping'); } catch (x) { /* cerrado */ } }, 25000); };
        wsBg.onmessage = (e) => { if (e.data === 'pong') return; try { const d = (JSON.parse(e.data).data || [])[0]; if (d && d.lastPr) nuevo('MELI', +d.lastPr, +d.open24h); } catch (x) { /* idem */ } };
      } catch (e) { wsBg = null; }
      const vuelta = () => {
        const viejos = A.todos().filter((m) => Date.now() - (llegada[m] || 0) > 15000), bn = viejos.filter((m) => m !== 'MELI');
        if (bn.length > 2) porLote(bn); else bn.forEach(porPedido);
        if (viejos.includes('MELI')) porPedido('MELI');
      };
      rep = setTimeout(function otra() { vuelta(); rep = setTimeout(otra, 15000); }, 3500);
    }
    function desconectar() {
      [ws, wsBg].forEach((w) => { try { if (w) w.close(); } catch (e) { /* ya cerrado */ } });
      ws = wsBg = null; clearInterval(ping); clearTimeout(rep);
    }
    const abierto = () => !panel.hidden;
    // en la compu: fijo a la derecha, siempre visible y con los precios en vivo (se cortan con la pestaña oculta)
    // siempre oculto (como una terminal: el grafico y el analisis usan todo el ancho); se abre con el selector de activo
    const MQ = window.matchMedia('not all');
    let fijo = false;
    function ponerFijo() {
      const quiere = MQ.matches;
      if (quiere === fijo) return;
      fijo = quiere;
      document.documentElement.classList.toggle('ab-panel-fijo', fijo);
      if (fijo) {
        fondo.classList.remove('on'); fondo.hidden = true; borde.hidden = true; document.body.style.overflow = '';
        panel.setAttribute('role', 'complementary'); panel.removeAttribute('aria-modal');
        A.todos().forEach((m) => { if (!P[m]) { const r = A.precio(m); if (r) { P[m] = r; pintar(m); } } });
        marcar(); panel.hidden = false; panel.classList.add('on');
        if (!document.hidden) conectar();
      } else {
        panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true');
        panel.classList.remove('on'); panel.hidden = true; borde.hidden = false; desconectar();
      }
      requestAnimationFrame(() => { if (S.rows && pagina === 'grafico') { drawChart(S.rows, S.sum); placeTf(); placeSc(); } });        // el grafico y lo demas se acomodan al ancho nuevo
    }
    function abrir() {
      if (fijo) { const act = filas[A.get()]; if (act) { act.b.scrollIntoView({ block: 'nearest' }); act.b.focus({ preventScroll: true }); } return; }
      if (abierto()) return;
      // mientras llega el precio en vivo: el del ultimo analisis de cada uno
      A.todos().forEach((m) => { if (!P[m]) { const r = A.precio(m); if (r) { P[m] = r; pintar(m); } } });
      marcar(); panel.hidden = false; fondo.hidden = false; document.getElementById('act-borde').hidden = true;
      requestAnimationFrame(() => { panel.classList.add('on'); fondo.classList.add('on'); });
      document.body.style.overflow = 'hidden'; conectar(); abFoco(panel, true);
      const act = filas[A.get()]; if (act) act.b.scrollIntoView({ block: 'nearest' });
    }
    function cerrar() {
      if (fijo || !abierto()) return;
      abFoco(panel, false); panel.classList.remove('on'); fondo.classList.remove('on'); document.body.style.overflow = '';
      desconectar();
      setTimeout(() => { panel.hidden = true; fondo.hidden = true; document.getElementById('act-borde').hidden = false; }, 230);
    }
    btn.addEventListener('click', abrir);
    document.getElementById('act-x').addEventListener('click', cerrar);
    fondo.addEventListener('click', cerrar);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && abierto()) cerrar(); });
    document.addEventListener('visibilitychange', () => {
      if (fijo) { if (document.hidden) desconectar(); else if (!ws) conectar(); return; }
      if (document.hidden && abierto()) cerrar();
    });
    ponerFijo();
    if (MQ.addEventListener) MQ.addEventListener('change', ponerFijo); else MQ.addListener(ponerFijo);
    A.subscribe(marcar);
    // gesto: arrastrar desde el borde derecho hacia la izquierda abre; dentro del panel, hacia la derecha cierra
    let t0 = null;
    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { t0 = null; return; }
      const x = e.touches[0].clientX, y = e.touches[0].clientY;
      if (document.documentElement.classList.contains('ab-fs-on')) { t0 = null; return; }     // en pantalla completa el borde es del grafico
      if (!abierto() && x > window.innerWidth - 22) t0 = { x, y, modo: 'abrir' };
      else if (abierto() && panel.contains(e.target)) t0 = { x, y, modo: 'cerrar' };
      else t0 = null;
    }, { passive: true, capture: true });
    document.addEventListener('touchmove', (e) => {
      if (!t0) return;
      const dx = e.touches[0].clientX - t0.x, dy = e.touches[0].clientY - t0.y;
      if (Math.abs(dy) > 30 && Math.abs(dy) > Math.abs(dx)) { t0 = null; return; }    // es un scroll vertical
      if (t0.modo === 'abrir' && dx < -8) { e.preventDefault(); e.stopPropagation(); if (dx < -45) { t0 = null; abrir(); } }
      else if (t0.modo === 'cerrar' && dx > 60 && Math.abs(dx) > 2 * Math.abs(dy)) { t0 = null; cerrar(); }
    }, { passive: false, capture: true });
    document.addEventListener('touchend', () => { t0 = null; }, { passive: true, capture: true });
  })();
  function fp(x) { return x === null || x === undefined ? '—' : Math.abs(x) >= 1000 ? f0(x) : Math.abs(x) >= 10 ? ar.format(',.2f')(x) : ar.format(',.4f')(x); }

  // firma por seccion: si lo que la dibuja (filas + estado de la pagina) no cambio desde el analisis anterior, no se reconstruye.
  // Solo se mira desde draw(): los clics que redibujan una seccion la llaman directo
  const FIRMAS = {};
  const cambio = (clave, ...partes) => { const f = JSON.stringify([S.plazo, S.tf, MON(), window.abOscuro ? window.abOscuro() : 0, window.innerWidth, partes]); if (FIRMAS[clave] === f) return false; FIRMAS[clave] = f; return true; };
  function draw() {
    const res = dash.data('analisis');
    const chart = document.getElementById('chart');
    if (ghostTimer) { clearInterval(ghostTimer); ghostTimer = null; }
    { const hv = document.getElementById('hero-verd'); if (hv && hv.classList.contains('ab-hero-err')) { hv.className = 'ab-hero-verd'; hv.textContent = ''; } }
    if (res.status !== 'ok') {
      root.classList.remove('ab-error');
      root.classList.add('ab-cargando');            // esqueletos tambien al elegir un activo que todavia no tiene analisis
      // el nombre del activo nuevo ya; el precio y las cifras del anterior quedan tapadas hasta que llegue su analisis
      document.getElementById('ab-title').textContent = `Analista ${MON()}`;
      const lbl = document.getElementById('moneda-lbl'); if (lbl) lbl.textContent = MON();
      chart.replaceChildren();
      if (res.status === 'error') {   // sin filas y con error del worker: se corta el esqueleto y se ofrece reintentar
        root.classList.remove('ab-cargando'); root.classList.add('ab-error'); document.querySelectorAll('#analista .dash-skeleton, #chart.dash-skeleton').forEach((e) => e.classList.remove('dash-skeleton'));
        ['hero-k', 'hero-verd', 'hero-sub'].forEach((id) => { const n = document.getElementById(id); if (n) n.textContent = ''; });
        { const hv = document.getElementById('hero-verd'); if (hv) { hv.className = 'ab-hero-verd ab-hero-err'; hv.textContent = 'No se pudo cargar el análisis'; } }
        const f = el('div', 'ab-fail'); f.setAttribute('role', 'alert');
        const rb = el('button', 'ab-fail-btn', 'Reintentar'); rb.type = 'button'; rb.addEventListener('click', () => { rb.disabled = true; rb.textContent = 'Reintentando…'; dash.refresh(); });
        f.append(el('i'), 'No se pudo cargar · ', rb); chart.append(f);
      }
      return;
    }
    document.querySelectorAll('#analista .dash-skeleton').forEach((e) => e.classList.remove('dash-skeleton'));
    root.classList.remove('ab-cargando', 'ab-error');
    const rows = res.data;
    const sum = pick(rows, 'resumen')[0];
    S.rows = rows; S.sum = sum;
    const nA = window.abAnalyses || 1;
    if (S.lastA && nA !== S.lastA) { root.classList.remove('ab-fresh'); requestAnimationFrame(() => root.classList.add('ab-fresh')); }   // reinicia la animacion sin forzar un layout
    S.lastA = nA;
    document.querySelectorAll('#tfs button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tf === S.tf)));
    root.style.setProperty('--ab-c0', dash.colors[0]); root.style.setProperty('--ab-c2', dash.colors[2]);
    drawHeader(rows, sum);
    drawPlazos(rows);
    drawStory(rows);
    drawPrediction(rows, sum);
    // lo de "Detalle técnico" se dibuja solo con el cajon abierto (al abrirlo se pone al dia): los calculos siguen llegando en las filas
    if (detAbierto()) {
      drawMovimiento(rows);
      try { drawCalendario(rows); } catch (e) { /* sin calendario: no frena lo demas */ }
      drawQuePasa(rows, sum);
    } else { CALV.rows = rows; const cx = pick(rows, 'contexto'); if (cx.length) CALV.fed = cx.find((c) => c.clave === 'fed_tasas') || null; }
    drawTermometro(rows);
    const pi = pick(rows, 'piso')[0];
    if (pi && pi.modelo) { PISO = pi.modelo; try { localStorage.setItem('ab-piso', JSON.stringify(PISO)); } catch (e) { /* sin almacenamiento */ } drawPosiciones(); }
    if (window.abNotif) window.abNotif.filas(rows);
    drawCompras();
    if (detAbierto()) drawLearningSiCambia(rows);
    drawChart(rows, sum);
    document.getElementById('ond-tf').textContent = TF_TXT[S.tf]; document.getElementById('ind-tf').textContent = TF_TXT[S.tf];
    if (detAbierto()) { limpiarContexto(rows); Object.keys(PEREZOSOS).forEach(perezoso); }
    plegarNotas();
    placeTf(); placeSc();
    connectLive();
    G.rows = rows; drawConclusion(rows); if (detAbierto()) drawCreoVivo(rows);
    drawCentro(rows, sum);
    plazosBordes(); if (MINI.classList.contains('on')) miniPintar();
    plegarNotas();
    if (first) { first = false; setTimeout(() => root.classList.remove('ab-first'), 1800); }
  }
  // En resumen: la prediccion de la proxima hora, los indicadores del marco elegido y el termometro (ciclo), juntos y
  // con su plazo. Si apuntan para lados distintos se dice por que, en vez de dejar que parezcan contradecirse.
  // ---------- analisis central (fila 'central' de analisis.js): 5 puntos en la temporalidad elegida ----------
  const CE_PLAZO = { '5m': '5 min', '15m': '15 min', '1h': '1 hora', '4h': '4 horas', '1d': '1 día', '1w': '1 semana', '1M': '1 mes' };
  const okv = (x) => x !== null && x !== undefined;
  // Portada móvil. Las filas usan las mismas probabilidades de cierre que el análisis.
  const pulse = document.getElementById('pulse');
  const pulseEl = id => document.getElementById('pulse-' + id);
  const pulseList = pulseEl('list');
  const pulsePeriods = ['5 min','15 min','1 hora','4 horas','1 día','1 semana','1 mes'];
  for (const period of pulsePeriods) {
    const button = el('button');
    button.type = 'button'; button.dataset.period = period;
    button.append(el('span','',period), el('b'), el('i'), el('b'));
    button.addEventListener('click', () => setPlazo(period));
    pulseList.append(button);
  }
  // Relieve decorativo sin escala ni datos de mercado.
  const art = d3.select('#pulse-art');
  for (let i = 0; i < 37; i++) {
    art.append('path').attr('d', `M ${80+i*5} 260 C ${320+i*2} ${198-i*2}, ${168+i*5} ${130-i*4}, 410 ${38+i*4}`)
      .attr('stroke','white').attr('stroke-opacity',.14 + i*.007).attr('stroke-width',.9).attr('fill','none');
  }
  pulseEl('explain').addEventListener('click', () => root.querySelector('[data-tab="analisis"]').click());
  pulseEl('history').addEventListener('click', e => {
    const open = root.classList.toggle('history-open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
    e.currentTarget.lastElementChild.textContent = open ? '−' : '＋';
    if (open) e.currentTarget.scrollIntoView({block:'start'});
  });
  const btnCasos = document.getElementById('casos-toggle');
  const listaCasos = document.getElementById('casos-lista');
  let verCasos = false;
  btnCasos.addEventListener('click', () => {
    verCasos = !verCasos;
    btnCasos.setAttribute('aria-pressed', String(verCasos));
    G.centro = true;
    draw();
  });
  const porcentajeRuta = r => f1(r.prob*100)+' %';
  const colorRuta = (P,i) => [P.c0,P.c1,P.c2][i];
  const lapsoRuta = m => m === 0 ? 'ahora' : m%1440===0 ? m/1440+' d' : m%60===0 ? m/60+' h' : m+' min';
  function ventanaRuta(z,r) {
    if (r.u===r.v) return '';
    if (!r.ventana) return 'Sin ventana de giro fiable';
    const [a,b]=r.ventana.map(v=>lapsoRuta(v*z.minutos));
    return (r.u>0?'Máximo':'Mínimo')+' posible entre '+a+' y '+b;
  }
  function rutaActual(rows) {
    const zs = pick(rows,'trayectoria');
    // La vista mensual comparte la trayectoria de la semana al mes.
    return zs.find(z=>z.inicio===S.plazo) || zs.find(z=>z.fin===S.plazo);
  }
  function explicarRuta(rows) {
    const z=rutaActual(rows), nodo=document.getElementById('pulse-ruta');
    nodo.replaceChildren();
    if (!z) return;
    const r=z.rutas.find(r=>r.k===z.elegida);
    if (!r) { nodo.textContent='Sin un recorrido dominante entre '+z.inicio+' y '+z.fin+'.'; return; }
    const giro=r.u!==r.v;
    const lectura=(r.u>0?'Suba':'Baja')+' hacia '+fp(r.primero)+' USDT a '+z.inicio+
      (giro?' y posible reversión hacia ':' y cierre del mismo lado cerca de ')+fp(r.segundo)+' USDT a '+z.fin+'.';
    nodo.append(el('b','', 'Escenario conjunto · '+porcentajeRuta(r)), el('div','',lectura));
    if (giro) nodo.append(el('div','',ventanaRuta(z,r)+'.'));
    nodo.append(el('small','','Probabilidad de ambos cierres respecto de '+fp(z.precio)+' USDT. Los niveles son orientativos.'));
  }
  function panelCasos(rows,P) {
    const z=rutaActual(rows);
    listaCasos.hidden=!verCasos;
    listaCasos.replaceChildren();
    if (!verCasos) return null;
    if (!z) {
      listaCasos.textContent='Sin escenarios para este plazo. Puede haber una señal en pausa o datos insuficientes.';
      return null;
    }
    const visibles=z.rutas.filter(r=>z.orden.indexOf(r.k)<3);
    listaCasos.append(el('b','',z.inicio+' → '+z.fin+' · desde '+fp(z.precio)+' USDT'));
    visibles.forEach((r,i)=>{
      const fila=el('div','ruta-fila'), p=el('b','',porcentajeRuta(r));
      p.style.color=colorRuta(P,i);
      const nivel=(v,x)=>(v>0?'↑ ':'↓ ')+fp(x);
      const texto=el('span','',nivel(r.u,r.primero)+' → '+nivel(r.v,r.segundo));
      if (r.u!==r.v) texto.append(el('small','',ventanaRuta(z,r)));
      fila.append(p,texto); listaCasos.append(fila);
    });
    const resto=1-visibles.reduce((s,r)=>s+r.prob,0);
    listaCasos.append(el('small','','Otros casos '+f1(Math.max(0,resto)*100)+' %. Cada flecha compara el cierre con el precio inicial. Las líneas unen niveles de referencia, sin predecir el minuto del giro.'));
    return visibles.length ? {...z,rutas:visibles} : null;
  }
  function dibCasos(ctx,w,h,d,P) {
    const z=d.ruta;
    if (!z) return;
    const paso=z.minutos*60000, x0=X(d.lastT), x1=X(d.lastT+z.a*paso), x2=X(d.lastT+z.b*paso);
    if ([x0,x1,x2].some(x=>x===null) || x2<0 || x0>w) return;
    const etiquetas=[];
    ctx.save();
    z.rutas.forEach((r,i)=>{
      const col=colorRuta(P,i), y0=Y(z.precio), y1=Y(r.primero), y2=Y(r.segundo);
      if ([y0,y1,y2].some(y=>y===null)) return;
      ctx.lineWidth=i===0?2.4:1.7; ctx.strokeStyle=col; ctx.fillStyle=col;
      ctx.setLineDash([[],[6,3],[2,3]][i]);
      ctx.beginPath(); ctx.moveTo(x0,y0); ctx.lineTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      ctx.setLineDash([]);
      for (const [x,y] of [[x1,y1],[x2,y2]]) {ctx.beginPath(); ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();}
      if (x2<=w && y2>=0 && y2<=h) etiquetas.push({y:y2,r,col});
    });
    etiquetas.sort((a,b)=>a.y-b.y);
    let prev=0;
    etiquetas.forEach(({y,r,col},i)=>{
      const yy=Math.min(h-12-22*(etiquetas.length-1-i),Math.max(prev+22,y));
      prev=yy;
      ctx.strokeStyle=col;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x2,y);ctx.lineTo(x2+7,yy);ctx.stroke();
      pillC(ctx,x2+7,yy,porcentajeRuta(r),col,true,'start',w);
    });
    ctx.restore();
  }
  function paintPulse(rows, sum, c) {
    explicarRuta(rows);
    const periods = pick(rows,'plazo');
    const active = c && (c.plazo || CE_PLAZO[c.tf]);
    pulseEl('period').textContent = c ? [document.getElementById('rs-t').textContent, hastaFrase(c)].filter(Boolean).join(' · ') : '';
    pulseEl('call').textContent = c ? document.getElementById('rs-dir').textContent : 'Sin pronóstico';
    pulseEl('change').textContent = okv(sum.cambio_24h) ? sg(num(sum.cambio_24h),2) + ' · 24 h' : '';
    for (const b of pulseList.children) {
      const name = b.dataset.period;
      const p = periods.find(x => x.plazo === name);
      const has = p && okv(p.sube);
      const u = has ? Math.round(num(p.sube)) : null;
      b.disabled = !has && !pick(rows,'central').some(x => x.tf === PLAZO_VIEW[name]);
      b.setAttribute('aria-pressed',String(active === name));
      b.setAttribute('aria-label',has ? `${name}, sube ${u}%, baja ${100-u}%` : name + ', sin datos');
      b.children[1].textContent = has ? u + '%' : '—';
      b.children[3].textContent = has ? (100-u) + '%' : '—';
      b.style.setProperty('--up-share',has ? num(p.sube)+'%' : '0%');
    }
    pulseEl('levels').hidden = !c;
    if (!c) return;
    pulseEl('unit').textContent = (active || c.tf) + ' · USDT';
    pulseEl('low').textContent = okv(c.soporte) ? fp(num(c.soporte)) : '—';
    pulseEl('high').textContent = okv(c.resistencia) ? fp(num(c.resistencia)) : '—';
    const p = periods.find(x => x.plazo === active);
    pulseEl('band').textContent = okv(c.rango_min) && okv(c.rango_max)
      ? fp(num(c.rango_min)) + ' – ' + fp(num(c.rango_max)) + ' · ' + rangoLeyenda(p,c) : '';
    const source = p?.fuente_sube === 'modelo' ? 'Modelo de dirección de ' + MON() : 'Casos históricos de ' + MON();
    const reason = p?.contexto_motivo ? 'Señal en pausa · ' + p.contexto_motivo : p?.sin_ventaja_vivo ? 'Sin ventaja en vivo' : p?.sin_ventaja ? 'Sin ventaja comprobada'
      : p?.veredicto === 'Casi moneda' ? 'Señal débil' : 'Sesgo de cierre';
    const mercado = [c.regimen_actual, okv(c.volumen_actual) ? 'Volumen ×' + num(c.volumen_actual).toFixed(1).replace('.', ',') : ''];
    const lado = c.direccion_final === 'sube' ? 1 : c.direccion_final === 'baja' ? -1 : 0;
    if (lado && !c.direccion_silenciada) {
      const votos = Object.entries(c.contexto_puntos || {});
      for (const signo of [1,-1]) {
        const nombres = votos.filter(([,v]) => signo*lado*v > 0).map(([k]) => k);
        if (nombres.length) mercado.push((signo > 0 ? 'A favor: ' : 'En contra: ') + nombres.join(', '));
      }
    }
    const control = p?.control_hora;
    if (control) {
      mercado.push((control.activo ? 'Ajuste adaptativo' : 'Control horario') + ' · 24 h ' + control.regimen);
      if (control.n >= 30) mercado.push(control.aciertos + '/' + control.n + ' señales acertadas en este régimen (simulación de 13 semanas)');
    }
    pulseEl('evidence').textContent = p && okv(p.sube) ? [source,reason,...mercado].filter(Boolean).join(' · ') : '';
    pulseEl('risk').textContent = ['rs-aviso','rs-riesgo','rs-ciclo'].map(id => document.getElementById(id)).filter(n => !n.hidden).map(n => n.textContent).join(' · ');
  }
  function drawCentro(rows, sum) {
    const sec = document.getElementById('centro'), todas = pick(rows, 'central');
    const c = todas.find((x) => x.plazo === S.plazo) || todas.find((x) => x.tf === PLAZO_VIEW[S.plazo] && !x.plazo);
    drawRespuesta(rows, sum, c);
    paintPulse(rows, sum, c);
    // "Por qué / qué mueve / cuánto le creo" solo se rehace si cambió algo de lo que lo arma (el calendario, con una suma de control: no se serializa entero)
    { const suma = (xs) => xs.reduce((a, r) => a + (num(r.t) || 0) + (num(r.actual) || 0) + (num(r.previsto) || 0), 0);
      const fz = [c, pick(rows, 'plazo').find((r) => r.plazo === S.plazo), pick(rows, 'termometro')[0], (pick(rows, 'explicacion').find((e) => e.plazo === S.plazo && e.tipo === 'porque') || {}).texto, pick(rows, 'movimiento')[0],
        suma(pick(rows, 'calendario')), suma(pick(rows, 'evento')), TRACK && TRACK.actualizado, MEDIC && MEDIC.actualizado, Math.floor(Date.now() / 6e4)];
      drawPartes(rows, c); if (cambio('esencial', ...fz)) drawEsencial(rows, c); }
    sec.hidden = !c;
    { const parcial = !pick(rows, 'plazo').length;   // solo el grafico adelantado, sin analisis: esqueleto; con analisis completo sin fila central, un texto
      root.classList.toggle('ab-sin-resp', !c && parcial); document.getElementById('rs-sin').hidden = !!c || parcial; }
    if (!c) return;
    document.getElementById('ce-k').textContent = `${MON()} · ${TF_TXT[c.tf] || c.tf}${hastaTxt(c)}`;
    const lista = (punto) => {
      const todas = c.factores.filter((f) => f[0] === punto), fs = todas.filter((f) => !apagada(f)).sort((a, b) => b[2] - a[2]), ap = todas.filter(apagada);
      if (!todas.length) return null;
      const d = el('details'), ul = el('ul', 'ab-ce-f');
      d.append(el('summary', '', `${punto === 'fuerza' ? 'Qué pesa en el movimiento' : 'Por qué'} (${fs.length} ${fs.length === 1 ? 'señal' : 'señales'})`), ul);
      if (ap.length) d.append(apagadasLinea(ap));
      fs.forEach(([, lado, peso, txt]) => { const li = el('li', punto === 'fuerza' ? (lado > 0 ? 'fuerte' : '') : lado > 0 ? 'sube' : 'baja'); li.append(el('span', '', txt), el('i', '', `${lado > 0 ? '+' : '−'}${String(peso).replace('.', ',')}`)); ul.append(li); });
      return d;
    };
    const bloque = (id, cls, k, lineas, extra) => {
      const b = document.getElementById(id); b.className = `ab-ce-p ${cls}`.trim();
      b.replaceChildren(el('h3', '', k), ...lineas.filter(Boolean).map((t) => (typeof t === 'string' ? el('span', '', t) : t)), ...(extra || []).filter(Boolean));
    };
    // precios cortos para la fila de respuestas: 91,8k (de 10.000 para arriba), si no el precio comun
    const fk = (x) => (x >= 10000 ? `${f1(x / 1000)}k` : fp(x));
    const par = (a, b) => (a >= 10000 && b >= 10000 ? `${f1(a / 1000)}–${f1(b / 1000)}k` : `${fk(a)}–${fk(b)}`);
    const hs = pick(rows, 'horas')[0];
    // 0. la fila de respuestas
    const tira = document.getElementById('ce-tira'), vzc = veredictoPlazo(rows, c);   // la direccion sale del plazo, no de los puntos
    const celda = (k, cls, lbl, val, nota) => {
      const d = el('div', `ab-ce-c ${cls}`.trim()); d.setAttribute('role', 'listitem'); d.dataset.k = k;
      const b = el('b', '', val); if (nota) b.append(el('i', '', nota));
      d.append(el('small', '', lbl), b); return d;
    };
    tira.replaceChildren(
      celda('fz', c.fuerza === 'alta' ? 'fuerte' : '', 'Mov. fuerte', c.fuerza === 'alta' ? 'Sí' : c.fuerza === 'media' ? 'Puede' : 'No',
        okv(c.prob_fuerte) ? `${f0(num(c.prob_fuerte))}%` : ''),
      celda('dir', vzc.dir === 'sube' ? 'sube' : vzc.dir === 'baja' ? 'baja' : '', 'Dirección',
        vzc.dir === 'sube' ? '▲ Sube' : vzc.dir === 'baja' ? '▼ Baja' : 'Sin dirección'),
      celda('rng', '', 'Rango', okv(c.rango_min) ? par(num(c.rango_min), num(c.rango_max)) : '—'),
      celda('niv', '', 'Soporte–resist.', okv(c.soporte) && okv(c.resistencia) ? par(num(c.soporte), num(c.resistencia))
        : okv(c.soporte) ? `S ${fk(num(c.soporte))}` : okv(c.resistencia) ? `R ${fk(num(c.resistencia))}` : '—'));
    // 1. fuerza
    bloque('ce-fuerza', c.fuerza === 'alta' ? 'fuerte' : '', '¿Movimiento fuerte?', [
      okv(c.prob_fuerte) ? `Chance ${f0(num(c.prob_fuerte))}% (lo normal: ${f0(num(c.prob_normal))}%)` : 'Sin chance medida en este plazo',
      hs && hs.max_f - hs.min_f >= 0.3 && ['5m', '15m', '30m', '1h'].includes(c.tf) ? `Suele moverse más a las ${horaAR(hs.max_t)}` : null], [lista('fuerza')]);
    // 2. direccion
    bloque('ce-dir', vzc.dir === 'sube' ? 'sube' : vzc.dir === 'baja' ? 'baja' : '', '¿Para dónde?', [
      vTira(c.a_favor, c.en_contra), favorTxt(c.a_favor, c.en_contra),
      okv(c.primero_arriba) ? vMedidor(num(c.primero_arriba), 50, (() => { const pp = pick(rows, 'plazo').find((r) => r.plazo === S.plazo); return pp && okv(pp.distancia) ? `llega antes a +US$ ${f0(num(pp.distancia))} que a −US$ ${f0(num(pp.distancia))}` : 'toca primero arriba'; })(), null, num(c.primero_arriba) >= 50 ? 'up' : 'dn') : null], [lista('direccion')]);
    // 3. UNA sola escalera de precios (ver drawEscalera): objetivos, rango, resistencia/soporte y niveles clave
    NIV_ULT = [rows, sum, c]; drawEscalera(rows, sum, c);
    // 5. riesgo
    const rz = document.getElementById('ce-riesgo');
    rz.hidden = !c.riesgo.length;
    rz.replaceChildren(el('b', '', '⚠ Atención: '), c.riesgo.join(' · '));
  }

  // ---------- la escalera de precios: antes eran tres listas (objetivos, niveles clave y probabilidad de tocar cada precio) ----------
  // Una sola, de mayor a menor precio: cada fila dice qué es (objetivo, pivote, POC, muro, mín/máx…), a cuánto está y, si se midió, la
  // probabilidad de tocarlo (barra). Los precios casi iguales (menos de 0,04%) van juntos en una fila; el nombre completo, en el title.
  let NIV_TODOS = false, NIV_ULT = null;
  const nivelTag = (n) => {
    let m;
    if (/^Pivote/i.test(n)) return n.replace(/^Pivote\s*/i, 'pivote ').trim();
    if (/POC/.test(n)) return 'POC';
    if (/borde del perfil/.test(n)) return n.includes('VAH') ? 'borde del perfil ▲' : 'borde del perfil ▼';
    if (/^Muro/i.test(n)) return /venta/i.test(n) ? 'muro de venta' : 'muro de compra';
    if (/^Liquidaciones/i.test(n)) return /longs/i.test(n) ? 'liq. de longs' : 'liq. de shorts';
    if ((m = /^M[ií]nimo\s+(.+)$/.exec(n))) return `mín ${m[1]}`;
    if ((m = /^M[aá]ximo\s+(.+)$/.exec(n))) return `máx ${m[1]}`;
    if ((m = /^Fibonacci\s+([\d,.]+%)/.exec(n))) return `fibo ${m[1]}`;
    if (/^(Media simple|EMA) 200/.test(n)) return 'media 200 d';
    if (/CME/.test(n)) return 'hueco CME';
    return n.length > 24 ? `${n.slice(0, 22)}…` : n;
  };
  function drawEscalera(rows, sum, c) {
    const mb = document.getElementById('ce-mapa'); mb.className = 'ab-ce-p ab-ce-mapa';
    const ahora = sum && okv(sum.precio) ? num(sum.precio) : null, PRI = { borde: 0, nivel: 1, obj: 2 };
    const pts = [];
    const pon = (v, tag, cls, prob, nom) => { if (okv(v) && Number.isFinite(num(v))) pts.push({ p: num(v), tags: [tag], cls, prob: okv(prob) ? num(prob) : null, noms: nom ? [nom] : [] }); };
    pon(c.rango_max, 'techo del rango', 'borde'); pon(c.rango_min, 'piso del rango', 'borde');
    pon(c.obj_arriba, 'objetivo', 'obj', c.toca_arriba); pon(c.obj_abajo, 'objetivo', 'obj', c.toca_abajo);
    pon(c.resistencia, 'resistencia', 'nivel'); pon(c.soporte, 'soporte', 'nivel'); pon(c.elliott_objetivo, 'objetivo de Elliott', 'obj');
    pick(rows, 'objetivo_plazo').filter((t) => t.plazo === S.plazo).forEach((t) => pon(t.precio, 'objetivo', 'obj', t.prob));
    pick(rows, 'nivel').forEach((r) => { if (ahora && Math.abs(num(r.distancia)) > 8) return; pon(r.precio, nivelTag(r.nombre), 'nivel', null, r.nombre); });
    pts.sort((a, b) => b.p - a.p);
    const ref = ahora || (pts.length ? pts[0].p : 1), filas = [];
    // los objetivos NO se funden: cada probabilidad es la de SU precio. Solo se juntan niveles casi iguales, o un nivel sin
    // probabilidad con el objetivo que tiene al lado (la fila toma el precio del objetivo, asi la probabilidad es la de lo que se rotula)
    pts.forEach((x) => {
      const u = filas[filas.length - 1];
      if (u && Math.abs(u.p - x.p) / ref < 0.0004 && !(u.prob !== null && x.prob !== null && u.p !== x.p)) {
        x.tags.forEach((t) => { if (!u.tags.includes(t)) u.tags.push(t); }); u.noms.push(...x.noms);
        if (u.prob === null && x.prob !== null) { u.prob = x.prob; u.p = x.p; }
        if (PRI[x.cls] > PRI[u.cls]) u.cls = x.cls;
      } else filas.push(x);
    });
    const arriba = filas.filter((x) => ahora === null || x.p > ahora), abajo = filas.filter((x) => ahora !== null && x.p <= ahora);
    const vis = NIV_TODOS ? filas : arriba.slice(-5).concat(abajo.slice(0, 5)), ver = new Set(vis);
    const mapa = el('ol', 'ab-mp');
    const fila = (x) => {
      const sube = ahora === null || x.p > ahora, li = el('li', `ab-mp-r ${sube ? 'up' : 'dn'} ${x.cls}`);   // arriba del precio = resistencia (rojo), abajo = soporte (verde)
      li.append(el('b', '', fp(x.p)), el('span', 'ab-mp-n', x.tags.slice(0, 2).join(' · ')));
      li.append(el('i', 'ab-mp-d', ahora === null ? '' : sg((x.p / ahora - 1) * 100, Math.abs(x.p / ahora - 1) < 0.01 ? 2 : 1)));
      const pr = el('span', 'ab-mp-p');
      if (x.prob !== null) { const bar = el('u'), f = el('s'); f.style.width = `${Math.max(2, Math.min(100, x.prob))}%`; bar.append(f); pr.append(bar, el('em', '', `${f0(x.prob)}%`)); }
      li.append(pr);
      li.title = `${[...new Set(x.noms.length ? x.noms : x.tags)].join(' · ')}${x.tags.length > 2 ? ` · ${x.tags.slice(2).join(' · ')}` : ''}${x.prob !== null ? ` · ${f0(x.prob)}% de tocarlo en ${plazoTxt(S.plazo)}` : ''}`;
      return li;
    };
    let puesto = false;
    const ya = () => { if (puesto || ahora === null) return; puesto = true; const li = el('li', 'ab-mp-r ahora'); li.append(el('b', '', fp(ahora)), el('span', 'ab-mp-n', `${MON()} ahora`), el('i', 'ab-mp-d'), el('span', 'ab-mp-p')); mapa.append(li); };
    filas.forEach((x) => { if (ahora !== null && x.p <= ahora) ya(); if (ver.has(x)) mapa.append(fila(x)); });
    ya();
    const mas = el('button', 'ab-chipbtn ab-mp-mas', NIV_TODOS ? 'Ver solo los más cercanos' : `Ver los ${filas.length} niveles`); mas.type = 'button'; mas.hidden = filas.length <= vis.length && !NIV_TODOS;
    mas.setAttribute('aria-expanded', String(NIV_TODOS));
    mas.addEventListener('click', () => { NIV_TODOS = !NIV_TODOS; if (NIV_ULT) drawEscalera(...NIV_ULT); });
    const fichas = el('div', 'ab-v-fichas');
    fichas.append(...[okv(c.rango_min) ? vFicha('▮ 8 de 10 cierran en el rango', 'rng', 'La franja: 8 de cada 10 veces el precio terminó entre el piso y el techo') : vFicha('sin rango medido'),
      okv(c.esperado_usd) ? vFicha(`↕ ~US$ ${num(c.esperado_usd) >= 100 ? f0(num(c.esperado_usd)) : fp(num(c.esperado_usd))}`, '', 'Lo que suele moverse en el plazo') : null,
      c.invalida ? vFicha('⚑ cuándo cambia', 'warn', c.invalida) : null].filter(Boolean));
    const h3 = el('h3', '', '¿Hasta dónde? · niveles'); h3.title = 'Arriba, resistencias; abajo, soportes. Pivotes del día, Fibonacci de 90 días (con cuánto rebotó cada nivel), medias de 200 días, muros en los libros y zonas de liquidación estimadas. La barra es la probabilidad de que el precio toque ese nivel antes de que termine el plazo, según los casos parecidos.';
    mb.replaceChildren(h3, mapa, mas, fichas);
  }

  // ---------- la respuesta: el resultado final del analisis, una sola vez y arriba de todo ----------
  // Sale de la fila 'central' (donde convergen todos los calculos). El detalle de como se llego va en el analisis
  // completo, en 6 partes (ver PARTES), sin repetir la conclusion.
  // barra partida sube/baja con la marca de "lo normal" (la tasa base del plazo)
  function rsBarra(box, up, base) {
    box.hidden = up === null; box.replaceChildren(); if (up === null) return;
    const u = Math.max(0, Math.min(100, up)), d = 100 - u, u0 = Math.round(u), pc = (v) => `${f0(v)}%`;   // los rótulos suman 100: la baja es 100 menos la suba redondeada
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', `Sube ${u0}%, baja ${100 - u0}%${base !== null ? `. Lo normal: ${pc(base)}` : ''}`);
    const t = el('div', 'ab-pbar-t'), a = el('span', 'u', u >= 14 ? `▲ ${u0}%` : ''), b = el('span', 'd', d >= 14 ? `▼ ${100 - u0}%` : '');
    a.style.flexGrow = u; b.style.flexGrow = d; t.append(a, b);
    const wrap = el('div', 'ab-pbar-w'); wrap.append(t);
    // celular: los dos numeros grandes arriba de la barra fina (en la compu quedan ocultos y los numeros van dentro de la barra)
    const nu = el('div', 'ab-pbar-n'), cel = (cls, k, v) => { const c = el('span', cls); c.append(el('small', '', k), el('b', '', v)); return c; };
    nu.append(cel('u', 'Sube', `${u0}%`), cel('d', 'Baja', `${100 - u0}%`));
    const dial = el('div', 'native-dial'), stat = el('div');
    dial.style.setProperty('--share', `${u}%`); dial.setAttribute('aria-hidden','true');
    stat.append(el('b', '', `${u0}%`), el('small', '', 'sube')); dial.append(stat);
    box.append(dial, nu);
    if (base !== null) {   // cuanto se aparta la suba de "lo normal" (la misma marca que se ve en la barra)
      const dp = u0 - Math.round(base), n = Math.abs(dp), pts = el('div', 'ab-pbar-pts', dp === 0 ? 'Igual que lo normal' : `${n} ${n === 1 ? 'punto' : 'puntos'} ${dp > 0 ? 'más' : 'menos'} que lo normal`); pts.dataset.k = 'pts'; pts.textContent += ` (${pc(base)})`; box.append(pts);
    }
    box.append(wrap);
    if (base !== null) {
      const m = Math.max(0, Math.min(100, base)), l = el('span', `ab-pbar-l${m < 14 ? ' ini' : m > 86 ? ' fin' : ''}`, 'normal');
      const k = el('i', 'ab-pbar-m'); k.style.left = l.style.left = `${m}%`; wrap.append(k, l);
    }
  }
  // mini eje de precios. Sobre la barra solo van los extremos del rango (80 %) y "ahora" (el MISMO precio en vivo del heroe);
  // soporte y resistencia, con su distancia, en un renglon aparte. Cada rotulo tiene su carril: ninguno se pisa ni desaparece.
  let RS_EJE = null;
  const precioAhora = (sum) => (S.lastTick !== undefined ? S.lastTick : sum && okv(sum.precio) ? num(sum.precio) : null);
  function rsAhoraVivo() {          // con cada segundo en vivo, el "ahora" del eje sigue al precio del heroe
    if (!RS_EJE || !RS_EJE.box.isConnected || RS_EJE.box.hidden || S.lastTick === undefined || S.lastTick === RS_EJE.v.ahora) return;
    RS_EJE.v.ahora = S.lastTick; rsEje(RS_EJE.box, RS_EJE.v);
  }
  // cuanto del rango se cumple: lo medido en vivo (si la fila trae cobertura_vivo con 30 casos o mas) o la meta estimada
  function rangoLeyenda(...filas) {
    const f = filas.find((x) => x && okv(x.cobertura_vivo) && okv(x.cobertura_n) && num(x.cobertura_n) >= 30);
    if (f) { const cv = num(f.cobertura_vivo); return `Rango · en vivo terminó dentro ${Math.round(cv > 1 ? cv / 10 : cv * 10)} de cada 10 (${f0(num(f.cobertura_n))} casos)`; }
    return 'Rango · 8 de cada 10 (estimado)';
  }
  function rsEje(box, v) {
    RS_EJE = { box, v };
    box.replaceChildren();
    const mk = [], pon = (p, k, txt) => { if (p !== null) mk.push({ p, k, txt }); };
    pon(v.ahora, 'ah', `ahora ${fp(v.ahora)}`); pon(v.lo, 'lo', v.lo === null ? '' : fp(v.lo)); pon(v.hi, 'hi', v.hi === null ? '' : fp(v.hi));
    const marcas = mk.map((x) => x.p).concat(v.so !== null ? [v.so] : [], v.re !== null ? [v.re] : []);
    if (!marcas.length || ((v.lo === null) !== (v.hi === null) && marcas.length < 2)) return false;
    const mn = Math.min(...marcas), mx = Math.max(...marcas), sp = mx - mn || Math.abs(mn) * 0.002 || 1;
    const d0 = mn - sp * 0.16, d1 = mx + sp * 0.16, pos = (p) => ((p - d0) / (d1 - d0)) * 100;
    if (!box.__ro && 'ResizeObserver' in window) { box.__ro = new ResizeObserver((en) => { const w = Math.round(en[0].contentRect.width); if (w && w !== box.__w) { box.__w = w; if (RS_EJE && RS_EJE.box === box && !box.hidden) rsEje(box, RS_EJE.v); } }); box.__ro.observe(box); }
    const W = box.__w || box.clientWidth || box.parentElement.clientWidth - 32 || 300;   // cacheado: clientWidth despues de replaceChildren fuerza un layout
    const lanes = { up: [], dn: [], dn2: [] }, orden = { ah: ['up', 'dn', 'dn2'], lo: ['dn', 'up', 'dn2'], hi: ['dn', 'up', 'dn2'] };
    mk.sort((a, b) => 'ah lo hi'.indexOf(a.k) - 'ah lo hi'.indexOf(b.k)).forEach((x) => {
      // el minimo, a la izquierda de la banda; el maximo, a la derecha: no se pisan entre si; "ahora", centrado sobre su punto
      const w = x.txt.length * 6.6 + 8, px = (pos(x.p) / 100) * W, c = Math.max(w / 2, Math.min(W - w / 2, x.k === 'lo' ? px - w / 2 : x.k === 'hi' ? px + w / 2 : px));
      x.w = w; x.c = c; x.lane = orden[x.k].find((ln) => lanes[ln].every((o) => Math.abs(o.c - c) >= (o.w + w) / 2 + 4)) || 'dn2';   // siempre hay carril: 3 rotulos, 3 carriles
      lanes[x.lane].push(x);
    });
    const LH = 15, TH = 18, hayUp = lanes.up.length > 0, y0 = hayUp ? LH + 2 : 0, yTr = y0 + TH / 2;
    const ej = el('div', 'ab-eje'); box.append(ej);
    ej.style.height = `${y0 + TH + (lanes.dn.length ? LH + 2 : 0) + (lanes.dn2.length ? LH : 0)}px`;
    const tr = el('i', 'ab-eje-tr'); tr.style.top = `${yTr}px`; ej.append(tr);
    if (v.lo !== null && v.hi !== null) { const b = el('i', 'ab-eje-band'); b.style.top = `${y0 + 3}px`; b.style.left = `${pos(v.lo)}%`; b.style.width = `${pos(v.hi) - pos(v.lo)}%`; ej.append(b); }
    const tick = (p, k) => { const t = el('i', `ab-eje-m ${k}`); t.style.left = `${pos(p)}%`; t.style.top = `${yTr}px`; ej.append(t); };
    if (v.so !== null) tick(v.so, 'so'); if (v.re !== null) tick(v.re, 're'); if (v.ahora !== null) tick(v.ahora, 'ah');
    mk.forEach((x) => {
      const l = el('span', `ab-eje-l ${x.k}`, x.txt); l.style.left = `${(x.c / W) * 100}%`;
      l.style.top = `${x.lane === 'up' ? 0 : y0 + TH + 2 + (x.lane === 'dn2' ? LH : 0)}px`; ej.append(l);
    });
    // soporte (verde) y resistencia (rojo), en su renglon, con cuanto distan del precio de ahora
    if (v.so !== null || v.re !== null) {
      const sr = el('div', 'ab-eje-sr'), lado = (k, nombre, p) => {
        const sp1 = el('span', k); sp1.append(el('i'), `${nombre} ${fp(p)}`);
        if (v.ahora) sp1.append(el('small', '', sg((p / v.ahora - 1) * 100, Math.abs(p / v.ahora - 1) < 0.01 ? 2 : 1)));
        return sp1;
      };
      if (v.so !== null) sr.append(lado('so', 'Soporte', v.so)); if (v.re !== null) sr.append(lado('re', 'Resistencia', v.re));
      box.append(sr);
    }
    if (v.lo !== null && v.hi !== null && v.leyenda) { const cap = el('small', 'ab-eje-cap'); cap.append(el('i', 'ab-eje-sw'), v.leyenda); box.append(cap); }
    return true;
  }
  // ---------- el resultado final: UN solo titular por plazo ----------
  // Junta la direccion de corto plazo del plazo elegido (veredictoPlazo) con el fondo del ciclo (solo BTC).
  // fondo: 'compra' | 'venta' | 'rally' | 'neutral' | null (otras monedas: sin ciclo, queda el titular de siempre).
  function fondoCiclo(rows) {
    if (MON() !== 'BTC') return null;
    const t = pick(rows || [], 'termometro')[0]; if (!t) return null;
    const es = ESTADOS[t.estado_id] ? t.estado_id : ((estadoHoy() || {}).id || null);
    const z = String(t.medidor_zona || '').toLowerCase();
    const lz = /compra/.test(z) ? 1 : /venta|caro/.test(z) ? -1 : 0, le = es === 'piso' || es === 'piso_x' ? 1 : es === 'techo' ? -1 : 0;
    const lado = lz || le;   // si discrepan manda el termometro (igual que el factor de ciclo de 1 mes en central())
    // "a 1 año subió X de las veces": del estado si coincide con el lado; si no, de la zona del termometro
    const a1 = lado && le === lado ? ESTADOS[es].a1 : lado && okv(t.m_sube_365) ? `${f0(num(t.m_sube_365))}%` : null;
    return { f: lado > 0 ? 'compra' : lado < 0 ? 'venta' : es === 'rally' ? 'rally' : 'neutral', a1 };
  }
  // UNA sola fuente de direccion por plazo: la fila 'plazo' (veredictoPlazo). Los puntos de 'central' solo se muestran como
  // "X a favor · Y en contra" (por que), nunca como Sube/Baja.
  const DIR_TXT = { sube: 'Más probable que suba', baja: 'Más probable que baje', neutral: 'Sin dirección clara' };
  const dirTxt = (d) => DIR_TXT[d === 'sube' || d === 'baja' ? d : 'neutral'];
  const favorTxt = (a, b) => { const n = (x) => String(Math.max(0, +x || 0)).replace('.', ','); return `${n(a)} a favor · ${n(b)} en contra`; };
  const plazoCap = (plazo) => plazoTxt(plazo).replace(/^(la|las|el|los) /, '').replace(/^./, (m) => m.toUpperCase());   // "Próxima hora"
  // El ciclo de varios meses se presenta aparte del pronóstico de cierre.
  function veredicto(dir) {
    const d = dir === 'sube' || dir === 'baja' ? dir : 'neutral';
    return { label: dirTxt(d), cls: d === 'neutral' ? '' : d, sub: '', corto: d === 'sube' ? '▲ Suba probable' : d === 'baja' ? '▼ Baja probable' : 'Sin dirección clara' };
  }
  // el resultado del plazo elegido, para la respuesta, la conclusion, la lista de plazos y la barra de arriba
  function resultadoFinal(rows, c) {
    const vz = veredictoPlazo(rows, c), fo = fondoCiclo(rows), plz = CE_PLAZO[c.tf] || S.plazo;
    const largo = /^1 (semana|mes)$/.test(plz), conCiclo = !!fo && fo.f !== 'neutral';
    const ve = veredicto(vz.dir);
    if (vz.p?.contexto_motivo) ve.label = ve.corto = 'Señal en pausa';
    // el ciclo, en una linea aparte (nunca en el titulo de un plazo corto)
    const tmr = pick(rows, 'termometro')[0];
    const ciclo = tmr && okv(tmr.medidor) && (largo || conCiclo) ? `Ciclo 6–12 meses: ${String(tmr.medidor_zona).toLowerCase()} · ${f0(num(tmr.medidor))}/100 (0 = barato)` : '';
    return { vz, fo, ve, conCiclo, largo, ciclo, plz };
  }
  // heroe del celular: rotulo ("Bitcoin · BTC/USDT") y el mismo veredicto que #rs-dir, con su clase (sube/baja); en la compu esta oculto
  function heroPintar(ve, sub) {
    const k = document.getElementById('hero-k'), v = document.getElementById('hero-verd'); if (!k || !v) return;
    const t = (document.getElementById('act-chip-t') || {}).textContent || '', i = t.indexOf('·'), nom = i >= 0 ? t.slice(i + 1).trim() : '';
    k.textContent = `${nom ? `${nom} · ` : ''}${MON()}/USDT`;
    document.getElementById('act-btn').dataset.mark = MON() === 'BTC' ? '₿' : MON().slice(0,2);
    if (ve !== undefined) { v.className = `ab-hero-verd ${ve ? ve.cls : ''}`.trim(); v.textContent = ve ? ve.label : ''; }
    if (sub !== undefined) { const s = document.getElementById('hero-sub'); if (s) s.textContent = sub || ''; }
  }
  { const ct = document.getElementById('act-chip-t'); if (ct && 'MutationObserver' in window) new MutationObserver(() => heroPintar()).observe(ct, { childList: true, characterData: true, subtree: true }); }
  document.getElementById('rs-plz').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.plazo !== S.plazo) setPlazo(b.dataset.plazo); });   // los mismos plazos que #tfs
  function drawRespuesta(rows, sum, c) {
    const sec = document.getElementById('respuesta'); sec.hidden = !c; if (!c) { heroPintar(null, ''); return; }
    const plazo = CE_PLAZO[c.tf];
    document.documentElement.classList.toggle('ab-plazo-largo', /^1 (semana|mes)$/.test(S.plazo));   // el ciclo, en la vista simple, solo a 1 semana o 1 mes
    document.getElementById('rs-t').textContent = plazo ? `En ${plazoTxt(plazo)}` : `Velas de ${TF_TXT[c.tf] || c.tf}`;
    document.getElementById('rs-k').textContent = MON();
    document.querySelectorAll('#rs-plz button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.plazo === S.plazo)));
    // UN solo titular: la direccion del plazo elegido (fila 'plazo')
    const { vz, fo, ve, ciclo } = resultadoFinal(rows, c);
    const dw = document.getElementById('rs-dir'); dw.className = `ab-rs-dir ${ve.cls}`.trim();
    dw.dataset.corto = ve.corto; dw.textContent = ve.label;
    // debajo: "Próxima hora · 49 % sube · hasta las 21:40" (la % es la de cerrar arriba, la misma de la barra y de la lista de plazos)
    const hay = vz.p && okv(vz.up) && plazo;
    const linea = [plazo ? plazoCap(plazo) : null, hay ? `${Math.round(num(vz.up))} % sube` : null, hastaFrase(c)].filter(Boolean).join(' · ');
    heroPintar(ve, linea);
    const sb = document.getElementById('rs-sub'); sb.textContent = linea; sb.hidden = !linea; sb.title = ve.sub || '';
    document.getElementById('rs-prob').textContent = '';   // la barra partida ya dice sube/baja
    rsBarra(document.getElementById('rs-bar'), vz.p && okv(vz.up) ? num(vz.up) : null, vz.p && okv(vz.base) ? num(vz.base) : null);
    const lo = num(c.rango_min), hi = num(c.rango_max), so = num(c.soporte), re = num(c.resistencia);
    const rg = document.getElementById('rs-rango'), nv = document.getElementById('rs-niv');
    const eje = rsEje(rg, { lo: okv(lo) ? lo : null, hi: okv(hi) ? hi : null, so: okv(so) ? so : null, re: okv(re) ? re : null, ahora: precioAhora(sum), leyenda: rangoLeyenda(vz.p, c) });
    rg.hidden = !eje; nv.hidden = true; nv.replaceChildren();   // los niveles ya van en el eje
    const pf = num(c.prob_fuerte), pn = num(c.prob_normal), av = document.getElementById('rs-aviso');
    av.hidden = !(c.fuerza === 'alta' || (okv(pf) && okv(pn) && pn > 0 && pf >= 2 * pn));
    av.textContent = '⚡ Puede moverse fuerte (más del doble de lo normal)';
    const cl = document.getElementById('rs-ciclo');
    cl.hidden = !ciclo; cl.textContent = ciclo; cl.className = `ab-rs-ciclo ${fo && fo.f === 'compra' ? 'up' : fo && fo.f === 'venta' ? 'dn' : ''}`.trim();
    // el aviso si hay riesgo (el de "los casos parecidos dicen lo contrario" ya no hace falta: el veredicto de arriba es ese)
    const rz = document.getElementById('rs-riesgo'), rsk = c.riesgo.filter((t) => !/ lo contrario: /.test(t));
    if (vz.p?.contexto_motivo) rsk.unshift(vz.p.veredicto_modelo + ' en pausa · ' + vz.p.contexto_motivo);
    rz.hidden = !rsk.length;
    rz.replaceChildren(el('b', '', '⚠ Atención: '), rsk.join(' · '));
  }
  // el veredicto de la probabilidad del plazo (fila 'plazo'): "más probable que suba/baje" solo con sesgo; si no, "sin dirección clara"
  function veredictoPlazo(rows, c) {
    const p = pick(rows, 'plazo').find((r) => r.plazo === S.plazo);
    if (!p) { const d = c.direccion === 'sube' ? 'sube' : c.direccion === 'baja' ? 'baja' : ''; return { p: null, dir: d, txt: dirTxt(d) }; }
    const alc = p.veredicto === 'Sesgo alcista', baj = p.veredicto === 'Sesgo bajista', d = alc ? 'sube' : baj ? 'baja' : '';
    return { p, dir: d, up: num(p.sube), base: num(p.base), txt: dirTxt(d) };
  }
  // ---------- el analisis completo: 6 partes, cada una con su resumen en una linea y el detalle al abrirla ----------
  const PARTES = [
    ['parte-dir', 'Cómo se llegó a la dirección', ['conclusion', 'prediccion', 'que-espero']],   // sin "¿Para dónde?": su % (toca primero) no es el de la tarjeta y confundía
    ['parte-mov', 'Cuánto se puede mover', ['movimiento', 'ce-fuerza', 'tug-wrap', 'likely']],
    ['parte-niv', 'Niveles: hasta dónde', ['ce-mapa']],
    ['parte-ctx', 'Qué está pasando', ['que-pasa', 'fed-line', 'news-line', 'calendario', 'senales', 'ctx-vacio']],
    ['parte-conf', 'Cuánto le creo', ['creo-h-vivo', 'creo-vivo', 'creo-graf', 'creo-h-repaso', 'apr-line', 'aprendizaje', 'aciertos']],
    ['parte-herr', 'Herramientas', ['lm-abrir', 'ondas', 'indicadores']],
  ];
  (function armarPartes() {
    const $ = (id) => document.getElementById(id);
    // los que vivian adentro de otra tarjeta llevan un id para poder moverlos
    const pred = $('prediccion');
    const tug = pred.querySelector('.ab-tug-wrap'); if (tug) tug.id = 'tug-wrap';
    const lik = pred.querySelector('.ab-likely'); if (lik) lik.id = 'likely-box';
    PARTES.forEach(([id, titulo, hijos], n) => {
      const d = el('details', 'ab-parte'); d.id = id;
      const s = el('summary'), t = el('span', 'ab-parte-t'); t.append(el('i', '', String(n + 1)), el('b', '', titulo));
      s.append(t, el('span', 'ab-parte-res')); d.append(s);
      const cuerpo = el('div', 'ab-parte-c'); d.append(cuerpo);
      hijos.forEach((h) => {
        const [hid, sub] = Array.isArray(h) ? h : [h, null], nodo = $(hid === 'likely' ? 'likely-box' : hid);
        if (!nodo) return;
        if (sub) { const w = el('details', 'ab-parte-sub'); w.append(el('summary', '', sub), nodo); cuerpo.append(w); } else cuerpo.append(nodo);
      });
      $('detalle-c').append(d);
    });
    { const q = $('qp-box'); if (q) q.open = true; }   // adentro de la parte 4 ya tiene titulo: queda abierto, sin repetirlo
    const md = $('mas-detalle'); if (md) md.hidden = true;
    const sn = $('senales'); if (sn) { const sp = sn.querySelector('summary span'); if (sp) sp.textContent = 'Flujo de compras y libros de órdenes'; sn.addEventListener('toggle', () => { if (sn.open && typeof libroTic === 'function') libroTic(); }); }
  })();
  // el resumen de una linea de cada parte (lo que se ve con la parte cerrada)
  function drawPartes(rows, c) {
    const res = (id, t) => { const e = document.querySelector(`#${id} .ab-parte-res`); if (!e) return; if (Array.isArray(t)) { e.replaceChildren(...t.filter(Boolean)); e.title = e.textContent; } else { e.textContent = t || ''; e.title = ''; } };
    const ladoCls = (t) => (/sub|alcista|compra/i.test(t) ? 'up' : /baj|venta/i.test(t) ? 'dn' : '');
    const txt = (id) => { const e = document.getElementById(id); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
    if (c) {
      const vzp = veredictoPlazo(rows, c);
      res('parte-dir', [vFicha(vzp.dir === 'sube' ? '▲ Sube' : vzp.dir === 'baja' ? '▼ Baja' : '◆ Sin dirección', vzp.dir === 'sube' ? 'up' : vzp.dir === 'baja' ? 'dn' : ''), vFicha(favorTxt(c.a_favor, c.en_contra), '', 'Puntos de las señales: no son probabilidades')]);
      res('parte-mov', [okv(c.prob_fuerte) ? vFicha(`⚡ ${f0(num(c.prob_fuerte))}% fuerte`, num(c.prob_fuerte) > num(c.prob_normal) ? 'warn' : '', `Chance de movimiento fuerte (lo normal: ${f0(num(c.prob_normal))}%)`) : null,
        okv(c.esperado_usd) ? vFicha(`↕ ~US$ ${num(c.esperado_usd) >= 100 ? f0(num(c.esperado_usd)) : fp(num(c.esperado_usd))}`, '', 'Lo que suele moverse en el plazo') : null]);
      res('parte-niv', [okv(c.soporte) ? vFicha(`S ${fp(num(c.soporte))}`, 'up', 'Soporte') : null, okv(c.resistencia) ? vFicha(`R ${fp(num(c.resistencia))}`, 'dn', 'Resistencia') : null]);
    }
    const qp = txt('qp-res'), cal = document.querySelector('#calendario summary .ab-kicker');
    res('parte-ctx', [qp, cal ? cal.textContent.trim() : ''].filter(Boolean).join(' · '));
    const al = document.getElementById('apr-line');
    // "En vivo: 49 % en 128 casos · poco confiable": lo medido de verdad (casos efectivos); sin 100 casos, cuántos faltan
    { const vv = vivoPlazo(S.plazo), pzf = pick(rows, 'plazo').find((r) => r.plazo === S.plazo);
      if (vv) {
        const cls = !vv.ok ? '' : vv.juicio === 'con ventaja' ? 'up' : vv.juicio === 'poco confiable' ? 'warn' : 'dn';
        res('parte-conf', [vFicha(vv.ok ? `En vivo: ${f0(vv.a)} % en ${f0(vv.ne)} casos · ${vv.juicio}` : `En vivo: ${f0(vv.ne)}/100 casos · todavía sin medir`, cls, c ? vivoTxt(c, S.plazo) : ''),
          sinVentajaVivo(pzf) ? vFicha('sin ventaja en vivo', 'dn', `En vivo no mostró ventaja (${f0(num(pzf.ventaja_vivo_n))} casos).`) : null]);
      } else res('parte-conf', al && al.dataset.pc ? [vFicha(`✓ acierta ${al.dataset.pc}%`, +al.dataset.pc >= 55 ? 'up' : +al.dataset.pc < 45 ? 'dn' : '', al.dataset.res || '')] : txt('apr-line').replace(/^Confianza ahora:?\s*/i, '')); }
    res('parte-herr', 'Mapa de liquidaciones, figuras y todos los indicadores');
  }

  // ---------- el analisis completo, corto: solo lo que ayuda a decidir ----------
  // "Por qué" (las 3 señales mas fuertes de cada lado), "Qué puede mover el precio" (el proximo dato fuerte y la chance de
  // movimiento fuerte) y "Cuánto le creo" (una pastilla en vivo). Sale de las mismas filas y factores de siempre: no calcula nada
  // nuevo. Todo lo demas (niveles, flujo, noticias, calendario, indicadores, aprendizaje...) esta en "Detalle técnico".
  const detAbierto = () => { const d = document.getElementById('detalle-tec'); return !d || d.open; };
  // el cajon se abre: se dibuja lo que mientras estuvo cerrado no se dibujaba
  function pintarDetalle() {
    const rows = S.rows; if (!rows) return;
    drawMovimiento(rows);
    try { drawCalendario(rows); } catch (e) { /* sin calendario: no frena lo demas */ }
    drawQuePasa(rows, S.sum); drawLearningSiCambia(rows); limpiarContexto(rows);
    Object.keys(PEREZOSOS).forEach(perezoso);
    drawCreoVivo(rows); plegarNotas(); drawPartes(rows, centralDe(rows));
  }
  { const dt = document.getElementById('detalle-tec'); if (dt) dt.addEventListener('toggle', () => { if (dt.open) pintarDetalle(); }); }
  // lo que esperan los futuros de Fed Funds, en una frase corta
  function fedMercado(e) {
    const f = CALV.fed; if (!e.fed || !f || !f.prob || !f.prob.length || new Date(e.t).toISOString().slice(0, 10) !== f.fecha) return '';
    const et = (pb) => (pb === 0 ? 'mantener' : `${pb > 0 ? 'suba' : 'baja'} ${(Math.abs(pb) / 100).toFixed(2).replace('.', ',')}`);
    return f.indeciso && f.prob.length > 1 ? `mercado dividido: ${Math.round(f.prob[0][1] * 100)}% ${et(f.prob[0][0])} / ${Math.round(f.prob[1][1] * 100)}% ${et(f.prob[1][0])}`
      : `mercado espera ${et(f.prob[0][0])} (${Math.round(f.prob[0][1] * 100)}%)`;
  }
  // el proximo dato fuerte del calendario (el mismo criterio de "próximo" del calendario completo)
  function proximoFuerte(rows) {
    const now = Date.now(), FED = /interest rate decision|fomc decision|interest rate fomc/i, src = calDe(rows);
    let cal = pick(src, 'calendario'); if (!cal.length) cal = pick(src, 'evento').map((e) => ({ ...e, importancia: 3 }));
    return cal.map((e) => ({ ...e, t: num(e.t), fed: FED.test(e.original || '') })).filter((e) => e.t > now && calFuerte(e)).sort((a, b) => a.t - b.t)[0] || null;
  }
  // las señales de direccion que central() apago (peso 0) porque en vivo no estan acertando (o sin ventaja medida): no cuentan como
  // "suman"; van aparte, en una sola linea discreta. Se siguen registrando para medirlas (historial.anotar_central)
  const apagada = (f) => f[0] === 'direccion' && Number(f[2]) === 0;
  function apagadasLinea(fs) {
    const nombres = [...new Set(fs.map((f) => corto_(porQueNombre(String(f[3]).replace(/ · (en vivo|sin ventaja medida)[^·]*$/, ''))).trim()))];
    return nombres.length ? el('p', 'ab-apag', `No suman (sin ventaja medida): ${nombres.join(' · ')}`) : null;
  }
  // nombre de una señal para "Por qué": el indicador que se lee al reves (a 4 h o menos suele corregir/rebotar) lleva el aviso en el
  // nombre, para que "Indicadores alcistas" no parezca una señal alcista cuando cuenta para la baja
  function porQueNombre(t) {
    t = String(t || '');
    const m = /^(Indicadores[^:(]*?)\s*:\s*(?:suele|cuenta)/i.exec(t);
    if (!m && !/^Indicadores .*suele (corregir|rebotar)/i.test(t)) return t;
    const base = (m ? m[1] : t.split(',')[0]).replace(/\b(alcista|bajista|alcistas|bajistas)\b/i, (x) => (/s$/i.test(x) ? x : `${x}s`));
    return `${base.trim()} (en ≤4 h suelen leerse al revés)`;
  }
  function drawEsencial(rows = S.rows, c = rows && centralDe(rows)) {
    const sec = document.getElementById('esencial'); if (!sec || !rows) return;
    sec.hidden = !c; if (!c) return;
    const $ = (id) => document.getElementById(id), cab = (t, ...extra) => { const h = el('div', 'ab-es-h'); h.append(el('h3', '', t), ...extra.filter(Boolean)); return h; };
    // 1. Por qué: UNA sola lista (la de los puntos de la direccion), sin repetidos y con el peso de cada señal, del lado que suma (suba / baja).
    // El resumen dice lo mismo que el veredicto del plazo; los puntos son contexto, no un segundo veredicto
    {
      const rf = resultadoFinal(rows, c), tmr = pick(rows, 'termometro')[0], conCiclo = rf.conCiclo && tmr && okv(tmr.medidor);
      const fs0 = (c.factores || []).filter((f) => f[0] === 'direccion' && !(conCiclo && /^(Estado del ciclo|Ciclo):/.test(f[3]))), fs = fs0.filter((f) => !apagada(f)).sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]));
      const pw = (x) => String(x).replace('.', ',');
      const vistos = new Set();
      const unicos = fs.map((f) => ({ lado: f[1] > 0 ? 'alcista' : 'bajista', peso: f[2], nombre: porQueNombre(f[3]), texto: f[3] }))
        .filter((f) => { const k = f.nombre.toLowerCase().split(/\s+/).slice(0, 5).join(' '); if (vistos.has(k)) return false; vistos.add(k); return true; });   // sin repetir la misma idea dicha dos veces
      const col = (titulo, lado) => {
        const items = unicos.filter((f) => f.lado === lado), ul = el('ul', 'ab-sig-list');
        items.slice(0, 4).forEach((f) => { const li = el('li', `ab-${lado}`), n = el('span', '', f.nombre.includes('(en ≤4 h') ? f.nombre : chipNombre(f.nombre, 64)); li.append(n, el('b', 'ab-es-peso', `${lado === 'alcista' ? '+' : '−'}${pw(f.peso)}`)); li.title = `${f.texto} (${lado === 'alcista' ? '+' : '−'}${pw(f.peso)} puntos)`; ul.append(li); });
        if (items.length > 4) { const li = el('li', 'ab-mas', `+${items.length - 4} más`); li.title = items.slice(4).map((f) => `${f.texto} (${pw(f.peso)})`).join('\n'); ul.append(li); }
        if (!items.length) ul.append(el('li', 'ab-empty', 'Ninguna por ahora.'));
        const w = el('div', 'ab-story-col'); w.append(el('h4', '', titulo), ul); return w;
      };
      const cic = conCiclo ? el('span', `ab-es-ciclo ${/compra/i.test(tmr.medidor_zona) ? 'up' : /venta|caro/i.test(tmr.medidor_zona) ? 'dn' : ''}`.trim(), `Ciclo: ${String(tmr.medidor_zona).toLowerCase()}`) : null;
      if (cic) cic.title = rf.ve.sub || `El ciclo mira de meses a un año: ${tmr.medidor_zona} (${f0(num(tmr.medidor))}/100).`;
      const g = el('div', 'ab-es-cols'); g.append(col('Suman a la suba', 'alcista'), col('Suman a la baja', 'bajista'));
      const h = cab('Por qué', cic);   // sin title: la frase de explicacion.porque puede contradecir el titular del plazo
      const vz = rf.vz, plz = c.plazo || S.plazo, nn = (x) => String(Math.max(0, +x || 0)).replace('.', ',');
      const resumen = el('p', 'ab-es-res'); resumen.append(`${/^(5|15|30) min$|^1 hora$|^4 horas$/.test(plz) ? 'Corto plazo' : plazoCap(plz)}: `, el('b', '', `${nn(c.a_favor)} a favor de la suba · ${nn(c.en_contra)} en contra`), ` → ${dirTxt(vz.dir).toLowerCase()}`);
      const lado = c.direccion === 'sube' ? 'sube' : c.direccion === 'baja' ? 'baja' : '';
      resumen.title = `Puntos de las señales de dirección (no son probabilidades). Probabilidad antes del filtro de contexto: ${vz.p && okv(vz.up) ? `${f0(num(vz.up))}% de cerrar arriba (lo normal: ${okv(vz.base) ? f0(num(vz.base)) : '—'}%)` : 'sin probabilidad medida'}.`;
      const hijos = [h, resumen, g, apagadasLinea(fs0.filter(apagada))].filter(Boolean);
      if (lado !== (vz.dir || '') && (vz.dir || lado)) hijos.push(el('p', 'ab-es-nota', 'Los puntos se inclinan para un lado, pero la probabilidad del plazo no se aparta lo bastante de lo normal: manda la probabilidad.'));
      $('es-porque').replaceChildren(...hijos);
    }
    // 2. Qué puede mover el precio: el proximo dato fuerte y la chance de movimiento fuerte (una barra)
    {
      const now = Date.now(), e = proximoFuerte(rows), ln = el('p', 'ab-es-ev');
      if (e) {
        const dd = diaAR(e.t), cuando = dd === 'hoy' || dd === 'mañana' ? `${dd} ${horaAR(e.t)}` : new Date(e.t).toLocaleDateString('es-AR', { ...tz, day: 'numeric', month: 'numeric' });
        const ex = fedMercado(e) || (e.fed || e.cripto || e.previsto === null || e.previsto === undefined ? '' : `previsión ${calValor(e.previsto, e)}`);
        ln.append('📅 ', el('b', '', e.titulo.replace(/^Vencen opciones de BTC.*/, 'Vencen opciones de BTC')), ` · ${cuando}`, ...(ex ? [` · ${ex}`] : []));
        ln.title = `${e.titulo}${e.periodo ? ` (${e.periodo})` : ''} · en ${faltaTxt(e.t - now)}${e.cripto ? `. ${e.nota || ''}` : ` · Previsión ${calValor(e.previsto, e)} · Anterior ${calValor(e.anterior, e)}. En la hora en que sale, BTC se mueve ~1,7 veces lo normal (medido 2021–2026); no dice para dónde.`}${calFedTxt(e)}`;
      } else { ln.classList.add('ab-es-vacio'); ln.textContent = '📅 Sin datos fuertes en los próximos días'; }
      const m = pick(rows, 'movimiento')[0], hijos = [cab('Qué puede mover el precio'), ln];
      if (m) {
        const mod = m.modelo_1h !== null && m.modelo_1h !== undefined, prob = mod ? num(m.modelo_1h) : num(m.prob_fuerte), base = mod ? num(m.modelo_base_1h) : num(m.prob_normal);
        const w = el('div', `ab-es-mov${m.nivel === 'Se despertó' || prob >= (mod ? 30 : 35) ? ' ab-mov-on' : ''}`), bar = el('span', 'ab-mov-bar'), fi = el('i'), nu = el('u');
        fi.style.width = `${Math.max(2, Math.min(100, prob))}%`; nu.style.left = `${Math.min(100, base)}%`; bar.append(fi, nu); bar.setAttribute('role', 'img');
        bar.setAttribute('aria-label', `Chance de movimiento fuerte ${f0(prob)}%, en una hora cualquiera ${f0(base)}%`);
        const t = el('span', 'ab-es-mov-t'); t.append('chance de movimiento fuerte: ', el('b', '', `${f0(prob)}%`), ` (normal ${f0(base)}%)`);
        w.append(t, bar); w.title = `Chance de que la hora en curso se mueva fuerte (más del doble de lo normal): ${f0(prob)}%; en una hora cualquiera, ${f0(base)}%. Volatilidad ${f1(num(m.volatilidad))}× la habitual. No dice para dónde.`;
        hijos.push(w);
      }
      $('es-mueve').replaceChildren(...hijos);
    }
    // 3. Cuánto le creo: una pastilla con lo medido en vivo de este plazo (casos efectivos, con su margen)
    {
      const plz = c.plazo || S.plazo, pz = pick(rows, 'plazo').find((r) => r.plazo === S.plazo);
      const pb = pz && TRACK && MON() === 'BTC' && (TRACK.probabilidades || []).find((x) => x.tf === pz.tf && x.h === pz.velas);
      const vv = vivoPlazo(plz), coma = (v) => String(Math.abs(v).toFixed(1)).replace('.', ',');
      let pill;
      if (!(vv || pb)) pill = vivoPill(c, plz);
      else {
        pill = el('span', 'ab-s-pill'); const nn = vv ? vv.ne : pb ? (okv(pb.n_ef) ? num(pb.n_ef) : num(pb.n)) : 0;
        pill.append('En vivo: ');
        if (vv && vv.ok) pill.append(el('b', '', `${coma(vv.a)}% ±${coma(vv.ic).replace(',0', '')} pts`), ` en ${f0(vv.ne)} casos efectivos · `, el('b', vv.juicio === 'con ventaja' ? 'up' : vv.juicio === 'poco confiable' ? 'warn' : 'dn', vv.juicio));
        else { pill.append(el('b', '', `${f0(nn)}${nn < 100 ? '/100' : ''}`), ' casos efectivos'); if (nn < 100) { const g = el('i', 'ab-s-prog'); g.style.setProperty('--p', `${Math.max(2, nn)}%`); pill.append(g); } }
        if (vv && vv.ok && vv.neto !== null) pill.append(' · retorno neto ', el('b', vv.neto > 0 ? 'up' : 'dn', pbTxt(vv.neto)));
        if (sinVentajaVivo(pz)) pill.append(' · ', el('b', 'dn', `en vivo no mostró ventaja (${f0(num(pz.ventaja_vivo_n))} casos)`));
        else if (pb && !pb.pocos && pb.ventaja_normal != null) pill.append(' · ventaja ', el('b', pb.ventaja_normal >= 0.5 ? 'up' : pb.ventaja_normal <= -0.5 ? 'dn' : '', `${pb.ventaja_normal >= 0 ? '+' : '−'}${coma(pb.ventaja_normal)}%`));
        if (pz && okv(pz.cobertura_vivo) && okv(pz.cobertura_n) && num(pz.cobertura_n) >= 30) pill.append(' · rango adentro ', el('b', Math.abs(num(pz.cobertura_vivo) - 80) <= 7 ? 'up' : 'warn', `${f0(num(pz.cobertura_vivo))}%`), ` (meta 80%, ${f0(num(pz.cobertura_n))} casos)`);
      }
      const exp = 'Lo que pasó de verdad con las predicciones de este plazo, no con el pasado (backtest). Casos efectivos: con 100 o más se puede decir cuánto acierta, y el margen (±) dice cuánto puede errar esa cifra. Retorno neto: lo que rindió cada operación ya descontadas las comisiones. Ventaja: cuánto mejor que lo normal (0% = no sabe más que lo normal). Rango adentro: las veces que el precio terminó dentro del rango del 80% mostrado (la meta es 80%).';
      pill.title = [vivoTxt(c, plz), exp].filter(Boolean).join(' ');
      $('es-creo').replaceChildren(cab('Cuánto le creo'), pill);
    }
  }

  // ---------- vista simple / completa ----------
  // la entrada de la pagina: una sola vez, al abrirla (con los esqueletos, sin esperar los datos)
  document.documentElement.classList.add('ab-entrada'); setTimeout(() => document.documentElement.classList.remove('ab-entrada'), 1400);
  const VISTA_BTN = document.getElementById('vista-btn');
  function vista(completa, guardar) {
    document.documentElement.classList.toggle('ab-simple', !completa);
    cerrarExOculto();
    VISTA_BTN.setAttribute('aria-expanded', String(completa));
    document.getElementById('vista-txt').textContent = completa ? 'Volver a la vista simple' : 'Ver el análisis completo';
    document.getElementById('vista-sub').textContent = completa ? 'solo la respuesta y el gráfico' : 'por qué, qué puede mover el precio y cuánto le creo';
    if (guardar) try { localStorage.setItem('ab-vista', completa ? 'completa' : 'simple'); } catch (e) { /* sin almacenamiento */ }
  }
  let vistaGuardada = null; try { vistaGuardada = localStorage.getItem('ab-vista'); } catch (e) { /* sin almacenamiento */ }
  vista(vistaGuardada === 'completa', false);
  VISTA_BTN.addEventListener('click', () => {
    const completa = document.documentElement.classList.contains('ab-simple');
    vista(completa, true);
    if (completa) document.getElementById('esencial').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  });
  { const sk = document.getElementById('saltar'); if (sk) sk.addEventListener('click', (e) => { const t = document.getElementById('respuesta'); if (!t || t.hidden) return; e.preventDefault(); t.tabIndex = -1; t.scrollIntoView({ behavior: 'auto', block: 'start' }); t.focus({ preventScroll: true }); }); }   // saltar la barra de arriba: foco a la respuesta
  // ---------- ordenar el analisis a gusto: el orden y lo oculto quedan guardados en este navegador (localStorage) ----------
  (function () {
    const $ = (id) => document.getElementById(id), hoja = $('hoja'), det = $('mas-detalle');
    // secciones de la hoja: algunas van juntas (el termometro con el resumen; los plazos con la prediccion)
    const HOJA = [['respuesta', ['respuesta', 'rs-skel', 'tm-tab']], ['compras'], ['posiciones'], ['esencial'], ['detalle-tec']].map(([id, ns]) => ({ id, ns: ns || [id] }));
    const COMPLETA = new Set(['esencial', 'detalle-tec']);      // lo que solo se ve con el analisis completo (despues del boton)
    const NOM = { respuesta: 'La respuesta (arriba)', compras: 'Plan de compras', posiciones: 'Posiciones', esencial: 'Análisis completo: por qué, qué mueve, cuánto le creo', 'detalle-tec': 'Detalle técnico (cajón de abajo)' };
    const DEF_H = HOJA.map((u) => u.id), DEF_D = [...det.children].filter((n) => n.id).map((n) => n.id);
    const leer = () => { try { return JSON.parse(localStorage.getItem('ab-orden')) || {}; } catch (e) { return {}; } };
    const guardar = (g) => { try { localStorage.setItem('ab-orden', JSON.stringify(g)); } catch (e) { /* sin almacenamiento */ } };
    // lo guardado + lo nuevo que no estaba (en su lugar de siempre, despues de su anterior)
    function mezclar(guardado, def) {
      const out = (guardado || []).filter((id) => def.includes(id));
      def.forEach((id, k) => {
        if (out.includes(id)) return;
        let pos = 0; for (let j = k - 1; j >= 0; j--) { const q = out.indexOf(def[j]); if (q >= 0) { pos = q + 1; break; } }
        out.splice(pos, 0, id);
      });
      return out;
    }
    function aplicar() {
      const g = leer(), oc = new Set(g.ocultas || []);
      const oh = mezclar(g.hoja, DEF_H), od = mezclar(g.det, DEF_D);
      oh.forEach((id) => HOJA.find((u) => u.id === id).ns.forEach((n) => { const e = $(n); if (e) hoja.append(e); }));
      // "Ver el analisis completo" queda antes de la primera de las que solo se ven en la vista completa
      const prim = oh.find((id) => COMPLETA.has(id)), vb = $('vista-btn');
      if (prim) hoja.insertBefore(vb, $(prim)); else hoja.append(vb);
      hoja.append($('orden-btn'));
      const cr = hoja.querySelector('.ab-credito'); if (cr) hoja.append(cr);     // el credito del grafico, al final
      od.forEach((id) => { const e = $(id); if (e) det.append(e); });
      HOJA.forEach((u) => u.ns.forEach((n) => { const e = $(n); if (e) e.classList.toggle('ab-oculta', oc.has(u.id)); }));
      DEF_D.forEach((id) => { const e = $(id); if (e) e.classList.toggle('ab-oculta', oc.has(id)); });
    }
    const nombre = (id, grupo) => {
      if (grupo === 'hoja') return NOM[id] || id;
      const e = $(id), s = e && (e.querySelector('summary span') || e.querySelector('span') || e.querySelector('summary'));
      return (s ? s.textContent : id).trim();
    };
    // el panel: dos listas; se arrastra desde ≡ (con el dedo o el mouse) o con las flechas; el ojo oculta
    const pan = $('orden'), fondo = $('orden-fondo');
    function fila(id, grupo, oc) {
      const li = el('li', 'ab-ord-li'); li.dataset.id = id;
      const asa = el('button', 'ab-ord-asa', '≡'); asa.type = 'button'; asa.setAttribute('aria-label', `Arrastrar ${nombre(id, grupo)}`);
      const n = el('span', 'ab-ord-n', nombre(id, grupo));
      const sub = el('button', 'ab-ord-b', '↑'), baj = el('button', 'ab-ord-b', '↓'); sub.type = baj.type = 'button';
      sub.setAttribute('aria-label', 'Subir'); baj.setAttribute('aria-label', 'Bajar'); sub.dataset.acc = 'sub'; baj.dataset.acc = 'baj';
      const ojo = el('button', 'ab-ord-ojo'); ojo.type = 'button'; ojo.dataset.acc = 'ojo'; ojo.setAttribute('aria-pressed', String(!oc));
      ojo.setAttribute('aria-label', oc ? 'Mostrar' : 'Ocultar'); ojo.title = oc ? 'Oculta: tocá para mostrarla' : 'Visible: tocá para ocultarla';
      ojo.innerHTML = oc ? '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-3.2 3.7M6.5 7.6C4.3 9.2 3 12 3 12s4 6 9 6a8.6 8.6 0 0 0 3.9-.9" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
        : '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6z" stroke="currentColor" stroke-width="1.8" fill="none"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>';
      li.classList.toggle('es-oculta', oc);
      li.append(asa, n, sub, baj, ojo); return li;
    }
    function armar() {
      const g = leer(), oc = new Set(g.ocultas || []);
      const vis = (id) => { const e = $(id); return e && !e.hidden; };
      $('orden-hoja').replaceChildren(...mezclar(g.hoja, DEF_H).filter((id) => vis(id) || COMPLETA.has(id) || oc.has(id)).map((id) => fila(id, 'hoja', oc.has(id))));
      $('orden-det').replaceChildren(...mezclar(g.det, DEF_D).map((id) => fila(id, 'det', oc.has(id))));
      $('orden-det').hidden = !DEF_D.length; $('orden-det').previousElementSibling.hidden = !DEF_D.length;
    }
    function desdeListas() {
      const g = leer(), ids = (ol) => [...$(ol).children].map((li) => li.dataset.id);
      const oc = new Set(g.ocultas || []);
      // las que no se listaron (ahora sin datos) conservan su lugar relativo
      g.hoja = mezclar(ids('orden-hoja'), mezclar(g.hoja, DEF_H)); g.det = ids('orden-det');
      [...pan.querySelectorAll('.ab-ord-li')].forEach((li) => { if (li.classList.contains('es-oculta')) oc.add(li.dataset.id); else oc.delete(li.dataset.id); });
      g.ocultas = [...oc]; guardar(g); aplicar();
    }
    pan.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-acc]'); if (!b) return;
      const li = b.closest('li');
      if (b.dataset.acc === 'sub' && li.previousElementSibling) li.parentNode.insertBefore(li, li.previousElementSibling);
      else if (b.dataset.acc === 'baj' && li.nextElementSibling) li.parentNode.insertBefore(li.nextElementSibling, li);
      else if (b.dataset.acc === 'ojo') { const oc = !li.classList.contains('es-oculta'); const nu = fila(li.dataset.id, li.parentNode.id === 'orden-hoja' ? 'hoja' : 'det', oc); li.replaceWith(nu); nu.querySelector('.ab-ord-ojo').focus(); }
      else return;
      if (b.dataset.acc !== 'ojo') b.focus();
      desdeListas();
    });
    // arrastrar: la fila sigue al dedo y las otras se corren
    let drag = null;
    pan.addEventListener('pointerdown', (e) => {
      const asa = e.target.closest('.ab-ord-asa'); if (!asa) return;
      const li = asa.closest('li'); e.preventDefault();
      drag = { li, y0: e.clientY, id: e.pointerId }; li.classList.add('arrastra');
      try { asa.setPointerCapture(e.pointerId); } catch (err) { /* idem */ }
    });
    pan.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const li = drag.li, ol = li.parentNode;
      li.style.transform = `translateY(${e.clientY - drag.y0}px)`;
      const r = li.getBoundingClientRect(), mid = r.top + r.height / 2;
      const prev = li.previousElementSibling, next = li.nextElementSibling;
      if (prev && mid < prev.getBoundingClientRect().top + prev.offsetHeight / 2) { const h = prev.offsetHeight; ol.insertBefore(li, prev); drag.y0 -= h; li.style.transform = `translateY(${e.clientY - drag.y0}px)`; }
      else if (next && mid > next.getBoundingClientRect().top + next.offsetHeight / 2) { const h = next.offsetHeight; ol.insertBefore(next, li); drag.y0 += h; li.style.transform = `translateY(${e.clientY - drag.y0}px)`; }
    });
    const soltar = () => { if (!drag) return; drag.li.classList.remove('arrastra'); drag.li.style.transform = ''; drag = null; desdeListas(); };
    pan.addEventListener('pointerup', soltar); pan.addEventListener('pointercancel', soltar);
    function abrir() { armar(); pan.hidden = false; fondo.hidden = false; document.documentElement.style.overflow = 'hidden'; abFoco(pan, true); }
    function cerrar() { if (pan.hidden) return; abFoco(pan, false); pan.hidden = true; fondo.hidden = true; document.documentElement.style.overflow = ''; }
    $('orden-btn').addEventListener('click', abrir);
    $('orden-x').addEventListener('click', cerrar); $('orden-listo').addEventListener('click', cerrar); fondo.addEventListener('click', cerrar);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pan.hidden) cerrar(); });
    $('orden-reset').addEventListener('click', () => { guardar({}); aplicar(); armar(); });
    aplicar();
  })();


  // ---------- color del mercado: verde si en 24 h sube, rojo si baja (como Robinhood). Tine el acento de toda la app
  (function () {
    const c = document.getElementById('c24');
    const mira = () => {
      const v = parseFloat(String(c.textContent).replace('−', '-').replace(/[^0-9,.\-+]/g, '').replace(',', '.'));
      const m = !isFinite(v) ? '' : v > 0 ? 'up' : v < 0 ? 'down' : '';
      if (document.documentElement.dataset.mkt !== m) {
        if (m) document.documentElement.dataset.mkt = m; else delete document.documentElement.dataset.mkt;
        try { if (G.ln && S.rows) drawChart(S.rows, S.sum); } catch (e) { /* el grafico todavia no existe: lo toma al dibujarse */ }
        const tc = document.querySelector('meta[name="theme-color"]');
        if (tc) tc.content = abClimaBg(tc.content);
      }
    };
    new MutationObserver(mira).observe(c, { childList: true, characterData: true, subtree: true }); mira();
  })();

  // ---------- modo radio (solo con la pantalla prendida): la app dice el precio y lo que ve, cada tanto y cuando
  // cambia algo (la direccion, un movimiento de mas de 1 % o una linea tuya que se toco). Voz del sistema (gratis, sin red)
  const RADIO = (function () {
    const R = { on: false, cada: 15, ult: 0, dir: null, precio: null, t: null, voz: null };
    const ok = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
    const NOM = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', ZEC: 'Zcash', DOGE: 'Doge', BNB: 'BNB' };
    // numeros como se dicen: sin puntos de miles (la voz los lee mejor) y con coma decimal
    const num = (x) => (!isFinite(x) ? '' : x >= 100 ?String(Math.round(x)) : String(Number(x.toFixed(x >= 1 ? 2 : 4))).replace('.', ','));
    const dec = (x) => String(Math.abs(x).toFixed(1)).replace('.', ',');
    function elegirVoz() {
      const vs = speechSynthesis.getVoices().filter((v) => /^es/i.test(v.lang));
      R.voz = vs.find((v) => /AR/i.test(v.lang)) || vs.find((v) => /419|US|MX/i.test(v.lang)) || vs[0] || null;
    }
    function texto(motivo) {
      const rows = S.rows || [], r = rows.find((x) => x.tabla === 'resumen');
      const c = rows.find((x) => x.tabla === 'central' && x.plazo === S.plazo) || rows.find((x) => x.tabla === 'central') || {};
      const precio = (G.d && G.d.price) || (r && r.precio); if (!precio) return null;
      let t = `${motivo ? `${motivo}. ` : ''}${NOM[MON()] || MON()}, ${num(precio)} dólares.`;
      const ch = r ? Number(r.cambio_24h) : NaN;
      if (isFinite(ch)) t += Math.abs(ch) < 0.05 ? ' Igual que hace 24 horas.' : ` ${ch > 0 ? 'Sube' : 'Baja'} ${dec(ch)} por ciento en 24 horas.`;
      if (c.direccion) t += ` Para ${plazoTxt(String(c.plazo || S.plazo))}, ${dirTxt(veredictoPlazo(rows, c).dir).toLowerCase()}.`;
      const lv = [[c.soporte, 'Soporte'], [c.resistencia, 'Resistencia']].filter(([p]) => p).map(([p, n]) => [Number(p), n]).filter(([p]) => isFinite(p)).sort((a, b) => Math.abs(a[0] - precio) - Math.abs(b[0] - precio));
      if (lv.length) t += ` ${lv[0][1]} más cerca en ${num(lv[0][0])}.`;
      return t;
    }
    // en un toque (activar o "Decir ahora") se habla en el momento: iOS solo habilita la voz asi. Despues, desde el
    // reloj: se limpia la cola, se "despierta" el motor (Safari y Chrome lo dejan en pausa) y se habla un instante despues
    // (cancelar y hablar seguido a veces se come la frase)
    function decir(t, enToque) {
      if (!ok || !t) return;
      if (!R.voz) elegirVoz();
      const ss = speechSynthesis;
      const hablar = () => {
        const u = new SpeechSynthesisUtterance(t); u.lang = R.voz ? R.voz.lang : 'es-AR'; if (R.voz) u.voice = R.voz; u.rate = 1.03; u.volume = 1;
        u.onstart = () => { R.empezo = Date.now(); estado(); };
        u.onend = () => { R.empezo = 0; estado(); };
        u.onerror = (e) => { R.empezo = 0; if (e.error !== 'interrupted' && e.error !== 'canceled') R.error = e.error || 'error'; estado(); };
        R.error = null; ss.resume(); ss.speak(u); R.ult = Date.now(); estado();
      };
      if (ss.speaking || ss.pending) ss.cancel();
      if (enToque) hablar(); else setTimeout(hablar, 120);
    }
    function estado() {
      const e = document.getElementById('vigilia-est'); if (!e) return;
      if (!R.on) { e.textContent = 'Pantalla prendida'; return; }
      e.textContent = R.error ? `La voz no salió (${R.error})` : R.empezo ? 'Hablando…' : `Próxima: ${horaAR(R.ult + R.cada * 6e4)}`;
    }
    function anotar() {
      const rows = S.rows || [], c = rows.find((x) => x.tabla === 'central' && x.plazo === S.plazo) || {};
      R.dir = c.direccion ? veredictoPlazo(rows, c).dir || null : null; R.precio = (G.d && G.d.price) || null;
    }
    // cada 15 s: si toca por tiempo, o cambio la direccion, o se movio 1 % desde lo ultimo que dijo
    function mirar() {
      if (!R.on || document.hidden) return;
      estado();
      const rows = S.rows || [], c = rows.find((x) => x.tabla === 'central' && x.plazo === S.plazo) || {};
      const p = G.d && G.d.price;
      let motivo = null;
      const dirAhora = c.direccion ? veredictoPlazo(rows, c).dir || null : null;
      if (R.dir && dirAhora && dirAhora !== R.dir) motivo = 'Cambió la dirección';
      else if (R.precio && p && Math.abs(p / R.precio - 1) >= 0.01) motivo = p > R.precio ? 'Subió más de uno por ciento' : 'Bajó más de uno por ciento';
      else if (Date.now() - R.ult >= R.cada * 6e4) motivo = '';
      if (motivo === null) return;
      if (R.empezo && Date.now() - R.empezo < 30000) return;     // sigue hablando (si quedo trabada mas de 30 s, se corta)
      decir(texto(motivo)); anotar();
    }
    const btn = document.getElementById('radio-btn'), sel = document.getElementById('radio-cada'), ya = document.getElementById('radio-ya');
    if (!ok) { btn.hidden = true; sel.hidden = true; }
    function poner(v) {
      R.on = v && ok; btn.setAttribute('aria-pressed', String(R.on)); sel.hidden = !R.on; ya.hidden = !R.on;
      clearInterval(R.t); R.error = null; R.empezo = 0;
      if (R.on) { decir(texto('Modo radio'), true); anotar(); R.t = setInterval(mirar, 5000); }   // la primera, dentro del toque: iOS lo exige
      else if (ok) speechSynthesis.cancel();
      estado();
    }
    btn.addEventListener('click', () => poner(!R.on));
    ya.addEventListener('click', () => { decir(texto(''), true); anotar(); });
    sel.addEventListener('change', () => { R.cada = +sel.value; estado(); });
    // al volver a la app se reanuda el reloj (con la pantalla prendida no deberia pasar, pero si se bloqueo con el boton)
    document.addEventListener('visibilitychange', () => { if (!document.hidden && R.on) estado(); });
    if (ok) { elegirVoz(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', elegirVoz); }
    window.abVoz = (t) => { if (R.on) decir(t); };
    return { apagar: () => poner(false) };
  })();
  // ---------- sin zoom de la pagina en el celu: el pellizco es para el grafico ----------
  // Safari no hace caso a user-scalable=no: se frena el gesto de zoom (gesturestart) y cualquier movimiento con dos
  // dedos. El grafico igual recibe los toques y hace su propio zoom (Lightweight Charts lee los dedos aunque la pagina
  // no se mueva), asi que un pellizco que empieza en el grafico y termina afuera ya no agranda la pagina.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  if (window.visualViewport && window.visualViewport.scale > 1.01) document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
  // ---------- pantalla siempre prendida: pide al sistema que no apague la pantalla (Wake Lock) y deja solo el precio,
  // el grafico y el fondo vivo. Si se bloquea el telefono con el boton, iOS apaga igual (ninguna app lo puede evitar):
  // al volver se vuelve a pedir. Sin Wake Lock (iOS viejo): un video mudo de 1 s en bucle, el truco de siempre
  (function () {
    const btn = document.getElementById('vigilia-btn'), bar = document.getElementById('vigilia-bar'), est = document.getElementById('vigilia-est');
    let lock = null, on = false, video = null;
    const VIDEO = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMYbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAkJ0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAG6bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABZW1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASVzdGJsAAAAwXN0c2QAAAAAAAAAAQAAALFhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAAN2F2Y0MBZAAK/+EAGWdkAAqscgRewEQAAAMABAAAAwAIPEiWEYABAAdo6EOBlLIs/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAABYgAAAWIAAAABhzdHRzAAAAAAAAAAEAAAABAABAAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAALEAAAAAQAAABRzdGNvAAAAAAAAAAEAAANIAAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2MC4xNi4xMDAAAAAIZnJlZQAAAsxtZGF0AAACrwYF//+r3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTEgcmVmPTE2IGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6MHgxMzMgbWU9dW1oIHN1Ym1lPTEwIHBzeT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MjQgY2hyb21hX21lPTEgdHJlbGxpcz0yIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25lPTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9MSBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTggYl9weXJhbWlkPTIgYl9hZGFwdD0yIGJfYmlhcz0wIGRpcmVjdD0zIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49MSBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTYwIHJjPWNyZiBtYnRyZWU9MSBjcmY9NTEuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAAA1liIEAAr8SC1v/hIp/';
    async function pedir() {
      if (!on || document.hidden) return;
      try {
        if ('wakeLock' in navigator) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); est.textContent = 'Pantalla prendida'; return; }
      } catch (e) { /* sin permiso o sin bateria: probamos el video */ }
      try {
        if (!video) { video = document.createElement('video'); video.muted = true; video.loop = true; video.playsInline = true; video.setAttribute('playsinline', '');
          video.src = VIDEO; video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none'; document.body.append(video); }
        await video.play(); est.textContent = 'Pantalla prendida';
      } catch (e) { est.textContent = 'Este navegador no deja mantener la pantalla prendida'; }
    }
    function soltar() { if (lock) lock.release().catch(() => {}); lock = null; if (video) video.pause(); }
    function poner(v) {
      on = v; document.documentElement.classList.toggle('ab-vigilia', v); bar.hidden = !v;
      btn.setAttribute('aria-pressed', String(v));
      if (v) { pedir(); document.getElementById('vigilia-salir').focus({ preventScroll: true }); window.scrollTo(0, 0); }
      else { soltar(); RADIO.apagar(); btn.focus({ preventScroll: true }); }
      requestAnimationFrame(() => { if (S.rows && pagina === 'grafico') { drawChart(S.rows, S.sum); placeTf(); placeSc(); } });
    }
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => poner(!on));
    document.getElementById('vigilia-salir').addEventListener('click', () => poner(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && on) poner(false); });
    // al volver a la app (despues de bloquear o cambiar de app) el sistema solto el permiso: se vuelve a pedir
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pedir(); });
  })();
  // ---------- volver arriba (con el analisis completo la pagina es larga) ----------
  (function () {
    const b = document.getElementById('arriba-btn'); let raf = 0;
    const mira = () => { raf = 0; b.classList.toggle('on', window.scrollY > window.innerHeight * 1.5); };
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(mira); }, { passive: true });
    b.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      const t = document.getElementById('ab-title'); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); }   // el foco tambien vuelve arriba
    });
    mira();
  })();
  // ---------- navegación principal: Resumen, Gráfico, Análisis, Alertas ----------
  (function () {
    const bar = document.getElementById('tabbar'); if (!bar) return;
    const menu = document.getElementById('native-settings'), more = document.getElementById('native-settings-toggle');
    const menuOpen = on => { menu.classList.toggle('open', on); more.setAttribute('aria-expanded', String(on)); };
    more.addEventListener('click', () => menuOpen(!menu.classList.contains('open')));
    menu.addEventListener('click', e => { if (e.target.closest('button')) menuOpen(false); });
    document.addEventListener('click', e => { if (!menu.contains(e.target) && !more.contains(e.target)) menuOpen(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('open')) { menuOpen(false); more.focus(); } });

    const $ = (id) => document.getElementById(id), tabs = [...bar.querySelectorAll('[data-tab]')];
    function cambiar(pagina) {
      root.dataset.page = pagina;
      $('desk-title').textContent = { resumen:'Panorama del mercado', grafico:'Gráfico avanzado', analisis:'Análisis de señales' }[pagina];
      if (S.rows) desktopHistory(S.rows);
      tabs.forEach(t => {
        const activa = t.dataset.tab === pagina;
        t.classList.toggle('on', activa);
        if (activa) t.setAttribute('aria-current', 'page');
        else t.removeAttribute('aria-current');
      });
      const titulo = root.querySelector('.market-caption');
      titulo.textContent = { resumen:'Mercado', grafico:'Gráfico', analisis:'Análisis' }[pagina];
      window.scrollTo({ top:0, behavior:'instant' });
      requestAnimationFrame(() => { if (S.rows && pagina === 'grafico') { drawChart(S.rows, S.sum); placeTf(); placeSc(); } });
    }
    let resumenCompleto = false;
    tabs.forEach(t => t.addEventListener('click', e => {
      e.stopPropagation();
      const pagina = t.dataset.tab;
      if (pagina === 'alertas') { $('nt-btn').click(); return; }
      $('nt-pop').hidden = true;
      $('nt-btn').setAttribute('aria-expanded', 'false');
      if (root.dataset.page === 'resumen') resumenCompleto = !document.documentElement.classList.contains('ab-simple');
      vista(pagina === 'analisis' || resumenCompleto, false);
      cambiar(pagina);
    }));
    root.querySelectorAll('[data-native-page]').forEach(b => b.addEventListener('click', () => {
      tabs.find(t => t.dataset.tab === b.dataset.nativePage).click();
    }));
    $('saltar').addEventListener('click', () => {
      if (root.dataset.page === 'grafico') cambiar('resumen');
    }, true);
    { const na = tabs.find((t) => t.dataset.tab === 'alertas'), nbtn = $('nt-btn');   // Alertas copia aria-expanded de la campana
      if (na && nbtn && 'MutationObserver' in window) { const sy = () => na.setAttribute('aria-expanded', nbtn.getAttribute('aria-expanded') || 'false'); new MutationObserver(sy).observe(nbtn, { attributes: true, attributeFilter: ['aria-expanded'] }); sy(); } }   // stopPropagation: si no, el clic de afuera cierra las notificaciones recien abiertas
    // el punto de Alertas copia al de la campana
    const nb = $('nt-badge'), tb = $('tab-badge');
    if (nb && tb) { const sync = () => { tb.hidden = nb.hidden; tb.textContent = nb.textContent; }; if ('MutationObserver' in window) new MutationObserver(sync).observe(nb, { attributes: true, childList: true, characterData: true, subtree: true }); sync(); }
  })();
  // ---------- barra con el precio al bajar ----------
  function miniPintar() {
    const pe = root.querySelector('.ab-price'), c = document.getElementById('c24');
    document.getElementById('mini-mon').textContent = MON();
    document.getElementById('mini-p').textContent = pe && pe.firstChild ? pe.firstChild.textContent : '—';
    const mc = document.getElementById('mini-c'); mc.textContent = c ? c.textContent : ''; mc.className = c ? c.className : '';
    const d = document.getElementById('rs-dir'), f = document.querySelector('#ce-tira [data-k="fz"] b');
    document.getElementById('mini-h').textContent = d && d.textContent !== '—' ? `${d.dataset.corto || d.textContent}${f && !/^No/.test(f.textContent) ? ' · ⚡ fuerte' : ''}` : '';
  }
  if ('IntersectionObserver' in window) {
    const ojo = new IntersectionObserver(([e]) => {
      const on = !e.isIntersecting && e.boundingClientRect.top < 0;
      MINI.classList.toggle('on', on); MINI.tabIndex = on ? 0 : -1; MINI.setAttribute('aria-hidden', String(!on));
      if (on) miniPintar();
    });
    const pr = root.querySelector('.ab-price'); if (pr) ojo.observe(pr);
  }
  MINI.addEventListener('click', () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  // con la hoja (celu): el precio queda quieto atras, asi que la barra aparece cuando la hoja tapa la cabecera
  const HOJA = document.getElementById('hoja'), CEL = matchMedia('(max-width: 999.98px)');
  let miniRaf = 0;
  addEventListener('scroll', () => {
    if (miniRaf || !CEL.matches || !HOJA.getClientRects().length) return;   // sin caja (celular en columna: display: contents) lo resuelve el IntersectionObserver del precio
    miniRaf = requestAnimationFrame(() => {
      miniRaf = 0;
      const tope = HOJA.getBoundingClientRect().top, on = tope < 64;
      document.documentElement.classList.toggle('ab-hoja-arriba', tope < innerHeight * 0.55);
      if (on === MINI.classList.contains('on')) return;
      MINI.classList.toggle('on', on); MINI.tabIndex = on ? 0 : -1; MINI.setAttribute('aria-hidden', String(!on));
      if (on) miniPintar();
    });
  }, { passive: true });
  // plazos que no entran: desvanecido en el borde mientras quede algo a la derecha
  { const t = document.getElementById('tfs');
    const ver = () => t.classList.toggle('ab-desliza', t.scrollWidth - t.clientWidth - t.scrollLeft > 4);
    t.addEventListener('scroll', ver, { passive: true }); addEventListener('resize', ver); setTimeout(ver, 300); }
  // el asa: sube la hoja hasta arriba, o la vuelve a bajar si ya esta arriba
  document.getElementById('asa').addEventListener('click', () => {
    const top = HOJA.getBoundingClientRect().top;
    window.scrollTo({ top: top < 80 ? 0 : scrollY + top - 44, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  // plazos en el celu: se marca por que lado hay mas tarjetas
  function plazosBordes() {
    const n = document.getElementById('plazos'); if (!n) return;
    const mas = n.scrollWidth - n.clientWidth > 4;
    n.classList.toggle('mas-izq', mas && n.scrollLeft > 4); n.classList.toggle('mas-der', mas && n.scrollLeft < n.scrollWidth - n.clientWidth - 4);
  }
  document.getElementById('plazos').addEventListener('scroll', plazosBordes, { passive: true });
  window.addEventListener('resize', plazosBordes, { passive: true });

  // Una sola fuente: el analisis central del plazo que miras (junta casos parecidos, indicadores como cuentan medidos,
  // patrones, flujo, liquidaciones, RSI, ciclo...). La direccion, las señales a favor y en contra y la frase salen de ahi:
  // ninguna parte de la app dice otra cosa. El ciclo mira meses a un año: se muestra con su plazo y va aparte (medido a
  // 1, 7 y 30 dias no anticipa: no suma a la direccion de ningun plazo).
  const centralDe = (rows) => { const t = (rows || []).filter((x) => x.tabla === 'central'); return t.find((x) => x.plazo === S.plazo) || t.find((x) => x.tf === S.tf) || t.find((x) => x.tf === '1h') || null; };
  const corto_ = (t) => String(t || '').replace(/\s*\((medido|fuerza)[^)]*\)/gi, '').replace(/: medido,.*$/i, '').split(' (')[0];
  // nombre corto de una señal para su chip: lo de antes de los dos puntos (o las primeras palabras); la frase entera va en el title
  const chipNombre = (t, max = 30) => {
    t = corto_(t); let h = t.split(/:\s|\s—\s/)[0].replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\.$/, '').trim() || t;
    if (h.length <= max) return h;
    const w = h.split(/\s+/); let o = ''; for (const x of w) { if ((o + ' ' + x).trim().length > max - 1) break; o = (o + ' ' + x).trim(); }
    return `${o || h.slice(0, max - 1)}…`;
  };
  const min1 = (t) => (/^[A-ZÁÉÍÓÚ][a-záéíóúñ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);   // sin romper siglas (RSI, MACD, CVD)
  // track.json: aciertos reales del analisis (medir_central.py, cada 6 horas) y deriva de cada señal contra lo medido.
  // mediciones.json: cuanto acierta la direccion segun los puntos netos (medido). Si no cargan, no se muestra nada
  let TRACK = null, MEDIC = null;
  const traerJson = (f) => fetch(f).then((r) => (r.ok ? r.json() : Promise.reject())).catch(() => fetch(`https://raw.githubusercontent.com/DiegoAdrian97/BTCAnalyzer/main/JavascriptVersion/${f}`).then((r) => r.json()));
  traerJson('track.json').then((j) => { TRACK = j; if (G.rows) { drawConclusion(); if (detAbierto()) { drawCreoVivo(); drawPartes(G.rows, centralDe(G.rows)); } drawEsencial(); } }).catch(() => {});
  traerJson('mediciones.json').then((j) => { MEDIC = j; if (G.rows) { drawConclusion(); drawEsencial(); } }).catch(() => {});
  // lo medido en vivo de un plazo, sin inflarlo: los contadores son casos EFECTIVOS (n_ef; los casos de plazos largos se solapan)
  // y con 100 o más se muestra el acierto con su intervalo (±1,96·√(p(1−p)/n_ef), en puntos) y el retorno NETO de comisiones
  function vivoPlazo(plz) {
    if (MON() !== 'BTC') return null;   // track.json mide solo BTC
    const tp = TRACK && (TRACK.plazos || []).find((x) => x.plazo === plz); if (!tp) return null;
    const n = num(tp.n) || 0, ne = okv(tp.n_ef) ? num(tp.n_ef) : n, ok = ne >= 100 && okv(tp.acierto), a = ok ? num(tp.acierto) : null;
    const ic = ok ? 196 * Math.sqrt((a / 100) * (1 - a / 100) / ne) : null;
    return { tp, n, ne, ok, a, ic, neto: okv(tp.retorno_neto_pb) ? num(tp.retorno_neto_pb) : null,
      juicio: !ok ? '' : a - ic > 50 ? 'con ventaja' : a + ic < 50 ? 'peor que una moneda' : 'poco confiable' };
  }
  const coma1 = (v, d = 1) => String(Math.abs(v).toFixed(d)).replace('.', ',');
  const pbTxt = (v) => `${v >= 0 ? '+' : '−'}${(Math.abs(v) / 100).toFixed(2).replace('.', ',')} %`;
  // la fila 'plazo' dice que EN VIVO no mostro ventaja sobre lo normal (con casos de sobra)
  const sinVentajaVivo = (p) => !!p && okv(p.ventaja_vivo) && okv(p.ventaja_vivo_n) && num(p.ventaja_vivo) <= 0 && num(p.ventaja_vivo_n) >= 100;
  const senalesFloj = (plz) => (TRACK && TRACK.senales || []).filter((x) => x.plazo === plz && (x.estado === 'deriva' || x.estado === 'flojo'));
  function vivoTxt(c, plz) {
    const out = [], corto = !['1 día', '1 semana', '1 mes'].includes(plz), pts = Math.abs(num(c.direccion_puntos));
    if (c.direccion !== 'neutral' && corto && MEDIC && MEDIC.direccion) {
      const t = MEDIC.direccion.tramos.filter((x) => pts >= x[0]).pop();
      if (t) out.push(`Histórico (backtest): con esta ventaja (${String(pts).replace('.', ',')} puntos) la dirección acertó ~${t[1]}%.`);
    }
    const v = vivoPlazo(plz);
    if (v) {
      const desde = new Date(TRACK.desde).toLocaleDateString('es-AR', { ...tz, day: 'numeric', month: 'numeric' });
      out.push(v.ok ? `En vivo desde el ${desde}: acertó ${coma1(v.a)}% (±${coma1(v.ic)} pts) en ${f0(v.ne)} casos efectivos que dijo sube o baja${v.neto !== null ? `; retorno neto medio ${pbTxt(v.neto)} por operación` : ''}: ${v.juicio}.`
        : `En vivo desde el ${desde}: ${f0(v.ne)} casos efectivos, hacen falta 100 para decir cuánto acierta.`);
      const der = senalesFloj(plz);
      if (der.length) out.push(`⚠ En vivo rinde menos de lo medido: ${der.map((x) => `${x.nombre} (${coma1(num(x.acierto))}% de ${f0(okv(x.n_ef) ? num(x.n_ef) : num(x.n))}, ${x.estado})`).join('; ')}.`);
    }
    return out.join(' ');
  }
  // lo medido en vivo del plazo, en una pastilla: con menos de 100 casos efectivos, una barra de avance ("19/100"); con más, lo que acertó con su margen
  function vivoPill(c, plz) {
    const v = vivoPlazo(plz), p = el('span', 'ab-s-pill');
    if (v) {
      if (v.ok) { if (v.a - v.ic > 50) p.classList.add('up'); else if (v.a + v.ic < 50) p.classList.add('dn'); p.append(el('b', '', `${coma1(v.a)}% ±${coma1(v.ic, 0)}`), ` acertó en vivo · ${f0(v.ne)} casos`); }
      else { const g = el('i', 'ab-s-prog'); g.style.setProperty('--p', `${Math.max(2, v.ne)}%`); p.append(el('b', '', `${f0(v.ne)}/100`), ' casos en vivo', g); }
      return p;
    }
    const pts = Math.abs(num(c.direccion_puntos)), t = MEDIC && MEDIC.direccion && MEDIC.direccion.tramos.filter((x) => pts >= x[0]).pop();
    p.append(el('b', '', `~${t ? t[1] : '—'}%`), ' acertó en el backtest (histórico)'); return p;
  }
  // "Cuánto le creo", arriba de todo: lo medido en vivo del plazo elegido (track.json: probabilidades y rangos, medir_vivo.py)
  function drawCreoVivo(rows) {
    const box = document.getElementById('creo-vivo'), gr = document.getElementById('creo-graf'), pz = (rows || G.rows || []).find((r) => r.tabla === 'plazo' && r.plazo === S.plazo);
    const pb = pz && TRACK && MON() === 'BTC' && (TRACK.probabilidades || []).find((x) => x.tf === pz.tf && x.h === pz.velas), rg = pz && TRACK && MON() === 'BTC' && (TRACK.rangos || []).find((x) => x.tf === pz.tf && x.h === pz.velas);
    document.getElementById('creo-h-vivo').hidden = box.hidden = !(pb || rg || vivoPlazo(S.plazo)); gr.hidden = !pb; if (box.hidden) return;
    // una sola ficha: acierto en vivo (con su margen) · ventaja sobre lo normal · rango adentro (contra la meta de 80%) · casos efectivos
    const coma = (v, d = 1) => String(Math.abs(v).toFixed(d)).replace('.', ',');
    const nv = pb && !pb.pocos && pb.ventaja_normal != null, tile = el('div', 'ab-s-head'), vv = vivoPlazo(S.plazo);
    const stat = (k, v, cls, tip) => { const d = el('div', 'ab-s-k'); d.append(el('small', '', k), el('b', cls || '', v)); if (tip) d.title = tip; return d; };
    if (vv && vv.ok) {
      tile.append(stat('acertó en vivo', `${coma(vv.a)}% ±${coma(vv.ic, 0)}`, vv.a - vv.ic > 50 ? 'up' : vv.a + vv.ic < 50 ? 'dn' : '',
        `Acierto de la dirección en vivo: ${coma(vv.a)}% con margen de ±${coma(vv.ic)} puntos (95%), en ${f0(vv.ne)} casos efectivos: ${vv.juicio}.`));
      if (vv.neto !== null) tile.append(stat('retorno neto', pbTxt(vv.neto), vv.neto > 0 ? 'up' : 'dn', 'Retorno medio por operación, ya descontadas las comisiones.'));
    }
    if (pb) tile.append(stat('ventaja', nv ? `${pb.ventaja_normal >= 0 ? '+' : '−'}${coma(pb.ventaja_normal)}%` : '—', nv ? (pb.ventaja_normal >= 0.5 ? 'up' : pb.ventaja_normal <= -0.5 ? 'dn' : '') : '',
      `Ventaja sobre lo normal, medida en vivo: ${nv ? `${Math.round(pb.n_ef_normal)} casos efectivos` : 'pocos datos todavía'}. 0% = no sabe más que lo normal.`));
    // la cobertura del rango MOSTRADO (con el ajuste aplicado si lo hay): la que trae la fila del plazo, no la cruda
    const cobOk = !!pz && okv(pz.cobertura_vivo) && okv(pz.cobertura_n) && num(pz.cobertura_n) >= 30;
    if (rg || cobOk) {
      const d = el('div', 'ab-s-k'), ok = cobOk, v = ok ? Math.max(0, Math.min(100, num(pz.cobertura_vivo))) : 0;
      d.append(el('small', '', 'rango adentro'), el('b', ok ? (Math.abs(v - 80) <= 7 ? 'up' : 'warn') : '', ok ? `${f0(v)}%` : '—'));
      if (ok) { const m = el('span', 'ab-s-m'); m.setAttribute('role', 'img'); m.setAttribute('aria-label', `Cobertura ${f0(v)}%, meta 80%`); const f = el('i'), t = el('u'); f.style.width = `${v}%`; t.style.left = '80%'; m.append(f, t); d.append(m, el('span', 'ab-s-meta', 'meta 80%')); }
      d.title = `Veces que el precio terminó adentro del rango del 80% que se muestra: ${ok ? `${f0(v)}%, la meta es 80%` : 'pocos datos todavía'} (${ok ? f0(num(pz.cobertura_n)) : 0} casos efectivos).`;
      tile.append(d);
    }
    if (sinVentajaVivo(pz)) tile.append(el('p', 'ab-s-aviso', `En vivo no mostró ventaja (${f0(num(pz.ventaja_vivo_n))} casos).`));
    const nn = vv ? vv.ne : (pb ? (okv(pb.n_ef) ? num(pb.n_ef) : pb.n) : rg ? (okv(rg.n_ef) ? num(rg.n_ef) : rg.n) : null);
    if (nn != null) { const p = el('span', 'ab-s-pill'), g = el('i', 'ab-s-prog'); g.style.setProperty('--p', `${Math.max(2, Math.min(100, nn))}%`); p.append(el('b', '', f0(nn)), nn < 100 ? '/100 casos' : ' casos', ...(nn < 100 ? [g] : [])); p.title = 'Casos efectivos medidos en vivo: con 100 o más se puede decir cuánto acierta.'; tile.append(p); }
    box.replaceChildren(tile);
    // el diagrama de confiabilidad, detras de "Cómo se calcula" (no hace falta para decidir)
    { const det = el('details', 'ab-viv-det'); det.open = !!gr.querySelector('.ab-viv-det[open]'); det.append(el('summary', '', 'Cómo se calcula: lo que dijo contra lo que pasó'), ...(pb ? [vivoCalib(pb)] : [])); if (pb) gr.replaceChildren(det); else gr.replaceChildren(); }
  }
  // diagrama de confiabilidad: lo que dijo (x) contra lo que pasó (y) por tramo; la diagonal es "justo lo que dijo"; el tamano del punto es la cantidad de casos
  function vivoCalib(pb) {
    const w = el('figure', 'ab-viv-f'); w.append(el('figcaption', '', 'Cada punto: lo que dijo (abajo) contra lo que pasó (al costado)'));
    const bins = (pb.calibracion || []).filter((b) => okv(b.prob) && okv(b.real) && num(b.n) > 0), tot = bins.reduce((a, b) => a + num(b.n), 0);
    if (tot < 30 || bins.filter((b) => num(b.n) >= 5).length < 2) { w.append(el('p', 'ab-viv-vacio', 'Todavía hay pocos datos para dibujarlo.')); return w; }
    const vals = bins.flatMap((b) => [num(b.prob), num(b.real)]);
    let a = Math.max(0, Math.floor((Math.min(...vals) - 6) / 10) * 10), z = Math.min(100, Math.ceil((Math.max(...vals) + 6) / 10) * 10);
    while (z - a < 40) { if (a > 0) a -= 10; if (z - a < 40 && z < 100) z += 10; }
    const W = 320, H = 232, L = 40, R = 10, T = 8, B = 36, pw = W - L - R, ph = H - T - B, xp = (v) => L + ((v - a) / (z - a)) * pw, yp = (v) => T + ph - ((v - a) / (z - a)) * ph;
    const NS = 'http://www.w3.org/2000/svg', mk = (t, at, txt) => { const n = document.createElementNS(NS, t); Object.entries(at).forEach(([k, v]) => n.setAttribute(k, v)); if (txt !== undefined) n.textContent = txt; return n; };
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ab-viv-svg', role: 'img', 'aria-label': 'Lo que dijo contra lo que pasó, por tramo de probabilidad' });
    const paso = z - a > 50 ? 20 : 10;
    for (let v = a; v <= z; v += paso) {
      svg.append(mk('line', { x1: L, x2: W - R, y1: yp(v), y2: yp(v), class: 'g' }), mk('line', { x1: xp(v), x2: xp(v), y1: T, y2: T + ph, class: 'g' }),
        mk('text', { x: L - 6, y: yp(v) + 3.5, class: 't', 'text-anchor': 'end' }, `${v}%`), mk('text', { x: xp(v), y: T + ph + 14, class: 't', 'text-anchor': 'middle' }, `${v}%`));
    }
    svg.append(mk('line', { x1: xp(a), y1: yp(a), x2: xp(z), y2: yp(z), class: 'dg' }),
      mk('text', { x: xp(z) - 4, y: yp(z) + 12, class: 't', 'text-anchor': 'end' }, 'justo lo que dijo'),
      mk('text', { x: L + pw / 2, y: H - 4, class: 't e', 'text-anchor': 'middle' }, 'lo que dijo'),
      mk('text', { x: 10, y: T + ph / 2, class: 't e', 'text-anchor': 'middle', transform: `rotate(-90 10 ${T + ph / 2})` }, 'lo que pasó'));
    const mx = Math.max(...bins.map((b) => num(b.n)));
    bins.forEach((b) => {
      const r = 4 + Math.sqrt(num(b.n) / mx) * 6, c = mk('circle', { cx: xp(num(b.prob)), cy: yp(num(b.real)), r, class: `p${num(b.n) < 5 ? ' ch' : ''}` });
      c.append(mk('title', {}, `Dijo ${f0(num(b.prob))}% · pasó ${f0(num(b.real))}% · ${b.n} casos`)); svg.append(c);
    });
    w.append(svg, el('small', 'ab-viv-n', 'El tamaño del punto es la cantidad de casos.')); w.title = 'El tamaño del punto es la cantidad de casos. Sobre la diagonal, pasó lo que dijo.';
    return w;
  }
  // Lo medido con cada horizonte (medir_peso_ciclo.py, BTC 2013-2026, tramos 2013-19 y 2020-26): el estado del ciclo pesa 0 a 1 dia,
  // 0,5 (debil) a 1 semana y +-1 a 1 mes; lo de abajo midio peso 0 en los tres. Mismo registro que "descartadas" de mediciones.json
  const SIN_EFECTO = ['VIX', 'flujo de ETF', 'Fear & Greed', 'MVRV', 'SOPR', 'NUPL', 'liquidez de la Fed', 'Wikipedia'];
  function sinEfectoTxt(plz, estadoSuma) {
    if (!['1 día', '1 semana', '1 mes'].includes(plz)) return '';
    return `También se miraron, sin efecto medido a ${plz}: ${(estadoSuma ? SIN_EFECTO : ['estado del ciclo', ...SIN_EFECTO]).join(', ')}.`;
  }
  function drawConclusion(rows) {
    const sec = document.getElementById('conclusion'), c = centralDe(rows || G.rows);
    if (!c || !c.direccion) { sec.hidden = true; return; }
    sec.hidden = false;
    const fs = (c.factores || []).filter((f) => f[0] === 'direccion'), mas = fs.filter((f) => f[1] > 0 && !apagada(f)).sort((a, b) => b[2] - a[2]), menos = fs.filter((f) => f[1] < 0 && !apagada(f)).sort((a, b) => b[2] - a[2]);
    const plz = c.plazo || S.plazo, rf0 = resultadoFinal(rows || G.rows, c), dTxt = dirTxt(rf0.vz.dir);
    const pon = (id, t, cls) => { const e = document.getElementById(id); e.textContent = t || '—'; e.className = cls || ''; };
    const rf = resultadoFinal(rows || G.rows, c);
    document.getElementById('cc-hora-k').textContent = rf.fo ? `Corto plazo · ${plz}` : `Dirección · ${plz}`;
    document.getElementById('cc-ciclo-k').textContent = rf.fo ? 'Ciclo · aporta' : 'Ciclo';
    document.getElementById('cc-ciclo-k').parentElement.title = 'El ciclo mira de meses a un año';
    pon('cc-hora', dTxt, rf0.vz.dir === 'sube' ? 'sube' : rf0.vz.dir === 'baja' ? 'baja' : '');
    const tab = document.getElementById('tm-tab'), zona = tab && !tab.hidden ? (document.getElementById('tm-zona') || {}).textContent || '' : '';
    const zch = document.getElementById('tm-mvrv'), zonas = zch && !zch.hidden ? zch.textContent : '';
    const lc = /compra/i.test(zona) ? 1 : /venta|cara/i.test(zona) ? -1 : 0;
    pon('cc-ciclo', [zona, zonas].filter(Boolean).join(' · '), lc > 0 ? 'sube' : lc < 0 ? 'baja' : '');
    const fr = [];
    fr.push(`Para ${plazoTxt(plz)}: ${dTxt.toLowerCase()} (${favorTxt(c.a_favor, c.en_contra)}).`
      + (mas.length ? ` A favor de la suba pesa más: ${min1(corto_(mas[0][3]))}` : '')
      + (menos.length ? `${mas.length ? '; a' : ' A'} favor de la baja${mas.length ? '' : ' pesa'}: ${min1(corto_(menos[0][3]))}` : '') + (mas.length || menos.length ? '.' : ''));
    // medir_formacion.py: en plata, seguir estas señales rinde ~0 pb por operacion (la comision son 10 pb)
    if (c.direccion !== 'neutral' && !['1 día', '1 semana', '1 mes'].includes(plz)) fr.push('Ojo: medido, estas señales aciertan 52–56% pero cuando fallan pierden más de lo que ganan cuando aciertan: el retorno medio es ~0 antes de comisiones. Es contexto, no alcanza sola para operar.');
    { const v = document.getElementById('cc-vivo'), tx = vivoTxt(c, plz); v.replaceChildren(); v.hidden = !tx; v.title = tx; if (tx) v.append(vivoPill(c, plz)); }
    const fc = fs.find((f) => /^(Estado del ciclo|Ciclo):/.test(f[3]));
    if (fc && plz === '1 semana') fr.push('El estado del ciclo suma poco a 1 semana (0,5 puntos, débil: medido +5 puntos sobre un día normal).');
    else if (lc) fr.push(fc ? `El ciclo (${zona.toLowerCase()}) ya está sumado en este plazo: a 30 días el precio fue para el lado de la zona más seguido que lo normal.`
      : `El ciclo mira meses a un año (${zona.toLowerCase()}): va aparte, no suma a esta dirección.`);
    // el resultado final (BTC): el mismo de la tarjeta de arriba, para que la pagina no diga dos cosas
    const fo = document.getElementById('cc-fondo'), es = MON() === 'BTC' ? estadoHoy() : null;
    const subRes = rf.ve.sub || rf.ciclo;
    fo.hidden = !subRes;
    if (subRes) { fo.className = `ab-cc-fondo ${rf.ve.cls === 'sube' ? 'up' : rf.ve.cls === 'baja' ? 'dn' : ''}`.trim(); fo.replaceChildren(el('b', '', `Resultado: ${rf.ve.label}.`), el('span', '', ` ${subRes}`)); }
    if (es && es.id !== ESTADO_PINTADO) pintarZonas();
    // lo que se miro y no pesa en este plazo (medir_peso_ciclo.py): una linea, sin sumar nada
    { const sn = document.getElementById('cc-sin'), tx = MON() === 'BTC' ? sinEfectoTxt(plz, fs.some((f) => /^Estado del ciclo:/.test(f[3]))) : ''; sn.textContent = tx; sn.hidden = !tx; }
    const cc = document.getElementById('cc-txt');
    cc.replaceChildren(fr[0], ...fr.slice(1).map((x) => el('span', 'ab-cc-mas', ` ${x}`)));
    // en la vista completa el texto largo no se ve: el resultado lleva todo como tooltip
    fo.title = [cc.textContent, document.getElementById('cc-sin').textContent].map((x) => x.trim()).filter(Boolean).join(' ');
  }

  // Las explicaciones largas (como se calcula, que significa) quedan en 2 lineas: se abren tocandolas. La pagina era muy
  // larga (4.300 px en la compu, 5.200 en el celu). Las que abriste quedan abiertas.
  let IND_TODAS = false;   // "Todos los indicadores": agrupados o fila por fila
  const NOTA_ABIERTA = new Set(), EX_MAS = new Set();   // EX_MAS: las explicaciones largas de "Qué estás viendo" que abriste
  function plegarNotas() {
    root.querySelectorAll(':is(.ab-card, .ab-parte-c) .ab-note:not([data-pl]), .ab-card .ab-hero-sub.ab-larga:not([data-pl])').forEach((n) => {
      const t = n.textContent.trim();
      if (t.length < 90 || n.closest('.ab-tm-panel, #compras, #posiciones, .ab-nt-modal')) return;   // las vacías o cortas se revisan de nuevo cuando se llenen
      n.dataset.pl = '1';
      n.classList.add('ab-plegable'); n.tabIndex = 0; n.setAttribute('role', 'button');
      const abierta = NOTA_ABIERTA.has(t.slice(0, 60));
      n.classList.toggle('abierta', abierta); n.setAttribute('aria-expanded', String(abierta));
    });
  }
  function alternarNota(n) {
    const t = n.textContent.trim().slice(0, 60), ab = !n.classList.contains('abierta');
    n.classList.toggle('abierta', ab); n.setAttribute('aria-expanded', String(ab));
    if (ab) NOTA_ABIERTA.add(t); else NOTA_ABIERTA.delete(t);
  }
  document.addEventListener('click', (e) => { const n = e.target.closest && e.target.closest('.ab-plegable'); if (n && !e.target.closest('a')) alternarNota(n); });
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('ab-plegable')) { e.preventDefault(); alternarNota(e.target); } });
  document.addEventListener('toggle', () => setTimeout(plegarNotas, 0), true);   // lo que se arma al abrir una seccion

  // Lo que esta dentro de un desplegable cerrado no se dibuja en cada analisis (cada 12 s): se dibuja al abrirlo y,
  // mientras siga abierto, con cada analisis. Antes se armaba todo aunque no se viera.
  const PEREZOSOS = { senales: () => drawSignals(S.rows),
    ondas: () => drawWaves(S.rows), indicadores: () => drawIndicators(S.rows), aciertos: () => drawHits(S.rows) };
  const pendiente = new Set();
  // "Qué está pasando": no se muestran bloques vacíos ni con error; si no queda nada, una sola línea
  function limpiarContexto(rows) {
    const $ = (id) => document.getElementById(id), vis = (id) => !$(id).hidden;
    const hayFlujo = pick(rows, 'contexto').some((c) => c.clave !== 'error') || pick(rows, 'libro').length > 0;
    $('senales').hidden = !hayFlujo;
    { const cs = pick(rows, 'contexto').filter((c) => c.clave !== 'error'), a = cs.filter((c) => c.senal === 'alcista').length, b = cs.filter((c) => c.senal === 'bajista').length;
      $('sen-res').textContent = cs.length ? `${cs.length} datos · ${a}▲ ${b}▼` : ''; }   // en el resumen del desplegable, aunque esté cerrado
    const hayNoticias = vis('que-pasa') && !!$('qp-news').querySelector('a');
    ['qp-news-t', 'qp-news-n', 'qp-news'].forEach((id) => { $(id).hidden = !hayNoticias; });
    $('ctx-vacio').hidden = hayNoticias || (vis('que-pasa') && vis('qp-clima')) || vis('calendario') || hayFlujo || vis('fed-line') || vis('news-line');
  }
  function perezoso(id) {
    const d = document.getElementById(id);
    if (d && !d.open) { pendiente.add(id); return; }
    pendiente.delete(id);
    try { PEREZOSOS[id](); } catch (e) { console.error(id, e); }
  }
  Object.keys(PEREZOSOS).forEach((id) => {
    const d = document.getElementById(id);
    if (d) d.addEventListener('toggle', () => { if (d.open && pendiente.has(id) && S.rows) perezoso(id); });
  });

  // "Como viene aprendiendo" cambia pocas veces por hora: se redibuja solo si cambiaron sus filas, el plazo, el ancho o el tema
  let aprFirma = '', aprAncho = window.innerWidth;
  window.addEventListener('resize', () => { aprAncho = window.innerWidth; });      // leerlo en medio del dibujado forzaba un re-layout
  function drawLearningSiCambia(rows) {
    const firma = JSON.stringify([S.plazo, aprAncho, window.abOscuro ? window.abOscuro() : 0, pick(rows, 'aprendizaje'), pick(rows, 'aprendizaje_curva')]);
    if (firma === aprFirma) return;
    aprFirma = firma; drawLearning(rows);
  }

  // ---------- que esta pasando: por que se mueve fuerte ----------
  // Cuando hay una suba o baja fuerte junta lo que coincide en el tiempo: liquidaciones o dinero nuevo en futuros,
  // compras o ventas a mercado, compras desde EE.UU. (prima de Coinbase), entradas o salidas de los ETF y las noticias
  // de esas horas (guerras, la Fed, aranceles, hackeos...). Son coincidencias, no pruebas de la causa.
  const TEMA_ORDEN = ['Hackeo de exchange', 'Fed y tasas', 'Guerras grandes', 'Gobierno de EE.UU.', 'Grandes gobiernos', 'ETF', 'Hackeo o quiebra', 'Alibaba', 'Nvidia', 'Alphabet', 'AMD', 'Apple', 'Microsoft', 'Amazon', 'SpaceX', 'Meta', 'Tesla', 'Nasdaq 100', 'S&P 500', 'Strategy', 'Mercado Libre', 'China', 'Economía de EE.UU.', 'Latinoamérica', 'Chips e IA', 'IA y tecnología', 'Grandes tecnológicas', 'Autos eléctricos', 'Espacio y defensa', 'Mercado bursátil', 'Cripto'];
  // acciones (perpetuos): de donde salen sus noticias y desde cuando hay velas
  const ACC_INFO = { BABA: ['Alibaba, China, Wall Street y Hang Seng', 'Binance', 'mediados de 2026'], NVDA: ['Nvidia, chips e IA, economía de EE.UU. y Wall Street', 'Binance', '2026'],
    GOOGL: ['Alphabet/Google, IA y tecnología, economía de EE.UU. y Wall Street', 'Binance', '2026'], AMD: ['AMD, chips e IA, economía de EE.UU. y Wall Street', 'Binance', '2026'],
    AAPL: ['Apple, IA y tecnología, economía de EE.UU. y Wall Street', 'Binance', 'abril de 2026'], MSFT: ['Microsoft, IA y tecnología, economía de EE.UU. y Wall Street', 'Binance', 'abril de 2026'],
    AMZN: ['Amazon (y AWS), IA y tecnología, economía de EE.UU. y Wall Street', 'Binance', 'febrero de 2026'], SPCX: ['SpaceX y Starlink, espacio y defensa, economía de EE.UU. y Wall Street', 'Binance', 'mayo de 2026'],
    META: ['Meta (Facebook, Instagram, WhatsApp), IA y tecnología, economía de EE.UU. y Wall Street', 'Binance', 'marzo de 2026'], TSLA: ['Tesla y Elon Musk, autos eléctricos, economía de EE.UU. y Wall Street', 'Binance', 'enero de 2026'],
    QQQ: ['el Nasdaq, las grandes tecnológicas, la economía de EE.UU. y Wall Street', 'Binance', 'abril de 2026'],
    SPY: ['el S&P 500, las grandes tecnológicas, la economía de EE.UU. y Wall Street', 'Binance', 'abril de 2026'],
    MSTR: ['Strategy (MicroStrategy) y el bitcoin que compra, Bitcoin, economía de EE.UU. y Wall Street', 'Binance', 'fines de octubre de 2026'],
    MELI: ['Mercado Libre, Latinoamérica (Brasil, Argentina, México) y Wall Street', 'Bitget', 'agosto de 2026'] };
  const haceTxt = (t) => {
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
  };
  // clima de las noticias: cada titular suma (bueno) o resta (malo) segun su peso (guerras grandes y gobierno de EE.UU. 3;
  // gobiernos grandes, ETF y hackeos 2; cripto 1) y pierde la mitad de su peso cada 3 horas. Es una lectura del titular.
  function climaNoticias(rows, horas = 6) {
    const now = Date.now(), ns = pick(rows, 'noticia').filter((n) => now - num(n.t) <= horas * 3600000 && num(n.t) <= now + 600000);
    let score = 0; const malas = [], buenas = [];
    ns.forEach((n) => {
      const sgn = n.sesgo === 'alcista' ? 1 : n.sesgo === 'bajista' ? -1 : 0; if (!sgn) return;
      const w = (num(n.impacto) || 1) * Math.pow(0.5, (now - num(n.t)) / (3 * 3600000));
      score += sgn * w; (sgn > 0 ? buenas : malas).push(n);
    });
    const est = score >= 2 ? 'alcista' : score <= -2 ? 'bajista' : 'neutral';
    const temas = (xs) => [...new Set(xs.sort((a, b) => num(b.impacto) - num(a.impacto)).map((n) => n.tema.toLowerCase()))].slice(0, 2).join(', ');
    return { n: ns.length, score, est, buenas: buenas.length, malas: malas.length, tb: temas(buenas), tm: temas(malas) };
  }

  // ---------- proximas compras: el plan de plan_compras.json, con donde esta el precio y que ya se ejecuto ----------
  // el plan de compras: en la version del telefono llega del servidor (api/posiciones) recien con la contraseña de BingX;
  // ya no va adentro de la pagina publicada (generar_pagina.py solo lo mete si existe plan_compras.json en la carpeta)
  let PLAN_COMPRAS = /*PLAN*/null/*FIN*/;
  const PLAN_EMBEBIDO = PLAN_COMPRAS;          // al desconectar, el que vino del servidor se olvida
  // datos[m]: minimo, maximo y precio desde el plan; hist: cuando se bajaron las velas diarias; vivo[m]: ultimo precio en vivo
  const CMP = { datos: {}, hora: null, hist: 0, vivo: {} };
  // ---------- BingX en vivo (solo lectura; api/posiciones.js de Vercel): posiciones y ordenes reales ----------
  // Conectado, "Mis posiciones" sale de BingX (no del JSON) y una compra del plan esta "cargada" si hay una orden limite
  // de compra a ese precio. La contraseña (POSICIONES_CLAVE de Vercel) se guarda en este navegador.
  const BX = { ok: false, posiciones: null, ordenes: null, hora: null, error: null, autorizado: false };
  const BX_API = window.abPosicionesApi || null;       // solo la version del telefono (Vercel) tiene el servidor
  // Tu plan (Proximas compras), Mis posiciones, la capa "Mi plan" y sus avisos: solo para quien conecto BingX con la
  // contraseña de Vercel (POSICIONES_CLAVE) y el servidor la acepto. Sin el servidor de BingX (pagina de Render, que
  // ya pide su propia contraseña) se ven como antes.
  const PLAN_OK = () => (BX_API ? BX.autorizado : !!PLAN_COMPRAS);
  // Con BingX conectado, Proximas compras y Mis posiciones salen directo de BingX (ordenes limite de compra y posiciones
  // abiertas). El plan solo aporta las reglas (toma de ganancias, piramidado, mantenimiento, comision); si no llega, estas
  const REGLAS = { apalancamiento: 5, ganancias: { cada: 0.4, vender: 0.25, niveles: 4 }, piramidar: { cada: 0.15, liq_max: 0.75 } };
  const reglas = () => ({ ...REGLAS, ...(PLAN_COMPRAS || {}) });
  const ORDEN_MON = () => (window.abActivo ? window.abActivo.todos() : []);
  function monedasPlan() {
    const ms = BX.ok ? [...new Set([...Object.keys(BX.posiciones || {}), ...Object.keys(BX.ordenes || {})])]
      : PLAN_COMPRAS ? [...new Set(PLAN_COMPRAS.compras.map((c) => c.moneda))] : [];
    const o = ORDEN_MON(), k = (m) => (o.indexOf(m) < 0 ? 99 : o.indexOf(m));
    return ms.sort((a, b) => k(a) - k(b) || a.localeCompare(b));
  }
  const bxClave = () => { try { return localStorage.getItem('ab-bingx-clave'); } catch (e) { return null; } };
  async function bxLeer() {
    const clave = bxClave();
    if (!BX_API || !clave) { BX.ok = false; return; }
    BX.leido = Date.now();
    try {
      const r = await fetch(BX_API, { headers: { 'x-clave': clave }, cache: 'no-store' });
      if (r.status !== 401 && r.status !== 503) BX.autorizado = true;     // la contraseña paso (aunque BingX falle un rato)
      const j = await r.json().catch(() => ({}));
      if (j.plan &&typeof j.plan === 'object' && Array.isArray(j.plan.compras)) PLAN_COMPRAS = j.plan;   // el plan privado
      BX.planError = j.plan_error || null;
      if (j.ok) {
        Object.assign(BX, { ok: true, posiciones: j.posiciones || {}, ordenes: j.ordenes, hora: new Date(j.hora), error: null, capital: j.capital || null,
          pnlLeido: Object.values(j.posiciones || {}).reduce((a, p) => a + (p.resultado || 0), 0) });
        pnlRef();
      }
      else {
        Object.assign(BX, { ok: false, error: j.error || `error ${r.status}` });
        if (r.status === 401) { BX.autorizado = false; try { localStorage.removeItem('ab-bingx-clave'); } catch (e) { /* idem */ } }
      }
    } catch (e) { BX.error = 'sin conexión con el servidor'; }
    planVisible();
  }
  // orden puesta: con BingX, las que tienen su orden emparejada (comprasDe); sin BingX, lo que dice el plan
  const cargada = (c) => (c.deBingx ? true : BX.ok && BX.ordenes ? false : !!c.cargada);
  // Cada 15 s se redibuja con el precio en vivo (WebSocket, ver pnlConectar). Las velas diarias (minimo y maximo desde el
  // plan) se bajan cada 2 min, o antes si de una cripto no llega el precio en vivo. Antes eran 4 pedidos cada 15 s.
  const CMP_HIST = 120000, CMP_VIVO = 30000;
  function cmpVivo(m, p) {
    CMP.vivo[m] = Date.now();
    const d = CMP.datos[m]; if (!d || !(p > 0)) return;      // hasta que lleguen las velas diarias
    d.precio = p; if (p < d.bajo) d.bajo = p; if (p > d.alto) d.alto = p;
    d.minVivo = Math.min(d.minVivo === undefined ? p : d.minVivo, p);      // lo mas bajo entre vuelta y vuelta (avisos)
  }
  // si ya hay una vuelta en camino (al abrir la app se pedia dos veces: la del arranque y la de BingX recien leido), esa
  function cmpPrecios() { return CMP.vuelo || (CMP.vuelo = cmpPedir().finally(() => { CMP.vuelo = null; })); }
  async function cmpPedir() {
    if (!PLAN_OK()) return;                                // sin BingX conectado el plan no se muestra: no hace falta pedir nada
    const mons = monedasPlan(), ahora = Date.now(), hist = ahora - CMP.hist > CMP_HIST;
    const pedir = hist ? mons : mons.filter((m) => !CMP.datos[m] || ahora - (CMP.vivo[m] || 0) > CMP_VIVO);
    // desde el inicio del dia del plan: con la hora exacta, el primer dia (vela diaria abierta antes) no venia y quedaba vacio
    const d0 = PLAN_COMPRAS && PLAN_COMPRAS.desde ? PLAN_COMPRAS.desde : Date.now() - 30 * 86400000, desde = d0 - (d0 % 86400000);
    // solo los dias desde el plan: con limit=1500 Binance cobraba 10 de peso por pedido aunque vinieran 20 velas (4 criptos cada 15 s)
    const dias = Math.min(1500, Math.ceil((Date.now() - desde) / 86400000) + 2);
    const poner = (m, bajo, alto, precio) => {
      const v = ahora - (CMP.vivo[m] || 0) < 5000 && CMP.datos[m] ? CMP.datos[m].precio : null;   // el en vivo es mas nuevo
      CMP.datos[m] = { bajo: v ? Math.min(bajo, v) : bajo, alto: v ? Math.max(alto, v) : alto, precio: v || precio };
    };
    if (hist && mons.length) CMP.hist = ahora;
    await Promise.all(pedir.map(async (m) => {
      const s = `${m}USDT`;
      try {
        const k = await (await fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${s}&interval=1d&startTime=${desde}&limit=${dias}`)).json();
        if (!Array.isArray(k) || !k.length) throw new Error('vacio');
        poner(m, Math.min(...k.map((x) => +x[3])), Math.max(...k.map((x) => +x[2])), +k[k.length - 1][4]);
      } catch (e) {
        try {
          const j = await (await fetch(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${s}&interval=D&start=${desde}&limit=${Math.min(1000, dias)}`)).json();
          const k = j.result.list;
          if (!k || !k.length) throw new Error('vacio');
          poner(m, Math.min(...k.map((x) => +x[3])), Math.max(...k.map((x) => +x[2])), +k[0][4]);
        } catch (e2) { /* sin datos de esa cripto: queda lo ultimo */ }
      }
    }));
    CMP.hora = new Date(); drawCompras(); drawPosiciones(); if (window.abNotif) window.abNotif.plan();
  }
  function drawCompras() {
    const sec = document.getElementById('compras'), body = document.getElementById('cmp-body');
    if (!PLAN_OK() || !ES_CRIPTO(MON())) { sec.hidden = true; return; }      // el plan es de criptos y solo con BingX conectado
    sec.hidden = false; body.replaceChildren();
    const mons = monedasPlan().filter((m) => comprasDe(m).length || !BX.ok);
    if (!mons.length) body.append(el('p', 'ab-note', 'No tenés órdenes límite de compra puestas en BingX.'));
    mons.forEach((m) => {
      const d = CMP.datos[m], cs = comprasDe(m).slice().sort((a, b) => b.precio - a.precio);
      const box = el('div', 'ab-cmp'), h = el('div', 'ab-cmp-h');
      const hechas = cs.filter((c) => cmpHecha(c, d)).length;
      h.append(el('b', '', m), el('span', '', !d ? 'cargando precio…' : BX.ok ? `ahora ${fp(d.precio)} · ${cs.length} ${cs.length === 1 ? 'orden' : 'órdenes'} en BingX` : `ahora ${fp(d.precio)} · ${hechas}/${cs.length} ejecutadas`));
      box.append(h);
      let marcado = false, prox = false;
      cs.forEach((c) => {
        const hecha = cmpHecha(c, d);
        if (d && !marcado && d.precio > c.precio) { box.append(el('div', 'ab-cmp-now', `ahora ${fp(d.precio)}`)); marcado = true; }
        const dist = d ? (d.precio / c.precio - 1) * 100 : null;
        let cls = 'ab-cmp-row', ic = '○', st = '';
        const conBx = !c.en_posicion && !!bxEjecutadas(m, d);
        if (hecha) { cls += ' ok'; ic = '✔'; st = c.en_posicion ? 'En tu posición' : conBx ? (c.extra_agregado ? 'Se ejecutó · en tu posición' : `Se ejecutó · sumá ${f0(c.extra)} de margen`) : c.cargada ? (c.extra_agregado ? 'Se ejecutó' : `Se ejecutó · sumá ${f0(c.extra)} de margen`) : 'Tocó el precio (sin orden)'; }
        // el precio paso por ahi, pero BingX no tiene la orden y la posicion no crecio (si la orden esta puesta, sigue esperando:
        // el minimo puede ser de antes de que la movieras)
        else if (conBx && tocada(c, d) && !cargada(c)) { ic = '⚠'; cls += ' carga'; st = 'Tocó el precio · revisá la orden'; }
        else if (!cargada(c)) { ic = '✎'; st = dist !== null && dist <= 3 ? `¡Cargá la orden! (a ${f1(dist)}%)` : 'Falta cargar la orden'; if (dist !== null && dist <= 3) cls += ' carga'; }
        else { ic = '⏳'; st = dist === null ? 'Orden puesta' : `Orden puesta · a ${f1(dist)}%`; }
        if (!hecha && !prox) { cls += ' prox'; prox = true; }
        const row = el('div', cls), mid = el('div');
        mid.append(el('b', '', `${nCompra(c)} · ${fp(c.precio)}`), el('em', '', c.deBingx && BX.ok ? `Orden ${f0(c.orden)} USDT · ${ar.format(',.4f')(c.cantidad)} ${m}` : `Orden ${f0(c.orden)} · margen extra ${f0(c.extra)}`));
        const stEl = el('span', 'st', st);
        if (ic === '⚠') stEl.title = 'El precio llegó a esta compra pero tu posición en BingX todavía no creció: la orden no se llenó, se movió o falta que BingX la refleje (se lee cada minuto).';
        row.append(el('span', '', ic), mid, stEl); box.append(row);
      });
      if (d && !marcado) box.append(el('div', 'ab-cmp-now', `ahora ${fp(d.precio)}`));
      body.append(box);
    });
    const hr = document.getElementById('cmp-hora');
    hr.textContent = CMP.hora ? `precios ${CMP.hora.toLocaleTimeString('es-AR', { ...tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}` : '—';
  }
  // ---------- mis posiciones (las mismas cuentas que posiciones.py) ----------
  // La compra ya se ejecuto: estaba en la posicion de BingX cuando se armo el plan, o:
  // - con BingX conectado: el precio llego Y la posicion crecio lo que suman las compras hasta esa (de la mas alta a la
  //   mas baja). Si el precio llego pero la posicion no crecio, no cuenta (la orden no se lleno o se movio).
  // - sin BingX: el precio la toco desde que se armo el plan.
  const tocada = (c, d) => !!(d && d.bajo <= c.precio);
  const nCompra = (c) => (typeof c.n === 'number' ? `#${c.n}` : String(c.n));     // "#3", o "extra 1" (una orden de BingX que no esta en el plan)
  // Las compras de cada cripto. Con BingX conectado, las pendientes salen de tus ordenes limite de compra de BingX (precio
  // y valor reales: si moves una orden alla, se ve aca sin tocar el plan). Se emparejan con las del plan que no estaban
  // en la posicion, de abajo hacia arriba: las que quedan arriba sin orden son las que ya se ejecutaron (si la posicion
  // crecio) o las que falta cargar. El numero y el margen extra salen del plan; una orden de BingX de mas va como "extra".
  const COMPRAS_MEMO = new Map();
  function comprasDe(m) {
    const ords = BX.ok && BX.ordenes ? BX.ordenes[m] || [] : null, memo = COMPRAS_MEMO.get(m);
    if (memo && memo.plan === PLAN_COMPRAS && memo.ords === ords && memo.directo === BX.ok) return memo.lista;   // los mismos objetos (cmpHecha los compara)
    if (BX.ok) {                                                // directo de BingX: tus ordenes limite de compra, de la mas alta a la mas baja
      const lista = (ords || []).slice().sort((a, b) => b.precio - a.precio).map((o, i) => ({ moneda: m, n: i + 1, precio: o.precio, orden: o.valor,
        cantidad: o.cantidad, extra: null, cargada: true, deBingx: true }));
      COMPRAS_MEMO.set(m, { plan: PLAN_COMPRAS, ords, lista, directo: true });
      return lista;
    }
    const plan = PLAN_COMPRAS ? PLAN_COMPRAS.compras.filter((c) => c.moneda === m) : [];
    let lista = plan;
    if (ords) {
      const os = ords.slice().sort((a, b) => b.precio - a.precio);
      const enPos = plan.filter((c) => c.en_posicion), resto = plan.filter((c) => !c.en_posicion).sort((a, b) => b.precio - a.precio);
      // cada orden con la compra del plan de precio mas parecido, sin cruzarse (de arriba hacia abajo): si cancelaste la de
      // mas abajo, la orden que queda sigue con su compra. Las compras sin orden quedan solas (ejecutadas o por cargar)
      const nPar = Math.min(os.length, resto.length);
      let mejor = null;
      const elegir = (desde, faltan, usados) => {       // combinaciones de compras (en orden) para las nPar ordenes de mas abajo
        if (!faltan) {
          const ords = os.slice(os.length - nPar), costo = usados.reduce((t, j, i) => t + Math.abs(Math.log(ords[i].precio / resto[j].precio)), 0);
          if (!mejor || costo < mejor.costo - 1e-12) mejor = { costo, usados: usados.slice() };
          return;
        }
        for (let j = desde; j <= resto.length - faltan; j++) { usados.push(j); elegir(j + 1, faltan - 1, usados); usados.pop(); }
      };
      elegir(0, nPar, []);
      const par = new Map((mejor ? mejor.usados : []).map((j, i) => [j, os[os.length - nPar + i]]));
      const extras = os.slice(0, os.length - nPar).map((o, i) => ({ moneda: m, n: `extra ${i + 1}`, extra: 0, extra_agregado: true,
        precio: o.precio, orden: o.valor, cargada: true, deBingx: true, precioPlan: null }));
      const res = resto.map((c, j) => (par.has(j) ? { ...c, precio: par.get(j).precio, orden: par.get(j).valor, cargada: true, deBingx: true, precioPlan: c.precio } : c));
      lista = enPos.concat(extras, res);
    }
    COMPRAS_MEMO.set(m, { plan: PLAN_COMPRAS, ords, lista, directo: false });
    return lista;
  }
  function bxEjecutadas(m, d) {
    const vivo = BX.ok ? (BX.posiciones || {})[m] : null, base = PLAN_COMPRAS && (PLAN_COMPRAS.posiciones || {})[m];
    if (!vivo || !base || !d) return null;
    const conOrdenes = !!BX.ordenes;
    const pend = comprasDe(m).filter((c) => !c.en_posicion).sort((a, b) => b.precio - a.precio);
    const out = new Set();
    let espera = base.cantidad;
    for (const c of pend) {
      if (c.deBingx) break;                                       // su orden sigue abierta en BingX: no se ejecuto
      if (!conOrdenes && !tocada(c, d)) break;                    // sin las ordenes de BingX: el precio tuvo que llegar
      const q = c.orden / c.precio; espera += q;
      if (vivo.cantidad >= espera - q * 0.1) out.add(c); else break;   // 10% de margen por el redondeo de BingX
    }
    return out;
  }
  const cmpHecha = (c, d) => {
    if (c.deBingx && BX.ok) return false;                     // una orden abierta en BingX todavia no se ejecuto
    if (c.en_posicion) return true;
    const ej = bxEjecutadas(c.moneda, d);
    return ej ? ej.has(c) : tocada(c, d);
  };
  // BingX da como margen lo que QUEDA (lo puesto mas el resultado): su liquidacion lo confirma (cantidad x distancia a la
  // liquidacion = ese margen). Lo puesto = ese menos el resultado. Si no cuadra (p. ej. margen cruzado), se toma tal cual.
  function margenPuesto(p) {
    if (p && p.puesto !== undefined) return p.puesto;                // ya lo calcula /api/posiciones
    if (!p || !p.margen) return p ? p.margen || 0 : 0;
    const neto = p.liquidacion && p.marca && Math.abs((p.signo || 1) * p.cantidad * (p.marca - p.liquidacion) - p.margen) < 0.15 * p.margen;
    return neto ? p.margen - (p.resultado || 0) : p.margen;
  }
  function planEstado(m, d) {
    const P = reglas(), mt = P.mantenimiento || {}, r = mt[m] !== undefined ? mt[m] : (mt.otras !== undefined ? mt.otras : 0.01);
    const cs = comprasDe(m), vivo = BX.ok ? (BX.posiciones || {})[m] : undefined;
    const corto = !!(vivo && vivo.signo < 0);      // short de BingX: las reglas del plan (ganancias, piramidar, liquidacion del plan) son para long
    const lev = (vivo && vivo.apalancamiento) || P.apalancamiento || 5;      // margen de las ordenes que falten: el de BingX
    const base = BX.ok ? vivo : (P.posiciones || {})[m];
    const hechas = cs.filter((c) => cmpHecha(c, d) && (BX.ok || c.en_posicion || c.cargada));
    const nuevas = BX.ok ? [] : base ? hechas.filter((c) => !c.en_posicion) : hechas;     // BingX ya incluye lo ejecutado
    const sum = (xs, f) => xs.reduce((s, c) => s + f(c), 0);
    let margen, nocional, cantidad;
    if (base) {
      margen = base.margen + sum(nuevas, (c) => c.orden / lev);
      nocional = base.cantidad * base.entrada + sum(nuevas, (c) => c.orden); cantidad = base.cantidad + sum(nuevas, (c) => c.orden / c.precio);
    } else {
      margen = sum(hechas, (c) => c.orden / lev) + sum(cs.filter((c) => c.extra_agregado), (c) => c.extra);
      nocional = sum(hechas, (c) => c.orden); cantidad = sum(hechas, (c) => c.orden / c.precio);
    }
    const liqDe = (n, q, mg) => (q > 0 ? Math.max(0, (n - mg) / (q * (1 - r))) : null);
    const puesto = vivo ? margen - (vivo.margen - margenPuesto(vivo)) : margen;     // para las cuentas: lo puesto, no lo que queda
    const out = { moneda: m, hechas: hechas.length, total: cs.length, precio: d ? d.precio : null, margen, margen_puesto: puesto, base: !!base, bingx: !!vivo, corto };
    if (cantidad <= 0 || !d) return out;
    const prom = nocional / cantidad, valor = cantidad * d.precio, liq = vivo && vivo.liquidacion ? vivo.liquidacion : corto ? null : liqDe(nocional, cantidad, puesto);
    // Precio de equilibrio (como el de BingX): el que deja la posicion en cero contando comisiones y funding. Con BingX: el
    // suyo si lo da; si no, la entrada con lo ya realizado (comisiones pagadas y funding) y la comision de cerrar. Sin
    // BingX: la entrada mas la comision de abrir y la de cerrar (taker, 0,05% por defecto; "comision" en el plan)
    const fee = P.comision !== undefined ? P.comision : 0.0005;
    const eq = vivo && vivo.equilibrio ? vivo.equilibrio
      : vivo && vivo.realizado !== undefined ? (corto ? (nocional + vivo.realizado) / (cantidad * (1 + fee)) : (nocional - vivo.realizado) / (cantidad * (1 - fee)))
        : (prom * (1 + fee)) / (1 - fee);
    // resultado: con BingX, el suyo (precio de marca) movido en vivo como el total de arriba; sin BingX, al precio de ahora
    const pnl = vivo ? pnlMoneda(m) : valor - nocional;
    Object.assign(out, { promedio: prom, equilibrio: eq, cantidad, nocional, valor, pnl, pnl_pct: (pnl / puesto) * 100,
      apalancamiento_real: valor / (puesto + pnl), liquidacion: liq, dist_liq: liq ? (corto ? liq / d.precio - 1 : 1 - liq / d.precio) * 100 : null });
    // si el precio baja hasta la liquidacion, antes se ejecutan las compras que faltan: la liquidacion de verdad es esta
    const pend = cs.filter((c) => !hechas.includes(c));
    if (!corto && pend.length) out.liq_plan = liqDe(nocional + sum(pend, (c) => c.orden), cantidad + sum(pend, (c) => c.orden / c.precio), puesto + sum(pend, (c) => c.orden / lev));
    const g = P.ganancias;
    if (!corto && g) out.ganancias = Array.from({ length: g.niveles || 4 }, (_, i) => { const k = i + 1, px = eq * (1 + g.cada * k);    // sobre el equilibrio
      return { k, precio: px, vender: cantidad * g.vender, usdt: cantidad * g.vender * px, alcanzado: d.alto !== undefined && d.alto >= px }; });
    const pz = P.piramidar;
    if (!corto && pz) {
      const lmax = pz.liq_max * (cs.length ? Math.min(...cs.map((c) => c.precio)) : prom), k = lmax * (1 - r);
      let a = d.precio > k ? (k * cantidad - nocional + puesto) / (1 - k / d.precio) : 0;
      a = Math.max(0, Math.min(a, lev * puesto - nocional));
      out.piramidar = { disponible: d.precio >= eq * (1 + pz.cada), desde: eq * (1 + pz.cada), sumar: a, monedas: a / d.precio,
        liq_nueva: liqDe(nocional + a, cantidad + a / d.precio, puesto), liq_max: lmax };
    }
    return out;
  }
  window.abPlanEstado = planEstado;
  // al cambiar de activo (contexto de app.js): mostrar u ocultar el plan y las posiciones
  if (window.abActivo) window.abActivo.subscribe(() => {
    drawCompras(); drawPosiciones();
    const chip = document.querySelector('#layers [data-layer="plan"]'), con = PLAN_OK() && ES_CRIPTO(MON());   // capa "Mi plan": solo criptos
    if (chip && chip.hidden === con) { chip.hidden = !con; syncLayers(); }
  });
  // minimo probable a 6 meses (modelo de armar_termometro.py, viene en la fila 'piso' del analisis; como analisis.js)
  let PISO = null;
  try { PISO = JSON.parse(localStorage.getItem('ab-piso')) || null; } catch (e) { PISO = null; }
  const pisoCdf = (x, xs, ys) => { if (x <= xs[0]) return 0; if (x >= xs[xs.length - 1]) return 1;
    for (let i = 1; i < xs.length; i++) if (x <= xs[i]) { const lo = xs[i - 1], hi = xs[i]; return hi === lo ? ys[i - 1] : ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - lo)) / (hi - lo); }
    return 1; };
  function pisoProb(m, precio, nivel) {          // probabilidad (0-1) de que el minimo de 6 meses quede debajo de 'nivel'
    if (!PISO || !PISO.vol[m] || !(precio > 0) || !(nivel > 0)) return null;
    const x = Math.log(nivel / precio), pz = pisoCdf(x / PISO.vol[m], PISO.zc || PISO.z, PISO.grid), own = PISO.own[m];   // zc: zona del ciclo de hoy
    return own ? 0.5 * pz + 0.5 * pisoCdf(x, own, PISO.grid) : pz;
  }
  /* Chance de tocar 'nivel' en los proximos 180 dias segun los años bajistas anteriores (solo 2018 y 2022, ANIOS_BAJISTAS; 2014 no) desde la fecha de hoy.
     x = nivel/precio - 1 (en %). Por cada año bajista de PISO.bajistas[m] se toman las filas (cada 7 dias; [dia del año, caida % del
     minimo de los 180 dias siguientes]) con |dia - dia de hoy (UTC)| <= 21; la fraccion de esas filas con caida <= x es el resultado
     del año; la chance es el promedio entre años (cada año pesa igual). Devuelve {p, anios: [[año, fraccion, peor caida, mejor caida,
     filas, filas que tocan]], peor} (peor = la caida mas grande de todas las filas cercanas). Sin años con filas: null (se usa pisoProb). */
  const ANIOS_BAJISTAS = [2018, 2022];
  function pisoProbBajista(m, precio, nivel, nowMs = Date.now()) {
    const B = PISO && PISO.bajistas && PISO.bajistas[m];
    if (!B || !(precio > 0) || !(nivel > 0)) return null;
    const d = new Date(nowMs), doy = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
    const x = (nivel / precio - 1) * 100, anios = [];
    Object.keys(B).sort().filter((y) => ANIOS_BAJISTAS.includes(+y)).forEach((y) => {
      const f = B[y].filter((e) => Math.abs(e[0] - doy) <= 21);
      if (!f.length) return;
      const c = f.map((e) => e[1]), n = c.filter((v) => v <= x).length;
      anios.push([+y, n / f.length, Math.min(...c), Math.max(...c), f.length, n]);
    });
    if (!anios.length) return null;
    return { p: anios.reduce((a, r) => a + r[1], 0) / anios.length, anios, peor: Math.min(...anios.map((r) => r[2])) };
  }
  function pisoNivel(m, precio, conf) {          // precio que no se rompe en 6 meses con 'conf' % de confianza
    if (!PISO || !PISO.vol[m]) return null;
    let lo = precio * Math.exp(-6), hi = precio * Math.E;
    for (let k = 0; k < 60; k++) { const mid = Math.sqrt(lo * hi); if (pisoProb(m, precio, mid) < 1 - conf / 100) lo = mid; else hi = mid; }
    return Math.sqrt(lo * hi);
  }
  function drawPosiciones() {
    const sec = document.getElementById('posiciones'), body = document.getElementById('pos-body');
    if (!PLAN_OK() || !ES_CRIPTO(MON())) { sec.hidden = true; if (typeof pnlConectar === 'function') pnlConectar(); return; }
    sec.hidden = false; body.replaceChildren();
    const sgn = (x, f = f0) => `${x >= 0 ? '+' : '−'}${f(Math.abs(x))}`;
    const monsP = BX.ok ? monedasPlan().filter((m) => (BX.posiciones || {})[m]) : monedasPlan();
    if (BX.ok && !monsP.length) body.append(el('p', 'ab-note', 'No tenés posiciones abiertas en BingX.'));
    monsP.forEach((m) => {
      const vv = BX.ok ? (BX.posiciones || {})[m] : null, d = CMP.datos[m] || (vv && vv.marca > 0 ? { precio: vv.marca, bajo: vv.marca, alto: vv.marca } : undefined), e = planEstado(m, d), box = el('div', 'ab-cmp'), h = el('div', 'ab-cmp-h');
      h.append(el('b', '', m), el('span', '', !d ? 'cargando precio…' : BX.ok ? `ahora ${fp(d.precio)} · ${e.total ? `${e.total} ${e.total === 1 ? 'orden pendiente' : 'órdenes pendientes'}` : 'sin órdenes pendientes'}` : `ahora ${fp(d.precio)} · ${e.hechas}/${e.total} compras del plan`));
      box.append(h);
      if (e.cantidad === undefined) { box.append(el('p', 'ab-note', d ? `Ninguna compra ejecutada todavía. Margen ya puesto: ${f0(e.margen)} USDT.` : '')); body.append(box); return; }
      const kv = el('div', 'ab-pos-kv'), cell = (k, v, cls = '') => { const c = el('div'); c.append(el('small', '', k), el('b', cls, v)); kv.append(c); };
      cell('Cantidad', `${ar.format(',.4f')(e.cantidad)} ${m}`);
      { const c = el('div'), sm = el('small', '', 'Precio de equilibrio'); sm.title = 'El que deja la posición en cero con las comisiones de BingX (y el funding pagado): como el de BingX.';
        c.append(sm, el('b', '', fp(e.equilibrio)), el('small', '', `entrada ${fp(e.promedio)}`)); kv.append(c); }
      cell('Resultado', `${sgn(e.pnl)} USDT (${sgn(e.pnl_pct, f1)}%)`, e.pnl >= 0 ? 'ab-pos-ok' : 'ab-pos-bad');
      { const c = el('div'), sm = el('small', '', 'Margen');
        sm.title = 'Lo que queda de margen en la posición (como en BingX): lo que perdés si la liquidan.';
        c.append(sm, el('b', '', `${f0(e.margen)} USDT`));
        if (Math.abs(e.margen_puesto - e.margen) >= 1) c.append(el('small', '', `queda · pusiste ${f0(e.margen_puesto)}`));
        kv.append(c); } cell('Posición', `${f0(e.valor)} USDT`); cell('Apalancamiento real', `${f1(e.apalancamiento_real)}x`);
      cell('Liquidación', e.liquidacion ? `${fp(e.liquidacion)} (${f0(e.dist_liq)}% ${e.corto ? 'arriba' : 'abajo'})` : 'no se liquida', e.liquidacion && e.dist_liq < 15 ? 'ab-pos-bad' : '');
      box.append(kv);
      const lr = e.corto ? null : (e.liq_plan || e.liquidacion), pb = lr ? pisoProbBajista(m, d.precio, lr) : null, pp = lr ? (pb ? pb.p : pisoProb(m, d.precio, lr)) : null, n95 = pisoNivel(m, d.precio, 95), n90 = pisoNivel(m, d.precio, 90);   // null sin modelo de volatilidad
      if (n95 || pb) {      // sin modelo de volatilidad (p. ej. MSTR) alcanza con los años bajistas
        // visual: la chance de tocar la liquidacion (marca: 5%, el objetivo) y una regla de precios con la liquidacion, los
        // pisos al 90 y 95% y la peor caida de años bajistas; el texto completo queda en "Detalle"
        const rg = el('div', 'ab-pos-rg ab-pos-rgv');
        rg.style.setProperty('--rg-col', pp === null ? 'var(--color-ok)' : pp > 0.2 ? 'var(--color-bad)' : pp > 0.05 ? 'var(--color-warn)' : 'var(--color-ok)');
        const det = [];
        if (pp !== null) {
          rg.append(vMedidor(pp * 100, 5, pb ? 'chance de tocar tu liquidación (años bajistas)' : 'chance de tocar tu liquidación', e.liq_plan ? `contando las compras que faltan (liq. ${fp(e.liq_plan)})` : 'meta: 5% o menos', pp > 0.2 ? 'dn' : pp > 0.05 ? 'warn' : 'up'));
          const pct = pp < 0.01 ? 'menos de 1' : f0(pp * 100), cx = e.liq_plan ? ` (contando las compras que faltan, que se ejecutarían en la bajada: liquidación en ${fp(e.liq_plan)})` : '';
          if (pb) {
            const ys = pb.anios.map((r) => r[0]).join(', '), ap = (v) => f0(Math.abs(v));
            det.push(`Chance de tocar tu liquidación en los próximos 6 meses según los años bajistas (${ys}) desde esta fecha: ${pct}%${cx}.`);
            det.push(pb.anios.map((r) => `${r[0]}: ${r[5] === r[4] ? `se habría tocado (cayó entre ${ap(r[3])}% y ${ap(r[2])}%)` : r[5] ? `en ${r[5]} de ${r[4]} fechas cercanas (${ap(r[3])}% a ${ap(r[2])}%)` : `no (cayó hasta ${ap(r[2])}%)`}`).join(' · ') + '.');
          } else det.push(`Chance de tocar tu liquidación en los próximos 6 meses (modelo de volatilidad, sin años bajistas para ${m}): ${pct}%${cx}.`);
        } else { rg.append(vFicha('✓ esta posición no se liquida', 'up')); det.push('Esta posición no se liquida.'); }
        if (n95 && PISO.zc && PISO.zona) det.push(`Ajustado al ciclo de hoy (BTC ${PISO.zona}): se usa cuánto cayó en 6 meses estando en esta zona, no el promedio de siempre.`);
        const pbp = pb || (PISO.bajistas && pisoProbBajista(m, d.precio, d.precio)), lv5 = pbp ? d.precio * (1 + pbp.peor / 100) * 0.98 : null;   // peor caida de las fechas cercanas de los años bajistas, con 2% de margen
        if (n95 && n90) det.push(`En 6 meses ${m} no baja de ${fp(n90)} con 90% de confianza (modelo), ni de ${fp(n95)} con 95% (modelo). Para que el riesgo sea de 5% o menos, la liquidación tiene que quedar debajo de ${fp(lv5 || n95)}${lv5 ? ' (peor caída de los años bajistas desde esta fecha, más 2% de margen)' : ''}.`);
        else if (lv5) det.push(`Para que el riesgo sea de 5% o menos, la liquidación tiene que quedar debajo de ${fp(lv5)} (peor caída de los años bajistas desde esta fecha, más 2% de margen).`);
        const bj = ((PISO.anteriores || {})[m] || []).filter((a) => a[1] === 'bajista' && ANIOS_BAJISTAS.includes(+a[0]));
        let lv = null;
        if (bj.length) {
          const peor = bj.reduce((a, b) => (b[2] < a[2] ? b : a)); lv = d.precio * (1 + peor[2] / 100);
          det.push(`En años bajistas anteriores, desde esta fecha cayó hasta ${bj.map((a) => `${f0(Math.abs(a[2]))}% (${a[0]})`).join(', ')}: con la peor, ${fp(lv)}, tu liquidación ${!lr || lr < lv ? 'aguantaría' : 'no aguantaría'}.`);
        }
        const marcas = [...(n90 && n95 ? [[n90, '90% modelo', 'piso'], [n95, '95% modelo', 'piso']] : []), ...(lv ? [[lv, 'peor año', 'peor']] : []), ...(lr ? [[lr, 'liquidación', 'liq']] : []), [d.precio, 'ahora', 'ahora']].filter((x) => x[0] > 0);
        const lo = Math.min(...marcas.map((x) => x[0])) * 0.96, hi = d.precio * 1.02, esc = el('div', 'ab-pos-esc');
        esc.setAttribute('role', 'img'); esc.setAttribute('aria-label', marcas.map((x) => `${x[1]} ${fp(x[0])}`).join(', '));
        if (n90 && n95) { const zona = el('span', 'ab-pos-esc-z'); zona.style.left = `${((Math.min(n95, n90) - lo) / (hi - lo)) * 100}%`; zona.style.width = `${((d.precio - Math.min(n95, n90)) / (hi - lo)) * 100}%`; esc.append(zona); }
        // etiquetas sin encimarse: arriba o abajo segun haya lugar (a menos de 24% de otra en la misma fila cambia de fila;
        // si no entra en ninguna, queda solo la marca y la cifra en el title). En los bordes se alinean hacia adentro
        const filas = [[], []];
        marcas.sort((a, b) => a[0] - b[0]).forEach(([v, k, cls]) => {
          const x = ((v - lo) / (hi - lo)) * 100, fila = cls === 'ahora' ? 0 : filas.findIndex((f) => !f.length || x - f[f.length - 1] >= 24);
          const mk = el('span', `ab-pos-esc-m ${cls}${fila === 1 ? ' abajo' : ''}${fila < 0 ? ' sin' : ''}${x < 12 ? ' izq' : x > 88 ? ' der' : ''}`);
          mk.style.left = `${x}%`; mk.title = `${k}: ${fp(v)}`;
          if (fila >= 0) { filas[fila].push(x); mk.append(el('small', '', k), el('b', '', fp(v))); }
          esc.append(mk);
        });
        rg.append(esc); requestAnimationFrame(() => acomodarEsc(esc));
        if (lr) rg.append(vFicha(!lv ? `liquidación ${f0((1 - lr / d.precio) * 100)}% abajo` : lr < lv ? '✓ aguanta la peor caída' : '✗ no aguanta la peor caída', !lv ? '' : lr < lv ? 'up' : 'dn', det[det.length - 1]));
        const dd = el('details', 'ab-pos-det'); dd.append(el('summary', '', 'Detalle'), el('p', '', det.join(' '))); rg.append(dd);
        box.append(el('p', 'ab-pos-sec', 'Riesgo a 6 meses'), rg);
      }
      if (e.ganancias) {
        box.append(el('p', 'ab-pos-sec', 'Toma de ganancias (a spot)'));
        let prox = false;
        e.ganancias.forEach((g) => {
          let cls = 'ab-cmp-row'; if (g.alcanzado) cls += ' ok'; else if (!prox) { cls += ' prox'; prox = true; }
          const row = el('div', cls), mid = el('div');
          mid.append(el('b', '', `+${f0(g.k * reglas().ganancias.cada * 100)}% · ${fp(g.precio)}`), el('em', '', `Pasar ${ar.format(',.4f')(g.vender)} ${m} (~${f0(g.usdt)} USDT)`));
          row.append(el('span', '', g.alcanzado ? '✔' : '○'), mid, el('span', 'st', g.alcanzado ? 'Llegó: vendé' : `a ${f1((g.precio / d.precio - 1) * 100)}%`));
          box.append(row);
        });
      }
      if (e.piramidar) {
        const z = e.piramidar, pz = el('div', `ab-pos-pz${z.disponible ? ' on' : ''}`);
        // con una barra: cuanto falta para que se habilite (desde el equilibrio hasta el precio que la habilita)
        if (z.disponible) { pz.append(vFicha(`＋ ${f0(z.sumar)} USDT sin plata nueva`, 'up'), vFicha(`liq. quedaría en ${fp(z.liq_nueva)}`, 'warn')); pz.title = `Podés sumar ${f0(z.sumar)} USDT de posición (${ar.format(',.4f')(z.monedas)} ${m}): sacás margen y abrís más long.`; }
        else {
          const av = Math.max(0, Math.min(100, ((d.precio - e.equilibrio) / (z.desde - e.equilibrio)) * 100));
          pz.append(vMedidor(av, null, `se habilita en ${fp(z.desde)}`, `falta ${f1(Math.max(0, (z.desde / d.precio - 1) * 100))}% · +${f0(reglas().piramidar.cada * 100)}% sobre tu equilibrio`));
        }
        box.append(el('p', 'ab-pos-sec', 'Piramidar'), pz);
      }
      body.append(box);
    });
    const hr = document.getElementById('pos-hora'), bxb = document.getElementById('bx-btn');
    hr.textContent = BX.ok ? `BingX en vivo · ${BX.hora.toLocaleTimeString('es-AR', { ...tz, hour: '2-digit', minute: '2-digit' })}`
      : BX.error ? `BingX: ${BX.error}` : CMP.hora ? `en vivo · ${CMP.hora.toLocaleTimeString('es-AR', { ...tz, hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : '—';
    bxb.hidden = !BX_API; bxb.textContent = bxClave() ? 'Desconectar BingX' : 'Conectar BingX';
    document.getElementById('pos-bx-nota').hidden = !BX.ok;
    document.getElementById('pos-foot-plan').hidden = BX.ok;
    document.getElementById('cmp-foot-bx').hidden = !BX.ok; document.getElementById('cmp-foot-plan').hidden = BX.ok;
    pnlPintar(); pnlConectar();
  }
  // ---------- PnL no realizado de todas las posiciones abiertas, en vivo ----------
  // BingX da el resultado de cada posicion cuando se lee (cada minuto). Entre lectura y lectura se mueve con el precio de
  // marca en vivo (WebSocket de Binance, cada 1 s; si no anda, el precio de cada 15 s): resultado + cantidad × (precio de
  // ahora − precio al leer BingX). Al usar la diferencia desde la lectura, la distancia entre la marca de Binance y la de
  // BingX no suma error.
  const PNL = { marca: {}, ref: {}, ws: null, syms: '', t: 0, cuadro: 0 };
  const pnlAhora = (m) => PNL.marca[m] || (CMP.datos[m] && CMP.datos[m].precio) || null;
  function pnlRef() { PNL.ref = {}; Object.keys(BX.posiciones || {}).forEach((m) => { const a = pnlAhora(m); if (a) PNL.ref[m] = a; }); }
  function pnlMoneda(m) {           // el resultado de una posicion de BingX, en vivo (ver pnlVivo)
    const p = (BX.posiciones || {})[m]; if (!p) return 0;
    const a = pnlAhora(m); if (!PNL.ref[m] && a) PNL.ref[m] = a;
    return (p.resultado || 0) + (a && PNL.ref[m] ? (p.signo || 1) * p.cantidad * (a - PNL.ref[m]) : 0);
  }
  function pnlVivo() {
    const ps = BX.ok ? BX.posiciones || {} : {}, ms = Object.keys(ps);
    if (!ms.length) return null;
    let total = 0, margen = 0;
    const por = ms.map((m) => {
      const p = ps[m], a = pnlAhora(m);
      if (!PNL.ref[m] && a) PNL.ref[m] = a;                // si al leer BingX todavia no habia precio: el primero que llega
      const r0 = PNL.ref[m];
      const r = (p.resultado || 0) + (a && r0 ? (p.signo || 1) * p.cantidad * (a - r0) : 0);
      total += r; margen += margenPuesto(p);
      return [m, r];
    }).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
    return { total, margen, pct: margen ? (total / margen) * 100 : null, por };
  }
  function pnlPintar() {
    const box = document.getElementById('pos-total'), v = pnlVivo();
    if (!box) return;
    box.hidden = !v || document.getElementById('posiciones').hidden;
    if (box.hidden) return;
    const sg = (x, f = f2) => `${x >= 0 ? '+' : '−'}${f(Math.abs(x))}`, b = document.getElementById('pnl-total');
    b.textContent = `${sg(v.total)} USDT`; b.className = v.total >= 0 ? 'ab-pos-ok' : 'ab-pos-bad';
    document.getElementById('pnl-pct').textContent = v.pct === null ? '' : `${sg(v.pct, f1)}% sobre ${f0(v.margen)} USDT de margen puesto`;
    const por = document.getElementById('pnl-por'); por.replaceChildren();
    v.por.forEach(([m, r]) => { const s = el('span', r >= 0 ? 'ab-pos-ok' : 'ab-pos-bad', `${m} ${sg(r)}`); por.append(s); });
    document.getElementById('pnl-vivo').classList.toggle('quieto', !PNL.ws || Date.now() - PNL.t > 5000);
    // capital total: el de BingX al leer, mas lo que se movio el PnL desde entonces
    const cap = BX.capital, cb = document.getElementById('pos-cap');
    cb.hidden = !cap || !Number.isFinite(cap.total);
    if (!cb.hidden) {
      document.getElementById('cap-total').textContent = `${f2(cap.total + (v.total - (BX.pnlLeido || 0)))} USDT`;
      document.getElementById('cap-det').textContent = cap.parcial ? 'parcial: BingX no dio todas las cuentas'
        : `futuros ${f0(cap.futuros || 0)}${cap.otras ? ` · spot y otras ${f0(cap.otras)}` : ''}`;
    }
  }
  // Un solo WebSocket: precio de marca de las posiciones (para el PnL, con Mis posiciones a la vista) y ultimo precio de
  // las criptos del plan (para Proximas compras y los avisos, aunque estes mirando una accion).
  function pnlConectar() {
    const ms = BX.ok && !document.hidden && !document.getElementById('posiciones').hidden ? Object.keys(BX.posiciones || {}).filter((m) => m !== 'MELI') : [];
    const mc = PLAN_OK() && !document.hidden ? monedasPlan().filter((m) => m !== 'MELI') : [];
    const syms = ms.map((m) => `${m.toLowerCase()}usdt@markPrice@1s`).concat(mc.map((m) => `${m.toLowerCase()}usdt@miniTicker`)).join('/');
    if (syms === PNL.syms) return;
    PNL.syms = syms;
    if (PNL.ws) { try { PNL.ws.close(); } catch (e) { /* ya cerrado */ } PNL.ws = null; }
    if (!syms) return;
    try {
      const ws = new WebSocket(`wss://fstream.binance.com/market/stream?streams=${syms}`);
      PNL.ws = ws;
      ws.onmessage = (e) => {
        try {
          const d = JSON.parse(e.data).data; if (!d || !d.s) return;
          if (d.e === '24hrMiniTicker') return cmpVivo(d.s.replace('USDT', ''), +d.c);   // se dibuja en la vuelta de 15 s
          if (+d.p > 0) { PNL.marca[d.s.replace('USDT', '')] = +d.p; PNL.t = Date.now(); }
        } catch (x) { return; }
        if (!PNL.cuadro) PNL.cuadro = requestAnimationFrame(() => { PNL.cuadro = 0; pnlPintar(); });   // a lo sumo un repintado por cuadro
      };
      ws.onclose = () => { if (PNL.ws === ws) { PNL.ws = null; PNL.syms = ''; setTimeout(pnlConectar, 5000); } };
    } catch (e) { PNL.ws = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (PNL.ws) { const w = PNL.ws; PNL.ws = null; PNL.syms = ''; try { w.close(); } catch (e) { /* idem */ } } } else pnlConectar(); });
  {                                                           // cmpPrecios no hace nada hasta que haya plan visible
    setTimeout(cmpPrecios, 500); setInterval(() => { if (!document.hidden) cmpPrecios(); }, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) cmpPrecios(); });     // al volver a la app, al toque
  }
  // mostrar u ocultar todo lo del plan segun si BingX esta conectado (y la llave del encabezado para conectarlo)
  function planVisible() {
    const llave = document.getElementById('bx-llave');
    if (llave) llave.hidden = !BX_API || BX.autorizado;
    if (PLAN_OK() && !CMP.hora) cmpPrecios();               // recien conectado: los precios del plan al toque
    drawCompras(); drawPosiciones();
    const chip = document.querySelector('#layers [data-layer="plan"]'), con = PLAN_OK() && ES_CRIPTO(MON());
    if (chip && chip.hidden === con) { chip.hidden = !con; syncLayers(); if (S.rows) drawChart(S.rows, S.sum); }
  }
  if (BX_API) {
    const conectar = async () => {
      if (bxClave()) {                                     // desconectar: se olvida la contraseña y se oculta el plan
        try { localStorage.removeItem('ab-bingx-clave'); } catch (e) { /* idem */ }
        Object.assign(BX, { ok: false, error: null, autorizado: false, posiciones: null, ordenes: null }); PLAN_COMPRAS = PLAN_EMBEBIDO; planVisible(); return;
      }
      bxErr.hidden = true; bxPass.value = ''; bxDlg.showModal(); bxPass.focus();
    };
    const bxDlg = document.getElementById('bx-dlg'), bxPass = document.getElementById('bx-pass'), bxErr = document.getElementById('bx-err');
    const bxOk = document.getElementById('bx-ok');
    document.getElementById('bx-cancel').addEventListener('click', () => bxDlg.close());
    document.getElementById('bx-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const c = bxPass.value.trim();
      if (!c) { bxErr.textContent = 'Escribí la contraseña.'; bxErr.hidden = false; bxPass.focus(); return; }
      try { localStorage.setItem('ab-bingx-clave', c); } catch (e) { /* sin almacenamiento: no se puede recordar */ }
      bxOk.disabled = true; bxOk.textContent = 'Conectando…';
      await bxLeer();
      bxOk.disabled = false; bxOk.textContent = 'Conectar';
      if (BX.autorizado) { bxDlg.close(); return; }
      bxErr.textContent = BX.error ? `No se pudo conectar: ${BX.error}` : 'No se pudo conectar con BingX. Revisá la contraseña.';
      bxErr.hidden = false; bxPass.select();
    });
    document.getElementById('bx-btn').addEventListener('click', conectar);
    document.getElementById('bx-llave').addEventListener('click', conectar);
    planVisible();
    // BingX (una llamada a la funcion de Vercel): cada minuto si alguna orden esta a 3% o menos (puede ejecutarse); si no,
    // cada 3 min; mirando una accion (no se ven las secciones), cada 5. El PnL igual se mueve en vivo con el WebSocket.
    const bxCerca = () => monedasPlan().some((m) => { const d = CMP.datos[m]; return !d || comprasDe(m).some((c) => d.precio / c.precio - 1 <= 0.03); });
    const bxCada = () => (!ES_CRIPTO(MON()) ? 300000 : bxCerca() ? 60000 : 180000);
    bxLeer(); setInterval(() => { if (!document.hidden && bxClave() && Date.now() - (BX.leido || 0) >= bxCada() - 1000) bxLeer(); }, 15000);
    // al volver a la app: posiciones y ordenes al toque (antes podian tener hasta un minuto)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) bxLeer(); });
  }

  // ---------- notificaciones en la pagina (no por Telegram) ----------
  // Se arman en este dispositivo cuando cambia algo: zona del termometro, funding de 7 dias extremo, compras del plan
  // cerca o ejecutadas, liquidacion cerca, toma de ganancias alcanzada y piramidado disponible. Se guardan en este
  // navegador (las ultimas 60). La primera vez solo se anota como esta todo, sin avisar.
  window.abNotif = (function () {
    const LS = 'ab-notifs', LE = 'ab-notif-estado';
    const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } };
    const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
    let lista = leer(LS, []), est = leer(LE, {});
    const btn = document.getElementById('nt-btn'), pop = document.getElementById('nt-pop'), listEl = document.getElementById('nt-list');
    const badge = document.getElementById('nt-badge'), modal = document.getElementById('nt-modal'), back = document.getElementById('nt-back');
    const hace = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
    function pintar() {
      const n = lista.filter((x) => !x.leida).length;
      badge.hidden = !n; badge.textContent = n > 9 ? '9+' : String(n);
      listEl.replaceChildren();
      if (!lista.length) { listEl.append(el('p', 'ab-nt-vacio', 'Sin notificaciones. Te aviso acá cuando cambie el termómetro, el funding se ponga extremo, se acerque o se ejecute una compra, se venga un movimiento fuerte, la liquidación quede cerca, llegue una toma de ganancias o se pueda piramidar.')); return; }
      lista.forEach((x) => {
        const b = el('button', `ab-nt-it${x.leida ? ' leida' : ''}`); b.type = 'button';
        const mid = el('span'); mid.append(el('b', '', x.titulo), el('small', '', `${x.resumen} · ${hace(x.t)}`));
        b.append(el('span', '', x.icono || '•'), mid, el('i'));
        b.addEventListener('click', () => abrir(x)); listEl.append(b);
      });
    }
    function nueva(id, icono, titulo, resumen, detalle, ir) {
      if (lista.some((x) => x.id === id)) return;
      lista.unshift({ id, icono, titulo, resumen, detalle, ir, t: Date.now(), leida: false });
      lista = lista.slice(0, 60); guardar(LS, lista); pintar();
    }
    // dispara cuando la condicion pasa de falsa a verdadera; la primera vez que se ve, solo se anota
    function cuando(clave, cond, fn) {
      const antes = est[clave]; est[clave] = cond ? 1 : 0;
      if (antes === 0 && cond) fn();
    }
    function cambio(clave, valor, fn) {
      const antes = est[clave]; est[clave] = valor;
      if (antes !== undefined && antes !== null && valor !== null && antes !== valor) fn(antes);
    }
    function abrir(x) {
      x.leida = true; guardar(LS, lista); pintar(); pop.hidden = true; btn.setAttribute('aria-expanded', 'false');
      document.getElementById('nt-m-k').textContent = `${x.icono || ''} ${new Date(x.t).toLocaleString('es-AR', { ...tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`;
      document.getElementById('nt-m-t').textContent = x.titulo;
      const body = document.getElementById('nt-m-body'); body.replaceChildren();
      const ul = el('ul'); (x.detalle || []).forEach((l) => ul.append(el('li', '', l))); body.append(ul);
      if (x.ir) {
        const go = el('button', 'ab-iconbtn', x.ir === 'termometro' ? 'Abrir el termómetro' : x.ir === 'posiciones' ? 'Ver mis posiciones' : 'Ver próximas compras');
        go.type = 'button'; go.style.justifySelf = 'start';
        go.addEventListener('click', () => { cerrar(); if (x.ir === 'termometro') document.getElementById('tm-tab').click(); else document.getElementById(x.ir).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        body.append(go);
      }
      modal.hidden = false; back.hidden = false; back.classList.add('on'); document.documentElement.style.overflow = 'hidden'; abFoco(modal, true);
    }
    function cerrar() { if (modal.hidden) return; abFoco(modal, false); modal.hidden = true; back.classList.remove('on'); back.hidden = true; document.documentElement.style.overflow = ''; }
    btn.addEventListener('click', (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; btn.setAttribute('aria-expanded', String(!pop.hidden)); if (!pop.hidden) pintar(); });
    document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
    document.getElementById('nt-leer').addEventListener('click', () => { lista.forEach((x) => { x.leida = true; }); guardar(LS, lista); pintar(); });
    ['nt-m-x', 'nt-back'].forEach((id) => document.getElementById(id).addEventListener('click', cerrar));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { cerrar(); pop.hidden = true; } });
    pintar();
    return {
      // con cada analisis: termometro y funding de la cripto que se esta viendo
      filas(rows) {
        const mon = window.abMoneda || 'BTC', hoy = new Date().toISOString().slice(0, 10);
        const t = pick(rows, 'termometro')[0];
        if (t) cambio(`tm:${mon}`, t.medidor_zona, (antes) => nueva(`tm:${mon}:${t.medidor_zona}:${hoy}`, '🌡', `Termómetro de ${mon}: ${t.medidor_zona}`,
          `${f0(num(t.medidor))}/100 (antes: ${antes})`, [`El medidor de ${mon} pasó de "${antes}" a "${t.medidor_zona}": ${f0(num(t.medidor))}/100.`,
            t.m_sube_365 === null ? 'Todavía no hay casos suficientes en esta zona.' : `Cuando estuvo en esta zona, 12 meses después ${mon} estaba más arriba el ${t.m_sube_365}% de las veces (mediana ${t.m_mediana_365 > 0 ? '+' : ''}${t.m_mediana_365}%).`,
            'Para semanas o meses, no para el próximo trade.'], 'termometro'));
        // se viene movimiento fuerte (modelo de arboles, como el aviso de Telegram: 40% o mas, no antes de 4 h)
        const mv = pick(rows, 'movimiento')[0];
        if (mv && mv.modelo_1h !== null && mv.modelo_1h !== undefined) {
          const p1 = num(mv.modelo_1h), bloque = Math.floor(Date.now() / (4 * 3600000));
          cambio(`mf:${mon}`, p1 >= 40, (antes) => { if (p1 >= 40) nueva(`mf:${mon}:${bloque}`, '⚡', `${mon}: se viene movimiento fuerte`,
            `${f0(p1)}% de chance en la próxima hora (lo normal ${f0(num(mv.modelo_base_1h))}%)`, [
              `El modelo de movimiento fuerte da ${f0(p1)}% de chance de que la próxima hora ${mon} se mueva más del doble de lo habitual (próximas 4 h: ${f0(num(mv.modelo_4h))}%).`,
              'Medido sin mirar el futuro: en el 10% de las horas que más marca, fue fuerte un 30–40% de las veces (una hora cualquiera, 11–12%).',
              'No dice para dónde: sirve para ajustar el tamaño o los stops, no la dirección.'], 'movimiento'); });
        }
        const lq = pick(rows, 'contexto').find((c) => c.clave === 'liq_reales');
        if (lq && lq.barrida) nueva(`lb:${lq.barrida}:${Math.floor(Date.now() / 3600000)}`, '💥', `Barrida de ${lq.barrida} en BTC`,
          `US$ ${f1(num(lq.barrida === 'longs' ? lq.longs_15m : lq.shorts_15m) / 1e6)} M en 15 min (OKX)`, [lq.detalle,
            `Última hora en OKX: longs US$ ${f1(num(lq.longs_1h) / 1e6)} M · shorts US$ ${f1(num(lq.shorts_1h) / 1e6)} M liquidados.`,
            'Son liquidaciones reales (no estimadas). No hay historia gratis para medir qué pasa después: tomalo como contexto.'], null);
        const fu = pick(rows, 'contexto').find((c) => c.clave === 'funding');
        if (fu && fu.f7 !== undefined && fu.f7 !== null) {
          const f7 = num(fu.f7), cl = f7 < 0 ? 'miedo' : f7 >= 0.0003 ? 'euforia' : 'normal';
          cambio(`fu:${mon}`, cl, () => { if (cl !== 'normal') nueva(`fu:${mon}:${cl}:${hoy}`, cl === 'miedo' ? '🟢' : '🔴', `Funding de ${mon} en ${cl}`,
            `promedio 7 días ${(f7 * 100).toFixed(4).replace('.', ',')}%`, [
              `El funding promedio de los últimos 7 días es ${(f7 * 100).toFixed(4).replace('.', ',')}% cada 8 h.`,
              cl === 'miedo' ? 'Negativo: los shorts pagan, hay miedo. Históricamente, a 1–3 meses BTC subió más de lo normal con funding negativo.'
                : 'Alto (0,03% o más): los longs pagan caro, hay euforia. Históricamente, a 1–3 meses BTC subió menos de lo normal.',
              'Ya está sumado al termómetro (±3 puntos).'], mon === 'BTC' ? 'termometro' : null); });
        }
        guardar(LE, est);
      },
      // con cada actualizacion de precios del plan: compras, liquidacion, ganancias y piramidado
      plan() {
        if (!PLAN_OK()) return;
        const hoy = new Date().toISOString().slice(0, 10);
        monedasPlan().forEach((m) => {
          const d = CMP.datos[m]; if (!d) return;
          // con BingX: cuando tu posicion crece se ejecuto una compra (y si baja, cerraste una parte); lo dice BingX
          const vivo = BX.ok ? (BX.posiciones || {})[m] : null;
          if (BX.ok) cambio(`bxq:${m}`, vivo ? +vivo.cantidad.toPrecision(8) : 0, (antes) => {
            const q = vivo ? vivo.cantidad : 0, dq = q - antes;
            if (Math.abs(dq) <= Math.max(antes, q) * 0.0005) return;
            if (dq > 0) nueva(`bx+:${m}:${Date.now()}`, '✅', `Se ejecutó una compra de ${m}`, `+${ar.format(',.4f')(dq)} ${m}`,
              [`Tu posición de ${m} en BingX pasó de ${ar.format(',.4f')(antes)} a ${ar.format(',.4f')(q)} ${m}${vivo ? `, con entrada ${fp(vivo.entrada)}` : ''}.`, 'Si tu plan lleva margen extra para esta compra, agregalo con ⊕ en BingX.'], 'posiciones');
            else nueva(`bx-:${m}:${Date.now()}`, '📤', q ? `Cerraste una parte de ${m}` : `Cerraste tu posición de ${m}`, `${ar.format(',.4f')(dq)} ${m}`,
              [`Tu posición de ${m} en BingX pasó de ${ar.format(',.4f')(antes)} a ${ar.format(',.4f')(q)} ${m}.`], 'posiciones');
          });
          comprasDe(m).forEach((c) => {
            const dist = (d.precio / c.precio - 1) * 100, hecha = cmpHecha(c, d);
            // "se acerca" (a 3% o menos): la primera vez que entra en la zona; despues, solo si salio de la zona y queda MAS
            // CERCA de la compra que nunca (al menos 0,3% mas abajo que lo mas bajo desde el aviso anterior, contando cada
            // precio en vivo, no solo el de la vuelta de 15 s: antes un minimo entre vueltas no se anotaba y el siguiente
            // rebote parecia un minimo nuevo).
            const id = c.deBingx && BX.ok ? `o${c.precio}` : c.n, zona = !hecha && dist <= 3, km = `cm:${m}:${id}`, sm = est[km];
            const avisar = () => { nueva(`cc:${m}:${id}:${Date.now()}`, '📌', `${m} se acerca a tu compra ${nCompra(c)}`, `a ${f1(dist)}% de ${fp(c.precio)}`,
              [`${m} está en ${fp(d.precio)}, a ${f1(dist)}% de tu compra ${nCompra(c)} en ${fp(c.precio)}.`, cargada(c) ? 'La orden límite ya está cargada.' : `Cargá la orden límite: precio ${fp(c.precio)}, valor de la orden ${f0(c.orden)} a ${reglas().apalancamiento || 5}x.`,
               ...(sm ? [`Nuevo mínimo: ${fp(d.precio)}, por debajo de ${fp(sm.min)} (lo más bajo desde el aviso anterior).`] : [])], 'compras');
              est[km] = { min: Math.min(d.precio, d.minVivo === undefined ? d.precio : d.minVivo), bp: d.bajo, fuera: false }; };
            if (!sm) cuando(`cc:${m}:${id}`, zona, avisar);
            else {
              // lo mas bajo desde el aviso: el precio de cada vuelta y, si el minimo del plan bajo, esa mecha
              const lo = Math.min(d.precio, d.minVivo === undefined ? d.precio : d.minVivo, d.bajo < sm.bp ? d.bajo : Infinity);
              if (!zona) sm.fuera = true;
              if (zona && sm.fuera && lo < sm.min * 0.997) avisar();
              else { sm.min = Math.min(sm.min, lo); sm.bp = Math.min(sm.bp, d.bajo); }
              est[`cc:${m}:${id}`] = zona ? 1 : 0;
            }
            if (!(c.deBingx && BX.ok)) cuando(`ch:${m}:${c.n}`, hecha, () => nueva(`ch:${m}:${c.n}`, '✅', `Se ejecutó tu compra ${nCompra(c)} de ${m}`, `${fp(c.precio)} · orden ${f0(c.orden)}`,
              [`${m} tocó ${fp(c.precio)}: tu orden de ${f0(c.orden)} USDT debería haberse ejecutado. Confirmalo en BingX.`, c.extra_agregado ? 'El margen extra ya lo tenías agregado.' : `Ahora agregá ${f0(c.extra)} USDT de margen (⊕ en la posición).`], 'posiciones'));
          });
          d.minVivo = d.precio;                                  // ya se uso: empieza de nuevo
          const e = planEstado(m, d);
          if (e.cantidad === undefined) return;
          cuando(`lq:${m}`, e.liquidacion && e.dist_liq < 10, () => nueva(`lq:${m}:${hoy}`, '⚠️', `${m}: liquidación a ${f1(e.dist_liq)}%`, `liquidación ${fp(e.liquidacion)}`,
            [`Tu posición de ${m} se liquida en ~${fp(e.liquidacion)} y el precio está en ${fp(d.precio)} (tendría que ${e.corto ? 'subir' : 'caer'} ${f1(e.dist_liq)}%).`, 'Si querés alejarla, agregá margen (⊕) en BingX. La liquidación exacta la muestra BingX.'], 'posiciones'));
          (e.ganancias || []).forEach((g) => cuando(`tp:${m}:${g.k}`, g.alcanzado, () => nueva(`tp:${m}:${g.k}`, '💰', `${m} llegó a tu toma de ganancias +${f0(g.k * reglas().ganancias.cada * 100)}%`,
            `${fp(g.precio)} · pasar ${ar.format(',.4f')(g.vender)} ${m}`, [`${m} llegó a ${fp(g.precio)}, +${f0(g.k * reglas().ganancias.cada * 100)}% sobre tu equilibrio.`, `Según tu plan: pasá ${ar.format(',.4f')(g.vender)} ${m} (~${f0(g.usdt)} USDT) a spot.`], 'posiciones')));
          if (e.piramidar) cuando(`pz:${m}`, e.piramidar.disponible && e.piramidar.sumar > 0, () => nueva(`pz:${m}:${hoy}`, '📈', `${m}: podés piramidar`, `sumar ~${f0(e.piramidar.sumar)} USDT de posición`,
            [`${m} pasó ${fp(e.piramidar.desde)}, 15% sobre tu equilibrio.`, `Podés sumar ${f0(e.piramidar.sumar)} USDT de posición (${ar.format(',.4f')(e.piramidar.monedas)} ${m}) sin plata nueva: sacás margen y abrís más long.`,
              `La liquidación quedaría en ${fp(e.piramidar.liq_nueva)} (tu límite: ${fp(e.piramidar.liq_max)}).`], 'posiciones'));
        });
        guardar(LE, est);
      },
    };
  })();

  // ---------- termometro de compra/venta (ciclo de BTC) ----------
  const TM_COL = ['var(--color-ok)', 'color-mix(in srgb, var(--color-ok) 55%, var(--color-fg-muted))',
    'color-mix(in srgb, var(--color-bad) 55%, var(--color-fg-muted))', 'var(--color-bad)'];
  (function tmInit() {
    const tab = document.getElementById('tm-tab'), pan = document.getElementById('tm-panel');
    const back = document.getElementById('tm-back');
    let cierre = null;
    const set = (open) => {
      clearTimeout(cierre);
      tab.setAttribute('aria-expanded', String(open)); document.documentElement.style.overflow = open ? 'hidden' : '';
      if (open) {
        pan.hidden = false; back.hidden = false; abFoco(pan, true);
        requestAnimationFrame(() => requestAnimationFrame(() => { pan.classList.add('on'); back.classList.add('on'); }));
      } else {
        if (pan.classList.contains('on')) abFoco(pan, false);
        pan.classList.remove('on'); back.classList.remove('on');
        cierre = setTimeout(() => { pan.hidden = true; back.hidden = true; }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320);
      }
    };
    tab.addEventListener('click', () => set(!pan.classList.contains('on')));
    ['tm-x', 'tm-back'].forEach((id) => document.getElementById(id).addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); set(false); }));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  })();
  // etiquetas de las lineas de precio sin pisarse: el precio en vivo (y su cuenta regresiva debajo) y despues cada linea en
  // el orden en que se dibuja (soporte y resistencia, tu plan, opciones, objetivos). La que choca con una ya puesta pierde
  // la etiqueta del eje y el titulo, la linea se sigue viendo
  let ordenRaf = 0;
  function ordenarEtiquetas() {
    cancelAnimationFrame(ordenRaf);
    ordenRaf = requestAnimationFrame(() => {
      if (!G.c || !G.plines || !G.plines.length) return;
      const dd = G.c.data(), ult = dd.length ? dd[dd.length - 1] : null, alto = 18, ocup = [];
      const yv = ult && ult.close !== undefined ? G.c.priceToCoordinate(ult.close) : null;
      if (yv !== null) ocup.push(yv, yv + alto);              // precio y cuenta regresiva
      G.plines.forEach((pl) => {
        if (!pl._v) return;
        const y = G.c.priceToCoordinate(pl.options().price);
        const choca = y !== null && ocup.some((o) => Math.abs(o - y) < alto);
        if (!choca && y !== null) ocup.push(y);
        if (pl.options().axisLabelVisible === choca) pl.applyOptions({ axisLabelVisible: !choca, title: choca ? '' : pl._t });
      });
    });
  }
  // Fear & Greed Index: arco clasico de 5 colores y aguja
  function fngGauge(v, clase, ayer) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 220 168'); svg.setAttribute('class', 'ab-fng'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Fear & Greed Index ${v}, ${clase}`);
    const cx = 110, cy = 100, r = 86, pt = (val, rr) => { const a = Math.PI * (1 - val / 100); return [cx + rr * Math.cos(a), cy - rr * Math.sin(a)]; };
    const arc = (a, b, col) => { const [x1, y1] = pt(a, r), [x2, y2] = pt(b, r), p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}`); p.setAttribute('fill', 'none'); p.setAttribute('stroke', col);
      p.setAttribute('stroke-width', '18'); svg.append(p); };
    [[0, 25, '#e5484d'], [25.6, 45, '#f5793a'], [45.6, 55, '#f5c84c'], [55.6, 75, '#9bd35a'], [75.6, 100, '#30a46c']].forEach(([a, b, c]) => arc(a, b, c));
    const [nx, ny] = pt(Math.max(0, Math.min(100, v)), r - 22), nd = document.createElementNS(NS, 'line');
    nd.setAttribute('x1', cx); nd.setAttribute('y1', cy); nd.setAttribute('x2', nx); nd.setAttribute('y2', ny);
    nd.setAttribute('stroke', 'currentColor'); nd.setAttribute('stroke-width', '4'); nd.setAttribute('stroke-linecap', 'round'); svg.append(nd);
    const hub = document.createElementNS(NS, 'circle'); hub.setAttribute('cx', cx); hub.setAttribute('cy', cy); hub.setAttribute('r', '7'); hub.setAttribute('fill', 'currentColor'); svg.append(hub);
    const tx = (x, y, s, w, txt, fill) => { const e = document.createElementNS(NS, 'text'); e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('text-anchor', 'middle');
      e.setAttribute('font-size', s); e.setAttribute('font-weight', w); e.setAttribute('fill', fill || 'currentColor'); e.textContent = txt; svg.append(e); };
    tx(cx, cy + 42, 30, 650, String(v)); tx(cx, cy + 62, 13, 600, clase);
    tx(24, cy + 20, 10, 400, '0', 'var(--color-fg-muted)'); tx(196, cy + 20, 10, 400, '100', 'var(--color-fg-muted)');
    const box = el('div'); box.style.display = 'grid'; box.style.gap = '2px'; box.style.color = 'var(--ink)'; box.append(svg);
    if (ayer !== null && ayer !== undefined && Number(ayer) !== v) box.append(el('p', 'ab-note', `Ayer: ${ayer}`));
    return box;
  }
  // ciclo de 4 años: fase del año, maximos y pisos de cada ciclo, y la regla de Fear & Greed Index segun la fase
  function reglaFng(t) {
    const R = t.reglas || {}, txt = (r) => `12 meses después BTC estuvo más arriba el ${r.sube_365}% de las veces (mediana ${r.mediana_365 > 0 ? '+' : ''}${r.mediana_365}%)`;
    const call = (col, s) => { const p = el('p', 'ab-tm-call', s); p.style.setProperty('--tm-col2', col); return p; };
    if (t.regla === 'miedo_bajista' && R.miedo_bajista) return [call('var(--color-ok)', `Extreme Fear en año bajista: el miedo de los demás es oportunidad. ${txt(R.miedo_bajista)}; antes llegó a caer ${R.miedo_bajista.caida_mediana}% (mediana): conviene comprar de a partes.`)];
    if (t.regla === 'codicia_alcista3' && R.codicia_alcista3) return [call('var(--color-bad)', `Extreme Greed en el 3er año alcista: demasiada codicia, aviso de venta. ${txt(R.codicia_alcista3)}.`)];
    return [];
  }
  function drawTermometro(rows) {
    const tab = document.getElementById('tm-tab'), body = document.getElementById('tm-body');
    const t = pick(rows, 'termometro')[0];
    tab.hidden = !t; document.documentElement.classList.toggle('ab-tm-on', !!t);   // la pagina le deja lugar (no tapa las tarjetas)
    if (!t) { document.getElementById('tm-panel').hidden = true; document.getElementById('tm-back').hidden = true; document.documentElement.style.overflow = ''; return; }
    const v = num(t.medidor), zi = Math.max(0, t.m_zonas.findIndex((z) => z[0] === t.medidor_zona)), col = TM_COL[zi];
    tab.style.setProperty('--tm-col', col); document.getElementById('tm-panel').style.setProperty('--tm-col', col);
    const dot = document.getElementById('tm-dot');
    dot.style.left = `${v}%`; dot.style.bottom = '';   // fila horizontal dentro de la hoja
    document.getElementById('tm-num').textContent = f0(v);
    document.getElementById('tm-zona').textContent = t.medidor_zona;
    { const k = document.getElementById('tm-k'); k.textContent = MON() === 'BTC' ? 'Ciclo · aporta' : 'Ciclo'; }   // en BTC suma al resultado de la tarjeta de arriba
    { const mz = document.getElementById('tm-mvrv'), ok = t.mvrv_banda !== null && t.mvrv_banda !== undefined;
      mz.hidden = !ok; if (ok) { mz.textContent = `MVRV: zona ${t.mvrv_banda === 'normal' ? 'media' : `de ${t.mvrv_banda}`}`; mz.className = `ab-tm-mvrv ${/compra/.test(t.mvrv_banda) ? 'up' : /venta|cara/.test(t.mvrv_banda) ? 'dn' : ''}`.trim(); } }
    const mon = t.moneda || 'BTC';
    document.getElementById('tm-kick').textContent = mon === 'BTC' ? 'Ciclo de BTC · semanas o meses' : `${mon} · su precio frente a su historia y el ciclo de BTC · semanas o meses`;
    body.replaceChildren();
    const big = el('div', 'ab-tm-big'); big.append(el('b', '', f0(v)), el('span', 'ab-note', '/ 100'), el('span', 'ab-tm-zona', t.medidor_zona));
    const sc = el('div', 'ab-tm-scale'); sc.style.gridTemplateColumns = `repeat(${t.m_zonas.length}, minmax(0, 1fr))`;
    t.m_zonas.forEach((z, i) => { const c = el('div'); const bar = el('i', i === zi ? 'on' : ''); bar.style.background = TM_COL[i]; c.append(bar, el('span', '', z[0])); sc.append(c); });
    const pasado = el('p', 'ab-hero-sub'), pm = (x) => `${x > 0 ? '+' : ''}${x}%`;
    pasado.textContent = t.m_sube_365 === null ? 'Todavía no hay suficientes casos en esta zona para medir qué pasó después.'
      : `Cuando estuvo en esta zona (2019–2026), 12 meses después BTC estaba más arriba el ${t.m_sube_365}% de las veces (mediana ${pm(t.m_mediana_365)}); 6 meses después, el ${t.m_sube_180}% (mediana ${pm(t.m_mediana_180)}). ${t.m_epis ? `Son solo ${t.m_epis} episodio${t.m_epis > 1 ? 's' : ''} separado${t.m_epis > 1 ? 's' : ''}` : 'Son pocos episodios separados'}, los días seguidos se parecen entre sí: es una pauta, no una garantía.`;
    const FASE = { bajista: (a) => (a >= 60 ? 'final del año bajista: en esta parte del ciclo suele formarse el piso' : 'año bajista: el miedo todavía puede llevar el precio más abajo'),
      'alcista 1': () => '1er año alcista: recuperación después del piso', 'alcista 2': () => '2º año alcista: suele ser el tramo más fuerte',
      'alcista 3': (a) => (a >= 60 ? 'final del 3er año alcista: en esta parte del ciclo suele formarse el techo' : '3er año alcista: la euforia se acerca al techo del ciclo') };
    const caro = (p) => (p >= 50 ? `más caro que el ${f0(p)}% de la historia` : `más barato que el ${f0(100 - p)}% de la historia`);
    const comp = el('ul', 'ab-tm-list');
    const li = (txt, sub) => { const x = el('li', '', txt); if (sub) x.append(' ', el('em', '', sub)); comp.append(x); };
    li(`Barato o caro (la mitad del medidor: cuanto más barato, más compra): ${f0(num(t.temp))}/100, ${t.zona.toLowerCase()}.`);
    if (t.wma200 !== null && t.wma200 !== undefined) li(`  · Precio vs media de 200 semanas (${fp(num(t.wma200))}): ${sg(num(t.sobre_wma), 1)}.`, caro(num(t.p_wma200)) + '.');
    li(`  · Caída desde el máximo histórico (${fp(num(t.ath))}): ${sg(num(t.caida_ath), 1)}.`, num(t.p_dd_ath) >= 50 ? `el ${f0(num(t.p_dd_ath))}% del tiempo estuvo todavía más lejos del máximo.` : `solo el ${f0(num(t.p_dd_ath))}% del tiempo estuvo tan lejos del máximo.`);
    li(`  · Último año: ${sg(num(t.ret_anual), 1)}.`, caro(num(t.p_ret365)) + '.');
    if (t.mvrv !== null && t.mvrv !== undefined) li(`  · MVRV: ${f2(num(t.mvrv))} (precio contra el costo promedio de todos los BTC, ${fp(num(t.precio_realizado))}; debajo de 1, en pérdida).`, caro(num(t.p_mvrv)) + '.');
    if (t.puell !== null && t.puell !== undefined) li(`  · Puell: ${f2(num(t.puell))} (lo que cobran los mineros por día contra su promedio del año).`, caro(num(t.p_puell)) + '.');
    if (t.funding7 !== null && t.funding7 !== undefined) {
      const fa = num(t.funding_ajuste), fv = `${num(t.funding7) > 0 ? '+' : ''}${num(t.funding7).toFixed(4).replace('.', ',')}% cada 8 h`;
      li(`Funding promedio 7 días: ${fv}.`, fa > 0 ? 'negativo (miedo, los shorts pagan): baja el medidor 3 puntos, hacia compra.'
        : fa < 0 ? 'alto (euforia, los longs pagan caro): sube el medidor 3 puntos, hacia venta.' : 'normal: no mueve el medidor.');
    }
    // contexto de corto plazo: se muestra, pero no entra en el termometro (no anticipo la direccion de forma pareja)
    const ctxL = el('ul', 'ab-tm-list'), li2 = (txt) => ctxL.append(el('li', '', txt));
    const fg = pick(rows, 'contexto').find((c) => c.clave === 'miedo_codicia');
    const nots = pick(rows, 'noticia').filter((n) => num(n.impacto) >= 2 && Date.now() - n.t <= 6 * 3600000);
    if (nots.length) { const a = nots.filter((n) => n.sesgo === 'alcista').length, b = nots.filter((n) => n.sesgo === 'bajista').length;
      li2(`Noticias de peso (6 h): ${a} a favor de suba, ${b} a favor de baja${nots.some((n) => n.tema === 'Hackeo de exchange') ? ' — ⚠ hackeo a un exchange grande' : ''}.`); }
    const mv = pick(rows, 'movimiento')[0];
    if (mv && mv.modelo_1h !== undefined && mv.modelo_1h !== null) li2(`Chance de movimiento fuerte en 4 h: ${f0(num(mv.modelo_4h))}% (lo normal ${f0(num(mv.modelo_base_4h))}%).`);
    const rs = pick(rows, 'resumen')[0];
    if (rs && rs.rating_1d !== undefined) li2(`Sesgo técnico diario: ${num(rs.rating_1d) > 0.1 ? 'compra' : num(rs.rating_1d) < -0.1 ? 'venta' : 'neutral'} (${ar.format('+.2f')(num(rs.rating_1d))}).`);
    const pis = pick(rows, 'piso')[0], pisoEls = [];
    if (pis) {
      const g = el('div', 'ab-piso');
      pis.niveles.forEach(([conf, v]) => { const c = el('div'); c.append(el('small', '', `${conf}%`), el('b', '', fp(num(v))), el('small', '', `${sg((num(v) / num(pis.precio) - 1) * 100, 0)}`)); g.append(c); });
      pisoEls.push(el('p', 'ab-tm-sec', 'Mínimo probable en 6 meses'), el('p', 'ab-hero-sub', `Con cada confianza, ${mon} no baja de ese precio en los próximos 6 meses (volatilidad de un año: ${f0(num(pis.vol))}%). Sirve para elegir el apalancamiento: tu liquidación debería quedar debajo del de 90–95%.`), g);
      const ant = pis.anteriores || [];
      if (ant.length) {
        const ch = el('div', 'ab-ant');
        ant.forEach(([y, fz, v]) => { const x = el('span', fz === 'bajista' ? 'baj' : '', `${y} ${fz === 'bajista' ? 'bajista' : fz.replace('alcista ', 'alc. ')} ${sg(num(v), 0)}`); x.title = `Desde esta fecha de ${y}: mínimo de los 6 meses siguientes`; ch.append(x); });
        const bj = ant.filter((a) => a[1] === 'bajista').map((a) => num(a[2]));
        const txt = bj.length ? `En los años bajistas anteriores, desde esta misma fecha cayó entre ${f0(Math.abs(Math.max(...bj)))}% y ${f0(Math.abs(Math.min(...bj)))}% en los 6 meses siguientes (hoy serían ${fp(num(pis.precio) * (1 + Math.max(...bj) / 100))} a ${fp(num(pis.precio) * (1 + Math.min(...bj) / 100))}). No entra en las probabilidades de arriba: separar por año del ciclo o por mes no mejoró la medición.` : '';
        pisoEls.push(el('p', 'ab-tm-sec', 'Desde esta fecha en años anteriores'), ch, ...(txt ? [el('p', 'ab-hero-sub', txt)] : []));
      }
    }
    // bandas de desvio del MVRV: en que zona esta hoy, con lo medido (termometro.py, MVRV_BANDAS). Se muestra; no entra al
    // medidor (ya usa el MVRV)
    const mvrvEls = [];
    if (t.mvrv_z !== null && t.mvrv_z !== undefined && (t.mvrv_bandas || []).length) {
      const z = num(t.mvrv_z), lo = -1.5, hi = 3, pos = (x) => `${((Math.max(lo, Math.min(hi, x)) - lo) / (hi - lo)) * 100}%`;
      const ZN = [[-9, -1, 'compra fuerte', 'up'], [-1, -0.5, 'compra', 'up2'], [-0.5, 1.5, 'normal', ''], [1.5, 2, 'cara', 'warn'], [2, 9, 'venta', 'dn']];
      const esc = el('div', 'ab-mvrv-esc'); esc.setAttribute('role', 'img'); esc.setAttribute('aria-label', `MVRV ${f2(num(t.mvrv))}, ${sg(z, 2).replace('%', '')} desvíos: zona ${t.mvrv_banda}`);
      ZN.forEach(([a0, b0, k, c]) => { const sp = el('span', `z ${c}`); sp.style.left = pos(a0); sp.style.width = `calc(${pos(b0)} - ${pos(a0)})`; sp.title = k; esc.append(sp); });
      const mk = el('b', 'hoy'); mk.style.left = pos(z); mk.title = `Hoy: ${ar.format('+.2f')(z)} desvíos`; esc.append(mk);
      const ley = el('div', 'ab-mvrv-ley'); ley.append(el('span', '', 'compra'), el('span', '', 'normal'), el('span', '', 'venta'));
      const MED = { 'compra fuerte': ['a 1 año subió 99–100% de las veces', 'up'], compra: ['a 1 año subió 85–88% de las veces', 'up'], normal: ['a 1 año: como un día cualquiera (69%)', ''],
        cara: ['a 1 año subió 32–45% de las veces', 'warn'], venta: ['a 1 año subió 22–40% de las veces', 'dn'], 'venta extrema': ['a 1 año subió 14–40% de las veces', 'dn'] };
      const m = MED[t.mvrv_banda] || MED.normal;
      const bandas = el('div', 'ab-v-fichas');
      (t.mvrv_bandas || []).filter(([k]) => [-1, -0.5, 2].includes(num(k))).forEach(([k, v]) => {
        bandas.append(vFicha(`${num(k) > 0 ? '+' : num(k) < 0 ? '−' : ''}${String(Math.abs(num(k))).replace('.', ',')}σ ${fp(num(v))}`, num(k) < 0 ? 'up' : 'dn',
          num(k) === -1 ? 'Compra fuerte: el costo promedio de todos los BTC (MVRV 1)' : num(k) === -0.5 ? 'Zona de compra' : 'Zona de venta'));
      });
      const cab = el('div', 'ab-mvrv-cab'); cab.append(vFicha(`Zona: ${t.mvrv_banda}`, m[1]), vFicha(m[0], m[1]));
      const nota = el('p', 'ab-note', 'Bandas de desvío extremo del MVRV: el costo promedio de todos los BTC por la media del MVRV de su historia (2011–2026) ± desvíos. Medido con CoinMetrics: la zona sirve a un año, pero la primera vez que entra no suele ser el piso ni el techo (en 2022 entró a compra en 34.000 y siguió cayendo 6 meses; en 2013 y 2017 entró a venta y siguió subiendo meses; en el ciclo 2024–25 no llegó a la zona de venta). Por eso se muestra pero no entra al medidor, que ya usa el MVRV.');
      const det = el('details', 'ab-pos-det'); det.append(el('summary', '', 'ⓘ Cómo se lee'), nota);
      mvrvEls.push(el('p', 'ab-tm-sec', 'Bandas de desvío del MVRV'), cab, esc, ley, bandas, det);
    }
    if (MON() === 'BTC') { const zc = el('div', 'ab-zonas'); zc.id = 'tm-zonas'; mvrvEls.push(zc); ZONAS_TM = t; mvrvDatos(); requestAnimationFrame(pintarZonas); }
    const escala = el('p', 'ab-note', 'Escala: 0 = el mejor momento para comprar · 100 = para vender. Mira el ciclo (semanas o meses), no la próxima hora.');
    body.append(big, escala, sc, pasado, ...mvrvEls, ...pisoEls, el('p', 'ab-tm-sec', 'Qué lo forma'), comp,
      el('p', 'ab-tm-sec', 'Momento del ciclo (la otra mitad)'), el('p', 'ab-hero-sub', `${t.año}, ${(FASE[t.fase] || (() => t.fase))(t.avance)}.`),
      ...reglaFng(t),
      ...(fg ? [el('p', 'ab-tm-sec', 'Fear & Greed Index'), fngGauge(num(fg.fng), fg.fng_clase || String(fg.valor).split(' · ')[1] || '', fg.fng_ayer)] : []),
      el('p', 'ab-tm-sec', 'Corto plazo (no entra en el termómetro)'), ctxL,
      el('p', 'ab-foot', (mon === 'BTC' ? '' : `${mon}: mismo medidor que BTC, con su propia historia (desde ${mon === 'XRP' ? '2017' : '2020'}) y el ciclo de 4 años de BTC. `) + 'Lógica inversa: cuando está barato y el ciclo está en su piso, comprar de a poco; cuando está caro y en el techo del ciclo, vender de a poco.'));
  }
  function drawQuePasa(rows, s) {
    const box = document.getElementById('que-pasa');
    const price = num(s.precio), mov = pick(rows, 'movimiento')[0];
    const c5 = pick(rows, 'vela', '5m').sort((a, b) => num(a.t) - num(b.t)), c1h = pick(rows, 'vela', '1h').sort((a, b) => num(a.t) - num(b.t));
    const back = (cs, k) => (cs.length > k ? num(cs[cs.length - 1 - k].c) : null);
    const chg = (ref) => (ref ? (price / ref - 1) * 100 : null);
    const normal = mov ? Math.max(0.15, num(mov.normal_pct)) : 0.6;
    const win = [
      { h: 1, txt: 'la última hora', ch: chg(back(c5, 12)), th: Math.max(2 * normal, 0.8), oi: 'oi_1h', fl: 'flujo_1 h' },
      { h: 4, txt: 'las últimas 4 horas', ch: chg(back(c1h, 4)), th: Math.max(4 * normal, 1.8), oi: 'oi_4h', fl: 'flujo_4 h' },
      { h: 24, txt: 'las últimas 24 horas', ch: num(s.cambio_24h), th: 5, oi: 'oi_24h', fl: 'flujo_4 h' },
    ].filter((w) => w.ch !== null && Number.isFinite(w.ch));
    const news = pick(rows, 'noticia').map((n) => ({ ...n, t: num(n.t) })).sort((a, b) => b.t - a.t);
    const etf = pick(rows, 'etf').sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
    if (!win.length) { box.hidden = true; return; }
    box.hidden = false;
    const w = win.reduce((a, b) => (Math.abs(b.ch) / b.th > Math.abs(a.ch) / a.th ? b : a));
    const strong = Math.abs(w.ch) >= w.th, dir = w.ch >= 0 ? 1 : -1;
    const col = dir > 0 ? 'var(--color-ok)' : 'var(--color-bad)';
    box.classList.toggle('ab-qp-on', strong);
    box.style.setProperty('--qp-col', strong ? col : 'var(--color-fg-muted)');
    document.getElementById('qp-k').textContent = strong ? (dir > 0 ? 'ya subió fuerte' : 'ya cayó fuerte') : '';
    const big = document.getElementById('qp-big'); big.replaceChildren();
    const ctx = (k) => pick(rows, 'contexto').find((c) => c.clave === k);
    // lo que coincide con el movimiento: cada factor dice si empuja para el mismo lado (si) o no
    const F = [];
    // liquidaciones reales (OKX): una barrida se muestra siempre, haya o no movimiento fuerte
    const lq = ctx('liq_reales');
    if (lq && lq.barrida) F.push({ si: (lq.barrida === 'longs') === (dir < 0), siempre: true, ic: '💥', lbl: `una barrida de ${lq.barrida}`,
      txt: `Liquidaciones reales: ${lq.detalle}`, sub: `Última hora en OKX: longs US$ ${f1(num(lq.longs_1h) / 1e6)} M · shorts US$ ${f1(num(lq.shorts_1h) / 1e6)} M.` });
    const oi = ctx(w.oi), dOi = oi ? num(oi.d_oi) : null;
    if (dOi !== null && dOi !== undefined) {
      const down = dir < 0;
      if (down && dOi <= -1.5) F.push({ si: true, ic: '⚡', lbl: 'liquidaciones de longs', txt: `Se liquidaron o cerraron posiciones en largo: el interés abierto de futuros cayó ${f1(Math.abs(dOi))}%. Las ventas forzadas aceleran la baja (cascada de liquidaciones).` });
      else if (down && dOi >= 1) F.push({ si: true, ic: '⤓', lbl: 'shorts nuevos', txt: `Entraron apuestas nuevas a la baja: el interés abierto subió ${f1(dOi)}% mientras caía el precio.` });
      else if (!down && dOi <= -1.5) F.push({ si: true, ic: '⚡', lbl: 'un short squeeze', txt: `Se liquidaron o cerraron posiciones en corto (interés abierto −${f1(Math.abs(dOi))}%): para cerrarlas tienen que comprar, y eso empuja la suba.` });
      else if (!down && dOi >= 1) F.push({ si: true, ic: '⤒', lbl: 'dinero nuevo en futuros', txt: `Entra dinero nuevo apalancado en largo: el interés abierto subió ${f1(dOi)}%.` });
      else F.push({ si: false, ic: '≈', ch: `interés abierto ${sg(dOi, 1)}`, txt: `El apalancamiento casi no cambió (interés abierto ${sg(dOi, 1)}): el movimiento viene más de compras y ventas al contado que de futuros.` });
    }
    const fl = ctx(w.fl), r = fl ? num(fl.ratio) : null;
    if (r !== null && r !== undefined) {
      if (r >= 1.15 || r <= 0.87) {
        const buyers = r >= 1.15, si = buyers === dir > 0;
        F.push({ si, ic: buyers ? '▲' : '▼', ch: buyers ? 'compradores agresivos' : 'vendedores agresivos', lbl: si ? (buyers ? 'compradores agresivos' : 'vendedores agresivos') : null,
          txt: buyers ? `Dominaron los compradores a mercado: ${ar.format(',.2f')(r)} compras por cada venta.` : `Dominaron los vendedores a mercado: ${ar.format(',.2f')(1 / r)} ventas por cada compra.` });
      } else F.push({ si: false, ic: '≈', ch: 'compras y ventas parejas', txt: `Compras y ventas a mercado parejas (${ar.format(',.2f')(r)}).` });
    }
    const pr = ctx('prima_coinbase'), pv = pr ? num(pr.prima) : null;
    if (pv !== null && pv !== undefined && Math.abs(pv) >= 0.05) {
      const si = (pv > 0) === (dir > 0);
      F.push({ si, ic: '$', ch: `prima Coinbase ${sg(pv, 2)}`, lbl: si ? (pv > 0 ? 'compras desde EE.UU.' : 'ventas desde EE.UU.') : null,
        txt: pv > 0 ? `En EE.UU. (Coinbase) pagan ${ar.format(',.2f')(pv)}% más que afuera: están comprando fondos y empresas de EE.UU.`
          : `En EE.UU. (Coinbase) pagan ${ar.format(',.2f')(Math.abs(pv))}% menos que afuera: están vendiendo desde EE.UU.` });
    }
    if (etf.length) {
      const last = etf[etf.length - 1], v = num(last.neto), s5 = etf.slice(-5).reduce((a, x) => a + num(x.neto), 0);
      const d = String(last.fecha).split('-'), si = Math.abs(v) >= 150 && (v > 0) === (dir > 0);
      F.push({ si, ic: 'E', ch: `ETF ${v >= 0 ? '+' : '−'}${f0(Math.abs(v))} M`, lbl: si ? (v > 0 ? 'entradas a los ETF' : 'salidas de los ETF') : null,
        txt: `ETF de BTC en EE.UU.: ${v >= 0 ? 'entraron' : 'salieron'} US$ ${f0(Math.abs(v))} M el ${d[2]}/${d[1]} (en 5 días: ${s5 >= 0 ? '+' : '−'}${f0(Math.abs(s5))} M).`,
        sub: 'Se publican al día siguiente del cierre en EE.UU. (Farside Investors).' });
    }
    const fg = ctx('miedo_codicia'), fv = fg ? num(fg.fng) : null;
    if (fv !== null && fv !== undefined) {
      F.push({ si: false, ic: '◔', ch: `Fear & Greed ${fg.valor}`, txt: `Fear & Greed Index: ${fg.valor}${fg.fng_ayer !== null && fg.fng_ayer !== undefined && num(fg.fng_ayer) !== fv ? ` (ayer ${fg.fng_ayer})` : ''}.` });
    }
    // la decision de tasas de la Fed tiene su propia linea (abajo): aca no se repite
    const salio = eventosAgrupados(rows).map((g) => ({ ...g, items: g.items.filter((x) => !(/interest rate decision|fomc decision|interest rate fomc/i.test(x.original || '') && x.actual !== null && x.actual !== undefined)) }))
      .map((g) => ({ ...g, nombres: [...new Set(g.items.map((x) => x.titulo))] })).filter((g) => g.items.length && g.t <= Date.now() && g.t >= Date.now() - (w.h + 1) * 3600000);
    if (salio.length) {
      const g = salio[salio.length - 1], e = g.items[0];
      const det = e.actual !== null && e.actual !== undefined ? ` (salió ${e.actual}${e.previsto !== null && e.previsto !== undefined ? `, se esperaba ${e.previsto}` : ''})` : '';
      F.unshift({ si: true, ic: '📅', lbl: `el dato de ${g.nombres[0].toLowerCase()}`, txt: `Salió un dato fuerte de EE.UU.: ${g.nombres.slice(0, 3).join(', ')}${det}, a las ${horaAR(g.t)} h. En la hora en que salen datos así, BTC se mueve 1,7 veces lo normal.` });
    }
    // noticias de esas horas (o de las ultimas 24 h si esta tranquilo), las de temas grandes primero
    const desde = Date.now() - (strong ? (w.h + 2) : 24) * 3600000;
    const rel = news.filter((n) => n.t >= desde).sort((a, b) => TEMA_ORDEN.indexOf(a.tema) - TEMA_ORDEN.indexOf(b.tema) || b.t - a.t).slice(0, strong ? 5 : 4);
    const hot = rel.filter((n) => n.tema !== 'Cripto');
    if (strong) {
      big.append(`${MON()} `, el('span', 'ab-qp-mv', `${dir > 0 ? 'sube' : 'cae'} ${f1(Math.abs(w.ch))}%`), ` en ${w.txt}`);
      const lbls = F.filter((f) => f.si && f.lbl).map((f) => f.lbl);
      // las noticias de liquidaciones repiten lo que ya dice el interes abierto
      const temas = [...new Set(hot.map((n) => n.tema.toLowerCase()))].slice(0, 2);
      const parts = lbls.slice(0, 4).concat(temas.map((t) => `noticias de ${t}`));
      const veces = ar.format(',.1f')(Math.abs(w.ch) / (w.th / (w.h === 1 ? 2 : w.h === 4 ? 4 : 1)));
      // en fichas: cuantas veces lo normal y con que coincide (la frase entera, en el title)
      const qs = document.getElementById('qp-sum');
      qs.title = (w.h === 24 ? 'Es un movimiento grande para un día. ' : `Es ${veces} veces lo que se mueve normalmente. `)
        + (parts.length ? `Coincide con ${parts.length > 1 ? parts.slice(0, -1).join(', ') + ' y ' + parts[parts.length - 1] : parts[0]}.`
          : 'No hay una causa clara en los datos: puede ser una orden grande o una reacción técnica.');
      qs.replaceChildren(...(w.h === 24 ? [] : [vFicha(`×${veces} lo normal`, 'warn')]), ...(parts.length ? parts.map((x) => vFicha(x, dir > 0 ? 'up' : 'dn')) : [vFicha('sin causa clara en los datos')]));
    } else {
      const w1 = win[0];
      big.append(`Sin movimientos fuertes: ${MON()} `, el('span', 'ab-qp-mv', sg(w1.ch, 1)), ` en ${w1.txt}`);
      const qs = document.getElementById('qp-sum'); qs.replaceChildren(); qs.title = '';
    }
    // 1 h, 4 h y 24 h: cuanto se movio, en una barra desde el centro; las marcas son lo que ya cuenta como fuerte
    let vb = document.getElementById('qp-vent');
    if (!vb) { vb = el('div', 'ab-qp-vent'); vb.id = 'qp-vent'; big.after(vb); }
    vb.replaceChildren(...win.map((x) => {
      const r = el('div', `ab-qp-v${Math.abs(x.ch) >= x.th ? ' fuerte' : ''}`), b = el('span', 'ab-qp-v-b'), f = el('i'), k = Math.min(1, Math.abs(x.ch) / (2 * x.th));
      f.style.width = `${k * 50}%`; f.style[x.ch >= 0 ? 'left' : 'right'] = '50%'; f.className = x.ch >= 0 ? 'up' : 'dn'; b.append(f, el('u'), el('u'));
      r.title = `En ${x.txt}: ${sg(x.ch, 1)} (fuerte desde ±${f1(x.th)}%)`;
      r.append(el('small', '', `${x.h} h`), b, el('b', x.ch >= 0 ? 'up' : 'dn', sg(x.ch, 1))); return r;
    }));
    // fichas con icono y nombre corto; la frase entera (y su detalle), en el title
    const ul = document.getElementById('qp-fact'); ul.replaceChildren();
    const fed = decisionFed(rows);
    if (fed) {
      const li = el('li', fed.sesgo !== 'neutral' ? 'ab-qp-si' : ''), t = el('span', '', fed.txt.split(' (')[0].split('. ')[0]);
      li.title = `${fed.txt} Decisión de las ${horaAR(fed.t)} h, ${diaAR(fed.t)}.`;
      li.append(el('i', '', '🏦'), t);
      if (fed.sesgo !== 'neutral') li.style.setProperty('--qp-col', fed.sesgo === 'alcista' ? 'var(--color-ok)' : 'var(--color-bad)');
      ul.append(li);
    }
    (strong ? F : F.filter((f) => f.ic === 'E' || f.ic === '$' || f.siempre)).forEach((f) => {
      const li = el('li', f.si ? 'ab-qp-si' : ''), t = el('span', '', f.ch || f.lbl || chipNombre(f.txt, 28));
      li.title = f.sub ? `${f.txt} ${f.sub}` : f.txt;
      li.append(el('i', '', f.ic), t); ul.append(li);
    });
    const cl = climaNoticias(rows), cle = document.getElementById('qp-clima'); cle.replaceChildren();
    cle.hidden = !news.length;
    if (news.length) {
      const b = el('b', 'ab-qp-s ab-' + cl.est, cl.est === 'alcista' ? '▲ a favor de la suba' : cl.est === 'bajista' ? '▼ a favor de la baja' : '◆ neutral');
      const tr = vTira(cl.buenas, cl.malas, 'buenas', 'malas'); tr.title = `${cl.buenas} buenas${cl.tb ? ` (${cl.tb})` : ''} · ${cl.malas} malas${cl.tm ? ` (${cl.tm})` : ''} · lectura automática de los titulares`;
      cle.append(el('small', '', 'Noticias (6 h)'), b, tr);
    }
    const nb = document.getElementById('qp-news'); nb.replaceChildren();
    document.getElementById('qp-news-t').textContent = strong ? `Noticias de esas horas` : 'Noticias';
    // las 3 más relevantes, una línea cada una (fuente y hora chicas); el resto, detrás de "Ver todas"
    const vistas = new Set(rel), resto = news.filter((n) => !vistas.has(n)).sort((a, b) => TEMA_ORDEN.indexOf(a.tema) - TEMA_ORDEN.indexOf(b.tema) || b.t - a.t);
    const todas = rel.concat(resto).slice(0, 12);
    document.getElementById('qp-news-n').textContent = todas.length ? `${todas.length}` : '';
    const nota = (n) => {
      let ok = false; try { const pr = new URL(n.url).protocol; ok = pr === 'https:' || pr === 'http:'; } catch (e) { /* url rota: sin enlace */ }   // nunca javascript: ni data:
      const a = el(ok ? 'a' : 'span', 'ab-qp-n'); if (ok) { a.href = n.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      const pt = el('i', `ab-qp-pt${n.sesgo === 'alcista' ? ' up' : n.sesgo === 'bajista' ? ' dn' : ''}`);
      a.title = `${n.titulo} — ${n.tema}${n.sesgo === 'alcista' ? ` · ▲ buena para ${MON()}` : n.sesgo === 'bajista' ? ` · ▼ mala para ${MON()}` : ''}`;
      a.append(pt, el('b', '', n.titulo), el('small', '', `${n.fuente}${n.medios > 1 ? ` +${n.medios - 1}` : ''} · ${haceTxt(n.t)}`));
      return a;
    };
    todas.slice(0, 3).forEach((n) => nb.append(nota(n)));
    if (todas.length > 3) {
      const d = el('details', 'ab-qp-todas'); d.append(el('summary', '', `Ver todas (${todas.length})`));
      const w = el('div', 'ab-qp-news'); todas.slice(3).forEach((n) => w.append(nota(n))); d.append(w); nb.append(d);
    }
    document.getElementById('qp-res').textContent = big.textContent;
    document.getElementById('qp-note').textContent = '';
  }

  // ---------- calendario economico de EE.UU. (importancia alta) ----------
  // Medido 2021-2026 con BTC: la hora en la que sale uno de estos datos se movio 1,6 a 1,8 veces lo normal y fue un
  // movimiento fuerte 23-29% de las veces (10-12% en las demas horas). No dice para donde.
  const horaAR = (t) => new Date(t).toLocaleTimeString('es-AR', { ...tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const diaAR = (t) => {
    const f = (x) => new Date(x).toLocaleDateString('es-AR', { ...tz, day: '2-digit', month: '2-digit' });
    const hoy = f(Date.now()), man = f(Date.now() + 86400000);
    return f(t) === hoy ? 'hoy' : f(t) === man ? 'mañana' : `el ${f(t)}`;
  };
  const faltaTxt = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`; };   // 95 h se leia mal: 3 d 23 h
  // decision de tasas de la Fed: lo que salio contra lo que se esperaba. Mas baja de lo previsto: bueno para BTC;
  // mas alta: malo; igual: ya estaba descontado
  function decisionFed(rows, horas = 48) {
    const now = Date.now();
    const e = pick(rows, 'evento').filter((x) => /interest rate decision|fomc decision|interest rate fomc/i.test(x.original || '') && x.actual !== null && x.actual !== undefined
      && now - num(x.t) <= horas * 3600000 && num(x.t) <= now).sort((a, b) => num(b.t) - num(a.t))[0];
    if (!e) return null;
    const act = num(e.actual), prev = e.previsto === null || e.previsto === undefined ? null : num(e.previsto), ant = e.anterior === null || e.anterior === undefined ? null : num(e.anterior);
    const mov = ant === null ? '' : act < ant ? 'bajó' : act > ant ? 'subió' : 'mantuvo';
    const sesgo = prev === null ? 'neutral' : act < prev ? 'alcista' : act > prev ? 'bajista' : 'neutral';
    const pc = (v) => `${ar.format(',.2f')(v)}%`;
    const txt = `La Fed ${mov ? mov + ' la tasa' : 'decidió la tasa'}: ${pc(act)}${prev !== null ? ` (se esperaba ${pc(prev)})` : ''}. `
      + (sesgo === 'alcista' ? 'Más baja de lo previsto: positivo para BTC.' : sesgo === 'bajista' ? 'Más alta de lo previsto: negativo para BTC.' : 'Como se esperaba: el mercado ya lo tenía descontado.');
    return { t: num(e.t), sesgo, txt };
  }
  /** Datos agrupados por hora: [{t, nombres, items}] */
  function eventosAgrupados(rows) {
    const g = new Map();
    pick(rows, 'evento').forEach((e) => { const t = num(e.t); if (!g.has(t)) g.set(t, []); g.get(t).push(e); });
    return [...g.entries()].sort((a, b) => a[0] - b[0]).map(([t, items]) => ({ t, items, nombres: [...new Set(items.map((e) => e.titulo))] }));
  }

  // ---------- calendario: lo que viene (solo lo futuro), en hora de Argentina ----------
  // Datos de EE.UU. de importancia alta (TradingView, via api/contexto) mas lo propio de las criptos, calculado:
  // vencimiento de opciones de Deribit (viernes 08:00 UTC; el ultimo del mes es el mensual, y en mar/jun/sep/dic el
  // trimestral, el mas grande) y cierres de vela semanal (lunes 00:00 UTC) y mensual. Lo que se movio BTC esas horas
  // es lo medido 2021-2026 (ver api/contexto.js y analisis_btc.py): no dice para donde.
  function eventosCripto(desde, hasta) {
    const out = [];
    for (let d = new Date(Date.UTC(new Date(desde).getUTCFullYear(), new Date(desde).getUTCMonth(), new Date(desde).getUTCDate())); d.getTime() <= hasta; d = new Date(d.getTime() + 864e5)) {
      const y = d.getUTCFullYear(), m = d.getUTCMonth(), dia = d.getUTCDate(), dow = d.getUTCDay();
      if (dow === 5) {
        const t = Date.UTC(y, m, dia, 8), ultimo = dia + 7 > new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), trim = ultimo && m % 3 === 2;
        out.push({ t, titulo: trim ? 'Vencen opciones de BTC: trimestral' : ultimo ? 'Vencen opciones de BTC: mensual' : 'Vencen opciones de BTC (semanal)',
          tag: 'cripto', nota: trim || ultimo ? 'Deribit. El vencimiento grande: el precio suele quedar cerca del "dolor máximo" en los días previos.' : 'Deribit, el vencimiento chico de cada viernes.', fuerte: trim });
      }
      if (dow === 1) out.push({ t: Date.UTC(y, m, dia), titulo: 'Cierra la vela semanal', tag: 'cripto', nota: 'Las del gráfico semanal y sus medias se actualizan.' });
      if (dia === 1) out.push({ t: Date.UTC(y, m, 1), titulo: 'Cierra la vela mensual', tag: 'cripto', nota: 'Cambia la vela del gráfico mensual.' });
    }
    return out.filter((e) => e.t > desde && e.t <= hasta);
  }
  // Calendario economico como el de Investing.com: lo que viene y lo que ya salio (ultima semana), con el dato actual, lo
  // previsto y el anterior. El dato que ya salio se marca positivo o negativo para el mercado segun como lo lee el mercado
  // (efecto: api/contexto.js y noticias.py). Las filas 'calendario' traen importancia media y alta; sin ellas (un servidor
  // viejo) queda lo de antes: las de importancia alta.
  let CAL_VISTA = 'viene', CAL_TODO = false;   // CAL_TODO: "ver todo" (si no, solo los datos que mueven a BTC)
  // un dato "fuerte" es el que mueve a BTC (medido): importancia alta, la decision de la Fed o el vencimiento grande de opciones
  const calFuerte = (e) => e.importancia >= 3 || e.fed || e.fuerte;
  const calValor = (v, e) => {
    if (v === null || v === undefined || v === '') return '—';
    const n = Number(v); if (!Number.isFinite(n)) return String(v);
    // con los decimales que trae el dato (hasta 3), como Investing: 1,277M y no 1,28M
    const d = Math.min(3, Math.max((String(v).split('.')[1] || '').length, Math.abs(n) >= 100 ? 0 : 1));
    const u = e.unidad || '';
    return `${/^USD$/i.test(u) ? 'US$ ' : ''}${n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d })}${e.escala || ''}${u === '%' ? '%' : u && !/^USD$/i.test(u) ? ` ${u}` : ''}`;
  };
  // el calendario en vivo: se pide solo el calendario (api/contexto?solo=calendario, cache de 20 s) cada minuto desde
  // 3 min antes de un dato hasta que sale su valor (o 45 min despues), y cada 10 min el resto del tiempo. Cuando sale el
  // valor, se redibuja y se avisa con el dato, lo previsto y si es positivo o negativo para el mercado
  const CALV = { filas: null, avisados: new Set(), rows: null };
  const calDe = (rows) => (CALV.filas ? CALV.filas : rows);
  async function calVivo() {
    if (document.hidden) return;
    try {
      const r = await fetch('api/contexto?solo=calendario', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const j = r.ok ? await r.json() : null; if (!j || !Array.isArray(j.rows) || !j.rows.length) return;
      const antes = new Map(pick(calDe(CALV.rows || []), 'calendario').map((e) => [`${e.t}|${e.original}`, e]));
      CALV.filas = j.rows;
      pick(j.rows, 'calendario').forEach((e) => {
        const k = `${e.t}|${e.original}`, v = antes.get(k);
        if (e.actual == null || !v || v.actual != null || CALV.avisados.has(k) || Date.now() - num(e.t) > 90 * 60000) return;
        CALV.avisados.add(k);
        const ef = e.efecto === 'positivo' ? ' · ▲ positivo para el mercado' : e.efecto === 'negativo' ? ' · ▼ negativo para el mercado' : '';
        avisoApp(`Salió ${e.titulo}: ${calValor(e.actual, e)} (previsto ${calValor(e.previsto, e)})${ef}`, e.efecto === 'positivo' ? 'var(--color-ok)' : e.efecto === 'negativo' ? 'var(--color-bad)' : null);
      });
      if (detAbierto()) drawCalendario(CALV.rows || []);
      drawEsencial();
    } catch (e) { /* sin red: el proximo intento */ }
  }
  const calEspera = () => {
    const now = Date.now();
    const cerca = pick(calDe(CALV.rows || []), 'calendario').some((e) => { const t = num(e.t); return e.actual == null && t - now < 3 * 60000 && now - t < 45 * 60000; });
    return cerca ? 60000 : 10 * 60000;
  };
  let calUlt = 0;
  setInterval(() => { if (Date.now() - calUlt >= calEspera() - 2000) { calUlt = Date.now(); calVivo(); } }, 60000);
  setTimeout(() => { calUlt = Date.now(); calVivo(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && calEspera() === 60000) calVivo(); });
  function drawCalendario(rows) {
    CALV.rows = rows;
    { const cx = pick(rows, 'contexto'); if (cx.length) CALV.fed = cx.find((c) => c.clave === 'fed_tasas') || null; }   // el calendario vivo trae solo eventos
    rows = calDe(rows);
    const now = Date.now(), FED = /interest rate decision|fomc decision|interest rate fomc/i;
    let cal = pick(rows, 'calendario');
    if (!cal.length) cal = pick(rows, 'evento').map((e) => ({ ...e, importancia: 3 }));
    const datos = cal.map((e) => ({ ...e, t: num(e.t), fed: FED.test(e.original || '') }));
    // hoy (desde las 0 h de Argentina) y lo que viene: como el calendario de Investing, lo de hoy queda aunque ya haya salido
    const hoy0 = (() => { const d = new Date(now - 3 * 36e5); d.setUTCHours(0, 0, 0, 0); return d.getTime() + 3 * 36e5; })();
    const futuros = datos.filter((e) => e.t > now);
    const viene = datos.filter((e) => e.t >= hoy0).sort((a, b) => a.t - b.t);
    const salio = datos.filter((e) => e.t <= now && e.t >= now - 7 * 864e5).sort((a, b) => b.t - a.t || b.importancia - a.importancia);
    const box = document.getElementById('cal-list'), prox = document.getElementById('cal-prox');
    futuros.sort((a, b) => a.t - b.t);
    const p0 = futuros.find(calFuerte) || futuros[0];   // el próximo dato que mueve a BTC
    prox.textContent = p0 ? `próximo: ${p0.titulo.replace(/^Vencen opciones de BTC.*/, 'opciones')} en ${faltaTxt(p0.t - now)}` : '';
    // selector: lo que viene / ya salieron (con cuantos positivos y negativos)
    const pos = salio.filter((e) => e.efecto === 'positivo').length, neg = salio.filter((e) => e.efecto === 'negativo').length;
    const seg = el('div', 'ab-cal-seg'); seg.setAttribute('role', 'tablist');
    [['viene', 'Lo que viene', `${(CAL_TODO ? viene : viene.filter(calFuerte)).length}`], ['salio', 'Última semana', salio.length ? `${pos}▲ ${neg}▼` : '0']].forEach(([k, txt, n]) => {
      const b = el('button', '', ''); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(CAL_VISTA === k));
      b.append(txt, el('small', '', n)); b.addEventListener('click', () => { CAL_VISTA = k; drawCalendario(rows); }); seg.append(b);
    });
    { const det = document.getElementById('calendario'); if (det) det.hidden = !(viene.length || salio.length); }   // sin eventos, no se muestra
    const base = CAL_VISTA === 'viene' ? viene : salio, lista = CAL_TODO ? base : base.filter(calFuerte);
    const out = [seg];
    if (!lista.length) out.push(el('p', 'ab-note', CAL_VISTA === 'viene' ? 'Sin datos fuertes en los próximos días.' : 'Sin datos fuertes la última semana.'));
    const porDia = new Map();
    lista.forEach((e) => { const k = new Date(e.t).toLocaleDateString('es-AR', { ...tz, weekday: 'long', day: '2-digit', month: '2-digit' }); if (!porDia.has(k)) porDia.set(k, []); porDia.get(k).push(e); });
    porDia.forEach((evs, k) => {
      const d = el('div', 'ab-cal-dia'), dd = diaAR(evs[0].t);
      d.append(el('h3', '', dd === 'hoy' || dd === 'mañana' || dd === 'ayer' ? `${dd[0].toUpperCase()}${dd.slice(1)} · ${k}` : k[0].toUpperCase() + k.slice(1)));
      const tabla = el('div', CAL_TODO ? 'ab-cal-tab' : 'ab-cal-tab ab-cal-c-lista');
      if (!CAL_TODO) {      // solo los fuertes: una línea por dato (hora, nombre y estado); actual, previsión y anterior, en el tooltip
        evs.forEach((e) => {
          const r = el('div', `ab-cal-c${e.efecto ? ` ef-${e.efecto}` : ''}`), tt = el('time', '', horaAR(e.t)); tt.dateTime = new Date(e.t).toISOString();
          const falta = e.t - now, hecho = falta <= 0;
          const est = !hecho ? vFicha(`en ${faltaTxt(falta)}`, falta < 36e5 ? 'warn' : '') : e.efecto === 'positivo' ? vFicha('▲ alcista', 'up') : e.efecto === 'negativo' ? vFicha('▼ bajista', 'dn') : e.efecto === 'neutral' ? vFicha('= previsto') : vFicha('sin dato');
          r.append(tt, el('b', '', e.titulo), est);
          r.title = `${e.titulo}${e.periodo ? ` (${e.periodo})` : ''}${e.cripto ? `. ${e.nota || ''}` : ` · Actual ${calValor(e.actual, e)} · Previsión ${calValor(e.previsto, e)} · Anterior ${calValor(e.anterior, e)}. En la hora en que sale, BTC se mueve ~1,7 veces lo normal (medido 2021–2026); no dice para dónde.`}${calFedTxt(e)}`;
          tabla.append(r);
        });
        d.append(tabla); out.push(d); return;
      }
      if (!evs.every((e) => e.cripto)) {
        const h = el('div', 'ab-cal-row ab-cal-head');
        h.append(el('span', '', 'Hora'), el('span', '', ''), el('span', '', 'Evento'), el('span', 'n', 'Actual'), el('span', 'n', 'Previsión'), el('span', 'n', 'Anterior'));
        tabla.append(h);
      }
      evs.forEach((e) => {
        const r = el('div', `ab-cal-row${e.efecto ? ` ef-${e.efecto}` : ''}${e.fed || e.fuerte ? ' fuerte' : ''}`);
        const tt = el('time', '', horaAR(e.t)); tt.dateTime = new Date(e.t).toISOString();
        const imp = el('span', 'ab-cal-imp'); imp.setAttribute('aria-label', `importancia ${e.importancia >= 3 ? 'alta' : e.importancia === 2 ? 'media' : 'baja'}`);
        for (let k2 = 1; k2 <= 3; k2++) imp.append(el('i', k2 <= e.importancia ? 'on' : ''));
        const nm = el('span', 'ab-cal-nm');
        nm.append(el('b', '', e.titulo), el('span', 'ab-cal-tag', e.cripto ? 'cripto' : `EE.UU.${e.periodo ? ` · ${e.periodo}` : ''}`));
        if (e.cripto) nm.append(el('small', '', e.nota));
        else if (e.t > now && e.t - now < 864e5) nm.append(el('small', '', `Falta ${faltaTxt(e.t - now)}`));
        if (e.fed && e.t > now && CALV.fed && new Date(e.t).toISOString().slice(0, 10) === CALV.fed.fecha) {   // lo que espera el mercado (futuros de Fed Funds)
          const f = CALV.fed, et = (pb) => (pb === 0 ? 'mantener' : `${pb > 0 ? 'suba' : 'baja'} ${(Math.abs(pb) / 100).toFixed(2).replace('.', ',')}`);
          const sm = el('small', '', f.indeciso && f.prob.length > 1 ? `Mercado dividido: ${Math.round(f.prob[0][1] * 100)}% ${et(f.prob[0][0])} / ${Math.round(f.prob[1][1] * 100)}% ${et(f.prob[1][0])}`
            : `Mercado: ${et(f.prob[0][0])} · ${Math.round(f.prob[0][1] * 100)}%`);
          sm.title = 'Lo que esperan los futuros de Fed Funds (como CME FedWatch). Medido desde 2022: los 3 días antes, con suba esperada BTC bajó ~2,7% y con baja esperada subió ~3%; después del anuncio, nada. Suma al análisis de 1 día y 1 semana.'; nm.append(sm);
        }
        r.append(tt, imp, nm);
        if (!e.cripto) {
          const act = el('span', 'n ab-cal-act', calValor(e.actual, e));
          if (e.efecto === 'positivo' || e.efecto === 'negativo') { const em = el('em', '', e.efecto === 'positivo' ? '▲ alcista' : '▼ bajista');
            em.title = 'Para cripto: un dato que aleja recortes de tasas (más inflación, más empleo) suele pesar. No es el color de Investing, que compara con lo previsto para el dólar.'; act.append(em); }
          else if (e.efecto === 'neutral') act.append(el('em', '', '= lo previsto'));
          r.append(act, el('span', 'n', calValor(e.previsto, e)), el('span', 'n ab-cal-ant', calValor(e.anterior, e)));
        }
        tabla.append(r);
      });
      d.append(tabla); out.push(d);
    });
    if (base.length > base.filter(calFuerte).length) {
      const mas = el('button', 'ab-chipbtn ab-cal-mas', CAL_TODO ? 'Ver solo los fuertes' : `Ver todo (${base.length - base.filter(calFuerte).length} más)`); mas.type = 'button'; mas.setAttribute('aria-expanded', String(CAL_TODO));
      mas.addEventListener('click', () => { CAL_TODO = !CAL_TODO; drawCalendario(rows); }); out.push(mas);
    }
    box.replaceChildren(...out);
  }
  // lo que esperan los futuros de Fed Funds para la decision de tasas (como CME FedWatch), para el tooltip de la fila
  function calFedTxt(e) {
    const f = CALV.fed; if (!e.fed || !(e.t > Date.now()) || !f || new Date(e.t).toISOString().slice(0, 10) !== f.fecha) return '';
    const et = (pb) => (pb === 0 ? 'mantener' : `${pb > 0 ? 'suba' : 'baja'} ${(Math.abs(pb) / 100).toFixed(2).replace('.', ',')}`);
    return ` · ${f.indeciso && f.prob.length > 1 ? `Mercado dividido: ${Math.round(f.prob[0][1] * 100)}% ${et(f.prob[0][0])} / ${Math.round(f.prob[1][1] * 100)}% ${et(f.prob[1][0])}` : `Mercado: ${et(f.prob[0][0])} · ${Math.round(f.prob[0][1] * 100)}%`}. Medido desde 2022: los 3 días antes, con suba esperada BTC bajó ~2,7% y con baja esperada subió ~3%; después del anuncio, nada.`;
  }

  // ---------- movimiento fuerte en la proxima hora ----------
  function drawMovimiento(rows) {
    const m = pick(rows, 'movimiento')[0], box = document.getElementById('movimiento');
    box.hidden = !m; if (!m) return;
    // Bollinger comprimidas (velas de 1 hora): suele venir una expansion en las 24 h siguientes (medido, ver compresion())
    const cp = pick(rows, 'compresion')[0], cl = document.getElementById('mov-comp');
    cl.hidden = !(cp && cp.comprimida);
    if (cp && cp.comprimida) {
      const sp = el('span'); cl.replaceChildren(el('i', '', '↔'), sp);
      const r24 = num(cp.rango_24h), r24t = r24 >= 100 ? f0(r24) : fp(r24);
      sp.append(el('b', '', 'Bollinger comprimidas'), ` · suele moverse ~${String(cp.expande).replace('.', ',')}× en 24 h`);
      cl.title = `En las próximas 24 h suele moverse ~${String(cp.expande).replace('.', ',')}× lo de las últimas 24 h (US$ ${r24t}). No dice para dónde. Ancho entre el ${f0(Math.max(1, num(cp.percentil)))}% más angosto de 30 días (1 h). Medido en BTC 2021–2026: más del doble el ${f0(cp.mas_doble)}% de las veces (normal: ${f0(cp.mas_doble_normal)}%).`;
      cl.setAttribute('data-where', 'tabla=compresion');
    }
    // con el modelo de arboles (BTC) la chance sale de ahi; si no hay modelo (ZEC), de la tabla
    const mod = m.modelo_1h !== null && m.modelo_1h !== undefined;
    const prob = mod ? num(m.modelo_1h) : num(m.prob_fuerte);
    const on = m.nivel === 'Se despertó' || prob >= (mod ? 30 : 35);
    box.classList.toggle('ab-mov-on', on);
    { const p1 = pick(rows, 'plazo').find((r) => r.plazo === '1 hora');   // el mismo "hasta" que la tarjeta de arriba (antes decia "cierra a las" otra hora)
      document.getElementById('mov-k').textContent = mod && okv(m.modelo_hasta) ? `${MON()} · vela de 1 h · hasta las ${horaAR(num(m.modelo_hasta))}` : MON(); }
    document.getElementById('mov-nivel').textContent = m.nivel;
    document.getElementById('mov-vol').textContent = `${f1(num(m.volatilidad))}× lo habitual`;
    document.getElementById('mov-prob').textContent = `${f0(prob)}%`;
    const base = mod ? num(m.modelo_base_1h) : num(m.prob_normal);
    document.getElementById('mov-base').textContent = `normal ${f0(base)}%`;
    document.getElementById('mov-bar-f').style.width = `${Math.max(2, Math.min(100, prob))}%`;
    document.getElementById('mov-bar-n').style.left = `${Math.min(100, base)}%`;
    document.getElementById('mov-bar').setAttribute('aria-label', `Chance de movimiento fuerte ${f0(prob)}%, en una hora cualquiera ${f0(base)}%`);
    document.getElementById('mov-nivel').parentElement.title = `Volatilidad ${f1(num(m.volatilidad))}× la habitual. Rango que suele moverse en la hora: ~US$ ${num(S.sum && S.sum.precio) >= 1000 ? f0(num(m.esperado_usd)) : ar.format(',.2f')(num(m.esperado_usd))} (normal ~${num(S.sum && S.sum.precio) >= 1000 ? f0(num(m.normal_usd)) : ar.format(',.2f')(num(m.normal_usd))}).`;
    // proximo dato fuerte de EE.UU.
    const dv = document.getElementById('mov-dato'), now = Date.now();
    const prox = eventosAgrupados(rows).find((g) => g.t > now - 15 * 60000);
    dv.hidden = !prox; dv.replaceChildren(); dv.classList.remove('ab-pronto');
    if (prox) {
      const falta = prox.t - now, pronto = falta <= 60 * 60000, lista = prox.nombres.slice(0, 3).join(', ');
      const t = el('span');
      if (falta <= 0) t.append(el('b', '', `Acaba de salir: ${lista}`), ` · ${horaAR(prox.t)}`);
      else t.append(el('b', '', `${pronto ? 'En ' + faltaTxt(falta) : 'Próximo dato fuerte'}: ${lista}`), ` · ${diaAR(prox.t)} ${horaAR(prox.t)}`, vFicha('mueve ×1,7', 'warn'));
      dv.title = 'Dato fuerte de EE.UU. En la hora en que salen datos así, BTC se movió 1,7 veces lo normal y fue un movimiento fuerte 26% de las veces (11% en una hora cualquiera). Medido 2021–2026; no dice para dónde.';
      dv.append(el('i', '', '📅'), t); dv.classList.toggle('ab-pronto', pronto);
      if (pronto) box.classList.add('ab-mov-on');
    }
    document.getElementById('mov-txt').textContent = mod
      ? `"Movimiento fuerte" = se mueve más del doble de lo habitual, para cualquier lado. La chance la calcula un modelo de árboles entrenado con BTC 2021–2026 (velas de 1 hora, volatilidad, volumen, medias, hora del día y datos de EE.UU.). Probado sin mirar el futuro: en las horas que marca como más peligrosas fue fuerte 35–37% de las veces (una hora cualquiera: 12%), y cuando marca 40% o más, 40–49%. No dice para dónde.`
      : `"Movimiento fuerte" = la próxima hora se mueve más del doble de lo normal. Probabilidades medidas con ${ACC_INFO[MON()] ? `velas de ${MON()} desde ${ACC_INFO[MON()][2]} (historia corta: tomalo con cuidado)` : `${MON()} 2021–2026`} según qué tan agitado está el mercado${ACC_INFO[MON()] ? '' : '; se mantuvieron iguales en 2025–26'}. Dice cuánto se puede mover, no para dónde.`;
    document.getElementById('mov-g').title = `En una hora cualquiera: ${f0(base)}%${mod ? ` · próximas 4 h: ${f0(num(m.modelo_4h))}%` : ''}. ${document.getElementById('mov-txt').textContent}`;
  }

  // ---------- cabecera y precio ----------
  let SPARK_W = 0;
  { const sp = document.getElementById('spark'); if (sp && 'ResizeObserver' in window) new ResizeObserver((en) => { SPARK_W = Math.round(en[0].contentRect.width); }).observe(sp); }
  // Historial de escritorio. Sólo consulta las velas que ya recibió el analista.
  const desktopHistory = (() => {
    const canvas = document.getElementById('desk-line'), tip = document.getElementById('desk-hover');
    const buttons = [...document.querySelectorAll('#desk-period button')];
    const periods = [['5m',288],['1h',168],['4h',180],['1d',90]];
    const desktop = matchMedia('(min-width:1000px)');
    let source, period = 0, bars = [], index = -1, frame;
    function render() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = w * ratio; canvas.height = h * ratio;
      const ctx = canvas.getContext('2d');
      ctx.scale(ratio, ratio);
      const style = getComputedStyle(canvas);
      const color = key => style.getPropertyValue(key).trim();
      const ink = color('--curve'), mute = color('--t2-mute');
      ctx.fillStyle = mute; ctx.font = '12px ' + getComputedStyle(root).fontFamily; ctx.textBaseline = 'middle';
      tip.hidden = true;
      if (bars.length < 2) { ctx.fillText('Historial insuficiente para este período', 8, h/2); return; }
      const max = Math.max(...bars.map(r => r.h)), min = Math.min(...bars.map(r => r.l));
      const delta = max - min || 1, right = w - 74, floor = h - 32;
      const x = i => 4 + i * (right - 4) / (bars.length - 1);
      const y = price => 10 + (max - price) / delta * (floor - 10);
      ctx.lineWidth = 1; ctx.strokeStyle = color('--t2-line');
      for (let i = 0; i <= 4; i++) {
        const n = max - i * delta / 4;
        ctx.beginPath(); ctx.moveTo(4,y(n)); ctx.lineTo(right,y(n)); ctx.stroke();
        ctx.fillText(fp(n),right+10,y(n));
      }
      const fmt = new Intl.DateTimeFormat('es-AR',period === 0 ? {hour:'2-digit',minute:'2-digit',hourCycle:'h23'} : {day:'2-digit',month:'short'});
      for (let i = 0; i <= 4; i++) {
        const k = Math.round(i*(bars.length-1)/4);
        ctx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
        ctx.fillText(fmt.format(bars[k].t),x(k),h-10);
      }
      const fade = ctx.createLinearGradient(0,0,0,floor);
      fade.addColorStop(0,ink+'55'); fade.addColorStop(1,ink+'00');
      ctx.beginPath(); bars.forEach((b,i) => ctx.lineTo(x(i),y(b.c)));
      ctx.lineJoin = 'round'; ctx.strokeStyle = ink; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.lineTo(right,floor); ctx.lineTo(4,floor); ctx.closePath(); ctx.fillStyle = fade; ctx.fill();
      const k = index < 0 ? bars.length-1 : Math.min(index,bars.length-1);
      const px = x(k), py = y(bars[k].c);
      if (index >= 0) {
        ctx.setLineDash([4,4]); ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(px,0); ctx.lineTo(px,floor); ctx.stroke();
        const when = new Date(bars[k].t).toLocaleString('es-AR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
        tip.textContent = when + ' · ' + fp(bars[k].c) + ' USDT';
        tip.style.left = Math.max(0,Math.min(w-224,px-105))+'px';
        tip.style.top = (py < 55 ? py+16 : py-48)+'px'; tip.hidden=false;
      }
      for (const r of [9,4]) { ctx.beginPath(); ctx.arc(px,py,r,0,2*Math.PI); ctx.fillStyle = r===9 ? ink+'33' : ink; ctx.fill(); }
    }
    function schedule() { cancelAnimationFrame(frame); frame=requestAnimationFrame(render); }
    function update(rows) {
      source=rows;
      if (!desktop.matches || root.dataset.page !== 'resumen' || !rows) return;
      const [tf,n] = periods[period];
      const extremes = document.getElementById("desk-extremes");
      bars=pick(rows,'vela',tf).map(r => ({t:num(r.t),c:num(r.c),h:num(r.h),l:num(r.l)}))
        .filter(b => Object.values(b).every(Number.isFinite)).sort((a,b)=>a.t-b.t).slice(-n);
      extremes.textContent = bars.length < 2 ? "" : "Mín. " + fp(Math.min(...bars.map(b=>b.l))) + "    ·    Máx. " + fp(Math.max(...bars.map(b=>b.h))) + "    ·    " + bars.length + " velas de " + tf;
      canvas.setAttribute('aria-label', 'Precio de '+MON()+' · '+buttons[period].textContent+'. Flechas para recorrer las velas.');
      schedule();
    }
    buttons.forEach((b,i)=>b.addEventListener('click',()=>{
      period=i; index=-1; buttons.forEach(t=>t.setAttribute('aria-pressed',String(t===b))); update(source);
    }));
    canvas.addEventListener('pointermove',e=>{
      index=Math.max(0,Math.min(bars.length-1,Math.round((e.offsetX-4)/(canvas.clientWidth-78)*(bars.length-1)))); schedule();
    });
    for (const name of ['pointerleave','blur']) canvas.addEventListener(name,()=>{ index=-1; schedule(); });
    canvas.addEventListener('keydown',e=>{
      if (!['ArrowLeft','ArrowRight','Escape'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      index=e.key==='Escape' ? -1 : Math.max(0,Math.min(bars.length-1,(index<0?bars.length-1:index)+(e.key==='ArrowRight'?1:-1))); schedule();
    });
    if (window.ResizeObserver) new ResizeObserver(schedule).observe(canvas);
    desktop.addEventListener('change',()=>update(source));
    return update;
  })();
  function drawHeader(rows, s) {
    desktopHistory(rows);
    document.getElementById('desk-symbol').textContent = MON() + '/USDT · Perpetuo';
    root.querySelector('[data-field="hora_local"]').textContent = s.hora_local;
    const hour = Number(String(s.hora_local).slice(-5, -3));
    const next = [0, 8, 12, 16, 20].find((h) => h > hour);
    document.getElementById('next-run').textContent = window.abLive ? 'se reanaliza solo'
      : `próximo análisis ${String(next === undefined ? 0 : next).padStart(2, '0')}:00`;
    { const pe = root.querySelector('.ab-price'); if (!pe.querySelector('.ab-pd')) pe.replaceChildren(el('span', 'ab-pd'), el('small', '', 'USDT')); ponerPrecio(pe, fp(num(s.precio)), 0); }
    document.title = `${fp(num(s.precio))} · ${MON()}`;
    document.getElementById('moneda-lbl').textContent = MON();
    document.getElementById('ab-title').textContent = `Analista ${MON()}`;
    document.getElementById('graf-t').textContent = `Dónde está ${MON()}`;
    const put = (id, v, d) => { const e = document.getElementById(id); e.textContent = v === null ? '—' : sg(v, d);
      e.classList.toggle('ab-up-t', v > 0); e.classList.toggle('ab-down-t', v < 0); };
    put('c24', num(s.cambio_24h), 2); put('c7', num(s.cambio_7d), 2); put('c200', num(s.sma200d_dist), 1); put('e200d', num(s.ema200d_dist), 1);
    const fu = num(s.funding); document.getElementById('fund').textContent = fu === null ? '—' : (fu > 0 ? '+' : '') + ar.format(',.4f')(fu) + '%';

    const bars = pick(rows, 'vela', '1h').map(r => ({ t:num(r.t), c:num(r.c), l:num(r.l), h:num(r.h) })).sort((a, b) => a.t - b.t).slice(-48);
    const range = document.getElementById('market-range'), timeline = document.getElementById('native-chart-label');
    const full = bars.length >= 2 && bars.every(b => Number.isFinite(b.t) && Number.isFinite(b.c));
    timeline.hidden = !full;
    if (full) {
      const fmt = new Intl.DateTimeFormat('es-AR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
      document.getElementById('native-chart-start').textContent = fmt.format(bars[0].t);
      document.getElementById('native-chart-end').textContent = fmt.format(bars[bars.length - 1].t);
    }
    range.hidden = bars.length !== 48 || bars.some(b => b.l === null || b.h === null);
    if (!range.hidden) {
      document.getElementById('low48').textContent = fp(Math.min(...bars.map(b => b.l)));
      document.getElementById('high48').textContent = fp(Math.max(...bars.map(b => b.h)));
    }
    const svg = d3.select('#spark'); svg.selectAll('*').remove();
    const box = document.getElementById('spark'); const W = Math.max(200, 'ResizeObserver' in window ? SPARK_W : box.clientWidth), H = 64;   // ancho cacheado (ResizeObserver): leerlo despues de escribir fuerza un layout
    svg.attr('viewBox', `0 0 ${W} ${H}`);
    if (bars.length < 2) return;
    const x = d3.scaleLinear([0, bars.length - 1], [0, W]);
    const y = d3.scaleLinear(d3.extent(bars, (b) => b.c), [H - 4, 6]);
    const upDay = bars[bars.length - 1].c >= bars[0].c;
    const col = upDay ? 'var(--color-ok)' : 'var(--color-bad)';
    const gid = 'ab-spark-g';
    const g = svg.append('defs').append('linearGradient').attr('id', gid).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    [[0, .28], [.5, .08], [1, 0]].forEach(([o, a]) => g.append('stop').attr('offset', o).style('stop-color', col).style('stop-opacity', a));
    svg.append('path').attr('d', d3.area().x((b, i) => x(i)).y0(H).y1((b) => y(b.c))(bars)).style('fill', `url(#${gid})`);
    svg.append('path').attr('class', 'ab-spark-line').attr('pathLength', 1).style('stroke-dasharray', 1)
      .attr('d', d3.line().x((b, i) => x(i)).y((b) => y(b.c))(bars)).style('fill', 'none').style('stroke', col).style('stroke-width', 2).style('stroke-linecap', 'round');
    svg.append('circle').attr('cx', x(bars.length - 1)).attr('cy', y(bars[bars.length - 1].c)).attr('r', 3.5).style('fill', col);
  }

  // ---------- resaltar en el grafico lo que se senala en "que estas viendo" ----------
  // con el dedo: mantener apretado sin mover lo muestra mientras se sostiene; un toque corto lo deja marcado
  // hasta volver a tocarlo. Si el dedo se mueve (o el navegador toma el gesto para desplazar la pagina) no pasa nada
  let hold = null;
  function exHold(key, e) {
    hold = { key, x: e.clientX, y: e.clientY, t: Date.now(), on: false };
    hold.timer = setTimeout(() => { if (hold) { hold.on = true; focusEx(key); } }, 220);
  }
  const endHold = (tap) => {
    if (!hold) return;
    clearTimeout(hold.timer);
    if (hold.on) { exSinClick = Date.now(); focusEx(null); }    // se solto despues de mantener: vuelve a como estaba (y no marca)
    hold = null;
  };
  document.addEventListener('pointermove', (e) => {
    if (hold && !hold.on && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) { clearTimeout(hold.timer); hold = null; }
  }, { passive: true });
  document.addEventListener('pointerup', () => endHold(true));
  document.addEventListener('pointercancel', () => endHold(false));

  // Marcados (clic o toque corto, tipo interruptor: pueden ser varios) mas la vista previa (mouse encima o dedo apretado):
  // eso queda encendido en el grafico y el resto se apaga
  let exSinClick = 0;
  S.sel = new Set(); S.hoverEx = null;
  function focusEx(key) { S.hoverEx = key; refocus(); }
  function toggleEx(key) { if (S.sel.has(key)) S.sel.delete(key); else S.sel.add(key); refocus(); }
  function refocus() {
    const F = new Set(S.sel); if (S.hoverEx) F.add(S.hoverEx);
    S.focus = F.size ? F : null;
    applyFocus();
    document.querySelectorAll('#legend [data-ex]').forEach((n) => {
      const k = n.dataset.ex; n.classList.toggle('is-on', k === S.hoverEx); n.classList.toggle('is-sel', S.sel.has(k)); n.setAttribute('aria-pressed', String(S.sel.has(k)));
    });
    const lim = document.getElementById('ex-limpiar');
    if (lim) { lim.hidden = !S.sel.size; lim.textContent = `Quitar marcas (${S.sel.size})`; }
  }
  document.getElementById('ex-limpiar').addEventListener('click', () => { S.sel.clear(); refocus(); });

  // ---------- plazos ----------
  function drawPlazos(rows) {
    const nav = document.getElementById('plazos'), keep = nav.scrollLeft;
    const foco = nav.contains(document.activeElement) && document.activeElement.dataset ? document.activeElement.dataset.plazo : null;   // el redibujo no le saca el foco a quien navega con teclado
    nav.replaceChildren();
    pick(rows, 'plazo').forEach((p) => {
      const head = pick(rows, 'explicacion').find((e) => e.plazo === p.plazo && e.tipo === 'titular');
      const vp = p.veredicto === 'Sesgo alcista' ? 'sube' : p.veredicto === 'Sesgo bajista' ? 'baja' : '', bias = vp === 'sube' ? 'alcista' : vp === 'baja' ? 'bajista' : 'neutral', ps = Math.round(num(p.sube));
      const b = el('button', 'ab-plazo ab-' + bias); b.type = 'button'; b.dataset.plazo = p.plazo; b.setAttribute('aria-pressed', String(p.plazo === S.plazo));
      // una sola fuente: p.veredicto y p.sube (cierra arriba), los mismos de la tarjeta de arriba
      let word = p.contexto_motivo ? '◆ Señal en pausa' : bias === 'alcista' ? `▲ Más probable que suba` : bias === 'bajista' ? `▼ Más probable que baje` : '◆ Sin dirección clara';
      b.append(el('small', '', `En ${p.plazo}`), el('b', '', word),
        el('span', '', `${ps} % sube · ${hastaFrase({ hasta: p.hora, plazo: p.plazo })}`));
      b.addEventListener('click', () => setPlazo(p.plazo));
      nav.append(b);
    });
    // en el telefono la tira se desliza: se respeta donde la dejo el usuario y solo se mueve si cambia el plazo
    nav.scrollLeft = keep;
    const on = nav.querySelector('[aria-pressed="true"]');
    if (on && S.plazoShown !== S.plazo && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - 8;
    S.plazoShown = S.plazo;
    if (foco) { const f = [...nav.children].find((x) => x.dataset.plazo === foco); if (f) f.focus({ preventScroll: true }); }
  }

  // ---------- que creo que va a pasar ----------
  function drawStory(rows) {
    const ex = pick(rows, 'explicacion').filter((e) => e.plazo === S.plazo).sort((a, b) => num(a.orden) - num(b.orden));
    const head = ex.find((e) => e.tipo === 'titular');
    // el lado y las señales, del analisis central del plazo (el mismo que la respuesta): antes salian solo de los casos
    // parecidos y podian decir "escenario alcista" con la respuesta en "baja"
    const cen = pick(rows, 'central').find((x) => x.plazo === S.plazo);
    const bias = cen ? { sube: 'alcista', baja: 'bajista' }[veredictoPlazo(rows, cen).dir] || 'neutral' : head ? head.sesgo : 'neutral';   // la direccion es la del plazo
    const chip = document.getElementById('story-chip'); chip.replaceChildren();
    const conCiclo = !!fondoCiclo(rows) && fondoCiclo(rows).f !== 'neutral';   // con el ciclo en juego, este chip es solo el corto plazo
    const b = el('span', 'ab-bias', conCiclo ? (bias === 'alcista' ? '▲ Corto plazo: escenario alcista' : bias === 'bajista' ? '▼ Corto plazo: escenario bajista' : '◆ Corto plazo: sin dirección clara')
      : bias === 'alcista' ? '▲ Escenario alcista' : bias === 'bajista' ? '▼ Escenario bajista' : '◆ Sin dirección clara');
    b.style.color = bias === 'alcista' ? 'var(--hero-up)' : bias === 'bajista' ? 'var(--hero-dn)' : 'var(--color-fg-muted)';
    chip.append(b);
    // regimen de mercado (tendencia, rango o panico) de las velas del plazo: dato, no cambia las probabilidades
    const pz = pick(rows, 'plazo').find((r) => r.plazo === S.plazo), mk = pz ? pick(rows, 'marco', pz.tf)[0] : null;
    if (mk && mk.regimen) {
      const rg = el('span', 'ab-bias', ` · ${mk.regimen[0].toUpperCase()}${mk.regimen.slice(1)} (${TF_TXT[pz.tf].toLowerCase()})`);
      rg.style.color = 'var(--color-fg-muted)';
      rg.title = 'Régimen de mercado: tendencia (la media de 200 con pendiente clara y el precio de ese lado), pánico (volatilidad más del doble de lo normal con el precio cayendo) o rango. Es un dato: aprender pesos distintos por régimen no mejoró las predicciones (medido 2023-2026).';
      chip.append(rg);
    }
    const fill = (id, items) => {
      const ul = document.getElementById(id); ul.replaceChildren();
      if (!items.length) { ul.append(el('li', 'ab-empty', 'Ninguna por ahora.')); return; }
      items.forEach((e) => { const li = el('li', 'ab-' + e.sesgo, chipNombre(e.texto)); li.title = e.texto; ul.append(li); });   // chip con el nombre corto; la frase entera, en el title
    };
    document.getElementById('titular').textContent = head ? head.texto : '—';
    const why = ex.find((e) => e.tipo === 'porque');
    document.getElementById('porque').textContent = why ? why.texto : '';
    fill('vigilar', ex.filter((e) => e.tipo === 'vigilar'));
    const inv = ex.find((e) => e.tipo === 'invalida');
    { const iv = document.getElementById('inval'); iv.textContent = inv ? `⚑ ${chipNombre(inv.texto.replace(/^(Si|Cuándo)\s+/i, ''), 44)}` : ''; iv.title = inv ? inv.texto : ''; }
  }

  // ---------- prediccion principal (1 h, primer plazo) ----------
  function drawPrediction(rows, s) {
    {
      const cl = climaNoticias(rows), nl = document.getElementById('news-line');
      nl.hidden = !pick(rows, 'noticia').length; nl.replaceChildren();
      const fed = decisionFed(rows), fl = document.getElementById('fed-line');
      fl.hidden = !fed; fl.replaceChildren();
      if (fed) { const sp = el('span', '', fed.txt); if (fed.sesgo !== 'neutral') sp.style.color = fed.sesgo === 'alcista' ? 'var(--hero-up)' : 'var(--hero-dn)'; fl.append(el('b', '', '🏦 Fed'), sp); fl.title = fed.txt; sp.textContent = fed.txt.split(' (')[0].split('. ')[0]; }
      if (!nl.hidden) nl.append(el('b', '', 'Noticias'), el('span', '', `${cl.est === 'alcista' ? 'clima a favor de la suba' : cl.est === 'bajista' ? 'clima a favor de la baja' : 'clima neutral'} (${cl.buenas} buenas, ${cl.malas} malas en 6 h)`));
    }
    const p = pick(rows, 'plazo').find((r) => r.plazo === S.plazo);
    if (!p) return;
    const head = pick(rows, 'explicacion').find((e) => e.plazo === S.plazo && e.tipo === 'titular');
    const cenP = pick(rows, 'central').find((x) => x.plazo === S.plazo);
    const bias = cenP ? { sube: 'alcista', baja: 'bajista' }[veredictoPlazo(rows, cenP).dir] || 'neutral' : head ? head.sesgo : 'neutral';
    const price = num(s.precio), pu = num(p.primero_arriba);
    document.getElementById('pred-k').textContent = `Predicción a ${S.plazo} desde ahora · ${hastaFrase({ hasta: p.hora, plazo: p.plazo })}`;
    document.getElementById('pred-n').textContent = `${f0(num(p.n))} casos parecidos`;
    document.getElementById('pred-n').title = document.getElementById('pred-k').textContent;   // la hora y el plazo, en el tooltip de la pastilla
    const vb = document.getElementById('verdict-big');
    vb.className = 'ab-verdict-big ab-' + bias;
    vb.textContent = bias === 'alcista' ? '▲ Más probable que suba' : bias === 'bajista' ? '▼ Más probable que baje' : '◆ Sin dirección clara';
    // baja a la izquierda, sube a la derecha: el lado mas ancho es el que se toco primero mas veces
    const tug = document.getElementById('first-split'); tug.replaceChildren();
    if (pu !== null) {
      const d = el('div', 'ab-tug-d'), u = el('div', 'ab-tug-u'), lab = el('div', 'ab-tug-lab'), bar = el('div', 'ab-tug-bar');
      const ld = el('span', 'd'), lu = el('span', 'u');
      ld.append(el('i', '', '▼'), `−US$ ${f0(num(p.distancia))} · ${100 - Math.round(pu)}%`); lu.append(el('i', '', '▲'), `+US$ ${f0(num(p.distancia))} · ${Math.round(pu)}%`);
      ld.title = `Llegó antes a ${fp(num(p.obj_abajo))} (redondeado) en ${100 - Math.round(pu)}% de los casos parecidos`; lu.title = `Llegó antes a ${fp(num(p.obj_arriba))} (redondeado) en ${Math.round(pu)}% de los casos parecidos`;
      lab.append(ld, lu); d.style.flexBasis = '50%'; u.style.flexBasis = '50%';
      bar.append(d, u, el('i', 'ab-tug-mid')); tug.append(lab, bar);
      later(() => { d.style.flexBasis = (100 - pu) + '%'; u.style.flexBasis = pu + '%'; });
      const mg = document.getElementById('first-mg');
      mg.textContent = `llega antes a +US$ ${f0(num(p.distancia))} que a −US$ ${f0(num(p.distancia))}` + (num(p.factor_primero ?? p.factor) === 0 ? ' · sin ventaja aprendida: 50/50'
        : (p.sin_ventaja_toque ?? p.sin_ventaja) ? ' · sin ventaja medida para el primer toque' : (num(p.margen_primero) === null ? ' · pocos casos para estimar el margen' : ` · ±${f0(num(p.margen_primero))} pts`));
      mg.parentElement.title = mg.textContent;
    }
    const lo = num(p.min), hi = num(p.max), span = hi - lo || 1;
    const at = (v) => Math.max(0, Math.min(100, (v - lo) / span * 100));
    const centroPrecio = num(p.precio_estimado ?? p.mediana);
    const likely = document.getElementById('likely');
    likely.textContent = centroPrecio === null ? '—' : fp(centroPrecio);
    likely.previousElementSibling.textContent = okv(p.precio_estimado) ? 'Cierre estimado · modelo' : 'Cierre estimado · mediana';
    document.getElementById('r-lo').textContent = fp(lo); document.getElementById('r-hi').textContent = fp(hi);
    // el rango del 80% ajustado con su propio pasado (calibracion): cuanto acertaba sin ajustar y cuanto se movio
    const rc = document.getElementById('r-cal'), rk = num(p.rango_k), rcob = num(p.rango_cobertura), rn = num(p.rango_casos) || 0;
    const av = num(p.ajuste_vivo), avt = av === null ? '' : String(Math.round(av * 100) / 100).replace('.', ','), vivo = av === null || av === 1 ? '' : `rango ${av > 1 ? 'ampliado' : 'achicado'} ×${avt} según lo medido en vivo`;
    rc.hidden = (rcob === null || rn < 30) && !vivo;
    if (!rc.hidden) {
      rc.textContent = (rcob === null || rn < 30 ? '' : `Rango del 80%: en sus últimas ${f0(rn)} predicciones de este plazo el precio terminó adentro ${f1(rcob)}% de las veces`
        + (rk === null || Math.abs(rk - 1) < 0.03 ? ', así que queda como está.' : rk > 1 ? `: venía angosto, se ensancha ×${f2(rk)}.` : `: venía ancho, se angosta ×${f2(rk)}.`))
        + (vivo ? `${rcob === null || rn < 30 ? '' : ' '}${rcob === null || rn < 30 ? vivo[0].toUpperCase() + vivo.slice(1) : 'Además: ' + vivo}.` : '');
    }
    { const tt = `Franja oscura: la mitad de los casos · ▼ precio actual.${rc.hidden ? '' : ` ${rc.textContent}`}`; document.querySelectorAll('#likely-box .ab-range, #likely-box .ab-range-ends').forEach((n) => { n.title = tt; }); }
    const iqr = document.getElementById('iqr'), med = document.getElementById('rmed'), now = document.getElementById('rnow');
    iqr.style.left = '50%'; iqr.style.width = '0'; med.style.left = '50%'; now.style.left = '50%';
    later(() => {
      if (p.p25 !== null) { iqr.style.left = at(num(p.p25)) + '%'; iqr.style.width = (at(num(p.p75)) - at(num(p.p25))) + '%'; }
      if (centroPrecio !== null) med.style.left = `calc(${at(centroPrecio)}% - 1.5px)`;
      now.style.left = at(price) + '%';
    });
  }

  // ---------- aprendizaje ----------
  function pctTxt(v) { return v === null || v === undefined ? '—' : `${f1(num(v))}%`; }
  function learnLine(a) {
    if (!a || !num(a.repasadas)) return 'Todavía junta experiencia para este plazo.';
    if (okv(a.brier_cierre)) {
      const score = x => okv(x) ? ar.format('.5f')(num(x)) : '—';
      return `Error Brier del aprendizaje · Cierre ${score(a.brier_cierre)} (base ${score(a.brier_base_cierre)}) · Primer toque ${score(a.brier_toque)} (base ${score(a.brier_base_toque)}). Menor es mejor.`;
    }
    const hab = num(a.habilidad), ap = num(a.aciertos_aprendido), lo = num(a.ic_bajo), hi = num(a.ic_alto);
    const v = hab === null ? 'midiendo' : hab >= 0.5 ? `le gana a lo normal por ${f1(hab)}%` : hab > -0.5 ? 'sin ventaja clara sobre lo normal' : `peor que lo normal (${f1(hab)}%)`;
    return ap === null || lo === null ? `Aprendiendo · ${v}` : `Acierta ${f1(ap)}% (entre ${f0(lo)} y ${f0(hi)}%) · ${v}`;
  }
  // calibracion: si un 60% del repaso paso de verdad ~60% de las veces (solo se muestra: ya salen calibradas)
  function drawCalibracion(a) {
    const box = document.getElementById('apr-cal'); box.replaceChildren();
    const cal = (a && Array.isArray(a.calibracion) ? a.calibracion : []).filter((x) => num(x[2]) >= 20);
    if (!cal.length) return;
    const n = cal.reduce((s, x) => s + num(x[2]), 0), err = cal.reduce((s, x) => s + num(x[2]) * Math.abs(num(x[0]) - num(x[1])), 0) / n;
    const lo = Math.min(40, ...cal.map((x) => Math.min(num(x[0]), num(x[1])))), hi = Math.max(60, ...cal.map((x) => Math.max(num(x[0]), num(x[1]))));
    const pos = (v) => `calc(${((v - lo) / (hi - lo)) * 100}% - 1.5px)`;
    const cab = el('div', 'ab-calib-h');
    cab.append(el('p', 'ab-tm-sec', '¿Las probabilidades son honestas?'),
      vFicha(`error ${f1(err)} pts`, err <= 2 ? 'up' : err <= 4 ? '' : 'warn', `En el repaso a ${S.plazo}: ${err <= 2 ? 'bien calibradas' : err <= 4 ? 'aceptable' : 'ojo: se equivoca en los porcentajes'}`));
    const ley = el('div', 'ab-calib-ley'); ley.append(el('span', 'dijo', 'lo que dijo'), el('span', 'paso', 'lo que pasó'));
    box.append(cab, ley);
    const g = el('div', 'ab-calib');
    cal.forEach(([p, real, k]) => {
      const row = el('div', 'ab-calib-row'), bar = el('div', 'ab-calib-bar'), i = el('i'), b = el('b');
      i.style.left = pos(num(p)); b.style.left = pos(num(real)); bar.append(i, b);
      const et = el('span', 'ab-calib-k'); et.append(el('b', '', `${f0(num(p))}%`), ' → ', el('b', Math.abs(num(p) - num(real)) > 5 ? 'lejos' : '', `${f0(num(real))}%`));
      row.title = `Dijo ${f0(num(p))}% y pasó ${f0(num(real))}% de ${f0(num(k))} casos`;
      row.append(et, bar, el('span', 'ab-calib-n', `${f0(num(k))}`)); g.append(row);
    });
    box.append(g);
  }
  // ---------- confianza segun el momento: de las predicciones pasadas de este plazo (historial del servidor + las del
  // telefono), las hechas en un momento parecido al de ahora (mismo lado, misma firmeza, misma agitacion del mercado y el
  // precio del mismo lado de la EMA 50) y cuantas acertaron la direccion. Si hay pocas (menos de 25), se afloja el
  // parecido: primero la EMA 50, despues la agitacion. Velas de Binance (1.500 de la temporalidad del plazo). Solo mira:
  // no cambia las probabilidades. Se rehace al cambiar de plazo o cada 10 min.
  const CONF = { clave: '', t: 0, txt: null, corriendo: false };
  const HIST_URL = 'https://raw.githubusercontent.com/DiegoAdrian97/BTCAnalyzer/historial/historial/BTC';
  async function historialServidor(tf, desde, hasta) {
    if (MON() !== 'BTC') return [];
    const dias = []; for (let d = Math.floor(desde / 864e5) * 864e5; d <= hasta; d += 864e5) dias.push(new Date(d).toISOString().slice(0, 10));
    const txt = await Promise.all(dias.slice(-40).map((d) => fetch(`${HIST_URL}/${tf}/${d}.csv`, { signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.text() : '')).catch(() => '')));
    const out = [];
    txt.forEach((t) => t.split('\n').slice(1).forEach((l) => { const c = l.split(','); if (c.length >= 5) out.push([+c[0], tf, +c[1], +c[2], +c[3]]); }));
    return out;
  }
  async function confianzaAhora(rows) {
    const line = document.getElementById('apr-line'), pz = pick(rows, 'plazo').find((r) => r.plazo === S.plazo);
    if (!pz || !pz.tf || !num(pz.velas)) { line.replaceChildren(); return; }
    const tf = pz.tf, h = num(pz.velas), m = TF_MIN[tf] * 6e4, pr = num(pz.sube), clave = `${MON()}|${S.plazo}|${pr >= 50}|${Math.floor(Math.abs(pr - 50) / 5)}`;
    if (CONF.txt && CONF.clave === clave && Date.now() - CONF.t < 10 * 6e4) { line.replaceChildren(...CONF.txt()); return; }
    if (CONF.corriendo) { CONF.otra = rows; return; }      // cambio el plazo mientras medía: se rehace al terminar
    CONF.corriendo = true;
    try {
      if (!line.childNodes.length) line.append(el('b', '', 'Confianza ahora'), el('span', '', 'midiendo en momentos parecidos…'));
      const hasta = Date.now(), desde = hasta - 1500 * m;
      const [k, hist, local] = await Promise.all([
        fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${MON()}USDT&interval=${tf}&limit=1500`, { signal: AbortSignal.timeout(10000) }).then((r) => r.json()).catch(() => null),
        historialServidor(tf, desde, hasta), window.abRegistro ? window.abRegistro(tf, desde, hasta) : []]);
      if (!Array.isArray(k) || k.length < 300) { line.replaceChildren(el('b', '', 'Confianza ahora'), el('span', '', 'no se pudieron bajar las velas para comparar.')); return; }
      const B = k.map((r) => ({ t: +r[0], h: +r[2], l: +r[3], c: +r[4] })), idx = new Map(B.map((b, i) => [b.t, i]));
      // EMA 50 y agitacion (rango medio de las ultimas 12 velas contra la mediana de las 288 anteriores) en cada vela
      const ema = [], agit = []; let e = B[0].c; const a = 2 / 51;
      B.forEach((b, i) => {
        e = a * b.c + (1 - a) * e; ema.push(e);
        if (i < 300) { agit.push(null); return; }
        const r = (j) => (B[j].h - B[j].l) / B[j].c;
        let s12 = 0; for (let j = i - 11; j <= i; j++) s12 += r(j);
        const ant = []; for (let j = i - 299; j <= i - 12; j++) ant.push(r(j)); ant.sort((x, y) => x - y);
        const v = s12 / 12 / ant[ant.length >> 1];
        agit.push(v < 0.8 ? 0 : v < 1.3 ? 1 : 2);
      });
      const firmeza = (x) => Math.min(2, Math.floor(Math.abs(x - 50) / 5));      // 0: menos de 5 puntos, 1: 5 a 10, 2: mas
      const rasgos = (i, x) => ({ lado: x > 50, fir: firmeza(x), ag: agit[i], ema: B[i].c > ema[i] });
      const ahora = rasgos(B.length - 1, pr);
      const una = new Map(); hist.concat(local).forEach((r) => { if (r[2] === h) una.set(r[0], r); });
      const casos = [];
      una.forEach(([t, , , p, x]) => {
        const i = idx.get(t - m), f = idx.get(t + (h - 1) * m);
        if (i === undefined || f === undefined || x === 50 || agit[i] === null) return;
        casos.push({ ...rasgos(i, x), ok: (x > 50) === (B[f].c > p) });
      });
      const pasos = [['lado', 'fir', 'ag', 'ema'], ['lado', 'fir', 'ag'], ['lado', 'fir']];
      let usados = null, sel = [];
      for (const ks of pasos) { sel = casos.filter((c) => ks.every((q) => c[q] === ahora[q])); usados = ks; if (sel.length >= 25) break; }
      const pc = (xs) => (xs.length ? xs.filter((c) => c.ok).length / xs.length : null);
      const AG = ['calmo', 'normal', 'agitado'], FI = ['casi pareja', 'con 55–60%', 'con más de 60%'];
      const desc = [`${ahora.lado ? 'suba' : 'baja'} ${FI[ahora.fir]}`].concat(usados.includes('ag') && ahora.ag !== null ? [`mercado ${AG[ahora.ag]}`] : [], usados.includes('ema') ? [`${ahora.ema ? 'sobre' : 'debajo de'} la EMA 50`] : []).join(', ');
      CONF.clave = clave; CONF.t = Date.now();
      CONF.txt = () => {
        // con medidores: la marca es el 50% (tirar una moneda). El detalle, en el title
        const ln = document.getElementById('apr-line');
        if (casos.length < 10) { delete ln.dataset.pc; return [el('b', '', 'Confianza ahora'), el('span', 'ab-note', `Juntando casos · ${casos.length} de 10 predicciones a ${S.plazo}`)]; }
        const tot = pc(casos) * 100;
        if (sel.length < 10) {
          ln.dataset.pc = f0(tot); ln.dataset.res = `Acertó la dirección ${f0(tot)}% de ${f0(casos.length)} (pocos momentos parecidos: ${sel.length})`;
          return [el('b', '', 'Confianza ahora'), vMedidor(tot, 50, 'acertó la dirección', `${f0(casos.length)} predicciones · pocos parecidos (${sel.length})`, tot >= 55 ? 'up' : tot < 45 ? 'dn' : '')];
        }
        const p = pc(sel), mg = 196 * Math.sqrt((p * (1 - p)) / sel.length);
        ln.dataset.pc = f0(p * 100); ln.dataset.res = `En momentos como este (${desc}) acertó ${f0(p * 100)}% de ${f0(sel.length)} (±${f0(mg)}). En total: ${f0(tot)}% de ${f0(casos.length)}`;
        const m1 = vMedidor(p * 100, 50, 'en momentos como este', `${f0(sel.length)} veces · ±${f0(mg)}`, p >= 0.55 ? 'up' : p < 0.45 ? 'dn' : ''); m1.title = desc;
        return [el('b', '', 'Confianza ahora'), m1, vMedidor(tot, 50, 'en total', `${f0(casos.length)} predicciones`, 'tenue')];
      };
      line.replaceChildren(...CONF.txt());
    } finally {
      CONF.corriendo = false;
      if (CONF.otra) { const r = CONF.otra; CONF.otra = null; confianzaAhora(r); }
    }
  }
  setInterval(() => { if (!document.hidden && S.rows) confianzaAhora(S.rows); }, 10 * 6e4);
  function drawLearning(rows) {
    const all = pick(rows, 'aprendizaje'), a = all.find((r) => r.plazo === S.plazo);
    drawCalibracion(a);
    const line = document.getElementById('apr-line'); line.replaceChildren();
    confianzaAhora(rows);             // en lugar de "Aprendizaje": cuanto acierta en momentos como este (ver confianzaAhora)
    document.getElementById('apr-k').textContent = `a ${S.plazo}`;
    const put = (id, v, sub) => { document.getElementById(id).textContent = v; document.getElementById(id + '-n').textContent = sub; document.getElementById(id).parentElement.title = sub; };   // el renglón chico, en el tooltip
    if (!a || !num(a.repasadas)) {
      put('apr-ap', '—', ''); put('apr-og', '—', ''); put('apr-br', '—', '');
      document.getElementById('apr-txt').textContent = 'Todavía no hay historia suficiente para repasar predicciones en este plazo: usa el método original.';
    } else {
      const hab = num(a.habilidad), hog = num(a.habilidad_original), ap = num(a.aciertos_aprendido), lo = num(a.ic_bajo), hi = num(a.ic_alto);
      const sg = num(a.aciertos_seguro), ns = num(a.decisivas_seguro);
      const sgn = (x) => (x === null ? '—' : `${x > 0 ? '+' : ''}${f1(x)}%`);
      put('apr-ap', sgn(hab), hog === null ? '' : `método original ${sgn(hog)}`);
      put('apr-og', pctTxt(ap), lo !== null ? `entre ${f0(lo)} y ${f0(hi)}% · medido en ${f0(num(a.independientes))} casos` : num(a.factor_primero ?? a.factor) === 0 ? 'sin ventaja: 50/50' : '');
      put('apr-br', pctTxt(sg), ns ? `${f0(ns)} veces que dio 58% o más` : 'casi nunca se anima');
      const b = document.getElementById('apr-ap');
      if (hab !== null) b.style.color = hab >= 0.5 ? 'var(--hero-up)' : hab <= -0.5 ? 'var(--hero-dn)' : null;
      const desde = new Date(num(a.desde)).toLocaleDateString('es-AR', { ...tz, day: '2-digit', month: '2-digit' });
      const su = num(a.sep_arriba), sd = num(a.sep_abajo), ms = num(a.margen_sep);
      const sepTxt = su === null || sd === null ? '' : ` Cuando le daba más chances arriba que lo normal, tocó arriba primero ${f0(su)}% de las veces; cuando le daba menos, ${f0(sd)}%${ms === null ? '' : ` (diferencia ${f0(su - sd)} puntos, ±${f0(ms)} de margen)`}.`;
      document.getElementById('apr-txt').textContent = `Repasó ${f0(num(a.repasadas))} predicciones desde el ${desde}. Hoy pesa más ${a.lider} (peso del modelo que aprende solo: ${f0(num(a.peso_modelo))}%; de lo normal: ${f0(num(a.peso_base))}%). ${a.confianza}.${sepTxt}`;
    }
    // curva: ventaja sobre lo normal en ventanas de 150 predicciones, a medida que repasaba
    const box = document.getElementById('apr-chart'); box.replaceChildren();
    const lg = document.getElementById('apr-legend'); lg.replaceChildren();
    const pts = pick(rows, 'aprendizaje_curva').filter((r) => r.plazo === S.plazo)
      .map((r) => ({ k: num(r.paso), a: num(r.aprendido), o: num(r.original) })).sort((p, q) => p.k - q.k);
    if (pts.length > 1) {
      const W = Math.max(260, box.clientWidth), H = 150, ml = 40, mr = 8, mt = 8, mb = 20;   // ml: que entre "+60%"
      const vals = pts.flatMap((p) => [p.a, p.o]).filter((v) => v !== null).concat([0]);
      const [lo, hi] = d3.extent(vals);
      const x = d3.scaleLinear(d3.extent(pts, (p) => p.k), [ml, W - mr]);
      const yy = d3.scaleLinear([Math.min(-1, Math.floor(lo - 0.5)), Math.max(1, Math.ceil(hi + 0.5))], [H - mb, mt]).nice();
      const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Ventaja sobre lo normal a medida que aprende');
      yy.ticks(4).forEach((v) => {
        svg.append('line').attr('class', 'ab-gl').attr('x1', ml).attr('x2', W - mr).attr('y1', yy(v)).attr('y2', yy(v)).style('stroke-dasharray', v === 0 ? '3 3' : null);
        svg.append('text').attr('x', ml - 4).attr('y', yy(v)).attr('dy', '.32em').attr('text-anchor', 'end').text(`${v > 0 ? '+' : ''}${v}%`);
      });
      svg.append('text').attr('x', ml).attr('y', H - 4).text('predicciones repasadas →');
      svg.append('text').attr('x', W - mr).attr('y', H - 4).attr('text-anchor', 'end').text(f0(pts[pts.length - 1].k));
      [['o', 'var(--color-fg-muted)', '4 3'], ['a', dash.colors[0], null]].forEach(([k, c, da]) => {
        svg.append('path').attr('d', d3.line().defined((p) => p[k] !== null).curve(d3.curveMonotoneX).x((p) => x(p.k)).y((p) => yy(p[k]))(pts))
          .style('fill', 'none').style('stroke', c).style('stroke-width', k === 'a' ? 2.2 : 1.6).style('stroke-dasharray', da).style('stroke-linecap', 'round');
      });
      const last = pts[pts.length - 1];
      if (last.a !== null) svg.append('circle').attr('cx', x(last.k)).attr('cy', yy(last.a)).attr('r', 3.5).style('fill', dash.colors[0]);
      box.title = 'Línea punteada: 0%, igual que lo normal. Ventaja sobre lo normal en ventanas de 150 predicciones, a medida que repasaba.';
      [[dash.colors[0], 'Equipo que aprende'], ['var(--color-fg-muted)', 'Método original']].forEach(([c, t]) => {
        const sp = el('span'); const i = el('i'); i.style.background = c; if (c === 'transparent') i.style.borderTop = '1.5px dashed var(--color-fg-muted)';
        sp.append(i, t); lg.append(sp);
      });
    }
    const tb = document.querySelector('#apr-tbl tbody'); tb.replaceChildren();
    all.forEach((r) => {
      const tr = el('tr'); if (r.plazo === S.plazo) tr.className = 'ab-sel';
      // quien pesa mas en el equipo, en corto
      const short = String(r.lider || '').replace('el modelo que aprende solo', 'pesa más: el modelo').replace('lo normal', 'pesa más: lo normal')
        .replace('casos parecidos por ', 'pesa más: ').replace(/precio vs /g, '').replace('movimiento del último día', 'mov.\u00a024\u00a0h').replace(/ y /, ', ');
      const c0 = el('td'); c0.append(el('span', '', r.plazo), el('small', '', num(r.repasadas) ? short : 'junta experiencia'));
      const hb = num(r.habilidad), ho = num(r.habilidad_original);
      const sg = (x) => (x === null ? '—' : `${x > 0 ? '+' : ''}${f1(x)}%`);
      const c1 = el('td', 'r', sg(hb));
      if (hb !== null) { c1.style.color = hb >= 0.5 ? 'var(--hero-up)' : hb <= -0.5 ? 'var(--hero-dn)' : null; c1.style.fontWeight = '600'; }
      const f = num(r.factor);
      tr.append(c0, c1, el('td', 'r', sg(ho)), el('td', 'r', f === 0 ? '50/50' : `×${ar.format(',.2f')(f)}`));
      tr.addEventListener('click', () => setPlazo(r.plazo));
      tb.append(tr);
    });
  }

  // ---------- grafico: el motor de TradingView (Lightweight Charts) con todas nuestras marcas encima ----------
  // El grafico se crea una vez y vive entre analisis: no pierde el zoom ni la posicion, y los ticks en vivo mueven
  // la ultima vela al instante. Arrastrar, pellizcar, estirar los ejes y cambiar el alto de los paneles los hace el motor.
  const LW = window.LightweightCharts;
  const TZ = -3 * 3600;                                    // Argentina (sin horario de verano): el eje muestra la hora de aca
  const T2 = (ms) => Math.round(ms / 1000) + TZ;
  const G = { chart: null };
  window.abGraf = G;                                       // para revisarlo desde la consola
  const cssv = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  function alpha(c, a) {
    if (!c) return `rgba(128,128,128,${a})`;
    if (c[0] === '#') {
      const h = c.length === 4 ? c.slice(1).split('').map((x) => x + x).join('') : c.slice(1, 7);
      return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
    }
    const m = c.match(/[\d.]+/g);
    return m && m.length >= 3 ? `rgba(${m[0]},${m[1]},${m[2]},${a})` : c;
  }
  // en modo linea la vela queda transparente (sigue ahi para la escala, los niveles y las etiquetas)
  const TRANSP = 'rgba(0,0,0,0)';
  const barra = (b) => (S.linea ? { ...b, color: TRANSP, wickColor: TRANSP, borderColor: TRANSP } : b);
  const mktCol = () => cssv(document.documentElement.dataset.mkt === 'down' ? '--color-bad' : document.documentElement.dataset.mkt === 'up' ? '--color-ok' : '--color-fg-muted');
  function pal() {
    const dark = oscuro();
    return { dark, up: cssv('--color-ok'), dn: cssv('--color-bad'), warn: cssv('--color-warn'), fg: cssv('--color-fg'), mute: cssv('--color-fg-muted'),
      panel: cssv('--color-panel'), line: cssv('--color-border-line'), grid: cssv('--cds-chart-grid'),
      c0: dash.colors[0], c1: dash.colors[1], c2: dash.colors[2], font: cssv('--font-anthropic-sans') || 'system-ui, sans-serif',
      lbl: dark ? '#2c2c31' : '#111111' };
  }
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const p2 = (v) => String(v).padStart(2, '0');
  function fmtSec(s) {
    const d = new Date(s * 1000), dd = `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}`;
    return ['1d', '1w', '1M'].includes(S.tf) ? `${DIAS[d.getUTCDay()]} ${dd}/${String(d.getUTCFullYear()).slice(2)}` : `${DIAS[d.getUTCDay()]} ${dd} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
  }
  // una capa de dibujo propia sobre el grafico (canvas, en pixeles de pantalla); opcionalmente con una etiqueta en el eje
  class Capa {
    constructor(fn, z, axis) {
      this.fn = fn; this.z = z; this.axis = axis || null;
      const self = this;
      this.views = [{ zOrder: () => self.z, renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        try { self.fn(context, mediaSize.width, mediaSize.height); } catch (e) { console.warn('capa', e); }
      }) }) }];
    }
    attached(p) { this.p = p; }
    detached() { this.p = null; }
    updateAllViews() {}
    paneViews() { return this.views; }
    priceAxisViews() { return this.axis ? [this.axis] : []; }
    update() { if (this.p) this.p.requestUpdate(); }
  }
  // coordenadas: x de cualquier hora (tambien del futuro, donde todavia no hay velas) e y de un precio
  const X = (t) => G.chart.timeScale().logicalToCoordinate((t - G.d.t0) / G.d.tfMs);
  const Y = (p, s = G.c) => (p === null || p === undefined ? null : s.priceToCoordinate(p));
  const dimA = (k) => (S.focus && !S.focus.has(k) ? 0.12 : 1);
  // ---------- Fibonacci: niveles, puntos y arrastre ----------
  // niveles: la lista de TradingView y los que estan activos (por defecto 0 a 1); se configuran con el boton "Niveles…"
  const NIV_TV = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.414, 1.618, 2, 2.618, 3, 3.618, 4.236, 4.618];
  let CFG = { niv: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1], izq: false, der: true };
  try { CFG = { ...CFG, ...(JSON.parse(localStorage.getItem('ab-fibcfg')) || {}) }; } catch (e) { /* sin almacenamiento */ }
  const guardarCfg = () => { try { localStorage.setItem('ab-fibcfg', JSON.stringify(CFG)); } catch (e) { /* sin almacenamiento */ } };
  // Fib tendencia: tres puntos (inicio del movimiento, fin del movimiento, fin de la correccion); precio = C + r·(B − A)
  let EXTU = {};
  try { EXTU = JSON.parse(localStorage.getItem('ab-ext')) || {}; } catch (e) { EXTU = {}; }
  const guardarExt = () => { try { localStorage.setItem('ab-ext', JSON.stringify(EXTU)); } catch (e) { /* sin almacenamiento */ } };
  let FIBU = {};                                           // los que ajustaste a mano, por activo: { BTC: { a: {t, p}, b: {t, p} } }
  try { FIBU = JSON.parse(localStorage.getItem('ab-fib')) || {}; } catch (e) { FIBU = {}; }
  const guardarFib = () => { try { localStorage.setItem('ab-fib', JSON.stringify(FIBU)); } catch (e) { /* sin almacenamiento */ } };
  const fibX = (pt) => X(pt.t);
  function fibNiveles(d) {
    const fb = d.fib; if (!fb) return [];
    return [...CFG.niv].sort((x, y) => x - y).map((f) => {
      const p = fb.b.p + (fb.a.p - fb.b.p) * f, r = fb.mano ? null : d.fibReb[f], pc = `${f === 0 || f === 1 ? f0(f * 100) : f1(f * 100)}%`;
      return { f, p, extremo: f === 0 || f === 1, fuerte: r !== null && r !== undefined && r >= 55,
        txt: d.fibNarrow ? `Fib ${pc} ${fp(p)}` : `Fib ${pc} · ${fp(p)}${r !== null && r !== undefined ? ` · rebotó ${f0(r)}%` : ''}` };
    });
  }
  function extNiveles(e) {
    return [...CFG.niv].sort((x, y) => x - y).map((r) => {
      const p = e.p3.p + r * (e.p2.p - e.p1.p), pc = `${r === 0 || r === 1 ? f0(r * 100) : f1(r * 100)}%`;
      return { r, p, txt: `Ext ${pc} · ${fp(p)}` };
    });
  }
  const extPrevia = (pts, cur) => { const v = cur && pts.length < 3 ? [...pts, cur] : [...pts]; return { p1: v[0], p2: v[1] || v[0], p3: v[2] || v[1] || v[0] }; };
  function fibPanel() {                                    // panel de niveles (casillas), una sola vez
    let p = document.getElementById('fibcfg-pan'); if (p) return p;
    p = document.createElement('div'); p.id = 'fibcfg-pan'; p.hidden = true;
    p.style.cssText = 'position:fixed;right:12px;top:96px;z-index:80;max-height:60vh;overflow:auto;padding:12px 14px;border-radius:14px;background:var(--panel);border:1px solid var(--line);font-size:12px;min-width:170px';
    const h = document.createElement('b'); h.textContent = 'Niveles de Fibonacci'; p.append(h);
    const cajas = NIV_TV.map((v) => {
      const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = CFG.niv.includes(v);
      c.addEventListener('change', () => { CFG.niv = NIV_TV.filter((q, i) => cajas[i].checked); guardarCfg(); if (S.rows) drawChart(S.rows, S.sum); });
      l.append(c, ` ${v === 0 || v === 1 ? f0(v * 100) : f1(v * 100)}%`); p.append(l); return c;
    });
    [['izq', 'Extender a la izquierda'], ['der', 'Extender a la derecha']].forEach(([k, t]) => {
      const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!CFG[k];
      c.addEventListener('change', () => { CFG[k] = c.checked; guardarCfg(); if (S.rows) drawChart(S.rows, S.sum); });
      l.append(c, ` ${t}`); p.append(l);
    });
    document.body.append(p); return p;
  }
  // que parte del fib hay bajo el puntero: un punto ('a' inicio, 'b' fin), la diagonal ('cuerpo') o nada
  function fibHit(x, y, tol) {
    const fb = G.d && G.d.fib; if (!fb) return null;
    const ax = fibX(fb.a), ay = Y(fb.a.p), bx = fibX(fb.b), by = Y(fb.b.p);
    if (ay === null || by === null) return null;
    if (Math.hypot(x - ax, y - ay) <= tol) return 'a';
    if (Math.hypot(x - bx, y - by) <= tol) return 'b';
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2, u = L2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2)) : 0;
    return Math.hypot(x - (ax + u * (bx - ax)), y - (ay + u * (by - ay))) <= tol * 0.6 ? 'cuerpo' : null;
  }
  // arrastrar un punto lo mueve (pegado a la vela; con el Iman, a su apertura, maximo, minimo o cierre); arrastrar la
  // diagonal mueve todo. Se toma antes que el motor del grafico (asi no mueve la vista) y antes que Medir
  function fibInput(box) {
    if (box.abFib) return;
    box.abFib = true;
    const cfgBtn = document.getElementById('fibcfg-btn'); if (cfgBtn) cfgBtn.addEventListener('click', () => { const p = fibPanel(); p.hidden = !p.hidden; });
    let drag = null;
    const local = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const enPanel = (x, y) => { try { const ps = G.chart.paneSize(0); return x >= 0 && x <= ps.width && y >= 0 && y <= ps.height; } catch (err) { return false; } };
    const tol = (e) => (e.pointerType === 'mouse' ? 9 : 22);
    const punto = (x, y, e) => {
      const d = G.d, l = G.chart.timeScale().coordinateToLogical(x), p = G.c.coordinateToPrice(y);
      if (l === null || p === null) return null;
      const k = Math.round(l), b = k >= 0 && k < d.all.length ? d.all[k] : null;
      const pp = b && S.iman !== (e.ctrlKey || e.metaKey) ? [b.o, b.h, b.l, b.c].reduce((m, v) => (Math.abs(Y(v) - y) < Math.abs(Y(m) - y) ? v : m)) : p;
      return { t: d.t0 + k * d.tfMs, p: pp };
    };
    box.addEventListener('pointerdown', (e) => {
      if (!G.chart || !G.d || e.button !== 0 || e.target.tagName !== 'CANVAS' || S.medir || (e.shiftKey && e.pointerType === 'mouse') || (e.target.closest && e.target.closest('.ab-dib-bar'))) return;
      const [x, y] = local(e); if (!enPanel(x, y)) return;
      if (S.layers.fibext) {                               // Fib tendencia: tres clics (inicio, fin del movimiento, fin de la correccion)
        const pt = punto(x, y, e); if (!pt) return;
        e.preventDefault(); e.stopImmediatePropagation();
        G.extPts = [...(G.extPts && G.extM === MON() ? G.extPts : []), pt]; G.extM = MON();
        if (G.extPts.length === 3) { EXTU[MON()] = { p1: G.extPts[0], p2: G.extPts[1], p3: G.extPts[2] }; guardarExt(); G.extPts = null; S.layers.fibext = false; syncLayers(); }
        if (S.rows) drawChart(S.rows, S.sum); return;
      }
      const ex = EXTU[MON()];                              // seleccionar el Fib tendencia tocando una de sus puntas
      G.extSel = !!ex && [ex.p1, ex.p2, ex.p3].some((q) => Math.hypot(x - fibX(q), y - Y(q.p)) <= tol(e));
      if (G.extSel) { G.fibSel = false; G.over.update(); return; }
      if (G.fibPend && G.fibPend.m === MON()) {            // segundo clic: cierra el tramo que abrio el primero
        const pt = punto(x, y, e), a = G.fibPend.a; if (!pt) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (a.t === pt.t && a.p === pt.p) return;
        G.fibPend = null; FIBU[MON()] = { a, b: pt }; guardarFib(); S.layers.fib = false; syncLayers(); drawChart(S.rows, S.sum); return;
      }
      const k = G.d.fib ? fibHit(x, y, tol(e)) : null;
      if (!k) {
        G.fibSel = false;
        if (!S.layers.fib || G.d.fib) { G.over.update(); return; }   // sin la herramienta Fibonacci activa, o con un dibujo ya puesto: el clic no dibuja
        const pt = punto(x, y, e); if (!pt) return;
        G.d.fib = { a: pt, b: { ...pt }, mano: true }; G.d.fibs = fibNiveles(G.d);
        drag = { k: 'nuevo' }; G.fibDrag = 'b';
        e.preventDefault(); e.stopImmediatePropagation(); G.over.update();
        return;
      }
      const fb = G.d.fib;
      drag = { k, a0: { ...fb.a }, b0: { ...fb.b }, l0: G.chart.timeScale().coordinateToLogical(x), p0: G.c.coordinateToPrice(y) };
      G.fibDrag = k; G.fibSel = true; e.preventDefault(); e.stopImmediatePropagation(); G.over.update();
    }, { capture: true });
    // el motor escucha mousedown y touchstart: mientras se arrastra el fib no les llegan (ni se mueve la pagina)
    const bloquear = (e) => { if (drag) { e.preventDefault(); e.stopImmediatePropagation(); } };
    ['mousedown', 'touchstart', 'touchmove'].forEach((ev) => box.addEventListener(ev, bloquear, { capture: true, passive: false }));
    window.addEventListener('pointermove', (e) => {
      if (!G.chart || !G.d || !G.d.fib) return;
      const [x, y] = local(e);
      if (!drag && G.fibPend) {                            // con el primer clic dado: el fin sigue al puntero
        const pt = punto(x, y, e); if (pt && G.d.fib) { G.d.fib.b = pt; G.d.fibs = fibNiveles(G.d); G.over.update(); }
        return;
      }
      if (!drag) {                                         // con el mouse: el cursor avisa que se puede arrastrar
        if (e.pointerType !== 'mouse') return;
        const k = enPanel(x, y) ? fibHit(x, y, 9) : null;
        if (k !== (G.fibHover || null)) { G.fibHover = k; box.style.cursor = k ? (k === 'cuerpo' ? 'move' : 'grab') : ''; G.over.update(); }
        return;
      }
      const fb = G.d.fib;
      if (drag.k === 'nuevo') {                            // tramo nuevo: el punto de inicio queda fijo y el fin sigue al puntero
        const pt = punto(x, y, e); if (!pt) return;
        fb.b = pt; G.d.fibs = fibNiveles(G.d); G.under.update(); G.over.update();
        return;
      }
      if (drag.k === 'cuerpo') {
        const l = G.chart.timeScale().coordinateToLogical(x), p = G.c.coordinateToPrice(y);
        if (l === null || p === null || drag.l0 === null || drag.p0 === null) return;
        const dt = Math.round(l - drag.l0) * G.d.tfMs, dp = p - drag.p0;
        fb.a = { t: drag.a0.t + dt, p: drag.a0.p + dp }; fb.b = { t: drag.b0.t + dt, p: drag.b0.p + dp };
      } else { const pt = punto(x, y, e); if (!pt) return; fb[drag.k] = pt; }
      fb.mano = true; G.d.fibs = fibNiveles(G.d);
      G.under.update(); G.over.update();
    });
    const soltar = () => {
      if (!drag) return;
      const nuevo = drag.k === 'nuevo';
      drag = null; G.fibDrag = null;
      const fb = G.d && G.d.fib, igual = fb && fb.a.t === fb.b.t && fb.a.p === fb.b.p;
      if (nuevo && igual) G.fibPend = { a: { ...fb.a }, m: MON() };    // fue un clic: el segundo define el fin
      else if (fb && fb.mano) { FIBU[MON()] = { a: fb.a, b: fb.b }; guardarFib(); if (nuevo) { S.layers.fib = false; syncLayers(); } }
      if (S.rows) drawChart(S.rows, S.sum);               // la leyenda pasa a "ajustado a mano"
    };
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
    window.addEventListener('pointermove', (e) => {        // Fib tendencia: el ultimo punto sigue al puntero mientras se arma
      if (!G.extPts || !G.extPts.length || !G.chart || !G.d) return;
      const [x, y] = local(e), pt = enPanel(x, y) ? punto(x, y, e) : null; if (!pt) return;
      G.extCur = pt; G.d.ext = extPrevia(G.extPts, pt); G.d.extL = extNiveles(G.d.ext); G.under.update(); G.over.update();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && (G.fibPend || S.layers.fib || S.layers.fibext)) { G.fibPend = null; G.extPts = null; S.layers.fib = false; S.layers.fibext = false; syncLayers(); if (S.rows) drawChart(S.rows, S.sum); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && G.extSel && EXTU[MON()] && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
        G.extSel = false; delete EXTU[MON()]; guardarExt(); if (S.rows) drawChart(S.rows, S.sum);
      }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && G.fibSel && G.d && G.d.fib && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
        G.fibSel = false; G.fibPend = null; delete FIBU[MON()]; guardarFib(); if (S.rows) drawChart(S.rows, S.sum);
      }
    });
  }
  function pillC(ctx, x, y, text, col, solid, anchor, w) {
    ctx.font = `600 10.5px ${G.P.font}`;
    const tw = ctx.measureText(text).width + 14;
    let x0 = anchor === 'end' ? x - tw : anchor === 'middle' ? x - tw / 2 : x;
    x0 = Math.max(2, Math.min(x0, w - tw - 2));
    ctx.beginPath(); ctx.roundRect(x0, y - 9, tw, 18, 9);
    ctx.fillStyle = alpha(col, solid ? 0.22 : 0.12); ctx.fill();
    ctx.setLineDash(solid ? [] : [3, 2]); ctx.strokeStyle = alpha(col, solid ? 0.9 : 0.6); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = col; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(text, x0 + 7, y + 0.5);
  }
  const colOf = (s) => (s === 'alcista' ? G.P.up : s === 'bajista' ? G.P.dn : G.P.warn);

  // pronostico del plazo: franja tenue entre A y B desde ahora hasta la hora del plazo, y la mediana (el precio mas probable) a puntos.
  function dibPronostico(ctx, w, h) {
    const d = G.d, pr = d && d.pron, P = G.P; if (!pr) return;
    const half = (X(d.lastT + d.tfMs) - X(d.lastT)) / 2 || 3;
    const xs = X(d.lastT) + half, xe = X(pr.t) - half, yt = Y(pr.hi), yb = Y(pr.lo);
    if (xs === null || xe === null || yt === null || yb === null || xs >= w) return;
    const x1 = Math.min(Math.max(xe, xs + 6), w - 1), y0 = Math.min(yt, yb), y1 = Math.max(yt, yb);
    ctx.save(); ctx.globalAlpha = dimA('pron');
    ctx.fillStyle = alpha(P.fg, 0.1); ctx.fillRect(xs, y0, x1 - xs, Math.max(2, y1 - y0));
    ctx.fillStyle = alpha(P.fg, 0.28); ctx.fillRect(xs, y0, x1 - xs, 1); ctx.fillRect(xs, y1, x1 - xs, 1); ctx.fillRect(x1 - 1, y0, 1, y1 - y0 + 1);
    const ym = pr.med !== null ? Y(pr.med) : null;
    if (ym !== null) {
      ctx.setLineDash([3, 3]); ctx.lineWidth = 1.5; ctx.strokeStyle = alpha(P.fg, 0.75);
      ctx.beginPath(); ctx.moveTo(xs, Math.round(ym) + 0.5); ctx.lineTo(x1, Math.round(ym) + 0.5); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  // el rotulo va en la capa de arriba: las lineas de precio (VAL, POC...) no lo cruzan
  function dibPronosticoRotulo(ctx, w, h) {
    const d = G.d, pr = d && d.pron, P = G.P; if (!pr) return;
    const half = (X(d.lastT + d.tfMs) - X(d.lastT)) / 2 || 3;
    const xs = X(d.lastT) + half, xe = X(pr.t) - half, yt = Y(pr.hi), yb = Y(pr.lo);
    if (xs === null || xe === null || yt === null || yb === null || xs >= w) return;
    const x1 = Math.min(Math.max(xe, xs + 6), w - 1), y0 = Math.min(yt, yb), y1 = Math.max(yt, yb);
    const ym = pr.med !== null ? Y(pr.med) : null;
    ctx.save(); ctx.globalAlpha = dimA('pron');
    // rotulo en una pastilla con fondo (el perfil de volumen puede quedar atras): a la derecha de la franja; si no entra, adentro
    ctx.font = `600 10px ${P.font}`;
    const l1 = pr.txt, l2 = ym !== null ? `estimación ${fp(pr.med)}` : '';
    const w1 = ctx.measureText(l1).width; ctx.font = `500 10px ${P.font}`;
    const tw = Math.max(w1, l2 ? ctx.measureText(l2).width : 0), bw = tw + 12, bh = l2 ? 30 : 18;
    const fuera = x1 + 4 + bw < w - 2, bx = fuera ? x1 + 4 : Math.max(2, Math.min(xs, w - bw - 2));
    // la pastilla se corre para no taparse con las etiquetas de las lineas de precio (soporte, VAH, precio actual y su cuenta regresiva)
    const ocup = G.plines.map((pl) => Y(pl.options().price)).filter((y) => y !== null).map((y) => [y - 11, y + 11]);
    const yp = Y(d.price); if (yp !== null) ocup.push([yp - 12, yp + 34]);
    const libre = (t) => ocup.every(([a, b]) => t + bh <= a || t >= b), tope = h - bh - 34;
    let by = Math.max(4, Math.min(tope, (y0 + y1) / 2 - bh / 2));
    for (let k = 1; k < 12 && !libre(by); k++) { const c = [by + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 8, by]; const t = Math.max(4, Math.min(tope, c[0])); if (libre(t)) { by = t; break; } }
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 6); ctx.fillStyle = alpha(P.panel, 0.9); ctx.fill();
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.font = `600 10px ${P.font}`; ctx.fillStyle = alpha(P.fg, 0.9); ctx.fillText(l1, bx + 6, by + (l2 ? 9 : 9.5));
    if (l2) { ctx.font = `500 10px ${P.font}`; ctx.fillStyle = alpha(P.fg, 0.65); ctx.fillText(l2, bx + 6, by + 22); }
    ctx.restore();
  }

  // debajo de las velas: zona del futuro, hora del plazo, Bollinger, FVG y el cono de lo que suele pasar
  function drawUnder(ctx, w, h) {
    const d = G.d, P = G.P, L = S.layers;
    if (!d) return;
    if (d.ext && d.extL.length) {                          // Fib tendencia: la linea A-B-C y los niveles desde C
      const e = d.ext, xs = [fibX(e.p1), fibX(e.p2), fibX(e.p3)], ys = [Y(e.p1.p), Y(e.p2.p), Y(e.p3.p)], col = P.c2 || P.mute;
      ctx.save(); ctx.globalAlpha = dimA('fib'); ctx.lineWidth = 1;
      if (ys.every((y) => y !== null)) { ctx.setLineDash([5, 4]); ctx.strokeStyle = alpha(col, 0.5); ctx.beginPath(); ctx.moveTo(xs[0], ys[0]); ctx.lineTo(xs[1], ys[1]); ctx.lineTo(xs[2], ys[2]); ctx.stroke(); }
      ctx.setLineDash([2, 4]); ctx.font = `500 10px ${P.font}`; ctx.textBaseline = 'bottom';
      const xa = Math.min(xs[0], xs[2]), xb = Math.max(xs[0], xs[2]);
      d.extL.forEach((n) => {
        const y = Y(n.p); if (y === null || y < 0 || y > h) return;
        const x0 = CFG.izq ? 0 : xa, x1 = CFG.der ? w : xb;
        ctx.strokeStyle = alpha(col, n.r === 0 || n.r === 1 ? 0.6 : 0.4); ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(x1, Math.round(y) + 0.5); ctx.stroke();
        ctx.fillStyle = alpha(col, 0.95); ctx.fillText(n.txt, x0 + 4, y - 2);
      });
      ctx.setLineDash([]); [[xs[0], ys[0]], [xs[1], ys[1]], [xs[2], ys[2]]].forEach(([x, y]) => { if (y === null) return; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = P.panel; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke(); });
      ctx.restore();
    }
    if (d.fib && d.fibs.length) {
      const x0 = Math.max(0, Math.min(fibX(d.fib.a), fibX(d.fib.b)));
      ctx.save(); ctx.globalAlpha = dimA('fib'); ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
      if (x0 < w) d.fibs.forEach((f) => {
        const y = Y(f.p); if (y === null || y < 0 || y > h) return;
        ctx.strokeStyle = alpha(P.c2 || P.mute, f.extremo ? 0.6 : f.fuerte ? 0.55 : 0.32);
        ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); ctx.stroke();
      });
      const ya = Y(d.fib.a.p), yb = Y(d.fib.b.p);           // la diagonal del inicio al fin
      if (ya !== null && yb !== null) { ctx.setLineDash([5, 4]); ctx.strokeStyle = alpha(P.c2 || P.mute, 0.5); ctx.beginPath(); ctx.moveTo(fibX(d.fib.a), ya); ctx.lineTo(fibX(d.fib.b), yb); ctx.stroke(); }
      ctx.restore();
    }
    const half = (X(d.lastT + d.tfMs) - X(d.lastT)) / 2 || 3;
    if (L.libro) { ctx.save(); ctx.globalAlpha = dimA('libro'); dibLibro(ctx, w, h, d.all, d.tfMs, X, Y, half); ctx.restore(); }
    if (L.bb && d.bb.length > 1) {
      ctx.globalAlpha = dimA('bb'); ctx.beginPath();
      d.bb.forEach((b, i) => { const x = X(b.t), y = Y(b.u); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      for (let i = d.bb.length - 1; i >= 0; i--) ctx.lineTo(X(d.bb[i].t), Y(d.bb[i].l));
      ctx.closePath(); ctx.fillStyle = alpha(P.fg, 0.035); ctx.fill(); ctx.globalAlpha = 1;
    }
    if (L.fvg) d.fvgs.forEach((z) => {
      const x0 = X(z.t) - half, yt = Y(z.hi), yb = Y(z.lo);
      if (x0 === null || yt === null || yb === null || x0 > w) return;
      ctx.globalAlpha = dimA('fvg');
      ctx.fillStyle = alpha(z.up ? P.up : P.dn, 0.09); ctx.fillRect(x0, yt, w - x0, Math.max(2, yb - yt));
      ctx.fillStyle = alpha(z.up ? P.up : P.dn, 0.5); ctx.fillRect(x0, yt, 1.5, Math.max(2, yb - yt));
      ctx.globalAlpha = 1;
    });
    if (d.futN) {
      const xf = X(d.lastT) + half;
      if (xf < w) {
        ctx.globalAlpha = dimA('futuro');
        const g = ctx.createLinearGradient(xf, 0, w, 0); g.addColorStop(0, alpha(P.fg, 0.05)); g.addColorStop(1, alpha(P.fg, 0.012));
        ctx.fillStyle = g; ctx.fillRect(xf, 0, w - xf, h);
        ctx.fillStyle = alpha(P.fg, 0.14); ctx.fillRect(xf, 0, 1, h);
        ctx.font = `600 10px ${P.font}`;
        const txt = [`Futuro posible · ${SCEN_TXT[S.scen]}`, 'Futuro posible', 'Futuro'].find((s) => xf + ctx.measureText(s).width + 22 < w);
        if (txt) {
          const tw = ctx.measureText(txt).width + 14;
          // abajo, sobre el volumen: arriba esta la leyenda de la vela
          ctx.beginPath(); ctx.roundRect(xf + 6, h - 24, tw, 18, 9); ctx.fillStyle = alpha(P.fg, 0.08); ctx.fill();
          ctx.fillStyle = P.mute; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(txt.toUpperCase(), xf + 13, h - 14.5);
        }
        if (d.pz) {
          const xx = X(d.pz.t) - half;
          if (xx > xf && xx < w) {
            ctx.setLineDash([2, 4]); ctx.strokeStyle = alpha(P.fg, 0.45); ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(xx, 0); ctx.lineTo(xx, h - 30); ctx.stroke(); ctx.setLineDash([]);
            ctx.font = `600 10px ${P.font}`; ctx.fillStyle = P.mute; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
            ctx.fillText(d.pz.txt.toUpperCase(), xx - 4, h - 32);
          }
        }
        // el cono: donde termino el 80% de los casos parecidos, y la linea del medio
        if (d.cone.length) {
          const pts = [{ t: d.lastT, lo: d.lastC, hi: d.lastC, mid: d.lastC }].concat(d.cone);
          const g2 = ctx.createLinearGradient(xf, 0, w, 0); g2.addColorStop(0, alpha(P.fg, 0.16)); g2.addColorStop(1, alpha(P.fg, 0.05));
          ctx.beginPath();
          pts.forEach((c, i) => { const x = X(c.t), y = Y(c.hi); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
          for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(X(pts[i].t), Y(pts[i].lo));
          ctx.closePath(); ctx.fillStyle = g2; ctx.fill();
          ctx.setLineDash([4, 4]); ctx.strokeStyle = alpha(P.fg, 0.45); ctx.lineWidth = 1.2; ctx.beginPath();
          pts.forEach((c, i) => { const x = X(c.t), y = Y(c.mid); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
          ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.globalAlpha = 1;
      }
    }
    if (!d.ruta) dibPronostico(ctx, w, h);
    if (L.ict) { ctx.save(); ctx.globalAlpha = dimA('ict'); dibIct(ctx, w, h, d.icts, X, Y, P, half, d.narrow); ctx.restore(); }
    if (L.vp) { ctx.save(); ctx.globalAlpha = dimA('vp'); dibPerfil(ctx, w, h, perfilVisible(G.chart, d.all), Y, P, d.narrow, G.plines); ctx.restore(); }
  }

  // encima de las velas: figuras, divergencias, ondas de Elliott y el mapa de liquidaciones al costado
  function drawOver(ctx, w, h) {
    const d = G.d, P = G.P, L = S.layers;
    if (!d) return;
    const narrow = w < 480;
    if (d.fib && d.fibs.length) {
      const col = P.c2 || P.mute, xl = Math.max(6, Math.min(fibX(d.fib.a), fibX(d.fib.b)) + 4);
      ctx.save(); ctx.globalAlpha = dimA('fib'); ctx.font = `500 10px ${P.font}`; ctx.textBaseline = 'bottom';
      const lh = G.leg ? G.leg.offsetTop + G.leg.offsetHeight + 2 : 0, lw = G.leg ? G.leg.offsetLeft + G.leg.offsetWidth : 0;
      if (xl < w - 40) d.fibs.forEach((f) => {
        const y = Y(f.p); if (y === null || y < 14 || y > h) return;
        if (y - 13 < lh && xl < lw) return;                  // debajo de la leyenda no se leia (la linea queda igual)
        const tw = ctx.measureText(f.txt).width;
        ctx.fillStyle = alpha(P.panel, 0.7); ctx.fillRect(xl - 3, y - 13, tw + 6, 12);          // fondo suave para leerlo sobre las velas
        ctx.fillStyle = alpha(col, f.extremo || f.fuerte ? 1 : 0.9); ctx.fillText(f.txt, xl, y - 2);
      });
      ['a', 'b'].forEach((k) => {                            // los dos puntos: se arrastran (como en TradingView)
        const x = fibX(d.fib[k]), y = Y(d.fib[k].p); if (y === null || x < -10 || x > w + 10 || y < -10 || y > h + 10) return;
        const r = G.fibDrag === k || G.fibHover === k || G.fibSel ? 6.5 : 4.5;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = P.panel; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke();
      });
      ctx.restore();
    }
    const usados = [];      // alturas de los nombres de figuras ya puestos: si dos caen juntos (p. ej. pegados al borde), el otro baja
    if (L.patrones) {
      d.figs.forEach((p) => {
        const col = colOf(p.sesgo), conf = p.estado === 'confirmado', key = `pat-grafico-${p.nombre}`;
        ctx.globalAlpha = dimA(key);
        let label = null;
        [1, 2].forEach((k) => {
          const t0 = num(p[`l${k}_t`]); if (t0 === null) return;
          const p0 = num(p[`l${k}_p`]), mm = num(p[`l${k}_m`]), val = (t) => p0 + mm * (t - t0);
          const ta = Math.max(t0, d.firstT), te = d.endT;
          ctx.setLineDash(conf ? [] : [6, 4]); ctx.strokeStyle = col; ctx.lineWidth = conf ? 2 : 1.4;
          ctx.beginPath(); ctx.moveTo(X(ta), Y(val(ta))); ctx.lineTo(X(te), Y(val(te))); ctx.stroke(); ctx.setLineDash([]);
          const name = p[`l${k}_nombre`] || '', now = val(d.lastT), yn = Y(now);
          const when = name === 'Cuello' && !conf ? (p.sesgo === 'alcista' ? ' · se confirma si lo supera' : ' · se confirma si lo pierde') : '';
          if (!narrow && yn !== null && yn > 10 && yn < h - 10) pillC(ctx, X(d.lastT) - 10, yn + (name === 'Piso' || yn < 56 ? 14 : -14), /* pegado arriba: debajo de la linea, sin meterse bajo la leyenda */ `${name} ${f0(now)}${when}`, col, false, 'end', w);
          if (!label) label = { x: X(ta) + 4, y: Y(val(ta)) + (name === 'Piso' ? 16 : -16) };
        });
        let first = null;
        [1, 2, 3, 4, 5].forEach((k) => {
          const t0 = num(p[`pt${k}_t`]); if (t0 === null) return;
          const b = d.byT.get(t0); if (!b) return;
          const pv = num(p[`pt${k}_p`]), below = Math.abs(pv - b.l) < Math.abs(pv - b.h), x = X(t0), y = Y(pv);
          ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = P.panel; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
          ctx.font = `600 10.5px ${P.font}`; ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(p[`pt${k}_nombre`] || '', x, y + (below ? 15 : -13));
          if (!first) first = { x, y: y + (below ? 32 : -30) };
        });
        const head = first || label;
        const pn = narrow && p.nombre.length > 22 ? `${p.nombre.slice(0, 21).trim()}…` : p.nombre;
        if (head) {
          let y = Math.max(narrow ? 66 : 50, Math.min(h - 12, head.y));
          while (usados.some((u) => Math.abs(u - y) < 20) && y < h - 12) y += 20;
          usados.push(y);
          pillC(ctx, head.x, y, conf ? `✓ ${pn}` : `Posible ${pn.slice(0, 1).toLowerCase()}${pn.slice(1)}`, col, conf, first ? 'middle' : 'start', w);
        }
        ctx.globalAlpha = 1;
      });
      d.divs.forEach((v) => {
        const col = v.tipo === 'alcista' ? P.up : P.dn, off = v.tipo === 'bajista' ? -9 : 9;
        const x1 = X(v.t1), y1 = Y(v.p1), x2 = X(v.t2), y2 = Y(v.p2);
        if (y1 === null || y2 === null) return;
        ctx.globalAlpha = dimA(v.key);
        ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x1, y1 + off); ctx.lineTo(x2, y2 + off); ctx.stroke();
        [[x1, y1], [x2, y2]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y + off, 3, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); });
        pillC(ctx, (x1 + x2) / 2, (y1 + y2) / 2 + off + (v.tipo === 'bajista' ? -14 : 14), narrow ? `Div. ${v.tipo}` : `Div. ${v.tipo} · ${v.names.join(' + ')}`, col, true, 'middle', w);
        ctx.globalAlpha = 1;
      });
    }
    if (L.ondas && d.giros.length) {
      ctx.globalAlpha = dimA('ondas');
      ctx.setLineDash([1, 4]); ctx.lineCap = 'round'; ctx.strokeStyle = alpha(P.fg, 0.4); ctx.lineWidth = 1.2; ctx.beginPath();
      d.giros.forEach((g, i) => { const x = X(g.t), y = Y(g.p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke(); ctx.setLineDash([]);
      const circle = (x, y, txt, dashed) => {
        ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI * 2); ctx.fillStyle = P.panel; ctx.fill();
        ctx.setLineDash(dashed ? [2.5, 2] : []); ctx.strokeStyle = alpha(P.fg, 0.6); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
        ctx.font = `700 9px ${P.font}`; ctx.fillStyle = P.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 0.5);
      };
      const lastG = d.giros[d.giros.length - 1];
      d.giros.filter((g) => g.w).forEach((g) => circle(X(g.t), Math.max(12, Math.min(h - 12, Y(g.p) + (g.alto ? -13 : 13))), g.w, d.ondaCur && g === lastG && g.w === d.ondaCur));
      if (d.ondaCur && lastG && lastG.w && lastG.w !== d.ondaCur && d.live) {
        const x1 = X(d.lastT + Math.min(Math.max(d.futN, 3), 8) * d.tfMs), y1 = d.ondaObj === null ? Y(d.price) : Math.max(12, Math.min(h - 12, Y(d.ondaObj)));
        ctx.setLineDash([4, 4]); ctx.strokeStyle = alpha(P.fg, 0.5); ctx.lineWidth = 1.2; ctx.beginPath();
        ctx.moveTo(X(lastG.t), Y(lastG.p)); ctx.lineTo(X(d.lastT), Y(d.price)); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
        circle(x1, y1, d.ondaCur, true);
      }
      ctx.globalAlpha = 1;
    }
    // liquidaciones: barras horizontales pegadas al eje de precios (rojas: longs que se liquidan si baja; verdes: shorts si sube)
    G.liqW = 0;
    if (L.liq && d.liq.length) {
      const lw = Math.min(narrow ? 46 : 80, w * 0.13), inR = d.liq.map((r) => ({ ...r, y: Y(r.p) })).filter((r) => r.y !== null && r.y > 0 && r.y < h);
      const mx = Math.max(1, ...inR.map((r) => Math.max(r.l, r.s)));
      const bh = Math.max(2, Math.abs(Y(d.price) - Y(d.price * 1.0025)) - 1);
      G.liqW = lw;
      ctx.globalAlpha = dimA('liq');
      inR.forEach((r) => [[r.l, P.dn], [r.s, P.up]].forEach(([v, c]) => {
        if (!(v > 0)) return;
        const bw = Math.max(3, Math.sqrt(v / mx) * (lw - 6));
        ctx.fillStyle = alpha(c, 0.12 + 0.55 * v / mx); ctx.fillRect(w - bw, r.y - bh / 2, bw, bh);
      }));
      ctx.font = `600 9.5px ${P.font}`; ctx.fillStyle = P.mute; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.fillText('LIQUID.', w - 3, narrow ? 54 : 40);
      ctx.globalAlpha = 1;
    }
    if (d.ruta) dibCasos(ctx,w,h,d,P); else dibPronosticoRotulo(ctx, w, h);
    if (G.med) drawMed(ctx, w, h);
  }

  // la regla: caja entre los dos puntos, flecha y cuanto cambio (%, precio, velas y tiempo)
  function drawMed(ctx, w, h) {
    const m = G.med, ts = G.chart.timeScale(), P = G.P;
    const x1 = ts.logicalToCoordinate(m.a.l), x2 = ts.logicalToCoordinate(m.b.l), y1 = Y(m.a.p), y2 = Y(m.b.p);
    if ([x1, x2, y1, y2].some((v) => v === null)) return;
    const ch = (m.b.p / m.a.p - 1) * 100, col = ch >= 0 ? P.up : P.dn, n = Math.round(m.b.l - m.a.l);
    ctx.fillStyle = alpha(col, 0.13); ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath(); ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 8 * Math.cos(ang - 0.45), y2 - 8 * Math.sin(ang - 0.45)); ctx.lineTo(x2 - 8 * Math.cos(ang + 0.45), y2 - 8 * Math.sin(ang + 0.45));
    ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    [[m.a, x1, y1], [m.b, x2, y2]].forEach(([q, x, y]) => {
      if (!q.iman) return;
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = P.panel; ctx.lineWidth = 2; ctx.stroke();
    });
    const mins = Math.abs(n) * TF_MIN[S.tf];
    const txt = `${sg(ch)} · ${m.b.p >= m.a.p ? '+' : '−'}${fp(Math.abs(m.b.p - m.a.p))} · ${Math.abs(n)} velas${mins ? ` · ${dur(mins)}` : ''}`;
    pillC(ctx, x2, Math.max(14, Math.min(h - 14, y2 + (y2 < y1 ? -16 : 16))), txt, col, true, 'middle', w);
  }

  // en los paneles de RSI y MACD: la franja 30-70 y las divergencias marcadas tambien en el indicador
  function drawOsc(name, s) {
    return (ctx, w) => {
      const d = G.d, P = G.P; if (!d) return;
      if (name === 'RSI') {
        const a = Y(70, s), b = Y(30, s);
        if (a !== null && b !== null) { ctx.fillStyle = alpha(P.c2, 0.06); ctx.fillRect(0, a, w, b - a); }
      }
      if (!S.layers.patrones) return;
      d.divs.forEach((v) => {
        const z = v.ind[name]; if (!z) return;
        const col = v.tipo === 'alcista' ? P.up : P.dn, x1 = X(z.t1), x2 = X(z.t2), y1 = Y(z.v1, s), y2 = Y(z.v2, s);
        if (y1 === null || y2 === null) return;
        ctx.globalAlpha = dimA(v.key); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        [[x1, y1], [x2, y2]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); });
        ctx.globalAlpha = 1;
      });
    };
  }

  // con el dedo, el motor no estira el eje de precios: arrastrar arriba/abajo sobre el eje lo comprime o lo estira
  // (como en TradingView) y un doble toque lo vuelve a ajustar solo. Vale para el precio y para RSI y MACD.
  function axisTouch(box) {
    if (box.abAxisTouch) return;                       // el contenedor queda; el grafico se rehace adentro
    box.abAxisTouch = true;
    let t = null, lastTap = 0;
    const paneAt = (y) => {
      let top = 0;
      const n = G.chart.panes().length;
      for (let k = 0; k < n; k++) { const h = G.chart.paneSize(k).height; if (y < top + h) return k; top += h + 1; }
      return -1;
    };
    box.addEventListener('touchstart', (e) => {
      if (!G.chart || e.touches.length !== 1) { t = null; return; }
      const r = box.getBoundingClientRect(), x = e.touches[0].clientX - r.left, y = e.touches[0].clientY - r.top;
      if (x < G.chart.paneSize(0).width) { t = null; return; }
      const k = paneAt(y); if (k < 0) { t = null; return; }
      const ps = G.chart.panes()[k].priceScale('right'), vr = ps.getVisibleRange();
      if (!vr) { t = null; return; }
      const now = Date.now();
      if (now - lastTap < 320) { ps.setAutoScale(true); t = null; lastTap = 0; e.preventDefault(); return; }
      lastTap = now;
      t = { y: e.touches[0].clientY, ps, from: vr.from, to: vr.to };
      e.preventDefault();
    }, { passive: false, capture: true });
    box.addEventListener('touchmove', (e) => {
      if (!t) return;
      e.preventDefault(); e.stopPropagation();
      const f = Math.exp((e.touches[0].clientY - t.y) * 0.006), mid = (t.from + t.to) / 2, half = (t.to - t.from) / 2 * f;
      t.ps.setVisibleRange({ from: mid - half, to: mid + half });
    }, { passive: false, capture: true });
    const end = () => { t = null; };
    box.addEventListener('touchend', end, { capture: true });
    box.addEventListener('touchcancel', end, { capture: true });
  }

  // la regla: el arrastre se toma antes que el motor del grafico (asi no mueve la vista) y solo en el panel del precio
  function medirInput(box) {
    if (box.abMedir) return;                           // el contenedor queda; el grafico se rehace adentro
    box.abMedir = true;
    box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') G.hoverBox = true; });
    box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') G.hoverBox = false; });
    let on = false, tapada = false;
    const punto = (e) => {
      const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      try {
        const ps = G.chart.paneSize(0);
        if (x < 0 || x > ps.width || y < 0 || y > ps.height) return null;
        const l = G.chart.timeScale().coordinateToLogical(x), p = G.c.coordinateToPrice(y);
        if (l === null || p === null) return null;
        return S.iman !== (e.ctrlKey || e.metaKey) ? pegar(l, y) || { l, p } : { l, p };
      } catch (err) { return null; }            // el grafico se esta rehaciendo
    };
    // la vela mas cercana (tambien las del escenario, a la derecha) y su apertura, maximo, minimo o cierre mas cerca en pixeles
    const pegar = (l, y) => {
      const d = G.d, k = Math.round(l);
      const b = k >= 0 && k < d.all.length ? d.all[k] : d.ghosts.find((g) => g.k === k - d.lastIdx);
      if (!b) return null;
      const p = [b.o, b.h, b.l, b.c].reduce((m, v) => (Math.abs(Y(v) - y) < Math.abs(Y(m) - y) ? v : m));
      return { l: k, p, iman: true };
    };
    const bloquear = (e) => { if (tapada) { e.preventDefault(); e.stopPropagation(); } };
    box.addEventListener('pointerdown', (e) => {
      tapada = false;
      if (!G.chart || e.button !== 0 || (e.target.closest && e.target.closest('.ab-dib-bar'))) return;
      const quiere = S.medir || (e.shiftKey && e.pointerType === 'mouse');
      if (!quiere) { if (G.med) { G.med = null; G.over.update(); } return; }   // un clic normal borra la medicion
      const pt = punto(e); if (!pt) return;
      on = true; tapada = true; G.med = { a: pt, b: pt };
      e.preventDefault(); e.stopPropagation(); G.over.update();
    }, { capture: true });
    // el motor escucha mousedown y touchstart: tambien se frenan mientras se mide
    ['mousedown', 'touchstart'].forEach((ev) => box.addEventListener(ev, bloquear, { capture: true, passive: false }));
    window.addEventListener('pointermove', (e) => {
      if (!on) return;
      const pt = punto(e); if (pt) { G.med.b = pt; G.over.update(); }
    });
    const fin = () => {
      if (!on) return;
      on = false;
      if (G.med && Math.abs(G.med.b.l - G.med.a.l) < 0.3 && Math.abs(G.med.b.p - G.med.a.p) < 1e-12) { G.med = null; G.over.update(); }
    };
    window.addEventListener('pointerup', fin);
    window.addEventListener('pointercancel', fin);
  }

  // ---------- dibujar en el grafico: lineas horizontales, de tendencia, rayos y zonas, como en TradingView ----------
  // Se guardan por activo (en este telefono) con la hora en ms, asi se ven igual en cualquier temporalidad. Se
  // seleccionan tocandolas (o con clic): se mueven, se estiran de las puntas, cambian de color, se borran y las lineas
  // pueden avisar cuando el precio las toca (una vez; con voz si esta el modo radio).
  const DIB = { modo: false, herr: null, sel: null, nuevo: null, espera: false, lado: {}, todos: {} };
  try { DIB.todos = JSON.parse(localStorage.getItem('ab-dibujos')) || {}; } catch (e) { DIB.todos = {}; }
  const DIB_COL = ['#2962ff', '#f23645', '#089981', '#ff9800', '#9c27b0'];
  const DIB_NOM = { h: 'Línea horizontal', t: 'Línea de tendencia', r: 'Rayo', z: 'Zona', pl: 'Posición larga', ps: 'Posición corta' };
  const esPos = (d) => d.tipo === 'pl' || d.tipo === 'ps';
  const dibLista = () => DIB.todos[MON()] || (DIB.todos[MON()] = []);
  window.abDib = DIB;                                     // para las pruebas
  // al cambiar cuantas cajas de posicion hay, "que estas viendo" suma (o saca) su explicacion
  let dibNPos = -1;
  const dibGuardar = () => { try { localStorage.setItem('ab-dibujos', JSON.stringify(DIB.todos)); } catch (e) { /* sin almacenamiento */ }
    const n = dibLista().filter(esPos).length; if (n !== dibNPos) { const antes = dibNPos; dibNPos = n; if (antes >= 0 && S.rows) requestAnimationFrame(() => drawChart(S.rows, S.sum)); } };
  const dibSel = () => dibLista().find((x) => x.id === DIB.sel) || null;
  const dibPint = () => { if (G.dib) G.dib.update(); dibBarra(); };
  // el precio de una linea en un momento (en escala log, la recta va en log, como se ve)
  function dibValor(d, t) {
    if (d.tipo === 'h') return d.a.p;
    if (d.b.t === d.a.t) return null;
    const f = (t - d.a.t) / (d.b.t - d.a.t);
    return S.log && d.a.p > 0 && d.b.p > 0 ? Math.exp(Math.log(d.a.p) + (Math.log(d.b.p) - Math.log(d.a.p)) * f) : d.a.p + (d.b.p - d.a.p) * f;
  }
  // puntas de la recta hasta el borde (rayo: desde a, pasando por b)
  function dibRayo(xa, ya, xb, yb, w, h) {
    const dx = xb - xa, dy = yb - ya; if (!dx && !dy) return [xb, yb];
    let k = 1e9;
    if (dx > 0) k = Math.min(k, (w - xa) / dx); else if (dx < 0) k = Math.min(k, -xa / dx);
    if (dy > 0) k = Math.min(k, (h - ya) / dy); else if (dy < 0) k = Math.min(k, -ya / dy);
    k = Math.max(1, k); return [xa + dx * k, ya + dy * k];
  }
  function drawDib(ctx, w, h) { drawDibCon(ctx, w, h, X, Y, true); }
  // xf / yf: de hora y precio a pixeles (el segundo grafico pasa los suyos; ahi no se editan)
  function drawDibCon(ctx, w, h, xf, yf, editable) {
    if (!G.d) return;
    const lista = dibLista().slice(); if (DIB.nuevo && editable) lista.push(DIB.nuevo);
    if (!lista.length) return;
    const fino = matchMedia('(pointer: coarse)').matches ? 6.5 : 4.5;
    ctx.save(); ctx.lineCap = 'round';
    lista.forEach((d) => {
      const sel = editable && (d.id === DIB.sel || d === DIB.nuevo), ya = yf(d.a.p), xa = xf(d.a.t);
      if (ya === null) return;
      ctx.strokeStyle = d.col; ctx.lineWidth = sel ? 2.2 : 1.5; ctx.setLineDash(d === DIB.nuevo && DIB.espera ? [5, 4] : []);
      const pts = [];
      if (d.tipo === 'h') {
        ctx.beginPath(); ctx.moveTo(0, Math.round(ya) + 0.5); ctx.lineTo(w, Math.round(ya) + 0.5); ctx.stroke();
        const txt = `${d.aviso ? '🔔 ' : ''}${fp(d.a.p)}`;
        ctx.font = `600 11px ${G.P.font}`; const tw = ctx.measureText(txt).width + 12;
        ctx.setLineDash([]); ctx.fillStyle = d.col; ctx.beginPath(); ctx.roundRect(w - tw - 4, ya - 9, tw, 18, 5); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(txt, w - tw + 2, ya + 0.5);
        if (sel) pts.push([Math.min(w - tw - 16, Math.max(16, w * 0.5)), ya]);
      } else {
        const yb = yf(d.b.p), xb = xf(d.b.t); if (yb === null || xa === null || xb === null) return;
        if (esPos(d)) {
          // caja de posicion: verde de la entrada al objetivo, roja de la entrada al stop, con % y la relacion
          const ys = yf(d.stop), x0 = Math.min(xa, xb), ww = Math.max(4, Math.abs(xb - xa));
          if (ys === null) return;
          ctx.setLineDash([]);
          ctx.fillStyle = alpha(G.P.up, sel ? 0.22 : 0.16); ctx.fillRect(x0, Math.min(ya, yb), ww, Math.abs(yb - ya));
          ctx.fillStyle = alpha(G.P.dn, sel ? 0.22 : 0.16); ctx.fillRect(x0, Math.min(ya, ys), ww, Math.abs(ys - ya));
          ctx.strokeStyle = alpha(G.P.fg, 0.7); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0, ya); ctx.lineTo(x0 + ww, ya); ctx.stroke();
          const larga = d.tipo === 'pl', gan = Math.abs(d.b.p / d.a.p - 1) * 100, per = Math.abs(d.stop / d.a.p - 1) * 100, rr = per ? gan / per : 0;
          const ahora = G.d && G.d.price, pnl = ahora ? (larga ? ahora / d.a.p - 1 : 1 - ahora / d.a.p) * 100 : null;
          ctx.font = `600 10.5px ${G.P.font}`; ctx.textAlign = 'left';
          const lbl = (y, txt, col, abajo) => { const tw = ctx.measureText(txt).width + 10; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x0 + 4, abajo ? y + 3 : y - 19, tw, 16, 4); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x0 + 9, abajo ? y + 11 : y - 11); };
          lbl(yb, `Objetivo ${fp(d.b.p)} · ${larga ? '+' : '−'}${f1(gan)}%`, G.P.up, larga ? false : true);
          lbl(ys, `Stop ${fp(d.stop)} · −${f1(per)}%`, G.P.dn, larga ? true : false);
          lbl(ya, `${larga ? 'Larga' : 'Corta'} ${fp(d.a.p)} · R:R ${f1(rr)}${pnl !== null ? ` · ahora ${pnl >= 0 ? '+' : ''}${f1(pnl)}%` : ''}${d.aviso ? ' 🔔' : ''}`, alpha(G.P.fg, 0.75), larga);
          if (sel) pts.push([xa, ya], [xb, yb], [xb, ys]);
        } else if (d.tipo === 'z') {
          const x0 = Math.min(xa, xb), y0 = Math.min(ya, yb), ww = Math.abs(xb - xa), hh = Math.abs(yb - ya);
          ctx.fillStyle = alpha(d.col, sel ? 0.2 : 0.13); ctx.fillRect(x0, y0, ww, hh); ctx.strokeRect(x0 + 0.5, y0 + 0.5, ww, hh);
          const pc = (Math.max(d.a.p, d.b.p) / Math.min(d.a.p, d.b.p) - 1) * 100;
          if (ww > 46 && hh > 16) { ctx.font = `600 10.5px ${G.P.font}`; ctx.fillStyle = d.col; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillText(`${f1(pc)}%`, x0 + 5, y0 + 4); }
          if (sel) pts.push([xa, ya], [xb, yb], [xa, yb], [xb, ya]);
        } else {
          const [xe, ye] = d.tipo === 'r' ? dibRayo(xa, ya, xb, yb, w, h) : [xb, yb];
          ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xe, ye); ctx.stroke();
          if (d.aviso) { ctx.font = '11px sans-serif'; ctx.textBaseline = 'bottom'; ctx.textAlign = 'center'; ctx.fillText('🔔', xb, yb - 6); }
          if (sel) pts.push([xa, ya], [xb, yb]);
        }
      }
      ctx.setLineDash([]);
      pts.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, fino, 0, 2 * Math.PI); ctx.fillStyle = G.P.panel || '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = d.col; ctx.stroke(); });
    });
    ctx.restore();
  }
  // que se toco: una punta de la seleccionada, o el cuerpo de alguna (la de arriba primero)
  function dibHit(x, y, tol) {
    const ps = G.chart.paneSize(0), w = ps.width, h = ps.height, lista = dibLista();
    const s = dibSel();
    if (s && s.tipo !== 'h') {
      const xa = X(s.a.t), ya = Y(s.a.p), xb = X(s.b.t), yb = Y(s.b.p);
      const pts = [['a', xa, ya], ['b', xb, yb]];
      if (s.tipo === 'z') pts.push(['ab', xa, yb], ['ba', xb, ya]);
      if (esPos(s)) pts.push(['s', xb, Y(s.stop)]);
      for (const [k, px, py] of pts) if (px !== null && py !== null && Math.hypot(px - x, py - y) <= tol + 3) return { d: s, k };
    }
    const dSeg = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy; const u = L ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L)) : 0; return Math.hypot(x - x1 - u * dx, y - y1 - u * dy); };
    for (let i = lista.length - 1; i >= 0; i--) {
      const d = lista[i], ya = Y(d.a.p); if (ya === null) continue;
      if (d.tipo === 'h') { if (Math.abs(y - ya) <= tol) return { d, k: 'cuerpo' }; continue; }
      const xa = X(d.a.t), xb = X(d.b.t), yb = Y(d.b.p); if (xa === null || xb === null || yb === null) continue;
      if (esPos(d)) {
        const ys = Y(d.stop), x0 = Math.min(xa, xb) - tol, x1 = Math.max(xa, xb) + tol, y0 = Math.min(ya, yb, ys) - tol, y1 = Math.max(ya, yb, ys) + tol;
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return { d, k: 'cuerpo' }; continue;
      }
      if (d.tipo === 'z') {
        const x0 = Math.min(xa, xb) - tol, x1 = Math.max(xa, xb) + tol, y0 = Math.min(ya, yb) - tol, y1 = Math.max(ya, yb) + tol;
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return { d, k: 'cuerpo' }; continue;
      }
      const [xe, ye] = d.tipo === 'r' ? dibRayo(xa, ya, xb, yb, w, h) : [xb, yb];
      if (dSeg(xa, ya, xe, ye) <= tol) return { d, k: 'cuerpo' };
    }
    return null;
  }
  // barras flotantes: herramientas (con "Dibujar" prendido) y lo de la seleccionada (color, aviso, borrar)
  function dibArmarBarras() {
    if (DIB.bar) return;
    const ico = {
      h: '<path d="M3 12h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      t: '<path d="M4 19 20 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4" cy="19" r="2.2" fill="currentColor"/><circle cx="20" cy="5" r="2.2" fill="currentColor"/>',
      r: '<path d="M4 19 21 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4" cy="19" r="2.2" fill="currentColor"/><path d="m15 4 6 0 0 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      z: '<rect x="4" y="7" width="16" height="10" rx="1.5" stroke="currentColor" stroke-width="2" fill="currentColor" fill-opacity=".18"/>',
      pl: '<rect x="4" y="4" width="16" height="8" fill="var(--color-ok)" fill-opacity=".55"/><rect x="4" y="12" width="16" height="6" fill="var(--color-bad)" fill-opacity=".55"/><path d="M4 12h16" stroke="currentColor" stroke-width="1.6"/>',
      ps: '<rect x="4" y="6" width="16" height="6" fill="var(--color-bad)" fill-opacity=".55"/><rect x="4" y="12" width="16" height="8" fill="var(--color-ok)" fill-opacity=".55"/><path d="M4 12h16" stroke="currentColor" stroke-width="1.6"/>',
    };
    const svg = (p) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${p}</svg>`;
    DIB.bar = el('div', 'ab-dib-bar'); DIB.bar.setAttribute('role', 'toolbar'); DIB.bar.setAttribute('aria-label', 'Herramientas de dibujo'); DIB.bar.hidden = true;
    Object.keys(ico).forEach((k) => { const b = el('button', 'ab-dib-b'); b.type = 'button'; b.dataset.h = k; b.innerHTML = svg(ico[k]); b.title = DIB_NOM[k]; b.setAttribute('aria-label', DIB_NOM[k]); b.setAttribute('aria-pressed', 'false'); DIB.bar.append(b); });
    const borrarT = el('button', 'ab-dib-b ab-dib-txt', 'Borrar todo'); borrarT.type = 'button'; borrarT.dataset.acc = 'todo';
    const listo = el('button', 'ab-dib-b ab-dib-txt ab-dib-listo', 'Listo'); listo.type = 'button'; listo.dataset.acc = 'listo';
    DIB.bar.append(el('span', 'ab-dib-sep'), borrarT, listo);
    DIB.bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.h) { DIB.herr = DIB.herr === b.dataset.h ? null : b.dataset.h; DIB.nuevo = null; DIB.espera = false; DIB.sel = null; dibPint(); return; }
      if (b.dataset.acc === 'listo') { setDib(false); return; }
      if (b.dataset.acc === 'todo') {
        if (!dibLista().length) return;
        if (b.dataset.seguro !== '1') { b.dataset.seguro = '1'; b.textContent = '¿Borrar todas?'; setTimeout(() => { b.dataset.seguro = ''; b.textContent = 'Borrar todo'; }, 2500); return; }
        DIB.todos[MON()] = []; DIB.sel = null; dibGuardar(); b.dataset.seguro = ''; b.textContent = 'Borrar todo'; dibPint();
      }
    });
    DIB.selBar = el('div', 'ab-dib-bar ab-dib-sel'); DIB.selBar.hidden = true; DIB.selBar.setAttribute('role', 'toolbar'); DIB.selBar.setAttribute('aria-label', 'Dibujo seleccionado');
    DIB_COL.forEach((c) => { const b = el('button', 'ab-dib-col'); b.type = 'button'; b.dataset.col = c; b.style.background = c; b.setAttribute('aria-label', `Color ${c}`); DIB.selBar.append(b); });
    const av = el('button', 'ab-dib-b ab-dib-txt', 'Avisar'); av.type = 'button'; av.dataset.acc = 'aviso'; av.title = 'Avisar cuando el precio toque la línea (una vez)';
    const del = el('button', 'ab-dib-b ab-dib-txt', 'Borrar'); del.type = 'button'; del.dataset.acc = 'borrar';
    DIB.selBar.append(el('span', 'ab-dib-sep'), av, del);
    DIB.selBar.addEventListener('click', (e) => {
      const b = e.target.closest('button'), d = dibSel(); if (!b || !d) return;
      if (b.dataset.col) { d.col = b.dataset.col; DIB.ultCol = d.col; }
      else if (b.dataset.acc === 'borrar') { DIB.todos[MON()] = dibLista().filter((x) => x !== d); DIB.sel = null; }
      else if (b.dataset.acc === 'aviso') {
        d.aviso = !d.aviso; delete DIB.lado[d.id];
        if (d.aviso && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
      }
      dibGuardar(); dibPint();
    });
  }
  function dibBarra() {
    if (!DIB.bar) return;
    DIB.bar.hidden = !DIB.modo;
    [...DIB.bar.querySelectorAll('[data-h]')].forEach((b) => b.setAttribute('aria-pressed', String(DIB.herr === b.dataset.h)));
    const d = dibSel(); DIB.selBar.hidden = !d;
    DIB.selBar.classList.toggle('ab-dib-sola', !DIB.modo);
    if (d) {
      [...DIB.selBar.querySelectorAll('[data-col]')].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.col === d.col)));
      const av = DIB.selBar.querySelector('[data-acc="aviso"]'); av.hidden = d.tipo === 'z'; av.setAttribute('aria-pressed', String(!!d.aviso)); av.textContent = d.aviso ? 'Avisa' : 'Avisar';
      av.title = esPos(d) ? 'Avisar cuando el precio llegue al objetivo o al stop (una vez)' : 'Avisar cuando el precio toque la línea (una vez)';
      [...DIB.selBar.querySelectorAll('[data-col]')].forEach((b) => { b.hidden = esPos(d); });
    }
    if (DIB.box) { DIB.box.classList.toggle('is-dibujando', !!DIB.herr); DIB.box.style.touchAction = DIB.herr ? 'none' : ''; }
  }
  const dibBtn = document.getElementById('dib-btn');
  function setDib(on) {
    DIB.modo = on; if (!on) { DIB.herr = null; DIB.nuevo = null; DIB.espera = false; }
    dibBtn.setAttribute('aria-pressed', String(on)); dibPint();
  }
  dibBtn.addEventListener('click', () => setDib(!DIB.modo));
  // teclado: Escape cancela/suelta, Suprimir borra la seleccionada, D prende y apaga (antes que los otros atajos)
  window.addEventListener('keydown', (e) => {
    const tg = e.target || {}; if (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName || '') || tg.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && (DIB.herr || DIB.sel || DIB.modo)) {
      if (DIB.nuevo || DIB.herr) { DIB.nuevo = null; DIB.espera = false; DIB.herr = null; } else if (DIB.sel) DIB.sel = null; else setDib(false);
      dibPint(); e.stopImmediatePropagation(); e.preventDefault();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && DIB.sel) {
      DIB.todos[MON()] = dibLista().filter((x) => x.id !== DIB.sel); DIB.sel = null; dibGuardar(); dibPint(); e.preventDefault(); e.stopImmediatePropagation();
    } else if ((e.key || '').toLowerCase() === 'd' && (G.hoverBox || S.fs)) { setDib(!DIB.modo); e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  function dibInput(box) {
    dibArmarBarras(); DIB.box = box;
    box.append(DIB.bar, DIB.selBar); dibBarra();
    if (box.abDib) return;
    box.abDib = true;
    let drag = null;
    const local = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const enPanel = (x, y) => { try { const ps = G.chart.paneSize(0); return x >= 0 && x <= ps.width && y >= 0 && y <= ps.height; } catch (err) { return false; } };
    const tol = (e) => (e.pointerType === 'mouse' ? 7 : 16);
    // un punto del grafico: hora de la vela mas cercana (tambien en el futuro) y el precio; con el iman, pegado a la vela
    const punto = (x, y, e, libre) => {
      const d = G.d, l = G.chart.timeScale().coordinateToLogical(x), p = G.c.coordinateToPrice(y);
      if (l === null || p === null) return null;
      const k = Math.round(l), b = k >= 0 && k < d.all.length ? d.all[k] : null;
      const pp = !libre && b && S.iman !== !!(e.ctrlKey || e.metaKey) ? [b.o, b.h, b.l, b.c].reduce((m, v) => (Math.abs(Y(v) - y) < Math.abs(Y(m) - y) ? v : m)) : p;
      return { t: d.t0 + k * d.tfMs, p: pp };
    };
    const terminar = () => {
      const n = DIB.nuevo; DIB.nuevo = null; DIB.espera = false; DIB.herr = null;
      if (n && esPos(n)) {
        // la caja de posicion: si se arrastro para el lado equivocado (larga hacia abajo), se da vuelta; ancho minimo 10 velas
        if ((n.tipo === 'pl') !== (n.b.p > n.a.p)) n.b.p = 2 * n.a.p - n.b.p;
        if (n.b.p === n.a.p) n.b.p = n.a.p * (n.tipo === 'pl' ? 1.01 : 0.99);
        if (Math.abs(n.b.t - n.a.t) < 10 * G.d.tfMs) n.b.t = n.a.t + 10 * G.d.tfMs;
        n.stop = n.a.p - (n.b.p - n.a.p) / 2;
      }
      if (n && (n.tipo === 'h' || n.a.t !== n.b.t || n.a.p !== n.b.p)) { dibLista().push(n); DIB.sel = n.id; dibGuardar(); }
      dibPint();
    };
    box.addEventListener('pointerdown', (e) => {
      if (!G.chart || !G.d || e.button !== 0 || S.medir || (e.target.closest && e.target.closest('.ab-dib-bar'))) return;
      const [x, y] = local(e); if (!enPanel(x, y)) return;
      const tomar = () => { e.preventDefault(); e.stopImmediatePropagation(); try { box.setPointerCapture(e.pointerId); } catch (err) { /* ya no esta */ } };
      if (DIB.herr) {                                       // dibujando: el primer toque fija la punta (o el segundo, si fue un toque)
        const pt = punto(x, y, e); if (!pt) return;
        if (DIB.nuevo && DIB.espera) { DIB.nuevo.b = pt; drag = { k: 'crear', x, y }; tomar(); G.dib.update(); return; }
        DIB.nuevo = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, tipo: DIB.herr, a: pt, b: { ...pt }, col: DIB.ultCol || DIB_COL[0], aviso: false };
        drag = { k: 'crear', x, y }; tomar(); G.dib.update(); return;
      }
      const hit = dibHit(x, y, tol(e));
      if (!hit) { if (DIB.sel) { DIB.sel = null; dibPint(); } return; }
      DIB.sel = hit.d.id;
      const d = hit.d;
      drag = { k: hit.k, d, s0: d.stop, a0: { ...d.a }, b0: { ...d.b }, l0: G.chart.timeScale().coordinateToLogical(x), p0: G.c.coordinateToPrice(y), y0: Y(d.a.p) - y, movio: false };
      tomar(); dibPint();
    }, { capture: true });
    const bloquear = (e) => { if (drag) { e.preventDefault(); e.stopImmediatePropagation(); } };
    ['mousedown', 'touchstart', 'touchmove'].forEach((ev) => box.addEventListener(ev, bloquear, { capture: true, passive: false }));
    window.addEventListener('pointermove', (e) => {
      if (!G.chart || !G.d) return;
      const [x, y] = local(e);
      if (!drag) {
        if (e.pointerType !== 'mouse') return;
        if (DIB.nuevo && DIB.espera) { const pt = punto(x, y, e); if (pt) { DIB.nuevo.b = pt; G.dib.update(); } return; }
        const h = !DIB.herr && enPanel(x, y) ? dibHit(x, y, 7) : null;
        const c = DIB.herr ? 'crosshair' : h ? (h.k === 'cuerpo' ? 'move' : 'grab') : '';
        if (box.style.cursor !== c && (c || box.dataset.dibCursor)) { box.style.cursor = c; box.dataset.dibCursor = c ? '1' : ''; }
        return;
      }
      e.preventDefault();
      if (drag.k === 'crear') {
        const pt = punto(x, y, e); if (!pt) return;
        if (DIB.nuevo.tipo === 'h') DIB.nuevo.a = pt; else DIB.nuevo.b = pt;
        G.dib.update(); return;
      }
      const d = drag.d; drag.movio = true;
      if (drag.k === 'cuerpo') {
        const l = G.chart.timeScale().coordinateToLogical(x), p = G.c.coordinateToPrice(y);
        if (l === null || p === null || drag.l0 === null || drag.p0 === null) return;
        if (d.tipo === 'h') {                               // la horizontal se pega a la vela con el iman
          const pt = punto(x, y + drag.y0, e); if (pt) d.a = { t: drag.a0.t, p: pt.p };
        } else {
          const dt = Math.round(l - drag.l0) * G.d.tfMs, dp = p - drag.p0;
          d.a = { t: drag.a0.t + dt, p: drag.a0.p + dp }; d.b = { t: drag.b0.t + dt, p: drag.b0.p + dp };
          if (esPos(d)) d.stop = drag.s0 + dp;
        }
      } else {
        const pt = punto(x, y, e); if (!pt) return;
        if (drag.k === 's') d.stop = pt.p;
        else if (esPos(d) && drag.k === 'b') d.b = pt;
        else if (drag.k === 'ab') { d.a = { t: pt.t, p: d.a.p }; d.b = { t: d.b.t, p: pt.p }; }
        else if (drag.k === 'ba') { d.b = { t: pt.t, p: d.b.p }; d.a = { t: d.a.t, p: pt.p }; }
        else d[drag.k] = pt;
      }
      delete DIB.lado[d.id];
      G.dib.update();
    }, { passive: false });
    const soltar = () => {
      if (!drag) return;
      const k = drag.k; drag = null;
      if (k === 'crear') {
        const n = DIB.nuevo; if (!n) return;
        // toque sin arrastrar en una de dos puntas: queda esperando la segunda (con el mouse se ve venir; en el celu, al tocar)
        const sinMover = n.tipo !== 'h' && Math.abs(X(n.b.t) - X(n.a.t)) < 6 && Math.abs(Y(n.b.p) - Y(n.a.p)) < 6;
        if (sinMover && esPos(n)) { terminar(); return; }   // con un toque: caja con objetivo a 1% y 10 velas de ancho
        if (sinMover && !DIB.espera) { DIB.espera = true; G.dib.update(); return; }
        terminar(); return;
      }
      dibGuardar(); dibPint();
    };
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  }
  // aviso cuando el precio cruza una linea con la campanita (una vez; despues se apaga sola)
  function dibAvisos(precio) {
    if (!(precio > 0)) return;
    const ahora = Date.now(); let cambio = false;
    dibLista().forEach((d) => {
      if (!d.aviso || d.tipo === 'z') return;
      if (esPos(d)) {
        const larga = d.tipo === 'pl', toca = larga ? (precio >= d.b.p ? 'objetivo' : precio <= d.stop ? 'stop' : null) : (precio <= d.b.p ? 'objetivo' : precio >= d.stop ? 'stop' : null);
        if (toca) { d.aviso = false; cambio = true; avisoApp(`${MON()}: tu posición ${larga ? 'larga' : 'corta'} llegó al ${toca} (${fp(toca === 'stop' ? d.stop : d.b.p)})`, toca === 'stop' ? G.P.dn : G.P.up); }
        return;
      }
      if (d.tipo !== 'h' && ahora < Math.min(d.a.t, d.b.t)) return;
      const v = dibValor(d, ahora); if (!(v > 0)) return;
      const lado = Math.sign(precio - v), antes = DIB.lado[d.id];
      DIB.lado[d.id] = lado || antes;
      if (antes === undefined || !lado || lado === antes) return;
      d.aviso = false; cambio = true;
      const txt = `${MON()} tocó tu ${DIB_NOM[d.tipo].toLowerCase()} en ${fp(v)}`;
      avisoApp(txt, d.col);
    });
    if (cambio) { dibGuardar(); dibPint(); }
  }
  // un aviso en la app (y en el sistema si diste permiso; con voz si esta el modo radio)
  function avisoApp(txt, col) {
    let t = document.getElementById('ab-toast');
    if (!t) { t = el('div', 'ab-toast'); t.id = 'ab-toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = txt; t.style.setProperty('--toast-col', col || 'var(--senal)'); t.classList.add('on');
    clearTimeout(t.abT); t.abT = setTimeout(() => t.classList.remove('on'), 7000);
    try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (e) { /* sin vibracion */ }
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)(), o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.18, ac.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.5);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.55); setTimeout(() => ac.close(), 800);
    } catch (e) { /* sin sonido */ }
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      const n = { body: txt, icon: 'icono-192.png', tag: 'ab-dibujo' };
      (navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.ready.then((r) => r.showNotification('Analista BTC', n)) : Promise.resolve(new Notification('Analista BTC', n))).catch(() => {});
    }
    if (window.abVoz) window.abVoz(txt);
  }

  // ---------- varios graficos: la misma moneda en otras temporalidades (2 o 4 a la vez) ----------
  // Usan las velas que ya trae el analisis (5m a 1D: sin pedir nada mas), se mueven con el precio en vivo, muestran tus
  // dibujos y la mira va sincronizada en todos (la vela que contiene ese momento). En la compu van lado a lado (2) o en
  // 2 x 2 (4) y el analisis pasa abajo, en dos columnas; en el celu, uno debajo del otro. Queda guardado.
  const MG = { n: 1, tfs: ['4h', '1d', '15m'], sec: [] };
  try {
    const g = JSON.parse(localStorage.getItem('ab-multi') || 'null');
    if (g) { MG.n = [1, 2, 4].includes(g.n) ? g.n : g.on ? 2 : 1; if (Array.isArray(g.tfs)) g.tfs.forEach((t, i) => { if (i < 3 && t) MG.tfs[i] = t; }); else if (g.tf) MG.tfs[0] = g.tf; }
  } catch (e) { /* sin almacenamiento */ }
  const MG_TFS = ['5m', '15m', '30m', '1h', '4h', '1d'], MG_MS = { '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 };
  const MG_TXT = { '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '4h': '4h', '1d': '1D' };
  const mgGuardar = () => { try { localStorage.setItem('ab-multi', JSON.stringify({ n: MG.n, tfs: MG.tfs })); } catch (e) { /* idem */ } };
  const mgVis = () => MG.sec.filter((s) => s.i < MG.n - 1);
  MG.sec = [0, 1, 2].map((i) => {
    const box = el('div', 'ab-chart2'); box.id = `chart${i + 2}-box`; box.hidden = true;
    const h = el('div', 'ab-chart2-h'), leg = el('span', 'ab-chart2-leg'), nav = el('nav', 'ab-chart2-tfs'), c = el('div', 'ab-chart2-c');
    nav.setAttribute('aria-label', `Temporalidad del gráfico ${i + 2}`);
    MG_TFS.forEach((tf) => { const b = el('button', 'ab-chipbtn', MG_TXT[tf]); b.type = 'button'; b.dataset.tf = tf; nav.append(b); });
    h.append(leg, nav); box.append(h, c);
    const sec = { i, box, c, leg, nav, ch: null, s: null, bars: [], key: '', tema: '' };
    nav.addEventListener('click', (e) => { const b = e.target.closest('[data-tf]'); if (!b) return; MG.tfs[i] = b.dataset.tf; mgGuardar(); sec.key = ''; mgPintarUno(sec, true); });
    return sec;
  });
  { let ant = document.getElementById('chart'); MG.sec.forEach((s) => { ant.after(s.box); ant = s.box; }); }
  // controles: el grupo 1 / 2 / 4 (en Capas) y el boton de la barra (en la compu) que pasa de uno al otro
  const mgSeg = document.getElementById('multi-seg'), mgBtn = document.getElementById('multi-btn');
  const MG_ICO = { 1: '<rect x="4" y="5" width="16" height="14" rx="2"/>', 2: '<rect x="3" y="5" width="8" height="14" rx="1.5"/><rect x="13" y="5" width="8" height="14" rx="1.5"/>',
    4: '<rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/>' };
  function mgControles() {
    [...mgSeg.querySelectorAll('[data-n]')].forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.n === MG.n)));
    mgBtn.innerHTML = `<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8">${MG_ICO[MG.n]}</svg>`;
    mgBtn.setAttribute('aria-label', `Gráficos a la vez: ${MG.n} (tocá para cambiar)`); mgBtn.title = `Gráficos a la vez: ${MG.n} → ${MG.n === 1 ? 2 : MG.n === 2 ? 4 : 1}`;
    mgBtn.setAttribute('aria-pressed', String(MG.n > 1));
  }
  mgSeg.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) mgPoner(+b.dataset.n); });
  mgBtn.addEventListener('click', () => mgPoner(MG.n === 1 ? 2 : MG.n === 2 ? 4 : 1));
  function mgPoner(n) {
    MG.n = n; mgGuardar(); mgControles();
    const h = document.documentElement;
    if (n > 1 && typeof altoGraf !== 'undefined' && altoGraf) h.style.setProperty('--graf-fijo', `${Math.round(altoGraf)}px`);
    h.classList.toggle('ab-multi', n > 1); h.classList.toggle('ab-multi-4', n === 4);
    MG.sec.forEach((s) => { const v = s.i < n - 1; s.box.hidden = !v; if (!v && s.ch) { s.ch.remove(); s.ch = null; s.s = null; s.key = ''; } });
    m2Pintar(true);
    window.dispatchEvent(new Event('resize'));
  }
  const mgX = (s) => (t) => (s.ch && s.bars.length ? s.ch.timeScale().logicalToCoordinate((t - s.bars[0].t) / MG_MS[MG.tfs[s.i]]) : null);
  const mgY = (s) => (p) => (s.s && p !== null && p !== undefined ? s.s.priceToCoordinate(p) : null);
  // la mira en todos menos en el que se esta mirando (cada uno en su vela que contiene ese momento)
  function mgMira(desde, ms, precio) {
    MG.sec.forEach((s) => {
      if (s === desde || !s.ch || s.box.hidden || !s.bars.length) return;
      if (ms === null) { try { s.ch.clearCrosshairPosition(); } catch (e) { /* idem */ } mgLeyenda(s, null); return; }
      const m = MG_MS[MG.tfs[s.i]], t = Math.min(Math.floor(ms / m) * m, s.bars[s.bars.length - 1].t);
      try { s.ch.setCrosshairPosition(precio, T2(t), s.s); } catch (e) { /* fuera del rango */ }
      mgLeyenda(s, T2(t));
    });
    if (desde && G.chart && G.d) {
      if (ms === null) { try { G.chart.clearCrosshairPosition(); } catch (e) { /* idem */ } return; }
      const t1 = Math.min(Math.floor((ms - G.d.t0) / G.d.tfMs) * G.d.tfMs + G.d.t0, G.d.all[G.d.all.length - 1].t);
      try { G.chart.setCrosshairPosition(precio, T2(t1), G.c); } catch (e) { /* fuera del rango */ }
    }
  }
  function mgArmar(s) {
    const P = G.P || pal(), tema = `${P.up}${P.dn}${P.mute}|${!!S.layers.osc}|${!!S.layers.flujo}`;
    if (s.ch && s.tema === tema) return;
    if (s.ch) s.ch.remove();
    s.tema = tema; s.key = '';
    const cross = { color: alpha(P.mute, 0.7), width: 1, style: LW.LineStyle.Dashed, labelBackgroundColor: P.lbl };
    s.ch = LW.createChart(s.c, { autoSize: true, layout: { background: { type: 'solid', color: 'rgba(0,0,0,0)' }, textColor: P.mute, fontFamily: P.font, fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } }, crosshair: { mode: LW.CrosshairMode.Normal, vertLine: cross, horzLine: cross },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.08 }, minimumWidth: 58 },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3, barSpacing: 6, minBarSpacing: 1 },
      localization: { locale: 'es-AR', timeFormatter: (t) => fmtSec(t) }, handleScroll: { vertTouchDrag: false }, kineticScroll: { touch: true, mouse: false } });
    const pf = { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, quiet = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, priceFormat: pf };
    s.bbU = s.ch.addSeries(LW.LineSeries, { ...quiet, color: alpha(P.mute, 0.4), lineWidth: 1 });
    s.vwap = s.ch.addSeries(LW.LineSeries, { ...quiet, color: VWAP_COL, lineWidth: 1.5 });
    s.bbL = s.ch.addSeries(LW.LineSeries, { ...quiet, color: alpha(P.mute, 0.4), lineWidth: 1 });
    s.e20 = s.ch.addSeries(LW.LineSeries, { ...quiet, color: P.c0, lineWidth: 1 });
    s.e50 = s.ch.addSeries(LW.LineSeries, { ...quiet, color: P.c1, lineWidth: 1 });
    s.e200 = s.ch.addSeries(LW.LineSeries, { ...quiet, color: alpha(P.fg, 0.7), lineWidth: 2 });
    s.s = s.ch.addSeries(LW.CandlestickSeries, { priceFormat: pf, upColor: P.up, downColor: P.dn, borderVisible: false, wickUpColor: P.up, wickDownColor: P.dn, priceLineStyle: LW.LineStyle.Dotted, priceLineWidth: 1 });
    const xf = mgX(s), yf = mgY(s), sobre = mgOver(s);
    s.capaU = new Capa(mgUnder(s), 'bottom'); s.s.attachPrimitive(s.capaU);
    s.capa = new Capa((ctx, w, h) => { sobre(ctx, w, h); drawDibCon(ctx, w, h, xf, yf, false); }, 'top'); s.s.attachPrimitive(s.capa);
    s.marks = LW.createSeriesMarkers(s.s, []); s.plines = [];
    // RSI y MACD abajo, como en el principal (si esa capa esta prendida)
    s.rsi = s.hist = s.macd = s.sig = null;
    if (S.layers.osc) {
      s.rsi = s.ch.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => f1(v), minMove: 0.1 }, color: P.c2, lineWidth: 1, priceLineVisible: false, crosshairMarkerVisible: false,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) }, 1);
      [70, 30].forEach((v) => s.rsi.createPriceLine({ price: v, color: alpha(P.mute, 0.5), lineWidth: 1, lineStyle: LW.LineStyle.Dashed, axisLabelVisible: false }));
      const mf = { type: 'custom', formatter: (v) => (Math.abs(v) >= 100 ? f0(v) : Math.abs(v) >= 1 ? f1(v) : ar.format(',.4f')(v)), minMove: 0.0001 };
      s.hist = s.ch.addSeries(LW.HistogramSeries, { priceFormat: mf, lastValueVisible: false, priceLineVisible: false }, 2);
      s.macd = s.ch.addSeries(LW.LineSeries, { priceFormat: mf, color: P.c0, lineWidth: 1, priceLineVisible: false, crosshairMarkerVisible: false }, 2);
      s.sig = s.ch.addSeries(LW.LineSeries, { priceFormat: mf, color: P.c1, lineWidth: 1, priceLineVisible: false, crosshairMarkerVisible: false }, 2);
      try { const pn = s.ch.panes(); pn[0].setStretchFactor(3); pn[1].setStretchFactor(1); pn[2].setStretchFactor(1); } catch (e) { /* sin paneles */ }
    }
    s.fl = S.layers.flujo ? flujoPaneles(s.ch, S.layers.osc ? 3 : 1, P) : null;
    if (s.fl) try { const pn = s.ch.panes(); pn[0].setStretchFactor(3); pn.slice(1).forEach((p, i) => p.setStretchFactor(S.layers.osc && i < 2 ? 1 : 0.85)); } catch (e) { /* idem */ }
    s.ch.subscribeCrosshairMove((q) => {
      mgLeyenda(s, q && q.time !== undefined ? q.time : null);
      if (!q || !q.sourceEvent) return;
      if (q.time === undefined || !q.point) { mgMira(s, null, null); return; }
      const p = s.s.coordinateToPrice(q.point.y); if (p !== null) mgMira(s, (q.time - TZ) * 1000, p);
    });
  }
  // del principal a los demas
  function m2DesdeMain(q) {
    if (MG.n === 1 || !q || !q.sourceEvent) return;
    if (q.time === undefined || !q.point) { mgMira(null, null, null); return; }
    const p = G.c.coordinateToPrice(q.point.y); if (p !== null) mgMira(null, (q.time - TZ) * 1000, p);
  }
  function mgLeyenda(s, t) {
    if (!s.bars.length) { s.leg.textContent = ''; return; }
    const b = (t !== null && s.bars.find((x) => T2(x.t) === t)) || s.bars[s.bars.length - 1], ch = b.o ? (b.c / b.o - 1) * 100 : 0;
    s.leg.replaceChildren(el('b', '', `${MON()} · ${TF_TXT[MG.tfs[s.i]]}`), ` C ${fp(b.c)} `);
    const sp = el('span', '', `${ch >= 0 ? '+' : ''}${f1(ch)}%`); sp.style.color = ch >= 0 ? G.P.up : G.P.dn; s.leg.append(sp);
  }
  function mgPintarUno(s, ajustar) {
    if (s.box.hidden || !S.rows) return;
    mgArmar(s);
    const tf = MG.tfs[s.i];
    [...s.nav.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === tf)));
    const rows = pick(S.rows, 'vela', tf).map((r) => ({ t: num(r.t), o: num(r.o), h: num(r.h), l: num(r.l), c: num(r.c), e20: num(r.ema20), e50: num(r.ema50), e200: num(r.ema200),
      v: num(r.v), bu: num(r.bb_up), bl: num(r.bb_lo), rsi: num(r.rsi), macd: num(r.macd), sig: num(r.macd_senal), hist: num(r.macd_hist) }))
      .filter((b) => b.t !== null && b.c !== null).sort((a, b) => a.t - b.t);
    // la clave: velas nuevas, capas prendidas, y las lineas de precio y el fib del principal (si cambian, se rehacen)
    const capas = Object.keys(S.layers).filter((k) => S.layers[k]).join(','), extra = `${(G.plines || []).length}|${G.d && G.d.fib ? `${G.d.fib.a.t}${G.d.fib.b.p}` : ''}|${G.d ? G.d.dolor : ''}`;
    const key = `${MON()}|${tf}|${rows.length}|${rows.length ? rows[rows.length - 1].t : 0}|${capas}|${extra}`;
    if (key === s.key && !ajustar) { s.capa.update(); s.capaU.update(); return; }
    const nuevo = key.split('|').slice(0, 2).join('|') !== s.key.split('|').slice(0, 2).join('|');
    s.key = key; s.bars = rows;
    s.s.setData(rows.map((b) => ({ time: T2(b.t), open: b.o, high: b.h, low: b.l, close: b.c })));
    const linea = (k) => (S.layers.ema ? rows.filter((b) => b[k] !== null).map((b) => ({ time: T2(b.t), value: b[k] })) : []);
    s.e20.setData(linea('e20')); s.e50.setData(linea('e50')); s.e200.setData(linea('e200'));
    const lin = (k, on) => (on ? rows.filter((b) => b[k] !== null).map((b) => ({ time: T2(b.t), value: b[k] })) : []);
    s.bbU.setData(lin('bu', S.layers.bb)); s.bbL.setData(lin('bl', S.layers.bb));
    s.vwap.setData(S.layers.vp ? vwapSerie(rows, MG_MS[tf] / 6e4) : []);
    if (s.rsi) {
      s.rsi.setData(lin('rsi', true)); s.macd.setData(lin('macd', true)); s.sig.setData(lin('sig', true));
      s.hist.setData(rows.filter((b) => b.hist !== null).map((b) => ({ time: T2(b.t), value: b.hist, color: alpha(b.hist >= 0 ? G.P.up : G.P.dn, 0.45) })));
    }
    mgDatos(s, rows, tf);
    if (s.fl) flujoSet(s.fl, flujoSeries(flujoDe(MON(), tf, () => { s.key = ''; mgPintarUno(s, false); }), rows, G.P));
    s.ch.timeScale().applyOptions({ rightOffset: 3 });
    s.capa.update(); s.capaU.update();
    if (nuevo || ajustar) { const n = rows.length, nb = Math.min(n, window.innerWidth < 600 ? 50 : 90); s.ch.timeScale().setVisibleLogicalRange({ from: n - nb, to: n + 2 }); }
    mgLeyenda(s, null);
  }
  // ---------- las capas del principal tambien en los otros graficos (cada uno con los datos de su temporalidad) ----------
  // Los datos se arman una sola vez por vela nueva o cambio de capas (s.capKey); lo que se dibuja en cada cuadro es poco.
  function mgDatos(s, bars, tf) {
    const L = S.layers, R = S.rows, byT = new Map(bars.map((b) => [b.t, b]));
    const dvg = {};
    if (L.patrones) pick(R, 'divergencia', tf).forEach((v) => {
      const k = `${v.t1}-${v.t2}-${v.tipo}`, g = (dvg[k] = dvg[k] || { tipo: v.tipo, t1: num(v.t1), t2: num(v.t2), p1: num(v.p1), p2: num(v.p2), names: [] });
      g.names.push(v.indicador);
    });
    s.cap = {
      byT, firstT: bars.length ? bars[0].t : 0, lastT: bars.length ? bars[bars.length - 1].t : 0, ms: MG_MS[tf],
      bb: L.bb ? bars.filter((b) => b.bu !== null).map((b) => ({ t: b.t, u: b.bu, l: b.bl })) : [],
      fvgs: L.fvg ? pick(R, 'fvg', tf).map((r) => ({ up: r.tipo === 'alcista', t: num(r.t), lo: num(r.bajo), hi: num(r.alto) })) : [],
      figs: L.patrones ? pick(R, 'patron', tf).filter((p) => p.clase === 'grafico') : [],
      divs: Object.values(dvg),
      giros: L.ondas ? pick(R, 'giro', tf).map((r) => ({ t: num(r.t), p: num(r.precio), w: r.onda, alto: r.tipo === 'alto' })).filter((g) => byT.has(g.t)) : [],
      icts: L.ict ? pick(R, 'ict', tf) : [],
    };
    // flechitas de patrones de velas (sin texto: el grafico es mas chico)
    s.marks.setMarkers(L.patrones ? pick(R, 'patron', tf).filter((p) => p.clase === 'vela' && byT.has(num(p.t))).map((p) => ({
      time: T2(num(p.t)), position: p.sesgo === 'alcista' ? 'belowBar' : 'aboveBar', color: colOf(p.estado === 'vela en curso' ? 'neutral' : p.sesgo),
      shape: p.estado === 'vela en curso' ? 'circle' : p.sesgo === 'alcista' ? 'arrowUp' : p.sesgo === 'bajista' ? 'arrowDown' : 'circle' })).sort((a, b) => a.time - b.time) : []);
    // niveles del plazo y tu plan: las mismas lineas de precio que el principal
    (s.plines || []).forEach((pl) => { try { s.s.removePriceLine(pl); } catch (e) { /* ya no estaba */ } });
    s.plines = (G.plines || []).map((pl) => { try { return s.s.createPriceLine({ ...pl.options(), axisLabelVisible: true }); } catch (e) { return null; } }).filter(Boolean);
  }
  function mgUnder(s) {
    return (ctx, w, h) => {
      const c = s.cap, P = G.P, d = G.d; if (!c || !P) return;
      const xf = mgX(s), yf = mgY(s), half = Math.max(2, (s.ch.timeScale().options().barSpacing || 6) / 2);
      if (d && d.fib && d.fibs && d.fibs.length) {
        const xa = xf(d.fib.a.t), xb = xf(d.fib.b.t), x0 = Math.max(0, Math.min(xa === null ? 0 : xa, xb === null ? 0 : xb));
        ctx.save(); ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
        if (x0 < w) d.fibs.forEach((f) => { const y = yf(f.p); if (y === null || y < 0 || y > h) return; ctx.strokeStyle = alpha(P.c2 || P.mute, f.extremo ? 0.6 : 0.35); ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); ctx.stroke(); });
        ctx.restore();
      }
      if (c.bb.length > 1) {
        ctx.beginPath(); c.bb.forEach((b, i) => { const x = xf(b.t), y = yf(b.u); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        for (let i = c.bb.length - 1; i >= 0; i--) ctx.lineTo(xf(c.bb[i].t), yf(c.bb[i].l));
        ctx.closePath(); ctx.fillStyle = alpha(P.fg, 0.035); ctx.fill();
      }
      if (S.layers.libro) dibLibro(ctx, w, h, s.bars, MG_MS[MG.tfs[s.i]], xf, yf, half);
      if (S.layers.ict) dibIct(ctx, w, h, c.icts, xf, yf, P, half, true);
      if (S.layers.vp) dibPerfil(ctx, w, h, perfilVisible(s.ch, s.bars), yf, P, true, s.plines);
      c.fvgs.forEach((z) => {
        const x0 = xf(z.t), yt = yf(z.hi), yb = yf(z.lo); if (x0 === null || yt === null || yb === null || x0 - half > w) return;
        ctx.fillStyle = alpha(z.up ? P.up : P.dn, 0.09); ctx.fillRect(x0 - half, yt, w - x0 + half, Math.max(2, yb - yt));
        ctx.fillStyle = alpha(z.up ? P.up : P.dn, 0.5); ctx.fillRect(x0 - half, yt, 1.5, Math.max(2, yb - yt));
      });
    };
  }
  function mgOver(s) {
    return (ctx, w, h) => {
      const c = s.cap, P = G.P, d = G.d, L = S.layers; if (!c || !P) return;
      const xf = mgX(s), yf = mgY(s);
      c.figs.forEach((p) => {
        const col = colOf(p.sesgo), conf = p.estado === 'confirmado';
        [1, 2].forEach((k) => {
          const t0 = num(p[`l${k}_t`]); if (t0 === null) return;
          const p0 = num(p[`l${k}_p`]), mm = num(p[`l${k}_m`]), val = (t) => p0 + mm * (t - t0), ta = Math.max(t0, c.firstT), te = c.lastT + 3 * c.ms;
          const x1 = xf(ta), y1 = yf(val(ta)), x2 = xf(te), y2 = yf(val(te)); if ([x1, y1, x2, y2].some((v) => v === null)) return;
          ctx.setLineDash(conf ? [] : [6, 4]); ctx.strokeStyle = col; ctx.lineWidth = conf ? 1.8 : 1.3;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
        });
        let first = null;
        [1, 2, 3, 4, 5].forEach((k) => {
          const t0 = num(p[`pt${k}_t`]); if (t0 === null) return;
          const b = c.byT.get(t0); if (!b) return;
          const pv = num(p[`pt${k}_p`]), x = xf(t0), y = yf(pv); if (x === null || y === null) return;
          ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fillStyle = P.panel; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke();
          if (!first) first = { x, y: y + (Math.abs(pv - b.l) < Math.abs(pv - b.h) ? 22 : -20) };
        });
        if (first) pillC(ctx, first.x, Math.max(14, Math.min(h - 12, first.y)), `${conf ? '✓ ' : ''}${p.nombre}`, col, conf, 'middle', w);
      });
      c.divs.forEach((v) => {
        const col = v.tipo === 'alcista' ? P.up : P.dn, off = v.tipo === 'bajista' ? -8 : 8, x1 = xf(v.t1), y1 = yf(v.p1), x2 = xf(v.t2), y2 = yf(v.p2);
        if ([x1, y1, x2, y2].some((q) => q === null)) return;
        ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x1, y1 + off); ctx.lineTo(x2, y2 + off); ctx.stroke();
      });
      if (c.giros.length) {
        ctx.setLineDash([1, 4]); ctx.lineCap = 'round'; ctx.strokeStyle = alpha(P.fg, 0.4); ctx.lineWidth = 1.1; ctx.beginPath();
        c.giros.forEach((g, i) => { const x = xf(g.t), y = yf(g.p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]);
        c.giros.filter((g) => g.w).forEach((g) => {
          const x = xf(g.t), y0 = yf(g.p); if (x === null || y0 === null) return;
          const y = Math.max(10, Math.min(h - 10, y0 + (g.alto ? -12 : 12)));
          ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fillStyle = P.panel; ctx.fill(); ctx.strokeStyle = alpha(P.fg, 0.6); ctx.lineWidth = 1; ctx.stroke();
          ctx.font = `700 8.5px ${P.font}`; ctx.fillStyle = P.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(g.w, x, y + 0.5);
        });
      }
      // liquidaciones estimadas al costado y el dolor maximo de opciones: son por precio, las mismas del principal
      if (L.liq && d && d.liq && d.liq.length) {
        const lw = Math.min(46, w * 0.13), inR = d.liq.map((r) => ({ ...r, y: yf(r.p) })).filter((r) => r.y !== null && r.y > 0 && r.y < h);
        const mx = Math.max(1, ...inR.map((r) => Math.max(r.l, r.s))), y0 = yf(d.price), y1 = yf(d.price * 1.0025), bh = y0 !== null && y1 !== null ? Math.max(2, Math.abs(y0 - y1) - 1) : 2;
        inR.forEach((r) => [[r.l, P.dn], [r.s, P.up]].forEach(([v, col]) => { if (!(v > 0)) return; const bw = Math.max(3, Math.sqrt(v / mx) * (lw - 6)); ctx.fillStyle = alpha(col, 0.12 + 0.55 * v / mx); ctx.fillRect(w - bw, r.y - bh / 2, bw, bh); }));
      }
      if (d && d.dolor !== null && d.dolor !== undefined) {
        const y = yf(d.dolor);
        if (y !== null && y > 0 && y < h) { ctx.setLineDash([8, 5]); ctx.strokeStyle = alpha(P.c2 || P.mute, 0.7); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]); }
      }
    };
  }
  function m2Pintar(ajustar) { if (MG.n > 1) mgVis().forEach((s) => mgPintarUno(s, ajustar)); }
  // el precio en vivo mueve la ultima vela de cada uno (o abre la siguiente si ya cerro)
  function m2Vivo(precio) {
    if (MG.n === 1 || !(precio > 0)) return;
    const ahora = Date.now();
    mgVis().forEach((s) => {
      if (!s.s || !s.bars.length) return;
      const m = MG_MS[MG.tfs[s.i]], ult = s.bars[s.bars.length - 1];
      let b = ult;
      if (ahora >= ult.t + m) { b = { t: Math.floor(ahora / m) * m, o: ult.c, h: ult.c, l: ult.c, c: ult.c }; s.bars.push(b); }
      b.c = precio; b.h = Math.max(b.h, precio); b.l = Math.min(b.l, precio);
      try { s.s.update({ time: T2(b.t), open: b.o, high: b.h, low: b.l, close: b.c }); } catch (e) { /* la serie se rehizo */ }
      if (!G.hover) mgLeyenda(s, null);
    });
  }
  mgControles();
  if (MG.n > 1) { document.documentElement.classList.add('ab-multi'); document.documentElement.classList.toggle('ab-multi-4', MG.n === 4); MG.sec.forEach((s) => { s.box.hidden = s.i >= MG.n - 1; }); }

  // imagen del grafico (con las marcas, sin la mira) y una linea de encabezado; en el iPhone se comparte, en la compu se baja.
  // Se arma sincronico (toDataURL) para llamar a share dentro del toque: Safari no deja compartir despues de esperar
  function foto() {
    if (!G.chart || !G.d) return;
    const shot = G.chart.takeScreenshot(true, false), P = G.P, k = shot.width / Math.max(1, G.box.clientWidth);
    const head = Math.round(30 * k), cv = document.createElement('canvas');
    cv.width = shot.width; cv.height = shot.height + head;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = P.panel; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(shot, 0, head);
    ctx.font = `600 ${Math.round(13 * k)}px ${P.font}`; ctx.fillStyle = P.fg; ctx.textBaseline = 'middle';
    ctx.fillText(`${MON()}USDT · ${TF_TXT[S.tf]} · ${fp(G.d.price)} · ${fmtT(Date.now(), '1h')} (hora Argentina)`, Math.round(10 * k), head / 2);
    const name = `${MON()}-${S.tf}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`;
    const b64 = atob(cv.toDataURL('image/png').split(',')[1]), bytes = new Uint8Array(b64.length);
    for (let i = 0; i < b64.length; i++) bytes[i] = b64.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'image/png' }), file = new File([blob], name, { type: 'image/png' });
    const bajar = () => {
      const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: `${MON()} · ${TF_TXT[S.tf]}` }).catch((e) => { if (!e || e.name !== 'AbortError') bajar(); });
    } else bajar();
  }

  // "»": aparece si la ultima vela quedo fuera de la vista, abajo del panel del precio y a la izquierda de las liquidaciones
  function botonPresente() {
    const r = G.chart && G.d ? G.chart.timeScale().getVisibleLogicalRange() : null;
    const lejos = !!r && r.to < G.d.lastIdx - 0.5;
    if (lejos) {
      try { G.nowBtn.style.top = `${G.chart.paneSize(0).height - 44}px`; G.nowBtn.style.right = `${G.chart.priceScale('right').width() + (G.liqW || 0) + 10}px`; } catch (e) { /* sin medidas todavia */ }
    }
    G.nowBtn.hidden = !lejos;
  }

  // ---------- flujo: delta por vela, CVD de perpetuos y de spot, e interes abierto (paneles debajo del grafico) ----------
  // Delta = lo que se compro a mercado menos lo que se vendio a mercado en esa vela (en USD), de las velas de Binance
  // (traen el volumen comprador); el CVD es la suma desde la primera vela del grafico. Perpetuos y spot por separado: si
  // sube el precio con el CVD spot subiendo, compran de verdad; si solo empujan los perpetuos, es apalancamiento.
  // Se pide por activo y temporalidad, se guarda en memoria y se refresca la ultima parte cada 30 s (sin trabar el dibujo).
  const FLUJO = { cache: {}, corre: {} };
  const FL_OI_TF = new Set(['5m', '15m', '30m', '1h', '4h', '1d']);
  const usdC = (x) => { const a = Math.abs(x), s = x < 0 ? '−' : x > 0 ? '+' : ''; return a >= 1e9 ? `${s}${f1(a / 1e9)} mil M` : a >= 1e6 ? `${s}${f1(a / 1e6)} M` : a >= 1e3 ? `${s}${f0(a / 1e3)} mil` : `${s}${f0(a)}`; };
  // importes en dolares: "US$ 6,1 M" (el signo, antes). usdTxt arregla los textos que vienen ya armados del analisis ("6,1 M USD")
  const usdSg = (x) => { const t = usdC(x); return /^[+−]/.test(t) ? `${t[0]}US$ ${t.slice(1)}` : `US$ ${t}`; };
  const usdTxt = (t) => { t = String(t); return !/\bUSD\b/.test(t) ? t : t.replace(/(\d[\d.,]*(?: (?:mil M|mil|M|K|B))?) USD\b/g, 'US$ $1').replace(/\b(longs|shorts) (?=\d)/g, '$1 US$ '); };
  async function flujoBajar(mon, tf) {
    const sym = `${mon}USDT`, k = `${mon}|${tf}`, previo = FLUJO.cache[k];
    const lim = previo ? 3 : 1000;
    const kl = (url) => fetch(url, { signal: AbortSignal.timeout(9000) }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const [fu, sp, oi] = await Promise.all([
      kl(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${tf}&limit=${lim}`),
      kl(`https://api.binance.com/api/v3/klines?symbol=${sym}&interval=${tf}&limit=${lim}`),
      FL_OI_TF.has(tf) ? kl(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${sym}&period=${tf}&limit=${previo ? 3 : 500}`) : Promise.resolve([]),
    ]);
    const e = previo || { dp: new Map(), ds: new Map(), oi: new Map() };
    // delta en USD: (comprado - vendido) * cierre; comprado = volumen comprador (r[9]), vendido = volumen - comprado
    const delta = (r) => (2 * +r[9] - +r[5]) * +r[4];
    (Array.isArray(fu) ? fu : []).forEach((r) => e.dp.set(+r[0], delta(r)));
    (Array.isArray(sp) ? sp : []).forEach((r) => e.ds.set(+r[0], delta(r)));
    (Array.isArray(oi) ? oi : []).forEach((x) => { const m = TF_MIN[tf] * 6e4; e.oi.set(Math.floor(+x.timestamp / m) * m, +x.sumOpenInterestValue); });
    e.t = Date.now(); e.hayPerp = e.dp.size > 0; e.haySpot = e.ds.size > 0; e.hayOi = e.oi.size > 0;
    FLUJO.cache[k] = e;
    return e;
  }
  /** Lo guardado (puede ser null); si esta viejo, lo pide y llama a listo() cuando llega. */
  function flujoDe(mon, tf, listo) {
    if (!ES_CRIPTO(mon)) return null;
    const k = `${mon}|${tf}`, e = FLUJO.cache[k];
    if ((!e || Date.now() - e.t > 30000) && !FLUJO.corre[k]) {
      FLUJO.corre[k] = flujoBajar(mon, tf).then(() => { if (listo) listo(); }).catch(() => {}).finally(() => { delete FLUJO.corre[k]; });
    }
    return e || null;
  }
  /** Las series del panel para unas velas: delta por vela y CVD desde la primera (perp y spot), e interes abierto. */
  function flujoSeries(e, bars, P) {
    const out = { delta: [], cvdP: [], cvdS: [], oi: [], ult: null };
    if (!e) return out;
    let cp = 0, cs = 0;
    bars.forEach((b) => {
      const time = T2(b.t), dp = e.dp.get(b.t), ds = e.ds.get(b.t), oi = e.oi.get(b.t);
      if (dp !== undefined) { out.delta.push({ time, value: dp, color: alpha(dp >= 0 ? P.up : P.dn, 0.6) }); cp += dp; out.cvdP.push({ time, value: cp }); }
      if (ds !== undefined) { cs += ds; out.cvdS.push({ time, value: cs }); }
      if (oi !== undefined) out.oi.push({ time, value: oi });
      if (dp !== undefined || ds !== undefined) out.ult = { t: b.t, dp: dp ?? null, ds: ds ?? null, cp, cs, oi: oi ?? (out.oi.length ? out.oi[out.oi.length - 1].value : null) };
    });
    return out;
  }
  const FL_SPOT = '#38bdf8', FL_OI = '#f59e0b', FL_SPOT_NOMBRE = 'celeste', FL_OI_NOMBRE = 'naranja';
  /** Agrega los dos paneles a un grafico (el principal o uno de los otros). base = indice del primer panel. */
  function flujoPaneles(chart, base, P) {
    const fmt = { type: 'custom', formatter: (v) => usdC(v), minMove: 1 }, q = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, priceFormat: fmt };
    const s = {
      delta: chart.addSeries(LW.HistogramSeries, { ...q }, base),
      cvdP: chart.addSeries(LW.LineSeries, { ...q, color: alpha(P.fg, 0.85), lineWidth: 1.5 }, base + 1),
      cvdS: chart.addSeries(LW.LineSeries, { ...q, color: FL_SPOT, lineWidth: 1.5, priceScaleId: 'cvds' }, base + 1),
      oi: chart.addSeries(LW.LineSeries, { ...q, color: FL_OI, lineWidth: 1.5, priceScaleId: 'oi' }, base + 1),
    };
    try { s.cvdS.priceScale().applyOptions({ visible: false, scaleMargins: { top: 0.12, bottom: 0.12 } }); s.oi.priceScale().applyOptions({ visible: false, scaleMargins: { top: 0.12, bottom: 0.12 } }); } catch (e) { /* idem */ }
    return s;
  }
  function flujoSet(s, f) {
    if (!s) return;
    s.delta.setData(f.delta); s.cvdP.setData(f.cvdP); s.cvdS.setData(f.cvdS); s.oi.setData(f.oi);
  }

  // ---------- VWAP y perfil de volumen (POC, VAH, VAL) ----------
  // VWAP: el precio promedio pesado por volumen desde el inicio de la sesion (dia UTC en las temporalidades de hasta 4 h,
  // mes en el diario, año en la semanal y la mensual): arriba del VWAP manda la compra del dia, abajo la venta.
  // Perfil: cuanto volumen se opero en cada precio de las velas que estas viendo (como el "volume profile" de TradingView):
  // POC = el precio con mas volumen; VAH y VAL = los bordes de la zona donde se opero el 70 %.
  function vwapSerie(bars, tfMin) {
    const sesion = (t) => { const d = new Date(t); return tfMin < 1440 ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : tfMin < 10080 ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) : Date.UTC(d.getUTCFullYear(), 0, 1); };
    const out = []; let s0 = null, pv = 0, vv = 0;
    bars.forEach((b) => {
      if (b.v === null || b.v === undefined) return;
      const se = sesion(b.t); if (se !== s0) { s0 = se; pv = 0; vv = 0; out.push({ corte: true }); }
      pv += ((b.h + b.l + b.c) / 3) * b.v; vv += b.v;
      if (vv > 0) out.push({ time: T2(b.t), value: pv / vv });
    });
    // un hueco entre sesiones (whitespace) para que la linea no una el final de un dia con el comienzo del siguiente
    return out.map((x, i) => (x.corte ? (i && out[i + 1] ? { time: out[i + 1].time } : null) : x)).filter(Boolean).filter((x, i, a) => !i || x.time !== a[i - 1].time);
  }
  function perfilVol(bars, n = 48) {
    const bs = bars.filter((b) => b.v > 0 && b.h >= b.l); if (bs.length < 5) return null;
    let lo = Infinity, hi = -Infinity; bs.forEach((b) => { lo = Math.min(lo, b.l); hi = Math.max(hi, b.h); });
    if (!(hi > lo)) return null;
    const paso = (hi - lo) / n, vol = new Float64Array(n), vc = new Float64Array(n);   // vc: la parte compradora de cada franja
    bs.forEach((b) => {
      const k0 = Math.max(0, Math.min(n - 1, Math.floor((b.l - lo) / paso))), k1 = Math.max(0, Math.min(n - 1, Math.floor((b.h - lo) / paso)));
      // compra / venta: el volumen taker de la vela (b.vb) si lo trae; si no, como TradingView: vela que cierra arriba de su apertura = compradora
      const fc = b.vb !== null && b.vb !== undefined && b.v > 0 ? Math.max(0, Math.min(1, b.vb / b.v)) : b.c > b.o ? 1 : b.c < b.o ? 0 : 0.5;
      const parte = b.v / (k1 - k0 + 1); for (let k = k0; k <= k1; k++) { vol[k] += parte; vc[k] += parte * fc; }
    });
    let poc = 0; for (let k = 1; k < n; k++) if (vol[k] > vol[poc]) poc = k;
    const tot = vol.reduce((a, v) => a + v, 0); let a = poc, z = poc, acc = vol[poc];
    while (acc < tot * 0.7 && (a > 0 || z < n - 1)) { const va = a > 0 ? vol[a - 1] : -1, vz = z < n - 1 ? vol[z + 1] : -1; if (vz >= va) acc += vol[++z]; else acc += vol[--a]; }
    const p = (k) => lo + (k + 0.5) * paso;
    return { lo, paso, n, vol, vc, max: vol[poc], poc: p(poc), vah: lo + (z + 1) * paso, val: lo + a * paso, a, z };
  }
  /** El perfil dibujado a la derecha del area de velas (pegado al eje de precios): cada franja en compra (verde) y venta (rojo), mas opaca dentro de la zona de valor; y las lineas POC / VAH / VAL. */
  function dibPerfil(ctx, w, h, pr, yf, P, chico, plines) {
    if (!pr) return;
    const ancho = w * 0.22;
    for (let k = 0; k < pr.n; k++) {
      const y1 = yf(pr.lo + (k + 1) * pr.paso), y0 = yf(pr.lo + k * pr.paso); if (y1 === null || y0 === null) continue;
      const tot = pr.vol[k] / pr.max * ancho, bc = pr.vol[k] > 0 ? tot * pr.vc[k] / pr.vol[k] : 0, dentro = k >= pr.a && k <= pr.z;
      const yy = Math.min(y0, y1) + 0.5, hh = Math.max(1, Math.abs(y0 - y1) - 1), al = dentro ? 0.62 : 0.3;
      ctx.fillStyle = alpha(P.up, al); ctx.fillRect(w - bc, yy, bc, hh);                  // compradores, pegados al borde
      ctx.fillStyle = alpha(P.dn, al); ctx.fillRect(w - tot, yy, tot - bc, hh);           // vendedores, a su izquierda
    }
    const ocupado = [];   // alturas ya tomadas por etiquetas (POC primero, despues VAH y VAL) y por las lineas de precio del eje
    (plines || []).forEach((pl) => { try { const y = yf(pl.options().price); if (y !== null) ocupado.push(y); } catch (e) { /* sin precio */ } });
    [[pr.poc, 'POC', 0.95, []], [pr.vah, 'VAH', 0.6, [4, 4]], [pr.val, 'VAL', 0.6, [4, 4]]].forEach(([v, t, a, dash]) => {
      const y = yf(v); if (y === null || y < 0 || y > h) return;
      ctx.setLineDash(dash); ctx.strokeStyle = alpha(P.c2 || P.mute, a); ctx.lineWidth = t === 'POC' ? 1.8 : 1;
      ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]);
      // etiqueta contra el eje, siempre a la altura de su linea; si choca con otra etiqueta o con una linea de precio,
      // va un texto chico sobre la linea, en el extremo izquierdo (sin fondo)
      ctx.font = `600 9.5px ${P.font}`;
      if (ocupado.some((o) => Math.abs(o - y) < 20)) {
        if (y < 24) return;   // arriba a la izquierda esta el titulo del grafico: sin etiqueta antes que encimada
        ctx.fillStyle = alpha(P.c2 || P.mute, 0.95); ctx.textAlign = 'left'; const abajo = t === 'VAL' || y < 12;   // el VAL va debajo de su linea y los otros arriba: no se pisan si las lineas estan cerca
        ctx.textBaseline = abajo ? 'top' : 'bottom'; ctx.fillText(t, 4, abajo ? y + 2 : y - 2); return;
      }
      ocupado.push(y); ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      const tw = ctx.measureText(t).width + 8; ctx.fillStyle = alpha(P.c2 || P.mute, t === 'POC' ? 0.95 : 0.6); ctx.fillRect(w - tw, y - 7, tw, 14);
      ctx.fillStyle = P.panel || '#fff'; ctx.fillText(t, w - tw / 2, y + 0.5);
    });
  }
  // el perfil de lo que se ve: se rehace al mover o hacer zoom (una vez por cuadro como mucho)
  function perfilVisible(chart, bars) {
    const r = chart.timeScale().getVisibleLogicalRange(); if (!r || !bars.length) return null;
    const a = Math.max(0, Math.floor(r.from)), z = Math.min(bars.length - 1, Math.ceil(r.to));
    const k = `${bars.length}|${a}|${z}|${bars[bars.length - 1].c}`;
    if (bars.__vpK === k) return bars.__vp;
    bars.__vpK = k; bars.__vp = z > a ? perfilVol(bars.slice(a, z + 1)) : null; return bars.__vp;
  }

  const VWAP_COL = '#d946ef';
  // ---------- conceptos ICT en el grafico: zonas (order blocks, breakers, IFVG), barridas y Power of Three ----------
  const ICT_CORTO = { ob: 'OB', breaker: 'Breaker', ifvg: 'IFVG', barrida: 'Barrida', po3: 'PO3' };
  function dibIct(ctx, w, h, items, xf, yf, P, half, chico) {
    if (!items || !items.length) return;
    ctx.save();
    items.forEach((z) => {
      const col = z.sesgo === 'alcista' ? P.up : P.dn, lo = num(z.bajo), hi = num(z.alto);
      const yt = yf(hi), yb = yf(lo); if (yt === null || yb === null) return;
      const pc = z.exito !== null && z.exito !== undefined ? ` ${z.exito}%` : '';
      if (z.tipo === 'barrida') {
        const x = xf(num(z.t)); if (x === null || x > w) return;
        ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(Math.max(0, x - 40), yt); ctx.lineTo(Math.min(w, x + 12), yt); ctx.stroke(); ctx.setLineDash([]);
        pillC(ctx, x, yt + (z.sesgo === 'alcista' ? 14 : -14), `${z.sesgo === 'alcista' ? '↑' : '↓'} Barrida${chico ? '' : pc}`, col, false, 'middle', w);
        return;
      }
      if (z.tipo === 'po3') {
        const x1 = xf(num(z.t)), x0 = xf(Math.floor(num(z.t) / 864e5) * 864e5);
        if (x1 === null) return;
        const xa = x0 === null ? 0 : Math.max(0, x0);
        ctx.fillStyle = alpha(P.mute, 0.06); ctx.fillRect(xa, yt, x1 - xa, Math.max(2, yb - yt));
        ctx.strokeStyle = alpha(P.mute, 0.5); ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.strokeRect(xa + 0.5, yt + 0.5, x1 - xa, Math.max(2, yb - yt)); ctx.setLineDash([]);
        pillC(ctx, x1, z.sesgo === 'alcista' ? yb + 14 : yt - 14, `PO3 ${z.sesgo === 'alcista' ? '↑' : '↓'}${chico ? '' : pc}`, col, true, 'middle', w);
        return;
      }
      const t0 = num(z.t_rompe !== null && z.t_rompe !== undefined ? z.t_rompe : z.t), x0 = xf(t0); if (x0 === null || x0 > w) return;
      const xa = Math.max(0, x0 - half), alto = Math.max(2, yb - yt);
      ctx.fillStyle = alpha(col, z.tipo === 'ob' ? 0.13 : 0.07); ctx.fillRect(xa, yt, w - xa, alto);
      ctx.strokeStyle = alpha(col, 0.7); ctx.lineWidth = 1;
      if (z.tipo === 'breaker') ctx.setLineDash([5, 4]); else if (z.tipo === 'ifvg') ctx.setLineDash([1.5, 3]);
      ctx.beginPath(); ctx.moveTo(xa, yt + 0.5); ctx.lineTo(w, yt + 0.5); ctx.moveTo(xa, yt + alto - 0.5); ctx.lineTo(w, yt + alto - 0.5); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = alpha(col, 0.85); ctx.fillRect(xa, yt, 2, alto);
      if (alto >= 9 || !chico) { ctx.font = `700 9.5px ${P.font}`; ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(`${ICT_CORTO[z.tipo]}${chico ? '' : pc}`, xa + 5, yt + alto / 2); }
    });
    ctx.restore();
  }

  // ---------- libro de ordenes: presion, deslizamiento, profundidad y mapa de calor en el tiempo ----------
  // Fotos del libro de Binance y Bybit (perpetuos) cada 15 s mientras miras (se guardan en el telefono hasta 3 dias,
  // una por minuto) y, para BTC, las del servidor cada 5 min las 24 h (historial/BTC/libro). Cada foto: lo que hay
  // esperando en escalones de ~0,1% del precio hasta 4%; el mapa pinta mas brillante donde habia mas plata.
  const LIBRO = { fotos: {}, ahora: null, t: null, srv: {}, cargado: {}, corre: false };
  const libPaso = (p) => { const x = p * 0.001, e = Math.pow(10, Math.floor(Math.log10(x))); return [1, 2, 5, 10].map((m) => m * e).find((v) => v >= x * 0.7); };
  async function libroBajar(mon) {
    const sym = `${mon}USDT`, q = (u) => fetch(u, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [bi, by] = await Promise.all([q(`https://fapi.binance.com/fapi/v1/depth?symbol=${sym}&limit=1000`), q(`https://api.bybit.com/v5/market/orderbook?category=linear&symbol=${sym}&limit=500`)]);
    const L = [];
    const par = (a) => (a || []).map((r) => [+r[0], +r[1]]);
    if (bi && bi.bids) L.push(Object.assign([par(bi.bids), par(bi.asks)], { k: 'binp' }));
    if (by && by.result && by.result.b) L.push(Object.assign([par(by.result.b), par(by.result.a)], { k: 'byb' }));
    return L;
  }
  /** Presion a ±0,5%, profundidad por distancia y deslizamiento de una compra/venta a mercado (de los libros juntos). */
  function libroMedir(L) {
    const bids = L.flatMap((x) => x[0]).sort((a, b) => b[0] - a[0]), asks = L.flatMap((x) => x[1]).sort((a, b) => a[0] - b[0]);
    if (!bids.length || !asks.length) return null;
    const medio = (bids[0][0] + asks[0][0]) / 2;
    const suma = (lado, pct) => lado.reduce((s, [p, qq]) => (Math.abs(p / medio - 1) <= pct ? s + p * qq : s), 0);
    const prof = [0.0025, 0.005, 0.01, 0.02].map((d) => ({ d, b: suma(bids, d), a: suma(asks, d) }));
    const b5 = prof[1].b, a5 = prof[1].a, presion = b5 + a5 ? (b5 - a5) / (b5 + a5) * 100 : 0;
    // deslizamiento: cuanto se aleja el precio promedio al comprar (o vender) ese monto de una
    const desl = (lado, usd) => { let r = usd, costo = 0, q = 0; for (const [p, qq] of lado) { const v = Math.min(r, p * qq); costo += v; q += v / p; r -= v; if (r <= 0) break; } return r > 0 ? null : Math.abs(costo / q / medio - 1) * 1e4; };
    return { medio, presion, prof, compra: [1e5, 1e6].map((u) => desl(asks, u)), venta: [1e5, 1e6].map((u) => desl(bids, u)) };
  }
  function libroFoto(L, medio, t) {
    const paso = libPaso(medio), lados = [new Map(), new Map()];
    L.forEach(([b, a]) => [b, a].forEach((filas, n) => filas.forEach(([p, qq]) => {
      if (Math.abs(p / medio - 1) > 0.04 || !(qq > 0)) return;
      const k = Math.round(p / paso); lados[n].set(k, (lados[n].get(k) || 0) + p * qq);
    })));
    const niv = new Map();
    lados.forEach((m) => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 60).forEach(([k, v]) => niv.set(k, (niv.get(k) || 0) + Math.round(v / 1000))));
    return { t, medio, paso, niv };
  }
  function libroGuardar(mon) {
    const f = LIBRO.fotos[mon] || [], corte = Date.now() - 3 * 864e5, porMin = new Map();
    f.forEach((x) => { if (x.t >= corte && !x.srv) porMin.set(Math.floor(x.t / 6e4), x); });
    const arr = [...porMin.values()].map((x) => [x.t, x.medio, x.paso, [...x.niv.entries()]]);
    try {
      const req = indexedDB.open('analista-btc', 1);
      req.onupgradeneeded = () => { try { req.result.createObjectStore('kv'); } catch (e) { /* ya estaba */ } };
      req.onsuccess = () => { try { const tx = req.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(arr, `libro:${mon}`); tx.oncomplete = () => req.result.close(); } catch (e) { /* sin lugar */ } };
    } catch (e) { /* sin almacenamiento */ }
  }
  function libroCargar(mon) {
    if (LIBRO.cargado[mon]) return; LIBRO.cargado[mon] = true;
    try {
      const req = indexedDB.open('analista-btc', 1);
      req.onupgradeneeded = () => { try { req.result.createObjectStore('kv'); } catch (e) { /* ya estaba */ } };
      req.onsuccess = () => { try { const g = req.result.transaction('kv').objectStore('kv').get(`libro:${mon}`); g.onsuccess = () => {
        const arr = Array.isArray(g.result) ? g.result : []; const f = LIBRO.fotos[mon] || (LIBRO.fotos[mon] = []);
        arr.forEach(([t, medio, paso, niv]) => f.push({ t, medio, paso, niv: new Map(niv) })); f.sort((a, b) => a.t - b.t); libroRedibujar(); }; } catch (e) { /* idem */ } };
    } catch (e) { /* idem */ }
    // BTC: lo del servidor (cada 5 min, las 24 h) de hoy y ayer
    if (mon === 'BTC') {
      const dias = [Date.now() - 864e5, Date.now()].map((t) => new Date(t).toISOString().slice(0, 10));
      Promise.all(dias.map((d) => fetch(`${HIST_URL}/libro/${d}.csv`, { signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.text() : '')).catch(() => ''))).then((txts) => {
        const f = LIBRO.fotos.BTC || (LIBRO.fotos.BTC = []);
        txts.forEach((tx) => tx.split('\n').slice(1).forEach((l) => {
          const [t, medio, paso, niv] = l.split(','); if (!niv) return;
          f.push({ t: +t, medio: +medio, paso: +paso, srv: true, niv: new Map(niv.split(';').map((x) => x.split(':').map(Number))) });
        }));
        f.sort((a, b) => a.t - b.t); libroRedibujar();
      });
    }
  }
  let libroRedibujarT = 0;
  function libroRedibujar() { LIBRO.cols = {}; if (!libroRedibujarT) libroRedibujarT = requestAnimationFrame(() => { libroRedibujarT = 0; if (G.under) G.under.update(); mgVis().forEach((s) => s.capaU && s.capaU.update()); libroPanel(); }); }
  async function libroTic() {
    const mon = MON();
    if (document.hidden || !ES_CRIPTO(mon) || LIBRO.corre) return;
    const ver = S.layers.libro || TR.abierto || (document.getElementById('senales') || {}).open;
    if (!ver) return;
    LIBRO.corre = true;
    try {
      libroCargar(mon);
      const L = await libroBajar(mon); if (!L.length || mon !== MON()) return;
      LIBRO.L = { mon, L, t: Date.now() }; if (TR.abierto && G.tr) G.tr.update();
      const m = libroMedir(L); if (!m) return;
      LIBRO.ahora = m; LIBRO.t = Date.now();
      const f = LIBRO.fotos[mon] || (LIBRO.fotos[mon] = []); f.push(libroFoto(L, m.medio, Date.now()));
      if (f.length > 6000) f.splice(0, f.length - 6000);
      if (!LIBRO.ult || Date.now() - LIBRO.ult > 5 * 6e4) { LIBRO.ult = Date.now(); libroGuardar(mon); }
      libroRedibujar();
    } finally { LIBRO.corre = false; }
  }
  // cada 15 s; en vivo, cada 4 s (el libro de mas lejos del precio, para la derecha del grafico)
  setInterval(() => { const cada = TR.abierto ? 4000 : 15000; if (Date.now() - (LIBRO.tic || 0) >= cada - 300) { LIBRO.tic = Date.now(); libroTic(); } }, 4000); setTimeout(libroTic, 4000);
  // columnas del mapa: por cada vela, lo mas cargado de cada escalon en las fotos de esa vela
  function libroColumnas(bars, tfMs) {
    const f = LIBRO.fotos[MON()] || []; if (!f.length || !bars.length) return null;
    const k = `${MON()}|${tfMs}|${f.length}|${bars.length}|${bars[0].t}`;
    LIBRO.cols = LIBRO.cols || {}; if (LIBRO.cols[tfMs] && LIBRO.cols[tfMs].k === k) return LIBRO.cols[tfMs];
    const cols = new Map(); let mx = 0, j = 0;
    const t0 = bars[0].t;
    for (const x of f) {
      if (x.t < t0) continue;
      const bt = t0 + Math.floor((x.t - t0) / tfMs) * tfMs;
      let c = cols.get(bt); if (!c) cols.set(bt, (c = { paso: x.paso, m: new Map() }));
      x.niv.forEach((v, kk) => { const p = kk * x.paso; const prev = c.m.get(p) || 0; if (v > prev) { c.m.set(p, v); if (v > mx) mx = v; } });
      j++;
    }
    LIBRO.cols[tfMs] = { k, cols, mx, n: j };
    return LIBRO.cols[tfMs];
  }
  function dibLibro(ctx, w, h, bars, tfMs, xf, yf, half) {
    const L = libroColumnas(bars, tfMs); if (!L || !L.mx) return;
    ctx.save();
    L.cols.forEach((c, bt) => {
      const x = xf(bt); if (x === null || x < -2 * half || x > w + 2 * half) return;
      c.m.forEach((v, p) => {
        const y0 = yf(p + c.paso / 2), y1 = yf(p - c.paso / 2); if (y0 === null || y1 === null || y1 < 0 || y0 > h) return;
        const u = Math.pow(v / L.mx, 0.6); if (u < 0.12) return;
        ctx.fillStyle = `rgba(${Math.round(40 + 215 * u)},${Math.round(120 + 80 * u)},${Math.round(255 - 200 * u)},${(0.08 + 0.5 * u).toFixed(3)})`;
        ctx.fillRect(x - half, y0, half * 2, Math.max(1, y1 - y0));
      });
    });
    ctx.restore();
  }
  // lo de ahora, en "Flujo de compras y libros de ordenes"
  function libroPanel() {
    const box = document.getElementById('libro-ahora'); if (!box) return;
    const m = LIBRO.ahora; if (!m) { box.hidden = true; return; }
    box.hidden = false;
    const bps = (x) => (x === null ? 'más que el libro' : `${f1(x)} pb`);
    const pr = m.presion;
    box.replaceChildren(
      el('div', 'ab-lib-t', `Presión del libro a ±0,5%: ${pr >= 0 ? '+' : ''}${f0(pr)}% ${Math.abs(pr) < 10 ? '(pareja)' : pr > 0 ? '(más compras esperando)' : '(más ventas esperando)'}`),
      Object.assign(el('div', 'ab-lib-bar'), { innerHTML: `<i style="width:${(50 + pr / 2).toFixed(1)}%"></i>` }),
      el('div', 'ab-lib-k', 'Comprar a mercado mueve el precio (pb = centésimos de 1%):'),
      tablita(['', '100 mil US$', '1 M US$'], [['Comprar', bps(m.compra[0]), bps(m.compra[1])], ['Vender', bps(m.venta[0]), bps(m.venta[1])]]),
      el('div', 'ab-lib-k', 'Esperando cerca del precio:'),
      tablita(['Distancia', 'Compras', 'Ventas'], m.prof.map((x) => [`±${String(x.d * 100).replace('.', ',')}%`, `US$ ${usdC(x.b).replace('+', '')}`, `US$ ${usdC(x.a).replace('+', '')}`])));
  }
  // tablita de cifras alineadas (la primera columna a la izquierda, las demas a la derecha, cifras tabulares)
  function tablita(cab, filas) {
    const t = el('table', 'ab-tabla'), th = el('thead'), tb = el('tbody'), hr = el('tr');
    cab.forEach((h, i) => { const c = el('th', '', h); c.scope = 'col'; if (!h) c.className = 'ab-tab-v'; hr.append(c); }); th.append(hr);
    filas.forEach((f) => { const tr = el('tr'); f.forEach((v, i) => tr.append(i === 0 ? Object.assign(el('th', '', v), { scope: 'row' }) : el('td', '', v))); tb.append(tr); });
    t.append(th, tb); return t;
  }

  function buildChart(box, P) {
    if (G.chart) { try { G.chart.remove(); } catch (e) { /* ya no estaba */ } }
    clearInterval(G.cdTimer);
    box.replaceChildren();
    const narrow = box.clientWidth < 520;
    const cross = { color: alpha(P.mute, 0.7), width: 1, style: LW.LineStyle.Dashed, labelBackgroundColor: P.lbl };
    const chart = LW.createChart(box, {
      autoSize: true,
      layout: { background: { type: 'solid', color: 'rgba(0,0,0,0)' }, textColor: P.mute, fontFamily: P.font, fontSize: 11, attributionLogo: false,   // la atribucion va en el pie
        panes: { separatorColor: P.line, separatorHoverColor: alpha(P.fg, 0.12), enableResize: true } },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: { mode: S.iman ? LW.CrosshairMode.MagnetOHLC : LW.CrosshairMode.Normal, vertLine: cross, horzLine: cross },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: narrow ? 0.09 : 0.11, bottom: 0.2 }, minimumWidth: narrow ? 58 : 70 },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: narrow ? 6 : 8, minBarSpacing: 1,
        shiftVisibleRangeOnNewBar: true },
      localization: { locale: 'es-AR', timeFormatter: (t) => fmtSec(t) },
      handleScroll: { vertTouchDrag: !!S.fs }, kineticScroll: { touch: true, mouse: false },
    });
    const quiet = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false };
    G.bbU = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet, color: alpha(P.mute, 0.4), lineWidth: 1 });
    G.bbL = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet, color: alpha(P.mute, 0.4), lineWidth: 1 });
    G.vol = chart.addSeries(LW.HistogramSeries, { ...quiet, priceScaleId: 'vol', priceFormat: { type: 'volume' } });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 }, visible: false });
    G.vwap = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet, color: VWAP_COL, lineWidth: 1.5 });
    G.e20 = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet, color: P.c0, lineWidth: 1 });
    G.e50 = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet, color: P.c1, lineWidth: 1 });
    G.e200 = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet, color: alpha(P.fg, 0.7), lineWidth: 2 });
    // bandas de desvio del MVRV: precio realizado x (media + k desvios); verdes las de compra, rojas las de venta
    G.mvrv = MVRV_K.map(([k, , col, ancho]) => chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet,
      color: col(P), lineWidth: ancho, lineStyle: k === 0 ? LW.LineStyle.Dotted : LW.LineStyle.Solid }));
    G.ghost = chart.addSeries(LW.CandlestickSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet, upColor: alpha(P.up, 0.25), downColor: alpha(P.dn, 0.25), borderVisible: true,
      borderUpColor: alpha(P.up, 0.85), borderDownColor: alpha(P.dn, 0.85), wickUpColor: alpha(P.up, 0.6), wickDownColor: alpha(P.dn, 0.6) });
    // linea con area, en el color del mercado (el cambio de 24 h): las velas siguen abajo, invisibles, asi niveles,
    // figuras y etiquetas funcionan igual en los dos modos
    G.ln = chart.addSeries(LW.AreaSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, ...quiet, lineWidth: 2,
      crosshairMarkerVisible: true, crosshairMarkerRadius: 4, lineType: 0 });
    G.c = chart.addSeries(LW.CandlestickSeries, { priceFormat: { type: 'custom', formatter: (v) => fp(v), minMove: 0.0001 }, upColor: P.up, downColor: P.dn, borderVisible: false, wickUpColor: P.up, wickDownColor: P.dn,
      priceLineStyle: LW.LineStyle.Dotted, priceLineWidth: 1,
      // que la franja del pronostico (A-B) entre en la escala de precios
      autoscaleInfoProvider: (orig) => {
        const r = orig(), pr = G.d && G.d.pron;
        // vista por defecto: ultimo cierre en el centro vertical (rango simetrico de las velas visibles); al arrastrar o hacer zoom vuelve el autoescalado
        if (r && G.centro && G.d && G.chart) {
          const vr = G.chart.timeScale().getVisibleLogicalRange(), ult = G.d.all.length - 1, c = G.d.all[ult] && G.d.all[ult].c;
          if (vr && c > 0 && vr.from <= ult && vr.to >= ult) {
            let sem = 0;
            for (let i = Math.max(0, Math.floor(vr.from)); i <= Math.min(ult, Math.ceil(vr.to)); i++) { const b = G.d.all[i]; sem = Math.max(sem, Math.abs(b.h - c), Math.abs(b.l - c)); }
            if (pr) sem = Math.max(sem, Math.abs(pr.lo - c), Math.abs(pr.hi - c));
            if (G.d.ruta) for (const r of G.d.ruta.rutas) sem=Math.max(sem,Math.abs(r.primero-c),Math.abs(r.segundo-c));
            sem = sem * 1.06 || c * 0.002;
            return { ...r, priceRange: { minValue: c - sem, maxValue: c + sem } };
          }
        }
        return r && pr ? { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, pr.lo), maxValue: Math.max(r.priceRange.maxValue, pr.hi) } } : r; } });
    G.markers = LW.createSeriesMarkers(G.c, []);
    G.under = new Capa(drawUnder, 'bottom');
    // cuanto falta para que cierre la vela, debajo de la etiqueta del precio (como en TradingView)
    G.cd = '';
    G.over = new Capa(drawOver, 'top', {
      coordinate: () => { const y = G.d ? Y(G.d.price) : null; return y === null ? -100 : y + 19; },
      text: () => G.cd, textColor: () => '#ffffff', backColor: () => (G.d ? G.d.nowCol : P.mute), visible: () => !!G.cd && !!G.d && G.d.live,
      tickVisible: () => false,
    });
    G.c.attachPrimitive(G.under); G.c.attachPrimitive(G.over);
    G.dib = new Capa(drawDib, 'top'); G.c.attachPrimitive(G.dib);
    G.tr = new Capa(drawTrades, 'top'); G.c.attachPrimitive(G.tr);
    G.rsi = G.hist = G.macd = G.sig = null;
    if (S.layers.osc) {
      G.rsi = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => f1(v), minMove: 0.1 }, color: P.c2, lineWidth: 1, priceLineVisible: false, crosshairMarkerVisible: false,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) }, 1);
      [70, 30].forEach((v) => G.rsi.createPriceLine({ price: v, color: alpha(P.mute, 0.5), lineWidth: 1, lineStyle: LW.LineStyle.Dashed, axisLabelVisible: false }));
      G.rsi.attachPrimitive(new Capa(drawOsc('RSI', G.rsi), 'bottom'));
      G.hist = chart.addSeries(LW.HistogramSeries, { priceFormat: { type: 'custom', formatter: (v) => (Math.abs(v) >= 100 ? f0(v) : Math.abs(v) >= 1 ? f1(v) : ar.format(',.4f')(v)), minMove: 0.0001 }, ...quiet }, 2);
      G.macd = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => (Math.abs(v) >= 100 ? f0(v) : Math.abs(v) >= 1 ? f1(v) : ar.format(',.4f')(v)), minMove: 0.0001 }, color: P.c0, lineWidth: 1, priceLineVisible: false, crosshairMarkerVisible: false }, 2);
      G.sig = chart.addSeries(LW.LineSeries, { priceFormat: { type: 'custom', formatter: (v) => (Math.abs(v) >= 100 ? f0(v) : Math.abs(v) >= 1 ? f1(v) : ar.format(',.4f')(v)), minMove: 0.0001 }, color: P.c1, lineWidth: 1, priceLineVisible: false, crosshairMarkerVisible: false }, 2);
      G.macd.attachPrimitive(new Capa(drawOsc('MACD', G.macd), 'top'));
      const pn = chart.panes(); pn[0].setStretchFactor(3.2); pn[1].setStretchFactor(1); pn[2].setStretchFactor(1);
    }
    G.fl = S.layers.flujo ? flujoPaneles(chart, S.layers.osc ? 3 : 1, P) : null;
    if (G.fl) { const pn = chart.panes(); pn[0].setStretchFactor(3.2); pn.slice(1).forEach((p, i) => p.setStretchFactor(S.layers.osc && i < 2 ? 1 : 0.85)); }
    // leyendas arriba a la izquierda de cada panel, como en TradingView
    G.leg = el('div', 'ab-ohlc'); G.legO = []; box.append(G.leg);
    if (S.layers.osc) ['rsi', 'macd'].forEach((k) => { const e = el('div', 'ab-ohlc ab-ohlc-pane'); e.dataset.k = k; box.append(e); G.legO.push(e); });
    if (S.layers.flujo) ['delta', 'cvd'].forEach((k) => { const e = el('div', 'ab-ohlc ab-ohlc-pane'); e.dataset.k = k; box.append(e); G.legO.push(e); });
    G.tip = el('div', 'ab-tip'); G.tip.hidden = true; box.append(G.tip);
    chart.subscribeCrosshairMove(onCross);
    chart.subscribeCrosshairMove((q) => m2DesdeMain(q));
    if (S.log) chart.priceScale('right').applyOptions({ mode: LW.PriceScaleMode.Logarithmic });
    // si te fuiste al pasado, un boton te trae de vuelta a la ultima vela (con el mismo zoom)
    G.nowBtn = el('button', 'ab-iconbtn ab-round ab-now-btn', '»');
    Object.assign(G.nowBtn, { type: 'button', title: 'Volver a la última vela', hidden: true });
    G.nowBtn.setAttribute('aria-label', 'Volver a la última vela');
    G.nowBtn.addEventListener('click', () => {
      const ts = chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r || !G.d) return;
      const total = G.d.all.length + G.d.futN, len = r.to - r.from;
      ts.setVisibleLogicalRange({ from: total + 1 - len + vivoHueco(len), to: total + 1 + vivoHueco(len) });
    });
    box.append(G.nowBtn);
    chart.timeScale().subscribeVisibleLogicalRangeChange(() => ordenarEtiquetas());
    chart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      if (r) document.getElementById('zoom-info').textContent = `${Math.max(1, Math.round(r.to - r.from))} velas`;
      if (!G.dibujando) botonPresente();               // mientras se redibuja, el rango pasa por estados intermedios
    });
    // si el contenedor cambia de tamaño (o recién tiene ancho) y el usuario no tocó el gráfico, se vuelve a centrar
    if ('ResizeObserver' in window) { let w0 = 0; new ResizeObserver((en) => { const w = Math.round(en[0].contentRect.width); if (!w || w === w0) return; w0 = w; if (G.centro && !G.dibujando) requestAnimationFrame(() => { if (G.centro && !G.dibujando) rangoCentrado(); }); }).observe(box); }
    // al arrastrar o hacer zoom con la mano, el autoescalado normal (no se pelea con el gesto)
    const sueltaCentro = () => { if (G.centro) { G.centro = false; try { chart.priceScale('right').applyOptions({ autoScale: true }); } catch (e) { /* sin escala */ } } };
    box.addEventListener('wheel', (e) => { if (e.isTrusted) sueltaCentro(); }, { passive: true });
    box.addEventListener('pointermove', (e) => { if (e.buttons && e.isTrusted) sueltaCentro(); });
    axisTouch(box);
    dibInput(box);
    fibInput(box);
    medirInput(box);
    G.cdTimer = setInterval(() => {
      if (!G.d || !G.d.live) return;
      const left = Math.max(0, Math.round((G.d.closeAt - Date.now()) / 1000));
      const hh = Math.floor(left / 3600), mi = Math.floor((left % 3600) / 60), se = left % 60;
      G.cd = hh >= 24 ? `${Math.floor(hh / 24)} d ${hh % 24} h` : hh ? `${hh}:${p2(mi)}:${p2(se)}` : `${p2(mi)}:${p2(se)}`;
      G.over.update();
    }, 1000);
    Object.assign(G, { chart, box, P, tf: null, anim: null });
  }

  // leyenda de la vela bajo la mira (sin mira: la ultima), con medias, volumen, RSI y MACD
  function legend(i) {
    const d = G.d; if (!d) return;
    let b = null, fut = false;
    if (i !== null && i !== undefined && i >= 0) {
      if (i < d.all.length) b = d.all[i];
      else { const k = i - d.lastIdx; b = d.ghosts.find((g) => g.k === k) || null; fut = !!b; }
    }
    if (!b) b = d.all[d.all.length - 1];
    const P = G.P, col = b.c >= b.o ? P.up : P.dn;
    const kv = (k, v, c) => { const sp = el('span'); const bb = el('b', '', v); bb.style.color = c || col; sp.append(k, bb); return sp; };
    const row1 = el('div', 'ab-ohlc-r');
    const head = fut ? `Futura ${b.k} · ${SCEN_TXT[S.scen]}` : `${MON()}USDT · ${TF_TXT[S.tf]}`;
    row1.append(el('span', 'ab-ohlc-t', head));
    const ch = el('b', '', sg((b.c / b.o - 1) * 100)); ch.style.color = col;
    if (d.narrow) row1.append(kv('C', fp(b.c)), ch);
    else row1.append(kv('A', fp(b.o)), kv('Máx', fp(b.h)), kv('Mín', fp(b.l)), kv('C', fp(b.c)), ch);
    const rows = [row1], toca = i !== null && i !== undefined && i >= 0;
    if (d.narrow && !toca) { G.leg.replaceChildren(row1); return legendOsc(b, fut); }
    if (d.narrow && !fut) { const r = el('div', 'ab-ohlc-r'); r.append(kv('Máx', fp(b.h)), kv('Mín', fp(b.l))); rows.push(r); }
    if (!fut) {
      const r2 = el('div', 'ab-ohlc-r');
      if (S.layers.ema && b.e20 !== null) r2.append(kv('EMA 20 ', fp(b.e20), P.c0), kv('EMA 50 ', b.e50 === null ? '—' : fp(b.e50), P.c1), ...(b.e200 === null || b.e200 === undefined ? [] : [kv('EMA 200 ', fp(b.e200), alpha(P.fg, 0.75))]));
      r2.append(kv('Vol ', `${f1(b.v)}`, alpha(col, 1)));
      rows.push(r2);
    }
    G.leg.replaceChildren(...rows);
    legendOsc(b, fut);
  }
  function legendOsc(b, fut) {
    const d = G.d, P = G.P;
    const kv = (k, v, c) => { const sp = el('span'); const bb = el('b', '', v); bb.style.color = c; sp.append(k, bb); return sp; };
    if (G.legO.length) {
      const ob = fut ? null : b.rsi !== null && b.rsi !== undefined ? b : d.lastOsc;
      // arriba de cada panel: la suma de los altos de los paneles de arriba (y 1 px por cada separador)
      const hgt = G.legO.map((_, k) => { try { return G.chart.paneSize(k).height; } catch (e) { return 0; } }).concat(0);
      G.legO.forEach((e, j) => {
        const k = j + 1;
        e.style.top = `${hgt.slice(0, k).reduce((a, b) => a + b, 0) + k + 5}px`;
        if (e.dataset.k === 'delta' || e.dataset.k === 'cvd') { legendFlujo(e, b, fut); return; }
        if (e.dataset.k === 'rsi') {
          const rv = ob ? ob.rsi : null;
          e.replaceChildren(el('span', 'ab-ohlc-t', 'RSI 14'), kv('', rv === null ? '—' : f1(rv), P.c2),
            el('span', '', rv === null ? '' : rv >= 70 ? 'sobrecompra' : rv <= 30 ? 'sobreventa' : ''));
        } else {
          const fM = (v) => (v === null || v === undefined ? '—' : v === 0 ? '0' : Math.abs(v) >= 100 ? f0(v) : Math.abs(v) >= 1 ? f1(v) : ar.format(',.4f')(v));
          const parts = [el('span', 'ab-ohlc-t', 'MACD 12 26 9')];
          if (ob) parts.push(kv('', fM(ob.macd), P.c0), kv('', fM(ob.sig), P.c1), kv('', fM(ob.hist), ob.hist >= 0 ? P.up : P.dn));
          if (ob === d.lastOsc && d.cruce) parts.push(el('span', '', d.cruce));
          e.replaceChildren(...parts);
        }
      });
    }
  }

  // leyendas de los paneles de flujo: el valor de la vela que se mira (o el ultimo)
  function legendFlujo(e, b, fut) {
    const f = G.flS, P = G.P; if (!f) return;
    const kv = (k, v, c) => { const sp = el('span'); const bb = el('b', '', v); bb.style.color = c; sp.append(k, bb); return sp; };
    const en = (arr) => { if (!arr.length) return null; if (fut || !b) return arr[arr.length - 1].value; const t = T2(b.t), x = arr.find((q) => q.time === t); return x ? x.value : null; };
    if (e.dataset.k === 'delta') {
      const v = en(f.delta);
      e.replaceChildren(el('span', 'ab-ohlc-t', 'Delta'), kv('', v === null ? '—' : usdSg(v), v === null ? P.mute : v >= 0 ? P.up : P.dn),
        el('span', '', v === null ? 'sin datos de Binance' : v >= 0 ? 'compraron más a mercado' : 'vendieron más a mercado'));
    } else {
      const cp = en(f.cvdP), cs = en(f.cvdS), oi = en(f.oi);
      e.replaceChildren(el('span', 'ab-ohlc-t', 'CVD'), kv('perp ', cp === null ? '—' : usdC(cp), alpha(P.fg, 0.9)), kv('spot ', cs === null ? '—' : usdC(cs), FL_SPOT),
        kv('OI ', oi === null ? '—' : usdC(oi).replace('+', ''), FL_OI));
    }
  }
  function onCross(p) {
    const d = G.d; if (!d) return;
    G.hover = !!(p && p.point);
    if (!p || !p.point || p.logical === undefined) { legend(null); G.tip.hidden = true; return; }
    legend(Math.round(p.logical));
    // sobre las barras de liquidaciones: cuantos USD se liquidan en ese precio
    const pw = G.chart.paneSize(0).width;
    if (S.layers.liq && G.liqW && (p.paneIndex === 0 || p.paneIndex === undefined) && p.point.x > pw - G.liqW) {
      const pr = G.c.coordinateToPrice(p.point.y);
      const r = pr === null ? null : d.liq.reduce((a, z) => (!a || Math.abs(z.p - pr) < Math.abs(a.p - pr) ? z : a), null);
      if (r && Math.abs(r.p - pr) / pr < 0.004) {
        const g = el('div', 'ab-tip-g');
        g.append(el('span', 'ab-tip-d', 'Longs que se liquidan'), el('span', '', M(r.l)), el('span', 'ab-tip-d', 'Shorts que se liquidan'), el('span', '', M(r.s)));
        G.tip.replaceChildren(el('div', 'ab-tip-d', `Si ${MON()} llega a ≈ ${fp(r.p)} (${sg((r.p / d.price - 1) * 100, 1)})`), g,
          el('div', 'ab-tip-d', 'Estimación con open interest de la última semana'));
        G.tip.hidden = false;
        G.tip.style.left = `${Math.max(4, p.point.x - G.tip.offsetWidth - 14)}px`; G.tip.style.top = `${Math.max(4, p.point.y - 30)}px`;
        return;
      }
    }
    G.tip.hidden = true;
  }

  // el foco de "Que estas viendo": lo señalado queda encendido y el resto se apaga
  function applyFocus() {
    if (!G.chart || !G.d) return;
    const k = S.focus, P = G.P;                       // lo encendido: un Set de claves (o null)
    const set = new Set(); if (k && S.exCandles) k.forEach((x) => { if (S.exCandles[x]) S.exCandles[x].forEach((t) => set.add(t)); });
    const dim = (c, key) => (k && !k.has(key) ? alpha(c, 0.15) : c);
    if (k || G.wasFocus) {
      G.c.setData(G.d.cdata.map((b) => barra(!k || set.has(b.ms) ? b.bar
        : { ...b.bar, color: alpha(b.bar.close >= b.bar.open ? P.up : P.dn, 0.15), wickColor: alpha(b.bar.close >= b.bar.open ? P.up : P.dn, 0.15) })));
      G.wasFocus = !!k;
    }
    G.e20.applyOptions({ color: dim(P.c0, 'ema') }); G.e50.applyOptions({ color: dim(P.c1, 'ema') }); G.e200.applyOptions({ color: dim(alpha(P.fg, 0.7), 'ema') });
    G.bbU.applyOptions({ color: dim(alpha(P.mute, 0.4), 'bb') }); G.bbL.applyOptions({ color: dim(alpha(P.mute, 0.4), 'bb') });
    G.ghost.applyOptions({ visible: !k || k.has('futuro') });
    if (G.fl) { G.fl.cvdP.applyOptions({ color: dim(alpha(P.fg, 0.85), 'flujo') }); G.fl.cvdS.applyOptions({ color: dim(FL_SPOT, 'flujo') }); G.fl.oi.applyOptions({ color: dim(FL_OI, 'flujo') }); }
    G.under.update(); G.over.update();
  }

  // EMA 20, 50 y 200 de la vela en curso con su precio de ahora (como el grafico del exchange): la de la vela anterior
  // ya cerrada mas el cierre de ahora. Antes quedaban con el precio del ultimo analisis, y en una vela nueva no habia
  // EMA hasta el analisis siguiente (la linea terminaba una vela antes)
  function emaVivo(prev, c) {
    const o = {};
    [['e20', 20], ['e50', 50], ['e200', 200]].forEach(([k, n]) => {
      if (prev && prev[k] !== null && prev[k] !== undefined) o[k] = c * 2 / (n + 1) + prev[k] * (1 - 2 / (n + 1));
    });
    return o;
  }

  (function () {
    const b = document.getElementById('tipo-btn');
    const pinta = () => { b.setAttribute('aria-pressed', String(S.linea)); b.setAttribute('aria-label', S.linea ? 'Ver velas' : 'Ver línea');
      b.title = S.linea ? 'Ver velas' : 'Ver línea'; document.getElementById('grafico').classList.toggle('ab-modo-linea', S.linea); };
    pinta();
    b.addEventListener('click', () => {
      S.linea = !S.linea; try { localStorage.setItem(LINEA_K, S.linea ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
      pinta(); if (S.rows) drawChart(S.rows, S.sum);
    });
  })();

  // ---------- reproducir: rebobina el lapso elegido y pasa las velas en camara rapida con lo que decia la app ----------
  // Las predicciones: las del historial constante del servidor (Render analiza cada 20 s y las sube a la rama historial
  // del repositorio: historial.py; solo BTC) mas las que guardo este telefono (worker.js, "registro"). Cada una: la
  // chance de que suba en h velas, el rango del 80%, el precio mas probable y los objetivos de arriba y de abajo con
  // su chance de tocarlos (las guardadas antes de nov 2026 traen solo chance y rango). La ficha muestra lo que dijo y
  // lo que va pasando: a que objetivo llego y cuando, maximo, minimo y cierre. Solo se mira: no cambia el analisis.
  (function () {
    const btn = document.getElementById('repro-btn'), pan = document.getElementById('repro'), fondo = document.getElementById('repro-fondo');
    const $ = (id) => document.getElementById(id);
    const LAPSOS = [['hoy', 'Hoy'], ['6h', '6 h'], ['12h', '12 h'], ['24h', '24 h'], ['3d', '3 días'], ['7d', '7 días'], ['30d', '30 días'], ['elegir', 'Elegir…']];
    const HORAS = { '6h': 6, '12h': 12, '24h': 24, '3d': 72, '7d': 168, '30d': 720 };
    const TFS = ['5m', '15m', '30m', '1h', '4h', '1d'], MAX_VELAS = 1000;
    const HIST = 'https://raw.githubusercontent.com/DiegoAdrian97/BTCAnalyzer/historial/historial/BTC';
    const R = { ch: null, serie: null, marcas: null, lineas: [], B: [], preds: [], i: 0, play: true, vel: 1, timer: 0, lapso: '24h', tf: '15m', fija: null, carga: 0 };
    const opt = { ...tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
    const hhmm = (ms, conDia) => new Date(ms).toLocaleString('es-AR', conDia ? { day: '2-digit', month: '2-digit', ...opt } : opt);
    const enLocal = (ms) => new Date(ms - 3 * 36e5).toISOString().slice(0, 16);
    const deLocal = (v) => Date.parse(`${v}${v.length > 16 ? '' : ':00'}-03:00`);
    const plazoTxt = (min) => (min < 60 ? `${min} min` : min % 1440 === 0 ? `${min / 1440} día${min > 1440 ? 's' : ''}` : `${Math.round(min / 60)} h`);
    const pct = (a, b) => `${a >= b ? '+' : '−'}${ar.format('.2f')(Math.abs((a / b - 1) * 100))}%`;
    const ms = () => TF_MIN[R.tf] * 6e4;
    const conDia = () => TF_MIN[R.tf] >= 60 || R.B.length && new Date(R.B[0].t).toLocaleDateString('en-CA', tz) !== new Date().toLocaleDateString('en-CA', tz);

    $('repro-lapsos').append(...LAPSOS.map(([k, t]) => { const b = el('button', 'ab-chipbtn', t); b.type = 'button'; b.dataset.k = k; b.setAttribute('aria-pressed', 'false'); return b; }));

    const tfAuto = (desde, hasta) => TFS.find((tf) => (hasta - desde) / (TF_MIN[tf] * 6e4) <= 200) || '1d';
    function rango(k) {
      const hasta = Date.now();
      if (k === 'hoy') { const h0 = Math.floor((hasta - 3 * 36e5) / 864e5) * 864e5 + 3 * 36e5; return [Math.min(h0, hasta - 36e5), hasta]; }   // medianoche de UTC-3
      return [hasta - HORAS[k] * 36e5, hasta];
    }

    // velas del lapso: de Binance (cualquier lapso, de a 1500); si no responde, las que tiene el analisis (300 por temporalidad)
    async function velas(tf, desde, hasta) {
      const m = TF_MIN[tf] * 6e4, sym = `${MON()}USDT`, out = [];
      try {
        for (let t = Math.floor(desde / m) * m; t < hasta && out.length < MAX_VELAS + 1500;) {
          const k = await (await fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${tf === '1d' ? '1d' : tf}&startTime=${t}&endTime=${hasta}&limit=1500`, { signal: AbortSignal.timeout(10000) })).json();
          if (!Array.isArray(k) || !k.length) break;
          k.forEach((r) => out.push({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4] }));
          t = +k[k.length - 1][0] + m;
          if (k.length < 1500) break;
        }
      } catch (e) { out.length = 0; }
      if (out.length) return out;
      return pick(S.rows, 'vela', tf).map((r) => ({ t: num(r.t), o: num(r.o), h: num(r.h), l: num(r.l), c: num(r.c) }))
        .filter((b) => b.t >= desde - m && b.t <= hasta).sort((a, b) => a.t - b.t);
    }
    // historial del servidor: un archivo por temporalidad y dia (UTC). Columnas: t,h,precio,sube,min,max,mediana,obj_arriba,obj_abajo,toca_arriba,toca_abajo,primero_arriba,fuerte,prob_fuerte,prob_normal,umbral_fuerte,toca_arriba_sin_vivo,toca_abajo_sin_vivo,primero_sin_vivo
    // (toca_arriba, toca_abajo y primero_arriba son lo MOSTRADO, con el ajuste en vivo: es lo que se reproduce; las _sin_vivo las usa medir_vivo.py)
    async function historial(tf, desde, hasta) {
      if (MON() !== 'BTC') return [];
      const dias = [];
      for (let d = Math.floor(desde / 864e5) * 864e5; d <= hasta; d += 864e5) dias.push(new Date(d).toISOString().slice(0, 10));
      const txt = await Promise.all(dias.slice(-62).map((d) => fetch(`${HIST}/${tf}/${d}.csv`, { signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.text() : '')).catch(() => '')));
      const n = (x) => (x === '' || x === undefined ? null : +x), out = [];
      txt.forEach((t) => t.split('\n').slice(1).forEach((l) => {
        const c = l.split(','); if (c.length < 6) return;
        out.push([+c[0], tf, +c[1], +c[2], +c[3], n(c[4]), n(c[5]), c.length > 6 ? { m: n(c[6]), a: n(c[7]), b: n(c[8]), ta: n(c[9]), tb: n(c[10]), pa: n(c[11]), f: c[12] || null, pf: n(c[13]), pn: n(c[14]), u: n(c[15]) } : undefined]);
      }));
      return out;
    }

    function armarGrafico() {
      if (R.ch) return;
      const P = G.P || pal();
      R.ch = LW.createChart($('repro-chart'), { autoSize: true, layout: { background: { type: 'solid', color: 'rgba(0,0,0,0)' }, textColor: P.mute, fontFamily: cssv('--font-anthropic-sans'), attributionLogo: false },
        grid: { vertLines: { visible: false }, horzLines: { visible: false } }, rightPriceScale: { borderVisible: false }, crosshair: { mode: 0 },
        timeScale: { borderVisible: false, timeVisible: true, shiftVisibleRangeOnNewBar: false, rightOffset: 0, tickMarkFormatter: ticAR }, handleScroll: false, handleScale: false,
        localization: { priceFormatter: (v) => fp(v), timeFormatter: (t) => hhmm(t * 1000, true) } });
      R.serie = R.ch.addSeries(LW.CandlestickSeries, { upColor: P.up, downColor: P.dn, wickUpColor: P.up, wickDownColor: P.dn, borderVisible: false,
        priceLineVisible: false, lastValueVisible: true, autoscaleInfoProvider: () => (R.min ? { priceRange: { minValue: R.lo, maxValue: R.hi } } : null) });
      R.marcas = LW.createSeriesMarkers(R.serie, []);
      // tocar el grafico elige la prediccion mas cercana (de las que ya se ven)
      R.ch.subscribeClick((pr) => {
        if (!pr || pr.time === undefined) return;
        const t = pr.time * 1000, vis = R.preds.filter((q) => q.i <= R.i);
        if (!vis.length) return;
        R.fija = vis.reduce((a, q) => (Math.abs(R.B[q.i].t - t) < Math.abs(R.B[a.i].t - t) ? q : a));
        dibujar();
      });
    }

    async function cargar(desde, hasta, tfElegido) {
      armarGrafico(); pausar();
      const n = ++R.carga;
      R.tf = tfElegido || tfAuto(desde, hasta);
      const m = ms();
      let nota = '';
      if ((hasta - desde) / m > MAX_VELAS) { desde = hasta - MAX_VELAS * m; nota = `Con velas de ${R.tf} se muestran las últimas ${MAX_VELAS} (desde ${hhmm(desde, true)}).`; }
      $('repro-hora').textContent = 'Cargando…'; $('repro-nota').textContent = ''; $('rf-grid').replaceChildren(); $('rf-tit').textContent = '—'; $('rf-est').textContent = '';
      const [B, hist, local] = await Promise.all([velas(R.tf, desde, hasta), historial(R.tf, desde - m, hasta + m),
        window.abRegistro ? window.abRegistro(R.tf, desde - m, hasta + m) : []]);
      if (n !== R.carga) return;                     // eligieron otro lapso mientras cargaba
      R.B = B.filter((b) => b.t >= desde - m && b.t <= hasta);
      if (!R.B.length) { $('repro-hora').textContent = 'No hay velas de ese lapso.'; return; }
      if (R.B[0].t > desde + m) nota = `Con velas de ${R.tf} hay datos desde ${hhmm(R.B[0].t, true)}: se muestra desde ahí.`;
      R.min = Math.min(...R.B.map((b) => b.l)); R.max = Math.max(...R.B.map((b) => b.h)); R.lo = R.min; R.hi = R.max;
      // las del servidor y las del telefono juntas (la misma vela y horizonte una sola vez: gana la que trae objetivos)
      const una = new Map();
      hist.concat(local).forEach((r) => { const k = `${r[0]}|${r[2]}`, ya = una.get(k); if (!ya || (!ya[7] && r[7])) una.set(k, r); });
      const log = [...una.values()], idx = new Map(R.B.map((b, i) => [b.t, i]));
      // un solo horizonte (el que mas predicciones tiene; si empatan, el mas corto): mezclados no se entienden
      const porH = new Map(); log.forEach((r) => porH.set(r[2], (porH.get(r[2]) || 0) + 1));
      R.hMin = [...porH.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map((x) => x[0])[0] || 0;
      // [t, tf, h, precio, % sube, rango bajo, rango alto, extras]: hecha al cierre de la vela que abre en t - ms
      R.preds = log.filter((r) => r[2] === R.hMin && idx.has(r[0] - m)).map((r) => {
        const i = idx.get(r[0] - m), fin = idx.get(r[0] + (r[2] - 1) * m), x = r[7] || {};
        return { i, fin: fin === undefined ? null : fin, h: r[2], p: r[3], pr: r[4], lo: r[5], hi: r[6], m: x.m, a: x.a, b: x.b, ta: x.ta, tb: x.tb, pa: x.pa,
          f: x.f || null, pf: x.pf, pn: x.pn, u: x.u };
      }).sort((a, b) => a.i - b.i);
      R.nota = nota + (R.preds.length ? '' : ' En este lapso no hay predicciones guardadas: se ven solo las velas.');
      $('repro-sub').textContent = `${R.B.length} velas de ${R.tf} · ${hhmm(R.B[0].t, true)} → ${hhmm(R.B[R.B.length - 1].t + m, true)} · ${R.preds.length === 1 ? '1 predicción' : `${R.preds.length} predicciones`}`;
      $('repro-pos').max = R.B.length - 1;
      R.ch.timeScale().applyOptions({ timeVisible: TF_MIN[R.tf] < 1440 });
      R.fija = null; R.i = 0; dibujar();
      reproducir();
    }

    // lo que fue pasando con una prediccion hasta la vela i: maximo, minimo, cuando toco cada objetivo, cierre
    function seguir(q, i) {
      const hasta = Math.min(i, q.fin === null ? R.B.length - 1 : q.fin);
      let hi = -Infinity, lo = Infinity, tA = null, tB = null;
      for (let k = q.i + 1; k <= hasta; k++) {
        const b = R.B[k]; hi = Math.max(hi, b.h); lo = Math.min(lo, b.l);
        if (q.a && tA === null && b.h >= q.a) tA = k;
        if (q.b && tB === null && b.l <= q.b) tB = k;
      }
      const listo = q.fin !== null && q.fin <= i, cierre = hasta > q.i ? R.B[hasta].c : null;
      return { listo, hasta, hi, lo, tA, tB, cierre, velas: hasta - q.i, acerto: listo && q.pr !== 50 ? (q.pr > 50) === (cierre > q.p) : null };
    }
    // movimiento fuerte: en la hora siguiente a la prediccion, ¿el rango (maximo - minimo) paso el doble del normal (u)?
    // Con velas de mas de 1 h no se ve esa hora sola: no se juzga
    function fuerte(q, i) {
      if (!q.f || !q.u) return null;
      const m = ms(), t0 = R.B[q.i].t + m, t1 = t0 + 36e5;
      if (m > 36e5) return { f: q.f, sinVer: true };
      let hi = -Infinity, lo = Infinity, ult = null;
      for (let k = q.i + 1; k < R.B.length && R.B[k].t + m <= t1; k++) { if (k > i) break; hi = Math.max(hi, R.B[k].h); lo = Math.min(lo, R.B[k].l); ult = k; }
      const fin = R.B.findIndex((b) => b.t + m >= t1), listo = fin !== -1 && fin <= i;
      const mov = ult === null ? null : ((hi - lo) / q.p) * 100, hubo = mov !== null && mov >= q.u;
      const acerto = !listo && !hubo ? null : q.f === 'media' ? null : (q.f === 'alta') === hubo;
      return { f: q.f, mov, hubo, listo: listo || hubo, acerto: listo || hubo ? acerto : null, fin };
    }
    const celda = (cls, ...hijos) => { const e = el('span', cls); hijos.forEach((h) => e.append(typeof h === 'string' ? document.createTextNode(h) : h)); return e; };
    function ficha(q, i) {
      const g = $('rf-grid'), m = ms();
      g.replaceChildren();
      if (!q) {
        $('rf-tit').textContent = R.preds.length ? 'Todavía sin predicción en este lapso' : 'Sin predicciones guardadas';
        $('rf-est').textContent = R.preds.length ? 'Aparece cuando la reproducción llega a la primera.' : 'Se ven solo las velas.';
        return;
      }
      const f = seguir(q, i), plazo = plazoTxt(q.h * TF_MIN[R.tf]);
      $('rf-tit').textContent = `Predicción de las ${hhmm(R.B[q.i].t + m, conDia())} · a ${plazo}`;
      $('rf-est').textContent = f.listo ? `Terminó a las ${hhmm(R.B[q.fin].t + m, conDia())}` : f.velas > 0 ? `En curso: van ${f.velas} de ${q.h} velas` : 'Recién hecha';
      const fila = (k, v, r, cls) => g.append(celda('k', k), celda('v', ...v), celda(`r ${cls || ''}`, ...r));
      const B_ = (x) => el('b', '', x);
      fila('Precio al predecir', [B_(fp(q.p))], f.cierre !== null ? [f.listo ? 'Cerró en ' : 'Ahora ', B_(fp(f.cierre)), ` (${pct(f.cierre, q.p)})`] : ['—'], 'va');
      const lado = q.pr > 50 ? 'suba' : q.pr < 50 ? 'baje' : null;
      fila('Dirección', [B_(`${ar.format('.0f')(lado === 'baje' ? 100 - q.pr : q.pr)}%`), lado ? ` de que ${lado}` : ' (pareja)'],
        f.acerto === null ? [f.listo ? 'Sin dirección que juzgar' : 'Se sabe al final del plazo'] : [f.acerto ? '✓ Acertó: terminó ' : '✗ Terminó ', f.cierre > q.p ? 'arriba' : 'abajo'],
        f.acerto === null ? 'va' : f.acerto ? 'si' : 'no');
      if (q.pe ?? q.m) fila(q.pe ? 'Cierre estimado' : 'Mediana histórica', [B_(fp(q.pe ?? q.m))], f.listo ? ['Cerró a ', B_(pct(f.cierre, q.pe ?? q.m).replace(/^[+−]/, '')), ' de ese precio'] : ['—'], 'va');
      if (q.lo) {
        const adentro = f.listo ? f.cierre >= q.lo && f.cierre <= q.hi : null;
        fila('Rango del 80%', [B_(`${fp(q.lo)}–${fp(q.hi)}`)], adentro === null ? ['Se sabe al final del plazo'] : [adentro ? '✓ Cerró adentro' : '✗ Cerró afuera'], adentro === null ? 'va' : adentro ? 'si' : 'no');
      }
      const obj = (nombre, nivel, chance, t, extremo, arriba) => {
        if (!nivel) return;
        const r = t !== null ? ['✓ Llegó a las ', B_(hhmm(R.B[t].t, conDia()))]
          : f.velas > 0 ? [f.listo ? '✗ No llegó: ' : 'Todavía no: ', `${arriba ? 'máximo' : 'mínimo'} `, B_(fp(extremo)), ` (le falta ${pct(nivel, extremo).replace(/^[+−]/, '')})`] : ['—'];
        fila(nombre, [B_(fp(nivel)), chance !== null && chance !== undefined ? ` · chance de tocarlo ${ar.format('.0f')(chance)}%` : ''], r, t !== null ? 'si' : f.listo ? 'no' : 'va');
      };
      obj('Objetivo ↑', q.a, q.ta, f.tA, f.hi, true);
      obj('Objetivo ↓', q.b, q.tb, f.tB, f.lo, false);
      if (q.pa !== null && q.pa !== undefined && q.a && q.b) {
        const pri = f.tA !== null && (f.tB === null || f.tA < f.tB) ? 'arriba' : f.tB !== null && (f.tA === null || f.tB < f.tA) ? 'abajo' : f.tA !== null ? 'los dos en la misma vela' : null;
        const decia = q.pa >= 50 ? 'arriba' : 'abajo';
        fila('Qué tocaba primero', [B_(`${decia} ${ar.format('.0f')(Math.max(q.pa, 100 - q.pa))}%`)],
          pri ? [pri === decia ? '✓ ' : pri.startsWith('los') ? '' : '✗ ', `Tocó primero ${pri}`] : [f.listo ? 'No tocó ninguno' : 'Todavía ninguno'],
          pri ? (pri === decia ? 'si' : pri.startsWith('los') ? 'va' : 'no') : 'va');
      }
      const fz = fuerte(q, i);
      if (fz) {
        const dijo = fz.f === 'alta' ? 'Sí' : fz.f === 'media' ? 'Puede' : 'No';
        const r = fz.sinVer ? ['Con velas de más de 1 h no se ve la hora siguiente']
          : fz.mov === null ? ['—']
          : fz.hubo ? [fz.acerto === true ? '✓ ' : fz.acerto === false ? '✗ ' : '', 'Hubo: se movió ', B_(`${ar.format('.2f')(fz.mov)}%`), ` (fuerte desde ${ar.format('.2f')(q.u)}%)`]
          : fz.listo ? [fz.acerto === true ? '✓ ' : fz.acerto === false ? '✗ ' : '', 'No hubo: se movió ', B_(`${ar.format('.2f')(fz.mov)}%`), ` (fuerte desde ${ar.format('.2f')(q.u)}%)`]
          : ['Va ', B_(`${ar.format('.2f')(fz.mov)}%`), ` de ${ar.format('.2f')(q.u)}%`];
        fila('Movimiento fuerte (1 h)', [B_(dijo), q.pf !== null && q.pf !== undefined ? ` · chance ${ar.format('.0f')(q.pf)}%${q.pn ? ` (lo normal ${ar.format('.0f')(q.pn)}%)` : ''}` : ''], r,
          fz.acerto === true ? 'si' : fz.acerto === false ? 'no' : 'va');
      }
      if (q.a === undefined) g.append(el('span', 'ab-rf-vacia', 'Guardada antes de que se anotaran los objetivos y el movimiento fuerte: solo chance y rango.'));
      else if (!q.f) g.append(el('span', 'ab-rf-vacia', 'Guardada antes de que se anotara el movimiento fuerte.'));
    }

    function dibujar() {
      const i = R.i, P = G.P || pal(), m = ms();
      const vistas = R.preds.filter((q) => q.i <= i);
      const sel = R.fija && R.fija.i <= i ? R.fija : vistas[vistas.length - 1];
      if (R.fija && R.fija.i > i) R.fija = null;
      $('rf-auto').hidden = !R.fija;
      // la escala: el lapso y los niveles de la prediccion elegida
      const niv = sel ? [sel.a, sel.b, sel.lo, sel.hi].filter((x) => x) : [];
      R.lo = Math.min(R.min, ...niv); R.hi = Math.max(R.max, ...niv);
      R.serie.setData(R.B.slice(0, i + 1).map((b) => ({ time: b.t / 1000, open: b.o, high: b.h, low: b.l, close: b.c })));
      R.ch.timeScale().setVisibleLogicalRange({ from: -1, to: R.B.length });
      $('repro-pos').value = i;
      // marcas: las que se jugaban (55% o mas para un lado), a lo sumo unas 40 repartidas; la elegida siempre, mas grande,
      // y donde toco sus objetivos
      const jug = R.preds.filter((q) => q.pr >= 55 || q.pr <= 45), cada = Math.max(1, Math.ceil(jug.length / 40));
      const mk = vistas.filter((q) => q === sel || ((q.pr >= 55 || q.pr <= 45) && jug.indexOf(q) % cada === 0)).map((q) => {
        const f = seguir(q, i), sube = q.pr >= 55, baja = q.pr <= 45;
        return { time: R.B[q.i].t / 1000, position: sube ? 'belowBar' : 'aboveBar', shape: sube ? 'arrowUp' : baja ? 'arrowDown' : 'circle', size: q === sel ? 1.3 : 0.6,
          color: f.acerto === null ? (sube ? P.up : baja ? P.dn : P.mute) : f.acerto ? P.up : P.dn, text: q === sel ? (f.acerto === null ? 'esta' : f.acerto ? '✓ esta' : '✗ esta') : f.acerto === null ? '' : f.acerto ? '✓' : '✗' };
      });
      // donde avisaba movimiento fuerte (el primer aviso de cada racha), con lo que paso
      let antes = null;
      vistas.forEach((q) => {
        if (q.f === 'alta' && antes !== 'alta') {
          const fz = fuerte(q, i);
          mk.push({ time: R.B[q.i].t / 1000, position: 'aboveBar', shape: 'square', size: 0.5, color: cssv('--color-warn'),
            text: fz && fz.acerto === true ? '⚡✓' : fz && fz.acerto === false ? '⚡✗' : '⚡' });
        }
        antes = q.f;
      });
      if (sel) {
        const f = seguir(sel, i);
        if (f.tA !== null) mk.push({ time: R.B[f.tA].t / 1000, position: 'aboveBar', shape: 'circle', size: 0.7, color: P.up, text: 'obj ↑' });
        if (f.tB !== null) mk.push({ time: R.B[f.tB].t / 1000, position: 'belowBar', shape: 'circle', size: 0.7, color: P.dn, text: 'obj ↓' });
      }
      R.marcas.setMarkers(mk.sort((a, b) => a.time - b.time));
      R.lineas.forEach((l) => R.serie.removePriceLine(l)); R.lineas = [];
      if (sel) {
        const linea = (price, color, title, st) => price && R.lineas.push(R.serie.createPriceLine({ price, color, lineWidth: 1, lineStyle: st, axisLabelVisible: true, title }));
        linea(sel.p, alpha(P.ink || cssv('--color-fg'), 0.7), 'entrada', LW.LineStyle.Dotted);
        linea(sel.a, P.up, 'obj ↑', LW.LineStyle.Dashed); linea(sel.b, P.dn, 'obj ↓', LW.LineStyle.Dashed);
        linea(sel.lo, alpha(P.mute, 0.8), '80%', LW.LineStyle.SparseDotted); linea(sel.hi, alpha(P.mute, 0.8), '80%', LW.LineStyle.SparseDotted);
      }
      const b = R.B[i];
      $('repro-hora').textContent = `${hhmm(b.t + m, conDia())} · ${fp(b.c)}`;
      const res = R.preds.filter((q) => q.fin !== null && q.fin <= i && q.pr !== 50), bien = res.filter((q) => seguir(q, i).acerto).length;
      $('repro-nota').textContent = R.nota || '';
      $('repro-res').replaceChildren();
      if (res.length) $('repro-res').append('Hasta acá: acertó la dirección en ', el('b', '', `${bien} de ${res.length}`), ` (${ar.format('.0f')((bien / res.length) * 100)}%) de las predicciones a ${plazoTxt(R.hMin * TF_MIN[R.tf])} que ya terminaron.`);
      // movimiento fuerte: una vez por hora (todas las de la misma hora dicen lo mismo)
      if (ms() <= 36e5) {
        const porHora = new Map();
        R.preds.forEach((q) => { if (q.f && q.u && q.i <= i) { const k = Math.floor((R.B[q.i].t + ms()) / 36e5); if (!porHora.has(k)) porHora.set(k, q); } });
        const js = [...porHora.values()].map((q) => [q, fuerte(q, i)]).filter(([, z]) => z && z.listo);
        const hubo = js.filter(([, z]) => z.hubo), aviso = js.filter(([q]) => q.f === 'alta');
        if (js.length) {
          const sin = hubo.filter(([q]) => q.f !== 'alta').length, puede = hubo.filter(([q]) => q.f === 'media').length;
          $('repro-res').append(el('br'), 'Movimiento fuerte: hubo en ', el('b', '', `${hubo.length} de ${js.length}`), ` hora${js.length === 1 ? '' : 's'}; `,
            ...(aviso.length ? ['avisó ', el('b', '', String(aviso.length)), ` ${aviso.length === 1 ? 'vez' : 'veces'} y acertó ${aviso.filter(([, z]) => z.hubo).length}`] : ['no avisó ninguna']),
            sin ? `; ${sin === 1 ? 'uno vino' : `${sin} vinieron`} sin aviso${puede ? ` (${puede} con "Puede")` : ''}.` : '.');
        }
      }
      ficha(sel, i);
    }
    function paso() {
      if (R.i >= R.B.length - 1) { pausar(); return; }
      R.i += 1; dibujar();
      R.timer = setTimeout(paso, Math.max(35, Math.min(400, 12000 / R.B.length)) / R.vel);
    }
    function reproducir() {
      if (!R.B.length) return;
      if (R.i >= R.B.length - 1) { R.i = 0; R.fija = null; dibujar(); }
      R.play = true; $('repro-play').textContent = '❚❚'; $('repro-play').setAttribute('aria-label', 'Pausar');
      clearTimeout(R.timer); R.timer = setTimeout(paso, reduce ? 600 : 250);
    }
    function pausar() { R.play = false; clearTimeout(R.timer); $('repro-play').textContent = '▶'; $('repro-play').setAttribute('aria-label', 'Reproducir'); }
    function elegirLapso(k) {
      R.lapso = k;
      [...$('repro-lapsos').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
      $('repro-elegir').hidden = k !== 'elegir';
      if (k === 'elegir') {
        if (!$('repro-hasta').value) { $('repro-hasta').value = enLocal(Date.now()); $('repro-desde').value = enLocal(Date.now() - 864e5); }
        $('repro-hasta').max = $('repro-desde').max = enLocal(Date.now());
        return;
      }
      cargar(...rango(k));
    }
    // anterior / siguiente: entre las predicciones que ya se ven (con la reproduccion terminada, todas)
    function mover(d) {
      const vis = R.preds.filter((q) => q.i <= R.i);
      if (!vis.length) return;
      const act = R.fija || vis[vis.length - 1], k = Math.max(0, Math.min(vis.length - 1, vis.indexOf(act) + d));
      R.fija = vis[k]; dibujar();
    }
    function abrir() {
      if (!S.rows) return;
      pan.hidden = false; fondo.hidden = false; document.documentElement.style.overflow = 'hidden'; abFoco(pan, true);
      elegirLapso(R.lapso);
    }
    function cerrar() {
      if (pan.hidden) return;
      pausar(); abFoco(pan, false); pan.hidden = true; fondo.hidden = true; document.documentElement.style.overflow = '';
    }
    btn.addEventListener('click', abrir);
    $('repro-x').addEventListener('click', cerrar); fondo.addEventListener('click', cerrar);
    document.addEventListener('keydown', (e) => {
      if (pan.hidden) return;
      if (e.key === 'Escape') cerrar();
      else if (e.key === 'ArrowLeft' && !e.target.closest('input, select')) mover(-1);
      else if (e.key === 'ArrowRight' && !e.target.closest('input, select')) mover(1);
    });
    $('repro-lapsos').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) elegirLapso(b.dataset.k); });
    $('repro-ver').addEventListener('click', () => {
      const d = deLocal($('repro-desde').value), h = Math.min(Date.now(), deLocal($('repro-hasta').value));
      if (!(d < h)) { $('repro-hora').textContent = '"Desde" tiene que ser antes que "Hasta".'; return; }
      cargar(d, h, $('repro-tf').value || null);
    });
    $('repro-play').addEventListener('click', () => (R.play ? pausar() : reproducir()));
    $('repro-pos').addEventListener('input', (e) => { pausar(); R.i = +e.target.value; dibujar(); });
    $('rf-prev').addEventListener('click', () => mover(-1));
    $('rf-next').addEventListener('click', () => mover(1));
    $('rf-auto').addEventListener('click', () => { R.fija = null; dibujar(); });
    $('repro-vel').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      R.vel = +b.dataset.v; [...$('repro-vel').children].forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (R.play) { clearTimeout(R.timer); R.timer = setTimeout(paso, 50); }
    });
    // con el tema cambia la paleta: el grafico se rearma al abrir de nuevo
    new MutationObserver(() => { if (R.ch && pan.hidden) { R.ch.remove(); R.ch = null; } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  })();

  // ---------- mapa de liquidaciones (panel aparte), al estilo de Coinglass / mapaliquidaciones.com ----------
  // Estimacion propia con datos publicos (api/liquidaciones.js: open interest de Binance, Bybit y OKX, largos/cortos de
  // Binance y Bybit, liquidaciones reales de OKX). Cada vez que sube el open interest, lo nuevo se reparte entre largos y
  // cortos (segun la proporcion de cuentas) y entre apalancamientos tipicos, al precio medio de esa vela; cada posicion
  // tiene su precio de liquidacion (entrada x (1 -/+ 1/apalancamiento), con 0,5% de margen de mantenimiento). Cuando una
  // vela cruza ese precio, se liquida y la franja se corta; cuando el open interest baja, se cierran en proporcion; y
  // con el tiempo se van cerrando solas (vida media). El color compara cada nivel con el mas cargado de la vista: azul,
  // cian, verde, amarillo, rojo. Cortos arriba del precio, largos abajo. No es una prediccion ni consejo financiero.
  const LiqMapa = (function () {
    const MS = { '5m': 3e5, '15m': 9e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 };
    const VIDA = { '5m': 864e5, '15m': 2 * 864e5, '1h': 5 * 864e5, '4h': 20 * 864e5, '1d': 120 * 864e5 };
    // los apalancamientos de TradingDifferent, con cuanto del open interest nuevo se lleva cada uno (aprox.: el grueso
    // entre 10x y 50x). Se eligen cuales mostrar; los que no, no se suman (no se reparte de nuevo)
    const NIVELES = [[3, 0.06], [5, 0.1], [10, 0.22], [25, 0.27], [50, 0.2], [100, 0.15]];
    const COLOR_X = { 3: '#7dd3fc', 5: '#60a5fa', 10: '#a78bfa', 25: '#f472b6', 50: '#fb923c', 100: '#facc15' };
    const NB0 = 320, MANT = 0.005;
    function serieEn(pares, ms) {     // [[t, valor]] -> valor en cada apertura de vela (el dato de esa vela, o el de la anterior)
      const m = new Map(); pares.forEach(([t, v]) => { m.set(Math.floor(t / ms) * ms, v); });
      return m;
    }
    function simular(d, elegidos) {
      const V = d.velas, n = V.length, ms = MS[d.tf], ver = Math.min(d.ver, n - 1), ini = n - ver;
      let lo = Infinity, hi = -Infinity;
      for (let j = ini; j < n; j++) { lo = Math.min(lo, V[j][3]); hi = Math.max(hi, V[j][2]); }
      const tiers = NIVELES.filter(([x]) => !Array.isArray(elegidos) || elegidos.includes(x)), T = tiers.length;
      // la vista (vLo-vHi) es la de antes; la grilla se estira hasta donde caen los apalancamientos elegidos (3x queda a
      // ~33 %: para verlo hay que arrastrar el eje de precios), con el mismo paso, asi no pierde detalle
      const pad = (hi - lo) * 0.45 + hi * 0.004, vLo = lo - pad, vHi = hi + pad, paso = (vHi - vLo) / NB0;
      const lejos = T ? Math.min(0.36, 1 / Math.min(...tiers.map(([x]) => x)) + 0.01) : 0;
      const gLo = Math.min(vLo, lo * (1 - lejos)), gHi = Math.max(vHi, hi * (1 + lejos));
      const NB = Math.min(2400, Math.ceil((gHi - gLo) / paso));
      const bin = (p) => Math.floor((p - gLo) / paso), precioBin = (k) => gLo + (k + 0.5) * paso;
      const fuentes = Object.values(d.oi).filter((s) => s.length > 1).map((s) => serieEn(s, ms));
      const lsF = Object.values(d.ls).filter((s) => s.length).map((s) => serieEn(s, ms));
      // por apalancamiento (para el perfil apilado): Lt[i] / St[i]; L y S2 son la suma
      const Lt = tiers.map(() => new Float64Array(NB)), St = tiers.map(() => new Float64Array(NB));
      const L = new Float64Array(NB), S2 = new Float64Array(NB), grid = new Float32Array(ver * NB), liqEst = new Float64Array(ver);
      const dec = Math.pow(0.5, ms / VIDA[d.tf]);
      // los exchanges que solo dan el open interest de ahora (Bitget, Hyperliquid, MEXC): lo nuevo se agranda en esa
      // proporcion (como Ind.liqEscala, la misma cuenta que el grafico principal y el analisis)
      let hOi = 0, eOi = 0; Object.values(d.oi).forEach((s) => { if (s.length) hOi += s[s.length - 1][1]; }); Object.values(d.oiAhora || {}).forEach((v) => { if (v > 0) eOi += v; });
      const esc = hOi > 0 ? Math.round(((hOi + eOi) / hOi) * 1e4) / 1e4 : 1;
      let lsUlt = 0.5;
      for (let j = 1; j < n; j++) {
        const [t, , h, l, c] = V[j], tp = V[j - 1][0];
        // 1) lo que cruzo esta vela se liquida (largos con su precio arriba del minimo, cortos debajo del maximo)
        let quemado = 0;
        const kl = Math.max(0, bin(l)), ks = Math.min(NB - 1, bin(h));
        for (let i = 0; i < T; i++) {
          for (let k = kl; k < NB; k++) { quemado += Lt[i][k]; Lt[i][k] = 0; }
          for (let k = 0; k <= ks; k++) { quemado += St[i][k]; St[i][k] = 0; }
        }
        // 2) cambio del open interest, sumando cada exchange (cada uno con su propio cambio)
        let delta = 0, total = 0;
        fuentes.forEach((f) => { const a = f.get(t), b = f.get(tp); if (a !== undefined && b !== undefined) { delta += a - b; total += b; } });
        const f = dec * (delta < 0 && total > 0 ? Math.max(0, 1 + delta / total) : 1);
        for (let i = 0; i < T; i++) for (let k = 0; k < NB; k++) { Lt[i][k] *= f; St[i][k] *= f; }
        // 3) lo nuevo: largos y cortos segun las cuentas, en cada apalancamiento, al precio medio de la vela
        if (delta > 0) {
          const v = lsF.map((m) => m.get(t)).filter((x) => x !== undefined);
          if (v.length) lsUlt = v.reduce((a, b) => a + b, 0) / v.length;
          const e = (h + l + c) / 3;
          tiers.forEach(([lev, w], i) => {
            const pl = e * (1 - 1 / lev + MANT), ps = e * (1 + 1 / lev - MANT), kL = bin(pl), kS = bin(ps);
            if (pl < l && kL >= 0 && kL < NB) Lt[i][kL] += delta * esc * lsUlt * w;
            if (ps > h && kS >= 0 && kS < NB) St[i][kS] += delta * esc * (1 - lsUlt) * w;
          });
        }
        if (j >= ini) {
          const o = (j - ini) * NB;
          for (let k = 0; k < NB; k++) { let v = 0; for (let i = 0; i < T; i++) v += Lt[i][k] + St[i][k]; grid[o + k] = v; }
          liqEst[j - ini] = quemado;
        }
      }
      for (let k = 0; k < NB; k++) for (let i = 0; i < T; i++) { L[k] += Lt[i][k]; S2[k] += St[i][k]; }
      return { V: V.slice(ini), grid, NB, gLo, gHi: gLo + NB * paso, vLo, vHi, paso, ver, L, S: S2, Lt, St, tiers: tiers.map(([x]) => x), liqEst, precioBin, ms };
    }
    // zonas brillantes sobre violeta oscuro, como TradingDifferent: violeta -> magenta -> rojo coral -> naranja ->
    // amarillo -> casi blanco en lo mas cargado; x de 0 a 1
    const STOPS = [[0, [40, 16, 84]], [0.18, [84, 24, 128]], [0.36, [146, 38, 146]], [0.54, [214, 64, 112]], [0.7, [246, 116, 60]],
      [0.84, [252, 186, 52]], [0.94, [253, 230, 110]], [1, [255, 250, 205]]];
    function color(x) {
      for (let i = 1; i < STOPS.length; i++) if (x <= STOPS[i][0]) {
        const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], u = (x - a) / (b - a);
        return ca.map((v, k) => Math.round(v + (cb[k] - v) * u));
      }
      return STOPS[STOPS.length - 1][1];
    }
    // cada columna, difuminada entre niveles vecinos (gaussiana de ~1,6 niveles): franjas continuas en vez de rayas de un
    // pixel. Solo para dibujar: los numeros (al pasar el dedo, el perfil, los totales) salen del mapa sin difuminar
    // el mapa como franjas nitidas (sin difuminar ni escalar una imagen): por cada nivel de precio, tramos de velas
    // seguidas con el mismo tono (Q tonos); se dibujan como rectangulos en pixeles reales de la pantalla
    const Q = 56;
    const TONOS = Array.from({ length: Q + 1 }, (_, q) => { const [r, g, b] = color(q / Q); return [r, g, b]; });
    function imagen(m, minimo) {
      const g = m.grid;
      // el brillo compara con lo mas cargado de la vista inicial (lo lejano de 3x-5x no apaga lo de cerca)
      const k0 = Math.max(0, Math.floor((m.vLo - m.gLo) / m.paso)), k1 = Math.min(m.NB, Math.ceil((m.vHi - m.gLo) / m.paso));
      let mx = 0; for (let c = 0; c < m.ver; c++) for (let k = k0; k < k1; k++) { const v = g[c * m.NB + k]; if (v > mx) mx = v; }
      // estilos por tono: color de la escala y transparencia que sube desde el minimo elegido (sin bordes duros)
      const estilo = TONOS.map(([r, gg, b], q) => { const x = q / Q, u = Math.min(1, Math.max(0, (x - minimo) / Math.max(0.05, 1 - minimo)));
        return `rgba(${r},${gg},${b},${Math.min(0.97, 0.03 + 0.94 * Math.pow(u, 1.35)).toFixed(3)})`; });
      const filas = [];                                              // [k, [c0, c1, tono, ...]]
      if (mx > 0) for (let k = 0; k < m.NB; k++) {
        const tr = []; let c0 = -1, t0 = 0;
        for (let c = 0; c <= m.ver; c++) {
          let t = 0;
          if (c < m.ver) { const x = Math.min(1, Math.pow(g[c * m.NB + k] / mx, 0.8)); if (x > minimo) t = Math.max(1, Math.round(x * Q)); }
          if (t !== t0) { if (t0) tr.push(c0, c - 1, t0); c0 = c; t0 = t; }
        }
        if (tr.length) filas.push([k, tr]);
      }
      return { filas, estilo, mx };
    }
    return { simular, imagen, color, MS, NIVELES, COLOR_X };
  })();

  (function () {
    const $ = (id) => document.getElementById(id), pan = $('lm'), fondo = $('lm-fondo');
    const MON_LM = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'LTC', 'SUI', 'ZEC', 'TRX', 'DOT', 'NEAR', 'APT', 'ARB', 'OP', 'TON', 'HYPE'];
    const LM = { tf: '1h', niveles: [3, 5, 10, 25, 50, 100], minimo: 0.15, perfil: true, datos: null, m: null, img: null, ch: null, serie: null, carga: 0, mon: 'BTC' };
    const sel = $('lm-mon'); sel.append(...MON_LM.map((m) => { const o = el('option', '', m); o.value = m; return o; }));
    const usd = (x) => (x >= 1e9 ? `${ar.format(',.2f')(x / 1e9)} mil M` : x >= 1e6 ? `${ar.format(',.1f')(x / 1e6)} M` : x >= 1e3 ? `${f0(x / 1e3)} mil` : x > 0 ? 'menos de mil' : '0');
    // liquidaciones en vivo: t, lado ('l' largos liquidados, 's' cortos), precio, USD, exchange, cuando llego (para animar)
    const VIVO = { items: [], socks: [], gen: 0, t: 0, quieto: matchMedia('(prefers-reduced-motion: reduce)').matches, raf: 0, lista: 0 };
    // la capa del mapa, detras de las velas (primitiva de Lightweight Charts)
    const capa = {
      _vista: null,
      attached({ chart, series }) { this._ch = chart; this._s = series; },
      updateAllViews() {},
      paneViews() {
        const self = this;
        return [{ zOrder: () => 'bottom', renderer: () => ({ draw() {}, drawBackground(target) {
          if (!LM.img || !LM.m) return;
          const ts = self._ch.timeScale(), m = LM.m, V = m.V;
          const x0 = ts.timeToCoordinate(V[0][0] / 1000), x1 = ts.timeToCoordinate(V[V.length - 1][0] / 1000);
          if (x0 === null || x1 === null) return;
          const bw = V.length > 1 ? (x1 - x0) / (V.length - 1) : 6, tUlt = V[V.length - 1][0];
          // con la vela en vivo, lo que sigue cargado al final se estira hasta ella
          const extra = VIVO.t > tUlt ? Math.round((VIVO.t - tUlt) / m.ms) : 0;
          // franjas en pixeles del dispositivo, redondeadas: bordes nitidos, sin escalar ni difuminar
          target.useBitmapCoordinateSpace(({ context: ctx, bitmapSize, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
            const Wb = bitmapSize.width, Hb = bitmapSize.height, img = LM.img;
            let ult = null;
            img.filas.forEach(([k, tr]) => {
              const ya = self._s.priceToCoordinate(m.gLo + (k + 1) * m.paso), yb = self._s.priceToCoordinate(m.gLo + k * m.paso);
              if (ya === null || yb === null) return;
              const a = Math.round(ya * vr), h = Math.max(1, Math.round(yb * vr) - a);
              if (a > Hb || a + h < 0) return;
              for (let i = 0; i < tr.length; i += 3) {
                const fin = tr[i + 1] === m.ver - 1 ? tr[i + 1] + extra : tr[i + 1];
                const xa = Math.max(0, Math.round((x0 + (tr[i] - 0.5) * bw) * hr)), xb = Math.min(Wb, Math.round((x0 + (fin + 0.5) * bw) * hr));
                if (xb <= xa) continue;
                const st = img.estilo[tr[i + 2]]; if (st !== ult) { ctx.fillStyle = st; ult = st; }
                ctx.fillRect(xa, a, xb - xa, h);
              }
            });
          });
          target.useMediaCoordinateSpace(({ context: ctx }) => {
            ctx.save();
            // liquidaciones reales (OKX): circulos, rojo = largos liquidados, verde = cortos
            const P = G.P || pal();
            (LM.datos.liq || []).forEach(([t, lado, p, u]) => {
              if (t < V[0][0] || u < 2e4) return;
              const x = ts.timeToCoordinate(Math.floor(t / m.ms) * m.ms / 1000), y = self._s.priceToCoordinate(p);
              if (x === null || y === null) return;
              ctx.beginPath(); ctx.arc(x, y, Math.max(2, Math.min(14, Math.sqrt(u / 2e4) * 2)), 0, 2 * Math.PI);
              ctx.fillStyle = alpha(lado === 'l' ? P.dn : P.up, 0.55); ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.8; ctx.fill(); ctx.stroke();
            });
            // en vivo (Binance, Bybit, OKX): en su momento y su precio; al llegar crecen y dejan un anillo que se abre
            const ahora = performance.now();
            VIVO.items.forEach((it) => {
              const x = x1 + (it.t - tUlt - m.ms / 2) / m.ms * bw, y = self._s.priceToCoordinate(it.p);
              if (y === null || x < -20) return;
              const r = Math.max(2.5, Math.min(18, Math.sqrt(it.u / 1e4) * 2.2)), a = VIVO.quieto ? 1 : Math.min(1, (ahora - it.nace) / 900);
              const c = it.lado === 'l' ? P.dn : P.up, e = 1 - Math.pow(1 - a, 3);
              if (a < 1) { ctx.beginPath(); ctx.arc(x, y, r * (1 + 1.6 * e), 0, 2 * Math.PI); ctx.strokeStyle = alpha(c, 0.7 * (1 - a)); ctx.lineWidth = 2; ctx.stroke(); }
              ctx.beginPath(); ctx.arc(x, y, r * (0.5 + 0.5 * e), 0, 2 * Math.PI);
              ctx.fillStyle = alpha(c, 0.75); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1; ctx.fill(); ctx.stroke();
            });
            ctx.restore();
          });
        } }) }];
      },
    };
    function armar() {
      if (LM.ch) return;
      const P = G.P || pal();
      LM.ch = LW.createChart($('lm-chart'), { autoSize: true, layout: { background: { type: 'solid', color: 'rgba(0,0,0,0)' }, textColor: '#9aa3b5', fontFamily: cssv('--font-anthropic-sans'), attributionLogo: false },
        grid: { vertLines: { visible: false }, horzLines: { visible: false } }, rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.04, bottom: 0.04 } },
        timeScale: { borderVisible: false, timeVisible: true, rightOffset: 2, tickMarkFormatter: ticAR }, crosshair: { mode: 0 },
        localization: { priceFormatter: (v) => fp(v), timeFormatter: (t) => new Date(t * 1000).toLocaleString('es-AR', { ...tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) } });
      LM.serie = LM.ch.addSeries(LW.CandlestickSeries, { upColor: '#22ab94', downColor: '#f7525f', wickUpColor: '#22ab94', wickDownColor: '#f7525f', borderVisible: false, priceLineVisible: false,
        autoscaleInfoProvider: (orig) => { const r = orig(); if (!r || !LM.m) return r; const pad = (LM.m.vHi - LM.m.vLo) * 0.18; return { priceRange: { minValue: Math.max(LM.m.vLo, r.priceRange.minValue - pad), maxValue: Math.min(LM.m.vHi, r.priceRange.maxValue + pad) } }; } });
      LM.serie.attachPrimitive(capa);
      // al pasar el dedo: cuanto hay estimado en ese precio y en ese momento
      LM.ch.subscribeCrosshairMove((p) => {
        const info = $('lm-punto');
        if (!p || !p.point || p.time === undefined || !LM.m) { info.textContent = ''; return; }
        const m = LM.m, c = m.V.findIndex((b) => b[0] / 1000 === p.time), pr = LM.serie.coordinateToPrice(p.point.y);
        if (c < 0 || pr === null) { info.textContent = ''; return; }
        const k = Math.floor((pr - m.gLo) / m.paso); if (k < 0 || k >= m.NB) { info.textContent = ''; return; }
        let v = 0; for (let q = Math.max(0, k - 1); q <= Math.min(m.NB - 1, k + 1); q++) v += m.grid[c * m.NB + q];
        info.textContent = `${fp(pr)}: ~US$ ${usd(v)} en liquidaciones estimadas (${pr > m.V[c][4] ? 'cortos' : 'largos'})`;
      });
    }
    // espacio a la derecha de la ultima vela del ancho del perfil: lo nuevo (vela y burbujas en vivo) no queda tapado
    function hueco() {
      if (!LM.ch) return;
      const ts = LM.ch.timeScale(), w = LM.perfil ? $('lm-perfil').clientWidth + 14 : 0;
      for (let i = 0; i < 2; i++) { ts.applyOptions({ rightOffset: Math.max(2, Math.ceil(w / ts.options().barSpacing)) }); ts.fitContent(); }
    }
    function perfil() {
      const cv = $('lm-perfil'), m = LM.m;
      cv.hidden = !LM.perfil || !m; if (cv.hidden) return;
      const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
      cv.width = W * dpr; cv.height = H * dpr;
      const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
      let mx = 0; for (let k = 0; k < m.NB; k++) mx = Math.max(mx, m.L[k], m.S[k]);
      if (!mx) return;
      const y = (p) => LM.serie.priceToCoordinate(p), P = G.P || pal(), ahora = m.V[m.V.length - 1][4];
      const crudo = Float64Array.from({ length: m.NB }, (_, k) => m.L[k] + m.S[k]), R = 2, perf = new Float64Array(m.NB);
      for (let k = 0; k < m.NB; k++) { let v = 0, w = 0; for (let q = -R; q <= R; q++) { const kk = k + q; if (kk >= 0 && kk < m.NB) { const f = 1 - Math.abs(q) / (R + 1); v += crudo[kk] * f; w += f; } } perf[k] = v / w; }
      mx = 0; for (let k = 0; k < m.NB; k++) mx = Math.max(mx, perf[k]);
      // lo mismo por apalancamiento (suavizado igual, asi las partes suman el total del nivel)
      const porX = m.tiers.map((_, i) => Float64Array.from({ length: m.NB }, (_, k) => { let v = 0, w = 0; for (let q = -R; q <= R; q++) { const kk = k + q; if (kk >= 0 && kk < m.NB) { const f = 1 - Math.abs(q) / (R + 1); v += (m.Lt[i][kk] + m.St[i][kk]) * f; w += f; } } return v / w; }));
      // "Liquidation profile": cada nivel, apilado por apalancamiento (cada uno con su color), de derecha a izquierda
      for (let k = 0; k < m.NB; k++) {
        const v = perf[k]; if (!v) continue;
        const pa = y(m.gLo + (k + 1) * m.paso), pb = y(m.gLo + k * m.paso); if (pa === null || pb === null || pb < 0 || pa > H) continue;
        const largo = Math.pow(v / mx, 0.85) * (W - 4);
        let x = W;
        m.tiers.forEach((lev, i) => {
          const parte = porX[i][k] / v * largo; if (parte <= 0) return;
          ctx.fillStyle = LiqMapa.COLOR_X[lev]; ctx.globalAlpha = 0.85; ctx.fillRect(x - parte, pa, parte, Math.max(1, pb - pa)); x -= parte;
        });
        ctx.globalAlpha = 1;
      }
      const ya = y(ahora); if (ya !== null) { ctx.fillStyle = P.mute; ctx.fillRect(0, ya, W, 1); }
    }
    function resumen() {
      const m = LM.m, d = LM.datos, ahora = m.V[m.V.length - 1][4];
      let arriba = 0, abajo = 0, kA = -1, kB = -1;
      for (let k = 0; k < m.NB; k++) {
        arriba += m.S[k]; abajo += m.L[k];
        if (m.S[k] && (kA < 0 || m.S[k] > m.S[kA])) kA = k;
        if (m.L[k] && (kB < 0 || m.L[k] > m.L[kB])) kB = k;
      }
      const dist = (p) => `${p >= ahora ? '+' : '−'}${ar.format('.1f')(Math.abs(p / ahora - 1) * 100)}%`;
      const box = $('lm-res'); box.replaceChildren();
      const fila = (k, ...v) => { const r = el('div', 'ab-lm-fila'), vv = el('span', 'v'); vv.append(...v.filter((x) => x !== '')); r.append(el('span', 'k', k), vv); box.append(r); };
      fila('Arriba (cortos)', `US$ ${usd(arriba)} estimados`, kA >= 0 ? ` · más cargado en ${fp(m.precioBin(kA))} (${dist(m.precioBin(kA))})` : '');
      fila('Abajo (largos)', `US$ ${usd(abajo)} estimados`, kB >= 0 ? ` · más cargado en ${fp(m.precioBin(kB))} (${dist(m.precioBin(kB))})` : '');
      // por apalancamiento: cuanto queda y donde esta lo mas cargado de cada uno (el mas cercano al precio de los dos lados)
      const px = el('div', 'ab-lm-px');
      m.tiers.forEach((lev, i) => {
        let tot = 0, kk = -1, mxv = 0;
        for (let k = 0; k < m.NB; k++) { const v = m.Lt[i][k] + m.St[i][k]; tot += v; if (v > mxv) { mxv = v; kk = k; } }
        const c = el('span', 'ab-lm-pxi'); const dot = el('i'); dot.style.background = LiqMapa.COLOR_X[lev];
        c.append(dot, el('b', '', `${lev}x`), ` ${usd(tot)}`, kk >= 0 ? el('small', '', ` · ${fp(m.precioBin(kk))}`) : '');
        px.append(c);
      });
      fila('Por apalancamiento', px);
      const lq = (d.liq || []), dsd = lq.length ? Math.min(...lq.map((x) => x[0])) : null;
      if (lq.length) {
        const sl = lq.filter((x) => x[1] === 'l').reduce((a, x) => a + x[3], 0), ss = lq.filter((x) => x[1] === 's').reduce((a, x) => a + x[3], 0);
        fila('Liquidaciones reales (OKX)', `largos US$ ${usd(sl)} · cortos US$ ${usd(ss)} desde las ${horaAR(dsd)}`);
      }
    }
    function pintar() {
      if (!LM.datos) return;
      LM.m = LiqMapa.simular(LM.datos, LM.niveles);
      LM.img = LiqMapa.imagen(LM.m, LM.minimo);
      LM.serie.setData(LM.m.V.map((b) => ({ time: b[0] / 1000, open: b[1], high: b[2], low: b[3], close: b[4] })));
      LM.ch.timeScale().applyOptions({ timeVisible: LM.tf !== '1d' });
      LM.ch.timeScale().fitContent();
      resumen(); requestAnimationFrame(() => { hueco(); perfil(); });
    }
    async function cargar() {
      armar();
      const n = ++LM.carga;
      $('lm-estado').textContent = 'Cargando el open interest y las velas…'; $('lm-estado').hidden = false;
      try {
        const r = await fetch(`api/liquidaciones?moneda=${LM.mon}&tf=${LM.tf}`, { signal: AbortSignal.timeout(30000) });
        const j = await r.json();
        if (n !== LM.carga) return;
        if (!j.ok) throw new Error(j.error || r.status);
        if (!Object.values(j.oi).some((s) => s.length > 1)) throw new Error('ningún exchange devolvió el open interest');
        LM.datos = j; $('lm-estado').hidden = true; pintar();
        if (!pan.hidden && !document.hidden) vivoAbrir();
      } catch (e) {
        if (n === LM.carga) $('lm-estado').textContent = `No se pudo armar el mapa (${e.message || e}). Probá de nuevo en un rato.`;
      }
    }
    // ---- en vivo: solo mientras el panel esta abierto y a la vista (no gasta bateria ni datos con el panel cerrado)
    function vivoCerrar() { VIVO.gen++; clearInterval(VIVO.oiT); clearInterval(VIVO.gateT); clearTimeout(VIVO.rec); VIVO.rec = 0; VIVO.socks.forEach((w) => { try { w.close(); } catch (e) { /* ya cerrado */ } }); VIVO.socks = []; clearInterval(VIVO.ping); $('lm-vivo-dot').classList.remove('on'); }
    function vivoAbrir() {
      vivoCerrar();
      const gen = VIVO.gen, mon = LM.mon, tf = LM.tf, sym = `${mon}USDT`, on = new Set();
      if (VIVO.mon !== mon) { VIVO.items = []; VIVO.mon = mon; $('lm-feed').replaceChildren(); }
      VIVO.t = 0;
      const estado = () => { $('lm-vivo-dot').classList.toggle('on', on.size > 0); $('lm-vivo-est').textContent = on.size ? [...on].join(' · ') : 'conectando…'; };
      const con = (nombre, url, alAbrir, alMsg) => {
        if (gen !== VIVO.gen) return;
        let w; try { w = new WebSocket(url); } catch (e) { return; }
        VIVO.socks.push(w);
        w.onopen = () => { on.add(nombre); estado(); if (alAbrir) alAbrir(w); };
        w.onmessage = (e) => { if (gen !== VIVO.gen || typeof e.data !== 'string' || e.data === 'pong') return; try { alMsg(JSON.parse(e.data)); } catch (err) { /* mensaje raro */ } };
        w.onclose = () => { on.delete(nombre); VIVO.socks = VIVO.socks.filter((x) => x !== w); if (gen === VIVO.gen) { estado(); setTimeout(() => con(nombre, url, alAbrir, alMsg), 5000); } };
      };
      estado();
      // Binance: liquidaciones (la mayor de cada segundo) + la vela en curso de la temporalidad del mapa
      con('Binance', `wss://fstream.binance.com/stream?streams=${sym.toLowerCase()}@forceOrder/${sym.toLowerCase()}@kline_${tf}`, null, (j) => {
        const d = j.data || {};
        if (d.e === 'forceOrder') { const o = d.o; nueva(+o.T, o.S === 'SELL' ? 'l' : 's', +o.ap, +o.z * +o.ap, 'Binance'); }
        else if (d.e === 'kline') { VIVO.kBin = Date.now(); vela(+d.k.t, +d.k.o, +d.k.h, +d.k.l, +d.k.c); }
      });
      // Bybit: todas las liquidaciones (cada 500 ms); "Buy" = se liquido un largo
      // (y la vela en curso, por si Binance no llega desde donde estas)
      const KB = { '5m': '5', '15m': '15', '1h': '60', '4h': '240', '1d': 'D' }[tf];
      con('Bybit', 'wss://stream.bybit.com/v5/public/linear', (w) => w.send(JSON.stringify({ op: 'subscribe', args: [`allLiquidation.${sym}`, `kline.${KB}.${sym}`] })), (j) => {
        if (!Array.isArray(j.data)) return;
        if (/^kline/.test(j.topic || '')) { if (Date.now() - (VIVO.kBin || 0) > 5000) j.data.forEach((k) => vela(+k.start, +k.open, +k.high, +k.low, +k.close)); return; }
        j.data.forEach((x) => nueva(+x.T, x.S === 'Buy' ? 'l' : 's', +x.p, +x.v * +x.p, 'Bybit'));
      });
      // OKX: todas las de los contratos perpetuos; se queda con las de esta moneda (contratos a USD con el tamano de contrato)
      const ct = LM.datos && LM.datos.moneda === mon ? LM.datos.okxCt : 0;
      if (ct) con('OKX', 'wss://ws.okx.com:8443/ws/v5/public', (w) => w.send(JSON.stringify({ op: 'subscribe', args: [{ channel: 'liquidation-orders', instType: 'SWAP' }] })), (j) => {
        (j.data || []).forEach((x) => { if (x.instId === `${mon}-USDT-SWAP`) (x.details || []).forEach((dd) => nueva(+dd.ts, dd.posSide === 'long' || (dd.posSide === 'net' && dd.side === 'sell') ? 'l' : 's', +dd.bkPx, +dd.sz * ct * +dd.bkPx, 'OKX')); });
      });
      // BitMEX (solo BTC: el XBTUSD va en contratos de 1 USD): la orden de liquidacion; "Buy" = se liquido un corto
      if (mon === 'BTC') con('BitMEX', 'wss://ws.bitmex.com/realtime?subscribe=liquidation:XBTUSD', null, (j) => {
        if (j.table !== 'liquidation' || j.action !== 'insert') return;
        (j.data || []).forEach((x) => nueva(Date.now(), x.side === 'Buy' ? 's' : 'l', +x.price, +x.leavesQty, 'BitMEX'));
      });
      // Deribit (BTC y ETH perpetuos, montos en USD): las operaciones marcadas como liquidacion. T = la liquidada es la
      // que tomo (su lado es "direction"); M = la que esperaba (el lado contrario); MT = las dos
      if (mon === 'BTC' || mon === 'ETH') con('Deribit', 'wss://www.deribit.com/ws/api/v2', (w) => w.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'public/subscribe', params: { channels: [`trades.${mon}-PERPETUAL.100ms`] } })), (j) => {
        const tr = j.params && j.params.data; if (!Array.isArray(tr)) return;
        tr.forEach((x) => {
          if (!x.liquidation) return;
          const lado = (dir) => (dir === 'buy' ? 's' : 'l'), otro = x.direction === 'buy' ? 'sell' : 'buy';
          if (/T/.test(x.liquidation)) nueva(+x.timestamp, lado(x.direction), +x.price, +x.amount, 'Deribit');
          if (/M/.test(x.liquidation)) nueva(+x.timestamp, lado(otro), +x.price, +x.amount, 'Deribit');
        });
      });
      // Gate: sus liquidaciones publicas, cada 10 s (size = la posicion liquidada: positiva, un largo); a USD con el tamaño
      // de contrato que manda api/liquidaciones
      const gm = LM.datos && LM.datos.moneda === mon ? LM.datos.gateMult : 0;
      if (gm) {
        const vistos = new Set();
        const gatePedir = async () => {
          try {
            const r = await fetch(`https://api.gateio.ws/api/v4/futures/usdt/liq_orders?contract=${mon}_USDT&limit=100`, { signal: AbortSignal.timeout(8000) });
            const xs = r.ok ? await r.json() : [];
            if (gen !== VIVO.gen || !Array.isArray(xs)) return;
            on.add('Gate'); estado();
            xs.slice().reverse().forEach((x) => {
              const k = `${x.time}|${x.size}|${x.fill_price}`; if (vistos.has(k)) return; vistos.add(k);
              if (Date.now() - x.time * 1000 > 15 * 60000) return;            // al abrir: solo lo de los ultimos minutos
              nueva(x.time * 1000, +x.size > 0 ? 'l' : 's', +x.fill_price, Math.abs(+x.size) * gm * +x.fill_price, 'Gate');
            });
          } catch (e) { /* Gate no respondio: sigue con los demas */ }
        };
        gatePedir(); VIVO.gateT = setInterval(gatePedir, 10000);
      }
      // que no se corten por inactividad (Bybit y OKX piden ping)
      // el open interest de ahora (Binance), cada minuto: lo que entra mientras miras tambien suma zonas nuevas
      const oiAhora = async () => {
        try {
          const r = await fetch(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${sym}`, { signal: AbortSignal.timeout(8000) }), j = await r.json();
          const d = LM.datos; if (gen !== VIVO.gen || !d || d.moneda !== mon || !(+j.openInterest > 0)) return;
          const pr = d.velas[d.velas.length - 1][4], serie = d.oi.binance || (d.oi.binance = []);
          if (serie.length > 1) { serie.push([+j.time || Date.now(), +j.openInterest * pr]); programar(); }
        } catch (e) { /* sin open interest en vivo: el mapa sigue con las velas */ }
      };
      clearInterval(VIVO.oiT); VIVO.oiT = setInterval(oiAhora, 60000); oiAhora();
      VIVO.ping = setInterval(() => VIVO.socks.forEach((w) => { if (w.readyState !== 1) return; if (/bybit/.test(w.url)) w.send('{"op":"ping"}'); else if (/okx|bitmex/.test(w.url)) w.send('ping'); else if (/deribit/.test(w.url)) w.send('{"jsonrpc":"2.0","id":9,"method":"public/test"}'); }), 20000);
    }
    // la vela en curso: se mueve al instante y el mapa se rehace cada pocos segundos con ella (lo que cruza se borra)
    function vela(t, o, h, l, c) {
      const d = LM.datos;
      if (!LM.m || !d || d.tf !== LM.tf || d.moneda !== LM.mon || ![t, o, h, l, c].every(isFinite)) return;
      const V = d.velas, ult = V[V.length - 1];
      if (t < ult[0]) return;
      if (t === ult[0]) V[V.length - 1] = [t, o, h, l, c]; else V.push([t, o, h, l, c]);
      try { LM.serie.update({ time: t / 1000, open: o, high: h, low: l, close: c }); VIVO.t = t; } catch (e) { /* vela vieja */ }
      programar();
    }
    function programar() { if (!VIVO.rec) VIVO.rec = setTimeout(refrescar, VIVO.cada || 2000); }
    function refrescar() {
      VIVO.rec = 0;
      if (!LM.datos || !LM.serie || pan.hidden) return;
      const t0 = performance.now();
      LM.m = LiqMapa.simular(LM.datos, LM.niveles); LM.img = LiqMapa.imagen(LM.m, LM.minimo);
      resumen(); perfil(); LM.serie.applyOptions({});
      // en un telefono lento (o con 3x, que estira la grilla) se espacia: nunca mas del 5 % del tiempo rehaciendo
      VIVO.cada = Math.min(10000, Math.max(2000, (performance.now() - t0) * 20));
    }
    function nueva(t, lado, p, u, ex) {
      if (!(p > 0) || !(u > 0) || !isFinite(t)) return;
      VIVO.items.push({ t, lado, p, u, ex, nace: performance.now() });
      const corte = Date.now() - 6 * 36e5; if (VIVO.items.length > 600 || VIVO.items[0].t < corte) VIVO.items = VIVO.items.filter((x) => x.t >= corte).slice(-600);
      animar(); if (!VIVO.lista) VIVO.lista = setTimeout(lista, 250);       // la lista se rehace como mucho 4 veces por segundo
    }
    // redibujar mientras haya burbujas animandose (y nada mas)
    function animar() {
      if (VIVO.raf || !LM.serie) return;
      VIVO.raf = requestAnimationFrame(() => {
        VIVO.raf = 0; if (!LM.serie || pan.hidden) return;
        LM.serie.applyOptions({});
        if (!VIVO.quieto && VIVO.items.some((x) => performance.now() - x.nace < 900)) animar();
      });
    }
    function lista() {
      VIVO.lista = 0;
      const ahora = Date.now(), r5 = VIVO.items.filter((x) => ahora - x.t < 5 * 6e4);
      const suma = (l) => r5.filter((x) => x.lado === l).reduce((a, x) => a + x.u, 0);
      const tot = $('lm-vivo-tot'); tot.replaceChildren();
      [['l', 'Largos liquidados'], ['s', 'Cortos liquidados']].forEach(([l, n]) => { const d = el('div', l); d.append(`${n} · 5 min`, el('b', '', `US$ ${usd(suma(l))}`)); tot.append(d); });
      // las ultimas 6 que pasan de mil USD (las chicas solo van al grafico); las grandes en negrita
      const ult = VIVO.items.filter((x) => x.u >= 1000).slice(-6).reverse(), ol = $('lm-feed'), vistos = new Set([...ol.children].map((li) => li.dataset.k));
      const grande = Math.max(1e5, ...VIVO.items.map((x) => x.u)) * 0.5;
      ol.replaceChildren(...ult.map((x) => {
        const k = `${x.ex}${x.t}${x.p}${x.u}`, li = el('li', `${x.lado}${x.u >= grande ? ' grande' : ''}${vistos.has(k) || VIVO.quieto ? '' : ' nuevo'}`); li.dataset.k = k;
        li.append(el('i'), el('span', '', `${x.lado === 'l' ? 'Largo' : 'Corto'} · US$ ${usd(x.u)}`), el('span', '', fp(x.p)), el('small', '', `${x.ex} ${new Date(x.t).toLocaleTimeString('es-AR', { ...tz, hourCycle: 'h23' })}`));
        return li;
      }));
      if (!ult.length) ol.append(el('li', 'vacio', 'Todavía no llegó ninguna: aparecen acá y como burbujas en el gráfico.'));
    }
    document.addEventListener('visibilitychange', () => { if (pan.hidden) return; if (document.hidden) vivoCerrar(); else vivoAbrir(); });
    const marcar = (box, attr, v) => [...$(box).children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === v)));
    function abrir() {
      pan.hidden = false; fondo.hidden = false; document.documentElement.style.overflow = 'hidden'; abFoco(pan, true);
      const m = MON(); if (MON_LM.includes(m) && m !== LM.mon && !LM.datos) LM.mon = m;
      sel.value = LM.mon; marcar('lm-tfs', 'tf', LM.tf); pintarX();
      if (!LM.datos || LM.datos.moneda !== LM.mon || Date.now() - LM.datos.hora > 5 * 6e4) cargar(); else { requestAnimationFrame(perfil); vivoAbrir(); }
      lista();
    }
    function cerrar() { if (pan.hidden) return; vivoCerrar(); abFoco(pan, false); pan.hidden = true; fondo.hidden = true; document.documentElement.style.overflow = ''; }
    $('lm-btn').addEventListener('click', abrir);
    $('lm-abrir').addEventListener('click', abrir);
    $('lm-x').addEventListener('click', cerrar); fondo.addEventListener('click', cerrar);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pan.hidden) cerrar(); });
    sel.addEventListener('change', () => { LM.mon = sel.value; cargar(); });
    $('lm-tfs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; LM.tf = b.dataset.tf; marcar('lm-tfs', 'tf', LM.tf); cargar(); });
    // apalancamientos: cada uno se prende y se apaga (al menos uno); "Todos" vuelve a los seis
    const xs = $('lm-x-sel');
    xs.append(...LiqMapa.NIVELES.map(([x]) => { const b = el('button', 'ab-chipbtn'); b.type = 'button'; b.dataset.x = x; b.append(el('i'), `${x}x`); b.querySelector('i').style.background = LiqMapa.COLOR_X[x]; return b; }),
      Object.assign(el('button', 'ab-chipbtn ab-lm-todos', 'Todos'), { type: 'button' }));
    function pintarX() { [...xs.children].forEach((b) => b.dataset.x && b.setAttribute('aria-pressed', String(LM.niveles.includes(+b.dataset.x)))); }
    xs.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (!b.dataset.x) LM.niveles = LiqMapa.NIVELES.map(([x]) => x);
      else { const x = +b.dataset.x, ya = LM.niveles.includes(x); if (ya && LM.niveles.length === 1) return; LM.niveles = ya ? LM.niveles.filter((y) => y !== x) : LM.niveles.concat(x).sort((p, q) => p - q); }
      pintarX(); if (LM.datos) pintar();
    });
    pintarX();
    $('lm-min').addEventListener('input', (e) => { LM.minimo = +e.target.value / 100; if (LM.m) { LM.img = LiqMapa.imagen(LM.m, LM.minimo); LM.ch.timeScale().applyOptions({}); LM.serie.applyOptions({}); } });
    $('lm-perf').addEventListener('change', (e) => { LM.perfil = e.target.checked; hueco(); perfil(); });
    new ResizeObserver(() => requestAnimationFrame(perfil)).observe($('lm-chart'));
    // el perfil sigue a la escala de precios (zoom o arrastre)
    let rafP = 0; const seguir = () => { if (!rafP) rafP = requestAnimationFrame(() => { rafP = 0; perfil(); }); };
    ['pointermove', 'wheel', 'touchmove'].forEach((ev) => $('lm-chart').addEventListener(ev, seguir, { passive: true }));
    new MutationObserver(() => { if (LM.ch && pan.hidden) { LM.ch.remove(); LM.ch = null; LM.serie = null; } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.abLiqMapa = LiqMapa;           // para la prueba (pruebas/mapa_liq.js)
  })();

  // un tick del WebSocket: mueve la ultima vela al instante, sin rehacer el grafico
  function liveTick() {
    if (liveBar && liveBar.mon === MON()) { dibAvisos(liveBar.c); m2Vivo(liveBar.c); }
    if (!G.chart || !G.d || G.tf !== S.tf || !liveBar || liveBar.tf !== S.tf || liveBar.mon !== MON() || G.mon !== MON()) return;
    const t = T2(liveBar.t), d = G.d;
    if (liveBar.t < d.all[d.all.length - 1].t) return;
    try {
      G.c.update(barra({ time: t, open: liveBar.o, high: liveBar.h, low: liveBar.l, close: liveBar.c }));
      if (S.linea) G.ln.update({ time: t, value: liveBar.c });
      G.vol.update({ time: t, value: liveBar.v, color: alpha(liveBar.c >= liveBar.o ? G.P.up : G.P.dn, 0.3) });
    } catch (e) { return; }
    d.price = liveBar.c; d.nowCol = liveBar.c >= liveBar.o ? G.P.up : G.P.dn;
    const last = d.all[d.all.length - 1], igual = liveBar.t === last.t;
    const e = emaVivo(igual ? d.all[d.all.length - 2] : last, liveBar.c);
    if (S.layers.ema) {
      try { [['e20', G.e20], ['e50', G.e50], ['e200', G.e200]].forEach(([k, se]) => { if (e[k] !== undefined) se.update({ time: t, value: e[k] }); }); } catch (er) { /* la serie puede estar vacia */ }
    }
    if (igual) Object.assign(last, { h: liveBar.h, l: liveBar.l, c: liveBar.c, v: liveBar.v }, e);
    if (!G.hover && !G.legRaf) G.legRaf = requestAnimationFrame(() => { G.legRaf = 0; if (!G.hover) legend(null); });   // una vez por cuadro (llegan ~4 ticks por segundo)
  }

  function drawChart(rows, sum) {
    if (ghostTimer) { clearInterval(ghostTimer); ghostTimer = null; }
    const box = document.getElementById('chart');
    if (!LW) { box.replaceChildren(); const f = el('div', 'ab-fail'); f.append(el('i'), 'No se pudo cargar el gráfico'); box.append(f); return; }
    box.classList.toggle('ab-with-osc', !!S.layers.osc);
    const P = pal(), L = S.layers, tf = S.tf, tfMs = TF_MIN[tf] * 60000;
    const key = `${!!L.osc}|${!!L.flujo}|${P.panel}|${P.up}|${P.c0}`;
    if (!G.chart || G.key !== key || G.box !== box || !box.firstChild) { buildChart(box, P); G.key = key; }
    G.P = P;
    G.chart.applyOptions({ handleScroll: { vertTouchDrag: !!S.fs } });
    const all = pick(rows, 'vela', tf).map((r) => ({ t: num(r.t), o: num(r.o), h: num(r.h), l: num(r.l), c: num(r.c), v: num(r.v), en: !!r.en_curso,
      e20: num(r.ema20), e50: num(r.ema50), e200: num(r.ema200), bu: num(r.bb_up), bl: num(r.bb_lo),
      rsi: num(r.rsi), macd: num(r.macd), sig: num(r.macd_senal), hist: num(r.macd_hist) })).sort((a, b) => a.t - b.t);
    if (!all.length) return;
    const lastIdx = all.length - 1, lastA = all[lastIdx];         // la ultima vela del analisis: de ahi sale el futuro
    // la vela en vivo solo si es de este activo: al pasar de ZEC a BTC, la ultima vela de ZEC (1.300) se metia en el
    // grafico de BTC y la escala quedaba de 1.300 a 100.000
    const vivo = liveBar && liveBar.tf === tf && liveBar.mon === MON() ? liveBar : null;
    if (vivo) {
      if (liveBar.t === lastA.t) all[lastIdx] = { ...lastA, h: liveBar.h, l: liveBar.l, c: liveBar.c, v: liveBar.v, ...emaVivo(all[lastIdx - 1], liveBar.c) };
      else if (liveBar.t > lastA.t) all.push({ ...liveBar, e20: null, e50: null, e200: null, ...emaVivo(lastA, liveBar.c), bu: null, bl: null, rsi: null, macd: null, sig: null, hist: null });
    }
    const price = vivo ? vivo.c : num(sum.precio);
    const ghosts = SIN_FUTURO ? [] : pick(rows, 'escenario', tf).filter((r) => r.escenario === S.scen)
      .map((r) => ({ k: num(r.paso), o: num(r.o), h: num(r.h), l: num(r.l), c: num(r.c), desde: r.desde })).sort((a, b) => a.k - b.k)
      .map((g) => ({ ...g, t: lastA.t + g.k * tfMs }));
    const cone = SIN_FUTURO ? [] : pick(rows, 'cono', tf).map((r) => ({ k: num(r.paso), lo: num(r.p10), mid: num(r.p50), hi: num(r.p90) })).sort((a, b) => a.k - b.k)
      .map((c) => ({ ...c, t: lastA.t + c.k * tfMs }));
    const futN = Math.max(ghosts.length, cone.length);
    const fvgs = L.fvg ? pick(rows, 'fvg', tf).map((r) => ({ up: r.tipo === 'alcista', t: num(r.t), lo: num(r.bajo), hi: num(r.alto) })) : [];
    const byT = new Map(all.map((b) => [b.t, b]));
    const giros = pick(rows, 'giro', tf).map((r) => ({ t: num(r.t), p: num(r.precio), w: r.onda, alto: r.tipo === 'alto' })).filter((g) => byT.has(g.t));
    const liq = pick(rows, 'liquidacion').map((r) => ({ p: num(r.precio), l: num(r.longs), s: num(r.shorts) }));
    const mk = pick(rows, 'marco', tf)[0];
    const pzr = pick(rows, 'plazo').find((r) => r.plazo === S.plazo);
    const dvg = {};
    pick(rows, 'divergencia', tf).forEach((v) => {
      const k = `${v.t1}-${v.t2}-${v.tipo}`;
      const g = (dvg[k] = dvg[k] || { key: `div-${k}`, tipo: v.tipo, t1: num(v.t1), t2: num(v.t2), p1: num(v.p1), p2: num(v.p2), names: [], ind: {} });
      g.names.push(v.indicador);
      g.ind[v.indicador] = { t1: num(v.ti1 ?? v.t1), t2: num(v.ti2 ?? v.t2), v1: num(v.v1), v2: num(v.v2) };
    });
    const live = true;
    const lastOsc = [...all].reverse().find((b) => b.rsi !== null && b.macd !== null) || null;
    const narrow = box.clientWidth < 520;
    G.d = { ruta:panelCasos(rows,P), all, lastIdx, t0: all[0].t, tfMs, lastT: lastA.t, lastC: lastA.c, firstT: all[0].t, endT: lastA.t + Math.max(futN, 1) * tfMs, price,
      nowCol: price >= all[all.length - 1].o ? P.up : P.dn, closeAt: all[all.length - 1].t + tfMs, live, futN, ghosts, cone, fvgs, giros, liq, byT,
      figs: L.patrones ? pick(rows, 'patron', tf).filter((p) => p.clase === 'grafico') : [], divs: Object.values(dvg),
      icts: L.ict ? pick(rows, 'ict', tf) : [],
      bb: all.filter((b) => b.bu !== null).map((b) => ({ t: b.t, u: b.bu, l: b.bl })),
      pz: pzr ? { t: num(pzr.t_hasta), txt: `${S.plazo} · ${pzr.hora.slice(-5)}` } : null,
      // pronostico del plazo elegido: la franja entre A y B (el mismo rango de la tarjeta) hasta la hora del plazo, y la mediana si esta
      pron: pzr && okv(pzr.min) && okv(pzr.max) && okv(pzr.t_hasta) && num(pzr.t_hasta) > lastA.t ? { t: num(pzr.t_hasta), lo: num(pzr.min), hi: num(pzr.max), med: num(pzr.precio_estimado ?? pzr.mediana),
        txt: hastaTxt({ hasta: pzr.hora, plazo: S.plazo }).replace(/^ · /, '') } : null,
      ondaCur: mk ? mk.elliott_curso : null, ondaObj: mk ? num(mk.elliott_objetivo) : null, lastOsc, narrow,
      cruce: mk && mk.macd_cruce ? `cruzó ${mk.macd_cruce === 'alcista' ? 'al alza' : 'a la baja'}` : '' };
    const d = G.d;
    // datos de cada serie
    const ts = G.chart.timeScale();
    // la vista (zoom y desplazamiento) se conserva entre analisis del mismo activo y temporalidad; al cambiar de activo
    // se vuelve a la vista por defecto con la escala de precios automatica (antes quedaba el rango del activo anterior:
    // de ZEC a BTC, el eje seguia en ~1.300)
    const otroActivo = G.mon !== MON(), keep = G.tf === tf && !otroActivo && !G.centro && !!G.pronOn === !!d.pron ? ts.getVisibleLogicalRange() : null;   // mientras G.centro (el usuario no tocó el gráfico) se recentra en vez de conservar índices de otra serie;   // si aparece o desaparece el pronostico, se acomoda el lugar de la derecha
    G.pronOn = !!d.pron;
    if (G.tf !== tf || G.mon !== MON()) G.med = null;
    G.dibujando = true;
    d.cdata = all.map((b) => ({ ms: b.t, bar: { time: T2(b.t), open: b.o, high: b.h, low: b.l, close: b.c } }));
    G.c.setData(d.cdata.map((b) => barra(b.bar)));
    G.ln.applyOptions({ lineColor: mktCol(), topColor: alpha(mktCol(), P.dark ? 0.28 : 0.2), bottomColor: alpha(mktCol(), 0) });
    G.ln.setData(S.linea ? all.map((b) => ({ time: T2(b.t), value: b.c })) : []);
    // la etiqueta del precio en el eje: la de la linea (en el color del mercado) o la de la vela
    G.c.applyOptions({ lastValueVisible: !S.linea, priceLineVisible: !S.linea });
    G.ln.applyOptions({ lastValueVisible: S.linea, priceLineVisible: S.linea, priceLineColor: mktCol(), priceLineStyle: LW.LineStyle.Dotted, priceLineWidth: 1 });
    G.vol.setData(all.map((b) => ({ time: T2(b.t), value: b.v, color: alpha(b.c >= b.o ? P.up : P.dn, 0.3) })));
    const line = (k) => all.filter((b) => b[k] !== null).map((b) => ({ time: T2(b.t), value: b[k] }));
    G.e20.setData(L.ema ? line('e20') : []); G.e50.setData(L.ema ? line('e50') : []); G.e200.setData(L.ema ? line('e200') : []);
    G.bbU.setData(L.bb ? line('bu') : []); G.bbL.setData(L.bb ? line('bl') : []);
    mvrvCapa(all, tf, L.mvrv);
    G.vwap.setData(L.vp ? vwapSerie(all, TF_MIN[tf]) : []);
    if (G.fl) {
      const fe = flujoDe(MON(), tf, () => { if (S.rows && S.layers.flujo) drawChart(S.rows, S.sum); });
      G.flS = flujoSeries(fe, all, P); flujoSet(G.fl, G.flS);
    }
    if (G.rsi) {
      G.rsi.setData(line('rsi'));
      G.hist.setData(all.filter((b) => b.hist !== null).map((b) => ({ time: T2(b.t), value: b.hist, color: alpha(b.hist >= 0 ? P.up : P.dn, 0.45) })));
      G.macd.setData(line('macd')); G.sig.setData(line('sig'));
    }
    // velas del escenario: aparecen una por una la primera vez (o con "Repetir"); el resto del tiempo quedan quietas
    const fut = Array.from({ length: futN }, (_, j) => j + 1).map((k) => ({ k, time: T2(lastA.t + k * tfMs), g: ghosts.find((g) => g.k === k) }));
    const showGhosts = (n) => G.ghost.setData(fut.map((f) => (f.g && f.k <= n ? { time: f.time, open: f.g.o, high: f.g.h, low: f.g.l, close: f.g.c } : { time: f.time })));
    const animKey = `${tf}|${S.scen}|${ghostK}`;
    if (reduce || !ghosts.length || G.anim === animKey) showGhosts(Infinity);
    else {
      G.anim = animKey; let n = 0; showGhosts(0);
      ghostTimer = setInterval(() => { n += 1; showGhosts(n); if (n >= ghosts.length) { clearInterval(ghostTimer); ghostTimer = null; } }, 260);
    }
    // marcas de patrones de velas, como las flechitas de TradingView
    const marks = L.patrones ? pick(rows, 'patron', tf).filter((p) => p.clase === 'vela' && byT.has(num(p.t))).map((p) => ({
      time: T2(num(p.t)), position: p.sesgo === 'alcista' ? 'belowBar' : 'aboveBar', color: colOf(p.estado === 'vela en curso' ? 'neutral' : p.sesgo),
      shape: p.estado === 'vela en curso' ? 'circle' : p.sesgo === 'alcista' ? 'arrowUp' : p.sesgo === 'bajista' ? 'arrowDown' : 'circle',
      text: narrow ? '' : `${p.estado === 'vela en curso' ? 'Provisional · ' : ''}${p.nombre}${p.exito !== null ? ` · ${f0(num(p.exito))}%` : ''}` })).sort((a, b) => a.time - b.time) : [];
    G.markers.setMarkers(marks);
    // niveles: soporte y resistencia del plazo y objetivos de las figuras, como lineas de precio con su etiqueta en el eje
    // (si dos etiquetas quedan a menos de un renglon, se ve la que va primero; la otra queda como linea sola. Se recalcula
    // al mover o hacer zoom, asi al separarse vuelven las dos)
    (G.plines || []).forEach((pl) => { try { G.c.removePriceLine(pl); } catch (e) { /* ya no estaba */ } });
    G.plines = [];
    pick(rows, 'explicacion').filter((e) => e.plazo === S.plazo && e.tipo === 'vigilar' && e.precio !== null && e.precio !== undefined).forEach((e) => {
      const nom = String(e.texto).replace(/\s*\d[\d.,]*.*$/, ''), lado = /soporte/i.test(nom) ? 'alcista' : /resistencia/i.test(nom) ? 'bajista' : e.sesgo;   // un color por lado: soporte verde, resistencia roja
      G.plines.push(G.c.createPriceLine({ price: num(e.precio), color: alpha(lado === 'alcista' ? P.up : P.dn, 0.8), lineWidth: 1, lineStyle: LW.LineStyle.Dashed,
        axisLabelVisible: true, title: nom }));
    });
    // Fibonacci como en TradingView: del inicio del tramo (nivel 1) al fin (nivel 0), con todos los niveles. El automatico es
    // el swing de 90 dias en 4 h (el unico que mostro ventaja, con cuanto rebotó cada nivel). Si lo ajustaste arrastrando
    // sus puntos o la diagonal, va ese (guardado por activo en este navegador). Se ve en todas las temporalidades si la
    // capa esta prendida, y se dibuja en el grafico (lineas punteadas tenues con su texto), no en el eje de precios.
    const fu = FIBU[MON()];
    d.fibReb = {}; pick(rows, 'nivel').forEach((n) => { if (n.fib !== undefined && n.fib !== null) d.fibReb[num(n.fib)] = num(n.rebote); });
    d.fibNarrow = narrow;
    // capa "Fibonacci": sin dibujo automatico; se dibuja solo el tramo que vos abris (dos clics o arrastrando)
    d.fib = G.fibPend && G.fibPend.m === MON() ? { a: { ...G.fibPend.a }, b: { ...G.fibPend.a }, mano: true }
      : fu ? { a: { ...fu.a }, b: { ...fu.b }, mano: true } : null;
    d.fibs = fibNiveles(d);
    { const pv = G.extPts && G.extM === MON() && G.extPts.length ? G.extPts : null; d.ext = pv ? extPrevia(pv, G.extCur) : (EXTU[MON()] || null); d.extL = d.ext ? extNiveles(d.ext) : []; }
    // tu plan (plan_compras.json): en tinta neutra para no confundirlo con las marcas del analisis
    d.plan = 0;
    const planChip = document.querySelector('#layers [data-layer="plan"]');
    const conPlan = PLAN_OK() && ES_CRIPTO(MON());          // la capa "Mi plan" tampoco va en las acciones (ni sin BingX conectado)
    if (planChip && planChip.hidden === conPlan) { planChip.hidden = !conPlan; syncLayers(); }
    if (L.plan && conPlan) {
      const m = MON(), dat = CMP.datos[m], line = (price, color, style, width, title) => {
        G.plines.push(G.c.createPriceLine({ price, color, lineWidth: width, lineStyle: style, axisLabelVisible: true, title })); d.plan += 1;
      };
      comprasDe(m).filter((c) => !cmpHecha(c, dat)).forEach((c) => line(c.precio, alpha(P.fg, cargada(c) ? 0.75 : 0.45),
        cargada(c) ? LW.LineStyle.Dashed : LW.LineStyle.Dotted, 1, narrow ? `${nCompra(c)}` : `Compra ${nCompra(c)}${cargada(c) ? '' : ' · sin orden'}`));
      const e = planEstado(m, dat);
      if (e.equilibrio) line(e.equilibrio, alpha(P.fg, 0.9), LW.LineStyle.Solid, 1, narrow ? 'Equil.' : 'Tu equilibrio');
      const g = e.ganancias && e.ganancias.find((x) => !x.alcanzado);
      if (g) line(g.precio, alpha(P.up, 0.85), LW.LineStyle.Dashed, 1, narrow ? `TP +${f0(g.k * reglas().ganancias.cada * 100)}%` : `Toma de ganancias +${f0(g.k * reglas().ganancias.cada * 100)}%`);
      if (e.liquidacion) line(e.liquidacion, P.dn, LW.LineStyle.Solid, 2, narrow ? 'Liq.' : 'Tu liquidación');
    }
    // opciones (Deribit, solo BTC): el dolor maximo del viernes, donde mas opciones vencen sin valor
    const dolor = L.opc ? pick(rows, 'contexto').find((c) => c.clave === 'opciones_dolor' && num(c.precio) !== null) : null;
    d.dolor = dolor ? num(dolor.precio) : null;
    if (dolor) G.plines.push(G.c.createPriceLine({ price: d.dolor, color: alpha(P.c2, 0.75), lineWidth: 1, lineStyle: LW.LineStyle.LargeDashed,
      axisLabelVisible: true, title: narrow ? 'Dolor máx.' : `Dolor máx. opciones (${String(dolor.titulo).replace(/^.*vence\s*/, '').replace(/\)$/, '').slice(0, 5)})` }));
    if (L.patrones) d.figs.forEach((p) => {
      const obj = num(p.objetivo); if (obj === null) return;
      G.plines.push(G.c.createPriceLine({ price: obj, color: colOf(p.sesgo), lineWidth: 1, lineStyle: LW.LineStyle.SparseDotted, axisLabelVisible: true,
        title: p.estado === 'confirmado' ? 'Objetivo' : 'Objetivo si se confirma' }));
    });
    G.plines.forEach((pl) => { if (pl._t === undefined) { pl._t = pl.options().title; pl._v = pl.options().axisLabelVisible; } });
    ordenarEtiquetas();
    if (keep) ts.setVisibleLogicalRange(keep);
    else {
      rangoCentrado();
      G.centro = true;
      G.chart.priceScale('right').applyOptions({ autoScale: true });
      if (otroActivo) try { G.chart.panes().forEach((pn) => pn.priceScale('right').applyOptions({ autoScale: true })); } catch (e) { /* sin paneles extra */ }
    }
    G.tf = tf; G.mon = MON();
    G.dibujando = false;
    if (G.centro) requestAnimationFrame(() => requestAnimationFrame(() => { if (G.centro && !G.dibujando) rangoCentrado(); }));   // el primer dibujo puede ocurrir sin ancho: se reintenta con el layout hecho
    requestAnimationFrame(botonPresente);
    legend(null);
    G.under.update(); G.over.update();
    m2Pintar(false);

    // que estas viendo: una linea por cada cosa dibujada, solo de las capas activas
    const leg = document.getElementById('legend'); leg.replaceChildren();
    // cada cosa en UNA linea corta (que es + el dato clave); la explicacion larga queda detras de "mas"
    const CORTOS = { sr: 'Líneas punteadas: soporte y resistencia', fib: 'Líneas violetas: niveles de Fibonacci', mvrv: 'Bandas MVRV: zonas de compra y de venta',
      opc: 'Línea violeta: dolor máximo de opciones', plan: 'Tu plan: compras, promedio y ganancias', ondas: 'Círculos: conteo de ondas de Elliott',
      fvg: 'Franjas: huecos (FVG) sin llenar', ema: 'Azul y naranja: EMA 20 y EMA 50', ema2: 'Gris gruesa: EMA 200, tendencia de fondo',
      libro: 'Manchas azul y amarillo: libro de órdenes', vp: 'Fucsia y barras: VWAP y perfil de volumen', flujo: 'Paneles de delta y CVD: compras menos ventas',
      pos: 'Tu caja de posición: objetivo y stop', bb: 'Banda gris: Bollinger (20 velas)', liq: 'Barras junto al eje: liquidaciones',
      futuro: 'Velas transparentes: un camino parecido', pron: 'Franja a la derecha: rango esperado del plazo' };
    const cortar = (t, n) => { const x = String(t).split(/(?<=[.;])\s/)[0].replace(/[.;]$/, ''); return x.length <= n ? x : `${x.slice(0, n).replace(/\s+\S*$/, '')}…`; };
    const item = (k, sw, title, text, corto) => {
      const r = el('div', 'ab-ex-item ab-ex-link'), i = el('i'); Object.assign(i.style, sw);
      const cs = corto || CORTOS[k === 'ema' && /^Línea gris/.test(title) ? 'ema2' : k], cut = cs ? cs.indexOf(': ') : -1;
      const t = el('span', 'ab-ex-lin');
      if (cs && cut > 0) t.append(el('b', '', cs.slice(0, cut + 1)), ` ${cs.slice(cut + 2)}`); else t.append(el('b', '', cs || title), cs ? '' : ` ${cortar(text, 48)}`);
      const idm = `${k}|${title}`, det = el('p', 'ab-ex-det'), mas = el('button', 'ab-ex-mas', 'más'); mas.type = 'button';
      det.append(el('b', '', title), ` ${text}`); det.hidden = !EX_MAS.has(idm); mas.textContent = det.hidden ? 'más' : 'menos'; mas.setAttribute('aria-expanded', String(!det.hidden));
      const alt = (e) => { e.stopPropagation(); det.hidden = !det.hidden; mas.textContent = det.hidden ? 'más' : 'menos'; mas.setAttribute('aria-expanded', String(!det.hidden)); if (det.hidden) EX_MAS.delete(idm); else EX_MAS.add(idm); };
      mas.addEventListener('click', alt); mas.addEventListener('pointerdown', (e) => e.stopPropagation()); mas.addEventListener('pointerenter', (e) => e.stopPropagation());
      mas.addEventListener('keydown', (e) => e.stopPropagation());
      r.append(i, t, mas, det); leg.append(r);
      r.dataset.ex = k; r.setAttribute('role', 'button'); r.tabIndex = 0;
      // mouse: al pasar por encima se ve; clic lo marca o desmarca. Dedo: mantener apretado lo muestra mientras se
      // sostiene (ver exHold); un toque corto lo marca o desmarca; deslizar no hace nada
      r.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') focusEx(k); });
      r.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') focusEx(null); });
      r.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') exHold(k, e); });
      r.addEventListener('click', () => { if (Date.now() - exSinClick > 600) toggleEx(k); });
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleEx(k); } });
      r.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    const CC = (c) => ({ background: c }), DD = (c) => ({ background: 'transparent', border: `1.5px dashed ${c}` });
    d.figs.forEach((p) => item(`pat-grafico-${p.nombre}`, p.estado === 'confirmado' ? CC(colOf(p.sesgo)) : DD(colOf(p.sesgo)),
      `${p.estado === 'confirmado' ? '✓' : 'Posible'} ${p.nombre.toLowerCase()}:`, p.descripcion,
      `${p.estado === 'confirmado' ? '✓' : 'Posible'} ${p.nombre.toLowerCase()}: ${num(p.objetivo) !== null ? `objetivo ${fp(num(p.objetivo))}` : cortar(p.descripcion, 36)}`));
    if (L.patrones) d.divs.forEach((v) => item(v.key, CC(v.tipo === 'alcista' ? P.up : P.dn), `Divergencia ${v.tipo} (${v.names.join(' + ')}):`,
      v.tipo === 'bajista' ? `el precio hizo un máximo más alto (${fp(v.p1)} → ${fp(v.p2)}) pero ${v.names.join(' y ')} no acompañó: la suba pierde fuerza.`
        : `el precio hizo un mínimo más bajo (${fp(v.p1)} → ${fp(v.p2)}) pero ${v.names.join(' y ')} no acompañó: la baja pierde fuerza.`,
      `Divergencia ${v.tipo} (${v.names.join(' + ')}): ${v.tipo === 'bajista' ? 'la suba pierde fuerza' : 'la baja pierde fuerza'}`));
    if (L.patrones) pick(rows, 'patron', tf).filter((p) => p.clase === 'vela' && byT.has(num(p.t))).forEach((p) =>
      item(`pat-vela-${p.nombre}`, CC(colOf(p.sesgo)), `Flechita · ${p.nombre}:`, p.descripcion, `Flechita · ${p.nombre}: ${cortar(p.descripcion, 32)}`));
    if (G.plines.length) item('sr', DD(P.mute), 'Líneas punteadas con etiqueta en el eje:',
      `resistencia y soporte más cercanos para el plazo de ${S.plazo}${L.patrones && d.figs.some((p) => num(p.objetivo) !== null) ? ' y el objetivo de cada figura' : ''}.`);
    if (d.fib && d.fibs.length) {
      item('fib', { background: 'transparent', borderTop: `1.5px dotted ${P.c2}`, height: '0', marginTop: '.75em' }, `Líneas violetas punteadas (Fib${d.fib.mano ? ', ajustado a mano' : ''}):`,
        d.fib.mano ? 'el Fibonacci que acomodaste, del punto de inicio (100%) al de fin (0%). Arrastrá los puntos para cambiarlo o la diagonal para moverlo entero.'
          : 'Fibonacci del swing de 90 días, del inicio (100%) al fin (0%); el texto dice cuántas veces rebotó el precio en cada nivel (más fuerte si rebotó 55% o más). Arrastrá los puntos (o la diagonal) para ajustarlo, como en TradingView.');
      if (d.fib.mano) {
        const it = leg.querySelector('[data-ex="fib"] .ab-ex-lin'), bt = el('button', 'ab-ex-limpiar', 'Quitar este Fibonacci'); bt.type = 'button';
        bt.style.margin = '4px 0 0'; bt.addEventListener('click', (e) => { e.stopPropagation(); delete FIBU[MON()]; guardarFib(); if (S.rows) drawChart(S.rows, S.sum); });
        if (it) it.append(document.createElement('br'), bt);
      }
    }
    if (L.mvrv && ['1d', '1w', '1M'].includes(tf) && MON() === 'BTC') item('mvrv', { background: `linear-gradient(90deg, ${P.up}, ${P.dn})` }, 'Bandas MVRV:',
      MVRV_T && !MVRV_T.sin ? 'el costo promedio de todos los BTC por la media de su historia ± desvíos. Verdes (−1 y −0,5): zonas históricas de compra; naranja y rojas (+1,5, +2 y +2,5): de venta. Medido: debajo de −0,5 subió a un año 85–100% de las veces; arriba de +2, solo 22–40%. Pero la primera vez que entra no suele ser el piso ni el techo.'
        : 'todavía no están los datos (se arman con el reentrenamiento semanal).');
    if (d.dolor !== null) item('opc', DD(P.c2), 'Línea violeta a rayas largas:',
      'el "dolor máximo" de las opciones del viernes: el precio donde más opciones vencen sin valor. Cerca del vencimiento a veces atrae al precio.');
    if (d.plan) item('plan', DD(P.fg), 'Tu plan (líneas grises con nombre):',
      'compras que faltan (rayada: orden puesta; punteada: falta cargarla), tu precio promedio, la próxima toma de ganancias y la liquidación aproximada.');
    if (d.pron) item('pron', CC(alpha(P.fg, 0.1)), 'Franja a la derecha del gráfico:', `donde terminó el precio el 80% de las veces en casos parecidos, desde ahora ${d.pron.txt}${d.pron.med !== null ? '; la línea punteada es la estimación de cierre' : ''}.`);
    if (ghosts.length) item('futuro', DD(P.mute), 'Velas transparentes a la derecha:',
      `un camino real del ${ghosts[0].desde.split('-').reverse().join('/')}, cuando ${MON()} estaba en una situación parecida, llevado al precio de hoy. La zona gris es donde terminó el 80% de esos casos y la línea vertical, la hora del plazo elegido.`);
    if (L.ondas && giros.some((g) => g.w)) item('ondas', { background: 'transparent', border: `1.5px solid ${P.fg}`, borderRadius: '50%', width: '10px', height: '10px' },
      'Círculos con letras o números:', `conteo de Elliott. ${mk ? mk.elliott : ''}.`);
    if (L.fvg && fvgs.length) item('fvg', CC(alpha(P.up, 0.35)), 'Franjas verdes o rojas:', 'huecos (FVG) que el precio dejó sin operar; suele volver a llenarlos.');
    if (L.ema) item('ema', { background: `linear-gradient(90deg, ${P.c0} 50%, ${P.c1} 50%)` }, 'Líneas azul y naranja:', 'medias móviles EMA 20 y EMA 50.');
    if (L.ema && d.all.some((b) => b.e200 !== null && b.e200 !== undefined)) item('ema', { background: alpha(P.fg, 0.7) }, 'Línea gris gruesa:', 'media móvil EMA 200 (la tendencia de fondo de esta temporalidad; en la mensual no hay 200 velas para calcularla).');
    if (L.ict) pick(rows, 'ict', tf).forEach((z, i) => item(`ict-${i}`, z.tipo === 'barrida' || z.tipo === 'po3' ? DD(colOf(z.sesgo)) : CC(alpha(colOf(z.sesgo), 0.5)),
      `${z.nombre} ${z.sesgo}:`, z.descripcion));
    if (L.libro) {
      const lc = libroColumnas(all, tfMs);
      item('libro', { background: 'linear-gradient(90deg, #2878ff, #ffc837)' }, 'Manchas azules y amarillas (mapa de calor del libro):',
        `dónde había órdenes esperando a cada momento (Binance y Bybit): más amarillo, más plata. Las zonas que se mantienen suelen frenar al precio; si desaparecen cuando el precio llega, eran de mentira.${lc && lc.n ? '' : ' Se va llenando mientras tenés la app abierta'}${MON() === 'BTC' ? ' (en BTC, además, el servidor guarda una foto cada 5 minutos las 24 h).' : '.'}`);
    }
    if (L.vp) {
      const pr = perfilVisible(G.chart, all), vw = all.length ? vwapSerie(all, TF_MIN[tf]).slice(-1)[0] : null, px = all.length ? all[all.length - 1].c : null;
      item('vp', CC(VWAP_COL), 'Línea fucsia y barras a la derecha, en verde (compra) y rojo (venta) (VWAP y perfil de volumen):',
        `el VWAP es el precio promedio pesado por volumen desde que empezó la sesión${vw && vw.value && px ? `: está en ${fp(vw.value)} y el precio ${px >= vw.value ? 'arriba' : 'abajo'}. Ojo: medido en BTC, en las horas siguientes el precio suele volver hacia el VWAP (estar arriba no es señal de compra)` : ''}. Las barras muestran cuánto se operó en cada precio de lo que estás viendo${pr ? `: el POC (el precio con más volumen) es ${fp(pr.poc)} y el 70 % se operó entre ${fp(pr.val)} (VAL) y ${fp(pr.vah)} (VAH)` : ''}. Esos precios suelen frenar al precio o atraerlo.`);
    }
    if (L.flujo && G.flS) {
      const ul = (arr) => (arr && arr.length ? arr[arr.length - 1].value : null);
      const dl = ul(G.flS.delta), cp = ul(G.flS.cvdP), cs = ul(G.flS.cvdS);
      const fl = (rows || []).find((r) => r.tabla === 'flujo');
      const ahora = !fl ? '' : fl.cvd_div === 'bajista' ? ' Ahora: divergencia de CVD bajista (el precio hizo máximo de 24 h y las compras agresivas no acompañaron): medido, la hora siguiente bajó 56–57% de las veces.'
        : fl.cvd_div === 'alcista' ? ' Ahora: divergencia de CVD alcista (el precio hizo mínimo de 24 h y las ventas agresivas se agotaron): medido, las 4 h siguientes subieron 57–60% de las veces.'
        : fl.absorcion === 'alcista' ? ` Ahora: en spot se compra mientras el precio cae (${(fl.cambio_24h > 0 ? '+' : '') + f1(fl.cambio_24h)}% en 24 h), absorción: medido, las 4 h siguientes subieron 57–60%.`
        : fl.absorcion === 'bajista' ? ` Ahora: en spot se vende mientras el precio sube (${(fl.cambio_24h > 0 ? '+' : '') + f1(fl.cambio_24h)}% en 24 h): medido, las 4 h siguientes bajaron 53–54%.`
        : ' Ahora no hay divergencia ni absorción.';
      item('flujo', { background: `linear-gradient(90deg, ${P.up} 33%, ${alpha(P.fg, 0.85)} 33% 66%, ${FL_SPOT} 66%)` }, 'Paneles de delta y CVD:',
        `el delta (barras) es cuánto se compró menos cuánto se vendió a mercado en cada vela${dl === null ? '' : ` (la última: ${usdSg(dl)})`}: verde, ganaron los compradores apurados. El CVD es ese delta sumado: la línea gris en perpetuos${cp === null ? '' : ` (${usdC(cp)})`}, la ${FL_SPOT_NOMBRE} en spot${cs === null ? '' : ` (${usdC(cs)})`}, y la ${FL_OI_NOMBRE} es el interés abierto (cuántas posiciones hay abiertas). Lo que sirve es compararlo con el precio: si el precio hace un máximo nuevo y el CVD no, la suba no tiene compradores detrás.${ahora}`);
    }
    { const pos = dibLista().filter(esPos); dibNPos = pos.length;
      if (pos.length) item('pos', { background: `linear-gradient(180deg, ${alpha(P.up, 0.5)} 50%, ${alpha(P.dn, 0.5)} 50%)` }, pos.length > 1 ? `Tus ${pos.length} cajas de posición:` : 'Tu caja de posición:',
        'la parte verde va de la entrada al objetivo y la roja de la entrada al stop. R:R es cuánto ganás por cada peso que arriesgás (2 = el doble). "Ahora" dice cuánto irías ganando o perdiendo con el precio de este momento. Tocá la caja para moverla o pedir un aviso cuando llegue al objetivo o al stop.'); }
    if (L.bb) item('bb', CC(alpha(P.fg, 0.12)), 'Banda gris:', 'Bollinger, el rango normal del precio en las últimas 20 velas.');
    if (L.liq && liq.length) item('liq', { background: `linear-gradient(90deg, ${P.dn}, ${P.up})` }, 'Barras junto al eje de precios:',
      'liquidaciones estimadas. Rojas: longs que se liquidan si baja; verdes: shorts si sube. Pasá el mouse o tocá ahí para ver los US$.');
    if (L.osc && lastOsc) {
      const rv = lastOsc.rsi;
      const rTxt = rv >= 70 ? 'en sobrecompra (arriba de 70): la suba está estirada y suele frenar' : rv <= 30 ? 'en sobreventa (debajo de 30): la baja está estirada y suele rebotar'
        : `en ${f0(rv)}, zona neutral (entre 30 y 70)`;
      const mTxt = mk && mk.macd_cruce ? `el MACD acaba de cruzar ${mk.macd_cruce === 'alcista' ? 'por encima de su señal: impulso a favor de la suba' : 'por debajo de su señal: impulso a favor de la baja'}`
        : lastOsc.macd >= lastOsc.sig ? 'el MACD está por encima de su señal (impulso alcista)' : 'el MACD está por debajo de su señal (impulso bajista)';
      item('osc', { background: `linear-gradient(90deg, ${P.c2} 50%, ${P.c0} 50%)` }, 'Paneles de abajo:',
        `RSI ${rTxt}; ${mTxt}. Las barras son la diferencia entre las dos líneas. Si hay divergencias, se marcan con la misma línea en el precio y en el indicador.`,
        `Paneles de abajo: RSI ${f0(rv)} · MACD ${mk && mk.macd_cruce ? `cruzó ${mk.macd_cruce}` : lastOsc.macd >= lastOsc.sig ? 'alcista' : 'bajista'}`);
    }
    const nAca = leg.children.length;
    // en las otras temporalidades: todas las figuras, divergencias y patrones de velas que encontro el analisis.
    // Tocar uno lleva el grafico a esa temporalidad (ahi se dibuja)
    const otros = [];
    if (L.patrones || L.ict) ['5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M'].filter((t2) => t2 !== tf).forEach((t2) => {
      const ps = L.patrones ? pick(rows, 'patron', t2) : [];
      ps.filter((p) => p.clase === 'grafico').forEach((p) => otros.push([t2, p.estado === 'confirmado' ? CC(colOf(p.sesgo)) : DD(colOf(p.sesgo)),
        `${p.estado === 'confirmado' ? '✓' : 'Posible'} ${p.nombre.toLowerCase()}:`, p.descripcion]));
      const dv = {};
      (L.patrones ? pick(rows, 'divergencia', t2) : []).forEach((v) => { const k = `${v.t1}-${v.t2}-${v.tipo}`; (dv[k] = dv[k] || { tipo: v.tipo, names: [], p1: num(v.p1), p2: num(v.p2) }).names.push(v.indicador); });
      Object.values(dv).forEach((v) => otros.push([t2, CC(v.tipo === 'alcista' ? P.up : P.dn), `Divergencia ${v.tipo} (${v.names.join(' + ')}):`,
        v.tipo === 'bajista' ? `el precio hizo un máximo más alto (${fp(v.p1)} → ${fp(v.p2)}) pero ${v.names.join(' y ')} no acompañó: la suba pierde fuerza.`
          : `el precio hizo un mínimo más bajo (${fp(v.p1)} → ${fp(v.p2)}) pero ${v.names.join(' y ')} no acompañó: la baja pierde fuerza.`]));
      ps.filter((p) => p.clase === 'vela').forEach((p) => otros.push([t2, CC(colOf(p.sesgo)), `Flechita · ${p.nombre}:`, p.descripcion]));
      if (L.ict) pick(rows, 'ict', t2).forEach((z) => otros.push([t2, CC(alpha(colOf(z.sesgo), 0.5)), `${z.nombre} ${z.sesgo}:`, z.descripcion]));
    });
    if (otros.length) {
      leg.append(el('p', 'ab-ex-sub', 'En otras temporalidades (tocá para verlo en el gráfico)'));
      otros.forEach(([t2, sw, title, text]) => {
        const r = el('div', 'ab-ex-item ab-ex-link ab-ex-otro'), i = el('i'); Object.assign(i.style, sw);
        const t = el('span', 'ab-ex-lin'); t.append(el('em', 'ab-ex-tf', TF_TXT[t2] || t2), el('b', '', title), ` ${cortar(text, 40)}`);
        const idm = `${t2}|${title}`, det = el('p', 'ab-ex-det'), mas = el('button', 'ab-ex-mas', EX_MAS.has(idm) ? 'menos' : 'más'); mas.type = 'button'; det.append(text); det.hidden = !EX_MAS.has(idm);
        mas.setAttribute('aria-expanded', String(!det.hidden));
        mas.addEventListener('click', (e) => { e.stopPropagation(); det.hidden = !det.hidden; mas.textContent = det.hidden ? 'más' : 'menos'; mas.setAttribute('aria-expanded', String(!det.hidden)); if (det.hidden) EX_MAS.delete(idm); else EX_MAS.add(idm); });
        mas.addEventListener('keydown', (e) => e.stopPropagation());
        r.append(i, t, mas, det);
        r.setAttribute('role', 'button'); r.tabIndex = 0; r.title = `Ver en ${TF_TXT[t2] || t2}`;
        const ir = () => setTf(t2);
        r.addEventListener('click', ir); r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); } });
        leg.append(r);
      });
    }
    document.getElementById('ex-n').textContent = (nAca + otros.length) || '';
    document.getElementById('scen-note').textContent = ghosts.length || SIN_FUTURO ? '' : 'No hay suficientes situaciones parecidas para armar escenarios en esta temporalidad.';

    // que velas forman cada marca: se encienden al resaltarla
    const ex = {};
    pick(rows, 'patron', tf).forEach((p) => {
      if (p.clase === 'grafico') {
        const tt = ['l1_t', 'l2_t', 'pt1_t', 'pt2_t', 'pt3_t', 'pt4_t', 'pt5_t'].map((k) => num(p[k])).filter((v) => v !== null);
        const t0 = tt.length ? Math.min(...tt) : num(p.t);
        ex[`pat-grafico-${p.nombre}`] = new Set(all.filter((b) => b.t >= t0).map((b) => b.t));
      } else {
        const k = /^Tres|^Estrella de la|vespertina/.test(p.nombre) ? 3 : /^Envolvente|^Harami/.test(p.nombre) ? 2 : 1;
        ex[`pat-vela-${p.nombre}`] = new Set(Array.from({ length: k }, (_, j) => num(p.t) - j * tfMs));
      }
    });
    d.divs.forEach((v) => { ex[v.key] = new Set([v.t1, v.t2]); });
    ex.fvg = new Set(fvgs.flatMap((z) => [z.t - tfMs, z.t, z.t + tfMs]));
    ex.ondas = new Set(giros.filter((g) => g.w).map((g) => g.t));
    const srLv = pick(rows, 'explicacion').filter((e) => e.plazo === S.plazo && e.tipo === 'vigilar' && e.precio !== null && e.precio !== undefined).map((e) => num(e.precio));
    ex.sr = new Set(all.filter((b) => srLv.some((v) => b.l <= v && v <= b.h)).map((b) => b.t));
    ex.fib = new Set(all.filter((b) => (d.fibs || []).some((f) => b.l <= f.p && f.p <= b.h)).map((b) => b.t));
    S.exCandles = ex;
    // lo marcado que ya no esta en la lista (otra temporalidad, una capa apagada) se desmarca
    const hay = new Set([...document.querySelectorAll('#legend [data-ex]')].map((n) => n.dataset.ex));
    S.sel.forEach((x) => { if (!hay.has(x)) S.sel.delete(x); });
    if (S.hoverEx && !hay.has(S.hoverEx)) S.hoverEx = null;
    refocus();
  }

  // ---------- senales ----------
  // "1,04 (24 h antes 1,49)" -> ["1,04", "24 h antes 1,49"]; "-0,3% con precio -0,1%" -> ["-0,3%", "con precio -0,1%"]; "38 · Fear" -> ["38", "Fear"]
  function splitValor(v) {
    v = String(v || '').trim(); const ctx = [];
    const pa = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(v); if (pa && pa[1]) { v = pa[1]; ctx.push(pa[2]); }
    const pt = /^(.+?)\s+·\s+(.+)$/.exec(v);
    if (pt) { v = pt[1]; ctx.unshift(pt[2]); }
    else { const nm = /^([+−-]?\d[\d.,]*%?(?: BTC)?)\s+(\S.*)$/.exec(v); if (nm) { v = nm[1]; ctx.unshift(nm[2]); } }
    return [v, ctx.join(' · ')];
  }
  function drawSignals(rows) {
    const tiles = document.getElementById('tiles'); tiles.replaceChildren();
    // fichas compactas: nombre, valor y el estado en una palabra con color; la explicación entera, en el tooltip
    const cs = pick(rows, 'contexto').filter((c) => c.clave !== 'error');
    cs.forEach((c) => {
      const t = el('div', 'ab-tile ab-st ab-sig-' + c.senal);
      const h = el('div', 'ab-tile-t'); h.append(el('i'), el('span', '', c.titulo));
      // el estado en pocas palabras: la primera frase del detalle solo si es corta; si no, a favor de suba/baja o neutro
      // (la frase entera queda en el cartel de ayuda)
      const frase = String(c.detalle || '').split(/[.:;—(]/)[0].trim();
      const corta = frase.length >= 4 && frase.length <= 24 ? frase
        : c.senal === 'alcista' ? 'a favor de la suba' : c.senal === 'bajista' ? 'a favor de la baja' : 'neutro';
      const est = el('div', 'ab-st-e', c.senal === 'alcista' ? '▲ ' : c.senal === 'bajista' ? '▼ ' : '◆ '); est.append(corta);
      // la cifra, grande; el contexto (lo que va entre parentesis o despues de "·"), chico abajo
      const [grande, ctx] = splitValor(usdTxt(c.valor));
      t.append(h, el('div', 'ab-tile-v', grande), ...(ctx ? [el('div', 'ab-tile-c', ctx)] : []), est);
      t.title = usdTxt(`${c.titulo}: ${c.valor}. ${c.detalle || ''}`.trim()); tiles.append(t);
    });
    const books = document.getElementById('books'); books.replaceChildren();
    books.hidden = document.getElementById('books-h').hidden = !pick(rows, 'libro').length;
    pick(rows, 'libro').forEach((b) => {
      const imb = num(b.desequilibrio), w = Math.min(50, Math.abs(imb) / 1.2);
      const row = el('div', 'ab-book' + (b.en_total ? '' : ' ab-off'));
      const tr = el('span', 'ab-book-tr'); const i = el('i'); i.style.background = imb >= 0 ? 'var(--color-ok)' : 'var(--color-bad)';
      i.style.left = '50%'; i.style.width = '0'; tr.append(i);
      row.append(el('span', '', b.exchange + (b.en_total ? '' : '*')), tr, el('span', '', sg(imb, 0))); row.lastChild.style.textAlign = 'right';
      books.append(row);
      later(() => { i.style.left = (imb >= 0 ? 50 : 50 - w) + '%'; i.style.width = w + '%'; });
    });
  }

  // ---------- ondas y FVG ----------
  function drawWaves(rows) {
    const cur = pick(rows, 'marco', S.tf)[0];
    document.getElementById('ond-tf').textContent = TF_TXT[S.tf];
    const pats = document.getElementById('pats'); pats.replaceChildren();
    const list = pick(rows, 'patron', S.tf).sort((a, b) => (a.clase === 'grafico' ? -1 : 1));
    if (!list.length && !pick(rows, 'divergencia', S.tf).length) pats.append(el('p', 'ab-note', 'Sin figuras, patrones de velas ni divergencias claras en esta temporalidad.'));
    // medir_estructura.py: figuras, velas, Wyckoff y Elliott no anticipan la direccion: no suman al analisis (va en el tooltip de cada fila)
    const medido = ' Medido: figuras, velas y Elliott marcan niveles y objetivos, no la dirección. No suman a la predicción.';
    const px = pick(rows, 'resumen')[0].precio;
    list.forEach((p) => {      // una línea por hallazgo: nombre, lado y estado, objetivo y cuánto acertó; la descripción, en el tooltip
      const card = el('div', 'ab-pat ab-pat-1');
      const chip = el('span', 'ab-sigchip ab-' + (p.sesgo === 'alcista' ? 'compra' : p.sesgo === 'bajista' ? 'venta' : 'neutral'),
        `${p.sesgo === 'alcista' ? '▲' : p.sesgo === 'bajista' ? '▼' : '◆'} ${p.clase === 'grafico' ? 'Figura' : 'Vela'} · ${p.estado}`);
      card.append(el('b', '', p.nombre), chip);
      if (p.escalas) card.append(vFicha(`${p.escalas}/3 escalas`, '', `Mismo tipo, estado y dirección en ${p.escalas} escalas. Giro de ${p.escala_atr} ATR. No es una probabilidad.`));
      if (p.clase === 'vela' && p.sesgo !== 'neutral' && p.exito === null) card.append(vFicha(`${p.casos} casos`, '', 'Menos de 20 casos sin solapamiento.'));
      if (p.objetivo !== null) card.append(el('span', 'ab-target', `→ ${fp(num(p.objetivo))} (${sg((num(p.objetivo) / num(px) - 1) * 100, 1)})`));
      if (p.exito !== null) card.append(vFicha(`${f0(num(p.exito))}% de ${num(p.casos)}`, '', 'Cuántas veces se cumplió en el historial'));
      card.title = `${p.descripcion}${medido}`;
      pats.append(card);
    });
    const dg = {};
    pick(rows, 'divergencia', S.tf).forEach((d) => {
      const k = `${d.t1}-${d.t2}-${d.tipo}`; (dg[k] = dg[k] || { ...d, names: [] }).names.push(d.indicador);
    });
    Object.values(dg).forEach((d) => {
      const card = el('div', 'ab-pat ab-pat-1');
      card.append(el('b', '', `Divergencia ${d.tipo}`), el('span', 'ab-sigchip ab-' + (d.tipo === 'alcista' ? 'compra' : 'venta'), d.names.join(' + ')));
      const hiLo = d.tipo === 'bajista' ? 'máximo más alto' : 'mínimo más bajo', mom = d.tipo === 'bajista' ? 'la suba pierde fuerza' : 'la baja pierde fuerza';
      card.title = `El precio hizo un ${hiLo} (${fp(num(d.p1))} → ${fp(num(d.p2))}) pero ${d.names.join(' y ')} no acompañó: ${mom}.${medido}`;
      pats.append(card);
    });
    const w = document.getElementById('wave'); w.setAttribute('data-where', `tabla=marco&tf=${S.tf}`);
    w.textContent = cur ? cur.elliott : '—';
    const tg = document.getElementById('wave-target'); tg.replaceChildren();
    if (cur && cur.elliott_objetivo !== null) tg.append('Objetivo de la onda', el('b', '', fp(num(cur.elliott_objetivo))));
    const box = document.getElementById('fvgs'); box.replaceChildren();
    const zones = pick(rows, 'fvg', S.tf);
    if (!zones.length) { box.append(el('p', 'ab-note', 'Sin zonas FVG abiertas cerca del precio.')); return; }
    zones.forEach((z) => { const f = vFicha(`${z.tipo === 'alcista' ? '▲' : '▼'} ${fp(num(z.bajo))}–${fp(num(z.alto))}`, z.tipo === 'alcista' ? 'up' : 'dn', `FVG ${z.tipo}: hueco que el precio dejó sin operar entre ${fp(num(z.bajo))} y ${fp(num(z.alto))}; suele volver a él.`); box.append(f); });
  }

  // ---------- indicadores ----------
  function drawIndicators(rows) {
    document.getElementById('ind-tf').textContent = TF_TXT[S.tf];
    const cur = pick(rows, 'marco', S.tf)[0];
    const votes = document.getElementById('votes'); votes.replaceChildren();
    if (cur) [['Medias móviles', cur.ma_compra, cur.ma_neutral, cur.ma_venta], ['Osciladores', cur.osc_compra, cur.osc_neutral, cur.osc_venta]].forEach(([name, b, nn, s]) => {
      const v = el('div', 'ab-vote'); const top = el('div', 'ab-vote-top');
      top.append(el('span', '', name), el('span', '', `${b}▲ ${nn}◆ ${s}▼`)); v.title = `${b} alcistas · ${nn} neutrales · ${s} bajistas`;
      const bar = el('div', 'ab-vote-bar'); const tot = b + nn + s || 1;
      const parts = [[b, 'var(--color-ok)'], [nn, 'var(--color-fg-muted)'], [s, 'var(--color-bad)']].map(([k, c]) => { const i = el('i'); i.style.background = c; if (c.includes('muted')) i.style.opacity = '.35'; bar.append(i); return [i, k]; });
      v.append(top, bar); votes.append(v);
      later(() => parts.forEach(([i, k]) => { i.style.flexBasis = (k / tot * 100) + '%'; }));
    });
    const grid = document.getElementById('ind-grid'); grid.replaceChildren();
    // filas consecutivas iguales (mismo grupo, misma señal y mismo "medido") en una sola ficha: "EMA 10–200 (8)"
    const filas = pick(rows, 'indicador', S.tf).map((r) => ({ r, med: indMedido(r) })), runs = [];
    filas.forEach((f) => {
      const k = `${f.r.grupo}|${f.r.senal}|${f.med.textContent}`, u = runs[runs.length - 1];
      if (!IND_TODAS && u && u.k === k) u.fs.push(f); else runs.push({ k, fs: [f] });
    });
    const nGrp = runs.filter((u) => u.fs.length > 1).length, btn = document.getElementById('ind-todas');
    btn.hidden = !nGrp && !IND_TODAS; btn.textContent = IND_TODAS ? 'Agrupar los iguales' : `Ver todas (${filas.length})`; btn.setAttribute('aria-pressed', String(IND_TODAS));
    const nombreGrupo = (fs) => {
      const nm = fs.map((f) => f.r.indicador), m = nm.map((n) => /^(.*?)\s*(\d+(?:[.,]\d+)?)\s*$/.exec(n));
      if (m.every(Boolean) && new Set(m.map((x) => x[1])).size === 1) { const v = m.map((x) => parseFloat(x[2].replace(',', '.'))); return `${m[0][1]} ${Math.min(...v)}–${Math.max(...v)}`; }
      return nm.length === 2 ? `${nm[0]} y ${nm[1]}` : `${nm[0]} … ${nm[nm.length - 1]}`;
    };
    // una ficha por indicador: ▲/▼/◆ con el color de su señal y una marca de lo medido (↺ al revés, ✓ a favor); lo demás, en el tooltip
    let group = null, wrap = null;
    runs.forEach(({ fs }) => {
      const r = fs[0].r, multi = fs.length > 1;
      if (r.grupo !== group) { group = r.grupo; grid.append(el('span', 'ab-kicker ab-ind-g', group)); wrap = el('div', 'ab-ind-chips'); grid.append(wrap); }
      const ch = el('span', `ab-ic ab-${r.senal}`); ch.dataset.key = `${encodeURIComponent(r.tf)},${encodeURIComponent(r.indicador)}`;
      const lado = r.senal === 'compra' ? '▲' : r.senal === 'venta' ? '▼' : '◆', sw = fs[0].med.querySelector('.ab-sigchip'), tx = sw ? sw.textContent : '';
      const marca = /corrige|rebota|al revés/.test(tx) || /al revés/.test(fs[0].med.textContent) ? '↺' : /a favor/.test(tx) || /a favor/.test(fs[0].med.textContent) ? '✓' : '';
      ch.append(el('i', '', lado), el('b', '', multi ? `${nombreGrupo(fs)} (${fs.length})` : r.indicador));
      if (marca) ch.append(el('em', '', marca));
      ch.title = `${multi ? fs.map((f) => f.r.indicador).join(', ') : `${r.indicador}${r.valor === null ? '' : `: ${f2(num(r.valor))}`}`} · ${r.senal === 'compra' ? 'alcista' : r.senal === 'venta' ? 'bajista' : 'neutral'}. ${fs[0].med.title || ''}${!multi && r.detalle ? ` · ${r.detalle}` : ''}${r.vota ? '' : ' · no vota'}`.trim();
      wrap.append(ch);
    });
  }
  document.getElementById('ind-todas').addEventListener('click', () => { IND_TODAS = !IND_TODAS; if (S.rows) drawIndicators(S.rows); });

  // lo que paso de verdad despues de cada señal (medir_senales.py, BTC 2021-2026, cada 4 h, en 2021-24 y en 2025-26):
  // por temporalidad, dos letras = la hora siguiente y las 4 siguientes (en velas de 4 h: 4 h y 24 h).
  // R = al reves en los dos tramos (z <= -2: el precio suele ir para el otro lado), F = a favor, - = ~50% (no anticipa)
  const IND_MEDIDO = {"1h":{"ADX 14":"--","Awesome Oscillator":"-R","Bandas de Bollinger %B":"--","Bull Bear Power":"RR","CCI 20":"--","Canal de Keltner":"--","Chaikin Money Flow 20":"-R","Divergencia RSI":"--","Donchian 20":"--","EMA 10":"RR","EMA 100":"-R","EMA 20":"-R","EMA 200":"--","EMA 30":"-R","EMA 50":"-R","Estocástico %K (14,3,3)":"--","Hull MA 9":"--","Ichimoku línea base (26)":"RR","MACD (12,26)":"--","MFI 14":"--","Momentum 10":"--","Nube de Ichimoku":"-R","OBV":"-R","Parabolic SAR":"--","RSI 14":"F-","SMA 10":"RR","SMA 100":"--","SMA 20":"RR","SMA 200":"--","SMA 30":"RR","SMA 50":"-R","Stoch RSI (3,3,14,14)":"--","SuperTrend (10,3)":"-R","Ultimate Oscillator":"--","VWAP del dia":"RR","VWMA 20":"-R","Williams %R 14":"--"},"15m":{"ADX 14":"--","Awesome Oscillator":"--","Bandas de Bollinger %B":"--","Bull Bear Power":"--","CCI 20":"--","Canal de Keltner":"--","Chaikin Money Flow 20":"--","Divergencia RSI":"-F","Donchian 20":"--","EMA 10":"-R","EMA 100":"-R","EMA 20":"-R","EMA 200":"-R","EMA 30":"-R","EMA 50":"-R","Estocástico %K (14,3,3)":"--","Hull MA 9":"--","Ichimoku línea base (26)":"-R","MACD (12,26)":"--","MFI 14":"--","Momentum 10":"--","Nube de Ichimoku":"-R","OBV":"-R","Parabolic SAR":"--","RSI 14":"F-","SMA 10":"-R","SMA 100":"-R","SMA 20":"-R","SMA 200":"-R","SMA 30":"-R","SMA 50":"-R","Stoch RSI (3,3,14,14)":"--","SuperTrend (10,3)":"-R","Ultimate Oscillator":"--","VWAP del dia":"-R","VWMA 20":"--","Williams %R 14":"--"},"4h":{"ADX 14":"--","Awesome Oscillator":"-R","Bandas de Bollinger %B":"--","Bull Bear Power":"R-","CCI 20":"--","Canal de Keltner":"--","Chaikin Money Flow 20":"--","Divergencia RSI":"--","EMA 10":"RR","EMA 100":"--","EMA 20":"RR","EMA 200":"--","EMA 30":"-R","EMA 50":"--","Estocástico %K (14,3,3)":"--","Hull MA 9":"R-","Ichimoku línea base (26)":"-R","MACD (12,26)":"--","MFI 14":"--","Momentum 10":"--","Nube de Ichimoku":"--","OBV":"RR","Parabolic SAR":"-R","RSI 14":"--","SMA 10":"R-","SMA 100":"--","SMA 20":"RR","SMA 200":"--","SMA 30":"RR","SMA 50":"--","Stoch RSI (3,3,14,14)":"--","SuperTrend (10,3)":"--","Ultimate Oscillator":"-R","VWAP del dia":"R-","VWMA 20":"RR","Williams %R 14":"--"}};   // RSI 14 en 15 min y 1 h: medir_rsi.py (revierte la hora siguiente)
  function indMedido(r) {
    const td = el('td', 'ab-medido'), m = (IND_MEDIDO[r.tf] || {})[r.indicador], hz = r.tf === '4h' ? ['4 h', '24 h'] : ['1 h', '4 h'];
    // diario y semanal (medir_largos.py, 2017-2026, a 1, 7 y 30 dias): ninguno pasa, ni a favor ni al reves
    if (!m && (r.tf === '1d' || r.tf === '1w')) { td.append(el('span', 'ab-note', '~50%')); td.title = `Medido (velas ${r.tf === '1d' ? 'diarias' : 'semanales'} 2017–2026, a 1, 7 y 30 días): ~50%, no anticipa la dirección. No suma al análisis`; return td; }
    if (!m) { td.append(el('span', 'ab-note', 'sin medir')); td.title = 'Esta temporalidad no se midió (pocas velas)'; return td; }
    const lado = r.senal === 'compra' ? 1 : r.senal === 'venta' ? -1 : 0, txt = [];
    const k = m.includes('R') ? 'R' : m.includes('F') ? 'F' : '-', donde = hz.filter((_, i) => m[i] === k).join(' y ');
    let chip;
    if (k === 'R') chip = lado ? el('span', `ab-sigchip ab-${lado > 0 ? 'venta' : 'compra'}`, lado > 0 ? '▼ corrige' : '▲ rebota') : el('span', 'ab-note', 'al revés');
    else if (k === 'F') chip = lado ? el('span', `ab-sigchip ab-${lado > 0 ? 'compra' : 'venta'}`, lado > 0 ? '▲ a favor' : '▼ a favor') : el('span', 'ab-note', 'a favor');
    else chip = el('span', 'ab-note', '~50%');
    td.append(chip);
    td.title = k === 'R' ? `Medido: a ${donde} el precio fue para el lado contrario de lo que marca (en 2021–24 y en 2025–26)` : k === 'F' ? `Medido: a ${donde} fue para el lado que marca` : 'Medido: ~50%, no anticipa la dirección (como tirar una moneda)';
    return td;
  }

  function drawHits(rows) {
    const box = document.getElementById('hits'); box.replaceChildren();
    const todos = pick(rows, 'acierto'), hits = todos.filter((h) => (num(h.pronosticos_brier ?? h.pronosticos) || 0) >= 10);   // con menos de 10 casos el porcentaje no dice nada: no se muestra
    if (todos.length && !hits.length) { box.append(el('p', 'ab-note', 'Sin casos suficientes todavía (hacen falta 10 por plazo).')); return; }
    if (!hits.length) { box.append(el('p', 'ab-note', 'Cada predicción queda registrada. Los aciertos aparecen cuando se cumple el plazo de cada una, desde las próximas corridas.')); return; }
    const tbl = el('table', 'ab-tbl'); tbl.setAttribute('data-source', 'analisis'); tbl.setAttribute('data-row-key', 'tf,horizonte');
    const hr = el('tr');
    [['tf', 'Velas'], ['horizonte', 'Plazo'], ['pronosticos', 'Con sesgo'], ['aciertos', 'Aciertos'], ['brier', 'Brier'], ['en_rango', 'En rango 80%']].forEach(([f, t]) => { const th = el('th', ['tf', 'horizonte'].includes(f) ? '' : 'r', t); th.setAttribute('data-field', f); hr.append(th); });
    const th = el('thead'); th.append(hr); const tb = el('tbody');
    const pc = (v) => (num(v) === null ? '—' : `${f1(num(v))}%`);
    hits.forEach((h) => { const tr = el('tr'); tr.dataset.key = `${encodeURIComponent(h.tf)},${encodeURIComponent(h.horizonte)}`;
      const er = num(h.en_rango), cr = num(h.con_rango) || 0;
      [h.tf, h.horizonte, h.pronosticos, pc(h.aciertos), num(h.brier) === null ? '—' : ar.format('.5f')(num(h.brier))].forEach((v, i) => tr.append(el('td', i > 1 ? 'r' : '', String(v))));
      // con menos de 10 casos el porcentaje no dice nada (2 de 2 es "100%"): se muestra apagado y se avisa
      if ((num(h.pronosticos) || 0) < 10) { tr.children[3].style.color = 'var(--mute)'; tr.children[3].title = 'Pocos casos todavía: el porcentaje no dice nada'; tr.children[3].textContent += ' · pocos'; }
      // el rango es honesto si queda cerca de 80%: muy por debajo, el cono es angosto; muy por arriba, exagera
      const td = el('td', 'r', er === null ? '—' : `${f1(er)}% (${cr})`);
      if (er !== null && cr >= 30) { td.style.color = Math.abs(er - 80) <= 7 ? 'var(--hero-up)' : 'var(--hero-warn)'; td.title = Math.abs(er - 80) <= 7 ? 'Cerca del 80%: el rango es honesto' : er < 80 ? 'Debajo del 80%: el rango viene angosto' : 'Arriba del 80%: el rango viene ancho'; }
      tr.append(td); tb.append(tr); });
    tbl.append(th, tb); box.append(tbl, el('p', 'ab-note', `Los aciertos excluyen el 50/50. El Brier incluye todos los pronósticos vencidos. Menos de 0,250 mejora al 50/50. "En rango 80%": cuántas veces el precio terminó dentro del rango que anunció (lo honesto es cerca de 80%).${todos.length > hits.length ? ` ${todos.length - hits.length} plazo${todos.length - hits.length > 1 ? 's' : ''} con menos de 10 casos no se muestra${todos.length - hits.length > 1 ? 'n' : ''}.` : ''}`));
  }
  // ---------- en vivo dentro del grafico: libro de ordenes y trades (Binance, Bybit, OKX y Coinbase) ----------
  // Como una terminal de flujo, todo sobre el grafico: a la derecha, el libro sumado de los exchanges a la altura de
  // cada precio (los muros marcados); en las velas, burbujas con las ordenes grandes a mercado que van entrando; arriba,
  // el dinero que entro comprando y vendiendo en los ultimos minutos. Las operaciones que llegan juntas (mismo lado, a
  // menos de 150 ms) son una sola orden repartida entre exchanges: al pasarle el mouse (o tocarla) se ve cuanto entro en
  // cada uno; lo mismo con cada escalon del libro. Solo conecta en modo "En vivo" y con la pestaña a la vista.
  const VX = {
    binp: { n: 'Binance', k: 'perpetuo', c: '#eab308' }, bins: { n: 'Binance', k: 'spot', c: '#a16207' },
    byb: { n: 'Bybit', k: 'perpetuo', c: '#f97316' }, okx: { n: 'OKX', k: 'perpetuo', c: '#64748b' }, cb: { n: 'Coinbase', k: 'spot', c: '#3b82f6' },
    gate: { n: 'Gate', k: 'perpetuo', c: '#a855f7' },
  };
  const OKX_CT = { BTC: 0.01, ETH: 0.1, SOL: 1, XRP: 100 };
  const CRIPTO_SPOT = new Set(['BTC', 'ETH', 'SOL', 'XRP', 'ZEC']);
  const TR = { abierto: false, gen: 0, mon: null, socks: [], ping: 0, on: new Set(), grupos: [], abiertos: {}, libros: {}, hits: [], niv: [], pend: 0, ult: null,
    seg: new Map(), min1: new Map(), ventana: 60, pop: null };
  try { const v = +localStorage.getItem('ab-tape-ventana'); if ([30, 60, 300, 600].includes(v)) TR.ventana = v; } catch (e) { /* sin almacenamiento */ }
  window.abTR = TR;                                       // para las pruebas
  const TR_MIN = [10000, 25000, 50000, 100000, 250000, 500000, 1000000];
  const trMinDef = () => ({ BTC: 50000, ETH: 25000 }[MON()] || 10000);
  const trMin = () => { try { const v = +localStorage.getItem(`ab-tape-min:${MON()}`); if (TR_MIN.includes(v)) return v; } catch (e) { /* sin almacenamiento */ } return trMinDef(); };
  const usdK = (v) => (v >= 1e6 ? `${f1(v / 1e6)} M` : v >= 1e3 ? `${f0(v / 1e3)} mil` : f0(v));
  const usdC2 = (v) => (v >= 1e6 ? `${f1(v / 1e6)}M` : v >= 1e3 ? `${f0(v / 1e3)}k` : f0(v));
  const hms = (t) => new Date(t).toLocaleTimeString('es-AR', { ...tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const trActivo = () => TR.abierto && !document.hidden && MON() !== 'MELI';
  // lugar a la derecha de la ultima vela para el libro (en velas)
  // el pronostico (franja hasta la hora del plazo + su rotulo) necesita lugar a la derecha de la ultima vela
  const pronHueco = (nb) => (G.d && G.d.pron ? Math.min(Math.ceil(nb * 0.5), Math.ceil((G.d.pron.t - G.d.lastT) / G.d.tfMs) + Math.ceil((126 * nb) / Math.max(200, G.chart.timeScale().width()))) : 0);
  const vivoHueco = (nb) => Math.max(TR.abierto ? Math.ceil(nb * 0.24) : 0, pronHueco(nb));

  function trCerrar() {
    TR.gen++; clearInterval(TR.ping);
    TR.socks.forEach((w) => { try { w.close(); } catch (e) { /* ya cerrado */ } }); TR.socks = []; TR.on.clear(); trEstado();
  }
  function trConectar() {
    if (!trActivo()) { if (TR.socks.length) trCerrar(); return; }
    if (TR.socks.length && TR.mon === MON()) return;
    trCerrar();
    const gen = TR.gen, mon = MON(), sym = `${mon}USDT`, s = sym.toLowerCase();
    if (TR.mon !== mon) { TR.mon = mon; TR.grupos = []; TR.abiertos = {}; TR.libros = {}; TR.ult = null; TR.seg = new Map(); TR.min1 = new Map(); }
    const con = (k, url, alAbrir, alMsg) => {
      if (gen !== TR.gen) return;
      let w; try { w = new WebSocket(url); } catch (e) { return; }
      TR.socks.push(w);
      w.onopen = () => { TR.on.add(k); trEstado(); if (alAbrir) alAbrir(w); };
      w.onmessage = (e) => { if (gen !== TR.gen || typeof e.data !== 'string' || e.data === 'pong') return; try { alMsg(JSON.parse(e.data)); } catch (err) { /* mensaje raro */ } };
      w.onclose = () => { TR.on.delete(k); TR.socks = TR.socks.filter((x) => x !== w); if (gen === TR.gen) { trEstado(); setTimeout(() => { if (gen === TR.gen) con(k, url, alAbrir, alMsg); }, 4000); } };
    };
    // Binance perpetuos: operaciones (m = el comprador puso la orden que esperaba: vendio el apurado) y el libro (20 niveles)
    con('binp', `wss://fstream.binance.com/stream?streams=${s}@aggTrade/${s}@depth20@100ms`, null, (j) => {
      const d = j.data || {};
      if (d.e === 'aggTrade') trTrade('binp', d.m ? -1 : 1, +d.p, +d.q, +d.T);
      else if (d.b && d.a) trLibro('binp', d.b, d.a, true);
    });
    if (CRIPTO_SPOT.has(mon)) con('bins', `wss://stream.binance.com:9443/ws/${s}@aggTrade`, null, (d) => { if (d.e === 'aggTrade') trTrade('bins', d.m ? -1 : 1, +d.p, +d.q, +d.T); });
    // Bybit: operaciones y libro (foto y despues cambios)
    con('byb', 'wss://stream.bybit.com/v5/public/linear', (w) => w.send(JSON.stringify({ op: 'subscribe', args: [`publicTrade.${sym}`, `orderbook.50.${sym}`] })), (j) => {
      if (/^publicTrade/.test(j.topic || '')) (j.data || []).forEach((x) => trTrade('byb', x.S === 'Buy' ? 1 : -1, +x.p, +x.v, +x.T));
      else if (/^orderbook/.test(j.topic || '') && j.data) trLibro('byb', j.data.b || [], j.data.a || [], j.type === 'snapshot');
    });
    // OKX (contratos con el tamaño de cada moneda)
    const ct = OKX_CT[mon];
    if (ct) con('okx', 'wss://ws.okx.com:8443/ws/v5/public', (w) => w.send(JSON.stringify({ op: 'subscribe', args: [{ channel: 'trades', instId: `${mon}-USDT-SWAP` }, { channel: 'books5', instId: `${mon}-USDT-SWAP` }] })), (j) => {
      const ch = j.arg && j.arg.channel;
      if (ch === 'trades') (j.data || []).forEach((x) => trTrade('okx', x.side === 'buy' ? 1 : -1, +x.px, +x.sz * ct, +x.ts));
      else if (ch === 'books5' && j.data && j.data[0]) trLibro('okx', j.data[0].bids.map((b) => [b[0], +b[1] * ct]), j.data[0].asks.map((a) => [a[0], +a[1] * ct]), true);
    });
    // Coinbase (spot en dolares): en "matches" el lado es el de la orden que esperaba; el apurado es el contrario
    if (CRIPTO_SPOT.has(mon) && mon !== 'ZEC') con('cb', 'wss://ws-feed.exchange.coinbase.com', (w) => w.send(JSON.stringify({ type: 'subscribe', product_ids: [`${mon}-USD`], channels: ['matches'] })), (d) => {
      if (d.type === 'match') trTrade('cb', d.side === 'sell' ? 1 : -1, +d.price, +d.size, Date.parse(d.time));
    });
    TR.ping = setInterval(() => TR.socks.forEach((w) => { if (w.readyState !== 1) return; if (/bybit/.test(w.url)) w.send('{"op":"ping"}'); else if (/okx/.test(w.url)) w.send('ping'); }), 20000);
    trEstado();
  }

  // ---- operaciones: se juntan las que llegan juntas del mismo lado (una orden grande repartida entre exchanges)
  function trTrade(k, lado, p, q, t) {
    if (!(p > 0) || !(q > 0)) return;
    const ahora = performance.now(), usd = p * q;
    TR.ult = p;
    // todo el dinero (tambien lo chico), por segundo y por lado: para "compras contra ventas" de los ultimos minutos
    const sg = Math.floor(Date.now() / 1000), cu = TR.seg.get(sg) || [0, 0];
    cu[lado > 0 ? 0 : 1] += usd; TR.seg.set(sg, cu);
    // por minuto (hora del exchange) y por exchange: lo que entro en cada vela, para el detalle al pasar por ella
    const mi = Math.floor(t / 60000), mm = TR.min1.get(mi) || { c: {}, v: {}, n: 0 }, ld = lado > 0 ? mm.c : mm.v;
    ld[k] = (ld[k] || 0) + usd; mm.n += 1; TR.min1.set(mi, mm);
    if (TR.min1.size > 1500) { const lim = mi - 1450; TR.min1.forEach((_, x) => { if (x < lim) TR.min1.delete(x); }); }
    if (TR.seg.size > 700) { const lim = sg - 650; TR.seg.forEach((_, x) => { if (x < lim) TR.seg.delete(x); }); }
    let g = TR.abiertos[lado];
    if (!g || ahora - g.ult > 150) {
      if (g) trFin(g);
      g = TR.abiertos[lado] = { lado, t, t1: t, ult: ahora, usd: 0, q: 0, pq: 0, n: 0, pmin: p, pmax: p, partes: {} };
    }
    g.ult = ahora; g.t1 = Math.max(g.t1, t); g.usd += usd; g.q += q; g.pq += p * q; g.n += 1; g.pmin = Math.min(g.pmin, p); g.pmax = Math.max(g.pmax, p);
    const pa = g.partes[k] || (g.partes[k] = { usd: 0, q: 0, n: 0 }); pa.usd += usd; pa.q += q; pa.n += 1;
    clearTimeout(g.timer); g.timer = setTimeout(() => { if (TR.abiertos[lado] === g) { delete TR.abiertos[lado]; trFin(g); } }, 170);
  }
  function trFin(g) {
    clearTimeout(g.timer);
    if (g.usd < trMin()) return;
    g.p = g.pq / g.q;
    TR.grupos.push(g); if (TR.grupos.length > 800) TR.grupos.splice(0, TR.grupos.length - 800);
    trPintar();
  }

  // ---- libro: lo de cerca del precio al instante (websocket) y lo de mas lejos de la foto completa de cada pocos
  // segundos (libroBajar: 1.000 niveles de Binance y 500 de Bybit)
  function trLibro(k, bids, asks, foto) {
    const L = TR.libros[k] && !foto ? TR.libros[k] : (TR.libros[k] = { b: new Map(), a: new Map() });
    const pon = (m, xs) => xs.forEach((x) => { const p = +x[0], q = +x[1]; if (q > 0) m.set(p, q); else m.delete(p); });
    pon(L.b, bids); pon(L.a, asks); L.t = Date.now();
    trPintar();
  }
  function trNiveles(paso, lo, hi) {
    const out = { a: new Map(), b: new Map() }, ahora = Date.now();
    const vivos = Object.keys(TR.libros).filter((k) => ahora - TR.libros[k].t < 15000);
    const rango = {};
    vivos.forEach((k) => { const L = TR.libros[k]; rango[k] = [Math.min(...L.b.keys()), Math.max(...L.a.keys())]; });
    const sumar = (k, lado, p, q) => {
      if (!(q > 0) || p < lo || p > hi) return;
      const e = lado === 'a' ? Math.ceil(p / paso - 1e-9) * paso : Math.floor(p / paso + 1e-9) * paso;
      const o = out[lado].get(e) || { p: e, lado, usd: 0, por: {} }; o.usd += p * q; o.por[k] = (o.por[k] || 0) + p * q; out[lado].set(e, o);
    };
    vivos.forEach((k) => ['a', 'b'].forEach((lado) => TR.libros[k][lado].forEach((q, p) => sumar(k, lado, p, q))));
    const F = LIBRO.L && LIBRO.L.mon === MON() && ahora - LIBRO.L.t < 30000 ? LIBRO.L.L : [];
    F.forEach((x) => {
      const k = x.k, r = rango[k];
      x[0].forEach(([p, q]) => { if (!r || p < r[0]) sumar(k, 'b', p, q); });
      x[1].forEach(([p, q]) => { if (!r || p > r[1]) sumar(k, 'a', p, q); });
    });
    return [...out.a.values(), ...out.b.values()];
  }

  // ---- pintar (como mucho unas 6 veces por segundo)
  let trUlt = 0;
  function trPintar() {
    if (TR.pend || !TR.abierto) return;
    const espera = Math.max(0, 160 - (performance.now() - trUlt));
    TR.pend = setTimeout(() => { TR.pend = 0; trUlt = performance.now(); if (G.tr) G.tr.update(); }, espera);
  }
  function trFlujo() {
    const box = document.getElementById('vivo-flujo'); if (!box) return;
    box.hidden = !TR.abierto; if (!TR.abierto) return;
    const desde = Math.floor(Date.now() / 1000) - TR.ventana; let c = 0, v = 0;
    TR.seg.forEach((x, sg) => { if (sg > desde) { c += x[0]; v += x[1]; } });
    const n = c - v, tot = c + v;
    box.querySelector('.c b').textContent = tot ? usdK(c) : '—'; box.querySelector('.v b').textContent = tot ? usdK(v) : '—';
    const ne = box.querySelector('.n'); ne.textContent = tot ? `neto ${n >= 0 ? '+' : '−'}${usdK(Math.abs(n))}` : TR.on.size ? 'esperando operaciones' : 'conectando…';
    ne.className = `n ${n > 0 ? 'up' : n < 0 ? 'dn' : ''}`;
    box.querySelector('.ab-vivo-presbar i').style.width = `${tot ? (c / tot) * 100 : 50}%`;
    box.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.s === TR.ventana)));
  }
  function trEstado() {
    const e = document.getElementById('vivo-est'); if (!e) return;
    const ks = Object.keys(VX).filter((k) => TR.on.has(k));
    e.replaceChildren(...ks.map((k) => { const i = el('i'); i.style.background = VX[k].c; i.title = `${VX[k].n} ${VX[k].k}`; return i; }));
    e.title = ks.length ? `Conectado: ${ks.map((k) => `${VX[k].n} ${VX[k].k}`).join(', ')}` : 'Conectando…';
  }

  // ---- la tarjeta con el detalle (de una orden o de un escalon del libro)
  const trPop = document.createElement('div'); trPop.className = 'ab-trpop'; trPop.hidden = true; trPop.setAttribute('role', 'dialog');
  document.body.append(trPop);
  function trTarjeta(cosa, r, modo, armar) {
    clearTimeout(TR.popT);
    if (TR.pop && TR.pop.cosa === cosa && !trPop.hidden) { if (modo === 'toque') TR.pop.modo = 'toque'; return; }
    TR.pop = { cosa, modo };
    trPop.replaceChildren(...armar());
    trPop.hidden = false; trPop.classList.remove('is-in');
    const vw = document.documentElement.clientWidth, vh = window.innerHeight, w = trPop.offsetWidth, h = trPop.offsetHeight;
    const izq = r.left - w - 12 >= 12;                       // al costado (a la izquierda) si hay lugar: no tapa lo que se mira
    trPop.style.left = `${izq ? r.left - w - 12 : Math.max(12, Math.min(vw - w - 12, r.left + r.width / 2 - w / 2))}px`;
    trPop.style.top = `${izq ? Math.max(12, Math.min(vh - h - 12, r.top + r.height / 2 - h / 2)) : r.top - h - 10 > 12 ? r.top - h - 10 : Math.min(vh - h - 12, r.bottom + 10)}px`;
    requestAnimationFrame(() => trPop.classList.add('is-in'));
  }
  const filasPor = (por, total) => {
    const lista = el('div', 'ab-trpop-l');
    Object.entries(por).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => {
      const f = el('div', 'ab-trpop-f'), nm = el('span', 'n'); const dot = el('i'); dot.style.background = VX[k].c;
      nm.append(dot, el('b', '', VX[k].n), el('small', '', VX[k].k));
      const bar = el('span', 'bar'); const bi = el('i'); bi.style.width = `${(v / total) * 100}%`; bi.style.background = VX[k].c; bar.append(bi);
      f.append(nm, el('span', 'u', usdK(v)), el('span', 'pc', `${Math.round((v / total) * 100)}%`), bar);
      lista.append(f);
    });
    return lista;
  };
  function trNivelDetalle(n, r, modo) {
    trTarjeta(n, r, modo, () => {
      const top = el('div', `ab-trpop-h ${n.lado === 'b' ? 'c' : 'v'}`);
      top.append(el('span', '', n.lado === 'b' ? (n.muro ? '■ Muro de compras' : 'Compras esperando') : (n.muro ? '■ Muro de ventas' : 'Ventas esperando')), el('time', '', (() => { const d = Math.abs(n.p / (TR.ult || n.p) - 1) * 100; return `${n.lado === 'b' ? '−' : '+'}${d.toLocaleString('es-AR', { maximumFractionDigits: d < 0.1 ? 3 : d < 1 ? 2 : 1 })}% del precio`; })()));
      const big = el('div', 'ab-trpop-u'); big.append(el('b', '', `US$ ${usdK(n.usd)}`), el('span', '', ` en ${fp(n.p)}`));
      return [top, big, filasPor(n.por, n.usd), el('p', 'ab-trpop-pie', n.lado === 'b' ? 'Órdenes de compra que esperan en ese precio: si se mantienen, suelen frenar una baja. Se pueden retirar en un segundo.' : 'Órdenes de venta que esperan en ese precio: si se mantienen, suelen frenar una suba. Se pueden retirar en un segundo.')];
    });
  }
  // lo que entro en una vela mientras estaba en vivo: compras y ventas a mercado por exchange y las ordenes grandes
  // la historia de cada vela (las que no se vieron en vivo): compras y ventas a mercado de Binance perpetuo y spot (volumen
  // comprador de sus velas) y de Gate (sus estadisticas por periodo). Bybit, OKX y Coinbase no lo publican (o no lo dejan
  // leer desde una pagina): esos, solo en vivo. Se pide una vez por moneda y temporalidad, y se renueva cada minuto
  const HIST = {}, HIST_IV = { '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '4h': '4h', '1d': '1d', '1w': '1w', '1M': '1M' };
  const HIST_GATE = { '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '4h': '4h', '1d': '1d' };
  function trHist(mon, tf, listo) {
    const k = `${mon}|${tf}`, h = HIST[k];
    if (h && (h.pend || Date.now() - h.t < 60000)) { if (h.pend && listo) h.cb.push(listo); return h.m; }
    const nuevo = HIST[k] = { t: Date.now(), m: h ? h.m : new Map(), pend: true, cb: listo ? [listo] : [] };
    const sym = `${mon}USDT`, j = (u) => fetch(u, { signal: AbortSignal.timeout(9000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([
      HIST_IV[tf] ? j(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${HIST_IV[tf]}&limit=500`) : null,
      HIST_IV[tf] && CRIPTO_SPOT.has(mon) ? j(`https://api.binance.com/api/v3/klines?symbol=${sym}&interval=${HIST_IV[tf]}&limit=500`) : null,
      HIST_GATE[tf] ? j(`https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=${mon}_USDT&interval=${HIST_GATE[tf]}&limit=500`) : null,
      HIST_GATE[tf] ? j(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${mon}_USDT`) : null,
    ]).then(([fp, sp, gs, gc]) => {
      const m = new Map(), en = (t) => m.get(t) || (m.set(t, { c: {}, v: {} }), m.get(t));
      [[fp, 'binp'], [sp, 'bins']].forEach(([xs, ex]) => (Array.isArray(xs) ? xs : []).forEach((r) => { const q = +r[7], tb = +r[10]; if (q > 0) { const o = en(+r[0]); o.c[ex] = tb; o.v[ex] = Math.max(0, q - tb); } }));
      const mult = gc ? +gc.quanto_multiplier : 0;
      if (mult && Array.isArray(gs)) gs.forEach((x) => { const px = +x.mark_price; if (px > 0) { const o = en(x.time * 1000); o.c.gate = +x.long_taker_size * mult * px; o.v.gate = +x.short_taker_size * mult * px; } });
      nuevo.m = m; nuevo.pend = false; nuevo.cb.forEach((f) => f()); nuevo.cb = [];
    });
    return nuevo.m;
  }
  function trVela(b, r, modo) {
    const t0 = b.t, t1 = b.t + G.d.tfMs; let c = {}, v = {}, n = 0;
    TR.min1.forEach((m, mi) => { const t = mi * 60000; if (t < t0 || t >= t1) return; n += m.n;
      Object.entries(m.c).forEach(([k, x]) => { c[k] = (c[k] || 0) + x; }); Object.entries(m.v).forEach(([k, x]) => { v[k] = (v[k] || 0) + x; }); });
    // vista entera en vivo: lo de todos los exchanges; si no, la historia (y se rehace al llegar)
    const vivoDesde = TR.min1.size ? Math.min(...TR.min1.keys()) * 60000 : Infinity;
    let hist = false;
    if (!n || vivoDesde > t0) {
      const tf = S.tf, mon = MON();
      const H = trHist(mon, tf, () => { if (TR.pop && TR.pop.cosa === b && !trPop.hidden && MON() === mon && S.tf === tf) { const md = TR.pop.modo; TR.pop = null; trVela(b, r, md); } });
      const o = H.get(t0);
      if (o) { c = o.c; v = o.v; n = 1; hist = true; }
      else if (!n) {
        if (HIST[`${mon}|${tf}`] && HIST[`${mon}|${tf}`].pend) { trTarjeta(b, r, modo, () => [el('div', 'ab-trpop-h', `Vela de las ${horaAR(t0)}`), el('p', 'ab-trpop-pie', 'Buscando las compras y ventas de esta vela…')]); return true; }
        return false;
      }
    }
    const sc = Object.values(c).reduce((a, x) => a + x, 0), sv = Object.values(v).reduce((a, x) => a + x, 0), ne = sc - sv;
    const grandes = hist ? [] : TR.grupos.filter((g) => g.t >= t0 && g.t < t1).sort((a, x) => x.usd - a.usd).slice(0, 5);
    const desde = Math.max(t0, Math.min(...[...TR.min1.keys()].map((x) => x * 60000)));
    trTarjeta(b, r, modo, () => {
      const top = el('div', `ab-trpop-h ${ne >= 0 ? 'c' : 'v'}`);
      top.append(el('span', '', `Vela de las ${horaAR(t0)}`), el('time', '', hist ? 'historia' : desde > t0 ? `en vivo desde ${horaAR(desde)}` : 'en vivo, completa'));
      const big = el('div', 'ab-trpop-cv');
      const lado = (cl, tit, x) => { const d = el('div', cl); d.append(el('small', '', tit), el('b', '', `${usdK(x)}`)); return d; };
      big.append(lado('c', 'Compras a mercado', sc), lado('n', 'Neto', 0), lado('v', 'Ventas a mercado', sv));
      big.querySelector('.n b').textContent = `${ne >= 0 ? '+' : '−'}${usdK(Math.abs(ne))}`;
      const bar = el('div', 'ab-vivo-presbar'); const bi = el('i'); bi.style.width = `${sc + sv ? (sc / (sc + sv)) * 100 : 50}%`; bar.append(bi);
      const out = [top, big, bar];
      const por = el('div', 'ab-trpop-ex');
      [...new Set([...Object.keys(c), ...Object.keys(v)])].sort((a, x) => ((c[x] || 0) + (v[x] || 0)) - ((c[a] || 0) + (v[a] || 0))).forEach((k) => {
        const f = el('div', 'ab-trpop-exf'), nm = el('span', 'n'); const dot = el('i'); dot.style.background = VX[k].c;
        nm.append(dot, el('b', '', VX[k].n), el('small', '', VX[k].k));
        f.append(nm, el('span', 'c', usdK(c[k] || 0)), el('span', 'v', usdK(v[k] || 0)));
        por.append(f);
      });
      const hp = el('div', 'ab-trpop-exf ab-trpop-exh'); hp.append(el('span', '', 'Exchange'), el('span', 'c', 'Compras'), el('span', 'v', 'Ventas')); por.prepend(hp);
      out.push(por);
      if (grandes.length) {
        const gl = el('div', 'ab-trpop-gr'); gl.append(el('small', '', `Órdenes grandes (≥ ${usdK(trMin())})`));
        grandes.forEach((g) => { const f = el('div', g.lado > 0 ? 'c' : 'v');
          const ex = el('span', 'ex'); Object.entries(g.partes).sort((a, x) => x[1].usd - a[1].usd).forEach(([k, x]) => { const i = el('i'); i.style.background = VX[k].c; i.style.flexGrow = String(x.usd); i.title = `${VX[k].n} ${VX[k].k}: ${usdK(x.usd)}`; ex.append(i); });
          f.append(el('time', '', hms(g.t)), el('b', '', `${g.lado > 0 ? '▲' : '▼'} ${usdK(g.usd)}`), el('span', 'p', fp(g.p)), ex); gl.append(f); });
        out.push(gl);
      }
      if (hist) out.push(el('p', 'ab-trpop-pie', 'De la historia de cada exchange: Binance y Gate publican cuánto se compró y vendió a mercado en cada vela. Bybit, OKX y Coinbase, y las órdenes grandes, se ven en las velas que pasan con el modo en vivo prendido.'));
      return out;
    });
    return true;
  }
  const trPopCerrar = () => { clearTimeout(TR.popT); trPop.hidden = true; trPop.classList.remove('is-in'); TR.pop = null; };
  const trPopSoltar = () => { clearTimeout(TR.popT); TR.popT = setTimeout(() => { if (TR.pop && TR.pop.modo === 'hover') trPopCerrar(); }, 140); };
  document.addEventListener('pointerdown', (e) => { if (!trPop.hidden && !trPop.contains(e.target) && !e.target.closest('#chart')) trPopCerrar(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') trPopCerrar(); });
  window.addEventListener('scroll', trPopCerrar, { passive: true });

  // ---- dibujo: el libro a la derecha (barras a la altura de su precio) y las burbujas de las ordenes
  function drawTrades(ctx, w, h) {
    TR.hits = []; TR.niv = [];
    if (!TR.abierto || !G.d || TR.mon !== MON()) return;
    const P = G.P, min = trMin(), t0 = G.d.t0, ms = G.d.tfMs;
    ctx.save();
    // libro: escalones de ~5 px; las barras salen del borde derecho y ocupan hasta el 22% del ancho
    const pTop = G.c.coordinateToPrice(0), pBot = G.c.coordinateToPrice(h);
    if (pTop !== null && pBot !== null && pTop > pBot) {
      const crudo = ((pTop - pBot) / h) * 5, e10 = Math.pow(10, Math.floor(Math.log10(crudo))), m = crudo / e10;
      const paso = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e10;
      const N = trNiveles(paso, pBot, pTop);
      if (N.length) {
        const ord = N.map((n) => n.usd).sort((a, b) => a - b), mx = ord[ord.length - 1], tope = ord[Math.max(0, ord.length - 4)];
        const med = ord[Math.floor(ord.length / 2)] || 1, anchoMax = Math.min(w * 0.22, 240);
        N.forEach((n) => {
          const y0 = Y(n.lado === 'a' ? n.p : n.p + paso), y1 = Y(n.lado === 'a' ? n.p - paso : n.p); if (y0 === null || y1 === null) return;
          const yA = Math.min(y0, y1), alto = Math.max(1, Math.abs(y1 - y0) - 1), ancho = Math.max(1, Math.pow(n.usd / mx, 0.7) * anchoMax);
          n.muro = n.usd >= tope && n.usd >= med * 4;
          const col = n.lado === 'a' ? P.dn : P.up;
          ctx.fillStyle = alpha(col, n.muro ? 0.75 : 0.42); ctx.fillRect(w - ancho, yA, ancho, alto);
          TR.niv.push({ y0: yA - 1, y1: yA + alto + 1, x0: w - Math.max(ancho, 24), n });
        });
        // los muros, con su monto (como etiqueta al costado de la barra)
        ctx.font = `600 10px ${P.font}`; ctx.textBaseline = 'middle';
        const usados = [];
        N.filter((n) => n.muro).sort((a, b) => b.usd - a.usd).forEach((n) => {
          const y = Y(n.p); if (y === null || y < 8 || y > h - 8 || usados.some((u) => Math.abs(u - y) < 18)) return;
          usados.push(y);
          const txt = `MURO ${usdC2(n.usd)}`, tw = ctx.measureText(txt).width + 10, ancho = Math.max(1, Math.pow(n.usd / mx, 0.7) * anchoMax), x = Math.max(4, w - ancho - tw - 6);
          ctx.fillStyle = alpha(P.panel || '#fff', 0.92); ctx.strokeStyle = alpha(n.lado === 'a' ? P.dn : P.up, 0.9); ctx.lineWidth = 1;
          ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y - 8, tw, 16, 8); else ctx.rect(x, y - 8, tw, 16); ctx.fill(); ctx.stroke();
          ctx.fillStyle = n.lado === 'a' ? P.dn : P.up; ctx.fillText(txt, x + 5, y + 0.5);
        });
      }
    }
    ctx.restore();
  }
  // mouse encima (o un toque) de una vela o de un escalon del libro: su detalle
  (function () {
    const box = document.getElementById('chart'); let dn = null;
    const pegar = (e) => {
      if (!TR.abierto) return null;
      const rc = box.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top;
      const n = TR.niv.find((q) => y >= q.y0 && y <= q.y1 && x >= q.x0);
      if (n) return ['n', n.n, { left: rc.left + n.x0, top: rc.top + n.y0, width: rc.width - n.x0, height: n.y1 - n.y0, bottom: rc.top + n.y1 }];
      // la vela debajo del mouse (entre su minimo y su maximo, con un margen)
      if (!G.d || !G.chart) return null;
      const lg = G.chart.timeScale().coordinateToLogical(x); if (lg === null) return null;
      const b = G.d.all[Math.round(lg)]; if (!b) return null;
      const yh = Y(b.h), yl = Y(b.l), xc = X(b.t); if (yh === null || yl === null || xc === null || y < yh - 6 || y > yl + 6) return null;
      const half = Math.max(3, (X(b.t + G.d.tfMs) - xc) / 2);
      return ['v', b, { left: rc.left + xc - half, top: rc.top + yh, width: half * 2, height: Math.max(4, yl - yh), bottom: rc.top + yl }];
    };
    const abrir = (hit, modo) => (hit[0] === 'v' ? trVela(hit[1], hit[2], modo) : trNivelDetalle(hit[1], hit[2], modo));
    box.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || e.buttons || (window.abDib && window.abDib.modo)) return;
      const hit = pegar(e);
      if (hit && abrir(hit, 'hover') !== false) { box.style.cursor = hit[0] === 'n' ? 'pointer' : ''; } else { if (box.style.cursor === 'pointer') box.style.cursor = ''; if (TR.pop && TR.pop.modo === 'hover') trPopSoltar(); }
    });
    box.addEventListener('pointerleave', () => { if (TR.pop && TR.pop.modo === 'hover') trPopSoltar(); });
    box.addEventListener('pointerdown', (e) => { dn = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
    box.addEventListener('pointerup', (e) => {
      if (!dn || (window.abDib && window.abDib.modo)) return;
      if (Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 6 || Date.now() - dn.t > 500) return;
      const hit = pegar(e);
      if (hit && abrir(hit, 'toque') !== false) e.stopPropagation(); else if (!trPop.hidden) trPopCerrar();
    }, true);
  })();

  // ---- modo "En vivo": prender y apagar, ventana del dinero y monto minimo de las burbujas
  (function () {
    const btn = document.getElementById('vivo-btn'), chip = document.getElementById('vivo-chip');
    const poner = (on, ajustar = true) => {
      TR.abierto = on; document.documentElement.classList.toggle('ab-vivo-on', on);
      [btn, chip].forEach((b) => b && b.setAttribute('aria-pressed', String(on)));
      try { localStorage.setItem('ab-vivo', on ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
      if (!on) trPopCerrar();
      trConectar(); trFlujo(); if (G.tr) G.tr.update();
      if (on) libroTic();
      // lugar a la derecha de la ultima vela para el libro (o devolverlo), si se esta mirando lo ultimo
      if (ajustar && G.chart && G.d) {
        const ts = G.chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return;
        const total = G.d.all.length + G.d.futN, len = r.to - r.from, hu = Math.ceil(len * 0.24);
        if (r.to >= total - 2) ts.setVisibleLogicalRange(on ? { from: total + 1 + hu - len, to: total + 1 + hu } : { from: total + 1 - len, to: total + 1 });
      }
    };
    btn.addEventListener('click', () => poner(!TR.abierto));
    chip.addEventListener('click', () => poner(!TR.abierto));
    const box = document.getElementById('vivo-flujo');
    box.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
      TR.ventana = +b.dataset.s; try { localStorage.setItem('ab-tape-ventana', String(TR.ventana)); } catch (e) { /* idem */ } trFlujo();
    }));
    const sel = document.getElementById('vivo-min');
    const llenar = () => { sel.replaceChildren(...TR_MIN.map((v) => { const o = el('option', '', `grandes ≥ ${usdC2(v)}`); o.value = v; o.selected = v === trMin(); return o; })); };
    sel.addEventListener('change', () => { try { localStorage.setItem(`ab-tape-min:${MON()}`, sel.value); } catch (e) { /* idem */ } TR.grupos = TR.grupos.filter((g) => g.usd >= +sel.value); if (G.tr) G.tr.update(); });
    llenar();
    let on0 = false; try { on0 = localStorage.getItem('ab-vivo') === '1'; } catch (e) { /* idem */ }
    poner(on0, false);
    document.addEventListener('visibilitychange', () => (document.hidden ? trCerrar() : trConectar()));
    setInterval(() => { trFlujo(); if (trActivo() && TR.mon !== MON()) { llenar(); trConectar(); } else if (!trActivo() && TR.socks.length) trCerrar(); else if (trActivo() && !TR.socks.length) trConectar(); }, 1000);
  })();

  dash.onData(draw);   // al final: todo lo de arriba (tambien el grafico) ya esta definido
})();
/* ---------- ayudas ocultas: una tarjeta que explica cada indicador y cada dato ----------
   Con mouse: pasar por encima (un instante) muestra la tarjeta. Con el dedo: mantener apretado; se cierra al tocar en
   otro lado. Con teclado: al enfocar. Las etiquetas se reconocen solas por su texto (GLOSARIO), asi alcanza con sumar
   una entrada para que un indicador nuevo tenga su ayuda en toda la app. Lo de "Que estas viendo" ya se explica solo. */
(function () {
  // [patron del texto, categoria, titulo, que es, si apunta a la suba, si apunta a la baja, nota (medido), solo dentro de]
  const C = { tend: 'Tendencia', osc: 'Oscilador', vol: 'Volatilidad', volu: 'Volumen y flujo', der: 'Derivados', est: 'Estructura del precio',
    pat: 'Patrón', app: 'Análisis de la app', herr: 'Herramienta', macro: 'Contexto' };
  const G = [
    // ----- medias y tendencia -----
    [/^EMA 20 \/ 50/, 'tend', 'Medias móviles EMA 20, 50 y 200', 'Tres líneas con el precio promedio de las últimas 20, 50 y 200 velas, pesando más las recientes. La 20 sigue lo inmediato, la 50 el tramo medio y la 200 la tendencia de fondo.',
      'Precio arriba de las tres y la 20 sobre la 50: la tendencia acompaña la suba.', 'Precio debajo y la 20 bajo la 50: la tendencia acompaña la baja.',
      'Medido en BTC: en 1 a 4 horas, cuando todo marca suba el precio suele corregir un poco. Pesan más en diario y semanal.'],
    [/^(vs )?EMA ?\d+/, 'tend', 'Media móvil exponencial (EMA)', 'El precio promedio de las últimas velas, dando más peso a las más nuevas. Suaviza el ruido para ver hacia dónde va el precio; el número es cuántas velas promedia.',
      'Precio arriba de la media: compradores al mando en ese plazo.', 'Precio debajo: vendedores al mando.', 'La EMA 200 diaria es la referencia más mirada del mercado: arriba, mercado sano; abajo, débil.'],
    [/^(vs )?(SMA ?\d+|media simple)/i, 'tend', 'Media móvil simple (SMA)', 'El promedio común del cierre de las últimas velas, todas con el mismo peso. Es más lenta que la EMA y marca mejor la tendencia larga.',
      'Precio arriba de la media: tendencia a favor.', 'Precio debajo: tendencia en contra.', 'La media simple de 200 días separa, por costumbre, el mercado alcista del bajista.'],
    [/^VWMA/, 'tend', 'Media ponderada por volumen (VWMA)', 'Un promedio del precio donde cada vela pesa según cuánto se operó: las velas con mucho volumen mueven más la línea.',
      'Precio arriba: las compras con volumen sostienen la suba.', 'Precio debajo: las ventas con volumen mandan.'],
    [/^Hull MA/, 'tend', 'Media de Hull', 'Una media muy rápida y suave, hecha para seguir al precio con poco retraso.', 'Línea que sube y precio arriba: impulso alcista.', 'Línea que baja y precio debajo: impulso bajista.'],
    [/^Ichimoku l[ií]nea base/, 'tend', 'Ichimoku, línea base (Kijun)', 'El punto medio entre el máximo y el mínimo de las últimas 26 velas: el "precio justo" del tramo.', 'Precio arriba de la línea base: sesgo alcista.', 'Precio debajo: sesgo bajista.'],
    [/^(Nube de Ichimoku|Ichimoku)/, 'tend', 'Nube de Ichimoku', 'Una franja que proyecta soporte y resistencia hacia adelante, armada con los puntos medios de distintos plazos.',
      'Precio arriba de la nube: tendencia alcista; la nube hace de piso.', 'Precio debajo: tendencia bajista; la nube hace de techo.', 'Dentro de la nube: zona de indecisión.'],
    [/^Parabolic SAR/, 'tend', 'Parabolic SAR', 'Puntitos que acompañan al precio y se acercan a medida que la tendencia madura. Sirve para seguir una tendencia y ubicar un stop.',
      'Puntos debajo del precio: tendencia alcista.', 'Puntos arriba: tendencia bajista. Cuando cambian de lado, la tendencia giró.'],
    [/^SuperTrend/, 'tend', 'SuperTrend', 'Una línea que sigue al precio a una distancia de 3 veces su movimiento típico (ATR). Solo cambia de lado cuando el precio la cruza con un cierre.',
      'Línea verde debajo del precio: tendencia alcista.', 'Línea roja arriba: tendencia bajista.'],
    [/^(ADX|\+DI)/, 'tend', 'ADX y DI (fuerza de la tendencia)', 'El ADX mide qué tan fuerte es la tendencia, sin importar para qué lado (0 a 100). Los DI dicen el lado: +DI compradores, −DI vendedores.',
      '+DI arriba del −DI con ADX sobre 25: suba con fuerza.', '−DI arriba del +DI con ADX sobre 25: baja con fuerza.', 'ADX debajo de 20: mercado sin tendencia, de rango.'],
    [/^Donchian/, 'tend', 'Canal de Donchian', 'El máximo y el mínimo de las últimas 20 velas. Romper el borde marca un precio nuevo para ese plazo.', 'Cierre arriba del borde superior: ruptura alcista.', 'Cierre debajo del borde inferior: ruptura bajista.'],
    // ----- osciladores -----
    [/^RSI · MACD/, 'osc', 'Paneles RSI y MACD', 'Dos paneles debajo del precio. El RSI mide si la suba o la baja está estirada; el MACD mide el impulso y sus cambios.',
      'RSI saliendo de abajo de 30, o MACD cruzando arriba de su señal: impulso alcista.', 'RSI cayendo desde arriba de 70, o MACD cruzando abajo: impulso bajista.'],
    [/^(Stoch RSI|Estoc[aá]stico RSI)/, 'osc', 'Stoch RSI', 'El estocástico aplicado al RSI: un RSI más sensible, de 0 a 100, que reacciona antes.',
      'Cruce hacia arriba debajo de 20: rebote probable.', 'Cruce hacia abajo arriba de 80: freno probable.'],
    [/^(⟲ )?Posible (reversión|rebote)|^↗ Sobrecompra/, 'osc', 'Posibilidad de reversión (RSI)', 'El RSI de 14 velas está en sobrecompra (70 o más) o en sobreventa (30 o menos): la suba o la baja está estirada.',
      'Medido en velas de 15 min y 1 h (BTC 2021–2026): con sobreventa, la hora siguiente rebotó 3 a 6 puntos más seguido que lo normal (en 1 h, también a 4 h).',
      'Con sobrecompra en 15 min y 1 h, la hora siguiente corrigió 3 a 6 puntos más seguido. Ojo: en el diario es al revés, la semana siguiente suele seguir subiendo.',
      'Es una posibilidad, no una certeza: en 4 h y en el semanal no anticipa (~50%).'],
    [/^RSI/, 'osc', 'RSI · Índice de fuerza relativa', 'Compara las subas con las bajas de las últimas 14 velas y lo resume de 0 a 100. Dice si el movimiento está estirado.',
      'Debajo de 30 (sobreventa): la baja está estirada. Medido: en 15 min y 1 h suele rebotar la hora siguiente.', 'Arriba de 70 (sobrecompra): la suba está estirada. Medido: en 15 min y 1 h suele corregir la hora siguiente; en el diario, al revés, suele seguir.',
      'Si el precio hace un extremo nuevo y el RSI no, es una divergencia: el movimiento pierde fuerza.'],
    [/^MACD/, 'osc', 'MACD', 'La diferencia entre dos medias (12 y 26) y su señal (9). Las barras muestran la distancia entre las dos líneas: el impulso.',
      'MACD cruza arriba de su señal o las barras crecen: el impulso acompaña la suba.', 'Cruza abajo o las barras caen: el impulso acompaña la baja.', 'Medido en BTC: después del cruce el precio fue para ese lado ~50% (en 1 h, 4 h y diario). No suma a la predicción.'],
    [/^Estoc[aá]stico/, 'osc', 'Estocástico', 'Dónde cerró el precio dentro del rango de las últimas 14 velas, de 0 (en el mínimo) a 100 (en el máximo).',
      'Debajo de 20 y girando hacia arriba: rebote probable.', 'Arriba de 80 y girando hacia abajo: freno probable.'],
    [/^CCI/, 'osc', 'CCI · Índice del canal de commodities', 'Cuánto se alejó el precio de su promedio, comparado con lo que suele alejarse.', 'Debajo de −100: estirado a la baja, suele rebotar.', 'Arriba de +100: estirado a la suba, suele frenar.'],
    [/^Awesome/, 'osc', 'Awesome Oscillator', 'La diferencia entre una media rápida (5) y una lenta (34) del punto medio de cada vela: el impulso del mercado.',
      'Barras arriba de cero y creciendo: impulso alcista.', 'Barras debajo de cero y cayendo: impulso bajista.'],
    [/^Momentum/, 'osc', 'Momentum', 'Cuánto cambió el precio contra hace 10 velas.', 'Positivo y creciendo: la suba acelera.', 'Negativo y cayendo: la baja acelera.'],
    [/^Williams/, 'osc', 'Williams %R', 'Como el estocástico pero invertido: de 0 (en el máximo de 14 velas) a −100 (en el mínimo).', 'Debajo de −80: sobreventa, suele rebotar.', 'Arriba de −20: sobrecompra, suele frenar.'],
    [/^Bull Bear Power/, 'osc', 'Bull Bear Power', 'La distancia del máximo y del mínimo de la vela a una media de 13: cuánto empujan compradores y vendedores.',
      'Positivo y creciendo: los compradores empujan.', 'Negativo y cayendo: los vendedores empujan.'],
    [/^Ultimate/, 'osc', 'Ultimate Oscillator', 'Mezcla la presión compradora de 7, 14 y 28 velas en un solo número de 0 a 100, para no depender de un solo plazo.',
      'Debajo de 30: sobreventa.', 'Arriba de 70: sobrecompra.'],
    [/^MFI/, 'osc', 'MFI · Índice de flujo de dinero', 'Un RSI que también mira el volumen: cuánto dinero entra contra cuánto sale.', 'Debajo de 20: salió mucho dinero, suele rebotar.', 'Arriba de 80: entró mucho, suele frenar.'],
    [/^Osciladores$/, 'osc', 'Osciladores', 'Indicadores que van y vienen entre extremos (RSI, estocástico, CCI…). Sirven para ver si un movimiento está estirado o perdiendo fuerza.',
      'Mayoría alcista: impulso a favor de la suba.', 'Mayoría bajista: impulso a favor de la baja.'],
    [/^Medias móviles$/, 'tend', 'Medias móviles', 'El voto de las 15 medias (EMA, SMA, Ichimoku, VWMA, Hull): cuántas tienen al precio arriba y cuántas abajo.',
      'Mayoría alcista: el precio está arriba de la mayoría de sus promedios.', 'Mayoría bajista: está debajo.',
      'Medido en BTC: a 1–4 horas, cuando casi todas marcan suba suele venir una corrección.'],
    // ----- volatilidad -----
    [/^(Bandas de )?Bollinger( %B)?/, 'vol', 'Bandas de Bollinger', 'Una media de 20 velas con una banda arriba y otra abajo, a 2 desvíos. Encierran el rango normal del precio; %B dice dónde está dentro de ese rango (0 = banda de abajo, 100 = la de arriba).',
      'Precio debajo de la banda inferior: suele volver adentro (rebote).', 'Precio arriba de la superior: suele volver adentro (freno).',
      'Medido en BTC: fuera de banda, la hora siguiente volvió hacia adentro el 56–59% de las veces. Bandas muy angostas: suele venir una expansión.'],
    [/^Bollinger comprimidas/, 'vol', 'Bollinger comprimidas', 'Las bandas están entre las más angostas de sus últimas 720 velas: el mercado se quedó quieto.', null, null, 'Después de una compresión suele venir un movimiento fuerte; la dirección no la dice.'],
    [/^(Precio (arriba|debajo) de la banda)/, 'vol', 'Precio fuera de las Bollinger', 'El precio salió del rango normal de las últimas 20 velas.', 'Debajo de la banda: suele volver adentro, para arriba.', 'Arriba de la banda: suele volver adentro, para abajo.', 'Medido en BTC: vuelve hacia adentro el 56–59% de las veces en la hora siguiente.'],
    [/^Canal de Keltner/, 'vol', 'Canal de Keltner', 'Una media con un canal a 2 veces el movimiento típico (ATR) de cada lado. Parecido a Bollinger pero más estable.',
      'Cierre arriba del canal: impulso alcista fuerte.', 'Cierre debajo: impulso bajista fuerte.'],
    [/^ATR/, 'vol', 'ATR · Rango verdadero promedio', 'Cuánto se mueve en promedio una vela, de punta a punta (14 velas). No dice dirección: dice cuánto se mueve.', null, null, 'Sirve para poner stops: un stop más cerca que 1 ATR suele saltar por ruido.'],
    [/^(Mercado (agitado|en calma)|El mercado se despert|Volatilidad (\d|·)|volatilidad \d)/i, 'vol', 'Volatilidad', 'Cuánto se está moviendo el precio comparado con lo habitual de este horario.', null, null, 'Más volatilidad = más chance de movimiento fuerte, para cualquier lado.'],
    // ----- volumen y flujo -----
    [/^VWAP · Perfil/, 'volu', 'VWAP y perfil de volumen', 'El VWAP (línea fucsia) es el precio promedio de la sesión pesado por volumen. El perfil (barras a la derecha, verdes de compra y rojas de venta) muestra cuánto se operó en cada precio; el POC es el precio con más volumen y VAH–VAL encierran el 70%.',
      null, null, 'Medido en BTC: arriba del VWAP o del POC el precio suele volver hacia ellos en las horas siguientes; no son señal de seguir. Los bordes del perfil suelen frenar al precio.'],
    [/^VWAP/, 'volu', 'VWAP · Precio promedio por volumen', 'El precio promedio de la sesión, pesando cada operación por su tamaño. Es la referencia que usan los grandes para saber si compraron caro o barato.',
      null, null, 'Medido en BTC: estar arriba no es señal de compra; en 1–4 horas el precio suele volver hacia el VWAP.'],
    [/^OBV/, 'volu', 'OBV · Volumen en balance', 'Suma el volumen de las velas que suben y resta el de las que bajan. Muestra si el volumen acompaña al precio.',
      'OBV subiendo: el volumen acompaña la suba.', 'OBV bajando: el volumen acompaña la baja.'],
    [/^Chaikin/, 'volu', 'Chaikin Money Flow', 'Si las velas cierran cerca de su máximo con volumen (entra dinero) o cerca de su mínimo (sale dinero), en 20 velas.',
      'Positivo: entra dinero.', 'Negativo: sale dinero.'],
    [/^(Volumen relativo|Volumen [\d,.]+ veces)/, 'volu', 'Volumen relativo', 'El volumen de esta vela comparado con el promedio de las últimas 20.', null, null, 'Volumen muy alto (2 veces o más) confirma que el movimiento tiene participación; suele venir con movimientos fuertes.'],
    [/^Delta$/, 'volu', 'Delta', 'Cuánto se compró a mercado menos cuánto se vendió a mercado en cada vela (perpetuos de Binance). Comprar "a mercado" es el apurado que acepta el precio que hay.',
      'Barras verdes: ganaron los compradores apurados.', 'Barras rojas: ganaron los vendedores apurados.', 'Medido en BTC: a 1–4 horas, el delta solo cuenta al revés (el precio suele corregir). Lo útil es compararlo con el precio.'],
    [/^(CVD$|Flujo · CVD)/, 'volu', 'CVD · Delta acumulado', 'El delta sumado vela tras vela: la línea gris en perpetuos, la celeste en spot (compra real, sin apalancamiento). La naranja es el interés abierto.',
      'El precio hace un mínimo nuevo y el CVD no: las ventas se agotan.', 'El precio hace un máximo nuevo y el CVD no: la suba no tiene compradores detrás.',
      'Medido en BTC: esas divergencias aciertan 56–60%. Si en spot se compra mientras el precio cae más de 1% en 24 h, las 4 h siguientes subieron 57–60%.'],
    [/^Divergencia de CVD/, 'volu', 'Divergencia de CVD', 'El precio hizo un extremo de 24 horas pero las compras (o ventas) agresivas no lo acompañaron.', 'Mínimo nuevo sin ventas detrás: suele rebotar.', 'Máximo nuevo sin compras detrás: suele bajar.', 'Medido en BTC 2021–2026: acierta 56–60%.'],
    [/^En spot se (compra|vende)/, 'volu', 'Absorción en spot', 'En el mercado spot (compra real, sin apalancamiento) se hace lo contrario de lo que hace el precio.', 'Spot compra mientras el precio cae: alguien absorbe las ventas.', 'Spot vende mientras el precio sube: la suba es apalancada.', 'Medido en BTC: las 4 h siguientes van para el lado del spot 53–60% de las veces.'],
    [/^Compras vs ventas a mercado/, 'volu', 'Compras contra ventas a mercado', 'Cuánto se compró contra cuánto se vendió a mercado en ese plazo, en los perpetuos.', 'Más compras: presión compradora.', 'Más ventas: presión vendedora.'],
    [/^(Libro$|Manchas azules)/, 'volu', 'Mapa de calor del libro', 'Las órdenes que esperaban en el libro (Binance y Bybit) a cada momento: más amarillo, más plata esperando en ese precio.',
      'Una zona grande de compras debajo que se mantiene: suele frenar la baja.', 'Una zona grande de ventas arriba que se mantiene: suele frenar la suba.', 'Si la zona desaparece cuando el precio llega, era de mentira (spoofing).'],
    [/^(Libros de (órdenes|\d+ exchanges)|Presión del libro)/, 'volu', 'Libro de órdenes', 'Las órdenes de compra y de venta que están esperando cerca del precio, sumando varios exchanges.',
      'Más compras esperando debajo: hay quien sostiene el precio.', 'Más ventas esperando arriba: hay quien frena la suba.', 'Son órdenes, no posiciones: se pueden retirar en un segundo.'],
    [/^Comprar a mercado mueve/, 'volu', 'Slippage', 'Cuánto movería el precio una compra o venta a mercado de ese tamaño, comiéndose el libro. En pb: centésimos de 1%.', null, null, 'Si el slippage crece, el libro está flaco y el precio se mueve más fácil.'],
    // ----- derivados -----
    [/^(OI$|Open interest)/, 'der', 'Interés abierto (OI)', 'Cuántos contratos de futuros hay abiertos en total. Sube cuando entran posiciones nuevas y baja cuando se cierran o liquidan.',
      'Precio y OI suben juntos: entran longs nuevos, suba con fuerza.', 'Precio baja y OI sube: entran shorts nuevos, baja con fuerza.', 'Si el precio se mueve y el OI baja, son cierres: el movimiento no tiene dinero nuevo.'],
    [/^Funding/, 'der', 'Funding (tasa de financiamiento)', 'Lo que pagan los longs a los shorts (o al revés) cada 8 horas en los perpetuos, para que su precio siga al spot.',
      'Funding negativo: los shorts pagan, el mercado está pesimista y apalancado a la baja.', 'Funding muy positivo: los longs pagan caro, mucho apalancamiento comprado.', 'Medido: los extremos de funding no anticiparon la dirección de forma estable.'],
    [/^Cuentas long \/ short/, 'der', 'Cuentas long / short', 'Cuántas cuentas están compradas por cada una vendida en futuros de Binance.', 'Muchos shorts: si sube, sus cierres empujan más.', 'Muchos longs: si baja, sus liquidaciones empujan más.', 'La mayoría de las cuentas son chicas: el exceso de un lado suele ir en contra.'],
    [/^Perpetuo vs spot/, 'der', 'Perpetuo contra spot', 'La diferencia de precio entre el futuro perpetuo y el spot.', 'Perpetuo con descuento: ventas apalancadas o coberturas, miedo.', 'Perpetuo caro: compras apalancadas, calentamiento.'],
    [/^Prima de Coinbase/, 'der', 'Prima de Coinbase', 'Cuánto más caro (o barato) está BTC en Coinbase contra Binance. Coinbase es donde compran los fondos y las empresas de EE.UU.',
      'Prima positiva: compran los institucionales de EE.UU.', 'Prima negativa: venden.'],
    [/^(Liquidaciones$|Mapa de liquidaciones|Barras junto al eje)/, 'der', 'Mapa de liquidaciones', 'Dónde se liquidarían, en forma forzada, las posiciones apalancadas si el precio llega ahí. Se estima con el interés abierto y los apalancamientos más usados.',
      'Muchos shorts arriba: si el precio llega, sus liquidaciones pueden acelerar la suba.', 'Muchos longs abajo: si llega, pueden acelerar la baja.', 'Medido en BTC 2021–2026: no es un imán. Con más liquidaciones de un lado, el precio fue para el otro lado el 52–53% de las veces (de 1 hora a 1 día). Sirve para saber dónde se puede acelerar.'],
    [/^(Más|Menos) liquidaciones/, 'der', 'Liquidaciones cerca', 'Hay más posiciones para liquidar de un lado que del otro, a menos de 3%. Suelen juntarse donde el precio viene de correr.', 'Más longs abajo: medido, el precio suele subir (52–53%).', 'Más shorts arriba: medido, el precio suele bajar (52–53%).', 'No es un imán: medido en BTC 2021–2026, de 1 hora a 1 día el precio fue más veces para el otro lado.'],
    [/^Liquidaciones reales/, 'der', 'Liquidaciones reales', 'Las posiciones que efectivamente se liquidaron en la última hora.', 'Se liquidan shorts: la suba los obligó a comprar.', 'Se liquidan longs: la baja los obligó a vender.', 'Una ola grande de liquidaciones suele marcar el final de un tirón.'],
    [/^(Volatilidad implícita|Las opciones esperan)/, 'der', 'Volatilidad implícita (DVOL)', 'Cuánto movimiento esperan las opciones de BTC para los próximos 30 días, según lo que se paga por ellas.', null, null,
      'Medido: con el DVOL en su 20% más alto de 30 días, las 4 h siguientes fueron movimiento fuerte 18–26% de las veces (lo normal 12–13%).'],
    [/^Opciones: puts \/ calls/, 'der', 'Puts contra calls', 'Cuántas opciones de venta (puts, protección contra bajas) hay por cada opción de compra (calls).', 'Pocos puts: optimismo.', 'Muchos puts: cobertura, miedo.'],
    [/^Opciones: puts vs calls \(IV\)/, 'der', 'Sesgo de las opciones', 'Cuánto más caras están las puts que las calls. Mide cuánto miedo a una baja hay.', 'Calls más caras: se paga por la suba.', 'Puts más caras: se paga protección contra la baja.'],
    [/^(Dolor máximo|Opciones$|Línea violeta a rayas)/, 'der', 'Dolor máximo', 'El precio donde, al vencer las opciones del viernes, pierden más los compradores de opciones. Es una referencia, no un imán garantizado.', null, null, 'Algunas semanas el precio se acerca a ese nivel antes del vencimiento.'],
    [/^Vencen opciones/, 'der', 'Vencimiento de opciones', 'Ese día vencen las opciones de BTC en Deribit. Los días de vencimiento grande el precio puede moverse brusco antes de las 08:00 UTC.'],
    // ----- estructura y patrones -----
    [/^(FVG|Zonas FVG|Franjas verdes o rojas)/, 'est', 'FVG · Huecos de precio', 'Un hueco que dejó una vela muy rápida: entre la vela anterior y la siguiente no se operó. El precio suele volver a llenarlo.',
      'Hueco verde debajo: suele hacer de soporte cuando el precio vuelve.', 'Hueco rojo arriba: suele hacer de resistencia.'],
    [/^ICT$/, 'est', 'Conceptos ICT', 'Zonas y eventos que miran los traders de "Smart Money": order blocks, breakers, huecos dados vuelta (IFVG), barridas de liquidez y Power of Three. Cada uno muestra cuánto acertó en esta misma historia.',
      null, null, 'Medido en BTC: las barridas de liquidez en 1 h acertaron 53–55%; el resto no se sostuvo en todos los años, por eso solo se dibujan.'],
    [/^Order block/, 'est', 'Order block', 'La última vela en contra antes de un movimiento fuerte: ahí se cree que entraron órdenes grandes.', 'Order block alcista: si el precio vuelve, suele rebotar.', 'Order block bajista: si vuelve, suele frenar.', 'Medido en BTC: no se sostuvo en todos los años (≈50%).'],
    [/^Breaker/, 'est', 'Breaker', 'Un order block que el precio rompió: cambia de función, el soporte pasa a resistencia y al revés.', 'Breaker alcista: soporte.', 'Breaker bajista: resistencia.'],
    [/^IFVG/, 'est', 'IFVG · Hueco dado vuelta', 'Un hueco (FVG) que el precio atravesó con un cierre: queda como zona del lado contrario.', 'IFVG alcista: soporte.', 'IFVG bajista: resistencia.', 'Medido en BTC a 1 h: acertó menos de la mitad.'],
    [/^Barrida de liquidez/, 'est', 'Barrida de liquidez', 'La mecha pasa el máximo o el mínimo de las últimas 20 velas, salta los stops que había ahí, y la vela cierra de vuelta adentro.',
      'Barre el mínimo y cierra adentro: suele subir.', 'Barre el máximo y cierra adentro: suele bajar.', 'Medido en BTC 1 h 2021–2026: acierta 53–55% (lo normal 50%). Entra en la dirección.'],
    [/^Power of Three/, 'est', 'Power of Three', 'Acumulación en Asia, manipulación (barre un lado del rango de Asia) y distribución hacia el otro lado.', 'Barre el mínimo de Asia y cierra arriba de la apertura: día alcista.', 'Barre el máximo y cierra abajo: día bajista.', 'Medido en BTC: no se sostuvo.'],
    [/^(Fibonacci|Líneas violetas punteadas)/, 'est', 'Retrocesos de Fibonacci', 'Niveles entre el mínimo y el máximo del último tramo grande (23,6%, 38,2%, 50%, 61,8% y 78,6%), donde el precio suele frenar al retroceder.',
      null, null, 'Medido en BTC: rebotaron entre 42% y 62% de las veces según el nivel; el porcentaje de cada uno está en su etiqueta.'],
    [/^(Ondas|Elliott)/, 'est', 'Ondas de Elliott', 'La teoría de que el precio avanza en 5 ondas (1, 3 y 5 a favor; 2 y 4 correcciones) y corrige en 3 (A, B, C).',
      'En curso una onda 1, 3 o 5 de un impulso alcista: suele seguir subiendo.', 'En curso una onda bajista: suele seguir bajando.', 'Es interpretativo: el conteo puede cambiar con el precio. Medido en BTC: la onda en curso y el objetivo no anticipan (en 1 h aciertan 46–49%; en 4 h y diario ~50%). No suma a la predicción: sirve para niveles.'],
    [/^(Patrones$|Flechita)/, 'pat', 'Patrones', 'Figuras de velas y figuras del gráfico (dobles techos, triángulos, hombro-cabeza-hombro…) que el sistema detecta solo, con su objetivo.', null, null, 'Una figura "posible" se confirma recién cuando el precio cierra del otro lado de su línea clave. Medido en BTC: las figuras y los patrones de velas no anticipan la dirección (una figura recién confirmada en 1 h o 4 h suele retroceder antes de seguir: acierta 46–48%). No suman a la predicción: sirven para niveles y objetivos.'],
    [/^(✓ |Posible )?doble techo/i, 'pat', 'Doble techo', 'Dos máximos parecidos que rechazaron la misma zona, con un piso en el medio (el cuello).', null, 'Si cierra debajo del cuello, se confirma y apunta a bajar tanto como la altura de la figura.'],
    [/^(✓ |Posible )?doble piso/i, 'pat', 'Doble piso', 'Dos mínimos parecidos que defendieron la misma zona, con un techo en el medio (el cuello).', 'Si cierra arriba del cuello, se confirma y apunta a subir tanto como la altura de la figura.', null],
    [/^(✓ |Posible )?triple techo/i, 'pat', 'Triple techo', 'Tres máximos parecidos que rechazaron la misma zona.', null, 'Si cierra debajo del cuello, se confirma: apunta a bajar la altura de la figura.'],
    [/^(✓ |Posible )?triple piso/i, 'pat', 'Triple piso', 'Tres mínimos parecidos que defendieron la misma zona.', 'Si cierra arriba del cuello, se confirma: apunta a subir la altura de la figura.', null],
    [/^(✓ |Posible )?hombro-cabeza-hombro invertido/i, 'pat', 'Hombro-cabeza-hombro invertido', 'Tres mínimos: el del medio (la cabeza) más bajo que los dos de los costados.', 'Al romper el cuello hacia arriba, apunta a subir la distancia de la cabeza al cuello.', null],
    [/^(✓ |Posible )?hombro-cabeza-hombro/i, 'pat', 'Hombro-cabeza-hombro', 'Tres máximos: el del medio (la cabeza) más alto que los dos de los costados. Suele marcar el final de una suba.', null, 'Al romper el cuello hacia abajo, apunta a bajar la distancia de la cabeza al cuello.'],
    [/^(✓ |Posible )?triángulo/i, 'pat', 'Triángulo', 'El precio se va encerrando entre una línea de techos y una de pisos que se juntan.', 'Ascendente (techo plano, pisos que suben): suele romper para arriba.', 'Descendente (piso plano, techos que bajan): suele romper para abajo.'],
    [/^(✓ |Posible )?cuña/i, 'pat', 'Cuña', 'Dos líneas inclinadas hacia el mismo lado que se van juntando.', 'Cuña descendente: suele romper para arriba.', 'Cuña ascendente: suele romper para abajo.'],
    [/^(✓ |Posible )?canal/i, 'pat', 'Canal', 'El precio viaja entre dos líneas paralelas.', 'Canal alcista: compra cerca del piso del canal.', 'Canal bajista: venta cerca del techo.', 'Romper el canal con un cierre cambia la lectura.'],
    [/^Divergencia (alcista|bajista)/, 'osc', 'Divergencia', 'El precio hace un extremo nuevo y el indicador (RSI, MACD…) no lo acompaña.', 'Divergencia alcista: mínimo más bajo en el precio, no en el indicador; la baja pierde fuerza.', 'Divergencia bajista: máximo más alto en el precio, no en el indicador; la suba pierde fuerza.', 'Medido en BTC: solo aciertan (54–56%) cuando el precio además está estirado para ese lado; sin eso van al revés (46–47%). No dicen nada propio: no suman a la predicción.'],
    [/^Doji/, 'pat', 'Doji', 'Una vela que abrió y cerró casi en el mismo precio: compradores y vendedores quedaron parejos. Indecisión.', null, null, 'Después de un tramo largo, puede anticipar un giro; sola no alcanza.'],
    // ----- analisis de la app -----
    [/^(Mov\. fuerte|Movimiento fuerte|Chance de movimiento fuerte|¿Movimiento fuerte\?|Chance \d|Modelo de movimiento fuerte)/, 'app', 'Movimiento fuerte', 'La chance de que la próxima hora se mueva más del doble de lo normal, para cualquier lado. La calcula un modelo entrenado con años de velas, la hora del día y el calendario.',
      null, null, 'Lo normal ronda el 12%. No dice la dirección: dice si conviene esperar un tirón (stops más anchos, o no entrar).'],
    [/^(Compra|Momento de compra|Compra escalonada|No comprar|Momento de reducir|Venta|Mantener|Sube|Baja|Baja en el corto plazo)$/, 'app', 'Resultado final',
      'Un solo resultado por plazo: junta la dirección de corto plazo del plazo elegido (la barra ▲/▼) con la zona del ciclo de BTC (termómetro y estado del mercado). Si el ciclo no marca nada, vale solo el corto plazo.',
      'Ciclo en zona de compra: sube → "Compra"; sin dirección clara → "Momento de compra"; baja → "Compra escalonada" (de a partes).',
      'Ciclo en zona de venta: sube → "No comprar"; sin dirección → "Momento de reducir"; baja → "Venta". Con rally de fondo: "Sube", "Mantener" o "Baja en el corto plazo".',
      'La zona del ciclo marca meses, no el día: por eso a corto plazo puede bajar aunque el resultado diga compra.', '#respuesta'],
    [/^(Dirección$|¿Para dónde\?|Sin dirección clara|Señales: \d)/, 'app', 'Dirección', 'El resultado de sumar todas las señales medidas que apuntan a subir o a bajar, cada una con su peso.', 'Más peso a favor de la suba: "sube".', 'Más peso a favor de la baja: "baja".', 'Si quedan parejas, la app dice "sin dirección clara": es lo honesto.'],
    [/^(Rango$|Rango esperado|8 de cada 10 veces)/, 'app', 'Rango esperado', 'Entre qué precios terminaría 8 de cada 10 veces, según cómo se movió en situaciones parecidas y la volatilidad de ahora.', null, null, 'Se controla solo: si el precio termina adentro más o menos de 8 de cada 10 veces, se ajusta.'],
    [/^(Soporte–resist|Soporte$|soporte$|piso del rango)/, 'app', 'Soporte', 'Un precio donde, por cómo se movió antes, suele aparecer compra y frenar la baja.', null, null, 'Si el precio lo rompe con un cierre, suele pasar a ser resistencia.'],
    [/^(Resistencia$|resistencia$|techo del rango)/, 'app', 'Resistencia', 'Un precio donde suele aparecer venta y frenar la suba.', null, null, 'Si el precio lo rompe con un cierre, suele pasar a ser soporte.'],
    [/^(¿Qué toca primero\?|Toca primero)/, 'app', 'Qué toca primero', 'De los casos parecidos, en qué porcentaje el precio llegó primero al objetivo de arriba antes que al de abajo, a la misma distancia.', 'Más de 50%: suele tocar primero arriba.', 'Menos de 50%: suele tocar primero abajo.'],
    [/^(\d+ casos parecidos|Casos parecidos)/, 'app', 'Casos parecidos', 'Momentos del pasado con una situación técnica parecida a la de ahora. Lo que pasó después en esos casos alimenta la predicción.', null, null, 'Con pocos casos, la predicción es menos firme.'],
    [/^Sesgo técnico/, 'app', 'Sesgo técnico', 'El voto de todos los indicadores clásicos en cada temporalidad, como en TradingView.', null, null, 'Medido en BTC: a 1–4 horas cuenta al revés (el precio suele corregir), por eso en el análisis pesa en contra.'],
    [/^Indicadores /, 'app', 'Voto de los indicadores', 'Qué dicen juntos los indicadores clásicos de esa temporalidad.', null, null, 'Medido en BTC: a 1–4 horas, cuando marcan fuerte el precio suele corregir (aciertan 46–48% a favor); en diario o más aciertan ~50% y no cuentan.'],
    [/^15 min, 1 hora y 4 horas/, 'app', 'Temporalidades alineadas', '15 minutos, 1 hora y 4 horas apuntan para el mismo lado.', null, null, 'Medido en BTC: así la de 1 hora acierta 54% contra 51,5%.'],
    [/^(Termómetro|Ciclo$|Ciclo \(meses\)|Ciclo de BTC)/, 'app', 'Termómetro del ciclo', 'Dónde está BTC en su ciclo de varios años, mirando cuán lejos está de sus promedios largos, el miedo del mercado y el funding.',
      'Zona de compra: históricamente, buen momento para comprar a meses.', 'Zona de venta: históricamente cerca de techos de ciclo.', 'Es para semanas o meses, no para las próximas horas.'],
    [/^Estado del mercado/, 'app', 'Estado del mercado', 'Una etiqueta general del ciclo para cuando el corto plazo es casi una moneda al aire. Z = zonas de compra − zonas de venta de las 19 de "Zonas del ciclo". Reglas, en orden: Piso extremo (Z ≥ 6, precio/CVDD ≤ 1,2 o MVRV ≤ 1) · Posible techo (Z ≤ −3) · Cerca de un piso (Z ≥ 2) · Rally alcista en curso (precio sobre el costo STH y sobre la media de 200 días, y +10% en 90 días) · si no, Zona neutral.',
      'Medido (a 1 año / a 90 días, % de veces que BTC estaba más arriba): piso extremo 97–100% / 52–68% (pocos casos); cerca de un piso 93–95% / 72–79%; rally en curso 69–88% / 67–71%; zona neutral ~58–62% a 1 año.',
      'Posible techo: a 1 año subió solo 25–39% (mediana −21% a −40%); a 90 días 30–50%.',
      'Un día cualquiera: 69% a 1 año (mediana +76%) y 59% a 90 días. Marca zonas de meses, no el día: puede seguir bajando antes de subir. Si se busca un piso o techo exacto en 90–180 días, no llegó a z ≥ 2.'],
    // ----- zonas del ciclo: on-chain (looknode y bitcoin-data), medidas con medir_zonas3.py -----
    [/^CVDD/, 'app', 'CVDD (precio / CVDD)', 'Valor realizado de las monedas por el tiempo que llevan quietas: una línea de piso de los grandes mínimos. Se muestra el precio dividido esa línea.',
      'Precio hasta 1,2 veces la línea: zona de compra. A un año BTC estaba más arriba el 100% de las veces (2012–19 y 2020–25).', null, 'Casi no tiene zona de venta que sirva. Marca zonas de meses, no el día exacto.'],
    [/^Precio balanceado/, 'app', 'Precio balanceado (precio / balanced price)', 'Una línea de valor justo on-chain que mezcla el precio realizado con el de las monedas quietas. Se muestra el precio dividido esa línea.',
      'En el 10% más bajo de su historia: zona de compra. A un año subió el 96–100% de las veces.', 'En el 10% más alto: zona de venta. A un año subió solo el 29–34%.', 'Son zonas de meses: pueden seguir un buen tiempo.'],
    [/^RHODL/, 'app', 'RHODL (plata de 1 semana contra 1–2 años)', 'Compara cuánta plata on-chain se movió hace una semana con la que lleva 1 o 2 años quieta. Alto: plata nueva y entusiasmo; bajo: manos viejas y poco apuro.',
      'En el 15% más bajo de su historia: zona de compra. A un año subió el 99–100% de las veces.', null, 'Sin zona de venta que sirva. La escala cambia por era: por eso se mira contra su propia historia.'],
    [/^% de la oferta en ganancia/, 'app', '% de la oferta en ganancia', 'Qué parte de todos los BTC vale hoy más que cuando se movieron por última vez.',
      'Menos de la mitad en ganancia (0,5 o menos): zona de compra. A un año subió el 91–100% de las veces.', null, 'Usa el último valor publicado (bitcoin-data, gratis y con límite de pedidos): no se recalcula con el precio de ahora.'],
    [/^Precio realizado de corto plazo/, 'app', 'Precio realizado de corto plazo (STH)', 'El costo promedio de los que compraron hace menos de unos 5 meses (tenedores de corto plazo). Se muestra el precio dividido ese costo.',
      null, 'Precio por debajo de lo que pagaron los compradores recientes, en el 15% más bajo de su historia: zona de venta (mercado bajista). A un año subió solo el 33–45% de las veces.', 'Al revés que los demás: acá "bajo" es la zona de venta.'],
    [/^aSOPR/, 'app', 'aSOPR (30 días)', 'Ganancia o pérdida con la que se gastan las monedas, ajustada sin las que se mueven en menos de una hora. Más de 1: se vende con ganancia. Se muestra el promedio de 30 días.',
      null, 'En el 15% más alto de su historia: zona de venta. A un año subió el 22–46% de las veces.', 'Sin zona de compra que sirva. El aSOPR de 7 días no pasó la medición: empeoraba el conjunto.'],
    [/^Pérdida realizada/, 'app', 'Pérdida realizada (pico de 7 días contra el año)', 'Cuánta pérdida se concretó en la última semana, contra lo normal del último año.',
      'Pérdidas muy bajas (10% más bajo): zona de compra. A un año subió el 90–92% de las veces.', 'Pico de pérdidas (10% más alto): zona de venta, a un año subió el 44–59%.', 'Contraintuitivo: las primeras capitulaciones llegaron al comienzo de los mercados bajistas, y el año siguiente fue peor.'],
    [/^(Ventaja sobre lo normal|Ventaja$)/, 'app', 'Ventaja sobre lo normal', 'Cuánto mejor acierta la app que una regla tonta (decir siempre lo que pasa más seguido), medido en predicciones ya cerradas.', null, null, '0% = igual que lo normal. Lo positivo es ventaja real.'],
    [/^Acierta qué toca primero/, 'app', 'Acierto de "qué toca primero"', 'De las veces que la app dijo qué lado tocaba primero, en cuántas acertó.'],
    [/^Cuando se anima/, 'app', 'Cuando se anima', 'Cómo le va cuando se anima a dar una dirección clara (no "sin dirección").'],
    [/^(Equipo que aprende|Método original)/, 'app', 'Equipo que aprende y método original', 'El método original busca casos parecidos; el equipo que aprende es un modelo que se reentrena solo con lo que va pasando. Se usa el que viene acertando más.'],
    [/^Confianza ahora/, 'app', 'Confianza', 'Cuánto conviene creerle a la predicción de ahora, según cómo viene acertando en situaciones así.'],
    [/^(Dijo \d+%)/, 'app', 'Calibración', 'Cuando la app dijo ese porcentaje, qué pasó de verdad. Si dice 60% y pasa 60% de las veces, está bien calibrada.'],
    [/^(Hora (de mucho movimiento|tranquila)|Cuándo suele moverse)/, 'app', 'Hora del día', 'Cada hora del día se mueve distinto: las de apertura de EE.UU. suelen moverse mucho más que la madrugada.', null, null, 'Ayuda a esperar un movimiento fuerte, no la dirección.'],
    [/^(Decisión de la Fed|Dato fuerte de EE\.UU\.)/, 'macro', 'Dato o decisión de EE.UU.', 'Se publica un dato económico fuerte o la Fed decide la tasa.', null, null, 'Medido: la hora de la decisión de la Fed se mueve ~3 veces lo normal; la dirección, 50/50.'],
    [/^Fear & Greed/, 'macro', 'Miedo y codicia', 'Un índice de 0 (miedo extremo) a 100 (codicia extrema) que resume el ánimo del mercado.', 'Miedo extremo: muchas veces cerca de pisos.', 'Codicia extrema: muchas veces cerca de techos.', 'Es para semanas, no para horas.'],
    [/^(Pivote|Pivotes)/, 'app', 'Pivotes', 'Niveles clásicos que salen del máximo, mínimo y cierre del día anterior (P, R1–R3 arriba, S1–S3 abajo).', null, null, 'Muchos traders los miran, por eso a veces frenan al precio.'],
    [/^(Mínimo|Máximo) (24 h|7 días|30 días)/, 'app', 'Mínimos y máximos recientes', 'El precio más bajo y más alto de ese período. Suelen hacer de soporte y resistencia, y debajo y arriba suele haber stops.'],
    [/^(Precio más probable)/, 'app', 'Precio más probable', 'El precio del medio de lo que pasó en los casos parecidos a esa hora: la mitad terminó arriba y la mitad abajo.'],
    [/^(En vivo: libro y trades|Trades en vivo|Libro y trades)/, 'volu', 'En vivo: libro y trades', 'Todo dentro del gráfico. A la derecha, el libro de órdenes sumado de Binance, Bybit y OKX a la altura de cada precio (los muros, marcados). En el recuadro, el dinero que entró comprando y vendiendo a mercado. Pasando el mouse (o tocando) una vela, lo que entró en ella por exchange y sus órdenes grandes.',
      'Barras verdes: compras esperando en el libro.', 'Barras rojas: ventas esperando.', 'Las velas que pasan con el modo en vivo prendido tienen todos los exchanges y las órdenes grandes; las de antes, la historia de Binance y Gate.'],
    [/^(Compras [\d—]|[\d—].* Ventas$)/, 'volu', 'Dinero a mercado', 'Todo lo que se compró y se vendió a mercado (el apurado, que acepta el precio que hay) en el tiempo elegido, sumando Binance, Bybit, OKX y Coinbase. Cuenta también las órdenes chicas.',
      'Más compras que ventas (neto positivo): presión compradora.', 'Más ventas que compras: presión vendedora.', 'Si el precio no sube aunque entren muchas compras, alguien grande está vendiendo en el libro (absorción).'],
    // ----- calendario economico -----
    [/^Calendario económico/, 'macro', 'Calendario económico', 'Los datos de la economía de EE.UU. de importancia alta, de todos los temas (inflación, empleo, tasas, actividad, consumo…): lo que viene y lo que salió la última semana.',
      null, null, 'Medido en BTC: la hora en que sale un dato fuerte se mueve 1,6–1,8 veces lo normal; la de la Fed, ~3 veces.'],
    [/^(Actual|Previsión|Anterior)$/, 'macro', 'Actual, previsión y anterior', 'Actual es el dato que salió; previsión, lo que esperaban los analistas; anterior, el del período pasado. Lo que mueve al precio es la sorpresa: la diferencia entre el actual y la previsión.'],
    [/(▲ positivo|▼ negativo|= lo previsto)$/, 'macro', 'Positivo o negativo para el mercado', 'Cómo suele leer el mercado la sorpresa del dato. Una economía más caliente de lo previsto (más inflación, más empleo, más crecimiento) aleja los recortes de tasa de la Fed y suele pesar sobre BTC y las acciones; más desempleo o menos inflación los acercan.',
      'Positivo: el dato acerca recortes de tasa (o mejora el ánimo).', 'Negativo: el dato aleja los recortes.', 'Es la lectura habitual. Medido en BTC 2021–2026 (1.200 datos): la marca no anticipa la dirección; la hora siguiente fue para ese lado 50–56% según el año, sin repetirse. Lo que sí se mide es que esa hora se mueve más.'],
    [/^Inflación|^Precios mayoristas/, 'macro', 'Inflación (IPC, PCE, PPI)', 'Cuánto subieron los precios. La Fed la mira para decidir las tasas.', 'Más baja de lo previsto: acerca recortes de tasa, positivo.', 'Más alta de lo previsto: aleja recortes, negativo.'],
    [/^Empleo|^Vacantes laborales/, 'macro', 'Empleo', 'Cuántos puestos de trabajo se crearon. Un mercado laboral fuerte le da margen a la Fed para no bajar tasas.', 'Menos empleo de lo previsto: acerca recortes, suele ser positivo.', 'Más empleo de lo previsto: aleja recortes, suele ser negativo.'],
    [/^Tasa de desempleo|^Pedidos de subsidio/, 'macro', 'Desempleo', 'Qué parte de la gente busca trabajo y no consigue (o cuántos pidieron subsidio esa semana).', 'Más desempleo de lo previsto: acerca recortes de tasa, positivo para el mercado.', 'Menos desempleo: aleja recortes, negativo.'],
    [/^Tasas de la Fed/, 'macro', 'Tasas de la Fed: lo que espera el mercado', 'Qué decisión espera el mercado en la próxima reunión de la Fed y con qué probabilidad. Sale de los futuros de Fed Funds, igual que el FedWatch de CME.',
      null, null, 'Medido: antes de 2022, nada. Desde 2022, los 3 días antes de la decisión, con suba esperada BTC bajó ~2,7% y con baja esperada subió ~3%; después del anuncio, nada. Suma al análisis de 1 día y 1 semana. La hora del anuncio se mueve ~3 veces lo normal.'],
    [/^Decisión de tasas/, 'macro', 'Decisión de tasas de la Fed', 'La Fed fija la tasa de interés de EE.UU. Tasas más bajas abaratan el dinero y suelen favorecer a BTC.', 'Baja más de lo esperado: positivo.', 'Sube o baja menos de lo esperado: negativo.', 'Medido: esa hora BTC se mueve ~3 veces lo normal.'],
    [/^(PIB|Ventas minoristas|ISM)/, 'macro', 'Actividad económica', 'Cuánto crece la economía o cuánto se vende. Una economía más fuerte de lo previsto le da margen a la Fed para no bajar tasas.', 'Más débil de lo previsto: acerca recortes, suele ser positivo para BTC.', 'Más fuerte de lo previsto: aleja recortes, suele ser negativo.'],
    [/^Confianza del consumidor/, 'macro', 'Confianza del consumidor', 'Encuesta sobre el ánimo de los consumidores de EE.UU.', 'Más confianza de lo previsto: mejor ánimo, positivo.', 'Menos confianza: negativo.'],
    // ----- capas y herramientas -----
    [/^Mi plan$/, 'herr', 'Mi plan', 'Las líneas de tu plan de compras y tus posiciones en el gráfico.'],
    [/^Log$/, 'herr', 'Escala logarítmica', 'Muestra los movimientos en porcentaje en vez de en dólares: una suba de 10% ocupa lo mismo a 20.000 que a 100.000. Sirve para ver años.'],
    [/^Imán$/, 'herr', 'Imán', 'Al dibujar o medir, la punta se pega al máximo, mínimo, apertura o cierre de la vela más cercana.'],
    [/^Medir$/, 'herr', 'Medir', 'Arrastrá en el gráfico para ver cuánto se movió entre dos puntos: precio, porcentaje y tiempo.'],
    [/^Típico$/, 'herr', 'Escenario típico', 'Las velas transparentes muestran el camino más común en los casos parecidos.', null, null, null, '#scens'],
    [/^Alcista$/, 'herr', 'Escenario alcista', 'El camino de los casos parecidos que terminaron subiendo (uno de cada cuatro mejores).', null, null, null, '#scens'],
    [/^Bajista$/, 'herr', 'Escenario bajista', 'El camino de los casos parecidos que terminaron bajando (uno de cada cuatro peores).', null, null, null, '#scens'],
  ];
  const CAT_COL = { tend: '#3b82f6', osc: '#8b5cf6', vol: '#64748b', volu: '#0ea5e9', der: '#f59e0b', est: '#14b8a6', pat: '#ec4899', app: 'var(--color-fg)', herr: 'var(--color-fg-muted)', macro: '#c97a12' };
  const PANEL = { rsi: 'RSI', macd: 'MACD', delta: 'Delta', cvd: 'CVD' };

  // ----- reconocer las etiquetas -----
  const CAND = 'td:first-child, th, b, strong, small, h2, h3, summary, button, li, .ab-tile-t, .ab-kicker, .ab-pill, .ab-cal-act, span';
  const FUERA = '#legend, .ab-ay, .ab-ohlc, input, textarea, select, #act-list, .ab-nt-pop, .ab-dib-bar, #tfs, .ab-tm-anios, script, style';
  const memo = new Map();
  const buscar = (txt, n) => {
    const k = txt; let i = memo.get(k);
    if (i === undefined) { i = G.findIndex((g) => g[0].test(txt)); memo.set(k, i); }
    if (i >= 0 && G[i][7] && !n.closest(G[i][7])) return -1;
    return i;
  };
  function etiquetar(raiz) {
    if (!raiz || raiz.nodeType !== 1) return;
    const nodos = raiz.matches && raiz.matches(CAND) ? [raiz, ...raiz.querySelectorAll(CAND)] : raiz.querySelectorAll(CAND);
    nodos.forEach((n) => {
      if (n.closest(FUERA)) return;
      const txt = n.textContent.replace(/\s+/g, ' ').trim();
      if (n.dataset.ayudaTxt === txt) return;
      n.dataset.ayudaTxt = txt;
      const arriba = n.parentElement && n.parentElement.closest('[data-ayuda]');
      const i = txt.length && txt.length <= 160 && !arriba ? buscar(txt, n) : -1;
      if (i >= 0) n.dataset.ayuda = i; else delete n.dataset.ayuda;
    });
  }
  let pend = new Set(), prog = 0;
  const raizApp = document.getElementById('dash-root') || document.body;
  new MutationObserver((ms) => {
    ms.forEach((m) => {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!t || t.closest('.ab-ohlc, .ab-ay, #legend, canvas')) return;
      pend.add(t.closest('li, tr, .ab-card, section, details') || t);
    });
    if (!prog) prog = setTimeout(() => { prog = 0; const p = pend; pend = new Set(); p.forEach((t) => { if (t.isConnected) etiquetar(t); }); }, 350);
  }).observe(raizApp, { childList: true, subtree: true, characterData: true });
  etiquetar(raizApp);

  // ----- la tarjeta -----
  const card = document.createElement('div');
  card.className = 'ab-ay'; card.setAttribute('role', 'tooltip'); card.id = 'ab-ay'; card.hidden = true;
  document.body.append(card);
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let actual = null, tShow = 0, tHide = 0, caliente = 0;
  const claveDe = (n) => {
    if (!n || !n.closest) return null;
    const t = n.closest('.ab-ohlc-pane .ab-ohlc-t');
    if (t) { const k = PANEL[t.closest('.ab-ohlc-pane').dataset.k]; const i = k ? G.findIndex((g) => g[0].test(k)) : -1; return i >= 0 ? [t, i] : null; }
    const e = n.closest('[data-ayuda]'), tt = n.closest('[data-tit]');
    if (e) return [e, +e.dataset.ayuda, tt && e.contains(tt) ? tt.dataset.tit : null];
    return tt && (n === tt ? !tt.firstElementChild : true) && !(tt.firstElementChild && tt.offsetHeight > 120) ? [tt, -1, tt.dataset.tit] : null;
  };
  // Los carteles del navegador (atributo title) no se muestran nunca: su texto pasa a data-tit y sale en el cartel
  // propio (pedido de Diego). Vale para lo que ya esta y para lo que se agregue o cambie despues
  const sinTitulo = (x) => {
    const t = x.getAttribute('title'); x.removeAttribute('title');
    if (!t) return;
    x.dataset.tit = t;
    if (!x.getAttribute('aria-label') && !x.textContent.trim()) x.setAttribute('aria-label', t);
  };
  const limpiar = (raiz) => { if (raiz.nodeType !== 1) return; if (raiz.hasAttribute('title')) sinTitulo(raiz); raiz.querySelectorAll('[title]').forEach(sinTitulo); };
  limpiar(document.documentElement);
  new MutationObserver((ms) => ms.forEach((m) => {
    if (m.type === 'attributes') { if (m.target.hasAttribute('title')) sinTitulo(m.target); } else m.addedNodes.forEach(limpiar);
  })).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
  function armar(i, extra) {
    if (i < 0) { card.replaceChildren(...String(extra).split('\n').map((l) => mk('p', 'ab-ay-q', l))); return; }
    const [, cat, tit, que, alza, baja, ojo] = G[i];
    const top = mk('div', 'ab-ay-cat'); const dot = mk('i'); dot.style.background = CAT_COL[cat]; top.append(dot, C[cat]);
    const out = [top, mk('div', 'ab-ay-t', tit), mk('p', 'ab-ay-q', que)];
    if (alza || baja) {
      const lee = mk('div', 'ab-ay-lee');
      if (alza) { const r = mk('div', 'ab-ay-up'); r.append(mk('span', '', '▲'), mk('p', '', alza)); lee.append(r); }
      if (baja) { const r = mk('div', 'ab-ay-dn'); r.append(mk('span', '', '▼'), mk('p', '', baja)); lee.append(r); }
      out.push(lee);
    }
    if (ojo) out.push(mk('p', 'ab-ay-ojo', ojo));
    if (extra) out.push(mk('p', 'ab-ay-q', extra));
    card.replaceChildren(...out);
  }
  function mostrar(el, i, extra) {
    clearTimeout(tHide);
    if (actual && actual[0] === el && actual[2] === extra && !card.hidden) return;
    actual = [el, i, extra]; armar(i, extra);
    card.hidden = false; card.classList.remove('is-in');
    const r = el.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const w = card.offsetWidth, h = card.offsetHeight, m = 12;
    const arriba = r.top - h - 10 >= m && (r.bottom + h + 10 > vh - m || r.top > vh / 2);
    const x = Math.max(m, Math.min(vw - w - m, r.left + r.width / 2 - w / 2));
    const y = arriba ? r.top - h - 10 : Math.min(vh - h - m, r.bottom + 10);
    card.style.left = `${x}px`; card.style.top = `${Math.max(m, y)}px`;
    card.dataset.lado = arriba ? 'arriba' : 'abajo';
    card.style.setProperty('--ay-x', `${Math.max(16, Math.min(w - 16, r.left + r.width / 2 - x))}px`);
    el.setAttribute('aria-describedby', 'ab-ay');
    requestAnimationFrame(() => card.classList.add('is-in'));
  }
  function ocultar(ya) {
    clearTimeout(tShow);
    const fin = () => { if (actual) actual[0].removeAttribute('aria-describedby'); actual = null; card.hidden = true; card.classList.remove('is-in'); caliente = Date.now(); };
    if (ya) fin(); else { clearTimeout(tHide); tHide = setTimeout(fin, 120); }
  }
  // mouse
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const k = claveDe(e.target);
    if (!k) { clearTimeout(tShow); if (actual) ocultar(); return; }
    clearTimeout(tShow); clearTimeout(tHide);
    const espera = !card.hidden || Date.now() - caliente < 400 ? 60 : 450;
    tShow = setTimeout(() => mostrar(k[0], k[1], k[2]), espera);
  });
  document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') { clearTimeout(tShow); if (actual) ocultar(true); } }, true);
  // dedo: mantener apretado
  let hold = null, sinClick = 0;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    if (!card.hidden && !card.contains(e.target)) ocultar(true);
    const k = claveDe(e.target); if (!k) return;
    hold = { x: e.clientX, y: e.clientY, t: setTimeout(() => { hold = null; sinClick = Date.now(); mostrar(k[0], k[1], k[2]); if (navigator.vibrate) try { navigator.vibrate(8); } catch (er) { /* sin vibracion */ } }, 450) };
  }, true);
  const corta = () => { if (hold) { clearTimeout(hold.t); hold = null; } };
  document.addEventListener('pointermove', (e) => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) corta(); }, true);
  document.addEventListener('pointerup', corta, true); document.addEventListener('pointercancel', corta, true);
  // el toque largo no activa lo que esta debajo (un boton de capa, un plazo…)
  document.addEventListener('click', (e) => { if (Date.now() - sinClick < 700) { e.preventDefault(); e.stopPropagation(); sinClick = 0; } }, true);
  document.addEventListener('contextmenu', (e) => { if (claveDe(e.target) && (e.pointerType === 'touch' || Date.now() - sinClick < 900)) e.preventDefault(); }, true);
  // teclado
  document.addEventListener('focusin', (e) => { const k = claveDe(e.target); if (k && e.target.matches(':focus-visible')) mostrar(k[0], k[1], k[2]); });
  document.addEventListener('focusout', () => { if (actual) ocultar(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && actual) ocultar(true); });
  window.addEventListener('scroll', () => { if (actual) ocultar(true); }, { passive: true, capture: true });
  window.addEventListener('resize', () => { if (actual) ocultar(true); });
  window.abAyuda = { glosario: G, etiquetar };          // para las pruebas
})();
