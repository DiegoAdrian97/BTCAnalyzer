"""
Indicadores tecnicos (los de TradingView / Binance / BingX) sobre listas de velas.

Cada funcion recibe listas alineadas (open, high, low, close, volume) y devuelve listas del mismo
largo, con None mientras no hay datos suficientes. Sin dependencias.

calificar(bars) arma el resumen tipo "Technical Ratings" de TradingView: cada media movil y cada
oscilador vota compra / venta / neutral con las reglas de TradingView, y se suman los votos.
"""

import math


def _ap(x):
    """Precio en formato argentino: sin decimales desde 1.000 (BTC), dos desde 10 (ZEC, SOL) y cuatro debajo (XRP)."""
    return _ar(x, 0 if abs(x) >= 1000 else 2 if abs(x) >= 10 else 4)


def _obj_ok(x):
    """Objetivo valido: numero finito y positivo (un precio nunca es <= 0)."""
    return x is not None and math.isfinite(x) and x > 0


def _obj_txt(target, pre):
    """pre + precio solo si el objetivo es valido; si no, texto vacio (como objTxt en indicadores.js)."""
    return pre + _ap(target) if _obj_ok(target) else ""


def _medido(base, num, den, lado=0):
    """Movimiento medido en escala logaritmica (porcentaje): base * (num / den). None si no da un precio valido o si
    queda del lado equivocado de base (lado=-1: debe ser < base; lado=1: debe ser > base)."""
    if not (base > 0 and num > 0 and den > 0):
        return None
    v = base * (num / den)
    if (lado < 0 and not v < base) or (lado > 0 and not v > base):
        return None
    return v if _obj_ok(v) else None


def _ar(x, d=0):
    """Numero con formato argentino: 80.757,25"""
    return f"{x:,.{d}f}".replace(",", "X").replace(".", ",").replace("X", ".")


# ---------- medias ----------
def sma(v, n):
    out, acc = [None] * len(v), 0.0
    for i, x in enumerate(v):
        acc += x
        if i >= n:
            acc -= v[i - n]
        if i >= n - 1:
            out[i] = acc / n
    return out


def ema(v, n):
    out, e, k = [None] * len(v), None, 2 / (n + 1)
    for i, x in enumerate(v):
        if x is None:
            continue
        e = x if e is None else x * k + e * (1 - k)
        out[i] = e
    return out


def rma(v, n):
    """Media de Wilder (la que usan RSI, ATR y ADX)."""
    out, a = [None] * len(v), None
    for i, x in enumerate(v):
        if x is None:
            continue
        a = x if a is None else (a * (n - 1) + x) / n
        out[i] = a
    return out


def wma(v, n):
    out, w = [None] * len(v), n * (n + 1) / 2
    for i in range(n - 1, len(v)):
        win = v[i - n + 1:i + 1]
        if None in win:
            continue
        out[i] = sum(x * (j + 1) for j, x in enumerate(win)) / w
    return out


def hma(v, n):
    a, b = wma(v, n // 2), wma(v, n)
    diff = [None if x is None or y is None else 2 * x - y for x, y in zip(a, b)]
    return wma_skip(diff, int(math.sqrt(n)))


def wma_skip(v, n):
    first = next((i for i, x in enumerate(v) if x is not None), len(v))
    return [None] * first + wma(v[first:], n)


def vwma(c, vol, n):
    out = [None] * len(c)
    for i in range(n - 1, len(c)):
        vs = sum(vol[i - n + 1:i + 1])
        out[i] = sum(x * y for x, y in zip(c[i - n + 1:i + 1], vol[i - n + 1:i + 1])) / vs if vs else c[i]
    return out


def rolling(v, n, fn):
    return [None if i < n - 1 else fn(v[i - n + 1:i + 1]) for i in range(len(v))]


# ---------- osciladores ----------
def rsi(c, n=14):
    up = [None] + [max(b - a, 0.0) for a, b in zip(c, c[1:])]
    dn = [None] + [max(a - b, 0.0) for a, b in zip(c, c[1:])]
    au, ad = rma(up, n), rma(dn, n)
    return [None if u is None else 100.0 if d == 0 else 100 - 100 / (1 + u / d) for u, d in zip(au, ad)]


def stoch(h, l, c, n=14, smooth=3, d=3):
    hh, ll = rolling(h, n, max), rolling(l, n, min)
    raw = [None if a is None else (50.0 if a == b else (x - b) / (a - b) * 100) for x, a, b in zip(c, hh, ll)]
    k = sma_skip(raw, smooth)
    return k, sma_skip(k, d)


def sma_skip(v, n):
    first = next((i for i, x in enumerate(v) if x is not None), len(v))
    return [None] * first + sma(v[first:], n)


def stoch_rsi(c, n_rsi=14, n_st=14, k=3, d=3):
    r = rsi(c, n_rsi)
    first = next((i for i, x in enumerate(r) if x is not None), len(r))
    rr = r[first:]
    kk, dd = stoch(rr, rr, rr, n_st, k, d)
    return [None] * first + kk, [None] * first + dd


def cci(h, l, c, n=20):
    tp = [(a + b + x) / 3 for a, b, x in zip(h, l, c)]
    m = sma(tp, n)
    out = [None] * len(c)
    for i in range(n - 1, len(c)):
        md = sum(abs(x - m[i]) for x in tp[i - n + 1:i + 1]) / n
        out[i] = 0.0 if md == 0 else (tp[i] - m[i]) / (0.015 * md)
    return out


def williams_r(h, l, c, n=14):
    hh, ll = rolling(h, n, max), rolling(l, n, min)
    return [None if a is None else (-50.0 if a == b else (a - x) / (a - b) * -100) for x, a, b in zip(c, hh, ll)]


def momentum(c, n=10):
    return [None if i < n else c[i] - c[i - n] for i in range(len(c))]


def macd(c, fast=12, slow=26, sig=9):
    line = [a - b for a, b in zip(ema(c, fast), ema(c, slow))]
    signal = ema(line, sig)
    return line, signal, [a - b for a, b in zip(line, signal)]


def awesome(h, l):
    hl2 = [(a + b) / 2 for a, b in zip(h, l)]
    return [None if a is None or b is None else a - b for a, b in zip(sma(hl2, 5), sma(hl2, 34))]


def bull_bear_power(h, l, c, n=13):
    e = ema(c, n)
    return [a - x + b - x for a, b, x in zip(h, l, e)]


def ultimate(h, l, c, a=7, b=14, d=28):
    bp, tr = [0.0], [0.0]
    for i in range(1, len(c)):
        lo, hi = min(l[i], c[i - 1]), max(h[i], c[i - 1])
        bp.append(c[i] - lo)
        tr.append(hi - lo)
    out = [None] * len(c)
    for i in range(d, len(c)):
        avg = lambda n: sum(bp[i - n + 1:i + 1]) / (sum(tr[i - n + 1:i + 1]) or 1)
        out[i] = 100 * (4 * avg(a) + 2 * avg(b) + avg(d)) / 7
    return out


def atr_w(h, l, c, n=14):
    """Solo el ATR de Wilder: lo mismo que dmi(...)[3] sin calcular ADX ni DI (lo piden varias funciones)."""
    tr = [None] + [max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1])) for i in range(1, len(c))]
    return rma(tr, n)


def dmi(h, l, c, n=14):
    tr, pdm, mdm = [None], [None], [None]
    for i in range(1, len(c)):
        up, dn = h[i] - h[i - 1], l[i - 1] - l[i]
        tr.append(max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1])))
        pdm.append(up if up > dn and up > 0 else 0.0)
        mdm.append(dn if dn > up and dn > 0 else 0.0)
    atr_, ap, am = rma(tr, n), rma(pdm, n), rma(mdm, n)
    pdi = [None if not t else 100 * p / t for p, t in zip(ap, atr_)]
    mdi = [None if not t else 100 * m / t for m, t in zip(am, atr_)]
    dx = [None if p is None else (0.0 if p + m == 0 else 100 * abs(p - m) / (p + m)) for p, m in zip(pdi, mdi)]
    return rma(dx, n), pdi, mdi, atr_


def mfi(h, l, c, vol, n=14):
    tp = [(a + b + x) / 3 for a, b, x in zip(h, l, c)]
    out = [None] * len(c)
    for i in range(n, len(c)):
        pos = sum(tp[j] * vol[j] for j in range(i - n + 1, i + 1) if tp[j] > tp[j - 1])
        neg = sum(tp[j] * vol[j] for j in range(i - n + 1, i + 1) if tp[j] < tp[j - 1])
        out[i] = 100.0 if neg == 0 else 100 - 100 / (1 + pos / neg)
    return out


def cmf(h, l, c, vol, n=20):
    mfv = [0.0 if a == b else ((x - b) - (a - x)) / (a - b) * v for a, b, x, v in zip(h, l, c, vol)]
    out = [None] * len(c)
    for i in range(n - 1, len(c)):
        vs = sum(vol[i - n + 1:i + 1])
        out[i] = sum(mfv[i - n + 1:i + 1]) / vs if vs else 0.0
    return out


def obv(c, vol):
    out, acc = [0.0], 0.0
    for i in range(1, len(c)):
        acc += vol[i] if c[i] > c[i - 1] else -vol[i] if c[i] < c[i - 1] else 0.0
        out.append(acc)
    return out


# ---------- volatilidad / bandas ----------
def bollinger(c, n=20, k=2.0):
    mid = sma(c, n)
    up, lo = [None] * len(c), [None] * len(c)
    for i in range(n - 1, len(c)):
        sd = math.sqrt(sum((x - mid[i]) ** 2 for x in c[i - n + 1:i + 1]) / n)
        up[i], lo[i] = mid[i] + k * sd, mid[i] - k * sd
    return mid, up, lo


def keltner(h, l, c, n=20, k=2.0):
    mid = ema(c, n)
    a = atr_w(h, l, c, 10)
    return mid, [None if x is None else m + k * x for m, x in zip(mid, a)], [None if x is None else m - k * x for m, x in zip(mid, a)]


def psar(h, l, step=0.02, mx=0.2):
    out = [None] * len(h)
    if len(h) < 2:
        return out
    up, af, ep, sar = h[1] > h[0], step, None, None
    sar, ep = (l[0], h[0]) if up else (h[0], l[0])
    for i in range(1, len(h)):
        sar = sar + af * (ep - sar)
        if up:
            sar = min(sar, l[i - 1], l[i - 2] if i > 1 else l[i - 1])
            if l[i] < sar:
                up, sar, ep, af = False, ep, l[i], step
            elif h[i] > ep:
                ep, af = h[i], min(af + step, mx)
        else:
            sar = max(sar, h[i - 1], h[i - 2] if i > 1 else h[i - 1])
            if h[i] > sar:
                up, sar, ep, af = True, ep, h[i], step
            elif l[i] < ep:
                ep, af = l[i], min(af + step, mx)
        out[i] = sar
    return out


def supertrend(h, l, c, n=10, k=3.0):
    a = atr_w(h, l, c, n)
    line, direction = [None] * len(c), [None] * len(c)
    fu = fl = None
    trend = 1
    for i in range(len(c)):
        if a[i] is None:
            continue
        hl2 = (h[i] + l[i]) / 2
        bu, bl = hl2 + k * a[i], hl2 - k * a[i]
        fu = bu if fu is None or bu < fu or c[i - 1] > fu else fu
        fl = bl if fl is None or bl > fl or c[i - 1] < fl else fl
        if trend == 1 and c[i] < fl:
            trend = -1
        elif trend == -1 and c[i] > fu:
            trend = 1
        line[i], direction[i] = (fl if trend == 1 else fu), trend
    return line, direction


