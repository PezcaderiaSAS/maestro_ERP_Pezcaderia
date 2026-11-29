// src/tests/trafficLightTypographyAndBadges.test.tsx
// Test Suite TDD para TASK-066-34 / ERP-UX-034:
// Unificar tipografía de KPIs del Semáforo y corregir formato de badges:
// 1. Misma familia sans-serif con `tabular-nums` en las 3 tarjetas del Semáforo.
// 2. Remover símbolos `+` y flechas `↗` de textos explicativos y badges informativos.

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ExecutiveTrafficLightWidget } from '../views/dashboard/components/ExecutiveTrafficLightWidget';
import DashboardView from '../views/DashboardView';
import { useAuthStore } from '../store/useAuthStore';
import { useOrderStore } from '../store/useOrderStore';
import { useInventoryStore } from '../store/useInventoryStore';
import { cashService } from '../services/cashService';

describe('TASK-066-34 / ERP-UX-034: Unificación Tipográfica y Formato de Badges del Semáforo', () => {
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
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      } as any,
    });
    vi.spyOn(cashService, 'getTurnos').mockReturnValue([]);
    vi.spyOn(cashService, 'getMovimientos').mockReturnValue([]);
  });

  it('1. Las 3 tarjetas del Semáforo utilizan la misma familia sans-serif con tabular-nums (cero font-mono)', () => {
    render(
      <ExecutiveTrafficLightWidget
        cajaDisponibleOverride={1500000}
        pedidosListosOverride={4}
        pedidosEnRutaOverride={2}
        stockCriticoOverride={3}
      />
    );

    const cardCaja = screen.getByTestId('traffic-light-caja');
    const cardDespachos = screen.getByTestId('traffic-light-despachos');
    const cardStock = screen.getByTestId('traffic-light-stock');

    // Tarjeta 1: Caja Disponible
    const kpiCaja = within(cardCaja).getByText('$1.500.000');
    expect(kpiCaja).toBeInTheDocument();
    expect(kpiCaja.className).toContain('font-sans');
    expect(kpiCaja.className).toContain('tabular-nums');
    expect(kpiCaja.className).not.toContain('font-mono');

    // Desglose de Caja
    const desgloseCaja = screen.getByTestId('caja-disponible-desglose');
    expect(desgloseCaja.className).toContain('font-sans');
    expect(desgloseCaja.className).toContain('tabular-nums');
    expect(desgloseCaja.className).not.toContain('font-mono');

    // Tarjeta 2: Despachos B2B
    const kpiDespachos = within(cardDespachos).getByText('6 Pedidos');
    expect(kpiDespachos).toBeInTheDocument();
    expect(kpiDespachos.className).toContain('font-sans');
    expect(kpiDespachos.className).toContain('tabular-nums');
    expect(kpiDespachos.className).not.toContain('font-mono');

    // Tarjeta 3: Stock Crítico
    const kpiStock = within(cardStock).getByText('3 Productos Bajo Buffer');
    expect(kpiStock).toBeInTheDocument();
    expect(kpiStock.className).toContain('font-sans');
    expect(kpiStock.className).toContain('tabular-nums');
    expect(kpiStock.className).not.toContain('font-mono');
  });

  it('2. Los textos explicativos y badges no contienen símbolos "+" ni flechas "↗" descontextualizadas', () => {
    render(
      <ExecutiveTrafficLightWidget
        cajaDisponibleOverride={500000}
        pedidosListosOverride={2}
        pedidosEnRutaOverride={1}
        stockCriticoOverride={1}
      />
    );

    const widget = screen.getByTestId('executive-traffic-light-widget');
    // Ningún texto explicativo o badge debe contener flecha ↗ ni +
    expect(widget.textContent).not.toContain('↗');
    expect(widget.textContent).not.toContain('➔');
  });

  it('3. Las MetricCards del DashboardView muestran badges limpios sin "+" ni flecha "↗" ante textos descriptivos', () => {
    render(<DashboardView ventas={[]} devoluciones={[]} />);

    const badgeVentas = screen.getByTestId('metric-ventas-dia-badge');
    const badgeCaja = screen.getByTestId('metric-caja-chica-badge');
    const badgeDigital = screen.getByTestId('metric-canales-digitales-badge');
    const badgeDevoluciones = screen.getByTestId('metric-card-credit-notes-badge');

    // Badges descriptivos limpios
    expect(badgeVentas).toHaveTextContent('0 transacciones');
    expect(badgeVentas.textContent).not.toContain('+');
    expect(badgeVentas.textContent).not.toContain('↗');

    expect(badgeCaja).toHaveTextContent('Ventas físicas en mostrador');
    expect(badgeCaja.textContent).not.toContain('+');
    expect(badgeCaja.textContent).not.toContain('↗');

    expect(badgeDigital).toHaveTextContent('Canales e-commerce sincronizados');
    expect(badgeDigital.textContent).not.toContain('+');
    expect(badgeDigital.textContent).not.toContain('↗');

    expect(badgeDevoluciones).toHaveTextContent('Sin devoluciones hoy');
    expect(badgeDevoluciones.textContent).not.toContain('+');
    expect(badgeDevoluciones.textContent).not.toContain('↗');

    // MetricCards usan font-sans tabular-nums
    const valVentas = screen.getByTestId('metric-ventas-dia-value');
    expect(valVentas.className).toContain('font-sans');
    expect(valVentas.className).toContain('tabular-nums');
    expect(valVentas.className).not.toContain('font-mono');
  });
});
