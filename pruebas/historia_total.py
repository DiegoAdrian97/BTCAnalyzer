"""Validación temporal en archivos Binance Vision. Ver historia_total.md."""
import sys
import zipfile
import multiprocessing as mp
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import validar_plazos as V
import direccion_activos as DA
import direccion_robusta as DR

PASO = 300000
FIN = 1797811200000  # 21 diciembre 2026 UTC, exclusivo
CORTE = 1735689600000
PLAZOS = {'5m': (1, 3, 12), '30m': (8,), '4h': (6,), '1d': (7, 30)}


def leer(base, activo, flujo=False):
    partes = []
    for f in sorted(Path(base).glob(activo+'USDT-5m-*.zip')):
        with zipfile.ZipFile(f) as z:
            lineas = z.read(z.namelist()[0]).splitlines()
            a = np.loadtxt(lineas, delimiter=',', usecols=(*range(6), 9) if flujo else range(6), ndmin=2,
                           skiprows=int(not lineas[0][:1].isdigit()))
            a[a[:, 0] > 1e14, 0] /= 1000
            partes.append(a)
    a = np.unique(np.concatenate(partes), axis=0)
    a = a[(a[:, 0] < FIN) & (a[:, 0] % PASO == 0)]
    assert np.all(np.diff(a[:, 0]) > 0) and not np.any(a[:, 0] % PASO)
    assert np.isfinite(a).all() and (a[:, 3] > 0).all()
    return a


def agregar(a, n):
    if n == 1:
        return a
    i = np.flatnonzero(a[:, 0] % (PASO*n) == 0)
    i = i[i+n <= len(a)]
    i = i[a[i+n-1, 0]-a[i, 0] == PASO*(n-1)]
    b = a[i[:, None]+np.arange(n)]
    return np.column_stack([b[:, 0, 0], b[:, 0, 1], b[:, :, 2].max(1),
                            b[:, :, 3].min(1), b[:, -1, 4], b[:, :, 5].sum(1)])


def evaluar(tarea):
    tf, j, hs = tarea
    datos = V.SERIES[tf]
    s = V.serie(tf, j)
    spot = datos[j-1][4]
    filas = []
    for h in hs:
        p, _ = V.A.horizon_stats(tf, s, h, spot, V.A.tune(tf, s, h))
        if p['mediana'] is not None:
            filas.append([datos[j][0], h*s['tf_min'], spot, datos[j+h-1][4],
                          p['sube']/100, int(p['veredicto'] != 'Casi moneda'),
                          p['mediana'], p['min'], p['max']])
    return filas


