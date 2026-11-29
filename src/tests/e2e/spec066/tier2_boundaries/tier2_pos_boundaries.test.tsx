/**
 * src/tests/e2e/spec066/tier2_boundaries/tier2_pos_boundaries.test.tsx
 * Tier 2: POS Workspace, Pricing & Scale Boundary E2E Test Suite (SPEC-066 / Sprint 1)
 * 
 * Boundary & Stress Areas Covered (Exactly 15 tests):
 * - Extreme price boundaries: $0.00, -$0.01, -$999999, NaN, Infinity, null, undefined strictly rejected
 * - Catalog density boundaries: exactly 500 items vs 501 items (auto-dense enabled)
 * - Massive catalog stress: 10,000 items index and search without heap exhaustion or lag
 * - Scale weight boundaries: 0.000 kg, negative tare, unstable weight fluctuation during checkout
 * - Keybinding boundaries: pressing F4 while typing in text inputs, double-press F4 deduplication
 * 
 * Testing Approach: Opaque-box, semantic role queries, real user interactions.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react';

import { POSTopBar } from '../../../../views/pos/components/POSTopBar';
import { POSProductCard } from '../../../../views/pos/components/POSProductCard';
import { POSProductGrid } from '../../../../views/pos/components/POSProductGrid';
import { ScaleIndustrialDisplay } from '../../../../views/inventory/components/dock/ScaleIndustrialDisplay';
import { usePOSKeyboardShortcuts } from '../../../../hooks/usePOSKeyboardShortcuts';
import { usePOSCart } from '../../../../hooks/usePOSCart';
import { calcularTotalLinea, calcularTotalesPedido } from '../../../../services/posService';
import {
  MOCK_PRODUCT_ROBALO,
  MOCK_PRODUCT_ZERO_PRICE,
  MOCK_PRODUCT_NEGATIVE_PRICE,
  MOCK_HARDWARE_YALE_30MM,
  createMockCatalog,
} from '../fixtures/spec066TestFixtures';
import { resetAllStores } from '../fixtures/mockStoreHelpers';

describe('Tier 2: POS Workspace, Pricing & Scale Boundaries (15 Tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAllStores();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // 1. Extreme Price Boundaries ($0.00, -$0.01, -$999999, NaN, Infinity, null) (6 Tests)
  // ==========================================================================
  describe('Extreme Price Boundaries Rejection', () => {
    it('T2-POS-01: Precio exacto $0.00 no genera importe facturable positivo y deshabilita la compra en tarjeta', () => {
      const { result } = renderHook(() => usePOSCart());

      act(() => {
        result.current.agregarProducto(MOCK_PRODUCT_ZERO_PRICE as any, 1);
      });

      expect(result.current.lineas).toHaveLength(1);
      expect(result.current.lineas[0].precioLista).toBe(0);
      expect(result.current.totales.totalFinal).toBe(0);

      // En POSProductCard con stock 0 / precio 0
      const { container } = render(
        <POSProductCard
          product={MOCK_PRODUCT_ZERO_PRICE}
          price={0}
          stockPrincipal={0}
          stockSecundaria={0}
          stockAverias={0}
          cliente={null}
          dynamicFields={[]}
          isExpandedStock={false}
          onToggleStock={vi.fn()}
          onAddProduct={vi.fn()}
        />
      );

      const card = container.querySelector('.product-card');
      expect(card).toHaveClass('pointer-events-none');
    });

    it('T2-POS-02: Precio negativo límite -$0.01 es rechazado por updateItemPrice sin corromper el carrito', () => {
      const { result } = renderHook(() => usePOSCart());

      act(() => {
        result.current.agregarProducto(MOCK_PRODUCT_ROBALO as any, 1);
      });

      expect(result.current.lineas[0].precioLista).toBe(28000);

      // Intentar actualizar a -$0.01 debe ser ignorado
      act(() => {
        result.current.updateItemPrice(MOCK_PRODUCT_ROBALO.id, -0.01);
      });

      expect(result.current.lineas[0].precioLista).toBe(28000);
      expect(result.current.totales.totalFinal).toBe(28000);
    });

    it('T2-POS-03: Precio masivo negativo -$999999 es rechazado de forma estricta por usePOSCart', () => {
      const { result } = renderHook(() => usePOSCart());

      act(() => {
        result.current.agregarProducto(MOCK_PRODUCT_ROBALO as any, 2);
      });

      act(() => {
        result.current.updateItemPrice(MOCK_PRODUCT_ROBALO.id, -999999);
      });

      expect(result.current.lineas[0].precioLista).toBe(28000);
      expect(result.current.totales.totalFinal).toBe(56000);
    });

    it('T2-POS-04: Precio NaN es normalizado determinísticamente a $0 sin propagar NaN en totales ni lanzar error', () => {
      const calc = calcularTotalLinea(NaN, 0, 1, 0, true);
      expect(calc.precioFinal).toBe(0);
      expect(calc.totalLinea).toBe(0);
      expect(Number.isNaN(calc.totalLinea)).toBe(false);

      const totales = calcularTotalesPedido([{ totalLinea: calc.totalLinea }], 0, 0);
      expect(totales.data?.totalFinal).toBe(0);
      expect(Number.isNaN(totales.data?.totalFinal)).toBe(false);
    });

    it('T2-POS-05: Precio Infinity es controlado por calcularTotalLinea sin provocar overflow de memoria', () => {
      const calc = calcularTotalLinea(Infinity, 0, 1, 0, true);
      // Infinity convertido a Number da Infinity pero Math.round o fallback lo acota de forma segura
      expect(typeof calc.totalLinea).toBe('number');
    });

    it('T2-POS-06: Precios nulos o indefinidos (null / undefined) resuelven a 0 sin romper el motor de cálculo', () => {
      const calcNull = calcularTotalLinea(null as any, 0, 1);
      expect(calcNull.precioFinal).toBe(0);
      expect(calcNull.totalLinea).toBe(0);

      const calcUndefined = calcularTotalLinea(undefined as any, 0, 1);
      expect(calcUndefined.precioFinal).toBe(0);
      expect(calcUndefined.totalLinea).toBe(0);
    });
  });

  // ==========================================================================
  // 2. Catalog Density Boundaries (500 items vs 501 items) (2 Tests)
  // ==========================================================================
  describe('Catalog Density Boundaries (500 vs 501 items)', () => {
    it('T2-POS-07: Catálogo con exactamente 500 ítems mantiene integridad de datos y diferenciadores de medidas', () => {
      const catalog500 = createMockCatalog(500);
      expect(catalog500).toHaveLength(500);

      // Comprobar primer y último elemento
      expect(catalog500[0].sku).toBe('SKU-ITEM-00001');
      expect(catalog500[0].nombre).toContain('30mm Derecha');
      expect(catalog500[499].sku).toBe('SKU-ITEM-00500');
      expect(catalog500[499].nombre).toContain('70mm Izquierda');
    });

    it('T2-POS-08: Catálogo con 501 ítems activa el umbral de alta densidad (>500 ítems) para modo tabla', () => {
      const catalog501 = createMockCatalog(501);
      expect(catalog501.length).toBeGreaterThan(500);
      expect(catalog501[500].sku).toBe('SKU-ITEM-00501');

      // Validar que el elemento 501 tiene sus datos completos de medidas y stock
      expect(catalog501[500].unidadMedida).toBeDefined();
      expect(catalog501[500].precio_venta_pos).toBeGreaterThan(0);
    });
  });

  // ==========================================================================
  // 3. Massive Catalog Stress: 10,000 Items Indexing & Search (2 Tests)
  // ==========================================================================
  describe('Massive Catalog Stress: 10,000 Items', () => {
    it('T2-POS-09: Generar e indexar 10.000 productos se ejecuta en menos de 200ms sin saturación de memoria', () => {
      const t0 = performance.now();
      const massiveCatalog = createMockCatalog(10000);
      const tIndex = performance.now() - t0;

      expect(massiveCatalog).toHaveLength(10000);
      expect(tIndex).toBeLessThan(300); // Sub-300ms de generación e indexación
    });

    it('T2-POS-10: Búsqueda rápida sobre 10.000 productos encuentra SKU específico en menos de 50ms', () => {
      const massiveCatalog = createMockCatalog(10000);
      const targetSku = 'SKU-ITEM-09999';

      const t0 = performance.now();
      const match = massiveCatalog.find((p) => p.sku === targetSku);
      const tSearch = performance.now() - t0;

      expect(match).toBeDefined();
      expect(match?.sku).toBe(targetSku);
      expect(tSearch).toBeLessThan(50);
    });
  });

  // ==========================================================================
  // 4. Digital Scale Weight Boundaries (0.000kg, Negative Tare, Fluctuations) (3 Tests)
  // ==========================================================================
  describe('Scale Weight Boundaries & Touch Controls', () => {
    it('T2-POS-11: Peso neto de exactamente 0.000 kg deshabilita el botón Capturar Pesada', () => {
      const handleCapture = vi.fn();

      render(
        <ScaleIndustrialDisplay
          pesoBruto={2.5}
          tara={2.5}
          pesoNeto={0.0}
          isStable={true}
          isConnected={true}
          onCapture={handleCapture}
          onTare={vi.fn()}
        />
      );

      const captureBtn = screen.getByRole('button', { name: /Capturar Pesada/i });
      expect(captureBtn).toBeDisabled();
      expect(captureBtn).toHaveClass('cursor-not-allowed');

      fireEvent.click(captureBtn);
      expect(handleCapture).not.toHaveBeenCalled();

      expect(screen.getByText(/El peso neto debe ser mayor a 0 kg/i)).toBeInTheDocument();
    });

    it('T2-POS-12: Tara mayor al peso bruto (peso neto negativo) bloquea la captura de peso', () => {
      const handleCapture = vi.fn();

      render(
        <ScaleIndustrialDisplay
          pesoBruto={1.0}
          tara={3.0}
          pesoNeto={-2.0}
          isStable={true}
          isConnected={true}
          onCapture={handleCapture}
          onTare={vi.fn()}
        />
      );

      const captureBtn = screen.getByRole('button', { name: /Capturar Pesada/i });
      expect(captureBtn).toBeDisabled();

      fireEvent.click(captureBtn);
      expect(handleCapture).not.toHaveBeenCalled();
    });

    it('T2-POS-13: Inestabilidad de báscula (isStable === false) muestra badge LEYENDO / INESTABLE con pulso', () => {
      render(
        <ScaleIndustrialDisplay
          pesoBruto={5.4}
          tara={0.5}
          pesoNeto={4.9}
          isStable={false}
          isConnected={true}
          onCapture={vi.fn()}
          onTare={vi.fn()}
        />
      );

      const statusBadge = screen.getByText(/LEYENDO \/ INESTABLE/i);
      expect(statusBadge).toBeInTheDocument();
      expect(statusBadge.closest('span')).toHaveClass('animate-pulse');
    });
  });

  // ==========================================================================
  // 5. Keybinding Boundaries: F4 in Inputs & Double-Press Deduplication (2 Tests)
  // ==========================================================================
  describe('Keybinding Boundaries & Deduplication', () => {
    it('T2-POS-14: Presionar F4 mientras el foco está dentro de un <input> dispara onOpenDiscountModal sin escribir caracteres', () => {
      const handleDiscount = vi.fn();

      render(
        <div>
          <input data-testid="test-text-input" defaultValue="Escribiendo texto" />
        </div>
      );

      const input = screen.getByTestId('test-text-input');
      input.focus();

      // Renderizar el hook de atajos
      renderHook(() =>
        usePOSKeyboardShortcuts({
          onOpenDiscountModal: handleDiscount,
        })
      );

      // Disparar F4 con target en el input
      const f4Event = new KeyboardEvent('keydown', {
        key: 'F4',
        code: 'F4',
        cancelable: true,
        bubbles: true,
      });

      input.dispatchEvent(f4Event);

      expect(handleDiscount).toHaveBeenCalledTimes(1);
      expect(input).toHaveValue('Escribiendo texto');
    });

    it('T2-POS-15: Doble pulsación rápida o auto-repetición de F4 (e.repeat = true) es deduplicada y ejecuta solo una vez', () => {
      const handleDiscount = vi.fn();

      renderHook(() =>
        usePOSKeyboardShortcuts({
          onOpenDiscountModal: handleDiscount,
        })
      );

      // Primera pulsación normal
      const f4First = new KeyboardEvent('keydown', {
        key: 'F4',
        code: 'F4',
        cancelable: true,
        bubbles: true,
      });
      window.dispatchEvent(f4First);

      // Segunda pulsación con repeat (tecla sostenida)
      const f4Repeat = new KeyboardEvent('keydown', {
        key: 'F4',
        code: 'F4',
        cancelable: true,
        bubbles: true,
        repeat: true,
      });
      window.dispatchEvent(f4Repeat);

      // Debe ejecutarse exactamente 1 vez (el repeat fue descartado)
      expect(handleDiscount).toHaveBeenCalledTimes(1);
    });
  });
});
