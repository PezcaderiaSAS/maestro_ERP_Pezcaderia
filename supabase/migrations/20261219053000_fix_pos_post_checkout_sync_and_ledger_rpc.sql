-- Fix post-checkout Supabase sync errors on scuhyfvnnkuivruiaxqx:
-- 1. Add missing 'PAGADO' value to public.estado_pedido enum
-- 2. Seed canonical PUC accounts for tenant-01 and tenant-03
-- 3. Create public.record_ledger_transaction(p_entries jsonb) RPC
-- 4. Harden public.rpc_emitir_comanda_pos against codigo_preventa collisions (preserving stock_bodegas without sb.id)

ALTER TYPE public.estado_pedido ADD VALUE IF NOT EXISTS 'PAGADO';

-- Seed canonical PUC accounts (UUIDs match toCanonicalUuid('<tenantSlug>:<code>', 'accounts'))
INSERT INTO public.accounts (id, tenant_id, code, name, type, is_active) VALUES
  ('05dab803-1e65-5344-b7f8-ce51b49f9aca', 'accacb62-80ed-5748-87c4-604bcf3b9aa4', '1105', 'Caja General', 'ASSET', true),
  ('298f6260-6a4c-5bc0-992f-164a37debbf8', 'accacb62-80ed-5748-87c4-604bcf3b9aa4', '1110', 'Bancos y Medios Digitales', 'ASSET', true),
  ('b7841898-abce-5e40-ba74-9f937afc6e3f', 'accacb62-80ed-5748-87c4-604bcf3b9aa4', '1305', 'Clientes Nacionales (Cartera)', 'ASSET', true),
  ('b5a47c51-6785-5a81-baea-97e966b915aa', 'accacb62-80ed-5748-87c4-604bcf3b9aa4', '1435', 'Inventarios de Mercancías', 'ASSET', true),
  ('988d4aee-23d2-5b0a-b76a-1ebe71890b2e', 'accacb62-80ed-5748-87c4-604bcf3b9aa4', '4135', 'Ingresos Comercio al por Mayor y Menor', 'REVENUE', true),
  ('d2ae1651-b823-517c-8705-8c0763412e95', 'accacb62-80ed-5748-87c4-604bcf3b9aa4', '5105', 'Gastos de Personal', 'EXPENSE', true),
  ('4510bee6-15b8-5ac6-a12d-787881d8ee50', 'accacb62-80ed-5748-87c4-604bcf3b9aa4', '5195', 'Gastos Operativos Diversos', 'EXPENSE', true),
  ('e944fe38-8d80-5f79-a2b8-5d39c3ac5591', 'accacb62-80ed-5748-87c4-604bcf3b9aa4', '6135', 'Costo de Ventas', 'EXPENSE', true),
  ('9e34a9f2-20da-54f6-8b21-614b9c8ac558', '877a86a9-2828-56ca-bbec-3ecfed673951', '1105', 'Caja General', 'ASSET', true),
  ('30b9a391-e6c0-5a7e-af8a-6d6f12879d9c', '877a86a9-2828-56ca-bbec-3ecfed673951', '1110', 'Bancos y Medios Digitales', 'ASSET', true),
  ('84caec4e-2b5f-5e48-9de8-c2a498c81162', '877a86a9-2828-56ca-bbec-3ecfed673951', '1305', 'Clientes Nacionales (Cartera)', 'ASSET', true),
  ('0b1c140b-964d-5c19-a7d2-2404e8ea85eb', '877a86a9-2828-56ca-bbec-3ecfed673951', '1435', 'Inventarios de Mercancías', 'ASSET', true),
  ('1d505e78-e013-5508-82c5-1fb61aa8fbee', '877a86a9-2828-56ca-bbec-3ecfed673951', '4135', 'Ingresos Comercio al por Mayor y Menor', 'REVENUE', true),
  ('76fba5d1-94df-562e-9164-5d5f1da4ab5e', '877a86a9-2828-56ca-bbec-3ecfed673951', '5105', 'Gastos de Personal', 'EXPENSE', true),
  ('6fb56d69-4802-56a7-a40f-5bd8865e993e', '877a86a9-2828-56ca-bbec-3ecfed673951', '5195', 'Gastos Operativos Diversos', 'EXPENSE', true),
  ('155caacb-1f48-5cf1-9a6c-1054aead211e', '877a86a9-2828-56ca-bbec-3ecfed673951', '6135', 'Costo de Ventas', 'EXPENSE', true)
