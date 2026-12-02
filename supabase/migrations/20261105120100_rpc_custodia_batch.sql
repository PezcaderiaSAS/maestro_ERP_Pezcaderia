-- Migración T-053-10: RPC Transaccional por Lotes para Despachos de Custodia 3PL
-- Reemplaza el bucle N+1 HTTP por una sola transacción ACID con bloqueo pesimista FOR UPDATE.

CREATE OR REPLACE FUNCTION public.rpc_wms_despacho_custodia_batch(
  p_empresa_id UUID,
  p_items JSONB,
  p_actor_id UUID DEFAULT NULL,
  p_consecutivo_acta TEXT DEFAULT NULL,
  p_transportador_nombre TEXT DEFAULT NULL,
  p_transportador_cedula TEXT DEFAULT NULL,
  p_placa_vehiculo TEXT DEFAULT NULL,
  p_observaciones TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item JSONB;
  v_inv_id UUID;
  v_bultos NUMERIC;
  v_peso NUMERIC;
  v_es_retiro_total BOOLEAN;
  v_inv RECORD;
  v_nuevos_bultos NUMERIC;
  v_nuevo_peso NUMERIC;
  v_ahora TIMESTAMPTZ := NOW();
  v_consecutivo TEXT := COALESCE(p_consecutivo_acta, 'DSP-CF-' || to_char(v_ahora, 'HH24MISS'));
  v_mov_id UUID;
  v_movimientos JSONB := '[]'::JSONB;
  v_count INTEGER := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'ITEMS_VACIOS: El lote de despacho debe contener al menos un ítem.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_inv_id := (v_item->>'inventario_id')::UUID;
    v_bultos := COALESCE((v_item->>'bultos_a_retirar')::NUMERIC, 0);
    v_peso := COALESCE((v_item->>'peso_neto_a_retirar')::NUMERIC, 0);
    v_es_retiro_total := COALESCE((v_item->>'es_retiro_total')::BOOLEAN, FALSE);
    v_mov_id := COALESCE((v_item->>'movimiento_id')::UUID, gen_random_uuid());

    -- Bloqueo de fila para garantizar consistencia bajo concurrencia
    SELECT id, bultos_actuales, peso_neto_actual_kg, activo
      INTO v_inv
      FROM public.inventario_custodia
     WHERE id = v_inv_id
       AND empresa_id = p_empresa_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVENTARIO_NOT_FOUND: Registro % no encontrado para la empresa %.', v_inv_id, p_empresa_id;
    END IF;

    IF NOT v_es_retiro_total AND (
      COALESCE(v_inv.bultos_actuales, 0) < v_bultos OR
      COALESCE(v_inv.peso_neto_actual_kg, 0) < v_peso
    ) THEN
      RAISE EXCEPTION 'SALDO_INSUFICIENTE: Stock insuficiente en inventario % (disponible: % bultos / % kg, solicitado: % bultos / % kg).',
        v_inv_id, v_inv.bultos_actuales, v_inv.peso_neto_actual_kg, v_bultos, v_peso;
    END IF;

    IF v_es_retiro_total THEN
      v_nuevos_bultos := 0;
      v_nuevo_peso := 0;
    ELSE
      v_nuevos_bultos := GREATEST(0, COALESCE(v_inv.bultos_actuales, 0) - v_bultos);
      v_nuevo_peso := GREATEST(0, ROUND((COALESCE(v_inv.peso_neto_actual_kg, 0) - v_peso)::NUMERIC, 2));
    END IF;

    UPDATE public.inventario_custodia
       SET bultos_actuales = v_nuevos_bultos,
           peso_neto_actual_kg = v_nuevo_peso,
           activo = (NOT v_es_retiro_total AND v_nuevo_peso > 0 AND v_nuevos_bultos > 0),
           actualizado_en = v_ahora
     WHERE id = v_inv_id
       AND empresa_id = p_empresa_id;

    INSERT INTO public.movimientos_custodia (
      id,
      empresa_id,
      inventario_custodia_id,
      tipo_movimiento,
      consecutivo_acta,
      fecha_movimiento,
      bultos,
      peso_bruto_kg,
      peso_tara_kg,
      peso_neto_kg,
      merma_kg,
      transportador_nombre,
      transportador_cedula,
      placa_vehiculo,
      observaciones
    ) VALUES (
      v_mov_id,
      p_empresa_id,
      v_inv_id,
      'SALIDA',
      v_consecutivo,
      v_ahora,
      v_bultos,
      v_peso,
      0,
      v_peso,
      0,
      p_transportador_nombre,
      p_transportador_cedula,
      p_placa_vehiculo,
      p_observaciones
    );

    v_movimientos := v_movimientos || jsonb_build_object(
      'id', v_mov_id,
      'inventario_custodia_id', v_inv_id,
      'bultos', v_bultos,
      'peso_neto_kg', v_peso
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'consecutivo_acta', v_consecutivo,
    'actor_id', p_actor_id,
    'items_procesados', v_count,
    'movimientos', v_movimientos
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_wms_despacho_custodia_batch(
  UUID, JSONB, UUID, TEXT, TEXT, TEXT, TEXT, TEXT
) TO authenticated, service_role;
