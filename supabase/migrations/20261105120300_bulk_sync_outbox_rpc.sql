-- Migración T-053-16: RPC Bulk Sync Outbox con OCC Delta-Merge Atómico Relativo
-- Aplica mutaciones algebraicas relativas (stock_disponible = stock_disponible + p_delta)
-- y valida identidad multi-tenant mediante public.get_tenant_id().

CREATE OR REPLACE FUNCTION public.rpc_bulk_sync_outbox(
  p_tenant_id UUID,
  p_transactions JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_tenant UUID := public.get_tenant_id();
  v_tx JSONB;
  v_tipo TEXT;
  v_warehouse_id UUID;
  v_sku VARCHAR;
  v_delta DECIMAL;
  v_processed INTEGER := 0;
BEGIN
  IF v_auth_tenant IS NULL OR p_tenant_id IS DISTINCT FROM v_auth_tenant THEN
    RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
  END IF;

  IF p_transactions IS NULL OR jsonb_typeof(p_transactions) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_OUTBOX_BATCH: Se requiere un arreglo JSONB de transacciones.';
  END IF;

  FOR v_tx IN SELECT * FROM jsonb_array_elements(p_transactions)
  LOOP
    v_tipo := COALESCE(v_tx->>'tipoOperacion', v_tx->>'tipo', '');

    IF v_tipo = 'ACTUALIZACION_STOCK_DELTA' THEN
      v_warehouse_id := (v_tx->'payload'->>'warehouseId')::UUID;
      v_sku := COALESCE(v_tx->'payload'->>'sku', v_tx->>'entidadId');
      v_delta := COALESCE((v_tx->'payload'->>'delta')::DECIMAL, 0);

      -- Mutación algebraica relativa atómica en servidor (erradica lost updates)
      UPDATE public.wms_stock
         SET quantity = GREATEST(0, quantity + v_delta),
             updated_at = NOW()
       WHERE tenant_id = v_auth_tenant
         AND warehouse_id = v_warehouse_id
         AND sku = v_sku;
    END IF;

    v_processed := v_processed + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'tenant_id', v_auth_tenant,
    'processed', v_processed
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_bulk_sync_outbox(UUID, JSONB) TO authenticated, service_role;
