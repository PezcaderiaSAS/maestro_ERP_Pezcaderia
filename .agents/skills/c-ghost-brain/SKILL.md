---
name: c-ghost-brain
description: "Gobernanza Cognitiva Zero-Trust, Memoria Viva acotada (STATUS.md <= 100 líneas) y optimización de presupuesto de contexto con Harness²."
license: Apache-2.0
---

# C://GHOST Brain v3.0 + Harness² — Protocolo Mandatorio

> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST.

## Principios Operativos en La Pezcadería ERP
1. **Protocolo 0 (Lectura de Arranque):** Leer `STATUS.md` ($le 100$ líneas) y `MEMORY.md` ($le 50$ líneas) antes de iniciar cualquier tarea.
2. **Seguridad Zero-Trust:** Prohibido hacer `git add` o `git commit` de `.env`, `.secrets/`, llaves (`.pem`, `.key`, `.p12`, `.pfx`, `id_rsa*`, `id_ed25519*`) o credenciales JSON (`credentials*.json`, `*service-account*.json`). Se permiten plantillas `.example`/`.sample`/`.template`.
3. **Memoria Viva Acotada + Harness²:** Mantener `STATUS.md` estrictamente en $\le 100$ líneas. Cuando crezca, archivar hitos cerrados en `CHANGELOG.md` y mover ideas futuras a `IDEAS.md`, aplicando el presupuesto acotado de contexto de **Harness²** (*Propose–Probe–Compose*).
4. **Comandos:**
   - `npm run cghost:ensure` — Verifica/inicializa memoria viva, `.gitignore` Zero-Trust, skill y regla.
   - `npm run cghost:check` — Gate estricto pre-commit/pre-push (bloquea secretos en staging y `STATUS.md > 100`).
