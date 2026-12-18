import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';
import type { IDataService, QueryOptions } from '../types/services.types';
import { isValidUuid, toCanonicalUuid, tryCanonicalUuid } from '../utils/canonicalUuid';

export interface TableAdapterConfig {
  logicalName: string;
  tableName: string;
  hasDeletedAt: boolean;
  hasLegacyId: boolean;
  orderColumn: string;
  tenantColumn: 'tenant_id' | 'empresa_id' | null;
  upsertOnConflict?: string;
  fieldToDb?: Record<string, string>;
  uuidFields?: string[];
  toDb?: (input: Record<string, any>, ctx: AdapterContext) => Record<string, any>;
  fromDb?: (row: Record<string, any>) => Record<string, any>;
}

interface AdapterContext {
  tableName: string;
  tenantUuid: string | null;
}

function pickDefined(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function mapTenantFieldToDb(
  input: Record<string, any>,
  tenantColumn: 'tenant_id' | 'empresa_id' | null,
  fallbackTenantUuid: string | null
): Record<string, any> {
  if (!tenantColumn) return {};
  const rawTenant = input[tenantColumn] ?? input.tenantId ?? input.tenant_id ?? input.empresaId ?? input.empresa_id;
  const resolved = rawTenant ? tryCanonicalUuid(String(rawTenant), 'tenant') : fallbackTenantUuid;
  return resolved ? { [tenantColumn]: resolved } : {};
}

function mapLegacyAndUuidIdToDb(
  input: Record<string, any>,
  tableName: string,
  hasLegacyId: boolean
): Record<string, any> {
  if (!input.id || typeof input.id !== 'string') return {};
  const rawId = input.id.trim();
  if (!rawId) return {};
  if (isValidUuid(rawId)) {
    return { id: rawId.toLowerCase() };
  }
  const canonicalId = toCanonicalUuid(rawId, tableName);
  return hasLegacyId ? { id: canonicalId, legacy_id: rawId } : { id: canonicalId };
}

function resolveTargetIdForQuery(id: string, adapter: TableAdapterConfig): string {
  const trimmed = (id || '').trim();
  if (!trimmed) return trimmed;
  if (isValidUuid(trimmed)) return trimmed.toLowerCase();
  return toCanonicalUuid(trimmed, adapter.tableName);
}

const ADAPTER_LIST: TableAdapterConfig[] = [
  {
    logicalName: 'productos',
    tableName: 'productos_catalogo',
    hasDeletedAt: true,
    hasLegacyId: true,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      unidadMedida: 'unidad_medida',
      ivaIncluido: 'iva_incluido',
      categoriaABC: 'categoria_abc',
      creadoEn: 'creado_en',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, true),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        sku: input.sku,
        nombre: input.nombre,
        categoria: input.categoria,
        unidad_medida: input.unidad_medida ?? input.unidadMedida,
        imagen: input.imagen,
        codigo_barras: input.codigo_barras,
        iva: input.iva,
        iva_incluido: input.iva_incluido ?? input.ivaIncluido,
        control_inventario: input.control_inventario ?? input.controlInventario,
        produccion: input.produccion,
        categoria_abc: input.categoria_abc ?? input.categoriaABC,
        activo: input.activo,
        metadata: input.metadata,
      }),
    fromDb: (row) => {
      const meta = row?.metadata && typeof row.metadata === 'object' ? row.metadata : {};
      const rawPos = row.precio_venta_pos ?? meta.precio_venta_pos;
      const rawCompra = row.precio_compra ?? meta.precio_compra;
      const rawRest = row.precio_venta_restaurante ?? meta.precio_venta_restaurante;
      const rawMay = row.precio_venta_mayorista ?? meta.precio_venta_mayorista;
      const rawBuffer = row.buffer_seguridad ?? meta.buffer_seguridad;
      return pickDefined({
        ...row,
        id: row.legacy_id || row.id,
        uuid: row.id,
        tenantId: row.tenant_id ?? row.empresa_id,
        unidadMedida: row.unidad_medida ?? row.unidadMedida,
        ivaIncluido: row.iva_incluido ?? row.ivaIncluido,
        categoriaABC: row.categoria_abc ?? row.categoriaABC,
        control_inventario: row.control_inventario ?? row.controlInventario,
        iva: row.iva !== undefined ? Number(row.iva) : undefined,
        precio_venta_pos: rawPos !== undefined ? Number(rawPos) : undefined,
        precio_compra: rawCompra !== undefined ? Number(rawCompra) : undefined,
        precio_venta_restaurante: rawRest !== undefined ? Number(rawRest) : undefined,
        precio_venta_mayorista: rawMay !== undefined ? Number(rawMay) : undefined,
        buffer_seguridad: rawBuffer !== undefined ? Number(rawBuffer) : undefined,
      });
    },
  },
  {
    logicalName: 'productos_catalogo',
    tableName: 'productos_catalogo',
    hasDeletedAt: true,
    hasLegacyId: true,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      unidadMedida: 'unidad_medida',
      ivaIncluido: 'iva_incluido',
      categoriaABC: 'categoria_abc',
      creadoEn: 'creado_en',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, true),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        sku: input.sku,
        nombre: input.nombre,
        categoria: input.categoria,
        unidad_medida: input.unidad_medida ?? input.unidadMedida,
        imagen: input.imagen,
        codigo_barras: input.codigo_barras,
        iva: input.iva,
        iva_incluido: input.iva_incluido ?? input.ivaIncluido,
        control_inventario: input.control_inventario ?? input.controlInventario,
        produccion: input.produccion,
        categoria_abc: input.categoria_abc ?? input.categoriaABC,
        activo: input.activo,
        metadata: input.metadata,
      }),
    fromDb: (row) => {
      const meta = row?.metadata && typeof row.metadata === 'object' ? row.metadata : {};
      const rawPos = row.precio_venta_pos ?? meta.precio_venta_pos;
      const rawCompra = row.precio_compra ?? meta.precio_compra;
      const rawRest = row.precio_venta_restaurante ?? meta.precio_venta_restaurante;
      const rawMay = row.precio_venta_mayorista ?? meta.precio_venta_mayorista;
      const rawBuffer = row.buffer_seguridad ?? meta.buffer_seguridad;
      return pickDefined({
        ...row,
        id: row.legacy_id || row.id,
        uuid: row.id,
        tenantId: row.tenant_id ?? row.empresa_id,
        unidadMedida: row.unidad_medida ?? row.unidadMedida,
        ivaIncluido: row.iva_incluido ?? row.ivaIncluido,
        categoriaABC: row.categoria_abc ?? row.categoriaABC,
        control_inventario: row.control_inventario ?? row.controlInventario,
        iva: row.iva !== undefined ? Number(row.iva) : undefined,
        precio_venta_pos: rawPos !== undefined ? Number(rawPos) : undefined,
        precio_compra: rawCompra !== undefined ? Number(rawCompra) : undefined,
        precio_venta_restaurante: rawRest !== undefined ? Number(rawRest) : undefined,
        precio_venta_mayorista: rawMay !== undefined ? Number(rawMay) : undefined,
        buffer_seguridad: rawBuffer !== undefined ? Number(rawBuffer) : undefined,
      });
    },
  },
  {
    logicalName: 'productos_precios',
    tableName: 'productos_precios',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'vigencia_desde',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      productoId: 'producto_id',
      vigenciaDesde: 'vigencia_desde',
      actualizadoPor: 'actualizado_por',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        producto_id: input.producto_id ?? (input.productoId ? toCanonicalUuid(String(input.productoId), 'productos_catalogo') : undefined),
        vigencia_desde: input.vigencia_desde ?? input.vigenciaDesde,
        precio_compra: input.precio_compra,
        buffer_seguridad: input.buffer_seguridad,
        precio_venta_pos: input.precio_venta_pos,
        precio_venta_restaurante: input.precio_venta_restaurante,
        precio_venta_mayorista: input.precio_venta_mayorista,
        actualizado_por: input.actualizado_por ?? input.actualizadoPor,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.tenant_id,
        productoId: row.producto_id,
        vigenciaDesde: row.vigencia_desde,
        actualizadoPor: row.actualizado_por,
      }),
  },
  {
    logicalName: 'stock',
    tableName: 'stock_bodegas',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'updated_at',
    tenantColumn: 'tenant_id',
    upsertOnConflict: 'tenant_id,bodega_id,sku',
    fieldToDb: {
      tenantId: 'tenant_id',
      bodegaId: 'bodega_id',
      productoId: 'producto_id',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        bodega_id: input.bodega_id ?? (input.bodegaId ? toCanonicalUuid(String(input.bodegaId), 'warehouse') : undefined),
        producto_id: input.producto_id ?? (input.productoId ? toCanonicalUuid(String(input.productoId), 'productos_catalogo') : undefined),
        sku: input.sku,
        cantidad: input.cantidad ?? input.quantity,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.tenant_id,
        bodegaId: row.bodega_id,
        productoId: row.producto_id,
      }),
  },
  {
    logicalName: 'stock_bodegas',
    tableName: 'stock_bodegas',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'updated_at',
    tenantColumn: 'tenant_id',
    upsertOnConflict: 'tenant_id,bodega_id,sku',
  },
  {
    logicalName: 'wms_stock',
    tableName: 'wms_stock',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'updated_at',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      warehouseId: 'warehouse_id',
      batchId: 'batch_id',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        warehouse_id: input.warehouse_id ?? (input.warehouseId ? toCanonicalUuid(String(input.warehouseId), 'warehouse') : undefined),
        batch_id: input.batch_id ?? input.batchId ?? null,
        sku: input.sku,
        quantity: input.quantity ?? input.cantidad,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.tenant_id,
        warehouseId: row.warehouse_id,
        batchId: row.batch_id,
      }),
  },
  {
    logicalName: 'ventas',
    tableName: 'pedidos',
    hasDeletedAt: false,
    hasLegacyId: true,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      numeroPedido: 'numero_orden',
      clienteId: 'cliente_id',
      bodegaId: 'bodega_id',
      vendedorId: 'vendedor_id',
      formaPago: 'forma_pago',
      metodoPago: 'forma_pago',
      totalFinal: 'total',
      idempotencyKey: 'idempotency_key',
    },
    toDb: (input, ctx) => {
      const metadataPayload = {
        ...(typeof input.metadata === 'object' && input.metadata ? input.metadata : {}),
        ...(input.items ? { items: input.items } : {}),
        ...(input.lineas ? { lineas: input.lineas } : {}),
        ...(input.clienteNombre ? { clienteNombre: input.clienteNombre } : {}),
        ...(input.clienteIdentificacion ? { clienteIdentificacion: input.clienteIdentificacion } : {}),
        ...(input.actor ? { actor: input.actor } : {}),
        ...(input.vendedorNombre ? { vendedorNombre: input.vendedorNombre } : {}),
        ...(input.cajeroId ? { cajeroId: input.cajeroId } : {}),
        ...(input.cajeroNombre ? { cajeroNombre: input.cajeroNombre } : {}),
        ...(input.cambioEntregado !== undefined ? { cambioEntregado: input.cambioEntregado } : {}),
        ...(input.montoPagadoEfectivo !== undefined ? { montoPagadoEfectivo: input.montoPagadoEfectivo } : {}),
        ...(input.montoPagadoTransferencia !== undefined ? { montoPagadoTransferencia: input.montoPagadoTransferencia } : {}),
        ...(input.montoPagadoTarjeta !== undefined ? { montoPagadoTarjeta: input.montoPagadoTarjeta } : {}),
        ...(input.montoPagadoCredito !== undefined ? { montoPagadoCredito: input.montoPagadoCredito } : {}),
        ...(input.consecutivoFiscal ? { consecutivoFiscal: input.consecutivoFiscal } : {}),
      };
      const rawFormaPago = input.forma_pago ?? input.formaPago ?? input.metodoPago;
      const formaPago = rawFormaPago === 'CREDITO' ? 'CREDITO' : rawFormaPago ? 'CONTADO' : undefined;

      return pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, true),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        numero_orden: input.numero_orden ?? input.numeroPedido ?? input.consecutivoInterno ?? input.id,
        fecha: input.fecha,
        origen: input.origen ?? 'POS',
        cliente_id: input.cliente_id ?? (input.clienteId ? toCanonicalUuid(String(input.clienteId), 'clientes') : null),
        bodega_id: input.bodega_id ?? (input.bodegaId ? toCanonicalUuid(String(input.bodegaId), 'warehouse') : null),
        vendedor_id: input.vendedor_id ?? (input.vendedorId ? toCanonicalUuid(String(input.vendedorId), 'actor') : null),
        forma_pago: formaPago,
        tipo_entrega: input.tipo_entrega ?? (input.tipoEntrega === 'EN_RUTA' ? 'EN_RUTA' : input.tipoEntrega === 'RECOGE' ? 'RECOGEN' : 'INMEDIATA'),
        fecha_entrega: input.fecha_entrega ?? input.fechaEntrega,
        jornada: input.jornada,
        estado: input.estado,
        subtotal: input.subtotal,
        descuento_global_porcentaje: input.descuento_global_porcentaje ?? input.descuentoGlobalPct,
        descuento_global_valor: input.descuento_global_valor ?? input.descuentoGlobalValor ?? input.descuento,
        total: input.total ?? input.totalFinal,
        idempotency_key: input.idempotency_key ?? (input.idempotencyKey ? tryCanonicalUuid(String(input.idempotencyKey), 'idempotency') : undefined),
        observaciones: input.observaciones,
        metadata: Object.keys(metadataPayload).length > 0 ? metadataPayload : undefined,
      });
    },
    fromDb: (row) => {
      const meta = typeof row.metadata === 'object' && row.metadata ? row.metadata : {};
      return pickDefined({
        ...meta,
        ...row,
        id: row.legacy_id || row.id,
        uuid: row.id,
        tenantId: row.tenant_id,
        numeroPedido: row.numero_orden,
        consecutivoInterno: row.numero_orden,
        clienteId: row.cliente_id,
        bodegaId: row.bodega_id,
        vendedorId: row.vendedor_id,
        formaPago: row.forma_pago,
        metodoPago: row.forma_pago,
        totalFinal: Number(row.total ?? 0),
        total: Number(row.total ?? 0),
        subtotal: Number(row.subtotal ?? 0),
        descuentoGlobalPct: Number(row.descuento_global_porcentaje ?? 0),
        descuentoGlobalValor: Number(row.descuento_global_valor ?? 0),
        idempotencyKey: row.idempotency_key,
      });
    },
  },
  {
    logicalName: 'pedidos',
    tableName: 'pedidos',
    hasDeletedAt: false,
    hasLegacyId: true,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
  },
  {
    logicalName: 'movimientos',
    tableName: 'inventario_movimientos',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      nombreProducto: 'nombre_producto',
      bodegaOrigen: 'bodega_origen_id',
      bodegaDestino: 'bodega_destino_id',
      referenciaId: 'referencia_id',
      referenciaTipo: 'referencia_tipo',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        timestamp: input.timestamp,
        tipo: input.tipo,
        sku: input.sku,
        nombre_producto: input.nombre_producto ?? input.nombreProducto ?? '',
        producto_id: input.producto_id ?? (input.productoId ? toCanonicalUuid(String(input.productoId), 'productos_catalogo') : undefined),
        bodega_origen_id: input.bodega_origen_id ?? (input.bodegaOrigen ? toCanonicalUuid(String(input.bodegaOrigen), 'warehouse') : undefined),
        bodega_destino_id: input.bodega_destino_id ?? (input.bodegaDestino ? toCanonicalUuid(String(input.bodegaDestino), 'warehouse') : undefined),
        cantidad: input.cantidad,
        lote: input.lote ?? '',
        referencia_id: input.referencia_id ?? input.referenciaId,
        referencia_tipo: input.referencia_tipo ?? input.referenciaTipo,
        actor: input.actor ?? 'sistema',
        notas: input.notas,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.tenant_id,
        nombreProducto: row.nombre_producto,
        bodegaOrigen: row.bodega_origen_id,
        bodegaDestino: row.bodega_destino_id,
        referenciaId: row.referencia_id,
        referenciaTipo: row.referencia_tipo,
        cantidad: Number(row.cantidad ?? 0),
      }),
  },
  {
    logicalName: 'inventario_movimientos',
    tableName: 'inventario_movimientos',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
  },
  {
    logicalName: 'cartera',
    tableName: 'cartera_facturas',
    hasDeletedAt: true,
    hasLegacyId: true,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      clienteId: 'cliente_id',
      clienteNombre: 'cliente_nombre',
      clienteIdentificacion: 'cliente_identificacion',
      fechaVencimiento: 'fecha_vencimiento',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, true),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        cliente_id: input.cliente_id ?? (input.clienteId ? toCanonicalUuid(String(input.clienteId), 'clientes') : undefined),
        cliente_nombre: input.cliente_nombre ?? input.clienteNombre ?? '',
        cliente_identificacion: input.cliente_identificacion ?? input.clienteIdentificacion ?? '',
        fecha: input.fecha,
        fecha_vencimiento: input.fecha_vencimiento ?? input.fechaVencimiento,
        observaciones: input.observaciones,
        total: input.total,
        saldo: input.saldo,
        pagado: input.pagado ?? 0,
        estado: input.estado,
        idempotency_key: input.idempotency_key ?? (input.idempotencyKey ? tryCanonicalUuid(String(input.idempotencyKey), 'idempotency') : undefined),
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        id: row.legacy_id || row.id,
        uuid: row.id,
        tenantId: row.tenant_id,
        clienteId: row.cliente_id,
        clienteNombre: row.cliente_nombre,
        clienteIdentificacion: row.cliente_identificacion,
        fechaVencimiento: row.fecha_vencimiento,
        total: Number(row.total ?? 0),
        saldo: Number(row.saldo ?? 0),
        pagado: Number(row.pagado ?? 0),
        pagos: Array.isArray(row.pagos) ? row.pagos : [],
      }),
  },
  {
    logicalName: 'cartera_facturas',
    tableName: 'cartera_facturas',
    hasDeletedAt: true,
    hasLegacyId: true,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
  },
  {
    logicalName: 'cotizaciones',
    tableName: 'cotizaciones',
    hasDeletedAt: false,
    hasLegacyId: true,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      clienteId: 'cliente_id',
      clientName: 'client_name',
      clientIdent: 'client_ident',
      clientType: 'client_type',
      origenPedido: 'origen_pedido',
      facturaElectronica: 'factura_electronica',
      formaPago: 'forma_pago',
      descuentoGlobal: 'descuento_global',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, true),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        no: input.no ?? input.numero ?? input.id ?? 'COT-001',
        cliente_id: input.cliente_id ?? (input.clienteId ? toCanonicalUuid(String(input.clienteId), 'clientes') : null),
        client_name: input.client_name ?? input.clientName ?? input.clienteNombre ?? '',
        client_ident: input.client_ident ?? input.clientIdent ?? '',
        client_type: input.client_type ?? input.clientType ?? '',
        origen_pedido: input.origen_pedido ?? input.origenPedido,
        factura_electronica: input.factura_electronica ?? input.facturaElectronica,
        forma_pago: input.forma_pago ?? input.formaPago,
        descuento_global: input.descuento_global ?? input.descuentoGlobal ?? 0,
        subtotal: input.subtotal ?? 0,
        descuentos: input.descuentos ?? 0,
        total: input.total ?? 0,
        estado: input.estado,
        observaciones: input.observaciones,
        fecha: input.fecha,
        vencimiento: input.vencimiento,
        logistica: input.logistica,
        idempotency_key: input.idempotency_key ?? (input.idempotencyKey ? tryCanonicalUuid(String(input.idempotencyKey), 'idempotency') : undefined),
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        id: row.legacy_id || row.id,
        uuid: row.id,
        tenantId: row.tenant_id,
        clienteId: row.cliente_id,
        clientName: row.client_name,
        clientIdent: row.client_ident,
        clientType: row.client_type,
        origenPedido: row.origen_pedido,
        facturaElectronica: row.factura_electronica,
        formaPago: row.forma_pago,
        descuentoGlobal: Number(row.descuento_global ?? 0),
        subtotal: Number(row.subtotal ?? 0),
        descuentos: Number(row.descuentos ?? 0),
        total: Number(row.total ?? 0),
      }),
  },
  {
    logicalName: 'prefacturas',
    tableName: 'pos_prefacturas',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'created_at',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      codigoPreventa: 'codigo_preventa',
      vendedorId: 'vendedor_id',
      vendedorNombre: 'vendedor_nombre',
      vendedorCodigo: 'vendedor_codigo',
      terminalId: 'terminal_id',
      clienteDocumento: 'cliente_documento',
      clienteNombre: 'cliente_nombre',
      descuentoTotal: 'descuento_total',
      hardHoldActivo: 'hard_hold_activo',
      facturaId: 'factura_id',
      cajeroId: 'cajero_id',
      cajeroNombre: 'cajero_nombre',
      despachadoPorId: 'despachado_por_id',
      pagadoAt: 'pagado_at',
      despachadoAt: 'despachado_at',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        codigo_preventa: input.codigo_preventa ?? input.codigoPreventa,
        vendedor_id: input.vendedor_id ?? (input.vendedorId ? toCanonicalUuid(String(input.vendedorId), 'actor') : undefined),
        vendedor_nombre: input.vendedor_nombre ?? input.vendedorNombre,
        vendedor_codigo: input.vendedor_codigo ?? input.vendedorCodigo ?? input.vendedorId,
        terminal_id: input.terminal_id ?? input.terminalId,
        cliente_documento: input.cliente_documento ?? input.clienteDocumento,
        cliente_nombre: input.cliente_nombre ?? input.clienteNombre,
        subtotal: input.subtotal,
        descuento_total: input.descuento_total ?? input.descuentoTotal,
        total: input.total,
        estado: input.estado,
        hard_hold_activo: input.hard_hold_activo ?? input.hardHoldActivo,
        factura_id: input.factura_id ?? input.facturaId,
        cajero_id: input.cajero_id ?? (input.cajeroId ? toCanonicalUuid(String(input.cajeroId), 'actor') : undefined),
        cajero_nombre: input.cajero_nombre ?? input.cajeroNombre,
        despachado_por_id: input.despachado_por_id ?? (input.despachadoPorId ? toCanonicalUuid(String(input.despachadoPorId), 'actor') : undefined),
        pagado_at: input.pagado_at ?? input.pagadoAt,
        despachado_at: input.despachado_at ?? input.despachadoAt,
        observaciones: input.observaciones ?? input.notas,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.tenant_id,
        codigoPreventa: row.codigo_preventa,
        vendedorId: row.vendedor_codigo || row.vendedor_id,
        vendedorNombre: row.vendedor_nombre,
        vendedorCodigo: row.vendedor_codigo,
        terminalId: row.terminal_id,
        clienteDocumento: row.cliente_documento,
        clienteNombre: row.cliente_nombre,
        subtotal: Number(row.subtotal ?? 0),
        descuentoTotal: Number(row.descuento_total ?? 0),
        total: Number(row.total ?? 0),
        hardHoldActivo: Boolean(row.hard_hold_activo),
        facturaId: row.factura_id,
        cajeroId: row.cajero_id,
        cajeroNombre: row.cajero_nombre,
        despachadoPorId: row.despachado_por_id,
        pagadoAt: row.pagado_at,
        despachadoAt: row.despachado_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }),
  },
  {
    logicalName: 'pos_prefacturas',
    tableName: 'pos_prefacturas',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'created_at',
    tenantColumn: 'tenant_id',
  },
  {
    logicalName: 'clientes',
    tableName: 'clientes',
    hasDeletedAt: true,
    hasLegacyId: true,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
    fieldToDb: {
      tenantId: 'tenant_id',
      tipoPrecio: 'tipo_precio',
      cupoCredito: 'cupo_credito',
      tipoIdentificacion: 'tipo_identificacion',
      tipoPersona: 'tipo_persona',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, true),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        nombre: input.nombre ?? input.nombre_razon_social,
        identificacion: input.identificacion,
        tipo_identificacion: input.tipo_identificacion ?? input.tipoIdentificacion,
        tipo_persona: input.tipo_persona ?? input.tipoPersona,
        direccion: input.direccion,
        telefono: input.telefono,
        email: input.email,
        ciudad: input.ciudad,
        tipo_precio: input.tipo_precio ?? input.tipoPrecio,
        encargado_compras: input.encargado_compras ?? input.encargadoCompras,
        cupo_credito: input.cupo_credito ?? input.cupoCredito,
        activo: input.activo,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        id: row.legacy_id || row.id,
        uuid: row.id,
        tenantId: row.tenant_id,
        nombre: row.nombre ?? row.nombre_razon_social ?? '',
        tipoIdentificacion: row.tipo_identificacion ?? 'CC',
        tipoPersona: row.tipo_persona ?? 'NATURAL',
        tipoPrecio: row.tipo_precio ?? 'POS',
        cupoCredito: Number(row.cupo_credito ?? 0),
        encargadoCompras: row.encargado_compras,
      }),
  },
  {
    logicalName: 'turnosCaja',
    tableName: 'turnos_pos',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
    fieldToDb: {
      tenantId: 'empresa_id',
      empresaId: 'empresa_id',
      cajaId: 'caja_id',
      cajeroId: 'cajero_id',
      cajeroNombre: 'cajero_nombre',
      fechaApertura: 'fecha_apertura',
      fechaCierre: 'fecha_cierre',
      baseInicial: 'base_inicial',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'empresa_id', ctx.tenantUuid),
        caja_id: input.caja_id ?? (input.cajaId ? toCanonicalUuid(String(input.cajaId), 'cajas_pos') : undefined),
        cajero_id: input.cajero_id ?? (input.cajeroId ? toCanonicalUuid(String(input.cajeroId), 'actor') : undefined),
        cajero_nombre: input.cajero_nombre ?? input.cajeroNombre ?? 'Cajero',
        consecutivo_turno: input.consecutivo_turno ?? input.consecutivoTurno,
        fecha_apertura: input.fecha_apertura ?? input.fechaApertura,
        fecha_cierre: input.fecha_cierre ?? input.fechaCierre,
        base_inicial: input.base_inicial ?? input.baseInicial ?? 0,
        estado: input.estado ?? 'ABIERTO',
        observaciones: input.observaciones,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.empresa_id,
        empresaId: row.empresa_id,
        cajaId: row.caja_id,
        cajeroId: row.cajero_id,
        cajeroNombre: row.cajero_nombre,
        fechaApertura: row.fecha_apertura,
        fechaCierre: row.fecha_cierre,
        baseInicial: Number(row.base_inicial ?? 0),
      }),
  },
  {
    logicalName: 'turnos_pos',
    tableName: 'turnos_pos',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
  },
  {
    logicalName: 'turnos_caja',
    tableName: 'turnos_pos',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
  },
  {
    logicalName: 'movimientosCaja',
    tableName: 'movimientos_pos_caja',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
    fieldToDb: {
      tenantId: 'empresa_id',
      empresaId: 'empresa_id',
      turnoId: 'turno_id',
      tipo: 'tipo_movimiento',
      metodoPago: 'metodo_pago',
      referenciaId: 'referencia_venta_id',
      terminalId: 'terminal_id',
      vendedorId: 'vendedor_id',
      vendedorNombre: 'vendedor_nombre',
    },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'empresa_id', ctx.tenantUuid),
        turno_id: input.turno_id ?? (input.turnoId ? toCanonicalUuid(String(input.turnoId), 'turnos_pos') : undefined),
        tipo_movimiento: input.tipo_movimiento ?? input.tipo ?? 'VENTA',
        metodo_pago: input.metodo_pago ?? input.metodoPago ?? 'EFECTIVO',
        monto: input.monto,
        consecutivo_comprobante: input.consecutivo_comprobante ?? input.consecutivoComprobante ?? input.id ?? 'MOV-POS',
        referencia_venta_id: input.referencia_venta_id ?? input.referenciaId,
        concepto: input.concepto ?? '',
        terminal_id: input.terminal_id ?? input.terminalId,
        vendedor_id: input.vendedor_id ?? (input.vendedorId ? toCanonicalUuid(String(input.vendedorId), 'actor') : undefined),
        vendedor_nombre: input.vendedor_nombre ?? input.vendedorNombre,
        autorizado_por: input.autorizado_por ?? input.autorizadoPor,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.empresa_id,
        empresaId: row.empresa_id,
        turnoId: row.turno_id,
        tipo: row.tipo_movimiento,
        metodoPago: row.metodo_pago,
        monto: Number(row.monto ?? 0),
        referenciaId: row.referencia_venta_id,
        terminalId: row.terminal_id,
        vendedorId: row.vendedor_id,
        vendedorNombre: row.vendedor_nombre,
      }),
  },
  {
    logicalName: 'movimientos_pos_caja',
    tableName: 'movimientos_pos_caja',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
  },
  {
    logicalName: 'movimientos_caja',
    tableName: 'movimientos_pos_caja',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
  },
  {
    logicalName: 'accounts',
    tableName: 'accounts',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'created_at',
    tenantColumn: 'tenant_id',
    fieldToDb: { tenantId: 'tenant_id' },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        code: input.code,
        name: input.name,
        type: input.type,
        is_active: input.is_active ?? input.isActive,
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.tenant_id,
      }),
  },
  {
    logicalName: 'ledger_entries',
    tableName: 'ledger_entries',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'created_at',
    tenantColumn: 'tenant_id',
    fieldToDb: { tenantId: 'tenant_id' },
    toDb: (input, ctx) =>
      pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'tenant_id', ctx.tenantUuid),
        account_id: input.account_id ?? input.accountId,
        reference_type: input.reference_type ?? input.referenceType,
        reference_id: input.reference_id ?? input.referenceId,
        debit: input.debit ?? 0,
        credit: input.credit ?? 0,
        description: input.description,
        branch_id: input.branch_id ?? input.branchId ?? '1',
        created_by: input.created_by ?? input.createdBy ?? 'sistema',
      }),
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.tenant_id,
        debit: Number(row.debit ?? 0),
        credit: Number(row.credit ?? 0),
      }),
  },
  {
    logicalName: 'pos_drafts',
    tableName: 'pos_drafts',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
    fieldToDb: {
      tenantId: 'empresa_id',
      empresaId: 'empresa_id',
      clienteId: 'cliente_id',
      descuentoGlobal: 'descuento_global',
      totalEstimado: 'total_estimado',
      cajeroNombre: 'cajero_nombre',
      fechaGuardado: 'creado_en',
    },
    toDb: (input, ctx) => {
      const rawCajero = input.cajero_id ?? input.cajeroId;
      const safeCajeroUuid =
        rawCajero && isValidUuid(String(rawCajero)) ? String(rawCajero).toLowerCase() : null;
      return pickDefined({
        ...mapLegacyAndUuidIdToDb(input, ctx.tableName, false),
        ...mapTenantFieldToDb(input, 'empresa_id', ctx.tenantUuid),
        cajero_id: safeCajeroUuid,
        cajero_nombre: input.cajero_nombre ?? input.cajeroNombre ?? input.asesorNombre,
        alias: input.alias ?? 'Borrador Mostrador',
        cliente_id:
          input.cliente_id ??
          (input.clienteId || input.cliente?.id
            ? toCanonicalUuid(String(input.clienteId || input.cliente.id), 'clientes')
            : null),
        lineas: input.lineas ?? [],
        descuento_global: input.descuento_global ?? input.descuentoGlobal ?? 0,
        total_estimado: input.total_estimado ?? input.totalEstimado ?? input.total ?? input.totalFinal ?? 0,
        estado: input.estado ?? 'EN_ESPERA',
        expires_at: input.expires_at ?? input.expiresAt,
      });
    },
    fromDb: (row) =>
      pickDefined({
        ...row,
        tenantId: row.empresa_id,
        empresaId: row.empresa_id,
        clienteId: row.cliente_id,
        descuentoGlobal: Number(row.descuento_global ?? 0),
        totalEstimado: Number(row.total_estimado ?? 0),
        cajeroNombre: row.cajero_nombre,
        fechaGuardado: row.creado_en,
        expiresAt: row.expires_at,
      }),
  },
  {
    logicalName: 'cajas',
    tableName: 'cajas_pos',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
  },
  {
    logicalName: 'cajas_pos',
    tableName: 'cajas_pos',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'empresa_id',
  },
  {
    logicalName: 'bodegas',
    tableName: 'bodegas',
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: 'tenant_id',
  },
];

