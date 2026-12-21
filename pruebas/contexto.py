"""Comprueba el veredicto contextual y la paridad con el worker."""
import json
import subprocess
from paridad import A, FC, H1, H4, RAIZ

now = FC["ahora"]
casos = []
esperados = []


def caso(pausa, tf="1h", votos=None, reg=None, vol=None, evento=None, silenciada=False, modelo="Sesgo alcista"):
    plazo = A.CENTRAL_PLAZO[tf]
    filas = [dict(tabla="plazo", plazo=plazo, t_hasta=now+60000*A.TF_MIN.get(tf,1440),
                  sube=57, veredicto=modelo),
             dict(tabla="central", plazo=plazo, tf=tf, contexto_puntos=votos or {},
                  regimen_actual=reg, volumen_actual=vol, direccion_silenciada=silenciada)]
    if evento is not None:
        filas.append(dict(tabla="evento", t=now+evento*60000))
    casos.append(filas)
    esperados.append(("Casi moneda" if pausa else modelo, pausa))


for tf in A.CENTRAL_PLAZO:
    caso(False, tf)
    caso(tf in ("5m","15m","1h","4h"), tf, evento=3)
caso(False,"5m",evento=6)
caso(False,"4h",evento=61)
caso(False,evento=-2)
caso(False,evento=0)
caso(False,evento=2,modelo="Casi moneda")
caso(True,reg="pánico",vol=2)
caso(False,reg="pánico")
caso(True,votos={"flujo":-1},reg="tendencia bajista",vol=2)
caso(False,votos={"flujo":-1},reg="tendencia bajista",vol=1)
caso(True,votos={"flujo":-1,"derivados":-1})
caso(False,votos={"flujo":-1,"derivados":-1},silenciada=True)
caso(False,votos={"flujo":-1,"derivados":0})
caso(True,votos={"flujo":1,"liquidez":1},modelo="Sesgo bajista")
caso(False,votos={"flujo":1,"liquidez":-1},modelo="Sesgo bajista")
caso(True,"1w",votos={"ciclo":.5,"Fed":.5},modelo="Sesgo bajista")

# Dos vencimientos de OI son una sola familia.
filas = [r for r in FC["filas"] if r["tabla"] in ("marco","plazo")]
for h in (1,4):
    filas.append(dict(tabla="explicacion", plazo="1 hora", tipo="senal", sesgo="bajista", texto=f"Open interest {h} h: prueba"))
c = next(r for r in A.central(filas,FC["precio"],{"1h":H1,"4h":H4},now) if r["tf"]=="1h")
assert c["contexto_puntos"] == {"derivados":-1}, c
js = """const A = require('./JavascriptVersion/analisis.js');
const [casos,now] = JSON.parse(require('fs').readFileSync(0));
casos.forEach(rows => A.integrarContexto(rows,now));
console.log(JSON.stringify(casos))"""
otros = json.loads(subprocess.check_output(["node","-e",js],cwd=RAIZ,input=json.dumps([casos,now]).encode()))
for filas,otro,(veredicto,pausa) in zip(casos,otros,esperados,strict=True):
    A.integrar_contexto(filas,now)
    A.integrar_contexto(filas,now)
    assert filas == otro
    assert filas[0]["veredicto"] == veredicto and filas[0]["sube"] == 57
    assert bool(filas[0]["contexto_motivo"]) == pausa
    assert (filas[1]["direccion_final"]=="neutral") == (veredicto=="Casi moneda")
print(len(casos),"escenarios y agrupación de derivados OK")
