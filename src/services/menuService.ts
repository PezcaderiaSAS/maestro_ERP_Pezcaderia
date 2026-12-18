import { AppRouteId, type ERPViewKey } from '../routes/AppRoute';
import type { TenantFeatureConfig } from '../config/tenantConfig';

export type EffectiveRole =
  | 'admin'
  | 'gerencia'
  | 'administrativo'
  | 'supervisor'
  | 'contador'
  | 'vendedor'
  | 'cajero'
  | 'bodeguero'
  | 'repartidor';

export type MenuDomainId =
  | 'operacion_diaria'
  | 'comercial_clientes'
  | 'abastecimiento_bodega'
  | 'administracion_finanzas'
  | 'sistema_configuracion';

export type MenuIconKey =
  | 'ShoppingBag'
  | 'Layers'
  | 'Briefcase'
  | 'DollarSign'
  | 'Database'
  | 'Warehouse'
  | 'Scissors'
  | 'Snowflake'
  | 'Anchor'
  | 'ShoppingCart'
  | 'PackageCheck'
  | 'Truck'
  | 'BarChart3'
  | 'Users'
  | 'PieChart'
  | 'Store'
  | 'Wallet'
  | 'BookOpen'
  | 'UserCog'
  | 'LayoutDashboard'
  | 'Shield'
  | 'Building2'
  | 'Settings';

export interface MenuItemContract {
  id: AppRouteId;
  testId: string;
  label: string;
  iconKey: MenuIconKey;
  domainId: MenuDomainId;
  allowedRoles: readonly EffectiveRole[];
  activeKeys?: readonly (AppRouteId | ERPViewKey)[];
  badgeKey?: 'pendingPrepCount' | 'activeRoutesCount';
  badgeVariant?: 'cyan' | 'emerald' | 'amber' | 'rose';
  badgeText?: string;
  isFooterItem?: boolean;
}

export interface MenuDomainContract {
  id: MenuDomainId;
  title: string;
  items: readonly MenuItemContract[];
}

export interface RoutePermissionEntry {
  id: AppRouteId;
  domainId: MenuDomainId;
  allowedRoles: readonly EffectiveRole[];
}

const VALID_EFFECTIVE_ROLES: ReadonlySet<EffectiveRole> = new Set<EffectiveRole>([
  'admin',
  'gerencia',
  'administrativo',
  'supervisor',
  'contador',
  'vendedor',
  'cajero',
  'bodeguero',
  'repartidor',
]);

export function resolveEffectiveRole(
  authRole?: string | null,
  fallbackRole?: string | null
): EffectiveRole {
  const raw = (authRole || fallbackRole || 'vendedor').trim().toLowerCase();
  if (raw === 'bodega') return 'bodeguero';
  if (raw === 'superadmin' || raw === 'super_admin' || raw === 'administrador') return 'admin';
  if (raw === 'gerente') return 'gerencia';
  if (raw === 'conductor') return 'repartidor';
  if (VALID_EFFECTIVE_ROLES.has(raw as EffectiveRole)) {
    return raw as EffectiveRole;
  }
  return 'vendedor';
}

const ALL_OPERATIONAL_ROLES: readonly EffectiveRole[] = [
  'admin',
  'gerencia',
  'administrativo',
  'supervisor',
  'contador',
  'vendedor',
  'cajero',
  'bodeguero',
  'repartidor',
];

