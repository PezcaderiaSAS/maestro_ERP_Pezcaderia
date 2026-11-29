/**
 * src/tests/e2e/spec066/fixtures/spec066TestFixtures.ts
 * Standard Seed Data & Test Fixtures for SPEC-066 E2E Testing Suite.
 * Covers: Tenants, Products (normal, $0, weighable, hardware differentiators), Clients, Comandas.
 */

import type { Prefactura, ItemPrefactura } from '../../../../types/prefactura.types';
import type { TenantData, RoleRbac } from '../../../../types/auth.types';
import type { Producto } from '../../../../types/inventory.types';

// ============================================================================
// 1. STANDARD TENANTS
// ============================================================================

export interface MockTenantRecord extends TenantData {
  rubro: 'PESCADERIA' | 'FERRETERIA' | 'GENERAL';
  nombre: string;
}

export const MOCK_SEAFOOD_TENANT: MockTenantRecord = {
  id: 'tenant-01',
  nombre: 'La Pezcaderia SAS',
  razonSocial: 'La Pezcadería S.A.S.',
  nit: '901.246.730',
  rubro: 'PESCADERIA',
  ciudad: 'Bucaramanga',
  telefono: '+57 310 123 4567',
  activo: true,
  createdAt: '2026-10-01T08:00:00Z',
};

export const MOCK_HARDWARE_TENANT: MockTenantRecord = {
  id: 'tenant-03',
  nombre: 'Ferretería Josase',
  razonSocial: 'Ferretería Josase S.A.S.',
  nit: '901.954.321-8',
  rubro: 'FERRETERIA',
  ciudad: 'Bucaramanga',
  telefono: '+57 316 469 6581',
  activo: true,
  createdAt: '2026-10-28T07:00:00Z',
};

export const MOCK_GENERAL_TENANT: MockTenantRecord = {
  id: 'tenant-fallback',
  nombre: 'Comercio General',
  razonSocial: 'Comercio General S.A.S.',
  nit: '900.111.222-3',
  rubro: 'GENERAL',
  ciudad: 'Bogotá',
  telefono: '+57 300 111 2233',
  activo: true,
  createdAt: '2026-10-15T09:00:00Z',
};

// ============================================================================
// 2. STANDARD PRODUCTS
// ============================================================================

export interface TestPOSProduct extends Producto {
  categoria: string;
  precio_venta_pos: number;
  precio_compra: number;
  buffer_seguridad: number;
  unidad: string;
  metadata?: Record<string, any>;
}

// 2.1 Normal Priced Seafood Items
export const MOCK_PRODUCT_ROBALO: TestPOSProduct = {
  id: 'prod-001',
  sku: 'SKU-PEZ-001',
  nombre: 'Filete de Robalo Premium 500g',
  categoria: 'PESCADOS',
  categoriaId: 'cat-pescados',
  unidadMedida: 'KG',
  unidad: 'KG',
  precioCompra: 18000,
  precio_compra: 18000,
  precioVentaPOS: 28000,
  precio_venta_pos: 28000,
  precioVentaRestaurante: 26000,
  precioVentaMayorista: 24000,
  codigoBarras: '770123456001',
  imagenUrl: null,
  bufferSeguridad: 5,
  buffer_seguridad: 5,
  activo: true,
};

export const MOCK_PRODUCT_CAMARON: TestPOSProduct = {
  id: 'prod-002',
  sku: 'SKU-PEZ-002',
  nombre: 'Camarón Tití Limpio 1kg',
  categoria: 'MARISCOS',
  categoriaId: 'cat-mariscos',
  unidadMedida: 'KG',
  unidad: 'KG',
  precioCompra: 22000,
  precio_compra: 22000,
  precioVentaPOS: 35000,
  precio_venta_pos: 35000,
  precioVentaRestaurante: 32000,
  precioVentaMayorista: 30000,
  codigoBarras: '770123456002',
  imagenUrl: null,
  bufferSeguridad: 8,
  buffer_seguridad: 8,
  activo: true,
};

