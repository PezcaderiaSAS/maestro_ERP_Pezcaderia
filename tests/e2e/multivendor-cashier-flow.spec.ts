import { test, expect, bootAuthenticatedApp, navigateToHashRoute } from './fixtures/testFixtures';
import { AppRouteId } from '../../src/routes/AppRoute';

test.describe('SPEC-039: Flujo E2E Multivendedor - Caja Única (Mostrador ➔ Cola Comandas ➔ Recaudo Central)', () => {
  test.beforeEach(async ({ page }) => {
    await bootAuthenticatedApp(page, {
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/pos',
      seedOverrides: {
        pezcaderia_bodegas: [{ id: 'b1', nombre: 'Bodega Principal', activa: true }],
        pezcaderia_cajas: [
          { id: 'caja-1', bodegaId: 'b1', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
          { id: 'caja-test-menor', bodegaId: 'b1', nombre: 'Caja Menor', tipo: 'MENOR', activa: true },
        ],
        pezcaderia_turnos_caja: [
          {
            id: 'trn-test-01',
            cajaId: 'caja-1',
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
      },
    });
    await navigateToHashRoute(page, AppRouteId.POS);
  });

  test('Debe completar el ciclo: Vendedor crea comanda en mostrador -> Cajero la toma en Cola Central -> Cobro exitoso y emisión de recibo', async ({
    page,
  }) => {
    test.setTimeout(45000);

    // PASO 2: Vendedor en Mostrador busca y agrega un producto del mar al pedido (confirmando báscula si aplica)
    const productItem = page.locator('text=Salmón Fresco').first();
    await expect(productItem).toBeVisible({ timeout: 15000 });
    await productItem.click({ force: true });

    const modalPeso = page.locator('[data-testid="modal-manual-weight"]');
    if (await modalPeso.isVisible({ timeout: 2500 }).catch(() => false)) {
      const chip1k = page.locator('[data-testid="chip-weight-1"]').first();
      if (await chip1k.isVisible().catch(() => false)) {
        await chip1k.click();
      }
      await page.locator('[data-testid="manual-weight-confirm-btn"]').click();
      await expect(modalPeso).toBeHidden({ timeout: 5000 });
    }

    const btnCobrar = page.locator('[data-testid="btn-cobrar"]');
    await expect(btnCobrar).toBeEnabled({ timeout: 10000 });

    // PASO 3: Asesor Comercial pulsa botón 'EMITIR COMANDA (F6)' para enviar preventa a Caja Central
    const btnEmitir = page.locator('[data-testid="btn-emitir-preventa-f6"]').first();
    await expect(btnEmitir).toBeEnabled({ timeout: 5000 });
    await btnEmitir.click();

    const swalContainer = page.locator('.swal2-container');
    await expect(swalContainer).toBeVisible({ timeout: 5000 });

    const swalInput = page.locator('.swal2-input');
    if (await swalInput.isVisible()) {
      await swalInput.fill('Preventa Mostrador 1 - Cliente VIP');
    }

    await page.locator('.swal2-confirm').click();
    await expect(swalContainer).not.toBeAttached({ timeout: 10000 });

    // PASO 4: Abrir Cola Central de Preventas
    const btnComandas = page.locator('[data-testid="btn-open-comandas-drawer"]');
    await expect(btnComandas).toBeVisible({ timeout: 5000 });
    await btnComandas.click();

    // Verificar que el Drawer de Comandas se abra con la lista
    const drawerTitle = page.locator('#pending-orders-title, h2:has-text("Cola Central de Preventas")');
    await expect(drawerTitle).toBeVisible({ timeout: 5000 });

    // PASO 6: Localizar la comanda recién emitida y pulsar 'Cobrar en Caja'
    const btnCobrarEnCaja = page.locator('button:has-text("Cobrar en Caja")').first();
    await expect(btnCobrarEnCaja).toBeVisible({ timeout: 5000 });
    await btnCobrarEnCaja.click();

    // Verificar que el Drawer se cierre y el carrito vuelva a quedar habilitado para cobro
    await expect(drawerTitle).not.toBeVisible({ timeout: 5000 });
    await expect(btnCobrar).toBeEnabled({ timeout: 5000 });

    // PASO 7: Cajero confirma el cobro en ventanilla vía UnifiedPaymentModal
    await btnCobrar.click();
    const paymentModal = page.locator('[data-testid="unified-payment-modal"]');
    await expect(paymentModal).toBeVisible({ timeout: 8000 });
    const btnExacto = paymentModal.locator('[data-testid="btn-efectivo-exacto-directo"]');
    if (await btnExacto.isVisible({ timeout: 2000 }).catch(() => false)) {
      await btnExacto.click();
    } else {
      await paymentModal.locator('button:has-text("Exacto")').first().click();
      await paymentModal.locator('[data-testid="btn-confirmar-pago"]').click();
    }
    await expect(paymentModal).toBeHidden({ timeout: 10000 });

    // PASO 8: Validar confirmación de recaudo y tirilla emitida
    const swalTitle = page.locator('.swal2-title');
    await expect(swalTitle).toBeVisible({ timeout: 15000 });
    await expect(swalTitle).toContainText(/Venta procesada|Venta Exitosa|Cobro Exitoso|Completada|Factura Electrónica/i);

    const swalOk = page.locator('.swal2-confirm');
    if (await swalOk.isVisible().catch(() => false)) {
      await swalOk.click();
    }
  });

  test('La Cola Central de Preventas debe permitir filtrar por número de ticket o cliente', async ({
    page,
  }) => {
    // 2. Abrir Drawer de Comandas
    const btnComandas = page.locator('[data-testid="btn-open-comandas-drawer"]');
    await expect(btnComandas).toBeVisible({ timeout: 10000 });
    await btnComandas.click();

    // 3. Verificar la presencia del campo de búsqueda de tickets
    const searchInput = page.getByPlaceholder('Buscar por ticket (ej. 0042), vendedor o cliente...');
    await expect(searchInput).toBeVisible({ timeout: 5000 });

    // 4. Escribir término de filtro
    await searchInput.fill('FiltroInexistente9999');

    // Debe mostrar estado vacío
    await expect(page.locator('text=No hay comandas pendientes de cobro')).toBeVisible({ timeout: 5000 });
  });
});
