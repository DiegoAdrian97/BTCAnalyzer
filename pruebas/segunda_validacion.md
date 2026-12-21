# Segunda validación de BTC Analyzer

Comparación contra el merge del PR 6, commit 4928c18. BTCUSDT perpetuo de Binance, desde enero de 2025 hasta el cierre del 19 de diciembre de 2026 UTC. Datos e instrucciones de descarga en [dirección robusta](direccion_robusta.md). Se reutilizó la historia para revisar alternativas, por lo que esta comparación retrospectiva no equivale a una prueba prospectiva independiente.

## Precio de cierre en una hora

La estimación combina la probabilidad de suba con las magnitudes empíricas de los movimientos horarios de los últimos 30 días. Si la probabilidad del lado favorecido es m, se toma el cuantil 1 − 0,5/m de ese lado, incluyendo el cero como ancla. Cerca del 50 % la estimación queda muy cerca del precio inicial. Se mantiene la mediana de respaldo si faltan datos y se respeta la prioridad de un estimador aprobado en vivo. El cambio se aplica al modelo robusto de una hora.

Error absoluto medio en USDT. Para reconstruir la antigua mediana de casos similares se muestreó cada 16 horas, con los mismos orígenes y cierres para los tres cálculos. Los precios del candidato en esta comparación se tomaron antes de redondear para presentación.

| Año | Casos | Mediana anterior | Precio inicial | Cuantil nuevo |
|---|---:|---:|---:|---:|
| 2025 | 548 | 318,25 | 311,16 | 310,77 |
| 2026 | 529 | 221,48 | 217,23 | 217,28 |

El error conjunto pasó de 270,72 a 264,85 USDT, una reducción del 2,17 %. El cambio frente al precio inicial es pequeño y en la submuestra de 2026 fue ligeramente desfavorable. También se probaron todos los orígenes horarios disponibles con redondeo a un decimal. Frente al precio inicial, el error bajó de 304,26 a 303,30 USDT en 8760 casos de 2025 y de 220,53 a 220,21 en 8472 de 2026. Esta segunda prueba no reconstruye la mediana antigua. El motor en vivo también usa velas parciales y filtros de rendimiento que aquí no se simulan.

## Probabilidades y ventana de giro

Se moderó la dependencia de ambos signos hacia la referencia teórica en las dos combinaciones a cuatro horas. Se conservaron los porcentajes marginales y la escala original de los niveles condicionales. Una mezcla experimental de volatilidad de 4 y 24 horas empeoró el error del primer recorrido de 1 h / 4 h en ambos períodos y se descartó.

Se compararon las mismas 2190 emisiones en 2025 y 2118 en 2026 para cada par. Las ventanas usan extremos de cierre de 5 minutos, agrupan giros inversos reflejados y redondean al intervalo más cercano. La puntuación de intervalo al 60 % suma la amplitud y cinco veces la distancia del giro fuera de la ventana, en minutos. Menor es mejor en ambas métricas.

| Par y año | Brier conjunto anterior → nuevo | Puntuación de ventana anterior → nueva | Cobertura del giro anterior → nueva |
|---|---:|---:|---:|
| 15 min / 4 h 2025 | 0,740124 → 0,739649 | 137,65 → 135,38 | 67,04 → 67,27 % |
| 15 min / 4 h 2026 | 0,744196 → 0,743630 | 138,74 → 136,24 | 67,19 → 67,64 % |
| 1 h / 4 h 2025 | 0,726054 → 0,725780 | 125,03 → 123,41 | 68,37 → 63,40 % |
| 1 h / 4 h 2026 | 0,726122 → 0,725732 | 128,68 → 125,25 | 69,13 → 59,29 % |

Se evalúa el giro solo cuando en el mercado realmente se dieron signos opuestos. En 2026 hubo 890 y 732 de esos casos respectivamente. Para 1 h / 4 h la amplitud media bajó de 85,96 a 70,03 minutos, a costa de menor cobertura. El primer escenario y los tres mejores mantuvieron sus aciertos en 2025. En 2026 a 1 h / 4 h quedaron en 34,75 % y 82,77 %. A 15 min / 4 h perdieron un acierto de 2118 en cada métrica, de 31,78 a 31,73 % y de 78,42 a 78,38 %. El beneficio observado corresponde a la distribución de probabilidades, sin aumento de aciertos direccionales.

## Seguimiento prospectivo

El servidor Python guarda la primera observación de cada hora y plazo en SQLite, en ~/.local/share/btcanalyzer/contexto.sqlite3, fuera del directorio web. Guarda factores agrupados, régimen, volumen, probabilidad de cierre, dirección original y filtrada, motivo de pausa, vencimiento, precios y rutas disponibles. El archivo local depende de la persistencia del disco. No modifica ni sincroniza los CSV de GitHub. contexto_vivo.evaluar compara con un diccionario de cierres indexado por timestamp de cierre exacto, sin arrastrar precios. Las observaciones empiezan cuando el proceso público ejecuta la versión nueva. El despliegue web por sí solo no confirma que ese proceso se haya actualizado.

## Reproducción

Desde la raíz con las dependencias y los ZIP indicados en el informe anterior. D es la carpeta de los datos. La referencia se extrae del commit de main previo a estos cambios.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
git show 4928c18:trayectorias.py > /tmp/base6.py
python pruebas/tramos.py "$D" > /tmp/horasjoint
python pruebas/origenes.py "$D" > /tmp/cortos
python pruebas/comparar_cierre.py "$D" /tmp/horasjoint
python pruebas/cierre_horario.py "$D"
python pruebas/contrastar_rutas.py "$D" /tmp/base6.py /tmp/horasjoint /tmp/cortos
python pruebas/contexto_vivo_offline.py
python pruebas/robusta_offline.py
python pruebas/trayectorias_offline.py
```
