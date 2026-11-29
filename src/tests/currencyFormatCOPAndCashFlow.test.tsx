import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { formatCOP, formatIngresoCOP, formatEgresoCOP } from '../utils/formatters';
import CashFlowView from '../views/cash/CashFlowView';
import { cashService } from '../services/cashService';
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

const makeMovimiento = (overrides: Partial<MovimientoCaja>): MovimientoCaja => ({
  id: 'mov-fmt-1',
  turnoId: 'TURNO-FMT-1',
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

const makeTurno = (overrides: Partial<TurnoCaja> = {}): TurnoCaja => ({
  id: 'TURNO-FMT-1',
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

describe('TASK-066-26 (ERP-UX-026 / CH-ACC-02): Formato Monetario COP ($ 1.000), Cero Neutro y tabular-nums', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin' });
    useAuthStore.setState({
      currentUser: { id: 'usr-admin-01', rol: 'admin', nombre: 'Admin Caja' } as any,
    });
  });

  it('1. formatCOP, formatIngresoCOP y formatEgresoCOP aplican puntos de miles y normalizan cualquier cero a "$ 0"', () => {
    expect(formatCOP(1000)).toBe('$ 1.000');
    expect(formatCOP(1500000)).toBe('$ 1.500.000');
    expect(formatCOP(-15000)).toBe('-$ 15.000');
    expect(formatCOP(60000, { showPlus: true })).toBe('+$ 60.000');
    expect(formatCOP(1000, { withCurrencyCode: true })).toBe('$ 1.000 COP');

    expect(formatCOP(0)).toBe('$ 0');
    expect(formatCOP(-0)).toBe('$ 0');
    expect(formatCOP(-0.001)).toBe('$ 0');
    expect(formatCOP(NaN)).toBe('$ 0');
    expect(formatCOP(null)).toBe('$ 0');
    expect(formatCOP(undefined)).toBe('$ 0');

    expect(formatIngresoCOP(0)).toBe('$ 0');
    expect(formatIngresoCOP(60000)).toBe('+$ 60.000');
    expect(formatEgresoCOP(0)).toBe('$ 0');
    expect(formatEgresoCOP(-0)).toBe('$ 0');
    expect(formatEgresoCOP(15000)).toBe('-$ 15.000');
  });

  it('2. CashFlowView con $ 0 ingresos/egresos elimina "-$0" rojo y aplica clase neutra text-slate-400 + tabular-nums', () => {
    const turno = makeTurno({
      baseInicial: 1000,
      totalEfectivo: 1000,
      saldoTeoricoGlobal: 1000,
    });
    const movs = [
      makeMovimiento({
        id: 'mov-base',
        tipo: 'INGRESO_BASE_INICIAL',
        monto: 1000,
        concepto: 'Apertura Base',
      }),
    ];

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(turno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue(movs);

    const { container } = render(<CashFlowView />);

    const saldoEl = screen.getByTestId('saldo-teorico-global');
    const baseEl = screen.getByTestId('resumen-base-inicial');
    const ingresosEl = screen.getByTestId('resumen-total-ingresos');
    const egresosEl = screen.getByTestId('resumen-total-egresos');

    expect(saldoEl).toHaveTextContent('$ 1.000');
    expect(baseEl).toHaveTextContent('$ 1.000');
    expect(ingresosEl.textContent?.trim()).toBe('$ 0');
    expect(egresosEl.textContent?.trim()).toBe('$ 0');

    expect(ingresosEl.className).toContain('text-slate-400');
    expect(ingresosEl.className).toContain('tabular-nums');
    expect(egresosEl.className).toContain('text-slate-400');
    expect(egresosEl.className).not.toMatch(/text-(?:rose|red)-/);
    expect(egresosEl.className).toContain('tabular-nums');
    expect(saldoEl.className).toContain('tabular-nums');
    expect(baseEl.className).toContain('tabular-nums');
    expect(container.textContent).not.toMatch(/-\$\s*0\b/);
  });

  it('3. CashFlowView con ventas ($ 60.000) y egresos ($ 15.000) colorea montos activos y alinea tabla con tabular-nums', () => {
    const turno = makeTurno({
      baseInicial: 100000,
      totalEfectivo: 145000,
      saldoTeoricoGlobal: 145000,
    });
    const movs = [
      makeMovimiento({
        id: 'm-base',
        tipo: 'INGRESO_BASE_INICIAL',
        monto: 100000,
        concepto: 'Apertura Base',
      }),
      makeMovimiento({
        id: 'm-venta',
        tipo: 'INGRESO_VENTA',
        monto: 60000,
        concepto: 'Venta Mostrador',
      }),
      makeMovimiento({
        id: 'm-egreso',
        tipo: 'EGRESO_GASTO',
        monto: 15000,
        concepto: 'Pago Flete',
      }),
    ];

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(turno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue(movs);

    render(<CashFlowView />);

    const ingresosEl = screen.getByTestId('resumen-total-ingresos');
    const egresosEl = screen.getByTestId('resumen-total-egresos');

    expect(ingresosEl.textContent?.trim()).toBe('+$ 60.000');
    expect(ingresosEl.className).toContain('text-emerald-400');
    expect(egresosEl.textContent?.trim()).toBe('-$ 15.000');
    expect(egresosEl.className).toContain('text-rose-400');

    const tabla = screen.getByTestId('caja-movimientos-table');
    expect(tabla).toHaveTextContent('+$ 60.000 COP');
    expect(tabla).toHaveTextContent('-$ 15.000 COP');
  });
});
