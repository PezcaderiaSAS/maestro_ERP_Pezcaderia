import {
  test,
  expect,
  bootAppWithSeed,
  buildLargeSeafoodCatalog,
  assertNoHorizontalOverflow,
  SPEC067_CLIENTS,
} from './fixtures/spec067Fixtures';
import { INITIAL_PRODUCTS } from '../../src/data/appSeedData';

test.describe('SPEC-067 TASK-067-53: Ventas B2B & Bloqueos de Navegación (ERP-UX-065..091)', () => {
  test.beforeEach(() => {
    test.setTimeout(90000);
  });

  test('Tier 4: Aislamiento multi-tenant cero fuga Ferretería / Josase en Pezcadería (#/ventas_b2b y todas las pestañas de #/precios)', async ({
    page,
    consoleErrorMonitor,
  }) => {
    const poisonedProducts = [
      ...INITIAL_PRODUCTS.map((p) => ({ ...p, tenantId: 'tenant-01' })),
      {
        id: 'prod-josase-taladro-99',
        sku: 'HERR-TALADRO-750W',
        nombre: 'Taladro Percutor Josase 750W',
        categoria: 'HERRAMIENTAS',
        unidadMedida: 'und',
        precio_compra: 120000,
        precio_venta_pos: 195000,
        precio_venta_restaurante: 185000,
        precio_venta_mayorista: 175000,
        activo: true,
        tenantId: 'tenant-03',
        metadata: { rubro: 'ferreteria', fuente: 'siigo_josase' },
      },
      {
        id: 'prod-josase-cemento-01',
        sku: 'CEMENTO-ARGOS-50K',
        nombre: 'Cemento Gris Argos 50kg',
        categoria: 'MATERIALES',
        unidadMedida: 'und',
        precio_compra: 24000,
        precio_venta_pos: 32000,
        precio_venta_restaurante: 31000,
        precio_venta_mayorista: 30000,
        activo: true,
        metadata: { rubro: 'ferreteria', tenantId: 'tenant-03' },
      },
    ];

    const poisonedClients = [
      ...SPEC067_CLIENTS,
      {
        id: 'cli-josase-constructora',
        tipoIdentificacion: 'NIT',
        identificacion: '900999888-1',
        nombre: 'Constructora Ferretería Oriente',
        telefono: '3000000000',
        email: 'obra@josase.co',
        direccion: 'Obra Norte',
        ciudad: 'Bucaramanga',
        tipoPrecio: 'MAYORISTA',
        cupoCredito: 10000000,
        cupoCreditoUsado: 0,
        plazoPagoDias: 30,
        encargadoCompras: '',
        activo: true,
        tenantId: 'tenant-03',
        metadata: { rubro: 'ferreteria' },
      },
    ];

    await bootAppWithSeed(page, {
      tenantId: 'tenant-01',
      hashRoute: '#/ventas_b2b',
      seedOverrides: {
        pezcaderia_products_catalog: poisonedProducts,
        pezcaderia_product_pricings: [],
        pezcaderia_clientes: poisonedClients,
      },
    });

    // Paso 1: Ningún cliente Josase / Ferretería debe aparecer
    await expect(page.locator('[data-testid="b2b-client-card-cli-josase-constructora"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="b2b-client-card-cli-b2b-restaurante"]')).toBeVisible();

    const step1Text = await page.locator('main').innerText();
    expect(step1Text).not.toMatch(/Josase|Ferretería Oriente|Taladro|Cemento/i);

    // Avanzar a Paso 2 y verificar catálogo limpio
    await page.locator('[data-testid="b2b-client-card-cli-b2b-restaurante"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();

    await expect(page.locator('[data-testid="b2b-virtual-catalog-grid"]')).toBeVisible();
    await expect(page.locator('[data-testid="b2b-product-card-PES-ENT-001"]')).toBeVisible();
    await expect(page.locator('[data-testid="b2b-product-card-HERR-TALADRO-750W"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="b2b-product-card-CEMENTO-ARGOS-50K"]')).toHaveCount(0);

    const searchInput = page.locator('input[placeholder="Buscar producto por nombre o SKU..."]');
    await searchInput.fill('Taladro');
    await expect(page.locator('[data-testid="b2b-product-card-HERR-TALADRO-750W"]')).toHaveCount(0);
    await searchInput.fill('Cemento');
    await expect(page.locator('[data-testid="b2b-product-card-CEMENTO-ARGOS-50K"]')).toHaveCount(0);

    // Verificar #/precios multi-pestaña libre de productos/clientes Ferretería / Josase
    await page.evaluate(() => {
      window.location.hash = '#/precios';
    });
    await expect(page.getByRole('heading', { name: /Precios y Cotizaciones/i })).toBeVisible({
      timeout: 10000,
    });

    const leakPattern = /Taladro Percutor|Cemento Gris Argos|Constructora Ferretería|HERR-TALADRO-750W|CEMENTO-ARGOS-50K|cli-josase-|Josase|CONTRATISTA|entrega en obra/i;

    // 1) QuoteWizardStep1: inspeccionar <select><option> de clientes en BD
    const clientSelectOptions = await page
      .locator('main select')
      .first()
      .locator('option')
      .allInnerTexts();
    expect(clientSelectOptions.some((txt) => txt.includes('Restaurante Mar Azul'))).toBe(true);
    expect(clientSelectOptions.some((txt) => leakPattern.test(txt))).toBe(false);
    expect(await page.locator('main').innerText()).not.toMatch(leakPattern);

    // 2) Pestaña Catálogo
    await page.getByRole('button', { name: 'Catálogo', exact: true }).click();
    await expect(page.locator('main')).toContainText('PES-ENT-001');
    expect(await page.locator('main').innerText()).not.toMatch(leakPattern);

    // 3) Pestaña Gestor de Precios
    await page.getByRole('button', { name: 'Gestor de Precios', exact: true }).click();
    await expect(page.locator('main')).toContainText('PES-ENT-001');
    expect(await page.locator('main').innerText()).not.toMatch(leakPattern);

    // 4) Pestaña Cotizador -> Mesa B2B POS (SPEC-040)
    await page.getByRole('button', { name: 'Cotizador', exact: true }).click();
    await page.getByRole('button', { name: /Mesa B2B POS/i }).click();
    await expect(page.getByRole('heading', { name: /Mesa de Cotizaciones B2B/i })).toBeVisible();
    expect(await page.locator('main').innerText()).not.toMatch(leakPattern);

    await page.getByRole('button', { name: /Nueva Cotización/i }).click();
    const newQuoteModalHeading = page.getByRole('heading', { name: /Nueva Propuesta Comercial B2B/i });
    await expect(newQuoteModalHeading).toBeVisible();
    const newQuoteModal = newQuoteModalHeading.locator('xpath=ancestor::div[contains(@class,"fixed")][1]');
    await expect(newQuoteModal.locator('input[type="text"]').first()).not.toHaveValue(leakPattern);
    const modalSelectOptions = await newQuoteModal.locator('select option').allInnerTexts();
    expect(modalSelectOptions.some((txt) => leakPattern.test(txt))).toBe(false);
    const modalTextareaPlaceholder = await newQuoteModal.locator('textarea').getAttribute('placeholder');
    expect(modalTextareaPlaceholder || '').not.toMatch(leakPattern);
    const modalContainerText = await page.locator('main').innerText();
    expect(modalContainerText).not.toMatch(leakPattern);
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();

    // 5) Pestaña Simulador Multicanal
    await page.locator('[data-testid="tab-btn-simulator"]').click();
    await expect(page.locator('[data-testid="pricing-simulator-tab"]')).toBeVisible();
    const simulatorOptions = await page
      .locator('[data-testid="select-simulator-product"] option')
      .allInnerTexts();
    expect(simulatorOptions.some((txt) => txt.includes('PES-ENT-001'))).toBe(true);
    expect(simulatorOptions.some((txt) => leakPattern.test(txt))).toBe(false);
    expect(await page.locator('main').innerText()).not.toMatch(leakPattern);

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 2 & 3: 3 modos Catch Weight, recálculo (RESTAURANTE, MAYORISTA, POS, ESPECIAL), Sticky Footer, Portal, Dark Glass y tabular-nums', async ({
    page,
    consoleErrorMonitor,
  }) => {
    const especialClient = {
      id: 'cli-b2b-especial',
      tipoIdentificacion: 'NIT',
      identificacion: '900555666-3',
      nombre: 'Hotel Caribe Especial',
      telefono: '3025556677',
      email: 'compras@hotelcaribe.co',
      direccion: 'Zona Turística',
      ciudad: 'Cartagena',
      tipoPrecio: 'ESPECIAL',
      cupoCredito: 40000000,
      cupoCreditoUsado: 0,
      plazoPagoDias: 30,
      encargadoCompras: '',
      activo: true,
      tenantId: 'tenant-01',
    };

    const productsWithEspecial = INITIAL_PRODUCTS.map((p) => ({
      ...p,
      tenantId: 'tenant-01',
      ...(p.sku === 'PES-ENT-001' ? { precio_venta_especial: 21500 } : {}),
    }));

    await bootAppWithSeed(page, {
      tenantId: 'tenant-01',
      hashRoute: '#/ventas_b2b',
      seedOverrides: {
        pezcaderia_products_catalog: productsWithEspecial,
        pezcaderia_clientes: [...SPEC067_CLIENTS, especialClient],
      },
    });

    // 1. Seleccionar cliente RESTAURANTE (PES-ENT-001 = $25.000)
    await page.locator('[data-testid="b2b-client-card-cli-b2b-restaurante"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();

    // En Paso 2 con carrito vacío: sticky footer con position:sticky y $ 0; botón continuar deshabilitado; Step 3 bloqueado muestra Toast
    const stickyFooter = page.locator('[data-testid="b2b-sticky-footer"]');
    await expect(stickyFooter).toBeVisible();
    expect(await stickyFooter.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    await expect(stickyFooter).toContainText(/\$\s*0/);
    await expect(page.locator('[data-testid="b2b-btn-continue-step2"]')).toBeDisabled();

    const step3Tab = page.locator('[data-testid="b2b-stepper-step-3"]');
    await expect(step3Tab).toHaveAttribute('aria-disabled', 'true');
    await expect(step3Tab).toHaveClass(/cursor-not-allowed/);
    await step3Tab.click({ force: true });

    const toastPopup = page.locator('.swal2-popup');
    await expect(toastPopup).toBeVisible({ timeout: 3000 });
    await expect(toastPopup).toContainText('Agregue al menos un producto para continuar');

    // 2. Modo 1: CATCH_WEIGHT_PIEZAS en PES-ENT-001 (Pargo Rojo Entero) + verificar createPortal & Dark Glass
    await page.locator('[data-testid="b2b-product-card-PES-ENT-001"]').click();
    const cwModal = page.locator('[data-testid="b2b-modal-catch-weight"]');
    await expect(cwModal).toBeVisible();
    expect(await cwModal.evaluate((el) => el.parentElement === document.body)).toBe(true);
    await expect(cwModal.locator('.bg-white')).toHaveCount(0);

    await page.locator('[data-testid="b2b-mode-catch-weight"]').click();
    await page.locator('[data-testid="b2b-calibre-chip-450-500"]').click();
    await page.locator('[data-testid="b2b-input-qty"]').fill('4');
    // 4 piezas * 475g = 1.900 kg (3 decimales)
    await expect(cwModal).toContainText('1.900 kg');
    await page.locator('[data-testid="b2b-btn-confirm-add-item"]').click();

    // Verificar sticky footer actualizado, tabular-nums y Step 3 habilitados tras añadir primer ítem
    await expect(stickyFooter).toContainText(/47\.500/);
    await expect(stickyFooter).not.toContainText(/\$\s*0(?:\D|$)/);
    await expect(stickyFooter.locator('.tabular-nums').first()).toBeVisible();
    await expect(page.locator('[data-testid="b2b-btn-continue-step2"]')).toBeEnabled();
    await expect(step3Tab).toHaveAttribute('aria-disabled', 'false');

    // 3. Modo 2: PESO_DIRECTO decimal kg en FIL-LIM-002 (Filete de Corvina Limpio)
    await page.locator('[data-testid="b2b-product-card-FIL-LIM-002"]').click();
    await page.locator('[data-testid="b2b-mode-peso-directo"]').click();
    await page.locator('[data-testid="b2b-input-qty"]').fill('3.5');
    await expect(cwModal).toContainText('3.500 kg');
    await page.locator('[data-testid="b2b-btn-confirm-add-item"]').click();

    // 4. Modo 3: UNIDADES_FIJAS en CAM-CRU-41-50-500G (Camaron Crudo 41-50 x 500 gr)
    const searchInput = page.locator('input[placeholder="Buscar producto por nombre o SKU..."]');
    await searchInput.fill('CAM-CRU-41-50-500G');
    await page.locator('[data-testid="b2b-product-card-CAM-CRU-41-50-500G"]').click();
    await page.locator('[data-testid="b2b-mode-unidades-fijas"]').click();
    await page.locator('[data-testid="b2b-input-qty"]').fill('5');
    await expect(cwModal).toContainText('5 und');
    await page.locator('[data-testid="b2b-btn-confirm-add-item"]').click();

    // Ir a Paso 3 y verificar los 3 modos, cero $$ doble signo, cero bg-white y tabular-nums
    await page.locator('[data-testid="b2b-btn-continue-step2"]').click();
    const summary = page.locator('[data-testid="b2b-cart-summary-step"]');
    await expect(summary).toBeVisible();
    await expect(summary.locator('.bg-white')).toHaveCount(0);
    await expect(summary.locator('.tabular-nums').first()).toBeVisible();
    expect(await summary.innerText()).not.toContain('$$');

    await expect(summary).toContainText('4 piezas (450-500g)');
    await expect(summary).toContainText('Peso directo');
    await expect(summary).toContainText('5 und');
    await expect(summary).toContainText('25.000 / kg');

    // 5. Cambiar a cliente MAYORISTA -> tarifa de PES-ENT-001 recalcula a $23.000 / kg
    await page.locator('[data-testid="b2b-stepper-step-1"]').click();
    await page.locator('button:has-text("Cambiar")').click();
    await page.locator('[data-testid="b2b-client-card-cli-b2b-mayorista"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step2"]').click();
    await expect(summary).toContainText('23.000 / kg');

    // 6. Cambiar a cliente POS -> tarifa de PES-ENT-001 recalcula a $28.000 / kg
    await page.locator('[data-testid="b2b-stepper-step-1"]').click();
    await page.locator('button:has-text("Cambiar")').click();
    await page.locator('[data-testid="b2b-client-card-cli-b2b-pos"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step2"]').click();
    await expect(summary).toContainText('28.000 / kg');

    // 7. Cambiar a cliente ESPECIAL -> Tarifa Especial badge & $21.500 / kg
    await page.locator('[data-testid="b2b-stepper-step-1"]').click();
    await page.locator('button:has-text("Cambiar")').click();
    await page.locator('[data-testid="b2b-client-card-cli-b2b-especial"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();
    await expect(page.locator('[data-testid="b2b-price-origin-PES-ENT-001"]')).toContainText(
      'Tarifa Especial'
    );
    await page.locator('[data-testid="b2b-btn-continue-step2"]').click();
    await expect(summary).toContainText('21.500 / kg');
    expect(await summary.innerText()).not.toContain('$$');

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 4: Prueba de estrés 5.500+ SKUs virtualizados (scrollHeight>=300k, <=30 DOM cards, cambio real al scroll, búsqueda SKU cola VIRT-SEA-5500 y clic Sidebar)', async ({
    page,
    consoleErrorMonitor,
  }) => {
    const catalog5519 = buildLargeSeafoodCatalog(5500);

    await bootAppWithSeed(page, {
      tenantId: 'tenant-01',
      hashRoute: '#/ventas_b2b',
      seedOverrides: {
        pezcaderia_products_catalog: catalog5519,
        pezcaderia_product_pricings: [],
      },
    });

    await page.locator('[data-testid="b2b-client-card-cli-b2b-restaurante"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();

    const grid = page.locator('[data-testid="b2b-virtual-catalog-grid"]');
    await expect(grid).toBeVisible();

    // Altura del spacer virtual >= 300.000px (prueba no-truncamiento de 5.519 SKUs)
    const virtualScrollHeight = await grid.evaluate((el) => el.scrollHeight);
    expect(virtualScrollHeight).toBeGreaterThanOrEqual(300000);

    // Ventana virtualizada estricta <= 30 tarjetas en DOM pese a 5.519 SKUs cargados
    const renderedCardsInitial = await grid.locator('[data-testid^="b2b-product-card-"]').count();
    expect(renderedCardsInitial).toBeGreaterThan(0);
    expect(renderedCardsInitial).toBeLessThanOrEqual(30);

    const firstCardBeforeScroll = await grid
      .locator('[data-testid^="b2b-product-card-"]')
      .first()
      .getAttribute('data-testid');
    expect(firstCardBeforeScroll).toBeTruthy();

    // Desplazar a scrollTop = 5000 y verificar que cambia la primera SKU renderizada (windowing real) y sigue <= 30
    await grid.evaluate((el) => {
      el.scrollTop = 5000;
    });
    await expect
      .poll(async () =>
        grid.locator('[data-testid^="b2b-product-card-"]').first().getAttribute('data-testid')
      )
      .not.toBe(firstCardBeforeScroll);

    const firstCardAfterScroll = await grid
      .locator('[data-testid^="b2b-product-card-"]')
      .first()
      .getAttribute('data-testid');
    expect(firstCardAfterScroll).toMatch(/^b2b-product-card-VIRT-SEA-/);

    const renderedCardsAfterScroll = await grid.locator('[data-testid^="b2b-product-card-"]').count();
    expect(renderedCardsAfterScroll).toBeGreaterThan(0);
    expect(renderedCardsAfterScroll).toBeLessThanOrEqual(30);

    // Buscar el último SKU de cola VIRT-SEA-5500 (latencia Doherty) y confirmar que se puede seleccionar
    const searchInput = page.locator('input[placeholder="Buscar producto por nombre o SKU..."]');
    const tSearch = Date.now();
    await searchInput.fill('VIRT-SEA-5500');
    const tailCard = page.locator('[data-testid="b2b-product-card-VIRT-SEA-5500"]');
    await expect(tailCard).toBeVisible({ timeout: 1500 });
    expect(Date.now() - tSearch).toBeLessThan(1500);

    await tailCard.click();
    const cwModal = page.locator('[data-testid="b2b-modal-catch-weight"]');
    await expect(cwModal).toBeVisible();
    await expect(cwModal).toContainText('Filete Marino Virtual #5500');
    await cwModal.locator('button:has(svg.lucide-x)').first().click();
    await expect(cwModal).toHaveCount(0);

    // Clic inmediato en Sidebar (Panel de Control) sin freeze del main thread
    const t0 = Date.now();
    await page.locator('[data-testid="sidebar-accordion-toggle-control_sistema"]').click();
    await page.locator('[data-testid="nav-dashboard"]').click();
    await expect(page.locator('[data-testid="nav-dashboard"]')).toHaveAttribute(
      'aria-current',
      'page',
      { timeout: 3000 }
    );
    expect(Date.now() - t0).toBeLessThan(3000);

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 3 & 4: Botón [Cancelar Pedido] con modal (Seguir Editando vs Sí, Cancelar Pedido) y cleanup al desmontar #/ventas_b2b', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      tenantId: 'tenant-01',
      hashRoute: '#/ventas_b2b',
    });

    // Seleccionar cliente y añadir producto
    await page.locator('[data-testid="b2b-client-card-cli-b2b-restaurante"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();
    await page.locator('[data-testid="b2b-product-card-PES-ENT-001"]').click();
    await page.locator('[data-testid="b2b-btn-confirm-add-item"]').click();

    // Abrir modal Cancelar Pedido y elegir "Seguir Editando" -> conserva carrito y Paso 2
    const cancelOrderBtn = page.locator('[data-testid="b2b-btn-cancel-order"]');
    await expect(cancelOrderBtn).toBeVisible();
    await cancelOrderBtn.click();

    const cancelModal = page.locator('[data-testid="b2b-modal-cancel-order"]');
    await expect(cancelModal).toBeVisible();
    await page.locator('[data-testid="b2b-btn-keep-order"]').click();
    await expect(cancelModal).toHaveCount(0);
    await expect(page.locator('[data-testid="b2b-btn-continue-step2"]')).toBeEnabled();

    // Volver a abrir modal y confirmar "Sí, Cancelar Pedido" -> limpia y reinicia a Paso 1
    await cancelOrderBtn.click();
    await expect(cancelModal).toBeVisible();
    await page.locator('[data-testid="b2b-btn-confirm-cancel-order"]').click();
    await expect(cancelModal).toHaveCount(0);
    await expect(page.locator('[data-testid="b2b-client-search-input"]')).toBeVisible();

    // Probar unmount cleanup: avanzar de nuevo a Paso 2 con producto, navegar a Dashboard y volver a Ventas B2B
    await page.locator('[data-testid="b2b-client-card-cli-b2b-mayorista"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();
    await page.locator('[data-testid="b2b-product-card-PES-ENT-001"]').click();
    await page.locator('[data-testid="b2b-btn-confirm-add-item"]').click();

    await page.locator('[data-testid="sidebar-accordion-toggle-control_sistema"]').click();
    await page.locator('[data-testid="nav-dashboard"]').click();
    await expect(page.locator('[data-testid="nav-dashboard"]')).toHaveAttribute('aria-current', 'page');

    await page.locator('[data-testid="sidebar-accordion-toggle-ventas_caja"]').click();
    await page.locator('[data-testid="nav-ventas-b2b"]').click();

    // Debe iniciar limpio en Paso 1 sin cliente seleccionado ni botón cancelar visible
    await expect(page.locator('[data-testid="b2b-client-search-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="b2b-btn-cancel-order"]')).toHaveCount(0);

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 4: Bloqueo de sobreventa (stock neto 500 kg) y validación frontera 0 / exceso en Catch Weight modal', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      tenantId: 'tenant-01',
      hashRoute: '#/ventas_b2b',
    });

    await page.locator('[data-testid="b2b-client-card-cli-b2b-restaurante"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();

    const card = page.locator('[data-testid="b2b-product-card-PES-ENT-001"]');
    await expect(card).toContainText('Stock Bodega 1: 500 kg');
    await card.click();

    const cwModal = page.locator('[data-testid="b2b-modal-catch-weight"]');
    await expect(cwModal).toBeVisible();
    await page.locator('[data-testid="b2b-mode-peso-directo"]').click();

    const qtyInput = page.locator('[data-testid="b2b-input-qty"]');
    const validationErr = page.locator('[data-testid="b2b-modal-validation-error"]');
    const confirmBtn = page.locator('[data-testid="b2b-btn-confirm-add-item"]');

    // Frontera 0 -> error y botón deshabilitado
    await qtyInput.fill('0');
    await expect(validationErr).toBeVisible();
    await expect(validationErr).toContainText(/mayor a 0/i);
    await expect(confirmBtn).toBeDisabled();

    // Exceso 501 > 500 -> error de sobreventa y botón deshabilitado
    await qtyInput.fill('501');
    await expect(validationErr).toBeVisible();
    await expect(validationErr).toContainText(/supera el stock neto disponible \(500\)/i);
    await expect(confirmBtn).toBeDisabled();

    // Dentro de límite (500 <= 500) -> error desaparece y botón habilitado
    await qtyInput.fill('500');
    await expect(validationErr).toHaveCount(0);
    await expect(confirmBtn).toBeEnabled();

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 1 & 4 (Móvil 375x812): Flujo completo Ventas B2B (Paso 1 -> Paso 2 -> Modal -> Paso 3) con 0 overflow horizontal', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      tenantId: 'tenant-01',
      viewport: { width: 375, height: 812 },
      hashRoute: '#/ventas_b2b',
    });

    // Paso 1
    await expect(page.locator('[data-testid="b2b-client-card-cli-b2b-restaurante"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);

    await page.locator('[data-testid="b2b-client-card-cli-b2b-restaurante"]').click();
    await page.locator('[data-testid="b2b-btn-continue-step1"]').click();

    // Paso 2
    await expect(page.locator('[data-testid="b2b-virtual-catalog-grid"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);

    // Modal Catch Weight
    await page.locator('[data-testid="b2b-product-card-PES-ENT-001"]').click();
    await expect(page.locator('[data-testid="b2b-modal-catch-weight"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);
    await page.locator('[data-testid="b2b-btn-confirm-add-item"]').click();

    // Paso 3
    await page.locator('[data-testid="b2b-btn-continue-step2"]').click();
    await expect(page.locator('[data-testid="b2b-cart-summary-step"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);

    expect(consoleErrorMonitor).toEqual([]);
  });
});
