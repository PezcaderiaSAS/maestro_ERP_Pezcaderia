import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import * as localDb from '../services/localDb';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { useAuthStore } from './useAuthStore';

let dataService: IDataService = new LocalDataService();
export const setMovementDataService = (ds: IDataService) => { dataService = ds; };

function getActiveTenantIdSafe(): string | null {
  try {
    return useAuthStore.getState().activeTenant?.id || null;
  } catch {
    return null;
  }
}

function persistTenantMovements(movs: MovimientoInventario[]): void {
  const tenantId = getActiveTenantIdSafe();
  if (tenantId) {
    localDb.saveForTenant('movimientos', tenantId, movs);
  }
}

function loadTenantMovementsFallback(): MovimientoInventario[] {
  const tenantId = getActiveTenantIdSafe();
  if (tenantId) {
    const scoped = localDb.loadForTenant<MovimientoInventario[] | null>('movimientos', tenantId, null);
    if (Array.isArray(scoped)) return scoped;
    if (tenantId === 'tenant-01') {
      return localDb.load<MovimientoInventario[]>('movimientos', []);
    }
    return [];
  }
  return localDb.load<MovimientoInventario[]>('movimientos', []);
}

export interface MovimientoInventario {
  id: string;
  tenantId?: string;
  timestamp: string;
  tipo: 'CARGA_INICIAL_PRUEBAS' | 'ENTRADA_COMPRA' | 'SALIDA_VENTA_POS' | 'TRASLADO_SALIDA' | 'TRASLADO_ENTRADA' | 'PRODUCCION_CONSUMO' | 'PRODUCCION_SALIDA' | 'VENTA' | 'AJUSTE';
  sku: string;
  nombreProducto: string;
  bodegaOrigen?: string;
  bodegaDestino?: string;
  cantidad: number;
  lote: string;
  referenciaId?: string;
  referenciaTipo?: string;
  actor: string;
  notas?: string;
}

interface MovementState {
  movimientos: MovimientoInventario[];
  loadMovimientos: () => Promise<void>;
  addMovimiento: (mov: MovimientoInventario) => void;
  addMovimientoAsync: (mov: MovimientoInventario) => Promise<void>;
  reset: () => void;
}

export const useMovementStore = create<MovementState>()(
  zustandConsoleMiddleware((set) => ({
  movimientos: [],

  loadMovimientos: async () => {
    const tenantId = getActiveTenantIdSafe();
    try {
      const loaded = await dataService.getAll<MovimientoInventario>('inventario_movimientos');
      const localTenant = dataService.mode ? loadTenantMovementsFallback() : [];
      const filteredRemote = tenantId
        ? loaded.filter((m) => m.tenantId === tenantId || (tenantId === 'tenant-01' && !m.tenantId))
        : loaded;

      const map = new Map<string, MovimientoInventario>();
      for (const m of localTenant) if (m?.id) map.set(m.id, m);
      for (const m of filteredRemote) if (m?.id) map.set(m.id, m);

      const merged = Array.from(map.values()).sort((a, b) =>
        (b.timestamp || '').localeCompare(a.timestamp || '')
      );
      if (tenantId) {
        persistTenantMovements(merged);
      }
      set({ movimientos: merged });
    } catch {
      set({ movimientos: loadTenantMovementsFallback() });
    }
  },

  addMovimiento: (mov) => {
    const tenantId = getActiveTenantIdSafe();
    const movToSave = tenantId && !mov.tenantId ? { ...mov, tenantId } : mov;
    Promise.resolve(dataService.create('inventario_movimientos', movToSave)).catch?.(() => {});
    set((state) => {
      const next = [movToSave, ...state.movimientos];
      persistTenantMovements(next);
      return { movimientos: next };
    });
  },

  addMovimientoAsync: async (mov) => {
    const tenantId = getActiveTenantIdSafe();
    const movToSave = tenantId && !mov.tenantId ? { ...mov, tenantId } : mov;
    try {
      await dataService.create('inventario_movimientos', movToSave);
    } catch {
      // Mantiene persistencia local tenant-scoped si falla remoto
    }
    set((state) => {
      const next = [movToSave, ...state.movimientos];
      persistTenantMovements(next);
      return { movimientos: next };
    });
  },

  reset: () => set({ movimientos: [] }),
  })));
