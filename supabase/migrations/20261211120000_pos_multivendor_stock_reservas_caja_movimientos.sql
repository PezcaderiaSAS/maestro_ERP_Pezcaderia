-- ==============================================================================
-- MIGRACIÓN SUPABASE: POS MULTIVENDEDOR, STOCK RESERVAS & CAJA MOVIMIENTOS
-- Sprint: POS Multivendedor & Caja Única (TAREA 01, TAREA 02, TAREA 03)
-- Fecha: 2026-12-11
-- ==============================================================================

-- ==============================================================================
-- 1. EXTENSIÓN DE stock_bodegas (stock_reservado, stock_minimo y checks NO NEG)
-- ==============================================================================
ALTER TABLE IF EXISTS public.stock_bodegas
    ADD COLUMN IF NOT EXISTS stock_reservado NUMERIC(14,3) NOT NULL DEFAULT 0.000,
    ADD COLUMN IF NOT EXISTS stock_minimo NUMERIC(14,3) NOT NULL DEFAULT 5.000;

UPDATE public.stock_bodegas
SET cantidad = GREATEST(0, COALESCE(cantidad, 0)),
    stock_reservado = GREATEST(0, COALESCE(stock_reservado, 0))
WHERE cantidad < 0
   OR stock_reservado < 0
   OR cantidad IS NULL
   OR stock_reservado IS NULL;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'stock_bodegas'
    ) THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'chk_stock_bodegas_cantidad_nonneg'
              AND conrelid = 'public.stock_bodegas'::regclass
        ) THEN
            ALTER TABLE public.stock_bodegas
                ADD CONSTRAINT chk_stock_bodegas_cantidad_nonneg CHECK (cantidad >= 0) NOT VALID;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'chk_stock_bodegas_reservado_nonneg'
              AND conrelid = 'public.stock_bodegas'::regclass
        ) THEN
            ALTER TABLE public.stock_bodegas
                ADD CONSTRAINT chk_stock_bodegas_reservado_nonneg CHECK (stock_reservado >= 0) NOT VALID;
        END IF;
    END IF;
END $$;

-- ==============================================================================
-- 2. AJUSTES DE pos_prefacturas Y pos_items_prefactura (FACTURADA, bodega_id, FK)
-- ==============================================================================
ALTER TABLE IF EXISTS public.pos_prefacturas
    DROP CONSTRAINT IF EXISTS pos_prefacturas_vendedor_id_fkey;

ALTER TABLE IF EXISTS public.pos_prefacturas
    ADD COLUMN IF NOT EXISTS bodega_id UUID,
    ADD COLUMN IF NOT EXISTS vendedor_codigo TEXT;

ALTER TABLE IF EXISTS public.pos_items_prefactura
    ADD COLUMN IF NOT EXISTS sku TEXT;

DO $$
DECLARE
    v_con RECORD;
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'pos_prefacturas'
    ) THEN
        FOR v_con IN
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'public.pos_prefacturas'::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%estado%'
        LOOP
            EXECUTE format('ALTER TABLE public.pos_prefacturas DROP CONSTRAINT IF EXISTS %I', v_con.conname);
        END LOOP;

        ALTER TABLE public.pos_prefacturas
            ADD CONSTRAINT chk_pos_prefacturas_estado_canonical CHECK (
                estado IN ('PENDIENTE_COBRO', 'EN_COBRO', 'PAGADA', 'FACTURADA', 'DESPACHADA', 'ANULADA')
            );
    END IF;
END $$;

