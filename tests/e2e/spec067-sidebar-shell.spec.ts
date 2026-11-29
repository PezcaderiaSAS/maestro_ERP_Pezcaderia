import {
  test,
  expect,
  bootAppWithSeed,
  assertNoHorizontalOverflow,
} from './fixtures/spec067Fixtures';

const OPERATIONAL_DOMAINS = [
  'ventas_caja',
  'wms_planta',
  'compras_logistica',
  'clientes_crm',
  'finanzas_personal',
  'control_sistema',
] as const;

test.describe('SPEC-067 TASK-067-52: Sidebar & App Shell (ERP-UX-055..064, 096, 101, 102)', () => {
  test.beforeEach(() => {
    test.setTimeout(90000);
  });

  test('Tier 1 & 3: Desktop >=1024px abre expandido (w-64/256px), colapsa/expande con botón y Ctrl+B mostrando tooltips visibles al hover', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, { viewport: { width: 1366, height: 768 }, hashRoute: '#/dashboard' });

    const sidebar = page.locator('aside#enterprise-sidebar');
    await expect(sidebar).toBeVisible();

    const expandedBox = await sidebar.boundingBox();
    expect(expandedBox).not.toBeNull();
    expect(expandedBox!.width).toBeGreaterThanOrEqual(240);
    expect(expandedBox!.width).toBeLessThanOrEqual(270);
    await expect(sidebar).toHaveClass(/w-64/);

    // Colapso vía botón toggle
    const collapseBtn = page.locator('button[aria-label="Colapsar menú"]');
    await expect(collapseBtn).toBeVisible();
    await collapseBtn.click();

    await expect(sidebar).toHaveClass(/w-16/);
    await expect
      .poll(async () => (await sidebar.boundingBox())?.width ?? 999)
      .toBeLessThanOrEqual(80);

    // En modo rail colapsado debe existir .sidebar-tooltip[role="tooltip"] con opacidad > 0.9 y boundingBox al hover
    const navPos = page.locator('[data-testid="nav-pos"]');
    await expect(navPos).toBeVisible();
    const tooltip = navPos.locator('.sidebar-tooltip[role="tooltip"]');
    await expect(tooltip).toHaveCount(1);
    await navPos.hover();
    await expect(tooltip).toContainText('Punto de Venta (POS)');
    await expect
      .poll(async () =>
        tooltip.evaluate((el) => parseFloat(getComputedStyle(el).opacity || '0'))
      )
      .toBeGreaterThan(0.9);
    const tooltipBox = await tooltip.boundingBox();
    expect(tooltipBox).not.toBeNull();
    expect(tooltipBox!.width).toBeGreaterThan(0);

    // Expansión vía botón toggle
    const expandBtn = page.locator('button[aria-label="Expandir menú"]');
    await expect(expandBtn).toBeVisible();
    await expandBtn.click();
    await expect(sidebar).toHaveClass(/w-64/);

    // Toggle vía atajo de teclado Ctrl+B
    await page.keyboard.press('Control+b');
    await expect(sidebar).toHaveClass(/w-16/);

    await page.keyboard.press('Control+b');
    await expect(sidebar).toHaveClass(/w-64/);

    await assertNoHorizontalOverflow(page);
    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 2 & 3: Acordeón exclusivo de 6 dominios (máx 1 abierto), indentación pl-5 y etiquetas sin truncamiento', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, { viewport: { width: 1366, height: 768 }, hashRoute: '#/dashboard' });

    for (const domainId of OPERATIONAL_DOMAINS) {
      await expect(page.locator(`[data-testid="sidebar-domain-${domainId}"]`)).toBeVisible();
      await expect(
        page.locator(`[data-testid="sidebar-accordion-toggle-${domainId}"]`)
      ).toBeVisible();
    }

    // Al hacer clic secuencial en dominios, solo 1 puede permanecer con aria-expanded="true"
    for (const targetDomain of ['ventas_caja', 'compras_logistica', 'clientes_crm', 'wms_planta']) {
      const toggle = page.locator(`[data-testid="sidebar-accordion-toggle-${targetDomain}"]`);
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');

      const expandedCount = await page
        .locator('button[data-testid^="sidebar-accordion-toggle-"][aria-expanded="true"]')
        .count();
      expect(expandedCount).toBe(1);

      const panel = page.locator(`#sidebar-domain-panel-${targetDomain}`);
      await expect(panel).toHaveClass(/pl-5/);
      await expect(panel).toBeVisible();
    }

    // Etiquetas simplificadas sin truncamiento (...) en Ventas & Caja y Clientes & CRM
    await page.locator('[data-testid="sidebar-accordion-toggle-ventas_caja"]').click();
    for (const testId of ['nav-comandas-kanban', 'nav-ventas-b2b']) {
      const labelSpan = page.locator(`[data-testid="${testId}"] span.truncate`);
      await expect(labelSpan).toBeVisible();
      const notTruncated = await labelSpan.evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1
      );
      expect(notTruncated).toBe(true);
    }
    await expect(page.locator('[data-testid="nav-comandas-kanban"]')).toContainText('Preventas (Kanban)');
    await expect(page.locator('[data-testid="nav-ventas-b2b"]')).toContainText('Ventas B2B');

    await page.locator('[data-testid="sidebar-accordion-toggle-clientes_crm"]').click();
    const portalLabel = page.locator('[data-testid="nav-portal-b2b"] span.truncate');
    await expect(portalLabel).toBeVisible();
    await expect(portalLabel).toContainText('Portal HORECA');
    const portalNotTruncated = await portalLabel.evaluate(
      (el) => el.scrollWidth <= el.clientWidth + 1
    );
    expect(portalNotTruncated).toBe(true);

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 1, 2 & 3: Borde activo #0EA5E9 (4px + fondo translúcido), íconos strokeWidth=1.5, Sticky Footer y scroll interno en 1280x720', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, { viewport: { width: 1280, height: 720 }, hashRoute: '#/dashboard' });

    const navScroll = page.locator('nav[data-testid="sidebar-nav-scroll"]');
    await expect(navScroll).toHaveClass(/overflow-y-auto/);

    const activeBtn = page.locator('[data-testid="nav-dashboard"]');
    await expect(activeBtn).toHaveAttribute('aria-current', 'page');
    await expect(activeBtn).toHaveClass(/border-l-\[#0EA5E9\]/);

    const activeStyles = await activeBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        borderLeftColor: cs.borderLeftColor,
        borderLeftWidth: cs.borderLeftWidth,
        backgroundColor: cs.backgroundColor,
      };
    });
    expect(activeStyles.borderLeftColor).toBe('rgb(14, 165, 233)');
    expect(activeStyles.borderLeftWidth).toBe('4px');
    expect(activeStyles.backgroundColor).toMatch(/^rgba\(/);
    expect(activeStyles.backgroundColor).not.toBe('rgb(14, 165, 233)');

    // Todos los íconos Lucide dentro de botones de navegación tienen strokeWidth=1.5
    const strokeWidths = await page
      .locator('nav[data-testid="sidebar-nav-scroll"] button svg')
      .evaluateAll((svgs) => svgs.map((s) => s.getAttribute('stroke-width')));
    expect(strokeWidths.length).toBeGreaterThan(0);
    for (const sw of strokeWidths) {
      expect(sw).toBe('1.5');
    }

    // Sticky footer anclado dentro del viewport 1280x720 mientras navScroll hace overflow interno
    await page.locator('[data-testid="sidebar-accordion-toggle-compras_logistica"]').click();
    const footer = page.locator('[data-testid="sidebar-footer"]');
    await expect(footer).toBeVisible();
    await expect(footer).toHaveClass(/mt-auto/);
    await expect(page.locator('[data-testid="nav-superadmin"]')).toBeVisible();
    await expect(page.locator('#sidebar-btn-logout')).toBeVisible();

    await expect
      .poll(async () =>
        navScroll.evaluate((el) => el.scrollHeight > el.clientHeight)
      )
      .toBe(true);

    const footerBoxBefore = await footer.boundingBox();
    expect(footerBoxBefore).not.toBeNull();
    expect(footerBoxBefore!.y + footerBoxBefore!.height).toBeLessThanOrEqual(720);

    await navScroll.evaluate((el) => {
      el.scrollTop = 120;
    });
    const scrolledTop = await navScroll.evaluate((el) => el.scrollTop);
    expect(scrolledTop).toBeGreaterThan(0);

    const footerBoxAfter = await footer.boundingBox();
    expect(footerBoxAfter).not.toBeNull();
    expect(footerBoxAfter!.y).toBeCloseTo(footerBoxBefore!.y, 1);
    expect(footerBoxAfter!.y + footerBoxAfter!.height).toBeLessThanOrEqual(720);

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 4: RBAC dinámico rol cajero preserva caja/cartera, oculta nómina/ventas_b2b y fuerza HTTP 403 en URL directa', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      role: 'cajero',
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/dashboard',
    });

    // Permitidos para cajero
    await page.locator('[data-testid="sidebar-accordion-toggle-ventas_caja"]').click();
    await expect(page.locator('[data-testid="nav-caja"]')).toBeVisible();
    await expect(page.locator('[data-testid="nav-ventas-b2b"]')).toHaveCount(0);

    await page.locator('[data-testid="sidebar-accordion-toggle-finanzas_personal"]').click();
    await expect(page.locator('[data-testid="nav-cartera"]')).toBeVisible();
    await expect(page.locator('[data-testid="nav-rrhh"]')).toHaveCount(0);

    // No tiene selector de cambio de tenant de admin
    await expect(page.locator('#sidebar-btn-tenant-selector')).toHaveCount(0);
    await expect(page.locator('[data-testid="sidebar-tenant-badge-readonly"]')).toBeVisible();

    // URLs forzadas no autorizadas deben renderizar vista HTTP 403
    const rbac403 = page.locator('[data-testid="rbac-403-view"]');
    for (const forbiddenRoute of ['#/nomina', '#/finanzas/nomina', '#/ventas_b2b', '#/compras_muelle']) {
      await page.evaluate((route) => {
        window.location.hash = route;
      }, forbiddenRoute);
      await expect(rbac403).toBeVisible({ timeout: 5000 });
      await expect(rbac403).toContainText('HTTP 403');
    }

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 3 & 4: Selector de Tenant sin GOD_MODE/sparkles y redirección limpia a dashboard desde #/compras_muelle al conmutar tenant-01 -> tenant-03', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      role: 'admin',
      tenantId: 'tenant-01',
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/compras_muelle',
    });

    await expect(page.locator('[data-testid="purchases-receiving-view"]')).toBeVisible();

    const tenantBtn = page.locator('#sidebar-btn-tenant-selector');
    await expect(tenantBtn).toBeVisible();
    await tenantBtn.click();

    const popover = page.locator('[data-testid="tenant-dropdown-popover"]');
    await expect(popover).toBeVisible();

    // Cero trazas de GOD_MODE ni íconos sparkles decorativos
    const popoverText = await popover.innerText();
    expect(popoverText.toUpperCase()).not.toContain('GOD_MODE');
    expect(popoverText.toUpperCase()).not.toContain('GOD MODE');
    await expect(popover.locator('.lucide-sparkles')).toHaveCount(0);

    // Conmutar a Ferretería Josase (tenant-03), que oculta compras_muelle -> redirige a dashboard
    await page.locator('[data-testid="popover-tenant-btn-tenant-03"]').click();
    await expect(page.locator('[data-testid="topbar-breadcrumb-current"]')).toContainText(
      /Panel de Control|Dashboard/i,
      { timeout: 10000 }
    );
    await expect(page.locator('[data-testid="nav-dashboard"]')).toHaveAttribute(
      'aria-current',
      'page'
    );
    await expect(tenantBtn).toContainText(/Ferretería Josase/i);

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 1 & 2: Breadcrumb Compras & Logística sin truncamiento y ausencia de botones POS en rutas logísticas vs presencia en #/dashboard', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      role: 'admin',
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/dashboard',
    });

    // En #/dashboard SÍ deben estar los botones POS del topbar
    await expect(page.locator('#topbar-btn-comandas-kanban')).toBeVisible();
    await expect(page.locator('#topbar-btn-facturar-pos')).toBeVisible();

    const logisticsChecks = [
      { route: '#/alistamiento', expectedDomain: 'Compras & Logística' },
      { route: '#/despachos', expectedDomain: 'Compras & Logística' },
      { route: '#/compras_muelle', expectedDomain: 'Compras & Logística' },
      { route: '#/compras', expectedDomain: 'Compras & Logística' },
      { route: '#/metricas_otif', expectedDomain: 'Compras & Logística' },
      { route: '#/inventario', expectedDomain: 'Operaciones & WMS' },
    ];
    for (const check of logisticsChecks) {
      await page.evaluate((r) => {
        window.location.hash = r;
      }, check.route);

      const domainCrumb = page.locator('[data-testid="topbar-breadcrumb-domain"]');
      await expect(domainCrumb).toBeVisible();
      await expect(domainCrumb).toHaveText(check.expectedDomain);
      const notTruncated = await domainCrumb.evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1
      );
      expect(notTruncated).toBe(true);

      await expect(page.locator('#topbar-btn-comandas-kanban')).toHaveCount(0);
      await expect(page.locator('#topbar-btn-facturar-pos')).toHaveCount(0);
    }

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 2: Navegación por teclado (Tab, Space, ArrowDown, ArrowUp, Home, End, Enter) y atributos ARIA', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      role: 'admin',
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/dashboard',
    });

    // Enfocar el primer toggle de dominio y verificar Space/Enter
    const firstAccordionToggle = page.locator(
      '[data-testid="sidebar-accordion-toggle-ventas_caja"]'
    );
    await firstAccordionToggle.focus();
    await expect(firstAccordionToggle).toBeFocused();

    // Presionar Space abre el acordeón de Ventas & Caja y actualiza aria-expanded
    await page.keyboard.press('Space');
    await expect(firstAccordionToggle).toHaveAttribute('aria-expanded', 'true');

    // Space nuevamente lo colapsa y Enter lo vuelve a expandir
    await page.keyboard.press('Space');
    await expect(firstAccordionToggle).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(firstAccordionToggle).toHaveAttribute('aria-expanded', 'true');

    // ArrowDown debe mover el foco al primer ítem visible dentro de Ventas & Caja (nav-pos)
    await page.keyboard.press('ArrowDown');
    const navPos = page.locator('[data-testid="nav-pos"]');
    await expect(navPos).toBeFocused();

    // End debe mover el foco exactamente al último botón visible del nav (sidebar-accordion-toggle-control_sistema)
    await page.keyboard.press('End');
    await expect(
      page.locator('[data-testid="sidebar-accordion-toggle-control_sistema"]')
    ).toBeFocused();

    // Home regresa al primer botón visible del nav
    await page.keyboard.press('Home');
    await expect(firstAccordionToggle).toBeFocused();

    // Tab avanza secuencialmente sin quedar atrapado
    await page.keyboard.press('Tab');
    const activeAfterTab = await page.evaluate(() => document.activeElement?.tagName);
    expect(activeAfterTab).toBe('BUTTON');

    // ArrowUp desde segundo botón regresa al toggle
    await page.keyboard.press('ArrowUp');
    await expect(firstAccordionToggle).toBeFocused();

    // Verificar aria-current="page" en vista activa y activación vía Enter en nav-ventas-b2b
    await page.locator('[data-testid="nav-ventas-b2b"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="nav-ventas-b2b"]')).toHaveAttribute(
      'aria-current',
      'page'
    );

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 1 & 4 (Móvil 375x812): Drawer off-canvas cerrado inicialmente, apertura vía botón hamburguesa con backdrop, cierre en backdrop y 0 overflow', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      role: 'admin',
      viewport: { width: 375, height: 812 },
      hashRoute: '#/dashboard',
    });

    const sidebar = page.locator('aside#enterprise-sidebar');
    const backdrop = page.locator('#sidebar-backdrop');
    const menuToggleBtn = page.locator('button[aria-label="Menú de Navegación"]');

    // Cerrado off-canvas inicialmente en móvil
    await expect(sidebar).toHaveClass(/-translate-x-full/);
    await expect
      .poll(async () => (await sidebar.boundingBox())?.x ?? 0)
      .toBeLessThan(0);
    await expect(backdrop).toHaveClass(/opacity-0/);
    await assertNoHorizontalOverflow(page, 2);

    // Abrir drawer móvil con botón hamburguesa
    await expect(menuToggleBtn).toBeVisible();
    await menuToggleBtn.click();

    await expect(backdrop).toHaveClass(/opacity-100/);
    await expect(sidebar).toHaveClass(/translate-x-0/);
    await expect
      .poll(async () => (await sidebar.boundingBox())?.x ?? -100)
      .toBeGreaterThanOrEqual(0);
    await assertNoHorizontalOverflow(page, 2);

    // Cerrar tocando el backdrop
    await backdrop.click({ position: { x: 340, y: 400 } });
    await expect(sidebar).toHaveClass(/-translate-x-full/);
    await expect(backdrop).toHaveClass(/opacity-0/);
    await assertNoHorizontalOverflow(page, 2);

    expect(consoleErrorMonitor).toEqual([]);
  });
});
