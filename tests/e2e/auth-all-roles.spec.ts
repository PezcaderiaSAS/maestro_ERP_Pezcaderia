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

test.describe('R1 E2E: Inicio de Sesión Real, Persistencia F5 y RBAC para los 9 Roles Canónicos', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90000);
    await installDeterministicSupabaseApiMock(page);
    await seedOperationalBaseWithoutAuth(page);
  });

  for (const account of CANONICAL_E2E_ROLE_ACCOUNTS) {
    test(`Rol "${account.role}" (${account.email}): login UI -> persistencia F5 -> ruta permitida -> bloqueo 403 -> responsive 375px`, async ({
      page,
      consoleErrorMonitor,
    }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto('/', { waitUntil: 'commit' });

      // 1. Login real en LoginView
      await loginViaUi(page, account.email, account.password);

      // 2. Esperar montaje del shell ERP autenticado
      const erpShell = page.locator('aside#enterprise-sidebar, header, main');
      await expect(erpShell.first()).toBeVisible({ timeout: 20000 });

      // Verificar sesión persistida con el rol exacto y tenant activo
      await expect
        .poll(async () => {
          return await page.evaluate(() => {
            const raw = localStorage.getItem('pezcaderia_auth_session');
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return {
              status: parsed?.status,
              rol: parsed?.currentUser?.rol,
              email: parsed?.currentUser?.email,
              tenantId: parsed?.activeTenant?.id,
            };
          });
        })
        .toMatchObject({
          status: 'authenticated',
          rol: account.role,
          email: account.email,
        });

      // 3. Recargar página (F5) y verificar persistencia real de sesión y rol
      await page.reload({ waitUntil: 'commit' });
      await expect(erpShell.first()).toBeVisible({ timeout: 20000 });

      const persistedAfterReload = await page.evaluate(() => {
        const raw = localStorage.getItem('pezcaderia_auth_session');
        return raw ? JSON.parse(raw) : null;
      });
      expect(persistedAfterReload?.status).toBe('authenticated');
      expect(persistedAfterReload?.currentUser?.rol).toBe(account.role);
      expect(persistedAfterReload?.activeTenant?.id).toBeTruthy();

      // 4. Navegar a ruta permitida del rol y confirmar ausencia de 403
      await navigateToHashRoute(page, account.allowedRoute);
      await expect(page.locator('[data-testid="rbac-403-view"]')).toHaveCount(0);

      // En escritorio verificar visibilidad del sidebar para roles dentro del shell estándar
      if (account.role !== 'repartidor') {
        const sidebar = page.locator('aside#enterprise-sidebar');
        await expect(sidebar).toBeVisible({ timeout: 10000 });
        if (account.allowedNavTestId !== 'nav-superadmin') {
          await expect(page.locator(`[data-testid="${account.allowedNavTestId}"]`)).toBeVisible();
        }
      }

      // 5. Navegar a ruta prohibida y verificar guardia HTTP 403 (para todos los roles no-admin)
      if (account.role !== 'admin') {
        await navigateToHashRoute(page, account.forbiddenRoute);
        const view403 = page.locator('[data-testid="rbac-403-view"]');
        await expect(view403).toBeVisible({ timeout: 10000 });
        await expect(view403).toContainText(/403|Acceso Denegado/i);
      }

      // 6. Verificación responsiva Desktop (1366px) y Móvil (375px)
      await navigateToHashRoute(page, account.allowedRoute);
      await assertNoHorizontalOverflow(page);

      await page.setViewportSize({ width: 375, height: 812 });
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page);

      // 7. Cero errores de consola JS / pageerror
      expect(consoleErrorMonitor).toEqual([]);
    });
  }

  test('Portal Repartidor (/repartidor): login autónomo en DriverLoginView, persistencia F5 y vista móvil 375px sin errores', async ({
    page,
    consoleErrorMonitor,
  }) => {
    const driverAccount = CANONICAL_E2E_ROLE_ACCOUNTS.find((a) => a.role === 'repartidor')!;
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/#/repartidor', { waitUntil: 'commit' });

    const portalHeading = page.getByRole('heading', { name: /Portal de Repartidores/i });
    await expect(portalHeading).toBeVisible({ timeout: 15000 });

    await page.locator('input[type="email"]').fill(driverAccount.email);
    await page.locator('input[type="password"]').fill(driverAccount.password);
    await page.getByRole('button', { name: /INICIAR TURNO/i }).click();

    const driverShellOrStatus = page
      .locator('[data-testid="driver-pwa-shell"]')
      .or(page.getByText(/Ruta Activa|Sin Ruta Asignada/i));
    await expect(driverShellOrStatus.first()).toBeVisible({
      timeout: 15000,
    });

    await page.reload({ waitUntil: 'commit' });
    await expect(driverShellOrStatus.first()).toBeVisible({ timeout: 15000 });
    await expect(portalHeading).toHaveCount(0);

    // Repartidor bloqueado de /despachos si autenticado en ERP (o regresa a LoginView ERP si solo es sesión PWA)
    await navigateToHashRoute(page, AppRouteId.DISPATCHES);
    await expect(
      page
        .locator('[data-testid="rbac-403-view"], h1:has-text("Portal de Repartidores"), button:has-text("Ingresar al Sistema")')
        .first()
    ).toBeVisible({ timeout: 10000 });

    await assertNoHorizontalOverflow(page);
    expect(consoleErrorMonitor).toEqual([]);
  });
});
