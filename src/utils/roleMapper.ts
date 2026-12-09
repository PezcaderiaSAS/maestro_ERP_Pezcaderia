/**
 * ============================================================================
 * LA PEZCADERIA ERP — MAPEO DE ROLES Y SESIÓN DE USUARIO (SPEC-013)
 * ============================================================================
 * Homologación determinista entre los roles de RRHH (Empleado) y los roles
 * operativos del sistema (UserRole) para gobernar navegación y trazabilidad POS.
 */

import type { UserRole } from '../store/useAppStore';
import type { RoleRbac } from '../types/auth.types';

export type RolAccesoEmpleado =
  | 'ADMINISTRADOR'
  | 'GERENTE'
  | 'ADMINISTRATIVO'
  | 'SUPERVISOR'
  | 'CONTADOR'
  | 'VENDEDOR'
  | 'CAJERO'
  | 'BODEGUERO'
  | 'REPARTIDOR';

export interface ActiveUserSession {
  empleadoId: string;
  nombre: string;
  identificacion: string;
  cargo: string;
  rol: UserRole;
  rolRbac?: RoleRbac;
  avatarColor?: string;
  turnoIniciadoAt: string;
}

/**
 * Traduce el rol administrativo de RRHH al RoleRbac granular de 9 roles del ERP.
 */
export function mapRolAccesoToRoleRbac(rol: RolAccesoEmpleado | string): RoleRbac {
  const normalized = (rol || '').trim().toUpperCase();

  switch (normalized) {
    case 'ADMINISTRADOR':
    case 'ADMIN':
    case 'SUPERADMIN':
    case 'SUPER_ADMIN':
      return 'admin';
    case 'GERENTE':
    case 'GERENCIA':
      return 'gerencia';
    case 'ADMINISTRATIVO':
      return 'administrativo';
    case 'SUPERVISOR':
      return 'supervisor';
    case 'CONTADOR':
      return 'contador';
    case 'VENDEDOR':
      return 'vendedor';
    case 'CAJERO':
      return 'cajero';
    case 'BODEGUERO':
    case 'BODEGA':
      return 'bodeguero';
    case 'REPARTIDOR':
    case 'CONDUCTOR':
      return 'repartidor';
    default:
      return 'vendedor';
  }
}

/**
 * Traduce el rol administrativo de RRHH al UserRole canónico del ERP (compatibilidad heredada).
 */
export function mapRolAccesoToUserRole(rol: RolAccesoEmpleado | string): UserRole {
  const normalized = (rol || '').trim().toUpperCase();

  switch (normalized) {
    case 'ADMINISTRADOR':
    case 'GERENTE':
    case 'ADMIN':
      return 'admin';
    case 'VENDEDOR':
    case 'CAJERO':
      return 'vendedor';
    case 'BODEGUERO':
    case 'BODEGA':
      return 'bodega';
    case 'REPARTIDOR':
    case 'ADMINISTRATIVO':
    case 'SUPERVISOR':
    case 'CONTADOR':
    default:
      return 'administrativo';
  }
}

/**
 * Genera iniciales visuales para avatares táctiles de 2 letras (Regla 12 Años).
 */
export function getInitials(nombre: string): string {
  if (!nombre) return 'US';
  const parts = nombre.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * Empleados predeterminados con PIN inicial seguro para arranques limpios o demo.
 */
export const DEFAULT_INITIAL_SELLERS: ActiveUserSession[] = [
  {
    empleadoId: 'emp-admin-01',
    nombre: 'Yurgen Administrador',
    identificacion: '1098765432',
    cargo: 'Gerente General',
    rol: 'admin',
    avatarColor: 'from-blue-600 to-indigo-700',
    turnoIniciadoAt: new Date().toISOString(),
  },
  {
    empleadoId: 'emp-vend-01',
    nombre: 'Carlos Mostrador',
    identificacion: '1098765433',
    cargo: 'Vendedor Senior Mostrador',
    rol: 'vendedor',
    avatarColor: 'from-emerald-500 to-teal-700',
    turnoIniciadoAt: new Date().toISOString(),
  },
  {
    empleadoId: 'emp-vend-02',
    nombre: 'Diana Ventas',
    identificacion: '1098765434',
    cargo: 'Asesora Comercial POS',
    rol: 'vendedor',
    avatarColor: 'from-amber-500 to-orange-600',
    turnoIniciadoAt: new Date().toISOString(),
  },
  {
    empleadoId: 'emp-bod-01',
    nombre: 'Marta Bodega',
    identificacion: '1098765435',
    cargo: 'Jefa de Cuartos Fríos',
    rol: 'bodega',
    avatarColor: 'from-cyan-600 to-blue-800',
    turnoIniciadoAt: new Date().toISOString(),
  },
];
