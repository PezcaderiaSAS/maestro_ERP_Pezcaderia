// src/views/pos/posCatalogFilter.utils.ts
// Helpers puros para clasificación de facturabilidad y priorización del catálogo POS.

import type { Product } from '../../types/erp.types';
import type { BodegaStockItem } from './posWarehouseStock.utils';

export function getCatalogProductPrice(p: Product): number {
  const raw =
    p?.precio_venta_pos ||
    (p as any)?.precioVenta ||
    (p as any)?.precio ||
    0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

export function isNoControlProduct(p: Product): boolean {
  return p?.control_inventario === false || (p as any)?.controlInventario === false;
}

export function getCatalogAvailableStock(
  p: Product,
  stockMap: Record<string, number>,
  warehouseStockMap?: Record<string, BodegaStockItem[]>
): number {
  const bodegasStock =
    (p?.id ? warehouseStockMap?.[p.id] : undefined) ||
    (p?.sku ? warehouseStockMap?.[p.sku] : undefined) ||
    [];
  const skuStock = p?.sku ? stockMap?.[p.sku] : undefined;
  const idStock = p?.id ? stockMap?.[p.id] : undefined;

  let rawStock = 0;
  if (typeof skuStock === 'number' && Number.isFinite(skuStock)) {
    rawStock = skuStock;
  } else if (typeof idStock === 'number' && Number.isFinite(idStock)) {
    rawStock = idStock;
  } else if (bodegasStock.length > 0) {
    rawStock = bodegasStock.reduce((acc, b) => acc + (b.cantidad || 0), 0);
  }

  return Number.isFinite(rawStock) ? rawStock : 0;
}

export function isBillableProduct(
  p: Product,
  stockMap: Record<string, number>,
  warehouseStockMap?: Record<string, BodegaStockItem[]>
): boolean {
  if (!p) return false;
  const price = getCatalogProductPrice(p);
  if (price <= 0) return false;
  if (isNoControlProduct(p)) return true;
  return getCatalogAvailableStock(p, stockMap, warehouseStockMap) > 0;
}

export interface PrioritizeBillableOptions {
  onlyBillable?: boolean;
}

export interface CatalogBillabilityStats {
  totalCount: number;
  billableCount: number;
  zeroPriceCount: number;
  outOfStockPricedCount: number;
}

export function countCatalogBillability(
  products: readonly Product[],
  stockMap: Record<string, number>,
  warehouseStockMap?: Record<string, BodegaStockItem[]>
): CatalogBillabilityStats {
  let billableCount = 0;
  let zeroPriceCount = 0;
  let outOfStockPricedCount = 0;

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    if (!p) continue;
    const price = getCatalogProductPrice(p);
    if (price <= 0) {
      zeroPriceCount++;
      continue;
    }
    if (isNoControlProduct(p) || getCatalogAvailableStock(p, stockMap, warehouseStockMap) > 0) {
      billableCount++;
    } else {
      outOfStockPricedCount++;
    }
  }

  return {
    totalCount: products.length,
    billableCount,
    zeroPriceCount,
    outOfStockPricedCount,
  };
}

/**
 * Ordena de forma estable:
 * 1) Productos facturables (precio > 0 y stock > 0 o sin control de inventario)
 * 2) Productos con precio > 0 pero agotados (stock <= 0)
 * 3) Productos sin precio (precio <= 0)
 * Si `onlyBillable` es true, retorna únicamente el grupo (1).
 */
export function prioritizeBillableProducts<T extends Product>(
  products: readonly T[],
  stockMap: Record<string, number>,
  warehouseStockMap?: Record<string, BodegaStockItem[]>,
  options: PrioritizeBillableOptions = {}
): T[] {
  const billable: T[] = [];
  const pricedOutOfStock: T[] = [];
  const unpriced: T[] = [];

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    if (!p) continue;
    const price = getCatalogProductPrice(p);
    if (price <= 0) {
      if (!options.onlyBillable) {
        unpriced.push(p);
      }
      continue;
    }
    if (isNoControlProduct(p) || getCatalogAvailableStock(p, stockMap, warehouseStockMap) > 0) {
      billable.push(p);
    } else if (!options.onlyBillable) {
      pricedOutOfStock.push(p);
    }
  }

  if (options.onlyBillable) {
    return billable;
  }
  return [...billable, ...pricedOutOfStock, ...unpriced];
}
