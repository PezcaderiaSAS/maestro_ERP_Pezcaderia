import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import Swal from 'sweetalert2';

import itemsJosaseRaw from '../data/items_ferreteria_josase.json';
import { useInventoryStore } from '../store/useInventoryStore';
import { useMovementStore } from '../store/useMovementStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useEmployeeStore, getActivePosSellers } from '../store/useEmployeeStore';
import { useMultiVendorPosStore } from '../stores/useMultiVendorPosStore';
import { useCashStore } from '../store/useCashStore';
import { useOrderStore } from '../store/useOrderStore';
import { seedBasicStock, DEFAULT_TEST_STOCK, DEFAULT_MIN_STOCK } from '../services/stockSeedService';
import { getNetAvailableStock } from '../services/stockAvailabilityService';
import { prefacturaService, PrefacturaService } from '../services/prefacturaService';
import { saleLifecycleService } from '../services/saleLifecycleService';
import { ferreteriaJosaseService } from '../services/ferreteriaJosaseService';
import { registrarMovimientoKardex } from '../services/inventoryService';
import * as supabaseMod from '../lib/supabase';
import {
  dispatchOutboxTransactionToSupabase,
  isFatalOutboxError,
} from '../workers/syncWorkerService';
import { cashService } from '../services/cashService';
import {
  cashFlowService,
  calcularFlujoCajaTurno,
  calcularDiferenciaArqueo,
  getCajaMovimientosTurno,
} from '../services/cashFlowService';
import { buildAllProductsStockMap } from '../views/pos/posWarehouseStock.utils';
import { SellerAccordionSelector } from '../views/pos/components/SellerAccordionSelector';
import { POSMultivendorView } from '../views/pos/components/POSMultivendorView';
import { RegisterCashOutflowModal } from '../views/cash/components/RegisterCashOutflowModal';
import { CashFlowPanel } from '../views/cash/components/CashFlowPanel';
import ArqueoCajaModal from '../views/cash/components/ArqueoCajaModal';
import CashFlowView from '../views/cash/CashFlowView';
import { KardexTable } from '../views/inventory/components/KardexTable';

function resetAllStoresForProbe(tenantId = 'tenant-03', razonSocial = 'FERRETERÍA JOSASE S.A.S.') {
  localStorage.clear();
  sessionStorage.clear();
  prefacturaService.limpiarEstadoPruebas();
  useInventoryStore.getState().reset();
  useMovementStore.setState({ movimientos: [] });
  useOrderStore.setState({ ventas: [], quotations: [] });
  useMultiVendorPosStore.getState().reset();
  useCashStore.getState().reset();
  cashService.setTenantId(tenantId);
  useWarehouseStore.setState({
    bodegas: [
      { id: 'bodega-josase-01', nombre: 'Bodega Principal', tipo: 'PRINCIPAL', activa: true } as any,
      { id: 'bodega-02', nombre: 'Bodega Sucursal Norte', tipo: 'SECUNDARIA', activa: true } as any,
    ],
    activaId: 'bodega-josase-01',
  });
  useAuthStore.setState({
    status: 'authenticated',
    activeTenant: {
      id: tenantId,
      nombre: razonSocial,
      razonSocial,
      rubro: tenantId === 'tenant-03' ? 'FERRETERIA' : 'PESCADERIA',
    } as any,
    currentUser: {
      id: 'usr-admin-01',
      nombre: 'Admin Prueba',
      rol: 'admin',
      email: 'admin@test.co',
    } as any,
  });
  useAppStore.setState({
    userRole: 'admin',
    currentUser: {
      empleadoId: 'usr-admin-01',
      nombre: 'Admin Prueba',
      identificacion: '123',
      cargo: 'ADMINISTRADOR',
      rol: 'admin',
      turnoIniciadoAt: new Date().toISOString(),
    } as any,
  });
}

