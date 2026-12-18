import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EnterpriseSidebar } from '../components/layout/EnterpriseSidebar';
import { getInitialSidebarOpen } from '../store/useAppStore';

describe('TASK-037-03: EnterpriseSidebar UX Laws & Compact Rail Suite', () => {
  const defaultProps = {
    currentView: 'pos' as any,
    onSelectView: vi.fn(),
    isOpen: false, // Inicia en modo Rail Compacto
    onToggleOpen: vi.fn(),
    onChangeRole: vi.fn(),
    userRole: 'admin',
  };

  it('1. Renderiza el Sidebar en modo Rail Compacto (64px) en escritorio/laptop', () => {
    const { container } = render(<EnterpriseSidebar {...defaultProps} />);
    const aside = container.querySelector('aside');
    expect(aside).toBeInTheDocument();
    // En modo colapsado debe tener ancho compacto (w-16 = 64px)
    expect(aside?.className).toContain('w-16');
  });

  it('2. En modo Rail Compacto, cada botón de navegación cuenta con hit-box ergonómico de 48px (Ley de Fitts)', () => {
    render(<EnterpriseSidebar {...defaultProps} />);
    const posButton = screen.getByTestId('nav-pos');
    expect(posButton).toBeInTheDocument();
    // Clases ergonómicas de hit-target (h-11 o h-12 y w-11 o w-12)
    expect(posButton.className).toMatch(/h-(11|12)/);
  });

  it('3. Implementa Progressive Disclosure con tooltips flotantes translúcidos (hover y focus-visible) en modo colapsado', () => {
    render(<EnterpriseSidebar {...defaultProps} />);
    const posButton = screen.getByTestId('nav-pos');
    // El botón debe contener el tooltip flotante con role="tooltip" y soporte focus-visible
    expect(posButton.getAttribute('aria-label')).toBe('Punto de Venta (POS)');
    const tooltip = posButton.querySelector('.sidebar-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveAttribute('role', 'tooltip');
    expect(tooltip?.className).toContain('group-focus-visible:opacity-100');
    expect(tooltip?.className).toContain('group-focus-visible:translate-x-0');
  });

  it('4. Alterna entre modo compacto (64px) y expandido al invocar onToggleOpen o presionar Ctrl+B', () => {
    const onToggleOpen = vi.fn();
    render(<EnterpriseSidebar {...defaultProps} onToggleOpen={onToggleOpen} />);

    // Disparar atajo de teclado Ctrl+B
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(onToggleOpen).toHaveBeenCalled();
  });

  it('5. Muestra los 5 dominios canónicos estructurados según la Ley de Miller (<= 7 opciones por dominio) y acordeón excluyente', () => {
    render(<EnterpriseSidebar {...defaultProps} isOpen={true} userRole="vendedor" />);
    // Verificar que los encabezados de dominio visibles para vendedor estén presentes
    expect(screen.getByText('Operación Diaria')).toBeInTheDocument();
    expect(screen.getByText('Comercial y Clientes')).toBeInTheDocument();
    expect(screen.getByText('Administración y Finanzas')).toBeInTheDocument();
    // Con currentView="pos", solo Operación Diaria está expandido (Punto de Venta (POS) y Comandas)
    expect(screen.getAllByRole('button', { name: /Punto de Venta|Comandas/ })).toHaveLength(2);
    // Al expandir Comercial y Clientes, se muestra Clientes y se colapsa Operación Diaria (máx 1 abierto)
    fireEvent.click(screen.getByTestId('sidebar-accordion-toggle-comercial_clientes'));
    expect(screen.getByTestId('nav-clientes')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Punto de Venta/ })).not.toBeInTheDocument();
  });
});

