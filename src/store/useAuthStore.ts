import { create } from 'zustand';
import type {
  AuthStateStatus,
  AuthUserProfile,
  TenantData,
  TenantInvitation,
  RoleRbac,
} from '../types/auth.types';
import { isSuperAdmin } from '../types/auth.types';
import type { UserRole } from './useAppStore';
import { useAppStore } from './useAppStore';
import { authService, LoginResult, normalizeRoleToRbac } from '../services/authService';
import { userManagementService, mapCreationRoleToRoleRbac } from '../services/userManagementService';
import {
  tenantOnboardingService,
  ResultadoTenantOnboarding,
  ResultadoInvitacion,
  ResultadoCanje,
} from '../services/tenantOnboardingService';
import { superAdminService } from '../services/superAdminService';
import { ferreteriaJosaseService } from '../services/ferreteriaJosaseService';
import { useSuperAdminStore } from './useSuperAdminStore';
import * as localDb from '../services/localDb';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { getSupabaseClient } from '../lib/supabase';
import { assertAdminClientPermission } from '../utils/clientRbacGuard';
import { getTenantConfig } from '../config/tenantConfig';
import { useInventoryStore } from './useInventoryStore';
import { useOrderStore } from './useOrderStore';
import { useARStore } from './useARStore';
import { useCashStore } from './useCashStore';
import { useMovementStore } from './useMovementStore';
import { useClientStore } from './useClientStore';
import { useAccountingStore } from './useAccountingStore';
import { useMostradorStore } from './useMostradorStore';
import { useWarehouseStore } from './useWarehouseStore';
import { useEmployeeStore } from './useEmployeeStore';
import { useSupplierStore } from './useSupplierStore';
import { usePurchaseStore } from './usePurchaseStore';
import { useExpenseStore } from './useExpenseStore';
import { useReturnStore } from './useReturnStore';
import { useCategoryStore } from './useCategoryStore';
import { useDriverStore } from './useDriverStore';
import { useDriverDeliveryPwaStore } from './useDriverDeliveryPwaStore';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { useMultiVendorPosStore } from '../stores/useMultiVendorPosStore';
import { useOutboxSyncStore } from '../stores/useOutboxSyncStore';
import { cashService } from '../services/cashService';
import { tenantIndexedDb } from '../services/tenantIndexedDbService';
import { upstashCacheService } from '../services/upstashCacheService';

function safeResetStore(store: any, fallbackState?: Record<string, any>): void {
  try {
    if (!store || typeof store.getState !== 'function') return;
    const state = store.getState();
    if (state && typeof state.reset === 'function') {
      state.reset();
    } else if (fallbackState && typeof store.setState === 'function') {
      store.setState(fallbackState);
    }
  } catch {
    // Store aún no inicializado en boot
  }
}

/**
 * T-053-19: Purga hermética síncrona de todos los niveles de caché (L1 Zustand, L2 IndexedDB,
 * L3 metadata y canales WebSocket Realtime) al cambiar de inquilino o cerrar/cambiar sesión.
 */
