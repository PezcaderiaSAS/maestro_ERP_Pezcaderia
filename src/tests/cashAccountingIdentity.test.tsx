// src/tests/cashAccountingIdentity.test.tsx
// Test Suite TDD para TASK-066-13 / ERP-UX-013:
// Corregir doble conteo visual entre Base Inicial y Total Ingresos.

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CashFlowView from '../views/cash/CashFlowView';
import { cashService, calcularResumenContableTurno } from '../services/cashService';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import type { TurnoCaja, MovimientoCaja } from '../types/cash.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
  },
}));

vi.mock('../store/useWarehouseStore', () => ({
  useWarehouseStore: () => ({
    bodegas: [{ id: 'bodega-1', nombre: 'Bodega Principal', activa: true }],
    getPrimaryBodega: () => ({ id: 'bodega-1', nombre: 'Bodega Principal' }),
  }),
}));

const crearMovimiento = (overrides: Partial<MovimientoCaja>): MovimientoCaja => ({
  id: 'mov-test-1',
  turnoId: 'TURNO-IDENTITY-1',
  cajaId: 'CAJA-1',
  branch_id: 'bodega-1',
  tipo: 'INGRESO_VENTA',
  metodoPago: 'EFECTIVO',
  monto: 0,
  concepto: 'Movimiento de prueba',
  referenciaId: null,
  createdBy: 'usr-admin-01',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

const crearTurno = (overrides: Partial<TurnoCaja> = {}): TurnoCaja => ({
  id: 'TURNO-IDENTITY-1',
  cajaId: 'CAJA-1',
  branch_id: 'bodega-1',
  cajeroId: 'usr-admin-01',
  fechaApertura: new Date().toISOString(),
  fechaCierre: null,
  baseInicial: 1000,
  totalEfectivo: 1000,
  totalDatafono: 0,
  totalTransferencias: 0,
  saldoTeoricoGlobal: 1000,
  saldoFisicoEfectivo: null,
  diferenciaEfectivo: null,
  estado: 'ABIERTO',
  justificacion: null,
  createdBy: 'usr-admin-01',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

describe('TASK-066-13 / ERP-UX-013: Identidad Contable Base Inicial vs Total Ingresos', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin' });
    useAuthStore.setState({
      currentUser: { id: 'usr-admin-01', rol: 'admin', nombre: 'Admin Contable' } as any,
    });
  });

  it('1. Apertura con $1.000 y 0 ventas: Total Ingresos debe ser +$0 y NO duplicar la base', () => {
    const turno = crearTurno({
      baseInicial: 1000,
      totalEfectivo: 1000,
      saldoTeoricoGlobal: 1000,
    });
    const movimientos: MovimientoCaja[] = [
      crearMovimiento({
        id: 'mov-base-1',
        tipo: 'INGRESO_BASE_INICIAL',
        metodoPago: 'EFECTIVO',
        monto: 1000,
        concepto: 'Apertura de caja - Base Inicial',
      }),
    ];

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(turno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue(movimientos);

    render(<CashFlowView />);

    const baseEl = screen.getByTestId('resumen-base-inicial');
    const ingresosEl = screen.getByTestId('resumen-total-ingresos');
    const egresosEl = screen.getByTestId('resumen-total-egresos');
    const saldoEl = screen.getByTestId('saldo-teorico-global');

    expect(baseEl).toHaveTextContent('$ 1.000');
    expect(ingresosEl.textContent?.trim()).toBe('$ 0');
    expect(ingresosEl).not.toHaveTextContent('1.000');
    expect(egresosEl.textContent?.trim()).toBe('$ 0');
    expect(saldoEl).toHaveTextContent('$ 1.000');
  });

  it('2. Turno mixto (Base + Ventas + Egresos): Base ($100.000) + Ingresos ($60.000) - Egresos ($15.000) = Saldo ($145.000)', () => {
    const turno = crearTurno({
      baseInicial: 100000,
      totalEfectivo: 125000,
      totalDatafono: 20000,
      totalTransferencias: 0,
      saldoTeoricoGlobal: 145000,
    });
    const movimientos: MovimientoCaja[] = [
      crearMovimiento({
        id: 'mov-base-100k',
        tipo: 'INGRESO_BASE_INICIAL',
        metodoPago: 'EFECTIVO',
        monto: 100000,
        concepto: 'Apertura de caja - Base Inicial',
      }),
      crearMovimiento({
        id: 'mov-venta-40k',
        tipo: 'INGRESO_VENTA',
        metodoPago: 'EFECTIVO',
        monto: 40000,
        concepto: 'Venta POS #101',
      }),
      crearMovimiento({
        id: 'mov-venta-20k',
        tipo: 'INGRESO_VENTA',
        metodoPago: 'DATAFONO',
        monto: 20000,
        concepto: 'Venta POS #102',
      }),
      crearMovimiento({
        id: 'mov-egreso-15k',
        tipo: 'EGRESO_GASTO',
        metodoPago: 'EFECTIVO',
        monto: 15000,
        concepto: 'Flete domicilio urgente',
      }),
    ];

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(turno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue(movimientos);

    render(<CashFlowView />);

    expect(screen.getByTestId('resumen-base-inicial')).toHaveTextContent('$ 100.000');
    expect(screen.getByTestId('resumen-total-ingresos').textContent?.trim()).toBe('+$ 60.000');
    expect(screen.getByTestId('resumen-total-egresos').textContent?.trim()).toBe('-$ 15.000');
    expect(screen.getByTestId('saldo-teorico-global')).toHaveTextContent('$ 145.000');
  });

  it('3. Helper puro calcularResumenContableTurno: excluye base inicial y ajustes, suma ingresos/egresos operativos y soporta arrays congelados', () => {
    const turno = crearTurno({
      baseInicial: 50000,
      saldoTeoricoGlobal: 90000,
    });
    const movimientosInmutables = Object.freeze([
      crearMovimiento({ id: 'm1', tipo: 'INGRESO_BASE_INICIAL', monto: 50000 }),
      crearMovimiento({ id: 'm2', tipo: 'INGRESO_VENTA', monto: 35000 }),
      crearMovimiento({ id: 'm3', tipo: 'INGRESO_ABONO', monto: 15000 }),
      crearMovimiento({ id: 'm4', tipo: 'INGRESO_TRASLADO', monto: 10000 }),
      crearMovimiento({ id: 'm5', tipo: 'EGRESO_GASTO', monto: 12000 }),
      crearMovimiento({ id: 'm6', tipo: 'EGRESO_TRASLADO', monto: 8000 }),
      crearMovimiento({ id: 'm7', tipo: 'AJUSTE_SOBRANTE', monto: 5000 }),
      crearMovimiento({ id: 'm8', tipo: 'AJUSTE_FALTANTE', monto: 3000 }),
    ]);

    const resumen = calcularResumenContableTurno(turno, movimientosInmutables);

    expect(resumen).toEqual({
      baseInicial: 50000,
      totalIngresos: 60000,
      totalEgresos: 20000,
      saldoTeoricoEsperado: 90000,
      cuadraIdentidad: true,
    });
  });

  it('4. Integración con cashService.abrirTurno: conserva INGRESO_BASE_INICIAL para trazabilidad y cuadra la ecuación contable', () => {
    localStorage.clear();
    cashService.guardarCaja({
      id: 'CAJA-INTEGRACION-013',
      bodegaId: 'bodega-1',
      nombre: 'Caja Integración ERP-UX-013',
      tipo: 'MENOR',
      activa: true,
    });

    const apertura = cashService.abrirTurno('CAJA-INTEGRACION-013', 'usr-cajero-01', 100000);
    expect(apertura.success).toBe(true);
    expect(apertura.data).not.toBeNull();

    const turno = apertura.data!;
    const movs = cashService.getMovimientos(turno.id);

    expect(movs.some((m) => m.tipo === 'INGRESO_BASE_INICIAL' && m.monto === 100000)).toBe(true);

    const resumen = calcularResumenContableTurno(turno, movs);
    expect(resumen).toEqual({
      baseInicial: 100000,
      totalIngresos: 0,
      totalEgresos: 0,
      saldoTeoricoEsperado: 100000,
      cuadraIdentidad: true,
    });
  });
});
