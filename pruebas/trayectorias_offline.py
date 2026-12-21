"""Comprueba ambos motores, las restricciones y los cortes de historia."""
import json
import math
import random
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from trayectorias import crear, PARES


def comparar(a,b):
    if isinstance(a,dict):
        assert a.keys()==b.keys()
        for k in a:
            comparar(a[k],b[k])
    elif isinstance(a,list):
        assert len(a)==len(b)
        for x,y in zip(a,b):
            comparar(x,y)
    elif isinstance(a,float):
        assert math.isclose(a,b,abs_tol=1e-10,rel_tol=1e-12), (a,b)
    else:
        assert a==b,(a,b)


rng = random.Random(23)
ahora = 1800000000000
for inicio,fin,tf,a,b,m in PARES:
    precio = 80000
    bars = []
    for i in range(180*b+1):
        precio *= math.exp(rng.gauss(0,.002))
        bars.append([ahora-(180*b+1-i)*m*60000,0,0,0,precio,1])
    filas = [dict(tabla="plazo",plazo=inicio,sube=58,veredicto="Sesgo alcista"),
             dict(tabla="plazo",plazo=fin,sube=41,veredicto="Sesgo bajista")]
    args = [filas,{tf:bars},precio,ahora]
    js = """const A=require('./JavascriptVersion/analisis.js');
    const args=JSON.parse(require('fs').readFileSync(0));
    console.log(JSON.stringify(A.trayectorias(...args)))"""
    out = json.loads(subprocess.check_output(["node","-e",js],cwd=ROOT,input=json.dumps(args).encode()))
    z, = list(crear(*args))
    comparar([z],out)
    ps = z["probs"]
    assert z["elegida"]==1 and min(ps)>=0 and math.isclose(sum(ps),1)
    assert math.isclose(ps[0]+ps[1],.58) and math.isclose(ps[0]+ps[2],.41)
    assert len(z["rutas"])>=3 and z["orden"]==sorted(range(4),key=lambda k:-ps[k])
    for r in z["rutas"]:
        assert (r["primero"]-precio)*r["u"]>0 and (r["segundo"]-precio)*r["v"]>0
        if r["ventana"]:
            lo,hi=r["ventana"]
            assert r["u"]!=r["v"] and 0<=lo<hi<=b
    filas[0]["contexto_motivo"]="pausa"
    assert not list(crear(*args))
    filas[0].pop("contexto_motivo")
    assert not list(crear(filas,{tf:bars[:-1]},precio,ahora))
    assert not list(crear(filas,{tf:bars[-30:]},precio,ahora))
    bars.pop(-5)
    assert not list(crear(*args))
print("Seis pares, ventanas, pausas, continuidad, probabilidades y paridad OK")