-- ==============================================================================
-- 3. ACTUALIZACIÓN DE rpc_despachar_prefactura (SOPORTA 'PAGADA' Y 'FACTURADA')
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.rpc_despachar_prefactura(
    p_tenant_id UUID,
    p_prefactura_id UUID,
    p_asesor_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_pref RECORD;
BEGIN
    IF auth.uid() IS NULL OR NOT public.user_belongs_to_tenant(p_tenant_id) THEN
        RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_pref
    FROM public.pos_prefacturas
    WHERE id = p_prefactura_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Preventa no encontrada');
    END IF;

    IF v_pref.estado NOT IN ('PAGADA', 'FACTURADA') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'La orden debe estar PAGADA o FACTURADA antes de despachar');
    END IF;

    UPDATE public.pos_prefacturas
    SET estado = 'DESPACHADA',
        despachado_por_id = COALESCE(p_asesor_id, auth.uid()),
        despachado_at = now(),
        hard_hold_activo = false,
        updated_at = now()
    WHERE id = p_prefactura_id
      AND tenant_id = p_tenant_id;

    RETURN jsonb_build_object(
        'ok', true,
        'prefactura_id', p_prefactura_id,
        'estado', 'DESPACHADA'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_despachar_prefactura(UUID, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_despachar_prefactura(UUID, UUID, UUID) TO authenticated;

-- ==============================================================================
-- 4. RPC IDEMPOTENTE: seed_basic_stock
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.seed_basic_stock(
    p_tenant_id UUID,
    p_default_test_stock NUMERIC DEFAULT 50,
    p_min_stock NUMERIC DEFAULT 5,
    p_actor TEXT DEFAULT 'system_seed'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_bodega_id UUID;
    v_prod RECORD;
    v_seeded_count INTEGER := 0;
    v_skipped_count INTEGER := 0;
    v_actor_clean TEXT;
BEGIN
    IF auth.uid() IS NULL OR NOT public.user_belongs_to_tenant(p_tenant_id) THEN
        RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
    END IF;

    IF p_default_test_stock IS NULL OR p_default_test_stock <= 0 THEN
        RAISE EXCEPTION 'p_default_test_stock debe ser mayor a 0';
    END IF;

    IF p_min_stock IS NULL OR p_min_stock < 0 THEN
        RAISE EXCEPTION 'p_min_stock debe ser mayor o igual a 0';
    END IF;

    v_actor_clean := COALESCE(NULLIF(trim(p_actor), ''), 'system_seed');

    SELECT b.id INTO v_bodega_id
    FROM public.bodegas b
    WHERE b.tenant_id = p_tenant_id
      AND COALESCE(b.activa, true) = true
    ORDER BY (CASE WHEN UPPER(COALESCE(b.tipo, '')) = 'PRINCIPAL' OR b.nombre ILIKE '%principal%' THEN 0 ELSE 1 END),
             b.creado_en ASC NULLS LAST
    LIMIT 1;

    IF v_bodega_id IS NULL THEN
        RAISE EXCEPTION 'No existe una bodega activa para el tenant %', p_tenant_id;
    END IF;

    FOR v_prod IN
        SELECT p.id, p.sku, p.nombre
        FROM public.productos_catalogo p
        WHERE p.tenant_id = p_tenant_id
          AND COALESCE(p.activo, true) = true
          AND COALESCE(p.control_inventario, true) = true
          AND p.deleted_at IS NULL
        ORDER BY p.sku ASC
    LOOP
        IF EXISTS (
            SELECT 1
            FROM public.stock_bodegas sb
            WHERE sb.tenant_id = p_tenant_id
              AND sb.bodega_id = v_bodega_id
              AND sb.sku = v_prod.sku
              AND sb.cantidad > 0
        ) OR EXISTS (
            SELECT 1
            FROM public.inventario_movimientos m
            WHERE m.tenant_id = p_tenant_id
              AND (m.producto_id = v_prod.id OR m.sku = v_prod.sku)
        ) THEN
            v_skipped_count := v_skipped_count + 1;
            CONTINUE;
        END IF;

        INSERT INTO public.stock_bodegas (
            tenant_id,
            bodega_id,
            producto_id,
            sku,
            cantidad,
            stock_reservado,
            stock_minimo,
            updated_at
        ) VALUES (
            p_tenant_id,
            v_bodega_id,
            v_prod.id,
            v_prod.sku,
            p_default_test_stock,
            0,
            p_min_stock,
            now()
        )
        ON CONFLICT (tenant_id, bodega_id, sku)
        DO UPDATE SET
            producto_id = COALESCE(public.stock_bodegas.producto_id, EXCLUDED.producto_id),
            cantidad = EXCLUDED.cantidad,
            stock_reservado = 0,
            stock_minimo = EXCLUDED.stock_minimo,
            updated_at = now()
        WHERE public.stock_bodegas.cantidad = 0;

        INSERT INTO public.inventario_movimientos (
            tenant_id,
            tipo,
            sku,
            nombre_producto,
            producto_id,
            bodega_destino_id,
            cantidad,
            referencia_tipo,
            actor,
            notas
        ) VALUES (
            p_tenant_id,
            'CARGA_INICIAL_PRUEBAS',
            v_prod.sku,
            COALESCE(v_prod.nombre, v_prod.sku),
            v_prod.id,
            v_bodega_id,
            p_default_test_stock,
            'SEED_TEST',
            v_actor_clean,
            'Inicialización stock básico pruebas POS'
        );

        v_seeded_count := v_seeded_count + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'ok', true,
        'tenant_id', p_tenant_id,
        'bodega_id', v_bodega_id,
        'seeded_count', v_seeded_count,
        'skipped_count', v_skipped_count,
        'default_test_stock', p_default_test_stock
    );
END;
$$;

REVOKE ALL ON FUNCTION public.seed_basic_stock(UUID, NUMERIC, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.seed_basic_stock(UUID, NUMERIC, NUMERIC, TEXT) TO authenticated;

-- ==============================================================================
-- 5. RPCs ATÓMICAS DE COMANDA Y RESERVA DE STOCK POS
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
            SELECT sb.id, sb.cantidad, sb.stock_reservado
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
            SELECT sb.id, sb.cantidad, sb.stock_reservado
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

CREATE OR REPLACE FUNCTION public.rpc_anular_comanda_pos(
    p_tenant_id UUID,
    p_prefactura_id UUID,
    p_actor_id UUID,
    p_motivo TEXT DEFAULT 'Anulada en mostrador/caja'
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

    IF v_pref.estado IN ('FACTURADA', 'PAGADA', 'DESPACHADA', 'ANULADA') THEN
        RETURN jsonb_build_object(
            'ok', false,
            'error', 'No se puede anular una comanda en estado ' || v_pref.estado
        );
    END IF;

    v_bodega_id := v_pref.bodega_id;
    IF v_bodega_id IS NULL THEN
        SELECT b.id INTO v_bodega_id
        FROM public.bodegas b
        WHERE b.tenant_id = p_tenant_id
          AND COALESCE(b.activa, true) = true
        ORDER BY (CASE WHEN UPPER(COALESCE(b.tipo, '')) = 'PRINCIPAL' OR b.nombre ILIKE '%principal%' THEN 0 ELSE 1 END),
                 b.creado_en ASC NULLS LAST
        LIMIT 1;
    END IF;

    IF v_pref.hard_hold_activo AND v_bodega_id IS NOT NULL THEN
        FOR v_req IN
            SELECT
                COALESCE(NULLIF(it.sku, ''), it.producto_id) AS item_sku,
                SUM(it.cantidad) AS total_qty
            FROM public.pos_items_prefactura it
            WHERE it.tenant_id = p_tenant_id
              AND it.prefactura_id = p_prefactura_id
            GROUP BY 1
            ORDER BY 1 ASC
        LOOP
            PERFORM 1
            FROM public.stock_bodegas sb
            WHERE sb.tenant_id = p_tenant_id
              AND sb.bodega_id = v_bodega_id
              AND sb.sku = v_req.item_sku
            FOR UPDATE;

            UPDATE public.stock_bodegas
            SET stock_reservado = GREATEST(0, stock_reservado - v_req.total_qty),
                updated_at = now()
            WHERE tenant_id = p_tenant_id
              AND bodega_id = v_bodega_id
              AND sku = v_req.item_sku;
        END LOOP;
    END IF;

    UPDATE public.pos_prefacturas
    SET estado = 'ANULADA',
        hard_hold_activo = false,
        observaciones = COALESCE(NULLIF(trim(p_motivo), ''), v_pref.observaciones, 'Anulada en caja/mostrador'),
        updated_at = now()
    WHERE id = p_prefactura_id
      AND tenant_id = p_tenant_id;

    RETURN jsonb_build_object(
        'ok', true,
        'prefactura_id', p_prefactura_id,
        'estado', 'ANULADA'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_anular_comanda_pos(UUID, UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_anular_comanda_pos(UUID, UUID, UUID, TEXT) TO authenticated;

-- ==============================================================================
-- 6. TABLA public.caja_movimientos + ÍNDICES + RLS (SIN POLÍTICA DELETE)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.caja_movimientos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    sesion_caja_id UUID NOT NULL,
    naturaleza TEXT NOT NULL CHECK (naturaleza IN ('INGRESO', 'EGRESO')),
    tipo_movimiento TEXT NOT NULL CHECK (tipo_movimiento IN (
        'INGRESO_BASE', 'INGRESO_VENTA', 'INGRESO_ABONO', 'INGRESO_OTRO',
        'GASTO_OPERATIVO', 'RETIRO_EFECTIVO', 'VALE_NOMINA', 'DEVOLUCION_CLIENTE', 'OTRO'
    )),
    medio_pago TEXT NOT NULL CHECK (medio_pago IN ('EFECTIVO', 'TRANSFERENCIA', 'BILLETERA_DIGITAL', 'DATAFONO')),
    monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
    categoria_gasto TEXT,
    tercero_nombre TEXT,
    concepto TEXT NOT NULL CHECK (char_length(trim(concepto)) >= 1),
    soporte_url TEXT,
    usuario_registro_id UUID NOT NULL,
    usuario_registro_nombre TEXT,
    estado TEXT NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'ANULADO')),
    motivo_anulacion TEXT,
    anulado_por_id UUID,
    anulado_at TIMESTAMPTZ,
    referencia_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_caja_movimientos_tenant_sesion_created
    ON public.caja_movimientos(tenant_id, sesion_caja_id, created_at);

CREATE INDEX IF NOT EXISTS idx_caja_movimientos_tenant_estado
    ON public.caja_movimientos(tenant_id, estado);

ALTER TABLE public.caja_movimientos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_caja_movimientos_select ON public.caja_movimientos;
CREATE POLICY rls_caja_movimientos_select ON public.caja_movimientos
    FOR SELECT TO authenticated
    USING (public.user_belongs_to_tenant(tenant_id));

DROP POLICY IF EXISTS rls_caja_movimientos_insert ON public.caja_movimientos;
CREATE POLICY rls_caja_movimientos_insert ON public.caja_movimientos
    FOR INSERT TO authenticated
    WITH CHECK (public.user_belongs_to_tenant(tenant_id));

DROP POLICY IF EXISTS rls_caja_movimientos_update ON public.caja_movimientos;
CREATE POLICY rls_caja_movimientos_update ON public.caja_movimientos
    FOR UPDATE TO authenticated
    USING (public.user_is_tenant_admin(tenant_id))
    WITH CHECK (public.user_is_tenant_admin(tenant_id));

-- ==============================================================================
-- 7. RPCs ATÓMICAS DE FLUJO DE CAJA (REGISTRAR Y ANULAR MOVIMIENTOS)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.rpc_registrar_caja_movimiento(
    p_tenant_id UUID,
    p_sesion_caja_id UUID,
    p_naturaleza TEXT,
    p_tipo_movimiento TEXT,
    p_medio_pago TEXT,
    p_monto NUMERIC,
    p_categoria_gasto TEXT DEFAULT NULL,
    p_tercero_nombre TEXT DEFAULT NULL,
    p_concepto TEXT DEFAULT '',
    p_soporte_url TEXT DEFAULT NULL,
    p_usuario_registro_id UUID DEFAULT NULL,
    p_usuario_registro_nombre TEXT DEFAULT NULL,
    p_referencia_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_turno RECORD;
    v_pos_session RECORD;
    v_turno_found BOOLEAN := false;
    v_pos_session_found BOOLEAN := false;
    v_found_open BOOLEAN := false;
    v_mov public.caja_movimientos%ROWTYPE;
    v_concepto_clean TEXT;
    v_actor_id UUID;
BEGIN
    IF auth.uid() IS NULL OR p_tenant_id IS NULL OR NOT public.user_belongs_to_tenant(p_tenant_id) THEN
        RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
    END IF;

    IF p_sesion_caja_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'codigoError', 'SESION_REQUERIDA', 'error', 'El identificador de sesión de caja es obligatorio');
    END IF;

    IF p_monto IS NULL OR p_monto <= 0 THEN
        RETURN jsonb_build_object('ok', false, 'codigoError', 'MONTO_INVALIDO', 'error', 'El monto debe ser mayor a 0');
    END IF;

    IF p_naturaleza NOT IN ('INGRESO', 'EGRESO') THEN
        RETURN jsonb_build_object('ok', false, 'codigoError', 'NATURALEZA_INVALIDA', 'error', 'Naturaleza inválida');
    END IF;

    IF p_medio_pago NOT IN ('EFECTIVO', 'TRANSFERENCIA', 'BILLETERA_DIGITAL', 'DATAFONO') THEN
        RETURN jsonb_build_object('ok', false, 'codigoError', 'MEDIO_PAGO_INVALIDO', 'error', 'Medio de pago inválido');
    END IF;

    v_concepto_clean := trim(COALESCE(p_concepto, ''));
    IF p_naturaleza = 'EGRESO' AND char_length(v_concepto_clean) < 5 THEN
        RETURN jsonb_build_object('ok', false, 'codigoError', 'CONCEPTO_INVALIDO', 'error', 'El concepto debe tener al menos 5 caracteres');
    END IF;

    IF char_length(v_concepto_clean) < 1 THEN
        RETURN jsonb_build_object('ok', false, 'codigoError', 'CONCEPTO_INVALIDO', 'error', 'El concepto es obligatorio');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'turnos_pos') THEN
        SELECT * INTO v_turno
        FROM public.turnos_pos
        WHERE id = p_sesion_caja_id
          AND empresa_id = p_tenant_id
        FOR UPDATE;

        IF FOUND THEN
            IF v_turno.estado <> 'ABIERTO' THEN
                RETURN jsonb_build_object('ok', false, 'codigoError', 'CAJA_CERRADA', 'error', 'Abre un turno de caja para registrar movimientos');
            END IF;
            v_turno_found := true;
            v_found_open := true;
        END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pos_sessions') THEN
        SELECT * INTO v_pos_session
        FROM public.pos_sessions
        WHERE id = p_sesion_caja_id
          AND tenant_id = p_tenant_id
        FOR UPDATE;

        IF FOUND THEN
            IF v_pos_session.status <> 'OPEN' THEN
                RETURN jsonb_build_object('ok', false, 'codigoError', 'CAJA_CERRADA', 'error', 'Abre un turno de caja para registrar movimientos');
            END IF;
            v_pos_session_found := true;
            v_found_open := true;
        END IF;
    END IF;

    IF NOT v_found_open THEN
        RETURN jsonb_build_object('ok', false, 'codigoError', 'CAJA_CERRADA', 'error', 'Abre un turno de caja para registrar movimientos');
    END IF;

    v_actor_id := COALESCE(p_usuario_registro_id, auth.uid());

    INSERT INTO public.caja_movimientos (
        tenant_id,
        sesion_caja_id,
        naturaleza,
        tipo_movimiento,
        medio_pago,
        monto,
        categoria_gasto,
        tercero_nombre,
        concepto,
        soporte_url,
        usuario_registro_id,
        usuario_registro_nombre,
        estado,
        referencia_id
    ) VALUES (
        p_tenant_id,
        p_sesion_caja_id,
        p_naturaleza,
        p_tipo_movimiento,
        p_medio_pago,
        p_monto,
        NULLIF(trim(COALESCE(p_categoria_gasto, '')), ''),
        NULLIF(trim(COALESCE(p_tercero_nombre, '')), ''),
        v_concepto_clean,
        NULLIF(trim(COALESCE(p_soporte_url, '')), ''),
        v_actor_id,
        NULLIF(trim(COALESCE(p_usuario_registro_nombre, '')), ''),
        'ACTIVO',
        NULLIF(trim(COALESCE(p_referencia_id, '')), '')
    )
    RETURNING * INTO v_mov;

    IF v_turno_found THEN
        IF p_naturaleza = 'EGRESO' THEN
            UPDATE public.turnos_pos
            SET total_efectivo = CASE
                    WHEN p_medio_pago = 'EFECTIVO' THEN total_efectivo - p_monto
                    ELSE total_efectivo
                END,
                total_retiros_parciales = total_retiros_parciales + p_monto,
                actualizado_en = now()
            WHERE id = v_turno.id
              AND empresa_id = p_tenant_id;
        ELSIF p_tipo_movimiento <> 'INGRESO_BASE' THEN
            UPDATE public.turnos_pos
            SET total_efectivo = CASE
                    WHEN p_medio_pago = 'EFECTIVO' THEN total_efectivo + p_monto
                    ELSE total_efectivo
                END,
                total_ingresos_adicionales = total_ingresos_adicionales + CASE
                    WHEN p_tipo_movimiento IN ('INGRESO_ABONO', 'INGRESO_OTRO') THEN p_monto
                    ELSE 0
                END,
                actualizado_en = now()
            WHERE id = v_turno.id
              AND empresa_id = p_tenant_id;
        END IF;
    ELSIF v_pos_session_found THEN
        IF p_medio_pago = 'EFECTIVO' AND p_tipo_movimiento <> 'INGRESO_BASE' THEN
            UPDATE public.pos_sessions
            SET expected_cash = expected_cash + (CASE WHEN p_naturaleza = 'INGRESO' THEN p_monto ELSE -p_monto END)
            WHERE id = v_pos_session.id
              AND tenant_id = p_tenant_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'movimiento', row_to_json(v_mov)::jsonb
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_registrar_caja_movimiento(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_registrar_caja_movimiento(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_anular_caja_movimiento(
    p_tenant_id UUID,
    p_movimiento_id UUID,
    p_actor_id UUID DEFAULT NULL,
    p_motivo TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_mov public.caja_movimientos%ROWTYPE;
    v_turno RECORD;
    v_pos_session RECORD;
    v_motivo_clean TEXT;
    v_actor UUID;
BEGIN
    IF auth.uid() IS NULL OR p_tenant_id IS NULL OR NOT public.user_belongs_to_tenant(p_tenant_id) THEN
        RAISE EXCEPTION 'Unauthorized tenant mismatch' USING ERRCODE = 'P0001';
    END IF;

    IF NOT public.user_is_tenant_admin(p_tenant_id) THEN
        RETURN jsonb_build_object(
            'ok', false,
            'codigoError', 'ADMIN_REQUIRED',
            'error', 'Solo usuarios con rol ADMIN pueden anular movimientos de caja'
        );
    END IF;

    v_motivo_clean := trim(COALESCE(p_motivo, ''));
    IF char_length(v_motivo_clean) < 3 THEN
        RETURN jsonb_build_object(
            'ok', false,
            'codigoError', 'MOTIVO_OBLIGATORIO',
            'error', 'Debe indicar un motivo de anulación de al menos 3 caracteres'
        );
    END IF;

    SELECT * INTO v_mov
    FROM public.caja_movimientos
    WHERE id = p_movimiento_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Movimiento de caja no encontrado');
    END IF;

    IF v_mov.estado = 'ANULADO' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'El movimiento ya se encuentra anulado');
    END IF;

    v_actor := COALESCE(p_actor_id, auth.uid());

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'turnos_pos') THEN
        SELECT * INTO v_turno
        FROM public.turnos_pos
        WHERE id = v_mov.sesion_caja_id
          AND empresa_id = p_tenant_id
        FOR UPDATE;

        IF FOUND THEN
            IF v_mov.naturaleza = 'EGRESO' THEN
                UPDATE public.turnos_pos
                SET total_efectivo = CASE
                        WHEN v_mov.medio_pago = 'EFECTIVO' THEN total_efectivo + v_mov.monto
                        ELSE total_efectivo
                    END,
                    total_retiros_parciales = GREATEST(0, total_retiros_parciales - v_mov.monto),
                    actualizado_en = now()
                WHERE id = v_turno.id
                  AND empresa_id = p_tenant_id;
            ELSIF v_mov.tipo_movimiento <> 'INGRESO_BASE' THEN
                UPDATE public.turnos_pos
                SET total_efectivo = CASE
                        WHEN v_mov.medio_pago = 'EFECTIVO' THEN total_efectivo - v_mov.monto
                        ELSE total_efectivo
                    END,
                    total_ingresos_adicionales = GREATEST(
                        0,
                        total_ingresos_adicionales - CASE
                            WHEN v_mov.tipo_movimiento IN ('INGRESO_ABONO', 'INGRESO_OTRO') THEN v_mov.monto
                            ELSE 0
                        END
                    ),
                    actualizado_en = now()
                WHERE id = v_turno.id
                  AND empresa_id = p_tenant_id;
            END IF;
        END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pos_sessions') THEN
        SELECT * INTO v_pos_session
        FROM public.pos_sessions
        WHERE id = v_mov.sesion_caja_id
          AND tenant_id = p_tenant_id
        FOR UPDATE;

        IF FOUND AND v_mov.medio_pago = 'EFECTIVO' AND v_mov.tipo_movimiento <> 'INGRESO_BASE' THEN
            UPDATE public.pos_sessions
            SET expected_cash = expected_cash + (CASE WHEN v_mov.naturaleza = 'EGRESO' THEN v_mov.monto ELSE -v_mov.monto END)
            WHERE id = v_pos_session.id
              AND tenant_id = p_tenant_id;
        END IF;
    END IF;

    UPDATE public.caja_movimientos
    SET estado = 'ANULADO',
        motivo_anulacion = v_motivo_clean,
        anulado_por_id = v_actor,
        anulado_at = now()
    WHERE id = p_movimiento_id
      AND tenant_id = p_tenant_id
    RETURNING * INTO v_mov;

    RETURN jsonb_build_object(
        'ok', true,
        'movimiento', row_to_json(v_mov)::jsonb
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_anular_caja_movimiento(UUID, UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_anular_caja_movimiento(UUID, UUID, UUID, TEXT) TO authenticated;
