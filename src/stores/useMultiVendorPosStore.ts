// src/stores/useMultiVendorPosStore.ts
// Store Zustand para gestión de terminal POS (1 a 8), preventas de mostrador y control de recaudo (SPEC-037)

import { create } from 'zustand';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import type { ItemPrefacturaInput } from '../types/prefactura.types';
import { prefacturaService, type ResultadoEmisionPrefactura } from '../services/prefacturaService';
import { supabaseRealtimePreventasService } from '../services/supabaseRealtimePreventasService';
import { validarItemPrefactura, LIMITE_DESCUENTO_DEFAULT_PCT } from '../schemas/prefactura.schema';
import { useAuthStore } from '../store/useAuthStore';
import { useCashierKanbanStore } from './useCashierKanbanStore';

export interface VendedorSesion {
  id: string;
  nombre: string;
  rol: string;
  pin?: string;
  avatarUrl?: string;
}

export interface AplicarDescuentoResultado {
  ok: boolean;
  requiereSupervisor: boolean;
  error?: string;
}

export type TipoDescuentoGlobal = 'porcentaje' | 'monto';

export interface DescuentoGlobalConfig {
  tipo: TipoDescuentoGlobal;
  valor: number;
  montoCalculado?: number;
  supervisorPinAutorizado?: boolean;
  supervisorId?: string;
}

export interface TotalesCartResultado {
  subtotalBruto: number;
  descuentoLineas: number;
  subtotalNeto: number;
  descuentoGlobalMonto: number;
  descuentoTotal: number;
  totalFinal: number;
}

export interface SellerCartSnapshot {
  cartItems: ItemPrefacturaInput[];
  descuentoGlobal: DescuentoGlobalConfig | null;
}

interface MultiVendorPosState {
  terminalId: string;
  vendedorActivo: VendedorSesion | null;
  turnoCentralEstado: 'ABIERTO' | 'CERRADO' | 'SIN_TURNO';
  turnoCentralId: string | null;

  // Estado del Carrito de Preventa (activo + mapa independiente por vendedor)
  cartItems: ItemPrefacturaInput[];
  maxDescuentoVendedorPct: number;
  descuentoGlobal: DescuentoGlobalConfig | null;
  cartsBySellerId: Record<string, SellerCartSnapshot>;

  // Acciones de Terminal y Vendedor
  setTerminalId: (id: string) => void;
  setVendedorActivo: (vendedor: VendedorSesion | null) => void;
  setTurnoCentralEstado: (
    estado: 'ABIERTO' | 'CERRADO' | 'SIN_TURNO',
    turnoId: string | null
  ) => void;
  clearVendedor: () => void;

  // Gobernanza de Permisos de Recaudo
  canProcessDirectCashierPayment: () => boolean;

  // Acciones de Carrito de Preventa
  agregarItem: (item: ItemPrefacturaInput) => void;
  eliminarItem: (productoId: string) => void;
  actualizarCantidadItem: (productoId: string, cantidad: number) => void;
  aplicarDescuentoItem: (
    productoId: string,
    descuentoPct: number,
    supervisorPinAutorizado?: boolean,
    supervisorId?: string
  ) => AplicarDescuentoResultado;
  aplicarDescuentoGlobal: (
    tipo: TipoDescuentoGlobal,
    valor: number,
    supervisorPinAutorizado?: boolean,
    supervisorId?: string
  ) => AplicarDescuentoResultado;
  limpiarDescuentoGlobal: () => void;
  obtenerSubtotalCart: () => number;
  obtenerDescuentoGlobalMonto: () => number;
  obtenerTotalesCart: () => TotalesCartResultado;
  obtenerTotalCart: () => number;
  limpiarCart: () => void;
  reset: () => void;

  // Emisión de Preventa de Mostrador
  emitirPreventaActual: (cliente?: {
    clienteDocumento?: string;
    clienteNombre?: string;
    bodegaId?: string;
    bodegaNombre?: string;
  }) => Promise<ResultadoEmisionPrefactura>;
}

const STORAGE_KEY_TERMINAL_PREFIX = 'erp_pos_terminal_id';

