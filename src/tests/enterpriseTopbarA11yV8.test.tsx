import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EnterpriseTopbar } from '../components/layout/EnterpriseTopbar';

describe('TASK-039-03: EnterpriseTopbar - Ergonomía, Acotamiento de Breadcrumb y Zona Segura', () => {
  const defaultProps = {
    currentView: 'pos' as any,
    onNavigateHome: vi.fn(),
    onNavigatePOS: vi.fn(),
    onToggleSidebar: vi.fn(),
    theme: 'pezcaderia-glass' as any,
    onToggleTheme: vi.fn(),
    onOpenOmnibox: vi.fn(),
  };

  it('el breadcrumb de la vista activa debe acotarse responsivamente sin utilizar sm:max-w-none para no desbordar en laptops', () => {
    render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

    // El texto del subdominio de POS es "Punto de Venta (POS) (Venta Mostrador y Báscula)"
    const breadcrumbSub = screen.getByText(/Punto de Venta/i);
    expect(breadcrumbSub).toBeInTheDocument();

    // Debe contener clase truncate y max-w delimitado
    expect(breadcrumbSub.className).toContain('truncate');
    expect(breadcrumbSub.className).toContain('max-w-');
    // NO debe contener sm:max-w-none porque empujaba los controles de la derecha
    expect(breadcrumbSub.className).not.toContain('sm:max-w-none');
  });

  it('el breadcrumb debe contener el atributo title nativo con el texto completo para inspección accesible (WCAG 2.2)', () => {
    render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

    const breadcrumbSub = screen.getByText(/Punto de Venta/i);
    expect(breadcrumbSub).toHaveAttribute('title');
    expect(breadcrumbSub.getAttribute('title')).toContain('Punto de Venta (POS)');
  });

  it('el contenedor de acciones rápidas de la derecha debe mantener un espaciado ergonómico seguro (gap-2 sm:gap-3)', () => {
    const { container } = render(<EnterpriseTopbar {...defaultProps} />);

    // Localizar el contenedor de controles de la derecha
    const btnFacturar = container.querySelector('#topbar-btn-facturar-pos');
    const rightContainer = btnFacturar?.parentElement;

    expect(rightContainer).toBeInTheDocument();
    expect(rightContainer?.className).toContain('flex');
    expect(rightContainer?.className).toContain('items-center');
    // Verificamos que tenga la separación ergonómica calibrada
    expect(rightContainer?.className).toMatch(/gap-2(\.5)?\s+sm:gap-3|gap-2\s+sm:gap-3/);
  });

  describe('SPEC-052 R4: Prevención de Colisiones y Desbordamientos en Topbar (1024px, 1280px, 1366px)', () => {
    it('el contenedor izquierdo y el wrapper del breadcrumb deben contener overflow-hidden para prevenir blowout horizontal', () => {
      render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

      // Contenedor izquierdo principal (toggle + breadcrumb)
      const toggleBtn = screen.getByLabelText('Menú de Navegación');
      const leftContainer = toggleBtn.parentElement;
      expect(leftContainer).toBeInTheDocument();
      expect(leftContainer?.className).toContain('overflow-hidden');
      expect(leftContainer?.className).toContain('min-w-0');

      // Contenedor específico del breadcrumb
      const breadcrumbSub = screen.getByText(/Punto de Venta/i);
      const breadcrumbWrapper = breadcrumbSub.parentElement;
      expect(breadcrumbWrapper).toBeInTheDocument();
      expect(breadcrumbWrapper?.className).toContain('overflow-hidden');
      expect(breadcrumbWrapper?.className).toContain('min-w-0');
    });

    it('el dominio del breadcrumb debe ocultarse en viewports menores a 1280px (hidden xl:inline)', () => {
      render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

      const domainSpan = screen.getByText('Operación Diaria');
      expect(domainSpan).toBeInTheDocument();
      expect(domainSpan.className).toContain('hidden');
      expect(domainSpan.className).toContain('xl:inline');
    });

    it('el texto del subdominio del breadcrumb amplía ancho en #/pos (xl:max-w-none sin sm:max-w-none) y mantiene escalonado en otras rutas', () => {
      const { rerender } = render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

      const breadcrumbPos = screen.getByTestId('topbar-breadcrumb-current');
      expect(breadcrumbPos.className).toContain('truncate');
      expect(breadcrumbPos.className).toContain('max-w-[140px]');
      expect(breadcrumbPos.className).toContain('lg:max-w-[360px]');
      expect(breadcrumbPos.className).toContain('xl:max-w-none');
      expect(breadcrumbPos.className).not.toContain('sm:max-w-none');

      rerender(<EnterpriseTopbar {...defaultProps} currentView="dashboard" />);
      const breadcrumbDash = screen.getByTestId('topbar-breadcrumb-current');
      expect(breadcrumbDash.className).toContain('truncate');
      expect(breadcrumbDash.className).toContain('max-w-[100px]');
      expect(breadcrumbDash.className).toContain('sm:max-w-[180px]');
      expect(breadcrumbDash.className).toContain('md:max-w-[220px]');
      expect(breadcrumbDash.className).toContain('lg:max-w-[260px]');
      expect(breadcrumbDash.className).toContain('xl:max-w-[320px]');
    });

    it('el selector de empresa / tenant debe estar ausente del Topbar al haberse centralizado en el Sidebar (SPEC-066 / ERP-UX-015)', () => {
      const { container } = render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

      const tenantBtn = container.querySelector('#topbar-btn-tenant-selector');
      expect(tenantBtn).toBeNull();
    });

    it('el selector de bodega debe ocultarse en pantallas menores a 1536px (hidden 2xl:flex) liberando espacio en 1024px-1366px', () => {
      render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

      const bodegaText = screen.getByText('Bodega Principal');
      const bodegaContainer = bodegaText.parentElement;
      expect(bodegaContainer).toBeInTheDocument();
      expect(bodegaContainer?.className).toContain('hidden');
      expect(bodegaContainer?.className).toContain('2xl:flex');
    });

    it('el botón destructivo Reset DB debe estar ausente del Topbar (SPEC-066 / TASK-066-01)', () => {
      const { container } = render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

      const resetBtn = container.querySelector('#topbar-btn-purge-db');
      expect(resetBtn).toBeNull();
    });

    it('los textos de nombre y rol del perfil de usuario deben ocultarse en pantallas menores a 1280px (hidden xl:flex)', () => {
      const { container } = render(<EnterpriseTopbar {...defaultProps} currentView="pos" />);

      const profileBtn = container.querySelector('button[aria-label^="Perfil de usuario"]');
      expect(profileBtn).toBeInTheDocument();

      const profileTextContainer = profileBtn?.querySelector('div.flex-col');
      expect(profileTextContainer).toBeInTheDocument();
      expect(profileTextContainer?.className).toContain('hidden');
      expect(profileTextContainer?.className).toContain('xl:flex');
    });
  });
});
