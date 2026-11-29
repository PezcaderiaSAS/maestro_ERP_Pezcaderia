import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CashFlowView, { resolveCashRegisterMode } from '../views/cash/CashFlowView';
import { cashService } from '../services/cashService';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import type { Caja, TurnoCaja } from '../types/cash.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
  },
}));

const mockWarehouseState = {
  bodegas: [{ id: 'bodega-1', nombre: 'Bodega Principal', activa: true }],
  getPrimaryBodega: () => ({ id: 'bodega-1', nombre: 'Bodega Principal' }),
};

vi.mock('../store/useWarehouseStore', () => ({
  useWarehouseStore: () => mockWarehouseState,
}));

const makeCaja = (id: string, nombre: string): Caja => ({
  id,
  bodegaId: 'Bodega Principal',
  nombre,
  tipo: 'MENOR',
  activa: true,
});

const makeTurno = (): TurnoCaja => ({
  id: 'TURNO-COH-1',
  cajaId: 'CAJA-1',
  branch_id: 'bodega-1',
  cajeroId: 'usr-admin-01',
  fechaApertura: new Date().toISOString(),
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
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

describe('TASK-066-28 (ERP-UX-028 / CH-TEN-05): Coherencia Caja Única vs Multi-Caja · [Sede]', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    mockWarehouseState.bodegas = [{ id: 'bodega-1', nombre: 'Bodega Principal', activa: true }];
    useAppStore.setState({ userRole: 'admin' });
    useAuthStore.setState({
      activeTenant: {
        id: 'tenant-03',
        razonSocial: 'Ferretería Josase S.A.S.',
        nit: '900.123.456-7',
        ciudad: 'Bucaramanga',
        telefono: '3001112233',
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
      currentUser: { id: 'usr-admin-01', rol: 'admin', nombre: 'Admin Sede' } as any,
    });
  });

  it('1. resolveCashRegisterMode resuelve Caja Única, Multi-Caja y override "single" sin contradicción', () => {
    const oneCaja = [makeCaja('CAJA-1', 'Caja Principal')];
    const twoCajas = [makeCaja('CAJA-1', 'Caja Principal'), makeCaja('CAJA-2', 'Caja Fuerte')];
    const oneBodega = [{ activa: true }];

    expect(resolveCashRegisterMode(oneCaja, oneBodega, 'auto')).toEqual({
      isSingleCashMode: true,
      isMultiCaja: false,
      showBodegaSelector: false,
      showCajaSelector: false,
      showTransferAction: false,
    });

    expect(resolveCashRegisterMode(twoCajas, oneBodega, 'auto')).toEqual({
      isSingleCashMode: false,
      isMultiCaja: true,
      showBodegaSelector: true,
      showCajaSelector: true,
      showTransferAction: true,
    });

    expect(resolveCashRegisterMode(twoCajas, oneBodega, 'single')).toEqual({
      isSingleCashMode: true,
      isMultiCaja: false,
      showBodegaSelector: false,
      showCajaSelector: false,
      showTransferAction: false,
    });
  });

  it('2. En modo Caja Única (1 bodega + 1 caja), muestra insignia "Caja Única", oculta selects y oculta traslado multi-caja (CH-TEN-05)', () => {
    vi.spyOn(cashService, 'getCajas').mockReturnValue([makeCaja('CAJA-1', 'Caja Principal')]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(makeTurno());
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);

    render(<CashFlowView />);

    expect(screen.getByTestId('badge-modo-caja')).toHaveTextContent('Caja Única');
    expect(screen.getByTestId('badge-modo-caja').textContent).not.toContain('Multi-Caja');
    expect(screen.getByTestId('caja-unica-context-badge')).toHaveTextContent('Bodega Principal · Caja Principal');
    expect(screen.queryByTestId('caja-header-selectors')).toBeNull();
    expect(screen.queryByTestId('btn-traslado-dinero')).toBeNull();
    expect(screen.queryByText(/Mover Plata entre Cajas/i)).toBeNull();
  });

  it('3. En modo Multi-Caja (2+ cajas activas), muestra "Multi-Caja · Bodega Principal", ambos selectores y botón de traslado', () => {
    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      makeCaja('CAJA-1', 'Caja POS Principal'),
      makeCaja('CAJA-2', 'Caja Fuerte'),
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(makeTurno());
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);

    render(<CashFlowView />);

    expect(screen.getByTestId('badge-modo-caja')).toHaveTextContent('Multi-Caja · Bodega Principal');
    expect(screen.getByTestId('caja-header-selectors')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Bodega Principal')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Caja POS Principal')).toBeInTheDocument();
    expect(screen.getByTestId('btn-traslado-dinero')).toBeInTheDocument();
    expect(screen.queryByTestId('caja-unica-context-badge')).toBeNull();
  });
});
