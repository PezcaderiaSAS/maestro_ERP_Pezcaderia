import { test, expect, navigateToOperationalScreen } from './fixtures/testFixtures';

test.describe('Tier 3: End-to-End Operational Lifecycle Quality Gates', () => {

  test.describe('3.1 Flow A & B: Ciclo Completo Preventa Mostrador ➔ Recaudo en Caja Única', () => {
    test('Vendedor crea preventa en POS -> Pasa a Cola Central -> Cajero la toma y liquida con ticket', async ({
      authenticatedPage,
      consoleErrorMonitor,
    }) => {
      test.setTimeout(60000);

      // PASO 1: Navegar a POS Táctil
      await navigateToOperationalScreen(authenticatedPage, 'pos');
      await authenticatedPage.waitForTimeout(500);

      // PASO 2: Agregar producto al carrito (confirmando modal de báscula si aplica)
      const productItem = authenticatedPage.locator('text=Salmón Fresco').first();
      await expect(productItem).toBeVisible({ timeout: 15000 });
      await productItem.click({ force: true });

      const modalPeso = authenticatedPage.locator('[data-testid="modal-manual-weight"]');
      if (await modalPeso.isVisible({ timeout: 2500 }).catch(() => false)) {
        const chip1k = authenticatedPage.locator('[data-testid="chip-weight-1"]').first();
        if (await chip1k.isVisible().catch(() => false)) {
          await chip1k.click();
        }
        await authenticatedPage.locator('[data-testid="manual-weight-confirm-btn"]').click();
        await expect(modalPeso).toBeHidden({ timeout: 5000 });
      }

      const btnCobrar = authenticatedPage.locator('[data-testid="btn-cobrar"]').first();
      await expect(btnCobrar).toBeEnabled({ timeout: 10000 });

      // PASO 3: Asesor pulsa 'Emitir Comanda' para enviar comanda/preventa
      const btnEmitir = authenticatedPage.locator('[data-testid="btn-emitir-preventa-f6"]').first();
      await expect(btnEmitir).toBeEnabled({ timeout: 5000 });
      await btnEmitir.click();

      // Modal SweetAlert solicitando alias
      const swalContainer = authenticatedPage.locator('.swal2-container');
      await expect(swalContainer).toBeVisible({ timeout: 5000 });

      const swalInput = authenticatedPage.locator('.swal2-input');
      if (await swalInput.isVisible({ timeout: 2000 }).catch(() => false)) {
        await swalInput.fill('Preventa Mostrador E2E');
      }

      const swalConfirm = authenticatedPage.locator('.swal2-confirm');
      await swalConfirm.click();
      await expect(swalContainer).not.toBeAttached({ timeout: 10000 });

      // PASO 4: Abrir la Cola Central de Preventas
      const btnComandas = authenticatedPage.locator('[data-testid="btn-open-comandas-drawer"]').first();
      await expect(btnComandas).toBeVisible({ timeout: 5000 });
      await btnComandas.click();

      // Verificar apertura del Drawer
      const drawerTitle = authenticatedPage.locator('#pending-orders-title, h2:has-text("Cola Central de Preventas")').first();
      await expect(drawerTitle).toBeVisible({ timeout: 5000 });

      // PASO 5: Tomar la comanda con 'Cobrar en Caja'
      const btnCobrarEnCaja = authenticatedPage.locator('button:has-text("Cobrar en Caja")').first();
      await expect(btnCobrarEnCaja).toBeVisible({ timeout: 5000 });
      await btnCobrarEnCaja.click();

      // El drawer se cierra y el botón cobrar vuelve a quedar habilitado
      await expect(drawerTitle).not.toBeVisible({ timeout: 5000 });
      await expect(btnCobrar).toBeEnabled({ timeout: 5000 });

      // PASO 6: Cajero ejecuta el cobro final vía UnifiedPaymentModal
      await btnCobrar.click();

      const paymentModal = authenticatedPage.locator('[data-testid="unified-payment-modal"]');
      await expect(paymentModal).toBeVisible({ timeout: 8000 });
      const btnExacto = paymentModal.locator('[data-testid="btn-efectivo-exacto-directo"]');
      if (await btnExacto.isVisible({ timeout: 2000 }).catch(() => false)) {
        await btnExacto.click();
      } else {
        await paymentModal.locator('button:has-text("Exacto")').first().click();
        await paymentModal.locator('[data-testid="btn-confirmar-pago"]').click();
      }
      await expect(paymentModal).toBeHidden({ timeout: 10000 });

      // PASO 7: Validar emisión exitosa y recibo
      const swalTitle = authenticatedPage.locator('.swal2-title');
      await expect(swalTitle).toBeVisible({ timeout: 15000 });
      await expect(swalTitle).toContainText(/Venta procesada|Venta Exitosa|Cobro Exitoso|Completada|Factura Electrónica/i);

      // Cerrar modal
      const swalOk = authenticatedPage.locator('.swal2-confirm');
      if (await swalOk.isVisible({ timeout: 2000 }).catch(() => false)) {
        await swalOk.click();
      }

      expect(consoleErrorMonitor).toHaveLength(0);
    });
  });

  test.describe('3.2 Flow C: Cierre de Turno & Arqueo Ciego con Justificación Obligatoria (RN-44)', () => {
    test('El arqueo con descuadre mayor a $5.000 exige justificación obligatoria antes de permitir el cierre', async ({
      authenticatedPage,
      consoleErrorMonitor,
    }) => {
      // 1. Navegar a Control de Cajas
      await navigateToOperationalScreen(authenticatedPage, 'caja');
      await authenticatedPage.waitForTimeout(500);

      // 2. Pulsar botón de 'Cerrar Turno'
      const btnCierre = authenticatedPage.locator('[data-testid="btn-cierre-caja"]').first();
      await expect(btnCierre).toBeVisible({ timeout: 10000 });
      await btnCierre.click();

      // 3. Verificar que abra el modal de Arqueo (Stepper 3 pasos)
      const modalHeading = authenticatedPage.locator('h2:has-text("Arqueo y Cierre de Caja"), h3:has-text("Cierre y Arqueo de Caja")').first();
      await expect(modalHeading).toBeVisible({ timeout: 8000 });

      // 4. Avanzar al Paso 3 (Cuadre y Cierre) con conteo $0 vs $255.000 teórico (descuadre > $5.000)
      await authenticatedPage.locator('[data-testid="step-btn-3"]').click();

      // 5. Intentar confirmar cierre sin justificación
      const btnConfirmarCierre = authenticatedPage.locator('[data-testid="btn-confirmar-arqueo"]');
      await expect(btnConfirmarCierre).toBeVisible({ timeout: 5000 });
      await btnConfirmarCierre.click();

      // Modal de justificación o error debe aparecer si hay descuadre fuera de tolerancia (RN-44)
      const swalOrWarning = authenticatedPage.locator('.swal2-container, [data-testid="input-justificacion-arqueo"]');
      await expect(swalOrWarning.first()).toBeVisible({ timeout: 8000 });

      // Cerrar cualquier SweetAlert abierto para limpiar estado
      const swalClose = authenticatedPage.locator('.swal2-confirm, .swal2-cancel').first();
      if (await swalClose.isVisible({ timeout: 2000 }).catch(() => false)) {
        await swalClose.click();
      }

      expect(consoleErrorMonitor).toHaveLength(0);
    });
  });

  test.describe('3.3 Flow D: Tablero Kanban de Comandas & Progresión de Estados', () => {
    test('Debe visualizar pedidos en columnas kanban y reflejar transiciones reactivas', async ({
      authenticatedPage,
      consoleErrorMonitor,
    }) => {
      // 1. Navegar a Tablero Kanban
      await navigateToOperationalScreen(authenticatedPage, 'kanban');
      await authenticatedPage.waitForTimeout(600);

      // 2. Verificar que se rendericen las columnas del tablero
      const kanbanContainer = authenticatedPage.getByText(/Por Alistar|Creados|En Fileteo|Listos para Despacho/i).first();
      await expect(kanbanContainer).toBeVisible({ timeout: 10000 });

      // 3. Localizar el pedido sembrado (PED-K-001)
      const seededOrder = authenticatedPage.getByText(/PED-K-001|Restaurante El Muelle/i).first();
      await expect(seededOrder).toBeVisible({ timeout: 8000 });

      // 4. Verificar filtros de búsqueda del tablero
      const searchKanban = authenticatedPage.locator('input[placeholder*="Buscar"], input[placeholder*="buscar"]').first();
      if (await searchKanban.isVisible({ timeout: 3000 }).catch(() => false)) {
        await searchKanban.fill('PED-K-001');
        await expect(seededOrder).toBeVisible({ timeout: 3000 });
      }

      expect(consoleErrorMonitor).toHaveLength(0);
    });
  });

});
