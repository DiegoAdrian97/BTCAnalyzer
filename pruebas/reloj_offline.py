"""Prueba sin red para el primer tramo de la hora y para cierres planos."""
import json
import subprocess
import tempfile
from pathlib import Path
from paridad import A, RAIZ, VA

modelo = json.loads((Path(RAIZ)/'JavascriptVersion/modelo_direccion.json').read_text())
A.usar_modelo(modelo)
t = VA[-1][0]+3600000
b = A.velas_direccion(VA, [], VA[-1][4]*1.001, t)
original = [v.copy() for v in b]
resultados = []
for ms in (0, 120000, 299999, 300000, 1800000):
    puente = A.continuidad_hora(b, t+ms)
    if ms < 300000:
        ult, peso = puente
        assert peso == 1-ms/300000 and ult[-1][4] == b[-1][4]
        assert ult[-1][5] == VA[-1][5] and ult[-1][2] >= b[-1][2]
    else:
        assert puente is None
    fila = []
    for s in ('BTC', 'XRP', 'SOL'):
        for tf,h in [('5m',12),('30m',8)]:
            def aplicar(v, ahora=None):
                return A.aplicar_modelo(dict(sube=50, sin_ventaja_vivo=True),tf,h,v,s,ahora)
            p = aplicar(b, t+ms)
            if ms >= 300000 or s == 'XRP' or h == 8:
                assert p == aplicar(b)
            elif ms == 0:
                assert p['sube'] == aplicar(ult)['sube']
            # Sin modelo para el plazo no hay veredicto; con modelo tiene que estar.
            assert p.get('veredicto') == ('Casi moneda' if p.get('fuente_sube') == 'modelo' else None)
            fila.append(p['sube'])
    resultados.append(fila)
assert original == b
assert A.continuidad_hora(b[:-2]+b[-1:],t) is None
entradas = [[1,'1h',1,1.23456,40,1,2],[2,'1h',1,1.23456,60]]
cierres = {3600001:1.23456,3600002:1.23457}
with tempfile.TemporaryDirectory() as d:
    previos = A.DATA_DIR, A.LOG_FILE
    A.DATA_DIR, A.LOG_FILE = d, Path(d)/'test.csv'
    try:
        sc = A.log_and_score(entradas, {'1h':cierres})[('1h',1)]
    finally:
        A.DATA_DIR, A.LOG_FILE = previos
    assert sc[:2]==[1,1] and sc[3:]==[1,1,1]
js = """const [m,b,t,entradas,cierres] = JSON.parse(require('fs').readFileSync(0));
global.MODELO_DIRECCION=m;
const A=require('./JavascriptVersion/analisis.js');
const r=[0,120000,299999,300000,1800000].map(ms=>['BTC','XRP','SOL'].flatMap(s=>
  [['5m',12],['30m',8]].map(([tf,h])=>A.aplicarModelo({sube:50,sin_ventaja_vivo:true},tf,h,b,s,t+ms).sube)));
const sc=A.logAndScore([],entradas,{'1h':new Map(cierres)}).get('1h|1');
console.log(JSON.stringify([r,sc]))"""
salida = subprocess.check_output(['node','-e',js],cwd=RAIZ,
    input=json.dumps([modelo,b,t,entradas,list(cierres.items())]).encode())
assert json.loads(salida)==[resultados,sc]
assert (A.DATA_DIR, A.LOG_FILE) == previos
print('Apertura, pausas, precisión y empates OK')
