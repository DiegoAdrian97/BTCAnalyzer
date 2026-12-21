# Validación del motor de BTC Analyzer

Cada cierre incorpora al cálculo de distancia solamente retornos cuyo plazo ya venció. Los primeros 39 retornos no bastan para estimar los percentiles. El equipo de expertos conserva pesos compartidos. Cierre y primer toque ahora tienen calibraciones distintas. Para cada objetivo se minimiza la suma de errores cuadráticos más `(h/4) × (factor − 0,25)²` entre 0 y 1. La penalización crece con el solapamiento. El factor inicial de 0,25 y el mínimo de 40 casos efectivos son decisiones conservadoras que deben revisarse con historial nuevo.

El Brier por objetivo compara al equipo y a la frecuencia histórica en las mismas observaciones. Se excluyen del Brier de primer toque los casos sin toque o con ambos objetivos alcanzados en la misma vela. El indicador combinado se mantiene para comparar con versiones anteriores. La señal del equipo exige superar la base y el 50/50 con al menos 40 × h observaciones. El margen de Wilson se refiere a la frecuencia de casos parecidos, no es un intervalo predictivo del modelo.

El modelo de dirección de BTC de 1 y 4 horas conserva sus coeficientes y su umbral propio. Se descarta si su ventaja o el límite inferior del IC90 no son positivos, o si los datos horarios son discontinuos. Una medición en vivo desfavorable con muestra suficiente bloquea el sesgo de cierre. El registro local incluye probabilidades del 50 % en el Brier y las excluye de aciertos de dirección.

## Repaso histórico del equipo con velas horarias

Datos públicos de [Binance, BTCUSDT perpetuo](https://data.binance.vision/?prefix=data/futures/um/monthly/klines/BTCUSDT/1h/). Se usó 2024–2025 para desarrollar y comparar variantes y se reservó enero–agosto de 2026 para la comprobación. Seis ventanas de 8.760 velas terminan a intervalos de 940 horas desde el final de agosto. Cada una aporta las últimas 940 predicciones con resultado tras 60 de arranque. Los vencimientos se solapan y las observaciones no son independientes.

| Plazo | Casos | Brier anterior (216076b) | Brier nuevo |
| --- | ---: | ---: | ---: |
| 1 h | 5640 | 0,2498795 | 0,2497906 |
| 4 h | 5640 | 0,2506642 | 0,2502114 |
| 24 h | 5640 | 0,2513696 | 0,2503979 |

Menor es mejor. Solo 1 h queda por debajo del 0,25 del 50/50 y por poco. El repaso anterior usaba información futura en los niveles. Esta comparación descriptiva no demuestra significación, rentabilidad ni el rendimiento de la app en vivo. Se evalúa exclusivamente el equipo horario antes del modelo de dirección, los filtros y los ajustes en vivo. Falta seguir por versión los resultados del pronóstico final y la cobertura de rangos.

Para repetir, colocar los 32 ZIP mensuales de enero de 2024 a agosto de 2026 en un directorio y ejecutar `python pruebas/brier_horario.py /ruta/a/zip`. Para comparar con el código anterior, copiar el mismo script en pruebas/ de una copia del repositorio en 216076b y repetir allí. La regresión sintética sin red se ejecuta con `python pruebas/integridad.py`.
