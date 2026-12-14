import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  FileText,
  Landmark,
  Loader2,
  Receipt,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import {
  cashOutflowZodSchema,
  MEDIO_PAGO_SALIDA_OPTIONS,
  NIIF_OUTFLOW_CATEGORIES,
  TIPO_SALIDA_CAJA_LABELS,
} from '../../../schemas/cashOutflow.schema';
import type {
  CajaMovimiento,
  MedioPagoCajaMovimiento,
  TipoSalidaCaja,
  TurnoCaja,
} from '../../../types/cash.types';
import { getTenantConfig } from '../../../config/tenantConfig';
import { useAuthStore } from '../../../store/useAuthStore';
import { useCashStore } from '../../../store/useCashStore';
import { formatCOP } from '../../../utils/formatters';

export interface RegisterCashOutflowModalProps {
  isOpen?: boolean;
  onClose: () => void;
  onSuccess?: (movimiento: CajaMovimiento) => void;
  turnoActivo?: TurnoCaja | null;
  tenantId?: string;
  tenantRubro?: string;
  usuarioId?: string;
  usuarioNombre?: string;
  efectivoTeoricoActual?: number;
  blockCashOverdraft?: boolean;
}

type FieldErrorMap = Partial<
  Record<
    'tipoMovimiento' | 'monto' | 'medioPago' | 'categoriaGasto' | 'terceroNombre' | 'concepto' | 'soporteUrl',
    string
  >
>;

