import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  getTenantConfig,
  SEAFOOD_CONFIG,
  HARDWARE_CONFIG,
  GENERAL_CONFIG,
} from '../config/tenantConfig';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { ExecutiveTrafficLightWidget } from '../views/dashboard/components/ExecutiveTrafficLightWidget';
import CashFlowView from '../views/cash/CashFlowView';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { cashService } from '../services/cashService';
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

vi.mock('sweetalert2', () => {
  const SwalMock = {
    fire: vi.fn(),
    showLoading: vi.fn(),
    close: vi.fn(),
  };
  return { default: SwalMock };
});

describe('SPEC-066: Milestone 1 — Marco Global & Shell Hardening Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      activeTenant: TENANT_PEZCADERIA,
      isTenantSelectorOpen: false,
    });
    useAppStore.setState({
      userRole: 'admin',
      currentView: 'pos',
    });
  });

  describe('TASK-066-02: tenantConfig.ts Specification & Interface Contract', () => {
    it('1. Retorna SEAFOOD_CONFIG para tenant-01 o rubro pescaderia', () => {
      const cfg1 = getTenantConfig('tenant-01');
      expect(cfg1.vertical).toBe('seafood');
      expect(cfg1.hasWeighingScale).toBe(true);
      expect(cfg1.hasFishingModules).toBe(true);
      expect(cfg1.hasPescadoCashFilter).toBe(true);
      expect(cfg1.hiddenNavKeys).toEqual([]);
      expect(cfg1.labels.dispatchReady(5)).toBe('5 listos en cava');
      expect(cfg1.labels.transitSummary(3, 2)).toBe('3 listos en cava · 2 en furgón');

      const cfgRubro = getTenantConfig('other-id', 'pescaderia');
      expect(cfgRubro.vertical).toBe('seafood');
    });

    it('2. Retorna HARDWARE_CONFIG para tenant-03, josase o rubro ferreteria', () => {
      const cfgJosase = getTenantConfig('tenant-03');
      expect(cfgJosase.vertical).toBe('hardware');
      expect(cfgJosase.hasWeighingScale).toBe(false);
      expect(cfgJosase.hasFishingModules).toBe(false);
      expect(cfgJosase.hasPescadoCashFilter).toBe(false);
      expect(cfgJosase.hiddenNavKeys).toContain('compras_muelle');
      expect(cfgJosase.hiddenNavKeys).toContain('alquiler_cf');
      expect(cfgJosase.hiddenNavKeys).toContain('despiece');
      expect(cfgJosase.hiddenNavKeys).toContain('portal_b2b');
      expect(cfgJosase.labels.dispatchReady(5)).toBe('5 listos en bodega');
      expect(cfgJosase.labels.transitSummary(4, 1)).toBe('4 listos en almacén · 1 en despacho');

      const cfgRubro = getTenantConfig(null, 'FERRETERIA');
      expect(cfgRubro.vertical).toBe('hardware');
    });

    it('3. Retorna GENERAL_CONFIG como fallback para tenants desconocidos', () => {
      const cfgGen = getTenantConfig('tenant-generic-99', 'COMERCIO');
      expect(cfgGen.vertical).toBe('general');
      expect(cfgGen.hasFishingModules).toBe(false);
      expect(cfgGen.labels.transitSummary(2, 3)).toBe('2 listos en bodega · 3 en tránsito');
    });
  });

  describe('TASK-066-01: Limpieza del Shell Global & Topbar Hardening', () => {
    it('1. Verifica que #topbar-btn-purge-db está completamente ausente del DOM', () => {
      const { container } = render(
        <EnterpriseTopbar
          currentView="pos"
          onNavigateHome={vi.fn()}
          onNavigatePOS={vi.fn()}
          onToggleSidebar={vi.fn()}
          theme="pezcaderia-glass"
          onToggleTheme={vi.fn()}
        />
      );

      expect(screen.queryByTestId('topbar-btn-purge-db')).toBeNull();
      expect(container.querySelector('#topbar-btn-purge-db')).toBeNull();
    });

    it('2. Verifica que #topbar-btn-toggle-demo-tenant está ausente del Topbar', () => {
      const { container } = render(
        <EnterpriseTopbar
          currentView="pos"
          onNavigateHome={vi.fn()}
          onNavigatePOS={vi.fn()}
          onToggleSidebar={vi.fn()}
          theme="pezcaderia-glass"
          onToggleTheme={vi.fn()}
        />
      );

      expect(screen.queryByTestId('topbar-btn-toggle-demo-tenant')).toBeNull();
      expect(container.querySelector('#topbar-btn-toggle-demo-tenant')).toBeNull();
    });
  });

  describe('TASK-066-02: Aislamiento Dinámico en Sidebar, Dashboard Widget y Cajas', () => {
    it('1. Sidebar oculta módulos de pesca cuando el tenant activo es Ferretería Josase (tenant-03)', () => {
      useAuthStore.setState({
        activeTenant: TENANT_JOSASE,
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

      // Compras en Muelle, Alquiler Cuarto Frío, Producción & Yield y Portal HORECA deben estar ocultos
      expect(screen.queryByTestId('nav-compras-muelle')).toBeNull();
      expect(screen.queryByTestId('nav-alquiler-cf')).toBeNull();
      expect(screen.queryByTestId('nav-despiece')).toBeNull();
      expect(screen.queryByTestId('nav-portal-b2b')).toBeNull();

      // En cambio, módulos generales y de ferretería deben seguir visibles
      expect(screen.getByTestId('nav-pos')).toBeDefined();
      expect(screen.getByTestId('nav-inventario')).toBeDefined();
    });

    it('2. Sidebar muestra módulos de pesca cuando el tenant activo es La Pezcadería (tenant-01)', () => {
      useAuthStore.setState({
        activeTenant: TENANT_PEZCADERIA,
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

      expect(screen.getByTestId('nav-compras-muelle')).toBeDefined();
      expect(screen.getByTestId('nav-alquiler-cf')).toBeDefined();
      expect(screen.getByTestId('nav-despiece')).toBeDefined();
      expect(screen.getByTestId('nav-portal-b2b')).toBeDefined();
    });

    it('3. ExecutiveTrafficLightWidget adapta etiquetas dinámicamente según el vertical y no fuga términos de pesca en Josase', () => {
      // 1. Con Pezcadería (tenant-01)
      useAuthStore.setState({
        activeTenant: TENANT_PEZCADERIA,
      });

      const { rerender } = render(
        <ExecutiveTrafficLightWidget
          pedidosListosOverride={3}
          pedidosEnRutaOverride={2}
          cajaDisponibleOverride={100000}
          stockCriticoOverride={0}
        />
      );

      expect(screen.getByText(/3 listos en cava · 2 en furgón/i)).toBeDefined();
      expect(screen.getByText(/Stock en Cuarto Frío/i)).toBeDefined();
      expect(screen.getByText(/Inspeccionar Cuarto Frío/i)).toBeDefined();

      // 2. Con Josase (tenant-03)
      useAuthStore.setState({
        activeTenant: TENANT_JOSASE,
      });

      rerender(
        <ExecutiveTrafficLightWidget
          pedidosListosOverride={3}
          pedidosEnRutaOverride={2}
          cajaDisponibleOverride={100000}
          stockCriticoOverride={0}
        />
      );

      expect(screen.queryByText(/listos en cava/i)).toBeNull();
      expect(screen.getByText(/3 listos en almacén · 2 en despacho/i)).toBeDefined();
      expect(screen.getByText(/Stock en Bodega/i)).toBeDefined();
      expect(screen.getByText(/Inspeccionar Bodega/i)).toBeDefined();
      expect(screen.queryByText(/Cuarto Frío/i)).toBeNull();
    });

    it('4. CashFlowView solo renderiza filtro-tab-PESCADO si tenantCfg.hasPescadoCashFilter es verdadero', () => {
      // Simular turno activo para que CashFlowView monte las pestañas de filtro
      vi.spyOn(useAuthStore, 'getState').mockReturnValue({
        activeTenant: TENANT_PEZCADERIA,
      } as any);

      const fakeTurno = {
        id: 'trn-test-01',
        cajaId: 'CAJA-1',
        branch_id: 'default',
        cajeroId: 'admin',
        fechaApertura: new Date().toISOString(),
        baseInicial: 100000,
        estado: 'ABIERTO',
        totalVentas: 0,
        totalEfectivo: 0,
        totalDatafono: 0,
        totalTransferencias: 0,
        totalOtros: 0,
        totalIngresosEfectivo: 0,
        totalEgresosEfectivo: 0,
        saldoTeoricoGlobal: 100000,
        createdAt: new Date().toISOString(),
      };

      const getTurnoSpy = vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(fakeTurno as any);
      vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);

      // Con Pezcadería (tenant-01): Debe existir
      useAuthStore.setState({
        activeTenant: TENANT_PEZCADERIA,
      });

      const { rerender } = render(<CashFlowView />);
      expect(screen.getByTestId('filtro-tab-PESCADO')).toBeDefined();

      // Con Josase (tenant-03): Debe desaparecer del DOM
      useAuthStore.setState({
        activeTenant: TENANT_JOSASE,
      });

      rerender(<CashFlowView />);
      expect(screen.queryByTestId('filtro-tab-PESCADO')).toBeNull();

      getTurnoSpy.mockRestore();
    });
  });

  describe('TASK-066-03: Selector de Empresa en EnterpriseSidebar Header', () => {
    it('1. Renderiza sidebar-btn-tenant-selector en la cabecera del EnterpriseSidebar', () => {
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

      const btn = screen.getByTestId('sidebar-btn-tenant-selector');
      expect(btn).toBeDefined();
      expect(btn.getAttribute('id')).toBe('sidebar-btn-tenant-selector');
      expect(btn.textContent).toContain('La Pezcadería');
    });

    it('2. Al hacer clic en sidebar-btn-tenant-selector, despliega TenantDropdownPopover', () => {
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

      const btn = screen.getByTestId('sidebar-btn-tenant-selector');
      expect(screen.queryByTestId('tenant-dropdown-popover')).toBeNull();

      fireEvent.click(btn);

      const popover = screen.getByTestId('tenant-dropdown-popover');
      expect(popover).toBeDefined();
      expect(popover.textContent).toContain('Conmutar Empresa');
    });
  });
});
