import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ExecutiveTrafficLightWidget } from '../views/dashboard/components/ExecutiveTrafficLightWidget';
import DashboardView from '../views/DashboardView';
import { cashService } from '../services/cashService';
import { useOrderStore } from '../store/useOrderStore';
import { useInventoryStore } from '../store/useInventoryStore';

describe('TASK-066-20 (ERP-UX-020 / CH-ACC-03): Conciliación KPI Caja Disponible Hoy (Base · Ventas · Egresos)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useOrderStore.setState({ quotations: [] });
    useInventoryStore.setState({ products: [], stock: {} });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Caso canónico ERP-UX-020: base inicial $1.000 sin ventas ni egresos muestra Base: $1.000 · Ventas: $0 · Egresos: $0', () => {
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([
      {
        id: 'trn-1000',
        cajaId: 'CAJA-1',
        estado: 'ABIERTO',
        baseInicial: 1000,
        saldoTeoricoGlobal: 1000,
        totalEfectivo: 1000,
      } as any,
    ]);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([
      {
        id: 'mov-base',
        turnoId: 'trn-1000',
        cajaId: 'CAJA-1',
        tipo: 'INGRESO_BASE_INICIAL',
        medioPago: 'EFECTIVO',
        monto: 1000,
        concepto: 'Apertura de caja - Base Inicial',
        timestamp: new Date().toISOString(),
      } as any,
    ]);

    render(<ExecutiveTrafficLightWidget />);

    const card = screen.getByTestId('traffic-light-caja');
    expect(within(card).getByText('$1.000')).toBeInTheDocument();
    const desglose = within(card).getByTestId('caja-disponible-desglose');
    expect(desglose).toHaveTextContent('Base: $1.000 · Ventas: $0 · Egresos: $0');
  });

  it('2. Caso operativo con Base + Ventas - Egresos concilia matemáticamente el saldo disponible', () => {
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([
      {
        id: 'trn-ops',
        cajaId: 'CAJA-1',
        estado: 'ABIERTO',
        baseInicial: 100000,
        saldoTeoricoGlobal: 310000,
      } as any,
    ]);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([
      {
        id: 'm1',
        turnoId: 'trn-ops',
        cajaId: 'CAJA-1',
        tipo: 'INGRESO_BASE_INICIAL',
        medioPago: 'EFECTIVO',
        monto: 100000,
      },
      {
        id: 'm2',
        turnoId: 'trn-ops',
        cajaId: 'CAJA-1',
        tipo: 'INGRESO_VENTA',
        medioPago: 'EFECTIVO',
        monto: 250000,
      },
      {
        id: 'm3',
        turnoId: 'trn-ops',
        cajaId: 'CAJA-1',
        tipo: 'EGRESO_GASTO',
        medioPago: 'EFECTIVO',
        monto: 40000,
      },
    ] as any);

    render(<ExecutiveTrafficLightWidget />);

    const card = screen.getByTestId('traffic-light-caja');
    expect(within(card).getByText('$310.000')).toBeInTheDocument();
    expect(within(card).getByTestId('caja-disponible-desglose')).toHaveTextContent(
      'Base: $100.000 · Ventas: $250.000 · Egresos: $40.000'
    );
  });

  it('3. Sin turno abierto muestra $0 y Base: $0 · Ventas: $0 · Egresos: $0 sin negativos en cero', () => {
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([]);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);

    render(<ExecutiveTrafficLightWidget />);

    const card = screen.getByTestId('traffic-light-caja');
    expect(within(card).getByText('$0')).toBeInTheDocument();
    const desglose = within(card).getByTestId('caja-disponible-desglose');
    expect(desglose).toHaveTextContent('Base: $0 · Ventas: $0 · Egresos: $0');
    expect(desglose.textContent).not.toContain('-$0');
  });

  it('4. Mantiene compatibilidad con mocks parciales sin baseInicial ni movimientos', () => {
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([
      {
        id: 'turno-legacy',
        cajaId: 'caja-1',
        estado: 'ABIERTO',
        saldoTeoricoGlobal: 800000,
        totalEfectivo: 450000,
        totalTransferencias: 150000,
        totalDatafono: 200000,
      } as any,
    ]);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);

    render(<ExecutiveTrafficLightWidget />);

    const card = screen.getByTestId('traffic-light-caja');
    expect(within(card).getByText('$800.000')).toBeInTheDocument();
    expect(within(card).getByTestId('caja-disponible-desglose')).toHaveTextContent(
      'Base: $0 · Ventas: $800.000 · Egresos: $0'
    );
  });

  it('5. DashboardView con turno activo de $1.000 y ventas = [] preserva la conciliación Base: $1.000 · Ventas: $0 · Egresos: $0', () => {
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([
      {
        id: 'trn-dash',
        cajaId: 'CAJA-1',
        estado: 'ABIERTO',
        baseInicial: 1000,
        saldoTeoricoGlobal: 1000,
      } as any,
    ]);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([
      {
        id: 'm-base',
        turnoId: 'trn-dash',
        cajaId: 'CAJA-1',
        tipo: 'INGRESO_BASE_INICIAL',
        medioPago: 'EFECTIVO',
        monto: 1000,
      },
    ] as any);

    render(<DashboardView ventas={[]} devoluciones={[]} />);

    const card = screen.getByTestId('traffic-light-caja');
    expect(within(card).getByText('$1.000')).toBeInTheDocument();
    expect(within(card).getByTestId('caja-disponible-desglose')).toHaveTextContent(
      'Base: $1.000 · Ventas: $0 · Egresos: $0'
    );
  });
});