// Enlace de transformadores por tabla física para alias secundarios
const BY_TABLE_ADAPTER_FNS = new Map<string, Pick<TableAdapterConfig, 'fieldToDb' | 'toDb' | 'fromDb'>>();
for (const entry of ADAPTER_LIST) {
  if (entry.toDb || entry.fromDb || entry.fieldToDb) {
    BY_TABLE_ADAPTER_FNS.set(entry.tableName, {
      fieldToDb: entry.fieldToDb,
      toDb: entry.toDb,
      fromDb: entry.fromDb,
    });
  }
}

export const SUPABASE_TABLE_ADAPTERS: ReadonlyMap<string, TableAdapterConfig> = new Map(
  ADAPTER_LIST.map((entry) => {
    const shared = BY_TABLE_ADAPTER_FNS.get(entry.tableName);
    return [
      entry.logicalName,
      {
        ...entry,
        fieldToDb: entry.fieldToDb ?? shared?.fieldToDb,
        toDb: entry.toDb ?? shared?.toDb,
        fromDb: entry.fromDb ?? shared?.fromDb,
      },
    ];
  })
);

export function resolveSupabaseTableAdapter(table: string): TableAdapterConfig {
  const found = SUPABASE_TABLE_ADAPTERS.get(table);
  if (found) return found;
  return {
    logicalName: table,
    tableName: table,
    hasDeletedAt: false,
    hasLegacyId: false,
    orderColumn: 'creado_en',
    tenantColumn: null,
  };
}

