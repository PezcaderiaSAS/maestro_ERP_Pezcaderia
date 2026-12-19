#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import {
  toCanonicalUuid,
  loadEnvConfig,
  resolveSupabaseAdminCredentials,
  validateSupabaseUrlAndKeyPair,
  extractProjectRefFromUrl,
  extractProjectRefFromJwt,
  CANONICAL_TENANT_SEEDS,
} from './provision-rbac-users.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

export function loadCuratedJosaseE2EItems() {
  const itemsPath = path.join(ROOT_DIR, 'src/data/items_ferreteria_josase.json');
  const batchTsPath = path.join(ROOT_DIR, 'src/data/ferreteriaJosaseE2EBatch.ts');

  const tsSrc = fs.readFileSync(batchTsPath, 'utf8');
  const match = tsSrc.match(/export const FERRETERIA_JOSASE_E2E_BATCH[^=]*=\s*(\[[\s\S]*?\n\]);/);
  if (!match) {
    throw new Error('No se pudo extraer FERRETERIA_JOSASE_E2E_BATCH desde src/data/ferreteriaJosaseE2EBatch.ts');
  }
  const batchSpecs = Function(`"use strict"; return (${match[1]});`)();
  const allItems = JSON.parse(fs.readFileSync(itemsPath, 'utf8'));
  const bySku = new Map(allItems.map((it) => [String(it.sku), it]));

  return batchSpecs.map((spec) => {
    const base = bySku.get(String(spec.sku)) || {};
    return {
      ...base,
      id: base.id || `prod-josase-${spec.sku}`,
      sku: String(spec.sku),
      nombre: base.nombre || `Producto Ferretería ${spec.sku}`,
      categoria: spec.categoria || base.categoria || 'Ferretería General',
      unidadMedida: spec.unidadMedida || base.unidadMedida || 'und',
      iva: base.iva ?? 19,
      ivaIncluido: base.ivaIncluido ?? true,
      control_inventario: true,
      produccion: false,
      categoriaABC: base.categoriaABC || 'B',
      activo: true,
      precio_compra: spec.precio_compra,
      precio_venta_pos: spec.precio_venta_pos,
      precio_venta_mayorista: spec.precio_venta_mayorista,
      precio_venta_restaurante: spec.precio_venta_restaurante,
      stockInicial: 100,
      metadata: {
        ...(base.metadata && typeof base.metadata === 'object' ? base.metadata : {}),
        rubro: 'FERRETERIA',
        unidad_comercial: spec.unidadComercial,
        lote_e2e: 'ferreteria_josase_v1',
        tenantId: 'tenant-03',
      },
    };
  });
}

