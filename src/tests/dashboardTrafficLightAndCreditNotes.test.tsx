import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ExecutiveTrafficLightWidget } from '../views/dashboard/components/ExecutiveTrafficLightWidget';
import DashboardView from '../views/DashboardView';
import { AppRouteId } from '../routes/AppRoute';
import { useAuthStore } from '../store/useAuthStore';
import { useOrderStore } from '../store/useOrderStore';
import { useInventoryStore } from '../store/useInventoryStore';
import { cashService } from '../services/cashService';

describe('TASK-066-21 (ERP-UX-021 / CH-CLR-04): Semáforo 1 Enlace & Notas de Crédito Gris en $0', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useOrderStore.setState({ quotations: [] });
    useInventoryStore.setState({ products: [], stock: {} });
    useAuthStore.setState({
      activeTenant: {
        id: 'tenant-01',
        razonSocial: 'La Pezcadería del Mar S.A.S.',
        nit: '901.888.777-4',
        ciudad: 'Bucaramanga',
        telefono: '3101234567',
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    });
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([]);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);
  });

  it('1. Cada tarjeta del Semáforo tiene un único CTA limpio al pie sin flecha duplicada ni textos redundantes', () => {
    const onNavigate = vi.fn();
    render(
      <ExecutiveTrafficLightWidget
        cajaDisponibleOverride={0}
        pedidosListosOverride={0}
        pedidosEnRutaOverride={0}
        stockCriticoOverride={0}
        onNavigate={onNavigate}
      />
    );

    const cardCaja = screen.getByTestId('traffic-light-caja');
    const cardDespachos = screen.getByTestId('traffic-light-despachos');
    const cardStock = screen.getByTestId('traffic-light-stock');

    expect(within(cardCaja).getByTestId('traffic-light-caja-cta')).toHaveTextContent('Abrir Arqueo & Caja');
    expect(within(cardDespachos).getByTestId('traffic-light-despachos-cta')).toHaveTextContent('Ir a Despachos');
    expect(within(cardStock).getByTestId('traffic-light-stock-cta')).toHaveTextContent('Inspeccionar Cuarto Frío');

    expect(cardCaja.querySelectorAll('.lucide-arrow-right')).toHaveLength(1);
    expect(cardDespachos.querySelectorAll('.lucide-arrow-right')).toHaveLength(1);
    expect(cardStock.querySelectorAll('.lucide-arrow-right')).toHaveLength(1);

    expect(screen.queryByText(/Ir a Caja ➔/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ver Tablero Táctil/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ir a Inventario ➔/i)).not.toBeInTheDocument();

    fireEvent.click(cardCaja);
    expect(onNavigate).toHaveBeenCalledWith(AppRouteId.CASH_DESK);
    fireEvent.click(cardDespachos);
    expect(onNavigate).toHaveBeenCalledWith(AppRouteId.ORDERS_KANBAN);
    fireEvent.click(cardStock);
    expect(onNavigate).toHaveBeenCalledWith(AppRouteId.INVENTORY);
  });

  it('2. Notas de Crédito Hoy en $0 renderiza en gris neutro (#94A3B8) sin rojo alerta (CH-CLR-04)', () => {
    render(<DashboardView ventas={[]} devoluciones={[]} />);

    const card = screen.getByTestId('metric-card-credit-notes');
    const valueEl = screen.getByTestId('metric-card-credit-notes-value');
    const badgeEl = screen.getByTestId('metric-card-credit-notes-badge');

    expect(valueEl).toHaveTextContent('$0');
    expect(valueEl.className).toContain('text-[#94A3B8]');
    expect(badgeEl.className).toContain('text-[#94A3B8]');
    expect(card.innerHTML).not.toMatch(/rose-|red-/);
  });

  it('3. Notas de Crédito Hoy con valor > $0 activa color rojo alerta (rose)', () => {
    const devoluciones = [
      {
        id: 'dev-1',
        fechaValidacion: new Date().toISOString(),
        items: [{ cantidadRecibida: 1, precioUnitarioVenta: 45000 }],
      },
    ];

    render(<DashboardView ventas={[]} devoluciones={devoluciones} />);

    const valueEl = screen.getByTestId('metric-card-credit-notes-value');
    const badgeEl = screen.getByTestId('metric-card-credit-notes-badge');

    expect(valueEl).toHaveTextContent('$45.000');
    expect(valueEl.className).toContain('text-rose-300');
    expect(badgeEl.className).toContain('bg-rose-500/20');
    expect(badgeEl.className).toContain('text-rose-300');
  });
});
