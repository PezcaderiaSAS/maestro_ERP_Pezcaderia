// src/tests/clientsVendedorRbacSecurity.test.tsx
// Test Suite TDD para TASK-066-40 / ERP-UX-040:
// Bloquear acciones destructivas/admin para rol VENDEDOR (Reset DB, cambio de tenant,
// Importar CSV/Excel y Desactivar Cliente) tanto en UI como en capa de store/servicio (HTTP 403).

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ClientsView from '../views/ClientsView';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { AppRouter } from '../routes/AppRouter';
import { useClientStore } from '../store/useClientStore';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useOrderStore } from '../store/useOrderStore';
import { useARStore } from '../store/useARStore';
import { databasePurgeService } from '../services/databasePurgeService';
import {
  assertAdminClientPermission,
  canPerformAdminClientAction,
} from '../utils/clientRbacGuard';
import type { Cliente } from '../types/erp.types';
import type { TenantData } from '../types/auth.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

const TENANT_A: TenantData = {
  id: 'tenant-03',
  razonSocial: 'Ferretería & Eléctricos Josase S.A.S.',
  nit: '900.543.210-9',
  ciudad: 'Bucaramanga',
  telefono: '3157778899',
  activo: true,
  createdAt: '2026-01-01T00:00:00Z',
};

const TENANT_B: TenantData = {
  id: 'tenant-01',
  razonSocial: 'La Pezcadería del Mar S.A.S.',
  nit: '901.888.777-4',
  ciudad: 'Bucaramanga',
  telefono: '3101234567',
  activo: true,
  createdAt: '2026-01-01T00:00:00Z',
};

const CLIENTE_MOCK: Cliente = {
  id: 'cli-rbac-01',
  nombre: 'Distribuidora del Caribe S.A.S.',
  identificacion: '900111222',
  tipoIdentificacion: 'NIT',
  tipoPersona: 'JURIDICA',
  direccion: 'Cra 27 # 34-12',
  telefono: '3001112233',
  email: 'ventas@caribe.com',
  ciudad: 'Bucaramanga',
  tipoPrecio: 'POS',
  encargadoCompras: 'Marta Gómez',
  cupoCredito: 5000000,
  activo: true,
};

