#!/usr/bin/env bash
# PreToolUse (Bash): bloquea git commit con firma (-S) o Co-Authored-By.
set -u

ENTRADA=$(cat)
CMD=$(printf '%s' "$ENTRADA" | node -e '
let s = "";
process.stdin.on("data", d => s += d).on("end", () => {
  try {
    const c = (JSON.parse(s).tool_input || {}).command;
    process.stdout.write(typeof c === "string" ? c : "");
  } catch (e) {}
});')

[ -z "$CMD" ] && exit 0

printf '%s' "$CMD" | node -e '
let s = "";
process.stdin.on("data", d => s += d).on("end", () => {
  const cmd = s;
  if (!/\bgit\b/.test(cmd) || !/\bcommit\b/.test(cmd)) process.exit(0);
  // Sin el contenido entre comillas, para no confundir mensajes con flags.
  const sinTexto = cmd.replace(/"(?:[^"\\]|\\.)*"/g, "\"\"").replace(/\x27[^\x27]*\x27/g, "\x27\x27");
  const firma =
    /(^|\s)--gpg-sign(=|\s|$)/.test(sinTexto) ||
    /(^|\s)-[abdeilnopqsvz]*S/.test(sinTexto) ||
    /(^|\s)-c\s*["\x27]?commit\.gpgsign\s*=\s*true/i.test(cmd);
  const coautor = /co-authored-by/i.test(cmd);
  process.exit(firma || coautor ? 2 : 0);
});'
rc=$?
if [ "$rc" -eq 2 ]; then
  echo "Bloqueado: los commits van sin firma (-S) y sin Co-Authored-By. Rehacé el commit sin eso." >&2
  exit 2
fi
exit 0
