// src/tests/tenantIsolationB2B.test.ts
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import * as localDb from '../services/localDb';
import { prefacturaService } from '../services/prefacturaService';
import { b2bQuotationService } from '../services/b2bQuotationService';
import { b2bCustomerPortalService } from '../services/b2bCustomerPortalService';
import { ferreteriaJosaseService } from '../services/ferreteriaJosaseService';
import { fastItemSearchEngine } from '../services/fastItemSearchEngine';
import { useAuthStore } from '../store/useAuthStore';
import { useInventoryStore } from '../store/useInventoryStore';
import { useClientStore } from '../store/useClientStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { useAppStore } from '../store/useAppStore';
import { B2BQuotationView } from '../views/quotations/B2BQuotationView';
import { ConvertToPosModal } from '../views/quotations/ConvertToPosModal';
import { PricingView } from '../views/PricingView';
import { B2BExternalSalesView } from '../views/b2b/B2BExternalSalesView';
import { B2BClientSelectorStep } from '../views/b2b/components/B2BClientSelectorStep';
import { B2BProductCatalogStep } from '../views/b2b/components/B2BProductCatalogStep';
import type { B2BQuotation } from '../types/b2bQuotation.types';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn().mockResolvedValue({ isConfirmed: true }),
    showLoading: vi.fn(),
    close: vi.fn(),
  },
}));

const SEAFOOD_TENANT = {
  id: 'tenant-01',
  razonSocial: 'La Pezcadería S.A.S.',
  nit: '901.246.730',
  ciudad: 'Bucaramanga',
  telefono: '3100000001',
  rubro: 'PESCADERIA',
  activo: true,
  createdAt: '2026-01-01T00:00:00Z',
};

const SEAFOOD_TENANT_2 = {
  id: 'tenant-seafood-2',
  razonSocial: 'Pescadería Costeña del Caribe S.A.S.',
  nit: '901.555.444-1',
  ciudad: 'Cartagena',
  telefono: '3100000002',
  rubro: 'PESCADERIA',
  activo: true,
  createdAt: '2026-01-01T00:00:00Z',
};