export const MENU_DOMAINS_SSOT: readonly MenuDomainContract[] = [
  {
    id: 'operacion_diaria',
    title: 'Operación Diaria',
    items: [
      {
        id: AppRouteId.POS,
        testId: 'nav-pos',
        label: 'Punto de Venta (POS)',
        iconKey: 'ShoppingBag',
        domainId: 'operacion_diaria',
        activeKeys: [AppRouteId.POS, AppRouteId.MOSTRADOR, AppRouteId.POS_OFFLINE],
        allowedRoles: ['admin', 'gerencia', 'vendedor', 'cajero', 'supervisor'],
      },
      {
        id: AppRouteId.CASHIER_KANBAN,
        testId: 'nav-comandas-kanban',
        label: 'Comandas',
        iconKey: 'Layers',
        domainId: 'operacion_diaria',
        activeKeys: [AppRouteId.CASHIER_KANBAN, AppRouteId.ORDERS_KANBAN],
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor', 'cajero'],
      },
      {
        id: AppRouteId.CASH_DESK,
        testId: 'nav-caja',
        label: 'Caja (CAJ)',
        iconKey: 'Database',
        domainId: 'operacion_diaria',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'cajero'],
      },
    ],
  },
  {
    id: 'comercial_clientes',
    title: 'Comercial y Clientes',
    items: [
      {
        id: AppRouteId.CLIENTS,
        testId: 'nav-clientes',
        label: 'Clientes',
        iconKey: 'Users',
        domainId: 'comercial_clientes',
        activeKeys: [AppRouteId.CLIENTS, AppRouteId.CRM],
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor'],
      },
      {
        id: AppRouteId.B2B_EXTERNAL_SALES,
        testId: 'nav-ventas-b2b',
        label: 'Ventas B2B',
        iconKey: 'Briefcase',
        domainId: 'comercial_clientes',
        activeKeys: [AppRouteId.B2B_EXTERNAL_SALES, AppRouteId.B2B_PORTAL],
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor'],
      },
      {
        id: AppRouteId.PRICES,
        testId: 'nav-precios',
        label: 'Cotizaciones/Precios',
        iconKey: 'DollarSign',
        domainId: 'comercial_clientes',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador', 'vendedor'],
      },
    ],
  },
  {
    id: 'abastecimiento_bodega',
    title: 'Abastecimiento y Bodega',
    items: [
      {
        id: AppRouteId.DOCK_PURCHASES,
        testId: 'nav-compras-muelle',
        label: 'Compras/Muelle',
        iconKey: 'Anchor',
        domainId: 'abastecimiento_bodega',
        activeKeys: [AppRouteId.DOCK_PURCHASES, AppRouteId.SUPPLIERS],
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
      },
      {
        id: AppRouteId.ORDER_PICKING,
        testId: 'nav-alistamiento',
        label: 'Alistamiento',
        iconKey: 'PackageCheck',
        domainId: 'abastecimiento_bodega',
        badgeKey: 'pendingPrepCount',
        badgeVariant: 'cyan',
        allowedRoles: ['admin', 'gerencia', 'bodeguero'],
      },
      {
        id: AppRouteId.DISPATCHES,
        testId: 'nav-despachos',
        label: 'Despachos/Rutas',
        iconKey: 'Truck',
        domainId: 'abastecimiento_bodega',
        activeKeys: [AppRouteId.DISPATCHES, AppRouteId.DRIVER_PORTAL],
        badgeKey: 'activeRoutesCount',
        badgeVariant: 'amber',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
      },
      {
        id: AppRouteId.INVENTORY,
        testId: 'nav-inventario',
        label: 'Inventario/Stock',
        iconKey: 'Warehouse',
        domainId: 'abastecimiento_bodega',
        activeKeys: [
          AppRouteId.INVENTORY,
          AppRouteId.KARDEX,
          AppRouteId.MEAT_CUTTING,
          AppRouteId.COLD_STORAGE_RENTAL,
        ],
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
      },
    ],
  },
  {
    id: 'administracion_finanzas',
    title: 'Administración y Finanzas',
    items: [
      {
        id: AppRouteId.ACCOUNTS_RECEIVABLE,
        testId: 'nav-cartera',
        label: 'Cartera',
        iconKey: 'Wallet',
        domainId: 'administracion_finanzas',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'cajero'],
      },
      {
        id: AppRouteId.ACCOUNTING,
        testId: 'nav-contabilidad',
        label: 'Facturación',
        iconKey: 'BookOpen',
        domainId: 'administracion_finanzas',
        activeKeys: [AppRouteId.ACCOUNTING, AppRouteId.HR, AppRouteId.PAYROLL],
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
      },
      {
        id: AppRouteId.DASHBOARD,
        testId: 'nav-dashboard',
        label: 'Reportes',
        iconKey: 'LayoutDashboard',
        domainId: 'administracion_finanzas',
        activeKeys: [AppRouteId.DASHBOARD, AppRouteId.OTIF_DASHBOARD],
        allowedRoles: ALL_OPERATIONAL_ROLES,
      },
    ],
  },
  {
    id: 'sistema_configuracion',
    title: 'Sistema y Configuración',
    items: [
      {
        id: AppRouteId.SUPERADMIN,
        testId: 'nav-superadmin',
        label: 'Usuarios/Roles',
        iconKey: 'Shield',
        domainId: 'sistema_configuracion',
        badgeText: 'ADMIN',
        badgeVariant: 'amber',
        allowedRoles: ['admin'],
      },
      {
        id: AppRouteId.WAREHOUSE_CONFIG,
        testId: 'nav-configuracion-bodegas',
        label: 'Sedes',
        iconKey: 'Building2',
        domainId: 'sistema_configuracion',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
      },
      {
        id: AppRouteId.SETTINGS,
        testId: 'nav-ajustes',
        label: 'Ajustes',
        iconKey: 'Settings',
        domainId: 'sistema_configuracion',
        allowedRoles: ['admin', 'gerencia', 'administrativo'],
      },
    ],
  },
];

