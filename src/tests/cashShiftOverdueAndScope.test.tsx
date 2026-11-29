// src/tests/cashShiftOverdueAndScope.test.tsx
// Test Suite TDD para TASK-066-14 / ERP-UX-014:
// Alertar turnos abiertos > 24h y separar 'Movimientos de Hoy' vs. 'Turno Actual'
// Cumpliendo estrictamente la skill local-dates (calendario local, cero UTC).

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CashFlowView from '../views/cash/CashFlowView';
import {
  cashService,
  evaluarAntiguedadTurno,
  esMismoDiaLocal,
  formatearFechaLocalDDMMAAAA,
} from '../services/cashService';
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

const crearTurno = (overrides: Partial<TurnoCaja> = {}): TurnoCaja => {
  const ahora = new Date();
  return {
    id: 'TURNO-014',
    cajaId: 'CAJA-1',
    branch_id: 'bodega-1',
    cajeroId: 'usr-admin-01',
    fechaApertura: ahora.toISOString(),
    fechaCierre: null,
    baseInicial: 100000,
    totalEfectivo: 100000,
    totalDatafono: 0,
    totalTransferencias: 0,
    saldoTeoricoGlobal: 100000,
    saldoFisicoEfectivo: null,
    diferenciaEfectivo: null,
    estado: 'ABIERTO',
    justificacion: null,
    createdBy: 'usr-admin-01',
    createdAt: ahora.toISOString(),
    updatedAt: ahora.toISOString(),
    ...overrides,
  };
};

const crearMovimiento = (overrides: Partial<MovimientoCaja>): MovimientoCaja => {
  const ahora = new Date();
  return {
    id: 'mov-014',
    turnoId: 'TURNO-014',
    cajaId: 'CAJA-1',
    branch_id: 'bodega-1',
    tipo: 'INGRESO_VENTA',
    metodoPago: 'EFECTIVO',
    monto: 10000,
    concepto: 'Venta mostrador',
    referenciaId: null,
    createdBy: 'usr-admin-01',
    createdAt: ahora.toISOString(),
    updatedAt: ahora.toISOString(),
    ...overrides,
  };
};