describe('TASK-066-40 / ERP-UX-040: Bloqueo RBAC para Rol VENDEDOR en Directorio de Clientes y Shell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ userRole: 'vendedor', currentView: 'clientes' });
    useAuthStore.setState({
      status: 'authenticated',
      activeTenant: TENANT_A,
      currentUser: {
        id: 'user-josase-01',
        email: 'diegodiaz@ferreteriajosase.com',
        nombre: 'Diego Díaz',
        rol: 'vendedor',
        authProvider: 'email',
        tenantId: 'tenant-03',
      },
      error: null,
      isTenantSelectorOpen: false,
    });
    useClientStore.setState({ clientes: [CLIENTE_MOCK] });
    useOrderStore.setState({ ventas: [] });
    useARStore.setState({ cartera: [] });
  });

  afterEach(() => {
    useAppStore.setState({ userRole: 'admin', currentView: 'dashboard' });
    useAuthStore.setState({
      currentUser: {
        id: 'usr-admin-01',
        email: 'admin@pezcaderia.com',
        nombre: 'Admin Reset',
        rol: 'admin',
        authProvider: 'email',
        tenantId: 'tenant-01',
      },
      activeTenant: TENANT_B,
      error: null,
    });
  });

  it('1. Helper RBAC (clientRbacGuard): bloquea las 4 acciones admin con HTTP 403 para rol vendedor (incluso si authRole heredado dice admin)', () => {
    const acciones = ['RESET_DB', 'SWITCH_TENANT', 'IMPORT_CLIENTS_CSV', 'TOGGLE_CLIENT_STATUS'] as const;

    for (const action of acciones) {
      expect(canPerformAdminClientAction(action, 'vendedor', 'admin')).toBe(false);
      const res = assertAdminClientPermission(action, 'vendedor', 'admin');
      expect(res.allowed).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toMatch(/403/);
    }

    for (const action of acciones) {
      expect(canPerformAdminClientAction(action, 'admin', 'admin')).toBe(true);
      const res = assertAdminClientPermission(action, 'admin', 'admin');
      expect(res.allowed).toBe(true);
      expect(res.statusCode).toBe(200);
    }
  });

  it('2. ClientsView como VENDEDOR: suprime Importar CSV/Excel y Desactivar Cliente del DOM manteniendo operativa comercial', () => {
    render(<ClientsView />);

    expect(screen.queryByTestId('btn-importar-clientes-csv')).toBeNull();
    expect(screen.queryByText(/Importar CSV\/Excel/i)).toBeNull();

    // Seleccionar un cliente
    fireEvent.click(screen.getByTestId('client-card-cli-rbac-01'));

    expect(screen.queryByTestId('btn-client-actions-menu')).toBeNull();
    expect(screen.queryByTestId('btn-toggle-cliente-activo')).toBeNull();
    expect(screen.queryByText(/Desactivar Cliente/i)).toBeNull();
    expect(screen.queryByText(/Activar Cliente/i)).toBeNull();

    // Operación comercial permitida para vendedor
    expect(screen.getByText(/Nuevo Cliente/i)).toBeInTheDocument();
    expect(screen.getByText(/Guardar Cambios/i)).toBeInTheDocument();
  });

  it('3. ClientsView como ADMIN: sí renderiza Importar CSV/Excel y Desactivar Cliente', () => {
    useAppStore.setState({ userRole: 'admin' });
    useAuthStore.setState({
      currentUser: {
        id: 'usr-admin-01',
        email: 'admin@pezcaderia.com',
        nombre: 'Yurgen Admin',
        rol: 'admin',
        authProvider: 'email',
        tenantId: 'tenant-03',
      },
    });

    render(<ClientsView />);

    expect(screen.getByTestId('btn-importar-clientes-csv')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('client-card-cli-rbac-01'));
    expect(screen.queryByTestId('btn-toggle-cliente-activo')).toBeNull();
    fireEvent.click(screen.getByTestId('btn-client-actions-menu'));
    expect(screen.getByTestId('btn-toggle-cliente-activo')).toHaveTextContent(/Desactivar Cliente/i);
  });

  it('4. EnterpriseSidebar & EnterpriseTopbar como VENDEDOR: ausentes Reset DB y conmutador de empresa en DOM', () => {
    const { container, rerender } = render(
      <>
        <EnterpriseTopbar
          currentView="clientes"
          onNavigateHome={vi.fn()}
          onNavigatePOS={vi.fn()}
          onToggleSidebar={vi.fn()}
          theme="pezcaderia-glass"
          onToggleTheme={vi.fn()}
        />
        <EnterpriseSidebar
          currentView="clientes"
          onSelectView={vi.fn()}
          isOpen={true}
          onToggleOpen={vi.fn()}
          userRole="vendedor"
          onChangeRole={vi.fn()}
        />
      </>
    );

    expect(container.querySelector('#topbar-btn-purge-db')).toBeNull();
    expect(container.querySelector('#sidebar-btn-tenant-selector')).toBeNull();
    expect(screen.queryByTestId('tenant-dropdown-popover')).toBeNull();
    expect(screen.getByTestId('sidebar-tenant-badge-readonly')).toHaveTextContent(/Josase/i);

    // Como Admin sí aparece el conmutador multiempresa en Sidebar
    rerender(
      <EnterpriseSidebar
        currentView="clientes"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );
    expect(container.querySelector('#sidebar-btn-tenant-selector')).toBeInTheDocument();
  });

  it('5. Capa Store / API (HTTP 403): bloquea toggleClienteActivo, importarClientesMasivo y switchTenant cuando opera un vendedor', () => {
    const toggleRes = useClientStore.getState().toggleClienteActivo('cli-rbac-01');
    expect(toggleRes.allowed).toBe(false);
    expect(toggleRes.statusCode).toBe(403);
    expect(useClientStore.getState().clientes[0].activo).toBe(true);

    const importRes = useClientStore.getState().importarClientesMasivo([
      { ...CLIENTE_MOCK, id: 'cli-nuevo-forbidden', identificacion: '999888777' },
    ]);
    expect(importRes.allowed).toBe(false);
    expect(importRes.statusCode).toBe(403);
    expect(useClientStore.getState().clientes).toHaveLength(1);

    useAuthStore.getState().switchTenant(TENANT_B, { syncStores: false });
    expect(useAuthStore.getState().activeTenant?.id).toBe(TENANT_A.id);
    expect(useAuthStore.getState().error).toMatch(/403/);
  });

  it('6. Reset DB y ruta #/superadmin bloqueados (HTTP 403) para rol VENDEDOR', async () => {
    const purgeRes = await databasePurgeService.purgeLocalDatabase({
      tenantId: 'tenant-03',
      limpiarRemotoSupabase: false,
      actorRole: 'vendedor',
    });

    expect(purgeRes.success).toBe(false);
    expect(purgeRes.statusCode).toBe(403);
    expect(purgeRes.error).toMatch(/403/);
    expect(useClientStore.getState().clientes[0].id).toBe('cli-rbac-01');

    useAppStore.setState({ userRole: 'vendedor', currentView: 'superadmin' });
    render(
      <AppRouter
        handleCancelarPedidoDigital={vi.fn()}
        handleAprobarPedidoManual={vi.fn()}
      />
    );
    expect(screen.getByTestId('rbac-403-view')).toHaveTextContent(/403/);
    expect(screen.queryByText(/Reset DB|Purgar Base de Datos/i)).toBeNull();
  });
});
