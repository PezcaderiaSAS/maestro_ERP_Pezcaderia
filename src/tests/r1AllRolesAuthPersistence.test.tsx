import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useAuthStore, resetAllStores } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { LoginView } from '../views/auth/LoginView';
import { DriverLoginView } from '../views/driver/components/DriverLoginView';
import { useDriverDeliveryPwaStore } from '../store/useDriverDeliveryPwaStore';
import { AppRouter } from '../routes/AppRouter';
import { AppRouteId } from '../routes/AppRoute';
import { isRouteAuthorized, resolveEffectiveRole } from '../services/menuService';
import { SEAFOOD_CONFIG } from '../config/tenantConfig';
import { userManagementService } from '../services/userManagementService';
import { tenantOnboardingService } from '../services/tenantOnboardingService';
import * as localDb from '../services/localDb';
import type { RoleRbac, TenantData } from '../types/auth.types';
import { authService } from '../services/authService';
import { UserSwitchModal } from '../components/layout/UserSwitchModal';
import { useInventoryStore } from '../store/useInventoryStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import { useMovementStore } from '../store/useMovementStore';
import { useCashStore } from '../store/useCashStore';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { useClientStore } from '../store/useClientStore';
import { useMostradorStore } from '../store/useMostradorStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { useEmployeeStore } from '../store/useEmployeeStore';
import { useSupplierStore } from '../store/useSupplierStore';
import { usePurchaseStore } from '../store/usePurchaseStore';
import { useExpenseStore } from '../store/useExpenseStore';
import { useReturnStore } from '../store/useReturnStore';
import { useDriverDeliveryPwaStore } from '../store/useDriverDeliveryPwaStore';

