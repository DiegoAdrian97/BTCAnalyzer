# Forma de trabajo
- Español, directo. Sin preámbulos ni resúmenes de lo que hiciste.
- Lectura y búsqueda de archivos: subagente Explore (Haiku). Pedile rutas y fragmentos, no conclusiones.
- Escritura de código: subagente implementer (Sonnet), con un plan concreto.
- Cambios en más de un archivo: pasá el diff por el subagente reviewer (Opus) antes de terminar.
- Nada está terminado sin evidencia: corré build, lint y tests y mostrá la salida.
- UI: antes de terminar, sacá captura (Playwright) y comparala con la referencia.
- Al compactar, conservá: archivos modificados, comandos de test y decisiones tomadas.

# Git
- Commits con mi user.name/user.email de git. Sin líneas Co-Authored-By.
- No firmes commits (sin -S); así GitHub no muestra "Unverified".
