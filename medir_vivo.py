"""¿Sirven las PROBABILIDADES y los RANGOS que da el analisis, no solo la conclusion central? (con lo que fue diciendo en vivo)

El servidor guarda cada prediccion en la rama `historial` (historial/BTC/<tf>/<dia>.csv, ver historial.COLUMNAS):
t = cierre de la vela en curso de esa temporalidad, precio = precio en vivo al analizar, sube = % de que cierre arriba,
min/max = rango del 80%. Aca se cruza con lo que hizo el precio (velas de 5 min {apertura: cierre}). Todo puro, sin red:
medir_central.py baja los archivos y las velas y llama a evaluar_vivo().

Resultado de cada fila (igual que analisis_btc.log_and_score): el cierre de la vela de la temporalidad que cierra en
t + h * tf_ms; con velas de 5 min, la vela de 5 min que abre 5 min antes de ese instante. Sube si ese cierre > precio.
Las filas se pisan (h velas seguidas comparten resultado): n_ef = n / h.
"""
import math

V = 300000                         # una vela de 5 min en ms
DIA = 86400000
CLIMA_DIAS = 30                    # la tasa normal de cada fila: % de subas de ese (tf, h) en los 30 dias anteriores
COSTO_PB = 10                      # comision ida y vuelta en puntos base: taker 0,05% por lado, como la pagina
MIN_CLIMA = 10                     # casos minimos en esos 30 dias para calcular la tasa normal
POCOS = 100                        # casos efectivos minimos para decir algo
TF_MS = {"5m": 300000, "15m": 900000, "30m": 1800000, "1h": 3600000, "4h": 14400000, "1d": 86400000}
TFS = tuple(TF_MS)


def horizonte_txt(tf, h):
    """'1 hora', '30 min', '2 días': lo que dura h velas de esa temporalidad."""
    m = TF_MS[tf] * h // 60000
    if m < 60:
        return f"{m} min"
    if m < 1440:
        return f"{m // 60} {'hora' if m == 60 else 'horas'}" if m % 60 == 0 else f"{m} min"
    return f"{m // 1440} {'día' if m == 1440 else 'días'}" if m % 1440 == 0 else f"{m // 60} horas"


def _num(x):
    try:
        return float(x) if x not in (None, "") else None
    except ValueError:
        return None


def precio_modelo(precio, sube, lo, hi):
    """Estimador alternativo del cierre. Conserva la mediana para calibrar el rango."""
    if not all(type(x) in (float, int) and math.isfinite(x) for x in (precio, sube, lo, hi)):
        return None
    if not (0 < lo < precio < hi and 0 <= sube <= 100):
        return None
    return round(min(hi, max(lo, precio + .65 * (sube / 100 - .5) * (hi - lo))), 1)


def leer(texto, tf):
    """CSV de historial/BTC/<tf>/<dia>.csv -> filas {tf, t, h, precio, sube, min, max, mediana} (las columnas se buscan por nombre)."""
    lineas = texto.splitlines()
    if not lineas:
        return []
    col = {c: i for i, c in enumerate(lineas[0].split(","))}
    out = []
    for ln in lineas[1:]:
        p = ln.split(",")
        try:
            g = lambda k: _num(p[col[k]]) if k in col and col[k] < len(p) else None
            t, h, precio, sube = g("t"), g("h"), g("precio"), g("sube")
        except (KeyError, IndexError):
            continue
        if None in (t, h, precio, sube) or h < 1 or precio <= 0:
            continue
        out.append({"tf": tf, "t": int(t), "h": int(h), "precio": precio, "sube": sube, "min": g("min"), "max": g("max"),
                    "mediana": g("mediana"), "precio_modelo": precio_modelo(precio, sube, g("min"), g("max")),
                    "obj_a": g("obj_arriba"), "obj_b": g("obj_abajo"), "ta": g("toca_arriba"), "tb": g("toca_abajo"),
                    "pa": g("primero_arriba"),
                    # lo de antes del ajuste en vivo (columnas nuevas): es lo que se mide; las filas viejas no tenian ajuste (= lo mostrado)
                    "ta0": g("toca_arriba_sin_vivo"), "tb0": g("toca_abajo_sin_vivo"), "pa0": g("primero_sin_vivo")})
    return out


