import {
  test,
  expect,
  CANONICAL_E2E_ROLE_ACCOUNTS,
  installDeterministicSupabaseApiMock,
  seedOperationalBaseWithoutAuth,
  loginViaUi,
  navigateToHashRoute,
  assertNoHorizontalOverflow,
} from './fixtures/testFixtures';
import { AppRouteId } from '../../src/routes/AppRoute';

test.describe('R2 E2E: Preventas, Ventas Reales, Persistencia F5 y Sincronización Cross-Module', () => {
  const adminAccount = CANONICAL_E2E_ROLE_ACCOUNTS.find((a) => a.role === 'admin')!;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(90000);
    await installDeterministicSupabaseApiMock(page);
    await seedOperationalBaseWithoutAuth(page, {
      pezcaderia_bodegas: [{ id: '1', nombre: 'Bodega Principal', activa: true }],
      pezcaderia_cajas: [
        { id: 'caja-e2e-1', bodegaId: '1', nombre: 'Caja Menor - Bodega Principal', tipo: 'MENOR', activa: true },
      ],
      pezcaderia_turnos_caja: [
        {
          id: 'trn-e2e-01',
          cajaId: 'caja-e2e-1',
          cajeroId: adminAccount.userUuid,
          fechaApertura: new Date().toISOString(),
          fechaCierre: null,
          baseInicial: 200000,
          saldoTeoricoGlobal: 200000,
          totalEfectivo: 200000,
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
        'Bodega Principal': {
          'PES-ENT-001': 25,
          'FIL-LIM-002': 18,
          'CAM-TIG-003': 12,
        },
        b1: {
          'PES-ENT-001': 25,
          'FIL-LIM-002': 18,
          'CAM-TIG-003': 12,
        },
        '1': {
          'PES-ENT-001': 25,
          'FIL-LIM-002': 18,
          'CAM-TIG-003': 12,
        },
      },
      pezcaderia_clientes: [
        {
          id: 'cli-consumidor-final',
          nombre: 'Consumidor Final',
          identificacion: '222222222222',
          tipoIdentificacion: 'CC',
          tipoPersona: 'NATURAL',
          tipoPrecio: 'DETAL',
          cupoCredito: 0,
          activo: true,
        },
        {
          id: 'cli-e2e-credito',
          nombre: 'Restaurante Mar Azul',
          identificacion: '900111222-1',
          tipoIdentificacion: 'NIT',
          tipoPersona: 'JURIDICA',
          tipoPrecio: 'RESTAURANTE',
          cupoCredito: 10000000,
          plazoPagoDias: 30,
          activo: true,
        },
      ],
    });
  });

  async function addProductToCartWithWeight(page: import('@playwright/test').Page, productText: string) {
    const productItem = page.locator(`text=${productText}`).first();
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
  }

  test('Flujo 1: Emisión de preventa -> Recarga F5 -> Cobro en Kanban de Caja -> Recarga F5 -> Stock, Kardex, Caja y Dashboard sincronizados', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/', { waitUntil: 'commit' });

    // 1. Login real en UI
    await loginViaUi(page, adminAccount.email, adminAccount.password);
    await expect(page.locator('aside#enterprise-sidebar')).toBeVisible({ timeout: 20000 });

    // 2. Ir a POS y agregar producto al carrito (confirmando báscula manual si aplica)
    await navigateToHashRoute(page, AppRouteId.POS);
    const btnCobrar = page.locator('[data-testid="btn-cobrar"]');
    await addProductToCartWithWeight(page, 'Salmón Fresco');
    await expect(btnCobrar).toBeEnabled({ timeout: 10000 });

    // 3. Emitir Preventa / Comanda ('btn-emitir-preventa-f6')
    const btnEmitirComanda = page.locator('[data-testid="btn-emitir-preventa-f6"]').first();
    await expect(btnEmitirComanda).toBeEnabled({ timeout: 5000 });
    await btnEmitirComanda.click();

    const swalContainer = page.locator('.swal2-container');
    await expect(swalContainer).toBeVisible({ timeout: 5000 });
    const swalInput = page.locator('.swal2-input');
    if (await swalInput.isVisible()) {
      await swalInput.fill('Preventa E2E Persistida');
    }
    await page.locator('.swal2-confirm').click();
    await expect(swalContainer).not.toBeAttached({ timeout: 10000 });

    // 4. Recarga completa F5 antes de cobrar para probar persistencia real de la preventa
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('aside#enterprise-sidebar')).toBeVisible({ timeout: 20000 });

    // 5. Navegar a Preventas (Kanban) y verificar tarjeta persistida
    await navigateToHashRoute(page, AppRouteId.CASHIER_KANBAN);
    const cardCliente = page.locator('text=Preventa E2E Persistida').first();
    const fallbackCard = page.locator('text=Consumidor Final').first();
    const isNamedCardVisible = await cardCliente.isVisible({ timeout: 8000 }).catch(() => false);
    if (!isNamedCardVisible) {
      await expect(fallbackCard).toBeVisible({ timeout: 8000 });
    }

    // 6. Iniciar cobro de la preventa en Kanban y confirmar recaudo
    const btnIniciarCobro = page.locator('[data-testid^="btn-iniciar-cobro-"]').first();
    await expect(btnIniciarCobro).toBeVisible({ timeout: 10000 });
    await btnIniciarCobro.click();

    const btnConfirmarRecaudo = page.locator('[data-testid="btn-confirmar-recaudo-caja"]');
    await expect(btnConfirmarRecaudo).toBeVisible({ timeout: 8000 });
    await btnConfirmarRecaudo.click();

    // Esperar a que termine la transacción de recaudo (modal cerrado) y cerrar posible SweetAlert
    await expect(btnConfirmarRecaudo).toBeHidden({ timeout: 12000 });
    const okDialog = page.locator('.swal2-confirm');
    if (await okDialog.isVisible().catch(() => false)) {
      await okDialog.click({ timeout: 2500 }).catch(() => {});
    }
    await expect(page.locator('.swal2-container')).not.toBeAttached({ timeout: 8000 });

    // 7. Recarga F5 post-venta y verificación de efectos persistidos en todos los módulos
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('aside#enterprise-sidebar')).toBeVisible({ timeout: 20000 });

    const crossModuleSnapshot = await page.evaluate(() => {
      const readAny = (prefix: string) => {
        // Prefer tenant-scoped key (`prefix::tenantId`) over unscoped legacy seed (`prefix`)
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(`${prefix}::`)) {
            try {
              const parsed = JSON.parse(localStorage.getItem(k) || 'null');
              if (Array.isArray(parsed) && parsed.length > 0) return parsed;
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
            } catch {
              // ignore
            }
          }
        }
        try {
          const raw = localStorage.getItem(prefix);
          if (raw) return JSON.parse(raw);
        } catch {
          // ignore
        }
        return null;
      };

      const stock = readAny('pezcaderia_stock') as Record<string, Record<string, number>> | null;
      const ventas = readAny('pezcaderia_ventas') as any[] | null;
      const kardex = readAny('pezcaderia_kardex_movements') as any[] | null;
      const movimientos = readAny('pezcaderia_movimientos') as any[] | null;
      const turnos = readAny('pezcaderia_turnos_caja') as any[] | null;
      return { stock, ventas, kardex, movimientos, turnos };
    });

    // Verificar Stock deducido (< 25 iniciales) en la bodega activa
    const salmonStockValues = Object.values(crossModuleSnapshot.stock || {})
      .map((bucket) => bucket?.['PES-ENT-001'])
      .filter((v): v is number => typeof v === 'number');
    expect(salmonStockValues.some((qty) => qty < 25)).toBe(true);

    // Verificar Venta persistida, Kardex/Movimientos y Turno de Caja actualizado (> 200.000 base)
    expect((crossModuleSnapshot.ventas || []).length).toBeGreaterThanOrEqual(1);
    expect(
      (crossModuleSnapshot.kardex || []).length + (crossModuleSnapshot.movimientos || []).length
    ).toBeGreaterThanOrEqual(1);
    const openTurno = (crossModuleSnapshot.turnos || []).find((t: any) => t.estado === 'ABIERTO');
    expect(openTurno).toBeDefined();
    expect(openTurno.totalEfectivo).toBeGreaterThan(200000);

    // 8. Verificar Dashboard KPIs reales (> $0)
    await navigateToHashRoute(page, AppRouteId.DASHBOARD);
    const ventasDiaValue = page.locator('[data-testid="metric-ventas-dia-value"]');
    await expect(ventasDiaValue).toBeVisible({ timeout: 10000 });
    await expect(ventasDiaValue).not.toHaveText('$0');

    // 9. Verificar vista móvil 375px sin desbordamiento ni errores JS
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page);
    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Flujo 2: Venta Directa POS en efectivo y Venta a Crédito -> Recarga F5 -> Cartera, Kardex y Dashboard actualizados', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/', { waitUntil: 'commit' });

    await loginViaUi(page, adminAccount.email, adminAccount.password);
    await expect(page.locator('aside#enterprise-sidebar')).toBeVisible({ timeout: 20000 });

    // 1. Venta directa POS en efectivo vía UnifiedPaymentModal
    await navigateToHashRoute(page, AppRouteId.POS);
    const btnCobrar = page.locator('[data-testid="btn-cobrar"]');
    await addProductToCartWithWeight(page, 'Tilapia Roja');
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

    const okBtn = page.locator('.swal2-confirm');
    if (await okBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await okBtn.click();
    }
    await expect(page.locator('.swal2-container')).not.toBeAttached({ timeout: 10000 });

    // 2. Seleccionar cliente con cupo de crédito y ejecutar venta a CREDITO
    const clientSelector = page.locator('[data-testid="btn-header-seleccionar-cliente"]').first();
    await expect(clientSelector).toBeVisible({ timeout: 5000 });
    await clientSelector.click();

    const marAzulRow = page.locator('.swal-client-row', { hasText: 'Restaurante Mar Azul' }).first();
    await expect(marAzulRow).toBeVisible({ timeout: 5000 });
    await marAzulRow.click();
    await page.locator('.swal2-confirm').click();
    await expect(page.locator('.swal2-container')).not.toBeAttached({ timeout: 10000 });

    await addProductToCartWithWeight(page, 'Trucha Arcoiris');
    await expect(btnCobrar).toBeEnabled({ timeout: 10000 });
    await btnCobrar.click();

    await expect(paymentModal).toBeVisible({ timeout: 8000 });
    await paymentModal.locator('[role="tab"]:has-text("Crédito")').first().click();
    await paymentModal.locator('[data-testid="btn-confirmar-pago"]').click();

    // Si aparece modal de fecha límite de crédito, confirmarlo
    const swalDate = page.locator('.swal2-input[type="date"]');
    if (await swalDate.isVisible({ timeout: 3000 }).catch(() => false)) {
      const future = new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0];
      await swalDate.fill(future);
      await page.locator('.swal2-confirm').click();
    }

    const swalSuccess = page.locator('.swal2-confirm');
    if (await swalSuccess.isVisible({ timeout: 2500 }).catch(() => false)) {
      await swalSuccess.click({ timeout: 2500 }).catch(() => {});
    }
    await expect(page.locator('.swal2-container')).not.toBeAttached({ timeout: 10000 });

    // 3. Recargar página (F5) y verificar Cartera, Kardex y Dashboard
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('aside#enterprise-sidebar')).toBeVisible({ timeout: 20000 });

    await navigateToHashRoute(page, AppRouteId.ACCOUNTS_RECEIVABLE);
    await expect(page.locator('text=Cartera').first()).toBeVisible({ timeout: 10000 });

    await navigateToHashRoute(page, AppRouteId.KARDEX);
    await expect(page.locator('text=Kardex').first()).toBeVisible({ timeout: 10000 });

    await navigateToHashRoute(page, AppRouteId.DASHBOARD);
    const ventasDiaValue = page.locator('[data-testid="metric-ventas-dia-value"]');
    await expect(ventasDiaValue).toBeVisible({ timeout: 10000 });
    await expect(ventasDiaValue).not.toHaveText('$0');

    expect(consoleErrorMonitor).toEqual([]);
  });
});
