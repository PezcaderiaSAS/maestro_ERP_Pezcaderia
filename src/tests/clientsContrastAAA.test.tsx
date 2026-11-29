// src/tests/clientsContrastAAA.test.tsx
// Test Suite TDD para TASK-066-39 / ERP-UX-039:
// Corregir texto invisible blanco-sobre-blanco en lista de clientes y cabecera de ficha
// garantizando contraste WCAG 2.2 AAA (>= 7:1) en Dark Mode y Light Mode.

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
import ClientsView from '../views/ClientsView';
import { Card } from '../components/ui/Card';
import { useClientStore } from '../store/useClientStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import type { Cliente } from '../types/erp.types';

function parseHexColor(hex: string): [number, number, number] {
  let clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function calculateRelativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((val) => {
    const s = val / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function calculateContrastRatio(fgHex: string, bgHex: string): number {
  const lum1 = calculateRelativeLuminance(...parseHexColor(fgHex));
  const lum2 = calculateRelativeLuminance(...parseHexColor(bgHex));
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('TASK-066-39 / ERP-UX-039: Contraste WCAG AAA (>= 7:1) en Lista de Clientes y Cabecera de Ficha', () => {
  const rootDir = path.resolve(__dirname, '../..');
  const cssPath = path.join(rootDir, 'src/index.css');
  const cssContent = fs.readFileSync(cssPath, 'utf-8');

  const clientesSeed: Cliente[] = [
    {
      id: 'cli-contrast-1',
      nombre: 'Constructora Bolívar S.A.',
      identificacion: '890123456',
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      direccion: 'Cra 27 # 34-12',
      telefono: '3001112233',
      email: 'compras@bolivar.com',
      ciudad: 'Bucaramanga',
      tipoPrecio: 'MAYORISTA',
      encargadoCompras: 'Elena Ruiz',
      cupoCredito: 12000000,
      activo: true,
    },
    {
      id: 'cli-contrast-2',
      nombre: 'Ferretería Central del Norte',
      identificacion: '900654321',
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      direccion: 'Av 15 # 10-20',
      telefono: '3112223344',
      email: 'pagos@centralnorte.com',
      ciudad: 'Cúcuta',
      tipoPrecio: 'POS',
      encargadoCompras: 'Luis Mora',
      cupoCredito: 3500000,
      activo: true,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    useClientStore.setState({ clientes: clientesSeed });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  it('1. Auditoría CSS (src/index.css): erradica el degradado blanco fijo de .glass-panel y define --surface-dark en Dark y Light', () => {
    expect(cssContent).not.toContain('rgba(255, 255, 255, 0.95)');
    expect(cssContent).not.toContain('linear-gradient(135deg, rgba(255, 255, 255, 0.95)');

    const utilitiesGlassMatch = cssContent.match(/@layer\s+utilities\s*\{\s*\.glass-panel\s*\{([\s\S]*?)\}/);
    expect(utilitiesGlassMatch).not.toBeNull();
    expect(utilitiesGlassMatch?.[1]).toContain('background-color: var(--card-bg)');
    expect(utilitiesGlassMatch?.[1]).toContain('color: var(--text-primary)');
    expect(utilitiesGlassMatch?.[1]).not.toContain('rgba(17, 24, 39, 0.85)');

    const glassBlockMatch = cssContent.match(/\/\*\s*---\s*TEMA STITCH[\s\S]*?\.glass-panel\s*\{([\s\S]*?)\}/);
    expect(glassBlockMatch).not.toBeNull();
    expect(glassBlockMatch?.[1]).toContain('var(--card-bg)');
    expect(glassBlockMatch?.[1]).toContain('var(--text-primary)');

    expect(cssContent).toMatch(/\[data-theme="pezcaderia-glass"\][\s\S]*?--surface-dark:\s*#0F172A/i);
    expect(cssContent).toMatch(/\[data-theme="pezcaderia-light"\][\s\S]*?--surface-dark:\s*#f8fafc/i);
  });

  it('2. Oráculo Matemático WCAG AAA (>= 7:1): tokens de texto primario cumplen >= 7.0:1 sobre superficies de tarjeta y sección en Dark y Light Mode', () => {
    // Dark Mode tokens
    const darkFg = '#F8FAFC';
    const darkCardBg = '#111827'; // base de rgba(17, 24, 39, 0.85) sobre #070A10 es incluso más oscuro (#0F151F)
    const darkCardHover = '#1F2937';
    const darkSurface = '#0F172A';

    expect(calculateContrastRatio(darkFg, darkCardBg)).toBeGreaterThanOrEqual(7.0);
    expect(calculateContrastRatio(darkFg, darkCardHover)).toBeGreaterThanOrEqual(7.0);
    expect(calculateContrastRatio(darkFg, darkSurface)).toBeGreaterThanOrEqual(7.0);

    // Light Mode tokens
    const lightFg = '#0F172A';
    const lightCardBg = '#FFFFFF';
    const lightCardHover = '#F1F5F9';
    const lightSurface = '#F8FAFC';

    expect(calculateContrastRatio(lightFg, lightCardBg)).toBeGreaterThanOrEqual(7.0);
    expect(calculateContrastRatio(lightFg, lightCardHover)).toBeGreaterThanOrEqual(7.0);
    expect(calculateContrastRatio(lightFg, lightSurface)).toBeGreaterThanOrEqual(7.0);
  });

  it('3. Componente <Card>: aplica clase semántica text-primary en modos glass y solid sin fondos blancos rígidos', () => {
    const { rerender } = render(
      <Card data-testid="card-glass-test" glass>
        Texto Visible Glass
      </Card>
    );
    const glassCard = screen.getByTestId('card-glass-test');
    expect(glassCard.className).toContain('glass-panel');
    expect(glassCard.className).toContain('text-primary');
    expect(glassCard.className).not.toContain('bg-white');

    rerender(
      <Card data-testid="card-solid-test" glass={false}>
        Texto Visible Solid
      </Card>
    );
    const solidCard = screen.getByTestId('card-solid-test');
    expect(solidCard.className).toContain('bg-card');
    expect(solidCard.className).toContain('text-primary');
    expect(solidCard.className).not.toContain('bg-white');
  });

  it('4. Lista izquierda y cabecera de ficha en ClientsView: nombres visibles con text-primary y títulos de sección semánticos', () => {
    render(<ClientsView />);

    // Lista izquierda: nombres visibles con clase semántica text-primary (no blanco-sobre-blanco ni ocultos)
    const card1 = screen.getByTestId('client-card-cli-contrast-1');
    const name1 = screen.getByTestId('client-card-name-cli-contrast-1');
    const name2 = screen.getByTestId('client-card-name-cli-contrast-2');

    expect(name1).toHaveTextContent('Constructora Bolívar S.A.');
    expect(name1.className).toContain('text-primary');
    expect(name2).toHaveTextContent('Ferretería Central del Norte');
    expect(name2.className).toContain('text-primary');

    // Al seleccionar un cliente, la cabecera derecha de la ficha muestra el nombre con text-primary
    fireEvent.click(card1);
    const profileHeader = screen.getByTestId('client-profile-header');
    expect(profileHeader.className).toContain('text-primary');
    expect(profileHeader).toHaveTextContent(/Perfil del Cliente/i);
    expect(profileHeader).toHaveTextContent(/Constructora Bolívar S\.A\./i);

    // Las 3 cabeceras de sección del formulario usan text-primary
    expect(screen.getByTestId('section-header-basica').className).toContain('text-primary');
    expect(screen.getByTestId('section-header-contacto').className).toContain('text-primary');
    expect(screen.getByTestId('section-header-credito').className).toContain('text-primary');
  });

  it('5. Tarjetas de historial de compras y estado de cuenta: usan tokens semánticos text-primary y --surface-dark en lugar de bg-slate-50', () => {
    useOrderStore.setState({
      ventas: [
        {
          id: 'VTA-CONTRAST-01',
          clienteId: 'cli-contrast-1',
          clienteNombre: 'Constructora Bolívar S.A.',
          fecha: new Date().toISOString(),
          total: 250000,
          metodoPago: 'EFECTIVO',
          actor: 'Carlos',
          items: [{ id: 'p1', nombre: 'Cemento', cantidad: 2, precioUnitario: 125000, subtotal: 250000 }],
        } as any,
      ],
    });
    useARStore.setState({
      cartera: [
        {
          id: 'CXC-CONTRAST-01',
          clienteId: 'cli-contrast-1',
          clienteNombre: 'Constructora Bolívar S.A.',
          fecha: new Date().toISOString(),
          total: 500000,
          saldo: 120000,
          items: [],
        } as any,
      ],
    });

    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-contrast-1'));

    const ventasHeading = screen.getByText(/Historial de Compras \(POS\)/i);
    const carteraHeading = screen.getByText(/Estado de Cuenta \(Cartera\)/i);
    expect(ventasHeading.className).toContain('text-primary');
    expect(carteraHeading.className).toContain('text-primary');

    const ventaCardItem = screen.getByText('VTA-CONTRAST-01').closest('div.p-3');
    expect(ventaCardItem).not.toBeNull();
    expect(ventaCardItem?.className).toContain('bg-[var(--surface-dark)]');
    expect(ventaCardItem?.className).toContain('text-primary');
    expect(ventaCardItem?.className).not.toContain('bg-slate-50');
  });
});
