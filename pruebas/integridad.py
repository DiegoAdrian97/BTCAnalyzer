"""Regresiones causales y de puntuación, sin usar datos del usuario ni la red."""
import json
import math
import random
import subprocess
import tempfile
from pathlib import Path

from paridad import A, apr, entrada_apr, velas, MODELO

random.seed(74)
bars = velas(910, 3600000, 60000, .004)
h = 12


def repaso(xs):
    combo, X = entrada_apr(xs)
    apr.REGISTRO = []
    try:
        res = apr.aprender(xs, combo, h, 200, X)
        return res, apr.REGISTRO
    finally:
        apr.REGISTRO = None


# El prefijo y el comienzo del repaso son idénticos. El tramo agregado altera
# radicalmente la volatilidad y el precio, pero no las etiquetas ya vencidas.
pref = bars[:760]
shock = pref + [[b[0], *(x * (2 + i % 3) for x in b[1:5]), b[5]] for i, b in enumerate(bars[760:])]
antes, a = repaso(pref)
despues, b = repaso(shock)
assert len(a) > 100 and a == b[:len(a)]
assert antes["distancia"] != despues["distancia"]
assert math.isclose(antes["brier_cierre"], sum((p - y)**2 for p, y, *_ in a) / len(a))
toques = [(pf - of)**2 for _, _, pf, of, *_ in a if of in (0, 1)]
assert antes["medidas_toque"] == len(toques)
assert math.isclose(antes["brier_toque"], sum(toques) / len(toques))
assert A.margen_wilson(1, 1, 1) > 70
for n, br, skill, ok in [(159, .21, 1, False), (160, .251, 4, False), (160, .24, -1, False), (160, .24, 1, True)]:
    assert A.ventaja_medida(dict(medidas_cierre=n, brier_cierre=br, habilidad_cierre=skill), "cierre", 4) == ok

m = MODELO["H"]["1"]
invalidos = [{"H": []}] + [{"H": {"1": {**m, **c}}} for c in
                            ({"ic90": [-1, .2]}, {"ventaja": -.1}, {"normal": True}, {"escala": []})]
assert all(not A.modelo_valido(x) for x in invalidos)
planas = [[i * 3600000, 100, 100, 100, 100, 5] for i in range(200)]
assert A.rasgos_direccion(planas) is None
assert A.rasgos_direccion(bars[:300] + bars[301:]) is None
A.usar_modelo(MODELO)
assert A.aplicar_modelo(dict(sube=50, sin_ventaja_vivo=True), "5m", 12, bars)["veredicto"] == "Casi moneda"

xs = [[1, '1h', 1, 100, 60, 91, 110], [1, '1h', 1, 100, 12, 91, 110],
      [2, '1h', 1, 100, 50], [3, '1h', 1, 100, 120], [4, '1h', 1, 100, 40, 112, 89],
      [5, '1h', 1, 100, 80], [6, '1h', 1, 100, None]]
closes = {3600000+i: 102 for i in (1, 2, 3, 4, 6)}
with tempfile.TemporaryDirectory() as tmp:
    A.DATA_DIR, A.LOG_FILE = tmp, Path(tmp) / 'test.csv'
    A.LOG_FILE.write_text("mal,1h,1,100,40\n1,1h,1,nan,40\n")
    for _ in range(2):
        score = A.log_and_score(xs, {'1h': closes})[('1h', 1)]
        assert len(A.LOG_FILE.read_text().splitlines()) == 3
        assert score[:2] == [1, 1] and score[3:] == [1, 1, 2] and math.isclose(score[2], .41)

js = """
const {xs, closes, invalidos, prices} = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const A = require('./JavascriptVersion/analisis.js'), apr = require('./JavascriptVersion/aprendizaje.js');
const log = [], sc = A.logAndScore(log, xs, {'1h': new Map(closes)});
if (log.length !== 3 || invalidos.some(m => Object.keys(A.modeloValido(m)).length)) throw Error('validación');
console.log(JSON.stringify([sc.get('1h|1'), apr.distanciasCausales(prices,12,200)]));
"""
prices = [r[4] for r in shock]
data = dict(xs=xs, closes=list(closes.items()), invalidos=invalidos, prices=prices)
sc, dist = json.loads(subprocess.check_output(["node", "-e", js], input=json.dumps(data), text=True,
                                              cwd=Path(__file__).resolve().parents[1]))
assert sc == score and dist == apr.distancias_causales(prices, h, 200)
print("OK · causalidad, Brier por objetivo, modelo, señales y registro")

# Evaluación paralela del precio. No habilitar por una sola racha ni por registros repetidos.
from medir_vivo import evaluar_precio, DIA, V

plazo = 4 * 3600000
fin = 1800000000000
filas = [dict(t=fin-i*plazo, precio=100, mediana=102, precio_modelo=101) for i in range(1, 121)]
cierres = {r["t"] + plazo - V: 101 for r in filas}
res = evaluar_precio(filas * 2, cierres, fin, plazo)
assert res["usar"] and res["n"] == 120 and res["modelo_pb"] == 0
assert not evaluar_precio(filas[:99], cierres, fin, plazo)["usar"]
assert not evaluar_precio(filas, cierres, fin + 2 * DIA, plazo)["usar"]
for r in filas[:60]:
    cierres[r["t"] + plazo - V] = 100
assert not evaluar_precio(filas, cierres, fin, plazo)["usar"]
casos = [[100, 55, 90, 110], [100, 0, 99, 110], [100, 75, None, None], [100, 60, 110, 120]]
js = """const A=require('./JavascriptVersion/analisis.js');
console.log(JSON.stringify(JSON.parse(process.argv[1]).map(x=>A.precioModelo(...x))))"""
assert json.loads(subprocess.check_output(["node", "-e", js, json.dumps(casos)],
    cwd=Path(__file__).resolve().parents[1])) == [A.precio_modelo(*x) for x in casos]
print("OK · precio alternativo, control por tramos y paridad")