const HARDWARE_TENANT = {
  id: 'tenant-03',
  razonSocial: 'Ferretería Josase S.A.S.',
  nit: '901.954.321-8',
  ciudad: 'Bucaramanga',
  telefono: '3100000003',
  rubro: 'FERRETERIA',
  activo: true,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('M3 Aislamiento Multi-Tenant B2B (TASK-067-13..17, 33..35)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    b2bQuotationService.limpiarEstadoPruebas();
    prefacturaService.limpiarEstadoPruebas();
    useAppStore.setState({ userRole: 'admin' });
    useAuthStore.setState({
      activeTenant: SEAFOOD_TENANT,
      currentUser: {
        id: 'usr-admin',
        email: 'admin@pezcaderia.com',
        nombre: 'Admin Pezcadería',
        authProvider: 'mock',
        rol: 'admin',
        tenantId: 'tenant-01',
      },
      status: 'authenticated',
    });
    useClientStore.setState({ clientes: [], lastClientPrices: {} });
    useInventoryStore.setState({
      products: [],
      productsCatalog: [],
      productPricings: [],
      stock: {},
      stockReserved: {},
    });
    useWarehouseStore.setState({ bodegas: [] });
  });

  it('TASK-067-34: localDb opt-in tenant helpers aislan claves sin alterar load/save globales', () => {
    // Global load/save intactos (compatibilidad SPEC-066)
    localDb.save('clientes', [{ id: 'global-1', nombre: 'Global' }]);
    expect(localDb.load<any[]>('clientes', [])).toHaveLength(1);

    // Tenant helpers aislados
    expect(localDb.getTenantDbKey('b2b_orders', 'tenant-01')).toBe('pezcaderia_b2b_orders::tenant-01');
    localDb.saveForTenant('clientes', 'tenant-03', [
      { id: 'cli-josase-1', tenantId: 'tenant-03', nombre: 'Ferretería Obra', tipoPrecio: 'MAYORISTA' },
    ]);
    localDb.saveForTenant('clientes', 'tenant-01', [
      { id: 'cli-mar-1', tenantId: 'tenant-01', nombre: 'Restaurante Mar Azul', tipoPrecio: 'RESTAURANTE' },
    ]);

    expect(localDb.loadForTenant<any[]>('clientes', 'tenant-01', []).map((c) => c.id)).toEqual(['cli-mar-1']);
    expect(localDb.loadForTenant<any[]>('clientes', 'tenant-03', []).map((c) => c.id)).toEqual(['cli-josase-1']);

    localDb.removeForTenant('clientes', 'tenant-03');
    expect(localDb.loadForTenant<any[]>('clientes', 'tenant-03', [])).toEqual([]);
    expect(localDb.loadForTenant<any[]>('clientes', 'tenant-01', [])).toHaveLength(1);
  });

  it('TASK-067-34: b2bCustomerPortalService no filtra clientes Josase bajo tenant-01', () => {
    localDb.save('clientes', [
      { id: 'cli-josase-99', tenantId: 'tenant-03', nombre: 'Constructora Josase', metadata: { rubro: 'FERRETERIA' } },
    ]);
    localDb.saveForTenant('clientes', 'tenant-03', [
      { id: 'cli-josase-100', tenantId: 'tenant-03', nombre: 'Ferretería El Martillo' },
    ]);

    const clientesHoreca = b2bCustomerPortalService.obtenerClientesHoreca('tenant-01');
    const nombres = clientesHoreca.map((c) => c.razonSocial.toLowerCase());
    expect(nombres.some((n) => n.includes('josase') || n.includes('martillo'))).toBe(false);
    expect(clientesHoreca.some((c) => c.id === 'cli-restaurante-mar')).toBe(true);
  });

  it('TASK-067-15: prefacturaService.asegurarPreventasSemillaDemo aisla semillas por vertical', () => {
    prefacturaService.asegurarPreventasSemillaDemo('tenant-01');
    const seafoodSeeds = prefacturaService.obtenerPrefacturasPorTenant('tenant-01');
    expect(seafoodSeeds).toHaveLength(3);
    const serializedSeafood = JSON.stringify(seafoodSeeds).toUpperCase();
    expect(serializedSeafood).not.toContain('PARARRAYO');
    expect(serializedSeafood).not.toContain('CEMENTO GRIS ARGOS');
    expect(serializedSeafood).not.toContain('TUBO SANITARIO PVC');
    expect(serializedSeafood).toContain('PES-ENT-001');
    expect(serializedSeafood).toContain('FIL-LIM-002');
    expect(serializedSeafood).toContain('CAM-TIG-003');

    prefacturaService.asegurarPreventasSemillaDemo('tenant-03');
    const hardwareSeeds = prefacturaService.obtenerPrefacturasPorTenant('tenant-03');
    expect(JSON.stringify(hardwareSeeds).toUpperCase()).toContain('PARARRAYO');
  });

  it('TASK-067-16: switchTenant de tenant-03 a tenant-seafood-2 restaura stores pesqueros y limpia stockReserved', async () => {
    // Cargar Ferretería Josase en tenant-03
    useAuthStore.getState().switchTenant(HARDWARE_TENANT, { syncStores: true });
    await ferreteriaJosaseService.applyToStores();
    useInventoryStore.setState({
      stockReserved: { 'Bodega Principal': { '0000': 5 } },
    });
    expect(useInventoryStore.getState().products.length).toBe(5351);

    // Conmutar a un segundo tenant pesquero (NO tenant-01)
    useAuthStore.getState().switchTenant(SEAFOOD_TENANT_2, { syncStores: true });
    await waitFor(
      () => {
        const inv = useInventoryStore.getState();
        expect(inv.products.length).toBeLessThan(100);
        expect(inv.products.some((p) => p.sku === 'PES-ENT-001')).toBe(true);
        expect(inv.stockReserved).toEqual({});
        expect(inv.stock['Bodega Principal']?.['0000']).toBeUndefined();
      },
      { timeout: 10000 }
    );

    const clients = useClientStore.getState().clientes;
    expect(clients.every((c) => !c.id.startsWith('cli-josase-'))).toBe(true);
    const hwResults = await fastItemSearchEngine.search('pararrayo', { limit: 5 });
    expect(hwResults).toHaveLength(0);
  }, 25000);

  it('TASK-067-13 & 33: B2BQuotationView bajo tenant-01 no muestra datos ni copy de ferretería', async () => {
    render(React.createElement(B2BQuotationView));

    await waitFor(() => {
      expect(screen.getByText(/Mesa de Cotizaciones B2B/i)).toBeInTheDocument();
    });

    // No debe autogenerar cotización demo de ferretería
    expect(screen.queryByText(/cli-ferreteria-el-martillo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/HERR-TALADRO-750W/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ABRA-DISCO-45/i)).not.toBeInTheDocument();

    // Abrir modal de nueva cotización
    fireEvent.click(screen.getByText(/Nueva Cotización/i));

    expect(screen.queryByText(/Contratista de Obra/i)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(/cli-constructora-oriente/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/entrega en obra/i)).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(/entrega en cava \/ cuarto frío/i)).toBeInTheDocument();
    expect(screen.getByText(/Restaurante \/ HORECA/i)).toBeInTheDocument();
  });

  it('TASK-067-14: ConvertToPosModal usa bodegas reales del tenant y omite CONTRATISTA en seafood', () => {
    useWarehouseStore.setState({
      bodegas: [
        { id: 'bod-cf-1', nombre: 'Cuarto Frío Principal', activa: true },
        { id: 'bod-cf-2', nombre: 'Cava Congelados -18°C', activa: true },
      ],
    });

    const mockCot: B2BQuotation = {
      id: 'cot-sea-1',
      tenantId: 'tenant-01',
      codigoCotizacion: 'COT-2026-00099',
      clienteId: 'c-1',
      asesorUsuarioId: 'usr-1',
      estado: 'APROBADA',
      items: [
        {
          id: 'it-1',
          productoSku: 'PES-ENT-001',
          nombre: 'Pargo Rojo Entero',
          cantidad: 5,
          precioUnitarioPactado: 32000,
          tarifaAplicada: 'MAYORISTA',
          descuentoPct: 0,
          subtotalItem: 160000,
        },
      ],
      subtotal: 160000,
      totalDescuentos: 0,
      totalImpuestos: 0,
      totalGeneral: 160000,
      diasVigencia: 15,
      fechaEmision: new Date().toISOString(),
      fechaVencimiento: new Date(Date.now() + 86400000 * 15).toISOString(),
    };

    render(
      React.createElement(ConvertToPosModal, {
        isOpen: true,
        onClose: vi.fn(),
        cotizacion: mockCot,
        onSuccess: vi.fn(),
      })
    );

    expect(screen.getByText('Cuarto Frío Principal')).toBeInTheDocument();
    expect(screen.getByText('Cava Congelados -18°C')).toBeInTheDocument();
    expect(screen.queryByText(/Bodega Central Ferretería/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Patio de Materiales Pesados/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Almacén Auxiliar de Tornillería/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/CONTRATISTA/i)).not.toBeInTheDocument();
    expect(screen.getByText(/HORECA RESTAURANTE/i)).toBeInTheDocument();
  });

  it('TASK-067-35: PricingView pestaña Mesa B2B POS respeta aislamiento de tenant sin generar demo ferretería', async () => {
    render(React.createElement(PricingView));
    fireEvent.click(screen.getByText(/Mesa B2B POS \(SPEC-040\)/i));

    await waitFor(() => {
      expect(screen.getByText(/Mesa de Cotizaciones B2B/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/cli-ferreteria-el-martillo/i)).not.toBeInTheDocument();
  });

  it('TASK-067-17: B2BExternalSalesView, B2BClientSelectorStep y B2BProductCatalogStep filtran por tenant/vertical', () => {
    const mixedClients: any[] = [
      {
        id: 'cli-sea-1',
        tenantId: 'tenant-01',
        nombre: 'Restaurante Mar Dorado',
        identificacion: '900111222',
        tipoIdentificacion: 'NIT',
        tipoPersona: 'JURIDICA',
        direccion: 'Calle 1',
        telefono: '300',
        email: 'a@b.co',
        ciudad: 'Bogotá',
        tipoPrecio: 'RESTAURANTE',
        cupoCredito: 5000000,
        activo: true,
      },
      {
        id: 'cli-josase-1',
        tenantId: 'tenant-03',
        nombre: 'Constructora Ferretera Josase',
        identificacion: '800999888',
        tipoIdentificacion: 'NIT',
        tipoPersona: 'JURIDICA',
        direccion: 'Calle 2',
        telefono: '301',
        email: 'c@d.co',
        ciudad: 'Bucaramanga',
        tipoPrecio: 'MAYORISTA',
        cupoCredito: 5000000,
        activo: true,
        metadata: { rubro: 'FERRETERIA' },
      },
    ];

    const mixedProducts: any[] = [
      {
        id: 'prod-sea-1',
        sku: 'PES-ENT-001',
        nombre: 'Pargo Rojo Entero',
        categoria: 'PESCADOS',
        unidadMedida: 'kg',
        precio_compra: 18000,
        buffer_seguridad: 5,
        precio_venta_pos: 30000,
        precio_venta_restaurante: 28000,
        precio_venta_mayorista: 25000,
        activo: true,
      },
      {
        id: 'prod-josase-0001',
        tenantId: 'tenant-03',
        sku: 'HERR-0001',
        nombre: 'PARARRAYO VARILLA COBRE',
        categoria: 'Eléctricos',
        unidadMedida: 'und',
        precio_compra: 20000,
        buffer_seguridad: 5,
        precio_venta_pos: 45000,
        precio_venta_restaurante: 45000,
        precio_venta_mayorista: 40000,
        activo: true,
        metadata: { rubro: 'FERRETERIA', fuente: 'Siigo_Josase' },
      },
    ];

    // 1. B2BClientSelectorStep bajo tenant-01
    const { unmount: unmountClients } = render(
      React.createElement(B2BClientSelectorStep, {
        selectedCliente: null,
        onSelectCliente: vi.fn(),
        formaPago: 'CREDITO',
        onChangeFormaPago: vi.fn(),
        onNext: vi.fn(),
        clientesList: mixedClients,
      })
    );
    expect(screen.getByText('Restaurante Mar Dorado')).toBeInTheDocument();
    expect(screen.queryByText('Constructora Ferretera Josase')).not.toBeInTheDocument();
    unmountClients();

    // 2. B2BProductCatalogStep bajo tenant-01
    const { unmount: unmountCatalog } = render(
      React.createElement(B2BProductCatalogStep, {
        selectedCliente: mixedClients[0],
        cartItems: [],
        onAddItem: vi.fn(),
        onRemoveItem: vi.fn(),
        onNext: vi.fn(),
        onBack: vi.fn(),
        productsList: mixedProducts,
        stockMap: { 'Bodega Principal': { 'PES-ENT-001': 20, 'HERR-0001': 50 } },
      })
    );
    expect(screen.getByText('Pargo Rojo Entero')).toBeInTheDocument();
    expect(screen.queryByText('PARARRAYO VARILLA COBRE')).not.toBeInTheDocument();
    unmountCatalog();

    // 3. B2BExternalSalesView bajo tenant-03 (hardware) muestra hardware y oculta seafood de otros tenants
    useAuthStore.setState({ activeTenant: HARDWARE_TENANT });
    render(
      React.createElement(B2BExternalSalesView, {
        initialClientes: mixedClients,
        initialProducts: mixedProducts,
      })
    );
    expect(screen.getByText('Constructora Ferretera Josase')).toBeInTheDocument();
    expect(screen.queryByText('Restaurante Mar Dorado')).not.toBeInTheDocument();
  });
});