// 2.2 Zero-Priced & Boundary Items ($0 and negative)
export const MOCK_PRODUCT_ZERO_PRICE: TestPOSProduct = {
  id: 'prod-zero-01',
  sku: 'SKU-ZERO-001',
  nombre: 'Muestra Promocional Filete Merluza',
  categoria: 'MUESTRAS',
  categoriaId: 'cat-muestras',
  unidadMedida: 'UNIDAD',
  unidad: 'UNIDAD',
  precioCompra: 0,
  precio_compra: 0,
  precioVentaPOS: 0,
  precio_venta_pos: 0,
  precioVentaRestaurante: 0,
  precioVentaMayorista: 0,
  codigoBarras: '770123456000',
  imagenUrl: null,
  bufferSeguridad: 0,
  buffer_seguridad: 0,
  activo: true,
};

export const MOCK_PRODUCT_NEGATIVE_PRICE: TestPOSProduct = {
  id: 'prod-neg-01',
  sku: 'SKU-NEG-001',
  nombre: 'Item Corrupto Negativo',
  categoria: 'DEFECTOS',
  categoriaId: 'cat-defectos',
  unidadMedida: 'UNIDAD',
  unidad: 'UNIDAD',
  precioCompra: 0,
  precio_compra: 0,
  precioVentaPOS: -5000,
  precio_venta_pos: -5000,
  precioVentaRestaurante: -5000,
  precioVentaMayorista: -5000,
  codigoBarras: '770123456999',
  imagenUrl: null,
  bufferSeguridad: 0,
  buffer_seguridad: 0,
  activo: true,
};

// 2.3 Weighable Items with Scale Metadata
export const MOCK_WEIGHABLE_CORVINA: TestPOSProduct = {
  id: 'prod-w-001',
  sku: 'SKU-PES-001',
  nombre: 'Corvina Entera Fresca del Caribe',
  categoria: 'PESCADOS',
  categoriaId: 'cat-pescados',
  unidadMedida: 'KG',
  unidad: 'KG',
  precioCompra: 14000,
  precio_compra: 14000,
  precioVentaPOS: 22000,
  precio_venta_pos: 22000,
  precioVentaRestaurante: 20000,
  precioVentaMayorista: 19000,
  codigoBarras: '770123456101',
  imagenUrl: null,
  bufferSeguridad: 10,
  buffer_seguridad: 10,
  activo: true,
};

export const MOCK_WEIGHABLE_SALMON: TestPOSProduct = {
  id: 'prod-w-002',
  sku: 'SKU-PES-002',
  nombre: 'Salmón Chileno Premium Extra',
  categoria: 'PESCADOS',
  categoriaId: 'cat-pescados',
  unidadMedida: 'KG',
  unidad: 'KG',
  precioCompra: 32000,
  precio_compra: 32000,
  precioVentaPOS: 46000,
  precio_venta_pos: 46000,
  precioVentaRestaurante: 43000,
  precioVentaMayorista: 40000,
  codigoBarras: '770123456102',
  imagenUrl: null,
  bufferSeguridad: 6,
  buffer_seguridad: 6,
  activo: true,
};

// 2.4 Hardware Items with 30mm/70mm Differentiators
export const MOCK_HARDWARE_YALE_30MM: TestPOSProduct = {
  id: 'prod-hw-001',
  sku: 'SKU-YALE-30D',
  nombre: 'Candado Yale 30mm Derecha Latonado Seguridad',
  categoria: 'CERRAJERIA',
  categoriaId: 'cat-cerrajeria',
  unidadMedida: 'UNIDAD',
  unidad: 'UNIDAD',
  precioCompra: 20000,
  precio_compra: 20000,
  precioVentaPOS: 32000,
  precio_venta_pos: 32000,
  precioVentaRestaurante: 32000,
  precioVentaMayorista: 29000,
  codigoBarras: '770987654001',
  imagenUrl: null,
  bufferSeguridad: 12,
  buffer_seguridad: 12,
  activo: true,
};

