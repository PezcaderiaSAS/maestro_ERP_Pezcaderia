import type {
  ConfirmarVentaUnificadaInput,
  ConfirmarVentaUnificadaResult,
  DescontarStockB2BInput,
  DescontarStockB2BResult,
  ISaleLifecycleService,
} from '../types/services.types';
import type { Pedido } from '../types/orders.types';
import type { MetodoPagoPrefactura, PagoCobroInput } from '../types/prefactura.types';
import { getSupabaseClient } from '../lib/supabase';
import { toCanonicalUuid, resolveActorUuid, resolveTenantUuid } from '../utils/canonicalUuid';
import {
  resolveWarehouseKey,
  getWarehouseStockQuantity,
  applyWarehouseStockDeltaImmutable,
  resolveWarehouseStockBucket,
} from '../utils/warehouseKeyResolver';
import * as localDb from './localDb';
import { prefacturaService } from './prefacturaService';
import { PosDraftService } from './posDraftService';
import { useOutboxSyncStore } from '../stores/useOutboxSyncStore';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import {
  useInventoryStore,
  broadcastL1StockMutation,
  type SurgicalStockDelta,
} from '../store/useInventoryStore';
import {
  getNetAvailableStock,
  formatInsufficientStockError,
} from './stockAvailabilityService';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { useOrderStore } from '../store/useOrderStore';
import { useMovementStore } from '../store/useMovementStore';
import { useARStore, type InvoiceAR } from '../store/useARStore';
import { useCashStore } from '../store/useCashStore';
import { cashService } from './cashService';
import { posCashEngineService } from './posCashEngineService';
import { registrarMovimientoKardex } from './inventoryService';
import { accountingService } from './accountingService';
import { resolucionService } from './resolucionService';

interface CachedIdempotencyRecord {
  ventaId: string;
  consecutivoFactura: string;
  facturaCarteraId?: string;
  turnoId?: string;
  cambioEntregado: number;
}

const CASH_CHANNELS = new Set([
  'POS_DIRECTO',
  'CAJA_KANBAN',
  'SUPERMARKET_TERMINAL',
  'DIRECT_CHECKOUT',
  'MOSTRADOR',
]);

function isTestEnvironment(): boolean {
  const isNodeTest = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
  const isViteTest = typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test';
  return Boolean(isNodeTest || isViteTest);
}

function getWarehouseStateSafe() {
  try {
    return typeof (useWarehouseStore as any)?.getState === 'function'
      ? useWarehouseStore.getState()
      : undefined;
  } catch {
    return undefined;
  }
}

function getIdempotencyStorageKey(tenantId: string): string {
  return `pezcaderia_sale_idemp::${tenantId}`;
}

function getB2BIdempotencyStorageKey(tenantId: string): string {
  return `pezcaderia_b2b_deduct_idemp::${tenantId}`;
}

function readIdempotencyCache<T>(storageKey: string): Record<string, T> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeIdempotencyCache<T>(storageKey: string, key: string, value: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = readIdempotencyCache<T>(storageKey);
    current[key] = value;
    localStorage.setItem(storageKey, JSON.stringify(current));
  } catch {
    // Fallback silencioso
  }
}

function mapMetodoPagoToCashService(metodo: string): 'EFECTIVO' | 'DATAFONO' | 'TRANSFERENCIA' {
  if (metodo === 'EFECTIVO') return 'EFECTIVO';
  if (metodo === 'DATAFONO' || metodo === 'TARJETA') return 'DATAFONO';
  return 'TRANSFERENCIA';
}

function mapMetodoPagoToPrefactura(metodo: string): MetodoPagoPrefactura {
  if (metodo === 'TARJETA' || metodo === 'DATAFONO') return 'DATAFONO';
  if (
    metodo === 'TRANSFERENCIA' ||
    metodo === 'NEQUI' ||
    metodo === 'DAVIPLATA' ||
    metodo === 'QR_BANCOLOMBIA'
  ) {
    return 'TRANSFERENCIA';
  }
  if (metodo === 'CREDITO') return 'CREDITO';
  return 'EFECTIVO';
}

function normalizeUnidadPedido(unidad?: string): 'kg' | 'und' | 'lb' | 'g' {
  const u = (unidad || 'kg').toLowerCase();
  if (u === 'und' || u === 'unidad') return 'und';
  if (u === 'lb') return 'lb';
  if (u === 'gr' || u === 'g') return 'g';
  return 'kg';
}

function computePrefItemQty(pi: {
  cantidad?: number;
  modalidadVenta?: string;
  pesoEstimado?: number;
}): number {
  if (
    (pi.modalidadVenta === 'CATCH_WEIGHT_PIEZAS' || pi.modalidadVenta === 'PESO_DIRECTO') &&
    typeof pi.pesoEstimado === 'number' &&
    pi.pesoEstimado > 0
  ) {
    return pi.pesoEstimado;
  }
  return Number(pi.cantidad || 0);
}

