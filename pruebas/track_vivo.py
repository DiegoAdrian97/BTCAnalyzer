"""Prueba sin red de lo que se mide en vivo y de como lo usa el analisis (datos inventados):
  1) medir_vivo.por_horizonte: el agrupado por horizonte (minutos = tf x h) con los mismos registros crudos.
  2) la eleccion del factor del rango (combinacion o, si le faltan casos, su horizonte), la cobertura mostrada y la
     ventaja medida en vivo (sin_ventaja): Python y JavaScript tienen que dar lo mismo (info_vivo / infoVivo, vivo_fila / vivoFila).
  3) medir_vivo.evaluar_toca: aciertos, Brier y calibracion de "toca arriba / abajo / primero".
  4) medir_central.escribir: estado "flojo" y las secciones nuevas de track.json.
python pruebas/track_vivo.py (necesita node; sale con error si algo no da lo esperado)."""
import json, os, subprocess, sys, tempfile
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
import analisis_btc as A  # noqa: E402
import medir_central as mc  # noqa: E402
import medir_vivo as mv  # noqa: E402

V, M, H, D = 300000, 60000, 3600000, 86400000
T0 = 1_700_000_000_000 // D * D + 40 * D
fallas = []


def chequear(nombre, real, esperado):
    if real != esperado:
        fallas.append(f"{nombre}: dio {real!r}, esperaba {esperado!r}")


