"""Compara en las mismas fechas la app histórica y el candidato por símbolo."""
import json
from pathlib import Path
import sys
import numpy as np
from validar_direccion import leer
from trayectorias import cierre_cuantil

def resumen(y,p,senal):
    correcto=(p>.5)==y
    return dict(brier=float(np.mean((p-y)**2)),acierto=float(correcto.mean()),
                senales=int(senal.sum()),correctas=int(correcto[senal].sum()))

if __name__=="__main__":
    ruta,destino,archivo=map(Path,sys.argv[1:])
    muestras=list(map(json.loads,archivo.read_text().splitlines()))
    for s in ("XRP","SOL"):
        bars=leer(ruta,"1h",moneda=s)
        for h in (1,4):
            r=np.load(destino/f"{s}{h}.npz")
            idx=r["t"]>r["t"][-1]-2*365*24*3600000
            y,p=r["y"][idx],r["candidata"][idx]
            print(s,h,len(y),resumen(y,p,abs(p-.5)>=r["u_candidata"][idx]))
            filas=[f for f in muestras if f[0]==s and f[2]==h]
            t=[f[1] for f in filas]
            j=np.searchsorted(r["t"],t)
            assert np.array_equal(r["t"][j],t)
            assert np.allclose(r["precio"][j],[f[5] for f in filas],rtol=0,atol=1e-8)
            assert np.allclose(r["cierre"][j],[f[6] for f in filas],rtol=0,atol=1e-8)
            p,y=r["candidata"][j],r["y"][j]
            print("muestra",len(j),"anterior",resumen(y,np.array([f[3] for f in filas])/100,
                  np.array([f[4]!="Casi moneda" for f in filas])))
            print("candidata",resumen(y,p,abs(p-.5)>=r["u_candidata"][j]))
            if h==1:
                indices=[(ti-bars[0][0])//3600000 for ti in t]
                alt=[cierre_cuantil(bars[i-721:i],round(float(pi*100),1)) for i,pi in zip(indices,p)]
                real=r["cierre"][j]
                print("MAE anterior, inicial, candidata",*[np.mean(abs(real-v)) for v in (
                    [f[7] for f in filas],r["precio"][j],np.round(alt,4 if s=="XRP" else 2))])
