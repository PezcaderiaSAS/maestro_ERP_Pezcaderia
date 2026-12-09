/**
 * ============================================================================
 * LA PEZCADERIA ERP — SERVICIO DE NEGOCIO: PORTAL B2B HORECA
 * ============================================================================
 * Orquestador de catálogo personalizado por cliente, límites y validaciones
 * de cupo de crédito, pedidos con Catch Weight y motor de compras recurrentes.
 */

import { load, loadForTenant, saveForTenant } from './localDb';
import { useAuthStore } from '../store/useAuthStore';
import { useInventoryStore } from '../store/useInventoryStore';
import { useClientStore } from '../store/useClientStore';
import { useOrderStore } from '../store/useOrderStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { useOutboxSyncStore } from '../stores/useOutboxSyncStore';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore';
import { prefacturaService } from './prefacturaService';
import { supabaseRealtimePreventasService } from './supabaseRealtimePreventasService';
import { getSupabaseClient } from '../lib/supabase';
import { isValidUuid, resolveTenantUuid, toCanonicalUuid } from '../utils/canonicalUuid';
import { getWarehouseStockQuantity, resolveWarehouseKey, resolveWarehouseStockBucket } from '../utils/warehouseKeyResolver';
import { getTenantConfig } from '../config/tenantConfig';
import {
  filterClientsForTenant,
  filterProductsForTenant,
  getAvailableStockNeto,
  resolveNominalPieceWeightKg,
} from './b2bPricingHelper';
import {
  CreateB2BOrderInputSchema,
  B2BRecurringTemplateSchema,
} from '../../packages/validation-schemas/src/b2bCustomerPortal.schema';
import type {
  B2BCustomerProfile,
  B2BCatalogProductItem,
  B2BOrderRecord,
  B2BCreditStatus,
  B2BRecurringTemplate,
  CreateB2BOrderInput,
  B2BDeliverySchedule,
  B2BCartItem,
  B2BProductCut,
  B2BPackaging,
} from '../types/b2bCustomerPortal.types';

// Clientes semilla de respaldo para el canal HORECA
const DEFAULT_HORECA_CLIENTS: B2BCustomerProfile[] = [
  {
    id: 'cli-restaurante-mar',
    razonSocial: 'Restaurante Mar Gourmet S.A.S.',
    nombreComercial: 'Mar Gourmet',
    nit: '900123456-7',
    tipoPrecio: 'RESTAURANTE',
    cupoCreditoCop: 5000000,
    saldoCarteraPendienteCop: 1200000,
    cupoDisponibleCop: 3800000,
    plazoDiasPago: 15,
    direccionPrincipal: 'Calle 93 # 12-45, Bogotá',
    sucursales: [
      {
        id: 'suc-mar-norte',
        nombre: 'Sede Parque 93',
        direccion: 'Calle 93 # 12-45, Bogotá',
        telefono: '3109876543',
        ciudad: 'Bogotá',
      },
      {
        id: 'suc-mar-usaquen',
        nombre: 'Sede Usaquén',
        direccion: 'Carrera 6 # 119-14, Bogotá',
        telefono: '3112345678',
        ciudad: 'Bogotá',
      },
    ],
    activo: true,
  },
  {
    id: 'cli-hotel-grand',
    razonSocial: 'Grand Hotel & Suites Bogotá S.A.S.',
    nombreComercial: 'Grand Hotel',
    nit: '800987654-3',
    tipoPrecio: 'MAYORISTA',
    cupoCreditoCop: 10000000,
    saldoCarteraPendienteCop: 4500000,
    cupoDisponibleCop: 5500000,
    plazoDiasPago: 30,
    direccionPrincipal: 'Carrera 7 # 72-40, Bogotá',
    sucursales: [
      {
        id: 'suc-hotel-central',
        nombre: 'Cocina Central & Buffet',
        direccion: 'Carrera 7 # 72-40, Bogotá',
        telefono: '3205556677',
        ciudad: 'Bogotá',
      },
    ],
    activo: true,
  },
  {
    id: 'cli-cevicheria-muelle',
    razonSocial: 'Cevichería El Muelle del Pacífico',
    nombreComercial: 'El Muelle',
    nit: '901234567-8',
    tipoPrecio: 'RESTAURANTE',
    cupoCreditoCop: 2000000,
    saldoCarteraPendienteCop: 1950000,
    cupoDisponibleCop: 50000, // En alerta de sobregiro
    plazoDiasPago: 8,
    direccionPrincipal: 'Carrera 15 # 85-30, Bogotá',
    sucursales: [
      {
        id: 'suc-muelle-1',
        nombre: 'Local Zona Rosa',
        direccion: 'Carrera 15 # 85-30, Bogotá',
        ciudad: 'Bogotá',
      },
    ],
    activo: true,
  },
];

