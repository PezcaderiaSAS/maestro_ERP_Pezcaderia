// src/tests/kanbanFIFOAndWaitingTimer.test.tsx
// Test Suite TDD para TASK-066-10 / ERP-UX-010: Orden Estricto FIFO y Cronómetro de Espera en Kanban

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { CashierKanbanView } from '../views/pos/components/CashierKanbanView';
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

describe('TASK-066-10 / ERP-UX-010: Orden Estricto FIFO y Cronómetro de Espera en Kanban', () => {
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

  it('debe ordenar la columna En Espera estrictamente en orden FIFO (la comanda más antigua arriba)', async () => {
    // Emitir primera comanda (más antigua: timestamp base - 10 seg)
    const baseTime = Date.now() - 10000;
    const p1 = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Antiguo PRE-01',
      clienteDocumento: '10001',
      items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
    });
    // Forzar timestamp más antiguo en p1
    p1.prefactura!.createdAt = new Date(baseTime).toISOString();

    // Emitir segunda comanda (más reciente: timestamp base + 5 seg)
    const p2 = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-02',
      vendedorNombre: 'Santiago Pallares',
      terminalId: 'MOSTRADOR-02',
      clienteNombre: 'Cliente Reciente PRE-02',
      clienteDocumento: '10002',
      items: [{ productoId: 'prod-002', nombre: 'Pargo', cantidad: 1, precioLista: 35000 }],
    });
    p2.prefactura!.createdAt = new Date(baseTime + 5000).toISOString();

    render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

    await waitFor(() => {
      expect(screen.getByText('Cliente Antiguo PRE-01')).toBeInTheDocument();
      expect(screen.getByText('Cliente Reciente PRE-02')).toBeInTheDocument();
    });

    // Validar orden DOM en la columna 1
    const cards = screen.getAllByRole('button', { name: /Llamar \/ Cobrar/i });
    expect(cards).toHaveLength(2);

    // El primer botón pertenece a la comanda más antigua p1 (PRE-01)
    const btnP1 = screen.getByTestId(`btn-iniciar-cobro-${p1.prefactura!.id}`);
    const btnP2 = screen.getByTestId(`btn-iniciar-cobro-${p2.prefactura!.id}`);
    expect(cards[0]).toBe(btnP1);
    expect(cards[1]).toBe(btnP2);
  });

  it('debe mostrar el cronómetro de espera en vivo con badges ámbar (>10m) y roja (>15m)', async () => {
    const now = Date.now();

    // Comanda 1: 5 minutos de espera (Normal)
    const pNormal = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente 5 Minutos',
      clienteDocumento: '101',
      items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
    });
    pNormal.prefactura!.createdAt = new Date(now - 5 * 60000).toISOString();

    // Comanda 2: 12 minutos de espera (Ámbar > 10m)
    const pAmber = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-02',
      vendedorNombre: 'Santiago Pallares',
      terminalId: 'MOSTRADOR-02',
      clienteNombre: 'Cliente 12 Minutos',
      clienteDocumento: '102',
      items: [{ productoId: 'prod-002', nombre: 'Pargo', cantidad: 1, precioLista: 35000 }],
    });
    pAmber.prefactura!.createdAt = new Date(now - 12 * 60000).toISOString();

    // Comanda 3: 18 minutos de espera (Roja > 15m)
    const pRed = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-03',
      vendedorNombre: 'Luis Banquez',
      terminalId: 'MOSTRADOR-03',
      clienteNombre: 'Cliente 18 Minutos',
      clienteDocumento: '103',
      items: [{ productoId: 'prod-003', nombre: 'Camarón', cantidad: 1, precioLista: 45000 }],
    });
    pRed.prefactura!.createdAt = new Date(now - 18 * 60000).toISOString();

    render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

    await waitFor(() => {
      expect(screen.getByText('Cliente 5 Minutos')).toBeInTheDocument();
      expect(screen.getByText('Cliente 12 Minutos')).toBeInTheDocument();
      expect(screen.getByText('Cliente 18 Minutos')).toBeInTheDocument();
    });

    // Verificar textos del cronómetro
    const timerNormal = screen.getByTestId(`waiting-timer-${pNormal.prefactura!.id}`);
    expect(timerNormal).toHaveTextContent(/Hace 5 min/i);
    expect(timerNormal.className).toContain('text-slate-300');

    const timerAmber = screen.getByTestId(`waiting-timer-${pAmber.prefactura!.id}`);
    expect(timerAmber).toHaveTextContent(/Hace 12 min/i);
    expect(timerAmber.className).toContain('text-amber-300');
    expect(timerAmber.className).toContain('bg-amber-500/20');

    const timerRed = screen.getByTestId(`waiting-timer-${pRed.prefactura!.id}`);
    expect(timerRed).toHaveTextContent(/Hace 18 min/i);
    expect(timerRed.className).toContain('text-rose-300');
    expect(timerRed.className).toContain('animate-pulse');
  });

  it('debe mostrar "Hace instantes" cuando la comanda tiene menos de 1 minuto de emitida', async () => {
    const pInstant = await prefacturaService.emitirPrefactura({
      tenantId: testTenantId,
      vendedorId: 'user-01',
      vendedorNombre: 'Diego Díaz',
      terminalId: 'MOSTRADOR-01',
      clienteNombre: 'Cliente Instante',
      clienteDocumento: '105',
      items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
    });
    pInstant.prefactura!.createdAt = new Date(Date.now() - 10000).toISOString();

    render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

    await waitFor(() => {
      expect(screen.getByText('Cliente Instante')).toBeInTheDocument();
    });

    const timer = screen.getByTestId(`waiting-timer-${pInstant.prefactura!.id}`);
    expect(timer).toHaveTextContent(/Hace instantes/i);
  });
});
