import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import * as localDb from '../services/localDb';
import { Pedido, type Cotizacion, type EstadoCotizacion } from '../types/orders.types';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { getSupabaseClient } from '../lib/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useAuthStore } from './useAuthStore';

export type { Cotizacion, EstadoCotizacion };

let dataService: IDataService = new LocalDataService();
export const setOrderDataService = (ds: IDataService) => { dataService = ds; };

function getActiveTenantIdSafe(): string | null {
  try {
    return useAuthStore.getState().activeTenant?.id || null;
  } catch {
    return null;
  }
}

function persistTenantOrders(key: 'ventas' | 'cotizaciones', rows: any[]): void {
  const tenantId = getActiveTenantIdSafe();
  const dbKey = key === 'ventas' ? 'ventas' : 'quotations';
  if (tenantId) {
    localDb.saveForTenant(dbKey, tenantId, rows);
  }
}

function loadTenantOrdersFallback<T>(key: 'ventas' | 'cotizaciones'): T[] {
  const tenantId = getActiveTenantIdSafe();
  const dbKey = key === 'ventas' ? 'ventas' : 'quotations';
  if (tenantId) {
    const scoped = localDb.loadForTenant<T[] | null>(dbKey, tenantId, null);
    if (Array.isArray(scoped)) return scoped;
    if (tenantId === 'tenant-01') {
      return localDb.load<T[]>(dbKey, []);
    }
    return [];
  }
  return localDb.load<T[]>(dbKey, []);
}

interface OrderState {
  ventas: Pedido[];
  quotations: Cotizacion[];
  subscription: RealtimeChannel | null;
  loadOrders: () => Promise<void>;
  addVenta: (venta: Pedido) => void;
  updateVenta: (id: string, data: Partial<Pedido>) => void;
  addQuotation: (quotation: Cotizacion) => void;
  updateQuotation: (id: string, data: Partial<Cotizacion>) => void;
  setVentas: (ventasOrUpdater: any) => void;
  setQuotations: (quotationsOrUpdater: any) => void;
  subscribeToOrders: (branchId: string) => void;
  unsubscribeFromOrders: () => void;
  reset: () => void;
}

