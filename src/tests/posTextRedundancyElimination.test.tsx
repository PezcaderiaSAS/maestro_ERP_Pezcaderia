// src/tests/posTextRedundancyElimination.test.tsx
// Test Suite TDD para TASK-066-35 / ERP-UX-035:
// Corregir redundancias textuales en POS (`Asesor: Asesor...` y stock doble).

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { POSMultivendorCart } from '../views/pos/components/POSMultivendorCart';
import { POSMultivendorCatalog } from '../views/pos/components/POSMultivendorCatalog';
import { useAuthStore } from '../store/useAuthStore';

describe('TASK-066-35 / ERP-UX-035: Erradicación de Redundancias Textuales en POS', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      activeTenant: {
        id: 'tenant-03',
        razonSocial: 'Ferretería Josase',
        rubro: 'FERRETERIA',
      } as any,
    });
  });

  it('1. POSMultivendorCart muestra "Asesor: Diego Díaz" sin duplicar el prefijo "Asesor: Asesor"', () => {
    render(
      <POSMultivendorCart
        items={[]}
        onUpdateQuantity={vi.fn()}
        onRemoveItem={vi.fn()}
        onClearCart={vi.fn()}
        subtotal={0}
        total={0}
        onEmitirComanda={vi.fn()}
        activeVendorName="Diego Díaz"
      />
    );

    const vendorLabel = screen.getByTestId('cart-active-vendor-label');
    expect(vendorLabel.textContent).toBe('Asesor: Diego Díaz');
    expect(vendorLabel.textContent).not.toContain('Asesor: Asesor');
  });

  it('2. POSMultivendorCart normaliza nombres si ya vienen con prefijo "Asesor " evitando duplicación', () => {
    render(
      <POSMultivendorCart
        items={[]}
        onUpdateQuantity={vi.fn()}
        onRemoveItem={vi.fn()}
        onClearCart={vi.fn()}
        subtotal={0}
        total={0}
        onEmitirComanda={vi.fn()}
        activeVendorName="Asesor Carlos Ruiz"
      />
    );

    const vendorLabel = screen.getByTestId('cart-active-vendor-label');
    expect(vendorLabel.textContent).toBe('Asesor: Carlos Ruiz');
    expect(vendorLabel.textContent).not.toContain('Asesor: Asesor');
  });

  it('3. POSMultivendorCatalog consolida una única bodega en una sola línea "Stock Princ.: 100 und" sin mostrar doble stock', () => {
    const product = {
      id: 'p-1',
      sku: 'MART-01',
      nombre: 'Martillo Carpintero',
      categoria: 'Herramientas',
      unidadMedida: 'UND',
      precio: 25000,
      precioBase: 25000,
      activo: true,
      control_inventario: true,
    } as any;

    render(
      <POSMultivendorCatalog
        products={[product]}
        stockMap={{ 'p-1': 100 }}
        warehouseStockMap={{
          'p-1': [
            {
              bodegaId: 'b1',
              bodegaNombre: 'Bodega Principal',
              bodegaAbrev: 'Princ',
              cantidad: 100,
              disponible: true,
            },
          ],
        }}
        onAddToCart={vi.fn()}
        searchFilter=""
      />
    );

    expect(screen.getByText(/Stock Princ\.: 100 und/i)).toBeInTheDocument();
    expect(screen.queryByTestId('pos-product-bodega-stock-container')).toBeNull();
    expect(screen.queryByText(/Stock: 100 und/i)).toBeNull();
  });

  it('4. POSMultivendorCatalog con múltiples bodegas muestra las pills de bodega sin repetir "Stock: X" debajo', () => {
    const product = {
      id: 'p-2',
      sku: 'TORN-01',
      nombre: 'Tornillo Acero',
      categoria: 'Ferretería',
      unidadMedida: 'UND',
      precio: 500,
      precioBase: 500,
      activo: true,
      control_inventario: true,
    } as any;

    render(
      <POSMultivendorCatalog
        products={[product]}
        stockMap={{ 'p-2': 150 }}
        warehouseStockMap={{
          'p-2': [
            {
              bodegaId: 'b1',
              bodegaNombre: 'Bodega Principal',
              bodegaAbrev: 'Princ',
              cantidad: 100,
              disponible: true,
            },
            {
              bodegaId: 'b2',
              bodegaNombre: 'Bodega Secundaria',
              bodegaAbrev: 'Sec',
              cantidad: 50,
              disponible: true,
            },
          ],
        }}
        onAddToCart={vi.fn()}
        searchFilter=""
      />
    );

    expect(screen.getByTestId('pos-product-bodega-stock-container')).toBeInTheDocument();
    expect(screen.getByTestId('bodega-pill-Princ')).toBeInTheDocument();
    expect(screen.getByTestId('bodega-pill-Sec')).toBeInTheDocument();
    expect(screen.queryByText('Stock: 150 und')).toBeNull();
  });
});