export async function seedFerreteriaJosaseE2E({ dryRun = false } = {}) {
  const env = loadEnvConfig();
  const { supabaseUrl, serviceRoleKey } = resolveSupabaseAdminCredentials(env);
  const curatedItems = loadCuratedJosaseE2EItems();

  if (dryRun) {
    const refCheck =
      supabaseUrl && serviceRoleKey
        ? validateSupabaseUrlAndKeyPair(supabaseUrl, serviceRoleKey)
        : {
            urlRef: extractProjectRefFromUrl(supabaseUrl),
            jwtRef: extractProjectRefFromJwt(serviceRoleKey),
          };

    return {
      ok: true,
      dryRun: true,
      projectRef: refCheck.urlRef || refCheck.jwtRef || null,
      tenantSlug: 'tenant-03',
      curatedCount: curatedItems.length,
      skus: curatedItems.map((i) => i.sku),
    };
  }

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      'Faltan variables MAESTRO_ERP_PEZCA_SUPABASE_URL y MAESTRO_ERP_PEZCA_SUPABASE_SERVICE_ROLE_KEY en .env.local'
    );
  }

  const { urlRef } = validateSupabaseUrlAndKeyPair(supabaseUrl, serviceRoleKey);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Asegurar tenant Ferretería Josase (tenant-03)
  const josaseSeed = CANONICAL_TENANT_SEEDS.find((t) => t.slug === 'tenant-03');
  const { data: existingTenants, error: tFetchErr } = await adminClient
    .from('tenants')
    .select('id, slug, nit');
  if (tFetchErr) throw new Error(`Error consultando tenants: ${tFetchErr.message}`);

  const matchedTenant = (existingTenants || []).find(
    (t) => t.slug === 'tenant-03' || t.nit === josaseSeed.nit
  );
  let tenantUuid;
  if (matchedTenant) {
    tenantUuid = matchedTenant.id;
  } else {
    const { data: insertedTenant, error: tInsErr } = await adminClient
      .from('tenants')
      .insert(josaseSeed)
      .select('id')
      .single();
    if (tInsErr) throw new Error(`Error creando tenant-03: ${tInsErr.message}`);
    tenantUuid = insertedTenant.id;
  }

  // 1.5. Asegurar empresa espejo en public.empresas (FK para bodegas y productos)
  const { error: empErr } = await adminClient.from('empresas').upsert(
    {
      id: tenantUuid,
      nit: josaseSeed.nit,
      razon_social: josaseSeed.razon_social,
      nombre_comercial: josaseSeed.razon_social,
      direccion: josaseSeed.direccion || null,
      telefono: josaseSeed.telefono || null,
      email: 'diegodiaz@ferreteriajosase.com',
      activo: true,
    },
    { onConflict: 'id' }
  );
  if (empErr) throw new Error(`Error sincronizando empresas Josase: ${empErr.message}`);

  // 2. Asegurar Bodega Principal Josase
  const { data: existingBodegas, error: bFetchErr } = await adminClient
    .from('bodegas')
    .select('id, nombre')
    .eq('tenant_id', tenantUuid);
  if (bFetchErr) throw new Error(`Error consultando bodegas: ${bFetchErr.message}`);

  let bodegaUuid;
  const principalBodega = (existingBodegas || []).find((b) =>
    /principal|josase/i.test(String(b.nombre || ''))
  );
  if (principalBodega) {
    bodegaUuid = principalBodega.id;
  } else {
    const deterministicBodId = toCanonicalUuid('1', 'warehouse');
    const { data: insertedBod, error: bInsErr } = await adminClient
      .from('bodegas')
      .insert({
        id: deterministicBodId,
        empresa_id: tenantUuid,
        tenant_id: tenantUuid,
        codigo: 'BOD-01',
        nombre: 'Bodega Principal Josase',
        tipo: 'PRINCIPAL',
        activa: true,
      })
      .select('id')
      .single();
    if (bInsErr) throw new Error(`Error creando bodega principal Josase: ${bInsErr.message}`);
    bodegaUuid = insertedBod.id;
  }

  // 3. Asegurar Caja Principal Josase (CAJA-01)
  const { data: existingCajas, error: cFetchErr } = await adminClient
    .from('cajas_pos')
    .select('id, codigo')
    .eq('empresa_id', tenantUuid);
  if (cFetchErr) throw new Error(`Error consultando cajas_pos: ${cFetchErr.message}`);

  if (!existingCajas || existingCajas.length === 0) {
    const { error: cInsErr } = await adminClient.from('cajas_pos').insert({
      empresa_id: tenantUuid,
      bodega_id: '1',
      codigo: 'CAJA-01',
      nombre: 'Caja Principal Josase',
      tipo: 'POS',
      activa: true,
    });
    if (cInsErr) throw new Error(`Error creando CAJA-01 Josase: ${cInsErr.message}`);
  }

  // 4. Upsert idempotente de productos_catalogo, productos_precios y stock_bodegas
  const { data: existingCatalog, error: pFetchErr } = await adminClient
    .from('productos_catalogo')
    .select('id, sku, legacy_id')
    .eq('tenant_id', tenantUuid);
  if (pFetchErr) throw new Error(`Error consultando productos_catalogo: ${pFetchErr.message}`);

  const catalogIdBySku = new Map(
    (existingCatalog || []).map((row) => [String(row.sku), row.id])
  );

  let upsertedCatalog = 0;
  let upsertedPrices = 0;
  let upsertedStock = 0;

  for (const item of curatedItems) {
    const canonicalProductUuid =
      catalogIdBySku.get(item.sku) || toCanonicalUuid(item.id, 'productos_catalogo');

    const catalogPayload = {
      id: canonicalProductUuid,
      tenant_id: tenantUuid,
      legacy_id: item.id,
      sku: item.sku,
      nombre: item.nombre,
      categoria: item.categoria,
      unidad_medida: item.unidadMedida,
      iva: item.iva,
      iva_incluido: item.ivaIncluido,
      control_inventario: true,
      produccion: false,
      categoria_abc: item.categoriaABC,
      activo: true,
      metadata: {
        ...item.metadata,
        precio_venta_pos: item.precio_venta_pos,
        precio_compra: item.precio_compra,
        precio_venta_mayorista: item.precio_venta_mayorista,
        precio_venta_restaurante: item.precio_venta_restaurante,
      },
    };

    const existingId = catalogIdBySku.get(item.sku);
    if (existingId) {
      const { error: updErr } = await adminClient
        .from('productos_catalogo')
        .update(catalogPayload)
        .eq('id', existingId)
        .eq('tenant_id', tenantUuid);
      if (updErr) throw new Error(`Error actualizando producto ${item.sku}: ${updErr.message}`);
    } else {
      const { error: insErr } = await adminClient
        .from('productos_catalogo')
        .upsert(catalogPayload, { onConflict: 'id' });
      if (insErr) throw new Error(`Error insertando producto ${item.sku}: ${insErr.message}`);
    }
    upsertedCatalog++;

    // Precio vigente en productos_precios
    const { data: existingPrices, error: prFetchErr } = await adminClient
      .from('productos_precios')
      .select('id')
      .eq('tenant_id', tenantUuid)
      .eq('producto_id', canonicalProductUuid)
      .limit(1);
    if (prFetchErr) throw new Error(`Error consultando precio ${item.sku}: ${prFetchErr.message}`);

    const pricePayload = {
      tenant_id: tenantUuid,
      producto_id: canonicalProductUuid,
      precio_compra: item.precio_compra,
      buffer_seguridad: 10,
      precio_venta_pos: item.precio_venta_pos,
      precio_venta_restaurante: item.precio_venta_restaurante,
      precio_venta_mayorista: item.precio_venta_mayorista,
      actualizado_por: 'seed-ferreteria-josase-e2e',
    };

    if (existingPrices && existingPrices.length > 0) {
      const { error: prUpdErr } = await adminClient
        .from('productos_precios')
        .update(pricePayload)
        .eq('id', existingPrices[0].id);
      if (prUpdErr) throw new Error(`Error actualizando precio ${item.sku}: ${prUpdErr.message}`);
    } else {
      const { error: prInsErr } = await adminClient
        .from('productos_precios')
        .insert(pricePayload);
      if (prInsErr) throw new Error(`Error insertando precio ${item.sku}: ${prInsErr.message}`);
    }
    upsertedPrices++;

    // Producto espejo en public.productos (FK para stock_bodegas.producto_id)
    const { error: prodLegacyErr } = await adminClient.from('productos').upsert(
      {
        id: canonicalProductUuid,
        empresa_id: tenantUuid,
        sku: item.sku,
        nombre: item.nombre,
        categoria: item.categoria,
        precio_compra: item.precio_compra,
        precio_venta_pos: item.precio_venta_pos,
        precio_venta_restaurante: item.precio_venta_restaurante,
        precio_venta_mayorista: item.precio_venta_mayorista,
        buffer_seguridad: 10,
        activo: true,
      },
      { onConflict: 'id' }
    );
    if (prodLegacyErr) throw new Error(`Error actualizando productos ${item.sku}: ${prodLegacyErr.message}`);

    // Stock en bodega principal (cantidad = 100, reservado = 0, minimo = 5)
    const { error: stErr } = await adminClient.from('stock_bodegas').upsert(
      {
        tenant_id: tenantUuid,
        bodega_id: bodegaUuid,
        producto_id: canonicalProductUuid,
        sku: item.sku,
        cantidad: 100,
        stock_reservado: 0,
        stock_minimo: 5,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'bodega_id,producto_id' }
    );
    if (stErr) throw new Error(`Error actualizando stock ${item.sku}: ${stErr.message}`);
    upsertedStock++;
  }

  return {
    ok: true,
    dryRun: false,
    projectRef: urlRef,
    tenantUuid,
    bodegaUuid,
    upsertedCatalog,
    upsertedPrices,
    upsertedStock,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const dryRun = process.argv.includes('--dry-run');
  seedFerreteriaJosaseE2E({ dryRun })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((err) => {
      console.error('[seed-ferreteria-josase-e2e] Error:', err.message);
      process.exitCode = 1;
    });
}
