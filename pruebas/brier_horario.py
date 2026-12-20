"""Repaso del ensamble horario. Ejecutar con un directorio de ZIP mensuales de Binance."""
import csv
import io
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import aprendizaje as apr
import indicadores as ind


def leer(carpeta):
    datos = []
    for mes in range(32):
        ruta = carpeta / f"BTCUSDT-1h-{2024 + mes // 12}-{1 + mes % 12:02d}.zip"
        with zipfile.ZipFile(ruta) as z, z.open(ruta.stem + ".csv") as archivo:
            for r in csv.reader(io.TextIOWrapper(archivo)):
                if r[0].isdigit():
                    datos.append([int(r[0]), *map(float, r[1:6])])
    if len(datos) != 23376 or any(b[0] - a[0] != 3600000 for a, b in zip(datos, datos[1:])):
        raise ValueError("Serie horaria incompleta o duplicada")
    return datos


def medir(datos, h):
    errores = []
    for fin in range(len(datos), len(datos) - 6 * 940, -940):
        bars = datos[fin - 8760:fin]
        c = [b[4] for b in bars]
        args = bars, 60, ind.ema(c, 50), ind.ema(c, 200), ind.rsi(c), ind.macd(c)[2]
        apr.REGISTRO = []
        try:
            apr.aprender(bars, apr.combos(apr.rasgos(*args)), h, 200, apr.continuos(*args))
            if len(apr.REGISTRO) != 940:
                raise ValueError("Cambió la ventana evaluada")
            errores.extend((p - y)**2 for p, y, *_ in apr.REGISTRO)
        finally:
            apr.REGISTRO = None
    print(f"{h} h · n={len(errores)} · Brier={sum(errores)/len(errores):.7f}")


if __name__ == "__main__":
    serie = leer(Path(sys.argv[1]))
    for horizonte in (1, 4, 24):
        medir(serie, horizonte)
