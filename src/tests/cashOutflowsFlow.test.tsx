import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import Swal from 'sweetalert2';
import CashFlowView from '../views/cash/CashFlowView';
import { RegisterCashOutflowModal } from '../views/cash/components/RegisterCashOutflowModal';
import { CashFlowPanel } from '../views/cash/components/CashFlowPanel';
import ArqueoCajaModal from '../views/cash/components/ArqueoCajaModal';
import { cashService } from '../services/cashService';
import {
  cashFlowService,
  calcularFlujoCajaTurno,
  calcularDiferenciaArqueo,
  getCajaMovimientosTurno,
} from '../services/cashFlowService';
import { cashOutflowZodSchema, NIIF_OUTFLOW_CATEGORIES } from '../schemas/cashOutflow.schema';
import { useCashStore } from '../store/useCashStore';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { useInventoryStore } from '../store/useInventoryStore';

const TENANT_JOSASE_ID = 'tenant-03';
const TENANT_JOSASE = {
  id: TENANT_JOSASE_ID,
  nombre: 'Ferretería Josase',
  razonSocial: 'FERRETERÍA JOSASE S.A.S.',
  nit: '900111222-3',
  rubro: 'ferreteria',
  plan: 'ENTERPRISE',
  activo: true,
};

function parseDigitsCOP(text: string | null | undefined): number {
  if (!text) return 0;
  const isNegative = text.includes('-');
  const digits = text.replace(/[^\d]/g, '');
  const num = digits ? Number(digits) : 0;
  return isNegative ? -num : num;
}

