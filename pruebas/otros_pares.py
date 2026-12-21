"""Backtest de los demás pares, sin solapar la ventana objetivo dentro de cada par."""
import json
import multiprocessing as mp
import sys
from pathlib import Path
from collections import defaultdict
import validar_plazos as V
from validar_direccion import leer, ms
from trayectorias import escenarios, PARES

H4 = {}


def plazo(tf,j,h):
    s = V.serie(tf,j)
    prob,_ = V.A.horizon_stats(tf,s,h,s["closes"][-1],V.A.tune(tf,s,h))
    return prob


def evaluar(tarea):
    k,t = tarea
    ini,fin,tf,a,b,m = PARES[k]
    datos = V.SERIES[tf]
    i = (t-datos[0][0])//(m*60000)
    assert datos[i][0]==t
    if k==0:
        p,q = plazo(tf,i,1),plazo(tf,i,3)
    elif k==3:
        p,q = H4[t],plazo("4h",i//4,6)
    elif k==4:
        p,q = plazo(tf,i,6),plazo("1d",i//6,7)
    else:
        p,q = plazo(tf,i,7),plazo(tf,i,30)
    n = min(360*b+1,V.A.TIMEFRAMES[tf][0]*1440//m)
    c = [r[4] for r in datos[max(0,i-n):i]]
    z = escenarios(c,a,b,p,q,c[-1])
    if not z:
        return k,None
    real = int(datos[i+a-1][4]<=c[-1])*2+int(datos[i+b-1][4]<=c[-1])
    disponibles = [r["k"] for r in z["rutas"]]
    top = z["orden"][:3]
    s,u = p["sube"]/100,q["sube"]/100
    indep = [s*u,s*(1-u),(1-s)*u,(1-s)*(1-u)]
    anterior = sorted(range(4),key=lambda j:-indep[j])
    return k,dict(primera=(real==top[0]) if top[0] in disponibles else None,
                  independiente=(real==anterior[0]) if top[0] in disponibles else None,
                  tres=(real in top) if set(top)<=set(disponibles) else None,
                  prob=sum(z["probs"][j] for j in top) if set(top)<=set(disponibles) else None)


if __name__=="__main__":
    base = Path(sys.argv[1])
    for linea in open(sys.argv[2]):
        t,h,p,d = json.loads(linea)
        if h==4:
            H4[t] = dict(sube=p,veredicto=d)
    V.SERIES["5m"] = leer(base,"5m")
    largo = V.SERIES["1h"] = leer(base,"1h")
    V.SERIES["4h"],V.SERIES["1d"] = V.agregar(largo,4),V.agregar(largo,24)
    tareas = []
    for k,paso in [(5,30*1440),(4,7*1440),(3,1440),(0,1445)]:
        *_,b,m = PARES[k]
        tareas.extend((k,t) for t in range(ms(2025,1),largo[-1][0]+3600000-b*m*60000+1,paso*60000))
    grupos = defaultdict(list)
    with mp.get_context("fork").Pool(6) as pool:
        for k,r in pool.imap(evaluar,tareas,chunksize=3):
            grupos[k].append(r)
    for k,rs in grupos.items():
        print(PARES[k][:2],len(rs))
        for campo in ("primera","independiente","tres","prob"):
            msr = [r[campo] for r in rs if r and r[campo] is not None]
            print(campo,len(msr),sum(msr)/len(msr) if msr else None)