export interface SupabaseDataServiceConfig {
  tenantId?: string | null;
  client?: SupabaseClient;
}

export class SupabaseDataService implements IDataService {
  readonly mode = 'supabase' as const;
  private tenantUuid: string | null = null;
  private customClient: SupabaseClient | undefined;

  constructor(config?: SupabaseDataServiceConfig) {
    if (config?.tenantId) {
      this.tenantUuid = tryCanonicalUuid(config.tenantId, 'tenant');
    }
    this.customClient = config?.client;
  }

  public setTenantContext(tenantId?: string | null): void {
    this.tenantUuid = tenantId ? tryCanonicalUuid(tenantId, 'tenant') : null;
  }

  public getTenantContext(): string | null {
    return this.tenantUuid;
  }

  private sb(): SupabaseClient {
    return this.customClient ?? getSupabaseClient();
  }

  private mapRecordToDb(adapter: TableAdapterConfig, data: Record<string, any>): Record<string, any> {
    const ctx: AdapterContext = {
      tableName: adapter.tableName,
      tenantUuid: this.tenantUuid,
    };
    if (adapter.toDb) {
      return adapter.toDb(data, ctx);
    }
    const base = { ...data };
    if (adapter.tenantColumn) {
      Object.assign(base, mapTenantFieldToDb(data, adapter.tenantColumn, this.tenantUuid));
    }
    return base;
  }

