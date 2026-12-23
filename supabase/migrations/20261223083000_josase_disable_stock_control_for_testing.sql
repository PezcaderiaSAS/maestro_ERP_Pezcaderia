-- Modo de pruebas Ferretería Josase S.A.S. (tenant-03):
-- Desactiva control de inventario en todos los ítems de tenant-03 para que puedan venderse
-- sin validar disponibilidad, sin reservar y sin descontar stock_bodegas ni kardex.
-- NO modifica La Pezcadería S.A.S. (tenant-01).
--
-- Para revertir cuando terminen las pruebas:
--   UPDATE public.productos_catalogo
--   SET control_inventario = true, actualizado_en = now()
--   WHERE tenant_id = '877a86a9-2828-56ca-bbec-3ecfed673951';
UPDATE public.productos_catalogo
SET control_inventario = false,
  actualizado_en = now()
WHERE tenant_id = '877a86a9-2828-56ca-bbec-3ecfed673951'
  AND deleted_at IS NULL;