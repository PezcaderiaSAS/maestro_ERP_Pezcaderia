// src/views/pos/components/CashierKanbanView.tsx
// Tablero Kanban de Caja Única (UI Upgrade Premium): Column Pills, Avatar Stack y Recaudo F9 (SPEC-037)

import React, { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock,
  ShoppingBag,
  CreditCard,
  CheckCircle2,
  Calendar,
  DollarSign,
  AlertCircle,
  Receipt,
  X,
  Layers,
  ArrowRight,
  ArrowLeft,
  Filter,
  Eye,
  LayoutGrid,
  Table,
  Monitor,
  ChevronDown,
  ChevronUp,
  MoreVertical,
  Printer,
  Trash2,
  List,
  Wallet,
} from 'lucide-react';
import type { Prefactura, EstadoPrefactura, MetodoPagoPrefactura } from '../../../types/prefactura.types';
import { useCashierKanbanStore } from '../../../stores/useCashierKanbanStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { useCashStore } from '../../../store/useCashStore';
import { useWarehouseStore } from '../../../store/useWarehouseStore';
import { cashService } from '../../../services/cashService';
import { prefacturaService } from '../../../services/prefacturaService';
import { saleLifecycleService } from '../../../services/saleLifecycleService';
import { resolveWarehouseKey } from '../../../utils/warehouseKeyResolver';
import Swal from 'sweetalert2';
import { QuickPaymentMixedModal } from './QuickPaymentMixedModal';
import { CashierSupermarketTerminal, type SupermarketOrder } from './CashierSupermarketTerminal';
import { SplitPaymentModal, type SplitPaymentPayload } from './SplitPaymentModal';
import { InternalQueueTicker } from './InternalQueueTicker';
import { RegisterCashOutflowModal } from '../../cash/components/RegisterCashOutflowModal';
import { CashFlowPanel } from '../../cash/components/CashFlowPanel';
import type { MixedPaymentPayload } from '../../../schemas/mixedPayment.schema';
import { useAppStore } from '../../../store/useAppStore';
import type { PagoCobroInput } from '../../../types/prefactura.types';

interface CashierKanbanViewProps {
  tenantId?: string;
  cajeroId?: string;
  defaultMode?: 'supermarket' | 'kanban';
  onOpenFlujoCaja?: () => void;
}

