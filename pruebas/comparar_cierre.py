"""Compara el cierre central a una hora en orígenes separados 16 horas."""
import json
import sys
from pathlib import Path
from multiprocessing import get_context
from validar_direccion import leer, pc, ms
import numpy as np


def evaluar(fila):
    t, _, p, _ = fila
    cs,pos = pc.datos["5m"]
    j = pos[t]
    spot, real = cs[j][4],cs[j+12][4]
    _,_,_,_,_,base,_,_ = pc.comparar((1,t,p/100,spot,real))
    i = (t-horas[0][0])//3600000
    assert horas[i-1][4]==spot and horas[i][4]==real
    from trayectorias import cierre_cuantil
    alt = cierre_cuantil(horas[i-721:i],p)
    return t,abs(real-base),abs(real-spot),abs(real-alt)


if __name__=="__main__":
    ruta=Path(sys.argv[1])
    horas=leer(ruta,"1h")
    xs=leer(ruta,"5m")
    pc.datos={"5m":(xs,{b[0]+300000:i for i,b in enumerate(xs)})}
    entradas=[r for r in map(json.loads,open(sys.argv[2])) if r[1]==1][::4]
    with get_context("fork").Pool(3) as pool:
        datos=np.array(list(pool.imap(evaluar,entradas,chunksize=4)))
    for anio in (2025,2026):
        filas=datos[(datos[:,0]>=ms(anio,1))&(datos[:,0]<ms(anio+1,1))]
        print(anio,len(filas),filas[:,1:].mean(0))
