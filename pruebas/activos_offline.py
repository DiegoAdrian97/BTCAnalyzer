"""Paridad y aislamiento de entrenamiento, validación e inferencia de cada símbolo."""
import copy
import json
import subprocess
from pathlib import Path
import numpy as np
from paridad import A, VA, RAIZ
import direccion_activos as D

obj=json.loads((Path(RAIZ)/"JavascriptVersion/modelo_direccion.json").read_text())
for moneda,escala in [("XRP",.00001),("SOL",.002)]:
    # La validación debe seguir corriendo aunque una semana se desactive el modelo.
    barras=[[b[0],*[p*escala for p in b[1:5]],b[5]] for b in VA]
    barras[-1][2]=barras[-1][4]+.00001
    barras[-1][3]=barras[-1][4]-.00002
    barras[-1][1]=barras[-1][4]
    v=D.M.armar(barras)
    x,nombres=D.M.rasgos(v)
    z,n=D.matriz(v,x,nombres,True)
    m=dict(variante=D.VERSION,moneda=moneda,rasgos=n,media=[0]*len(n),escala=[1]*len(n),
           coef=np.linspace(-.1,.1,len(n)).tolist(),intercepto=.1,normal=50,u10=.05,
           factor_oos=.4,ventaja=.1,ic90=[.05,.15])
    opciones=[{"activos":{moneda:{"moneda":moneda,"H":{"1":m}}}}]
    if obj.get("activos",{}).get(moneda,{}).get("H",{}).get("1"):
        opciones.append(obj)
    for modelo in opciones:
        m=modelo["activos"][moneda]["H"]["1"]
        assert n==m["rasgos"]
        a=np.clip((z[-1]-m["media"])/m["escala"],-2,2)
        ref=.5+m["factor_oos"]*(1/(1+np.exp(-(a @ m["coef"]+m["intercepto"])))-.5)
        A.usar_modelo(modelo)
        assert abs(A.prob_modelo(1,barras,moneda)-ref)<1e-9
        assert A.prob_modelo(1,barras,"ZEC") is None
        alterado=copy.deepcopy(modelo)
        alterado["activos"][moneda]["H"]["1"]["moneda"]="BTC"
        A.usar_modelo(alterado)
        assert A.prob_modelo(1,barras,moneda) is None
        js="""const A=require('./JavascriptVersion/analisis.js');
        const [m,otro,s,v]=JSON.parse(require('fs').readFileSync(0));
        global.MODELO_DIRECCION=m;
        const p=A.probModelo(1,v,s);
        const sin=A.probModelo(1,v,'ZEC');
        const fila=A.aplicarModelo({mediana:1,sube:50,min_crudo:.01,max_crudo:999},'5m',12,v,s);
        global.MODELO_DIRECCION=otro;
        const rechazado=A.probModelo(1,v,s);
        global.MODELO_DIRECCION={H:m.H};
        console.log(JSON.stringify([p,sin,rechazado,A.probModelo(1,v,s),fila]))"""
        valor,sin,rechazado,ausente,fila=json.loads(subprocess.check_output(
            ["node","-e",js],cwd=RAIZ,input=json.dumps([modelo,alterado,moneda,barras]).encode()))
        assert abs(valor-ref)<1e-9 and sin is rechazado is ausente is None
        assert "precio_modelo" not in fila and fila["precio_estimado"]>0

h=D.M.HMS
assert D.datos_continuos("XRPUSDT",[[0],[2*h]],lambda sym,dia:[[0],[h],[2*h]])==[[0],[h],[2*h]]
assert not D.aprobar(dict(n=17520,normal=dict(ic90=[-.01,.01]),candidata=dict(brier=.249)),.8)
print("XRP, SOL, cambio de símbolo, huecos y rechazo de modelos ajenos OK")
