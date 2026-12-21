"""Reproduce las probabilidades de casos similares anteriores al modelo por activo."""
import sys
from pathlib import Path
import multiprocessing as mp
import json
from validar_direccion import ms,leer
import validar_plazos as V


def evaluar(t):
    salida = []
    for tf,h in [("5m",12),("30m",8)]:
        bars=V.SERIES[tf]
        j=(t-bars[0][0])//(V.A.TF_MIN[tf]*60000)
        s=V.serie(tf,j)
        p,_=V.A.horizon_stats(tf,s,h,s["closes"][-1],V.A.tune(tf,s,h))
        assert bars[j][0]==t
        salida.append([t,h*V.A.TF_MIN[tf]//60,p["sube"],p["veredicto"],bars[j-1][4],bars[j+h-1][4],p["mediana"]])
    return salida


if __name__=="__main__":
    for moneda in ("XRP","SOL"):
        corto=leer(Path(sys.argv[1]),"5m",moneda=moneda)
        V.SERIES["5m"]=corto
        V.SERIES["30m"]=V.agregar(corto,6)
        with mp.get_context("fork").Pool(5) as pool:
            for filas in pool.imap(evaluar,range(ms(2025,1),corto[-1][0]-4*3600000,49*3600000),chunksize=2):
                for fila in filas:
                    print(json.dumps([moneda,*fila]),flush=True)
