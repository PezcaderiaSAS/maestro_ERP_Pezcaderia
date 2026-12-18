import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import * as localDb from '../services/localDb';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { getSupabaseClient } from '../lib/supabase';
import { useAuthStore } from './useAuthStore';
import type { InventoryTransferInput, InventoryAdjustmentInput } from '../schemas/inventory.schema';
import { L1_BROADCAST_CHANNEL_NAME, tenantIndexedDb, type L1CacheSyncEvent } from '../services/tenantIndexedDbService';
import {
  resolveWarehouseKey,
  resolveWarehouseStockBucket,
  applyWarehouseStockDeltaImmutable,
  normalizeWarehouseSlug,
} from '../utils/warehouseKeyResolver';
import { resolveActorUuid, resolveTenantUuid, toCanonicalUuid } from '../utils/canonicalUuid';
import { useWarehouseStore } from './useWarehouseStore';

function getActiveTenantIdSafe(): string | null {
  try {
    return useAuthStore.getState().activeTenant?.id || null;
  } catch {
    return null;
  }
}

function getWarehouseStateSafe() {
  try {
    return typeof (useWarehouseStore as any)?.getState === 'function'
      ? useWarehouseStore.getState()
      : undefined;
  } catch {
    return undefined;
  }
}

function saveCatalogTenantSafe(key: 'productsCatalog' | 'productPricings', data: any): void {
  const tenantId = getActiveTenantIdSafe();
  if (tenantId) {
    localDb.saveForTenant(key, tenantId, data);
  }
  if (!tenantId || (typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test')) {
    localDb.save(key, data);
  }
}

function loadCatalogTenantSafe<T>(key: 'productsCatalog' | 'productPricings', fallback: T): T {
  const tenantId = getActiveTenantIdSafe();
  if (tenantId) {
    const scoped = localDb.loadForTenant<T | null>(key, tenantId, null);
    if (scoped !== null && (!Array.isArray(scoped) || scoped.length > 0)) {
      return scoped;
    }
    if (tenantId === 'tenant-01') {
      return localDb.load<T>(key, fallback);
    }
    return fallback;
  }
  return localDb.load<T>(key, fallback);
}

const STOCK_RESERVED_STORAGE_PREFIX = 'pezcaderia_stock_reserved::';

export function persistStockReservedForTenant(
  tenantId: string | null,
  stockReserved: Record<string, Record<string, number>>
): void {
  if (!tenantId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${STOCK_RESERVED_STORAGE_PREFIX}${tenantId}`, JSON.stringify(stockReserved));
  } catch {
    // Ignorar quota exceeded
  }
}

function rehydrateStockReservedForTenant(
  tenantId: string | null,
  bodegas: any[]
): Record<string, Record<string, number>> {
  if (!tenantId || typeof localStorage === 'undefined') return {};
  let persisted: Record<string, Record<string, number>> = {};
  try {
    const raw = localStorage.getItem(`${STOCK_RESERVED_STORAGE_PREFIX}${tenantId}`);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      persisted = parsed;
    }
  } catch {
    persisted = {};
  }

  let fromActivePrefacturas: Record<string, Record<string, number>> = {};
  try {
    const rawPref = localStorage.getItem(`pezcaderia_preventas::${tenantId}`);
    const prefs = rawPref ? JSON.parse(rawPref) : null;
    if (Array.isArray(prefs)) {
      for (const pref of prefs) {
        if (!pref) continue;
        const isActive = pref.estado === 'PENDIENTE_COBRO' || pref.estado === 'EN_COBRO';
        if (!isActive || pref.hardHoldActivo === false) continue;
        const whTarget = pref.bodegaNombre || pref.bodegaId || 'Bodega Principal';
        for (const item of pref.items || []) {
          const sku = item?.sku || item?.productoId;
          const qty = Number(item?.pesoEstimado > 0 ? item.pesoEstimado : item?.cantidad) || 0;
          if (!sku || qty <= 0) continue;
          fromActivePrefacturas = applyWarehouseStockDeltaImmutable(
            fromActivePrefacturas,
            sku,
            qty,
            whTarget,
            bodegas
          );
        }
      }
    }
  } catch {
    fromActivePrefacturas = {};
  }

  // Combinar sin duplicar usando el máximo por bodega/SKU
  const merged: Record<string, Record<string, number>> = {};
  const mergeDict = (src: Record<string, Record<string, number>>) => {
    for (const [bKey, skus] of Object.entries(src || {})) {
      if (!skus || typeof skus !== 'object') continue;
      const { matchedKey } = resolveWarehouseStockBucket(merged, bKey, bodegas);
      if (!merged[matchedKey]) merged[matchedKey] = {};
      for (const [sku, qty] of Object.entries(skus)) {
        const val = Math.max(0, Number(qty) || 0);
        merged[matchedKey][sku] = Math.max(merged[matchedKey][sku] || 0, val);
      }
    }
  };
  mergeDict(persisted);
  mergeDict(fromActivePrefacturas);
  return merged;
}

export type WmsLifecycleState = 'IDLE' | 'LOADING_STOCK' | 'TRANSFERRING' | 'ADJUSTING';

export interface WmsStockItem {
  id: string;
  sku: string;
  quantity: number;
  batch_id: string | null;
}

export interface SurgicalStockDelta {
  sku: string;
  productoId?: string;
  bodegaKey?: string;
  deltaActual?: number;
  deltaReserved?: number;
  absoluteActual?: number;
  absoluteReserved?: number;
}

let dataService: IDataService = new LocalDataService();
export const setInventoryDataService = (ds: IDataService) => { dataService = ds; };

const STORE_TAB_ID = `store-${Math.random().toString(36).slice(2, 10)}`;
let l1BroadcastChannel: BroadcastChannel | null = null;

function getL1BroadcastChannel(): BroadcastChannel | null {
  if (l1BroadcastChannel) return l1BroadcastChannel;
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    l1BroadcastChannel = new BroadcastChannel(L1_BROADCAST_CHANNEL_NAME);
    l1BroadcastChannel.onmessage = (ev: MessageEvent<L1CacheSyncEvent>) => {
      const msg = ev.data;
      if (!msg || msg.senderId === STORE_TAB_ID) return;
      const activeTenantId = useAuthStore.getState().activeTenant?.id;
      if (activeTenantId && msg.tenantId && msg.tenantId !== activeTenantId) return;

      if (msg.type === 'STOCK_MUTATED') {
        useInventoryStore.setState((state) => {
          const wh = { ...(state.stock[msg.bodegaId] || {}), [msg.sku]: msg.quantity };
          const nextStock = { ...state.stock, [msg.bodegaId]: wh };
          return { stock: nextStock, stockFlatMap: buildStockFlatMap(nextStock) };
        });
      } else if (msg.type === 'CATALOG_INVALIDATED') {
        void useInventoryStore.getState().loadInventory();
      }
    };
    return l1BroadcastChannel;
  } catch {
    return null;
  }
}

export function broadcastL1StockMutation(sku: string, bodegaId: string, quantity: number): void {
  const ch = getL1BroadcastChannel();
  if (!ch) return;
  const tenantId = useAuthStore.getState().activeTenant?.id || '';
  ch.postMessage({
    type: 'STOCK_MUTATED',
    tenantId,
    sku,
    bodegaId,
    quantity,
    senderId: STORE_TAB_ID,
    ts: Date.now(),
  } satisfies L1CacheSyncEvent);
}

// Inicializar suscripción multi-pestaña en carga de módulo
getL1BroadcastChannel();

/**
 * T-053-06: Precomputa un mapa plano O(1) indexado por `${sku}__${warehouse_id}`
 */
export function buildStockFlatMap(stock: Record<string, Record<string, number>>): Map<string, number> {
  const map = new Map<string, number>();
  for (const warehouseId in stock) {
    if (!Object.prototype.hasOwnProperty.call(stock, warehouseId)) continue;
    const skuDict = stock[warehouseId];
    if (!skuDict || typeof skuDict !== 'object') continue;
    for (const sku in skuDict) {
      if (!Object.prototype.hasOwnProperty.call(skuDict, sku)) continue;
      const qty = skuDict[sku];
      if (typeof qty === 'number') {
        map.set(`${sku}__${warehouseId}`, qty);
      }
    }
  }
  return map;
}

export interface Producto {
  id: string;
  sku: string;
  nombre: string;
  categoria: string;
  unidadMedida?: 'kg' | 'und' | 'lb' | 'gr';
  imagen?: string;
  codigo_barras?: string;
  iva?: number;
  ivaIncluido?: boolean;
  control_inventario?: boolean;
  produccion?: boolean;
  precio_compra: number;
  buffer_seguridad: number;
  precio_venta_pos: number;
  precio_venta_restaurante: number;
  precio_venta_mayorista: number;
  activo: boolean;
  metadata?: Record<string, string>;
  categoriaABC?: 'A' | 'B' | 'C';
  porcentaje_merma_esperada?: number;
  promocion_activa?: any;
}

interface InventoryState {
  productsCatalog: any[];
  productPricings: any[];
  products: Producto[];
  stock: Record<string, Record<string, number>>;
  stockFlatMap: Map<string, number>;
  stockReserved: Record<string, Record<string, number>>;
  stockMutationBatch: number;
  lastUpdatedSkus: string[];
  // Estado WMS unificado (T-053-13)
  wmsState: WmsLifecycleState;
  currentWarehouseId: string | null;
  wmsStock: WmsStockItem[];
  isLoading: boolean;
  error: string | null;
  isSwitchingCatalog: boolean;
  targetCatalogName: string | null;
  setSwitchingCatalog: (isSwitching: boolean, targetName?: string | null) => void;
  loadInventory: (options?: { forceRemote?: boolean }) => Promise<void> | void;
  loadStock: () => Promise<void> | void;
  setProducts: (productsOrUpdater: any) => void;
  setProductsCatalog: (catalogOrUpdater: any) => void;
  setProductPricings: (pricingsOrUpdater: any) => void;
  setStock: (stockOrUpdater: any) => void;
  setStockAsync: (stockOrUpdater: any) => Promise<void>;
  applySurgicalStockUpdate: (entries: SurgicalStockDelta[]) => void;
  getProductoById: (id: string) => Producto | undefined;
  reservarStock: (sku: string, bodega: string, qty: number) => Promise<void>;
  releaseReservedStock: (sku: string, bodega: string, qty: number) => Promise<void>;
  confirmarDespacho: (sku: string, bodega: string, qtyTeorica: number, qtyReal: number) => Promise<void>;
  fetchStockByWarehouse: (warehouseId: string) => Promise<void>;
  transferStock: (payload: InventoryTransferInput) => Promise<void>;
  adjustStock: (payload: InventoryAdjustmentInput) => Promise<void>;
  resetError: () => void;
  reset: () => void;
}

export const useInventoryStore = create<InventoryState>()(
  zustandConsoleMiddleware((set, get) => ({
  productsCatalog: [],
  productPricings: [],
  products: [],
  stock: {},
  stockFlatMap: new Map<string, number>(),
  stockReserved: {},
  stockMutationBatch: 0,
  lastUpdatedSkus: [],
  wmsState: 'IDLE',
  currentWarehouseId: null,
  wmsStock: [],
  isLoading: false,
  error: null,
  isSwitchingCatalog: false,
  targetCatalogName: null,
  setSwitchingCatalog: (isSwitching: boolean, targetName: string | null = null) =>
    set({ isSwitchingCatalog: isSwitching, targetCatalogName: targetName }),

  loadInventory: async (options?: { forceRemote?: boolean }) => {
    try {
      const state = get();
      const tenantId = getActiveTenantIdSafe();
      const shouldPreferRemote = Boolean(options?.forceRemote || dataService.mode !== 'local');

      let catalog: any[] = [];
      if (shouldPreferRemote) {
        try {
          const remoteCat = await dataService.getAll<any>('productos_catalogo');
          if (Array.isArray(remoteCat) && remoteCat.length > 0) {
            if (
              state.productsCatalog.length > 0 &&
              (tenantId === 'tenant-03' || remoteCat.length < state.productsCatalog.length)
            ) {
              // Merge no destructivo: preserva catálogo completo local/curado (ej. 5.351 SKUs de Josase)
              const remoteBySku = new Map<string, any>();
              for (const rc of remoteCat) {
                if (rc?.sku) remoteBySku.set(String(rc.sku), rc);
                if (rc?.id) remoteBySku.set(String(rc.id), rc);
              }
              catalog = state.productsCatalog.map((localItem: any) => {
                const match = remoteBySku.get(String(localItem.sku)) || remoteBySku.get(String(localItem.id));
                if (!match) return localItem;
                return {
                  ...localItem,
                  ...match,
                  id: localItem.id,
                  unidadMedida: match.unidadMedida || localItem.unidadMedida || (tenantId === 'tenant-03' ? 'und' : 'kg'),
                  precio_venta_pos:
                    Number(match.precio_venta_pos || 0) > 0
                      ? Number(match.precio_venta_pos)
                      : Number(localItem.precio_venta_pos || 0),
                  precio_compra:
                    Number(match.precio_compra || 0) > 0
                      ? Number(match.precio_compra)
                      : Number(localItem.precio_compra || 0),
                  precio_venta_mayorista:
                    Number(match.precio_venta_mayorista || 0) > 0
                      ? Number(match.precio_venta_mayorista)
                      : Number(localItem.precio_venta_mayorista || 0),
                  precio_venta_restaurante:
                    Number(match.precio_venta_restaurante || 0) > 0
                      ? Number(match.precio_venta_restaurante)
                      : Number(localItem.precio_venta_restaurante || 0),
                };
              });
            } else {
              catalog = remoteCat;
              if (tenantId) saveCatalogTenantSafe('productsCatalog', catalog);
            }
          }
        } catch {
          catalog = [];
        }
      }

      if (catalog.length === 0 && tenantId) {
        try {
          await tenantIndexedDb.init(tenantId);
          const idbProducts = await tenantIndexedDb.getAllProducts();
          if (idbProducts.length > 0 && (state.productsCatalog.length === 0 || idbProducts.length > state.productsCatalog.length)) {
            catalog = idbProducts.map((p) => ({
              id: p.sku,
              sku: p.sku,
              nombre: p.nombre,
              categoria: p.categoria,
              unidadMedida: p.unidadMedida || (tenantId === 'tenant-03' ? 'und' : 'kg'),
              codigo_barras: p.codigoBarras,
              iva: p.tarifaIva ?? 0,
              ivaIncluido: p.ivaIncluido ?? true,
              precio_compra: p.costoBase ?? 0,
              precio_venta_pos: p.precioDetal ?? 0,
              precio_venta_restaurante: p.precioRestaurante ?? p.precioDetal ?? 0,
              precio_venta_mayorista: p.precioMayorista ?? p.precioDetal ?? 0,
              buffer_seguridad: 5,
              activo: p.activo !== false,
            }));
          }
        } catch {
          // IndexedDB opcional
        }
      }

      if (catalog.length === 0) {
        catalog = state.productsCatalog && state.productsCatalog.length > 0
          ? state.productsCatalog
          : [];
      }

      if (catalog.length === 0 && !shouldPreferRemote) {
        catalog = loadCatalogTenantSafe<any[]>('productsCatalog', []);
        if (catalog.length === 0 && (!tenantId || tenantId === 'tenant-01')) {
          try {
            catalog = await dataService.getAll<any>('productos_catalogo');
          } catch {
            catalog = [];
          }
          if (Array.isArray(catalog) && catalog.length > 0 && tenantId) {
            saveCatalogTenantSafe('productsCatalog', catalog);
          }
        }
      } else if (catalog.length === 0) {
        catalog = loadCatalogTenantSafe<any[]>('productsCatalog', []);
      }

      let pricings: any[] = [];
      if (shouldPreferRemote) {
        try {
          const remotePrc = await dataService.getAll<any>('productos_precios');
          if (Array.isArray(remotePrc) && remotePrc.length > 0) {
            pricings = remotePrc;
            if (tenantId) saveCatalogTenantSafe('productPricings', pricings);
          }
        } catch {
          pricings = [];
        }
      }

      if (pricings.length === 0) {
        pricings = state.productPricings && state.productPricings.length > 0
          ? state.productPricings
          : [];
      }

      if (pricings.length === 0) {
        if (!shouldPreferRemote) {
          pricings = loadCatalogTenantSafe<any[]>('productPricings', []);
          if (pricings.length === 0 && (!tenantId || tenantId === 'tenant-01')) {
            try {
              pricings = await dataService.getAll<any>('productos_precios');
            } catch {
              pricings = [];
            }
          }
        }
        if (!Array.isArray(pricings) || pricings.length === 0) {
          pricings = loadCatalogTenantSafe<any[]>('productPricings', []);
        } else if (tenantId) {
          saveCatalogTenantSafe('productPricings', pricings);
        }
      }

      const latestPricingMap = new Map<string, any>();
      for (let i = 0; i < pricings.length; i++) {
        const pr = pricings[i];
        const prodKey = pr.productoId || pr.producto_id;
        if (!prodKey) continue;
        const existing = latestPricingMap.get(prodKey);
        const prDate = pr.vigenciaDesde || pr.vigencia_desde;
        const exDate = existing?.vigenciaDesde || existing?.vigencia_desde;
        if (!existing || (prDate && exDate && new Date(prDate) > new Date(exDate))) {
          latestPricingMap.set(prodKey, pr);
        }
      }

      const unifiedProducts: Producto[] = (catalog || []).map((cat: any) => {
        const currentPricing = latestPricingMap.get(cat.id) || latestPricingMap.get(cat.sku);
        const resolvedPos =
          Number(currentPricing?.precio_venta_pos || currentPricing?.precio_pos || 0) > 0
            ? Number(currentPricing?.precio_venta_pos || currentPricing?.precio_pos)
            : Number(cat.precio_venta_pos ?? 0);
        const resolvedCompra =
          Number(currentPricing?.precio_compra || 0) > 0
            ? Number(currentPricing.precio_compra)
            : Number(cat.precio_compra ?? 0);
        const resolvedRest =
          Number(currentPricing?.precio_venta_restaurante || 0) > 0
            ? Number(currentPricing.precio_venta_restaurante)
            : Number(cat.precio_venta_restaurante ?? resolvedPos);
        const resolvedMay =
          Number(currentPricing?.precio_venta_mayorista || 0) > 0
            ? Number(currentPricing.precio_venta_mayorista)
            : Number(cat.precio_venta_mayorista ?? resolvedPos);

        return {
          ...cat,
          id: cat.id,
          buffer_seguridad: currentPricing?.buffer_seguridad ?? cat.buffer_seguridad ?? 5,
          precio_compra: resolvedCompra,
          precio_venta_pos: resolvedPos,
          precio_venta_restaurante: resolvedRest,
          precio_venta_mayorista: resolvedMay,
          categoriaABC: cat.categoriaABC || 'C',
        } as Producto;
      });

      set({ productsCatalog: catalog, productPricings: pricings, products: unifiedProducts });
    } catch {
      const currentState = get();
      if (currentState.productsCatalog.length > 0 && getActiveTenantIdSafe() === 'tenant-03') {
        return;
      }
      set({ productsCatalog: [], productPricings: [], products: [] });
    }
  },

  loadStock: async () => {
    const tenantId = getActiveTenantIdSafe();
    const bodegas = getWarehouseStateSafe()?.bodegas || [];
    const restoredReserved = rehydrateStockReservedForTenant(tenantId, bodegas);
    try {
      let raw: any = null;
      if (dataService.mode !== 'local') {
        raw = await dataService.getAll<any>('stock');
      } else if (tenantId) {
        const scopedStock = localDb.loadForTenant<Record<string, Record<string, number>> | null>('stock', tenantId, null);
        if (scopedStock && Object.keys(scopedStock).length > 0) {
          raw = scopedStock;
        } else if (tenantId === 'tenant-01') {
          raw = await dataService.getAll<any>('stock');
        } else {
          raw = {};
        }
      } else {
        raw = await dataService.getAll<any>('stock');
      }

      // Caso A: filas planas de Supabase `stock_bodegas` ({ bodegaId, sku, cantidad })
      if (
        Array.isArray(raw) &&
        raw.length > 0 &&
        raw.some((r) => r && typeof r.sku === 'string' && (r.bodegaId || r.bodega_id || r.warehouseId))
      ) {
        const aggregated: Record<string, Record<string, number>> = {};
        for (const row of raw) {
          if (!row?.sku) continue;
          const resolved = resolveWarehouseKey(row.bodegaId || row.bodega_id || row.warehouseId, bodegas);
          if (!aggregated[resolved.bodegaNombre]) aggregated[resolved.bodegaNombre] = {};
          aggregated[resolved.bodegaNombre][row.sku] = Number(row.cantidad ?? row.quantity ?? 0);
        }

        // Merge no destructivo para tenant-03 cuando remoto devuelve un subconjunto (ej. 31 SKUs E2E vs 5.351 locales)
        const currentStateStock = get().stock || {};
        const localTenantStock = tenantId
          ? localDb.loadForTenant<Record<string, Record<string, number>> | null>('stock', tenantId, null)
          : null;
        const baseStock =
          Object.keys(currentStateStock).length > 0
            ? currentStateStock
            : localTenantStock && Object.keys(localTenantStock).length > 0
              ? localTenantStock
              : null;

        const basePrimaryCount = baseStock
          ? Object.values(baseStock).reduce((m, b) => Math.max(m, Object.keys(b || {}).length), 0)
          : 0;
        const remotePrimaryCount = Object.values(aggregated).reduce(
          (m, b) => Math.max(m, Object.keys(b || {}).length),
          0
        );

        let finalMergedStock = aggregated;
        if (baseStock && (tenantId === 'tenant-03' || basePrimaryCount > remotePrimaryCount)) {
          finalMergedStock = { ...baseStock };
          for (const [bKey, skuDict] of Object.entries(aggregated)) {
            const { matchedKey } = resolveWarehouseStockBucket(finalMergedStock, bKey, bodegas);
            const targetKey = finalMergedStock[matchedKey] ? matchedKey : bKey;
            finalMergedStock[targetKey] = {
              ...(finalMergedStock[targetKey] || {}),
              ...skuDict,
            };
          }
        }

        if (tenantId) {
          localDb.saveForTenant('stock', tenantId, finalMergedStock);
        }
        set({
          stock: finalMergedStock,
          stockFlatMap: buildStockFlatMap(finalMergedStock),
          ...(Object.keys(restoredReserved).length > 0 ? { stockReserved: restoredReserved } : {}),
        });
        return;
      }

      const saved = (Array.isArray(raw) && raw.length ? raw[0] : raw) || {};
      let needsSave = false;
      const migrated: any = { id: 'singleton' };

      for (const bodega in saved) {
        if (bodega === 'id') continue;
        if (Array.isArray(saved[bodega])) {
          needsSave = true;
          migrated[bodega] = {};
          saved[bodega].forEach((item: any) => {
            if (item && item.sku && typeof item.stock === 'number') {
              migrated[bodega][item.sku] = item.stock;
            }
          });
        } else {
          migrated[bodega] = saved[bodega] || {};
        }
      }

      if (dataService.mode === 'local' && (needsSave || (!Array.isArray(raw) && Object.keys(saved).length > 0))) {
        if (!Array.isArray(raw) || raw.length === 0) {
          dataService.create('stock', migrated).catch(console.error);
        } else {
          dataService.update('stock', raw[0].id || 'singleton', migrated).catch(console.error);
        }
      }

      const stockState = { ...migrated };
      delete stockState.id;

      // Fallback a caché local namespaced o stock en memoria si remoto vino vacío
      if (Object.keys(stockState).length === 0 && tenantId) {
        const localTenantStock = localDb.loadForTenant<Record<string, Record<string, number>> | null>('stock', tenantId, null);
        if (localTenantStock && Object.keys(localTenantStock).length > 0) {
          set({
            stock: localTenantStock,
            stockFlatMap: buildStockFlatMap(localTenantStock),
            ...(Object.keys(restoredReserved).length > 0 ? { stockReserved: restoredReserved } : {}),
          });
          return;
        }
        const currentInMemStock = get().stock;
        if (tenantId === 'tenant-03' && currentInMemStock && Object.keys(currentInMemStock).length > 0) {
          return;
        }
      }

      set({
        stock: stockState,
        stockFlatMap: buildStockFlatMap(stockState),
        ...(Object.keys(restoredReserved).length > 0 ? { stockReserved: restoredReserved } : {}),
      });
    } catch (err) {
      if (tenantId) {
        const localTenantStock = localDb.loadForTenant<Record<string, Record<string, number>>>('stock', tenantId, {});
        if (Object.keys(localTenantStock).length > 0) {
          set({
            stock: localTenantStock,
            stockFlatMap: buildStockFlatMap(localTenantStock),
            ...(Object.keys(restoredReserved).length > 0 ? { stockReserved: restoredReserved } : {}),
          });
          return;
        }
        if (tenantId !== 'tenant-01') {
          set({
            stock: {},
            stockFlatMap: new Map<string, number>(),
            ...(Object.keys(restoredReserved).length > 0 ? { stockReserved: restoredReserved } : {}),
          });
          return;
        }
      }
      const fallbackStock = localDb.load<Record<string, Record<string, number>>>('stock', {});
      if (Object.keys(fallbackStock).length > 0) {
        set({
          stock: fallbackStock,
          stockFlatMap: buildStockFlatMap(fallbackStock),
          ...(Object.keys(restoredReserved).length > 0 ? { stockReserved: restoredReserved } : {}),
        });
        return;
      }
      console.error('Error loading stock:', err);
      set({
        stock: {},
        stockFlatMap: new Map<string, number>(),
        ...(Object.keys(restoredReserved).length > 0 ? { stockReserved: restoredReserved } : {}),
      });
    }
  },

  setProducts: (productsOrUpdater: any) => set((state) => ({
    products: typeof productsOrUpdater === 'function' ? productsOrUpdater(state.products) : productsOrUpdater,
  })),

  setProductsCatalog: (catalogOrUpdater: any) => {
    const current = get().productsCatalog;
    const newCatalog = typeof catalogOrUpdater === 'function' ? catalogOrUpdater(current) : catalogOrUpdater;
    const tenantId = getActiveTenantIdSafe();
    try {
      // Sin truncamiento a 50 ítems: persistir catálogo completo por tenant
      saveCatalogTenantSafe('productsCatalog', newCatalog);
    } catch (e) {
      console.warn('QuotaExceeded in localDb for productsCatalog, delegating full persistence to IndexedDB:', e);
    }
    if (tenantId && Array.isArray(newCatalog) && newCatalog.length > 0) {
      void tenantIndexedDb
        .init(tenantId)
        .then(() =>
          tenantIndexedDb.bulkUpsertProducts(
            newCatalog
              .filter((p: any) => p && p.sku)
              .map((p: any) => ({
                sku: String(p.sku),
                tenantId,
                nombre: String(p.nombre || p.sku),
                codigoBarras: p.codigo_barras,
                categoria: String(p.categoria || 'GENERAL'),
                precioDetal: Number(p.precio_venta_pos ?? 0),
                precioMayorista: Number(p.precio_venta_mayorista ?? p.precio_venta_pos ?? 0),
                precioRestaurante: Number(p.precio_venta_restaurante ?? p.precio_venta_pos ?? 0),
                cantidadMinimaMayorista: 5,
                costoBase: Number(p.precio_compra ?? 0),
                stockDisponible: 0,
                tarifaIva: Number(p.iva ?? 0),
                ivaIncluido: p.ivaIncluido ?? true,
                unidadMedida: p.unidadMedida || 'kg',
                activo: p.activo !== false,
                updatedAt: new Date().toISOString(),
              }))
          )
        )
        .catch(() => {});
    }
    set({ productsCatalog: newCatalog });
    get().loadInventory();
  },

  setProductPricings: (pricingsOrUpdater: any) => {
    const current = get().productPricings;
    const newPricings = typeof pricingsOrUpdater === 'function' ? pricingsOrUpdater(current) : pricingsOrUpdater;
    try {
      // Sin truncamiento a 50 ítems: persistir matriz completa de precios por tenant
      saveCatalogTenantSafe('productPricings', newPricings);
    } catch (e) {
      console.warn('QuotaExceeded in localDb for productPricings, keeping in memory:', e);
    }
    set({ productPricings: newPricings });
    get().loadInventory();
  },

  setStock: (stockOrUpdater: any) => set((state) => {
    const newStock = typeof stockOrUpdater === 'function' ? stockOrUpdater(state.stock) : stockOrUpdater;
    const tenantId = getActiveTenantIdSafe();

    if (tenantId) {
      try {
        localDb.saveForTenant('stock', tenantId, newStock);
      } catch {}
    }

    if (dataService.mode === 'local') {
      dataService.getAll<any>('stock').then(raw => {
        const id = (Array.isArray(raw) && raw.length > 0 && raw[0].id) ? raw[0].id : 'singleton';
        const payload = { id, ...newStock };

        if (!Array.isArray(raw) || raw.length === 0) {
          dataService.create('stock', payload).catch(console.error);
        } else {
          dataService.update('stock', id, payload).catch(console.error);
        }
      }).catch(console.error);
    }

    return { stock: newStock, stockFlatMap: buildStockFlatMap(newStock) };
  }),

  setStockAsync: async (stockOrUpdater: any) => {
    const state = get();
    const prevStock = state.stock || {};
    const newStock = typeof stockOrUpdater === 'function' ? stockOrUpdater(prevStock) : stockOrUpdater;
    const tenantId = getActiveTenantIdSafe();

    if (tenantId) {
      try {
        localDb.saveForTenant('stock', tenantId, newStock);
      } catch {}
    }

    if (dataService.mode === 'local') {
      const raw = await dataService.getAll<any>('stock');
      const id = (Array.isArray(raw) && raw.length > 0 && raw[0].id) ? raw[0].id : 'singleton';
      const payload = { id, ...newStock };

      if (!Array.isArray(raw) || raw.length === 0) {
        await dataService.create('stock', payload);
      } else {
        await dataService.update('stock', id, payload);
      }
    } else if (tenantId) {
      const bodegas = getWarehouseStateSafe()?.bodegas || [];
      const products = state.products || [];
      const tenantUuid = resolveTenantUuid(tenantId);
      const changedRows: Array<Record<string, any>> = [];

      for (const [bKey, skuDict] of Object.entries(newStock || {})) {
        if (!skuDict || typeof skuDict !== 'object') continue;
        const resolved = resolveWarehouseKey(bKey, bodegas);
        const prevDict = prevStock[bKey] || {};
        for (const [sku, qtyVal] of Object.entries(skuDict as Record<string, number>)) {
          const nextQty = Number(qtyVal) || 0;
          if (prevDict[sku] !== nextQty) {
            const matchedProd = products.find((p) => p.sku === sku || p.id === sku);
            changedRows.push({
              tenant_id: tenantUuid,
              bodega_id: resolved.bodegaUuid,
              producto_id: matchedProd?.id ? toCanonicalUuid(String(matchedProd.id), 'productos_catalogo') : null,
              sku,
              cantidad: nextQty,
              updated_at: new Date().toISOString(),
            });
          }
        }
      }

      if (changedRows.length > 0 && changedRows.length <= 500) {
        try {
          const sb = getSupabaseClient();
          await sb
            .from('stock_bodegas')
            .upsert(changedRows, { onConflict: 'tenant_id,bodega_id,sku' });
        } catch {
          // Conserva persistencia local tenant-scoped si está offline
        }
      }
    }

    set({ stock: newStock, stockFlatMap: buildStockFlatMap(newStock) });
  },

  getProductoById: (id) => get().products.find(p => p.id === id),

  reservarStock: async (sku, bodega, qty) => {
    const state = get();
    const bodegas = getWarehouseStateSafe()?.bodegas || [];
    const tenantId = getActiveTenantIdSafe();
    const nextStockReserved = applyWarehouseStockDeltaImmutable(
      state.stockReserved,
      sku,
      Math.abs(Number(qty) || 0),
      bodega,
      bodegas
    );
    persistStockReservedForTenant(tenantId, nextStockReserved);
    set({ stockReserved: nextStockReserved });
  },

  releaseReservedStock: async (sku, bodega, qty) => {
    const state = get();
    const bodegas = getWarehouseStateSafe()?.bodegas || [];
    const tenantId = getActiveTenantIdSafe();
    const nextStockReserved = applyWarehouseStockDeltaImmutable(
      state.stockReserved,
      sku,
      -Math.abs(Number(qty) || 0),
      bodega,
      bodegas
    );
    persistStockReservedForTenant(tenantId, nextStockReserved);
    set({ stockReserved: nextStockReserved });
  },

  confirmarDespacho: async (sku, bodega, qtyTeorica, qtyReal) => {
    const state = get();
    const bodegas = getWarehouseStateSafe()?.bodegas || [];
    const tenantId = getActiveTenantIdSafe();
    const newStockReserved = applyWarehouseStockDeltaImmutable(
      state.stockReserved,
      sku,
      -Math.abs(Number(qtyTeorica) || 0),
      bodega,
      bodegas
    );
    persistStockReservedForTenant(tenantId, newStockReserved);
    const { matchedKey } = resolveWarehouseStockBucket(state.stock, bodega, bodegas);
    const newStock = applyWarehouseStockDeltaImmutable(
      state.stock,
      sku,
      -Math.abs(Number(qtyReal) || 0),
      bodega,
      bodegas
    );

    set({ stockReserved: newStockReserved, stock: newStock, stockFlatMap: buildStockFlatMap(newStock) });
    await get().setStockAsync(newStock);
    broadcastL1StockMutation(sku, matchedKey, newStock[matchedKey]?.[sku] ?? 0);
  },

  applySurgicalStockUpdate: (entries: SurgicalStockDelta[]) => {
    if (!Array.isArray(entries) || entries.length === 0) return;

    set((state) => {
      const whState = getWarehouseStateSafe();
      const bodegas = whState?.bodegas || [];
      const primaryBodega = whState?.getPrimaryBodega?.();
      const tenantId = getActiveTenantIdSafe();

      let nextStock = state.stock;
      let stockCloned = false;
      let nextReserved = state.stockReserved;
      let reservedCloned = false;
      let nextFlatMap: Map<string, number> | null = null;
      const updatedSkusSet = new Set<string>();

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (!entry) continue;
        const whInput = entry.bodegaKey || primaryBodega || 'Bodega Principal';
        const resolvedWh = resolveWarehouseKey(whInput, bodegas);
        const normalizedAliases = new Set(resolvedWh.aliases.map((a) => normalizeWarehouseSlug(a)));

        const wantsActual = entry.deltaActual !== undefined || entry.absoluteActual !== undefined;
        const wantsReserved = entry.deltaReserved !== undefined || entry.absoluteReserved !== undefined;

        if (wantsActual) {
          const { matchedKey, bucket } = resolveWarehouseStockBucket(nextStock, whInput, bodegas);
          const effectiveKey =
            entry.sku && Object.prototype.hasOwnProperty.call(bucket, entry.sku)
              ? entry.sku
              : entry.productoId && Object.prototype.hasOwnProperty.call(bucket, entry.productoId)
              ? entry.productoId
              : entry.sku || entry.productoId || '';

          if (effectiveKey) {
            const currentVal = typeof bucket[effectiveKey] === 'number' ? bucket[effectiveKey] : 0;
            const nextVal =
              entry.absoluteActual !== undefined
                ? Math.max(0, Number(Number(entry.absoluteActual).toFixed(4)))
                : Math.max(0, Number((currentVal + (Number(entry.deltaActual) || 0)).toFixed(4)));

            if (!stockCloned) {
              nextStock = { ...state.stock };
              stockCloned = true;
            }
            if (!nextFlatMap) {
              nextFlatMap = new Map(state.stockFlatMap);
            }

            let updatedAnyAlias = false;
            for (const existingKey of Object.keys(nextStock)) {
              if (existingKey === matchedKey || normalizedAliases.has(normalizeWarehouseSlug(existingKey))) {
                nextStock[existingKey] = {
                  ...(nextStock[existingKey] || {}),
                  [effectiveKey]: nextVal,
                };
                nextFlatMap.set(`${effectiveKey}__${existingKey}`, nextVal);
                if (entry.sku && entry.sku !== effectiveKey) {
                  nextFlatMap.set(`${entry.sku}__${existingKey}`, nextVal);
                }
                updatedAnyAlias = true;
              }
            }

            if (!updatedAnyAlias) {
              nextStock[matchedKey] = {
                ...bucket,
                [effectiveKey]: nextVal,
              };
              nextFlatMap.set(`${effectiveKey}__${matchedKey}`, nextVal);
              if (entry.sku && entry.sku !== effectiveKey) {
                nextFlatMap.set(`${entry.sku}__${matchedKey}`, nextVal);
              }
            }

            if (entry.sku) updatedSkusSet.add(entry.sku);
            if (entry.productoId) updatedSkusSet.add(entry.productoId);
            if (!entry.sku && !entry.productoId) updatedSkusSet.add(effectiveKey);
          }
        }

        if (wantsReserved) {
          const { matchedKey, bucket } = resolveWarehouseStockBucket(nextReserved, whInput, bodegas);
          const effectiveKey =
            entry.sku && Object.prototype.hasOwnProperty.call(bucket, entry.sku)
              ? entry.sku
              : entry.productoId && Object.prototype.hasOwnProperty.call(bucket, entry.productoId)
              ? entry.productoId
              : entry.sku || entry.productoId || '';

          if (effectiveKey) {
            const currentVal = typeof bucket[effectiveKey] === 'number' ? bucket[effectiveKey] : 0;
            const nextVal =
              entry.absoluteReserved !== undefined
                ? Math.max(0, Number(Number(entry.absoluteReserved).toFixed(4)))
                : Math.max(0, Number((currentVal + (Number(entry.deltaReserved) || 0)).toFixed(4)));

            if (!reservedCloned) {
              nextReserved = { ...state.stockReserved };
              reservedCloned = true;
            }

            let updatedAnyAlias = false;
            for (const existingKey of Object.keys(nextReserved)) {
              if (existingKey === matchedKey || normalizedAliases.has(normalizeWarehouseSlug(existingKey))) {
                nextReserved[existingKey] = {
                  ...(nextReserved[existingKey] || {}),
                  [effectiveKey]: nextVal,
                };
                updatedAnyAlias = true;
              }
            }

            if (!updatedAnyAlias) {
              nextReserved[matchedKey] = {
                ...bucket,
                [effectiveKey]: nextVal,
              };
            }

            if (entry.sku) updatedSkusSet.add(entry.sku);
            if (entry.productoId) updatedSkusSet.add(entry.productoId);
            if (!entry.sku && !entry.productoId) updatedSkusSet.add(effectiveKey);
          }
        }
      }

      if (stockCloned && tenantId) {
        try {
          localDb.saveForTenant('stock', tenantId, nextStock);
        } catch {}
      }
      if (reservedCloned && tenantId) {
        persistStockReservedForTenant(tenantId, nextReserved);
      }

      if (!stockCloned && !reservedCloned) {
        return state;
      }

      return {
        ...(stockCloned && nextFlatMap ? { stock: nextStock, stockFlatMap: nextFlatMap } : {}),
        ...(reservedCloned ? { stockReserved: nextReserved } : {}),
        stockMutationBatch: state.stockMutationBatch + 1,
        lastUpdatedSkus: Array.from(updatedSkusSet),
      };
    });
  },

  resetError: () => set({ error: null }),

  reset: () =>
    set({
      productsCatalog: [],
      productPricings: [],
      products: [],
      stock: {},
      stockFlatMap: new Map<string, number>(),
      stockReserved: {},
      stockMutationBatch: 0,
      lastUpdatedSkus: [],
      wmsState: 'IDLE',
      currentWarehouseId: null,
      wmsStock: [],
      isLoading: false,
      error: null,
      isSwitchingCatalog: false,
      targetCatalogName: null,
    }),

  fetchStockByWarehouse: async (warehouseId: string) => {
    set({ wmsState: 'LOADING_STOCK', isLoading: true, error: null });
    try {
      const bodegas = getWarehouseStateSafe()?.bodegas || [];
      const resolved = resolveWarehouseKey(warehouseId, bodegas);
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('wms_stock')
        .select('id, sku, quantity, batch_id')
        .eq('warehouse_id', resolved.bodegaUuid);

      if (error) throw error;

      const rows: WmsStockItem[] = Array.isArray(data) ? data : [];
      const currentStock = get().stock;
      const { matchedKey, bucket } = resolveWarehouseStockBucket(currentStock, resolved.bodegaNombre, bodegas);
      const nextWarehouseStock: Record<string, number> = { ...bucket };
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        nextWarehouseStock[r.sku] = Number(r.quantity || 0);
      }
      const nextStock = { ...currentStock, [matchedKey]: nextWarehouseStock };
      const tenantId = getActiveTenantIdSafe();
      if (tenantId) {
        try {
          localDb.saveForTenant('stock', tenantId, nextStock);
        } catch {}
      }

      set({
        wmsState: 'IDLE',
        currentWarehouseId: resolved.bodegaNombre,
        wmsStock: rows,
        stock: nextStock,
        stockFlatMap: buildStockFlatMap(nextStock),
        isLoading: false,
      });
    } catch (err: any) {
      set({ wmsState: 'IDLE', error: err.message, isLoading: false });
    }
  },

  transferStock: async (payload: InventoryTransferInput) => {
    set({ wmsState: 'TRANSFERRING', isLoading: true, error: null });
    try {
      const authState = useAuthStore.getState();
      const tenantId = authState.activeTenant?.id || authState.currentUser?.tenantId || null;
      const branchId = (authState.currentUser as any)?.branchId || tenantId;
      const actorId = authState.currentUser?.id || null;
      const bodegas = getWarehouseStateSafe()?.bodegas || [];
      const srcWh = resolveWarehouseKey(payload.sourceWarehouseId, bodegas);
      const dstWh = resolveWarehouseKey(payload.targetWarehouseId, bodegas);

      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('rpc_transfer_stock', {
        p_tenant_id: tenantId ? resolveTenantUuid(tenantId) : null,
        p_branch_id: branchId ? resolveTenantUuid(branchId) : null,
        p_source_warehouse_id: srcWh.bodegaUuid,
        p_target_warehouse_id: dstWh.bodegaUuid,
        p_batch_id: payload.batchId || null,
        p_sku: payload.sku,
        p_quantity: payload.quantity,
        p_actor_id: actorId ? resolveActorUuid(actorId) : null,
        p_notes: payload.notes || 'Traslado de stock',
      });

      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error);

      // Reflejar traslado inmediatamente en caché L1 (stock + stockFlatMap) con clave canónica
      const prevStock = get().stock;
      let nextStock = applyWarehouseStockDeltaImmutable(prevStock, payload.sku, -payload.quantity, srcWh.bodegaNombre, bodegas);
      nextStock = applyWarehouseStockDeltaImmutable(nextStock, payload.sku, payload.quantity, dstWh.bodegaNombre, bodegas);
      const srcKey = resolveWarehouseStockBucket(nextStock, srcWh.bodegaNombre, bodegas).matchedKey;
      const dstKey = resolveWarehouseStockBucket(nextStock, dstWh.bodegaNombre, bodegas).matchedKey;

      set({ stock: nextStock, stockFlatMap: buildStockFlatMap(nextStock) });
      if (tenantId) {
        try {
          localDb.saveForTenant('stock', tenantId, nextStock);
        } catch {}
      }
      broadcastL1StockMutation(payload.sku, srcKey, nextStock[srcKey]?.[payload.sku] ?? 0);
      broadcastL1StockMutation(payload.sku, dstKey, nextStock[dstKey]?.[payload.sku] ?? 0);

      const { currentWarehouseId } = get();
      if (currentWarehouseId) {
        await get().fetchStockByWarehouse(currentWarehouseId);
      } else {
        set({ wmsState: 'IDLE', isLoading: false });
      }
    } catch (err: any) {
      set({ wmsState: 'IDLE', error: err.message, isLoading: false });
    }
  },

  adjustStock: async (payload: InventoryAdjustmentInput) => {
    set({ wmsState: 'ADJUSTING', isLoading: true, error: null });
    try {
      const authState = useAuthStore.getState();
      const tenantId = authState.activeTenant?.id || authState.currentUser?.tenantId || null;
      const branchId = (authState.currentUser as any)?.branchId || tenantId;
      const actorId = authState.currentUser?.id || null;
      const bodegas = getWarehouseStateSafe()?.bodegas || [];
      const targetWh = resolveWarehouseKey(payload.warehouseId, bodegas);

      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('rpc_adjust_stock', {
        p_tenant_id: tenantId ? resolveTenantUuid(tenantId) : null,
        p_branch_id: branchId ? resolveTenantUuid(branchId) : null,
        p_warehouse_id: targetWh.bodegaUuid,
        p_batch_id: payload.batchId || null,
        p_sku: payload.sku,
        p_quantity: payload.quantity,
        p_movement_type: payload.movementType,
        p_actor_id: actorId ? resolveActorUuid(actorId) : null,
        p_notes: payload.notes,
      });

      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error);

      const prevStock = get().stock;
      const nextStock = applyWarehouseStockDeltaImmutable(prevStock, payload.sku, payload.quantity, targetWh.bodegaNombre, bodegas);
      const { matchedKey } = resolveWarehouseStockBucket(nextStock, targetWh.bodegaNombre, bodegas);

      set({ stock: nextStock, stockFlatMap: buildStockFlatMap(nextStock) });
      if (tenantId) {
        try {
          localDb.saveForTenant('stock', tenantId, nextStock);
        } catch {}
      }
      broadcastL1StockMutation(payload.sku, matchedKey, nextStock[matchedKey]?.[payload.sku] ?? 0);

      const { currentWarehouseId } = get();
      if (currentWarehouseId === payload.warehouseId || currentWarehouseId === targetWh.bodegaNombre) {
        await get().fetchStockByWarehouse(currentWarehouseId);
      } else {
        set({ wmsState: 'IDLE', isLoading: false });
      }
    } catch (err: any) {
      set({ wmsState: 'IDLE', error: err.message, isLoading: false });
    }
  },
  })));
