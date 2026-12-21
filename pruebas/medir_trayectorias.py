"""Puntúa los dos signos, distribución de cuatro resultados, precios y ventana de giro."""
import json
import sys
from collections import defaultdict
from pathlib import Path
import numpy as np
from validar_direccion import leer, ms
from trayectorias import escenarios


def puntuar(c,a,p,q):
    spot = c[-49]
    f = c[-48:]
    z = escenarios(c[:-48],a,48,p,q,spot)
    if not z:
        return {}
    real = int(f[a-1]<=spot)*2+int(f[-1]<=spot)
    out = {}
    top = z["orden"][:3]
    if all(any(r["k"]==k for r in z["rutas"]) for k in top):
        out["top3"] = dict(acierto=real in top,prob=sum(z["probs"][k] for k in top),
                           independiente=real in sorted(range(4),key=lambda k:
                           -(p["sube"] if k<2 else 100-p["sube"])*(q["sube"] if k%2==0 else 100-q["sube"]))[:3])
    for r in z["rutas"]:
        if r["k"]==z["elegida"]:
            out["emitidos"] = medir(z,r,f,a,p,q,spot)
        if r["k"]==z["orden"][0]:
            out["primera"] = medir(z,r,f,a,p,q,spot)
        if r["u"]!=r["v"] and r["k"] in top:
            out["giro"+str(r["k"])] = medir(z,r,f,a,p,q,spot)
    return out


def medir(z,r,f,a,p,q,spot):
    u,v = r["u"],r["v"]
    x,y = f[a-1],f[-1]
    real = int(x<=spot)*2+int(y<=spot)
    obs = np.eye(4)[real]
    s,t = p["sube"]/100,q["sube"]/100
    indep = np.array([s*t,s*(1-t),(1-s)*t,(1-s)*(1-t)])
    k = int(u<0)*2+int(v<0)
    ok = k==real
    w = r["ventana"]
    giro = 1+max(range(47),key=lambda j:u*f[j])
    return dict(base1=abs(x-spot-(r["primero"]-spot)/z["escala"]),base2=abs(y-spot-(r["segundo"]-spot)/z["escala"]),doble=ok,independiente=(int(s<.5)*2+int(t<.5))==real,
                brier=sum((z["probs"]-obs)**2),anterior=sum((indep-obs)**2),
                prob=r["prob"],error1=abs(x-r["primero"]),error2=abs(y-r["segundo"]),
                inicio1=abs(x-spot),inicio2=abs(y-spot),giro=u!=v,ventana=bool(w),
                dentro=bool(w and ok and w[0]<=giro<=w[1]),**{
                f"reducido{h}":abs(z-(spot+.25*(nivel-spot))) for h,z,nivel in
                [(1,x,r["primero"]),(2,y,r["segundo"])]})


if __name__=="__main__":
    bars = leer(Path(sys.argv[1]),"5m")
    c = [b[4] for b in bars]
    datos = defaultdict(dict)
    for archivo in sys.argv[2:]:
        for linea in open(archivo):
            t,*h,p,d = json.loads(linea)
            datos[t][h[0] if h else 0] = dict(sube=p,veredicto=d)
    for h,a in [(0,3),(1,12)]:
        grupos = defaultdict(list)
        for t,ps in sorted(datos.items()):
            if h not in ps or 4 not in ps:
                continue
            i = (t-bars[0][0])//300000
            assert bars[i][0]==t and i+48<=len(c)
            resultados = puntuar(c[i-8640:i+48],a,ps[h],ps[4])
            anio = 2025 if t<ms(2026,1) else 2026
            for key,valor in resultados.items():
                grupos[anio,key].append(valor)
        for k,rs in sorted(grupos.items()):
            print(a,k,len(rs),{key:round(float(np.mean([r[key] for r in rs])),5)
                  for key in rs[0]} if k[1]!="todos" else "")
