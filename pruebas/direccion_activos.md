# Dirección por activo · XRP y SOL

La aplicación web elige por moneda y horizonte. Las velas, coeficientes, umbrales y probabilidades de referencia son propios. Si un modelo no pasa la validación del símbolo se mantienen los casos históricos del activo. El registro en el navegador conserva contexto y probabilidades en la entrada de cada vela por mercado. El servidor Python principal sigue recolectando BTC. La evaluación de XRP y SOL en Python recibe las velas de cada activo explícitamente.

## Selección y límites

Se utilizaron 52.320 velas de una hora por moneda de los perpetuos USDT de Binance, del 1 de enero de 2021 al 20 de diciembre de 2026 inclusive. Se completaron las omisiones de los ZIP mensuales con los archivos diarios originales. La regresión logística incorpora impulso normalizado, balance de cierres de 3, 12 y 48 horas y posición del precio en el rango de 1, 4 y 12 horas. Los rangos se calculan a escala de cada activo, incluido XRP por debajo de un dólar.

Entrenamiento mensual con historia creciente, purga y embargo de un horizonte. La calibración usa solo resultados ya vencidos. En el laboratorio semanal se reevalúan ambos activos independientemente. Para activar un modelo se requieren dos años de pronósticos, Brier inferior a 0,25, pendiente positiva y límite inferior positivo del IC90 de mejora del Brier frente a la tasa histórica propia de 365 días. Se usan bloques semanales y 2000 remuestreos. El laboratorio en producción y la simulación tienen distinta frecuencia de actualización. Es una comparación retrospectiva, con variantes exploradas sobre esta historia.

| Mercado | Horizonte | Casos | Acierto de todos los cierres | Aciertos con señal | Brier | Selección |
|---|---|---:|---:|---:|---:|---|
| XRP | 1 h | 17520 | 51,62 % | 914 / 1655 | 0,249518 | Activo |
| XRP | 4 h | 17520 | 51,08 % | 476 / 908 | 0,250028 | Sigue el cálculo anterior |
| SOL | 1 h | 17520 | 52,36 % | 972 / 1739 | 0,249431 | Activo |
| SOL | 4 h | 17520 | 51,40 % | 687 / 1299 | 0,249890 | Sigue el cálculo anterior |

Las señales son las que superan el umbral del modelo antes de las pausas de contexto en vivo. Las observaciones de cuatro horas se solapan. Se probó también el balance de movimientos sobre BTC. Frente a la variante activa, los IC90 de mejora relativa del Brier incluyeron cero a 1 y 4 horas. BTC conserva sus coeficientes.

## Comparación con la app previa

Muestra de 353 orígenes por activo cada 49 horas desde enero de 2025. Se reconstruyeron los casos similares con velas de 5 y 30 minutos. Se comparan los mismos cierres y se calcula la dirección por encima o debajo del 50 % incluso cuando el titular se abstiene. A 1 h la versión previa no emitió sesgos en esta submuestra. El nuevo modelo emitió 39 para XRP (20 correctos) y 29 para SOL (22 correctos). No se reconstruyen eventos ni datos externos ausentes.

| Métrica de 1 h | XRP anterior → nuevo | SOL anterior → nuevo |
|---|---:|---:|
| Acierto de cierre | 52,12 → 51,84 % | 53,54 → 55,52 % |
| Brier | 0,249460 → 0,250021 | 0,249924 → 0,248269 |
| Error medio absoluto en USDT | 0,011578 → 0,011417 | 0,812705 → 0,807224 |

El error al repetir el precio inicial fue 0,011421 y 0,809093 respectivamente. En el gráfico de 1 h / 4 h se cambió solo la probabilidad de 1 h. El primer recorrido pasó del 37,68 al 37,96 % en XRP y del 38,53 al 36,83 % en SOL. La cobertura de los tres primeros pasó de 85,55 a 84,70 % en XRP y de 86,69 a 84,70 % en SOL. La ventaja frente a una tasa histórica simple no garantiza superar a la app anterior. No se simulan rendimientos de operaciones.

## Reproducción

Desde la raíz, con las dependencias del proyecto, numpy, scikit-learn y Node. H contiene los ZIP de XRPUSDT y SOLUSDT de 1 h desde enero de 2021 hasta noviembre de 2026 y diarios del 1 al 20 de diciembre de 2026. Agregar los diarios del 26 al 28 de febrero y 1 al 2 de abril de 2022 donde falten en los mensuales. C contiene los de 5 min desde junio de 2024 hasta la misma fecha de corte. Se leen los nombres originales de [Binance](https://data.binance.vision/?prefix=data/futures/um/).

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
python pruebas/entrenar_activos.py "$H" /tmp/modelos
python pruebas/comparar_activos.py "$C" > /tmp/anterior.jsonl
python pruebas/evaluar_activos.py "$H" /tmp/modelos /tmp/anterior.jsonl
python pruebas/pares_activos.py "$C" /tmp/modelos /tmp/anterior.jsonl
python pruebas/activos_offline.py
node pruebas/analisis_activos.js
```
