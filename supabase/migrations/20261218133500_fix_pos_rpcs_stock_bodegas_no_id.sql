-- ==============================================================================
-- FIX RPCs POS: public.stock_bodegas usa clave compuesta sin columna id
-- Corrige "column sb.id does not exist" en rpc_emitir_comanda_pos y rpc_cobrar_comanda_pos
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.rpc_emitir_comanda_pos(
    p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_tenant_id UUID;
    v_bodega_id UUID;
    v_prefactura_id UUID;
    v_codigo_preventa TEXT;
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
    v_codigo_preventa := COALESCE(
        NULLIF(trim(COALESCE(p_payload ->> 'codigoPreventa', p_payload ->> 'codigo_preventa')), ''),
        'PRE-' || to_char(now(), 'YYYY') || '-' || lpad((floor(random() * 90000) + 10000)::text, 5, '0')
    );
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
$$;

REVOKE ALL ON FUNCTION public.rpc_emitir_comanda_pos(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_emitir_comanda_pos(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_cobrar_comanda_pos(
    p_tenant_id UUID,
    p_prefactura_id UUID,
    p_cajero_id UUID,
    p_factura_id TEXT,
    p_bodega_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_pref RECORD;
    v_bodega_id UUID;
    v_req RECORD;
    v_stock RECORD;
    v_item RECORD;
    v_control_inventario BOOLEAN;
    v_actor_txt TEXT;
BEGIN
    IF auth.uid() IS NULL OR p_tenant_id IS NULL OR NOT public.user_belongs_to_tenant(p_tenant_id) THEN
        RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_pref
    FROM public.pos_prefacturas
    WHERE id = p_prefactura_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Comanda no encontrada');
    END IF;

    IF v_pref.estado IN ('FACTURADA', 'PAGADA', 'DESPACHADA') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'La comanda ya fue cobrada con anterioridad');
    END IF;

    IF v_pref.estado = 'ANULADA' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'No se puede cobrar una comanda anulada');
    END IF;

    IF v_pref.estado NOT IN ('PENDIENTE_COBRO', 'EN_COBRO') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Estado de comanda inválido para cobro: ' || v_pref.estado);
    END IF;

    v_bodega_id := COALESCE(p_bodega_id, v_pref.bodega_id);
    IF v_bodega_id IS NULL THEN
        SELECT b.id INTO v_bodega_id
        FROM public.bodegas b
        WHERE b.tenant_id = p_tenant_id
          AND COALESCE(b.activa, true) = true
        ORDER BY (CASE WHEN UPPER(COALESCE(b.tipo, '')) = 'PRINCIPAL' OR b.nombre ILIKE '%principal%' THEN 0 ELSE 1 END),
                 b.creado_en ASC NULLS LAST
        LIMIT 1;
    END IF;

    IF v_bodega_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'No se encontró bodega activa para descontar stock');
    END IF;

    -- Paso 1: Validar stock físico y bloquear filas en orden determinístico (sku ASC)
    FOR v_req IN
        SELECT
            COALESCE(NULLIF(it.sku, ''), it.producto_id) AS item_sku,
            MAX(NULLIF(it.producto_id, '')) AS item_producto_id,
            SUM(it.cantidad) AS total_qty
        FROM public.pos_items_prefactura it
        WHERE it.tenant_id = p_tenant_id
          AND it.prefactura_id = p_prefactura_id
        GROUP BY 1
        ORDER BY 1 ASC
    LOOP
        v_control_inventario := true;
        SELECT COALESCE(pc.control_inventario, true)
        INTO v_control_inventario
        FROM public.productos_catalogo pc
        WHERE pc.tenant_id = p_tenant_id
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
            WHERE sb.tenant_id = p_tenant_id
              AND sb.bodega_id = v_bodega_id
              AND sb.sku = v_req.item_sku
            FOR UPDATE;

            IF NOT FOUND OR COALESCE(v_stock.cantidad, 0) < v_req.total_qty THEN
                RETURN jsonb_build_object(
                    'ok', false,
                    'codigoError', 'STOCK_INSUFICIENTE',
                    'error', 'Stock físico insuficiente para cobrar el SKU ' || v_req.item_sku
                );
            END IF;
        END IF;
    END LOOP;

    -- Paso 2: Descontar stock_actual, liberar stock_reservado y registrar SALIDA_VENTA_POS
    FOR v_req IN
        SELECT
            COALESCE(NULLIF(it.sku, ''), it.producto_id) AS item_sku,
            MAX(NULLIF(it.producto_id, '')) AS item_producto_id,
            SUM(it.cantidad) AS total_qty
        FROM public.pos_items_prefactura it
        WHERE it.tenant_id = p_tenant_id
          AND it.prefactura_id = p_prefactura_id
        GROUP BY 1
        ORDER BY 1 ASC
    LOOP
        v_control_inventario := true;
        SELECT COALESCE(pc.control_inventario, true)
        INTO v_control_inventario
        FROM public.productos_catalogo pc
        WHERE pc.tenant_id = p_tenant_id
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
            SET cantidad = cantidad - v_req.total_qty,
                stock_reservado = CASE
                    WHEN v_pref.hard_hold_activo THEN GREATEST(0, stock_reservado - v_req.total_qty)
                    ELSE stock_reservado
                END,
                updated_at = now()
            WHERE tenant_id = p_tenant_id
              AND bodega_id = v_bodega_id
              AND sku = v_req.item_sku;
        END IF;
    END LOOP;

    v_actor_txt := COALESCE(NULLIF(trim(v_pref.cajero_nombre), ''), p_cajero_id::TEXT, auth.uid()::TEXT, 'cajero');

    FOR v_item IN
        SELECT it.producto_id, COALESCE(NULLIF(it.sku, ''), it.producto_id) AS item_sku, it.nombre, it.cantidad, it.lote_id
        FROM public.pos_items_prefactura it
        WHERE it.tenant_id = p_tenant_id
          AND it.prefactura_id = p_prefactura_id
        ORDER BY 2 ASC
    LOOP
        v_control_inventario := true;
        SELECT COALESCE(pc.control_inventario, true)
        INTO v_control_inventario
        FROM public.productos_catalogo pc
        WHERE pc.tenant_id = p_tenant_id
          AND pc.deleted_at IS NULL
          AND (
              pc.sku = v_item.item_sku
              OR pc.id::TEXT = v_item.item_sku
              OR (v_item.producto_id IS NOT NULL AND pc.id::TEXT = v_item.producto_id)
          )
        ORDER BY (CASE WHEN pc.sku = v_item.item_sku THEN 0 ELSE 1 END)
        LIMIT 1;
        IF NOT FOUND THEN
            v_control_inventario := true;
        END IF;

        IF v_control_inventario THEN
            INSERT INTO public.inventario_movimientos (
                tenant_id,
                tipo,
                sku,
                nombre_producto,
                producto_id,
                bodega_origen_id,
                cantidad,
                lote,
                referencia_id,
                referencia_tipo,
                actor,
                notas
            ) VALUES (
                p_tenant_id,
                'SALIDA_VENTA_POS',
                v_item.item_sku,
                v_item.nombre,
                CASE WHEN v_item.producto_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v_item.producto_id::UUID ELSE NULL END,
                v_bodega_id,
                v_item.cantidad,
                COALESCE(v_item.lote_id, ''),
                p_factura_id,
                'POS_VENTA',
                v_actor_txt,
                'Salida venta POS comanda ' || v_pref.codigo_preventa
            );
        END IF;
    END LOOP;

    UPDATE public.pos_prefacturas
    SET estado = 'FACTURADA',
        hard_hold_activo = false,
        factura_id = p_factura_id,
        cajero_id = COALESCE(p_cajero_id, auth.uid()),
        bodega_id = v_bodega_id,
        pagado_at = now(),
        updated_at = now()
    WHERE id = p_prefactura_id
      AND tenant_id = p_tenant_id;

    RETURN jsonb_build_object(
        'ok', true,
        'prefactura_id', p_prefactura_id,
        'factura_id', p_factura_id,
        'bodega_id', v_bodega_id,
        'estado', 'FACTURADA'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_cobrar_comanda_pos(UUID, UUID, UUID, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_cobrar_comanda_pos(UUID, UUID, UUID, TEXT, UUID) TO authenticated;
