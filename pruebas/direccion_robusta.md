# BTCUSDT · Evaluación de escenarios y dirección

Se usan cierres de futuros perpetuos de Binance hasta el 19 de diciembre de 2026 UTC inclusive. Los resultados corresponden a velas cerradas. En vivo pueden cambiar el precio, la vela parcial y la disponibilidad de fuentes. No se simulan órdenes, costes ni rentabilidad.

## Qué significa un caso

Los dos signos comparan el precio de cada cierre con el mismo precio inicial. Hay cuatro posibilidades. El modelo estima la correlación de los signos en hasta 360 bloques previos disjuntos y la modera hacia la correlación teórica de signos gaussianos con horizonte compartido. La distribución conjunta respeta ambas probabilidades marginales. Si la app muestra tres casos, mantiene la masa restante separada. El titular elige un recorrido compatible con los sesgos activos. Puede diferir del primero del gráfico o abstenerse por empate.

Los precios son medianas condicionadas a cada combinación, ajustadas por volatilidad reciente. Se requieren al menos 40 bloques y 10 ejemplos por ruta. Con 20 reversiones comparables se estima una ventana a partir de los percentiles 20 y 80 del instante del máximo o mínimo de cierre intermedio. Se redondea hacia afuera y se oculta si ocupa más del 65 % del plazo. Las rectas solo conectan dos estimaciones.

## Ensayo de cuatro horas

Se evaluaron 4.308 orígenes separados por cuatro horas por par. En cada origen se reconstruyó la probabilidad a 15 minutos con la receta de la app y las de 1 y 4 horas con modelos reentrenados mensualmente. La referencia combina los mismos marginales asumiendo independencia. El Brier multicategoría suma los errores cuadrados de las cuatro celdas, menor es mejor. Las tasas son sobre ambos signos correctos. Las dos filas de cada año comparten orígenes.

| Período y par | n | Primero independiente → conjunto | Tres independientes → conjuntos | Masa media de los tres | Brier independiente → conjunto |
|---|---:|---:|---:|---:|---:|
| 2025 · 15 min / 4 h | 2190 | 28,27 → 32,01 % | 75,43 → 79,59 % | 81,30 % | 0,74799 → 0,74012 |
| 2025 · 1 h / 4 h | 2190 | 31,64 → 35,75 % | 74,06 → 82,88 % | 84,30 % | 0,74620 → 0,72605 |
| 2026 · 15 min / 4 h | 2118 | 29,08 → 31,78 % | 75,69 → 78,42 % | 80,79 % | 0,74967 → 0,74420 |
| 2026 · 1 h / 4 h | 2118 | 30,83 → 34,75 % | 73,14 → 82,77 % | 84,15 % | 0,74865 → 0,72612 |

En 2026, al respetar las restricciones del titular y omitir empates, se emitieron 1997 y 2012 escenarios con 32,00 % y 34,64 % de acierto respectivamente. Entre las alternativas visibles de suba a 15 minutos y baja a 4 horas hubo 902 apariciones. En 195 se cumplieron ambos signos y en 128 también cayó el máximo dentro de la ventana. Las ventanas son condicionales.

El ajuste de volatilidad redujo el error absoluto medio del nivel a 4 horas del primer escenario en 2026 de 540,31 a 527,77 USDT (15 min / 4 h) y de 549,16 a 535,44 USDT (1 h / 4 h). Repetir el precio inicial obtuvo 450,00 USDT. Se conservó la mediana de la app como estimación principal. El gráfico representa alternativas condicionadas. La selección de tres entre cuatro cubre muchos resultados incluso por azar.

## Dirección y contexto

La variante logística escala los retornos por volatilidad, limita extremos e incorpora la ubicación del cierre. Se entrena con historia creciente, purga y embargo de un horizonte. La pendiente de calibración usa hasta 180 días de resultados ya vencidos, con actualización diaria en el ensayo y semanal al publicar el modelo. Para promover 1 h se exige Brier inferior a 0,25 y mejora positiva en el límite inferior del IC90 por bloques semanales sobre dos años frente al modelo previo y la tasa histórica.

