import type {
  TenantData,
  TenantMembership,
  TenantInvitation,
  RoleRbac,
} from '../types/auth.types';
import { validarTenantOnboarding, validarEmployeeInvitation } from '../schemas/auth.schema';
import { getSupabaseClient } from '../lib/supabase';
import { resolveActorUuid, resolveTenantUuid } from '../utils/canonicalUuid';

const ONBOARDING_STORAGE_KEY = 'pezcaderia_tenant_onboarding_state_v1';

interface PersistedOnboardingState {
  tenants: Array<[string, TenantData]>;
  memberships: Array<[string, TenantMembership]>;
  invitations: Array<[string, TenantInvitation]>;
  userToOwnerTenant: Array<[string, string]>;
}

export interface CrearTenantInput {
  userId: string;
  userEmail: string;
  razonSocial: string;
  nit: string;
  ciudad: string;
  direccion?: string;
  telefono: string;
  regimenTributario?: string;
}

export interface CrearInvitacionInput {
  tenantId: string;
  invitedByUserId: string;
  nombre: string;
  email: string;
  rol: RoleRbac;
}

export interface CanjearInvitacionInput {
  token: string;
  userId: string;
  userEmail: string;
}

export interface ResultadoTenantOnboarding {
  ok: boolean;
  tenant?: TenantData;
  membership?: TenantMembership;
  bodegaPrincipalId?: string;
  cajaPrincipalCodigo?: string;
  error?: string;
}

export interface ResultadoInvitacion {
  ok: boolean;
  invitation?: TenantInvitation;
  inviteLink?: string;
  error?: string;
}

export interface ResultadoCanje {
  ok: boolean;
  membership?: TenantMembership;
  error?: string;
}

export interface EstadoUsuarioTenant {
  tieneEmpresa: boolean;
  necesitaOnboarding: boolean;
  tenantId?: string;
  rol?: RoleRbac;
  isOwner?: boolean;
}

export class TenantOnboardingService {
  private isMockMode: boolean;

  // Almacenes en memoria para tests y modo offline
  private tenants = new Map<string, TenantData>();
  private memberships = new Map<string, TenantMembership>(); // key: `${tenantId}:${userId}`
  private invitations = new Map<string, TenantInvitation>(); // key: token
  private userToOwnerTenant = new Map<string, string>(); // userId -> tenantId

  constructor(config?: { isMockMode?: boolean }) {
    this.isMockMode = config?.isMockMode ?? (import.meta.env.MODE === 'test');
    this.hydrateFromStorage();
  }

