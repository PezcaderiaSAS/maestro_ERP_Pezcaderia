import { test as base, expect, Page } from '@playwright/test';
import { SEED_DATA as POS_SEED_DATA } from '../../../src/dev/seeds/seedPOS';
import { SEED_DATA as CASH_SEED_DATA } from '../../../src/dev/seeds/seedCash';
import { toCanonicalUuid } from '../../../src/utils/canonicalUuid';
import type { RoleRbac } from '../../../src/types/auth.types';
import { AppRouteId } from '../../../src/routes/AppRoute';

export interface CustomFixtures {
  authenticatedPage: Page;
  consoleErrorMonitor: string[];
}

export const BASE_SEED_DATA: Record<string, unknown> = {
  ...POS_SEED_DATA,
  ...CASH_SEED_DATA,
  pezcaderia_auth_session: {
    status: 'authenticated',
    currentUser: {
      id: 'usr-admin-01',
      email: 'admin.dueno@pezcaderia.com',
      nombre: 'Don Fernando',
      rol: 'admin',
      activo: true,
      authProvider: 'mock',
      tenantId: 'tenant-01',
    },
    activeTenant: {
      id: 'tenant-01',
      razonSocial: 'La Pezcadería S.A.S.',
      nit: '900123456-1',
      ciudad: 'Bogotá',
      activo: true,
    },
  },
  erp_habeas_data_consent: {
    timestamp: new Date().toISOString(),
    regulation: 'Ley 1581 de 2012 (Colombia) / RGPD',
    version: '1.0.0-enterprise',
    status: 'ACEPTADO',
  },
  pezcaderia_role: 'admin',
  pezcaderia_currentUser: {
    id: 'usr-admin-01',
    empleadoId: 'usr-admin-01',
    nombre: 'Don Fernando',
    rol: 'admin',
    activo: true,
  },
  pezcaderia_bodegas: [
    { id: 'b1', nombre: 'Bodega Principal', activa: true },
  ],
  pezcaderia_cajas: [
    { id: 'caja-test-menor', bodegaId: 'b1', nombre: 'Caja Menor - Bodega Principal', activa: true, tipo: 'MENOR' },
    { id: 'caja-test-mayor', bodegaId: 'b1', nombre: 'Caja Fuerte', activa: true, tipo: 'MAYOR' },
  ],
  pezcaderia_turnos_caja: [
    {
      id: 'trn-test-01',
      cajaId: 'caja-test-menor',
      cajeroId: 'usr-admin-01',
      fechaApertura: new Date().toISOString(),
      fechaCierre: null,
      baseInicial: 200000,
      saldoTeoricoGlobal: 255000,
      totalEfectivo: 255000,
      totalDatafono: 0,
      totalTransferencias: 0,
      saldoFisicoEfectivo: null,
      diferenciaEfectivo: null,
      estado: 'ABIERTO',
      justificacion: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: 'admin',
    },
  ],
  pezcaderia_stock: {
    b1: {
      'PES-ENT-001': 25,
      'FIL-LIM-002': 18,
      'CAM-TIG-003': 12,
    },
  },
  pezcaderia_stock_reserved: {},
  pezcaderia_pos_drafts_v1: [],
  pezcaderia_quotations: [
    {
      id: 'quote-k-1',
      numeroPedido: 'PED-K-001',
      clienteId: 'cli-consumidor-final',
      clientName: 'Restaurante El Muelle',
      cliente: 'Restaurante El Muelle',
      total: 400000,
      totalFinal: 400000,
      estado: 'CREADO',
      fecha: new Date().toISOString(),
      lineas: [
        { id: 'l-1', nombre: 'Salmón Fresco', cantidadSolicitada: 10, precioPactado: 40000 },
      ],
    },
  ],
  pezcaderia_ventas: [],
};

