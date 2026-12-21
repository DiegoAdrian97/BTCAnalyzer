"""Requiere numpy y scikit-learn como el entrenamiento semanal."""
import json
import subprocess
from pathlib import Path
import numpy as np
from paridad import A, VA, RAIZ
import direccion_robusta as D

p = np.full(3000,.61)
y = np.arange(len(p)) % 2
anterior = D.calibrar(p,y,4)
y[2397:] = 1
posterior = D.calibrar(p,y,4)
assert np.array_equal(anterior[:2424],posterior[:2424])
assert posterior[-1] > anterior[-1]

obj = json.loads((Path(RAIZ)/"JavascriptVersion/modelo_direccion.json").read_text())
v = D.M.armar(VA)
x,nombres = D.M.rasgos(v)
z,n = D.transformar(v,x,nombres)
# Coeficientes fijos incluso si el próximo entrenamiento no promueve la variante.
m = dict(variante=D.VERSION,rasgos=n,media=[0]*len(n),escala=[1]*len(n),
         coef=np.linspace(-.1,.1,len(n)).tolist(),intercepto=.1,normal=50,u10=.05,
         factor_oos=.4,ventaja=.1,ic90=[.05,.15])
modelos = [{"H":{"1":m}}]
if obj["H"].get("1",{}).get("variante")==D.VERSION:
    modelos.append(obj)
for modelo in modelos:
    m = modelo["H"]["1"]
    assert m["rasgos"] == n
    a = np.clip((z[-1]-m["media"])/m["escala"],-2,2)
    ref = .5+m["factor_oos"]*(1/(1+np.exp(-(a @ m["coef"]+m["intercepto"])))-.5)
    A.MODELO_DIRECCION = A.modelo_valido(modelo)
    assert abs(A.prob_modelo(1,VA)-ref)<1e-9
    js = """const [m,v] = JSON.parse(require('fs').readFileSync(0));
    global.MODELO_DIRECCION=m;
    const A=require('./JavascriptVersion/analisis.js');
    console.log(JSON.stringify([A.probModelo(1,v),[0,-1,1.1,null].map(factor_oos =>
      !!A.modeloValido({H:{1:{...m.H[1],factor_oos}}})[1])]))"""
    valor,invalidos = json.loads(subprocess.check_output(["node","-e",js],cwd=RAIZ,input=json.dumps([modelo,VA]).encode()))
    assert abs(valor-ref)<1e-9 and not any(invalidos)
    for f in [0,-1,1.1,None]:
        assert not A.modelo_valido({"H":{"1":dict(m,factor_oos=f)}})
print("Calibración causal e inferencia Python/JS OK")

import trayectorias
barras=VA[-721:]
ps=[35,49.9,50,50.1,65]
js="""const [v,ps]=JSON.parse(require('fs').readFileSync(0));
const A=require('./JavascriptVersion/analisis.js');
console.log(JSON.stringify(ps.map(p=>A.cierreCuantil(v,p))))"""
otros=json.loads(subprocess.check_output(["node","-e",js],cwd=RAIZ,input=json.dumps([barras,ps]).encode()))
pred=[trayectorias.cierre_cuantil(barras,p) for p in ps]
assert np.allclose(otros,pred,rtol=1e-12) and pred==sorted(pred)
assert pred[2]==barras[-1][4] and trayectorias.cierre_cuantil(barras[:-1],60) is None
assert trayectorias.cierre_cuantil(VA[:-10]+VA[-9:],60) is None
