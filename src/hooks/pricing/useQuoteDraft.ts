import { useState, useCallback, useEffect } from 'react';
import type React from 'react';
import { generateId } from '../../lib/utils';
import type { ClientPriceType, QuoteItem, QuoteEstadoTransition } from './pricing.types';
import { useQuoteLogistics } from './useQuoteLogistics';
import { useProductLineModal } from './useProductLineModal';
import { useQuoteCalculations } from './useQuoteCalculations';
import { useAuthStore } from '../../store/useAuthStore';
import { useOrderStore } from '../../store/useOrderStore';
import { useCashStore } from '../../store/useCashStore';
import { useWarehouseStore } from '../../store/useWarehouseStore';
import { useOutboxSyncStore } from '../../stores/useOutboxSyncStore';
import * as localDb from '../../services/localDb';
import { cashService } from '../../services/cashService';
import { saleLifecycleService } from '../../services/saleLifecycleService';
import { getSupabaseClient } from '../../lib/supabase';
import { isValidUuid, resolveTenantUuid, toCanonicalUuid } from '../../utils/canonicalUuid';
import { resolveWarehouseKey } from '../../utils/warehouseKeyResolver';

function getNextQuoteDraftSeq(tenantId: string): number {
  const safeTenant = (tenantId || 'tenant-01').trim();
  const seqStorageKey = `pezcaderia_quote_draft_seq::${safeTenant}`;
  let persistedSeq = 1000;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(seqStorageKey);
      if (raw) {
        const parsed = parseInt(raw, 10);
        if (Number.isFinite(parsed)) persistedSeq = parsed;
      }
    }
  } catch {
    // Ignorar
  }
  const existingQuotes = localDb.loadForTenant<any[]>('quotations', safeTenant, []);
  const year = new Date().getFullYear();
  const seqRegex = new RegExp(`^COT-${year}-(\\d+)$`);
  let maxSeq = persistedSeq;

  for (const q of existingQuotes) {
    const code = q?.no || q?.codigoCotizacion;
    if (typeof code !== 'string') continue;
    const match = code.match(seqRegex);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  const nextSeq = maxSeq + 1;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(seqStorageKey, String(nextSeq));
    }
  } catch {
    // Ignorar
  }
  return nextSeq;
}

function mergePreservingB2BServiceQuotes(tenantId: string, wizardAndPortalQuotes: any[]): any[] {
  const existing = localDb.loadForTenant<any[]>('quotations', tenantId, []);
  const seenIds = new Set(wizardAndPortalQuotes.filter((u) => u?.id).map((u) => u.id));
  const b2bServiceOnly = existing.filter(
    (q) => q && q.codigoCotizacion && !seenIds.has(q.id)
  );
  return [...wizardAndPortalQuotes, ...b2bServiceOnly];
}

