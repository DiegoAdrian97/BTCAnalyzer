"""Evaluación por plazo con las mismas recetas e historia disponible que en la app."""
import json
import multiprocessing as mp
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from validar_direccion import leer, ms
import analisis_btc as A
import aprendizaje as apr
import indicadores as ind

SERIES = {}


def agregar(xs, n):
    if n == 1:
        return xs
    return [[ws[0][0],ws[0][1],max(b[2] for b in ws),min(b[3] for b in ws),ws[-1][4],sum(b[5] for b in ws)]
            for i in range(0,len(xs)-n+1,n) for ws in [xs[i:i+n]]]


def serie(tf, j):
    datos = SERIES[tf]
    dias, plazos = A.TIMEFRAMES[tf]
    minutos = A.TF_MIN[tf]
    bars = datos[max(0,j-dias*1440//minutos):j]
    c = [b[4] for b in bars]
    args = bars, minutos, ind.ema(c,50), ind.ema(c,200), ind.rsi(c), ind.macd(c)[2]
    feats = apr.rasgos(*args)
    s = dict(bars=bars, closed=bars, closes=c, combo=apr.combos(feats), X=apr.continuos(*args),
             feats=feats, tf_min=minutos, tf_ms=minutos*60000, days=dias, partial=False,
             fit={}, similar={}, warmup=200, base=list(range(200,len(c)-1-max(plazos))),
             last=len(c)-1-max(*plazos, A.SCENARIO_STEPS), vol={}, cal={})
    return s


def evaluar(tarea):
    tf, j, hs = tarea
    datos = SERIES[tf]
    s = serie(tf,j)
    c = s["closes"]
    out = []
    for h in hs:
        if j+h > len(datos):
            continue
        fit = A.tune(tf,s,h)
        o = A.outcomes(c,fit["sample"],h,A.vol_factor(s,h))
        if o["n"] < 10:
            continue
        spot, real = c[-1], datos[j+h-1][4]
        med = A.rp(spot*(1+o["p50"]/100))
        peso = o["n"]/(o["n"]+100*h)
        alt = A.rp(spot+peso*(med-spot))
        out.append([tf,h,datos[j][0],spot,real,med,alt,o["n"]])
    return out


def ejecutar(base):
    corto = leer(base,'5m')
    largo = leer(base,'1h')
    assert corto[0][0]==ms(2024,1) and largo[0][0]==ms(2021,1)
    tareas = []
    for tf,hs in [('5m',[1,3,12]),('15m',[4,16]),('30m',[1,8]),('1h',[4,24]),('4h',[6]),('1d',[7,30])]:
        minutos = A.TF_MIN[tf]
        xs = agregar(corto,minutos//5) if minutos < 60 else agregar(largo,minutos//60)
        SERIES[tf] = xs
        ini = (ms(2025,1)-xs[0][0])//(60000*minutos)
        # Muestreo uniforme con hora rotativa. Diarias: todos los orígenes disponibles.
        paso = 1 if tf=='1d' else 2*1440//minutos+1
        tareas.extend((tf,j,hs) for j in range(ini,len(xs),paso))
    with mp.get_context("fork").Pool(6) as pool:
        for grupo in pool.imap(evaluar,tareas,chunksize=3):
            for row in grupo:
                print(json.dumps(row),flush=True)


if __name__ == '__main__':
    ejecutar(Path(sys.argv[1]))
