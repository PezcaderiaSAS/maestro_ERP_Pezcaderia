import { createClient } from '@supabase/supabase-js';
import { load, save, type DbKey } from './localDb';
import { getSupabaseClient } from '../lib/supabase';
import {
  validarUserCreation,
  validarMandatoryPasswordChange,
  type UserCreationInput,
} from '../schemas/auth.schema';
import { CANONICAL_PERMISSIONS } from '../schemas/permissions.schema';
import type { LocalAuthCredentialRecord, RoleRbac } from '../types/auth.types';
import { resolveTenantUuid } from '../utils/canonicalUuid';

export interface UsuarioTenant {
  id: string;
  tenantId: string;
  nombre: string;
  identificacion: string;
  email: string;
  telefono: string;
  rol: UserCreationInput['rol'];
  roleRbac?: RoleRbac;
  permisos: Record<string, boolean>;
  mustChangePassword: boolean;
  passwordHash?: string;
  passwordSalt?: string;
  credentialRecord?: LocalAuthCredentialRecord;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
}

export function mapRoleRbacToCreationRole(roleRbac: RoleRbac | string): UserCreationInput['rol'] {
  switch (String(roleRbac || '').trim().toLowerCase()) {
    case 'admin':
      return 'ADMINISTRADOR';
    case 'gerencia':
      return 'GERENTE';
    case 'administrativo':
      return 'ADMINISTRATIVO';
    case 'supervisor':
      return 'SUPERVISOR';
    case 'contador':
      return 'CONTADOR';
    case 'cajero':
      return 'CAJERO';
    case 'bodeguero':
      return 'BODEGUERO';
    case 'repartidor':
      return 'REPARTIDOR';
    case 'vendedor':
    default:
      return 'VENDEDOR';
  }
}

export function mapCreationRoleToRoleRbac(rol: UserCreationInput['rol'] | string): RoleRbac {
  const norm = (rol || '').trim().toUpperCase();
  switch (norm) {
    case 'ADMINISTRADOR':
    case 'ADMIN':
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

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = ((Date.now() >> (i % 4) * 8) ^ (i * 37 + 13)) & 0xff;
    }
  }
  return bytesToHex(bytes);
}

// Implementación pura SHA-256 (FIPS 180-4) como respaldo cuando crypto.subtle no está disponible (ej. HTTP LAN)
function sha256FallbackHex(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((val, idx) => outView.setUint32(idx * 4, val, false));
  return bytesToHex(out);
}

async function digestSaltedSha256(plainPassword: string, saltHex: string): Promise<string> {
  const payload = `${saltHex}:${plainPassword}`;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const buffer = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(buffer));
  }
  return sha256FallbackHex(payload);
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashLocalPassword(plainPassword: string): Promise<LocalAuthCredentialRecord> {
  const passwordSalt = generateSaltHex(16);
  const passwordHash = await digestSaltedSha256(plainPassword, passwordSalt);
  return {
    passwordHash,
    passwordSalt,
    algorithm: 'SHA-256',
    updatedAt: new Date().toISOString(),
  };
}

export async function verifySaltedPassword(
  plainPassword: string,
  record: Pick<LocalAuthCredentialRecord, 'passwordHash' | 'passwordSalt'>
): Promise<boolean> {
  if (!plainPassword || !record.passwordHash || !record.passwordSalt) return false;
  const computed = await digestSaltedSha256(plainPassword, record.passwordSalt);
  return constantTimeEquals(computed, record.passwordHash);
}

export interface ResultadoCrearUsuario {
  ok: boolean;
  usuario?: UsuarioTenant;
  error?: string;
}

export interface ResultadoActualizarPassword {
  ok: boolean;
  usuario?: UsuarioTenant;
  error?: string;
}

export interface ResultadoActualizarPermisos {
  ok: boolean;
  usuario?: UsuarioTenant;
  error?: string;
}

// Almacén en memoria para tests y aislamiento SSR
let inMemoryUsuarios: UsuarioTenant[] = [];
let memoryInitialized = false;

const STORAGE_KEY: DbKey = 'usuariosTenants';