export const CashierKanbanView: React.FC<CashierKanbanViewProps> = ({
  tenantId: propTenantId,
  cajeroId: propCajeroId,
  defaultMode = 'kanban',
  onOpenFlujoCaja,
}) => {
  const activeTenant = useAuthStore((s) => s.activeTenant);
  const currentUser = useAuthStore((s) => s.currentUser);

  const tenantId = propTenantId || activeTenant?.id || 'ten-default';
  const cajeroId = propCajeroId || currentUser?.id || 'usr-cajero-default';
  const userRole = useAppStore((s) => s.userRole);
  const appUser = useAppStore((s) => s.currentUser);

  // Desbloqueo de rol: Permite operación interactiva si el usuario tiene rol cajero,
  // admin, o sesión activa en terminal de caja. Solo restringe a modo monitor si es vendedor puro.
  const hasCashierAuthorization =
    (userRole as string) === 'cajero' ||
    userRole === 'admin' ||
    currentUser?.rol === 'cajero' ||
    currentUser?.rol === 'admin' ||
    (appUser?.rol as string) === 'cajero' ||
    appUser?.rol === 'admin' ||
    Boolean(appUser?.cargo?.toLowerCase().includes('caj'));

  const isVendedor = !hasCashierAuthorization && (
    userRole === 'vendedor' ||
    currentUser?.rol === 'vendedor' ||
    appUser?.rol === 'vendedor' ||
    Boolean(appUser?.cargo?.toLowerCase().includes('mostrador') || appUser?.cargo?.toLowerCase().includes('vendedor'))
  );

  const preventas = useCashierKanbanStore((s) => s.preventas);
  const filtroAsesorId = useCashierKanbanStore((s) => s.filtroAsesorId);
  const preventaSeleccionada = useCashierKanbanStore((s) => s.preventaSeleccionada);
  const isModalCobroOpen = useCashierKanbanStore((s) => s.isModalCobroOpen);
  const cargarPreventas = useCashierKanbanStore((s) => s.cargarPreventas);
  const iniciarSuscripcionRealtime = useCashierKanbanStore((s) => s.iniciarSuscripcionRealtime);
  const detenerSuscripcionRealtime = useCashierKanbanStore((s) => s.detenerSuscripcionRealtime);
  const realtimeStatus = useCashierKanbanStore((s) => s.realtimeStatus);
  const setFiltroAsesor = useCashierKanbanStore((s) => s.setFiltroAsesor);
  const focusedPrefacturaId = useCashierKanbanStore((s) => s.focusedPrefacturaId);
  const setFocusedPrefacturaId = useCashierKanbanStore((s) => s.setFocusedPrefacturaId);
  const abrirModalCobro = useCashierKanbanStore((s) => s.abrirModalCobro);
  const cerrarModalCobro = useCashierKanbanStore((s) => s.cerrarModalCobro);
  const moverPreventaAColumna = useCashierKanbanStore((s) => s.moverPreventaAColumna);
  const anularPreventa = useCashierKanbanStore((s) => s.anularPreventa);

  const [metodoSeleccionado, setMetodoSeleccionado] = useState<MetodoPagoPrefactura>('EFECTIVO');
  const [efectivoRecibido, setEfectivoRecibido] = useState<number>(0);
  const [plazoDias, setPlazoDias] = useState<number>(30);
  const [fechaLimite, setFechaLimite] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  });
  const [referenciaComprobante, setReferenciaComprobante] = useState<string>('');
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  // Desglose de ítems expandible por comanda en Columna 1 y Columna 2 (TASK-066-11 / TASK-066-24)
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const toggleExpandItems = (id: string) => {
    setExpandedItems((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutsideMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-kanban-context-menu="true"]')) return;
      setOpenMenuId(null);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [openMenuId]);

  const handleReimprimirComanda = (pref: Prefactura) => {
    setOpenMenuId(null);
    const itemsHtml = (pref.items || [])
      .map(
        (item) =>
          `<div class="flex justify-between gap-2 text-xs"><span>${item.cantidad}x ${item.nombre}</span><span class="font-mono">$${(item.subtotal || item.precioFinal * item.cantidad || item.precioLista * item.cantidad).toLocaleString('es-CO')}</span></div>`
      )
      .join('');
    Swal.fire({
      icon: 'info',
      title: `Reimpresión Comanda ${pref.codigoPreventa}`,
      html: `<div class="text-left text-xs space-y-2">
        <p><strong>Cliente:</strong> ${pref.clienteNombre || 'Consumidor Final'}</p>
        <p><strong>Asesor:</strong> ${pref.vendedorNombre} · ${pref.terminalId || 'POS'}</p>
        <div class="border-t border-slate-700 pt-2 space-y-1">${itemsHtml || '<span class="text-slate-400">Sin detalle de ítems</span>'}</div>
        <p class="border-t border-slate-700 pt-2 font-mono font-bold text-sm">Total: $${pref.total.toLocaleString('es-CO')}</p>
      </div>`,
      confirmButtonText: 'Entendido',
      background: '#0F172A',
      color: '#F8FAFC',
    });
  };

  const handleAnularPreventa = async (pref: Prefactura) => {
    setOpenMenuId(null);
    const result = await Swal.fire({
      icon: 'warning',
      title: '¿Anular preventa?',
      text: `Se anulará la comanda ${pref.codigoPreventa} de ${pref.clienteNombre || 'Consumidor Final'} ($${pref.total.toLocaleString('es-CO')}).`,
      input: 'text',
      inputPlaceholder: 'Motivo de anulación (opcional)',
      showCancelButton: true,
      confirmButtonText: 'Sí, anular',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#EF4444',
      background: '#0F172A',
      color: '#F8FAFC',
    });

    if (result?.isConfirmed) {
      const motivo =
        typeof result.value === 'string' && result.value.trim().length > 0
          ? result.value.trim()
          : 'Anulación desde taquilla Kanban';
      const ok = await anularPreventa(tenantId, pref.id, cajeroId, motivo);
      if (ok) {
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'success',
          title: `Comanda ${pref.codigoPreventa} anulada`,
          timer: 2000,
          showConfirmButton: false,
        });
      }
    }
  };

  const renderContextMenu = (pref: Prefactura) => {
    if (openMenuId !== pref.id) return null;
    const isExpanded = !!expandedItems[pref.id];
    return (
      <div
        data-testid={`kanban-context-menu-${pref.id}`}
        data-kanban-context-menu="true"
        role="menu"
        onClick={(e) => e.stopPropagation()}
        className="absolute right-3 bottom-14 z-30 min-w-[200px] rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 space-y-1"
      >
        <button
          type="button"
          role="menuitem"
          data-testid={`menu-ver-items-${pref.id}`}
          onClick={(e) => {
            e.stopPropagation();
            toggleExpandItems(pref.id);
            setOpenMenuId(null);
          }}
          className="w-full min-h-[44px] px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center gap-2 cursor-pointer transition-colors"
        >
          <List size={14} className="text-sky-400 shrink-0" />
          <span>{isExpanded ? 'Ocultar ítems' : 'Ver ítems'}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          data-testid={`menu-reimprimir-${pref.id}`}
          onClick={(e) => {
            e.stopPropagation();
            handleReimprimirComanda(pref);
          }}
          className="w-full min-h-[44px] px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center gap-2 cursor-pointer transition-colors"
        >
          <Printer size={14} className="text-emerald-400 shrink-0" />
          <span>Reimprimir comanda</span>
        </button>
        <button
          type="button"
          role="menuitem"
          data-testid={`menu-anular-${pref.id}`}
          onClick={(e) => {
            e.stopPropagation();
            handleAnularPreventa(pref);
          }}
          className="w-full min-h-[44px] px-3 py-2 rounded-lg text-left text-xs font-semibold text-rose-400 hover:bg-rose-950/60 flex items-center gap-2 cursor-pointer transition-colors"
        >
          <Trash2 size={14} className="text-rose-400 shrink-0" />
          <span>Anular preventa</span>
        </button>
      </div>
    );
  };

  // Estado del Modo Terminal de Supermercado y Cobro Dividido (SPEC-047)
  const [viewMode, setViewMode] = useState<'supermarket' | 'kanban'>(defaultMode);
  const [isSplitPaymentOpen, setIsSplitPaymentOpen] = useState(false);
  const [selectedSupermarketOrder, setSelectedSupermarketOrder] = useState<SupermarketOrder | null>(null);
  const [selectedSupermarketMethod, setSelectedSupermarketMethod] = useState<'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'MIXTO'>('MIXTO');
  const [showOutflowModal, setShowOutflowModal] = useState(false);
  const [showCashFlowModal, setShowCashFlowModal] = useState(false);

  const storeTurnoActivo = useCashStore((s) => s.turnoActivo);
  const cargarFlujoCajaTurno = useCashStore((s) => s.cargarFlujoCajaTurno);
  const activeCashTurno = useMemo(() => {
    const isOpen = (estado?: string | null) =>
      ['ABIERTA', 'ABIERTO', 'OPEN'].includes(String(estado || '').trim().toUpperCase());
    if (storeTurnoActivo && isOpen(storeTurnoActivo.estado)) {
      return storeTurnoActivo;
    }
    cashService.setTenantId(tenantId);
    const svcTurno = cashService.getTurnoActivoGlobal();
    if (svcTurno && isOpen(svcTurno.estado)) {
      return svcTurno;
    }
    return null;
  }, [storeTurnoActivo, tenantId]);
  const hasOpenCashShift = Boolean(activeCashTurno);

  // Suscripción reactiva en tiempo real al montar la vista de taquilla
  useEffect(() => {
    let isMounted = true;
    let unsubFn: (() => void) | null = null;

    iniciarSuscripcionRealtime(tenantId).then((cleanup) => {
      if (isMounted) {
        unsubFn = cleanup;
      } else if (cleanup) {
        cleanup();
      }
    });

    return () => {
      isMounted = false;
      if (unsubFn) unsubFn();
      detenerSuscripcionRealtime();
    };
  }, [tenantId, iniciarSuscripcionRealtime, detenerSuscripcionRealtime]);

  // Lista única de asesores con preventas activas para la barra de chips
  const asesoresActivos = useMemo(() => {
    const map = new Map<string, { id: string; nombre: string; total: number }>();
    for (const p of preventas) {
      if (!map.has(p.vendedorId)) {
        map.set(p.vendedorId, { id: p.vendedorId, nombre: p.vendedorNombre, total: 1 });
      } else {
        map.get(p.vendedorId)!.total += 1;
      }
    }
    return Array.from(map.values());
  }, [preventas]);

  // Filtrado por Asesor Comercial
  const preventasFiltradas = useMemo(() => {
    if (filtroAsesorId === 'TODOS') return preventas;
    return preventas.filter((p) => p.vendedorId === filtroAsesorId);
  }, [preventas, filtroAsesorId]);

  const ESTADOS_ESPERA = ['PENDIENTE_COBRO', 'PENDIENTE_PAGO', 'EN_COLA', 'CREADO', 'POR_COBRAR'];
  const ESTADOS_EN_COBRO = ['EN_COBRO', 'ATENDIENDO', 'EN_VENTANILLA'];
  const ESTADOS_PAGADAS = ['PAGADA', 'PAGADO', 'FACTURADA', 'DESPACHADA'];

  // Clasificación en las 3 columnas canónicas con homologación de sinónimos y orden FIFO estricto (TASK-066-10 / ERP-UX-010)
  const colEspera = useMemo(
    () =>
      preventasFiltradas
        .filter((p) => ESTADOS_ESPERA.includes(p.estado))
        .sort((a, b) => {
          const timeA = new Date(a.createdAt || (a as any).created_at || 0).getTime();
          const timeB = new Date(b.createdAt || (b as any).created_at || 0).getTime();
          return timeA - timeB;
        }),
    [preventasFiltradas]
  );
  const colEnCobro = useMemo(
    () => preventasFiltradas.filter((p) => ESTADOS_EN_COBRO.includes(p.estado)),
    [preventasFiltradas]
  );
  const colPagadas = useMemo(
    () => preventasFiltradas.filter((p) => ESTADOS_PAGADAS.includes(p.estado)),
    [preventasFiltradas]
  );

  // Ticker reactivo para actualizar los cronómetros de espera en vivo cada 30 segundos
  const [, setTimerTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setTimerTick((t) => t + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Cálculo de tiempo de espera y alerta cromática (TASK-066-10 / ERP-UX-010)
  const getTiempoEspera = (createdAt: string | Date | undefined) => {
    if (!createdAt) return { text: 'Reciente', minutes: 0, level: 'normal' as const };
    const created = new Date(createdAt).getTime();
    if (isNaN(created)) return { text: 'Reciente', minutes: 0, level: 'normal' as const };
    const diffMs = Math.max(0, Date.now() - created);
    const minutes = Math.floor(diffMs / 60000);

    if (minutes < 1) {
      return { text: 'Hace instantes', minutes: 0, level: 'normal' as const };
    } else if (minutes < 60) {
      const level: 'normal' | 'warning' | 'critical' =
        minutes >= 15 ? 'critical' : minutes >= 10 ? 'warning' : 'normal';
      return { text: `Hace ${minutes} min`, minutes, level };
    } else {
      const hours = Math.floor(minutes / 60);
      const remMins = minutes % 60;
      return { text: `Hace ${hours}h ${remMins}m`, minutes, level: 'critical' as const };
    }
  };

  // Manejo de Drag and Drop
  const handleDragStart = (e: React.DragEvent, id: string) => {
    if (isVendedor) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', id);
    setDraggedCardId(id);
  };

  const handleDropOnColumn = async (e: React.DragEvent, destino: EstadoPrefactura) => {
    e.preventDefault();
    if (isVendedor) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'warning',
        title: 'Acceso Restringido',
        text: 'Los vendedores no tienen autorización para modificar el flujo de recaudos.',
        timer: 2000,
        showConfirmButton: false,
      });
      return;
    }
    const id = e.dataTransfer.getData('text/plain') || draggedCardId;
    if (!id) return;

    if (destino === 'EN_COBRO') {
      await moverPreventaAColumna(tenantId, id, 'EN_COBRO', cajeroId);
    } else if (destino === 'PENDIENTE_COBRO') {
      await moverPreventaAColumna(tenantId, id, 'PENDIENTE_COBRO', cajeroId);
    } else if (destino === 'PAGADA' || destino === 'DESPACHADA') {
      const targetPref =
        preventas.find((p) => p.id === id) ||
        prefacturaService.obtenerPrefacturaPorCodigoOId(tenantId, id);
      if (targetPref && !ESTADOS_PAGADAS.includes(targetPref.estado) && targetPref.estado !== 'ANULADA') {
        iniciarCobro(targetPref);
      } else if (targetPref && (targetPref.estado === 'PAGADA' || targetPref.estado === 'FACTURADA') && destino === 'DESPACHADA') {
        await moverPreventaAColumna(tenantId, id, 'DESPACHADA', cajeroId);
      }
    }
    setDraggedCardId(null);
  };

  // Abrir modal de cobro y preestablecer valor recibido
  const iniciarCobro = (pref: Prefactura) => {
    if (isVendedor) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'warning',
        title: 'Acceso Restringido',
        text: 'Los vendedores no tienen autorización para recaudar dinero en ventanilla.',
        timer: 2000,
        showConfirmButton: false,
      });
      return;
    }
    setMetodoSeleccionado('EFECTIVO');
    setEfectivoRecibido(pref.total);
    setPlazoDias(30);
    const d = new Date();
    d.setDate(d.getDate() + 30);
    setFechaLimite(d.toISOString().split('T')[0]);
    setReferenciaComprobante('');
    abrirModalCobro(pref);
  };

  // Atajo de teclado F9 y navegación ↑/↓ en cola Kanban (TASK-066-09 / ERP-UX-009)
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      // Ignorar si el usuario está interactuando con inputs, textareas o selects
      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select') {
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (colEspera.length === 0) return;
        setFocusedIndex((prev) => {
          const current = prev !== null ? prev : (focusedPrefacturaId ? colEspera.findIndex((p) => p.id === focusedPrefacturaId) : 0);
          const next = Math.min(colEspera.length - 1, (current >= 0 ? current : 0) + 1);
          setFocusedPrefacturaId(colEspera[next]?.id || null);
          return next;
        });
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (colEspera.length === 0) return;
        setFocusedIndex((prev) => {
          const current = prev !== null ? prev : (focusedPrefacturaId ? colEspera.findIndex((p) => p.id === focusedPrefacturaId) : 0);
          const next = Math.max(0, (current >= 0 ? current : 0) - 1);
          setFocusedPrefacturaId(colEspera[next]?.id || null);
          return next;
        });
        return;
      }

      if (e.key === 'F9') {
        e.preventDefault();
        if (isVendedor) return;
        if (isModalCobroOpen) return;

        // Seleccionar comanda activa: enfocada con flechas/clic o primer turno FIFO
        let target: Prefactura | undefined;
        if (focusedPrefacturaId) {
          target = colEspera.find((p) => p.id === focusedPrefacturaId);
        }
        if (!target && focusedIndex !== null && colEspera[focusedIndex]) {
          target = colEspera[focusedIndex];
        }
        if (!target) {
          target = colEnCobro[0] || colEspera[0];
        }

        if (target) {
          if (target.estado !== 'EN_COBRO') {
            await moverPreventaAColumna(tenantId, target.id, 'EN_COBRO', cajeroId);
          }
          iniciarCobro(target);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVendedor, colEnCobro, colEspera, focusedIndex, focusedPrefacturaId, isModalCobroOpen, tenantId, cajeroId, moverPreventaAColumna, setFocusedPrefacturaId]);

  // Confirmar cobro mixto profesional desde QuickPaymentMixedModal (TASK-043-05)
  const handleConfirmarRecaudoMixto = async (payload: MixedPaymentPayload) => {
    if (!preventaSeleccionada) return;

    const pagoEfectivo = payload.pagos.find((p) => p.metodo === 'EFECTIVO');
    const pagoCredito = payload.pagos.find((p) => p.metodo === 'CREDITO');

    const cashState = useCashStore.getState();
    const realTurno =
      (cashState.turnoActivo && cashState.turnoActivo.estado === 'ABIERTO'
        ? cashState.turnoActivo
        : null) ||
      cashService.getTurnos().find((t) => t.estado === 'ABIERTO') ||
      null;

    const whState = typeof useWarehouseStore?.getState === 'function' ? useWarehouseStore.getState() : undefined;
    const resolvedWh = resolveWarehouseKey(
      (preventaSeleccionada as any).bodegaId ||
        (preventaSeleccionada as any).bodegaNombre ||
        (typeof whState?.getPrimaryBodega === 'function' ? whState.getPrimaryBodega() : undefined),
      whState?.bodegas || []
    );

    const itemsFuente =
      payload.items && payload.items.length > 0
        ? payload.items
        : preventaSeleccionada.items || [];

    const res = await saleLifecycleService.confirmarVentaUnificada({
      idempotencyKey: `kanban-${preventaSeleccionada.id}`,
      tenantId,
      origen: 'CAJA_KANBAN',
      bodegaId: resolvedWh.bodegaId,
      bodegaNombre: resolvedWh.bodegaNombre,
      cajaId: realTurno?.cajaId,
      turnoId: realTurno?.id,
      terminalId: preventaSeleccionada.terminalId,
      vendedorId: preventaSeleccionada.vendedorId,
      vendedorNombre: preventaSeleccionada.vendedorNombre,
      cajeroId,
      cajeroNombre: currentUser?.nombre || appUser?.nombre || 'Cajero',
      clienteId: preventaSeleccionada.clienteDocumento || null,
      clienteNombre: preventaSeleccionada.clienteNombre || 'Consumidor Final',
      clienteIdentificacion: preventaSeleccionada.clienteDocumento || '00000000',
      prefacturaId: preventaSeleccionada.id,
      items: itemsFuente.map((item: any) => {
        const originalItem = (preventaSeleccionada.items || []).find(
          (pi) => pi.productoId === item.productoId || pi.sku === item.sku
        );
        const qty = Number(item.cantidad) || 0;
        const unitFinal = Number(item.precioUnitario ?? item.precioFinal ?? item.precioLista) || 0;
        const unitLista = Number(item.precioLista ?? originalItem?.precioLista ?? unitFinal) || 0;
        return {
          productoId: item.productoId,
          sku: item.sku || originalItem?.sku || item.productoId,
          nombre: item.nombre,
          cantidad: qty,
          precioLista: unitLista,
          descuentoPct: Number(item.descuentoPct ?? originalItem?.descuentoPct) || 0,
          precioFinal: unitFinal,
          subtotal: Number(item.subtotal ?? Math.round(qty * unitFinal)) || 0,
        };
      }),
      subtotal: preventaSeleccionada.subtotal || payload.totalVenta,
      descuentoTotal: preventaSeleccionada.descuentoTotal || 0,
      totalFinal: payload.totalVenta,
      pagos: payload.pagos.map((p) => ({
        metodoPago: (p.metodo === 'TARJETA' ? 'DATAFONO' : p.metodo) as any,
        monto: p.monto,
        referenciaComprobante: p.referencia || undefined,
      })),
      efectivoRecibido: pagoEfectivo?.efectivoRecibido,
      plazoDias: pagoCredito?.plazoDias,
      fechaVencimiento: pagoCredito?.fechaVencimiento,
      isMockMode: import.meta.env.MODE === 'test' ? undefined : false,
    });

    if (res.ok) {
      cerrarModalCobro();
      await cargarPreventas(tenantId);

      Swal.fire({
        icon: 'success',
        title: 'Cobro Exitoso',
        html: `<div class="text-left text-xs space-y-2">
          <p><strong>Preventa:</strong> ${preventaSeleccionada.codigoPreventa}</p>
          <p><strong>Cliente:</strong> ${preventaSeleccionada.clienteNombre || 'Consumidor Final'}</p>
          <p><strong>Total Recaudado:</strong> $${payload.totalVenta.toLocaleString('es-CO')}</p>
          ${pagoEfectivo && (res.cambioEntregado || pagoEfectivo.vueltas || 0) > 0 ? `
            <div class="p-2.5 bg-emerald-950/60 border border-emerald-500/40 rounded-xl text-emerald-300 text-center">
              <span class="text-[10px] uppercase font-bold block">Entregar Cambio:</span>
              <span class="text-xl font-black font-mono">$${(res.cambioEntregado || pagoEfectivo.vueltas || 0).toLocaleString('es-CO')}</span>
            </div>` : ''}
          ${pagoCredito ? `
            <p class="text-cyan-400 font-bold">Saldo a crédito registrado en Cartera ($${pagoCredito.monto.toLocaleString('es-CO')})</p>` : ''}
        </div>`,
        background: '#0F172A',
        color: '#F8FAFC',
        timer: 3000,
        showConfirmButton: false,
      });
    } else {
      Swal.fire({
        icon: 'error',
        title: 'No se pudo procesar el cobro',
        text: res.error || 'Error al registrar el cobro unificado en caja.',
        background: '#0F172A',
        color: '#F8FAFC',
      });
    }
  };

  // Mapeo a formato de orden para la terminal de supermercado (SPEC-047) — solo preventas activas por cobrar
  const supermarketOrders: SupermarketOrder[] = useMemo(() => {
    return preventasFiltradas
      .filter((p) => !ESTADOS_PAGADAS.includes(p.estado) && p.estado !== 'ANULADA')
      .map((p) => ({
        id: p.id,
        consecutivoTicket: p.codigoPreventa || `T-${p.id.slice(-4)}`,
        clienteNombre: p.clienteNombre,
        vendedorNombre: p.vendedorNombre,
        montoTotal: p.total,
        itemsCount: p.items?.length || 0,
        createdAt: p.createdAt,
        estado: p.estado,
        terminalId: p.terminalId,
      }));
  }, [preventasFiltradas]);

  const handleOpenSupermarketPayment = (order: SupermarketOrder, method: string = 'MIXTO') => {
    if (isVendedor) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'warning',
        title: 'Acceso Restringido',
        text: 'Los vendedores no tienen autorización para recaudar dinero en ventanilla.',
        timer: 2000,
        showConfirmButton: false,
      });
      return;
    }
    setSelectedSupermarketOrder(order);
    setSelectedSupermarketMethod(method as any);
    setIsSplitPaymentOpen(true);
  };

  const handleConfirmSplitPayment = async (payload: SplitPaymentPayload) => {
    try {
      const totalEfectivoRecibido = payload.lineas.reduce((acc, l) => acc + (l.efectivoRecibido || 0), 0);
      const targetPrefactura =
        preventas.find((p) => p.id === payload.orderId) ||
        prefacturaService.obtenerPrefacturaPorCodigoOId(tenantId, payload.orderId);

      const cashState = useCashStore.getState();
      const realTurno =
        (cashState.turnoActivo && cashState.turnoActivo.estado === 'ABIERTO'
          ? cashState.turnoActivo
          : null) ||
        cashService.getTurnos().find((t) => t.estado === 'ABIERTO') ||
        null;

      const whState = typeof useWarehouseStore?.getState === 'function' ? useWarehouseStore.getState() : undefined;
      const resolvedWh = resolveWarehouseKey(
        (targetPrefactura as any)?.bodegaId ||
          (targetPrefactura as any)?.bodegaNombre ||
          (typeof whState?.getPrimaryBodega === 'function' ? whState.getPrimaryBodega() : undefined),
        whState?.bodegas || []
      );

      const res = await saleLifecycleService.confirmarVentaUnificada({
        idempotencyKey: `supermarket-${payload.orderId}`,
        tenantId,
        origen: 'SUPERMARKET_TERMINAL',
        bodegaId: resolvedWh.bodegaId,
        bodegaNombre: resolvedWh.bodegaNombre,
        cajaId: realTurno?.cajaId,
        turnoId: realTurno?.id,
        terminalId: targetPrefactura?.terminalId,
        vendedorId: targetPrefactura?.vendedorId || cajeroId,
        vendedorNombre: targetPrefactura?.vendedorNombre || 'Vendedor',
        cajeroId,
        cajeroNombre: currentUser?.nombre || appUser?.nombre || 'Cajero',
        clienteId: targetPrefactura?.clienteDocumento || null,
        clienteNombre: targetPrefactura?.clienteNombre || 'Consumidor Final',
        clienteIdentificacion: targetPrefactura?.clienteDocumento || '00000000',
        prefacturaId: targetPrefactura?.id || payload.orderId,
        items: (targetPrefactura?.items || []).map((item) => ({
          productoId: item.productoId,
          sku: item.sku || item.productoId,
          nombre: item.nombre,
          cantidad: Number(item.cantidad) || 0,
          precioLista: Number(item.precioLista ?? item.precioFinal) || 0,
          descuentoPct: Number(item.descuentoPct) || 0,
          precioFinal: Number(item.precioFinal ?? item.precioLista) || 0,
          subtotal: Number(item.subtotal) || 0,
        })),
        subtotal: targetPrefactura?.subtotal || payload.montoTotal,
        descuentoTotal: targetPrefactura?.descuentoTotal || 0,
        totalFinal: payload.montoTotal,
        pagos: payload.lineas.map((l) => ({
          metodoPago: (l.metodo === 'TARJETA' ? 'DATAFONO' : l.metodo) as any,
          monto: l.monto,
          referenciaComprobante: l.referencia,
        })),
        efectivoRecibido: totalEfectivoRecibido > 0 ? totalEfectivoRecibido : undefined,
        isMockMode: import.meta.env.MODE === 'test' ? undefined : false,
      });

      if (!res.ok) {
        Swal.fire({
          icon: 'error',
          title: 'Error al Cobrar',
          text: res.error || 'No se pudo procesar el cobro fraccionado.',
          background: '#0F172A',
          color: '#F8FAFC',
        });
        return;
      }

      await cargarPreventas(tenantId);
      setIsSplitPaymentOpen(false);
      setSelectedSupermarketOrder(null);

      Swal.fire({
        icon: 'success',
        title: 'Venta Cobrada Exitosamente',
        html: `
          <div class="text-left text-sm font-sans space-y-1">
            <p><strong>Comanda:</strong> ${payload.orderId}</p>
            <p><strong>Total Recaudado:</strong> $${payload.montoTotal.toLocaleString('es-CO')}</p>
            ${(res.cambioEntregado || payload.vueltoTotal) > 0 ? `
              <div class="p-2.5 bg-emerald-950/60 border border-emerald-500/40 rounded-xl text-emerald-300 text-center mt-2">
                <span class="text-[10px] uppercase font-bold block">Entregar Cambio:</span>
                <span class="text-xl font-black font-mono">$${(res.cambioEntregado || payload.vueltoTotal).toLocaleString('es-CO')}</span>
              </div>` : ''}
          </div>`,
        background: '#0F172A',
        color: '#F8FAFC',
        timer: 2500,
        showConfirmButton: false,
      });
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'Error al Cobrar',
        text: err.message || 'No se pudo procesar el cobro fraccionado.',
        confirmButtonColor: '#EF4444',
      });
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#070A10] text-slate-100 p-4 select-none overflow-hidden">
      {/* 1. Header del Tablero & Barra de Chips de Asesor */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10 mb-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-cyan-600 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-cyan-600/30">
            <Layers size={20} />
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-white flex items-center gap-2">
              Flujo de Ventas & Recaudo de Caja
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                Caja Única
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                  realtimeStatus === 'SUBSCRIBED'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    realtimeStatus === 'SUBSCRIBED'
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-amber-400'
                  }`}
                />
                {realtimeStatus === 'SUBSCRIBED' ? 'Realtime Conectado' : 'Sondeo Fallback'}
              </span>
            </h1>
            <p className="text-xs text-slate-400">
              Seguimiento Kanban de preventas de mostrador y facturación centralizada
            </p>
          </div>
        </div>

        {/* Chips de Selección Rápida por Asesor Comercial */}
        <div className="flex items-center gap-2 overflow-x-auto py-1 max-w-full">
          <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1 shrink-0">
            <Filter size={13} /> Asesor:
          </span>

          <button
            data-testid="chip-asesor-todos"
            onClick={() => setFiltroAsesor('TODOS')}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex items-center justify-center ${
              filtroAsesorId === 'TODOS'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/25'
                : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
            }`}
          >
            Todos ({preventas.length})
          </button>

          {asesoresActivos.map((a) => (
            <button
              key={a.id}
              data-testid={`chip-asesor-${a.id}`}
              onClick={() => setFiltroAsesor(a.id)}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                filtroAsesorId === a.id
                  ? 'bg-cyan-600 text-white shadow-md shadow-cyan-600/30'
                  : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white/20 text-[10px] flex items-center justify-center font-black">
                {a.nombre.charAt(0)}
              </span>
              <span>{a.nombre}</span>
              <span className="text-[10px] font-mono opacity-80">({a.total})</span>
            </button>
          ))}
        </div>

        {/* Accesos Rápidos de Caja: Registrar Gasto / Salida & Flujo de Caja */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="btn-registrar-gasto-salida"
            disabled={!hasOpenCashShift}
            onClick={() => setShowOutflowModal(true)}
            title={
              !hasOpenCashShift
                ? 'Abre un turno de caja para registrar movimientos'
                : 'Registrar gasto operativo o salida de dinero'
            }
            aria-label={
              !hasOpenCashShift
                ? 'Abre un turno de caja para registrar movimientos'
                : 'Registrar Gasto / Salida'
            }
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <span>- Registrar Gasto / Salida</span>
          </button>

          <button
            type="button"
            data-testid="btn-flujo-caja"
            onClick={() => {
              if (activeCashTurno?.id) {
                void cargarFlujoCajaTurno(activeCashTurno.id, tenantId);
              }
              if (onOpenFlujoCaja) {
                onOpenFlujoCaja();
              } else {
                setShowCashFlowModal(true);
              }
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600/20 hover:bg-blue-600/30 text-blue-200 border border-blue-500/35 flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Wallet size={14} />
            <span>Flujo de Caja</span>
          </button>
        </div>

        {/* Selector de Modo: Vista Lista Rápida (F1-F12) vs Tablero Kanban */}
        <div className="flex items-center gap-1.5 p-1 bg-white/5 rounded-xl border border-white/10 shrink-0">
          <button
            type="button"
            data-testid="btn-mode-supermarket"
            onClick={() => setViewMode('supermarket')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'supermarket'
                ? 'bg-cyan-500 text-slate-950 border-2 border-cyan-300 shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-white/10 border-2 border-transparent'
            }`}
          >
            <Table size={14} />
            <span>Vista Lista Rápida</span>
            <kbd
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded border font-bold ${
                viewMode === 'supermarket'
                  ? 'bg-black/15 border-black/20 text-slate-950'
                  : 'bg-white/10 border-white/15 text-slate-300'
              }`}
            >
              F1–F12
            </kbd>
          </button>
          <button
            type="button"
            data-testid="btn-mode-kanban"
            onClick={() => setViewMode('kanban')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'kanban'
                ? 'bg-cyan-500 text-slate-950 border-2 border-cyan-300 shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-white/10 border-2 border-transparent'
            }`}
          >
            <LayoutGrid size={14} />
            <span>Tablero Kanban</span>
          </button>
        </div>

        {/* Indicador de Modo Monitor para Asesores de Mostrador / Vendedores */}
        {isVendedor && (
          <div
            data-testid="badge-modo-monitor-vendedor"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-cyan-300 text-xs font-semibold"
          >
            <Eye size={14} className="text-cyan-400 shrink-0" />
            <span>Modo Monitor: Visualizando el avance de ventas (Solo Lectura)</span>
          </div>
        )}
      </div>

      {/* 2. Cuerpo Principal: Vista Supermercado F1-F12 o Columnas Kanban */}
      {viewMode === 'supermarket' ? (
        <div className="flex-1 flex flex-col gap-3 min-h-0">
          <InternalQueueTicker
            currentTurn={supermarketOrders[0]?.consecutivoTicket || null}
            pendingCount={colEspera.length}
            averageWaitMinutes={colEspera.length > 0 ? Math.max(3, colEspera.length * 3) : 0}
            isRealtimeConnected={realtimeStatus === 'SUBSCRIBED'}
            onCallTurn={(turn) => {
              Swal.fire({
                toast: true,
                position: 'top-end',
                icon: 'info',
                title: `Llamando turno ${turn}`,
                timer: 2000,
                showConfirmButton: false,
              });
            }}
          />
          <div className="flex-1 min-h-0 bg-slate-900/60 border border-white/10 rounded-2xl overflow-hidden p-2">
            <CashierSupermarketTerminal
              orders={supermarketOrders}
              onSelectOrder={(ord) => setSelectedSupermarketOrder(ord)}
              onOpenPayment={(ord, method) => handleOpenSupermarketPayment(ord, method)}
              onVoidOrder={(ord) => {
                const target = preventas.find((p) => p.id === ord.id);
                if (target) {
                  void handleAnularPreventa(target);
                }
              }}
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-3 min-h-0">
        {/* COLUMNA 1: En Espera de Cobro */}
        <div
          className="flex flex-col bg-slate-900/70 border border-white/10 rounded-2xl p-2.5 min-h-0"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleDropOnColumn(e, 'PENDIENTE_COBRO')}
        >
          {/* Cabecera de Columna con Status Pill y Contador */}
          <div className="flex items-center justify-between px-2 py-1.5 mb-2 bg-white/5 rounded-xl border border-white/5">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-sm shadow-cyan-400/80 animate-pulse" />
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                En Espera de Cobro
              </span>
            </div>
            <span className="text-xs font-mono font-black px-2 py-0.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
              {colEspera.length}
            </span>
          </div>

          {/* Lista de Tarjetas */}
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 custom-scrollbar">
            {colEspera.length === 0 ? (
              <div className="h-40 flex flex-col items-center justify-center text-slate-500 text-xs border border-dashed border-white/10 rounded-xl">
                <span>Sin clientes en espera</span>
              </div>
            ) : (
              colEspera.map((pref, idx) => {
                const isActive = focusedPrefacturaId
                  ? pref.id === focusedPrefacturaId
                  : focusedIndex !== null
                  ? idx === focusedIndex
                  : idx === 0;

                return (
                  <div
                    key={pref.id}
                    draggable={!isVendedor}
                    onDragStart={(e) => handleDragStart(e, pref.id)}
                    onClick={() => {
                      setFocusedIndex(idx);
                      setFocusedPrefacturaId(pref.id);
                    }}
                    tabIndex={0}
                    aria-selected={isActive}
                    aria-label={`Comanda ${pref.codigoPreventa} de ${pref.clienteNombre || 'Consumidor Final'}${isActive ? ' (Seleccionada para cobro F9)' : ''}`}
                    className={`bg-slate-800/90 hover:bg-slate-800 rounded-2xl p-3 shadow-md transition-all duration-200 cursor-grab active:cursor-grabbing group relative ${
                      isActive
                        ? 'border-2 border-sky-500'
                        : 'border border-white/10'
                    }`}
                  >
                    {/* Pills Superiores: Asesor, Terminal y Cronómetro de Espera (TASK-066-10 / ERP-UX-010) */}
                    <div className="flex items-center justify-between gap-1.5 mb-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/20 truncate max-w-[120px]">
                          {pref.vendedorNombre}
                        </span>
                        {pref.terminalId && (
                          <span
                            data-testid={`terminal-badge-${pref.id}`}
                            className="px-1.5 py-0.5 rounded-md text-[10px] font-mono text-slate-300 bg-slate-700/50 border border-white/10 hidden sm:inline-flex items-center gap-1"
                            title={`Terminal de origen: ${pref.terminalId}`}
                          >
                            <Monitor size={11} className="text-cyan-400 shrink-0" />
                            <span>{pref.terminalId}</span>
                          </span>
                        )}
                      </div>

                      {/* Cronómetro en vivo con alerta ámbar (>10m) y roja (>15m) */}
                      {(() => {
                        const tiempo = getTiempoEspera(pref.createdAt);
                        return (
                          <span
                            data-testid={`waiting-timer-${pref.id}`}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono flex items-center gap-1 border transition-colors shrink-0 ${
                              tiempo.level === 'critical'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-bold animate-pulse'
                                : tiempo.level === 'warning'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-bold'
                                : 'bg-slate-700/50 text-slate-300 border-white/10'
                            }`}
                            title={`Emitida a las ${new Date(pref.createdAt).toLocaleTimeString('es-CO')} · Espera: ${tiempo.text}`}
                          >
                            {tiempo.level === 'critical' ? (
                              <AlertCircle size={11} className="text-rose-400 shrink-0" />
                            ) : (
                              <Clock size={11} className={tiempo.level === 'warning' ? 'text-amber-400 shrink-0' : 'text-cyan-400 shrink-0'} />
                            )}
                            <span>{tiempo.text}</span>
                          </span>
                        );
                      })()}
                    </div>

                    {/* Título Principal (Cliente) y Código Ticket */}
                    <div className="mb-2">
                      <h3 className="text-sm font-bold text-white truncate leading-snug">
                        {pref.clienteNombre || 'Consumidor Final'}
                      </h3>
                      <span className="text-[11px] font-mono text-slate-400 font-semibold block">
                        {pref.codigoPreventa}
                      </span>
                    </div>

                    {/* Valor Total Destacado */}
                    <div className="mb-3 text-lg font-black text-white tracking-tight">
                      ${pref.total.toLocaleString('es-CO')}
                    </div>

                    {/* Footer con Metadatos y Avatar Stack */}
                    <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs text-slate-400">
                      <span className="flex items-center gap-1 text-[11px]">
                        <ShoppingBag size={12} className="text-slate-400" />
                        {pref.items.length} {pref.items.length === 1 ? 'ítem' : 'ítems'}
                      </span>

                      {/* Indicador inicial de Asesor (sin círculos naranjas decorativos genéricos) */}
                      <div
                        data-testid={`avatar-stack-${pref.id}`}
                        className="flex items-center"
                      >
                        <div
                          className="w-6 h-6 rounded-full bg-gradient-to-tr from-cyan-600 to-blue-600 text-white font-bold text-[9px] flex items-center justify-center border-2 border-slate-900 shadow"
                          title={`Asesor: ${pref.vendedorNombre}`}
                        >
                          {pref.vendedorNombre.charAt(0)}
                        </div>
                      </div>
                    </div>

                    {/* Desglose Expandible de Ítems en Espera (Menú Contextual - TASK-066-24) */}
                    {expandedItems[pref.id] && (
                      <div
                        data-testid={`item-breakdown-espera-${pref.id}`}
                        className="mt-2 p-2 bg-slate-900/80 border border-white/10 rounded-xl space-y-1 text-[11px] max-h-32 overflow-y-auto custom-scrollbar"
                      >
                        {pref.items && pref.items.length > 0 ? (
                          pref.items.map((item, iIdx) => (
                            <div key={item.id || `${item.productoId}-${iIdx}`} className="flex items-center justify-between text-slate-300">
                              <span className="truncate max-w-[160px] font-medium text-slate-200" title={item.nombre}>
                                {item.cantidad}x {item.nombre}
                              </span>
                              <span className="font-mono text-slate-400 shrink-0">
                                ${(item.subtotal || item.precioFinal * item.cantidad || item.precioLista * item.cantidad).toLocaleString('es-CO')}
                              </span>
                            </div>
                          ))
                        ) : (
                          <span className="text-slate-500 text-[10px]">Sin desglose disponible</span>
                        )}
                      </div>
                    )}

                    {/* CTA Primario Único + Menú Contextual (TASK-066-24 / ERP-UX-024) */}
                    {!isVendedor ? (
                      <>
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid={`btn-iniciar-cobro-${pref.id}`}
                            onClick={async (e) => {
                              e.stopPropagation();
                              setFocusedIndex(idx);
                              setFocusedPrefacturaId(pref.id);
                              await moverPreventaAColumna(tenantId, pref.id, 'EN_COBRO', cajeroId);
                              iniciarCobro(pref);
                            }}
                            className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                              isActive
                                ? 'bg-cyan-600/90 hover:bg-cyan-500 text-white shadow-md shadow-cyan-600/20'
                                : 'bg-slate-700/80 hover:bg-slate-700 text-slate-200'
                            }`}
                            title={isActive ? 'Llamar a ventanilla y cobrar (F9)' : 'Llamar a ventanilla y cobrar'}
                          >
                            <span>{isActive ? 'Llamar / Cobrar (F9)' : 'Llamar / Cobrar'}</span>
                            <ArrowRight size={13} />
                          </button>
                          <button
                            type="button"
                            data-testid={`btn-kanban-menu-${pref.id}`}
                            data-kanban-context-menu="true"
                            aria-label={`Más acciones para ${pref.codigoPreventa}`}
                            aria-haspopup="menu"
                            aria-expanded={openMenuId === pref.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId((prev) => (prev === pref.id ? null : pref.id));
                            }}
                            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-700/70 hover:bg-slate-700 text-slate-200 border border-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            title="Más opciones (Ver ítems, Reimprimir, Anular)"
                          >
                            <MoreVertical size={16} />
                          </button>
                        </div>
                        {renderContextMenu(pref)}
                      </>
                    ) : (
                      <div
                        data-testid={`badge-en-espera-${pref.id}`}
                        className="w-full mt-2.5 min-h-[44px] py-2.5 px-3 rounded-xl bg-cyan-950/40 border border-cyan-500/20 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-2 select-none"
                      >
                        <Clock size={13} className="text-cyan-400 shrink-0" />
                        <span>⏳ En Espera de Cobro en Caja</span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* COLUMNA 2: En Cobro Activo */}
        <div
          className="flex flex-col bg-slate-900/70 border border-white/10 rounded-2xl p-2.5 min-h-0"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleDropOnColumn(e, 'EN_COBRO')}
        >
          {/* Cabecera con Status Pill Ámbar */}
          <div className="flex items-center justify-between px-2 py-1.5 mb-2 bg-white/5 rounded-xl border border-white/5">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400/80 animate-ping" />
              <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                En Cobro Activo
              </span>
            </div>
            <span className="text-xs font-mono font-black px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {colEnCobro.length}
            </span>
          </div>

          {/* Lista de Tarjetas en Cobro */}
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 custom-scrollbar">
            {colEnCobro.length === 0 ? (
              <div className="h-40 flex flex-col items-center justify-center text-slate-500 text-xs border border-dashed border-white/10 rounded-xl">
                <span>Ningún cliente en ventanilla</span>
              </div>
            ) : (
              colEnCobro.map((pref) => (
                <div
                  key={pref.id}
                  draggable={!isVendedor}
                  onDragStart={(e) => handleDragStart(e, pref.id)}
                  className="bg-slate-800/90 border-2 border-amber-500/40 rounded-2xl p-3 shadow-xl shadow-amber-500/10 transition-all duration-200 relative"
                >
                  {/* Pills Superiores: Asesor, Terminal y Código de Comanda (TASK-066-11 / ERP-UX-011) */}
                  <div className="flex items-center justify-between gap-1.5 mb-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 truncate max-w-[120px]"
                        title={`Asesor: ${pref.vendedorNombre}`}
                      >
                        {pref.vendedorNombre}
                      </span>
                      {pref.terminalId && (
                        <span
                          data-testid={`terminal-badge-encobro-${pref.id}`}
                          className="px-1.5 py-0.5 rounded-md text-[10px] font-mono text-slate-300 bg-slate-700/50 border border-white/10 flex items-center gap-1"
                          title={`Terminal de origen: ${pref.terminalId}`}
                        >
                          <Monitor size={11} className="text-amber-400 shrink-0" />
                          <span>{pref.terminalId}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                        En Ventanilla
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 font-semibold">{pref.codigoPreventa}</span>
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-white truncate mb-1">
                    {pref.clienteNombre || 'Consumidor Final'}
                  </h3>
                  <div className="text-lg font-black text-amber-400 mb-2 tracking-tight">
                    ${pref.total.toLocaleString('es-CO')}
                  </div>

                  {/* Detalle de Ítems Expandible & Avatar Stack (TASK-066-11 / ERP-UX-011) */}
                  <div className="pt-2 border-t border-white/10 text-xs">
                    <div className="flex items-center justify-between mb-1.5">
                      <button
                        type="button"
                        data-testid={`btn-toggle-items-${pref.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpandItems(pref.id);
                        }}
                        className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-amber-300 transition-colors cursor-pointer py-1 px-1.5 -ml-1.5 rounded-lg hover:bg-white/5"
                        aria-expanded={!!expandedItems[pref.id]}
                        title="Mostrar/ocultar desglose de productos"
                      >
                        <ShoppingBag size={12} className="text-amber-400 shrink-0" />
                        <span>
                          {pref.items?.length || 0} {(pref.items?.length || 0) === 1 ? 'ítem' : 'ítems'}
                        </span>
                        {expandedItems[pref.id] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>

                      {/* Indicador inicial de Asesor (sin círculos naranjas decorativos genéricos) */}
                      <div
                        data-testid={`avatar-stack-encobro-${pref.id}`}
                        className="flex items-center"
                      >
                        <div
                          className="w-6 h-6 rounded-full bg-gradient-to-tr from-cyan-600 to-blue-600 text-white font-bold text-[9px] flex items-center justify-center border-2 border-slate-900 shadow"
                          title={`Asesor: ${pref.vendedorNombre}`}
                        >
                          {pref.vendedorNombre.charAt(0)}
                        </div>
                      </div>
                    </div>

                    {/* Desglose Expandible */}
                    {expandedItems[pref.id] && (
                      <div
                        data-testid={`item-breakdown-${pref.id}`}
                        className="mt-2 mb-2 p-2 bg-slate-900/80 border border-white/10 rounded-xl space-y-1.5 text-[11px] max-h-36 overflow-y-auto custom-scrollbar"
                      >
                        {pref.items && pref.items.length > 0 ? (
                          pref.items.map((item, iIdx) => (
                            <div key={item.id || `${item.productoId}-${iIdx}`} className="flex items-center justify-between text-slate-300">
                              <span className="truncate max-w-[160px] font-medium text-slate-200" title={item.nombre}>
                                {item.cantidad}x {item.nombre}
                              </span>
                              <span className="font-mono text-slate-400 shrink-0">
                                ${(item.subtotal || item.precioFinal * item.cantidad || item.precioLista * item.cantidad).toLocaleString('es-CO')}
                              </span>
                            </div>
                          ))
                        ) : (
                          <span className="text-slate-500 text-[10px]">Sin desglose disponible</span>
                        )}
                      </div>
                    )}
                  </div>

                  {!isVendedor ? (
                    <>
                      <div className="mt-2.5 flex items-center gap-1.5">
                        <button
                          data-testid={`btn-regresar-${pref.id}`}
                          onClick={async () => {
                            await moverPreventaAColumna(tenantId, pref.id, 'PENDIENTE_COBRO', cajeroId);
                          }}
                          className="min-h-[44px] py-2 px-2.5 rounded-xl bg-slate-700/60 hover:bg-slate-700 text-slate-300 hover:text-white border border-white/10 text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                          title="Liberar de ventanilla y regresar a cola de espera"
                        >
                          <ArrowLeft size={13} />
                          <span>Regresar</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`btn-confirmar-cobro-${pref.id}`}
                          aria-haspopup="dialog"
                          title="Abrir modal de medios de pago y vueltas antes de emitir factura"
                          onClick={() => iniciarCobro(pref)}
                          className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-amber-600/30 cursor-pointer"
                        >
                          <CreditCard size={13} />
                          <span>Confirmar Pago</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`btn-kanban-menu-${pref.id}`}
                          data-kanban-context-menu="true"
                          aria-label={`Más acciones para ${pref.codigoPreventa}`}
                          aria-haspopup="menu"
                          aria-expanded={openMenuId === pref.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId((prev) => (prev === pref.id ? null : pref.id));
                          }}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-700/70 hover:bg-slate-700 text-slate-200 border border-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title="Más opciones (Ver ítems, Reimprimir, Anular)"
                        >
                          <MoreVertical size={16} />
                        </button>
                      </div>
                      {renderContextMenu(pref)}
                    </>
                  ) : (
                    <div
                      data-testid={`badge-en-cobro-${pref.id}`}
                      className="w-full mt-2.5 min-h-[44px] py-2.5 px-3 rounded-xl bg-amber-950/40 border border-amber-500/20 text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 select-none"
                    >
                      <Clock size={13} className="text-amber-400 shrink-0 animate-pulse" />
                      <span>⏳ Atendiendo en Ventanilla</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* COLUMNA 3: Pagado / Para Despacho */}
        <div
          className="flex flex-col bg-slate-900/70 border border-white/10 rounded-2xl p-2.5 min-h-0"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleDropOnColumn(e, 'PAGADA')}
        >
          {/* Cabecera con Status Pill Esmeralda */}
          <div className="flex items-center justify-between px-2 py-1.5 mb-2 bg-white/5 rounded-xl border border-white/5">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/80" />
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Pagado / Para Despacho
              </span>
            </div>
            <span className="text-xs font-mono font-black px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              {colPagadas.length}
            </span>
          </div>

          {/* Lista de Tarjetas Pagadas */}
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 custom-scrollbar">
            {colPagadas.length === 0 ? (
              <div className="h-40 flex flex-col items-center justify-center text-slate-500 text-xs border border-dashed border-white/10 rounded-xl">
                <span>Sin pedidos pagados pendientes</span>
              </div>
            ) : (
              colPagadas.map((pref) => (
                <div
                  key={pref.id}
                  className="bg-slate-800/80 border border-emerald-500/30 rounded-2xl p-3 shadow-lg transition-all opacity-90 hover:opacity-100"
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                      <CheckCircle2 size={11} />
                      {pref.estado === 'DESPACHADA'
                        ? 'Entregado'
                        : pref.estado === 'FACTURADA'
                        ? 'Facturado'
                        : 'Pagado'}
                    </span>
                    <span className="text-[10px] font-mono text-emerald-400 font-bold">
                      {pref.facturaId || 'FAC-OK'}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-white truncate mb-1">
                    {pref.clienteNombre || 'Consumidor Final'}
                  </h3>
                  <div className="text-sm font-black text-slate-200 mb-2">
                    ${pref.total.toLocaleString('es-CO')}
                  </div>

                  {pref.metodoPago === 'CREDITO' ? (
                    <div className="mb-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-cyan-950/60 text-cyan-300 border border-cyan-500/30">
                      <span>Crédito ({pref.plazoDias || 30}d · Vence: {pref.fechaLimite || 'N/A'})</span>
                    </div>
                  ) : pref.metodoPago ? (
                    <div className="mb-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-slate-300 border border-white/10">
                      <span>{pref.metodoPago}</span>
                      {pref.cambioEntregado && pref.cambioEntregado > 0 ? (
                        <span className="text-emerald-400 font-mono ml-1 font-bold">(Vueltas: ${pref.cambioEntregado.toLocaleString('es-CO')})</span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
                    <Receipt size={12} />
                    <span>Facturado · Asesor: {pref.vendedorNombre}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      )}

      {/* 3. Modal Profesional de Recaudo Mixto en Taquilla (TASK-043-05) */}
      <QuickPaymentMixedModal
        isOpen={isModalCobroOpen}
        preventa={preventaSeleccionada}
        onClose={cerrarModalCobro}
        onConfirmarPago={handleConfirmarRecaudoMixto}
      />

      {/* 4. Modal de Cobro Dividido para Terminal de Supermercado (SPEC-047) */}
      <SplitPaymentModal
        isOpen={isSplitPaymentOpen}
        order={selectedSupermarketOrder}
        initialMethod={selectedSupermarketMethod}
        onClose={() => {
          setIsSplitPaymentOpen(false);
          setSelectedSupermarketOrder(null);
        }}
        onConfirmPayment={handleConfirmSplitPayment}
      />

      {/* 5. Modal de Registro de Gasto / Salida de Caja */}
      {showOutflowModal && (
        <RegisterCashOutflowModal
          isOpen={showOutflowModal}
          onClose={() => setShowOutflowModal(false)}
          turnoActivo={activeCashTurno}
          tenantId={tenantId}
          usuarioId={cajeroId}
          usuarioNombre={currentUser?.nombre || appUser?.nombre || 'Cajero'}
          onSuccess={() => {
            if (activeCashTurno?.id) {
              void cargarFlujoCajaTurno(activeCashTurno.id, tenantId);
            }
          }}
        />
      )}

      {/* 6. Modal Flujo de Caja de Turno (acceso rápido desde Kanban) */}
      {showCashFlowModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Flujo de Caja del Turno"
            data-testid="kanban-cashflow-modal"
            className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          >
            <div className="bg-slate-950 border border-white/15 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-slate-900/90">
                <div className="flex items-center gap-2.5">
                  <Wallet className="w-5 h-5 text-cyan-400" />
                  <h2 className="text-base font-extrabold text-white">Flujo de Caja del Turno</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCashFlowModal(false)}
                  aria-label="Cerrar Flujo de Caja"
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="p-4 sm:p-5 overflow-y-auto flex-1">
                <CashFlowPanel
                  turnoActivo={activeCashTurno}
                  tenantId={tenantId}
                  userRole={(userRole || currentUser?.rol || appUser?.rol) as string}
                  onOpenRegistrarSalida={() => {
                    setShowCashFlowModal(false);
                    setShowOutflowModal(true);
                  }}
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};