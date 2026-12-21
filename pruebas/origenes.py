"""Reconstruye las entradas del pronóstico conjunto con velas cerradas, cada 4 horas."""
import sys
import json
from pathlib import Path
import multiprocessing as mp
import validar_plazos as V
from validar_direccion import M, dr, leer, ms

A = V.A


def corto(j):
    s = V.serie("5m",j)
    f = A.tune("5m",s,3)
    prob,_ = A.horizon_stats("5m",s,3,s["closes"][-1],f)
    return [V.SERIES["5m"][j][0],prob["sube"],prob["veredicto"]]


if __name__=="__main__":
    base = Path(sys.argv[1])
    V.SERIES["5m"] = bars = leer(base,"5m")
    inicio = (ms(2025,1)-bars[0][0])//300000
    with mp.get_context("fork").Pool(6) as pool:
        for fila in pool.imap(corto,range(inicio,len(bars)-47,48),chunksize=4):
            print(json.dumps(fila),flush=True)