function getStore(): UsuarioTenant[] {
  try {
    const list = load<UsuarioTenant[]>(STORAGE_KEY, []);
    if (list && list.length > 0) {
      inMemoryUsuarios = list;
      memoryInitialized = true;
      return list;
    }
  } catch {
    // Si falla LocalDb, continuar en memoria
  }

  if (!memoryInitialized) {
    memoryInitialized = true;
  }
  return inMemoryUsuarios;
}

function persistStore(list: UsuarioTenant[]): void {
  inMemoryUsuarios = [...list];
  try {
    save(STORAGE_KEY, list);
  } catch {
    // Continuar en memoria si save falla
  }
}

/**
 * Resuelve los permisos predeterminados para un rol dado
 */
export function getDefaultPermissionsForRole(rol: string): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  CANONICAL_PERMISSIONS.forEach((item) => {
    map[item.key] = item.rolesDefault.includes(rol);
  });
  return map;
}

export class UserManagementService {
  private isTestMode: boolean;

  constructor(isTestMode = import.meta.env.MODE === 'test') {
    this.isTestMode = isTestMode;
  }

  /**
   * Resuelve los permisos predeterminados para un rol dado
   */
  public getDefaultPermissionsForRole(rol: string): Record<string, boolean> {
    return getDefaultPermissionsForRole(rol);
  }

  /**
   * Limpia el almacén en memoria para pruebas
   */
  public limpiarEnMemoria(): void {
    inMemoryUsuarios = [];
    persistStore([]);
  }

  /**
   * Registra un nuevo usuario en un tenant con password = número de identificación
   */
  public async crearUsuario(
    tenantId: string,
    input: UserCreationInput
  ): Promise<ResultadoCrearUsuario> {
    const validation = validarUserCreation(input);
    if (!validation.success || !validation.data) {
      return { ok: false, error: validation.error || 'Datos de usuario inválidos' };
    }

    const validData = validation.data;
    const list = getStore();

    // 1. Validar no duplicidad de Cédula dentro del mismo tenant
    const duplicadoCedula = list.find(
      (u) => u.tenantId === tenantId && u.identificacion === validData.identificacion && u.activo
    );
    if (duplicadoCedula) {
      return {
        ok: false,
        error: `Ya existe un usuario con la identificación / cédula ${validData.identificacion} en esta empresa.`,
      };
    }

    // 2. Validar no duplicidad de Correo dentro del mismo tenant
    const duplicadoEmail = list.find(
      (u) => u.tenantId === tenantId && u.email === validData.email && u.activo
    );
    if (duplicadoEmail) {
      return {
        ok: false,
        error: `Ya existe un usuario con el correo ${validData.email} en esta empresa.`,
      };
    }

    // 3. Fusionar permisos por defecto del rol con los checkboxes personalizados
    const defaultPerms = getDefaultPermissionsForRole(validData.rol);
    const permisosFinales: Record<string, boolean> = {
      ...defaultPerms,
      ...(validData.permisosPersonalizados || {}),
    };

    let userId = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const roleRbac = mapCreationRoleToRoleRbac(validData.rol);
    const credentialRecord = await hashLocalPassword(validData.identificacion);

    // 4. Intentar aprovisionar en Supabase Auth usando un cliente secundario sin persistencia
    //    para NUNCA sobrescribir ni cerrar la sesión del administrador activo.
    if (!this.isTestMode) {
      const supabaseUrl =
        import.meta.env.VITE_SUPABASE_URL ||
        (import.meta.env as any).NEXT_PUBLIC_MAESTRO_ERP_PEZCA_SUPABASE_URL ||
        '';
      const supabaseAnonKey =
        import.meta.env.VITE_SUPABASE_ANON_KEY ||
        (import.meta.env as any).NEXT_PUBLIC_MAESTRO_ERP_PEZCA_SUPABASE_ANON_KEY ||
        '';
      const tenantUuid = resolveTenantUuid(tenantId);

      if (supabaseUrl && supabaseAnonKey) {
        try {
          const secondaryClient = createClient(supabaseUrl, supabaseAnonKey, {
            auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false,
            },
            db: { schema: 'public' },
          });
          const { data: signUpData, error: signUpError } = await secondaryClient.auth.signUp({
            email: validData.email,
            password: validData.identificacion, // Cédula como contraseña inicial
            options: {
              data: {
                full_name: validData.nombre,
                identificacion: validData.identificacion,
                phone: validData.telefono,
                role: roleRbac,
                tenant_id: tenantUuid || tenantId,
                must_change_password: true,
              },
            },
          });

          if (!signUpError && signUpData?.user?.id) {
            userId = signUpData.user.id;
            if (tenantUuid) {
              const adminClient = getSupabaseClient();
              const { data: adminSessionData } = await adminClient.auth
                .getSession()
                .catch(() => ({ data: { session: null } }));
              const hasAdminSession = Boolean(adminSessionData?.session?.user);
              const membershipClient =
                !hasAdminSession && signUpData.session ? secondaryClient : adminClient;

              if (hasAdminSession || signUpData.session) {
                const { error: membershipErr } = await membershipClient
                  .from('tenant_memberships')
                  .upsert(
                    {
                      tenant_id: tenantUuid,
                      user_id: userId,
                      role: roleRbac,
                      status: 'active',
                      is_owner: false,
                      nombre: validData.nombre,
                      email: validData.email,
                      identificacion: validData.identificacion,
                      telefono: validData.telefono,
                      must_change_password: true,
                      permisos_personalizados: permisosFinales,
                    },
                    { onConflict: 'tenant_id,user_id' }
                  );
                if (membershipErr) {
                  const msg = String(membershipErr.message || '').toLowerCase();
                  const isNet = msg.includes('fetch') || msg.includes('network') || msg.includes('enotfound');
                  if (!isNet) {
                    return {
                      ok: false,
                      error: `Error vinculando membresía en Supabase: ${membershipErr.message}`,
                    };
                  }
                  console.warn('Advertencia: upsert tenant_memberships diferido:', membershipErr.message);
                }
              } else {
                console.warn(
                  'Advertencia: upsert tenant_memberships diferido hasta el primer inicio de sesión confirmado.'
                );
              }
            }
          } else if (signUpError) {
            const msg = String(signUpError.message || '').toLowerCase();
            const isNet = msg.includes('fetch') || msg.includes('network') || msg.includes('enotfound');
            if (!isNet && !msg.includes('already registered')) {
              return {
                ok: false,
                error: `Error creando cuenta en Supabase Auth: ${signUpError.message}`,
              };
            }
            console.warn('Advertencia: Supabase Auth signUp diferido:', signUpError.message);
          }
        } catch (err: any) {
          console.warn('Advertencia: Supabase Auth signUp diferido:', err?.message);
        }
      }
    }

