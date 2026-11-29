/**
 * src/tests/e2e/spec066/fixtures/mockStoreHelpers.ts
 * Public Zustand Store Reset & Mock State Initialization Helpers for SPEC-066.
 * Provides isolated, idempotent state reset and hydration for:
 * - useAuthStore
 * - useAppStore
 * - usePosStore
 * - useCashierKanbanStore
 * - useInventoryStore
 */

import { useAuthStore } from '../../../../store/useAuthStore';
import { useAppStore } from '../../../../store/useAppStore';
import { usePosStore } from '../../../../stores/usePosStore';
import { useCashierKanbanStore } from '../../../../stores/useCashierKanbanStore';
import { useInventoryStore } from '../../../../store/useInventoryStore';
import { prefacturaService } from '../../../../services/prefacturaService';
import type { Prefactura } from '../../../../types/prefactura.types';
import type { TenantData, RoleRbac } from '../../../../types/auth.types';
import { MOCK_SEAFOOD_TENANT } from './spec066TestFixtures';

// ============================================================================
// 1. INDIVIDUAL STORE RESETTERS
// ============================================================================

export function resetAuthStore(overrides?: Partial<ReturnType<typeof useAuthStore.getState>>): void {
  useAuthStore.setState({
    status: 'authenticated',
    currentUser: {
      id: 'usr-admin-01',
      email: 'admin@pezcaderia.com',
      nombre: 'Administrador Principal',
      authProvider: 'google',
      rol: 'admin',
      isSuperAdmin: false,
    },
    activeTenant: { ...MOCK_SEAFOOD_TENANT },
    token: 'mock-jwt-token-spec066',
    pendingInviteToken: null,
    isLoading: false,
    error: null,
    tenantInvitations: [],
    isTenantSelectorOpen: false,
    ...overrides,
  });
}

export function resetAppStore(overrides?: Partial<ReturnType<typeof useAppStore.getState>>): void {
  useAppStore.setState({
    userRole: 'admin',
    currentUser: {
      empleadoId: 'usr-admin-01',
      nombre: 'Administrador Principal',
      identificacion: '1099887766',
      cargo: 'Super Administrador',
      rol: 'admin',
      turnoIniciadoAt: '2026-11-19T08:00:00Z',
    },
    currentView: 'pos',
    sidebarOpen: true,
    theme: 'pezcaderia-glass',
    ...overrides,
  });
}

export function resetPosStore(overrides?: Partial<ReturnType<typeof usePosStore.getState>>): void {
  usePosStore.setState({
    state: 'CLOSED',
    sessionId: null,
    registerId: null,
    expectedCash: 0,
    isLoading: false,
    error: null,
    ...overrides,
  });
}

export function resetCashierKanbanStore(overrides?: Partial<ReturnType<typeof useCashierKanbanStore.getState>>): void {
  useCashierKanbanStore.setState({
    preventas: [],
    filtroAsesorId: 'TODOS',
    preventaSeleccionada: null,
    isModalCobroOpen: false,
    isLoading: false,
    error: null,
    realtimeStatus: 'SUBSCRIBED',
    ...overrides,
  });
}

export function resetInventoryStore(overrides?: Partial<ReturnType<typeof useInventoryStore.getState>>): void {
  useInventoryStore.setState({
    products: [],
    stock: {},
    ...overrides,
  });
}

// ============================================================================
// 2. MASTER GLOBAL RESETTER
// ============================================================================

/**
 * Resets all participating Zustand stores and services to a pristine, isolated state.
 * Should be called inside beforeEach() in all E2E test files.
 */
export function resetAllStores(): void {
  if (typeof document !== 'undefined') {
    document.body.innerHTML = '';
  }

  // Clear in-memory service records
  prefacturaService.limpiarEstadoPruebas();

  // Reset Zustand stores
  resetAuthStore();
  resetAppStore();
  resetPosStore();
  resetCashierKanbanStore();
  resetInventoryStore();
}

// ============================================================================
// 3. HYDRATION & SCENARIO HELPERS
// ============================================================================

export interface SetupSessionOptions {
  tenant?: TenantData;
  role?: RoleRbac | string;
  userName?: string;
  userId?: string;
  isSuperAdmin?: boolean;
}

export function setupAuthSession(options: SetupSessionOptions = {}): void {
  const {
    tenant = MOCK_SEAFOOD_TENANT,
    role = 'admin',
    userName = 'Usuario Test',
    userId = 'usr-test-01',
    isSuperAdmin = false,
  } = options;

  useAuthStore.setState({
    status: 'authenticated',
    currentUser: {
      id: userId,
      email: `${userId}@empresa.com`,
      nombre: userName,
      authProvider: 'google',
      rol: role as RoleRbac,
      isSuperAdmin,
    },
    activeTenant: { ...tenant },
  });

  useAppStore.setState({
    userRole: role === 'admin' ? 'admin' : role === 'vendedor' ? 'vendedor' : 'admin',
    currentUser: {
      empleadoId: userId,
      nombre: userName,
      identificacion: '1099887766',
      rol: role === 'admin' ? 'admin' : role === 'vendedor' ? 'vendedor' : 'admin',
      cargo: role.toUpperCase(),
      turnoIniciadoAt: '2026-11-19T08:00:00Z',
    },
  });
}

export function setupKanbanQueue(prefacturas: Prefactura[]): void {
  useCashierKanbanStore.setState({
    preventas: [...prefacturas],
    filtroAsesorId: 'TODOS',
    preventaSeleccionada: null,
    isModalCobroOpen: false,
  });
}

export function setupPOSCatalog(products: any[]): void {
  useInventoryStore.setState({
    products: [...products],
  });
}
