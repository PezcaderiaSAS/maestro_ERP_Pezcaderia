import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Plus, X, Check, CreditCard, FileText, Truck, RefreshCw, AlertTriangle, AlertCircle, Menu, Trash2, Edit2, UserCheck, Search, ShoppingCart, Zap, Receipt } from 'lucide-react';
import Swal from 'sweetalert2';
import { AppRouteId } from '../routes/AppRoute';
import type { Product, Cliente, Venta, Conductor, DevolucionPedido } from '../types/erp.types';
import type { DynamicField } from '../store/useDynamicFieldStore';
import type { MovimientoInventario } from '../store/useMovementStore';
import { generateId, toTitleCase } from '../lib/utils';
import type { InvoiceAR } from './ARView';
import OrderKanbanView from './OrderKanbanView.tsx';
import { usePOSCart } from '../hooks/usePOSCart.ts';
import { DiscountPanel } from './pos/components/DiscountPanel.tsx';
import { PaymentPanel, type MetodoCobroPos } from './pos/components/PaymentPanel.tsx';
import { BalanzaButton } from './pos/components/BalanzaButton.tsx';
import { TicketBuilder } from './pos/components/TicketBuilder.tsx';
import { CartPanel } from './pos/components/CartPanel.tsx';
import { InternalQueueTicker } from './pos/components/InternalQueueTicker.tsx';
import { DespachoNotasModal } from './pos/components/DespachoNotasModal.tsx';
import { LiveComandasQueuePanel } from './pos/components/LiveComandasQueuePanel.tsx';
import { DirectCashierCheckoutPanel } from './pos/components/DirectCashierCheckoutPanel.tsx';
import { VendorTicketSidebar, type VendorTicket, type EstadoTicket } from '../components/pos/VendorTicketSidebar.tsx';
import { supabaseRealtimePreventasService } from '../services/supabaseRealtimePreventasService.ts';
import { ProductSearchPanel } from './pos/components/ProductSearchPanel.tsx';
import { POSMultivendorView } from './pos/components/POSMultivendorView.tsx';
import { buildAllProductsStockMap, getProductBodegaStock } from './pos/posWarehouseStock.utils.ts';
import { ferreteriaJosaseService } from '../services/ferreteriaJosaseService.ts';
import { AperturaCajaModal } from './pos/components/AperturaCajaModal.tsx';
import { RetiroParcialModal } from './pos/components/RetiroParcialModal.tsx';
import { RestockRequestModal } from './inventory/components/RestockRequestModal.tsx';
import { PendingOrdersDrawer, type PendingOrderComanda } from './pos/components/PendingOrdersDrawer.tsx';
import { SupervisorPinModal, type SupervisorAuthResult } from './pos/components/SupervisorPinModal.tsx';
import { CrearProductoRapidoModal } from './inventory/components/CrearProductoRapidoModal.tsx';
import { GlassCard } from '../components/layout/components/GlassCard.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EnterpriseDataTable, type EnterpriseColumn } from '../components/ui/EnterpriseDataTable.tsx';
import ArqueoCajaModal from './cash/components/ArqueoCajaModal.tsx';
import { cashService } from '../services/cashService.ts';
import { useWarehouseStore } from '../store/useWarehouseStore.ts';
import { useCashStore } from '../store/useCashStore.ts';
import { useInventoryStore } from '../store/useInventoryStore.ts';
import { useEmployeeStore, getActivePosSellers } from '../store/useEmployeeStore.ts';
import { useMultiVendorPosStore } from '../stores/useMultiVendorPosStore.ts';
import { getNetAvailableStock, formatInsufficientStockError } from '../services/stockAvailabilityService.ts';
import { useEventStore } from '../store/useEventStore.ts';
import { useAppStore } from '../store/useAppStore.ts';
import { useActionLogger } from '../hooks/useActionLogger.ts';
import { useClientStore } from '../store/useClientStore.ts';
import { useARStore } from '../store/useARStore.ts';
import { useOrderStore } from '../store/useOrderStore.ts';
import { useMovementStore } from '../store/useMovementStore.ts';
import { useReturnStore } from '../store/useReturnStore.ts';
import { useIntegrationStore } from '../store/useIntegrationStore.ts';
import { useDynamicFieldStore } from '../store/useDynamicFieldStore.ts';
import * as localDb from '../services/localDb.ts';
import { PosDraftService } from '../services/posDraftService.ts';
import { prefacturaService } from '../services/prefacturaService.ts';
import { useCashierKanbanStore } from '../stores/useCashierKanbanStore.ts';
import { useOutboxSyncStore } from '../stores/useOutboxSyncStore.ts';
import type { CartDraft } from '../types/pos.types.ts';
import { ejecutarAbastecimientoInmediato, validarAbastecimientoSucursal } from '../services/branchInventoryService.ts';
import { getInitials } from '../utils/roleMapper.ts';
import { UserSwitchModal } from '../components/layout/UserSwitchModal.tsx';
import { ManualWeightModal } from './pos/components/ManualWeightModal.tsx';
import { resolucionService } from '../services/resolucionService.ts';
import { SiigoQueueMonitorModal } from './pos/components/SiigoQueueMonitorModal.tsx';
import { useResolucionStore } from '../store/useResolucionStore.ts';
import { siigoPayloadMapper } from '../services/siigoPayloadMapper.ts';
import type { FacturaElectronicaRegistro } from '../types/resoluciones.types.ts';
import { useAuthStore } from '../store/useAuthStore';
import { getTenantConfig } from '../config/tenantConfig';
import { UnifiedPaymentModal } from './pos/components/payment/UnifiedPaymentModal.tsx';
import { saleLifecycleService } from '../services/saleLifecycleService.ts';
import { resolveWarehouseKey, resolveWarehouseStockBucket } from '../utils/warehouseKeyResolver.ts';

export const VENDEDORES_JOSASE = [
  { id: 'user-josase-01', nombre: 'DIEGO IVAN DIAZ ANAYA', corto: 'Diego Díaz' },
  { id: 'user-josase-02', nombre: 'LUIS EDUARDO BANQUEZ MEJIA', corto: 'Luis Banquez' },
  { id: 'user-josase-03', nombre: 'DAVID SANTIAGO PALLARES', corto: 'Santiago Pallares' },
  { id: 'user-josase-04', nombre: 'JUAN MANUEL MORA MORA', corto: 'Manuel Mora' },
  { id: 'user-josase-05', nombre: 'JEYMY KATERINE MONSALVE CACERES', corto: 'Jeymy Monsalve' },
];

interface CartItem {
  product: Product;
  cantidad: number | string;
  precioOverride?: number;
}

interface POSViewProps {
  handleCancelarPedidoDigital?: (logId: string) => void;
  handleAprobarPedidoManual?: (logId: string, modo: 'parcial' | 'forzar') => void;
}

const getLineKey = (item: any, index: number) => {
  return item.id || item.lineId || `${item.sku}_${index}`;
};