describe('TASK-066-14 / ERP-UX-014: Alerta Turnos > 24h y Alcance Movimientos de Hoy vs Turno Actual', () => {
  const FECHA_REF_LOCAL = new Date(2026, 10, 21, 14, 0, 0, 0); // 21/11/2026 14:00 hora local

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(FECHA_REF_LOCAL);

    useAppStore.setState({ userRole: 'admin' });
    useAuthStore.setState({
      currentUser: { id: 'usr-admin-01', rol: 'admin', nombre: 'Admin Turnos' } as any,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. Helpers local-dates: respeta día calendario local sin desfase UTC en horarios nocturnos (8:00 PM vs 10:30 PM)', () => {
    const aperturaNoche = new Date(2026, 10, 21, 20, 0, 0, 0); // 21/11/2026 20:00 local (01:00 UTC del 22 en UTC-5)
    const consultaNoche = new Date(2026, 10, 21, 22, 30, 0, 0); // 21/11/2026 22:30 local

    expect(formatearFechaLocalDDMMAAAA(aperturaNoche)).toBe('21/11/2026');
    expect(esMismoDiaLocal(aperturaNoche, consultaNoche)).toBe(true);

    const res = evaluarAntiguedadTurno(aperturaNoche, consultaNoche);
    expect(res).toEqual({
      esTurnoAntiguo: false,
      esMismoDiaLocal: true,
      horasAbierto: 2.5,
      diasAbierto: 0,
      fechaAperturaFormateada: '21/11/2026',
      etiquetaDias: '0 días',
      nivelAlerta: 'none',
    });
  });

  it('2. Helper evaluarAntiguedadTurno: distingue umbral exacto de 24h vs >24h (warning) y >48h (critical)', () => {
    const exacto24h = new Date(2026, 10, 20, 14, 0, 0, 0);
    const res24 = evaluarAntiguedadTurno(exacto24h, FECHA_REF_LOCAL);
    expect(res24.esTurnoAntiguo).toBe(false);
    expect(res24.esMismoDiaLocal).toBe(false);
    expect(res24.nivelAlerta).toBe('none');

    const hace26h = new Date(2026, 10, 20, 12, 0, 0, 0);
    const res26 = evaluarAntiguedadTurno(hace26h, FECHA_REF_LOCAL);
    expect(res26.esTurnoAntiguo).toBe(true);
    expect(res26.diasAbierto).toBe(1);
    expect(res26.etiquetaDias).toBe('1 día');
    expect(res26.nivelAlerta).toBe('warning');
    expect(res26.fechaAperturaFormateada).toBe('20/11/2026');

    const hace74h = new Date(2026, 10, 18, 12, 0, 0, 0);
    const res74 = evaluarAntiguedadTurno(hace74h, FECHA_REF_LOCAL);
    expect(res74.esTurnoAntiguo).toBe(true);
    expect(res74.diasAbierto).toBe(3);
    expect(res74.etiquetaDias).toBe('3 días');
    expect(res74.nivelAlerta).toBe('critical');
    expect(res74.fechaAperturaFormateada).toBe('18/11/2026');
  });

  it('3. UI CashFlowView: turno abierto hoy (< 24h) NO muestra banner de alerta y mantiene "Movimientos de Hoy"', () => {
    const aperturaHoy = new Date(2026, 10, 21, 8, 0, 0, 0);
    const turno = crearTurno({ fechaApertura: aperturaHoy.toISOString() });

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(turno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);

    render(<CashFlowView />);

    expect(screen.queryByTestId('banner-turno-antiguo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('caja-alcance-toggle')).not.toBeInTheDocument();
    expect(screen.getByTestId('caja-movimientos-titulo')).toHaveTextContent('Movimientos de Hoy');
  });

  it('4. UI CashFlowView: turno abierto hace 3 días (> 48h) muestra banner alerta crítico y titula "Movimientos del Turno (desde DD/MM/AAAA)"', () => {
    const aperturaHace3Dias = new Date(2026, 10, 18, 9, 0, 0, 0);
    const turno = crearTurno({ fechaApertura: aperturaHace3Dias.toISOString() });

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(turno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);

    render(<CashFlowView />);

    const banner = screen.getByTestId('banner-turno-antiguo');
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveAttribute('role', 'alert');
    expect(banner).toHaveTextContent(/Turno abierto hace 3 días/i);
    expect(banner).toHaveTextContent('18/11/2026');

    expect(screen.getByTestId('caja-movimientos-titulo')).toHaveTextContent(
      'Movimientos del Turno (desde 18/11/2026)'
    );
  });

  it('5. UI CashFlowView: separación Turno Actual vs Movimientos de Hoy filtra la tabla sin alterar el resumen contable del turno', () => {
    const aperturaHace2Dias = new Date(2026, 10, 19, 8, 30, 0, 0);
    const turno = crearTurno({
      fechaApertura: aperturaHace2Dias.toISOString(),
      baseInicial: 100000,
      totalEfectivo: 165000,
      saldoTeoricoGlobal: 165000,
    });

    const movimientos: MovimientoCaja[] = [
      crearMovimiento({
        id: 'mov-base-19',
        tipo: 'INGRESO_BASE_INICIAL',
        monto: 100000,
        concepto: 'Apertura de caja - Base Inicial',
        createdAt: new Date(2026, 10, 19, 8, 30, 0, 0).toISOString(),
      }),
      crearMovimiento({
        id: 'mov-ayer-20',
        tipo: 'INGRESO_VENTA',
        monto: 40000,
        concepto: 'Venta de ayer #A1',
        createdAt: new Date(2026, 10, 20, 16, 0, 0, 0).toISOString(),
      }),
      crearMovimiento({
        id: 'mov-hoy-21',
        tipo: 'INGRESO_VENTA',
        monto: 25000,
        concepto: 'Venta de hoy #H1',
        createdAt: new Date(2026, 10, 21, 10, 15, 0, 0).toISOString(),
      }),
    ];

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(turno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue(movimientos);

    render(<CashFlowView />);

    // Por defecto está en Turno Actual: muestra los 3 movimientos
    expect(screen.getByTestId('caja-movimientos-titulo')).toHaveTextContent(
      'Movimientos del Turno (desde 19/11/2026)'
    );
    expect(screen.getByTestId('filtro-tab-TODO')).toHaveTextContent('Todo (3)');
    expect(screen.getByText('Venta de ayer #A1')).toBeInTheDocument();
    expect(screen.getByText('Venta de hoy #H1')).toBeInTheDocument();

    // Cambiar a Movimientos de Hoy
    fireEvent.click(screen.getByTestId('alcance-btn-hoy'));

    expect(screen.getByTestId('caja-movimientos-titulo')).toHaveTextContent('Movimientos de Hoy');
    expect(screen.getByTestId('filtro-tab-TODO')).toHaveTextContent('Todo (1)');
    expect(screen.queryByText('Venta de ayer #A1')).not.toBeInTheDocument();
    expect(screen.getByText('Venta de hoy #H1')).toBeInTheDocument();

    // Resumen contable del turno intacto (no afectado por el filtro de visualización "Hoy")
    expect(screen.getByTestId('resumen-base-inicial')).toHaveTextContent('$ 100.000');
    expect(screen.getByTestId('resumen-total-ingresos').textContent?.trim()).toBe('+$ 65.000');
    expect(screen.getByTestId('saldo-teorico-global')).toHaveTextContent('$ 165.000');
  });

  it('6. UI CashFlowView: turno abierto ayer (< 24h, ej. 16h abierto) no muestra alerta 24h pero sí titula Turno y muestra conmutador', () => {
    const aperturaAyerNoche = new Date(2026, 10, 20, 22, 0, 0, 0); // ayer 22:00 -> hoy 14:00 = 16h (< 24h)
    const turno = crearTurno({ fechaApertura: aperturaAyerNoche.toISOString() });

    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(turno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);

    render(<CashFlowView />);

    expect(screen.queryByTestId('banner-turno-antiguo')).not.toBeInTheDocument();
    expect(screen.getByTestId('caja-alcance-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('caja-movimientos-titulo')).toHaveTextContent(
      'Movimientos del Turno (desde 20/11/2026)'
    );
  });
});
