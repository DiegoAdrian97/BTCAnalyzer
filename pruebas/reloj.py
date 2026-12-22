"""Reentrenamiento temporal para reproducir el motor de navegador cada cinco minutos."""
import json
import sys
from pathlib import Path
import numpy as np
from historia_total import leer, agregar, CORTE, FIN, PASO
import direccion_activos as DA
import direccion_robusta as D
import adaptativo as AD
import medir_retador as M


def entrenar(s, datos, cache):
    a = leer(datos, s)
    assert a[-1, 0]+PASO == FIN and np.all(np.diff(a[:, 0]) == PASO)
    b = agregar(a, 12)
    v, x, nombres = DA.preparar(b)
    z, rasgos = D.transformar(v, x, nombres) if s == 'BTC' else DA.matriz(v, x, nombres, True)
    t = v['t']+M.HMS
    meses = M._meses(v['t'])
    modelos = {}
    for h in ([1, 4] if s == 'BTC' else [1]):
        y = np.zeros(len(b))
        y[:-h] = b[h:, 4] > b[:-h, 4]
        crudas, etiquetas = [], []
        robusto = h == 1
        cols = M.columnas(nombres)['sin_taker']
        matriz = z if robusto else x[:, cols]
        for mes in range(meses[0]+24, meses[-1]+1):
            j, fin = np.searchsorted(meses, [mes, mes+1])
            tr = np.arange(M.WARM, j-2*h+1)
            limite = 2 if robusto else np.inf
            sc, lr = D.ajustar(matriz, y, tr, limite)
            p = D.predecir((sc, lr), matriz[tr], limite)
            factor = D.pendiente(np.asarray(crudas), np.asarray(etiquetas), h) if robusto else 1.
            umbral = float(np.quantile(abs(p-.5), .90))
            if t[j] >= CORTE:
                m = dict(moneda=s, media=sc.mean_.tolist(), escala=sc.scale_.tolist(),
                         intercepto=float(lr.intercept_[0]), coef=lr.coef_[0].tolist(),
                         rasgos=rasgos if robusto else [nombres[k] for k in cols],
                         u10=max(.03, umbral*factor) if robusto else umbral,
                         variante=(DA.VERSION if s != 'BTC' else D.VERSION) if robusto else 'logistica_sin_taker')
                if robusto:
                    m['factor_oos'] = factor
                modelos.setdefault(int(t[j]), {})[h] = m
            crudas.extend(D.predecir((sc, lr), matriz[j:fin], limite))
            etiquetas.extend(y[j:fin])
    ajustes = {}
    if s == 'BTC':
        # Sólo cierres observados hasta cada comienzo de semana.
        for j in range(np.searchsorted(t, CORTE), len(t), 168):
            ult = b[j-53*168-168:j+1]
            local = np.column_stack(AD.locales(ult)[0])
            _, _, w = AD.aprender(local, AD.regimen(ult[:, 4]), ult[:, 4], 1, 60, True)
            ajustes[int(t[j])] = w.tolist()
    cache.mkdir(exist_ok=True, parents=True)
    a[a[:, 0] >= CORTE-35*86400000].astype('<f8').tofile(cache/(s+'.bin'))
    (cache/(s+'.json')).write_text(json.dumps(dict(modelos=modelos, ajustes=ajustes)))


def minutos(datos, cache, s):
    import zipfile
    partes = []
    for f in sorted(datos.glob(s+'USDT-1m-*.zip')):
        with zipfile.ZipFile(f) as z:
            lineas = z.read(z.namelist()[0]).splitlines()
            partes.append(np.loadtxt(lineas, delimiter=',', usecols=range(6),
                                     skiprows=int(not lineas[0][:1].isdigit())))
    a = np.concatenate(partes)
    assert np.array_equal(a[:, 0], np.arange(CORTE, FIN, 60000))
    a.astype('<f8').tofile(cache/(s+'min.bin'))


def ejecutar(raiz, cache, destino):
    import subprocess
    from concurrent.futures import ThreadPoolExecutor
    from descargar_historia import archivos, descargar
    from medir_reloj import guardar, medir, apertura

    def descargas():
        for url, f in archivos(raiz):
            if f.parent.name != 'futuros':
                continue
            yield url, f
            if f.name.split('-')[2] in ('2025', '2026'):
                yield url.replace('5m', '1m'), raiz/'min'/f.name.replace('5m', '1m')

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(descargar, descargas()))
    destino.mkdir(parents=True, exist_ok=True)
    pruebas = Path(__file__).resolve().parent
    for s in ('BTC', 'XRP', 'SOL'):
        entrenar(s, raiz/'futuros', cache)
        minutos(raiz/'min', cache, s)
        for j in (0, 6):
            subprocess.run(['node', pruebas/'reloj.js', s, cache, str(j), str(j+6)], check=True)
        for j in range(5):
            subprocess.run(['node', pruebas/'minutos_reloj.js', cache, str(j), s], check=True)
    guardar(destino/'reloj.csv', medir(cache))
    guardar(destino/'apertura.csv', apertura(cache))


if __name__ == '__main__':
    ejecutar(*map(Path, sys.argv[1:]))
