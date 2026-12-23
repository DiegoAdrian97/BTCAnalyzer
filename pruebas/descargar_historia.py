"""Archivos públicos de Binance Vision para historia_total.py."""
from concurrent.futures import ThreadPoolExecutor
from http.client import IncompleteRead
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen
from zipfile import BadZipFile, ZipFile
import shutil
import sys
import time


def archivos(root):
    for mercado, ruta, comienzos in [
        ('spot', 'spot', [(2017, 8), (2018, 5), (2020, 8)]),
        ('futuros', 'futures/um', [(2020, 1), (2020, 1), (2020, 9)]),
    ]:
        for s, (anio, mes) in zip(('BTC', 'XRP', 'SOL'), comienzos):
            meses = [f'{i//12}-{i%12+1:02}' for i in range(anio*12+mes-1, 2026*12+11)]
            dias = [f'2026-12-{i:02}' for i in range(1, 21)]
            if mercado == 'futuros' and s != 'BTC':
                dias.extend('2022-'+d for d in ('02-26', '02-27', '02-28', '04-01', '04-02'))
            for tipo, fechas in [('monthly', meses), ('daily', dias)]:
                for fecha in fechas:
                    nombre = f'{s}USDT-5m-{fecha}.zip'
                    url = f'https://data.binance.vision/data/{ruta}/{tipo}/klines/{s}USDT/5m/{nombre}'
                    yield url, root/mercado/nombre


def descargar(item):
    url, destino = item
    if destino.exists():
        return
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix('.part')
    for intento in range(3):
        try:
            with urlopen(url, timeout=60) as entrada, tmp.open('wb') as salida:
                shutil.copyfileobj(entrada, salida)
            with ZipFile(tmp) as z:
                if z.testzip() is not None:
                    raise ValueError(url)
            tmp.replace(destino)
            return
        except (OSError, IncompleteRead, BadZipFile, ValueError) as e:
            if isinstance(e, HTTPError) and e.code == 404:
                # No se reintenta. Un diario sin publicar se saltea (los asserts de continuidad
                # avisan si hacía falta); un mensual faltante corta para no dejar huecos en spot.
                if '/daily/' not in url:
                    raise
                print('falta', url, file=sys.stderr)
                return
            if intento == 2:
                raise
            time.sleep(2**intento)


if __name__ == '__main__':
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(descargar, archivos(Path(sys.argv[1]))))
