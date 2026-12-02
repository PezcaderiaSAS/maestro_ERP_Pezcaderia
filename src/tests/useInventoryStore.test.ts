import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { useInventoryStore, buildStockFlatMap } from '../store/useInventoryStore';
import { useInventoryStore as reexportedStore } from '../stores/useInventoryStore';
import { supabase } from '../lib/supabase';

const { mockSupabase } = vi.hoisted(() => {
  const mock = {
    from: vi.fn(),
    rpc: vi.fn(),
  };
  return { mockSupabase: mock };
});

vi.mock('../lib/supabase', () => ({
  supabase: mockSupabase,
  getSupabaseClient: () => mockSupabase,
}));

describe('useInventoryStore (Unificado L1 + WMS - T-053-13)', () => {
  beforeEach(() => {
    useInventoryStore.getState().reset();
    vi.clearAllMocks();
  });

  it('comparte la misma instancia única entre src/store y src/stores sin MOCK_TENANT_ID', () => {
    expect(reexportedStore).toBe(useInventoryStore);

    const storeCode = fs.readFileSync(
      path.resolve(process.cwd(), 'src/store/useInventoryStore.ts'),
      'utf-8'
    );
    const reexportCode = fs.readFileSync(
      path.resolve(process.cwd(), 'src/stores/useInventoryStore.ts'),
      'utf-8'
    );
    expect(storeCode).not.toContain('00000000-0000-0000-0000-000000000000');
    expect(reexportCode).not.toContain('00000000-0000-0000-0000-000000000000');
  });

  it('should initialize with correct default state', () => {
    const state = useInventoryStore.getState();
    expect(state.wmsState).toBe('IDLE');
    expect(state.wmsStock).toEqual([]);
    expect(state.stock).toEqual({});
    expect(state.error).toBeNull();
  });

  it('should fetch stock successfully and update stockFlatMap', async () => {
    const mockStock = [{ id: '1', sku: 'S1', quantity: 10, batch_id: null }];

    (supabase.from as any).mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: mockStock, error: null }),
      }),
    });

    await useInventoryStore.getState().fetchStockByWarehouse('w-123');

    const newState = useInventoryStore.getState();
    expect(newState.wmsState).toBe('IDLE');
    expect(newState.wmsStock).toEqual(mockStock);
    expect(newState.currentWarehouseId).toBe('w-123');
    expect(newState.stockFlatMap.get('S1__w-123')).toBe(10);
  });

  it('refleja transferStock inmediatamente en stock y stockFlatMap visible por POSView', async () => {
    (supabase.rpc as any).mockResolvedValue({ data: { success: true }, error: null });

    const initialStock = { 'w-123': { SKU1: 20 }, 'w-456': { SKU1: 2 } };
    useInventoryStore.setState({
      stock: initialStock,
      stockFlatMap: buildStockFlatMap(initialStock),
      currentWarehouseId: null,
    });

    await useInventoryStore.getState().transferStock({
      sourceWarehouseId: 'w-123',
      targetWarehouseId: 'w-456',
      sku: 'SKU1',
      quantity: 5,
    });

    const newState = useInventoryStore.getState();
    expect(supabase.rpc).toHaveBeenCalledWith('rpc_transfer_stock', expect.any(Object));
    expect(newState.error).toBeNull();
    expect(newState.stock['w-123'].SKU1).toBe(15);
    expect(newState.stock['w-456'].SKU1).toBe(7);
    expect(newState.stockFlatMap.get('SKU1__w-123')).toBe(15);
    expect(newState.stockFlatMap.get('SKU1__w-456')).toBe(7);
  });

  it('should handle adjustStock error', async () => {
    (supabase.rpc as any).mockResolvedValue({
      data: null,
      error: new Error('Insufficient stock'),
    });

    await useInventoryStore.getState().adjustStock({
      warehouseId: 'w-123',
      sku: 'SKU1',
      quantity: -5,
      movementType: 'SCRAP',
      notes: 'Merma',
    });

    const newState = useInventoryStore.getState();
    expect(newState.wmsState).toBe('IDLE');
    expect(newState.error).toBe('Insufficient stock');
  });

  it('reset() vacía inmediatamente todo el catálogo y stock en memoria', () => {
    const initialStock = { b1: { 'SKU-1': 12 } };
    useInventoryStore.setState({
      products: [{ id: '1', sku: 'SKU-1', nombre: 'Salmón' } as any],
      productsCatalog: [{ id: '1' }],
      stock: initialStock,
      stockFlatMap: buildStockFlatMap(initialStock),
      wmsStock: [{ id: '1', sku: 'SKU-1', quantity: 12, batch_id: null }],
      currentWarehouseId: 'b1',
    });

    useInventoryStore.getState().reset();

    const cleared = useInventoryStore.getState();
    expect(cleared.products).toEqual([]);
    expect(cleared.productsCatalog).toEqual([]);
    expect(cleared.stock).toEqual({});
    expect(cleared.stockFlatMap.size).toBe(0);
    expect(cleared.wmsStock).toEqual([]);
    expect(cleared.currentWarehouseId).toBeNull();
  });
});
