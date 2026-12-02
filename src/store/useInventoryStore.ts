import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import * as localDb from '../services/localDb';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { getSupabaseClient } from '../lib/supabase';
import { useAuthStore } from './useAuthStore';
import type { InventoryTransferInput, InventoryAdjustmentInput } from '../schemas/inventory.schema';
import { L1_BROADCAST_CHANNEL_NAME, type L1CacheSyncEvent } from '../services/tenantIndexedDbService';

export type WmsLifecycleState = 'IDLE' | 'LOADING_STOCK' | 'TRANSFERRING' | 'ADJUSTING';

export interface WmsStockItem {
  id: string;
  sku: string;
  quantity: number;
  batch_id: string | null;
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
  // Estado WMS unificado (T-053-13)
  wmsState: WmsLifecycleState;
  currentWarehouseId: string | null;
  wmsStock: WmsStockItem[];
  isLoading: boolean;
  error: string | null;
  isSwitchingCatalog: boolean;
  targetCatalogName: string | null;
  setSwitchingCatalog: (isSwitching: boolean, targetName?: string | null) => void;
  loadInventory: () => void;
  loadStock: () => void;
  setProducts: (productsOrUpdater: any) => void;
  setProductsCatalog: (catalogOrUpdater: any) => void;
  setProductPricings: (pricingsOrUpdater: any) => void;
  setStock: (stockOrUpdater: any) => void;
  setStockAsync: (stockOrUpdater: any) => Promise<void>;
  getProductoById: (id: string) => Producto | undefined;
  reservarStock: (sku: string, bodega: string, qty: number) => Promise<void>;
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
  wmsState: 'IDLE',
  currentWarehouseId: null,
  wmsStock: [],
  isLoading: false,
  error: null,
  isSwitchingCatalog: false,
  targetCatalogName: null,
  setSwitchingCatalog: (isSwitching: boolean, targetName: string | null = null) =>
    set({ isSwitchingCatalog: isSwitching, targetCatalogName: targetName }),

  loadInventory: async () => {
    try {
      const state = get();
      const catalog = state.productsCatalog && state.productsCatalog.length > 0
        ? state.productsCatalog
        : await dataService.getAll<any>('productos_catalogo');
      const pricings = state.productPricings && state.productPricings.length > 0
        ? state.productPricings
        : await dataService.getAll<any>('productos_precios');

      const latestPricingMap = new Map<string, any>();
      for (let i = 0; i < pricings.length; i++) {
        const pr = pricings[i];
        const existing = latestPricingMap.get(pr.productoId);
        if (!existing || (pr.vigenciaDesde && existing.vigenciaDesde && new Date(pr.vigenciaDesde) > new Date(existing.vigenciaDesde))) {
          latestPricingMap.set(pr.productoId, pr);
        }
      }

      const unifiedProducts: Producto[] = catalog.map((cat: any) => {
        const currentPricing = latestPricingMap.get(cat.id);
        return {
          precio_compra: cat.precio_compra ?? 0,
          buffer_seguridad: cat.buffer_seguridad ?? 5,
          precio_venta_pos: cat.precio_venta_pos ?? 0,
          precio_venta_restaurante: cat.precio_venta_restaurante ?? cat.precio_venta_pos ?? 0,
          precio_venta_mayorista: cat.precio_venta_mayorista ?? cat.precio_venta_pos ?? 0,
          ...cat,
          ...(currentPricing || {}),
          categoriaABC: cat.categoriaABC || 'C'
        } as Producto;
      });

      set({ productsCatalog: catalog, productPricings: pricings, products: unifiedProducts });
    } catch {
      set({ productsCatalog: [], productPricings: [], products: [] });
    }
  },

  loadStock: () => {
    dataService.getAll<any>('stock').then(raw => {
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

      if (needsSave || (!Array.isArray(raw) && Object.keys(saved).length > 0)) {
        console.log('Migración de stock ejecutada: array -> dict O(1) vía dataService');
        if (!Array.isArray(raw) || raw.length === 0) {
          dataService.create('stock', migrated).catch(console.error);
        } else {
          dataService.update('stock', raw[0].id || 'singleton', migrated).catch(console.error);
        }
      }

      // Eliminar el id para el estado interno
      const stockState = { ...migrated };
      delete stockState.id;
      set({ stock: stockState, stockFlatMap: buildStockFlatMap(stockState) });
    }).catch(err => {
      console.error('Error loading stock:', err);
      set({ stock: {}, stockFlatMap: new Map<string, number>() });
    });
  },