async function persistQuoteToTenantAndSupabase(tenantId: string, updatedList: any[], targetQuote?: any): Promise<void> {
  try {
    localDb.saveForTenant('quotations', tenantId, mergePreservingB2BServiceQuotes(tenantId, updatedList));
  } catch {
    // Ignorar errores de almacenamiento
  }

  if (!targetQuote) return;
  if (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test') return;

  try {
    const supabase = getSupabaseClient();
    const tenantUuid = resolveTenantUuid(tenantId);
    if (!supabase || !tenantUuid) return;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session?.user?.id) return;

    const cotUuid = isValidUuid(targetQuote.id)
      ? targetQuote.id
      : toCanonicalUuid(String(targetQuote.id), 'cotizaciones');
    const clienteUuid = targetQuote.clienteId
      ? toCanonicalUuid(String(targetQuote.clienteId), 'clientes')
      : null;

    const { error } = await supabase.from('cotizaciones').upsert(
      {
        id: cotUuid,
        tenant_id: tenantUuid,
        legacy_id: String(targetQuote.id),
        no: targetQuote.no || String(targetQuote.id),
        cliente_id: clienteUuid,
        client_name: targetQuote.clientName || '',
        client_ident: targetQuote.clientIdent || '',
        client_type: targetQuote.clientType || 'POS',
        origen_pedido: targetQuote.origenPedido || 'WHATSAPP',
        factura_electronica: Boolean(targetQuote.facturaElectronica),
        forma_pago: targetQuote.formaPago || 'CREDITO',
        descuento_global: Number(targetQuote.descuentoGlobal || 0),
        subtotal: Number(targetQuote.subtotal || 0),
        descuentos: Number(targetQuote.descuentos || 0),
        total: Number(targetQuote.total || 0),
        estado: targetQuote.estado || 'Creado',
        observaciones: targetQuote.observaciones || null,
        fecha: targetQuote.fecha || new Date().toISOString(),
        vencimiento: targetQuote.vencimiento || null,
        logistica: targetQuote.logistica || null,
      } as any,
      { onConflict: 'id' }
    );

    if (error) {
      await useOutboxSyncStore.getState().encolarTransaccion('COTIZACION_B2B', targetQuote.id, targetQuote);
      return;
    }

    await supabase.from('cotizaciones_items').delete().eq('cotizacion_id', cotUuid);
    const items = Array.isArray(targetQuote.items) ? targetQuote.items : [];
    if (items.length > 0) {
      const itemRows = items.map((it: any) => ({
        tenant_id: tenantUuid,
        cotizacion_id: cotUuid,
        sku: String(it.sku || it.productoId || 'SKU-GEN'),
        nombre: String(it.nombre || 'Producto'),
        cantidad: Math.max(0.001, Number(it.cantidad || 1)),
        cantidad_real: it.cantidad_real !== undefined ? Number(it.cantidad_real) : null,
        precio: Math.max(0, Number(it.precio || 0)),
        descuento: Math.max(0, Number(it.descuento || 0)),
        detalle: String(it.detalle || ''),
        listo: Boolean(it.listo),
        es_devolucion: Boolean(it.esDevolucion),
        devolucion_id: String(it.devolucionId || ''),
      }));
      const { error: itemsErr } = await supabase.from('cotizaciones_items').insert(itemRows as any);
      if (itemsErr) {
        await useOutboxSyncStore.getState().encolarTransaccion('COTIZACION_B2B', targetQuote.id, targetQuote);
      }
    }
  } catch {
    try {
      await useOutboxSyncStore.getState().encolarTransaccion('COTIZACION_B2B', targetQuote.id, targetQuote);
    } catch {
      // Ignorar si store outbox no inicializado
    }
  }
}

export interface UseQuoteDraftProps {
  clientType: ClientPriceType;
  setClientType: React.Dispatch<React.SetStateAction<ClientPriceType>>;
  products: any[];
  clientes: any[];
  conductores: any[];
  userRole: string;
  setQuotations: (updater: (prev: any[]) => any[]) => void;
  publishEvent: (type: any, userRole: string, description: string, metadata?: any) => void;
  setStock: (updater: (prev: any) => any) => void;
  updateLastClientPrice: (clientKey: string, sku: string, price: number) => void;
  setQuoteSubTab: (tab: any) => void;
  getQuoteItemUnitPrice: (item: any) => number;
}

/**
 * Hook modular para la gestión del borrador de cotizaciones, ítems de producto,
 * wizard en 3 pasos, persistencia y transiciones de estado.
 */
