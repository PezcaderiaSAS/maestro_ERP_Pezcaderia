// src/workers/syncWorkerService.ts
// Servicio de Coordinación de Sincronización en Lotes Off-Thread, Backoff y Dispatch Real Supabase (SPEC-041)

import type { OutboxTransaction } from '../types/deltaSync.schema';
import { getSupabaseClient } from '../lib/supabase';
import { isValidUuid, resolveTenantUuid, toCanonicalUuid } from '../utils/canonicalUuid';
import { resolveWarehouseKey } from '../utils/warehouseKeyResolver';

/**
 * Clasifica si un error de transmisión es fatal de datos (4xx / esquema / constraint)
 * y debe aislarse en Dead-Letter Queue (`ERROR_FATAL_DATOS`) sin bloquear la cola.
 */
export function isFatalOutboxError(err: any): boolean {
  if (!err) return false;
  const status = Number(err?.status ?? err?.statusCode ?? 0);
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();

  if (status === 400 || status === 422) return true;
  if (code === 'PGRST116' || code === '22P02' || code === '23514' || code === '23502') return true;
  if (
    msg.includes('schema mismatch') ||
    msg.includes('unprocessable') ||
    msg.includes('invalid input syntax') ||
    msg.includes('violates check constraint')
  ) {
    return true;
  }
  return false;
}

/**
 * Despacha una transacción del Outbox hacia los endpoints / RPCs reales de Supabase.
 */
