// src/utils/clientRbacGuard.ts
// Guardia RBAC para operaciones administrativas en Directorio de Clientes y Shell (TASK-066-40 / ERP-UX-040).
// Módulo puro libre de dependencias de stores para prevenir ciclos de importación.

export type RestrictedClientAction =
  | 'RESET_DB'
  | 'SWITCH_TENANT'
  | 'IMPORT_CLIENTS_CSV'
  | 'TOGGLE_CLIENT_STATUS';

export interface RbacCheckResult {
  allowed: boolean;
  statusCode: 200 | 403;
  error?: string;
}

const ROLES_RESTRINGIDOS = new Set([
  'vendedor',
  'cajero',
  'bodega',
  'bodeguero',
  'repartidor',
]);

const ROLES_ALTA_GERENCIA = new Set([
  'admin',
  'gerencia',
  'superadmin',
  'super_admin',
]);

const ROLES_ADMINISTRATIVOS = new Set([
  'admin',
  'gerencia',
  'superadmin',
  'super_admin',
  'supervisor',
  'administrativo',
  'contador',
]);

function normalizeRole(role?: string | null): string {
  return (role || '').trim().toLowerCase();
}

/**
 * Determina si la sesión efectiva corresponde a un rol vendedor u operativo restringido.
 * Prioriza el mínimo privilegio: si `appRole` o `authRole` pertenecen a un rol operativo
 * restringido (`vendedor`, `cajero`, `bodeguero`, `repartidor`), bloquea la operación.
 */
export function isRestrictedVendedorRole(
  appRole?: string | null,
  authRole?: string | null
): boolean {
  const normApp = normalizeRole(appRole);
  const normAuth = normalizeRole(authRole);

  if (normAuth && (ROLES_RESTRINGIDOS.has(normAuth) || !ROLES_ADMINISTRATIVOS.has(normAuth))) {
    return true;
  }
  if (normApp) {
    return ROLES_RESTRINGIDOS.has(normApp) || !ROLES_ADMINISTRATIVOS.has(normApp);
  }
  return true;
}

/**
 * Verifica si un usuario tiene permisos para ejecutar una operación administrativa o destructiva.
 * `RESET_DB` y `SWITCH_TENANT` quedan estrictamente restringidos a `admin` / `gerencia` (bloqueando
 * `supervisor`, `administrativo`, `contador` y roles operativos según SPEC.md).
 */
export function canPerformAdminClientAction(
  action: RestrictedClientAction,
  appRole?: string | null,
  authRole?: string | null
): boolean {
  if (action === 'RESET_DB' || action === 'SWITCH_TENANT') {
    const normApp = normalizeRole(appRole);
    const normAuth = normalizeRole(authRole);
    if (!normApp && !normAuth) return false;
    if (normAuth && !ROLES_ALTA_GERENCIA.has(normAuth)) return false;
    if (normApp && !ROLES_ALTA_GERENCIA.has(normApp)) return false;
    return true;
  }
  return !isRestrictedVendedorRole(appRole, authRole);
}

/**
 * Valida la autorización RBAC emulando respuesta HTTP 200 / 403 Forbidden para capas UI y store/API.
 */
export function assertAdminClientPermission(
  action: RestrictedClientAction,
  appRole?: string | null,
  authRole?: string | null
): RbacCheckResult {
  if (!canPerformAdminClientAction(action, appRole, authRole)) {
    const blockedRole = (normalizeRole(authRole) || normalizeRole(appRole) || 'desconocido').toUpperCase();
    return {
      allowed: false,
      statusCode: 403,
      error: `HTTP 403 Forbidden: La operación '${action}' está bloqueada para el rol ${blockedRole}.`,
    };
  }
  return { allowed: true, statusCode: 200 };
}
