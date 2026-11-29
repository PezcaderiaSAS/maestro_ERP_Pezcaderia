import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import {
  buildProductSearchIndex,
  searchIndexedProducts,
  getAutocompleteSuggestions,
} from '../services/productSearchService';
import { POSMultivendorView } from '../views/pos/components/POSMultivendorView';
import { ProductSearchPanel } from '../views/pos/components/ProductSearchPanel';
import { PaymentPanel } from '../views/pos/components/PaymentPanel';
import type { Product } from '../types/erp.types';
import type { LineaVenta } from '../types/pos.types';
import { useAuthStore } from '../store/useAuthStore';

function makeProduct(overrides: Partial<Product> & Pick<Product, 'id' | 'sku' | 'nombre' | 'categoria' | 'precio_venta_pos' | 'precio_compra'>): Product {
  return {
    unidadMedida: 'und',
    buffer_seguridad: 5,
    precio_venta_restaurante: overrides.precio_venta_pos,
    precio_venta_mayorista: overrides.precio_venta_pos,
    activo: true,
    ...overrides,
  };
}

function build5351Catalog(): Product[] {
  const list: Product[] = [];
  for (let i = 0; i < 5351; i++) {
    if (i === 4820) {
      list.push(
        makeProduct({
          id: 'prod-4820',
          sku: 'SKU-4820',
          codigo_barras: '7701234564820',
          nombre: 'Tubo PVC Presión 2 Pulgadas',
          categoria: 'TUBERIA',
          unidadMedida: 'und',
          precio_venta_pos: 24500,
          precio_compra: 16000,
        })
      );
      continue;
    }
    list.push(
      makeProduct({
        id: `prod-${i}`,
        sku: `SKU-${i}`,
        codigo_barras: `770999${String(i).padStart(7, '0')}`,
        nombre: `Artículo Ferretería Referencia ${i}`,
        categoria: i % 2 === 0 ? 'FERRETERIA' : 'ELECTRICOS',
        unidadMedida: 'und',
        precio_venta_pos: 1000 + (i % 500) * 10,
        precio_compra: 700,
      })
    );
  }
  return list;
}