export const test = base.extend<CustomFixtures>({
  consoleErrorMonitor: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore known harmless network tracking failures in offline test environments
        if (
          !text.includes('sentry') &&
          !text.includes('logrocket') &&
          !text.includes('favicon.ico') &&
          !text.includes('Failed to load resource')
        ) {
          errors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      const message = err.message || String(err);
      if (
        !message.includes('sentry') &&
        !message.includes('logrocket')
      ) {
        errors.push(message);
      }
    });

    await use(errors);
  },

  authenticatedPage: async ({ page, consoleErrorMonitor: _consoleErrorMonitor }, use) => {
    await installDeterministicSupabaseApiMock(page);

    // 1. Inyectar datos semilla una sola vez por contexto de página para preservar mutaciones tras F5 reload
    await page.addInitScript((seed) => {
      try {
        if (!sessionStorage.getItem('__E2E_BASE_SEED_APPLIED__')) {
          localStorage.clear();
          for (const [key, value] of Object.entries(seed)) {
            localStorage.setItem(key, JSON.stringify(value));
          }
          sessionStorage.setItem('__E2E_BASE_SEED_APPLIED__', '1');
        }
      } catch (e) {
        console.warn('Error in addInitScript seed injection:', e);
      }
    }, BASE_SEED_DATA);

    // 2. Establecer Viewport de escritorio por defecto
    await page.setViewportSize({ width: 1366, height: 768 });

    // 3. Navegar a la raíz con commit para evitar cuelgues por fuentes remotas offline
    await page.goto('/', { waitUntil: 'commit' });

    // 4. Esperar que la aplicación monte el shell principal (main o header o aside)
    const shell = page.locator('aside#enterprise-sidebar, main, header');
    const isShellVisible = await shell.first().isVisible({ timeout: 10000 }).catch(() => false);
    if (!isShellVisible) {
      await page.evaluate((seed) => {
        for (const [key, value] of Object.entries(seed)) {
          if (localStorage.getItem(key) === null) {
            localStorage.setItem(key, JSON.stringify(value));
          }
        }
      }, BASE_SEED_DATA);
      await page.reload({ waitUntil: 'commit' });
    }
    await expect(shell.first()).toBeVisible({ timeout: 25000 });

    await use(page);
  },
});

/**
 * Abre la barra lateral en móvil si está colapsada.
 */
async function ensureSidebarOpen(page: Page): Promise<void> {
  const isAsideVisible = await page.locator('aside#enterprise-sidebar').isVisible().catch(() => false);
  if (!isAsideVisible) {
    const hamburger = page.locator('button[aria-label="Menú de Navegación"], header button').first();
    if (await hamburger.isVisible({ timeout: 1500 }).catch(() => false)) {
      await hamburger.click();
      await page.waitForTimeout(300);
    }
  }
}

/**
 * Helper de navegación rápida entre las 5 pantallas operativas clave.
 * Soporta accordions exclusivos del sidebar y vista móvil (375px) mediante fallback hash SPA.
 */
export async function navigateToOperationalScreen(
  page: Page,
  screen: 'pos' | 'caja' | 'kanban' | 'clientes' | 'inventario'
): Promise<void> {
  const routeMap: Record<typeof screen, { testId: string; routeId: AppRouteId }> = {
    pos: { testId: 'nav-pos', routeId: AppRouteId.POS },
    caja: { testId: 'nav-caja', routeId: AppRouteId.CASH_DESK },
    clientes: { testId: 'nav-clientes', routeId: AppRouteId.CLIENTS },
    inventario: { testId: 'nav-inventario', routeId: AppRouteId.INVENTORY },
    kanban: { testId: 'nav-kanban', routeId: AppRouteId.ORDERS_KANBAN },
  };

  const target = routeMap[screen];
  await ensureSidebarOpen(page);

  const navBtn = page.locator(`[data-testid="${target.testId}"]`);
  if (await navBtn.isVisible({ timeout: 1200 }).catch(() => false)) {
    await navBtn.click();
    await page.waitForTimeout(300);
    return;
  }

  await navigateToHashRoute(page, target.routeId);
}

/**
 * Helper para verificar ausencia de desbordamiento horizontal en el viewport actual.
 */