# ---- 1) agrupado por horizonte -------------------------------------------------------------------------------------------
P = {t: 100.0 + ((t // V) % 7 - 3) for t in range(T0 - 35 * D, T0 + 8 * D, V)}        # cierre = 100 + (-3..3), periodo de 7 velas
AHORA = max(P) + V


def fila(tf, h, k, paso):
    return {"tf": tf, "t": T0 + k * paso, "h": h, "precio": 100.0, "sube": 50.0, "min": 95.0, "max": 105.0}


F = ([fila("15m", 16, k, 15 * M) for k in range(400)] + [fila("1h", 4, k, H) for k in range(100)]
     + [fila("30m", 8, k, 30 * M) for k in range(200)] + [fila("5m", 12, k, 5 * M) for k in range(50)])
g = mv.por_horizonte(F, P, AHORA)
chequear("(1) horizontes con 2+ combinaciones", sorted(g), ["240"])        # 5m|12 (60 min) esta solo: no hay agrupado
x = g.get("240", {})
chequear("(1) combos (del tf mas fino al mas grueso)", x.get("combos"), ["15m|16", "30m|8", "1h|4"])
chequear("(1) n (todas las filas crudas)", x.get("n"), 700)
chequear("(1) n_ef: origenes distintos (400) / 16, no la suma", x.get("n_ef"), 25.0)
chequear("(1) cobertura cruda", x.get("cobertura"), 100.0)
ds = [abs(P[r["t"] + r["h"] * mv.TF_MS[r["tf"]] - V] - 100.0) / 5 for r in F if r["h"] * mv.TF_MS[r["tf"]] == 4 * H]
f80, cob = mv.factor_80(ds)
chequear("(1) factor_80 y cobertura con factor", (x.get("factor_80"), x.get("cobertura_factor")), (f80, cob))
chequear("(1) pocos con n_ef < 100", x.get("pocos"), True)
chequear("(1) n_normal > 0", (x.get("n_normal") or 0) > 0, True)
chequear("(1) horizonte", x.get("horizonte"), "4 horas")
chequear("(1) sin filas", mv.por_horizonte([], P, AHORA), {})

# ---- 2) consumidores: Python = JavaScript --------------------------------------------------------------------------------
TRACK = {
    "rangos": [
        {"tf": "30m", "h": 8, "n_ef": 24.4, "pocos": True, "cobertura": 70.0, "factor_80": 1.3, "cobertura_factor": 79.5},
        {"tf": "15m", "h": 16, "n_ef": 98.2, "pocos": True, "cobertura": 71.5, "factor_80": 1.2, "cobertura_factor": 80.0},
        {"tf": "1h", "h": 4, "n_ef": 160.0, "cobertura": 77.0, "factor_80": 1.1, "cobertura_factor": 79.9},
        {"tf": "5m", "h": 12, "n_ef": 400.0, "cobertura": 75.0, "factor_80": 0.9, "cobertura_factor": 80.1},
        {"tf": "15m", "h": 4, "n_ef": 120.0, "cobertura": 74.0, "factor_80": 1.4, "cobertura_factor": 80.2},
        {"tf": "4h", "h": 3, "n_ef": 200.0, "cobertura": 80.5, "factor_80": None, "cobertura_factor": None},
        {"tf": "1d", "h": 3, "n_ef": 5.3, "pocos": True, "cobertura": 62.5, "factor_80": 1.6, "cobertura_factor": 80.0}],
    "probabilidades": [
        {"tf": "30m", "h": 8, "n_ef_normal": 20.0, "ventaja_normal": 1.0},
        {"tf": "1h", "h": 4, "n_ef_normal": 120.0, "ventaja_normal": 0.5},
        {"tf": "5m", "h": 12, "n_ef_normal": 400.0, "ventaja_normal": -0.3},
        {"tf": "15m", "h": 4, "n_ef_normal": 50.0, "ventaja_normal": -2.0},
        {"tf": "1d", "h": 3, "n_ef_normal": 3.0, "ventaja_normal": None},
        {"tf": "4h", "h": 3, "n_ef_normal": 100.0, "ventaja_normal": 0.0}],
    "por_horizonte": {
        "240": {"minutos": 240, "combos": ["30m|8", "15m|16", "1h|4"], "n_ef": 180.0, "cobertura": 71.0, "factor_80": 1.25,
                "cobertura_factor": 80.1, "n_ef_normal": 130.0, "ventaja_normal": -0.8},
        "60": {"minutos": 60, "combos": ["5m|12", "15m|4"], "n_ef": 155.0, "cobertura": 73.0, "factor_80": 1.15,
               "cobertura_factor": 79.8, "n_ef_normal": 60.0, "ventaja_normal": -5.0}}}
CASOS = [["30m", 8], ["15m", 16], ["1h", 4], ["5m", 12], ["15m", 4], ["4h", 3], ["1d", 3], ["2h", 2], ["1h", 1]]
TRACKS = {"completo": TRACK, "vacio": {}, "nulo": None, "basura": {"rangos": "x", "probabilidades": [1, None, {"tf": "1h"}], "por_horizonte": [1]},
          "sin_horizonte": {k: v for k, v in TRACK.items() if k != "por_horizonte"},
          "grupo_roto": {**TRACK, "por_horizonte": {"240": "x", "60": {"combos": [5, "ab", "1h|x"], "n_ef": "mucho"}}}}


def py():
    out = {}
    for nombre, tr in TRACKS.items():
        info = A.info_vivo(tr)
        out[nombre] = {"factores": sorted([tf, h, f] for (tf, h), f in A.factores_vivos(tr).items()),
                       "info": {f"{tf}|{h}": v for (tf, h), v in sorted(info.items())},
                       "filas": {f"{tf}|{h}|{ap}": list(A.vivo_fila(tf, h, ap, info)) for tf, h in CASOS for ap in (True, False)}}
    return out


JS = r"""
const A = require(process.argv[1] + '/JavascriptVersion/analisis.js');
const d = JSON.parse(require('fs').readFileSync(0, 'utf8')), out = {};
for (const [n, tr] of Object.entries(d.TRACKS)) {
  const info = A.infoVivo(tr), ks = Object.keys(info).sort();
  out[n] = { factores: Object.entries(A.factoresVivos(tr)).map(([k, f]) => { const [tf, h] = k.split('|'); return [tf, Number(h), f]; }).sort((a, b) => (a[0] + '|' + String(a[1]).padStart(5)).localeCompare(b[0] + '|' + String(b[1]).padStart(5))),
    info: Object.fromEntries(ks.map((k) => [k, info[k]])),
    filas: Object.fromEntries(d.CASOS.flatMap(([tf, h]) => [true, false].map((ap) => [`${tf}|${h}|${ap ? 'True' : 'False'}`, A.vivoFila(tf, h, ap, info)]))) };
}
console.log(JSON.stringify(out));
"""
p = py()
r = subprocess.run(["node", "-e", JS, RAIZ], input=json.dumps({"TRACKS": TRACKS, "CASOS": CASOS}), capture_output=True, text=True)
if r.returncode:
    raise SystemExit("node fallo:\n" + r.stderr[-2000:])
j = json.loads(r.stdout)
orden = lambda fs: sorted(fs, key=lambda f: (f[0], f[1]))
for nombre in TRACKS:
    chequear(f"(2) {nombre}: factores Python = JS", orden(p[nombre]["factores"]), orden(j[nombre]["factores"]))
    chequear(f"(2) {nombre}: info Python = JS", p[nombre]["info"], j[nombre]["info"])
    chequear(f"(2) {nombre}: filas Python = JS", json.loads(json.dumps(p[nombre]["filas"])), j[nombre]["filas"])

fv = {f"{tf}|{h}": f for tf, h, f in p["completo"]["factores"]}
chequear("(2b) factores", fv, {"30m|8": 1.25, "15m|16": 1.25, "1h|4": 1.1, "5m|12": 0.9, "15m|4": 1.15})     # la propia si llega a 150; si no, la del horizonte
fl = p["completo"]["filas"]
chequear("(2c) 30m|8 con ajuste: cobertura del horizonte", fl["30m|8|True"][0], {"cobertura_vivo": 80.1, "cobertura_n": 180.0, "ventaja_vivo": -0.8, "ventaja_vivo_n": 130.0})
chequear("(2c) 30m|8 sin ajuste: cobertura cruda propia", fl["30m|8|False"][0]["cobertura_vivo"], 70.0)
chequear("(2c) 1h|4 con ajuste: la propia", (fl["1h|4|True"][0]["cobertura_vivo"], fl["1h|4|True"][0]["cobertura_n"]), (79.9, 160.0))
chequear("(2c) 4h|3 sin factor: cruda aunque se pida con ajuste", (fl["4h|3|True"][0]["cobertura_vivo"], fl["4h|3|True"][0]["cobertura_n"]), (80.5, 200.0))
chequear("(2c) 1d|3: pocos casos, se muestra con su n", (fl["1d|3|False"][0]["cobertura_vivo"], fl["1d|3|False"][0]["cobertura_n"]), (62.5, 5.3))
chequear("(2c) combinacion desconocida: todo null", fl["2h|2|True"][0], {"cobertura_vivo": None, "cobertura_n": None, "ventaja_vivo": None, "ventaja_vivo_n": None})
chequear("(2c) 1d|3 sin ventaja medible", (fl["1d|3|True"][0]["ventaja_vivo"], fl["1d|3|True"][0]["ventaja_vivo_n"]), (None, None))
sv = {k.rsplit("|", 1)[0]: v[1] for k, v in fl.items() if k.endswith("|True")}
chequear("(2d) sin_ventaja", sv, {"30m|8": True, "15m|16": True, "1h|4": False, "5m|12": True, "15m|4": False, "4h|3": True, "1d|3": False, "2h|2": False, "1h|1": False})
chequear("(2d) 15m|4: poca muestra, ventaja visible pero no marca", (fl["15m|4|True"][0]["ventaja_vivo"], fl["15m|4|True"][0]["ventaja_vivo_n"]), (-2.0, 50.0))
chequear("(2d) 1h|4: su propia ventaja positiva manda sobre la del horizonte", fl["1h|4|True"][0]["ventaja_vivo"], 0.5)
for nombre in ("vacio", "nulo", "basura"):
    chequear(f"(2) {nombre}: sin factores", p[nombre]["factores"], [])
chequear("(2) sin_horizonte: solo la propia", sorted(f"{tf}|{h}" for tf, h, _ in p["sin_horizonte"]["factores"]), ["1h|4", "5m|12"])
fuente_py, fuente_js = open(os.path.join(RAIZ, "analisis_btc.py"), encoding="utf-8").read(), open(os.path.join(RAIZ, "JavascriptVersion", "analisis.js"), encoding="utf-8").read()
chequear("(2d) Python usa lo medido en vivo para sin_ventaja", "sin_ventaja = sin_ventaja or sin_vivo" in fuente_py, True)
chequear("(2d) JS usa lo medido en vivo para sin_ventaja", "sinVentaja = sinVentaja || sinVivo" in fuente_js, True)

# ---- 3) toca arriba / abajo / primero ------------------------------------------------------------------------------------
A_, B_ = 110.0, 90.0
K = {}


def ventana(t, cambios):
    """12 velas de 5 min desde t con (maximo 105, minimo 95), salvo las de `cambios` {indice: (max, min)}."""
    for i in range(12):
        K[t + i * V] = cambios.get(i, (105.0, 95.0))


def filat(t, ta, tb, pa):
    return {"tf": "5m", "t": t, "h": 12, "precio": 100.0, "sube": 50.0, "min": None, "max": None, "obj_a": A_, "obj_b": B_, "ta": ta, "tb": tb, "pa": pa}


t1, t2, t3, t4, t5, t6 = (T0 + k * H for k in range(6))
ventana(t1, {3: (111.0, 95.0)})                       # toca arriba
ventana(t2, {2: (105.0, 89.0), 5: (112.0, 95.0)})     # abajo y despues arriba
ventana(t3, {4: (111.0, 89.0)})                       # los dos en la misma vela
ventana(t4, {})                                       # ninguno
for i in range(11):                                   # a t5 le falta la ultima vela: se saltea
    K[t5 + i * V] = (105.0, 95.0)
ventana(t6, {})
FT = [filat(t1, 80, 20, 70), filat(t2, 60, 60, 40), filat(t3, 50, 50, 50), filat(t4, 10, 10, 50), filat(t5, 99, 99, 99),
      filat(t6, 99, 99, 99), {**filat(T0, 1, 1, 1), "obj_a": None}]
res = mv.evaluar_toca(FT, K, t6 + 12 * V - 1)         # t6 todavia no cerro: su ventana termina 1 ms despues de ahora
x = res.get("5m|12", {})
chequear("(3) combinaciones", list(res), ["5m|12"])
chequear("(3) n y n_ef", (x.get("n"), x.get("n_ef"), x.get("pocos")), (4, 0.3, True))
a, b, pr = x.get("arriba") or {}, x.get("abajo") or {}, x.get("primero") or {}
chequear("(3) arriba", {k: a.get(k) for k in ("n", "prob", "real", "brier", "brier_const", "ventaja", "acierto")},
         {"n": 4, "prob": 50.0, "real": 75.0, "brier": 0.115, "brier_const": 0.1875, "ventaja": 38.67, "acierto": 100.0})
chequear("(3) abajo", {k: b.get(k) for k in ("n", "prob", "real", "brier", "brier_const", "ventaja", "acierto")},
         {"n": 4, "prob": 35.0, "real": 50.0, "brier": 0.115, "brier_const": 0.25, "ventaja": 54.0, "acierto": 100.0})
chequear("(3) primero (sin toques no cuenta; empate = 0,5)", {k: pr.get(k) for k in ("n", "prob", "real", "brier", "ventaja", "acierto")},
         {"n": 3, "prob": 53.3, "real": 50.0, "brier": 0.0833, "ventaja": 66.67, "acierto": 100.0})
chequear("(3) calibracion de arriba por tramos", [(c["desde"], c["n"], c["prob"], c["real"]) for c in a.get("calibracion", [])],
         [(0, 1, 10.0, 0.0), (40, 1, 50.0, 100.0), (60, 1, 60.0, 100.0), (80, 1, 80.0, 100.0)])
chequear("(3) sin velas", mv.evaluar_toca(FT, {}, t6 + 12 * V), {})
csv = "t,h,precio,sube,min,max,mediana,obj_arriba,obj_abajo,toca_arriba,toca_abajo,primero_arriba\n1700000000000,12,100,50,95,105,100,110,90,31.5,28.0,55.5\n"
fl_ = mv.leer(csv, "5m")[0]
chequear("(3) leer: columnas de toca", (fl_["obj_a"], fl_["obj_b"], fl_["ta"], fl_["tb"], fl_["pa"]), (110.0, 90.0, 31.5, 28.0, 55.5))

# ---- 4) medir_central: estado "flojo" y secciones nuevas -----------------------------------------------------------------
sen = {("1 hora", "flojo"): [480, 1000], ("1 hora", "bien"): [550, 1000], ("1 hora", "poca"): [24, 50], ("1 hora", "deriva"): [400, 1000]}
with tempfile.TemporaryDirectory() as d:
    json.dump({"senales": {}}, open(os.path.join(d, "mediciones.json"), "w"))
    ruta = os.path.join(d, "track.json")
    mc.escribir(ruta, [{"t": T0, "plazo": "1 hora", "precio": 100.0, "dir": "sube", "pts": 4.0, "sen": {}, "t_real": None}], {}, sen, {}, {}, None,
                {"por_horizonte": g, "toca": res, "vacio": {}})
    out = json.load(open(ruta, encoding="utf-8"))
est = {x["clave"]: x["estado"] for x in out["senales"]}
chequear("(2e) estados", est, {"flojo": "flojo", "bien": "ok", "poca": "pocos", "deriva": "deriva"})
chequear("(4) track.json: por_horizonte y toca (y no las vacias)", ("por_horizonte" in out, "toca" in out, "vacio" in out), (True, True, False))
chequear("(4) por_horizonte ida y vuelta", out.get("por_horizonte"), json.loads(json.dumps(g)))

if fallas:
    print("FALLAS:", *fallas, sep="\n  ")
    sys.exit(1)
print("track_vivo: todo ok")