export function useQuoteDraft({
  clientType,
  setClientType,
  products,
  clientes,
  conductores,
  userRole,
  setQuotations,
  publishEvent,
  setStock,
  updateLastClientPrice,
  setQuoteSubTab,
  getQuoteItemUnitPrice,
}: UseQuoteDraftProps) {
  // Estado de cliente y cotización
  const [clientName, setClientName] = useState('');
  const [clientIdent, setClientIdent] = useState('');
  const [quoteItems, setQuoteItems] = useState<QuoteItem[]>([]);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [origenPedido, setOrigenPedido] = useState('WHATSAPP');
  const [origenesDisponibles] = useState(['VISITA', 'LLAMADA', 'WHATSAPP']);
  const [nuevoOrigen, setNuevoOrigen] = useState('');
  const [facturaElectronica, setFacturaElectronica] = useState(false);
  const [formaPago, setFormaPago] = useState<'CREDITO' | 'CONTADO'>('CREDITO');
  const [quoteDiscountGlobal, setQuoteDiscountGlobal] = useState(0);
  const [quoteSearchTerm, setQuoteSearchTerm] = useState('');
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);

  // Submódulos desacoplados
  const logistics = useQuoteLogistics();
  const lineModal = useProductLineModal({ quoteItems, setQuoteItems });
  const calculations = useQuoteCalculations({
    quoteItems,
    quoteDiscountGlobal,
    getQuoteItemUnitPrice,
  });

  const activeTenantId = useAuthStore((s) => s.activeTenant?.id);

  // Hidratar cotizaciones aisladas por tenant (localDb + Supabase) preservando B2BQuotationService
  useEffect(() => {
    if (!activeTenantId) return;

    const localTenantQuotes = localDb.loadForTenant<any[]>('quotations', activeTenantId, []);
    const wizardQuotes = localTenantQuotes.filter((q) => q && !q.codigoCotizacion);
    if (wizardQuotes.length > 0) {
      setQuotations(() => wizardQuotes);
    }

    if (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test') return;

    const tenantUuid = resolveTenantUuid(activeTenantId);
    const supabase = getSupabaseClient();
    if (!supabase || !tenantUuid) return;

    void supabase.auth.getSession().then(async ({ data: sessionData }) => {
      if (!sessionData?.session?.user?.id) return;
      const { data: rows } = await supabase
        .from('cotizaciones')
        .select('*, cotizaciones_items(*)')
        .eq('tenant_id', tenantUuid)
        .is('deleted_at', null)
        .order('creado_en', { ascending: false })
        .limit(100);

      if (!Array.isArray(rows) || rows.length === 0) return;

      const latestLocal = localDb.loadForTenant<any[]>('quotations', activeTenantId, []);
      const b2bServiceIds = new Set(
        latestLocal.filter((lq) => lq && lq.codigoCotizacion).map((lq) => lq.id)
      );

      const mappedRemote = rows
        .filter((r: any) => {
          const rowId = r.legacy_id || r.id;
          if (b2bServiceIds.has(rowId)) return false;
          // Distinguir filas del cotizador/wizard (poseen client_type u origen_pedido) de B2BQuotationService
          return Boolean(r.client_type || r.origen_pedido || r.logistica);
        })
        .map((r: any) => ({
          id: r.legacy_id || r.id,
          tenantId: activeTenantId,
          no: r.no,
          clienteId: r.cliente_id,
          clientName: r.client_name,
          clientIdent: r.client_ident,
          clientType: r.client_type || 'POS',
          origenPedido: r.origen_pedido || 'WHATSAPP',
          facturaElectronica: Boolean(r.factura_electronica),
          formaPago: r.forma_pago || 'CREDITO',
          descuentoGlobal: Number(r.descuento_global || 0),
          subtotal: Number(r.subtotal || 0),
          descuentos: Number(r.descuentos || 0),
          total: Number(r.total || 0),
          estado: r.estado || 'Creado',
          observaciones: r.observaciones || '',
          fecha: r.fecha || '',
          vencimiento: r.vencimiento || '',
          logistica: r.logistica || undefined,
          items: Array.isArray(r.cotizaciones_items)
            ? r.cotizaciones_items.map((it: any) => ({
                sku: it.sku,
                nombre: it.nombre,
                cantidad: Number(it.cantidad || 1),
                cantidad_real: it.cantidad_real !== null && it.cantidad_real !== undefined ? Number(it.cantidad_real) : undefined,
                precio: Number(it.precio || 0),
                descuento: Number(it.descuento || 0),
                detalle: it.detalle || '',
                listo: Boolean(it.listo),
                esDevolucion: Boolean(it.es_devolucion),
                devolucionId: it.devolucion_id || '',
              }))
            : [],
        }));

      if (mappedRemote.length === 0) return;

      setQuotations((prev: any[]) => {
        const byId = new Map<string, any>();
        (prev || []).filter((p) => p?.id && !p.codigoCotizacion).forEach((p) => byId.set(p.id, p));
        mappedRemote.forEach((m) => m?.id && byId.set(m.id, m));
        const merged = Array.from(byId.values());
        localDb.saveForTenant('quotations', activeTenantId, mergePreservingB2BServiceQuotes(activeTenantId, merged));
        return merged;
      });
    });
  }, [activeTenantId, setQuotations]);

  // Guardar o actualizar cotización
  const handleSaveQuotation = useCallback(
    (callbacks: {
      onSuccess: (isEdit: boolean, no: string, estado: string) => void;
      onWarn: (title: string, text: string) => void;
    }) => {
      if (!clientName) {
        callbacks.onWarn('Falta Cliente', 'Ingrese el nombre o razón social del cliente.');
        return;
      }
      if (quoteItems.length === 0) {
        callbacks.onWarn('Sin productos', 'Añada al menos un producto al pedido.');
        return;
      }

      const activeTenantId = useAuthStore.getState().activeTenant?.id || 'tenant-01';
      const seqNum = editingQuoteId ? 0 : getNextQuoteDraftSeq(activeTenantId);
      const sequentialNo = `COT-${new Date().getFullYear()}-${String(seqNum).padStart(5, '0')}`;
      const normalizedIdent = (clientIdent || '').trim().toLowerCase();
      const normalizedName = (clientName || '').trim().toLowerCase();
      const clienteRegistrado = clientes.find(
        (c) =>
          (normalizedIdent && (c.identificacion || '').trim().toLowerCase() === normalizedIdent) ||
          (normalizedName && (c.nombre || '').trim().toLowerCase() === normalizedName)
      );

      let estadoCalculado = 'Creado';
      const normalizedRole = (userRole || '').trim().toLowerCase();
      if (normalizedRole === 'admin' || normalizedRole === 'bodega') {
        estadoCalculado = 'Listo';
      }

      const origenFinal = origenPedido === 'OTRO' ? nuevoOrigen : origenPedido;

      if (editingQuoteId) {
        let updatedTargetQuote: any = null;
        setQuotations((prev: any[]) => {
          const next = prev.map((q: any) => {
            if (q.id === editingQuoteId) {
              publishEvent(
                'QUOTE_STATUS_CHANGED',
                userRole,
                `Pedido ${q.no} editado y actualizado por ${userRole}`,
                { quoteId: q.id, total: Math.round(calculations.quoteTotalFinal) }
              );
              updatedTargetQuote = {
                ...q,
                tenantId: activeTenantId,
                clienteId: clienteRegistrado?.id || null,
                clientName,
                clientIdent,
                clientType,
                origenPedido: origenFinal,
                facturaElectronica,
                formaPago,
                descuentoGlobal: quoteDiscountGlobal,
                items: quoteItems.map((i) => ({
                  sku: i.product.sku,
                  nombre: i.product.nombre,
                  cantidad: i.cantidad,
                  precio: getQuoteItemUnitPrice(i),
                  descuento: i.descuento,
                  detalle: i.detalle || '',
                  listo: i.listo || false,
                  esDevolucion: i.esDevolucion || false,
                  devolucionId: i.devolucionId || '',
                  cantidad_real: (q.items?.find((x: any) => x.sku === i.product.sku) as any)?.cantidad_real,
                })),
                subtotal: calculations.quoteSubtotal,
                descuentos: calculations.quoteLineDiscountsTotal + calculations.quoteGlobalDiscountValue,
                total: Math.round(calculations.quoteTotalFinal),
                observaciones: logistics.observacionesPedido,
                logistica: {
                  tipoEntrega: logistics.logisticaTipo,
                  direccionEntrega:
                    logistics.logisticaTipo === 'RECOGEN'
                      ? 'Retira en Punto de Venta'
                      : logistics.logisticaDireccion,
                  fechaEntrega: logistics.logisticaFecha,
                  jornada: logistics.logisticaJornada,
                  conductorId: logistics.logisticaConductorId,
                  conductorNombre:
                    conductores.find((c) => c.id === logistics.logisticaConductorId)?.nombre || '',
                },
              };
              return updatedTargetQuote;
            }
            return q;
          });
          void persistQuoteToTenantAndSupabase(activeTenantId, next, updatedTargetQuote);
          return next;
        });
        const finalId = editingQuoteId;
        setEditingQuoteId(null);
        callbacks.onSuccess(true, finalId, estadoCalculado);
      } else {
        const newQuote = {
          id: generateId('q'),
          tenantId: activeTenantId,
          no: sequentialNo,
          clienteId: clienteRegistrado?.id || null,
          clientName,
          clientIdent,
          clientType,
          origenPedido: origenFinal,
          facturaElectronica,
          formaPago,
          descuentoGlobal: quoteDiscountGlobal,
          items: quoteItems.map((i) => ({
            sku: i.product.sku,
            nombre: i.product.nombre,
            cantidad: i.cantidad,
            precio: getQuoteItemUnitPrice(i),
            descuento: i.descuento,
            detalle: i.detalle || '',
            listo: i.listo || false,
            esDevolucion: i.esDevolucion || false,
            devolucionId: i.devolucionId || '',
          })),
          subtotal: calculations.quoteSubtotal,
          descuentos: calculations.quoteLineDiscountsTotal + calculations.quoteGlobalDiscountValue,
          total: Math.round(calculations.quoteTotalFinal),
          estado: estadoCalculado,
          observaciones: logistics.observacionesPedido,
          fecha: new Date().toLocaleDateString('es-CO'),
          vencimiento: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toLocaleDateString('es-CO'),
          logistica: {
            tipoEntrega: logistics.logisticaTipo,
            direccionEntrega:
              logistics.logisticaTipo === 'RECOGEN'
                ? 'Retira en Punto de Venta'
                : logistics.logisticaDireccion,
            fechaEntrega: logistics.logisticaFecha,
            jornada: logistics.logisticaJornada,
            conductorId: logistics.logisticaConductorId,
            conductorNombre:
              conductores.find((c) => c.id === logistics.logisticaConductorId)?.nombre || '',
          },
        };

        setQuotations((prev: any[]) => {
          const next = [newQuote, ...prev];
          void persistQuoteToTenantAndSupabase(activeTenantId, next, newQuote);
          return next;
        });

        publishEvent(
          'QUOTE_STATUS_CHANGED',
          userRole,
          `Nuevo pedido ${sequentialNo} creado en estado ${estadoCalculado} para ${clientName}`,
          { quoteId: newQuote.id, total: newQuote.total }
        );
        callbacks.onSuccess(false, sequentialNo, estadoCalculado);
      }

      // Reset
      setWizardStep(1);
      setClientName('');
      setClientIdent('');
      setOrigenPedido('WHATSAPP');
      setNuevoOrigen('');
      setFacturaElectronica(false);
      setFormaPago('CREDITO');
      setQuoteItems([]);
      setQuoteDiscountGlobal(0);
      logistics.resetLogistics();
      setQuoteSubTab('history');
    },
    [
      clientName,
      quoteItems,
      clientes,
      clientIdent,
      userRole,
      origenPedido,
      nuevoOrigen,
      editingQuoteId,
      calculations,
      facturaElectronica,
      formaPago,
      quoteDiscountGlobal,
      logistics,
      conductores,
      publishEvent,
      setQuotations,
      getQuoteItemUnitPrice,
      clientType,
      setQuoteSubTab,
    ]
  );

  const handleEditQuote = useCallback(
    (quote: any, callbacks: { onWarn: (title: string, text: string) => void }) => {
      if (quote.estado === 'Sold' || quote.estado === 'Facturado') {
        callbacks.onWarn('Acceso Denegado', 'No se puede editar un pedido que ya ha sido facturado o vendido.');
        return;
      }

      setEditingQuoteId(quote.id);
      setClientName(quote.clientName || '');
      setClientIdent(quote.clientIdent || '');
      setClientType(quote.clientType || 'POS');
      setOrigenPedido(quote.origenPedido || 'WHATSAPP');
      setFacturaElectronica(quote.facturaElectronica || false);
      setFormaPago(quote.formaPago || 'CREDITO');
      setQuoteDiscountGlobal(quote.descuentoGlobal || 0);

      logistics.setLogisticaTipo(quote.logistica?.tipoEntrega || 'EN_RUTA');
      logistics.setLogisticaDireccion(quote.logistica?.direccionEntrega || '');
      logistics.setLogisticaFecha(quote.logistica?.fechaEntrega || new Date().toISOString().split('T')[0]);
      logistics.setLogisticaJornada(quote.logistica?.jornada || 'MANANA');
      logistics.setLogisticaConductorId(quote.logistica?.conductorId || '');
      logistics.setObservacionesPedido(quote.observaciones || '');

      const loadedItems = (quote.items || []).map((item: any) => {
        const prod = products.find((p) => p.sku === item.sku);
        return {
          product: prod || {
            id: item.sku,
            sku: item.sku,
            nombre: item.nombre,
            precio_base: item.precio,
            precio_venta_pos: item.precio,
            precio_venta_restaurante: item.precio,
            precio_venta_mayorista: item.precio,
            categoria: 'Otros',
            activo: true,
            buffer_seguridad: 0,
            imagen: '',
          },
          cantidad: item.cantidad,
          descuento: item.descuento || 0,
          precioOverride: item.precio,
          detalle: item.detalle || '',
          listo: item.listo || false,
          esDevolucion: item.esDevolucion || false,
          devolucionId: item.devolucionId || '',
        };
      });

      setQuoteItems(loadedItems);
      setWizardStep(1);
      setQuoteSubTab('create');
    },
    [products, setQuoteSubTab, logistics, setClientType]
  );

  const handleTransitionQuote = useCallback(
    (
      quoteId: string,
      nuevoEstado: QuoteEstadoTransition,
      callbacks: { onSuccess: (estado: string) => void; onWarn: (title: string, text: string) => void }
    ) => {
      const role = (userRole || '').trim().toLowerCase();

      if (nuevoEstado === 'Approved') {
        if (role !== 'admin' && role !== 'administrativo' && role !== 'vendedor') {
          callbacks.onWarn(
            'Acceso Denegado',
            'Solo los roles de Super Administrador, Administrativo o Vendedor pueden aprobar pedidos.'
          );
          return;
        }
      }

      if (nuevoEstado === 'Sold') {
        if (role !== 'admin' && role !== 'administrativo' && role !== 'vendedor') {
          callbacks.onWarn(
            'Acceso Denegado',
            'Solo los roles de Super Administrador, Administrativo o Vendedor pueden facturar y completar ventas.'
          );
          return;
        }
      }

      if (nuevoEstado === 'Listo' || nuevoEstado === 'Pausado') {
        if (role !== 'admin' && role !== 'bodega' && role !== 'administrativo') {
          callbacks.onWarn(
            'Acceso Denegado',
            'Solo los roles de Super Administrador, Bodega o Administrativo pueden gestionar el alistamiento de pedidos.'
          );
          return;
        }
      }

      if (nuevoEstado === 'Sent' || nuevoEstado === 'Expired') {
        if (role !== 'admin' && role !== 'vendedor' && role !== 'administrativo') {
          callbacks.onWarn(
            'Acceso Denegado',
            'Solo los roles de Super Administrador, Vendedor o Administrativo pueden modificar la vigencia y envío del pedido.'
          );
          return;
        }
      }

      const activeTenantId = useAuthStore.getState().activeTenant?.id || 'tenant-01';

      if (nuevoEstado === 'Sold') {
        const storeQuotes = useOrderStore.getState().quotations || [];
        const localQuotes = localDb.loadForTenant<any[]>('quotations', activeTenantId, []);
        const targetQuote =
          storeQuotes.find((q: any) => q.id === quoteId) ||
          localQuotes.find((q: any) => q.id === quoteId);

        if (!targetQuote) {
          callbacks.onWarn('Pedido no encontrado', 'No se encontró la cotización para facturar.');
          return;
        }

        const currentUser = useAuthStore.getState().currentUser;
        const actorId = currentUser?.id || 'usr-pricing';
        const actorNombre = currentUser?.nombre || userRole || 'Asesor';
        const whState = useWarehouseStore.getState();
        const resolvedWh = resolveWarehouseKey(whState.getPrimaryBodega(), whState.bodegas);
        const cashState = useCashStore.getState();
        const activeTurno =
          (cashState.turnoActivo && cashState.turnoActivo.estado === 'ABIERTO'
            ? cashState.turnoActivo
            : null) ||
          cashService.getTurnos().find((t) => t.estado === 'ABIERTO') ||
          null;

        const saleItems = (targetQuote.items || [])
          .filter((it: any) => !it.esDevolucion && Number(it.cantidad_real ?? it.cantidad ?? 0) > 0)
          .map((it: any) => {
            const matchedProd = products.find((p) => p.sku === it.sku || p.id === it.sku);
            const qty = Number(it.cantidad_real !== undefined ? it.cantidad_real : it.cantidad || 1);
            const unitPrice = Number(it.precio || 0);
            const lineDiscount = Number(it.descuento || 0);
            return {
              productoId: matchedProd?.id || it.sku,
              sku: it.sku,
              nombre: it.nombre,
              cantidad: qty,
              precioLista: unitPrice,
              descuentoPct: 0,
              precioFinal: unitPrice,
              subtotal: Math.max(0, Math.round(unitPrice * qty - lineDiscount)),
              costoUnitario: Number(matchedProd?.precio_compra || 0),
              unidad: (matchedProd?.unidadMedida || 'kg') as any,
            };
          });

        const totalSale = Number(targetQuote.total || 0);
        const metodo = targetQuote.formaPago === 'CREDITO' ? 'CREDITO' : 'EFECTIVO';

        void (async () => {
          const saleRes = await saleLifecycleService.confirmarVentaUnificada({
            idempotencyKey: `quote-sold-${targetQuote.id}`,
            tenantId: activeTenantId,
            origen: 'POS_B2B_INLINE',
            bodegaId: resolvedWh.bodegaId,
            bodegaNombre: resolvedWh.bodegaNombre,
            cajaId: activeTurno?.cajaId,
            turnoId: activeTurno?.id,
            vendedorId: actorId,
            vendedorNombre: actorNombre,
            cajeroId: actorId,
            cajeroNombre: actorNombre,
            clienteId: targetQuote.clienteId || null,
            clienteNombre: targetQuote.clientName || 'Cliente B2B',
            clienteIdentificacion: targetQuote.clientIdent || '22222222',
            cotizacionId: targetQuote.id,
            items: saleItems,
            subtotal: Number(targetQuote.subtotal || totalSale),
            descuentoTotal: Number(targetQuote.descuentos || 0),
            totalFinal: totalSale,
            pagos: [{ metodoPago: metodo, monto: totalSale }],
            observaciones: `Cotización ${targetQuote.no} facturada`,
            requiereFacturaElectronica: Boolean(targetQuote.facturaElectronica),
            isMockMode: import.meta.env.MODE === 'test' ? undefined : false,
          });

          if (!saleRes.ok) {
            callbacks.onWarn('No se pudo facturar', saleRes.error || 'Error al registrar la venta.');
            return;
          }

          const clientKey = (targetQuote.clientIdent || targetQuote.clientName || '').trim().toLowerCase();
          (targetQuote.items || []).forEach((item: any) => {
            if (clientKey && item.sku) {
              updateLastClientPrice(clientKey, item.sku, item.precio);
            }
          });

          let transitionedQuote: any = null;
          setQuotations((prev: any[]) => {
            const next = prev.map((q: any) => {
              if (q.id === quoteId) {
                transitionedQuote = { ...q, estado: 'Sold', ventaId: saleRes.ventaId };
                return transitionedQuote;
              }
              return q;
            });
            void persistQuoteToTenantAndSupabase(activeTenantId, next, transitionedQuote);
            return next;
          });

          publishEvent(
            'QUOTE_STATUS_CHANGED',
            userRole,
            `Cotización ${targetQuote.no} cambió de estado ${targetQuote.estado} a Sold`,
            { quoteId, oldEstado: targetQuote.estado, nuevoEstado: 'Sold' }
          );
          publishEvent(
            'SALE_COMPLETED',
            userRole,
            `Cotización aprobada ${targetQuote.no} ha sido facturada (${saleRes.consecutivoFactura || 'Venta Realizada'})`,
            { quoteNo: targetQuote.no, clientName: targetQuote.clientName, total: totalSale }
          );
          callbacks.onSuccess('Sold');
        })();
        return;
      }

      let transitionedQuote: any = null;
      setQuotations((prev: any[]) => {
        const next = prev.map((q: any) => {
          if (q.id === quoteId) {
            publishEvent(
              'QUOTE_STATUS_CHANGED',
              userRole,
              `Cotización ${q.no} cambió de estado ${q.estado} a ${nuevoEstado}`,
              { quoteId, oldEstado: q.estado, nuevoEstado }
            );

            transitionedQuote = { ...q, estado: nuevoEstado };
            return transitionedQuote;
          }
          return q;
        });
        void persistQuoteToTenantAndSupabase(activeTenantId, next, transitionedQuote);
        return next;
      });

      callbacks.onSuccess(nuevoEstado);
    },
    [userRole, setQuotations, publishEvent, products, updateLastClientPrice]
  );

  return {
    clientType,
    setClientType,
    clientName,
    setClientName,
    clientIdent,
    setClientIdent,
    quoteItems,
    setQuoteItems,
    wizardStep,
    setWizardStep,
    origenPedido,
    setOrigenPedido,
    origenesDisponibles,
    nuevoOrigen,
    setNuevoOrigen,
    facturaElectronica,
    setFacturaElectronica,
    formaPago,
    setFormaPago,
    quoteDiscountGlobal,
    setQuoteDiscountGlobal,
    quoteSearchTerm,
    setQuoteSearchTerm,
    editingQuoteId,
    setEditingQuoteId,
    // Delegados de lineModal
    isProductModalOpen: lineModal.isProductModalOpen,
    setIsProductModalOpen: lineModal.setIsProductModalOpen,
    currentProductLine: lineModal.currentProductLine,
    setCurrentProductLine: lineModal.setCurrentProductLine,
    editingItemIndex: lineModal.editingItemIndex,
    setEditingItemIndex: lineModal.setEditingItemIndex,
    saveProductLine: lineModal.saveProductLine,
    removeProductLine: lineModal.removeProductLine,
    openAddItemModal: lineModal.openAddItemModal,
    openEditItemModal: lineModal.openEditItemModal,
    // Delegados de logistics
    logisticaTipo: logistics.logisticaTipo,
    setLogisticaTipo: logistics.setLogisticaTipo,
    logisticaDireccion: logistics.logisticaDireccion,
    setLogisticaDireccion: logistics.setLogisticaDireccion,
    logisticaFecha: logistics.logisticaFecha,
    setLogisticaFecha: logistics.setLogisticaFecha,
    logisticaJornada: logistics.logisticaJornada,
    setLogisticaJornada: logistics.setLogisticaJornada,
    logisticaConductorId: logistics.logisticaConductorId,
    setLogisticaConductorId: logistics.setLogisticaConductorId,
    observacionesPedido: logistics.observacionesPedido,
    setObservacionesPedido: logistics.setObservacionesPedido,
    // Cálculos
    quoteSubtotal: calculations.quoteSubtotal,
    quoteLineDiscountsTotal: calculations.quoteLineDiscountsTotal,
    quoteDevolucionesTotal: calculations.quoteDevolucionesTotal,
    quoteSubtotalAfterLineDiscounts: calculations.quoteSubtotalAfterLineDiscounts,
    quoteGlobalDiscountValue: calculations.quoteGlobalDiscountValue,
    quoteTotalFinal: calculations.quoteTotalFinal,
    // Manejadores de cotización
    handleSaveQuotation,
    handleEditQuote,
    handleTransitionQuote,
  };
}
