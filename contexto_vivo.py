"""Registro de mercado por plazo. Lista explícita de campos sin información de cuentas."""
import json
import sqlite3
from pathlib import Path
import time


def resumen(rows,c):
    p = next((x for x in rows if x.get("tabla")=="plazo" and x.get("plazo")==c["plazo"]),None)
    if not p:
        return ""
    z = next((x for x in rows if x.get("tabla")=="trayectoria" and x["inicio"]==c["plazo"]),None)
    datos = {k:c.get(k) for k in ("direccion_final","direccion_silenciada","contexto_puntos",
                                  "regimen_actual","volumen_actual")}
    datos.update({k:p.get(k) for k in ("sube","veredicto_modelo","veredicto","contexto_motivo",
                                        "t_hasta","mediana","precio_estimado","sin_ventaja_vivo")})
    if z:
        datos["par"]={k:z[k] for k in ("origen","fin","a","b","minutos","precio","probs","elegida","rho","n","rutas")}
    return datos


def guardar(rows, ruta=None, ahora=None):
    """Registra la primera lectura por hora y plazo fuera del directorio web."""
    ruta = Path(ruta) if ruta else Path.home()/".local"/"share"/"btcanalyzer"/"contexto.sqlite3"
    precio = next((r.get("precio") for r in rows if r.get("tabla")=="resumen"),None)
    if not precio:
        return
    ahora = int(time.time()*1000) if ahora is None else ahora
    hora = ahora//3600000*3600000
    datos=[]
    for c in rows:
        if c.get("tabla")=="central" and c.get("plazo"):
            d=resumen(rows,c)
            if d:
                datos.append((hora,c["plazo"],ahora,precio,json.dumps(d,ensure_ascii=False,allow_nan=False)))
    if not datos:
        return
    ruta.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    db=sqlite3.connect(ruta,timeout=1)
    try:
        with db:
            db.execute("""CREATE TABLE IF NOT EXISTS contexto (
                hora INTEGER, plazo TEXT, t_real INTEGER, precio REAL, contexto_v1 TEXT,
                PRIMARY KEY(hora,plazo))""")
            db.executemany("INSERT OR IGNORE INTO contexto VALUES (?,?,?,?,?)",datos)
    finally:
        db.close()


def evaluar(fila, cierres):
    """Usa el cierre de 5 min en el vencimiento previsto. Nunca rellena huecos."""
    d = json.loads(fila["contexto_v1"]) if fila.get("contexto_v1") else None
    if not d or not fila.get("precio") or not fila.get("t_real"):
        return None
    origen = int(fila["t_real"])
    hasta = d.get("t_hasta")
    if not hasta or hasta <= origen or hasta not in cierres:
        return None
    real = cierres[hasta]
    inicial = float(fila["precio"])
    lado = "sube" if real>inicial else "baja" if real<inicial else None
    modelo = {"Sesgo alcista":"sube","Sesgo bajista":"baja"}.get(d["veredicto_modelo"])
    final = d["direccion_final"]
    out = {"plazo":fila["plazo"],"t":origen,"hasta":hasta,"pausa":bool(d["contexto_motivo"]),
           "modelo":modelo==lado if modelo and lado else None,
           "final":final==lado if final in ("sube","baja") and lado else None,
           "error_inicio":abs(real-inicial)}
    for clave in ("mediana","precio_estimado"):
        if d[clave] is not None:
            out["error_"+clave]=abs(real-d[clave])
    return out
