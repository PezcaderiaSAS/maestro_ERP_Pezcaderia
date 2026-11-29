import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Swal from 'sweetalert2';
import { CashierKanbanView } from '../views/pos/components/CashierKanbanView';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { prefacturaService } from '../services/prefacturaService';
import { MOCK_SEAFOOD_TENANT } from './e2e/spec066/fixtures/spec066TestFixtures';
import { resetAllStores, setupAuthSession } from './e2e/spec066/fixtures/mockStoreHelpers';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn(),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

describe('TASK-066-24 (ERP-UX-024 / CH-KN-03): CTA Único Llamar / Cobrar (F9) y Menú Contextual ⋯ en Kanban', () => {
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

  it('1. Unifica el CTA primario en "Llamar / Cobrar (F9)" sin "Atender en Ventanilla" ni "Pasar a Cobro" y con targets >= 44px', async () => {
    const p1 = await prefacturaService.emitirPrefactura({
      tenantId,
      vendedorId: 'v-1',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Uno',
      clienteDocumento: '11111',
      items: [{ productoId: 'p-1', nombre: 'Filete Robalo', cantidad: 2, precioLista: 32000 }],
    });
    const p2 = await prefacturaService.emitirPrefactura({
      tenantId,
      vendedorId: 'v-2',
      vendedorNombre: 'Luis Banquez',
      terminalId: 'MOSTRADOR-02',
      clienteNombre: 'Cliente Dos',
      clienteDocumento: '22222',
      items: [{ productoId: 'p-2', nombre: 'Camarón Tití', cantidad: 1, precioLista: 45000 }],
    });

    render(<CashierKanbanView tenantId={tenantId} cajeroId={cajeroId} />);

    await waitFor(() => {
      expect(screen.getByText('Cliente Uno')).toBeInTheDocument();
      expect(screen.getByText('Cliente Dos')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Atender en Ventanilla/i)).toBeNull();
    expect(screen.queryByText(/Pasar a Cobro/i)).toBeNull();
    expect(screen.queryByTestId(`btn-atender-${p1.prefactura!.id}`)).toBeNull();

    const btn1 = screen.getByTestId(`btn-iniciar-cobro-${p1.prefactura!.id}`);
    const btn2 = screen.getByTestId(`btn-iniciar-cobro-${p2.prefactura!.id}`);
    const menuBtn1 = screen.getByTestId(`btn-kanban-menu-${p1.prefactura!.id}`);

    expect(btn1).toHaveTextContent('Llamar / Cobrar (F9)');
    expect(btn2).toHaveTextContent('Llamar / Cobrar');
    expect(btn2.textContent).not.toContain('(F9)');
    expect(btn1.className).toContain('min-h-[44px]');
    expect(menuBtn1.className).toContain('min-h-[44px]');
    expect(menuBtn1.className).toContain('min-w-[44px]');
  });

  it('2. Pulsar "Llamar / Cobrar (F9)" mueve la preventa a EN_COBRO y abre el modal de recaudo', async () => {
    const p1 = await prefacturaService.emitirPrefactura({
      tenantId,
      vendedorId: 'v-1',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Cobro Directo',
      clienteDocumento: '33333',
      items: [{ productoId: 'p-1', nombre: 'Trucha Arcoíris', cantidad: 1, precioLista: 28000 }],
    });
    const prefId = p1.prefactura!.id;

    render(<CashierKanbanView tenantId={tenantId} cajeroId={cajeroId} />);

    await waitFor(() => {
      expect(screen.getByTestId(`btn-iniciar-cobro-${prefId}`)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId(`btn-iniciar-cobro-${prefId}`));

    await waitFor(() => {
      expect(prefacturaService.buscarPorCodigo(tenantId, prefId)?.estado).toBe('EN_COBRO');
      expect(useCashierKanbanStore.getState().isModalCobroOpen).toBe(true);
    });
  });

  it('3. Menú contextual ⋯ ejecuta Ver ítems, Reimprimir comanda y Anular preventa', async () => {
    const spyAnular = vi.spyOn(useCashierKanbanStore.getState(), 'anularPreventa');

    const p1 = await prefacturaService.emitirPrefactura({
      tenantId,
      vendedorId: 'v-1',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Menú Contextual',
      clienteDocumento: '44444',
      items: [
        { productoId: 'p-10', nombre: 'Mojarra Roja Grande', cantidad: 3, precioLista: 18000 },
      ],
    });
    const prefId = p1.prefactura!.id;

    render(<CashierKanbanView tenantId={tenantId} cajeroId={cajeroId} />);

    await waitFor(() => {
      expect(screen.getByTestId(`btn-kanban-menu-${prefId}`)).toBeInTheDocument();
    });

    // Abrir menú y pulsar "Ver ítems"
    fireEvent.click(screen.getByTestId(`btn-kanban-menu-${prefId}`));
    expect(screen.getByTestId(`kanban-context-menu-${prefId}`)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`menu-ver-items-${prefId}`));

    const breakdown = screen.getByTestId(`item-breakdown-espera-${prefId}`);
    expect(breakdown).toBeInTheDocument();
    expect(breakdown).toHaveTextContent(/3x Mojarra Roja Grande/i);

    // Abrir menú y pulsar "Reimprimir comanda"
    fireEvent.click(screen.getByTestId(`btn-kanban-menu-${prefId}`));
    fireEvent.click(screen.getByTestId(`menu-reimprimir-${prefId}`));
    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('Reimpresión Comanda'),
      })
    );

    // Confirmar anulación desde menú contextual
    (Swal.fire as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      isConfirmed: true,
      value: 'Cliente desistió del pedido',
    });

    fireEvent.click(screen.getByTestId(`btn-kanban-menu-${prefId}`));
    fireEvent.click(screen.getByTestId(`menu-anular-${prefId}`));

    await waitFor(() => {
      expect(spyAnular).toHaveBeenCalledWith(
        tenantId,
        prefId,
        cajeroId,
        'Cliente desistió del pedido'
      );
      expect(prefacturaService.buscarPorCodigo(tenantId, prefId)?.estado).toBe('ANULADA');
      expect(screen.queryByText('Cliente Menú Contextual')).toBeNull();
    });
  });

  it('4. El rol vendedor en modo monitor oculta Llamar / Cobrar y el menú contextual ⋯', async () => {
    setupAuthSession({
      tenant: MOCK_SEAFOOD_TENANT,
      role: 'vendedor',
      userName: 'Vendedor Mostrador',
      userId: 'usr-vend-01',
    });

    const p1 = await prefacturaService.emitirPrefactura({
      tenantId,
      vendedorId: 'usr-vend-01',
      vendedorNombre: 'Vendedor Mostrador',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Solo Lectura',
      clienteDocumento: '55555',
      items: [{ productoId: 'p-1', nombre: 'Salmón Fresco', cantidad: 1, precioLista: 52000 }],
    });
    const prefId = p1.prefactura!.id;

    render(<CashierKanbanView tenantId={tenantId} cajeroId="usr-vend-01" />);

    await waitFor(() => {
      expect(screen.getByText('Cliente Solo Lectura')).toBeInTheDocument();
    });

    expect(screen.queryByTestId(`btn-iniciar-cobro-${prefId}`)).toBeNull();
    expect(screen.queryByTestId(`btn-kanban-menu-${prefId}`)).toBeNull();
    expect(screen.getByTestId(`badge-en-espera-${prefId}`)).toBeInTheDocument();
  });
});
