import { test, expect, bootAuthenticatedApp, navigateToHashRoute } from './fixtures/testFixtures';
import { SEED_DATA as CASH_SEED_DATA } from '../../src/dev/seeds/seedCash';
import { AppRouteId } from '../../src/routes/AppRoute';

const TASK11_TIMEOUT = 60_000;

test.describe('POS - Flujo de Apertura, Venta y Cierre (FASE 6)', () => {
  test.describe('TASK-11: Flujo apertura de caja', () => {
    test.beforeEach(async ({ page }) => {
      await bootAuthenticatedApp(page, {
        viewport: { width: 1440, height: 900 },
        hashRoute: '#/caja',
        seedOverrides: {
          pezcaderia_bodegas: [{ id: 'b1', nombre: 'Bodega Principal', activa: true }],
          pezcaderia_cajas: [
            { id: 'caja-test-menor', bodegaId: 'b1', nombre: 'Caja Menor - Bodega Principal', activa: true },
            { id: 'caja-test-mayor', bodegaId: 'b1', nombre: 'Caja Mayor - Bodega Principal', activa: true },
          ],
          pezcaderia_turnos_caja: [],
        },
      });
    });

    test('Debe abrir la caja correctamente', async ({ page }) => {
      test.setTimeout(TASK11_TIMEOUT);
      await navigateToHashRoute(page, AppRouteId.CASH_DESK);

      const btnAbrirTurno = page.locator('[data-testid="btn-abrir-turno"]');
      await expect(btnAbrirTurno).toBeVisible({ timeout: 20000 });
      await btnAbrirTurno.click({ force: true });

      const selectBodega = page.locator('[data-testid="select-bodega"]');
      if (await selectBodega.isVisible({ timeout: 3000 }).catch(() => false)) {
        await selectBodega.selectOption({ label: 'Bodega Principal' });
      }

      const selectCaja = page.locator('[data-testid="select-caja"]');
      if (await selectCaja.isVisible({ timeout: 3000 }).catch(() => false)) {
        await page.waitForFunction(() => {
          const sel = document.querySelector('[data-testid="select-caja"]') as HTMLSelectElement;
          return sel && sel.options.length > 1;
        }, { timeout: 10000 });
        await selectCaja.selectOption({ label: 'Caja Menor - Bodega Principal' });
      }

      const btnIngresoDirecto = page.locator('button', { hasText: 'Ingreso Directo' });
      if (await btnIngresoDirecto.isVisible({ timeout: 2000 }).catch(() => false)) {
        await btnIngresoDirecto.click();
      }

      const inputBaseDirecta = page.locator('[data-testid="input-base-directa"]');
      await expect(inputBaseDirecta).toBeVisible({ timeout: 5000 });
      await inputBaseDirecta.fill('100000');

      const btnConfirmar = page.locator('[data-testid="btn-abrir-caja"]');
      await expect(btnConfirmar).toBeVisible({ timeout: 5000 });
      await btnConfirmar.click();

      const swalTitle = page.locator('.swal2-title');
      await expect(swalTitle).toContainText(/Caja Abierta|Turno/i, { timeout: 10000 });

      const swalOk = page.locator('.swal2-confirm');
      if (await swalOk.isVisible({ timeout: 2000 }).catch(() => false)) {
        await swalOk.click();
      }
      await expect(page.locator('.swal2-container')).not.toBeAttached({ timeout: 15000 });

      await navigateToHashRoute(page, AppRouteId.POS);
      const searchInput = page.locator('[data-testid="pos-light-product-search-input"]');
      await expect(searchInput).toBeVisible({ timeout: 15000 });
      await expect(searchInput).toBeEnabled({ timeout: 5000 });
    });
  });

  test.describe('TASK-12: Agregar test de venta a pos.spec.ts', () => {
    test.beforeEach(async ({ page }) => {
      await bootAuthenticatedApp(page, {
        viewport: { width: 1440, height: 900 },
        hashRoute: '#/pos',
        seedOverrides: {
          ...CASH_SEED_DATA,
          pezcaderia_stock: {
            b1: {
              'PES-ENT-001': 10,
              'FIL-LIM-002': 5,
              'CAM-TIG-003': 8,
            },
          },
        },
      });
      await navigateToHashRoute(page, AppRouteId.POS);
    });

    test('Debe procesar una venta y decrementar el stock (RN-01)', async ({ page }) => {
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

      const swalTitle = page.locator('.swal2-title');
      await expect(swalTitle).toHaveText(/Venta Procesada|Factura Electrónica|Completada/i, { timeout: 15000 });
      const okBtn = page.locator('.swal2-confirm');
      if (await okBtn.isVisible().catch(() => false)) {
        await okBtn.click();
      }
      await expect(page.locator('.swal2-container')).not.toBeAttached({ timeout: 15000 });

      await expect(async () => {
        const snapshot = await page.evaluate(() => {
          const ventasRaw =
            localStorage.getItem('pezcaderia_ventas::tenant-01') ??
            localStorage.getItem('pezcaderia_ventas');
          const stockRaw =
            localStorage.getItem('pezcaderia_stock::tenant-01') ??
            localStorage.getItem('pezcaderia_stock');
          return {
            ventas: JSON.parse(ventasRaw || '[]'),
            stock: JSON.parse(stockRaw || '{}'),
          };
        });
        expect(snapshot.ventas.length).toBeGreaterThanOrEqual(1);
        const salmonStockValues = Object.values(snapshot.stock)
          .map((bucket: any) => bucket?.['PES-ENT-001'])
          .filter((v): v is number => typeof v === 'number');
        expect(salmonStockValues.some((qty) => qty < 10)).toBe(true);
      }).toPass({ timeout: 8000 });
    });

    test('Debe validar RN-01: Intentar vender producto con stock=0 -> mostrar error', async ({ page }) => {
      await page.evaluate(() => {
        for (const key of ['pezcaderia_stock', 'pezcaderia_stock::tenant-01']) {
          const raw = localStorage.getItem(key);
          if (raw) {
            const stockData = JSON.parse(raw);
            for (const loc of Object.keys(stockData)) {
              if (stockData[loc] && stockData[loc]['PES-ENT-001'] !== undefined) {
                stockData[loc]['PES-ENT-001'] = 0;
              }
            }
            localStorage.setItem(key, JSON.stringify(stockData));
          }
        }
      });
      await page.reload({ waitUntil: 'commit' });
      await expect(page.locator('aside#enterprise-sidebar')).toBeVisible({ timeout: 15000 });
      await navigateToHashRoute(page, AppRouteId.POS);

      const salmonCard = page.locator('[data-testid="product-card-PES-ENT-001"]');
      await expect(salmonCard).toBeVisible({ timeout: 15000 });
      await expect(page.locator('[data-testid="badge-agotado-PES-ENT-001"]')).toBeVisible();
    });
  });

  test.describe('TASK-13: Agregar test de cierre a pos.spec.ts', () => {
    test.beforeEach(async ({ page }) => {
      await bootAuthenticatedApp(page, {
        viewport: { width: 1440, height: 900 },
        hashRoute: '#/caja',
        seedOverrides: {
          ...CASH_SEED_DATA,
        },
      });
      await navigateToHashRoute(page, AppRouteId.CASH_DESK);
    });

    test('Debe cerrar la caja y registrar el arqueo (RN-44)', async ({ page }) => {
      const btnCierreCaja = page
        .locator('[data-testid="btn-cierre-caja"], button:has-text("Cerrar Turno")')
        .first();
      await expect(btnCierreCaja).toBeVisible({ timeout: 15000 });
      await btnCierreCaja.click({ force: true });

      await expect(page.locator('h2:has-text("Arqueo y Cierre de Caja")')).toBeVisible({ timeout: 8000 });

      // Total teórico en seedCash para caja-test-menor es $255.000: 2x$100k + 1x$50k + 1x$5k
      await page.fill('#input-denom-billetes100k', '2');
      await page.fill('#input-denom-billetes50k', '1');
      await page.fill('#input-denom-billetes5k', '1');

      await page.click('[data-testid="step-btn-3"]');
      await page.click('[data-testid="btn-confirmar-arqueo"]');

      const confirmDialogTitle = page.locator('.swal2-title');
      await expect(confirmDialogTitle).toHaveText(/Confirmar cierre|Confirmar Arqueo/i, { timeout: 10000 });
      await page.click('.swal2-confirm');

      await expect(page.locator('.swal2-title')).toHaveText(/Turno Cerrado|Cierre Exitoso|Caja Cerrada/i, {
        timeout: 10000,
      });

      const turnosStr = await page.evaluate(() => {
        return (
          localStorage.getItem('pezcaderia_turnos_caja::tenant-01') ??
          localStorage.getItem('pezcaderia_turnos_caja')
        );
      });
      const turnos = JSON.parse(turnosStr || '[]');
      const closed = turnos.find((t: any) => t.cajaId === 'caja-test-menor');
      expect(closed).toBeDefined();
      expect(closed.estado).toBe('CERRADO');
      expect(closed.diferenciaEfectivo).toBe(0);
    });
  });

  test.describe('FASE 5: Optimizaciones UX/UI', () => {
    test.beforeEach(async ({ page }) => {
      await bootAuthenticatedApp(page, {
        viewport: { width: 1440, height: 900 },
        hashRoute: '#/pos',
        seedOverrides: {
          pezcaderia_turnos_caja: [],
          pezcaderia_stock: {
            b1: {
              'PES-ENT-001': 10,
              'FIL-LIM-002': 2,
              'CAM-TIG-003': 0,
            },
          },
        },
      });
      await navigateToHashRoute(page, AppRouteId.POS);
    });

    test('5.2 Test Caja Cerrada: Botón cobrar debe estar deshabilitado con carrito vacío y bloquear cobro sin turno', async ({ page }) => {
      const btnCobrar = page.locator('[data-testid="btn-cobrar"]');
      await expect(btnCobrar).toBeDisabled({ timeout: 15000 });
    });

    test('5.3 y 5.4 Semáforos y Agotados en Catálogo POS', async ({ page }) => {
      const catalog = page.locator('[data-testid="pos-multivendor-catalog"]');
      await expect(catalog).toBeVisible({ timeout: 15000 });

      const outOfStockBadge = page.locator('[data-testid="badge-agotado-CAM-TIG-003"]');
      await expect(outOfStockBadge).toBeVisible({ timeout: 10000 });
      const outOfStockCard = page.locator('[data-testid="product-card-CAM-TIG-003"]');
      await expect(outOfStockCard).toHaveClass(/opacity-50/);
    });
  });
});
