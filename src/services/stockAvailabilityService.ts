// src/services/stockAvailabilityService.ts
// T-053-14: Consulta unificada de disponibilidad de stock L1 -> L3 (Edge Proxy + Single-Flight) -> L4 (Supabase)

import { useInventoryStore } from '../store/useInventoryStore';
import { getSupabaseClient } from '../lib/supabase';
import { upstashCacheService } from './upstashCacheService';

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
