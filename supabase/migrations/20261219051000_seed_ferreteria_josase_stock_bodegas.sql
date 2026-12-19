-- Idempotent seed for Ferretería Josase S.A.S. (tenant-03) on scuhyfvnnkuivruiaxqx
-- Tenant UUID: 877a86a9-2828-56ca-bbec-3ecfed673951 | Bodega Principal UUID: 8342355b-c5ec-5ca9-bdc7-6b7dc7b07f4e
-- Curated E2E catalog items: 31 | Initial stock: 100 | Reserved: 0 | Min: 5

DO $$
DECLARE
    v_tenant_id UUID := '877a86a9-2828-56ca-bbec-3ecfed673951';
    v_bodega_id UUID := '8342355b-c5ec-5ca9-bdc7-6b7dc7b07f4e';
    v_items JSONB := '[
  {
    "id": "beeed82a-e886-5034-bdfd-4971fc74a014",
    "legacy_id": "prod-josase-0000",
    "sku": "0000",
    "nombre": "DPS - PARARRAYO DISTRIBUCION 12KV",
    "categoria": "Eléctricos & Iluminación",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 128000,
    "precio_venta_pos": 185000,
    "precio_venta_restaurante": 178000,
    "precio_venta_mayorista": 168000,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 185000,
      "precio_compra": 128000,
      "precio_venta_mayorista": 168000,
      "precio_venta_restaurante": 178000
    }
  },
  {
    "id": "7f998e06-d9cf-5d37-8f55-3d4424ba238d",
    "legacy_id": "prod-josase-#125478",
    "sku": "#125478",
    "nombre": "PERSIANA EN CEMENTO",
    "categoria": "Construcción & Materiales",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 29000,
    "precio_venta_pos": 45000,
    "precio_venta_restaurante": 43000,
    "precio_venta_mayorista": 40500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 45000,
      "precio_compra": 29000,
      "precio_venta_mayorista": 40500,
      "precio_venta_restaurante": 43000
    }
  },
  {
    "id": "9a4b6e16-42bc-51c4-baaf-5010f01ba19d",
    "legacy_id": "prod-josase-00001102",
    "sku": "00001102",
    "nombre": "CANDADO YALE ITALIANO 110-40MM",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 24500,
    "precio_venta_pos": 38900,
    "precio_venta_restaurante": 36900,
    "precio_venta_mayorista": 34500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 38900,
      "precio_compra": 24500,
      "precio_venta_mayorista": 34500,
      "precio_venta_restaurante": 36900
    }
  },
  {
    "id": "f2b8de18-3d3d-5d25-b966-21d44b1a4873",
    "legacy_id": "prod-josase-0003001",
    "sku": "0003001",
    "nombre": "CERRADURA YALE SOBREPONER 987 1/4 - 70 DERECHA",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 58000,
    "precio_venta_pos": 89000,
    "precio_venta_restaurante": 85000,
    "precio_venta_mayorista": 79500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 89000,
      "precio_compra": 58000,
      "precio_venta_mayorista": 79500,
      "precio_venta_restaurante": 85000
    }
  },
  {
    "id": "af692528-1593-5afe-b557-b6ac15157822",
    "legacy_id": "prod-josase-1128215",
    "sku": "1128215",
    "nombre": "MARTILLO DE GOMA1LB NARANJA D/GOLPE SECO REF:1128215",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 16500,
    "precio_venta_pos": 26900,
    "precio_venta_restaurante": 25500,
    "precio_venta_mayorista": 23500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 26900,
      "precio_compra": 16500,
      "precio_venta_mayorista": 23500,
      "precio_venta_restaurante": 25500
    }
  },
  {
    "id": "8076fb07-41b7-5af9-949f-d781eb7878f5",
    "legacy_id": "prod-josase-1101340",
    "sku": "1101340",
    "nombre": "ALICATE ELECTRICISTA 8\" MPTOOLS #15797",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 19000,
    "precio_venta_pos": 32000,
    "precio_venta_restaurante": 30500,
    "precio_venta_mayorista": 28500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 32000,
      "precio_compra": 19000,
      "precio_venta_mayorista": 28500,
      "precio_venta_restaurante": 30500
    }
  },
  {
    "id": "a6cd0fcb-08c8-51ee-befe-6f54467246f6",
    "legacy_id": "prod-josase-2004408",
    "sku": "2004408",
    "nombre": "DESTORNILLADOR ESTRELLA RANGER 1/4X4 REF:2004408",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 7200,
    "precio_venta_pos": 12500,
    "precio_venta_restaurante": 11800,
    "precio_venta_mayorista": 10900,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 12500,
      "precio_compra": 7200,
      "precio_venta_mayorista": 10900,
      "precio_venta_restaurante": 11800
    }
  },
  {
    "id": "ffa2dd9d-038b-5feb-80a3-6165c62748bb",
    "legacy_id": "prod-josase-2004420",
    "sku": "2004420",
    "nombre": "DESTORNILLADOR PALA RANGER 1/4X4 REF:2004420",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 6800,
    "precio_venta_pos": 11900,
    "precio_venta_restaurante": 11200,
    "precio_venta_mayorista": 10400,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 11900,
      "precio_compra": 6800,
      "precio_venta_mayorista": 10400,
      "precio_venta_restaurante": 11200
    }
  },
  {
    "id": "d4c882b4-9f0e-5597-b4c5-3e62ea0a392c",
    "legacy_id": "prod-josase-141038",
    "sku": "141038",
    "nombre": "FLEXOMETRO MACHO 5 MTS 141038",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 10500,
    "precio_venta_pos": 18500,
    "precio_venta_restaurante": 17500,
    "precio_venta_mayorista": 16200,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 18500,
      "precio_compra": 10500,
      "precio_venta_mayorista": 16200,
      "precio_venta_restaurante": 17500
    }
  },
  {
    "id": "8cf8d724-c371-5312-b63a-1070b4c60dbc",
    "legacy_id": "prod-josase-112555",
    "sku": "112555",
    "nombre": "DISCO CORTE METAL DEWALT 7 X0.045X7/8",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 9800,
    "precio_venta_pos": 16900,
    "precio_venta_restaurante": 15900,
    "precio_venta_mayorista": 14800,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 16900,
      "precio_compra": 9800,
      "precio_venta_mayorista": 14800,
      "precio_venta_restaurante": 15900
    }
  },
  {
    "id": "776934e7-5c84-57e1-a243-04f515255a7b",
    "legacy_id": "prod-josase-142070",
    "sku": "142070",
    "nombre": "DISCO CORTE METAL 4 1/2 ECO MACHO REF:142070",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 3800,
    "precio_venta_pos": 6900,
    "precio_venta_restaurante": 6500,
    "precio_venta_mayorista": 5900,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 6900,
      "precio_compra": 3800,
      "precio_venta_mayorista": 5900,
      "precio_venta_restaurante": 6500
    }
  },
  {
    "id": "c813c0d6-37ca-50a2-944a-da19db7d0fc0",
    "legacy_id": "prod-josase-88510605",
    "sku": "88510605",
    "nombre": "BROCA ACERO RAP HSS 1/8 INCOLMA",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 2400,
    "precio_venta_pos": 4500,
    "precio_venta_restaurante": 4200,
    "precio_venta_mayorista": 3800,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 4500,
      "precio_compra": 2400,
      "precio_venta_mayorista": 3800,
      "precio_venta_restaurante": 4200
    }
  },
  {
    "id": "44092f93-f6f1-55cb-a107-538c06c102e0",
    "legacy_id": "prod-josase-88510609",
    "sku": "88510609",
    "nombre": "BROCA ACERO RAP HSS 3/16 INCOLMA",
    "categoria": "Herramientas & Cerrajería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 3200,
    "precio_venta_pos": 5800,
    "precio_venta_restaurante": 5400,
    "precio_venta_mayorista": 4900,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 5800,
      "precio_compra": 3200,
      "precio_venta_mayorista": 4900,
      "precio_venta_restaurante": 5400
    }
  },
  {
    "id": "59d20105-8cd0-581b-9b4d-5a2cd56af43b",
    "legacy_id": "prod-josase-1901007",
    "sku": "1901007",
    "nombre": "TORNILLO AVELLANADO 6X7/8 PUNTA AGUDA PARA ETERB",
    "categoria": "Tornillería & Fijaciones",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 800,
    "precio_venta_pos": 1500,
    "precio_venta_restaurante": 1400,
    "precio_venta_mayorista": 1200,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 1500,
      "precio_compra": 800,
      "precio_venta_mayorista": 1200,
      "precio_venta_restaurante": 1400
    }
  },
  {
    "id": "29be8a41-c1ba-5a46-a420-07c2acfd4157",
    "legacy_id": "prod-josase-151011",
    "sku": "151011",
    "nombre": "PUNTILLA CABALLO C/CABEZA 1/2 X CAJA 500G",
    "categoria": "Tornillería & Fijaciones",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 5200,
    "precio_venta_pos": 8900,
    "precio_venta_restaurante": 8400,
    "precio_venta_mayorista": 7800,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "caja",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 8900,
      "precio_compra": 5200,
      "precio_venta_mayorista": 7800,
      "precio_venta_restaurante": 8400
    }
  },
  {
    "id": "e253e127-9db5-56a5-aa88-188d564dae92",
    "legacy_id": "prod-josase-152516",
    "sku": "152516",
    "nombre": "CLAVO PARA ZINC CABALLO X 500GR",
    "categoria": "Tornillería & Fijaciones",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 5600,
    "precio_venta_pos": 9500,
    "precio_venta_restaurante": 8900,
    "precio_venta_mayorista": 8200,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "caja",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 9500,
      "precio_compra": 5600,
      "precio_venta_mayorista": 8200,
      "precio_venta_restaurante": 8900
    }
  },
  {
    "id": "a68a4c81-22d1-5599-8dcc-8c5ebf95e746",
    "legacy_id": "prod-josase-165BK4A",
    "sku": "165BK4A",
    "nombre": "CINTA AISLANTE NEGRA 3M TEMFLEX GRANDE 19MM X 18.3M X 0.15MM",
    "categoria": "Eléctricos & Iluminación",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 4900,
    "precio_venta_pos": 8500,
    "precio_venta_restaurante": 8000,
    "precio_venta_mayorista": 7400,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "rollo",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 8500,
      "precio_compra": 4900,
      "precio_venta_mayorista": 7400,
      "precio_venta_restaurante": 8000
    }
  },
  {
    "id": "c8d255ad-321b-5c00-94d3-1d55e8703428",
    "legacy_id": "prod-josase-1700",
    "sku": "1700",
    "nombre": "CINTA TEFLON 1/2 AGUA SOCO X10M",
    "categoria": "Tubería & Grifería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 1400,
    "precio_venta_pos": 2800,
    "precio_venta_restaurante": 2600,
    "precio_venta_mayorista": 2300,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "rollo",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 2800,
      "precio_compra": 1400,
      "precio_venta_mayorista": 2300,
      "precio_venta_restaurante": 2600
    }
  },
  {
    "id": "6c7bf6bc-3e36-5a5f-9808-58f47aef2793",
    "legacy_id": "prod-josase-12001",
    "sku": "12001",
    "nombre": "INTERRUPTOR SENCILLO SOBREPONER AVE",
    "categoria": "Eléctricos & Iluminación",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 4600,
    "precio_venta_pos": 7900,
    "precio_venta_restaurante": 7500,
    "precio_venta_mayorista": 6900,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 7900,
      "precio_compra": 4600,
      "precio_venta_mayorista": 6900,
      "precio_venta_restaurante": 7500
    }
  },
  {
    "id": "b3c0a895-ea82-5d53-aa8a-56874f608208",
    "legacy_id": "prod-josase-12066N",
    "sku": "12066N",
    "nombre": "TOMA DOBLE SOBREPONER BLANCO AVE",
    "categoria": "Eléctricos & Iluminación",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 6400,
    "precio_venta_pos": 11500,
    "precio_venta_restaurante": 10800,
    "precio_venta_mayorista": 9900,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 11500,
      "precio_compra": 6400,
      "precio_venta_mayorista": 9900,
      "precio_venta_restaurante": 10800
    }
  },
  {
    "id": "eef1d416-6b20-51f7-b931-673e07a5dd3a",
    "legacy_id": "prod-josase-16162459",
    "sku": "16162459",
    "nombre": "CABLE DUPLEX UNITEC 2X14 ECONOMICO X ROLLO (100M)",
    "categoria": "Eléctricos & Iluminación",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 92000,
    "precio_venta_pos": 138000,
    "precio_venta_restaurante": 132000,
    "precio_venta_mayorista": 124000,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "rollo",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 138000,
      "precio_compra": 92000,
      "precio_venta_mayorista": 124000,
      "precio_venta_restaurante": 132000
    }
  },
  {
    "id": "a102e5ae-2ee1-57a5-b61a-108f16df68d8",
    "legacy_id": "prod-josase-CABL18",
    "sku": "CABL18",
    "nombre": "CABLE DUPLEX UNITEC 2X12 ECONOMICO X METRO",
    "categoria": "Eléctricos & Iluminación",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 1700,
    "precio_venta_pos": 2900,
    "precio_venta_restaurante": 2700,
    "precio_venta_mayorista": 2500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "m",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 2900,
      "precio_compra": 1700,
      "precio_venta_mayorista": 2500,
      "precio_venta_restaurante": 2700
    }
  },
  {
    "id": "6c79a183-efcd-50c8-bd3c-f90fef9e7529",
    "legacy_id": "prod-josase-10012481",
    "sku": "10012481",
    "nombre": "ESMALTE DOMESTICO BLANCO P-11 1/4 GL",
    "categoria": "Pinturas & Químicos",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 18500,
    "precio_venta_pos": 29500,
    "precio_venta_restaurante": 28000,
    "precio_venta_mayorista": 26200,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "gal",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 29500,
      "precio_compra": 18500,
      "precio_venta_mayorista": 26200,
      "precio_venta_restaurante": 28000
    }
  },
  {
    "id": "3e0ffcd7-581d-50c7-a016-bed5a554fed3",
    "legacy_id": "prod-josase-10014381",
    "sku": "10014381",
    "nombre": "ESMALTE DOMESTICO BLANCO P-11 GALON",
    "categoria": "Pinturas & Químicos",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 64000,
    "precio_venta_pos": 96000,
    "precio_venta_restaurante": 92000,
    "precio_venta_mayorista": 86500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "gal",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 96000,
      "precio_compra": 64000,
      "precio_venta_mayorista": 86500,
      "precio_venta_restaurante": 92000
    }
  },
  {
    "id": "eed5bf07-fc22-53e2-a4f9-afd17c886594",
    "legacy_id": "prod-josase-BROTHN02",
    "sku": "BROTHN02",
    "nombre": "BROCHA 1 THOMAS NEGRA",
    "categoria": "Pinturas & Químicos",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 3900,
    "precio_venta_pos": 6800,
    "precio_venta_restaurante": 6400,
    "precio_venta_mayorista": 5900,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 6800,
      "precio_compra": 3900,
      "precio_venta_mayorista": 5900,
      "precio_venta_restaurante": 6400
    }
  },
  {
    "id": "7147563d-3614-57f4-b173-96690c22cdba",
    "legacy_id": "prod-josase-ME7",
    "sku": "ME7",
    "nombre": "RODILLO EPOXICO MICROFIBRA 7",
    "categoria": "Pinturas & Químicos",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 11200,
    "precio_venta_pos": 18900,
    "precio_venta_restaurante": 17900,
    "precio_venta_mayorista": 16500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 18900,
      "precio_compra": 11200,
      "precio_venta_mayorista": 16500,
      "precio_venta_restaurante": 17900
    }
  },
  {
    "id": "f2cf56da-29dc-53aa-b121-a6a0e646aa62",
    "legacy_id": "prod-josase-100413",
    "sku": "100413",
    "nombre": "UNION REPARACION DESLIZANTE 3 PVC",
    "categoria": "Tubería & Grifería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 9600,
    "precio_venta_pos": 16500,
    "precio_venta_restaurante": 15800,
    "precio_venta_mayorista": 14500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 16500,
      "precio_compra": 9600,
      "precio_venta_mayorista": 14500,
      "precio_venta_restaurante": 15800
    }
  },
  {
    "id": "0e7e472c-9e66-5d20-a745-ef30e6dbd95d",
    "legacy_id": "prod-josase-01177011",
    "sku": "01177011",
    "nombre": "VALVULA ESFERA DUCHA PASO TOTAL GRICOL",
    "categoria": "Tubería & Grifería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 22000,
    "precio_venta_pos": 36500,
    "precio_venta_restaurante": 34900,
    "precio_venta_mayorista": 32500,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 36500,
      "precio_compra": 22000,
      "precio_venta_mayorista": 32500,
      "precio_venta_restaurante": 34900
    }
  },
  {
    "id": "5191c39f-c395-5f6a-a4fe-5feeccac28bb",
    "legacy_id": "prod-josase-01150011",
    "sku": "01150011",
    "nombre": "LLAVE INDIVIDUAL LAVAMANOS GRICOL",
    "categoria": "Tubería & Grifería",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 26500,
    "precio_venta_pos": 42900,
    "precio_venta_restaurante": 41000,
    "precio_venta_mayorista": 38200,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 42900,
      "precio_compra": 26500,
      "precio_venta_mayorista": 38200,
      "precio_venta_restaurante": 41000
    }
  },
  {
    "id": "118ef080-e682-5db7-8dcb-1c364032e439",
    "legacy_id": "prod-josase-142672",
    "sku": "142672",
    "nombre": "TEJA DE ZINC X 3.05 MT IMPORTADA CAL 35",
    "categoria": "Construcción & Materiales",
    "unidad_medida": "und",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 28000,
    "precio_venta_pos": 44500,
    "precio_venta_restaurante": 42500,
    "precio_venta_mayorista": 39800,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "und",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 44500,
      "precio_compra": 28000,
      "precio_venta_mayorista": 39800,
      "precio_venta_restaurante": 42500
    }
  },
  {
    "id": "3c2d0be9-fefa-5b99-8494-b41966d1e6bf",
    "legacy_id": "prod-josase-ALAM06",
    "sku": "ALAM06",
    "nombre": "ALAMBRE DULCE KILO",
    "categoria": "Construcción & Materiales",
    "unidad_medida": "kg",
    "iva": 19,
    "iva_incluido": true,
    "categoria_abc": "B",
    "precio_compra": 5800,
    "precio_venta_pos": 9200,
    "precio_venta_restaurante": 8800,
    "precio_venta_mayorista": 8200,
    "metadata": {
      "rubro": "FERRETERIA",
      "fuente": "Siigo_Josase",
      "tipoImpuesto": "IVA 19%",
      "tenantId": "tenant-03",
      "empresa_id": "e3a1f820-2c7b-4d9a-9e1f-8a0b1c2d3e4f",
      "unidad_comercial": "kg",
      "lote_e2e": "ferreteria_josase_v1",
      "precio_venta_pos": 9200,
      "precio_compra": 5800,
      "precio_venta_mayorista": 8200,
      "precio_venta_restaurante": 8800
    }
  }
]'::jsonb;
    v_item JSONB;
    v_prod_id UUID;
    v_sku TEXT;
    v_nombre TEXT;
