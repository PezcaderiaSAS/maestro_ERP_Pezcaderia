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
  | 'ventas_caja'
  | 'wms_planta'
  | 'compras_logistica'
  | 'clientes_crm'
  | 'finanzas_personal'
  | 'control_sistema';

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
  | 'Shield';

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
    id: 'ventas_caja',
    title: 'VENTAS & CAJA',
    items: [
      {
        id: AppRouteId.POS,
        testId: 'nav-pos',
        label: 'Punto de Venta (POS)',
        iconKey: 'ShoppingBag',
        domainId: 'ventas_caja',
        activeKeys: [AppRouteId.POS, AppRouteId.MOSTRADOR],
        allowedRoles: ['admin', 'gerencia', 'vendedor', 'cajero', 'supervisor'],
      },
      {
        id: AppRouteId.CASHIER_KANBAN,
        testId: 'nav-comandas-kanban',
        label: 'Preventas (Kanban)',
        iconKey: 'Layers',
        domainId: 'ventas_caja',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor', 'cajero'],
      },
      {
        id: AppRouteId.B2B_EXTERNAL_SALES,
        testId: 'nav-ventas-b2b',
        label: 'Ventas B2B',
        iconKey: 'Briefcase',
        domainId: 'ventas_caja',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor'],
      },
      {
        id: AppRouteId.PRICES,
        testId: 'nav-precios',
        label: 'Cotizaciones B2B',
        iconKey: 'DollarSign',
        domainId: 'ventas_caja',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador', 'vendedor'],
      },
      {
        id: AppRouteId.CASH_DESK,
        testId: 'nav-caja',
        label: 'Control de Cajas',
        iconKey: 'Database',
        domainId: 'ventas_caja',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'cajero'],
      },
    ],
  },
  {
    id: 'wms_planta',
    title: 'BODEGA & WMS',
    items: [
      {
        id: AppRouteId.INVENTORY,
        testId: 'nav-inventario',
        label: 'Bodegas & WMS',
        iconKey: 'Warehouse',
        domainId: 'wms_planta',
        activeKeys: [AppRouteId.INVENTORY, AppRouteId.WAREHOUSE_CONFIG, AppRouteId.KARDEX],
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
      },
      {
        id: AppRouteId.MEAT_CUTTING,
        testId: 'nav-despiece',
        label: 'Producción & Yield',
        iconKey: 'Scissors',
        domainId: 'wms_planta',
        allowedRoles: ['admin', 'gerencia', 'bodeguero'],
      },
      {
        id: AppRouteId.COLD_STORAGE_RENTAL,
        testId: 'nav-alquiler-cf',
        label: 'Alquiler Cuarto Frío',
        iconKey: 'Snowflake',
        domainId: 'wms_planta',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
      },
    ],
  },
  {
    id: 'compras_logistica',
    title: 'COMPRAS & LOGÍSTICA',
    items: [
      {
        id: AppRouteId.DOCK_PURCHASES,
        testId: 'nav-compras-muelle',
        label: 'Compras en Muelle',
        iconKey: 'Anchor',
        domainId: 'compras_logistica',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
      },
      {
        id: AppRouteId.SUPPLIERS,
        testId: 'nav-compras',
        label: 'Órdenes de Compra',
        iconKey: 'ShoppingCart',
        domainId: 'compras_logistica',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
      },
      {
        id: AppRouteId.ORDER_PICKING,
        testId: 'nav-alistamiento',
        label: 'Alistamiento B2B',
        iconKey: 'PackageCheck',
        domainId: 'compras_logistica',
        badgeKey: 'pendingPrepCount',
        badgeVariant: 'cyan',
        allowedRoles: ['admin', 'gerencia', 'bodeguero'],
      },
      {
        id: AppRouteId.DISPATCHES,
        testId: 'nav-despachos',
        label: 'Despachos & Rutas',
        iconKey: 'Truck',
        domainId: 'compras_logistica',
        badgeKey: 'activeRoutesCount',
        badgeVariant: 'amber',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
      },
      {
        id: AppRouteId.OTIF_DASHBOARD,
        testId: 'nav-metricas-otif',
        label: 'Métricas OTIF & SLA',
        iconKey: 'BarChart3',
        domainId: 'compras_logistica',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador'],
      },
    ],
  },
  {
    id: 'clientes_crm',
    title: 'CLIENTES & CRM',
    items: [
      {
        id: AppRouteId.CLIENTS,
        testId: 'nav-clientes',
        label: 'Directorio Clientes',
        iconKey: 'Users',
        domainId: 'clientes_crm',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor'],
      },
      {
        id: AppRouteId.CRM,
        testId: 'nav-crm',
        label: 'CRM Comercial',
        iconKey: 'PieChart',
        domainId: 'clientes_crm',
        allowedRoles: ['admin', 'gerencia', 'vendedor'],
      },
      {
        id: AppRouteId.B2B_PORTAL,
        testId: 'nav-portal-b2b',
        label: 'Portal HORECA',
        iconKey: 'Store',
        domainId: 'clientes_crm',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'vendedor'],
      },
    ],
  },
  {
    id: 'finanzas_personal',
    title: 'FINANZAS & PERSONAL',
    items: [
      {
        id: AppRouteId.ACCOUNTS_RECEIVABLE,
        testId: 'nav-cartera',
        label: 'Cartera & Cobranzas',
        iconKey: 'Wallet',
        domainId: 'finanzas_personal',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'cajero'],
      },
      {
        id: AppRouteId.ACCOUNTING,
        testId: 'nav-contabilidad',
        label: 'Contabilidad NIIF',
        iconKey: 'BookOpen',
        domainId: 'finanzas_personal',
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
      },
      {
        id: AppRouteId.HR,
        testId: 'nav-rrhh',
        label: 'Personal & Nómina',
        iconKey: 'UserCog',
        domainId: 'finanzas_personal',
        activeKeys: [AppRouteId.HR, AppRouteId.PAYROLL],
        allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
      },
    ],
  },
  {
    id: 'control_sistema',
    title: 'CONTROL & SISTEMA',
    items: [
      {
        id: AppRouteId.DASHBOARD,
        testId: 'nav-dashboard',
        label: 'Panel de Control',
        iconKey: 'LayoutDashboard',
        domainId: 'control_sistema',
        allowedRoles: ALL_OPERATIONAL_ROLES,
      },
      {
        id: AppRouteId.SUPERADMIN,
        testId: 'nav-superadmin',
        label: 'Configuración & Roles',
        iconKey: 'Shield',
        domainId: 'control_sistema',
        badgeText: 'ADMIN',
        badgeVariant: 'amber',
        isFooterItem: true,
        allowedRoles: ['admin'],
      },
    ],
  },
];