describe('TASK-067-01 (ERP-UX-055) & M3: Expansión por defecto en Escritorio (>= 1024px) y Colapso por defecto en #/pos', () => {
  const originalInnerWidth = window.innerWidth;
  const originalHash = window.location.hash;

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
    window.location.hash = originalHash;
  });

  it('1. getInitialSidebarOpen() retorna true en escritorio (>= 1024px: 1366px y 1024px) fuera de #/pos', () => {
    window.location.hash = '#/dashboard';
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1366 });
    expect(getInitialSidebarOpen()).toBe(true);

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 });
    expect(getInitialSidebarOpen()).toBe(true);
  });

  it('2. getInitialSidebarOpen() retorna false en móvil/tablet (< 1024px: 375px y 1023px) y en rutas POS (#/pos, #/mostrador, #/pos-offline) incluso en desktop', () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    expect(getInitialSidebarOpen()).toBe(false);

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1023 });
    expect(getInitialSidebarOpen()).toBe(false);

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1440 });
    window.location.hash = '#/pos';
    expect(getInitialSidebarOpen()).toBe(false);

    window.location.hash = '#/pos?quoteId=123';
    expect(getInitialSidebarOpen()).toBe(false);

    window.location.hash = '#/mostrador';
    expect(getInitialSidebarOpen()).toBe(false);

    window.location.hash = '#/pos-offline';
    expect(getInitialSidebarOpen()).toBe(false);
  });

  it('3. Con isOpen={true}, EnterpriseSidebar renderiza ancho expandido w-64, etiquetas visibles y botón Colapsar menú', () => {
    const { container } = render(
      <EnterpriseSidebar
        currentView={'dashboard' as any}
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        onChangeRole={vi.fn()}
        userRole="admin"
      />
    );

    const aside = container.querySelector('aside');
    expect(aside?.className).toContain('w-64');
    expect(screen.getByText('Reportes')).toBeVisible();
    expect(screen.getByLabelText('Colapsar menú')).toBeInTheDocument();
  });
});

describe('TASK-067-06 (ERP-UX-060): Estandarización Lucide strokeWidth=1.5 y Unicidad de Íconos', () => {
  it('1. Todos los íconos Lucide del Sidebar usan stroke-width="1.5" y los módulos de 5 dominios tienen íconos únicos', () => {
    const { container } = render(
      <EnterpriseSidebar
        currentView={'pos' as any}
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        onChangeRole={vi.fn()}
        userRole="admin"
      />
    );

    const svgs = Array.from(container.querySelectorAll('aside svg'));
    expect(svgs.length).toBeGreaterThan(10);
    for (const svg of svgs) {
      expect(svg.getAttribute('stroke-width')).toBe('1.5');
    }

    expect(screen.getByTestId('nav-ventas-b2b').querySelector('svg')).toHaveClass('lucide-briefcase');
    expect(screen.getByTestId('nav-clientes').querySelector('svg')).toHaveClass('lucide-users');
    expect(screen.getByTestId('nav-configuracion-bodegas').querySelector('svg')).toHaveClass('lucide-building2');
    expect(screen.getByTestId('nav-ajustes').querySelector('svg')).toHaveClass('lucide-settings');
  });
});

describe('TASK-067-09 (ERP-UX-064): Navegación por Teclado (ArrowUp/Down, Home/End) y ARIA', () => {
  it('1. Soporta ArrowDown, ArrowUp, Home y End sobre botones visibles del <nav> y focus-visible ring', () => {
    render(
      <EnterpriseSidebar
        currentView={'pos' as any}
        onSelectView={vi.fn()}
        isOpen={true}
        onToggleOpen={vi.fn()}
        onChangeRole={vi.fn()}
        userRole="admin"
      />
    );

    const nav = screen.getByTestId('sidebar-nav-scroll');
    const toggleOperacion = screen.getByTestId('sidebar-accordion-toggle-operacion_diaria');
    const navPos = screen.getByTestId('nav-pos');
    const navComandas = screen.getByTestId('nav-comandas-kanban');
    const toggleSistema = screen.getByTestId('sidebar-accordion-toggle-sistema_configuracion');

    expect(toggleOperacion.className).toContain('focus-visible:ring-sky-400');
    expect(navPos.className).toContain('focus-visible:ring-sky-400');

    toggleOperacion.focus();
    expect(document.activeElement).toBe(toggleOperacion);

    fireEvent.keyDown(nav, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(navPos);

    fireEvent.keyDown(nav, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(navComandas);

    fireEvent.keyDown(nav, { key: 'End' });
    expect(document.activeElement).toBe(toggleSistema);

    fireEvent.keyDown(nav, { key: 'Home' });
    expect(document.activeElement).toBe(toggleOperacion);

    fireEvent.keyDown(nav, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(toggleSistema);
  });
});
