import { test, expect, bootAuthenticatedApp } from './fixtures/testFixtures';
import { SEED_DATA as CASH_SEED_DATA } from '../../src/dev/seeds/seedCash';

function readScopedOrLegacyLocalStorage(key: string): string | null {
  return localStorage.getItem(`${key}::tenant-01`) ?? localStorage.getItem(key);
}

test.describe('Caja - Flujo de Egresos, Traslados y Arqueo (FASE 7)', () => {
  test.beforeEach(async ({ page }) => {
    await bootAuthenticatedApp(page, {
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/caja',
      seedOverrides: {
        ...CASH_SEED_DATA,
      },
    });
    await expect(page.locator('[data-testid="btn-egreso-rapido"]')).toBeVisible({ timeout: 15000 });
  });

  test('Debe registrar un egreso rápido correctamente', async ({ page }) => {
    // 1. Clic en botón de registrar egreso
    await page.click('[data-testid="btn-egreso-rapido"]');

    // 2. Esperar que SweetAlert aparezca y llenar datos
    await expect(page.locator('.swal2-popup')).toBeVisible();
    await page.selectOption('#swal-metodo', 'EFECTIVO');
    await page.fill('#swal-monto', '15000');
    await page.fill('#swal-concepto', 'Compra de papelería');

    // 3. Confirmar
    await page.click('.swal2-confirm');

    // 4. Validar mensaje de éxito
    await expect(page.locator('.swal2-title')).toHaveText(/Éxito|Egreso/i);
    await expect(page.locator('.swal2-popup')).toBeHidden({ timeout: 5000 });

    // 5. Validar estado en localStorage (tenant-scoped o legacy)
    const movimientosStr = await page.evaluate(() => {
      return localStorage.getItem('pezcaderia_movimientos_caja::tenant-01') ?? localStorage.getItem('pezcaderia_movimientos_caja');
    });
    const movimientos = JSON.parse(movimientosStr || '[]');
    expect(movimientos.length).toBeGreaterThan(3);
    const lastMov = movimientos[movimientos.length - 1];
    expect(lastMov.monto).toBe(15000);
    expect(lastMov.concepto).toBe('Compra de papelería');
    expect(lastMov.tipo).toBe('EGRESO_GASTO');
  });

  test('Debe realizar un traslado de dinero correctamente a otra caja abierta', async ({ page }) => {
    // 1. Clic en botón de trasladar dinero
    await page.click('[data-testid="btn-traslado-dinero"]');

    // 2. Esperar modal de traslado
    const modalTitle = page.locator('h2', { hasText: 'Traslado de Dinero' });
    await expect(modalTitle).toBeVisible();

    // 3. Llenar formulario
    await page.selectOption('[data-testid="select-metodo-traslado"]', 'EFECTIVO');
    await page.selectOption('[data-testid="select-caja-destino"]', 'caja-test-mayor');
    await page.fill('[data-testid="input-monto-traslado"]', '100000');
    await page.fill('[data-testid="input-concepto-traslado"]', 'Remesa a caja fuerte');

    // 4. Procesar
    await page.click('[data-testid="btn-procesar-traslado"]');

    // 5. Confirmar en SweetAlert
    await expect(page.locator('.swal2-title')).toHaveText(/¿Confirmar traslado\?/i);
    await page.click('.swal2-confirm');

    // 6. Validar mensaje de éxito
    await expect(page.locator('.swal2-title')).toHaveText(/¡Traslado Exitoso!/i);
    await expect(page.locator('.swal2-popup')).toBeHidden({ timeout: 5000 });

    // 7. Validar estado en localStorage
    const trasladosStr = await page.evaluate(() => {
      return localStorage.getItem('pezcaderia_traslados_dinero::tenant-01') ?? localStorage.getItem('pezcaderia_traslados_dinero');
    });
    const traslados = JSON.parse(trasladosStr || '[]');
    expect(traslados.length).toBe(1);
    expect(traslados[0].monto).toBe(100000);
    expect(traslados[0].cajaOrigenId).toBe('caja-test-menor');
    expect(traslados[0].cajaDestinoId).toBe('caja-test-mayor');

    const turnosStr = await page.evaluate(() => {
      return localStorage.getItem('pezcaderia_turnos_caja::tenant-01') ?? localStorage.getItem('pezcaderia_turnos_caja');
    });
    const turnos = JSON.parse(turnosStr || '[]');
    const turnoOrigen = turnos.find((t: any) => t.cajaId === 'caja-test-menor');
    const turnoDestino = turnos.find((t: any) => t.cajaId === 'caja-test-mayor');

    expect(turnoOrigen.totalEfectivo).toBe(255000 - 100000);
    expect(turnoDestino.totalEfectivo).toBe(1000000 + 100000);
  });

  test('Debe requerir justificación obligatoria (RN-44) si el arqueo tiene descuadre', async ({ page }) => {
    // 1. Iniciar cierre de caja
    await page.click('[data-testid="btn-cierre-caja"]');

    // 2. Esperar modal de arqueo (Stepper 3 pasos)
    await expect(page.locator('h2', { hasText: 'Arqueo y Cierre de Caja' })).toBeVisible();

    // 3. Ingresar 2 billetes de $100k + 1 de $50k = $250.000 (teórico $255.000 -> -5000; probamos $240.000 -> -15000 para superar tolerancia de $5.000)
    await page.fill('#input-denom-billetes100k', '2');
    await page.fill('#input-denom-billetes20k', '2'); // 240.000 vs 255.000 (-15.000)

    // Avanzar al Paso 3 (Cuadre y Cierre)
    await page.click('[data-testid="step-btn-3"]');

    // 4. Intentar confirmar sin justificación
    await page.click('[data-testid="btn-confirmar-arqueo"]');

    // 5. Validar que SweetAlert pide justificación
    await expect(page.locator('.swal2-title')).toHaveText(/Justificación Obligatoria|Error/i);
    await expect(page.locator('.swal2-html-container')).toContainText(/Debe justificar/i);
    await page.click('.swal2-confirm');

    // 6. Ingresar justificación
    await page.fill('[data-testid="input-justificacion-arqueo"]', 'Se detectó faltante de un billete falso reportado a gerencia');

    // 7. Confirmar de nuevo
    await page.click('[data-testid="btn-confirmar-arqueo"]');

    // 8. Confirmar advertencia final
    await expect(page.locator('.swal2-title')).toHaveText(/¿Confirmar cierre de caja\?|¿Confirmar Arqueo/i);
    await page.click('.swal2-confirm');

    // 9. Validar éxito
    await expect(page.locator('.swal2-title')).toHaveText(/Turno Cerrado|Caja Cerrada|Cierre Exitoso/i);
    await expect(page.locator('.swal2-popup')).toBeHidden({ timeout: 5000 });

    // 10. Validar localStorage turno CERRADO y diferencia guardada
    const turnosStr = await page.evaluate(() => {
      return localStorage.getItem('pezcaderia_turnos_caja::tenant-01') ?? localStorage.getItem('pezcaderia_turnos_caja');
    });
    const turnos = JSON.parse(turnosStr || '[]');
    const turnoCerrado = turnos.find((t: any) => t.cajaId === 'caja-test-menor');

    expect(turnoCerrado.estado).toBe('CERRADO');
    expect(turnoCerrado.diferenciaEfectivo).toBe(-15000);
    expect(turnoCerrado.justificacion).toBe('Se detectó faltante de un billete falso reportado a gerencia');
  });
});
