// src/tests/clientsPalette603010.test.tsx
// Test Suite TDD para TASK-066-48 / ERP-UX-048 / CH-CLI-10:
// Unificar diseño Master-Detail a paleta 60-30-10 (#0B1120 canvas, #111827/#1E293B paneles,
// bordes #334155) erradicando chips/franjas blancas incrustadas en modo oscuro.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { useClientStore } from '../store/useClientStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import { useAppStore } from '../store/useAppStore';
import type { Cliente } from '../types/erp.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

const SEED_CLIENTES: Cliente[] = [
  {
    id: 'cli-pal-1',
    nombre: 'Pescadería Mar Azul S.A.S.',
    identificacion: '900162976',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: 'Cra 27 # 34-12',
    telefono: '3001112233',
    email: 'compras@marazul.co',
    ciudad: 'Bucaramanga',
    tipoPrecio: 'MAYORISTA',
    encargadoCompras: 'Elena Ruiz',
    cupoCredito: 5000000,
    activo: true,
  },
  {
    id: 'cli-pal-2',
    nombre: 'Restaurante Coral Vivo',
    identificacion: '901589714',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: 'Av 15 # 10-20',
    telefono: '3112223344',
    email: 'pagos@coralvivo.co',
    ciudad: 'Bucaramanga',
    tipoPrecio: 'RESTAURANTE',
    encargadoCompras: 'Luis Mora',
    cupoCredito: 2000000,
    activo: true,
  },
];

describe('TASK-066-48 / ERP-UX-048: Paleta 60-30-10 Coherente sin Contraste Cebra en Clientes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useClientStore.setState({ clientes: SEED_CLIENTES });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  afterEach(() => {
    useClientStore.setState({ clientes: [] });
  });

  it('1. Canvas usa --color-canvas, paneles principales usan --color-surface y secciones elevadas --color-surface-elevated con --border-strong', () => {
    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-pal-1'));

    const canvas = screen.getByTestId('clients-master-detail-canvas');
    expect(canvas.className).toContain('bg-[var(--color-canvas)]');

    const detailPanel = screen.getByTestId('client-detail-panel');
    expect(detailPanel.style.backgroundColor).toContain('--color-surface');
    expect(detailPanel.style.borderColor).toContain('--border-strong');

    for (const id of [
      'section-panel-basica',
      'section-panel-fiscal-dian',
      'section-panel-contacto',
      'section-panel-credito',
    ]) {
      const section = screen.getByTestId(id);
      expect(section.style.backgroundColor).toContain('--color-surface-elevated');
      expect(section.style.border).toContain('--border-strong');
    }

    expect(screen.getByTestId('client-history-sales-panel').style.backgroundColor).toContain('--color-surface');
    expect(screen.getByTestId('client-history-ar-panel').style.backgroundColor).toContain('--color-surface');
  });

  it('2. Badge DV DIAN usa superficie oscura translúcida (--success-color + rgba(16, 185, 129, 0.14)) y nunca pastel blanco #ECFDF5', () => {
    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-pal-1'));

    const dvBadge = screen.getByTestId('badge-client-dv');
    expect(dvBadge).toHaveTextContent('DV: 2');
    expect(dvBadge.style.backgroundColor).toBe('rgba(16, 185, 129, 0.14)');
    expect(dvBadge.style.color).toContain('--success-color');
    expect(dvBadge.getAttribute('style') || '').not.toMatch(/#ecfdf5|#ffffff|#a7f3d0/i);
  });

  it('3. Auditoría DOM: cero franjas blancas o pastel opacas (#ffffff, #ecfdf5, bg-white sólido, bg-slate-50) en Master-Detail', () => {
    const { container } = render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-pal-1'));

    const html = container.innerHTML;
    expect(html).not.toMatch(/#ecfdf5/i);
    expect(html).not.toMatch(/#ffffff/i);
    expect(html).not.toMatch(/bg-slate-50/);
    expect(html).not.toMatch(/\bbg-white(?!\/)/);
  });

  it('4. Tarjetas en lista izquierda usan --color-surface y --border-strong en estado inactivo, y 3px #0EA5E9 + --client-card-active-bg al seleccionar', () => {
    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-pal-1'));

    const activeCard = screen.getByTestId('client-card-cli-pal-1');
    const inactiveCard = screen.getByTestId('client-card-cli-pal-2');

    expect(activeCard.style.backgroundColor).toContain('--client-card-active-bg');
    expect(activeCard.style.borderLeft).toBe('3px solid rgb(14, 165, 233)');

    expect(inactiveCard.style.backgroundColor).toContain('--color-surface');
    expect(inactiveCard.style.borderLeft).toContain('--border-strong');
  });
});