  private hydrateFromStorage(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const raw = window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedOnboardingState>;
      if (Array.isArray(parsed.tenants)) {
        this.tenants = new Map(parsed.tenants);
      }
      if (Array.isArray(parsed.memberships)) {
        this.memberships = new Map(parsed.memberships);
      }
      if (Array.isArray(parsed.invitations)) {
        this.invitations = new Map(parsed.invitations);
      }
      if (Array.isArray(parsed.userToOwnerTenant)) {
        this.userToOwnerTenant = new Map(parsed.userToOwnerTenant);
      }
    } catch {
      // Ignorar errores de almacenamiento
    }
  }

  private persistToStorage(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const payload: PersistedOnboardingState = {
        tenants: Array.from(this.tenants.entries()),
        memberships: Array.from(this.memberships.entries()),
        invitations: Array.from(this.invitations.entries()),
        userToOwnerTenant: Array.from(this.userToOwnerTenant.entries()),
      };
      window.localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar errores de cuota
    }
  }

  /**
   * Limpia el estado de prueba para TDD
   */
  public limpiarEstadoPruebas(): void {
    this.tenants.clear();
    this.memberships.clear();
    this.invitations.clear();
    this.userToOwnerTenant.clear();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
      }
    } catch {
      // Ignorar
    }
  }

  /**
   * Obtiene un tenant persistido por su ID
   */
  public obtenerTenantPorId(tenantId: string): TenantData | null {
    this.hydrateFromStorage();
    return this.tenants.get(tenantId) || null;
  }

  /**
   * Sincroniza o registra localmente un tenant y su membresía (para persistencia tras reload)
   */
  public registrarMembresiaLocal(tenant: TenantData, membership: TenantMembership): void {
    this.hydrateFromStorage();
    this.tenants.set(tenant.id, tenant);
    this.memberships.set(`${tenant.id}:${membership.userId}`, membership);
    if (membership.isOwner) {
      this.userToOwnerTenant.set(membership.userId, tenant.id);
    }
    this.persistToStorage();
  }

  /**
   * Verifica si un usuario ya cuenta con un tenant asignado o necesita Onboarding
   */
  public verificarEstadoUsuario(userId: string): EstadoUsuarioTenant {
    this.hydrateFromStorage();
    const canonicalUser = resolveActorUuid(userId);
    for (const membership of this.memberships.values()) {
      const matchesUser =
        membership.userId === userId ||
        (canonicalUser && resolveActorUuid(membership.userId) === canonicalUser);
      if (matchesUser && membership.status === 'active') {
        return {
          tieneEmpresa: true,
          necesitaOnboarding: false,
          tenantId: membership.tenantId,
          rol: membership.role,
          isOwner: membership.isOwner,
        };
      }
    }
    return {
      tieneEmpresa: false,
      necesitaOnboarding: true,
    };
  }

  /**
   * Registra el primer tenant y asocia al creador como Administrador Propietario (is_owner: true)
   * Aprovisiona automáticamente la Bodega Principal ('1') y la Caja General ('CAJA-01')
   */
  public async crearPrimerTenantConAdmin(
    input: CrearTenantInput
  ): Promise<ResultadoTenantOnboarding> {
    this.hydrateFromStorage();
    // 1. Validar contrato Zod
    const validacion = validarTenantOnboarding(input);
    if (!validacion.success || !validacion.data) {
      return { ok: false, error: validacion.error || 'Datos de empresa inválidos' };
    }

    // 2. Prevenir que un usuario registre múltiples empresas como propietario
    if (this.userToOwnerTenant.has(input.userId)) {
      return {
        ok: false,
        error: 'El usuario ya cuenta con una empresa registrada como propietario',
      };
    }

    let tenantId = `ten-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    let membershipId = `mem-${Date.now()}-${input.userId.substring(0, 5)}`;

    // 3. Intentar ejecutar RPC atómica en Supabase cuando hay sesión activa real
    if (!this.isMockMode) {
      try {
        const supabase = getSupabaseClient();
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user) {
          const { data: rpcRes, error: rpcErr } = await supabase.rpc('crear_tenant_onboarding', {
            p_razon_social: validacion.data.razonSocial,
            p_nit: validacion.data.nit,
            p_ciudad: validacion.data.ciudad,
            p_direccion: validacion.data.direccion || '',
            p_telefono: validacion.data.telefono,
            p_regimen: validacion.data.regimenTributario || 'COMUN',
          });
          if (!rpcErr && rpcRes && (rpcRes as any).ok && (rpcRes as any).tenant_id) {
            tenantId = String((rpcRes as any).tenant_id);
            membershipId = String((rpcRes as any).membership_id || membershipId);
          } else if (rpcErr || (rpcRes && (rpcRes as any).ok === false)) {
            const errMsg = String((rpcRes as any)?.error || rpcErr?.message || '');
            const lower = errMsg.toLowerCase();
            const isNetOrMissing =
              lower.includes('fetch') ||
              lower.includes('network') ||
              lower.includes('enotfound') ||
              lower.includes('function');
            if (!isNetOrMissing) {
              return { ok: false, error: errMsg || 'Error creando empresa en Supabase' };
            }
            console.warn('Advertencia RPC crear_tenant_onboarding:', errMsg);
          }
        }
      } catch (err: any) {
        console.warn('Advertencia: RPC crear_tenant_onboarding diferido a local:', err?.message);
      }
    }

    const nuevoTenant: TenantData = {
      id: tenantId,
      razonSocial: validacion.data.razonSocial,
      nit: validacion.data.nit,
      ciudad: validacion.data.ciudad,
      direccion: validacion.data.direccion,
      telefono: validacion.data.telefono,
      regimenTributario: validacion.data.regimenTributario || 'COMUN',
      activo: true,
      createdAt: new Date().toISOString(),
    };

    const nuevaMembresia: TenantMembership = {
      id: membershipId,
      tenantId,
      userId: input.userId,
      role: 'admin',
      status: 'active',
      isOwner: true,
      createdAt: new Date().toISOString(),
    };

    // Guardar en almacén RAM + localStorage persistente
    this.tenants.set(tenantId, nuevoTenant);
    this.memberships.set(`${tenantId}:${input.userId}`, nuevaMembresia);
    this.userToOwnerTenant.set(input.userId, tenantId);
    this.persistToStorage();

    return {
      ok: true,
      tenant: nuevoTenant,
      membership: nuevaMembresia,
      bodegaPrincipalId: '1',
      cajaPrincipalCodigo: 'CAJA-01',
    };
  }

  /**
   * Registra un nuevo tenant y crea de forma atómica a su Administrador Fundador (Wizard en 2 pasos)
   */
  public async crearTenantConAdmin(input: {
    userId?: string;
    razonSocial: string;
    nit: string;
    ciudad: string;
    direccion?: string;
    telefono: string;
    adminNombre: string;
    adminIdentificacion: string;
    adminEmail: string;
    adminTelefono: string;
  }): Promise<ResultadoTenantOnboarding> {
    let adminUserId = input.userId || '';
    if (!adminUserId && !this.isMockMode) {
      try {
        const supabase = getSupabaseClient();
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user?.id) {
          adminUserId = sessionData.session.user.id;
        }
      } catch {
        // Fallback offline
      }
    }
    if (!adminUserId) {
      adminUserId = `usr-admin-${Date.now()}`;
    }
    const resTenant = await this.crearPrimerTenantConAdmin({
      userId: adminUserId,
      userEmail: input.adminEmail,
      razonSocial: input.razonSocial,
      nit: input.nit,
      ciudad: input.ciudad,
      direccion: input.direccion,
      telefono: input.telefono,
    });

    return resTenant;
  }

  /**
   * Genera una invitación segura para un colaborador con link copiable
   */
  public async crearInvitacionEmpleado(
    input: CrearInvitacionInput
  ): Promise<ResultadoInvitacion> {
    this.hydrateFromStorage();
    const validacion = validarEmployeeInvitation({
      nombre: input.nombre,
      email: input.email,
      rol: input.rol,
    });

    if (!validacion.success || !validacion.data) {
      return { ok: false, error: validacion.error || 'Datos de invitación inválidos' };
    }

    const token = `inv-tok-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 días

    const nuevaInvitacion: TenantInvitation = {
      id: `inv-${Date.now()}`,
      tenantId: input.tenantId,
      nombre: validacion.data.nombre,
      email: validacion.data.email,
      role: validacion.data.rol,
      token,
      expiresAt,
      status: 'pending',
      invitedBy: input.invitedByUserId,
      createdAt: new Date().toISOString(),
    };

    if (!this.isMockMode) {
      try {
        const tenantUuid = resolveTenantUuid(input.tenantId);
        const invitedByUuid = resolveActorUuid(input.invitedByUserId);
        if (tenantUuid && invitedByUuid) {
          const supabase = getSupabaseClient();
          await supabase.from('tenant_invitations').insert({
            tenant_id: tenantUuid,
            nombre: nuevaInvitacion.nombre,
            email: nuevaInvitacion.email,
            role: nuevaInvitacion.role,
            token: nuevaInvitacion.token,
            expires_at: nuevaInvitacion.expiresAt,
            status: 'pending',
            invited_by: invitedByUuid,
          });
        }
      } catch (err: any) {
        console.warn('Advertencia: persistencia remota de invitación diferida:', err?.message);
      }
    }

    this.invitations.set(token, nuevaInvitacion);
    this.persistToStorage();

    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const inviteLink = `${baseUrl}/login?invite=${token}`;

    return {
      ok: true,
      invitation: nuevaInvitacion,
      inviteLink,
    };
  }

  /**
   * Canjea el token de invitación y asocia al usuario al tenant con su rol designado
   */
  public async canjearInvitacion(
    input: CanjearInvitacionInput
  ): Promise<ResultadoCanje> {
    this.hydrateFromStorage();
    const invitacion = this.invitations.get(input.token);

    if (!invitacion) {
      if (!this.isMockMode) {
        try {
          const supabase = getSupabaseClient();
          const { data: rpcRes, error: rpcErr } = await supabase.rpc('canjear_invitacion_tenant', {
            p_token: input.token,
          });
          if (!rpcErr && rpcRes && (rpcRes as any).ok) {
            const nuevaMembresia: TenantMembership = {
              id: String((rpcRes as any).membership_id || `mem-${Date.now()}`),
              tenantId: String((rpcRes as any).tenant_id),
              userId: input.userId,
              role: (rpcRes as any).role as RoleRbac,
              status: 'active',
              isOwner: false,
              createdAt: new Date().toISOString(),
            };
            this.memberships.set(`${nuevaMembresia.tenantId}:${input.userId}`, nuevaMembresia);
            this.persistToStorage();
            return { ok: true, membership: nuevaMembresia };
          }
        } catch {
          // Continuar con error de token inválido
        }
      }
      return { ok: false, error: 'Invitación no encontrada o token inválido' };
    }

    if (invitacion.status !== 'pending') {
      return { ok: false, error: 'Esta invitación ya fue aceptada o se encuentra revocada' };
    }

    if (new Date(invitacion.expiresAt).getTime() < Date.now()) {
      const expiredInvite: TenantInvitation = { ...invitacion, status: 'expired' };
      this.invitations.set(input.token, expiredInvite);
      this.persistToStorage();
      return { ok: false, error: 'La invitación ha expirado' };
    }

    // Aceptar invitación y crear membresía (inmutable)
    const acceptedInvite: TenantInvitation = { ...invitacion, status: 'accepted' };
    this.invitations.set(input.token, acceptedInvite);

    const membershipId = `mem-${Date.now()}-${input.userId.substring(0, 5)}`;
    const nuevaMembresia: TenantMembership = {
      id: membershipId,
      tenantId: invitacion.tenantId,
      userId: input.userId,
      role: invitacion.role,
      status: 'active',
      isOwner: false,
      createdAt: new Date().toISOString(),
    };

    this.memberships.set(`${invitacion.tenantId}:${input.userId}`, nuevaMembresia);
    this.persistToStorage();

    return {
      ok: true,
      membership: nuevaMembresia,
    };
  }

  /**
   * Devuelve las invitaciones de un tenant
   */
  public obtenerInvitacionesPorTenant(tenantId: string): TenantInvitation[] {
    this.hydrateFromStorage();
    return Array.from(this.invitations.values()).filter((i) => i.tenantId === tenantId);
  }
}

export const tenantOnboardingService = new TenantOnboardingService();
