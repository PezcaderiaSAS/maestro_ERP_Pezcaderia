// src/stores/useCashierKanbanStore.ts
// Store Zustand para el Tablero Kanban de Caja Única, filtros por asesor y sincronización en tiempo real (SPEC-037, SPEC-045)

import { create } from 'zustand';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import type { Prefactura, EstadoPrefactura, CobrarPrefacturaInput } from '../types/prefactura.types';
import { prefacturaService } from '../services/prefacturaService';
import {
  supabaseRealtimePreventasService,
  type RealtimeChannelStatus,
} from '../services/supabaseRealtimePreventasService';
import { useOutboxSyncStore } from './useOutboxSyncStore';
import { PosDraftService } from '../services/posDraftService';
import { useAuthStore } from '../store/useAuthStore';
import { useCashStore } from '../store/useCashStore';
import { useWarehouseStore } from '../store/useWarehouseStore';
import { cashService } from '../services/cashService';
import { saleLifecycleService } from '../services/saleLifecycleService';
import { resolveWarehouseKey } from '../utils/warehouseKeyResolver';
import type { RealtimePreventaEvent } from '../schemas/realtimePreventa.schema';

interface CashierKanbanState {
  preventas: Prefactura[];
  filtroAsesorId: string | 'TODOS';
  preventaSeleccionada: Prefactura | null;
  focusedPrefacturaId: string | null;
  isModalCobroOpen: boolean;
  isLoading: boolean;
  error: string | null;
  realtimeStatus: RealtimeChannelStatus;

  cargarPreventas: (tenantId: string) => Promise<void>;
  reset: () => void;
  iniciarSuscripcionRealtime: (tenantId: string) => Promise<() => void>;
  detenerSuscripcionRealtime: () => void;
  onRealtimeInsert: (event: RealtimePreventaEvent) => void;
  onRealtimeUpdate: (event: RealtimePreventaEvent) => void;
  onRealtimeDelete: (event: RealtimePreventaEvent) => void;

  setFiltroAsesor: (asesorId: string | 'TODOS') => void;
  setFocusedPrefacturaId: (id: string | null) => void;
  abrirModalCobro: (pref: Prefactura) => void;
  cerrarModalCobro: () => void;
  moverPreventaAColumna: (
    tenantId: string,
    prefacturaId: string,
    nuevoEstado: EstadoPrefactura,
    cajeroId?: string
  ) => Promise<boolean>;
  anularPreventa: (
    tenantId: string,
    prefacturaId: string,
    usuarioId: string,
    motivo: string
  ) => Promise<boolean>;
  procesarCobro: (input: CobrarPrefacturaInput) => Promise<boolean>;
}

// Variable de módulo para guardar la desuscripción y fallback activos
let activeUnsubscribe: (() => void) | null = null;
let fallbackHeartbeatInterval: ReturnType<typeof setInterval> | null = null;

