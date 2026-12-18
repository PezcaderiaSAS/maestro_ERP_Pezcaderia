import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppRouteId, getRouteBreadcrumbs } from '../routes/AppRoute';
import { HARDWARE_CONFIG, SEAFOOD_CONFIG } from '../config/tenantConfig';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';

describe('Sprint 3 — Aislamiento estricto por rubro (tenantConfig)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      currentUser: {
        id: 'usr-josase-1',
        nombre: 'Diego Díaz',
        rol: 'admin',
        email: 'diegodiaz@ferreteriajosase.com',
      } as any,
      theme: 'pezcaderia-glass',
    });
  });

  it('1. getRouteBreadcrumbs omite "Báscula Digital" y "Cuartos Fríos" bajo HARDWARE_CONFIG y los conserva bajo SEAFOOD_CONFIG', () => {
    const hardwarePos = getRouteBreadcrumbs(AppRouteId.POS, HARDWARE_CONFIG);
    expect(hardwarePos.sub).toContain('Venta Mostrador y Facturación');
    expect(hardwarePos.sub).not.toContain('Báscula Digital');

    const hardwareWh = getRouteBreadcrumbs(AppRouteId.WAREHOUSE_CONFIG, HARDWARE_CONFIG);
    expect(hardwareWh.sub).toContain('Configuración de Bodegas y Sedes');
    expect(hardwareWh.sub).not.toContain('Cuartos Fríos');

    const seafoodPos = getRouteBreadcrumbs(AppRouteId.POS, SEAFOOD_CONFIG);
    expect(seafoodPos.sub).toContain('Báscula Digital');

    const seafoodWh = getRouteBreadcrumbs(AppRouteId.WAREHOUSE_CONFIG, SEAFOOD_CONFIG);
    expect(seafoodWh.sub).toContain('Cuartos Fríos');
  });

  it('2. EnterpriseTopbar bajo tenant-03 (Ferretería Josase S.A.S.) renderiza breadcrumb de POS sin "Báscula Digital"', () => {
    useAuthStore.setState({
      activeTenant: {
        id: 'tenant-03',
        razonSocial: 'Ferretería Josase S.A.S.',
        nombre: 'Ferretería Josase S.A.S.',
        rubro: 'FERRETERIA',
      } as any,
    });

    render(
      <EnterpriseTopbar
        currentView="pos"
        onNavigateHome={vi.fn()}
        onNavigatePOS={vi.fn()}
        onNavigateKanban={vi.fn()}
        onToggleSidebar={vi.fn()}
        theme="pezcaderia-glass"
        onToggleTheme={vi.fn()}
        onOpenOmnibox={vi.fn()}
      />
    );

    const currentCrumb = screen.getByTestId('topbar-breadcrumb-current');
    expect(currentCrumb.textContent).toContain('Venta Mostrador y Facturación');
    expect(currentCrumb.textContent).not.toContain('Báscula Digital');
  });

  it('3. EnterpriseSidebar bajo tenant-03 oculta "La Pezcadería ERP" en el encabezado de marca y muestra "Ferretería Josase S.A.S."', () => {
    useAuthStore.setState({
      activeTenant: {
        id: 'tenant-03',
        razonSocial: 'Ferretería Josase S.A.S.',
        nombre: 'Ferretería Josase S.A.S.',
        rubro: 'FERRETERIA',
      } as any,
    });

    render(
      <EnterpriseSidebar
        currentView="pos"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );

    const brandHeader = screen.getByTestId('sidebar-brand-header');
    expect(brandHeader.textContent).toContain('Ferretería Josase S.A.S.');
    expect(brandHeader.textContent).not.toContain('La Pezcadería ERP');
  });
});
