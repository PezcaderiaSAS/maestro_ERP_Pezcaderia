import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { NetworkSyncStatusBadge } from '../components/layout/NetworkSyncStatusBadge';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { ExecutiveTrafficLightWidget } from '../views/dashboard/components/ExecutiveTrafficLightWidget';
import { useEventStore } from '../store/useEventStore';
import { useOutboxSyncStore } from '../stores/useOutboxSyncStore';
import Swal from 'sweetalert2';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: false }),
  },
}));

vi.mock('../lib/supabase', () => ({
  getSupabaseClient: vi.fn(() => ({
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [{ id: 'test' }], error: null }),
    }),
  })),
}));

vi.mock('../services/posDraftService', () => ({
  PosDraftService: {
    fetchRemoteDrafts: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../services/outboxSyncService', () => ({
  OutboxSyncService: {
    obtenerPendientes: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../services/backgroundSyncWorker', () => ({
  BackgroundSyncWorker: {
    syncNow: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('TASK-066-16 (ERP-UX-016): Micro-indicador de red único de 8px', () => {
  const originalOnLine = navigator.onLine;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    });
    useEventStore.setState({ syncQueue: [] });
    useOutboxSyncStore.setState({ dlqTransactions: [] });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: originalOnLine,
    });
  });

  it('en estado online muestra un micro-punto verde de 8px sin píldora blanca ni texto ONLINE', () => {
    render(<NetworkSyncStatusBadge />);

    const indicator = screen.getByTestId('network-sync-indicator');
    expect(indicator).toBeInTheDocument();
    expect(indicator.className).not.toContain('bg-emerald-50');
    expect(screen.queryByText(/^\s*ONLINE\s*$/i)).not.toBeInTheDocument();

    const dot = screen.getByTestId('network-status-dot');
    expect(dot).toHaveClass('w-2', 'h-2', 'rounded-full', 'bg-emerald-500');

    expect(indicator.getAttribute('title')).toMatch(/Conectado/i);
    expect(indicator).toHaveAttribute('aria-label', expect.stringMatching(/Estado de sincronización: ONLINE/i));

    fireEvent.click(indicator);
    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Conexión a la Nube Estable',
        confirmButtonText: '🔄 Sincronizar Ahora',
      })
    );
  });

  it('en estado offline se expande a píldora visible de advertencia "Modo Offline (2)" y colapsa al volver online', () => {
    useEventStore.setState({
      syncQueue: [
        {
          id: 'job-1',
          eventTipo: 'SALE_COMPLETED',
          payload: {},
          estado: 'PENDIENTE',
          intentos: 0,
          timestamp: new Date().toISOString(),
        },
        {
          id: 'job-2',
          eventTipo: 'SALE_COMPLETED',
          payload: {},
          estado: 'PENDIENTE',
          intentos: 0,
          timestamp: new Date().toISOString(),
        },
      ],
    });

    render(<NetworkSyncStatusBadge />);

    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
    });
    fireEvent(window, new Event('offline'));

    const indicator = screen.getByTestId('network-sync-indicator');
    expect(indicator.className).not.toContain('bg-amber-50');
    expect(indicator.className).toContain('bg-rose-500/20');
    expect(indicator.className).toContain('border-rose-500/50');

    const offlinePill = screen.getByTestId('network-offline-pill');
    expect(offlinePill).toBeInTheDocument();
    expect(offlinePill).toHaveTextContent(/Modo Offline \(2\)/i);

    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    });
    fireEvent(window, new Event('online'));

    expect(screen.queryByTestId('network-offline-pill')).not.toBeInTheDocument();
    expect(screen.getByTestId('network-status-dot')).toBeInTheDocument();
  });

  it('mantiene visible el contador DLQ junto al punto de 8px cuando existen transacciones en Dead-Letter Queue', () => {
    useOutboxSyncStore.setState({
      dlqTransactions: [{ id: 'dlq-1' } as any],
    });

    render(<NetworkSyncStatusBadge />);

    expect(screen.getByTestId('network-status-dot')).toBeInTheDocument();
    expect(screen.getByText(/DLQ:\s*1/i)).toBeInTheDocument();
  });

  it('consolida los 3 indicadores en un único micro-indicador de red en todo el shell (Topbar + Sidebar + Semáforo)', () => {
    render(
      <div>
        <EnterpriseTopbar
          currentView="dashboard"
          onNavigateHome={vi.fn()}
          onNavigatePOS={vi.fn()}
          onToggleSidebar={vi.fn()}
          theme="pezcaderia-glass"
          onToggleTheme={vi.fn()}
        />
        <EnterpriseSidebar
          currentView="dashboard"
          onSelectView={vi.fn()}
          isOpen={true}
          onToggleOpen={vi.fn()}
          userRole="admin"
          onChangeRole={vi.fn()}
        />
        <ExecutiveTrafficLightWidget
          cajaDisponibleOverride={1000}
          pedidosListosOverride={0}
          pedidosEnRutaOverride={0}
          stockCriticoOverride={0}
        />
      </div>
    );

    const indicators = screen.getAllByTestId('network-sync-indicator');
    expect(indicators).toHaveLength(1);
    expect(screen.queryByText(/^\s*ONLINE\s*$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sistema Conectado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^\s*En Vivo\s*$/i)).not.toBeInTheDocument();
  });
});
