# Pronósticos al cambiar la hora

Los modelos de 1 h y 4 h se entrenan con velas completas. En la aplicación la última vela puede tener segundos. Si acaba de abrir, las posiciones del cierre, el impulso y los balances pueden saltar sin que haya cambiado apreciablemente el precio.

## Cambio aplicado

En el modelo robusto de una hora de BTC y SOL se calcula una segunda probabilidad durante los primeros cinco minutos. Se prolonga la última vela cerrada con el precio y los extremos actuales, sin sumar volumen incompleto. Su peso baja linealmente del 100 % al 0 % durante cinco minutos. El resto corresponde al cálculo previo. Desde el minuto 5 se usa el cálculo original. La transición conserva los umbrales y las pausas, incluida cualquier alerta de régimen de ambas estimaciones. No se modifica el pronóstico de 4 h ni el de XRP.

El registro local en Python y en el navegador conserva la precisión del precio de origen de las nuevas entradas. Si el precio final coincide, se evalúa el intervalo pero se excluye el empate del acierto direccional y del Brier binario. Los precios ya redondeados en registros anteriores no se pueden recuperar.

## Pruebas y resultados

Se usó el histórico de futuros USDT de Binance de la PR #9. Los modelos logísticos se vuelven a entrenar por mes, con la separación temporal de direccion_robusta y calibración sobre predicciones ya vencidas. Se reproduce la política vigente al corte, con un especialista semanal para BTC. La comparación mantiene fijos los mismos modelos y los mismos precios de origen en las dos variantes. No reproduce los parámetros publicados en cada fecha, las pausas de información externa ni el registro de operaciones reales.

1. [Barrido cada cinco minutos](reloj.csv). Entre el 01/01/2025 y el 20/12/2026 UTC se compararon 828.208 pares de pronósticos, incluyendo empates. Se contrastó la vela parcial con la reconstrucción de horas móviles completas sobre velas de 5 minutos. Se limitaron los antecedentes a 720 horas para esta prueba. El cambio general no dio una mejora consistente. El principal problema apareció al comenzar la hora.
2. [Apertura minuto a minuto](apertura.csv). Se usaron velas de un minuto para comparar la versión anterior con la transición en los minutos 0 a 4, conservando 721 horas anteriores. Se evaluó el precio exactamente 60 minutos después y también el cierre que registra la interfaz con la vela activa, a los 65 minutos desde el inicio de esa hora. Se exige que ambos resultados estén disponibles. Se reutilizó el período de exploración, por lo que hace falta seguimiento prospectivo.

| Señales al inicio de la hora, vencimiento a 60 min | Anterior | Transición | Cambio relativo favorable en Brier e intervalo del 90 % |
|---|---:|---:|---:|
| BTC | 54,32 % de 15.001 | 55,36 % de 12.042 | 0,228 % [0,165 a 0,298] |
| SOL | 53,80 % de 6.653 | 54,82 % de 6.733 | 0,060 % [0,015 a 0,108] |
| XRP | 53,69 % de 6.798 | 53,88 % de 7.252 | 0,058 % [0,020 a 0,097] |

Son lecturas que superan el umbral antes de los filtros de contexto. Las cinco lecturas por hora se solapan y no son operaciones independientes. El Brier usa todos los cierres con movimiento, con 2.000 remuestreos por bloques semanales agrupando las lecturas de cada hora. Los intervalos son exploratorios, sin corrección por ensayos múltiples. El acierto de BTC aumenta con menor cobertura. SOL mejora en ambos años, aunque el intervalo de 2026 por separado cruza cero. En XRP el acierto de 2026 cae de 51,46 a 49,74 % y empeora el Brier, por lo que se mantiene el modelo anterior.

El error medio absoluto del precio estimado por cuantil se expresa en puntos básicos antes del redondeo visual. La simulación neta toma la primera señal disponible sin solapar posiciones y resta 2 pb totales por operación. A 60 minutos BTC pasa de −2,30 a −1,52 pb y SOL de −0,63 a +1,55 pb. Son supuestos de ejecución a cierre, sin modelar financiación, latencia ni profundidad. La simulación no demuestra rentabilidad.

## Reproducción

Desde la raíz, con las dependencias de la PR #9 y Node. El primer directorio admite reutilizar los ZIP de futuros de esa prueba. El segundo conserva las matrices temporales y el tercero recibe los dos CSV.

```bash
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
python pruebas/reloj_offline.py
python pruebas/reloj.py /tmp/mercados /tmp/modelos /tmp/informe
```
