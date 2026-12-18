// src/tests/topbarThreeZone56pxLayout.test.tsx
// Test Suite TDD para TASK-066-15 / ERP-UX-015:
// Header global de altura estricta 56px (h-14) en 3 zonas horizontales sin cortes desde 1280px
// (Zona Izquierda: Breadcrumb 2 niveles | Zona Centro: Buscador Global ⌘K | Zona Derecha: Accesos y Perfil).

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { useAppStore } from '../store/useAppStore';

describe('TASK-066-15 / ERP-UX-015: EnterpriseTopbar 56px (h-14) en 3 Zonas', () => {
  const onOpenOmnibox = vi.fn();
  const defaultProps = {
    currentView: 'pos' as any,
    onNavigateHome: vi.fn(),
    onNavigatePOS: vi.fn(),
    onNavigateKanban: vi.fn(),
    onToggleSidebar: vi.fn(),
    theme: 'pezcaderia-glass',
    onToggleTheme: vi.fn(),
    onOpenOmnibox,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      currentUser: {
        id: 'usr-1',
        nombre: 'Yurgen Admin',
        rol: 'admin',
        email: 'admin@pezcaderia.co',
      } as any,
    });
  });

  it('1. Altura estricta de 56px (h-14), flex-nowrap y una sola fila horizontal sin flex-wrap', () => {
    render(<EnterpriseTopbar {...defaultProps} />);

    const header = screen.getByTestId('enterprise-topbar');
    expect(header).toBeInTheDocument();
    expect(header.className).toContain('h-14');
    expect(header.className).toContain('flex-nowrap');
    expect(header.className).not.toContain('h-12');
    expect(header.className).not.toContain('flex-wrap');
  });

  it('2. Estructura explícita en 3 zonas ordenadas (left -> center -> right)', () => {
    render(<EnterpriseTopbar {...defaultProps} />);

    const header = screen.getByTestId('enterprise-topbar');
    const zoneLeft = screen.getByTestId('topbar-zone-left');
    const zoneCenter = screen.getByTestId('topbar-zone-center');
    const zoneRight = screen.getByTestId('topbar-zone-right');

    expect(header.children[0]).toBe(zoneLeft);
    expect(header.children[1]).toBe(zoneCenter);
    expect(header.children[2]).toBe(zoneRight);
  });

  it('3. Zona Izquierda: Breadcrumb de 2 niveles con whitespace-nowrap, elipsis limpia y atributo title completo', () => {
    render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

    const zoneLeft = screen.getByTestId('topbar-zone-left');
    const breadcrumb = screen.getByTestId('topbar-breadcrumb');
    const domainEl = screen.getByTestId('topbar-breadcrumb-domain');
    const currentEl = screen.getByTestId('topbar-breadcrumb-current');

    expect(zoneLeft).toContainElement(breadcrumb);
    expect(domainEl).toHaveTextContent('Operación Diaria');
    expect(domainEl.className).toContain('whitespace-nowrap');
    expect(domainEl.className).toContain('truncate');

    expect(currentEl).toHaveTextContent(/Punto de Venta \(POS\)/i);
    expect(currentEl.className).toContain('whitespace-nowrap');
    expect(currentEl.className).toContain('truncate');
    expect(currentEl).toHaveAttribute('title', expect.stringContaining('Punto de Venta (POS)'));
  });

  it('4. Zona Centro: Buscador Global compacto en POS (sin "Buscar...") y expandido fuera de POS con atajo <kbd>⌘K</kbd>', () => {
    const { rerender } = render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

    const zoneCenter = screen.getByTestId('topbar-zone-center');
    const zoneRight = screen.getByTestId('topbar-zone-right');
    const searchBtn = screen.getByTestId('topbar-global-search-btn');

    expect(zoneCenter).toContainElement(searchBtn);
    expect(zoneRight).not.toContainElement(searchBtn);
    expect(searchBtn.className).toContain('w-auto');
    expect(screen.queryByText('Buscar...')).toBeNull();
    expect(searchBtn.getAttribute('title')).not.toContain('F8');

    const kbd = searchBtn.querySelector('kbd');
    expect(kbd).not.toBeNull();
    expect(kbd).toHaveTextContent('⌘K');

    fireEvent.click(searchBtn);
    expect(onOpenOmnibox).toHaveBeenCalledTimes(1);

    rerender(<EnterpriseTopbar {...defaultProps} currentView="dashboard" />);
    const expandedBtn = screen.getByTestId('topbar-global-search-btn');
    expect(expandedBtn.className).toContain('w-[144px]');
    expect(screen.getByText('Buscar...')).toBeInTheDocument();
  });

  it('5. Zona Derecha: Accesos rápidos y Perfil único con shrink-0 flex-nowrap, sin botones destructivos ni duplicados', () => {
    const { container } = render(<EnterpriseTopbar {...defaultProps} />);

    const zoneRight = screen.getByTestId('topbar-zone-right');
    expect(zoneRight.className).toContain('shrink-0');
    expect(zoneRight.className).toContain('flex-nowrap');

    const kanbanBtn = screen.getByTestId('topbar-btn-comandas-kanban');
    const posBtn = screen.getByTestId('topbar-btn-facturar-pos');
    const profileBtn = screen.getByLabelText(/Perfil de usuario:/i);

    expect(zoneRight).toContainElement(kanbanBtn);
    expect(zoneRight).toContainElement(posBtn);
    expect(zoneRight).toContainElement(profileBtn);

    expect(container.querySelector('#topbar-btn-purge-db')).toBeNull();
    expect(container.querySelector('#topbar-btn-toggle-demo-tenant')).toBeNull();
  });

  it('6. TASK-067-10 (ERP-UX-101): muestra dominios de abastecimiento y reportes sin truncamiento estrecho (max-w-[168px])', () => {
    const logisticsViews = [
      { view: 'alistamiento', domain: 'Abastecimiento y Bodega' },
      { view: 'despachos', domain: 'Abastecimiento y Bodega' },
      { view: 'compras_muelle', domain: 'Abastecimiento y Bodega' },
      { view: 'compras', domain: 'Abastecimiento y Bodega' },
      { view: 'metricas_otif', domain: 'Administración y Finanzas' },
    ] as const;

    const { rerender } = render(<EnterpriseTopbar {...defaultProps} currentView="alistamiento" />);
    for (const { view, domain } of logisticsViews) {
      rerender(<EnterpriseTopbar {...defaultProps} currentView={view} />);
      const domainEl = screen.getByTestId('topbar-breadcrumb-domain');
      expect(domainEl).toHaveTextContent(domain);
      expect(domainEl.className).toContain('max-w-[168px]');
      expect(domainEl.className).not.toContain('max-w-[84px]');
    }
  });
});
