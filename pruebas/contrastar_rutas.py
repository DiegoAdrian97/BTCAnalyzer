"""Compara la misma emisión con la versión del PR 6, a cuatro horas."""
from pathlib import Path
import sys
import json
import importlib.util
import numpy as np
from validar_direccion import leer,ms
from trayectorias import escenarios


def evaluar(z,spot,f,a):
    real = 2*int(f[a-1]<=spot)+int(f[-1]<=spot)
    mejor = z["rutas"][0]
    r = next(x for x in z["rutas"] if x["k"]==real)
    medidas = [
        real==mejor["k"],real in z["orden"][:3],sum((np.array(z["probs"])-np.eye(4)[real])**2),
        abs(mejor["primero"]-f[a-1]),abs(mejor["segundo"]-f[-1]),
        abs(r["primero"]-f[a-1]),abs(r["segundo"]-f[-1])]
    if r["ventana"]:
        g = 1+max(range(47),key=lambda j:r["u"]*f[j])
        lo,hi=r["ventana"]
        medidas += [lo<=g<=hi,5*(hi-lo),5*(hi-lo+5*max(0,lo-g,g-hi))]
    else:
        medidas += [np.nan]*3
    return medidas


if __name__=="__main__":
    spec=importlib.util.spec_from_file_location("base6",sys.argv[2])
    base=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(base)
    xs=leer(Path(sys.argv[1]),"5m")
    c=[x[4] for x in xs]
    datos={}
    for archivo in sys.argv[3:]:
        for linea in open(archivo):
            t,*h,p,d=json.loads(linea)
            datos.setdefault(t,{})[h[0] if h else 0]=dict(sube=p,veredicto=d)
    for h,a in [(1,12),(0,3)]:
        for anio in (2025,2026):
            out=[]
            for t,ps in sorted(datos.items()):
                if h not in ps or 4 not in ps or not ms(anio,1)<=t<ms(anio+1,1):
                    continue
                i=(t-xs[0][0])//300000
                assert xs[i][0]==t and i+48<=len(xs)
                par=[]
                for modelo in (base.escenarios,escenarios):
                    z=modelo(c[i-8640:i],a,48,ps[h],ps[4],c[i-1])
                    par.append(evaluar(z,c[i-1],c[i:i+48],a))
                out.append(par)
            if out:
                print(a,anio,len(out),np.sum(np.isfinite(np.array(out)[:,:,7]),axis=0),
                      np.nanmean(out,axis=0).round(6),flush=True)