  setProducts: (productsOrUpdater: any) => set((state) => ({
    products: typeof productsOrUpdater === 'function' ? productsOrUpdater(state.products) : productsOrUpdater,
  })),

  setProductsCatalog: (catalogOrUpdater: any) => {
    const current = get().productsCatalog;
    const newCatalog = typeof catalogOrUpdater === 'function' ? catalogOrUpdater(current) : catalogOrUpdater;
    try {
      if (Array.isArray(newCatalog) && newCatalog.length > 200) {
        localDb.save('productsCatalog', newCatalog.slice(0, 50));
      } else {
        localDb.save('productsCatalog', newCatalog);
      }
    } catch (e) {
      console.warn('QuotaExceeded in localDb for productsCatalog, keeping in memory:', e);
    }
    set({ productsCatalog: newCatalog });
    get().loadInventory();
  },

  setProductPricings: (pricingsOrUpdater: any) => {
    const current = get().productPricings;
    const newPricings = typeof pricingsOrUpdater === 'function' ? pricingsOrUpdater(current) : pricingsOrUpdater;
    try {
      if (Array.isArray(newPricings) && newPricings.length > 200) {
        localDb.save('productPricings', newPricings.slice(0, 50));
      } else {
        localDb.save('productPricings', newPricings);
      }
    } catch (e) {
      console.warn('QuotaExceeded in localDb for productPricings, keeping in memory:', e);
    }
    set({ productPricings: newPricings });
    get().loadInventory();
  },

  setStock: (stockOrUpdater: any) => set((state) => {
    const newStock = typeof stockOrUpdater === 'function' ? stockOrUpdater(state.stock) : stockOrUpdater;
    
    // Persistir de forma asíncrona mediante la abstracción dataService
    dataService.getAll<any>('stock').then(raw => {
      const id = (Array.isArray(raw) && raw.length > 0 && raw[0].id) ? raw[0].id : 'singleton';
      const payload = { id, ...newStock };
      
      if (!Array.isArray(raw) || raw.length === 0) {
        dataService.create('stock', payload).catch(console.error);
      } else {
        dataService.update('stock', id, payload).catch(console.error);
      }
    }).catch(console.error);

    return { stock: newStock, stockFlatMap: buildStockFlatMap(newStock) };
  }),

  setStockAsync: async (stockOrUpdater: any) => {
    const state = get();
    const newStock = typeof stockOrUpdater === 'function' ? stockOrUpdater(state.stock) : stockOrUpdater;
    
    const raw = await dataService.getAll<any>('stock');
    const id = (Array.isArray(raw) && raw.length > 0 && raw[0].id) ? raw[0].id : 'singleton';
    const payload = { id, ...newStock };
    
    if (!Array.isArray(raw) || raw.length === 0) {
      await dataService.create('stock', payload);
    } else {
      await dataService.update('stock', id, payload);
    }
    
    set({ stock: newStock, stockFlatMap: buildStockFlatMap(newStock) });
  },

  getProductoById: (id) => get().products.find(p => p.id === id),

  reservarStock: async (sku, bodega, qty) => {
    const state = get();
    const newStockReserved = { ...state.stockReserved };
    if (!newStockReserved[bodega]) newStockReserved[bodega] = {};
    const currentReserved = newStockReserved[bodega][sku] || 0;
    newStockReserved[bodega][sku] = currentReserved + qty;

    set({ stockReserved: newStockReserved });
    // Aquí persistiríamos async (e.g. dataService.update)
  },

