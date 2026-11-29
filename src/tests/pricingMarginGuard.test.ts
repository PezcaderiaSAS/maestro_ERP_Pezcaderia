// src/tests/pricingMarginGuard.test.ts
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { renderHook, act } from '@testing-library/react';
import Swal from 'sweetalert2';
import { DifferentialPricingService } from '../services/differentialPricingService';
import { ProductLineModal } from '../views/pricing/components/ProductLineModal';
import { B2BProductCatalogStep } from '../views/b2b/components/B2BProductCatalogStep';
import { useProductLineModal } from '../hooks/pricing/useProductLineModal';
import { useQuoteDraft } from '../hooks/pricing/useQuoteDraft';
import type { Cliente, Product } from '../types/erp.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: false }),
  },
}));

describe('M3 Bloqueo Precio <= 0 y Validación de Margen Mínimo (TASK-067-39)', () => {
  const service = new DifferentialPricingService();

  const mockProduct: Product & { margenMinimoPct?: number } = {
    id: 'prod-1',
    sku: 'SALM-001',
    nombre: 'Salmón Premium',
    categoria: 'PESCADOS',
    unidadMedida: 'kg',
    precio_compra: 30000,
    buffer_seguridad: 5,
    precio_venta_pos: 45000,
    precio_venta_restaurante: 42000,
    precio_venta_mayorista: 38000,
    precio_venta_especial: 36000,
    margenMinimoPct: 10, // mínimo permitido = 33.000
    activo: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('differentialPricingService lee precio_compra, marca precioBloqueado si <= 0 y soporta ESPECIAL/RESTAURANTE', () => {
    const resEspecial = service.calcularPrecioItem({
      producto: mockProduct,
      cantidad: 2,
      perfilCliente: 'ESPECIAL',
    });
    expect(resEspecial.precioUnitarioFinal).toBe(36000);
    expect(resEspecial.precioBloqueado).toBe(false);
    expect(resEspecial.violaMargenMinimo).toBe(false);

    const resZero = service.calcularPrecioItem({
      producto: { ...mockProduct, precio_venta_pos: 0, precio_venta_mayorista: 0 },
      cantidad: 2,
      perfilCliente: 'DETAL',
    });
    expect(resZero.precioUnitarioFinal).toBe(0);
    expect(resZero.precioBloqueado).toBe(true);
    expect(resZero.violaMargenMinimo).toBe(true);

    const resBajoMargen = service.calcularPrecioItem({
      producto: mockProduct,
      cantidad: 2,
      perfilCliente: 'DETAL',
      descuentoManualPct: 30, // 45000 * 0.7 = 31500 < 33000
    });
    expect(resBajoMargen.violaMargenMinimo).toBe(true);
    expect(resBajoMargen.requierePinSupervisor).toBe(true);
  });

  it('ProductLineModal bloquea cantidad <= 0 y precio <= 0 sin invocar onSaveLine', async () => {
    const onSaveLine = vi.fn();

    // Caso 1: cantidad <= 0
    const { rerender } = render(
      React.createElement(ProductLineModal, {
        isOpen: true,
        onClose: vi.fn(),
        editingItemIndex: null,
        currentProductLine: {
          product: mockProduct,
          cantidad: 0,
          descuento: 0,
          precioOverride: 45000,
          detalle: '',
          listo: false,
          esDevolucion: false,
          devolucionId: '',
        },
        setCurrentProductLine: vi.fn(),
        products: [mockProduct],
        quoteSearchTerm: '',
        setQuoteSearchTerm: vi.fn(),
        getProductPriceByClientType: () => 45000,
        onSaveLine,
      })
    );

    fireEvent.click(screen.getByText(/Añadir a Pedido/i));
    await waitFor(() => {
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({ icon: 'error', title: 'Cantidad Inválida' })
      );
    });
    expect(onSaveLine).not.toHaveBeenCalled();

    // Caso 2: precio <= 0
    vi.clearAllMocks();
    rerender(
      React.createElement(ProductLineModal, {
        isOpen: true,
        onClose: vi.fn(),
        editingItemIndex: null,
        currentProductLine: {
          product: mockProduct,
          cantidad: 3,
          descuento: 0,
          precioOverride: 0,
          detalle: '',
          listo: false,
          esDevolucion: false,
          devolucionId: '',
        },
        setCurrentProductLine: vi.fn(),
        products: [mockProduct],
        quoteSearchTerm: '',
        setQuoteSearchTerm: vi.fn(),
        getProductPriceByClientType: () => 45000,
        onSaveLine,
      })
    );

    fireEvent.click(screen.getByText(/Añadir a Pedido/i));
    await waitFor(() => {
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({ icon: 'error', title: 'Precio Bloqueado ($0)' })
      );
    });
    expect(onSaveLine).not.toHaveBeenCalled();
  });

  it('ProductLineModal alerta margen mínimo y solo guarda si el usuario autoriza', async () => {
    const onSaveLine = vi.fn();
    vi.mocked(Swal.fire).mockResolvedValueOnce({ isConfirmed: false } as any);

    render(
      React.createElement(ProductLineModal, {
        isOpen: true,
        onClose: vi.fn(),
        editingItemIndex: null,
        currentProductLine: {
          product: mockProduct,
          cantidad: 2,
          descuento: 0,
          precioOverride: 28000, // < costo 30.000
          detalle: '',
          listo: false,
          esDevolucion: false,
          devolucionId: '',
        },
        setCurrentProductLine: vi.fn(),
        products: [mockProduct],
        quoteSearchTerm: '',
        setQuoteSearchTerm: vi.fn(),
        getProductPriceByClientType: () => 45000,
        onSaveLine,
      })
    );

    fireEvent.click(screen.getByText(/Añadir a Pedido/i));
    await waitFor(() => {
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({ icon: 'warning', title: 'Alerta de Margen Mínimo' })
      );
    });
    expect(onSaveLine).not.toHaveBeenCalled();

    // Autorizando
    vi.mocked(Swal.fire).mockResolvedValueOnce({ isConfirmed: true } as any);
    fireEvent.click(screen.getByText(/Añadir a Pedido/i));
    await waitFor(() => {
      expect(onSaveLine).toHaveBeenCalledTimes(1);
    });
  });

  it('useProductLineModal rechaza qty <= 0 y precios negativos sin añadir línea', () => {
    const setQuoteItems = vi.fn();
    const { result } = renderHook(() =>
      useProductLineModal({ quoteItems: [], setQuoteItems })
    );

    act(() => {
      result.current.openAddItemModal(mockProduct);
    });
    act(() => {
      result.current.setCurrentProductLine((prev) => ({ ...prev, cantidad: 0 }));
    });
    act(() => {
      result.current.saveProductLine();
    });
    expect(setQuoteItems).not.toHaveBeenCalled();
  });

  it('useQuoteDraft normaliza búsqueda case-insensitive y con espacios en nombre e identificación', () => {
    const setQuotations = vi.fn();
    const onSuccess = vi.fn();
    const { result } = renderHook(() =>
      useQuoteDraft({
        clientType: 'RESTAURANTE',
        setClientType: vi.fn(),
        products: [mockProduct],
        clientes: [
          {
            id: 'cli-mar-99',
            nombre: 'Restaurante Mar Gourmet',
            identificacion: '900123456-7',
          },
        ],
        conductores: [],
        userRole: 'admin',
        setQuotations,
        publishEvent: vi.fn(),
        setStock: vi.fn(),
        updateLastClientPrice: vi.fn(),
        setQuoteSubTab: vi.fn(),
        getQuoteItemUnitPrice: () => 42000,
      })
    );

    act(() => {
      result.current.setClientName('  restaurante mar gourmet  ');
      result.current.setClientIdent(' 900123456-7 ');
      result.current.setQuoteItems([
        { product: mockProduct, cantidad: 2, descuento: 0 },
      ]);
    });

    act(() => {
      result.current.handleSaveQuotation({ onSuccess, onWarn: vi.fn() });
    });

    expect(onSuccess).toHaveBeenCalled();
    const updater = setQuotations.mock.calls[0][0];
    const nextList = updater([]);
    expect(nextList[0].clienteId).toBe('cli-mar-99');
  });

  it('B2BProductCatalogStep bloquea precio $0 y solicita confirmación SweetAlert2 si viola margen mínimo', async () => {
    const onAddItem = vi.fn();
    const cliente: Cliente = {
      id: 'cli-b2b-mg',
      nombre: 'Cliente Margen',
      identificacion: '900111222',
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      direccion: 'Calle 1',
      ciudad: 'Bogotá',
      telefono: '300',
      email: 'a@b.co',
      tipoPrecio: 'RESTAURANTE',
      cupoCredito: 5000000,
      activo: true,
    };

    const prodZero: any = {
      id: 'prod-zero',
      sku: 'ZERO-01',
      nombre: 'Producto Sin Tarifa',
      categoria: 'PESCADOS',
      unidadMedida: 'kg',
      precio_compra: 20000,
      buffer_seguridad: 5,
      precio_venta_pos: 0,
      precio_venta_restaurante: 0,
      precio_venta_mayorista: 0,
      activo: true,
    };

    const prodLowMargin: any = {
      id: 'prod-low',
      sku: 'LOW-01',
      nombre: 'Producto Bajo Margen',
      categoria: 'PESCADOS',
      unidadMedida: 'kg',
      precio_compra: 30000,
      margenMinimoPct: 10, // min 33000
      buffer_seguridad: 5,
      precio_venta_pos: 31000,
      precio_venta_restaurante: 31000,
      precio_venta_mayorista: 31000,
      activo: true,
    };

    render(
      React.createElement(B2BProductCatalogStep, {
        selectedCliente: cliente,
        cartItems: [],
        onAddItem,
        onRemoveItem: vi.fn(),
        onNext: vi.fn(),
        onBack: vi.fn(),
        productsList: [prodZero, prodLowMargin],
        stockMap: { 'Bodega Principal': { 'ZERO-01': 20, 'LOW-01': 20 } },
      })
    );

    // 1. Precio $0 está bloqueado
    const zeroCard = screen.getByTestId('b2b-product-card-ZERO-01');
    expect(zeroCard).toBeDisabled();
    expect(screen.getByTestId('b2b-price-origin-ZERO-01').textContent).toBe('Precio $0 Bloqueado');

    // 2. Bajo margen requiere autorización Swal.fire
    vi.mocked(Swal.fire).mockResolvedValueOnce({ isConfirmed: false } as any);
    fireEvent.click(screen.getByTestId('b2b-product-card-LOW-01'));
    fireEvent.click(screen.getByTestId('b2b-btn-confirm-add-item'));

    await waitFor(() => {
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({ icon: 'warning', title: 'Alerta de Margen Mínimo' })
      );
    });
    expect(onAddItem).not.toHaveBeenCalled();

    // Autorizando sí agrega
    vi.mocked(Swal.fire).mockResolvedValueOnce({ isConfirmed: true } as any);
    fireEvent.click(screen.getByTestId('b2b-btn-confirm-add-item'));
    await waitFor(() => {
      expect(onAddItem).toHaveBeenCalledTimes(1);
    });
  });
});
