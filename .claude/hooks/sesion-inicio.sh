#!/usr/bin/env bash
# SessionStart: guarda el punto de partida (HEAD) y la huella actual.
set -u

ENTRADA=$(cat)
SID=$(printf '%s' "$ENTRADA" | node -e '
let s = "";
process.stdin.on("data", d => s += d).on("end", () => {
  try { process.stdout.write(String(JSON.parse(s).session_id || "")); } catch (e) {}
});' | tr -cd 'A-Za-z0-9_-')
[ -z "$SID" ] && SID="sin-sesion"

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

git -C "${CLAUDE_PROJECT_DIR:-.}" rev-parse HEAD > "$DIR/base" 2>/dev/null
huella > "$DIR/verificado"
rm -f "$DIR/bloqueos"
exit 0
