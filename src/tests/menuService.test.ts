import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, renderHook, act } from '@testing-library/react';
import { AppRouteId } from '../routes/AppRoute';
import {
  resolveEffectiveRole,
  getAllowedMenu,
  getFooterAdminMenuItem,
  isRouteAuthorized,
  getDomainForRoute,
  MENU_DOMAINS_SSOT,
  ROUTE_PERMISSIONS_SSOT,
  type EffectiveRole,
} from '../services/menuService';
import { parseHashToRoute, useHashRouting } from '../routes/useHashRouting';
import { SEAFOOD_CONFIG, HARDWARE_CONFIG } from '../config/tenantConfig';
import { AppRouter } from '../routes/AppRouter';
import App from '../App';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';

// Mock heavy views used by AppRouter integration test
vi.mock('../views/cash/CashFlowView', () => ({
  default: () => React.createElement('div', { 'data-testid': 'mock-cash-flow-view' }, 'CashFlowView'),
}));
vi.mock('../views/pos/components/CashierKanbanView', () => ({
  CashierKanbanView: () => React.createElement('div', { 'data-testid': 'mock-cashier-kanban-view' }, 'CashierKanbanView'),
}));
vi.mock('../views/DashboardView', () => ({
  default: () => React.createElement('div', { 'data-testid': 'mock-dashboard-view' }, 'DashboardView'),
}));

