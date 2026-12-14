import { create } from 'zustand';
import type { IDataService } from '../types/services.types';
import { LocalDataService } from '../services/LocalDataService';
import type {
  TurnoCaja,
  MovimientoCaja,
  Caja,
  CajaMovimiento,
  FlujoCajaTurnoResumen,
  TipoSalidaCaja,
  MedioPagoCajaMovimiento,
} from '../types/cash.types';
import { zustandConsoleMiddleware } from '../lib/consoleMiddleware';
import { cashService } from '../services/cashService';
import {
  cashFlowService,
  calcularFlujoCajaTurno,
  getCajaMovimientosTurno,
  fetchCajaMovimientosTurnoRemoto,
} from '../services/cashFlowService';
import * as localDb from '../services/localDb';
import { useAppStore } from './useAppStore';

let dataService: IDataService = new LocalDataService();
export const setCashDataService = (ds: IDataService) => { dataService = ds; };

export const EMPTY_FLUJO_CAJA_RESUMEN: FlujoCajaTurnoResumen = {
  baseInicial: 0,
  ingresosEfectivo: 0,
  egresosEfectivo: 0,
  egresosNoEfectivo: 0,
  totalIngresos: 0,
  totalGastosYSalidas: 0,
  efectivoTeoricoEnCaja: 0,
  flujoNetoTurno: 0,
  cantidadIngresosActivos: 0,
  cantidadEgresosActivos: 0,
  cantidadAnulados: 0,
};

export interface RegistrarCajaOutflowStoreInput {
  tipoMovimiento: TipoSalidaCaja;
  monto: number;
  medioPago?: MedioPagoCajaMovimiento;
  categoriaGasto: string;
  terceroNombre?: string;
  concepto: string;
  soporteUrl?: string;
  tenantId?: string;
  turnoId?: string;
  sesionCajaId?: string;
  usuarioRegistroId?: string;
  usuarioRegistroNombre?: string;
  referenciaId?: string;
  tenantRubro?: string;
  blockCashOverdraftOverride?: boolean;
  forceLocalOnly?: boolean;
}

function resolveSessionContext(explicitTenantId?: string): {
  tenantId: string;
  tenantRubro?: string | null;
  actorId: string;
  actorNombre: string;
  actorRol: string;
} {
  let persistedAuth: any = null;
  let persistedUser: any = null;
  let persistedRole = '';
  try {
    persistedAuth = localDb.load<any>('auth_session', null);
    persistedUser = localDb.load<any>('currentUser', null);
    persistedRole = localDb.load<string>('role', '');
  } catch {
    // Fallback silencioso
  }

  let appState: { userRole?: string; currentUser?: any } = {};
  try {
    appState = useAppStore.getState();
  } catch {
    // Store no inicializado
  }

  const tenantId =
    (explicitTenantId || '').trim() ||
    cashService.getTenantId() ||
    persistedAuth?.activeTenant?.id ||
    'tenant-01';

  const tenantRubro = persistedAuth?.activeTenant?.rubro || null;
  const authUser = persistedAuth?.currentUser || persistedUser || appState.currentUser;
  const actorId =
    authUser?.id ||
    authUser?.empleadoId ||
    authUser?.nombre ||
    appState.userRole ||
    'sistema';
  const actorNombre = authUser?.nombre || authUser?.email || String(actorId);
  const actorRol =
    authUser?.rol ||
    appState.userRole ||
    persistedRole ||
    'vendedor';

  return {
    tenantId,
    tenantRubro,
    actorId: String(actorId),
    actorNombre: String(actorNombre),
    actorRol: String(actorRol),
  };
}

function computeFlujoForTurno(
  turno: TurnoCaja | null,
  tenantIdOverride?: string
): {
  cajaMovimientos: CajaMovimiento[];
  flujoCajaResumen: FlujoCajaTurnoResumen;
} {
  if (!turno) {
    return {
      cajaMovimientos: [],
      flujoCajaResumen: { ...EMPTY_FLUJO_CAJA_RESUMEN },
    };
  }
  const { tenantId } = resolveSessionContext(tenantIdOverride);
  const cajaMovimientos = getCajaMovimientosTurno(tenantId, turno.id);
  const flujoCajaResumen = calcularFlujoCajaTurno(turno.baseInicial ?? 0, cajaMovimientos);
  return { cajaMovimientos, flujoCajaResumen };
}

