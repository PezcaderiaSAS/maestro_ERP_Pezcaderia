// src/tests/clientsTabbedProfileAndKpiHeader.test.tsx
// Test Suite TDD para TASK-066-54 / ERP-UX-054:
// Organizar ficha de cliente en 3 pestañas limpias (`Datos Fiscales (DIAN)`,
// `Condiciones Comerciales & Cupo`, `Historial de Facturas y Cartera`) con
// indicadores rápidos en cabecera (`Cupo Disponible`, `Cartera Vencida`, `Última Compra`).

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useClientStore } from '../store/useClientStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';

describe('TASK-066-54 / ERP-UX-054: Ficha de Cliente en 3 Pestañas e Indicadores Rápidos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      activeTenant: { id: 'ten-tabs', razonSocial: 'La Pezcadería' } as any,
      currentUser: { id: 'usr-admin', rol: 'admin', nombre: 'Admin' } as any,
    });
    useAppStore.setState({
      userRole: 'admin' as any,
      currentUser: { id: 'usr-admin', rol: 'admin', nombre: 'Admin' } as any,
    });
    useClientStore.setState({
      clientes: [
        {
          id: 'cli-tab-1',
          tenantId: 'ten-tabs',
          nombre: 'Restaurante Bahía Azul',
          identificacion: '900111222',
          tipoIdentificacion: 'NIT',
          digitoVerificacion: '3',
          tipoPersona: 'JURIDICA',
          cupoCredito: 2000000,
          tipoPrecio: 'RESTAURANTE',
          activo: true,
        } as any,
      ],
      fetchClientes: vi.fn().mockResolvedValue(undefined),
    } as any);
    useOrderStore.setState({
      ventas: [
        {
          id: 'FAC-101',
          clienteId: 'cli-tab-1',
          fecha: '2026-11-20T10:00:00Z',
          total: 350000,
          metodoPago: 'CREDITO',
          actor: 'Diego',
          items: [{ id: '1' }],
        } as any,
      ],
    } as any);
    useARStore.setState({
      cartera: [
        {
          id: 'CAR-101',
          clienteId: 'cli-tab-1',
          fecha: '2026-11-20T10:00:00Z',
          total: 350000,
          saldo: 500000,
        } as any,
      ],
    } as any);
  });

  it('1. Renderiza cabecera con Cupo Disponible, Cartera Vencida y Última Compra actualizados al seleccionar cliente', () => {
    render(<ClientsView />);

    // Seleccionar cliente en la lista
    fireEvent.click(screen.getByText('Restaurante Bahía Azul'));

    expect(screen.getByTestId('client-kpi-header')).toBeInTheDocument();
    // Cupo 2.000.000 - Deuda 500.000 = 1.500.000
    expect(screen.getByTestId('client-kpi-cupo-disponible')).toHaveTextContent('$ 1.500.000');
    expect(screen.getByTestId('client-kpi-cartera-vencida')).toHaveTextContent('$ 500.000');
    expect(screen.getByTestId('client-kpi-ultima-compra').textContent).not.toBe('Sin compras');
  });

  it('2. Organiza la ficha en 3 pestañas y conmuta la visibilidad sin ocultar secciones del DOM', () => {
    render(<ClientsView />);

    const tabFiscal = screen.getByTestId('tab-client-fiscal');
    const tabComercial = screen.getByTestId('tab-client-comercial');
    const tabHistorial = screen.getByTestId('tab-client-historial');

    const panelFiscal = screen.getByTestId('tabpanel-client-fiscal');
    const panelComercial = screen.getByTestId('tabpanel-client-comercial');
    const panelHistorial = screen.getByTestId('tabpanel-client-historial');

    // Estado inicial: Datos Fiscales (DIAN) activo
    expect(tabFiscal).toHaveAttribute('aria-selected', 'true');
    expect(panelFiscal.className).not.toContain('hidden');
    expect(panelComercial.className).toContain('hidden');
    expect(panelHistorial.className).toContain('hidden');

    // Cambiar a Condiciones Comerciales & Cupo
    fireEvent.click(tabComercial);
    expect(tabComercial).toHaveAttribute('aria-selected', 'true');
    expect(panelFiscal.className).toContain('hidden');
    expect(panelComercial.className).not.toContain('hidden');
    expect(panelHistorial.className).toContain('hidden');

    // Cambiar a Historial de Facturas y Cartera
    fireEvent.click(tabHistorial);
    expect(tabHistorial).toHaveAttribute('aria-selected', 'true');
    expect(panelFiscal.className).toContain('hidden');
    expect(panelComercial.className).toContain('hidden');
    expect(panelHistorial.className).not.toContain('hidden');
  });
});