export const useCashierKanbanStore = create<CashierKanbanState>()(
  zustandConsoleMiddleware((set, get) => ({
    preventas: [],
    filtroAsesorId: 'TODOS',
    preventaSeleccionada: null,
    focusedPrefacturaId: null,
    isModalCobroOpen: false,
    isLoading: false,
    error: null,
    realtimeStatus: 'CONNECTING',

    cargarPreventas: async (tenantId: string) => {
      set({ isLoading: true, error: null });
      try {
        const authState = useAuthStore.getState();
        const isAuthenticatedReal =
          !prefacturaService.isInMockMode() || authState.status === 'authenticated';

        if (!isAuthenticatedReal) {
          prefacturaService.asegurarPreventasSemillaDemo(tenantId);
        }

        const list = prefacturaService.isInMockMode()
          ? prefacturaService.obtenerPrefacturasPorTenant(tenantId)
          : await prefacturaService.cargarDesdeSupabase(tenantId);

        set({ preventas: list, isLoading: false });
      } catch (err: any) {
        set({ error: err.message || 'Error al cargar preventas', isLoading: false });
      }
    },

    reset: () => {
      if (fallbackHeartbeatInterval) {
        clearInterval(fallbackHeartbeatInterval);
        fallbackHeartbeatInterval = null;
      }
      if (activeUnsubscribe) {
        activeUnsubscribe();
        activeUnsubscribe = null;
      }
      set({
        preventas: [],
        filtroAsesorId: 'TODOS',
        preventaSeleccionada: null,
        focusedPrefacturaId: null,
        isModalCobroOpen: false,
        isLoading: false,
        error: null,
        realtimeStatus: 'CONNECTING',
      });
    },

    iniciarSuscripcionRealtime: async (tenantId: string) => {
      // 1. Cargar estado inicial
      await get().cargarPreventas(tenantId);

      // Si ya hay una suscripción activa previa, desuscribirla limpiamente
      if (activeUnsubscribe) {
        activeUnsubscribe();
        activeUnsubscribe = null;
      }
      if (fallbackHeartbeatInterval) {
        clearInterval(fallbackHeartbeatInterval);
        fallbackHeartbeatInterval = null;
      }

      // 2. Suscribirse a los eventos en tiempo real del tenant
      const unsub = await supabaseRealtimePreventasService.subscribe(tenantId, {
        onInsert: (event) => {
          get().onRealtimeInsert(event);
        },
        onUpdate: (event) => {
          get().onRealtimeUpdate(event);
        },
        onDelete: (event) => {
          get().onRealtimeDelete(event);
        },
        onStatusChange: (status) => {
          set({ realtimeStatus: status });

          // Gestión de Fallback Heartbeat interna en segundo plano (15s degradado, 0 polling cuando socket activo)
          if (status === 'SUBSCRIBED') {
            if (fallbackHeartbeatInterval) {
              clearInterval(fallbackHeartbeatInterval);
              fallbackHeartbeatInterval = null;
            }
          } else {
            if (!fallbackHeartbeatInterval) {
              fallbackHeartbeatInterval = setInterval(() => {
                get().cargarPreventas(tenantId);
              }, 15000);
            }
          }
        },
      });

      activeUnsubscribe = unsub;
      return unsub;
    },

    detenerSuscripcionRealtime: () => {
      if (fallbackHeartbeatInterval) {
        clearInterval(fallbackHeartbeatInterval);
        fallbackHeartbeatInterval = null;
      }
      if (activeUnsubscribe) {
        activeUnsubscribe();
        activeUnsubscribe = null;
      }
      set({ realtimeStatus: 'CLOSED' });
    },

    onRealtimeInsert: (event: RealtimePreventaEvent) => {
      set((state) => {
        const existe = state.preventas.some(
          (p) => p.id === event.prefacturaId || p.codigoPreventa === event.codigoPreventa
        );
        if (existe) {
          return state;
        }

        // Obtener del servicio si está en caché o sintetizar
        const existente = prefacturaService.buscarPorCodigo(event.tenantId, event.prefacturaId);
        const nuevaPrefactura: Prefactura = existente || {
          id: event.prefacturaId,
          tenantId: event.tenantId,
          codigoPreventa: event.codigoPreventa,
          vendedorId: event.vendedorId,
          vendedorNombre: event.vendedorNombre,
          terminalId: event.terminalId,
          clienteDocumento: event.clienteDocumento,
          clienteNombre: event.clienteNombre,
          subtotal: event.total,
          descuentoTotal: 0,
          total: event.total,
          estado: event.estado,
          cajeroId: event.cajeroId,
          cajeroNombre: event.cajeroNombre,
          hardHoldActivo: true,
          items: [],
          createdAt: event.timestamp || new Date().toISOString(),
          updatedAt: event.timestamp || new Date().toISOString(),
        };

        return {
          preventas: [nuevaPrefactura, ...state.preventas],
        };
      });
    },

    onRealtimeUpdate: (event: RealtimePreventaEvent) => {
      set((state) => ({
        preventas: state.preventas.map((p) => {
          if (p.id === event.prefacturaId || p.codigoPreventa === event.codigoPreventa) {
            return {
              ...p,
              estado: event.estado,
              cajeroId: event.cajeroId ?? p.cajeroId,
              cajeroNombre: event.cajeroNombre ?? p.cajeroNombre,
              total: event.total ?? p.total,
              updatedAt: event.timestamp || new Date().toISOString(),
            };
          }
          return p;
        }),
      }));
    },

    onRealtimeDelete: (event: RealtimePreventaEvent) => {
      set((state) => ({
        preventas: state.preventas.filter(
          (p) => p.id !== event.prefacturaId && p.codigoPreventa !== event.codigoPreventa
        ),
      }));
    },

    setFiltroAsesor: (asesorId: string | 'TODOS') => {
      set({ filtroAsesorId: asesorId });
    },

    setFocusedPrefacturaId: (id: string | null) => {
      set({ focusedPrefacturaId: id });
    },

    abrirModalCobro: (pref: Prefactura) => {
      set({ preventaSeleccionada: pref, isModalCobroOpen: true });
    },

    cerrarModalCobro: () => {
      set({ isModalCobroOpen: false, preventaSeleccionada: null });
    },

    moverPreventaAColumna: async (
      tenantId: string,
      prefacturaId: string,
      nuevoEstado: EstadoPrefactura,
      cajeroId?: string
    ) => {
      let res: { ok: boolean; prefactura?: Prefactura; error?: string } = { ok: false };

      if (nuevoEstado === 'EN_COBRO') {
        res = prefacturaService.marcarEnCobro(
          tenantId,
          prefacturaId,
          cajeroId || 'usr-cajero'
        );
      } else if (nuevoEstado === 'PENDIENTE_COBRO') {
        res = prefacturaService.liberarDeCobro(
          tenantId,
          prefacturaId,
          cajeroId
        );
      } else if (nuevoEstado === 'PAGADA' || nuevoEstado === 'FACTURADA' || nuevoEstado === 'DESPACHADA') {
        const pref = prefacturaService.obtenerPrefacturaPorCodigoOId(tenantId, prefacturaId);
        if (!pref) {
          set({ error: 'Preventa no encontrada en este tenant' });
          return false;
        }
        if (pref.estado === 'ANULADA') {
          set({ error: 'No se puede cobrar una preventa anulada' });
          return false;
        }
        if (pref.estado === 'PAGADA' || pref.estado === 'FACTURADA' || pref.estado === 'DESPACHADA') {
          if (nuevoEstado === 'DESPACHADA' && (pref.estado === 'PAGADA' || pref.estado === 'FACTURADA')) {
            res = await prefacturaService.registrarDespacho({
              prefacturaId: pref.id,
              tenantId,
              asesorId: cajeroId || useAuthStore.getState().currentUser?.id || 'usr-cajero',
              metodoVerificacion: 'BANDEJA_TACTIL',
            });
          } else {
            res = { ok: true, prefactura: pref };
          }
        } else {
          const cobroOk = await get().procesarCobro({
            tenantId,
            prefacturaId: pref.id,
            cajeroId: cajeroId || useAuthStore.getState().currentUser?.id || 'usr-cajero',
            turnoId: '',
            montoTotal: pref.total,
            pagos: [{ metodoPago: 'EFECTIVO', monto: pref.total }],
          });
          if (!cobroOk) {
            return false;
          }
          if (nuevoEstado === 'DESPACHADA') {
            const despRes = await prefacturaService.registrarDespacho({
              prefacturaId: pref.id,
              tenantId,
              asesorId: cajeroId || useAuthStore.getState().currentUser?.id || 'usr-cajero',
              metodoVerificacion: 'BANDEJA_TACTIL',
            });
            if (despRes.ok && despRes.prefactura) {
              await supabaseRealtimePreventasService.broadcastEvent({
                eventType: 'UPDATE_ESTADO_PREVENTA',
                tenantId,
                prefacturaId: despRes.prefactura.id,
                codigoPreventa: despRes.prefactura.codigoPreventa,
                vendedorId: despRes.prefactura.vendedorId,
                vendedorNombre: despRes.prefactura.vendedorNombre,
                terminalId: despRes.prefactura.terminalId,
                cajeroId: despRes.prefactura.cajeroId,
                cajeroNombre: despRes.prefactura.cajeroNombre,
                estado: 'DESPACHADA',
                total: despRes.prefactura.total,
                itemsCount: despRes.prefactura.items.length,
                timestamp: despRes.prefactura.updatedAt,
              });
              await get().cargarPreventas(tenantId);
            }
          }
          return true;
        }
      }

      if (res.ok) {
        // Difundir evento de actualización en tiempo real a todos los puestos
        const updated = res.prefactura;
        if (updated) {
          if (updated.estado === 'PAGADA' || updated.estado === 'FACTURADA' || updated.estado === 'DESPACHADA') {
            await useOutboxSyncStore.getState().reconciliarPreventaPagada(updated.id, {
              cajeroId: updated.cajeroId,
            });
            await PosDraftService.resolveDraft(updated.codigoPreventa, 'RECUPERADO', tenantId);
          }
          await supabaseRealtimePreventasService.broadcastEvent({
            eventType: 'UPDATE_ESTADO_PREVENTA',
            tenantId,
            prefacturaId: updated.id,
            codigoPreventa: updated.codigoPreventa,
            vendedorId: updated.vendedorId,
            vendedorNombre: updated.vendedorNombre,
            terminalId: updated.terminalId,
            cajeroId: updated.cajeroId,
            cajeroNombre: updated.cajeroNombre,
            estado: updated.estado,
            total: updated.total,
            itemsCount: updated.items.length,
            timestamp: updated.updatedAt,
          });
        }
        await get().cargarPreventas(tenantId);
        return true;
      }

      if (res.error) {
        set({ error: res.error });
      }
      return false;
    },

    anularPreventa: async (
      tenantId: string,
      prefacturaId: string,
      usuarioId: string,
      motivo: string
    ) => {
      const res = await prefacturaService.cancelarPrefactura({
        tenantId,
        prefacturaId,
        supervisorId: usuarioId,
        motivo,
      });

      if (res.ok) {
        const updated = res.prefactura;
        if (updated) {
          await PosDraftService.resolveDraft(updated.id, 'DESCARTADO', tenantId);
          await supabaseRealtimePreventasService.broadcastEvent({
            eventType: 'UPDATE_ESTADO_PREVENTA',
            tenantId,
            prefacturaId: updated.id,
            codigoPreventa: updated.codigoPreventa,
            vendedorId: updated.vendedorId,
            vendedorNombre: updated.vendedorNombre,
            terminalId: updated.terminalId,
            cajeroId: updated.cajeroId,
            cajeroNombre: updated.cajeroNombre,
            estado: 'ANULADA',
            total: updated.total,
            itemsCount: updated.items.length,
            timestamp: updated.updatedAt,
          });
        }
        await get().cargarPreventas(tenantId);
        return true;
      }

      set({ error: res.error || 'Error al anular preventa' });
      return false;
    },

    procesarCobro: async (input: CobrarPrefacturaInput) => {
      set({ isLoading: true, error: null });
      const pref = prefacturaService.obtenerPrefacturaPorCodigoOId(input.tenantId, input.prefacturaId);
      if (!pref) {
        set({ error: 'Preventa no encontrada en este tenant', isLoading: false });
        return false;
      }
      if (pref.estado === 'ANULADA') {
        set({ error: 'No se puede cobrar una preventa anulada', isLoading: false });
        return false;
      }
      if (pref.estado === 'PAGADA' || pref.estado === 'FACTURADA' || pref.estado === 'DESPACHADA') {
        set({ error: 'Esta preventa ya fue pagada con anterioridad', isLoading: false });
        return false;
      }

      const cashState = useCashStore.getState();
      const allTurnos = cashService.getTurnos();
      const requestedTurno =
        input.turnoId &&
        input.turnoId !== 'TURNO-ACTUAL' &&
        input.turnoId !== 'turno-caja-principal'
          ? allTurnos.find((t) => t.id === input.turnoId && t.estado === 'ABIERTO') || null
          : null;
      const realTurno =
        requestedTurno ||
        (cashState.turnoActivo && cashState.turnoActivo.estado === 'ABIERTO'
          ? cashState.turnoActivo
          : null) ||
        allTurnos.find((t) => t.estado === 'ABIERTO') ||
        null;

      const whState = useWarehouseStore.getState();
      const reservedWh = prefacturaService.getReservedWarehouseForPrefactura(pref.id);
      const resolvedWh = resolveWarehouseKey(reservedWh || whState.getPrimaryBodega(), whState.bodegas);
      const currentUser = useAuthStore.getState().currentUser;

      const saleRes = await saleLifecycleService.confirmarVentaUnificada({
        idempotencyKey: `kanban-${pref.id}`,
        tenantId: input.tenantId,
        origen: 'CAJA_KANBAN',
        bodegaId: resolvedWh.bodegaId,
        bodegaNombre: resolvedWh.bodegaNombre,
        cajaId: realTurno?.cajaId,
        turnoId: realTurno?.id,
        terminalId: pref.terminalId,
        vendedorId: pref.vendedorId,
        vendedorNombre: pref.vendedorNombre,
        cajeroId: input.cajeroId,
        cajeroNombre: currentUser?.nombre || 'Cajero',
        clienteId: pref.clienteDocumento || null,
        clienteNombre: pref.clienteNombre || 'Consumidor Final',
        clienteIdentificacion: pref.clienteDocumento || '00000000',
        prefacturaId: pref.id,
        items: (pref.items || []).map((item) => ({
          productoId: item.productoId,
          sku: item.sku || item.productoId,
          nombre: item.nombre,
          cantidad: Number(item.cantidad) || 0,
          precioLista: Number(item.precioLista ?? item.precioFinal) || 0,
          descuentoPct: Number(item.descuentoPct) || 0,
          precioFinal: Number(item.precioFinal ?? item.precioLista) || 0,
          subtotal: Number(item.subtotal) || 0,
        })),
        subtotal: pref.subtotal || input.montoTotal,
        descuentoTotal: pref.descuentoTotal || 0,
        totalFinal: input.montoTotal,
        pagos: input.pagos.map((p) => ({
          metodoPago: p.metodoPago as any,
          monto: p.monto,
          referenciaComprobante: p.referenciaComprobante,
        })),
        efectivoRecibido: input.efectivoRecibido,
        plazoDias: input.plazoDias,
        fechaVencimiento: input.fechaLimite,
        isMockMode: prefacturaService.isInMockMode()
          ? true
          : import.meta.env.MODE === 'test'
          ? undefined
          : false,
      });

      if (saleRes.ok) {
        set({ isModalCobroOpen: false, preventaSeleccionada: null, isLoading: false });
        const updated = prefacturaService.obtenerPrefacturaPorCodigoOId(input.tenantId, pref.id);
        if (updated) {
          await supabaseRealtimePreventasService.broadcastEvent({
            eventType: 'UPDATE_ESTADO_PREVENTA',
            tenantId: input.tenantId,
            prefacturaId: updated.id,
            codigoPreventa: updated.codigoPreventa,
            vendedorId: updated.vendedorId,
            vendedorNombre: updated.vendedorNombre,
            terminalId: updated.terminalId,
            cajeroId: updated.cajeroId,
            cajeroNombre: updated.cajeroNombre,
            estado: updated.estado || 'FACTURADA',
            total: updated.total,
            itemsCount: updated.items.length,
            timestamp: updated.updatedAt,
          });
        }
        await get().cargarPreventas(input.tenantId);
        return true;
      } else {
        set({ error: saleRes.error || 'Error al procesar el cobro', isLoading: false });
        return false;
      }
    },
  }))
);
