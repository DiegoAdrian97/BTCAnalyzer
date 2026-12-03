"""
Historial constante de predicciones (para "Reproducir" de la app): el servidor de Render analiza cada 20 s aunque nadie
tenga la app abierta, y cada prediccion nueva (una por vela cerrada, temporalidad y horizonte) se guarda aca.

Donde queda: en la rama `historial` de este repositorio (publica, como el resto del analisis; el plan de compras NO va
aca), un archivo por temporalidad y por dia (UTC):  historial/BTC/<tf>/<AAAA-MM-DD>.csv
  columnas: t, h, precio, sube, min, max, mediana, obj_arriba, obj_abajo, toca_arriba, toca_abajo, primero_arriba
  t = apertura de la vela siguiente a la prediccion (como el registro de la app); h = horizonte en velas.
La app los lee directo de raw.githubusercontent.com (sin claves) y los junta con lo que guardo el telefono.

Para escribir hace falta la variable HISTORIAL_GITHUB_TOKEN en Render: un token "fine-grained" de GitHub con permiso
Contents: Read and write SOLO sobre este repositorio. Sin el token, el historial se junta igual en memoria pero no se
sube (y se pierde al reiniciar). Se sube como mucho cada SUBIR_CADA segundos, en un solo commit (API de Git: arbol con
todos los archivos que cambiaron). La rama no la miran Render ni Vercel (vercel.json: deploymentEnabled) ni los
workflows (todos filtran main).
"""
import json
import os
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

REPO = os.environ.get("HISTORIAL_REPO", "DiegoAdrian97/BTCAnalyzer")
RAMA = "historial"
CARPETA = "historial/BTC"
SUBIR_CADA = 1800                     # s entre dos subidas (48 commits por dia en la rama, como mucho)
DIAS_EN_MEMORIA = 3
COLUMNAS = ["t", "h", "precio", "sube", "min", "max", "mediana", "obj_arriba", "obj_abajo", "toca_arriba", "toca_abajo",
            "primero_arriba", "fuerte", "prob_fuerte", "prob_normal", "umbral_fuerte",
            "toca_arriba_sin_vivo", "toca_abajo_sin_vivo", "primero_sin_vivo"]
# lo de cada prediccion que va despues del rango (las del movimiento fuerte: de la proxima hora, el mismo para todas las
# del mismo analisis; fuerte = alta / media / baja, umbral_fuerte = % de rango de la hora que cuenta como fuerte)
EXTRA = [("mediana", "m"), ("obj_arriba", "a"), ("obj_abajo", "b"), ("toca_arriba", "ta"), ("toca_abajo", "tb"),
         ("primero_arriba", "pa"), ("f", "f"), ("pf", "pf"), ("pn", "pn"), ("u", "u"),
         ("toca_arriba_sin_vivo", "ta0"), ("toca_abajo_sin_vivo", "tb0"), ("primero_sin_vivo", "pa0")]
# toca_arriba / toca_abajo / primero_arriba son lo MOSTRADO (con el ajuste en vivo, si hubo); las tres _sin_vivo son lo de antes del
# ajuste (o lo mismo si no hubo): medir_vivo mide estas. Van al final para no mover las columnas de antes (los CSV viejos no las tienen)

_datos = {}            # (tf, dia) -> {(t, h): fila (lista de textos)}
_sucios = set()        # (tf, dia) que cambiaron desde la ultima subida
_cargados = set()      # (tf, dia) que ya se trajeron de GitHub (para no pisar lo de antes de un reinicio)
_ultima_subida = 0.0
_lock = threading.Lock()
_aviso_sin_token = False


def _dia(t_ms):
    return datetime.fromtimestamp(t_ms / 1000, timezone.utc).strftime("%Y-%m-%d")


def _txt(x):
    if x is None:
        return ""
    if isinstance(x, float):
        return f"{x:.6g}" if abs(x) < 1e6 else f"{x:.2f}"
    return str(x)


def _token():
    return os.environ.get("HISTORIAL_GITHUB_TOKEN", "").strip()


