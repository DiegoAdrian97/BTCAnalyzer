# BTC, XRP y SOL desde el inicio de cada archivo de Binance

Se evaluaron 4.680.519 velas de cinco minutos de pares USDT hasta el 20 de diciembre de 2026 inclusive (UTC). [Cobertura por mercado](historia/datos.csv). La historia comienza en la primera vela disponible en estos archivos. Queda fuera lo negociado antes en otras plazas. Spot y futuros se procesaron por separado.

## Decisión

Conservar el motor actual. La ventaja en probabilidades frente a una referencia neutral no garantiza una mejora frente al sistema que ya se usa. La propuesta queda en el laboratorio, sin cambios de modelos publicados ni de señales en producción.

| Futuros, 2025–2026 | BTC | XRP | SOL |
|---|---:|---:|---:|
| Reversión 5 min, señales | 54,02 % (39.288) | 53,26 % (34.318) | 53,91 % (33.032) |
| Reversión 15 min, señales | 54,11 % (39.364) | 53,14 % (34.565) | 53,89 % (33.399) |
| Modelo horario, señales | 55,68 % (2.105) | 55,63 % (1.600) | 56,12 % (1.625) |
| Modelo 4 h, señales | 55,59 % (1.315) | 48,23 % (678) | 52,84 % (1.283) |

Los modelos de 4 h de XRP y SOL son experimentales. La medición horaria reproduce la familia de modelos con reentrenamiento mensual. No son señales emitidas en vivo. Los horizontes y filtros tienen coberturas distintas.

- **5 y 15 min.** Se mide la posición del último cierre en el rango máximo–mínimo de 1, 3 y 12 velas, en escala de −1 a 1. Un rango plano aporta cero. La probabilidad de suba es 0,50 menos 0,04 veces la posición media, redondeada a milésimas. Hay señal desde tres puntos de diferencia con 50 %. En los seis cruces de activo y plazo, mejora el Brier frente a 0,50 tanto en [futuros](historia/futuros.csv) como en [spot](historia/spot.csv). En futuros las señales promedian entre 0,26 y 0,80 puntos básicos de movimiento favorable. Con 10 pb de costo hipotético por operación quedarían negativas. No se simularon ejecuciones ni posiciones simultáneas.
- **Comparación directa.** En la [muestra emparejada](historia/muestra.csv), los seis intervalos del cambio en Brier contra casos históricos incluyen cero. En [escenarios de 5 y 15 min](historia/rutas.csv), la primera ruta cae de 37,3 a 33,1 % en BTC, de 40,8 a 38,0 % en XRP y de 40,1 a 33,6 % en SOL. El Brier conjunto también empeora en las tres. Top 3 cubre tres de cuatro combinaciones de signos, sin exigir acertar nivel ni momento del giro.
- **1 h y 4 h.** [Validación temporal](historia/horas.csv) tras 24 meses iniciales, con separación de entrenamiento y evaluación por horizonte y calibración causal de la variante robusta. Referencia de frecuencia de suba del año anterior. Los tres modelos de 1 h mejoran el Brier en prueba con límite inferior positivo. En 4 h los tres intervalos incluyen cero. Las señales de 1 h pierden precisión respecto del tramo anterior, en especial BTC y XRP.
- **Contexto y precio.** El [filtro parcial](historia/contexto.csv) reproduce régimen, volumen y divergencia bajista del flujo comprador en futuros. Exigir además acuerdo con la reversión de 15 min reduce la cobertura y solo aumenta el acierto de SOL. En las señales originales de 1 h, el error absoluto medio del cuantil mejora frente a repetir el precio vigente en 0,27 pb para BTC, 0,91 para XRP y 0,47 para SOL. Es una diferencia pequeña. La prueba no reconstruye libro, noticias, calendario, interés abierto, financiación, pesos en vivo ni velas en formación. No mide el veredicto final completo de la interfaz.
- **Día, semana y 30 días.** La reversión carece de ventaja consistente frente a 0,50. Moderar al 20 % el desplazamiento de la mediana histórica tampoco reduce el error de manera uniforme. Hay solo 23 cortes mensuales por activo en la muestra reciente. BTC da 7 de 7 direcciones y 16 abstenciones, sin señales activas. Evitar extrapolar ese 100 %.

## Cómo leer los datos

Desarrollo termina antes de 2025, prueba comienza el 1 de enero de 2025. Se excluyen los pronósticos de desarrollo que vencen en prueba. Es un análisis retrospectivo exploratorio. El tramo reciente ya se usó en evaluaciones anteriores del proyecto. Spot y futuros están correlacionados. Queda pendiente una validación prospectiva independiente.

Los archivos de futuros se completaron con archivos diarios del 26 al 28 de febrero y 1 al 2 de abril de 2022 en XRP y SOL. No quedaron huecos. En spot se excluyeron 241 marcas de BTC fuera de la cuadrícula de cinco minutos. Se omiten ventanas que atraviesan discontinuidades, sin interpolar. Se agregan velas completas en UTC.

- Futuros y spot evalúan la propuesta en **cada** origen válido tras 12 velas del marco correspondiente. Se utilizan 5 min para 5/15/60 min, 30 min para 4 h, 4 h para un día y un día para 7/30 días. Los resultados se solapan.
- La muestra ejecuta tune y horizon_stats de la app desde 400 barras, cada cinco días más una vela para rotar horarios, y cada 7 o 30 días en plazos largos. En 1 h y 4 h representa el componente de casos previo a la sustitución por modelos horarios. Las columnas de precio se refieren siempre al motor de casos, con su intervalo del 80 %, incluso en la fila emparejada. Los escenarios comparan el orden probabilístico, sin condicionar la selección por veredicto.
- n excluye cierres idénticos, separados en planos. Acierto excluye además probabilidades de 50 %. Acierto de señal exige también superar el filtro. El Brier mide el error cuadrático de probabilidad incluyendo 50 % y excluyendo planos. La etiqueta de entrenamiento de los modelos horarios sigue el código original, donde un empate cuenta como ausencia de suba. El bruto incluye planos a retorno cero. Un punto básico equivale a 0,01 %.
- Mejora es la reducción porcentual relativa del Brier frente a referencia. IC del 90 % mediante 2.000 remuestreos de bloques móviles de aproximadamente una semana o dos horizontes, lo que sea mayor, con un mínimo de una observación. Son intervalos exploratorios sin corrección por múltiples comparaciones.

## Reproducción desde la raíz

Con las dependencias del proyecto, NumPy y scikit-learn, en Linux con siete procesos. Las descargas provienen de [Binance Vision](https://data.binance.vision/).

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python pruebas/historia_offline.py
python pruebas/descargar_historia.py /tmp/mercados
python pruebas/historia_total.py /tmp/mercados/futuros /tmp/mercados/spot /tmp/calculos /tmp/informe
```
