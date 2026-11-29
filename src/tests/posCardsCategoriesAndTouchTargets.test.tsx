import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import {
  buildProductSearchIndex,
  deduplicateCategories,
  searchIndexedProducts,
} from '../services/productSearchService';
import { POSMultivendorCatalog } from '../views/pos/components/POSMultivendorCatalog';
import { POSCategoryTabs } from '../views/pos/components/POSCategoryTabs';
import { POSProductCard } from '../views/pos/components/POSProductCard';
import type { Product } from '../types/erp.types';
import { useAuthStore } from '../store/useAuthStore';

function makeProduct(
  overrides: Partial<Product> &
    Pick<Product, 'id' | 'sku' | 'nombre' | 'categoria' | 'precio_venta_pos' | 'precio_compra'>
): Product {
  return {
    unidadMedida: 'und',
    buffer_seguridad: 5,
    precio_venta_restaurante: overrides.precio_venta_pos,
    precio_venta_mayorista: overrides.precio_venta_pos,
    activo: true,
    ...overrides,
  };
}

describe('TASK-066-23 (ERP-UX-023 / CH-LAY-06): Sin iniciales CYI/CYS, Categorías Deduplicadas y Áreas >= 44px', () => {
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

  it('1. deduplicateCategories y searchIndexedProducts absorben SERVICIOS en Servicios & Alquiler y unifican tildes/mayúsculas', () => {
    const categories = deduplicateCategories([
      'TODOS',
      'Ferretería General',
      'FERRETERIA GENERAL',
      'Servicios & Alquiler',
      'SERVICIOS',
      'servicios',
    ]);

    expect(categories).toEqual(['TODOS', 'Ferretería General', 'Servicios & Alquiler']);

    const products: Product[] = [
      makeProduct({
        id: 'p-s1',
        sku: 'SRV-01',
        nombre: 'Flete Urbano Express',
        categoria: 'Servicios & Alquiler',
        precio_venta_pos: 25000,
        precio_compra: 0,
      }),
      makeProduct({
        id: 'p-s2',
        sku: 'SRV-02',
        nombre: 'Alquiler Andamio Tubular',
        categoria: 'SERVICIOS',
        precio_venta_pos: 45000,
        precio_compra: 0,
      }),
      makeProduct({
        id: 'p-f1',
        sku: 'FER-01',
        nombre: 'Candado Yale 40mm',
        categoria: 'FERRETERIA GENERAL',
        precio_venta_pos: 38000,
        precio_compra: 22000,
      }),
    ];

    const index = buildProductSearchIndex(products);
    const serviceResults = searchIndexedProducts(index, '', {
      category: 'Servicios & Alquiler',
    });

    expect(serviceResults.map((p) => p.sku)).toEqual(['SRV-01', 'SRV-02']);
  });

  it('2. POSMultivendorCatalog elimina recuadros <img> de iniciales CYI/CYS, deduplica categorías y aplica >= 44px en botones', () => {
    const products: Product[] = [
      makeProduct({
        id: 'p-1',
        sku: 'CYI-01',
        nombre: 'Cinta Aislante Industrial Negra 3M',
        categoria: 'FERRETERIA GENERAL',
        precio_venta_pos: 12000,
        precio_compra: 7500,
      }),
      makeProduct({
        id: 'p-2',
        sku: 'CYS-01',
        nombre: 'Cable Encauchetado 3x12 Certificado',
        categoria: 'Ferretería General',
        precio_venta_pos: 8900,
        precio_compra: 5200,
      }),
      makeProduct({
        id: 'p-3',
        sku: 'SRV-10',
        nombre: 'Corte Lámina Especial',
        categoria: 'Servicios & Alquiler',
        precio_venta_pos: 15000,
        precio_compra: 0,
      }),
      makeProduct({
        id: 'p-4',
        sku: 'SRV-11',
        nombre: 'Transporte Material Obra',
        categoria: 'SERVICIOS',
        precio_venta_pos: 50000,
        precio_compra: 0,
      }),
      ...Array.from({ length: 18 }, (_, i) =>
        makeProduct({
          id: `p-extra-${i}`,
          sku: `EXT-${i}`,
          nombre: `Producto Extra Catálogo ${i}`,
          categoria: 'Tornillería',
          precio_venta_pos: 3000 + i * 100,
          precio_compra: 1500,
        })
      ),
    ];

    const stockMap: Record<string, number> = {};
    products.forEach((p) => {
      stockMap[p.id] = 20;
    });

    const { container } = render(
      <POSMultivendorCatalog
        products={products}
        stockMap={stockMap}
        onAddToCart={vi.fn()}
        searchFilter=""
      />
    );

    const catalog = screen.getByTestId('pos-multivendor-catalog');
    expect(catalog.querySelectorAll('img').length).toBe(0);

    // Solo debe existir un botón para "Ferretería General" y uno para "Servicios & Alquiler"
    const catContainer = screen.getByTestId('pos-category-tabs-container');
    expect(within(catContainer).getByTestId('btn-cat-Ferretería General')).toBeInTheDocument();
    expect(within(catContainer).queryByTestId('btn-cat-FERRETERIA GENERAL')).toBeNull();
    expect(within(catContainer).getByTestId('btn-cat-Servicios & Alquiler')).toBeInTheDocument();
    expect(within(catContainer).queryByTestId('btn-cat-SERVICIOS')).toBeNull();

    // Controles táctiles >= 44px
    expect(screen.getByTestId('btn-category-scroll-left').className).toContain('min-h-[44px]');
    expect(screen.getByTestId('btn-category-scroll-right').className).toContain('min-h-[44px]');
    expect(within(catContainer).getByTestId('btn-cat-TODOS').className).toContain('min-h-[44px]');
    expect(screen.getByTestId('btn-pos-view-grid').className).toContain('min-h-[44px]');
    expect(screen.getByTestId('btn-pos-view-table').className).toContain('min-h-[44px]');
    expect(screen.getByTestId('btn-catalog-prev-page').className).toContain('min-h-[44px]');
    expect(screen.getByTestId('btn-catalog-next-page').className).toContain('min-h-[44px]');

    const pageOneBtn = screen.getByRole('button', { name: '1' });
    expect(pageOneBtn.className).toContain('min-h-[44px]');

    // Clic en "Servicios & Alquiler" debe filtrar ambos productos (SRV-10 y SRV-11)
    fireEvent.click(within(catContainer).getByTestId('btn-cat-Servicios & Alquiler'));
    expect(screen.getByTestId('product-card-SRV-10')).toBeInTheDocument();
    expect(screen.getByTestId('product-card-SRV-11')).toBeInTheDocument();

    // Vista Tabla Densa: botón "+ Agregar" debe cumplir >= 44px
    fireEvent.click(screen.getByTestId('btn-pos-view-table'));
    const addButtons = within(container).getAllByRole('button', { name: /\+ Agregar/i });
    expect(addButtons[0].className).toContain('min-h-[44px]');
  });

  it('3. POSCategoryTabs deduplica categorías equivalentes y exige >= 44px en flechas y píldoras', () => {
    render(
      <POSCategoryTabs
        categories={['TODOS', 'Pinturas', 'PINTURAS', 'Servicios & Alquiler', 'SERVICIOS']}
        selectedCategory="TODOS"
        onSelectCategory={vi.fn()}
      />
    );

    const prevBtn = screen.getByLabelText('Desplazar categorías a la izquierda');
    const nextBtn = screen.getByLabelText('Desplazar categorías a la derecha');
    expect(prevBtn.className).toContain('min-h-[44px]');
    expect(prevBtn.className).toContain('min-w-[44px]');
    expect(nextBtn.className).toContain('min-h-[44px]');
    expect(nextBtn.className).toContain('min-w-[44px]');

    const categoryButtons = screen
      .getAllByRole('button')
      .filter((b) => !b.getAttribute('aria-label'));
    expect(categoryButtons.map((b) => b.textContent)).toEqual([
      'TODOS',
      'Pinturas',
      'Servicios & Alquiler',
    ]);
    categoryButtons.forEach((btn) => {
      expect(btn.className).toContain('min-h-[44px]');
    });
  });

  it('4. POSProductCard omite el recuadro .product-image-container, conserva 0 <img> y asegura >= 44px en Bodegas', () => {
    const { container } = render(
      <POSProductCard
        product={{
          id: 'c-1',
          sku: 'CYS-99',
          nombre: 'Cerradura Yale Seguridad Derecha 60mm',
          categoria: 'Herramientas',
          unidadMedida: 'und',
        }}
        price={78000}
        stockPrincipal={14}
        stockSecundaria={4}
        stockAverias={0}
        cliente={null}
        dynamicFields={[]}
        isExpandedStock={false}
        onToggleStock={vi.fn()}
        onAddProduct={vi.fn()}
      />
    );

    expect(container.querySelectorAll('img').length).toBe(0);
    expect(container.querySelector('.product-image-container')).toBeNull();
    expect(screen.getByTestId('product-card-compact-header')).toBeInTheDocument();
    expect(screen.getByTestId('product-avatar-vector')).toBeInTheDocument();
    expect(screen.getByText('Cerradura Yale Seguridad Derecha 60mm')).toBeInTheDocument();

    const toggleStockBtn = screen.getByTestId('btn-toggle-stock-CYS-99');
    expect(toggleStockBtn.className).toContain('min-h-[44px]');
    expect(toggleStockBtn.className).toContain('min-w-[44px]');
  });
});