def ichimoku(h, l, tenkan=9, kijun=26, senkou=52):
    mid = lambda n: [None if i < n - 1 else (max(h[i - n + 1:i + 1]) + min(l[i - n + 1:i + 1])) / 2 for i in range(len(h))]
    t, k, sb = mid(tenkan), mid(kijun), mid(senkou)
    sa = [None if a is None or b is None else (a + b) / 2 for a, b in zip(t, k)]
    # la nube que se ve HOY se calculo hace 26 velas
    shift = lambda v: [None] * kijun + v[:-kijun] if len(v) > kijun else [None] * len(v)
    return t, k, shift(sa), shift(sb)


def vwap_session(ts, h, l, c, vol, day_ms=86_400_000):
    out, pv, vv, day = [], 0.0, 0.0, None
    for t, a, b, x, v in zip(ts, h, l, c, vol):
        if t // day_ms != day:
            pv, vv, day = 0.0, 0.0, t // day_ms
        pv += (a + b + x) / 3 * v
        vv += v
        out.append(pv / vv if vv else x)
    return out


# ---------- calificacion tipo TradingView ----------
COMPRA, VENTA, NEUTRAL = "compra", "venta", "neutral"


def _rising(v, i):
    return v[i] is not None and v[i - 1] is not None and v[i] > v[i - 1]


def calificar(bars):
    """Devuelve (filas de indicadores, resumen) para la ultima vela de bars [ts, o, h, l, c, v]."""
    ts = [b[0] for b in bars]
    h, l, c, vol = [b[2] for b in bars], [b[3] for b in bars], [b[4] for b in bars], [b[5] for b in bars]
    i = len(c) - 1
    px = c[i]
    rows = []

    def add(group, name, value, signal, detail="", rated=True):
        rows.append({"grupo": group, "indicador": name, "valor": None if value is None else round(value, 2),
                     "senal": signal, "detalle": detail, "vota": rated})

    # medias moviles: precio encima = compra
    for kind, fn in (("EMA", ema), ("SMA", sma)):
        for n in (10, 20, 30, 50, 100, 200):
            m = None if len(c) < n else fn(c, n)[i]       # con menos velas que el periodo la media no vale (tambien la EMA)
            add("Medias móviles", f"{kind} {n}", m, NEUTRAL if m is None else COMPRA if px > m else VENTA)
    t, k, sa, sb = ichimoku(h, l)
    base = k[i]
    add("Medias móviles", "Ichimoku línea base (26)", base,
        NEUTRAL if base is None else COMPRA if px > base and t[i] > base else VENTA if px < base and t[i] < base else NEUTRAL)
    vw = vwma(c, vol, 20)[i]
    add("Medias móviles", "VWMA 20", vw, COMPRA if px > vw else VENTA)
    hm = hma(c, 9)[i]
    add("Medias móviles", "Hull MA 9", hm, NEUTRAL if hm is None else COMPRA if px > hm else VENTA)

    # osciladores, con las reglas de TradingView
    r = rsi(c)
    add("Osciladores", "RSI 14", r[i], COMPRA if r[i] < 30 and _rising(r, i) else VENTA if r[i] > 70 and not _rising(r, i) else NEUTRAL,
        "sobreventa" if r[i] < 30 else "sobrecompra" if r[i] > 70 else "zona media")
    sk, sd = stoch(h, l, c)
    add("Osciladores", "Estocástico %K (14,3,3)", sk[i],
        COMPRA if sk[i] < 20 and sk[i] > sd[i] else VENTA if sk[i] > 80 and sk[i] < sd[i] else NEUTRAL)
    cc = cci(h, l, c)
    add("Osciladores", "CCI 20", cc[i], COMPRA if cc[i] < -100 and _rising(cc, i) else VENTA if cc[i] > 100 and not _rising(cc, i) else NEUTRAL)
    adx, pdi, mdi, atr_ = dmi(h, l, c)
    add("Osciladores", "ADX 14", adx[i],
        COMPRA if adx[i] > 20 and pdi[i] > mdi[i] and _rising(adx, i) else VENTA if adx[i] > 20 and pdi[i] < mdi[i] and _rising(adx, i) else NEUTRAL,
        f"+DI {pdi[i]:.0f} / -DI {mdi[i]:.0f}" + (" (tendencia)" if adx[i] > 25 else " (lateral)"))
    ao = awesome(h, l)
    add("Osciladores", "Awesome Oscillator", ao[i],
        NEUTRAL if ao[i] is None else COMPRA if ao[i] > 0 and _rising(ao, i) else VENTA if ao[i] < 0 and not _rising(ao, i) else NEUTRAL)
    mo = momentum(c)
    add("Osciladores", "Momentum 10", mo[i], COMPRA if _rising(mo, i) else VENTA)
    ml, ms, mh = macd(c)
    add("Osciladores", "MACD (12,26)", ml[i], COMPRA if ml[i] > ms[i] else VENTA,
        f"histograma {'subiendo' if mh[i] > mh[i - 1] else 'bajando'}")
    srk, srd = stoch_rsi(c)
    add("Osciladores", "Stoch RSI (3,3,14,14)", srk[i],
        COMPRA if srk[i] is not None and srk[i] < 20 and srk[i] > srd[i] else VENTA if srk[i] is not None and srk[i] > 80 and srk[i] < srd[i] else NEUTRAL)
    wr = williams_r(h, l, c)
    add("Osciladores", "Williams %R 14", wr[i], COMPRA if wr[i] < -80 and _rising(wr, i) else VENTA if wr[i] > -20 and not _rising(wr, i) else NEUTRAL)
    bbp = bull_bear_power(h, l, c)
    add("Osciladores", "Bull Bear Power", bbp[i], COMPRA if bbp[i] > 0 and _rising(bbp, i) else VENTA if bbp[i] < 0 and not _rising(bbp, i) else NEUTRAL)
    uo = ultimate(h, l, c)
    add("Osciladores", "Ultimate Oscillator", uo[i], COMPRA if uo[i] > 70 else VENTA if uo[i] < 30 else NEUTRAL)

    # informativos (no votan): tendencia, volatilidad y volumen
    mid, up, lo = bollinger(c)
    pb = (px - lo[i]) / (up[i] - lo[i]) * 100 if up[i] != lo[i] else 50
    add("Volatilidad", "Bandas de Bollinger %B", pb, VENTA if pb > 100 else COMPRA if pb < 0 else NEUTRAL,
        f"ancho {_ar((up[i] - lo[i]) / mid[i] * 100, 2)}% del precio", rated=False)
    km, ku, kl = keltner(h, l, c)
    add("Volatilidad", "Canal de Keltner", km[i], COMPRA if px > ku[i] else VENTA if px < kl[i] else NEUTRAL,
        "fuera del canal" if px > ku[i] or px < kl[i] else "dentro del canal", rated=False)
    add("Volatilidad", "ATR 14", atr_[i], NEUTRAL, f"{_ar(atr_[i] / px * 100, 2)}% del precio por vela", rated=False)
    dh, dl = max(h[i - 19:i + 1]), min(l[i - 19:i + 1])
    add("Volatilidad", "Donchian 20", (dh + dl) / 2, COMPRA if px >= dh else VENTA if px <= dl else NEUTRAL,
        f"{_ap(dl)} - {_ap(dh)}", rated=False)
    sar = psar(h, l)
    add("Tendencia", "Parabolic SAR", sar[i], COMPRA if px > sar[i] else VENTA, "puntos debajo del precio" if px > sar[i] else "puntos encima del precio", rated=False)
    st, sdir = supertrend(h, l, c)
    add("Tendencia", "SuperTrend (10,3)", st[i], COMPRA if sdir[i] == 1 else VENTA, "", rated=False)
    cloud_top, cloud_bot = max(sa[i] or px, sb[i] or px), min(sa[i] or px, sb[i] or px)
    add("Tendencia", "Nube de Ichimoku", (cloud_top + cloud_bot) / 2,
        COMPRA if px > cloud_top else VENTA if px < cloud_bot else NEUTRAL,
        "precio encima de la nube" if px > cloud_top else "precio debajo de la nube" if px < cloud_bot else "precio dentro de la nube", rated=False)
    vw_s = vwap_session(ts, h, l, c, vol)[i]
    add("Volumen", "VWAP del dia", vw_s, COMPRA if px > vw_s else VENTA, "precio sobre el promedio ponderado del día" if px > vw_s else "precio bajo el promedio ponderado del día", rated=False)
    ob = obv(c, vol)
    ob_ema = ema(ob, 20)
    add("Volumen", "OBV", ob[i], COMPRA if ob[i] > ob_ema[i] else VENTA, "volumen acompaña" if (ob[i] > ob_ema[i]) == (px > c[i - 20]) else "volumen no acompaña", rated=False)
    mf = mfi(h, l, c, vol)
    add("Volumen", "MFI 14", mf[i], COMPRA if mf[i] < 20 else VENTA if mf[i] > 80 else NEUTRAL, "", rated=False)
    cm = cmf(h, l, c, vol)
    add("Volumen", "Chaikin Money Flow 20", cm[i], COMPRA if cm[i] > 0.05 else VENTA if cm[i] < -0.05 else NEUTRAL,
        "entra dinero" if cm[i] > 0 else "sale dinero", rated=False)
    vrel = vol[i] / (sum(vol[i - 20:i]) / 20 or 1)
    add("Volumen", "Volumen relativo", vrel, NEUTRAL, f"x{_ar(vrel, 1)} del promedio de 20 velas", rated=False)
    div = divergencia(c, r, i)
    if div:
        add("Osciladores", "Divergencia RSI", None, COMPRA if div == "alcista" else VENTA, f"divergencia {div} en las últimas 30 velas", rated=False)

    def score(group):
        g = [x for x in rows if x["grupo"] == group and x["vota"]]
        b = sum(x["senal"] == COMPRA for x in g)
        s = sum(x["senal"] == VENTA for x in g)
        return (b - s) / len(g), b, s, len(g) - b - s

    ma, osc = score("Medias móviles"), score("Osciladores")
    total = (ma[0] + osc[0]) / 2
    resumen = {"rating": round(total, 3), "rating_txt": rating_txt(total),
               "ma_rating": round(ma[0], 3), "ma_compra": ma[1], "ma_venta": ma[2], "ma_neutral": ma[3],
               "osc_rating": round(osc[0], 3), "osc_compra": osc[1], "osc_venta": osc[2], "osc_neutral": osc[3],
               "rsi": round(r[i], 1), "adx": round(adx[i], 1), "atr_pct": round(atr_[i] / px * 100, 3),
               "vol_rel": round(vrel, 2), "macd_sube": mh[i] > mh[i - 1]}
    overlays = {"ema20": ema(c, 20), "ema50": ema(c, 50), "bb_up": up, "bb_lo": lo}
    return rows, resumen, overlays


def rating_txt(x):
    # TradingView dice "compra/venta"; aca "alcista/bajista" para que no se lea como una orden
    return ("Bajista fuerte" if x <= -0.5 else "Bajista" if x < -0.1 else "Neutral" if x <= 0.1
            else "Alcista" if x < 0.5 else "Alcista fuerte")


def divergencia(c, r, i, n=30):
    """Divergencia simple: el precio hace un extremo nuevo y el RSI no lo confirma."""
    if i < n or r[i - n] is None:
        return None
    win_c, win_r = c[i - n:i - 3], r[i - n:i - 3]
    if c[i] > max(win_c) and r[i] < max(win_r):
        return "bajista"
    if c[i] < min(win_c) and r[i] > min(win_r):
        return "alcista"
    return None


