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

const ROLES_ADMINISTRATIVOS = new Set([
  'admin',
  'gerencia',
  'superadmin',
  'supervisor',
  'administrativo',
  'contador',
]);

function normalizeRole(role?: string | null): string {
  return (role || '').trim().toLowerCase();
}

/**
 * Determina si la sesión efectiva corresponde a un rol vendedor u operativo restringido.
 * Prioriza `appRole` (useAppStore.userRole) cuando está presente para evitar escalamiento
 * accidental en sesiones demo multi-rol (ej. Asesor Diego Díaz operando sobre tenant admin).
 */
export function isRestrictedVendedorRole(
  appRole?: string | null,
  authRole?: string | null
): boolean {
  const normApp = normalizeRole(appRole);
  if (normApp) {
    return ROLES_RESTRINGIDOS.has(normApp) || !ROLES_ADMINISTRATIVOS.has(normApp);
  }
  const normAuth = normalizeRole(authRole);
  if (!normAuth) return true;
  return ROLES_RESTRINGIDOS.has(normAuth) || !ROLES_ADMINISTRATIVOS.has(normAuth);
}

/**
 * Verifica si un usuario tiene permisos para ejecutar una operación administrativa o destructiva.
 */
export function canPerformAdminClientAction(
  _action: RestrictedClientAction,
  appRole?: string | null,
  authRole?: string | null
): boolean {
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
    return {
      allowed: false,
      statusCode: 403,
      error: `HTTP 403 Forbidden: La operación '${action}' está bloqueada para el rol VENDEDOR.`,
    };
  }
  return { allowed: true, statusCode: 200 };
}