export default function POSView({
  handleCancelarPedidoDigital = () => {},
  handleAprobarPedidoManual = () => {},
}: POSViewProps) {
  const products = useInventoryStore((s) => s.products) as Product[];
  const { stock, stockFlatMap, setStock, stockReserved, stockMutationBatch, lastUpdatedSkus } = useInventoryStore();
  const empleados = useEmployeeStore((s) => s.empleados);
  const kanbanPreventas = useCashierKanbanStore((s) => s.preventas);
  const publishEvent = useEventStore((s) => s.publishEvent);
  const userRole = useAppStore((s) => s.userRole);
  const currentUser = useAppStore((s) => s.currentUser);
  const setCurrentView = useAppStore((s) => s.setCurrentView);
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const tenantCfg = getTenantConfig(activeTenant?.id, (activeTenant as any)?.rubro);
  const isFerreteria = activeTenant?.id === 'tenant-03' || activeTenant?.razonSocial?.toLowerCase().includes('josase');
  const [selectedVendorJosase, setSelectedVendorJosase] = useState<string>('user-josase-01');
  const posSellers = useMemo(
    () => getActivePosSellers(empleados, activeTenant?.id, activeTenant?.razonSocial),
    [empleados, activeTenant?.id, activeTenant?.razonSocial]
  );
  const activeVendorId = useMemo(() => {
    if (posSellers.some((v) => v.id === selectedVendorJosase)) {
      return selectedVendorJosase;
    }
    return posSellers[0]?.id || selectedVendorJosase;
  }, [posSellers, selectedVendorJosase]);
  const activeVendorObj = useMemo(
    () => posSellers.find((v) => v.id === activeVendorId) || posSellers[0],
    [posSellers, activeVendorId]
  );
  const cartsBySellerIdRef = useRef<
    Record<
      string,
      {
        lineas: any[];
        cliente: any;
        descuentoGlobalPct: number;
        descuentoGlobalValor: number;
        notas: string[];
      }
    >
  >({});
  const [showUserSwitchModal, setShowUserSwitchModal] = useState<boolean>(false);
  const [showSiigoQueueModal, setShowSiigoQueueModal] = useState<boolean>(false);
  const { colaSiigo } = useResolucionStore();
  const colaSiigoPendientes = colaSiigo.filter(q => q.estado === 'PENDIENTE').length;
  const { clientes, setClientes, lastClientPrices, updateLastClientPrice } = useClientStore();
  const { cartera, setCartera } = useARStore();

  const { addMovimiento } = useMovementStore();

  const { devoluciones, setDevoluciones } = useReturnStore();
  const { quotations, setQuotations, setVentas, ventas } = useOrderStore();
  const { logIntegracion, setLogIntegracion } = useIntegrationStore();
  const dynamicFields = useDynamicFieldStore((s) => s.dynamicFields);
  const [drafts, setDrafts] = useState<CartDraft[]>(() => {
    return PosDraftService.getLocalDrafts();
  });
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);

  // SPEC-066 / TASK-066-04 (ERP-UX-004): Auto-colapso ergonómico del Sidebar en POS a riel compacto de 64px
  useEffect(() => {
    setSidebarOpen(false);
  }, [setSidebarOpen]);

  // Sincronización remota inicial de pedidos en espera (Multi-Terminal POS)
  useEffect(() => {
    PosDraftService.fetchRemoteDrafts().then((remote) => {
      if (remote && remote.length > 0) {
        setDrafts(remote);
      }
    });
  }, []);

  // Precarga reactiva de preventas para prueba manual de Caja Única al operar en Ferretería Josase
  useEffect(() => {
    if (isFerreteria) {
      const local = PosDraftService.getLocalDrafts();
      if (local.length === 0) {
        const sampleDrafts: CartDraft[] = [
          {
            id: 'PRE-101',
            alias: 'PRE-101 (Diego Díaz)',
            fechaGuardado: new Date(Date.now() - 12 * 60000).toISOString(),
            cliente: { id: 'cli-josase-901475457', nombre: 'MFL INGENIEROS CONSULTORES S.A.S.' } as any,
            lineas: [
              {
                id: 'line-pre-1',
                productoId: '0000',
                sku: '0000',
                nombre: 'PARARRAYO / VARILLA COBRE 5/8',
                cantidad: 2,
                precioLista: 45000,
                precioFinal: 45000,
                subtotal: 90000,
                totalLinea: 90000,
                unidad: 'UND',
              } as any,
            ],
            total: 90000,
            vendedorId: 'user-josase-01',
            vendedorNombre: 'Diego Díaz',
            terminalId: 'MOSTRADOR-01',
          } as any,
          {
            id: 'PRE-102',
            alias: 'PRE-102 (Santiago Pallares)',
            fechaGuardado: new Date(Date.now() - 4 * 60000).toISOString(),
            cliente: { id: 'cli-josase-gen', nombre: 'Consumidor Final (Josase)' } as any,
            lineas: [
              {
                id: 'line-pre-2',
                productoId: 'item-josase-02',
                sku: 'CEM-ARGOS-50',
                nombre: 'CEMENTO GRIS ARGOS 50KG ESTRUCTURAL',
                cantidad: 5,
                precioLista: 32000,
                precioFinal: 32000,
                subtotal: 160000,
                totalLinea: 160000,
                unidad: 'BULTO',
              } as any,
            ],
            total: 160000,
            vendedorId: 'user-josase-03',
            vendedorNombre: 'Santiago Pallares',
            terminalId: 'MOSTRADOR-02',
          } as any,
        ];
        sampleDrafts.forEach((d) => PosDraftService.saveDraft(d));
        setDrafts(PosDraftService.getLocalDrafts());
      }
    }
  }, [isFerreteria]);

  // Hidratación y conmutación reactiva garantizada de catálogos en el POS (Ferretería Josase vs La Pezcadería)
  useEffect(() => {
    if (isFerreteria) {
      const currentProducts = useInventoryStore.getState().products;
      const isFerreteriaActive = currentProducts.length > 50 && currentProducts.some((p) => p.sku === '0000' || p.sku === '#125478');
      if (!isFerreteriaActive) {
        ferreteriaJosaseService.applyToStores().catch((err) => {
          console.error('Error aplicando catálogo de Ferretería Josase en POS:', err);
        });
      }
    } else if (activeTenant?.id === 'tenant-01') {
      const currentProducts = useInventoryStore.getState().products;
      const isFishActive = currentProducts.some((p) => p.sku === 'PES-ENT-001' || p.sku === 'FIL-LIM-002');
      if (!isFishActive && currentProducts.length > 100) {
        ferreteriaJosaseService.restorePezcaderiaStores().catch((err) => {
          console.error('Error restaurando catálogo de La Pezcadería en POS:', err);
        });
      }
    }
  }, [isFerreteria, activeTenant?.id]);
  const [ultimoTicket, setUltimoTicket] = useState<{ venta: any; cliente: any } | null>(null);
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [showComandasDrawer, setShowComandasDrawer] = useState<boolean>(false);
  const [supervisorAuthModal, setSupervisorAuthModal] = useState<{
    isOpen: boolean;
    accion: string;
    descripcion: string;
    onSuccess: (auth: SupervisorAuthResult) => void;
  }>({
    isOpen: false,
    accion: '',
    descripcion: '',
    onSuccess: () => {},
  });

  // Sincronización de preventas multivendedor para Caja Única (SPEC-041)
  const preventasLocales = useOutboxSyncStore((s) => s.preventasLocales);
  const getComandasCajaUnica = useOutboxSyncStore((s) => s.getComandasCajaUnica);
  const syncStoreComandas = useMemo(() => {
    return typeof getComandasCajaUnica === 'function' ? getComandasCajaUnica() : [];
  }, [preventasLocales, getComandasCajaUnica]);

  // Mapeo dinámico de pedidos en espera a comandas de cola central multivendedor (SPEC-032 / SPEC-041)
  const draftComandas: PendingOrderComanda[] = (drafts || []).map((d, index) => {
    const total = d.total || (d.lineas || []).reduce((acc: number, l: any) => acc + (l.totalLinea || 0), 0);
    const itemsCount = (d.lineas || d.cart || []).length;
    return {
      id: d.id,
      consecutivoTicket: d.alias?.startsWith('TICK-') ? d.alias : (d.alias || `TICK-${String(index + 1).padStart(3, '0')}`),
      terminalId: (d as any).terminalId || 'TERM-01',
      vendedorId: (d as any).vendedorId || 'VEND-01',
      vendedorNombre: (d as any).vendedorNombre || (d as any).cajeroNombre || 'Vendedor Mostrador',
      clienteNombre: d.cliente?.nombre || 'Cliente General',
      montoTotal: total,
      itemsCount,
      createdAt: d.fechaGuardado || new Date().toISOString(),
      estado: 'PENDIENTE_PAGO',
      items: d.lineas || d.cart || [],
    };
  });

  const syncComandasFiltered = (syncStoreComandas || []).filter(
    (sc) => !draftComandas.some((dc) => dc.id === sc.id)
  );
  const comandasPendientes: PendingOrderComanda[] = [...draftComandas, ...syncComandasFiltered];

  const pendingCountBySellerId = useMemo(() => {
    const counts: Record<string, number> = {};
    const seenIds = new Set<string>();
    const markAndCount = (keys: Array<string | undefined | null>, sellerId?: string | null) => {
      if (!sellerId) return;
      const validKeys = keys.filter((k): k is string => Boolean(k && String(k).trim()));
      if (validKeys.some((k) => seenIds.has(k))) return;
      for (const k of validKeys) seenIds.add(k);
      counts[sellerId] = (counts[sellerId] || 0) + 1;
    };

    for (const pref of kanbanPreventas || []) {
      if (pref && (pref.estado === 'PENDIENTE_COBRO' || pref.estado === 'EN_COBRO')) {
        markAndCount([pref.id, pref.codigoPreventa], pref.vendedorId);
      }
    }
    for (const d of drafts || []) {
      const estadoPrev = (d as any).estadoPreventa;
      if (estadoPrev === 'COBRADO' || estadoPrev === 'CANCELADO') continue;
      markAndCount(
        [d.id, (d as any).prefacturaId, (d as any).codigoPreventa, d.alias],
        (d as any).vendedorId || 'VEND-01'
      );
    }
    for (const sc of syncStoreComandas || []) {
      markAndCount([sc.id, sc.consecutivoTicket], sc.vendedorId);
    }
    return counts;
  }, [kanbanPreventas, drafts, syncStoreComandas]);

  // Estado de notas de corte rápido para mostrador pescadería (SPEC-047 / SPEC-052)
  const [selectedCutNotes, setSelectedCutNotes] = useState<string[]>([]);
  const [showDespachoModal, setShowDespachoModal] = useState<boolean>(false);
  const [customDespachoNotes, setCustomDespachoNotes] = useState<string>('');
  
  // Modal de Creación Rápida de Productos desde Barra Superior de Catálogo (M3)
  const [showCrearProductoModal, setShowCrearProductoModal] = useState<boolean>(false);
  const handleProductCreated = (newProduct: any) => {
    useInventoryStore.getState().loadInventory();
    setShowCrearProductoModal(false);
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: `Producto creado: ${newProduct?.nombre || ''}`,
      showConfirmButton: false,
      timer: 2000,
    });
  };
  const toggleCutNote = (note: string) => {
    setSelectedCutNotes((prev) =>
      prev.includes(note) ? prev.filter((n) => n !== note) : [...prev, note]
    );
  };

  const handleSelectComanda = (comanda: PendingOrderComanda) => {
    const draftOriginal = drafts.find(d => d.id === comanda.id);
    if (draftOriginal) {
      if (draftOriginal.lineas && draftOriginal.lineas.length > 0) {
        setCartLineas(draftOriginal.lineas);
      }
      if (draftOriginal.cliente) {
        setCliente(draftOriginal.cliente as any);
      }
      if (draftOriginal.descuentoGlobal) {
        setDescuentoGlobal(draftOriginal.descuentoGlobal);
      }
      setActiveDraftId(draftOriginal.id);
    } else {
      const syncMatch = syncStoreComandas.find((sc) => sc.id === comanda.id);
      if (syncMatch && syncMatch.items) {
        const lineasMapped = (syncMatch.items || []).map((it: any) => ({
          id: `linea-${Date.now()}-${it.productoId}`,
          productoId: it.productoId,
          sku: it.sku,
          nombre: it.nombre,
          cantidad: it.cantidad,
          precioUnitario: it.precioUnitario,
          descuentoPct: it.descuentoPct || 0,
          subtotal: it.subtotal || it.cantidad * it.precioUnitario,
          totalLinea: it.subtotal || it.cantidad * it.precioUnitario,
          unidadMedida: 'und',
          iva: 0,
          ivaIncluido: true,
        }));
        setCartLineas(lineasMapped as any);
        if (syncMatch.clienteNombre) {
          setCliente({
            id: 'cli-sync',
            nombre: syncMatch.clienteNombre,
            nitOCedula: '',
          } as any);
        }
        setActiveDraftId(syncMatch.id);
      }
    }
    setShowComandasDrawer(false);
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'info',
      title: `Comanda ${comanda.consecutivoTicket} cargada`,
      text: `Vendedor: ${comanda.vendedorNombre} | Total: $${comanda.montoTotal.toLocaleString('es-CO')}`,
      showConfirmButton: false,
      timer: 2500,
    });
  };
  
  // Barra Lateral de Tickets Activos del Vendedor (SPEC-043 / SPEC-045)
  const [isVendorSidebarOpen, setIsVendorSidebarOpen] = useState(true);
  const [isRealtimeVendorConnected, setIsRealtimeVendorConnected] = useState(false);

  useEffect(() => {
    const tenantId = activeTenant?.id || 'tenant-03';
    let cleanup: (() => void) | undefined;

    supabaseRealtimePreventasService
      .suscribirPreventas({
        tenantId,
        onStatusChange: (status) => {
          setIsRealtimeVendorConnected(status === 'SUBSCRIBED');
        },
        onUpdate: (evt) => {
          setDrafts((prev) => {
            let updated = false;
            const next = prev.map((d) => {
              const matches =
                d.id === evt.prefacturaId ||
                (d as any).prefacturaId === evt.prefacturaId ||
                d.alias === evt.codigoPreventa ||
                (d as any).codigoPreventa === evt.codigoPreventa;

              if (matches) {
                updated = true;
                let nuevoEstado: EstadoTicket = (d.estadoPreventa as EstadoTicket) || 'EN_COLA';
                if (evt.estado === 'EN_COBRO') nuevoEstado = 'EN_PROCESO';
                else if (evt.estado === 'PAGADA' || evt.estado === 'FACTURADA' || evt.estado === 'DESPACHADA') nuevoEstado = 'COBRADO';
                else if (evt.estado === 'ANULADA') nuevoEstado = 'CANCELADO';

                return {
                  ...d,
                  estadoPreventa: nuevoEstado,
                };
              }
              return d;
            });

            if (updated && (evt.estado === 'PAGADA' || evt.estado === 'FACTURADA')) {
              Swal.fire({
                toast: true,
                position: 'top-end',
                icon: 'success',
                title: '¡Preventa Cobrada en Caja!',
                text: `Orden ${evt.codigoPreventa || evt.prefacturaId} liquidada en taquilla.`,
                timer: 3000,
                showConfirmButton: false,
              });
            }
            return next;
          });
        },
        onDelete: (evt) => {
          setDrafts((prev) =>
            prev.map((d) => {
              const matches = d.id === evt.prefacturaId || (d as any).prefacturaId === evt.prefacturaId;
              return matches ? { ...d, estadoPreventa: 'CANCELADO' } : d;
            })
          );
        },
      })
      .then((unsub) => {
        cleanup = unsub;
      });

    return () => {
      cleanup?.();
    };
  }, [activeTenant?.id]);

  const activeVendorName = activeVendorObj?.corto || activeVendorObj?.nombre || currentUser?.nombre || 'Vendedor';

  const vendorTickets: VendorTicket[] = useMemo(() => {
    return (drafts || []).map((d) => {
      const itemsList = d.lineas || d.cart || [];
      return {
        id: d.id,
        codigoPreventa: d.alias || d.id,
        clienteNombre: d.cliente?.nombre || 'Consumidor Final',
        clienteDocumento: d.cliente?.identificacion,
        total: d.total || itemsList.reduce((acc: number, l: any) => acc + (l.totalLinea || 0), 0),
        itemsCount: itemsList.length,
        estado: (d.estadoPreventa || 'EN_COLA') as any,
        notas: d.notas,
        detallesDespacho: d.detallesDespacho,
        fechaCreacion: d.fechaGuardado || new Date().toISOString(),
        vendedorId: (d as any).vendedorId,
        vendedorNombre: (d as any).vendedorNombre,
      };
    });
  }, [drafts]);

  const handleRecuperarPreventa = (ticketId: string) => {
    const draft = drafts.find((d) => d.id === ticketId);
    if (!draft) return;
    if (draft.lineas && draft.lineas.length > 0) {
      setCartLineas(draft.lineas);
    } else if (draft.cart && draft.cart.length > 0) {
      const lineasMapped: any[] = draft.cart.map((c: any, idx: number) => ({
        productoId: c.product?.id || c.productoId || `item-${idx}`,
        sku: c.product?.sku || c.sku || `SKU-${idx}`,
        nombre: c.product?.nombre || c.nombre || 'Producto',
        cantidad: Number(c.cantidad) || 1,
        unidad: 'UNIDAD',
        precioLista: Number(c.product?.precioVenta || c.precioLista || 0),
        descuentoPct: 0,
        precioFinal: Number(c.product?.precioVenta || c.precioFinal || 0),
        totalLinea: Number(c.cantidad || 1) * Number(c.product?.precioVenta || c.precioFinal || 0),
        precioCompra: 0,
        esPesoManual: false,
      }));
      setCartLineas(lineasMapped);
    }
    if (draft.cliente) {
      setCliente(draft.cliente as any);
    }
    setActiveDraftId(ticketId);
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: 'Preventa Recuperada',
      text: `"${draft.alias || ticketId}" cargada al carrito.`,
      timer: 2000,
      showConfirmButton: false,
    });
  };

  const handleCancelarPreventa = async (ticketId: string) => {
    const confirmRes = await Swal.fire({
      title: '¿Anular Preventa?',
      text: 'Se descartará la preventa seleccionada.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, anular',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#EF4444',
      background: '#090d16',
      color: '#f8fafc',
    });
    if (confirmRes.isConfirmed) {
      setDrafts((prev) => prev.filter((x) => x.id !== ticketId));
      if (activeDraftId === ticketId) setActiveDraftId(null);
      await PosDraftService.resolveDraft(ticketId, 'DESCARTADO');
      const targetDraft = drafts.find((d) => d.id === ticketId) as any;
      const prefacturaTargetId = targetDraft?.prefacturaId || ticketId;
      try {
        await prefacturaService.cancelarPrefactura({
          tenantId: activeTenant?.id || 'tenant-03',
          prefacturaId: prefacturaTargetId,
          supervisorId: currentUser?.empleadoId || 'SUPERVISOR-POS',
          motivo: 'Cancelada por el asesor en mostrador',
        });
        await supabaseRealtimePreventasService.broadcastEvent({
          eventType: 'UPDATE_ESTADO_PREVENTA',
          tenantId: activeTenant?.id || 'tenant-03',
          prefacturaId: prefacturaTargetId,
          codigoPreventa: prefacturaTargetId,
          vendedorId: currentUser?.empleadoId || 'VEND-01',
          vendedorNombre: currentUser?.nombre || 'Vendedor Mostrador',
          terminalId: 'TERM-MOSTRADOR',
          estado: 'ANULADA',
          total: 0,
          itemsCount: 0,
          timestamp: new Date().toISOString(),
        });
      } catch (e) {
        console.warn('Error cancelando en prefacturaService:', e);
      }
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'info',
        title: 'Preventa Anulada',
        timer: 1500,
        showConfirmButton: false,
      });
    }
  };

  // B2B Consolidation State
  const [activeSubView, setActiveSubView] = useState<'venta_pos' | 'consolidacion_b2b' | 'canales_digitales' | 'gestion_kanban'>('venta_pos');
  const [selectedB2BQuoteId, setSelectedB2BQuoteId] = useState<string | null>(null);
  const [selectedDevIds, setSelectedDevIds] = useState<string[]>([]);
  const [b2bPaymentMethod, setB2bPaymentMethod] = useState<'CREDITO' | 'CONTADO'>('CREDITO');
  const [fechaVencimientoB2B, setFechaVencimientoB2B] = useState<string>('');
  const [observacionesB2B, setObservacionesB2B] = useState<string>('');
  const [b2bFilter, setB2bFilter] = useState<'Listo' | 'Todos'>('Listo');
  const [tempRealQuantities, setTempRealQuantities] = useState<Record<string, number | string>>({});
  const [mobileTab, setMobileTab] = useState<'catalogo' | 'carrito'>('catalogo');
  const [isUnifiedPaymentModalOpen, setIsUnifiedPaymentModalOpen] = useState(false);
  const [isProcessingDirectPayment, setIsProcessingDirectPayment] = useState(false);

  // Modo Cajero Híbrido (SPEC-054: Caja Única / Cola de Comandas en Vivo)
  const [isModoCajero, setIsModoCajero] = useState<boolean>(() => {
    return Boolean((userRole as string)?.toLowerCase().includes('caj'));
  });

  useEffect(() => {
    if (activeSubView === 'venta_pos') return;
    const handleToggleModo = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        const activeTag = document.activeElement?.tagName?.toLowerCase();
        if (activeTag !== 'input' && activeTag !== 'textarea') {
          e.preventDefault();
          setIsModoCajero((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', handleToggleModo);
    return () => window.removeEventListener('keydown', handleToggleModo);
  }, [activeSubView]);

  useEffect(() => {
    if (!isModoCajero) return;
    const interval = setInterval(() => {
      const fresh = PosDraftService.getLocalDrafts();
      setDrafts(fresh);
    }, 4000);
    return () => clearInterval(interval);
  }, [isModoCajero]);

  // Turno Management State (Turno físico compartido por sucursal / caja)
  const { turnoActivo, loadTurnoActivoPorCajero, loadTurnoActivo } = useCashStore();
  const isTurnoAbierto = turnoActivo !== null && turnoActivo.estado === 'ABIERTO';
  
  const [showAperturaModal, setShowAperturaModal] = useState<boolean>(false);
  const [showArqueoModal, setShowArqueoModal] = useState<boolean>(false);
  const [arqueoTurnoSnapshot, setArqueoTurnoSnapshot] = useState<any>(null);
  const [showRetiroModal, setShowRetiroModal] = useState<boolean>(false);
  const [showHamburger, setShowHamburger] = useState<boolean>(false);
  const [productForWeight, setProductForWeight] = useState<{
    product: Product;
    pesoInicial?: number;
    precioUnitario: number;
  } | null>(null);

  useEffect(() => {
    if (!turnoActivo || turnoActivo.estado !== 'ABIERTO') {
      loadTurnoActivo('caja-1').then(() => {
        if (!useCashStore.getState().turnoActivo) {
          loadTurnoActivoPorCajero(currentUser?.empleadoId || userRole);
        }
      });
    }
  }, [userRole, currentUser?.empleadoId, showAperturaModal, loadTurnoActivo, loadTurnoActivoPorCajero]);

  // Gatekeeper de Turno de Caja (SPEC-065):
  // Si el usuario opera en modo cajero y la caja está cerrada, auto-desplegar Apertura de Turno
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    if (isModoCajero && !isTurnoAbierto && !showAperturaModal) {
      timer = setTimeout(() => {
        if (!useCashStore.getState().turnoActivo) {
          setShowAperturaModal(true);
        }
      }, 400);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isModoCajero, isTurnoAbierto, showAperturaModal]);

  const warehouseState = (useWarehouseStore() || {}) as Partial<ReturnType<typeof useWarehouseStore.getState>>;
  const bodegas = Array.isArray(warehouseState.bodegas) ? warehouseState.bodegas : [];
  const getPrimaryBodega = warehouseState.getPrimaryBodega;
  const activaId = warehouseState.activaId;
  const primaryBodegaObj = typeof getPrimaryBodega === 'function' ? getPrimaryBodega() : undefined;
  const bodegaActivaId = activaId || primaryBodegaObj?.id || 'b1';
  const bodegaActivaNombre =
    bodegas.find((b) => b.id === bodegaActivaId)?.nombre ||
    primaryBodegaObj?.nombre ||
    'Bodega Principal';

  // T-053-06: Índice O(1) id/nombre de bodega -> warehouse_id para evitar .find() por cada tarjeta
  const warehouseAliasMap = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < bodegas.length; i++) {
      const b = bodegas[i];
      if (b?.id) {
        map.set(b.id, b.id);
        if (b.nombre) map.set(b.nombre, b.id);
      }
    }
    return map;
  }, [bodegas]);

  // Filtrar productos activos y deduplicar por SKU (TASK-066-06 / ERP-UX-006)
  const activeProducts = useMemo(() => {
    const seen = new Set<string>();
    return products.filter((p) => {
      if (!p.activo) return false;
      const key = p.sku || p.id;
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [products]);


  const defaultClient = clientes?.find(c => c.nombre.toUpperCase().includes('CONSUMIDOR FINAL')) || (isFerreteria ? {
    id: 'cli-josase-gen',
    nombre: 'Consumidor Final (Josase)',
    identificacion: '222222222222',
    tipoPrecio: 'DETAL',
    cupoCredito: 0,
    activo: true
  } as any : null);
  
  const {
    lineas: cartLineas,
    cliente,
    descuentoGlobalPct: descuentoGlobal,
    descuentoGlobalValor,
    totales: cartTotales,
    agregarProducto,
    actualizarCantidad,
    actualizarDescuentoLinea,
    updateItemPrice,
    resetItemPrice,
    removerProducto,
    setCliente,
    setDescuentoGlobalPct: setDescuentoGlobal,
    setDescuentoGlobalValor,
    limpiarCarrito,
    setLineas: setCartLineas
  } = usePOSCart(defaultClient as any);

  useEffect(() => {
    if (!cliente && defaultClient) {
      setCliente(defaultClient as any);
    }
  }, [cliente, defaultClient, setCliente]);


  const subtotal = cartTotales.subtotal;
  const totalDescuento = cartTotales.descuento;
  const totalFinal = cartTotales.totalFinal;


  // Mapeo de compatibilidad memoizado para el carrito legado (T-053-08)
  const activeProductsById = useMemo(() => {
    const map = new Map<string, Product>();
    for (let i = 0; i < activeProducts.length; i++) {
      map.set(activeProducts[i].id, activeProducts[i]);
    }
    return map;
  }, [activeProducts]);

  const cart = useMemo(() => cartLineas.map(linea => {
    const product = activeProductsById.get(linea.productoId) || {
      id: linea.productoId,
      sku: linea.sku,
      nombre: linea.nombre,
      precio_venta_pos: linea.precioLista,
      precio_venta_restaurante: linea.precioLista,
      precio_venta_mayorista: linea.precioLista,
      unidadMedida: linea.unidad,
      activo: true,
      categoria: 'Otros'
    } as any;
    return {
      product,
      cantidad: linea.cantidad,
      precioOverride: linea.precioFinal
    };
  }), [cartLineas, activeProductsById]);

  const getClienteDeuda = useCallback((cId: string) => {
    return cartera
      .filter(inv => inv.clienteId === cId)
      .reduce((sum, inv) => sum + inv.saldo, 0);
  }, [cartera]);

  const getProductPrice = useCallback((product: Product) => {
    if (cliente) {
      const clientKey = (cliente.identificacion || '').trim().toLowerCase();
      if (lastClientPrices[clientKey] && lastClientPrices[clientKey][product.sku] !== undefined) {
        return lastClientPrices[clientKey][product.sku];
      }

      if (cliente.tipoPrecio === 'RESTAURANTE') {
        return product.precio_venta_restaurante;
      } else if (cliente.tipoPrecio === 'MAYORISTA') {
        return product.precio_venta_mayorista;
      }
    }
    return product.precio_venta_pos;
  }, [cliente, lastClientPrices]);

  const validateRequestedStock = useCallback(
    (product: Product, requestedTotalQty: number): { ok: boolean; disponible: number } => {
      if (product?.control_inventario === false || (product as any)?.controlInventario === false) {
        return { ok: true, disponible: Infinity };
      }
      const invState = useInventoryStore.getState();
      const currentStock = invState.stock || {};
      const currentReserved = invState.stockReserved || {};
      const whState = typeof useWarehouseStore?.getState === 'function' ? useWarehouseStore.getState() : undefined;
      const bodegasList = whState?.bodegas || bodegas;
      const whDesc = bodegaActivaId || bodegaActivaNombre;
      if (Object.keys(currentStock).length === 0) {
        return { ok: true, disponible: Infinity };
      }
      const disponible = getNetAvailableStock(
        currentStock,
        currentReserved,
        product,
        whDesc,
        bodegasList
      );
      if (disponible !== Infinity && requestedTotalQty > disponible + 1e-6) {
        Swal.fire({
          icon: 'warning',
          title: 'Stock insuficiente',
          text: formatInsufficientStockError(disponible),
          confirmButtonColor: '#0EA5E9',
        });
        return { ok: false, disponible };
      }
      return { ok: true, disponible };
    },
    [bodegaActivaId, bodegaActivaNombre]
  );

  // Sincronización continua del carrito del vendedor activo en cartsBySellerId (POSView + useMultiVendorPosStore)
  useEffect(() => {
    if (!activeVendorId) return;
    cartsBySellerIdRef.current[activeVendorId] = {
      lineas: [...cartLineas],
      cliente,
      descuentoGlobalPct: descuentoGlobal,
      descuentoGlobalValor,
      notas: [...selectedCutNotes],
    };

    const mappedItems = cartLineas.map((l: any, idx: number) => ({
      productoId: l.productoId || l.id || `prod-${idx}`,
      sku: l.sku || `SKU-${idx}`,
      nombre: l.nombre || 'Producto',
      cantidad: Number(l.cantidad) || 0,
      precioLista: Number(l.precioLista ?? l.precioFinal ?? 0),
      precioFinal: Number(l.precioFinal ?? l.precioLista ?? 0),
      descuentoPct: Number(l.descuentoPct) || 0,
      subtotal: Number(l.totalLinea ?? l.subtotal ?? 0),
    }));

    const descGlobalCfg =
      descuentoGlobalValor > 0
        ? { tipo: 'monto' as const, valor: descuentoGlobalValor }
        : descuentoGlobal > 0
        ? { tipo: 'porcentaje' as const, valor: descuentoGlobal }
        : null;

    useMultiVendorPosStore.setState((s) => ({
      vendedorActivo: activeVendorObj
        ? {
            id: activeVendorObj.id,
            nombre: activeVendorObj.nombre,
            rol: activeVendorObj.rol || 'VENDEDOR',
          }
        : s.vendedorActivo,
      cartItems: mappedItems,
      descuentoGlobal: descGlobalCfg,
      cartsBySellerId: {
        ...s.cartsBySellerId,
        [activeVendorId]: {
          cartItems: mappedItems,
          descuentoGlobal: descGlobalCfg,
        },
      },
    }));
  }, [activeVendorId, activeVendorObj, cartLineas, cliente, descuentoGlobal, descuentoGlobalValor, selectedCutNotes]);

  const clearActiveSellerCart = useCallback(() => {
    limpiarCarrito();
    if (defaultClient) setCliente(defaultClient as any);
    setSelectedCutNotes([]);
    if (activeVendorId) {
      cartsBySellerIdRef.current[activeVendorId] = {
        lineas: [],
        cliente: defaultClient || null,
        descuentoGlobalPct: 0,
        descuentoGlobalValor: 0,
        notas: [],
      };
    }
    useMultiVendorPosStore.getState().limpiarCart();
  }, [limpiarCarrito, defaultClient, setCliente, activeVendorId]);

  const handleSelectVendor = useCallback(
    (nextVendorId: string) => {
      if (!nextVendorId || nextVendorId === activeVendorId) return;

      // 1. Guardar estado del carrito del vendedor saliente
      cartsBySellerIdRef.current[activeVendorId] = {
        lineas: [...cartLineas],
        cliente,
        descuentoGlobalPct: descuentoGlobal,
        descuentoGlobalValor,
        notas: [...selectedCutNotes],
      };

      // 2. Restaurar carrito independiente del vendedor entrante (o vacío)
      const restored = cartsBySellerIdRef.current[nextVendorId] || {
        lineas: [],
        cliente: defaultClient || null,
        descuentoGlobalPct: 0,
        descuentoGlobalValor: 0,
        notas: [],
      };

      setCartLineas(restored.lineas);
      setCliente(restored.cliente ?? (defaultClient as any) ?? null);
      setDescuentoGlobal(restored.descuentoGlobalPct || 0);
      setDescuentoGlobalValor(restored.descuentoGlobalValor || 0);
      setSelectedCutNotes(restored.notas || []);
      setActiveDraftId(null);
      setSelectedVendorJosase(nextVendorId);

      const nextSeller = posSellers.find((v) => v.id === nextVendorId);
      if (nextSeller) {
        useMultiVendorPosStore.getState().setVendedorActivo({
          id: nextSeller.id,
          nombre: nextSeller.nombre,
          rol: nextSeller.rol || 'VENDEDOR',
        });

        const appState = useAppStore.getState();
        const activeRole = appState.userRole;
        const preservedRole =
          activeRole === 'admin' ||
          activeRole === 'cajero' ||
          activeRole === 'gerencia' ||
          activeRole === 'supervisor' ||
          activeRole === 'administrativo'
            ? activeRole
            : 'vendedor';
        appState.setCurrentUser({
          empleadoId: nextSeller.id,
          nombre: nextSeller.nombre,
          identificacion: nextSeller.id,
          cargo: 'ASESOR MOSTRADOR',
          rol: preservedRole,
          turnoIniciadoAt: new Date().toISOString(),
        });
      }
    },
    [
      activeVendorId,
      cartLineas,
      cliente,
      descuentoGlobal,
      descuentoGlobalValor,
      selectedCutNotes,
      defaultClient,
      posSellers,
      setCartLineas,
      setCliente,
      setDescuentoGlobal,
      setDescuentoGlobalValor,
    ]
  );

  const handleAddProduct = useCallback((product: Product, cantidadPrevia?: number) => {
    // TASK-066-06 / ERP-UX-006: Bloqueo de facturación de productos en $0
    const price = getProductPrice(product);
    if (!price || price <= 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Producto sin precio',
        text: `El producto "${product.nombre}" no tiene un precio de venta asignado ($0). Asígnale un precio en inventario antes de facturarlo.`,
        confirmButtonColor: '#0EA5E9',
      });
      return;
    }

    const existingQty = cartLineas
      .filter((l) => l.productoId === product.id || (product.sku && l.sku === product.sku))
      .reduce((sum, l) => sum + (Number(l.cantidad) || 0), 0);

    const unidadNormalizada = (product.unidadMedida || (product as any).unidad || '').toString().trim().toUpperCase();
    const isWeighable =
      unidadNormalizada === 'KG' ||
      unidadNormalizada === 'KILO' ||
      unidadNormalizada === 'KILOS' ||
      unidadNormalizada === 'GR' ||
      unidadNormalizada === 'GRAMOS';

    if (typeof cantidadPrevia === 'number' && cantidadPrevia > 0) {
      if (!validateRequestedStock(product, existingQty + cantidadPrevia).ok) return;
      agregarProducto(product as any, cantidadPrevia, isWeighable);
      setTimeout(() => {
        const searchInput = document.getElementById('pos-light-product-search-input') || document.getElementById('pos-product-search-input');
        if (searchInput) searchInput.focus();
      }, 50);
      return;
    }

    if (isWeighable) {
      if (!validateRequestedStock(product, existingQty + 0.001).ok) return;
      setProductForWeight({
        product,
        pesoInicial: 1.0,
        precioUnitario: getProductPrice(product),
      });
    } else {
      if (!validateRequestedStock(product, existingQty + 1).ok) return;
      agregarProducto(product as any, 1);
      setTimeout(() => {
        const searchInput = document.getElementById('pos-light-product-search-input') || document.getElementById('pos-product-search-input');
        if (searchInput) searchInput.focus();
      }, 50);
    }
  }, [getProductPrice, agregarProducto, cartLineas, validateRequestedStock]);

  const handleOpenCrearProducto = useCallback(() => {
    setShowCrearProductoModal(true);
  }, []);

  const handleAgregarCliente = async () => {
    const { value: selectedCliente } = await Swal.fire({
      title: 'Vincular Cliente al Pedido',
      width: typeof window !== 'undefined' && window.innerWidth < 640 ? '92vw' : '520px',
      html: `
        <div style="font-family: var(--font-family); text-align: left;">
          <!-- Tabs / Acciones -->
          <div style="display: flex; gap: 8px; margin-bottom: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">
            <button type="button" id="tab-search-client" class="pos-category-tab active" style="flex: 1; padding: 8px; margin: 0; background-color: var(--primary-color); color: white; border: none; border-radius: 6px; cursor: pointer;">Buscar Cliente</button>
            <button type="button" id="tab-new-client" class="pos-category-tab" style="flex: 1; padding: 8px; margin: 0; background-color: #f1f5f9; color: #475569; border: none; border-radius: 6px; cursor: pointer;">Crear Nuevo Cliente</button>
          </div>

          <!-- Pestaña Buscar -->
          <div id="panel-search-client">
            <input type="text" id="swal-client-search" class="swal2-input" placeholder="Buscar por Nombre o NIT..." style="margin: 0 0 10px 0; width: 100%; box-sizing: border-box;" />
            <div id="swal-client-results" style="max-height: 220px; overflow-y: auto; border: 1px solid #cbd5e1; border-radius: 8px; margin-top: 10px; background: white;">
              <!-- Se cargan dinámicamente -->
            </div>
            <input type="hidden" id="selected-client-id" value="" />
          </div>

          <!-- Pestaña Crear -->
          <div id="panel-new-client" style="display: none; flex-direction: column; gap: 10px;">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
              <div>
                <label style="font-size: 11px; font-weight: bold; color: #475569;">Tipo Persona</label>
                <select id="new-client-persona" class="swal2-select" style="margin: 4px 0 0 0; width: 100%; height: 38px; padding: 4px; font-size: 13px;">
                  <option value="JURIDICA">Jurídica</option>
                  <option value="NATURAL">Natural</option>
                </select>
              </div>
              <div>
                <label style="font-size: 11px; font-weight: bold; color: #475569;">Tipo Identificación</label>
                <select id="new-client-ident-tipo" class="swal2-select" style="margin: 4px 0 0 0; width: 100%; height: 38px; padding: 4px; font-size: 13px;">
                  <option value="NIT">NIT</option>
                  <option value="CC">Cédula (CC)</option>
                  <option value="CE">Cédula Ext. (CE)</option>
                </select>
              </div>
            </div>
            <div>
              <label style="font-size: 11px; font-weight: bold; color: #475569;">Número Identificación / NIT *</label>
              <input type="text" id="new-client-ident" class="swal2-input" placeholder="Ej: 900.123.456-1" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
            </div>
            <div>
              <label style="font-size: 11px; font-weight: bold; color: #475569;">Nombre o Razón Social *</label>
              <input type="text" id="new-client-nombre" class="swal2-input" placeholder="Nombre completo o razón social" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
              <div>
                <label style="font-size: 11px; font-weight: bold; color: #475569;">Tipo Tarifa *</label>
                <select id="new-client-tarifa" class="swal2-select" style="margin: 4px 0 0 0; width: 100%; height: 38px; padding: 4px; font-size: 13px;">
                  <option value="POS">POS (Público)</option>
                  <option value="RESTAURANTE">Restaurante</option>
                  <option value="MAYORISTA">Mayorista</option>
                </select>
              </div>
              <div>
                <label style="font-size: 11px; font-weight: bold; color: #475569;">Cupo Crédito ($)</label>
                <input type="number" id="new-client-cupo" class="swal2-input" placeholder="0" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
              </div>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
              <div>
                <label style="font-size: 11px; font-weight: bold; color: #475569;">Celular</label>
                <input type="text" id="new-client-telefono" class="swal2-input" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
              </div>
              <div>
                <label style="font-size: 11px; font-weight: bold; color: #475569;">Ciudad</label>
                <input type="text" id="new-client-ciudad" class="swal2-input" value="Bogotá" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
              </div>
            </div>
            <div>
              <label style="font-size: 11px; font-weight: bold; color: #475569;">Dirección</label>
              <input type="text" id="new-client-direccion" class="swal2-input" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
            </div>
            <div>
              <label style="font-size: 11px; font-weight: bold; color: #475569;">Correo Electrónico</label>
              <input type="email" id="new-client-email" class="swal2-input" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
            </div>
          </div>
        </div>
      `,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Vincular Cliente',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: 'var(--primary-color)',
      didOpen: () => {
        const tabSearch = document.getElementById('tab-search-client')!;
        const tabNew = document.getElementById('tab-new-client')!;
        const panelSearch = document.getElementById('panel-search-client')!;
        const panelNew = document.getElementById('panel-new-client')!;
        const searchInput = document.getElementById('swal-client-search') as HTMLInputElement;
        const resultsDiv = document.getElementById('swal-client-results')!;
        const hiddenId = document.getElementById('selected-client-id') as HTMLInputElement;

        const toggleTabs = (target: 'search' | 'new') => {
          if (target === 'search') {
            tabSearch.style.backgroundColor = 'var(--primary-color)';
            tabSearch.style.color = 'white';
            tabNew.style.backgroundColor = '#f1f5f9';
            tabNew.style.color = '#475569';
            panelSearch.style.display = 'block';
            panelNew.style.display = 'none';
          } else {
            tabNew.style.backgroundColor = 'var(--primary-color)';
            tabNew.style.color = 'white';
            tabSearch.style.backgroundColor = '#f1f5f9';
            tabSearch.style.color = '#475569';
            panelNew.style.display = 'flex';
            panelSearch.style.display = 'none';
          }
        };

        tabSearch.addEventListener('click', () => toggleTabs('search'));
        tabNew.addEventListener('click', () => toggleTabs('new'));

        const renderResults = (query: string) => {
          resultsDiv.innerHTML = '';
          const q = (query || '').toLowerCase().trim();

          const matches: typeof clientes = [];
          for (let i = 0; i < clientes.length && matches.length < 20; i++) {
            const c = clientes[i];
            if (c.activo !== false) {
              if (!q) {
                matches.push(c);
              } else {
                const nombreMatch = (c.nombre || '').toLowerCase().includes(q);
                const nitMatch = (c.identificacion || '').includes(q);
                if (nombreMatch || nitMatch) {
                  matches.push(c);
                }
              }
            }
          }

          if (matches.length === 0) {
            resultsDiv.innerHTML = '<div style="padding: 12px; color: #64748B; text-align: center; font-size: 13px;">No se encontraron clientes activos.</div>';
            return;
          }

          matches.forEach(c => {
            const row = document.createElement('div');
            row.style.padding = '8px 12px';
            row.style.borderBottom = '1px solid #f1f5f9';
            row.style.cursor = 'pointer';
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.alignItems = 'center';
            row.style.fontSize = '13px';
            row.className = 'swal-client-row';
            if (hiddenId.value === c.id) {
              row.style.backgroundColor = 'rgba(2, 132, 199, 0.1)';
              row.style.fontWeight = 'bold';
            }

            row.innerHTML = `
              <div>
                <strong style="display:block; text-transform: uppercase;">${c.nombre}</strong>
                <span style="font-size: 11px; color:#64748B;">NIT/CC: ${c.identificacion} | Tarifa: ${c.tipoPrecio}</span>
              </div>
              <span style="font-size: 10px; padding: 2px 6px; border-radius: 10px; background:#F1F5F9; color:#475569;">Seleccionar</span>
            `;

            row.addEventListener('click', () => {
              document.querySelectorAll('.swal-client-row').forEach((el: any) => {
                el.style.backgroundColor = 'white';
                el.style.fontWeight = 'normal';
              });
              row.style.backgroundColor = 'rgba(2, 132, 199, 0.1)';
              row.style.fontWeight = 'bold';
              hiddenId.value = c.id;
            });

            resultsDiv.appendChild(row);
          });
        };

        renderResults('');

        let debounceTimer: any = null;
        searchInput.addEventListener('input', (e) => {
          clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => {
            renderResults((e.target as HTMLInputElement).value);
          }, 150);
        });
      },
      preConfirm: () => {
        const isSearch = document.getElementById('panel-search-client')!.style.display !== 'none';
        if (isSearch) {
          const selectedId = (document.getElementById('selected-client-id') as HTMLInputElement).value;
          if (!selectedId) {
            Swal.showValidationMessage('Debe seleccionar un cliente de la lista.');
            return false;
          }
          const client = clientes.find(c => c.id === selectedId);
          return { action: 'select', client };
        } else {
          const nombre = (document.getElementById('new-client-nombre') as HTMLInputElement).value;
          const identificacion = (document.getElementById('new-client-ident') as HTMLInputElement).value;
          const tipoIdentificacion = (document.getElementById('new-client-ident-tipo') as HTMLInputElement).value as any;
          const tipoPersona = (document.getElementById('new-client-persona') as HTMLInputElement).value as any;
          const tipoPrecio = (document.getElementById('new-client-tarifa') as HTMLInputElement).value as any;
          const cupoCredito = parseInt((document.getElementById('new-client-cupo') as HTMLInputElement).value) || 0;
          const telefono = (document.getElementById('new-client-telefono') as HTMLInputElement).value;
          const ciudad = (document.getElementById('new-client-ciudad') as HTMLInputElement).value;
          const direccion = (document.getElementById('new-client-direccion') as HTMLInputElement).value;
          const email = (document.getElementById('new-client-email') as HTMLInputElement).value;

          if (!nombre || !identificacion) {
            Swal.showValidationMessage('El nombre y número de identificación son obligatorios.');
            return false;
          }

          if (clientes.some(c => c.identificacion === identificacion)) {
            Swal.showValidationMessage('Ya existe un cliente con esta identificación.');
            return false;
          }

          const newClient: Cliente = {
            id: `c-${Date.now()}`,
            nombre: toTitleCase(nombre),
            identificacion,
            tipoIdentificacion,
            tipoPersona,
            direccion: toTitleCase(direccion),
            telefono,
            email,
            ciudad: toTitleCase(ciudad),
            cupoCredito,
            tipoPrecio,
            activo: true
          };

          return { action: 'create', client: newClient };
        }
      }
    });

    if (selectedCliente) {
      if (selectedCliente.action === 'create') {
        setClientes((prev: Cliente[]) => [...prev, selectedCliente.client]);
        setCliente(selectedCliente.client);
        Swal.fire({
          icon: 'success',
          title: 'Cliente Creado y Vinculado',
          text: `${selectedCliente.client.nombre} agregado al pedido.`,
          timer: 1500,
          showConfirmButton: false
        });
      } else {
        setCliente(selectedCliente.client);
        Swal.fire({
          icon: 'success',
          title: 'Cliente Vinculado',
          text: `${selectedCliente.client.nombre} agregado al pedido.`,
          timer: 1500,
          showConfirmButton: false
        });
      }
    }
  };

  const handleDescuentoGlobal = async () => {
    const { value: desc } = await Swal.fire({
      title: 'Aplicar Descuento Global',
      input: 'number',
      inputLabel: 'Porcentaje de descuento (0% - 100%)',
      inputPlaceholder: 'Ingresa porcentaje',
      inputValue: descuentoGlobal,
      showCancelButton: true,
      confirmButtonText: 'Aplicar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: 'var(--primary-color)',
      inputAttributes: {
        min: '0',
        max: '100',
        step: '1'
      }
    });

    if (desc !== undefined) {
      const val = parseInt(desc);
      if (val >= 0 && val <= 100) {
        if (val > 10) {
          // Descuentos > 10% requieren autorización de supervisor (SPEC-032 / TASK-032-02)
          setSupervisorAuthModal({
            isOpen: true,
            accion: 'DESCUENTO_EXCEPCIONAL',
            descripcion: `Autorizar descuento mayor del ${val}% en la venta actual`,
            onSuccess: (auth) => {
              setDescuentoGlobal(val);
              publishEvent(
                'SALE_COMPLETED',
                userRole,
                `Descuento del ${val}% autorizado por supervisor ${auth.supervisorNombre}`,
                { supervisorId: auth.supervisorId, porcentaje: val }
              );
            },
          });
        } else {
          setDescuentoGlobal(val);
        }
      }
    }
  };

  const handleGuardarBorrador = async (aliasParam?: string) => {
    if (cartLineas.length === 0 && cart.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Carrito vacío',
        text: 'Agrega productos al pedido antes de ponerlo en espera.',
        confirmButtonColor: 'var(--primary-color)'
      });
      return;
    }

    let finalAlias = typeof aliasParam === 'string' && aliasParam.trim() ? aliasParam.trim() : '';
    if (!finalAlias) {
      const defaultAlias = `${cliente ? cliente.nombre : 'Consumidor Final'} - ${new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}`;
      const { value: inputAlias, isDismissed } = await Swal.fire({
        title: 'Poner Pedido en Espera',
        input: 'text',
        inputLabel: 'Identificador / Alias del cliente:',
        inputValue: defaultAlias,
        showCancelButton: true,
        confirmButtonText: 'Poner en Espera',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#0EA5E9',
        inputPlaceholder: 'Ej. Cliente camisa azul / Mesa 2',
      });

      if (isDismissed) return;
      finalAlias = (inputAlias || defaultAlias).trim();
    }
    
    const boundVendorId = activeVendorObj?.id || activeVendorId || currentUser?.empleadoId || 'VEND-01';
    const boundVendorName = activeVendorObj?.nombre || activeVendorObj?.corto || currentUser?.nombre || 'Vendedor Mostrador';
    const activeTenantIdForPref = activeTenant?.id || 'tenant-03';
    const resolvedPrefWh = resolveWarehouseKey(bodegaActivaId || bodegaActivaNombre, bodegas);

    // Emitir prefactura primero para validar Hard-Hold de inventario antes de guardar el borrador
    let createdPrefacturaId: string | undefined;
    try {
      const rawItems = cartLineas.length > 0 ? cartLineas : cart;
      const itemsPrefactura = rawItems.map((l: any, idx: number) => ({
        productoId: l.productoId || l.id || ('prod-' + idx),
        sku: l.sku || ('SKU-' + idx),
        nombre: l.nombre || l.descripcion || 'Producto mostrador',
        cantidad: Number(l.cantidad) || 1,
        precioLista: Number(l.precioLista || l.precioFinal || l.precio || 0),
        precioFinal: Number(l.precioFinal || l.precio || 0),
        descuentoPct: Number(l.descuentoPct || 0),
        subtotal: Number(l.subtotal || l.totalLinea || ((l.precioFinal || l.precio || 0) * (l.cantidad || 1))),
        notaItem: l.notaItem,
      }));

      const prefRes = await prefacturaService.emitirPrefactura(
        {
          tenantId: activeTenantIdForPref,
          vendedorId: boundVendorId,
          vendedorNombre: boundVendorName,
          vendedorCodigo: boundVendorId,
          terminalId: isFerreteria ? 'TERM-MOSTRADOR-JOSASE' : 'TERM-01',
          clienteDocumento: cliente?.identificacion || '22222222',
          clienteNombre: cliente?.nombre || 'Consumidor Final',
          items: itemsPrefactura,
          notas: typeof aliasParam === 'string' ? aliasParam : undefined,
        },
        undefined,
        { bodegaId: resolvedPrefWh.bodegaId, bodegaNombre: resolvedPrefWh.bodegaNombre }
      );

      if (!prefRes.ok || !prefRes.prefactura) {
        Swal.fire({
          icon: 'error',
          title: 'No se pudo emitir preventa',
          text: prefRes.error || 'Stock insuficiente o datos inválidos para reservar inventario.',
          confirmButtonColor: 'var(--primary-color)',
        });
        return;
      }

      const prefCreada = prefRes.prefactura;
      createdPrefacturaId = prefCreada.id;

      // Emisión Broadcast Ultra-Rápida (<50ms) a Supabase Realtime Channels (SPEC-045 / TASK-045-04)
      await supabaseRealtimePreventasService.broadcastPulse({
        tenantId: activeTenantIdForPref,
        action: 'PREVENTA_EMITIDA',
        prefacturaId: prefCreada.id,
        codigoPreventa: prefCreada.codigoPreventa,
        vendedorId: prefCreada.vendedorId,
        total: prefCreada.total,
        timestamp: Date.now(),
      });

      await supabaseRealtimePreventasService.broadcastEvent({
        eventType: 'INSERT_PREVENTA',
        tenantId: activeTenantIdForPref,
        prefacturaId: prefCreada.id,
        codigoPreventa: prefCreada.codigoPreventa,
        vendedorId: prefCreada.vendedorId,
        vendedorNombre: prefCreada.vendedorNombre,
        terminalId: prefCreada.terminalId,
        estado: prefCreada.estado,
        total: prefCreada.total,
        itemsCount: prefCreada.items.length,
        timestamp: new Date().toISOString(),
      });

      useCashierKanbanStore.getState().cargarPreventas(activeTenantIdForPref);
    } catch (prefErr: any) {
      console.warn('Error emitiendo prefactura a Caja Única:', prefErr);
      Swal.fire({
        icon: 'error',
        title: 'Error emitiendo preventa',
        text: prefErr?.message || 'No se pudo reservar la preventa.',
        confirmButtonColor: 'var(--primary-color)',
      });
      return;
    }

    const newDraft: CartDraft = {
      id: activeDraftId || `BOR-${Date.now()}`,
      prefacturaId: createdPrefacturaId,
      alias: finalAlias,
      fechaGuardado: new Date().toISOString(),
      cliente,
      lineas: [...cartLineas],
      cart: [...cart],
      descuentoGlobal,
      total: totalFinal,
      notas: typeof aliasParam === 'string' ? aliasParam : undefined,
      detallesDespacho: typeof aliasParam === 'string' ? aliasParam : undefined,
      estadoPreventa: 'EN_COLA',
      vendedorId: boundVendorId,
      vendedorNombre: boundVendorName,
      terminalId: isFerreteria ? 'TERM-MOSTRADOR-JOSASE' : 'TERM-01',
    } as any;

    await PosDraftService.saveDraft(newDraft);
    setDrafts(PosDraftService.getLocalDrafts());
    setActiveDraftId(null);
    
    publishEvent(
      'SALE_COMPLETED',
      userRole,
      `Pedido "${finalAlias}" puesto en espera por $${totalFinal.toLocaleString('es-CO')}`,
      { itemsCount: cartLineas.length, total: totalFinal, draft: true, alias: finalAlias },
      false
    );
    
    clearActiveSellerCart();
    
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: 'Pedido en Espera Guardado',
      text: `"${finalAlias}" listo para ser retomado.`,
      showConfirmButton: false,
      timer: 2000
    });
  };

  // Helper O(1) para consultar stock por SKU y bodega usando caché plano `${sku}__${warehouse_id}` (T-053-06)
  const getProductStock = useCallback(
    (sku: string, bodegaKey: string) => {
      const targetKey = warehouseAliasMap.get(bodegaKey) ?? bodegaKey;
      const direct = stockFlatMap.get(`${sku}__${targetKey}`);
      if (direct !== undefined) return direct;
      const fallback = stockFlatMap.get(`${sku}__${bodegaKey}`);
      if (fallback !== undefined) return fallback;
      return stock[targetKey]?.[sku] || stock[bodegaKey]?.[sku] || 0;
    },
    [warehouseAliasMap, stockFlatMap, stock]
  );

  const handlePagar = async (
    pagos: { metodo: MetodoCobroPos; monto: number }[],
    options?: { requiereFacturaElectronica?: boolean; efectivoRecibido?: number }
  ): Promise<Venta | void> => {
    // RN-57: Validacion estricta de Turno de Caja Abierto
    if (!isTurnoAbierto || !turnoActivo) {
      Swal.fire({
        icon: 'error',
        title: 'Operación Bloqueada',
        text: 'Debe abrir un Turno de Caja antes de poder registrar pagos o facturar.',
        confirmButtonColor: 'var(--primary-color)'
      }).then(() => {
        setShowAperturaModal(true);
      });
      return;
    }

    // SPEC-013: Validación obligatoria de Vendedor Identificado
    if (!currentUser) {
      await Swal.fire({
        icon: 'warning',
        title: 'Vendedor No Identificado',
        text: 'Debes seleccionar tu perfil de vendedor e ingresar tu PIN de 4 dígitos antes de facturar.',
        confirmButtonText: 'Identificarse Ahora',
        confirmButtonColor: '#4f46e5',
      });
      setShowUserSwitchModal(true);
      return;
    }

    // RN-07 y RN-01 se validan en PaymentPanel, pero si llegamos aquí, el carrito tiene items.
    let transfer = 0;
    let card = 0;
    let cash = 0;
    let credit = 0;
    let creditDate = '';
    const requiereFE = options?.requiereFacturaElectronica ?? (cliente?.exigeFacturaElectronica || false);

    pagos.forEach(p => {
      if (p.metodo === 'EFECTIVO') cash += p.monto;
      else if (p.metodo === 'NEQUI' || p.metodo === 'DAVIPLATA' || p.metodo === 'QR_BANCOLOMBIA' || (p.metodo as any) === 'TRANSFERENCIA') transfer += p.monto;
      else if (p.metodo === 'DATAFONO') card += p.monto;
      else if (p.metodo === 'CREDITO') credit += p.monto;
    });

    if (credit > 0) {
      const { value: date } = await Swal.fire({
        title: 'Venta a Crédito',
        input: 'date',
        inputLabel: 'Fecha Límite de Pago',
        showCancelButton: true,
        confirmButtonText: 'Confirmar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: 'var(--primary-color)'
      });

      if (!date) return; // Cancelado por el usuario
      creditDate = date;

      const currentDebt = getClienteDeuda(cliente!.id);
      const proposedDebt = currentDebt + credit;
      if (proposedDebt > cliente!.cupoCredito) {
        Swal.fire({
          icon: 'error',
          title: 'Límite Excedido',
          text: `Cupo disponible: $${Math.max(0, cliente!.cupoCredito - currentDebt).toLocaleString('es-CO')}`
        });
        return;
      }
    }

    // SDD 010: Validación estricta de stock local con Bypass Guiado desde Bodega Principal
    const whStatePagar = typeof useWarehouseStore?.getState === 'function' ? useWarehouseStore.getState() : undefined;
    const bodegasState = whStatePagar?.bodegas || bodegas;
    const bodegaPrincipalObj = bodegasState.find((b) => b.tipo === 'PRINCIPAL' || b.id === 'b-1' || b.esencial) || {
      id: 'b-1',
      nombre: 'Bodega Principal Central',
    };

    const activeDraftObj = activeDraftId ? (drafts.find((d) => d.id === activeDraftId) as any) : null;
    const invStateForPagar = useInventoryStore.getState();
    const currentStockForPagar = invStateForPagar.stock || stock;
    const currentReservedForPagar = invStateForPagar.stockReserved || stockReserved || {};

    // Agregar cantidades por SKU/productoId canónico para evitar bypass por líneas repetidas en el carrito
    const aggregatedCartGroups = new Map<
      string,
      {
        cartItem: (typeof cartLineas)[number];
        catalogProduct: Product | undefined;
        sku: string;
        cantPedida: number;
      }
    >();
    for (const cartItem of cartLineas) {
      const sku = cartItem.sku;
      const catalogProduct = activeProducts.find((p) => p.sku === sku || p.id === cartItem.productoId);
      if (catalogProduct?.control_inventario === false) continue;

      const canonicalGroupKey = catalogProduct?.sku || catalogProduct?.id || sku || cartItem.productoId;
      const qty = Number(cartItem.cantidad) || 0;
      const existingGroup = aggregatedCartGroups.get(canonicalGroupKey);
      if (existingGroup) {
        existingGroup.cantPedida += qty;
      } else {
        aggregatedCartGroups.set(canonicalGroupKey, {
          cartItem,
          catalogProduct,
          sku: catalogProduct?.sku || sku,
          cantPedida: qty,
        });
      }
    }

    for (const { cartItem, catalogProduct, sku, cantPedida } of aggregatedCartGroups.values()) {
      const netAvailable =
        Object.keys(currentStockForPagar).length === 0
          ? Infinity
          : getNetAvailableStock(
              currentStockForPagar,
              currentReservedForPagar,
              catalogProduct || { id: cartItem.productoId, sku },
              bodegaActivaId || bodegaActivaNombre,
              bodegasState
            );
      const ownReserved = activeDraftObj?.prefacturaId ? cantPedida : 0;
      const stockLocal = netAvailable === Infinity ? Infinity : Math.max(0, netAvailable + ownReserved);

      if (stockLocal !== Infinity && cantPedida > stockLocal + 1e-6) {
        const faltante = Math.round((cantPedida - stockLocal) * 1000) / 1000;
        const { bucket: centralBucket } = resolveWarehouseStockBucket(currentStockForPagar, bodegaPrincipalObj, bodegasState);
        const stockCentral = centralBucket[sku] || 0;

        if (stockCentral < faltante || netAvailable < cantPedida) {
          await Swal.fire({
            icon: 'error',
            title: 'Stock Insuficiente',
            text: formatInsufficientStockError(stockLocal),
            confirmButtonColor: 'var(--primary-color)',
          });
          return;
        }

        // Modal de Bypass Guiado
        const bypassConfirm = await Swal.fire({
          icon: 'warning',
          title: 'Stock Local Insuficiente',
          html: `
            <div style="font-family: inherit; text-align: left;">
              <p style="font-size: 14px; color: #334155; margin-bottom: 8px;">El mostrador dispone de <b>${stockLocal}</b> ${cartItem.unidad} de <b>${cartItem.nombre}</b> (Faltan <b>${faltante}</b> ${cartItem.unidad}).</p>
              <div style="background: #f0fdf4; border: 1px solid #86efac; border-radius: 8px; padding: 10px; margin-bottom: 10px;">
                <p style="margin: 0; color: #166534; font-weight: bold; font-size: 13px;">⚡ Existencia en Bodega Principal:</p>
                <p style="margin: 4px 0 0 0; font-size: 15px; color: #15803d; font-weight: 700;">${stockCentral} ${cartItem.unidad} disponibles en ${bodegaPrincipalObj.nombre}</p>
              </div>
              <p style="font-size: 13px; color: #64748b; margin: 0;">¿Desea autorizar el traslado rápido de <b>${faltante} ${cartItem.unidad}</b> a este Punto de Venta para completar la venta?</p>
            </div>
          `,
          showCancelButton: true,
          confirmButtonText: '⚡ Autorizar Traslado y Cobrar',
          cancelButtonText: 'Cancelar Venta',
          confirmButtonColor: '#0ea5e9',
          cancelButtonColor: '#64748b',
        });

        if (!bypassConfirm.isConfirmed) {
          return;
        }

        // Ejecución inmediata del traslado atómico
        const transferRes = ejecutarAbastecimientoInmediato({
          bodegaPrincipalId: bodegaPrincipalObj.id,
          sucursalId: bodegaActivaId,
          productoId: cartItem.productoId,
          cantidad: faltante,
          usuarioResponsable: userRole || 'cajero-pos',
          motivo: 'BYPASS_VENTA_MOSTRADOR',
        });

        if (transferRes.error) {
          await Swal.fire({
            icon: 'error',
            title: 'Error en Abastecimiento',
            text: transferRes.error,
          });
          return;
        }

        // Reflejar de inmediato en el estado reactivo de stock del componente
        setStock((prev: Record<string, Record<string, number>>) => {
          const updated = { ...prev };
          if (!updated[bodegaPrincipalObj.id]) updated[bodegaPrincipalObj.id] = {};
          if (!updated[bodegaActivaId]) updated[bodegaActivaId] = {};
          updated[bodegaPrincipalObj.id][sku] = transferRes.data!.stockOrigenRestante;
          updated[bodegaActivaId][sku] = transferRes.data!.stockSucursalNuevo;
          return updated;
        });
      }
    }

    const activeTenantId = activeTenant?.id || 'tenant-01';
    const resolvedWh = resolveWarehouseKey(bodegaActivaId || bodegaActivaNombre, bodegasState);
    const idempKey = generateId('idemp-pos');
    const boundVendorId = activeVendorObj?.id || activeVendorId || currentUser.empleadoId;
    const boundVendorName = activeVendorObj?.nombre || activeVendorObj?.corto || currentUser.nombre;

    const lifecycleRes = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: idempKey,
      tenantId: activeTenantId,
      origen: 'POS_DIRECTO',
      bodegaId: resolvedWh.bodegaId,
      bodegaNombre: resolvedWh.bodegaNombre,
      cajaId: turnoActivo.cajaId,
      turnoId: turnoActivo.id,
      vendedorId: boundVendorId,
      vendedorNombre: boundVendorName,
      cajeroId: turnoActivo.cajeroId || currentUser.empleadoId,
      cajeroNombre: (turnoActivo as any).cajeroNombre || currentUser.nombre,
      clienteId: cliente ? cliente.id : null,
      clienteNombre: cliente ? cliente.nombre : 'Consumidor Final',
      clienteIdentificacion: cliente ? cliente.identificacion : '',
      prefacturaId: activeDraftObj?.prefacturaId || undefined,
      draftId: activeDraftId || undefined,
      items: cart.map((item) => {
        const listPrice = Number(getProductPrice(item.product)) || 0;
        const unitPrice = item.precioOverride !== undefined ? Number(item.precioOverride) : listPrice;
        const qty = Number(item.cantidad);
        return {
          productoId: item.product.id,
          sku: item.product.sku,
          nombre: item.product.nombre,
          cantidad: qty,
          precioLista: listPrice,
          precioFinal: unitPrice,
          costoUnitario: item.product.precio_compra,
          subtotal: Math.round(qty * unitPrice),
        };
      }),
      subtotal,
      descuentoTotal: totalDescuento,
      totalFinal,
      pagos: pagos.map((p) => ({
        metodoPago: (p.metodo as any) === 'TRANSFERENCIA' ? 'TRANSFERENCIA' : p.metodo,
        monto: p.monto,
      })),
      efectivoRecibido: options?.efectivoRecibido,
      fechaVencimiento: creditDate || undefined,
      requiereFacturaElectronica: requiereFE,
      isMockMode: import.meta.env.MODE === 'test' ? undefined : false,
    });

    if (!lifecycleRes.ok || !lifecycleRes.ventaId) {
      await Swal.fire({
        icon: 'error',
        title: 'No se pudo procesar la venta',
        text: lifecycleRes.error || 'Error al registrar la venta unificada.',
        confirmButtonColor: 'var(--primary-color)',
      });
      return;
    }

    const vtaId = lifecycleRes.ventaId;
    const orderNo = lifecycleRes.consecutivoFactura || `VTA-${vtaId.slice(0, 8)}`;

    let consecutivoFiscal: string | undefined = undefined;
    if (requiereFE) {
      try {
        const resFiscal = resolucionService.consumirConsecutivoFiscal();
        consecutivoFiscal = resFiscal.consecutivoCompleto;

        const store = useResolucionStore.getState();
        const nuevaFactura: FacturaElectronicaRegistro = {
          id: generateId('fe'),
          ventaId: vtaId,
          resolucionId: resFiscal.resolucionId,
          prefijo: resFiscal.prefijo,
          numeroConsecutivo: resFiscal.numero,
          consecutivoCompleto: resFiscal.consecutivoCompleto,
          fechaEmision: new Date().toISOString(),
          clienteNit: cliente?.identificacion || '222222222222',
          clienteNombre: cliente?.nombre || 'Consumidor Final',
          clienteEmail: cliente?.email || 'consumidorfinal@pezcaderia.com',
          clienteDireccion: cliente?.direccion,
          clienteCiudadDane: cliente?.ciudad || '11001',
          subtotal,
          totalIva: 0,
          total: totalFinal,
          estadoSiigo: 'PENDIENTE',
        };

        store.addFacturaElectronica(nuevaFactura);

        const resolucionObj = store.getResolucionById(resFiscal.resolucionId);
        if (resolucionObj) {
          const payload = siigoPayloadMapper.buildInvoicePayload({
            venta: {
              id: vtaId,
              fecha: new Date().toISOString(),
              clienteId: cliente ? cliente.id : null,
              cajeroId: currentUser.empleadoId,
              lineas: cartLineas,
              subtotal,
              descuentoGlobalPct: descuentoGlobal,
              descuentoGlobalValor,
              totalFinal,
              formaPago: credit > 0 ? 'CREDITO' : 'EFECTIVO',
              requiereFacturaElectronica: true,
              estadoSiigo: 'PENDIENTE',
              idempotencyKey: idempKey,
            },
            cliente: cliente
              ? {
                  identificacion: cliente.identificacion,
                  nombre: cliente.nombre,
                  email: cliente.email,
                  direccion: cliente.direccion,
                  ciudadDane: cliente.ciudad,
                }
              : null,
            resolucion: resolucionObj,
            consecutivoInterno: orderNo,
          });

          store.enqueueSiigoItem({
            facturaElectronicaId: nuevaFactura.id,
            ventaId: vtaId,
            consecutivoCompleto: resFiscal.consecutivoCompleto,
            estado: 'PENDIENTE',
            maxIntentos: 5,
            proximoIntento: new Date().toISOString(),
            payloadSiigo: payload,
          });
        }
      } catch (err: any) {
        console.error('Error al generar consecutivo fiscal DIAN:', err);
      }
    }

    // Actualizar precios del cliente
    if (cliente) {
      cart.forEach(item => {
        const finalUnitPrice = item.precioOverride !== undefined ? item.precioOverride : getProductPrice(item.product);
        updateLastClientPrice(cliente.identificacion, item.product.sku, finalUnitPrice);
      });
    }

    const multipleMethods = pagos.length > 1;
    const paymentString = pagos.map(p => `${p.metodo}`).join(' + ');

    const newVenta: Venta & { sucursalId?: string; bodegaId?: string } = {
      id: vtaId,
      clienteId: cliente ? cliente.id : null,
      clienteNombre: cliente ? cliente.nombre : 'Consumidor Final',
      clienteIdentificacion: cliente ? cliente.identificacion : '',
      fecha: new Date().toISOString(),
      sucursalId: resolvedWh.bodegaId,
      bodegaId: resolvedWh.bodegaId,
      items: cart.map(item => {
        const unitPrice = item.precioOverride !== undefined ? item.precioOverride : getProductPrice(item.product);
        return {
          sku: item.product.sku,
          nombre: item.product.nombre,
          cantidad: Number(item.cantidad),
          precioUnitario: unitPrice,
          descuento: 0,
          subtotal: Number(item.cantidad) * unitPrice
        };
      }),
      subtotal: subtotal,
      descuento: totalDescuento,
      total: totalFinal,
      metodoPago: multipleMethods ? 'MIXTO' : (credit > 0 ? 'CREDITO' : 'CONTADO'),
      montoPagadoEfectivo: cash,
      montoPagadoTransferencia: transfer,
      montoPagadoTarjeta: card,
      montoPagadoCredito: credit,
      cambioEntregado: lifecycleRes.cambioEntregado,
      actor: currentUser.nombre,
      consecutivoInterno: orderNo,
      consecutivoFiscal,
      requiereFacturaElectronica: requiereFE,
      vendedorId: boundVendorId,
      vendedorNombre: boundVendorName,
      cajeroId: turnoActivo.cajeroId || currentUser.empleadoId,
      cajeroNombre: (turnoActivo as any).cajeroNombre || currentUser.nombre,
      metadata: {
        vendedor_id: boundVendorId,
        vendedor_nombre: boundVendorName,
      },
    };

    setUltimoTicket({
      venta: { ...newVenta, items: cartLineas, consecutivoInterno: orderNo, consecutivoFiscal },
      cliente: cliente ? { nombre: cliente.nombre, identificacion: cliente.identificacion } : null
    });

    publishEvent(
      'SALE_COMPLETED',
      userRole,
      `Venta liquidada para ${cliente ? cliente.nombre : 'Consumidor Final'} por $${totalFinal.toLocaleString('es-CO')}. (${paymentString})`,
      { cliente, total: totalFinal, requiereFE, items: cart.map(i => ({ sku: i.product.sku, cantidad: i.cantidad })) }
    );

    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: consecutivoFiscal ? `Factura Electrónica ${consecutivoFiscal}` : 'Venta Procesada',
      text: consecutivoFiscal
        ? `Tirilla: ${orderNo} | Total: $${totalFinal.toLocaleString('es-CO')}`
        : `Ticket: ${orderNo} | Total: $${totalFinal.toLocaleString('es-CO')} (${paymentString})`,
      timer: 2000,
      showConfirmButton: false
    });

    if (activeDraftId) {
      setDrafts(prev => prev.filter(x => x.id !== activeDraftId));
      setActiveDraftId(null);
    }

    return newVenta;
  };

  const handleCobroDirectoCajero = async (datos: {
    metodo: 'EFECTIVO' | 'DATAFONO' | 'TRANSFERENCIA';
    montoRecibido: number;
    vueltas: number;
  }) => {
    if (isProcessingDirectPayment) return;
    setIsProcessingDirectPayment(true);
    try {
      let metodoPos: MetodoCobroPos = 'EFECTIVO';
      if (datos.metodo === 'DATAFONO') metodoPos = 'DATAFONO';
      else if (datos.metodo === 'TRANSFERENCIA') metodoPos = 'NEQUI';

      const ventaRes = await handlePagar([{ metodo: metodoPos, monto: totalFinal }], {
        efectivoRecibido: datos.metodo === 'EFECTIVO' ? datos.montoRecibido : undefined,
      });
      if (ventaRes) {
        clearActiveSellerCart();
      }
    } finally {
      setIsProcessingDirectPayment(false);
    }
  };

  const getReturnAmount = (dev: DevolucionPedido) => {
    return (dev.items || []).reduce((sum, item) => {
      const qty = item.cantidadRecibida || 0;
      return sum + qty * (item.precioUnitarioVenta || 0);
    }, 0);
  };

  const handleSaveAlistamiento = (quoteId: string) => {
    const normalizedRole = (userRole || '').trim().toLowerCase();
    if (normalizedRole !== 'admin' && normalizedRole !== 'bodega' && normalizedRole !== 'administrativo') {
      Swal.fire({
        icon: 'error',
        title: 'Acceso Denegado',
        text: 'Solo los roles de Super Administrador, Bodega o Administrativo pueden gestionar el alistamiento de pedidos.',
        confirmButtonColor: '#EF4444'
      });
      return;
    }

    const quoteIndex = quotations.findIndex((q: any) => q.id === quoteId);
    if (quoteIndex === -1) return;

    const quote = quotations[quoteIndex];
    
    const b2bItemsList = quote.items || quote.lineas || [];
    const updatedItems = b2bItemsList.map((item: any, index: number) => {
      const lineKey = getLineKey(item, index);
      const realQty = tempRealQuantities[lineKey] !== undefined ? tempRealQuantities[lineKey] : (item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad);
      return {
        ...item,
        cantidad_real: Number(realQty)
      };
    });

    const updatedSubtotal = updatedItems.reduce((sum: number, item: any) => {
      const qty = item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad;
      const price = item.precioFinal || item.precio || item.precioUnitario || 0;
      return sum + (Number(qty) * Number(price));
    }, 0);

    const updatedQuotations = [...quotations];
    updatedQuotations[quoteIndex] = {
      ...quote,
      items: updatedItems,
      lineas: updatedItems,
      montoTotal: updatedSubtotal,
      subtotal: updatedSubtotal,
      total: updatedSubtotal,
      estado: 'Listo',
      fechaActualizacion: new Date().toISOString()
    };

    setQuotations(updatedQuotations);
    localDb.saveForTenant('quotations', activeTenant?.id || 'tenant-01', updatedQuotations);

    publishEvent(
      'QUOTE_STATUS_CHANGED',
      userRole,
      `Alistamiento completado para el pedido #${quote.id.slice(-6).toUpperCase()}. Estado actualizado a Listo. Total: $${updatedSubtotal.toLocaleString('es-CO')}.`,
      { quoteId, estado: 'Listo', items: updatedItems, montoTotal: updatedSubtotal }
    );

    Swal.fire({
      icon: 'success',
      title: 'Alistamiento Guardado',
      text: `El pedido #${quote.id.slice(-6).toUpperCase()} ha sido alistado con éxito y está listo para despacho. Total: $${updatedSubtotal.toLocaleString('es-CO')}.`,
      confirmButtonColor: '#10B981'
    });

    setB2bFilter('Listo');
  };

  const handlePauseAlistamiento = (quoteId: string) => {
    const normalizedRole = (userRole || '').trim().toLowerCase();
    if (normalizedRole !== 'admin' && normalizedRole !== 'bodega' && normalizedRole !== 'administrativo') {
      Swal.fire({
        icon: 'error',
        title: 'Acceso Denegado',
        text: 'Solo los roles de Super Administrador, Bodega o Administrativo pueden gestionar el alistamiento de pedidos.',
        confirmButtonColor: '#EF4444'
      });
      return;
    }

    const quoteIndex = quotations.findIndex((q: any) => q.id === quoteId);
    if (quoteIndex === -1) return;

    const quote = quotations[quoteIndex];
    const updatedQuotations = [...quotations];
    updatedQuotations[quoteIndex] = {
      ...quote,
      estado: 'Pausado',
      fechaActualizacion: new Date().toISOString()
    };

    setQuotations(updatedQuotations);
    localDb.saveForTenant('quotations', activeTenant?.id || 'tenant-01', updatedQuotations);

    publishEvent(
      'QUOTE_STATUS_CHANGED',
      userRole,
      `Alistamiento pausado para el pedido #${quote.id.slice(-6).toUpperCase()}.`,
      { quoteId, estado: 'Pausado' }
    );

    Swal.fire({
      icon: 'warning',
      title: 'Alistamiento Pausado',
      text: `El pedido #${quote.id.slice(-6).toUpperCase()} ha sido pausado.`,
      confirmButtonColor: '#F59E0B'
    });
  };

  const handleRemoveQuoteItem = (quoteId: string, lineIndex: number) => {
    const quoteIndex = quotations.findIndex((q: any) => q.id === quoteId);
    if (quoteIndex === -1) return;

    const quote = quotations[quoteIndex];
    const itemsList = quote.items || quote.lineas || [];
    const itemToRemove = itemsList[lineIndex];

    Swal.fire({
      title: '¿Eliminar producto del pedido?',
      text: `¿Está seguro de eliminar "${itemToRemove?.nombre || 'este producto'}"${itemToRemove?.detalle ? ` (${itemToRemove.detalle})` : ''} de este pedido?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#EF4444',
      cancelButtonColor: '#64748B'
    }).then(result => {
      if (result.isConfirmed) {
        const updatedItems = itemsList.filter((_: any, idx: number) => idx !== lineIndex);
        
        // Recalcular subtotal con los ítems restantes
        const updatedSubtotal = updatedItems.reduce((sum: number, item: any, index: number) => {
          const lineKey = getLineKey(item, index);
          const qty = tempRealQuantities[lineKey] !== undefined 
            ? tempRealQuantities[lineKey] 
            : (item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad);
          const price = item.precioFinal || item.precio || item.precioUnitario || 0;
          return sum + ((Number(qty) || 0) * Number(price));
        }, 0);

        const updatedQuotations = [...quotations];
        updatedQuotations[quoteIndex] = {
          ...quote,
          items: updatedItems,
          lineas: updatedItems,
          montoTotal: updatedSubtotal,
          subtotal: updatedSubtotal,
          total: updatedSubtotal,
          fechaActualizacion: new Date().toISOString()
        };

        setQuotations(updatedQuotations);
        localDb.save('quotations', updatedQuotations);

        const newTempQuantities: Record<string, number | string> = {};
        updatedItems.forEach((item: any, index: number) => {
          const key = getLineKey(item, index);
          if (tempRealQuantities[key] !== undefined) {
            newTempQuantities[key] = tempRealQuantities[key];
          } else {
            newTempQuantities[key] = item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad;
          }
        });
        setTempRealQuantities(newTempQuantities);

        publishEvent(
          'QUOTE_UPDATED',
          userRole,
          `Producto ${itemToRemove?.nombre || 'de línea'} eliminado del pedido #${quote.id.slice(-6).toUpperCase()}.`,
          { quoteId, lineIndex, remainingItems: updatedItems }
        );

        Swal.fire({
          icon: 'success',
          title: 'Producto Eliminado',
          text: `El producto fue removido del pedido con éxito.`,
          timer: 1500,
          showConfirmButton: false
        });
      }
    });
  };

  const handleAddQuoteItem = async (quoteId: string) => {
    const quoteIndex = quotations.findIndex((q: any) => q.id === quoteId);
    if (quoteIndex === -1) return;

    const quote = quotations[quoteIndex];
    const itemsList = quote.items || quote.lineas || [];

    const productOptionsHtml = activeProducts.map((p: any) => 
      `<option value="${p.sku}">${p.nombre} (${p.sku}) - $${(p.precio_venta_mayorista || p.precio_venta_pos || 0).toLocaleString('es-CO')}</option>`
    ).join('');

    const { value: formValues } = await Swal.fire({
      title: 'Agregar Producto al Pedido',
      width: '500px',
      html: `
        <div style="text-align: left; display: flex; flex-direction: column; gap: 12px; font-family: var(--font-family);">
          <div>
            <label style="font-size: 12px; font-weight: 700; color: #475569;">Producto *</label>
            <select id="swal-add-item-sku" class="swal2-select" style="margin: 4px 0 0 0; width: 100%; height: 38px; font-size: 13px;">
              ${productOptionsHtml}
            </select>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <div>
              <label style="font-size: 12px; font-weight: 700; color: #475569;">Cant. Solicitada (kg/und) *</label>
              <input type="number" step="any" min="0.01" id="swal-add-item-qty" class="swal2-input" value="1" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
            </div>
            <div>
              <label style="font-size: 12px; font-weight: 700; color: #475569;">${tenantCfg.hasFishingModules ? 'Peso Real (Cuarto Frío)' : 'Cantidad Real (Bodega)'} *</label>
              <input type="number" step="any" min="0" id="swal-add-item-real-qty" class="swal2-input" value="1" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
            </div>
          </div>
          <div>
            <label style="font-size: 12px; font-weight: 700; color: #475569;">Especificación / Detalle de Alistamiento</label>
            <input type="text" id="swal-add-item-detail" class="swal2-input" placeholder="Ej: Calibre 500-600g, Empacado al vacío" style="margin: 4px 0 0 0; width: 100%; height: 38px; box-sizing: border-box;" />
          </div>
        </div>
      `,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Agregar Producto',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#10B981',
      cancelButtonColor: '#64748B',
      preConfirm: () => {
        const sku = (document.getElementById('swal-add-item-sku') as HTMLSelectElement)?.value;
        const qtyStr = (document.getElementById('swal-add-item-qty') as HTMLInputElement)?.value;
        const realQtyStr = (document.getElementById('swal-add-item-real-qty') as HTMLInputElement)?.value;
        const detail = (document.getElementById('swal-add-item-detail') as HTMLInputElement)?.value || '';

        const qty = parseFloat(qtyStr);
        const realQty = parseFloat(realQtyStr);

        if (!sku) {
          Swal.showValidationMessage('Debe seleccionar un producto');
          return false;
        }
        if (isNaN(qty) || qty <= 0) {
          Swal.showValidationMessage('Ingrese una cantidad válida mayor a 0');
          return false;
        }
        if (isNaN(realQty) || realQty < 0) {
          Swal.showValidationMessage('Ingrese un peso real válido');
          return false;
        }

        const prod = activeProducts.find(p => p.sku === sku);
        if (!prod) {
          Swal.showValidationMessage('Producto no encontrado');
          return false;
        }

        return {
          product: prod,
          cantidad: qty,
          cantidad_real: realQty,
          detalle: detail.trim()
        };
      }
    });

    if (!formValues) return;

    const { product, cantidad, cantidad_real, detalle } = formValues;

    const client = clientes.find(c => c.id === quote.clienteId);
    let price = product.precio_venta_mayorista || product.precio_venta_pos || 0;
    if (client) {
      if (client.tipoPrecio === 'RESTAURANTE' && product.precio_venta_restaurante) {
        price = product.precio_venta_restaurante;
      } else if (client.tipoPrecio === 'MAYORISTA' && product.precio_venta_mayorista) {
        price = product.precio_venta_mayorista;
      }
    }

    const normalizedDetail = (detalle || '').trim().toLowerCase();
    const existingIndex = itemsList.findIndex((item: any) => 
      item.sku === product.sku && (item.detalle || '').trim().toLowerCase() === normalizedDetail
    );

    const updatedItems = [...itemsList];

    if (existingIndex !== -1) {
      const existing = updatedItems[existingIndex];
      const newReqQty = (Number(existing.cantidad) || 0) + cantidad;
      const existingReal = existing.cantidad_real !== undefined ? existing.cantidad_real : existing.cantidad;
      const newRealQty = (Number(existingReal) || 0) + cantidad_real;

      updatedItems[existingIndex] = {
        ...existing,
        cantidad: newReqQty,
        cantidad_real: newRealQty
      };
    } else {
      const newItem = {
        id: `line_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        sku: product.sku,
        nombre: product.nombre,
        cantidad: cantidad,
        cantidad_real: cantidad_real,
        precio: price,
        precioFinal: price,
        precioUnitario: price,
        detalle: detalle
      };
      updatedItems.push(newItem);
    }

    const newTempQuantities: Record<string, number | string> = { ...tempRealQuantities };
    updatedItems.forEach((item: any, idx: number) => {
      const key = getLineKey(item, idx);
      if (newTempQuantities[key] === undefined) {
        newTempQuantities[key] = item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad;
      }
    });
    setTempRealQuantities(newTempQuantities);

    const newSubtotal = updatedItems.reduce((sum: number, item: any, idx: number) => {
      const key = getLineKey(item, idx);
      const itemQty = newTempQuantities[key] !== undefined 
        ? newTempQuantities[key]
        : (item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad);
      const itemPrice = item.precioFinal || item.precio || item.precioUnitario || 0;
      return sum + (Number(itemQty) || 0) * Number(itemPrice);
    }, 0);

    const updatedQuotations = [...quotations];
    updatedQuotations[quoteIndex] = {
      ...quote,
      items: updatedItems,
      lineas: updatedItems,
      subtotal: newSubtotal,
      total: newSubtotal,
      fechaActualizacion: new Date().toISOString()
    };

    setQuotations(updatedQuotations);
    localDb.saveForTenant('quotations', activeTenant?.id || 'tenant-01', updatedQuotations);

    publishEvent(
      'QUOTE_UPDATED',
      userRole,
      `Producto ${product.nombre}${detalle ? ` (${detalle})` : ''} agregado al pedido #${quote.id.slice(-6).toUpperCase()}.`,
      { quoteId, productSku: product.sku, cantidad, detalle }
    );

    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: 'Producto Agregado',
      text: `Se agregó ${product.nombre} al pedido.`,
      showConfirmButton: false,
      timer: 2000
    });
  };

  const handleEditQuoteItemDetail = async (quoteId: string, lineIndex: number) => {
    const quoteIndex = quotations.findIndex((q: any) => q.id === quoteId);
    if (quoteIndex === -1) return;

    const quote = quotations[quoteIndex];
    const itemsList = quote.items || quote.lineas || [];
    const currentItem = itemsList[lineIndex];
    if (!currentItem) return;

    const { value: newDetail } = await Swal.fire({
      title: 'Editar Especificación de Producto',
      text: `Producto: ${currentItem.nombre}`,
      input: 'text',
      inputValue: currentItem.detalle || '',
      inputPlaceholder: 'Ej: Calibre 500-600g, Deshuesado, etc.',
      showCancelButton: true,
      confirmButtonText: 'Guardar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: 'var(--primary-color)'
    });

    if (newDetail === undefined) return;

    const updatedItems = [...itemsList];
    updatedItems[lineIndex] = {
      ...currentItem,
      detalle: newDetail.trim()
    };

    const updatedQuotations = [...quotations];
    updatedQuotations[quoteIndex] = {
      ...quote,
      items: updatedItems,
      lineas: updatedItems,
      fechaActualizacion: new Date().toISOString()
    };

    setQuotations(updatedQuotations);
    localDb.saveForTenant('quotations', activeTenant?.id || 'tenant-01', updatedQuotations);

    publishEvent(
      'QUOTE_UPDATED',
      userRole,
      `Especificación de ${currentItem.nombre} actualizada a: "${newDetail.trim()}".`,
      { quoteId, lineIndex, newDetail: newDetail.trim() }
    );

    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: 'Especificación Actualizada',
      showConfirmButton: false,
      timer: 1500
    });
  };

  const handleFacturarB2B = useActionLogger('POSCart', 'FacturarB2B', async (quoteId: string) => {
    const quote = quotations?.find(q => q.id === quoteId);
    if (!quote) return;

    const client = clientes.find(c => c.id === quote.clienteId);
    if (!client) {
      Swal.fire({
        icon: 'error',
        title: 'Error de Cliente',
        text: 'No se pudo encontrar el cliente asociado al pedido.',
        confirmButtonColor: 'var(--primary-color)'
      });
      return;
    }

    const b2bItems = quote.items || quote.lineas || [];
    const b2bSubtotal = b2bItems.reduce((sum: number, item: any) => {
      const qty = item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad;
      const price = item.precioFinal || item.precio || item.precioUnitario || 0;
      return sum + qty * price;
    }, 0);

    const appliedDevs = (devoluciones || []).filter(d => selectedDevIds.includes(d.id));
    const totalReturnsCredit = appliedDevs.reduce((sum, d) => sum + getReturnAmount(d), 0);

    const b2bTotalFinal = Math.max(0, b2bSubtotal - totalReturnsCredit);

    if (b2bPaymentMethod === 'CREDITO') {
      if (!fechaVencimientoB2B) {
        Swal.fire({
          icon: 'error',
          title: 'Fecha de Vencimiento Requerida',
          text: 'Debe especificar una fecha de vencimiento para la venta a crédito B2B.',
          confirmButtonColor: 'var(--primary-color)'
        });
        return;
      }
      const todayStr = new Date().toISOString().split('T')[0];
      if (fechaVencimientoB2B < todayStr) {
        Swal.fire({
          icon: 'error',
          title: 'Fecha de Vencimiento Inválida',
          text: 'La fecha de vencimiento no puede ser anterior a la fecha actual.',
          confirmButtonColor: 'var(--primary-color)'
        });
        return;
      }
      const currentDebt = getClienteDeuda(client.id);
      const proposedDebt = currentDebt + b2bTotalFinal;
      if (proposedDebt > client.cupoCredito) {
        Swal.fire({
          icon: 'error',
          title: 'Cupo de Crédito Excedido',
          text: `El cliente no tiene suficiente cupo de crédito. Cupo: $${client.cupoCredito.toLocaleString('es-CO')}. Deuda actual: $${currentDebt.toLocaleString('es-CO')}. Deuda propuesta: $${proposedDebt.toLocaleString('es-CO')}.`,
          confirmButtonColor: 'var(--primary-color)'
        });
        return;
      }
    }

    const confirmResult = await Swal.fire({
      title: '¿Generar Factura Electrónica B2B?',
      html: `
        <div style="text-align: left; font-size: 14px; color: var(--text-primary);">
          <p>Se generará la factura electrónica en Siigo para <strong>${client.nombre}</strong>.</p>
          <div style="margin-top: 12px; padding: 12px; background-color: #F8FAFC; border-radius: 8px; border: 1px solid #E2E8F0;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 6px; font-size: 13px;">
              <span>Subtotal (Peso Real):</span> <strong>$${b2bSubtotal.toLocaleString('es-CO')}</strong>
            </div>
            ${totalReturnsCredit > 0 ? `
            <div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: #3B82F6; font-size: 13px;">
              <span>(-) Crédito por Devolución:</span> <strong>-$${totalReturnsCredit.toLocaleString('es-CO')}</strong>
            </div>
            ` : ''}
            <div style="display: flex; justify-content: space-between; padding-top: 6px; border-top: 1px dashed #CBD5E1; font-size: 16px; font-weight: bold; color: var(--primary-color);">
              <span>Total a Cobrar:</span> <span>$${b2bTotalFinal.toLocaleString('es-CO')}</span>
            </div>
          </div>
          <p style="margin-top: 12px; font-size: 12px; color: #64748B;">Esta acción descontará el stock real de la bodega principal y registrará la factura en cartera si es a crédito.</p>
        </div>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, Facturar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: 'var(--primary-color)',
      cancelButtonColor: '#64748B'
    });

    if (!confirmResult.isConfirmed) return;

    Swal.fire({
      title: 'Facturando en Siigo...',
      text: 'Enviando comprobante fiscal y sincronizando inventarios.',
      allowOutsideClick: false,
      didOpen: () => {
        Swal.showLoading();
      }
    });

    const whStateB2B = typeof useWarehouseStore?.getState === 'function' ? useWarehouseStore.getState() : undefined;
    const bodegasB2B = whStateB2B?.bodegas || bodegas;
    const bodegaPrincipalB2B =
      bodegasB2B.find((b) => b.tipo === 'PRINCIPAL' || b.esencial || b.id === 'b-1') ||
      bodegasB2B[0];
    const resolvedB2BWh = resolveWarehouseKey(
      (quote as any).bodegaId || bodegaPrincipalB2B?.id || bodegaActivaId,
      bodegasB2B
    );
    const activeTenantId = activeTenant?.id || 'tenant-01';

    const b2bLifecycleRes = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: `b2b-inline-${quoteId}`,
      tenantId: activeTenantId,
      origen: 'POS_B2B_INLINE',
      bodegaId: resolvedB2BWh.bodegaId,
      bodegaNombre: resolvedB2BWh.bodegaNombre,
      cajaId: turnoActivo?.cajaId,
      turnoId: turnoActivo?.id,
      vendedorId: currentUser?.empleadoId || (quote as any).vendedorId || 'vendedor-b2b',
      vendedorNombre: currentUser?.nombre || (quote as any).vendedorNombre || userRole,
      cajeroId: currentUser?.empleadoId || userRole,
      cajeroNombre: currentUser?.nombre || userRole,
      clienteId: client.id,
      clienteNombre: client.nombre,
      clienteIdentificacion: client.identificacion,
      cotizacionId: quoteId,
      items: b2bItems.map((item: any) => {
        const qty = Number(item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad);
        const price = Number(item.precioFinal || item.precio || item.precioUnitario || 0);
        const listPrice = Number(item.precioLista || price);
        return {
          productoId: item.productoId || item.id || item.sku,
          sku: item.sku,
          nombre: item.nombre,
          cantidad: qty,
          precioLista: listPrice,
          precioFinal: price,
          subtotal: Math.round(qty * price),
          loteId: 'B2B-WMS',
        };
      }),
      subtotal: b2bSubtotal,
      descuentoTotal: totalReturnsCredit,
      totalFinal: b2bTotalFinal,
      pagos: [
        {
          metodoPago: b2bPaymentMethod === 'CREDITO' ? 'CREDITO' : ((b2bPaymentMethod as any) || 'TRANSFERENCIA'),
          monto: b2bTotalFinal,
        },
      ],
      fechaVencimiento: b2bPaymentMethod === 'CREDITO' ? fechaVencimientoB2B : undefined,
      observaciones: observacionesB2B || `Despacho B2B Facturado. Cliente: ${client.nombre}`,
      requiereFacturaElectronica: true,
      isMockMode: import.meta.env.MODE === 'test' ? undefined : false,
    });

    if (!b2bLifecycleRes.ok) {
      Swal.fire({
        icon: 'error',
        title: 'Error al Facturar B2B',
        text: b2bLifecycleRes.error || 'No se pudo completar la facturación B2B unificada.',
        confirmButtonColor: 'var(--primary-color)',
      });
      return;
    }

    const facturaConsecutivo = b2bLifecycleRes.consecutivoFactura || `FAC-${quoteId.slice(0, 8)}`;

    // Actualizar estado cotización
    if (setQuotations) {
      setQuotations((prev: any[]) => prev.map(q => {
        if (q.id === quoteId) {
          return {
            ...q,
            estado: 'Facturado',
            fechaFacturado: new Date().toISOString(),
            facturaNo: facturaConsecutivo,
            totalFinalFacturado: b2bTotalFinal,
            inventarioDescontado: b2bLifecycleRes.stockDescontado,
          };
        }
        return q;
      }));
    }

    // Actualizar estado devoluciones y emitir Notas de Crédito
    if (appliedDevs.length > 0) {
      if (setDevoluciones) {
        setDevoluciones((prev: any[]) => prev.map(d => {
          if (selectedDevIds.includes(d.id)) {
            return {
              ...d,
              estado: 'VALIDADA_FINANZAS',
              fechaValidacion: new Date().toISOString()
            };
          }
          return d;
        }));
      }

      // Emitir Notas de Crédito individuales en Siigo (con referencia real)
      appliedDevs.forEach((dev, idx) => {
        const devAmount = getReturnAmount(dev);
        const ncId = `NC-${facturaConsecutivo}-${idx + 1}`;
        
        publishEvent(
          'METADATA_CONFIGURED',
          userRole,
          `Nota de Crédito ${ncId} emitida exitosamente en Siigo por valor de $${devAmount.toLocaleString('es-CO')} por devolución en pedido #${dev.pedidoNo} (Cliente: ${client.nombre}).`,
          { 
            devolucionId: dev.id, 
            notaCreditoId: ncId, 
            monto: devAmount, 
            clienteId: client.id, 
            facturaDestino: quoteId 
          }
        );
      });
    }

    publishEvent(
      'SALE_COMPLETED',
      userRole,
      `Factura B2B generada para ${client.nombre} por total de $${b2bTotalFinal.toLocaleString('es-CO')} (${b2bPaymentMethod}). Devoluciones cruzadas: ${appliedDevs.length}`,
      { quoteId, client: client.nombre, total: b2bTotalFinal, observaciones: observacionesB2B }
    );

    Swal.fire({
      icon: 'success',
      title: 'Factura Electrónica Generada',
      text: `La factura fue emitida exitosamente en Siigo y el inventario físico ha sido descontado.`,
      confirmButtonColor: '#10B981'
    });

    setSelectedB2BQuoteId(null);
    setSelectedDevIds([]);
    setFechaVencimientoB2B('');
    setObservacionesB2B('');
  });

  // En venta_pos, POSMultivendorView gestiona F2, F4, F6, F8, F9, Ctrl+K y Escape sin duplicación ni wipe de carrito.
  useEffect(() => {
    if (activeSubView === 'venta_pos') return;
  }, [activeSubView]);

  const activeProductsByKey = useMemo(() => {
    const map = new Map<string, Product>();
    for (let i = 0; i < activeProducts.length; i++) {
      const p = activeProducts[i];
      if (!p) continue;
      if (p.id) map.set(p.id, p);
      if (p.sku) map.set(p.sku, p);
    }
    return map;
  }, [activeProducts]);

  const stockMapsCacheRef = useRef<{
    flatStockMap: Record<string, number>;
    breakdownMap: Record<string, any[]>;
    productsRef: Product[];
    bodegasRef: any[];
    stockRef: Record<string, Record<string, number>>;
    batch: number;
  } | null>(null);

  // Resumen y desglose normalizado de existencias por bodega para el POS con parche quirúrgico O(k) (SPEC-064)
  const { flatStockMap, breakdownMap: warehouseStockMap } = useMemo(() => {
    const prev = stockMapsCacheRef.current;
    const canSurgicalPatch =
      prev !== null &&
      prev.productsRef === activeProducts &&
      prev.bodegasRef === bodegas &&
      stockMutationBatch === prev.batch + 1 &&
      Array.isArray(lastUpdatedSkus) &&
      lastUpdatedSkus.length > 0;

    if (canSurgicalPatch && prev) {
      const nextFlat = { ...prev.flatStockMap };
      const nextBreakdown = { ...prev.breakdownMap };
      for (let i = 0; i < lastUpdatedSkus.length; i++) {
        const key = lastUpdatedSkus[i];
        if (!key) continue;
        const prod = activeProductsByKey.get(key);
        if (!prod) continue;
        const { totalStock, bodegas: items } = getProductBodegaStock(prod, stock, bodegas);
        if (prod.id) {
          nextFlat[prod.id] = totalStock;
          nextBreakdown[prod.id] = items;
        }
        if (prod.sku) {
          nextFlat[prod.sku] = totalStock;
          nextBreakdown[prod.sku] = items;
        }
      }
      stockMapsCacheRef.current = {
        flatStockMap: nextFlat,
        breakdownMap: nextBreakdown,
        productsRef: activeProducts,
        bodegasRef: bodegas,
        stockRef: stock,
        batch: stockMutationBatch,
      };
      return { flatStockMap: nextFlat, breakdownMap: nextBreakdown };
    }

    if (
      prev !== null &&
      prev.productsRef === activeProducts &&
      prev.bodegasRef === bodegas &&
      prev.stockRef === stock
    ) {
      return { flatStockMap: prev.flatStockMap, breakdownMap: prev.breakdownMap };
    }

    const built = buildAllProductsStockMap(activeProducts, stock, bodegas);
    stockMapsCacheRef.current = {
      flatStockMap: built.flatStockMap,
      breakdownMap: built.breakdownMap,
      productsRef: activeProducts,
      bodegasRef: bodegas,
      stockRef: stock,
      batch: stockMutationBatch,
    };
    return built;
  }, [activeProducts, activeProductsByKey, stock, bodegas, stockMutationBatch, lastUpdatedSkus]);

  // Cálculos financieros delegados al hook usePOSCart
  // Redirección directa al nuevo Terminal POS Multivendedor SaaS Light Mode (SPEC-056)
  if (activeSubView === 'venta_pos') {
    return (
      <div data-testid="pos-glass-container" className="pos-layout w-full h-full max-h-full min-h-0 flex flex-col overflow-hidden">
        {!isTurnoAbierto && userRole !== 'vendedor' && !currentUser?.cargo?.toLowerCase().includes('mostrador') && (
          <div className="w-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-center py-1 px-3 text-xs font-bold flex items-center justify-center gap-2 rounded-lg backdrop-blur-md shadow-sm shrink-0">
            <AlertCircle size={13} /> ⚠ CAJA CERRADA — Debes abrir un turno antes de cobrar
          </div>
        )}
        <POSMultivendorView
          products={activeProducts}
          stockMap={flatStockMap}
          warehouseStockMap={warehouseStockMap}
          cartItems={cartLineas.map((l: any, idx: number) => {
            const matchedProduct = l.producto || activeProducts.find((p) => p.id === l.productoId);
            return {
              id: l.id || l.lineId || `item-${idx}`,
              product: matchedProduct || {
                id: l.productoId || l.id || `prod-${idx}`,
                sku: l.sku || `SKU-${idx}`,
                nombre: l.nombre || l.descripcion || 'Producto',
                precio_venta_pos: l.precioLista || l.precioFinal || l.precio || 0,
                precio_compra: l.precioCompra || 0,
                unidadMedida: l.unidadMedida || l.unidad || 'kg',
                categoria: l.categoria,
                activo: true,
              },
              cantidad: l.cantidad,
              precioOverride: l.precioLista || l.precioFinal,
              descuentoPct: l.descuentoPct || 0,
              notas: l.notas,
            };
          })}
          onAddToCart={(prod, cant) => handleAddProduct(prod, cant)}
          onUpdateQuantity={(idx, delta) => {
            const linea = cartLineas[idx];
            if (linea) {
              const currentQty = Number(linea.cantidad) || 0;
              const newQty = Math.max(0, currentQty + delta);
              if (delta > 0) {
                const prod =
                  activeProductsById.get(linea.productoId) ||
                  ({ id: linea.productoId, sku: linea.sku } as Product);
                const otherLinesQty = cartLineas.reduce(
                  (sum, l, lIdx) =>
                    lIdx !== idx && (l.productoId === linea.productoId || (linea.sku && l.sku === linea.sku))
                      ? sum + (Number(l.cantidad) || 0)
                      : sum,
                  0
                );
                if (!validateRequestedStock(prod, otherLinesQty + newQty).ok) return;
              }
              actualizarCantidad(linea.productoId, newQty);
            }
          }}
          onSetQuantity={(idx, newQty) => {
            const linea = cartLineas[idx];
            if (linea) {
              const cleanQty = Math.max(0, newQty);
              const currentQty = Number(linea.cantidad) || 0;
              if (cleanQty > currentQty) {
                const prod =
                  activeProductsById.get(linea.productoId) ||
                  ({ id: linea.productoId, sku: linea.sku } as Product);
                const otherLinesQty = cartLineas.reduce(
                  (sum, l, lIdx) =>
                    lIdx !== idx && (l.productoId === linea.productoId || (linea.sku && l.sku === linea.sku))
                      ? sum + (Number(l.cantidad) || 0)
                      : sum,
                  0
                );
                if (!validateRequestedStock(prod, otherLinesQty + cleanQty).ok) return;
              }
              actualizarCantidad(linea.productoId, cleanQty);
            }
          }}
          onUpdatePrice={(idx, newPrice) => {
            const linea = cartLineas[idx];
            if (linea) {
              updateItemPrice(linea.productoId, newPrice);
            }
          }}
          onUpdateDiscount={(idx, discountPct) => {
            const linea = cartLineas[idx];
            if (linea) {
              actualizarDescuentoLinea(linea.productoId, discountPct);
            }
          }}
          onRemoveItem={(idx) => {
            const linea = cartLineas[idx];
            if (linea) removerProducto(linea.productoId);
          }}
          onClearCart={clearActiveSellerCart}
          subtotal={subtotal}
          descuento={totalDescuento}
          total={totalFinal}
          descuentoGlobalTipo={descuentoGlobalValor > 0 ? 'monto' : 'porcentaje'}
          descuentoGlobalValor={descuentoGlobalValor > 0 ? descuentoGlobalValor : descuentoGlobal}
          onApplyGlobalDiscount={(tipo, valor) => {
            if (tipo === 'porcentaje') {
              setDescuentoGlobalValor(0);
              setDescuentoGlobal(valor);
            } else {
              setDescuentoGlobal(0);
              setDescuentoGlobalValor(valor);
            }
          }}
          onRemoveGlobalDiscount={() => {
            setDescuentoGlobal(0);
            setDescuentoGlobalValor(0);
          }}
          onEmitirComanda={async () => {
            const finalNotas = selectedCutNotes.length > 0 ? `[${selectedCutNotes.join(', ')}]` : '';
            await handleGuardarBorrador(finalNotas);
          }}
          onCobrarCaja={
            (userRole === 'vendedor' && !isModoCajero)
              ? undefined
              : () => {
                  if (!isTurnoAbierto || !turnoActivo) {
                    Swal.fire({
                      icon: 'error',
                      title: 'Turno de Caja Requerido',
                      text: 'Debe abrir un Turno de Caja antes de poder registrar cobros o facturar.',
                      confirmButtonColor: 'var(--primary-color)'
                    }).then(() => {
                      setShowAperturaModal(true);
                    });
                    return;
                  }
                  setIsUnifiedPaymentModalOpen(true);
                }
          }
          selectedVendorId={activeVendorId}
          onSelectVendor={handleSelectVendor}
          vendedores={posSellers}
          pendingCountBySellerId={pendingCountBySellerId}
          onEscape={() => {
            if (isUnifiedPaymentModalOpen) setIsUnifiedPaymentModalOpen(false);
            else if (showComandasDrawer) setShowComandasDrawer(false);
            else if (showAperturaModal) setShowAperturaModal(false);
            else if (showArqueoModal) {
              setShowArqueoModal(false);
              setArqueoTurnoSnapshot(null);
            }
            else if (showRetiroModal) setShowRetiroModal(false);
            else if (showCrearProductoModal) setShowCrearProductoModal(false);
            else if (showUserSwitchModal) setShowUserSwitchModal(false);
            else if (showSiigoQueueModal) setShowSiigoQueueModal(false);
            else if (productForWeight) setProductForWeight(null);
          }}
          cliente={cliente}
          onOpenClientModal={handleAgregarCliente}
          comandasPendientesCount={comandasPendientes.length}
          onOpenComandasQueue={() => setShowComandasDrawer(true)}
          isModoCajero={isModoCajero}
          onToggleModoCajero={() => setIsModoCajero((prev) => !prev)}
          onOpenCashControl={() => {
            if (!isTurnoAbierto) {
              setShowAperturaModal(true);
            } else {
              setArqueoTurnoSnapshot(turnoActivo);
              setShowArqueoModal(true);
            }
          }}
          onNavigateCaja={() => setCurrentView('caja')}
          modoCajeroWorkspace={
            <div
              data-testid="modo-cajero-workspace"
              className="flex-1 min-h-0 w-full flex flex-col lg:grid lg:grid-cols-[1fr_420px] xl:grid-cols-[1fr_460px] gap-2.5 p-3 overflow-hidden bg-slate-900"
            >
              {/* Columna Izquierda: Cola Viva FIFO de Comandas de Mostrador */}
              <div className="min-h-0 flex-1 overflow-hidden">
                <LiveComandasQueuePanel
                  comandas={drafts}
                  selectedComandaId={activeDraftId}
                  onSelectComanda={(c) => handleRecuperarPreventa(c.id)}
                  onRefresh={() => {
                    const fresh = PosDraftService.getLocalDrafts();
                    setDrafts(fresh);
                  }}
                />
              </div>

              {/* Columna Derecha: Panel de Liquidación Directa Fricción Cero */}
              <div className="min-h-0 h-full overflow-hidden w-full lg:w-[420px] xl:w-[460px] shrink-0">
                {ultimoTicket ? (
                  <GlassCard
                    className="pos-sidebar-cart p-4 sm:p-5 flex flex-col h-full min-h-0 overflow-y-auto"
                  >
                    <h3 className="text-lg font-black text-white text-center mb-2">Venta Realizada con Éxito</h3>
                    <TicketBuilder
                      venta={ultimoTicket!.venta}
                      cliente={ultimoTicket!.cliente}
                    />
                    <Button
                      variant="primary"
                      onClick={() => setUltimoTicket(null)}
                      className="w-full mt-3 min-h-[48px] text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl active:scale-95 transition-all shadow-lg shadow-emerald-600/30"
                    >
                      Siguiente Cobro
                    </Button>
                  </GlassCard>
                ) : (
                  <DirectCashierCheckoutPanel
                    activeComanda={drafts.find((d) => d.id === activeDraftId) || null}
                    lineas={cartLineas}
                    totalFinal={totalFinal}
                    subtotal={subtotal}
                    totalIva={0}
                    descuento={totalDescuento}
                    onProcesarPago={handleCobroDirectoCajero}
                    onDescartarComanda={() => {
                      if (activeDraftId) {
                        handleCancelarPreventa(activeDraftId);
                      } else {
                        limpiarCarrito();
                      }
                    }}
                    onNuevaVentaDirecta={() => {
                      setActiveDraftId(null);
                      limpiarCarrito();
                      setIsModoCajero(false);
                    }}
                    isProcessing={isProcessingDirectPayment}
                  />
                )}
              </div>
            </div>
          }
          notasDespacho={selectedCutNotes.join(', ')}
          onNotasDespachoChange={(val) => {
            if (val) setSelectedCutNotes([val]);
            else setSelectedCutNotes([]);
          }}
        />

        {/* Modal Unificado de Recaudo en Terminal POS (SPEC-060) */}
        <UnifiedPaymentModal
          isOpen={isUnifiedPaymentModalOpen}
          totalPagar={totalFinal}
          cliente={cliente}
          onClose={() => setIsUnifiedPaymentModalOpen(false)}
          onConfirmPayment={async (payload) => {
            const pagosMapped: { metodo: MetodoCobroPos; monto: number }[] = payload.pagos.map((p) => {
              let m: MetodoCobroPos = 'EFECTIVO';
              if (p.metodo === 'DATAFONO') m = 'DATAFONO';
              else if (p.metodo === 'NEQUI' || p.metodo === 'DAVIPLATA' || p.metodo === 'QR_BANCOLOMBIA' || p.metodo === 'TRANSFERENCIA') {
                m = p.metodo as MetodoCobroPos;
              } else if (p.metodo === 'CREDITO') {
                m = 'CREDITO';
              }
              return { metodo: m, monto: p.monto };
            });
            const cashPagos = payload.pagos.filter((p) => p.metodo === 'EFECTIVO');
            const efectivoSoloEfectivo =
              cashPagos.length > 0
                ? cashPagos.reduce((sum, p) => sum + Number(p.recibido ?? p.monto ?? 0), 0)
                : undefined;

            const ventaRes = await handlePagar(pagosMapped, {
              efectivoRecibido: efectivoSoloEfectivo,
              requiereFacturaElectronica: (payload as any).requiereFacturaElectronica,
            });
            if (!ventaRes) {
              throw new Error('PAYMENT_ABORTED');
            }
            clearActiveSellerCart();
            setIsUnifiedPaymentModalOpen(false);
          }}
        />

        {/* Modal de Balanza / Pesaje Táctil */}
        <ManualWeightModal
          isOpen={productForWeight !== null}
          producto={productForWeight?.product || null}
          precioUnitario={productForWeight?.precioUnitario || 0}
          pesoInicial={productForWeight?.pesoInicial || 1.0}
          onConfirm={(prod, peso) => {
            const existingLine = cartLineas.find(
              (l) => l.productoId === prod.id || (prod.sku && l.sku === prod.sku)
            );
            const existingQty = existingLine ? Number(existingLine.cantidad) || 0 : 0;
            if (!validateRequestedStock(prod as Product, existingQty + peso).ok) return;
            agregarProducto(prod as any, peso, true);
            setProductForWeight(null);
          }}
          onClose={() => setProductForWeight(null)}
        />

        {/* Modal Cola Central de Comandas en Espera */}
        <PendingOrdersDrawer
          isOpen={showComandasDrawer}
          onClose={() => setShowComandasDrawer(false)}
          orders={comandasPendientes}
          onSelectOrder={(ord) => {
            setShowComandasDrawer(false);
            handleRecuperarPreventa(ord.id);
          }}
        />

        {/* Modal de Creación de Producto Rápido */}
        {showCrearProductoModal && (
          <CrearProductoRapidoModal
            isOpen={showCrearProductoModal}
            onClose={() => setShowCrearProductoModal(false)}
            onProductCreated={(prod) => {
              handleAddProduct(prod);
              setShowCrearProductoModal(false);
            }}
          />
        )}

        {/* Modal de Cambio de Usuario */}
        {showUserSwitchModal && (
          <UserSwitchModal
            isOpen={showUserSwitchModal}
            onClose={() => setShowUserSwitchModal(false)}
          />
        )}

        {/* Modal de Apertura de Caja (SPEC-065 Gatekeeper) */}
        {showAperturaModal && (
          <AperturaCajaModal
            userRole={userRole}
            bodegaActiva={
              (typeof useWarehouseStore?.getState === 'function'
                ? useWarehouseStore.getState().getPrimaryBodega?.()?.nombre
                : undefined) || bodegaActivaNombre
            }
            onSuccess={() => {
              setShowAperturaModal(false);
              loadTurnoActivo('caja-1');
            }}
            onCancel={() => setShowAperturaModal(false)}
          />
        )}

        {/* Modal de Arqueo y Cierre de Caja Ciega (SPEC-065) */}
        {showArqueoModal && (arqueoTurnoSnapshot || turnoActivo) && (
          <ArqueoCajaModal
            turnoActivo={(arqueoTurnoSnapshot || turnoActivo)!}
            usuarioId={userRole}
            onSuccess={() => {
              if (!arqueoTurnoSnapshot && turnoActivo) {
                setArqueoTurnoSnapshot(turnoActivo);
              }
              loadTurnoActivo('caja-1');
            }}
            onClose={() => {
              setShowArqueoModal(false);
              setArqueoTurnoSnapshot(null);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="pos-glass-container"
      className="pos-layout w-full h-full min-h-0 flex flex-col gap-1 sm:gap-1.5 animate-fade-in relative p-0 pb-1 overflow-hidden"
      style={{ transform: 'translateZ(0)' }}
    >
      {!isTurnoAbierto && (activeSubView as string) === 'venta_pos' && userRole !== 'vendedor' && !currentUser?.cargo?.toLowerCase().includes('mostrador') && (
        <div className="w-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-center py-1 px-3 text-xs font-bold flex items-center justify-center gap-2 rounded-lg backdrop-blur-md shadow-sm shrink-0">
          <AlertCircle size={13} /> ⚠ CAJA CERRADA — Debes abrir un turno antes de cobrar
        </div>
      )}

      {/* ZONA 1: Header & Breadcrumb Canónico Compacto (SPEC-038 Laptop) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-1 shrink-0">
        <div className="flex items-center gap-2">
          <h1 className="text-lg lg:text-xl font-extrabold text-white tracking-tight">POS</h1>
          <span className="text-xs text-slate-500 hidden sm:inline">|</span>
          {isTurnoAbierto ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Turno #{turnoActivo?.id ? turnoActivo.id.slice(0, 6).toUpperCase() : 'ACTIVO'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
              <AlertCircle size={11} /> Caja Cerrada
            </span>
          )}
        </div>

        {/* Banner de Vendedor Activo y Selector de Turno */}
        <div className="flex items-center gap-2">
          <div
            id="pos-seller-badge"
            className="flex items-center gap-2 bg-slate-900/80 hover:bg-slate-800/80 border border-white/10 rounded-xl px-2.5 py-1 transition-all shadow-md"
          >
            <div
              className={`w-7 h-7 rounded-lg bg-gradient-to-tr ${
                currentUser?.avatarColor || 'from-indigo-600 to-blue-700'
              } text-white font-bold text-xs flex items-center justify-center shadow-xs shrink-0`}
            >
              {getInitials(currentUser?.nombre || 'Vendedor')}
            </div>
            <div className="flex flex-col text-left leading-tight">
              <span className="text-xs font-bold text-slate-100 truncate max-w-[110px] sm:max-w-[150px]">
                {currentUser?.nombre || 'Sin Asignar'}
              </span>
              <span className="text-[10px] font-mono text-cyan-400 uppercase font-bold">
                {currentUser?.rol || userRole}
              </span>
            </div>
            <button
              type="button"
              id="pos-btn-cambiar-vendedor"
              onClick={() => setShowUserSwitchModal(true)}
              className="ml-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-white/10 hover:border-white/20 transition-all shadow-xs cursor-pointer flex items-center gap-1 active:scale-95"
              title="Cambiar vendedor o identificarse con PIN"
            >
              <UserCheck size={12} className="text-cyan-400" />
              <span className="hidden sm:inline">Cambiar</span>
            </button>
          </div>
        </div>
      </div>

      {/* ZONA 1.5: Barra de Asesores Mostrador (Suprimida en venta_pos donde SellerAccordionSelector es canónico) */}
      {isFerreteria && (activeSubView as string) !== 'venta_pos' && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900/80 backdrop-blur-xl border border-cyan-500/20 text-xs shrink-0 shadow-lg select-none">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse"></span>
            <span className="font-bold text-cyan-300 uppercase tracking-wider text-[10px]">
              Asesor Mostrador:
            </span>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar">
            {VENDEDORES_JOSASE.map((v) => (
              <button
                key={v.id}
                type="button"
                id={`btn-vendedor-${v.id}`}
                onClick={() => {
                  setSelectedVendorJosase(v.id);
                  useAppStore.getState().setCurrentUser({
                    empleadoId: v.id,
                    nombre: v.nombre,
                    identificacion: v.id,
                    cargo: 'ASESOR MOSTRADOR',
                    rol: 'vendedor',
                    turnoIniciadoAt: new Date().toISOString(),
                  });
                }}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap active:scale-95 flex items-center justify-center ${
                  selectedVendorJosase === v.id
                    ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-bold'
                    : 'bg-white/5 hover:bg-white/10 text-slate-300 border border-white/5'
                }`}
                title={`Emitir preventa como ${v.nombre}`}
              >
                {v.corto}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ZONA 2: Barra de Control Ergonómica & Pestañas de Subvistas (Dark Glassmorphism) */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 py-1 px-2.5 bg-slate-900/85 backdrop-blur-2xl border border-white/12 rounded-xl shadow-xl shrink-0 text-slate-200">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            onClick={() => setActiveSubView('venta_pos')}
            className={`flex items-center gap-1.5 min-h-[36px] py-1 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              (activeSubView as string) === 'venta_pos'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-xs'
                : 'bg-transparent text-slate-400 hover:bg-white/10 hover:text-slate-100 border border-transparent'
            }`}
          >
            <CreditCard size={14} />
            <span>Venta Rápida (POS)</span>
          </button>

          {/* Toggle Modo Cajero (Caja Única / Cola de Comandas en Vivo) (SPEC-054) */}
          <button
            type="button"
            onClick={() => {
              setActiveSubView('venta_pos');
              setIsModoCajero((prev) => !prev);
            }}
            className={`flex items-center gap-1.5 min-h-[36px] py-1 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              isModoCajero && (activeSubView as string) === 'venta_pos'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-xs ring-1 ring-emerald-400/30'
                : 'bg-transparent text-slate-400 hover:bg-white/10 hover:text-slate-100 border border-transparent'
            }`}
            title="Alternar entre Cola de Comandas en Vivo (Caja Única) y Venta Directa con Catálogo (Atajo: F9)"
            data-testid="btn-toggle-modo-cajero"
          >
            <Receipt size={14} className={isModoCajero ? 'text-emerald-400' : 'text-slate-400'} />
            <span>{isModoCajero ? 'Caja Única (Comandas)' : 'Modo Caja Única'}</span>
            <kbd className="px-1 py-0.2 rounded text-[9px] font-mono bg-black/40 text-emerald-300 border border-emerald-500/20 hidden sm:inline">F9</kbd>
          </button>
          
          <button
            onClick={() => useAppStore.getState().setCurrentView('mostrador')}
            className="flex items-center gap-1.5 min-h-[36px] py-1 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 border border-amber-500/30 shadow-xs"
            title="Cambiar a la vista de mostrador tipo tabla ultra-ligera (10.000 productos sin imágenes)"
            data-testid="btn-ir-a-mostrador-tabla"
          >
            <Zap size={14} className="text-amber-400" />
            <span>Modo Tabla (10K)</span>
          </button>
          
          <button
            onClick={() => setActiveSubView('consolidacion_b2b')}
            className={`flex items-center gap-1.5 min-h-[36px] py-1 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubView === 'consolidacion_b2b'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-xs'
                : 'bg-transparent text-slate-400 hover:bg-white/10 hover:text-slate-100 border border-transparent'
            }`}
          >
            <Truck size={14} />
            <span>Consolidación B2B</span>
            {(quotations || []).filter((q: any) => q.estado === 'Listo').length > 0 && (
              <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full">
                {(quotations || []).filter((q: any) => q.estado === 'Listo').length}
              </span>
            )}
          </button>
          
          <button
            onClick={() => setActiveSubView('canales_digitales')}
            className={`flex items-center gap-1.5 min-h-[36px] py-1 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubView === 'canales_digitales'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-xs'
                : 'bg-transparent text-slate-400 hover:bg-white/10 hover:text-slate-100 border border-transparent'
            }`}
          >
            <RefreshCw size={14} />
            <span>Canales Digitales</span>
            {logIntegracion.filter((l: any) => l.estado === 'PENDIENTE').length > 0 && (
              <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full">
                {logIntegracion.filter((l: any) => l.estado === 'PENDIENTE').length}
              </span>
            )}
          </button>
          
          <button
            onClick={() => setActiveSubView('gestion_kanban')}
            className={`flex items-center gap-1.5 min-h-[36px] py-1 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubView === 'gestion_kanban'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-xs'
                : 'bg-transparent text-slate-400 hover:bg-white/10 hover:text-slate-100 border border-transparent'
            }`}
          >
            <span className="text-xs font-mono font-bold">KB</span>
            <span>Kanban</span>
          </button>
        </div>
        
        {/* Acciones Ergonómicas: Máximo 3 Botones Primarios + Dropdown 'Más Acciones...' */}
        <div className="flex items-center gap-1.5">
          {/* Botón Primario 1: Cobro 1-Tap / Buscar Producto */}
          <button
            onClick={() => {
              const searchInput = document.getElementById('pos-product-search-input');
              if (searchInput) searchInput.focus();
            }}
            className="flex items-center gap-1.5 min-h-[36px] py-1.5 px-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer"
            title="Enfocar catálogo / Nuevo pedido rápido (F8)"
          >
            <span>⚡ Buscar (F8)</span>
          </button>

          {/* Botón Primario 2: Poner en Espera / Preventa */}
          <button
            onClick={() => handleGuardarBorrador()}
            className="flex items-center gap-1.5 min-h-[36px] py-1.5 px-2.5 rounded-lg bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer"
            title={isFerreteria ? 'Guardar preventa con el asesor asignado' : 'Guardar carrito actual en espera'}
          >
            <span>⏸ {isFerreteria ? 'Preventa' : 'En Espera'}</span>
            {drafts.length > 0 && (
              <span className="bg-slate-700 text-cyan-300 text-[10px] font-black px-1.5 py-0.2 rounded-full border border-cyan-500/30">
                {drafts.length}
              </span>
            )}
          </button>

          {/* Botón Primario 2.1: Comandas en Espera (Caja Única Multivendedor SPEC-032) */}
          <button
            data-testid="btn-open-comandas-drawer"
            id="btn-open-comandas-drawer"
            onClick={() => setShowComandasDrawer(true)}
            className="flex items-center gap-1.5 min-h-[44px] py-1.5 px-3 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20 text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer"
            title="Cola Central de Preventas / Comandas para cobro en caja única"
          >
            <span>📋 Comandas</span>
            {comandasPendientes.length > 0 && (
              <span className="bg-cyan-500 text-slate-950 text-[10px] font-black px-1.5 py-0.2 rounded-full">
                {comandasPendientes.length}
              </span>
            )}
          </button>

          {/* Botón Primario 3: Balanza / Peso (Solo si no es ferretería) */}
          {!isFerreteria && (
            <button
              onClick={() => {
                const primerPescado = activeProducts.find(p => {
                  const u = (p.unidadMedida || (p as any).unidad || '').toString().toUpperCase();
                  return u === 'KG' || u === 'KILO' || u === 'KILOS';
                });
                if (primerPescado) {
                  setProductForWeight({
                    product: primerPescado,
                    precioUnitario: getProductPrice(primerPescado),
                    pesoInicial: 1.0
                  });
                } else if (activeProducts[0]) {
                  setProductForWeight({
                    product: activeProducts[0],
                    precioUnitario: getProductPrice(activeProducts[0]),
                    pesoInicial: 1.0
                  });
                }
              }}
              className="flex items-center gap-1.5 min-h-[44px] py-2 px-3 rounded-lg bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer"
              title="Balanza de Mostrador / Pesaje Manual Asistido"
            >
              <span>⚖️ Balanza</span>
            </button>
          )}

          {/* Menú Desplegable 'Más Acciones...' */}
          <div className="relative" data-testid="pos-more-actions-dropdown" id="pos-more-actions-dropdown">
            <button
              onClick={() => setShowHamburger(!showHamburger)}
              className="flex items-center gap-1.5 min-h-[44px] py-2 px-3 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold transition-colors shadow-sm cursor-pointer"
            >
              <Menu size={15} />
              <span className="hidden sm:inline">Más Acciones...</span>
            </button>
            {showHamburger && (
              <div className="absolute right-0 mt-2 w-52 bg-slate-900/95 backdrop-blur-2xl border border-white/12 rounded-xl shadow-2xl z-50 overflow-hidden text-slate-200 py-1">
                {/* Operaciones de Turno y Caja Única (Restringido para Vendedores / Mostrador) */}
                {userRole !== 'vendedor' && !currentUser?.cargo?.toLowerCase().includes('mostrador') && (
                  <>
                    {!isTurnoAbierto ? (
                      <button
                        onClick={() => { setShowAperturaModal(true); setShowHamburger(false); }}
                        className="w-full text-left px-4 py-2 hover:bg-white/10 text-xs font-semibold flex items-center gap-2 text-indigo-400 cursor-pointer"
                      >
                        <Plus size={14} className="text-indigo-400" /> Abrir Turno
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => { setShowRetiroModal(true); setShowHamburger(false); }}
                          className="w-full text-left px-4 py-2 hover:bg-white/10 text-xs font-medium flex items-center gap-2 text-amber-400 cursor-pointer"
                        >
                          <AlertTriangle size={14} className="text-amber-400" /> Arqueo Parcial / Retiro
                        </button>
                        <button
                          onClick={() => {
                            setArqueoTurnoSnapshot(turnoActivo);
                            setShowArqueoModal(true);
                            setShowHamburger(false);
                          }}
                          className="w-full text-left px-4 py-2 hover:bg-white/10 text-xs font-semibold text-rose-400 flex items-center gap-2 cursor-pointer"
                        >
                          <X size={14} /> Cerrar Turno
                        </button>
                      </>
                    )}
                    <div className="border-t border-white/10 my-1"></div>
                  </>
                )}
                <button
                  onClick={() => { setShowRestockModal(true); setShowHamburger(false); }}
                  className="w-full text-left px-4 py-2 hover:bg-white/10 text-xs font-medium flex items-center gap-2 text-slate-300 cursor-pointer"
                >
                  <Truck size={14} className="text-amber-400" /> Reabastecer POS
                </button>
                <button
                  onClick={() => { setShowSiigoQueueModal(true); setShowHamburger(false); }}
                  className="w-full text-left px-4 py-2 hover:bg-white/10 text-xs font-medium flex items-center gap-2 text-slate-300 cursor-pointer"
                >
                  <FileText size={14} className="text-indigo-400" /> Monitor Cola Siigo
                  {colaSiigoPendientes > 0 && (
                    <span className="ml-auto bg-amber-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full">
                      {colaSiigoPendientes}
                    </span>
                  )}
                </button>
                {ultimoTicket && (
                  <button
                    onClick={() => {
                      setShowHamburger(false);
                      const btnImprimir = document.querySelector('[data-testid="btn-imprimir-ticket"]');
                      if (btnImprimir) (btnImprimir as HTMLElement).click();
                    }}
                    className="w-full text-left px-4 py-2 hover:bg-white/10 text-xs font-medium flex items-center gap-2 text-slate-300 cursor-pointer"
                  >
                    <FileText size={14} className="text-slate-400" /> Reimprimir Último Ticket
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ZONA 3: Barra Compacta de Turno (Dark Glassmorphism V8 - Ergonómica Laptop SPEC-038) */}
      <div
        data-testid="pos-kpi-bar"
        className="min-h-[36px] h-9 px-3 bg-slate-900/85 backdrop-blur-2xl border border-white/12 rounded-xl shadow-md flex items-center justify-between gap-3 text-xs shrink-0 select-none overflow-x-auto"
        style={{ boxShadow: 'inset 0 1px 0 0 rgba(255, 255, 255, 0.12)' }}
      >
        {/* KPI 1: Ventas del Turno */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Ventas Turno:</span>
          <span className="text-xs sm:text-sm font-black font-mono text-white">
            ${Math.max(0, ((turnoActivo?.saldoTeoricoGlobal ?? 0) - (turnoActivo?.baseInicial ?? 0))).toLocaleString('es-CO')}
          </span>
        </div>

        {/* KPI 2: Efectivo en Gaveta (Oculto para Vendedores / Mostrador) */}
        {userRole !== 'vendedor' && !currentUser?.cargo?.toLowerCase().includes('mostrador') && (
          <>
            <div className="h-3.5 w-px bg-white/10 shrink-0 hidden sm:block" />
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Efectivo Gaveta:</span>
              <span className="text-xs sm:text-sm font-black font-mono text-emerald-400">
                ${(turnoActivo?.totalEfectivo ?? 0).toLocaleString('es-CO')}
              </span>
              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-white/10 hidden md:inline">
                Tope $1.5M
              </span>
            </div>
          </>
        )}

        <div className="h-3.5 w-px bg-white/10 shrink-0 hidden sm:block" />

        {/* KPI 3: Transacciones Realizadas */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Transacciones:</span>
          <span className="text-xs sm:text-sm font-black font-mono text-indigo-400">
            {(ventas || []).filter((v: any) => v.turnoId === turnoActivo?.id).length || 0}
          </span>
        </div>

        <div className="h-3.5 w-px bg-white/10 shrink-0 hidden sm:block" />

        {/* KPI 4: Sincronización SIIGO / Outbox */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Facturación DIAN:</span>
          <span className={`w-2 h-2 rounded-full shrink-0 ${colaSiigoPendientes > 0 ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`} />
          <span className={`text-[11px] sm:text-xs font-black font-mono ${colaSiigoPendientes > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
            {colaSiigoPendientes > 0 ? `${colaSiigoPendientes} Pendientes` : '✓ Sincronizado'}
          </span>
        </div>
      </div>

      {/* Ticker Interno de Cola y Turnos de Mostrador (SPEC-047) */}
      <div className="mb-0.5 px-1 shrink-0">
        <InternalQueueTicker
          currentTurn={comandasPendientes[0]?.consecutivoTicket || null}
          pendingCount={comandasPendientes.length}
          averageWaitMinutes={comandasPendientes.length > 0 ? Math.min(comandasPendientes.length * 3, 20) : 0}
        />
      </div>

      {(activeSubView as string) === 'venta_pos' ? (
        <>
          {/* F5: Mobile Tab Switcher (< lg) */}
          <div
            role="tablist"
            aria-label="Vista móvil POS"
            data-testid="pos-mobile-switcher"
            className="flex lg:hidden items-center p-1 bg-slate-900/90 backdrop-blur-md rounded-xl border border-white/10 shrink-0 gap-1.5 mb-1 select-none"
          >
            <button
              role="tab"
              type="button"
              aria-selected={mobileTab === 'catalogo'}
              data-testid="pos-mobile-tab-catalogo"
              onClick={() => setMobileTab('catalogo')}
              className={`flex-1 min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileTab === 'catalogo'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Search size={16} />
              <span>Catálogo</span>
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={mobileTab === 'carrito'}
              data-testid="pos-mobile-tab-carrito"
              onClick={() => setMobileTab('carrito')}
              className={`flex-1 min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileTab === 'carrito'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <ShoppingCart size={16} />
              <span>Carrito {cartLineas.length > 0 ? `(${cartLineas.length})` : ''}</span>
            </button>
          </div>
          {/* Grilla Desacoplada: Catálogo, Carrito y Barra de Preventas del Asesor (SPEC-043) / Modo Cajero Híbrido (SPEC-054) */}
          {isModoCajero ? (
            <div
              data-testid="modo-cajero-workspace"
              className="flex-1 min-h-0 w-full flex flex-col lg:grid lg:grid-cols-[1fr_420px] xl:grid-cols-[1fr_460px] gap-2.5 pt-0.5 overflow-hidden"
            >
              {/* Columna Izquierda: Cola Viva FIFO de Comandas de Mostrador */}
              <div className="min-h-0 flex-1 overflow-hidden">
                <LiveComandasQueuePanel
                  comandas={drafts}
                  selectedComandaId={activeDraftId}
                  onSelectComanda={(c) => handleRecuperarPreventa(c.id)}
                  onRefresh={() => {
                    const fresh = PosDraftService.getLocalDrafts();
                    setDrafts(fresh);
                  }}
                />
              </div>

              {/* Columna Derecha: Panel de Liquidación Directa Fricción Cero */}
              <div className="min-h-0 h-full overflow-hidden w-full lg:w-[420px] xl:w-[460px] shrink-0">
                {ultimoTicket ? (
                  <GlassCard
                    className="pos-sidebar-cart p-4 sm:p-5 flex flex-col h-full min-h-0 overflow-y-auto"
                  >
                    <h3 className="text-lg font-black text-white text-center mb-2">Venta Realizada con Éxito</h3>
                    <TicketBuilder
                      venta={ultimoTicket!.venta}
                      cliente={ultimoTicket!.cliente}
                    />
                    <Button
                      variant="primary"
                      onClick={() => setUltimoTicket(null)}
                      className="w-full mt-3 min-h-[48px] text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl active:scale-95 transition-all shadow-lg shadow-emerald-600/30"
                    >
                      Siguiente Cobro
                    </Button>
                  </GlassCard>
                ) : (
                  <DirectCashierCheckoutPanel
                    activeComanda={drafts.find((d) => d.id === activeDraftId) || null}
                    lineas={cartLineas}
                    totalFinal={totalFinal}
                    subtotal={subtotal}
                    totalIva={0}
                    descuento={totalDescuento}
                    onProcesarPago={handleCobroDirectoCajero}
                    onDescartarComanda={() => {
                      if (activeDraftId) {
                        handleCancelarPreventa(activeDraftId);
                      } else {
                        limpiarCarrito();
                      }
                    }}
                    onNuevaVentaDirecta={() => {
                      setActiveDraftId(null);
                      limpiarCarrito();
                      setIsModoCajero(false);
                    }}
                    isProcessing={isProcessingDirectPayment}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 w-full flex flex-col lg:grid lg:grid-cols-[1fr_380px] xl:flex xl:flex-row gap-2.5 pt-0.5 overflow-hidden">
              {/* Columna Izquierda: Catálogo de Productos con su propio scroll */}
              <div className={`min-h-0 flex-1 overflow-hidden pr-0.5 ${mobileTab === 'catalogo' ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'}`}>
                <GlassCard
                  data-testid="pos-catalog-glass-card"
                  className="p-3 sm:p-4 flex flex-col h-full min-h-0 overflow-hidden"
                >
                  <ProductSearchPanel 
                    activeProducts={activeProducts} 
                    dynamicFields={dynamicFields} 
                    cliente={cliente} 
                    getProductPrice={getProductPrice} 
                    getProductStock={getProductStock} 
                    onAddProduct={handleAddProduct} 
                    onOpenCrearProducto={handleOpenCrearProducto}
                    hasWeighingScale={!isFerreteria}
                  />
                </GlassCard>
              </div>

              {/* Columna Central: Carrito de Compras / Factura con scroll desacoplado */}
              <div className={`min-h-0 h-full overflow-hidden w-full lg:w-[380px] xl:w-[420px] shrink-0 ${mobileTab === 'carrito' ? 'flex flex-col flex-1' : 'hidden lg:flex lg:flex-col'}`}>
                {ultimoTicket ? (
                  <GlassCard
                    className="pos-sidebar-cart p-4 sm:p-5 flex flex-col h-full min-h-0 overflow-y-auto"
                  >
                    <h3 className="text-lg font-black text-white text-center mb-2">Venta Realizada con Éxito</h3>
                    <TicketBuilder
                      venta={ultimoTicket!.venta}
                      cliente={ultimoTicket!.cliente}
                    />
                    <Button
                      variant="primary"
                      onClick={() => setUltimoTicket(null)}
                      className="w-full mt-3 min-h-[48px] text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl active:scale-95 transition-all shadow-lg shadow-emerald-600/30"
                    >
                      Nueva Venta
                    </Button>
                  </GlassCard>
                ) : (
                  <div className="flex flex-col h-full min-h-0 flex-1">
                    <CartPanel
                      lineas={cartLineas}
                      cliente={cliente}
                      descuentoGlobalPct={descuentoGlobal}
                      descuentoGlobalValor={descuentoGlobalValor}
                      totales={{ subtotal, descuento: totalDescuento, totalFinal }}
                      drafts={drafts}
                      activeDraftId={activeDraftId}
                      stock={stock as any}
                      bodegaActivaId={bodegaActivaId}
                      bodegaActivaNombre={bodegaActivaNombre}
                      lastClientPrices={lastClientPrices}
                      onUpdateCantidad={actualizarCantidad}
                      onUpdateDescuentoLinea={actualizarDescuentoLinea}
                      onRemoveLinea={removerProducto}
                      onWeightRead={(pid, peso) => actualizarCantidad(pid, peso)}
                      onLimpiarCarrito={limpiarCarrito}
                      onSetLineas={setCartLineas}
                      onUpdatePrecio={updateItemPrice}
                      onResetItemPrice={resetItemPrice}
                      onSelectCliente={handleAgregarCliente}
                      onClearCliente={() => setCliente(defaultClient)}
                      onDescuentoClick={handleDescuentoGlobal}
                      onPagar={async (pagos, opts) => {
                        const res = await handlePagar(pagos, opts);
                        if (!res) return false;
                        limpiarCarrito();
                        return res;
                      }}
                      onGuardarBorrador={(notas) => {
                        const hasCutNotesAlready = selectedCutNotes.length > 0 && notas && notas.includes(`[${selectedCutNotes.join(', ')}]`);
                        const finalNotas = (selectedCutNotes.length > 0 && !hasCutNotesAlready)
                          ? `${notas || ''} [${selectedCutNotes.join(', ')}]`.trim()
                          : (notas || '');
                        handleGuardarBorrador(finalNotas);
                      }}
                      onSetActiveDraftId={setActiveDraftId}
                      onSetDrafts={setDrafts}
                      onSetDescuentoGlobal={setDescuentoGlobal}
                      isTurnoAbierto={isTurnoAbierto}
                      onAbrirTurnoRequest={() => setShowAperturaModal(true)}
                      onCerrarTurnoClick={() => {
                        setArqueoTurnoSnapshot(turnoActivo);
                        setShowArqueoModal(true);
                      }}
                      saldoEfectivoGaveta={turnoActivo?.totalEfectivo ?? 0}
                      topeMaximoGaveta={1500000}
                      onRetiroParcialRequest={() => setShowRetiroModal(true)}
                      isAsesorMostrador={isFerreteria || userRole === 'vendedor' || currentUser?.cargo?.toLowerCase().includes('mostrador')}
                      selectedCutNotes={selectedCutNotes}
                      onToggleCutNote={toggleCutNote}
                      onOpenNotasModal={() => setShowDespachoModal(true)}
                    />
                  </div>
                )}
              </div>

              {/* Columna Derecha: Barra Lateral de Preventas Activas del Vendedor (SPEC-043) */}
              {(isFerreteria || userRole === 'vendedor' || currentUser?.cargo?.toLowerCase().includes('mostrador')) && (
                <div className="hidden xl:flex h-full min-h-0 shrink-0">
                  <VendorTicketSidebar
                    tickets={vendorTickets}
                    vendedorNombre={activeVendorName}
                    onRecuperarTicket={handleRecuperarPreventa}
                    onCancelarTicket={handleCancelarPreventa}
                    isOpen={isVendorSidebarOpen}
                    onToggleOpen={() => setIsVendorSidebarOpen((prev) => !prev)}
                    realtimeConnected={isRealtimeVendorConnected}
                  />
                </div>
              )}
            </div>
          )}
        </>
      ) : activeSubView === 'consolidacion_b2b' ? (
        <div className="animate-fade-in flex flex-col lg:grid lg:grid-cols-[1fr_2fr] gap-4 w-full box-border">
           {/* COLUMNA IZQUIERDA: LISTADO DE PEDIDOS */}
           <div className="flex flex-col gap-3 p-4 bg-slate-900/80 border border-white/10 rounded-2xl shadow-xl backdrop-blur-xl">
             <div className="flex justify-between items-center">
               <div>
                 <span className="text-[10px] text-blue-400 font-bold uppercase tracking-wider">Consolidación</span>
                 <h3 className="text-base font-extrabold text-white mt-0.5">Pedidos B2B</h3>
               </div>
               <button
                 onClick={() => setCurrentView(AppRouteId.PRICES)}
                 className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-500 text-white transition-all shadow-md"
               >
                 <Plus size={13} />
                 <span>Crear Pedido</span>
               </button>
             </div>

             {/* Filter Toggle */}
             <div className="flex bg-slate-950/60 p-1 rounded-xl border border-white/10 gap-1">
               <button
                 onClick={() => setB2bFilter('Listo')}
                 className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                   b2bFilter === 'Listo'
                     ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                     : 'text-slate-400 hover:text-white'
                 }`}
               >
                 Listos ({ (quotations || []).filter((q: any) => q.estado === 'Listo').length })
               </button>
               <button
                 onClick={() => setB2bFilter('Todos')}
                 className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                   b2bFilter === 'Todos'
                     ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                     : 'text-slate-400 hover:text-white'
                 }`}
               >
                 Todos ({ (quotations || []).filter((q: any) => q.estado !== 'Sold' && q.estado !== 'Facturado' && q.estado !== 'Expired').length })
               </button>
             </div>
             
             <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', maxHeight: '550px' }}>
               {(() => {
                 const filteredList = (quotations || []).filter((q: any) => {
                   if (b2bFilter === 'Listo') {
                     return q.estado === 'Listo';
                   } else {
                     return q.estado !== 'Sold' && q.estado !== 'Facturado' && q.estado !== 'Expired';
                   }
                 });

                 if (filteredList.length === 0) {
                   return (
                     <div style={{ textAlign: 'center', padding: '48px 0', color: '#64748B' }}>
                       <FileText size={40} style={{ margin: '0 auto 12px auto', opacity: 0.5, color: '#3B82F6' }} />
                       <p style={{ fontSize: '14px', fontWeight: 600 }}>No hay pedidos B2B {b2bFilter === 'Listo' ? 'listos' : 'pendientes'}.</p>
                       <p style={{ fontSize: '12px', color: '#94A3B8', marginTop: '4px' }}>
                         {b2bFilter === 'Listo'
                           ? (tenantCfg.hasFishingModules ? 'Los pedidos deben completarse en Cuarto Frío.' : 'Los pedidos deben completarse en Bodega / Almacén.')
                           : 'Use la opción "Crear Pedido" para ingresar uno nuevo.'}
                       </p>
                     </div>
                   );
                 }

                 return filteredList.map((q: any) => {
                   const isSelected = selectedB2BQuoteId === q.id;
                   let statusBg = '#F1F5F9';
                   let statusColor = '#64748B';
                   if (q.estado === 'Approved') { statusBg = '#D1FAE5'; statusColor = '#10B981'; }
                   else if (q.estado === 'Listo') { statusBg = '#F0FDF4'; statusColor = '#16A34A'; }
                   else if (q.estado === 'Pausado') { statusBg = '#FEF3C7'; statusColor = '#D97706'; }
                   else if (q.estado === 'Sent') { statusBg = 'var(--primary-light)'; statusColor = 'var(--primary-color)'; }

                   return (
                     <div
                       key={q.id}
                       onClick={() => {
                         setSelectedB2BQuoteId(q.id);
                         setSelectedDevIds([]);
                         const initialQtys: Record<string, number | string> = {};
                         (q.items || q.lineas || []).forEach((item: any, index: number) => {
                           const lineKey = getLineKey(item, index);
                           initialQtys[lineKey] = item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad;
                         });
                         setTempRealQuantities(initialQtys);
                       }}
                       style={{
                         padding: '16px',
                         borderRadius: '12px',
                         border: isSelected ? '2px solid #3B82F6' : '1px solid #E2E8F0',
                         backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.05)' : 'white',
                         cursor: 'pointer',
                         transition: 'all 0.2s ease'
                       }}
                     >
                       <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                         <span style={{ fontWeight: 800, fontSize: '14px', color: '#0F172A' }}>
                           Pedido #{q.id.slice(-6).toUpperCase()}
                         </span>
                         <span style={{
                           fontSize: '11px',
                           fontWeight: 800,
                           padding: '2px 8px',
                           borderRadius: '12px',
                           backgroundColor: statusBg,
                           color: statusColor
                         }}>
                           {q.estado.toUpperCase()}
                         </span>
                       </div>
                       <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '13px', color: '#475569' }}>
                         <div><strong>Cliente:</strong> {q.clienteNombre}</div>
                         <div><strong>Fecha Entrega:</strong> {q.logistica?.fechaEntrega ? new Date(q.logistica.fechaEntrega).toLocaleDateString() : 'No definida'}</div>
                         <div><strong>Conductor:</strong> {q.logistica?.conductor?.nombre || 'No asignado'}</div>
                       </div>
                     </div>
                   );
                 });
               })()}
             </div>
           </div>

          {/* COLUMNA DERECHA: PANELES DE LIQUIDACION */}
          <div className="hr-table-card" style={{ padding: '24px', backgroundColor: 'white', borderRadius: '16px', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column' }}>
            {selectedB2BQuoteId ? (() => {
                const quote = quotations.find((q: any) => q.id === selectedB2BQuoteId);
                if (!quote) return null;

                const client = clientes.find(c => c.id === quote.clienteId);
                const currentDebt = client ? getClienteDeuda(client!.id) : 0;
                const cupoDisponible = client ? Math.max(0, client!.cupoCredito - currentDebt) : 0;

                const b2bItems = quote.items || quote.lineas || [];
                const b2bSubtotal = b2bItems.reduce((sum: number, item: any, index: number) => {
                  const isEditable = quote.estado !== 'Listo';
                  const lineKey = getLineKey(item, index);
                  const qty = isEditable 
                    ? (tempRealQuantities[lineKey] !== undefined ? tempRealQuantities[lineKey] : item.cantidad)
                    : (item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad);
                  const price = item.precioFinal || item.precio || item.precioUnitario || 0;
                  return sum + (Number(qty) || 0) * price;
                }, 0);

                const clientDevs = (devoluciones || []).filter((d: any) => d.clienteId === quote.clienteId && d.estado === 'RECIBIDA_BODEGA');
                const selectedReturnsCredit = clientDevs
                  .filter((d: any) => selectedDevIds.includes(d.id))
                  .reduce((sum, d) => sum + getReturnAmount(d), 0);

                const b2bTotalFinal = Math.max(0, b2bSubtotal - selectedReturnsCredit);

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div style={{ borderBottom: '1px solid #E2E8F0', paddingBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <span style={{ fontSize: '12px', color: '#3B82F6', fontWeight: 700, textTransform: 'uppercase' }}>Detalles de Liquidación</span>
                        <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#0F172A' }}>Pedido #{quote.id.slice(-6).toUpperCase()}</h3>
                      </div>
                      <button 
                        onClick={() => setSelectedB2BQuoteId(null)}
                        style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer' }}
                      >
                        <X size={20} />
                      </button>
                    </div>

                    {/* Items */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                        <h4 style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                          {quote.estado === 'Listo'
                            ? (tenantCfg.hasFishingModules ? '1. Pesos Reales del Cuarto Frío' : '1. Cantidades Reales de Bodega')
                            : 'Ítems del Pedido para Alistamiento'}
                        </h4>
                        {quote.estado !== 'Listo' && (
                          <button
                            onClick={() => handleAddQuoteItem(quote.id)}
                            style={{
                              fontSize: '12px',
                              padding: '6px 12px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              fontWeight: 700,
                              backgroundColor: '#ECFDF5',
                              color: '#059669',
                              border: '1px solid #A7F3D0',
                              borderRadius: '8px',
                              cursor: 'pointer'
                            }}
                          >
                            <Plus size={14} />
                            + Agregar Producto
                          </button>
                        )}
                      </div>
                      <table className="hr-table">
                        <thead>
                          <tr>
                            <th>Producto</th>
                            <th style={{ textAlign: 'right' }}>Pedida</th>
                            <th style={{ textAlign: 'right' }}>Peso Real</th>
                            <th style={{ textAlign: 'right' }}>Precio Pactado</th>
                            <th style={{ textAlign: 'right' }}>Subtotal</th>
                            {quote.estado !== 'Listo' && <th style={{ textAlign: 'center' }}>Acciones</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {b2bItems.map((item: any, index: number) => {
                            const reqQty = item.cantidad;
                            const isEditable = quote.estado !== 'Listo';
                            const lineKey = getLineKey(item, index);
                            const realQty = isEditable 
                              ? (tempRealQuantities[lineKey] !== undefined ? tempRealQuantities[lineKey] : item.cantidad)
                              : (item.cantidad_real !== undefined ? item.cantidad_real : item.cantidad);
                            const price = item.precioFinal || item.precio || item.precioUnitario || 0;
                            return (
                              <tr key={lineKey}>
                                <td style={{ fontWeight: 600 }}>
                                  <div>{item.nombre}</div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                                    <span style={{ fontSize: '11px', color: item.detalle ? '#64748B' : '#94A3B8', fontWeight: item.detalle ? 500 : 400, fontStyle: !item.detalle ? 'italic' : undefined }}>
                                      {item.detalle ? `Especificación: ${item.detalle}` : 'Sin especificación'}
                                    </span>
                                    {isEditable && (
                                      <button
                                        onClick={() => handleEditQuoteItemDetail(quote.id, index)}
                                        title="Editar especificación / detalle de alistamiento"
                                        style={{
                                          background: 'none',
                                          border: 'none',
                                          color: '#3B82F6',
                                          cursor: 'pointer',
                                          padding: '2px',
                                          display: 'inline-flex',
                                          alignItems: 'center'
                                        }}
                                      >
                                        <Edit2 size={12} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td style={{ textAlign: 'right' }}>{reqQty} kg</td>
                                <td style={{ textAlign: 'right' }}>
                                  {isEditable ? (
                                    <input 
                                      type="number"
                                      step="any"
                                      min="0"
                                      value={realQty}
                                      onChange={e => {
                                        const val = e.target.value;
                                        setTempRealQuantities(prev => ({
                                          ...prev,
                                          [lineKey]: val
                                        }));
                                      }}
                                      style={{
                                        width: '80px',
                                        padding: '4px 8px',
                                        border: '1px solid #CBD5E1',
                                        borderRadius: '6px',
                                        textAlign: 'right',
                                        fontWeight: 700,
                                        color: 'var(--primary-color)'
                                      }}
                                    />
                                  ) : (
                                    <span style={{ fontWeight: 700, color: 'var(--primary-color)' }}>{realQty} kg</span>
                                  )}
                                </td>
                                <td style={{ textAlign: 'right' }}>${price.toLocaleString('es-CO')}</td>
                                <td style={{ textAlign: 'right', fontWeight: 700 }}>${((Number(realQty) || 0) * price).toLocaleString('es-CO')}</td>
                                {isEditable && (
                                  <td style={{ textAlign: 'center' }}>
                                    <button
                                      onClick={() => handleRemoveQuoteItem(quote.id, index)}
                                      title="Eliminar producto del pedido"
                                      style={{
                                        background: 'none',
                                        border: 'none',
                                        color: '#EF4444',
                                        cursor: 'pointer',
                                        padding: '4px',
                                        borderRadius: '4px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center'
                                      }}
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {quote.estado === 'Listo' ? (
                      <>
                        {/* Devoluciones */}
                        <div>
                          <h4 style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>2. Saldos a Favor de Devoluciones</h4>
                          {clientDevs.length === 0 ? (
                            <div style={{ padding: '12px', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '13px', color: '#64748B' }}>
                              ℹ️ No hay devoluciones físicas pendientes para este cliente.
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              {clientDevs.map((d: any) => {
                                const amt = getReturnAmount(d);
                                const isChecked = selectedDevIds.includes(d.id);
                                return (
                                  <div
                                    key={d.id}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      padding: '12px',
                                      backgroundColor: isChecked ? 'rgba(59, 130, 246, 0.05)' : '#F8FAFC',
                                      borderRadius: '8px',
                                      border: isChecked ? '1px solid #3B82F6' : '1px solid #E2E8F0',
                                      cursor: 'pointer'
                                    }}
                                    onClick={() => {
                                      setSelectedDevIds(prev => 
                                        prev.includes(d.id) ? prev.filter(id => id !== d.id) : [...prev, d.id]
                                      );
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        readOnly
                                        style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                      />
                                      <div>
                                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                                          Devolución #{d.id.slice(-6).toUpperCase()} ({new Date(d.fechaProgramacion).toLocaleDateString()})
                                        </div>
                                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                                          Conductor: {d.conductorNombre || 'N/A'}
                                        </div>
                                      </div>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                      <strong style={{ fontSize: '14px', color: '#10B981' }}>${amt.toLocaleString('es-CO')}</strong>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Resumen */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', borderTop: '1px solid #E2E8F0', paddingTop: '20px' }}>
                          <div>
                            <h4 style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A', marginBottom: '10px' }}>Forma de Pago</h4>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                onClick={() => setB2bPaymentMethod('CREDITO')}
                                style={{
                                  flex: 1,
                                  padding: '12px',
                                  borderRadius: '10px',
                                  border: b2bPaymentMethod === 'CREDITO' ? '2px solid #3B82F6' : '1px solid #CBD5E1',
                                  backgroundColor: b2bPaymentMethod === 'CREDITO' ? 'rgba(59, 130, 246, 0.05)' : 'white',
                                  fontWeight: 700,
                                  color: b2bPaymentMethod === 'CREDITO' ? '#3B82F6' : '#475569',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <span>💳 Crédito B2B</span>
                                {client && (
                                  <span style={{ fontSize: '10px', fontWeight: 500, color: '#64748B' }}>
                                    Cupo Disp: ${cupoDisponible.toLocaleString('es-CO')}
                                  </span>
                                )}
                              </button>
                              <button
                                onClick={() => setB2bPaymentMethod('CONTADO')}
                                style={{
                                  flex: 1,
                                  padding: '12px',
                                  borderRadius: '10px',
                                  border: b2bPaymentMethod === 'CONTADO' ? '2px solid #10B981' : '1px solid #CBD5E1',
                                  backgroundColor: b2bPaymentMethod === 'CONTADO' ? 'rgba(16, 185, 129, 0.05)' : 'white',
                                  fontWeight: 700,
                                  color: b2bPaymentMethod === 'CONTADO' ? '#10B981' : '#475569',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <span>💵 Pago Contado</span>
                                <span style={{ fontSize: '10px', fontWeight: 500, color: '#64748B' }}>Inmediato</span>
                              </button>
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            {b2bPaymentMethod === 'CREDITO' && (
                              <div>
                                <label style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>Fecha de Vencimiento *</label>
                                <input 
                                  type="date" 
                                  value={fechaVencimientoB2B}
                                  onChange={e => setFechaVencimientoB2B(e.target.value)}
                                  className="swal2-input" 
                                  style={{ margin: '4px 0 0 0', width: '100%', height: '38px', fontSize: '13px', boxSizing: 'border-box' }} 
                                />
                              </div>
                            )}

                            <div>
                              <label style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>Observaciones de Facturación</label>
                              <textarea 
                                value={observacionesB2B}
                                onChange={e => setObservacionesB2B(e.target.value)}
                                placeholder="Anotaciones para la factura y cartera..."
                                style={{ margin: '4px 0 0 0', width: '100%', height: '60px', padding: '8px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', resize: 'none', boxSizing: 'border-box' }}
                              />
                            </div>
                            
                            <div style={{ backgroundColor: '#F8FAFC', padding: '16px', borderRadius: '12px', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, justifyContent: 'flex-end' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#475569' }}>
                                <span>Subtotal Despachado:</span>
                                <span>${b2bSubtotal.toLocaleString('es-CO')}</span>
                              </div>
                              {selectedReturnsCredit > 0 && (
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#ef4444' }}>
                                  <span>(-) Cruce Devolución:</span>
                                  <span>-${selectedReturnsCredit.toLocaleString('es-CO')}</span>
                                </div>
                              )}
                              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #CBD5E1', paddingTop: '8px', fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                                <span>Total Factura:</span>
                                <span style={{ color: 'var(--primary-color)' }}>${b2bTotalFinal.toLocaleString('es-CO')}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
                          <button
                            onClick={() => setSelectedB2BQuoteId(null)}
                            className="btn-secondary"
                            style={{ padding: '12px 24px', borderRadius: '12px', fontWeight: 700 }}
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={() => handleFacturarB2B(quote.id)}
                            className="btn-primary"
                            style={{
                              padding: '12px 24px',
                              borderRadius: '12px',
                              fontWeight: 700,
                              backgroundColor: b2bPaymentMethod === 'CREDITO' ? '#3B82F6' : '#10B981',
                              color: 'white',
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px'
                            }}
                          >
                            <FileText size={18} />
                            <span>Emitir Factura Electrónica</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ padding: '16px', backgroundColor: quote.estado === 'Pausado' ? '#FEF3C7' : '#F0FDF4', borderRadius: '12px', border: quote.estado === 'Pausado' ? '1px solid #F59E0B' : '1px solid #10B981', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: quote.estado === 'Pausado' ? '#D97706' : '#16A34A', fontWeight: 700 }}>
                            <AlertTriangle size={18} />
                            <span>Alistamiento en Progreso ({quote.estado})</span>
                          </div>
                          <p style={{ fontSize: '13px', color: '#475569', margin: 0 }}>
                            {tenantCfg.hasFishingModules
                              ? 'Por favor ingrese los kilos/cantidades reales preparados en el Cuarto Frío para cada ítem. Al terminar, haga clic en "Completar Alistamiento".'
                              : 'Por favor ingrese las cantidades reales preparadas en Bodega / Almacén para cada ítem. Al terminar, haga clic en "Completar Alistamiento".'}
                          </p>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
                          <button
                            onClick={() => setSelectedB2BQuoteId(null)}
                            className="btn-secondary"
                            style={{ padding: '12px 24px', borderRadius: '12px', fontWeight: 700 }}
                          >
                            Cerrar
                          </button>
                          {quote.estado !== 'Pausado' && (
                            <button
                              onClick={() => handlePauseAlistamiento(quote.id)}
                              className="btn-secondary"
                              style={{ padding: '12px 24px', borderRadius: '12px', fontWeight: 700, borderColor: '#F59E0B', color: '#D97706', cursor: 'pointer' }}
                            >
                              Pausar Alistamiento
                            </button>
                          )}
                          <button
                            onClick={() => handleSaveAlistamiento(quote.id)}
                            className="btn-primary"
                            style={{
                              padding: '12px 24px',
                              borderRadius: '12px',
                              fontWeight: 700,
                              backgroundColor: '#10B981',
                              color: 'white',
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px'
                            }}
                          >
                            <Check size={18} />
                            <span>Completar Alistamiento</span>
                          </button>
                        </div>
                      </>
                    )}

                  </div>
                );
              })() : (
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: '#64748B', padding: '48px 0', flex: 1 }}>
                <FileText size={48} style={{ opacity: 0.5, marginBottom: '16px', color: '#94A3B8' }} />
                <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Seleccione un pedido</h3>
                <p style={{ fontSize: '13px', marginTop: '4px' }}>
                  {tenantCfg.hasFishingModules
                    ? 'El sistema cargará los pesos reales del cuarto frío y permitirá aplicar saldos de devolución.'
                    : 'El sistema cargará las cantidades reales de bodega y permitirá aplicar saldos de devolución.'}
                </p>
              </div>
            )}
          </div>
        </div>
        ) : activeSubView === 'gestion_kanban' ? (
          <OrderKanbanView
            onEditOrder={(quote: any) => {
              setSelectedB2BQuoteId(quote.id);
              setSelectedDevIds([]);
              const initialQtys: Record<string, number | string> = {};
              const lines = quote.lineas || quote.items || [];
              lines.forEach((item: any, idx: number) => {
                const lineKey = getLineKey(item, idx);
                const qty = item.pesoReal !== undefined ? item.pesoReal : (item.cantidad_real !== undefined ? item.cantidad_real : (item.cantidadSolicitada !== undefined ? item.cantidadSolicitada : item.cantidad));
                initialQtys[lineKey] = qty !== undefined ? qty : 0;
              });
              setTempRealQuantities(initialQtys);
              setActiveSubView('consolidacion_b2b');
            }}

          />
        ) : (
        <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%' }}>
          
          {/* Encabezado y Simulaciones */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: 'white',
            padding: '24px',
            borderRadius: '16px',
            border: '1px solid #E2E8F0'
          }}>
            <div>
              <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#0F172A', letterSpacing: '-0.5px' }}>Cola de Integraciones Digitales</h2>
              <p style={{ fontSize: '13px', color: '#64748B', marginTop: '4px' }}>
                Monitoree en tiempo real los payloads entrantes de Rappi y Shopify. El worker procesa la cola de forma asíncrona.
              </p>
            </div>
            
            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                onClick={() => {
                  const extId = `SHO-${Math.floor(1000 + Math.random() * 9000)}`;
                  const mockPayload = {
                    signature: 'VALID_CRYPTO_SIGNATURE',
                    clienteId: null,
                    clienteNombre: 'Consumidor Shopify',
                    items: [
                      { sku: 'sku-1', nombre: 'Filete de Salmón Premium', cantidad: 2, precioUnitario: 35000 }
                    ],
                    subtotal: 70000,
                    total: 70000
                  };
                  const newLog = {
                    id: `log-${crypto.randomUUID().slice(0, 8)}`,
                    id_pedido_externo: extId,
                    canal: 'Shopify',
                    fecha_recepcion: new Date().toISOString(),
                    payload_json: JSON.stringify(mockPayload),
                    estado: 'PENDIENTE' as const
                  };
                  setLogIntegracion((prev: any) => [newLog, ...prev]);
                  Swal.fire({
                    icon: 'success',
                    title: 'Pedido Shopify Encolado',
                    text: `Pedido ${extId} agregado a la cola de procesamiento.`,
                    confirmButtonColor: 'var(--primary-color)'
                  });
                }}
                className="btn-primary"
                style={{ backgroundColor: '#10B981', color: 'white', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, border: 'none', cursor: 'pointer' }}
              >
                <Plus size={16} /> Simular Shopify Ok
              </button>

              <button
                onClick={() => {
                  const extId = `RAP-${Math.floor(1000 + Math.random() * 9000)}`;
                  const mockPayload = {
                    signature: 'INVALID_SIGNATURE',
                    clienteId: null,
                    clienteNombre: 'Infiltrado Rappi',
                    items: [
                      { sku: 'sku-2', nombre: 'Camarón Tigre U15', cantidad: 1, precioUnitario: 42000 }
                    ],
                    subtotal: 42000,
                    total: 42000
                  };
                  const newLog = {
                    id: `log-${crypto.randomUUID().slice(0, 8)}`,
                    id_pedido_externo: extId,
                    canal: 'Rappi',
                    fecha_recepcion: new Date().toISOString(),
                    payload_json: JSON.stringify(mockPayload),
                    estado: 'PENDIENTE' as const
                  };
                  setLogIntegracion((prev: any) => [newLog, ...prev]);
                  Swal.fire({
                    icon: 'warning',
                    title: 'Pedido Firma Inválida Encolado',
                    text: `Pedido ${extId} agregado. Rechazo automático por firma de seguridad inválida.`,
                    confirmButtonColor: 'var(--primary-color)'
                  });
                }}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
              >
                <AlertCircle size={16} /> Simular Firma Inválida
              </button>

              <button
                onClick={() => {
                  const extId = `SHO-${Math.floor(1000 + Math.random() * 9000)}`;
                  const mockPayload = {
                    signature: 'VALID_CRYPTO_SIGNATURE',
                    clienteId: null,
                    clienteNombre: 'Cliente Sin Stock',
                    items: [
                      { sku: 'sku-1', nombre: 'Filete de Salmón Premium', cantidad: 9999, precioUnitario: 35000 }
                    ],
                    subtotal: 349965000,
                    total: 349965000
                  };
                  const newLog = {
                    id: `log-${crypto.randomUUID().slice(0, 8)}`,
                    id_pedido_externo: extId,
                    canal: 'Shopify',
                    fecha_recepcion: new Date().toISOString(),
                    payload_json: JSON.stringify(mockPayload),
                    estado: 'PENDIENTE' as const
                  };
                  setLogIntegracion((prev: any) => [newLog, ...prev]);
                  Swal.fire({
                    icon: 'warning',
                    title: 'Pedido Agotado Encolado',
                    text: `Pedido ${extId} solicitando 9999 kg de Salmón. Retenido para revisión por stock insuficiente.`,
                    confirmButtonColor: 'var(--primary-color)'
                  });
                }}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
              >
                <AlertTriangle size={16} /> Simular Stock Agotado
              </button>
            </div>
          </div>

          {/* Tabla de payloads con EnterpriseDataTable estilo AntD / Shadcn */}
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">
              Cola de Payloads JSON Recibidos
            </h3>
            
            <EnterpriseDataTable
              data={logIntegracion}
              rowKey={(l) => l.id}
              searchPlaceholder="Filtrar por canal, ID externo o estado..."
              emptyMessage="No se han recibido eventos de canales digitales. Use los simuladores de arriba."
              columns={[
                {
                  key: 'fecha_recepcion',
                  header: 'Recepción',
                  render: (l) => (
                    <span className="text-slate-400 font-mono text-[11px]">
                      {new Date(l.fecha_recepcion).toLocaleString('es-CO')}
                    </span>
                  )
                },
                {
                  key: 'canal',
                  header: 'Canal',
                  render: (l) => (
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                      l.canal.toLowerCase() === 'shopify'
                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    }`}>
                      {l.canal}
                    </span>
                  )
                },
                {
                  key: 'id_pedido_externo',
                  header: 'ID Externo',
                  render: (l) => <span className="font-mono font-bold text-white">{l.id_pedido_externo}</span>
                },
                {
                  key: 'estado',
                  header: 'Estado',
                  render: (l) => (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      l.estado === 'PROCESADO' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                      l.estado === 'PENDIENTE' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' :
                      l.estado === 'REVISION_MANUAL' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                      'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    }`}>
                      {l.estado}
                    </span>
                  )
                },
                {
                  key: 'id_factura_pos',
                  header: 'Factura POS',
                  render: (l) => <span className="font-mono text-cyan-300 font-semibold">{l.id_factura_pos ? l.id_factura_pos.toUpperCase() : '—'}</span>
                },
                {
                  key: 'detalles',
                  header: 'Detalles / Total',
                  render: (l) => {
                    let itemsCount = 0;
                    let totalVal = 0;
                    try {
                      const data = JSON.parse(l.payload_json);
                      itemsCount = data.items?.length || 0;
                      totalVal = data.total || 0;
                    } catch(e) {}

                    return l.mensaje_error ? (
                      <span className="text-rose-400 font-medium text-xs">{l.mensaje_error}</span>
                    ) : (
                      <span className="text-slate-400 text-xs">
                        {itemsCount} art. • <b className="text-white">${totalVal.toLocaleString('es-CO')}</b>
                      </span>
                    );
                  }
                },
                {
                  key: 'acciones',
                  header: 'Acciones',
                  align: 'center',
                  sortable: false,
                  render: (l) => (
                    <div className="flex items-center gap-1.5 justify-center">
                      {l.estado === 'REVISION_MANUAL' && (
                        <>
                          <button
                            onClick={() => handleAprobarPedidoManual(l.id, 'parcial')}
                            className="px-2 py-1 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10"
                          >
                            Parcial
                          </button>
                          <button
                            onClick={() => handleAprobarPedidoManual(l.id, 'forzar')}
                            className="px-2 py-1 text-[11px] rounded bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                          >
                            Forzar
                          </button>
                        </>
                      )}
                      {l.estado === 'PROCESADO' && (
                        <button
                          onClick={() => {
                            Swal.fire({
                              title: '¿Confirmar cancelación?',
                              text: 'Esta acción emitirá una Nota de Crédito/Devolución y reintegrará el stock.',
                              icon: 'warning',
                              showCancelButton: true,
                              confirmButtonColor: '#EF4444',
                              confirmButtonText: 'Sí, cancelar pedido',
                              cancelButtonText: 'No'
                            }).then((res) => {
                              if (res.isConfirmed) {
                                handleCancelarPedidoDigital(l.id);
                                Swal.fire('Pedido Reversado', 'Stock reintegrado.', 'success');
                              }
                            });
                          }}
                          className="px-2 py-1 text-[11px] rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30"
                        >
                          Cancelar
                        </button>
                      )}
                      {l.estado === 'PENDIENTE' && (
                        <span className="text-[11px] text-slate-500 italic">Procesando...</span>
                      )}
                      {l.estado === 'ERROR' && (
                        <button
                          onClick={() => {
                            setLogIntegracion((prev: any) =>
                              prev.map((item: any) => item.id === l.id ? { ...item, estado: 'PENDIENTE', mensaje_error: undefined } : item)
                            );
                          }}
                          className="px-2 py-1 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-white/10"
                        >
                          Reprocesar
                        </button>
                      )}
                    </div>
                  )
                }
              ]}
            />
          </div>
        </div>
      )}

      {/* Modal de Apertura de Caja */}
      {showAperturaModal && (
        <AperturaCajaModal
          userRole={userRole}
          bodegaActiva={
            (typeof useWarehouseStore?.getState === 'function'
              ? useWarehouseStore.getState().getPrimaryBodega?.()?.nombre
              : undefined) || bodegaActivaNombre
          }
          onSuccess={() => setShowAperturaModal(false)}
          onCancel={() => setShowAperturaModal(false)}
        />
      )}

      {/* Modal de Arqueo de Caja */}
      {showArqueoModal && (arqueoTurnoSnapshot || turnoActivo) && (
        <ArqueoCajaModal
          turnoActivo={(arqueoTurnoSnapshot || turnoActivo)!}
          usuarioId={userRole}
          onSuccess={() => {
            if (!arqueoTurnoSnapshot && turnoActivo) {
              setArqueoTurnoSnapshot(turnoActivo);
            }
            loadTurnoActivoPorCajero(userRole);
          }}
          onClose={() => {
            const wasClosed = !useCashStore.getState().turnoActivo;
            setShowArqueoModal(false);
            setArqueoTurnoSnapshot(null);
            if (wasClosed) {
              setCurrentView(AppRouteId.DASHBOARD);
            }
          }}
        />
      )}

      {/* Modal de Alivio de Caja (Retiro Parcial / Drop) */}
      {showRetiroModal && turnoActivo && (
        <RetiroParcialModal
          turnoId={turnoActivo.id}
          cajeroNombre={(turnoActivo as any).cajeroNombre || turnoActivo.cajeroId || userRole}
          saldoEfectivoGaveta={turnoActivo.totalEfectivo ?? 0}
          topeMaximoGaveta={1500000}
          onClose={() => setShowRetiroModal(false)}
          onSuccess={(res) => {
            setShowRetiroModal(false);
            loadTurnoActivoPorCajero(userRole);
          }}
        />
      )}

      {/* Modal de Solicitud de Reabastecimiento a Bodega Principal */}
      <RestockRequestModal
        isOpen={showRestockModal}
        onClose={() => setShowRestockModal(false)}
        products={products}
        bodegaDestinoId="bodega-pos"
        bodegaDestinoNombre="Punto de Venta Mostrador"
      />

      {/* Modal Táctil de Conmutación de Vendedor con PIN (SPEC-013) */}
      <UserSwitchModal
        isOpen={showUserSwitchModal}
        onClose={() => setShowUserSwitchModal(false)}
        title="Cambiar Vendedor en POS"
        subtitle="Identifícate con tu PIN de 4 dígitos para atribuir tus ventas"
      />

      {/* Modal Táctil de Pesaje Manual Asistido (SPEC-014 Regla 12 Años) */}
      <ManualWeightModal
        isOpen={productForWeight !== null}
        producto={productForWeight?.product || null}
        precioUnitario={productForWeight?.precioUnitario || 0}
        pesoInicial={productForWeight?.pesoInicial || 1.0}
        onConfirm={(prod, peso) => {
          const existingLine = cartLineas.find(
            (l) => l.productoId === prod.id || (prod.sku && l.sku === prod.sku)
          );
          const existingQty = existingLine ? Number(existingLine.cantidad) || 0 : 0;
          if (!validateRequestedStock(prod as Product, existingQty + peso).ok) return;
          agregarProducto(prod as any, peso);
          setProductForWeight(null);
          setTimeout(() => {
            const searchInput = document.getElementById('pos-product-search-input');
            if (searchInput) searchInput.focus();
          }, 50);
        }}
        onClose={() => {
          setProductForWeight(null);
          setTimeout(() => {
            const searchInput = document.getElementById('pos-product-search-input');
            if (searchInput) searchInput.focus();
          }, 50);
        }}
      />

      {/* Monitor Outbox de Facturación Electrónica SIIGO Nube */}
      <SiigoQueueMonitorModal
        isOpen={showSiigoQueueModal}
        onClose={() => setShowSiigoQueueModal(false)}
      />

      {/* Cola Central de Preventas Multivendedor (SPEC-032) */}
      <PendingOrdersDrawer
        isOpen={showComandasDrawer}
        onClose={() => setShowComandasDrawer(false)}
        orders={comandasPendientes}
        onSelectOrder={handleSelectComanda}
      />

      {/* Modal Táctil de Autorización con PIN de Supervisor (SPEC-032 / TASK-032-02) */}
      <SupervisorPinModal
        isOpen={supervisorAuthModal.isOpen}
        onClose={() => setSupervisorAuthModal((prev) => ({ ...prev, isOpen: false }))}
        accion={supervisorAuthModal.accion}
        descripcion={supervisorAuthModal.descripcion}
        onAuthorized={(auth) => {
          supervisorAuthModal.onSuccess(auth);
          setSupervisorAuthModal((prev) => ({ ...prev, isOpen: false }));
        }}
      />

      {/* Modal Bajo Demanda de Notas de Corte y Despacho (SPEC-052) */}
      <DespachoNotasModal
        isOpen={showDespachoModal}
        onClose={() => setShowDespachoModal(false)}
        selectedNotes={selectedCutNotes}
        onToggleNote={toggleCutNote}
        customNotes={customDespachoNotes}
        onCustomNotesChange={setCustomDespachoNotes}
        onConfirm={() => setShowDespachoModal(false)}
      />

      {/* Modal de Creación Rápida de Producto POS (Benchmark SaaS M3) */}
      <CrearProductoRapidoModal
        isOpen={showCrearProductoModal}
        onClose={() => setShowCrearProductoModal(false)}
        onProductCreated={handleProductCreated}
        categoriasExistentes={Array.from(new Set(activeProducts.map((p) => p.categoria).filter(Boolean)))}
      />
    </div>
  );
}
