// src/tests/clientsDangerZoneDeactivate.test.tsx
// Test Suite TDD para TASK-066-49 / ERP-UX-049 / CH-CLI-11:
// Reubicar 'Desactivar Cliente' dentro del menú secundario '⋯' (solo roles admin/gerencia)
// con modal portalizado de confirmación que advierte cartera pendiente y facturas abiertas.

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { useClientStore, setClientDataService } from '../store/useClientStore';
import { LocalDataService } from '../services/LocalDataService';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import type { Cliente } from '../types/erp.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

const CLIENTE_CON_CARTERA: Cliente = {
  id: 'cli-dz-1',
  nombre: 'Pesquera del Norte S.A.S.',
  identificacion: '900112233',
  tipoIdentificacion: 'NIT',
  tipoPersona: 'JURIDICA',
  direccion: 'Cra 27 # 34-12',
  telefono: '3001112233',
  email: 'pagos@pesqueranorte.co',
  ciudad: 'Bucaramanga',
  tipoPrecio: 'MAYORISTA',
  encargadoCompras: 'Carlos Ruiz',
  cupoCredito: 3000000,
  activo: true,
};

const CLIENTE_SIN_CARTERA: Cliente = {
  id: 'cli-dz-2',
  nombre: 'Comercializadora Brisa Marina',
  identificacion: '900445566',
  tipoIdentificacion: 'NIT',
  tipoPersona: 'JURIDICA',
  direccion: 'Av 15 # 20-10',
  telefono: '3112223344',
  email: 'info@brisamarina.co',
  ciudad: 'Bucaramanga',
  tipoPrecio: 'POS',
  encargadoCompras: 'Ana Díaz',
  cupoCredito: 0,
  activo: true,
};