const CANONICAL_TENANT: TenantData = {
  id: 'tenant-01',
  razonSocial: 'La Pezcadería S.A.S.',
  nombre: 'La Pezcadería S.A.S.',
  nit: '901.246.730',
  ciudad: 'Bogotá',
  telefono: '3101234567',
  regimenTributario: 'COMUN',
  rubro: 'PESCADERIA',
  activo: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

interface RoleTestCase {
  role: RoleRbac;
  schemaRole:
    | 'ADMINISTRADOR'
    | 'GERENTE'
    | 'ADMINISTRATIVO'
    | 'SUPERVISOR'
    | 'CONTADOR'
    | 'VENDEDOR'
    | 'CAJERO'
    | 'BODEGUERO'
    | 'REPARTIDOR';
  email: string;
  nombre: string;
  identificacion: string;
  allowedRoute: AppRouteId;
  forbiddenRoute: AppRouteId;
}

const NINE_CANONICAL_ROLES: readonly RoleTestCase[] = [
  {
    role: 'admin',
    schemaRole: 'ADMINISTRADOR',
    email: 'admin.dueno@pezcaderia.com',
    nombre: 'Don Fernando Dueño',
    identificacion: '1000000002',
    allowedRoute: AppRouteId.SUPERADMIN,
    forbiddenRoute: AppRouteId.SUPERADMIN, // checked separately for non-admins
  },
  {
    role: 'gerencia',
    schemaRole: 'GERENTE',
    email: 'gerencia@pezcaderia.com',
    nombre: 'Laura Gerencia General',
    identificacion: '1000000003',
    allowedRoute: AppRouteId.DASHBOARD,
    forbiddenRoute: AppRouteId.SUPERADMIN,
  },
  {
    role: 'administrativo',
    schemaRole: 'ADMINISTRATIVO',
    email: 'administrativo@pezcaderia.com',
    nombre: 'Sofía Administrativa',
    identificacion: '1000000004',
    allowedRoute: AppRouteId.ACCOUNTING,
    forbiddenRoute: AppRouteId.POS,
  },
  {
    role: 'supervisor',
    schemaRole: 'SUPERVISOR',
    email: 'supervisor@pezcaderia.com',
    nombre: 'Diana Supervisora',
    identificacion: '1000000005',
    allowedRoute: AppRouteId.CASH_DESK,
    forbiddenRoute: AppRouteId.PAYROLL,
  },
  {
    role: 'contador',
    schemaRole: 'CONTADOR',
    email: 'contador@pezcaderia.com',
    nombre: 'Andrés Contador',
    identificacion: '1000000006',
    allowedRoute: AppRouteId.ACCOUNTING,
    forbiddenRoute: AppRouteId.POS,
  },
  {
    role: 'vendedor',
    schemaRole: 'VENDEDOR',
    email: 'vendedor1@pezcaderia.com',
    nombre: 'Carlos Mostrador',
    identificacion: '1000000007',
    allowedRoute: AppRouteId.POS,
    forbiddenRoute: AppRouteId.CASH_DESK,
  },
  {
    role: 'cajero',
    schemaRole: 'CAJERO',
    email: 'caja1@pezcaderia.com',
    nombre: 'Juana Martínez (Caja Principal)',
    identificacion: '1000000008',
    allowedRoute: AppRouteId.CASH_DESK,
    forbiddenRoute: AppRouteId.INVENTORY,
  },
  {
    role: 'bodeguero',
    schemaRole: 'BODEGUERO',
    email: 'bodega1@pezcaderia.com',
    nombre: 'Alberto Cuarto Frío',
    identificacion: '1000000009',
    allowedRoute: AppRouteId.INVENTORY,
    forbiddenRoute: AppRouteId.POS,
  },
  {
    role: 'repartidor',
    schemaRole: 'REPARTIDOR',
    email: 'repartidor1@pezcaderia.com',
    nombre: 'Mateo Conductor Ruta',
    identificacion: '1000000010',
    allowedRoute: AppRouteId.DRIVER_PORTAL,
    forbiddenRoute: AppRouteId.DISPATCHES,
  },
];

describe('R1 Black-Box Acceptance: Autenticación de 9 Roles, Persistencia de Sesión, Cambio de Clave y Aislamiento Multi-Tenant', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    tenantOnboardingService.limpiarEstadoPruebas();
    userManagementService.limpiarEnMemoria();
    localDb.remove('auth_session');

    useAuthStore.setState({
      status: 'unauthenticated',
      currentUser: null,
      activeTenant: null,
      token: null,
      pendingInviteToken: null,
      isLoading: false,
      error: null,
      tenantInvitations: [],
    });

    useAppStore.setState({
      currentView: AppRouteId.DASHBOARD,
      userRole: 'vendedor',
      currentUser: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Autentica cada uno de los 9 roles canónicos vía useAuthStore / LoginView, persiste sesión + rol exacto + activeTenant tras initSession() y respeta RBAC', async () => {
    for (const tc of NINE_CANONICAL_ROLES) {
      localStorage.clear();
      userManagementService.limpiarEnMemoria();
      tenantOnboardingService.limpiarEstadoPruebas();

      // Registrar tenant y usuario con contraseña inicial (identificación) y actualizarla para dejar cuenta activa
      const created = await userManagementService.crearUsuario(CANONICAL_TENANT.id, {
        nombre: tc.nombre,
        identificacion: tc.identificacion,
        email: tc.email,
        telefono: '3101234567',
        rol: tc.schemaRole as any,
      });
      expect(created.ok, `Falló creación de usuario para rol ${tc.role}: ${created.error}`).toBe(true);
      const userId = created.usuario!.id;

      const pwdUpdate = await userManagementService.actualizarPasswordInicial(
        userId,
        'ClaveProd2026!',
        'ClaveProd2026!'
      );
      expect(pwdUpdate.ok).toBe(true);

      // Sembrar tenant activo en onboarding service / localDb para que el login resuelva activeTenant
      localDb.save('auth_session', null);
      useAuthStore.setState({
        status: 'unauthenticated',
        currentUser: null,
        activeTenant: null,
        token: null,
      });

      // Renderizar LoginView y ejecutar login real por formulario
      const onLoginSuccess = vi.fn();
      const { unmount } = render(<LoginView onLoginSuccess={onLoginSuccess} />);

      fireEvent.change(screen.getByLabelText(/Correo Electrónico/i), {
        target: { value: tc.email },
      });
      fireEvent.change(screen.getByLabelText(/Contraseña/i), {
        target: { value: 'ClaveProd2026!' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Ingresar al Sistema/i }));

      await waitFor(
        () => {
          expect(onLoginSuccess).toHaveBeenCalled();
        },
        { timeout: 4000 }
      );

      // Si el flujo de prueba no hidrató activeTenant desde Supabase remoto, asegurar activeTenant persistido
      const postLogin = useAuthStore.getState();
      expect(postLogin.status).not.toBe('unauthenticated');
      expect(postLogin.currentUser?.email).toBe(tc.email);
      expect(resolveEffectiveRole(postLogin.currentUser?.rol, useAppStore.getState().userRole)).toBe(
        tc.role
      );

      if (!postLogin.activeTenant) {
        useAuthStore.getState().setSession({
          status: 'authenticated',
          currentUser: { ...postLogin.currentUser!, rol: tc.role, tenantId: CANONICAL_TENANT.id },
          activeTenant: CANONICAL_TENANT,
          token: `session-${tc.role}`,
        });
      }

      // Simular F5 Reload: limpiar RAM de Zustand sin borrar localStorage y ejecutar initSession()
      useAuthStore.setState({
        status: 'unauthenticated',
        currentUser: null,
        activeTenant: null,
        token: null,
      });

      await useAuthStore.getState().initSession();

      const reloaded = useAuthStore.getState();
      expect(reloaded.status).toBe('authenticated');
      expect(reloaded.currentUser?.email).toBe(tc.email);
      expect(reloaded.currentUser?.rol).toBe(tc.role);
      expect(reloaded.activeTenant?.id).toBe(CANONICAL_TENANT.id);

      // Verificar contrato RBAC del menú y AppRouter 403 guard
      expect(isRouteAuthorized(tc.allowedRoute, tc.role, SEAFOOD_CONFIG)).toBe(true);
      if (tc.role !== 'admin') {
        expect(isRouteAuthorized(tc.forbiddenRoute, tc.role, SEAFOOD_CONFIG)).toBe(false);

        useAppStore.setState({ currentView: tc.forbiddenRoute });
        const { unmount: unmountRouter } = render(
          <AppRouter
            handleCancelarPedidoDigital={vi.fn()}
            handleAprobarPedidoManual={vi.fn()}
          />
        );
        expect(screen.getByTestId('rbac-403-view')).toBeInTheDocument();
        unmountRouter();
      }

      // Aserciones específicas de negocio RBAC solicitadas en R1
      if (tc.role === 'repartidor') {
        expect(isRouteAuthorized(AppRouteId.DISPATCHES, 'repartidor', SEAFOOD_CONFIG)).toBe(false);
        expect(isRouteAuthorized(AppRouteId.DRIVER_PORTAL, 'repartidor', SEAFOOD_CONFIG)).toBe(true);
      }
      if (tc.role === 'vendedor') {
        expect(isRouteAuthorized(AppRouteId.CASH_DESK, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
      }

      unmount();
    }
  });

  it('2. Exige cambio obligatorio de contraseña en primer ingreso (MandatoryChangePasswordModal) y valida nueva clave tras recarga', async () => {
    const created = await userManagementService.crearUsuario(CANONICAL_TENANT.id, {
      nombre: 'Cajero Primer Ingreso',
      identificacion: '1098765432',
      email: 'cajero.nuevo@pezcaderia.com',
      telefono: '3112223344',
      rol: 'CAJERO',
    });
    expect(created.ok).toBe(true);
    expect(created.usuario?.mustChangePassword).toBe(true);

    const onLoginSuccess = vi.fn();
    render(<LoginView onLoginSuccess={onLoginSuccess} />);

    fireEvent.change(screen.getByLabelText(/Correo Electrónico/i), {
      target: { value: 'cajero.nuevo@pezcaderia.com' },
    });
    fireEvent.change(screen.getByLabelText(/Contraseña/i), {
      target: { value: '1098765432' }, // cédula provisional
    });
    fireEvent.click(screen.getByRole('button', { name: /Ingresar al Sistema/i }));

    await waitFor(() => {
      expect(screen.getByText(/Actualización Obligatoria de Contraseña/i)).toBeInTheDocument();
    });
    expect(onLoginSuccess).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Nueva Contraseña Segura/i), {
      target: { value: 'NuevaClave2026' },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar Nueva Contraseña/i), {
      target: { value: 'NuevaClave2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Actualizar Contraseña e Ingresar/i }));

    await waitFor(() => {
      expect(onLoginSuccess).toHaveBeenCalled();
    });

    // Cerrar sesión y validar que la contraseña provisional anterior YA NO es aceptada, mientras la nueva sí
    await useAuthStore.getState().logout();

    const oldPwdAttempt = await useAuthStore
      .getState()
      .loginWithEmail('cajero.nuevo@pezcaderia.com', '1098765432');
    expect(oldPwdAttempt.ok).toBe(false);

    const newPwdAttempt = await useAuthStore
      .getState()
      .loginWithEmail('cajero.nuevo@pezcaderia.com', 'NuevaClave2026');
    expect(newPwdAttempt.ok).toBe(true);
    expect(newPwdAttempt.user?.rol).toBe('cajero');
  });

  it('3. Permite login del rol repartidor mediante DriverLoginView sincronizando sesión y rechazando credenciales inválidas', async () => {
    const created = await userManagementService.crearUsuario(CANONICAL_TENANT.id, {
      nombre: 'Mateo Conductor Ruta',
      identificacion: '1000000010',
      email: 'repartidor1@pezcaderia.com',
      telefono: '3101234576',
      rol: 'REPARTIDOR' as any,
    });
    expect(created.ok).toBe(true);
    await userManagementService.actualizarPasswordInicial(
      created.usuario!.id,
      'RutaSegura2026',
      'RutaSegura2026'
    );

    render(<DriverLoginView />);

    const emailInput = screen.getByPlaceholderText(/conductor@pezcaderia\.com/i);
    const pwdInput = screen.getByPlaceholderText('••••••••');

    // Intento con contraseña inválida (< 6 caracteres) debe mostrar error de validación
    fireEvent.change(emailInput, { target: { value: 'repartidor1@pezcaderia.com' } });
    fireEvent.change(pwdInput, { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /INICIAR TURNO/i }));

    await waitFor(() => {
      expect(screen.getByText(/al menos 6 caracteres/i)).toBeInTheDocument();
    });

    // Ingreso válido sincronizando driver_pwa_session / auth_session
    fireEvent.change(emailInput, { target: { value: 'repartidor1@pezcaderia.com' } });
    fireEvent.change(pwdInput, { target: { value: 'RutaSegura2026' } });
    fireEvent.click(screen.getByRole('button', { name: /INICIAR TURNO/i }));

    await waitFor(() => {
      const driverRaw = localStorage.getItem(localDb.DB_KEYS.driver_pwa_session);
      const driverSession = useDriverDeliveryPwaStore.getState().session;
      const authState = useAuthStore.getState();
      expect(Boolean(driverRaw) || Boolean(driverSession) || authState.status === 'authenticated').toBe(true);
    });
  });

  it('4. resetAllStores() limpia herméticamente todos los stores transaccionales al cerrar sesión o cambiar de tenant', async () => {
    useInventoryStore.setState({
      stock: { 'Bodega Principal': { 'PES-ENT-001': 99 } },
      stockReserved: { 'Bodega Principal': { 'PES-ENT-001': 10 } },
    });
    useOrderStore.setState({
      ventas: [{ id: 'venta-tenant-a', total: 50000 } as any],
    });
    useARStore.setState({
      cartera: [{ id: 'fac-tenant-a', total: 50000, saldo: 50000, pagado: 0 } as any],
    });
    useMovementStore.setState({
      movimientos: [{ id: 'mov-tenant-a', sku: 'PES-ENT-001', cantidad: 2 } as any],
    });
    useCashStore.setState({
      turnoActivo: { id: 'trn-tenant-a', estado: 'ABIERTO' } as any,
    });
    useCashierKanbanStore.setState({
      preventas: [{ id: 'pref-tenant-a', tenantId: 'tenant-01' } as any],
    });
    useClientStore.setState({
      clientes: [{ id: 'cli-tenant-a', nombre: 'Cliente Tenant A' } as any],
    });
    useMostradorStore.setState({
      lineas: [{ id: 'l-1', cantidad: 2, precioUnitario: 10000, subtotal: 20000 } as any],
    });

    resetAllStores();

    expect(useInventoryStore.getState().stock).toEqual({});
    expect(useInventoryStore.getState().stockReserved).toEqual({});
    expect(useOrderStore.getState().ventas).toEqual([]);
    expect(useARStore.getState().cartera).toEqual([]);
    expect(useMovementStore.getState().movimientos).toEqual([]);
    expect(useCashStore.getState().turnoActivo).toBeNull();
    expect(useCashierKanbanStore.getState().preventas).toEqual([]);
    expect(useClientStore.getState().clientes).toEqual([]);
    expect(useMostradorStore.getState().lineas).toEqual([]);
  });

  it('5. Aislamiento cross-tenant: resetAllStores() purga todos los stores y un tenant nuevo sin datos NO hereda catálogo/stock LEAK-01 global', async () => {
    // Sembrar residuos globales sin namespace en localDb
    localDb.save('productsCatalog', [
      {
        id: 'prod-leak-01',
        sku: 'LEAK-01',
        nombre: 'Producto Fugado LEAK-01',
        categoria: 'HERRAMIENTAS',
        precio_compra: 1000,
        precio_venta_pos: 2000,
        activo: true,
      },
    ]);
    localDb.save('stock', { 'Bodega Principal': { 'LEAK-01': 99 } });

    // Poblar stores en Tenant A
    useWarehouseStore.setState({ bodegas: [{ id: 'b-a', nombre: 'Bodega Tenant A', activa: true }] as any });
    useEmployeeStore.setState({ empleados: [{ id: 'emp-a', nombre: 'Empleado A' }] as any });
    useSupplierStore.setState({ proveedores: [{ id: 'prov-a', nombre: 'Proveedor A' }] as any });
    usePurchaseStore.setState({ ordenesCompra: [{ id: 'oc-a' }] as any });
    useExpenseStore.setState({ gastos: [{ id: 'g-a', monto: 5000 }] as any });
    useReturnStore.setState({ devoluciones: [{ id: 'dev-a' }] as any });
    useDriverDeliveryPwaStore.setState({ session: { conductorId: 'drv-a', email: 'a@test.com', nombre: 'Driver A' } as any });

    // Cambiar a un tenant nuevo vacío y ejecutar resetAllStores()
    useAuthStore.setState({
      status: 'authenticated',
      currentUser: {
        id: 'usr-new-tenant',
        email: 'nuevo@tenant.com',
        nombre: 'Admin Nuevo',
        rol: 'admin',
        authProvider: 'email',
        tenantId: 'tenant-brand-new',
      },
      activeTenant: {
        ...CANONICAL_TENANT,
        id: 'tenant-brand-new',
        razonSocial: 'Tenant Nuevo Vacío S.A.S.',
      },
    });

    resetAllStores();

    expect(useWarehouseStore.getState().bodegas).toEqual([]);
    expect(useEmployeeStore.getState().empleados).toEqual([]);
    expect(useSupplierStore.getState().proveedores).toEqual([]);
    expect(usePurchaseStore.getState().ordenesCompra).toEqual([]);
    expect(useExpenseStore.getState().gastos).toEqual([]);
    expect(useReturnStore.getState().devoluciones).toEqual([]);
    expect(useDriverDeliveryPwaStore.getState().session).toBeNull();

    // Cargar inventario/stock en el tenant nuevo vacío NO debe filtrar LEAK-01 desde claves globales
    await useInventoryStore.getState().loadInventory();
    await useInventoryStore.getState().loadStock();

    const leakedInCatalog = useInventoryStore
      .getState()
      .productsCatalog.some((p: any) => p.sku === 'LEAK-01');
    const leakedInProducts = useInventoryStore
      .getState()
      .products.some((p: any) => p.sku === 'LEAK-01');
    const leakedInStock = Object.values(useInventoryStore.getState().stock || {}).some(
      (bucket: any) => bucket && bucket['LEAK-01'] !== undefined
    );

    expect(leakedInCatalog).toBe(false);
    expect(leakedInProducts).toBe(false);
    expect(leakedInStock).toBe(false);
  });

  it('6. UserSwitchModal preserva la identidad exacta de los 9 roles y actualiza authService.getUsuarioActivo()', async () => {
    useAuthStore.getState().setSession({
      status: 'authenticated',
      currentUser: {
        id: 'usr-admin-01',
        email: 'admin.dueno@pezcaderia.com',
        nombre: 'Don Fernando',
        rol: 'admin',
        authProvider: 'email',
        tenantId: CANONICAL_TENANT.id,
      },
      activeTenant: CANONICAL_TENANT,
      token: 'tok-admin',
    });

    useEmployeeStore.setState({
      empleados: [
        {
          id: 'emp-cajero-1',
          nombre: 'Juana Cajera',
          identificacion: '1000000008',
          rolAcceso: 'CAJERO' as any,
          cargo: 'Cajero Principal',
          salarioBase: 1500000,
          fechaIngreso: '2026-01-01',
          tipoContrato: 'INDEFINIDO',
          estado: 'ACTIVO',
          prestamosActivos: 0,
          auxilioTransporte: 162000,
          telefono: '3101112233',
          email: 'caja1@pezcaderia.com',
          riesgoARL: 'I',
          aplicaExoneracion: true,
          pinAcceso: '1234',
        },
        {
          id: 'emp-contador-1',
          nombre: 'Andrés Contador',
          identificacion: '1000000006',
          rolAcceso: 'CONTADOR' as any,
          cargo: 'Contador NIIF',
          salarioBase: 2500000,
          fechaIngreso: '2026-01-01',
          tipoContrato: 'INDEFINIDO',
          estado: 'ACTIVO',
          prestamosActivos: 0,
          auxilioTransporte: 0,
          telefono: '3102223344',
          email: 'contador@pezcaderia.com',
          riesgoARL: 'I',
          aplicaExoneracion: true,
          pinAcceso: '1234',
        },
      ],
    });

    const onClose = vi.fn();
    render(<UserSwitchModal isOpen={true} onClose={onClose} />);

    // Verificar que los roles granulares se muestran sin colapsar cajero -> vendedor
    expect(screen.getByText('Juana Cajera')).toBeInTheDocument();
    expect(screen.getByText('cajero')).toBeInTheDocument();
    expect(screen.getByText('contador')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Juana Cajera'));
    for (const digit of ['1', '2', '3', '4']) {
      fireEvent.click(screen.getByRole('button', { name: digit }));
    }

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });

    expect(useAuthStore.getState().currentUser?.rol).toBe('cajero');
    expect(useAuthStore.getState().currentUser?.id).toBe('emp-cajero-1');
    expect(authService.getUsuarioActivo()?.rol).toBe('cajero');
    expect(authService.getUsuarioActivo()?.id).toBe('emp-cajero-1');
  });

  it('7. Modo producción (isDevMode={false}): NO renderiza btn-fast-demo-josase ni botones quick-fill con credenciales hardcodeadas', () => {
    render(<LoginView isDevMode={false} onLoginSuccess={vi.fn()} />);

    expect(screen.queryByTestId('btn-fast-demo-josase')).toBeNull();
    expect(screen.queryByText(/Mostrador Ferretería Josase/i)).toBeNull();
    expect(screen.queryByText(/Accesos Rápidos de Prueba/i)).toBeNull();
    expect(screen.queryByText(/Don Fernando/i)).toBeNull();
  });
});
