// src/store/useMostradorStore.ts
// Store Zustand — Vista de Mostrador Tipo Tabla (Venta Rápida de Mostrador)
// Gestión de estado: catálogo, líneas de venta, búsqueda y preventas multivendedor

import { create } from 'zustand';
import type { LocalIndexedDbProduct } from '../types/indexedDb.types';
import { useAuthStore } from './useAuthStore';

// ============================================================
// Tipos
// ============================================================

export interface LineaVentaMostrador {
  /** Identificador único de línea (UUID corto) */
  id: string;
  producto: LocalIndexedDbProduct;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface TotalesMostrador {
  subtotal: number;
  descuento: number;
  total: number;
  cantidadLineas: number;
  cantidadItems: number;
}

export interface PreventaParkadaMostrador {
  id: string;
  codigo: string; // PRE-YYYY-XXXXX
  lineas: LineaVentaMostrador[];
  totales: TotalesMostrador;
  vendedorId: string;
  vendedorNombre: string;
  clienteNombre: string;
  creadoEn: string;
}

// ============================================================
// Helpers
// ============================================================

let lineaCounter = 1000;
let preventaSeqCounter = 10000;

function resolveMostradorTenantId(): string {
  return (useAuthStore.getState().activeTenant?.id || 'tenant-01').trim();
}

function getMostradorParkadasKey(tenantId: string): string {
  return `pezcaderia_mostrador_preventas_parkadas::${(tenantId || 'tenant-01').trim()}`;
}

function getMostradorSeqKey(tenantId: string): string {
  return `pezcaderia_mostrador_preventa_seq::${(tenantId || 'tenant-01').trim()}`;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignorar
  }
}

function generarIdLinea(): string {
  lineaCounter += 1;
  return `l-${Date.now()}-${lineaCounter}`;
}

