import { test as base, expect, Page } from '@playwright/test';
import { SEED_DATA as POS_SEED_DATA } from '../../../src/dev/seeds/seedPOS';
import { SEED_DATA as CASH_SEED_DATA } from '../../../src/dev/seeds/seedCash';
import { INITIAL_PRODUCTS } from '../../../src/data/appSeedData';

export interface Spec067Fixtures {
  consoleErrorMonitor: string[];
}

export interface Spec067BootOptions {
  role?: string;
  userId?: string;
  userName?: string;
  tenantId?: string;
  tenantName?: string;
  tenantNit?: string;
  rubro?: string;
  viewport?: { width: number; height: number };
  hashRoute?: string;
  seedOverrides?: Record<string, unknown>;
}

export const SPEC067_CLIENTS = [
  {
    id: 'cli-b2b-restaurante',
    tipoIdentificacion: 'NIT',
    identificacion: '900111222-1',
    nombre: 'Restaurante Mar Azul',
    telefono: '3001112233',
    email: 'compras@marazul.co',
    direccion: 'Cra 15 # 88-12',
    ciudad: 'Bogotá',
    tipoPrecio: 'RESTAURANTE',
    cupoCredito: 15000000,
    cupoCreditoUsado: 2000000,
    plazoPagoDias: 15,
    encargadoCompras: '',
    activo: true,
    tenantId: 'tenant-01',
  },
  {
    id: 'cli-b2b-mayorista',
    tipoIdentificacion: 'NIT',
    identificacion: '900333444-2',
    nombre: 'Distribuidora Costa Norte',
    telefono: '3014445566',
    email: 'gerencia@costanorte.co',
    direccion: 'Av 68 # 22-45',
    ciudad: 'Bogotá',
    tipoPrecio: 'MAYORISTA',
    cupoCredito: 30000000,
    cupoCreditoUsado: 0,
    plazoPagoDias: 30,
    encargadoCompras: '',
    activo: true,
    tenantId: 'tenant-01',
  },
  {
    id: 'cli-b2b-pos',
    tipoIdentificacion: 'CC',
    identificacion: '79888999',
    nombre: 'Cliente Mostrador Especial',
    telefono: '3129998877',
    email: 'mostrador@ejemplo.co',
    direccion: 'Calle 45 # 10-20',
    ciudad: 'Bogotá',
    tipoPrecio: 'POS',
    cupoCredito: 5000000,
    cupoCreditoUsado: 0,
    plazoPagoDias: 0,
    encargadoCompras: '',
    activo: true,
    tenantId: 'tenant-01',
  },
];

export const SPEC067_DEFAULT_STOCK_PRINCIPAL: Record<string, number> = {
  'PES-ENT-001': 500,
  'FIL-LIM-002': 300,
  'CAM-TIG-003': 250,
  'LAN-COL-004': 120,
  'SAL-NOR-005': 400,
  'ROB-ENT-006': 350,
  'PUL-LIM-007': 180,
  'CAL-TBO-008': 220,
  'BAT-DET-016': 200,
  'ENS-MED-017': 150,
  'CAM-CRU-41-50-500G': 240,
};

/**
 * Genera el catálogo base (19 INITIAL_PRODUCTS) más N SKUs sintéticos de pescadería
 * para probar virtualización >5.000 SKUs sin activar el truncamiento de 50 ítems en useDataBootstrapper.
 */