export const useOrderStore = create<OrderState>()(
  zustandConsoleMiddleware((set, get) => ({
  ventas: [],
  quotations: [],
  subscription: null,

  loadOrders: async () => {
    const tenantId = getActiveTenantIdSafe();
    try {
      const [remoteVentas, remoteQuotations] = await Promise.all([
        dataService.getAll<Pedido>('ventas'),
        dataService.getAll<Cotizacion>('cotizaciones'),
      ]);

      const localVentas = dataService.mode ? loadTenantOrdersFallback<Pedido>('ventas') : [];
      const localQuotes = dataService.mode ? loadTenantOrdersFallback<Cotizacion>('cotizaciones') : [];

      const filterByTenant = <T extends { tenantId?: string }>(items: T[]): T[] => {
        if (!tenantId) return items;
        return items.filter(
          (item) => item.tenantId === tenantId || (tenantId === 'tenant-01' && !item.tenantId)
        );
      };

      const mergeById = <T extends { id: string }>(primary: T[], secondary: T[]): T[] => {
        const map = new Map<string, T>();
        for (const item of secondary) if (item?.id) map.set(item.id, item);
        for (const item of primary) if (item?.id) map.set(item.id, item);
        return Array.from(map.values());
      };

      const filteredRemoteVentas = filterByTenant<Pedido & { tenantId?: string }>(remoteVentas);
      const filteredRemoteQuotes = filterByTenant<Cotizacion & { tenantId?: string }>(remoteQuotations);

      const savedVentas =
        dataService.mode === 'supabase'
          ? mergeById<Pedido>(filteredRemoteVentas, localVentas)
          : dataService.mode === 'local'
            ? mergeById<Pedido>(filteredRemoteVentas, localVentas)
            : remoteVentas;

      const savedQuotations =
        dataService.mode === 'supabase'
          ? mergeById<Cotizacion>(filteredRemoteQuotes, localQuotes)
          : dataService.mode === 'local'
            ? mergeById<Cotizacion>(filteredRemoteQuotes, localQuotes)
            : remoteQuotations;

      if (tenantId && dataService.mode) {
        persistTenantOrders('ventas', savedVentas);
        persistTenantOrders('cotizaciones', savedQuotations);
      }

      set({ ventas: savedVentas, quotations: savedQuotations });
    } catch {
      const fallbackVentas = loadTenantOrdersFallback<Pedido>('ventas');
      const fallbackQuotes = loadTenantOrdersFallback<Cotizacion>('cotizaciones');
      set({ ventas: fallbackVentas, quotations: fallbackQuotes });
    }
  },

  addVenta: (venta) => {
    const tenantId = getActiveTenantIdSafe();
    const ventaToSave = tenantId && !(venta as any).tenantId ? { ...venta, tenantId } : venta;
    Promise.resolve(dataService.create('ventas', ventaToSave)).catch?.(() => {});
    set((state) => {
      const exists = state.ventas.some((v) => v.id === ventaToSave.id);
      const nextVentas = exists
        ? state.ventas.map((v) => (v.id === ventaToSave.id ? ventaToSave : v))
        : [...state.ventas, ventaToSave];
      persistTenantOrders('ventas', nextVentas);
      return { ventas: nextVentas };
    });
  },

  updateVenta: (id, data) => {
    Promise.resolve(dataService.update('ventas', id, data)).catch?.(() => {});
    set((state) => {
      const nextVentas = state.ventas.map(v => v.id === id ? { ...v, ...data } : v);
      persistTenantOrders('ventas', nextVentas);
      return { ventas: nextVentas };
    });
  },

  setVentas: (ventasOrUpdater: any) => set((state) => {
    const newVentas = typeof ventasOrUpdater === 'function' ? ventasOrUpdater(state.ventas) : ventasOrUpdater;
    persistTenantOrders('ventas', newVentas);
    return { ventas: newVentas };
  }),

  addQuotation: (quotation) => {
    const tenantId = getActiveTenantIdSafe();
    const quoteToSave = tenantId && !(quotation as any).tenantId ? { ...quotation, tenantId } : quotation;
    Promise.resolve(dataService.create('cotizaciones', quoteToSave)).catch?.(() => {});
    set((state) => {
      const nextQuotes = [...state.quotations, quoteToSave];
      persistTenantOrders('cotizaciones', nextQuotes);
      return { quotations: nextQuotes };
    });
  },

  updateQuotation: (id, data) => {
    Promise.resolve(dataService.update('cotizaciones', id, data)).catch?.(() => {});
    set((state) => {
      const nextQuotes = state.quotations.map(q => q.id === id ? { ...q, ...data } : q);
      persistTenantOrders('cotizaciones', nextQuotes);
      return { quotations: nextQuotes };
    });
  },

  setQuotations: (quotationsOrUpdater: any) => set((state) => {
    const newQuotations = typeof quotationsOrUpdater === 'function' ? quotationsOrUpdater(state.quotations) : quotationsOrUpdater;
    persistTenantOrders('cotizaciones', newQuotations);
    return { quotations: newQuotations };
  }),

  subscribeToOrders: (branchId: string) => {
    const { subscription } = get();
    if (subscription) return;

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel('orders-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `branch_id=eq.${branchId}` },
        (payload) => {
          const { eventType, new: newRecord, old: oldRecord } = payload;
          if (eventType === 'INSERT') {
            set((state) => ({ ventas: [...state.ventas, newRecord as any] }));
          } else if (eventType === 'UPDATE') {
            set((state) => ({
              ventas: state.ventas.map(v => v.id === newRecord.id ? { ...v, ...newRecord } : v)
            }));
          } else if (eventType === 'DELETE') {
            set((state) => ({
              ventas: state.ventas.filter(v => v.id !== oldRecord.id)
            }));
          }
        }
      )
      .subscribe();

    set({ subscription: channel });
  },

  unsubscribeFromOrders: () => {
    const { subscription } = get();
    if (subscription) {
      subscription.unsubscribe();
      set({ subscription: null });
    }
  },

  reset: () => {
    const { subscription } = get();
    if (subscription) {
      subscription.unsubscribe();
    }
    set({ ventas: [], quotations: [], subscription: null });
  },
  })));
