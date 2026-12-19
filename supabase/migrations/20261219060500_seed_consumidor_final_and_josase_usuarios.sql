-- Seed Consumidor Final (terceros + clientes) and 5 Ferretería Josase sellers (terceros + usuarios)
-- Satisfies pedidos_cliente_id_fkey and pedidos_vendedor_id_fkey on scuhyfvnnkuivruiaxqx

INSERT INTO public.terceros (id, tipo_persona, tipo_identificacion, identificacion, nombre_razon_social, activo) VALUES
  ('59f84328-50c9-552b-8574-a464f0d255db', 'NATURAL', 'CC', '222222222222', 'Consumidor Final', true),
  ('25e2f5f4-1947-5300-bbe7-2b0a9622fd32', 'NATURAL', 'CC', 'JOSASE-USR-01', 'DIEGO IVAN DIAZ ANAYA', true),
  ('ce2f59c8-f62c-56e3-953d-7693ab65207f', 'NATURAL', 'CC', 'JOSASE-USR-02', 'LUIS FERNANDO BANQUEZ', true),
  ('579d69ce-695c-55c3-90c0-5242513a8e1e', 'NATURAL', 'CC', 'JOSASE-USR-03', 'DAVID SANTIAGO PALLARES', true),
  ('a4db3843-9f0f-552f-b28d-a361fe412325', 'NATURAL', 'CC', 'JOSASE-USR-04', 'MANUEL ANTONIO MORA', true),
  ('a10396d2-a4dc-534c-97d4-af67bc0d14d9', 'NATURAL', 'CC', 'JOSASE-USR-05', 'JEYMY MONSALVE', true)
ON CONFLICT DO NOTHING;

INSERT INTO public.clientes (
  id, empresa_id, tenant_id, tipo_precio, nombre, identificacion, tipo_identificacion, tipo_persona, activo
) VALUES (
  '59f84328-50c9-552b-8574-a464f0d255db',
  '877a86a9-2828-56ca-bbec-3ecfed673951',
  '877a86a9-2828-56ca-bbec-3ecfed673951',
  'POS',
  'Consumidor Final',
  '222222222222',
  'CC',
  'NATURAL',
  true
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.usuarios (id, empresa_id, rol, activo) VALUES
  ('25e2f5f4-1947-5300-bbe7-2b0a9622fd32', '877a86a9-2828-56ca-bbec-3ecfed673951', 'ADMIN', true),
  ('ce2f59c8-f62c-56e3-953d-7693ab65207f', '877a86a9-2828-56ca-bbec-3ecfed673951', 'VENDEDOR', true),
  ('579d69ce-695c-55c3-90c0-5242513a8e1e', '877a86a9-2828-56ca-bbec-3ecfed673951', 'VENDEDOR', true),
  ('a4db3843-9f0f-552f-b28d-a361fe412325', '877a86a9-2828-56ca-bbec-3ecfed673951', 'VENDEDOR', true),
  ('a10396d2-a4dc-534c-97d4-af67bc0d14d9', '877a86a9-2828-56ca-bbec-3ecfed673951', 'VENDEDOR', true)
ON CONFLICT (id) DO NOTHING;