export const ROUTE_PERMISSIONS_SSOT: Record<AppRouteId, RoutePermissionEntry> = {
  [AppRouteId.DASHBOARD]: {
    id: AppRouteId.DASHBOARD,
    domainId: 'control_sistema',
    allowedRoles: ALL_OPERATIONAL_ROLES,
  },
  [AppRouteId.POS]: {
    id: AppRouteId.POS,
    domainId: 'ventas_caja',
    allowedRoles: ['admin', 'gerencia', 'vendedor', 'cajero', 'supervisor'],
  },
  [AppRouteId.POS_OFFLINE]: {
    id: AppRouteId.POS_OFFLINE,
    domainId: 'ventas_caja',
    allowedRoles: ['admin', 'gerencia', 'vendedor', 'cajero', 'supervisor'],
  },
  [AppRouteId.MOSTRADOR]: {
    id: AppRouteId.MOSTRADOR,
    domainId: 'ventas_caja',
    allowedRoles: ['admin', 'gerencia', 'vendedor', 'cajero', 'supervisor'],
  },
  [AppRouteId.CASHIER_KANBAN]: {
    id: AppRouteId.CASHIER_KANBAN,
    domainId: 'ventas_caja',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor', 'cajero'],
  },
  [AppRouteId.ORDERS_KANBAN]: {
    id: AppRouteId.ORDERS_KANBAN,
    domainId: 'ventas_caja',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor', 'bodeguero'],
  },
  [AppRouteId.B2B_EXTERNAL_SALES]: {
    id: AppRouteId.B2B_EXTERNAL_SALES,
    domainId: 'ventas_caja',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor'],
  },
  [AppRouteId.PRICES]: {
    id: AppRouteId.PRICES,
    domainId: 'ventas_caja',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador', 'vendedor'],
  },
  [AppRouteId.CASH_DESK]: {
    id: AppRouteId.CASH_DESK,
    domainId: 'ventas_caja',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'cajero'],
  },
  [AppRouteId.INVENTORY]: {
    id: AppRouteId.INVENTORY,
    domainId: 'wms_planta',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
  },
  [AppRouteId.WAREHOUSE_CONFIG]: {
    id: AppRouteId.WAREHOUSE_CONFIG,
    domainId: 'wms_planta',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
  },
  [AppRouteId.KARDEX]: {
    id: AppRouteId.KARDEX,
    domainId: 'wms_planta',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'bodeguero'],
  },
  [AppRouteId.MEAT_CUTTING]: {
    id: AppRouteId.MEAT_CUTTING,
    domainId: 'wms_planta',
    allowedRoles: ['admin', 'gerencia', 'bodeguero'],
  },
  [AppRouteId.COLD_STORAGE_RENTAL]: {
    id: AppRouteId.COLD_STORAGE_RENTAL,
    domainId: 'wms_planta',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
  },
  [AppRouteId.DOCK_PURCHASES]: {
    id: AppRouteId.DOCK_PURCHASES,
    domainId: 'compras_logistica',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
  },
  [AppRouteId.SUPPLIERS]: {
    id: AppRouteId.SUPPLIERS,
    domainId: 'compras_logistica',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'bodeguero'],
  },
  [AppRouteId.ORDER_PICKING]: {
    id: AppRouteId.ORDER_PICKING,
    domainId: 'compras_logistica',
    allowedRoles: ['admin', 'gerencia', 'bodeguero'],
  },
  [AppRouteId.DISPATCHES]: {
    id: AppRouteId.DISPATCHES,
    domainId: 'compras_logistica',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero'],
  },
  [AppRouteId.OTIF_DASHBOARD]: {
    id: AppRouteId.OTIF_DASHBOARD,
    domainId: 'compras_logistica',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador'],
  },
  [AppRouteId.DRIVER_PORTAL]: {
    id: AppRouteId.DRIVER_PORTAL,
    domainId: 'compras_logistica',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'bodeguero', 'repartidor'],
  },
  [AppRouteId.CLIENTS]: {
    id: AppRouteId.CLIENTS,
    domainId: 'clientes_crm',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'vendedor'],
  },
  [AppRouteId.CRM]: {
    id: AppRouteId.CRM,
    domainId: 'clientes_crm',
    allowedRoles: ['admin', 'gerencia', 'vendedor'],
  },
  [AppRouteId.B2B_PORTAL]: {
    id: AppRouteId.B2B_PORTAL,
    domainId: 'clientes_crm',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'vendedor'],
  },
  [AppRouteId.ACCOUNTS_RECEIVABLE]: {
    id: AppRouteId.ACCOUNTS_RECEIVABLE,
    domainId: 'finanzas_personal',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'supervisor', 'contador', 'cajero'],
  },
  [AppRouteId.ACCOUNTING]: {
    id: AppRouteId.ACCOUNTING,
    domainId: 'finanzas_personal',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
  },
  [AppRouteId.HR]: {
    id: AppRouteId.HR,
    domainId: 'finanzas_personal',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
  },
  [AppRouteId.PAYROLL]: {
    id: AppRouteId.PAYROLL,
    domainId: 'finanzas_personal',
    allowedRoles: ['admin', 'gerencia', 'administrativo', 'contador'],
  },
  [AppRouteId.SUPERADMIN]: {
    id: AppRouteId.SUPERADMIN,
    domainId: 'control_sistema',
    allowedRoles: ['admin'],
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
  role: EffectiveRole | string,
  tenantConfig?: TenantFeatureConfig
): MenuItemContract | null {
  const effectiveRole = resolveEffectiveRole(role);
  const hiddenKeys = tenantConfig?.hiddenNavKeys ?? [];
  const controlDomain = MENU_DOMAINS_SSOT.find((d) => d.id === 'control_sistema');
  const superAdminItem = controlDomain?.items.find((i) => i.id === AppRouteId.SUPERADMIN);
  if (!superAdminItem) return null;
  if (hiddenKeys.includes(superAdminItem.id)) return null;
  if (!superAdminItem.allowedRoles.includes(effectiveRole)) return null;
  return superAdminItem;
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