// Catálogo base de pescados y mariscos con calibres y cortes
const DEFAULT_PRODUCTS_CATALOG = [
  {
    productoId: 'prod-salmon-noruego',
    sku: 'SALM-NOR-01',
    nombre: 'Salmón Noruego Premium',
    especie: 'Salmo salar',
    categoria: 'Pescados Importados',
    precioBaseCop: 75000,
    modalidadVentaDefault: 'KILOGRAMOS_ESTIMADOS' as const,
    cortesDisponibles: [
      'FILETE_CON_PIEL',
      'FILETE_SIN_PIEL',
      'RODAJAS',
      'PORCIONES_CALIBRADAS',
      'ENTERO_EVISCERADO',
    ] as B2BProductCut[],
    empaquesDisponibles: [
      'CAJA_TERMICA_HIELO',
      'BOLSA_VACIO',
      'CANASTILLA_RETORNABLE',
    ] as B2BPackaging[],
    stockDisponibleKg: 120,
    origen: 'Noruega',
  },
  {
    productoId: 'prod-trucha-arcoiris',
    sku: 'TRUCH-ARC-01',
    nombre: 'Trucha Arcoiris Mariposa',
    especie: 'Oncorhynchus mykiss',
    categoria: 'Pescados Nacionales',
    precioBaseCop: 32000,
    modalidadVentaDefault: 'PIEZAS_FIJAS' as const,
    cortesDisponibles: [
      'ENTERO_EVISCERADO',
      'FILETE_CON_PIEL',
      'FILETE_SIN_PIEL',
    ] as B2BProductCut[],
    empaquesDisponibles: [
      'CAJA_TERMICA_HIELO',
      'BOLSA_VACIO',
    ] as B2BPackaging[],
    stockDisponibleKg: 85,
    stockDisponiblePiezas: 170,
    origen: 'Antioquia (Aguas Frías)',
  },
  {
    productoId: 'prod-robalo-filete',
    sku: 'ROB-FIL-01',
    nombre: 'Filete de Róbalo Blanco del Pacífico',
    especie: 'Centropomus undecimalis',
    categoria: 'Pescados Blancos',
    precioBaseCop: 58000,
    modalidadVentaDefault: 'KILOGRAMOS_ESTIMADOS' as const,
    cortesDisponibles: [
      'FILETE_SIN_PIEL',
      'PORCIONES_CALIBRADAS',
    ] as B2BProductCut[],
    empaquesDisponibles: [
      'CAJA_TERMICA_HIELO',
      'BOLSA_VACIO',
    ] as B2BPackaging[],
    stockDisponibleKg: 45,
    origen: 'Buenaventura (Pacífico)',
  },
  {
    productoId: 'prod-camaron-tigre',
    sku: 'CAM-TIG-U15',
    nombre: 'Camarón Tigre Gigante U15 Desvenado',
    especie: 'Penaeus monodon',
    categoria: 'Mariscos & Crustáceos',
    precioBaseCop: 62000,
    modalidadVentaDefault: 'KILOGRAMOS_ESTIMADOS' as const,
    cortesDisponibles: [
      'ENTERO_FRESCO',
      'OTRO_ESPECIAL',
    ] as B2BProductCut[],
    empaquesDisponibles: [
      'BOLSA_VACIO',
      'CAJA_TERMICA_HIELO',
    ] as B2BPackaging[],
    stockDisponibleKg: 60,
    origen: 'Tumaco (Cultivo Sostenible)',
  },
  {
    productoId: 'prod-atun-aleta-amarilla',
    sku: 'ATUN-AA-01',
    nombre: 'Lomo de Atún Aleta Amarilla Grado Sashimi',
    especie: 'Thunnus albacares',
    categoria: 'Atunes & Pelágicos',
    precioBaseCop: 82000,
    modalidadVentaDefault: 'KILOGRAMOS_ESTIMADOS' as const,
    cortesDisponibles: [
      'FILETE_SIN_PIEL',
      'PORCIONES_CALIBRADAS',
      'RODAJAS',
    ] as B2BProductCut[],
    empaquesDisponibles: [
      'BOLSA_VACIO',
      'CAJA_TERMICA_HIELO',
    ] as B2BPackaging[],
    stockDisponibleKg: 35,
    origen: 'Bahía Solano',
  },
];

function resolvePortalTenantId(explicitTenantId?: string): string {
  if (explicitTenantId && explicitTenantId.trim()) return explicitTenantId.trim();
  return useAuthStore.getState().activeTenant?.id || 'tenant-01';
}

function isRealAuthenticatedSession(): boolean {
  const auth = useAuthStore.getState();
  const isTestEnv = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test';
  return !isTestEnv && auth.status === 'authenticated' && Boolean(auth.activeTenant);
}

let b2bOrderSeqCounter = 1000;