export const MOCK_HARDWARE_YALE_70MM: TestPOSProduct = {
  id: 'prod-hw-002',
  sku: 'SKU-YALE-70I',
  nombre: 'Candado Yale 70mm Izquierda Latonado Seguridad',
  categoria: 'CERRAJERIA',
  categoriaId: 'cat-cerrajeria',
  unidadMedida: 'UNIDAD',
  unidad: 'UNIDAD',
  precioCompra: 45000,
  precio_compra: 45000,
  precioVentaPOS: 68000,
  precio_venta_pos: 68000,
  precioVentaRestaurante: 68000,
  precioVentaMayorista: 62000,
  codigoBarras: '770987654002',
  imagenUrl: null,
  bufferSeguridad: 8,
  buffer_seguridad: 8,
  activo: true,
};

export const MOCK_HARDWARE_CERRADURA_30MM: TestPOSProduct = {
  id: 'prod-hw-003',
  sku: 'SKU-CER-30D',
  nombre: 'Cerradura Yale 30mm Cilindro Latonado',
  categoria: 'CERRAJERIA',
  categoriaId: 'cat-cerrajeria',
  unidadMedida: 'UNIDAD',
  unidad: 'UNIDAD',
  precioCompra: 50000,
  precio_compra: 50000,
  precioVentaPOS: 75000,
  precio_venta_pos: 75000,
  precioVentaRestaurante: 75000,
  precioVentaMayorista: 70000,
  codigoBarras: '770987654003',
  imagenUrl: null,
  bufferSeguridad: 5,
  buffer_seguridad: 5,
  activo: true,
};

export const MOCK_HARDWARE_CERRADURA_70MM: TestPOSProduct = {
  id: 'prod-hw-004',
  sku: 'SKU-CER-70I',
  nombre: 'Cerradura Yale 70mm Cilindro Cromado',
  categoria: 'CERRAJERIA',
  categoriaId: 'cat-cerrajeria',
  unidadMedida: 'UNIDAD',
  unidad: 'UNIDAD',
  precioCompra: 62000,
  precio_compra: 62000,
  precioVentaPOS: 92000,
  precio_venta_pos: 92000,
  precioVentaRestaurante: 92000,
  precioVentaMayorista: 85000,
  codigoBarras: '770987654004',
  imagenUrl: null,
  bufferSeguridad: 4,
  buffer_seguridad: 4,
  activo: true,
};

// 2.5 Catalog Generator for Large Catalog (>500 items)
export function createMockCatalog(count: number, prefix = 'SKU-ITEM'): TestPOSProduct[] {
  return Array.from({ length: count }, (_, idx) => {
    const num = idx + 1;
    const isWeighable = idx % 5 === 0;
    const sku = `${prefix}-${String(num).padStart(5, '0')}`;
    const differentiator = idx % 2 === 0 ? '30mm Derecha' : '70mm Izquierda';
    const isZeroPriced = idx === 13; // item #14 has zero price for boundary tests

    return {
      id: `prod-gen-${num}`,
      sku,
      nombre: `Artículo Ferretero Especial #${num} ${differentiator}`,
      categoria: idx % 3 === 0 ? 'CERRAJERIA' : idx % 3 === 1 ? 'HERRAMIENTAS' : 'ELECTRICOS',
      categoriaId: `cat-${idx % 3}`,
      unidadMedida: isWeighable ? 'KG' : 'UNIDAD',
      unidad: isWeighable ? 'KG' : 'UNIDAD',
      precioCompra: isZeroPriced ? 0 : 10000 + (num * 100),
      precio_compra: isZeroPriced ? 0 : 10000 + (num * 100),
      precioVentaPOS: isZeroPriced ? 0 : 15000 + (num * 150),
      precio_venta_pos: isZeroPriced ? 0 : 15000 + (num * 150),
      precioVentaRestaurante: isZeroPriced ? 0 : 14000 + (num * 140),
      precioVentaMayorista: isZeroPriced ? 0 : 13000 + (num * 130),
      codigoBarras: `770${String(num).padStart(9, '0')}`,
      imagenUrl: null,
      bufferSeguridad: 5,
      buffer_seguridad: 5,
      activo: true,
    };
  });
}

