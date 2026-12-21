"""Casos reproducibles de confirmación, invalidación y paridad en las ocho temporalidades."""
import json
import subprocess
from pathlib import Path

from triples import camino
import analisis_btc as A
import indicadores as I


def detectar(tf, ms, bars, parcial):
    return A.patterns(tf, bars, I.zigzag(bars), I.ema([b[4] for b in bars],20), 3, ms//60000, parcial)


def figuras(rows):
    return [(r["nombre"], r["estado"], r["escalas"]) for r in rows if r["clase"] == "grafico"]


def agregar(b, ms, c):
    o = b[-1][4]
    return b + [[b[-1][0]+ms,o,max(o,c)+3,min(o,c)-3,c,100]]


casos, esperado = [], []
for tf, minutos in {**A.TF_MIN, **A.TF_LARGOS}.items():
    ms = minutos * 60000
    base = camino([60000,66000,72000,68000,72050,68200,71950,69500], ms=ms)
    rompe = agregar(base, ms, 66000)
    vuelve = agregar(rompe, ms, 69000)
    otra = agregar(vuelve, ms, 66000)
    for b, parcial, estado in [(base,False,"en formación"),(rompe,True,"en formación"),
                               (rompe,False,"confirmado"),(vuelve,True,"confirmado"),
                               (vuelve,False,None),(otra,False,None)]:
        rows = detectar(tf, ms, b, parcial)
        assert figuras(rows) == ([("Triple techo",estado,3)] if estado else []), (tf,rows)
        for r in rows:
            if r["clase"] == "grafico":
                assert r["t"] == b[-2 if parcial else -1][0]
        casos.append([tf,ms,b,parcial])
        esperado.append(rows)

for ultimas, nombre in [
    ([[100,104,96,102],[102,103,98,101],[101,107,100,106]], "Ruptura alcista de vela interior"),
    ([[100,104,96,102],[102,103,98,101],[101,102,93,94]], "Ruptura bajista de vela interior"),
    ([[101,104,99,100]], "Falsa ruptura del máximo de 20 velas"),
    ([[99,101,96,100]], "Falsa ruptura del mínimo de 20 velas"),
    ([[101,104,96,100]], None),
]:
    bars = [[i*300000,*x,1] for i,x in enumerate([[100,102,98,100]]*40 + ultimas)]
    rows = detectar("5m",300000,bars,False)
    if nombre:
        assert rows[0]["nombre"] == nombre and rows[0]["exito"] is None
    else:
        assert not any("Falsa ruptura" in x["nombre"] for x in rows)
    casos.append(["5m",300000,bars,False])
    esperado.append(rows)

js = """
const A=require('./JavascriptVersion/analisis.js'), I=require('./JavascriptVersion/indicadores.js');
const casos=JSON.parse(require('fs').readFileSync(0,'utf8'));
console.log(JSON.stringify(casos.map(([tf,ms,b,p])=>A.patterns(tf,b,I.zigzag(b),I.ema(b.map(x=>x[4]),20),3,ms/60000,p))));
"""
obtenido = json.loads(subprocess.check_output(["node","-e",js],input=json.dumps(casos),text=True,
                                             cwd=Path(__file__).resolve().parents[1]))
for i, (p, j) in enumerate(zip(esperado, obtenido, strict=True)):
    assert p == j, (i,p,j)
print(f"OK · {len(casos)} casos de patrones, Python = JS")
