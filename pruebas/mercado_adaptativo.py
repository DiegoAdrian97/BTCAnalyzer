"""Laboratorio de adaptación temporal. Ver mercado_adaptativo.md."""
from historia_total import (agregar, guardar, horario, leer, modelo,
                            resumen, CORTE, FIN, PASO, Path, np, sys)
from adaptativo import regimen, HORA, locales, media, aprender

SIMBOLOS = ('BTC', 'XRP', 'SOL')
# minutos de vela, horizontes en velas
GRUPOS = [(5, [1, 3]), (60, [1, 4]), (240, [6]), (1440, [7, 30])]


def entradas(cubos, moneda):
    b = cubos[moneda]
    cols, r, vol = locales(b)
    for s in SIMBOLOS:
        if s == moneda:
            continue
        otro = cubos[s]
        x = np.zeros(len(b))
        i = np.searchsorted(b[:, 0], otro[1:, 0])
        validos = otro[1:, 0] >= b[0, 0]
        assert np.array_equal(b[i[validos], 0], otro[1:, 0][validos])
        x[i[validos]] = np.diff(np.log(otro[:, 4]))[validos]
        sx = np.sqrt(np.maximum(0, media(x*x, 168)-media(x, 168)**2)+1e-14)
        sr = np.sqrt(np.maximum(0, media(r*r, 168)-media(r, 168)**2)+1e-14)
        rho = np.clip((media(x*r, 168)-media(x, 168)*media(r, 168))/(sx*sr), -1, 1)
        cols += [rho*np.tanh(x/sx), np.tanh(r/sr-rho*x/sx)]
    return np.column_stack(cols), regimen(b[:, 4]), vol


def costos(t, c, f, p, umbral, m, h):
    # Una posición por activo y horizonte. Los empates también pagan costos.
    idx = np.flatnonzero((t >= CORTE) & (abs(p-.5) >= umbral))
    entradas = []
    libre = 0
    for i in idx:
        if i >= libre:
            entradas.append(i)
            libre = i+h
    bruto = np.sign(p[entradas]-.5)*(f[entradas]/c[entradas]-1)*10000
    def prom(costo):
        return round(float(bruto.mean()-costo), 4) if len(bruto) else ''
    return dict(operaciones=len(bruto), bruto=prom(0), neto2=prom(2), neto5=prom(5), neto10=prom(10))


def medir(cubos, s, m, hs, cache, tablas):
    b = cubos[s]
    x, reg, vol = entradas(cubos, s)
    for h in hs:
        q, inicio = aprender(x, reg, b[:, 4], h, m)
        t, c, f, ref = modelo(b, h, m)
        umbral = .03
        if m == 60:
            r = np.load(cache/f'h{s}{h}.npz')
            k = 'anterior' if s == 'BTC' and h == 4 else 'candidata'
            t, c, f, ref, umbral = (r[z] for z in ('t', 'precio', 'cierre', k, 'u_'+k))
        else:
            t, c, f, ref = [a[inicio-11:] for a in (t, c, f, ref)]
        i = np.searchsorted(b[:, 0]+m*60000, t)
        assert (i >= inicio).all() and np.array_equal(b[i, 4], c) and np.array_equal(b[i+h, 4], f)
        p = .5*(ref+q[i])
        # Mediana aproximada con dispersión reciente y desplazamiento moderado.
        objetivo = c*np.exp(2.5066*(p-.5)*vol[i]*np.sqrt(h))
        for nombre, prob in [('referencia', ref), ('mezcla', p)]:
            for fila in resumen(t, c, f, prob, abs(prob-.5) >= umbral, ref, m*h, m,
                                mae_precio=abs((objetivo if nombre == 'mezcla' else c)-f)/c*10000):
                tablas['direccion'].append(dict(activo=s, motor=nombre, **fila))
            tablas['costos'].append(dict(activo=s, motor=nombre, minutos=m*h,
                                          **costos(t, c, f, prob, umbral, m, h)))
        np.savez(cache/f'p{s}{m*h}', t=t, c=c, f=f, ref=ref, p=p)