  private mapRecordFromDb<T>(adapter: TableAdapterConfig, row: Record<string, any>): T {
    if (adapter.fromDb) {
      return adapter.fromDb(row) as T;
    }
    return row as T;
  }

  async getAll<T>(table: string): Promise<T[]> {
    const adapter = resolveSupabaseTableAdapter(table);
    let query: any = this.sb().from(adapter.tableName).select('*');

    if (this.tenantUuid && adapter.tenantColumn) {
      query = query.eq(adapter.tenantColumn, this.tenantUuid);
    }
    if (adapter.hasDeletedAt) {
      query = query.is('deleted_at', null);
    }
    if (adapter.orderColumn) {
      query = query.order(adapter.orderColumn, { ascending: false });
    }

    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as Record<string, any>[]).map((row) => this.mapRecordFromDb<T>(adapter, row));
  }

  async getById<T>(table: string, id: string): Promise<T | null> {
    const adapter = resolveSupabaseTableAdapter(table);
    const targetId = resolveTargetIdForQuery(id, adapter);
    let query: any = this.sb().from(adapter.tableName).select('*').eq('id', targetId);

    if (this.tenantUuid && adapter.tenantColumn) {
      query = query.eq(adapter.tenantColumn, this.tenantUuid);
    }

    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    return data ? this.mapRecordFromDb<T>(adapter, data as Record<string, any>) : null;
  }

  async create<T>(table: string, data: Partial<T>): Promise<T> {
    const adapter = resolveSupabaseTableAdapter(table);
    const payload = this.mapRecordToDb(adapter, (data ?? {}) as Record<string, any>);
    const tableRef: any = this.sb().from(adapter.tableName);
    const writeQuery = adapter.upsertOnConflict
      ? tableRef.upsert(payload as any, { onConflict: adapter.upsertOnConflict })
      : tableRef.insert(payload as any);
    const { data: inserted, error } = await writeQuery.select().single();
    if (error) throw error;
    return this.mapRecordFromDb<T>(adapter, inserted as Record<string, any>);
  }

  async update<T>(table: string, id: string, data: Partial<T>): Promise<T> {
    const adapter = resolveSupabaseTableAdapter(table);
    const targetId = resolveTargetIdForQuery(id, adapter);
    const payload = this.mapRecordToDb(adapter, (data ?? {}) as Record<string, any>);
    let query: any = this.sb()
      .from(adapter.tableName)
      .update(payload as any)
      .eq('id', targetId);

    if (this.tenantUuid && adapter.tenantColumn) {
      query = query.eq(adapter.tenantColumn, this.tenantUuid);
    }

    const { data: updated, error } = await query.select().single();
    if (error) throw error;
    return this.mapRecordFromDb<T>(adapter, updated as Record<string, any>);
  }

  async softDelete(table: string, id: string): Promise<void> {
    const adapter = resolveSupabaseTableAdapter(table);
    if (!adapter.hasDeletedAt) {
      await this.hardDelete(table, id);
      return;
    }
    const targetId = resolveTargetIdForQuery(id, adapter);
    let query: any = this.sb()
      .from(adapter.tableName)
      .update({ deleted_at: new Date().toISOString() } as any)
      .eq('id', targetId);

    if (this.tenantUuid && adapter.tenantColumn) {
      query = query.eq(adapter.tenantColumn, this.tenantUuid);
    }

    const { error } = await query;
    if (error) throw error;
  }

  async hardDelete(table: string, id: string): Promise<void> {
    const adapter = resolveSupabaseTableAdapter(table);
    const targetId = resolveTargetIdForQuery(id, adapter);
    let query: any = this.sb().from(adapter.tableName).delete().eq('id', targetId);

    if (this.tenantUuid && adapter.tenantColumn) {
      query = query.eq(adapter.tenantColumn, this.tenantUuid);
    }

    const { error } = await query;
    if (error) throw error;
  }

  async query<T>(table: string, options: QueryOptions): Promise<T[]> {
    const adapter = resolveSupabaseTableAdapter(table);
    let query: any = this.sb().from(adapter.tableName).select('*');

    if (this.tenantUuid && adapter.tenantColumn) {
      query = query.eq(adapter.tenantColumn, this.tenantUuid);
    }

    if (options.filters) {
      for (const f of options.filters) {
        const mappedField = adapter.fieldToDb?.[f.field] ?? f.field;
        const filterVal =
          (mappedField === 'tenant_id' || mappedField === 'empresa_id') && typeof f.value === 'string'
            ? toCanonicalUuid(f.value, 'tenant')
            : f.value;

        if (f.operator === 'is' && filterVal === null) {
          query = query.is(mappedField, null);
        } else {
          query = query[f.operator](mappedField, filterVal);
        }
      }
    }

    if (adapter.hasDeletedAt) {
      query = query.is('deleted_at', null);
    }

    if (options.orderBy) {
      const mappedOrderField = adapter.fieldToDb?.[options.orderBy.field] ?? options.orderBy.field;
      query = query.order(mappedOrderField, {
        ascending: options.orderBy.direction !== 'desc',
      });
    } else if (adapter.orderColumn) {
      query = query.order(adapter.orderColumn, { ascending: false });
    }

    if (options.limit) query = query.limit(options.limit);
    if (options.offset !== undefined) {
      query = query.range(options.offset, options.offset + (options.limit ?? 100) - 1);
    }

    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as Record<string, any>[]).map((row) => this.mapRecordFromDb<T>(adapter, row));
  }

  async getDbMode(): Promise<'local' | 'supabase' | 'dual'> {
    try {
      const { data, error } = await this.sb()
        .from('parametros')
        .select('valor')
        .eq('llave', 'DB_MODE')
        .maybeSingle();
      if (error || !data) return 'local';
      return (data as any).valor as 'local' | 'supabase' | 'dual';
    } catch {
      return 'local';
    }
  }

  async setDbMode(mode: 'local' | 'supabase' | 'dual'): Promise<void> {
    const { error } = await this.sb()
      .from('parametros')
      .upsert({ llave: 'DB_MODE', valor: mode }, { onConflict: 'llave' });
    if (error) throw error;
  }
}
