// src/tests/topbarActiveShortcuts.test.tsx
// Test Suite TDD para TASK-066-33 / ERP-UX-033:
// Indicar estado activo/actual en accesos directos del Header (POS / Kanban) mediante aria-current="page",
// tratamiento visual activo y tooltips contextuales (Punto de Venta / Kanban Vista Activa).

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { AppRouteId } from '../routes/AppRoute';
import { useAppStore } from '../store/useAppStore';

describe('TASK-066-33 / ERP-UX-033: Estado Activo en Accesos Directos del Header', () => {
  const defaultProps = {
    currentView: 'pos' as any,
    onNavigateHome: vi.fn(),
    onNavigatePOS: vi.fn(),
    onNavigateKanban: vi.fn(),
    onToggleSidebar: vi.fn(),
    theme: 'pezcaderia-glass',
    onToggleTheme: vi.fn(),
    onOpenOmnibox: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      currentUser: {
        id: 'usr-admin',
        nombre: 'Yurgen Admin',
        rol: 'admin',
        email: 'admin@pezcaderia.co',
      } as any,
    });
  });

  it('1. Cuando currentView es "pos", Facturar POS tiene aria-current="page", estilo activo y tooltip "Vista Activa", mientras Kanban no tiene aria-current', () => {
    render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

    const posBtn = screen.getByTestId('topbar-btn-facturar-pos');
    const kanbanBtn = screen.getByTestId('topbar-btn-comandas-kanban');

    // POS activo
    expect(posBtn).toHaveAttribute('aria-current', 'page');
    expect(posBtn.className).toContain('bg-cyan-400');
    expect(posBtn.className).toContain('ring-2');
    expect(posBtn).toHaveAttribute('title', 'Punto de Venta (Vista Activa)');

    // Kanban inactivo
    expect(kanbanBtn).not.toHaveAttribute('aria-current');
    expect(kanbanBtn.className).toContain('bg-cyan-600/20');
    expect(kanbanBtn.className).not.toContain('bg-cyan-500 text-slate-950');
    expect(kanbanBtn.getAttribute('title')).toContain('Ver Tablero Kanban');
    expect(kanbanBtn.getAttribute('title')).not.toContain('Vista Activa');
  });

  it('2. Cuando currentView es AppRouteId.MOSTRADOR ("mostrador"), Facturar POS se reconoce como vista activa con aria-current="page"', () => {
    render(<EnterpriseTopbar {...defaultProps} currentView={AppRouteId.MOSTRADOR} />);

    const posBtn = screen.getByTestId('topbar-btn-facturar-pos');
    const kanbanBtn = screen.getByTestId('topbar-btn-comandas-kanban');

    expect(posBtn).toHaveAttribute('aria-current', 'page');
    expect(posBtn.className).toContain('bg-cyan-400');
    expect(posBtn).toHaveAttribute('title', 'Punto de Venta (Vista Activa)');

    expect(kanbanBtn).not.toHaveAttribute('aria-current');
  });

  it('3. Cuando currentView es "comandas_kanban", Kanban Caja tiene aria-current="page", estilo activo y tooltip "Vista Activa", mientras POS no tiene aria-current', () => {
    render(<EnterpriseTopbar {...defaultProps} currentView="comandas_kanban" />);

    const posBtn = screen.getByTestId('topbar-btn-facturar-pos');
    const kanbanBtn = screen.getByTestId('topbar-btn-comandas-kanban');

    // Kanban activo
    expect(kanbanBtn).toHaveAttribute('aria-current', 'page');
    expect(kanbanBtn.className).toContain('bg-cyan-500');
    expect(kanbanBtn.className).toContain('ring-2');
    expect(kanbanBtn).toHaveAttribute('title', 'Tablero Kanban de Preventas (Vista Activa)');

    // POS inactivo (botón CTA secundario estándar)
    expect(posBtn).not.toHaveAttribute('aria-current');
    expect(posBtn.className).not.toContain('bg-cyan-400 text-slate-950 ring-2');
    expect(posBtn).toHaveAttribute('title', expect.stringContaining('Abrir Punto de Venta'));
    expect(posBtn.getAttribute('title')).not.toContain('Vista Activa');
  });

  it('4. Cuando currentView es AppRouteId.CASHIER_KANBAN, Kanban Caja se reconoce como vista activa con aria-current="page"', () => {
    render(<EnterpriseTopbar {...defaultProps} currentView={AppRouteId.CASHIER_KANBAN} />);

    const kanbanBtn = screen.getByTestId('topbar-btn-comandas-kanban');
    const posBtn = screen.getByTestId('topbar-btn-facturar-pos');

    expect(kanbanBtn).toHaveAttribute('aria-current', 'page');
    expect(kanbanBtn.className).toContain('bg-cyan-500');
    expect(kanbanBtn).toHaveAttribute('title', 'Tablero Kanban de Preventas (Vista Activa)');

    expect(posBtn).not.toHaveAttribute('aria-current');
  });

  it('5. Cuando currentView es "dashboard", ninguno de los dos accesos directos tiene aria-current="page" ni tooltip de "Vista Activa"', () => {
    render(<EnterpriseTopbar {...defaultProps} currentView="dashboard" />);

    const posBtn = screen.getByTestId('topbar-btn-facturar-pos');
    const kanbanBtn = screen.getByTestId('topbar-btn-comandas-kanban');

    expect(posBtn).not.toHaveAttribute('aria-current');
    expect(kanbanBtn).not.toHaveAttribute('aria-current');

    expect(posBtn.getAttribute('title')).toContain('Abrir Punto de Venta');
    expect(posBtn.getAttribute('title')).not.toContain('Vista Activa');

    expect(kanbanBtn.getAttribute('title')).toContain('Ver Tablero Kanban');
    expect(kanbanBtn.getAttribute('title')).not.toContain('Vista Activa');
  });

  it('6. TASK-067-11 (ERP-UX-102 / ERP-UX-096): oculta Kanban Caja y Facturar POS en rutas logísticas/WMS y los mantiene en rutas comerciales', () => {
    const logisticsViews = [
      'compras_muelle',
      'alistamiento',
      'despachos',
      'inventario',
      'kardex',
      'metricas_otif',
      'compras',
    ] as const;

    const { rerender } = render(<EnterpriseTopbar {...defaultProps} currentView="compras_muelle" />);
    for (const view of logisticsViews) {
      rerender(<EnterpriseTopbar {...defaultProps} currentView={view} />);
      expect(screen.queryByTestId('topbar-btn-comandas-kanban')).toBeNull();
      expect(screen.queryByTestId('topbar-btn-facturar-pos')).toBeNull();
    }

    for (const commercialView of ['pos', 'dashboard', 'ventas_b2b'] as const) {
      rerender(<EnterpriseTopbar {...defaultProps} currentView={commercialView} />);
      expect(screen.getByTestId('topbar-btn-comandas-kanban')).toBeInTheDocument();
      expect(screen.getByTestId('topbar-btn-facturar-pos')).toBeInTheDocument();
    }
  });
});