function getNextB2BOrderSeq(tenantId: string, existingOrders: B2BOrderRecord[]): number {
  const seqKey = `pezcaderia_b2b_order_seq::${(tenantId || 'tenant-01').trim()}`;
  let persisted = b2bOrderSeqCounter;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(seqKey);
      if (raw) {
        const parsed = parseInt(raw, 10);
        if (Number.isFinite(parsed)) persisted = parsed;
      }
    }
  } catch {
    // Ignorar
  }
  let maxSeq = Math.max(b2bOrderSeqCounter, persisted);
  for (const ord of existingOrders) {
    const m = ord?.numeroPedido?.match(/^PED-B2B-(\d+)$/);
    if (m) {
      const seq = parseInt(m[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  b2bOrderSeqCounter = maxSeq + 1;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(seqKey, String(b2bOrderSeqCounter));
    }
  } catch {
    // Ignorar
  }
  return b2bOrderSeqCounter;
}

async function syncB2BOrderToSupabase(order: B2BOrderRecord, tenantId: string): Promise<void> {
  if (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test') return;
  try {
    const supabase = getSupabaseClient();
    const tenantUuid = resolveTenantUuid(tenantId);
    if (!supabase || !tenantUuid) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const authUid = sessionData?.session?.user?.id;
    if (!authUid) {
      if (useAuthStore.getState().status === 'authenticated') {
        const outbox = useOutboxSyncStore.getState();
        if (outbox.tenantId !== tenantId) outbox.setTenantId(tenantId);
        await outbox.encolarTransaccion('PEDIDO_B2B', order.id, order);
      }
      return;
    }

    const pedidoUuid = isValidUuid(order.id) ? order.id : toCanonicalUuid(order.id, 'pedidos');
    const clienteUuid = order.clienteId ? toCanonicalUuid(order.clienteId, 'clientes') : null;

    const { error } = await supabase.from('pedidos').upsert(
      {
        id: pedidoUuid,
        tenant_id: tenantUuid,
        legacy_id: order.id,
        numero_orden: order.numeroPedido,
        origen: 'PORTAL_B2B',
        cliente_id: clienteUuid,
        vendedor_id: authUid,
        forma_pago: order.formaPago === 'CREDITO_B2B' ? 'CREDITO' : 'CONTADO',
        tipo_entrega: 'EN_RUTA',
        fecha_entrega: order.fechaRequeridaEntrega,
        jornada: order.jornadaRequerida,
        estado: order.estado,
        subtotal: order.subtotalEstimadoCop,
        total: order.totalEstimadoCop,
        observaciones: order.instruccionesCocina || null,
        metadata: {
          clienteNombre: order.clienteNombre,
          nit: order.nit,
          sucursalEntrega: order.sucursalEntrega,
          direccionEntrega: order.direccionEntrega,
          lineas: order.lineas,
        },
      } as any,
      { onConflict: 'id' }
    );

    if (error) {
      const outbox = useOutboxSyncStore.getState();
      if (outbox.tenantId !== tenantId) outbox.setTenantId(tenantId);
      await outbox.encolarTransaccion('PEDIDO_B2B', order.id, order);
    }
  } catch {
    try {
      const outbox = useOutboxSyncStore.getState();
      if (outbox.tenantId !== tenantId) outbox.setTenantId(tenantId);
      await outbox.encolarTransaccion('PEDIDO_B2B', order.id, order);
    } catch {
      // Ignorar si store no inicializado
    }
  }
}

export const b2bCustomerPortalService = {
  /**
   * Obtiene la lista de todos los clientes HORECA habilitados en el ERP para el tenant activo.
   */
  obtenerClientesHoreca(tenantId?: string): B2BCustomerProfile[] {
    const resolvedTenantId = resolvePortalTenantId(tenantId);
    const activeTenant = useAuthStore.getState().activeTenant;
    const tenantRubro =
      resolvedTenantId === activeTenant?.id ? (activeTenant as any)?.rubro : undefined;
    const tenantConfig = getTenantConfig(resolvedTenantId, tenantRubro);

    const storeClientes = useClientStore.getState().clientes || [];
    const tenantGuardados = loadForTenant<any[]>('clientes', resolvedTenantId, []);
    const globalGuardados =
      tenantGuardados.length > 0 || storeClientes.length > 0 || isRealAuthenticatedSession()
        ? []
        : load<any[]>('clientes', []);
    const rawClientes =
      storeClientes.length > 0
        ? storeClientes
        : tenantGuardados.length > 0
        ? tenantGuardados
        : globalGuardados;

    const filtrados = filterClientsForTenant(
      rawClientes || [],
      resolvedTenantId,
      tenantRubro,
      tenantConfig.vertical
    );

    if (filtrados.length > 0) {
      return filtrados.map((c: any) => ({
        id: c.id,
        razonSocial: c.nombre || c.razonSocial,
        nombreComercial: c.nombreComercial || c.nombre,
        nit: c.identificacion || c.nit || '900000000-1',
        tipoPrecio: c.tipoPrecio || 'RESTAURANTE',
        cupoCreditoCop: c.cupoCredito ?? 3000000,
        saldoCarteraPendienteCop: c.saldoCarteraPendienteCop ?? c.cupoCreditoUsado ?? 0,
        cupoDisponibleCop:
          (c.cupoCredito ?? 3000000) - (c.saldoCarteraPendienteCop ?? c.cupoCreditoUsado ?? 0),
        plazoDiasPago: c.plazoDiasPago ?? 15,
        direccionPrincipal: c.direccion || 'Dirección Principal',
        sucursales: c.sucursales || [
          {
            id: `suc-${c.id}-1`,
            nombre: 'Sede Principal',
            direccion: c.direccion || 'Dirección Principal',
            ciudad: c.ciudad || 'Bogotá',
          },
        ],
        activo: c.activo !== false,
      }));
    }

    if (tenantConfig.vertical === 'hardware' || isRealAuthenticatedSession()) {
      return [];
    }

    return DEFAULT_HORECA_CLIENTS;
  },

  /**
   * Obtiene el perfil de un cliente HORECA por su ID.
   */
  obtenerPerfilCliente(clienteId: string, tenantId?: string): B2BCustomerProfile | null {
    const clientes = this.obtenerClientesHoreca(tenantId);
    return clientes.find((c) => c.id === clienteId) || null;
  },

  /**
   * Obtiene el catálogo de productos sincronizado con useInventoryStore.products (o respaldo base)
   * y precios preferenciales según el tipo de cliente.
   */
  obtenerCatalogoCliente(clienteId: string, tenantId?: string): B2BCatalogProductItem[] {
    const resolvedTenantId = resolvePortalTenantId(tenantId);
    const activeTenant = useAuthStore.getState().activeTenant;
    const tenantRubro =
      resolvedTenantId === activeTenant?.id ? (activeTenant as any)?.rubro : undefined;
    const tenantConfig = getTenantConfig(resolvedTenantId, tenantRubro);

    const cliente = this.obtenerPerfilCliente(clienteId, resolvedTenantId);
    const tipoPrecio = cliente?.tipoPrecio || 'RESTAURANTE';

    // Factor de descuento según tipo de precio (para respaldo)
    let factorPrecio = 1.0;
    if (tipoPrecio === 'RESTAURANTE') factorPrecio = 0.92;
    else if (tipoPrecio === 'MAYORISTA') factorPrecio = 0.85;
    else if (tipoPrecio === 'ESPECIAL') factorPrecio = 0.80;

    const invState = useInventoryStore.getState();
    const liveProducts = filterProductsForTenant(
      invState.products || [],
      resolvedTenantId,
      tenantRubro,
      tenantConfig.vertical
    ).filter((p) => p.activo !== false);

    if (liveProducts.length > 0) {
      return liveProducts.map((p: any) => {
        const defaultMatch = DEFAULT_PRODUCTS_CATALOG.find(
          (d) => d.sku === p.sku || d.productoId === p.id
        );
        const precioBase =
          Number(p.precio_venta_pos || p.precio_venta_restaurante || p.precio_venta_mayorista || 0);

        let precioPactado = precioBase;
        if (tipoPrecio === 'RESTAURANTE') {
          precioPactado =
            Number(p.precio_venta_restaurante) > 0
              ? Number(p.precio_venta_restaurante)
              : Math.round(precioBase * 0.92);
        } else if (tipoPrecio === 'MAYORISTA') {
          precioPactado =
            Number(p.precio_venta_mayorista) > 0
              ? Number(p.precio_venta_mayorista)
              : Math.round(precioBase * 0.85);
        } else if (tipoPrecio === 'ESPECIAL') {
          precioPactado =
            Number(p.precio_venta_especial) > 0
              ? Number(p.precio_venta_especial)
              : Math.round(precioBase * 0.80);
        }

        const { bucket: stockBucket } = resolveWarehouseStockBucket(invState.stock, 'Bodega Principal');
        const hasStockEntry = Object.prototype.hasOwnProperty.call(stockBucket, p.sku);
        const physical = getWarehouseStockQuantity(invState.stock, p.sku, 'Bodega Principal');
        const reserved = getWarehouseStockQuantity(invState.stockReserved, p.sku, 'Bodega Principal');
        const stockNeto = hasStockEntry
          ? Math.max(0, physical - reserved)
          : isRealAuthenticatedSession()
          ? 0
          : Number(p.stock_available ?? p.stock_total ?? defaultMatch?.stockDisponibleKg ?? 50);

        const pesoNominalPiezaKg = resolveNominalPieceWeightKg(p, 0.45);

        return {
          productoId: p.id,
          sku: p.sku,
          nombre: p.nombre,
          especie: p.metadata?.especie || defaultMatch?.especie || p.categoria || 'Producto del Mar',
          categoria: p.categoria || defaultMatch?.categoria || 'Pescados',
          precioBaseCop: precioBase,
          precioPactadoCop: Math.round(precioPactado),
          modalidadVentaDefault:
            p.unidadMedida === 'und' || p.metadata?.modalidadDefault === 'PIEZAS_FIJAS'
              ? ('PIEZAS_FIJAS' as const)
              : defaultMatch?.modalidadVentaDefault || ('KILOGRAMOS_ESTIMADOS' as const),
          cortesDisponibles:
            defaultMatch?.cortesDisponibles ||
            (['ENTERO_EVISCERADO', 'FILETE_CON_PIEL', 'FILETE_SIN_PIEL'] as B2BProductCut[]),
          empaquesDisponibles:
            defaultMatch?.empaquesDisponibles ||
            (['CAJA_TERMICA_HIELO', 'BOLSA_VACIO'] as B2BPackaging[]),
          stockDisponibleKg: stockNeto,
          stockDisponiblePiezas:
            p.unidadMedida === 'und' ? stockNeto : defaultMatch?.stockDisponiblePiezas,
          origen: p.metadata?.origen || defaultMatch?.origen || 'Colombia',
          pesoNominalPiezaKg,
          metadata: p.metadata,
        };
      });
    }

    if (tenantConfig.vertical === 'hardware' || isRealAuthenticatedSession()) {
      return [];
    }

    return DEFAULT_PRODUCTS_CATALOG.map((p) => {
      const precioPactado = Math.round(p.precioBaseCop * factorPrecio);
      return {
        ...p,
        precioPactadoCop: precioPactado,
      };
    });
  },

  /**
   * Obtiene el balance financiero y estado de cupo de crédito del cliente.
   */
  obtenerEstadoCartera(clienteId: string, tenantId?: string): B2BCreditStatus {
    const cliente = this.obtenerPerfilCliente(clienteId, tenantId);
    const cupoTotal = cliente?.cupoCreditoCop || 0;
    const saldoPendiente = cliente?.saldoCarteraPendienteCop || 0;
    const cupoDisponible = Math.max(0, cupoTotal - saldoPendiente);

    let estadoSemaforo: 'AL_DIA' | 'EN_ALERTA' | 'BLOQUEADO_MORA' = 'AL_DIA';
    if (cupoTotal > 0 && cupoDisponible / cupoTotal < 0.15) {
      estadoSemaforo = 'EN_ALERTA';
    }
    if (cupoDisponible <= 0 && cupoTotal > 0) {
      estadoSemaforo = 'BLOQUEADO_MORA';
    }

    return {
      cupoTotalCop: cupoTotal,
      saldoPendienteCop: saldoPendiente,
      cupoDisponibleCop: cupoDisponible,
      estadoSemaforo,
      facturasPendientesCount: saldoPendiente > 0 ? 2 : 0,
      diasPromedioPago: cliente?.plazoDiasPago || 15,
    };
  },

  /**
   * Crea un pedido B2B formal, aplicando validación Zod y bifurcación de cartera:
   * Si excede cupo -> 'PENDIENTE_APROBACION_CARTERA'.
   * Si cumple cupo -> 'CREADO' (inyección directa a Kanban de Alistamiento).
   */
  crearPedidoB2B(
    input: CreateB2BOrderInput,
    tenantId?: string
  ): { success: boolean; data?: B2BOrderRecord; error?: string } {
    const resolvedTenantId = resolvePortalTenantId(tenantId);

    // 1. Validación de esquema con Zod
    const validacion = CreateB2BOrderInputSchema.safeParse(input);
    if (!validacion.success) {
      const errorMsg = validacion.error.errors.map((e) => e.message).join(', ');
      return { success: false, error: errorMsg };
    }

    const data = validacion.data;
    const liveProducts = useInventoryStore.getState().products || [];

    // 2. Cálculo de subtotales por línea y peso nominal dinámico por SKU
    const lineasCalculadas: B2BCartItem[] = data.lineas.map((l) => {
      const subtotal = Math.round(l.cantidadSolicitada * l.precioPactadoCop);
      const matchedProduct = liveProducts.find(
        (p) => p.sku === l.sku || p.id === l.productoId
      );
      const nominalPieceWeight = resolveNominalPieceWeightKg(matchedProduct || l, 0.45);
      const pesoEstimado =
        l.modalidadVenta === 'KILOGRAMOS_ESTIMADOS'
          ? l.cantidadSolicitada
          : l.piezasEstimadas
          ? l.piezasEstimadas * nominalPieceWeight
          : l.cantidadSolicitada * nominalPieceWeight;

      return {
        ...l,
        subtotalCop: subtotal,
        pesoEstimadoTotalKg: Math.round(pesoEstimado * 1000) / 1000,
      };
    });

    const totalEstimado = lineasCalculadas.reduce((acc, l) => acc + l.subtotalCop, 0);

    // 3. Validación de cartera y crédito
    const cartera = this.obtenerEstadoCartera(data.clienteId, resolvedTenantId);
    let estadoInicial: B2BOrderRecord['estado'] = 'CREADO';

    if (data.formaPago === 'CREDITO_B2B' && totalEstimado > cartera.cupoDisponibleCop) {
      // Excedió cupo -> Pasa a cola de aprobación de crédito
      estadoInicial = 'PENDIENTE_APROBACION_CARTERA';
    }

    // 4. Creación del registro oficial de orden
    const ordenesExistentes = loadForTenant<B2BOrderRecord[]>('b2b_orders', resolvedTenantId, []);
    const nextSeq = getNextB2BOrderSeq(resolvedTenantId, ordenesExistentes);
    const consecutivo = String(nextSeq).padStart(4, '0');
    const nuevoPedido: B2BOrderRecord = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `b2b-order-${Date.now()}-${nextSeq}`,
      numeroPedido: `PED-B2B-${consecutivo}`,
      clienteId: data.clienteId,
      clienteNombre: data.clienteNombre,
      nit: data.nit,
      sucursalEntrega: data.sucursalEntrega,
      direccionEntrega: data.direccionEntrega,
      telefonoContacto: data.telefonoContacto,
      fechaCreacion: new Date().toISOString(),
      fechaRequeridaEntrega: data.fechaRequeridaEntrega,
      jornadaRequerida: data.jornadaRequerida,
      formaPago: data.formaPago,
      estado: estadoInicial,
      lineas: lineasCalculadas,
      subtotalEstimadoCop: totalEstimado,
      ivaEstimadoCop: 0, // Pescados y mariscos frescos exentos de IVA en Colombia
      totalEstimadoCop: totalEstimado,
      instruccionesCocina: data.instruccionesCocina,
    };

    // 5. Persistencia en historial de órdenes B2B namespaced por tenant + Supabase
    saveForTenant('b2b_orders', resolvedTenantId, [nuevoPedido, ...ordenesExistentes]);
    void syncB2BOrderToSupabase(nuevoPedido, resolvedTenantId);

    // 6. Inyección en el Tablero Kanban de Bodega namespaced por tenant si está aprobado
    if (estadoInicial === 'CREADO') {
      const quotations = loadForTenant<any[]>('quotations', resolvedTenantId, []);
      const quotationFormat = {
        id: nuevoPedido.id,
        tenantId: resolvedTenantId,
        numeroPedido: nuevoPedido.numeroPedido,
        clienteId: nuevoPedido.clienteId,
        cliente: nuevoPedido.clienteNombre,
        clienteNombre: nuevoPedido.clienteNombre,
        fecha: new Date().toLocaleDateString('es-CO'),
        estado: 'CREADO',
        total: nuevoPedido.totalEstimadoCop,
        totalFinal: nuevoPedido.totalEstimadoCop,
        subtotal: nuevoPedido.subtotalEstimadoCop,
        lineas: lineasCalculadas.map((l, idx) => ({
          id: `line-${nuevoPedido.id}-${idx}`,
          productoId: l.productoId,
          sku: l.sku,
          nombre: l.nombre,
          modalidadVenta: l.modalidadVenta === 'PIEZAS_FIJAS' ? 'CATCH_WEIGHT_PIEZAS' : 'CATCH_WEIGHT_KILOS',
          piezasSolicitadas: l.piezasEstimadas || 1,
          cantidadSolicitada: l.cantidadSolicitada,
          pesoEstimado: l.pesoEstimadoTotalKg,
          precioPactado: l.precioPactadoCop,
          totalLinea: l.subtotalCop,
          corte: l.corte,
          empaque: l.empaque,
        })),
      };
      const mergedQuotations = [quotationFormat, ...quotations];
      saveForTenant('quotations', resolvedTenantId, mergedQuotations);
      useOrderStore.getState().setQuotations((prev: any[]) => [quotationFormat, ...prev]);
    }

    return { success: true, data: nuevoPedido };
  },

  /**
   * Convierte un pedido del Portal B2B en una Preventa real persistida (`PENDIENTE_COBRO`)
   * con reserva de inventario Hard-Hold para recaudo en Caja Única.
   */
  async convertirPedidoAPrefactura(
    pedidoId: string,
    options?: {
      tenantId?: string;
      vendedorId?: string;
      vendedorNombre?: string;
      terminalId?: string;
      bodegaNombre?: string;
    }
  ): Promise<{ ok: boolean; codigoPreventa?: string; prefacturaId?: string; error?: string }> {
    const resolvedTenantId = resolvePortalTenantId(options?.tenantId);
    const ordenes = loadForTenant<B2BOrderRecord[]>('b2b_orders', resolvedTenantId, []);
    const pedido = ordenes.find((o) => o.id === pedidoId);
    if (!pedido) {
      return { ok: false, error: 'Pedido B2B no encontrado' };
    }
    if ((pedido as any).prefacturaId || pedido.estado !== 'CREADO') {
      return {
        ok: false,
        codigoPreventa: (pedido as any).codigoPreventa,
        prefacturaId: (pedido as any).prefacturaId,
        error: `El pedido #${pedido.numeroPedido} ya fue enviado a Caja POS (${(pedido as any).codigoPreventa || pedido.estado}).`,
      };
    }

    const currentUser = useAuthStore.getState().currentUser;
    const vendedorId = options?.vendedorId || currentUser?.id || 'usr-portal-b2b';
    const vendedorNombre = options?.vendedorNombre || currentUser?.nombre || 'Portal B2B HORECA';
    const whState = useWarehouseStore.getState();
    const resolvedWh = resolveWarehouseKey(
      options?.bodegaNombre || whState.getPrimaryBodega(),
      whState.bodegas
    );

    const res = await prefacturaService.emitirPrefactura(
      {
        tenantId: resolvedTenantId,
        vendedorId,
        vendedorNombre,
        vendedorCodigo: vendedorId,
        terminalId: options?.terminalId || 'PORTAL-B2B',
        clienteDocumento: pedido.nit,
        clienteNombre: pedido.clienteNombre,
        items: pedido.lineas.map((l) => ({
          productoId: l.sku || l.productoId,
          sku: l.sku,
          nombre: l.nombre,
          cantidad: l.cantidadSolicitada,
          precioLista: l.precioPactadoCop,
          descuentoPct: 0,
          modalidadVenta: l.modalidadVenta === 'KILOGRAMOS_ESTIMADOS' ? 'PESO_DIRECTO' : 'CATCH_WEIGHT_PIEZAS',
          pesoEstimado: l.pesoEstimadoTotalKg,
          corte: l.corte,
        })),
        observaciones: `Portal B2B #${pedido.numeroPedido} (${pedido.sucursalEntrega})`,
      },
      undefined,
      { bodegaId: resolvedWh.bodegaId, bodegaNombre: resolvedWh.bodegaNombre }
    );

    if (!res.ok || !res.prefactura) {
      return { ok: false, error: res.error || 'No se pudo emitir preventa para este pedido' };
    }

    const pref = res.prefactura;
    const updatedOrder: B2BOrderRecord & { prefacturaId?: string; codigoPreventa?: string } = {
      ...pedido,
      estado: 'EN_ALISTAMIENTO',
      prefacturaId: pref.id,
      codigoPreventa: pref.codigoPreventa,
    };
    const updatedOrders = ordenes.map((o) => (o.id === pedido.id ? updatedOrder : o));
    saveForTenant('b2b_orders', resolvedTenantId, updatedOrders);
    void syncB2BOrderToSupabase(updatedOrder, resolvedTenantId);

    void supabaseRealtimePreventasService.broadcastEvent({
      eventType: 'INSERT_PREVENTA',
      tenantId: resolvedTenantId,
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
    void useCashierKanbanStore.getState().cargarPreventas(resolvedTenantId);

    return { ok: true, codigoPreventa: pref.codigoPreventa, prefacturaId: pref.id };
  },

  /**
   * Obtiene el historial de pedidos de un cliente HORECA.
   */
  obtenerHistorialPedidos(clienteId: string, tenantId?: string): B2BOrderRecord[] {
    const resolvedTenantId = resolvePortalTenantId(tenantId);
    const ordenes = loadForTenant<B2BOrderRecord[]>('b2b_orders', resolvedTenantId, []);
    return ordenes.filter((o) => o.clienteId === clienteId);
  },

  /**
   * Obtiene las plantillas de pedidos recurrentes configuradas para el cliente.
   */
  obtenerPlantillasRecurrentes(clienteId: string, tenantId?: string): B2BRecurringTemplate[] {
    const resolvedTenantId = resolvePortalTenantId(tenantId);
    const templates = loadForTenant<B2BRecurringTemplate[]>(
      'b2b_recurring_templates',
      resolvedTenantId,
      []
    );
    const delCliente = templates.filter((t) => t.clienteId === clienteId);

    if (delCliente.length > 0) return delCliente;

    const activeTenant = useAuthStore.getState().activeTenant;
    const tenantRubro =
      resolvedTenantId === activeTenant?.id ? (activeTenant as any)?.rubro : undefined;
    const tenantConfig = getTenantConfig(resolvedTenantId, tenantRubro);
    if (tenantConfig.vertical === 'hardware' || isRealAuthenticatedSession()) {
      return [];
    }

    // Plantilla semilla predeterminada únicamente en modo demo/test pesquero sin sesión real
    const plantillaSemilla: B2BRecurringTemplate = {
      id: `tmpl-${clienteId}-1`,
      clienteId,
      nombrePlantilla: 'Suministro Pescados de Semana (Martes y Jueves)',
      diasSemana: ['MARTES', 'JUEVES'],
      jornadaEntrega: 'MANANA',
      activa: true,
      lineas: [
        {
          productoId: 'prod-salmon-noruego',
          sku: 'SALM-NOR-01',
          nombre: 'Salmón Noruego Premium',
          corte: 'FILETE_CON_PIEL',
          empaque: 'CAJA_TERMICA_HIELO',
          modalidadVenta: 'KILOGRAMOS_ESTIMADOS',
          cantidadSolicitada: 15,
          piezasEstimadas: 5,
          precioPactadoCop: 69000,
        },
        {
          productoId: 'prod-trucha-arcoiris',
          sku: 'TRUCH-ARC-01',
          nombre: 'Trucha Arcoiris Mariposa',
          corte: 'ENTERO_EVISCERADO',
          empaque: 'CAJA_TERMICA_HIELO',
          modalidadVenta: 'PIEZAS_FIJAS',
          cantidadSolicitada: 20,
          piezasEstimadas: 20,
          precioPactadoCop: 29000,
        },
      ],
    };

    saveForTenant('b2b_recurring_templates', resolvedTenantId, [plantillaSemilla]);
    return [plantillaSemilla];
  },

  /**
   * Guarda o actualiza una plantilla de compra recurrente.
   */
  guardarPlantillaRecurrente(
    template: B2BRecurringTemplate,
    tenantId?: string
  ): { success: boolean; data?: B2BRecurringTemplate; error?: string } {
    const resolvedTenantId = resolvePortalTenantId(tenantId);
    const validacion = B2BRecurringTemplateSchema.safeParse(template);
    if (!validacion.success) {
      return { success: false, error: validacion.error.errors.map((e) => e.message).join(', ') };
    }

    const data = validacion.data;
    const id = data.id || `tmpl-${Date.now()}`;
    const plantillaCompleta: B2BRecurringTemplate = { ...data, id };

    const existentes = loadForTenant<B2BRecurringTemplate[]>(
      'b2b_recurring_templates',
      resolvedTenantId,
      []
    );
    const filtradas = existentes.filter((t) => t.id !== id);
    saveForTenant('b2b_recurring_templates', resolvedTenantId, [plantillaCompleta, ...filtradas]);

    return { success: true, data: plantillaCompleta };
  },

  /**
   * Dispara una re-orden instantánea en 1 clic desde una plantilla guardada.
   */
  reordenarDesdePlantilla(
    plantillaId: string,
    fechaEntrega?: string,
    jornada?: B2BDeliverySchedule,
    tenantId?: string
  ): { success: boolean; data?: B2BOrderRecord; error?: string } {
    const resolvedTenantId = resolvePortalTenantId(tenantId);
    const templates = loadForTenant<B2BRecurringTemplate[]>(
      'b2b_recurring_templates',
      resolvedTenantId,
      []
    );
    const plantilla = templates.find((t) => t.id === plantillaId);

    if (!plantilla) {
      return { success: false, error: 'Plantilla de compra no encontrada' };
    }

    const cliente = this.obtenerPerfilCliente(plantilla.clienteId, resolvedTenantId);
    if (!cliente) {
      return { success: false, error: 'Cliente asociado a la plantilla no encontrado' };
    }

    const fechaRequerida = fechaEntrega || new Date().toISOString().split('T')[0];
    const sucursal = cliente.sucursales[0];

    return this.crearPedidoB2B(
      {
        clienteId: cliente.id,
        clienteNombre: cliente.razonSocial,
        nit: cliente.nit,
        sucursalEntrega: sucursal?.nombre || 'Sede Principal',
        direccionEntrega: sucursal?.direccion || cliente.direccionPrincipal,
        telefonoContacto: sucursal?.telefono,
        fechaRequeridaEntrega: fechaRequerida,
        jornadaRequerida: jornada || (plantilla.jornadaEntrega as any) || 'MANANA',
        formaPago: 'CREDITO_B2B',
        instruccionesCocina: `Generado automáticamente desde plantilla: ${plantilla.nombrePlantilla}`,
        lineas: plantilla.lineas,
      },
      resolvedTenantId
    );
  },

  /**
   * Obtiene la trazabilidad detallada de un pedido, incluyendo su estado WMS y remisión.
   */
  obtenerTrazabilidadPedido(pedidoId: string, tenantId?: string): B2BOrderRecord | undefined {
    const resolvedTenantId = resolvePortalTenantId(tenantId);
    const ordenes = loadForTenant<B2BOrderRecord[]>('b2b_orders', resolvedTenantId, []);
    return ordenes.find((o) => o.id === pedidoId);
  },
};