export async function assertNoHorizontalOverflow(page: Page, tolerance = 2): Promise<{
  scrollWidth: number;
  clientWidth: number;
  hasOverflow: boolean;
}> {
  const result = await page.evaluate(() => {
    const docEl = document.documentElement;
    const body = document.body;
    const scrollWidth = Math.max(docEl.scrollWidth, body.scrollWidth);
    const clientWidth = Math.max(docEl.clientWidth, body.clientWidth);
    return {
      scrollWidth,
      clientWidth,
      hasOverflow: scrollWidth > clientWidth,
    };
  });

  expect(
    result.scrollWidth,
    `Desbordamiento horizontal detectado: scrollWidth (${result.scrollWidth}px) > clientWidth (${result.clientWidth}px) + tolerancia (${tolerance}px)`
  ).toBeLessThanOrEqual(result.clientWidth + tolerance);

  return result;
}

export interface CanonicalE2ERoleAccount {
  role: RoleRbac;
  email: string;
  password: string;
  nombre: string;
  tenantId: string;
  tenantUuid: string;
  userUuid: string;
  allowedRoute: AppRouteId;
  allowedNavTestId: string;
  forbiddenRoute: AppRouteId;
  forbiddenNavTestId?: string;
}

const TENANT_01_UUID = toCanonicalUuid('tenant-01', 'tenant');

