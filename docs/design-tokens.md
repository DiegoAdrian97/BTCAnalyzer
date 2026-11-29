# Design tokens (relevados del código, nov 2026; tema "Cabina fina" + Liquid Glass)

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
- Fuente del sistema: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui, Roboto, "Helvetica Neue", Arial, sans-serif` (SF Pro en iPhone, Segoe UI en Windows). `--font-anthropic-sans`, `--font-cifras`, `--serif` y `--sans` apuntan a la misma; sin mono ni `font-stretch`. `lib/instrument-sans-var.woff2` quedó sin uso.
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