ON CONFLICT (id) DO NOTHING;

-- Atomic double-entry accounting RPC
CREATE OR REPLACE FUNCTION public.record_ledger_transaction(p_entries jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_tenant_id UUID;
    v_total_debit NUMERIC(14,2) := 0;
    v_total_credit NUMERIC(14,2) := 0;
    v_entry JSONB;
    v_inserted_count INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'P0001';
    END IF;

    IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' OR jsonb_array_length(p_entries) = 0 THEN
        RAISE EXCEPTION 'p_entries must be a non-empty JSON array' USING ERRCODE = '22023';
    END IF;

    v_tenant_id := public.get_tenant_id();
    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'Tenant context not resolved' USING ERRCODE = 'P0001';
    END IF;

    SELECT
        COALESCE(SUM(COALESCE((elem ->> 'debit')::numeric, 0)), 0),
        COALESCE(SUM(COALESCE((elem ->> 'credit')::numeric, 0)), 0)
    INTO v_total_debit, v_total_credit
    FROM jsonb_array_elements(p_entries) AS elem;

    IF ABS(v_total_debit - v_total_credit) > 0.01 THEN
        RAISE EXCEPTION 'Asiento contable desequilibrado (debito=%, credito=%)', v_total_debit, v_total_credit
            USING ERRCODE = '22023';
    END IF;

    FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries)
    LOOP
        INSERT INTO public.ledger_entries (
            tenant_id,
            account_id,
            reference_type,
            reference_id,
            debit,
            credit,
            description,
            branch_id,
            created_by
        ) VALUES (
            v_tenant_id,
            (v_entry ->> 'account_id')::uuid,
            COALESCE(NULLIF(trim(v_entry ->> 'reference_type'), ''), 'SALE'),
            COALESCE(NULLIF(trim(v_entry ->> 'reference_id'), ''), gen_random_uuid()::text),
            COALESCE((v_entry ->> 'debit')::numeric, 0),
            COALESCE((v_entry ->> 'credit')::numeric, 0),
            NULLIF(trim(v_entry ->> 'description'), ''),
            COALESCE(NULLIF(trim(v_entry ->> 'branch_id'), ''), '1'),
            COALESCE(NULLIF(trim(v_entry ->> 'created_by'), ''), 'sistema')
        );
        v_inserted_count := v_inserted_count + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'ok', true,
        'tenant_id', v_tenant_id,
        'inserted_count', v_inserted_count,
        'total_debit', v_total_debit,
        'total_credit', v_total_credit
    );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.record_ledger_transaction(jsonb) TO authenticated, service_role;

