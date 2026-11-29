# Design tokens (relevados del código, nov 2026)

Página única: `dashboard/index.html` (~2.200 líneas de CSS al principio; el resto es JS). Sin tarjetas, el verde/rojo del mercado como único acento. Conteos de uso aproximados.
Capas, de base a final: tokens del host (`--cds-*`, `--color-*`; local los pone `analisis_btc.py` `LOCAL_SHELL`, en JS `generar_pagina.py`) → `:root` de `dashboard/index.html` (líneas 7-24) → alias de `.ab` (34-37) → capa `--t2-*` (tema "cabina", al final), que vuelve a pisar fondo, panel, texto y líneas.

## Color (valores finales en pantalla; claro / oscuro)
| Token | Claro | Oscuro |
|---|---|---|
| `--color-bg` (`--paper`) = `--t2-bg` | `#e9ecea` | `#060707` |
| `--color-panel` (`--panel`) = `--t2-panel` | `#ffffff` | `#0d1010` |
| `--color-fg` (`--ink`) = `--t2-ink` | `#101412` | `#e6ebe9` |
| `--color-fg-muted` (`--mute`) = `--t2-mute` | `#59635f` | `#8d9894` |
| `--color-border-line` (`--line`) = `--t2-line` | `#dfe3e1` | `#1a2120` |
| `--t2-line2` | `#cfd5d2` | `#252e2c` |
| `--t2-sunk` (hundido) | `rgba(16,20,18,.04)` | `rgba(255,255,255,.04)` |
| `--senal` (acento) | `--color-ok` si BTC sube en 24 h, `--color-bad` si baja (`data-mkt`); sin dato `#111111` | ídem; sin dato `#f5f5f7` |
| `--cds-border` | `#dcdce0` | `#2c2c31` |
| `--cds-chart-grid` | `#f2f2f4` | `#141417` |
| `--cds-surface-popover` | `#ffffff` | `#141918` |
| `--color-ok` (`--up`) | `#089981` | `#22ab94` |
| `--color-bad` (`--down`) | `#f23645` | `#f7525f` |
| `--color-warn` | `#c97a12` | `#f0b90b` |
| `--soft` / `--soft2` | fg 5 % / 9 % (`color-mix`) | ídem |
| `--vidrio` / `--vidrio-borde` / `--vidrio-fx` | panel / línea / `none` | ídem |
Cabina: sin vidrio ni manchas de fondo (`--vidrio-fx: none`, `.ab-amb` oculto), paneles planos con línea fina. Barra superior sticky de 64 px a todo el ancho (escritorio) con una línea de 2 px en `--senal` que barre cada 4 s (en celular, en el borde de la hoja; apagada con reduced-motion). Rótulos de sección en mayúscula, mono (`--cab-mono`: `ui-monospace, "SF Mono", "Cascadia Mono", "Segoe UI Mono", Menlo, Consolas, monospace`, 10.5px) y numerados con contador CSS; cifras condensadas (`font-stretch` 75-80 %, precio 78 %). Contraste del mute: 5,2:1 sobre bg y 6,2:1 sobre panel (claro); 6,8:1 y 6,4:1 (oscuro).
Verde y rojo validados para daltonismo (deuteranopia). Valores pisados de las líneas 7-24 (ya no se ven): fg `#111111`/`#f5f5f7`, muted `#6b6b70`/`#9a9aa2`, bg y panel `#ffffff`/`#000000`, line `#ececee`/`#1f1f23`.
Sombras: `--cds-shadow-popover` claro `0 1px 2px rgba(0,0,0,.06), 0 18px 44px -14px rgba(0,0,0,.25)`, oscuro `0 18px 44px -12px rgba(0,0,0,.9)`.

## Tipografía
- `"Instrument Sans"` variable (peso 400–700, ancho 75–100 %), alojada en `lib/instrument-sans-var.woff2`. `--font-anthropic-sans`, `--font-cifras`, `--serif` y `--sans` apuntan a la misma.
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
- Cabina: `--cab-r 12px` (panel), `--cab-rc 8px` (control, botón de ícono, botón principal); chips y pastillas 6px; círculos y punto en vivo siguen redondos.
- `--cds-radius: 14px` (en el dashboard; la base local dice 8px).
- Pill `999px` (29) · círculo `50%` (24) · 14px (20) · 3px (15) · 10px (14) · 12px (12) · 2px (11) · 6px / 4px (10).
