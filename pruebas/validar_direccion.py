"""Backtest reproducible de BTCUSDT. Ver pruebas/direccion_robusta.md."""
import csv
import io
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import zipfile
from datetime import datetime, timezone
from multiprocessing import Pool

import numpy as np
import precio_cierre as pc
import direccion_robusta as dr
import medir_retador as M
from medir_vivo import precio_modelo


def leer(ruta, tf, flujo=False, moneda="BTC"):
    filas = []
    for z in sorted(ruta.glob(f"{moneda}USDT-{tf}-*.zip")):
        with zipfile.ZipFile(z) as archivo, archivo.open(archivo.namelist()[0]) as f:
            for r in csv.reader(io.TextIOWrapper(f)):
                if r[0].isdigit():
                    filas.append([int(r[0]), *map(float, r[1:6])] + ([float(r[9])] if flujo else []))
    filas.sort(key=lambda r:r[0])
    paso = M.HMS if tf == '1h' else 300000
    if not filas or any(b[0]-a[0] != paso for a,b in zip(filas,filas[1:])):
        raise ValueError(f"Serie {tf} vacía, incompleta o duplicada")
    return filas


def preparar(base):
    xs = leer(base,'5m')
    pc.datos = {'5m': (xs, {x[0]+300000:i for i,x in enumerate(xs)})}


def ms(anio, mes):
    return int(datetime(anio,mes,1,tzinfo=timezone.utc).timestamp()*1000)


def precios(r, base):
    # Diciembre no interviene en el diseño. La receta y el ancho se reconstruyen a cada hora.
    indices = np.flatnonzero(r["t"] >= ms(2026,12))
    tareas = [(1,int(r["t"][i]),float(r["candidata"][i]),float(r["precio"][i]),
               float(r["cierre"][i])) for i in indices]
    errores = []
    with Pool(6, preparar, (base,)) as pool:
        for i, fila in zip(indices, pool.imap(pc.comparar,tareas,chunksize=4), strict=True):
            _, _, spot, real, p, med, lo, hi = fila
            anterior = precio_modelo(spot,round(100*float(r["anterior"][i]),1),lo,hi)
            nueva = precio_modelo(spot,round(100*p,1),lo,hi)
            errores.append([abs(real-x) for x in (spot,med,anterior or med,nueva or med)])
    return dict(zip(("inicio","mediana","alternativa_anterior","alternativa_nueva"),
                    np.mean(errores,axis=0).tolist()))


if __name__ == "__main__":
    base = Path(sys.argv[1])
    v = M.armar(leer(base,"1h"))
    assert len(v["c"]) == 52296 and v["t"][0] == ms(2021,1)
    X,nom = M.rasgos(v)
    for h in (1,4):
        r = dr.medir(v,X,nom,h)
        for nombre, inicio, fin in [("desarrollo",ms(2023,1),ms(2025,1)),("comparacion",ms(2025,1),ms(2026,12)),
                                    ("diciembre",ms(2026,12),ms(2027,1))]:
            mask = (r["t"] >= inicio) & (r["t"]+h*M.HMS <= fin)
            print(h,nombre,json.dumps(dr.resumen(r,mask,h)),flush=True)
        if h == 1:
            print("MAE USDT",json.dumps(precios(r,base)),flush=True)