const readActiveTenantIdSafe = (): string | undefined => {
  try {
    if (typeof useAuthStore?.getState === 'function') {
      return useAuthStore.getState().activeTenant?.id;
    }
  } catch {
    // ESM circular import TDZ during initial module evaluation: fallback to persisted session
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem('pezcaderia_auth_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed?.activeTenant?.id || undefined;
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  return undefined;
};

const getTerminalStorageKey = (): string => {
  const tenantId = readActiveTenantIdSafe();
  return tenantId ? `${STORAGE_KEY_TERMINAL_PREFIX}::${tenantId}` : STORAGE_KEY_TERMINAL_PREFIX;
};

const getInitialTerminal = (): string => {
  if (typeof window !== 'undefined' && window.localStorage) {
    const scopedKey = getTerminalStorageKey();
    return localStorage.getItem(scopedKey) || localStorage.getItem(STORAGE_KEY_TERMINAL_PREFIX) || 'TERM-01';
  }
  return 'TERM-01';
};

export const useMultiVendorPosStore = create<MultiVendorPosState>()(
  zustandConsoleMiddleware((set, get) => ({
    terminalId: getInitialTerminal(),
    vendedorActivo: {
      id: 'emp-cajero-default',
      nombre: 'Vendedor de Turno',
      rol: 'VENDEDOR',
    },
    turnoCentralEstado: 'ABIERTO',
    turnoCentralId: null,

    cartItems: [],
    maxDescuentoVendedorPct: LIMITE_DESCUENTO_DEFAULT_PCT,
    descuentoGlobal: null,
    cartsBySellerId: {},

    setTerminalId: (id: string) => {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(getTerminalStorageKey(), id);
      }
      set({ terminalId: id });
    },

    setVendedorActivo: (vendedor: VendedorSesion | null) => {
      const { vendedorActivo, cartItems, descuentoGlobal, cartsBySellerId } = get();
      const nextCartsBySellerId: Record<string, SellerCartSnapshot> = { ...cartsBySellerId };

      if (vendedorActivo?.id) {
        nextCartsBySellerId[vendedorActivo.id] = {
          cartItems,
          descuentoGlobal,
        };
      }

      if (!vendedor) {
        set({
          vendedorActivo: null,
          cartItems: [],
          descuentoGlobal: null,
          cartsBySellerId: nextCartsBySellerId,
        });
        return;
      }

      if (vendedor.id === vendedorActivo?.id) {
        set({
          vendedorActivo: vendedor,
          cartsBySellerId: nextCartsBySellerId,
        });
        return;
      }

      const restored = nextCartsBySellerId[vendedor.id] || {
        cartItems: [],
        descuentoGlobal: null,
      };

      set({
        vendedorActivo: vendedor,
        cartItems: restored.cartItems,
        descuentoGlobal: restored.descuentoGlobal,
        cartsBySellerId: nextCartsBySellerId,
      });
    },

    setTurnoCentralEstado: (
      estado: 'ABIERTO' | 'CERRADO' | 'SIN_TURNO',
      turnoId: string | null
    ) => {
      set({ turnoCentralEstado: estado, turnoCentralId: turnoId });
    },

    clearVendedor: () => {
      const { vendedorActivo, cartItems, descuentoGlobal, cartsBySellerId } = get();
      const nextCartsBySellerId = vendedorActivo?.id
        ? {
            ...cartsBySellerId,
            [vendedorActivo.id]: { cartItems, descuentoGlobal },
          }
        : cartsBySellerId;
      set({
        vendedorActivo: null,
        cartItems: [],
        descuentoGlobal: null,
        cartsBySellerId: nextCartsBySellerId,
      });
    },

    /**
     * Regla de Negocio: Los vendedores NO recaudan ni tocan dinero.
     * Solo cajeros y administradores pueden procesar cobros y movimientos de caja.
     */
    canProcessDirectCashierPayment: () => {
      const { vendedorActivo } = get();
      if (!vendedorActivo) return false;
      const rol = vendedorActivo.rol.toUpperCase();
      return (
        rol === 'CAJERO' ||
        rol === 'ADMIN' ||
        rol === 'SUPERVISOR' ||
        rol === 'GERENCIA' ||
        rol === 'ADMINISTRATIVO'
      );
    },

    agregarItem: (item: ItemPrefacturaInput) => {
      // Bloqueo preventivo de productos con precio <= 0 (TASK-066-06 / ERP-UX-006)
      const precioEfectivo = item.precioLista ?? item.precioFinal ?? 0;
      if (precioEfectivo <= 0) {
        console.warn(`[MultiVendorPosStore] Bloqueo preventivo: Imposible agregar producto ${item.productoId} con precio <= $0`);
        return;
      }
      const { cartItems, descuentoGlobal, vendedorActivo, cartsBySellerId } = get();
      const index = cartItems.findIndex((it) => it.productoId === item.productoId);

      let nextCartItems: ItemPrefacturaInput[];
      if (index >= 0) {
        nextCartItems = [...cartItems];
        nextCartItems[index] = {
          ...nextCartItems[index],
          cantidad: nextCartItems[index].cantidad + item.cantidad,
        };
      } else {
        nextCartItems = [...cartItems, { ...item, descuentoPct: item.descuentoPct || 0 }];
      }

      set({
        cartItems: nextCartItems,
        cartsBySellerId: vendedorActivo?.id
          ? {
              ...cartsBySellerId,
              [vendedorActivo.id]: { cartItems: nextCartItems, descuentoGlobal },
            }
          : cartsBySellerId,
      });
    },

    eliminarItem: (productoId: string) => {
      const { cartItems, descuentoGlobal, vendedorActivo, cartsBySellerId } = get();
      const nextCartItems = cartItems.filter((it) => it.productoId !== productoId);
      set({
        cartItems: nextCartItems,
        cartsBySellerId: vendedorActivo?.id
          ? {
              ...cartsBySellerId,
              [vendedorActivo.id]: { cartItems: nextCartItems, descuentoGlobal },
            }
          : cartsBySellerId,
      });
    },

    actualizarCantidadItem: (productoId: string, cantidad: number) => {
      const { cartItems, descuentoGlobal, vendedorActivo, cartsBySellerId } = get();
      if (cantidad <= 0) {
        get().eliminarItem(productoId);
        return;
      }
      const nextCartItems = cartItems.map((it) =>
        it.productoId === productoId ? { ...it, cantidad } : it
      );
      set({
        cartItems: nextCartItems,
        cartsBySellerId: vendedorActivo?.id
          ? {
              ...cartsBySellerId,
              [vendedorActivo.id]: { cartItems: nextCartItems, descuentoGlobal },
            }
          : cartsBySellerId,
      });
    },

    aplicarDescuentoItem: (
      productoId: string,
      descuentoPct: number,
      supervisorPinAutorizado?: boolean,
      supervisorId?: string
    ): AplicarDescuentoResultado => {
      const { cartItems, maxDescuentoVendedorPct } = get();
      const item = cartItems.find((it) => it.productoId === productoId);

      if (!item) {
        return { ok: false, requiereSupervisor: false, error: 'Producto no encontrado en carrito' };
      }

      const validacion = validarItemPrefactura(
        {
          ...item,
          descuentoPct,
          supervisorPinAutorizado,
          supervisorId,
        },
        maxDescuentoVendedorPct
      );

      if (!validacion.success) {
        return {
          ok: false,
          requiereSupervisor: validacion.requiereSupervisor,
          error: validacion.error || 'Descuento inválido',
        };
      }

      if (validacion.requiereSupervisor && !validacion.supervisorAutorizado) {
        return {
          ok: false,
          requiereSupervisor: true,
          error: `El descuento del ${descuentoPct}% supera el ${maxDescuentoVendedorPct}% permitido al asesor y requiere autorización por PIN de Supervisor`,
        };
      }

      const nextCartItems = cartItems.map((it) =>
        it.productoId === productoId
          ? {
              ...it,
              descuentoPct,
              supervisorPinAutorizado: Boolean(supervisorPinAutorizado),
              supervisorId,
            }
          : it
      );
      const { descuentoGlobal, vendedorActivo, cartsBySellerId } = get();

      set({
        cartItems: nextCartItems,
        cartsBySellerId: vendedorActivo?.id
          ? {
              ...cartsBySellerId,
              [vendedorActivo.id]: { cartItems: nextCartItems, descuentoGlobal },
            }
          : cartsBySellerId,
      });

      return {
        ok: true,
        requiereSupervisor: validacion.requiereSupervisor,
      };
    },

    aplicarDescuentoGlobal: (
      tipo: TipoDescuentoGlobal,
      valor: number,
      supervisorPinAutorizado?: boolean,
      supervisorId?: string
    ) => {
      const cleanValor = Math.max(0, Number(valor) || 0);
      if (cleanValor <= 0) {
        const { cartItems, vendedorActivo, cartsBySellerId } = get();
        set({
          descuentoGlobal: null,
          cartsBySellerId: vendedorActivo?.id
            ? {
                ...cartsBySellerId,
                [vendedorActivo.id]: { cartItems, descuentoGlobal: null },
              }
            : cartsBySellerId,
        });
        return { ok: true, requiereSupervisor: false };
      }

      const { cartItems, maxDescuentoVendedorPct, vendedorActivo, cartsBySellerId } = get();
      const subtotalNetoLineas = cartItems.reduce((acc, it) => {
        const desc = it.descuentoPct || 0;
        const precioFinal = Math.round(it.precioLista * (1 - desc / 100));
        return acc + precioFinal * it.cantidad;
      }, 0);

      let montoCalculado = 0;
      let pctEquivalente = 0;

      if (tipo === 'porcentaje') {
        const safePct = Math.min(100, cleanValor);
        pctEquivalente = safePct;
        montoCalculado = Math.round(subtotalNetoLineas * (safePct / 100));
      } else {
        montoCalculado = subtotalNetoLineas > 0 ? Math.min(subtotalNetoLineas, Math.round(cleanValor)) : Math.round(cleanValor);
        pctEquivalente = subtotalNetoLineas > 0 ? (montoCalculado / subtotalNetoLineas) * 100 : 0;
      }

      const requiereSupervisor = pctEquivalente > maxDescuentoVendedorPct;
      const nextDescuentoGlobal: DescuentoGlobalConfig = {
        tipo,
        valor: cleanValor,
        montoCalculado,
        supervisorPinAutorizado: Boolean(supervisorPinAutorizado),
        supervisorId,
      };

      set({
        descuentoGlobal: nextDescuentoGlobal,
        cartsBySellerId: vendedorActivo?.id
          ? {
              ...cartsBySellerId,
              [vendedorActivo.id]: { cartItems, descuentoGlobal: nextDescuentoGlobal },
            }
          : cartsBySellerId,
      });

      return {
        ok: true,
        requiereSupervisor,
      };
    },

    limpiarDescuentoGlobal: () => {
      const { cartItems, vendedorActivo, cartsBySellerId } = get();
      set({
        descuentoGlobal: null,
        cartsBySellerId: vendedorActivo?.id
          ? {
              ...cartsBySellerId,
              [vendedorActivo.id]: { cartItems, descuentoGlobal: null },
            }
          : cartsBySellerId,
      });
    },

    obtenerTotalesCart: (): TotalesCartResultado => {
      const { cartItems, descuentoGlobal } = get();

      let subtotalBruto = 0;
      let subtotalNeto = 0;

      for (const it of cartItems) {
        const bruto = it.precioLista * it.cantidad;
        const desc = it.descuentoPct || 0;
        const precioFinal = Math.round(it.precioLista * (1 - desc / 100));
        const neto = precioFinal * it.cantidad;

        subtotalBruto += bruto;
        subtotalNeto += neto;
      }

      const descuentoLineas = subtotalBruto - subtotalNeto;

      let descuentoGlobalMonto = 0;
      if (descuentoGlobal && descuentoGlobal.valor > 0 && subtotalNeto > 0) {
        if (descuentoGlobal.tipo === 'porcentaje') {
          const safePct = Math.min(100, Math.max(0, descuentoGlobal.valor));
          descuentoGlobalMonto = Math.round(subtotalNeto * (safePct / 100));
        } else {
          descuentoGlobalMonto = Math.min(subtotalNeto, Math.round(Math.max(0, descuentoGlobal.valor)));
        }
      }

      const descuentoTotal = descuentoLineas + descuentoGlobalMonto;
      const totalFinal = Math.max(0, subtotalNeto - descuentoGlobalMonto);

      return {
        subtotalBruto,
        descuentoLineas,
        subtotalNeto,
        descuentoGlobalMonto,
        descuentoTotal,
        totalFinal,
      };
    },

    obtenerDescuentoGlobalMonto: () => {
      return get().obtenerTotalesCart().descuentoGlobalMonto;
    },

    obtenerSubtotalCart: () => {
      const { cartItems } = get();
      return cartItems.reduce((acc, it) => acc + it.precioLista * it.cantidad, 0);
    },

    obtenerTotalCart: () => {
      return get().obtenerTotalesCart().totalFinal;
    },

    limpiarCart: () => {
      const { vendedorActivo, cartsBySellerId } = get();
      const nextCartsBySellerId = vendedorActivo?.id
        ? {
            ...cartsBySellerId,
            [vendedorActivo.id]: { cartItems: [], descuentoGlobal: null },
          }
        : cartsBySellerId;
      set({
        cartItems: [],
        descuentoGlobal: null,
        cartsBySellerId: nextCartsBySellerId,
      });
    },

    reset: () => {
      set({
        terminalId: getInitialTerminal(),
        cartItems: [],
        descuentoGlobal: null,
        cartsBySellerId: {},
        vendedorActivo: null,
        turnoCentralId: null,
      });
    },

    emitirPreventaActual: async (cliente?: {
      clienteDocumento?: string;
      clienteNombre?: string;
      bodegaId?: string;
      bodegaNombre?: string;
    }) => {
      const { cartItems, terminalId, vendedorActivo, descuentoGlobal } = get();

      if (cartItems.length === 0) {
        return { ok: false, error: 'El carrito de preventa está vacío' };
      }

      const activeTenant = useAuthStore.getState().activeTenant;
      const tenantId = activeTenant?.id || 'ten-default';
      const vendedorId = vendedorActivo?.id || 'usr-vendedor-default';
      const vendedorNombre = vendedorActivo?.nombre || 'Vendedor Comercial';

      const totales = get().obtenerTotalesCart();
      let itemsParaEmitir = cartItems;
      if (descuentoGlobal && descuentoGlobal.valor > 0 && totales.descuentoGlobalMonto > 0 && totales.subtotalNeto > 0) {
        const globalFactor = Math.min(1, totales.descuentoGlobalMonto / totales.subtotalNeto);
        itemsParaEmitir = cartItems.map((it) => {
          const lineDiscount = it.descuentoPct || 0;
          const combinedPct = Math.min(100, Number((100 - (100 - lineDiscount) * (1 - globalFactor)).toFixed(4)));
          return {
            ...it,
            descuentoPct: combinedPct,
            supervisorPinAutorizado: it.supervisorPinAutorizado || Boolean(descuentoGlobal.supervisorPinAutorizado),
            supervisorId: it.supervisorId || descuentoGlobal.supervisorId,
          };
        });
      }

      const emisionRes = await prefacturaService.emitirPrefactura(
        {
          tenantId,
          vendedorId,
          vendedorNombre,
          vendedorCodigo: vendedorId,
          terminalId,
          clienteDocumento: cliente?.clienteDocumento,
          clienteNombre: cliente?.clienteNombre,
          items: itemsParaEmitir,
          observaciones:
            descuentoGlobal && descuentoGlobal.valor > 0
              ? `Descuento global aplicado (${descuentoGlobal.tipo}: ${descuentoGlobal.valor})`
              : undefined,
        },
        undefined,
        {
          bodegaId: cliente?.bodegaId,
          bodegaNombre: cliente?.bodegaNombre,
        }
      );

      if (emisionRes.ok && emisionRes.prefactura) {
        // Vaciar únicamente el carrito del vendedor activo tras emisión exitosa, conservando los demás
        const { vendedorActivo: currentSeller, cartsBySellerId: currentCarts } = get();
        const nextCartsBySellerId = currentSeller?.id
          ? {
              ...currentCarts,
              [currentSeller.id]: { cartItems: [], descuentoGlobal: null },
            }
          : currentCarts;
        set({
          cartItems: [],
          descuentoGlobal: null,
          cartsBySellerId: nextCartsBySellerId,
        });

        const pref = emisionRes.prefactura;
        void supabaseRealtimePreventasService.broadcastEvent({
          eventType: 'INSERT_PREVENTA',
          tenantId,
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
        void useCashierKanbanStore.getState().cargarPreventas(tenantId);
      }

      return emisionRes;
    },
  }))
);
