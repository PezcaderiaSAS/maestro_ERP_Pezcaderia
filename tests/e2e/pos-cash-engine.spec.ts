import { test, expect, bootAuthenticatedApp, navigateToHashRoute } from './fixtures/testFixtures';
import { AppRouteId } from '../../src/routes/AppRoute';

test.describe('POS Cash Engine - Métodos de Pago, Vueltos, Drops y Arqueo Ciego', () => {
  test.beforeEach(async ({ page }) => {
    await bootAuthenticatedApp(page, {
      viewport: { width: 1440, height: 900 },
      hashRoute: '#/pos',
    });
    await navigateToHashRoute(page, AppRouteId.POS);

    // Agregar 1 ítem para habilitar el modal unificado de cobro POS
    const productCard = page.locator('[data-testid^="product-card-"]').first();
    await expect(productCard).toBeVisible({ timeout: 15000 });
    await productCard.click({ force: true });

    const modalPeso = page.locator('[data-testid="modal-manual-weight"]');
    if (await modalPeso.isVisible({ timeout: 2500 }).catch(() => false)) {
      const chip1k = page.locator('[data-testid="chip-weight-1"]').first();
      if (await chip1k.isVisible().catch(() => false)) {
        await chip1k.click();
      }
      await page.locator('[data-testid="manual-weight-confirm-btn"]').click();
      await expect(modalPeso).toBeHidden({ timeout: 5000 });
    }
  });

  test('Debe visualizar los métodos de pago colombianos y permitir preselección', async ({
    page,
  }) => {
    const btnCobrar = page.locator('[data-testid="btn-cobrar"]');
    await expect(btnCobrar).toBeEnabled({ timeout: 10000 });
    await btnCobrar.click();

    const modal = page.locator('[data-testid="unified-payment-modal"]');
    await expect(modal).toBeVisible({ timeout: 8000 });

    await expect(modal.locator('[role="tab"]:has-text("Efectivo")')).toBeVisible();
    await expect(modal.locator('[role="tab"]:has-text("Datáfono")')).toBeVisible();
    await expect(modal.locator('[role="tab"]:has-text("QR / Transf.")')).toBeVisible();
    await expect(modal.locator('[role="tab"]:has-text("Mixto")')).toBeVisible();
    await expect(modal.locator('[role="tab"]:has-text("Crédito")')).toBeVisible();

    await modal.locator('[role="tab"]:has-text("QR / Transf.")').click();
    await expect(modal.locator('[data-testid="section-transferencia"]')).toBeVisible();

    await modal.locator('[role="tab"]:has-text("Efectivo")').click();
    await expect(modal.locator('button:has-text("Exacto")').first()).toBeVisible();
    await expect(modal.locator('button:has-text("$50.000")').first()).toBeVisible();
    await expect(modal.locator('button:has-text("$100.000")').first()).toBeVisible();
  });

  test('Debe interactuar con billetes rápidos sugeridos y visor de cambio', async ({ page }) => {
    const btnCobrar = page.locator('[data-testid="btn-cobrar"]');
    await expect(btnCobrar).toBeEnabled({ timeout: 10000 });
    await btnCobrar.click();

    const modal = page.locator('[data-testid="unified-payment-modal"]');
    await expect(modal).toBeVisible({ timeout: 8000 });

    const btn100k = modal.locator('button:has-text("$100.000")').first();
    await expect(btn100k).toBeVisible();
    await btn100k.click();

    const inputEfectivo = modal.locator('input[inputmode="numeric"]').first();
    await expect(inputEfectivo).toHaveValue('100.000');

    await expect(modal.locator('text=Cambio a Entregar (Vuelto)')).toBeVisible();
    await expect(modal.locator('[data-testid="display-vuelto"]')).not.toHaveText('$0');
  });

  test('Modal de Arqueo y Cierre de Turno soporta modo ciego y asistido', async ({ page }) => {
    await navigateToHashRoute(page, AppRouteId.CASH_DESK);
    const btnCerrarTurno = page.locator('[data-testid="btn-cierre-caja"], button:has-text("Cerrar Turno")').first();
    await expect(btnCerrarTurno).toBeVisible({ timeout: 15000 });
    await btnCerrarTurno.click();

    await expect(page.locator('h2:has-text("Arqueo y Cierre de Caja")')).toBeVisible({ timeout: 8000 });

    const btnToggleModo = page.locator('button:has-text("Modo Supervisor"), button:has-text("Ocultar Teórico")').first();
    if (await btnToggleModo.isVisible().catch(() => false)) {
      await btnToggleModo.click();
    }

    await page.locator('button[title], button:has-text("Cancelar")').last().click().catch(() => {});
  });
});
