"""Probabilidades históricas de los dos modelos horarios sin cargar coeficientes del futuro."""
import sys
import json
from pathlib import Path
from validar_direccion import M, dr, leer, ms

if __name__=="__main__":
    base = Path(sys.argv[1])
    bars = leer(base,"1h")
    v = M.armar(bars)
    x,nom = M.rasgos(v)
    for h,k in [(1,"candidata"),(4,"anterior")]:
        r = dr.medir(v,x,nom,h)
        for j,t in enumerate(r["t"]):
            if t < ms(2025,1) or t%(4*M.HMS):
                continue
            p = r[k][j]
            d = "Casi moneda" if abs(p-.5)<r["u_"+k][j] else "Sesgo alcista" if p>.5 else "Sesgo bajista"
            print(json.dumps([int(t),h,round(p*100,1),d]))
