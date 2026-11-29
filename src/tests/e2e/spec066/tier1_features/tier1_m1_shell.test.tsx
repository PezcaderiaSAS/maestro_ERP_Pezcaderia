/**
 * src/tests/e2e/spec066/tier1_features/tier1_m1_shell.test.tsx
 * Tier 1: Milestone 1 Shell Hardening E2E Test Suite (SPEC-066 / Sprint 1)
 * 
 * Features Covered (Exactly 15 tests: 5 per feature):
 * - TASK-066-01: Remove DB Purge Button (5 tests)
 * - TASK-066-02: Dynamic Tenant Isolation (5 tests)
 * - TASK-066-03: Sidebar Company Selector (5 tests)
 * 
 * Testing Approach: Opaque-box, semantic role queries, real user interactions.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Swal from 'sweetalert2';

import { EnterpriseTopbar } from '../../../../components/layout/EnterpriseTopbar';
import { EnterpriseSidebar } from '../../../../components/layout/EnterpriseSidebar';
import { SuperAdminMasterView } from '../../../../views/admin/SuperAdminMasterView';
import { databasePurgeService } from '../../../../services/databasePurgeService';
import {
  getTenantConfig,
  SEAFOOD_CONFIG,
  HARDWARE_CONFIG,
  GENERAL_CONFIG,
} from '../../../../config/tenantConfig';
import { useAuthStore } from '../../../../store/useAuthStore';
import { useAppStore } from '../../../../store/useAppStore';
import {
  MOCK_SEAFOOD_TENANT,
  MOCK_HARDWARE_TENANT,
  MOCK_GENERAL_TENANT,
} from '../fixtures/spec066TestFixtures';
import { resetAllStores, setupAuthSession } from '../fixtures/mockStoreHelpers';

// Mock SweetAlert2 for predictable, headless assertions
vi.mock('sweetalert2', () => {
  const SwalMock = {
    fire: vi.fn(),
    showLoading: vi.fn(),
    close: vi.fn(),
  };
  return { default: SwalMock };
});

describe('Tier 1: Milestone 1 — Marco Global & Shell Hardening (15 Tests)', () => {
  const defaultTopbarProps = {
    currentView: 'pos' as const,
    onNavigateHome: vi.fn(),
    onNavigatePOS: vi.fn(),
    onToggleSidebar: vi.fn(),
    theme: 'pezcaderia-glass' as const,
    onToggleTheme: vi.fn(),
  };

  const defaultSidebarProps = {
    currentView: 'pos' as const,
    onSelectView: vi.fn(),
    isOpen: true,
    onToggleOpen: vi.fn(),
    userRole: 'admin',
    onChangeRole: vi.fn(),
    pendingPrepCount: 0,
    activeRoutesCount: 0,
    onCloseSession: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetAllStores();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // TASK-066-01: Remove DB Purge Button (5 tests)
  // ==========================================================================
  describe('TASK-066-01: Remoción de Purga DB de Topbar y Reubicación en SuperAdmin (5 Tests)', () => {
    it('T1-01-1: #topbar-btn-purge-db está completamente ausente del DOM en EnterpriseTopbar', () => {
      const { container } = render(<EnterpriseTopbar {...defaultTopbarProps} />);
      const purgeBtnByTestId = screen.queryByTestId('topbar-btn-purge-db');
      expect(purgeBtnByTestId).toBeNull();

      const purgeBtnById = container.querySelector('#topbar-btn-purge-db');
      expect(purgeBtnById).toBeNull();
    });

    it('T1-01-2: #topbar-btn-toggle-demo-tenant (conmutador duplicado) está completamente ausente de EnterpriseTopbar', () => {
      const { container } = render(<EnterpriseTopbar {...defaultTopbarProps} />);
      const toggleBtn = screen.queryByTestId('topbar-btn-toggle-demo-tenant');
      expect(toggleBtn).toBeNull();

      const toggleById = container.querySelector('#topbar-btn-toggle-demo-tenant');
      expect(toggleById).toBeNull();
    });

    it('T1-01-3: La función de purga dev existe exclusivamente dentro de SuperAdminMasterView', () => {
      render(<SuperAdminMasterView />);
      const adminPurgeBtn = screen.getByTestId('admin-btn-purge-db');
      expect(adminPurgeBtn).toBeInTheDocument();
      expect(adminPurgeBtn).toHaveTextContent(/Purgar y Resembrar DB/i);
    });

    it('T1-01-4: Al hacer clic en purga dev, se exige confirmación con texto exacto RESET; cualquier otro texto aborta', async () => {
      (Swal.fire as any).mockResolvedValueOnce({ value: 'OTRA_COSA' }); // Usuario ingresa texto erróneo
      const purgeSpy = vi.spyOn(databasePurgeService, 'purgeAll');

      render(<SuperAdminMasterView />);
      const adminPurgeBtn = screen.getByTestId('admin-btn-purge-db');
      fireEvent.click(adminPurgeBtn);

      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({
          input: 'text',
          showCancelButton: true,
          title: expect.stringContaining('¿Purgar y Optimizar Base de Datos (Dev)?'),
        })
      );

      // No debe invocarse el servicio si el texto no fue 'RESET'
      expect(purgeSpy).not.toHaveBeenCalled();
    });

    it('T1-01-5: Si el usuario escribe exactamente RESET, invoca databasePurgeService.purgeAll con opciones de sesión', async () => {
      (Swal.fire as any)
        .mockResolvedValueOnce({ value: 'RESET' })
        .mockResolvedValueOnce({});

      const purgeSpy = vi.spyOn(databasePurgeService, 'purgeAll').mockResolvedValueOnce({
        local: {
          success: true,
          durationMs: 25,
          clientesResembrados: 10,
          productosResembrados: 30,
          tenantId: 'tenant-01',
          timestamp: new Date().toISOString(),
        },
        remotoSuccess: true,
      });

      render(<SuperAdminMasterView />);
      const adminPurgeBtn = screen.getByTestId('admin-btn-purge-db');
      fireEvent.click(adminPurgeBtn);

      await waitFor(() => {
        expect(purgeSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            conservarSesionTurno: true,
            limpiarRemotoSupabase: true,
          })
        );
      });
    });
  });

  // ==========================================================================
  // TASK-066-02: Dynamic Tenant Isolation (5 tests)
  // ==========================================================================
  describe('TASK-066-02: Aislamiento Multi-Tenant Dinámico con tenantConfig (5 Tests)', () => {
    it('T1-02-1: getTenantConfig para Seafood (tenant-01) retorna vertical seafood con báscula y módulos marinos activos', () => {
      const config = getTenantConfig('tenant-01', 'pescaderia');
      expect(config.vertical).toBe('seafood');
      expect(config.hasWeighingScale).toBe(true);
      expect(config.hasFishingModules).toBe(true);
      expect(config.hasPescadoCashFilter).toBe(true);
      expect(config.hiddenNavKeys).toHaveLength(0);
    });

    it('T1-02-2: getTenantConfig para Hardware (tenant-03 / josase) retorna vertical hardware sin pesca ni báscula', () => {
      const config = getTenantConfig('tenant-03', 'ferreteria');
      expect(config.vertical).toBe('hardware');
      expect(config.hasWeighingScale).toBe(false);
      expect(config.hasFishingModules).toBe(false);
      expect(config.hasPescadoCashFilter).toBe(false);
      expect(config.hiddenNavKeys).toContain('compras_muelle');
      expect(config.hiddenNavKeys).toContain('alquiler_cf');
      expect(config.hiddenNavKeys).toContain('despiece');
    });

    it('T1-02-3: En tenant ferretero (Josase), EnterpriseSidebar oculta los módulos de compras muelle, alquiler CF y despiece', () => {
      setupAuthSession({ tenant: MOCK_HARDWARE_TENANT, role: 'admin' });

      render(<EnterpriseSidebar {...defaultSidebarProps} userRole="admin" />);

      // En Ferretería Josase los ítems marinos no deben existir en el menú
      expect(screen.queryByTestId('nav-compras-muelle')).toBeNull();
      expect(screen.queryByTestId('nav-alquiler-cf')).toBeNull();
      expect(screen.queryByTestId('nav-despiece')).toBeNull();

      // Los módulos generales y ferreteros sí deben estar presentes
      expect(screen.getByTestId('nav-pos')).toBeInTheDocument();
      expect(screen.getByTestId('nav-inventario')).toBeInTheDocument();
    });

    it('T1-02-4: HARDWARE_CONFIG provee etiquetas adaptadas al rubro ferretero reemplazando términos marinos', () => {
      const hwConfig = HARDWARE_CONFIG;
      expect(hwConfig.labels.stockBufferNotice).toBe('Pasillos y Estanterías');
      expect(hwConfig.labels.dispatchReady(5)).toContain('listos en bodega');
      expect(hwConfig.labels.transitSummary(3, 2)).toContain('listos en almacén');
      expect(hwConfig.labels.transitSummary(3, 2)).not.toContain('cava');
    });

    it('T1-02-5: Identificador de tenant desconocido o nulo resuelve con seguridad a GENERAL_CONFIG o fallback sin fallos', () => {
      const unknownTenantConfig = getTenantConfig('tenant-unknown-99', 'desconocido');
      expect(unknownTenantConfig.vertical).toBe('general');
      expect(unknownTenantConfig.displayName).toBe('Comercio General');
      expect(unknownTenantConfig.hasWeighingScale).toBe(false);
      expect(unknownTenantConfig.hasFishingModules).toBe(false);

      // Valores nulos o indefinidos resuelven con seguridad sin excepciones
      const nullTenantConfig = getTenantConfig(null, null);
      expect(nullTenantConfig).toBeDefined();
      expect(nullTenantConfig.displayName).toBeTruthy();
    });
  });

  // ==========================================================================
  // TASK-066-03: Sidebar Company Selector (5 tests)
  // ==========================================================================
  describe('TASK-066-03: Selector de Empresa en Header de Sidebar y Eliminación de Duplicados (5 Tests)', () => {
    it('T1-03-1: Topbar no contiene botones duplicados de conmutación de empresa', () => {
      render(<EnterpriseTopbar {...defaultTopbarProps} />);
      expect(screen.queryByTestId('topbar-btn-toggle-demo-tenant')).toBeNull();
      expect(screen.queryByTestId('topbar-btn-tenant-selector')).toBeNull();
      expect(screen.queryByText(/Josase ⇄/i)).toBeNull();
    });

    it('T1-03-2: Header de Sidebar muestra el botón selector de empresa con el nombre y NIT del tenant activo', () => {
      setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'admin' });

      render(<EnterpriseSidebar {...defaultSidebarProps} isOpen={true} />);

      const selectorBtn = screen.getByTestId('sidebar-btn-tenant-selector');
      expect(selectorBtn).toBeInTheDocument();
      expect(selectorBtn).toHaveTextContent(MOCK_SEAFOOD_TENANT.razonSocial);
      expect(selectorBtn).toHaveTextContent(MOCK_SEAFOOD_TENANT.nit);
    });

    it('T1-03-3: Hacer clic en el selector abre el popover flotante con la lista de empresas registradas', () => {
      setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'admin' });

      render(<EnterpriseSidebar {...defaultSidebarProps} isOpen={true} />);

      const selectorBtn = screen.getByTestId('sidebar-btn-tenant-selector');
      fireEvent.click(selectorBtn);

      const popover = screen.getByTestId('tenant-dropdown-popover');
      expect(popover).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: /Conmutador de Empresas/i })).toBeInTheDocument();
      expect(screen.getByTestId('popover-tenant-btn-tenant-01')).toBeInTheDocument();
      expect(screen.getByTestId('popover-tenant-btn-tenant-03')).toBeInTheDocument();
    });

    it('T1-03-4: Seleccionar otra empresa en el popover conmuta el tenant activo y emite confirmación toast', async () => {
      setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'admin' });

      render(<EnterpriseSidebar {...defaultSidebarProps} isOpen={true} />);

      const selectorBtn = screen.getByTestId('sidebar-btn-tenant-selector');
      fireEvent.click(selectorBtn);

      const josaseBtn = screen.getByTestId('popover-tenant-btn-tenant-03');
      fireEvent.click(josaseBtn);

      // useAuthStore debe actualizar el activeTenant a Ferretería Josase
      await waitFor(() => {
        const activeTenant = useAuthStore.getState().activeTenant;
        expect(activeTenant?.id).toBe('tenant-03');
      });

      // Debe mostrar notificación toast SweetAlert2
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({
          toast: true,
          icon: 'success',
          title: expect.stringContaining('Empresa conmutada'),
        })
      );
    });

    it('T1-03-5: La empresa actualmente activa se destaca con indicador visual "Activa" dentro del popover', () => {
      setupAuthSession({ tenant: MOCK_SEAFOOD_TENANT, role: 'admin' });

      render(<EnterpriseSidebar {...defaultSidebarProps} isOpen={true} />);

      const selectorBtn = screen.getByTestId('sidebar-btn-tenant-selector');
      fireEvent.click(selectorBtn);

      const tenant01Btn = screen.getByTestId('popover-tenant-btn-tenant-01');
      expect(tenant01Btn).toHaveTextContent(/Activa/i);

      const tenant03Btn = screen.getByTestId('popover-tenant-btn-tenant-03');
      expect(tenant03Btn).toHaveTextContent(/Conmutar/i);
    });
  });
});
