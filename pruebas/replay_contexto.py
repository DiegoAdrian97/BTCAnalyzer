"""Reproducción parcial a 1 h. No sustituye las fuentes en vivo ausentes."""
import sys
from pathlib import Path
from validar_direccion import M, dr, leer, ms
import aprendizaje as apr
import analisis_btc as A
import indicadores as ind

if __name__ == "__main__":
    bars = leer(Path(sys.argv[1]),"1h",flujo=True)
    v = M.armar([b[:6] for b in bars])
    r = dr.medir(v,*M.rasgos(v),1)
    reg = apr.regimenes(bars,ind.ema([b[4] for b in bars],200))
    for ini,fin in [(ms(2025,1),ms(2026,12)),(ms(2026,12),ms(2027,1))]:
        antes, despues = [], []
        for j,i in enumerate(r["idx"]):
            t,p = int(r["t"][j]),r["candidata"][j]
            if not ini <= t < fin or abs(p-.5)<r["u_candidata"][j]:
                continue
            cvd = ind.flujo_senales(bars[i-24:i+1],[],t)["cvd_div"]
            volumen = bars[i][5]/(sum(b[5] for b in bars[i-20:i])/20 or 1)
            pron = dict(tabla="plazo", plazo="1 hora", t_hasta=t+M.HMS,
                        veredicto="Sesgo alcista" if p>.5 else "Sesgo bajista")
            c = dict(tabla="central", plazo="1 hora", tf="1h", regimen_actual=apr.REGIMENES[reg[i]],
                     volumen_actual=volumen, direccion_silenciada=False,
                     contexto_puntos={"flujo":-1} if cvd=="bajista" else {})
            A.integrar_contexto([pron,c],t)
            antes.append((p>.5)==r["y"][j])
            if c["direccion_final"]!="neutral":
                despues.append(antes[-1])
        print(ini, "antes",sum(antes),len(antes),"después",sum(despues),len(despues))
