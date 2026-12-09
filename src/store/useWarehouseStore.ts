import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import * as localDb from '../services/localDb';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { useAuthStore } from './useAuthStore';

let dataService: IDataService = new LocalDataService();
export const setWarehouseDataService = (ds: IDataService) => { dataService = ds; };

function getActiveTenantIdSafe(): string | null {
  try {
    return useAuthStore.getState().activeTenant?.id || null;
  } catch {
    return null;
  }
}

export interface Bodega {
  id: string;
  nombre: string;
  codigo?: string;
  ubicacion?: string;
  tipo?: 'PRINCIPAL' | 'PUNTO_VENTA' | 'SECUNDARIA' | 'TRANSITO' | 'AVERIAS';
  bodegaPadreId?: string | null;
  esPuntoVenta?: boolean;
  activa: boolean;
  esencial?: boolean;
  capacidadKg?: number;
  temperaturaC?: number;
  metadata?: Record<string, string>;
}

interface WarehouseState {
  bodegas: Bodega[];
  activaId?: string;
  setActivaId: (id: string) => void;
  loadBodegas: () => Promise<void>;
  addBodega: (bodega: Bodega) => void;
  updateBodega: (id: string, data: Partial<Bodega>) => void;
  deleteBodega: (id: string) => void;
  setBodegas: (bodegasOrUpdater: any) => void;
  getPrimaryBodega: () => Bodega | undefined;
  reset: () => void;
}

const DEFAULT_BODEGAS: Bodega[] = [
  { id: '1', nombre: 'Bodega Principal', activa: true },
  { id: '2', nombre: 'Bodega Averías', activa: true },
];

export const useWarehouseStore = create<WarehouseState>()(
  zustandConsoleMiddleware((set, get) => ({
  bodegas: [],
  activaId: undefined,

  setActivaId: (id: string) => {
    set({ activaId: id });
    import('../services/cashService').then(({ cashService }) => {
      cashService.seedCajasParaBodegas();
    });
  },

  loadBodegas: async () => {
    const tenantId = getActiveTenantIdSafe();
    try {
      const loaded = await dataService.getAll<Bodega>('bodegas');
      const localTenant = tenantId ? localDb.loadForTenant<Bodega[] | null>('bodegas', tenantId, null) : null;
      const finalBodegas =
        loaded.length > 0
          ? loaded
          : localTenant && localTenant.length > 0
            ? localTenant
            : DEFAULT_BODEGAS;
      if (tenantId) {
        localDb.saveForTenant('bodegas', tenantId, finalBodegas);
      }
      set({ bodegas: finalBodegas });
    } catch {
      const localTenant = tenantId ? localDb.loadForTenant<Bodega[] | null>('bodegas', tenantId, null) : null;
      set({ bodegas: localTenant && localTenant.length > 0 ? localTenant : DEFAULT_BODEGAS });
    }
  },

  addBodega: (bodega) => {
    const tenantId = getActiveTenantIdSafe();
    Promise.resolve(dataService.create('bodegas', bodega)).catch?.(() => {});
    set((state) => {
      const newBodegas = [...state.bodegas, bodega];
      if (tenantId) localDb.saveForTenant('bodegas', tenantId, newBodegas);
      import('../services/cashService').then(({ cashService }) => { cashService.seedCajasParaBodegas(); });
      return { bodegas: newBodegas };
    });
  },

  updateBodega: (id, data) => {
    const tenantId = getActiveTenantIdSafe();
    Promise.resolve(dataService.update('bodegas', id, data)).catch?.(() => {});
    set((state) => {
      const newBodegas = state.bodegas.map(b => b.id === id ? { ...b, ...data } : b);
      if (tenantId) localDb.saveForTenant('bodegas', tenantId, newBodegas);
      return { bodegas: newBodegas };
    });
  },

  deleteBodega: (id) => {
    const tenantId = getActiveTenantIdSafe();
    Promise.resolve(dataService.hardDelete('bodegas', id)).catch?.(() => {});
    set((state) => {
      const newBodegas = state.bodegas.filter(b => b.id !== id);
      if (tenantId) localDb.saveForTenant('bodegas', tenantId, newBodegas);
      return { bodegas: newBodegas };
    });
  },

  setBodegas: (bodegasOrUpdater: any) => set((state) => {
    const tenantId = getActiveTenantIdSafe();
    const newBodegas = typeof bodegasOrUpdater === 'function' ? bodegasOrUpdater(state.bodegas) : bodegasOrUpdater;
    if (tenantId) localDb.saveForTenant('bodegas', tenantId, newBodegas);
    return { bodegas: newBodegas };
  }),

  getPrimaryBodega: () => {
    const { bodegas } = get();
    return bodegas.find(b => b.nombre === 'Bodega Principal') || bodegas.find(b => b.activa);
  },

  reset: () => set({ bodegas: [], activaId: undefined }),
  })));