-- Harden rpc_emitir_comanda_pos against codigo_preventa collisions (preserving stock_bodegas query without sb.id)
CREATE OR REPLACE FUNCTION public.rpc_emitir_comanda_pos(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_tenant_id UUID;
    v_bodega_id UUID;
    v_prefactura_id UUID;
    v_codigo_preventa TEXT;
    v_year_text TEXT := to_char(now(), 'YYYY');
    v_next_seq INTEGER := 1001;
    v_vendedor_id UUID;
    v_vendedor_codigo TEXT;
    v_vendedor_nombre TEXT;
    v_terminal_id TEXT;
    v_cliente_documento TEXT;
    v_cliente_nombre TEXT;
    v_observaciones TEXT;
    v_subtotal NUMERIC(14,2) := 0;
    v_descuento_total NUMERIC(14,2) := 0;
    v_total NUMERIC(14,2) := 0;
    v_items JSONB;
    v_req RECORD;
    v_stock RECORD;
    v_disponible NUMERIC(14,3);
    v_control_inventario BOOLEAN;
    v_item JSONB;
    v_item_qty NUMERIC(14,3);
    v_item_precio_lista NUMERIC(14,2);
    v_item_desc_pct NUMERIC(5,2);
    v_item_precio_final NUMERIC(14,2);
    v_item_subtotal NUMERIC(14,2);
    v_item_sku TEXT;
BEGIN
    v_tenant_id := NULLIF(COALESCE(p_payload ->> 'tenantId', p_payload ->> 'tenant_id'), '')::UUID;

    IF auth.uid() IS NULL OR v_tenant_id IS NULL OR NOT public.user_belongs_to_tenant(v_tenant_id) THEN
        RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
    END IF;

    v_bodega_id := NULLIF(COALESCE(p_payload ->> 'bodegaId', p_payload ->> 'bodega_id'), '')::UUID;
    IF v_bodega_id IS NULL THEN
        SELECT b.id INTO v_bodega_id
        FROM public.bodegas b
        WHERE b.tenant_id = v_tenant_id
          AND COALESCE(b.activa, true) = true
        ORDER BY (CASE WHEN UPPER(COALESCE(b.tipo, '')) = 'PRINCIPAL' OR b.nombre ILIKE '%principal%' THEN 0 ELSE 1 END),
                 b.creado_en ASC NULLS LAST
        LIMIT 1;
    END IF;

    IF v_bodega_id IS NULL THEN
        RETURN jsonb_build_object(
            'ok', false,
            'codigoError', 'BODEGA_NO_ENCONTRADA',
            'error', 'No se encontró una bodega activa para emitir la comanda'
        );
    END IF;

    v_items := p_payload -> 'items';
    IF v_items IS NULL OR jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN
        RETURN jsonb_build_object(
            'ok', false,
            'codigoError', 'ITEMS_VACIOS',
            'error', 'La comanda debe incluir al menos un producto'
        );
    END IF;

    -- Paso 1: Bloqueo pesimista determinístico (sku ASC) y validación integral antes de mutar
    FOR v_req IN
        SELECT
            COALESCE(NULLIF(trim(elem ->> 'sku'), ''), trim(elem ->> 'productoId')) AS item_sku,
            MAX(NULLIF(trim(elem ->> 'productoId'), '')) AS item_producto_id,
            SUM(COALESCE((elem ->> 'cantidad')::NUMERIC(14,3), 0)) AS total_qty
        FROM jsonb_array_elements(v_items) AS elem
        GROUP BY 1
        ORDER BY 1 ASC
    LOOP
        IF v_req.item_sku IS NULL OR v_req.item_sku = '' OR v_req.total_qty <= 0 THEN
            RETURN jsonb_build_object(
                'ok', false,
                'codigoError', 'ITEM_INVALIDO',
                'error', 'Todos los ítems de la comanda deben tener SKU/producto y cantidad positiva'
            );
        END IF;

        v_control_inventario := true;
        SELECT COALESCE(pc.control_inventario, true)
        INTO v_control_inventario
        FROM public.productos_catalogo pc
        WHERE pc.tenant_id = v_tenant_id
          AND pc.deleted_at IS NULL
          AND (
              pc.sku = v_req.item_sku
              OR pc.id::TEXT = v_req.item_sku
              OR (v_req.item_producto_id IS NOT NULL AND pc.id::TEXT = v_req.item_producto_id)
          )
        ORDER BY (CASE WHEN pc.sku = v_req.item_sku THEN 0 ELSE 1 END)
        LIMIT 1;
        IF NOT FOUND THEN
            v_control_inventario := true;
        END IF;

        IF v_control_inventario THEN
            SELECT sb.cantidad, sb.stock_reservado
            INTO v_stock
            FROM public.stock_bodegas sb
            WHERE sb.tenant_id = v_tenant_id
              AND sb.bodega_id = v_bodega_id
              AND sb.sku = v_req.item_sku
            FOR UPDATE;

            IF NOT FOUND THEN
                RETURN jsonb_build_object(
                    'ok', false,
                    'codigoError', 'STOCK_INSUFICIENTE',
                    'error', 'Stock disponible insuficiente (0 uds)'
                );
            END IF;

            v_disponible := GREATEST(0, COALESCE(v_stock.cantidad, 0) - COALESCE(v_stock.stock_reservado, 0));
            IF v_disponible < v_req.total_qty THEN
                RETURN jsonb_build_object(
                    'ok', false,
                    'codigoError', 'STOCK_INSUFICIENTE',
                    'error', 'Stock disponible insuficiente (' || trim(to_char(v_disponible, 'FM999999990.###')) || ' uds)'
                );
            END IF;
        END IF;
    END LOOP;

    v_prefactura_id := COALESCE(
        NULLIF(COALESCE(p_payload ->> 'id', p_payload ->> 'prefacturaId'), '')::UUID,
        gen_random_uuid()
    );
    v_codigo_preventa := NULLIF(trim(COALESCE(p_payload ->> 'codigoPreventa', p_payload ->> 'codigo_preventa')), '');

    -- Garantizar código único por tenant ante contadores locales reiniciados o concurrencia
    IF v_codigo_preventa IS NULL OR EXISTS (
        SELECT 1
        FROM public.pos_prefacturas pf
        WHERE pf.tenant_id = v_tenant_id
          AND pf.codigo_preventa = v_codigo_preventa
    ) THEN
        SELECT COALESCE(
            MAX(
                CASE
                    WHEN pf.codigo_preventa ~ ('^PRE-' || v_year_text || '-[0-9]+$')
                    THEN substring(pf.codigo_preventa FROM '^PRE-[0-9]{4}-([0-9]+)$')::INTEGER
                    ELSE NULL
                END
            ),
            1000
        ) + 1
        INTO v_next_seq
        FROM public.pos_prefacturas pf
        WHERE pf.tenant_id = v_tenant_id;

        LOOP
            v_codigo_preventa := 'PRE-' || v_year_text || '-' || lpad(v_next_seq::text, 5, '0');
            EXIT WHEN NOT EXISTS (
                SELECT 1
                FROM public.pos_prefacturas pf
                WHERE pf.tenant_id = v_tenant_id
                  AND pf.codigo_preventa = v_codigo_preventa
            );
            v_next_seq := v_next_seq + 1;
        END LOOP;
    END IF;

    v_vendedor_codigo := NULLIF(trim(COALESCE(p_payload ->> 'vendedorCodigo', p_payload ->> 'vendedor_codigo', p_payload ->> 'vendedorId')), '');
    BEGIN
        v_vendedor_id := NULLIF(COALESCE(p_payload ->> 'vendedorId', p_payload ->> 'vendedor_id'), '')::UUID;
    EXCEPTION WHEN invalid_text_representation THEN
        v_vendedor_id := auth.uid();
    END;
    IF v_vendedor_id IS NULL THEN
        v_vendedor_id := auth.uid();
    END IF;

    v_vendedor_nombre := COALESCE(NULLIF(trim(COALESCE(p_payload ->> 'vendedorNombre', p_payload ->> 'vendedor_nombre')), ''), 'VENDEDOR');
    v_terminal_id := COALESCE(NULLIF(trim(COALESCE(p_payload ->> 'terminalId', p_payload ->> 'terminal_id')), ''), 'MOSTRADOR-01');
    v_cliente_documento := NULLIF(trim(COALESCE(p_payload ->> 'clienteDocumento', p_payload ->> 'cliente_documento')), '');
    v_cliente_nombre := NULLIF(trim(COALESCE(p_payload ->> 'clienteNombre', p_payload ->> 'cliente_nombre')), '');
    v_observaciones := NULLIF(trim(COALESCE(p_payload ->> 'observaciones', p_payload ->> 'notas')), '');

    v_subtotal := COALESCE((p_payload ->> 'subtotal')::NUMERIC(14,2), 0);
    v_descuento_total := COALESCE((p_payload ->> 'descuentoTotal')::NUMERIC(14,2), (p_payload ->> 'descuento_total')::NUMERIC(14,2), 0);
    v_total := COALESCE((p_payload ->> 'total')::NUMERIC(14,2), 0);

    INSERT INTO public.pos_prefacturas (
        id,
        tenant_id,
        bodega_id,
        codigo_preventa,
        vendedor_id,
        vendedor_codigo,
        vendedor_nombre,
        terminal_id,
        cliente_documento,
        cliente_nombre,
        subtotal,
        descuento_total,
        total,
        estado,
        hard_hold_activo,
        observaciones
    ) VALUES (
        v_prefactura_id,
        v_tenant_id,
        v_bodega_id,
        v_codigo_preventa,
        v_vendedor_id,
        v_vendedor_codigo,
        v_vendedor_nombre,
        v_terminal_id,
        v_cliente_documento,
        v_cliente_nombre,
        v_subtotal,
        v_descuento_total,
        v_total,
        'PENDIENTE_COBRO',
        true,
        v_observaciones
    );

    -- Paso 2: Insertar ítems e incrementar stock_reservado atómicamente
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
        v_item_qty := COALESCE((v_item ->> 'cantidad')::NUMERIC(14,3), 0);
        v_item_precio_lista := COALESCE((v_item ->> 'precioLista')::NUMERIC(14,2), (v_item ->> 'precio_lista')::NUMERIC(14,2), 0);
        v_item_desc_pct := COALESCE((v_item ->> 'descuentoPct')::NUMERIC(5,2), (v_item ->> 'descuento_pct')::NUMERIC(5,2), 0);
        v_item_precio_final := COALESCE((v_item ->> 'precioFinal')::NUMERIC(14,2), (v_item ->> 'precio_final')::NUMERIC(14,2), v_item_precio_lista);
        v_item_subtotal := COALESCE((v_item ->> 'subtotal')::NUMERIC(14,2), round(v_item_precio_final * v_item_qty, 2));
        v_item_sku := COALESCE(NULLIF(trim(v_item ->> 'sku'), ''), trim(v_item ->> 'productoId'));

        INSERT INTO public.pos_items_prefactura (
            prefactura_id,
            tenant_id,
            producto_id,
            sku,
            nombre,
            cantidad,
            precio_lista,
            descuento_pct,
            precio_final,
            subtotal,
            lote_id
        ) VALUES (
            v_prefactura_id,
            v_tenant_id,
            COALESCE(NULLIF(trim(v_item ->> 'productoId'), ''), v_item_sku),
            v_item_sku,
            COALESCE(NULLIF(trim(v_item ->> 'nombre'), ''), v_item_sku),
            v_item_qty,
            v_item_precio_lista,
            v_item_desc_pct,
            v_item_precio_final,
            v_item_subtotal,
            NULLIF(trim(v_item ->> 'loteId'), '')
        );
    END LOOP;

    FOR v_req IN
        SELECT
            COALESCE(NULLIF(trim(elem ->> 'sku'), ''), trim(elem ->> 'productoId')) AS item_sku,
            MAX(NULLIF(trim(elem ->> 'productoId'), '')) AS item_producto_id,
            SUM(COALESCE((elem ->> 'cantidad')::NUMERIC(14,3), 0)) AS total_qty
        FROM jsonb_array_elements(v_items) AS elem
        GROUP BY 1
        ORDER BY 1 ASC
    LOOP
        v_control_inventario := true;
        SELECT COALESCE(pc.control_inventario, true)
        INTO v_control_inventario
        FROM public.productos_catalogo pc
        WHERE pc.tenant_id = v_tenant_id
          AND pc.deleted_at IS NULL
          AND (
              pc.sku = v_req.item_sku
              OR pc.id::TEXT = v_req.item_sku
              OR (v_req.item_producto_id IS NOT NULL AND pc.id::TEXT = v_req.item_producto_id)
          )
        ORDER BY (CASE WHEN pc.sku = v_req.item_sku THEN 0 ELSE 1 END)
        LIMIT 1;
        IF NOT FOUND THEN
            v_control_inventario := true;
        END IF;

        IF v_control_inventario THEN
            UPDATE public.stock_bodegas
            SET stock_reservado = stock_reservado + v_req.total_qty,
                updated_at = now()
            WHERE tenant_id = v_tenant_id
              AND bodega_id = v_bodega_id
              AND sku = v_req.item_sku;
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'ok', true,
        'prefactura_id', v_prefactura_id,
        'codigo_preventa', v_codigo_preventa,
        'bodega_id', v_bodega_id,
        'estado', 'PENDIENTE_COBRO'
    );
END;
$function$;