export function resetAllStores(): void {
  safeResetStore(useInventoryStore);
  safeResetStore(useOrderStore, { ventas: [], quotations: [] });
  safeResetStore(useARStore, { cartera: [] });
  safeResetStore(useCashStore, { turnoActivo: null, cajas: [], movimientos: [], error: null });
  safeResetStore(useMovementStore, { movimientos: [] });
  safeResetStore(useClientStore, { clientes: [], lastClientPrices: {} });
  safeResetStore(useAccountingStore, { accounts: [], entries: [], summary: [], error: null });
  try {
    useCashierKanbanStore.getState().detenerSuscripcionRealtime?.();
  } catch {
    // Ignorar
  }
  safeResetStore(useCashierKanbanStore, {
    preventas: [],
    filtroAsesorId: 'TODOS',
    preventaSeleccionada: null,
    focusedPrefacturaId: null,
    isModalCobroOpen: false,
    error: null,
  });
  safeResetStore(useMultiVendorPosStore, { cartItems: [], descuentoGlobal: null });
  safeResetStore(useMostradorStore, {
    catalogo: [],
    catalogoCargado: false,
    lineas: [],
    descuento: 0,
    preventasParkadas: [],
    cobrandoAbierto: false,
  });
  safeResetStore(useWarehouseStore, { bodegas: [], activaId: undefined });
  safeResetStore(useEmployeeStore, { empleados: [], nominas: [] });
  safeResetStore(useSupplierStore, { proveedores: [] });
  safeResetStore(usePurchaseStore, { ordenesCompra: [], cuentasPorPagar: [] });
  safeResetStore(useExpenseStore, { gastos: [] });
  safeResetStore(useReturnStore, { devoluciones: [] });
  safeResetStore(useCategoryStore, { categorias: [] });
  safeResetStore(useDriverStore, { conductores: [] });
  safeResetStore(useOutboxSyncStore, {
    tenantId: '',
    activeTransactions: [],
    dlqTransactions: [],
    preventasLocales: [],
    conflicts: [],
    isSyncing: false,
  });
  try {
    useDriverDeliveryPwaStore.getState().logout();
  } catch {
    safeResetStore(useDriverDeliveryPwaStore, {
      session: null,
      activeRoute: null,
      selectedStop: null,
      recaudoResumen: null,
      error: null,
    });
  }
  try {
    cashService.setTenantId(null);
  } catch {
    // Ignorar
  }

  try {
    upstashCacheService.clearLocalMeta();
  } catch {
    // Ignorar
  }
  try {
    void tenantIndexedDb.close();
  } catch {
    // Ignorar
  }
  try {
    const sb = getSupabaseClient() as any;
    if (sb && typeof sb.removeAllChannels === 'function') {
      void sb.removeAllChannels();
    }
  } catch {
    // Offline / test environment
  }
}

/**
 * Traduce el rol RBAC granular de SPEC-035 al UserRole operativo canónico de useAppStore
 */
export function mapRoleRbacToUserRole(role: RoleRbac): UserRole {
  switch (role) {
    case 'admin':
      return 'admin';
    case 'gerencia':
      return 'gerencia';
    case 'vendedor':
    case 'cajero':
      return 'vendedor';
    case 'bodeguero':
      return 'bodega';
    case 'repartidor':
      return 'repartidor';
    case 'supervisor':
    case 'contador':
    case 'administrativo':
    default:
      return 'administrativo';
  }
}

export interface AuthState {
  status: AuthStateStatus;
  currentUser: AuthUserProfile | null;
  activeTenant: TenantData | null;
  token: string | null;
  pendingInviteToken: string | null;
  isLoading: boolean;
  error: string | null;
  tenantInvitations: TenantInvitation[];
  isTenantSelectorOpen: boolean;
  isSwitchingCatalog: boolean;
  tenantSwitchEpoch: number;

  // Acciones
  setSession: (session: {
    status: AuthStateStatus;
    user?: AuthUserProfile | null;
    currentUser?: AuthUserProfile | null;
    activeTenant?: TenantData | null;
    token?: string | null;
  }) => void;
  initSession: () => Promise<void>;
  loginWithProvider: (
    provider: 'google' | 'azure',
    mockData?: { email: string; nombre: string; rol?: RoleRbac }
  ) => Promise<LoginResult>;
  loginWithEmail: (email: string, password: string) => Promise<LoginResult>;
  finalizeEmailLogin: (user: AuthUserProfile, tenant?: TenantData | null) => void;
  logout: () => Promise<void>;
  completeOnboarding: (data: {
    razonSocial: string;
    nit: string;
    ciudad: string;
    direccion?: string;
    telefono: string;
    regimenTributario?: string;
  }) => Promise<ResultadoTenantOnboarding>;
  sendInvitation: (data: {
    nombre: string;
    email: string;
    rol: RoleRbac;
  }) => Promise<ResultadoInvitacion>;
  loadTenantInvitations: () => void;
  acceptInvitation: (token: string) => Promise<ResultadoCanje>;
  setPendingInviteToken: (token: string | null) => void;
  switchRoleDev: (role: RoleRbac) => void;
  setTenantSelectorOpen: (open: boolean) => void;
  switchTenant: (
    tenant: TenantData | {
      id: string;
      razonSocial?: string;
      nombre?: string;
      nit?: string;
      ciudad?: string;
      direccion?: string;
      telefono?: string;
      regimenTributario?: string;
      activo?: boolean;
      createdAt?: string;
    },
    options?: { syncStores?: boolean }
  ) => void;
  clearError: () => void;
}