// 2.6 Deduplication Seed (Contains duplicate consecutive SKUs)
export const MOCK_CATALOG_WITH_DUPLICATE_SKUS: TestPOSProduct[] = [
  MOCK_HARDWARE_YALE_30MM,
  { ...MOCK_HARDWARE_YALE_30MM, id: 'prod-hw-001-dup' }, // Duplicate consecutive SKU
  MOCK_HARDWARE_YALE_70MM,
  { ...MOCK_HARDWARE_YALE_70MM, id: 'prod-hw-002-dup' }, // Duplicate consecutive SKU
  MOCK_PRODUCT_ROBALO,
];

// ============================================================================
// 3. STANDARD CLIENTS
// ============================================================================

export interface MockClientRecord {
  id: string;
  nombre: string;
  razonSocial?: string;
  identificacion: string;
  digitoVerificacion?: string;
  tipoPrecio: 'POS' | 'RESTAURANTE' | 'MAYORISTA';
  cupoCredito: number;
  activo: boolean;
  telefono?: string;
  email?: string;
  ciudad?: string;
}

export const MOCK_CLIENT_CONSUMIDOR_FINAL: MockClientRecord = {
  id: 'cli-000',
  nombre: 'Consumidor Final',
  identificacion: '222222222222',
  tipoPrecio: 'POS',
  cupoCredito: 0,
  activo: true,
};

export const MOCK_CLIENT_EL_FARO: MockClientRecord = {
  id: 'cli-001',
  nombre: 'Restaurante El Faro del Puerto S.A.S.',
  razonSocial: 'Restaurante El Faro del Puerto S.A.S.',
  identificacion: '900123456',
  digitoVerificacion: '1',
  tipoPrecio: 'RESTAURANTE',
  cupoCredito: 5000000,
  activo: true,
  telefono: '3151234567',
  email: 'compras@elfarodelpuerto.com',
  ciudad: 'Bucaramanga',
};

export const MOCK_CLIENT_FERRETERIA_ORIENTE: MockClientRecord = {
  id: 'cli-002',
  nombre: 'Ferretería y Construcciones del Oriente Ltda',
  razonSocial: 'Ferretería y Construcciones del Oriente Ltda',
  identificacion: '901555666',
  digitoVerificacion: '3',
  tipoPrecio: 'MAYORISTA',
  cupoCredito: 10000000,
  activo: true,
  telefono: '3169876543',
  email: 'contacto@ferreteriaoriente.com',
  ciudad: 'Bucaramanga',
};

// ============================================================================
// 4. STANDARD COMANDAS (PREFACTURAS) WITH REALISTIC TIMESTAMPS
// ============================================================================

export function getPastIsoTimestamp(minutesAgo: number): string {
  const d = new Date(Date.now() - minutesAgo * 60 * 1000);
  return d.toISOString();
}

