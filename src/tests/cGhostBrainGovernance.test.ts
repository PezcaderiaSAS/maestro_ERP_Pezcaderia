import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const cghost = require('../../scripts/lifecycle/cghost-brain.cjs');

const ROOT = path.resolve(__dirname, '../..');

describe('C://GHOST Brain v3.0 + Harness² Governance Suite', () => {
  it('detecta correctamente rutas sensibles Zero-Trust y permite plantillas .example/.sample/.template', () => {
    expect(cghost.isSensitivePath('.env')).toBe(true);
    expect(cghost.isSensitivePath('.env.production')).toBe(true);
    expect(cghost.isSensitivePath('.secrets/token.txt')).toBe(true);
    expect(cghost.isSensitivePath('certs/server.pem')).toBe(true);
    expect(cghost.isSensitivePath('keys/id_rsa')).toBe(true);
    expect(cghost.isSensitivePath('config/service-account-prod.json')).toBe(true);
    expect(cghost.isSensitivePath('credentials.json')).toBe(true);

    expect(cghost.isSensitivePath('.env.example')).toBe(false);
    expect(cghost.isSensitivePath('.env.template')).toBe(false);
    expect(cghost.isSensitivePath('src/App.tsx')).toBe(false);
  });

  it('mantiene STATUS.md dentro del presupuesto acotado <= 100 líneas para Harness²', () => {
    const statusAudit = cghost.auditStatusBudget(ROOT, 100);
    expect(statusAudit.exists).toBe(true);
    expect(statusAudit.lines).toBeGreaterThan(0);
    expect(statusAudit.lines).toBeLessThanOrEqual(100);
    expect(statusAudit.ok).toBe(true);

    expect(fs.existsSync(path.join(ROOT, 'IDEAS.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'CHANGELOG.md'))).toBe(true);
  });

  it('asegura patrones Zero-Trust en .gitignore, skill, regla y scripts de ciclo de vida', () => {
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf-8');
    expect(gitignore).toContain('.secrets/');
    expect(gitignore).toContain('*.pem');
    expect(gitignore).toContain('!.env.example');

    expect(fs.existsSync(path.join(ROOT, '.agents/skills/c-ghost-brain/SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, '.agent/rules/c-ghost-brain.md'))).toBe(true);

    const postPull = fs.readFileSync(path.join(ROOT, 'scripts/lifecycle/post-pull.cjs'), 'utf-8');
    const sessionOpen = fs.readFileSync(path.join(ROOT, 'scripts/lifecycle/session-open.cjs'), 'utf-8');
    const sessionClose = fs.readFileSync(path.join(ROOT, 'scripts/lifecycle/session-close.cjs'), 'utf-8');

    expect(postPull).toContain('cghost-brain.cjs');
    expect(sessionOpen).toContain('cghost-brain.cjs');
    expect(sessionClose).toContain('cghost-brain.cjs --check');
  });
});