function failResult(
  error: string,
  codigoError: ConfirmarVentaUnificadaResult['codigoError']
): ConfirmarVentaUnificadaResult {
  return {
    ok: false,
    cambioEntregado: 0,
    stockDescontado: false,
    kardexRegistrado: false,
    contabilidadRegistrada: false,
    carteraRegistrada: false,
    cajaRegistrada: false,
    error,
    codigoError,
  };
}

export class SaleLifecycleService implements ISaleLifecycleService {
  private inFlightSales = new Map<string, Promise<ConfirmarVentaUnificadaResult>>();
  private inFlightB2BDeductions = new Map<string, Promise<DescontarStockB2BResult>>();

  public async confirmarVentaUnificada(
    input: ConfirmarVentaUnificadaInput
  ): Promise<ConfirmarVentaUnificadaResult> {
    const tenantId = (input.tenantId || '').trim();
    const idempKey = (input.idempotencyKey || '').trim();

    if (tenantId && idempKey) {
      const lockKey = `${tenantId}::${idempKey}`;
      const existingFlight = this.inFlightSales.get(lockKey);
      if (existingFlight) {
        const res = await existingFlight;
        if (res.ok) {
          return {
            ...res,
            stockDescontado: false,
            kardexRegistrado: false,
            contabilidadRegistrada: false,
            carteraRegistrada: false,
            cajaRegistrada: false,
            codigoError: 'DUPLICADO_IDEMPOTENTE',
          };
        }
        return res;
      }

      const promise = this.executeConfirmarVentaUnificada(input).finally(() => {
        this.inFlightSales.delete(lockKey);
      });
      this.inFlightSales.set(lockKey, promise);
      return promise;
    }

    return this.executeConfirmarVentaUnificada(input);
  }

