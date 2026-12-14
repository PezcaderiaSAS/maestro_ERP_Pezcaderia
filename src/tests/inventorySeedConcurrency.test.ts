import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  seedBasicStock,
  DEFAULT_TEST_STOCK,
  DEFAULT_MIN_STOCK,
  SEED_MOVEMENT_REASON,
} from '../services/stockSeedService';
import {
  getNetAvailableStock,
  validateStockAvailability,
} from '../services/stockAvailabilityService';
import { registrarMovimientoKardex } from '../services/inventoryService';
import { prefacturaService } from '../services/prefacturaService';
import { saleLifecycleService } from '../services/saleLifecycleService';
import { ferreteriaJosaseService } from '../services/ferreteriaJosaseService';
import { useInventoryStore, type Producto } from '../store/useInventoryStore';
import { useMovementStore } from '../store/useMovementStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { useAuthStore } from '../store/useAuthStore';
import { useOrderStore } from '../store/useOrderStore';
import { useCashStore } from '../store/useCashStore';
import { cashService } from '../services/cashService';
import {
  useOutboxSyncStore,
  normalizePreventaLocalEstado,
} from '../stores/useOutboxSyncStore';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import * as localDb from '../services/localDb';
import type { KardexMovement } from '../types/erp.types';
import josaseItemsRaw from '../data/items_ferreteria_josase.json';

const TENANT_JOSASE_ID = 'tenant-03';
const TENANT_JOSASE = {
  id: TENANT_JOSASE_ID,
  nombre: 'Ferretería Josase',
  razonSocial: 'FERRETERÍA JOSASE S.A.S.',
  nit: '900111222-3',
  rubro: 'ferreteria',
  plan: 'ENTERPRISE',
  activo: true,
};

function makeTestProduct(idx: number, overrides: Partial<Producto> = {}): Producto {
  const id = overrides.id || `prod-test-${idx}`;
  const sku = overrides.sku || `SKU-TEST-${idx}`;
  return {
    id,
    sku,
    nombre: overrides.nombre || `Producto Prueba ${idx}`,
    categoria: overrides.categoria || 'Ferretería General',
    unidadMedida: overrides.unidadMedida || 'und',
    precio_compra: overrides.precio_compra ?? 10000,
    buffer_seguridad: overrides.buffer_seguridad ?? 0,
    precio_venta_pos: overrides.precio_venta_pos ?? 18000,
    precio_venta_restaurante: overrides.precio_venta_restaurante ?? 18000,
    precio_venta_mayorista: overrides.precio_venta_mayorista ?? 16000,
    activo: overrides.activo ?? true,
    control_inventario: overrides.control_inventario ?? true,
    ...overrides,
  };
}

