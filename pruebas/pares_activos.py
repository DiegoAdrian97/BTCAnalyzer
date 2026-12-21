"""Compara el gráfico por activo antes y después del cambio de modelo."""
import sys
import json
from pathlib import Path
import numpy as np
from validar_direccion import leer
from trayectorias import escenarios


def comparar(moneda,ruta,destino,archivo):
    barras=leer(ruta,"5m",moneda=moneda)
    precios=[r[4] for r in barras]
    modelos=json.loads((destino/"activos.json").read_text())[moneda]["H"]
    pares={}
    for s,t,h,p,d,spot,real,_ in map(json.loads,archivo.read_text().splitlines()):
        if s==moneda:
            pares.setdefault(t,{})[h]=(p,d,spot,real)
    pron={int(h):np.load(destino/f"{moneda}{h}.npz") for h in modelos}
    resultados=[]
    for t,par in pares.items():
        i=(t-barras[0][0])//300000
        assert barras[i][0]==t and par[1][2]==par[4][2]==precios[i-1]
        real=2*int(par[1][3]<=par[1][2])+int(par[4][3]<=par[4][2])
        filas=[]
        for nuevo in (False,True):
            args=[]
            for h in (1,4):
                p,d,_,_=par[h]
                if nuevo and h in pron:
                    r=pron[h]
                    j=np.searchsorted(r["t"],t)
                    assert r["t"][j]==t
                    p=float(r["candidata"][j])
                    d="Casi moneda" if abs(p-.5)<r["u_candidata"][j] else "Sesgo alcista" if p>.5 else "Sesgo bajista"
                    p=round(100*p,1)
                args.append(dict(sube=p,veredicto=d))
            z=escenarios(precios[i-8640:i],12,48,*args,precios[i-1])
            assert z and len(z["rutas"])==4
            filas.append([z["orden"][0]==real,real in z["orden"][:3],
                          sum((np.eye(4)[real]-z["probs"])**2)])
        resultados.append(filas)
    return len(resultados),np.mean(resultados,axis=0)


if __name__=="__main__":
    for s in ("SOL","XRP"):
        print(s,*comparar(s,*map(Path,sys.argv[1:])))
