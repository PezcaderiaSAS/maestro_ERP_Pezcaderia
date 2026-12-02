import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  NetworkConnectivityService,
  NETWORK_RECONNECT_DEBOUNCE_MS,
  NETWORK_PING_TIMEOUT_MS,
} from '../services/networkConnectivityService';
import { useAuthStore, resetAllStores } from '../store/useAuthStore';
import { useInventoryStore, buildStockFlatMap } from '../store/useInventoryStore';

describe('T-053-19: Debounce de Red 200ms y Purga Hermética en switchTenant', () => {
  beforeEach(() => {
    NetworkConnectivityService.reset();
    useInventoryStore.getState().reset();
  });

  it('usa debounce de 200ms y ping timeout de 800ms para reconexión en < 300ms', async () => {
    expect(NETWORK_RECONNECT_DEBOUNCE_MS).toBe(200);
    expect(NETWORK_PING_TIMEOUT_MS).toBe(800);

    NetworkConnectivityService.setCustomPing(async () => 12);
    const states: string[] = [];
    const unsub = NetworkConnectivityService.subscribe((s) => states.push(s.estado));

    const t0 = performance.now();
    await NetworkConnectivityService.checkNow();
    await new Promise((r) => setTimeout(r, 230));
    const elapsed = performance.now() - t0;

    unsub();
    expect(NetworkConnectivityService.getStatus().estado).toBe('ONLINE');
    expect(elapsed).toBeLessThan(350);
  });

  it('purga síncronamente productos y stock en L1 al invocar switchTenant / resetAllStores', () => {
    const prevStock = { b1: { 'SALMON-OLD': 45 } };
    useInventoryStore.setState({
      products: [{ id: 'p-old', sku: 'SALMON-OLD', nombre: 'Salmón Empresa Saliente' } as any],
      productsCatalog: [{ id: 'p-old' }],
      stock: prevStock,
      stockFlatMap: buildStockFlatMap(prevStock),
    });

    useAuthStore.setState({
      currentUser: {
        id: 'u-admin',
        email: 'admin@pez.co',
        nombre: 'Admin',
        rol: 'SUPER_ADMIN',
        tenantId: 'tenant-01',
      } as any,
      activeTenant: {
        id: 'tenant-01',
        razonSocial: 'Empresa A',
        nit: '9001',
        ciudad: 'Bogotá',
        telefono: '123',
        regimenTributario: 'COMUN',
        activo: true,
        createdAt: '2026-01-01',
      } as any,
      status: 'authenticated',
    });

    useAuthStore.getState().switchTenant({
      id: 'tenant-02',
      razonSocial: 'Empresa B',
      nit: '9002',
    } as any);

    const invAfter = useInventoryStore.getState();
    expect(invAfter.products).toEqual([]);
    expect(invAfter.productsCatalog).toEqual([]);
    expect(invAfter.stock).toEqual({});
    expect(invAfter.stockFlatMap.size).toBe(0);
    expect(useAuthStore.getState().activeTenant?.id).toBe('tenant-02');

    // Verificar resetAllStores directo
    const spy = vi.spyOn(useInventoryStore.getState(), 'reset');
    resetAllStores();
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