describe('TAREA 03 — Registro de Gastos, Salidas de Dinero, Flujo de Caja, Anulación ADMIN y Arqueo', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    useAuthStore.setState({
      status: 'authenticated',
      activeTenant: TENANT_JOSASE as any,
      currentUser: {
        id: 'admin-josase-01',
        nombre: 'Administrador Josase',
        email: 'admin@josase.co',
        rol: 'admin',
        tenantId: TENANT_JOSASE_ID,
      } as any,
    });
    useAppStore.setState({
      userRole: 'admin',
      currentUser: {
        empleadoId: 'admin-josase-01',
        nombre: 'Administrador Josase',
        identificacion: '900001',
        cargo: 'ADMINISTRADOR',
        rol: 'admin',
        turnoIniciadoAt: new Date().toISOString(),
      } as any,
    });
    useWarehouseStore.setState({
      bodegas: [{ id: 'b-1', nombre: 'Bodega Principal', activa: true } as any],
      activaId: 'b-1',
    });
    useInventoryStore.getState().reset();

    cashService.setTenantId(TENANT_JOSASE_ID);
    useCashStore.getState().reset();
    cashService.guardarCaja({
      id: 'CAJA-1',
      bodegaId: 'b-1',
      nombre: 'Caja Principal',
      tipo: 'MENOR',
      activa: true,
    });

    vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: true } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('1. Barra Persistente sin Turno Activo y Validaciones de Modal', () => {
    it('muestra la barra persistente con Flujo de Caja y deshabilita - Registrar Gasto / Salida cuando !turnoActivo', () => {
      render(<CashFlowView />);

      expect(screen.getByTestId('tab-caja-flujo')).toBeInTheDocument();
      const btnSalida = screen.getByTestId('btn-registrar-gasto-salida');
      expect(btnSalida).toBeInTheDocument();
      expect(btnSalida).toBeDisabled();
      expect(btnSalida).toHaveAttribute('title', 'Abre un turno de caja para registrar movimientos');
      expect(btnSalida).toHaveAttribute('aria-label', 'Abre un turno de caja para registrar movimientos');
    });

    it('valida esquema Zod y muestra advertencia de sobregiro permitiendo continuar cuando blockCashOverdraft no está activo', async () => {
      // Validación Zod pura
      expect(
        cashOutflowZodSchema.safeParse({
          tipoMovimiento: 'GASTO_OPERATIVO',
          monto: 0,
          medioPago: 'EFECTIVO',
          categoriaGasto: NIIF_OUTFLOW_CATEGORIES[0],
          concepto: 'Concepto válido',
        }).success
      ).toBe(false);

      expect(
        cashOutflowZodSchema.safeParse({
          tipoMovimiento: 'GASTO_OPERATIVO',
          monto: 15000,
          medioPago: 'EFECTIVO',
          categoriaGasto: NIIF_OUTFLOW_CATEGORIES[0],
          concepto: 'abc',
        }).success
      ).toBe(false);

      const turnoRes = cashService.abrirTurno('CAJA-1', 'admin-josase-01', 20000);
      const turno = turnoRes.data!;
      useCashStore.getState().syncTurnoFromService(turno, TENANT_JOSASE_ID);

      const onSuccess = vi.fn();
      const onClose = vi.fn();
      render(
        <RegisterCashOutflowModal
          isOpen
          onClose={onClose}
          onSuccess={onSuccess}
          turnoActivo={turno}
          tenantId={TENANT_JOSASE_ID}
          efectivoTeoricoActual={20000}
        />
      );

      // Medio de pago por defecto = EFECTIVO
      expect((screen.getByTestId('outflow-medio-pago') as HTMLSelectElement).value).toBe('EFECTIVO');

      // Intentar enviar vacío -> muestra errores de validación
      fireEvent.click(screen.getByTestId('btn-submit-cash-outflow'));
      expect(screen.getByTestId('error-monto')).toBeInTheDocument();
      expect(screen.getByTestId('error-categoriaGasto')).toBeInTheDocument();
      expect(screen.getByTestId('error-concepto')).toBeInTheDocument();

      // Monto superior al teórico (35.000 > 20.000) -> muestra advertencia pero permite continuar
      fireEvent.change(screen.getByTestId('outflow-monto'), { target: { value: '35000' } });
      expect(screen.getByTestId('outflow-overdraft-warning')).toBeInTheDocument();

      fireEvent.change(screen.getByTestId('outflow-categoria-gasto'), {
        target: { value: NIIF_OUTFLOW_CATEGORIES[3] },
      });
      fireEvent.change(screen.getByTestId('outflow-concepto'), {
        target: { value: 'Pago acarreo urgente mercancía' },
      });

      const submitBtn = screen.getByTestId('btn-submit-cash-outflow');
      expect(submitBtn).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(submitBtn);
      });

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalledTimes(1);
      });
      expect(onSuccess.mock.calls[0][0].monto).toBe(35000);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('2. Egreso $25.000 Efectivo, Salida Transferencia y Anulación Exclusiva ADMIN en Vivo', () => {
    it('actualiza KPIs sin recargar ($25k efectivo, transferencia y anulación ADMIN con recálculo inmediato)', async () => {
      const turnoRes = cashService.abrirTurno('CAJA-1', 'admin-josase-01', 100000);
      const turno = turnoRes.data!;
      useCashStore.getState().syncTurnoFromService(turno, TENANT_JOSASE_ID);

      render(<CashFlowView />);

      await waitFor(() => {
        expect(screen.getByTestId('cash-flow-panel')).toBeInTheDocument();
      });

      expect(parseDigitsCOP(screen.getByTestId('kpi-base-inicial').textContent)).toBe(100000);
      expect(parseDigitsCOP(screen.getByTestId('kpi-total-egresos').textContent)).toBe(0);
      expect(parseDigitsCOP(screen.getByTestId('kpi-efectivo-teorico').textContent)).toBe(100000);

      // 1. Registrar salida en EFECTIVO de $25.000
      fireEvent.click(screen.getByTestId('btn-registrar-gasto-salida'));
      expect(screen.getByTestId('register-cash-outflow-modal')).toBeInTheDocument();

      fireEvent.change(screen.getByTestId('outflow-tipo-movimiento'), {
        target: { value: 'GASTO_OPERATIVO' },
      });
      fireEvent.change(screen.getByTestId('outflow-monto'), { target: { value: '25000' } });
      fireEvent.change(screen.getByTestId('outflow-medio-pago'), { target: { value: 'EFECTIVO' } });
      fireEvent.change(screen.getByTestId('outflow-categoria-gasto'), {
        target: { value: NIIF_OUTFLOW_CATEGORIES[3] },
      });
      fireEvent.change(screen.getByTestId('outflow-tercero-nombre'), {
        target: { value: 'Transportes del Norte' },
      });
      fireEvent.change(screen.getByTestId('outflow-concepto'), {
        target: { value: 'Flete entrega materiales obra' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('btn-submit-cash-outflow'));
      });

      // Verificación sin recargar página: +$25.000 en salidas, -$25.000 en efectivo teórico (100k -> 75k)
      await waitFor(() => {
        expect(parseDigitsCOP(screen.getByTestId('kpi-total-egresos').textContent)).toBe(25000);
      });
      expect(parseDigitsCOP(screen.getByTestId('kpi-efectivo-teorico').textContent)).toBe(75000);
      expect(parseDigitsCOP(screen.getByTestId('kpi-flujo-neto').textContent)).toBe(-25000);
      expect(useCashStore.getState().flujoCajaResumen.efectivoTeoricoEnCaja).toBe(75000);
      expect(cashService.getTurnoActivo('CAJA-1')?.totalEfectivo).toBe(75000);

      // 2. Registrar salida por TRANSFERENCIA de $15.000
      fireEvent.click(screen.getByTestId('btn-registrar-gasto-salida'));
      fireEvent.change(screen.getByTestId('outflow-tipo-movimiento'), {
        target: { value: 'VALE_NOMINA' },
      });
      fireEvent.change(screen.getByTestId('outflow-monto'), { target: { value: '15000' } });
      fireEvent.change(screen.getByTestId('outflow-medio-pago'), {
        target: { value: 'TRANSFERENCIA' },
      });
      fireEvent.change(screen.getByTestId('outflow-categoria-gasto'), {
        target: { value: NIIF_OUTFLOW_CATEGORIES[0] },
      });
      fireEvent.change(screen.getByTestId('outflow-concepto'), {
        target: { value: 'Anticipo nómina ayudante' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('btn-submit-cash-outflow'));
      });

      // Transferencia afecta Total Gastos y Flujo Neto (-40.000), pero NO descuenta Efectivo Teórico (sigue 75.000)
      await waitFor(() => {
        expect(parseDigitsCOP(screen.getByTestId('kpi-total-egresos').textContent)).toBe(40000);
      });
      expect(parseDigitsCOP(screen.getByTestId('kpi-flujo-neto').textContent)).toBe(-40000);
      expect(parseDigitsCOP(screen.getByTestId('kpi-efectivo-teorico').textContent)).toBe(75000);

      // 3. Anulación exclusiva ADMIN (el movimiento permanece en estado ANULADO, nunca DELETE)
      const movs = getCajaMovimientosTurno(TENANT_JOSASE_ID, turno.id);
      const movEfectivo25k = movs.find((m) => m.monto === 25000 && m.medioPago === 'EFECTIVO')!;
      expect(movEfectivo25k).toBeDefined();

      fireEvent.click(screen.getByTestId(`btn-anular-mov-${movEfectivo25k.id}`));
      expect(screen.getByTestId('anular-movimiento-dialog')).toBeInTheDocument();

      // Exige motivo obligatorio (>= 3 chars)
      fireEvent.click(screen.getByTestId('btn-confirmar-anulacion'));
      expect(screen.getByTestId('anular-error-msg')).toBeInTheDocument();

      fireEvent.change(screen.getByTestId('input-motivo-anulacion'), {
        target: { value: 'Registro duplicado en caja' },
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId('btn-confirmar-anulacion'));
      });

      await waitFor(() => {
        expect(screen.getByTestId(`mov-estado-${movEfectivo25k.id}`)).toHaveTextContent('ANULADO');
      });

      // Recálculo inmediato tras anular el egreso en efectivo de $25.000
      expect(parseDigitsCOP(screen.getByTestId('kpi-total-egresos').textContent)).toBe(15000);
      expect(parseDigitsCOP(screen.getByTestId('kpi-efectivo-teorico').textContent)).toBe(100000);
      expect(parseDigitsCOP(screen.getByTestId('kpi-flujo-neto').textContent)).toBe(-15000);

      // No se borró físicamente
      const movsAfterVoid = getCajaMovimientosTurno(TENANT_JOSASE_ID, turno.id);
      const voidedRow = movsAfterVoid.find((m) => m.id === movEfectivo25k.id);
      expect(voidedRow?.estado).toBe('ANULADO');
      expect(voidedRow?.motivoAnulacion).toBe('Registro duplicado en caja');
    });

    it('oculta botón Anular y bloquea anulación para roles no-ADMIN (cajero / vendedor)', async () => {
      const turnoRes = cashService.abrirTurno('CAJA-1', 'admin-josase-01', 100000);
      const turno = turnoRes.data!;
      useCashStore.getState().syncTurnoFromService(turno, TENANT_JOSASE_ID);

      const regRes = await cashFlowService.registrarCajaMovimiento({
        tenantId: TENANT_JOSASE_ID,
        sesionCajaId: turno.id,
        naturaleza: 'EGRESO',
        tipoMovimiento: 'GASTO_OPERATIVO',
        medioPago: 'EFECTIVO',
        monto: 12000,
        categoriaGasto: NIIF_OUTFLOW_CATEGORIES[4],
        concepto: 'Compra papelería mostrador',
        usuarioRegistroId: 'cajero-01',
        forceLocalOnly: true,
      });
      expect(regRes.ok).toBe(true);
      const mov = regRes.movimiento!;

      useAppStore.setState({ userRole: 'cajero' });
      useAuthStore.setState({
        currentUser: {
          id: 'cajero-01',
          nombre: 'Cajero',
          email: 'cajero@josase.co',
          rol: 'cajero',
          tenantId: TENANT_JOSASE_ID,
        } as any,
      });

      render(
        <CashFlowPanel
          turnoActivo={turno}
          movimientos={[mov]}
          tenantId={TENANT_JOSASE_ID}
          userRole="cajero"
        />
      );

      expect(screen.queryByTestId(`btn-anular-mov-${mov.id}`)).not.toBeInTheDocument();

      const nonAdminVoid = await cashFlowService.anularCajaMovimiento({
        tenantId: TENANT_JOSASE_ID,
        movimientoId: mov.id,
        actorId: 'cajero-01',
        actorRol: 'cajero',
        motivo: 'Intento sin permisos',
        forceLocalOnly: true,
      });
      expect(nonAdminVoid.ok).toBe(false);
    });
  });

  describe('3. Arqueo de Cierre de Caja con Desglose de Salidas y Preservación de Arqueo Ciego', () => {
    it('desglosa salidas en efectivo y digitales en Step 3 y calcula Diferencia_Arqueo con el teórico ajustado', async () => {
      const turnoRes = cashService.abrirTurno('CAJA-1', 'admin-josase-01', 100000);
      const turno = turnoRes.data!;

      // Venta en efectivo +$50.000 -> Teórico antes de salidas = $150.000
      cashService.registrarMovimiento(
        turno.id,
        'CAJA-1',
        'INGRESO_VENTA',
        'EFECTIVO',
        50000,
        'Venta POS Mostrador',
        null,
        'admin-josase-01'
      );

      // Salida en efectivo -$25.000 -> Efectivo teórico = $125.000
      await useCashStore.getState().registrarCajaOutflow({
        tenantId: TENANT_JOSASE_ID,
        turnoId: turno.id,
        sesionCajaId: turno.id,
        tipoMovimiento: 'GASTO_OPERATIVO',
        medioPago: 'EFECTIVO',
        monto: 25000,
        categoriaGasto: NIIF_OUTFLOW_CATEGORIES[3],
        concepto: 'Flete descarga tubería',
        usuarioRegistroId: 'admin-josase-01',
        forceLocalOnly: true,
      });

      // Salida por transferencia -$10.000 -> Total salidas = $35.000, Efectivo teórico sigue $125.000
      await useCashStore.getState().registrarCajaOutflow({
        tenantId: TENANT_JOSASE_ID,
        turnoId: turno.id,
        sesionCajaId: turno.id,
        tipoMovimiento: 'OTRO',
        medioPago: 'TRANSFERENCIA',
        monto: 10000,
        categoriaGasto: NIIF_OUTFLOW_CATEGORIES[7],
        concepto: 'Pago servicio mensajería transferencia',
        usuarioRegistroId: 'admin-josase-01',
        forceLocalOnly: true,
      });

      const movs = getCajaMovimientosTurno(TENANT_JOSASE_ID, turno.id);
      const resumen = calcularFlujoCajaTurno(100000, movs);
      expect(resumen.efectivoTeoricoEnCaja).toBe(125000);
      expect(resumen.totalGastosYSalidas).toBe(35000);
      expect(calcularDiferenciaArqueo(124000, resumen.efectivoTeoricoEnCaja)).toBe(-1000);

      const turnoFresh = cashService.getTurnoPorId(turno.id)!;
      const onSuccess = vi.fn();

      // Render como ADMIN (!esModoArqueoCiego)
      render(
        <ArqueoCajaModal
          turnoActivo={turnoFresh}
          usuarioId="admin"
          esAdmin
          onClose={vi.fn()}
          onSuccess={onSuccess}
        />
      );

      // Paso 1: ingresar contado físico = $124.000 (1x100k + 1x20k + 2x2k = $124.000; -$1.000 vs $125.000 teórico ajustado)
      fireEvent.change(document.getElementById('input-denom-billetes100k')!, { target: { value: '1' } });
      fireEvent.change(document.getElementById('input-denom-billetes20k')!, { target: { value: '1' } });
      fireEvent.change(document.getElementById('input-denom-billetes2k')!, { target: { value: '2' } });
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));

      // Paso 2 -> Paso 3
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));

      // Paso 3: verifica desglose explícito de salidas y diferencia de arqueo (-$1.000)
      expect(screen.getByTestId('arqueo-desglose-salidas')).toBeInTheDocument();
      expect(parseDigitsCOP(screen.getByTestId('arqueo-salidas-efectivo').textContent)).toBe(25000);
      expect(parseDigitsCOP(screen.getByTestId('arqueo-salidas-digital').textContent)).toBe(10000);
      expect(parseDigitsCOP(screen.getByTestId('arqueo-total-salidas').textContent)).toBe(35000);
      expect(parseDigitsCOP(screen.getByTestId('arqueo-efectivo-teorico').textContent)).toBe(125000);
      expect(parseDigitsCOP(screen.getByTestId('arqueo-efectivo-contado').textContent)).toBe(124000);
      expect(parseDigitsCOP(screen.getByTestId('arqueo-diferencia-efectivo').textContent)).toBe(-1000);

      // Volver a Paso 1 para cuadrar exacto $125.000 (1x100k + 1x20k + 1x5k) y sellar cierre limpio
      fireEvent.click(screen.getByTestId('step-btn-1'));
      fireEvent.change(document.getElementById('input-denom-billetes2k')!, { target: { value: '0' } });
      fireEvent.change(document.getElementById('input-denom-billetes5k')!, { target: { value: '1' } });
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));

      expect(parseDigitsCOP(screen.getByTestId('arqueo-efectivo-contado').textContent)).toBe(125000);
      expect(parseDigitsCOP(screen.getByTestId('arqueo-diferencia-efectivo').textContent)).toBe(0);

      // Confirmar cierre -> muestra reporte final con desglose de salidas
      await act(async () => {
        fireEvent.click(screen.getByTestId('btn-confirmar-arqueo'));
      });

      await waitFor(() => {
        expect(screen.getByTestId('reporte-cierre-exitoso')).toBeInTheDocument();
      });
      expect(screen.getByTestId('reporte-cierre-exitoso')).toHaveTextContent(/\$\s*25\.000/);
      expect(screen.getByTestId('reporte-cierre-exitoso')).toHaveTextContent(/\$\s*10\.000/);
      expect(screen.getByTestId('reporte-cierre-exitoso')).toHaveTextContent(/\$\s*35\.000/);
      expect(screen.getByTestId('reporte-cierre-exitoso')).toHaveTextContent(/\$\s*125\.000/);
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    it('preserva esModoArqueoCiego para cajeros sin revelar saldo teórico antes del cierre', () => {
      const turnoRes = cashService.abrirTurno('CAJA-1', 'cajero-01', 100000);
      const turno = turnoRes.data!;

      useAppStore.setState({ userRole: 'cajero' });
      render(
        <ArqueoCajaModal
          turnoActivo={turno}
          usuarioId="cajero-01"
          esAdmin={false}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      fireEvent.change(document.getElementById('input-denom-billetes100k')!, { target: { value: '1' } });
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));
      fireEvent.click(screen.getByTestId('btn-siguiente-step'));

      expect(screen.getByTestId('banner-arqueo-ciego-info')).toBeInTheDocument();
      expect(screen.queryByTestId('arqueo-desglose-salidas')).not.toBeInTheDocument();
    });
  });
});
