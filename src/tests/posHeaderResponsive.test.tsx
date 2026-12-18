import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { POSMultivendorLightHeader } from '../views/pos/components/POSMultivendorLightHeader';

describe('POSMultivendorLightHeader Responsive Layout (TDD)', () => {
  const dummyVendors = [
    { id: 'v1', nombre: 'DIEGO IVAN DIAZ ANAYA', corto: 'Diego Díaz' },
    { id: 'v2', nombre: 'LUIS EDUARDO BANQUEZ MEJIA', corto: 'Luis Banquez' },
    { id: 'v3', nombre: 'DAVID SANTIAGO PALLARES', corto: 'Santiago Pallares' },
    { id: 'v4', nombre: 'MANUEL SEGUNDO ARROYO', corto: 'Manuel Arroyo' },
  ];

  it('debe renderizar todos los elementos de acción sin truncar controles críticos', () => {
    render(
      <POSMultivendorLightHeader
        vendedores={dummyVendors}
        selectedVendorId="v1"
        onSelectVendor={vi.fn()}
        barcodeInput=""
        onBarcodeChange={vi.fn()}
        onBarcodeSubmit={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        onOpenClientModal={vi.fn()}
        onOpenComandasQueue={vi.fn()}
        comandasPendientesCount={3}
        onToggleModoCajero={vi.fn()}
        isModoCajero={false}
      />
    );

    // Expandir acordeón de vendedores para verificar los 4 asesores en el DOM
    const accordionTrigger = screen.getByTestId('seller-accordion-trigger');
    expect(accordionTrigger).toBeInTheDocument();
    fireEvent.click(accordionTrigger);

    expect(screen.getByTestId('btn-vendedor-v1')).toBeInTheDocument();
    expect(screen.getByTestId('btn-vendedor-v2')).toBeInTheDocument();
    expect(screen.getByTestId('btn-vendedor-v3')).toBeInTheDocument();
    expect(screen.getByTestId('btn-vendedor-v4')).toBeInTheDocument();

    // Inputs
    expect(screen.getByTestId('pos-light-barcode-input')).toBeInTheDocument();
    expect(screen.getByTestId('pos-light-product-search-input')).toBeInTheDocument();

    // Todos los botones de la Sección 3 deben estar presentes en el DOM
    expect(screen.getByTestId('btn-header-seleccionar-cliente')).toBeInTheDocument();
    expect(screen.getByTestId('btn-open-comandas-drawer')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument(); // Contador de comandas
    expect(screen.getByTestId('btn-toggle-modo-cajero')).toBeInTheDocument();
    expect(screen.getByTestId('pos-more-actions-dropdown')).toBeInTheDocument();
  });

  it('muestra sede sin truncamiento estrecho en desktop, header sin overflow-hidden y menú portal Más funcional', () => {
    const onOpenCashControl = vi.fn();
    const onNavigateCaja = vi.fn();
    const onClearCart = vi.fn();

    render(
      <POSMultivendorLightHeader
        vendedores={dummyVendors}
        selectedVendorId="v1"
        onSelectVendor={vi.fn()}
        barcodeInput=""
        onBarcodeChange={vi.fn()}
        onBarcodeSubmit={vi.fn()}
        searchQuery=""
        onSearchChange={vi.fn()}
        onOpenClientModal={vi.fn()}
        onOpenCashControl={onOpenCashControl}
        onNavigateCaja={onNavigateCaja}
        onClearCart={onClearCart}
        cartCount={2}
      />
    );

    const header = screen.getByTestId('pos-multivendor-light-header');
    expect(header.className).toContain('min-h-14');
    expect(header.className).not.toContain('overflow-hidden');

    const tenantNameEl = screen.getByTestId('pos-header-tenant-name');
    expect(tenantNameEl.parentElement?.className).toContain('xl:max-w-none');
    expect(tenantNameEl.parentElement?.className).not.toContain('xl:max-w-[155px]');

    fireEvent.click(screen.getByTestId('pos-more-actions-trigger'));
    const portalMenu = screen.getByTestId('pos-more-actions-menu');
    expect(portalMenu).toBeInTheDocument();
    expect(portalMenu.style.transform).toBe('');

    fireEvent.click(screen.getByTestId('pos-more-action-cash-control'));
    expect(onOpenCashControl).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('pos-more-actions-trigger'));
    fireEvent.click(screen.getByTestId('pos-more-action-go-caja'));
    expect(onNavigateCaja).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('pos-more-actions-trigger'));
    fireEvent.click(screen.getByTestId('pos-more-action-clear-cart'));
    expect(onClearCart).toHaveBeenCalledTimes(1);
  });
});

