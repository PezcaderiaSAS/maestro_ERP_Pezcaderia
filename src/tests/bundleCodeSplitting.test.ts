import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '../..');

describe('SPEC-053 Fase 1: Bundle Code Splitting, Lazy Routes & Telemetry Deferral', () => {
  it('T-053-01: vite.config.ts define manualChunks para los 6 grupos vendor', () => {
    const viteConfig = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');
    expect(viteConfig).toContain('manualChunks');
    for (const chunk of [
      'vendor-react',
      'vendor-state',
      'vendor-supabase',
      'vendor-ui-icons',
      'vendor-swal',
      'vendor-utils',
    ]) {
      expect(viteConfig).toContain(chunk);
    }
  });

  it('T-053-02: AppRouter.tsx usa React.lazy y Suspense con RouteLoadingFallback', () => {
    const routerContent = fs.readFileSync(path.join(ROOT, 'src/routes/AppRouter.tsx'), 'utf-8');
    expect(routerContent).toContain('lazy(');
    expect(routerContent).toContain('<Suspense fallback={<RouteLoadingFallback />}>');
    expect(fs.existsSync(path.join(ROOT, 'src/components/common/RouteLoadingFallback.tsx'))).toBe(true);
  });

  it('T-053-03: BulkUploadModal.tsx y KardexTable.tsx externalizan exceljs y jspdf vía import() dinámico', () => {
    const bulkModal = fs.readFileSync(path.join(ROOT, 'src/components/BulkUploadModal.tsx'), 'utf-8');
    const kardex = fs.readFileSync(path.join(ROOT, 'src/views/inventory/components/KardexTable.tsx'), 'utf-8');

    expect(bulkModal).not.toMatch(/^\s*import\s+ExcelJS\s+from\s+['"]exceljs['"]/m);
    expect(bulkModal).toContain("import('exceljs')");
    expect(kardex).not.toMatch(/^\s*import\s+jsPDF\s+from\s+['"]jspdf['"]/m);
    expect(kardex).toContain("import('jspdf')");
  });

  it('T-053-04: main.tsx difiere Sentry/LogRocket con requestIdleCallback y App.tsx pre-carga rutas post-login', () => {
    const mainTsx = fs.readFileSync(path.join(ROOT, 'src/main.tsx'), 'utf-8');
    const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');

    expect(mainTsx).not.toMatch(/^\s*import\s+\*\s+as\s+Sentry/m);
    expect(mainTsx).not.toMatch(/^\s*import\s+LogRocket/m);
    expect(mainTsx).toContain('requestIdleCallback');
    expect(mainTsx).toContain("import('@sentry/react')");
    expect(mainTsx).toContain("import('logrocket')");

    expect(appTsx).toContain('requestIdleCallback');
    expect(appTsx).toContain("import('./views/POSView')");
    expect(appTsx).toContain("import('./views/InventoryView')");
  });
});
