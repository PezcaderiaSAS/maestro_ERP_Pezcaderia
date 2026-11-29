// src/services/localDb.ts

// Diccionario de claves para localStorage (Manteniendo la compatibilidad con F1, F2 y F3)
export const DB_KEYS = {
  productsCatalog: 'pezcaderia_products_catalog',
  productPricings: 'pezcaderia_product_pricings',
  clientes: 'pezcaderia_clientes',
  proveedores: 'pezcaderia_proveedores',
  stock: 'pezcaderia_stock',
  movimientos: 'pezcaderia_movimientos',
  ordenesCompra: 'pezcaderia_ordenes_compra',
  ventas: 'pezcaderia_ventas',
  cartera: 'pezcaderia_cartera',
  quotations: 'pezcaderia_quotations',
  empleados: 'pezcaderia_empleados',
  events: 'pezcaderia_events',
  syncQueue: 'pezcaderia_sync_queue',
  lastClientPrices: 'pezcaderia_last_client_prices',
  dynamicFields: 'pezcaderia_dynamic_fields',
  role: 'pezcaderia_role',
  categorias: 'pezcaderia_categorias',
  devoluciones: 'pezcaderia_devoluciones',
  conductores: 'pezcaderia_conductores',
  logIntegracion: 'pezcaderia_log_integracion',
  parametros: 'pezcaderia_parametros',
  nominas: 'pezcaderia_nominas',
  gastos: 'pezcaderia_gastos',
  // Nuevas colecciones para Caja y Turnos (Fase 2)
  usuarios: 'pezcaderia_usuarios',
  sesionActiva: 'pezcaderia_sesion_activa',
  currentUser: 'pezcaderia_current_user',
  cajas: 'pezcaderia_cajas',
  turnos: 'pezcaderia_turnos',
  transacciones_caja: 'pezcaderia_transacciones_caja',
  audit_logs: 'pezcaderia_audit_logs',
  movimientosCaja: 'pezcaderia_movimientos_caja',
  turnosCaja: 'pezcaderia_turnos_caja',
  trasladosDinero: 'pezcaderia_traslados_dinero',
  recetas: 'pezcaderia_recetas',
  logsSiigo: 'pezcaderia_logs_siigo',
  resoluciones: 'pezcaderia_resoluciones',
  facturasElectronicas: 'pezcaderia_facturas_electronicas',
  siigoInvoicingQueue: 'pezcaderia_siigo_invoicing_queue',
  rutas: 'pezcaderia_rutas',
  categoriasGastos: 'pezcaderia_categorias_gastos',
  bodegas: 'pezcaderia_bodegas',
  cuentasPorPagar: 'pezcaderia_cuentas_por_pagar',
  kardex_movements: 'pezcaderia_kardex_movements',
  erp_products: 'pezcaderia_erp_products',
  processing_orders: 'pezcaderia_processing_orders',
  warehouse_transfers: 'pezcaderia_warehouse_transfers',
  inventory_batches: 'pezcaderia_inventory_batches',
  internal_transfers_v2: 'pezcaderia_internal_transfers_v2',
  delivery_route_manifests: 'pezcaderia_delivery_route_manifests',
  dock_purchases: 'pezcaderia_dock_purchases',
  fish_yield_orders: 'pezcaderia_fish_yield_orders',
  theme: 'pezcaderia_theme',
  pos_drafts: 'pezca_pos_drafts_v1',
  purchases_bcm_orders: 'pezcaderia_purchases_bcm_orders',
  purchases_bcm_receptions: 'pezcaderia_purchases_bcm_receptions',
  branch_replenishment_requests: 'pezcaderia_branch_replenishment_requests',
  pos_orders: 'pezcaderia_pos_orders',
  sales_orders: 'pezcaderia_sales_orders',
  driver_pwa_session: 'pezcaderia_driver_pwa_session',
  driver_pwa_active_manifest: 'pezcaderia_driver_pwa_active_manifest',
  b2b_orders: 'pezcaderia_b2b_orders',
  b2b_recurring_templates: 'pezcaderia_b2b_recurring_templates',
  pricing_global_config: 'pezcaderia_pricing_global_config',
  auth_session: 'pezcaderia_auth_session',
  usuariosTenants: 'pezcaderia_usuarios_tenants',
} as const;

export type DbKey = keyof typeof DB_KEYS;

/**
 * Carga datos desde localStorage de manera segura
 * @param key Identificador de la base de datos
 * @param fallback Valor por defecto en caso de error o vacío
 */
export function load<T>(key: DbKey, fallback: T): T {
  try {
    const raw = localStorage.getItem(DB_KEYS[key]);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    console.warn(`Error al cargar la clave ${DB_KEYS[key]} de localStorage:`, error);
    return fallback;
  }
}

/**
 * Guarda datos en localStorage de manera segura
 * @param key Identificador de la base de datos
 * @param data Los datos a guardar (serán serializados a JSON)
 */
export function save<T>(key: DbKey, data: T): void {
  try {
    localStorage.setItem(DB_KEYS[key], JSON.stringify(data));
  } catch (error) {
    console.error(`Error al guardar en la clave ${DB_KEYS[key]} de localStorage:`, error);
  }
}

/**
 * Elimina una clave específica de localStorage
 * @param key Identificador de la base de datos
 */
export function remove(key: DbKey): void {
  try {
    localStorage.removeItem(DB_KEYS[key]);
  } catch (error) {
    console.error(`Error al eliminar la clave ${DB_KEYS[key]} de localStorage:`, error);
  }
}

/**
 * Elimina directamente una clave del localStorage por string (útil para limpiezas de migración)
 */
export function removeRaw(keyString: string): void {
  try {
    localStorage.removeItem(keyString);
  } catch (error) {
    console.error(`Error al eliminar la clave cruda ${keyString} de localStorage:`, error);
  }
}

/**
 * Construye una clave namespaced por tenantId (opt-in para aislamiento multi-tenant)
 */
export function getTenantDbKey(key: DbKey, tenantId: string): string {
  const cleanTenant = (tenantId || 'tenant-01').trim() || 'tenant-01';
  return `${DB_KEYS[key]}::${cleanTenant}`;
}

/**
 * Carga datos desde localStorage namespaced por tenantId de manera segura (opt-in)
 */
export function loadForTenant<T>(key: DbKey, tenantId: string, fallback: T): T {
  const tenantKey = getTenantDbKey(key, tenantId);
  try {
    const raw = localStorage.getItem(tenantKey);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    console.warn(`Error al cargar la clave ${tenantKey} de localStorage:`, error);
    return fallback;
  }
}

/**
 * Guarda datos en localStorage namespaced por tenantId de manera segura (opt-in)
 */
export function saveForTenant<T>(key: DbKey, tenantId: string, data: T): void {
  const tenantKey = getTenantDbKey(key, tenantId);
  try {
    localStorage.setItem(tenantKey, JSON.stringify(data));
  } catch (error) {
    console.error(`Error al guardar en la clave ${tenantKey} de localStorage:`, error);
  }
}

/**
 * Elimina una clave específica de localStorage namespaced por tenantId (opt-in)
 */
export function removeForTenant(key: DbKey, tenantId: string): void {
  const tenantKey = getTenantDbKey(key, tenantId);
  try {
    localStorage.removeItem(tenantKey);
  } catch (error) {
    console.error(`Error al eliminar la clave ${tenantKey} de localStorage:`, error);
  }
}
