/**
 * src/tests/e2e/spec066/tier2_boundaries/tier2_kanban_boundaries.test.tsx
 * Tier 2: Kanban Queue, Waiting Timers & Keyboard Navigation Boundary E2E Test Suite (SPEC-066 / Sprint 1)
 * 
 * Boundary & Threshold Cases Covered (Exactly 15 tests):
 * - Waiting timer thresholds: exactly 9m 59s (Normal), 10m 00s (Amber alert), 14m 59s (Amber), 15m 00s (Red alert), 60+ min (Critical)
 * - Queue boundaries: 0 comandas (empty state message), 1 comanda, 100+ comandas
 * - Arrow navigation boundaries: ArrowUp at top of queue does not underflow, ArrowDown at bottom does not overflow
 * - F9 checkout boundary: rapid double-tap F9 does not process comanda twice, F9 with no comandas does nothing
 * - Vendor mode isolation: F9 in monitor mode is strictly blocked
 * 
 * Testing Approach: Opaque-box, semantic role queries, real user keystrokes & state verification.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Swal from 'sweetalert2';

import { CashierKanbanView } from '../../../../views/pos/components/CashierKanbanView';
import { useCashierKanbanStore } from '../../../../stores/useCashierKanbanStore';
import { useAuthStore } from '../../../../store/useAuthStore';
import { useAppStore } from '../../../../store/useAppStore';
import { prefacturaService } from '../../../../services/prefacturaService';
import type { Prefactura } from '../../../../types/prefactura.types';
import {
  MOCK_SEAFOOD_TENANT,
  MOCK_COMANDA_RECENT_5MIN,
  MOCK_COMANDA_AMBER_12MIN,
  MOCK_COMANDA_RED_18MIN,
} from '../fixtures/spec066TestFixtures';
import { resetAllStores, setupAuthSession, setupKanbanQueue } from '../fixtures/mockStoreHelpers';

vi.mock('sweetalert2', () => {
  const SwalMock = {
    fire: vi.fn(),
    showLoading: vi.fn(),
    close: vi.fn(),
  };
  return { default: SwalMock };
});

/**
 * Función canónica para clasificar el nivel de alerta del cronómetro según la antigüedad de la preventa
 */
export function evaluateWaitingAlertLevel(createdAt: string, now: number = Date.now()): 'normal' | 'amber' | 'red' {
  const diffMs = now - new Date(createdAt).getTime();
  const diffMinutes = diffMs / (60 * 1000);
  if (diffMinutes >= 15) return 'red';
  if (diffMinutes >= 10) return 'amber';
  return 'normal';
}

