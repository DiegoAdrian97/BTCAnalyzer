#!/usr/bin/env bash
# Stop: corre los checks del repo si cambió código en la sesión.
set -u
RELEVANTE='(\.py$|^JavascriptVersion/|^pruebas/|^dashboard/)'
export PYTHONUTF8=1
preparar() {
  if ! "$PY" -c "import ccxt" 2>/dev/null; then
    "$PY" -m pip install -q -r requirements.txt \
      || "$PY" -m pip install -q --break-system-packages -r requirements.txt || return 1
  fi
}
# py_compile sobre los .py cambiados; node --check sobre JavascriptVersion/**/*.js y pruebas/*.js
sintaxis_cambiados() {
  local f rc=0
  while IFS= read -r f; do
    [ -f "$f" ] || continue
    echo "py_compile $f"
    "$PY" -m py_compile "$f" || rc=1
  done < <(printf '%s\n' "$CAMBIADOS" | grep -E '\.py$')
  while IFS= read -r f; do
    [ -f "$f" ] || continue
    echo "node --check $f"
    node --check "$f" || rc=1
  done < <(printf '%s\n' "$CAMBIADOS" | grep -E '^(JavascriptVersion/.*|pruebas/[^/]*)\.js$')
  return $rc
}
declare -A COMANDOS=(
  ["preparar dependencias"]="preparar"
  ["sintaxis cambiados"]="sintaxis_cambiados"
  ["pruebas/paridad.py"]="\"\$PY\" pruebas/paridad.py"
  ["pruebas/sesgo.py"]="\"\$PY\" pruebas/sesgo.py"
  ["pruebas/widget_api.js"]="node pruebas/widget_api.js"
  ["pruebas/triples.py"]="\"\$PY\" pruebas/triples.py"
  ["pruebas/figuras_objetivos.py"]="\"\$PY\" pruebas/figuras_objetivos.py"
  ["pruebas/calendario.py"]="\"\$PY\" pruebas/calendario.py"
  ["pruebas/tasas_fed.py"]="\"\$PY\" pruebas/tasas_fed.py"
  ["pruebas/vercel_json.js"]="node pruebas/vercel_json.js"
)
NOMBRES=("preparar dependencias" "sintaxis cambiados" "pruebas/paridad.py" "pruebas/sesgo.py" "pruebas/widget_api.js" "pruebas/triples.py" "pruebas/figuras_objetivos.py" "pruebas/calendario.py" "pruebas/tasas_fed.py" "pruebas/vercel_json.js")

ENTRADA=$(cat)
campo() {
  printf '%s' "$ENTRADA" | node -e '
let s = "";
process.stdin.on("data", d => s += d).on("end", () => {
  try {
    const v = JSON.parse(s)[process.argv[1]];
    process.stdout.write(v === undefined || v === null ? "" : String(v));
  } catch (e) {}
});' "$1"
}

SID=$(campo session_id | tr -cd 'A-Za-z0-9_-')
[ -z "$SID" ] && SID="sin-sesion"
ACTIVO=$(campo stop_hook_active)

PROY="${CLAUDE_PROJECT_DIR:-$PWD}"
HPROY=$(printf '%s' "$PROY" | sha1sum | cut -c1-10)
DIR="${TMPDIR:-/tmp}/claude-verificar/$HPROY-$SID"
mkdir -p "$DIR" 2>/dev/null || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0

huella() {
  {
    git rev-parse HEAD
    git diff HEAD
    git -c core.quotePath=false status --porcelain
    git -c core.quotePath=false ls-files -o --exclude-standard -z | xargs -0 -r sha1sum
  } 2>/dev/null | sha1sum | cut -d' ' -f1
}

HUELLA=$(huella)
if [ -f "$DIR/verificado" ] && [ "$HUELLA" = "$(cat "$DIR/verificado")" ]; then
  exit 0
fi

if [ ! -f "$DIR/base" ]; then
  git rev-parse HEAD > "$DIR/base" 2>/dev/null
fi
BASE=$(cat "$DIR/base")

CAMBIADOS=$({ git -c core.quotePath=false diff --name-only "$BASE" 2>/dev/null; git -c core.quotePath=false ls-files -o --exclude-standard 2>/dev/null; } | sort -u | grep -E "$RELEVANTE")
if [ -z "$CAMBIADOS" ]; then
  echo "$HUELLA" > "$DIR/verificado"
  exit 0
fi

CONT=0
[ -f "$DIR/bloqueos" ] && CONT=$(cat "$DIR/bloqueos" 2>/dev/null)
case "$CONT" in ''|*[!0-9]*) CONT=0 ;; esac
if [ "$ACTIVO" = "true" ] && [ "$CONT" -ge 3 ]; then
  echo 0 > "$DIR/bloqueos"
  exit 0
fi

# Python: venv de Windows/Linux primero; el alias de la Store en Windows falla la prueba
PY=""
for c in .venv/Scripts/python.exe .venv/Scripts/python .venv/bin/python python3 python; do
  if "$c" -c "import sys" >/dev/null 2>&1; then PY="$c"; break; fi
done
if [ -z "$PY" ]; then
  echo "No encontré un Python que funcione. Creá el entorno: python -m venv .venv y .venv\\Scripts\\pip install -r requirements.txt" >&2
  echo $((CONT + 1)) > "$DIR/bloqueos"
  exit 2
fi

SALIDA=$(mktemp "${TMPDIR:-/tmp}/verificar.XXXXXX")
trap 'rm -f "$SALIDA"' EXIT

for nombre in "${NOMBRES[@]}"; do
  echo "== $nombre"
  eval "${COMANDOS[$nombre]}" > "$SALIDA" 2>&1
  rc=$?
  if [ "$rc" -ne 0 ]; then
    echo $((CONT + 1)) > "$DIR/bloqueos"
    {
      echo "Verificación fallida ($nombre). Arreglá la causa raíz antes de terminar:"
      tail -n 40 "$SALIDA"
    } >&2
    exit 2
  fi
done

echo "$HUELLA" > "$DIR/verificado"
echo 0 > "$DIR/bloqueos"
exit 0
