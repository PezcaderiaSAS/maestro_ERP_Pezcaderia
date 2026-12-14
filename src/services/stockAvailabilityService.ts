// src/services/stockAvailabilityService.ts
// T-053-14 + POS Multivendedor: Consulta unificada de disponibilidad de stock (neto = actual - reservado)

import { useInventoryStore } from '../store/useInventoryStore';
import { getSupabaseClient } from '../lib/supabase';
import { upstashCacheService } from './upstashCacheService';
import {
  resolveWarehouseStockBucket,
  type WarehouseDescriptor,
} from '../utils/warehouseKeyResolver';

export type ProductStockLookupKey =
  | string
  | {
      id?: string;
      sku?: string;
      control_inventario?: boolean;
    };

export interface StockValidationResult {
  ok: boolean;
  disponible: number;
  solicitado: number;
  sku?: string;
  error?: string;
}

function readBucketStockValue(
  bucket: Record<string, number> | undefined | null,
  skuKey: string,
  idKey: string
): number {
  if (!bucket || typeof bucket !== 'object') return 0;
  const hasSku = Boolean(skuKey && Object.prototype.hasOwnProperty.call(bucket, skuKey));
  const hasId = Boolean(
    idKey && idKey !== skuKey && Object.prototype.hasOwnProperty.call(bucket, idKey)
  );

  const skuVal = hasSku ? Number(bucket[skuKey]) : 0;
  const cleanSkuVal = Number.isFinite(skuVal) ? Math.max(0, skuVal) : 0;
  if (cleanSkuVal > 0) {
    return cleanSkuVal;
  }

  if (hasId) {
    const idVal = Number(bucket[idKey]);
    const cleanIdVal = Number.isFinite(idVal) ? Math.max(0, idVal) : 0;
    if (cleanIdVal > 0 || !hasSku) {
      return cleanIdVal;
    }
  }

  return cleanSkuVal;
}

/**
 * Calcula stock_disponible = max(0, stock_actual - stock_reservado) en la bodega activa.
 * Verifica tanto product.sku como product.id sin doble conteo, y retorna Infinity si control_inventario === false.
 */
export function getNetAvailableStock(
  stock: Record<string, Record<string, number>> | undefined | null,
  stockReserved: Record<string, Record<string, number>> | undefined | null,
  productOrKey: ProductStockLookupKey,
  bodegaDescriptor?: string | WarehouseDescriptor | null,
  bodegas?: Array<WarehouseDescriptor>
): number {
  if (
    typeof productOrKey === 'object' &&
    productOrKey !== null &&
    productOrKey.control_inventario === false
  ) {
    return Infinity;
  }

  const skuKey =
    typeof productOrKey === 'string'
      ? productOrKey.trim()
      : (productOrKey?.sku || '').trim();
  const idKey =
    typeof productOrKey === 'string'
      ? ''
      : (productOrKey?.id || '').trim();

  if (!skuKey && !idKey) return 0;

  const { bucket: stockBucket } = resolveWarehouseStockBucket(stock, bodegaDescriptor, bodegas);
  const { bucket: reservedBucket } = resolveWarehouseStockBucket(
    stockReserved,
    bodegaDescriptor,
    bodegas
  );

  const physical = readBucketStockValue(stockBucket, skuKey, idKey);
  const reserved = readBucketStockValue(reservedBucket, skuKey, idKey);

  return Math.max(0, Number((physical - reserved).toFixed(4)));
}

export function formatInsufficientStockError(disponible: number): string {
  const cleanQty = Number.isFinite(disponible)
    ? Number(Math.max(0, disponible).toFixed(3))
    : 0;
  return `Stock disponible insuficiente (${cleanQty} uds)`;
}

export function validateStockAvailability(
  stock: Record<string, Record<string, number>> | undefined | null,
  stockReserved: Record<string, Record<string, number>> | undefined | null,
  productOrKey: ProductStockLookupKey,
  requestedQty: number,
  bodegaDescriptor?: string | WarehouseDescriptor | null,
  bodegas?: Array<WarehouseDescriptor>
): StockValidationResult {
  const disponible = getNetAvailableStock(
    stock,
    stockReserved,
    productOrKey,
    bodegaDescriptor,
    bodegas
  );
  const solicitado = Math.max(0, Number(requestedQty) || 0);
  const sku =
    typeof productOrKey === 'string'
      ? productOrKey
      : productOrKey?.sku || productOrKey?.id;

  if (disponible === Infinity || disponible + 1e-6 >= solicitado) {
    return { ok: true, disponible, solicitado, sku };
  }

  return {
    ok: false,
    disponible,
    solicitado,
    sku,
    error: formatInsufficientStockError(disponible),
  };
}

export async function getAvailableStock(
  tenantId: string,
  warehouseId: string,
  sku: string
): Promise<number> {
  // 1. Nivel L1: Caché plano en memoria Zustand (< 0.05ms)
  const l1Val = useInventoryStore.getState().stockFlatMap.get(`${sku}__${warehouseId}`);
  if (l1Val !== undefined) {
    return l1Val;
  }

  // 2. Nivel L3 (Upstash Proxy con Single-Flight + XFetch) -> L4 (Supabase wms_stock)
  const cacheKey = `stock:${warehouseId}:${sku}`;
  const qty = await upstashCacheService.getOrFetch<number>(
    tenantId,
    cacheKey,
    async () => {
      const sb = getSupabaseClient();
      const { data, error } = await sb
        .from('wms_stock')
        .select('quantity')
        .eq('tenant_id', tenantId)
        .eq('warehouse_id', warehouseId)
        .eq('sku', sku);

      if (error || !Array.isArray(data)) return 0;
      return data.reduce((sum, row) => sum + Number((row as any).quantity || 0), 0);
    },
    { ttlSeconds: 30, beta: 1.0 }
  );

  // Hidratar L1 para lecturas subsecuentes O(1)
  useInventoryStore.getState().setStock((prev: Record<string, Record<string, number>>) => ({
    ...prev,
    [warehouseId]: {
      ...(prev[warehouseId] || {}),
      [sku]: qty,
    },
  }));

  return qty;
}
