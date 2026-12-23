#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

const ERP_NAMESPACE_UUID = '7b4e19c0-3f2a-4d8e-9c1b-6a5f0e2d8c41';

export function toCanonicalUuid(rawId, scope) {
  const trimmed = String(rawId || '').trim();
  if (!trimmed) throw new Error('toCanonicalUuid requiere un identificador no vacío');
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const normalized = scope ? `${scope.trim().toLowerCase()}:${trimmed}` : trimmed;
  const nsBytes = Buffer.from(ERP_NAMESPACE_UUID.replace(/-/g, ''), 'hex');
  const nameBytes = Buffer.from(normalized, 'utf8');
  const digest = crypto.createHash('sha1').update(Buffer.concat([nsBytes, nameBytes])).digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export const CANONICAL_TENANT_SEEDS = [
  {
    slug: 'tenant-01',
    id: toCanonicalUuid('tenant-01', 'tenant'),
    razon_social: 'La Pezcadería S.A.S.',
    nit: '901.246.730',
    ciudad: 'Bogotá',
    direccion: 'Central de Abastos Local 12',
    telefono: '3101234567',
    regimen_tributario: 'COMUN',
    rubro: 'PESCADERIA',
    activo: true,
  },
  {
    slug: 'tenant-03',
    id: toCanonicalUuid('tenant-03', 'tenant'),
    razon_social: 'Ferretería Josase S.A.S.',
    nit: '901.954.321-8',
    ciudad: 'Bucaramanga',
    direccion: 'Zona Industrial Calle 45',
    telefono: '3164696581',
    regimen_tributario: 'COMUN',
    rubro: 'FERRETERIA',
    activo: true,
  },
];

export const CANONICAL_RBAC_ROLE_ACCOUNTS = [
  {
    role: 'admin',
    tenantSlug: 'tenant-01',
    email: 'pezcaderia.2022@gmail.com',
    nombre: 'Yurgen Administrador (SuperAdmin)',
    identificacion: '1000000001',
    telefono: '3101234567',
    isOwner: true,
    isSuperAdmin: true,
    defaultPasswordEnv: 'SEED_SUPERADMIN_PASSWORD',
    fallbackDevPassword: ['admin', '123'].join(''),
  },
  {
    role: 'admin',
    tenantSlug: 'tenant-01',
    email: 'admin.dueno@pezcaderia.com',
    nombre: 'Don Fernando Dueño',
    identificacion: '1000000002',
    telefono: '3101234568',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'gerencia',
    tenantSlug: 'tenant-01',
    email: 'gerencia@pezcaderia.com',
    nombre: 'Laura Gerencia General',
    identificacion: '1000000003',
    telefono: '3101234569',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'administrativo',
    tenantSlug: 'tenant-01',
    email: 'administrativo@pezcaderia.com',
    nombre: 'Sofía Administrativa',
    identificacion: '1000000004',
    telefono: '3101234570',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'supervisor',
    tenantSlug: 'tenant-01',
    email: 'supervisor@pezcaderia.com',
    nombre: 'Diana Supervisora',
    identificacion: '1000000005',
    telefono: '3101234571',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'contador',
    tenantSlug: 'tenant-01',
    email: 'contador@pezcaderia.com',
    nombre: 'Andrés Contador',
    identificacion: '1000000006',
    telefono: '3101234572',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'vendedor',
    tenantSlug: 'tenant-01',
    email: 'vendedor1@pezcaderia.com',
    nombre: 'Carlos Mostrador',
    identificacion: '1000000007',
    telefono: '3101234573',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'cajero',
    tenantSlug: 'tenant-01',
    email: 'caja1@pezcaderia.com',
    nombre: 'Juana Martínez (Caja Principal)',
    identificacion: '1000000008',
    telefono: '3101234574',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'bodeguero',
    tenantSlug: 'tenant-01',
    email: 'bodega1@pezcaderia.com',
    nombre: 'Alberto Cuarto Frío',
    identificacion: '1000000009',
    telefono: '3101234575',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'repartidor',
    tenantSlug: 'tenant-01',
    email: 'repartidor1@pezcaderia.com',
    nombre: 'Mateo Conductor Ruta',
    identificacion: '1000000010',
    telefono: '3101234576',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'admin',
    tenantSlug: 'tenant-03',
    email: 'diegodiaz@ferreteriajosase.com',
    nombre: 'Diego Díaz (Ferretería Josase)',
    identificacion: '1099373207',
    telefono: '3184291362',
    isOwner: true,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'vendedor',
    tenantSlug: 'tenant-03',
    email: 'LuisEduardoJosase@gmail.com',
    nombre: 'LUIS EDUARDO BANQUEZ MEJIA',
    identificacion: '1050548644',
    telefono: '3185660739',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
  {
    role: 'cajero',
    tenantSlug: 'tenant-03',
    email: 'YuraniGalvisJosase@gmail.com',
    nombre: 'LADY YURANI GALVIS GALVIS',
    identificacion: '1005369392',
    telefono: '3164696581',
    isOwner: false,
    isSuperAdmin: false,
    defaultPasswordEnv: 'SEED_ROLE_DEFAULT_PASSWORD',
    fallbackDevPassword: ['123', '456'].join(''),
  },
];

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const env = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

export function loadEnvConfig() {
  const envBase = parseEnvFile(path.join(ROOT_DIR, '.env'));
  const envLocal = parseEnvFile(path.join(ROOT_DIR, '.env.local'));
  return { ...envBase, ...envLocal, ...process.env };
}

export function extractProjectRefFromUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const match = url.trim().match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return match ? match[1].toLowerCase() : null;
}

export function extractProjectRefFromJwt(jwt) {
  if (!jwt || typeof jwt !== 'string') return null;
  const parts = jwt.trim().split('.');
  if (parts.length < 2) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const payload = JSON.parse(Buffer.from(b64 + pad, 'base64').toString('utf8'));
    return typeof payload?.ref === 'string' ? payload.ref.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function validateSupabaseUrlAndKeyPair(supabaseUrl, serviceRoleKey) {
  const urlRef = extractProjectRefFromUrl(supabaseUrl);
  const jwtRef = extractProjectRefFromJwt(serviceRoleKey);
  if (urlRef && jwtRef && urlRef !== jwtRef) {
    throw new Error(
      `Split-brain Supabase detectado: la URL apunta a "${urlRef}" pero la service_role key pertenece a "${jwtRef}". Alinea .env.local al proyecto canónico.`
    );
  }
  return { urlRef, jwtRef };
}

export function resolveSupabaseAdminCredentials(env) {
  const supabaseUrl =
    env.MAESTRO_ERP_PEZCA_SUPABASE_URL ||
    env.NEXT_PUBLIC_MAESTRO_ERP_PEZCA_SUPABASE_URL ||
    env.SUPABASE_URL ||
    env.VITE_SUPABASE_URL ||
    '';
  const serviceRoleKey =
    env.MAESTRO_ERP_PEZCA_SUPABASE_SERVICE_ROLE_KEY ||
    env.MAESTRO_ERP_PEZCA_SERVICE_ROLE_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  return { supabaseUrl, serviceRoleKey };
}

export async function provisionRbacUsers({ dryRun = false } = {}) {
  const env = loadEnvConfig();
  const { supabaseUrl, serviceRoleKey } = resolveSupabaseAdminCredentials(env);

  if (dryRun) {
    const refCheck =
      supabaseUrl && serviceRoleKey
        ? validateSupabaseUrlAndKeyPair(supabaseUrl, serviceRoleKey)
        : { urlRef: extractProjectRefFromUrl(supabaseUrl), jwtRef: extractProjectRefFromJwt(serviceRoleKey) };
    return {
      ok: true,
      dryRun: true,
      projectRef: refCheck.urlRef || refCheck.jwtRef || null,
      tenants: CANONICAL_TENANT_SEEDS.map((t) => ({ slug: t.slug, id: t.id, razon_social: t.razon_social })),
      accounts: CANONICAL_RBAC_ROLE_ACCOUNTS.map((a) => ({
        email: a.email,
        role: a.role,
        tenantSlug: a.tenantSlug,
      })),
    };
  }

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      'Faltan variables MAESTRO_ERP_PEZCA_SUPABASE_URL y MAESTRO_ERP_PEZCA_SUPABASE_SERVICE_ROLE_KEY en .env.local para aprovisionar usuarios.'
    );
  }

  validateSupabaseUrlAndKeyPair(supabaseUrl, serviceRoleKey);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Lookup existing tenants by slug or NIT first so existing UUIDs are never overwritten on NIT conflict
  const { data: existingTenants, error: fetchTenantsErr } = await adminClient
    .from('tenants')
    .select('id, slug, nit');
  if (fetchTenantsErr) {
    throw new Error(`Error consultando tenants: ${fetchTenantsErr.message}`);
  }

  const tenantIdBySlug = new Map();
  for (const seed of CANONICAL_TENANT_SEEDS) {
    const match = (existingTenants || []).find(
      (row) => row.slug === seed.slug || row.nit === seed.nit
    );

    if (match) {
      const { error: updateTenantErr } = await adminClient
        .from('tenants')
        .update({
          slug: seed.slug,
          razon_social: seed.razon_social,
          ciudad: seed.ciudad,
          direccion: seed.direccion,
          telefono: seed.telefono,
          regimen_tributario: seed.regimen_tributario,
          rubro: seed.rubro,
          activo: seed.activo,
        })
        .eq('id', match.id);
      if (updateTenantErr) {
        throw new Error(`Error actualizando tenant ${seed.slug}: ${updateTenantErr.message}`);
      }
      tenantIdBySlug.set(seed.slug, match.id);
    } else {
      const { data: insertedTenant, error: insertTenantErr } = await adminClient
        .from('tenants')
        .insert(seed)
        .select('id')
        .single();
      if (insertTenantErr) {
        throw new Error(`Error aprovisionando tenant ${seed.slug}: ${insertTenantErr.message}`);
      }
      tenantIdBySlug.set(seed.slug, insertedTenant?.id || seed.id);
    }
  }

  // 2. List existing Auth users once for idempotency
  const { data: usersPage, error: listUsersErr } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listUsersErr) {
    throw new Error(`Error listando usuarios en Supabase Auth: ${listUsersErr.message}`);
  }
  const existingByEmail = new Map(
    (usersPage?.users || []).map((u) => [String(u.email || '').toLowerCase(), u])
  );

  const provisioned = [];

  for (const account of CANONICAL_RBAC_ROLE_ACCOUNTS) {
    const tenantUuid = tenantIdBySlug.get(account.tenantSlug);
    const password = env[account.defaultPasswordEnv] || account.fallbackDevPassword;
    const emailLower = account.email.toLowerCase();
    const existing = existingByEmail.get(emailLower);

    let authUserId;
    if (existing) {
      const { data: updated, error: updateErr } = await adminClient.auth.admin.updateUserById(
        existing.id,
        {
          password,
          email_confirm: true,
          app_metadata: {
            ...(existing.app_metadata || {}),
            tenant_id: tenantUuid,
            role: account.role,
          },
          user_metadata: {
            ...(existing.user_metadata || {}),
            full_name: account.nombre,
            role: account.role,
            tenant_id: tenantUuid,
            must_change_password: false,
          },
        }
      );
      if (updateErr) {
        throw new Error(`Error actualizando usuario ${emailLower}: ${updateErr.message}`);
      }
      authUserId = updated.user.id;
    } else {
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: emailLower,
        password,
        email_confirm: true,
        app_metadata: {
          tenant_id: tenantUuid,
          role: account.role,
        },
        user_metadata: {
          full_name: account.nombre,
          role: account.role,
          tenant_id: tenantUuid,
          must_change_password: false,
        },
      });
      if (createErr) {
        throw new Error(`Error creando usuario ${emailLower}: ${createErr.message}`);
      }
      authUserId = created.user.id;
    }

    const { error: memErr } = await adminClient
      .from('tenant_memberships')
      .upsert(
        {
          tenant_id: tenantUuid,
          user_id: authUserId,
          role: account.role,
          status: 'active',
          is_owner: account.isOwner,
          nombre: account.nombre,
          email: emailLower,
          identificacion: account.identificacion,
          telefono: account.telefono,
          must_change_password: false,
        },
        { onConflict: 'tenant_id,user_id' }
      );
    if (memErr) {
      throw new Error(`Error vinculando membresía para ${emailLower}: ${memErr.message}`);
    }

    provisioned.push({ email: emailLower, role: account.role, tenantId: tenantUuid, userId: authUserId });
  }

  return { ok: true, dryRun: false, provisioned };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const dryRun = process.argv.includes('--dry-run');
  provisionRbacUsers({ dryRun })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((err) => {
      console.error('[provision-rbac-users] Error:', err.message);
      process.exitCode = 1;
    });
}
