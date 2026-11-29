// src/tests/b2bPricingAndCatchWeight.test.ts
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  resolveB2BProductPrice,
  calculateB2BLineSubtotal,
  getAvailableStockNeto,
} from '../services/b2bPricingHelper';
import { b2bQuotationService } from '../services/b2bQuotationService';
import { prefacturaService } from '../services/prefacturaService';
import { b2bCustomerPortalService } from '../services/b2bCustomerPortalService';
import { B2BItemConfiguratorModal } from '../views/b2b/portal/components/B2BItemConfiguratorModal';
import { B2BProductCatalogStep } from '../views/b2b/components/B2BProductCatalogStep';
import { B2BCartSummaryStep } from '../views/b2b/components/B2BCartSummaryStep';
import { B2BExternalSalesView } from '../views/b2b/B2BExternalSalesView';
import { useInventoryStore } from '../store/useInventoryStore';
import { useAuthStore } from '../store/useAuthStore';
import { useClientStore } from '../store/useClientStore';
import type { Cliente } from '../types/erp.types';
import type { B2BCatalogProductItem } from '../types/b2bCustomerPortal.types';

describe('M3 B2B Pricing, Catch Weight & Portal Sync (Worker 1 + Helper Contracts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    b2bQuotationService.limpiarEstadoPruebas();
    prefacturaService.limpiarEstadoPruebas();
    useAuthStore.setState({
      activeTenant: {
        id: 'tenant-01',
        razonSocial: 'La Pezcadería S.A.S.',
        nit: '901.246.730',
        ciudad: 'Bucaramanga',
        telefono: '3100000001',
        rubro: 'PESCADERIA',
        activo: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    });
    useInventoryStore.setState({
      products: [],
      productsCatalog: [],
      productPricings: [],
      stock: {},
      stockReserved: {},
    });
  });

  it('TASK-067-38: resolveB2BProductPrice soporta tipoPrecio ESPECIAL y precedencia de tarifas', () => {
    const clienteEspecial: Cliente = {
      id: 'cli-esp-1',
      nombre: 'Club Gourmet',
      identificacion: '900888777-1',
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      direccion: 'Calle 10',
      telefono: '300',
      email: 'club@gourmet.co',
      ciudad: 'Bogotá',
      tipoPrecio: 'ESPECIAL',
      cupoCredito: 10000000,
      activo: true,
    };

    const producto: any = {
      id: 'prod-salm',
      sku: 'SALM-01',
      nombre: 'Salmón Noruego',
      categoria: 'PESCADOS',
      precio_compra: 40000,
      buffer_seguridad: 5,
      precio_venta_pos: 75000,
      precio_venta_restaurante: 69000,
      precio_venta_mayorista: 64000,
      precio_venta_especial: 59000,
      activo: true,
      promocion_activa: {
        tipo: 'PRECIO_FIJO',
        valor: 55000,
        fecha_inicio: '2026-01-01',
        fecha_fin: '2026-12-31',
        activa: true,
      },
    };

    // 1. Precio pactado cliente tiene máxima precedencia
    const conPactado = resolveB2BProductPrice(producto, clienteEspecial, {
      '900888777-1': { 'SALM-01': 52000 },
    });
    expect(conPactado.precioUnitario).toBe(52000);
    expect(conPactado.origen).toBe('PRECIO_PACTADO_CLIENTE');

    // 2. Promoción activa supera tarifa tier
    const conPromo = resolveB2BProductPrice(producto, clienteEspecial, {});
    expect(conPromo.precioUnitario).toBe(55000);
    expect(conPromo.origen).toBe('PROMOCION_ACTIVA');

    // 3. Tarifa ESPECIAL sin promo ni pactado
    const sinPromo = resolveB2BProductPrice(
      { ...producto, promocion_activa: undefined },
      clienteEspecial,
      {}
    );
    expect(sinPromo.precioUnitario).toBe(59000);
    expect(sinPromo.origen).toBe('TARIFA_ESPECIAL');
  });

  it('TASK-067-20/21 contracts: getAvailableStockNeto y calculateB2BLineSubtotal', () => {
    expect(
      getAvailableStockNeto(
        'TRU-01',
        { 'Bodega Principal': { 'TRU-01': 50 } },
        { 'Bodega Principal': { 'TRU-01': 12 } }
      )
    ).toBe(38);

    expect(
      calculateB2BLineSubtotal({
        modalidadVenta: 'CATCH_WEIGHT_PIEZAS',
        cantidadSolicitada: 5,
        pesoEstimadoKg: 2.375,
        precioUnitario: 24000,
      })
    ).toBe(57000);

    expect(
      calculateB2BLineSubtotal({
        modalidadVenta: 'UNIDADES_FIJAS',
        cantidadSolicitada: 4,
        pesoEstimadoKg: 0,
        precioUnitario: 35000,
      })
    ).toBe(140000);
  });

  it('TASK-067-23: b2bQuotationService persiste en localDb por tenant y propaga Catch Weight a preventa', async () => {
    const cot = await b2bQuotationService.crearCotizacion({
      tenantId: 'tenant-01',
      clienteId: 'c-1',
      asesorUsuarioId: 'usr-1',
      estadoInicial: 'APROBADA',
      items: [
        {
          id: 'it-cw-1',
          productoSku: 'TRU-ENT-001',
          nombre: 'Trucha Arcoíris',
          cantidad: 10,
          precioUnitarioPactado: 28000,
          tarifaAplicada: 'MAYORISTA',
          descuentoPct: 0,
          subtotalItem: 133000,
          modalidadVenta: 'CATCH_WEIGHT_PIEZAS',
          pesoEstimado: 4.75,
          calibreMinGramos: 450,
          calibreMaxGramos: 500,
          corte: 'Entero Eviscerado',
        },
      ],
    });

    expect(cot.totalGeneral).toBe(133000);

    // Simular recarga instanciando nuevo servicio o verificando persistencia localDb
    const { B2BQuotationService } = await import('../services/b2bQuotationService');
    const reloadedSvc = new B2BQuotationService();
    const listReloaded = await reloadedSvc.listarCotizaciones('tenant-01');
    expect(listReloaded).toHaveLength(1);
    expect(listReloaded[0].items[0].modalidadVenta).toBe('CATCH_WEIGHT_PIEZAS');

    // Convertir a preventa y validar propagación Catch Weight
    const conv = await reloadedSvc.convertirAPreventaPOS({
      cotizacionId: cot.id,
      tenantId: 'tenant-01',
      bodegaId: '1',
      vendedorId: 'usr-1',
      vendedorNombre: 'Asesor',
      terminalId: 'TERM-01',
    });

    expect(conv.ok).toBe(true);
    expect(conv.prefactura?.items[0].modalidadVenta).toBe('CATCH_WEIGHT_PIEZAS');
    expect(conv.prefactura?.items[0].pesoEstimado).toBe(4.75);
    expect(conv.prefactura?.items[0].calibreMinGramos).toBe(450);
    expect(conv.prefactura?.items[0].calibreMaxGramos).toBe(500);
    expect(conv.prefactura?.total).toBe(133000);
  });

  it('TASK-067-26: b2bCustomerPortalService sincroniza catálogo HORECA con useInventoryStore.products', () => {
    useInventoryStore.setState({
      products: [
        {
          id: 'prod-live-1',
          sku: 'SALM-LIVE-01',
          nombre: 'Salmón Vivo Inventario',
          categoria: 'Pescados Importados',
          unidadMedida: 'kg',
          precio_compra: 50000,
          buffer_seguridad: 5,
          precio_venta_pos: 88000,
          precio_venta_restaurante: 81000,
          precio_venta_mayorista: 76000,
          activo: true,
          metadata: { pesoNominalKg: '1.2' },
        },
      ],
      stock: { 'Bodega Principal': { 'SALM-LIVE-01': 90 } },
      stockReserved: { 'Bodega Principal': { 'SALM-LIVE-01': 15 } },
    });

    const catalogo = b2bCustomerPortalService.obtenerCatalogoCliente('cli-restaurante-mar', 'tenant-01');
    expect(catalogo).toHaveLength(1);
    expect(catalogo[0].sku).toBe('SALM-LIVE-01');
    expect(catalogo[0].precioPactadoCop).toBe(81000);
    expect(catalogo[0].stockDisponibleKg).toBe(75);
    expect(catalogo[0].pesoNominalPiezaKg).toBe(1.2);
  });

  it('TASK-067-22: B2BItemConfiguratorModal soporta decimales 1.5 kg y peso nominal por SKU', () => {
    const onAddToCart = vi.fn();
    const mockProd: B2BCatalogProductItem = {
      productoId: 'prod-salm',
      sku: 'SALM-01',
      nombre: 'Salmón Noruego',
      especie: 'Salmo salar',
      categoria: 'Pescados',
      precioBaseCop: 75000,
      precioPactadoCop: 69000,
      modalidadVentaDefault: 'KILOGRAMOS_ESTIMADOS',
      cortesDisponibles: ['FILETE_SIN_PIEL'],
      empaquesDisponibles: ['CAJA_TERMICA_HIELO'],
      stockDisponibleKg: 40,
      origen: 'Noruega',
      pesoNominalPiezaKg: 1.25,
    };

    render(
      React.createElement(B2BItemConfiguratorModal, {
        isOpen: true,
        producto: mockProd,
        onClose: vi.fn(),
        onAddToCart,
      })
    );

    const qtyInput = screen.getByTestId('input-item-qty') as HTMLInputElement;
    expect(qtyInput.getAttribute('step')).toBe('0.1');
    fireEvent.change(qtyInput, { target: { value: '1.5' } });
    fireEvent.click(screen.getByTestId('btn-confirm-add-cart'));

    expect(onAddToCart).toHaveBeenCalledWith(
      mockProd,
      expect.objectContaining({
        modalidadVenta: 'KILOGRAMOS_ESTIMADOS',
        cantidad: 1.5,
      })
    );
  });

  it('TASK-067-18/20/24/36: B2BProductCatalogStep soporta 3 modalidades, stock neto, calibres configurables e insignia tarifaria', () => {
    const onAddItem = vi.fn();
    const clienteMay: Cliente = {
      id: 'cli-may-1',
      nombre: 'Distribuidora Oceánica',
      identificacion: '900111333',
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      direccion: 'Calle 50',
      telefono: '300',
      email: 'a@b.co',
      ciudad: 'Bogotá',
      tipoPrecio: 'MAYORISTA',
      cupoCredito: 10000000,
      activo: true,
    };

    const prodKg: any = {
      id: 'prod-cw',
      sku: 'TRU-CW-01',
      nombre: 'Trucha Configurable',
      categoria: 'PESCADOS',
      unidadMedida: 'kg',
      precio_compra: 15000,
      buffer_seguridad: 5,
      precio_venta_pos: 26000,
      precio_venta_restaurante: 24000,
      precio_venta_mayorista: 22000,
      activo: true,
      metadata: { calibres: '300-350:300 - 350g,500-600:500 - 600g' },
    };

    const prodUnd: any = {
      id: 'prod-und',
      sku: 'EMP-UND-01',
      nombre: 'Empanadas Caja x10',
      categoria: 'CONGELADOS',
      unidadMedida: 'und',
      precio_compra: 10000,
      buffer_seguridad: 0,
      precio_venta_pos: 20000,
      precio_venta_restaurante: 18000,
      precio_venta_mayorista: 16000,
      activo: true,
    };

    render(
      React.createElement(B2BProductCatalogStep, {
        selectedCliente: clienteMay,
        cartItems: [],
        onAddItem,
        onRemoveItem: vi.fn(),
        onNext: vi.fn(),
        onBack: vi.fn(),
        productsList: [prodKg, prodUnd],
        stockMap: { 'Bodega Principal': { 'TRU-CW-01': 50, 'EMP-UND-01': 30 } },
        stockReservedMap: { 'Bodega Principal': { 'TRU-CW-01': 12 } },
        lastClientPricesMap: { '900111333': { 'TRU-CW-01': 21000 } },
      })
    );

    // Stock neto 50 - 12 = 38 kg
    expect(screen.getByText(/Stock Bodega 1: 38 kg/i)).toBeInTheDocument();
    // Insignia de origen Precio Pactado Cliente
    expect(screen.getByTestId('b2b-price-origin-TRU-CW-01').textContent).toBe('Precio Pactado Cliente');
    expect(screen.getByTestId('b2b-price-origin-EMP-UND-01').textContent).toBe('Tarifa Mayorista');

    // Abrir Trucha: calibre configurable 300-350g y peso a 3 decimales
    fireEvent.click(screen.getByTestId('b2b-product-card-TRU-CW-01'));
    expect(screen.getByTestId('b2b-calibre-chip-300-350')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('b2b-calibre-chip-300-350'));
    // 5 piezas * 325g = 1.625 kg
    expect(screen.getByText('1.625 kg')).toBeInTheDocument();

    // Cambiar a PESO_DIRECTO y probar bloqueo de sobreventa (> 38 kg)
    fireEvent.click(screen.getByTestId('b2b-mode-peso-directo'));
    const inputQty = screen.getByTestId('b2b-input-qty') as HTMLInputElement;
    fireEvent.change(inputQty, { target: { value: '39' } });
    expect(screen.getByTestId('b2b-btn-confirm-add-item')).toBeDisabled();

    fireEvent.change(inputQty, { target: { value: '2.5' } });
    fireEvent.click(screen.getByTestId('b2b-btn-confirm-add-item'));
    expect(onAddItem).toHaveBeenCalledWith(
      expect.objectContaining({
        sku: 'TRU-CW-01',
        modalidadVenta: 'PESO_DIRECTO',
        cantidadSolicitada: 2.5,
        pesoEstimado: 2.5,
        precioPactado: 21000,
      })
    );

    // Abrir Empanadas (unidadMedida === 'und') -> autoselecciona UNIDADES_FIJAS
    fireEvent.click(screen.getByTestId('b2b-product-card-EMP-UND-01'));
    fireEvent.change(screen.getByTestId('b2b-input-qty'), { target: { value: '4' } });
    fireEvent.click(screen.getByTestId('b2b-btn-confirm-add-item'));
    expect(onAddItem).toHaveBeenCalledWith(
      expect.objectContaining({
        sku: 'EMP-UND-01',
        modalidadVenta: 'UNIDADES_FIJAS',
        cantidadSolicitada: 4,
        precioPactado: 16000,
      })
    );
  });

  it('TASK-067-21 & 37: B2BCartSummaryStep calcula COP enteros por modalidad, distingue und vs kg, sin $$ y con tabular-nums', () => {
    const clienteSinCupo: Cliente = {
      id: 'cli-low-cupo',
      nombre: 'Cliente Cupo Bajo',
      identificacion: '900333444',
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      direccion: 'Calle 5',
      telefono: '300',
      email: 'c@d.co',
      ciudad: 'Bogotá',
      tipoPrecio: 'RESTAURANTE',
      cupoCredito: 100000,
      cupoCreditoUsado: 90000, // disponible 10.000
      activo: true,
    };

    const { container } = render(
      React.createElement(B2BCartSummaryStep, {
        selectedCliente: clienteSinCupo,
        cartItems: [
          {
            productoId: 'p1',
            sku: 'TRU-01',
            nombre: 'Trucha Entera',
            modalidadVenta: 'CATCH_WEIGHT_PIEZAS',
            cantidadSolicitada: 5,
            pesoEstimado: 2.375,
            precioPactado: 24000,
          },
          {
            productoId: 'p2',
            sku: 'EMP-01',
            nombre: 'Empanada Camarón',
            modalidadVenta: 'UNIDADES_FIJAS',
            cantidadSolicitada: 3,
            precioPactado: 18000,
          },
        ],
        formaPago: 'CREDITO',
        fechaEntrega: '2026-12-01',
        onChangeFechaEntrega: vi.fn(),
        jornada: 'MANANA',
        onChangeJornada: vi.fn(),
        observaciones: '',
        onChangeObservaciones: vi.fn(),
        onRemoveItem: vi.fn(),
        onBack: vi.fn(),
        onConfirmOrder: vi.fn(),
      })
    );

    expect(screen.getByText('3 und')).toBeInTheDocument();
    expect(screen.getByText(/\/ und/)).toBeInTheDocument();
    expect(screen.getByText(/~ 2\.375 kg nominales/)).toBeInTheDocument();
    // Sin doble signo $$ en alerta de cupo
    expect(container.textContent).not.toMatch(/\$\$/);
    expect(container.innerHTML).toContain('tabular-nums');
  });

  it('TASK-067-25: B2BExternalSalesView recalcula precios del carrito al cambiar de cliente POS -> MAYORISTA', () => {
    useClientStore.setState({ lastClientPrices: {} });
    const cliPos: Cliente = {
      id: 'cli-pos',
      nombre: 'Cliente Detal',
      identificacion: '1001',
      tipoIdentificacion: 'CC',
      tipoPersona: 'NATURAL',
      direccion: 'Calle 1',
      ciudad: 'Bogotá',
      telefono: '300',
      email: 'pos@a.co',
      tipoPrecio: 'POS',
      cupoCredito: 5000000,
      activo: true,
    };
    const cliMay: Cliente = {
      id: 'cli-may',
      nombre: 'Cliente Mayorista',
      identificacion: '9002',
      tipoIdentificacion: 'NIT',
      tipoPersona: 'JURIDICA',
      direccion: 'Calle 2',
      ciudad: 'Bogotá',
      telefono: '301',
      email: 'may@a.co',
      tipoPrecio: 'MAYORISTA',
      cupoCredito: 10000000,
      activo: true,
    };
    const prod: any = {
      id: 'p-recalc',
      sku: 'REC-01',
      nombre: 'Pargo Recálculo',
      categoria: 'PESCADOS',
      unidadMedida: 'kg',
      precio_compra: 15000,
      buffer_seguridad: 5,
      precio_venta_pos: 30000,
      precio_venta_restaurante: 28000,
      precio_venta_mayorista: 22000,
      activo: true,
    };

    render(
      React.createElement(B2BExternalSalesView, {
        initialClientes: [cliPos, cliMay],
        initialProducts: [prod],
        initialStock: { 'Bodega Principal': { 'REC-01': 100 } },
      })
    );

    // Paso 1: Elegir cliente POS y agregar producto (5 piezas * 0.475 kg = 2.375 kg * 30.000 = 71.250)
    fireEvent.click(screen.getByTestId('b2b-client-card-cli-pos'));
    fireEvent.click(screen.getByTestId('b2b-btn-continue-step1'));
    fireEvent.click(screen.getByTestId('b2b-product-card-REC-01'));
    fireEvent.click(screen.getByTestId('b2b-btn-confirm-add-item'));
    expect(screen.getByTestId('b2b-sticky-footer').textContent).toMatch(/71\.250/);

    // Regresar al Paso 1 y cambiar cliente a MAYORISTA (2.375 kg * 22.000 = 52.250)
    fireEvent.click(screen.getByTestId('b2b-stepper-step-1'));
    fireEvent.click(screen.getByText('Cambiar'));
    fireEvent.click(screen.getByTestId('b2b-client-card-cli-may'));
    fireEvent.click(screen.getByTestId('b2b-btn-continue-step1'));
    expect(screen.getByTestId('b2b-sticky-footer').textContent).toMatch(/52\.250/);
  });
});