export function buildLargeSeafoodCatalog(extraCount = 5500): any[] {
  const baseCatalog = INITIAL_PRODUCTS.map((p) => ({
    ...p,
    tenantId: 'tenant-01',
  }));

  const synthetic: any[] = [];
  for (let i = 1; i <= extraCount; i++) {
    const num = String(i).padStart(4, '0');
    synthetic.push({
      id: `p-virt-${num}`,
      sku: `VIRT-SEA-${num}`,
      nombre: `Filete Marino Virtual #${num}`,
      categoria: i % 2 === 0 ? 'PESCADOS' : 'MARISCOS',
      unidadMedida: 'kg',
      precio_compra: 15000 + (i % 20) * 500,
      buffer_seguridad: 10,
      precio_venta_pos: 28000 + (i % 20) * 500,
      precio_venta_restaurante: 24000 + (i % 20) * 500,
      precio_venta_mayorista: 21000 + (i % 20) * 500,
      iva: 0,
      ivaIncluido: true,
      activo: true,
      tenantId: 'tenant-01',
      metadata: {
        categoria_descriptiva: i % 2 === 0 ? 'Pescado Blanco' : 'Camarones',
      },
    });
  }

  return [...baseCatalog, ...synthetic];
}

export function buildBaseSpec067Seed(options: Spec067BootOptions = {}): Record<string, unknown> {
  const role = options.role ?? 'admin';
  const tenantId = options.tenantId ?? 'tenant-01';
  const tenantName =
    options.tenantName ??
    (tenantId === 'tenant-03' ? 'Ferretería Josase S.A.S.' : 'La Pezcadería S.A.S.');
  const tenantNit =
    options.tenantNit ?? (tenantId === 'tenant-03' ? '900.777.888-9' : '901.246.730');

  const userId = options.userId ?? `usr-${role}-01`;
  const userName = options.userName ?? (role === 'cajero' ? 'Cajero Turno 1' : 'Don Fernando');

  const activeTenant: Record<string, unknown> = {
    id: tenantId,
    razonSocial: tenantName,
    nit: tenantNit,
    ciudad: 'Bogotá',
    activo: true,
  };
  if (options.rubro) {
    activeTenant.rubro = options.rubro;
  }

  const baseSeed: Record<string, unknown> = {
    ...POS_SEED_DATA,
    ...CASH_SEED_DATA,
    pezcaderia_auth_session: {
      status: 'authenticated',
      currentUser: {
        id: userId,
        email: `${role}@pezcaderia.com`,
        nombre: userName,
        rol: role,
        activo: true,
        authProvider: 'mock',
        tenantId,
      },
      activeTenant,
    },
    erp_habeas_data_consent: {
      timestamp: new Date().toISOString(),
      regulation: 'Ley 1581 de 2012 (Colombia) / RGPD',
      version: '1.0.0-enterprise',
      status: 'ACEPTADO',
    },
    pezcaderia_role: role === 'cajero' ? 'vendedor' : role,
    pezcaderia_currentUser: {
      id: userId,
      empleadoId: userId,
      nombre: userName,
      rol: role,
      activo: true,
    },
    pezcaderia_bodegas: [{ id: '1', nombre: 'Bodega Principal', activa: true }],
    pezcaderia_products_catalog: INITIAL_PRODUCTS.map((p) => ({
      ...p,
      tenantId: 'tenant-01',
    })),
    pezcaderia_product_pricings: [],
    pezcaderia_stock: {
      'Bodega Principal': { ...SPEC067_DEFAULT_STOCK_PRINCIPAL },
    },
    pezcaderia_stock_reserved: {},
    pezcaderia_clientes: SPEC067_CLIENTS,
    pezcaderia_proveedores: [
      {
        id: 'prov-1',
        nombre: 'Distribuidores del Pacífico',
        nit: '900111222-1',
        tipoIdentificacion: 'NIT',
        direccion: 'Calle 15 # 4-20',
        telefono: '3101234567',
        email: 'contacto@distripacifico.com',
        ciudad: 'Buenaventura',
        contactoCompras: 'Carlos Mendoza',
        plazoPagoDias: 30,
        activo: true,
      },
    ],
    pezcaderia_empleados: [],
    pezcaderia_pos_drafts_v1: [],
    pezcaderia_quotations: [],
    pezcaderia_ventas: [],
    pezcaderia_delivery_route_manifests: [],
    pezcaderia_dock_purchases: [],
  };

  return {
    ...baseSeed,
    ...(options.seedOverrides ?? {}),
  };
}

