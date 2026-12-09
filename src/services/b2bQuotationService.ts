// src/services/b2bQuotationService.ts
// Servicio de Dominio para el Ciclo de Vida de Cotizaciones B2B y Conversión Atómica a Preventa POS (SPEC-040)

import type {
  B2BQuotation,
  B2BQuotationItem,
  QuotationStatus,
  QuotationToPosConversion,
} from '../types/b2bQuotation.types';
import type { Prefactura, ItemPrefacturaInput } from '../types/prefactura.types';
import { prefacturaService } from './prefacturaService';
import { supabaseRealtimePreventasService } from './supabaseRealtimePreventasService';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { useOutboxSyncStore } from '../stores/useOutboxSyncStore';
import { getSupabaseClient } from '../lib/supabase';
import { isValidUuid, resolveTenantUuid, toCanonicalUuid } from '../utils/canonicalUuid';
import * as localDb from './localDb';

export interface CrearCotizacionInput {
  tenantId: string;
  clienteId: string;
  asesorUsuarioId: string;
  items: B2BQuotationItem[];
  diasVigencia?: number;
  observaciones?: string;
  estadoInicial?: QuotationStatus;
}

export interface TotalesCotizacion {
  subtotal: number;
  totalDescuentos: number;
  totalImpuestos: number;
  totalGeneral: number;
}

export interface ConversionPosResultado {
  ok: boolean;
  cotizacion?: B2BQuotation;
  prefactura?: Prefactura;
  error?: string;
}

export class B2BQuotationService {
  // Almacén multi-tenant en memoria: `${tenantId}:${cotizacionId}`
  private cotizaciones = new Map<string, B2BQuotation>();
  private consecutivoContador = new Map<string, number>(); // `${tenantId}:${year}` -> contador
  private hydratedTenants = new Set<string>();

  private ensureHydrated(tenantId: string): void {
    if (!tenantId || this.hydratedTenants.has(tenantId)) return;
    this.hydratedTenants.add(tenantId);

    const persisted = localDb.loadForTenant<any[]>('quotations', tenantId, []);
    let maxSeq = 1000;
    const year = new Date().getFullYear();

    for (const cot of persisted) {
      if (!cot || !cot.id || !cot.codigoCotizacion) continue;
      const key = `${tenantId}:${cot.id}`;
      if (!this.cotizaciones.has(key)) {
        this.cotizaciones.set(key, cot as B2BQuotation);
      }
      const match = cot.codigoCotizacion?.match(new RegExp(`^COT-${year}-(\\d+)$`));
      if (match) {
        const seq = parseInt(match[1], 10);
        if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
      }
    }

    const seqKey = `${tenantId}:${year}`;
    const memSeq = this.consecutivoContador.get(seqKey) || 1000;
    if (maxSeq > memSeq) {
      this.consecutivoContador.set(seqKey, maxSeq);
    }
  }

  private persistTenant(tenantId: string): void {
    const lista: any[] = [];
    const seenIds = new Set<string>();
    for (const [key, cot] of this.cotizaciones.entries()) {
      if (key.startsWith(`${tenantId}:`)) {
        lista.push(cot);
        seenIds.add(cot.id);
      }
    }
    // Preservar registros del portal/wizard que comparten clave quotations::<tenantId>
    const existing = localDb.loadForTenant<any[]>('quotations', tenantId, []);
    for (const item of existing) {
      if (item && item.id && !seenIds.has(item.id) && !item.codigoCotizacion) {
        lista.push(item);
      }
    }
    localDb.saveForTenant('quotations', tenantId, lista);
  }

