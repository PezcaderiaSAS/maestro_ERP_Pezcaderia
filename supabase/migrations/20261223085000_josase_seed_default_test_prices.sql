-- Precio base de prueba reversible para Ferretería Josase S.A.S. (tenant-03):
-- Asigna $10.000 POS / $7.000 compra / $8.500 mayorista y restaurante ÚNICAMENTE a los ítems
-- que hoy tienen precio_venta_pos <= 0 (los 5.320 importados sin precio desde Siigo/Excel).
-- Conserva intactos los 31 ítems curados y NO toca La Pezcadería S.A.S. (tenant-01).
--
-- Para revertir cuando terminen las pruebas (restaura únicamente los marcados con precio_prueba_base):
--   UPDATE public.productos p
--   SET precio_compra = 0, precio_venta_pos = 0, precio_venta_restaurante = 0, precio_venta_mayorista = 0
--   FROM public.productos_catalogo pc
--   WHERE pc.id = p.id AND pc.tenant_id = '877a86a9-2828-56ca-bbec-3ecfed673951'
--     AND COALESCE((pc.metadata ->> 'precio_prueba_base')::boolean, false) = true;
--   DELETE FROM public.productos_precios
--   WHERE tenant_id = '877a86a9-2828-56ca-bbec-3ecfed673951'
--     AND actualizado_por = 'seed-default-test-prices';
--   UPDATE public.productos_catalogo
--   SET metadata = (COALESCE(metadata, '{}'::jsonb) - 'precio_prueba_base')
--                  || jsonb_build_object('precio_venta_pos', 0, 'precio_compra', 0, 'precio_venta_mayorista', 0, 'precio_venta_restaurante', 0),
--       actualizado_en = now()
--   WHERE tenant_id = '877a86a9-2828-56ca-bbec-3ecfed673951'
--     AND COALESCE((metadata ->> 'precio_prueba_base')::boolean, false) = true;

DO $$
DECLARE
  v_tenant_id CONSTANT uuid := '877a86a9-2828-56ca-bbec-3ecfed673951'::uuid;
  v_precio_pos CONSTANT numeric := 10000;
  v_precio_compra CONSTANT numeric := 7000;
  v_precio_alt CONSTANT numeric := 8500;
BEGIN
  -- 1. Marcar metadata en productos_catalogo para reversión quirúrgica
  UPDATE public.productos_catalogo pc
  SET metadata = COALESCE(pc.metadata, '{}'::jsonb) || jsonb_build_object(
        'precio_venta_pos', v_precio_pos,
        'precio_compra', v_precio_compra,
        'precio_venta_mayorista', v_precio_alt,
        'precio_venta_restaurante', v_precio_alt,
        'precio_prueba_base', true
      ),
      actualizado_en = now()
  FROM public.productos p
  WHERE pc.id = p.id
    AND pc.tenant_id = v_tenant_id
    AND p.empresa_id = v_tenant_id
    AND COALESCE(p.precio_venta_pos, 0) <= 0;

  -- 2. Actualizar tabla operativa productos
  UPDATE public.productos
  SET precio_compra = CASE WHEN COALESCE(precio_compra, 0) <= 0 THEN v_precio_compra ELSE precio_compra END,
      precio_venta_pos = v_precio_pos,
      precio_venta_restaurante = CASE WHEN COALESCE(precio_venta_restaurante, 0) <= 0 THEN v_precio_alt ELSE precio_venta_restaurante END,
      precio_venta_mayorista = CASE WHEN COALESCE(precio_venta_mayorista, 0) <= 0 THEN v_precio_alt ELSE precio_venta_mayorista END
  WHERE empresa_id = v_tenant_id
    AND COALESCE(precio_venta_pos, 0) <= 0;

  -- 3. Insertar registros faltantes en productos_precios (idempotente)
  INSERT INTO public.productos_precios (
    tenant_id,
    producto_id,
    precio_compra,
    buffer_seguridad,
    precio_venta_pos,
    precio_venta_restaurante,
    precio_venta_mayorista,
    actualizado_por
  )
  SELECT
    v_tenant_id,
    p.id,
    p.precio_compra,
    COALESCE(p.buffer_seguridad, 5),
    p.precio_venta_pos,
    p.precio_venta_restaurante,
    p.precio_venta_mayorista,
    'seed-default-test-prices'
  FROM public.productos p
  WHERE p.empresa_id = v_tenant_id
    AND p.precio_venta_pos > 0
    AND NOT EXISTS (
      SELECT 1 FROM public.productos_precios pp
      WHERE pp.tenant_id = v_tenant_id
        AND pp.producto_id = p.id
    );
END;
$$;
