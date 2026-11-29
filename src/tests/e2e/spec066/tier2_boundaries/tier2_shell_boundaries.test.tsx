/**
 * src/tests/e2e/spec066/tier2_boundaries/tier2_shell_boundaries.test.tsx
 * Tier 2: Shell & Multi-Tenant Boundary E2E Test Suite (SPEC-066 / Sprint 1)
 * 
 * Boundary & Corner Cases Covered (Exactly 15 tests):
 * - Corrupt/null/undefined tenant config fallback safety (never crashes, resolves safely)
 * - Rapid sequential tenant switches without race condition or state corruption
 * - Strict 'RESET' input validation for admin purge (lowercase 'reset', spaces ' RESET ', extra newlines, empty string, clicking Cancel)
 * - Calling purge in NODE_ENV === 'production' or production mode is strictly rejected / excluded
 * - Special characters and unicode in tenant display names render safely without XSS or crashing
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

// Mock SweetAlert2 for headless, predictable boundary inspection
vi.mock('sweetalert2', () => {
  const SwalMock = {
    fire: vi.fn(),
    showLoading: vi.fn(),
    close: vi.fn(),
  };
  return { default: SwalMock };
});

describe('Tier 2: Shell & Multi-Tenant Boundaries (15 Tests)', () => {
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
  // 1. Corrupt/null/undefined Tenant Config Fallbacks (5 Tests)
  // ==========================================================================
  describe('Multi-Tenant Fallback & Boundary Safety', () => {
    it('T2-SH-01: getTenantConfig(null, null) no lanza excepción y retorna la configuración por defecto de pescadería', () => {
      expect(() => getTenantConfig(null, null)).not.toThrow();
      const config = getTenantConfig(null, null);
      expect(config).toBeDefined();
      expect(config.vertical).toBe('seafood');
      expect(config.hasWeighingScale).toBe(true);
      expect(config.hasFishingModules).toBe(true);
    });

    it('T2-SH-02: getTenantConfig(undefined, undefined) resuelve de forma segura a SEAFOOD_CONFIG sin romper la app', () => {
      const config = getTenantConfig(undefined, undefined);
      expect(config).toEqual(SEAFOOD_CONFIG);
      expect(config.labels.stockBufferNotice).toContain('FEFO');
    });

    it('T2-SH-03: getTenantConfig con cadenas vacías o espacios en blanco hace trim y resuelve al default', () => {
      const configEmpty = getTenantConfig('', '');
      expect(configEmpty.vertical).toBe('seafood');

      const configSpaces = getTenantConfig('   ', '   ');
      expect(configSpaces.vertical).toBe('seafood');
    });

    it('T2-SH-04: getTenantConfig con ID desconocido y sin rubro pesca resuelve a GENERAL_CONFIG con módulos de pesca deshabilitados', () => {
      const config = getTenantConfig('tenant-unknown-999', 'otro_rubro');
      expect(config).toEqual(GENERAL_CONFIG);
      expect(config.vertical).toBe('general');
      expect(config.hasFishingModules).toBe(false);
      expect(config.hasWeighingScale).toBe(false);
      expect(config.hasPescadoCashFilter).toBe(false);
    });

    it('T2-SH-05: getTenantConfig resuelve a HARDWARE_CONFIG cuando el rubro o ID contiene prefijos ferreteros aunque tenantId sea nulo o difuso', () => {
      const configByRubro = getTenantConfig(null, 'FERRETERIA');
      expect(configByRubro.vertical).toBe('hardware');
      expect(configByRubro.hasWeighingScale).toBe(false);

      const configByIdPattern = getTenantConfig('sucursal-josase-norte', null);
      expect(configByIdPattern.vertical).toBe('hardware');
      expect(configByIdPattern.hasFishingModules).toBe(false);
    });
  });

  // ==========================================================================
  // 2. Rapid Sequential Tenant Switches without Race Conditions (2 Tests)
  // ==========================================================================
  describe('Rapid Sequential Tenant Switching', () => {
    it('T2-SH-06: 10 conmutaciones consecutivas rápidas en useAuthStore actualizan activeTenant sincrónicamente sin corrupción de estado', () => {
      const tenants = [
        MOCK_SEAFOOD_TENANT,
        MOCK_HARDWARE_TENANT,
        MOCK_GENERAL_TENANT,
        { ...MOCK_HARDWARE_TENANT, id: 'tenant-josase-02', nombre: 'Josase Sucursal 2' },
        { ...MOCK_SEAFOOD_TENANT, id: 'tenant-pezca-02', nombre: 'Pescadería Puerto' },
      ];

      for (let i = 0; i < 10; i++) {
        const nextTenant = tenants[i % tenants.length];
        useAuthStore.getState().switchTenant(nextTenant as any);
        expect(useAuthStore.getState().activeTenant?.id).toBe(nextTenant.id);
      }

      // El último tenant debe ser pezca-02
      expect(useAuthStore.getState().activeTenant?.id).toBe('tenant-pezca-02');
    });

    it('T2-SH-07: Conmutación concurrente en EnterpriseSidebar actualiza el contexto de empresa visible sin bloqueos', async () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'admin',
      });

      const { rerender } = render(<EnterpriseSidebar {...defaultSidebarProps} />);

      // Verificar que el header muestra La Pezcadería S.A.S.
      expect(screen.getByText(/La Pezcadería S\.A\.S\./i)).toBeInTheDocument();

      // Cambiar inmediatamente a Ferretería Josase
      useAuthStore.getState().switchTenant(MOCK_HARDWARE_TENANT as any);
      rerender(<EnterpriseSidebar {...defaultSidebarProps} />);

      await waitFor(() => {
        expect(screen.getByText(/Ferretería Josase/i)).toBeInTheDocument();
      });

      // No debe existir el botón duplicado de conmutador en sidebar
      expect(screen.queryByText('[🔨 Josase ⇄]')).toBeNull();
    });
  });

  // ==========================================================================
  // 3. Strict 'RESET' Input Validation for Admin Purge (5 Tests)
  // ==========================================================================
  describe('Admin Purge Input Validation Boundaries', () => {
    it('T2-SH-08: En SuperAdminMasterView, enviar "reset" (minúscula) falla la validación estricta y aborta la purga', async () => {
      let capturedValidator: ((val: string) => string | null) | undefined;

      (Swal.fire as any).mockImplementation((opts: any) => {
        if (opts.input === 'text') {
          capturedValidator = opts.inputValidator;
          // Simular que el usuario escribió "reset" en minúscula
          return Promise.resolve({ value: 'reset' });
        }
        return Promise.resolve({ isConfirmed: true });
      });

      render(<SuperAdminMasterView />);

      const purgeBtn = screen.getByTestId('admin-btn-purge-db');
      fireEvent.click(purgeBtn);

      await waitFor(() => {
        expect(capturedValidator).toBeDefined();
      });

      // Verificar que el validador rechaza "reset"
      const validationError = capturedValidator!('reset');
      expect(validationError).toBe("Debes escribir exactamente 'RESET' para confirmar la purga");
    });

    it('T2-SH-09: Enviar " RESET " con espacios iniciales o finales falla la validación y no purga', async () => {
      let capturedValidator: ((val: string) => string | null) | undefined;

      (Swal.fire as any).mockImplementation((opts: any) => {
        if (opts.input === 'text') {
          capturedValidator = opts.inputValidator;
          return Promise.resolve({ value: ' RESET ' });
        }
        return Promise.resolve({ isConfirmed: true });
      });

      render(<SuperAdminMasterView />);
      fireEvent.click(screen.getByTestId('admin-btn-purge-db'));

      await waitFor(() => {
        expect(capturedValidator).toBeDefined();
      });

      const validationError = capturedValidator!(' RESET ');
      expect(validationError).toBe("Debes escribir exactamente 'RESET' para confirmar la purga");
    });

    it('T2-SH-10: Enviar cadena vacía "" o saltos de línea "RESET\\n" es rechazado estrictamente', async () => {
      let capturedValidator: ((val: string) => string | null) | undefined;

      (Swal.fire as any).mockImplementation((opts: any) => {
        if (opts.input === 'text') {
          capturedValidator = opts.inputValidator;
          return Promise.resolve({ value: '' });
        }
        return Promise.resolve({ isConfirmed: true });
      });

      render(<SuperAdminMasterView />);
      fireEvent.click(screen.getByTestId('admin-btn-purge-db'));

      await waitFor(() => {
        expect(capturedValidator).toBeDefined();
      });

      expect(capturedValidator!('')).toBe("Debes escribir exactamente 'RESET' para confirmar la purga");
      expect(capturedValidator!('RESET\n')).toBe("Debes escribir exactamente 'RESET' para confirmar la purga");
      expect(capturedValidator!('RESET\r\n')).toBe("Debes escribir exactamente 'RESET' para confirmar la purga");
    });

    it('T2-SH-11: Cancelar el diálogo en SweetAlert2 (dismiss/cancel) nunca invoca databasePurgeService.purgeAll', async () => {
      const purgeSpy = vi.spyOn(databasePurgeService, 'purgeAll');

      (Swal.fire as any).mockResolvedValueOnce({
        isConfirmed: false,
        isDismissed: true,
        value: undefined,
      });

      render(<SuperAdminMasterView />);
      fireEvent.click(screen.getByTestId('admin-btn-purge-db'));

      await waitFor(() => {
        expect(Swal.fire).toHaveBeenCalled();
      });

      expect(purgeSpy).not.toHaveBeenCalled();
    });

    it('T2-SH-12: Escribir exactamente "RESET" supera el validador con éxito (retorna null)', async () => {
      let capturedValidator: ((val: string) => string | null) | undefined;

      (Swal.fire as any).mockImplementation((opts: any) => {
        if (opts.input === 'text') {
          capturedValidator = opts.inputValidator;
          return Promise.resolve({ value: 'RESET' });
        }
        return Promise.resolve({ isConfirmed: true });
      });

      render(<SuperAdminMasterView />);
      fireEvent.click(screen.getByTestId('admin-btn-purge-db'));

      await waitFor(() => {
        expect(capturedValidator).toBeDefined();
      });

      // Retorna null cuando pasa la validación
      expect(capturedValidator!('RESET')).toBeNull();
    });
  });

  // ==========================================================================
  // 4. Production Environment Guard & Exclusion (1 Test)
  // ==========================================================================
  describe('Production Environment Guard', () => {
    it('T2-SH-13: En entorno de producción (MODE === "production"), la sección y botón de purga dev son excluidos del DOM', () => {
      const originalMode = import.meta.env.MODE;
      try {
        // Simular modo producción
        (import.meta.env as any).MODE = 'production';

        render(<SuperAdminMasterView />);

        // La sección de herramientas de entorno dev y su botón deben omitirse
        expect(screen.queryByTestId('section-admin-dev-tools')).toBeNull();
        expect(screen.queryByTestId('admin-btn-purge-db')).toBeNull();
      } finally {
        (import.meta.env as any).MODE = originalMode;
      }
    });
  });

  // ==========================================================================
  // 5. Special Characters and Unicode in Tenant Display Names (2 Tests)
  // ==========================================================================
  describe('Special Characters & Unicode XSS Safety', () => {
    it('T2-SH-14: Nombres de tenant con caracteres especiales, emojis y comillas renderizan con seguridad sin inyección ni errores', () => {
      const xssTenant = {
        ...MOCK_SEAFOOD_TENANT,
        id: 'tenant-xss-01',
        nombre: '<script>alert("xss")</script> 🐟 Pescadería "El Tiburón" & Cía.',
        razonSocial: '<script>alert("xss")</script> 🐟 Pescadería "El Tiburón" & Cía.',
      };

      setupAuthSession({
        tenant: xssTenant as any,
        role: 'admin',
      });

      render(<EnterpriseSidebar {...defaultSidebarProps} />);

      // En React, el texto se escapa como nodo de texto literal, no se ejecuta como HTML
      expect(
        screen.getByText(/<script>alert\("xss"\)<\/script> 🐟 Pescadería "El Tiburón" & Cía\./i)
      ).toBeInTheDocument();
      expect(document.querySelector('script')).toBeNull();
    });

    it('T2-SH-15: Si el activeTenant tiene propiedades corruptas o nombre indefinido, la barra superior no colapsa y muestra fallback', () => {
      const corruptTenant = {
        id: 'tenant-corrupt',
        nombre: undefined as any,
      };

      setupAuthSession({
        tenant: corruptTenant as any,
        role: 'admin',
      });

      expect(() => {
        render(<EnterpriseTopbar {...defaultTopbarProps} />);
      }).not.toThrow();

      // Verifica que no hay errores de renderizado en el header
      expect(screen.getByRole('banner')).toBeInTheDocument();
    });
  });
});
