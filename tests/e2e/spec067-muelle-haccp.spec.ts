import {
  test,
  expect,
  bootAppWithSeed,
  assertNoHorizontalOverflow,
} from './fixtures/spec067Fixtures';

function computeExpectedYesterdayLocalDate(): string {
  const now = new Date();
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const year = y.getFullYear();
  const month = String(y.getMonth() + 1).padStart(2, '0');
  const day = String(y.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

test.describe('SPEC-067 TASK-067-54: Compras en Muelle & HACCP (ERP-UX-092..100, 096)', () => {
  test.beforeEach(() => {
    test.setTimeout(90000);
  });

  test('Tier 1, 2 & 3: KPIs iniciales (Pendiente, 0,00 kg tabular-nums), Topbar limpio, fecha hoy-1, proveedor select+readonly y Stepper AA (0%)', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/compras_muelle',
      seedOverrides: {
        pezcaderia_dock_purchases: [],
      },
    });

    const view = page.locator('[data-testid="purchases-receiving-view"]');
    await expect(view).toBeVisible();

    // Topbar sin botones POS y con breadcrumb 'Compras & Logística'
    await expect(page.locator('[data-testid="topbar-breadcrumb-domain"]')).toHaveText(
      'Compras & Logística'
    );
    await expect(page.locator('#topbar-btn-comandas-kanban')).toHaveCount(0);
    await expect(page.locator('#topbar-btn-facturar-pos')).toHaveCount(0);

    // Stepper progress bar inicial en 0% y contraste WCAG AA (>= 4.5:1) en etiqueta inactiva PASO 2
    const progressBar = page.locator('[data-testid="wizard-stepper-progress-bar"]');
    expect(await progressBar.evaluate((el) => (el as HTMLElement).style.width)).toBe('0%');

    const step2LabelContrast = await page
      .locator('[data-testid="wizard-step-indicator-2"]')
      .evaluate((btn) => {
        const parseRgb = (str: string) => {
          const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
        };
        const lum = (rgb: number[]) => {
          const a = rgb.map((v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
        };
        const label = Array.from(btn.querySelectorAll('span')).find((s) =>
          s.textContent?.includes('PASO 2')
        );
        const fg = parseRgb(getComputedStyle(label || btn).color);
        const bg = parseRgb(getComputedStyle(btn).backgroundColor);
        const l1 = Math.max(lum(fg), lum(bg));
        const l2 = Math.min(lum(fg), lum(bg));
        return (l1 + 0.05) / (l2 + 0.05);
      });
    expect(step2LabelContrast).toBeGreaterThanOrEqual(4.5);

    // KPIs: TOTAL COMPRAS === 'Pendiente', KILOS NETOS === '0,00 kg' con tabular-nums
    const kpiTotal = page.locator('[data-testid="kpi-total-compras"]');
    const kpiKilos = page.locator('[data-testid="kpi-kilos-netos"]');
    await expect(kpiTotal).toHaveText('Pendiente');
    await expect(kpiTotal).toHaveClass(/tabular-nums/);
    await expect(kpiKilos).toHaveText('0,00 kg');
    await expect(kpiKilos).toHaveClass(/tabular-nums/);

    // Fecha de Faena inicializada en hoy - 1 día local
    const expectedYesterday = computeExpectedYesterdayLocalDate();
    const faenaInput = page.locator('input[data-testid="input-faena-date"]');
    await expect(faenaInput).toHaveValue(expectedYesterday);

    // Select de proveedor muestra Nombre (NIT) y rellena <input id="input-supplier-razon-social" readOnly />
    const supplierSelect = page.locator('select[data-testid="select-supplier"]');
    const optionsText = await supplierSelect.locator('option').allInnerTexts();
    const firstValidIndex = optionsText.findIndex((txt) => txt.includes('NIT:'));
    expect(firstValidIndex).toBeGreaterThan(0);

    const firstOptionVal = await supplierSelect
      .locator('option')
      .nth(firstValidIndex)
      .getAttribute('value');
    expect(firstOptionVal).toBeTruthy();

    await supplierSelect.selectOption(firstOptionVal!);
    const readonlyInput = page.locator('input#input-supplier-razon-social');
    await expect(readonlyInput).toHaveAttribute('readonly', '');
    await expect(readonlyInput).toHaveValue(optionsText[firstValidIndex]);

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 4: Fronteras exactas HACCP (FRESCO 4.0 vs 4.1°C, CONGELADO -18 vs 0°C), Anulación Supervisor (PIN inválido/válido) y Rechazo Furgón', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/compras_muelle',
      seedOverrides: {
        pezcaderia_empleados: [],
      },
    });

    await page.locator('[data-testid="btn-type-fresco"]').click();
    const tempInput = page.locator('[data-testid="input-cava-temp"]');
    const btnNext = page.locator('[data-testid="btn-step1-next"]');
    const stepper2 = page.locator('[data-testid="wizard-step-indicator-2"]');
    const stepper3 = page.locator('[data-testid="wizard-step-indicator-3"]');
    const hardStopPanel = page.locator('[data-testid="haccp-hard-stop-panel"]');
    const badge = page.locator('[data-testid="thermal-traffic-light-badge"]');

    // Frontera exacta FRESCO 4.0°C -> permitido y 0 hard-stop
    await tempInput.fill('4.0');
    await expect(hardStopPanel).toHaveCount(0);
    await expect(btnNext).toBeEnabled();
    await expect(stepper2).toBeEnabled();

    // Frontera exacta FRESCO 4.1°C -> Hard-Stop HACCP y bloqueo de avance
    await tempInput.fill('4.1');
    await expect(hardStopPanel).toBeVisible();
    await expect(badge).toContainText('ALERTA CRÍTICA');
    await expect(btnNext).toBeDisabled();
    await expect(stepper2).toBeDisabled();
    await expect(stepper3).toBeDisabled();

    // CONGELADO: -18°C permitido vs 0°C bloqueado
    await page.locator('[data-testid="btn-type-congelado"]').click();
    await tempInput.fill('-18');
    await expect(hardStopPanel).toHaveCount(0);
    await expect(btnNext).toBeEnabled();

    await tempInput.fill('0');
    await expect(hardStopPanel).toBeVisible();
    await expect(btnNext).toBeDisabled();

    // Flujo de Anulación de Supervisor: PIN 0000 falla; PIN 1234 + motivo >= 5 chars desbloquea
    await page.locator('[data-testid="btn-haccp-open-override"]').click();
    await page.locator('[data-testid="input-haccp-override-code"]').fill('0000');
    await page
      .locator('[data-testid="input-haccp-override-motivo"]')
      .fill('Descarga directa a túnel de congelación');
    await page.locator('[data-testid="btn-haccp-apply-override"]').click();
    await expect(page.locator('[data-testid="haccp-override-error"]')).toBeVisible();
    await expect(btnNext).toBeDisabled();

    await page.locator('[data-testid="input-haccp-override-code"]').fill('1234');
    await page.locator('[data-testid="btn-haccp-apply-override"]').click();
    await expect(page.locator('[data-testid="haccp-override-error"]')).toHaveCount(0);
    await expect(btnNext).toBeEnabled();

    // Flujo de Rechazo Sanitario de Furgón en FRESCO > 4.0°C
    await page.locator('[data-testid="btn-type-fresco"]').click();
    await tempInput.fill('5.5');
    await expect(hardStopPanel).toBeVisible();
    await expect(btnNext).toBeDisabled();

    await page.locator('[data-testid="btn-haccp-reject-truck"]').click();
    const swalPopup = page.locator('.swal2-popup');
    await expect(swalPopup).toBeVisible({ timeout: 5000 });
    await expect(swalPopup).toContainText('Furgón Rechazado por Inocuidad HACCP');
    await swalPopup.locator('.swal2-confirm').click();
    await expect(page.locator('[data-testid="haccp-rejection-notice"]')).toBeVisible();

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 3: [+ Nuevo Proveedor] preserva temperatura (2.5°C), Step 2 (50% + scrollTop 0) -> Step 3 (100%) -> Liquidación actualiza KPIs', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      viewport: { width: 1366, height: 768 },
      hashRoute: '#/compras_muelle',
      seedOverrides: {
        pezcaderia_dock_purchases: [],
      },
    });

    // Diligenciar placa y temperatura 2.5°C antes de crear proveedor rápido
    await page.locator('[data-testid="input-vehicle-plate"]').fill('TRK-905');
    const tempInput = page.locator('[data-testid="input-cava-temp"]');
    await tempInput.fill('2.5');

    // Abrir modal [+ Nuevo Proveedor]
    const openModalBtn = page.locator('[data-testid="btn-open-quick-supplier"]');
    await expect(openModalBtn).toContainText('Nuevo Proveedor');
    await openModalBtn.click();

    const modal = page.locator('[data-testid="quick-supplier-modal"]');
    await expect(modal).toBeVisible();

    await modal.locator('input[placeholder="Ej. 900.123.456-7"]').fill('901.555.777-8');
    await modal
      .locator('input[placeholder="Ej. Pesquera del Pacífico S.A.S."]')
      .fill('Cooperativa Bahía Solano');
    await modal.locator('[data-testid="select-supplier-type"]').selectOption('Cooperativa');
    await modal.locator('button[type="submit"]').click();

    await expect(modal).toHaveCount(0);
    await expect(page.locator('.swal2-container')).toHaveCount(0, { timeout: 5000 });

    // Debe autoseleccionarse en select + input readOnly y conservar temperatura 2.5°C
    const expectedLabel = 'Cooperativa Bahía Solano (NIT: 901.555.777-8)';
    await expect(page.locator('#input-supplier-razon-social')).toHaveValue(expectedLabel);
    const selectedText = await page
      .locator('select[data-testid="select-supplier"] option:checked')
      .innerText();
    expect(selectedText).toBe(expectedLabel);
    await expect(tempInput).toHaveValue('2.5');

    // Simular scroll hacia abajo en <main> antes de continuar a Paso 2
    await page.evaluate(() => {
      const mainEl = document.querySelector('main');
      if (mainEl) mainEl.scrollTop = 350;
    });

    await page.locator('[data-testid="btn-step1-next"]').click();

    // Verificar montaje de Paso 2, barra de progreso 50% y reset de scrollTop === 0
    await expect(page.locator('[data-testid="step2-bascula-canastillas"]')).toBeVisible();
    const progressBar = page.locator('[data-testid="wizard-stepper-progress-bar"]');
    expect(await progressBar.evaluate((el) => (el as HTMLElement).style.width)).toBe('50%');

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const mainEl = document.querySelector('main');
          return mainEl ? mainEl.scrollTop : window.scrollY;
        })
      )
      .toBe(0);

    // Registrar pesada en báscula y avanzar a Paso 3 (100%)
    await page.locator('[data-testid="input-peso-bruto"]').fill('50');
    await page.locator('[data-testid="btn-add-weighing-item"]').click();
    await expect(page.locator('[data-testid="table-partidas-muelle"]')).toBeVisible();

    await page.locator('[data-testid="btn-step2-next"]').click();
    await expect(page.locator('[data-testid="step3-liquidacion-frio"]')).toBeVisible();
    expect(await progressBar.evaluate((el) => (el as HTMLElement).style.width)).toBe('100%');

    // Liquidar recepción en Paso 3 y verificar transición de KPIs desde 'Pendiente' / '0,00 kg'
    await page.locator('[data-testid="btn-confirm-dock-receiving"]').click();
    const swalSuccess = page.locator('.swal2-popup');
    await expect(swalSuccess).toBeVisible({ timeout: 5000 });
    await expect(swalSuccess).toContainText('Recepción en Muelle Exitosa');
    await swalSuccess.locator('.swal2-confirm').click();

    await expect(page.locator('[data-testid="dock-receiving-success-view"]')).toBeVisible();
    await expect(page.locator('[data-testid="kpi-total-compras"]')).toHaveText(/^\$[\d.,]+$/);
    await expect(page.locator('[data-testid="kpi-kilos-netos"]')).not.toHaveText('0,00 kg');

    expect(consoleErrorMonitor).toEqual([]);
  });

  test('Tier 1 & 4 (Móvil 375x812): Compras en Muelle Paso 1, Modal Proveedor y Paso 2 con 0 overflow horizontal', async ({
    page,
    consoleErrorMonitor,
  }) => {
    await bootAppWithSeed(page, {
      viewport: { width: 375, height: 812 },
      hashRoute: '#/compras_muelle',
    });

    await expect(page.locator('[data-testid="purchases-receiving-view"]')).toBeVisible({ timeout: 20000 });
    await assertNoHorizontalOverflow(page, 2);

    // Abrir modal [+ Nuevo Proveedor] en móvil y verificar sin overflow
    await page.locator('[data-testid="btn-open-quick-supplier"]').click();
    const modal = page.locator('[data-testid="quick-supplier-modal"]');
    await expect(modal).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);
    await modal.locator('input[placeholder="Ej. 900.123.456-7"]').fill('901.777.888-1');
    await modal
      .locator('input[placeholder="Ej. Pesquera del Pacífico S.A.S."]')
      .fill('Pesquera Móvil Costa');
    await modal.locator('button[type="submit"]').click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.swal2-container')).toHaveCount(0, { timeout: 5000 });

    await page.locator('[data-testid="input-vehicle-plate"]').fill('MOV-375');
    await page.locator('[data-testid="btn-step1-next"]').click();
    await expect(page.locator('[data-testid="step2-bascula-canastillas"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, 2);

    expect(consoleErrorMonitor).toEqual([]);
  });
});
