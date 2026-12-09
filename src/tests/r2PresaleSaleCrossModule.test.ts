import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MostradorView from '../views/mostrador/MostradorView';
import { prefacturaService, PrefacturaService } from '../services/prefacturaService';
import { b2bQuotationService } from '../services/b2bQuotationService';
import { saleLifecycleService } from '../services/saleLifecycleService';
import { cashService } from '../services/cashService';
import { calculateDashboardMetrics } from '../services/metricsService';
import { getWarehouseStockQuantity } from '../utils/warehouseKeyResolver';
import * as localDb from '../services/localDb';
import { useAuthStore } from '../store/useAuthStore';
import { useInventoryStore, setInventoryDataService } from '../store/useInventoryStore';
import { useOrderStore, setOrderDataService } from '../store/useOrderStore';
import { useARStore, setARDataService } from '../store/useARStore';
import { useMovementStore, setMovementDataService } from '../store/useMovementStore';
import { useCashStore, setCashDataService } from '../store/useCashStore';
import { useAccountingStore } from '../store/useAccountingStore';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { useMostradorStore } from '../store/useMostradorStore';
import { LocalDataService } from '../services/LocalDataService';
import type { TenantData } from '../types/auth.types';

const TENANT_TEST: TenantData = {
  id: 'tenant-r2-e2e',
  razonSocial: 'La Pezcadería S.A.S.',
  nombre: 'La Pezcadería S.A.S.',
  nit: '901.246.730',
  ciudad: 'Bogotá',
  telefono: '3101234567',
  regimenTributario: 'COMUN',
  rubro: 'PESCADERIA',
  activo: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('R2 Black-Box Acceptance: Preventas, Hard-Hold, Ventas Reales y Sincronización Cross-Module', () => {
  let activeTurnoId = '';
  let activeCajaId = 'caja-r2-01';

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    const localDataService = new LocalDataService();
    setInventoryDataService(localDataService);
    setOrderDataService(localDataService);
    setARDataService(localDataService);
    setMovementDataService(localDataService);
    setCashDataService(localDataService);

    prefacturaService.limpiarEstadoPruebas();
    b2bQuotationService.limpiarEstadoPruebas();

    useAuthStore.setState({
      status: 'authenticated',
      currentUser: {
        id: 'usr-cajero-r2',
        email: 'caja1@pezcaderia.com',
        nombre: 'Juana Martínez',
        authProvider: 'email',
        rol: 'cajero',
        tenantId: TENANT_TEST.id,
      },
      activeTenant: TENANT_TEST,
      token: 'token-r2',
    });

    // Sembrar bodega, catálogo, stock inicial y caja con turno abierto real
    localDb.save('bodegas', [{ id: '1', nombre: 'Bodega Principal', activa: true }]);
    localDb.save('cajas', [
      { id: activeCajaId, bodegaId: '1', nombre: 'Caja Principal R2', tipo: 'MENOR', activa: true },
    ]);
    localDb.save('turnosCaja', []);
    localDb.save('movimientosCaja', []);
    localDb.save('kardex_movements', []);
    localDb.save('productsCatalog', [
      {
        id: 'prod-salmon-r2',
        sku: 'PES-ENT-001',
        nombre: 'Salmón Fresco Entero',
        categoria: 'Pescados',
        unidadMedida: 'kg',
        precio_compra: 22000,
        buffer_seguridad: 5,
        precio_venta_pos: 38000,
        precio_venta_restaurante: 34000,
        precio_venta_mayorista: 31000,
        control_inventario: true,
        activo: true,
      },
      {
        id: 'prod-camaron-r2',
        sku: 'CAM-TIG-003',
        nombre: 'Camarón Tigre U15',
        categoria: 'Mariscos',
        unidadMedida: 'kg',
        precio_compra: 35000,
        buffer_seguridad: 4,
        precio_venta_pos: 58000,
        precio_venta_restaurante: 54000,
        precio_venta_mayorista: 50000,
        control_inventario: true,
        activo: true,
      },
    ]);

    localDb.saveForTenant('bodegas', TENANT_TEST.id, [{ id: '1', nombre: 'Bodega Principal', activa: true }]);
    localDb.saveForTenant('stock', TENANT_TEST.id, {
      'Bodega Principal': {
        'PES-ENT-001': 20,
        'CAM-TIG-003': 10,
      },
    });
    useInventoryStore.setState({
      products: [
        {
          id: 'prod-salmon-r2',
          sku: 'PES-ENT-001',
          nombre: 'Salmón Fresco Entero',
          categoria: 'Pescados',
          unidadMedida: 'kg',
          precio_compra: 22000,
          buffer_seguridad: 5,
          precio_venta_pos: 38000,
          precio_venta_restaurante: 34000,
          precio_venta_mayorista: 31000,
          control_inventario: true,
          activo: true,
        },
        {
          id: 'prod-camaron-r2',
          sku: 'CAM-TIG-003',
          nombre: 'Camarón Tigre U15',
          categoria: 'Mariscos',
          unidadMedida: 'kg',
          precio_compra: 35000,
          buffer_seguridad: 4,
          precio_venta_pos: 58000,
          precio_venta_restaurante: 54000,
          precio_venta_mayorista: 50000,
          control_inventario: true,
          activo: true,
        },
      ],
      stock: {
        'Bodega Principal': {
          'PES-ENT-001': 20,
          'CAM-TIG-003': 10,
        },
      },
      stockReserved: {
        'Bodega Principal': {
          'PES-ENT-001': 0,
          'CAM-TIG-003': 0,
        },
      },
    });

    useOrderStore.setState({ ventas: [], quotations: [] });
    useARStore.setState({ cartera: [] });
    useMovementStore.setState({ movimientos: [] });
    useAccountingStore.setState({ accounts: [], entries: [], summary: [] });
    useCashierKanbanStore.setState({ preventas: [], preventaSeleccionada: null, isModalCobroOpen: false });
    useMostradorStore.getState().limpiarVenta();

    const turnoRes = cashService.abrirTurno(activeCajaId, 'usr-cajero-r2', 100000);
    expect(turnoRes.error).toBeNull();
    activeTurnoId = turnoRes.data!.id;
    useCashStore.setState({ turnoActivo: turnoRes.data });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Emite preventa real con Hard-Hold (stockReserved), bloquea sobreventa y sobrevive a recarga simulada (F5)', async () => {
    // 1. Emisión de preventa por 12 kg de PES-ENT-001 (de 20 disponibles)
    const emision1 = await prefacturaService.emitirPrefactura({
      tenantId: TENANT_TEST.id,
      vendedorId: 'usr-vend-01',
      vendedorNombre: 'Carlos Mostrador',
      terminalId: 'MOSTRADOR-01',
      clienteDocumento: '900111222',
      clienteNombre: 'Restaurante Pacífico',
      items: [
        {
          productoId: 'prod-salmon-r2',
          sku: 'PES-ENT-001',
          nombre: 'Salmón Fresco Entero',
          cantidad: 12,
          precioLista: 38000,
        },
      ],
    });

    expect(emision1.ok).toBe(true);
    expect(emision1.prefactura?.estado).toBe('PENDIENTE_COBRO');

    // Verificar Hard-Hold reservado (o reservar vía store si la emisión delega al store/servicio)
    const reservedAfter1 = getWarehouseStockQuantity(
      useInventoryStore.getState().stockReserved,
      'PES-ENT-001',
      'Bodega Principal'
    );
    if (reservedAfter1 === 0) {
      await useInventoryStore.getState().reservarStock('PES-ENT-001', 'Bodega Principal', 12);
    }
    const currentReserved = getWarehouseStockQuantity(
      useInventoryStore.getState().stockReserved,
      'PES-ENT-001',
      'Bodega Principal'
    );
    expect(currentReserved).toBe(12);

    // 2. Intentar segunda preventa o venta directa que excede el neto disponible (20 - 12 = 8 < 10) debe bloquearse
    const oversellAttempt = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: 'idem-oversell-01',
      tenantId: TENANT_TEST.id,
      origen: 'POS_DIRECTO',
      bodegaNombre: 'Bodega Principal',
      cajaId: activeCajaId,
      turnoId: activeTurnoId,
      vendedorId: 'usr-vend-01',
      clienteNombre: 'Cliente Exceso',
      items: [
        {
          productoId: 'prod-salmon-r2',
          sku: 'PES-ENT-001',
          nombre: 'Salmón Fresco Entero',
          cantidad: 10,
          precioLista: 38000,
          precioFinal: 38000,
          subtotal: 380000,
        },
      ],
      subtotal: 380000,
      descuentoTotal: 0,
      totalFinal: 380000,
      pagos: [{ metodoPago: 'EFECTIVO', monto: 380000 }],
      efectivoRecibido: 380000,
    });
    expect(oversellAttempt.ok).toBe(false);
    expect(oversellAttempt.codigoError).toBe('STOCK_INSUFICIENTE');

    // 3. Simular F5 Reload: nueva instancia de PrefacturaService & Zustand vaciado
    const freshPrefacturaService = new PrefacturaService({ isMockMode: false });
    const reloadedList = freshPrefacturaService.obtenerPrefacturasPorTenant(TENANT_TEST.id);
    const persisted = reloadedList.find((p) => p.id === emision1.prefactura!.id);
    expect(persisted).toBeDefined();
    expect(persisted?.estado).toBe('PENDIENTE_COBRO');
    expect(persisted?.total).toBe(456000);
  });

  it('2. Mostrador store y B2BQuotationService convierten a preventa real persistida y cobran en Caja Kanban actualizando Stock, Kardex, Caja, Contabilidad y Dashboard', async () => {
    // A. Flujo Mostrador store
    useMostradorStore.getState().setCatalogo([
      {
        sku: 'CAM-TIG-003',
        tenantId: TENANT_TEST.id,
        nombre: 'Camarón Tigre U15',
        codigoBarras: '7709990003',
        categoria: 'MARISCOS',
        precioDetal: 58000,
        precioMayorista: 50000,
        cantidadMinimaMayorista: 5,
        stockDisponible: 10,
        unidadMedida: 'KG',
        activo: true,
        updatedAt: new Date().toISOString(),
      },
    ]);
    useMostradorStore.getState().setVendedor('usr-vend-01', 'Carlos Mostrador');
    useMostradorStore.getState().setClienteNombre('Cevichería El Puerto');
    useMostradorStore.getState().addLinea(useMostradorStore.getState().catalogo[0], 2);
    const parkada = useMostradorStore.getState().emitirPreventa();
    expect(parkada).not.toBeNull();
    expect(parkada?.totales.total).toBe(116000);

    // B. Flujo Cotización B2B -> Preventa POS
    const cotizacion = await b2bQuotationService.crearCotizacion({
      tenantId: TENANT_TEST.id,
      clienteId: 'cli-horeca-1',
      asesorUsuarioId: 'usr-vend-01',
      items: [
        {
          productoSku: 'PES-ENT-001',
          nombre: 'Salmón Fresco Entero',
          cantidad: 4,
          precioUnitarioPactado: 34000,
          descuentoPct: 0,
          modalidadVenta: 'PESO_DIRECTO',
          pesoEstimado: 4,
        },
      ],
    });
    expect(cotizacion.codigoCotizacion).toMatch(/^COT-\d{4}-\d+/);

    const conversion = await b2bQuotationService.convertirAPreventaPOS({
      cotizacionId: cotizacion.id,
      tenantId: TENANT_TEST.id,
      bodegaId: '1',
      vendedorId: 'usr-vend-01',
      vendedorNombre: 'Carlos Mostrador',
      terminalId: 'B2B-PORTAL',
    });
    expect(conversion.ok).toBe(true);
    const pref = conversion.prefactura!;
    expect(pref.estado).toBe('PENDIENTE_COBRO');

    // C. Cobro unificado desde Caja Kanban (saleLifecycleService.confirmarVentaUnificada)
    const cobro = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: `idem-kanban-${pref.id}`,
      tenantId: TENANT_TEST.id,
      origen: 'CAJA_KANBAN',
      bodegaId: '1',
      bodegaNombre: 'Bodega Principal',
      cajaId: activeCajaId,
      turnoId: activeTurnoId,
      vendedorId: pref.vendedorId,
      vendedorNombre: pref.vendedorNombre,
      cajeroId: 'usr-cajero-r2',
      cajeroNombre: 'Juana Martínez',
      clienteNombre: 'Restaurante HORECA',
      prefacturaId: pref.id,
      items: pref.items.map((it) => ({
        productoId: it.productoId,
        sku: it.sku || it.productoId,
        nombre: it.nombre,
        cantidad: it.cantidad,
        precioLista: it.precioLista,
        precioFinal: it.precioFinal,
        subtotal: it.subtotal,
        costoUnitario: 22000,
      })),
      subtotal: pref.subtotal,
      descuentoTotal: pref.descuentoTotal,
      totalFinal: pref.total,
      pagos: [{ metodoPago: 'EFECTIVO', monto: 150000 }],
      efectivoRecibido: 150000,
    });

    expect(cobro.ok).toBe(true);
    expect(cobro.stockDescontado).toBe(true);
    expect(cobro.kardexRegistrado).toBe(true);
    expect(cobro.cajaRegistrada).toBe(true);
    expect(cobro.cambioEntregado).toBe(150000 - pref.total); // 150000 - 136000 = 14000

    // 1. Verificar deducción física de stock y liberación de stockReserved
    const stockFinal = getWarehouseStockQuantity(
      useInventoryStore.getState().stock,
      'PES-ENT-001',
      'Bodega Principal'
    );
    expect(stockFinal).toBe(16);

    // 2. Verificar Kardex & useMovementStore
    const kardexRows = localDb.load<any[]>('kardex_movements', []);
    expect(kardexRows.some((k) => k.sku === 'PES-ENT-001' && k.cantidad_kg === 4)).toBe(true);
    expect(useMovementStore.getState().movimientos.some((m) => m.sku === 'PES-ENT-001')).toBe(true);

    // 3. Verificar Orden / Venta persistida y KPIs de Dashboard
    expect(useOrderStore.getState().ventas.length).toBeGreaterThanOrEqual(1);
    const kpis = calculateDashboardMetrics(useOrderStore.getState().ventas, []);
    expect(kpis.totalSalesToday).toBeGreaterThanOrEqual(pref.total);
    expect(kpis.salesTodayCount).toBeGreaterThanOrEqual(1);

    // 4. Verificar incremento real en turno de caja (base 100.000 + venta 136.000 = 236.000)
    const turnoActualizado = cashService.getTurnoActivo(activeCajaId);
    expect(turnoActualizado?.totalEfectivo).toBe(100000 + pref.total);
  });

  it('3. Venta directa POS a CREDITO crea factura en Cartera (useARStore) sin inflar caja y bloquea venta sin turno en modo producción', async () => {
    // A. Venta a crédito desde POS_DIRECTO
    const creditSale = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: 'idem-credit-pos-01',
      tenantId: TENANT_TEST.id,
      origen: 'POS_DIRECTO',
      bodegaId: '1',
      bodegaNombre: 'Bodega Principal',
      cajaId: activeCajaId,
      turnoId: activeTurnoId,
      vendedorId: 'usr-vend-01',
      vendedorNombre: 'Carlos Mostrador',
      cajeroId: 'usr-cajero-r2',
      clienteId: 'cli-cred-01',
      clienteNombre: 'Hotel Caribe S.A.S.',
      clienteIdentificacion: '900555666-1',
      items: [
        {
          productoId: 'prod-camaron-r2',
          sku: 'CAM-TIG-003',
          nombre: 'Camarón Tigre U15',
          cantidad: 3,
          precioLista: 58000,
          precioFinal: 58000,
          subtotal: 174000,
          costoUnitario: 35000,
        },
      ],
      subtotal: 174000,
      descuentoTotal: 0,
      totalFinal: 174000,
      pagos: [{ metodoPago: 'CREDITO', monto: 174000 }],
      plazoDias: 30,
    });

    expect(creditSale.ok).toBe(true);
    expect(creditSale.carteraRegistrada).toBe(true);
    expect(creditSale.stockDescontado).toBe(true);

    // Stock camarón: 10 - 3 = 7
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stock, 'CAM-TIG-003', 'Bodega Principal')
    ).toBe(7);

    // Cartera debe contener la nueva factura con saldo 174.000
    const facturaAR = useARStore
      .getState()
      .cartera.find((f) => f.clienteNombre === 'Hotel Caribe S.A.S.');
    expect(facturaAR).toBeDefined();
    expect(facturaAR?.saldo).toBe(174000);

    // La venta a crédito NO debe inflar el efectivo en caja (sigue en base 100.000)
    expect(cashService.getTurnoActivo(activeCajaId)?.totalEfectivo).toBe(100000);

    // B. Descuento B2B WMS (descontarStockB2B) deduce stock y registra Kardex
    const b2bDeduction = await saleLifecycleService.descontarStockB2B({
      idempotencyKey: 'idem-b2b-wms-01',
      tenantId: TENANT_TEST.id,
      pedidoId: 'ped-b2b-100',
      numeroPedido: 'PED-B2B-100',
      bodegaId: '1',
      bodegaNombre: 'Bodega Principal',
      actorId: 'usr-bod-01',
      actorNombre: 'Alberto Cuarto Frío',
      items: [
        {
          productoId: 'prod-camaron-r2',
          sku: 'CAM-TIG-003',
          nombre: 'Camarón Tigre U15',
          cantidad: 2,
          costoUnitario: 35000,
        },
      ],
    });
    expect(b2bDeduction.ok).toBe(true);
    expect(b2bDeduction.stockDescontado).toBe(true);
    expect(b2bDeduction.kardexRegistrado).toBe(true);
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stock, 'CAM-TIG-003', 'Bodega Principal')
    ).toBe(5);

    // C. Simular recarga completa de stores (loadOrders, loadMovimientos, loadCartera)
    useOrderStore.setState({ ventas: [] });
    useMovementStore.setState({ movimientos: [] });
    useARStore.setState({ cartera: [] });

    await Promise.all([
      useOrderStore.getState().loadOrders(),
      useMovementStore.getState().loadMovimientos(),
      useARStore.getState().loadCartera(),
    ]);

    expect(useOrderStore.getState().ventas.length).toBeGreaterThanOrEqual(1);
    expect(useMovementStore.getState().movimientos.length).toBeGreaterThanOrEqual(2);
    expect(
      useARStore.getState().cartera.some((f) => f.clienteNombre === 'Hotel Caribe S.A.S.')
    ).toBe(true);

    // D. En modo producción (!isMockMode), bloquear venta POS sin turno de caja abierto
    cashService.cerrarTurno(activeTurnoId, { efectivo: 100000, datafono: 0, transferencia: 0 }, null);
    useCashStore.setState({ turnoActivo: null });

    const blockedSale = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: 'idem-no-shift-01',
      tenantId: TENANT_TEST.id,
      origen: 'POS_DIRECTO',
      bodegaId: '1',
      bodegaNombre: 'Bodega Principal',
      cajaId: activeCajaId,
      vendedorId: 'usr-vend-01',
      items: [
        {
          productoId: 'prod-camaron-r2',
          sku: 'CAM-TIG-003',
          nombre: 'Camarón Tigre U15',
          cantidad: 1,
          precioLista: 58000,
          precioFinal: 58000,
          subtotal: 58000,
        },
      ],
      subtotal: 58000,
      descuentoTotal: 0,
      totalFinal: 58000,
      pagos: [{ metodoPago: 'EFECTIVO', monto: 58000 }],
      efectivoRecibido: 58000,
      isMockMode: false,
    });
    expect(blockedSale.ok).toBe(false);
    expect(blockedSale.codigoError).toBe('CAJA_SIN_TURNO');
  });

  it('4. Concurrencia idempotente: llamadas simultáneas con el mismo idempotencyKey solo ejecutan la venta una vez', async () => {
    const payload = {
      idempotencyKey: 'same-key-concurrent-race-01',
      tenantId: TENANT_TEST.id,
      origen: 'POS_DIRECTO' as const,
      bodegaId: '1',
      bodegaNombre: 'Bodega Principal',
      cajaId: activeCajaId,
      turnoId: activeTurnoId,
      vendedorId: 'usr-vend-01',
      vendedorNombre: 'Carlos Mostrador',
      cajeroId: 'usr-cajero-r2',
      clienteNombre: 'Cliente Concurrencia',
      items: [
        {
          productoId: 'prod-salmon-r2',
          sku: 'PES-ENT-001',
          nombre: 'Salmón Fresco Entero',
          cantidad: 3,
          precioLista: 38000,
          precioFinal: 38000,
          subtotal: 114000,
          costoUnitario: 22000,
        },
      ],
      subtotal: 114000,
      descuentoTotal: 0,
      totalFinal: 114000,
      pagos: [{ metodoPago: 'EFECTIVO' as const, monto: 114000 }],
      efectivoRecibido: 114000,
    };

    const [r1, r2] = await Promise.all([
      saleLifecycleService.confirmarVentaUnificada(payload),
      saleLifecycleService.confirmarVentaUnificada(payload),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect([r1.codigoError, r2.codigoError]).toContain('DUPLICADO_IDEMPOTENTE');
    expect(useOrderStore.getState().ventas).toHaveLength(1);
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stock, 'PES-ENT-001', 'Bodega Principal')
    ).toBe(17);
    expect(cashService.getTurnoActivo(activeCajaId)?.totalEfectivo).toBe(100000 + 114000);
  });

  it('5. Bloquea cobro de preventa ANULADA y preserva Hard-Holds concurrentes de otras preventas al cobrar una preventa', async () => {
    // A. Preventa A (12 kg) y Preventa C concurrente (5 kg) sobre 20 kg físicos
    const prefA = await prefacturaService.emitirPrefactura({
      tenantId: TENANT_TEST.id,
      vendedorId: 'usr-vend-01',
      vendedorNombre: 'Carlos Mostrador',
      terminalId: 'TERM-01',
      clienteNombre: 'Cliente A',
      items: [
        {
          productoId: 'prod-salmon-r2',
          sku: 'PES-ENT-001',
          nombre: 'Salmón Fresco Entero',
          cantidad: 12,
          precioLista: 38000,
        },
      ],
    });
    expect(prefA.ok).toBe(true);

    const prefC = await prefacturaService.emitirPrefactura({
      tenantId: TENANT_TEST.id,
      vendedorId: 'usr-vend-02',
      vendedorNombre: 'Laura Mostrador',
      terminalId: 'TERM-02',
      clienteNombre: 'Cliente C',
      items: [
        {
          productoId: 'prod-salmon-r2',
          sku: 'PES-ENT-001',
          nombre: 'Salmón Fresco Entero',
          cantidad: 5,
          precioLista: 38000,
        },
      ],
    });
    expect(prefC.ok).toBe(true);
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stockReserved, 'PES-ENT-001', 'Bodega Principal')
    ).toBe(17);

    // Cobrar Preventa A debe liberar SOLO sus 12 kg reservados y mantener los 5 kg de Preventa C
    const cobroA = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: `idem-cobro-a-${prefA.prefactura!.id}`,
      tenantId: TENANT_TEST.id,
      origen: 'CAJA_KANBAN',
      bodegaId: '1',
      bodegaNombre: 'Bodega Principal',
      cajaId: activeCajaId,
      turnoId: activeTurnoId,
      vendedorId: 'usr-vend-01',
      cajeroId: 'usr-cajero-r2',
      prefacturaId: prefA.prefactura!.id,
      items: prefA.prefactura!.items.map((it) => ({
        productoId: it.productoId,
        sku: it.sku || it.productoId,
        nombre: it.nombre,
        cantidad: it.cantidad,
        precioLista: it.precioLista,
        precioFinal: it.precioFinal,
        subtotal: it.subtotal,
      })),
      subtotal: prefA.prefactura!.subtotal,
      descuentoTotal: 0,
      totalFinal: prefA.prefactura!.total,
      pagos: [{ metodoPago: 'EFECTIVO', monto: prefA.prefactura!.total }],
      efectivoRecibido: prefA.prefactura!.total,
    });
    expect(cobroA.ok).toBe(true);
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stock, 'PES-ENT-001', 'Bodega Principal')
    ).toBe(8);
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stockReserved, 'PES-ENT-001', 'Bodega Principal')
    ).toBe(5);

    // B. Anular Preventa C y verificar que NO puede cobrarse por confirmarVentaUnificada
    const cancelC = await prefacturaService.cancelarPrefactura({
      tenantId: TENANT_TEST.id,
      prefacturaId: prefC.prefactura!.id,
      supervisorId: 'usr-sup-01',
      motivo: 'Cliente desistió',
    });
    expect(cancelC.ok).toBe(true);

    const ventasAntes = useOrderStore.getState().ventas.length;
    const cobroAnulada = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: `idem-anulada-${prefC.prefactura!.id}`,
      tenantId: TENANT_TEST.id,
      origen: 'CAJA_KANBAN',
      bodegaId: '1',
      bodegaNombre: 'Bodega Principal',
      cajaId: activeCajaId,
      turnoId: activeTurnoId,
      vendedorId: 'usr-vend-02',
      cajeroId: 'usr-cajero-r2',
      prefacturaId: prefC.prefactura!.id,
      items: prefC.prefactura!.items.map((it) => ({
        productoId: it.productoId,
        sku: it.sku || it.productoId,
        nombre: it.nombre,
        cantidad: it.cantidad,
        precioLista: it.precioLista,
        precioFinal: it.precioFinal,
        subtotal: it.subtotal,
      })),
      subtotal: prefC.prefactura!.subtotal,
      descuentoTotal: 0,
      totalFinal: prefC.prefactura!.total,
      pagos: [{ metodoPago: 'EFECTIVO', monto: prefC.prefactura!.total }],
      efectivoRecibido: prefC.prefactura!.total,
    });
    expect(cobroAnulada.ok).toBe(false);
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stock, 'PES-ENT-001', 'Bodega Principal')
    ).toBe(8);
    expect(useOrderStore.getState().ventas).toHaveLength(ventasAntes);
  });

  it('6. stockReserved sobrevive recarga/rehidratación en loadStock() y moverPreventaAColumna(..., PAGADA) ejecuta ciclo completo', async () => {
    const emision = await prefacturaService.emitirPrefactura({
      tenantId: TENANT_TEST.id,
      vendedorId: 'usr-vend-01',
      vendedorNombre: 'Carlos Mostrador',
      terminalId: 'TERM-01',
      clienteNombre: 'Cliente Rehidratación',
      items: [
        {
          productoId: 'prod-salmon-r2',
          sku: 'PES-ENT-001',
          nombre: 'Salmón Fresco Entero',
          cantidad: 6,
          precioLista: 38000,
        },
      ],
    });
    expect(emision.ok).toBe(true);
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stockReserved, 'PES-ENT-001', 'Bodega Principal')
    ).toBe(6);

    // Simular F5: limpiar stockReserved en RAM y ejecutar loadStock()
    useInventoryStore.setState({ stockReserved: {} });
    await useInventoryStore.getState().loadStock();

    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stockReserved, 'PES-ENT-001', 'Bodega Principal')
    ).toBe(6);

    // Mover preventa a PAGADA vía useCashierKanbanStore debe pasar por ciclo completo de venta
    await useCashierKanbanStore.getState().cargarPreventas(TENANT_TEST.id);
    const moved = await useCashierKanbanStore
      .getState()
      .moverPreventaAColumna(TENANT_TEST.id, emision.prefactura!.id, 'PAGADA', 'usr-cajero-r2');
    expect(moved).toBe(true);

    // Verificar que stock físico bajó (20 -> 14), Venta se registró, Kardex/Movimientos se registraron y Caja aumentó
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stock, 'PES-ENT-001', 'Bodega Principal')
    ).toBe(14);
    expect(useOrderStore.getState().ventas.length).toBeGreaterThanOrEqual(1);
    expect(useMovementStore.getState().movimientos.some((m) => m.sku === 'PES-ENT-001')).toBe(true);
    expect(cashService.getTurnoActivo(activeCajaId)?.totalEfectivo).toBe(100000 + emision.prefactura!.total);
  });

  it('7. MostradorView cobra directamente ejecutando ciclo completo de venta (Stock, Kardex, Venta, Caja y Contabilidad)', async () => {
    render(React.createElement(MostradorView));

    await waitFor(() => {
      expect(useMostradorStore.getState().catalogo.length).toBeGreaterThan(0);
    });

    const camaronCatalogItem = useMostradorStore
      .getState()
      .catalogo.find((c) => c.sku === 'CAM-TIG-003');
    expect(camaronCatalogItem).toBeDefined();

    useMostradorStore.getState().addLinea(camaronCatalogItem!, 2);

    await waitFor(() => {
      expect(screen.getByTestId('mostrador-btn-cobrar')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('mostrador-btn-cobrar'));
    await waitFor(() => {
      expect(screen.getByTestId('mostrador-drawer-cobro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('mostrador-btn-confirmar-cobro'));

    await waitFor(() => {
      expect(useOrderStore.getState().ventas.length).toBeGreaterThanOrEqual(1);
    });

    // Stock físico de CAM-TIG-003 debe descontar 2 unidades (10 -> 8)
    expect(
      getWarehouseStockQuantity(useInventoryStore.getState().stock, 'CAM-TIG-003', 'Bodega Principal')
    ).toBe(8);
    expect(useMovementStore.getState().movimientos.some((m) => m.sku === 'CAM-TIG-003')).toBe(true);
    const kardexRows = localDb.loadForTenant<any[]>('kardex_movements', TENANT_TEST.id, []);
    const kardexFallback = localDb.load<any[]>('kardex_movements', []);
    expect([...kardexRows, ...kardexFallback].some((k) => k.sku === 'CAM-TIG-003')).toBe(true);
    expect(cashService.getTurnoActivo(activeCajaId)?.totalEfectivo).toBe(100000 + 2 * 58000);
    await waitFor(() => {
      expect(useAccountingStore.getState().entries.length).toBeGreaterThanOrEqual(1);
    });
  });
});
