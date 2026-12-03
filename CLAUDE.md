# BTCAnalyzer — analista de mercado de BTC (Python + dashboard web + versión JS para iPhone/Vercel)

Responder en español rioplatense, corto. Forma de trabajo: `.claude/rules/forma-de-trabajo.md`.

## Comandos (Python 3.12, como Render y CI; única dependencia: ccxt)
- Setup: `python -m venv .venv` y `.venv\Scripts\pip install -r requirements.txt`.
- Dev: `.venv\Scripts\python analisis_btc.py --vivo` → http://127.0.0.1:8765. Flags: `--vivo N` (seg), `--servidor` (0.0.0.0 + `PORT` + `VIVO_CLAVE`, como Render), `--nota archivo`, `--abrir`.
- Build: no hay. Después de tocar `dashboard/index.html` corré `python JavascriptVersion/generar_pagina.py`.
- Opcional: `npm i -g esbuild` para que generar_pagina.py minifique el JS (sin esbuild queda sin minificar).
- Tests: no hay pytest ni linter. Son scripts en `pruebas/` que corre `.github/workflows/paridad.yml`: `python pruebas/{paridad,sesgo,triples,figuras_objetivos,calendario,tasas_fed,track_vivo}.py` y `node pruebas/{widget_api,vercel_json}.js`.
- Windows: `python` a secas no existe (alias de la Store): usá `.venv\Scripts\python`. Sin UTF-8 las pruebas dan falsos "Python y JS difieren" (cp1252); `.claude/settings.json` ya pone `PYTHONUTF8=1`.
- Velocidad: `node pruebas/celular_lento.js [3g|4g|lejos]` (ver README, "Optimizaciones de velocidad").

## Trampas
- `JavascriptVersion/index.html` y `p-<huella>.css/.js` son generados: nunca editarlos a mano.
- Los tokens base `--cds-*` y `--color-*` se definen dos veces, con diferencias, en `analisis_btc.py` (`LOCAL_SHELL`) y `JavascriptVersion/generar_pagina.py`: revisá los dos. En claude.ai los pone el host. `dashboard/index.html` pisa colores, fuente y radio en su propio `:root`.
- Paridad Python = JS: la lógica de análisis existe en `.py` y en `JavascriptVersion/*.js`. Un cambio va en los dos lados (lo verifica `pruebas/`).
- Bots de GitHub Actions commitean a `main` cada pocas horas (track.json, modelos, resultados): siempre `git pull --rebase` antes de pushear. Las ramas `archivo` y `medicion-monedas` son de los bots.
- Repo público. El plan de compras (`plan_compras.json`) vive en el privado `DiegoAdrian97/BTCAnalyzer-plan`: editarlo ahí, nunca copiarlo acá ni a la página.
- Al crear u optimizar páginas: aplicar la checklist de la skill personal `optimizar-web` (sincronizada desde claude.ai, no está en el repo). Medir antes y después.

@docs/design-tokens.md
