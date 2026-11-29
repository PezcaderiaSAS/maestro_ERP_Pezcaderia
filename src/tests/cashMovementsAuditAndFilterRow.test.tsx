import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import Swal from 'sweetalert2';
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

const makeTurno = (overrides: Partial<TurnoCaja> = {}): TurnoCaja => ({
  id: 'TURNO-AUD-1',
  cajaId: 'CAJA-1',
  branch_id: 'bodega-1',
  cajeroId: 'Carlos Cajero',
  fechaApertura: new Date().toISOString(),
  fechaCierre: null,
  baseInicial: 100000,
  totalEfectivo: 130000,
  totalDatafono: 0,
  totalTransferencias: 0,
  saldoTeoricoGlobal: 130000,
  saldoFisicoEfectivo: null,
  diferenciaEfectivo: null,
  estado: 'ABIERTO',
  justificacion: null,
  createdBy: 'Carlos Cajero',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

const makeMov = (overrides: Partial<MovimientoCaja>): MovimientoCaja => ({
  id: 'mov-aud-1',
  turnoId: 'TURNO-AUD-1',
  cajaId: 'CAJA-1',
  branch_id: 'bodega-1',
  tipo: 'INGRESO_VENTA',
  metodoPago: 'EFECTIVO',
  monto: 50000,
  concepto: 'Venta POS Mostrador',
  referenciaId: null,
  createdBy: 'Diego Díaz',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

describe('TASK-066-27 (ERP-UX-027): Columnas de Auditoría en Movimientos y Filtros en 1 Sola Fila', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'admin' });
    useAuthStore.setState({
      currentUser: { id: 'usr-admin-01', rol: 'admin', nombre: 'Admin Auditoría' } as any,
    });
    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
  });

  it('1. Renderiza las 7 columnas de auditoría conservando min-w-[500px] y contenedor overflow-x-auto', () => {
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(makeTurno());
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([
      makeMov({ id: 'm-1', referenciaId: 'FAC-1001' }),
    ]);

    render(<CashFlowView />);

    const container = screen.getByTestId('caja-movimientos-container');
    const table = screen.getByTestId('caja-movimientos-table');
    expect(container.className).toContain('overflow-x-auto');
    expect(container.className).toContain('w-full');
    expect(table.className).toContain('min-w-[500px]');

    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent?.trim());
    expect(headers).toEqual(['Hora', 'Categoría', 'Detalle', 'Cajero', 'N° Soporte', 'Monto', 'Acciones']);
  });

  it('2. Muestra Cajero responsable y N° Soporte desde referenciaId, metadata.numeroGuia o fallback "Sin soporte"', () => {
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(makeTurno());
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([
      makeMov({
        id: 'm-ref',
        referenciaId: 'FAC-2026-088',
        createdBy: 'Yurgen Admin',
      }),
      makeMov({
        id: 'm-guia',
        tipo: 'EGRESO_GASTO',
        referenciaId: null,
        createdBy: '',
        metadata: { cajeroNombre: 'Laura Caja', numeroGuia: 'GUIA-7741' },
        concepto: 'Flete proveedor',
        monto: 20000,
      }),
      makeMov({
        id: 'm-none',
        referenciaId: null,
        createdBy: '',
        metadata: undefined,
        concepto: 'Ajuste menor',
        monto: 5000,
      }),
    ]);

    render(<CashFlowView />);

    expect(screen.getByTestId('mov-cajero-m-ref')).toHaveTextContent('Yurgen Admin');
    expect(screen.getByTestId('mov-soporte-m-ref')).toHaveTextContent('FAC-2026-088');

    expect(screen.getByTestId('mov-cajero-m-guia')).toHaveTextContent('Laura Caja');
    expect(screen.getByTestId('mov-soporte-m-guia')).toHaveTextContent('GUIA-7741');

    expect(screen.getByTestId('mov-cajero-m-none')).toHaveTextContent('Carlos Cajero');
    expect(screen.getByTestId('mov-soporte-m-none')).toHaveTextContent('Sin soporte');
  });

  it('3. Botón de detalle de auditoría (>= 44px) abre ficha completa en SweetAlert2', () => {
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(makeTurno());
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([
      makeMov({
        id: 'm-audit-9',
        referenciaId: 'COMP-9901',
        createdBy: 'Sofía Cajera',
        concepto: 'Pago transporte puerto',
        tipo: 'EGRESO_GASTO',
        monto: 45000,
      }),
    ]);

    render(<CashFlowView />);

    const btnAudit = screen.getByTestId('btn-ver-auditoria-m-audit-9');
    expect(btnAudit.className).toContain('min-h-[44px]');
    expect(btnAudit.className).toContain('min-w-[44px]');

    fireEvent.click(btnAudit);

    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Auditoría de Movimiento',
        html: expect.stringContaining('Sofía Cajera'),
      })
    );
    const callArg = (Swal.fire as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArg.html).toContain('COMP-9901');
    expect(callArg.html).toContain('Pago transporte puerto');
    expect(callArg.html).toContain('-$ 45.000 COP');
  });

  it('4. Barra de filtros caja-filtro-tabs usa una sola fila horizontal sin quiebres ni botones huérfanos', () => {
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(makeTurno());
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([
      makeMov({
        id: 'm-cat-1',
        tipo: 'EGRESO_GASTO',
        categoriaEgreso: 'Cafetería',
        concepto: 'Insumos café',
        monto: 12000,
      }),
      makeMov({
        id: 'm-cat-2',
        tipo: 'EGRESO_GASTO',
        categoriaEgreso: 'Aseo',
        concepto: 'Detergente',
        monto: 8000,
      }),
    ]);

    render(<CashFlowView />);

    const tabsContainer = screen.getByTestId('caja-filtro-tabs');
    expect(tabsContainer.className).toContain('flex-nowrap');
    expect(tabsContainer.className).toContain('overflow-x-auto');
    expect(tabsContainer.className).not.toContain('flex-wrap');

    const tabs = within(tabsContainer).getAllByRole('button');
    expect(tabs.length).toBeGreaterThanOrEqual(5);
    tabs.forEach((tab) => {
      expect(tab.className).toContain('whitespace-nowrap');
      expect(tab.className).toContain('shrink-0');
      expect(tab.className).toContain('min-h-[44px]');
    });
  });
});
