import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { CashierKanbanView } from '../views/pos/components/CashierKanbanView';
import { QuickPaymentMixedModal } from '../views/pos/components/QuickPaymentMixedModal';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { prefacturaService } from '../services/prefacturaService';
import type { Prefactura } from '../types/prefactura.types';
import { MOCK_SEAFOOD_TENANT } from './e2e/spec066/fixtures/spec066TestFixtures';
import { resetAllStores, setupAuthSession } from './e2e/spec066/fixtures/mockStoreHelpers';

function makeOrder(overrides: Partial<Prefactura> = {}): Prefactura {
  return {
    id: 'pref-confirm-01',
    tenantId: 'tenant-01',
    codigoPreventa: 'PRE-2026-0901',
    vendedorId: 'v-1',
    vendedorNombre: 'Diego Díaz',
    terminalId: 'MOSTRADOR-01',
    clienteNombre: 'Cliente Confirmación',
    clienteDocumento: '900111222',
    subtotal: 80000,
    descuentoTotal: 0,
    total: 80000,
    estado: 'EN_COBRO',
    hardHoldActivo: true,
    items: [
      {
        id: 'it-1',
        productoId: 'prod-01',
        sku: 'SAL-01',
        nombre: 'Filete Salmón Premium',
        cantidad: 2,
        precioLista: 40000,
        descuentoPct: 0,
        precioFinal: 40000,
        subtotal: 80000,
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('TASK-066-25 (ERP-UX-025 / CH-KN-04): Flujo Explícito de Medios de Pago y Confirmación en Kanban', () => {
  const tenantId = 'tenant-01';
  const cajeroId = 'usr-cajero-01';

  beforeEach(() => {
    vi.clearAllMocks();
    resetAllStores();
    setupAuthSession({
      tenant: MOCK_SEAFOOD_TENANT,
      role: 'cajero',
      userName: 'Carlos Cajero',
      userId: cajeroId,
    });
  });

  it('1. Pulsar "Confirmar Pago" abre QuickPaymentMixedModal en portal y cancelar NO factura ni altera estado EN_COBRO', async () => {
    const emision = await prefacturaService.emitirPrefactura({
      tenantId,
      vendedorId: 'v-1',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Ventanilla Segura',
      clienteDocumento: '101010',
      items: [{ productoId: 'p-1', nombre: 'Pargo Rojo', cantidad: 1, precioLista: 50000 }],
    });
    const prefId = emision.prefactura!.id;
    prefacturaService.marcarEnCobro(tenantId, prefId, cajeroId);

    render(<CashierKanbanView tenantId={tenantId} cajeroId={cajeroId} />);

    await waitFor(() => {
      expect(screen.getByTestId(`btn-confirmar-cobro-${prefId}`)).toBeInTheDocument();
    });

    const btnConfirmarPago = screen.getByTestId(`btn-confirmar-cobro-${prefId}`);
    expect(btnConfirmarPago).toHaveAttribute('aria-haspopup', 'dialog');

    fireEvent.click(btnConfirmarPago);

    // Debe abrir el modal de medios de pago y vueltas (cero facturación directa a 1 clic)
    const modal = await screen.findByTestId('modal-recaudo-mixto-taquilla');
    expect(modal).toBeInTheDocument();
    expect(screen.getByTestId('payment-confirmation-summary')).toBeInTheDocument();
    expect(prefacturaService.buscarPorCodigo(tenantId, prefId)?.estado).toBe('EN_COBRO');

    // Al cancelar, la comanda sigue en EN_COBRO sin emitirse factura
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(screen.queryByTestId('modal-recaudo-mixto-taquilla')).toBeNull();
    });
    expect(prefacturaService.buscarPorCodigo(tenantId, prefId)?.estado).toBe('EN_COBRO');
    expect(useCashierKanbanStore.getState().isModalCobroOpen).toBe(false);
  });

  it('2. Efectivo insuficiente bloquea botón y atajo F9; efectivo suficiente calcula vueltas y previene doble envío', async () => {
    let resolveSubmit!: () => void;
    const onConfirmarPago = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );

    render(
      <QuickPaymentMixedModal
        isOpen={true}
        preventa={makeOrder({ total: 80000 })}
        onClose={vi.fn()}
        onConfirmarPago={onConfirmarPago}
      />
    );

    const inputEfectivo = screen.getByTestId('input-efectivo-recibido');
    const submitBtn = screen.getByTestId('btn-confirmar-recaudo-caja');

    // Monto insuficiente -> bloquea click y atajo F9
    fireEvent.change(inputEfectivo, { target: { value: '50000' } });
    expect(submitBtn).toBeDisabled();
    fireEvent.keyDown(window, { key: 'F9' });
    expect(onConfirmarPago).not.toHaveBeenCalled();

    // Efectivo superior -> calcula vueltas ($20.000) y resumen previo
    fireEvent.change(inputEfectivo, { target: { value: '100000' } });
    expect(submitBtn).not.toBeDisabled();
    expect(screen.getByTestId('badge-cambio-ventanilla')).toHaveTextContent('$20.000');
    const summary = screen.getByTestId('payment-confirmation-summary');
    expect(summary).toHaveTextContent('Efectivo');
    expect(summary).toHaveTextContent('$80.000');
    expect(summary).toHaveTextContent('$20.000');

    // Dos clics rápidos mientras está pendiente solo disparan 1 cobro
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    expect(onConfirmarPago).toHaveBeenCalledTimes(1);
    expect(submitBtn).toBeDisabled();

    resolveSubmit();
    await waitFor(() => {
      expect(submitBtn).not.toBeDisabled();
    });
  });

  it('3. Pago MIXTO exige suma exacta y refleja todos los medios seleccionados antes de facturar', () => {
    const onConfirmarPago = vi.fn();
    render(
      <QuickPaymentMixedModal
        isOpen={true}
        preventa={makeOrder({ total: 80000 })}
        onClose={vi.fn()}
        onConfirmarPago={onConfirmarPago}
      />
    );

    fireEvent.click(screen.getByTestId('tab-pago-mixto'));

    const monto0 = screen.getByTestId('input-mixto-monto-0');
    fireEvent.change(monto0, { target: { value: '50000' } });

    const submitBtn = screen.getByTestId('btn-confirmar-recaudo-caja');
    expect(submitBtn).toBeDisabled();

    // Agregar segundo método (por defecto cubre el saldo de $30.000)
    fireEvent.click(screen.getByTestId('btn-agregar-metodo-mixto'));
    expect(submitBtn).not.toBeDisabled();

    const summary = screen.getByTestId('payment-confirmation-summary');
    expect(summary).toHaveTextContent(/Mixto \(2 medios/i);
    expect(summary).toHaveTextContent(/Efectivo/i);
    expect(summary).toHaveTextContent(/Transferencia/i);

    fireEvent.click(submitBtn);
    expect(onConfirmarPago).toHaveBeenCalledTimes(1);
    expect(onConfirmarPago.mock.calls[0][0].pagos).toHaveLength(2);
  });

  it('4. Reinicia pestaña/referencia entre órdenes consecutivas y aplica altura >= 44px en tabs y chips', () => {
    const { rerender } = render(
      <QuickPaymentMixedModal
        isOpen={true}
        preventa={makeOrder({ id: 'pref-1', codigoPreventa: 'PRE-001', total: 40000 })}
        onClose={vi.fn()}
        onConfirmarPago={vi.fn()}
      />
    );

    // Cambiar a TRANSFERENCIA e ingresar referencia en orden 1
    fireEvent.click(screen.getByTestId('tab-pago-transferencia'));
    const refInput = screen.getByPlaceholderText(/APROB-84920/i) as HTMLInputElement;
    fireEvent.change(refInput, { target: { value: 'NEQUI-9988' } });
    expect(refInput.value).toBe('NEQUI-9988');

    // Abrir orden 2 -> debe reiniciar a EFECTIVO
    rerender(
      <QuickPaymentMixedModal
        isOpen={true}
        preventa={makeOrder({ id: 'pref-2', codigoPreventa: 'PRE-002', total: 60000 })}
        onClose={vi.fn()}
        onConfirmarPago={vi.fn()}
      />
    );

    expect(screen.getByTestId('input-efectivo-recibido')).toBeInTheDocument();
    expect(screen.getByTestId('tab-pago-efectivo').className).toContain('min-h-[44px]');
    expect(screen.getByTestId('tab-pago-mixto').className).toContain('min-h-[44px]');
    expect(screen.getByRole('button', { name: /\+\$10k/i }).className).toContain('min-h-[44px]');
  });
});