describe('TASK-067-03 (ERP-UX-057): menuService SSOT, Multi-Segment Hash Routing & AppRouter 403 Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      currentUser: null,
      activeTenant: {
        id: 'tenant-01',
        razonSocial: 'La Pezcadería SAS',
        nit: '901888777-4',
        ciudad: 'Bucaramanga',
        telefono: '3101234567',
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    });
    useAppStore.setState({
      userRole: 'vendedor',
      currentView: 'dashboard',
      currentRouteParams: undefined,
    });
    window.location.hash = '';
  });

  afterEach(() => {
    useAuthStore.setState({ currentUser: null, status: 'unauthenticated' });
    useAppStore.setState({ currentView: 'dashboard', currentRouteParams: undefined });
    window.location.hash = '';
  });

  it('1. Cubre de forma exhaustiva las 29 rutas oficiales AppRouteId en ROUTE_PERMISSIONS_SSOT y exactamente 5 dominios en MENU_DOMAINS_SSOT', () => {
    const allRoutes = Object.values(AppRouteId);
    expect(allRoutes).toHaveLength(29);
    expect(MENU_DOMAINS_SSOT).toHaveLength(5);
    expect(MENU_DOMAINS_SSOT.map((d) => d.id)).toEqual([
      'operacion_diaria',
      'comercial_clientes',
      'abastecimiento_bodega',
      'administracion_finanzas',
      'sistema_configuracion',
    ]);
    for (const routeId of allRoutes) {
      expect(ROUTE_PERMISSIONS_SSOT[routeId]).toBeDefined();
      expect(isRouteAuthorized(routeId, 'admin', SEAFOOD_CONFIG)).toBe(true);
      expect(getDomainForRoute(routeId)).not.toBeNull();
    }
    expect(isRouteAuthorized('ruta_inventada_xss', 'admin', SEAFOOD_CONFIG)).toBe(false);
  });

  it('2. Preserva roles granulares sin colapsar cajero -> vendedor y normaliza alias bodega -> bodeguero', () => {
    expect(resolveEffectiveRole('cajero', 'vendedor')).toBe('cajero');
    expect(resolveEffectiveRole('supervisor', 'administrativo')).toBe('supervisor');
    expect(resolveEffectiveRole('contador', 'administrativo')).toBe('contador');
    expect(resolveEffectiveRole('bodega', null)).toBe('bodeguero');
    expect(resolveEffectiveRole('gerente', null)).toBe('gerencia');
    expect(resolveEffectiveRole('superadmin', null)).toBe('admin');
    expect(resolveEffectiveRole('rol_desconocido', null)).toBe('vendedor'); // fail-closed least privilege
  });

  it('3. Aplica matriz RBAC estricta por cada uno de los 9 roles granulares', () => {
    // Cajero: exclusivamente Caja (CAJ) y Comandas (bloqueado en POS, dashboard, cartera, nómina, b2b, muelle, superadmin)
    const cajeroMenuIds = getAllowedMenu('cajero', SEAFOOD_CONFIG).flatMap((d) => d.items.map((i) => i.id));
    expect(cajeroMenuIds).toEqual([
      AppRouteId.CASHIER_KANBAN,
      AppRouteId.CASH_DESK,
    ]);
    expect(isRouteAuthorized(AppRouteId.POS, 'cajero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.POS_OFFLINE, 'cajero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.MOSTRADOR, 'cajero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.DASHBOARD, 'cajero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.ACCOUNTS_RECEIVABLE, 'cajero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.PAYROLL, 'cajero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.B2B_EXTERNAL_SALES, 'cajero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.DOCK_PURCHASES, 'cajero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.SUPERADMIN, 'cajero', SEAFOOD_CONFIG)).toBe(false);

    // Vendedor: exclusivamente POS, Mostrador, POS Offline y Comandas (bloqueado en caja, dashboard, clientes, b2b, precios, nomina, inventario, superadmin)
    const vendedorMenuIds = getAllowedMenu('vendedor', SEAFOOD_CONFIG).flatMap((d) => d.items.map((i) => i.id));
    expect(vendedorMenuIds).toEqual([
      AppRouteId.POS,
      AppRouteId.CASHIER_KANBAN,
    ]);
    expect(isRouteAuthorized(AppRouteId.POS, 'vendedor', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.POS_OFFLINE, 'vendedor', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.MOSTRADOR, 'vendedor', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.CASHIER_KANBAN, 'vendedor', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.DASHBOARD, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.CLIENTS, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.CRM, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.B2B_EXTERNAL_SALES, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.B2B_PORTAL, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.PRICES, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.ORDERS_KANBAN, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.CASH_DESK, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.PAYROLL, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.INVENTORY, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.SUPERADMIN, 'vendedor', SEAFOOD_CONFIG)).toBe(false);

    // Bodeguero: 3 dominios, autorizado en muelle/alistamiento/despachos/inventario; bloqueado en pos/caja/nomina/ventas_b2b
    const bodegaDomains = getAllowedMenu('bodega', SEAFOOD_CONFIG);
    expect(bodegaDomains).toHaveLength(3);
    expect(isRouteAuthorized(AppRouteId.DOCK_PURCHASES, 'bodeguero', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.ORDER_PICKING, 'bodeguero', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.DISPATCHES, 'bodeguero', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.POS, 'bodeguero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.CASH_DESK, 'bodeguero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.PAYROLL, 'bodeguero', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.B2B_EXTERNAL_SALES, 'bodeguero', SEAFOOD_CONFIG)).toBe(false);

    // Repartidor: únicamente dashboard y repartidor
    expect(isRouteAuthorized(AppRouteId.DASHBOARD, 'repartidor', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.DRIVER_PORTAL, 'repartidor', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.POS, 'repartidor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.DISPATCHES, 'repartidor', SEAFOOD_CONFIG)).toBe(false);

    // Solo admin accede a superadmin; getFooterAdminMenuItem siempre retorna null (superadmin ahora vive en Sistema y Configuración)
    const nonAdmins: EffectiveRole[] = ['gerencia', 'administrativo', 'supervisor', 'contador', 'vendedor', 'cajero', 'bodeguero', 'repartidor'];
    for (const r of nonAdmins) {
      expect(isRouteAuthorized(AppRouteId.SUPERADMIN, r, SEAFOOD_CONFIG)).toBe(false);
      expect(getFooterAdminMenuItem(r, SEAFOOD_CONFIG)).toBeNull();
    }
    expect(getFooterAdminMenuItem('admin', SEAFOOD_CONFIG)).toBeNull();
    expect(isRouteAuthorized(AppRouteId.SETTINGS, 'admin', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.SETTINGS, 'gerencia', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.SETTINGS, 'administrativo', SEAFOOD_CONFIG)).toBe(true);
    expect(isRouteAuthorized(AppRouteId.SETTINGS, 'vendedor', SEAFOOD_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.SETTINGS, 'cajero', SEAFOOD_CONFIG)).toBe(false);
  });

  it('4. Respeta ocultamiento multi-tenant (HARDWARE_CONFIG bloquea compras_muelle incluso para admin)', () => {
    expect(isRouteAuthorized(AppRouteId.DOCK_PURCHASES, 'admin', HARDWARE_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.COLD_STORAGE_RENTAL, 'admin', HARDWARE_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.MEAT_CUTTING, 'admin', HARDWARE_CONFIG)).toBe(false);
    expect(isRouteAuthorized(AppRouteId.B2B_PORTAL, 'admin', HARDWARE_CONFIG)).toBe(false);
  });

  it('5. parseHashToRoute soporta hashes simples, multi-segmento y query params', () => {
    expect(parseHashToRoute('#/finanzas/nomina')).toEqual({
      routeId: AppRouteId.PAYROLL,
      params: undefined,
    });
    expect(parseHashToRoute('#/ventas/b2b-externo?clienteId=c1')).toEqual({
      routeId: AppRouteId.B2B_EXTERNAL_SALES,
      params: { clienteId: 'c1' },
    });
    expect(parseHashToRoute('#/compras_muelle')).toEqual({
      routeId: AppRouteId.DOCK_PURCHASES,
      params: undefined,
    });
    expect(parseHashToRoute('#/sistema/ajustes')).toEqual({
      routeId: AppRouteId.SETTINGS,
      params: undefined,
    });
    expect(parseHashToRoute('#/no-existe-en-erp')).toBeNull();
  });

  it('6. AppRouter bloquea URL forzada con HTTP 403 (rbac-403-view) y permite a cajero abrir CashFlowView', async () => {
    // Cajero forzando #/nomina (useAppStore colapsado a 'vendedor', authUser conserva 'cajero')
    useAuthStore.setState({
      currentUser: { id: 'u-cajero', email: 'c@pez.co', nombre: 'Cajero', authProvider: 'mock', rol: 'cajero' },
    });
    useAppStore.setState({ userRole: 'vendedor', currentView: 'nomina' });
    const { rerender } = render(
      React.createElement(AppRouter, {
        handleCancelarPedidoDigital: vi.fn(),
        handleAprobarPedidoManual: vi.fn(),
      })
    );
    expect(screen.getByTestId('rbac-403-view')).toHaveTextContent(/403/);

    // Cajero accediendo a #/caja abre CashFlowView (no CashierKanbanView)
    useAppStore.setState({ userRole: 'vendedor', currentView: 'caja' });
    rerender(
      React.createElement(AppRouter, {
        handleCancelarPedidoDigital: vi.fn(),
        handleAprobarPedidoManual: vi.fn(),
      })
    );
    expect(await screen.findByTestId('mock-cash-flow-view')).toBeInTheDocument();

    // Vendedor forzando #/compras_muelle -> 403
    useAuthStore.setState({
      currentUser: { id: 'u-vend', email: 'v@pez.co', nombre: 'Vend', authProvider: 'mock', rol: 'vendedor' },
    });
    useAppStore.setState({ userRole: 'vendedor', currentView: 'compras_muelle' });
    rerender(
      React.createElement(AppRouter, {
        handleCancelarPedidoDigital: vi.fn(),
        handleAprobarPedidoManual: vi.fn(),
      })
    );
    expect(screen.getByTestId('rbac-403-view')).toHaveTextContent(/403/);

    // Admin en tenant-03 (Josase) forzando #/compras_muelle -> 403
    useAuthStore.setState({
      currentUser: { id: 'u-adm', email: 'a@pez.co', nombre: 'Adm', authProvider: 'mock', rol: 'admin' },
      activeTenant: {
        id: 'tenant-03',
        razonSocial: 'Ferretería Josase',
        nit: '900543210-9',
        ciudad: 'Bucaramanga',
        telefono: '3209876543',
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    });
    useAppStore.setState({ userRole: 'admin', currentView: 'compras_muelle' });
    rerender(
      React.createElement(AppRouter, {
        handleCancelarPedidoDigital: vi.fn(),
        handleAprobarPedidoManual: vi.fn(),
      })
    );
    expect(screen.getByTestId('rbac-403-view')).toHaveTextContent(/403/);
  });

  it('7. useHashRouting preserva deep-link multi-segmento y query params en montaje en frío', async () => {
    window.location.hash = '#/finanzas/nomina?employeeId=42';
    useAppStore.setState({ currentView: 'dashboard', currentRouteParams: undefined });

    renderHook(() => useHashRouting());

    expect(useAppStore.getState().currentView).toBe(AppRouteId.PAYROLL);
    expect(useAppStore.getState().currentRouteParams).toEqual({ employeeId: '42' });

    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(window.location.hash).toBe('#/finanzas/nomina?employeeId=42');
  });

  it('8. useHashRouting preserva query params en hashchange post-montaje y serializa params programáticos', async () => {
    window.location.hash = '#/dashboard';
    renderHook(() => useHashRouting());

    act(() => {
      window.location.hash = '#/ventas/b2b-externo?clienteId=c1&step=2';
      window.dispatchEvent(new Event('hashchange'));
    });

    expect(useAppStore.getState().currentView).toBe(AppRouteId.B2B_EXTERNAL_SALES);
    expect(useAppStore.getState().currentRouteParams).toEqual({ clienteId: 'c1', step: '2' });

    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(window.location.hash).toBe('#/ventas/b2b-externo?clienteId=c1&step=2');

    act(() => {
      useAppStore.getState().setCurrentView('pos', { quoteId: 'q-9' });
    });

    expect(useAppStore.getState().currentView).toBe(AppRouteId.POS);
    expect(window.location.hash).toBe('#/pos?quoteId=q-9');
  });

  it('9. App bloquea repartidor con RBAC 403 para cajero autenticado y mantiene driver-pwa-shell sin sesión', async () => {
    const originalInitSession = useAuthStore.getState().initSession;
    useAuthStore.setState({ initSession: vi.fn().mockResolvedValue(undefined) });

    try {
      // Caso A: cajero autenticado intentando abrir repartidor -> rbac-403-view (NO driver-pwa-shell)
      window.location.hash = '#/repartidor';
      useAuthStore.setState({
        status: 'authenticated',
        currentUser: { id: 'u-cajero', email: 'c@pez.co', nombre: 'Cajero', authProvider: 'mock', rol: 'cajero' },
      });
      useAppStore.setState({ userRole: 'vendedor', currentView: AppRouteId.DRIVER_PORTAL });

      const { rerender } = render(React.createElement(App));
      expect(screen.getByTestId('rbac-403-view')).toHaveTextContent(/403/);
      expect(screen.queryByTestId('driver-pwa-shell')).toBeNull();

      // Caso B: usuario no autenticado abriendo repartidor -> flujo PWA autónomo de conductor
      useAuthStore.setState({
        status: 'unauthenticated',
        currentUser: null,
      });
      useAppStore.setState({ currentView: AppRouteId.DRIVER_PORTAL });

      rerender(React.createElement(App));
      expect(
        await screen.findByTestId('driver-pwa-shell', {}, { timeout: 15000 })
      ).toBeInTheDocument();
      expect(screen.queryByTestId('rbac-403-view')).toBeNull();
    } finally {
      useAuthStore.setState({ initSession: originalInitSession });
    }
  });
});
