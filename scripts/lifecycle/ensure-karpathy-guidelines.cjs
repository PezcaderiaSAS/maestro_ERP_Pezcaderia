/**
 * Script de Verificación y Aseguramiento Mandatorio de Karpathy Guidelines
 * Ejecutado en:
 *  - .husky/post-merge (automático tras cada `git pull origin main`)
 *  - scripts/lifecycle/post-pull.cjs (`npm run session:pull`)
 *  - scripts/lifecycle/session-open.cjs (`npm run session:open`)
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../');
const SKILL_DIR = path.join(ROOT_DIR, '.agents/skills/karpathy-guidelines');
const SKILL_FILE = path.join(SKILL_DIR, 'SKILL.md');
const RULE_FILE = path.join(ROOT_DIR, '.agent/rules/karpathy-guidelines.md');

const SKILL_CONTENT = `---
name: karpathy-guidelines
description: "Directrices de ingeniería y comportamiento para agentes LLM y desarrolladores: Pensar antes de programar, Simplicidad primero, Cambios quirúrgicos y Ejecución guiada por objetivos con verificación continua."
license: MIT
---

# Karpathy Guidelines — Directrices Mandatorias de Desarrollo

Directrices de comportamiento para erradicar los errores más comunes de codificación con LLMs ("vibe-coding", sobre-ingeniería, supuestos no validados y efectos secundarios accidentales), derivadas de las observaciones de [Andrej Karpathy](https://x.com/karpathy/status/2015883857489522876).

> **Principio de Compensación (Tradeoff):** Estas directrices priorizan el rigor, la cautela y la verificabilidad sobre la velocidad apresurada. En La Pezcadería ERP, su cumplimiento es mandatorio en cada sesión de trabajo para todos los desarrolladores y agentes de IA.

---

## 1. Think Before Coding (Pensar Antes de Programar)

**No asumas. No ocultes confusión. Explicita los tradeoffs.**

Antes de escribir cualquier línea de código:
- **Explicita tus supuestos de forma clara.** Si hay incertidumbre sobre reglas de negocio, tipos o flujos, PREGUNTA (\`/grill-me\`).
- Si existen múltiples interpretaciones técnicas o de diseño, preséntalas con sus pros y contras; nunca elijas en silencio.
- Si existe una solución más simple o estándar que no requiera nuevo código, proponla abiertamente.
- Si una instrucción es ambigua, confusa o contradice los planos, DETENTE. Nombra con precisión qué genera confusión y solicita aclaración.

---

## 2. Simplicity First (Simplicidad Primero)

**El código mínimo que resuelve el problema. Cero especulación.**

- **Cero código especulativo:** No agregues funcionalidades, variantes ni configuraciones que no hayan sido pedidas explícitamente.
- **Cero abstracciones prematuras:** Prohibido crear interfaces, factories o capas de abstracción para código que solo se usará una vez.
- **Cero sobre-ingeniería de casos imposibles:** No añadas manejadores de error para escenarios físicamente imposibles en el flujo.
- **Economía de código:** Si escribes 200 líneas y se podía resolver con 50 líneas limpias y legibles, simplifica y reescribe.

> **Pregunta de Control Senior:** *"¿Un ingeniero de software senior diría que esto está sobre-complicado?"* Si la respuesta es sí, simplifícalo inmediatamente.

---

## 3. Surgical Changes (Cambios Quirúrgicos)

**Toca solo lo que debas. Limpia únicamente tu propio desorden.**

Al editar código existente:
- **Prohibido el refactor no solicitado:** No "mejores", reformatees ni cambies estilos de código o comentarios adyacentes a tu tarea.
- **No repares lo que no está roto:** Respeta las convenciones y estilo preexistente del archivo, incluso si lo escribirías diferente.
- **Código muerto ajeno:** Si notas código obsoleto o muerto no relacionado con tu tarea, menciónalo en el reporte pero NO lo borres sin autorización.

Al generar código huérfano por tus cambios:
- **Limpieza estricta de tus propios huérfanos:** Elimina de inmediato imports, variables, helpers o funciones que TUS cambios dejaron en desuso.
- No elimines código muerto previo a menos que el ticket lo solicite.

> **La Prueba Ácida:** *Cada línea modificada debe poder trazarse directamente a un requerimiento explícito del usuario o del ticket.*

---

## 4. Goal-Driven Execution (Ejecución Guiada por Objetivos)

**Define criterios de éxito. Itera en bucle hasta verificar.**

Convierte cada requerimiento en un objetivo 100% verificable:
- *En vez de "Agrega validación"* $\\rightarrow$ *"Escribe pruebas unitarias con entradas inválidas y haz que pasen."*
- *En vez de "Arregla el bug"* $\\rightarrow$ *"Escribe una prueba que reproduzca el fallo en rojo y haz que pase a verde."*
- *En vez de "Refactoriza el módulo"* $\\rightarrow$ *"Verifica que el 100% de la suite de pruebas pase antes y después del cambio."*

Para tareas complejas o multi-paso, explicita siempre el plan verificable:
\`\`\`
1. [Paso] → verificar: [comando / chequeo]
2. [Paso] → verificar: [comando / chequeo]
3. [Paso] → verificar: [comando / chequeo]
\`\`\`

Criterios de éxito fuertes y deterministas permiten ejecutar con autonomía. Criterios débiles ("haz que funcione") generan errores y desvían el alcance.
`;

const RULE_CONTENT = `# Regla Mandatoria: Directrices de Andrej Karpathy (Karpathy Guidelines)

En cada sesión de trabajo, turno de desarrollo, refactorización o corrección en **La Pezcadería ERP**, todos los agentes de inteligencia artificial y desarrolladores humanos deben cumplir estrictamente las 4 directrices de Andrej Karpathy:

---

## 1. Think Before Coding (Pensar Antes de Programar)
- **No asumas jamás.** Si un requerimiento o flujo tiene vacíos, ambigüedades o contradicciones, DETENTE y pregunta (\`/grill-me\`).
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
  - TDD obligatorio: prueba fallando (rojo) $\\rightarrow$ código mínimo (verde) $\\rightarrow$ refactor seguro.
  - Verificación determinista antes de cerrar cada tarea: \`tsc --noEmit\` en 0 errores, suite Vitest al 100% y bucle Chrome DevTools MCP en vivo.
`;

function ensureKarpathyGuidelines() {
  let created = false;

  // 1. Asegurar directorio y archivo de Skill
  if (!fs.existsSync(SKILL_DIR)) {
    fs.mkdirSync(SKILL_DIR, { recursive: true });
  }

  if (!fs.existsSync(SKILL_FILE)) {
    fs.writeFileSync(SKILL_FILE, SKILL_CONTENT, 'utf-8');
    created = true;
    console.log('  ✓ [Karpathy Guidelines] Skill instalada en .agents/skills/karpathy-guidelines/SKILL.md');
  }

  // 2. Asegurar archivo de Regla Mandatoria
  const ruleDir = path.dirname(RULE_FILE);
  if (!fs.existsSync(ruleDir)) {
    fs.mkdirSync(ruleDir, { recursive: true });
  }

  if (!fs.existsSync(RULE_FILE)) {
    fs.writeFileSync(RULE_FILE, RULE_CONTENT, 'utf-8');
    created = true;
    console.log('  ✓ [Karpathy Guidelines] Regla mandatoria instalada en .agent/rules/karpathy-guidelines.md');
  }

  if (!created) {
    console.log('  ✓ [Karpathy Guidelines] Skill y Reglas Mandatorias VERIFICADAS Y ACTIVAS (100% OK)');
  }

  return true;
}

if (require.main === module) {
  ensureKarpathyGuidelines();
}

module.exports = { ensureKarpathyGuidelines };
