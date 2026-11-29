import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { AppRouteId } from '../routes/AppRoute';
import { useAuthStore } from '../store/useAuthStore';
import type { TenantData } from '../types/auth.types';

const TENANT_PEZCADERIA: TenantData = {
  id: 'tenant-01',
  razonSocial: 'La Pezcadería del Mar S.A.S.',
  nit: '901.888.777-4',
  ciudad: 'Bucaramanga',
  telefono: '3101234567',
  activo: true,
  createdAt: '2026-01-01T00:00:00Z',
};

const TENANT_JOSASE: TenantData = {
  id: 'tenant-03',
  razonSocial: 'Ferretería & Eléctricos Josase S.A.S.',
  nit: '900.543.210-9',
  ciudad: 'Bucaramanga',
  telefono: '3209876543',
  activo: true,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('TASK-066-18 (ERP-UX-018 / CH-LAY-07): Consolidación de Sidebar en 6 Dominios RBAC + Scroll Visible', () => {
  const defaultProps = {
    currentView: 'pos' as any,
    onSelectView: vi.fn(),
    isOpen: true,
    onToggleOpen: vi.fn(),
    onChangeRole: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      activeTenant: TENANT_PEZCADERIA,
      isTenantSelectorOpen: false,
    });
  });

  it('1. Consolida la navegación admin en exactamente 6 dominios canónicos con <= 7 ítems cada uno', () => {
    const { container } = render(<EnterpriseSidebar {...defaultProps} userRole="admin" />);

    const expectedDomains = [
      { id: 'ventas_caja', title: 'VENTAS & CAJA' },
      { id: 'wms_planta', title: 'BODEGA & WMS' },
      { id: 'compras_logistica', title: 'COMPRAS & LOGÍSTICA' },
      { id: 'clientes_crm', title: 'CLIENTES & CRM' },
      { id: 'finanzas_personal', title: 'FINANZAS & PERSONAL' },
      { id: 'control_sistema', title: 'CONTROL & SISTEMA' },
    ];

    const domains = container.querySelectorAll('[data-testid^="sidebar-domain-"]');
    expect(domains).toHaveLength(6);

    for (const dom of expectedDomains) {
      const section = screen.getByTestId(`sidebar-domain-${dom.id}`);
      expect(within(section).getByText(dom.title)).toBeInTheDocument();
      const buttons = within(section).getAllByRole('button');
      expect(buttons.length).toBeGreaterThanOrEqual(1);
      expect(buttons.length).toBeLessThanOrEqual(7);
    }
  });

  it('2. Erradica módulos solapados (nav-mostrador, nav-config-bodegas) y resalta ruta canónica al heredar vistas', () => {
    const { rerender } = render(
      <EnterpriseSidebar {...defaultProps} currentView={AppRouteId.MOSTRADOR} userRole="admin" />
    );

    expect(screen.queryByTestId('nav-mostrador')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-config-bodegas')).not.toBeInTheDocument();

    const navPos = screen.getByTestId('nav-pos');
    expect(navPos).toHaveAttribute('aria-current', 'page');

    rerender(
      <EnterpriseSidebar {...defaultProps} currentView="configuracion_bodegas" userRole="admin" />
    );

    const navInventario = screen.getByTestId('nav-inventario');
    expect(navInventario).toHaveAttribute('aria-current', 'page');
  });

  it('3. Aplica filtrado RBAC estricto por rol sin renderizar dominios vacíos', () => {
    const { container, rerender } = render(<EnterpriseSidebar {...defaultProps} userRole="vendedor" />);

    expect(screen.getByTestId('sidebar-domain-ventas_caja')).toBeInTheDocument();
    expect(screen.getByTestId('sidebar-domain-clientes_crm')).toBeInTheDocument();
    expect(screen.getByTestId('sidebar-domain-control_sistema')).toBeInTheDocument();
    expect(screen.getByTestId('nav-dashboard')).toBeInTheDocument();

    expect(screen.queryByTestId('sidebar-domain-wms_planta')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sidebar-domain-finanzas_personal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-caja')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-superadmin')).not.toBeInTheDocument();

    rerender(<EnterpriseSidebar {...defaultProps} userRole="cajero" />);
    expect(screen.getByTestId('nav-pos')).toBeInTheDocument();
    expect(screen.getByTestId('nav-comandas-kanban')).toBeInTheDocument();
    expect(screen.getByTestId('nav-caja')).toBeInTheDocument();
    expect(screen.getByTestId('nav-cartera')).toBeInTheDocument();
    expect(screen.getByTestId('nav-dashboard')).toBeInTheDocument();
    expect(screen.queryByTestId('nav-inventario')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-contabilidad')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-superadmin')).not.toBeInTheDocument();

    rerender(<EnterpriseSidebar {...defaultProps} userRole="bodega" />);
    expect(screen.getByTestId('sidebar-domain-wms_planta')).toBeInTheDocument();
    expect(screen.getByTestId('sidebar-domain-compras_logistica')).toBeInTheDocument();
    expect(screen.getByTestId('nav-dashboard')).toBeInTheDocument();
    expect(screen.queryByTestId('nav-pos')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-caja')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-superadmin')).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-testid^="sidebar-domain-"]')).toHaveLength(3);
  });

  it('4. Respeta aislamiento multi-tenant dinámico (Josase oculta módulos de pesca sin dejar dominios vacíos)', () => {
    useAuthStore.setState({ activeTenant: TENANT_JOSASE });

    const { container } = render(<EnterpriseSidebar {...defaultProps} userRole="admin" />);

    expect(screen.queryByTestId('nav-compras-muelle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-despiece')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-alquiler-cf')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-portal-b2b')).not.toBeInTheDocument();

    const domains = container.querySelectorAll('[data-testid^="sidebar-domain-"]');
    expect(domains).toHaveLength(6);
    for (const section of Array.from(domains)) {
      expect(within(section as HTMLElement).getAllByRole('button').length).toBeGreaterThanOrEqual(1);
    }
  });

  it('5. Garantiza contenedor de scroll vertical visible (CH-LAY-07) antes del footer fijo Cerrar Sesión', () => {
    const { container } = render(<EnterpriseSidebar {...defaultProps} userRole="admin" />);

    const navScroll = screen.getByTestId('sidebar-nav-scroll');
    expect(navScroll.tagName).toBe('NAV');
    expect(navScroll).toHaveClass('flex-1', 'min-h-0', 'overflow-y-auto', 'sidebar-visible-scroll');

    const footer = screen.getByTestId('sidebar-footer');
    expect(footer).toHaveClass('shrink-0');
    const logoutBtn = container.querySelector('#sidebar-btn-logout');
    expect(logoutBtn).toBeInTheDocument();
    expect(footer.contains(logoutBtn)).toBe(true);

    // navScroll precede a footer en el árbol DOM
    expect(navScroll.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Reglas CSS visibles para barra de scroll del Sidebar en src/index.css
    const cssPath = path.resolve(__dirname, '../index.css');
    const cssContent = fs.readFileSync(cssPath, 'utf-8');
    expect(cssContent).toContain('.sidebar-visible-scroll');
    expect(cssContent).toMatch(/\.sidebar-visible-scroll[\s\S]*?scrollbar-width:\s*thin/);
    expect(cssContent).toMatch(/\.sidebar-visible-scroll::-webkit-scrollbar-thumb/);
    expect(cssContent).not.toContain('scrollbar-track-slate');
  });

  it('6. TASK-067-02 (ERP-UX-056): Acordeón exclusivo (máx. 1 dominio abierto) con hidden, aria-expanded e indentación pl-5', () => {
    render(<EnterpriseSidebar {...defaultProps} currentView="pos" userRole="admin" />);

    const toggleVentas = screen.getByTestId('sidebar-accordion-toggle-ventas_caja');
    const toggleWms = screen.getByTestId('sidebar-accordion-toggle-wms_planta');

    expect(toggleVentas).toHaveAttribute('aria-expanded', 'true');
    expect(toggleWms).toHaveAttribute('aria-expanded', 'false');

    const panelVentas = document.getElementById('sidebar-domain-panel-ventas_caja');
    const panelWms = document.getElementById('sidebar-domain-panel-wms_planta');
    expect(panelVentas).not.toHaveAttribute('hidden');
    expect(panelVentas?.className).toContain('pl-5');
    expect(panelWms).toHaveAttribute('hidden');
    expect(panelWms).toHaveAttribute('aria-hidden', 'true');

    // Al hacer clic en Bodega & WMS, se abre WMS y se cierra Ventas & Caja
    fireEvent.click(toggleWms);
    expect(toggleWms).toHaveAttribute('aria-expanded', 'true');
    expect(toggleVentas).toHaveAttribute('aria-expanded', 'false');
    expect(panelWms).not.toHaveAttribute('hidden');
    expect(panelVentas).toHaveAttribute('hidden');
  });

  it('7. TASK-067-08 (ERP-UX-062): .sidebar-visible-scroll usa thumb sutil en reposo (0.22), realce en hover y soporte Light Mode sin scrollbar-track-slate', () => {
    const cssPath = path.resolve(__dirname, '../index.css');
    const cssContent = fs.readFileSync(cssPath, 'utf-8');

    expect(cssContent).toMatch(/\.sidebar-visible-scroll::-webkit-scrollbar-thumb[\s\S]*?rgba\(148,\s*163,\s*184,\s*0\.22\)/);
    expect(cssContent).toMatch(/\.sidebar-visible-scroll:hover::-webkit-scrollbar-thumb/);
    expect(cssContent).toMatch(/\[data-theme="pezcaderia-light"\]\s+\.sidebar-visible-scroll/);
    expect(cssContent).not.toContain('scrollbar-track-slate');
  });
});
