"""Evalúa cierres BTC con ZIP mensuales locales. Ver pruebas/precio_cierre.md."""
import csv
import io
import sys
import zipfile
from datetime import datetime, timezone
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import analisis_btc as A
import aprendizaje as apr
import indicadores as ind
import medir_retador as M


def leer(base, tf, inicio, minutos):
    filas = []
    for mes in range(inicio, 23):
        nombre = f"BTCUSDT-{tf}-{2025 + mes // 12}-{mes % 12 + 1:02}.zip"
        with zipfile.ZipFile(base / nombre) as z, z.open(z.namelist()[0]) as archivo:
            for r in csv.reader(io.TextIOWrapper(archivo)):
                if r[0].isdigit():
                    filas.append([int(r[0]), *map(float, r[1:6])])
    if any(y[0]-x[0] != minutos*60000 for x, y in zip(filas, filas[1:])):
        raise ValueError(f"Hueco en {tf}")
    return filas


def comparar(tarea):
    H, t, p, precio, real = tarea
    tf, h, minutos, dias = ('5m', 12, 5, 30) if H == 1 else ('30m', 8, 30, 180)
    cs, pos = datos[tf]
    i = pos[t]
    bars = cs[i+1-dias*1440//minutos:i+1]
    c = [b[4] for b in bars]
    assert c[-1] == precio and len(c) == 8640
    args = bars, minutos, ind.ema(c, 50), ind.ema(c, 200), ind.rsi(c), ind.macd(c)[2]
    feats = apr.rasgos(*args)
    s = dict(bars=bars, closed=bars, closes=c, combo=apr.combos(feats), X=apr.continuos(*args),
             feats=feats, tf_min=minutos, tf_ms=minutos*60000, days=dias, partial=False,
             fit={}, similar={}, warmup=200, base=list(range(200,len(c)-1-max(A.TIMEFRAMES[tf][1]))),
             last=len(c)-1-max(*A.TIMEFRAMES[tf][1], A.SCENARIO_STEPS), vol={}, cal={})
    fila, _ = A.horizon_stats(tf, s, h, precio, A.tune(tf, s, h))
    return H, t, precio, real, p, fila["mediana"], fila["min"], fila["max"]


def preparar(base):
    global datos
    datos = {}
    for tf, inicio, minutos in [('5m',18,5), ('30m',14,30)]:
        xs = leer(base,tf,inicio,minutos)
        datos[tf] = xs, {x[0]+minutos*60000:i for i,x in enumerate(xs)}


def tareas(base):
    v = M.armar(leer(base,'1h',0,60))
    X, nombres = M.rasgos(v)
    X = X[:, M.columnas(nombres)['sin_taker']]
    c, ts = v['c'], v['t'] + M.HMS
    corte = np.searchsorted(ts, datetime(2026,9,1,tzinfo=timezone.utc).timestamp()*1000)
    for H in (1,4):
        tr = np.arange(M.WARM, corte-2*H)
        tr = tr[np.isfinite(X[tr]).all(1)]
        sc = StandardScaler().fit(X[tr])
        lr = LogisticRegression(C=.1,max_iter=1000).fit(sc.transform(X[tr]), c[tr+H]>c[tr])
        te = np.arange(corte,len(c)-H,4)
        for i,p in zip(te, lr.predict_proba(sc.transform(X[te]))[:,1]):
            yield H, int(ts[i]), round(float(p)*100,1), float(c[i]), float(c[i+H])


if __name__ == '__main__':
    base = Path(sys.argv[1])
    with Pool(6,preparar,(base,)) as pool:
        for row in pool.imap(comparar, tareas(base), chunksize=4):
            print(*row,A.precio_modelo(row[2],row[4],row[6],row[7]) or row[5],sep=',',flush=True)