export const RegisterCashOutflowModal: React.FC<RegisterCashOutflowModalProps> = ({
  isOpen = true,
  onClose,
  onSuccess,
  turnoActivo: propTurnoActivo,
  tenantId: propTenantId,
  tenantRubro: propTenantRubro,
  usuarioId: propUsuarioId,
  usuarioNombre: propUsuarioNombre,
  efectivoTeoricoActual: propEfectivoTeorico,
  blockCashOverdraft: propBlockCashOverdraft,
}) => {
  const storeTurno = useCashStore((s) => s.turnoActivo);
  const storeResumen = useCashStore((s) => s.flujoCajaResumen);
  const storeCajaMovimientos = useCashStore((s) => s.cajaMovimientos);
  const registrarCajaOutflow = useCashStore((s) => s.registrarCajaOutflow);

  const activeTenant = useAuthStore((s) => s.activeTenant);
  const currentUser = useAuthStore((s) => s.currentUser);

  const resolvedTurno = propTurnoActivo !== undefined ? propTurnoActivo : storeTurno;
  const resolvedTenantId = propTenantId || activeTenant?.id || 'tenant-01';
  const resolvedTenantRubro = propTenantRubro || (activeTenant as any)?.rubro;

  const tenantConfig = useMemo(
    () => getTenantConfig(resolvedTenantId, resolvedTenantRubro),
    [resolvedTenantId, resolvedTenantRubro]
  );

  const isOverdraftBlockedByTenant = propBlockCashOverdraft ?? Boolean(tenantConfig.blockCashOverdraft);

  const efectivoTeorico = useMemo(() => {
    if (typeof propEfectivoTeorico === 'number' && Number.isFinite(propEfectivoTeorico)) {
      return propEfectivoTeorico;
    }
    if (storeCajaMovimientos.length > 0 || storeResumen.baseInicial > 0) {
      return storeResumen.efectivoTeoricoEnCaja;
    }
    return resolvedTurno?.totalEfectivo ?? 0;
  }, [propEfectivoTeorico, storeCajaMovimientos.length, storeResumen, resolvedTurno]);

  const [tipoMovimiento, setTipoMovimiento] = useState<TipoSalidaCaja>('GASTO_OPERATIVO');
  const [montoRaw, setMontoRaw] = useState<string>('');
  const [medioPago, setMedioPago] = useState<'EFECTIVO' | 'TRANSFERENCIA' | 'BILLETERA_DIGITAL'>('EFECTIVO');
  const [categoriaGasto, setCategoriaGasto] = useState<string>('');
  const [terceroNombre, setTerceroNombre] = useState<string>('');
  const [concepto, setConcepto] = useState<string>('');
  const [soporteUrl, setSoporteUrl] = useState<string>('');

  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const numericMonto = Number(montoRaw);
  const isCashOverdraft =
    medioPago === 'EFECTIVO' &&
    Number.isFinite(numericMonto) &&
    numericMonto > 0 &&
    numericMonto > efectivoTeorico;

  const isTurnoAbierto =
    Boolean(resolvedTurno) &&
    ['ABIERTO', 'ABIERTA', 'OPEN'].includes(String(resolvedTurno?.estado || '').toUpperCase());

  const clearFieldError = (field: keyof FieldErrorMap) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!isTurnoAbierto || !resolvedTurno) {
      setSubmitError('Abre un turno de caja para registrar movimientos');
      return;
    }

    const parsed = cashOutflowZodSchema.safeParse({
      tipoMovimiento,
      monto: montoRaw.trim() === '' ? NaN : numericMonto,
      medioPago,
      categoriaGasto,
      terceroNombre: terceroNombre.trim() || undefined,
      concepto,
      soporteUrl: soporteUrl.trim() || undefined,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrorMap = {};
      for (const issue of parsed.error.issues) {
        const pathKey = issue.path[0] as keyof FieldErrorMap;
        if (pathKey && !nextErrors[pathKey]) {
          nextErrors[pathKey] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (isCashOverdraft && isOverdraftBlockedByTenant) {
      setSubmitError(
        `El monto supera el efectivo teórico en caja (${formatCOP(efectivoTeorico)}). Este tenant bloquea el sobregiro en efectivo.`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await registrarCajaOutflow({
        tipoMovimiento: parsed.data.tipoMovimiento,
        monto: parsed.data.monto,
        medioPago: parsed.data.medioPago as MedioPagoCajaMovimiento,
        categoriaGasto: parsed.data.categoriaGasto,
        terceroNombre: parsed.data.terceroNombre,
        concepto: parsed.data.concepto,
        soporteUrl: parsed.data.soporteUrl,
        tenantId: resolvedTenantId,
        tenantRubro: resolvedTenantRubro,
        turnoId: resolvedTurno.id,
        sesionCajaId: resolvedTurno.id,
        usuarioRegistroId: propUsuarioId || currentUser?.id || 'usr-caja',
        usuarioRegistroNombre: propUsuarioNombre || currentUser?.nombre || 'Cajero',
        blockCashOverdraftOverride: isOverdraftBlockedByTenant,
      });

      if (!res.ok || !res.movimiento) {
        setSubmitError(res.error || 'No se pudo registrar la salida de dinero');
        return;
      }

      onSuccess?.(res.movimiento);
      onClose();
    } catch (err: any) {
      setSubmitError(err?.message || 'Error inesperado al registrar la salida de dinero');
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalNode = (
    <div
      data-testid="register-cash-outflow-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-outflow-title"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden text-slate-900 my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-amber-50/90 border-b border-amber-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="register-outflow-title"
                className="text-lg font-extrabold text-slate-900 tracking-tight truncate"
              >
                Registrar Gasto / Salida de Caja
              </h2>
              <p className="text-xs text-slate-600 truncate">
                Efectivo teórico actual:{' '}
                <strong className="font-mono text-slate-900">{formatCOP(efectivoTeorico)}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-900 border border-slate-200 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
          {!isTurnoAbierto && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>Abre un turno de caja para registrar movimientos.</span>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              data-testid="outflow-submit-error"
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Row 1: Tipo de salida + Monto */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="outflow-tipo-movimiento"
                className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Tipo de Salida *
              </label>
              <select
                id="outflow-tipo-movimiento"
                data-testid="outflow-tipo-movimiento"
                value={tipoMovimiento}
                onChange={(e) => {
                  setTipoMovimiento(e.target.value as TipoSalidaCaja);
                  clearFieldError('tipoMovimiento');
                }}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
              >
                {(Object.keys(TIPO_SALIDA_CAJA_LABELS) as TipoSalidaCaja[]).map((key) => (
                  <option key={key} value={key}>
                    {TIPO_SALIDA_CAJA_LABELS[key]}
                  </option>
                ))}
              </select>
              {fieldErrors.tipoMovimiento && (
                <p data-testid="error-tipoMovimiento" className="text-xs text-rose-600 font-semibold mt-1">
                  {fieldErrors.tipoMovimiento}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="outflow-monto"
                className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Monto (COP) *
              </label>
              <input
                id="outflow-monto"
                data-testid="outflow-monto"
                type="number"
                min="1"
                step="any"
                inputMode="numeric"
                placeholder="Ej. 25000"
                value={montoRaw}
                onChange={(e) => {
                  setMontoRaw(e.target.value);
                  clearFieldError('monto');
                }}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
              />
              {fieldErrors.monto && (
                <p data-testid="error-monto" className="text-xs text-rose-600 font-semibold mt-1">
                  {fieldErrors.monto}
                </p>
              )}
            </div>
          </div>

          {/* Row 2: Medio / Origen + Categoría NIIF */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="outflow-medio-pago"
                className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Medio / Origen del Dinero *
              </label>
              <select
                id="outflow-medio-pago"
                data-testid="outflow-medio-pago"
                value={medioPago}
                onChange={(e) => {
                  setMedioPago(e.target.value as 'EFECTIVO' | 'TRANSFERENCIA' | 'BILLETERA_DIGITAL');
                  clearFieldError('medioPago');
                }}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
              >
                {MEDIO_PAGO_SALIDA_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
                {medioPago === 'EFECTIVO' ? (
                  <>
                    <Banknote className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Descuenta del cajón físico y del arqueo de cierre.</span>
                  </>
                ) : medioPago === 'TRANSFERENCIA' ? (
                  <>
                    <Landmark className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Afecta el flujo neto total, sin alterar el cajón físico.</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                    <span>Afecta el flujo neto total, sin alterar el cajón físico.</span>
                  </>
                )}
              </p>
              {fieldErrors.medioPago && (
                <p data-testid="error-medioPago" className="text-xs text-rose-600 font-semibold mt-1">
                  {fieldErrors.medioPago}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="outflow-categoria-gasto"
                className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Categoría Contable NIIF *
              </label>
              <select
                id="outflow-categoria-gasto"
                data-testid="outflow-categoria-gasto"
                value={categoriaGasto}
                onChange={(e) => {
                  setCategoriaGasto(e.target.value);
                  clearFieldError('categoriaGasto');
                }}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
              >
                <option value="">Seleccionar categoría NIIF...</option>
                {NIIF_OUTFLOW_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {fieldErrors.categoriaGasto && (
                <p data-testid="error-categoriaGasto" className="text-xs text-rose-600 font-semibold mt-1">
                  {fieldErrors.categoriaGasto}
                </p>
              )}
            </div>
          </div>

          {/* Overdraft warning / block */}
          {isCashOverdraft && (
            <div
              role="alert"
              data-testid={isOverdraftBlockedByTenant ? 'outflow-overdraft-blocked' : 'outflow-overdraft-warning'}
              className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-start gap-2.5 ${
                isOverdraftBlockedByTenant
                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  isOverdraftBlockedByTenant ? 'text-rose-600' : 'text-amber-600'
                }`}
              />
              <span>
                {isOverdraftBlockedByTenant
                  ? `El monto (${formatCOP(numericMonto)}) supera el efectivo teórico en caja (${formatCOP(efectivoTeorico)}). La configuración del tenant bloquea sobregiros en efectivo.`
                  : `El monto supera el efectivo teórico en caja (${formatCOP(efectivoTeorico)}). Puedes continuar si deseas registrar el sobregiro.`}
              </span>
            </div>
          )}

          {/* Row 3: Beneficiario + Soporte */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="outflow-tercero-nombre"
                className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Beneficiario / Tercero (Opcional)
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="outflow-tercero-nombre"
                  data-testid="outflow-tercero-nombre"
                  type="text"
                  placeholder="Ej. Transportes del Norte / Juan Pérez"
                  value={terceroNombre}
                  onChange={(e) => {
                    setTerceroNombre(e.target.value);
                    clearFieldError('terceroNombre');
                  }}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="outflow-soporte-url"
                className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Soporte / Comprobante (Opcional)
              </label>
              <div className="relative">
                <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="outflow-soporte-url"
                  data-testid="outflow-soporte-url"
                  type="text"
                  placeholder="URL o N° de recibo / factura"
                  value={soporteUrl}
                  onChange={(e) => {
                    setSoporteUrl(e.target.value);
                    clearFieldError('soporteUrl');
                  }}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          {/* Row 4: Concepto */}
          <div>
            <label
              htmlFor="outflow-concepto"
              className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
            >
              Concepto / Descripción * (mínimo 5 caracteres)
            </label>
            <textarea
              id="outflow-concepto"
              data-testid="outflow-concepto"
              rows={2}
              placeholder="Ej. Pago de flete y acarreo de mercancía ferretera"
              value={concepto}
              onChange={(e) => {
                setConcepto(e.target.value);
                clearFieldError('concepto');
              }}
              className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 resize-none"
            />
            {fieldErrors.concepto && (
              <p data-testid="error-concepto" className="text-xs text-rose-600 font-semibold mt-1">
                {fieldErrors.concepto}
              </p>
            )}
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="btn-submit-cash-outflow"
              disabled={isSubmitting || !isTurnoAbierto || (isCashOverdraft && isOverdraftBlockedByTenant)}
              className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-extrabold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Registrando...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Registrar Salida</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};

export default RegisterCashOutflowModal;
