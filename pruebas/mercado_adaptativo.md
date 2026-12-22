# Aprendizaje semanal y control de vigencia

Experimento posterior a la PR #9. Se reutilizan los mismos meses de evaluación, por lo que los resultados son exploratorios. La comparación complementaria con la historia desde 2021 comparte el tramo reciente y no equivale a una validación independiente.

## Cambio en la aplicación

El proceso semanal que ya entrena la dirección de BTC, XRP y SOL evalúa también un ajuste de una hora. Solo se agrega a modelos robustos que ya pasaron su validación. La probabilidad resultante alimenta el veredicto, el precio por cuantil y los escenarios existentes. La interfaz indica el régimen y, desde 30 señales, la fracción de aciertos simulados en ese estado durante las últimas 13 semanas.

1. Se clasifica el desplazamiento logarítmico de 24 horas como alcista o bajista si supera en magnitud la raíz de la suma de retornos horarios cuadrados. Dentro de la banda se usa el especialista lateral.
2. Cada semana se reajusta una regresión regularizada con hasta 53 bloques semanales de etiquetas vencidas. Combina posición del cierre en cuatro rangos, impulso normalizado, balance de signos y volumen. La estimación local pondera 65 % el ajuste general de la moneda y 35 % el de su régimen. Se limita a 38–62 % y se promedia con la probabilidad del modelo robusto.
3. Sobre los últimos 730 días se exigen 17.000 cierres con cambio de precio, al menos 500 señales, conservar el 80 % de la cantidad de señales, no perder acierto, Brier menor a 0,25 y mejora frente al original con límite inferior positivo en el intervalo del 90 % por bloques semanales. El filtro decide por moneda en cada entrenamiento. La evaluación del modelo robusto de referencia se hace con reentrenamiento mensual y calibración diaria.
4. La probabilidad vuelve al motor anterior si el ajuste falta, tiene huecos de datos recientes o supera diez días. Una predicción vencida se pausa. También se pausa la dirección si el error cuadrático del régimen supera al 50/50 en más de dos errores estándar de los totales semanales, con al menos 240 observaciones del régimen. Es un control preventivo, con muy pocas activaciones históricas para acreditar una mejora por sí solo.

## Decisión con la historia de entrenamiento desde enero de 2021

Instantánea de velas de futuros agregadas a una hora hasta el cierre del 20/12/2026 UTC. En el trabajo semanal se descargan directamente las velas de una hora. Los parámetros, intervalos, conteos y alertas quedan en el campo adaptativo de [modelo_direccion.json](../JavascriptVersion/modelo_direccion.json). Los aciertos son previos a pausas de contexto.

| Moneda | Original | Adaptado | Decisión al corte |
|---|---:|---:|---|
| BTC | 1.183/2.114 (55,96 %) | 1.508/2.646 (56,99 %) | Activar |
| XRP | 913/1.649 (55,37 %) | 1.473/2.756 (53,45 %) | Conservar original, alerta bajista |
| SOL | 966/1.726 (55,97 %) | 1.110/1.971 (56,32 %) | Conservar original, intervalo inconcluso |

En XRP bajista hubo 29 aciertos en 68 señales recientes. El umbral de pausa se calcula con los errores probabilísticos de todas las horas del régimen. Los conteos son descriptivos. La alerta se revisa semanalmente.

## Comparación con la PR #9

Se procesaron 2.124.104 velas de futuros de cinco minutos desde el inicio disponible de cada serie, sin huecos. Desarrollo anterior a 2025 y prueba desde el 01/01/2025 hasta el 20/12/2026 UTC. Se excluyen etiquetas de desarrollo que vencen en 2025. Los porcentajes direccionales excluyen planos y abstenciones. Las señales seleccionadas pueden cambiar entre modelos. El Brier se compara sobre las mismas fechas.

- [Ajuste local de una hora](adaptacion/local.csv). BTC pasa de 55,68 % en 2.105 señales a 56,57 % en 2.639. El Brier mejora un 0,121 % relativo, intervalo del 90 % de 0,065 a 0,181 %. En XRP y SOL los intervalos cruzan cero. El tamaño de la muestra y el inicio de entrenamiento difieren de la tabla de activación.
- [Precio objetivo](adaptacion/objetivos.csv). Para las mismas señales originales se compara el error absoluto medio en puntos básicos del último cierre, el cuantil actual y el cuantil con probabilidad adaptada. BTC pasa de 37,013 a 37,009 pb, una diferencia mínima. XRP empeora y SOL mejora levemente. Se mantiene el método de cuantil.
- [Correlación dinámica](adaptacion/direccion.csv). La variante experimental mezcla al 50 % la referencia con especialistas que también usan correlaciones móviles de 168 velas, impulso y diferencias entre activos sincronizados. Antes del listado de cada par su retorno auxiliar es cero. Las referencias de 1 h y 4 h son las familias horarias de la PR #9, incluidas las experimentales de 4 h en XRP y SOL. En los otros plazos es la reversión de la PR #9, sin comparar directamente contra la app. Por eso no se habilita la variante cruzada. La columna mae_precio compara el último precio con una aproximación por volatilidad. El modelo horario seleccionado usa el cuantil.
- [Reversiones y tres rutas](adaptacion/rutas.csv). Se prueban seis pares de horizontes con al menos un día entre cortes y sin solapamiento del horizonte largo. Se ordenan las rutas con niveles disponibles de escenarios. ref usa las referencias anteriores, p la mezcla con correlaciones y local solo sustituye la hora. Se mide si los signos de ambos cierres respecto al origen difieren y se calcula el Brier de ese evento. No se evalúa un minuto exacto de giro. El top 3 de 5 a 15 minutos mejora para las tres monedas con la mezcla. En los demás pares hay retrocesos. Para BTC de 1 a 4 horas, local mejora el Brier conjunto de 0,728929 a 0,728023 pero el top 3 baja de 82,48 a 82,34 %. Se mantiene el orden por probabilidad. En semana–mes hay apenas 23 cortes por moneda y a menudo menos de tres rutas con suficientes casos.
- [Costos](adaptacion/costos.csv). Una operación a la vez por moneda, modelo y horizonte, entrada y salida a cierre, con planos incluidos. Se restan 2, 5 o 10 puntos básicos totales por ida y vuelta. En BTC horario el ajuste local pasa de 0,23 a 0,95 pb brutos y deja −1,05 pb con 2 pb de costos. No se simularon financiación, ejecución real ni cartera conjunta. La mayor precisión direccional no acredita rentabilidad.

El análisis en vivo también utiliza velas parciales, eventos, libro y otros controles ausentes en este histórico. Los intervalos no corrigen por múltiples ensayos. Es necesario observar señales nuevas para medir la generalización.

## Reproducir

Desde la raíz, con las dependencias de la PR #9 y Node. Los archivos de futuros descargados para esa PR se pueden reutilizar.

```bash
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
python pruebas/adaptativo_offline.py
python pruebas/descargar_historia.py /tmp/mercados
python pruebas/mercado_adaptativo.py /tmp/mercados/futuros /tmp/cache_adaptativo /tmp/informe
```
