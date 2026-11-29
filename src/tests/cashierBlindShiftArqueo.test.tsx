// src/tests/cashierBlindShiftArqueo.test.tsx
// Test Suite TDD para TASK-066-12 / ERP-UX-012: Ocultar Saldo Teórico Global para rol Cajero durante Arqueo Ciego

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CashFlowView from '../views/cash/CashFlowView';
import ArqueoCajaModal from '../views/cash/components/ArqueoCajaModal';
import { cashService } from '../services/cashService';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import type { TurnoCaja } from '../types/cash.types';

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

describe('TASK-066-12 / ERP-UX-012: Enmascaramiento de Saldo Teórico y Arqueo Ciego para Rol Cajero', () => {
  const mockTurno: TurnoCaja = {
    id: 'TURNO-TEST-1234',
    cajaId: 'CAJA-1',
    branch_id: 'bodega-1',
    cajeroId: 'usr-cajero-01',
    fechaApertura: new Date().toISOString(),
    fechaCierre: null,
    baseInicial: 100000,
    totalEfectivo: 100000,
    totalDatafono: 30000,
    totalTransferencias: 20000,
    saldoTeoricoGlobal: 150000,
    saldoFisicoEfectivo: null,
    diferenciaEfectivo: null,
    estado: 'ABIERTO',
    justificacion: null,
    createdBy: 'usr-cajero-01',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(cashService, 'getCajas').mockReturnValue([
      { id: 'CAJA-1', bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
    vi.spyOn(cashService, 'getTurnoActivo').mockReturnValue(mockTurno);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);
  });

  describe('1. CashFlowView: Enmascaramiento de Saldo Teórico Global y Medios de Pago', () => {
    it('debe enmascarar el saldo teórico con "$ ••••••" y no exponerlo en el DOM para el rol cajero', () => {
      useAppStore.setState({ userRole: 'cajero' as any });
      useAuthStore.setState({
        currentUser: { id: 'usr-cajero-01', rol: 'cajero' as any, nombre: 'Carlos Cajero' } as any,
      });

      render(<CashFlowView />);

      const saldoTeoricoEl = screen.getByTestId('saldo-teorico-global');
      expect(saldoTeoricoEl).toHaveTextContent('$ ••••••');
      expect(saldoTeoricoEl).not.toHaveTextContent('150.000');

      // Los subtotales de efectivo, datáfono y transferencia también deben estar enmascarados
      expect(screen.getByTestId('desglose-efectivo')).toHaveTextContent('$ ••••••');
      expect(screen.getByTestId('desglose-datafono')).toHaveTextContent('$ ••••••');
      expect(screen.getByTestId('desglose-transferencias')).toHaveTextContent('$ ••••••');
    });

    it('debe mostrar el saldo teórico completo visible en el DOM para el rol admin o supervisor', () => {
      useAppStore.setState({ userRole: 'admin' });
      useAuthStore.setState({
        currentUser: { id: 'usr-admin-01', rol: 'admin', nombre: 'Don Fernando Admin' } as any,
      });

      render(<CashFlowView />);

      const saldoTeoricoEl = screen.getByTestId('saldo-teorico-global');
      expect(saldoTeoricoEl).toHaveTextContent('$ 150.000');

      expect(screen.getByTestId('desglose-efectivo')).toHaveTextContent('$ 100.000');
      expect(screen.getByTestId('desglose-datafono')).toHaveTextContent('$ 30.000');
      expect(screen.getByTestId('desglose-transferencias')).toHaveTextContent('$ 20.000');
    });
  });

  describe('2. ArqueoCajaModal: Arqueo Ciego estricto para Cajero vs Modo Supervisión para Admin', () => {
    it('para rol cajero (esAdmin=false), el paso 3 no debe exponer el cálculo de descuadre ni el semáforo de saldo esperado', () => {
      useAppStore.setState({ userRole: 'cajero' as any });
      useAuthStore.setState({
        currentUser: { id: 'usr-cajero-01', rol: 'cajero' as any, nombre: 'Carlos Cajero' } as any,
      });

      render(
        <ArqueoCajaModal
          turnoActivo={mockTurno}
          usuarioId="usr-cajero-01"
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          esAdmin={false}
        />
      );

      // Navegar al paso 2 y luego al paso 3
      fireEvent.click(screen.getByTestId('step-btn-2'));
      fireEvent.click(screen.getByTestId('step-btn-3'));

      // Debe mostrar el banner neutro de Arqueo Ciego Activo
      const bannerInfo = screen.getByTestId('banner-arqueo-ciego-info');
      expect(bannerInfo).toBeInTheDocument();
      expect(bannerInfo).toHaveTextContent(/Arqueo Ciego Activo/i);

      // No debe exponer el semáforo de descuadre para admin
      expect(screen.queryByTestId('semaforo-descuadre-admin')).not.toBeInTheDocument();
      expect(screen.queryByText(/Cuadre Válido/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Descuadre Detectado Fuera de Tolerancia/i)).not.toBeInTheDocument();
    });

    it('para rol admin (esAdmin=true), el paso 3 debe exponer el semáforo de descuadre y balance auditado', () => {
      useAppStore.setState({ userRole: 'admin' });
      useAuthStore.setState({
        currentUser: { id: 'usr-admin-01', rol: 'admin', nombre: 'Don Fernando Admin' } as any,
      });

      render(
        <ArqueoCajaModal
          turnoActivo={mockTurno}
          usuarioId="usr-admin-01"
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          esAdmin={true}
        />
      );

      // Navegar directamente al paso 3
      fireEvent.click(screen.getByTestId('step-btn-3'));

      // El admin sí ve el semáforo de descuadre
      expect(screen.getByTestId('semaforo-descuadre-admin')).toBeInTheDocument();
      expect(screen.queryByTestId('banner-arqueo-ciego-info')).not.toBeInTheDocument();
    });
  });
});
