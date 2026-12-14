// src/services/stockSeedService.ts
// Servicio idempotente de inicialización de stock básico para pruebas POS (TAREA 02)

import {
  useInventoryStore,
  buildStockFlatMap,
  persistStockReservedForTenant,
  type Producto,
} from '../store/useInventoryStore';
import { useMovementStore, type MovimientoInventario } from '../store/useMovementStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { useAuthStore } from '../store/useAuthStore';
import { getSupabaseClient } from '../lib/supabase';
import * as localDb from './localDb';
import type { KardexMovement } from '../types/erp.types';
import {
  resolveWarehouseKey,
  resolveWarehouseStockBucket,
  normalizeWarehouseSlug,
} from '../utils/warehouseKeyResolver';
import { resolveTenantUuid } from '../utils/canonicalUuid';

export const DEFAULT_TEST_STOCK = 50;
export const DEFAULT_MIN_STOCK = 5;
export const SEED_MOVEMENT_REASON = 'Inicialización stock básico pruebas POS';

export interface SeedBasicStockOptions {
  tenantId?: string;
  bodegaId?: string;
  defaultTestStock?: number;
  minStock?: number;
  actor?: string;
  forceLocalOnly?: boolean;
}

export interface SeedBasicStockResult {
  ok: boolean;
  tenantId: string;
  bodegaId: string;
  bodegaNombre: string;
  totalProducts: number;
  seededCount: number;
  skippedCount: number;
  defaultTestStock: number;
  minStock: number;
  source: 'supabase_rpc' | 'local';
  error?: string;
}

function loadScopedKardexSafe(tenantId: string): KardexMovement[] {
  const scoped = localDb.loadForTenant<KardexMovement[] | null>('kardex_movements', tenantId, null);
  if (Array.isArray(scoped)) return scoped;
  if (
    tenantId === 'tenant-01' ||
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test')
  ) {
    const legacy = localDb.load<KardexMovement[]>('kardex_movements', []);
    return Array.isArray(legacy) ? legacy : [];
  }
  return [];
}

function isSupabaseConfiguredEnv(): boolean {
  if (typeof import.meta === 'undefined' || !(import.meta as any).env) return false;
  const env = (import.meta as any).env;
  const url = env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_MAESTRO_ERP_PEZCA_SUPABASE_URL || '';
  const key = env.VITE_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_MAESTRO_ERP_PEZCA_SUPABASE_ANON_KEY || '';
  return Boolean(typeof url === 'string' && url.trim() && typeof key === 'string' && key.trim());
}

/**
 * Inicializa stock básico operativo (por defecto 50 uds, mínimo 5 uds) de forma idempotente
 * para el 100% de los productos activos con control de inventario que tengan stock <= 0
 * y no registren movimientos previos en la bodega principal del tenant.
 */