describe('TASK-066-49 / ERP-UX-049: Menú Secundario "⋯" y Modal Confirmación Desactivar Cliente', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientDataService({
      getAll: vi.fn().mockResolvedValue([CLIENTE_CON_CARTERA, CLIENTE_SIN_CARTERA]),
      create: vi.fn().mockResolvedValue(undefined),
      update: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    } as any);
    useAppStore.setState({ userRole: 'admin', currentView: 'clientes' });
    useAuthStore.setState({
      status: 'authenticated',
      currentUser: {
        id: 'usr-admin-1',
        email: 'admin@pezcaderia.co',
        nombre: 'Yurgen Admin',
        rol: 'admin',
        authProvider: 'email',
        tenantId: 'tenant-01',
      },
    });
    useClientStore.setState({ clientes: [CLIENTE_CON_CARTERA, CLIENTE_SIN_CARTERA] });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({
      cartera: [
        {
          id: 'FAC-101',
          clienteId: 'cli-dz-1',
          clienteNombre: CLIENTE_CON_CARTERA.nombre,
          fecha: new Date().toISOString(),
          total: 500000,
          saldo: 250000,
          items: [],
        } as any,
        {
          id: 'FAC-102',
          clienteId: 'cli-dz-1',
          clienteNombre: CLIENTE_CON_CARTERA.nombre,
          fecha: new Date().toISOString(),
          total: 300000,
          saldo: 200000,
          items: [],
        } as any,
      ],
    });
  });

  afterEach(() => {
    useClientStore.setState({ clientes: [] });
    useARStore.setState({ cartera: [] });
    setClientDataService(new LocalDataService());
  });

  it('1. Imposible desactivar accidentalmente desde barra superior: requiere menú "⋯" (solo admin/gerencia, ausente para vendedor)', () => {
    const { rerender } = render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-dz-1'));

    expect(screen.queryByTestId('btn-toggle-cliente-activo')).toBeNull();
    expect(screen.getByTestId('btn-client-actions-menu')).toBeInTheDocument();

    // Rol gerencia también ve el menú "⋯"
    useAppStore.setState({ userRole: 'gerencia' as any });
    rerender(<ClientsView />);
    expect(screen.getByTestId('btn-client-actions-menu')).toBeInTheDocument();

    // Rol vendedor no ve el menú "⋯"
    useAppStore.setState({ userRole: 'vendedor' });
    rerender(<ClientsView />);
    expect(screen.queryByTestId('btn-client-actions-menu')).toBeNull();
    expect(screen.queryByTestId('btn-toggle-cliente-activo')).toBeNull();
  });

  it('2. Al pulsar "Desactivar Cliente" con cartera pendiente abre modal con advertencia de saldo y facturas activas sin desactivar aún', () => {
    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-dz-1'));
    fireEvent.click(screen.getByTestId('btn-client-actions-menu'));
    fireEvent.click(screen.getByTestId('btn-toggle-cliente-activo'));

    const modal = screen.getByTestId('client-deactivate-modal');
    expect(modal).toBeInTheDocument();
    expect(modal).toHaveAttribute('role', 'dialog');

    const warning = screen.getByTestId('client-deactivate-warning');
    expect(warning).toHaveTextContent('$ 450.000');
    expect(warning).toHaveTextContent('2 facturas activas');

    // Aún sigue activo hasta confirmar explícitamente
    const stored = useClientStore.getState().clientes.find((c) => c.id === 'cli-dz-1');
    expect(stored?.activo).toBe(true);
  });

  it('3. Cancelar en el modal cierra la confirmación y mantiene activo al cliente', () => {
    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-dz-1'));
    fireEvent.click(screen.getByTestId('btn-client-actions-menu'));
    fireEvent.click(screen.getByTestId('btn-toggle-cliente-activo'));

    expect(screen.getByTestId('client-deactivate-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('btn-cancel-deactivate-client'));

    expect(screen.queryByTestId('client-deactivate-modal')).toBeNull();
    const stored = useClientStore.getState().clientes.find((c) => c.id === 'cli-dz-1');
    expect(stored?.activo).toBe(true);
  });

  it('4. Confirmar desactivación en el modal cambia activo=false en el store y cierra el modal', () => {
    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-dz-1'));
    fireEvent.click(screen.getByTestId('btn-client-actions-menu'));
    fireEvent.click(screen.getByTestId('btn-toggle-cliente-activo'));
    fireEvent.click(screen.getByTestId('btn-confirm-deactivate-client'));

    expect(screen.queryByTestId('client-deactivate-modal')).toBeNull();
    const stored = useClientStore.getState().clientes.find((c) => c.id === 'cli-dz-1');
    expect(stored?.activo).toBe(false);
  });

  it('5. Cliente sin deuda muestra estado limpio en el modal, y cliente inactivo permite reactivación directa desde "⋯"', () => {
    render(<ClientsView />);
    fireEvent.click(screen.getByTestId('client-card-cli-dz-2'));
    fireEvent.click(screen.getByTestId('btn-client-actions-menu'));
    fireEvent.click(screen.getByTestId('btn-toggle-cliente-activo'));

    expect(screen.getByTestId('client-deactivate-status-clean')).toBeInTheDocument();
    expect(screen.queryByTestId('client-deactivate-warning')).toBeNull();

    fireEvent.click(screen.getByTestId('btn-confirm-deactivate-client'));
    expect(useClientStore.getState().clientes.find((c) => c.id === 'cli-dz-2')?.activo).toBe(false);

    // Reactivar desde el menú secundario '⋯'
    fireEvent.click(screen.getByTestId('btn-client-actions-menu'));
    const activateItem = screen.getByTestId('btn-toggle-cliente-activo');
    expect(activateItem).toHaveTextContent(/Activar Cliente/i);
    fireEvent.click(activateItem);

    expect(screen.queryByTestId('client-deactivate-modal')).toBeNull();
    expect(useClientStore.getState().clientes.find((c) => c.id === 'cli-dz-2')?.activo).toBe(true);
  });
});