export async function dispatchOutboxTransactionToSupabase(item: OutboxTransaction): Promise<any> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw Object.assign(new Error('Cliente Supabase no inicializado'), { status: 503 });
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const authUid = sessionData?.session?.user?.id;
  if (!authUid) {
    throw Object.assign(new Error('Sesión Supabase no autenticada para sincronización'), { status: 503 });
  }

  const tenantUuid = resolveTenantUuid(item.tenantId);
  if (!tenantUuid) {
    throw Object.assign(new Error('tenantId inválido para sincronización'), { status: 422 });
  }

  const payload = item.payload || {};
  const tipo = item.tipoOperacion || (item as any).tipo;

  if (tipo === 'EMITIR_PREVENTA_MULTIVENDEDOR') {
    const rawId = payload.id || item.entidadId;
    const prefUuid = isValidUuid(rawId) ? rawId : toCanonicalUuid(String(rawId), 'pos_prefacturas');
    const vendedorUuid = payload.vendedorId
      ? isValidUuid(payload.vendedorId)
        ? payload.vendedorId
        : toCanonicalUuid(String(payload.vendedorId), 'empleados')
      : authUid;
    const bodegaUuid = resolveWarehouseKey(
      payload.bodegaId || payload.bodegaNombre || 'Bodega Principal'
    ).bodegaUuid;

    const { error: headErr } = await supabase.from('pos_prefacturas').upsert(
      {
        id: prefUuid,
        tenant_id: tenantUuid,
        bodega_id: bodegaUuid,
        codigo_preventa: payload.codigoPreventa || `PRE-${new Date().getFullYear()}-00001`,
        vendedor_id: vendedorUuid,
        vendedor_nombre: payload.vendedorNombre || 'Vendedor',
        vendedor_codigo: payload.vendedorCodigo || payload.vendedorId || authUid,
        terminal_id: payload.terminalId || 'TERM-01',
        cliente_documento: payload.clienteDocumento || null,
        cliente_nombre: payload.clienteNombre || null,
        subtotal: Number(payload.subtotal ?? 0),
        descuento_total: Number(payload.descuentoTotal ?? 0),
        total: Number(payload.total ?? 0),
        estado: payload.estado || 'PENDIENTE_COBRO',
        hard_hold_activo:
          payload.hardHoldActivo ??
          (payload.estado
            ? payload.estado !== 'ANULADA' &&
              payload.estado !== 'PAGADA' &&
              payload.estado !== 'FACTURADA' &&
              payload.estado !== 'DESPACHADA'
            : true),
        observaciones: payload.notas || null,
      } as any,
      { onConflict: 'id' }
    );
    if (headErr) throw headErr;

    const items = Array.isArray(payload.items) ? payload.items : [];
    if (items.length > 0) {
      const itemRows = items.map((it: any) => ({
        prefactura_id: prefUuid,
        tenant_id: tenantUuid,
        producto_id: it.productoId || it.sku,
        sku: it.sku || it.productoId,
        nombre: it.nombre || 'Producto',
        cantidad: Number(it.cantidad || 1),
        precio_lista: Number(it.precioLista ?? it.precioUnitario ?? 0),
        descuento_pct: Number(it.descuentoPct ?? 0),
        precio_final: Number(it.precioFinal ?? it.precioUnitario ?? 0),
        subtotal: Number(it.subtotal ?? 0),
        lote_id: it.loteId || null,
      }));
      const { error: itemsErr } = await supabase.from('pos_items_prefactura').insert(itemRows as any);
      if (itemsErr && itemsErr.code !== '23505') throw itemsErr;
    }

    return { ok: true, prefacturaId: prefUuid };
  }

  if (tipo === 'COBRAR_PREVENTA_CAJA_UNICA') {
    const rawId = payload.prefacturaId || item.entidadId;
    const prefUuid = isValidUuid(rawId) ? rawId : toCanonicalUuid(String(rawId), 'pos_prefacturas');
    const cajeroUuid = isValidUuid(payload.cajeroId) ? payload.cajeroId : authUid;
    const facturaId = payload.facturaId || `FAC-${Date.now()}`;
    const bodegaUuid = payload.bodegaId
      ? resolveWarehouseKey(payload.bodegaId).bodegaUuid
      : null;

    const { data, error } = await supabase.rpc('rpc_cobrar_comanda_pos', {
      p_tenant_id: tenantUuid,
      p_prefactura_id: prefUuid,
      p_cajero_id: cajeroUuid,
      p_factura_id: facturaId,
      p_bodega_id: bodegaUuid,
    });
    if (error) throw error;
    if (data && (data as any).ok === false) {
      const msg = String((data as any).error || '');
      if (
        !msg.toLowerCase().includes('ya fue pagada') &&
        !msg.toLowerCase().includes('ya fue cobrada')
      ) {
        throw Object.assign(new Error(msg || 'Error cobrando comanda'), { status: 422 });
      }
    }
    return data;
  }

  if (tipo === 'VENTA_POS_DIRECTA') {
    const rawTurno = payload.turnoId || payload.turnoCentralId;
    if (!rawTurno || rawTurno === 'turno-default' || rawTurno === 'TURNO-ACTUAL') {
      throw Object.assign(new Error('turnoId obligatorio para sincronizar VENTA_POS_DIRECTA'), {
        status: 422,
      });
    }
    const turnoUuid = isValidUuid(rawTurno) ? rawTurno : toCanonicalUuid(String(rawTurno), 'turnos_pos');
    const vendedorUuid = isValidUuid(payload.vendedorId) ? payload.vendedorId : authUid;

    const { data, error } = await supabase.rpc('registrar_venta_pos_concurrente', {
      p_payload: {
        ...payload,
        tenantId: tenantUuid,
        turnoId: turnoUuid,
        vendedorId: vendedorUuid,
        idempotencyKey: item.idempotencyKey,
      },
    });
    if (error) throw error;
    if (data && (data as any).ok === false) {
      throw Object.assign(new Error((data as any).error || 'Error registrando venta POS'), {
        status: (data as any).codigoError === 'STOCK_INSUFICIENTE' ? 422 : 500,
      });
    }

    // Deducir inventario FEFO por línea si hay ítems y bodega
    const items = Array.isArray(payload.items) ? payload.items : [];
    const wh = resolveWarehouseKey(payload.bodegaNombre || payload.bodegaId || 'Bodega Principal');
    const refUuid = isValidUuid(item.entidadId)
      ? item.entidadId
      : toCanonicalUuid(String(item.entidadId), 'pedidos');

    for (const it of items) {
      if (!it?.sku && !it?.productoId) continue;
      await supabase.rpc('rpc_pos_sync_fefo', {
        p_tenant_id: tenantUuid,
        p_branch_id: tenantUuid,
        p_warehouse_id: wh.bodegaUuid,
        p_sku: String(it.sku || it.productoId),
        p_sold_quantity: Number(it.cantidad || 1),
        p_actor_id: vendedorUuid,
        p_reference_id: refUuid,
        p_notes: `Outbox POS ${item.entidadId}`,
      });
    }

    return data;
  }

  if (tipo === 'ACTUALIZACION_STOCK_DELTA') {
    const wh = resolveWarehouseKey(payload.warehouseId || payload.bodegaId || 'Bodega Principal');
    const normalizedTx = {
      ...item,
      payload: {
        ...payload,
        warehouseId: wh.bodegaUuid,
      },
    };
    const { data, error } = await supabase.rpc('rpc_bulk_sync_outbox', {
      p_tenant_id: tenantUuid,
      p_transactions: [normalizedTx],
    });
    if (error) throw error;
    return data;
  }

  if (tipo === 'COTIZACION_B2B') {
    const rawId = payload.id || item.entidadId;
    const cotUuid = isValidUuid(rawId) ? rawId : toCanonicalUuid(String(rawId), 'cotizaciones');
    const { error } = await supabase.from('cotizaciones').upsert(
      {
        id: cotUuid,
        tenant_id: tenantUuid,
        legacy_id: String(rawId),
        no: payload.codigoCotizacion || payload.no || String(rawId),
        client_name: payload.clienteNombre || payload.clientName || payload.clienteId || 'Cliente B2B',
        client_ident: payload.clienteId || payload.clientIdent || '',
        subtotal: Number(payload.subtotal ?? 0),
        descuentos: Number(payload.totalDescuentos ?? payload.descuentos ?? 0),
        total: Number(payload.totalGeneral ?? payload.total ?? 0),
        estado: payload.estado || 'EMITIDA',
        observaciones: payload.observaciones || null,
        fecha: payload.fechaEmision || payload.fecha || new Date().toISOString(),
        vencimiento: payload.fechaVencimiento || payload.vencimiento || null,
      } as any,
      { onConflict: 'id' }
    );
    if (error) throw error;
    return { ok: true, id: cotUuid };
  }

  if (tipo === 'PEDIDO_B2B') {
    const rawId = payload.id || item.entidadId;
    const pedidoUuid = isValidUuid(rawId) ? rawId : toCanonicalUuid(String(rawId), 'pedidos');
    const clienteUuid = payload.clienteId ? toCanonicalUuid(String(payload.clienteId), 'clientes') : null;
    const { error } = await supabase.from('pedidos').upsert(
      {
        id: pedidoUuid,
        tenant_id: tenantUuid,
        legacy_id: String(rawId),
        numero_orden: payload.numeroPedido || String(rawId),
        origen: 'PORTAL_B2B',
        cliente_id: clienteUuid,
        vendedor_id: authUid,
        forma_pago: payload.formaPago === 'CREDITO_B2B' ? 'CREDITO' : 'CONTADO',
        tipo_entrega: 'EN_RUTA',
        fecha_entrega: payload.fechaRequeridaEntrega || null,
        jornada: payload.jornadaRequerida || 'MANANA',
        estado: payload.estado || 'CREADO',
        subtotal: Number(payload.subtotalEstimadoCop ?? 0),
        total: Number(payload.totalEstimadoCop ?? 0),
        observaciones: payload.instruccionesCocina || null,
        metadata: {
          clienteNombre: payload.clienteNombre,
          nit: payload.nit,
          sucursalEntrega: payload.sucursalEntrega,
          direccionEntrega: payload.direccionEntrega,
          lineas: payload.lineas,
        },
      } as any,
      { onConflict: 'id' }
    );
    if (error) throw error;
    return { ok: true, id: pedidoUuid };
  }

  const { data, error } = await supabase.rpc('rpc_bulk_sync_outbox', {
    p_tenant_id: tenantUuid,
    p_transactions: [item],
  });
  if (error) throw error;
  return data;
}

