"""Baja lo que necesita entrenar_fuerte.py: velas de 1 hora de BTCUSDT perpetuo de Binance desde 2021
(data.binance.vision, archivos publicos) y las horas de los datos de importancia alta de EE.UU. (TradingView).
Lo usa la tarea mensual de GitHub (.github/workflows/reentrenar.yml). Escribe velas_1h.json y eventos.json.
"""
import csv, io, json, time, urllib.request, zipfile
from datetime import date, datetime, timedelta, timezone

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"


def _zip(u):
    # Un archivo que falla no puede quedar como hueco callado: el job falla y no se sube nada.
    ultima = None
    for k in range(3):
        try:
            z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(u, timeout=60).read()))
            return [[int(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5])]
                    for r in csv.reader(io.TextIOWrapper(z.open(z.namelist()[0]))) if r[0].isdigit()]
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return []
            ultima = e
            time.sleep(5)
        except Exception as e:
            ultima = e
            time.sleep(5)
    raise RuntimeError(f"no pude bajar {u}: {ultima}")


def velas(sym="BTCUSDT"):
    base = "https://data.binance.vision/data/futures/um"
    rows, hoy = [], date.today()
    y, m = 2021, 1
    while (y, m) < (hoy.year, hoy.month):
        rows += _zip(f"{base}/monthly/klines/{sym}/1h/{sym}-1h-{y}-{m:02d}.zip")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    d = date(hoy.year, hoy.month, 1)
    while d < hoy:
        rows += _zip(f"{base}/daily/klines/{sym}/1h/{sym}-1h-{d}.zip")
        d += timedelta(days=1)
    rows = sorted({r[0]: r for r in rows}.values())
    ahora = time.time() * 1000
    rows = [r for r in rows if r[0] + 3600000 <= ahora]         # solo velas cerradas
    # Binance a veces tarda en publicar el archivo de algun dia reciente: si falta uno de los ultimos 15 dias, se corta
    # ahi (el mes siguiente ya va a estar)
    for i in range(1, len(rows)):
        if rows[i][0] - rows[i - 1][0] > 6 * 3600000 and rows[i][0] > ahora - 15 * 86400000:
            print(f"(falta el archivo de {datetime.fromtimestamp(rows[i - 1][0] / 1000 + 3600, timezone.utc):%Y-%m-%d}: corto ahí)")
            return rows[:i]
    return rows


def eventos():
    out, a = set(), datetime(2020, 12, 1, tzinfo=timezone.utc)
    fin = datetime.now(timezone.utc) + timedelta(days=8)
    while a < fin:
        b = min(fin, a + timedelta(days=30))
        u = ("https://economic-calendar.tradingview.com/events?from=" + a.strftime("%Y-%m-%dT%H:%M:%S.000Z") +
             "&to=" + b.strftime("%Y-%m-%dT%H:%M:%S.000Z") + "&countries=US")
        req = urllib.request.Request(u, headers={"User-Agent": UA, "Origin": "https://www.tradingview.com",
                                                 "Referer": "https://www.tradingview.com/"})
        for k in range(3):
            try:
                with urllib.request.urlopen(req, timeout=30) as r:
                    for e in json.loads(r.read().decode("utf-8", "replace")).get("result", []):
                        if e.get("importance") == 1 and e.get("date"):
                            out.add(int(datetime.fromisoformat(e["date"].replace("Z", "+00:00")).timestamp() * 1000))
                break
            except Exception:
                time.sleep(5)
        a = b
        time.sleep(1)
    return sorted(out)


