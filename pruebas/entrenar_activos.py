"""Reproduce el entrenamiento de XRP y SOL con los ZIP horarios en una carpeta."""
import json
import sys
from pathlib import Path
import numpy as np
from validar_direccion import leer
import direccion_activos as A


def guardar(moneda,h,r):
    np.savez(destino/f"{moneda}{h}.npz",**{k:r[k] for k in ("t","y","candidata","u_candidata","precio","cierre")})


if __name__=="__main__":
    ruta,destino=map(Path,sys.argv[1:])
    destino.mkdir(exist_ok=True)
    modelos,metricas={},{}
    for moneda in A.ACTIVOS:
        filas=leer(ruta,"1h",moneda=moneda)
        modelos[moneda],metricas[moneda]=A.entrenar(moneda,filas,guardar)
    for nombre,datos in (("activos",modelos),("metricas",metricas)):
        (destino/(nombre+".json")).write_text(json.dumps(datos,indent=1))