  confirmarDespacho: async (sku, bodega, qtyTeorica, qtyReal) => {
    const state = get();
    // 1. Liberar la reserva teórica
    const newStockReserved = { ...state.stockReserved };
    if (!newStockReserved[bodega]) newStockReserved[bodega] = {};
    const currentReserved = newStockReserved[bodega][sku] || 0;
    newStockReserved[bodega][sku] = Math.max(0, currentReserved - qtyTeorica);

    // 2. Descontar el stock real de la bodega usando qtyReal (procesando mermas si hubo)
    const newStock = { ...state.stock };
    if (!newStock[bodega]) newStock[bodega] = {};
    const currentReal = newStock[bodega][sku] || 0;
    newStock[bodega][sku] = Math.max(0, currentReal - qtyReal);

    // Actualizar estados
    set({ stockReserved: newStockReserved, stock: newStock, stockFlatMap: buildStockFlatMap(newStock) });
    
    // Persistir stock real asíncronamente
    await state.setStockAsync(newStock);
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
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('wms_stock')
        .select('id, sku, quantity, batch_id')
        .eq('warehouse_id', warehouseId);

      if (error) throw error;

      const rows: WmsStockItem[] = Array.isArray(data) ? data : [];
      const currentStock = get().stock;
      const nextWarehouseStock: Record<string, number> = { ...(currentStock[warehouseId] || {}) };
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        nextWarehouseStock[r.sku] = (nextWarehouseStock[r.sku] || 0) + Number(r.quantity || 0);
      }
      const nextStock = { ...currentStock, [warehouseId]: nextWarehouseStock };

      set({
        wmsState: 'IDLE',
        currentWarehouseId: warehouseId,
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

      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('rpc_transfer_stock', {
        p_tenant_id: tenantId,
        p_branch_id: branchId,
        p_source_warehouse_id: payload.sourceWarehouseId,
        p_target_warehouse_id: payload.targetWarehouseId,
        p_batch_id: payload.batchId || null,
        p_sku: payload.sku,
        p_quantity: payload.quantity,
        p_actor_id: actorId,
        p_notes: payload.notes || 'Traslado de stock',
      });

      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error);

      // Reflejar traslado inmediatamente en caché L1 (stock + stockFlatMap) para POSView
      const prevStock = get().stock;
      const srcDict = { ...(prevStock[payload.sourceWarehouseId] || {}) };
      const dstDict = { ...(prevStock[payload.targetWarehouseId] || {}) };
      srcDict[payload.sku] = Math.max(0, (srcDict[payload.sku] || 0) - payload.quantity);
      dstDict[payload.sku] = (dstDict[payload.sku] || 0) + payload.quantity;
      const nextStock = {
        ...prevStock,
        [payload.sourceWarehouseId]: srcDict,
        [payload.targetWarehouseId]: dstDict,
      };
      set({ stock: nextStock, stockFlatMap: buildStockFlatMap(nextStock) });
      broadcastL1StockMutation(payload.sku, payload.sourceWarehouseId, srcDict[payload.sku]);
      broadcastL1StockMutation(payload.sku, payload.targetWarehouseId, dstDict[payload.sku]);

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

      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('rpc_adjust_stock', {
        p_tenant_id: tenantId,
        p_branch_id: branchId,
        p_warehouse_id: payload.warehouseId,
        p_batch_id: payload.batchId || null,
        p_sku: payload.sku,
        p_quantity: payload.quantity,
        p_movement_type: payload.movementType,
        p_actor_id: actorId,
        p_notes: payload.notes,
      });

      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error);

      const prevStock = get().stock;
      const whDict = { ...(prevStock[payload.warehouseId] || {}) };
      whDict[payload.sku] = Math.max(0, (whDict[payload.sku] || 0) + payload.quantity);
      const nextStock = { ...prevStock, [payload.warehouseId]: whDict };
      set({ stock: nextStock, stockFlatMap: buildStockFlatMap(nextStock) });

      const { currentWarehouseId } = get();
      if (currentWarehouseId === payload.warehouseId) {
        await get().fetchStockByWarehouse(currentWarehouseId);
      } else {
        set({ wmsState: 'IDLE', isLoading: false });
      }
    } catch (err: any) {
      set({ wmsState: 'IDLE', error: err.message, isLoading: false });
    }
  },
  })));
