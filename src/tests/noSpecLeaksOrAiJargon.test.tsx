import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import DashboardView from '../views/DashboardView';
import { ExecutiveTrafficLightWidget } from '../views/dashboard/components/ExecutiveTrafficLightWidget';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useOrderStore } from '../store/useOrderStore';
import { useInventoryStore } from '../store/useInventoryStore';

// Mock dependencies
vi.mock('../services/cashService', () => ({
  cashService: {
    getTurnos: vi.fn(() => []),
    getMovimientos: vi.fn(() => []),
  },
  calcularResumenContableTurno: vi.fn(() => ({
    baseInicial: 0,
    totalIngresos: 0,
    totalEgresos: 0,
    saldoTeoricoEsperado: 0,
  })),
}));

vi.mock('../services/metricsService', () => ({
  calculateDashboardMetrics: vi.fn(() => ({
    totalSalesToday: 1500000,
    salesTodayCount: 12,
    isolatedCajaFisica: 850000,
    totalDigitalSales: 650000,
    totalDevoluciones: 0,
  })),
}));

describe('TASK-066-30 / ERP-UX-030: Erradicación de Fugas de Documentación Interna (RN-XX) y Jerga de IA en la UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      currentUser: { id: 'usr-admin', name: 'Administrador General', rol: 'admin' } as any,
      activeTenant: { id: 'ferreteria_josase', name: 'Ferretería Josase' } as any,
    });
    useAppStore.setState({ userRole: 'admin', currentView: 'dashboard' });
    useOrderStore.setState({ quotations: [] });
    useInventoryStore.setState({ products: [], stock: {} });
  });

  it('1. ExecutiveTrafficLightWidget no contiene destellos (✨/Sparkles), jerga informal ni "Regla del Niño de 12 Años"', () => {
    render(<ExecutiveTrafficLightWidget />);

    const widget = screen.getByTestId('executive-traffic-light-widget');
    expect(widget).toBeInTheDocument();

    // Verificación de ausencia de jerga interna y de diseño
    expect(screen.queryByText(/Regla del Niño de 12 Años/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Niño de 12 Años/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Tablero Táctil \(3 Pasos\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ver Tablero Táctil/i)).not.toBeInTheDocument();

    // Verificación de microcopy profesional
    expect(
      screen.getByText(/Monitoreo ejecutivo de caja, despachos e inventario en tiempo real/i)
    ).toBeInTheDocument();
  });

  it('2. DashboardView erradica identificadores técnicos (RN-06, RN-03) de las tarjetas de métricas visibles', () => {
    render(<DashboardView />);

    // Verificación de ausencia de tags técnicos en textos visibles
    expect(screen.queryByText(/RN-06/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/RN-03/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Excluye canales digitales \(RN-06\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Procesado en cola \(RN-03\)/i)).not.toBeInTheDocument();

    // Verificación de microcopy corporativo limpio
    expect(screen.getByText(/Ventas físicas en mostrador/i)).toBeInTheDocument();
    expect(screen.getByText(/Canales e-commerce sincronizados/i)).toBeInTheDocument();
  });

  it('3. Componentes de precios y pedidos erradican (RN-XX) y jerga en textos visibles', async () => {
    // Verificamos que PricingConfigManager no tenga (RN-06)
    const { PricingConfigManager } = await import('../views/pricing/components/PricingConfigManager');
    const { DEFAULT_PRICING_GLOBAL_CONFIG } = await import('../services/pricing/pricingConfigService');
    const { unmount } = render(
      <PricingConfigManager
        userRole="admin"
        globalConfig={DEFAULT_PRICING_GLOBAL_CONFIG}
        onSaveConfig={vi.fn()}
      />
    );
    expect(screen.queryByText(/RN-06/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Redondeo Estricto al Peso Entero en COP/i)).toBeInTheDocument();
    unmount();
  });
});
