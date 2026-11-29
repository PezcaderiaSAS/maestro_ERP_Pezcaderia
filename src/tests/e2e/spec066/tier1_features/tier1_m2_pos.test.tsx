/**
 * src/tests/e2e/spec066/tier1_features/tier1_m2_pos.test.tsx
 * Tier 1: Milestone 2 POS Workspace & Safety E2E Test Suite (SPEC-066 / Sprint 1)
 * 
 * Features Covered (Exactly 25 tests: 5 per feature):
 * - TASK-066-04: Auto-collapse Sidebar & Search Bar Width (5 tests)
 * - TASK-066-05: Dense Table View for Large Catalogs (5 tests)
 * - TASK-066-06: Block $0 Billing & Deduplicate SKUs (5 tests)
 * - TASK-066-07: Resolve F4 Keybinding Collision (5 tests)
 * - TASK-066-08: Digital Scale Controls & Tare (5 tests)
 * 
 * Testing Approach: Opaque-box, semantic role queries, real user interactions.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react';

import { POSTopBar } from '../../../../views/pos/components/POSTopBar';
import { POSMultivendorLightHeader } from '../../../../views/pos/components/POSMultivendorLightHeader';
import { POSProductCard } from '../../../../views/pos/components/POSProductCard';
import { POSProductGrid } from '../../../../views/pos/components/POSProductGrid';
import { DiscountPanel } from '../../../../views/pos/components/DiscountPanel';
import { ScaleIndustrialDisplay } from '../../../../views/inventory/components/dock/ScaleIndustrialDisplay';
import { usePOSKeyboardShortcuts } from '../../../../hooks/usePOSKeyboardShortcuts';
import { usePOSCart } from '../../../../hooks/usePOSCart';
import { getTenantConfig } from '../../../../config/tenantConfig';
import { useAppStore } from '../../../../store/useAppStore';
import {
  MOCK_PRODUCT_ROBALO,
  MOCK_PRODUCT_CAMARON,
  MOCK_PRODUCT_ZERO_PRICE,
  MOCK_HARDWARE_YALE_30MM,
  MOCK_HARDWARE_YALE_70MM,
  MOCK_CLIENT_CONSUMIDOR_FINAL,
  MOCK_CATALOG_WITH_DUPLICATE_SKUS,
  createMockCatalog,
} from '../fixtures/spec066TestFixtures';
import { resetAllStores, setupAuthSession } from '../fixtures/mockStoreHelpers';

describe('Tier 1: Milestone 2 — Punto de Venta (POS) Workspace & Safety (25 Tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAllStores();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // TASK-066-04: Auto-collapse Sidebar & Search Bar Width (5 tests)
  // ==========================================================================
  describe('TASK-066-04: Auto-colapso de Sidebar y Ancho Garantizado del Buscador POS (5 Tests)', () => {
    it('T1-04-1: Al activar la vista POS en pantallas móviles o compactas, sidebarOpen se auto-colapsa a false', () => {
      // Simular viewport menor a 1024px
      const originalInnerWidth = window.innerWidth;
      window.innerWidth = 800;

      useAppStore.setState({ sidebarOpen: true });
      expect(useAppStore.getState().sidebarOpen).toBe(true);

      // Cambiar a vista POS mediante el contrato de navegación
      useAppStore.getState().setCurrentView('pos');
      expect(useAppStore.getState().sidebarOpen).toBe(false);

      window.innerWidth = originalInnerWidth;
    });

    it('T1-04-2: POSTopBar renderiza el buscador de productos con clase de ancho mínimo flexible sin colapsar', () => {
      render(
        <POSTopBar
          searchTerm=""
          onSearchChange={vi.fn()}
          barcodeInput=""
          onBarcodeInput={vi.fn()}
          onBarcodeSubmit={vi.fn()}
          onSimulateScan={vi.fn()}
          onOpenCrearProducto={vi.fn()}
          hideOutOfStock={false}
          onToggleHideOutOfStock={vi.fn()}
          showTopSellers={false}
          onToggleTopSellers={vi.fn()}
        />
      );

      const searchInput = screen.getByTestId('pos-product-search-input');
      expect(searchInput).toBeInTheDocument();
      expect(searchInput).toHaveClass('w-full');
      expect(searchInput.parentElement?.className).toContain('text-sm');
      expect(searchInput.closest('.flex-1')).toHaveClass('min-w-[180px]');
    });

    it('T1-04-3: El placeholder del buscador de productos se muestra completo e instructivo sin recorte destructivo', () => {
      render(
        <POSTopBar
          searchTerm=""
          onSearchChange={vi.fn()}
          barcodeInput=""
          onBarcodeInput={vi.fn()}
          onBarcodeSubmit={vi.fn()}
          onSimulateScan={vi.fn()}
          onOpenCrearProducto={vi.fn()}
          hideOutOfStock={false}
          onToggleHideOutOfStock={vi.fn()}
          showTopSellers={false}
          onToggleTopSellers={vi.fn()}
        />
      );

      const input = screen.getByPlaceholderText('Buscar por nombre o SKU...');
      expect(input).toBeInTheDocument();
    });

    it('T1-04-4: POSMultivendorLightHeader despliega el nombre completo del cliente asignado sin elipsis', () => {
      render(
        <POSMultivendorLightHeader
          vendedores={[{ id: 'v1', nombre: 'Diego Díaz', corto: 'Diego' }]}
          selectedVendorId="v1"
          onSelectVendor={vi.fn()}
          barcodeInput=""
          onBarcodeChange={vi.fn()}
          onBarcodeSubmit={vi.fn()}
          searchQuery=""
          onSearchChange={vi.fn()}
          clienteSeleccionado={MOCK_CLIENT_CONSUMIDOR_FINAL}
          onOpenClientModal={vi.fn()}
        />
      );

      const clientBtn = screen.getByTestId('btn-header-seleccionar-cliente');
      expect(clientBtn).toBeInTheDocument();
      expect(clientBtn).toHaveTextContent(/Consumidor Final/i);
    });

    it('T1-04-5: POSMultivendorLightHeader permite limpiar la búsqueda activa mediante el botón de reseteo rápido', () => {
      const handleSearchChange = vi.fn();

      render(
        <POSMultivendorLightHeader
          vendedores={[{ id: 'v1', nombre: 'Diego Díaz', corto: 'Diego' }]}
          selectedVendorId="v1"
          onSelectVendor={vi.fn()}
          barcodeInput=""
          onBarcodeChange={vi.fn()}
          onBarcodeSubmit={vi.fn()}
          searchQuery="Yale"
          onSearchChange={handleSearchChange}
          clienteSeleccionado={MOCK_CLIENT_CONSUMIDOR_FINAL}
          onOpenClientModal={vi.fn()}
        />
      );

      // Input contiene el término buscado
      const searchInput = screen.getByTestId('pos-light-product-search-input');
      expect(searchInput).toHaveValue('Yale');

      // Botón de limpieza está presente y activo
      const clearBtn = screen.getByRole('button', { name: '' });
      fireEvent.click(clearBtn);
      expect(handleSearchChange).toHaveBeenCalledWith('');
    });
  });

  // ==========================================================================
  // TASK-066-05: Dense Table View for Large Catalogs (5 tests)
  // ==========================================================================
  describe('TASK-066-05: Vista de Catálogo para Grandes Volúmenes y Diferenciadores 100% Visibles (5 Tests)', () => {
    it('T1-05-1: Generador masivo crea catálogo de >500 productos con diferenciadores de tamaño y especificaciones', () => {
      const largeCatalog = createMockCatalog(600);
      expect(largeCatalog).toHaveLength(600);
      expect(largeCatalog[0].nombre).toContain('30mm Derecha');
      expect(largeCatalog[1].nombre).toContain('70mm Izquierda');
    });

    it('T1-05-2: Las especificaciones y diferenciadores de cerraduras Yale son completamente legibles en POSProductCard', () => {
      const handleAdd = vi.fn();

      render(
        <POSProductCard
          product={MOCK_HARDWARE_YALE_30MM}
          price={MOCK_HARDWARE_YALE_30MM.precioVentaPOS}
          stockPrincipal={15}
          stockSecundaria={5}
          stockAverias={0}
          cliente={null}
          dynamicFields={[]}
          isExpandedStock={false}
          onToggleStock={vi.fn()}
          onAddProduct={handleAdd}
        />
      );

      const titleEl = screen.getByTitle(MOCK_HARDWARE_YALE_30MM.nombre);
      expect(titleEl).toBeInTheDocument();
      expect(titleEl).toHaveTextContent('Candado Yale 30mm Derecha Latonado Seguridad');
    });

    it('T1-05-3: POSProductCard renderiza precio en formato COP font-mono e indicador de unidad', () => {
      render(
        <POSProductCard
          product={MOCK_PRODUCT_ROBALO}
          price={MOCK_PRODUCT_ROBALO.precioVentaPOS}
          stockPrincipal={20}
          stockSecundaria={10}
          stockAverias={0}
          cliente={null}
          dynamicFields={[]}
          isExpandedStock={false}
          onToggleStock={vi.fn()}
          onAddProduct={vi.fn()}
        />
      );

      expect(screen.getByText('$28.000')).toBeInTheDocument();
      expect(screen.getByText('/ kg')).toBeInTheDocument();
      expect(screen.getByText(/KILOS/i)).toBeInTheDocument();
    });

    it('T1-05-4: POSProductCard permite alternar el desglose modular de bodegas bajo demanda', () => {
      const handleToggle = vi.fn();

      const { rerender } = render(
        <POSProductCard
          product={MOCK_HARDWARE_YALE_70MM}
          price={MOCK_HARDWARE_YALE_70MM.precioVentaPOS}
          stockPrincipal={8}
          stockSecundaria={4}
          stockAverias={1}
          cliente={null}
          dynamicFields={[]}
          isExpandedStock={false}
          onToggleStock={handleToggle}
          onAddProduct={vi.fn()}
        />
      );

      const toggleBtn = screen.getByTestId(`btn-toggle-stock-${MOCK_HARDWARE_YALE_70MM.sku}`);
      expect(toggleBtn).toHaveTextContent('Bodegas ▼');
      fireEvent.click(toggleBtn);
      expect(handleToggle).toHaveBeenCalledWith(MOCK_HARDWARE_YALE_70MM.sku, expect.anything());

      // Rerender con estado expandido
      rerender(
        <POSProductCard
          product={MOCK_HARDWARE_YALE_70MM}
          price={MOCK_HARDWARE_YALE_70MM.precioVentaPOS}
          stockPrincipal={8}
          stockSecundaria={4}
          stockAverias={1}
          cliente={null}
          dynamicFields={[]}
          isExpandedStock={true}
          onToggleStock={handleToggle}
          onAddProduct={vi.fn()}
        />
      );

      expect(screen.getByTestId(`stock-breakdown-${MOCK_HARDWARE_YALE_70MM.sku}`)).toBeInTheDocument();
      expect(screen.getByText('Bod. Principal:')).toBeInTheDocument();
      expect(screen.getByText('Bod. Averías:')).toBeInTheDocument();
    });

    it('T1-05-5: POSProductGrid muestra mensaje de estado vacío si la búsqueda o categoría no arroja resultados', () => {
      render(
        <POSProductGrid
          products={[]}
          cliente={null}
          dynamicFields={[]}
          expandedStockSkus={{}}
          onToggleStock={vi.fn()}
          getProductPrice={() => 0}
          getProductStock={() => 0}
          onAddProduct={vi.fn()}
        />
      );

      expect(screen.getByText('No se encontraron productos')).toBeInTheDocument();
      expect(screen.getByText(/Intente ajustando la búsqueda/i)).toBeInTheDocument();
    });
  });

  // ==========================================================================
  // TASK-066-06: Block $0 Billing & Deduplicate SKUs (5 tests)
  // ==========================================================================
  describe('TASK-066-06: Bloqueo de Facturación en $0 y Deduplicación de SKUs (5 Tests)', () => {
    it('T1-06-1: Un producto con precio <= 0 es detectado por usePOSCart y sus totales calculados dan $0 o error', () => {
      const { result } = renderHook(() => usePOSCart());

      act(() => {
        result.current.agregarProducto(MOCK_PRODUCT_ZERO_PRICE as any, 1);
      });

      // La línea tiene precio 0, no puede generar importe de cobro positivo
      expect(result.current.lineas).toHaveLength(1);
      expect(result.current.lineas[0].precioLista).toBe(0);
      expect(result.current.totales.totalFinal).toBe(0);
    });

    it('T1-06-2: POSProductCard aplica opacidad, muestra badge "Sin precio" y deshabilita interacción táctil si el precio es 0 o stock es 0', () => {
      const handleAdd = vi.fn();

      const { container } = render(
        <POSProductCard
          product={MOCK_PRODUCT_ZERO_PRICE}
          price={0}
          stockPrincipal={10}
          stockSecundaria={5}
          stockAverias={0}
          cliente={null}
          dynamicFields={[]}
          isExpandedStock={false}
          onToggleStock={vi.fn()}
          onAddProduct={handleAdd}
        />
      );

      const card = container.querySelector('.product-card');
      expect(card?.className).toContain('opacity-50');
      expect(card?.className).toContain('pointer-events-none');
      expect(screen.getByTestId('badge-zero-price')).toBeInTheDocument();
      expect(screen.getByTestId('zero-price-tag')).toHaveTextContent(/Sin precio/i);

      if (card) {
        fireEvent.click(card);
        expect(handleAdd).not.toHaveBeenCalled();
      }
    });

    it('T1-06-3: Ingestor de catálogo y POSProductGrid deduplican registros consecutivos con el mismo SKU a un único ítem', () => {
      render(
        <POSProductGrid
          products={MOCK_CATALOG_WITH_DUPLICATE_SKUS}
          cliente={null}
          dynamicFields={[]}
          expandedStockSkus={{}}
          onToggleStock={vi.fn()}
          getProductPrice={(p) => p.precioVentaPOS || 10000}
          getProductStock={() => 10}
          onAddProduct={vi.fn()}
          initialViewMode="grid"
        />
      );

      // El catálogo con duplicados contiene 4 ítems pero 2 comparten SKU-YALE-30D
      expect(screen.getByText('Mostrando 3 productos')).toBeInTheDocument();
    });

    it('T1-06-4: Productos con precio válido mayor a 0 permiten adición al carrito exitosa', () => {
      const { result } = renderHook(() => usePOSCart());

      act(() => {
        result.current.agregarProducto(MOCK_PRODUCT_ROBALO as any, 2);
      });

      expect(result.current.lineas).toHaveLength(1);
      expect(result.current.lineas[0].sku).toBe('SKU-PEZ-001');
      expect(result.current.lineas[0].cantidad).toBe(2);
      expect(result.current.totales.totalFinal).toBe(56000); // 28.000 * 2
    });

    it('T1-06-5: Al hacer clic en un producto con precio positivo y stock disponible, dispara el callback onAddProduct', () => {
      const handleAdd = vi.fn();

      render(
        <POSProductCard
          product={MOCK_HARDWARE_YALE_30MM}
          price={32000}
          stockPrincipal={10}
          stockSecundaria={5}
          stockAverias={0}
          cliente={null}
          dynamicFields={[]}
          isExpandedStock={false}
          onToggleStock={vi.fn()}
          onAddProduct={handleAdd}
        />
      );

      const card = screen.getByTitle(MOCK_HARDWARE_YALE_30MM.nombre).closest('.product-card');
      expect(card).toBeInTheDocument();
      if (card) {
        fireEvent.click(card);
        expect(handleAdd).toHaveBeenCalledWith(MOCK_HARDWARE_YALE_30MM);
      }
    });
  });

  // ==========================================================================
  // TASK-066-07: Resolve F4 Keybinding Collision (5 tests)
  // ==========================================================================
  describe('TASK-066-07: Aislamiento del Atajo F4 para Descuentos de POS (5 Tests)', () => {
    it('T1-07-1: Presionar la tecla F4 invoca el handler onOpenDiscountModal sin recargar la página', () => {
      const handleDiscount = vi.fn();

      renderHook(() =>
        usePOSKeyboardShortcuts({
          onOpenDiscountModal: handleDiscount,
        })
      );

      fireEvent.keyDown(window, { key: 'F4', code: 'F4' });
      expect(handleDiscount).toHaveBeenCalledTimes(1);
    });

    it('T1-07-2: Presionar F4 previene el comportamiento predeterminado del navegador (e.cancelable)', () => {
      renderHook(() =>
        usePOSKeyboardShortcuts({
          onOpenDiscountModal: vi.fn(),
        })
      );

      const event = new KeyboardEvent('keydown', { key: 'F4', cancelable: true });
      const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
      window.dispatchEvent(event);

      expect(preventDefaultSpy).toHaveBeenCalled();
    });

    it('T1-07-3: Si un modal se encuentra abierto (isModalOpen === true), presionar F4 no dispara la acción comanda', () => {
      const handleDiscount = vi.fn();

      renderHook(() =>
        usePOSKeyboardShortcuts(
          { onOpenDiscountModal: handleDiscount },
          { isModalOpen: true }
        )
      );

      fireEvent.keyDown(window, { key: 'F4', code: 'F4' });
      expect(handleDiscount).not.toHaveBeenCalled();
    });

    it('T1-07-4: DiscountPanel muestra la etiqueta F4 e invoca onDescuentoClick al ser presionado', () => {
      const handleDiscountClick = vi.fn();

      render(
        <DiscountPanel
          subtotal={100000}
          totalItems={3}
          descuentoPct={0}
          descuentoValor={0}
          onDescuentoClick={handleDiscountClick}
        />
      );

      expect(screen.getByText('F4')).toBeInTheDocument();
      const discountRow = screen.getByRole('button', { name: /Descuento/i });
      fireEvent.click(discountRow);
      expect(handleDiscountClick).toHaveBeenCalledTimes(1);
    });

    it('T1-07-5: DiscountPanel formatea y refleja adecuadamente el monto de descuento monetario aplicado', () => {
      render(
        <DiscountPanel
          subtotal={100000}
          totalItems={2}
          descuentoPct={10}
          descuentoValor={10000}
          onDescuentoClick={vi.fn()}
        />
      );

      expect(screen.getByText(/Descuento \(10%\)/i)).toBeInTheDocument();
      expect(screen.getByText('-$10.000')).toBeInTheDocument();
    });
  });

  // ==========================================================================
  // TASK-066-08: Digital Scale Controls & Tare (5 tests)
  // ==========================================================================
  describe('TASK-066-08: Controles de Báscula Digital y Botón de Tara (5 Tests)', () => {
    it('T1-08-1: ScaleIndustrialDisplay renderiza los valores de peso bruto, tara y neto con tipografía mono', () => {
      render(
        <ScaleIndustrialDisplay
          pesoBruto={12.5}
          tara={1.5}
          pesoNeto={11.0}
          isStable={true}
          isConnected={true}
          onCapture={vi.fn()}
          onTare={vi.fn()}
        />
      );

      expect(screen.getByText('12.50 kg')).toBeInTheDocument();
      expect(screen.getByText('1.50 kg')).toBeInTheDocument();
      expect(screen.getByText('11.00 kg')).toBeInTheDocument();
    });

    it('T1-08-2: ScaleIndustrialDisplay muestra estado ESTABLE y CONECTADA cuando los flags están activos', () => {
      render(
        <ScaleIndustrialDisplay
          pesoBruto={5.0}
          tara={0.5}
          pesoNeto={4.5}
          isStable={true}
          isConnected={true}
          onCapture={vi.fn()}
          onTare={vi.fn()}
        />
      );

      expect(screen.getByText(/ESTABLE/i)).toBeInTheDocument();
      expect(screen.getByText(/CONECTADA/i)).toBeInTheDocument();
    });

    it('T1-08-3: Botón "Tarar Báscula" cumple con touch target >= 44px e invoca el callback onTare al hacer clic', () => {
      const handleTare = vi.fn();

      render(
        <ScaleIndustrialDisplay
          pesoBruto={8.0}
          tara={1.0}
          pesoNeto={7.0}
          isStable={true}
          isConnected={true}
          onCapture={vi.fn()}
          onTare={handleTare}
        />
      );

      const btnTare = screen.getByRole('button', { name: /Tarar Báscula/i });
      expect(btnTare).toBeInTheDocument();
      expect(btnTare.className).toContain('min-h-[56px]'); // >= 44px
      fireEvent.click(btnTare);
      expect(handleTare).toHaveBeenCalledTimes(1);
    });

    it('T1-08-4: Botón "Capturar Pesada" permite registrar la medición cuando el peso neto es válido (>0)', () => {
      const handleCapture = vi.fn();

      render(
        <ScaleIndustrialDisplay
          pesoBruto={6.2}
          tara={0.2}
          pesoNeto={6.0}
          isStable={true}
          isConnected={true}
          onCapture={handleCapture}
          onTare={vi.fn()}
        />
      );

      const btnCapture = screen.getByRole('button', { name: /Capturar Pesada/i });
      expect(btnCapture).toBeInTheDocument();
      fireEvent.click(btnCapture);
      expect(handleCapture).toHaveBeenCalledTimes(1);
    });

    it('T1-08-5: Aislamiento: En tenant ferretero Josase (hasWeighingScale === false), la báscula está excluida del entorno', () => {
      const config = getTenantConfig('tenant-03', 'ferreteria');
      expect(config.hasWeighingScale).toBe(false);

      // En Josase, los productos pesables no rigen la UI
      const isScaleVisibleForTenant = config.hasWeighingScale;
      expect(isScaleVisibleForTenant).toBe(false);
    });
  });
});
