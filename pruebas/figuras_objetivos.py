"""Objetivos de las figuras en escala logaritmica (movimiento medido en porcentaje): nunca negativos (indicadores.py y
indicadores.js, deben dar lo mismo). Caso del semanal: triangulo descendente con el techo inicial ~2 veces el piso.
python pruebas/figuras_objetivos.py"""
import json, os, subprocess, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
import indicadores as ind  # noqa: E402


def camino(puntos, n_por_tramo=12, t0=1_700_000_000_000, ms=604_800_000):
    """Velas semanales en linea recta entre los puntos dados (con un poco de mecha)."""
    out, t = [], t0
    for (a, b) in zip(puntos, puntos[1:]):
        for k in range(n_por_tramo):
            o = a + (b - a) * k / n_por_tramo
            c = a + (b - a) * (k + 1) / n_por_tramo
            out.append([t, round(o, 2), round(max(o, c) * 1.0008, 2), round(min(o, c) * 0.9992, 2), round(c, 2), 100.0])
            t += ms
    return out


def lineas(bars):
    h, l, c = [b[2] for b in bars], [b[3] for b in bars], [b[4] for b in bars]
    atr = ind.atr_w(h, l, c)
    piv = ind.zigzag(bars)
    return ind.figura_lineas(bars, piv[:-1], atr[-1])


def val(ln, t):
    return ln[1] + ln[2] * (t - ln[0])


# gigante: techo inicial >2 veces el piso, de ~124.700 a ~59.730 (como el semanal): restarle el ancho al piso daba -64.955
gigante = camino([100000, 124700, 59730, 95000, 59750, 78000, 59720, 72000, 63000])
# chico: ancho de ~2 % al inicio
chico = camino([60500, 61200, 60000, 60900, 60010, 60700, 60005, 60550, 60008, 60300])
casos = {"gigante": gigante, "chico": chico}
S0 = {"gigante": 0, "chico": 12}      # vela del primer giro que usa la figura
py = {k: lineas(v) for k, v in casos.items()}

for k, f in py.items():
    assert f and f["nombre"] == "Triángulo descendente", (k, f)
    up, lo = f["lineas"]
    t0 = casos[k][S0[k]][0]               # primer giro de la ventana de la figura
    iLast = len(casos[k]) - 1
    l_now = val(lo, casos[k][iLast][0])
    esperado = l_now * (val(lo, t0) / val(up, t0))
    assert f["objetivo"] is not None and f["objetivo"] > 0, (k, f)
    assert abs(f["objetivo"] / esperado - 1) < 1e-4, (k, f["objetivo"], esperado)
    assert "-" not in f["descripcion"].split("objetivo")[-1], f["descripcion"]
    if k == "gigante":
        assert val(up, t0) > 2 * val(lo, t0)
    else:
        viejo = l_now - (val(up, t0) - val(lo, t0))      # movimiento medido en dolares, como antes
        dif = abs(f["objetivo"] / viejo - 1)
        assert dif < 0.001, (k, f["objetivo"], viejo, dif)

# lo mismo en JS
js = subprocess.run(["node", "-e", f"""
const vm = require('vm'), fs = require('fs'), c = {{ console }}; c.self = c; vm.createContext(c);
vm.runInContext(fs.readFileSync({json.dumps(os.path.join(RAIZ, 'JavascriptVersion', 'indicadores.js'))}, 'utf8'), c);
const I = c.Ind;
const casos = {json.dumps(casos)}, out = {{}};
for (const k in casos) {{ const b = casos[k], atr = I.atrW(b.map((x) => x[2]), b.map((x) => x[3]), b.map((x) => x[4])); out[k] = I.figuraLineas(b, I.zigzag(b).slice(0, -1), atr[atr.length - 1]); }}
process.stdout.write(JSON.stringify(out));
"""], capture_output=True, text=True, check=True).stdout
js = json.loads(js)
for k in casos:
    a, b = py[k], js[k]
    assert b and a["nombre"] == b["nombre"] and a["objetivo"] == b["objetivo"] and a["descripcion"] == b["descripcion"], (k, a, b)

# --- direccion del objetivo: siempre del lado correcto del cuello / del rango (patron_grafico y wyckoff) ---
MS = 86_400_000


def trazo(pts, vol=None):
    """Velas diarias en linea recta entre (indice, precio); vol = {indice: volumen} para el climax de Wyckoff."""
    out, T = [], 1_700_000_000_000
    for (i0, a), (i1, b) in zip(pts, pts[1:]):
        for k in range(i0, i1):
            o = a + (b - a) * (k - i0) / (i1 - i0)
            c = a + (b - a) * (k + 1 - i0) / (i1 - i0)
            out.append([T + k * MS, o, max(o, c) + 0.05, min(o, c) - 0.05, c, (vol or {}).get(k, 100.0)])
    return out


def espejo(pts, piv):
    """Figura espejada (p -> 200 - p): alto <-> bajo."""
    cambia = {"alto": "bajo", "bajo": "alto"}
    return [(i, 200 - p) for i, p in pts], [(cambia[t], i, 200 - p) for t, i, p in piv]


def caso(pts, piv, vol=None):
    return {"bars": trazo(pts, vol), "piv": [list(x) for x in piv]}


