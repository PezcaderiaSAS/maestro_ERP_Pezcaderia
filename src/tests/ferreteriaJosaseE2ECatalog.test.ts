import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  FERRETERIA_JOSASE_E2E_BATCH,
  FERRETERIA_JOSASE_E2E_BY_SKU,
} from '../data/ferreteriaJosaseE2EBatch';
import { ferreteriaJosaseService } from '../services/ferreteriaJosaseService';
import { TenantIndexedDbService } from '../services/tenantIndexedDbService';
import { resolveWarehouseKey } from '../utils/warehouseKeyResolver';
import {
  SupabaseDataService,
  resolveSupabaseTableAdapter,
} from '../services/SupabaseDataService';
import {
  isBillableProduct,
  prioritizeBillableProducts,
  countCatalogBillability,
} from '../views/pos/posCatalogFilter.utils';
import { POSMultivendorCatalog } from '../views/pos/components/POSMultivendorCatalog';
import { useInventoryStore, setInventoryDataService } from '../store/useInventoryStore';
import { useAuthStore } from '../store/useAuthStore';
import { useCashStore } from '../store/useCashStore';
import { useDataBootstrapper } from '../hooks/useDataBootstrapper';
import { cashService } from '../services/cashService';
import { saleLifecycleService } from '../services/saleLifecycleService';
import { LocalDataService } from '../services/LocalDataService';
import * as localDb from '../services/localDb';
import type { Product } from '../types/erp.types';
// @ts-expect-error ESM seed helper
import { validateSupabaseUrlAndKeyPair } from '../../scripts/seed/provision-rbac-users.mjs';
// @ts-expect-error ESM seed helper
import { seedFerreteriaJosaseE2E } from '../../scripts/seed/seed-ferreteria-josase-e2e.mjs';

function makeJwtWithRef(ref: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ ref, role: 'service_role' })).toString('base64url');
  return `${header}.${payload}.sig`;
}

