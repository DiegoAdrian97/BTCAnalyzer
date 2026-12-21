"""Verifica el registro horario sin conexiones ni archivos permanentes."""
import json
import sqlite3
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from contexto_vivo import guardar,evaluar

t=1794402000000
filas=[dict(tabla="resumen",precio=100),
       dict(tabla="central",plazo="1 hora",direccion="sube",direccion_final="neutral",contexto_puntos={"flujo":-1}),
       dict(tabla="plazo",plazo="1 hora",sube=56,veredicto_modelo="Sesgo alcista",veredicto="Casi moneda",
            contexto_motivo="En contra: flujo, derivados",t_hasta=t+3600000,mediana=102,precio_estimado=101)]
with TemporaryDirectory() as tmp:
    ruta=Path(tmp)/"registro.sqlite3"
    guardar(filas,ruta,t+12000)
    filas[-1]["sube"]=99
    guardar(filas,ruta,t+24000)
    db=sqlite3.connect(ruta)
    db.row_factory=sqlite3.Row
    nueva,=list(map(dict,db.execute("SELECT * FROM contexto")))
    db.close()
d=json.loads(nueva["contexto_v1"])
assert d["sube"]==56 and d["contexto_motivo"]=="En contra: flujo, derivados"
assert evaluar(nueva,{t:100}) is None
r=evaluar(nueva,{t+3600000:98})
assert r["pausa"] and r["modelo"] is False and r["final"] is None and r["error_precio_estimado"]==3
print("Registro SQLite, primera emisión y pausas OK")
