import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  Banknote,
  ExternalLink,
  FileText,
  Filter,
  Landmark,
  Receipt,
  Smartphone,
  CreditCard,
  TrendingUp,
  User,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CajaMovimiento,
  FlujoCajaTurnoResumen,
  MedioPagoCajaMovimiento,
  NaturalezaMovimientoCaja,
  TurnoCaja,
} from '../../../types/cash.types';
import { TIPO_SALIDA_CAJA_LABELS } from '../../../schemas/cashOutflow.schema';
import {
  calcularFlujoCajaTurno,
  EMPTY_FLUJO_CAJA_RESUMEN,
  getPersistedCajaMovimientoIds,
  isAdminRole,
} from '../../../services/cashFlowService';
import { cashService } from '../../../services/cashService';
import { useCashStore } from '../../../store/useCashStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { useAppStore } from '../../../store/useAppStore';
import { formatCOP, formatEgresoCOP, formatIngresoCOP } from '../../../utils/formatters';

export type FiltroNaturaleza = 'TODOS' | NaturalezaMovimientoCaja;
export type FiltroMedioPago = 'TODOS' | MedioPagoCajaMovimiento;

export interface CashFlowPanelProps {
  turnoActivo?: TurnoCaja | null;
  movimientos?: CajaMovimiento[];
  resumen?: FlujoCajaTurnoResumen;
  tenantId?: string;
  userRole?: string;
  ocultarTeorico?: boolean;
  includeLegacyInLedger?: boolean;
  onOpenRegistrarSalida?: () => void;
  onAnularMovimiento?: (movimientoId: string, motivo: string) => Promise<{ ok: boolean; error?: string }>;
}

const TIPO_MOVIMIENTO_LABELS: Record<string, string> = {
  INGRESO_BASE: 'Base Inicial',
  INGRESO_VENTA: 'Venta POS',
  INGRESO_ABONO: 'Abono Cartera',
  INGRESO_OTRO: 'Otro Ingreso',
  ...TIPO_SALIDA_CAJA_LABELS,
};

function getMedioPagoBadge(medio: MedioPagoCajaMovimiento) {
  switch (medio) {
    case 'EFECTIVO':
      return {
        label: 'EFECTIVO',
        classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        Icon: Banknote,
      };
    case 'TRANSFERENCIA':
      return {
        label: 'TRANSFERENCIA',
        classes: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
        Icon: Landmark,
      };
    case 'BILLETERA_DIGITAL':
      return {
        label: 'BILLETERA DIGITAL',
        classes: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
        Icon: Smartphone,
      };
    case 'DATAFONO':
    default:
      return {
        label: 'DATÁFONO',
        classes: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
        Icon: CreditCard,
      };
  }
}

