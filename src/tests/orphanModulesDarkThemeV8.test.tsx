import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { B2BExternalSalesView } from '../views/b2b/B2BExternalSalesView';
import { B2BClientSelectorStep } from '../views/b2b/components/B2BClientSelectorStep';
import { B2BProductCatalogStep } from '../views/b2b/components/B2BProductCatalogStep';
import { B2BCartSummaryStep } from '../views/b2b/components/B2BCartSummaryStep';
import { ColdStorageRentalView } from '../views/coldStorageRental/ColdStorageRentalView';
import type { Cliente } from '../types/erp.types';
import type { Producto } from '../store/useInventoryStore';

// Mock servicios
vi.mock('../services/coldStorageRentalService', () => ({
  DEFAULT_EMPRESA_ID: 'emp-1',
  coldStorageRentalService: {
    getCuartosFrios: vi.fn().mockResolvedValue([]),
    getClientesCustodia: vi.fn().mockResolvedValue([]),
    getProductosCustodia: vi.fn().mockResolvedValue([]),
    getContratos: vi.fn().mockResolvedValue([]),
    getInventario: vi.fn().mockResolvedValue([]),
    getInventarioCustodia: vi.fn().mockResolvedValue([]),
    getMovimientos: vi.fn().mockResolvedValue([]),
    getCausaciones: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../services/coldStoragePdfService', () => ({
  coldStoragePdfService: {
    imprimirActaRecepcion: vi.fn(),
    imprimirActaDespacho: vi.fn(),
  },
}));

vi.mock('../services/cashService', () => ({
  cashService: {
    getTurnos: vi.fn().mockReturnValue([]),
    getTurnoActivoPorCajero: vi.fn().mockReturnValue(null),
    registrarMovimiento: vi.fn().mockResolvedValue({ success: true }),
  },
}));

describe('Orphan Modules Dark Glassmorphism V8 Migration (TASK-038-07)', () => {
  describe('B2BExternalSalesView', () => {
    it('debe tener contenedor principal con fondo oscuro Dark Glassmorphism V8 (#070A10) y no bg-slate-100', () => {
      const { container } = render(<B2BExternalSalesView />);
      const root = container.firstElementChild as HTMLElement;
      expect(root).toBeInTheDocument();
      expect(root.className).toMatch(/bg-\[#070A10\]|bg-slate-950/);
      expect(root.className).not.toContain('bg-slate-100');
    });

    it('la barra superior de la terminal debe usar Dark Glassmorphism (bg-slate-900/60, border-white/10, text-white)', () => {
      render(<B2BExternalSalesView vendedorNombre="Carlos Test" />);
      const title = screen.getByText('Terminal Venta Externa B2B');
      const headerCard = title.closest('div.rounded-2xl, div.rounded-3xl');
      expect(headerCard).toBeInTheDocument();
      expect(headerCard?.className).toMatch(/bg-slate-900|bg-slate-950/);
      expect(headerCard?.className).not.toContain('bg-white');
      expect(headerCard?.className).toMatch(/border-white\/10|border-white\/12/);
    });

    it('los botones del stepper deben usar superficies oscuras y no fondo blanco plano', () => {
      render(<B2BExternalSalesView />);
      const step1Btn = screen.getByTestId('b2b-stepper-step-1');
      expect(step1Btn).toBeInTheDocument();
      expect(step1Btn.className).not.toContain('bg-white');
      expect(step1Btn.className).toMatch(/bg-slate-900|bg-slate-950|bg-sky|bg-cyan/);
    });

    it('TASK-067-27: los 3 pasos B2B usan Dark Glassmorphism V8 (cero bg-white / bg-slate-50) y modal Catch Weight portalizado en document.body', () => {
      const mockCliente: Cliente = {
        id: 'cli-v8',
        nombre: 'Restaurante Dark V8',
        identificacion: '900111222',
        tipoIdentificacion: 'NIT',
        tipoPersona: 'JURIDICA',
        direccion: 'Calle 1',
        ciudad: 'Bogotá',
        telefono: '300',
        email: 'v8@b.co',
        tipoPrecio: 'RESTAURANTE',
        cupoCredito: 5000000,
        cupoCreditoUsado: 500000,
        activo: true,
      };
      const mockProd: Producto = {
        id: 'prod-v8',
        sku: 'V8-001',
        nombre: 'Salmón V8',
        categoria: 'PESCADOS',
        unidadMedida: 'kg',
        precio_compra: 20000,
        buffer_seguridad: 5,
        precio_venta_pos: 40000,
        precio_venta_restaurante: 38000,
        precio_venta_mayorista: 35000,
        activo: true,
      };

      const step1 = render(
        <B2BClientSelectorStep
          selectedCliente={mockCliente}
          onSelectCliente={vi.fn()}
          formaPago="CREDITO"
          onChangeFormaPago={vi.fn()}
          onNext={vi.fn()}
          clientesList={[mockCliente]}
        />
      );
      expect(step1.container.innerHTML).not.toContain('bg-white');
      expect(step1.container.innerHTML).not.toContain('bg-slate-50');
      expect(step1.container.innerHTML).toMatch(/bg-slate-900|bg-\[#111827\]/);
      step1.unmount();

      const step2 = render(
        <B2BProductCatalogStep
          selectedCliente={mockCliente}
          cartItems={[]}
          onAddItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onNext={vi.fn()}
          onBack={vi.fn()}
          productsList={[mockProd]}
          stockMap={{ 'Bodega Principal': { 'V8-001': 25 } }}
        />
      );
      expect(step2.container.innerHTML).not.toContain('bg-white');
      expect(step2.container.innerHTML).not.toContain('bg-slate-50');
      fireEvent.click(screen.getByTestId('b2b-product-card-V8-001'));
      const modalEl = screen.getByTestId('b2b-modal-catch-weight');
      expect(modalEl.parentElement).toBe(document.body);
      expect(modalEl.className).toContain('z-[100]');
      expect(modalEl.innerHTML).not.toContain('bg-white');
      step2.unmount();

      const step3 = render(
        <B2BCartSummaryStep
          selectedCliente={mockCliente}
          cartItems={[
            {
              productoId: 'prod-v8',
              sku: 'V8-001',
              nombre: 'Salmón V8',
              modalidadVenta: 'CATCH_WEIGHT_PIEZAS',
              cantidadSolicitada: 4,
              pesoEstimado: 1.9,
              precioPactado: 38000,
            },
          ]}
          formaPago="CREDITO"
          fechaEntrega="2026-12-01"
          onChangeFechaEntrega={vi.fn()}
          jornada="MANANA"
          onChangeJornada={vi.fn()}
          observaciones=""
          onChangeObservaciones={vi.fn()}
          onRemoveItem={vi.fn()}
          onBack={vi.fn()}
          onConfirmOrder={vi.fn()}
        />
      );
      expect(step3.container.innerHTML).not.toContain('bg-white');
      expect(step3.container.innerHTML).not.toContain('bg-slate-50');
      step3.unmount();
    });
  });

  describe('ColdStorageRentalView', () => {
    it('debe tener contenedor principal con fondo oscuro Dark Glassmorphism V8 (#070A10) y no bg-slate-50', () => {
      const { container } = render(<ColdStorageRentalView />);
      const root = container.firstElementChild as HTMLElement;
      expect(root).toBeInTheDocument();
      expect(root.className).toMatch(/bg-\[#070A10\]|bg-slate-950/);
      expect(root.className).not.toContain('bg-slate-50');
    });

    it('el encabezado principal debe usar Dark Glassmorphism y no bg-white', () => {
      render(<ColdStorageRentalView />);
      const title = screen.getByText(/Alquiler de Cuarto Frío & Custodia 3PL/i);
      const headerCard = title.closest('div.rounded-2xl, div.rounded-3xl');
      expect(headerCard).toBeInTheDocument();
      expect(headerCard?.className).toMatch(/bg-slate-900|bg-slate-950/);
      expect(headerCard?.className).not.toContain('bg-white');
      expect(headerCard?.className).toMatch(/border-white\/10|border-white\/12/);
    });

    it('las tarjetas de métricas y cuartos fríos en la pestaña de operaciones deben usar Dark Glassmorphism', () => {
      render(<ColdStorageRentalView />);
      const metricLabel = screen.getByText(/Capacidad Total/i);
      const metricCard = metricLabel.closest('div.rounded-2xl');
      expect(metricCard).toBeInTheDocument();
      expect(metricCard?.className).toMatch(/bg-slate-900|bg-slate-950/);
      expect(metricCard?.className).not.toContain('bg-white');
      expect(metricCard?.className).toMatch(/border-white\/10/);

      const coldRoomsTitle = screen.getByText(/Estado y Ocupación de Cuartos Fríos/i);
      const coldRoomsContainer = coldRoomsTitle.closest('div.rounded-2xl');
      expect(coldRoomsContainer).toBeInTheDocument();
      expect(coldRoomsContainer?.className).toMatch(/bg-slate-900|bg-slate-950/);
      expect(coldRoomsContainer?.className).not.toContain('bg-white');
    });
  });
});
