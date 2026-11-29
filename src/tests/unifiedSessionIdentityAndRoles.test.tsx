import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { AppRouteId, APP_ROUTES_METADATA } from '../routes/AppRoute';

describe('TASK-066-31 / ERP-UX-031 / CH-CPY-03: Unificación de Identidad de Usuario y Renombramiento de Master Super Admin GOD', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      currentUser: { id: 'usr-1', name: 'Diego Díaz', rol: 'admin' } as any,
      activeTenant: { id: 'ferreteria_josase', name: 'Ferretería Josase' } as any,
    });
    useAppStore.setState({
      currentUser: {
        empleadoId: 'emp-1',
        nombre: 'Diego Díaz',
        identificacion: '1098765432',
        cargo: 'Administrador General',
        rol: 'admin',
        avatarColor: 'from-blue-600 to-indigo-700',
        turnoIniciadoAt: new Date().toISOString(),
      },
      currentView: 'dashboard',
    });
  });

  it('1. EnterpriseSidebar no renderiza avatar duplicado ni bloque de usuario secundario ("Yu" / "Yurgen Moreno")', () => {
    render(
      <EnterpriseSidebar
        currentView="dashboard"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );

    // Verificamos que el sidebar no contenga bloque de usuario ni avatar duplicado
    expect(screen.queryByTestId('sidebar-user-header')).not.toBeInTheDocument();
    expect(screen.queryByText('Yurgen Moreno')).not.toBeInTheDocument();
    expect(screen.queryByText('Yu')).not.toBeInTheDocument();
  });

  it('2. EnterpriseSidebar renombra el módulo administrativo a "Configuración & Roles" y erradica el badge "GOD"', () => {
    render(
      <EnterpriseSidebar
        currentView="dashboard"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );

    const navSuperAdmin = screen.getByTestId('nav-superadmin');
    expect(navSuperAdmin).toBeInTheDocument();

    // Textos profesionales limpios
    expect(within(navSuperAdmin).getByText('Configuración & Roles')).toBeInTheDocument();
    expect(within(navSuperAdmin).queryByText(/Master Super Admin/i)).not.toBeInTheDocument();
    expect(within(navSuperAdmin).queryByText('GOD')).not.toBeInTheDocument();
    expect(within(navSuperAdmin).getByText('ADMIN')).toBeInTheDocument();
  });

  it('3. EnterpriseTopbar concentra la identidad de sesión unificada en el extremo superior derecho', () => {
    render(
      <EnterpriseTopbar
        currentView="dashboard"
        onNavigateHome={vi.fn()}
        onNavigatePOS={vi.fn()}
        onToggleSidebar={vi.fn()}
        theme="pezcaderia-glass"
        onToggleTheme={vi.fn()}
      />
    );

    const profileBtn = screen.getByTestId('topbar-user-profile');
    expect(profileBtn).toBeInTheDocument();

    // Avatar con iniciales calculadas consistentes
    const avatar = screen.getByTestId('topbar-user-avatar');
    expect(avatar).toHaveTextContent('DD'); // Diego Díaz -> DD

    // Nombre y rol profesional en cabecera
    expect(screen.getByTestId('topbar-user-name')).toHaveTextContent('Diego');
    expect(screen.getByTestId('topbar-user-role')).toHaveTextContent(/admin/i);
  });

  it('4. AppRoute oficial registra la ruta SUPERADMIN con título "Configuración & Roles" sin mención de GOD_MODE', () => {
    const route = APP_ROUTES_METADATA[AppRouteId.SUPERADMIN];
    expect(route).toBeDefined();
    expect(route.title).toBe('Configuración & Roles');
    expect(route.subtitle).not.toContain('GOD_MODE');
    expect(route.subtitle).toBe('Consola Global Multi-Tenant');
  });
});
