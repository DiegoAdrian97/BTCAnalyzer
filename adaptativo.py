"""Especialistas por régimen y control semanal del modelo horario."""
import numpy as np

HORA = 3600000
SEMANA = 168


def regimen(c):
    """Desplazamiento de 24 cierres comparado con su variación cuadrática."""
    x = np.log(c)
    s = np.cumsum(np.diff(x, prepend=x[0])**2)
    z = x[24:]-x[:-24]
    banda = np.sqrt(np.maximum(0., s[24:]-s[:-24]))
    return np.r_[np.ones(24, int), 1+(z > banda).astype(int)-(z < -banda).astype(int)]


def estimar(p, y, reg, umbral):
    # Sólo resultados maduros. Los planos quedan fuera del control.
    error = np.where(y == .5, 0., (p-y)**2-.25)
    d = p-.5
    salida = []
    for k in range(3):
        i = reg == k
        # Dispersión entre semanas, para evitar tratar horas cercanas como independientes.
        n = len(p)//SEMANA
        pausa = False
        if n >= 12 and i.sum() >= 240:
            bloques = (error*i)[-n*SEMANA:].reshape(n, SEMANA).sum(1)
            pausa = bool(bloques.mean() > 2*bloques.std(ddof=1)/np.sqrt(n))
        sel = i & (abs(d) >= umbral) & (y != .5)
        ok = (d[sel]*(y[sel]-.5) > 0)
        salida.append(dict(alerta=pausa, n=int(sel.sum()), aciertos=int(ok.sum())))
    return salida


def evaluar(r, v):
    """En cada corte semanal, la última etiqueta utilizable es la de una hora antes."""
    from medir_retador import _bloques
    p, u, t = r['candidata'], r['u_candidata'], r['t']
    b = np.column_stack([v[k] for k in ('t','o','h','l','c','v')])
    estados = regimen(v['c'])
    reg = estados[r['idx']]
    x = np.column_stack(locales(b)[0])
    local, inicio, pesos = aprender(x, estados, v['c'], 1, 60, True)
    if min(r['idx']) < inicio:
        raise ValueError('historia insuficiente')
    q = (p+local[r['idx']])/2
    y = np.sign(r['cierre']-r['precio'])/2+.5
    alerta = np.zeros(len(p), bool)
    ventana = 13*SEMANA
    for i in range(ventana, len(t), SEMANA):
        sl = slice(i-ventana, i)
        especialistas = estimar(p[sl], y[sl], reg[sl], u[sl])
        te = slice(i, i+SEMANA)
        alerta[te] = np.array([s['alerta'] for s in especialistas])[reg[te]]
    ult = slice(-ventana, None)
    actual = estimar(q[ult], y[ult], reg[ult], u[ult])
    test = (t > t[-1]-730*24*HORA) & (y != .5) & (np.arange(len(t)) >= ventana)
    a, b = (q[test]-y[test])**2, (p[test]-y[test])**2
    ic = _bloques(a, b, SEMANA, 2000, np.random.default_rng(711))
    def medir(prob):
        mask = test & (abs(prob-.5) >= u)
        return dict(n=int(mask.sum()), aciertos=int(((prob[mask]-.5)*(y[mask]-.5)>0).sum()))
    antes, despues = medir(p), medir(q)
    activo = bool(test.sum() >= 17000 and ic[0] > 0 and a.mean() < .25 and
                  despues['n'] >= max(500, .8*antes['n']) and
                  despues['aciertos']*antes['n'] >= antes['aciertos']*despues['n'])
    if not activo:
        actual = estimar(p[ult], y[ult], reg[ult], u[ult])
    return dict(hasta=int(t[-1]+HORA), activo=activo, especialistas=actual, pesos=pesos.tolist() if activo else [],
                ic90=list(ic), original=antes, adaptado=despues,
                alertas=int((alerta & test & (abs(p-.5) >= u)).sum()),
                brier_original=float(b.mean()), brier_adaptado=float(a.mean()))


def media(x, w):
    s = np.cumsum(x)
    return np.r_[np.zeros(w-1), (s[w-1:]-np.r_[0., s[:-w]])/w]


def locales(b):
    r = np.diff(np.log(b[:, 4]), prepend=np.log(b[0, 4]))
    vol = np.sqrt(media(r*r, 168)+1e-14)
    from numpy.lib.stride_tricks import sliding_window_view as ventana
    def posicion(b, w):
        hi = ventana(b[:, 2], w).max(1)
        lo = ventana(b[:, 3], w).min(1)
        num = 2*b[w-1:, 4]-hi-lo
        return np.pad(np.divide(num, hi-lo, out=np.zeros_like(num), where=hi>lo), (w-1, 0))
    cols = [posicion(b, w) for w in (1, 3, 12, 48)]
    cols += [np.tanh(media(r, w)*np.sqrt(w)/vol) for w in (1, 6, 24)]
    cols += [media(np.sign(r), 12), cols[0]*np.tanh(b[:, 5]/(media(b[:, 5], 48)+1e-9)-1)]
    return cols, r, vol


def aprender(x, reg, c, h, m, exportar=False):
    """Regresión ridge por bloques. Reentrena cada semana con hasta un año vencido."""
    n = len(c)-h
    semana = 10080//m
    inicio = 168+max(180*1440//m, 5*h)+h
    y = .5*np.sign(c[h:]-c[:-h])
    if n <= inicio:
        raise ValueError("historia insuficiente para el especialista")
    salida = np.full(n, .5)
    # Agrupar los productos cruzados evita volver a recorrer todo el año.
    ancho = x.shape[1]
    def ajustar(mat):
        return np.linalg.solve(mat[:-1, :-1]+np.eye(ancho)*150*h, mat[:-1, -1])

    historial = []
    for j in range(inicio, n, semana):
        limite = j-h+1
        izq = historial[-1][0] if historial else 168
        zz = np.column_stack((x[izq:limite], y[izq:limite]))
        g = reg[izq:limite]
        sub = [zz[g == k] for k in range(3)]
        historial.append((limite, np.array([z.T @ z for z in sub])))
        if len(historial) > 53:
            historial.pop(0)
        suma = sum(v for _, v in historial)
        general = ajustar(suma.sum(0))
        pesos = np.array([.65*general+.35*ajustar(a) for a in suma])
        sl = slice(j, min(j+semana, n))
        salida[sl] += np.clip((x[sl]*pesos[reg[sl]]).sum(1), -.12, .12)
    if exportar:
        # Reajuste al último cierre con todas las etiquetas ya observadas.
        sl = slice(max(168, n-53*semana), n)
        zz = np.column_stack((x[sl], y[sl]))
        general = ajustar(zz.T @ zz)
        sub = [zz[reg[sl] == k] for k in range(3)]
        pesos = np.array([.65*general+.35*ajustar(z.T @ z) for z in sub])
        return salida, inicio, pesos
    return salida, inicio