describe('M1 — Lote E2E Ferretería Josase, Catálogo POS Facturable y Bootstrapper Seguro', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setInventoryDataService(new LocalDataService());
    useInventoryStore.getState().reset();
    useCashStore.getState().reset();
    useAuthStore.setState({
      status: 'authenticated',
      activeTenant: {
        id: 'tenant-03',
        razonSocial: 'Ferretería Josase S.A.S.',
        nombre: 'Ferretería Josase S.A.S.',
        nit: '901.954.321-8',
        ciudad: 'Bucaramanga',
        telefono: '3164696581',
        rubro: 'FERRETERIA',
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
      currentUser: {
        id: 'user-josase-01',
        email: 'diegodiaz@ferreteriajosase.com',
        nombre: 'DIEGO IVAN DIAZ ANAYA',
        rol: 'admin',
        tenantId: 'tenant-03',
        authProvider: 'email',
      },
    });
  });

  it('1. El lote E2E curado tiene >= 24 SKUs válidos y preserva 5.351 ítems con stockInicial=100', async () => {
    expect(FERRETERIA_JOSASE_E2E_BATCH.length).toBeGreaterThanOrEqual(24);
    expect(FERRETERIA_JOSASE_E2E_BY_SKU.has('0000')).toBe(true);
    expect(FERRETERIA_JOSASE_E2E_BY_SKU.has('#125478')).toBe(true);

    const data = await ferreteriaJosaseService.loadData();
    expect(data.items).toHaveLength(5351);
    expect(
      data.items.every(
        (it) =>
          it.stockInicial === 100 &&
          it.control_inventario === false &&
          Number(it.precio_venta_pos ?? 0) > 0
      )
    ).toBe(true);

    const bySku = new Map(data.items.map((it) => [it.sku, it]));
    for (const spec of FERRETERIA_JOSASE_E2E_BATCH) {
      const item = bySku.get(spec.sku);
      expect(item, `Falta SKU curado ${spec.sku}`).toBeDefined();
      expect(item!.precio_venta_pos).toBeGreaterThan(0);
      expect(item!.precio_compra).toBeGreaterThan(0);
      expect(item!.precio_venta_mayorista).toBeGreaterThan(0);
      expect(item!.precio_venta_restaurante).toBeGreaterThan(0);
      expect(['und', 'kg', 'lb', 'gr']).toContain(item!.unidadMedida);
      expect(item!.metadata?.unidad_comercial).toBeTruthy();
    }
  }, 25000);

  it('2. isBillableProduct y prioritizeBillableProducts ordenan y filtran facturables correctamente', () => {
    const unpriced: Product = {
      id: 'p-0',
      sku: 'SIN-00',
      nombre: 'Producto Sin Precio',
      categoria: 'General',
      unidadMedida: 'und',
      precio_compra: 0,
      precio_venta_pos: 0,
      precio_venta_restaurante: 0,
      precio_venta_mayorista: 0,
      buffer_seguridad: 5,
      activo: true,
      control_inventario: true,
    };
    const outOfStock: Product = {
      ...unpriced,
      id: 'p-out',
      sku: 'OUT-01',
      nombre: 'Producto Agotado',
      precio_compra: 5000,
      precio_venta_pos: 9000,
    };
    const billable: Product = {
      ...unpriced,
      id: 'p-ok',
      sku: 'OK-01',
      nombre: 'Martillo Facturable',
      precio_compra: 12000,
      precio_venta_pos: 22000,
    };

    const stockMap = { 'SIN-00': 100, 'OUT-01': 0, 'OK-01': 15 };
    expect(isBillableProduct(unpriced, stockMap)).toBe(false);
    expect(isBillableProduct(outOfStock, stockMap)).toBe(false);
    expect(isBillableProduct(billable, stockMap)).toBe(true);

    const stats = countCatalogBillability([unpriced, outOfStock, billable], stockMap);
    expect(stats).toEqual({
      totalCount: 3,
      billableCount: 1,
      zeroPriceCount: 1,
      outOfStockPricedCount: 1,
    });

    const sorted = prioritizeBillableProducts([unpriced, outOfStock, billable], stockMap);
    expect(sorted.map((p) => p.sku)).toEqual(['OK-01', 'OUT-01', 'SIN-00']);

    const onlyBillable = prioritizeBillableProducts([unpriced, outOfStock, billable], stockMap, undefined, {
      onlyBillable: true,
    });
    expect(onlyBillable.map((p) => p.sku)).toEqual(['OK-01']);
  });

  it('3. POSMultivendorCatalog activa "Solo facturables" por defecto cuando existen ítems $0 y permite desactivarlo o buscar por SKU', () => {
    const unpricedItems: Product[] = Array.from({ length: 20 }, (_, i) => ({
      id: `p-zero-${i}`,
      sku: `ZERO-${i}`,
      nombre: `Artículo Sin Precio ${i}`,
      categoria: 'Ferretería General',
      unidadMedida: 'und',
      precio_compra: 0,
      precio_venta_pos: 0,
      precio_venta_restaurante: 0,
      precio_venta_mayorista: 0,
      buffer_seguridad: 5,
      activo: true,
      control_inventario: true,
    }));
    const billableItems: Product[] = Array.from({ length: 20 }, (_, i) => ({
      id: `p-bill-${i}`,
      sku: `BILL-${i}`,
      nombre: `Herramienta Facturable ${i}`,
      categoria: 'Herramientas & Cerrajería',
      unidadMedida: 'und',
      precio_compra: 10000,
      precio_venta_pos: 18000 + i * 500,
      precio_venta_restaurante: 17000,
      precio_venta_mayorista: 16000,
      buffer_seguridad: 5,
      activo: true,
      control_inventario: true,
    }));

    const stockMap: Record<string, number> = {};
    for (const p of [...unpricedItems, ...billableItems]) {
      stockMap[p.sku] = 100;
    }

    const { rerender } = render(
      React.createElement(POSMultivendorCatalog, {
        products: [...unpricedItems, ...billableItems],
        stockMap,
        onAddToCart: vi.fn(),
        searchFilter: '',
      })
    );

    const toggleBtn = screen.getByTestId('btn-pos-only-billable');
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('product-card-BILL-0')).toBeInTheDocument();
    expect(screen.queryByTestId('product-card-ZERO-0')).not.toBeInTheDocument();
    expect(screen.queryByText(/No facturable/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\$0 \/ Sin precio/i)).not.toBeInTheDocument();

    // Búsqueda explícita de SKU sin precio permite inspeccionarlo con su alerta
    rerender(
      React.createElement(POSMultivendorCatalog, {
        products: [...unpricedItems, ...billableItems],
        stockMap,
        onAddToCart: vi.fn(),
        searchFilter: 'ZERO-0',
      })
    );
    expect(screen.getByTestId('product-card-ZERO-0')).toBeInTheDocument();
    expect(screen.getByTestId('badge-zero-price-ZERO-0')).toBeInTheDocument();

    // Volver a vacío y desactivar "Solo facturables": aún prioriza facturables en página 1 y permite ver total 40
    rerender(
      React.createElement(POSMultivendorCatalog, {
        products: [...unpricedItems, ...billableItems],
        stockMap,
        onAddToCart: vi.fn(),
        searchFilter: '',
      })
    );
    fireEvent.click(screen.getByTestId('btn-pos-only-billable'));
    expect(screen.getByTestId('btn-pos-only-billable')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('product-card-BILL-0')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
  });

  it('4. warehouseKeyResolver, ferreteriaJosaseService y SupabaseDataService preservan Bodega Principal Josase, stock y unidadMedida=und', async () => {
    const resolved1 = resolveWarehouseKey('Bodega Principal Josase');
    const resolved2 = resolveWarehouseKey('bodega-principal-josase');
    expect(resolved1.bodegaId).toBe('1');
    expect(resolved1.bodegaNombre).toBe('Bodega Principal');
    expect(resolved2.bodegaNombre).toBe('Bodega Principal');

    const adapter = resolveSupabaseTableAdapter('productos_catalogo');
    const mappedDb = adapter.toDb!(
      { id: 'prod-josase-0000', tenantId: 'tenant-03', sku: '0000', nombre: 'PARARRAYO', unidadMedida: 'und' },
      { tableName: 'productos_catalogo', tenantUuid: '877a86a9-2828-56ca-bbec-3ecfed673951' }
    );
    expect(mappedDb.unidad_medida).toBe('und');

    const mappedFront = adapter.fromDb!({
      id: 'uuid-1',
      legacy_id: 'prod-josase-0000',
      tenant_id: '877a86a9-2828-56ca-bbec-3ecfed673951',
      sku: '0000',
      nombre: 'PARARRAYO',
      unidad_medida: 'und',
      iva_incluido: true,
      categoria_abc: 'B',
      metadata: { precio_venta_pos: 185000 },
    });
    expect(mappedFront.unidadMedida).toBe('und');
    expect(mappedFront.precio_venta_pos).toBe(185000);

    await ferreteriaJosaseService.applyToStores();
    const inv = useInventoryStore.getState();
    expect(inv.stock['Bodega Principal Josase']?.['0000']).toBe(100);
    const persistedStock = localDb.loadForTenant<Record<string, Record<string, number>> | null>(
      'stock',
      'tenant-03',
      null
    );
    expect(persistedStock?.['Bodega Principal Josase']?.['0000']).toBe(100);

    const dbService = new TenantIndexedDbService();
    await ferreteriaJosaseService.applyToIndexedDb('tenant-03', dbService);
    const idbProds = await dbService.getAllProducts(20);
    expect(idbProds.some((p) => p.unidadMedida === 'und')).toBe(true);
  }, 25000);

  it('5. loadInventory y loadStock en modo Supabase no sobrescriben los 5.351 ítems ni destruyen descuentos locales', async () => {
    await ferreteriaJosaseService.applyToStores();
    useInventoryStore.getState().applySurgicalStockUpdate([
      { sku: '0000', bodegaKey: 'Bodega Principal', deltaActual: -2 },
    ]);
    expect(useInventoryStore.getState().stockFlatMap.get('0000__Bodega Principal')).toBe(98);

    const partialRemoteService = {
      mode: 'supabase' as const,
      async getAll<T>(table: string): Promise<T[]> {
        if (table === 'productos_catalogo') {
          return [{ id: 'prod-josase-0000', sku: '0000', nombre: 'DPS - PARARRAYO DISTRIBUCION 12KV', unidadMedida: 'und', precio_venta_pos: 185000 } as any];
        }
        if (table === 'productos_precios') {
          return [];
        }
        if (table === 'stock') {
          return [];
        }
        return [];
      },
      async getById() { return null; },
      async create(_t: string, d: any) { return d; },
      async update(_t: string, _id: string, d: any) { return d; },
      async softDelete() {},
      async hardDelete() {},
      async query() { return []; },
      async getDbMode() { return 'supabase' as const; },
      async setDbMode() {},
    };
    setInventoryDataService(partialRemoteService);

    await useInventoryStore.getState().loadInventory({ forceRemote: true });
    await useInventoryStore.getState().loadStock();

    const state = useInventoryStore.getState();
    expect(state.products).toHaveLength(5351);
    expect(state.stockFlatMap.get('0000__Bodega Principal')).toBe(98);
    expect(state.stock['Bodega Principal']?.['0000']).toBe(98);
    expect(state.stock['Bodega Principal']?.['#125478']).toBe(100);
  }, 25000);

  it('6. useDataBootstrapper hidrata turnoActivo de useCashStore al arranque', async () => {
    cashService.setTenantId('tenant-03');
    const opened = cashService.abrirTurno('caja-1', 'user-josase-01', 150000);
    expect(opened.error).toBeNull();
    useCashStore.setState({ turnoActivo: null });

    const Harness: React.FC = () => {
      useDataBootstrapper();
      return React.createElement('div', { 'data-testid': 'bootstrapper-ok' }, 'ok');
    };

    render(React.createElement(Harness));
    await waitFor(() => {
      expect(useCashStore.getState().turnoActivo?.estado).toBe('ABIERTO');
    });
  }, 25000);

  it('7. Scripts seed rechazan split-brain de proyecto Supabase y completan dry-run en gmvdrbtnogxafamdjzat', async () => {
    expect(() =>
      validateSupabaseUrlAndKeyPair(
        'https://scuhyfvnnkuivruiaxqx.supabase.co',
        makeJwtWithRef('gmvdrbtnogxafamdjzat')
      )
    ).toThrow(/Split-brain/i);

    expect(() =>
      validateSupabaseUrlAndKeyPair(
        'https://gmvdrbtnogxafamdjzat.supabase.co',
        makeJwtWithRef('gmvdrbtnogxafamdjzat')
      )
    ).not.toThrow();

    const dryRes = await seedFerreteriaJosaseE2E({ dryRun: true });
    expect(dryRes.ok).toBe(true);
    expect(dryRes.curatedCount).toBe(FERRETERIA_JOSASE_E2E_BATCH.length);
  });

  it('8. Flujo real de venta (confirmarVentaUnificada) en modo pruebas tenant-03 vende sin afectar stock', async () => {
    await ferreteriaJosaseService.applyToStores();
    cashService.setTenantId('tenant-03');
    const openRes = cashService.abrirTurno('caja-1', 'user-josase-01', 100000);
    expect(openRes.error).toBeNull();
    useCashStore.getState().syncTurnoFromService(openRes.data!);

    const item = useInventoryStore.getState().products.find((p) => p.sku === '0000')!;
    expect(item.precio_venta_pos).toBeGreaterThan(0);

    const qty = 2;
    const total = item.precio_venta_pos * qty;

    const saleRes = await saleLifecycleService.confirmarVentaUnificada({
      tenantId: 'tenant-03',
      canal: 'POS_DIRECTO',
      bodegaId: 'Bodega Principal',
      vendedorId: 'user-josase-01',
      vendedorNombre: 'DIEGO IVAN DIAZ ANAYA',
      cajeroId: 'user-josase-01',
      cajeroNombre: 'DIEGO IVAN DIAZ ANAYA',
      clienteId: 'cli-josase-901475457',
      clienteNombre: 'MFL INGENIEROS',
      items: [
        {
          productoId: item.id,
          sku: item.sku,
          nombre: item.nombre,
          cantidad: qty,
          unidadMedida: 'und',
          precioUnitario: item.precio_venta_pos,
          subtotal: total,
        },
      ],
      subtotal: total,
      descuentoGlobal: 0,
      totalFinal: total,
      pagos: [{ metodo: 'EFECTIVO', monto: total }],
      idempotencyKey: `e2e-m1-sale-${Date.now()}`,
    });

    expect(saleRes.ok).toBe(true);
    expect(saleRes.stockDescontado).toBe(false);
    const invAfter = useInventoryStore.getState();
    expect(invAfter.stockFlatMap.get('0000__Bodega Principal')).toBe(100);
    expect(invAfter.stock['bodega-josase-01']?.['0000']).toBe(100);
  }, 25000);
});