    const nuevoUsuario: UsuarioTenant = {
      id: userId,
      tenantId,
      nombre: validData.nombre,
      identificacion: validData.identificacion,
      email: validData.email,
      telefono: validData.telefono,
      rol: validData.rol,
      roleRbac,
      permisos: permisosFinales,
      mustChangePassword: true,
      passwordHash: credentialRecord.passwordHash,
      passwordSalt: credentialRecord.passwordSalt,
      credentialRecord,
      activo: true,
      createdAt: now,
      updatedAt: now,
    };

    const updatedList = [nuevoUsuario, ...list];
    persistStore(updatedList);

    return { ok: true, usuario: nuevoUsuario };
  }

  /**
   * Cambia la contraseña inicial obligatoria, re-hashea con WebCrypto y desactiva mustChangePassword
   */
  public async actualizarPasswordInicial(
    userId: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<ResultadoActualizarPassword> {
    const validation = validarMandatoryPasswordChange({ newPassword, confirmPassword });
    if (!validation.success || !validation.data) {
      return { ok: false, error: validation.error || 'Contraseña inválida' };
    }

    const list = getStore();
    let index = list.findIndex((u) => u.id === userId);
    const newCredential = await hashLocalPassword(newPassword);

    let sessionUser: any = null;
    if (!this.isTestMode) {
      try {
        const supabase = getSupabaseClient();
        const { data: sessionData } = await supabase.auth.getSession();
        sessionUser = sessionData?.session?.user || null;
      } catch {
        // Sin sesión remota
      }
    }

    if (index === -1 && sessionUser?.email) {
      index = list.findIndex(
        (u) => u.email.toLowerCase() === String(sessionUser.email).toLowerCase()
      );
    }

    if (index === -1) {
      const persistedAuth = load<any>('auth_session', null);
      const fallbackEmail = persistedAuth?.currentUser?.email;
      if (fallbackEmail) {
        index = list.findIndex(
          (u) => u.email.toLowerCase() === String(fallbackEmail).toLowerCase()
        );
      }
    }

    // Si es un usuario aprovisionado directamente en Supabase Auth sin registro local aún
    if (index === -1) {
      if (!this.isTestMode && sessionUser) {
        const supabase = getSupabaseClient();
        try {
          const { error: updateAuthErr } = await supabase.auth.updateUser({
            password: newPassword,
            data: { must_change_password: false },
          });
          if (updateAuthErr) {
            return {
              ok: false,
              error: updateAuthErr.message || 'No se pudo actualizar la contraseña en Supabase Auth.',
            };
          }

          const rawTenantId =
            sessionUser.app_metadata?.tenant_id ||
            sessionUser.user_metadata?.tenant_id ||
            '';
          const tenantUuid = rawTenantId ? resolveTenantUuid(rawTenantId) : null;
          const { data: rpcRes, error: rpcErr } = await supabase.rpc(
            'completar_cambio_password_inicial',
            { p_tenant_id: tenantUuid || null }
          );
          if (rpcErr) {
            const msg = String(rpcErr.message || '').toLowerCase();
            if (tenantUuid && (msg.includes('function') || rpcErr.code === 'PGRST202')) {
              const { error: fallbackErr } = await supabase
                .from('tenant_memberships')
                .update({ must_change_password: false })
                .eq('tenant_id', tenantUuid)
                .eq('user_id', sessionUser.id);
              if (fallbackErr) {
                return { ok: false, error: fallbackErr.message };
              }
            } else {
              return { ok: false, error: rpcErr.message };
            }
          } else if (rpcRes && (rpcRes as any).ok === false) {
            return { ok: false, error: (rpcRes as any).error || 'Error actualizando membresía' };
          }
        } catch (err: any) {
          return {
            ok: false,
            error: err?.message || 'Error de conexión al actualizar la contraseña en Supabase.',
          };
        }

        const resolvedRoleRbac = (
          sessionUser.app_metadata?.role ||
          sessionUser.user_metadata?.role ||
          'vendedor'
        ) as RoleRbac;
        const rawTenantIdResolved =
          sessionUser.app_metadata?.tenant_id ||
          sessionUser.user_metadata?.tenant_id ||
          '';
        const now = new Date().toISOString();
        const syncedUsuario: UsuarioTenant = {
          id: sessionUser.id,
          tenantId: rawTenantIdResolved || 'tenant-01',
          nombre:
            sessionUser.user_metadata?.full_name ||
            String(sessionUser.email || '').split('@')[0],
          identificacion: sessionUser.user_metadata?.identificacion || '',
          email: String(sessionUser.email || '').toLowerCase(),
          telefono: sessionUser.user_metadata?.phone || '',
          rol: mapRoleRbacToCreationRole(resolvedRoleRbac),
          roleRbac: resolvedRoleRbac,
          permisos: {},
          mustChangePassword: false,
          passwordHash: newCredential.passwordHash,
          passwordSalt: newCredential.passwordSalt,
          credentialRecord: newCredential,
          activo: true,
          createdAt: now,
          updatedAt: now,
        };
        persistStore([syncedUsuario, ...list]);
        return { ok: true, usuario: syncedUsuario };
      }

      return { ok: false, error: 'Usuario no encontrado' };
    }

    const usuario = list[index];

    // Actualizar en Supabase Auth y tenant_memberships si hay sesión activa
    if (!this.isTestMode && sessionUser) {
      const supabase = getSupabaseClient();
      try {
        const { error: updateAuthErr } = await supabase.auth.updateUser({
          password: newPassword,
          data: { must_change_password: false },
        });
        if (updateAuthErr) {
          const msg = String(updateAuthErr.message || '').toLowerCase();
          const isNet = msg.includes('fetch') || msg.includes('network') || msg.includes('enotfound');
          if (!isNet) {
            return {
              ok: false,
              error: updateAuthErr.message || 'No se pudo actualizar la contraseña en Supabase Auth.',
            };
          }
        }

        const tenantUuid = resolveTenantUuid(usuario.tenantId);
        const { data: rpcRes, error: rpcErr } = await supabase.rpc(
          'completar_cambio_password_inicial',
          { p_tenant_id: tenantUuid || null }
        );
        if (rpcErr) {
          const msg = String(rpcErr.message || '').toLowerCase();
          if (tenantUuid && (msg.includes('function') || rpcErr.code === 'PGRST202')) {
            const { error: fallbackErr } = await supabase
              .from('tenant_memberships')
              .update({ must_change_password: false })
              .eq('tenant_id', tenantUuid)
              .eq('user_id', sessionUser.id);
            if (fallbackErr) {
              return { ok: false, error: fallbackErr.message };
            }
          } else if (!msg.includes('fetch') && !msg.includes('network')) {
            return { ok: false, error: rpcErr.message };
          }
        } else if (rpcRes && (rpcRes as any).ok === false) {
          return { ok: false, error: (rpcRes as any).error || 'Error actualizando membresía' };
        }
      } catch (err: any) {
        const msg = String(err?.message || '').toLowerCase();
        const isNet = msg.includes('fetch') || msg.includes('network') || msg.includes('enotfound');
        if (!isNet) {
          return {
            ok: false,
            error: err?.message || 'Error actualizando contraseña en Supabase.',
          };
        }
      }
    }

    const usuarioActualizado: UsuarioTenant = {
      ...usuario,
      mustChangePassword: false,
      passwordHash: newCredential.passwordHash,
      passwordSalt: newCredential.passwordSalt,
      credentialRecord: newCredential,
      updatedAt: new Date().toISOString(),
    };

    const nextList = list.map((u, idx) => (idx === index ? usuarioActualizado : u));
    persistStore(nextList);

    return { ok: true, usuario: usuarioActualizado };
  }

  /**
   * Verifica la contraseña local de un UsuarioTenant usando WebCrypto SHA-256 con sal.
   * Elimina cualquier bypass de longitud (`password.length >= 6`).
   */
  public async verifyLocalPassword(
    usuario: UsuarioTenant,
    plainPassword: string
  ): Promise<boolean> {
    if (!plainPassword) return false;
    if (usuario.credentialRecord?.passwordHash && usuario.credentialRecord?.passwordSalt) {
      return verifySaltedPassword(plainPassword, usuario.credentialRecord);
    }
    if (usuario.passwordHash && usuario.passwordSalt) {
      return verifySaltedPassword(plainPassword, {
        passwordHash: usuario.passwordHash,
        passwordSalt: usuario.passwordSalt,
      });
    }
    // Solo si es un registro heredado sin hash y aún está pendiente de cambio inicial
    if (usuario.mustChangePassword && usuario.identificacion) {
      return plainPassword === usuario.identificacion;
    }
    return false;
  }

  /**
   * Obtiene todos los usuarios activos de un tenant específico
   */
  public obtenerUsuariosPorTenant(tenantId: string): UsuarioTenant[] {
    const list = getStore();
    return list.filter((u) => u.tenantId === tenantId && u.activo);
  }

  /**
   * Obtiene un usuario por su ID único
   */
  public obtenerUsuarioPorId(userId: string): UsuarioTenant | null {
    const list = getStore();
    return list.find((u) => u.id === userId) || null;
  }

  /**
   * Obtiene un usuario por su correo electrónico
   */
  public obtenerUsuarioPorEmail(email: string): UsuarioTenant | null {
    const list = getStore();
    return list.find((u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.activo) || null;
  }

  /**
   * Actualiza la matriz personalizada de permisos de un usuario
   */
  public actualizarPermisosUsuario(
    userId: string,
    permisos: Record<string, boolean>
  ): ResultadoActualizarPermisos {
    const list = getStore();
    const index = list.findIndex((u) => u.id === userId);
    if (index === -1) {
      return { ok: false, error: 'Usuario no encontrado' };
    }

    const usuario = list[index];
    const updatedPermisos = { ...usuario.permisos, ...permisos };

    const usuarioActualizado: UsuarioTenant = {
      ...usuario,
      permisos: updatedPermisos,
      updatedAt: new Date().toISOString(),
    };

    list[index] = usuarioActualizado;
    persistStore(list);

    return { ok: true, usuario: usuarioActualizado };
  }
}

export const userManagementService = new UserManagementService();
