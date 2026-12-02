-- Migración T-053-09: Índices Compuestos para Aceleración de WMS, Kardex y FEFO
-- Elimina Sequential Scans en wms_movements, wms_batches, wms_stock y movimientos_custodia.
--
-- NOTA PARA PRODUCCIÓN (Zero-Downtime / Lock-Free):
-- Supabase CLI / migraciones transaccionales ejecutan dentro de BEGIN...COMMIT, donde
-- PostgreSQL prohíbe CREATE INDEX CONCURRENTLY. Para aplicar sin bloquear escrituras en
-- tablas con alto tráfico en producción, ejecutar manualmente fuera de transacción:
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_wms_movements_tenant_created_id
--     ON public.wms_movements (tenant_id, created_at DESC, id DESC);
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_wms_batches_tenant_fefo
--     ON public.wms_batches (tenant_id, expiration_date ASC);
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_wms_stock_tenant_warehouse_sku
--     ON public.wms_stock (tenant_id, warehouse_id, sku);
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_movimientos_custodia_empresa_fecha_id
--     ON public.movimientos_custodia (empresa_id, fecha_movimiento DESC, id DESC);

-- 1. Kardex paginado por Keyset (Cursor Pagination) y auditoría reciente
CREATE INDEX IF NOT EXISTS idx_wms_movements_tenant_created_id
  ON public.wms_movements (tenant_id, created_at DESC, id DESC);

-- 2. Ordenamiento FEFO (First Expired, First Out) acelerado por Index Scan
CREATE INDEX IF NOT EXISTS idx_wms_batches_tenant_fefo
  ON public.wms_batches (tenant_id, expiration_date ASC);

-- Índice parcial FEFO para lotes activos con saldo positivo
CREATE INDEX IF NOT EXISTS idx_wms_batches_tenant_fefo_active
  ON public.wms_batches (tenant_id, sku, expiration_date ASC)
  WHERE status = 'ACTIVE' AND current_quantity > 0;

-- 3. Consultas frías de stock granular por bodega y SKU (< 50ms p95)
CREATE INDEX IF NOT EXISTS idx_wms_stock_tenant_warehouse_sku
  ON public.wms_stock (tenant_id, warehouse_id, sku);

-- 4. Historial de movimientos de custodia 3PL (si la tabla existe en el esquema)
DO $$
BEGIN
  IF to_regclass('public.movimientos_custodia') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_movimientos_custodia_empresa_fecha_id
      ON public.movimientos_custodia (empresa_id, fecha_movimiento DESC, id DESC);
  END IF;
END
$$;