describe('TAREA 02 — Stock Básico Idempotente (5,351+ ítems), Reservas Multivendedor y Cobro en Caja Única', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    useAuthStore.setState({
      status: 'authenticated',
      activeTenant: TENANT_JOSASE as any,
      currentUser: {
        id: 'cajero-josase-01',
        nombre: 'Cajero Principal Josase',
        email: 'caja@josase.co',
        rol: 'cajero',
        tenantId: TENANT_JOSASE_ID,
      } as any,
    });

    useWarehouseStore.setState({
      bodegas: [
        {
          id: 'bodega-josase-01',
          nombre: 'Bodega Principal',
          tipo: 'PRINCIPAL',
          activa: true,
        } as any,
      ],
      activaId: 'bodega-josase-01',
    });

    useInventoryStore.getState().reset();
    useMovementStore.setState({ movimientos: [] });
    useOrderStore.setState({ ventas: [] });
    useCashierKanbanStore.getState().reset();
    useOutboxSyncStore.getState().reset();
    cashService.setTenantId(TENANT_JOSASE_ID);
    useCashStore.getState().reset();
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('1. Seed Idempotente sobre Catálogo Real Josase (5,351+ productos)', () => {
    it('siembra stock=50 (min=5) en 100% de los productos activos de Josase, registra CARGA_INICIAL_PRUEBAS y es estrictamente idempotente', async () => {
      const realItems = (josaseItemsRaw as any[]).map((it, idx) => ({
        ...makeTestProduct(idx, {
          id: String(it.id || it.sku || `josase-${idx}`),
          sku: String(it.sku || it.id || `JOSASE-${idx}`),
          nombre: String(it.nombre || `Item ${idx}`),
          precio_compra: Number(it.precio_compra ?? 5000) || 5000,
          precio_venta_pos: Number(it.precio_venta_pos ?? 12000) || 12000,
          activo: it.activo !== false,
          control_inventario: it.control_inventario !== false,
          buffer_seguridad: 0,
        }),
      }));

      const activeTracked = realItems.filter(
        (p) => p.activo !== false && p.control_inventario !== false
      );
      expect(activeTracked.length).toBeGreaterThanOrEqual(5351);

      useInventoryStore.setState({
        products: realItems,
        stock: {},
        stockReserved: {},
      });

      const firstRun = await seedBasicStock({
        tenantId: TENANT_JOSASE_ID,
        forceLocalOnly: true,
      });

      expect(firstRun.ok).toBe(true);
      expect(firstRun.defaultTestStock).toBe(DEFAULT_TEST_STOCK);
      expect(firstRun.minStock).toBe(DEFAULT_MIN_STOCK);
      expect(firstRun.totalProducts).toBe(activeTracked.length);
      expect(firstRun.seededCount).toBe(activeTracked.length);
      expect(firstRun.skippedCount).toBe(0);

      const invAfter = useInventoryStore.getState();
      const bodegas = useWarehouseStore.getState().bodegas;

      // Verificar 100% de ítems activos con stock_disponible === 50 y buffer_seguridad === 5
      for (let i = 0; i < activeTracked.length; i++) {
        const prod = activeTracked[i];
        const disponible = getNetAvailableStock(
          invAfter.stock,
          invAfter.stockReserved,
          prod,
          'bodega-josase-01',
          bodegas
        );
        expect(disponible).toBe(50);
      }
      expect(invAfter.products.every((p) => p.activo === false || p.control_inventario === false || p.buffer_seguridad === 5)).toBe(true);

      // Verificar movimiento CARGA_INICIAL_PRUEBAS en useMovementStore y kardex_movements
      const movs = useMovementStore.getState().movimientos;
      expect(movs.length).toBe(activeTracked.length);
      expect(movs[0].tipo).toBe('CARGA_INICIAL_PRUEBAS');
      expect(movs[0].notas).toBe(SEED_MOVEMENT_REASON);

      const kardexRows = localDb.loadForTenant<KardexMovement[]>(
        'kardex_movements',
        TENANT_JOSASE_ID,
        []
      );
      expect(kardexRows.length).toBe(activeTracked.length);
      expect(kardexRows[0].tipo_movimiento).toBe('CARGA_INICIAL_PRUEBAS');
      expect(kardexRows[0].notas).toBe(SEED_MOVEMENT_REASON);

      // Modificar manualmente 1 producto a stock 88 > 0 para verificar no-sobrescritura en re-ejecución
      const sampleSku = activeTracked[0].sku;
      invAfter.applySurgicalStockUpdate([
        {
          sku: sampleSku,
          bodegaKey: 'bodega-josase-01',
          absoluteActual: 88,
        },
      ]);

      // Re-ejecución idempotente: 0 nuevos seeds, 0 duplicados, preserva stock_actual > 0
      const secondRun = await seedBasicStock({
        tenantId: TENANT_JOSASE_ID,
        forceLocalOnly: true,
      });

      expect(secondRun.ok).toBe(true);
      expect(secondRun.seededCount).toBe(0);
      expect(secondRun.skippedCount).toBe(activeTracked.length);
      expect(useMovementStore.getState().movimientos.length).toBe(activeTracked.length);

      const stockSampleAfterSecond = getNetAvailableStock(
        useInventoryStore.getState().stock,
        useInventoryStore.getState().stockReserved,
        activeTracked[0],
        'bodega-josase-01',
        bodegas
      );
      expect(stockSampleAfterSecond).toBe(88);
    });

    it('trata CARGA_INICIAL_PRUEBAS como entrada (+) en registrarMovimientoKardex y preserva stock existente en ferreteriaJosaseService.applyToStores', async () => {
      const kRes = registrarMovimientoKardex({
        tenantId: TENANT_JOSASE_ID,
        producto_id: 'prod-kardex-1',
        sku: 'KDX-001',
        nombre_producto: 'Cemento Gris 50kg',
        tipo_movimiento: 'CARGA_INICIAL_PRUEBAS',
        cantidad_kg: 50,
        costo_unitario: 25000,
        costo_total: 1250000,
        documento_referencia: 'SEED-tenant-03',
        usuario_responsable: 'system_seed',
        bodega_id: 'bodega-josase-01',
        bodega_nombre: 'Bodega Principal',
        notas: SEED_MOVEMENT_REASON,
      });

      expect(kRes.data).not.toBeNull();
      expect(kRes.data?.saldo_cantidad_kg).toBe(50);

      // Simular stock ya existente en 50 antes de llamar applyToStores
      const sampleProd = makeTestProduct(1, { id: '0000', sku: '0000' });
      useInventoryStore.setState({
        products: [sampleProd],
        stock: { 'Bodega Principal': { '0000': 50 } },
        stockReserved: {},
      });
      localDb.saveForTenant('stock', TENANT_JOSASE_ID, { 'Bodega Principal': { '0000': 50 } });

      const applyRes = await ferreteriaJosaseService.applyToStores('bodega-josase-01');
      expect(applyRes.aborted).not.toBe(true);

      const preserved = getNetAvailableStock(
        useInventoryStore.getState().stock,
        useInventoryStore.getState().stockReserved,
        '0000',
        'Bodega Principal',
        useWarehouseStore.getState().bodegas
      );
      expect(preserved).toBe(50);
    });
  });

  describe('2. Máquina de Estados & Concurrencia Multivendedor (A=45, B=10 -> bloqueado, Cobro -> 5/0, Anulación -> 50/0)', () => {
    it('ejecuta el ciclo completo de reserva, bloqueo concurrente, cobro en Caja Única y anulación sin borrado físico', async () => {
      const product = makeTestProduct(101, {
        id: 'prod-conc-101',
        sku: 'CONC-101',
        nombre: 'Manguera Riego 1/2 x 50m',
        precio_compra: 40000,
        precio_venta_pos: 65000,
      });

      useInventoryStore.setState({
        products: [product],
        stock: {},
        stockReserved: {},
      });

      await seedBasicStock({
        tenantId: TENANT_JOSASE_ID,
        forceLocalOnly: true,
      });

      const bodegas = useWarehouseStore.getState().bodegas;
      expect(
        getNetAvailableStock(
          useInventoryStore.getState().stock,
          useInventoryStore.getState().stockReserved,
          product,
          'bodega-josase-01',
          bodegas
        )
      ).toBe(50);

      // Paso B: Vendedor A (Diego Díaz) emite comanda por 45 uds
      const resA = await prefacturaService.emitirPrefactura(
        {
          tenantId: TENANT_JOSASE_ID,
          vendedorId: 'user-josase-01',
          vendedorNombre: 'DIEGO IVAN DIAZ ANAYA',
          vendedorCodigo: 'user-josase-01',
          terminalId: 'TERM-01',
          items: [
            {
              productoId: product.id,
              sku: product.sku,
              nombre: product.nombre,
              cantidad: 45,
              precioLista: product.precio_venta_pos,
              precioFinal: product.precio_venta_pos,
              descuentoPct: 0,
            },
          ],
        },
        undefined,
        { bodegaId: 'bodega-josase-01', bodegaNombre: 'Bodega Principal' }
      );

      expect(resA.ok).toBe(true);
      expect(resA.prefactura?.estado).toBe('PENDIENTE_COBRO');

      // Verificar disponibilidad = 5 tanto consultando por object (id + sku) como por id o sku directo
      const invMid = useInventoryStore.getState();
      expect(
        getNetAvailableStock(invMid.stock, invMid.stockReserved, product, 'bodega-josase-01', bodegas)
      ).toBe(5);
      expect(
        getNetAvailableStock(invMid.stock, invMid.stockReserved, product.sku, 'bodega-josase-01', bodegas)
      ).toBe(5);

      // Paso A: Validación previa para Vendedor B solicitando 10 uds -> bloqueado con mensaje exacto
      const checkB = validateStockAvailability(
        invMid.stock,
        invMid.stockReserved,
        product,
        10,
        'bodega-josase-01',
        bodegas
      );
      expect(checkB.ok).toBe(false);
      expect(checkB.disponible).toBe(5);
      expect(checkB.error).toBe('Stock disponible insuficiente (5 uds)');

      // Paso B (concurrencia): Vendedor B intenta emitir comanda por 10 uds -> bloqueado atómicamente
      const resB = await prefacturaService.emitirPrefactura(
        {
          tenantId: TENANT_JOSASE_ID,
          vendedorId: 'user-josase-02',
          vendedorNombre: 'LUIS EDUARDO BANQUEZ MEJIA',
          vendedorCodigo: 'user-josase-02',
          terminalId: 'TERM-02',
          items: [
            {
              productoId: product.id,
              sku: product.sku,
              nombre: product.nombre,
              cantidad: 10,
              precioLista: product.precio_venta_pos,
              precioFinal: product.precio_venta_pos,
              descuentoPct: 0,
            },
          ],
        },
        undefined,
        { bodegaId: 'bodega-josase-01', bodegaNombre: 'Bodega Principal' }
      );

      expect(resB.ok).toBe(false);
      expect(resB.error).toBe('Stock disponible insuficiente (5 uds)');
      // stock_reservado permanece intacto en 45
      expect(
        getNetAvailableStock(
          useInventoryStore.getState().stock,
          useInventoryStore.getState().stockReserved,
          product,
          'bodega-josase-01',
          bodegas
        )
      ).toBe(5);

      // Paso C: Cobro en Caja Única de la comanda de Vendedor A (45 uds)
      const turnoRes = cashService.abrirTurno('CAJA-1', 'cajero-josase-01', 100000);
      const turnoId = turnoRes.data!.id;
      useCashStore.getState().syncTurnoFromService(turnoRes.data!, TENANT_JOSASE_ID);

      const saleRes = await saleLifecycleService.confirmarVentaUnificada({
        idempotencyKey: `cobro-${resA.prefactura!.id}`,
        tenantId: TENANT_JOSASE_ID,
        origen: 'CAJA_KANBAN',
        bodegaId: 'bodega-josase-01',
        bodegaNombre: 'Bodega Principal',
        cajaId: 'CAJA-1',
        turnoId,
        terminalId: 'CAJA-CENTRAL',
        vendedorId: 'user-josase-01',
        vendedorNombre: 'DIEGO IVAN DIAZ ANAYA',
        cajeroId: 'cajero-josase-01',
        cajeroNombre: 'Cajero Principal Josase',
        prefacturaId: resA.prefactura!.id,
        items: [
          {
            productoId: product.id,
            sku: product.sku,
            nombre: product.nombre,
            cantidad: 45,
            unidad: 'und',
            precioUnitario: product.precio_venta_pos,
            descuentoPct: 0,
            subtotal: 45 * product.precio_venta_pos,
          },
        ],
        subtotal: 45 * product.precio_venta_pos,
        descuentoTotal: 0,
        totalFinal: 45 * product.precio_venta_pos,
        pagos: [{ metodoPago: 'EFECTIVO', monto: 45 * product.precio_venta_pos }],
        isMockMode: true,
      });

      expect(saleRes.ok).toBe(true);
      expect(saleRes.stockDescontado).toBe(true);
      expect(saleRes.kardexRegistrado).toBe(true);

      // stock_actual baja a 5, stock_reservado vuelve a 0
      const invPostCobro = useInventoryStore.getState();
      const stockActualBucket = Object.values(invPostCobro.stock).find(
        (b) => b && Object.prototype.hasOwnProperty.call(b, product.sku)
      );
      const reservedBucket = Object.values(invPostCobro.stockReserved).find(
        (b) => b && Object.prototype.hasOwnProperty.call(b, product.sku)
      );
      expect(stockActualBucket?.[product.sku]).toBe(5);
      expect(reservedBucket?.[product.sku] ?? 0).toBe(0);
      expect(
        getNetAvailableStock(
          invPostCobro.stock,
          invPostCobro.stockReserved,
          product,
          'bodega-josase-01',
          bodegas
        )
      ).toBe(5);

      // Comanda transiciona a FACTURADA (compatible con stores)
      const prefPostCobro = prefacturaService.buscarPorCodigo(TENANT_JOSASE_ID, resA.prefactura!.id);
      expect(prefPostCobro?.estado).toBe('FACTURADA');
      expect(prefPostCobro?.hardHoldActivo).toBe(false);
      expect(normalizePreventaLocalEstado('FACTURADA')).toBe('FACTURADA');

      // Movimiento SALIDA_VENTA_POS reflejado en Kardex y useMovementStore (Bodegas & WMS)
      const movsPostCobro = useMovementStore.getState().movimientos;
      expect(
        movsPostCobro.some((m) => m.tipo === 'SALIDA_VENTA_POS' && m.sku === product.sku && m.cantidad === 45)
      ).toBe(true);
      const kardexPostCobro = localDb.loadForTenant<KardexMovement[]>(
        'kardex_movements',
        TENANT_JOSASE_ID,
        []
      );
      expect(
        kardexPostCobro.some(
          (k) => k.tipo_movimiento === 'SALIDA_VENTA_POS' && k.sku === product.sku && k.cantidad_kg === 45
        )
      ).toBe(true);

      // Paso D: Emisión y Cancelación libera stock_reservado sin borrado físico
      const resC = await prefacturaService.emitirPrefactura(
        {
          tenantId: TENANT_JOSASE_ID,
          vendedorId: 'user-josase-03',
          vendedorNombre: 'DAVID SANTIAGO PALLARES',
          vendedorCodigo: 'user-josase-03',
          terminalId: 'TERM-03',
          items: [
            {
              productoId: product.id,
              sku: product.sku,
              nombre: product.nombre,
              cantidad: 3,
              precioLista: product.precio_venta_pos,
              precioFinal: product.precio_venta_pos,
              descuentoPct: 0,
            },
          ],
        },
        undefined,
        { bodegaId: 'bodega-josase-01', bodegaNombre: 'Bodega Principal' }
      );
      expect(resC.ok).toBe(true);
      expect(
        getNetAvailableStock(
          useInventoryStore.getState().stock,
          useInventoryStore.getState().stockReserved,
          product,
          'bodega-josase-01',
          bodegas
        )
      ).toBe(2);

      const cancelRes = await prefacturaService.cancelarPrefactura({
        tenantId: TENANT_JOSASE_ID,
        prefacturaId: resC.prefactura!.id,
        supervisorId: 'admin-01',
        motivo: 'Cliente desistió de la compra',
      });
      expect(cancelRes.ok).toBe(true);
      expect(cancelRes.prefactura?.estado).toBe('ANULADA');
      expect(
        getNetAvailableStock(
          useInventoryStore.getState().stock,
          useInventoryStore.getState().stockReserved,
          product,
          'bodega-josase-01',
          bodegas
        )
      ).toBe(5);
      // Nunca se ejecuta DELETE: el registro ANULADA permanece auditable
      const persistedList = prefacturaService.obtenerPrefacturasPorTenant(TENANT_JOSASE_ID);
      expect(persistedList.some((p) => p.id === resC.prefactura!.id && p.estado === 'ANULADA')).toBe(true);
    });
  });

  describe('3. Rendimiento de Actualización Quirúrgica O(k) sobre 5,351+ ítems', () => {
    it('applySurgicalStockUpdate muta únicamente los SKUs afectados sin tocar el resto del catálogo', async () => {
      const bulkProducts = Array.from({ length: 5370 }, (_, idx) =>
        makeTestProduct(idx + 1, { id: `id-${idx + 1}`, sku: `SKU-${idx + 1}` })
      );
      useInventoryStore.setState({ products: bulkProducts, stock: {}, stockReserved: {} });
      await seedBasicStock({ tenantId: TENANT_JOSASE_ID, forceLocalOnly: true });

      const prevBatch = useInventoryStore.getState().stockMutationBatch;
      const t0 = performance.now();
      useInventoryStore.getState().applySurgicalStockUpdate([
        { sku: 'SKU-42', productoId: 'id-42', bodegaKey: 'bodega-josase-01', deltaReserved: 12 },
      ]);
      const elapsedMs = performance.now() - t0;

      const after = useInventoryStore.getState();
      expect(after.stockMutationBatch).toBe(prevBatch + 1);
      expect(after.lastUpdatedSkus).toEqual(['SKU-42', 'id-42']);
      expect(elapsedMs).toBeLessThan(200);

      const bodegas = useWarehouseStore.getState().bodegas;
      expect(
        getNetAvailableStock(after.stock, after.stockReserved, 'SKU-42', 'bodega-josase-01', bodegas)
      ).toBe(38);
      expect(
        getNetAvailableStock(after.stock, after.stockReserved, 'SKU-5370', 'bodega-josase-01', bodegas)
      ).toBe(50);
    });
  });
});
