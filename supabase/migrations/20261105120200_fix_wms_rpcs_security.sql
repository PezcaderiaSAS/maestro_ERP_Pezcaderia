-- Migración T-053-16: Blindaje de Seguridad Multi-Tenant en RPCs WMS con public.get_tenant_id()
-- Rechaza peticiones con p_tenant_id manipulado con código P0001: Unauthorized tenant mismatch.

CREATE OR REPLACE FUNCTION public.get_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')::UUID,
    NULLIF(auth.jwt() -> 'user_metadata' ->> 'tenant_id', '')::UUID
  );
$$;

-- 1. Traslado de Stock entre Bodegas con verificación estricta de tenant_id
CREATE OR REPLACE FUNCTION public.rpc_transfer_stock(
    p_tenant_id UUID,
    p_branch_id UUID,
    p_source_warehouse_id UUID,
    p_target_warehouse_id UUID,
    p_batch_id UUID,
    p_sku VARCHAR,
    p_quantity DECIMAL,
    p_actor_id UUID,
    p_notes TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth_tenant UUID := public.get_tenant_id();
    v_source_stock_id UUID;
    v_source_quantity DECIMAL;
    v_target_stock_id UUID;
BEGIN
    IF v_auth_tenant IS NULL OR p_tenant_id IS DISTINCT FROM v_auth_tenant THEN
        RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
    END IF;

    SELECT id, quantity INTO v_source_stock_id, v_source_quantity
    FROM public.wms_stock
    WHERE tenant_id = v_auth_tenant
      AND warehouse_id = p_source_warehouse_id
      AND sku = p_sku
      AND (batch_id = p_batch_id OR (batch_id IS NULL AND p_batch_id IS NULL))
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'No existe stock en la bodega de origen para este producto/lote.');
    END IF;

    IF v_source_quantity < p_quantity THEN
        RETURN jsonb_build_object('success', false, 'error', 'Stock insuficiente en la bodega de origen.');
    END IF;

    UPDATE public.wms_stock
    SET quantity = quantity - p_quantity,
        updated_at = NOW()
    WHERE id = v_source_stock_id
      AND tenant_id = v_auth_tenant;

    INSERT INTO public.wms_stock (tenant_id, warehouse_id, batch_id, sku, quantity)
    VALUES (v_auth_tenant, p_target_warehouse_id, p_batch_id, p_sku, p_quantity)
    ON CONFLICT (warehouse_id, batch_id, sku)
    DO UPDATE SET quantity = public.wms_stock.quantity + p_quantity, updated_at = NOW()
    RETURNING id INTO v_target_stock_id;

    INSERT INTO public.wms_movements (
        tenant_id, branch_id, movement_type,
        source_warehouse_id, target_warehouse_id,
        batch_id, sku, quantity, actor_id, notes
    ) VALUES (
        v_auth_tenant, p_branch_id, 'TRANSFER',
        p_source_warehouse_id, p_target_warehouse_id,
        p_batch_id, p_sku, p_quantity, p_actor_id, p_notes
    );

    RETURN jsonb_build_object('success', true, 'message', 'Traslado realizado con éxito.');
END;
$$;

-- 2. Ajustes y Mermas de Despiece con verificación estricta de tenant_id
CREATE OR REPLACE FUNCTION public.rpc_adjust_stock(
    p_tenant_id UUID,
    p_branch_id UUID,
    p_warehouse_id UUID,
    p_batch_id UUID,
    p_sku VARCHAR,
    p_quantity DECIMAL,
    p_movement_type VARCHAR,
    p_actor_id UUID,
    p_notes TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth_tenant UUID := public.get_tenant_id();
    v_stock_id UUID;
    v_current_quantity DECIMAL;
BEGIN
    IF v_auth_tenant IS NULL OR p_tenant_id IS DISTINCT FROM v_auth_tenant THEN
        RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
    END IF;

    SELECT id, quantity INTO v_stock_id, v_current_quantity
    FROM public.wms_stock
    WHERE tenant_id = v_auth_tenant
      AND warehouse_id = p_warehouse_id
      AND sku = p_sku
      AND (batch_id = p_batch_id OR (batch_id IS NULL AND p_batch_id IS NULL))
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'No existe stock en la bodega para este producto/lote.');
    END IF;

    IF (v_current_quantity + p_quantity) < 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'El ajuste resultaría en stock negativo.');
    END IF;

    UPDATE public.wms_stock
    SET quantity = quantity + p_quantity,
        updated_at = NOW()
    WHERE id = v_stock_id
      AND tenant_id = v_auth_tenant;

    INSERT INTO public.wms_movements (
        tenant_id, branch_id, movement_type,
        source_warehouse_id, target_warehouse_id,
        batch_id, sku, quantity, actor_id, notes
    ) VALUES (
        v_auth_tenant, p_branch_id, p_movement_type,
        p_warehouse_id, p_warehouse_id,
        p_batch_id, p_sku, p_quantity, p_actor_id, p_notes
    );

    RETURN jsonb_build_object('success', true, 'message', 'Ajuste registrado con éxito.');
END;
$$;