def diario_largo():
    """BTC diario desde 2011 (Bitstamp, API publica): para el termometro de compra/venta (armar_termometro.py)."""
    out, start = {}, 1315000000
    while True:
        u = f"https://www.bitstamp.net/api/v2/ohlc/btcusd/?step=86400&limit=1000&start={start}"
        d = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60).read())["data"]["ohlc"]
        if not d:
            break
        for x in d:
            out[int(x["timestamp"])] = [int(x["timestamp"]) * 1000, float(x["open"]), float(x["high"]), float(x["low"]), float(x["close"]), float(x["volume"])]
        nxt = max(int(x["timestamp"]) for x in d) + 86400
        if nxt <= start or len(d) < 1000:
            break
        start = nxt
        time.sleep(1)
    return [out[k] for k in sorted(out)]


def alts_diario(monedas=("XRP", "SOL", "ZEC")):
    """Velas diarias de XRP, SOL y ZEC con toda su historia: Bitfinex (desde que cotiza) y Binance spot por encima.
    ZEC no tiene termometro, pero entra en el minimo probable a 6 meses (armar_termometro.piso_modelo)."""
    out = {}
    for m in monedas:
        d = {}
        try:   # Bitfinex: [t, o, c, h, l, v]
            u = f"https://api-pub.bitfinex.com/v2/candles/trade:1D:t{m}USD/hist?limit=10000&sort=1"
            for k in json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60).read()):
                d[k[0] // 86400000] = [k[0], k[1], k[3], k[4], k[2], k[5]]
        except Exception as e:
            print(f"(Bitfinex {m}: {type(e).__name__})")
        hoy = date.today()
        for y in range(2017, hoy.year + 1):
            for mo in range(1, 13):
                if (y, mo) >= (hoy.year, hoy.month):
                    break
                for r in _zip(f"https://data.binance.vision/data/spot/monthly/klines/{m}USDT/1d/{m}USDT-1d-{y}-{mo:02d}.zip"):
                    t = r[0] // 1000 if r[0] > 1e14 else r[0]      # desde 2025 los archivos vienen en microsegundos
                    d[t // 86400000] = [t] + r[1:]
        out[m] = [d[k] for k in sorted(d)]
        print(f"{m}: {len(out[m])} días")
    return out


def onchain():
    """MVRV, emision diaria en USD, capitalizacion y BTC en circulacion (CoinMetrics community, gratis) para el
    termometro (armar_termometro.py)."""
    out = {}
    # direcciones (Metcalfe), hashrate (hash ribbons) y stablecoins: zonas_ciclo.py
    for activo, met in (("btc", "CapMVRVCur"), ("btc", "IssTotUSD"), ("btc", "CapMrktCurUSD"), ("btc", "SplyCur"), ("btc", "AdrActCnt"),
                        ("btc", "HashRate"), ("usdt", "SplyCur"), ("usdc", "SplyCur")):
        rows, u = [], f"https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets={activo}&metrics={met}&frequency=1d&page_size=10000&start_time=2010-07-01"
        while u:
            j = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=90).read())
            rows += [[r["time"][:10], float(r[met])] for r in j.get("data", []) if r.get(met) not in (None, "")]
            u = j.get("next_page_url")
        out["cm_" + met if activo == "btc" else f"cm_{activo}_{met}"] = rows
        print(f"{met}: {len(rows)} días hasta {rows[-1][0] if rows else '-'}")
    return out