describe('TASK-066-22 (ERP-UX-022 / CH-KEY-03): Búsqueda Instantánea < 200ms (5.351 SKUs), Autocompletado y Auto-Foco', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      activeTenant: {
        id: 'tenant-03',
        razonSocial: 'Ferretería & Eléctricos Josase S.A.S.',
        nit: '900.543.210-9',
        ciudad: 'Bucaramanga',
        telefono: '3209876543',
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    });
  });

  it('1. productSearchService filtra 5.351 SKUs por multi-token sin tildes y código de barras exacto en < 200ms', () => {
    const catalog = build5351Catalog();
    expect(catalog).toHaveLength(5351);

    const index = buildProductSearchIndex(catalog);

    const t0 = performance.now();
    const multiTokenMatches = searchIndexedProducts(index, 'tubo presion 2');
    const barcodeMatches = searchIndexedProducts(index, '7701234564820');
    const suggestions = getAutocompleteSuggestions(index, 'tubo', 8);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(200);
    expect(multiTokenMatches[0]?.sku).toBe('SKU-4820');
    expect(barcodeMatches[0]?.sku).toBe('SKU-4820');
    expect(suggestions.length).toBeGreaterThanOrEqual(1);
    expect(suggestions.length).toBeLessThanOrEqual(8);
    expect(suggestions[0]?.sku).toBe('SKU-4820');
  });

  it('2. POSMultivendorView aplica auto-foco al abrir, muestra autocompletado navegable con ArrowDown+Enter y mantiene el foco tras agregar', () => {
    const products: Product[] = [
      makeProduct({
        id: 'p-1',
        sku: 'TUB-01',
        codigo_barras: '770001',
        nombre: 'Tubo PVC Sanitario 3 Pulgadas',
        categoria: 'TUBERIA',
        unidadMedida: 'und',
        precio_venta_pos: 18500,
        precio_compra: 12000,
      }),
      makeProduct({
        id: 'p-2',
        sku: 'TUB-02',
        codigo_barras: '770002',
        nombre: 'Tubo PVC Presión 2 Pulgadas',
        categoria: 'TUBERIA',
        unidadMedida: 'und',
        precio_venta_pos: 24500,
        precio_compra: 16000,
      }),
    ];

    const onAddToCart = vi.fn();

    render(
      <POSMultivendorView
        products={products}
        stockMap={{ 'p-1': 12, 'p-2': 8 }}
        cartItems={[]}
        onAddToCart={onAddToCart}
        onUpdateQuantity={vi.fn()}
        onRemoveItem={vi.fn()}
        onClearCart={vi.fn()}
        subtotal={0}
        total={0}
        onEmitirComanda={vi.fn()}
        selectedVendorId="v-1"
        onSelectVendor={vi.fn()}
        vendedores={[{ id: 'v-1', nombre: 'Diego Díaz', corto: 'Diego' }]}
        onOpenClientModal={vi.fn()}
      />
    );

    const searchInput = screen.getByTestId('pos-light-product-search-input') as HTMLInputElement;
    expect(searchInput).toHaveFocus();

    fireEvent.change(searchInput, { target: { value: 'tubo' } });

    const autocompleteList = screen.getByTestId('pos-search-autocomplete-list');
    expect(autocompleteList).toBeInTheDocument();
    expect(within(autocompleteList).getByTestId('pos-autocomplete-option-TUB-01')).toBeInTheDocument();
    expect(within(autocompleteList).getByTestId('pos-autocomplete-option-TUB-02')).toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: 'ArrowDown' });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    expect(onAddToCart).toHaveBeenCalledWith(expect.objectContaining({ sku: 'TUB-02' }), 1);
    expect(searchInput.value).toBe('');
    expect(searchInput).toHaveFocus();
  });

  it('3. Retorno de foco automático al buscador tras clic en tarjeta de producto, escaneo de barra y envío de comanda', () => {
    const products: Product[] = [
      makeProduct({
        id: 'p-10',
        sku: 'MAR-10',
        codigo_barras: '770010',
        nombre: 'Martillo Carpintero 16oz',
        categoria: 'HERRAMIENTAS',
        unidadMedida: 'und',
        precio_venta_pos: 32000,
        precio_compra: 21000,
      }),
    ];

    const onAddToCart = vi.fn();
    const onEmitirComanda = vi.fn();

    render(
      <POSMultivendorView
        products={products}
        stockMap={{ 'p-10': 25 }}
        cartItems={[
          {
            id: 'item-1',
            product: products[0],
            cantidad: 1,
          },
        ]}
        onAddToCart={onAddToCart}
        onUpdateQuantity={vi.fn()}
        onRemoveItem={vi.fn()}
        onClearCart={vi.fn()}
        subtotal={32000}
        total={32000}
        onEmitirComanda={onEmitirComanda}
        selectedVendorId="v-1"
        onSelectVendor={vi.fn()}
        vendedores={[{ id: 'v-1', nombre: 'Diego Díaz', corto: 'Diego' }]}
        onOpenClientModal={vi.fn()}
      />
    );

    const searchInput = screen.getByTestId('pos-light-product-search-input');
    const externalFocusTarget = document.createElement('button');
    document.body.appendChild(externalFocusTarget);
    externalFocusTarget.focus();

    fireEvent.click(screen.getByTestId('product-card-MAR-10'));
    expect(onAddToCart).toHaveBeenCalled();
    expect(searchInput).toHaveFocus();

    const barcodeInput = screen.getByTestId('pos-light-barcode-input');
    fireEvent.focus(barcodeInput);
    fireEvent.change(barcodeInput, { target: { value: '770010' } });
    fireEvent.keyDown(barcodeInput, { key: 'Enter' });
    expect(searchInput).toHaveFocus();

    externalFocusTarget.focus();
    fireEvent.click(screen.getByTestId('btn-emitir-preventa-f6'));
    expect(onEmitirComanda).toHaveBeenCalled();
    expect(searchInput).toHaveFocus();
  });

  it('4. ProductSearchPanel y PaymentPanel retornan el foco al buscador tras agregar SKU o completar pago', async () => {
    const mockProducts = [
      {
        id: 'p-cl-1',
        sku: 'SAL-01',
        nombre: 'Salmón Premium',
        categoria: 'PESCADOS',
        precioVenta: 42000,
        precio_venta_pos: 42000,
        unidadMedida: 'kg',
      },
    ];
    const onAddProduct = vi.fn();

    render(
      <ProductSearchPanel
        activeProducts={mockProducts}
        dynamicFields={[]}
        cliente={null}
        getProductPrice={() => 42000}
        getProductStock={() => 10}
        onAddProduct={onAddProduct}
      />
    );

    const classicSearch = screen.getByTestId('pos-product-search-input');
    expect(classicSearch).toHaveFocus();

    const card = screen.getByText('Salmón Premium');
    const auxBtn = document.createElement('button');
    document.body.appendChild(auxBtn);
    auxBtn.focus();

    fireEvent.click(card);
    expect(onAddProduct).toHaveBeenCalled();
    expect(classicSearch).toHaveFocus();

    // Verificar PaymentPanel devolviendo foco incluso si el buscador activo es #pos-light-product-search-input
    document.body.innerHTML = '';
    const lightSearch = document.createElement('input');
    lightSearch.id = 'pos-light-product-search-input';
    document.body.appendChild(lightSearch);

    const lineas: LineaVenta[] = [
      {
        productoId: 'p-cl-1',
        sku: 'SAL-01',
        nombre: 'Salmón Premium',
        cantidad: 1,
        unidad: 'KG',
        precioLista: 42000,
        descuentoPct: 0,
        precioFinal: 42000,
        totalLinea: 42000,
        precioCompra: 30000,
        esPesoManual: false,
      },
    ];
    const onPagar = vi.fn().mockResolvedValue({ id: 'vta-99', total: 42000 });

    render(
      <PaymentPanel
        totalFinal={42000}
        lineas={lineas}
        cliente={null}
        stock={{ 'b-1': { 'SAL-01': 10 } }}
        bodegaActivaId="b-1"
        bodegaActivaNombre="Bodega Principal"
        onGuardarBorrador={vi.fn()}
        onPagar={onPagar}
        onLimpiarCarrito={vi.fn()}
        isDisabled={false}
        isTurnoAbierto={true}
      />
    );

    fireEvent.click(screen.getByTestId('btn-cobrar'));

    await waitFor(() => expect(onPagar).toHaveBeenCalled());
    await waitFor(() => expect(document.activeElement).toBe(lightSearch));
  });
});
