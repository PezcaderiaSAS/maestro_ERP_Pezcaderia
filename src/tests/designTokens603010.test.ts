import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

function parseHexColor(hex: string): [number, number, number] {
  let clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex).map((val) => {
    const s = val / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractThemeBlock(css: string, selectorRegex: RegExp): string {
  const match = css.match(selectorRegex);
  expect(match, `Debe existir bloque CSS para ${selectorRegex}`).not.toBeNull();
  return match![1];
}

function extractTokenHex(block: string, tokenName: string): string {
  const match = block.match(new RegExp(`${tokenName}:\\s*(#[0-9a-fA-F]{3,6})\\s*;`));
  expect(match, `Debe existir token ${tokenName} hexadecimal en el bloque`).not.toBeNull();
  return match![1];
}

describe('TASK-066-17 (ERP-UX-017 / CH-CLR-01 & CH-CLR-06): Design Tokens 60-30-10 Dark + Light', () => {
  const rootDir = path.resolve(__dirname, '../..');
  const cssPath = path.join(rootDir, 'src/index.css');
  const tailwindPath = path.join(rootDir, 'tailwind.config.js');

  const cssContent = fs.readFileSync(cssPath, 'utf-8');
  const tailwindContent = fs.readFileSync(tailwindPath, 'utf-8');

  it('1. Define tokens 60-30-10 canónicos para Dark Mode (:root, [data-theme="pezcaderia-glass"])', () => {
    const darkBlock = extractThemeBlock(
      cssContent,
      /:root,\s*\[data-theme="pezcaderia-glass"\]\s*\{([\s\S]*?)\}/
    );

    expect(darkBlock).toMatch(/color-scheme:\s*dark\s*;/);
    expect(darkBlock).toMatch(/--color-canvas:\s*#0B1120\s*;/i);
    expect(darkBlock).toMatch(/--bg-color:\s*#0B1120\s*;/i);
    expect(darkBlock).toMatch(/--color-surface:\s*#111827\s*;/i);
    expect(darkBlock).toMatch(/--card-bg:\s*#111827\s*;/i);
    expect(darkBlock).toMatch(/--color-surface-border:\s*#1E293B\s*;/i);
    expect(darkBlock).toMatch(/--border-color:\s*#1E293B\s*;/i);
    expect(darkBlock).toMatch(/--color-accent:\s*#0EA5E9\s*;/i);
    expect(darkBlock).toMatch(/--accent-color:\s*#0EA5E9\s*;/i);
    expect(darkBlock).toMatch(/--text-primary:\s*#F8FAFC\s*;/i);
    expect(darkBlock).toMatch(/--text-secondary:\s*#94A3B8\s*;/i);
    expect(darkBlock).toMatch(/--text-muted:\s*#94A3B8\s*;/i);
  });

  it('2. Define tokens 60-30-10 canónicos para Light Mode ([data-theme="pezcaderia-light"])', () => {
    const lightBlock = extractThemeBlock(
      cssContent,
      /\[data-theme="pezcaderia-light"\]\s*\{([\s\S]*?)\}/
    );

    expect(lightBlock).toMatch(/color-scheme:\s*light\s*;/);
    expect(lightBlock).toMatch(/--color-canvas:\s*#F8FAFC\s*;/i);
    expect(lightBlock).toMatch(/--bg-color:\s*#f8fafc\s*;/i);
    expect(lightBlock).toMatch(/--color-surface:\s*#FFFFFF\s*;/i);
    expect(lightBlock).toMatch(/--card-bg:\s*#ffffff\s*;/i);
    expect(lightBlock).toMatch(/--color-surface-border:\s*#E2E8F0\s*;/i);
    expect(lightBlock).toMatch(/--border-color:\s*#e2e8f0\s*;/i);
    expect(lightBlock).toMatch(/--color-accent:\s*#0284C7\s*;/i);
    expect(lightBlock).toMatch(/--accent-color:\s*#0284C7\s*;/i);
    expect(lightBlock).toMatch(/--text-primary:\s*#0f172a\s*;/i);
    expect(lightBlock).toMatch(/--text-secondary:\s*#334155\s*;/i);
    expect(lightBlock).toMatch(/--text-muted:\s*#64748b\s*;/i);
  });

  it('3. Erradica fondos blancos hardcodeados (#fff / #ffffff) de componentes CSS globales fuera de [data-theme="pezcaderia-light"]', () => {
    const cssWithoutLightTheme = cssContent.replace(
      /\[data-theme="pezcaderia-light"\]\s*\{[\s\S]*?\}/,
      ''
    );

    expect(cssWithoutLightTheme).not.toMatch(/background(?:-color)?:\s*#fff(?:fff)?\b/i);

    for (const selectorPattern of [
      /\.top-navbar\s*\{([\s\S]*?)\}/,
      /\.pos-search-bar\s*\{([\s\S]*?)\}/,
      /\.form-control\s*\{([\s\S]*?)\}/,
      /input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\):not\(\[type="range"\]\),\s*select,\s*textarea\s*\{([\s\S]*?)\}/,
      /\.modal-content\s*\{([\s\S]*?)\}/,
      /\.modal-body\s*\{([\s\S]*?)\}/,
      /\.swal2-popup\s*\{([\s\S]*?)\}/,
      /\.swal2-toast\s*\{([\s\S]*?)\}/,
      /\.swal2-input,\s*\.swal2-textarea,\s*\.swal2-select\s*\{([\s\S]*?)\}/,
    ]) {
      const match = cssContent.match(selectorPattern);
      expect(match, `Selector esperado en src/index.css: ${selectorPattern}`).not.toBeNull();
      expect(match![1]).toMatch(/var\(--(?:color-surface|input-bg|border-color|text-primary)/);
    }
  });

  it('4. tailwind.config.js expone tokens semánticos 60-30-10 y darkMode ligado a data-theme', () => {
    expect(tailwindContent).toMatch(/darkMode:\s*\[/);
    expect(tailwindContent).toContain('[data-theme="pezcaderia-glass"]');
    for (const key of [
      'canvas:',
      'surface:',
      "'surface-elevated':",
      "'surface-border':",
      "'accent-primary':",
      "'accent-primary-hover':",
      "'input-bg':",
      "'input-border':",
      'muted:',
    ]) {
      expect(tailwindContent).toContain(key);
    }
  });

  it('5. Oráculo WCAG 2.1 AA (CH-CLR-06): contraste >= 4.5:1 en textos primarios, secundarios, muted y acentos', () => {
    const darkBlock = extractThemeBlock(
      cssContent,
      /:root,\s*\[data-theme="pezcaderia-glass"\]\s*\{([\s\S]*?)\}/
    );
    const lightBlock = extractThemeBlock(
      cssContent,
      /\[data-theme="pezcaderia-light"\]\s*\{([\s\S]*?)\}/
    );

    const darkCanvas = extractTokenHex(darkBlock, '--color-canvas');
    const darkSurface = extractTokenHex(darkBlock, '--color-surface');
    const darkAccent = extractTokenHex(darkBlock, '--color-accent');
    const darkPrimary = extractTokenHex(darkBlock, '--text-primary');
    const darkSecondary = extractTokenHex(darkBlock, '--text-secondary');
    const darkMuted = extractTokenHex(darkBlock, '--text-muted');

    expect(contrastRatio(darkPrimary, darkCanvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkPrimary, darkSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkSecondary, darkCanvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkSecondary, darkSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkMuted, darkSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkAccent, darkCanvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkAccent, darkSurface)).toBeGreaterThanOrEqual(4.5);

    const lightCanvas = extractTokenHex(lightBlock, '--color-canvas');
    const lightSurface = extractTokenHex(lightBlock, '--color-surface');
    const lightPrimary = extractTokenHex(lightBlock, '--text-primary');
    const lightSecondary = extractTokenHex(lightBlock, '--text-secondary');
    const lightMuted = extractTokenHex(lightBlock, '--text-muted');

    expect(contrastRatio(lightPrimary, lightCanvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightPrimary, lightSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightSecondary, lightCanvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightSecondary, lightSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightMuted, lightCanvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightMuted, lightSurface)).toBeGreaterThanOrEqual(4.5);
  });
});
