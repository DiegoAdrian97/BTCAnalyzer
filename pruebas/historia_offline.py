"""Pruebas de causalidad, huecos y denominadores sin red."""
import numpy as np
from historia_total import PASO, CORTE, modelo, agregar, resumen


def probar():
    t = np.arange(100)*PASO
    c = 10+np.sin(np.arange(100))
    a = np.column_stack([t, c, c+1, c-1, c, np.ones(100)])
    b = a.copy()
    b[60:, 1:5] *= 2
    for h in (1, 3, 12):
        fechas, _, _, p = modelo(a, h, 5)
        _, _, _, q = modelo(b, h, 5)
        assert np.array_equal(p[fechas <= t[60]], q[fechas <= t[60]])
        assert (p != q).any()
        hueco = modelo(np.delete(a, 60, axis=0), h, 5)[0]
        assert not np.any((hueco >= t[61-h]) & (hueco <= t[72]))
    assert len(agregar(np.delete(a, 60, axis=0), 12)) == 7
    b[:, 1:5] = 10
    assert (modelo(b, 1, 5)[3] == .5).all()
    fechas = CORTE+np.arange(-2, 4)*PASO
    filas = list(resumen(fechas, np.ones(6), np.array([2, 2, 1, 2, 2, .8]),
                         np.array([.6, .6, .4, .5, .6, .6]), np.ones(6, bool),
                         np.full(6, .5), 5, 5))
    assert filas[0]['n'] == 1
    assert filas[1]['n'] == 3 and filas[1]['planos'] == 1
    assert filas[1]['senales'] == 2 and filas[1]['acierto_senal'] == 50


if __name__ == '__main__':
    probar()