def _api(metodo, ruta, cuerpo=None, crudo=False):
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}{ruta}", method=metodo,
                                 data=None if cuerpo is None else json.dumps(cuerpo).encode())
    req.add_header("Authorization", f"Bearer {_token()}")
    req.add_header("Accept", "application/vnd.github.raw" if crudo else "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    if cuerpo is not None:
        req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=20) as r:
        data = r.read()
    return data.decode() if crudo else json.loads(data or b"{}")


def _no_existe(e):
    """True si la lectura fallo porque el archivo todavia no existe (404); cualquier otra cosa es un fallo para reintentar."""
    return isinstance(e, urllib.error.HTTPError) and e.code == 404


def _ruta(tf, dia):
    return f"{CARPETA}/{tf}/{dia}.csv"


def _traer(tf, dia):
    """Lo que ya estaba subido de ese dia (despues de un reinicio de Render no se pierde lo de hoy)."""
    if (tf, dia) in _cargados:
        return
    _cargados.add((tf, dia))
    texto = None
    try:
        if _token():
            texto = _api("GET", f"/contents/{_ruta(tf, dia)}?ref={RAMA}", crudo=True)
        else:
            with urllib.request.urlopen(f"https://raw.githubusercontent.com/{REPO}/{RAMA}/{_ruta(tf, dia)}", timeout=15) as r:
                texto = r.read().decode()
    except Exception as e:
        if not _no_existe(e):
            _cargados.discard((tf, dia))         # sin red: se reintenta (y no se sube el dia hasta cargarlo)
        return                                   # todavia no existe: se arranca vacio
    filas = _datos.setdefault((tf, dia), {})
    for linea in texto.splitlines()[1:]:
        c = linea.split(",")
        if len(c) >= 6:
            filas.setdefault((c[0], c[1]), c)


