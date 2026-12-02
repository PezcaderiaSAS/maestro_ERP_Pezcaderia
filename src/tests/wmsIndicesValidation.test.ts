import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('T-053-09: Validación DDL de Índices Compuestos WMS y FEFO', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261105120000_wms_latency_indices.sql'
  );

  it('existe el archivo de migración 20261105120000_wms_latency_indices.sql', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
  });

  it('define los 4 índices compuestos idempotentes requeridos para eliminar Sequential Scans', () => {
    const sql = fs.readFileSync(migrationPath, 'utf-8');

    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS\s+idx_wms_movements_tenant_created_id/i);
    expect(sql).toContain('(tenant_id, created_at DESC, id DESC)');

    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS\s+idx_wms_batches_tenant_fefo/i);
    expect(sql).toContain('(tenant_id, expiration_date ASC)');

    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS\s+idx_wms_stock_tenant_warehouse_sku/i);
    expect(sql).toContain('(tenant_id, warehouse_id, sku)');

    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS\s+idx_movimientos_custodia_empresa_fecha_id/i);
    expect(sql).toContain('(empresa_id, fecha_movimiento DESC, id DESC)');
  });

  it('incluye documentación explícita de CREATE INDEX CONCURRENTLY para producción', () => {
    const sql = fs.readFileSync(migrationPath, 'utf-8');
    expect(sql).toContain('CREATE INDEX CONCURRENTLY IF NOT EXISTS');
  });
});
