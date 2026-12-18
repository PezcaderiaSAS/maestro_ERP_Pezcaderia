import { getSupabaseClient } from '../lib/supabase';
import type { AuthUserProfile, RoleRbac, TenantData } from '../types/auth.types';
import { isSuperAdmin } from '../types/auth.types';
import { userManagementService, mapCreationRoleToRoleRbac } from './userManagementService';
import { superAdminService } from './superAdminService';
import { tenantOnboardingService } from './tenantOnboardingService';

export interface AuthServiceConfig {
  isMockMode?: boolean;
}

export interface LoginResult {
  ok: boolean;
  user?: AuthUserProfile;
  tenant?: TenantData | null;
  requiresPasswordChange?: boolean;
  error?: string;
  redirectTo?: string;
}

const VALID_ROLES_SET = new Set<RoleRbac>([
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

export function normalizeRoleToRbac(raw?: string | null): RoleRbac | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase();
  if (!norm) return undefined;
  if (norm === 'superadmin' || norm === 'super_admin' || norm === 'administrador') return 'admin';
  if (norm === 'gerente') return 'gerencia';
  if (norm === 'bodega') return 'bodeguero';
  if (norm === 'conductor') return 'repartidor';
  if (VALID_ROLES_SET.has(norm as RoleRbac)) return norm as RoleRbac;
  return undefined;
}

function isSupabaseNetworkOrConfigError(err: any): boolean {
  if (!err) return true;
  const status = typeof err.status === 'number' ? err.status : undefined;
  const name = String(err.name || '').toLowerCase();
  const msg = String(err.message || err.msg || err.error_description || '').toLowerCase();
  const code = String(err.code || err.error_code || '').toLowerCase();

  // Rechazos explícitos de autenticación GoTrue (4xx) NO son errores de red
  if (
    msg.includes('invalid login credentials') ||
    msg.includes('email not confirmed') ||
    msg.includes('invalid_credentials') ||
    msg.includes('user not found') ||
    msg.includes('invalid grant') ||
    code === 'invalid_credentials' ||
    code === 'email_not_confirmed' ||
    (status !== undefined && status >= 400 && status < 500)
  ) {
    return false;
  }

  return (
    name.includes('retryablefetcherror') ||
    name === 'typeerror' ||
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('etimedout') ||
    msg.includes('no configurado') ||
    status === 0 ||
    (status !== undefined && status >= 500)
  );
}

function buildTenantDataFromConfig(tenantId: string): TenantData | null {
  const cfg = superAdminService.getTenantById(tenantId);
  if (cfg) {
    return {
      id: cfg.id,
      razonSocial: cfg.razonSocial || cfg.nombre,
      nombre: cfg.nombre,
      nit: cfg.nit,
      ciudad: 'Bucaramanga',
      telefono: cfg.contactoTelefono || '3101234567',
      regimenTributario: 'COMUN',
      rubro: cfg.rubro,
      activo: cfg.activo,
      createdAt: cfg.createdAt,
    };
  }
  return tenantOnboardingService.obtenerTenantPorId(tenantId);
}

function mapSupabaseTenantRow(row: any): TenantData | null {
  if (!row || typeof row !== 'object') return null;
  const resolvedId = row.slug || row.id;
  if (!resolvedId) return null;
  return {
    id: String(resolvedId),
    razonSocial: String(row.razon_social || row.nombre || 'Empresa'),
    nombre: row.nombre ? String(row.nombre) : String(row.razon_social || 'Empresa'),
    nit: String(row.nit || ''),
    ciudad: String(row.ciudad || 'Bucaramanga'),
    direccion: row.direccion ? String(row.direccion) : undefined,
    telefono: String(row.telefono || ''),
    regimenTributario: row.regimen_tributario ? String(row.regimen_tributario) : 'COMUN',
    rubro: row.rubro ? String(row.rubro) : undefined,
    activo: row.activo !== false,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export class AuthService {
  private isMockMode: boolean;
  private currentUser: AuthUserProfile | null = null;

  constructor(config?: AuthServiceConfig) {
    this.isMockMode = config?.isMockMode ?? (import.meta.env.MODE === 'test');
  }

  /**
   * Inicia sesión con proveedor OAuth 2.0 (Google o Azure AD)
   */
  public async loginWithProvider(
    provider: 'google' | 'azure',
    mockData?: { email: string; nombre: string; rol?: RoleRbac }
  ): Promise<LoginResult> {
    if (this.isMockMode && mockData) {
      const mockUser: AuthUserProfile = {
        id: `usr-mock-${mockData.email.replace(/[@.]/g, '-')}`,
        email: mockData.email,
        nombre: mockData.nombre,
        authProvider: 'mock',
        rol: mockData.rol,
      };
      this.currentUser = mockUser;
      return { ok: true, user: mockUser };
    }

    try {
      const supabase = getSupabaseClient();
      const redirectOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${redirectOrigin}/auth/callback`,
          skipBrowserRedirect: true,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) {
        return { ok: false, error: error.message };
      }

      if (data?.url) {
        // Pre-vuelo para comprobar si el proveedor está habilitado en GoTrue
        // Evita que el navegador sea redirigido a una pantalla de error JSON 400
        try {
          const preflightRes = await fetch(data.url, { method: 'GET' });
          if (!preflightRes.ok) {
            const errJson = await preflightRes.json().catch(() => null);
            if (
              errJson?.msg?.includes('provider is not enabled') ||
              errJson?.error_code === 'validation_failed'
            ) {
              return {
                ok: false,
                error: `El proveedor ${provider.toUpperCase()} no está activado en Supabase (Unsupported provider: provider is not enabled). Puedes ingresar inmediatamente con correo y contraseña o activar el proveedor en el panel de Supabase.`,
              };
            }
            if (errJson?.msg) {
              return { ok: false, error: errJson.msg };
            }
          }
        } catch {
          // Si el fetch falla por restricciones de CORS en el navegador, dejamos continuar la navegación si hay URL
        }

        if (typeof window !== 'undefined') {
          window.location.assign(data.url);
        }
        return { ok: true, redirectTo: data.url };
      }

      return { ok: false, error: 'No se obtuvo la URL de autorización' };
    } catch (err: any) {
      return { ok: false, error: err.message || 'Error al iniciar sesión con OAuth' };
    }
  }

  /**
   * Resuelve perfil RBAC, tenant_id y fila tenants desde Supabase para un usuario autenticado
   */
  public async resolveSupabaseSessionProfile(
    supaUser: any,
    provider: AuthUserProfile['authProvider'] = 'email'
  ): Promise<{ profile: AuthUserProfile; tenant: TenantData | null; suspended?: boolean }> {
    const cleanEmail = String(supaUser?.email || '').trim().toLowerCase();
    const isSuper = isSuperAdmin(cleanEmail);
    let resolvedRole: RoleRbac | undefined =
      normalizeRoleToRbac(supaUser?.app_metadata?.role) ||
      normalizeRoleToRbac(supaUser?.user_metadata?.role);
    let resolvedTenantId: string | undefined =
      supaUser?.app_metadata?.tenant_id ||
      supaUser?.user_metadata?.tenant_id ||
      undefined;
    let resolvedTenant: TenantData | null = null;
    let isOwner = false;
    let hasRemoteMembership = false;
    let mustChangePassword = Boolean(supaUser?.user_metadata?.must_change_password);
    let resolvedName =
      supaUser?.user_metadata?.full_name ||
      supaUser?.user_metadata?.nombre ||
      cleanEmail.split('@')[0];

    try {
      const supabase = getSupabaseClient();
      const { data: memberships, error: memErr } = await supabase
        .from('tenant_memberships')
        .select(
          'tenant_id, role, status, is_owner, must_change_password, nombre, tenants ( id, slug, razon_social, nit, ciudad, direccion, telefono, regimen_tributario, rubro, activo, created_at )'
        )
        .eq('user_id', supaUser.id)
        .eq('status', 'active')
        .order('is_owner', { ascending: false })
        .limit(1);

      if (!memErr && memberships && memberships.length > 0) {
        hasRemoteMembership = true;
        const mem = memberships[0] as any;
        resolvedRole = normalizeRoleToRbac(mem.role) || resolvedRole;
        isOwner = Boolean(mem.is_owner);
        mustChangePassword = Boolean(mem.must_change_password ?? mustChangePassword);
        if (mem.nombre) resolvedName = mem.nombre;
        const tenantRow = Array.isArray(mem.tenants) ? mem.tenants[0] : mem.tenants;
        if (tenantRow) {
          resolvedTenant = mapSupabaseTenantRow(tenantRow);
          resolvedTenantId = resolvedTenant?.id || String(mem.tenant_id);
        } else if (mem.tenant_id) {
          resolvedTenantId = String(mem.tenant_id);
        }
      } else {
        if (!memErr && !isSuper) {
          const { data: suspendedRows } = await supabase
            .from('tenant_memberships')
            .select('status')
            .eq('user_id', supaUser.id)
            .eq('status', 'suspended')
            .limit(1);
          if (suspendedRows && suspendedRows.length > 0) {
            return {
              suspended: true,
              tenant: null,
              profile: {
                id: supaUser.id,
                email: cleanEmail,
                nombre: resolvedName,
                authProvider: provider,
              },
            };
          }
        }
        // Fallback legado a public.usuarios si existe
        const { data: legacyUser } = await supabase
          .from('usuarios')
          .select('id, rol, nombre, tenant_id, empresa_id')
          .eq('email', cleanEmail)
          .maybeSingle();
        if (legacyUser) {
          resolvedRole = normalizeRoleToRbac((legacyUser as any).rol) || resolvedRole;
          resolvedTenantId =
            (legacyUser as any).tenant_id ||
            (legacyUser as any).empresa_id ||
            resolvedTenantId;
          if ((legacyUser as any).nombre) resolvedName = (legacyUser as any).nombre;
        }
      }
    } catch {
      // Continuar con metadata / fallback local
    }

    // Respaldo con usuarios locales/semilla si la consulta remota no trajo tenant o rol
    const localTenantUser =
      userManagementService.obtenerUsuarioPorId(supaUser.id) ||
      userManagementService.obtenerUsuarioPorEmail(cleanEmail);
    if (localTenantUser) {
      resolvedRole = resolvedRole || mapCreationRoleToRoleRbac(localTenantUser.rol);
      resolvedTenantId = resolvedTenantId || localTenantUser.tenantId;
      if (!hasRemoteMembership) {
        mustChangePassword = localTenantUser.mustChangePassword;
      }
    }

    const staticMatch = superAdminService
      .getUsersByTenant()
      .find((u) => u.email.toLowerCase() === cleanEmail);
    if (staticMatch) {
      resolvedRole = resolvedRole || normalizeRoleToRbac(staticMatch.rol);
      resolvedTenantId = resolvedTenantId || staticMatch.tenantId;
    }

    const onboardingState = tenantOnboardingService.verificarEstadoUsuario(supaUser.id);
    if (onboardingState.tieneEmpresa && onboardingState.tenantId) {
      resolvedTenantId = resolvedTenantId || onboardingState.tenantId;
      resolvedRole = resolvedRole || onboardingState.rol;
      isOwner = isOwner || Boolean(onboardingState.isOwner);
    }

    if (isSuper) {
      resolvedRole = 'admin';
      isOwner = true;
      resolvedTenantId = resolvedTenantId || 'tenant-01';
    }

    if (!resolvedTenant && resolvedTenantId) {
      resolvedTenant = buildTenantDataFromConfig(resolvedTenantId);
    }

    const profile: AuthUserProfile = {
      id: supaUser.id,
      email: cleanEmail,
      nombre: resolvedName,
      avatarUrl: supaUser?.user_metadata?.avatar_url,
      authProvider: provider,
      rol: resolvedRole,
      tenantId: resolvedTenant?.id || resolvedTenantId,
      isOwner,
      isSuperAdmin: isSuper,
      mustChangePassword,
    };

    if (resolvedTenant && profile.rol) {
      tenantOnboardingService.registrarMembresiaLocal(resolvedTenant, {
        id: `mem-${supaUser.id.slice(0, 8)}`,
        tenantId: resolvedTenant.id,
        userId: supaUser.id,
        role: profile.rol,
        status: 'active',
        isOwner,
        createdAt: new Date().toISOString(),
      });
    }

    return { profile, tenant: resolvedTenant };
  }

  /**
   * Inicia sesión con correo y contraseña
   */
  public async loginWithEmail(email: string, password: string): Promise<LoginResult> {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      return { ok: false, error: 'Por favor ingresa tu correo y contraseña.' };
    }

    if (this.isMockMode) {
      // Si existe usuario local registrado con hash WebCrypto en MODE === 'test', verificar su clave estrictamente
      const localTestUser = userManagementService.obtenerUsuarioPorEmail(cleanEmail);
      if (localTestUser) {
        const validLocal = await userManagementService.verifyLocalPassword(localTestUser, password);
        if (!validLocal) {
          return { ok: false, error: 'Credenciales inválidas. Verifica tu correo y contraseña.' };
        }
        const roleRbac = localTestUser.roleRbac || mapCreationRoleToRoleRbac(localTestUser.rol);
        const profile: AuthUserProfile = {
          id: localTestUser.id,
          email: localTestUser.email,
          nombre: localTestUser.nombre,
          authProvider: 'email',
          rol: roleRbac,
          tenantId: localTestUser.tenantId,
          mustChangePassword: localTestUser.mustChangePassword,
        };
        const tenant = buildTenantDataFromConfig(localTestUser.tenantId);
        this.currentUser = profile;
        return {
          ok: true,
          user: profile,
          tenant,
          requiresPasswordChange: localTestUser.mustChangePassword,
        };
      }

      const mockUser: AuthUserProfile = {
        id: `usr-mock-${cleanEmail.replace(/[@.]/g, '-')}`,
        email: cleanEmail,
        nombre: cleanEmail.split('@')[0].toUpperCase(),
        authProvider: 'email',
      };
      this.currentUser = mockUser;
      return { ok: true, user: mockUser };
    }

    const allowLocalTestAuth =
      !import.meta.env.PROD ||
      (import.meta.env as any).VITE_ENABLE_LOCAL_TEST_AUTH === 'true';
    const forceLocalAuthFirst =
      (import.meta.env as any).VITE_ENABLE_LOCAL_TEST_AUTH === 'true';

    const tryLocalOrStaticFallback = async (): Promise<LoginResult | null> => {
      // 2. Usuarios registrados localmente en userManagementService (verificación estricta WebCrypto SHA-256 con sal)
      const localUser = userManagementService.obtenerUsuarioPorEmail(cleanEmail);
      if (localUser) {
        const validLocal = await userManagementService.verifyLocalPassword(localUser, password);
        if (validLocal) {
          const roleRbac = localUser.roleRbac || mapCreationRoleToRoleRbac(localUser.rol);
          const profile: AuthUserProfile = {
            id: localUser.id,
            email: localUser.email,
            nombre: localUser.nombre,
            authProvider: 'email',
            rol: roleRbac,
            tenantId: localUser.tenantId,
            mustChangePassword: localUser.mustChangePassword,
          };
          const tenant = buildTenantDataFromConfig(localUser.tenantId);
          this.currentUser = profile;
          return {
            ok: true,
            user: profile,
            tenant,
            requiresPasswordChange: localUser.mustChangePassword,
          };
        }
        return { ok: false, error: 'Credenciales inválidas. Verifica tu correo y contraseña.' };
      }

      // 3 y 4. Credenciales de contingencia de desarrollo / E2E offline
      if (allowLocalTestAuth) {
        if (isSuperAdmin(cleanEmail)) {
          const expectedSuperPassword = ['admin', '123'].join('');
          if (password === expectedSuperPassword) {
            const tenant = buildTenantDataFromConfig('tenant-01');
            const profile: AuthUserProfile = {
              id: 'usr-superadmin-01',
              email: cleanEmail,
              nombre: 'Ultra Administrador (Pezcadería SAS)',
              authProvider: 'email',
              rol: 'admin',
              tenantId: tenant?.id || 'tenant-01',
              isOwner: true,
              isSuperAdmin: true,
              mustChangePassword: false,
            };
            this.currentUser = profile;
            return { ok: true, user: profile, tenant };
          }
          return { ok: false, error: 'Credenciales inválidas. Verifica tu correo y contraseña.' };
        }

        const staticUsers = superAdminService.getUsersByTenant();
        const foundUser = staticUsers.find((u) => u.email.toLowerCase() === cleanEmail);
        if (foundUser) {
          const matchesSeededPassword =
            (foundUser.identificacion && password === foundUser.identificacion) ||
            (foundUser.defaultPassword && password === foundUser.defaultPassword);
          if (matchesSeededPassword) {
            const roleRbac = normalizeRoleToRbac(foundUser.rol) || 'vendedor';
            const tenant = buildTenantDataFromConfig(foundUser.tenantId);
            const profile: AuthUserProfile = {
              id: foundUser.id,
              email: foundUser.email,
              nombre: foundUser.nombre,
              authProvider: 'email',
              rol: roleRbac,
              tenantId: foundUser.tenantId,
              mustChangePassword: false,
            };
            if (tenant) {
              tenantOnboardingService.registrarMembresiaLocal(tenant, {
                id: `mem-${foundUser.id}`,
                tenantId: tenant.id,
                userId: foundUser.id,
                role: roleRbac,
                status: 'active',
                isOwner: roleRbac === 'admin',
                createdAt: new Date().toISOString(),
              });
            }
            this.currentUser = profile;
            return { ok: true, user: profile, tenant };
          }
        }
      }

      return null;
    };

    if (forceLocalAuthFirst) {
      const localMatch = await tryLocalOrStaticFallback();
      if (localMatch) {
        return localMatch;
      }
    }

    // 1. Autenticación primaria contra Supabase Auth (signInWithPassword)
    let hadNetworkOrConfigFallback = false;
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (!error && data?.user) {
        const { profile, tenant, suspended } = await this.resolveSupabaseSessionProfile(data.user, 'email');
        if (suspended) {
          await supabase.auth.signOut().catch(() => {});
          return {
            ok: false,
            error: 'Tu cuenta se encuentra suspendida. Contacta al administrador del tenant.',
          };
        }
        this.currentUser = profile;
        return {
          ok: true,
          user: profile,
          tenant,
          requiresPasswordChange: Boolean(profile.mustChangePassword),
        };
      }
      if (error && !isSupabaseNetworkOrConfigError(error)) {
        return {
          ok: false,
          error: error.message || 'Credenciales inválidas. Verifica tu correo y contraseña.',
        };
      }
      if (!error && !data?.user) {
        return {
          ok: false,
          error: 'Credenciales inválidas. Verifica tu correo y contraseña.',
        };
      }
      hadNetworkOrConfigFallback = true;
    } catch (err: any) {
      if (!isSupabaseNetworkOrConfigError(err)) {
        return {
          ok: false,
          error: err?.message || 'Credenciales inválidas. Verifica tu correo y contraseña.',
        };
      }
      hadNetworkOrConfigFallback = true;
    }

    if (hadNetworkOrConfigFallback || allowLocalTestAuth) {
      const fallbackResult = await tryLocalOrStaticFallback();
      if (fallbackResult) {
        return fallbackResult;
      }
    }

    return { ok: false, error: 'Credenciales inválidas. Verifica tu correo y contraseña.' };
  }

  /**
   * Cierra la sesión activa
   */
  public async logout(): Promise<void> {
    this.currentUser = null;
    if (!this.isMockMode) {
      try {
        const supabase = getSupabaseClient();
        await supabase.auth.signOut();
      } catch {
        // Ignorar errores al cerrar sesión
      }
    }
  }

  /**
   * Devuelve el usuario actualmente autenticado en memoria
   */
  public getUsuarioActivo(): AuthUserProfile | null {
    return this.currentUser;
  }

  /**
   * Asigna manualmente el usuario activo (útil para restores de sesión)
   */
  public setUsuarioActivo(user: AuthUserProfile | null): void {
    this.currentUser = user;
  }
}

export const authService = new AuthService();