export const ROUTE_PERMISSIONS_SSOT: Record<AppRouteId, RoutePermissionEntry> = {
  [AppRouteId.DASHBOARD]: {
    id: AppRouteId.DASHBOARD,
    domainId: 'administracion_finanzas',
    allowedRoles: ALL_OPERATIONAL_ROLES,
  },
  [AppRouteId.POS]: {
    id: AppRouteId.POS,
    domainId: 'operacion_diaria',
    allowedRoles: ['admin', 'gerencia', 'vendedor', 'cajero', 'supervisor'],
  },
  [AppRouteId.POS_OFFLINE]: {
    id: AppRouteId.POS_OFFLINE,
    domainId: 'operacion_diaria',
    allowedRoles: ['admin', 'gerencia', 'vendedor', 'cajero', 'supervisor'],
  },
  [AppRouteId.MOSTRADOR]: {
    id: AppRouteId.MOSTRADOR,
    domainId: 'operacion_diaria',
    allowedRoles: ['admin', 'gerencia', 'vendedor', 'cajero', 'supervisor'],
  },
  [AppRouteId.CASHIER_KANBAN]: {
    id: AppRouteId.CASHIER_KANBAN,
    domainId: 'operacion_diaria',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor', 'cajero'],
  },
  [AppRouteId.ORDERS_KANBAN]: {
    id: AppRouteId.ORDERS_KANBAN,
    domainId: 'operacion_diaria',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor', 'bodeguero'],
  },
  [AppRouteId.B2B_EXTERNAL_SALES]: {
    id: AppRouteId.B2B_EXTERNAL_SALES,
    domainId: 'comercial_clientes',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor'],
  },
  [AppRouteId.PRICES]: {
    id: AppRouteId.PRICES,
    domainId: 'comercial_clientes',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador', 'vendedor'],
  },
  [AppRouteId.CASH_DESK]: {
    id: AppRouteId.CASH_DESK,
    domainId: 'operacion_diaria',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'cajero'],
  },
  [AppRouteId.INVENTORY]: {
    id: AppRouteId.INVENTORY,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
  },
  [AppRouteId.WAREHOUSE_CONFIG]: {
    id: AppRouteId.WAREHOUSE_CONFIG,
    domainId: 'sistema_configuracion',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
  },
  [AppRouteId.KARDEX]: {
    id: AppRouteId.KARDEX,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'bodeguero'],
  },
  [AppRouteId.MEAT_CUTTING]: {
    id: AppRouteId.MEAT_CUTTING,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'bodeguero'],
  },
  [AppRouteId.COLD_STORAGE_RENTAL]: {
    id: AppRouteId.COLD_STORAGE_RENTAL,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
  },
  [AppRouteId.DOCK_PURCHASES]: {
    id: AppRouteId.DOCK_PURCHASES,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
  },
  [AppRouteId.SUPPLIERS]: {
    id: AppRouteId.SUPPLIERS,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
  },
  [AppRouteId.ORDER_PICKING]: {
    id: AppRouteId.ORDER_PICKING,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'bodeguero'],
  },
  [AppRouteId.DISPATCHES]: {
    id: AppRouteId.DISPATCHES,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
  },
  [AppRouteId.OTIF_DASHBOARD]: {
    id: AppRouteId.OTIF_DASHBOARD,
    domainId: 'administracion_finanzas',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador'],
  },
  [AppRouteId.DRIVER_PORTAL]: {
    id: AppRouteId.DRIVER_PORTAL,
    domainId: 'abastecimiento_bodega',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero', 'repartidor'],
  },
  [AppRouteId.CLIENTS]: {
    id: AppRouteId.CLIENTS,
    domainId: 'comercial_clientes',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor'],
  },
  [AppRouteId.CRM]: {
    id: AppRouteId.CRM,
    domainId: 'comercial_clientes',
    allowedRoles: ['admin', 'gerencia', 'vendedor'],
  },
  [AppRouteId.B2B_PORTAL]: {
    id: AppRouteId.B2B_PORTAL,
    domainId: 'comercial_clientes',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'vendedor'],
  },
  [AppRouteId.ACCOUNTS_RECEIVABLE]: {
    id: AppRouteId.ACCOUNTS_RECEIVABLE,
    domainId: 'administracion_finanzas',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'cajero'],
  },
  [AppRouteId.ACCOUNTING]: {
    id: AppRouteId.ACCOUNTING,
    domainId: 'administracion_finanzas',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
  },
  [AppRouteId.HR]: {
    id: AppRouteId.HR,
    domainId: 'administracion_finanzas',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
  },
  [AppRouteId.PAYROLL]: {
    id: AppRouteId.PAYROLL,
    domainId: 'administracion_finanzas',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
  },
  [AppRouteId.SUPERADMIN]: {
    id: AppRouteId.SUPERADMIN,
    domainId: 'sistema_configuracion',
    allowedRoles: ['admin'],
  },
  [AppRouteId.SETTINGS]: {
    id: AppRouteId.SETTINGS,
    domainId: 'sistema_configuracion',
    allowedRoles: ['admin', 'gerencia', 'administrativo'],
  },
};

