# Regla Mandatoria: C://GHOST Brain v3.0 + Harness²

> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST.

1. **Memoria Viva Zero-Trust (`STATUS.md <= 100` líneas):** Toda sesión debe leer `STATUS.md` al iniciar y mantenerlo en $\le 100$ líneas al cerrar (archivando en `CHANGELOG.md` e ideas en `IDEAS.md`).
2. **Gate Zero-Trust Obligatorio:** `scripts/lifecycle/cghost-brain.cjs` valida en `session:open`, `session:pull` y `session:close` que no existan secretos en `git diff --cached` ni brechas en `.gitignore`.
3. **Sinergia con Harness²:** El presupuesto acotado de `STATUS.md` ($le 100$ líneas) + `MEMORY.md` ($le 50$ líneas) alimenta el contexto mínimo de `tools/harness2/` en modo costo $0.