def _tasas(tf, h, P, t_ini, t_fin):
    """Devuelve f(t) -> (tasa de subas, casos) de los CLIMA_DIAS anteriores a t, sin usar nada posterior a t:
    solo origenes s (en la grilla de la temporalidad) con s + h*tf_ms <= t. Se arma con sumas acumuladas."""
    tm = TF_MS[tf]
    hm = h * tm
    g0 = (t_ini - CLIMA_DIAS * DIA) // tm * tm
    n_g = int((t_fin - g0) // tm) + 1
    cn, cu = [0], [0]
    for i in range(n_g):
        s = g0 + i * tm
        a, b = P.get(s - V), P.get(s + hm - V)
        ok = a is not None and b is not None
        cn.append(cn[-1] + ok)
        cu.append(cu[-1] + (ok and b > a))

    def tasa(t):
        lo = max(0, -(-(t - CLIMA_DIAS * DIA - g0) // tm))
        hi = min(n_g - 1, (t - hm - g0) // tm)
        if hi < lo:
            return None, 0
        n = cn[hi + 1] - cn[lo]
        return (None, n) if n < MIN_CLIMA else ((cu[hi + 1] - cu[lo]) / n, n)
    return tasa


def distancia_rango(r, lo, hi, m):
    """Cuantos rangos del 80% (medidos desde la mediana m) se alejo el resultado r: d = (r - m)/(hi - m) si r >= m,
    (m - r)/(m - lo) si r < m. None si el rango no rodea a m (hi <= m o lo >= m)."""
    if hi <= m or lo >= m:
        return None
    return (r - m) / (hi - m) if r >= m else (m - r) / (m - lo)


def factor_80(ds):
    """(factor, cobertura con el factor): el cuantil 0,8 de d (como rango_factor de analisis_btc.py) lleva la cobertura al 80%.
    El factor se redondea a 3 y la cobertura se calcula con el ya redondeado."""
    if not ds:
        return None, None
    xs = sorted(ds)
    f = round(xs[min(int(0.8 * len(xs)), len(xs) - 1)], 3)
    return f, round(100 * sum(d <= f for d in xs) / len(xs), 1)


def evaluar_precio(filas, P, ahora, plazo):
    """MAE en puntos básicos, mismos cierres para modelo, mediana y precio inicial."""
    muestra = []
    siguiente = 0
    for r in sorted(filas, key=lambda f: f["t"]):
        t = r["t"]
        fin = t + plazo
        if t < siguiente or fin > ahora or fin < ahora - 30 * DIA:
            continue
        real = P.get(fin - V)
        valores = (r.get("precio_modelo"), r.get("mediana"), r["precio"])
        if not all(x is not None and math.isfinite(x) and x > 0 for x in (*valores, real)):
            continue
        muestra.append((fin, *(10000 * abs(x - real) / r["precio"] for x in valores)))
        siguiente = fin  # vencimientos sin solapamiento
    if not muestra:
        return None

    def errores(xs):
        return [sum(x[i] for x in xs) / len(xs) for i in (1, 2, 3)]

    def gana(xs):
        a, b, c = errores(xs)
        return a < .99 * min(b, c)

    n = len(muestra)
    a, b, c = errores(muestra)
    usar = (n >= 100 and muestra[-1][0] - muestra[0][0] >= 14 * DIA
            and gana(muestra[:n//2]) and gana(muestra[n//2:]) and muestra[-1][0] >= ahora - DIA)
    return {"n": n, "hasta": muestra[-1][0], "modelo_pb": round(a, 4),
            "mediana_pb": round(b, 4), "inicio_pb": round(c, 4), "usar": usar}


def evaluar_vivo(F, P, ahora):
    """Puro: filas {tf,t,h,precio,sube,min,max} + {apertura: cierre} de velas de 5 min -> (probabilidades, rangos)."""
    grupos = {}
    for r in F:
        if r["tf"] in TF_MS:
            grupos.setdefault((r["tf"], r["h"]), []).append(r)
    primera = min(P) if P else 0
    probs, rangos = [], []
    for (tf, h), filas in sorted(grupos.items(), key=lambda kv: (TF_MS[kv[0][0]] * kv[0][1], kv[0][0])):
        tm = TF_MS[tf]
        tasa = _tasas(tf, h, P, min(r["t"] for r in filas), max(r["t"] for r in filas))
        n = nm = 0
        sb = sm = sbc = sl = 0.0               # Brier, Brier del modelo y de la tasa normal (solo filas con tasa), log loss
        dias = None
        bins = [[0, 0.0, 0] for _ in range(5)]  # n, suma de prob, subas
        nr = adentro = 0
        ds = []
        sa = sw = 0.0
        for r in filas:
            fin = r["t"] + h * tm
            c = P.get(fin - V) if fin <= ahora else None
            if c is None:
                continue
            up = 1 if c > r["precio"] else 0
            p = min(1.0, max(0.0, r["sube"] / 100))
            n += 1
            sb += (p - up) ** 2
            pc = min(0.99, max(0.01, p))
            sl -= up * math.log(pc) + (1 - up) * math.log(1 - pc)
            b = bins[min(4, int(p * 5))]
            b[0] += 1; b[1] += p; b[2] += up
            q = tasa(r["t"])[0]
            if q is not None:
                nm += 1
                sm += (p - up) ** 2
                sbc += (q - up) ** 2
                d = min(CLIMA_DIAS, (r["t"] - primera) / DIA)
                dias = d if dias is None else min(dias, d)
            lo, hi = r["min"], r["max"]
            if lo is not None and hi is not None and hi >= lo:
                nr += 1
                adentro += lo <= c <= hi
                m = r.get("mediana")
                d = distancia_rango(c, lo, hi, (lo + hi) / 2 if m is None else m)
                if d is not None:
                    ds.append(d)
                ancho = (hi - lo) / r["precio"] * 100
                fuera = max(lo - c, c - hi, 0) / r["precio"] * 100
                sa += ancho
                sw += ancho + (2 / 0.2) * fuera
        if not n:
            continue
        hz = horizonte_txt(tf, h)
        ne_n = nm / h
        vn = None if not nm or not sbc else round(100 * (1 - sm / sbc), 2)
        probs.append({"tf": tf, "h": h, "horizonte": hz, "n": n, "n_ef": round(n / h, 1), "brier": round(sb / n, 4),
                      "ventaja_50": round(100 * (1 - sb / n / 0.25), 2), "ventaja_normal": vn, "n_normal": nm,
                      "n_ef_normal": round(ne_n, 1), "clima_dias": None if dias is None else round(dias, 1),
                      "logloss": round(sl / n, 4),
                      "calibracion": [{"desde": 20 * i, "hasta": 20 * (i + 1), "n": x[0], "prob": round(100 * x[1] / x[0], 1),
                                       "real": round(100 * x[2] / x[0], 1)} for i, x in enumerate(bins) if x[0]],
                      **({"pocos": True} if vn is None or ne_n < POCOS else {})})
        if (tf, h) in (("5m", 12), ("30m", 8)):
            prueba = evaluar_precio(filas, P, ahora, h * tm)
            if prueba:
                probs[-1]["precio_v1"] = prueba
        if nr:
            f80, cob80 = factor_80(ds)
            rangos.append({"tf": tf, "h": h, "horizonte": hz, "n": nr, "n_ef": round(nr / h, 1), "cobertura": round(100 * adentro / nr, 1),
                           "ancho": round(sa / nr, 3), "winkler": round(sw / nr, 3), "factor_80": f80, "cobertura_factor": cob80,
                           **({"pocos": True} if nr / h < POCOS else {})})
    return probs, rangos



def por_horizonte(F, P, ahora):
    """Puro: lo mismo que evaluar_vivo pero juntando por HORIZONTE (minutos = minutos del tf x h: 30m|8, 15m|16 y 1h|4 son 240)
    con los mismos registros crudos. -> {"240": {minutos, horizonte, combos, n, n_ef, cobertura, factor_80, cobertura_factor,
    ventaja_normal, n_normal, n_ef_normal}}; solo los horizontes con 2 o mas combinaciones (con una sola es lo mismo que ya hay).
    n_ef cuenta origenes DISTINTOS / (minutos del horizonte / minutos del tf mas fino): las combinaciones miran el mismo precio,
    asi que no se suman (30m|8 y 1h|4 no son casos independientes de 15m|16)."""
    grupos = {}
    for r in F:
        if r["tf"] in TF_MS:
            grupos.setdefault(TF_MS[r["tf"]] * r["h"] // 60000, {}).setdefault((r["tf"], r["h"]), []).append(r)
    out = {}
    for minutos, combos in sorted(grupos.items()):
        if len(combos) < 2:
            continue
        nr = adentro = nm = 0
        ds, orig_r, orig_n = [], set(), set()
        sm = sbc = 0.0
        for (tf, h), filas in combos.items():
            tm = TF_MS[tf]
            tasa = _tasas(tf, h, P, min(r["t"] for r in filas), max(r["t"] for r in filas))
            for r in filas:
                c = P.get(r["t"] + h * tm - V) if r["t"] + h * tm <= ahora else None
                if c is None:
                    continue
                up = 1 if c > r["precio"] else 0
                q = tasa(r["t"])[0]
                if q is not None:
                    p = min(1.0, max(0.0, r["sube"] / 100))
                    nm += 1
                    sm += (p - up) ** 2
                    sbc += (q - up) ** 2
                    orig_n.add(r["t"])
                lo, hi = r["min"], r["max"]
                if lo is not None and hi is not None and hi >= lo:
                    nr += 1
                    orig_r.add(r["t"])
                    adentro += lo <= c <= hi
                    m = r.get("mediana")
                    d = distancia_rango(c, lo, hi, (lo + hi) / 2 if m is None else m)
                    if d is not None:
                        ds.append(d)
        if not nr and not nm:
            continue
        paso = min(TF_MS[tf] for tf, _ in combos) // 60000
        ventanas = minutos / paso                      # origenes distintos que caben en un horizonte
        f80, cob80 = factor_80(ds)
        ne, ne_n = len(orig_r) / ventanas, len(orig_n) / ventanas
        out[str(minutos)] = {"minutos": minutos, "horizonte": horizonte_txt("5m", minutos // 5) if minutos % 5 == 0 else f"{minutos} min",
                             "combos": [f"{tf}|{h}" for tf, h in sorted(combos, key=lambda k: (TF_MS[k[0]], k[1]))],
                             "n": nr, "n_ef": round(ne, 1), "cobertura": round(100 * adentro / nr, 1) if nr else None,
                             "factor_80": f80, "cobertura_factor": cob80,
                             "ventaja_normal": None if not nm or not sbc else round(100 * (1 - sm / sbc), 2),
                             "n_normal": nm, "n_ef_normal": round(ne_n, 1),
                             **({"pocos": True} if ne < POCOS else {})}
    return out


def _serie_toca():
    return {"n": 0, "p": 0.0, "ev": 0.0, "brier": 0.0, "ok": 0, "decididos": 0, "bins": [[0, 0.0, 0.0] for _ in range(5)]}


def _sumar_toca(a, prob, ev):
    p = min(1.0, max(0.0, prob / 100))
    a["n"] += 1
    a["p"] += p
    a["ev"] += ev
    a["brier"] += (p - ev) ** 2
    if ev != 0.5:                               # un empate (los dos niveles en la misma vela) no es acierto ni error
        a["decididos"] += 1
        a["ok"] += (p >= 0.5) == (ev == 1)
    b = a["bins"][min(4, int(p * 5))]
    b[0] += 1; b[1] += p; b[2] += ev


def _cerrar_toca(a):
    if not a["n"]:
        return None
    n, r = a["n"], a["ev"] / a["n"]
    const = r * (1 - r)                         # Brier de decir siempre la frecuencia real (el mejor "siempre lo mismo")
    return {"n": n, "prob": round(100 * a["p"] / n, 1), "real": round(100 * r, 1), "brier": round(a["brier"] / n, 4),
            "brier_const": round(const, 4), "ventaja": None if const <= 0 else round(100 * (1 - a["brier"] / n / const), 2),
            "acierto": round(100 * a["ok"] / a["decididos"], 1) if a["decididos"] else None,
            "calibracion": [{"desde": 20 * i, "hasta": 20 * (i + 1), "n": x[0], "prob": round(100 * x[1] / x[0], 1),
                             "real": round(100 * x[2] / x[0], 1)} for i, x in enumerate(a["bins"]) if x[0]]}


def evaluar_toca(F, K, ahora):
    """Puro: filas (con obj_a/obj_b = los niveles mostrados, ta/tb = % de tocarlos, pa = % de que toque primero el de arriba)
    + {apertura: (maximo, minimo)} de velas de 5 min -> {"5m|12": {...}}.
    Para cada fila se miran las velas de 5 min desde t (cierre de la vela de su tf) hasta t + h * tf: toco arriba si algun maximo
    llego a obj_a, abajo si algun minimo llego a obj_b; primero = el que se toco antes (1 arriba, 0 abajo, 0,5 si en la misma vela
    de 5 min; sin toques no cuenta). Solo filas con todas sus velas y ya cerradas. Por serie: n, prob media, real, Brier, Brier
    de la frecuencia real (brier_const), ventaja contra eso, acierto de la decision (>= 50%) y calibracion por tramos de 20."""
    acum = {}
    for r in F:
        tm = TF_MS.get(r["tf"])
        a, b = r.get("obj_a"), r.get("obj_b")
        # se mide lo de ANTES del ajuste en vivo (ta0/tb0/pa0) si esta; si no (filas viejas, sin ajuste), lo mostrado
        ta, tb, pa = (r.get(k + "0") if r.get(k + "0") is not None else r.get(k) for k in ("ta", "tb", "pa"))
        if not tm or a is None or b is None or (ta is None and tb is None and pa is None):
            continue
        n_v = r["h"] * tm // V
        if r["t"] + r["h"] * tm > ahora:
            continue
        velas = [K.get(r["t"] + i * V) for i in range(n_v)]
        if any(v is None for v in velas):
            continue
        g = acum.setdefault((r["tf"], r["h"]), {"filas": 0, "arriba": _serie_toca(), "abajo": _serie_toca(), "primero": _serie_toca()})
        g["filas"] += 1
        if ta is not None:
            _sumar_toca(g["arriba"], ta, 1.0 if any(v[0] >= a for v in velas) else 0.0)
        if tb is not None:
            _sumar_toca(g["abajo"], tb, 1.0 if any(v[1] <= b for v in velas) else 0.0)
        if pa is not None:
            for v in velas:
                su, ba = v[0] >= a, v[1] <= b
                if su or ba:
                    _sumar_toca(g["primero"], pa, 0.5 if su and ba else 1.0 if su else 0.0)
                    break
    out = {}
    for (tf, h), g in sorted(acum.items(), key=lambda kv: (TF_MS[kv[0][0]] * kv[0][1], kv[0][0])):
        out[f"{tf}|{h}"] = {"tf": tf, "h": h, "horizonte": horizonte_txt(tf, h), "n": g["filas"], "n_ef": round(g["filas"] / h, 1),
                            **{k: _cerrar_toca(g[k]) for k in ("arriba", "abajo", "primero")},
                            **({"pocos": True} if g["filas"] / h < POCOS else {})}
    return out
