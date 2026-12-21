# Prueba de precio de cierre en BTCUSDT

La mediana de casos similares sigue siendo la referencia. El candidato suma al precio inicial el ancho del rango por 0,65 por la diferencia entre la probabilidad de suba y 0,5. El coeficiente es una hipótesis de escala. Se limita al rango y se omite si este no rodea al precio. No cambia las probabilidades ni el centro usado al calibrar los intervalos.

## Reproducción

Con requirements.txt, NumPy y scikit-learn, ejecutar `OPENBLAS_NUM_THREADS=1 python pruebas/precio_cierre.py /ruta/zip`. Usar archivos mensuales de futuros UM de data.binance.vision con sus nombres originales BTCUSDT-INTERVALO-AAAA-MM.zip. Hasta noviembre de 2026 inclusive, desde enero de 2025 para 1h, marzo de 2026 para 30m y julio de 2026 para 5m. Salida CSV con horas, instante UTC en ms, precio inicial, cierre, porcentaje de suba, mediana, límites y estimación con respaldo en la mediana.

Se ajustó la logística sin taker antes de septiembre de 2026, con separación de dos horizontes. Se reconstruyeron las ventanas cerradas de 8640 velas cada cuatro horas. Septiembre fue exploratorio. Error absoluto medio en USDT en octubre y noviembre, 366 casos por plazo.

| Plazo | Mediana | Precio inicial | Alternativa |
| --- | ---: | ---: | ---: |
| 1 h | 190,056 | 187,206 | 189,341 |
| 4 h | 440,115 | 441,288 | 439,589 |

El efecto es pequeño y cambia de signo según el mes. Esta simulación no reproduce la vela parcial, el ajuste en vivo ni los coeficientes reentrenados después. En vivo, medir_vivo compara los tres precios sobre los mismos vencimientos sin solapamiento de los últimos 30 días, en puntos básicos del precio inicial. La serie de referencia en vivo es la que suministra medir_central (spot). El cambio requiere 100 casos, 14 días, datos recientes y más de 1 % de mejora frente a ambas referencias en cada mitad cronológica. Son criterios operativos, no una prueba estadística. Si dejan de cumplirse, vuelve la mediana. La medición reconstruye la alternativa con el precio, la probabilidad y el rango crudo ya guardados. El CSV no identifica el modelo que originó esa probabilidad. Reproducir desde el servidor muestra la mediana histórica. El registro local también conserva la proyección activada.
