import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Swal from 'sweetalert2';
import { B2BExternalSalesView } from '../views/b2b/B2BExternalSalesView';
import { B2BProductCatalogStep } from '../views/b2b/components/B2BProductCatalogStep';
import type { Cliente } from '../types/erp.types';
import type { Producto } from '../store/useInventoryStore';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

describe('M3 Bloqueos de Navegación & Dead Ends B2B (TASK-067-28..32)', () => {
  const mockCliente: Cliente = {
    id: 'cli-dead-1',
    nombre: 'Restaurante Brisa Marina',
    identificacion: '900444555-1',
    tipoIdentificacion: 'NIT',
    tipoPersona: 'JURIDICA',
    direccion: 'Calle 12 # 34-56',
    ciudad: 'Bogotá',
    telefono: '3104445551',
    email: 'compras@brisamarina.co',
    tipoPrecio: 'RESTAURANTE',
    cupoCredito: 10000000,
    cupoCreditoUsado: 1000000,
    activo: true,
  };

  const mockProduct: Producto = {
    id: 'prod-dead-1',
    sku: 'PAR-001',
    nombre: 'Pargo Rojo Fresco',
    categoria: 'PESCADOS',
    unidadMedida: 'kg',
    precio_compra: 18000,
    buffer_seguridad: 5,
    precio_venta_pos: 32000,
    precio_venta_restaurante: 29000,
    precio_venta_mayorista: 26000,
    activo: true,
  };

  const mockStock = {
    'Bodega Principal': {
      'PAR-001': 120,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('TASK-067-28: Paso 2 renderiza Sticky Footer con subtotal y resalta tab [3. Resumen] cuando hay ítems', () => {
    render(
      <B2BExternalSalesView
        initialClientes={[mockCliente]}
        initialProducts={[mockProduct]}
        initialStock={mockStock}
      />
    );

    fireEvent.click(screen.getByTestId('b2b-client-card-cli-dead-1'));
    fireEvent.click(screen.getByTestId('b2b-btn-continue-step1'));

    const stickyFooter = screen.getByTestId('b2b-sticky-footer');
    expect(stickyFooter).toBeInTheDocument();
    expect(stickyFooter.className).toContain('sticky');
    expect(stickyFooter.className).toContain('bottom-0');

    const continueBtn = screen.getByTestId('b2b-btn-continue-step2');
    expect(continueBtn).toBeDisabled();

    // Agregar 1 producto
    fireEvent.click(screen.getByTestId('b2b-product-card-PAR-001'));
    fireEvent.click(screen.getByTestId('b2b-btn-confirm-add-item'));

    expect(continueBtn).not.toBeDisabled();
    const step3Tab = screen.getByTestId('b2b-stepper-step-3');
    expect(step3Tab.getAttribute('aria-disabled')).toBe('false');
    expect(step3Tab.className).toContain('border-sky-500/60');
  });

  it('TASK-067-29: Catálogo B2B con 5.500 SKUs virtualiza y monta <= 30 tarjetas DOM sin bloquear el Event Loop', () => {
    const massiveProducts: Producto[] = Array.from({ length: 5500 }, (_, i) => ({
      id: `prod-mass-${i}`,
      sku: `PES-MASS-${String(i).padStart(4, '0')}`,
      nombre: `Pescado Virtual ${i}`,
      categoria: 'PESCADOS',
      unidadMedida: 'kg',
      precio_compra: 15000,
      buffer_seguridad: 5,
      precio_venta_pos: 28000,
      precio_venta_restaurante: 25000,
      precio_venta_mayorista: 23000,
      activo: true,
    }));

    const start = performance.now();
    render(
      <B2BProductCatalogStep
        selectedCliente={mockCliente}
        cartItems={[]}
        onAddItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onNext={vi.fn()}
        onBack={vi.fn()}
        productsList={massiveProducts}
        stockMap={{ 'Bodega Principal': { 'PES-MASS-0000': 50 } }}
      />
    );
    const elapsed = performance.now() - start;

    const grid = screen.getByTestId('b2b-virtual-catalog-grid');
    const mountedCards = grid.querySelectorAll('[data-testid^="b2b-product-card-"]');
    expect(mountedCards.length).toBeGreaterThan(0);
    expect(mountedCards.length).toBeLessThanOrEqual(30);
    expect(elapsed).toBeLessThan(1500);
  });

  it('TASK-067-30: Stepper [3. Resumen] bloqueado tiene cursor-not-allowed, aria-disabled y dispara Toast al hacer clic', () => {
    render(
      <B2BExternalSalesView
        initialClientes={[mockCliente]}
        initialProducts={[mockProduct]}
        initialStock={mockStock}
      />
    );

    const step3Btn = screen.getByTestId('b2b-stepper-step-3');
    expect(step3Btn).not.toBeDisabled();
    expect(step3Btn.getAttribute('aria-disabled')).toBe('true');
    expect(step3Btn.className).toContain('cursor-not-allowed');

    fireEvent.click(step3Btn);
    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        toast: true,
        icon: 'warning',
        title: 'Agregue al menos un producto para continuar',
      })
    );
  });

  it('TASK-067-31: Al desmontar B2BExternalSalesView en Paso 2 sin completar pedido, al remontar inicia limpio en Paso 1', () => {
    const firstMount = render(
      <B2BExternalSalesView
        initialClientes={[mockCliente]}
        initialProducts={[mockProduct]}
        initialStock={mockStock}
      />
    );

    fireEvent.click(screen.getByTestId('b2b-client-card-cli-dead-1'));
    fireEvent.click(screen.getByTestId('b2b-btn-continue-step1'));
    expect(screen.getByTestId('b2b-virtual-catalog-grid')).toBeInTheDocument();

    firstMount.unmount();

    render(
      <B2BExternalSalesView
        initialClientes={[mockCliente]}
        initialProducts={[mockProduct]}
        initialStock={mockStock}
      />
    );
    expect(screen.getByText('Selecciona el Cliente')).toBeInTheDocument();
    expect(screen.getByTestId('b2b-btn-continue-step1')).toBeDisabled();
  });

  it('TASK-067-32: Botón [Cancelar Pedido] abre modal portalizado; mantener preserva estado y confirmar limpia y regresa a Paso 1', () => {
    render(
      <B2BExternalSalesView
        initialClientes={[mockCliente]}
        initialProducts={[mockProduct]}
        initialStock={mockStock}
      />
    );

    // Sin cliente ni paso > 1 no se muestra
    expect(screen.queryByTestId('b2b-btn-cancel-order')).not.toBeInTheDocument();

    // Seleccionar cliente -> Paso 2 -> agregar producto
    fireEvent.click(screen.getByTestId('b2b-client-card-cli-dead-1'));
    fireEvent.click(screen.getByTestId('b2b-btn-continue-step1'));
    fireEvent.click(screen.getByTestId('b2b-product-card-PAR-001'));
    fireEvent.click(screen.getByTestId('b2b-btn-confirm-add-item'));

    const cancelBtn = screen.getByTestId('b2b-btn-cancel-order');
    expect(cancelBtn).toBeInTheDocument();
    fireEvent.click(cancelBtn);

    const modal = screen.getByTestId('b2b-modal-cancel-order');
    expect(modal).toBeInTheDocument();
    expect(modal.parentElement).toBe(document.body);

    // 1. Mantener pedido preserva carrito y Paso 2
    fireEvent.click(screen.getByTestId('b2b-btn-keep-order'));
    expect(screen.queryByTestId('b2b-modal-cancel-order')).not.toBeInTheDocument();
    expect(screen.getByTestId('b2b-btn-continue-step2')).not.toBeDisabled();

    // 2. Confirmar cancelación limpia carrito/cliente y regresa a Paso 1
    fireEvent.click(screen.getByTestId('b2b-btn-cancel-order'));
    fireEvent.click(screen.getByTestId('b2b-btn-confirm-cancel-order'));
    expect(screen.queryByTestId('b2b-modal-cancel-order')).not.toBeInTheDocument();
    expect(screen.getByText('Selecciona el Cliente')).toBeInTheDocument();
    expect(screen.getByTestId('b2b-btn-continue-step1')).toBeDisabled();
  });
});
