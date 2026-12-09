export interface QueryFilter {
  field: string;
  operator: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'like' | 'is';
  value: unknown;
}

export interface QueryOptions {
  filters?: QueryFilter[];
  orderBy?: { field: string; direction?: 'asc' | 'desc' };
  limit?: number;
  offset?: number;
}

export interface IDataService {
  mode: 'local' | 'supabase' | 'dual';

  getAll<T>(table: string): Promise<T[]>;
  getById<T>(table: string, id: string): Promise<T | null>;
  create<T>(table: string, data: Partial<T>): Promise<T>;
  update<T>(table: string, id: string, data: Partial<T>): Promise<T>;
  softDelete(table: string, id: string): Promise<void>;
  hardDelete(table: string, id: string): Promise<void>;
  query<T>(table: string, options: QueryOptions): Promise<T[]>;

  // Sync
  getDbMode(): Promise<'local' | 'supabase' | 'dual'>;
  setDbMode(mode: 'local' | 'supabase' | 'dual'): Promise<void>;
}

export type TablasSchemaNuevo =
  | 'productos_catalogo'
  | 'productos_precios'
  | 'inventario_movimientos'
  | 'cartera_facturas'
  | 'cartera_pagos'
  | 'ordenes_compra'
  | 'ordenes_compra_items'
  | 'cotizaciones'
  | 'cotizaciones_items'
  | 'turnos_caja'
  | 'movimientos_caja'
  | 'detalles_arqueo'
  | 'traslados_dinero';

export type SaleLifecycleOrigin =
  | 'POS_DIRECTO'
  | 'POS_B2B_INLINE'
  | 'CAJA_KANBAN'
  | 'SUPERMARKET_TERMINAL'
  | 'DIRECT_CHECKOUT'
  | 'MOSTRADOR'
  | 'B2B_ORDER';

export type SaleLifecyclePaymentMethod =
  | 'EFECTIVO'
  | 'DATAFONO'
  | 'TARJETA'
  | 'TRANSFERENCIA'
  | 'NEQUI'
  | 'DAVIPLATA'
  | 'QR_BANCOLOMBIA'
  | 'CREDITO';

export interface SaleLifecycleLineItem {
  productoId: string;
  sku: string;
  nombre: string;
  cantidad: number;
  precioLista: number;
  descuentoPct?: number;
  precioFinal: number;
  subtotal: number;
  costoUnitario?: number;
  unidad?: 'KG' | 'UNIDAD' | 'kg' | 'und' | 'lb' | 'gr';
  loteId?: string;
  esPesoManual?: boolean;
  notaItem?: string;
}

export interface SaleLifecyclePaymentLine {
  metodoPago: SaleLifecyclePaymentMethod;
  monto: number;
  referenciaComprobante?: string;
}

export interface ConfirmarVentaUnificadaInput {
  idempotencyKey: string;
  tenantId: string;
  origen: SaleLifecycleOrigin;
  bodegaId?: string;
  bodegaNombre?: string;
  cajaId?: string;
  turnoId?: string;
  terminalId?: string;
  vendedorId: string;
  vendedorNombre?: string;
  cajeroId?: string;
  cajeroNombre?: string;
  clienteId?: string | null;
  clienteNombre?: string;
  clienteIdentificacion?: string;
  prefacturaId?: string;
  draftId?: string;
  cotizacionId?: string;
  items: SaleLifecycleLineItem[];
  subtotal: number;
  descuentoTotal: number;
  totalFinal: number;
  pagos: SaleLifecyclePaymentLine[];
  efectivoRecibido?: number;
  plazoDias?: number;
  fechaVencimiento?: string;
  observaciones?: string;
  requiereFacturaElectronica?: boolean;
  isMockMode?: boolean;
}

export interface ConfirmarVentaUnificadaResult {
  ok: boolean;
  ventaId?: string;
  consecutivoFactura?: string;
  facturaCarteraId?: string;
  prefacturaId?: string;
  turnoId?: string;
  cambioEntregado: number;
  stockDescontado: boolean;
  kardexRegistrado: boolean;
  contabilidadRegistrada: boolean;
  carteraRegistrada: boolean;
  cajaRegistrada: boolean;
  error?: string;
  codigoError?:
    | 'TENANT_INVALIDO'
    | 'CAJA_SIN_TURNO'
    | 'STOCK_INSUFICIENTE'
    | 'PAGO_INSUFICIENTE'
    | 'DUPLICADO_IDEMPOTENTE'
    | 'ERROR_PERSISTENCIA';
}

export interface DescontarStockB2BInput {
  idempotencyKey: string;
  tenantId: string;
  pedidoId: string;
  numeroPedido?: string;
  bodegaId?: string;
  bodegaNombre?: string;
  actorId: string;
  actorNombre?: string;
  items: Array<{
    productoId: string;
    sku: string;
    nombre: string;
    cantidad: number;
    costoUnitario?: number;
    loteId?: string;
  }>;
  observaciones?: string;
  isMockMode?: boolean;
}

export interface DescontarStockB2BResult {
  ok: boolean;
  pedidoId: string;
  stockDescontado: boolean;
  kardexRegistrado: boolean;
  movimientosIds: string[];
  error?: string;
}

export interface ISaleLifecycleService {
  confirmarVentaUnificada(
    input: ConfirmarVentaUnificadaInput
  ): Promise<ConfirmarVentaUnificadaResult>;
  descontarStockB2B(
    input: DescontarStockB2BInput
  ): Promise<DescontarStockB2BResult>;
}
