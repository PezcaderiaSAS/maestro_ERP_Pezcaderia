import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import * as localDb from '../services/localDb';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { useAppStore } from './useAppStore';
import { useAuthStore } from './useAuthStore';
import { assertAdminClientPermission, type RbacCheckResult } from '../utils/clientRbacGuard';

let dataService: IDataService = new LocalDataService();
export const setClientDataService = (ds: IDataService) => { dataService = ds; };

function getActiveTenantIdSafe(): string | null {
  try {
    return useAuthStore.getState().activeTenant?.id || null;
  } catch {
    return null;
  }
}

function persistTenantClients(key: 'clientes' | 'lastClientPrices', data: any): void {
  const tenantId = getActiveTenantIdSafe();
  if (tenantId) {
    localDb.saveForTenant(key, tenantId, data);
  }
  if (!tenantId || (typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test')) {
    localDb.save(key, data);
  }
}

function loadTenantClientsFallback<T>(key: 'clientes' | 'lastClientPrices', fallback: T): T {
  const tenantId = getActiveTenantIdSafe();
  if (tenantId) {
    const scoped = localDb.loadForTenant<T | null>(key, tenantId, null);
    if (scoped !== null) return scoped;
    if (tenantId === 'tenant-01') {
      return localDb.load<T>(key, fallback);
    }
    return fallback;
  }
  return localDb.load<T>(key, fallback);
}

import { Cliente } from '../types/erp.types';
interface ClientState {
  clientes: Cliente[];
  lastClientPrices: Record<string, Record<string, number>>;
  loadClientes: (initialClientes?: Cliente[]) => Promise<void>;
  setClientes: (clientesOrUpdater: any) => void;
  addCliente: (cliente: Cliente) => void;
  updateCliente: (id: string, data: Partial<Cliente>) => void;
  toggleClienteActivo: (id: string, actorRole?: string, authRole?: string) => RbacCheckResult;
  importarClientesMasivo: (nuevos: Cliente[], actorRole?: string, authRole?: string) => RbacCheckResult;
  getClienteById: (id: string) => Cliente | undefined;
  loadLastClientPrices: () => void;
  setLastClientPrices: (pricesOrUpdater: any) => void;
  updateLastClientPrice: (identificacion: string, sku: string, price: number) => void;
  reset: () => void;
}

export const useClientStore = create<ClientState>()(
  zustandConsoleMiddleware((set, get) => ({
  clientes: [],
  lastClientPrices: {},

  loadClientes: async (initialClientes = []) => {
    const tenantId = getActiveTenantIdSafe();
    try {
      const loaded = await dataService.getAll<Cliente>('clientes');
      const filteredRemote = tenantId
        ? loaded.filter((c: any) => c.tenantId === tenantId || (tenantId === 'tenant-01' && !c.tenantId))
        : loaded;
      const localTenant = dataService.mode ? loadTenantClientsFallback<Cliente[]>('clientes', []) : [];

      const map = new Map<string, Cliente>();
      for (const c of localTenant) if (c?.id) map.set(c.id, c);
      for (const c of filteredRemote) if (c?.id) map.set(c.id, c);
      const merged = Array.from(map.values());

      const finalClientes = merged.length > 0 ? merged : initialClientes;
      if (tenantId && merged.length > 0) {
        persistTenantClients('clientes', finalClientes);
      }
      set({ clientes: finalClientes });
    } catch {
      const fallback = loadTenantClientsFallback<Cliente[]>('clientes', []);
      set({ clientes: fallback.length > 0 ? fallback : initialClientes });
    }
  },

  setClientes: (clientesOrUpdater: any) => set((state) => {
    const newClientes = typeof clientesOrUpdater === 'function' ? clientesOrUpdater(state.clientes) : clientesOrUpdater;
    persistTenantClients('clientes', newClientes);
    return { clientes: newClientes };
  }),

  addCliente: (cliente) => {
    const tenantId = getActiveTenantIdSafe();
    const clienteToSave = tenantId && !(cliente as any).tenantId ? { ...cliente, tenantId } : cliente;
    Promise.resolve(dataService.create('clientes', clienteToSave)).catch?.(() => {});
    set((state) => {
      const next = [...state.clientes, clienteToSave];
      persistTenantClients('clientes', next);
      return { clientes: next };
    });
  },

  updateCliente: (id, data) => {
    Promise.resolve(dataService.update('clientes', id, data)).catch?.(() => {});
    set((state) => {
      const next = state.clientes.map(c => c.id === id ? { ...c, ...data } : c);
      persistTenantClients('clientes', next);
      return { clientes: next };
    });
  },

  toggleClienteActivo: (id, actorRole, authRole) => {
    const effectiveRole = actorRole ?? useAppStore.getState().userRole;
    const perm = assertAdminClientPermission('TOGGLE_CLIENT_STATUS', effectiveRole, authRole);
    if (!perm.allowed) return perm;

    const target = get().clientes.find((c) => c.id === id);
    if (target) {
      Promise.resolve(dataService.update('clientes', id, { activo: !target.activo })).catch?.(() => {});
      set((state) => {
        const next = state.clientes.map((c) => (c.id === id ? { ...c, activo: !c.activo } : c));
        persistTenantClients('clientes', next);
        return { clientes: next };
      });
    }
    return perm;
  },

  importarClientesMasivo: (nuevos, actorRole, authRole) => {
    const effectiveRole = actorRole ?? useAppStore.getState().userRole;
    const perm = assertAdminClientPermission('IMPORT_CLIENTS_CSV', effectiveRole, authRole);
    if (!perm.allowed) return perm;

    const tenantId = getActiveTenantIdSafe();
    const normalized = nuevos.map((c) => (tenantId && !(c as any).tenantId ? { ...c, tenantId } : c));
    for (const cliente of normalized) {
      Promise.resolve(dataService.create('clientes', cliente)).catch?.(() => {});
    }
    set((state) => {
      const next = [...state.clientes, ...normalized];
      persistTenantClients('clientes', next);
      return { clientes: next };
    });
    return perm;
  },

  getClienteById: (id) => get().clientes.find(c => c.id === id),

  loadLastClientPrices: () => {
    const loaded = loadTenantClientsFallback<Record<string, Record<string, number>>>('lastClientPrices', {});
    set({ lastClientPrices: loaded ?? {} });
  },

  setLastClientPrices: (pricesOrUpdater: any) => set((state) => {
    const newPrices = typeof pricesOrUpdater === 'function' ? pricesOrUpdater(state.lastClientPrices) : pricesOrUpdater;
    persistTenantClients('lastClientPrices', newPrices);
    return { lastClientPrices: newPrices };
  }),

  updateLastClientPrice: (identificacion, sku, price) => {
    set((state) => {
      const key = identificacion.trim().toLowerCase();
      const updated = {
        ...state.lastClientPrices,
        [key]: {
          ...(state.lastClientPrices[key] || {}),
          [sku]: price
        }
      };
      persistTenantClients('lastClientPrices', updated);
      return { lastClientPrices: updated };
    });
  },

  reset: () => set({ clientes: [], lastClientPrices: {} }),
  })));