  private async syncQuotationToSupabase(cot: B2BQuotation): Promise<void> {
    if (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test') {
      return;
    }
    try {
      const supabase = getSupabaseClient();
      if (!supabase) return;
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session?.user?.id) return;

      const tenantUuid = resolveTenantUuid(cot.tenantId);
      if (!tenantUuid) return;
      const cotUuid = isValidUuid(cot.id) ? cot.id : toCanonicalUuid(cot.id, 'cotizaciones');
      const clienteUuid = cot.clienteId ? toCanonicalUuid(cot.clienteId, 'clientes') : null;

      const { error: headErr } = await supabase.from('cotizaciones').upsert(
        {
          id: cotUuid,
          tenant_id: tenantUuid,
          legacy_id: cot.id,
          no: cot.codigoCotizacion,
          cliente_id: clienteUuid,
          client_name: cot.clienteId,
          client_ident: cot.clienteId,
          subtotal: cot.subtotal,
          descuentos: cot.totalDescuentos,
          total: cot.totalGeneral,
          estado: cot.estado,
          observaciones: cot.observaciones || null,
          fecha: cot.fechaEmision,
          vencimiento: cot.fechaVencimiento,
        } as any,
        { onConflict: 'id' }
      );

      if (headErr) {
        await useOutboxSyncStore.getState().encolarTransaccion('COTIZACION_B2B', cot.id, cot);
        return;
      }

      if (cot.items.length > 0) {
        await supabase.from('cotizaciones_items').delete().eq('cotizacion_id', cotUuid);
        const rows = cot.items.map((it) => ({
          tenant_id: tenantUuid,
          cotizacion_id: cotUuid,
          sku: it.productoSku,
          nombre: it.nombre,
          cantidad: it.cantidad,
          precio: it.precioUnitarioPactado,
          descuento: Math.round(((it.precioUnitarioPactado * it.cantidad) * (it.descuentoPct || 0)) / 100),
          detalle: it.corte || '',
        }));
        await supabase.from('cotizaciones_items').insert(rows as any);
      }
    } catch {
      try {
        await useOutboxSyncStore.getState().encolarTransaccion('COTIZACION_B2B', cot.id, cot);
      } catch {
        // Ignorar si store outbox no inicializado
      }
    }
  }

  /**
   * Limpia el estado interno para pruebas unitarias TDD
   */
  public limpiarEstadoPruebas(): void {
    this.cotizaciones.clear();
    this.consecutivoContador.clear();
    this.hydratedTenants.clear();
    try {
      if (typeof localStorage !== 'undefined') {
        const prefix = `${localDb.DB_KEYS.quotations}::`;
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(prefix)) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => localDb.removeRaw(k));
      }
    } catch {
      // ignore storage errors in tests
    }
  }

  /**
   * Genera un código consecutivo único con formato COT-YYYY-XXXXX
   */
  public generarConsecutivo(tenantId: string): string {
    this.ensureHydrated(tenantId);
    const year = new Date().getFullYear();
    const key = `${tenantId}:${year}`;
    const actual = this.consecutivoContador.get(key) || 1000;
    const siguiente = actual + 1;
    this.consecutivoContador.set(key, siguiente);

    return `COT-${year}-${String(siguiente).padStart(5, '0')}`;
  }

  /**
   * Calcula los totales de la cotización con precisión aritmética (incluyendo Catch Weight)
   */
  public calcularTotales(items: B2BQuotationItem[]): TotalesCotizacion {
    let subtotalBruto = 0;
    let totalDescuentos = 0;
    let totalGeneral = 0;

    for (const item of items) {
      const esCatchWeight =
        item.modalidadVenta === 'CATCH_WEIGHT_PIEZAS' || item.modalidadVenta === 'PESO_DIRECTO';
      const cantidadFacturable =
        esCatchWeight && typeof item.pesoEstimado === 'number' && item.pesoEstimado > 0
          ? item.pesoEstimado
          : item.cantidad;
      const precioBrutoLinea = Math.round(cantidadFacturable * item.precioUnitarioPactado);
      const descuentoLinea = Math.round((precioBrutoLinea * (item.descuentoPct || 0)) / 100);
      const subtotalNeto = precioBrutoLinea - descuentoLinea;

      subtotalBruto += precioBrutoLinea;
      totalDescuentos += descuentoLinea;
      totalGeneral += subtotalNeto;
    }

    return {
      subtotal: Math.round(subtotalBruto),
      totalDescuentos: Math.round(totalDescuentos),
      totalImpuestos: 0, // En B2B estándar se maneja base o discriminado según régimen
      totalGeneral: Math.round(totalGeneral),
    };
  }

  /**
   * Crea una nueva cotización B2B con vigencia configurable
   */
  public async crearCotizacion(input: CrearCotizacionInput): Promise<B2BQuotation> {
    this.ensureHydrated(input.tenantId);
    const codigoCotizacion = this.generarConsecutivo(input.tenantId);
    const cotizacionId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : toCanonicalUuid(`${input.tenantId}:${codigoCotizacion}`, 'cotizaciones');
    const diasVigencia = input.diasVigencia ?? 15;

    const fechaEmision = new Date();
    const fechaVencimiento = new Date(fechaEmision);
    fechaVencimiento.setDate(fechaVencimiento.getDate() + diasVigencia);

    const totales = this.calcularTotales(input.items);

    const nuevaCotizacion: B2BQuotation = {
      id: cotizacionId,
      tenantId: input.tenantId,
      codigoCotizacion,
      clienteId: input.clienteId,
      asesorUsuarioId: input.asesorUsuarioId,
      estado: input.estadoInicial ?? 'EMITIDA',
      items: input.items,
      subtotal: totales.subtotal,
      totalDescuentos: totales.totalDescuentos,
      totalImpuestos: totales.totalImpuestos,
      totalGeneral: totales.totalGeneral,
      diasVigencia,
      fechaEmision: fechaEmision.toISOString(),
      fechaVencimiento: fechaVencimiento.toISOString(),
      observaciones: input.observaciones,
      createdAt: fechaEmision.toISOString(),
      updatedAt: fechaEmision.toISOString(),
    };

    const storageKey = `${input.tenantId}:${cotizacionId}`;
    this.cotizaciones.set(storageKey, nuevaCotizacion);
    this.persistTenant(input.tenantId);
    void this.syncQuotationToSupabase(nuevaCotizacion);

    return nuevaCotizacion;
  }

  /**
   * Obtiene una cotización por su identificador
   */
  public async obtenerCotizacionPorId(
    tenantId: string,
    cotizacionId: string
  ): Promise<B2BQuotation | null> {
    this.ensureHydrated(tenantId);
    const storageKey = `${tenantId}:${cotizacionId}`;
    return this.cotizaciones.get(storageKey) || null;
  }

  /**
   * Lista cotizaciones aplicando filtros opcionales de estado y cliente
   */
  public async listarCotizaciones(
    tenantId: string,
    filtro?: { estado?: QuotationStatus; clienteId?: string }
  ): Promise<B2BQuotation[]> {
    this.ensureHydrated(tenantId);

    if (typeof import.meta === 'undefined' || import.meta.env?.MODE !== 'test') {
      try {
        const supabase = getSupabaseClient();
        const tenantUuid = resolveTenantUuid(tenantId);
        if (supabase && tenantUuid) {
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData?.session?.user?.id) {
            const { data: rows } = await supabase
              .from('cotizaciones')
              .select('*, cotizaciones_items(*)')
              .eq('tenant_id', tenantUuid)
              .is('deleted_at', null)
              .order('creado_en', { ascending: false })
              .limit(100);

            if (Array.isArray(rows)) {
              for (const row of rows as any[]) {
                const id = row.legacy_id || row.id;
                const key = `${tenantId}:${id}`;
                const existing = this.cotizaciones.get(key);
                const remoteTs = new Date(row.actualizado_en || row.creado_en || 0).getTime();
                const localTs = existing ? new Date(existing.updatedAt || existing.createdAt || 0).getTime() : -1;
                if (row.no?.startsWith('COT-') && (!existing || remoteTs >= localTs)) {
                  const itemsRaw = Array.isArray(row.cotizaciones_items) ? row.cotizaciones_items : [];
                  this.cotizaciones.set(key, {
                    id,
                    tenantId,
                    codigoCotizacion: row.no,
                    clienteId: row.client_ident || row.client_name || 'Cliente B2B',
                    asesorUsuarioId: existing?.asesorUsuarioId || 'asesor',
                    estado: (row.estado || 'EMITIDA') as QuotationStatus,
                    convertidaPrefacturaId: existing?.convertidaPrefacturaId,
                    items: itemsRaw.map((it: any) => ({
                      id: it.id,
                      productoSku: it.sku,
                      nombre: it.nombre,
                      cantidad: Number(it.cantidad || 1),
                      precioUnitarioPactado: Number(it.precio || 0),
                      tarifaAplicada: 'MAYORISTA',
                      descuentoPct: 0,
                      subtotalItem: Number(it.total_linea ?? Number(it.cantidad || 1) * Number(it.precio || 0)),
                      corte: it.detalle || undefined,
                    })),
                    subtotal: Number(row.subtotal || 0),
                    totalDescuentos: Number(row.descuentos || 0),
                    totalImpuestos: 0,
                    totalGeneral: Number(row.total || 0),
                    diasVigencia: existing?.diasVigencia ?? 15,
                    fechaEmision: row.fecha || row.creado_en,
                    fechaVencimiento: row.vencimiento || new Date().toISOString(),
                    observaciones: row.observaciones || undefined,
                    createdAt: row.creado_en,
                    updatedAt: row.actualizado_en,
                  });
                }
              }
              this.persistTenant(tenantId);
            }
          }
        }
      } catch {
        // Fallback silencioso a datos locales
      }
    }

    const lista: B2BQuotation[] = [];

    for (const [key, cot] of this.cotizaciones.entries()) {
      if (key.startsWith(`${tenantId}:`)) {
        if (filtro?.estado && cot.estado !== filtro.estado) continue;
        if (filtro?.clienteId && cot.clienteId !== filtro.clienteId) continue;
        lista.push(cot);
      }
    }

    return lista.sort((a, b) => new Date(b.createdAt || '').getTime() - new Date(a.createdAt || '').getTime());
  }

  /**
   * Actualiza el estado del ciclo de vida de la cotización
   */
  public async actualizarEstado(
    tenantId: string,
    cotizacionId: string,
    nuevoEstado: QuotationStatus,
    observacion?: string
  ): Promise<B2BQuotation> {
    this.ensureHydrated(tenantId);
    const storageKey = `${tenantId}:${cotizacionId}`;
    const cot = this.cotizaciones.get(storageKey);

    if (!cot) {
      throw new Error(`Cotización ${cotizacionId} no encontrada`);
    }

    const updated: B2BQuotation = {
      ...cot,
      estado: nuevoEstado,
      updatedAt: new Date().toISOString(),
      observaciones: observacion
        ? cot.observaciones
          ? `${cot.observaciones} | ${observacion}`
          : observacion
        : cot.observaciones,
    };

    this.cotizaciones.set(storageKey, updated);
    this.persistTenant(tenantId);
    void this.syncQuotationToSupabase(updated);
    return updated;
  }

  /**
   * Convierte atómicamente una cotización B2B aprobada a Preventa POS (SPEC-037).
   * Genera el registro de preventa en el Kanban de Caja Central y reserva el inventario (Hard-Hold).
   */
  public async convertirAPreventaPOS(params: {
    cotizacionId: string;
    tenantId: string;
    bodegaId: string;
    vendedorId: string;
    vendedorNombre: string;
    terminalId: string;
    tipoPreventa?: QuotationToPosConversion['tipoPreventa'];
  }): Promise<ConversionPosResultado> {
    this.ensureHydrated(params.tenantId);
    const storageKey = `${params.tenantId}:${params.cotizacionId}`;
    const cotizacion = this.cotizaciones.get(storageKey);

    if (!cotizacion) {
      return { ok: false, error: 'Cotización no encontrada para el tenant especificado' };
    }

    if (cotizacion.estado === 'CONVERTIDA') {
      return {
        ok: false,
        error: `La cotización ${cotizacion.codigoCotizacion} ya fue convertida previamente a la preventa ${cotizacion.convertidaPrefacturaId}`,
      };
    }

    if (cotizacion.estado === 'RECHAZADA') {
      return {
        ok: false,
        error: `La cotización ${cotizacion.codigoCotizacion} fue rechazada y no puede ser procesada`,
      };
    }

    // Validación de vigencia
    const ahora = new Date();
    const fechaVence = new Date(cotizacion.fechaVencimiento);
    if (fechaVence.getTime() < ahora.getTime()) {
      cotizacion.estado = 'VENCIDA';
      cotizacion.updatedAt = ahora.toISOString();
      this.cotizaciones.set(storageKey, cotizacion);
      this.persistTenant(params.tenantId);
      return {
        ok: false,
        error: `La cotización ${cotizacion.codigoCotizacion} está vencida desde ${cotizacion.fechaVencimiento}`,
      };
    }

    // Mapear ítems a contrato de Preventa POS (SPEC-037) propagando Catch Weight
    const itemsPrefactura: ItemPrefacturaInput[] = cotizacion.items.map((it) => ({
      productoId: it.productoSku,
      sku: it.productoSku,
      nombre: it.nombre,
      cantidad: it.cantidad,
      precioLista: it.precioUnitarioPactado,
      descuentoPct: it.descuentoPct,
      supervisorPinAutorizado: true, // Cotización autorizada previamente
      modalidadVenta: it.modalidadVenta,
      pesoEstimado: it.pesoEstimado,
      calibreMinGramos: it.calibreMinGramos,
      calibreMaxGramos: it.calibreMaxGramos,
      corte: it.corte,
    }));

    // Emitir preventa con reserva inmediata de stock (Hard-Hold) en la bodega seleccionada
    const emisionRes = await prefacturaService.emitirPrefactura(
      {
        tenantId: params.tenantId,
        vendedorId: params.vendedorId,
        vendedorNombre: params.vendedorNombre,
        vendedorCodigo: params.vendedorId,
        terminalId: params.terminalId,
        clienteDocumento: cotizacion.clienteId,
        clienteNombre: `Cliente B2B (${cotizacion.clienteId})`,
        items: itemsPrefactura,
        observaciones: `Conversión desde Cotización ${cotizacion.codigoCotizacion}. Ref: ${cotizacion.observaciones || 'N/A'}`,
      },
      undefined,
      { bodegaId: params.bodegaId }
    );

    if (!emisionRes.ok || !emisionRes.prefactura) {
      return {
        ok: false,
        error: emisionRes.error || 'Error al emitir preventa en caja POS',
      };
    }

    // Actualizar cotización a CONVERTIDA y enlazar ID de preventa
    const updatedCot: B2BQuotation = {
      ...cotizacion,
      estado: 'CONVERTIDA',
      convertidaPrefacturaId: emisionRes.prefactura.id,
      updatedAt: new Date().toISOString(),
    };
    this.cotizaciones.set(storageKey, updatedCot);
    this.persistTenant(params.tenantId);
    void this.syncQuotationToSupabase(updatedCot);

    const pref = emisionRes.prefactura;
    void supabaseRealtimePreventasService.broadcastEvent({
      eventType: 'INSERT_PREVENTA',
      tenantId: params.tenantId,
      prefacturaId: pref.id,
      codigoPreventa: pref.codigoPreventa,
      vendedorId: pref.vendedorId,
      vendedorNombre: pref.vendedorNombre,
      terminalId: pref.terminalId,
      clienteDocumento: pref.clienteDocumento,
      clienteNombre: pref.clienteNombre,
      estado: pref.estado,
      total: pref.total,
      itemsCount: pref.items.length,
      timestamp: pref.createdAt,
    });
    void useCashierKanbanStore.getState().cargarPreventas(params.tenantId);

    return {
      ok: true,
      cotizacion: updatedCot,
      prefactura: pref,
    };
  }
}

export const b2bQuotationService = new B2BQuotationService();