def fvg(bars, lookback=200, keep=6):
    """Fair Value Gaps sin llenar: hueco entre la vela k-2 y la k que la vela k-1 dejo sin operar."""
    h, l = [b[2] for b in bars], [b[3] for b in bars]
    px, start = bars[-1][4], max(2, len(bars) - lookback)
    zones = []
    for k in range(start, len(bars)):
        if l[k] > h[k - 2]:
            zones.append({"tipo": "alcista", "t": bars[k - 1][0], "bajo": h[k - 2], "alto": l[k], "k": k})
        elif h[k] < l[k - 2]:
            zones.append({"tipo": "bajista", "t": bars[k - 1][0], "bajo": h[k], "alto": l[k - 2], "k": k})
    open_zones = []
    for z in zones:
        later = range(z["k"] + 1, len(bars))
        if z["tipo"] == "alcista":
            low = min((l[j] for j in later), default=z["alto"])
            if low <= z["bajo"]:
                continue  # el precio ya volvio y lleno el hueco
            z["alto"] = min(z["alto"], low)  # parte ya cubierta
        else:
            high = max((h[j] for j in later), default=z["bajo"])
            if high >= z["alto"]:
                continue
            z["bajo"] = max(z["bajo"], high)
        if z["alto"] > z["bajo"]:
            open_zones.append(z)
    open_zones.sort(key=lambda z: abs((z["alto"] + z["bajo"]) / 2 - px))
    return [{k: v for k, v in z.items() if k != "k"} for z in open_zones[:keep]]


def zigzag(bars, atr_mult=2.5):
    """Giros del precio: un nuevo pivote cuando se revierte mas de atr_mult * ATR desde el ultimo extremo."""
    h, l, c = [b[2] for b in bars], [b[3] for b in bars], [b[4] for b in bars]
    atr_ = atr_w(h, l, c)
    pivots, direction, ext_i, hi_i, lo_i = [], 0, 0, 0, 0
    for i in range(1, len(bars)):
        a = atr_[i] or (h[i] - l[i])
        if direction == 0:                      # todavia sin tendencia: esperar el primer movimiento grande
            hi_i = i if h[i] > h[hi_i] else hi_i
            lo_i = i if l[i] < l[lo_i] else lo_i
            if h[hi_i] - l[lo_i] > atr_mult * a:
                if hi_i > lo_i:
                    pivots.append(("bajo", lo_i, l[lo_i]))
                    direction, ext_i = 1, hi_i
                else:
                    pivots.append(("alto", hi_i, h[hi_i]))
                    direction, ext_i = -1, lo_i
        elif direction == 1:
            if h[i] >= h[ext_i]:
                ext_i = i
            elif h[ext_i] - l[i] > atr_mult * a:
                pivots.append(("alto", ext_i, h[ext_i]))
                direction, ext_i = -1, i
        else:
            if l[i] <= l[ext_i]:
                ext_i = i
            elif h[i] - l[ext_i] > atr_mult * a:
                pivots.append(("bajo", ext_i, l[ext_i]))
                direction, ext_i = 1, i
    # el extremo del tramo en curso, todavia sin confirmar
    if direction:
        pivots.append(("alto" if direction == 1 else "bajo", ext_i, h[ext_i] if direction == 1 else l[ext_i]))
    return pivots


SIGUE = {"1": "2", "2": "3", "3": "4", "4": "5", "5": "A", "A": "B", "B": "C", "C": "1"}
SIN_ELLIOTT = "Sin conteo de Elliott claro: los últimos giros no cumplen las reglas"


def elliott(pivots, bars):
    """Conteo de Elliott sobre los ultimos giros: un ciclo es un impulso de 5 ondas (1-5) y una correccion de 3 (A-B-C).

    Reglas que se exigen siempre (Frost y Prechter): la onda 2 no pasa el inicio de la 1 (y retrocede al menos 15%), la 3
    supera el final de la 1 y no es la mas corta de 1, 3 y 5, la 4 no se superpone con la 1, la 5 supera el final de la 3
    (no se cuentan quintas truncadas: son la excepcion y darian conteos dudosos).
    Las mismas reglas se aplican a la onda que esta en curso, con el maximo y el minimo desde el ultimo giro: si la 2 ya
    paso el inicio de la 1, si la 4 ya entro en el terreno de la 1, o si la 5 ya mide mas que la 3 siendo la 3 mas corta
    que la 1 (la 3 quedaria como la mas corta), ese conteo no vale. Y el objetivo de la 5 no puede romper esa regla.
    Correccion: zigzag (B retrocede 20%-100% de A) o plana expandida (B pasa el inicio de A, hasta 138,2%); C va en la
    direccion de A, pasa su final y mide 0,5-2,618 veces A.
    No se buscan triangulos ni diagonales (en las diagonales la 4 si se superpone con la 1).
    El ultimo giro es el tramo en curso: si el precio ya se alejo de el mas de un ATR, arranco la onda siguiente.
    Devuelve (etiquetas de los ultimos giros, descripcion, objetivo o None, onda en curso o None, descripcion corta).
    """
    if len(pivots) < 3:
        return [], SIN_ELLIOTT, None, None, ""
    p = [x[2] for x in pivots]
    c = [b[4] for b in bars]
    atr_last = atr_w([b[2] for b in bars], [b[3] for b in bars], c)[-1] or 0.0
    started = pivots[-1][1] < len(bars) - 1 and abs(c[-1] - p[-1]) >= atr_last
    desde = bars[pivots[-1][1] + 1:]
    ext_hi = max((b[2] for b in desde), default=p[-1])         # lo mas lejos que fue la onda en curso
    ext_lo = min((b[3] for b in desde), default=p[-1])

    def impulso(pts):
        s = 1 if pts[1] > pts[0] else -1
        w = [s * (pts[k + 1] - pts[k]) for k in range(len(pts) - 1)]
        if any(x <= 0 for x in w[0::2]) or any(x >= 0 for x in w[1::2]):
            return False
        w = [abs(x) for x in w]
        if len(w) >= 2 and not 0.15 <= w[1] / w[0] < 1:
            return False                                   # onda 2: retrocede algo, sin pasar el inicio de la 1
        if len(w) >= 3 and s * (pts[3] - pts[1]) <= 0:
            return False                                   # la 3 supera el final de la 1
        if len(w) >= 4 and (s * (pts[4] - pts[1]) <= 0 or w[3] < 0.1 * w[2]):
            return False                                   # la 4 no se superpone con la 1
        if len(w) >= 5 and (s * (pts[5] - pts[3]) <= 0 or w[2] < min(w[0], w[4])):
            return False                                   # la 5 supera la 3 y la 3 no es la mas corta
        return True

    def correccion(pts):
        a = pts[1] - pts[0]
        if a == 0:
            return False
        if len(pts) >= 3:
            b = pts[2] - pts[1]
            if b * a >= 0 or not 0.2 <= abs(b) / abs(a) <= 1.382:    # hasta 100%: zigzag; mas: plana expandida
                return False
        if len(pts) >= 4:
            cc = pts[3] - pts[2]
            if cc * a <= 0 or (pts[3] - pts[1]) * a <= 0 or not 0.5 * abs(a) <= abs(cc) <= 2.618 * abs(a):
                return False
        return True

    imp = ["0", "1", "2", "3", "4", "5"]
    cands = [imp + ["A", "B", "C"], imp + ["A", "B"], imp + ["A"], imp, imp[:5], imp[:4],
             ["0", "A", "B", "C"], ["0", "A", "B"]]
    for names in cands:
        n = len(names)
        if len(p) < n:
            continue
        pts = p[-n:]
        if names[1] == "1":
            if not impulso(pts[:6]) or (n > 6 and not correccion(pts[5:])):
                continue
        else:
            if not correccion(pts):
                continue
            # una correccion suelta corrige un tramo mas grande que ella, y si es A-B la C ya tiene que haber arrancado
            if len(p) < n + 1 or abs(pts[0] - p[-n - 1]) <= abs(pts[1] - pts[0]) or (n == 3 and not started):
                continue
        P = dict(zip(names, pts))
        last = names[-1]
        cur = SIGUE[last] if started else last
        if names[1] == "1" and started:
            s0 = 1 if P["1"] > P["0"] else -1
            lejos = ext_hi if s0 > 0 else ext_lo                  # en el sentido del impulso
            cerca = ext_lo if s0 > 0 else ext_hi                  # en contra
            if cur == "2" and s0 * (cerca - P["0"]) <= 0:
                continue                                           # la 2 ya paso el inicio de la 1
            if cur == "4" and s0 * (cerca - P["1"]) <= 0:
                continue                                           # la 4 ya entro en el terreno de la 1
            if cur == "5" and abs(P["3"] - P["2"]) < abs(P["1"] - P["0"]) and s0 * (lejos - P["4"]) >= abs(P["3"] - P["2"]):
                continue                                           # la 3 quedaria como la mas corta
        if names[1] == "1":
            s = 1 if P["1"] > P["0"] else -1
            sentido = "alcista" if s > 0 else "bajista"
            done5 = "A" in P or (last == "5" and started)
            head = f"Impulso {sentido} de 5 ondas completo" if done5 else f"Impulso {sentido} en formación"
            if last == "C" and started:
                head += " y corrección A-B-C completa"
            elif "A" in P:
                head += ", con la corrección A-B-C en marcha"
            w1 = abs(P["1"] - P["0"])
        else:
            a = P["A"] - P["0"]
            s = -1 if a > 0 else 1                         # la correccion va contra el tramo anterior
            sentido = "alcista" if a > 0 else "bajista"
            plana = "B" in P and abs(P["B"] - P["A"]) > abs(a)
            head = f"Corrección {'plana expandida' if plana else 'A-B-C'} {sentido}" + (" completa" if last == "C" and started else " en formación")
        target, what = None, ""
        if cur == "2":
            target, what = P["1"] - s * 0.5 * w1, "onda 2 en curso: retroceso de la 1, suele llegar a la mitad"
        elif cur == "3":
            target, what = P["2"] + s * 1.618 * w1, "onda 3 en curso: suele ser la más larga y fuerte"
        elif cur == "4":
            target, what = P["3"] - s * 0.382 * abs(P["3"] - P["2"]), "onda 4 en curso: retroceso antes de la última suba" if s > 0 else "onda 4 en curso: rebote antes de la última baja"
        elif cur == "5":
            w3 = abs(P["3"] - P["2"])
            # suele medir como la 1; si la 3 fue mas corta que la 1, la 5 no puede pasar a la 3 (la 3 no es la mas corta)
            target, what = P["4"] + s * (min(w1, 0.99 * w3) if w3 < w1 else w1), "onda 5 en curso: la última del impulso, suele medir como la 1"
        elif cur == "A":
            target, what = P["5"] - s * 0.382 * abs(P["5"] - P["0"]), "empieza la corrección (onda A)"
        elif cur == "B":
            base = P.get("5", P.get("0"))
            target, what = P["A"] - 0.5 * (P["A"] - base), "onda B en curso: rebote dentro de la corrección"
        elif cur == "C":
            base = P.get("5", P.get("0"))
            target, what = P["B"] + (P["A"] - base), "onda C en curso: la última de la corrección, suele medir como la A"
        elif cur == "1":
            what = "la corrección terminó: puede empezar un impulso nuevo"
        if target is not None and not _obj_ok(target):
            target = None                                  # un objetivo <= 0 no es un precio
        if target is not None:
            # si la onda en curso ya paso su objetivo, no queda objetivo: antes seguia figurando (una onda A bajista con
            # el objetivo ya arriba del precio se leia como señal alcista)
            ini = p[-1] if started else p[-2]
            d = 1 if target > ini else -1
            llego = max(ext_hi, p[-1], c[-1]) if d > 0 else min(ext_lo, p[-1], c[-1])
            if d * (llego - target) >= 0:
                target, what = None, what + " (ya llegó a su objetivo habitual)"
        return names, f"{head}; {what}", target, cur, what
    return [], SIN_ELLIOTT, None, None, ""