def precios(b, s, cache, tablas):
    """Comparar a una hora en las mismas señales del modelo de referencia."""
    from trayectorias import cierre_cuantil
    from adaptativo import evaluar
    import medir_retador as M
    r = dict(np.load(cache/f'h{s}1.npz'))
    v = M.armar(b)
    idx = r['idx'] = np.searchsorted(b[:, 0]+HORA, r['t'])
    prueba = evaluar(r, v)
    p = r['candidata']
    local = aprender(np.column_stack(locales(b)[0]), regimen(v['c']), v['c'], 1, 60)[0][idx]
    q = (p+local)/2
    t, c, f = r['t'], r['precio'], r['cierre']
    u = r['u_candidata']
    barras = b.tolist()
    j = np.flatnonzero((t >= CORTE) & (abs(p-.5) >= u))
    filas = []
    for k in j:
        if idx[k] < 720:
            continue
        ult = barras[idx[k]-720:idx[k]+1]
        estimados = [cierre_cuantil(ult, round(100*x[k], 1)) for x in (p, q)]
        if None not in estimados:
            filas.append(np.abs(np.array([c[k], *estimados])-f[k])/c[k]*10000)
    base, viejo, nuevo = np.mean(filas, axis=0).round(5) if filas else ('',)*3
    tablas['objetivos'].append(dict(activo=s, n=len(filas), spot=base, cuantil=viejo, adaptado=nuevo))
    for fila in resumen(t, c, f, q, abs(q-.5) >= u, p, 60, 60):
        tablas['local'].append(dict(activo=s, **fila))
    tablas['costos'].append(dict(activo=s, motor='local', minutos=60,
                                  **costos(t, c, f, q, u, 60, 1)))
    np.save(cache/f'local{s}.npy', q)
    return prueba


def rutas(a, s, cache, tablas):
    from trayectorias import PARES, escenarios
    for _, _, _, h, l, m in PARES:
        b = agregar(a, m//5)
        limite = min(360*l+1, {5:8640, 60:8760, 240:4380, 1440:1500}[m])
        u, v = [dict(np.load(cache/f'p{s}{m*k}.npz')) for k in (h, l)]
        tiempos, izq, der = np.intersect1d(u['t'], v['t'], return_indices=True)
        paso = max(1440, l*m)*60000
        libre = CORTE
        resultado = {'ref': [], 'p': []}
        if h*m == 60:
            u['local'] = np.load(cache/f'local{s}.npy')
            v['local'] = v['ref']
            resultado['local'] = []
        for t, i, j in zip(tiempos, izq, der):
            if t < libre:
                continue
            k = np.searchsorted(b[:, 0]+m*60000, t)
            c = b[max(0, k+1-limite):k+1, 4].tolist()
            assert u['c'][i] == v['c'][j] == c[-1]
            if u['f'][i] == c[-1] or v['f'][j] == c[-1]:
                continue
            # Un empate no ocupa la ventana: puede entrar la siguiente muestra.
            libre = t+paso
            real = 2*int(u['f'][i]<c[-1])+int(v['f'][j]<c[-1])
            for motor in resultado:
                args = [dict(sube=100*x, veredicto='Casi moneda') for x in (u[motor][i], v[motor][j])]
                z = escenarios(c, h, l, *args, c[-1])
                if not z:
                    continue
                p = z['probs']
                orden = [ruta['k'] for ruta in z['rutas']]
                resultado[motor].append([orden[0] == real if orden else False,
                                         real in orden[:3], len(orden) >= 3,
                                         sum((np.eye(4)[real]-p)**2),
                                         (p[1]+p[2]-int(real in (1, 2)))**2])
        for motor, filas in resultado.items():
            if filas:
                uno, tres, visibles, brier, giro = np.mean(filas, axis=0)
                tablas['rutas'].append(dict(activo=s, inicio=h*m, fin=l*m, motor=motor,
                    n=len(filas), tres_disponibles=round(visibles*100, 3), top1=round(uno*100, 3), top3=round(tres*100, 3),
                    brier=round(brier, 6), brier_reversion=round(giro, 6)))


def ejecutar(datos, cache, destino):
    tablas = {nombre: [] for nombre in ('direccion','costos','local','objetivos','rutas')}
    cache.mkdir(parents=True, exist_ok=True)
    destino.mkdir(parents=True, exist_ok=True)
    a = {s: leer(datos, s) for s in SIMBOLOS}
    for s, b in a.items():
        assert b[-1, 0]+PASO == FIN and np.all(np.diff(b[:, 0]) == PASO)
        horario(b, s, cache/f'h{s}')
    for m, hs in GRUPOS:
        cubos = {s: agregar(a[s], m//5) for s in SIMBOLOS}
        for s in SIMBOLOS:
            medir(cubos, s, m, hs, cache, tablas)
    for s in SIMBOLOS:
        precios(agregar(a[s], 12), s, cache, tablas)
        rutas(a[s], s, cache, tablas)
    for nombre, filas in tablas.items():
        guardar(destino/(nombre+'.csv'), filas)


if __name__ == '__main__':
    ejecutar(*map(Path, sys.argv[1:]))