function generarCodigoPreventa(tenantId: string, parkadas: PreventaParkadaMostrador[]): string {
  const anio = new Date().getFullYear();
  const persistedSeq = readLocalJson<number>(getMostradorSeqKey(tenantId), preventaSeqCounter);
  let maxSeq = Math.max(preventaSeqCounter, Number.isFinite(persistedSeq) ? persistedSeq : 10000);
  const seqRegex = new RegExp(`^PRE-${anio}-(\\d+)$`);
  for (const p of parkadas) {
    const m = p?.codigo?.match(seqRegex);
    if (m) {
      const seq = parseInt(m[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  preventaSeqCounter = maxSeq + 1;
  writeLocalJson(getMostradorSeqKey(tenantId), preventaSeqCounter);
  return `PRE-${anio}-${String(preventaSeqCounter).padStart(5, '0')}`;
}

function calcularTotales(lineas: LineaVentaMostrador[], descuento = 0): TotalesMostrador {
  const subtotal = lineas.reduce((acc, l) => acc + l.subtotal, 0);
  const total = Math.max(0, subtotal - descuento);
  return {
    subtotal,
    descuento,
    total,
    cantidadLineas: lineas.length,
    cantidadItems: lineas.reduce((acc, l) => acc + l.cantidad, 0),
  };
}

// ============================================================
// Estado
// ============================================================

interface MostradorState {
  // Catálogo cargado en memoria
  catalogo: LocalIndexedDbProduct[];
  catalogoCargado: boolean;
  cargandoCatalogo: boolean;
  errorCatalogo: string | null;

  // Líneas de venta activas
  lineas: LineaVentaMostrador[];
  descuento: number;
  totales: TotalesMostrador;

  // Input rápido
  queryBusqueda: string;
  cantidadInput: number;

  // Fila seleccionada en tabla (índice)
  filaSeleccionada: number;

  // Panel de cobro
  cobrandoAbierto: boolean;

  // Preventas parkadas
  preventasParkadas: PreventaParkadaMostrador[];

  // Cliente y vendedor activos
  clienteId: string;
  clienteDocumento: string;
  clienteNombre: string;
  vendedorId: string;
  vendedorNombre: string;

  // Acciones
  setCatalogo: (productos: LocalIndexedDbProduct[]) => void;
  setCargandoCatalogo: (v: boolean) => void;
  setErrorCatalogo: (e: string | null) => void;

  addLinea: (producto: LocalIndexedDbProduct, cantidad?: number) => void;
  removeLinea: (lineaId: string) => void;
  updateCantidad: (lineaId: string, cantidad: number) => void;
  setDescuento: (valor: number) => void;
  limpiarVenta: () => void;
  reset: () => void;

  setQueryBusqueda: (q: string) => void;
  setCantidadInput: (n: number) => void;
  setFilaSeleccionada: (i: number) => void;
  setCobrandoAbierto: (v: boolean) => void;

  emitirPreventa: () => PreventaParkadaMostrador | null;
  retomarPreventa: (id: string) => void;
  descartarPreventa: (id: string) => void;
  hydrateForTenant: (tenantId: string) => void;

  setClienteNombre: (nombre: string) => void;
  setCliente: (cliente: { id?: string; documento?: string; nombre: string }) => void;
  setVendedor: (id: string, nombre: string) => void;
}

export const useMostradorStore = create<MostradorState>((set, get) => ({
  // Catálogo
  catalogo: [],
  catalogoCargado: false,
  cargandoCatalogo: false,
  errorCatalogo: null,

  // Venta activa
  lineas: [],
  descuento: 0,
  totales: calcularTotales([]),

  // UI
  queryBusqueda: '',
  cantidadInput: 1,
  filaSeleccionada: -1,
  cobrandoAbierto: false,

  // Preventas
  preventasParkadas: [],

  // Sesión
  clienteId: '',
  clienteDocumento: '222222222',
  clienteNombre: 'Consumidor Final',
  vendedorId: '',
  vendedorNombre: '',

  // ── Catálogo ──────────────────────────────────────────────
  setCatalogo: (productos) =>
    set({ catalogo: productos, catalogoCargado: true, cargandoCatalogo: false }),
  setCargandoCatalogo: (v) => set({ cargandoCatalogo: v }),
  setErrorCatalogo: (e) => set({ errorCatalogo: e, cargandoCatalogo: false }),

  // ── Líneas de venta ───────────────────────────────────────
  addLinea: (producto, cantidad = 1) => {
    const { lineas, descuento } = get();
    const existente = lineas.find((l) => l.producto.sku === producto.sku);
    let nuevasLineas: LineaVentaMostrador[];

    if (existente) {
      const nuevaCantidad = existente.cantidad + cantidad;
      nuevasLineas = lineas.map((l) =>
        l.id === existente.id
          ? { ...l, cantidad: nuevaCantidad, subtotal: nuevaCantidad * l.precioUnitario }
          : l
      );
    } else {
      const nuevaLinea: LineaVentaMostrador = {
        id: generarIdLinea(),
        producto,
        cantidad,
        precioUnitario: producto.precioDetal,
        subtotal: cantidad * producto.precioDetal,
      };
      nuevasLineas = [...lineas, nuevaLinea];
    }

    set({ lineas: nuevasLineas, totales: calcularTotales(nuevasLineas, descuento) });
  },

  removeLinea: (lineaId) => {
    const { lineas, descuento } = get();
    const nuevasLineas = lineas.filter((l) => l.id !== lineaId);
    set({ lineas: nuevasLineas, totales: calcularTotales(nuevasLineas, descuento) });
  },

  updateCantidad: (lineaId, cantidad) => {
    const { lineas, descuento } = get();
    if (cantidad <= 0) {
      const nuevasLineas = lineas.filter((l) => l.id !== lineaId);
      set({ lineas: nuevasLineas, totales: calcularTotales(nuevasLineas, descuento) });
      return;
    }
    const nuevasLineas = lineas.map((l) =>
      l.id === lineaId
        ? { ...l, cantidad, subtotal: cantidad * l.precioUnitario }
        : l
    );
    set({ lineas: nuevasLineas, totales: calcularTotales(nuevasLineas, descuento) });
  },

  setDescuento: (valor) => {
    const { lineas } = get();
    set({ descuento: valor, totales: calcularTotales(lineas, valor) });
  },

  limpiarVenta: () =>
    set({ lineas: [], descuento: 0, totales: calcularTotales([]), filaSeleccionada: -1, queryBusqueda: '', cantidadInput: 1 }),

  reset: () =>
    set({
      catalogo: [],
      catalogoCargado: false,
      cargandoCatalogo: false,
      errorCatalogo: null,
      lineas: [],
      descuento: 0,
      totales: calcularTotales([]),
      queryBusqueda: '',
      cantidadInput: 1,
      filaSeleccionada: -1,
      cobrandoAbierto: false,
      preventasParkadas: [],
      clienteId: '',
      clienteDocumento: '222222222',
      clienteNombre: 'Consumidor Final',
      vendedorId: '',
      vendedorNombre: '',
    }),

  // ── UI ────────────────────────────────────────────────────
  setQueryBusqueda: (q) => set({ queryBusqueda: q }),
  setCantidadInput: (n) => set({ cantidadInput: n }),
  setFilaSeleccionada: (i) => set({ filaSeleccionada: i }),
  setCobrandoAbierto: (v) => set({ cobrandoAbierto: v }),

  // ── Preventas ─────────────────────────────────────────────
  hydrateForTenant: (tenantId: string) => {
    const safeTenant = (tenantId || 'tenant-01').trim();
    const persisted = readLocalJson<PreventaParkadaMostrador[]>(
      getMostradorParkadasKey(safeTenant),
      []
    );
    const list = Array.isArray(persisted) ? persisted : [];
    const anio = new Date().getFullYear();
    const seqRegex = new RegExp(`^PRE-${anio}-(\\d+)$`);
    const persistedSeq = readLocalJson<number>(getMostradorSeqKey(safeTenant), 10000);
    let maxSeq = Math.max(preventaSeqCounter, Number.isFinite(persistedSeq) ? persistedSeq : 10000);
    for (const p of list) {
      const m = p?.codigo?.match(seqRegex);
      if (m) {
        const seq = parseInt(m[1], 10);
        if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
    preventaSeqCounter = maxSeq;
    set({ preventasParkadas: list });
  },

  emitirPreventa: () => {
    const { lineas, totales, vendedorId, vendedorNombre, clienteNombre, preventasParkadas } = get();
    if (lineas.length === 0) return null;

    const tenantId = resolveMostradorTenantId();
    const preventa: PreventaParkadaMostrador = {
      id: `prev-${Date.now()}`,
      codigo: generarCodigoPreventa(tenantId, preventasParkadas),
      lineas: [...lineas],
      totales,
      vendedorId,
      vendedorNombre,
      clienteNombre,
      creadoEn: new Date().toISOString(),
    };

    const nextParkadas = [...preventasParkadas, preventa];
    writeLocalJson(getMostradorParkadasKey(tenantId), nextParkadas);

    set({
      preventasParkadas: nextParkadas,
      lineas: [],
      descuento: 0,
      totales: calcularTotales([]),
      filaSeleccionada: -1,
      queryBusqueda: '',
      cantidadInput: 1,
    });

    return preventa;
  },

  retomarPreventa: (id) => {
    const { preventasParkadas } = get();
    const preventa = preventasParkadas.find((p) => p.id === id);
    if (!preventa) return;
    const tenantId = resolveMostradorTenantId();
    const nextParkadas = preventasParkadas.filter((p) => p.id !== id);
    writeLocalJson(getMostradorParkadasKey(tenantId), nextParkadas);
    set({
      lineas: [...preventa.lineas],
      descuento: preventa.totales.descuento,
      totales: preventa.totales,
      preventasParkadas: nextParkadas,
      clienteNombre: preventa.clienteNombre,
    });
  },

  descartarPreventa: (id) => {
    const tenantId = resolveMostradorTenantId();
    set((s) => {
      const nextParkadas = s.preventasParkadas.filter((p) => p.id !== id);
      writeLocalJson(getMostradorParkadasKey(tenantId), nextParkadas);
      return { preventasParkadas: nextParkadas };
    });
  },

  // ── Sesión ────────────────────────────────────────────────
  setClienteNombre: (nombre) => set({ clienteNombre: nombre }),
  setCliente: (cliente) =>
    set({
      clienteId: cliente.id || '',
      clienteDocumento: cliente.documento || '222222222',
      clienteNombre: cliente.nombre || 'Consumidor Final',
    }),
  setVendedor: (id, nombre) => set({ vendedorId: id, vendedorNombre: nombre }),
}));

