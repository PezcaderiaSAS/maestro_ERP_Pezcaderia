// src/tests/kanbanF9ArrowFocus.test.tsx
// Test Suite TDD para TASK-066-09 / ERP-UX-009: Atajo F9 exclusivo en tarjeta enfocada y navegación ↑/↓

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

describe('TASK-066-09 / ERP-UX-009: Foco Exclusivo de F9 y Navegación con Flechas en Kanban', () => {
  const testTenantId = 'tenant-01';
  const testCajeroId = 'usr-cajero-01';

  beforeEach(() => {
    vi.clearAllMocks();
    resetAllStores();
    setupAuthSession({
      tenant: MOCK_SEAFOOD_TENANT,
      role: 'cajero',
      userName: 'Carlos Cajero',
      userId: testCajeroId,
    });
  });

  it('debe asignar (F9) únicamente a la primera tarjeta por defecto y mostrar "Llamar / Cobrar" sin (F9) en las demás', async () => {
    // Emitir 2 preventas en espera
    await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Alfa',
      clienteDocumento: '11111',
      items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
    });

    await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-02',
      vendedorNombre: 'Santiago Pallares',
      terminalId: 'MOSTRADOR-02',
      clienteNombre: 'Cliente Beta',
      clienteDocumento: '22222',
      items: [{ productoId: 'prod-002', nombre: 'Pargo', cantidad: 1, precioLista: 35000 }],
    });

    render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

    await waitFor(() => {
      expect(screen.getByText('Cliente Alfa')).toBeInTheDocument();
      expect(screen.getByText('Cliente Beta')).toBeInTheDocument();
    });

    // Exactamente un botón en toda la vista debe tener la etiqueta "(F9)"
    const f9Buttons = screen.getAllByRole('button', { name: /Llamar \/ Cobrar/i });
    expect(f9Buttons).toHaveLength(2);

    // El primer botón tiene "(F9)"
    expect(f9Buttons[0]).toHaveTextContent(/Llamar \/ Cobrar \(F9\)/i);
    // El segundo botón NO tiene "(F9)"
    expect(f9Buttons[1]).toHaveTextContent('Llamar / Cobrar');
    expect(f9Buttons[1].textContent).not.toContain('(F9)');
  });

  it('debe mover el foco y la etiqueta (F9) con ArrowDown y procesar la comanda enfocada al presionar F9', async () => {
    const p1 = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente 1 Para Flecha',
      clienteDocumento: '101',
      items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
    });

    const p2 = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-02',
      vendedorNombre: 'Santiago Pallares',
      terminalId: 'MOSTRADOR-02',
      clienteNombre: 'Cliente 2 Para Flecha',
      clienteDocumento: '102',
      items: [{ productoId: 'prod-002', nombre: 'Pargo', cantidad: 1, precioLista: 35000 }],
    });

    render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

    await waitFor(() => {
      expect(screen.getByText('Cliente 1 Para Flecha')).toBeInTheDocument();
      expect(screen.getByText('Cliente 2 Para Flecha')).toBeInTheDocument();
    });

    // Presionar ArrowDown
    fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' });

    // Ahora la tarjeta 2 debe tener (F9) y el store debe reflejar focusedPrefacturaId = p2.id
    await waitFor(() => {
      const btn2 = screen.getByTestId(`btn-iniciar-cobro-${p2.prefactura!.id}`);
      expect(btn2).toHaveTextContent(/Llamar \/ Cobrar \(F9\)/i);
    });

    // La tarjeta 1 ya no tiene (F9)
    const btn1 = screen.getByTestId(`btn-iniciar-cobro-${p1.prefactura!.id}`);
    expect(btn1).toHaveTextContent('Llamar / Cobrar');
    expect(btn1.textContent).not.toContain('(F9)');

    // Presionar F9 -> debe mover p2 a EN_COBRO
    fireEvent.keyDown(window, { key: 'F9', code: 'F9' });

    await waitFor(() => {
      const list = prefacturaService.obtenerPrefacturasPorTenant(testTenantId);
      const target2 = list.find((p) => p.id === p2.prefactura!.id);
      expect(target2?.estado).toBe('EN_COBRO');
      // p1 sigue en espera
      const target1 = list.find((p) => p.id === p1.prefactura!.id);
      expect(target1?.estado).toBe('PENDIENTE_COBRO');
    });
  });

  it('debe permitir navegar hacia arriba con ArrowUp respetando el límite superior (índice 0)', async () => {
    await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Tope Cola',
      clienteDocumento: '901',
      items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
    });

    render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

    await waitFor(() => {
      expect(screen.getByText('Cliente Tope Cola')).toBeInTheDocument();
    });

    // Múltiples ArrowUp no deben romper nada ni provocar excepciones
    expect(() => {
      fireEvent.keyDown(window, { key: 'ArrowUp', code: 'ArrowUp' });
      fireEvent.keyDown(window, { key: 'ArrowUp', code: 'ArrowUp' });
    }).not.toThrow();

    const btn = screen.getByRole('button', { name: /Llamar \/ Cobrar \(F9\)/i });
    expect(btn).toBeInTheDocument();
  });
});