interface CashState {
  // ── Estado ─────────────────────────────────────────────────────────────────
  turnoActivo: TurnoCaja | null;
  cajas: Caja[];
  movimientos: MovimientoCaja[];
  cajaMovimientos: CajaMovimiento[];
  flujoCajaResumen: FlujoCajaTurnoResumen;
  isLoading: boolean;
  error: string | null;

  // ── Acciones de lectura (ya existentes) ────────────────────────────────────
  loadTurnoActivo: (cajaId: string) => Promise<void>;
  loadTurnoActivoPorCajero: (cajeroId: string) => Promise<void>;
  setTurnoActivo: (turno: TurnoCaja | null) => void;
  clearTurnoActivo: () => void;
  loadCajas: () => Promise<void>;

  // ── Acciones de escritura ──────────────────────────────────────────────────
  abrirTurno: (cajaId: string, cajeroId: string, baseInicial: number) => Promise<{ ok: boolean; error?: string }>;
  cerrarTurno: (turnoId: string, recaudoFisico: { efectivo: number; datafono: number; transferencia: number }, justificacion: string | null) => Promise<{ ok: boolean; error?: string }>;
  registrarMovimiento: (params: { turnoId: string; cajaId: string; tipo: TurnoCaja['estado'] extends string ? any : never; metodoPago: 'EFECTIVO' | 'DATAFONO' | 'TRANSFERENCIA'; monto: number; concepto: string }) => Promise<{ ok: boolean; error?: string }>;
  loadMovimientos: (turnoId: string) => Promise<void>;

  // ── Flujo de Caja & Salidas (M3) ───────────────────────────────────────────
  cargarFlujoCajaTurno: (turnoId?: string, tenantIdOverride?: string) => Promise<FlujoCajaTurnoResumen>;
  registrarCajaOutflow: (input: RegistrarCajaOutflowStoreInput) => Promise<{
    ok: boolean;
    movimiento?: CajaMovimiento;
    resumen?: FlujoCajaTurnoResumen;
    turno?: TurnoCaja | null;
    overdraftWarning?: string;
    error?: string;
  }>;
  anularCajaMovimientoAction: (params: {
    movimientoId: string;
    motivo: string;
    tenantId?: string;
    actorId?: string;
    actorRol?: string | null;
    forceLocalOnly?: boolean;
  }) => Promise<{
    ok: boolean;
    movimiento?: CajaMovimiento;
    resumen?: FlujoCajaTurnoResumen;
    turno?: TurnoCaja | null;
    error?: string;
  }>;
  syncTurnoFromService: (turno?: TurnoCaja | null, tenantIdOverride?: string) => void;

  clearError: () => void;
  isSaldoEnmascarado: (rol?: string) => boolean;
  reset: () => void;
}

