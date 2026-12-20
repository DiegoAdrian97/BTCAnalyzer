# Diseño de la interfaz actual

En celular, Mercado usa una portada propia (#pulse). Cada fila compara las probabilidades de cierre para un plazo y actualiza el pronóstico y los niveles. El historial de precios se abre desde Historial y métricas. En escritorio la navegación ocupa la cabecera. Mercado muestra el historial interactivo junto al comparador de plazos. Análisis reúne el indicador circular, las señales y el detalle técnico.

Tres vistas comparten una única instancia del motor y del gráfico. Mercado presenta la cotización, los últimos 48 cierres horarios y una perspectiva con el mismo porcentaje y tasa base del modelo. Gráfico abre las velas y herramientas; Análisis conserva las señales, posiciones y el detalle técnico. En móvil las opciones de conexión, vigilia y tema se agrupan en un menú y las alertas quedan en la cabecera.

La capa de estilos mobile-first en `dashboard/index.html` usa variables `--native-*` para las superficies y el indicador circular. Respeta el tema del sistema y las preferencias guardadas. Los datos del indicador circular se crean en `rsBarra` a partir de la misma probabilidad existente y no requieren una fuente adicional.

Prueba local sin mercado ni cuentas reales: `node pruebas/interfaz_mobile.js` (requiere Playwright y Chromium). Regenerar los archivos de la versión web con `python JavascriptVersion/generar_pagina.py`.

---

A continuación se conserva el relevamiento de la versión anterior como referencia histórica.

# Design tokens (relevados del código, nov 2026; tema "Cabina fina" + Liquid Glass)

La última capa es **Clima** (sección al final): en celular pisa todo lo de Cabina; en escritorio pisa colores de texto, vidrio y fondo.

Página única: `dashboard/index.html` (~2.200 líneas de CSS al principio; el resto es JS). Sin tarjetas, el verde/rojo del mercado como único acento. Conteos de uso aproximados.
Capas, de base a final: tokens del host (`--cds-*`, `--color-*`; local los pone `analisis_btc.py` `LOCAL_SHELL`, en JS `generar_pagina.py`) → `:root` de `dashboard/index.html` (líneas 7-24) → alias de `.ab` (34-37) → capa `--t2-*` (tema "cabina", al final), que vuelve a pisar fondo, panel, texto y líneas, y la capa final de vidrio (`--vidrio-*`).

## Color (valores finales en pantalla; claro / oscuro)
| Token | Claro | Oscuro |
|---|---|---|
| `--color-bg` (`--paper`) = `--t2-bg` | `#f2f3f5` | `#000000` |
| `--color-panel` (`--panel`) = `--t2-panel` | `#ffffff` | `#111413` |
| `--color-fg` (`--ink`) = `--t2-ink` | `#101412` | `#e6ebe9` |
| `--color-fg-muted` (`--mute`) = `--t2-mute` | `#59635f` | `#8d9894` |
| `--color-border-line` (`--line`) = `--t2-line` | `#e3e6e8` | `#1d2321` |
| `--t2-line2` | `#d3d8da` | `#2a3230` |
| `--t2-thumb` (pastilla activa de los plazos, base de la lente) | `#ffffff` | `#2a2f2e` |
| `--t2-sunk` (hundido) | `rgba(16,20,18,.06)` | `rgba(255,255,255,.07)` |
| `--senal` (acento) | `--color-ok` si BTC sube en 24 h, `--color-bad` si baja (`data-mkt`); sin dato `#111111` | ídem; sin dato `#f5f5f7` |
| `--cds-border` | `#dcdce0` | `#2c2c31` |
| `--cds-chart-grid` | `#f2f2f4` | `#141417` |
| `--cds-surface-popover` | `#ffffff` | `#141918` |
| `--color-ok` (`--up`) | `#089981` | `#22ab94` |
| `--color-bad` (`--down`) | `#f23645` | `#f7525f` |
| `--color-warn` | `#c97a12` | `#f0b90b` |
| `--soft` / `--soft2` | fg 5 % / 9 % (`color-mix`) | ídem |
| `--vidrio` / `--vidrio-borde` | panel / línea (sólidos: pantalla completa, vigilia, respaldo) | ídem |
| `--vidrio-v` / `-b` / `-p` / `-c` / `-h` | rellenos translúcidos: controles 62 % panel, barras 60 % bg, paneles 80 % panel, tarjetas 82 % panel, hoja móvil 74 % bg | ídem |
| `--vidrio-fx` / `--vidrio-fx-p` | `blur(24px) saturate(180%)` / `blur(20px) saturate(160%)` | ídem |
| `--vidrio-g` (borde especular), `-hi`, `-lo`, `-brillo`, `-sombra` | blanco `.95`→`.35`→gris `.22`; sombra `0 6px 22px -8px` | blanco `.45`→`.06`→`.14`; sombra `0 8px 28px -8px` |
| `--amb-a` / `--amb-b` (manchas de fondo `.ab-amb`) | `--senal` 14 % / azul `rgba(96,132,255,.12)` | `--senal` 18 % / azul `rgba(80,120,255,.14)` |
Cabina + Liquid Glass: fondo liso claro/negro con dos manchas radiales fijas, muy difusas y estáticas (`.ab-amb`, una en `--senal`; sin animación ni `will-change`, para no re-desenfocar los vidrios en cada cuadro en el iPhone; en celular `.ab-escena` es transparente para que se vean). Paneles sin borde duro (hilo especular con `inset` 1px: claro arriba a la izquierda, tenue abajo a la derecha), radio 20px en celular / 16px en escritorio. `backdrop-filter` en solo 5 elementos: la barra superior (`.ab-top-l` en celular, `.ab-top` en escritorio), `#grafico`, `#hoja`, `#mini` y `#arriba-btn` (los dos últimos solo aparecen al bajar); en reposo hay 3 visibles. Más el panel de activos cuando está abierto (`.ab-act-panel.on`). Controles chicos (plazos, chip de activo, botones de ícono) con relleno translúcido y borde de gradiente, sin desenfoque propio: un desenfoque anidado solo alcanza hasta el ancestro con filtro. Por la misma razón `#nt-pop` (dentro de la barra) es sólido. Sin vidrio en vigilia ni en pantalla completa. Respaldo: con `prefers-reduced-transparency: reduce` o sin `backdrop-filter` (`@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))`) los tokens `--vidrio-v/-b/-p/-c/-h/-m/-t` se redefinen como superficies sólidas y se oculta `.ab-amb`. Limitación: Safari (incluido iOS) todavía no soporta `prefers-reduced-transparency`, así que ahí el respaldo solo se activa si falta `backdrop-filter`; `--vidrio-m` es el relleno de `#mini` (93 % bg). Rótulos de sección en capitalización normal (13px, 600, `--t2-mute`), sin mono ni mayúsculas ni contador. Veredicto 30px (celular) / 34px (escritorio), peso 700, `-0.025em`. Precio en ancho normal, peso 700, `-0.035em`. Contraste de `--t2-mute`: 5,6:1 sobre bg y 6,2:1 sobre panel (claro); 7,1:1 y 6,2:1 (oscuro); peor caso sobre vidrio con la mancha de color debajo: 5,3:1 (claro) y 6,2:1 (oscuro).
Verde y rojo validados para daltonismo (deuteranopia). Valores pisados de las líneas 7-24 (ya no se ven): fg `#111111`/`#f5f5f7`, muted `#6b6b70`/`#9a9aa2`, bg y panel `#ffffff`/`#000000`, line `#ececee`/`#1f1f23`.
Sombras: `--cds-shadow-popover` claro `0 1px 2px rgba(0,0,0,.06), 0 18px 44px -14px rgba(0,0,0,.25)`, oscuro `0 18px 44px -12px rgba(0,0,0,.9)`.

## Tipografía
- Fuente del sistema: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui, Roboto, "Helvetica Neue", Arial, sans-serif` (SF Pro en iPhone, Segoe UI en Windows). `--font-anthropic-sans`, `--font-cifras`, `--serif` y `--sans` apuntan a la misma; sin mono ni `font-stretch`.
- Cifras tabulares: `font-feature-settings: "tnum" 1, "cv11" 1`.
- Base: `--cds-font-size-caption .78rem` (44 usos), `-body .95rem` (15), `-heading 1.08rem`, `-title 1.6rem`.
- Literales más usados (px): 13 (35), 12.5 (35), 11 (32), 12 (26), 11.5 (25), 10.5 (18), 13.5 (17), 14 (15), 15 (11). Precio gigante con `clamp()` (11 variantes, 4 con `!important`).
- Pesos: 600 (90), 650 (28), 500 (22), 700 (18), 400 (13), 800 (7), 550 (3), 750 (1).

## Espaciado
- Base: `--cds-gap-xs 4px · sm 8px · md 14px · lg 22px · xl 32px`; `--cds-pad-xs 4 · sm 8 · md 12 · lg 18 · xl 28`.
- Margen lateral: `--dash-gutter: clamp(12px, 3vw, 32px)`; ancho máx. `84rem`.
- gap literal: 6px (54), 8px (50), 10px (27), 2px (24), 4px (15), 12px (11).
- padding literal: 10px (48), 6px (39), 12px (36), 8px (34), 14px (29), 4px (26), 3px (21), 16px (19).

## Radios
- `--cab-r`: 16px (escritorio) / 20px (celular) en paneles; `--cab-rc 12px`; botón principal 14px; plazos, chip de activo, botones de ícono (círculos de 36px) y chips: 999px.
- `--cds-radius: 14px` (en el dashboard; la base local dice 8px).
- Pill `999px` (29) · círculo `50%` (24) · 14px (20) · 3px (15) · 10px (14) · 12px (12) · 2px (11) · 6px / 4px (10).

## Clima (nov 2026): la última capa de `dashboard/index.html` (reemplaza "Cabina mobile" y "Liquid Glass")
Estilo de la app Clima de Apple. Lo de arriba sigue valiendo para escritorio salvo lo que se pisa acá: `--t2-mute` oscuro pasa a `#b8c2be`, y desaparecen la Cabina plana y las manchas `--amb-a/b`.

### Fondo por estado del mercado
- `.ab-amb` (fijo, `z-index: -1`) tiene 3 capas hijas (`<i>`, `<i>`, `<b>`) que se funden con `opacity` (.9 s, sin animar el fondo): 1 = sube, 2 = baja, 3 = sin dato. La visible la elige `html[data-mkt]` (lo pone el observador de `#c24`). Oculto en vigilia.
- Cada capa: 3 manchas radiales (`120% 70% at 15% 0%`, `90% 60% at 100% 20%`, `100% 60% at 50% 55%`) más una base lineal. Tokens `--clima-{up|dn|nd}-{1,2,3,base}`.
- Oscuro: sube `#1a7b60` / `#0e5e7a` / `#0b3b33`, base `#0a2a26 → #020707`; baja `#8a2a3a` / `#5a1f6e` / `#3b0f17`, base `#1a0a0d → #070203`; sin dato `#2f4a66` / `#213a57` / `#16263a`, base `#0d1620 → #030507`. Claro: pasteles (menta/celeste, rosa/lavanda, gris azulado) sobre base clara.
- `meta theme-color` toma el primer color de la base según estado y tema (`abClimaBg`).
- Texto: `--hero-fg` (`#fff` oscuro, tinta en claro), `--hero-up`/`--hero-dn` para cifras sobre el fondo (oscuro `#3ddc97`/`#ff8f99`; claro `#05705d`/`#a8101f`). `--cds-chart-grid`: `rgba(255,255,255,.06)` oscuro, `rgba(16,20,18,.07)` claro.

### Receta del vidrio (tokens `--vidrio-*`)
- Radio 24 px; relleno `--vidrio-p/-c/-h` (oscuro: negro .22, para que el texto claro contraste; claro: blanco .55); borde especular de 1 px = `::before` con máscara y degradé `--vidrio-g` (claro arriba a la izquierda, tenue abajo); brillo `::after` `linear-gradient(115deg, --vidrio-glow, transparent 35%)`; sombra `inset 0 1px 0 --vidrio-in, --vidrio-sh`. Controles chicos (chip, círculos de 38 px, plazos): `--vidrio-v` + borde `--vidrio-bd`, activo `--vidrio-t`; sin degradé de borde (teñía el interior).
- Blur (`blur(28px) saturate(180%)`, `--vidrio-fx/-fx-p`): celular, solo en lo que flota (barra de pestañas, `#mini`, panel de activos); escritorio, además la barra, `#grafico` y la hoja. Las tarjetas del celular no llevan blur (rendimiento en iPhone). Los popovers (`#nt-pop`) son sólidos: un blur anidado no desenfoca lo de atrás.
- Fallback: `@supports not (backdrop-filter)` y `prefers-reduced-transparency` ponen superficies sólidas (`--vidrio-*` = `--t2-panel`/`--t2-bg`, fx `none`); el fondo Clima se mantiene.

### Estructura del celular (<1000 px, sin vigilia)
- `.ab` es una columna flex; `.ab-escena` y `.ab-hoja` pasan a `display: contents` (no hay escena sticky ni hoja que se arrastra; `#asa` oculto, `--asoma` sin efecto). Orden con `order`: barra y héroe (0), `#respuesta` (2), `#grafico` (3), `.ab-vista-btn` (4), resto de la hoja (5).
- Barra: sin placa; chip `#act-btn` y botones de 38 px de vidrio. El título "Analista BTC" queda solo para lectores de pantalla (oculto visualmente en todas las vistas, incluido su logo). `#act-borde` y `#arriba-btn` ocultos.
- Héroe (`#precio`): rótulo `#hero-k` ("Bitcoin · BTC/USDT", 15 px/600/75 %), precio `clamp(56px, 19.5vw, 76px)` peso 300, `letter-spacing: -.01em`, tabular; veredicto `#hero-verd` (24 px/600; el JS lo copia de `#rs-dir` con su clase sube/baja); línea "+x % hoy · −y % en 7 días" con `#c24` y `#c7`. Los dígitos del precio ya no tienen ancho fijo en em (se pisaban).
- Tarjeta de probabilidad: números Sube/Baja grandes (`.ab-pbar-n`, lo agrega `rsBarra`) y barra de 8 px con marcador blanco. `#rs-dir` queda solo para lectores de pantalla.
- Gráfico: `#chart` de alto fijo `clamp(260px, 52svh, 380px)`; plazos en una fila flex; herramientas en círculos de 36 px.
- Barra de pestañas `#tabbar` (fija, 64 px, `bottom: safe-area + 10px`, `z-index: 65`): Resumen (arriba), Gráfico (`#grafico`), Análisis (abre la vista completa y baja a `#esencial`), Alertas (abre `#nt-pop`, fijo y sólido). La activa sale de un IntersectionObserver. `#estado-app` y `.ab-toast` suben 84 px para no quedar debajo.

## Respuesta clara y simple (dic 2026): sobre Clima, solo tokens existentes
Enfoque "más claro y simple" para el héroe y `#respuesta`. No hay colores nuevos de marca; el único token nuevo es el ámbar de texto.

### Texto de color con contraste AA (>= 4,5:1)
- Regla: el **texto** de color usa `--hero-up` / `--hero-dn` / `--hero-warn`; el verde y rojo de marca (`--color-ok` #089981 / #22ab94, `--color-bad` #f23645 / #f7525f) quedan **solo en barras, marcas, rellenos y líneas del gráfico**.
- `--hero-warn` (nuevo): ámbar de texto para avisos. Claro `#8a5a00`, oscuro `#f0b90b`. Se define junto a `--hero-up/--hero-dn` (3 lugares: claro, oscuro automático y `data-theme="dark"`).
- Aplicado a: titular y línea del héroe, `.ab-rs-dir`, `.ab-rs-ciclo`, `.ab-rs-aviso`, soporte/resistencia del eje, niveles de la escalera, fichas (`.ab-v-ficha.up/.dn/.warn`), chips de señales, `.ab-bias`, `.ab-es-ciclo`, listas de señales y títulos de plazo.
- Plazos del gráfico (`#tfs`) y chips `#rs-plz`: texto `--t2-ink`; pastilla activa `--t2-thumb` (opaco; antes `--vidrio-t` daba ~3:1 en escritorio oscuro); fondo de la pastilla `--vidrio-p` (más oscuro en oscuro).
- Medido con el script de capturas (p10 del contraste de cada texto visible; 4,5:1 normal, 3:1 si es >= 24 px o >= 18,66 px en negrita): ver el resumen del cambio.

### Un color por lado en toda la app
Soporte = verde, resistencia = roja: eje de la tarjeta, escalera (los niveles; arriba del precio resistencia, abajo soporte), fichas `S`/`R` y las líneas "Soporte"/"Resistencia" del gráfico (antes se coloreaban por el sesgo y salían al revés). Objetivos y bordes del rango de la escalera van en tinta, con barra neutra (`--t2-ink` 55 %).

### Componentes nuevos (sin estilos genéricos)
- `#rs-plz` (`.ab-rs-plz`): chips 1 h · 4 h · 1 día · 1 sem · 1 mes en la cabecera de `#respuesta`, 34 px (área táctil de 44 px), 999px; sincronizados con `#tfs` (ambos llaman a `setPlazo`/`setTf`).
- `.ab-rs-ciclo`: chip de una línea con el ciclo ("Ciclo 6–12 meses: … · 34/100 (0 = barato)"), fondo `--t2-sunk`; el ciclo es el titular solo en 1 semana y 1 mes.
- `.ab-eje-sr`: renglón de soporte y resistencia con su % de distancia. Sobre la barra solo van mínimo, máximo y "ahora" (el mismo precio en vivo del héroe, `S.lastTick`).
- `--rs-alto` (460 px en celular, 400 px en escritorio): alto mínimo de `#respuesta` y de su esqueleto `#rs-skel`, para que al llegar el análisis no empuje el gráfico.
- Capitalización normal en los rótulos de sección también en celular (13 px, 600, `--t2-mute`).
- Error (`.ab-error`): sin `#vista-btn`, sin botones de herramientas del gráfico y sin la pestaña Análisis; la pastilla `#estado-app.es-error` hace salto de línea (ancho `max-content`).

### Textos
Una sola fuente de dirección por plazo (fila `plazo`: `veredicto` y `sube`); los puntos de `central` se muestran como "X a favor · Y en contra". "1 punto menos que lo normal", "US$ 250" para importes, horas sin "h" y un único "hasta las HH:MM".


## Vista completa y escritorio (dic 2026): solo tokens existentes
- **Por qué** (`#es-porque`): una sola lista, sin repetidos (`porQueNombre`), con el peso de cada señal (`.ab-es-peso`) y del lado que suma: "Suman a la suba" / "Suman a la baja". Resumen `.ab-es-res` coherente con `plazo.veredicto` ("Corto plazo: 1 a favor de la suba · 5 en contra → sin dirección clara"; los puntos son contexto, manda la probabilidad del plazo). El indicador que a ≤ 4 h se lee al revés lleva el aviso en el nombre. La tarjeta de la Parte 1 pasó a "Qué vigilar" (sin columnas de señales); en la Parte 2 la lista de movimiento se llama "Qué pesa en el movimiento".
- **Cifras de vivo** (`vivoPlazo`): contadores en casos efectivos (`n_ef`, no `n`); con ≥ 100, acierto ± `1,96·√(p(1−p)/n_ef)` en puntos y retorno **neto**; veredicto "con ventaja" / "poco confiable" / "peor que una moneda". Lo histórico se rotula "(backtest)". Estados "deriva" y "flojo" de las señales. `ventaja_vivo ≤ 0` con ≥ 100 casos: "en vivo no mostró ventaja (N casos)". "Rango adentro" usa `cobertura_vivo`/`cobertura_n` de la fila del plazo (rango mostrado).
- **Toca primero**: se rotula la distancia exacta (`p.distancia`): "llega antes a +US$ 25 que a −US$ 25"; las barras muestran ±US$, los precios redondeados van en el tooltip.
- **Partes 4 y 5**: `<summary>` con una línea ("En vivo: 49 % en 128 casos · poco confiable"); libros en tablitas `.ab-tabla` (cifras tabulares alineadas; `tablita()`); recuadros de `#tiles` con la cifra grande (`.ab-tile-v`), el contexto chico (`.ab-tile-c`) y 1 columna debajo de 400 px; noticias con la fuente y la hora en segunda línea; calendario sin cortes (estado debajo del nombre a < 480 px). El gráfico de calibración va detrás de "Cómo se calcula" y sus ejes salen a ≥ 11 px reales (12,5 px en el viewBox, ancho hasta 340 px).
- **Escritorio ≥ 1000 px con la vista completa**: `#grafico` queda `position: sticky; top: 80px` en la columna izquierda (alto máximo `100svh − 96px`, con scroll propio); en la vista simple, multi-gráfico, vigilia y pantalla completa no cambia.
- **Accesibilidad**: enlace `.ab-skip` "Saltar al análisis" (invisible hasta recibir foco; lleva el foco a `#respuesta`); pestañas del calendario y "más" con área táctil de 44 px por `::after`; "Ver todas (n)" de noticias de 44 px.
- **Contraste AA en toda la página**: texto de color con `--hero-up/--hero-dn/--hero-warn` también en los estilos en línea del JS (ventaja del aprendizaje, tabla por plazo, chip de escenario, línea de la Fed, cobertura por plazo); `@keyframes ab-rup/ab-rdn` (destello de los dígitos del precio) con `--hero-up/--hero-dn`; "▲" del toca-primero, "1▲ 1▼" del calendario (opacidad 1), `#mov-vol` y el subtítulo de "Detalle técnico" en `--t2-ink`.
- **Importes**: "US$ 6,1 M" (prefijo) en liquidaciones, ETF, delta, libros, calendario (`unidad: USD` → "US$ n"); `usdSg`/`usdTxt` arreglan los textos que llegan armados ("6,1 M USD") desde `analisis.js`.
- **Rendimiento**: ancho del sparkline y del eje de la respuesta cacheados con `ResizeObserver` (sin leer `clientWidth` después de escribir); sin `offsetWidth` para reiniciar `ab-fresh`; `drawEsencial` con firma (`cambio()`); series del gráfico siempre con `setData` (un `update` de la última vela fallaba con "Cannot update oldest data" al reconectar el socket y no mejoraba lo medido); `content-visibility: auto` + `contain-intrinsic-width/height` en las partes 4, 5 y 6 (con `contain-intrinsic-size` de un solo valor se fija también el ancho: no usarlo).