  private async executeConfirmarVentaUnificada(
    input: ConfirmarVentaUnificadaInput
  ): Promise<ConfirmarVentaUnificadaResult> {
    // 1. Validación de tenant y actor
    const tenantId = (input.tenantId || '').trim();
    const actorId = (input.cajeroId || input.vendedorId || '').trim();
    if (!tenantId || !actorId) {
      return failResult('El tenantId y el actor autenticado son obligatorios.', 'TENANT_INVALIDO');
    }

    if (!input.items || input.items.length === 0) {
      return failResult('La venta debe incluir al menos un producto.', 'ERROR_PERSISTENCIA');
    }

    // 2. Validación de pagos
    const pagos = Array.isArray(input.pagos) ? input.pagos : [];
    const totalPagos = pagos.reduce((sum, p) => sum + (Number(p.monto) || 0), 0);
    if (input.totalFinal > 0 && totalPagos + 0.01 < input.totalFinal) {
      return failResult('El monto de pago es insuficiente para cubrir el total.', 'PAGO_INSUFICIENTE');
    }

    // 3. Deduplicación por idempotencyKey
    const idempStorageKey = getIdempotencyStorageKey(tenantId);
    if (input.idempotencyKey) {
      const existingOrder = useOrderStore
        .getState()
        .ventas.find((v) => v.idempotencyKey === input.idempotencyKey);
      const cached = readIdempotencyCache<CachedIdempotencyRecord>(idempStorageKey)[input.idempotencyKey];

      if (existingOrder || cached) {
        return {
          ok: true,
          ventaId: existingOrder?.id || cached?.ventaId,
          consecutivoFactura:
            (existingOrder as any)?.consecutivoInterno ||
            existingOrder?.numeroPedido ||
            cached?.consecutivoFactura,
          facturaCarteraId: cached?.facturaCarteraId,
          prefacturaId: input.prefacturaId,
          turnoId: cached?.turnoId,
          cambioEntregado:
            (existingOrder as any)?.cambioEntregado ?? cached?.cambioEntregado ?? 0,
          stockDescontado: false,
          kardexRegistrado: false,
          contabilidadRegistrada: false,
          carteraRegistrada: false,
          cajaRegistrada: false,
          codigoError: 'DUPLICADO_IDEMPOTENTE',
        };
      }
    }

    // 4. Guardia de Turno de Caja (Dual-Mode Seam)
    const isExplicitProd = input.isMockMode === false;
    const allowTestShiftFallback =
      !isExplicitProd && (input.isMockMode === true || isTestEnvironment());
    const requiresShift = CASH_CHANNELS.has(input.origen);

    let activeTurno = (() => {
      const storeTurno = useCashStore.getState().turnoActivo;
      const allTurnos = cashService.getTurnos();
      if (
        input.turnoId &&
        input.turnoId !== 'turno-caja-principal' &&
        input.turnoId !== 'TURNO-ACTUAL'
      ) {
        const byId = allTurnos.find((t) => t.id === input.turnoId && t.estado === 'ABIERTO');
        if (byId) return byId;
      }
      if (storeTurno && storeTurno.estado === 'ABIERTO') {
        const synced = allTurnos.find((t) => t.id === storeTurno.id && t.estado === 'ABIERTO');
        if (synced) return synced;
        return storeTurno;
      }
      if (input.cajaId) {
        const byCaja = cashService.getTurnoActivo(input.cajaId);
        if (byCaja) return byCaja;
      }
      return allTurnos.find((t) => t.estado === 'ABIERTO') || null;
    })();

    if (requiresShift && !activeTurno) {
      if (!allowTestShiftFallback) {
        return failResult(
          'Debe abrir un Turno de Caja antes de registrar ventas o cobros.',
          'CAJA_SIN_TURNO'
        );
      }

      // Seam explícito para tests de componentes que montan sin abrir turno
      cashService.seedCajasParaBodegas();
      let cajas = cashService.getCajas();
      if (cajas.length === 0) {
        const fallbackCaja = {
          id: input.cajaId || 'caja-test-auto',
          bodegaId: '1',
          nombre: 'Caja Test Auto',
          tipo: 'MENOR' as const,
          activa: true,
        };
        cashService.guardarCaja(fallbackCaja);
        cajas = [fallbackCaja];
      }
      const targetCajaId = input.cajaId && cajas.some((c) => c.id === input.cajaId) ? input.cajaId : cajas[0].id;
      const opened = cashService.abrirTurno(targetCajaId, actorId, 0, undefined, 'Turno efímero de prueba');
      activeTurno = opened.data || cashService.getTurnoActivo(targetCajaId);
    }

    // 5. Resolución canónica de bodega y validación previa de stock (Hard-Hold aware)
    const whState = getWarehouseStateSafe();
    const bodegas = whState?.bodegas || [];
    const resolvedWh = resolveWarehouseKey(
      input.bodegaId || input.bodegaNombre || whState?.getPrimaryBodega?.(),
      bodegas
    );

    const invState = useInventoryStore.getState();
    const prefactura = input.prefacturaId
      ? prefacturaService.obtenerPrefacturaPorCodigoOId(tenantId, input.prefacturaId)
      : null;

    if (prefactura) {
      if (prefactura.estado === 'ANULADA') {
        return failResult('No se puede cobrar una preventa anulada.', 'ERROR_PERSISTENCIA');
      }
      if (
        prefactura.estado === 'PAGADA' ||
        prefactura.estado === 'FACTURADA' ||
        prefactura.estado === 'DESPACHADA'
      ) {
        return failResult('Esta preventa ya fue pagada con anterioridad.', 'ERROR_PERSISTENCIA');
      }
    }

    const hasTrackedInventory =
      Object.keys(invState.stock || {}).length > 0 || invState.products.length > 0;
    const shouldEnforceStock = hasTrackedInventory || !allowTestShiftFallback;

    const whDescriptor = { id: resolvedWh.bodegaId, nombre: resolvedWh.bodegaNombre };

    if (shouldEnforceStock) {
      const { bucket } = resolveWarehouseStockBucket(invState.stock, whDescriptor, bodegas);
      const groupedValidation = new Map<
        string,
        {
          sku: string;
          productoId: string;
          catalogProduct: any;
          totalRequested: number;
        }
      >();

      for (const item of input.items) {
        const catalogProduct = invState.products.find(
          (p) => p.id === item.productoId || p.sku === item.sku
        );
        if (catalogProduct?.control_inventario === false) continue;

        // Si en modo test el catálogo está completamente vacío para este SKU y no hay bucket en stock, omitir bloqueo
        if (
          allowTestShiftFallback &&
          !catalogProduct &&
          bucket[item.sku] === undefined &&
          bucket[item.productoId] === undefined &&
          Object.keys(bucket).length === 0
        ) {
          continue;
        }

        const canonicalKey = catalogProduct?.sku || item.sku || item.productoId;
        const qty = Number(item.cantidad) || 0;
        const existing = groupedValidation.get(canonicalKey);
        if (existing) {
          existing.totalRequested += qty;
        } else {
          groupedValidation.set(canonicalKey, {
            sku: item.sku,
            productoId: item.productoId,
            catalogProduct,
            totalRequested: qty,
          });
        }
      }

      for (const [canonicalKey, entry] of groupedValidation.entries()) {
        const netWithHolds = getNetAvailableStock(
          invState.stock,
          invState.stockReserved,
          entry.catalogProduct || { id: entry.productoId, sku: entry.sku },
          whDescriptor,
          bodegas
        );
        const thisPrefHold =
          prefactura && prefactura.hardHoldActivo
            ? (prefactura.items || [])
                .filter(
                  (pi) =>
                    pi.sku === entry.sku ||
                    pi.sku === canonicalKey ||
                    pi.productoId === entry.productoId
                )
                .reduce((sum, pi) => sum + computePrefItemQty(pi), 0)
            : 0;
        const netAvailable =
          netWithHolds === Infinity ? Infinity : netWithHolds + thisPrefHold;

        if (netAvailable !== Infinity && netAvailable + 0.0001 < entry.totalRequested) {
          return failResult(
            formatInsufficientStockError(netAvailable),
            'STOCK_INSUFICIENTE'
          );
        }
      }
    }

    // 6. Cálculos exactos de pago y cambio entregado
    let cashGross = 0;
    let transferTotal = 0;
    let cardTotal = 0;
    let creditTotal = 0;

    for (const p of pagos) {
      const m = Number(p.monto) || 0;
      if (p.metodoPago === 'EFECTIVO') cashGross += m;
      else if (p.metodoPago === 'CREDITO') creditTotal += m;
      else if (p.metodoPago === 'DATAFONO' || p.metodoPago === 'TARJETA') cardTotal += m;
      else transferTotal += m;
    }

    const bankTotal = transferTotal + cardTotal;
    const cashObligation = Math.max(0, input.totalFinal - bankTotal - creditTotal);
    const efectivoRecibido =
      input.efectivoRecibido !== undefined ? Number(input.efectivoRecibido) : cashGross;
    const cambioEntregado =
      cashGross > 0 ? Math.max(0, Math.round(efectivoRecibido - cashObligation)) : 0;
    const cashNetRecorded = cashGross > 0 ? Math.min(cashGross, cashObligation) : 0;

    // 7. Identificadores y consecutivos reales
    const ventaId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `vta-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    let consecutivoFactura = '';
    try {
      const resInt = resolucionService.consumirConsecutivoInterno();
      if (resInt) consecutivoFactura = `${resInt.prefijo}-${resInt.numero}`;
    } catch {
      // Fallback a secuencia determinista local
    }
    if (!consecutivoFactura) {
      const nextSeq = useOrderStore.getState().ventas.length + 1;
      consecutivoFactura = `FAC-${new Date().getFullYear()}-${String(nextSeq).padStart(5, '0')}`;
    }

    // 8. (a) Transición de Preventa / Draft + liberación única de Hard-Hold
    if (input.prefacturaId) {
      if (prefactura) {
        const cobroPagos: PagoCobroInput[] = pagos.map((p) => ({
          metodoPago: mapMetodoPagoToPrefactura(p.metodoPago),
          monto: p.monto,
          referenciaComprobante: p.referenciaComprobante,
        }));
        const cobroPrefRes = await prefacturaService.registrarCobroEnCaja(
          {
            tenantId,
            prefacturaId: prefactura.id,
            cajeroId: actorId,
            turnoId: activeTurno?.id || 'TURNO-CAJA',
            bodegaId: resolvedWh.bodegaId,
            montoTotal: input.totalFinal,
            pagos: cobroPagos,
            plazoDias: input.plazoDias,
            fechaLimite: input.fechaVencimiento,
            efectivoRecibido: cashGross > 0 ? efectivoRecibido : input.efectivoRecibido,
            cambioEntregado,
          },
          {
            skipStockActualDeduction: true,
            skipKardexAndMovement: true,
            facturaIdOverride: consecutivoFactura,
          }
        );
        if (!cobroPrefRes.ok) {
          return failResult(
            cobroPrefRes.error || 'No se pudo registrar el cobro de la preventa.',
            'ERROR_PERSISTENCIA'
          );
        }
      }

      // Reconciliar borrador & outbox preventasLocales
      await PosDraftService.resolveDraft(input.prefacturaId, 'RECUPERADO').catch(() => {});
      const outboxState = useOutboxSyncStore.getState();
      if (outboxState.preventasLocales.some((p) => p.id === input.prefacturaId)) {
        await outboxState
          .cobrarComandaCajaUnica(input.prefacturaId, {
            cajeroId: actorId,
            turnoCentralId: activeTurno?.id,
            metodoPago: pagos.map((p) => p.metodoPago).join('+') || 'EFECTIVO',
          })
          .catch(() => {});
      }

      // Refrescar tablero Kanban reactivo
      await useCashierKanbanStore.getState().cargarPreventas(tenantId).catch(() => {});
    }

    if (input.draftId && input.draftId !== input.prefacturaId) {
      await PosDraftService.resolveDraft(input.draftId, 'RECUPERADO').catch(() => {});
      const outboxState = useOutboxSyncStore.getState();
      if (outboxState.preventasLocales.some((p) => p.id === input.draftId)) {
        await outboxState
          .cobrarComandaCajaUnica(input.draftId, {
            cajeroId: actorId,
            turnoCentralId: activeTurno?.id,
            metodoPago: pagos.map((p) => p.metodoPago).join('+') || 'EFECTIVO',
          })
          .catch(() => {});
      }
    }

    // 9. (b) Deducción quirúrgica O(k) de Stock en Bodega + Broadcast L1 + FEFO RPC/Outbox
    let stockDescontado = false;
    const surgicalDeltas: SurgicalStockDelta[] = [];
    const broadcastTargets: Array<{ sku: string; matchedKey: string }> = [];
    const currentStockSnapshot = useInventoryStore.getState().stock;
    const { matchedKey: whMatchedKey, bucket: whBucket } = resolveWarehouseStockBucket(
      currentStockSnapshot,
      whDescriptor,
      bodegas
    );

    for (const item of input.items) {
      const catalogProduct = invState.products.find(
        (p) => p.id === item.productoId || p.sku === item.sku
      );
      if (catalogProduct?.control_inventario === false) continue;

      if (
        allowTestShiftFallback &&
        !catalogProduct &&
        whBucket[item.sku] === undefined &&
        whBucket[item.productoId] === undefined &&
        Object.keys(whBucket).length === 0
      ) {
        continue;
      }

      surgicalDeltas.push({
        sku: item.sku,
        productoId: item.productoId,
        bodegaKey: resolvedWh.canonicalKey,
        deltaActual: -Number(item.cantidad),
      });
      broadcastTargets.push({ sku: item.sku, matchedKey: whMatchedKey });
    }

    if (surgicalDeltas.length > 0) {
      useInventoryStore.getState().applySurgicalStockUpdate(surgicalDeltas);
      stockDescontado = true;
      const latestStock = useInventoryStore.getState().stock;
      for (const target of broadcastTargets) {
        broadcastL1StockMutation(
          target.sku,
          target.matchedKey,
          latestStock[target.matchedKey]?.[target.sku] ?? 0
        );
      }
    }

    // Sincronización FEFO remota con fallback a Outbox para ventas directas (sin comanda)
    if (!isTestEnvironment() && !prefactura) {
      for (const item of input.items) {
        const catalogProduct = invState.products.find(
          (p) => p.id === item.productoId || p.sku === item.sku
        );
        if (catalogProduct?.control_inventario === false) continue;

        try {
          const sb = getSupabaseClient();
          const { error } = await sb.rpc('rpc_pos_sync_fefo', {
            p_tenant_id: resolveTenantUuid(tenantId),
            p_branch_id: resolveTenantUuid(tenantId),
            p_warehouse_id: resolvedWh.bodegaUuid,
            p_sku: item.sku,
            p_sold_quantity: Number(item.cantidad),
            p_actor_id: resolveActorUuid(actorId),
            p_reference_id: toCanonicalUuid(ventaId, 'pedidos'),
            p_notes: `Venta ${consecutivoFactura} (${input.origen})`,
          });
          if (error) throw error;
        } catch {
          await useOutboxSyncStore
            .getState()
            .encolarTransaccion('ACTUALIZACION_STOCK_DELTA', `${ventaId}:${item.sku}`, {
              tenantId,
              warehouseId: resolvedWh.bodegaUuid,
              bodegaNombre: resolvedWh.bodegaNombre,
              sku: item.sku,
              delta: -Number(item.cantidad),
              referenciaId: ventaId,
            })
            .catch(() => {});
        }
      }
    }

    // 10. (c) Kardex Contable (kardex_movements) & Movimientos de Inventario (useMovementStore)
    let kardexRegistrado = false;
    const nowIso = new Date().toISOString();
    const tipoKardex =
      input.origen === 'B2B_ORDER' || input.origen === 'POS_B2B_INLINE'
        ? 'SALIDA_DESPACHO_B2B'
        : 'SALIDA_VENTA_POS';

    let cogsTotal = 0;
    for (const item of input.items) {
      const catalogProduct = invState.products.find(
        (p) => p.id === item.productoId || p.sku === item.sku
      );
      if (catalogProduct?.control_inventario === false) continue;

      const costoUnit = Number(item.costoUnitario ?? catalogProduct?.precio_compra ?? 0);
      cogsTotal += Math.round(Number(item.cantidad) * costoUnit);

      useMovementStore.getState().addMovimiento({
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId,
        timestamp: nowIso,
        tipo: tipoKardex === 'SALIDA_VENTA_POS' ? 'SALIDA_VENTA_POS' : 'VENTA',
        sku: item.sku,
        nombreProducto: item.nombre,
        bodegaOrigen: resolvedWh.bodegaUuid,
        cantidad: Number(item.cantidad),
        lote: item.loteId || 'VENTA',
        referenciaId: ventaId,
        referenciaTipo: input.origen,
        actor: input.cajeroNombre || input.vendedorNombre || actorId,
        notas: `${input.origen} ${consecutivoFactura} - ${input.clienteNombre || 'Consumidor Final'}`,
      });

      const kRes = registrarMovimientoKardex({
        tenantId,
        fecha: nowIso,
        producto_id: item.productoId,
        sku: item.sku,
        nombre_producto: item.nombre,
        tipo_movimiento: tipoKardex,
        cantidad_kg: Number(item.cantidad),
        costo_unitario: costoUnit,
        costo_total: Math.round(Number(item.cantidad) * costoUnit),
        documento_referencia: consecutivoFactura,
        usuario_responsable: input.cajeroNombre || input.vendedorNombre || 'Sistema',
        bodega_id: resolvedWh.bodegaId,
        bodega_nombre: resolvedWh.bodegaNombre,
        lote_id: item.loteId,
        notas: `Venta ${consecutivoFactura} (${input.origen})`,
      });
      if (!kRes.error) {
        kardexRegistrado = true;
      }
    }

    // 11. (d) Persistencia canónica de la Venta en useOrderStore
    const isPureCredit = creditTotal > 0 && cashNetRecorded === 0 && bankTotal === 0;
    const ventaRecord: Pedido & Record<string, any> = {
      id: ventaId,
      tenantId,
      numeroPedido: consecutivoFactura,
      consecutivoInterno: consecutivoFactura,
      fecha: nowIso,
      origen: 'VISITA',
      canalOrigen: input.origen,
      clienteId: input.clienteId || 'consumidor-final',
      clienteNombre: input.clienteNombre || 'Consumidor Final',
      clienteIdentificacion: input.clienteIdentificacion || '22222222',
      bodegaId: resolvedWh.bodegaId,
      bodegaNombre: resolvedWh.bodegaNombre,
      branch_id: resolveTenantUuid(tenantId) || tenantId,
      vendedorId: input.vendedorId,
      vendedorNombre: input.vendedorNombre || 'Vendedor',
      cajeroId: actorId,
      cajeroNombre: input.cajeroNombre || input.vendedorNombre || 'Cajero',
      formaPago: isPureCredit ? 'CREDITO' : 'CONTADO',
      metodoPago: pagos.length > 1 ? 'MIXTO' : isPureCredit ? 'CREDITO' : 'CONTADO',
      tipoEntrega: input.origen === 'B2B_ORDER' ? 'EN_RUTA' : 'RECOGE',
      fechaEntrega: nowIso.split('T')[0],
      jornada: 'MANANA',
      estado: 'PAGADO',
      observaciones: input.observaciones || '',
      lineas: input.items.map((it) => ({
        productoId: it.productoId,
        sku: it.sku,
        nombre: it.nombre,
        cantidadSolicitada: it.cantidad,
        cantidadAlistada: it.cantidad,
        cantidadDespachada: it.cantidad,
        estadoLinea: 'COMPLETO' as const,
        precioPactado: it.precioFinal,
        totalLinea: it.subtotal,
        unidadMedida: normalizeUnidadPedido(it.unidad),
      })),
      items: input.items.map((it) => ({
        productoId: it.productoId,
        sku: it.sku,
        nombre: it.nombre,
        cantidad: it.cantidad,
        precioUnitario: it.precioFinal,
        descuento: it.descuentoPct || 0,
        subtotal: it.subtotal,
      })),
      subtotal: input.subtotal,
      descuentoGlobalPct: 0,
      descuentoGlobalValor: input.descuentoTotal,
      descuento: input.descuentoTotal,
      total: input.totalFinal,
      totalFinal: input.totalFinal,
      montoPagadoEfectivo: cashNetRecorded,
      montoPagadoTransferencia: transferTotal,
      montoPagadoTarjeta: cardTotal,
      montoPagadoCredito: creditTotal,
      cambioEntregado,
      requiereFacturaElectronica: Boolean(input.requiereFacturaElectronica),
      idempotencyKey: input.idempotencyKey,
      rutaId: null,
      facturacionElectronica: Boolean(input.requiereFacturaElectronica),
      idSiigo: null,
      inventarioDescontado: stockDescontado,
      actor: input.cajeroNombre || input.vendedorNombre || actorId,
    };

    useOrderStore.getState().addVenta(ventaRecord);

    try {
      const posOrders = localDb.loadForTenant<any[]>('pos_orders', tenantId, []);
      localDb.saveForTenant('pos_orders', tenantId, [ventaRecord, ...posOrders]);
    } catch {
      // Ignorar si excede cuota
    }

    // 12. (e) Registro en Turno de Caja (omitiendo CREDITO para no inflar gaveta)
    let cajaRegistrada = false;
    if (activeTurno && (cashNetRecorded > 0 || bankTotal > 0)) {
      cashService.syncTurnoRemoto?.(activeTurno);
      if (cashNetRecorded > 0) {
        const res = cashService.registrarMovimiento(
          activeTurno.id,
          activeTurno.cajaId,
          'INGRESO_VENTA',
          'EFECTIVO',
          cashNetRecorded,
          `Venta ${consecutivoFactura} (${input.origen})`,
          ventaId,
          actorId
        );
        if (!res.error) cajaRegistrada = true;
      }
      if (cardTotal > 0) {
        const res = cashService.registrarMovimiento(
          activeTurno.id,
          activeTurno.cajaId,
          'INGRESO_VENTA',
          'DATAFONO',
          cardTotal,
          `Venta ${consecutivoFactura} Datáfono`,
          ventaId,
          actorId
        );
        if (!res.error) cajaRegistrada = true;
      }
      if (transferTotal > 0) {
        const res = cashService.registrarMovimiento(
          activeTurno.id,
          activeTurno.cajaId,
          'INGRESO_VENTA',
          'TRANSFERENCIA',
          transferTotal,
          `Venta ${consecutivoFactura} Digital/Transferencia`,
          ventaId,
          actorId
        );
        if (!res.error) cajaRegistrada = true;
      }

      const refreshedTurno = cashService.getTurnoActivo(activeTurno.cajaId);
      if (refreshedTurno) {
        useCashStore.getState().setTurnoActivo(refreshedTurno);
      }

      if (!isTestEnvironment()) {
        const enginePagos = pagos
          .filter((p) => p.metodoPago !== 'CREDITO' && Number(p.monto) > 0)
          .map((p) => {
            const metodoMapped =
              p.metodoPago === 'TRANSFERENCIA' || p.metodoPago === 'TARJETA'
                ? p.metodoPago === 'TARJETA'
                  ? 'DATAFONO'
                  : 'NEQUI'
                : p.metodoPago;
            return {
              metodo: metodoMapped as
                | 'EFECTIVO'
                | 'NEQUI'
                | 'DAVIPLATA'
                | 'QR_BANCOLOMBIA'
                | 'DATAFONO'
                | 'CREDITO',
              monto: p.metodoPago === 'EFECTIVO' ? cashNetRecorded : Number(p.monto),
            };
          });
        if (enginePagos.length > 0) {
          posCashEngineService
            .acumularVentaTurno(activeTurno.id, enginePagos, consecutivoFactura, tenantId)
            .catch(() => {});
        }
      }
    }

    // 13. (f) Registro en Cartera (AR) cuando existe monto a CREDITO
    let carteraRegistrada = false;
    let facturaCarteraId: string | undefined;
    if (creditTotal > 0) {
      facturaCarteraId = `CARTERA-${consecutivoFactura}`;
      const newAR: InvoiceAR = {
        id: facturaCarteraId,
        tenantId,
        clienteId: input.clienteId || input.clienteIdentificacion || 'c-generico',
        clienteNombre: input.clienteNombre || 'Consumidor Final',
        clienteIdentificacion: input.clienteIdentificacion || '22222222',
        fecha: nowIso,
        fechaVencimiento:
          input.fechaVencimiento ||
          new Date(Date.now() + (input.plazoDias || 30) * 86400000).toISOString().split('T')[0],
        observaciones:
          input.observaciones ||
          `Venta a crédito (${input.plazoDias || 30} días) · ${consecutivoFactura}`,
        total: creditTotal,
        saldo: creditTotal,
        pagado: 0,
        pagos: [],
      };
      useARStore.getState().addInvoice(newAR);
      carteraRegistrada = true;
    }

    // 14. (g) Asientos Contables de Partida Doble
    let contabilidadRegistrada = false;
    try {
      await accountingService.recordSaleJournalEntries({
        tenantId,
        referenceId: ventaId,
        branchId: resolvedWh.bodegaId,
        createdBy: input.cajeroNombre || input.vendedorNombre || actorId,
        description: `Venta ${consecutivoFactura} (${input.origen})`,
        cashAmount: cashNetRecorded,
        bankAmount: bankTotal,
        creditAmount: creditTotal,
        totalAmount: input.totalFinal,
        cogsAmount: cogsTotal,
      });
      const { useAccountingStore } = await import('../store/useAccountingStore');
      const { getLocalLedgerEntriesForTenant } = await import('./accountingService');
      const latestEntries = getLocalLedgerEntriesForTenant(tenantId);
      useAccountingStore.setState({ entries: latestEntries });
      contabilidadRegistrada = true;
    } catch (accErr) {
      console.warn('Advertencia registrando asiento contable de venta:', accErr);
    }

    // 15. Guardar llave de idempotencia
    if (input.idempotencyKey) {
      writeIdempotencyCache<CachedIdempotencyRecord>(idempStorageKey, input.idempotencyKey, {
        ventaId,
        consecutivoFactura,
        facturaCarteraId,
        turnoId: activeTurno?.id,
        cambioEntregado,
      });
    }

    return {
      ok: true,
      ventaId,
      consecutivoFactura,
      facturaCarteraId,
      prefacturaId: input.prefacturaId,
      turnoId: activeTurno?.id,
      cambioEntregado,
      stockDescontado,
      kardexRegistrado,
      contabilidadRegistrada,
      carteraRegistrada,
      cajaRegistrada,
    };
  }

  public async descontarStockB2B(input: DescontarStockB2BInput): Promise<DescontarStockB2BResult> {
    const tenantId = (input.tenantId || '').trim();
    const idempKey = (input.idempotencyKey || '').trim();
    if (tenantId && idempKey) {
      const lockKey = `${tenantId}::${idempKey}`;
      const existingFlight = this.inFlightB2BDeductions.get(lockKey);
      if (existingFlight) {
        return existingFlight;
      }
      const promise = this.executeDescontarStockB2B(input).finally(() => {
        this.inFlightB2BDeductions.delete(lockKey);
      });
      this.inFlightB2BDeductions.set(lockKey, promise);
      return promise;
    }
    return this.executeDescontarStockB2B(input);
  }

  private async executeDescontarStockB2B(input: DescontarStockB2BInput): Promise<DescontarStockB2BResult> {
    const tenantId = (input.tenantId || '').trim();
    if (!tenantId || !input.pedidoId || !input.items || input.items.length === 0) {
      return {
        ok: false,
        pedidoId: input.pedidoId,
        stockDescontado: false,
        kardexRegistrado: false,
        movimientosIds: [],
        error: 'Parámetros inválidos para descuento B2B.',
      };
    }

    const b2bIdempKey = getB2BIdempotencyStorageKey(tenantId);
    if (input.idempotencyKey) {
      const existing = readIdempotencyCache<DescontarStockB2BResult>(b2bIdempKey)[input.idempotencyKey];
      if (existing) {
        return existing;
      }
    }

    const whState = getWarehouseStateSafe();
    const bodegas = whState?.bodegas || [];
    const resolvedWh = resolveWarehouseKey(
      input.bodegaId || input.bodegaNombre || whState?.getPrimaryBodega?.(),
      bodegas
    );
    const invState = useInventoryStore.getState();
    const b2bWhDescriptor = { id: resolvedWh.bodegaId, nombre: resolvedWh.bodegaNombre };
    const allowTestFallback = input.isMockMode === true || isTestEnvironment();
    const hasTrackedInventory =
      Object.keys(invState.stock || {}).length > 0 || invState.products.length > 0;

    let updatedStock = { ...invState.stock };
    let stockDescontado = false;
    let kardexRegistrado = false;
    const movimientosIds: string[] = [];
    const nowIso = new Date().toISOString();
    const docRef = input.numeroPedido || input.pedidoId;

    for (const item of input.items) {
      const qty = Number(item.cantidad) || 0;
      if (qty <= 0) continue;

      const catalogProduct = invState.products.find(
        (p) =>
          p.id === item.productoId ||
          (item.sku && p.sku === item.sku) ||
          p.sku === item.productoId
      );
      const sku = item.sku || catalogProduct?.sku || item.productoId;

      if (catalogProduct?.control_inventario === false) continue;

      const { matchedKey, bucket } = resolveWarehouseStockBucket(updatedStock, b2bWhDescriptor, bodegas);
      const shouldMutate =
        !allowTestFallback ||
        hasTrackedInventory ||
        bucket[sku] !== undefined;

      if (shouldMutate && (catalogProduct || bucket[sku] !== undefined || !allowTestFallback)) {
        updatedStock = applyWarehouseStockDeltaImmutable(
          updatedStock,
          sku,
          -qty,
          b2bWhDescriptor,
          bodegas
        );
        stockDescontado = true;
        broadcastL1StockMutation(sku, matchedKey, updatedStock[matchedKey]?.[sku] ?? 0);
      }

      const movId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `mov-b2b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      movimientosIds.push(movId);

      useMovementStore.getState().addMovimiento({
        id: movId,
        tenantId,
        timestamp: nowIso,
        tipo: 'VENTA',
        sku,
        nombreProducto: item.nombre,
        bodegaOrigen: resolvedWh.bodegaUuid,
        cantidad: qty,
        lote: item.loteId || 'B2B-WMS',
        referenciaId: input.pedidoId,
        referenciaTipo: 'DESPACHO_B2B',
        actor: input.actorNombre || input.actorId,
        notas: input.observaciones || `Despacho B2B Pedido ${docRef}`,
      });

      const costoUnit = Number(item.costoUnitario ?? catalogProduct?.precio_compra ?? 0);
      const kRes = registrarMovimientoKardex({
        tenantId,
        fecha: nowIso,
        producto_id: item.productoId,
        sku,
        nombre_producto: item.nombre,
        tipo_movimiento: 'SALIDA_DESPACHO_B2B',
        cantidad_kg: qty,
        costo_unitario: costoUnit,
        costo_total: Math.round(qty * costoUnit),
        documento_referencia: docRef,
        usuario_responsable: input.actorNombre || input.actorId || 'Bodega WMS',
        bodega_id: resolvedWh.bodegaId,
        bodega_nombre: resolvedWh.bodegaNombre,
        lote_id: item.loteId,
        notas: input.observaciones || `Despacho B2B Pedido ${docRef}`,
      });
      if (!kRes.error) {
        kardexRegistrado = true;
      }

      if (!isTestEnvironment()) {
        try {
          const sb = getSupabaseClient();
          const { error } = await sb.rpc('rpc_pos_sync_fefo', {
            p_tenant_id: resolveTenantUuid(tenantId),
            p_branch_id: resolveTenantUuid(tenantId),
            p_warehouse_id: resolvedWh.bodegaUuid,
            p_sku: sku,
            p_sold_quantity: qty,
            p_actor_id: resolveActorUuid(input.actorId),
            p_reference_id: toCanonicalUuid(input.pedidoId, 'pedidos'),
            p_notes: input.observaciones || `Despacho B2B Pedido ${docRef}`,
          });
          if (error) throw error;
        } catch {
          await useOutboxSyncStore
            .getState()
            .encolarTransaccion('ACTUALIZACION_STOCK_DELTA', `${input.pedidoId}:${sku}`, {
              tenantId,
              warehouseId: resolvedWh.bodegaUuid,
              bodegaNombre: resolvedWh.bodegaNombre,
              sku,
              delta: -qty,
              referenciaId: input.pedidoId,
            })
            .catch(() => {});
        }
      }
    }

    if (stockDescontado) {
      await useInventoryStore.getState().setStockAsync(updatedStock);
    }

    const result: DescontarStockB2BResult = {
      ok: true,
      pedidoId: input.pedidoId,
      stockDescontado,
      kardexRegistrado,
      movimientosIds,
    };

    if (input.idempotencyKey) {
      writeIdempotencyCache<DescontarStockB2BResult>(b2bIdempKey, input.idempotencyKey, result);
    }

    return result;
  }
}

export const saleLifecycleService = new SaleLifecycleService();