def anotar(entries):
    """Las predicciones de un analisis: (t, tf, h, precio, % sube, min, max[, extras]). Guarda solo las nuevas."""
    if not entries:
        return
    with _lock:
        for e in entries:
            t, tf, h, p, pr, lo, hi = e[:7]
            x = e[7] if len(e) > 7 and isinstance(e[7], dict) else {}
            dia = _dia(t)
            _traer(tf, dia)
            filas = _datos.setdefault((tf, dia), {})
            clave = (str(int(t)), str(int(h)))
            if clave in filas:
                continue
            filas[clave] = [clave[0], clave[1], _txt(p), _txt(pr), _txt(lo), _txt(hi)] + [_txt(x.get(k)) for _, k in EXTRA]
            _sucios.add((tf, dia))
        # fuera de la memoria lo de hace mas de unos dias (ya quedo subido)
        hoy = time.time() * 1000
        for k in [k for k in _datos if k not in _sucios and (hoy - datetime.strptime(k[1], "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() * 1000) > DIAS_EN_MEMORIA * 864e5]:
            _datos.pop(k, None)
            _cargados.discard(k)
    subir_si_toca()


# ---------- libro de ordenes de BTC (para el mapa de calor del libro de la app) ----------
# Cada LIBRO_CADA s, lo que hay esperando en los libros de Binance y Bybit (perpetuos), sumado en escalones de precio
# (0,1% redondeado: 50 USD con BTC a 70.000) hasta 4% del precio. Se guardan los escalones con mas plata (los LIBRO_TOP
# mas grandes de cada lado, en miles de USD) en historial/BTC/libro/<dia>.csv:  t, medio, paso, niveles
# niveles = "k:miles;k:miles;..." con k = precio / paso (el precio del escalon es k * paso).
LIBRO_CADA = 300
LIBRO_TOP = 40
_libro = {}               # dia -> {t: linea}
_libro_ult = 0.0


def _paso(precio):
    """Un escalon 'redondo' cerca del 0,1% del precio (1, 2 o 5 por una potencia de 10)."""
    import math
    x = precio * 0.001
    e = 10 ** math.floor(math.log10(x))
    return next(m * e for m in (1, 2, 5, 10) if m * e >= x * 0.7)


def libro_niveles(libros, medio, paso, top=LIBRO_TOP, rango=0.04):
    """De [(bids, asks), ...] (precio, cantidad en BTC) a {k: miles de USD} con los `top` escalones mas cargados de cada lado."""
    lados = ({}, {})
    for bids, asks in libros:
        for n, filas in enumerate((bids, asks)):
            for p, q in filas:
                if abs(p / medio - 1) <= rango and q > 0:
                    k = int(round(p / paso))
                    lados[n][k] = lados[n].get(k, 0.0) + p * q
    out = {}
    for d in lados:
        for k, v in sorted(d.items(), key=lambda kv: -kv[1])[:top]:
            out[k] = out.get(k, 0) + round(v / 1000)        # cerca del precio, compras y ventas pueden caer en el mismo escalon
    return out


def _bajar_libros():
    import urllib.request
    get = lambda u: json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=10).read())
    out = []
    try:
        j = get("https://fapi.binance.com/fapi/v1/depth?symbol=BTCUSDT&limit=1000")
        out.append(([(float(p), float(q)) for p, q in j["bids"]], [(float(p), float(q)) for p, q in j["asks"]]))
    except Exception:
        pass
    try:
        j = get("https://api.bybit.com/v5/market/orderbook?category=linear&symbol=BTCUSDT&limit=500")["result"]
        out.append(([(float(p), float(q)) for p, q in j["b"]], [(float(p), float(q)) for p, q in j["a"]]))
    except Exception:
        pass
    return out


def anotar_libro(forzar=False):
    """Una foto del libro cada LIBRO_CADA s (el servidor lo llama en cada vuelta; casi siempre no hace nada)."""
    global _libro_ult
    ahora = time.time()
    if not forzar and ahora - _libro_ult < LIBRO_CADA:
        return
    _libro_ult = ahora
    libros = _bajar_libros()
    if not libros:
        return
    bids = [b[0][0][0] for b in libros if b[0]]
    asks = [b[1][0][0] for b in libros if b[1]]
    if not bids or not asks:
        return
    medio = (max(bids) + min(asks)) / 2
    paso = _paso(medio)
    niv = libro_niveles(libros, medio, paso)
    t = int(ahora // 60 * 60 * 1000)
    linea = f"{t},{_txt(medio)},{_txt(paso)}," + ";".join(f"{k}:{v}" for k, v in sorted(niv.items()) if v > 0)
    dia = _dia(t)
    with _lock:
        _traer_libro(dia)
        _libro.setdefault(dia, {})[str(t)] = linea
        _sucios.add(("libro", dia))
        for d in [d for d in _libro if d < _dia(t - DIAS_EN_MEMORIA * 864e5) and ("libro", d) not in _sucios]:
            _libro.pop(d, None)
    subir_si_toca()


def _traer_libro(dia):
    if ("libro", dia) in _cargados:
        return
    _cargados.add(("libro", dia))
    try:
        if _token():
            texto = _api("GET", f"/contents/{_ruta('libro', dia)}?ref={RAMA}", crudo=True)
        else:
            with urllib.request.urlopen(f"https://raw.githubusercontent.com/{REPO}/{RAMA}/{_ruta('libro', dia)}", timeout=15) as r:
                texto = r.read().decode()
    except Exception as e:
        if not _no_existe(e):
            _cargados.discard(("libro", dia))
        return
    filas = _libro.setdefault(dia, {})
    for linea in texto.splitlines()[1:]:
        if linea.count(",") >= 3:
            filas.setdefault(linea.split(",")[0], linea)


# ---------- la conclusion de cada hora (para medir con aciertos reales que señal funciona) ----------
# Una fila por hora y por plazo, con lo primero que dijo el analisis central despues de cerrar la hora:
# historial/BTC/central/<dia>.csv:  t, plazo, precio, direccion, puntos, a_favor, en_contra, fuerza, senales, t_real
# t = la hora redondeada (la clave); precio y t_real (ms) son del momento real del analisis (las filas viejas no tienen t_real).
# senales = "clave:puntos;clave:puntos;..." (puntos = lado x peso; la clave sale del texto de cada señal).
# Se registra lo CRUDO: la direccion antes de silenciar el plazo (direccion_cruda) y el peso de siempre de cada señal (5.º
# elemento del factor, si central() la apagó o la achicó por lo medido en vivo). Si se registrara lo que se ve, lo apagado
# dejaria de medirse (medir_central.py cuenta una señal solo si puntos != 0) y nunca podria volver a sumar.
# medir_central.py lo lee y dice cuanto acerto cada plazo y cada señal.
CENTRAL_COL = "t,plazo,precio,direccion,puntos,a_favor,en_contra,fuerza,senales,t_real"
_CLAVES = (("Casos parecidos", "casos"), ("Modelo estadístico", "modelo"), ("Indicadores", "indicadores"), ("Precio arriba de la banda", "bollinger"),
           ("Precio debajo de la banda", "bollinger"), ("Posible reversión", "rsi"), ("Posible rebote", "rsi"),
           ("RSI de", "rsi_sigue"), ("MACD de", "macd"), ("Divergencia de CVD", "cvd"), ("En spot se", "absorcion"),
           ("Barrida de liquidez", "barrida"), ("Elliott", "elliott"), ("Más liquidaciones", "liquidaciones"),
           ("Estado del ciclo:", "estado_ciclo"), ("Ciclo:", "ciclo"), ("Fed el ", "fed_esperada"), ("15 min, 1 hora y 4 horas", "coinciden"), ("Divergencia", "divergencia"),
           ("En el Fibonacci", "fibonacci"), ("Arriba de la media simple", "sma200"), ("Debajo de la media simple", "sma200"),
           ("Wyckoff", "wyckoff"), ("Open interest", "oi"), ("Long/short", "cuentas"), ("Ruptura", "patron"),
           ("SuperTrend", "supertrend"), ("Nube de Ichimoku", "ichimoku"), ("VWAP", "vwap"), ("OBV", "obv"),
           ("Chaikin", "chaikin"), ("Parabolic SAR", "sar"))
_central = {}             # dia -> {(t, plazo): linea}


def clave_senal(texto):
    for ini, k in _CLAVES:
        if texto.startswith(ini):
            return k
    return "patron" if " en " in texto and "→" in texto else "otra"


def anotar_central(rows, ahora_ms=None):
    """Guarda la conclusion de cada plazo una vez por hora (la primera despues del cierre de la hora)."""
    if not rows:
        return
    ahora_ms = ahora_ms or time.time() * 1000
    t = int(ahora_ms // 3_600_000 * 3_600_000)
    dia = _dia(t)
    precio = next((r.get("precio") for r in rows if r.get("tabla") == "resumen"), None)
    with _lock:
        _traer_central(dia)
        filas = _central.setdefault(dia, {})
        for c in rows:
            if c.get("tabla") != "central" or not c.get("plazo") or (str(t), c["plazo"]) in filas:
                continue
            sen = {}
            for f in c.get("factores") or []:
                if f[0] == "direccion":
                    k = clave_senal(f[3])
                    sen[k] = round(sen.get(k, 0) + f[1] * (f[4] if len(f) > 4 else f[2]), 2)
            filas[(str(t), c["plazo"])] = ",".join([str(t), c["plazo"], _txt(precio), c.get("direccion_cruda") or c.get("direccion") or "", _txt(c.get("direccion_puntos")),
                                                    _txt(c.get("a_favor")), _txt(c.get("en_contra")), c.get("fuerza") or "",
                                                    ";".join(f"{k}:{_txt(v)}" for k, v in sorted(sen.items())), str(int(ahora_ms))])
            _sucios.add(("central", dia))
        for d in [d for d in _central if d < _dia(t - DIAS_EN_MEMORIA * 864e5) and ("central", d) not in _sucios]:
            _central.pop(d, None)
    subir_si_toca()


def _traer_central(dia):
    if ("central", dia) in _cargados:
        return
    _cargados.add(("central", dia))
    try:
        if _token():
            texto = _api("GET", f"/contents/{_ruta('central', dia)}?ref={RAMA}", crudo=True)
        else:
            with urllib.request.urlopen(f"https://raw.githubusercontent.com/{REPO}/{RAMA}/{_ruta('central', dia)}", timeout=15) as r:
                texto = r.read().decode()
    except Exception as e:
        if not _no_existe(e):
            _cargados.discard(("central", dia))
        return
    filas = _central.setdefault(dia, {})
    for linea in texto.splitlines()[1:]:
        p = linea.split(",")
        if len(p) >= 9:
            filas.setdefault((p[0], p[1]), linea + "," * (len(p) < 10))      # filas viejas: sin t_real (queda vacio)


def _csv(tf, dia):
    if tf == "central":
        f = _central.get(dia, {})
        return CENTRAL_COL + "\n" + "".join(f[k] + "\n" for k in sorted(f, key=lambda k: (int(k[0]), k[1])))
    if tf == "libro":
        return "t,medio,paso,niveles\n" + "".join(_libro.get(dia, {})[k] + "\n" for k in sorted(_libro.get(dia, {}), key=int))
    filas = sorted(_datos.get((tf, dia), {}).values(), key=lambda c: (int(c[0]), int(c[1])))
    return ",".join(COLUMNAS) + "\n" + "".join(",".join(c) + "\n" for c in filas)


def subir_si_toca(forzar=False):
    global _ultima_subida, _aviso_sin_token
    if not _sucios or (not forzar and time.time() - _ultima_subida < SUBIR_CADA):
        return
    if not _token():
        if not _aviso_sin_token:
            print("Historial de predicciones: falta HISTORIAL_GITHUB_TOKEN en Render, se junta en memoria pero no se sube.")
            _aviso_sin_token = True
        return
    _ultima_subida = time.time()
    with _lock:
        for tf, dia in [k for k in _sucios if k not in _cargados]:       # un dia que no se pudo leer se reintenta antes de subir
            _traer_libro(dia) if tf == "libro" else _traer_central(dia) if tf == "central" else _traer(tf, dia)
        pendientes = {k for k in _sucios if k in _cargados}              # el resto sigue sucio: subirlo pisaria lo que hay en GitHub
        cambios = {_ruta(tf, dia): _csv(tf, dia) for tf, dia in pendientes}
        _sucios.difference_update(pendientes)
    if not cambios:
        return
    threading.Thread(target=_subir, args=(cambios, pendientes), daemon=True).start()


def _subir(cambios, pendientes):
    """Un commit con todos los archivos que cambiaron (si la rama no existe, se crea sin historia previa)."""
    try:
        arbol = [{"path": p, "mode": "100644", "type": "blob", "content": c} for p, c in sorted(cambios.items())]
        try:
            padre = _api("GET", f"/git/ref/heads/{RAMA}")["object"]["sha"]
            base = _api("GET", f"/git/commits/{padre}")["tree"]["sha"]
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            padre = base = None
        tree = _api("POST", "/git/trees", {"tree": arbol, **({"base_tree": base} if base else {})})["sha"]
        quien = {"name": "DiegoAdrian97", "email": "diegojadrian97@gmail.com"}
        commit = _api("POST", "/git/commits", {"message": f"historial: {len(cambios)} archivos", "tree": tree,
                                                "parents": [padre] if padre else [], "author": quien, "committer": quien})["sha"]
        if padre:
            _api("PATCH", f"/git/refs/heads/{RAMA}", {"sha": commit})
        else:
            _api("POST", "/git/refs", {"ref": f"refs/heads/{RAMA}", "sha": commit})
    except Exception as e:                    # se reintenta en la proxima vuelta, con todo lo que siga pendiente
        print(f"Historial de predicciones: no se pudo subir ({str(e)[:160]})")
        with _lock:
            _sucios.update(pendientes)