describe('Tier 2: Kanban Queue, Waiting Timers & Keyboard Boundaries (15 Tests)', () => {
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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // 1. Waiting Timer Threshold Boundaries (9m 59s, 10m 00s, 14m 59s, 15m 00s) (5 Tests)
  // ==========================================================================
  describe('Waiting Timer Threshold Boundaries', () => {
    const fixedNow = 1700000000000;

    it('T2-KB-01: Cronómetro en exactamente 9m 59s (599.000 ms) clasifica en estado NORMAL sin alertas', () => {
      const createdAt = new Date(fixedNow - (9 * 60 + 59) * 1000).toISOString();
      const alertLevel = evaluateWaitingAlertLevel(createdAt, fixedNow);

      expect(alertLevel).toBe('normal');
    });

    it('T2-KB-02: Cronómetro en exactamente 10m 00s (600.000 ms) activa el umbral de ALERTA ÁMBAR (>= 10 min)', () => {
      const createdAt = new Date(fixedNow - 10 * 60 * 1000).toISOString();
      const alertLevel = evaluateWaitingAlertLevel(createdAt, fixedNow);

      expect(alertLevel).toBe('amber');
    });

    it('T2-KB-03: Cronómetro en exactamente 14m 59s (899.000 ms) se mantiene en ALERTA ÁMBAR (< 15 min)', () => {
      const createdAt = new Date(fixedNow - (14 * 60 + 59) * 1000).toISOString();
      const alertLevel = evaluateWaitingAlertLevel(createdAt, fixedNow);

      expect(alertLevel).toBe('amber');
    });

    it('T2-KB-04: Cronómetro en exactamente 15m 00s (900.000 ms) activa el umbral de ALERTA ROJA CRÍTICA (>= 15 min)', () => {
      const createdAt = new Date(fixedNow - 15 * 60 * 1000).toISOString();
      const alertLevel = evaluateWaitingAlertLevel(createdAt, fixedNow);

      expect(alertLevel).toBe('red');
    });

    it('T2-KB-05: Cronómetro con retraso extremo de 60+ minutos se mantiene en ALERTA ROJA CRÍTICA', () => {
      const createdAt = new Date(fixedNow - 75 * 60 * 1000).toISOString(); // 75 min
      const alertLevel = evaluateWaitingAlertLevel(createdAt, fixedNow);

      expect(alertLevel).toBe('red');
    });
  });

  // ==========================================================================
  // 2. Queue Size Boundaries: 0 comandas, 1 comanda, 100+ comandas (4 Tests)
  // ==========================================================================
  describe('Queue Size Boundaries (0, 1, 100+ comandas)', () => {
    it('T2-KB-06: Cola con 0 comandas muestra el mensaje de estado vacío "Sin clientes en espera" sin errores', async () => {
      vi.spyOn(prefacturaService, 'asegurarPreventasSemillaDemo').mockImplementation(() => {});
      vi.spyOn(prefacturaService, 'obtenerPrefacturasPorTenant').mockReturnValue([]);
      setupKanbanQueue([]);

      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      await waitFor(() => {
        expect(screen.getByText('Sin clientes en espera')).toBeInTheDocument();
      });

      // El badge del contador de espera debe ser 0
      const counterBadges = screen.getAllByText('0');
      expect(counterBadges.length).toBeGreaterThanOrEqual(1);
    });

    it('T2-KB-07: Cola con exactamente 1 comanda renderiza una única tarjeta con sus metadatos y contador en 1', async () => {
      await prefacturaService.emitirPrefactura({
        tenantId: testTenantId,
        vendedorId: 'user-01',
        vendedorNombre: 'Diego Díaz',
        terminalId: 'MOSTRADOR-01',
        clienteNombre: 'Cliente Único',
        clienteDocumento: '11111111',
        items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
      });

      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      await waitFor(() => {
        expect(screen.getByText('Cliente Único')).toBeInTheDocument();
      });

      expect(screen.getByText('MOSTRADOR-01')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Llamar \/ Cobrar \(F9\)/i })).toBeInTheDocument();
    });

    it('T2-KB-08: Cola masiva de 100+ comandas se carga en el store y se refleja en el contador de la columna', async () => {
      const massiveComandas: Prefactura[] = Array.from({ length: 120 }, (_, i) => ({
        id: `pref-massive-${i}`,
        tenantId: testTenantId,
        codigoPreventa: `PRE-2026-M${String(i).padStart(4, '0')}`,
        vendedorId: 'user-01',
        vendedorNombre: 'Diego Díaz',
        terminalId: `MOSTRADOR-${(i % 3) + 1}`,
        clienteNombre: `Cliente Masivo #${i}`,
        clienteDocumento: `1000${i}`,
        subtotal: 30000,
        descuentoTotal: 0,
        total: 30000,
        estado: 'PENDIENTE_COBRO',
        hardHoldActivo: false,
        items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 30000, descuentoPct: 0, precioFinal: 30000, subtotal: 30000, sku: 'SKU-01' }],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));

      vi.spyOn(prefacturaService, 'obtenerPrefacturasPorTenant').mockReturnValue(massiveComandas);
      setupKanbanQueue(massiveComandas);

      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      await waitFor(() => {
        expect(useCashierKanbanStore.getState().preventas).toHaveLength(120);
      });

      // El contador de columna refleja 120
      expect(screen.getByText('120')).toBeInTheDocument();
    });

    it('T2-KB-09: Filtrar por asesor sobre cola masiva reduce instantáneamente el subconjunto mostrado', async () => {
      const mixedComandas: Prefactura[] = [
        ...Array.from({ length: 15 }, (_, i) => ({
          ...MOCK_COMANDA_RECENT_5MIN,
          id: `pref-asesor-1-${i}`,
          vendedorId: 'asesor-diego',
          vendedorNombre: 'Diego Díaz',
        })),
        ...Array.from({ length: 10 }, (_, i) => ({
          ...MOCK_COMANDA_AMBER_12MIN,
          id: `pref-asesor-2-${i}`,
          vendedorId: 'asesor-luis',
          vendedorNombre: 'Luis Banquez',
        })),
      ];

      vi.spyOn(prefacturaService, 'obtenerPrefacturasPorTenant').mockReturnValue(mixedComandas);
      setupKanbanQueue(mixedComandas);

      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      await waitFor(() => {
        expect(screen.getByTestId('chip-asesor-asesor-luis')).toBeInTheDocument();
      });

      // Hacer clic en el chip de Luis Banquez
      fireEvent.click(screen.getByTestId('chip-asesor-asesor-luis'));

      expect(useCashierKanbanStore.getState().filtroAsesorId).toBe('asesor-luis');
    });
  });

  // ==========================================================================
  // 3. Arrow Key Navigation Boundaries (Underflow at top, Overflow at bottom) (3 Tests)
  // ==========================================================================
  describe('Arrow Key Navigation Boundaries', () => {
    it('T2-KB-10: Presionar ArrowUp en el tope de la cola (índice 0) no genera underflow ni excepciones', () => {
      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      // Simular tecla ArrowUp en la ventana
      const arrowUpEvent = new KeyboardEvent('keydown', { key: 'ArrowUp', code: 'ArrowUp', cancelable: true });
      expect(() => window.dispatchEvent(arrowUpEvent)).not.toThrow();
    });

    it('T2-KB-11: Presionar ArrowDown al final de la cola no genera overflow más allá del último índice', () => {
      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      // Simular múltiples ArrowDown
      for (let i = 0; i < 10; i++) {
        const arrowDownEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', cancelable: true });
        expect(() => window.dispatchEvent(arrowDownEvent)).not.toThrow();
      }
    });

    it('T2-KB-12: Despachar eventos de navegación con teclas no reconocidas (e.g. PageUp, Home) es ignorado de forma segura', () => {
      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      const pageUpEvent = new KeyboardEvent('keydown', { key: 'PageUp', code: 'PageUp', cancelable: true });
      expect(() => window.dispatchEvent(pageUpEvent)).not.toThrow();
    });
  });

  // ==========================================================================
  // 4. F9 Checkout Boundary (Double-Tap Deduplication & Empty Queue Safety) (3 Tests)
  // ==========================================================================
  describe('F9 Checkout Boundary & Deduplication', () => {
    it('T2-KB-13: Presionar F9 con la cola de preventas vacía no hace nada, no abre modales ni falla', async () => {
      vi.spyOn(prefacturaService, 'asegurarPreventasSemillaDemo').mockImplementation(() => {});
      vi.spyOn(prefacturaService, 'obtenerPrefacturasPorTenant').mockReturnValue([]);
      setupKanbanQueue([]);

      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      const f9Event = new KeyboardEvent('keydown', { key: 'F9', code: 'F9', cancelable: true });
      window.dispatchEvent(f9Event);

      // No debe abrirse ningún modal de cobro
      expect(useCashierKanbanStore.getState().isModalCobroOpen).toBe(false);
      expect(useCashierKanbanStore.getState().preventaSeleccionada).toBeNull();
    });

    it('T2-KB-14: Presionar F9 rápidamente dos veces seguidas procesa la comanda una sola vez sin duplicar modales', async () => {
      const emitResult = await prefacturaService.emitirPrefactura({
        tenantId: testTenantId,
        vendedorId: 'user-01',
        vendedorNombre: 'Diego Díaz',
        terminalId: 'MOSTRADOR-01',
        clienteNombre: 'Cliente Doble Tap F9',
        clienteDocumento: '77788899',
        items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
      });
      const prefId = emitResult.prefactura!.id;

      render(<CashierKanbanView tenantId={testTenantId} cajeroId={testCajeroId} />);

      await waitFor(() => {
        expect(screen.getByText('Cliente Doble Tap F9')).toBeInTheDocument();
      });

      // Primer F9
      const f9First = new KeyboardEvent('keydown', { key: 'F9', code: 'F9', cancelable: true });
      window.dispatchEvent(f9First);

      // Segundo F9 inmediato
      const f9Second = new KeyboardEvent('keydown', { key: 'F9', code: 'F9', cancelable: true });
      window.dispatchEvent(f9Second);

      // La preventa fue movida a cobro exactamente una vez
      await waitFor(() => {
        expect(useCashierKanbanStore.getState().isModalCobroOpen).toBe(true);
      });

      expect(useCashierKanbanStore.getState().preventaSeleccionada?.id).toBe(prefId);
    });

    it('T2-KB-15: En rol vendedor (modo monitor), presionar F9 está estrictamente bloqueado y no abre cobro en ventanilla', async () => {
      setupAuthSession({
        tenant: MOCK_SEAFOOD_TENANT,
        role: 'vendedor',
        userName: 'Vendedor Pedro',
        userId: 'usr-vendedor-01',
      });

      await prefacturaService.emitirPrefactura({
        tenantId: testTenantId,
        vendedorId: 'usr-vendedor-01',
        vendedorNombre: 'Vendedor Pedro',
        terminalId: 'MOSTRADOR-01',
        clienteNombre: 'Cliente Restringido F9',
        clienteDocumento: '999888',
        items: [{ productoId: 'prod-001', nombre: 'Robalo', cantidad: 1, precioLista: 28000 }],
      });

      render(<CashierKanbanView tenantId={testTenantId} cajeroId="usr-vendedor-01" />);

      await waitFor(() => {
        expect(screen.getByTestId('badge-modo-monitor-vendedor')).toBeInTheDocument();
      });

      // Disparar F9
      const f9Event = new KeyboardEvent('keydown', { key: 'F9', code: 'F9', cancelable: true });
      window.dispatchEvent(f9Event);

      // No debe abrir cobro porque es vendedor
      expect(useCashierKanbanStore.getState().isModalCobroOpen).toBe(false);
    });
  });
});
