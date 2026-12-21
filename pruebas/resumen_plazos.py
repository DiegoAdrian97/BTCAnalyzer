"""MAE por horizonte. Incluye ventanas sin solapamiento y desglose anual."""
import json
import statistics
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from collections import defaultdict
from datetime import datetime, timezone

import analisis_btc as A


def errores(muestra):
    return [round(statistics.mean(abs(r[i]-r[4]) for r in muestra),2) for i in (3,5,6)]


if __name__ == '__main__':
    grupos = defaultdict(list)
    for linea in sys.stdin:
        r = json.loads(linea)
        grupos[tuple(r[:2])].append(r)
    print('tf h n [inicio,mediana,candidata] n_sin_solape errores_sin_solape por_año')
    for (tf,h), filas in grupos.items():
        fin = 0
        separadas = []
        anual = defaultdict(list)
        for r in sorted(filas):
            anual[datetime.fromtimestamp(r[2]/1000, timezone.utc).year].append(r)
            if r[2] >= fin:
                separadas.append(r)
                fin = r[2]+60000*h*A.TF_MIN[tf]
        print(tf,h,len(filas),errores(filas),len(separadas),errores(separadas),
              {a:errores(rs) for a,rs in anual.items()})
