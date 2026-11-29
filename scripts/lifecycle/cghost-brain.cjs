/**
 * C://GHOST Brain v3.0 — Núcleo de Gobernanza Cognitiva, Memoria Viva Zero-Trust y Optimización Harness²
 * Adaptado al stack de La Pezcadería ERP (Windows/Linux + Node.js + TypeScript + React + Harness²).
 *
 * Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST (Apache License 2.0).
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '../../');
const STATUS_MAX_LINES = 100;
const MEMORY_MAX_LINES = 50;

const ZERO_TRUST_GITIGNORE_PATTERNS = [
  '.env',
  '.env.*',
  '!.env.example',
  '.secrets/',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  'id_rsa*',
  'id_ed25519*',
  'credentials*.json',
  '*service-account*.json',
];

const SKILL_CONTENT = `---
name: c-ghost-brain
description: "Gobernanza Cognitiva Zero-Trust, Memoria Viva acotada (STATUS.md <= 100 líneas) y optimización de presupuesto de contexto con Harness²."
license: Apache-2.0
---

# C://GHOST Brain v3.0 + Harness² — Protocolo Mandatorio

> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST.

## Principios Operativos en La Pezcadería ERP
1. **Protocolo 0 (Lectura de Arranque):** Leer \`STATUS.md\` ($\le 100$ líneas) y \`MEMORY.md\` ($\le 50$ líneas) antes de iniciar cualquier tarea.
2. **Seguridad Zero-Trust:** Prohibido hacer \`git add\` o \`git commit\` de \`.env\`, \`.secrets/\`, llaves (\`.pem\`, \`.key\`, \`.p12\`, \`.pfx\`, \`id_rsa*\`, \`id_ed25519*\`) o credenciales JSON (\`credentials*.json\`, \`*service-account*.json\`). Se permiten plantillas \`.example\`/\`.sample\`/\`.template\`.
3. **Memoria Viva Acotada + Harness²:** Mantener \`STATUS.md\` estrictamente en $\\le 100$ líneas. Cuando crezca, archivar hitos cerrados en \`CHANGELOG.md\` y mover ideas futuras a \`IDEAS.md\`, aplicando el presupuesto acotado de contexto de **Harness²** (*Propose–Probe–Compose*).
4. **Comandos:**
   - \`npm run cghost:ensure\` — Verifica/inicializa memoria viva, \`.gitignore\` Zero-Trust, skill y regla.
   - \`npm run cghost:check\` — Gate estricto pre-commit/pre-push (bloquea secretos en staging y \`STATUS.md > 100\`).
`;

const RULE_CONTENT = `# Regla Mandatoria: C://GHOST Brain v3.0 + Harness²

> Basado en C://GHOST Brain — José Dugarte | Dugui - Metodología C-GHOST.

1. **Memoria Viva Zero-Trust (\`STATUS.md <= 100\` líneas):** Toda sesión debe leer \`STATUS.md\` al iniciar y mantenerlo en $\\le 100$ líneas al cerrar (archivando en \`CHANGELOG.md\` e ideas en \`IDEAS.md\`).
2. **Gate Zero-Trust Obligatorio:** \`scripts/lifecycle/cghost-brain.cjs\` valida en \`session:open\`, \`session:pull\` y \`session:close\` que no existan secretos en \`git diff --cached\` ni brechas en \`.gitignore\`.
3. **Sinergia con Harness²:** El presupuesto acotado de \`STATUS.md\` ($\le 100$ líneas) + \`MEMORY.md\` ($\le 50$ líneas) alimenta el contexto mínimo de \`tools/harness2/\` en modo costo \$0.
`;

function isSensitivePath(filePath) {
  const p = String(filePath || '').trim().replace(/^['"]|['"]$/g, '');
  if (!p || p.startsWith('-')) return false;
  const normalized = p.replace(/\\/g, '/');
  const base = path.posix.basename(normalized.replace(/\/+$/, ''));

  if (
    base.endsWith('.example') ||
    base.endsWith('.sample') ||
    base.endsWith('.template')
  ) {
    return false;
  }

  if (normalized.includes('.secrets/') || base === '.secrets') return true;
  if (base === '.env' || base.startsWith('.env.')) return true;
  if (base === '.dev.vars' || base.startsWith('id_rsa') || base.startsWith('id_ed25519')) {
    return true;
  }
  if (/(credentials|service[-_]account).*\.json$/i.test(base)) return true;
  if (/\.(pem|key|p12|pfx)$/i.test(base)) return true;
  return false;
}

function ensureZeroTrustGitignore(rootDir = ROOT_DIR) {
  const gitignorePath = path.join(rootDir, '.gitignore');
  const existing = fs.existsSync(gitignorePath)
    ? fs.readFileSync(gitignorePath, 'utf-8')
    : '';
  const existingLines = new Set(existing.split(/\r?\n/).map((l) => l.trim()));
  const missing = ZERO_TRUST_GITIGNORE_PATTERNS.filter((p) => !existingLines.has(p));

  if (missing.length > 0) {
    const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';
    const block =
      `${prefix}\n# C://GHOST Zero-Trust Security Patterns\n` +
      missing.join('\n') +
      '\n';
    fs.writeFileSync(gitignorePath, existing + block, 'utf-8');
  }
  return { added: missing };
}

function ensureSkillAndRule(rootDir = ROOT_DIR) {
  const skillDir = path.join(rootDir, '.agents', 'skills', 'c-ghost-brain');
  const skillFile = path.join(skillDir, 'SKILL.md');
  const ruleDir = path.join(rootDir, '.agent', 'rules');
  const ruleFile = path.join(ruleDir, 'c-ghost-brain.md');

  if (!fs.existsSync(skillDir)) fs.mkdirSync(skillDir, { recursive: true });
  if (!fs.existsSync(ruleDir)) fs.mkdirSync(ruleDir, { recursive: true });

  if (!fs.existsSync(skillFile)) {
    fs.writeFileSync(skillFile, SKILL_CONTENT, 'utf-8');
  }
  if (!fs.existsSync(ruleFile)) {
    fs.writeFileSync(ruleFile, RULE_CONTENT, 'utf-8');
  }

  return { skillFile, ruleFile };
}

function ensureLiveMemoryFiles(rootDir = ROOT_DIR) {
  const today = new Date().toISOString().slice(0, 10);
  const statusPath = path.join(rootDir, 'STATUS.md');
  const ideasPath = path.join(rootDir, 'IDEAS.md');
  const changelogPath = path.join(rootDir, 'CHANGELOG.md');

  if (!fs.existsSync(statusPath)) {
    fs.writeFileSync(
      statusPath,
      `# STATUS — La Pezcadería ERP (C://GHOST v3.0)\n\n> Última actualización: ${today} | Límite estricto: <= 100 líneas\n\n## Estado Actual\n- Proyecto activo con gobernanza C://GHOST Brain v3.0 + Harness².\n`,
      'utf-8'
    );
  }
  if (!fs.existsSync(ideasPath)) {
    fs.writeFileSync(
      ideasPath,
      `# IDEAS — Backlog de Mejoras Futuras (C://GHOST v3.0)\n\n> Creado: ${today}\n\n- Ideas futuras registradas sin contaminar el flujo activo WIP = 1.\n`,
      'utf-8'
    );
  }
  if (!fs.existsSync(changelogPath)) {
    fs.writeFileSync(
      changelogPath,
      `# CHANGELOG — Archivo Histórico de Hitos (C://GHOST v3.0)\n\n> Creado: ${today}\n\n## ${today}\n- Integración inicial de C://GHOST Brain v3.0 + Harness².\n`,
      'utf-8'
    );
  }

  return { statusPath, ideasPath, changelogPath };
}

function auditStatusBudget(rootDir = ROOT_DIR, maxLines = STATUS_MAX_LINES) {
  const statusPath = path.join(rootDir, 'STATUS.md');
  if (!fs.existsSync(statusPath)) {
    return { exists: false, lines: 0, maxLines, ok: true };
  }
  const content = fs.readFileSync(statusPath, 'utf-8');
  const lines = content === '' ? 0 : content.split(/\r?\n/).length;
  return {
    exists: true,
    lines,
    maxLines,
    ok: lines <= maxLines,
  };
}

function getStagedSensitiveFiles(rootDir = ROOT_DIR) {
  const gitDir = path.join(rootDir, '.git');
  if (!fs.existsSync(gitDir)) return [];
  try {
    const out = execSync('git diff --cached --name-only', {
      cwd: rootDir,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((f) => f && isSensitivePath(f));
  } catch {
    return [];
  }
}

function runCli(args = process.argv.slice(2), rootDir = ROOT_DIR) {
  const isCheckOnly = args.includes('--check') || args.includes('--guard-staged');

  if (!isCheckOnly) {
    ensureZeroTrustGitignore(rootDir);
    ensureLiveMemoryFiles(rootDir);
    ensureSkillAndRule(rootDir);
  }

  const budget = auditStatusBudget(rootDir, STATUS_MAX_LINES);
  const memoryPath = path.join(rootDir, 'MEMORY.md');
  const memoryLines = fs.existsSync(memoryPath)
    ? fs.readFileSync(memoryPath, 'utf-8').split(/\r?\n/).length
    : 0;
  const stagedSensitive = getStagedSensitiveFiles(rootDir);

  console.log(
    `🧠 [C://GHOST v3.0 + Harness²] STATUS.md=${budget.lines}/${STATUS_MAX_LINES} líneas | MEMORY.md=${memoryLines}/${MEMORY_MAX_LINES} líneas | Secretos en staging=${stagedSensitive.length}`
  );

  if (!budget.ok) {
    console.error(
      `❌ [C://GHOST Gate] STATUS.md excede ${STATUS_MAX_LINES} líneas (${budget.lines}). Compacta en CHANGELOG.md antes de continuar.`
    );
    return 1;
  }

  if (stagedSensitive.length > 0) {
    console.error(
      `❌ [C://GHOST Zero-Trust] Archivos sensibles en git staging: ${stagedSensitive.join(', ')}. Retíralos con git reset.`
    );
    return 1;
  }

  return 0;
}

if (require.main === module) {
  process.exit(runCli());
}

module.exports = {
  STATUS_MAX_LINES,
  MEMORY_MAX_LINES,
  ZERO_TRUST_GITIGNORE_PATTERNS,
  isSensitivePath,
  ensureZeroTrustGitignore,
  ensureSkillAndRule,
  ensureLiveMemoryFiles,
  auditStatusBudget,
  getStagedSensitiveFiles,
  runCli,
};
