// src/tests/kanbanQuickListKbdAndNoNeon.test.tsx
// Test Suite TDD para TASK-066-37 / ERP-UX-037 (CH-KEY-05):
// 1. Renombrar 'Terminal Supermercado [F1-F12]' a 'Vista Lista Rápida' con atajos en <kbd>.
// 2. Remover corchetes planos de texto en atajos ([F5], [F1-F12], [↑ / ↓]).
// 3. Borde nítido de 2px sin resplandor neón en tarjeta activa.

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CashierKanbanView } from '../views/pos/components/CashierKanbanView';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';

describe('TASK-066-37 / ERP-UX-037: Vista Lista Rápida, <kbd> y Borde Nítido sin Neón', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      activeTenant: { id: 'ten-kanban', razonSocial: 'La Pezcadería' } as any,
      currentUser: { id: 'usr-caj-1', rol: 'cajero', nombre: 'Cajero Principal' } as any,
    });
    useAppStore.setState({
      userRole: 'cajero' as any,
      currentUser: { id: 'usr-caj-1', rol: 'cajero', nombre: 'Cajero Principal' } as any,
    });

    useCashierKanbanStore.setState({
      preventas: [
        {
          id: 'pref-active-1',
          codigoPreventa: 'PREV-001',
          tenantId: 'ten-kanban',
          vendedorId: 'v-1',
          vendedorNombre: 'Diego Díaz',
          clienteNombre: 'Restaurante El Puerto',
          terminalId: 'POS-01',
          estado: 'PENDIENTE_COBRO',
          total: 85000,
          items: [{ id: 'it-1', productoId: 'p-1', nombre: 'Mojarra', cantidad: 2, precioUnitario: 42500, subtotal: 85000 }],
          createdAt: new Date().toISOString(),
        } as any,
      ],
      focusedPrefacturaId: 'pref-active-1',
      cargarPreventas: vi.fn().mockResolvedValue(undefined),
      iniciarSuscripcionRealtime: vi.fn().mockResolvedValue(() => {}),
      detenerSuscripcionRealtime: vi.fn(),
    } as any);
  });

  it('1. El selector de modo muestra "Vista Lista Rápida" con <kbd>F1–F12</kbd> y elimina "Terminal Supermercado [F1-F12]"', () => {
    render(<CashierKanbanView tenantId="ten-kanban" cajeroId="usr-caj-1" />);

    const btnLista = screen.getByTestId('btn-mode-supermarket');
    expect(btnLista).toHaveTextContent('Vista Lista Rápida');
    expect(btnLista.textContent).not.toContain('Terminal Supermercado');
    expect(btnLista.textContent).not.toContain('[F1-F12]');

    const kbd = btnLista.querySelector('kbd');
    expect(kbd).not.toBeNull();
    expect(kbd).toHaveTextContent('F1–F12');
    expect(btnLista.className).not.toContain('shadow-cyan-500/30');
  });

  it('2. La tarjeta activa en Kanban usa borde nítido border-2 border-sky-500 sin resplandor neón', () => {
    render(<CashierKanbanView tenantId="ten-kanban" cajeroId="usr-caj-1" />);

    const card = screen.getByLabelText(/Comanda PREV-001/i);
    expect(card.className).toContain('border-2');
    expect(card.className).toContain('border-sky-500');
    expect(card.className).not.toContain('shadow-sky-500/20');
    expect(card.className).not.toContain('hover:shadow-cyan-500/10');
  });

  it('3. La Vista Lista Rápida renderiza atajos de teclado en <kbd> sin corchetes planos [F5], [F6] ni [↑ / ↓]', () => {
    render(<CashierKanbanView tenantId="ten-kanban" cajeroId="usr-caj-1" />);

    fireEvent.click(screen.getByTestId('btn-mode-supermarket'));

    const region = screen.getByRole('region', { name: /Terminal de Caja Supermercado/i });
    const kbdElements = region.querySelectorAll('kbd');
    expect(kbdElements.length).toBeGreaterThanOrEqual(8);
    expect(region.textContent).not.toContain('[F5]');
    expect(region.textContent).not.toContain('[↑ / ↓]');
  });
});
