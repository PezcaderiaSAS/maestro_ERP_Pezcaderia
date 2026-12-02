import React, { useCallback, useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, act, fireEvent, screen } from '@testing-library/react';
import { usePOSCart } from '../hooks/usePOSCart';
import { ProductSearchPanel } from '../views/pos/components/ProductSearchPanel';
import { LineaVentaRow } from '../views/pos/components/LineaVentaRow';
import type { Producto } from '../types/inventory.types';

const makeProduct = (idx: number): Producto =>
  ({
    id: `prod-${idx}`,
    sku: `SKU-${idx}`,
    nombre: `Producto Mar ${idx}`,
    categoria: 'PESCADOS',
    unidadMedida: 'und',
    precioVentaPOS: 18000 + idx * 100,
    precioVentaRestaurante: 16500 + idx * 100,
    precioVentaMayorista: 15000 + idx * 100,
    precio_venta_pos: 18000 + idx * 100,
    precio_venta_restaurante: 16500 + idx * 100,
    precio_venta_mayorista: 15000 + idx * 100,
    iva: 0,
    ivaIncluido: true,
    activo: true,
  } as any);

describe('T-053-08: Desacoplamiento de Carrito y Memoización Quirúrgica', () => {
  it('mantiene referencias estables de callbacks en usePOSCart al mutar líneas', () => {
    const snapshots: Array<ReturnType<typeof usePOSCart>> = [];

    const Harness = () => {
      const cart = usePOSCart(null);
      snapshots.push(cart);
      return (
        <button
          data-testid="add-one"
          onClick={() => cart.agregarProducto(makeProduct(snapshots.length), 1)}
        >
          Add
        </button>
      );
    };

    render(<Harness />);
    fireEvent.click(screen.getByTestId('add-one'));
    fireEvent.click(screen.getByTestId('add-one'));

    expect(snapshots.length).toBeGreaterThanOrEqual(3);
    const first = snapshots[0];
    const last = snapshots[snapshots.length - 1];
    expect(last.actualizarCantidad).toBe(first.actualizarCantidad);
    expect(last.actualizarDescuentoLinea).toBe(first.actualizarDescuentoLinea);
    expect(last.removerProducto).toBe(first.removerProducto);
    expect(last.limpiarCarrito).toBe(first.limpiarCarrito);
    expect(last.agregarProducto).toBe(first.agregarProducto);
  });

  it('evita re-renderizar ProductSearchPanel (React.memo) al agregar o actualizar líneas del carrito', () => {
    const products = Array.from({ length: 10 }, (_, i) => makeProduct(i + 1));
    const emptyDynamicFields: any[] = [];
    const onSearchRender = vi.fn();

    const TrackedSearchPanel: React.FC<any> = React.memo((props) => {
      onSearchRender();
      return <ProductSearchPanel {...props} />;
    });

    const PosHarness = () => {
      const { lineas, cliente, agregarProducto, actualizarCantidad, removerProducto } = usePOSCart(null);
      const [noopTick] = useState(0);
      const getProductPrice = useCallback((p: any) => p.precio_venta_pos || 18000, []);
      const getProductStock = useCallback(() => 50, []);
      const onAddProduct = useCallback((p: any) => agregarProducto(p, 1), [agregarProducto]);
      const noop = useCallback(() => {}, []);

      return (
        <div data-tick={noopTick}>
          <TrackedSearchPanel
            activeProducts={products}
            dynamicFields={emptyDynamicFields}
            cliente={cliente}
            getProductPrice={getProductPrice}
            getProductStock={getProductStock}
            onAddProduct={onAddProduct}
          />
          <button data-testid="btn-add-direct" onClick={() => onAddProduct(products[0])}>
            Agregar
          </button>
          <button
            data-testid="btn-qty-direct"
            onClick={() => actualizarCantidad(products[0].id, 3)}
          >
            Qty 3
          </button>
          <div>
            {lineas.map((l) => (
              <LineaVentaRow
                key={l.productoId}
                linea={l}
                stockDisponible={50}
                precioFinalDisplay={l.precioFinal}
                onUpdateCantidad={actualizarCantidad}
                onUpdateDescuentoLinea={noop}
                onRemove={removerProducto}
                onWeightRead={noop}
                onAplicarPrecioHistorico={noop}
                onResetPrecio={noop}
              />
            ))}
          </div>
        </div>
      );
    };

    render(<PosHarness />);
    expect(onSearchRender).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('btn-add-direct'));
    fireEvent.click(screen.getByTestId('btn-qty-direct'));

    // ProductSearchPanel no debe re-renderizarse al mutar líneas del carrito
    expect(onSearchRender).toHaveBeenCalledTimes(1);
  });

  it('completa la adición de productos al carrito en < 5.0ms p99', () => {
    const durations: number[] = [];
    let addFn!: (p: Producto, qty?: number) => void;

    const PerfHarness = () => {
      const { agregarProducto } = usePOSCart(null);
      addFn = agregarProducto;
      return null;
    };

    render(<PerfHarness />);
    const sampleProducts = Array.from({ length: 60 }, (_, i) => makeProduct(i + 1));

    // Warm-up
    act(() => addFn(sampleProducts[0], 1));

    for (let i = 1; i < sampleProducts.length; i++) {
      const t0 = performance.now();
      act(() => {
        addFn(sampleProducts[i], 1);
      });
      durations.push(performance.now() - t0);
    }

    const sorted = [...durations].sort((a, b) => a - b);
    const p99 = sorted[Math.ceil(0.99 * sorted.length) - 1];
    expect(p99).toBeLessThan(5.0);
  });
});
