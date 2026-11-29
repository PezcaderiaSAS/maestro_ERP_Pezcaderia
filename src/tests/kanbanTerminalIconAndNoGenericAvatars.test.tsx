// src/tests/kanbanTerminalIconAndNoGenericAvatars.test.tsx
// Test Suite TDD para TASK-066-36 / ERP-UX-036:
// 1. Terminal física usa icono de monitor/terminal (Monitor); reloj (Clock) reservado únicamente al tiempo de espera.
// 2. Eliminar círculos naranjas decorativos de silueta genérica (<User />) en tarjetas Kanban.

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CashierKanbanView } from '../views/pos/components/CashierKanbanView';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';

describe('TASK-066-36 / ERP-UX-036: Iconos de Terminal y Eliminación de Avatares Genéricos en Kanban', () => {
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
          id: 'pref-espera-1',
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
        {
          id: 'pref-cobro-1',
          codigoPreventa: 'PREV-002',
          tenantId: 'ten-kanban',
          vendedorId: 'v-2',
          vendedorNombre: 'Carlos Ruiz',
          clienteNombre: 'Consumidor Final',
          terminalId: 'POS-02',
          estado: 'EN_COBRO',
          total: 42000,
          items: [{ id: 'it-2', productoId: 'p-2', nombre: 'Salmón', cantidad: 1, precioUnitario: 42000, subtotal: 42000 }],
          createdAt: new Date().toISOString(),
        } as any,
      ],
      cargarPreventas: vi.fn().mockResolvedValue(undefined),
      iniciarSuscripcionRealtime: vi.fn().mockResolvedValue(() => {}),
      detenerSuscripcionRealtime: vi.fn(),
    } as any);
  });

  it('1. La terminal física en EN_ESPERA y EN_COBRO utiliza el icono Monitor y nunca Clock', () => {
    render(<CashierKanbanView tenantId="ten-kanban" cajeroId="usr-caj-1" />);

    const terminalEspera = screen.getByTestId('terminal-badge-pref-espera-1');
    expect(terminalEspera).toBeInTheDocument();
    expect(terminalEspera.querySelector('.lucide-monitor')).not.toBeNull();
    expect(terminalEspera.querySelector('.lucide-clock')).toBeNull();

    const terminalCobro = screen.getByTestId('terminal-badge-encobro-pref-cobro-1');
    expect(terminalCobro).toBeInTheDocument();
    expect(terminalCobro.querySelector('.lucide-monitor')).not.toBeNull();
    expect(terminalCobro.querySelector('.lucide-clock')).toBeNull();

    // El icono Clock queda reservado al cronómetro de espera
    const waitingTimer = screen.getByTestId('waiting-timer-pref-espera-1');
    expect(waitingTimer.querySelector('.lucide-clock')).not.toBeNull();
  });

  it('2. Elimina círculos naranjas decorativos de silueta genérica (<User />) en tarjetas EN_ESPERA y EN_COBRO', () => {
    const { container } = render(<CashierKanbanView tenantId="ten-kanban" cajeroId="usr-caj-1" />);

    expect(container.querySelector('.from-amber-600.to-orange-600')).toBeNull();
    expect(container.querySelector('.lucide-user')).toBeNull();

    // El avatar de inicial del asesor se mantiene limpio sin círculo naranja secundario
    const stackEspera = screen.getByTestId('avatar-stack-pref-espera-1');
    expect(stackEspera.children).toHaveLength(1);

    const stackCobro = screen.getByTestId('avatar-stack-encobro-pref-cobro-1');
    expect(stackCobro.children).toHaveLength(1);
  });
});
