"""Brier pareado, acierto y retorno de señales por momento de la hora."""
from historia_total import np, Path, guardar, sys, CORTE, FIN, PASO
from medir_retador import _bloques


def promedio(x, cifras, factor=1, resta=0):
    # Sin señales en el tramo queda vacío, no NaN.
    return round(float(np.mean(x)*factor-resta), cifras) if len(x) else ''


def medir(base):
    for s in ('BTC', 'XRP', 'SOL'):
        x = np.concatenate([np.loadtxt(base/f'{s}{j}_{j+6}.csv', delimiter=',') for j in (0, 6)])
        for h in (1, 4) if s == 'BTC' else (1,):
            a = x[x[:, 1] == h]
            t, _, c, f, p, q, u = a[a[:, 0].argsort()].T
            assert np.array_equal(t, np.arange(CORTE, FIN-h*3600000+1, PASO))
            assert np.isfinite(a).all()
            y = (f>c).astype(float)
            minutos = (t//60000)%60
            for inicio, fin in [(0,60), (0,5), (5,30), (30,60)]:
                tramo = (minutos >= inicio) & (minutos < fin)
                i = tramo & (f != c)
                errores = [(z[i]-y[i])**2 for z in (p, q)]
                ic = _bloques(errores[1], errores[0], 168*(fin-inicio)//5, 2000, np.random.default_rng(42))
                fila = dict(activo=s, horas=h, desde=inicio, hasta_excl=fin, n=int(i.sum()),
                            planos=int((tramo & ~i).sum()),
                            mejora=round(100*(1-errores[1].mean()/errores[0].mean()), 5),
                            ic_inf=round(ic[0]*100, 5), ic_sup=round(ic[1]*100, 5))
                for motor, z in [('parcial',p), ('movil',q)]:
                    sel = tramo & (abs(z-.5)>=u)
                    ok = (f-c)*(z-.5)>0
                    libres = []
                    prox = 0
                    for j in np.flatnonzero(sel):
                        if j >= prox:
                            libres.append(j)
                            prox = j+h*12
                    bruto = np.sign(z[libres]-.5)*(f[libres]/c[libres]-1)*10000
                    fila.update({motor+'_'+k:v for k,v in dict(
                        brier=round(((z[i]-y[i])**2).mean(),7),
                        direccion=promedio(ok[i & (z!=.5)], 3, 100),
                        n=int((sel&i).sum()), acierto=promedio(ok[sel&i], 3, 100),
                        operaciones=len(libres), neto2pb=promedio(bruto, 3, resta=2)).items()})
                yield fila


def apertura(base):
    for s in ('BTC', 'XRP', 'SOL'):
        datos = np.stack([np.loadtxt(base/f'{s}min{k}.csv',delimiter=',') for k in range(5)],axis=1)
        t, minuto, c, exacto, registro, p, q, u, m, n, z, precio = datos.transpose(2,0,1)
        assert np.array_equal(t[:,0], np.arange(CORTE, FIN-3600000, 3600000))
        assert np.all(minuto == np.arange(5)) and np.isfinite(datos).all()
        assert np.allclose(p+(q-p)*(1-minuto/5), z)
        for nombre, f in [('60m',exacto), ('registro',registro)]:
            for periodo, fechas in [('2025',t<1767225600000), ('2026',t>=1767225600000),
                                    ('total', t>=CORTE)]:
                i = (f != c) & fechas
                # Se agrupan las cinco lecturas de una misma hora antes del remuestreo.
                err1, err2 = [np.where(i, (v-(f>c))**2, 0).sum(axis=1)[fechas[:,0]]
                              for v in (p,z)]
                ic = _bloques(err2, err1, 168, 2000, np.random.default_rng(52))
                fila = dict(activo=s, periodo=periodo, objetivo=nombre, n=int(i.sum()),
                            mejora=round(100*(1-err2.sum()/err1.sum()),4),
                            ic_inf=round(ic[0]*100,4), ic_sup=round(ic[1]*100,4))
                for motor,v,est in [('anterior',p,m),('transicion',z,precio)]:
                    sel = (abs(v-.5) >= u) & fechas
                    ok = (f-c)*(v-.5)>0
                    libre, netos = 0, []
                    for j,k in zip(*np.where(sel)):
                        ahora = t[j,k]+k*60000
                        if ahora >= libre:
                            libre = (ahora+3600000 if nombre=='60m' else t[j,k]+3900000)
                            netos.append(np.sign(v[j,k]-.5)*(f[j,k]/c[j,k]-1)*10000-2)
                    fila.update({motor+'_'+key:val for key,val in dict(
                        n=int((sel&i).sum()), acierto=promedio(ok[sel&i], 3, 100),
                        mae_pb=round((abs(est-f)/c)[fechas].mean()*10000,5),
                        operaciones=len(netos), neto2pb=promedio(netos, 4)).items()})
                yield fila


if __name__ == '__main__':
    base, destino = map(Path, sys.argv[1:])
    guardar(destino/'reloj.csv', medir(base))
    guardar(destino/'apertura.csv', apertura(base))