/**
 * Inicializa la app SPA con semilla determinista aplicada antes del montaje de React.
 * Usa sessionStorage para aplicar la semilla solo en la carga inicial del contexto de página,
 * permitiendo que cambios en vivo (nuevo proveedor, cambio de tenant, cancelación) persistan.
 */
export async function bootAppWithSeed(
  page: Page,
  options: Spec067BootOptions = {}
): Promise<void> {
  const seed = buildBaseSpec067Seed(options);
  const viewport = options.viewport ?? { width: 1366, height: 768 };

  await page.setViewportSize(viewport);

  await page.addInitScript((seedPayload: Record<string, unknown>) => {
    try {
      if (!sessionStorage.getItem('__SPEC067_INIT_APPLIED__')) {
        localStorage.clear();
        for (const [key, value] of Object.entries(seedPayload)) {
          localStorage.setItem(key, JSON.stringify(value));
        }
        sessionStorage.setItem('__SPEC067_INIT_APPLIED__', '1');
      }
    } catch (err) {
      console.warn('Error in spec067 addInitScript:', err);
    }
  }, seed);

  const rawHash = options.hashRoute
    ? options.hashRoute.startsWith('#')
      ? options.hashRoute
      : `#/${options.hashRoute.replace(/^\/+/, '')}`
    : '';
  const targetUrl = rawHash ? `/${rawHash}` : '/';

  await page.goto(targetUrl, { waitUntil: 'commit' });

  const shell = page.locator('main, header, aside, #enterprise-sidebar, [data-testid="rbac-403-view"]');
  await expect(shell.first()).toBeVisible({ timeout: 75000 });
}

/**
 * Verifica que no haya desbordamiento horizontal en el viewport actual.
 */
export async function assertNoHorizontalOverflow(
  page: Page,
  tolerance = 2
): Promise<{ scrollWidth: number; clientWidth: number }> {
  const metrics = await page.evaluate(() => {
    const docEl = document.documentElement;
    const body = document.body;
    return {
      scrollWidth: Math.max(docEl.scrollWidth, body.scrollWidth),
      clientWidth: Math.max(docEl.clientWidth, body.clientWidth),
    };
  });

  expect(
    metrics.scrollWidth,
    `Desbordamiento horizontal: scrollWidth (${metrics.scrollWidth}px) > clientWidth (${metrics.clientWidth}px) + ${tolerance}px`
  ).toBeLessThanOrEqual(metrics.clientWidth + tolerance);

  return metrics;
}

export const test = base.extend<Spec067Fixtures>({
  consoleErrorMonitor: async ({ page }, use) => {
    const errors: string[] = [];
    const isAllowedExternalResourceError = (textOrUrl: string): boolean => {
      const lower = textOrUrl.toLowerCase();
      return (
        lower.includes('sentry') ||
        lower.includes('logrocket') ||
        lower.includes('favicon.ico') ||
        lower.includes('fonts.googleapis.com') ||
        lower.includes('fonts.gstatic.com') ||
        lower.includes('supabase.co')
      );
    };

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (isAllowedExternalResourceError(text)) {
          return;
        }
        const locUrl = msg.location()?.url || '';
        if (
          text.includes('Failed to load resource') &&
          locUrl &&
          isAllowedExternalResourceError(locUrl)
        ) {
          return;
        }
        errors.push(`console.error: ${text}${locUrl ? ` (${locUrl})` : ''}`);
      }
    });

    page.on('response', (response) => {
      const status = response.status();
      const url = response.url();
      if (
        status >= 400 &&
        url.startsWith('http://localhost:3000') &&
        !isAllowedExternalResourceError(url)
      ) {
        errors.push(`http.${status}: ${url}`);
      }
    });

    page.on('pageerror', (err) => {
      const msg = err.message || String(err);
      if (!isAllowedExternalResourceError(msg)) {
        errors.push(`pageerror: ${msg}`);
      }
    });

    await use(errors);
  },
});

export { expect };
