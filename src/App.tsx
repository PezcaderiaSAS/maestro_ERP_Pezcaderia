import { useEffect, useState, useCallback, Suspense, lazy } from 'react';
import { useAuthStore } from './store/useAuthStore';
import { useAppStore } from './store/useAppStore';
import { useOrderStore } from './store/useOrderStore';
import { EnterpriseSidebar, type ERPViewKey } from './components/layout/EnterpriseSidebar';
import { EnterpriseTopbar } from './components/layout/EnterpriseTopbar';
import { getMainLayoutClasses } from './components/layout/layoutModes';
import { GlobalOmniboxModal } from './components/layout/GlobalOmniboxModal';
import { ConsentGateModal } from './components/legal/ConsentGateModal';
import { PwaUpdatePromptModal } from './components/pwa/PwaUpdatePromptModal';
import { RouteLoadingFallback } from './components/common/RouteLoadingFallback';
import { LoginView } from './views/auth/LoginView';
import { TenantOnboardingWizard } from './views/auth/components/TenantOnboardingWizard';
import { tenantOnboardingService } from './services/tenantOnboardingService';

const DevTestDashboard = lazy(() =>
  import('./dev/DevTestDashboard').then((m) => ({ default: m.DevTestDashboard }))
);
const DriverPortalView = lazy(() =>
  import('./views/driver/DriverPortalView').then((m) => ({ default: m.DriverPortalView }))
);
import { AppRouteId } from './routes/AppRoute';
import { AppRouter } from './routes/AppRouter';
import { useHashRouting } from './routes/useHashRouting';
import { isRouteAuthorized, resolveEffectiveRole } from './services/menuService';
import { getTenantConfig } from './config/tenantConfig';
import { deliveryRouteService, DELIVERY_ROUTES_UPDATED_EVENT } from './services/deliveryRouteService';
import { useAppListeners } from './hooks/useAppListeners';
import { useDataBootstrapper } from './hooks/useDataBootstrapper';
import { useOutboxWorker } from './hooks/useOutboxWorker';
import { useDigitalOrdersIntegration } from './hooks/useDigitalOrdersIntegration';

// Re-exportaciones públicas para compatibilidad 100% hacia atrás
export { generateId, toTitleCase } from './lib/utils';
export type { Cliente, Proveedor, Conductor, DevolucionPedido, ProductCatalog, ProductPricing, Product, Venta, ItemVenta } from './types/erp.types';
export type { Empleado, NominaRegistro } from './store/useEmployeeStore';
export type { Gasto } from './store/useExpenseStore';
export type { CategoriaConfig } from './store/useCategoryStore';
export type { DomainEvent, SyncJob } from './store/useEventStore';
export type { DynamicField } from './store/useDynamicFieldStore';
export type { MovimientoInventario } from './store/useMovementStore';
export type { ItemOrdenCompra, OrdenCompra } from './store/usePurchaseStore';
export type { LogIntegracion } from './store/useIntegrationStore';
export { INITIAL_CLIENTS, INITIAL_PROVEEDORES, INITIAL_PRODUCTS, migrateProductsToCatalogAndPricing } from './data/appSeedData';

/**
 * Componente Raíz del ERP La Pezcadería.
 * Orquestador ultraligero que compone la infraestructura, autenticación, layout shell y enrutamiento.
 */