# HCH con cuello en subida pronunciada (el caso del reviewer): el precio actual pasa a la cabeza y el objetivo seguia arriba
hch_pts = [(0, 80), (30, 102), (35, 90), (40, 110), (45, 96), (50, 102), (75, 100)]
hch_piv = [("bajo", 0, 80), ("alto", 30, 102), ("bajo", 35, 90), ("alto", 40, 110), ("bajo", 45, 96), ("alto", 50, 102), ("bajo", 74, 100)]
hchi_pts, hchi_piv = espejo(hch_pts, hch_piv)
dt_pts = [(0, 80), (30, 100), (40, 90), (50, 100), (60, 85)]
dt_piv = [("bajo", 0, 80), ("alto", 30, 100), ("bajo", 40, 90), ("alto", 50, 100), ("bajo", 60, 85)]
dp_pts, dp_piv = espejo(dt_pts, dt_piv)
# acumulacion: caida con climax de venta (indice 80, volumen x3), AR 100, prueba 82, spring 77 y de vuelta adentro
wy_pts = [(0, 150), (80, 80), (100, 100), (110, 82), (118, 95), (125, 77), (140, 99), (150, 90)]
wy_piv = [("bajo", 80, 80), ("alto", 100, 100), ("bajo", 110, 82), ("alto", 118, 95), ("bajo", 125, 77), ("alto", 140, 99), ("bajo", 150, 90)]
wyd_pts, wyd_piv = espejo(wy_pts, wy_piv)
vol = {79: 300.0, 80: 300.0, 81: 300.0}
dir_casos = {
    "hch": ("patron", caso(hch_pts, hch_piv)), "hch_inv": ("patron", caso(hchi_pts, hchi_piv)),
    "doble_techo": ("patron", caso(dt_pts, dt_piv)), "doble_piso": ("patron", caso(dp_pts, dp_piv)),
    "wy_acum": ("wyckoff", caso(wy_pts, wy_piv, vol)), "wy_dist": ("wyckoff", caso(wyd_pts, wyd_piv, vol)),
}
py2 = {}
for k, (fn, c) in dir_casos.items():
    piv = [tuple(x) for x in c["piv"]]
    py2[k] = (ind.patron_grafico if fn == "patron" else ind.wyckoff)(c["bars"], piv, 1.0)
    assert py2[k], (k, "no detecto la figura")

js2 = json.loads(subprocess.run(["node", "-e", f"""
const vm = require('vm'), fs = require('fs'), c = {{ console }}; c.self = c; vm.createContext(c);
vm.runInContext(fs.readFileSync({json.dumps(os.path.join(RAIZ, 'JavascriptVersion', 'indicadores.js'))}, 'utf8'), c);
const I = c.Ind, casos = JSON.parse(fs.readFileSync(0, 'utf8')), out = {{}};
for (const k in casos) {{ const [fn, d] = casos[k]; out[k] = (fn === 'patron' ? I.patronGrafico : I.wyckoff)(d.bars, d.piv, 1.0); }}
process.stdout.write(JSON.stringify(out));
"""], input=json.dumps(dir_casos), capture_output=True, text=True, check=True).stdout)
for k in dir_casos:
    a, b = py2[k], js2[k]
    assert b and (a["nombre"], a["estado"], a["objetivo"], a["descripcion"]) == (b["nombre"], b["estado"], b["objetivo"], b["descripcion"]), (k, a, b)

n_hch = py2["hch"]["lineas"][0][1] + py2["hch"]["lineas"][0][2] * (dir_casos["hch"][1]["bars"][-1][0] - py2["hch"]["lineas"][0][0])
n_hchi = py2["hch_inv"]["lineas"][0][1] + py2["hch_inv"]["lineas"][0][2] * (dir_casos["hch_inv"][1]["bars"][-1][0] - py2["hch_inv"]["lineas"][0][0])
esperado = [("hch", "Hombro-cabeza-hombro", lambda o: o < n_hch), ("hch_inv", "Hombro-cabeza-hombro invertido", lambda o: o > n_hchi),
            ("doble_techo", "Doble techo", lambda o: o < 90), ("doble_piso", "Doble piso", lambda o: o > 110),
            ("wy_acum", "Acumulación de Wyckoff", lambda o: o > 100), ("wy_dist", "Distribución de Wyckoff", lambda o: o < 100)]
for k, nombre, ok in esperado:
    f = py2[k]
    assert f["nombre"] == nombre, (k, f["nombre"])
    assert f["objetivo"] is not None and ok(f["objetivo"]), (k, "objetivo del lado equivocado", f["objetivo"], f["descripcion"])
assert n_hch > 100 and n_hchi < 100          # el cuello extendido pasa el precio de la cabeza: el caso que daba el objetivo al reves

# la defensa de direccion de _medido
assert ind._medido(100.0, 100.0, 90.0, -1) is None and abs(ind._medido(100.0, 90.0, 100.0, -1) - 90.0) < 1e-9
assert ind._medido(100.0, 100.0, 110.0, 1) is None and abs(ind._medido(100.0, 110.0, 100.0, 1) - 110.0) < 1e-9

# un objetivo invalido no deja numero ni texto
assert ind._medido(1000.0, 1000.0, 0.0) is None and ind._medido(-5.0, 1.0, 1.0) is None
assert ind._obj_txt(-64955.0, ", el objetivo es ") == "" and ind._obj_txt(None, "x") == "" and ind._obj_txt(float("nan"), "x") == ""
print(f"figuras_objetivos: todo bien (gigante: objetivo {py['gigante']['objetivo']}; chico: objetivo {py['chico']['objetivo']})")