const STORAGE_KEY = 'auth_session';

interface PersistedAuthSession {
  currentUser: AuthUserProfile | null;
  activeTenant: TenantData | null;
  status: AuthStateStatus;
}

function resolveTenantForId(tenantId?: string | null, fallbackTenant?: TenantData | null): TenantData | null {
  if (fallbackTenant && (!tenantId || fallbackTenant.id === tenantId)) {
    return fallbackTenant;
  }
  if (!tenantId) return fallbackTenant || null;
  const fromOnboarding = tenantOnboardingService.obtenerTenantPorId(tenantId);
  if (fromOnboarding) return fromOnboarding;
  const fromStatic = superAdminService.getTenantById(tenantId);
  if (fromStatic) {
    return {
      id: fromStatic.id,
      razonSocial: fromStatic.razonSocial || fromStatic.nombre,
      nombre: fromStatic.nombre,
      nit: fromStatic.nit,
      ciudad: 'Bucaramanga',
      telefono: fromStatic.contactoTelefono || '3101234567',
      regimenTributario: 'COMUN',
      rubro: fromStatic.rubro,
      activo: fromStatic.activo,
      createdAt: fromStatic.createdAt,
    };
  }
  return fallbackTenant || null;
}

function syncToAppStore(profile: AuthUserProfile | null) {
  if (!profile) {
    useAppStore.getState().logoutUser();
    return;
  }

  const mappedRole = mapRoleRbacToUserRole(profile.rol || 'admin');
  useAppStore.getState().setCurrentUser({
    empleadoId: profile.id,
    nombre: profile.nombre,
    identificacion: profile.email,
    cargo: profile.rol ? profile.rol.toUpperCase() : 'ADMINISTRADOR',
    rol: mappedRole,
    rolRbac: profile.rol,
    turnoIniciadoAt: new Date().toISOString(),
  });
  useAppStore.getState().setUserRole(mappedRole);
}

const savedSession = localDb.load<PersistedAuthSession | null>(STORAGE_KEY, null);

