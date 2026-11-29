import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { CashierKanbanView } from '../views/pos/components/CashierKanbanView';
import { useAuthStore } from '../store/useAuthStore';
import { useAppStore } from '../store/useAppStore';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';

describe('TASK-066-32 / ERP-UX-032: Reemplazo de Rojo Peligro en Ítems Activos Neutros por Color Primario (#0EA5E9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      currentUser: { id: 'usr-admin', name: 'Administrador General', rol: 'admin' } as any,
      activeTenant: { id: 'pezcaderia_central', name: 'La Pezcadería SAS' } as any,
    });
  });

  afterEach(() => {
    useAuthStore.setState({
      currentUser: null,
      activeTenant: null,
    });
  });

  it('1. EnterpriseSidebar aplica color primario sky-500 (#0EA5E9) al ítem de navegación activo en lugar de bg-red-600', () => {
    render(
      <EnterpriseSidebar
        currentView="pos"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );

    const activeNavPos = screen.getByTestId('nav-pos');
    expect(activeNavPos).toBeInTheDocument();

    // Verificación de color primario de marca (#0EA5E9 / sky-500)
    expect(activeNavPos.className).toMatch(/bg-sky-500|bg-\[#0EA5E9\]/);
    expect(activeNavPos.className).toContain('text-white');

    // Erradicación de color rojo peligro en selección activa neutra
    expect(activeNavPos.className).not.toMatch(/bg-red-600|bg-\[#EF4444\]|bg-red-700/);
  });

  it('2. EnterpriseSidebar aplica text-sky-600 al badge del ítem activo en lugar de text-red-600', () => {
    render(
      <EnterpriseSidebar
        currentView="superadmin"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );

    const activeNavSuperadmin = screen.getByTestId('nav-superadmin');
    expect(activeNavSuperadmin).toBeInTheDocument();

    const badge = within(activeNavSuperadmin).getByText('ADMIN');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('text-sky-600');
    expect(badge.className).not.toContain('text-red-600');
  });

  it('3. CashierKanbanView aplica color primario sky-500 al filtro neutro "Todos" activo en lugar de bg-red-600', () => {
    useCashierKanbanStore.setState({
      preventas: [
        {
          id: 'prev-1',
          codigoPreventa: 'PREV-001',
          clienteNombre: 'Cliente Prueba 1',
          items: [],
          subtotal: 50000,
          total: 50000,
          estado: 'EN_COLA',
          vendedorNombre: 'Carlos Mostrador',
          fechaCreacion: new Date().toISOString(),
        } as any,
      ],
      filtroAsesorId: 'TODOS',
      preventaSeleccionada: null,
      isModalCobroOpen: false,
      isLoading: false,
    });

    render(<CashierKanbanView tenantId="pezcaderia_central" cajeroId="usr-cajero-1" />);

    const chipTodos = screen.getByTestId('chip-asesor-todos');
    expect(chipTodos).toBeInTheDocument();

    // Verificación de color primario (#0EA5E9 / sky-500) en el filtro activo
    expect(chipTodos.className).toMatch(/bg-sky-500|bg-\[#0EA5E9\]/);
    expect(chipTodos.className).toContain('text-white');

    // Erradicación de color rojo peligro en el filtro neutro
    expect(chipTodos.className).not.toMatch(/bg-red-600|bg-\[#EF4444\]|bg-red-700/);
  });

  it('4. TASK-067-05 (ERP-UX-059): ítem activo usa borde izquierdo #0EA5E9 (border-l-4) y fondo sutil en Dark y Light Mode', () => {
    useAppStore.setState({ theme: 'pezcaderia-glass' });
    const { rerender } = render(
      <EnterpriseSidebar
        currentView="pos"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );

    const activeDark = screen.getByTestId('nav-pos');
    expect(activeDark.className).toContain('border-l-4');
    expect(activeDark.className).toContain('border-l-[#0EA5E9]');
    expect(activeDark.className).toContain('bg-sky-500/15');
    expect(activeDark.querySelector('svg')?.getAttribute('class')).toContain('text-[#0EA5E9]');

    useAppStore.setState({ theme: 'pezcaderia-light' });
    rerender(
      <EnterpriseSidebar
        currentView="pos"
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        userRole="admin"
        onChangeRole={vi.fn()}
      />
    );

    const activeLight = screen.getByTestId('nav-pos');
    expect(activeLight.className).toContain('border-l-4');
    expect(activeLight.className).toContain('border-l-[#0EA5E9]');
    expect(activeLight.className).toContain('bg-sky-50');
    expect(activeLight.className).toContain('text-[#0369A1]');

    useAppStore.setState({ theme: 'pezcaderia-glass' });
  });
});