def muestra(a, salida):
    tareas = []
    for tf, hs in PLAZOS.items():
        m = V.A.TF_MIN[tf]
        b = agregar(a, m//5)
        V.SERIES[tf] = b.tolist()
        for bar in V.SERIES[tf]:
            bar[0] = int(bar[0])
        paso = 5*1440//m+1
        for grupo in ([(7,), (30,)] if tf == '1d' else [hs]):
            for j in range(400, len(b)-max(grupo)+1, grupo[0] if tf == '1d' else paso):
                if b[j+max(grupo)-1, 0]-b[j-400, 0] == (399+max(grupo))*m*60000:
                    tareas.append((tf, j, grupo))
    with mp.get_context('fork').Pool(7) as pool, open(salida, 'w') as f:
        for filas in pool.imap(evaluar, tareas, chunksize=3):
            np.savetxt(f, np.array(filas, dtype=float), fmt='%.14g')
            f.flush()


def horario(a, activo, salida):
    v, x, nom = DA.preparar(agregar(a, 12))
    for h in (1, 4):
        mat = None if activo == 'BTC' else DA.matriz(v, x, nom, True)
        r = DR.medir(v, x, nom, h, matriz=mat)
        np.savez(str(salida)+str(h), **{k: r[k] for k in
                 ('t', 'precio', 'cierre', 'anterior', 'candidata', 'normal',
                  'u_anterior', 'u_candidata')})


def posicion(b, w):
    ventana = np.lib.stride_tricks.sliding_window_view
    hi = ventana(b[:, 2], w).max(1)
    lo = ventana(b[:, 3], w).min(1)
    x = 2*b[w-1:, 4]-hi-lo
    return np.pad(np.divide(x, hi-lo, out=np.zeros_like(x), where=hi>lo), (w-1, 0))


def modelo(b, h, minutos):
    # Reversión del cierre dentro de tres rangos anidados.
    z = sum(posicion(b, w) for w in (1, 3, 12))/3
    i = np.arange(11, len(b)-h)
    i = i[b[i+h, 0]-b[i-11, 0] == (11+h)*minutos*60000]
    return (b[i, 0]+minutos*60000, b[i, 4], b[i+h, 4],
            np.round(.5-.04*z[i], 3))


def resumen(t, c, f, p, senal, ref, minutos, paso, **extra):
    for tramo, mascara in [('desarrollo', t+minutos*60000 < CORTE), ('prueba', t >= CORTE)]:
        i = mascara & (c != f)
        if not i.any():
            continue
        y = (f > c).astype(float)
        acierto = (f-c)*(p-.5) > 0
        d = i & (p != .5)
        s = d & senal
        a, b = (p[i]-y[i])**2, (ref[i]-y[i])**2
        bloque = max(1, max(10080, minutos*2)//paso)
        ic = DR.M._bloques(a, b, bloque, 2000, np.random.default_rng(101))
        def media(x, factor=100):
            return round(float(x.mean()*factor), 5) if len(x) else ''
        bruto = np.sign(p-.5)*(f/c-1)*10000
        yield dict(periodo=tramo, minutos=minutos, n=int(i.sum()), planos=int((mascara & (c == f)).sum()),
                   direcciones=int(d.sum()), acierto=media(acierto[d]), senales=int(s.sum()),
                   acierto_senal=media(acierto[s]), bruto_pb=media(bruto[mascara & senal & (p != .5)], 1),
                   brier=round(a.mean(), 7), referencia=round(b.mean(), 7),
                   mejora=round(100*(1-a.mean()/b.mean()), 5),
                   ic90_inf=round(100*ic[0], 5), ic90_sup=round(100*ic[1], 5),
                   **{k: media(v[mascara], 1) for k, v in extra.items()})


def completo(a):
    for tf, hs in PLAZOS.items():
        m = V.A.TF_MIN[tf]
        b = agregar(a, m//5)
        for h in hs:
            t, c, f, p = modelo(b, h, m)
            yield from resumen(t, c, f, p, abs(p-.5) >= .03, np.full(len(p), .5), m*h, m)


def horas(s, cache):
    for h in (1, 4):
        r = np.load(cache/f'h{s}{h}.npz')
        k = 'anterior' if h == 4 and s == 'BTC' else 'candidata'
        p = r[k]
        yield from resumen(r['t'], r['precio'], r['cierre'], p, abs(p-.5) >= r['u_'+k],
                           r['normal'], 60*h, 60)


def guardar(ruta, filas):
    import csv
    filas = list(filas)
    with open(ruta, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(filas[0]), lineterminator='\n')
        w.writeheader()
        w.writerows(filas)


def vacios(**valores):
    # Un período sin pares queda en blanco en lugar de cortar la corrida.
    return {k: '' if np.isnan(v) else v for k, v in valores.items()}


def comparar(a, archivo):
    from trayectorias import escenarios
    xs = np.loadtxt(archivo)
    filas, pares = [], []
    por_plazo = {}
    for m in np.unique(xs[:, 1]).astype(int):
        t, _, c, f, p, senal, med, lo, hi = xs[xs[:, 1] == m].T
        # A 1 h y 4 h se mide aquí sólo el motor de casos, antes de aplicar_modelo.
        paso = int(np.median(np.diff(t))/60000)
        errores = dict(mae_casos_pb=abs((med-f)/c)*10000, mae_spot_pb=abs((c-f)/c)*10000,
                       mae_moderado_pb=abs((.2*med+.8*c-f)/c)*10000,
                       cobertura80=100.*((f >= lo) & (f <= hi)))
        for r in resumen(t, c, f, p, senal.astype(bool), np.full(len(t), .5), m, paso, **errores):
            filas.append(dict(motor='casos', **r))
        if m not in (5, 15):
            continue
        t2, c2, f2, q = modelo(a, m//5, 5)
        j = np.searchsorted(t2, t)
        assert np.array_equal(t2[j], t) and np.allclose(c2[j], c) and np.allclose(f2[j], f)
        por_plazo[m] = (t, c, f, p, q[j])
        for r in resumen(t, c, f, q[j], abs(q[j]-.5) >= .03, p, m, paso, **errores):
            filas.append(dict(motor='reversion_vs_casos', **r))
    precios = a[:, 4].tolist()
    for corto, largo in zip(*[zip(*por_plazo[m]) for m in (5, 15)], strict=True):
        t, spot, f, p, q = corto
        assert largo[:2] == (t, spot)
        if f == spot or largo[2] == spot or t < CORTE <= t+900000:
            continue
        i = np.searchsorted(a[:, 0], t)
        real = 2*int(f < spot)+int(largo[2] < spot)
        for nombre, u, v in [('casos', p, largo[3]), ('reversion', q, largo[4])]:
            args = [dict(sube=100*x, veredicto='Casi moneda') for x in (u, v)]
            z = escenarios(precios[max(0, i-8640):i], 1, 3, *args, spot)
            if z and len(z['rutas']) == 4:
                pares.append((nombre, t >= CORTE, z['orden'][0] == real, real in z['orden'][:3],
                              sum((np.eye(4)[real]-z['probs'])**2)))
    rutas = []
    for nombre in ('casos', 'reversion'):
        for prueba in (False, True):
            datos = [r for k, b, *r in pares if k == nombre and b == prueba]
            x, y, z = np.mean(datos, axis=0)*[100, 100, 1] if datos else [np.nan]*3
            rutas.append(dict(motor=nombre, periodo='prueba' if prueba else 'desarrollo',
                              n=len(datos), **vacios(top1=round(x, 3), top3=round(y, 3),
                                                     brier=round(z, 6))))
    return filas, rutas


def contexto(a, ruta):
    """Sólo señales al cierre horario, sin reconstruir el libro ni eventos."""
    from trayectorias import cierre_cuantil
    b = agregar(a, 12)
    j = np.searchsorted(a[:, 0], b[:, 0])
    barras = np.column_stack([b, a[j[:, None]+np.arange(12), 6].sum(1)]).tolist()
    c = b[:, 4].tolist()
    reg = V.apr.regimenes(barras, V.ind.ema(c, 200))
    r = np.load(ruta)
    t, p = r['t'], r['candidata']
    t2, _, _, q = modelo(a, 3, 5)
    out = []
    for k in np.flatnonzero((abs(p-.5) >= r['u_candidata']) & (t <= t2[-1])):
        i = np.searchsorted(b[:, 0], t[k])-1
        l = np.searchsorted(t2, t[k])
        assert t2[l] == t[k] and c[i] == r['precio'][k]
        cvd = V.ind.flujo_senales(barras[i-24:i+1], [], t[k])['cvd_div']
        vol = b[i, 5]/(b[i-20:i, 5].mean() or 1)
        pron = dict(tabla='plazo', plazo='1 hora', t_hasta=t[k]+3600000,
                    veredicto='Sesgo alcista' if p[k] > .5 else 'Sesgo bajista')
        central = dict(tabla='central', plazo='1 hora', tf='1h', regimen_actual=V.apr.REGIMENES[reg[i]],
                       volumen_actual=vol, direccion_silenciada=False,
                       contexto_puntos={'flujo': -1} if cvd == 'bajista' else {})
        V.A.integrar_contexto([pron, central], t[k])
        futuro = r['cierre'][k]
        precio = cierre_cuantil(barras[i-720:i+1], round(100*p[k], 1))
        if precio is None or futuro == c[i] or t[k] < CORTE <= t[k]+3600000:
            continue
        ok = (p[k]-.5)*(futuro-c[i]) > 0
        activo = central['direccion_final'] != 'neutral'
        acuerdo = (p[k]-.5)*(q[l]-.5) > 0
        for filtro, incluir in [('original', True), ('parcial', activo), ('parcial_y_15m', activo and acuerdo)]:
            if incluir:
                out.append((filtro, t[k] >= CORTE, ok, abs(precio-futuro)/c[i]*10000,
                            abs(c[i]-futuro)/c[i]*10000))
    for filtro in ('original', 'parcial', 'parcial_y_15m'):
        for prueba in (False, True):
            datos = [r for k, u, *r in out if k == filtro and u == prueba]
            x, y, z = np.mean(datos, axis=0)*[100, 1, 1] if datos else [np.nan]*3
            yield dict(filtro=filtro, periodo='prueba' if prueba else 'desarrollo',
                       n=len(datos), **vacios(acierto=round(x, 4), mae_cuantil_pb=round(y, 5),
                                              mae_spot_pb=round(z, 5)))


def ejecutar(futuros, spot, cache, destino):
    cache.mkdir(parents=True, exist_ok=True)
    destino.mkdir(parents=True, exist_ok=True)
    tablas = {k: [] for k in ('futuros', 'spot', 'horas', 'muestra', 'rutas', 'contexto', 'datos')}
    for s in ('BTC', 'XRP', 'SOL'):
        def agregar_filas(nombre, filas):
            tablas[nombre].extend(dict(activo=s, **r) for r in filas)

        for nombre, base in [('spot', spot), ('futuros', futuros)]:
            a = leer(base, s, flujo=nombre == 'futuros')
            huecos = np.diff(a[:, 0]) != PASO
            assert a[-1, 0]+PASO == FIN and (nombre == 'spot' or not huecos.any())
            agregar_filas('datos', [dict(mercado=nombre, inicio=str(np.datetime64(int(a[0, 0]), 'ms')),
                                        velas=len(a), interrupciones=int(huecos.sum()))])
            agregar_filas(nombre, completo(a))
        archivo = cache/f'm{s}'
        horario(a[:, :6], s, cache/f'h{s}')
        muestra(a[:, :6], archivo)
        agregar_filas('horas', horas(s, cache))
        casos, rutas = comparar(a, archivo)
        agregar_filas('muestra', casos)
        agregar_filas('rutas', rutas)
        agregar_filas('contexto', contexto(a, cache/f'h{s}1.npz'))
    for nombre, filas in tablas.items():
        if filas:
            guardar(destino/(nombre+'.csv'), filas)


if __name__ == '__main__':
    ejecutar(*map(Path, sys.argv[1:]))