export const useAuthStore = create<AuthState>()(
  zustandConsoleMiddleware((set, get) => ({
    status: savedSession?.status || 'unauthenticated',
    currentUser: savedSession?.currentUser || null,
    activeTenant: savedSession?.activeTenant || null,
    token: null,
    pendingInviteToken: null,
    isLoading: false,
    error: null,
    tenantInvitations: [],
    isTenantSelectorOpen: false,
    isSwitchingCatalog: false,
    tenantSwitchEpoch: 0,

    setSession: (session) => {
      const user = session.user || session.currentUser || null;
      const tenant = session.activeTenant ?? resolveTenantForId(user?.tenantId, null);
      if (user && (session.status === 'authenticated' || session.status === 'needs_onboarding')) {
        localDb.save(STORAGE_KEY, {
          currentUser: user,
          activeTenant: tenant,
          status: session.status,
        } satisfies PersistedAuthSession);
      }
      set({
        status: session.status,
        currentUser: user,
        activeTenant: tenant,
        token: session.token || null,
        isLoading: false,
        error: null,
      });
      authService.setUsuarioActivo(user);
      cashService.setTenantId(tenant?.id || null);
      syncToAppStore(user);
    },

    initSession: async () => {
      const persisted = localDb.load<PersistedAuthSession | null>(STORAGE_KEY, null);

      // 1. Verificar siempre sesión viva en Supabase Auth primero (si está configurado/online)
      try {
        const supabase = getSupabaseClient();
        const { data } = await supabase.auth.getSession();
        if (data?.session?.user) {
          const supaUser = data.session.user;
          const provider = ((supaUser.app_metadata?.provider as string) || 'email') as AuthUserProfile['authProvider'];
          const { profile, tenant, suspended } = await authService.resolveSupabaseSessionProfile(supaUser, provider);

          if (suspended) {
            await get().logout();
            return;
          }

          // Nunca finalizar como 'authenticated' si aún tiene cambio obligatorio de contraseña pendiente
          if (profile.mustChangePassword) {
            localDb.remove(STORAGE_KEY);
            cashService.setTenantId(null);
            set({
              status: 'unauthenticated',
              currentUser: null,
              activeTenant: null,
              isLoading: false,
            });
            authService.setUsuarioActivo(null);
            syncToAppStore(null);
            return;
          }

          const fallbackTenant =
            persisted?.activeTenant ||
            get().activeTenant ||
            (profile.isSuperAdmin ? resolveTenantForId('tenant-01', null) : null);
          const resolvedTenant = tenant || resolveTenantForId(profile.tenantId, fallbackTenant);

          if (!resolvedTenant && !profile.isSuperAdmin) {
            const pendingSession: PersistedAuthSession = {
              currentUser: profile,
              activeTenant: null,
              status: 'needs_onboarding',
            };
            localDb.save(STORAGE_KEY, pendingSession);
            cashService.setTenantId(null);
            set({
              status: 'needs_onboarding',
              currentUser: profile,
              activeTenant: null,
              isLoading: false,
            });
            authService.setUsuarioActivo(profile);
            syncToAppStore(profile);
            return;
          }

          const finalProfile: AuthUserProfile = {
            ...profile,
            rol: profile.rol || 'vendedor',
            tenantId: resolvedTenant?.id || profile.tenantId,
          };

          const sessionData: PersistedAuthSession = {
            currentUser: finalProfile,
            activeTenant: resolvedTenant,
            status: 'authenticated',
          };
          localDb.save(STORAGE_KEY, sessionData);
          cashService.setTenantId(resolvedTenant?.id || null);

          set({
            status: 'authenticated',
            currentUser: finalProfile,
            activeTenant: resolvedTenant,
            isLoading: false,
          });
          authService.setUsuarioActivo(finalProfile);
          syncToAppStore(finalProfile);
          return;
        }
      } catch (err) {
        console.warn('Advertencia al sincronizar sesión Supabase:', err);
      }

      // 2. Respaldo offline / test / localDb cuando no hay sesión remota en Supabase
      if (persisted && persisted.currentUser && persisted.status === 'authenticated') {
        const localUser =
          userManagementService.obtenerUsuarioPorId(persisted.currentUser.id) ||
          userManagementService.obtenerUsuarioPorEmail(persisted.currentUser.email);
        if (persisted.currentUser.mustChangePassword || localUser?.mustChangePassword) {
          localDb.remove(STORAGE_KEY);
          cashService.setTenantId(null);
          set({
            status: 'unauthenticated',
            currentUser: null,
            activeTenant: null,
            isLoading: false,
          });
          authService.setUsuarioActivo(null);
          syncToAppStore(null);
          return;
        }

        const resolvedTenant =
          resolveTenantForId(persisted.currentUser.tenantId, persisted.activeTenant) ||
          (persisted.currentUser.isSuperAdmin ? resolveTenantForId('tenant-01', null) : null);

        if (!resolvedTenant && !persisted.currentUser.isSuperAdmin) {
          const onboardingSession: PersistedAuthSession = {
            currentUser: persisted.currentUser,
            activeTenant: null,
            status: 'needs_onboarding',
          };
          localDb.save(STORAGE_KEY, onboardingSession);
          cashService.setTenantId(null);
          set({
            status: 'needs_onboarding',
            currentUser: persisted.currentUser,
            activeTenant: null,
          });
          authService.setUsuarioActivo(persisted.currentUser);
          syncToAppStore(persisted.currentUser);
          return;
        }

        const restoredUser: AuthUserProfile = {
          ...persisted.currentUser,
          tenantId: resolvedTenant?.id || persisted.currentUser.tenantId,
        };
        cashService.setTenantId(resolvedTenant?.id || null);
        set({
          status: 'authenticated',
          currentUser: restoredUser,
          activeTenant: resolvedTenant,
        });
        authService.setUsuarioActivo(restoredUser);
        syncToAppStore(restoredUser);
        return;
      }

      if (persisted && persisted.currentUser && persisted.status === 'needs_onboarding') {
        cashService.setTenantId(null);
        set({
          status: 'needs_onboarding',
          currentUser: persisted.currentUser,
          activeTenant: null,
        });
        authService.setUsuarioActivo(persisted.currentUser);
        syncToAppStore(persisted.currentUser);
      }
    },

    loginWithProvider: async (provider, mockData) => {
      set({ isLoading: true, error: null });
      try {
        const result = await authService.loginWithProvider(provider, mockData);
        if (!result.ok || !result.user) {
          set({ isLoading: false, error: result.error || 'Error al autenticar' });
          return result;
        }

        const user = result.user;

        // Bypass UltraAdministrador Global GOD_MODE (pezcaderia.2022@gmail.com)
        if (isSuperAdmin(user.email)) {
          const allTenants = superAdminService.getTenants();
          const defaultTenantConfig = allTenants[0];
          const activeTenantData: TenantData = get().activeTenant || {
            id: defaultTenantConfig.id,
            razonSocial: defaultTenantConfig.razonSocial || defaultTenantConfig.nombre,
            nit: defaultTenantConfig.nit,
            ciudad: 'Bucaramanga',
            telefono: defaultTenantConfig.contactoTelefono || '3101234567',
            activo: true,
            createdAt: defaultTenantConfig.createdAt,
          };

          const updatedUser: AuthUserProfile = {
            ...user,
            tenantId: activeTenantData.id,
            rol: 'admin',
            isOwner: true,
            isSuperAdmin: true,
          };

          const sessionData: PersistedAuthSession = {
            currentUser: updatedUser,
            activeTenant: activeTenantData,
            status: 'authenticated',
          };
          localDb.save(STORAGE_KEY, sessionData);
          cashService.setTenantId(activeTenantData.id);

          set({
            status: 'authenticated',
            currentUser: updatedUser,
            activeTenant: activeTenantData,
            isLoading: false,
          });

          useSuperAdminStore.getState().selectTenant(activeTenantData.id);
          syncToAppStore(updatedUser);
          return { ok: true, user: updatedUser };
        }

        const tenantStatus = tenantOnboardingService.verificarEstadoUsuario(user.id);

        if (tenantStatus.tieneEmpresa && tenantStatus.tenantId) {
          const resolvedTenant = resolveTenantForId(tenantStatus.tenantId, get().activeTenant);
          const updatedUser: AuthUserProfile = {
            ...user,
            tenantId: tenantStatus.tenantId,
            rol: tenantStatus.rol || user.rol || 'admin',
            isOwner: tenantStatus.isOwner,
          };

          const sessionData: PersistedAuthSession = {
            currentUser: updatedUser,
            activeTenant: resolvedTenant,
            status: 'authenticated',
          };
          localDb.save(STORAGE_KEY, sessionData);

          set({
            status: 'authenticated',
            currentUser: updatedUser,
            activeTenant: resolvedTenant,
            isLoading: false,
          });

          syncToAppStore(updatedUser);
          return { ok: true, user: updatedUser, tenant: resolvedTenant };
        } else {
          // El usuario es nuevo o no tiene empresa asignada
          const sessionData: PersistedAuthSession = {
            currentUser: user,
            activeTenant: null,
            status: 'needs_onboarding',
          };
          localDb.save(STORAGE_KEY, sessionData);

          set({
            status: 'needs_onboarding',
            currentUser: user,
            activeTenant: null,
            isLoading: false,
          });

          return { ok: true, user };
        }
      } catch (err: any) {
        const msg = err.message || 'Error inesperado al iniciar sesión';
        set({ isLoading: false, error: msg });
        return { ok: false, error: msg };
      }
    },

    finalizeEmailLogin: (user, tenant) => {
      const prevTenantId = get().activeTenant?.id;
      const resolvedTenant = resolveTenantForId(user.tenantId, tenant ?? get().activeTenant);
      if (prevTenantId && resolvedTenant?.id && prevTenantId !== resolvedTenant.id) {
        resetAllStores();
      }
      const updatedUser: AuthUserProfile = {
        ...user,
        mustChangePassword: false,
        tenantId: resolvedTenant?.id || user.tenantId,
      };
      const sessionData: PersistedAuthSession = {
        currentUser: updatedUser,
        activeTenant: resolvedTenant,
        status: resolvedTenant ? 'authenticated' : 'needs_onboarding',
      };
      localDb.save(STORAGE_KEY, sessionData);
      cashService.setTenantId(resolvedTenant?.id || null);
      set({
        status: sessionData.status,
        currentUser: updatedUser,
        activeTenant: resolvedTenant,
        isLoading: false,
        error: null,
      });
      authService.setUsuarioActivo(updatedUser);
      syncToAppStore(updatedUser);
    },

    loginWithEmail: async (email, password) => {
      set({ isLoading: true, error: null });
      try {
        const result = await authService.loginWithEmail(email, password);
        if (!result.ok || !result.user) {
          set({ isLoading: false, error: result.error || 'Credenciales inválidas' });
          return result;
        }

        const user = result.user;
        const usuarioEnTenant =
          userManagementService.obtenerUsuarioPorId(user.id) ||
          userManagementService.obtenerUsuarioPorEmail(user.email);

        const requiresPasswordChange = Boolean(
          result.requiresPasswordChange ||
            user.mustChangePassword ||
            usuarioEnTenant?.mustChangePassword
        );

        // Bypass UltraAdministrador Global GOD_MODE (pezcaderia.2022@gmail.com)
        if (isSuperAdmin(user.email)) {
          const allTenants = superAdminService.getTenants();
          const defaultTenantConfig = allTenants[0];
          const activeTenantData: TenantData = get().activeTenant ||
            result.tenant || {
              id: defaultTenantConfig.id,
              razonSocial: defaultTenantConfig.razonSocial || defaultTenantConfig.nombre,
              nit: defaultTenantConfig.nit,
              ciudad: 'Bucaramanga',
              telefono: defaultTenantConfig.contactoTelefono || '3101234567',
              activo: true,
              createdAt: defaultTenantConfig.createdAt,
            };

          const updatedUser: AuthUserProfile = {
            ...user,
            tenantId: activeTenantData.id,
            rol: 'admin',
            isOwner: true,
            isSuperAdmin: true,
          };

          if (requiresPasswordChange) {
            set({ isLoading: false });
            return { ok: true, requiresPasswordChange: true, user: updatedUser, tenant: activeTenantData };
          }

          const sessionData: PersistedAuthSession = {
            currentUser: updatedUser,
            activeTenant: activeTenantData,
            status: 'authenticated',
          };
          localDb.save(STORAGE_KEY, sessionData);
          cashService.setTenantId(activeTenantData.id);

          set({
            status: 'authenticated',
            currentUser: updatedUser,
            activeTenant: activeTenantData,
            isLoading: false,
          });

          useSuperAdminStore.getState().selectTenant(activeTenantData.id);
          authService.setUsuarioActivo(updatedUser);
          syncToAppStore(updatedUser);
          return { ok: true, user: updatedUser, tenant: activeTenantData };
        }

        const tenantStatus = tenantOnboardingService.verificarEstadoUsuario(user.id);
        const resolvedTenantId =
          result.tenant?.id ||
          user.tenantId ||
          usuarioEnTenant?.tenantId ||
          (tenantStatus.tieneEmpresa ? tenantStatus.tenantId : undefined);
        const resolvedRole: RoleRbac =
          normalizeRoleToRbac(user.rol) ||
          (usuarioEnTenant ? mapCreationRoleToRoleRbac(usuarioEnTenant.rol) : undefined) ||
          tenantStatus.rol ||
          'vendedor';
        const resolvedTenant = resolveTenantForId(resolvedTenantId, result.tenant || null);

        const updatedUser: AuthUserProfile = {
          ...user,
          tenantId: resolvedTenant?.id || resolvedTenantId,
          rol: resolvedRole,
          isOwner: user.isOwner ?? tenantStatus.isOwner ?? false,
          mustChangePassword: requiresPasswordChange,
        };

        if (requiresPasswordChange) {
          set({ isLoading: false });
          return {
            ok: true,
            requiresPasswordChange: true,
            user: updatedUser,
            tenant: resolvedTenant,
          };
        }

        if (resolvedTenant || resolvedTenantId) {
          const finalTenant =
            resolvedTenant ||
            resolveTenantForId(resolvedTenantId, get().activeTenant) || {
              id: resolvedTenantId!,
              razonSocial: 'Empresa Activa',
              nit: '',
              ciudad: 'Bucaramanga',
              telefono: '',
              activo: true,
              createdAt: new Date().toISOString(),
            };

          const prevTenantId = get().activeTenant?.id;
          if (prevTenantId && prevTenantId !== finalTenant.id) {
            resetAllStores();
          }

          const sessionData: PersistedAuthSession = {
            currentUser: updatedUser,
            activeTenant: finalTenant,
            status: 'authenticated',
          };
          localDb.save(STORAGE_KEY, sessionData);
          cashService.setTenantId(finalTenant.id);

          set({
            status: 'authenticated',
            currentUser: updatedUser,
            activeTenant: finalTenant,
            isLoading: false,
          });

          authService.setUsuarioActivo(updatedUser);
          syncToAppStore(updatedUser);
          return { ok: true, user: updatedUser, tenant: finalTenant };
        } else {
          const sessionData: PersistedAuthSession = {
            currentUser: updatedUser,
            activeTenant: null,
            status: 'needs_onboarding',
          };
          localDb.save(STORAGE_KEY, sessionData);

          set({
            status: 'needs_onboarding',
            currentUser: updatedUser,
            activeTenant: null,
            isLoading: false,
          });

          return { ok: true, user: updatedUser };
        }
      } catch (err: any) {
        const msg = err.message || 'Error al autenticar por correo';
        set({ isLoading: false, error: msg });
        return { ok: false, error: msg };
      }
    },

    logout: async () => {
      set({ isLoading: true });
      try {
        await authService.logout();
      } catch (err) {
        console.warn('Advertencia durante logout en authService:', err);
      }
      resetAllStores();
      try {
        useDriverDeliveryPwaStore.getState().logout();
      } catch {
        // Ignorar
      }
      localDb.remove(STORAGE_KEY);
      localDb.remove('currentUser');
      localDb.remove('role');
      localDb.remove('driver_pwa_session');
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          Object.keys(localStorage).forEach((key) => {
            if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
              localStorage.removeItem(key);
            }
          });
        }
      } catch {}
      set({
        status: 'unauthenticated',
        currentUser: null,
        activeTenant: null,
        token: null,
        isLoading: false,
        error: null,
        tenantInvitations: [],
      });
      syncToAppStore(null);
    },

    completeOnboarding: async (data) => {
      const { currentUser } = get();
      if (!currentUser) {
        return { ok: false, error: 'No hay usuario autenticado' };
      }

      set({ isLoading: true, error: null });
      const result = await tenantOnboardingService.crearPrimerTenantConAdmin({
        userId: currentUser.id,
        userEmail: currentUser.email,
        ...data,
      });

      if (!result.ok || !result.tenant || !result.membership) {
        set({ isLoading: false, error: result.error || 'Error en el onboarding' });
        return result;
      }

      const updatedUser: AuthUserProfile = {
        ...currentUser,
        tenantId: result.tenant.id,
        rol: result.membership.role,
        isOwner: result.membership.isOwner,
      };

      const sessionData: PersistedAuthSession = {
        currentUser: updatedUser,
        activeTenant: result.tenant,
        status: 'authenticated',
      };
      localDb.save(STORAGE_KEY, sessionData);

      set({
        status: 'authenticated',
        currentUser: updatedUser,
        activeTenant: result.tenant,
        isLoading: false,
      });

      syncToAppStore(updatedUser);
      return result;
    },

    sendInvitation: async (data) => {
      const { currentUser, activeTenant } = get();
      if (!currentUser || !activeTenant) {
        return { ok: false, error: 'Debe haber un tenant activo para enviar invitaciones' };
      }

      const result = await tenantOnboardingService.crearInvitacionEmpleado({
        tenantId: activeTenant.id,
        invitedByUserId: currentUser.id,
        ...data,
      });

      if (result.ok && result.invitation) {
        set((state) => ({
          tenantInvitations: [...state.tenantInvitations, result.invitation!],
        }));
      }

      return result;
    },

    loadTenantInvitations: () => {
      const { activeTenant } = get();
      if (!activeTenant) {
        set({ tenantInvitations: [] });
        return;
      }
      const list = tenantOnboardingService.obtenerInvitacionesPorTenant(activeTenant.id);
      set({ tenantInvitations: list });
    },

    acceptInvitation: async (token) => {
      const { currentUser } = get();
      if (!currentUser) {
        return { ok: false, error: 'Debe iniciar sesión para canjear una invitación' };
      }

      set({ isLoading: true, error: null });
      const result = await tenantOnboardingService.canjearInvitacion({
        token,
        userId: currentUser.id,
        userEmail: currentUser.email,
      });

      if (!result.ok || !result.membership) {
        set({ isLoading: false, error: result.error || 'Error al canjear invitación' });
        return result;
      }

      const updatedUser: AuthUserProfile = {
        ...currentUser,
        tenantId: result.membership.tenantId,
        rol: result.membership.role,
        isOwner: result.membership.isOwner,
      };

      const resolvedTenant = resolveTenantForId(result.membership.tenantId, get().activeTenant);

      const sessionData: PersistedAuthSession = {
        currentUser: updatedUser,
        activeTenant: resolvedTenant,
        status: 'authenticated',
      };
      localDb.save(STORAGE_KEY, sessionData);

      set({
        status: 'authenticated',
        currentUser: updatedUser,
        activeTenant: resolvedTenant,
        pendingInviteToken: null,
        isLoading: false,
      });

      syncToAppStore(updatedUser);
      return result;
    },

    setPendingInviteToken: (token) => {
      set({ pendingInviteToken: token });
    },

    switchRoleDev: (role: RoleRbac) => {
      const { currentUser } = get();
      if (!currentUser) return;

      const updatedUser: AuthUserProfile = {
        ...currentUser,
        rol: role,
      };

      set({ currentUser: updatedUser });
      syncToAppStore(updatedUser);
    },

    setTenantSelectorOpen: (open: boolean) => {
      set({ isTenantSelectorOpen: open });
    },

    switchTenant: (tenantInput, options?: { syncStores?: boolean }) => {
      const perm = assertAdminClientPermission(
        'SWITCH_TENANT',
        useAppStore.getState().userRole,
        get().currentUser?.rol
      );
      if (!perm.allowed) {
        set({ error: perm.error || 'HTTP 403 Forbidden', isTenantSelectorOpen: false });
        return;
      }

      // Purga total síncrona antes de cargar el inquilino entrante (T-053-19)
      resetAllStores();

      const nextEpoch = (get().tenantSwitchEpoch || 0) + 1;
      const tenantRubro = (tenantInput as any).rubro;
      const normTenant: TenantData = {
        id: tenantInput.id,
        razonSocial: tenantInput.razonSocial || (tenantInput as any).nombre || 'Empresa',
        nit: tenantInput.nit || '',
        ciudad: tenantInput.ciudad || 'Bucaramanga',
        direccion: tenantInput.direccion,
        telefono: tenantInput.telefono || '',
        regimenTributario: tenantInput.regimenTributario || 'COMUN',
        rubro: tenantRubro,
        activo: tenantInput.activo ?? true,
        createdAt: tenantInput.createdAt || new Date().toISOString(),
      };

      const current = get().currentUser;
      const updatedUser: AuthUserProfile | null = current
        ? {
            ...current,
            tenantId: normTenant.id,
          }
        : null;

      const sessionData: PersistedAuthSession = {
        currentUser: updatedUser,
        activeTenant: normTenant,
        status: get().status,
      };
      localDb.save(STORAGE_KEY, sessionData);
      cashService.setTenantId(normTenant.id);

      useInventoryStore.getState().setSwitchingCatalog(true, normTenant.razonSocial);

      set({
        activeTenant: normTenant,
        currentUser: updatedUser,
        isTenantSelectorOpen: false,
        isSwitchingCatalog: true,
        tenantSwitchEpoch: nextEpoch,
      });

      useSuperAdminStore.getState().selectTenant(normTenant.id);

      if (options?.syncStores) {
        const tenantCfg = getTenantConfig(normTenant.id, tenantRubro);
        if (tenantCfg.vertical === 'hardware') {
          ferreteriaJosaseService.applyToStores().catch((err) => {
            console.error('Error sincronizando stores de Ferretería Josase:', err);
          });
        } else if (
          tenantCfg.vertical === 'seafood' ||
          normTenant.id.toLowerCase().includes('seafood')
        ) {
          ferreteriaJosaseService.restorePezcaderiaStores('admin', normTenant.id).catch((err) => {
            console.error('Error restaurando stores de La Pezcadería:', err);
          });
        }
      }
    },

    clearError: () => set({ error: null }),
  }))
);