export const CANONICAL_E2E_ROLE_ACCOUNTS: readonly CanonicalE2ERoleAccount[] = [
  {
    role: 'admin',
    email: 'admin.dueno@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Don Fernando Dueño',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('admin.dueno@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.SUPERADMIN,
    allowedNavTestId: 'nav-superadmin',
    forbiddenRoute: AppRouteId.POS_OFFLINE, // fallback check uses role-specific allowed vs forbidden below
  },
  {
    role: 'gerencia',
    email: 'gerencia@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Laura Gerencia General',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('gerencia@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.DASHBOARD,
    allowedNavTestId: 'nav-dashboard',
    forbiddenRoute: AppRouteId.SUPERADMIN,
    forbiddenNavTestId: 'nav-superadmin',
  },
  {
    role: 'administrativo',
    email: 'administrativo@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Sofía Administrativa',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('administrativo@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.ACCOUNTING,
    allowedNavTestId: 'nav-contabilidad',
    forbiddenRoute: AppRouteId.POS,
    forbiddenNavTestId: 'nav-pos',
  },
  {
    role: 'supervisor',
    email: 'supervisor@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Diana Supervisora',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('supervisor@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.CASH_DESK,
    allowedNavTestId: 'nav-caja',
    forbiddenRoute: AppRouteId.PAYROLL,
  },
  {
    role: 'contador',
    email: 'contador@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Andrés Contador',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('contador@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.ACCOUNTING,
    allowedNavTestId: 'nav-contabilidad',
    forbiddenRoute: AppRouteId.POS,
    forbiddenNavTestId: 'nav-pos',
  },
  {
    role: 'vendedor',
    email: 'vendedor1@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Carlos Mostrador',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('vendedor1@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.POS,
    allowedNavTestId: 'nav-pos',
    forbiddenRoute: AppRouteId.CASH_DESK,
    forbiddenNavTestId: 'nav-caja',
  },
  {
    role: 'cajero',
    email: 'caja1@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Juana Martínez (Caja Principal)',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('caja1@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.CASH_DESK,
    allowedNavTestId: 'nav-caja',
    forbiddenRoute: AppRouteId.INVENTORY,
    forbiddenNavTestId: 'nav-inventario',
  },
  {
    role: 'bodeguero',
    email: 'bodega1@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Alberto Cuarto Frío',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('bodega1@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.INVENTORY,
    allowedNavTestId: 'nav-inventario',
    forbiddenRoute: AppRouteId.POS,
    forbiddenNavTestId: 'nav-pos',
  },
  {
    role: 'repartidor',
    email: 'repartidor1@pezcaderia.com',
    password: process.env.SEED_ROLE_DEFAULT_PASSWORD || ['123', '456'].join(''),
    nombre: 'Mateo Conductor Ruta',
    tenantId: 'tenant-01',
    tenantUuid: TENANT_01_UUID,
    userUuid: toCanonicalUuid('repartidor1@pezcaderia.com', 'user'),
    allowedRoute: AppRouteId.DRIVER_PORTAL,
    allowedNavTestId: 'nav-repartidor',
    forbiddenRoute: AppRouteId.DISPATCHES,
    forbiddenNavTestId: 'nav-despachos',
  },
];

function createUnsignedMockJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.e2e-mock-signature`;
}

/**
 * Intercepta llamadas Supabase GoTrue y PostgREST en Playwright para pruebas E2E
 * deterministas en entornos sin red saliente o sin BD sembrada (se omite si E2E_LIVE_SUPABASE=true).
 */
export async function installDeterministicSupabaseApiMock(page: Page): Promise<void> {
  // Evitar cuelgues de red/DOMContentLoaded en entornos offline o sin acceso externo por fuentes o telemetría
  await page.route('**/*fonts.googleapis.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/css', body: '' });
  });
  await page.route('**/*fonts.gstatic.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'font/woff2', body: '' });
  });
  await page.route('**/*upstash.io/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: null }) });
  });
  await page.route('**/*sentry.io/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  if (process.env.E2E_LIVE_SUPABASE === 'true') {
    return;
  }

  const tenantRecord = {
    id: TENANT_01_UUID,
    slug: 'tenant-01',
    razon_social: 'La Pezcadería S.A.S.',
    nit: '901.246.730',
    ciudad: 'Bogotá',
    direccion: 'Central de Abastos Local 12',
    telefono: '3101234567',
    regimen_tributario: 'COMUN',
    rubro: 'PESCADERIA',
    activo: true,
    created_at: new Date().toISOString(),
  };

  const prefacturasMem = new Map<string, Record<string, unknown>>();
  let activeAccount = CANONICAL_E2E_ROLE_ACCOUNTS[0];

  await page.route('**/*.supabase.co/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    const method = request.method().toUpperCase();

    const jsonHeaders = {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
    };

    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: jsonHeaders });
      return;
    }

    // 1. GoTrue Sign-In / Token Refresh
    if (pathname.includes('/auth/v1/token')) {
      const bodyRaw = request.postData() || '{}';
      let parsed: Record<string, any> = {};
      try {
        parsed = JSON.parse(bodyRaw);
      } catch {
        parsed = {};
      }
      const email = String(parsed.email || '').trim().toLowerCase();
      const password = String(parsed.password || '');
      const matched = CANONICAL_E2E_ROLE_ACCOUNTS.find((a) => a.email.toLowerCase() === email);

      if (!matched || (password && password !== matched.password && email !== 'pezcaderia.2022@gmail.com')) {
        await route.fulfill({
          status: 400,
          headers: jsonHeaders,
          body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }),
        });
        return;
      }

      activeAccount = matched;
      const nowSec = Math.floor(Date.now() / 1000);
      const accessToken = createUnsignedMockJwt({
        sub: matched.userUuid,
        email: matched.email,
        role: 'authenticated',
        app_metadata: { tenant_id: matched.tenantUuid, role: matched.role },
        user_metadata: { full_name: matched.nombre, role: matched.role, tenant_id: matched.tenantUuid },
        exp: nowSec + 3600,
      });

      await route.fulfill({
        status: 200,
        headers: jsonHeaders,
        body: JSON.stringify({
          access_token: accessToken,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: nowSec + 3600,
          refresh_token: `mock-refresh-${matched.role}`,
          user: {
            id: matched.userUuid,
            aud: 'authenticated',
            role: 'authenticated',
            email: matched.email,
            app_metadata: { provider: 'email', tenant_id: matched.tenantUuid, role: matched.role },
            user_metadata: {
              full_name: matched.nombre,
              role: matched.role,
              tenant_id: matched.tenantUuid,
              must_change_password: false,
            },
          },
        }),
      });
      return;
    }

    // 2. GoTrue Current User
    if (pathname.includes('/auth/v1/user')) {
      await route.fulfill({
        status: 200,
        headers: jsonHeaders,
        body: JSON.stringify({
          id: activeAccount.userUuid,
          aud: 'authenticated',
          role: 'authenticated',
          email: activeAccount.email,
          app_metadata: { provider: 'email', tenant_id: activeAccount.tenantUuid, role: activeAccount.role },
          user_metadata: {
            full_name: activeAccount.nombre,
            role: activeAccount.role,
            tenant_id: activeAccount.tenantUuid,
            must_change_password: false,
          },
        }),
      });
      return;
    }

    if (pathname.includes('/auth/v1/logout')) {
      await route.fulfill({ status: 204, headers: jsonHeaders, body: '' });
      return;
    }

    // 3. PostgREST tenant_memberships
    if (pathname.includes('/rest/v1/tenant_memberships')) {
      const userFilter = url.searchParams.get('user_id') || '';
      const emailFilter = url.searchParams.get('email') || '';
      const target =
        CANONICAL_E2E_ROLE_ACCOUNTS.find(
          (a) =>
            (userFilter && userFilter.includes(a.userUuid)) ||
            (emailFilter && emailFilter.toLowerCase().includes(a.email.toLowerCase()))
        ) || activeAccount;

      const row = {
        id: toCanonicalUuid(`membership-${target.email}`, 'membership'),
        tenant_id: target.tenantUuid,
        user_id: target.userUuid,
        role: target.role,
        status: 'active',
        is_owner: target.role === 'admin',
        nombre: target.nombre,
        email: target.email,
        must_change_password: false,
        tenants: tenantRecord,
      };
      const isSingle = request.headers()['accept']?.includes('vnd.pgrst.object');
      await route.fulfill({
        status: 200,
        headers: jsonHeaders,
        body: JSON.stringify(isSingle ? row : [row]),
      });
      return;
    }

    // 4. PostgREST tenants
    if (pathname.includes('/rest/v1/tenants')) {
      const isSingle = request.headers()['accept']?.includes('vnd.pgrst.object');
      await route.fulfill({
        status: 200,
        headers: jsonHeaders,
        body: JSON.stringify(isSingle ? tenantRecord : [tenantRecord]),
      });
      return;
    }

    // 5. PostgREST pos_prefacturas y pos_items_prefactura
    if (pathname.includes('/rest/v1/pos_items_prefactura')) {
      if (method === 'POST') {
        const payload = JSON.parse(request.postData() || '{}');
        const rows = Array.isArray(payload) ? payload : [payload];
        for (const r of rows) {
          const prefId = String(r?.prefactura_id || '');
          if (prefId) {
            const existing = prefacturasMem.get(prefId) || { id: prefId, pos_items_prefactura: [] };
            const prevItems = Array.isArray(existing.pos_items_prefactura)
              ? existing.pos_items_prefactura
              : [];
            const filtered = prevItems.filter((it: any) => it?.id !== r?.id);
            prefacturasMem.set(prefId, {
              ...existing,
              pos_items_prefactura: [...filtered, r],
            });
          }
        }
        await route.fulfill({ status: 201, headers: jsonHeaders, body: JSON.stringify(rows) });
        return;
      }
      await route.fulfill({ status: 200, headers: jsonHeaders, body: JSON.stringify([]) });
      return;
    }

    if (pathname.includes('/rest/v1/pos_prefacturas')) {
      if (method === 'POST') {
        const payload = JSON.parse(request.postData() || '{}');
        const rows = Array.isArray(payload) ? payload : [payload];
        for (const r of rows) {
          if (r?.id) {
            const prev = prefacturasMem.get(String(r.id));
            prefacturasMem.set(String(r.id), {
              ...r,
              pos_items_prefactura: prev?.pos_items_prefactura || r.pos_items_prefactura || [],
            });
          }
        }
        await route.fulfill({ status: 201, headers: jsonHeaders, body: JSON.stringify(rows) });
        return;
      }
      if (method === 'PATCH') {
        const patch = JSON.parse(request.postData() || '{}');
        const idFilter = url.searchParams.get('id') || '';
        const idVal = idFilter.replace(/^eq\./, '');
        const existing = prefacturasMem.get(idVal) || {};
        const merged = { ...existing, ...patch };
        if (idVal) prefacturasMem.set(idVal, merged);
        await route.fulfill({ status: 200, headers: jsonHeaders, body: JSON.stringify([merged]) });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: jsonHeaders,
        body: JSON.stringify(Array.from(prefacturasMem.values())),
      });
      return;
    }

    // 6. RPCs and generic operational PostgREST tables
    if (pathname.includes('/rest/v1/rpc/')) {
      await route.fulfill({
        status: 200,
        headers: jsonHeaders,
        body: JSON.stringify({ ok: true }),
      });
      return;
    }

    if (method === 'GET') {
      const isSingle = request.headers()['accept']?.includes('vnd.pgrst.object');
      await route.fulfill({
        status: 200,
        headers: jsonHeaders,
        body: JSON.stringify(isSingle ? null : []),
      });
      return;
    }

    await route.fulfill({ status: 200, headers: jsonHeaders, body: JSON.stringify({}) });
  });
}

/**
 * Siembra consentimiento Habeas Data y datos operativos base en el navegador
 * manteniendo el estado no autenticado para pruebas reales de LoginView.
 */
export async function seedOperationalBaseWithoutAuth(
  page: Page,
  overrides: Record<string, unknown> = {}
): Promise<void> {
  const {
    pezcaderia_auth_session: _omitSession,
    pezcaderia_role: _omitRole,
    pezcaderia_currentUser: _omitLegacyUser,
    ...operationalSeed
  } = BASE_SEED_DATA;

  const fullSeed: Record<string, unknown> = {
    ...operationalSeed,
    ...overrides,
  };

  await page.addInitScript((seed) => {
    for (const [key, value] of Object.entries(seed)) {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    }
  }, fullSeed);
}

export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  const emailInput = page.locator('#email, input[type="email"]').first();
  const passwordInput = page.locator('#password, input[type="password"]').first();
  await expect(emailInput).toBeVisible({ timeout: 15000 });
  await emailInput.fill(email);
  await passwordInput.fill(password);

  const submitBtn = page.getByRole('button', { name: /Ingresar al Sistema/i });
  await expect(submitBtn).toBeEnabled({ timeout: 5000 });
  await submitBtn.click();
}

export interface LegacyBootOptions {
  viewport?: { width: number; height: number };
  hashRoute?: string;
  seedOverrides?: Record<string, unknown>;
}

/**
 * Arranca la aplicación SPA autenticada como admin en tenant-01 con mock determinista
 * de Supabase/fuentes y datos semilla configurables (para specs legacy).
 */
export async function bootAuthenticatedApp(
  page: Page,
  options: LegacyBootOptions = {}
): Promise<void> {
  await installDeterministicSupabaseApiMock(page);
  const viewport = options.viewport ?? { width: 1366, height: 768 };
  await page.setViewportSize(viewport);

  const seedPayload: Record<string, unknown> = {
    ...BASE_SEED_DATA,
    ...(options.seedOverrides ?? {}),
  };

  await page.addInitScript((seed: Record<string, unknown>) => {
    try {
      if (!sessionStorage.getItem('__E2E_LEGACY_SEED_APPLIED__')) {
        localStorage.clear();
        for (const [key, value] of Object.entries(seed)) {
          localStorage.setItem(key, JSON.stringify(value));
        }
        sessionStorage.setItem('__E2E_LEGACY_SEED_APPLIED__', '1');
      }
    } catch (e) {
      console.warn('Error in bootAuthenticatedApp addInitScript:', e);
    }
  }, seedPayload);

  const rawHash = options.hashRoute
    ? options.hashRoute.startsWith('#')
      ? options.hashRoute
      : `#/${options.hashRoute.replace(/^\/+/, '')}`
    : '';
  const targetUrl = rawHash ? `/${rawHash}` : '/';

  await page.goto(targetUrl, { waitUntil: 'commit' });
  const shell = page.locator('aside#enterprise-sidebar, main, header');
  await expect(shell.first()).toBeVisible({ timeout: 25000 });
}

export async function navigateToHashRoute(page: Page, routeId: AppRouteId): Promise<void> {
  await page.evaluate((r) => {
    window.location.hash = `#/${r}`;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }, routeId);
  await page.waitForTimeout(350);
}

export { expect };