export const useCashStore = create<CashState>()(
  zustandConsoleMiddleware((set, get) => {

    // Conectar callbacks del servicio legacy (Inversión de Dependencias)
    if (typeof cashService?.setCallbacks === 'function') {
      cashService.setCallbacks({
        onTurnoActivo: (turno) => {
          const flujo = computeFlujoForTurno(turno);
          set({ turnoActivo: turno, ...flujo });
        },
      });
    }

    return {
      // ── Estado inicial ────────────────────────────────────────────────────
      turnoActivo: null,
      cajas: [],
      movimientos: [],
      cajaMovimientos: [],
      flujoCajaResumen: { ...EMPTY_FLUJO_CAJA_RESUMEN },
      isLoading: false,
      error: null,

      // ── Acciones de lectura (preservadas del store original) ──────────────
      loadTurnoActivo: async (cajaId: string) => {
        set({ isLoading: true, error: null });
        try {
          const turnos = await dataService.getAll<TurnoCaja>('turnos_caja');
          let turno = turnos.find(t => t.cajaId === cajaId && t.estado === 'ABIERTO') || null;
          if (turno) {
            cashService.syncTurnoRemoto?.(turno);
          } else {
            turno = cashService.getTurnoActivo(cajaId) || cashService.getTurnos().find(t => t.estado === 'ABIERTO') || null;
          }
          const flujo = computeFlujoForTurno(turno);
          set({ turnoActivo: turno, ...flujo });
        } catch (e: any) {
          const localTurno = cashService.getTurnoActivo(cajaId) || cashService.getTurnos().find(t => t.estado === 'ABIERTO') || null;
          const flujo = computeFlujoForTurno(localTurno);
          set({
            turnoActivo: localTurno,
            ...flujo,
            error: localTurno ? null : (e.message || 'Error al cargar turno activo'),
          });
        } finally {
          set({ isLoading: false });
        }
      },

      loadTurnoActivoPorCajero: async (cajeroId: string) => {
        set({ isLoading: true, error: null });
        try {
          const turnos = await dataService.getAll<TurnoCaja>('turnos_caja');
          let turno = turnos.find(t => t.cajeroId === cajeroId && t.estado === 'ABIERTO') || null;
          if (turno) {
            cashService.syncTurnoRemoto?.(turno);
          } else {
            turno = cashService.getTurnos().find(t => (t.cajeroId === cajeroId || t.estado === 'ABIERTO') && t.estado === 'ABIERTO') || null;
          }
          const flujo = computeFlujoForTurno(turno);
          set({ turnoActivo: turno, ...flujo });
        } catch (e: any) {
          const localTurno = cashService.getTurnos().find(t => t.cajeroId === cajeroId && t.estado === 'ABIERTO')
            || cashService.getTurnos().find(t => t.estado === 'ABIERTO')
            || null;
          const flujo = computeFlujoForTurno(localTurno);
          set({
            turnoActivo: localTurno,
            ...flujo,
            error: localTurno ? null : (e.message || 'Error al cargar turno del cajero'),
          });
        } finally {
          set({ isLoading: false });
        }
      },

      setTurnoActivo: (turno) => {
        const flujo = computeFlujoForTurno(turno);
        set({ turnoActivo: turno, ...flujo });
      },

      clearTurnoActivo: () => set({
        turnoActivo: null,
        cajaMovimientos: [],
        flujoCajaResumen: { ...EMPTY_FLUJO_CAJA_RESUMEN },
      }),

      clearError: () => set({ error: null }),

      isSaldoEnmascarado: (rol?: string) => {
        const r = (rol || '').toLowerCase();
        return r === 'cajero';
      },

      loadCajas: async () => {
        set({ isLoading: true, error: null });
        try {
          const cajas = await dataService.getAll<Caja>('cajas');
          set({ cajas: cajas.length > 0 ? cajas : cashService.getCajas() });
        } catch (e: any) {
          const localCajas = cashService.getCajas();
          set({ cajas: localCajas, error: localCajas.length > 0 ? null : (e.message || 'Error al cargar cajas') });
        } finally {
          set({ isLoading: false });
        }
      },

      // ── Acciones de escritura ──────────────────────────────────────────────
      abrirTurno: async (cajaId, cajeroId, baseInicial) => {
        set({ isLoading: true, error: null });
        try {
          const resultado = cashService.abrirTurno(cajaId, cajeroId, baseInicial);
          if (resultado.error || !resultado.data) {
            set({ error: resultado.error || 'Error al abrir el turno' });
            return { ok: false, error: resultado.error || 'Error al abrir el turno' };
          }
          if (dataService.mode !== 'local') {
            await dataService.create('turnos_caja', resultado.data).catch(() => {});
          }
          const flujo = computeFlujoForTurno(resultado.data);
          set({
            turnoActivo: resultado.data,
            movimientos: cashService.getMovimientos(resultado.data.id),
            ...flujo,
          });
          return { ok: true };
        } catch (e: any) {
          const msg = e.message || 'Error al abrir el turno';
          set({ error: msg });
          return { ok: false, error: msg };
        } finally {
          set({ isLoading: false });
        }
      },

      cerrarTurno: async (turnoId, recaudoFisico, justificacion) => {
        set({ isLoading: true, error: null });
        try {
          const currentTurno = get().turnoActivo || cashService.getTurnoPorId(turnoId);
          const currentFlujo = get().flujoCajaResumen;
          const hasFlujoMovs = get().cajaMovimientos.length > 0;
          const resultado = cashService.cerrarTurno(
            turnoId,
            { ...recaudoFisico },
            justificacion,
            currentTurno?.createdBy || '',
            hasFlujoMovs ? { efectivoTeoricoEnCaja: currentFlujo.efectivoTeoricoEnCaja, resumenFlujo: currentFlujo } : undefined
          );
          if (resultado.error || !resultado.data) {
            set({ error: resultado.error || 'Error al cerrar el turno' });
            return { ok: false, error: resultado.error || 'Error al cerrar el turno' };
          }
          if (dataService.mode !== 'local') {
            await dataService.update('turnos_caja', turnoId, resultado.data).catch(() => {});
          }
          set({
            turnoActivo: null,
            cajaMovimientos: [],
            flujoCajaResumen: { ...EMPTY_FLUJO_CAJA_RESUMEN },
          });
          return { ok: true };
        } catch (e: any) {
          const msg = e.message || 'Error al cerrar el turno';
          set({ error: msg });
          return { ok: false, error: msg };
        } finally {
          set({ isLoading: false });
        }
      },

      registrarMovimiento: async ({ turnoId, cajaId, tipo, metodoPago, monto, concepto }) => {
        set({ isLoading: true, error: null });
        try {
          const resultado = cashService.registrarMovimiento(
            turnoId, cajaId, tipo, metodoPago, monto, concepto, null,
            get().turnoActivo?.createdBy || ''
          );
          if (resultado.error || !resultado.data) {
            set({ error: resultado.error || 'Error al registrar movimiento' });
            return { ok: false, error: resultado.error || 'Error al registrar movimiento' };
          }
          if (dataService.mode !== 'local') {
            await dataService.create('movimientos_caja', resultado.data).catch(() => {});
            const updatedTurno = cashService.getTurnos().find((t) => t.id === turnoId);
            if (updatedTurno) {
              await dataService.update('turnos_caja', turnoId, updatedTurno).catch(() => {});
            }
          }
          const updatedTurno = cashService.getTurnoPorId(turnoId) || get().turnoActivo;
          const flujo = computeFlujoForTurno(updatedTurno);
          set({
            turnoActivo: updatedTurno,
            movimientos: cashService.getMovimientos(turnoId),
            ...flujo,
          });
          return { ok: true };
        } catch (e: any) {
          const msg = e.message || 'Error al registrar movimiento';
          set({ error: msg });
          return { ok: false, error: msg };
        } finally {
          set({ isLoading: false });
        }
      },

      loadMovimientos: async (turnoId: string) => {
        set({ isLoading: true, error: null });
        try {
          const localMovs = cashService.getMovimientos(turnoId);
          if (dataService.mode !== 'local') {
            try {
              const remoteAll = await dataService.getAll<MovimientoCaja>('movimientos_caja');
              const remoteForTurno = remoteAll.filter((m) => m.turnoId === turnoId);
              if (remoteForTurno.length > 0) {
                const map = new Map<string, MovimientoCaja>();
                for (const m of localMovs) map.set(m.id, m);
                for (const m of remoteForTurno) map.set(m.id, m);
                set({ movimientos: Array.from(map.values()) });
                return;
              }
            } catch {
              // Fallback silencioso a caché local
            }
          }
          set({ movimientos: localMovs });
        } catch (e: any) {
          set({ error: e.message || 'Error al cargar movimientos' });
        } finally {
          set({ isLoading: false });
        }
      },

      // ── Flujo de Caja & Salidas (M3) ───────────────────────────────────────
      syncTurnoFromService: (turno, tenantIdOverride) => {
        if (turno === undefined) {
          const current = get().turnoActivo;
          const refreshed =
            (current ? cashService.getTurnoPorId(current.id) : null) ||
            cashService.getTurnoActivoGlobal();
          const flujo = computeFlujoForTurno(refreshed, tenantIdOverride);
          set({
            turnoActivo: refreshed,
            movimientos: refreshed ? cashService.getMovimientos(refreshed.id) : [],
            ...flujo,
          });
          return;
        }

        if (turno) {
          cashService.syncTurnoRemoto?.(turno);
          const flujo = computeFlujoForTurno(turno, tenantIdOverride);
          set({
            turnoActivo: turno,
            movimientos: cashService.getMovimientos(turno.id),
            ...flujo,
          });
        } else {
          set({
            turnoActivo: null,
            movimientos: [],
            cajaMovimientos: [],
            flujoCajaResumen: { ...EMPTY_FLUJO_CAJA_RESUMEN },
          });
        }
      },

      cargarFlujoCajaTurno: async (turnoId, tenantIdOverride) => {
        const ctx = resolveSessionContext(tenantIdOverride);
        const prevTenant =
          typeof cashService?.getExplicitTenantId === 'function'
            ? cashService.getExplicitTenantId()
            : null;
        cashService.setTenantId(ctx.tenantId);

        try {
          const targetTurno =
            (turnoId ? cashService.getTurnoPorId(turnoId) : null) ||
            get().turnoActivo ||
            cashService.getTurnoActivoGlobal();

          if (!targetTurno) {
            const empty = { ...EMPTY_FLUJO_CAJA_RESUMEN };
            set({ cajaMovimientos: [], flujoCajaResumen: empty });
            return empty;
          }

          const movs = await fetchCajaMovimientosTurnoRemoto(ctx.tenantId, targetTurno.id);
          const resumen = calcularFlujoCajaTurno(targetTurno.baseInicial ?? 0, movs);
          set({
            turnoActivo: targetTurno,
            cajaMovimientos: movs,
            flujoCajaResumen: resumen,
          });
          return resumen;
        } finally {
          cashService.setTenantId(prevTenant);
        }
      },

      registrarCajaOutflow: async (input) => {
        set({ error: null });
        const ctx = resolveSessionContext(input.tenantId);
        const prevTenant =
          typeof cashService?.getExplicitTenantId === 'function'
            ? cashService.getExplicitTenantId()
            : null;
        cashService.setTenantId(ctx.tenantId);

        try {
          const targetSessionId =
            input.sesionCajaId ||
            input.turnoId ||
            get().turnoActivo?.id ||
            cashService.getTurnoActivoGlobal()?.id ||
            '';

          const result = await cashFlowService.registrarCajaMovimiento({
            tenantId: ctx.tenantId,
            sesionCajaId: targetSessionId,
            naturaleza: 'EGRESO',
            tipoMovimiento: input.tipoMovimiento,
            medioPago: input.medioPago ?? 'EFECTIVO',
            monto: Number(input.monto),
            categoriaGasto: input.categoriaGasto,
            terceroNombre: input.terceroNombre,
            concepto: input.concepto,
            soporteUrl: input.soporteUrl,
            usuarioRegistroId: input.usuarioRegistroId || ctx.actorId,
            usuarioRegistroNombre: input.usuarioRegistroNombre || ctx.actorNombre,
            referenciaId: input.referenciaId,
            tenantRubro: input.tenantRubro ?? ctx.tenantRubro,
            blockCashOverdraftOverride: input.blockCashOverdraftOverride,
            forceLocalOnly: input.forceLocalOnly,
          });

          if (!result.ok) {
            set({ error: result.error || 'No se pudo registrar la salida de caja' });
            return result;
          }

          const updatedTurno = result.turno || (targetSessionId ? cashService.getTurnoPorId(targetSessionId) : get().turnoActivo);
          const updatedMovs = updatedTurno
            ? getCajaMovimientosTurno(ctx.tenantId, updatedTurno.id)
            : get().cajaMovimientos;
          const updatedResumen =
            result.resumen ||
            calcularFlujoCajaTurno(updatedTurno?.baseInicial ?? 0, updatedMovs);

          set({
            turnoActivo: updatedTurno || null,
            movimientos: updatedTurno ? cashService.getMovimientos(updatedTurno.id) : get().movimientos,
            cajaMovimientos: updatedMovs,
            flujoCajaResumen: updatedResumen,
            error: null,
          });

          return {
            ...result,
            turno: updatedTurno,
            resumen: updatedResumen,
          };
        } finally {
          cashService.setTenantId(prevTenant);
        }
      },

      anularCajaMovimientoAction: async (params) => {
        set({ error: null });
        const ctx = resolveSessionContext(params.tenantId);
        const prevTenant =
          typeof cashService?.getExplicitTenantId === 'function'
            ? cashService.getExplicitTenantId()
            : null;
        cashService.setTenantId(ctx.tenantId);

        try {
          const result = await cashFlowService.anularCajaMovimiento({
            tenantId: ctx.tenantId,
            movimientoId: params.movimientoId,
            actorId: params.actorId || ctx.actorId,
            actorRol: params.actorRol ?? ctx.actorRol,
            motivo: params.motivo,
            forceLocalOnly: params.forceLocalOnly,
          });

          if (!result.ok) {
            set({ error: result.error || 'No se pudo anular el movimiento de caja' });
            return result;
          }

          const currentTurno =
            result.turno ||
            get().turnoActivo ||
            cashService.getTurnoActivoGlobal();

          const updatedMovs = currentTurno
            ? getCajaMovimientosTurno(ctx.tenantId, currentTurno.id)
            : [];
          const updatedResumen =
            result.resumen ||
            calcularFlujoCajaTurno(currentTurno?.baseInicial ?? 0, updatedMovs);

          set({
            turnoActivo: currentTurno || null,
            cajaMovimientos: updatedMovs,
            flujoCajaResumen: updatedResumen,
            error: null,
          });

          return {
            ...result,
            turno: currentTurno,
            resumen: updatedResumen,
          };
        } finally {
          cashService.setTenantId(prevTenant);
        }
      },

      reset: () => set({
        turnoActivo: null,
        cajas: [],
        movimientos: [],
        cajaMovimientos: [],
        flujoCajaResumen: { ...EMPTY_FLUJO_CAJA_RESUMEN },
        isLoading: false,
        error: null,
      }),
    };
  })
);
