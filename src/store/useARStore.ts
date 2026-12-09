import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import * as localDb from '../services/localDb';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { useAuthStore } from './useAuthStore';

let dataService: IDataService = new LocalDataService();
export const setARDataService = (ds: IDataService) => { dataService = ds; };

function getActiveTenantIdSafe(): string | null {
  try {
    return useAuthStore.getState().activeTenant?.id || null;
  } catch {
    return null;
  }
}

function persistTenantCartera(cartera: InvoiceAR[]): void {
  const tenantId = getActiveTenantIdSafe();
  if (tenantId) {
    localDb.saveForTenant('cartera', tenantId, cartera);
  }
}

function loadTenantCarteraFallback(): InvoiceAR[] | null {
  const tenantId = getActiveTenantIdSafe();
  if (tenantId) {
    const scoped = localDb.loadForTenant<InvoiceAR[] | null>('cartera', tenantId, null);
    if (Array.isArray(scoped)) return scoped;
    if (tenantId === 'tenant-01') {
      const legacy = localDb.load<InvoiceAR[] | null>('cartera', null);
      if (Array.isArray(legacy)) return legacy;
    }
    return null;
  }
  return localDb.load<InvoiceAR[] | null>('cartera', null);
}

export interface PaymentAR {
  id: string;
  fecha: string;
  monto: number;
  metodo: 'Transferencia' | 'Datáfono' | 'Efectivo';
}

export interface InvoiceAR {
  id: string;
  tenantId?: string;
  clienteId: string;
  clienteNombre: string;
  clienteIdentificacion: string;
  fecha: string;
  fechaVencimiento?: string;
  observaciones?: string;
  total: number;
  saldo: number;
  pagado: number;
  pagos: PaymentAR[];
}

interface ARState {
  cartera: InvoiceAR[];
  loadCartera: () => Promise<void>;
  setCartera: (carteraOrUpdater: any) => void;
  addInvoice: (invoice: InvoiceAR) => void;
  updateInvoice: (id: string, data: Partial<InvoiceAR>) => void;
  reset: () => void;
}

export const useARStore = create<ARState>()(
  zustandConsoleMiddleware((set) => ({
  cartera: [],

  loadCartera: async () => {
    const tenantId = getActiveTenantIdSafe();
    try {
      const loaded = await dataService.getAll<InvoiceAR>('cartera_facturas');
      const localTenant = dataService.mode ? loadTenantCarteraFallback() : null;
      const filteredRemote = tenantId
        ? loaded.filter((inv) => inv.tenantId === tenantId || (tenantId === 'tenant-01' && !inv.tenantId))
        : loaded;

      const map = new Map<string, InvoiceAR>();
      if (Array.isArray(localTenant)) {
        for (const inv of localTenant) if (inv?.id) map.set(inv.id, inv);
      }
      for (const inv of filteredRemote) if (inv?.id) map.set(inv.id, inv);

      const finalCartera = Array.from(map.values());
      if (tenantId) {
        persistTenantCartera(finalCartera);
      }
      set({ cartera: finalCartera });
    } catch {
      const fallback = loadTenantCarteraFallback();
      set({ cartera: Array.isArray(fallback) ? fallback : [] });
    }
  },

  setCartera: (carteraOrUpdater: any) => set((state) => {
    const newCartera = typeof carteraOrUpdater === 'function' ? carteraOrUpdater(state.cartera) : carteraOrUpdater;
    persistTenantCartera(newCartera);
    return { cartera: newCartera };
  }),

  addInvoice: (invoice) => {
    const tenantId = getActiveTenantIdSafe();
    const invoiceToSave = tenantId && !invoice.tenantId ? { ...invoice, tenantId } : invoice;
    Promise.resolve(dataService.create('cartera_facturas', invoiceToSave)).catch?.(() => {});
    set((state) => {
      const next = [...state.cartera, invoiceToSave];
      persistTenantCartera(next);
      return { cartera: next };
    });
  },

  updateInvoice: (id, data) => {
    Promise.resolve(dataService.update('cartera_facturas', id, data)).catch?.(() => {});
    set((state) => {
      const next = state.cartera.map(inv => inv.id === id ? { ...inv, ...data } : inv);
      persistTenantCartera(next);
      return { cartera: next };
    });
  },

  reset: () => set({ cartera: [] }),
  })));