def onchain_extra():
    """Series de looknode (gratis, sin clave) y supply-profit de bitcoin-data para las zonas del ciclo (zonas_ciclo.py).
    Todo es opcional: lo que no baje se omite (devuelve solo lo bajado), nunca rompe la corrida semanal. Solo hasta ayer
    (se publica al dia siguiente). bitcoin-data limita a 10 pedidos por hora y 15 por dia: UN pedido por corrida."""
    out, ayer = {}, date.today() - timedelta(days=1)
    cab = {"User-Agent": UA, "Referer": "https://www.looknode.com/zh/chart/", "Accept": "application/json"}
    for id_, campo in (("CVDD", "v"), ("balancedPrice", "v"), ("rhodl", "v"), ("sthCostPriceV2", "v2"), ("ASOPR", "v"), ("realizedLos", "v")):
        try:
            j = json.loads(urllib.request.urlopen(urllib.request.Request(f"https://www.looknode.com/api/{id_}", headers=cab), timeout=90).read())
            if j.get("code") != 100:
                raise ValueError(f"code {j.get('code')}")
            rows = {}
            for r in j.get("data") or []:
                try:
                    t, v = float(r["t"]), r.get(campo)
                    d = datetime.fromtimestamp(t / 1000 if t > 1e11 else t, timezone.utc).date()
                    if v is not None and d <= ayer:
                        rows[d.isoformat()] = float(v)
                except (KeyError, TypeError, ValueError):
                    continue
            if len(rows) < 365:
                raise ValueError(f"solo {len(rows)} filas")
            out[f"lk_{id_}"] = sorted(rows.items())
            print(f"looknode {id_}: {len(rows)} días hasta {max(rows)}")
        except Exception as e:
            print(f"(looknode {id_}: {type(e).__name__}: {e})")
        time.sleep(1)
    try:
        txt = urllib.request.urlopen(urllib.request.Request("https://bitcoin-data.com/v1/supply-profit/csv", headers={"User-Agent": UA}), timeout=90).read().decode("utf-8", "replace")
        rows = {}
        for r in csv.reader(io.StringIO(txt)):     # d, unixTs, supplyProfitBtc
            try:
                if r[0][:4].isdigit() and date.fromisoformat(r[0][:10]) <= ayer:
                    rows[r[0][:10]] = float(r[2])
            except (IndexError, ValueError):
                continue
        if len(rows) < 365:
            raise ValueError(f"solo {len(rows)} filas (¿límite de pedidos?)")
        out["bg_supplyProfit"] = sorted(rows.items())
        print(f"supply-profit: {len(rows)} días hasta {max(rows)}")
    except Exception as e:
        print(f"(supply-profit: {type(e).__name__}: {e})")
    return out


if __name__ == "__main__":
    B, E = velas(), eventos()
    assert len(B) > 40000, f"pocas velas: {len(B)}"
    assert len(E) > 300, f"pocos eventos: {len(E)}"
    hueco = max(b[0] - a[0] for a, b in zip(B, B[1:]))
    assert hueco <= 6 * 3600000, f"hueco de {hueco / 3600000:.0f} h en las velas"
    json.dump(B, open("velas_1h.json", "w"), separators=(",", ":"))
    json.dump(E, open("eventos.json", "w"))
    L = diario_largo()
    assert len(L) > 5000, f"pocas velas diarias: {len(L)}"
    json.dump(L, open("btc_diario.json", "w"))
    fg = json.loads(urllib.request.urlopen(urllib.request.Request("https://api.alternative.me/fng/?limit=0&format=json",
                                                                  headers={"User-Agent": UA}), timeout=60).read())
    assert len(fg["data"]) > 2000, "historial del Fear & Greed Index incompleto"
    json.dump(fg, open("fng.json", "w"))
    json.dump(alts_diario(), open("alts_diario.json", "w"))
    oc = onchain()
    # los de BTC vienen desde 2010; las stablecoins, desde 2015 (USDT) y 2018 (USDC)
    assert all(len(v) > (2500 if k.startswith(("cm_usdt", "cm_usdc")) else 5000) for k, v in oc.items()), "datos on-chain incompletos"
    oc.update(onchain_extra())         # opcional: sin estas series, esas zonas no se muestran
    json.dump(oc, open("onchain.json", "w"))
    # las criptos con modelo propio de movimiento fuerte (entrenar_fuerte.py --moneda)
    for mon in ("SOL", "XRP", "ZEC"):
        A = velas(f"{mon}USDT")
        assert len(A) > 20000, f"pocas velas de {mon}: {len(A)}"
        json.dump(A, open(f"velas_1h_{mon}.json", "w"), separators=(",", ":"))
    print(f"velas {len(B)} hasta {datetime.fromtimestamp(B[-1][0] / 1000, timezone.utc)} · eventos {len(E)}")
