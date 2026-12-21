"""Compara contra el precio de partida en todos los cierres, sin seleccionar señales."""
from pathlib import Path
import sys
import numpy as np
from validar_direccion import leer, M, dr, ms
from trayectorias import cierre_cuantil

if __name__=="__main__":
    horas=leer(Path(sys.argv[1]),"1h")
    v=M.armar(horas)
    r=dr.medir(v,*M.rasgos(v),1)
    for anio in (2025,2026):
        errores=[]
        for j,i in enumerate(r["idx"]):
            if not ms(anio,1)<=r["t"][j]<ms(anio+1,1):
                continue
            p=round(100*float(r["candidata"][j]),1)
            alt=round(cierre_cuantil(horas[i-720:i+1],p),1)
            real=horas[i+1][4]
            errores.append([abs(real-horas[i][4]),abs(real-alt)])
        print(anio,len(errores),np.mean(errores,axis=0))
