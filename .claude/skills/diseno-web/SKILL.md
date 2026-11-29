---
name: diseno-web
description: Usala al crear o rediseñar una página, pantalla o componente web. Fija una dirección estética, usa los tokens del proyecto y verifica con capturas antes de terminar.
---
# Diseño web con dirección

## 1. Brief (antes de escribir código)
Si falta algo, preguntalo todo en un solo mensaje:
- Propósito y público de la pantalla
- Tono en 3 palabras (ej.: cálido, artesanal, directo)
- Referencia visual (captura o URL) y qué tomar de ella
- Qué evitar

## 2. Dirección
Proponé 2 direcciones de 4 líneas cada una (tipografía, paleta, layout, un detalle distintivo) y esperá la elección.
Evitá los defaults genéricos: Inter o Roboto solas, degradés violetas, hero centrado con tres cards iguales, sombras en todo.

## 3. Tokens
Usá los tokens del proyecto (docs/design-tokens.md o variables CSS). Si no existen, crealos primero: colores con contraste AA, escala tipográfica, espaciado en múltiplos de 4 u 8, radios y sombras. Nunca valores sueltos en los componentes.

## 4. Implementación
Mobile first. Incluí estados vacío, carga, error, hover y foco visible. Un solo elemento principal por pantalla.

## 5. Verificación visual (obligatoria)
Con Playwright, capturas a 375 px y 1440 px. Comparalas con la referencia y listá diferencias concretas. Corregí y repetí, máximo 3 vueltas. Mostrá la captura final.

## 6. Cierre
Revisá contraste AA, navegación con teclado y textos alternativos. Después pasá el diff por el subagente reviewer.