export function getAllowedMenu(
  role: EffectiveRole | string,
  tenantConfig?: TenantFeatureConfig,
  options?: { includeFooterItems?: boolean }
): MenuDomainContract[] {
  const effectiveRole = resolveEffectiveRole(role);
  const hiddenKeys = tenantConfig?.hiddenNavKeys ?? [];
  const includeFooter = options?.includeFooterItems ?? true;

  return MENU_DOMAINS_SSOT.map((domain) => {
    const items = domain.items.filter((item) => {
      if (!includeFooter && item.isFooterItem) return false;
      if (hiddenKeys.includes(item.id)) return false;
      return item.allowedRoles.includes(effectiveRole);
    });
    return {
      id: domain.id,
      title: domain.title,
      items,
    };
  }).filter((domain) => domain.items.length > 0);
}

export function getFooterAdminMenuItem(
  _role: EffectiveRole | string,
  _tenantConfig?: TenantFeatureConfig
): MenuItemContract | null {
  return null;
}

export function isRouteAuthorized(
  routeId: AppRouteId | ERPViewKey | string,
  role: EffectiveRole | string,
  tenantConfig?: TenantFeatureConfig
): boolean {
  if (!routeId || typeof routeId !== 'string') return false;
  const normalizedRoute = routeId.trim().toLowerCase() as AppRouteId;
  const entry = ROUTE_PERMISSIONS_SSOT[normalizedRoute];
  if (!entry) return false;

  if (tenantConfig?.hiddenNavKeys?.includes(normalizedRoute)) {
    return false;
  }

  const effectiveRole = resolveEffectiveRole(role);
  return entry.allowedRoles.includes(effectiveRole);
}

export function getDomainForRoute(
  routeId: AppRouteId | ERPViewKey | string
): MenuDomainId | null {
  if (!routeId || typeof routeId !== 'string') return null;
  const normalizedRoute = routeId.trim().toLowerCase() as AppRouteId;
  return ROUTE_PERMISSIONS_SSOT[normalizedRoute]?.domainId ?? null;
}