BEGIN
    -- 1. Empresa (FK target for bodegas.empresa_id and productos.empresa_id)
    INSERT INTO public.empresas (id, nit, razon_social, nombre_comercial, direccion, telefono, email, activo)
    VALUES (
        v_tenant_id,
        '901.954.321-8',
        'FERRETERIA JOSASE S.A.S.',
        'FERRETERÍA JOSASE S.A.S.',
        'Zona Industrial Calle 45, Bucaramanga',
        '3164696581',
        'diegodiaz@ferreteriajosase.com',
        true
    )
    ON CONFLICT (id) DO NOTHING;

    -- 2. Bodega Principal Josase (canonical UUID for warehouse:1)
    INSERT INTO public.bodegas (id, empresa_id, tenant_id, codigo, nombre, tipo, activa)
    VALUES (
        v_bodega_id,
        v_tenant_id,
        v_tenant_id,
        'BOD-01',
        'Bodega Principal Josase',
        'PRINCIPAL',
        true
    )
    ON CONFLICT (id) DO NOTHING;

    -- 3. Caja Principal Josase (CAJA-01)
    IF NOT EXISTS (
        SELECT 1 FROM public.cajas_pos WHERE empresa_id = v_tenant_id AND codigo = 'CAJA-01'
    ) THEN
        INSERT INTO public.cajas_pos (empresa_id, bodega_id, codigo, nombre, tipo, activa)
        VALUES (v_tenant_id, '1', 'CAJA-01', 'Caja Principal Josase', 'POS', true);
    END IF;

    -- 4. Curated E2E products, catalog, prices, stock_bodegas and initial kardex
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
        v_prod_id := (v_item ->> 'id')::uuid;
        v_sku := v_item ->> 'sku';
        v_nombre := v_item ->> 'nombre';

        INSERT INTO public.productos (
            id, empresa_id, sku, nombre, categoria,
            precio_compra, precio_venta_pos, precio_venta_restaurante, precio_venta_mayorista,
            buffer_seguridad, activo
        ) VALUES (
            v_prod_id,
            v_tenant_id,
            v_sku,
            v_nombre,
            v_item ->> 'categoria',
            COALESCE((v_item ->> 'precio_compra')::numeric, 0),
            COALESCE((v_item ->> 'precio_venta_pos')::numeric, 0),
            COALESCE((v_item ->> 'precio_venta_restaurante')::numeric, 0),
            COALESCE((v_item ->> 'precio_venta_mayorista')::numeric, 0),
            10,
            true
        )
        ON CONFLICT DO NOTHING;

        INSERT INTO public.productos_catalogo (
            id, tenant_id, legacy_id, sku, nombre, categoria, unidad_medida,
            iva, iva_incluido, control_inventario, produccion, categoria_abc, activo, metadata
        ) VALUES (
            v_prod_id,
            v_tenant_id,
            v_item ->> 'legacy_id',
            v_sku,
            v_nombre,
            v_item ->> 'categoria',
            v_item ->> 'unidad_medida',
            COALESCE((v_item ->> 'iva')::numeric, 19),
            COALESCE((v_item ->> 'iva_incluido')::boolean, true),
            true,
            false,
            COALESCE(v_item ->> 'categoria_abc', 'B'),
            true,
            v_item -> 'metadata'
        )
        ON CONFLICT (id) DO NOTHING;

        IF NOT EXISTS (
            SELECT 1 FROM public.productos_precios
            WHERE tenant_id = v_tenant_id AND producto_id = v_prod_id
        ) THEN
            INSERT INTO public.productos_precios (
                tenant_id, producto_id, precio_compra, buffer_seguridad,
                precio_venta_pos, precio_venta_restaurante, precio_venta_mayorista, actualizado_por
            ) VALUES (
                v_tenant_id,
                v_prod_id,
                COALESCE((v_item ->> 'precio_compra')::numeric, 0),
                10,
                COALESCE((v_item ->> 'precio_venta_pos')::numeric, 0),
                COALESCE((v_item ->> 'precio_venta_restaurante')::numeric, 0),
                COALESCE((v_item ->> 'precio_venta_mayorista')::numeric, 0),
                'seed-ferreteria-josase-e2e'
            );
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM public.stock_bodegas
            WHERE tenant_id = v_tenant_id AND bodega_id = v_bodega_id AND sku = v_sku AND cantidad > 0
        ) AND NOT EXISTS (
            SELECT 1 FROM public.inventario_movimientos
            WHERE tenant_id = v_tenant_id AND sku = v_sku AND tipo = 'CARGA_INICIAL_PRUEBAS'
        ) THEN
            INSERT INTO public.stock_bodegas (
                tenant_id, bodega_id, producto_id, sku, cantidad, stock_reservado, stock_minimo, updated_at
            ) VALUES (
                v_tenant_id, v_bodega_id, v_prod_id, v_sku, 100, 0, 5, now()
            )
            ON CONFLICT (bodega_id, producto_id) DO UPDATE SET
                cantidad = EXCLUDED.cantidad,
                stock_reservado = 0,
                stock_minimo = EXCLUDED.stock_minimo,
                updated_at = now()
            WHERE public.stock_bodegas.cantidad = 0;

            INSERT INTO public.inventario_movimientos (
                tenant_id, tipo, sku, nombre_producto, producto_id,
                bodega_destino_id, cantidad, referencia_tipo, actor, notas
            ) VALUES (
                v_tenant_id,
                'CARGA_INICIAL_PRUEBAS',
                v_sku,
                v_nombre,
                v_prod_id,
                v_bodega_id,
                100,
                'SEED_TEST',
                'system_seed',
                'Inicialización stock básico pruebas POS'
            );
        END IF;
    END LOOP;
END $$;
