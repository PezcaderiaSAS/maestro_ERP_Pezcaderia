import React, { Suspense, lazy } from 'react';
import { RouteLoadingFallback } from '../components/common/RouteLoadingFallback';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { getTenantConfig } from '../config/tenantConfig';
import { isRouteAuthorized, resolveEffectiveRole } from '../services/menuService';
import { AppRouteId } from './AppRoute';

const DashboardView = lazy(() => import('../views/DashboardView'));
const POSView = lazy(() => import('../views/POSView'));
const InventoryView = lazy(() => import('../views/InventoryView'));
const HRView = lazy(() => import('../views/HRView'));
const PricingView = lazy(() => import('../views/PricingView'));
const ARView = lazy(() => import('../views/ARView'));
const ClientsView = lazy(() => import('../views/ClientsView'));
const SuppliersView = lazy(() => import('../views/SuppliersView'));
const OrderKanbanView = lazy(() => import('../views/OrderKanbanView'));
const CashierKanbanView = lazy(() =>
  import('../views/pos/components/CashierKanbanView').then((m) => ({ default: m.CashierKanbanView }))
);
const PayrollView = lazy(() => import('../views/PayrollView'));
const CRMView = lazy(() => import('../views/CRMView'));
const CashFlowView = lazy(() => import('../views/cash/CashFlowView'));
const AlistamientoBodegaView = lazy(() =>
  import('../views/inventory/AlistamientoBodegaView').then((m) => ({ default: m.AlistamientoBodegaView }))
);
const DispatchView = lazy(() =>
  import('../views/inventory/DispatchView').then((m) => ({ default: m.DispatchView }))
);
const AccountingView = lazy(() => import('../views/AccountingView'));
const ColdStorageRentalView = lazy(() =>
  import('../views/coldStorageRental/ColdStorageRentalView').then((m) => ({ default: m.ColdStorageRentalView }))
);
const B2BExternalSalesView = lazy(() =>
  import('../views/b2b/B2BExternalSalesView').then((m) => ({ default: m.B2BExternalSalesView }))
);
const PurchasesReceivingView = lazy(() =>
  import('../views/purchases/PurchasesReceivingView').then((m) => ({ default: m.PurchasesReceivingView }))
);
const DriverPortalView = lazy(() =>
  import('../views/driver/DriverPortalView').then((m) => ({ default: m.DriverPortalView }))
);
const OtifDashboardView = lazy(() =>
  import('../views/logistics/OtifDashboardView').then((m) => ({ default: m.OtifDashboardView }))
);
const B2BCustomerPortalView = lazy(() =>
  import('../views/b2b/portal/B2BCustomerPortalView').then((m) => ({ default: m.B2BCustomerPortalView }))
);
const SuperAdminMasterView = lazy(() =>
  import('../views/admin/SuperAdminMasterView').then((m) => ({ default: m.SuperAdminMasterView }))
);
const ResolucionesConfigView = lazy(() =>
  import('../views/settings/ResolucionesConfigView').then((m) => ({ default: m.ResolucionesConfigView }))
);
const MostradorView = lazy(() =>
  import('../views/mostrador/MostradorView').then((m) => ({ default: m.MostradorView }))
);
const PosDashboard = lazy(() =>
  import('../components/pos/PosDashboard').then((m) => ({ default: m.PosDashboard }))
);

export interface AppRouterProps {
  handleCancelarPedidoDigital: (logId: string) => void;
  handleAprobarPedidoManual: (logId: string, modo: 'parcial' | 'forzar') => void;
}

/**
 * Enrutador declarativo de vistas del ERP.
 * Despacha de forma exhaustiva las 29 pantallas según `currentView` en `useAppStore`
 * con guardia RBAC/Multi-Tenant universal HTTP 403 (`isRouteAuthorized`).
 */
export function AppRouter({ handleCancelarPedidoDigital, handleAprobarPedidoManual }: AppRouterProps) {
  const currentView = useAppStore((s) => s.currentView);
  const setCurrentView = useAppStore((s) => s.setCurrentView);
  const userRole = useAppStore((s) => s.userRole);
  const authUser = useAuthStore((s) => s.currentUser);
  const activeTenant = useAuthStore((s) => s.activeTenant);

  const effectiveRole = resolveEffectiveRole(authUser?.rol, userRole);
  const tenantConfig = getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);

  if (!isRouteAuthorized(currentView, effectiveRole, tenantConfig)) {
    return (
      <div
        data-testid="rbac-403-view"
        className="p-8 max-w-xl mx-auto mt-10 rounded-2xl border border-rose-500/40 bg-rose-500/10 text-rose-100 text-center space-y-2"
      >
        <h2 className="text-xl font-extrabold">HTTP 403 — Acceso Denegado</h2>
        <p className="text-sm opacity-90">
          No tienes permisos suficientes para acceder al módulo solicitado ({String(currentView)}).
        </p>
      </div>
    );
  }

  const renderView = () => {
    switch (currentView) {
      case 'dashboard':
        return <DashboardView />;
      case 'pos':
        return (
          <POSView
            handleCancelarPedidoDigital={handleCancelarPedidoDigital}
            handleAprobarPedidoManual={handleAprobarPedidoManual}
          />
        );
      case 'pos_offline':
        return <PosDashboard />;
      case 'inventario':
        return <InventoryView />;
      case 'configuracion_bodegas':
        return <InventoryView initialViewMode="configuracion_bodegas" />;
      case 'kardex':
        return <InventoryView initialViewMode="kardex" />;
      case 'compras_muelle':
        return <PurchasesReceivingView />;
      case 'despiece':
        return <InventoryView initialViewMode="despiece" />;
      case 'alistamiento':
        return <AlistamientoBodegaView />;
      case 'despachos':
        return <DispatchView />;
      case 'metricas_otif':
        return <OtifDashboardView />;
      case 'precios':
        return <PricingView />;
      case 'rrhh':
        return <HRView />;
      case 'nomina':
        return <PayrollView />;
      case 'cartera':
        return <ARView />;
      case 'clientes':
        return <ClientsView />;
      case 'compras':
        return <SuppliersView />;
      case 'comandas_kanban':
        return <CashierKanbanView />;
      case 'kanban':
        return (
          <OrderKanbanView
            onEditOrder={(quote) => {
              setCurrentView('pos');
              setTimeout(() => {
                const btn = document.getElementById(`quote-btn-${quote.id}`);
                if (btn) btn.click();
              }, 500);
            }}
          />
        );
      case 'crm':
        return <CRMView />;
      case 'caja':
        return <CashFlowView />;
      case 'contabilidad':
        return <AccountingView />;
      case 'alquiler_cf':
        return <ColdStorageRentalView />;
      case 'ventas_b2b':
        return <B2BExternalSalesView onNavigateToKanban={() => setCurrentView(AppRouteId.ORDERS_KANBAN)} />;
      case 'portal_b2b':
        return <B2BCustomerPortalView />;
      case 'repartidor':
        return <DriverPortalView />;
      case 'superadmin':
        return <SuperAdminMasterView />;
      case 'ajustes':
        return <ResolucionesConfigView />;
      case 'mostrador':
        return <MostradorView />;
      default:
        return <DashboardView />;
    }
  };

  return <Suspense fallback={<RouteLoadingFallback />}>{renderView()}</Suspense>;
}