export default function App() {
  const authStatus = useAuthStore((s) => s.status);
  const authUser = useAuthStore((s) => s.currentUser);
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const initSession = useAuthStore((s) => s.initSession);

  useEffect(() => {
    initSession();
  }, [initSession]);

  // T-053-04: Prefetching inteligente post-login de vistas críticas del mostrador e inventario
  useEffect(() => {
    if (authStatus !== 'authenticated' || typeof window === 'undefined') return;
    const prefetchCriticalRoutes = () => {
      void import('./views/POSView');
      void import('./views/InventoryView');
    };
    const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => void) | undefined;
    if (typeof ric === 'function') {
      ric(prefetchCriticalRoutes, { timeout: 2000 });
      return undefined;
    } else {
      const timer = window.setTimeout(prefetchCriticalRoutes, 300);
      return () => window.clearTimeout(timer);
    }
  }, [authStatus]);

  const {
    userRole,
    setUserRole,
    currentView,
    setCurrentView,
    sidebarOpen,
    toggleSidebar,
    theme,
    toggleTheme,
    setTheme,
  } = useAppStore();

  const quotations = useOrderStore((s) => s.quotations);
  const [isOmniboxOpen, setIsOmniboxOpen] = useState(false);
  const [activeRoutesCount, setActiveRoutesCount] = useState<number>(() =>
    deliveryRouteService.obtenerConteoRutasActivas()
  );

  useEffect(() => {
    const refreshActiveRoutes = () => {
      setActiveRoutesCount(deliveryRouteService.obtenerConteoRutasActivas());
    };
    refreshActiveRoutes();
    window.addEventListener(DELIVERY_ROUTES_UPDATED_EVENT, refreshActiveRoutes);
    window.addEventListener('storage', refreshActiveRoutes);
    return () => {
      window.removeEventListener(DELIVERY_ROUTES_UPDATED_EVENT, refreshActiveRoutes);
      window.removeEventListener('storage', refreshActiveRoutes);
    };
  }, []);
  const handleToggleOmnibox = useCallback(() => setIsOmniboxOpen((prev) => !prev), []);

  // Hooks orquestadores desacoplados (SRP)
  useHashRouting();
  useAppListeners({ onToggleOmnibox: handleToggleOmnibox });
  useDataBootstrapper();
  useOutboxWorker();
  const { handleCancelarPedidoDigital, handleAprobarPedidoManual } = useDigitalOrdersIntegration();

  const isAuthenticated =
    authStatus === 'authenticated' && Boolean(authUser) && Boolean(activeTenant);
  const needsOnboarding = authStatus === 'needs_onboarding' && Boolean(authUser);
  const effectiveRole = resolveEffectiveRole(authUser?.rol, userRole);
  const tenantConfig = getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);

  // Sincroniza sesión del portal móvil si el usuario autenticado es repartidor
  useEffect(() => {
    if (isAuthenticated && effectiveRole === 'repartidor' && authUser) {
      void import('./store/useDriverDeliveryPwaStore').then(({ useDriverDeliveryPwaStore }) => {
        const pwaStore = useDriverDeliveryPwaStore.getState();
        if (!pwaStore.session || pwaStore.session.email.toLowerCase() !== authUser.email.toLowerCase()) {
          pwaStore.syncFromAuthUser({
            id: authUser.id,
            email: authUser.email,
            nombre: authUser.nombre,
          });
        }
      });
    }
  }, [isAuthenticated, effectiveRole, authUser]);

  // Modo PWA Standalone para Conductor / Repartidor Móvil:
  // - Sin sesión ERP (!isAuthenticated && !needsOnboarding): permite login autónomo de conductor (/repartidor -> DriverLoginView).
  // - Con sesión ERP (isAuthenticated): exige autorización RBAC/Tenant; roles no autorizados (cajero, vendedor, contador)
  //   continúan al shell ERP donde AppRouter renderiza HTTP 403 (data-testid="rbac-403-view").
  if (
    currentView === AppRouteId.DRIVER_PORTAL &&
    ((!isAuthenticated && !needsOnboarding) ||
      (isAuthenticated && isRouteAuthorized(AppRouteId.DRIVER_PORTAL, effectiveRole, tenantConfig)))
  ) {
    return (
      <div className="w-screen h-screen overflow-y-auto bg-slate-950 font-sans select-none">
        <Suspense fallback={<RouteLoadingFallback />}>
          <DriverPortalView />
        </Suspense>
        <ConsentGateModal />
        {import.meta.env.DEV && (
          <Suspense fallback={null}>
            <DevTestDashboard />
          </Suspense>
        )}
      </div>
    );
  }

  // Onboarding pendiente tras autenticación inicial sin empresa asignada
  if (needsOnboarding && authUser) {
    return (
      <div className="w-screen h-screen overflow-y-auto bg-[#070A10] font-sans select-none flex items-center justify-center p-4">
        <TenantOnboardingWizard
          onSuccess={({ tenantId, razonSocial }) => {
            const tenant = tenantOnboardingService.obtenerTenantPorId(tenantId) || {
              id: tenantId,
              razonSocial,
              nit: '',
              ciudad: 'Bucaramanga',
              telefono: '',
              activo: true,
              createdAt: new Date().toISOString(),
            };
            useAuthStore.getState().setSession({
              status: 'authenticated',
              currentUser: { ...authUser, tenantId, rol: 'admin', isOwner: true },
              activeTenant: tenant,
            });
          }}
          onCancel={() => {
            void useAuthStore.getState().logout();
          }}
        />
        <ConsentGateModal />
      </div>
    );
  }

  // Guardia de Autenticación SPEC-035 / SPEC-036
  if (!isAuthenticated) {
    return (
      <div className="w-screen h-screen overflow-y-auto bg-[#070A10] font-sans select-none">
        <LoginView
          isDevMode={import.meta.env.DEV && import.meta.env.VITE_ALLOW_DEV_FAST_LOGIN === 'true'}
        />
        <ConsentGateModal />
        {import.meta.env.DEV && (
          <Suspense fallback={null}>
            <DevTestDashboard />
          </Suspense>
        )}
      </div>
    );
  }

  return (
    <div 
      className="flex h-screen w-screen overflow-hidden bg-[#070A10] text-slate-100 font-sans select-none relative" 
      style={{ backgroundColor: 'var(--bg-color, #070A10)', color: 'var(--text-primary, #F8FAFC)' }}
    >
      {/* Mesh Gradients de Fondo (Depth Field) */}
      <div 
        aria-hidden="true" 
        className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-cyan-600/10 blur-[120px] pointer-events-none" 
      />
      <div 
        aria-hidden="true" 
        className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-indigo-600/10 blur-[140px] pointer-events-none" 
      />

      {/* Enterprise Sidebar Flotante V8 */}
      <EnterpriseSidebar
        currentView={currentView as ERPViewKey}
        onSelectView={(v) => setCurrentView(v)}
        isOpen={sidebarOpen}
        onToggleOpen={toggleSidebar}
        onCloseSession={() => useAuthStore.getState().logout()}
        userRole={effectiveRole}
        onChangeRole={(r) => setUserRole(r as any)}
        pendingPrepCount={quotations.filter((q) => q.estado === 'Approved' || q.estado === 'Pausado').length}
        activeRoutesCount={activeRoutesCount}
      />

      {/* Área de Contenido Principal con Topbar Flotante V8 */}
      <div className={`flex-1 flex flex-col min-w-0 h-full overflow-hidden transition-all duration-300 relative z-10 ${sidebarOpen ? 'lg:pl-[284px]' : 'lg:pl-[88px]'}`}>
        <EnterpriseTopbar
          currentView={currentView as ERPViewKey}
          onNavigateHome={() => setCurrentView('dashboard')}
          onNavigatePOS={() => setCurrentView('pos')}
          onNavigateKanban={() => setCurrentView('comandas_kanban')}
          onToggleSidebar={toggleSidebar}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSelectTheme={(t) => setTheme(t as any)}
          activeBodega="Bodega Principal"
          onOpenOmnibox={() => setIsOmniboxOpen(true)}
        />

        <main className={getMainLayoutClasses(currentView as string)}>
          <AppRouter
            handleCancelarPedidoDigital={handleCancelarPedidoDigital}
            handleAprobarPedidoManual={handleAprobarPedidoManual}
          />
        </main>
      </div>

      <GlobalOmniboxModal
        isOpen={isOmniboxOpen}
        onClose={() => setIsOmniboxOpen(false)}
        onNavigate={(v) => setCurrentView(v as any)}
      />
      <ConsentGateModal />
      <PwaUpdatePromptModal />
      {import.meta.env.DEV && (
        <Suspense fallback={null}>
          <DevTestDashboard />
        </Suspense>
      )}
    </div>
  );
}
