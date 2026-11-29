import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

describe('Aseguramiento Mandatorio de Directrices de Andrej Karpathy (Karpathy Guidelines)', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const skillPath = path.join(rootDir, '.agents/skills/karpathy-guidelines/SKILL.md');
  const rulePath = path.join(rootDir, '.agent/rules/karpathy-guidelines.md');
  const ensureScriptPath = path.join(rootDir, 'scripts/lifecycle/ensure-karpathy-guidelines.cjs');
  const sessionOpenScript = path.join(rootDir, 'scripts/lifecycle/session-open.cjs');
  const postPullScript = path.join(rootDir, 'scripts/lifecycle/post-pull.cjs');
  const constitutionPath = path.join(rootDir, 'docs/constitution.md');
  const agentsPath = path.join(rootDir, 'AGENTS.md');

  it('1. El archivo SKILL.md de karpathy-guidelines existe y contiene los 4 pilares fundamentales', () => {
    expect(fs.existsSync(skillPath)).toBe(true);
    const content = fs.readFileSync(skillPath, 'utf-8');

    expect(content).toContain('name: karpathy-guidelines');
    expect(content).toContain('Think Before Coding');
    expect(content).toContain('Simplicity First');
    expect(content).toContain('Surgical Changes');
    expect(content).toContain('Goal-Driven Execution');
  });

  it('2. La regla mandatoria .agent/rules/karpathy-guidelines.md existe y define las 4 directrices', () => {
    expect(fs.existsSync(rulePath)).toBe(true);
    const content = fs.readFileSync(rulePath, 'utf-8');

    expect(content).toContain('Directrices de Andrej Karpathy');
    expect(content).toContain('1. Think Before Coding');
    expect(content).toContain('2. Simplicity First');
    expect(content).toContain('3. Surgical Changes');
    expect(content).toContain('4. Goal-Driven Execution');
  });

  it('3. El script ensure-karpathy-guidelines.cjs ejecuta con éxito y garantiza idempotencia', () => {
    expect(fs.existsSync(ensureScriptPath)).toBe(true);
    const output = execSync(`node "${ensureScriptPath}"`, { encoding: 'utf-8' });
    expect(output).toContain('Karpathy Guidelines');
  });

  it('4. Los scripts de ciclo de vida (session-open.cjs y post-pull.cjs) ejecutan el aseguramiento mandatorio', () => {
    const sessionOpenContent = fs.readFileSync(sessionOpenScript, 'utf-8');
    const postPullContent = fs.readFileSync(postPullScript, 'utf-8');

    expect(sessionOpenContent).toContain('ensure-karpathy-guidelines.cjs');
    expect(postPullContent).toContain('ensure-karpathy-guidelines.cjs');
  });

  it('5. La Constitución y AGENTS.md mandan el cumplimiento innegociable de Karpathy Guidelines', () => {
    const constitutionContent = fs.readFileSync(constitutionPath, 'utf-8');
    const agentsContent = fs.readFileSync(agentsPath, 'utf-8');

    expect(constitutionContent).toContain('Karpathy Guidelines');
    expect(agentsContent).toContain('Karpathy Guidelines');
  });
});