export async function seedBasicStock(
  options: SeedBasicStockOptions = {}
): Promise<SeedBasicStockResult> {
  const authState = useAuthStore.getState();
  const tenantId = (options.tenantId || authState.activeTenant?.id || 'tenant-01').trim();
  const defaultTestStock = options.defaultTestStock ?? DEFAULT_TEST_STOCK;
  const minStock = options.minStock ?? DEFAULT_MIN_STOCK;
  const actor =
    (options.actor || authState.currentUser?.nombre || authState.currentUser?.id || 'system_seed').trim() ||
    'system_seed';

  const whState =
    typeof (useWarehouseStore as any)?.getState === 'function'
      ? useWarehouseStore.getState()
      : undefined;
  const bodegas = whState?.bodegas || [];
  const primaryBodega = options.bodegaId
    ? undefined
    : whState?.getPrimaryBodega?.() || bodegas.find((b) => b.activa !== false);
  const resolvedWh = resolveWarehouseKey(options.bodegaId || primaryBodega || '1', bodegas);

  if (!Number.isFinite(defaultTestStock) || defaultTestStock <= 0) {
    return {
      ok: false,
      tenantId,
      bodegaId: resolvedWh.bodegaId,
      bodegaNombre: resolvedWh.bodegaNombre,
      totalProducts: 0,
      seededCount: 0,
      skippedCount: 0,
      defaultTestStock,
      minStock,
      source: 'local',
      error: 'defaultTestStock debe ser mayor a 0',
    };
  }

  if (!Number.isFinite(minStock) || minStock < 0) {
    return {
      ok: false,
      tenantId,
      bodegaId: resolvedWh.bodegaId,
      bodegaNombre: resolvedWh.bodegaNombre,
      totalProducts: 0,
      seededCount: 0,
      skippedCount: 0,
      defaultTestStock,
      minStock,
      source: 'local',
      error: 'minStock debe ser mayor o igual a 0',
    };
  }

  // 1. Invocar RPC idempotente en Supabase si está configurado y !forceLocalOnly
  let rpcSucceeded = false;
  let rpcSeededCount = 0;
  let rpcSkippedCount = 0;

  if (!options.forceLocalOnly && isSupabaseConfiguredEnv()) {
    try {
      const sb = getSupabaseClient();
      if (sb && typeof sb.rpc === 'function') {
        let canCallRpc = true;
        if (sb.auth && typeof sb.auth.getSession === 'function') {
          const { data: sessionData } = await sb.auth.getSession();
          if (!sessionData?.session?.user?.id) {
            canCallRpc = false;
          }
        }
        if (canCallRpc) {
          const tenantUuid = resolveTenantUuid(tenantId) || tenantId;
          const { data: rpcData, error: rpcError } = await sb.rpc('seed_basic_stock', {
            p_tenant_id: tenantUuid,
            p_default_test_stock: defaultTestStock,
            p_min_stock: minStock,
            p_actor: actor,
          });
          if (!rpcError && rpcData && (rpcData as any).ok !== false) {
            rpcSucceeded = true;
            rpcSeededCount = Number((rpcData as any).seeded_count ?? 0);
            rpcSkippedCount = Number((rpcData as any).skipped_count ?? 0);
          }
        }
      }
    } catch {
      // Fallback limpio a ejecución local/demo
    }
  }

  // 2. Sincronización / Seed local O(N) sobre el 100% de los productos activos del store
  const invState = useInventoryStore.getState();
  const products = invState.products || [];

  if (rpcSucceeded && products.length === 0) {
    return {
      ok: true,
      tenantId,
      bodegaId: resolvedWh.bodegaId,
      bodegaNombre: resolvedWh.bodegaNombre,
      totalProducts: rpcSeededCount + rpcSkippedCount,
      seededCount: rpcSeededCount,
      skippedCount: rpcSkippedCount,
      defaultTestStock,
      minStock,
      source: 'supabase_rpc',
    };
  }

  // Construir Set de SKUs/IDs con movimientos previos desde useMovementStore y localDb kardex_movements
  const priorMovedKeys = new Set<string>();
  const currentMovimientos = useMovementStore.getState().movimientos || [];
  for (let i = 0; i < currentMovimientos.length; i++) {
    const m = currentMovimientos[i] as any;
    if (!m) continue;
    if (m.tenantId && m.tenantId !== tenantId) continue;
    if (m.sku) priorMovedKeys.add(String(m.sku));
    if (m.productoId) priorMovedKeys.add(String(m.productoId));
    if (m.producto_id) priorMovedKeys.add(String(m.producto_id));
  }

  const existingKardex = loadScopedKardexSafe(tenantId);
  for (let i = 0; i < existingKardex.length; i++) {
    const k = existingKardex[i];
    if (!k) continue;
    if (k.sku) priorMovedKeys.add(String(k.sku));
    if (k.producto_id) priorMovedKeys.add(String(k.producto_id));
  }

  const currentStock = invState.stock || {};
  const currentReserved = invState.stockReserved || {};
  const { matchedKey: stockBucketKey, bucket: currentWhBucket } = resolveWarehouseStockBucket(
    currentStock,
    resolvedWh.canonicalKey,
    bodegas
  );
  const { matchedKey: reservedBucketKey, bucket: currentReservedBucket } =
    resolveWarehouseStockBucket(currentReserved, resolvedWh.canonicalKey, bodegas);

  const nextWhBucket: Record<string, number> = { ...currentWhBucket };
  const nextReservedBucket: Record<string, number> = { ...currentReservedBucket };
  const nextProducts: Producto[] = new Array(products.length);
  const newMovimientos: MovimientoInventario[] = [];
  const newKardexRows: KardexMovement[] = [];

  const nowIso = new Date().toISOString();
  const docRef = `SEED-${tenantId}`;
  let seededCount = 0;
  let skippedCount = 0;
  let trackedTotal = 0;

  for (let i = 0; i < products.length; i++) {
    const prod = products[i];
    if (!prod || prod.activo === false || prod.control_inventario === false) {
      nextProducts[i] = prod;
      continue;
    }

    trackedTotal += 1;
    const sku = (prod.sku || prod.id || '').trim();
    const prodId = (prod.id || sku).trim();

    if (!sku && !prodId) {
      nextProducts[i] = prod;
      skippedCount += 1;
      continue;
    }

    const stockBySku = sku ? Number(currentWhBucket[sku] ?? 0) : 0;
    const stockById = prodId && prodId !== sku ? Number(currentWhBucket[prodId] ?? 0) : 0;
    const currentStockActual = Math.max(
      Number.isFinite(stockBySku) ? stockBySku : 0,
      Number.isFinite(stockById) ? stockById : 0
    );

    const hasPriorMovement =
      (sku && priorMovedKeys.has(sku)) || (prodId && priorMovedKeys.has(prodId));

    if (currentStockActual > 0 || hasPriorMovement) {
      nextProducts[i] = prod;
      skippedCount += 1;
      continue;
    }

    const canonicalSku = sku || prodId;
    nextWhBucket[canonicalSku] = defaultTestStock;
    nextReservedBucket[canonicalSku] = 0;
    if (prodId && prodId !== canonicalSku && Object.prototype.hasOwnProperty.call(nextWhBucket, prodId)) {
      nextWhBucket[prodId] = defaultTestStock;
      nextReservedBucket[prodId] = 0;
    }

    nextProducts[i] =
      prod.buffer_seguridad === minStock
        ? prod
        : { ...prod, buffer_seguridad: minStock };

    const costoUnit = Number(prod.precio_compra ?? 0) || 0;
    const costoTotal = Math.round(defaultTestStock * costoUnit);

    newMovimientos.push({
      id: `seed-mov-${tenantId}-${canonicalSku}-${i}`,
      tenantId,
      timestamp: nowIso,
      tipo: 'CARGA_INICIAL_PRUEBAS',
      sku: canonicalSku,
      nombreProducto: prod.nombre || canonicalSku,
      bodegaDestino: resolvedWh.bodegaUuid,
      cantidad: defaultTestStock,
      lote: 'SEED-POS',
      referenciaId: docRef,
      referenciaTipo: 'SEED_TEST',
      actor,
      notas: SEED_MOVEMENT_REASON,
    });

    newKardexRows.push({
      id: `seed-kardex-${tenantId}-${canonicalSku}-${i}`,
      fecha: nowIso,
      producto_id: prodId || canonicalSku,
      sku: canonicalSku,
      nombre_producto: prod.nombre || canonicalSku,
      tipo_movimiento: 'CARGA_INICIAL_PRUEBAS',
      cantidad_kg: defaultTestStock,
      costo_unitario: costoUnit,
      costo_total: costoTotal,
      saldo_cantidad_kg: defaultTestStock,
      saldo_costo_promedio: costoUnit,
      saldo_valor_total: costoTotal,
      documento_referencia: docRef,
      usuario_responsable: actor,
      bodega_id: resolvedWh.bodegaId,
      bodega_nombre: resolvedWh.bodegaNombre,
      notas: SEED_MOVEMENT_REASON,
    });

    seededCount += 1;
  }

  // 3. Aplicar mutaciones en una única pasada inmutable O(N)
  if (seededCount > 0) {
    const normalizedAliases = new Set(resolvedWh.aliases.map((a) => normalizeWarehouseSlug(a)));

    const nextStock: Record<string, Record<string, number>> = { ...currentStock };
    let updatedStockAlias = false;
    for (const existingKey of Object.keys(currentStock)) {
      if (
        existingKey === stockBucketKey ||
        normalizedAliases.has(normalizeWarehouseSlug(existingKey))
      ) {
        nextStock[existingKey] = {
          ...(currentStock[existingKey] || {}),
          ...nextWhBucket,
        };
        updatedStockAlias = true;
      }
    }
    if (!updatedStockAlias) {
      nextStock[stockBucketKey] = nextWhBucket;
    }

    const nextReserved: Record<string, Record<string, number>> = { ...currentReserved };
    let updatedReservedAlias = false;
    for (const existingKey of Object.keys(currentReserved)) {
      if (
        existingKey === reservedBucketKey ||
        normalizedAliases.has(normalizeWarehouseSlug(existingKey))
      ) {
        nextReserved[existingKey] = {
          ...(currentReserved[existingKey] || {}),
          ...nextReservedBucket,
        };
        updatedReservedAlias = true;
      }
    }
    if (!updatedReservedAlias) {
      nextReserved[reservedBucketKey] = nextReservedBucket;
    }

    useInventoryStore.setState((state) => ({
      products: nextProducts,
      stock: nextStock,
      stockFlatMap: buildStockFlatMap(nextStock),
      stockReserved: nextReserved,
      stockMutationBatch: state.stockMutationBatch + 1,
      lastUpdatedSkus: newMovimientos.map((m) => m.sku),
    }));

    try {
      localDb.saveForTenant('stock', tenantId, nextStock);
    } catch {
      // Ignorar QuotaExceeded en navegadores con dataset masivo
    }
    persistStockReservedForTenant(tenantId, nextReserved);

    const nextKardex = [...existingKardex, ...newKardexRows];
    try {
      localDb.saveForTenant('kardex_movements', tenantId, nextKardex);
      if (
        tenantId === 'tenant-01' &&
        typeof import.meta !== 'undefined' &&
        (import.meta as any).env?.MODE === 'test'
      ) {
        localDb.save('kardex_movements', nextKardex);
      }
    } catch {
      // Ignorar QuotaExceeded
    }

    useMovementStore.setState((state) => {
      const nextMovs = [...newMovimientos, ...state.movimientos];
      try {
        localDb.saveForTenant('movimientos', tenantId, nextMovs);
      } catch {
        // Ignorar QuotaExceeded
      }
      return { movimientos: nextMovs };
    });
  }

  return {
    ok: true,
    tenantId,
    bodegaId: resolvedWh.bodegaId,
    bodegaNombre: resolvedWh.bodegaNombre,
    totalProducts: trackedTotal,
    seededCount: rpcSucceeded && seededCount === 0 ? rpcSeededCount : seededCount,
    skippedCount: rpcSucceeded && seededCount === 0 ? rpcSkippedCount : skippedCount,
    defaultTestStock,
    minStock,
    source: rpcSucceeded ? 'supabase_rpc' : 'local',
  };
}