export const MOCK_COMANDA_RECENT_5MIN: Prefactura = {
  id: 'pref-001',
  tenantId: 'tenant-01',
  codigoPreventa: 'PRE-2026-0001',
  vendedorId: 'user-josase-01',
  vendedorNombre: 'Diego Díaz',
  terminalId: 'MOSTRADOR-01',
  clienteNombre: 'Restaurante El Faro del Puerto S.A.S.',
  clienteDocumento: '900123456',
  subtotal: 56000,
  descuentoTotal: 0,
  total: 56000,
  estado: 'PENDIENTE_COBRO',
  hardHoldActivo: false,
  items: [
    {
      productoId: 'prod-001',
      nombre: 'Filete de Robalo Premium 500g',
      cantidad: 2,
      precioLista: 28000,
      descuentoPct: 0,
      precioFinal: 28000,
      subtotal: 56000,
      sku: 'SKU-PEZ-001',
    },
  ],
  createdAt: getPastIsoTimestamp(4), // 4 minutes ago (< 10m: Normal)
  updatedAt: getPastIsoTimestamp(4),
};

export const MOCK_COMANDA_AMBER_12MIN: Prefactura = {
  id: 'pref-002',
  tenantId: 'tenant-01',
  codigoPreventa: 'PRE-2026-0002',
  vendedorId: 'user-josase-02',
  vendedorNombre: 'Luis Banquez',
  terminalId: 'MOSTRADOR-02',
  clienteNombre: 'Ferretería y Construcciones del Oriente Ltda',
  clienteDocumento: '901555666',
  subtotal: 70000,
  descuentoTotal: 0,
  total: 70000,
  estado: 'PENDIENTE_COBRO',
  hardHoldActivo: false,
  items: [
    {
      productoId: 'prod-002',
      nombre: 'Camarón Tití Limpio 1kg',
      cantidad: 2,
      precioLista: 35000,
      descuentoPct: 0,
      precioFinal: 35000,
      subtotal: 70000,
      sku: 'SKU-PEZ-002',
    },
  ],
  createdAt: getPastIsoTimestamp(12), // 12 minutes ago (> 10m: Amber)
  updatedAt: getPastIsoTimestamp(12),
};

export const MOCK_COMANDA_RED_18MIN: Prefactura = {
  id: 'pref-003',
  tenantId: 'tenant-01',
  codigoPreventa: 'PRE-2026-0003',
  vendedorId: 'user-josase-03',
  vendedorNombre: 'Santiago Pallares',
  terminalId: 'MOSTRADOR-03',
  clienteNombre: 'Consumidor Final',
  clienteDocumento: '222222222222',
  subtotal: 105000,
  descuentoTotal: 5000,
  total: 100000,
  estado: 'PENDIENTE_COBRO',
  hardHoldActivo: false,
  items: [
    {
      productoId: 'prod-002',
      nombre: 'Camarón Tití Limpio 1kg',
      cantidad: 3,
      precioLista: 35000,
      descuentoPct: 0,
      precioFinal: 35000,
      subtotal: 105000,
      sku: 'SKU-PEZ-002',
    },
  ],
  createdAt: getPastIsoTimestamp(18), // 18 minutes ago (> 15m: Red)
  updatedAt: getPastIsoTimestamp(18),
};

export const MOCK_COMANDA_EN_COBRO: Prefactura = {
  id: 'pref-004',
  tenantId: 'tenant-01',
  codigoPreventa: 'PRE-2026-0004',
  vendedorId: 'user-josase-01',
  vendedorNombre: 'Diego Díaz',
  terminalId: 'MOSTRADOR-01',
  clienteNombre: 'Restaurante El Faro del Puerto S.A.S.',
  clienteDocumento: '900123456',
  subtotal: 92000,
  descuentoTotal: 0,
  total: 92000,
  estado: 'EN_COBRO',
  hardHoldActivo: false,
  items: [
    {
      productoId: 'prod-hw-004',
      nombre: 'Cerradura Yale 70mm Cilindro Cromado',
      cantidad: 1,
      precioLista: 92000,
      descuentoPct: 0,
      precioFinal: 92000,
      subtotal: 92000,
      sku: 'SKU-CER-70I',
    },
  ],
  cajeroId: 'usr-cajero-01',
  cajeroNombre: 'Cajero Principal',
  createdAt: getPastIsoTimestamp(8),
  updatedAt: getPastIsoTimestamp(1),
};