export const CashFlowPanel: React.FC<CashFlowPanelProps> = ({
  turnoActivo: propTurnoActivo,
  movimientos: propMovimientos,
  resumen: propResumen,
  tenantId: propTenantId,
  userRole: propUserRole,
  ocultarTeorico = false,
  includeLegacyInLedger = true,
  onOpenRegistrarSalida,
  onAnularMovimiento,
}) => {
  const rawStoreTurno = useCashStore((s) => s?.turnoActivo);
  const storeTurno: TurnoCaja | null =
    rawStoreTurno && typeof rawStoreTurno === 'object' && 'id' in rawStoreTurno
      ? (rawStoreTurno as TurnoCaja)
      : null;

  const rawStoreCajaMovimientos = useCashStore((s) => s?.cajaMovimientos);
  const storeCajaMovimientos: CajaMovimiento[] = Array.isArray(rawStoreCajaMovimientos)
    ? rawStoreCajaMovimientos
    : [];

  const rawStoreResumen = useCashStore((s) => s?.flujoCajaResumen);
  const storeResumen: FlujoCajaTurnoResumen =
    rawStoreResumen &&
    typeof rawStoreResumen === 'object' &&
    typeof (rawStoreResumen as FlujoCajaTurnoResumen).efectivoTeoricoEnCaja === 'number'
      ? (rawStoreResumen as FlujoCajaTurnoResumen)
      : EMPTY_FLUJO_CAJA_RESUMEN;

  const rawCargarFlujoCajaTurno = useCashStore((s) => s?.cargarFlujoCajaTurno);
  const cargarFlujoCajaTurno =
    typeof rawCargarFlujoCajaTurno === 'function' ? rawCargarFlujoCajaTurno : undefined;

  const rawAnularCajaMovimientoAction = useCashStore((s) => s?.anularCajaMovimientoAction);
  const anularCajaMovimientoAction =
    typeof rawAnularCajaMovimientoAction === 'function' ? rawAnularCajaMovimientoAction : undefined;

  const rawActiveTenant = useAuthStore((s) => s?.activeTenant);
  const activeTenant =
    rawActiveTenant && typeof rawActiveTenant === 'object' && 'id' in rawActiveTenant
      ? rawActiveTenant
      : null;

  const rawCurrentUser = useAuthStore((s) => s?.currentUser);
  const currentUser =
    rawCurrentUser && typeof rawCurrentUser === 'object' && ('id' in rawCurrentUser || 'rol' in rawCurrentUser)
      ? rawCurrentUser
      : null;

  const rawAppUserRole = useAppStore((s) => s?.userRole);
  const appUserRole = typeof rawAppUserRole === 'string' ? rawAppUserRole : undefined;

  const resolvedTurno = propTurnoActivo !== undefined ? propTurnoActivo : storeTurno;
  const resolvedTenantId = propTenantId || activeTenant?.id || 'tenant-01';

  const effectiveRole = propUserRole ?? appUserRole ?? currentUser?.rol ?? '';
  const isAdmin = useMemo(() => isAdminRole(effectiveRole), [effectiveRole]);

  // Cargar flujo de caja cuando cambia el turno activo y no se pasan movimientos por prop
  useEffect(() => {
    if (propMovimientos !== undefined) return;
    if (resolvedTurno?.id && typeof cargarFlujoCajaTurno === 'function') {
      void cargarFlujoCajaTurno(resolvedTurno.id, resolvedTenantId);
    }
  }, [resolvedTurno?.id, resolvedTenantId, propMovimientos, cargarFlujoCajaTurno]);

  const movimientos = Array.isArray(propMovimientos) ? propMovimientos : storeCajaMovimientos;

  const resumen = useMemo<FlujoCajaTurnoResumen>(() => {
    if (propResumen) return propResumen;
    if (propMovimientos !== undefined || resolvedTurno) {
      return calcularFlujoCajaTurno(resolvedTurno?.baseInicial ?? 0, movimientos);
    }
    return storeResumen;
  }, [propResumen, propMovimientos, resolvedTurno, movimientos, storeResumen]);

  const [filtroNaturaleza, setFiltroNaturaleza] = useState<FiltroNaturaleza>('TODOS');
  const [filtroMedioPago, setFiltroMedioPago] = useState<FiltroMedioPago>('TODOS');

  // Estado del diálogo de anulación controlada
  const [anularTarget, setAnularTarget] = useState<CajaMovimiento | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState<string>('');
  const [anularError, setAnularError] = useState<string | null>(null);
  const [isAnulando, setIsAnulando] = useState<boolean>(false);

  const movimientosFiltrados = useMemo(() => {
    const legacyIds = !includeLegacyInLedger
      ? new Set(
          (typeof cashService?.getMovimientos === 'function'
            ? cashService.getMovimientos(resolvedTurno?.id)
            : []
          )
            .map((m) => m.id)
            .filter(Boolean)
        )
      : null;
    const persistedIds = !includeLegacyInLedger
      ? getPersistedCajaMovimientoIds(resolvedTenantId)
      : null;

    return [...movimientos]
      .filter((m) => {
        if (!includeLegacyInLedger) {
          if (m.id.startsWith('legacy-')) return false;
          if (legacyIds && persistedIds && legacyIds.has(m.id) && !persistedIds.has(m.id)) {
            return false;
          }
        }
        if (filtroNaturaleza !== 'TODOS' && m.naturaleza !== filtroNaturaleza) return false;
        if (filtroMedioPago !== 'TODOS' && m.medioPago !== filtroMedioPago) return false;
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [movimientos, filtroNaturaleza, filtroMedioPago, includeLegacyInLedger, resolvedTurno?.id, resolvedTenantId]);

  const handleOpenAnular = (mov: CajaMovimiento) => {
    setAnularTarget(mov);
    setMotivoAnulacion('');
    setAnularError(null);
  };

  const handleCloseAnular = () => {
    setAnularTarget(null);
    setMotivoAnulacion('');
    setAnularError(null);
  };

  const handleConfirmAnular = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anularTarget) return;

    const cleanMotivo = motivoAnulacion.trim();
    if (cleanMotivo.length < 3) {
      setAnularError('Debe indicar un motivo de anulación de al menos 3 caracteres.');
      return;
    }

    setIsAnulando(true);
    setAnularError(null);
    try {
      const res = onAnularMovimiento
        ? await onAnularMovimiento(anularTarget.id, cleanMotivo)
        : typeof anularCajaMovimientoAction === 'function'
        ? await anularCajaMovimientoAction({
            movimientoId: anularTarget.id,
            motivo: cleanMotivo,
            tenantId: resolvedTenantId,
            actorId: currentUser?.id || 'sistema',
            actorRol: effectiveRole,
          })
        : { ok: false, error: 'Servicio de anulación no disponible' };

      if (!res.ok) {
        setAnularError(res.error || 'No se pudo anular el movimiento');
        return;
      }
      handleCloseAnular();
    } catch (err: any) {
      setAnularError(err?.message || 'Error al anular el movimiento');
    } finally {
      setIsAnulando(false);
    }
  };

  return (
    <section
      data-testid="cash-flow-panel"
      className="space-y-5 text-slate-100"
      aria-label="Panel de Flujo de Caja del Turno"
    >
      {/* 4 KPIs Superiores + Flujo Neto del Turno */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        <div className="bg-slate-900/70 backdrop-blur-xl border border-white/10 rounded-2xl p-4 shadow-lg">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">
            <span>Base Inicial</span>
            <Wallet className="w-4 h-4 text-sky-400" />
          </div>
          <p
            data-testid="kpi-base-inicial"
            className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white"
          >
            {ocultarTeorico ? '$ ••••••' : formatCOP(resumen.baseInicial)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Fondo de apertura de gaveta</p>
        </div>

        <div className="bg-slate-900/70 backdrop-blur-xl border border-emerald-500/20 rounded-2xl p-4 shadow-lg">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-300 uppercase tracking-wider mb-1.5">
            <span>Total Ingresos</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-400" />
          </div>
          <p
            data-testid="kpi-total-ingresos"
            className="text-xl sm:text-2xl font-black font-mono tabular-nums text-emerald-400"
          >
            {ocultarTeorico ? '$ ••••••' : formatIngresoCOP(resumen.totalIngresos)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Efectivo: {ocultarTeorico ? '••••' : formatCOP(resumen.ingresosEfectivo)}
          </p>
        </div>

        <div className="bg-slate-900/70 backdrop-blur-xl border border-rose-500/20 rounded-2xl p-4 shadow-lg">
          <div className="flex items-center justify-between text-xs font-bold text-rose-300 uppercase tracking-wider mb-1.5">
            <span>Total Gastos y Salidas</span>
            <ArrowDownRight className="w-4 h-4 text-rose-400" />
          </div>
          <p
            data-testid="kpi-total-egresos"
            className="text-xl sm:text-2xl font-black font-mono tabular-nums text-rose-400"
          >
            {ocultarTeorico ? '$ ••••••' : formatCOP(resumen.totalGastosYSalidas)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Efectivo: {ocultarTeorico ? '••••' : formatCOP(resumen.egresosEfectivo)} · Digital:{' '}
            {ocultarTeorico ? '••••' : formatCOP(resumen.egresosNoEfectivo)}
          </p>
        </div>

        <div className="bg-slate-900/70 backdrop-blur-xl border border-cyan-500/30 rounded-2xl p-4 shadow-lg">
          <div className="flex items-center justify-between text-xs font-bold text-cyan-300 uppercase tracking-wider mb-1.5">
            <span>Efectivo Teórico en Caja</span>
            <Banknote className="w-4 h-4 text-cyan-400" />
          </div>
          <p
            data-testid="kpi-efectivo-teorico"
            className="text-xl sm:text-2xl font-black font-mono tabular-nums text-cyan-300"
          >
            {ocultarTeorico ? '$ ••••••' : formatCOP(resumen.efectivoTeoricoEnCaja)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Base + Ing. Efectivo − Egr. Efectivo</p>
        </div>

        <div className="bg-slate-900/70 backdrop-blur-xl border border-indigo-500/25 rounded-2xl p-4 shadow-lg">
          <div className="flex items-center justify-between text-xs font-bold text-indigo-300 uppercase tracking-wider mb-1.5">
            <span>Flujo Neto del Turno</span>
            <TrendingUp className="w-4 h-4 text-indigo-400" />
          </div>
          <p
            data-testid="kpi-flujo-neto"
            className={`text-xl sm:text-2xl font-black font-mono tabular-nums ${
              resumen.flujoNetoTurno >= 0 ? 'text-indigo-300' : 'text-amber-400'
            }`}
          >
            {ocultarTeorico ? '$ ••••••' : formatCOP(resumen.flujoNetoTurno)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Total Ingresos − Total Salidas</p>
        </div>
      </div>

      {/* Toolbar de Filtros + Acción rápida */}
      <div className="bg-slate-900/70 backdrop-blur-xl border border-white/10 rounded-2xl p-4 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-300 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight truncate">
                Libro Cronológico de Flujo de Caja
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {movimientosFiltrados.length} movimiento(s) ·{' '}
                {resolvedTurno ? `Turno ${resolvedTurno.id.slice(0, 8).toUpperCase()}` : 'Sin turno activo'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <label htmlFor="cashflow-filter-naturaleza" className="sr-only">
                Filtrar por naturaleza
              </label>
              <select
                id="cashflow-filter-naturaleza"
                data-testid="filter-naturaleza"
                aria-label="Filtrar por naturaleza"
                value={filtroNaturaleza}
                onChange={(e) => setFiltroNaturaleza(e.target.value as FiltroNaturaleza)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-950/90 border border-white/15 text-xs font-bold text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="TODOS">Naturaleza: Todos</option>
                <option value="INGRESO">Ingresos (+)</option>
                <option value="EGRESO">Gastos y Salidas (-)</option>
              </select>
            </div>

            <div>
              <label htmlFor="cashflow-filter-medio" className="sr-only">
                Filtrar por medio de pago
              </label>
              <select
                id="cashflow-filter-medio"
                data-testid="filter-medio-pago"
                aria-label="Filtrar por medio de pago"
                value={filtroMedioPago}
                onChange={(e) => setFiltroMedioPago(e.target.value as FiltroMedioPago)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-950/90 border border-white/15 text-xs font-bold text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="TODOS">Medio: Todos</option>
                <option value="EFECTIVO">Efectivo</option>
                <option value="TRANSFERENCIA">Transferencia</option>
                <option value="BILLETERA_DIGITAL">Billetera Digital</option>
                <option value="DATAFONO">Datáfono</option>
              </select>
            </div>

            {onOpenRegistrarSalida && (
              <button
                type="button"
                onClick={onOpenRegistrarSalida}
                disabled={!resolvedTurno || !['ABIERTO', 'ABIERTA', 'OPEN'].includes(String(resolvedTurno.estado).toUpperCase())}
                title={
                  !resolvedTurno
                    ? 'Abre un turno de caja para registrar movimientos'
                    : 'Registrar nuevo gasto o salida de dinero'
                }
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
              >
                - Registrar Gasto / Salida
              </button>
            )}
          </div>
        </div>

        {/* Ledger */}
        {movimientosFiltrados.length === 0 ? (
          <div
            data-testid="cashflow-empty-state"
            className="py-12 text-center text-slate-400 text-sm"
          >
            No hay movimientos registrados para los filtros seleccionados.
          </div>
        ) : (
          <div className="divide-y divide-white/10 mt-2">
            {movimientosFiltrados.map((mov) => {
              const isIngreso = mov.naturaleza === 'INGRESO';
              const isAnulado = mov.estado === 'ANULADO';
              const badge = getMedioPagoBadge(mov.medioPago);
              const MedioIcon = badge.Icon;
              const signedAmount = isIngreso
                ? formatIngresoCOP(mov.monto)
                : formatEgresoCOP(mov.monto);
              const tipoLabel = TIPO_MOVIMIENTO_LABELS[mov.tipoMovimiento] || mov.tipoMovimiento;
              const hasExternalSupportUrl = Boolean(
                mov.soporteUrl && /^https?:\/\//i.test(mov.soporteUrl)
              );

              return (
                <div
                  key={mov.id}
                  data-testid={`cashflow-row-${mov.id}`}
                  className={`py-3.5 px-2 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition ${
                    isAnulado ? 'opacity-65 bg-slate-950/30 rounded-xl px-3 my-1' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold border ${
                          isIngreso
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        }`}
                      >
                        {tipoLabel}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${badge.classes}`}
                      >
                        <MedioIcon className="w-3 h-3" />
                        {badge.label}
                      </span>

                      <span
                        data-testid={`mov-estado-${mov.id}`}
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black border ${
                          isAnulado
                            ? 'bg-rose-950/80 text-rose-300 border-rose-500/40'
                            : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {mov.estado}
                      </span>

                      <span className="text-[11px] font-mono text-slate-400">
                        {new Date(mov.createdAt).toLocaleString('es-CO', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <p
                      className={`text-sm font-semibold text-white break-words ${
                        isAnulado ? 'line-through text-slate-400' : ''
                      }`}
                    >
                      {mov.concepto}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                      {mov.categoriaGasto && (
                        <span className="text-slate-300 font-medium">
                          NIIF: {mov.categoriaGasto}
                        </span>
                      )}
                      {mov.terceroNombre && (
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          {mov.terceroNombre}
                        </span>
                      )}
                      {mov.soporteUrl && (
                        hasExternalSupportUrl ? (
                          <a
                            href={mov.soporteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Ver soporte</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 border border-white/10 text-slate-200 font-mono text-[11px]">
                            <FileText className="w-3 h-3 text-cyan-400" />
                            Soporte: {mov.soporteUrl}
                          </span>
                        )
                      )}
                      {isAnulado && mov.motivoAnulacion && (
                        <span className="text-rose-300 font-semibold">
                          Motivo anulación: {mov.motivoAnulacion}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
                    <span
                      data-testid={`mov-monto-${mov.id}`}
                      className={`text-base sm:text-lg font-black font-mono tabular-nums ${
                        isAnulado
                          ? 'line-through text-slate-500'
                          : isIngreso
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {signedAmount}
                    </span>

                    {isAdmin && mov.estado === 'ACTIVO' && (
                      <button
                        type="button"
                        data-testid={`btn-anular-mov-${mov.id}`}
                        onClick={() => handleOpenAnular(mov)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Anular</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal inline de confirmación de anulación (ADMIN + motivo obligatorio) */}
      {anularTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="anular-mov-title"
          data-testid="anular-movimiento-dialog"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white text-slate-900 border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <h4 id="anular-mov-title" className="text-base font-extrabold text-slate-900">
                  Anular Movimiento de Caja
                </h4>
              </div>
              <button
                type="button"
                onClick={handleCloseAnular}
                aria-label="Cerrar diálogo de anulación"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmAnular} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                El movimiento <strong>{anularTarget.concepto}</strong> por{' '}
                <strong className="font-mono">{formatCOP(anularTarget.monto)}</strong> pasará a estado{' '}
                <strong>ANULADO</strong> (sin borrado físico) y se recalcularán los saldos del turno.
              </p>

              <div>
                <label
                  htmlFor="input-motivo-anulacion"
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                >
                  Motivo de anulación *
                </label>
                <textarea
                  id="input-motivo-anulacion"
                  data-testid="input-motivo-anulacion"
                  rows={2}
                  placeholder="Ej. Registro duplicado o monto errado"
                  value={motivoAnulacion}
                  onChange={(e) => {
                    setMotivoAnulacion(e.target.value);
                    if (anularError) setAnularError(null);
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                {anularError && (
                  <p role="alert" data-testid="anular-error-msg" className="text-xs font-semibold text-rose-600 mt-1">
                    {anularError}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleCloseAnular}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="btn-confirmar-anulacion"
                  disabled={isAnulando}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 cursor-pointer"
                >
                  {isAnulando ? 'Anulando...' : 'Confirmar Anulación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default CashFlowPanel;
