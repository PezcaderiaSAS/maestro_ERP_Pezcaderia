import {
  test,
  expect,
  bootAppWithSeed,
  assertNoHorizontalOverflow,
} from './fixtures/spec067Fixtures';

test.describe('SPEC-067 TASK-067-55: Alistamiento & Despachos (ERP-UX-101..105)', () => {
  test.beforeEach(() => {
    test.setTimeout(90000);
  });

  test('Tier 1, 2 & 3 (Desktop 1366x768): Breadcrumb Compras & Logística, 0 botones POS, badges neutros Slate 600 (incl. tabs activas en 0), EmptyState (h3/p/opacity 0.5) y jerarquía cabecera', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/alistamiento',
      seedOverrides: {
        pezcaderia_ventas: [],
        pezcaderia_quotations: [],
        pezcaderia_delivery_route_manifests: [],
      },
    });

    // 1. Verificar #/alistamiento: breadcrumb, 0 botones POS y EmptyState reutilizable
    await expect(page.locator('[data-testid="topbar-breadcrumb-domain"]')).toHaveText(
      'Compras & Logística'
    );
    await expect(page.locator('#topbar-btn-comandas-kanban')).toHaveCount(0);
    await expect(page.locator('#topbar-btn-facturar-pos')).toHaveCount(0);

    const alistamientoEmpty = page.locator('[data-testid="alistamiento-empty-state"]');
    await expect(alistamientoEmpty).toBeVisible();
    await expect(alistamientoEmpty.locator('h3')).toBeVisible();
    await expect(alistamientoEmpty.locator('h3')).toHaveText(/\S+/);
    await expect(alistamientoEmpty.locator('p')).toBeVisible();
    await expect(alistamientoEmpty.locator('p')).toHaveText(/\S+/);

    const alistIconWrapper = page.locator('[data-testid="alistamiento-empty-state-icon"]');
    await expect(alistIconWrapper).toHaveClass(/opacity-50/);
    expect(await alistIconWrapper.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.5');
    await expect(alistIconWrapper.locator('svg')).toHaveCount(1);

    const verDespachosBtn = page.locator('[data-testid="alistamiento-empty-dispatches-btn"]');
    await expect(verDespachosBtn).toBeVisible();
    const verDespachosBox = await verDespachosBtn.boundingBox();
    expect(verDespachosBox!.height).toBeGreaterThanOrEqual(44);

    // Clic funcional en CTA "Ver Despachos" navega a #/despachos
    await verDespachosBtn.click();
    await expect(page.locator('[data-testid="dispatch-btn-driver-pwa"]')).toBeVisible({
      timeout: 5000,
    });

    // 2. Verificar #/despachos: breadcrumb y 0 botones POS
    await expect(page.locator('[data-testid="topbar-breadcrumb-domain"]')).toHaveText(
      'Compras & Logística'
    );
    await expect(page.locator('#topbar-btn-comandas-kanban')).toHaveCount(0);
    await expect(page.locator('#topbar-btn-facturar-pos')).toHaveCount(0);

    // 3. Jerarquía visual botones cabecera Despachos (altura >= 44px, PWA transparente, Nueva Ruta sólida sin bg-gradient-)
    const driverPwaBtn = page.locator('[data-testid="dispatch-btn-driver-pwa"]');
    await expect(driverPwaBtn).toHaveClass(/border-slate-600/);
    await expect(driverPwaBtn).toHaveClass(/bg-transparent/);
    expect((await driverPwaBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await driverPwaBtn.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgba(0, 0, 0, 0)'
    );
    await expect(driverPwaBtn.locator('svg')).toHaveCount(1);

    const newRouteBtn = page.locator('[data-testid="dispatch-btn-new-route"]');
    await expect(newRouteBtn).toHaveClass(/bg-sky-500/);
    await expect(newRouteBtn).not.toHaveClass(/bg-gradient-/);
    expect((await newRouteBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // 4. Badges en '0' en gris neutro Slate 600 (bg-slate-600)
    for (const tabKey of ['PEDIDOS_LISTOS', 'RUTAS_ACTIVAS', 'RUTAS_LIQUIDADAS']) {
      const badge = page.locator(`[data-testid="dispatch-tab-badge-${tabKey}"]`);
      await expect(badge).toHaveText('0');
      await expect(badge).toHaveClass(/bg-slate-600/);
      await expect(badge).not.toHaveClass(/bg-indigo-500/);
    }

    // 5. EmptyState en Tab 1 (PEDIDOS_LISTOS) + navegación CTA "Ver Rutas en Curso"
    const emptyTab1 = page.locator('[data-testid="dispatch-empty-pedidos-listos"]');
    await expect(emptyTab1).toBeVisible();
    await expect(emptyTab1.locator('h3')).toBeVisible();
    await expect(emptyTab1.locator('h3')).toHaveText(/\S+/);
    await expect(emptyTab1.locator('p')).toBeVisible();
    await expect(emptyTab1.locator('p')).toHaveText(/\S+/);
    const emptyTab1Icon = page.locator('[data-testid="dispatch-empty-pedidos-listos-icon"]');
    await expect(emptyTab1Icon).toHaveClass(/opacity-50/);
    expect(await emptyTab1Icon.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.5');
    await expect(emptyTab1Icon.locator('svg')).toHaveCount(1);

    const pickingCta = page.locator('[data-testid="dispatch-empty-picking-btn"]');
    expect((await pickingCta.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // Usar CTA secundario "Ver Rutas en Curso" para ir a Tab 2 y confirmar badge activo sigue en bg-slate-600
    await page.locator('[data-testid="dispatch-empty-active-routes-btn"]').click();
    const activeBadgeTab2 = page.locator('[data-testid="dispatch-tab-badge-RUTAS_ACTIVAS"]');
    await expect(activeBadgeTab2).toHaveText('0');
    await expect(activeBadgeTab2).toHaveClass(/bg-slate-600/);
    await expect(activeBadgeTab2).not.toHaveClass(/bg-sky-500/);

    // 6. EmptyState en Tab 2 (RUTAS_ACTIVAS)
    const emptyTab2 = page.locator('[data-testid="dispatch-empty-rutas-activas"]');
    await expect(emptyTab2).toBeVisible();
    await expect(emptyTab2.locator('h3')).toBeVisible();
    await expect(emptyTab2.locator('h3')).toHaveText(/\S+/);
    await expect(emptyTab2.locator('p')).toBeVisible();
    await expect(emptyTab2.locator('p')).toHaveText(/\S+/);
    const emptyTab2Icon = page.locator('[data-testid="dispatch-empty-rutas-activas-icon"]');
    await expect(emptyTab2Icon).toHaveClass(/opacity-50/);
    expect(await emptyTab2Icon.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.5');
    await expect(emptyTab2Icon.locator('svg')).toHaveCount(1);
    expect(
      (await page.locator('[data-testid="dispatch-empty-new-route-btn"]').boundingBox())!.height
    ).toBeGreaterThanOrEqual(44);

    // 7. EmptyState en Tab 3 (RUTAS_LIQUIDADAS) y confirmar badge activo en 0 sigue en bg-slate-600
    await page.locator('button:has-text("Rutas Liquidadas")').click();
    const activeBadgeTab3 = page.locator('[data-testid="dispatch-tab-badge-RUTAS_LIQUIDADAS"]');
    await expect(activeBadgeTab3).toHaveText('0');
    await expect(activeBadgeTab3).toHaveClass(/bg-slate-600/);
    await expect(activeBadgeTab3).not.toHaveClass(/bg-sky-500/);

    const emptyTab3 = page.locator('[data-testid="dispatch-empty-rutas-liquidadas"]');
    await expect(emptyTab3).toBeVisible();
    await expect(emptyTab3.locator('h3')).toBeVisible();
    await expect(emptyTab3.locator('h3')).toHaveText(/\S+/);
    await expect(emptyTab3.locator('p')).toBeVisible();
    await expect(emptyTab3.locator('p')).toHaveText(/\S+/);
    const emptyTab3Icon = page.locator('[data-testid="dispatch-empty-rutas-liquidadas-icon"]');
    await expect(emptyTab3Icon).toHaveClass(/opacity-50/);
    expect(await emptyTab3Icon.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.5');
    await expect(emptyTab3Icon.locator('svg')).toHaveCount(1);
    expect(
      (await page.locator('[data-testid="dispatch-empty-view-active-btn"]').boundingBox())!.height
    ).toBeGreaterThanOrEqual(44);

    // 8. EmptyState en Tab 4 (GOBERNANZA_OTIF)
    await page.locator('button:has-text("Gobernanza & OTIF")').click();
    const emptyTab4 = page.locator('[data-testid="otif-empty-state"]');
    await expect(emptyTab4).toBeVisible();
    await expect(emptyTab4.locator('h3')).toBeVisible();
    await expect(emptyTab4.locator('h3')).toHaveText(/\S+/);
    await expect(emptyTab4.locator('p')).toBeVisible();
    await expect(emptyTab4.locator('p')).toHaveText(/\S+/);
    const emptyTab4Icon = page.locator('[data-testid="otif-empty-state-icon"]');
    await expect(emptyTab4Icon).toHaveClass(/opacity-50/);
    expect(await emptyTab4Icon.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.5');
    await expect(emptyTab4Icon.locator('svg')).toHaveCount(1);
    const clearFiltersBtn = page.locator('[data-testid="otif-empty-clear-filters-btn"]');
    expect((await clearFiltersBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await clearFiltersBtn.click();

    // 9. Probar CTA "Ir a Alistamiento" desde Tab 1
    await page.locator('button:has-text("Pedidos Listos")').click();
    await page.locator('[data-testid="dispatch-empty-picking-btn"]').click();
    await expect(page.locator('[data-testid="alistamiento-empty-state"]')).toBeVisible({
      timeout: 5000,
    });

    await assertNoHorizontalOverflow(page);
    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 3 & 4 (Datos Positivos count > 0): Badges activos bg-sky-500, ocultamiento EmptyState, render de tarjetas y badge Sidebar activeRoutesCount=1', async ({
    page,
    consoleErrorMonitor,
  }) => {
    const listoOrder = {
      id: 'ped-listo-e2e-01',
      numeroPedido: 'PED-E2E-LISTO-01',
      fecha: new Date().toISOString(),
      fechaEntrega: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      jornada: 'MANANA',
      origen: 'VISITA',
      clienteId: 'cli-b2b-restaurante',
      bodegaId: '1',
      formaPago: 'CREDITO',
      tipoEntrega: 'EN_RUTA',
      estado: 'LISTO',
      lineas: [
        {
          productoId: 'p-1',
          sku: 'PES-ENT-001',
          nombre: 'Pargo Rojo Entero',
          cantidadSolicitada: 5,
          cantidadAlistada: 5,
          cantidadDespachada: 0,
          estadoLinea: 'ALISTADO',
          precioPactado: 25000,
          totalLinea: 125000,
        },
      ],
      subtotal: 125000,
      totalFinal: 125000,
      subtotalNeto: 125000,
    };

    const planificadaManifest = {
      id: 'man-e2e-01',
      numeroManifiesto: 'MAN-E2E-001',
      conductorId: 'cond-e2e-01',
      conductorNombre: 'Luis Conductor E2E',
      vehiculoPlaca: 'ABC-123',
      zonaRuta: 'Zona Norte Bogotá',
      estado: 'PLANIFICADA',
      totalPedidos: 1,
      totalPesoKg: 10,
      totalFacturadoEsperado: 250000,
      totalRecaudadoEfectivo: 0,
      totalRecaudadoDigital: 0,
      totalCreditoFirmado: 0,
      totalDevolucionesMonto: 0,
      totalGastosRuta: 0,
      efectivoNetoEntregado: 0,
      diferenciaCuadre: 0,
      pedidos: [
        {
          id: 'di-e2e-01',
          pedidoId: 'ped-otro-en-ruta-99',
          numeroPedido: 'PED-E2E-RUTA-99',
          clienteId: 'cli-b2b-mayorista',
          clienteNombre: 'Distribuidora Costa Norte',
          clienteDireccion: 'Av 68 # 22-45',
          montoPedidoOriginal: 250000,
          montoCobradoFinal: 0,
          formaPago: 'CREDITO_B2B',
          montoEfectivo: 0,
          montoDigital: 0,
          estadoEntrega: 'PENDIENTE',
        },
      ],
      gastos: [],
      devolucionesGlobales: [],
      creadoEn: new Date().toISOString(),
    };

    await bootAppWithSeed(page, {
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/despachos',
      seedOverrides: {
        pezcaderia_ventas: [listoOrder],
        pezcaderia_quotations: [],
        pezcaderia_delivery_route_manifests: [planificadaManifest],
      },
    });

    // Badges con count > 0: PEDIDOS_LISTOS activo = '1' (bg-sky-500), RUTAS_ACTIVAS = '1'
    const badgeListos = page.locator('[data-testid="dispatch-tab-badge-PEDIDOS_LISTOS"]');
    const badgeActivas = page.locator('[data-testid="dispatch-tab-badge-RUTAS_ACTIVAS"]');
    await expect(badgeListos).toHaveText('1');
    await expect(badgeListos).toHaveClass(/bg-sky-500/);
    await expect(badgeActivas).toHaveText('1');

    // EmptyState oculto y tarjeta de pedido LISTO renderizada
    await expect(page.locator('[data-testid="dispatch-empty-pedidos-listos"]')).toHaveCount(0);
    await expect(page.locator('main')).toContainText('#PED-E2E-LISTO-01');
    await expect(page.locator('main')).toContainText('Restaurante Mar Azul');

    // Cambiar a Tab 2 (Rutas en Curso): EmptyState oculto, badge activo bg-sky-500 y manifiesto renderizado
    await page.locator('button').filter({ hasText: /^Rutas en Curso/ }).click();
    await expect(badgeActivas).toHaveClass(/bg-sky-500/);
    await expect(page.locator('[data-testid="dispatch-empty-rutas-activas"]')).toHaveCount(0);
    await expect(page.locator('main')).toContainText('MAN-E2E-001');
    await expect(page.locator('main')).toContainText('Luis Conductor E2E');

    // Verificar badge activeRoutesCount === '1' en Sidebar (nav-despachos)
    const navDespachos = page.locator('[data-testid="nav-despachos"]');
    await expect(navDespachos).toBeVisible();
    await expect(navDespachos).toContainText('1');

    await assertNoHorizontalOverflow(page);
    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 1 & 4 (Móvil 375x812): Cero desbordamiento horizontal, 0 botones POS y EmptyStates legibles en Alistamiento y todas las tabs de Despachos', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      viewport: { width: 375, height: 812 },
      hashRoute: '#/alistamiento',
      seedOverrides: {
        pezcaderia_ventas: [],
        pezcaderia_quotations: [],
        pezcaderia_delivery_route_manifests: [],
      },
    });

    await expect(page.locator('[data-testid="alistamiento-empty-state"]')).toBeVisible();
    await expect(page.locator('#topbar-btn-comandas-kanban')).toHaveCount(0);
    await expect(page.locator('#topbar-btn-facturar-pos')).toHaveCount(0);
    await assertNoHorizontalOverflow(page, 2);

    // Navegar a #/despachos en móvil 375x812 y verificar las 4 pestañas sin overflow
    await page.evaluate(() => {
      window.location.hash = '#/despachos';
    });
    await expect(page.locator('[data-testid="dispatch-btn-driver-pwa"]')).toBeVisible({
      timeout: 5000,
    });
    await expect(page.locator('#topbar-btn-comandas-kanban')).toHaveCount(0);
    await expect(page.locator('#topbar-btn-facturar-pos')).toHaveCount(0);
    await expect(page.locator('[data-testid="dispatch-empty-pedidos-listos"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);

    await page.locator('button').filter({ hasText: /^Rutas en Curso/ }).click();
    await expect(page.locator('[data-testid="dispatch-empty-rutas-activas"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);

    await page.locator('button:has-text("Rutas Liquidadas")').click();
    await expect(page.locator('[data-testid="dispatch-empty-rutas-liquidadas"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);

    await page.locator('button:has-text("Gobernanza & OTIF")').click();
    await expect(page.locator('[data-testid="otif-empty-state"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);

    expect(consoleErrorMonitor).toEqual([]);
  });
});
