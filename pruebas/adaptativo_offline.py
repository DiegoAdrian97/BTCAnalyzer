"""Paridad del ajuste horario, censura temporal y fallos de datos."""
import json
import subprocess
from pathlib import Path
import sys
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import analisis_btc as A
import adaptativo as D
from mercado_adaptativo import costos, CORTE


def probar():
    rng = np.random.default_rng(32)
    t = np.arange(8000)*D.HORA+CORTE
    c = np.exp(np.cumsum(rng.normal(0, .01, len(t))))
    barras = np.column_stack([t, c, c*1.01, c*.99, c, rng.uniform(1, 5, len(t))])
    x = np.column_stack(D.locales(barras)[0])
    r = D.regimen(c)
    original, _ = D.aprender(x, r, c, 4, 60)
    mod = barras.copy()
    mod[6010:, 1:5] *= 4
    nuevo, _ = D.aprender(np.column_stack(D.locales(mod)[0]), D.regimen(mod[:, 4]), mod[:, 4], 4, 60)
    assert np.array_equal(original[:6010], nuevo[:6010])
    assert (original != nuevo).any()
    assert costos(t[:8], c[:8], c[:8], np.full(8,.6), .03, 60, 3)['neto10'] == -10
    assert costos(t[:8], c[:8], c[:8], np.full(8,.6), .03, 60, 3)['operaciones'] == 3
    a = dict(activo=True, pesos=rng.normal(0, .02, (3,9)).tolist(), ic90=[.001,.002],
             especialistas=[dict(alerta=False, aciertos=100, n=180)]*3)
    casos = []
    for k in range(3):
        i = np.flatnonzero(r == k)[-1]
        b = barras[i-168:i+1].tolist()
        a['hasta'] = t[i].item()
        esperado = (.56+.5+np.clip(x[i] @ a['pesos'][k], -.12, .12))/2
        for datos, m, valor in [(b, a.copy(), esperado), (b, dict(a, hasta=a['hasta']+1), .56),
                               (b, dict(a, hasta=a['hasta']-11*86400000), .56),
                               (b, dict(a, pesos=[]), .56), (b, dict(a, activo=False), .56)]:
            pr = {}
            assert abs(A.adaptar_hora(.56, datos, m, pr)-valor) < 1e-10
            casos.append([datos, m, valor, pr])
    js = """const A=require('./JavascriptVersion/analisis.js');
    for(const [b,m,v,pr] of JSON.parse(require('fs').readFileSync(0))){
      const p={};
      if(Math.abs(A.adaptarHora(.56,b,m,p)-v)>1e-10) throw Error('probabilidad');
      require('assert').deepStrictEqual(p,pr);
    }"""
    subprocess.run(['node','-e',js], input=json.dumps(casos).encode(), cwd=ROOT, check=True)
    for alerta, vence in [(True, 10), (False, 1)]:
        p = dict(tabla='plazo', plazo='1 hora', veredicto='Sesgo alcista', t_hasta=vence,
                 control_hora=dict(alerta=alerta))
        central = dict(tabla='central', plazo='1 hora', regimen_actual='rango', volumen_actual=1,
                       direccion_silenciada=False, contexto_puntos={}, tf='1h')
        A.integrar_contexto([p, central], 2)
        assert central['direccion_final'] == 'neutral' and p['contexto_motivo']


if __name__ == '__main__':
    probar()