Entre enero de 2025 y noviembre de 2026, 16.776 pronósticos de 1 h pasaron de 52,06 % a 52,56 % de acierto y de 0,249609 a 0,249000 de Brier. La reducción relativa estimada fue 0,244 % (IC90 de 0,124 a 0,354 %). A 4 h, 16.773 casos pasaron de 52,09 % a 52,67 %, con IC90 de la mejora del Brier de −0,122 a 0,221 %. Se mantuvo el anterior a 4 h. Son todos los cierres, incluidas probabilidades débiles.

El diseño de calibración tuvo en cuenta esa comparación. En la reserva del 1 al 19 de diciembre, el nuevo modelo de 1 h acertó 50 % de 456 casos y obtuvo Brier 0,25158 frente a 0,25618 del anterior. No superó la referencia constante del 50 %. El ensayo conjunto posterior es retrospectivo y exploratorio.

El contexto puede pausar la dirección sin cambiar la probabilidad de cierre. Se agrupan derivados, flujo, liquidez, Fed y ciclo según horizonte y pesos vigentes. Se considera también el régimen, el volumen y los eventos de alto impacto. El replay parcial de 1 h con régimen, volumen y divergencia de CVD pasó de 1122/2007 a 1119/2004 antes de diciembre y de 32/62 a 32/61 en diciembre. Cuatro cambios no bastan para probar mejora. Las pruebas históricas conjuntas excluyen los filtros en vivo sin archivo completo, calendario, posicionamiento y libro histórico. No se rellenan con datos actuales.

## Reproducción

En Linux con Python 3.12, Node, requirements.txt, numpy y scikit-learn. En D guardar los ZIP originales sin extraer de [Binance](https://data.binance.vision/?prefix=data/futures/um/monthly/klines/BTCUSDT/) con nombre BTCUSDT-intervalo-fecha.zip. Usar mensuales de 1h desde enero 2021 y 5m desde enero 2024 hasta noviembre 2026 y diarios de ambos del 1 al 19 de diciembre 2026.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python pruebas/trayectorias_offline.py
python pruebas/robusta_offline.py
python pruebas/contexto.py
python pruebas/validar_direccion.py "$D"
python pruebas/replay_contexto.py "$D"
python pruebas/validar_plazos.py "$D" | python pruebas/resumen_plazos.py
python pruebas/origenes.py "$D" > /tmp/cortos
python pruebas/tramos.py "$D" > /tmp/horasjoint
python pruebas/medir_trayectorias.py "$D" /tmp/horasjoint /tmp/cortos
python pruebas/otros_pares.py "$D" /tmp/horasjoint
```

## Otras combinaciones

Resultados de enero 2025 al 19 de diciembre de 2026 con ventanas sin solapamiento dentro de cada par. El par corto se muestreó cada 24 h y 5 min para rotar la hora. Los otros pares usan el paso del horizonte largo.

| Par | Casos | Primero independiente → conjunto | Acierto de los tres |
|---|---:|---:|---:|
| 5 min / 15 min | 716 | 34,50 → 39,53 % | 84,64 % |
| 4 h / 1 día | 718 | 25,77 → 31,48 % | 83,01 % |
| 1 día / 1 semana | 102 | 29,41 → 32,35 % | 86,27 % |
| 1 semana / 30 días | 23 | 26,09 → 26,09 % | Solo 3 ternas con muestra suficiente |

En el ensayo separado de precios se hicieron 4941 estimaciones con seis tamaños de vela. La alternativa que acerca la mediana al precio inicial redujo el MAE diario de 1443,78 a 1427,17 USDT con velas de 4 h. Repetir el precio inicial dio 1424,41 USDT. A 15 min, la alternativa empeoró de 131,97 a 132,57 USDT. No se aplicó ese reemplazo global.