describe('Gate 2 Challenger Probes — R1-R4 Empirical Verification', () => {
  beforeEach(() => {
    cleanup();
    resetAllStoresForProbe();
  });

  // =========================================================================
  // PROBE 1: Scale & O(k) Performance + Keying (id vs sku) & Warehouse Isolation
  // =========================================================================
  describe('1. Scale (5,351+ Josase items), O(k) Surgical Updates & Warehouse/Key Isolation', () => {
    it('1.1 seeds 100% of Josase items (5,351+) quickly, preserves idempotency, and runs surgical O(k) faster than full rebuild', async () => {
      const josaseItems = (itemsJosaseRaw as any[]).map((it) => ({
        ...it,
        activo: it.activo !== false,
        control_inventario: it.control_inventario !== false,
      }));
      expect(josaseItems.length).toBeGreaterThanOrEqual(5351);

      useInventoryStore.setState({
        products: josaseItems as any,
        productsCatalog: josaseItems as any,
        stock: {},
        stockReserved: {},
      });

      const t0 = performance.now();
      const firstRun = await seedBasicStock({ tenantId: 'tenant-03', forceLocalOnly: true });
      const firstDurationMs = performance.now() - t0;

      expect(firstRun.ok).toBe(true);
      expect(firstRun.seededCount).toBe(firstRun.totalProducts);
      expect(firstRun.seededCount).toBeGreaterThanOrEqual(5351);
      expect(firstRun.defaultTestStock).toBe(DEFAULT_TEST_STOCK);
      expect(firstRun.minStock).toBe(DEFAULT_MIN_STOCK);
      // Should complete well under 3000ms even in JSDOM with 5,351+ items
      expect(firstDurationMs).toBeLessThan(3000);

      // Verify idempotent re-run creates 0 duplicates and preserves modified stock
      const sampleSku = josaseItems[0].sku || josaseItems[0].id;
      const sampleSku2 = josaseItems[1].sku || josaseItems[1].id;
      useInventoryStore.getState().applySurgicalStockUpdate([
        { sku: sampleSku, deltaActual: -10, bodegaKey: 'Bodega Principal' },
      ]);
      const movCountBefore = useMovementStore.getState().movimientos.length;

      const t1 = performance.now();
      const secondRun = await seedBasicStock({ tenantId: 'tenant-03', forceLocalOnly: true });
      const secondDurationMs = performance.now() - t1;

      expect(secondRun.ok).toBe(true);
      expect(secondRun.seededCount).toBe(0);
      expect(secondRun.skippedCount).toBe(firstRun.totalProducts);
      expect(useMovementStore.getState().movimientos.length).toBe(movCountBefore);
      expect(useInventoryStore.getState().stock['Bodega Principal'][sampleSku]).toBe(40);
      expect(secondDurationMs).toBeLessThan(1500);

      // Compare surgical update timing vs full buildAllProductsStockMap rebuild
      const bodegas = useWarehouseStore.getState().bodegas;
      const tRebuildStart = performance.now();
      for (let i = 0; i < 5; i++) {
        buildAllProductsStockMap(josaseItems as any, useInventoryStore.getState().stock, bodegas);
      }
      const rebuildAvgMs = (performance.now() - tRebuildStart) / 5;

      const tSurgicalStart = performance.now();
      for (let i = 0; i < 5; i++) {
        useInventoryStore.getState().applySurgicalStockUpdate([
          { sku: sampleSku2, deltaReserved: 1, bodegaKey: 'Bodega Principal' },
        ]);
      }
      const surgicalAvgMs = (performance.now() - tSurgicalStart) / 5;

      console.info(
        `[PROBE-SCALE] items=${josaseItems.length}, seed1=${firstDurationMs.toFixed(1)}ms, seed2=${secondDurationMs.toFixed(1)}ms, rebuildAvg=${rebuildAvgMs.toFixed(2)}ms, surgicalAvg=${surgicalAvgMs.toFixed(2)}ms`
      );
      expect(surgicalAvgMs).toBeLessThan(rebuildAvgMs + 50);
    });

    it('1.2 PROBE BUG: getNetAvailableStock when stock is keyed by sku (50) and stockReserved has sku: 0 + id: 45', () => {
      // Scenario: seedBasicStock sets stock['Bodega Principal'][sku] = 50 and stockReserved['Bodega Principal'][sku] = 0.
      // Then an external reservation or legacy caller records a hold under product.id (when id !== sku).
      const stock = { 'Bodega Principal': { 'SKU-X': 50 } };
      const stockReserved = { 'Bodega Principal': { 'SKU-X': 0, 'prod-uuid-x': 45 } };
      const net = getNetAvailableStock(
        stock,
        stockReserved,
        { id: 'prod-uuid-x', sku: 'SKU-X' },
        'bodega-josase-01',
        useWarehouseStore.getState().bodegas
      );
      // Expected: 50 - 45 = 5. Let's check actual behavior!
      expect(net).toBe(5);
    });

    it('1.3 PROBE: No double-counting across bodega-02 vs bodega-josase-01 when stock is keyed by id vs sku', () => {
      const stock = {
        'bodega-josase-01': { 'SKU-1': 50, 'ID-1': 50 },
        'bodega-02': { 'ID-1': 20 },
      };
      const reserved = {
        'bodega-josase-01': { 'SKU-1': 10 },
        'bodega-02': { 'ID-1': 5 },
      };
      const bodegas = useWarehouseStore.getState().bodegas;

      const netPrimary = getNetAvailableStock(
        stock,
        reserved,
        { id: 'ID-1', sku: 'SKU-1' },
        'bodega-josase-01',
        bodegas
      );
      const netSecondary = getNetAvailableStock(
        stock,
        reserved,
        { id: 'ID-1', sku: 'SKU-1' },
        'bodega-02',
        bodegas
      );

      expect(netPrimary).toBe(40); // Must NOT double-count SKU-1 + ID-1 (100 - 10)
      expect(netSecondary).toBe(15); // 20 - 5 in bodega-02, isolated from primary
    });

    it('1.4 PROBE BUG: POSMultivendorView active warehouse bodega-02 with 0 stock must NOT show stock from bodega-josase-01', () => {
      const product = {
        id: 'prod-1',
        sku: 'SKU-1',
        nombre: 'Taladro Industrial',
        categoria: 'Herramientas',
        unidadMedida: 'und',
        precio_compra: 50000,
        precio_venta_pos: 100000,
        precio_venta_restaurante: 100000,
        precio_venta_mayorista: 90000,
        buffer_seguridad: 5,
        activo: true,
        control_inventario: true,
      } as any;

      useWarehouseStore.setState({
        bodegas: [
          { id: 'bodega-josase-01', nombre: 'Bodega Principal', tipo: 'PRINCIPAL', activa: true } as any,
          { id: 'bodega-02', nombre: 'Bodega Sucursal Norte', tipo: 'SECUNDARIA', activa: true } as any,
        ],
        activaId: 'bodega-02',
      });

      useInventoryStore.setState({
        products: [product],
        stock: {
          'Bodega Principal': { 'SKU-1': 50 },
          // bodega-02 has NO entry (0 stock)!
        },
        stockReserved: {},
      });

      const { flatStockMap, breakdownMap } = buildAllProductsStockMap(
        [product],
        useInventoryStore.getState().stock,
        useWarehouseStore.getState().bodegas
      );

      render(
        <POSMultivendorView
          products={[product]}
          stockMap={flatStockMap}
          warehouseStockMap={breakdownMap}
          cartItems={[]}
          onAddToCart={vi.fn()}
          onUpdateQuantity={vi.fn()}
          onRemoveItem={vi.fn()}
          onClearCart={vi.fn()}
          subtotal={0}
          total={0}
          onEmitirComanda={vi.fn()}
          selectedVendorId="user-josase-01"
          onSelectVendor={vi.fn()}
          vendedores={[{ id: 'user-josase-01', nombre: 'Diego Díaz', corto: 'Diego Díaz' }]}
          onOpenClientModal={vi.fn()}
        />
      );

      // Since activaId is 'bodega-02' and bodega-02 has 0 stock, badge MUST say "Agotado", NOT "50 und"!
      expect(screen.queryByTestId('badge-agotado-SKU-1')).toBeInTheDocument();
    });
  });

  // =========================================================================
  // PROBE 2: Concurrency, Atomicity & Idempotency
  // =========================================================================
  describe('2. Concurrency, Rollback Atomicity & Repeated-SKU Checks', () => {
    it('2.1 Multi-item comanda rollback: item 1 has plenty of stock, item 2 insufficient -> item 1 stock_reservado is NOT partially mutated', async () => {
      const p1 = {
        id: 'p1',
        sku: 'SKU-A',
        nombre: 'Martillo',
        categoria: 'Herramientas',
        precio_compra: 10000,
        precio_venta_pos: 20000,
        precio_venta_restaurante: 20000,
        precio_venta_mayorista: 18000,
        buffer_seguridad: 5,
        activo: true,
        control_inventario: true,
      } as any;
      const p2 = {
        id: 'p2',
        sku: 'SKU-B',
        nombre: 'Destornillador',
        categoria: 'Herramientas',
        precio_compra: 5000,
        precio_venta_pos: 10000,
        precio_venta_restaurante: 10000,
        precio_venta_mayorista: 9000,
        buffer_seguridad: 5,
        activo: true,
        control_inventario: true,
      } as any;

      useInventoryStore.setState({
        products: [p1, p2],
        stock: { 'Bodega Principal': { 'SKU-A': 50, 'SKU-B': 50 } },
        stockReserved: { 'Bodega Principal': { 'SKU-A': 0, 'SKU-B': 45 } },
      });

      const res = await prefacturaService.emitirPrefactura({
        tenantId: 'tenant-03',
        vendedorId: 'user-josase-02',
        vendedorNombre: 'Luis Banquez',
        terminalId: 'TERM-01',
        items: [
          {
            productoId: 'p1',
            sku: 'SKU-A',
            nombre: 'Martillo',
            cantidad: 15,
            precioLista: 20000,
            precioFinal: 20000,
            descuentoPct: 0,
            subtotal: 300000,
          },
          {
            productoId: 'p2',
            sku: 'SKU-B',
            nombre: 'Destornillador',
            cantidad: 10, // only 5 left (50 - 45 = 5)
            precioLista: 10000,
            precioFinal: 10000,
            descuentoPct: 0,
            subtotal: 100000,
          },
        ],
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Stock disponible insuficiente (5 uds)');
      // CRITICAL: item 1 reservation must remain 0 (all-or-nothing rollback)
      expect(useInventoryStore.getState().stockReserved['Bodega Principal']['SKU-A']).toBe(0);
      expect(useInventoryStore.getState().stockReserved['Bodega Principal']['SKU-B']).toBe(45);
    });

    it('2.2 Repeated SKU across two cart lines in emitirPrefactura (30 + 25 > 50) blocks atomically', async () => {
      const p1 = {
        id: 'p1',
        sku: 'SKU-DUP',
        nombre: 'Cemento',
        categoria: 'Construcción',
        precio_compra: 20000,
        precio_venta_pos: 32000,
        precio_venta_restaurante: 32000,
        precio_venta_mayorista: 30000,
        buffer_seguridad: 5,
        activo: true,
        control_inventario: true,
      } as any;
      useInventoryStore.setState({
        products: [p1],
        stock: { 'Bodega Principal': { 'SKU-DUP': 50 } },
        stockReserved: { 'Bodega Principal': { 'SKU-DUP': 0 } },
      });

      const res = await prefacturaService.emitirPrefactura({
        tenantId: 'tenant-03',
        vendedorId: 'user-josase-01',
        vendedorNombre: 'Diego Díaz',
        terminalId: 'TERM-01',
        items: [
          {
            productoId: 'p1',
            sku: 'SKU-DUP',
            nombre: 'Cemento',
            cantidad: 30,
            precioLista: 32000,
            precioFinal: 32000,
            descuentoPct: 0,
            subtotal: 960000,
          },
          {
            productoId: 'p1',
            sku: 'SKU-DUP',
            nombre: 'Cemento',
            cantidad: 25,
            precioLista: 32000,
            precioFinal: 32000,
            descuentoPct: 0,
            subtotal: 800000,
          },
        ],
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Stock disponible insuficiente (50 uds)');
      expect(useInventoryStore.getState().stockReserved['Bodega Principal']['SKU-DUP']).toBe(0);
    });

    it('2.3 PROBE BUG: Repeated SKU across two lines in saleLifecycleService.confirmarVentaUnificada (30 + 25 > 50)', async () => {
      const p1 = {
        id: 'p1',
        sku: 'SKU-DUP-DIRECT',
        nombre: 'Varilla',
        categoria: 'Construcción',
        precio_compra: 10000,
        precio_venta_pos: 20000,
        precio_venta_restaurante: 20000,
        precio_venta_mayorista: 19000,
        buffer_seguridad: 5,
        activo: true,
        control_inventario: true,
      } as any;
      useInventoryStore.setState({
        products: [p1],
        stock: { 'Bodega Principal': { 'SKU-DUP-DIRECT': 50 } },
        stockReserved: { 'Bodega Principal': { 'SKU-DUP-DIRECT': 0 } },
      });

      const res = await saleLifecycleService.confirmarVentaUnificada({
        idempotencyKey: 'probe-dup-direct-1',
        tenantId: 'tenant-03',
        origen: 'POS_DIRECTO',
        bodegaId: 'bodega-josase-01',
        bodegaNombre: 'Bodega Principal',
        vendedorId: 'user-josase-01',
        vendedorNombre: 'Diego Díaz',
        cajeroId: 'usr-admin-01',
        items: [
          {
            productoId: 'p1',
            sku: 'SKU-DUP-DIRECT',
            nombre: 'Varilla',
            cantidad: 30,
            precioLista: 20000,
            precioFinal: 20000,
            subtotal: 600000,
          },
          {
            productoId: 'p1',
            sku: 'SKU-DUP-DIRECT',
            nombre: 'Varilla',
            cantidad: 25,
            precioLista: 20000,
            precioFinal: 20000,
            subtotal: 500000,
          },
        ],
        subtotal: 1100000,
        descuentoTotal: 0,
        totalFinal: 1100000,
        pagos: [{ metodoPago: 'EFECTIVO', monto: 1100000 }],
        isMockMode: true,
      });

      // Aggregate requested is 55 > 50 available: MUST fail with STOCK_INSUFICIENTE!
      expect(res.ok).toBe(false);
      expect(res.codigoError).toBe('STOCK_INSUFICIENTE');
    });

    it('2.4 Double-checkout, cancel-after-checkout, and double-cancel idempotency guards', async () => {
      const p1 = {
        id: 'p1',
        sku: 'SKU-CHK',
        nombre: 'Llave Mixta',
        categoria: 'Herramientas',
        precio_compra: 10000,
        precio_venta_pos: 25000,
        precio_venta_restaurante: 25000,
        precio_venta_mayorista: 22000,
        buffer_seguridad: 5,
        activo: true,
        control_inventario: true,
      } as any;
      useInventoryStore.setState({
        products: [p1],
        stock: { 'Bodega Principal': { 'SKU-CHK': 50 } },
        stockReserved: { 'Bodega Principal': { 'SKU-CHK': 0 } },
      });

      const emit = await prefacturaService.emitirPrefactura({
        tenantId: 'tenant-03',
        vendedorId: 'user-josase-01',
        vendedorNombre: 'Diego Díaz',
        terminalId: 'TERM-01',
        items: [
          {
            productoId: 'p1',
            sku: 'SKU-CHK',
            nombre: 'Llave Mixta',
            cantidad: 10,
            precioLista: 25000,
            precioFinal: 25000,
            descuentoPct: 0,
            subtotal: 250000,
          },
        ],
      });
      expect(emit.ok).toBe(true);
      const prefId = emit.prefactura!.id;

      // First checkout -> FACTURADA
      const cobro1 = await prefacturaService.registrarCobroEnCaja({
        tenantId: 'tenant-03',
        prefacturaId: prefId,
        cajeroId: 'cajero-1',
        turnoId: 'turno-1',
        montoTotal: 250000,
        pagos: [{ metodoPago: 'EFECTIVO', monto: 250000 }],
      });
      expect(cobro1.ok).toBe(true);
      expect(cobro1.prefactura?.estado).toBe('FACTURADA');
      expect(useInventoryStore.getState().stock['Bodega Principal']['SKU-CHK']).toBe(40);
      expect(useInventoryStore.getState().stockReserved['Bodega Principal']['SKU-CHK']).toBe(0);

      // Second checkout -> blocked
      const cobro2 = await prefacturaService.registrarCobroEnCaja({
        tenantId: 'tenant-03',
        prefacturaId: prefId,
        cajeroId: 'cajero-1',
        turnoId: 'turno-1',
        montoTotal: 250000,
        pagos: [{ metodoPago: 'EFECTIVO', monto: 250000 }],
      });
      expect(cobro2.ok).toBe(false);

      // Cancel after checkout -> blocked
      const cancelAfterCheckout = await prefacturaService.cancelarPrefactura({
        tenantId: 'tenant-03',
        prefacturaId: prefId,
        supervisorId: 'admin-1',
        motivo: 'Intento post factura',
      });
      expect(cancelAfterCheckout.ok).toBe(false);

      // Emit second comanda and cancel it twice -> second cancel should reject idempotently
      const emit2 = await prefacturaService.emitirPrefactura({
        tenantId: 'tenant-03',
        vendedorId: 'user-josase-01',
        vendedorNombre: 'Diego Díaz',
        terminalId: 'TERM-01',
        items: [
          {
            productoId: 'p1',
            sku: 'SKU-CHK',
            nombre: 'Llave Mixta',
            cantidad: 5,
            precioLista: 25000,
            precioFinal: 25000,
            descuentoPct: 0,
            subtotal: 125000,
          },
        ],
      });
      expect(emit2.ok).toBe(true);

      const cancel1 = await prefacturaService.cancelarPrefactura({
        tenantId: 'tenant-03',
        prefacturaId: emit2.prefactura!.id,
        supervisorId: 'admin-1',
        motivo: 'Anulación válida',
      });
      expect(cancel1.ok).toBe(true);
      expect(cancel1.prefactura?.estado).toBe('ANULADA');

      const cancel2 = await prefacturaService.cancelarPrefactura({
        tenantId: 'tenant-03',
        prefacturaId: emit2.prefactura!.id,
        supervisorId: 'admin-1',
        motivo: 'Doble anulación',
      });
      expect(cancel2.ok).toBe(false);
    });
  });

  // =========================================================================
  // PROBE 3: Seller Accordion, Accents Filter, Rapid Switching & Keyboard Shortcuts
  // =========================================================================
  describe('3. Seller Accordion, Accents Filter & Keyboard Shortcut Edge Cases', () => {
    it('3.1 Quick filter > 6 sellers matches accents (Díaz matching diaz) & closes cleanly on Escape without triggering parent Escape handler', () => {
      useEmployeeStore.setState({
        empleados: [
          { id: 'emp-extra-1', tenantId: 'tenant-03', nombre: 'CARLOS PEREZ', rolAcceso: 'VENDEDOR', cargo: 'Vendedor', estado: 'ACTIVO' } as any,
          { id: 'emp-extra-2', tenantId: 'tenant-03', nombre: 'MARIA JIMENEZ', rolAcceso: 'VENDEDOR', cargo: 'Asesor', estado: 'ACTIVO' } as any,
        ],
      });
      const sellers = getActivePosSellers(useEmployeeStore.getState().empleados, 'tenant-03', 'FERRETERÍA JOSASE S.A.S.');
      expect(sellers.length).toBe(7);

      const parentEscapeSpy = vi.fn();
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') parentEscapeSpy();
      });

      const onSelectSeller = vi.fn();
      render(
        <SellerAccordionSelector
          sellers={sellers}
          selectedSellerId="user-josase-01"
          onSelectSeller={onSelectSeller}
        />
      );

      fireEvent.click(screen.getByTestId('seller-accordion-trigger'));
      const searchInput = screen.getByTestId('seller-accordion-search');
      expect(searchInput).toBeInTheDocument();

      fireEvent.change(searchInput, { target: { value: 'diaz' } });
      expect(screen.getByTestId('btn-vendedor-user-josase-01')).toBeInTheDocument();
      expect(screen.queryByTestId('btn-vendedor-user-josase-02')).not.toBeInTheDocument();

      // Escape dispatched inside document must close accordion AND NOT bubble to parentEscapeSpy
      fireEvent.keyDown(searchInput, { key: 'Escape' });
      expect(screen.queryByTestId('seller-accordion-panel')).not.toBeInTheDocument();
      expect(parentEscapeSpy).not.toHaveBeenCalled();
    });

    it('3.2 Rapid seller switching in useMultiVendorPosStore preserves independent carts per seller', () => {
      const store = useMultiVendorPosStore.getState();
      store.setVendedorActivo({ id: 'user-josase-01', nombre: 'Diego Díaz', rol: 'VENDEDOR' });
      store.agregarItem({
        productoId: 'p1',
        sku: 'SKU-1',
        nombre: 'Item 1',
        cantidad: 2,
        precioLista: 10000,
        precioFinal: 10000,
        descuentoPct: 0,
        subtotal: 20000,
      });

      store.setVendedorActivo({ id: 'user-josase-02', nombre: 'Luis Banquez', rol: 'VENDEDOR' });
      expect(useMultiVendorPosStore.getState().cartItems).toHaveLength(0);
      store.agregarItem({
        productoId: 'p2',
        sku: 'SKU-2',
        nombre: 'Item 2',
        cantidad: 3,
        precioLista: 5000,
        precioFinal: 5000,
        descuentoPct: 0,
        subtotal: 15000,
      });

      // Rapid back-and-forth switching
      store.setVendedorActivo({ id: 'user-josase-03', nombre: 'Santiago Pallares', rol: 'VENDEDOR' });
      store.setVendedorActivo({ id: 'user-josase-01', nombre: 'Diego Díaz', rol: 'VENDEDOR' });
      expect(useMultiVendorPosStore.getState().cartItems).toHaveLength(1);
      expect(useMultiVendorPosStore.getState().cartItems[0].sku).toBe('SKU-1');

      store.setVendedorActivo({ id: 'user-josase-02', nombre: 'Luis Banquez', rol: 'VENDEDOR' });
      expect(useMultiVendorPosStore.getState().cartItems).toHaveLength(1);
      expect(useMultiVendorPosStore.getState().cartItems[0].sku).toBe('SKU-2');

      // Clearing seller 2 cart leaves seller 1 cart intact
      store.limpiarCart();
      expect(useMultiVendorPosStore.getState().cartItems).toHaveLength(0);
      store.setVendedorActivo({ id: 'user-josase-01', nombre: 'Diego Díaz', rol: 'VENDEDOR' });
      expect(useMultiVendorPosStore.getState().cartItems).toHaveLength(1);
    });

    it('3.3 POSMultivendorView preserves F2, F4, F6, F8, F9, Meta+K shortcuts and Escape does not clear cart', () => {
      const product = {
        id: 'p1',
        sku: 'SKU-1',
        nombre: 'Tubo PVC',
        categoria: 'Tubería',
        unidadMedida: 'und',
        precio_compra: 10000,
        precio_venta_pos: 20000,
        buffer_seguridad: 5,
        activo: true,
        control_inventario: true,
      } as any;

      const onEmitirComanda = vi.fn();
      const onCobrarCaja = vi.fn();
      const onToggleModoCajero = vi.fn();
      const onClearCart = vi.fn();

      render(
        <POSMultivendorView
          products={[product]}
          stockMap={{ 'SKU-1': 50, p1: 50 }}
          cartItems={[{ product, cantidad: 2, precioOverride: 20000 }]}
          onAddToCart={vi.fn()}
          onUpdateQuantity={vi.fn()}
          onRemoveItem={vi.fn()}
          onClearCart={onClearCart}
          subtotal={40000}
          total={40000}
          onEmitirComanda={onEmitirComanda}
          onCobrarCaja={onCobrarCaja}
          selectedVendorId="user-josase-01"
          onSelectVendor={vi.fn()}
          vendedores={[{ id: 'user-josase-01', nombre: 'Diego Díaz', corto: 'Diego Díaz' }]}
          onOpenClientModal={vi.fn()}
          onToggleModoCajero={onToggleModoCajero}
        />
      );

      // F8 focuses search input
      fireEvent.keyDown(window, { key: 'F8' });
      expect(document.activeElement).toBe(screen.getByTestId('pos-light-product-search-input'));

      // F4 opens discount popover
      fireEvent.keyDown(window, { key: 'F4' });
      expect(screen.getByTestId('pos-discount-popover')).toBeInTheDocument();

      // Escape closes discount popover without clearing cart
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId('pos-discount-popover')).not.toBeInTheDocument();
      expect(onClearCart).not.toHaveBeenCalled();

      // F6 emits comanda
      fireEvent.keyDown(window, { key: 'F6' });
      expect(onEmitirComanda).toHaveBeenCalledTimes(1);

      // F2 triggers checkout
      fireEvent.keyDown(window, { key: 'F2' });
      expect(onCobrarCaja).toHaveBeenCalledTimes(1);

      // F9 and Cmd+K toggle mode
      fireEvent.keyDown(window, { key: 'F9' });
      fireEvent.keyDown(window, { key: 'k', metaKey: true });
      expect(onToggleModoCajero).toHaveBeenCalledTimes(2);
    });
  });

  // =========================================================================
  // PROBE 4: Cash Flow, Double-Counting, Voiding & Overdraft Edge Cases
  // =========================================================================
  describe('4. Cash Flow Ledger, Double-Counting, Voiding & Overdraft Edge Cases', () => {
    it('4.1 Legacy cashService.MovimientoCaja + caja_movimientos reconcile without double counting and exclude INGRESO_BASE from totalIngresos', async () => {
      cashService.setTenantId('tenant-03');
      cashService.guardarCaja({ id: 'CAJA-TEST', bodegaId: '1', nombre: 'Caja Unica', tipo: 'MENOR', activa: true });
      const opened = cashService.abrirTurno('CAJA-TEST', 'cajero-1', 100000);
      expect(opened.data).toBeTruthy();
      const turno = opened.data!;

      // Legacy sale inflow ($50.000 EFECTIVO + $30.000 TRANSFERENCIA)
      cashService.registrarMovimiento(turno.id, 'CAJA-TEST', 'INGRESO_VENTA', 'EFECTIVO', 50000, 'Venta POS 001', 'vta-1', 'cajero-1');
      cashService.registrarMovimiento(turno.id, 'CAJA-TEST', 'INGRESO_VENTA', 'TRANSFERENCIA', 30000, 'Venta POS 002', 'vta-2', 'cajero-1');

      // New caja_movimientos outflow ($25.000 EFECTIVO + $15.000 TRANSFERENCIA)
      const efOut = await cashFlowService.registrarCajaMovimiento({
        tenantId: 'tenant-03',
        sesionCajaId: turno.id,
        naturaleza: 'EGRESO',
        tipoMovimiento: 'GASTO_OPERATIVO',
        medioPago: 'EFECTIVO',
        monto: 25000,
        categoriaGasto: '5235 - Fletes, Transporte y Acarreos',
        concepto: 'Flete proveedor local',
        usuarioRegistroId: 'cajero-1',
        forceLocalOnly: true,
      });
      expect(efOut.ok).toBe(true);

      const trOut = await cashFlowService.registrarCajaMovimiento({
        tenantId: 'tenant-03',
        sesionCajaId: turno.id,
        naturaleza: 'EGRESO',
        tipoMovimiento: 'GASTO_OPERATIVO',
        medioPago: 'TRANSFERENCIA',
        monto: 15000,
        categoriaGasto: '5135 - Servicios Públicos y Telecomunicaciones',
        concepto: 'Pago internet sucursal',
        usuarioRegistroId: 'cajero-1',
        forceLocalOnly: true,
      });
      expect(trOut.ok).toBe(true);

      const movs = getCajaMovimientosTurno('tenant-03', turno.id);
      const resumen = calcularFlujoCajaTurno(turno.baseInicial, movs);

      // INGRESO_BASE (100k) excluded from totalIngresos (50k + 30k = 80k)
      expect(resumen.baseInicial).toBe(100000);
      expect(resumen.ingresosEfectivo).toBe(50000);
      expect(resumen.totalIngresos).toBe(80000);
      expect(resumen.egresosEfectivo).toBe(25000);
      expect(resumen.egresosNoEfectivo).toBe(15000);
      expect(resumen.totalGastosYSalidas).toBe(40000);
      // Efectivo teorico = 100k + 50k - 25k = 125k (transfer 15k does NOT reduce cash drawer)
      expect(resumen.efectivoTeoricoEnCaja).toBe(125000);
      // Flujo neto = 80k - 40k = 40k
      expect(resumen.flujoNetoTurno).toBe(40000);
      // Physical count 120k -> difference = -5000
      expect(calcularDiferenciaArqueo(120000, resumen.efectivoTeoricoEnCaja)).toBe(-5000);
      // Also check legacy turno.totalEfectivo matches 125k (no double counting)
      expect(cashService.getTurnoPorId(turno.id)?.totalEfectivo).toBe(125000);
    });

    it('4.2 Non-ADMIN void rejected, ADMIN void succeeds, double-void rejected idempotently', async () => {
      cashService.setTenantId('tenant-03');
      cashService.guardarCaja({ id: 'CAJA-VOID', bodegaId: '1', nombre: 'Caja Void', tipo: 'MENOR', activa: true });
      const turno = cashService.abrirTurno('CAJA-VOID', 'cajero-1', 100000).data!;

      const reg = await cashFlowService.registrarCajaMovimiento({
        tenantId: 'tenant-03',
        sesionCajaId: turno.id,
        naturaleza: 'EGRESO',
        tipoMovimiento: 'RETIRO_EFECTIVO',
        medioPago: 'EFECTIVO',
        monto: 25000,
        categoriaGasto: '1105 - Retiro / Traslado de Efectivo',
        concepto: 'Retiro parcial de prueba',
        usuarioRegistroId: 'cajero-1',
        forceLocalOnly: true,
      });
      expect(reg.ok).toBe(true);
      const movId = reg.movimiento!.id;
      expect(cashService.getTurnoPorId(turno.id)?.totalEfectivo).toBe(75000);

      // Non-admin rejection
      const nonAdminVoid = await cashFlowService.anularCajaMovimiento({
        tenantId: 'tenant-03',
        movimientoId: movId,
        actorId: 'cajero-1',
        actorRol: 'cajero',
        motivo: 'Error digitación',
        forceLocalOnly: true,
      });
      expect(nonAdminVoid.ok).toBe(false);

      // Admin void with short reason rejected
      const shortMotivo = await cashFlowService.anularCajaMovimiento({
        tenantId: 'tenant-03',
        movimientoId: movId,
        actorId: 'admin-1',
        actorRol: 'ADMIN',
        motivo: 'ok',
        forceLocalOnly: true,
      });
      expect(shortMotivo.ok).toBe(false);

      // Admin void succeeds and restores balance to 100,000
      const adminVoid = await cashFlowService.anularCajaMovimiento({
        tenantId: 'tenant-03',
        movimientoId: movId,
        actorId: 'admin-1',
        actorRol: 'ADMIN',
        motivo: 'Registro duplicado',
        forceLocalOnly: true,
      });
      expect(adminVoid.ok).toBe(true);
      expect(adminVoid.movimiento?.estado).toBe('ANULADO');
      expect(adminVoid.resumen?.efectivoTeoricoEnCaja).toBe(100000);
      expect(adminVoid.resumen?.totalGastosYSalidas).toBe(0);
      expect(cashService.getTurnoPorId(turno.id)?.totalEfectivo).toBe(100000);

      // Double-void rejected idempotently without double-reversing balance!
      const doubleVoid = await cashFlowService.anularCajaMovimiento({
        tenantId: 'tenant-03',
        movimientoId: movId,
        actorId: 'admin-1',
        actorRol: 'ADMIN',
        motivo: 'Segundo intento',
        forceLocalOnly: true,
      });
      expect(doubleVoid.ok).toBe(false);
      expect(cashService.getTurnoPorId(turno.id)?.totalEfectivo).toBe(100000);
    });

    it('4.3 EFECTIVO overdraft warning allows continuing by default vs blockCashOverdraft: true rejects', async () => {
      cashService.setTenantId('tenant-03');
      cashService.guardarCaja({ id: 'CAJA-OVD', bodegaId: '1', nombre: 'Caja Overdraft', tipo: 'MENOR', activa: true });
      const turno = cashService.abrirTurno('CAJA-OVD', 'cajero-1', 20000).data!;

      // Default: overdraft > 20,000 emits warning and allows continuing
      const warnRes = await cashFlowService.registrarCajaMovimiento({
        tenantId: 'tenant-03',
        sesionCajaId: turno.id,
        naturaleza: 'EGRESO',
        tipoMovimiento: 'GASTO_OPERATIVO',
        medioPago: 'EFECTIVO',
        monto: 30000,
        categoriaGasto: '5195 - Diversos / Insumos Operativos',
        concepto: 'Compra urgente superando caja',
        usuarioRegistroId: 'cajero-1',
        forceLocalOnly: true,
      });
      expect(warnRes.ok).toBe(true);
      expect(warnRes.overdraftWarning).toBeTruthy();
      expect(warnRes.resumen?.efectivoTeoricoEnCaja).toBe(-10000);

      // Explicit blockCashOverdraftOverride: true blocks
      const blockRes = await cashFlowService.registrarCajaMovimiento({
        tenantId: 'tenant-03',
        sesionCajaId: turno.id,
        naturaleza: 'EGRESO',
        tipoMovimiento: 'GASTO_OPERATIVO',
        medioPago: 'EFECTIVO',
        monto: 5000,
        categoriaGasto: '5195 - Diversos / Insumos Operativos',
        concepto: 'Otro gasto bloqueado',
        usuarioRegistroId: 'cajero-1',
        blockCashOverdraftOverride: true,
        forceLocalOnly: true,
      });
      expect(blockRes.ok).toBe(false);
      expect(blockRes.error).toContain('Sobregiro en efectivo bloqueado');

      // UI Modal checks: warning vs blocked state
      const { rerender } = render(
        <RegisterCashOutflowModal
          isOpen={true}
          onClose={vi.fn()}
          turnoActivo={turno}
          tenantId="tenant-03"
          efectivoTeoricoActual={10000}
          blockCashOverdraft={false}
        />
      );
      fireEvent.change(screen.getByTestId('outflow-monto'), { target: { value: '25000' } });
      expect(screen.getByTestId('outflow-overdraft-warning')).toBeInTheDocument();
      expect(screen.getByTestId('btn-submit-cash-outflow')).not.toBeDisabled();

      rerender(
        <RegisterCashOutflowModal
          isOpen={true}
          onClose={vi.fn()}
          turnoActivo={turno}
          tenantId="tenant-03"
          efectivoTeoricoActual={10000}
          blockCashOverdraft={true}
        />
      );
      expect(screen.getByTestId('outflow-overdraft-blocked')).toBeInTheDocument();
      expect(screen.getByTestId('btn-submit-cash-outflow')).toBeDisabled();
    });

    it('4.4 CashFlowPanel hides Anular button for non-ADMIN and renders it for ADMIN', () => {
      const mov = {
        id: 'mov-1',
        tenantId: 'tenant-03',
        sesionCajaId: 's-1',
        naturaleza: 'EGRESO' as const,
        tipoMovimiento: 'GASTO_OPERATIVO' as const,
        medioPago: 'EFECTIVO' as const,
        monto: 25000,
        categoriaGasto: '5235 - Fletes',
        concepto: 'Pago flete',
        usuarioRegistroId: 'u1',
        estado: 'ACTIVO' as const,
        createdAt: new Date().toISOString(),
      };

      const { rerender } = render(
        <CashFlowPanel
          turnoActivo={{ id: 's-1', baseInicial: 100000, estado: 'ABIERTO' } as any}
          movimientos={[mov]}
          userRole="cajero"
        />
      );
      expect(screen.queryByTestId('btn-anular-mov-mov-1')).not.toBeInTheDocument();

      rerender(
        <CashFlowPanel
          turnoActivo={{ id: 's-1', baseInicial: 100000, estado: 'ABIERTO' } as any}
          movimientos={[mov]}
          userRole="admin"
        />
      );
      expect(screen.getByTestId('btn-anular-mov-mov-1')).toBeInTheDocument();
    });

    it('4.5 PROBE BUG: ArqueoCajaModal in blind mode (cajero) with discrepancy fails to close shift because justification is hidden & empty', async () => {
      cashService.setTenantId('tenant-03');
      cashService.guardarCaja({ id: 'CAJA-BLIND', bodegaId: '1', nombre: 'Caja Blind', tipo: 'MENOR', activa: true });
      const turno = cashService.abrirTurno('CAJA-BLIND', 'cajero-1', 100000).data!;
      await cashFlowService.registrarCajaMovimiento({
        tenantId: 'tenant-03',
        sesionCajaId: turno.id,
        naturaleza: 'EGRESO',
        tipoMovimiento: 'GASTO_OPERATIVO',
        medioPago: 'EFECTIVO',
        monto: 25000,
        categoriaGasto: '5235 - Fletes, Transporte y Acarreos',
        concepto: 'Gasto efectivo blind probe',
        usuarioRegistroId: 'cajero-1',
        forceLocalOnly: true,
      });

      const refreshed = cashService.getTurnoPorId(turno.id)!;
      const swalSpy = vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: true } as any);
      const onSuccess = vi.fn();

      useAppStore.setState({ userRole: 'cajero' });
      useAuthStore.setState({
        currentUser: { id: 'cajero-1', nombre: 'Cajero', rol: 'cajero', email: 'c@test.co' } as any,
      });

      render(
        <ArqueoCajaModal
          turnoActivo={refreshed}
          usuarioId="cajero-1"
          onClose={vi.fn()}
          onSuccess={onSuccess}
        />
      );

      // Step 1 -> Step 2 -> Step 3 (with 0 counted vs 75,000 expected = -75,000 diff)
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));
      expect(screen.getByTestId('banner-arqueo-ciego-info')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('btn-confirmar-arqueo'));
      await waitFor(() => {
        expect(swalSpy).toHaveBeenCalled();
      });

      // Blind cashier shift closure should succeed (recording discrepancy for supervision audit) instead of failing!
      expect(onSuccess).toHaveBeenCalled();
      swalSpy.mockRestore();
    });

    it('4.6 CashFlowView persistent bar when !turnoActivo + PROBE BUG F9 collision inside preventas_kanban', () => {
      render(<CashFlowView />);

      // Persistent bar visible even when closed
      const outflowBtn = screen.getByTestId('btn-registrar-gasto-salida');
      expect(outflowBtn).toBeInTheDocument();
      expect(outflowBtn).toBeDisabled();
      expect(outflowBtn).toHaveAttribute('title', 'Abre un turno de caja para registrar movimientos');
      expect(screen.getByTestId('tab-caja-flujo')).toBeInTheDocument();

      // Switch to preventas_kanban tab and press F9 to quick-charge a comanda:
      // CashFlowView's global F9 handler should NOT switch back to 'flujo' while CashierKanbanView handles F9!
      fireEvent.click(screen.getByTestId('tab-caja-kanban'));
      expect(screen.getByTestId('caja-kanban-container')).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'F9' });
      expect(screen.queryByTestId('caja-kanban-container')).toBeInTheDocument();
    });
  });

  // =========================================================================
  // PROBE 5: Kardex Entrance Sign, Josase Stock Preservation & SQL Migration Contracts
  // =========================================================================
  describe('5. Kardex Entrance Sign, Josase Preservation & SQL Migration Invariants', () => {
    it('5.1 ferreteriaJosaseService.applyToStores preserves seeded 50 stock and Kardex counts CARGA_INICIAL_PRUEBAS as entrance', async () => {
      const josaseSample = (itemsJosaseRaw as any[]).slice(0, 10);
      useInventoryStore.setState({
        products: josaseSample,
        productsCatalog: josaseSample,
        stock: {},
        stockReserved: {},
      });

      const seedRes = await seedBasicStock({ tenantId: 'tenant-03', forceLocalOnly: true });
      expect(seedRes.ok).toBe(true);
      expect(seedRes.seededCount).toBe(10);

      // Now call applyToStores -> MUST preserve 50 stock instead of overwriting with 100
      const applyRes = await ferreteriaJosaseService.applyToStores('bodega-josase-01');
      expect(applyRes.aborted).toBeFalsy();
      const firstSku = josaseSample[0].sku || josaseSample[0].id;
      expect(useInventoryStore.getState().stock['Bodega Principal'][firstSku]).toBe(50);

      // Verify Kardex entrance vs exit counting for CARGA_INICIAL_PRUEBAS & SALIDA_VENTA_POS
      registrarMovimientoKardex({
        tenantId: 'tenant-03',
        fecha: new Date().toISOString(),
        producto_id: josaseSample[0].id,
        sku: firstSku,
        nombre_producto: josaseSample[0].nombre,
        tipo_movimiento: 'SALIDA_VENTA_POS',
        cantidad_kg: 15,
        costo_unitario: 1000,
        costo_total: 15000,
        documento_referencia: 'FAC-TEST-001',
        usuario_responsable: 'cajero-1',
        bodega_id: 'bodega-josase-01',
        bodega_nombre: 'Bodega Principal',
      });

      render(<KardexTable initialSku={firstSku} />);
      // Should render both CARGA_INICIAL_PRUEBAS (entrada) and SALIDA_VENTA_POS (salida)
      expect(screen.getAllByText(/CARGA INICIAL PRUEBAS/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/SALIDA VENTA POS/i).length).toBeGreaterThanOrEqual(1);
    });

    it('5.2 SQL migration enforces auth.uid(), user_belongs_to_tenant, REVOKE/GRANT, FOR UPDATE, FACTURADA, and zero DELETE on caja_movimientos', () => {
      const sqlPath = path.resolve(
        process.cwd(),
        'supabase/migrations/20261211120000_pos_multivendor_stock_reservas_caja_movimientos.sql'
      );
      const sql = fs.readFileSync(sqlPath, 'utf8');

      expect(sql).toContain('DROP CONSTRAINT IF EXISTS pos_prefacturas_vendedor_id_fkey');
      expect(sql).toContain('chk_stock_bodegas_cantidad_nonneg');
      expect(sql).toContain('chk_stock_bodegas_reservado_nonneg');
      expect(sql).toContain('public.seed_basic_stock');
      expect(sql).toContain('public.rpc_emitir_comanda_pos');
      expect(sql).toContain('public.rpc_cobrar_comanda_pos');
      expect(sql).toContain('public.rpc_anular_comanda_pos');
      expect(sql).toContain('public.rpc_despachar_prefactura');
      expect(sql).toContain('public.rpc_registrar_caja_movimiento');
      expect(sql).toContain('public.rpc_anular_caja_movimiento');
      expect(sql).toContain('public.user_belongs_to_tenant');
      expect(sql).toContain('public.user_is_tenant_admin');
      expect(sql).toContain('FOR UPDATE');
      expect(sql).toContain('REVOKE ALL ON FUNCTION');
      expect(sql).toContain('TO authenticated');
      expect(sql).not.toMatch(/CREATE POLICY\s+\S+\s+ON\s+public\.caja_movimientos[\s\S]*FOR\s+DELETE/i);
      expect(sql).toContain('v_turno_found');
      expect(sql).toContain('v_pos_session_found');
    });

    it('5.3 prefacturaService RPC rejection rolls back local stockReserved and deletes local prefactura', async () => {
      const p1 = {
        id: 'p-rpc-1',
        sku: 'SKU-RPC',
        nombre: 'Producto RPC Rollback',
        categoria: 'Herramientas',
        precio_compra: 5000,
        precio_venta_pos: 12000,
        buffer_seguridad: 5,
        activo: true,
        control_inventario: true,
      } as any;
      useInventoryStore.setState({
        products: [p1],
        stock: { 'Bodega Principal': { 'SKU-RPC': 50 } },
        stockReserved: { 'Bodega Principal': { 'SKU-RPC': 0 } },
      });

      const rpcMock = vi.fn().mockResolvedValue({
        data: {
          ok: false,
          codigoError: 'STOCK_INSUFICIENTE',
          error: 'Stock disponible insuficiente (0 uds)',
        },
        error: null,
      });

      const sbSpy = vi.spyOn(supabaseMod, 'getSupabaseClient').mockReturnValue({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: { session: { user: { id: '11111111-1111-4111-8111-111111111111' } } },
          }),
        },
        rpc: rpcMock,
      } as any);

      const nonMockSvc = new PrefacturaService({ isMockMode: false });
      const res = await nonMockSvc.emitirPrefactura({
        tenantId: 'tenant-03',
        vendedorId: 'user-josase-01',
        vendedorNombre: 'Diego Díaz',
        terminalId: 'TERM-01',
        items: [
          {
            productoId: 'p-rpc-1',
            sku: 'SKU-RPC',
            nombre: 'Producto RPC Rollback',
            cantidad: 10,
            precioLista: 12000,
            precioFinal: 12000,
            descuentoPct: 0,
            subtotal: 120000,
          },
        ],
      });

      sbSpy.mockRestore();

      expect(rpcMock).toHaveBeenCalledWith('rpc_emitir_comanda_pos', expect.any(Object));
      expect(res.ok).toBe(false);
      expect(res.error).toContain('Stock disponible insuficiente');
      // Local reservation and prefactura must be rolled back completely
      expect(useInventoryStore.getState().stockReserved['Bodega Principal']['SKU-RPC']).toBe(0);
      expect(nonMockSvc.obtenerPrefacturasPorTenant('tenant-03')).toHaveLength(0);
    });

    it('5.4 syncWorkerService dispatches EMITIR_PREVENTA_MULTIVENDEDOR & COBRAR_PREVENTA_CAJA_UNICA cleanly and classifies fatal 422/check errors', async () => {
      expect(isFatalOutboxError({ status: 422, message: 'Unprocessable' })).toBe(true);
      expect(isFatalOutboxError({ code: '23514', message: 'violates check constraint' })).toBe(true);
      expect(isFatalOutboxError({ status: 503, message: 'Network timeout' })).toBe(false);

      const upsertMock = vi.fn().mockResolvedValue({ error: null });
      const insertMock = vi.fn().mockResolvedValue({ error: null });
      const rpcMock = vi.fn().mockResolvedValue({
        data: { ok: true, estado: 'FACTURADA' },
        error: null,
      });

      const sbSpy = vi.spyOn(supabaseMod, 'getSupabaseClient').mockReturnValue({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: { session: { user: { id: '11111111-1111-4111-8111-111111111111' } } },
          }),
        },
        from: vi.fn((table: string) => {
          if (table === 'pos_prefacturas') return { upsert: upsertMock };
          if (table === 'pos_items_prefactura') return { insert: insertMock };
          return {};
        }),
        rpc: rpcMock,
      } as any);

      await dispatchOutboxTransactionToSupabase({
        id: 'tx-1',
        idempotencyKey: 'idemp-1',
        tenantId: 'tenant-03',
        tipoOperacion: 'EMITIR_PREVENTA_MULTIVENDEDOR',
        entidadId: 'pref-outbox-1',
        versionEntidad: 1,
        estado: 'PENDIENTE',
        intentos: 0,
        createdAt: new Date().toISOString(),
        payload: {
          id: 'pref-outbox-1',
          codigoPreventa: 'PRE-2026-01099',
          vendedorId: 'user-josase-01',
          vendedorNombre: 'Diego Díaz',
          total: 50000,
          items: [{ productoId: 'p1', sku: 'SKU-1', nombre: 'Item', cantidad: 1, precioLista: 50000, precioFinal: 50000, subtotal: 50000 }],
        },
      } as any);

      expect(upsertMock).toHaveBeenCalled();
      expect(insertMock).toHaveBeenCalled();

      const cobroRes = await dispatchOutboxTransactionToSupabase({
        id: 'tx-2',
        idempotencyKey: 'idemp-2',
        tenantId: 'tenant-03',
        tipoOperacion: 'COBRAR_PREVENTA_CAJA_UNICA',
        entidadId: 'pref-outbox-1',
        versionEntidad: 1,
        estado: 'PENDIENTE',
        intentos: 0,
        createdAt: new Date().toISOString(),
        payload: {
          prefacturaId: 'pref-outbox-1',
          cajeroId: 'cajero-1',
          facturaId: 'FAC-2026-0001',
          bodegaId: 'bodega-josase-01',
        },
      } as any);

      sbSpy.mockRestore();

      expect(rpcMock).toHaveBeenCalledWith('rpc_cobrar_comanda_pos', expect.objectContaining({ p_factura_id: 'FAC-2026-0001' }));
      expect(cobroRes.estado).toBe('FACTURADA');
    });
  });
});