# Apalancamientos y cuanto del open interest nuevo se lleva cada uno (los de TradingDifferent, como el mapa de calor de
# la pagina), y el margen de mantenimiento: la liquidacion cae un poco antes de perder todo el margen
LIQ_NIVELES = ((3, 0.06), (5, 0.1), (10, 0.22), (25, 0.27), (50, 0.2), (100, 0.15))
LIQ_MANT = 0.005


def _serie_en(pares, ms):
    m = {}
    for t, v in pares:
        m[(int(t) // ms) * ms] = v
    return m


def liq_escala(ois, oi_ahora):
    """Cuanto mas grande es el mercado entero que lo que tiene historia: (open interest de ahora de los que tienen
    historia + el de los que solo dan el de ahora) / el de los que tienen historia. Igual que liqEscala() en JS."""
    h = sum(s[-1][1] for s in ois if s)
    e = sum(v for v in (oi_ahora or {}).values() if v and v > 0)
    return round((h + e) / h, 4) if h > 0 else 1.0


def liq_perfil(velas, ois, lss, ms, vida_ms, ref, band=0.12, step=0.0025, niveles=LIQ_NIVELES, mant=LIQ_MANT, escala=1.0):
    """Liquidaciones pendientes estimadas: el mismo modelo que el mapa de calor de la pagina (simular en index.html),
    asi el grafico principal, el analisis y el mapa dicen lo mismo. Vela por vela: 1) lo que el precio cruzo se liquida;
    2) si el open interest bajo, lo pendiente baja en esa proporcion (y todo se va olvidando: vida media vida_ms);
    3) el open interest nuevo (sumando cada exchange) se reparte en largos y cortos segun las cuentas, en cada
    apalancamiento, al precio tipico de la vela. velas [[t, o, h, l, c]], ois [[[t, usd]]] (uno por exchange),
    lss [[[t, parte larga 0-1]]]; escala: lo nuevo se agranda en esa proporcion (los exchanges sin historia, liq_escala). Devuelve [{precio, longs, shorts}] (millones de USD) en escalones de step alrededor de
    ref (hasta band). Igual que liqPerfil() en indicadores.js."""
    n_b = int(round(2 * band / step))
    lo_e, paso = ref * (1 - band), ref * step
    T = len(niveles)
    Lt = [[0.0] * n_b for _ in range(T)]
    St = [[0.0] * n_b for _ in range(T)]
    fuentes = [_serie_en(s, ms) for s in ois if len(s) > 1]
    lsf = [_serie_en(s, ms) for s in lss if s]
    dec = 0.5 ** (ms / vida_ms)
    ls_ult = 0.5
    binf = lambda p: int(math.floor((p - lo_e) / paso))
    for j in range(1, len(velas)):
        t, h, l, c = (int(velas[j][0]) // ms) * ms, velas[j][2], velas[j][3], velas[j][4]
        tp = (int(velas[j - 1][0]) // ms) * ms
        kl, ks = max(0, binf(l)), min(n_b - 1, binf(h))
        for i in range(T):
            for k in range(kl, n_b):
                Lt[i][k] = 0.0
            for k in range(0, ks + 1):
                St[i][k] = 0.0
        delta = total = 0.0
        for f in fuentes:
            a, b = f.get(t), f.get(tp)
            if a is not None and b is not None:
                delta += a - b
                total += b
        fac = dec * (max(0.0, 1 + delta / total) if delta < 0 and total > 0 else 1.0)
        for i in range(T):
            Li, Si = Lt[i], St[i]
            for k in range(n_b):
                Li[k] *= fac
                Si[k] *= fac
        if delta > 0:
            v = [m[t] for m in lsf if t in m]
            if v:
                ls_ult = sum(v) / len(v)
            e = (h + l + c) / 3
            for i, (lev, w) in enumerate(niveles):
                pl, ps = e * (1 - 1 / lev + mant), e * (1 + 1 / lev - mant)
                k_l, k_s = binf(pl), binf(ps)
                if pl < l and 0 <= k_l < n_b:
                    Lt[i][k_l] += delta * escala * ls_ult * w
                if ps > h and 0 <= k_s < n_b:
                    St[i][k_s] += delta * escala * (1 - ls_ult) * w
    out = []
    for k in range(n_b):
        lg = sum(Lt[i][k] for i in range(T))
        sh = sum(St[i][k] for i in range(T))
        if lg or sh:
            out.append({"precio": round(lo_e + (k + 0.5) * paso, 1), "longs": round(lg / 1e6, 2), "shorts": round(sh / 1e6, 2)})
    return out


def patrones_velas(o, h, l, c, atr_, trend, i):
    """Patrones de velas japonesas que terminan en la vela i, del mas fuerte al mas debil: [(nombre, sesgo)]."""
    if i < 3 or atr_[i] is None:
        return []
    body = lambda k: abs(c[k] - o[k])
    rng = lambda k: (h[k] - l[k]) or 1e-9
    green = lambda k: c[k] > o[k]
    red = lambda k: c[k] < o[k]
    big = lambda k: body(k) > 0.6 * rng(k) and rng(k) > 0.6 * atr_[i]
    up = trend[i - 1] is not None and c[i - 1] > trend[i - 1]
    out = []
    # Vela interior estricta y salida por cierre del rango de la vela madre.
    if atr_[i-1] and h[i-1] < h[i-2] and l[i-1] > l[i-2] and rng(i-2) >= atr_[i-1]:
        margen = .1 * atr_[i-1]
        if green(i) and c[i] > h[i-2] + margen:
            out.append(("Ruptura alcista de vela interior", "alcista"))
        elif red(i) and c[i] < l[i-2] - margen:
            out.append(("Ruptura bajista de vela interior", "bajista"))
    # Barrida unilateral: mecha fuera de las 20 anteriores y cierre de regreso.
    if i >= 20 and atr_[i-1] > 0:
        techo, piso = max(h[i-20:i]), min(l[i-20:i])
        margen = .15 * atr_[i-1]
        if piso < c[i] < techo:
            if h[i] > techo + margen and l[i] >= piso and c[i] < techo - margen and red(i):
                out.append(("Falsa ruptura del máximo de 20 velas", "bajista"))
            elif l[i] < piso - margen and h[i] <= techo and c[i] > piso + margen and green(i):
                out.append(("Falsa ruptura del mínimo de 20 velas", "alcista"))
    if all(green(k) and body(k) > 0.5 * rng(k) for k in (i - 2, i - 1, i)) and c[i] > c[i - 1] > c[i - 2] and body(i) > 0.4 * atr_[i]:
        out.append(("Tres soldados blancos", "alcista"))
    if all(red(k) and body(k) > 0.5 * rng(k) for k in (i - 2, i - 1, i)) and c[i] < c[i - 1] < c[i - 2] and body(i) > 0.4 * atr_[i]:
        out.append(("Tres cuervos negros", "bajista"))
    if red(i - 2) and big(i - 2) and body(i - 1) < 0.3 * body(i - 2) and green(i) and c[i] > (o[i - 2] + c[i - 2]) / 2:
        out.append(("Estrella de la mañana", "alcista"))
    if green(i - 2) and big(i - 2) and body(i - 1) < 0.3 * body(i - 2) and red(i) and c[i] < (o[i - 2] + c[i - 2]) / 2:
        out.append(("Estrella vespertina", "bajista"))
    if red(i - 1) and green(i) and c[i] >= o[i - 1] and o[i] <= c[i - 1] and body(i) > body(i - 1) and body(i) > 0.5 * atr_[i]:
        out.append(("Envolvente alcista", "alcista"))
    if green(i - 1) and red(i) and c[i] <= o[i - 1] and o[i] >= c[i - 1] and body(i) > body(i - 1) and body(i) > 0.5 * atr_[i]:
        out.append(("Envolvente bajista", "bajista"))
    if big(i - 1) and body(i) < 0.5 * body(i - 1) and max(o[i], c[i]) < max(o[i - 1], c[i - 1]) and min(o[i], c[i]) > min(o[i - 1], c[i - 1]):
        out.append(("Harami alcista", "alcista") if red(i - 1) else ("Harami bajista", "bajista"))
    if rng(i) > 0.7 * atr_[i]:
        b, lw, uw = body(i), min(o[i], c[i]) - l[i], h[i] - max(o[i], c[i])
        if b <= 0.1 * rng(i):
            out.append(("Doji", "neutral"))
        elif lw >= 2 * b and uw <= 0.6 * b:
            out.append(("Hombre colgado", "bajista") if up else ("Martillo", "alcista"))
        elif uw >= 2 * b and lw <= 0.6 * b:
            out.append(("Estrella fugaz", "bajista") if up else ("Martillo invertido", "alcista"))
    return out


def estadistica_velas(o, h, l, c, atr_, trend, horizon, start=30):
    """Para cada patron: en cuantos casos del historial el precio fue hacia donde dice el patron en `horizon` velas."""
    stats, proximo = {}, {}
    for i in range(start, len(c) - horizon):
        for name, bias in patrones_velas(o, h, l, c, atr_, trend, i):
            if bias == "neutral" or i < proximo.get(name, 0):
                continue
            proximo[name] = i + horizon
            ret = c[i + horizon] / c[i] - 1
            n, ok = stats.get(name, (0, 0))
            stats[name] = (n + 1, ok + (ret > 0 if bias == "alcista" else ret < 0))
    return stats


def figura_escalas(bars, pivots, atr):
    """Priorizar confirmación, luego coincidencia entre escalas y por último el zigzag habitual."""
    if not atr or len(bars) < 15:
        return None
    candidatos = []
    for mult in (2.5, 1.8, 3.5):
        g = patron_grafico(bars, pivots if mult == 2.5 else zigzag(bars, mult), atr)
        if g:
            candidatos.append((mult, g))
    if not candidatos:
        return None

    def puntuar(par):
        g = par[1]
        claves = ("nombre", "sesgo", "estado")
        coincidencias = sum(all(g[k] == otro[k] for k in claves) for _, otro in candidatos)
        return g["estado"] == "confirmado", coincidencias

    # No sumar una formación aislada solo por explorar escalas adicionales.
    elegibles = [par for par in candidatos if par[0] == 2.5 or par[1]["estado"] == "confirmado" or puntuar(par)[1] >= 2]
    if not elegibles:
        return None
    mult, g = max(elegibles, key=puntuar)
    return {**g, "escala_atr": mult, "escalas": puntuar((mult, g))[1]}


def patron_grafico(bars, pivots, atr_last):
    """Busca figuras clasicas sobre los giros confirmados. Devuelve un dict o None.

    Lineas en formato (t, precio, pendiente por milisegundo, nombre) para dibujarlas extendidas, y los
    puntos de la figura como (t, precio, nombre), para marcarlos sobre las velas.
    """
    P = pivots[:-1]                     # el ultimo giro todavia no esta confirmado
    if len(P) < 4:
        return None
    i_last, px = len(bars) - 1, bars[-1][4]
    if P[-1][1] < i_last - 80:
        return None                     # sin giros recientes: ninguna figura vigente
    t = lambda k: bars[k][0]
    tol = 0.8 * atr_last
    line = lambda a, b, name: (t(a[1]), a[2], (b[2] - a[2]) / ((t(b[1]) - t(a[1])) or 1), name)
    flat_line = lambda a, name: (t(a[1]), a[2], 0.0, name)
    at_now = lambda ln: ln[1] + ln[2] * (t(i_last) - ln[0])
    point = lambda p, name: (t(p[1]), p[2], name)
    highs = [p for p in P if p[0] == "alto"]
    lows = [p for p in P if p[0] == "bajo"]

    def result(name, bias, lines, points, target, desc, broke):
        return {"nombre": name, "sesgo": bias, "estado": "confirmado" if broke else "en formación",
                "objetivo": round(target, 1) if _obj_ok(target) else None, "descripcion": desc,
                "lineas": lines, "puntos": points}

    def still_valid(last_point, bias, extreme, neck_at):
        """Una figura se anula si despues el precio paso su extremo (en contra) o si ya confirmo y volvio."""
        after = range(last_point[1] + 1, len(bars))
        disparo = None
        for j in after:
            if bias == "alcista":
                if bars[j][3] < extreme - tol:
                    return False
                fuera = bars[j][4] > neck_at(j)
            else:
                if bars[j][2] > extreme + tol:
                    return False
                fuera = bars[j][4] < neck_at(j)
            if disparo is not None and not fuera:
                return False  # volver y cruzar otra vez no revive la misma figura
            if fuera and disparo is None:
                disparo = j
        return disparo is None or i_last - disparo < 20

    # hombro-cabeza-hombro (y su inverso) sobre los ultimos 5 giros
    q = P[-5:]
    if len(q) == 5:
        k = [p[2] for p in q]
        shoulders = [point(q[0], "Hombro"), point(q[2], "Cabeza"), point(q[4], "Hombro")]
        neck_line = line(q[1], q[3], "Cuello")
        neck_at = lambda j: neck_line[1] + neck_line[2] * (t(j) - neck_line[0])
        if (q[0][0] == "alto" and k[2] > k[0] + tol and k[2] > k[4] + tol and abs(k[0] - k[4]) < 1.5 * tol
                and _hch_bien(bars, q, True) and still_valid(q[4], "bajista", k[2], neck_at)):
            neck = line(q[1], q[3], "Cuello")
            n_now = at_now(neck)
            target, broke = _medido(n_now, neck_at(q[2][1]), k[2], -1), px < n_now
            desc = (f"Tres máximos, el del medio más alto. BTC perdió el cuello en {_ap(n_now)}{_obj_txt(target, ': objetivo ')}." if broke
                    else f"Tres máximos, el del medio más alto. Si BTC cierra debajo del cuello ({_ap(n_now)}), "
                         f"se confirma{_obj_txt(target, ' y el objetivo es ')}.")
            return result("Hombro-cabeza-hombro", "bajista", [neck], shoulders, target, desc, broke)
        if (q[0][0] == "bajo" and k[2] < k[0] - tol and k[2] < k[4] - tol and abs(k[0] - k[4]) < 1.5 * tol
                and _hch_bien(bars, q, False) and still_valid(q[4], "alcista", k[2], neck_at)):
            neck = line(q[1], q[3], "Cuello")
            n_now = at_now(neck)
            target, broke = _medido(n_now, neck_at(q[2][1]), k[2], 1), px > n_now
            desc = (f"Tres mínimos, el del medio más bajo. BTC superó el cuello en {_ap(n_now)}{_obj_txt(target, ': objetivo ')}." if broke
                    else f"Tres mínimos, el del medio más bajo. Si BTC cierra arriba del cuello ({_ap(n_now)}), "
                         f"se confirma{_obj_txt(target, ' y el objetivo es ')}.")
            return result("Hombro-cabeza-hombro invertido", "alcista", [neck], shoulders, target, desc, broke)
    # triangulos, cunas, canales y rangos: piden mas toques que un doble techo o piso, asi que van primero
    # triple techo / triple piso: tres extremos en la misma zona (como el doble, hasta ~1%), con un valle (o pico)
    # entre cada par, los dos parecidos; va antes que triangulos y rangos porque es mas especifica
    tol2 = max(tol, min(0.01 * px, 2 * atr_last))
    triple = _triple(bars, highs, lows, i_last, tol, tol2, still_valid, result, flat_line, point, px)
    if triple:
        return triple
    lines_fig = figura_lineas(bars, P, atr_last)
    if lines_fig:
        return lines_fig
    # doble techo / doble piso: dos extremos parecidos (hasta ~1%) sin uno mas extremo en el medio, aunque haya
    # giros menores entre ellos; el cuello es el giro opuesto mas extremo entre los dos
    # hasta 1% de diferencia, pero nunca mas de dos velas normales: en temporalidades cortas 1% es mucho
    tol2 = max(tol, min(0.01 * px, 2 * atr_last))

    def find_double(pts, opp, tops):
        beyond = (lambda x, y: x > y) if tops else (lambda x, y: x < y)    # "mas extremo que"
        for bi in range(len(pts) - 1, max(-1, len(pts) - 4), -1):
            b = pts[bi]
            if b[1] < i_last - 60 or any(beyond(p[2], b[2]) for p in pts[bi + 1:]):
                continue                                    # despues hubo un extremo mayor: b no es el techo/piso
            for ai in range(bi - 1, max(-1, bi - 5), -1):
                a = pts[ai]
                edge = min(a[2], b[2]) if tops else max(a[2], b[2])        # el menos extremo de los dos
                if abs(a[2] - b[2]) > tol2 or any(beyond(p[2], edge) for p in pts[ai + 1:bi]):
                    continue
                mids = [p for p in opp if a[1] < p[1] < b[1]]
                if not mids:
                    continue
                neck = min(mids, key=lambda p: p[2]) if tops else max(mids, key=lambda p: p[2])
                if abs(edge - neck[2]) <= 2 * tol:
                    continue                                    # muy poco profundo: no es una figura
                return a, b, neck
        return None

    found = find_double(highs, lows, True)
    if found:
        a, b, nk = found
        if still_valid(b, "bajista", max(a[2], b[2]), lambda j: nk[2]):
            neck, top = nk[2], (a[2] + b[2]) / 2
            target, broke = _medido(neck, neck, top, -1), px < neck
            done = target is not None and any(bars[j][3] <= target for j in range(b[1] + 1, len(bars)))   # ya llego al objetivo: terminada
            desc = None if done else (f"Dos máximos que rechazaron la misma zona ({_ap(a[2])} y {_ap(b[2])}). BTC perdió el cuello en {_ap(neck)}"
                    f"{_obj_txt(target, ': objetivo ')}." if broke
                    else f"Dos máximos que rechazaron la misma zona ({_ap(a[2])} y {_ap(b[2])}). Si BTC cierra debajo del cuello "
                         f"({_ap(neck)}), se confirma{_obj_txt(target, ' y el objetivo es ')}.")
            if desc:
                return result("Doble techo", "bajista", [flat_line(nk, "Cuello")],
                              [point(a, "Techo 1"), point(b, "Techo 2")], target, desc, broke)
    found = find_double(lows, highs, False)
    if found:
        a, b, nk = found
        if still_valid(b, "alcista", min(a[2], b[2]), lambda j: nk[2]):
            neck, bot = nk[2], (a[2] + b[2]) / 2
            target, broke = _medido(neck, neck, bot, 1), px > neck
            done = target is not None and any(bars[j][2] >= target for j in range(b[1] + 1, len(bars)))
            desc = None if done else (f"Dos mínimos que defendieron la misma zona ({_ap(a[2])} y {_ap(b[2])}). BTC superó el cuello en {_ap(neck)}"
                    f"{_obj_txt(target, ': objetivo ')}." if broke
                    else f"Dos mínimos que defendieron la misma zona ({_ap(a[2])} y {_ap(b[2])}). Si BTC cierra arriba del cuello "
                         f"({_ap(neck)}), se confirma{_obj_txt(target, ' y el objetivo es ')}.")
            if desc:
                return result("Doble piso", "alcista", [flat_line(nk, "Cuello")],
                              [point(a, "Piso 1"), point(b, "Piso 2")], target, desc, broke)
    return None


def _triple(bars, highs, lows, i_last, tol, tol2, still_valid, result, flat_line, point, px):
    """Triple techo o triple piso vigente (o None). Igual que _triple en indicadores.js."""
    def find(pts, opp, tops):
        beyond = (lambda x, y: x > y) if tops else (lambda x, y: x < y)
        for ci in range(len(pts) - 1, max(-1, len(pts) - 4), -1):
            c = pts[ci]
            if c[1] < i_last - 80 or any(beyond(p[2], c[2]) for p in pts[ci + 1:]):
                continue
            for bi in range(ci - 1, max(-1, ci - 4), -1):
                b = pts[bi]
                for ai in range(bi - 1, max(-1, bi - 4), -1):
                    a = pts[ai]
                    trio = (a[2], b[2], c[2])
                    if max(trio) - min(trio) > tol2:
                        continue
                    edge = min(trio) if tops else max(trio)       # el menos extremo de los tres
                    if any(beyond(pts[j][2], edge) for j in range(ai + 1, ci) if j != bi):
                        continue                                  # en el medio hubo otro extremo mayor
                    m1 = [p for p in opp if a[1] < p[1] < b[1]]
                    m2 = [p for p in opp if b[1] < p[1] < c[1]]
                    if not m1 or not m2:
                        continue
                    if tops:
                        v1, v2 = min(p[2] for p in m1), min(p[2] for p in m2)
                        neck = min(m1 + m2, key=lambda p: p[2])
                        flojo = max(v1, v2)
                    else:
                        v1, v2 = max(p[2] for p in m1), max(p[2] for p in m2)
                        neck = max(m1 + m2, key=lambda p: p[2])
                        flojo = min(v1, v2)
                    depth = abs(edge - neck[2])
                    if depth <= 2 * tol or abs(edge - flojo) < 0.4 * depth:
                        continue                                  # poco profundo, o un valle casi sin bajar
                    return a, b, c, neck
        return None

    found = find(highs, lows, True)
    if found:
        a, b, c, nk = found
        if still_valid(c, "bajista", max(a[2], b[2], c[2]), lambda j: nk[2]):
            neck, top = nk[2], (a[2] + b[2] + c[2]) / 3
            target, broke = _medido(neck, neck, top, -1), px < neck
            if target is None or not any(bars[j][3] <= target for j in range(c[1] + 1, len(bars))):
                zona = f"{_ap(a[2])}, {_ap(b[2])} y {_ap(c[2])}"
                desc = (f"Tres máximos que rechazaron la misma zona ({zona}). BTC perdió el cuello en {_ap(neck)}{_obj_txt(target, ': objetivo ')}."
                        if broke else f"Tres máximos que rechazaron la misma zona ({zona}). Si BTC cierra debajo del cuello ({_ap(neck)}), "
                                      f"se confirma{_obj_txt(target, ' y el objetivo es ')}.")
                return result("Triple techo", "bajista", [flat_line(nk, "Cuello")],
                              [point(a, "Techo 1"), point(b, "Techo 2"), point(c, "Techo 3")], target, desc, broke)
    found = find(lows, highs, False)
    if found:
        a, b, c, nk = found
        if still_valid(c, "alcista", min(a[2], b[2], c[2]), lambda j: nk[2]):
            neck, bot = nk[2], (a[2] + b[2] + c[2]) / 3
            target, broke = _medido(neck, neck, bot, 1), px > neck
            if target is None or not any(bars[j][2] >= target for j in range(c[1] + 1, len(bars))):
                zona = f"{_ap(a[2])}, {_ap(b[2])} y {_ap(c[2])}"
                desc = (f"Tres mínimos que defendieron la misma zona ({zona}). BTC superó el cuello en {_ap(neck)}{_obj_txt(target, ': objetivo ')}."
                        if broke else f"Tres mínimos que defendieron la misma zona ({zona}). Si BTC cierra arriba del cuello ({_ap(neck)}), "
                                      f"se confirma{_obj_txt(target, ' y el objetivo es ')}.")
                return result("Triple piso", "alcista", [flat_line(nk, "Cuello")],
                              [point(a, "Piso 1"), point(b, "Piso 2"), point(c, "Piso 3")], target, desc, broke)
    return None


def _hch_bien(bars, q, top):
    """Que un hombro-cabeza-hombro tenga forma de verdad: hombros bien por encima del cuello (no rozandolo), un
    cuello sin demasiada inclinacion, hombros parecidos en duracion y una tendencia previa que llego desde el otro
    lado del cuello (es una figura de giro: sin tendencia antes, no hay nada que girar)."""
    k = [p[2] for p in q]
    neck_in = max(k[1], k[3]) if top else min(k[1], k[3])         # el punto del cuello mas cercano a la cabeza
    head = (k[2] - neck_in) if top else (neck_in - k[2])
    if head <= 0:
        return False
    shoulder = (min(k[0], k[4]) - neck_in) if top else (neck_in - max(k[0], k[4]))
    if shoulder < 0.35 * head or abs(k[1] - k[3]) > 0.6 * head:
        return False
    dl, dr = q[2][1] - q[0][1], q[4][1] - q[2][1]
    if dl <= 0 or dr <= 0 or dl > 2.5 * dr or dr > 2.5 * dl:
        return False
    seg = bars[max(0, q[0][1] - (q[4][1] - q[0][1])):q[0][1]]
    if not seg:
        return False
    neck_out = min(k[1], k[3]) if top else max(k[1], k[3])
    return min(b[3] for b in seg) < neck_out if top else max(b[2] for b in seg) > neck_out


def _envolvente(pts, top, tol, t, min_span=0):
    """Recta por dos giros que deja a todos los demas del lado de adentro (o tocandola): (linea, toques) o None.

    Los dos giros que la definen tienen que estar separados al menos min_span (una recta por dos giros pegados
    tiene una inclinacion casi arbitraria). Gana la que mas giros toca; a igualdad, la mas reciente."""
    best = None
    for bi in range(len(pts) - 1, 0, -1):
        for ai in range(bi - 1, -1, -1):
            a, b = pts[ai], pts[bi]
            if t(b[1]) - t(a[1]) < min_span:
                continue
            m = (b[2] - a[2]) / ((t(b[1]) - t(a[1])) or 1)
            at = lambda q: a[2] + m * (t(q[1]) - t(a[1]))
            if any((q[2] > at(q) + tol) if top else (q[2] < at(q) - tol) for q in pts):
                continue
            touches = sum(1 for q in pts if abs(q[2] - at(q)) <= tol)
            if best is None or touches > best[1]:
                best = ((t(a[1]), a[2], m), touches)
    return best


def figura_lineas(bars, P, atr_last):
    """Triangulos, cunas, canales y rangos: solo si el precio de verdad respeto las dos lineas.

    Cada linea toca al menos dos giros y entre las dos suman cinco toques o mas; las velas cerraron adentro desde
    el primer giro hasta el ultimo; la figura dura al menos 15 velas y, si ya rompio, la ruptura es reciente.
    """
    i_last, px = len(bars) - 1, bars[-1][4]
    t = lambda k: bars[k][0]
    tol = 0.8 * atr_last
    val = lambda ln, k: ln[1] + ln[2] * (t(k) - ln[0])
    for n in (8, 7, 6, 5):                  # mas giros = figura mas confiable
        if len(P) < n:
            continue
        W = P[-n:]
        hs, ls_ = [q for q in W if q[0] == "alto"], [q for q in W if q[0] == "bajo"]
        if len(hs) < 2 or len(ls_) < 2:
            continue
        s0, s1 = W[0][1], W[-1][1]
        if i_last - s0 < 15 or s1 - s0 < 10:
            continue
        min_span = 0.35 * (t(s1) - t(s0))         # cada linea se apoya en giros que cubren buena parte de la figura
        eu, el = _envolvente(hs, True, tol, t, min_span), _envolvente(ls_, False, tol, t, min_span)
        if eu is None or el is None or eu[1] < 2 or el[1] < 2 or eu[1] + el[1] < 5:
            continue
        up_l, lo_l = eu[0] + ("Techo",), el[0] + ("Piso",)
        if any(bars[k][4] > val(up_l, k) + tol or bars[k][4] < val(lo_l, k) - tol for k in range(s0, s1 + 1)):
            continue                        # el precio no respeto las lineas: no es una figura
        up0, lo0, up_now, lo_now = val(up_l, s0), val(lo_l, s0), val(up_l, i_last), val(lo_l, i_last)
        if not (up0 > 0 and lo0 > 0 and up_now > 0 and lo_now > 0):
            continue                        # una linea que llega a precio <= 0 no es una figura
        w0, w1 = up0 - lo0, up_now - lo_now
        if w0 <= 2 * tol or w1 <= tol:
            continue                        # muy angosta, o las lineas ya se cruzaron
        span = t(i_last) - t(s0)
        ru, rl = up_l[2] * span, lo_l[2] * span          # cuanto subio o bajo cada linea en toda la figura
        flat = max(tol, 0.15 * w0)
        fu, fl = abs(ru) < flat, abs(rl) < flat
        conv, par = w1 < 0.8 * w0, abs(w1 - w0) <= 0.25 * w0
        if fu and fl and par:
            name, bias = "Rango lateral", "neutral"
        elif fu and not fl and rl > 0 and conv:
            name, bias = "Triángulo ascendente", "alcista"
        elif fl and not fu and ru < 0 and conv:
            name, bias = "Triángulo descendente", "bajista"
        elif not fu and not fl and ru < 0 < rl and conv:
            name, bias = "Triángulo simétrico", "neutral"
        elif not fu and not fl and ru > 0 and rl > 0 and conv:
            name, bias = "Cuña ascendente", "bajista"
        elif not fu and not fl and ru < 0 and rl < 0 and conv:
            name, bias = "Cuña descendente", "alcista"
        elif not fu and not fl and ru > 0 and rl > 0 and par:
            name, bias = "Canal alcista", "alcista"
        elif not fu and not fl and ru < 0 and rl < 0 and par:
            name, bias = "Canal bajista", "bajista"
        else:
            continue                        # lineas que no forman ninguna figura clasica
        u_now, l_now = val(up_l, i_last), val(lo_l, i_last)
        # movimiento medido en porcentaje (escala logaritmica): el cociente techo/piso al inicio (o el mayor, en canales y rangos)
        q0, q_now = up0 / lo0, up_now / lo_now
        ratio = max(q0, q_now) if name.startswith("Canal") or name == "Rango lateral" else q0
        t_up, t_dn = _medido(u_now, ratio, 1, 1), _medido(l_now, 1, ratio, -1)
        art = "una" if name.startswith("Cuña") else "un"
        touches = f" ({eu[1]} toques arriba y {el[1]} abajo)"
        # Tras una ruptura clara, un cierre de vuelta dentro invalida esta geometría.
        salida = 0
        fallida = False
        for j in range(s1 + 1, i_last + 1):
            x = bars[j][4]
            u, d = val(up_l, j), val(lo_l, j)
            if (salida == 1 and x <= u) or (salida == -1 and x >= d):
                fallida = True
                break
            if not salida:
                salida = 1 if x > u + tol else -1 if x < d - tol else 0
        if fallida or (salida and l_now - tol <= px <= u_now + tol):
            continue
        recent = range(max(s1, i_last - 20), i_last)
        if px > u_now + tol:
            if not any(bars[k][4] <= val(up_l, k) for k in recent):
                return None                 # la ruptura fue hace mucho: la figura ya no esta vigente
            target = t_up
            return _figura(f"Ruptura alcista de {name.lower()}", "alcista", [up_l, lo_l], [], target,
                           f"BTC rompió hacia arriba el techo de {art} {name.lower()}{touches} en {_ap(u_now)}"
                           f"{_obj_txt(target, ': el objetivo de la ruptura es ')}.", True)
        if px < l_now - tol:
            if not any(bars[k][4] >= val(lo_l, k) for k in recent):
                return None
            target = t_dn
            return _figura(f"Ruptura bajista de {name.lower()}", "bajista", [up_l, lo_l], [], target,
                           f"BTC rompió hacia abajo el piso de {art} {name.lower()}{touches} en {_ap(l_now)}"
                           f"{_obj_txt(target, ': el objetivo de la ruptura es ')}.", True)
        target = t_up if bias == "alcista" else t_dn if bias == "bajista" else None
        if bias == "alcista":
            side = (f"suele romper hacia arriba; si supera {_ap(u_now)}{_obj_txt(target, ', el objetivo es ')}" if _obj_ok(target)
                    else "suele romper hacia arriba")
        elif bias == "bajista":
            side = (f"suele romper hacia abajo; si pierde {_ap(l_now)}{_obj_txt(target, ', el objetivo es ')}" if _obj_ok(target)
                    else "suele romper hacia abajo")
        else:
            side = "puede romper para cualquier lado: la dirección la da la ruptura"
        return _figura(name, bias, [up_l, lo_l], [], target,
                       f"BTC se mueve entre un piso en {_ap(l_now)} y un techo en {_ap(u_now)}{touches}; {side}.", False)
    return None


def _figura(name, bias, lines, points, target, desc, broke):
    return {"nombre": name, "sesgo": bias, "estado": "confirmado" if broke else "en formación",
            "objetivo": round(target, 1) if _obj_ok(target) else None, "descripcion": desc,
            "lineas": lines, "puntos": points}


def wyckoff(bars, pivots, atr_last):
    """Acumulacion o distribucion de Wyckoff, solo con sus eventos principales a la vista. Un dict o None.

    Acumulacion: una caida que termina en un climax de venta (SC, con volumen alto), el rebote automatico (AR)
    marca el techo del rango, una prueba del piso (ST) y un spring: perfora el piso y vuelve adentro enseguida.
    Si despues cierra arriba del techo, es la senal de fuerza (SOS). Distribucion: lo mismo al reves (BC, AR, ST,
    UTAD y SOW). Sin climax, prueba y spring/UTAD no se marca nada.
    """
    P = pivots[:-1]
    n_bars, i_last, px = len(bars), len(bars) - 1, bars[-1][4]
    tol = 0.8 * atr_last
    t = lambda k: bars[k][0]
    vol = [b[5] for b in bars]
    for m in range(min(10, len(P)), 3, -1):
        W = P[-m:]
        acc = W[0][0] == "bajo"             # empieza en un minimo: acumulacion; en un maximo: distribucion
        sc, ar_ = W[0], W[1]
        k0 = sc[1]
        if i_last - k0 < 20 or i_last - k0 > 400 or k0 < 60:
            continue
        lo, hi = (sc[2], ar_[2]) if acc else (ar_[2], sc[2])
        height = hi - lo
        if height < 3 * atr_last:
            continue
        # venia de una tendencia: el precio cayo (o subio) bastante hasta el climax
        prev = bars[k0 - 60:k0]
        if acc and max(b[2] for b in prev) < hi + 0.5 * height:
            continue
        if not acc and min(b[3] for b in prev) > lo - 0.5 * height:
            continue
        # climax con volumen: la vela del giro o una vecina con 1,5 veces el volumen promedio de antes
        avg = sum(vol[k0 - 50:k0]) / 50
        if max(vol[max(0, k0 - 1):k0 + 2]) < 1.5 * avg:
            continue
        edge = lo if acc else hi                 # el lado que se prueba (piso en acumulacion, techo en distribucion)
        other = hi if acc else lo
        sign = 1 if acc else -1
        # el rango termina cuando una vela cierra del otro lado (la salida); lo de despues ya no es el rango
        brk = next((k for k in range(ar_[1] + 1, n_bars) if sign * (bars[k][4] - other) > 0), None)
        rest = [q for q in W[2:] if brk is None or q[1] < brk]
        same = [q for q in rest if q[0] == W[0][0]]
        opp = [q for q in rest if q[0] != W[0][0]]
        # el rango se respeta: los giros del otro lado no se escapan y los del mismo lado no se van lejos
        if any((q[2] > other + tol) if acc else (q[2] < other - tol) for q in opp):
            continue
        if any((q[2] < edge - 0.35 * height) if acc else (q[2] > edge + 0.35 * height) for q in same):
            continue
        st = next((q for q in same if abs(q[2] - edge) <= max(tol, 0.25 * height)), None)
        spring = None
        for q in same:
            if sign * (edge - q[2]) > 0.1 * tol and (st is None or q[1] > st[1] or q is st):
                back = range(q[1] + 1, min(n_bars, q[1] + 4))
                if any(sign * (bars[k][4] - edge) > 0 for k in back):    # perforo y volvio adentro enseguida
                    spring = q
        if st is None or spring is None or (spring is st and len(same) < 2):
            continue
        if sign * (edge - px) > 0.35 * height + tol:
            return None                          # perdio el spring (o el UTAD): el esquema fallo
        sos = brk
        target = _medido(other, hi if acc else lo, lo if acc else hi, 1 if acc else -1)   # movimiento medido en porcentaje
        if sos is not None and target is not None and any(sign * ((bars[k][2] if acc else bars[k][3]) - target) >= 0 for k in range(sos, n_bars)):
            return None                          # ya llego al objetivo: el esquema termino
        nm = ("SC", "AR", "ST", "Spring", "SOS") if acc else ("BC", "AR", "ST", "UTAD", "SOW")
        points = [(t(sc[1]), sc[2], nm[0]), (t(ar_[1]), ar_[2], nm[1])]
        if st is not spring:
            points.append((t(st[1]), st[2], nm[2]))
        points.append((t(spring[1]), spring[2], nm[3]))
        lines = [(t(k0), lo, 0.0, "Piso del rango"), (t(k0), hi, 0.0, "Techo del rango")]
        name = "Acumulación de Wyckoff" if acc else "Distribución de Wyckoff"
        if sos is not None:
            points.append((t(sos), bars[sos][4], nm[4]))
            desc = (f"Rango después de una {'caída' if acc else 'suba'} con clímax de {'venta' if acc else 'compra'}, "
                    f"prueba y {nm[3].lower() if acc else nm[3]}; BTC ya {'superó el techo' if acc else 'perdió el piso'} "
                    f"({_ap(other)}): fase de {'suba' if acc else 'baja'}{_obj_txt(target, ', objetivo ')}.")
            return _figura(name, "alcista" if acc else "bajista", lines, points, target, desc, True)
        desc = (f"Rango entre {_ap(lo)} y {_ap(hi)} después de una {'caída' if acc else 'suba'} con clímax de "
                f"{'venta' if acc else 'compra'}. Ya hubo prueba y {nm[3].lower() if acc else nm[3]}: "
                f"{'si cierra arriba de ' if acc else 'si cierra debajo de '}{_ap(other)}, se confirma{_obj_txt(target, ' y el objetivo es ')}.")
        return _figura(name, "alcista" if acc else "bajista", lines, points, target, desc, False)
    return None


def divergencias(bars, pivots=None, max_age=30, min_gap=6, lookback=60, left=4, right=2, win=2):
    """Divergencias clasicas en RSI y MACD, como las busca un trader.

    Bajista: el precio hace un maximo mas alto y el indicador uno mas bajo. Alcista: el precio hace un minimo mas
    bajo y el indicador uno mas alto. Los giros del precio son maximos (o minimos) locales: mas altos que las `left`
    velas anteriores y que las `right` siguientes (con cualquier tamano de movimiento). El giro mas reciente se
    compara con los anteriores (hasta `lookback` velas atras), empezando por el mas cercano. El valor del indicador
    es su propio extremo a +-`win` velas del giro (el pico del RSI no siempre cae en la misma vela que el del precio).
    Para que cuente: entre los dos giros el precio retrocedio al menos 0,8 ATR, el indicador difiere al menos 2 puntos
    (RSI) o 5% (MACD), y ningun valor intermedio del
    indicador cruza la linea que une sus dos puntos (divergencia limpia). `pivots` ya no se usa (compatibilidad).
    """
    h, l, c = [b[2] for b in bars], [b[3] for b in bars], [b[4] for b in bars]
    n, last = len(bars), len(bars) - 1
    atr_ = atr_w(h, l, c)
    series = (("RSI", rsi(c)), ("MACD", macd(c)[0]))
    out = []
    for kind in ("alto", "bajo"):
        top = kind == "alto"
        src = h if top else l
        piv = []
        for i in range(left, n - right):
            lft = all(src[i] > src[j] if top else src[i] < src[j] for j in range(i - left, i))
            rgt = all(src[i] >= src[j] if top else src[i] <= src[j] for j in range(i + 1, i + right + 1))
            if lft and rgt:
                piv.append(i)
        if len(piv) < 2 or last - piv[-1] > max_age:
            continue
        b = piv[-1]
        a_atr = atr_[b] or (h[b] - l[b])
        for name, ser in series:
            def ext(k):
                vals = [(ser[j], j) for j in range(max(0, k - win), min(n, k + win + 1)) if ser[j] is not None]
                if not vals:
                    return None
                # a igualdad de valor gana la vela mas nueva (igual que en JS)
                return max(vals) if top else min(vals, key=lambda t: (t[0], -t[1]))
            eb = ext(b)
            if eb is None:
                continue
            vb, jb = eb
            for a in reversed(piv[:-1]):
                if b - a < min_gap:
                    continue
                if b - a > lookback:
                    break
                if not (src[b] > src[a] if top else src[b] < src[a]):
                    continue
                ea = ext(a)
                if ea is None:
                    continue
                va, ja = ea
                thr = 2.0 if name == "RSI" else 0.05 * max(abs(va), abs(vb))
                if not (vb < va - thr if top else vb > va + thr) or jb <= ja:
                    continue
                # entre los dos giros el precio tuvo que retroceder: si no, es un solo tramo
                pull = min(l[a:b + 1]) if top else max(h[a:b + 1])
                edge = min(src[a], src[b]) if top else max(src[a], src[b])
                if (edge - pull if top else pull - edge) < 0.8 * a_atr:
                    continue
                # ningun valor intermedio del indicador cruza la linea entre sus dos puntos
                tol = thr * 0.5
                clean = True
                for k in range(ja + 1, jb):
                    v = ser[k]
                    if v is None:
                        continue
                    line = va + (vb - va) * (k - ja) / (jb - ja)
                    if (v > line + tol) if top else (v < line - tol):
                        clean = False
                        break
                if not clean:
                    continue
                out.append({"indicador": name, "tipo": "bajista" if top else "alcista", "t1": bars[a][0], "p1": src[a],
                            "t2": bars[b][0], "p2": src[b], "v1": round(va, 2), "v2": round(vb, 2),
                            "ti1": bars[ja][0], "ti2": bars[jb][0]})
                break
    return out


def pivotes(prev_day):
    """Pivotes clasicos a partir de la vela diaria anterior [ts, o, h, l, c, v]."""
    _, _, h, l, c, _ = prev_day
    p = (h + l + c) / 3
    return {"P": p, "R1": 2 * p - l, "S1": 2 * p - h, "R2": p + (h - l), "S2": p - (h - l),
            "R3": h + 2 * (p - l), "S3": l - 2 * (h - p)}


def perfil_volumen(velas, n=48):
    """Perfil de volumen de las velas [t, o, h, l, c, v]: n franjas de precio entre el minimo y el maximo, con el volumen de
    cada vela repartido parejo entre las franjas que toca. POC = centro de la franja con mas volumen; VAH y VAL = bordes de la
    zona que junta el 70% del volumen (se abre desde el POC hacia el lado con mas volumen). Igual que perfilVol de la pagina
    y perfilVolumen de indicadores.js. {"poc", "vah", "val"} o None si hay menos de 5 velas con volumen o no hay rango."""
    bs = [b for b in velas if b[5] > 0 and b[2] >= b[3]]
    if len(bs) < 5:
        return None
    lo, hi = min(b[3] for b in bs), max(b[2] for b in bs)
    if not hi > lo:
        return None
    paso, vol = (hi - lo) / n, [0.0] * n
    for b in bs:
        k0 = max(0, min(n - 1, int((b[3] - lo) / paso)))
        k1 = max(0, min(n - 1, int((b[2] - lo) / paso)))
        parte = b[5] / (k1 - k0 + 1)
        for k in range(k0, k1 + 1):
            vol[k] += parte
    poc = 0
    for k in range(1, n):
        if vol[k] > vol[poc]:
            poc = k
    tot = 0.0
    for x in vol:                                   # suma en orden (igual que JS; sum() de Python compensa distinto)
        tot += x
    a = z = poc
    acc = vol[poc]
    while acc < tot * 0.7 and (a > 0 or z < n - 1):
        va = vol[a - 1] if a > 0 else -1
        vz = vol[z + 1] if z < n - 1 else -1
        if vz >= va:
            z += 1
            acc += vol[z]
        else:
            a -= 1
            acc += vol[a]
    return {"poc": lo + (poc + 0.5) * paso, "vah": lo + (z + 1) * paso, "val": lo + a * paso}


# ---------- conceptos ICT / SMC: order blocks, breakers, IFVG, barridas de liquidez y Power of Three ----------
ICT_NOMBRE = {"ob": "Order block", "breaker": "Breaker", "ifvg": "IFVG", "barrida": "Barrida de liquidez", "po3": "Power of Three"}


def ict(bars, atr, tf_min=60, horizon=6, lookback=1000, sigue=400):
    """Order blocks, breakers, IFVG (FVG dados vuelta), barridas de liquidez y Power of Three, con cuantas veces
    funciono cada tipo en esta misma historia: el cierre `horizon` velas despues quedo del lado esperado.
    Devuelve (zonas vivas y eventos recientes, estadistica {tipo: [casos, aciertos]}). Igual que ict() en indicadores.js.

      order block: la ultima vela en contra antes de un desplazamiento (el cierre se aleja 1,5 ATR de su extremo en 3
                   velas). Si el precio cierra del otro lado de la zona, se da vuelta: breaker (y vale para el otro lado).
      IFVG: un FVG que el precio atraveso con un cierre: queda como zona del lado contrario.
      barrida: la mecha pasa el maximo (o minimo) de las 20 velas anteriores y la vela cierra de vuelta adentro.
      Power of Three (hasta 1 h): despues de las 8 UTC el precio barrio un lado del rango de Asia (0-8 UTC) y cierra del
                   otro lado de la apertura del dia (manipulacion y reingreso)."""
    n = len(bars)
    o, h, l, c = [b[1] for b in bars], [b[2] for b in bars], [b[3] for b in bars], [b[4] for b in bars]
    start = max(25, n - lookback)
    stats = {}

    def medir(tipo, k, sube):
        if k + horizon < n:
            s = stats.setdefault(tipo, [0, 0])
            s[0] += 1
            if (c[k + horizon] > c[k]) if sube else (c[k + horizon] < c[k]):
                s[1] += 1

    zonas = []
    for k in range(start, n - 3):
        a = atr[k]
        if not a or a <= 0:
            continue
        if c[k] < o[k] and max(c[k + 1:k + 4]) - h[k] >= 1.5 * a:
            zonas.append({"tipo": "ob", "sesgo": "alcista", "k": k, "kd": k + 4, "bajo": l[k], "alto": h[k]})
        elif c[k] > o[k] and l[k] - min(c[k + 1:k + 4]) >= 1.5 * a:
            zonas.append({"tipo": "ob", "sesgo": "bajista", "k": k, "kd": k + 4, "bajo": l[k], "alto": h[k]})
    for k in range(start, n):
        if l[k] > h[k - 2]:
            zonas.append({"tipo": "fvg", "sesgo": "alcista", "k": k - 1, "kd": k + 1, "bajo": h[k - 2], "alto": l[k]})
        elif h[k] < l[k - 2]:
            zonas.append({"tipo": "fvg", "sesgo": "bajista", "k": k - 1, "kd": k + 1, "bajo": h[k], "alto": l[k - 2]})
    vivas = []
    for z in zonas:
        estado, sesgo, tocado, rompe_k, viva = z["tipo"], z["sesgo"], False, None, True
        fin = min(n, z["kd"] + sigue)
        for j in range(z["kd"], fin):
            rompe = c[j] < z["bajo"] if sesgo == "alcista" else c[j] > z["alto"]
            if rompe:
                if estado in ("ob", "fvg"):
                    estado = "breaker" if estado == "ob" else "ifvg"
                    sesgo = "bajista" if sesgo == "alcista" else "alcista"
                    tocado, rompe_k = False, j
                    continue
                viva = False
                break
            if not tocado and l[j] <= z["alto"] and h[j] >= z["bajo"]:
                tocado = True
                if estado != "fvg":
                    medir(estado, j, sesgo == "alcista")
        if viva and fin == n and estado != "fvg":
            vivas.append({"tipo": estado, "sesgo": sesgo, "t": bars[z["k"]][0], "t_rompe": bars[rompe_k][0] if rompe_k is not None else None,
                          "bajo": z["bajo"], "alto": z["alto"], "tocado": tocado})
    px = c[-1]
    out = []
    for tipo in ("ob", "breaker", "ifvg"):
        zs = sorted((z for z in vivas if z["tipo"] == tipo), key=lambda z: abs((z["alto"] + z["bajo"]) / 2 - px))
        out += zs[:3]
    # barridas de liquidez
    for k in range(start, n):
        hh, ll = max(h[k - 20:k]), min(l[k - 20:k])
        ev = None
        if h[k] > hh and c[k] < hh:
            ev = ("bajista", hh)
        elif l[k] < ll and c[k] > ll:
            ev = ("alcista", ll)
        if ev:
            medir("barrida", k, ev[0] == "alcista")
            if k >= n - 5:
                out.append({"tipo": "barrida", "sesgo": ev[0], "t": bars[k][0], "t_rompe": None, "bajo": ev[1], "alto": ev[1], "tocado": False})
    # Power of Three (hasta 1 h): por dia, la primera vela despues de las 8 UTC en que se cumple
    if tf_min <= 60:
        dias = {}
        for k in range(start, n):
            dias.setdefault(bars[k][0] // 86400000, []).append(k)
        ult = max(dias) if dias else None
        for d, ks in sorted(dias.items()):
            d0 = d * 86400000
            asia = [k for k in ks if bars[k][0] < d0 + 8 * 3600000]
            if len(asia) < 2 or bars[ks[0]][0] != d0:
                continue
            ah, al, ap_ = max(h[k] for k in asia), min(l[k] for k in asia), o[ks[0]]
            bajo_, alto_ = False, False
            for k in ks:
                if bars[k][0] < d0 + 8 * 3600000:
                    continue
                bajo_ = bajo_ or l[k] < al
                alto_ = alto_ or h[k] > ah
                lado = "alcista" if bajo_ and not alto_ and c[k] > ap_ else "bajista" if alto_ and not bajo_ and c[k] < ap_ else None
                if lado:
                    medir("po3", k, lado == "alcista")
                    if d == ult:
                        out.append({"tipo": "po3", "sesgo": lado, "t": bars[k][0], "t_rompe": None, "bajo": al, "alto": ah, "tocado": False})
                    break
    return out, stats


def hueco_cme(h1, now_ms):
    """El hueco del CME del ultimo fin de semana, si sigue abierto: {"precio": cierre del viernes, "hueco": %} o None.
    Los futuros de BTC del CME cierran el viernes y reabren el domingo; el precio de cripto se sigue moviendo y deja un
    hueco. Medido (medir_complementos.py, velas de 1 h 2021-2026, huecos de 0,5% o mas): se rellenan en 24 h el 43-51%
    de las veces, en 3 dias el 67-76% y en 7 dias el 73-87%; un movimiento igual en cualquier otro momento, 29-32%, 53%
    y 66-67%. No dice para donde cierra el precio (a 24 h, 46-49%): es un nivel que atrae, no una direccion.
    Referencias como en la medicion: la vela de 1 h que abre el viernes 21 UTC (de abril a octubre; 22 UTC el resto) y
    la que abre el domingo 22 / 23 UTC, 49 horas despues. Vale hasta 7 dias. Igual que huecoCme() en indicadores.js."""
    H = 3_600_000
    for i in range(len(h1) - 1, 48, -1):
        t = h1[i][0]
        if t + H > now_ms:
            continue                                   # vela en curso
        if now_ms - t > 7 * 24 * H:
            return None
        dia = (t // 86_400_000 + 4) % 7                # 0 = domingo (el 1/1/1970 fue jueves)
        hora = (t // H) % 24
        mes = _mes_utc(t)
        if dia == 0 and hora == (22 if 4 <= mes <= 10 else 23):
            if h1[i - 49][0] != t - 49 * H:
                return None
            ref = h1[i - 49][4]
            g = h1[i][4] / ref - 1
            if abs(g) < 0.005:
                return None
            for b in h1[i + 1:]:
                if (b[3] <= ref) if g > 0 else (b[2] >= ref):
                    return None
            return {"precio": ref, "hueco": round(g * 100, 2)}
    return None


def _mes_utc(t_ms):
    """Mes (1-12) de un instante en UTC, sin librerias (igual que getUTCMonth() + 1)."""
    z = t_ms // 86_400_000 + 719468
    era = z // 146097
    doe = z - era * 146097
    yoe = (doe - doe // 1460 + doe // 36524 - doe // 146096) // 365
    doy = doe - (365 * yoe + yoe // 4 - yoe // 100)
    mp = (5 * doy + 2) // 153
    return mp + 3 if mp < 10 else mp - 9

def flujo_senales(perp, spot, now_ms):
    """Senales del flujo de compras con las velas de 1 hora cerradas [t, o, h, l, c, v, volumen comprador] de perpetuos
    y de spot (Binance). Medido (medir_flujo.py, BTC 2021-2026, en los dos tramos):
      divergencia de CVD: el precio hace maximo (minimo) de 24 h y el CVD de los perpetuos no. Bajista: la hora
                          siguiente bajo 56-57% de las veces; alcista: las 4 h siguientes subieron 57-60%.
      absorcion en spot: en 24 h el precio cayo mas de 1% y en spot se compro mas de lo que se vendio (o al reves):
                          las 4 h siguientes fueron para el lado del spot 53-60% de las veces.
    Solo con la ultima vela cerrada (la de la hora que acaba de terminar). Igual que flujoSenales() en indicadores.js."""
    hora = 3600000
    perp = [b for b in (perp or []) if b[0] + hora <= now_ms]
    if len(perp) < 25 or now_ms - (perp[-1][0] + hora) >= hora:
        return None
    sp = {b[0]: b for b in (spot or [])}
    P = perp[-25:]
    c = [b[4] for b in P]
    dp = [2 * b[6] - b[5] for b in P]
    ds = [2 * sp[b[0]][6] - sp[b[0]][5] if b[0] in sp else 0.0 for b in P]
    cvd, acc = [], 0.0
    for x in dp[1:]:
        acc += x
        cvd.append(acc)
    ult = c[1:]
    div = "bajista" if c[-1] >= max(ult) and cvd[-1] < max(cvd) else "alcista" if c[-1] <= min(ult) and cvd[-1] > min(cvd) else None
    s24, ch = sum(ds[1:]), c[-1] / c[0] - 1
    con_spot = sum(1 for b in P[1:] if b[0] in sp) >= 20
    abs_ = None
    if con_spot:
        abs_ = "alcista" if ch < -0.01 and s24 > 0 else "bajista" if ch > 0.01 and s24 < 0 else None
    return {"t": P[-1][0], "cvd_div": div, "absorcion": abs_, "delta_perp_24h": round(sum(dp[1:]), 2),
            "delta_spot_24h": round(s24, 2) if con_spot else None, "cambio_24h": round(ch * 100, 2)}


def ict_descripcion(z, stats, horizon, plazo_txt):
    """El texto de cada concepto (igual que ictDescripcion en JS)."""
    s = stats.get(z["tipo"], [0, 0])
    medido = (f" Medido en esta temporalidad: el precio fue para ese lado {_ar(int(s[1] * 100 / s[0] + 0.5))}% de {s[0]} veces ({plazo_txt} después)."
              if s[0] else "")
    al = z["sesgo"] == "alcista"
    zona = f"entre {_ap(z['bajo'])} y {_ap(z['alto'])}"
    if z["tipo"] == "ob":
        txt = (f"{zona}: la última vela {'bajista antes de una suba' if al else 'alcista antes de una baja'} fuerte. "
               f"Si el precio vuelve ahí, suele {'rebotar' if al else 'frenar y bajar'}{' (ya la tocó una vez)' if z['tocado'] else ''}.")
    elif z["tipo"] == "breaker":
        txt = (f"{zona}: era un order block {'bajista' if al else 'alcista'} y el precio lo rompió; ahora suele hacer de "
               f"{'soporte' if al else 'resistencia'}.")
    elif z["tipo"] == "ifvg":
        txt = (f"{zona}: un hueco (FVG) que el precio atravesó con un cierre; ahora suele hacer de {'soporte' if al else 'resistencia'}.")
    elif z["tipo"] == "barrida":
        txt = (f"la mecha pasó {'el mínimo' if al else 'el máximo'} de las 20 velas anteriores ({_ap(z['bajo'])}) y cerró de vuelta adentro: "
               f"barrió los stops y suele ir para {'arriba' if al else 'abajo'}.")
    else:
        txt = (f"barrió {'el mínimo' if al else 'el máximo'} del rango de Asia ({_ap(z['bajo'])} a {_ap(z['alto'])}) y volvió "
               f"{'arriba' if al else 'abajo'} de la apertura del día: manipulación y reingreso, suele seguir {'subiendo' if al else 'bajando'}.")
    return txt + medido
