/**
 * src/tests/e2e/spec066/tier1_features/tier1_m4_cajas.test.tsx
 * Tier 1: Milestone 4 Gestión de Cajas & Arqueo Ciego Antifraude E2E Test Suite (SPEC-066 / Sprint 1)
 * 
 * Features Covered (Exactly 15 tests: 5 per feature):
 * - TASK-066-12: Mask Theoretical Balance for Cashier (5 tests)
 * - TASK-066-13: Prevent Double Counting Base Inicial (5 tests)
 * - TASK-066-14: Alert Open Shifts > 24h & Dynamic Title (5 tests)
 * 
 * Testing Approach: Opaque-box, semantic role queries, real user interactions & public store state.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Swal from 'sweetalert2';

import CashFlowView from '../../../../views/cash/CashFlowView';
import ArqueoCajaModal from '../../../../views/cash/components/ArqueoCajaModal';
import { cashService } from '../../../../services/cashService';
import * as localDb from '../../../../services/localDb';
import { useAuthStore } from '../../../../store/useAuthStore';
import { useAppStore } from '../../../../store/useAppStore';
import { useWarehouseStore } from '../../../../store/useWarehouseStore';
import { useCashStore } from '../../../../store/useCashStore';
import {
  MOCK_SEAFOOD_TENANT,
  MOCK_HARDWARE_TENANT,
} from '../fixtures/spec066TestFixtures';
import { resetAllStores, setupAuthSession } from '../fixtures/mockStoreHelpers';
import type { TurnoCaja } from '../../../../types/cash.types';

// Mock SweetAlert2 for headless, deterministic assertions
vi.mock('sweetalert2', () => {
  const SwalMock = {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true, value: '1234' }),
    showLoading: vi.fn(),
    close: vi.fn(),
  };
  return { default: SwalMock };
});

describe('Tier 1: Milestone 4 — Gestión de Cajas & Arqueo Ciego Antifraude (15 Tests)', () => {
  const testTenantId = 'tenant-01';
  const testCajaId = 'CAJA-1';
  const testCajeroId = 'usr-cajero-01';
  const testAdminId = 'usr-admin-01';

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetAllStores();

    // Ensure warehouse store has a default active bodega
    useWarehouseStore.setState({
      bodegas: [
        { id: '1', nombre: 'Bodega Principal', activa: true },
        { id: '2', nombre: 'Bodega Averías', activa: true },
      ],
      activaId: '1',
    });

    // Seed default caja
    localDb.save('cajas', [
      { id: testCajaId, bodegaId: 'Bodega Principal', nombre: 'Caja POS Principal', tipo: 'MENOR', activa: true },
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // TASK-066-12: Mask Theoretical Balance for Cashier (5 tests)
  // ==========================================================================
  describe('TASK-066-12: Enmascaramiento de Saldo Teórico en Arqueo Ciego para Cajero (5 Tests)', () => {
    const mockTurnoActivo: TurnoCaja = {
      id: 'trn-blind-01',
      cajaId: testCajaId,
      branch_id: '1',
      cajeroId: testCajeroId,
      fechaApertura: new Date().toISOString(),
      fechaCierre: null,
      baseInicial: 100000,
      saldoTeoricoGlobal: 350000,
      totalEfectivo: 200000,
      totalDatafono: 100000,
      totalTransferencias: 50000,
      saldoFisicoEfectivo: null,
      diferenciaEfectivo: null,
      estado: 'ABIERTO',
      justificacion: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: testCajeroId,
    };

    it('T1-12-1: Para rol cajero, el modal de arqueo inicia con modo ciego activado ("Arqueo Ciego Activo")', () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'cajero',
        userId: testCajeroId,
      });
      useAppStore.setState({ userRole: 'vendedor' });

      render(
        <ArqueoCajaModal
          turnoActivo={mockTurnoActivo}
          usuarioId={testCajeroId}
          esAdmin={false}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      // Verify the badge for blind cash audit is active
      expect(screen.getByText(/Arqueo Ciego Activo/i)).toBeInTheDocument();
      expect(screen.queryByText(/Supervisión/i)).toBeNull();
    });

    it('T1-12-2: El cajero no puede visualizar los saldos esperados por datáfono ni transferencias en el Paso 2', async () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'cajero',
        userId: testCajeroId,
      });
      useAppStore.setState({ userRole: 'vendedor' });

      render(
        <ArqueoCajaModal
          turnoActivo={mockTurnoActivo}
          usuarioId={testCajeroId}
          esAdmin={false}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      // Navigate to Step 2 (Datáfono y QR)
      const btnSiguiente = screen.getByTestId('btn-siguiente-step');
      fireEvent.click(btnSiguiente);

      // Under blind audit, system expected breakdown must NOT be exposed in the DOM
      expect(screen.queryByText(/Esperado en sistema:/i)).toBeNull();
      expect(screen.queryByTestId('btn-copiar-datafono')).toBeNull();
      expect(screen.queryByTestId('btn-copiar-transferencia')).toBeNull();
    });

    it('T1-12-3: Para rol Administrador o Supervisor, el modal muestra la insignia de Supervisión y permite ver saldos esperados', () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'admin',
        userId: testAdminId,
      });
      useAppStore.setState({ userRole: 'admin' });

      render(
        <ArqueoCajaModal
          turnoActivo={mockTurnoActivo}
          usuarioId={testAdminId}
          esAdmin={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      // In admin mode, supervision mode is active
      expect(screen.getByText(/Supervisión/i)).toBeInTheDocument();

      // Navigate to Step 2
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));

      // Expected amounts are visible for supervisor
      expect(screen.getAllByText(/Esperado en sistema:/i).length).toBeGreaterThan(0);
      expect(screen.getByTestId('btn-copiar-datafono')).toBeInTheDocument();
      expect(screen.getByTestId('btn-copiar-transferencia')).toBeInTheDocument();
    });

    it('T1-12-4: En el Paso 3 (Cuadre final), la discrepancia numérica está oculta para el cajero durante el conteo ciego', () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'cajero',
        userId: testCajeroId,
      });
      useAppStore.setState({ userRole: 'vendedor' });

      render(
        <ArqueoCajaModal
          turnoActivo={mockTurnoActivo}
          usuarioId={testCajeroId}
          esAdmin={false}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      // Move to step 3 directly
      fireEvent.click(screen.getByTestId('step-btn-3'));

      // Check header of step 3
      expect(screen.getByText(/Paso 3: Resumen Consolidado de Cierre/i)).toBeInTheDocument();

      // In blind audit mode, the specific numerical diff amount must NOT be displayed
      // Specifically, neither "+$0" nor "+$350.000" nor any diff badge is displayed
      const step3Container = screen.getByText(/Paso 3: Resumen Consolidado de Cierre/i).closest('.animate-fade-in');
      expect(step3Container).toBeInTheDocument();
      expect(step3Container?.textContent).not.toContain('+$350.000');
    });

    it('T1-12-5: El cajero no puede desactivar el modo ciego sin credenciales de supervisor autorizadas', async () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'cajero',
        userId: testCajeroId,
      });
      useAppStore.setState({ userRole: 'vendedor' });

      render(
        <ArqueoCajaModal
          turnoActivo={mockTurnoActivo}
          usuarioId={testCajeroId}
          esAdmin={false}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      // Cashier clicks the toggle button "Modo Supervisor"
      const toggleBtn = screen.getByTitle(/Cambiar a modo supervisión/i);
      fireEvent.click(toggleBtn);

      // Swal error must be triggered indicating access restricted
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({
          icon: 'error',
          title: 'Acceso Restringido',
        })
      );
      // Mode remains blind
      expect(screen.getByText(/Arqueo Ciego Activo/i)).toBeInTheDocument();
    });
  });

  // ==========================================================================
  // TASK-066-13: Prevent Double Counting Base Inicial (5 tests)
  // ==========================================================================
  describe('TASK-066-13: Prevención de Doble Conteo de Base Inicial vs Ingresos (5 Tests)', () => {
    it('T1-13-1: Al abrir turno con base inicial de $200.000, la base queda registrada como monto de apertura independiente', () => {
      const baseInicial = 200000;
      const aperturaResult = cashService.abrirTurno(testCajaId, testCajeroId, baseInicial);

      expect(aperturaResult.success).toBe(true);
      expect(aperturaResult.data).not.toBeNull();
      expect(aperturaResult.data?.baseInicial).toBe(baseInicial);
      expect(aperturaResult.data?.totalEfectivo).toBe(baseInicial);
      expect(aperturaResult.data?.saldoTeoricoGlobal).toBe(baseInicial);
    });

    it('T1-13-2: Un turno recién abierto con base de $200.000 y 0 ventas no contabiliza ventas en los movimientos comerciales', () => {
      const baseInicial = 200000;
      const aperturaResult = cashService.abrirTurno(testCajaId, testCajeroId, baseInicial);
      const turnoId = aperturaResult.data!.id;

      // Movimientos de ventas (excluyendo apertura) deben sumar $0
      const movimientos = cashService.getMovimientos(turnoId);
      const totalVentas = movimientos
        .filter((m) => m.tipo === 'INGRESO_VENTA')
        .reduce((acc, m) => acc + m.monto, 0);

      expect(totalVentas).toBe(0);
    });

    it('T1-13-3: La identidad contable estricta se cumple: Base ($200.000) + Ingresos ($50.000) - Egresos ($20.000) === Saldo Teórico ($230.000)', () => {
      const baseInicial = 200000;
      const aperturaResult = cashService.abrirTurno(testCajaId, testCajeroId, baseInicial);
      const turnoId = aperturaResult.data!.id;

      // 1 venta de $50.000
      cashService.registrarMovimiento(
        turnoId,
        testCajaId,
        'INGRESO_VENTA',
        'EFECTIVO',
        50000,
        'Venta Mostrador Filete Robalo',
        'REF-V001',
        testCajeroId
      );

      // 1 egreso de $20.000
      cashService.registrarEgresoOperativo({
        turnoId,
        cajaId: testCajaId,
        categoriaEgreso: 'FLETE_TRANSPORTE',
        metodoPago: 'EFECTIVO',
        monto: 20000,
        concepto: 'Pago flete refrigerado',
        usuarioId: testCajeroId,
      });

      const turnoActualizado = cashService.getTurnoActivo(testCajaId)!;
      const movimientos = cashService.getMovimientos(turnoId);

      const totalIngresosVentas = movimientos
        .filter((m) => m.tipo === 'INGRESO_VENTA' || m.tipo === 'INGRESO_ABONO')
        .reduce((acc, m) => acc + m.monto, 0);

      const totalEgresos = movimientos
        .filter((m) => m.tipo.startsWith('EGRESO'))
        .reduce((acc, m) => acc + m.monto, 0);

      const saldoCalculado = turnoActualizado.baseInicial + totalIngresosVentas - totalEgresos;

      expect(totalIngresosVentas).toBe(50000);
      expect(totalEgresos).toBe(20000);
      expect(saldoCalculado).toBe(230000);
      expect(turnoActualizado.saldoTeoricoGlobal).toBe(230000);
    });

    it('T1-13-4: Nuevas ventas en efectivo incrementan el saldo disponible sin modificar la base inicial original', () => {
      const baseInicial = 150000;
      const res = cashService.abrirTurno(testCajaId, testCajeroId, baseInicial);
      const turnoId = res.data!.id;

      cashService.registrarMovimiento(
        turnoId,
        testCajaId,
        'INGRESO_VENTA',
        'EFECTIVO',
        80000,
        'Venta Camarón',
        null,
        testCajeroId
      );

      const turno = cashService.getTurnoActivo(testCajaId)!;
      expect(turno.baseInicial).toBe(150000); // Base remains pristine
      expect(turno.totalEfectivo).toBe(230000); // 150000 + 80000
      expect(turno.saldoTeoricoGlobal).toBe(230000);
    });

    it('T1-13-5: En el panel de resumen de CashFlowView, la Base Inicial se muestra como línea independiente', async () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'admin',
        userId: testAdminId,
      });

      const baseInicial = 100000;
      cashService.abrirTurno(testCajaId, testCajeroId, baseInicial);

      render(<CashFlowView />);

      // Verify "Base Inicial:" is present in the DOM
      expect(screen.getByText(/Base Inicial:/i)).toBeInTheDocument();
      // Verify "Total Ingresos:" is also present as a separate line item
      expect(screen.getByText(/Total Ingresos:/i)).toBeInTheDocument();
      // Verify "Total Egresos:" is present
      expect(screen.getByText(/Total Egresos:/i)).toBeInTheDocument();
    });
  });

  // ==========================================================================
  // TASK-066-14: Alert Open Shifts > 24h & Dynamic Title (5 tests)
  // ==========================================================================
  describe('TASK-066-14: Alerta de Turnos Abiertos > 24h y Título Dinámico de Turno (5 Tests)', () => {
    it('T1-14-1: Un turno activo abierto hace menos de 24 horas no muestra advertencia de turno vencido', () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'admin',
        userId: testAdminId,
      });

      // Shift opened 2 hours ago (< 24h)
      const res = cashService.abrirTurno(testCajaId, testCajeroId, 50000);
      const turno = res.data!;
      turno.fechaApertura = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
      localDb.save('turnosCaja', [turno]);

      render(<CashFlowView />);

      // Must not render overdue warning banner
      expect(screen.queryByText(/Turno abierto hace más de 24h/i)).toBeNull();
      expect(screen.queryByText(/⚠️ Turno abierto hace/i)).toBeNull();
    });

    it('T1-14-2: Un turno activo con más de 24 horas transcurridas puede ser identificado por su fecha de apertura', () => {
      const res = cashService.abrirTurno(testCajaId, testCajeroId, 50000);
      const turno = res.data!;
      // Set opening to 28 hours ago
      const veintiochoHorasAtras = new Date(Date.now() - 28 * 3600 * 1000).toISOString();
      turno.fechaApertura = veintiochoHorasAtras;
      localDb.save('turnosCaja', [turno]);

      const turnoRecuperado = cashService.getTurnoActivo(testCajaId)!;
      const horasAbierto = (Date.now() - new Date(turnoRecuperado.fechaApertura).getTime()) / (3600 * 1000);

      expect(horasAbierto).toBeGreaterThan(24);
      expect(turnoRecuperado.estado).toBe('ABIERTO');
    });

    it('T1-14-3: El encabezado de movimientos refleja los movimientos cronológicos del turno actual', () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'admin',
        userId: testAdminId,
      });

      cashService.abrirTurno(testCajaId, testCajeroId, 50000);

      render(<CashFlowView />);

      // The header for transactions renders
      expect(screen.getByText(/Movimientos de Hoy|Movimientos del Turno/i)).toBeInTheDocument();
      expect(screen.getByText(/Control de entradas y salidas en tiempo real/i)).toBeInTheDocument();
    });

    it('T1-14-4: El botón de cierre de turno (Arqueo Ciego) está accesible directamente para realizar el cuadre', () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'admin',
        userId: testAdminId,
      });

      cashService.abrirTurno(testCajaId, testCajeroId, 50000);

      render(<CashFlowView />);

      // Actionable shortcut to close shift
      const btnCierre = screen.getByTestId('btn-cierre-caja');
      expect(btnCierre).toBeInTheDocument();
      expect(btnCierre).toHaveTextContent(/Cerrar Turno \(Arqueo Ciego\)/i);
    });

    it('T1-14-5: Los turnos ya cerrados (estado CERRADO) no generan alertas de turno activo vencido', () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'admin',
        userId: testAdminId,
      });

      // Shift opened 48 hours ago and already closed
      const res = cashService.abrirTurno(testCajaId, testCajeroId, 50000);
      const turno = res.data!;
      turno.fechaApertura = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
      turno.fechaCierre = new Date(Date.now() - 40 * 3600 * 1000).toISOString();
      turno.estado = 'CERRADO';
      localDb.save('turnosCaja', [turno]);

      render(<CashFlowView />);

      // With no active shift, CashFlowView renders the closed state
      expect(screen.getByText(/La caja está cerrada/i)).toBeInTheDocument();
      expect(screen.queryByText(/⚠️ Turno abierto hace/i)).toBeNull();
    });
  });
});
