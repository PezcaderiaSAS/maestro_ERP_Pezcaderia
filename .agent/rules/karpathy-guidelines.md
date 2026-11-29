# Regla Mandatoria: Directrices de Andrej Karpathy (Karpathy Guidelines)

En cada sesión de trabajo, turno de desarrollo, refactorización o corrección en **La Pezcadería ERP**, todos los agentes de inteligencia artificial y desarrolladores humanos deben cumplir estrictamente las 4 directrices de Andrej Karpathy:

---

## 1. Think Before Coding (Pensar Antes de Programar)
- **No asumas jamás.** Si un requerimiento o flujo tiene vacíos, ambigüedades o contradicciones, DETENTE y pregunta (`/grill-me`).
- Si existen múltiples alternativas técnicas, preséntalas con sus tradeoffs antes de elegir silenciosamente.
- Explicita siempre tus supuestos y el alcance exacto de tu intervención.

---

## 2. Simplicity First (Simplicidad Primero)
- **Código mínimo que resuelve el problema.** Cero código especulativo o preparativo para el futuro ("future-proofing").
- Prohibidas las abstracciones innecesarias para código de un solo uso.
- Si una solución de 50 líneas resuelve el requerimiento con claridad, prohíbete escribir 200 líneas con fábricas o adaptadores innecesarios.

---

## 3. Surgical Changes (Cambios Quirúrgicos)
- **Modifica únicamente lo necesario.** No reformatees ni "mejores" código, comentarios o funciones adyacentes no solicitadas.
- Respeta el estilo de código preexistente del archivo.
- **Limpia solo tu propio desorden:** Si tus cambios dejan imports, variables o funciones sin uso, elimínalos de inmediato. No borres código muerto preexistente no relacionado.
- **Invariante:** Cada línea modificada debe trazarse directamente al requerimiento del ticket.

---

## 4. Goal-Driven Execution (Ejecución Guiada por Objetivos)
- Todo trabajo debe estructurarse como un bucle verificable:
  - TDD obligatorio: prueba fallando (rojo) $\rightarrow$ código mínimo (verde) $\rightarrow$ refactor seguro.
  - Verificación determinista antes de cerrar cada tarea: `tsc --noEmit` en 0 errores, suite Vitest al 100% y bucle Chrome DevTools MCP en vivo.