/**
 * Calcula el intervalo de backoff exponencial en milisegundos
 * Secuencia: 1s, 2s, 4s, 8s, 16s, 32s, hasta un máximo de 60s
 */
export function calcularBackoffMs(intentos: number): number {
  if (intentos < 0) return 1000;
  const backoff = 1000 * Math.pow(2, intentos);
  return Math.min(backoff, 60000);
}

export interface BatchTransmissionResult {
  succeeded: OutboxTransaction[];
  dlqFatal: OutboxTransaction[];
  retriable: OutboxTransaction[];
  chunkSizes?: number[];
  rpcBatchCount?: number;
}

export const MAX_OUTBOX_CHUNK_SIZE = 500;
export const MAX_RPC_BATCH_SIZE = 100;

export class SyncWorkerService {
  private worker: Worker | null = null;
  private isProcessing = false;
  private telemetryListeners = new Set<(event: { type: string; payload: any }) => void>();

  constructor() {
    // Inicialización de Worker nativo si existe entorno de navegador
    if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(
          new URL('./syncWorker.worker.ts', import.meta.url),
          { type: 'module' }
        );
        this.worker.onmessage = (event: MessageEvent) => {
          const msg = event.data;
          if (!msg) return;
          if (msg.type === 'SYNC_BATCH_COMPLETE') {
            this.isProcessing = false;
          }
          for (const cb of this.telemetryListeners) {
            cb(msg);
          }
        };
      } catch {
        this.worker = null;
      }
    }
  }

  public onWorkerTelemetry(cb: (event: { type: string; payload: any }) => void): () => void {
    this.telemetryListeners.add(cb);
    return () => {
      this.telemetryListeners.delete(cb);
    };
  }

  public dispatchOffThreadSync(payload: {
    tenantId: string;
    batch?: OutboxTransaction[];
    endpointUrl?: string;
    jwtToken?: string;
    anonKey?: string;
  }): boolean {
    if (!this.worker) return false;
    this.isProcessing = true;
    this.worker.postMessage({
      type: 'SYNC_BATCH_UPSTREAM',
      payload,
    });
    return true;
  }

  /**
   * Divide un array de transacciones en fragmentos homogéneos de tamaño máximo `size` (por defecto 500)
   */
  public chunkTransactions<T>(items: T[], size = 500): T[][] {
    if (!items || items.length === 0) return [];
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }
    return chunks;
  }

  /**
   * Transmite un lote de transacciones a Supabase, clasificando éxitos, errores recuperables y DLQ
   */
  public async transmitBatch(
    batch: OutboxTransaction[],
    transmitterFn: (item: OutboxTransaction) => Promise<any> = dispatchOutboxTransactionToSupabase
  ): Promise<BatchTransmissionResult> {
    const succeeded: OutboxTransaction[] = [];
    const dlqFatal: OutboxTransaction[] = [];
    const retriable: OutboxTransaction[] = [];

    for (const item of batch) {
      try {
        await transmitterFn(item);
        succeeded.push({
          ...item,
          estado: 'SINCRONIZADO',
          sincronizadoEn: new Date().toISOString(),
        });
      } catch (err: any) {
        // Errores HTTP 400/422 o violaciones irrecuperables de esquema se aíslan en DLQ
        const isFatal = isFatalOutboxError(err);

        if (isFatal) {
          dlqFatal.push({
            ...item,
            estado: 'ERROR_FATAL_DATOS',
            ultimoError: err?.message || 'Error fatal de datos / 422',
          });
        } else {
          retriable.push({
            ...item,
            estado: 'ERROR_REINTENTO',
            intentos: item.intentos + 1,
            proximoReintentoEn: new Date(
              Date.now() + calcularBackoffMs(item.intentos)
            ).toISOString(),
            ultimoError: err?.message || 'Fallo de red transitorio',
          });
        }
      }
    }

    return {
      succeeded,
      dlqFatal,
      retriable,
    };
  }

  /**
   * T-053-17: Agrupa transacciones por entidadId preservando causalidad FIFO estricta
   * y construye olas disjuntas (ninguna entidad se ejecuta en paralelo consigo misma).
   */
  public buildCausalWaves(items: OutboxTransaction[]): OutboxTransaction[][] {
    const perEntity = new Map<string, OutboxTransaction[]>();
    let maxDepth = 0;

    for (let i = 0; i < items.length; i++) {
      const tx = items[i];
      const key = tx.entidadId || tx.id;
      let queue = perEntity.get(key);
      if (!queue) {
        queue = [];
        perEntity.set(key, queue);
      }
      queue.push(tx);
      if (queue.length > maxDepth) maxDepth = queue.length;
    }

    const waves: OutboxTransaction[][] = [];
    for (let depth = 0; depth < maxDepth; depth++) {
      const wave: OutboxTransaction[] = [];
      for (const queue of perEntity.values()) {
        if (depth < queue.length) {
          wave.push(queue[depth]);
        }
      }
      if (wave.length > 0) waves.push(wave);
    }
    return waves;
  }

  /**
   * T-053-17: Pipelining concurrente acotado:
   * - Fragmenta colas grandes en chunks de <= 500 registros (ej. 1750 -> [500, 500, 500, 250])
   * - Respeta causalidad FIFO por entidadId (olas secuenciales por entidad)
   * - Limita cada llamada RPC a bulk_sync_outbox a un máximo de 100 transacciones
   */
  public async transmitCausalPipelined(
    items: OutboxTransaction[],
    bulkTransmitterFn: (batch: OutboxTransaction[]) => Promise<any>,
    options: { concurrency?: number; chunkSize?: number; rpcBatchSize?: number } = {}
  ): Promise<BatchTransmissionResult> {
    const chunkSize = Math.min(options.chunkSize ?? MAX_OUTBOX_CHUNK_SIZE, MAX_OUTBOX_CHUNK_SIZE);
    const rpcBatchSize = Math.min(options.rpcBatchSize ?? MAX_RPC_BATCH_SIZE, MAX_RPC_BATCH_SIZE);
    const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, 8));

    const chunks = this.chunkTransactions(items, chunkSize);
    const chunkSizes = chunks.map((c) => c.length);
    const succeeded: OutboxTransaction[] = [];
    const dlqFatal: OutboxTransaction[] = [];
    const retriable: OutboxTransaction[] = [];
    let rpcBatchCount = 0;

    for (const chunk of chunks) {
      const waves = this.buildCausalWaves(chunk);

      for (const wave of waves) {
        const rpcBatches = this.chunkTransactions(wave, rpcBatchSize);

        for (let i = 0; i < rpcBatches.length; i += concurrency) {
          const slice = rpcBatches.slice(i, i + concurrency);
          await Promise.all(
            slice.map(async (batch) => {
              rpcBatchCount += 1;
              try {
                await bulkTransmitterFn(batch);
                const nowIso = new Date().toISOString();
                for (const item of batch) {
                  succeeded.push({
                    ...item,
                    estado: 'SINCRONIZADO',
                    sincronizadoEn: nowIso,
                  });
                }
              } catch (err: any) {
                const isFatal = isFatalOutboxError(err);

                for (const item of batch) {
                  if (isFatal) {
                    dlqFatal.push({
                      ...item,
                      estado: 'ERROR_FATAL_DATOS',
                      ultimoError: err?.message || 'Error fatal de datos / 422',
                    });
                  } else {
                    retriable.push({
                      ...item,
                      estado: 'ERROR_REINTENTO',
                      intentos: item.intentos + 1,
                      proximoReintentoEn: new Date(
                        Date.now() + calcularBackoffMs(item.intentos)
                      ).toISOString(),
                      ultimoError: err?.message || 'Fallo de red transitorio',
                    });
                  }
                }
              }
            })
          );
        }
      }
    }

    return {
      succeeded,
      dlqFatal,
      retriable,
      chunkSizes,
      rpcBatchCount,
    };
  }

  public getIsProcessing(): boolean {
    return this.isProcessing;
  }
}

export const syncWorkerService = new SyncWorkerService();

